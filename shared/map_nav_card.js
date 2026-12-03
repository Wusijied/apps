'use strict';
/*
 * Full-resolution map turn-card renderer adapted from Hyperionism/idrive7-cockpit-plus
 * (hud_nav_renderer.js), https://github.com/Hyperionism/idrive7-cockpit-plus.
 * Modified for Cluster Themes on 2026-12-03.
 * SPDX-License-Identifier: GPL-3.0-only
 */

const Nav = require('./hud_nav');

const TEXT = { font: 'bold', literal: true };
const ROAD = { font: 'label', literal: true };

function fit(cv, text, size, width, options) {
    let value = String(text || '').replace(/\s+/g, ' ').trim();
    if (cv.textWidth(value, size, options) <= width) return value;
    while (value.length > 1 && cv.textWidth(value + '...', size, options) > width) value = value.slice(0, -1);
    return value.length > 1 ? value.trimEnd() + '...' : '';
}

function turnName(m) {
    if (m.kind === 'roundabout') return m.exit ? 'ROUNDABOUT · EXIT ' + m.exit : 'ROUNDABOUT';
    if (m.kind === 'destination') return m.flag === false ? 'STOP ' + (m.stop || '') : 'DESTINATION';
    const names = {
        STRAIGHT_ON: 'GO STRAIGHT', LEFT: 'TURN LEFT', SLIGHT_LEFT: 'SLIGHT LEFT', HARD_LEFT: 'HARD LEFT',
        RIGHT: 'TURN RIGHT', SLIGHT_RIGHT: 'SLIGHT RIGHT', HARD_RIGHT: 'HARD RIGHT',
        UTURN_LEFT: 'MAKE U-TURN', UTURN_RIGHT: 'MAKE U-TURN', FORK_LEFT: 'KEEP LEFT', FORK_RIGHT: 'KEEP RIGHT',
        BRANCH_LEFT: 'BRANCH LEFT', BRANCH_RIGHT: 'BRANCH RIGHT',
    };
    return names[m.dir] || 'FOLLOW THE ROUTE';
}

function colorOf(options) {
    const c = options && Array.isArray(options.color) ? options.color : [255, 255, 255];
    return [c[0], c[1], c[2], 255];
}

function navKey(m, options) {
    if (!m) return '';
    return [Nav.navKey(m, options), options && options.width, options && options.height].join('|');
}

function draw(cv, m, options) {
    cv.clear();
    if (!m) return null;

    const w = cv.w, h = cv.h, col = colorOf(options);
    const dim = [Math.round(col[0] * 0.42), Math.round(col[1] * 0.42), Math.round(col[2] * 0.42), 255];
    cv.roundRect(1, 1, w - 2, h - 2, 14, [4, 9, 17, 224]);
    cv.strokeRoundRect(1.5, 1.5, w - 3, h - 3, 14, 1.5, [col[0], col[1], col[2], 170]);
    cv.roundRect(14, 18, 4, h - 36, 2, col);

    const road = Nav.foldText(m.road);
    cv.text('NEXT TURN', 29, 27, 12, dim, TEXT);
    const instruction = turnName(m);
    cv.text(fit(cv, instruction, 20, w - 46, TEXT), 29, 53, 20, col, TEXT);
    if (road && road !== instruction) cv.text(fit(cv, road, 15, w - 46, ROAD), 29, 73, 15, dim, ROAD);
    Nav.drawArrow(cv, m, 72, 105, 0.68, col, dim);

    const dist = m.dist ? String(m.dist) : '--';
    const unit = m.unit || '';
    let size = 42;
    while (size > 30 && cv.textWidth(dist, size, TEXT) > w - 156) size -= 2;
    const dx = 122;
    const dw = cv.text(dist, dx, 112, size, col, TEXT);
    if (unit) cv.text(unit, dx + dw + 8, 109, 17, dim, TEXT);

    if (m.lanes && Array.isArray(m.lanes.lanes) && m.lanes.lanes.length) {
        const lanes = Nav.laneWindow(m.lanes).lanes;
        const cell = Math.min(42, (w - dx - 20) / lanes.length);
        const start = dx + (w - dx - cell * lanes.length) / 2;
        lanes.forEach((lane, i) => Nav.drawLaneArrows(cv, lane, start + cell * (i + 0.5), 126, 0.7, col, dim));
    } else if (m.then) {
        cv.text(fit(cv, 'THEN ' + turnName(m.then), 12, w - dx - 18, TEXT), dx, 132, 12, dim, TEXT);
    }
    return { x: 29, y: 51, w: w - 46, h };
}

module.exports = { draw, navKey };
