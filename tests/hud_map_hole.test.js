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

const settings = { mapUp: true, circuitMap: 'map' };
const hud = Object.create(HudApp.prototype);
hud.setting = (key) => settings[key];
hud._connOf = () => 0;
const widget = {
    x: 0, y: 0, hole: [100, 200, 300, 400], holeInset: 10,
    holeWhen: 'mapUp', holeIf: 'circuitMap=map',
};
const layout = { widgets: [widget] };

assert.deepStrictEqual(hud._hole(widget), [110, 210, 280, 380]);
assert(hud._mapHostRect(layout));

settings.circuitMap = 'tyres';
assert.deepStrictEqual(hud._hole(widget), [0, 0, 0, 0]);
assert.strictEqual(hud._mapHostRect(layout), null);

settings.circuitMap = 'map';
const viaggio = { widgets: [{ holeWhen: 'mapUp', hole: [190, 0, 1540, 660], holeInset: 0, holeAim: [0.5, 0.47] }] };
const rect = hud._mapHostRect(viaggio);
assert.deepStrictEqual(rect, { conn: 0, x: 190, y: 0, w: 1540, h: 660, src_w: 1057, src_h: 453, src_x: 16, src_y: 27 });
for (const aim of [[0, 0], [1, 1], [0.5, 0.5]]) {
    viaggio.widgets[0].holeAim = aim;
    const r = hud._mapHostRect(viaggio);
    assert(r.src_x >= 0 && r.src_y >= 0 && r.src_x + r.src_w <= 1088 && r.src_y + r.src_h <= 480);
}

// BC map page: the hole cuts open only while the map actually shows in the theme
// ("mapUp"); on the page without hosted video the plate stays closed, or BMW's own
// gauges show through (blue plate, giant gear letter, speed — car photo Dec 23 2026).
// Wanting/hosting still follows the page alone, or the map could never come up.
hud.themeName = 'id8sport';
hud.bcPage = { id8sport: 3 };
hud.activeLayout = { _bcPages: 4, widgets: [] };
const bcWidget = { x: 0, y: 0, hole: [47, 106, 820, 476], holeWhen: 'bcPage:id8sport:3' };
settings.mapUp = false;
assert.strictEqual(hud._holePageOn(bcWidget), true, 'on the BC map page');
assert.strictEqual(hud._holeOn(bcWidget), false, 'no video: hole stays closed');
assert.deepStrictEqual(hud._hole(bcWidget), [0, 0, 0, 0]);
settings.mapUp = true;
assert.strictEqual(hud._holeOn(bcWidget), true, 'map showing: hole opens');
assert.deepStrictEqual(hud._hole(bcWidget), [53, 112, 808, 464]);
hud.bcPage = { id8sport: 0 };
assert.strictEqual(hud._holeOn(bcWidget), false, 'other page: hole closed even with the map up');
assert.strictEqual(hud._holePageOn(bcWidget), false);

// Hosted but shown nowhere is not live (car photo Dec 23 2026, ID8 Sport: mirror strip
// behind BMW's blue pentagon + giant P). The plate must stay closed and the host re-asked.
const hudSrc = require('fs').readFileSync(path.join(__dirname, '../shared/hud.js'), 'utf8');
assert(hudSrc.includes("this.hostShown !== false"), 'mapUp gated on host actually shown');
assert(hudSrc.includes('hosted but shown nowhere'), 'shown=0 host event treated as waiting');
assert(hudSrc.includes('this.hostKey = null'), 'host retry re-sends host');
// BC hole layers sit at z 1 like the mapUp themes that host correctly, not z 0 under
// BMW's own pentagon layer.
for (const name of ['id8sport', 'cavallino', 'giallo', 'runway']) {
    const layout = require('../apps/cluster_themes/hud/layouts/' + name + '.json');
    for (const w of layout.widgets) {
        if (w.hole && String(w.holeWhen).startsWith('bcPage:')) {
            assert.strictEqual(w.z, 1, name + ' BC hole layer z=1');
        }
    }
}
