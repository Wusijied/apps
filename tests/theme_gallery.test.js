'use strict';

const assert = require('assert');
const Module = require('module');
const load = Module._load;
Module._load = function (request, parent, isMain) {
    if (parent && parent.filename.endsWith('/shared/page.js')) {
        if (request === './kit/gauges') return { withAlpha: (color) => color };
        if (request === './kit/themes') return { THEMES: { m_tricolour: {} } };
        if (request === './previews') return { get: () => null };
        if (request === './sensors' || request === './visible' || request === './badges' || request === './tz') return {};
    }
    return load.call(this, request, parent, isMain);
};
let Page;
try {
    Page = require('../shared/page');
} finally {
    Module._load = load;
}

const page = Object.create(Page.prototype);
const looks = Array.from({ length: 19 }, (_, i) => 'theme' + (i + 1));
const targets = {};
const canvas = {
    card() {},
    roundRect() {},
    strokeRoundRect() {},
    text() {},
    textWidth(text, size) { return String(text).length * size; },
    target(x, y, w, h, run, key) { targets[key] = run; },
};
page.cfg = { what: 'cluster', look: { style: 'hero', tags: {} } };
page.lookPage = 0;
page.lookPageTheme = null;
page.shownName = () => 'theme10';
page.looks = () => looks;
page.layoutName = (name) => name;
page.tag = () => '';
page.yieldNote = () => null;
page.get = () => false;
page.toggleRow = () => 1;
page.pickRow = () => {};
page.picture = () => {};
page.kick = () => {};

const themeTargets = () => Object.keys(targets).filter((key) => key.indexOf('look:theme') === 0);
const clearTargets = () => Object.keys(targets).forEach((key) => delete targets[key]);
page.lookHero(canvas, 520);
assert.strictEqual(page.lookPage, 1, 'open on the page containing the current theme');
assert.strictEqual(themeTargets().length, 8, 'show at most eight themes at once');

targets['look:next']();
clearTargets();
page.lookHero(canvas, 520);
assert.strictEqual(page.lookPage, 2, 'next page should be reachable');
assert.strictEqual(themeTargets().length, 3, 'last page should show the remaining themes');

targets['look:previous']();
clearTargets();
page.lookHero(canvas, 520);
assert.strictEqual(page.lookPage, 1, 'previous page should return to the prior themes');

page.shownName = () => 'theme2';
clearTargets();
page.lookHero(canvas, 520);
assert.strictEqual(page.lookPage, 0, 'follow the current theme when it changes');

let loopCallback, renders = 0, now = 1000;
const oldNow = Date.now;
Date.now = () => now;
try {
    const p = Object.create(Page.prototype);
    p.ctx = { loop(name, fps, fn) { loopCallback = fn; return { kick() {} }; }, settings: { onChange() {} }, onLayout() {} };
    p.hud = { onStatus() {} };
    p.render = () => { renders++; return 'drawn'; };
    p.start();
    assert.strictEqual(loopCallback(), 'drawn');
    assert.strictEqual(loopCallback(), null);
    now += 499;
    assert.strictEqual(loopCallback(), null);
    now++;
    assert.strictEqual(loopCallback(), 'drawn');
    p.kick();
    assert.strictEqual(loopCallback(), 'drawn');
    assert.strictEqual(renders, 4);
} finally {
    Date.now = oldNow;
}
