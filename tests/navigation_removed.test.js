'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
['cluster_themes', 'idrive_hud_widgets'].forEach((id) => {
    const appDir = path.join(root, 'apps', id);
    const app = JSON.parse(fs.readFileSync(path.join(appDir, 'app.json'), 'utf8'));
    if (id === 'cluster_themes') {
        assert(app.settings.some((setting) => setting.key === 'navDirections'));
        assert(app.shared.includes('nav.js') && app.shared.includes('hud_nav.js'));
    } else {
        assert(!app.settings.some((setting) => setting.key === 'navDirections'), id + ' should not expose turn directions');
        assert(!app.shared.some((file) => /^(nav|hud_nav|map_nav_card|nav_eta)\.js$/.test(file)),
            id + ' should not package navigation prompt code');
    }

    const layoutDir = path.join(appDir, 'hud', 'layouts');
    fs.readdirSync(layoutDir).filter((file) => file.endsWith('.json')).forEach((file) => {
        const layout = JSON.parse(fs.readFileSync(path.join(layoutDir, file), 'utf8'));
        layout.widgets.forEach((widget) => {
            if (id !== 'cluster_themes' || file !== 'viaggio.json') assert.notStrictEqual(widget.type, 'nav', id + '/' + file + ' should not render a turn prompt');
            assert(!Object.prototype.hasOwnProperty.call(widget, 'navHide'), id + '/' + file + ' should not retain prompt-specific hiding');
        });
    });
});
