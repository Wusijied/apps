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
