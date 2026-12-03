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
let Canvas, Nav, Card;
try {
    ({ Canvas } = require('../kit/runtime/canvas'));
    Nav = require('../shared/hud_nav');
    Card = require('../shared/map_nav_card');
} finally {
    Module._load = load;
}

const cv = new Canvas(360, 137);
Card.draw(cv, Nav.SAMPLE, { color: [255, 255, 255], align: 'left', width: 360, height: 137 });
assert(cv.d[(5 * cv.w + 180) * 4 + 3] > 0);

const left = new Canvas(360, 137);
const sampleLeft = Object.assign({}, Nav.SAMPLE, { dir: 'LEFT' });
Card.draw(left, sampleLeft, { color: [255, 255, 255], width: 360, height: 137 });
assert.notDeepStrictEqual(left.d, cv.d);
assert.notStrictEqual(Card.navKey(sampleLeft, {}), Card.navKey(Nav.SAMPLE, {}));

const blank = new Canvas(360, 137);
Card.draw(blank, null, { color: [255, 255, 255], width: 360, height: 137 });
assert.strictEqual(blank.d[(5 * blank.w + 180) * 4 + 3], 0);
assert.notStrictEqual(Card.navKey(Nav.SAMPLE, {}), Card.navKey(Object.assign({}, Nav.SAMPLE, { dist: '500' }), {}));
