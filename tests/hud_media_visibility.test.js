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
let CoverArt;
try {
    HudApp = require('../shared/hud');
    CoverArt = require('../shared/cover_art');
} finally {
    Module._load = load;
}
const cover = fs.readFileSync(path.join(__dirname, 'fixtures', 'cover.jpg'));

let mapUp = false;
const hud = Object.create(HudApp.prototype);
hud.setting = (key) => key === 'mapUp' && mapUp;
hud.mediaCover = null;
hud.mediaCoverTrackId = null;
hud.mediaCoverAt = -Infinity;
hud.mediaCoverActivityAt = -Infinity;
hud.mediaCoverActivityTrackId = null;
hud.mediaCoverRevision = 0;
hud.mediaArtError = null;
hud.media = null;
hud.log = { info() {}, warn() {} };
hud.mediaArt = new CoverArt.MediaCover((image) => {
    hud.mediaCover = image;
    hud.mediaCoverTrackId = image && image.trackId;
    hud.mediaCoverAt = image ? Date.now() : -Infinity;
    hud.mediaCoverRevision++;
}, (error) => HudApp.prototype._mediaArtFailure.call(hud, error));
hud._blitDiff = (widget, pixels) => { widget.painted = pixels; };
const widget = { w: { type: 'mediaart', showWhen: 'mapMedia', w: 32, h: 32, radius: 5 }, last: null };

const cut = Math.floor(cover.length / 2);
(async function () {
    HudApp.prototype._mediaFeed.call(hud, 'cover', {
        data: cover.slice(0, cut), totalSize: cover.length, offset: 0, trackId: 'new-track',
    });
    HudApp.prototype._mediaFeed.call(hud, 'meta', {
        firstLineText: 'Song title',
        firstLineType: 3,
        secondLineText: 'Artist',
        secondLineType: 1,
        trackId: 'new-track',
    });
    HudApp.prototype._mediaFeed.call(hud, 'cover', {
        data: cover.slice(cut), totalSize: cover.length, offset: cut, trackId: 'new-track',
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.strictEqual(hud.mediaCover.width, 176);
    assert.strictEqual(hud.mediaCover.byteLength, cover.length);

    HudApp.prototype._mediaFeed.call(hud, 'progress', { elapsed: 42, total: 180, trackId: 'new-track' });
    HudApp.prototype._mediaFeed.call(hud, 'meta', {
        firstLineText: 'Next lyric line',
        firstLineType: 3,
        secondLineText: 'Artist',
        secondLineType: 1,
        trackId: 'new-track',
    });
    assert.strictEqual(hud.media.elapsed, 42);
    assert.strictEqual(hud.media.total, 180);
    assert.strictEqual(hud.mediaCover.width, 176);

    HudApp.prototype._update.call(hud, widget, Date.now(), false);
    assert.strictEqual(widget.painted[(16 * 32 + 16) * 4 + 3], 0);

    mapUp = true;
    HudApp.prototype._update.call(hud, widget, Date.now(), false);
    assert.strictEqual(widget.painted[(16 * 32 + 16) * 4 + 3], 255);

    HudApp.prototype._mediaFeed.call(hud, 'meta', {
        firstLineText: 'Song title',
        firstLineType: 3,
        secondLineText: 'Unknown Album',
        secondLineType: 2,
        trackId: 'unknown-album-track',
    });
    assert.strictEqual(hud.media.title, 'Song title');
    assert.strictEqual(hud.media.artist, 'Song title');

    HudApp.prototype._mediaFeed.call(hud, 'meta', {
        firstLineText: 'Next song',
        firstLineType: 3,
        secondLineText: 'Artist',
        secondLineType: 1,
        trackId: 'next-track',
    });
    HudApp.prototype._update.call(hud, widget, Date.now(), false);
    assert.strictEqual(widget.painted[(16 * 32 + 16) * 4 + 3], 0);
    hud.mediaArt.stop();
})().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
