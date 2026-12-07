'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const decodeJpeg = require('./jpeg_decoder');

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_PIXELS = 1000000;
const COVER_SIDE = 176;
const DECODE_DELAY_MS = 60;
const REFRESH_DELAY_MS = 450;
const CLEAR_DELAY_MS = 5000;
const MAX_CACHE = 8;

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

function trackId(v) {
    const id = field(v || {}, ['trackId', 'trackID']);
    return id === undefined || id === null ? null : String(id);
}

function coverFile(v) {
    const list = Array.isArray(v) ? v : (v && Array.isArray(v.metadata) ? v.metadata : []);
    const stringValue = (value, depth) => {
        if (typeof value === 'string') return value.replace(/\0/g, '').trim();
        if (!value || typeof value !== 'object' || depth > 3) return '';
        if (typeof value.stringValue === 'string') return value.stringValue.replace(/\0/g, '').trim();
        const values = Array.isArray(value) ? value : Object.keys(value).map((key) => value[key]);
        for (let i = 0; i < values.length; i++) {
            const result = stringValue(values[i], depth + 1);
            if (result) return result;
        }
        return '';
    };
    for (let i = 0; i < list.length; i++) {
        const entry = list[i];
        if (!entry || typeof entry !== 'object') continue;
        let key = entry.key;
        if (key && typeof key === 'object') key = key.name !== undefined ? key.name : key.value;
        if (key !== 17 && String(key).toUpperCase() !== 'COVER_FILE') continue;
        const file = stringValue(entry.value, 0);
        if (file) return file;
    }
    return '';
}

function hashBytes(buf) {
    let h = 2166136261;
    for (let i = 0; i < buf.length; i++) {
        h ^= buf[i];
        h = Math.imul(h, 16777619) >>> 0;
    }
    return 'b:' + buf.length + ':' + h.toString(16);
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
        const id = field(v, ['coverArtId', 'coverArtID']);
        const track = field(v, ['trackId', 'trackID']);
        if (total === null) {
            if (offset !== null && offset !== 0) throw new Error('cover-art chunk has an offset but no total size');
            return Buffer.from(part);
        }
        if (!Number.isInteger(total) || total < 1 || total > MAX_BYTES) throw new Error('cover-art total size is invalid or exceeds 2 MiB');
        const start = offset === null ? 0 : offset;
        if (!Number.isInteger(start) || start < 0 || start + part.length > total) throw new Error('cover-art chunk range is invalid');

        const key = String(id === undefined ? '' : id) + '|' + String(track === undefined ? '' : track) + '|' + total;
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

function imageDimensions(bytes) {
    if (bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
        return { format: 'png', width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
    }
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('cover-art image is not JPEG or PNG');
    let at = 2;
    while (at < bytes.length) {
        if (bytes[at] !== 0xff) { at++; continue; }
        while (at < bytes.length && bytes[at] === 0xff) at++;
        const marker = bytes[at++];
        if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
        if (at + 2 > bytes.length) break;
        const length = bytes.readUInt16BE(at);
        if (length < 2 || at + length > bytes.length) break;
        if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].indexOf(marker) >= 0) {
            if (length < 7) break;
            return { format: 'jpeg', height: bytes.readUInt16BE(at + 3), width: bytes.readUInt16BE(at + 5) };
        }
        at += length;
    }
    throw new Error('cover-art JPEG dimensions are missing or invalid');
}

function paeth(a, b, c) {
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : (pb <= pc ? b : c);
}

function decodePng(bytes, width, height) {
    let at = 8, colorType = -1, bitDepth = 0, interlace = 0, palette = null, transparency = null;
    const idat = [];
    while (at + 12 <= bytes.length) {
        const size = bytes.readUInt32BE(at);
        if (size > bytes.length - at - 12) throw new Error('cover-art PNG chunk is truncated');
        const name = bytes.toString('ascii', at + 4, at + 8);
        const data = bytes.subarray(at + 8, at + 8 + size);
        if (name === 'IHDR') {
            if (size !== 13) throw new Error('cover-art PNG header is invalid');
            bitDepth = data[8]; colorType = data[9]; interlace = data[12];
        } else if (name === 'PLTE') palette = data;
        else if (name === 'tRNS') transparency = data;
        else if (name === 'IDAT') idat.push(data);
        else if (name === 'IEND') break;
        at += size + 12;
    }
    const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
    if (bitDepth !== 8 || !channels || interlace !== 0) throw new Error('cover-art PNG format is unsupported');
    if (colorType === 3 && (!palette || palette.length % 3)) throw new Error('cover-art PNG palette is invalid');
    const rowBytes = width * channels, expected = (rowBytes + 1) * height;
    if (expected > MAX_PIXELS * 5 + 1600) throw new Error('cover-art PNG data is too large');
    return new Promise((resolve, reject) => {
        const inflater = zlib.createInflate(), chunks = [];
        let length = 0;
        inflater.on('data', (chunk) => {
            length += chunk.length;
            if (length > expected) {
                inflater.destroy(new Error('cover-art PNG data is too large'));
                return;
            }
            chunks.push(chunk);
        });
        inflater.on('error', reject);
        inflater.on('end', () => {
            if (length !== expected) { reject(new Error('cover-art PNG data is incomplete')); return; }
            try {
                const raw = Buffer.concat(chunks, length), scan = Buffer.alloc(rowBytes * height);
                for (let y = 0; y < height; y++) {
                    const filter = raw[y * (rowBytes + 1)], source = y * (rowBytes + 1) + 1, dest = y * rowBytes;
                    if (filter > 4) throw new Error('cover-art PNG filter is invalid');
                    for (let x = 0; x < rowBytes; x++) {
                        const left = x >= channels ? scan[dest + x - channels] : 0;
                        const up = y ? scan[dest + x - rowBytes] : 0;
                        const upperLeft = y && x >= channels ? scan[dest + x - rowBytes - channels] : 0;
                        let value = raw[source + x];
                        if (filter === 1) value += left;
                        else if (filter === 2) value += up;
                        else if (filter === 3) value += Math.floor((left + up) / 2);
                        else if (filter === 4) value += paeth(left, up, upperLeft);
                        scan[dest + x] = value & 255;
                    }
                }
                const rgba = Buffer.alloc(width * height * 4);
                for (let p = 0, i = 0; p < width * height; p++, i += channels) {
                    const q = p * 4, a = scan[i], b = channels > 1 ? scan[i + 1] : 0, c = channels > 2 ? scan[i + 2] : 0;
                    if (colorType === 0) {
                        rgba[q] = rgba[q + 1] = rgba[q + 2] = a;
                        rgba[q + 3] = transparency && transparency.length >= 2 && a === transparency.readUInt16BE(0) ? 0 : 255;
                    } else if (colorType === 2) {
                        rgba[q] = a; rgba[q + 1] = b; rgba[q + 2] = c; rgba[q + 3] = 255;
                        if (transparency && transparency.length >= 6 && a === transparency.readUInt16BE(0) &&
                            b === transparency.readUInt16BE(2) && c === transparency.readUInt16BE(4)) rgba[q + 3] = 0;
                    } else if (colorType === 3) {
                        const paletteAt = a * 3;
                        if (paletteAt + 2 >= palette.length) throw new Error('cover-art PNG palette index is invalid');
                        rgba[q] = palette[paletteAt]; rgba[q + 1] = palette[paletteAt + 1]; rgba[q + 2] = palette[paletteAt + 2];
                        rgba[q + 3] = transparency && a < transparency.length ? transparency[a] : 255;
                    } else if (colorType === 4) {
                        rgba[q] = rgba[q + 1] = rgba[q + 2] = a; rgba[q + 3] = b;
                    } else {
                        rgba[q] = a; rgba[q + 1] = b; rgba[q + 2] = c; rgba[q + 3] = scan[i + 3];
                    }
                }
                resolve(rgba);
            } catch (e) {
                reject(e);
            }
        });
        inflater.end(Buffer.concat(idat));
    });
}

function decodeImage(bytes) {
    if (!Buffer.isBuffer(bytes) || bytes.length > MAX_BYTES) throw new Error('cover-art image size is invalid');
    const dims = imageDimensions(bytes);
    if (bytes.length < 16) throw new Error('cover-art image size is invalid');
    if (!dims.width || !dims.height || dims.width > 1600 || dims.height > 1600 ||
        dims.width * dims.height > MAX_PIXELS) throw new Error('cover-art dimensions are invalid');
    if (dims.format === 'png') {
        return decodePng(bytes, dims.width, dims.height).then((data) => ({ width: dims.width, height: dims.height, data }));
    }
    const image = decodeJpeg(bytes, {
        useTArray: true,
        formatAsRGBA: true,
        maxResolutionInMP: 1,
        maxMemoryUsageInMB: 16,
    });
    if (image.width !== dims.width || image.height !== dims.height || !image.data ||
        image.data.length !== image.width * image.height * 4) throw new Error('cover-art JPEG decode failed');
    return Promise.resolve({ width: image.width, height: image.height, data: Buffer.from(image.data) });
}

function decodeCover(bytes, side) {
    const size = side || COVER_SIDE;
    let decoded;
    try {
        decoded = decodeImage(bytes);
    } catch (e) {
        return Promise.reject(e);
    }
    return Promise.resolve(decoded).then((image) => {
        const crop = Math.min(image.width, image.height);
        const left = Math.floor((image.width - crop) / 2), top = Math.floor((image.height - crop) / 2);
        const out = Buffer.alloc(size * size * 4);
        for (let y = 0; y < size; y++) {
            const y0 = top + Math.floor(y * crop / size), y1 = top + Math.max(y0 - top + 1, Math.ceil((y + 1) * crop / size));
            for (let x = 0; x < size; x++) {
                const x0 = left + Math.floor(x * crop / size), x1 = left + Math.max(x0 - left + 1, Math.ceil((x + 1) * crop / size));
                const sums = [0, 0, 0, 0]; let count = 0;
                for (let sy = y0; sy < Math.min(top + crop, y1); sy++) {
                    for (let sx = x0; sx < Math.min(left + crop, x1); sx++) {
                        const p = (sy * image.width + sx) * 4;
                        for (let c = 0; c < 4; c++) sums[c] += image.data[p + c];
                        count++;
                    }
                }
                const q = (y * size + x) * 4;
                for (let c = 0; c < 4; c++) out[q + c] = Math.round(sums[c] / count);
            }
        }
        return { width: size, height: size, data: out };
    });
}

function thumbnail(cover, width, height, radius) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > MAX_PIXELS) {
        throw new Error('cover-art display size is invalid');
    }
    if (Buffer.isBuffer(cover)) {
        return decodeCover(cover).then((image) => renderThumbnail(image, width, height, radius));
    }
    return renderThumbnail(cover, width, height, radius);
}

function renderThumbnail(image, width, height, radius) {
    if (!image || !Number.isInteger(image.width) || !Number.isInteger(image.height) ||
        !Buffer.isBuffer(image.data) || image.data.length !== image.width * image.height * 4) {
        throw new Error('cover-art thumbnail is invalid');
    }
    const r = Math.max(0, Math.min(Number(radius) || 0, width / 2, height / 2));
    const out = Buffer.alloc(width * height * 4, 0), src = image.data;
    for (let y = 0; y < height; y++) {
        const sy = Math.max(0, Math.min(image.height - 1, (y + 0.5) * image.height / height - 0.5));
        const y0 = Math.floor(sy), y1 = Math.min(image.height - 1, y0 + 1), fy = sy - y0;
        for (let x = 0; x < width; x++) {
            const sx = Math.max(0, Math.min(image.width - 1, (x + 0.5) * image.width / width - 0.5));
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

class MediaCover {
    constructor(onChange, onError) {
        this.onChange = onChange || (() => {});
        this.onError = onError || (() => {});
        this.assembler = new CoverArtAssembler();
        this.cache = new Map();
        this.proxy = null;
        this.current = null;
        this.lastEventAt = 0;
        this.decodeTimer = null;
        this.refreshTimer = null;
        this.clearTimer = null;
        this.decodeSeq = 0;
        this.stopped = false;
    }

    attach(proxy) {
        this.proxy = proxy;
        this.refresh();
    }

    refresh() {
        if (this.stopped || !this.proxy || typeof this.proxy.getValue !== 'function') return;
        let valuePromise;
        try {
            valuePromise = this.proxy.getValue('coverArt', 2500);
        } catch (e) {
            this.onError(e);
            return;
        }
        Promise.resolve(valuePromise).then((value) => {
            if (!this.stopped && value) this.feed(value);
        }).catch((e) => this.onError(e));
    }

    scheduleRefresh() {
        if (this.stopped) return;
        if (this.refreshTimer) clearTimeout(this.refreshTimer);
        const scheduledAt = this.lastEventAt;
        this.refreshTimer = setTimeout(() => {
            this.refreshTimer = null;
            if (this.lastEventAt <= scheduledAt) this.refresh();
        }, REFRESH_DELAY_MS);
    }

    feed(value) {
        if (this.stopped || !value || typeof value !== 'object') return null;
        if (value.sink !== undefined && value.sink !== 0 && value.sink !== 'FRONT') return null;
        const data = dataOf(value);
        if (!data || !data.length) {
            if (numberField(value, ['totalSize', 'totalBytes', 'coverArtSize']) === 0) this._scheduleClear();
            else this.onError(new Error('cover-art event has no byte data'));
            return null;
        }
        this._cancelClear();
        let bytes;
        try {
            bytes = this.assembler.feed(value);
        } catch (e) {
            this.onError(e);
            return null;
        }
        if (bytes) this._accept(bytes, trackId(value));
        return bytes;
    }

    feedFile(filePath) {
        if (this.stopped || typeof filePath !== 'string' || !filePath || filePath.length > 360 || filePath.indexOf('\0') >= 0) return;
        const seq = ++this.decodeSeq;
        this._cancelDecode();
        fs.stat(filePath, (statError, stat) => {
            if (this.stopped || seq !== this.decodeSeq) return;
            if (statError) { this.onError(statError); return; }
            if (!stat.isFile() || stat.size < 16 || stat.size > MAX_BYTES) {
                this.onError(new Error('media cover file size is invalid'));
                return;
            }
            const chunks = [];
            let size = 0;
            const stream = fs.createReadStream(path.resolve(filePath), { start: 0, end: MAX_BYTES - 1 });
            stream.on('data', (chunk) => {
                size += chunk.length;
                if (size > MAX_BYTES) {
                    stream.destroy(new Error('media cover file exceeds the 2 MiB limit'));
                    return;
                }
                chunks.push(chunk);
            });
            stream.on('error', (e) => { if (!this.stopped && seq === this.decodeSeq) this.onError(e); });
            stream.on('end', () => {
                if (this.stopped || seq !== this.decodeSeq) return;
                this._accept(Buffer.concat(chunks, size), null);
            });
        });
    }

    _accept(bytes, id) {
        this.lastEventAt = Date.now();
        this._cancelClear();
        this._cancelDecode();
        const seq = ++this.decodeSeq;
        const key = hashBytes(bytes);
        let image = this.cache.get(key);
        if (image) {
            this.cache.delete(key);
            this.cache.set(key, image);
            this._setCurrent(Object.assign({}, image, { trackId: id, byteLength: bytes.length }));
            return;
        }
        const copy = Buffer.from(bytes);
        this.decodeTimer = setTimeout(() => {
            this.decodeTimer = null;
            if (this.stopped || seq !== this.decodeSeq) return;
            decodeCover(copy, COVER_SIDE).then((decoded) => {
                if (this.stopped || seq !== this.decodeSeq) return;
                image = decoded;
                image.hash = key;
                this.cache.set(key, image);
                while (this.cache.size > MAX_CACHE) this.cache.delete(this.cache.keys().next().value);
                this._setCurrent(Object.assign({}, image, { trackId: id, byteLength: bytes.length }));
            }).catch((e) => this.onError(e));
        }, DECODE_DELAY_MS);
    }

    _setCurrent(image) {
        if (!this.current && !image) return;
        if (this.current && image && this.current.hash === image.hash && this.current.trackId === image.trackId) return;
        this.current = image;
        this.onChange(image);
    }

    _scheduleClear() {
        this._cancelClear();
        this.clearTimer = setTimeout(() => {
            this.clearTimer = null;
            this.assembler.reset();
            this._setCurrent(null);
        }, CLEAR_DELAY_MS);
    }

    _cancelDecode() {
        if (this.decodeTimer) clearTimeout(this.decodeTimer);
        this.decodeTimer = null;
    }

    _cancelClear() {
        if (this.clearTimer) clearTimeout(this.clearTimer);
        this.clearTimer = null;
    }

    clear() {
        this.assembler.reset();
        this._cancelDecode();
        this._cancelClear();
        this.decodeSeq++;
        this._setCurrent(null);
    }

    stop() {
        this.stopped = true;
        this.clear();
        if (this.refreshTimer) clearTimeout(this.refreshTimer);
        this.refreshTimer = null;
        this.proxy = null;
    }
}

module.exports = {
    CoverArtAssembler,
    MediaCover,
    decodeCover,
    decodeImage,
    thumbnail,
    trackId,
    coverFile,
    MAX_BYTES,
};
