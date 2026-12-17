'use strict';

/**
 * shak.test.js - the Shak (EVO) theme draws completely.
 *
 * The theme was ported from ShakHybridLab/apps (v0.24.8) by tools/port_shak_evo.py, which copied
 * the layout and the shaders from that repo but not every engine feature the layout asks for.
 * A layout that names a feature the engine does not know draws an incomplete panel, silently:
 * an icon it has no shape for paints nothing, a scale number never grows, a condition that is
 * never read leaves a readout in the wrong colour. This test walks the layout and checks that
 * everything it names exists here, so a port cannot leave the panel half drawn again.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const LAYOUT = path.join(ROOT, 'apps/cluster_themes/hud/layouts/shak.json');
const FONTS = path.join(ROOT, 'apps/cluster_themes/hud/fonts');
const ICONS = require('../shared/icons').ICONS;

const layout = JSON.parse(fs.readFileSync(LAYOUT, 'utf8'));
const widgets = layout.widgets;

// every icon the layout names must have a shape, or paintIcon() draws nothing at all
const icons = [...new Set(widgets.filter((w) => w.icon).map((w) => w.icon))];
icons.forEach((name) => {
    assert.ok(ICONS[name], 'icon "' + name + '" is not in shared/icons.js: it would paint blank');
});

// every font the layout names must be baked, in all three roles (the normal one, the zoom's
// bigger bake "nearFont" and its middle one "nearMid")
const fonts = new Set();
widgets.forEach((w) => {
    if (w.font) fonts.add(w.font);
    if (w.nearFont) fonts.add(w.nearFont);
    if (w.nearMid) fonts.add(w.nearMid);
});
fonts.forEach((name) => {
    assert.ok(fs.existsSync(path.join(FONTS, name + '.json')), 'font "' + name + '" is not baked');
});

// the zoom: a scale number that grows to its bigger bake. The engine needs the zoom levels and
// the bakes the layout names
const zooming = widgets.filter((w) => w.nearFont);
assert.ok(zooming.length, 'no scale number zooms: the Shak theme\'s magnifier is gone');
zooming.forEach((w) => {
    assert.ok(w.near, 'widget "' + w.id + '" has a nearFont but no "near": it would never zoom');
});

// the conditions the engine reads: a widget naming one the engine ignores keeps its own colour
const CONDITIONS = ['tempBy', 'lowWhen', 'accentBy', 'readyBy', 'launchBy', 'iceBy', 'evShareBy'];
const hud = fs.readFileSync(path.join(ROOT, 'shared/hud.js'), 'utf8');
widgets.forEach((w) => {
    CONDITIONS.forEach((c) => {
        if (w[c] === undefined) return;
        assert.ok(hud.indexOf('w.' + c) >= 0, 'widget "' + w.id + '" uses "' + c + '", which shared/hud.js never reads');
    });
});

// the settings those conditions read must exist, or they are always off
const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps/cluster_themes/app.json'), 'utf8'));
const settingKeys = new Set(app.settings.map((s) => s.key));
['oilCold', 'coolantCold', 'tyreLow', 'iceBelow', 'reserveKm', 'reservePct'].forEach((k) => {
    assert.ok(settingKeys.has(k), 'the setting "' + k + '" is missing from app.json');
});

// the bottom bars of blocks: the four positions the evobars shader draws (fuel, battery, oil,
// coolant). The Shak layout puts the fuel, oil and coolant bars in the main row and the last one
// in a row of its own on the right
const bars = widgets.filter((w) => w.type === 'evobars');
assert.ok(bars.length, 'the Shak layout has no evobars widget');
bars.forEach((w) => {
    ['barF', 'barB', 'barO', 'barC'].forEach((k) => {
        assert.ok(Array.isArray(w[k]), 'the evobars widget "' + w.id + '" has no "' + k + '"');
    });
});
// the coolant bar and the battery bar must not both be in the same row: they would overlap
const main = bars.find((w) => w.id === 'bars');
const right = bars.find((w) => w.id === 'bars_r');
assert.ok(main && right, 'the Shak layout must have the "bars" and "bars_r" rows');
assert.ok(main.barC[2] > 0 && right.barC[2] > 0, 'the coolant bar is not drawn in both rows');
assert.ok(main.barB[2] === 0 && right.barB[2] === 0, 'the battery bar is still drawn: the bottom right shows the battery');

// every widget must sit inside the panel
widgets.forEach((w) => {
    assert.ok(w.x + w.w <= 1920 && w.y + w.h <= 720, 'widget "' + w.id + '" runs off the panel');
});

// the ids must be unique (the engine keys its widgets by id)
const ids = {};
widgets.forEach((w) => {
    assert.ok(!ids[w.id], 'two widgets are called "' + w.id + '"');
    ids[w.id] = true;
});


// The EVO shader draws in v_uv*u_rect+u_org coordinates (unlike the older
// sdash/mdash which use u_size). If the create handler forgets u_rect/u_org,
// u_rect=(0,0) collapses every p to a point and all the lines, hexagon frame,
// rev band, speed band and map window silently disappear -- which is exactly
// what happened on a real car. Check every uniform the shader declares is sent.
const hudSource = fs.readFileSync(path.join(ROOT, 'shared', 'hud.js'), 'utf8');
const shaderSource = fs.readFileSync(path.join(ROOT, 'shared', 'shaders.js'), 'utf8');
const evoBodyMatch = shaderSource.match(/const EVO = `([\s\S]*?)`;/);
assert.ok(evoBodyMatch, 'EVO shader not found in shared/shaders.js');
const evoUniforms = [...new Set(
    [...evoBodyMatch[1].matchAll(/uniform\s+\w+\s+(u_\w+)/g)].map((m) => m[1])
)];
const evoCreate = hudSource.match(/if \(w\.type === 'evo'\) \{([\s\S]*?)\n        \} else if/);
assert.ok(evoCreate, 'evo create handler not found in shared/hud.js');
evoUniforms.forEach((u) => {
    assert.ok(evoCreate[1].includes("'" + u + "'"),
        'evo create handler does not upload ' + u + ': it would draw nothing for that part');
});


// With the map up, the speed and gear readouts sit in the right panel at their
// upstream places (owner, Dec 18 2026, reverting the 0.21.4 centring): speed
// x1470 y282 in e_big, unit under it, gear centred on the shader's slanted
// gear box at (1615,425).
const byId = {};
widgets.forEach((w) => { byId[w.id] = w; });
assert.deepStrictEqual([byId.mspeed.x, byId.mspeed.y, byId.mspeed.w, byId.mspeed.h, byId.mspeed.font],
    [1470, 282, 290, 51, 'e_big'], 'map-up speed readout must sit in the right panel');
assert.deepStrictEqual([byId.mspeed_unit.x, byId.mspeed_unit.y, byId.mspeed_unit.w, byId.mspeed_unit.h],
    [1565, 336, 100, 27], 'map-up speed unit must sit under the speed');
assert.deepStrictEqual([byId.mgear.x, byId.mgear.y, byId.mgear.w, byId.mgear.h], [1555, 404, 120, 42],
    'map-up gear readout must sit in the right-panel gear box');

console.log('shak: ' + widgets.length + ' widgets, ' + icons.length + ' icons, ' + fonts.size +
    ' fonts, ' + zooming.length + ' zooming numbers: the panel draws complete');
