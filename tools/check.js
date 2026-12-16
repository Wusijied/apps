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
 *   - the tests/ suite and tools/shader_budget.js --all (GPU budget)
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
run('tools/shader_budget.js --all', ['tools/shader_budget.js', '--all']);

console.log(errors === 0
    ? 'check: all good (' + layoutCount + ' layouts' + (warnings ? ', ' + warnings + ' warning(s)' : '') + ')'
    : 'check: ' + errors + ' error(s), ' + warnings + ' warning(s)');
process.exit(errors === 0 ? 0 : 1);
