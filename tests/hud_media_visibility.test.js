'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');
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
const cover = fs.readFileSync(path.join(__dirname, 'fixtures', 'cover.jpg'));

let mapUp = false, mediaOn = true;
const hud = Object.create(HudApp.prototype);
hud.setting = (key) => key === 'mapUp' && mapUp;
hud._mediaOn = () => mediaOn;
hud.mediaCover = cover;
hud.mediaCoverRevision = 1;
hud.mediaArtError = null;
hud._blitDiff = (widget, pixels) => { widget.painted = pixels; };
const widget = { w: { type: 'mediaart', showWhen: 'mapMedia', w: 32, h: 32, radius: 5 }, last: null };

HudApp.prototype._update.call(hud, widget, Date.now(), false);
assert.strictEqual(widget.painted[(16 * 32 + 16) * 4 + 3], 0);

mapUp = true;
HudApp.prototype._update.call(hud, widget, Date.now(), false);
assert.strictEqual(widget.painted[(16 * 32 + 16) * 4 + 3], 255);

mediaOn = false;
HudApp.prototype._update.call(hud, widget, Date.now(), false);
assert.strictEqual(widget.painted[(16 * 32 + 16) * 4 + 3], 0);
