'use strict';

const assert = require('assert');
const Nav = require('../shared/nav');

const tracker = Nav.Tracker();
tracker.field('androidauto', 'projectedGuidanceActive', true, 1000);
tracker.field('guidance', 'guidanceState', 'INACTIVE', 1001);
tracker.field('guidance', 'conclusiveDart', {
    maneuver: {
        intersection: {
            direction: 'RIGHT',
            formattedDistance: { distance: '500', unit: 'METER' },
        },
    },
}, 1002);

const view = tracker.view('route', 5000);
assert(view.show);
assert.strictEqual(view.show.dir, 'RIGHT');
assert.strictEqual(view.show.src, 'dart');

tracker.field('androidauto', 'projectedGuidanceActive', false, 5001);
assert.strictEqual(tracker.view('route', 5001).show, null);

const promoted = Nav.decodeEvents({
    GuidanceEventListError: 'NO_ERROR',
    viewContent: [{ eventsInView: [
        { passiveManeuver: { formattedDistance: { distance: '500', unit: 'METER' } } },
        { intersection: { direction: 'RIGHT', formattedDistance: { distance: '250', unit: 'METER' } } },
    ] }],
});
assert.strictEqual(promoted.events[0].dir, 'RIGHT');
assert.strictEqual(promoted.events[0].passive, undefined);

const ongoing = Nav.decodeEvents({
    GuidanceEventListError: 'NO_ERROR',
    viewContent: [{ eventsInView: [
        { passiveManeuver: { formattedDistance: { distance: '500', unit: 'METER' } } },
        { intersection: { direction: 'RIGHT', formattedDistance: { distance: '2', unit: 'KILOMETER' } } },
    ] }],
});
assert.strictEqual(ongoing.events[0].dir, 'RIGHT');
assert.strictEqual(ongoing.events[0].passive, undefined);
