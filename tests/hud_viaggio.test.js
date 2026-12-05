'use strict';

const assert = require('assert');
const Module = require('module');
const path = require('path');
const load = Module._load;
Module._load = function (request, parent, isMain) {
    if (request.startsWith('./kit/') && parent && parent.filename.includes('/shared/')) {
        return load.call(this, path.join(__dirname, '../kit/runtime', request.slice('./kit/'.length)), parent, isMain);
    }
    return load.call(this, request, parent, isMain);
};
let HudApp;
try {
    HudApp = require('../shared/hud');
} finally {
    Module._load = load;
}

const hud = Object.create(HudApp.prototype);
hud.theme = { fg: [255, 255, 255, 255] };
hud.widgets = new Map();
const calls = [];

const tach = { w: { type: 'vitach', x: 32, y: 258, tach: [236, 462, 170] }, ref: 3, last: null,
    c: { uniform(ref, key, value) { calls.push([key, value]); } } };
hud.rpmF = 4000;
hud._update(tach, 0, false);
assert.deepStrictEqual(calls.pop(), ['u_tach', [204, 204, 170, 0.5]]);

let updated = [];
hud.client = { ready: true };
hud.widgets = new Map([['quick', { w: { id: 'quick', type: 'text', rate: 45 } }],
    ['slow', { w: { id: 'slow', type: 'text', rate: 50 } }]]);
hud._guard = (name, fn) => fn();
hud._update = (item) => updated.push(item.w.id);
hud._quickTick();
assert.deepStrictEqual(updated, ['quick']);

const textRaster = require('../shared/hud_text');
const drawText = textRaster.drawText;
let speed = '10', paints = 0;
try {
    textRaster.drawText = () => Buffer.alloc(4);
    hud._update = HudApp.prototype._update;
    hud._resolve = () => speed;
    hud._warning = () => false;
    hud._blitDiff = () => { paints++; };
    hud.score = { last: null };
    const text = { w: { type: 'text', text: '{{speed}}', font: 'unused', w: 1, h: 1, rate: 45 }, lastPaint: 0 };
    hud._update(text, 1000, true);
    speed = '11';
    hud._update(text, 1044, false);
    assert.strictEqual(paints, 1);
    hud._update(text, 1045, false);
    assert.strictEqual(paints, 2);
    hud._update(text, 1090, false);
    speed = '12';
    hud._update(text, 1091, false);
    assert.strictEqual(paints, 3);
} finally {
    textRaster.drawText = drawText;
}

const layout = require('../apps/cluster_themes/hud/layouts/viaggio.json');
assert(!layout.widgets.some((w) => w.type === 'nav'));
assert(!Object.hasOwn(layout.widgets.find((w) => w.type === 'vibase'), 'card'));
for (const map of [false, true]) for (const keepStrip of [false, true]) {
    hud.setting = (key) => key === 'mapUp' ? map : true;
    const shown = layout.widgets.filter((w) => !(w.toggle && !hud._toggleOn(w.toggle)) && !(keepStrip && w.stripRow))
        .map((w) => Object.assign({}, w));
    let fits = false;
    for (let ci = 0; ci < 4; ci++) {
        shown.filter((w) => w.stripRow).forEach((w) => { w.conn = ci; });
        const plan = hud._plan(shown, 345600, layout.packWaste);
        if (hud._connCounts(plan).every((count) => count <= 8)) { fits = true; break; }
    }
    assert(fits, 'Viaggio must fit the connection layer budget');
}
