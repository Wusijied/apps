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
