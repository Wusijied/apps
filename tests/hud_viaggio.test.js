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
let HudApp, Pic, Canvas;
try {
    HudApp = require('../shared/hud');
    Pic = require('../shared/hud_nav');
    Canvas = require('../kit/runtime/canvas').Canvas;
} finally {
    Module._load = load;
}

const hud = Object.create(HudApp.prototype);
let wanted, mode = 'route', turn = Pic.SAMPLE;
hud.setting = () => mode;
hud.theme = { fg: [255, 255, 255, 255] };
hud.widgets = new Map();
hud._navMods = () => ({ Pic, Canvas, Nav: { start(ctx, log, opts) {
    wanted = opts.wanted;
    return { view: () => ({ show: turn }) };
} } });
const writes = [];
const x = { w: { id: 'turn', type: 'nav', w: 200, h: 76 }, ref: 1, c: { pixels(ref, rects, data) { writes.push({ rects, data }); } }, lastPaint: 0, last: null };
hud.widgets.set('turn', x);
hud._navCreate(x);
assert(wanted());
hud._navUpdate(x, 1000, true);
assert.strictEqual(hud.navNow, turn);
assert.strictEqual(writes.length, 1);
hud._navUpdate(x, 2000, false);
assert.strictEqual(writes.length, 1);
turn = null;
hud._navUpdate(x, 3000, false);
assert.strictEqual(hud.navNow, null);
assert.strictEqual(writes.length, 2);
mode = 'off';
assert(!wanted());
mode = 'route';
hud.widgets.clear();
assert(!wanted());

const calls = [];
const base = { w: { type: 'vibase' }, last: null, ref: 2, c: { uniform(ref, key, value) { calls.push([key, value]); } } };
hud.navNow = { dist: '100', unit: 'm' };
hud._update(base, 0, false);
assert.deepStrictEqual(calls.pop(), ['u_cardS', [1, 1]]);
hud.navNow = { dist: '1', unit: 'mi' };
hud._update(base, 0, false);
assert.deepStrictEqual(calls.pop(), ['u_cardS', [1, 0]]);
hud.navNow = null;
hud._update(base, 0, false);
assert.deepStrictEqual(calls.pop(), ['u_cardS', [0, 0]]);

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
for (const map of [false, true]) for (const nav of [false, true]) for (const keepStrip of [false, true]) {
    hud.setting = (key) => key === 'mapUp' ? map : key === 'navDirections' ? (nav ? 'route' : 'off') : true;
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
