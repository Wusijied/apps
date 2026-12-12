'use strict';
/**
 * bc_button.js - the BC button at the end of the left stalk (ported from sargsyanvlad/neskuchno's
 * shared/nsk_bc.js, adapted to this app's ids and settings).
 *
 *   - A short press of BC turns the shown theme's widget to its next page; a longer hold is BMW's.
 *   - The press comes in the left stalk's switches: de.bmw.body.Light, IndicatorSteeringColumn (and
 *     ...Complete), a bit field: 64 while BC is held, the other bits the indicators and the main beam;
 *     255 means no value. NOTE: as Neskuchno's own README says, this car may not send the field yet;
 *     every raw value is logged so a driver can tell us whether it does.
 *   - A short press counts when BC is let go, held under LONG_MS. A button already held as the app
 *     starts is not a press; the same press from the second field, or a bounce, within AGAIN_MS is one.
 *   - Read only: nothing is ever sent to the car. Plain Node 8; never throws.
 */
const BC_BIT = 64;
const LONG_MS = 1000;
const AGAIN_MS = 250;
const SETTLE_MS = 3000;          // a first value with BC down this long after the start is a real press (the car may send only changes)
const LOG_MAX = 60;              // raw values in the log: the first of each field, then each change, at most this many lines

/** The number in a value of the stalk's field (a struct with operationColumnStalks, any case, or a bare number): 0..254, or null. */
function stalksOf(v) {
    let n = v;
    if (v && typeof v === 'object') {
        const k = Object.keys(v).filter((x) => /^operationcolumnstalks$/i.test(x))[0];
        n = k === undefined ? null : v[k];
    }
    if (typeof n === 'string' && /^\d+$/.test(n)) n = Number(n);
    return typeof n === 'number' && isFinite(n) && n >= 0 && n < 255 && Math.floor(n) === n ? n : null;
}

class BcButton {
    /** o: { onPress(heldMs, field), log, now: () => ms (tests) } */
    constructor(o) {
        o = o || {};
        this.onPress = o.onPress || function () {};
        this.log = o.log || { info: function () {} };
        this.now = o.now || Date.now;
        this.t0 = this.now();
        this.fields = {};             // field -> { down: null|bool, at, armed }
        this.last = -Infinity;        // when the last press counted
        this.presses = 0;
        this.longs = 0;
        this.lines = 0;
        this.raw = {};                // field -> its last raw value (JSON), for the log
    }

    /** One value of a stalk field as the car sent it. */
    feed(field, v) {
        try { this._feed(field, v); } catch (e) { /* a value we cannot read changes nothing */ }
    }

    _feed(field, v) {
        const t = this.now(), j = JSON.stringify(v === undefined ? null : v).slice(0, 160);
        if (this.raw[field] !== j && this.lines < LOG_MAX) {
            this.lines++;
            this.log.info('BC stalk ' + field + (this.raw[field] === undefined ? ': first value ' : ': ') + j);
        }
        this.raw[field] = j;
        const n = stalksOf(v);
        if (n === null) return;
        const down = (n & BC_BIT) !== 0;
        let s = this.fields[field];
        if (!s) {
            s = this.fields[field] = { down: down, at: t, armed: down && t - this.t0 >= SETTLE_MS };
            return;
        }
        if (down === s.down) return;
        s.down = down;
        if (down) { s.at = t; s.armed = true; return; }
        if (!s.armed) return;
        s.armed = false;
        const held = t - s.at;
        if (held >= LONG_MS) {
            this.longs++;
            if (this.lines < LOG_MAX) { this.lines++; this.log.info('BC held ' + held + ' ms (' + field + '): a long press, left to BMW'); }
            return;
        }
        if (held < 0 || (t >= this.last && t - this.last < AGAIN_MS)) return;      // the other field's copy of the same press, or a bounce
        this.last = t;
        this.presses++;
        this.onPress(held, field);
    }
}

BcButton.stalksOf = stalksOf;
BcButton.BC_BIT = BC_BIT;
BcButton.LONG_MS = LONG_MS;
BcButton.AGAIN_MS = AGAIN_MS;
module.exports = BcButton;
