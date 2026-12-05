'use strict';

const assert = require('assert');
const { ClusterRender } = require('../shared/cluster_render_client');

const renderer = Object.create(ClusterRender.prototype);
const sent = [];
renderer.ready = true;
renderer.blocked = false;
renderer.sock = { write(message) { sent.push(message.readUInt32LE(5)); return sent.length !== 1; } };
renderer._held = (ref) => ref === 3;
renderer.pendingFrames = new Map();
const layer = (whole) => ({ kind: 'image', whole, dirty: whole ? [] : [{ x: 0, y: 0, w: 1, h: 1 }],
    dirtyBytes: 4, iw: 1, bpp: 4, image: Buffer.alloc(4) });
renderer.layers = new Map([[1, layer(true)], [2, layer(false)], [3, layer(false)]]);
renderer._pump();
assert.deepStrictEqual(sent, [2]);
assert.strictEqual(renderer.layers.get(1).whole, true);
assert.strictEqual(renderer.layers.get(3).dirty.length, 1);
renderer.blocked = false;
renderer._pump();
assert.deepStrictEqual(sent, [2, 1]);
assert.strictEqual(renderer.layers.get(3).dirty.length, 1);
