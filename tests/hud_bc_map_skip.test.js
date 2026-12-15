'use strict';

// BC button must skip a theme's map page when the map is objectively unavailable,
// without ever using waze.up / waze.wanted (which follow the CURRENT page and are
// false before we switch — using them would skip the map page on every press).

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

function makeHud(opts) {
    opts = opts || {};
    const hud = Object.create(HudApp.prototype);
    hud.log = { info() {}, warn() {} };
    hud.themeName = 'id8sport';
    hud.bcPage = { id8sport: opts.page || 0 };
    hud.settings = Object.assign({ bcButton: true, mapInTheme: true }, opts.settings || {});
    hud.setting = (k) => hud.settings[k];
    const widgets = (opts.widgets || [
        { showWhen: 'bcPage:id8sport:0' },
        { showWhen: 'bcPage:id8sport:1' },
        { showWhen: 'bcPage:id8sport:2' },
        { holeWhen: 'bcPage:id8sport:3', hole: [0, 0, 300, 300], holeInset: 6 },
    ]);
    hud.activeLayout = { _bcPages: opts.pages || 4, widgets };
    hud.waze = opts.waze === undefined
        ? { st: { state: 'showing' }, problem: null }
        : opts.waze;
    hud.ctx = { settings: { set(k, v) { hud.settings[k] = v; } } };
    hud._bcRepaint = () => {};
    hud._wazeWant = () => {};
    return hud;
}

function press(hud) {
    hud._bcPress(80, 'short');
    return hud.bcPage.id8sport;
}

// --- map unavailable -> page 3 is skipped, page 2 wraps to page 0 ---
assert.strictEqual(press(makeHud({ page: 2, settings: { mapInTheme: false } })), 0,
    'mapInTheme off skips the map page');
for (const bad of ['error', 'off', 'unsupported']) {
    assert.strictEqual(press(makeHud({ page: 2, waze: { st: { state: bad }, problem: null } })), 0,
        'state ' + bad + ' skips the map page');
}
assert.strictEqual(press(makeHud({ page: 2, waze: { st: { state: 'showing' }, problem: 'no-service' } })), 0,
    'a real connection problem skips the map page');

// --- map available / unknown -> normal 4-page cycle, page 3 kept ---
assert.strictEqual(press(makeHud({ page: 2 })), 3, 'showing keeps the map page');
assert.strictEqual(press(makeHud({ page: 2, waze: { st: null, problem: null } })), 3,
    'st=null (not polled yet) keeps the map page');
assert.strictEqual(press(makeHud({ page: 2, waze: { st: { state: 'showing' }, problem: 'busy' } })), 3,
    'transient busy keeps the map page');
assert.strictEqual(press(makeHud({ page: 2, waze: { st: { state: 'starting' }, problem: null } })), 3,
    'starting keeps the map page');

// --- leaving the map page is always normal, even while unavailable ---
assert.strictEqual(press(makeHud({ page: 3, settings: { mapInTheme: false } })), 0,
    'page 3 -> 0 works even when the map is unavailable');

// --- no map hole in the layout -> plain wrap, no skipping ---
assert.strictEqual(press(makeHud({
    page: 2, settings: { mapInTheme: false },
    widgets: [0, 1, 2, 3].map((n) => ({ showWhen: 'bcPage:id8sport:' + n })),
})), 3, 'a layout with no map hole cycles normally');

// --- bounded loop: every candidate is a map page -> stay put, no infinite loop ---
assert.strictEqual(press(makeHud({
    page: 0, settings: { mapInTheme: false },
    widgets: [0, 1, 2, 3].map((n) => ({ holeWhen: 'bcPage:id8sport:' + n })),
})), 0, 'all-map layout stays on cur (bounded loop)');

// --- two consecutive map pages, unavailable -> both skipped ---
assert.strictEqual(press(makeHud({
    page: 2, settings: { mapInTheme: false },
    widgets: [
        { holeWhen: 'bcPage:id8sport:0' },
        { showWhen: 'bcPage:id8sport:1' },
        { showWhen: 'bcPage:id8sport:2' },
        { holeWhen: 'bcPage:id8sport:3' },
    ],
})), 1, 'consecutive map pages are both skipped');

console.log('hud_bc_map_skip: all assertions passed');
