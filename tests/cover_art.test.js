'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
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

const pixels = CoverArt.thumbnail(jpeg, 32, 32, 5);
assert.strictEqual(pixels.length, 32 * 32 * 4);
assert.strictEqual(pixels[3], 0);
assert.strictEqual(pixels[(16 * 32 + 16) * 4 + 3], 255);
assert.throws(() => CoverArt.thumbnail(Buffer.from([0, 1, 2, 3]), 32, 32, 5), /not JPEG/);
assert.throws(() => chunks.feed({ data: Buffer.from([1]), totalSize: 2, offset: 2 }), /range is invalid/);
