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
