'use strict';

const assert = require('assert');
const fs = require('fs');
const Module = require('module');
const path = require('path');
const shaders = require('../shared/shaders');
const hud_themes = require('../shared/hud_themes');
const load = Module._load;
Module._load = function (request, parent, isMain) {
    if (request === './kit/pack' && parent && parent.filename.endsWith('/shared/hud_data.js')) return { open: () => ({ json: () => ({}) }) };
    return load.call(this, request, parent, isMain);
};
let Layouts;
try {
    Layouts = require('../shared/layouts');
} finally {
    Module._load = load;
}

const appDir = path.join(__dirname, '../apps/cluster_themes');
const hudDir = path.join(appDir, 'hud');
const app = JSON.parse(fs.readFileSync(path.join(appDir, 'app.json'), 'utf8'));
const themes = ['aero', 'apex', 'id8sport', 'circuit', 'giallo', 'hexa', 'rosso', 'runway', 'veloce', 'vetro', 'viaggio'];
const imageTypes = new Set(['text', 'scale', 'stripe', 'badge', 'gridlabels', 'icon', 'mediaart', 'swatchimg', 'picture', 'garland', 'nav', 'mcover', 'mcprog']);
const hudSource = fs.readFileSync(path.join(__dirname, '../shared/hud.js'), 'utf8');
assert(/w\.type === 'giface' \|\| w\.type === 'gineedle'/.test(hudSource), 'Giallo needs RPM updates for its face and needle');
assert(/w\.type === 'ropod'/.test(hudSource) && /tach\[1\]\[3\]/.test(hudSource), 'Rosso pod needs RPM updates');
assert(/w\.type === 'rneedle'/.test(hudSource), 'Vetro needle needs RPM updates');
assert(hudSource.indexOf("if (kind === 'slotTitle')") >= 0, 'Runway ring title tokens should be supported');
const tokenSource = hudSource.slice(hudSource.indexOf('    _token(tok)'), hudSource.indexOf('    _tankLitres()', hudSource.indexOf('    _token(tok)')));
const tokenCases = new Set(Array.from(tokenSource.matchAll(/case '([^']+)'/g), (match) => match[1]));
const tokenPrefixes = ['slot', 'tyreP:', 'tyreT:', 'spd:', 'temp:', 'setup:', 'signal:', 'mediaLyric'];
const settingSource = hudSource.slice(hudSource.indexOf('    setting(key)'), hudSource.indexOf('    _setupVehicleData'));
const settingKeys = new Set(app.settings.map((setting) => setting.key));
const specialSettings = ['mapUp', 'mapHere', 'uTemp', 'uPress', 'left0', 'left1', 'vetroRight'];
const validator = Object.create(Layouts.prototype);
validator.size = [1920, 720];

assert(app.shared.includes('car_top.js'));
specialSettings.forEach((key) => assert(settingSource.includes("'" + key + "'"), 'missing runtime setting ' + key));
themes.forEach((name) => {
    const layout = JSON.parse(fs.readFileSync(path.join(hudDir, 'layouts', name + '.json'), 'utf8'));
    validator._validate(layout, name);

    const preview = JSON.parse(fs.readFileSync(path.join(hudDir, 'previews', name + '.json'), 'utf8'));
    assert(preview.big && preview.small, name + ' should have both preview sizes');
    const tokens = new Set();
    layout.widgets.forEach((widget) => {
        if (!imageTypes.has(widget.type)) assert(shaders[widget.type], name + ' needs shader ' + widget.type);
        if (widget.font) assert(fs.existsSync(path.join(hudDir, 'fonts', widget.font + '.json')), name + ' needs font ' + widget.font);
        assert.notStrictEqual(widget.type, 'nav', name + ' should not include a turn prompt widget');
        if (typeof widget.text === 'string') Array.from(widget.text.matchAll(/\{\{([^}]+)\}\}/g), (match) => tokens.add(match[1]));
        (widget.toggle || '').split('&').filter(Boolean).forEach((part) => {
            const key = part.replace(/^!?/, '').split('=', 1)[0];
            assert(settingKeys.has(key) || specialSettings.includes(key), name + ' has unknown toggle setting ' + key);
        });
    });

    tokens.forEach((token) => assert(tokenCases.has(token) || tokenPrefixes.some((prefix) => token.indexOf(prefix) === 0),
        name + ' has unresolved text token ' + token));

    ['hudLayout', 'inComfort', 'inSport', 'inEco', 'inHybrid', 'inElectric'].forEach((key) => {
        const setting = app.settings.find((item) => item.key === key);
        if (setting) assert(setting.options.some((option) => option[0] === name), key + ' should offer ' + name);
    });
});

['gt3', 'm', 'mview', 'sport', 'vector'].forEach((name) => {
    const layout = JSON.parse(fs.readFileSync(path.join(hudDir, 'layouts', name + '.json'), 'utf8'));
    validator._validate(layout, name);
    assert(!layout.widgets.some((widget) => widget.id === 'map_media_cover'), name + ' should not place cover art inside the map');
});


const mview = JSON.parse(fs.readFileSync(path.join(hudDir, 'layouts', 'mview.json'), 'utf8'));
assert(mview.widgets.find((widget) => widget.type === 'mview').path.length <= 16, 'M view path should fit its uniform arrays');
['speed', 'speed2'].forEach((id) => {
    const widget = mview.widgets.find((item) => item.id === id);
    assert(widget && widget.rate <= 50, 'M view ' + id + ' should refresh at least every 50 ms');
});
const vector = JSON.parse(fs.readFileSync(path.join(hudDir, 'layouts', 'vector.json'), 'utf8'));
const vectorSpeed = vector.widgets.find((widget) => widget.id === 'speed');
assert(vectorSpeed && vectorSpeed.rate <= 50, 'Vector speed should refresh at least every 50 ms');
assert(vector.widgets.some((widget) => widget.id === 'media_cover'), 'Vector should keep its original music cover');
assert(/uniform vec2 u_path\[16\]/.test(shaders.mview), 'M view shader path uniform should stay within embedded GPU limits');
assert(/uniform vec4 u_arc\[16\]/.test(shaders.mview), 'M view shader should retain the rounded scale arcs');
assert(/uniform vec4 u_tachA;/.test(shaders.vdash), 'Vector shader should keep its tachometer uniform');

['vector', 'giallo', 'rosso', 'aero'].forEach((name) => {
    const layout = JSON.parse(fs.readFileSync(path.join(hudDir, 'layouts', name + '.json'), 'utf8'));
    const cover = layout.widgets.find((widget) => widget.type === 'mediaart');
    assert(cover && cover.own === true, name + ' should use the shared media-cover layer');
});

const aero = JSON.parse(fs.readFileSync(path.join(hudDir, 'layouts', 'aero.json'), 'utf8'));
assert(!aero.widgets.some((widget) => /^tp_|^tt_|^tpu_|^tyre_/ .test(widget.id || '')), 'Aero should replace tyre widgets with the music panel');
assert(aero.widgets.some((widget) => widget.id === 'media_title') && aero.widgets.some((widget) => widget.id === 'media_artist'),
    'Aero should show the Vector-style music title and artist');

const vectorStatus = vector.widgets.filter((widget) => widget.stripRow);
themes.forEach((name) => {
    const layout = JSON.parse(fs.readFileSync(path.join(hudDir, 'layouts', name + '.json'), 'utf8'));
    if (name !== 'runway' && name !== 'id8sport') {
        assert.deepStrictEqual(layout.widgets.filter((widget) => widget.stripRow), vectorStatus,
            name + ' should use the Vector bottom status strip');
    }
});

const id8sport = JSON.parse(fs.readFileSync(path.join(hudDir, 'layouts', 'id8sport.json'), 'utf8'));
assert(id8sport.widgets.some((widget) => widget.type === 'id8sport'), 'ID8 Sport should have its effect layer');
assert(id8sport.widgets.some((widget) => widget.text === '{{gear}}'), 'ID8 Sport should show the gear');
assert(id8sport.widgets.some((widget) => widget.text === '{{speed}}'), 'ID8 Sport should show the speed');
const id8Effect = id8sport.widgets.find((widget) => widget.type === 'id8sport');
assert(id8Effect.holeAim && id8Effect.holeAim[0] === 0.5 && id8Effect.holeAim[1] === 0.5,
    'ID8 Sport map crop should be centred so the car marker sits mid-window');

const runway = JSON.parse(fs.readFileSync(path.join(hudDir, 'layouts', 'runway.json'), 'utf8'));
assert(runway.widgets.some((widget) => widget.stripRow === 'l'), 'Runway should keep the left bottom status strip');
assert(runway.widgets.some((widget) => widget.stripRow === 'r'), 'Runway should keep the right bottom status strip');
// Runway's four-page BC widget: 0 now playing, 1 trip, 2 average, 3 map.
assert.strictEqual(runway._bcPages, 4, 'Runway should declare four BC pages');
assert.strictEqual(runway.mapLive, true, 'Runway should keep its map window live (no rebuild on map toggle)');
const rwEffect = runway.widgets.find((widget) => widget.type === 'runway');
assert(rwEffect && Array.isArray(rwEffect.hole) && rwEffect.holeWhen === 'bcPage:runway:3',
    'Runway should open the map hole only on BC page 3');
assert(rwEffect.hole[2] >= 700, 'Runway map hole should cover the full left frame (shader trims it to the rail)');
assert(rwEffect.holeAim && rwEffect.holeAim[0] === 0.5 && rwEffect.holeAim[1] === 0.5,
    'Runway map crop should be centred so the car marker sits mid-window');
[0, 1, 2].forEach((page) => assert(runway.widgets.some((widget) => widget.showWhen === 'bcPage:runway:' + page),
    'Runway BC page ' + page + ' should have visible text'));
assert(runway.widgets.some((widget) => widget.text === '{{mediaTitle}}' && widget.showWhen === 'bcPage:runway:0'),
    'Runway now-playing page should show the live title');
assert(runway.widgets.some((widget) => widget.text === '{{mediaLyric:12}}'), 'Runway should show live lyrics');
assert(runway.widgets.some((widget) => widget.text === '{{avgCons}}') && runway.widgets.some((widget) => widget.text === '{{avgSpeed}}'),
    'Runway should show live average consumption and speed');
assert(shaders.runway.includes('uniform float u_bc;') && hudSource.includes("c.uniform(ref, 'u_bc', [0])"),
    'Runway shader and hud.js should agree on the u_bc page uniform');
assert(!app.settings.some((setting) => setting.key === 'runwayLeft'), 'the obsolete runwayLeft setting should be removed');
// every now-playing row and average caption/value must be centred on the panel axis x=330 (box left = 330 - w/2);
// the scale ticks are intentionally placed at 190 / 330 / 470, so exclude the numeric font.
const axis = 330;
runway.widgets.filter((widget) => /^bcPage:runway:[02]$/.test(widget.showWhen || '')
    && widget.align === 'center' && widget.font !== 'w_num2')
    .forEach((widget) => assert.strictEqual(widget.x + widget.w / 2, axis,
        widget.id + ' should be centred on the panel axis'));
// the three-digit "100" tick needs > 87 px (w_num2 advances 29 px) and must not be clipped
const tick100 = runway.widgets.find((widget) => widget.text === '100' && widget.font === 'w_num2');
assert(tick100 && tick100.w >= 90, 'the "100" average tick box must be wide enough (no clipping)');
// Giallo's left-panel music widget becomes a four-page BC widget (music / average / trip / map).
const giallo = JSON.parse(fs.readFileSync(path.join(hudDir, 'layouts', 'giallo.json'), 'utf8'));
assert.strictEqual(giallo._bcPages, 4, 'Giallo should declare four BC pages');
assert.strictEqual(giallo.mapLive, true, 'Giallo should keep its map window live (no rebuild on page change)');
const gialloBases = giallo.widgets.filter((widget) => widget.type === 'gibase');
assert(gialloBases.length === 2 && gialloBases.every((widget) => widget.holeWhen === 'bcPage:giallo:3'),
    'both Giallo backdrops should open the map hole on BC page 3');
assert(giallo.widgets.some((widget) => widget.text === '{{mediaTitle}}' && widget.showWhen === 'bcPage:giallo:0'),
    'Giallo now-playing page should show the live title');
assert(giallo.widgets.some((widget) => widget.text === '{{avgCons}}' && widget.showWhen === 'bcPage:giallo:1')
    && giallo.widgets.some((widget) => widget.text === '{{avgSpeed}}' && widget.showWhen === 'bcPage:giallo:1'),
    'Giallo average page should show live consumption and speed');
assert(giallo.widgets.some((widget) => widget.text === '{{tripDist}}' && widget.showWhen === 'bcPage:giallo:2'),
    'Giallo trip page should show live distance');
// the "media" cover art is gated on page 0 AND media playing (an ANDed showWhen)
assert(giallo.widgets.some((widget) => widget.type === 'mediaart' && widget.showWhen === 'bcPage:giallo:0&media'),
    'Giallo cover art should require the music page and a playing track');
assert(shaders.gibase.includes('uniform float u_bc;') && hudSource.includes("c.uniform(ref, 'u_bc', [this._bcPageOf('giallo')])"),
    'Giallo shader and hud.js should agree on the u_bc page uniform');
assert(!giallo.widgets.some((widget) => /mapUp/.test(String(widget.toggle))),
    'Giallo should not gate its BC widgets on the old mapUp toggle');

// Shak / EVO theme, ported from ShakHybridLab/apps (the neon hexagon race cluster).
const shak = JSON.parse(fs.readFileSync(path.join(hudDir, 'layouts', 'shak.json'), 'utf8'));
validator._validate(shak, 'shak');
assert.strictEqual(shak.theme, 'evo', 'Shak should use the evo colour theme');
assert(shak.widgets.some((widget) => widget.type === 'evo'), 'Shak should have its hexagon/backdrop effect layer');
assert(shak.widgets.some((widget) => widget.type === 'evobars'), 'Shak should have its bottom bars layer');
assert(shak.widgets.some((widget) => widget.type === 'evbars'), 'Shak should have its right-panel view bars');
assert(shak.widgets.some((widget) => widget.type === 'shiftlight' && widget.style === 'pills'), 'Shak shift light should use the pill style');
assert(shak.widgets.some((widget) => widget.type === 'emblem' && widget.name === 'shak'), 'Shak should draw the SHAK logo emblem');
assert(fs.existsSync(path.join(hudDir, 'emblems', 'shak.json')), 'Shak logo emblem asset should be packed');
assert(shaders.evo && shaders.evobars && shaders.evbars && shaders.shiftpills, 'Shak shaders should be exported');
assert(app.shared.includes('emblems.js') && app.shared.includes('shift_light.js'), 'Shak helper modules should be shared');
const shakPreview = JSON.parse(fs.readFileSync(path.join(hudDir, 'previews', 'shak.json'), 'utf8'));
assert(shakPreview.big && shakPreview.small, 'Shak should have both preview sizes');
assert(hudSource.includes("if (w.type === 'evo') {"), 'hud.js should drive the evo backdrop');
assert(hudSource.includes("this._hybridTachShak(w, rpm)"), 'hud.js should drive the evo rev band');
assert(hud_themes.THEMES.evo && hud_themes.THEMES.evo.name === 'Shak', 'evo colour theme should be registered');

// the Shak theme cycles its right-panel view with the BC button (viewSel, not bcPage)
assert(hudSource.includes("this.themeName === 'evo'") && hudSource.includes("this.ctx.settings.set('viewSel', next)"),
    'BC button should cycle the Shak theme right-panel view');
assert(app.settings.some((x) => x.key === 'viewSel' && x.options.some((o) => o[0] === 'gauges')),
    'viewSel setting should offer the gauges view');
