'use strict';
/*
 * Destination ETA tracker adapted from Hyperionism/idrive7-cockpit-plus
 * (nav_tracker.js), https://github.com/Hyperionism/idrive7-cockpit-plus.
 * Modified for Cluster Themes on 2026-12-03.
 * SPDX-License-Identifier: GPL-3.0-only
 */

const STALE_MS = 15000;
const MAX_REMAIN_S = 7 * 24 * 60 * 60;
const MAX_DIST_M = 10000000;
const UNIT_M = { KM: 1000, METER: 1, MILE_UK: 1609.344, MILE_US: 1609.344, YARD: 0.9144, FEET: 0.3048 };

function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

function decodeDestinationInfo(value) {
    if (!value || typeof value !== 'object') return null;
    const list = Array.isArray(value) ? value : [value];
    let hour = null, minute = null, remainSec = null, remainMeters = null;
    list.forEach((waypoint) => {
        if (!isObj(waypoint)) return;
        const arrival = isObj(waypoint.estimatedArrivalTime) ? waypoint.estimatedArrivalTime
            : (isObj(waypoint.arrivalTime) ? waypoint.arrivalTime : null);
        const time = arrival && isObj(arrival.time) ? arrival.time : arrival;
        if (time && !time.invalid && typeof time.hour === 'number' && isFinite(time.hour) &&
            typeof time.minute === 'number' && isFinite(time.minute) &&
            time.hour >= 0 && time.hour <= 23 && time.minute >= 0 && time.minute <= 59) {
            hour = Math.floor(time.hour);
            minute = Math.floor(time.minute);
        }

        const travelTime = typeof waypoint.travelTime === 'number' && isFinite(waypoint.travelTime) ? waypoint.travelTime
            : (typeof waypoint.timeToDestination === 'number' && isFinite(waypoint.timeToDestination) ? waypoint.timeToDestination : null);
        if (travelTime !== null && travelTime >= 0 && travelTime < MAX_REMAIN_S &&
            (travelTime > 0 || remainSec === null)) remainSec = Math.round(travelTime);

        const distance = isObj(waypoint.formattedDistance) ? waypoint.formattedDistance
            : (isObj(waypoint.distanceToDestination) ? waypoint.distanceToDestination : null);
        if (!distance) return;
        if (typeof distance.rawDistance === 'number' && isFinite(distance.rawDistance) &&
            distance.rawDistance >= 0 && distance.rawDistance < MAX_DIST_M) {
            if (distance.rawDistance > 0 || remainMeters === null) remainMeters = Math.round(distance.rawDistance);
            return;
        }
        if (distance.distance === undefined || distance.distance === null) return;
        const text = String(distance.distance).trim();
        const number = parseFloat(/^\d{1,3}([, ]\d{3})+$/.test(text) ? text.replace(/[, ]/g, '') : text.replace(',', '.'));
        const scale = UNIT_M[String(distance.unit || '').toUpperCase()];
        if (!isFinite(number) || number < 0 || !scale) return;
        const meters = Math.round(number * scale);
        if (meters < MAX_DIST_M && (meters > 0 || remainMeters === null)) remainMeters = meters;
    });

    if (hour === null && (remainSec === null || remainSec === 0) && (remainMeters === null || remainMeters === 0)) return null;
    return { hour, minute, remainSec, remainMeters };
}

function formatEta(destination, now, offsetMinutes, updatedAt) {
    if (!destination) return '--';
    let hour = destination.hour, minute = destination.minute;
    if (hour === null || minute === null) {
        if (destination.remainSec === null || destination.remainSec <= 0) return '--';
        const age = updatedAt === undefined ? 0 : Math.max(0, (now - updatedAt) / 1000);
        const remaining = Math.max(0, destination.remainSec - age);
        if (remaining <= 0) return '--';
        const targetMs = now + remaining * 1000;
        const offset = typeof offsetMinutes === 'function' ? offsetMinutes(targetMs) : offsetMinutes;
        const target = new Date(targetMs);
        if (typeof offset === 'number' && isFinite(offset)) {
            const local = new Date(target.getTime() + offset * 60000);
            hour = local.getUTCHours();
            minute = local.getUTCMinutes();
        } else {
            hour = target.getHours();
            minute = target.getMinutes();
        }
    }
    return (hour < 10 ? '0' : '') + hour + ':' + (minute < 10 ? '0' : '') + minute;
}

class DestinationTracker {
    constructor(routing) {
        this.routing = routing;
        this.destination = null;
        this.updatedAt = -Infinity;
        this.source = null;
    }

    update(source, field, value, now) {
        if (!this.routing()) {
            this.destination = null;
            this.updatedAt = -Infinity;
            this.source = null;
            return;
        }
        const destination = decodeDestinationInfo(value);
        if (destination) {
            if (source === 'guidance' && field === 'nextDestinationInfo' && this.destination && now - this.updatedAt < 3000) return;
            this.destination = destination;
            this.updatedAt = now;
            this.source = source;
        } else if ((field === 'waypoints' || field === 'finalDestinationInfo') && this.source === source) {
            this.destination = null;
            this.updatedAt = -Infinity;
            this.source = null;
        }
    }

    text(offsetMinutes, now) {
        const at = now === undefined ? Date.now() : now;
        if (!this.routing()) {
            this.destination = null;
            this.updatedAt = -Infinity;
            this.source = null;
            return '--';
        }
        if (!this.destination || at - this.updatedAt > STALE_MS) return '--';
        return formatEta(this.destination, at, offsetMinutes, this.updatedAt);
    }
}

function start(ctx, log, routing) {
    const tracker = new DestinationTracker(routing);
    const subscriptions = [];
    let stopped = false;
    const sources = [
        {
            name: 'guidance',
            iface: 'de.bmw.infotainment.navigation.guiding.Guidance',
            fields: ['finalDestinationInfo', 'nextDestinationInfo'],
        },
        {
            name: 'phone',
            iface: 'de.bmw.infotainment.navigation.projectedmodeguiding.ProjectedModeGuiding',
            fields: ['waypoints'],
        },
    ];
    if (!ctx || !ctx.signals || typeof ctx.signals.watch !== 'function') {
        log.warn('navigation ETA: signal watcher unavailable');
        return { text: tracker.text.bind(tracker), stop() {} };
    }

    sources.forEach((source) => {
        const handlers = {};
        source.fields.forEach((field) => {
            handlers[field] = (value) => {
                if (!stopped) tracker.update(source.name, field, value, Date.now());
            };
        });
        Promise.resolve().then(() => ctx.signals.watch(source.iface, 'Main_Instance', handlers, null)).then((subscription) => {
            if (stopped) {
                if (subscription && subscription.shutdown) subscription.shutdown();
                return;
            }
            subscriptions.push(subscription);
            if (subscription && subscription.error) log.warn('navigation ETA: ' + source.name + ' unavailable: ' + subscription.error);
            else log.info('navigation ETA: ' + source.name + ' connected');
        }).catch((error) => log.warn('navigation ETA: ' + source.name + ': ' + (error && error.message || error)));
    });

    return {
        text: tracker.text.bind(tracker),
        stop() {
            stopped = true;
            tracker.destination = null;
            tracker.updatedAt = -Infinity;
            tracker.source = null;
            subscriptions.forEach((subscription) => {
                if (subscription && subscription.shutdown) subscription.shutdown();
            });
        },
    };
}

module.exports = { DestinationTracker, decodeDestinationInfo, formatEta, start, STALE_MS };
