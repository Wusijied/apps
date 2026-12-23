'use strict';
/**
 * check.js - one command for everything that can be checked without a car:
 *
 *     node tools/check.js
 *
 *   - every .js file parses, every .json file parses, every .py file compiles
 *   - each app's app.json: id matches its folder, "shared" files exist, no duplicates
 *   - every layout passes shared/layouts.js validation for its target size,
 *     names a real theme, and only references fonts the app ships
 *   - every layout's pixel memory (image sheets, hud.js's packing replicated
 *     below, default settings, map up and down) stays under 14 MiB of
 *     cluster-render's 16 MiB: ID8 Sport once needed 16.27 MiB and switching
 *     to it could be refused / OOM-killed back to BMW's cluster (Dec 23 2026)
 *   - the tests/ suite and tools/shader_budget.js --all (GPU budget; its
 *     "!" warnings fail here too, so an over-budget shader cannot hide
 *     behind a green run the way Cavallino's 13,996 tokens did)
 *
 * Warnings (unused fonts, layouts without a settings-page preview) are printed
 * but do not fail the run. Exit code 1 means something above actually broke.
 * No dependencies; CI runs this on every push (.github/workflows/check.yml).
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SKIP_DIRS = new Set(['.git', 'dist', 'oap-sdk', 'preview', 'node_modules', '__pycache__', '.data']);
let errors = 0;
let warnings = 0;

function fail(msg) { errors++; console.log('FAIL ' + msg); }
function warn(msg) { warnings++; console.log('warn ' + msg); }
function rel(p) { return path.relative(ROOT, p); }

function walk(dir, out) {
    for (const name of fs.readdirSync(dir)) {
        if (SKIP_DIRS.has(name)) continue;
        const p = path.join(dir, name);
        if (fs.statSync(p).isDirectory()) walk(p, out);
        else out.push(p);
    }
    return out;
}

const files = walk(ROOT, []);
const byExt = (ext) => files.filter((f) => f.endsWith(ext));

// --- syntax -----------------------------------------------------------------
let jsCount = 0;
for (const f of byExt('.js')) {
    jsCount++;
    const src = fs.readFileSync(f, 'utf8').replace(/^#!.*\n/, '');
    try { new vm.Script(src, { filename: rel(f) }); }
    catch (e) {
        // kit/emu/web is browser ES modules (import / top-level await), which
        // vm.Script rejects; re-check those as .mjs before calling it broken.
        const tmp = path.join(require('os').tmpdir(), 'appss-check-' + process.pid + '.mjs');
        fs.writeFileSync(tmp, src);
        const r = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
        fs.unlinkSync(tmp);
        if (r.status !== 0) fail(rel(f) + ': ' + e.message.split('\n')[0]);
    }
}

let jsonCount = 0;
for (const f of byExt('.json')) {
    jsonCount++;
    try { JSON.parse(fs.readFileSync(f, 'utf8')); }
    catch (e) { fail(rel(f) + ': ' + e.message); }
}

let pyCount = 0;
for (const f of byExt('.py')) {
    pyCount++;
    const r = spawnSync('python3', ['-c',
        'import sys; compile(open(sys.argv[1], encoding="utf-8").read(), sys.argv[1], "exec")', f],
        { encoding: 'utf8' });
    if (r.status !== 0) fail(rel(f) + ': ' + String(r.stderr || '').trim().split('\n').pop());
}
console.log('syntax: ' + jsCount + ' js, ' + jsonCount + ' json, ' + pyCount + ' py');

// --- apps and layouts ---------------------------------------------------------
// shared/layouts.js loads hud_data.js, which only exists inside a built app
// (./kit/pack). Stub it so the real validator can run against the repo files.
const hudDataPath = require.resolve(path.join(ROOT, 'shared', 'hud_data.js'));
require.cache[hudDataPath] = { exports: { json: () => null } };
const Layouts = require(path.join(ROOT, 'shared', 'layouts.js'));
const { THEMES } = require(path.join(ROOT, 'shared', 'hud_themes.js'));
const SIZES = { panel: [1920, 720], hud: [800, 480] };


// --- pixel memory budget ------------------------------------------------------
// cluster-render has 16 MiB of pixel memory for every app's images together
// (each image counts twice: hud.js PIXEL_BYTES). A layout over it gets layers
// refused, and near it a theme switch can OOM the app. This replicates hud.js's
// sheet packing (_plan + the strip-row connection choice + the relaxation loop
// in _rebuildInner) at the app's default settings, with the Waze map up and
// down and the Ribbon's scale variants, and fails a layout over 14 MiB (2 MiB
// of headroom for glyph atlases, the holiday garland and the other app).
// Keep in sync with hud.js if the packing rules change.
const PIXEL_LIMIT = 14 * 1024 * 1024;
const IMAGE_TYPES = { text: true, scale: true, stripe: true, badge: true, gridlabels: true, icon: true,
    mediaart: true, swatchimg: true, picture: true, garland: true, nav: true, emblem: true, mcover: true, mcprog: true };
const LAYER_BUDGET = 8, MAX_CONN = 4;
const isNum = (v) => typeof v === 'number' && isFinite(v);
const sensors = require(path.join(ROOT, 'shared', 'sensors.js'));

function layoutPixelBytes(raw, size, defaults) {
    const connOf = (w) => Math.min(MAX_CONN - 1, Math.max(0, isNum(w.conn) ? Math.floor(w.conn) : 0));
    const plan = (widgets, maxPx, waste) => {
        if (!isNum(waste)) waste = Infinity;
        const out = [];
        const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        widgets.forEach((w) => {
            const klass = w.class || 'content', z = w.z || 0, conn = connOf(w);
            if (!IMAGE_TYPES[w.type] || w.own === true || w.type === 'nav') {
                out.push({ kind: 'layer', w, klass, z, conn }); return;
            }
            let after = -1;
            out.forEach((e, i) => {
                if (e.klass !== klass || e.z !== z || e.conn !== conn) return;
                if (e.kind === 'layer' ? hit(e.w, w) : e.members.some((m) => hit(m, w))) after = i;
            });
            let sheet = null, box = null;
            for (let i = after + 1; i < out.length && !sheet; i++) {
                const sh = out[i];
                if (sh.kind !== 'sheet' || sh.klass !== klass || sh.z !== z || sh.conn !== conn) continue;
                const x = Math.min(sh.x, w.x), y = Math.min(sh.y, w.y);
                const u = { x, y, w: Math.max(sh.x + sh.w, w.x + w.w) - x, h: Math.max(sh.y + sh.h, w.y + w.h) - y };
                const own = sh.members.reduce((a, m) => a + m.w * m.h, 0) + w.w * w.h;
                if (!sh.members.every((m) => (m.stripRow || '') === (w.stripRow || ''))) continue;
                if (u.w * u.h <= maxPx && (u.w * u.h <= waste * own || w.stripRow)) { sheet = sh; box = u; }
            }
            if (!sheet) { sheet = { kind: 'sheet', klass, z, conn, x: w.x, y: w.y, w: w.w, h: w.h, members: [] }; out.push(sheet); }
            else { sheet.x = box.x; sheet.y = box.y; sheet.w = box.w; sheet.h = box.h; }
            sheet.members.push(w);
        });
        return out;
    };
    const counts = (pl) => { const c = []; pl.forEach((e) => { c[e.conn] = (c[e.conn] || 0) + 1; }); return c; };
    const area = size[0] * size[1];
    let worst = 0;
    for (const mapUp of [false, true]) {
        for (const ribScale of ['8', '8c', '7', '7c']) {
            const setting = (key) => {
                if (key === 'mapUp' || key === 'mapHere') return mapUp;
                if (key === 'uTemp') return sensors.imperial((k) => defaults[k], 'temp') ? 'us' : 'metric';
                if (key === 'uPress') return sensors.imperial((k) => defaults[k], 'pressure') ? 'us' : 'metric';
                if (key === 'left0' || key === 'left1') {
                    const v = defaults[key === 'left0' ? 'leftTop' : 'leftBottom'];
                    return v === 'boost' && defaults.showBoost === false ? 'intake' : v;
                }
                if (key === 'vetroRight') return 'tyres';
                if (key === 'ribScale') return ribScale;
                return defaults[key];
            };
            const toggleOn = (t) => {
                if (t.indexOf('&') > 0) return t.split('&').every((part) => toggleOn(part));
                const not = t.charAt(0) === '!', k = not ? t.slice(1) : t, eq = k.indexOf('=');
                const on = eq > 0 ? String(setting(k.slice(0, eq))) === k.slice(eq + 1) : setting(k) !== false;
                return not ? !on : on;
            };
            const themeName = raw.theme || defaults.hudTheme;
            const shown = (raw.widgets || [])
                .filter((w) => !(w.toggle && !toggleOn(w.toggle))
                    && !(w.themes && themeName && w.themes.indexOf(themeName) < 0)
                    && !(defaults.keepStrip === true && w.stripRow))
                .map((w) => (w.stripRow ? Object.assign({}, w) : w));
            let waste = isNum(raw.packWaste) ? raw.packWaste : Infinity;
            const over = (pl) => counts(pl).some((k) => k > LAYER_BUDGET);
            const row = shown.filter((w) => w.stripRow);
            if (row.length) {
                let best = null;
                for (let ci = 0; ci < MAX_CONN; ci++) {
                    row.forEach((w) => { w.conn = ci; });
                    const pl = plan(shown, Math.floor(area / 4), waste);
                    if (over(pl)) continue;
                    const px = pl.reduce((a, e) => a + (e.kind === 'sheet' ? e.w * e.h : 0), 0);
                    const conns = counts(pl).length;
                    if (!best || px < best.px || (px === best.px && conns < best.conns)) best = { ci, px, conns };
                }
                if (!best) {
                    const base = counts(plan(shown.filter((w) => !w.stripRow), Math.floor(area / 4), waste));
                    let ci = base.length < MAX_CONN ? base.length : 0;
                    base.forEach((k, i) => { if (k < (ci < base.length ? base[ci] : 0)) ci = i; });
                    best = { ci };
                }
                row.forEach((w) => { w.conn = best.ci; });
            }
            let maxPx = Math.floor(area / 4), pl = plan(shown, maxPx, waste);
            while (over(pl) && (maxPx !== Infinity || waste !== Infinity)) {
                maxPx = maxPx * 2 >= area ? Infinity : maxPx * 2;
                waste = waste * 2 > 64 ? Infinity : waste * 2;
                pl = plan(shown, maxPx, waste);
            }
            let px = 0;
            pl.forEach((e) => {
                if (e.kind === 'sheet') px += e.w * e.h * 8;
                else if (IMAGE_TYPES[e.w.type]) px += e.w.w * e.w.h * 8;
            });
            if (px > worst) worst = px;
        }
    }
    return worst;
}

const sharedFiles = new Set(fs.readdirSync(path.join(ROOT, 'shared')));
let layoutCount = 0;

for (const app of fs.readdirSync(path.join(ROOT, 'apps')).sort()) {
    const dir = path.join(ROOT, 'apps', app);
    if (!fs.statSync(dir).isDirectory()) continue;
    let cfg;
    try { cfg = JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8')); }
    catch (e) { fail(app + '/app.json: ' + e.message); continue; }
    if (cfg.id !== app) fail(app + '/app.json: id "' + cfg.id + '" does not match the folder');
    if (!/^\d+\.\d+\.\d+$/.test(cfg.version || '')) fail(app + '/app.json: version "' + cfg.version + '" is not x.y.z');
    if (!fs.existsSync(path.join(dir, 'main.js'))) fail(app + ': no main.js');

    const seen = new Set();
    for (const name of cfg.shared || []) {
        if (seen.has(name)) fail(app + '/app.json: shared lists "' + name + '" twice');
        seen.add(name);
        if (!sharedFiles.has(name)) fail(app + '/app.json: shared "' + name + '" is not in shared/');
    }

    const size = SIZES[cfg.config && cfg.config.target] || SIZES.hud;
    const validator = Object.create(Layouts.prototype);
    validator.size = size;

    const fontsDir = path.join(dir, 'hud', 'fonts');
    const fonts = new Set(fs.existsSync(fontsDir)
        ? fs.readdirSync(fontsDir).map((f) => f.replace(/\.json$/, '')) : []);
    const usedFonts = new Set();

    const layoutsDir = path.join(dir, 'hud', 'layouts');
    const layoutNames = fs.existsSync(layoutsDir)
        ? fs.readdirSync(layoutsDir).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')) : [];
    for (const name of layoutNames) {
        layoutCount++;
        const raw = JSON.parse(fs.readFileSync(path.join(layoutsDir, name + '.json'), 'utf8'));
        try { validator._validate(raw, name); }
        catch (e) { fail(app + ': ' + e.message); }
        if (raw.theme && !THEMES[raw.theme]) fail(app + ' layout "' + name + '": unknown theme "' + raw.theme + '"');
        const defaults = {};
        (cfg.settings || []).forEach((st) => { defaults[st.key] = st.default; });
        const pxBytes = layoutPixelBytes(raw, size, defaults);
        if (pxBytes > PIXEL_LIMIT) {
            fail(app + ' layout "' + name + '": pixel memory ' + (pxBytes / 1048576).toFixed(2) +
                ' MiB over the 14 MiB budget (cluster-render has 16 MiB for every app together)');
        }
        for (const w of raw.widgets || []) {
            const refs = [];
            // font: the normal bake; fit: smaller bakes for narrow values;
            // nearFont / nearMid: the bigger bakes a scale number zooms to.
            for (const key of ['font', 'nearFont', 'nearMid']) {
                if (typeof w[key] === 'string') refs.push(w[key]);
            }
            if (Array.isArray(w.fit)) refs.push.apply(refs, w.fit);
            for (const font of refs) {
                usedFonts.add(font);
                if (!fonts.has(font)) fail(app + ' layout "' + name + '" widget "' + w.id + '": font "' + font + '" is not shipped');
            }
        }
    }

    const previewsDir = path.join(dir, 'hud', 'previews');
    const previews = new Set(fs.existsSync(previewsDir)
        ? fs.readdirSync(previewsDir).map((f) => f.replace(/\.json$/, '')) : []);
    for (const name of previews) {
        if (layoutNames.indexOf(name) < 0) warn(app + ': preview "' + name + '" has no layout');
    }
    // Calibration layouts (grid, mapcal, wincal) intentionally have no preview.
    for (const name of layoutNames) {
        if (!previews.has(name) && !/^(grid|mapcal|wincal)$/.test(name)) {
            warn(app + ': layout "' + name + '" has no settings-page preview');
        }
    }
    for (const font of fonts) {
        if (!usedFonts.has(font)) warn(app + ': font "' + font + '" is shipped but no layout references it');
    }
    console.log(app + ' ' + cfg.version + ': ' + layoutNames.length + ' layouts, ' +
        fonts.size + ' fonts, ' + (cfg.shared || []).length + ' shared files');
}

// --- existing checks ----------------------------------------------------------
function run(label, args) {
    const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8' });
    if (r.status === 0) {
        const lines = String(r.stdout || '').trim().split('\n');
        const pass = lines.filter((l) => /pass \d+/.test(l)).pop();
        console.log(label + ': ' + (pass ? pass.replace(/^[^a-z]*/, '').trim() : lines[lines.length - 1].trim()));
    } else {
        fail(label + ' exited ' + r.status);
        console.log(String(r.stdout || '') + String(r.stderr || ''));
    }
}

const testFiles = fs.readdirSync(path.join(ROOT, 'tests'))
    .filter((f) => f.endsWith('.test.js')).sort()
    .map((f) => path.join('tests', f));
run('tests (' + testFiles.length + ' files)', ['--test'].concat(testFiles));
// shader_budget's "!" lines are warnings there (a shader past the known-hold
// token count, HUD uniform vectors over the rule); here they fail, so the
// warning cannot be swallowed by a green run. The glslangValidator line is
// only about this machine lacking the compiler, so it stays a warning.
(function shaderBudget() {
    const r = spawnSync(process.execPath, ['tools/shader_budget.js', '--all'], { cwd: ROOT, encoding: 'utf8' });
    const out = String(r.stdout || '') + String(r.stderr || '');
    const lines = out.trim().split('\n');
    let bad = 0;
    lines.forEach((l) => {
        if (l.indexOf('! glslangValidator not found') === 0) { warn(l.slice(2)); return; }
        if (l.charAt(0) === '!') { bad++; fail('shader_budget: ' + l.slice(2).trim()); }
        const m = l.match(/(\d+) tokens/);
        if (m && Number(m[1]) > 8748 && l.charAt(0) !== '!') {
            bad++; fail('shader_budget: ' + l.trim() + ' (over 8748 tokens)');
        }
    });
    if (r.status !== 0 && !bad) { fail('tools/shader_budget.js --all exited ' + r.status); console.log(out); }
    else if (!bad) console.log('tools/shader_budget.js --all: ' + lines[lines.length - 1].trim());
})();

console.log(errors === 0
    ? 'check: all good (' + layoutCount + ' layouts' + (warnings ? ', ' + warnings + ' warning(s)' : '') + ')'
    : 'check: ' + errors + ' error(s), ' + warnings + ' warning(s)');
process.exit(errors === 0 ? 0 : 1);
