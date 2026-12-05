'use strict';

const assert = require('assert');
const Module = require('module');
const load = Module._load;
Module._load = function (request, parent, isMain) {
    if (request === './kit/canvas' && parent && parent.filename.endsWith('/shared/hud_nav.js')) {
        return require('../kit/runtime/canvas');
    }
    return load.call(this, request, parent, isMain);
};
let Canvas, Nav;
try {
    ({ Canvas } = require('../kit/runtime/canvas'));
    Nav = require('../shared/hud_nav');
} finally {
    Module._load = load;
}

const plain = new Canvas(Nav.NW, Nav.NH);
Nav.drawNav(plain, Nav.SAMPLE, { color: [255, 255, 255], align: 'left' });
const card = new Canvas(Nav.NW, Nav.NH);
Nav.drawNav(card, Nav.SAMPLE, { color: [255, 255, 255], align: 'left', card: true });

const backgroundPixel = (canvas) => canvas.d[(5 * Nav.NW + 100) * 4 + 3];
assert.strictEqual(backgroundPixel(plain), 0);
assert(backgroundPixel(card) > 0);
assert.notStrictEqual(
    Nav.navKey(Nav.SAMPLE, { card: false }),
    Nav.navKey(Nav.SAMPLE, { card: true })
);
