'use strict';

// Boot fast path (0.22.0): verify the startup optimisations keep the engine's final state intact.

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

// 1) ready handler: two 'ready' events in the same turn coalesce into ONE scheduled rebuild,
//    and the rebuild itself is deferred (not run inside the ready callback).
{
    const c = new (require('events').EventEmitter)();
    c.backend = 'test'; c.hostLayers = false;
    const hud = Object.create(HudApp.prototype);
    hud.ci = 0;
    hud.target = 'panel';
    hud.waze = null;
    hud.log = { info() {}, warn() {} };
    hud._status = () => {};
    let rebuilds = 0, tails = 0;
    hud._rebuild = () => { rebuilds++; };
    hud._bootTail = () => { tails++; };   // 0.22.1: ready path also kicks the deferred tail (once)
    hud._guard = (name, fn) => fn();
    hud.bootRebuildScheduled = false;

    hud._wireClientEvents(c, 0);
    c.emit('ready');
    c.emit('ready'); // second ready in the same turn must be a no-op
    // deferred: not yet run inside the callback
    assert.strictEqual(rebuilds, 0, 'rebuild must be deferred out of the ready callback');
    assert.strictEqual(hud.bootRebuildScheduled, true, 'a rebuild is scheduled');

    const wait = setImmediate(() => {
        try {
            assert.strictEqual(rebuilds, 1, 'two readies in one turn produce exactly one rebuild');
            assert.strictEqual(tails, 1, 'the deferred boot tail starts once after the first frame');
            assert.strictEqual(hud.bootRebuildScheduled, false, 'the schedule flag is cleared after running');
            // a fresh ready in a later turn schedules a fresh rebuild
            c.emit('ready');
            const wait2 = setImmediate(() => {
                try { assert.strictEqual(rebuilds, 2, 'a later ready schedules a new rebuild'); }
                catch (e) { clearImmediate(wait2); console.error(e); process.exitCode = 1; }
            });
        } catch (e) { clearImmediate(wait); console.error(e); process.exitCode = 1; }
    });
}

// 2) _quickTick is still present and only refreshes fast (rate < TICK_MS) text widgets.
{
    const hud = Object.create(HudApp.prototype);
    const updated = [];
    hud.client = { ready: true };
    hud.widgets = new Map([
        ['fast', { w: { id: 'fast', type: 'text', rate: 45 } }],
        ['slow', { w: { id: 'slow', type: 'text', rate: 50 } }],
    ]);
    hud._guard = (name, fn) => fn();
    hud._update = (item) => updated.push(item.w.id);
    hud._quickTick();
    assert.deepStrictEqual(updated, ['fast'], '_quickTick still refreshes only rate<TICK_MS widgets');
}

// 3) Boot priority (0.22.1): the deferred tail is idempotent and clears its fallback timer.
{
    const hud = Object.create(HudApp.prototype);
    hud.config = {};
    hud.bootTailDone = false;
    hud.bootTailT = setTimeout(() => { throw new Error('fallback timer should be cleared'); }, 1);
    let dme = 0, waze = 0, timers = 0;
    hud._startDme = () => { dme++; };
    hud.waze = { start() { waze++; } };
    hud._wazeWant = () => {};
    const origSetInterval = global.setInterval;
    global.setInterval = () => { timers++; return 12345; };
    try {
        hud._bootTail();
        hud._bootTail();   // second call must be a no-op
    } finally {
        global.setInterval = origSetInterval;
    }
    assert.strictEqual(dme, 1, 'DME starts exactly once');
    assert.strictEqual(waze, 1, 'Waze starts exactly once');
    assert.strictEqual(timers, 2, 'theme + status timers registered once (2 intervals)');
    assert.strictEqual(hud.bootTailDone, true, 'tail marked done');
}

setTimeout(() => {}, 5);
