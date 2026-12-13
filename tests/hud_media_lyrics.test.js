'use strict';

/**
 * Live lyrics interface: the TITLE slot of HmiMediaState.playerMetadata and of
 * MediaPlayer.currentItemMetadata (key 3) carries the current lyric line, which advances while the
 * song plays. Mirrors the cockpit-plus theme's approach.
 */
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
let HudApp, CoverArt;
try {
    HudApp = require('../shared/hud');
    CoverArt = require('../shared/cover_art');
} finally {
    Module._load = load;
}

function makeHud() {
    const hud = Object.create(HudApp.prototype);
    hud.setting = () => false;
    hud.media = null;
    hud.log = { info() {}, warn() {} };
    hud.mediaArt = new CoverArt.MediaCover(() => {}, () => {});
    hud._blitDiff = () => {};
    hud.mediaCoverActivityAt = -Infinity;
    hud.mediaCoverActivityTrackId = null;
    return hud;
}

(async function () {
    const hud = makeHud();
    let pass = 0;
    const t = (name, fn) => { fn(); pass++; console.log('ok - ' + name); };

    // 1. HmiMediaState TITLE line becomes the lyric and shows through {{mediaLyric}}.
    t('HMI TITLE line is captured as the lyric', () => {
        HudApp.prototype._mediaFeed.call(hud, 'meta', {
            firstLineText: 'First lyric line', firstLineType: 3,
            secondLineText: 'Jay Chou', secondLineType: 1, trackId: 1,
        });
        assert.strictEqual(hud.media.title, 'First lyric line');
        assert.strictEqual(hud.media.lyric, 'First lyric line');
        assert.strictEqual(HudApp.prototype._token.call(hud, 'mediaLyric'), 'First lyric line');
    });

    // 2. A new line on the same artist/track overrides the old one and resets the marquee clock.
    const firstAt = hud.media.lyricSinceMs;
    t('next lyric line on same track overrides and resets clock', () => {
        HudApp.prototype._mediaFeed.call(hud, 'meta', {
            firstLineText: 'Second lyric line', firstLineType: 3,
            secondLineText: 'Jay Chou', secondLineType: 1, trackId: 1,
        });
        assert.strictEqual(hud.media.lyric, 'Second lyric line');
        assert(hud.media.lyricSinceMs >= firstAt, 'lyricSinceMs must advance');
        assert.strictEqual(hud.media.title, 'Second lyric line');
    });

    // 3. Live MediaPlayer currentItemMetadata (key 3) overrides a stale idle HMI line.
    t('MediaPlayer key=3 lyric overrides stale HMI line', () => {
        // A different source's lyric with no artist yet: artistOk passes (artist unknown on slot? no,
        // slot artist is 'Jay Chou'), so supply the matching artist key=5 to prove routing works.
        HudApp.prototype._mediaFeed.call(hud, 'mediaFile', [
            { key: 3, value: 'Live lyric from Bluetooth' },
            { key: 5, value: 'Jay Chou' },
        ]);
        assert.strictEqual(hud.media.lyric, 'Live lyric from Bluetooth');
    });

    // 4. A stale instance with a different artist must NOT overwrite the active lyric.
    t('lyric from a different artist is ignored', () => {
        HudApp.prototype._mediaFeed.call(hud, 'mediaFile', [
            { key: 3, value: 'Wrong stale source' },
            { key: 5, value: 'Someone Else' },
        ]);
        assert.strictEqual(hud.media.lyric, 'Live lyric from Bluetooth');
    });

    // 5. Nested {stringValue} payloads decode too.
    t('nested stringValue lyric decodes', () => {
        HudApp.prototype._mediaFeed.call(hud, 'mediaFile', {
            metadata: [
                { key: 3, value: { stringValue: 'Nested lyric line' } },
                { key: 5, value: { stringValue: 'Jay Chou' } },
            ],
        });
        assert.strictEqual(hud.media.lyric, 'Nested lyric line');
    });

    // 6. Long lyric lines scroll within the :<n> window; short ones pass through.
    t('long lyric scrolls within the character window', () => {
        hud.media.lyric = 'This is a very long lyric line that must scroll';
        hud.media.lyricSinceMs = Date.now();
        const capped = HudApp.prototype._token.call(hud, 'mediaLyric:10');
        assert.strictEqual(Array.from(capped).length, 10, 'window caps at 10 chars');
        const full = HudApp.prototype._token.call(hud, 'mediaLyric');
        assert(full.length > 0);
    });

    console.log('# pass ' + pass);
})().catch((e) => { console.error(e); process.exit(1); });
