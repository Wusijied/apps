#!/usr/bin/env python3
"""Idempotent port of the ShakTheme "Shak"/EVO cluster theme (ShakHybridLab/apps, v0.24.8)
into this repo's diverged cluster_themes engine. Adds, never overwrites existing themes.
Run: python3 tools/port_shak_evo.py
"""
import json, os, re, shutil, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SAK = '/root/.codebuddy/artifact/2f8a7d30-9c21-4f0b-1d95-9330c8e5d000/shak_apps/bimmer'
APP = os.path.join(ROOT, 'apps', 'cluster_themes')
HUD = os.path.join(APP, 'hud')
SHARED = os.path.join(ROOT, 'shared')

log = []
def note(m): log.append(m); print(m)

def read(p):
    with open(p, encoding='utf-8') as f: return f.read()
def write(p, s):
    with open(p, 'w', encoding='utf-8') as f: f.write(s)
def ins_once(src, anchor, addition, where='before', label=''):
    marker = addition.strip().split('\n')[0][:60]
    if marker and marker in src:
        note('  skip (already): ' + (label or marker)); return src
    idx = src.find(anchor)
    if idx < 0:
        raise SystemExit('ANCHOR NOT FOUND: ' + anchor[:80])
    pos = idx if where == 'before' else idx + len(anchor)
    note('  inserted: ' + (label or marker)); return src[:pos] + addition + src[pos:]

# ---------------------------------------------------------------- resources
note('== resources ==')
os.makedirs(os.path.join(HUD, 'emblems'), exist_ok=True)
# fonts (only the ones missing locally; keep local copies of shared names)
# the zoom bakes too: the Shak scale numbers grow to a bigger bake when the needle reaches them
for f in ['e_big','e_gear','e_mode','e_rnum','e_snum','e_speed','e_unit','e_val','m_name','mode',
          'e_rnum_z','e_rnum_m','e_snum_z','e_snum_m']:
    dst = os.path.join(HUD, 'fonts', f + '.json')
    if not os.path.exists(dst):
        shutil.copy(os.path.join(SAK, 'apps/shaktheme/hud/fonts', f + '.json'), dst)
        note('  font + ' + f)
# emblem (SHAK logo, baked RGBA picture)
shutil.copy(os.path.join(SAK, 'apps/shaktheme/hud/emblems/shak.json'),
            os.path.join(HUD, 'emblems', 'shak.json'))
note('  emblem shak.json')
# layout + preview -> name it "shak" in this app
# (the layout is not overwritten when it already exists: ours has been changed since the port)
layout_dst = os.path.join(HUD, 'layouts', 'shak.json')
if os.path.exists(layout_dst):
    note('  layout shak.json kept (changed since the port)')
else:
    shutil.copy(os.path.join(SAK, 'apps/shaktheme/hud/layouts/evo.json'), layout_dst)
    note('  layout shak.json')
shutil.copy(os.path.join(SAK, 'apps/shaktheme/hud/previews/evo.json'),
            os.path.join(HUD, 'previews', 'shak.json'))
note('  preview shak.json')
# helper modules
shutil.copy(os.path.join(SAK, 'shared/emblems.js'), os.path.join(SHARED, 'emblems.js'))
note('  shared/emblems.js')
shutil.copy(os.path.join(SAK, 'shared/shift_light.js'), os.path.join(SHARED, 'shift_light.js'))
note('  shared/shift_light.js')

# ---------------------------------------------------------------- shaders.js
note('== shaders.js ==')
p = os.path.join(SHARED, 'shaders.js'); s = read(p)
shader_blocks = ''
for name in ['EVO','EVOBARS','EVBARS','MPANEL','NLINE','SHIFTPILLS']:
    block = read(os.path.join(os.path.dirname(__file__), '..', '..', '..',
                '..', 'port_blocks', name + '.txt')) if False else None
# read blocks from the scratch extraction dir
BLOCKS = '/root/.codebuddy/artifact/2f8a7d30-9c21-4f0b-1d95-9330c8e5d000/port_blocks'
for name in ['EVO','EVOBARS','EVBARS','MPANEL','NLINE','SHIFTPILLS']:
    if 'const ' + name + ' =' not in s:
        shader_blocks += read(os.path.join(BLOCKS, name + '.txt')) + '\n\n'
        note('  shader + ' + name)
anchor = 'module.exports = { shiftbar:'
s = ins_once(s, anchor, '// ---- ShakTheme / EVO theme shaders (ported from ShakHybridLab/apps) ----\n' + shader_blocks + '\n', label='shader consts')
# exports
old = "module.exports = { shiftbar: SHIFTBAR,"
new = "module.exports = { evo: EVO, evobars: EVOBARS, evbars: EVBARS, nline: NLINE, shiftpills: SHIFTPILLS, mpanel: MPANEL, shiftbar: SHIFTBAR,"
if 'evo: EVO,' not in s:
    s = s.replace(old, new, 1); note('  shader exports +')
write(p, s)

# ---------------------------------------------------------------- hud_themes.js
note('== hud_themes.js ==')
p = os.path.join(SHARED, 'hud_themes.js'); s = read(p)
if '    evo: {' not in s:
    evo = '''    evo: {
        name: 'Shak',
        fg: [246, 247, 252, 255], dim: [178, 182, 198, 255], track: [60, 62, 72, 255], arc: [255, 46, 194, 255],
        glow: 0, stripe: false,
        bar: { low: [80, 150, 255], mid: [246, 247, 252], high: [255, 42, 42], midAt: 'shift' },
        rev: { from: [80, 150, 255], to: [255, 90, 190] },
        bg: [0, 0, 0, 255], panel: [0, 0, 0, 255], line: [255, 46, 194, 255], head: [226, 228, 232, 255],
        ink: [12, 12, 14, 255], accent: [255, 60, 200, 255], well: [0, 0, 0, 255],
        faint: [120, 124, 140, 255],
    },
'''
    s = ins_once(s, 'const THEMES = {\n', evo, where='after', label='evo colour theme')
if 'orange: [255, 140, 18]' not in s:
    s = s.replace("const LIGHTS = { green: [47, 210, 122], yellow: [255, 194, 26], red: [255, 42, 42], blue: [40, 110, 255] };",
                  "const LIGHTS = { green: [47, 210, 122], yellow: [255, 194, 26], red: [255, 42, 42], blue: [40, 110, 255], orange: [255, 140, 18] };")
    note('  LIGHTS.orange +')
write(p, s)

# ---------------------------------------------------------------- layouts.js TYPES
note('== layouts.js ==')
p = os.path.join(SHARED, 'layouts.js'); s = read(p)
if '    evo: [],' not in s:
    s = s.replace("    text: ['text', 'font'],",
        "    evo: [], evobars: [], evbars: [], nline: [], shiftlight: [],\n    text: ['text', 'font'],", 1)
    note('  TYPES + evo/evobars/evbars/nline/shiftlight')
write(p, s)

# ---------------------------------------------------------------- icons.js
note('== icons.js ==')
p = os.path.join(SHARED, 'icons.js'); s = read(p)
# helper funcs needed by the new icons
helpers = """
function rect(px, py, cx, cy, hx, hy) {
    const dx = Math.abs(px - cx) - hx, dy = Math.abs(py - cy) - hy;
    return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
}
function cone(px, py, ax, ay, ar, bx, by, br) {
    const bax = bx - ax, bay = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * bax + (py - ay) * bay) / (bax * bax + bay * bay)));
    return Math.hypot(px - (ax + bax * t), py - (ay + bay * t)) - (ar + (br - ar) * t);
}
const drop = (px, py) => Math.min(cone(px, py, 0.5, 0.06, 0.0, 0.5, 0.62, 0.3), disc(px, py, 0.5, 0.62, 0.3));
const tube = (px, py) => cone(px, py, 0.36, 0.2, 0.115, 0.36, 0.62, 0.115);
const tubeC = (px, py) => cone(px, py, 0.5, 0.18, 0.12, 0.5, 0.6, 0.12);
"""
if 'function rect(px, py, cx, cy, hx, hy)' not in s:
    s = ins_once(s, '/** Distance (in box units)', helpers, label='icon helpers')
# new icons
shak_icons = read(os.path.join(SAK, 'shared/icons.js'))
icon_names = ['oilPour','tempOut','tempWave','battBolt','fuelPump','fuelBolt','battery','cam',
              'snow','warn','leaf','stopwatch','flag','signDisc','signRing','ring']
add = ''
for name in icon_names:
    m = re.search(r'^    ' + name + r': \(x, y\) => (?:.*\n)*?(?=^    [a-zA-Z]+: |\n\};)', shak_icons, re.M)
    if m and ('    ' + name + ':') not in s:
        add += m.group(0)
        note('  icon + ' + name)
if add:
    s = ins_once(s, 'const ICONS = {\n', add, where='after', label='new icons')
write(p, s)

# ---------------------------------------------------------------- hud.js
note('== hud.js ==')
p = os.path.join(SHARED, 'hud.js'); s = read(p)
# requires
if "require('./emblems')" not in s:
    s = s.replace("const { paintIcon } = require('./icons');",
        "const { paintIcon } = require('./icons');\nconst { paintEmblem } = require('./emblems');\nconst { shiftLightState } = require('./shift_light');", 1)
# effect fs: shiftlight pills -> shiftpills shader
if "w.style === 'pills' ? shaders.shiftpills" not in s:
    s = s.replace("fs: w.type === 'swatch' ? calibration.SWATCH : shaders[w.type]",
                  "fs: w.type === 'swatch' ? calibration.SWATCH : (w.type === 'shiftlight' && w.style === 'pills' ? shaders.shiftpills : shaders[w.type])", 1)
    note('  effect fs shiftlight pills +')
    note('  requires +')
# IMAGE_TYPES: add emblem
if 'emblem: true' not in s:
    s = s.replace('garland: true, nav: true };', 'garland: true, nav: true, emblem: true };', 1)
    note('  IMAGE_TYPES emblem +')
# constants
consts = """
const ZONE_RGB = [[0.97, 0.98, 1.0], [1.0, 0.68, 0.1], [1.0, 0.18, 0.24]];
const PEAK_HOLD_MS = 1500, PEAK_FALL = 0.001, ZONE_EASE_MS = 140;
const HY_BLUE = [77, 191, 255, 255], HY_GREEN = [51, 217, 128, 255];
const SPEED_SCALE_SHAK = { us: [0, 20, 40, 60, 80, 100, 120, 160, 200], metric: [0, 30, 60, 90, 120, 150, 180, 250, 320] };
"""
if 'const ZONE_RGB =' not in s:
    s = ins_once(s, 'const IMAGE_TYPES = {', consts, label='shak consts')
# helpers (insert before _redMarks)
helpers_js = """
    _barRawShak(name) { const v = this._raw(name); return v; }
    _easeShak(key, target, now) {
        const e = this.zoneEase || (this.zoneEase = {}), st = e[key] || (e[key] = { v: target, t: now });
        const k = 1 - Math.exp(-Math.min(500, Math.max(0, now - st.t)) / ZONE_EASE_MS);
        st.t = now; st.v += (target - st.v) * k;
        if (Math.abs(target - st.v) < 0.02) st.v = target;
        return st.v;
    }
    _peakRevShak(x, v, now, off) {
        if (off) { x.pk = null; return 0; }
        const p = x.pk || (x.pk = { v, at: now, t: now });
        if (v >= p.v) { p.v = v; p.at = now; } else if (now - p.at > PEAK_HOLD_MS) p.v = Math.max(v, p.v - (now - p.t) * PEAK_FALL);
        p.t = now;
        return p.v > v + 0.03 ? Math.round(p.v * 200) / 200 : 0;
    }
    _zoneRevShak(max) {
        const rpm = this._raw('rpm'); if (!isNum(rpm) || !(max > 0)) return 0;
        const [red, orange] = this._redMarks(max), f = rpm / max;
        return f >= red ? 2 : f >= orange ? 1 : 0;
    }
    _zoneSpeedShak() {
        const lim = this.ctx.settings.item('speedZone') ? this.setting('speedZone') : 0, v = this._raw('speed');
        if (!isNum(lim) || !(lim > 0) || !isNum(v)) return 0;
        return v >= lim ? 2 : v >= lim * 0.85 ? 1 : 0;
    }
    _zoneRgbShak(z) {
        const i = Math.min(1, Math.max(0, Math.floor(z))), f = Math.min(1, Math.max(0, z - i)), a = ZONE_RGB[i], b = ZONE_RGB[i + 1];
        return a.map((v, n) => v + (b[n] - v) * f);
    }
    _hybridTachShak(w, rpm) {
        const flow = w.hybridTach === true;
        if (!flow) return { ev: false, engineOff: false, chg: 0, kw: null };
        const kwRaw = this._raw('evPower'), rpmV = isNum(rpm) ? rpm : null;
        const engineOff = !isNum(rpmV) || rpmV < 400;
        const ev = engineOff && isNum(kwRaw) && kwRaw > 0;
        const chg = engineOff && isNum(this._raw('evRecup')) && this._raw('evRecup') > 0 ? Math.abs(this._raw('evRecup')) : 0;
        return { ev, engineOff, chg, kw: isNum(kwRaw) ? kwRaw : null };
    }
    _lowNowShak(kind) {
        const set = this.ctx.settings;
        if (kind === 'fuel') { const lim = set.item('reserveKm') ? this.setting('reserveKm') : 0, r = this._raw('range'); return isNum(lim) && lim > 0 && isNum(r) && r <= lim; }
        if (kind === 'battery') { const lim = set.item('reservePct') ? this.setting('reservePct') : 0, v = this._raw('hvSoc'); return isNum(lim) && lim > 0 && isNum(v) && v <= lim; }
        return false;
    }
"""
if '_barRawShak(name)' not in s:
    s = ins_once(s, '    _redMarks(max) {', helpers_js, label='shak helpers')

# CREATE handlers: insert as first branches in the create dispatch (before gmeter create)
create_js = """        if (w.type === 'evo') {
            const path = (P, f) => [[P[0], P[1], P[2], P[3] * Math.PI / 180], [P[4], P[5], f, P[6] || 1]];
            const rp = path(w.revPath, 1), sp = path(w.spdPath, -1), vp = path(w.visor, 1);
            c.uniform(ref, 'u_size', [w.w, w.h]);
            const R = w.rect || w;
            c.uniform(ref, 'u_rect', [R.w, R.h]);
            c.uniform(ref, 'u_org', [R.x - w.x, R.y - w.y]);
            c.uniform(ref, 'u_ra', rp[0]); c.uniform(ref, 'u_rb', rp[1]);
            c.uniform(ref, 'u_sa', sp[0]); c.uniform(ref, 'u_sb', sp[1]);
            c.uniform(ref, 'u_va', vp[0]); c.uniform(ref, 'u_vb', vp[1]);
            c.uniform(ref, 'u_hole', [this._hole(w)[2] > 0 ? 1 : 0]);
            c.uniform(ref, 'u_hr', w.hole || [0, 0, 0, 0]);
            c.uniform(ref, 'u_mag', [1.0, 0.18, 0.76]); c.uniform(ref, 'u_peak', [0]);
            c.uniform(ref, 'u_rev', [0]); c.uniform(ref, 'u_speed', [0]);
            c.uniform(ref, 'u_zone', [0, 0]); c.uniform(ref, 'u_redFrom', [2]); c.uniform(ref, 'u_szone', [2]); c.uniform(ref, 'u_hy', [0, 0, 0, 0]);
        } else if (w.type === 'evobars') {
            c.uniform(ref, 'u_box', [w.x, w.y, w.w, w.h]);
            c.uniform(ref, 'u_lv', [0, 0, 0, 0]);
            c.uniform(ref, 'u_bF', w.barF); c.uniform(ref, 'u_bB', w.barB); c.uniform(ref, 'u_bO', w.barO); c.uniform(ref, 'u_bC', w.barC);
            c.uniform(ref, 'u_bP', w.barP || [0, 0, 0]); c.uniform(ref, 'u_bR', w.barR || [0, 0, 0]); c.uniform(ref, 'u_lv2', [0, 0]);
        } else if (w.type === 'evbars') {
            const R = (w.rows || []).slice(0, 4), at = (f, d) => [0, 1, 2, 3].map((i) => (R[i] ? f(R[i]) : d));
            c.uniform(ref, 'u_box', [w.x, w.y, w.w, w.h]);
            c.uniform(ref, 'u_bx', w.bar);
            c.uniform(ref, 'u_ry', at((r) => r.y, 0));
            c.uniform(ref, 'u_lo', at((r) => (r.low ? 1 : 0), 0));
            c.uniform(ref, 'u_pitch', [isNum(w.pitch) ? w.pitch : 28]);
            c.uniform(ref, 'u_lv', [0, 0, 0, 0]);
        } else if (w.type === 'nline') {
            c.uniform(ref, 'u_size', [w.w, w.h]);
            c.uniform(ref, 'u_card', w.card || [0, 0, 0]);
            c.uniform(ref, 'u_ca', w.glass || [0.0, 0.0, 0.0]);
            c.uniform(ref, 'u_cb', w.edge || [1.0, 0.45, 0.86]);
            c.uniform(ref, 'u_bx', w.bar || [w.x, w.x + w.w]);
            c.uniform(ref, 'u_ry', [0, 0, 0, 0]); c.uniform(ref, 'u_lvl', [0, 0, 0, 0]);
            c.uniform(ref, 'u_rz', [0, 0, 0, 0]); c.uniform(ref, 'u_tone', [0, 0, 0, 0]);
            c.uniform(ref, 'u_seg', [isNum(w.seg) ? w.seg : 24]); c.uniform(ref, 'u_mode', [w.mode === 'tyres' ? 1 : 0]);
            c.uniform(ref, 'u_wh', [1, 1, 1, 1]);
        } else if (w.type === 'shiftlight') {
            const h = w.h;
            c.uniform(ref, 'u_size', [w.w, h]);
            c.uniform(ref, 'u_n', [w.segments || 5]);
            c.uniform(ref, 'u_cw', [isNum(w.center) ? w.center : Math.round(h * 1.4)]);
            c.uniform(ref, 'u_gap', [isNum(w.gap) ? w.gap : 7]);
            c.uniform(ref, 'u_skew', [isNum(w.skew) ? w.skew : Math.round(h * 0.4)]);
            c.uniform(ref, 'u_lean', [w.lean === 'out' ? -1 : 1]);
            c.uniform(ref, 'u_color', rgb(LIGHTS.orange));
            c.uniform(ref, 'u_red', rgb(LIGHTS.red));
            c.uniform(ref, 'u_off', [w.off === undefined ? 0.14 : w.off]);
            c.uniform(ref, 'u_lit', [0]); c.uniform(ref, 'u_flash', [0]);
        }
        else if (w.type === 'emblem') {
            const name = w.name ? String(w.name) : String(this.setting(w.setting || 'emblem') || 'off');
            const mask = name === 'off' || (this.setting('mapUp') === true && !w.keepWithMap) || !/^[a-z0-9_]+$/i.test(name) ? null : hudData.json('emblems/' + name + '.json');
            this._blit(x, null, paintEmblem(mask, w.w, w.h, w.stops));
        }"""
# replace the first "else if (w.type === 'sdash') {" (create section, line ~2527)
first_sdash = s.find("        else if (w.type === 'sdash') {")
if "if (w.type === 'evo') {" not in s:
    assert first_sdash > 0
    s = s[:first_sdash] + create_js + s[first_sdash:]
    note('  CREATE handlers +')

# REPAINT handlers: insert into second dispatch before the repaint gmeter branch
repaint_js = """        }
        if (w.type === 'evo') {
            const us = this.setting('units') === 'us';
            const sp0 = this._raw('speed'), rpm = this._raw('rpm');
            const q = (v) => Math.round(Math.min(1, Math.max(0, v)) * 500) / 500;
            const hy = this._hybridTachShak(w, rpm), bar = hy.ev ? 1 : (w.chgOnBar === true && hy.engineOff && hy.chg > 0 ? 2 : 0);
            const max = w.rpmMax || 7000;
            const vals = [q(isNum(sp0) ? scaleFrac(us ? sp0 * 0.621371 : sp0, SPEED_SCALE_SHAK[us ? 'us' : 'metric']) : 0),
                q(bar ? Math.abs(hy.kw) * 100 / max : isNum(rpm) ? rpm / max : 0)];
            const zone = [this._easeShak(w.id + 's', this._zoneSpeedShak(), now), this._easeShak(w.id + 'r', bar ? 0 : this._zoneRevShak(max), now)];
            const pk = this._peakRevShak(x, vals[1], now, bar > 0);
            const mag = [1.0, 0.18, 0.76];
            const key = vals.join('|') + '|' + bar + '|' + zone.map((z) => Math.round(z * 20)).join(',') + '|' + pk + '|' + mag.join(',');
            if (!force && key === x.last) return;
            x.last = key;
            x.c.uniform(x.ref, 'u_peak', [pk]);
            x.c.uniform(x.ref, 'u_mag', mag);
            x.c.uniform(x.ref, 'u_speed', [vals[0]]);
            x.c.uniform(x.ref, 'u_rev', [vals[1]]);
            x.c.uniform(x.ref, 'u_zone', zone);
            x.c.uniform(x.ref, 'u_redFrom', [bar ? 2 : this._redMarks(max)[0]]);
            x.c.uniform(x.ref, 'u_hy', bar === 1 ? [0.3, 0.75, 1.0, 1] : bar === 2 ? [0.2, 0.85, 0.5, 1] : [0, 0, 0, 0]);
            const zl = this.ctx.settings.item('speedZone') ? this.setting('speedZone') : 0;
            const zf = isNum(zl) && zl > 0 ? scaleFrac(us ? zl * 0.621371 : zl, SPEED_SCALE_SHAK[us ? 'us' : 'metric']) : 2;
            if (zf !== x.szone) { x.szone = zf; x.c.uniform(x.ref, 'u_szone', [zf]); }
        } else if (w.type === 'evobars') {
            const fuel = this._raw('fuel'), hv = this._raw('hvSoc'), oil = this._raw('oil'), cool = this._raw('coolant');
            const q = (v) => Math.round(Math.min(1, Math.max(0, v)) * 200) / 200;
            const lv = [q(isNum(fuel) ? fuel : 0), q(isNum(hv) ? hv / 100 : 0), q(isNum(oil) ? (oil - 50) / 100 : 0), q(isNum(cool) ? (cool - 40) / 90 : 0)];
            const eOn = w.barP && (!w.energyWhen || this._toggleOn(w.energyWhen));
            const pw = this._raw('evPower'), rc = this._raw('evRecup');
            const lv2 = eOn ? [q(isNum(pw) ? pw / 80 : 0), q(isNum(rc) ? rc / 60 : 0)] : [0, 0];
            const key = lv.join('|') + '|' + lv2.join('|') + (eOn ? 'e' : '');
            if (!force && key === x.last) return;
            x.last = key;
            x.c.uniform(x.ref, 'u_lv', lv);
            if (w.barP) { x.c.uniform(x.ref, 'u_lv2', lv2); x.c.uniform(x.ref, 'u_bP', eOn ? w.barP : [0, 0, 0]); x.c.uniform(x.ref, 'u_bR', eOn ? w.barR : [0, 0, 0]); }
        } else if (w.type === 'evbars') {
            const lv = [0, 1, 2, 3].map((i) => {
                const r = (w.rows || [])[i], v = r ? this._raw(r.signal) : null;
                return r && isNum(v) && r.max !== r.min ? Math.round(Math.min(1, Math.max(0, (v - r.min) / (r.max - r.min))) * 200) / 200 : 0;
            });
            const key = lv.join('|');
            if (!force && key === x.last) return;
            x.last = key;
            x.c.uniform(x.ref, 'u_lv', lv);
        } else if (w.type === 'shiftlight') {
            const rpm = this._raw('rpm'), n = w.segments || 5;
            const rs = this.ctx.settings.item('shiftLightRed'), fs = this.ctx.settings.item('shiftLightFlash');
            const red = rs ? this.setting('shiftLightRed') : isNum(w.red) ? w.red : this._shift().rpm;
            const flash = Math.max(red + 100, fs ? this.setting('shiftLightFlash') : isNum(w.flash) ? w.flash : this.setting('redline'));
            const st = shiftLightState(rpm, { n, from: w.from, red, flash }, now), lit = st.lit, blink = st.flash;
            const key = lit + '|' + (blink ? 'f' : '');
            if (!force && key === x.last) return;
            x.last = key;
            x.c.uniform(x.ref, 'u_lit', [lit]);
            x.c.uniform(x.ref, 'u_flash', [blink ? 1 : 0]);
        } else if (w.type === 'gmeter') {"""
# find the SECOND "} else if (w.type === 'gmeter') {" occurrence
g1 = s.find("} else if (w.type === 'gmeter') {")
g2 = s.find("} else if (w.type === 'gmeter') {", g1 + 1)
if "this._hybridTachShak(w, rpm), bar" not in s:
    assert g2 > 0
    # repaint section: replace the leading "} else if" start with our block beginning "if"
    s = s[:g2] + repaint_js + s[g2 + len("} else if (w.type === 'gmeter') {"):]
    note('  REPAINT handlers +')

# token cases
# BC button cycles viewSel for the Shak/EVO theme
if "Shak view ' + next" not in s:
    anchor_bc = "        if (this.setting('bcButton') === false) return say('the BC button is off in the settings');\n        const c = this._bcPageCount();\n        if (c <= 1) return say('this theme shows no widget pages');"
    hook_bc = """        // the Shak/EVO theme has no bcPage widgets: its BC button steps the right-panel view (viewSel) instead
        if (this.themeName === 'evo' && this.activeLayout && this.activeLayout.widgets.some((w) => /viewSel=/.test(String(w.toggle)))) {
            const views = ['none', 'gauges', 'conso', 'electric', 'tyres', 'drive'];
            const cur = this.setting('viewSel'), i = views.indexOf(cur), next = views[(i + 1) % views.length];
            try { this.ctx.settings.set('viewSel', next); } catch (e) { /* not fatal */ }
            say('Shak view ' + next);
            return;
        }
"""
    s = s.replace(anchor_bc, "        if (this.setting('bcButton') === false) return say('the BC button is off in the settings');\n" + hook_bc + "        const c = this._bcPageCount();\n        if (c <= 1) return say('this theme shows no widget pages');", 1)
    note('  BC viewSel hook +')

tokens = """            case 'bcCons': case 'bcElec': case 'evPower': case 'evRecup': return fix(this._raw(tok), 1);
            case 'bcSpeed0': { const v = this._raw('bcSpeed'); return fix(isNum(v) && us ? v * 0.621371 : v, 0); }
            case 'bcKm': { const v = this._raw('bcKm'); return isNum(v) ? String(Math.round(us ? v * 0.621371 : v)) : '--'; }
            case 'bcTime': { const v = this._raw('bcMin'); return !isNum(v) ? '--' : v < 60 ? v + ' min' : Math.floor(v / 60) + ' h ' + pad2(v % 60); }
            case 'boostPos': { const v = this._raw('boost'), p = isNum(v) ? Math.max(0, v) : v; return usP ? fix(isNum(p) ? p * 14.5038 : p, 1) : fix(p, 2); }
            case 'tachUnit': return this.hybridEv ? 'kW x 10' : (this.config.lang === 'fr' ? 'tr/min x 1000' : '1/min x 1000');
            case 'chargeNote': return this.hybridCharge ? 'CHARGE' : '';
            case 'rangeTotal': { const r = this._raw('range'), e = this._raw('hvSoc'); return fix(isNum(r) ? r + (isNum(e) ? e * 0.5 : 0) : (isNum(e) ? e * 0.5 : 0), 0); }
            case 'ampmLc': return this._token('ampm').toLowerCase();
            case 'evShare': { const v = this._raw('evShare'); return isNum(v) ? String(v) : ''; }
            case 'evShareUnit': return isNum(this._raw('evShare')) ? '%' : '';
            case 'launch': case 'launchUnit': case 'launchReady': case 'modeName': return '';
            case 'dangerDist': case 'dangerUnit': case 'dangerLimit': return '';
            case 'limit': case 'nextLimit': return '';
"""
if "case 'bcSpeed0':" not in s:
    s = ins_once(s, "            case 'u:pressure': return usP ? 'psi' : 'bar';", tokens, label='shak token cases')
write(p, s)

# ---------------------------------------------------------------- app.json
note('== app.json ==')
p = os.path.join(APP, 'app.json'); d = json.load(open(p, encoding='utf-8'))
for m in ['emblems.js', 'shift_light.js']:
    if m not in d['shared']: d['shared'].append(m); note('  shared + ' + m)
# settings needed by toggles/tokens
existing = {x['key'] for x in d['settings']}
def add_setting(key, typ, default, label, options=None):
    if key in existing: return
    item = {'key': key, 'label': label, 'type': typ, 'default': default}
    if options is not None: item['options'] = options
    d['settings'].append(item); existing.add(key); note('  setting + ' + key)
add_setting('speedZone', 'number', 130, 'Speed zone (km/h, 0 = off)')
add_setting('accentByMode', 'bool', True, 'Accent colour follows drive mode')
add_setting('sportPower', 'bool', True, 'Hybrid rev counter (battery power)')
add_setting('reserveKm', 'number', 90, 'Reserve: fuel range in red below (km)')
add_setting('reservePct', 'number', 10, 'Reserve: battery in red below (%)')
add_setting('viewSel', 'choice', 'none', 'Right-panel view', [['none','None'],['gauges','Gauges'],['conso','Consumption'],['electric','Electric'],['tyres','Tyres'],['drive','Driving']])
add_setting('stockShiftLight', 'bool', True, 'Stock shift light')
add_setting('danger', 'bool', False, 'Danger-zone alert')
add_setting('dangerAhead', 'bool', False, 'Danger ahead')
add_setting('dangerInside', 'bool', False, 'Inside danger zone')
add_setting('dangerLimit', 'bool', False, 'Danger with limit')
add_setting('dangerNoLimit', 'bool', False, 'Danger without limit')
add_setting('driveSport', 'bool', False, 'Sport drive mode')
add_setting('shiftLightRed', 'number', 4500, 'Shift light red from (rpm)')
add_setting('shiftLightFlash', 'number', 5500, 'Shift light flashes from (rpm)')
# hudLayout option
for setting in d['settings']:
    if setting['key'] in ('hudLayout', 'inComfort', 'inSport', 'inEco', 'inHybrid', 'inElectric'):
        if all(o[0] != 'shak' for o in setting.get('options', [])):
            setting.setdefault('options', []).append(['shak', 'Shak'])
            note('  theme option shak + in ' + setting['key'])
# description + version
if 'Shak' not in d['description']:
    d['description'] += ', Shak (EVO)'
# never roll a newer version back (a port re-run must not undo our patch releases)
def _vt(v):
    try:
        return tuple(int(x) for x in str(v).split('.'))
    except Exception:
        return (0,)
if _vt(d.get('version', '0')) < (0, 21, 0):
    d['version'] = '0.21.0'
    note('  version 0.21.0')
json.dump(d, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
open(p, 'a').write('\n')

# ---------------------------------------------------------------- main.js
note('== main.js ==')
p = os.path.join(APP, 'main.js'); s = read(p)
if "'shak':" not in s:
    s = s.replace("viaggio: 'map dash' }", "viaggio: 'map dash', shak: 'neon hexagon · Shak' }", 1)
    note('  look tag shak +')
write(p, s)

note('\nDONE. %d changes logged.' % len(log))
