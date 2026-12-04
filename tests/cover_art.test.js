'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const CoverArt = require('../shared/cover_art');

const jpeg = fs.readFileSync(path.join(__dirname, 'fixtures', 'cover.jpg'));
const chunks = new CoverArt.CoverArtAssembler();
const cut = Math.floor(jpeg.length / 2);

assert.strictEqual(chunks.feed({ data: jpeg.slice(cut), totalSize: jpeg.length, offset: cut, coverArtId: 7 }), null);
assert.strictEqual(chunks.feed({ data: jpeg.slice(cut), totalSize: jpeg.length, offset: cut, coverArtId: 7 }), null);
assert.deepStrictEqual(chunks.feed({ data: jpeg.slice(0, cut), totalSize: jpeg.length, offset: 0, coverArtId: 7 }), jpeg);
const nested = new CoverArt.CoverArtAssembler();
assert.deepStrictEqual(nested.feed({ coverArt: { data: jpeg, totalSize: jpeg.length, offset: 0, trackId: 9 } }), jpeg);
assert.strictEqual(CoverArt.trackId({ coverArt: { trackId: 9 } }), '9');

assert.throws(() => chunks.feed({ data: Buffer.from([1]), totalSize: 2, offset: 2 }), /range is invalid/);

function crc32(data) {
    let crc = 0xffffffff;
    for (let i = 0; i < data.length; i++) {
        crc ^= data[i];
        for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(name, data) {
    const type = Buffer.from(name), body = Buffer.concat([type, data]), head = Buffer.alloc(4), tail = Buffer.alloc(4);
    head.writeUInt32BE(data.length, 0);
    tail.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([head, body, tail]);
}

function rgbaPng() {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(2, 0); header.writeUInt32BE(2, 4);
    header[8] = 8; header[9] = 6;
    const raw = Buffer.from([
        0, 255, 0, 0, 255, 0, 255, 0, 255,
        0, 0, 0, 255, 255, 255, 255, 255, 255,
    ]);
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        pngChunk('IHDR', header),
        pngChunk('IDAT', zlib.deflateSync(raw)),
        pngChunk('IEND', Buffer.alloc(0)),
    ]);
}

assert.strictEqual(CoverArt.coverFile({ metadata: [{ key: { name: 'COVER_FILE' }, value: { stringValue: '/tmp/cover.jpg' } }] }), '/tmp/cover.jpg');

async function mediaCoverTests() {
    const png = rgbaPng();
    const pngCover = await CoverArt.decodeCover(png, 2);
    assert.deepStrictEqual(Array.from(pngCover.data.slice(0, 4)), [255, 0, 0, 255]);
    assert.strictEqual((await CoverArt.thumbnail(png, 8, 8, 2)).length, 8 * 8 * 4);
    const pixels = await CoverArt.thumbnail(jpeg, 32, 32, 5);
    assert.strictEqual(pixels.length, 32 * 32 * 4);
    assert.strictEqual(pixels[3], 0);
    assert.strictEqual(pixels[(16 * 32 + 16) * 4 + 3], 255);
    await assert.rejects(CoverArt.thumbnail(Buffer.from([0, 1, 2, 3]), 32, 32, 5), /not JPEG/);

    const changes = [], errors = [], fetched = [];
    const media = new CoverArt.MediaCover((image) => changes.push(image), (error) => errors.push(error));
    media.feed({ data: jpeg, trackId: 'track-1' });
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.strictEqual(media.current.trackId, 'track-1');
    assert.strictEqual(media.current.width, 176);
    assert.strictEqual(media.current.byteLength, jpeg.length);
    assert.strictEqual(errors.length, 0);

    const first = media.current;
    media.feed({ data: jpeg, trackId: 'track-1' });
    assert.strictEqual(media.current, first);
    media.attach({ getValue: (field, timeout) => {
        fetched.push([field, timeout]);
        return Promise.resolve({ data: png });
    } });
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.deepStrictEqual(fetched[0], ['coverArt', 2500]);
    assert.strictEqual(media.current.width, 176);
    assert.strictEqual(media.current.hash === first.hash, false);

    media.feedFile(path.join(__dirname, 'fixtures', 'cover.jpg'));
    await new Promise((resolve) => setTimeout(resolve, 120));
    assert.strictEqual(media.current.hash, first.hash);

    media.scheduleRefresh();
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.strictEqual(fetched.length, 2);
    media.stop();
    assert(changes.length >= 2);
}

mediaCoverTests().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
