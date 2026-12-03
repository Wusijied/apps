'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Eta = require('../shared/nav_eta');

const now = Date.UTC(2026, 11, 3, 10, 30);
const finalInfo = {
    estimatedArrivalTime: { time: { hour: 17, minute: 4 } },
    travelTime: 2700,
    formattedDistance: { rawDistance: 12345 },
};
const decoded = Eta.decodeDestinationInfo(finalInfo);
assert.deepStrictEqual(decoded, { hour: 17, minute: 4, remainSec: 2700, remainMeters: 12345 });
assert.strictEqual(Eta.formatEta(decoded, now, -300), '17:04');

const timed = Eta.decodeDestinationInfo({ timeToDestination: 3600 });
assert.strictEqual(Eta.formatEta(timed, now, -300), '06:30');
assert.strictEqual(Eta.formatEta(timed, now + 60000, -300, now), '06:30');
let offsetAt = null;
Eta.formatEta(timed, now, (at) => { offsetAt = at; return -300; }, now);
assert.strictEqual(offsetAt, now + 3600000);
assert.strictEqual(Eta.decodeDestinationInfo([]), null);
assert.strictEqual(Eta.decodeDestinationInfo({ estimatedArrivalTime: { time: { hour: 24, minute: 0 } }, travelTime: 700000 }), null);

let routing = true;
const tracker = new Eta.DestinationTracker(() => routing);
tracker.update('guidance', 'finalDestinationInfo', finalInfo, now);
assert.strictEqual(tracker.text(-300, now), '17:04');
tracker.update('guidance', 'nextDestinationInfo', { arrivalTime: { hour: 8, minute: 0 } }, now + 1000);
assert.strictEqual(tracker.text(-300, now + 1000), '17:04');
tracker.update('phone', 'waypoints', { arrivalTime: { hour: 18, minute: 15 } }, now + 2000);
assert.strictEqual(tracker.text(-300, now + 2000), '18:15');
tracker.update('guidance', 'finalDestinationInfo', null, now + 2500);
assert.strictEqual(tracker.text(-300, now + 2500), '18:15');
assert.strictEqual(tracker.text(-300, now + Eta.STALE_MS + 2001), '--');
tracker.update('phone', 'waypoints', [], now + 3000);
assert.strictEqual(tracker.text(-300, now + 3000), '--');
routing = false;
tracker.update('guidance', 'finalDestinationInfo', finalInfo, now + 4000);
assert.strictEqual(tracker.text(-300, now + 4000), '--');

const layoutsDir = path.join(__dirname, '../apps/cluster_themes/hud/layouts');
const fontsDir = path.join(__dirname, '../apps/cluster_themes/hud/fonts');
const etaFont = JSON.parse(fs.readFileSync(path.join(fontsDir, 'r_label.json'), 'utf8'));
const etaTextWidth = '23:59'.split('').reduce((width, char) => width + (etaFont.glyphs[char] ? etaFont.glyphs[char].advance : 0), 0);
assert(etaFont.cellHeight <= 30);
assert(etaFont.glyphs[':']);
assert(etaTextWidth <= 220);
['gt3', 'sport', 'm', 'mview', 'vector'].forEach((name) => {
    const layout = JSON.parse(fs.readFileSync(path.join(layoutsDir, name + '.json'), 'utf8'));
    const eta = layout.widgets.find((widget) => widget.id === 'map_eta');
    assert(eta && eta.font === 'r_label' && eta.text === '到达时间 {{navEta}}' && eta.h === 30, name + ' arrival text should fit its widget');
});
