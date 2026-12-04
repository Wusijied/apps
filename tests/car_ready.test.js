'use strict';

const assert = require('assert');
const Car = require('../kit/runtime/car');

async function run() {
    const subscription = { proxy: { getValue() {} }, error: null, available: true };
    const events = [];
    const originalSetInterval = global.setInterval;
    global.setInterval = () => 0;
    try {
        const car = new Car({
            spec: { config: {} },
            settings: { get: () => 'off' },
            signals: {
                watch: (iface, instance, handlers) => {
                    events.push({ iface, instance, handlers });
                    return Promise.resolve(subscription);
                },
            },
            log: { info() {}, warn() {} },
        }, [], {
            'example.Interface': {
                $instance: 'front',
                $onReady: (sub) => events.push(sub),
                sample: () => {},
            },
        });
        await Promise.resolve();
        await Promise.resolve();
        assert.strictEqual(events[0].iface, 'example.Interface');
        assert.strictEqual(events[0].instance, 'front');
        assert.strictEqual(events[0].handlers.sample instanceof Function, true);
        assert.strictEqual(events[1], subscription);
        assert.strictEqual(car.subs[0], subscription);
    } finally {
        global.setInterval = originalSetInterval;
    }
}

run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
