'use strict';

const decodeJpeg = require('./jpeg_decoder');

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_PIXELS = 1000000;

function bytesOf(value) {
    if (Buffer.isBuffer(value)) return value;
    if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
    if (value instanceof ArrayBuffer) return Buffer.from(value);
    if (Array.isArray(value)) {
        if (!value.every((b) => Number.isInteger(b) && b >= 0 && b <= 255)) return null;
        return Buffer.from(value);
    }
    if (value && value.type === 'Buffer' && Array.isArray(value.data)) return bytesOf(value.data);
    return null;
}

function first(v, names) {
    for (let i = 0; i < names.length; i++) if (v[names[i]] !== undefined) return v[names[i]];
    return undefined;
}

function field(v, names) {
    const value = first(v, names);
    if (value !== undefined) return value;
    const nested = v && v.coverArt;
    return nested && typeof nested === 'object' && !bytesOf(nested) ? first(nested, names) : undefined;
}

function dataOf(v) {
    const raw = first(v, ['data', 'coverArtData', 'chunk', 'bytes', 'imageData', 'coverArt']);
    if (raw === undefined) return bytesOf(v);
    if (raw && !bytesOf(raw) && typeof raw === 'object') {
        return bytesOf(first(raw, ['data', 'bytes', 'chunk']));
    }
    return bytesOf(raw);
}

function numberField(v, names) {
    const raw = field(v, names);
    if (raw === undefined || raw === null) return null;
    const n = Number(raw);
    return Number.isInteger(n) ? n : NaN;
}

function ids(v) {
    const id = field(v, ['coverArtId', 'coverArtID']);
    const track = field(v, ['trackId', 'trackID']);
    return [id === undefined ? '' : String(id), track === undefined ? '' : String(track)];
}

class CoverArtAssembler {
    constructor() {
        this.pending = null;
    }

    reset() {
        this.pending = null;
    }

    feed(v) {
        if (!v || typeof v !== 'object') throw new Error('cover-art event is not an object');
        const part = dataOf(v);
        if (!part || !part.length) throw new Error('cover-art event has no byte data');
        if (part.length > MAX_BYTES) throw new Error('cover-art chunk exceeds the 2 MiB limit');

        const total = numberField(v, ['totalSize', 'totalBytes', 'coverArtSize']);
        const offset = numberField(v, ['offset', 'dataOffset', 'coverArtOffset']);
        const [coverId, trackId] = ids(v);
        if (total === null) {
            if (offset !== null && offset !== 0) throw new Error('cover-art chunk has an offset but no total size');
            return Buffer.from(part);
        }
        if (!Number.isInteger(total) || total < 1 || total > MAX_BYTES) throw new Error('cover-art total size is invalid or exceeds 2 MiB');
        const start = offset === null ? 0 : offset;
        if (!Number.isInteger(start) || start < 0 || start + part.length > total) throw new Error('cover-art chunk range is invalid');

        const key = coverId + '|' + trackId + '|' + total;
        if (!this.pending || this.pending.key !== key) {
            this.pending = { key, total, received: 0, bytes: Buffer.alloc(total), seen: new Uint8Array(total) };
        }
        const pending = this.pending;
        for (let i = 0; i < part.length; i++) {
            const at = start + i;
            if (pending.seen[at]) {
                if (pending.bytes[at] !== part[i]) {
                    this.pending = null;
                    throw new Error('overlapping cover-art chunks contain different bytes');
                }
            } else {
                pending.seen[at] = 1;
                pending.bytes[at] = part[i];
                pending.received++;
            }
        }
        if (pending.received !== total) return null;
        this.pending = null;
        return pending.bytes;
    }
}

function thumbnail(bytes, width, height, radius) {
    if (!Buffer.isBuffer(bytes) || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
        throw new Error('cover-art image is not JPEG');
    }
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > MAX_PIXELS) {
        throw new Error('cover-art display size is invalid');
    }
    const image = decodeJpeg(bytes, {
        useTArray: true,
        formatAsRGBA: true,
        maxResolutionInMP: 1,
        maxMemoryUsageInMB: 16,
    });
    if (!image.width || !image.height || image.width * image.height > MAX_PIXELS) throw new Error('cover-art dimensions are invalid');

    const side = Math.min(image.width, image.height);
    const left = (image.width - side) / 2, top = (image.height - side) / 2;
    const r = Math.max(0, Math.min(Number(radius) || 0, width / 2, height / 2));
    const out = Buffer.alloc(width * height * 4, 0), src = image.data;
    for (let y = 0; y < height; y++) {
        const sy = Math.max(0, Math.min(image.height - 1, top + (y + 0.5) * side / height - 0.5));
        const y0 = Math.floor(sy), y1 = Math.min(image.height - 1, y0 + 1), fy = sy - y0;
        for (let x = 0; x < width; x++) {
            const sx = Math.max(0, Math.min(image.width - 1, left + (x + 0.5) * side / width - 0.5));
            const x0 = Math.floor(sx), x1 = Math.min(image.width - 1, x0 + 1), fx = sx - x0;
            const q = (y * width + x) * 4;
            const p00 = (y0 * image.width + x0) * 4, p10 = (y0 * image.width + x1) * 4;
            const p01 = (y1 * image.width + x0) * 4, p11 = (y1 * image.width + x1) * 4;
            for (let c = 0; c < 3; c++) {
                const a = src[p00 + c] * (1 - fx) + src[p10 + c] * fx;
                const b = src[p01 + c] * (1 - fx) + src[p11 + c] * fx;
                out[q + c] = Math.round(a * (1 - fy) + b * fy);
            }
            const dx = Math.abs(x + 0.5 - width / 2) - (width / 2 - r);
            const dy = Math.abs(y + 0.5 - height / 2) - (height / 2 - r);
            const ox = Math.max(dx, 0), oy = Math.max(dy, 0);
            const dist = Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(dx, dy), 0) - r;
            out[q + 3] = Math.round(255 * Math.max(0, Math.min(1, 0.5 - dist)));
        }
    }
    return out;
}

function trackId(v) {
    const id = field(v || {}, ['trackId', 'trackID']);
    return id === undefined || id === null ? null : String(id);
}

module.exports = { CoverArtAssembler, thumbnail, trackId };
