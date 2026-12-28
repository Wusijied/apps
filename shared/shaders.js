'use strict';
/**
 * The HUD's GLSL ES 1.00 fragment shaders for cluster-render "effect" layers, drawn on the
 * car's GPU. Kept as JS strings because the kit's build ships an app's top-level .js files
 * as they are (a data folder becomes a JSON-only pack). hud.js sends the uniforms.
 */
const SHIFTBAR = `// Segmented shift bar for a cluster-render "effect" layer (GLSL ES 1.00).
// v_uv is 0..1 across the layer, (0,0) at the top-left as on the car. Uniforms come from hud.js:
//   u_value   0..1, how much of the bar is lit (rpm / bar max)
//   u_size    layer size in px (w, h), for round corners and gaps in pixels
//   u_segs    segment count
//   u_low, u_mid, u_high   zone colours (rgb 0..1)
//   u_midAt, u_highAt      where the mid and high zones start (0..1 of the bar)
//   u_track   unlit segment colour (rgba, straight alpha)
//   u_flash   1 = at the redline: every lit segment shows the high colour
//   u_skip    driver camera wings: px from the layer's left (from, to) left empty; then u_segs segments on each
//             side, mirrored, filling from the outer ends in towards the gap. to <= from: one bar as usual
// Output is straight alpha. Whether cluster-render blends effect layers as
// straight or premultiplied alpha is not confirmed yet: check the edges on the car.
precision mediump float;
varying vec2 v_uv;
uniform float u_value;
uniform vec2 u_size;
uniform float u_segs;
uniform vec3 u_low;
uniform vec3 u_mid;
uniform vec3 u_high;
uniform float u_midAt;
uniform float u_highAt;
uniform vec4 u_track;
uniform float u_flash;
uniform vec2 u_skip;

void main() {
    float gapPx = 3.0;
    float px = v_uv.x * u_size.x;
    float slot = u_size.x / u_segs;                 // px per segment incl. gap
    float local = px;                               // px from where the fill starts
    if (u_skip.y > u_skip.x) {                      // wings: left from its left end, right mirrored from its right end
        if (px >= u_skip.x && px < u_skip.y) { gl_FragColor = vec4(0.0); return; }
        if (px < u_skip.x) slot = u_skip.x / u_segs;
        else { slot = (u_size.x - u_skip.y) / u_segs; local = u_size.x - px; }
    }
    float idx = floor(local / slot);
    float inSeg = local - idx * slot;               // px into this slot
    float segW = slot - gapPx;
    float py = v_uv.y * u_size.y;           // px from the top

    // rounded-rect coverage for this segment, radius 2px, 1px soft edge
    vec2 hs = vec2(segW, u_size.y) * 0.5;
    vec2 p = vec2(inSeg, py) - hs;
    vec2 q = abs(p) - (hs - vec2(2.0));
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 2.0;
    float cover = clamp(0.5 - d, 0.0, 1.0);
    if (inSeg > segW) cover = 0.0;
    if (cover <= 0.0) { gl_FragColor = vec4(0.0); return; }

    float pos = (idx + 0.5) / u_segs;               // segment centre, 0..1
    bool lit = pos <= u_value;
    vec3 c = pos >= u_highAt ? u_high : (pos >= u_midAt ? u_mid : u_low);
    if (u_flash > 0.5) c = u_high;
    gl_FragColor = lit ? vec4(c, cover) : vec4(u_track.rgb, u_track.a * cover);
}
`;

const ARC = `// Thin open arc gauge for a cluster-render "effect" layer (GLSL ES 1.00).
// u_start / u_sweep (radians, clockwise from 12 o'clock; a negative sweep runs anticlockwise), round
// ends, filled from the start. hud.js default: 270 degrees from the lower left, the gap at the bottom.
// Uniforms from hud.js:
//   u_value  0..1 of the sweep
//   u_size   layer size in px (w, h)
//   u_color  lit arc (rgb 0..1)
//   u_track  unlit arc (rgba, straight alpha)
//   u_width  stroke width in px
// Output is straight alpha (same open question as the shift bar shader above).
precision mediump float;
varying vec2 v_uv;
uniform float u_value;
uniform vec2 u_size;
uniform vec3 u_color;
uniform vec4 u_track;
uniform float u_width;
uniform float u_start;
uniform float u_sweep;
uniform float u_peak;    // peak hold 0..1 of the sweep, a bright dot on the stroke (below 0: none)
uniform vec3 u_peakC;

const float PI = 3.14159265359;

// distance from point p (centred, px) to the arc from angle a0 sweeping s, radius r
float arcDist(vec2 p, float r, float a0, float s) {
    float a = atan(p.x, p.y);           // clockwise from 12 o'clock, -PI..PI
    float rel = mod(a - a0 + 4.0 * PI, 2.0 * PI);
    if (rel <= s) return abs(length(p) - r);
    vec2 e0 = r * vec2(sin(a0), cos(a0));
    vec2 e1 = r * vec2(sin(a0 + s), cos(a0 + s));
    return min(length(p - e0), length(p - e1));   // round end caps
}

void main() {
    vec2 p = vec2(v_uv.x - 0.5, 0.5 - v_uv.y) * u_size;   // px from centre, +y up (v_uv is top-left)
    float start = u_start, sweep = u_sweep;
    if (sweep < 0.0) { p.x = -p.x; start = -start; sweep = -sweep; }   // anticlockwise = mirrored clockwise
    float r = min(u_size.x, u_size.y) * 0.5 - u_width * 0.5 - 1.0;
    float hw = u_width * 0.5;
    float dTrack = arcDist(p, r, start, sweep) - hw;
    float lit = clamp(u_value, 0.0, 1.0) * sweep;
    float dLit = lit > 0.001 ? arcDist(p, r, start, lit) - hw : 1e5;
    float cLit = clamp(0.5 - dLit, 0.0, 1.0);
    float cTrack = clamp(0.5 - dTrack, 0.0, 1.0);
    if (u_peak >= 0.0) {
        float pa = start + clamp(u_peak, 0.0, 1.0) * sweep;
        float dp = length(p - r * vec2(sin(pa), cos(pa))) - hw * 1.35;
        float cp = clamp(0.5 - dp, 0.0, 1.0);
        if (cp > 0.0) { gl_FragColor = vec4(u_peakC, cp); return; }
    }
    if (cLit > 0.0) gl_FragColor = vec4(u_color, cLit);
    else gl_FragColor = vec4(u_track.rgb, u_track.a * cTrack);
}
`;

const REVBAR = `// G20 Live Cockpit style rev bar for a cluster-render "effect" layer (GLSL ES 1.00), after
// cauliflowermossgrape's Redline app (MIT). From the top of the layer: u_top px for the shift-point and
// redline marks, then the bar (u_barH px, slanted: its top edge is u_slant px right of its bottom
// edge), then the scale ticks. The bar fills left to right in 500 rpm segments; each lit segment
// takes the ramp colour of its position up to the shift point (u_from -> u_to), all u_hot from the
// shift point on. Unlit: u_track, and u_hot faint past the redline. A white needle leads the fill;
// a thin slanted line holds the peak. Uniforms (rpm values are rpm, not 0..1):
//   u_size, u_top, u_barH, u_slant   px
//   u_max, u_value, u_shift, u_red, u_peak   rpm
//   u_from, u_to, u_hot   rgb 0..1;  u_track, u_tick, u_fg   rgba (straight alpha)
//   u_shiftNow   1 = at or past the shift point
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_size;
uniform float u_top;
uniform float u_barH;
uniform float u_slant;
uniform float u_max;
uniform float u_value;
uniform float u_shift;
uniform float u_red;
uniform float u_peak;
uniform vec3 u_from;
uniform vec3 u_to;
uniform vec3 u_hot;
uniform vec4 u_track;
uniform vec4 u_tick;
uniform vec4 u_fg;
uniform float u_shiftNow;

vec4 over(vec4 top, vec4 under) {           // straight-alpha "top over under"
    float a = top.a + under.a * (1.0 - top.a);
    if (a <= 0.0) return vec4(0.0);
    return vec4((top.rgb * top.a + under.rgb * under.a * (1.0 - top.a)) / a, a);
}

void main() {
    float px = v_uv.x * u_size.x;
    float py = v_uv.y * u_size.y;   // px from the top
    float bw = u_size.x - u_slant;            // bar length along the bottom edge
    float perRpm = bw / u_max;
    vec4 c = vec4(0.0);

    // marks above the bar: shift point (amber) and redline (red), at the bar's top edge
    if (py < u_top - 2.0) {
        float ds = abs(px - (u_shift * perRpm + u_slant));
        float dr = abs(px - (u_red * perRpm + u_slant));
        if (ds < 2.0) c = vec4(1.0, 0.76, 0.1, clamp(2.0 - ds, 0.0, 1.0));
        if (dr < 2.0) c = vec4(u_hot, clamp(2.0 - dr, 0.0, 1.0));
        gl_FragColor = c; return;
    }

    float by = py - u_top;                    // px down from the bar's top edge
    if (by <= u_barH) {
        float off = u_slant * (u_barH - by) / u_barH;
        float s = px - off;                   // px along the bar at this height
        float rpm = s / perRpm;
        float inside = clamp(s + 0.5, 0.0, 1.0) * clamp(bw - s + 0.5, 0.0, 1.0)
            * clamp(by + 0.5, 0.0, 1.0) * clamp(u_barH - by + 0.5, 0.0, 1.0);
        // slanted 3 px gap every 500 rpm
        float seg = floor(rpm / 500.0);
        float dGap = abs(s - floor(rpm / 500.0 + 0.5) * 500.0 * perRpm);
        float gap = rpm > 250.0 && rpm < u_max - 250.0 ? clamp(dGap - 1.0, 0.0, 1.0) : 1.0;
        vec4 bar;
        if (rpm <= u_value) {
            float f = clamp((seg * 500.0 + 250.0) / u_shift, 0.0, 1.0);
            vec3 col = u_shiftNow > 0.5 ? u_hot : mix(u_from, u_to, f);
            bar = vec4(col, 1.0);
        } else if (rpm >= u_red) bar = vec4(u_hot, 0.3);
        else bar = u_track;
        c = vec4(bar.rgb, bar.a * inside * gap);
        // peak: a thin slanted line where the rpm last peaked (only above the current rpm)
        if (u_peak > u_value + 60.0) {
            float dp = abs(s - u_peak * perRpm);
            vec3 pc = u_peak >= u_shift ? u_hot : mix(u_from, u_to, clamp(u_peak / u_shift, 0.0, 1.0));
            c = over(vec4(pc, clamp(1.5 - dp, 0.0, 1.0) * inside), c);
        }
        // needle: the bright leading edge of the fill
        if (u_value > 50.0) {
            float dn = abs(s - min(u_value, u_max) * perRpm);
            c = over(vec4(1.0, 1.0, 1.0, clamp(2.5 - dn, 0.0, 1.0) * clamp(by + 2.5, 0.0, 1.0) * clamp(u_barH - by + 2.5, 0.0, 1.0)), c);
        }
        gl_FragColor = c; return;
    }

    // scale ticks under the bar: every 500 rpm, longer every 1000, red from the redline
    float ty = by - u_barH - 4.0;
    if (ty >= 0.0) {
        float rpm = px / perRpm;
        float k = floor(rpm / 500.0 + 0.5);
        float d = abs(px - k * 500.0 * perRpm);
        bool major = mod(k, 2.0) < 0.5;
        float len = major ? 10.0 : 5.0;
        float hw = major ? 1.25 : 0.75;
        float a = clamp(hw + 0.5 - d, 0.0, 1.0) * (ty <= len ? 1.0 : 0.0);
        vec4 tc = k * 500.0 >= u_red ? vec4(u_hot, 1.0) : (major ? u_fg : u_tick);
        c = vec4(tc.rgb, tc.a * a);
    }
    gl_FragColor = c;
}
`;

const LIGHTS = `// Shift lights for a cluster-render "effect" layer (GLSL ES 1.00), after cauliflowermossgrape's Redline
// app (MIT): u_n rounded lights in a row, green -> yellow -> red from left to right. u_lit of them are
// on (they fill from a start rpm up to the shift point); u_strobe 1 = at the shift point: all red.
// The last u_tail lights are blue instead (the GT3 dash look; 0 = none). u_round 1 = round lights; 2 = a string of
// holiday bulbs: round, coloured red, green, yellow (gold), blue in turn by their own uniforms (hud_holiday.js).
//   u_size px, u_n count, u_lit count (0..u_n), u_tail count, u_strobe 0/1, u_green/u_yellow/u_red/u_blue rgb,
//   u_off (alpha when off), u_skip driver camera wings: px from the layer's left (from, to) left empty, then u_n
//   lights on each side, mirrored, filling from the outer ends in towards the gap (to <= from: one row as usual)
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_size;
uniform float u_n;
uniform float u_lit;
uniform float u_tail;
uniform float u_round;
uniform float u_strobe;
uniform vec3 u_green;
uniform vec3 u_yellow;
uniform vec3 u_red;
uniform vec3 u_blue;
uniform float u_off;
uniform vec2 u_skip;

void main() {
    float gapPx = 6.0;
    float slot = (u_size.x + gapPx) / u_n;
    float px = v_uv.x * u_size.x;
    float py = v_uv.y * u_size.y;
    float local = px;                               // px from where the fill starts
    if (u_skip.y > u_skip.x) {                      // wings: left from its left end, right mirrored from its right end
        if (px >= u_skip.x && px < u_skip.y) { gl_FragColor = vec4(0.0); return; }
        if (px < u_skip.x) slot = (u_skip.x + gapPx) / u_n;
        else { slot = (u_size.x - u_skip.y + gapPx) / u_n; local = u_size.x - px; }
    }
    float idx = floor(local / slot);
    float inSeg = local - idx * slot;
    float segW = slot - gapPx;
    if (inSeg > segW || idx >= u_n) { gl_FragColor = vec4(0.0); return; }
    vec2 hs = vec2(segW, u_size.y) * 0.5;
    vec2 p = vec2(inSeg, py) - hs;
    float r = u_round > 0.5 ? min(hs.x, hs.y) : min(4.0, hs.y);
    if (u_round > 0.5) hs = vec2(r);
    p = vec2(inSeg, py) - vec2(segW, u_size.y) * 0.5;
    vec2 q = abs(p) - (hs - vec2(r));
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    float cover = clamp(0.5 - d, 0.0, 1.0);
    float nMain = max(1.0, u_n - u_tail);
    float f = idx / max(1.0, nMain - 1.0);
    vec3 col = idx >= nMain ? u_blue : (f < 0.42 ? u_green : (f < 0.75 ? u_yellow : u_red));
    if (u_round > 1.5) {
        float b = mod(idx, 4.0);
        col = b < 0.5 ? u_red : (b < 1.5 ? u_green : (b < 2.5 ? u_yellow : u_blue));
    }
    bool on = idx < u_lit;
    if (u_strobe > 0.5) { col = u_red; on = true; }
    gl_FragColor = vec4(col, cover * (on ? 1.0 : u_off));
}
`;

const FILL = `// Solid fill for a cluster-render "effect" layer (GLSL ES 1.00): u_color everywhere, except a
// see-through rounded hole u_hole (x, y, w, h px from the layer's top left; w = 0: no hole), radius u_holeR.
// On the cluster, an opaque fill hides BMW's own gauges under it; the hole lets the map window show.
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_color;
uniform vec4 u_hole;
uniform float u_holeR;

void main() {
    vec2 p = vec2(v_uv.x * u_size.x, v_uv.y * u_size.y);
    float a = u_color.a;
    if (u_hole.z > 0.0) {
        vec2 hs = u_hole.zw * 0.5;
        vec2 q = abs(p - (u_hole.xy + hs)) - (hs - vec2(u_holeR));
        float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - u_holeR;
        a *= clamp(d + 0.5, 0.0, 1.0);
    }
    gl_FragColor = vec4(u_color.rgb, a);
}
`;

const BOX = `// Framed box for a cluster-render "effect" layer (GLSL ES 1.00), the race-dash readout box: a rounded
// frame u_border px wide in u_line, filled u_fill, with a header strip u_headH px tall in u_head across the
// top (0 = none). Colours rgba, straight alpha. u_size, u_border, u_headH, u_radius in px.
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_fill;
uniform vec4 u_line;
uniform vec4 u_head;
uniform float u_headH;
uniform float u_border;
uniform float u_radius;

void main() {
    vec2 p = vec2(v_uv.x * u_size.x, v_uv.y * u_size.y);
    vec2 hs = u_size * 0.5;
    vec2 q = abs(p - hs) - (hs - vec2(u_radius));
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - u_radius;   // < 0 inside
    float outer = clamp(0.5 - d, 0.0, 1.0);
    if (outer <= 0.0) { gl_FragColor = vec4(0.0); return; }
    vec4 c = p.y < u_headH ? u_head : u_fill;
    float edge = clamp(d + u_border + 0.5, 0.0, 1.0);                       // 1 within the frame
    vec4 col = mix(c, u_line, edge);
    gl_FragColor = vec4(col.rgb, col.a * outer);
}
`;

const BOXES = `// The GT3 race dash's frame in one cluster-render "effect" layer (GLSL ES 1.00): the background u_bg over the
// whole layer, a see-through rounded hole for BMW's map (u_hole x, y, w, h in layer px, already inset; w 0 = none;
// corner radius u_holeR) and up to 12 framed readout boxes from the layout: each a rounded frame in u_line, filled
// u_fill, with a header strip across its top in u_head (or u_accent). Array uniforms (sent with type vec4):
//   u_box[i]       x, y, w, h in layer px
//   u_boxStyle[i]  header height px, border px, corner radius px, header kind (0 u_head, 1 u_accent)
//   u_n            boxes in use (the rest are skipped). Boxes must not overlap each other or the hole.
// Colours rgba, straight alpha. The loop bound is constant and the arrays are indexed by the loop counter only,
// as GLSL ES 1.00 requires.
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_bg;
uniform vec4 u_hole;
uniform float u_holeR;
uniform float u_n;
uniform vec4 u_box[12];
uniform vec4 u_boxStyle[12];
uniform vec4 u_fill;
uniform vec4 u_line;
uniform vec4 u_head;
uniform vec4 u_accent;

// signed distance to the rounded rect r (x, y, w, h), radius rad; < 0 inside
float sdBox(vec2 p, vec4 r, float rad) {
    vec2 hs = r.zw * 0.5;
    vec2 q = abs(p - (r.xy + hs)) - (hs - vec2(rad));
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
}
vec4 over(vec4 top, vec4 under) {           // straight-alpha "top over under"
    float a = top.a + under.a * (1.0 - top.a);
    if (a <= 0.0) return vec4(0.0);
    return vec4((top.rgb * top.a + under.rgb * under.a * (1.0 - top.a)) / a, a);
}

void main() {
    vec2 p = v_uv * u_size;
    vec4 c = u_bg;
    if (u_hole.z > 0.0) c.a *= clamp(sdBox(p, u_hole, u_holeR) + 0.5, 0.0, 1.0);
    for (int i = 0; i < 12; i++) {
        if (float(i) >= u_n) break;
        vec4 b = u_box[i];
        vec4 s = u_boxStyle[i];
        if (p.x < b.x - 1.0 || p.x > b.x + b.z + 1.0 || p.y < b.y - 1.0 || p.y > b.y + b.w + 1.0) continue;
        float d = sdBox(p, b, s.z);
        float outer = clamp(0.5 - d, 0.0, 1.0);
        if (outer <= 0.0) continue;
        vec4 inner = p.y < b.y + s.x ? (s.w > 0.5 ? u_accent : u_head) : u_fill;
        float edge = clamp(d + s.y + 0.5, 0.0, 1.0);               // 1 within the frame
        vec4 col = mix(inner, u_line, edge);
        c = over(vec4(col.rgb, col.a * outer), c);
    }
    gl_FragColor = c;
}
`;

const GRID = `// Calibration grid for a cluster-render "effect" layer (GLSL ES 1.00): a line every u_step px, a brighter
// one every u_major steps, a frame round the edge. v_uv (0,0) is the top-left.
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_size;
uniform float u_step;
uniform float u_major;
uniform vec4 u_minor;
uniform vec4 u_majorC;

void main() {
    vec2 p = v_uv * u_size;
    vec2 m = mod(p, u_step);
    vec2 big = mod(p, u_step * u_major);
    bool edge = p.x < 2.0 || p.y < 2.0 || p.x > u_size.x - 2.0 || p.y > u_size.y - 2.0;
    if (edge || big.x < 2.0 || big.y < 2.0) gl_FragColor = u_majorC;
    else if (m.x < 1.0 || m.y < 1.0) gl_FragColor = u_minor;
    else gl_FragColor = vec4(0.0);
}
`;

const SEGBAR = `// Segmented level bar for a cluster-render "effect" layer (GLSL ES 1.00): u_segs segments, the first
// u_lit of them lit (brightening left to right), each slanted u_slant px. v_uv (0,0) is the top-left.
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_size;
uniform float u_segs;
uniform float u_lit;
uniform vec4 u_on;
uniform vec4 u_offC;
uniform float u_slant;

void main() {
    vec2 p = v_uv * u_size;
    float x = p.x - u_slant * (1.0 - v_uv.y);
    float gap = 8.0;
    float slot = (u_size.x - u_slant + gap) / u_segs;
    float i = floor(x / slot);
    float fx = x - i * slot;
    float a = clamp(fx + 0.5, 0.0, 1.0) * clamp(slot - gap - fx + 0.5, 0.0, 1.0);
    if (i < 0.0 || i >= u_segs || a <= 0.0) { gl_FragColor = vec4(0.0); return; }
    vec4 col = i < u_lit ? vec4(u_on.rgb * mix(0.72, 1.0, fx / (slot - gap)), u_on.a) : u_offC;
    gl_FragColor = vec4(col.rgb, col.a * a);
}
`;

const MDASH = `// The M theme's whole backdrop in one cluster-render "effect" layer (GLSL ES 1.00), traced off a photo of a current
// M8's cluster (design/photos/ref-m8-cluster.png, warped to 1920x720): black, with a near-black card either side whose
// inner edge follows the rev blade, whose top edge is the photo's curve and whose bottom outer corner is a big round;
// the centre line with its bright end caps, the tyre block's car glyph and dividers (the eight values are text widgets),
// the two side dials over the cards (the photo's thin glass bracket, hatched bezel, red level line), the tricolour mark
// and the four setup level bars (slanted segments, the one at the level red, the rest grey, as the M8 draws them).
// Positions in target px from the layout (hud.js). v_uv (0,0) is the top-left.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_card;      // left card: outer edge x, bottom y, bottom-outer corner radius, top-outer corner rounding (the right card is its mirror)
uniform vec3 u_cardCutR;  // the right card's lower outer corner, cut back on a circle (mirrored frame: cx, cy, r; r 0 = none): the M8's
                          // right card is cut further than its left one, so the oil dial's numbers sit on black
uniform vec3 u_cardTop;   // the left card's top edge, y = a x^2 + b x + c (traced off the M8 photo)
uniform float u_cardFill; // the card's grey level 0..1 (0 = black, outline only)
uniform vec4 u_blade;     // the left rev blade's outer edge: x at the bend, y of the bend, x per y px above / below it
uniform vec2 u_bladeB;    // the bend's roundness px, the card's gap from the blade px
uniform vec4 u_line;      // centre line x0, y, x1, cap length
uniform vec3 u_tyre;      // the tyre block's car glyph: centre x, y, scale (0 = none)
uniform vec4 u_gaugeL;    // left gauge centre x, y, radius, value 0..1
uniform vec4 u_gaugeR;    // right gauge
uniform vec3 u_mark;      // tricolour mark x, y, scale (0 = none)
uniform vec3 u_red;
uniform vec4 u_seg0;      // setup level bars x, y, w, h (a height of 0: none)
uniform vec4 u_seg1;
uniform vec4 u_seg2;
uniform vec4 u_seg3;
uniform vec4 u_segLit;    // the level per bar (1-based; 0 = none lit)
uniform vec4 u_segMax;    // segments per bar
uniform float u_segSlant; // px each segment leans
uniform vec4 u_hole;      // the map window x, y, w, h px, already inset (w 0 = none): cut see-through over the map
uniform float u_holeR;    // its corner radius px

const float PI = 3.14159265;

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec4 over(vec4 top, vec4 under) {
    float a = top.a + under.a * (1.0 - top.a);
    if (a <= 0.0) return vec4(0.0);
    return vec4((top.rgb * top.a + under.rgb * under.a * (1.0 - top.a)) / a, a);
}
float segD(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }

float sdRoundBox(vec2 p, vec4 r, float rad) {
    vec2 c = r.xy + r.zw * 0.5;
    vec2 q = abs(p - c) - r.zw * 0.5 + rad;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
}
float angOf(vec2 d) { float a = atan(d.x, -d.y); return a < 0.0 ? a + 2.0 * PI : a; }
// the left blade's outer edge x at y (mtach's curve)
float bladeX(float y) {
    float dy = y - u_blade.y;
    float k = dy < 0.0 ? u_blade.z : u_blade.w;
    return u_blade.x + k * (sqrt(dy * dy + u_bladeB.x * u_bladeB.x) - u_bladeB.x);
}
// smooth intersection of two signed distances (rounds the corner where they meet)
float smax(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0); return mix(b, a, h) + k * h * (1.0 - h); }
// the left card as the M8 draws it: a wedge whose top edge is the traced curve, outer edge at u_card.x, bottom at
// u_card.y, inner side along the blade; the bottom-outer corner is a big round (the fuel dial sits over it); < 0 inside
float cardD(vec2 p, float right) {
    float fx = u_cardTop.x * p.x * p.x + u_cardTop.y * p.x + u_cardTop.z;
    float slope = 2.0 * u_cardTop.x * p.x + u_cardTop.y;
    float dTop = (fx - p.y) / sqrt(1.0 + slope * slope);
    float dLeft = u_card.x - p.x;
    float dBot = p.y - u_card.y;
    float d = smax(dTop, dLeft, u_card.w);
    d = max(d, dBot);
    vec2 cc = vec2(u_card.x + u_card.z, u_card.y - u_card.z);
    if (p.x < cc.x && p.y > cc.y) d = max(d, length(p - cc) - u_card.z);
    d = max(d, p.x - (bladeX(p.y) - u_bladeB.y));
    if (right > 0.5 && u_cardCutR.z > 0.0) d = max(d, length(p - u_cardCutR.xy) - u_cardCutR.z);
    return d;
}
// the card: near-black (the panel brightens every dark tint, so the fill stays tiny), a shade lighter and bluer at
// the top, with a faint lighter rim
vec4 card(vec2 p, vec2 dial, float right, vec4 c) {
    float d = cardD(p, right);
    if (d > 2.0) return c;
    float top = u_cardTop.z - u_cardTop.y * u_cardTop.y / (4.0 * u_cardTop.x);   // the curve's lowest y (its vertex)
    float fy = clamp((p.y - top) / max(u_card.y - top, 1.0), 0.0, 1.0);
    float grey = u_cardFill * mix(1.3, 0.75, fy);
    c = over(vec4(vec3(grey, grey, grey * 1.18), cov(d)), c);
    // the rim stops inside the dial's area (as on the M8, where the dial covers the card's edge), so no label sits on it;
    // 118..130 px at the photo's dial size (r 120), scaled with the layout's
    float kd = u_gaugeL.z / 120.0;
    float hide = 1.0 - smoothstep(118.0 * kd, 130.0 * kd, length(p - dial));
    c = over(vec4(0.5, 0.53, 0.58, 0.3 * cov(abs(d + 1.2) - 0.9) * (1.0 - hide)), c);
    return c;
}
// the tyre block: the car seen from above (outline body, four wheels) between the four readouts,
// a divider under each front pair, a tick above and below the car
vec4 tyreBlock(vec2 p, vec4 c) {
    if (u_tyre.z <= 0.0) return c;
    vec2 q = (p - u_tyre.xy) / u_tyre.z;
    if (abs(q.x) > 80.0 || abs(q.y) > 70.0) return c;
    float body = abs(sdRoundBox(q, vec4(-11.0, -20.0, 22.0, 40.0), 7.0)) - 1.1;
    vec2 a = vec2(abs(q.x) - 13.5, abs(q.y) - 11.0);
    float wheel = max(abs(a.x) - 2.2, abs(a.y) - 4.5);
    float hl = min(segD(q, vec2(-68.0, 0.0), vec2(-28.0, 0.0)), segD(q, vec2(28.0, 0.0), vec2(68.0, 0.0))) - 0.9;
    float vt = min(segD(q, vec2(0.0, -62.0), vec2(0.0, -42.0)), segD(q, vec2(0.0, 42.0), vec2(0.0, 62.0))) - 0.9;
    c = over(vec4(0.72, 0.76, 0.82, cov(min(body, min(hl, vt)) * u_tyre.z)), c);
    c = over(vec4(0.36, 0.78, 0.42, cov(wheel * u_tyre.z)), c);
    return c;
}
// a setup level bar: s.y segments slanted, number lit (1-based) red, the rest grey
vec4 segbar(vec2 p, vec4 b, vec2 s, vec4 c) {
    if (b.w <= 0.0 || p.y < b.y - 1.0 || p.y > b.y + b.w + 1.0 || p.x < b.x - 1.0 || p.x > b.x + b.z + 1.0) return c;
    float fy = (p.y - b.y) / b.w;
    float x = p.x - b.x - u_segSlant * (1.0 - fy);
    float gap = 10.0;
    float slot = (b.z - u_segSlant + gap) / s.y;
    float i = floor(x / slot);
    float fx = x - i * slot;
    float a = clamp(fx + 0.5, 0.0, 1.0) * clamp(slot - gap - fx + 0.5, 0.0, 1.0) * clamp(p.y - b.y + 0.5, 0.0, 1.0) * clamp(b.y + b.w - p.y + 0.5, 0.0, 1.0);
    if (i < 0.0 || i >= s.y || a <= 0.0) return c;
    bool on = abs(i + 1.0 - s.x) < 0.5;
    vec3 col = on ? u_red * mix(0.85, 1.0, fx / (slot - gap)) : vec3(0.5, 0.53, 0.58);
    return over(vec4(col, (on ? 1.0 : 0.8) * a), c);
}

// a side dial as the M8 draws it, traced off the photo: not a round gauge but a tall thin bracket cut from big
// circles. The glass lies inside a circle of radius 120 round the anchor g.xy and outside one of radius 180 round
// (57, -68), so it is ~6 px wide at the top and widens to ~12 at the bottom end; a hatched chrome bezel (an arc between
// radii 113 and 124 round (-13, 11)) runs down its outer side. The level reads by height: the glass is lit from the
// bottom up to the level, a faint glass with a thin outline above it, and a crisp red line across the glass marks the
// level (Nov 14 2026 clean-up after car close-ups: the glowing streaks stuck out past the glass, the unlit glass was a
// sliver, the glass and the bezel ended on different cuts). Both end on the same lines: y -10 at the top, a ray from
// the bezel's centre at the bottom (fuel 75 degrees, through the glass's old end at x 14; oil 100, shorter), corners
// rounded 2 px. Units are the photo's px with g.z = 120 there. Drawn in the left frame; the right dial comes through
// the mirror.
float rIn(float a, float b, float r) {          // two "inside" distances (positive inside) intersected, corner rounded r
    return -(min(-r, max(-a, -b)) + length(max(vec2(r - a, r - b), 0.0)));
}
vec4 gauge(vec2 p, vec4 g, float zones, vec4 c) {
    float k = g.z / 120.0;
    vec2 q = (p - g.xy) / k;
    if (q.x < -140.0 || q.x > 70.0 || q.y < -22.0 || q.y > 140.0) return c;
    float v = clamp(g.w, 0.0, 1.0);
    // the shared end cuts: the top at y -10, the bottom along a ray from the bezel's centre
    vec2 qb = q - vec2(-13.0, 11.0);
    float ae = radians(zones > 0.5 ? 100.0 : 75.0);
    float ends = min(q.y + 10.0, dot(qb, vec2(-sin(ae), cos(ae))));            // positive on the dial's side of both cuts
    // the bezel: double-edged and hatched
    float rb = length(qb);
    float bez = rIn(min(rb - 112.5, 124.0 - rb), ends, 2.0);
    if (bez > -1.5) {
        float ab = atan(qb.y, qb.x);
        float hatch = step(0.5, fract(ab * 30.0));
        float edge = cov(abs(bez) * k - 0.8);
        c = over(vec4(0.8, 0.82, 0.88, min(1.0, cov(-bez * k) * (0.4 + 0.35 * hatch) + 0.7 * edge)), c);
    }
    // the glass
    float dOut = 120.0 - length(q);
    float dIn = length(q - vec2(57.0, -68.0)) - 180.0;
    float inside = rIn(min(dOut, dIn), ends, 2.0);
    if (inside > -1.5) {
        float f = clamp(dOut / max(dOut + max(dIn, 0.0), 1.0), 0.0, 1.0);        // 0 at the outer edge, 1 at the inner
        float yv = zones > 0.5 ? mix(97.0, 7.0, v) : mix(100.0, 2.0, v);
        float lit = clamp((q.y - yv) * k + 0.5, 0.0, 1.0);                        // below the level line
        vec4 dark = vec4(0.55, 0.57, 0.63, 0.16);
        vec4 bright = vec4(mix(vec3(0.96, 0.97, 0.99), vec3(0.55, 0.57, 0.63), f), mix(1.0, 0.55, f));
        vec4 glass = mix(dark, bright, lit);
        float a = cov(-inside * k);
        c = over(vec4(glass.rgb, glass.a * a), c);
        c = over(vec4(0.85, 0.87, 0.92, 0.45 * cov(abs(inside * k) - 0.6) * (1.0 - lit)), c);   // the unlit glass's outline
        c = over(vec4(u_red, a * cov(abs(q.y - yv) * k - 1.2)), c);                              // the level, inside the glass only
    }
    return c;
}

void main() {
    vec2 p = v_uv * u_size;
    vec2 pm = vec2(u_size.x - p.x, p.y);        // the right half, mirrored into the left frame
    vec4 c = vec4(0.0, 0.0, 0.0, 1.0);           // black, as the M8

    // the two cards: the left one as laid out, the right one its mirror
    c = card(p, u_gaugeL.xy, 0.0, c);
    c = card(pm, vec2(u_size.x - u_gaugeR.x, u_gaugeR.y), 1.0, c);

    // centre line, bright caps at both ends
    if (abs(p.y - u_line.y) < 6.0) {
        c = over(vec4(0.62, 0.66, 0.73, 0.8 * cov(segD(p, u_line.xy, u_line.zy) - 1.6)), c);
        float l = segD(p, u_line.xy + vec2(6.0, 0.0), u_line.xy + vec2(u_line.w, 0.0)) - 2.0 - 1.2 * clamp((p.x - u_line.x) / u_line.w, 0.0, 1.0);
        float r = segD(p, u_line.zy - vec2(u_line.w, 0.0), u_line.zy - vec2(6.0, 0.0)) - 2.0 - 1.2 * clamp((u_line.z - p.x) / u_line.w, 0.0, 1.0);
        c = over(vec4(0.95, 0.96, 0.98, cov(min(l, r))), c);
    }

    c = tyreBlock(p, c);

    // the side dials, traced off the M8 photo: the glass crescent, the fuel one as laid out, the oil one its mirror
    c = gauge(p, u_gaugeL, 0.0, c);
    c = gauge(pm, vec4(u_size.x - u_gaugeR.x, u_gaugeR.yzw), 1.0, c);

    c = segbar(p, u_seg0, vec2(u_segLit.x, u_segMax.x), c);
    c = segbar(p, u_seg1, vec2(u_segLit.y, u_segMax.y), c);
    c = segbar(p, u_seg2, vec2(u_segLit.z, u_segMax.z), c);
    c = segbar(p, u_seg3, vec2(u_segLit.w, u_segMax.w), c);

    // the map window between the rev blades ("Show Waze map inside the theme"): a rounded see-through hole
    if (u_hole.z > 0.0) {
        vec2 hs = u_hole.zw * 0.5;
        vec2 q = abs(p - (u_hole.xy + hs)) - (hs - vec2(u_holeR));
        float hd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - u_holeR;
        c.a *= clamp(hd + 0.5, 0.0, 1.0);
    }

    // tricolour mark: three slanted bars
    if (u_mark.z > 0.0) {
        vec2 m = (p - u_mark.xy) / u_mark.z;
        if (m.y > -1.0 && m.y < 21.0 && m.x > -2.0 && m.x < 60.0) {
            float lx = m.x - 7.0 * (1.0 - m.y / 20.0);
            float i = floor(lx / 16.0);
            float fx = lx - i * 16.0;
            float inside = cov((max(abs(fx - 6.5) - 6.5, abs(m.y - 10.0) - 10.0)) * u_mark.z);
            vec3 mc = i < 0.5 ? vec3(0.31, 0.71, 1.0) : (i < 1.5 ? vec3(0.17, 0.29, 0.78) : vec3(0.9, 0.13, 0.17));
            if (i >= 0.0 && i <= 2.0) c = over(vec4(mc, inside), c);
        }
    }
    gl_FragColor = c;
}
`;
const MTACH = `// The M theme's rev bar (GLSL ES 1.00), after the M8's: a bowed glass blade (the curve bends at u_geoA.z with a
// large roundness, so it reads as one arc), wide at 0 rpm and narrow at the top, with a bright silver outer
// edge and bright ticks running in from it every 1000 rpm. The part below the rpm is lit dim grey, a glowing red
// block rides the blade at the rpm (the M8's marker), an outlined grey foot block fills the bottom 20 px, orange dashes sit before
// the redline and a solid red line past it. Drawn as the left bar; u_side 1 mirrors it. v_uv (0,0) is the top-left.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform float u_side;
uniform vec4 u_geoA;      // y at 0 rpm, y at max, y of the bend, outer-edge x at the bend (layer px, left frame)
uniform vec3 u_geoB;      // slope above the bend, slope below it, bend roundness px
uniform vec3 u_wid;       // blade width at 0 rpm, at max, extra at the bend
uniform float u_ticks;    // max / 1000
uniform float u_value;    // 0..1
uniform float u_orange;   // 0..1, orange dashes from here
uniform float u_redFrom;  // 0..1, red dashes from here (the redline)
uniform float u_shiftNow;
uniform vec3 u_red;

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec4 over(vec4 top, vec4 under) {
    float a = top.a + under.a * (1.0 - top.a);
    if (a <= 0.0) return vec4(0.0);
    return vec4((top.rgb * top.a + under.rgb * under.a * (1.0 - top.a)) / a, a);
}
float segD(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }

void main() {
    vec2 p = v_uv * u_size;
    if (u_side > 0.0) p.x = u_size.x - p.x;
    float y0 = u_geoA.x, y8 = u_geoA.y, ym = u_geoA.z, xm = u_geoA.w;
    float dy = p.y - ym;
    float k = dy < 0.0 ? u_geoB.x : u_geoB.y;
    float sq = sqrt(dy * dy + u_geoB.z * u_geoB.z);
    float xo = xm + k * (sq - u_geoB.z);
    float slope = k * dy / sq;
    float d = (p.x - xo) / sqrt(1.0 + slope * slope);      // + = into the blade, towards the middle
    float t = (y0 - p.y) / (y0 - y8);
    float w = mix(u_wid.x, u_wid.y, clamp(t, 0.0, 1.0)) + u_wid.z * exp(-dy * dy / 22000.0);
    vec4 c = vec4(0.0);
    if (t >= 0.0 && t <= 1.0) {
        float inBand = clamp(d + 0.5, 0.0, 1.0) * clamp(w - d + 0.5, 0.0, 1.0);
        float across = clamp(d / w, 0.0, 1.0);
        float yn = y0 - u_value * (y0 - y8);
        vec4 g = vec4(0.62, 0.67, 0.74, mix(0.42, 0.06, across));          // empty glass (bright at the outer edge, as the M8's)
        if (p.y > yn) g = u_shiftNow > 0.5 ? vec4(u_red * 0.8, 0.6) : vec4(mix(vec3(0.86, 0.88, 0.92), vec3(0.6, 0.63, 0.68), across), mix(0.34, 0.22, across));
        // the foot: the bottom 20 px as an outlined grey block, as the M8 draws it
        if (p.y > y0 - 20.0) g = over(vec4(0.7, 0.72, 0.78, 0.22), g);
        g = over(vec4(0.9, 0.92, 0.95, 0.7 * cov(min(abs(p.y - (y0 - 19.0)), abs(p.y - (y0 - 1.5))) - 0.8)), g);
        // the marker: a red block at the rpm with a glow either side of it
        float dm = abs(p.y - yn);
        g = over(vec4(u_red, 0.5 * exp(-dm / 26.0)), g);
        g = over(vec4(mix(u_red, vec3(1.0, 0.45, 0.4), 0.35 * cov(dm - 5.0)), cov(dm - 14.0)), g);
        c = vec4(g.rgb, g.a * inBand);
        c = over(vec4(0.93, 0.95, 0.98, cov(abs(d) - 1.6)), c);               // outer edge
        c = over(vec4(1.0, 1.0, 1.0, 0.3 * cov(abs(d - 4.0) - 0.6)), c);       // its bevel
        c = over(vec4(0.66, 0.7, 0.76, 0.75 * cov(abs(d - w) - 0.8)), c);      // inner edge
        // BMW's marks: a solid red line from the redline, a few orange dashes in the run-up to it
        bool redM = t >= u_redFrom && d > 6.0 && d < 11.0;
        bool orM = t >= u_orange && t < u_redFrom - 0.01 && d > 6.0 && d < 11.0 && mod(p.y, 20.0) < 7.0;
        if (redM || orM) {
            c = over(vec4(redM ? u_red : vec3(1.0, 0.6, 0.1), 0.95), c);
        }
    }
    // ticks every 1000 rpm: bright, from the outer edge 24 px into the glass, as the M8 draws them
    float kk = floor(t * u_ticks + 0.5);
    float yk = y0 - kk / u_ticks * (y0 - y8);
    if (kk >= 0.0 && kk <= u_ticks && d > -2.0 && d < 24.0) {
        float ty = abs(p.y - yk) - 1.5;
        c = over(vec4(0.93, 0.95, 0.98, cov(ty)), c);
    }
    gl_FragColor = c;
}
`;
const SDASH = `// The Sport theme in one cluster-render "effect" layer (GLSL ES 1.00), after BMW's Live Cockpit Sport view:
// a blue speed bracket left and a red rev bracket right (the left one mirrored). Each is a thin bright outer
// line, a band that fills from the bottom (white marker at the value), a dark gap and a thin inner line round a
// black middle: plain black, or the map through a see-through rounded hole (u_hole; only the bottom strip draws
// over it, the fuel and oil bars are off while it is open). Two-tone fuel and oil bars inside the brackets, a blue / red strip at the bottom. v_uv (0,0) is
// the top-left. The backdrop is pure black: the car brightens dark tints (seen Nov 5 2026), so no dark panels.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_geo;       // outer line: y at the top, y at the bend, y at the bottom, x at the bend (left side)
uniform vec3 u_k;         // x per y px above the bend, below it, bend roundness px
uniform float u_w;        // band width
uniform float u_inner;    // the inner line's distance from the outer line
uniform vec2 u_scale;     // y of the scale's 0 and of its top mark
uniform vec2 u_ticks;     // marks left (speed), right (rpm)
uniform float u_speed;    // 0..1 along the scale
uniform float u_rpm;      // 0..1
uniform float u_redFrom;  // 0..1 (the redline)
uniform float u_orange;   // 0..1, yellow marks from here to the redline
uniform float u_fuel;     // 0..1
uniform float u_oil;      // 0..1
uniform vec4 u_fuelSeg;   // full end x, y, empty end x, y
uniform vec4 u_oilSeg;
uniform vec4 u_hole;      // map window x, y, w, h, already inset (w 0 = none)
uniform float u_holeR;    // the hole's corner radius px
uniform vec4 u_strip;     // bottom strip: left end x, top y, height, slant px
uniform float u_topEnd;   // the top lines run from the bracket to this x (left; mirrored on the right)
uniform vec4 u_road;      // the road in the middle (BMW's own Sport view draws one): horizon y, px scale, dash phase 0..1, on

const vec3 BLUE_LINE = vec3(0.36, 0.62, 1.0);
const vec3 BLUE_BAND = vec3(0.13, 0.3, 0.78);
const vec3 BLUE_LIT = vec3(0.62, 0.86, 1.0);
const vec3 BLUE_IN = vec3(0.2, 0.45, 0.98);
const vec3 RED_LINE = vec3(0.95, 0.12, 0.16);
const vec3 RED_BAND = vec3(0.33, 0.06, 0.1);
const vec3 RED_LIT = vec3(0.93, 0.1, 0.15);
const vec3 RED_IN = vec3(0.86, 0.08, 0.13);

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec4 over(vec4 top, vec4 under) {
    float a = top.a + under.a * (1.0 - top.a);
    if (a <= 0.0) return vec4(0.0);
    return vec4((top.rgb * top.a + under.rgb * under.a * (1.0 - top.a)) / a, a);
}
float segD(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
float segH(vec2 p, vec2 a, vec2 b) { vec2 ba = b - a; return clamp(dot(p - a, ba) / dot(ba, ba), 0.0, 1.0); }

float outerX(float y) {
    float dy = y - u_geo.y;
    float k = dy < 0.0 ? u_k.x : u_k.y;
    return u_geo.w + k * (sqrt(dy * dy + u_k.z * u_k.z) - u_k.z);
}
float outerSlope(float y) {
    float dy = y - u_geo.y;
    float k = dy < 0.0 ? u_k.x : u_k.y;
    return k * dy / sqrt(dy * dy + u_k.z * u_k.z);
}
// px from the outer line, inwards (perpendicular)
float dIn(vec2 q) { return (q.x - outerX(q.y)) / sqrt(1.0 + outerSlope(q.y) * outerSlope(q.y)); }

// one bracket in the left frame (q mirrored for the right one)
vec4 bracket(vec2 q, float val, float redFrom, float orange, float ticks, vec3 line, vec3 band, vec3 lit, vec3 inner, vec4 c) {
    float d = dIn(q);
    float yTopI = u_geo.x + 8.0;                              // the inner line's top run
    float t = (u_scale.x - q.y) / (u_scale.x - u_scale.y);    // 0 at the scale's 0
    bool inY = q.y > u_geo.x + 5.0 && q.y < u_geo.z - 4.0;
    // the band: lit up to the value, white marker on top
    float inB = (inY ? 1.0 : 0.0) * cov(-(d - 5.0)) * cov(d - 5.0 - u_w);
    if (inB > 0.0) {
        vec3 col = band;
        float a = 0.96;
        if (t <= val) col = mix(lit, mix(lit, vec3(1.0), 0.25), clamp((d - 5.0) / u_w, 0.0, 1.0)) * mix(0.8, 1.0, clamp(t / max(val, 0.01), 0.0, 1.0));
        c = over(vec4(col, a * inB), c);
        float yv = u_scale.x - val * (u_scale.x - u_scale.y);
        if (val > 0.002) c = over(vec4(1.0, 1.0, 1.0, inB * cov(abs(q.y - yv) - 2.0)), c);
        // marks at every label, on the band's outer half
        float kk = floor(t * ticks + 0.5);
        float yk = u_scale.x - kk / ticks * (u_scale.x - u_scale.y);
        if (kk >= 0.0 && kk <= ticks && d > 7.0 && d < 19.0) c = over(vec4(line, 0.9 * cov(abs(q.y - yk) - 1.2)), c);
        // redline: yellow dashes, then a solid red line, on the outer edge of the band
        if (redFrom < 1.5 && d > 8.0 && d < 13.0) {
            if (t >= redFrom && t <= 1.02) c = over(vec4(1.0, 0.2, 0.2, 1.0), c);
            else if (t >= orange && t < redFrom && mod(q.y, 16.0) < 7.0) c = over(vec4(1.0, 0.85, 0.1, 1.0), c);
        }
    }
    // the outer line, its top run and its bottom run
    float o = inY || abs(q.y - u_geo.x) < 6.0 || abs(q.y - u_geo.z) < 6.0 ? cov(abs(d - 1.0) - 1.8) : 0.0;
    vec2 tl = vec2(outerX(u_geo.x), u_geo.x), bl = vec2(outerX(u_geo.z), u_geo.z);
    o = max(o, cov(segD(q, tl, vec2(u_topEnd, u_geo.x)) - 2.2));
    o = max(o, cov(segD(q, bl, bl + vec2(u_inner + 40.0, 0.0)) - 2.2));
    c = over(vec4(line, 0.35 * exp(-abs(d) / 5.0) * (inY ? 1.0 : 0.0) * step(d, 0.0)), c);
    c = over(vec4(line, o), c);
    // the inner line: down the bracket from its top run to the bottom
    float il = (q.y > yTopI && q.y < u_geo.z - 6.0) ? cov(abs(d - u_inner) - 1.6) : 0.0;
    float xi = outerX(yTopI) + u_inner * sqrt(1.0 + outerSlope(yTopI) * outerSlope(yTopI));
    il = max(il, cov(segD(q, vec2(xi, yTopI), vec2(u_topEnd - 14.0, yTopI)) - 1.6));
    c = over(vec4(inner, 0.95 * il), c);
    return c;
}

// a two-tone slanted bar from the empty end b to the full end a, with a thin rail beside it
vec4 bar(vec2 p, vec4 s, float val, float zones, vec4 c) {
    vec2 a = s.xy, b = s.zw;
    float h = 1.0 - segH(p, a, b);
    vec2 dir = normalize(a - b), nrm = vec2(-dir.y, dir.x);
    float side = dot(p - b, nrm);
    float along = segD(p, a, b);
    if (along > 26.0) return c;
    float body = cov(abs(side) - 7.0) * cov(segD(p, a, b) - 7.5);
    vec3 col = vec3(0.92, 0.94, 0.97);
    if (zones > 0.5 && h > 0.88) col = vec3(1.0, 0.2, 0.22);
    if (zones > 0.5 && h < 0.1) col = vec3(0.25, 0.5, 1.0);
    c = over(vec4(0.36, 0.38, 0.44, 0.9 * body), c);
    c = over(vec4(col, body * step(h, val) * step(0.001, val)), c);
    c = over(vec4(0.5, 0.52, 0.58, 0.8 * cov(abs(side + 12.0) - 1.0) * cov(segD(p, a, b) - 13.0)), c);
    return c;
}

void main() {
    vec2 p = v_uv * u_size;
    vec2 pm = vec2(u_size.x - p.x, p.y);
    vec4 c = vec4(0.0, 0.0, 0.0, 1.0);

    c = bracket(p, u_speed, 2.0, 2.0, u_ticks.x, BLUE_LINE, BLUE_BAND, BLUE_LIT, BLUE_IN, c);
    c = bracket(pm, u_rpm, u_redFrom, u_orange, u_ticks.y, RED_LINE, RED_BAND, RED_LIT, RED_IN, c);
    // the map window: a rounded hole cut out of the backdrop and brackets, so the map shows clean; the fuel and
    // oil bars come off while it is open (they ran across the map, car photos Nov 7 2026), the bottom strip stays
    if (u_hole.z > 0.0) {
        vec2 hs = u_hole.zw * 0.5;
        vec2 q = abs(p - (u_hole.xy + hs)) - (hs - vec2(u_holeR));
        float hd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - u_holeR;
        c.a *= clamp(hd + 0.5, 0.0, 1.0);
    } else {
        // the road while no map shows: a soft blue surface, solid outer lines and dashed lane lines in perspective
        // from the horizon to the bottom line; the dashes run towards the driver with the speed (u_road.z)
        if (u_road.w > 0.5 && p.y > u_road.x + 1.0 && p.y < u_geo.z - 3.0) {
            float dy = p.y - u_road.x;
            float xw = (p.x - u_size.x * 0.5) * u_road.y / dy;          // across, lanes 1 wide
            float px = dy / u_road.y;                                   // screen px per lane
            float fade = smoothstep(0.0, 70.0, dy) * (1.0 - smoothstep(-30.0, 0.0, p.y - u_geo.z + 3.0) * 0.5);
            c = over(vec4(0.16, 0.36, 0.95, 0.5 * fade * cov((abs(xw) - 1.75) * px) * mix(0.55, 1.0, dy / (u_geo.z - u_road.x))), c);
            float hw = 1.2 + dy * 0.012;                                // line half width px, wider nearer
            float edge = cov(abs(abs(xw) - 1.5) * px - hw);
            float dash = step(fract(u_road.y * 120.0 / dy + u_road.z), 0.5);
            float lane = cov(abs(abs(xw) - 0.5) * px - hw) * dash;
            c = over(vec4(0.85, 0.93, 1.0, fade * max(edge, lane)), c);
        }
        c = bar(p, u_fuelSeg, u_fuel, 0.0, c);
        c = bar(p, u_oilSeg, u_oil, 1.0, c);
    }
    // the bottom line between the brackets
    if (abs(p.y - u_geo.z) < 3.0 && abs(p.x - u_size.x * 0.5) < u_size.x * 0.5 - outerX(u_geo.z))
        c = over(vec4(mix(BLUE_LINE, RED_LINE, step(u_size.x * 0.5, p.x)) * 0.8, cov(abs(p.y - u_geo.z) - 1.2)), c);

    // bottom strip: slanted ends, blue left of the middle, red right, thin dividers
    float sy = p.y - u_strip.y;
    if (sy > -2.0 && sy < u_strip.z + 2.0) {
        float xl = u_strip.x + (u_strip.z - sy) / u_strip.z * u_strip.w;     // left end leans in at the top
        float dx = abs(p.x - u_size.x * 0.5), xe = u_size.x * 0.5 - xl;
        float inside = cov(dx - xe) * cov(-sy) * cov(sy - u_strip.z);
        float f = dx / xe;
        vec3 sc = p.x < u_size.x * 0.5 ? mix(vec3(0.06, 0.2, 0.62), vec3(0.15, 0.36, 0.92), f) : mix(vec3(0.4, 0.05, 0.1), vec3(0.85, 0.1, 0.16), f);
        c = over(vec4(sc, 0.95 * inside), c);
        float div = cov(abs(mod(p.x - (u_strip.z - sy) * 0.45, 150.0) - 75.0) - 73.8);
        c = over(vec4(0.02, 0.03, 0.08, 0.5 * inside * div), c);
        c = over(vec4(1.0, 1.0, 1.0, 0.25 * inside * cov(abs(sy) - 1.0)), c);
    }
    gl_FragColor = c;
}
`;


const ATEXT = `// Atlas text for a cluster-render "effect" layer (GLSL ES 1.00): u_cells equal cells across the layer, each
// showing one glyph of the R8 glyph atlas bound to u_font (u_grid.x columns by u_grid.y rows of cells), picked
// by the codes in u_text (32 codes, 4 to a vec4; below 0 = empty). A new value is one uniform message, no
// pixels. After robertnisipeanu/idrive-apps js/showcase.js (TEXT_FS). v_uv (0,0) is the top-left.
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_font;
uniform vec4 u_text[8];
uniform float u_cells;
uniform vec2 u_grid;
uniform vec4 u_color;

float code(float cell) {
    float slot = floor(cell / 4.0), lane = cell - slot * 4.0;
    vec4 v = u_text[0];
    for (int i = 1; i < 8; i++) if (float(i) == slot) v = u_text[i];
    return lane < 0.5 ? v.x : lane < 1.5 ? v.y : lane < 2.5 ? v.z : v.w;
}

void main() {
    float x = v_uv.x * u_cells;
    float c = code(floor(x));
    float col = mod(c, u_grid.x), row = floor(c / u_grid.x);
    vec2 uv = vec2((col + fract(x)) / u_grid.x, (row + v_uv.y) / u_grid.y);
    float ink = c < 0.0 ? 0.0 : texture2D(u_font, uv).r;
    gl_FragColor = vec4(u_color.rgb, u_color.a * ink);
}
`;

const METER = `// A segmented bar meter for a cluster-render "effect" layer (GLSL ES 1.00): u_segs segments along the layer's
// width (or its height when u_vertical is 1, filling upward), the first u_value of the way lit. A lit segment takes
// u_c1 below u_at.x of the bar, u_c2 up to u_at.y, u_c3 from there (the retro green / amber / red, or warm-up blue /
// white / red); unlit ones u_track. u_peak 0..1 lights the segment it falls in u_peakC (below 0: none). u_gap px
// between segments. v_uv (0,0) is the top-left.
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_size;
uniform float u_value;
uniform float u_segs;
uniform float u_gap;
uniform float u_vertical;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;
uniform vec2 u_at;
uniform vec4 u_track;
uniform float u_peak;
uniform vec3 u_peakC;

void main() {
    vec2 p = v_uv * u_size;
    float len = u_vertical > 0.5 ? u_size.y : u_size.x;
    float x = u_vertical > 0.5 ? u_size.y - p.y : p.x;
    float slot = (len + u_gap) / u_segs;
    float i = floor(x / slot);
    float fx = x - i * slot;
    float a = clamp(fx + 0.5, 0.0, 1.0) * clamp(slot - u_gap - fx + 0.5, 0.0, 1.0);
    if (i < 0.0 || i >= u_segs || a <= 0.0) { gl_FragColor = vec4(0.0); return; }
    float f = (i + 0.5) / u_segs;
    vec3 c = f < u_at.x ? u_c1 : (f < u_at.y ? u_c2 : u_c3);
    float lit = (i + 0.5) / u_segs <= u_value + 0.5 / u_segs ? 1.0 : 0.0;
    if (u_value <= 0.0) lit = 0.0;
    if (u_peak >= 0.0 && i == floor(min(u_peak, 0.9999) * u_segs) && lit < 0.5) { gl_FragColor = vec4(u_peakC, a); return; }
    if (lit > 0.5) gl_FragColor = vec4(c, a);
    else gl_FragColor = vec4(u_track.rgb, u_track.a * a);
}
`;

const GMETER = `// A G-meter for a cluster-render "effect" layer (GLSL ES 1.00): a bezel with ticks every 30 degrees, rings every
// u_geo.w g out to u_geo.z (each 0.5 g a little brighter), a crosshair, the grip envelope (the furthest g reached in
// each of 48 directions, as an outline round a faint fill), a fading trail of the last moments, and the dot,
// white (u_c1), then amber from 0.5 g, then red (u_c3) from 0.8 g (pinned to the bezel past u_geo.z). Positions in g
// as drawn: + x right, + y down (hud.js maps the car's signs).
// 14 uniform vectors (HUD rule: 20 at most; it was 32 before Nov 13 2026): scalars packed into vec4s, the amber and
// its two thresholds are constants here, and the envelope is an R8 asset instead of 12 vec4s:
//   u_geo       layer w, h px, range u_max g, ring step g
//   u_dot       the dot's g (x, y), trail points in use (0..16), envelope on (0 / 1)
//   u_trail[i]  two trail points (x, y, x, y), newest first (sent with type vec4)
//   u_env       64 x 1 R8 asset: texel k (0..47) = sector k's radius / u_max, sector k centred on k * 7.5 degrees
//               counter-clockwise from + x; read at texel centres, so nearest or bilinear sampling reads the same
// The loops have constant bounds and the arrays are indexed by the loop counter only, as GLSL ES 1.00 requires.
// The dial fills the smaller side of the layer. v_uv (0,0) is the top-left.
precision mediump float;
varying vec2 v_uv;
uniform vec4 u_geo;
uniform vec4 u_dot;
uniform vec4 u_line;
uniform vec3 u_c1;
uniform vec3 u_c3;
uniform vec3 u_envC;
uniform vec4 u_trail[8];
uniform sampler2D u_env;

const float TAU = 6.2831853;
const vec3 AMBER = vec3(1.0, 0.6901961, 0.1568627);      // [255, 176, 40]: the dot between 0.5 and 0.8 g
const vec2 AT = vec2(0.5, 0.8);                           // amber from, red from (g)

float envAt(float k) {
    return texture2D(u_env, vec2((k + 0.5) / 64.0, 0.5)).r * u_geo.z;
}
vec2 trailAt(float j) {
    float slot = floor(j / 2.0);
    vec4 v = u_trail[0];
    for (int i = 1; i < 8; i++) if (float(i) == slot) v = u_trail[i];
    return j - slot * 2.0 < 0.5 ? v.xy : v.zw;
}
vec3 heat(float g) {
    vec3 c = mix(u_c1, AMBER, smoothstep(AT.x - 0.1, AT.x, g));
    return mix(c, u_c3, smoothstep(AT.y - 0.08, AT.y, g));
}
vec4 over(vec4 top, vec4 under) {
    float a = top.a + under.a * (1.0 - top.a);
    if (a <= 0.0) return vec4(0.0);
    return vec4((top.rgb * top.a + under.rgb * under.a * (1.0 - top.a)) / a, a);
}

void main() {
    vec2 size = u_geo.xy;
    float u_max = u_geo.z, u_step = u_geo.w;
    vec2 p = vec2(v_uv.x - 0.5, 0.5 - v_uv.y) * size;     // px from the centre, +y up
    float R = min(size.x, size.y) * 0.5 - 2.0;
    float d = length(p);
    if (d > R + 1.5) { gl_FragColor = vec4(0.0); return; }
    float k = (R - 5.0) / u_max;                           // px per g (the scale ends inside the bezel)
    vec4 col = vec4(0.0);
    // the bezel and its ticks (longer at 12, 3, 6 and 9 o'clock)
    float bez = clamp(1.8 - abs(d - (R - 1.0)), 0.0, 1.0);
    float ang = atan(p.y, p.x);
    float t30 = abs(fract(ang / (TAU / 12.0) + 0.5) - 0.5) * (TAU / 12.0) * d;   // px from the nearest tick line
    float t90 = abs(fract(ang / (TAU / 4.0) + 0.5) - 0.5) * (TAU / 4.0) * d;
    float tick = d > R - 9.0 ? clamp(1.3 - t30, 0.0, 1.0) * 0.8 : 0.0;
    if (d > R - 15.0) tick = max(tick, clamp(1.6 - t90, 0.0, 1.0));
    col = vec4(u_line.rgb, u_line.a * max(bez, tick));
    // rings every u_step g; the 0.5 g ones brighter
    for (int i = 1; i <= 10; i++) {
        float g = float(i) * u_step;
        if (g > u_max - 0.01) break;
        float half_ = abs(fract(g / 0.5 + 0.5) - 0.5) < 0.01 ? 1.0 : 0.0;
        float c = clamp(1.0 - abs(d - g * k), 0.0, 1.0) * (half_ > 0.5 ? 0.7 : 0.38);
        col = max(col, vec4(u_line.rgb, u_line.a * c));
    }
    // the crosshair, with a gap round the centre
    float cx = clamp(1.2 - abs(p.x), 0.0, 1.0), cy = clamp(1.2 - abs(p.y), 0.0, 1.0);
    if (d > 6.0) col = max(col, vec4(u_line.rgb, u_line.a * 0.4 * max(cx, cy)));
    // the grip envelope: radius between the two nearest sectors
    if (u_dot.w > 0.5) {
        float f = fract(ang / TAU + 1.0) * 48.0;
        float k0 = floor(f), k1 = k0 + 1.0;
        if (k1 > 47.5) k1 = 0.0;
        float r0 = envAt(k0), r1 = envAt(k1);          // stored capped at u_max
        if (r0 > 0.04 || r1 > 0.04) {
            // a direction not reached yet is 0 g, so the outline runs in towards the centre there (a radar
            // chart); the distance is divided by the slope so the steep parts keep their width
            float re = mix(r0, r1, f - k0) * k;
            float slope = (r1 - r0) * k * 48.0 / TAU / max(d, 1.0);
            float dist = abs(d - re) / sqrt(1.0 + slope * slope);
            float edge = clamp(1.4 - dist, 0.0, 1.0) * 0.9;
            float fill = clamp(re - d + 0.5, 0.0, 1.0) * 0.10;
            col = over(vec4(u_envC, max(edge, fill)), col);
        }
    }
    // the trail: fading, thinning segments from the dot back
    float tA = 0.0;
    for (int j = 0; j < 15; j++) {
        float fj = float(j);
        if (fj + 1.0 >= u_dot.z) break;
        vec2 a = clamp(trailAt(fj), vec2(-u_max), vec2(u_max)) * vec2(k, -k);
        vec2 b = clamp(trailAt(fj + 1.0), vec2(-u_max), vec2(u_max)) * vec2(k, -k);
        vec2 ab = b - a;
        float h = clamp(dot(p - a, ab) / max(dot(ab, ab), 0.001), 0.0, 1.0);
        float dd = length(p - a - ab * h);
        float age = (fj + h) / 15.0;
        float wdt = mix(3.2, 0.8, age);
        tA = max(tA, clamp(wdt - dd, 0.0, 1.0) * mix(0.85, 0.08, age));
    }
    vec2 g = u_dot.xy;
    float gm = length(g);
    if (tA > 0.0) col = over(vec4(heat(gm), tA), col);
    // the dot with a soft glow, pinned to the bezel past u_max
    if (gm > u_max) g = g * (u_max / gm);
    vec2 dp = g * vec2(k, -k);
    float dd = length(p - dp);
    vec3 dc = heat(gm);
    float glow = clamp(1.0 - (dd - 7.0) / 13.0, 0.0, 1.0) * 0.4;
    float dt = clamp(8.0 - dd, 0.0, 1.0);
    col = over(vec4(dc, glow), col);
    col = over(vec4(mix(dc, vec3(1.0), clamp(3.5 - dd, 0.0, 1.0) * 0.6), dt), col);
    gl_FragColor = col;
}
`;

const REVARC = `// A segmented rev arc for a cluster-render "effect" layer (GLSL ES 1.00), the Rally theme's: a band from u_r - u_w
// to u_r round u_center (layer px, y down), from u_start sweeping u_sweep (radians, clockwise from 12 o'clock), in
// u_segs segments, the first u_value of it lit: u_low below u_midAt, u_mid up to u_highAt, u_high past it;
// unlit u_track. u_flash 1: everything lit flashes white (at the redline). v_uv (0,0) is the top-left.
// u_wing > 0: driver camera wings: the middle 2 x u_wing radians stay empty and u_segs segments sit on each side,
// mirrored, filling from the two ends in towards the middle.
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec2 u_center;
uniform float u_r;
uniform float u_w;
uniform float u_start;
uniform float u_sweep;
uniform float u_segs;
uniform float u_value;
uniform vec3 u_low;
uniform vec3 u_mid;
uniform vec3 u_high;
uniform float u_midAt;
uniform float u_highAt;
uniform vec4 u_track;
uniform float u_flash;
uniform float u_wing;

const float PI = 3.14159265359;

void main() {
    vec2 d = v_uv * u_size - u_center;
    float rr = length(d);
    float inner = u_r - u_w;
    float edge = clamp(rr - inner + 0.5, 0.0, 1.0) * clamp(u_r - rr + 0.5, 0.0, 1.0);
    if (edge <= 0.0) { gl_FragColor = vec4(0.0); return; }
    float a = atan(d.x, -d.y);                      // clockwise from 12 o'clock
    float rel = mod(a - u_start + 4.0 * PI, 2.0 * PI);
    if (rel > u_sweep) { gl_FragColor = vec4(0.0); return; }
    float slot = u_sweep / u_segs;
    if (u_wing > 0.0) {
        float mid = u_sweep * 0.5;
        if (abs(rel - mid) < u_wing) { gl_FragColor = vec4(0.0); return; }
        if (rel > mid) rel = u_sweep - rel;         // the right wing, mirrored
        slot = (mid - u_wing) / u_segs;
    }
    float i = floor(rel / slot);
    float gap = 5.0 / rr;                           // a 5 px gap between segments at this radius
    float fx = rel - i * slot;
    float a1 = clamp((fx) * rr + 0.5, 0.0, 1.0) * clamp((slot - gap - fx) * rr + 0.5, 0.0, 1.0);
    float fc = (i + 0.5) / u_segs;
    vec3 c = fc < u_midAt ? u_low : (fc < u_highAt ? u_mid : u_high);
    bool lit = u_value > 0.0 && fc <= u_value + 0.5 / u_segs;
    if (lit && u_flash > 0.5) c = vec3(1.0);
    if (lit) gl_FragColor = vec4(c, edge * a1);
    else gl_FragColor = vec4(u_track.rgb, u_track.a * edge * a1);
}
`;

const TILES = `// The Dyno theme's tiles in one cluster-render "effect" layer (GLSL ES 1.00): the background u_bg and up to 14
// rounded readout tiles, each filled u_fill (u_warn while its readout is over its warning limit), framed u_line,
// with a thin u_accent strip along the top and an optional bar along the bottom: track u_track, lit from the left
// to the tile's value, coloured by where along the bar it is (u_c1 below u_at.x, u_c2 to u_at.y, u_c3 past it) or
// all u_c1 for a plain bar. Array uniforms (sent with type vec4):
//   u_tile[i]   x, y, w, h in layer px
//   u_tileV[i]  bar value 0..1 (< 0: no bar), warning (0 / 1), zoned bar (0 / 1), unused
//   u_n         tiles in use. u_geo: corner radius, border px, accent strip px, bar height px.
// Colours rgba (fills) or rgb, straight alpha. The loop bound is constant and the arrays are indexed by the loop
// counter only, as GLSL ES 1.00 requires. v_uv (0,0) is the top-left.
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_bg;
uniform float u_n;
uniform vec4 u_tile[14];
uniform vec4 u_tileV[14];
uniform vec4 u_geo;
uniform vec4 u_fill;
uniform vec4 u_warn;
uniform vec4 u_line;
uniform vec4 u_track;
uniform vec3 u_accent;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;
uniform vec2 u_at;

float sdBox(vec2 p, vec4 r, float rad) {
    vec2 hs = r.zw * 0.5;
    vec2 q = abs(p - (r.xy + hs)) - (hs - vec2(rad));
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
}
vec4 over(vec4 top, vec4 under) {
    float a = top.a + under.a * (1.0 - top.a);
    if (a <= 0.0) return vec4(0.0);
    return vec4((top.rgb * top.a + under.rgb * under.a * (1.0 - top.a)) / a, a);
}

void main() {
    vec2 p = v_uv * u_size;
    vec4 c = u_bg;
    for (int i = 0; i < 14; i++) {
        if (float(i) >= u_n) break;
        vec4 b = u_tile[i];
        if (p.x < b.x - 1.0 || p.x > b.x + b.z + 1.0 || p.y < b.y - 1.0 || p.y > b.y + b.w + 1.0) continue;
        vec4 v = u_tileV[i];
        float d = sdBox(p, b, u_geo.x);
        float outer = clamp(0.5 - d, 0.0, 1.0);
        if (outer <= 0.0) continue;
        vec4 col = v.y > 0.5 ? u_warn : u_fill;
        // the accent strip along the top, inside the frame
        if (p.y < b.y + u_geo.z + u_geo.y) col = vec4(v.y > 0.5 ? vec3(1.0) : u_accent, 1.0);
        // the bar: inset 16 px a side, its bottom 12 px over the tile's
        if (v.x >= 0.0) {
            float bx0 = b.x + 16.0, bw = b.z - 32.0, by1 = b.y + b.w - 12.0, by0 = by1 - u_geo.w;
            if (p.x >= bx0 && p.x <= bx0 + bw && p.y >= by0 && p.y <= by1) {
                float f = (p.x - bx0) / bw;
                vec3 lit = v.z > 0.5 ? (f < u_at.x ? u_c1 : (f < u_at.y ? u_c2 : u_c3)) : u_c1;
                if (v.y > 0.5) lit = vec3(1.0);
                col = f <= v.x ? vec4(lit, 1.0) : over(u_track, col);
            }
        }
        float edge = clamp(d + u_geo.y + 0.5, 0.0, 1.0);
        col = mix(col, v.y > 0.5 ? vec4(1.0, 1.0, 1.0, 0.85) : u_line, edge);
        c = over(vec4(col.rgb, col.a * outer), c);
    }
    gl_FragColor = c;
}
`;

const RIBBON = `// The Ribbon theme's rev line (GLSL ES 1.00): one smooth curve under the hood line that fills with the revs, glowing.
// In panel px (y down; u_org is the layer's top-left on the panel): y(x) = a u^2 + b u + c + dip (1 - u^2), u = (x - cx) / half,
// u_curve (a, b, c, dip), u_span (x0, x1, cx, half). dip > 0 (the driver camera setting) lowers the middle under the camera
// and keeps the ends. Lit from x0 up to u_value of the span, coloured by the five-stop gradient u_c0..u_c4 (u_at: where
// stops 1..4 sit, 0..1), with a soft glow; unlit u_track. Under it u_n + 1 dots at every thousand rpm (the last two in
// u_red). u_bulbs 1: a string of Christmas bulbs on a wire (u_wire) instead, every 40 px, cycling u_c0..u_c3, the ones
// past u_at.z in u_red, lit up to u_value. u_flash 1: everything lit in u_red (at the redline).
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec2 u_org;
uniform vec4 u_curve;
uniform vec4 u_span;
uniform float u_value;
uniform float u_flash;
uniform vec3 u_c0;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;
uniform vec3 u_c4;
uniform vec4 u_at;
uniform vec4 u_track;
uniform vec3 u_dot;
uniform vec3 u_red;
uniform vec3 u_wire;
uniform float u_n;
uniform float u_bulbs;

float cy(float x) {
    float u = (x - u_span.z) / u_span.w;
    return u_curve.x * u * u + u_curve.y * u + u_curve.z + u_curve.w * (1.0 - u * u);
}
// distance from p to the curve between x0 and x1 (round ends)
float dist(vec2 p, float x0, float x1) {
    float x = clamp(p.x, x0, x1);
    if (x != p.x) return length(p - vec2(x, cy(x)));
    float u = (x - u_span.z) / u_span.w;
    float s = (2.0 * (u_curve.x - u_curve.w) * u + u_curve.y) / u_span.w;
    return abs(p.y - cy(x)) / sqrt(1.0 + s * s);
}
vec3 grad(float t) {
    if (t < u_at.x) return mix(u_c0, u_c1, t / u_at.x);
    if (t < u_at.y) return mix(u_c1, u_c2, (t - u_at.x) / (u_at.y - u_at.x));
    if (t < u_at.z) return mix(u_c2, u_c3, (t - u_at.y) / (u_at.z - u_at.y));
    return mix(u_c3, u_c4, clamp((t - u_at.z) / (u_at.w - u_at.z), 0.0, 1.0));
}
vec4 over(vec4 dst, vec3 c, float a) { return vec4(mix(dst.rgb, c, a), a + dst.a * (1.0 - a)); }

void main() {
    vec2 p = v_uv * u_size + u_org;
    float x0 = u_span.x, x1 = u_span.y, len = x1 - x0;
    float xe = x0 + u_value * len;
    vec4 o = vec4(0.0);
    // thousand dots under the line
    float k = floor((p.x - x0) / len * u_n + 0.5);
    if (k >= 0.0 && k <= u_n) {
        float xk = x0 + k / u_n * len;
        float dd = length(p - vec2(xk, cy(xk) + 28.0));
        o = over(o, k >= u_n - 1.0 ? u_red : u_dot, clamp(3.5 - dd, 0.0, 1.0));
    }
    if (u_bulbs > 0.5) {
        o = over(o, u_wire, clamp(2.5 - dist(p, x0, x1), 0.0, 1.0));
        float j = floor((p.x - x0) / 40.0 + 0.5), bx = x0 + j * 40.0;
        if (j >= 0.0 && bx <= x1) {
            float f = (bx - x0) / len, by = cy(bx);
            bool on = u_value > 0.0 && f <= u_value;
            vec3 c = j - 4.0 * floor(j / 4.0) < 0.5 ? u_c0 : (j - 4.0 * floor(j / 4.0) < 1.5 ? u_c1 : (j - 4.0 * floor(j / 4.0) < 2.5 ? u_c2 : u_c3));
            if (f > u_at.z || u_flash > 0.5) c = u_red;
            vec2 q = p - vec2(bx, by + 12.0);
            if (on) o = over(o, c, 0.5 * exp(-dot(q, q) / 98.0));
            if (abs(q.x) < 4.0 && p.y >= by && p.y <= by + 5.0) o = over(o, vec3(0.29, 0.35, 0.31), 1.0);
            float e = length(q / vec2(6.0, 9.0));
            o = over(o, on ? c : u_track.rgb, clamp((1.0 - e) * 6.0, 0.0, 1.0));
        }
        gl_FragColor = o;
        return;
    }
    // the track, then the glow and the lit core up to xe
    o = over(o, u_track.rgb, u_track.a * clamp(7.5 - dist(p, x0, x1), 0.0, 1.0));
    if (u_value > 0.0) {
        float dl = dist(p, x0, xe);
        vec3 c = u_flash > 0.5 ? u_red : grad(clamp((p.x - x0) / len, 0.0, u_value));
        o = over(o, c, 0.55 * exp(-dl * dl / 242.0));
        o = over(o, c, clamp(5.5 - dl, 0.0, 1.0));
    }
    gl_FragColor = o;
}
`;

const DECO = `// The Ribbon theme's backdrop (GLSL ES 1.00), one whole-panel layer: u_bg everywhere (it covers BMW's gauges), the
// gear's rounded frame u_pill (x, y, w, h; 2 px in u_pc), and a holiday's art by u_mode, all static, no loops:
//   1 snow (white flakes), 2 unused (was Halloween), 3 Fourth of July (three
//   fireworks: u_a, u_b, u_c), 4 New Year (bubbles in u_a, confetti u_a / u_b / u_c), 5 Thanksgiving (leaves u_a,
//   u_b, u_c). Flakes, bubbles, confetti and leaves sit in a grid of cells (one each at most, placed by a hash); one
//   whose centre is within its size of the u_k0..u_k3 rects (x0, y0, x1, y1: the readouts and BMW's gear box) or of
//   BMW's bottom strip (y 660) is left out whole. Leaves also stay below the rev line (y 215).
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform float u_mode;
uniform vec4 u_bg;
uniform vec3 u_a;
uniform vec3 u_b;
uniform vec3 u_c;
uniform vec4 u_pill;
uniform vec3 u_pc;
uniform vec4 u_k0;
uniform vec4 u_k1;
uniform vec4 u_k2;
uniform vec4 u_k3;

float h1(vec2 c) { return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
bool inR(vec2 p, vec4 r, float m) { return p.x > r.x - m && p.x < r.z + m && p.y > r.y - m && p.y < r.w + m; }
bool keep(vec2 c, float m) { return inR(c, u_k0, m) || inR(c, u_k1, m) || inR(c, u_k2, m) || inR(c, u_k3, m) || c.y > 660.0 - m; }
// one firework burst at c, radius r: 28 rays from 0.25 r out to 0.8..1.05 r, a dot at each tip, a faint glow
float burst(vec2 p, vec2 c, float r) {
    vec2 d = p - c;
    float rr = length(d), st = 6.2831853 / 28.0;
    float i = floor(atan(d.y, d.x) / st + 0.5);
    float tip = r * (0.8 + 0.25 * h1(vec2(i, r)));
    float a = 0.0;
    if (rr > 0.25 * r && rr < tip) a = 0.45 * clamp(1.6 - abs(atan(d.y, d.x) - i * st) * rr, 0.0, 1.0);
    vec2 t = c + tip * vec2(cos(i * st), sin(i * st)) + vec2(0.0, 4.0);
    a = max(a, 0.6 * clamp(2.9 - length(p - t), 0.0, 1.0));
    return max(a, 0.08 * exp(-rr * rr / (0.18 * r * r)));
}

void main() {
    vec2 p = v_uv * u_size;
    vec3 col = u_bg.rgb;
    if (u_mode > 0.5 && u_mode < 1.5) {                              // snow
        vec2 cell = floor(p / 48.0), f = p - cell * 48.0;
        float h = h1(cell), r = 1.0 + 2.2 * h1(cell + 7.0);
        vec2 c = 6.0 + 36.0 * vec2(h1(cell + 3.0), h1(cell + 5.0));
        if (h < 0.45 && !keep(cell * 48.0 + c, r)) col = mix(col, vec3(1.0), (0.25 + 0.5 * h1(cell + 9.0)) * clamp(r + 0.5 - length(f - c), 0.0, 1.0));
    } else if (u_mode > 2.5 && u_mode < 3.5) {                       // Fourth of July
        col = mix(col, u_a, burst(p, vec2(250.0, 470.0), 110.0));
        col = mix(col, u_b, burst(p, vec2(1760.0, 500.0), 100.0));
        col = mix(col, u_c, burst(p, vec2(1500.0, 560.0), 60.0));
    } else if (u_mode > 3.5 && u_mode < 4.5) {                       // New Year: bubbles and confetti
        vec2 cell = floor(p / 64.0), f = p - cell * 64.0;
        float r = 2.0 + 6.0 * h1(cell + 2.0);
        vec2 c = 10.0 + 44.0 * vec2(h1(cell + 3.0), h1(cell + 4.0));
        if (h1(cell) < 0.45 && !keep(cell * 64.0 + c, r + 2.0)) col = mix(col, u_a, (0.2 + 0.35 * h1(cell + 6.0)) * clamp(1.2 - abs(length(f - c) - r), 0.0, 1.0));
        vec2 cl = floor((p + 31.0) / 70.0), cc = cl * 70.0 - 31.0 + 10.0 + 50.0 * vec2(h1(cl + 8.0), h1(cl + 1.0)), g = p - cc;
        float an = 3.14159 * h1(cl + 5.0), ca = cos(an), sa = sin(an);
        vec2 q = vec2(ca * g.x + sa * g.y, -sa * g.x + ca * g.y);
        float pick = h1(cl + 11.0);
        if (h1(cl + 12.0) < 0.5 && !keep(cc, 6.0) && abs(q.x) < 2.0 && abs(q.y) < 5.0)
            col = mix(col, pick < 0.34 ? u_a : (pick < 0.67 ? u_b : u_c), 0.35 + 0.3 * h1(cl + 13.0));
    } else if (u_mode > 4.5 && u_mode < 5.5) {                       // Thanksgiving: maple leaves (five pointed lobes)
        vec2 lc = floor(p / 120.0) * 120.0 + 60.0 + 30.0 * vec2(h1(floor(p / 120.0) + 1.0) - 0.5, h1(floor(p / 120.0) + 2.0) - 0.5);
        vec2 cell = floor(p / 120.0), f = p - lc;
        float sz = 18.0 + 16.0 * h1(cell + 3.0), th = atan(f.y, f.x) + 6.2831853 * h1(cell + 4.0);
        float edge = sz * (0.55 + 0.45 * pow(abs(cos(2.5 * th)), 1.6)) * (1.0 - 0.18 * pow(abs(sin(7.5 * th)), 8.0));
        float pick = h1(cell + 5.0);
        if (h1(cell) < 0.5 && lc.y > 215.0 && !keep(lc, sz)) col = mix(col, pick < 0.34 ? u_a : (pick < 0.67 ? u_b : u_c), 0.5 * clamp(edge - length(f), 0.0, 1.0));
    }
    // the gear's frame
    vec2 hs = u_pill.zw * 0.5, q = abs(p - u_pill.xy - hs) - (hs - hs.y);
    float dp = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - hs.y;
    if (u_pill.z > 0.0) col = mix(col, u_pc, clamp(1.5 - abs(dp + 1.0), 0.0, 1.0));
    gl_FragColor = vec4(col, u_bg.a);
}
`;

const MVIEW = `// The M view theme in one cluster-render "effect" layer (GLSL ES 1.00), after the Live Cockpit's M view: black
// everywhere (opaque), the speed scale on the left and the rev scale on the right (its mirror): a white outer line with
// rounded corners (u_path, the left one, from its bottom end to its top end), marks inside it, the band inside the line
// lit from 0 up to the value with red dots by the needle, a red needle across the line, red / yellow marks outside the
// rev line from the redline; a fuel dial in the lower left corner and an oil temperature dial in the lower right one (its
// mirror); a line under the speed and under the gear, and the bottom lines towards the middle. The middle is cut
// see-through for the Waze map while u_hole is set ("mapLive": only u_hole changes, no rebuild). v_uv (0,0) is the
// top-left. Ported from Asksket's f90 branch of this repo (MIT, issue #15).
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec2 u_path[16];   // the left scale's line, layer px: the points where its straight pieces and arcs meet
uniform vec4 u_arc[16];    // piece i (point i to i + 1): arc centre x, y, radius, sweep (radians); radius 0 = straight
uniform float u_cum[16];   // arc length at each point
uniform float u_n;         // points used
uniform vec4 u_scale;      // arc length at 0 and at the top mark, -, the line's whole length
uniform vec4 u_ticks;      // speed: numbered marks, steps per number; rpm: the same
uniform float u_speed;     // 0..1
uniform float u_rpm;       // 0..1
uniform float u_redFrom;   // 0..1 of the rev scale
uniform float u_orange;    // 0..1, orange marks from here to the redline
uniform vec4 u_dial;       // fuel dial: centre x, y, radius (the oil dial is its mirror)
uniform vec2 u_dialAng;    // its angle (degrees, 0 = right, 90 = down) at full and at empty
uniform float u_fuel;      // 0..1
uniform float u_oil;       // 0..1 (50..150 C)
uniform vec4 u_line;       // the line under the speed: from x, to x, y; the bottom line runs on to x
uniform vec4 u_hole;       // the map window x, y, w, h (w 0 = none)
uniform float u_holeR;
uniform vec4 u_panel;      // the dark panel's inner edge: its top point x, y and its point at the middle x, y
uniform vec4 u_panelB;     // its bottom point x, y; z: how far inside the line the panel starts (0 = no panel)
uniform float u_oval;      // > 0: the map window is an oval inside u_hole, feathered over this many px

const vec3 WHITE = vec3(0.92, 0.93, 0.95);
const vec3 GREY = vec3(0.55, 0.57, 0.6);
const vec3 PANEL = vec3(0.105, 0.11, 0.12);
const vec3 RED = vec3(0.95, 0.1, 0.12);
const vec3 ORANGE = vec3(1.0, 0.6, 0.1);
const vec3 BLUE = vec3(0.25, 0.55, 1.0);

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec3 put(vec3 c, vec3 col, float a) { return mix(c, col, clamp(a, 0.0, 1.0)); }

void main() {
    vec2 p = v_uv * u_size;
    bool right = p.x > u_size.x * 0.5;
    vec2 q = right ? vec2(u_size.x - p.x, p.y) : p;
    vec3 c = vec3(0.0);

    // the nearest point of the line: its arc length s and the signed distance sd (+ inside the scale); the corners
    // are true arcs, so the curve stays round
    float best = 1e6, s = 0.0, sd = 0.0;
    for (int i = 0; i < 15; i++) {
        if (float(i) >= u_n - 1.0) break;
        vec2 a = u_path[i], b = u_path[i + 1];
        vec4 ar = u_arc[i];
        vec2 n, t;
        float along;
        if (ar.z > 0.5) {
            vec2 ca = a - ar.xy, cq = q - ar.xy;
            float rel = atan(ca.x * cq.y - ca.y * cq.x, dot(ca, cq));
            float h = clamp(rel / ar.w, 0.0, 1.0);
            float ang = atan(ca.y, ca.x) + ar.w * h;
            vec2 u = vec2(cos(ang), sin(ang));
            n = ar.xy + u * ar.z;
            t = vec2(-u.y, u.x) * sign(ar.w);
            along = abs(ar.w) * ar.z * h;
        } else {
            vec2 ba = b - a;
            float L = max(length(ba), 0.001);
            float h = clamp(dot(q - a, ba) / (L * L), 0.0, 1.0);
            n = a + ba * h; t = ba / L; along = h * L;
        }
        vec2 d = q - n;
        float dist = length(d);
        if (dist < best) { best = dist; s = u_cum[i] + along; sd = t.x * d.y - t.y * d.x; }
    }
    float total = u_scale.w, s0 = u_scale.x, s1 = u_scale.y;
    float v = right ? u_rpm : u_speed;
    float sv = mix(s0, s1, v);
    float f = (s - s0) / (s1 - s0);

    // the dark panel inside the scale: from a little inside the line to the chevron edge facing the middle
    if (u_panelB.z > 0.0 && sd > 0.0) {
        vec2 t = u_panel.xy, m = u_panel.zw, b = u_panelB.xy;
        float ex, slope;
        if (q.y < m.y) { float h = (q.y - t.y) / (m.y - t.y); ex = mix(t.x, m.x, h); slope = (m.x - t.x) / (m.y - t.y); }
        else { float h = (q.y - m.y) / (b.y - m.y); ex = mix(m.x, b.x, h); slope = (b.x - m.x) / (b.y - m.y); }
        float inner = (ex - q.x) / sqrt(1.0 + slope * slope);
        float pm = clamp(inner + 0.5, 0.0, 1.0) * smoothstep(u_panelB.z, u_panelB.z + 3.0, sd) * step(t.y, q.y);
        // a touch lighter towards the line, like BMW's
        c = put(c, PANEL * (1.0 + 0.35 * exp(-(sd - u_panelB.z) / 90.0)), pm);
    }

    if (best < 140.0) {
        // from 0 up to the value the band inside the line is lit: grey, brightest by the line and towards the needle
        if (s >= s0 - 6.0 && s <= sv && sd > 0.0 && sd < 100.0) {
            float toward = 0.18 + 0.82 * exp(-(sv - s) / 320.0);
            float inward = pow(1.0 - sd / 100.0, 1.6);
            float lit = toward * inward * smoothstep(s0 - 6.0, s0 + 10.0, s);
            c = put(c, vec3(0.86, 0.87, 0.9), lit * 0.8);
            // red dots right behind the needle
            vec2 cell = mod(p, 6.0) - 3.0;
            float spot = cov(length(cell) - 1.4);
            float near = exp(-(sv - s) / 55.0) * (1.0 - smoothstep(40.0, 95.0, sd));
            c = put(c, RED, spot * near * 0.9);
        }
        // BMW's red glow by the needle, at any value (also at 0, parked): red dots fading along and inwards
        if (u_panelB.z > 0.0 && sd > 0.0 && sd < 120.0 && s > s0 - 90.0) {
            vec2 cell = mod(p, 6.0) - 3.0;
            float spot = cov(length(cell) - 1.5);
            float glow = exp(-abs(s - sv) / 60.0) * (1.0 - smoothstep(20.0, 120.0, sd)) * smoothstep(s0 - 90.0, s0 - 30.0, s);
            c = put(c, RED, spot * glow * 0.85);
            c = put(c, RED * 0.35, glow * 0.35);
        }
        // the line: white, fading out at both ends, with a faint second line inside it
        float ends = smoothstep(0.0, 40.0, s) * smoothstep(0.0, 30.0, total - s);
        c = put(c, WHITE, cov(abs(sd) - 1.6) * ends);
        c = put(c, GREY, cov(abs(sd - 7.0) - 0.8) * ends * 0.5);
        // the marks inside it: a long one at each number and a short one between two
        vec2 tk = right ? u_ticks.zw : u_ticks.xy;
        float stp = (s1 - s0) / (tk.x * tk.y);
        float t = (s - s0) / stp, k = floor(t + 0.5);
        float along = abs(t - k) * stp;
        bool major = mod(k, tk.y) < 0.5;
        float len = major ? 26.0 : 14.0;
        if (k >= 0.0 && k <= tk.x * tk.y && sd > 0.0) {
            float a = cov(along - (major ? 1.7 : 1.1)) * cov(sd - len) * smoothstep(2.0, 4.0, sd);
            c = put(c, major ? WHITE : GREY, a);
        }
        // the rev scale: red then orange dashes outside the line, from the redline on
        if (right && f >= u_orange && f <= 1.0 && sd < -5.0 && sd > -15.0) {
            float gap = cov(abs(mod(s - s0, 46.0) - 23.0) - 19.0);
            c = put(c, f >= u_redFrom ? RED : vec3(1.0, 0.82, 0.1), cov(abs(sd + 10.0) - 3.5) * gap);
        }
        // the needle: a red bar across the line, stopping short of the numbers (centred 56 px in)
        float nb = cov(abs(s - sv) - 3.0) * smoothstep(-14.0, -8.0, sd) * (1.0 - smoothstep(30.0, 36.0, sd));
        c = put(c, RED, nb);
    }

    // the corner dial: fuel (left) or oil temperature (right), its value as a red mark
    vec2 dp = q - u_dial.xy;
    float r = length(dp);
    float ang = degrees(atan(dp.y, dp.x));
    float a0 = u_dialAng.x, a1 = u_dialAng.y;
    float df = (ang - a1) / (a0 - a1);          // 0 empty / cold .. 1 full / hot
    float arcLen = radians(abs(a0 - a1)) * u_dial.z;
    if (df > -0.03 && df < 1.03 && abs(r - u_dial.z) < 40.0) {
        float inArc = smoothstep(-0.02, 0.0, df) * (1.0 - smoothstep(1.0, 1.02, df));
        vec3 rim = WHITE;
        if (!right && df < 0.12) rim = RED;
        if (right && df < 0.15) rim = BLUE;
        if (right && df > 0.85) rim = RED;
        c = put(c, rim, cov(abs(r - u_dial.z) - 1.5) * inArc);
        float dv = right ? u_oil : u_fuel;
        float mk = cov(abs(df - dv) * arcLen - 3.0) * cov(abs(r - u_dial.z + 12.0) - 12.0);
        c = put(c, RED, mk);
        for (int j = 0; j < 3; j++) {
            float tf = float(j) * 0.5;
            c = put(c, WHITE, cov(abs(df - tf) * arcLen - 1.2) * cov(abs(r - u_dial.z + 8.0) - 8.0) * 0.9);
        }
    }

    // the line under the speed (left) and under the gear (right), fading in from the outer end
    if (q.x >= u_line.x && q.x <= u_line.y) {
        float x0 = u_line.x + 56.0;
        if (q.x < x0 - 8.0) {
            // the double dash at the outer end
            c = put(c, WHITE, cov(abs(abs(q.y - u_line.z) - 4.0) - 1.6));
        } else if (q.x >= x0) {
            float fade = smoothstep(x0, x0 + 60.0, q.x) * (1.0 - smoothstep(u_line.y - 4.0, u_line.y, q.x));
            c = put(c, WHITE, cov(abs(q.y - u_line.z) - 1.2) * (0.35 + 0.65 * fade));
        }
    }
    // the bottom line, on from the scale's bottom end towards the middle
    vec2 b0 = u_path[0];
    if (q.x >= b0.x && q.x <= u_line.w) {
        float fade = 1.0 - smoothstep(u_line.w - 140.0, u_line.w, q.x);
        c = put(c, GREY, cov(abs(q.y - b0.y) - 1.0) * fade);
    }

    float alpha = 1.0;
    if (u_hole.z > 0.0 && u_oval > 0.0) {
        // an oval window, its edge feathered into the black like BMW's map
        vec2 hs = u_hole.zw * 0.5;
        vec2 e = (p - (u_hole.xy + hs)) / hs;
        float ed = (length(e) - 1.0) * min(hs.x, hs.y);     // about px outside the oval
        alpha = smoothstep(-u_oval, 0.0, ed);
    } else if (u_hole.z > 0.0) {
        vec2 hs = u_hole.zw * 0.5;
        vec2 hq = abs(p - (u_hole.xy + hs)) - (hs - vec2(u_holeR));
        float hd = length(max(hq, 0.0)) + min(max(hq.x, hq.y), 0.0) - u_holeR;
        alpha = clamp(hd + 0.5, 0.0, 1.0);
        // a thin grey frame round the window
        c = put(c, GREY, cov(abs(hd - 2.0) - 1.0) * 0.8);
        alpha = max(alpha, cov(abs(hd - 2.0) - 1.0) * 0.8);
    }
    gl_FragColor = vec4(c, alpha);
}
`;

const VDASH = `// The Vector theme in one cluster-render "effect" layer (GLSL ES 1.00): black, angled bracket lines (u_seg), a round
// segmented rev counter (u_tach), four ring gauges (u_ring), three bars in the middle while no map shows (u_bar), and the
// music panel on the right (u_panel: its backdrop; u_vinyl: a record that turns red while something plays; u_prog: the
// track's progress). The middle is cut see-through, an octagon (u_hole, u_holeC), while the Waze map shows ("mapLive").
// v_uv (0,0) is the top-left.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_seg[20];    // the bracket lines: from x, y, to x, y
uniform float u_segW[20];  // each one's width (whole px) + brightness (the fraction: 0 grey .. 0.99 white)
uniform float u_nseg;
uniform vec4 u_tach;       // the rev counter: centre x, y, inner and outer radius of its segments
uniform vec4 u_tachA;      // its start angle (deg, clockwise from 3 o'clock), sweep (deg), segments, revs 0..1
uniform float u_redFrom;   // 0..1 of the rev counter
uniform vec2 u_zone;       // fixed zones (Supercar): yellow from, red from, 0..1 of the rev counter (y 0 = red from u_redFrom)
uniform vec4 u_face;       // Supercar: x backdrop (0 black, 1 graphite, 2 carbon), y drop shadow px round the dial, z dial face on
uniform vec4 u_ring[4];    // the ring gauges: centre x, y, radius, value 0..1 (radius 0 = none)
uniform vec3 u_ringC[4];   // their colours
uniform vec4 u_bar[3];     // the middle bars: left x, y, width (0 = none), value 0..1
uniform vec4 u_panel;      // the music panel's backdrop x, y, w, h (w 0 = none)
uniform vec4 u_vinyl;      // the record: centre x, y, radius; w: 1 while something plays
uniform vec4 u_prog;       // the progress line: left x, y, width, value 0..1
uniform vec4 u_hole;       // the map window x, y, w, h (w 0 = none)
uniform float u_holeC;     // its corners cut this far

const vec3 WHITE = vec3(0.93, 0.94, 0.96);
const vec3 GREY = vec3(0.5, 0.53, 0.58);
const vec3 TRACK = vec3(0.15, 0.16, 0.19);
const vec3 RED = vec3(0.95, 0.12, 0.14);
const vec3 AMBER = vec3(1.0, 0.7, 0.05);

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec3 put(vec3 c, vec3 col, float a) { return mix(c, col, clamp(a, 0.0, 1.0)); }
float segd(vec2 p, vec2 a, vec2 b) {
    vec2 ba = b - a;
    float h = clamp(dot(p - a, ba) / max(dot(ba, ba), 0.001), 0.0, 1.0);
    return length(p - a - ba * h);
}
// signed distance (about px) to a box with its corners cut at 45 degrees
float octd(vec2 p, vec4 r, float ch) {
    vec2 hs = r.zw * 0.5;
    vec2 q = abs(p - (r.xy + hs));
    return max(max(q.x - hs.x, q.y - hs.y), (q.x + q.y - (hs.x + hs.y - ch)) * 0.70710678);
}

void main() {
    vec2 p = v_uv * u_size;
    vec3 c = vec3(0.0);
    // Supercar's backdrop: graphite (a soft top-down gradient with a glow behind the dial) or carbon weave, then a drop
    // shadow round the dial and its dark face, so the dial stands off the backdrop
    if (u_face.x > 0.5) {
        float gy = v_uv.y;
        c = mix(vec3(0.13, 0.14, 0.16), vec3(0.0), smoothstep(0.0, 1.0, gy));
        float glow = 1.0 - smoothstep(0.0, u_tach.w * 1.9, length(p - u_tach.xy));
        c += vec3(0.05, 0.055, 0.065) * glow;
        if (u_face.x > 1.5) {
            vec2 q = p / 7.0;
            vec2 cell = floor(q), fq = fract(q);
            float dir = mod(cell.x + cell.y, 2.0);
            float w = dir > 0.5 ? fq.x : fq.y;
            float shade = 0.75 + 0.5 * (0.5 - abs(w - 0.5)) + 0.1 * sin((dir > 0.5 ? fq.y : fq.x) * 3.14159);
            c *= mix(1.0, shade, 0.55);
        }
        c *= 1.0 - 0.35 * smoothstep(0.55, 1.1, abs(v_uv.x - 0.5) * 2.0);
    }
    if (u_face.y > 0.0) {
        float rs = length(p - u_tach.xy - vec2(0.0, u_face.y * 0.3));
        float sh = 1.0 - smoothstep(u_tach.w + 4.0, u_tach.w + u_face.y, rs);
        c *= 1.0 - 0.9 * sh;
    }
    if (u_face.z > 0.5) {
        float rf = length(p - u_tach.xy);
        vec3 face = mix(vec3(0.0), vec3(0.03, 0.032, 0.036), smoothstep(0.0, u_tach.w, rf));
        c = put(c, face, cov(rf - u_tach.w - 10.0));
        c = put(c, vec3(0.42, 0.44, 0.48), cov(abs(rf - u_tach.w - 10.0) - 1.2));
    }
    bool playing = u_vinyl.w > 0.5;

    // the music panel: a dark plate with cut corners and a thin edge
    if (u_panel.z > 0.0) {
        float d = octd(p, u_panel, 26.0);
        c = put(c, vec3(0.05, 0.053, 0.06), cov(d));
        c = put(c, vec3(0.2, 0.21, 0.24), cov(abs(d) - 0.8));
    }
    // the record: grooves, a sheen, the label red while something plays
    if (u_vinyl.z > 0.0) {
        vec2 d = p - u_vinyl.xy;
        float r = length(d), R = u_vinyl.z;
        if (r < R + 2.0) {
            vec3 vc = vec3(0.025);
            float groove = 0.5 + 0.5 * sin(r * 0.9);
            vc = mix(vc, vec3(0.1, 0.105, 0.12), groove * smoothstep(R * 0.38, R * 0.42, r) * 0.8);
            float sheen = pow(abs(cos(atan(d.y, d.x) - 0.8)), 12.0) * 0.16 * smoothstep(R * 0.4, R * 0.5, r);
            vc += vec3(sheen);
            vc = mix(vc, playing ? RED * 0.85 : GREY * 0.45, cov(r - R * 0.36));
            vc = mix(vc, vec3(0.0), cov(r - 5.0));
            c = put(c, vc, cov(r - R));
            c = put(c, GREY * 0.7, cov(abs(r - R) - 0.8));
        }
    }
    // the progress line, with a dot at the position
    if (playing && u_prog.z > 0.0) {
        float t = (p.x - u_prog.x) / u_prog.z;
        float on = step(0.0, t) * step(t, 1.0);
        float line = cov(abs(p.y - u_prog.y) - 2.0) * on;
        c = put(c, TRACK, line);
        c = put(c, WHITE, line * step(t, u_prog.w));
        c = put(c, WHITE, cov(length(p - vec2(u_prog.x + u_prog.z * u_prog.w, u_prog.y)) - 6.0));
    }

    // the rev counter: segments round the dial, lit up to the revs, red from the redline
    {
        vec2 d = p - u_tach.xy;
        float r = length(d);
        if (r < u_tach.w + 30.0 && r > u_tach.z - 24.0) {
            float rel = mod(degrees(atan(d.y, d.x)) - u_tachA.x + 720.0, 360.0);
            float f = rel / u_tachA.y;
            if (f <= 1.0) {
                float n = u_tachA.z, k = floor(f * n), within = fract(f * n);
                float edge = min(within, 1.0 - within) * radians(u_tachA.y) / n * r;     // px to the segment's side
                float m = cov(-min(r - u_tach.z, u_tach.w - r)) * clamp(edge - 1.5 + 0.5, 0.0, 1.0);
                float mid = (k + 0.5) / n;
                float redF = u_zone.y > 0.0 ? u_zone.y : u_redFrom;
                bool red = mid >= redF;
                bool amber = u_zone.y > 0.0 && !red && mid >= u_zone.x;
                vec3 off = red ? vec3(0.3, 0.05, 0.06) : amber ? vec3(0.3, 0.21, 0.02) : TRACK;
                vec3 lit = red ? RED : amber ? AMBER : mix(GREY, WHITE, mid);
                c = put(c, mid <= u_tachA.w ? lit : off, m);
                // a thin ring inside, and a mark outside at every 1000
                c = put(c, GREY * 0.8, cov(abs(r - (u_tach.z - 14.0)) - 0.7));
                float per = u_tachA.y / 8.0;
                float tk = abs(radians(mod(rel + per * 0.5, per) - per * 0.5)) * r;
                c = put(c, f >= (u_zone.y > 0.0 ? u_zone.y : u_redFrom) - 0.01 ? RED : (u_zone.y > 0.0 && f >= u_zone.x - 0.01) ? AMBER : WHITE, cov(tk - 1.5) * cov(abs(r - (u_tach.w + 9.0)) - 5.0));
            }
        }
    }

    // the ring gauges: a 300 degree track open at the bottom, filled to the value in the ring's colour
    for (int i = 0; i < 4; i++) {
        vec4 g = u_ring[i];
        if (g.z <= 0.0) continue;
        vec2 d = p - g.xy;
        float r = length(d);
        if (r > g.z + 8.0) continue;
        float f = mod(degrees(atan(d.y, d.x)) - 120.0 + 720.0, 360.0) / 300.0;
        float on = step(f, 1.0);
        float ring = cov(abs(r - g.z) - 4.0) * on;
        c = put(c, TRACK, ring);
        c = put(c, u_ringC[i], ring * step(f, g.w));
        c = put(c, GREY * 0.55, cov(abs(r - g.z + 11.0) - 0.6) * on);
    }

    // the middle bars, with a mark every 10 %
    for (int i = 0; i < 3; i++) {
        vec4 b = u_bar[i];
        if (b.z <= 0.0) continue;
        float t = (p.x - b.x) / b.z;
        float on = step(0.0, t) * step(t, 1.0);
        float bar = cov(abs(p.y - b.y) - 4.0) * on;
        c = put(c, TRACK, bar);
        c = put(c, mix(GREY, WHITE, t), bar * step(t, b.w));
        float mk = abs(fract(t * 10.0 + 0.5) - 0.5) * b.z / 10.0;
        c = put(c, GREY * 0.7, cov(mk - 0.6) * on * cov(abs(p.y - b.y - 13.0) - 3.0));
    }

    // the bracket lines
    for (int i = 0; i < 20; i++) {
        if (float(i) >= u_nseg) break;
        vec4 s = u_seg[i];
        float w = floor(u_segW[i]), br = fract(u_segW[i]);
        c = put(c, mix(GREY, WHITE, br), cov(segd(p, s.xy, s.zw) - w * 0.5));
    }

    float alpha = 1.0;
    if (u_hole.z > 0.0) alpha = clamp(octd(p, u_hole, u_holeC) + 0.5, 0.0, 1.0);
    gl_FragColor = vec4(c, alpha);
}
`;

const CDASH = `// The Apex theme in one cluster-render "effect" layer (GLSL ES 1.00), layout made by tools/gen_apex.py: a black backdrop with
// a faint carbon weave and red-glow side panels (u_panels), a round needle rev counter (u_tach, u_tachA) whose outer band
// lights white up to the revs over fixed amber-to-red zones (u_zone), a red needle, up to 6 line bars with a marker and a red
// end zone (u_bar, u_barZ), and up to 8 thin rule lines (u_line). v_uv (0,0) is the top-left.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_tach;       // centre x, y, outer radius, band width (px)
uniform vec4 u_tachA;      // start angle (deg, clockwise from 3 o'clock), sweep (deg), thousands on the scale, revs 0..1
uniform vec2 u_zone;       // amber from, red from (0..1 of the scale)
uniform vec4 u_panels;     // left panel's inner edge x, right panel's inner edge x, glow top y, glow bottom y
uniform vec4 u_bar[8];     // left x, y, width (0 = none), value 0..1
uniform float u_barZ[8];   // each bar's red zone from (0..1; 1 = none)
uniform float u_barH[8];   // each bar's half height (px)
uniform float u_barS[8];   // each bar's style: 0 a line with a marker, 1 a slanted striped gauge with a scale and a needle, 2 the
                           // same solid, 3 / 4 the striped / solid gauge without the scale (the small bottom ones)
uniform vec4 u_line[8];    // rule lines: from x, y, to x, y (all 0 = none)
uniform float u_bgStyle;   // the backdrop: 0 the side panels' red glow on a faint weave, 1 carbon twill lit from the dial out
uniform vec4 u_car;        // the tyre panel's car seen from above: centre x, y, half width, half length (0 = none)
uniform vec4 u_tyre;       // its tyres FL, FR, RL, RR: 0 no reading (grey), 1 fine (green), 2 low (red)
uniform vec4 u_mapHole;    // the Waze map's round window in the dial: centre x, y, radius (0 = none), how dark its foot gets 0..1
uniform vec2 u_mapEdge;    // x: how wide its edge fades into the dial, px inward from the radius (0: a hard edge);
                           // y: the top of Waze's picture (the panel's centred 1088x480: y 120), faded in below it (0: none)
uniform vec4 u_glow;       // a soft glow fading outward from the gear's ring (0.5 of the radius): r, g, b, strength (0 = none)
uniform float u_plain;     // 1: no backdrop (carbon, weave, side glow), plain black (the "Backgrounds" setting off)
uniform vec2 u_shift;      // the shift light: x the count towards the shift point 0..1, y 1 while it flashes on (hud.js _shiftNow)

const vec3 WHITE = vec3(0.95, 0.96, 0.97);
const vec3 TRACK = vec3(0.16, 0.16, 0.18);
const vec3 RED = vec3(0.93, 0.09, 0.1);
const vec3 AMBER = vec3(0.95, 0.78, 0.1);

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec3 put(vec3 c, vec3 col, float a) { return mix(c, col, clamp(a, 0.0, 1.0)); }
float rboxd(vec2 p, vec2 c, vec2 h, float rad) {   // signed distance to a rounded box (centre, half size, corner)
    vec2 q = abs(p - c) - h + rad;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
}
float segd(vec2 p, vec2 a, vec2 b) {
    vec2 ba = b - a;
    float h = clamp(dot(p - a, ba) / max(dot(ba, ba), 0.001), 0.0, 1.0);
    return length(p - a - ba * h);
}
vec3 zoneCol(float f) {   // amber up to the red line, red past it: two clean bands (Nov 28 2026, was a blend)
    return f < u_zone.y ? vec3(0.96, 0.6, 0.08) : RED;
}

void main() {
    vec2 p = v_uv * u_size;
    vec3 c;
    if (u_bgStyle > 0.5) {
        // carbon: a 2 x 2 twill (7 px strands, the over-strand two cells long, stepping one cell a row), lit brightest
        // round the dial and fading to black at the screen's sides, a little darker towards the bottom
        vec2 q = p / 7.0;
        vec2 cell = floor(q), fq = fract(q);
        bool across = mod(cell.x + cell.y, 4.0) < 2.0;
        float lit = across ? 0.62 + 0.38 * sin(3.14159 * fq.y) : 0.3 + 0.22 * sin(3.14159 * fq.x);
        lit *= smoothstep(0.0, 0.12, across ? fq.y : fq.x) * smoothstep(1.0, 0.88, across ? fq.y : fq.x) * 0.55 + 0.45;
        // lit along the dial's row, fading to black at the top and the bottom, a little at the sides (as Circuit's)
        float vert = 1.0 - smoothstep(40.0, u_size.y * 0.5 + 8.0, abs(p.y - u_tach.y));
        float side = 1.0 - 0.45 * smoothstep(u_size.x * 0.3, u_size.x * 0.5, abs(p.x - u_tach.x));
        c = vec3(0.086, 0.088, 0.094) * lit * pow(vert, 1.3) * side;
    } else {
        // near black with a faint carbon weave
        vec2 q = p / 6.0;
        vec2 cell = floor(q), fq = fract(q);
        float dir = mod(cell.x + cell.y, 2.0);
        float w = dir > 0.5 ? fq.x : fq.y;
        c = vec3(0.045, 0.046, 0.05) * (0.7 + 0.6 * (0.5 - abs(w - 0.5)));
    }
    // the side panels: a muted red glow strongest at the screen's outer edges, fading in towards the dial (to the
    // panel's inner edge), and out just above the bottom strip
    float sideL = 1.0 - smoothstep(0.0, u_panels.x, p.x);
    float sideR = smoothstep(u_panels.y, u_size.x, p.x);
    float glowS = max(sideL, sideR);
    float foot = 1.0 - smoothstep(u_panels.w - 80.0, u_panels.w, p.y);
    c += vec3(0.13, 0.014, 0.02) * glowS * glowS * foot * (1.0 - u_bgStyle);
    c *= 1.0 - u_plain;

    vec2 d = p - u_tach.xy;
    float r = length(d), R = u_tach.z, B = u_tach.w;
    // the dial: drop shadow, a black face, a thin bezel
    // the shift light's red halo round the dial while it flashes
    if (r > R) c += vec3(0.9, 0.06, 0.05) * 0.5 * u_shift.y * exp(-(r - R) / 22.0);
    if (u_mapHole.z <= 0.0)   // no drop shadow while the map shows
    c *= 1.0 - 0.85 * (1.0 - smoothstep(R + 6.0, R + (u_bgStyle > 0.5 ? 60.0 : 50.0), length(d - vec2(0.0, 14.0))));
    // the dial's own work only near it (0.29.3, after jsalicru's fork): its face, bezel, glow, sheen, band, marks and needle
    if (r < R + 26.0) {
    c = put(c, mix(vec3(0.0), vec3(0.035, 0.036, 0.04), smoothstep(R * 0.3, R, r)), cov(r - R - 8.0));
    {   // the thin bezel: all round, or while the map shows only along the band (0 to the top of the scale)
        // a rounded metal ring lit from above (its crown brightest at the top), dark just inside and outside it
        float bz = cov(abs(r - R - 6.0) - 5.0);
        if (u_mapHole.z > 0.0) bz *= step(mod(degrees(atan(d.y, d.x)) - u_tachA.x + 720.0, 360.0), u_tachA.y);
        float crown = sin(clamp((r - R - 1.0) / 10.0, 0.0, 1.0) * 3.14159), up = clamp(-d.y / R, 0.0, 1.0);
        c = put(c, vec3(0.92, 0.93, 0.96) * (0.14 + 0.4 * crown + 0.3 * up * crown), bz);
    }
    if (u_glow.w > 0.0 && r > R * 0.5 - 1.0) {
        float gl = 1.0 - smoothstep(R * 0.5, R * 0.86, r);
        c += u_glow.rgb * u_glow.w * gl * gl;
    }
    c = put(c, vec3(0.14, 0.14, 0.16), cov(abs(r - R * 0.5) - 0.8));
    // a faint glass sheen across the face, from the top left (not over the map)
    if (u_mapHole.z <= 0.0) c += vec3(0.07) * exp(-pow((d.x + d.y + 0.55 * R) / (0.25 * R), 2.0)) * step(r, R - u_tach.w);
    if (r > R * 0.55 && r < R + 4.0) {
        float rel = mod(degrees(atan(d.y, d.x)) - u_tachA.x + 720.0, 360.0);
        float f = rel / u_tachA.y;
        float on = step(f, 1.0);
        // the band: track, the zone always shown (dim), lit up to the revs
        float band = cov(-min(r - (R - B), R - r)) * on;
        vec3 z = zoneCol(f);
        bool inZone = f >= u_zone.x;
        vec3 off = inZone ? z * 0.35 : TRACK;
        // lit: white at 0 warming to a pale amber at the revs, lighter toward the rim
        float tw = clamp(f / max(u_tachA.w, 0.02), 0.0, 1.0);
        vec3 lit = inZone ? z : mix(vec3(0.82, 0.84, 0.88), vec3(1.0, 0.86, 0.66), tw * tw);
        vec3 bc = (f <= u_tachA.w ? lit : off) * (0.82 + 0.25 * clamp((r - R + B) / B, 0.0, 1.0));
        // the shift light: the band reddens over the count-in, then the whole band flashes bright red
        bc = mix(bc, vec3(0.75, 0.08, 0.07), u_shift.x * 0.45 * step(u_shift.y, 0.5));
        bc = mix(bc, vec3(1.0, 0.13, 0.1), u_shift.y);
        c = put(c, bc, band);
        // the zone's inner lip, the band's soft shadow on the face, the glow round the lit band's tip
        c = put(c, zoneCol(f), cov(abs(r - (R - B) - 1.0) - 0.9) * on * (inZone ? 0.8 : 0.0));
        c *= 1.0 - 0.5 * clamp(1.0 - (R - B - r) / 16.0, 0.0, 1.0) * step(r, R - B);
        float tipd = abs(radians(rel - u_tachA.y * u_tachA.w)) * r;
        c += vec3(1.0, 0.78, 0.55) * exp(-tipd / 11.0) * exp(-abs(r - R + B * 0.5) / 18.0) * 0.18 * step(0.02, u_tachA.w) * on;
        // marks: a long one every 1000, a short one every 500, red / amber in the zone
        float per = u_tachA.y / u_tachA.z;
        float m1 = abs(radians(mod(rel + per * 0.5, per) - per * 0.5)) * r;
        float m2 = abs(radians(mod(rel + per * 0.25, per * 0.5) - per * 0.25)) * r;
        vec3 mc = inZone ? zoneCol(f) : WHITE;
        c = put(c, mc, cov(m1 - 1.6) * cov(abs(r - (R - B - 20.0)) - 13.0) * on);
        c = put(c, mc * 0.8, cov(m2 - 1.0) * cov(abs(r - (R - B - 13.0)) - 6.0) * on);
    }
    // the needle: red, with a soft glow
    {
        float a = radians(u_tachA.x + u_tachA.y * u_tachA.w);
        vec2 dir2 = vec2(cos(a), sin(a));
        float nd = segd(p, u_tach.xy + dir2 * R * 0.56, u_tach.xy + dir2 * (R + 2.0));
        float along = clamp((dot(d, dir2) / R - 0.56) / 0.44, 0.0, 1.0);
        float wdt = mix(1.2, 4.2, along);                 // a blade, thin at its root, widest over the band
        c += RED * exp(-max(nd - wdt, 0.0) / 5.0) * 0.28 * (1.0 - cov(nd - wdt));
        c = put(c, mix(RED, vec3(1.0, 0.55, 0.5), 0.25), cov(nd - wdt));
        c = put(c, vec3(1.0, 0.8, 0.76), cov(nd - 0.6) * along * 0.7);          // a bright core
        // a short glowing tail along the band behind it
        float relN = mod(degrees(atan(d.y, d.x)) - u_tachA.x + 720.0, 360.0) - u_tachA.y * u_tachA.w;
        float tail = smoothstep(-14.0, 0.0, relN) * step(relN, 0.0) * cov(-min(r - (R - B), R - r) - 4.0);
        c += vec3(1.0, 0.3, 0.22) * tail * 0.12;
    }
    }
    // the line bars: track, red end zone, white fill to the value, a marker. One pass for the bar whose
    // region this pixel is in (the eight bars sit in disjoint regions -- left/right x top/bottom/mini, the
    // gauge pair sharing the left line bars' regions and toggled against them): drawing all eight per pixel
    // put this layer's loop load at 10727, over the 8201 SportNav holds at and in Giallo's black-cluster
    // range (Dec 28 2026).
    for (int i = 0; i < 1; i++) {
        int bi = p.y > 560.0 ? (p.x < 960.0 ? 2 : 3)
               : p.x < 960.0 ? (p.y < 400.0 ? (u_bar[6].z > 0.0 ? 6 : 0) : (u_bar[7].z > 0.0 ? 7 : 1))
               : (p.y < 400.0 ? 4 : 5);
        vec4 b = bi == 0 ? u_bar[0] : bi == 1 ? u_bar[1] : bi == 2 ? u_bar[2] : bi == 3 ? u_bar[3]
               : bi == 4 ? u_bar[4] : bi == 5 ? u_bar[5] : bi == 6 ? u_bar[6] : u_bar[7];
        float bS = bi == 0 ? u_barS[0] : bi == 1 ? u_barS[1] : bi == 2 ? u_barS[2] : bi == 3 ? u_barS[3]
                 : bi == 4 ? u_barS[4] : bi == 5 ? u_barS[5] : bi == 6 ? u_barS[6] : u_barS[7];
        float bH = bi == 0 ? u_barH[0] : bi == 1 ? u_barH[1] : bi == 2 ? u_barH[2] : bi == 3 ? u_barH[3]
                 : bi == 4 ? u_barH[4] : bi == 5 ? u_barH[5] : bi == 6 ? u_barH[6] : u_barH[7];
        float bZ = bi == 0 ? u_barZ[0] : bi == 1 ? u_barZ[1] : bi == 2 ? u_barZ[2] : bi == 3 ? u_barZ[3]
                 : bi == 4 ? u_barZ[4] : bi == 5 ? u_barZ[5] : bi == 6 ? u_barZ[6] : u_barZ[7];
        if (b.z <= 0.0) continue;
        if (bS > 0.5) {
            // hatched gauge: a parallelogram leaning right, slanted stripes (white to the value, grey past it, red in
            // the red zone), a scale line with ticks above it, a red needle along the slant at the value
            float hh = bH, k = 0.45, dy = p.y - b.y;
            float xs = p.x + dy * k;
            float t = (xs - b.x) / b.z;
            float rz = bZ;
            float inside = step(abs(dy), hh) * step(0.0, t) * step(t, 1.0);
            float st = bS;
            bool solid = abs(st - 2.0) < 0.5 || st > 3.5, scaled = st < 2.5;
            float stripe = solid ? 1.0 : smoothstep(0.42, 0.5, fract(xs / 9.0)) * (1.0 - smoothstep(0.92, 1.0, fract(xs / 9.0)));   // 2: solid
            vec3 on = t >= rz ? RED : WHITE;
            vec3 off = t >= rz ? RED * 0.55 : vec3(0.24, 0.24, 0.27);
            c = put(c, t <= b.w ? on : off, inside * stripe);
            float ly = b.y - hh - 14.0, x0 = b.x + hh * k;
            float ts = (p.x - x0) / b.z;
            float onScale = step(0.0, ts) * step(ts, 1.0);
            if (scaled) c = put(c, vec3(0.55, 0.56, 0.6), cov(abs(p.y - ly) - 0.7) * onScale);
            float tk = abs(fract(ts * 10.0 + 0.5) - 0.5) * b.z / 10.0;
            float major = step(abs(fract(ts * 2.0 + 0.5) - 0.5) * b.z / 2.0, 1.5);
            float tl = major > 0.5 ? 10.0 : 6.0;
            if (scaled) c = put(c, vec3(0.55, 0.56, 0.6), cov(tk - 0.8) * step(ly - tl, p.y) * step(p.y, ly) * step(-0.02, ts) * step(ts, 1.02));
            float nx = b.x + b.z * b.w - dy * k;
            float nOn = scaled ? step(-(hh + 30.0), dy) * step(dy, hh + 12.0) : step(-(hh + 7.0), dy) * step(dy, hh + 7.0);
            c = put(c, RED, cov(abs(p.x - nx) * 0.91 - 1.4) * nOn);
            continue;
        }
        float t = (p.x - b.x) / b.z;
        float in1 = step(0.0, t) * step(t, 1.0);
        float hh = bH;
        float bar = cov(abs(p.y - b.y) - hh) * in1;
        float rz = bZ;
        c = put(c, t >= rz ? RED * 0.8 : vec3(0.42, 0.42, 0.45), bar);
        c = put(c, WHITE, bar * step(t, b.w));
        c = put(c, WHITE, cov(abs(p.x - (b.x + b.z * b.w)) - 2.0) * cov(abs(p.y - b.y) - hh - 7.5));
    }
    // the tyre panel's tyres, coloured by pressure; the car itself is an image over them (car_top.js), so only
    // their outer part shows past its body
    if (u_car.z > 0.0) {
        vec2 cc = u_car.xy, hb = u_car.zw;
        for (int k = 0; k < 1; k++) {   // one pass: the tyre in this pixel's quadrant (they never overlap)
            float sx = p.x < cc.x ? -1.0 : 1.0, sy = p.y < cc.y ? -1.0 : 1.0;
            float st = sx < 0.0 ? (sy < 0.0 ? u_tyre.x : u_tyre.z) : (sy < 0.0 ? u_tyre.y : u_tyre.w);
            vec2 tc = cc + vec2(sx * (hb.x + 3.0), sy * hb.y * 0.6);
            float td = rboxd(p, tc, vec2(8.0, 22.0), 6.0);
            vec3 tcol = st > 1.5 ? vec3(0.86, 0.16, 0.16) : st > 0.5 ? vec3(0.22, 0.72, 0.36) : vec3(0.3, 0.3, 0.33);
            c += tcol * exp(-abs(td) / 5.0) * 0.45;              // a glowing outline, not a solid block
            c = put(c, min(tcol * 1.25, vec3(1.0)), cov(abs(td) - 1.2));
        }
    }
    // rule lines: one pass for the line in this pixel's region (six horizontal rules, left/right x
    // top/middle/bottom; a toggled-off line arrives as all zeros and draws nothing)
    for (int i = 0; i < 1; i++) {
        vec4 s = p.y < 300.0 ? (p.x < 960.0 ? u_line[0] : u_line[2])
               : p.y < 480.0 ? (p.x < 960.0 ? u_line[1] : u_line[5])
               : (p.x < 960.0 ? u_line[3] : u_line[4]);
        if (s.x == 0.0 && s.z == 0.0) continue;
        c = put(c, vec3(0.5, 0.5, 0.53), cov(segd(p, s.xy, s.zw) - 0.8));
    }
    // the map window: see-through inside the circle, fading to black over its lower part (the gear sits there)
    float alpha = 1.0;
    if (u_mapHole.z > 0.0) {
        vec2 mh = p - u_mapHole.xy;
        float inside = u_mapEdge.x > 0.5 ? 1.0 - smoothstep(u_mapHole.z - u_mapEdge.x, u_mapHole.z, length(mh)) : clamp(u_mapHole.z - length(mh) + 0.5, 0.0, 1.0);
        if (u_mapEdge.y > 0.0) inside *= smoothstep(u_mapEdge.y + 2.0, u_mapEdge.y + 50.0, p.y);   // nothing of the map above its picture
        float foot = smoothstep(u_mapHole.z * 0.3, u_mapHole.z * 0.78, mh.y) * u_mapHole.w;   // w: how dark the foot gets (0: none)
        alpha = 1.0 - inside * (1.0 - foot);
        c = mix(c, vec3(0.0), inside);
    }
    gl_FragColor = vec4(c, alpha);
}
`;

const LDASH = `// The Veloce theme in one cluster-render "effect" layer (GLSL ES 1.00), layout made by tools/gen_veloce.py: a hex-cell
// backdrop, a wide elliptical rev arc of bevelled blocks (u_arc, u_arcA) lit silver up to the revs and red from the redline
// (u_red), a grey band across the middle (u_band), and up to 4 small horizontal scales with a red end zone and a red needle
// (u_mini, u_miniZ). v_uv (0,0) is the top-left.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_arc;        // centre x, y, horizontal radius, vertical radius (outer edge of the blocks)
uniform vec4 u_arcA;       // start angle (deg, clockwise from 3 o'clock), sweep (deg), blocks, revs 0..1
uniform vec3 u_red;        // red from (0..1 of the scale), band thickness as a fraction of the radius, thousands
uniform vec4 u_band;       // the middle band: x, y, w, h (w 0 = none)
uniform vec4 u_mini[4];    // small scales: left x, y (the scale line), width (0 = none), value 0..1
uniform vec4 u_miniZ;      // each scale's red zone from (0..1; 1 = none)
uniform float u_plain;     // 1: no hex backdrop, plain black (the "Backgrounds" setting off)
uniform vec2 u_shift;      // the shift light: x the count towards the shift point 0..1, y 1 while it flashes on (hud.js _shiftNow)

const vec3 RED = vec3(0.95, 0.1, 0.1);

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec3 put(vec3 c, vec3 col, float a) { return mix(c, col, clamp(a, 0.0, 1.0)); }

// distance to the nearest hex cell edge (pointy-top hexagons, cell size s)
float hexEdge(vec2 p, float s) {
    vec2 r = vec2(1.0, 1.7320508);
    vec2 h = r * 0.5;
    vec2 a = mod(p / s, r) - h;
    vec2 b = mod(p / s - h, r) - h;
    vec2 g = dot(a, a) < dot(b, b) ? a : b;
    vec2 q = abs(g);
    float d = max(dot(q, normalize(vec2(1.0, 1.7320508))), q.x);
    return (0.5 - d) * s;           // px to the edge
}

void main() {
    vec2 p = v_uv * u_size;
    // backdrop: hex cells, their edges lit a little, brighter round the arc and fading to black at the sides and bottom
    float e = hexEdge(p, 34.0);
    vec2 an = (p - u_arc.xy) / u_arc.zw;
    float near = 1.0 - smoothstep(0.55, 1.45, length(an * vec2(0.85, 1.0)));
    float cell = 0.02 + 0.012 * near;
    vec3 c = vec3(cell) * vec3(0.95, 0.97, 1.0);
    c = put(c, vec3(0.085 + 0.07 * near) * vec3(0.95, 0.97, 1.0), cov(e - 1.1) * (0.3 + 0.6 * near));
    c *= 1.0 - 0.6 * smoothstep(0.6, 1.0, abs(v_uv.x - 0.5) * 2.0);
    c *= 1.0 - smoothstep(0.6, 0.95, v_uv.y);    // fading to black well above the bottom strip
    c *= 1.0 - u_plain;

    // the middle band: a grey strip, lighter in its middle, fading out at both ends
    if (u_band.z > 0.0) {
        float bx = (p.x - u_band.x) / u_band.z, by = (p.y - u_band.y) / u_band.w;
        if (bx > 0.0 && bx < 1.0 && by > 0.0 && by < 1.0) {
            float fade = smoothstep(0.0, 0.18, bx) * smoothstep(1.0, 0.82, bx);
            vec3 bc = mix(vec3(0.26, 0.27, 0.29), vec3(0.4, 0.41, 0.43), 1.0 - abs(by - 0.5) * 2.0);
            c = mix(c, bc, 0.85 * fade);
        }
    }

    // the rev arc: rounded "pillow" tiles round an ellipse in a dark trough, each with a light rim, a dark groove and a
    // face that darkens toward its edges; lit pale silver to the revs, muted red from the redline (glowing when lit), a
    // thin rail outside, a rail inside notched at each thousand, and a thin red needle across the tiles at the revs
    {
        float rn = length(an);
        float th = u_red.y;
        float ang = mod(degrees(atan(an.y, an.x)) - u_arcA.x + 720.0, 360.0);
        float f = ang / u_arcA.y;
        float onArc = step(f, 1.0);
        float n = u_arcA.z;
        float k = floor(f * n), within = fract(f * n);
        float mid = (k + 0.5) / n;
        bool red = mid >= u_red.x;
        bool lit = mid <= u_arcA.w;
        float rad = length(u_arc.zw * an / max(rn, 0.001));           // the ellipse's radius in px this way
        float pxA = radians(u_arcA.y) * rn * rad;                       // px along the arc for f 0..1 at this radius
        float rIn = 1.0 - th;
        // the trough: a dark bed under the tiles, 4 px wider each way
        float tr = max(rn - 1.0, rIn - rn) * rad;
        float ends = max(-f, f - 1.0) * pxA;
        float trough = max(tr, ends) - 4.0;
        c = put(c, vec3(0.018, 0.018, 0.022), cov(trough) * 0.92);
        // the tile: a rounded box in local px (along the arc, across the band)
        vec2 q = vec2((within - 0.5) * pxA / n, (rn - (1.0 - 0.5 * th)) * rad);
        vec2 hb = vec2(0.5 * pxA / n - 2.5, 0.5 * th * rad);
        float rr = 7.0;
        vec2 dq = abs(q) - hb + rr;
        float d = length(max(dq, 0.0)) + min(max(dq.x, dq.y), 0.0) - rr;   // < 0 inside
        float across = clamp((rn - rIn) / th, 0.0, 1.0);                 // 0 inner .. 1 outer edge
        float inTile = cov(d) * onArc * step(0.0, f);
        if (inTile > 0.0) {
            float depth = -d;                                            // px in from the tile's edge
            vec3 face, faceE, rim;
            if (red) {
                face = lit ? vec3(0.8, 0.14, 0.12) : vec3(0.38, 0.06, 0.065);
                faceE = lit ? vec3(0.5, 0.06, 0.06) : vec3(0.19, 0.03, 0.035);
                rim = lit ? vec3(0.92, 0.38, 0.32) : vec3(0.5, 0.15, 0.15);
                face *= 0.8 + 0.3 * across;
            } else if (lit) {
                face = mix(vec3(0.66, 0.66, 0.7), vec3(0.92, 0.92, 0.95), across);
                faceE = mix(vec3(0.42, 0.42, 0.47), vec3(0.62, 0.62, 0.67), across);
                rim = vec3(0.8, 0.8, 0.84);
            } else {
                face = mix(vec3(0.075, 0.075, 0.085), vec3(0.29, 0.29, 0.31), across * across);
                faceE = mix(vec3(0.045, 0.045, 0.05), vec3(0.15, 0.15, 0.165), across);
                rim = vec3(0.4, 0.4, 0.44);
            }
            // the shift light: every tile reddens over the count-in, then all of them flash bright red
            face = mix(face, vec3(0.75, 0.1, 0.08), u_shift.x * 0.4 * (1.0 - u_shift.y));
            face = mix(face, vec3(1.0, 0.16, 0.12), u_shift.y);
            faceE = mix(faceE, vec3(0.62, 0.06, 0.05), u_shift.y);
            rim = mix(rim, vec3(1.0, 0.5, 0.45), u_shift.y);
            vec2 ed = hb - abs(q) - 4.0;                                // px in from each pair of sides, past the groove
            float pil = smoothstep(0.0, 14.0, ed.x) * smoothstep(0.0, 18.0, ed.y);   // a soft pillow, no mitre creases
            vec3 tc = mix(faceE, face, sqrt(pil));
            tc = mix(tc, faceE * 0.45, cov(abs(depth - 3.3) - 0.9));     // the groove
            tc = mix(tc, rim, cov(depth - 1.8));                         // the rim
            c = put(c, tc, inTile);
        } else if (red && lit && f <= 1.0) {
            // a soft red glow round the lit redline tiles
            float away = max(rn - 1.0, rIn - rn) * rad;
            c += RED * 0.28 * (1.0 - smoothstep(0.0, 18.0, away));
        }
        vec3 rail = vec3(0.42, 0.42, 0.46);
        float inArc = onArc * step(0.0, f);
        // the outer rail
        c = put(c, rail, cov(abs((rn - 1.0) * rad - 9.0) - 0.8) * inArc);
        // the inner rail, notched inward at each thousand (a short step with slanted sides)
        float kk = f * u_red.z;
        float dk = abs(fract(kk + 0.5) - 0.5) / u_red.z * pxA;          // px along the arc to the nearest thousand
        float notch = 9.0 * (1.0 - smoothstep(10.0, 22.0, dk));
        float ri = (rn - rIn) * rad + 9.0 + notch;
        c = put(c, f >= u_red.x ? RED * 0.85 : rail, cov(abs(ri) - 0.8) * inArc);
        // the needle: a thin red line across the tiles at the revs
        if (u_arcA.w > 0.002) {
            float nd = abs(f - u_arcA.w) * pxA;
            float span = step(rIn - 12.0 / rad, rn) * step(rn, 1.0 + 12.0 / rad);
            c = put(c, vec3(1.0, 0.16, 0.12), cov(nd - 1.4) * span);
            c += RED * 0.25 * (1.0 - smoothstep(0.0, 8.0, nd)) * span;
        }
    }

    // the small scales: a line with ticks, a red end zone, a red needle at the value
    for (int i = 0; i < 4; i++) {
        vec4 m = u_mini[i];
        if (m.z <= 0.0) continue;
        float t = (p.x - m.x) / m.z;
        float on = step(-0.005, t) * step(t, 1.005);
        float rz = i == 0 ? u_miniZ.x : i == 1 ? u_miniZ.y : i == 2 ? u_miniZ.z : u_miniZ.w;
        c = put(c, vec3(0.75, 0.76, 0.8), cov(abs(p.y - m.y) - 0.9) * on);
        c = put(c, RED, cov(abs(p.y - m.y - 4.0) - 3.0) * step(rz, t) * on);
        float tk = abs(fract(t * 8.0 + 0.5) - 0.5) * m.z / 8.0;
        float major = step(abs(fract(t * 2.0 + 0.5) - 0.5) * m.z / 2.0, 1.5);
        c = put(c, t >= rz ? RED : vec3(0.75, 0.76, 0.8), cov(tk - 0.9) * step(m.y - (major > 0.5 ? 12.0 : 7.0), p.y) * step(p.y, m.y) * on);
        float nx = m.x + m.z * m.w;
        c = put(c, RED, cov(abs(p.x - nx) - 1.6) * step(m.y - 16.0, p.y) * step(p.y, m.y + 10.0));
    }
    gl_FragColor = vec4(c, 1.0);
}
`;

const GTEXT = `// GPU text with true spacing ("gtext", the "Fast numbers" setting), GLSL ES 1.00: each glyph of the R8 atlas bound to
// u_font (u_grid cells of u_cell px) drawn at its own x (u_xs, layer px, increasing), so italics keep their lean and a
// narrow "." its narrow place; a new value is one uniform message, no pixels. v_uv (0,0) is the top-left.
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_font;
uniform vec4 u_text[8];
uniform vec4 u_xs[8];
uniform float u_n;
uniform vec2 u_grid;
uniform vec2 u_cell;
uniform vec2 u_size;
uniform vec4 u_color;

float pick(vec4 v, float lane) { return lane < 0.5 ? v.x : lane < 1.5 ? v.y : lane < 2.5 ? v.z : v.w; }

void main() {
    vec2 p = v_uv * u_size;
    float ink = 0.0;
    for (int i = 0; i < 32; i++) {
        float fi = float(i);
        if (fi >= u_n) break;
        float slot = floor(fi / 4.0), lane = fi - slot * 4.0;
        vec4 tv = u_text[0], xv = u_xs[0];
        for (int j = 1; j < 8; j++) if (float(j) == slot) { tv = u_text[j]; xv = u_xs[j]; }
        float x0 = pick(xv, lane);
        if (x0 > p.x) break;
        float lx = p.x - x0;
        float c = pick(tv, lane);
        if (c < 0.0 || lx >= u_cell.x) continue;
        float col = mod(c, u_grid.x), row = floor(c / u_grid.x);
        vec2 uv = vec2((col * u_cell.x + lx) / (u_grid.x * u_cell.x), (row + p.y / u_cell.y) / u_grid.y);
        ink = max(ink, texture2D(u_font, uv).r);
    }
    gl_FragColor = vec4(u_color.rgb, u_color.a * ink);
}
`;

const GDASH = `// The Circuit theme in one cluster-render "effect" layer (GLSL ES 1.00), layout made by tools/gen_circuit.py: three round
// dials standing off a carbon backdrop (a cast shadow, a bevelled metal bezel): the rev counter in the middle (a tick track
// coloured blue to warm to red, a grooved red number band, a cream needle, the gear's red box), a two-scale gauge on the left
// (u_arc0 over the top, u_arc1 under the bottom, each a red band, ticks, a cream fill and pointer) and the tyres on the right
// (u_car, u_tyre: the car itself is an image over them). v_uv (0,0) is the top-left; angles are clockwise from 12 o'clock.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_tach;       // centre x, y, outer radius, revs 0..1
uniform vec4 u_tachA;      // start angle, sweep (deg), thousands on the scale, red from (0..1)
uniform float u_amber;     // amber from (0..1)
uniform vec4 u_left;       // the left dial: centre x, y, outer radius
uniform vec4 u_right;      // the right dial: centre x, y, outer radius
uniform vec4 u_arc0;       // the left dial's top scale: value 0..1, red from 0..1
uniform vec4 u_arc1;       // its bottom scale: value 0..1, red from 0..1
uniform vec4 u_gbox;       // the gear's box: centre x, y, half width, half height
uniform vec4 u_car;        // the right dial's car: centre x, y, half width, half length
uniform vec4 u_tyre;       // its tyres FL, FR, RL, RR: 0 no reading, 1 fine, 2 low
uniform float u_plain;     // 1: no backdrop, plain black (the "Backgrounds" setting off)
uniform vec3 u_bandCol;   // the number bands' colour (setting "circuitColor": red, yellow, blue)
uniform vec4 u_hole;       // the Waze map's window (w > 0 while it shows): the right dial's face, see-through
uniform vec2 u_shift;      // the shift light: x the count towards the shift point 0..1, y 1 while it flashes on (hud.js _shiftNow)

const vec3 CREAM = vec3(0.96, 0.91, 0.75);
const vec3 TICK = vec3(0.92, 0.92, 0.95);
const vec3 HOT = vec3(0.95, 0.12, 0.12);

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec3 put(vec3 c, vec3 col, float a) { return mix(c, col, clamp(a, 0.0, 1.0)); }
float ring(float r, float a, float b) { return cov(a - r) * cov(r - b); }
float rboxd(vec2 p, vec2 c, vec2 h, float rad) {
    vec2 q = abs(p - c) - h + rad;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
}
// a dial's body: what it does to the backdrop (shadow, rim light) and its bezel; returns the colour
vec3 body(vec3 c, vec2 d, float R) {
    float r = length(d), lit = 0.5 - 0.5 * d.y / max(r, 1.0), k = R / 322.0;
    float rs = length(d - vec2(0.0, 22.0 * k));
    if (r > R - 1.0) c *= 1.0 - 0.92 * exp(-max(rs - R + 10.0 * k, 0.0) / (55.0 * k));
    c += 0.22 * exp(-abs(r - R - 1.0) / 2.5) * clamp(-d.y / max(r, 1.0), 0.0, 1.0);
    float bz = 22.0 * k, inb = ring(r, R - bz, R);
    float cr = clamp((r - R + bz) / bz, 0.0, 1.0), crown = exp(-pow((cr - 0.45) / 0.22, 2.0));
    vec3 b = vec3(0.06 + 0.5 * pow(lit, 2.5) * crown + 0.08 * lit) * vec3(1.0, 1.0, 1.05);
    b *= 1.0 - 0.5 * (1.0 - lit) * (1.0 - crown * 0.5);
    c = put(c, vec3(0.0), cov(r - R));
    c = put(c, b, inb);
    c = put(c, vec3(0.32, 0.33, 0.36), ring(r, R - 1.2, R + 0.4) * 0.9);
    return c;
}
// the red band with fine machined grooves, lit from the top
vec3 redBand(float r, float lit) {
    float g = 0.86 + 0.14 * (0.5 + 0.5 * cos(r / 3.2 * 6.28318));
    return u_bandCol * g * (0.82 + 0.18 * lit);
}
// a tick across radius rr at angle a (rad) of length L and width w; p relative to the centre
float tick(vec2 d, float a, float ro, float L, float w) {
    vec2 u = vec2(sin(a), -cos(a));
    float t = clamp(dot(d, u), ro - L, ro);
    return cov(length(d - u * t) - w * 0.5);
}
// one scale of the left dial: a band from a0 sweeping sw (deg, sign = direction), 20 small steps, a big one every 5
vec3 arcScale(vec3 c, vec2 d, float R, float a0, float sw, vec4 v) {
    float r = length(d), lit = 0.5 - 0.5 * d.y / max(r, 1.0);
    float ang = degrees(atan(d.x, -d.y));
    float rel = sw > 0.0 ? mod(ang - a0 + 720.0, 360.0) : mod(a0 - ang + 720.0, 360.0);
    float f = rel / abs(sw);
    if (f > 1.5) f -= 360.0 / abs(sw);              // just before the start: a small negative fraction
    if (f < -0.03 || f > 1.03) return c;
    float on = step(0.0, f) * step(f, 1.0);
    float bandOn = on;                               // the band ends square at the first and the last number
    float inner = R - 22.0 * R / 322.0, tr1 = inner - 4.0, tr0 = inner - 40.0, rb1 = inner - 44.0, rb0 = inner - 98.0;
    c += vec3(0.3, 0.32, 0.36) * 0.07 * ring(r, tr0, tr1) * on;
    float mb = ring(r, rb0, rb1) * bandOn;
    c = put(c, redBand(r, lit), mb);
    c = put(c, mix(u_bandCol, vec3(1.0), 0.5), ring(r, rb1 - 1.5, rb1) * bandOn * 0.35);
    if (r > rb1 && r < tr1) c *= 1.0 - bandOn * 0.6 * exp(-(r - rb1) / 8.0);
    if (r < rb0) c *= 1.0 - bandOn * 0.6 * exp(-(rb0 - r) / 10.0);
    // ticks: the nearest of 21
    float i = floor(f * 20.0 + 0.5);
    float big = step(abs(mod(i, 5.0)), 0.5);
    float ta = radians(a0 + sw * i / 20.0);
    float m = i >= 0.0 && i <= 20.0 ? tick(d, ta, tr1 - 2.0, mix(12.0, 26.0, big), mix(1.6, 5.0, big)) : 0.0;
    c = put(c, i / 20.0 >= v.y - 0.001 && v.y < 0.999 ? HOT : TICK, m);   // red 1: no red zone
    c = put(c, vec3(0.85, 0.08, 0.1), ring(r, tr1 - 3.0, tr1 + 2.0) * on * step(v.y, f) * step(v.y, 0.999));
    c = put(c, CREAM, ring(r, tr0 - 1.0, tr0 + 4.0) * on * step(f, v.x));
    // the pointer: a cream wedge at the value
    float pa = radians(a0 + sw * v.x);
    vec2 u = vec2(sin(pa), -cos(pa)), n = vec2(-u.y, u.x);
    float t = dot(d, u), s = abs(dot(d, n));
    float tt = clamp((t - (rb1 - 4.0)) / (tr1 - rb1 + 2.0), 0.0, 1.0);
    float wdg = cov(s - mix(7.0, 2.0, tt)) * step(rb1 - 4.0, t) * step(t, tr1 - 2.0);
    c = put(c, CREAM, wdg);
    return c;
}

void main() {
    vec2 p = v_uv * u_size;
    // carbon fibre: a 2 x 2 twill of 7 px strands, lit brightest round the rev counter, darker at the sides and the foot
    vec2 q = p / 7.0;
    vec2 cell = floor(q), fq = fract(q);
    bool across = mod(cell.x + cell.y, 4.0) < 2.0;
    float wv = across ? fq.y : fq.x;
    float lc = across ? 0.62 + 0.38 * sin(3.14159 * fq.y) : 0.3 + 0.22 * sin(3.14159 * fq.x);
    lc *= smoothstep(0.0, 0.12, wv) * smoothstep(1.0, 0.88, wv) * 0.55 + 0.45;
    // lit along the dials' row, fading to black at the top and the bottom, a little at the sides
    float vert = 1.0 - smoothstep(40.0, u_size.y * 0.5 + 8.0, abs(p.y - u_tach.y));
    float side = 1.0 - 0.45 * smoothstep(u_size.x * 0.3, u_size.x * 0.5, abs(p.x - u_tach.x));
    vec3 c = vec3(0.086, 0.088, 0.094) * 1.35 * lc * pow(vert, 1.3) * side * (1.0 - u_plain);

    // --- the rev counter ---
    vec2 d = p - u_tach.xy;
    float R = u_tach.z, r = length(d), lit = 0.5 - 0.5 * d.y / max(r, 1.0);
    c = body(c, d, R);
    // the shift light: the bezel glows red and a red halo spreads round it while it flashes; the track reddens below
    {
        float bz = 22.0 * R / 322.0;
        c = mix(c, c * vec3(1.6, 0.35, 0.3) + vec3(0.55, 0.03, 0.02), ring(r, R - bz, R) * u_shift.y);
        if (r > R) c += vec3(0.9, 0.06, 0.05) * 0.55 * u_shift.y * exp(-(r - R) / 22.0);
    }
    // the left and right dials' bodies
    c = body(c, p - u_left.xy, u_left.z);
    c = body(c, p - u_right.xy, u_right.z);
    if (r < R - 21.0) {
        float k = R / 322.0, inner = R - 22.0 * k;
        float ang = degrees(atan(d.x, -d.y));
        float rel = mod(ang - u_tachA.x + 720.0, 360.0), f = rel / u_tachA.y, on = step(f, 1.0);
        float tr0 = R - 62.0 * k, tr1 = inner - 1.0, rb1 = R - 64.0 * k, rb0 = R - 150.0 * k;
        // the tick track's glow: blue low, warm high
        vec3 gc = mix(mix(vec3(0.05, 0.18, 0.6), vec3(0.25, 0.28, 0.35), smoothstep(0.0, 0.35, f)),
                      mix(vec3(0.45, 0.5, 0.2), vec3(0.6, 0.1, 0.05), smoothstep(0.8, 1.0, f)), smoothstep(0.35, 0.6, f));
        c += gc * ring(r, tr0, tr1) * on * (0.10 + 0.10 * clamp((r - tr0) / (tr1 - tr0), 0.0, 1.0));
        // the shift light on the track: a red wash growing over the count-in, bright red while it flashes
        c += vec3(0.85, 0.05, 0.04) * ring(r, tr0, tr1) * (u_shift.x * 0.22 * (1.0 - u_shift.y) + 0.75 * u_shift.y);
        // ticks every 100 rpm, longer every 500, bold every 1000
        float n = u_tachA.z * 10.0;
        float i = floor(f * n + 0.5);
        float big = step(mod(i, 10.0), 0.5), mid = step(abs(mod(i, 5.0)), 0.5);
        float L = big > 0.5 ? 34.0 * k : mid > 0.5 ? 16.0 * k : 9.0 * k;
        float w = big > 0.5 ? 5.5 * k : mid > 0.5 ? 1.8 * k : 1.2 * k;
        float fi = i / n;
        vec3 tc = fi >= u_tachA.w - 0.001 ? HOT : fi >= u_amber - 0.001 ? vec3(0.98, 0.82, 0.2) :
            mix(mix(vec3(0.45, 0.65, 1.0), vec3(0.9, 0.92, 0.95), smoothstep(0.0, 0.45, fi / u_amber)),
                vec3(0.8, 0.9, 0.35), smoothstep(0.75, 1.0, fi / u_amber));
        float tm = i >= 0.0 && i <= n ? tick(d, radians(u_tachA.x + u_tachA.y * fi), inner - 3.0 * k, L, w) : 0.0;
        c = put(c, tc, tm);
        c = put(c, vec3(0.85, 0.08, 0.1), ring(r, inner - 6.0 * k, inner - 1.0 * k) * on * step(u_tachA.w, f));
        // the bezel's lip shades the track's top
        if (r > rb1) c *= 1.0 - 0.6 * exp(-(inner - r) / 14.0) * lit;
        // the red number band, standing proud: its shadow on the track; the face sits down inside it
        c = put(c, redBand(r, lit), ring(r, rb0, rb1));
        c = put(c, mix(u_bandCol, vec3(1.0), 0.5), ring(r, rb1 - 1.5, rb1) * 0.35);
        if (r > rb1) c *= 1.0 - 0.75 * exp(-(r - rb1) / 10.0) * (0.6 + 0.4 * (1.0 - lit));
        if (r < rb0) {
            c = vec3(0.02, 0.02, 0.024) * clamp(1.0 - r / rb0, 0.0, 1.0);
            c = put(c, vec3(0.75, 0.76, 0.8), ring(r, rb0 - 2.6, rb0 - 0.6));
            if (r < rb0 - 2.6) c *= 1.0 - 0.75 * exp(-(rb0 - 2.6 - r) / 18.0) * (0.5 + 0.5 * lit);
            // the gear's red box
            float gb = rboxd(p, u_gbox.xy, u_gbox.zw, 5.0);
            c = put(c, vec3(0.86, 0.12, 0.14), cov(abs(gb) - 1.5));
        }
        // the needle: a soft shadow, the cream taper from a short tail to the track, the silver hub
        float na = radians(u_tachA.x + u_tachA.y * u_tach.w);
        vec2 u = vec2(sin(na), -cos(na)), nn = vec2(-u.y, u.x);
        float tip = R - 30.0 * k, tail = 42.0 * k;
        vec2 ds = d - vec2(4.0, 6.0);
        float ts = dot(ds, u), ss = abs(dot(ds, nn));
        float hw = mix(5.0, 1.6, clamp((ts + tail) / (tip + tail), 0.0, 1.0));
        c *= 1.0 - 0.55 * smoothstep(hw + 6.0, hw - 1.0, ss) * step(-tail, ts) * step(ts, tip);
        float t = dot(d, u), s = abs(dot(d, nn));
        hw = mix(5.0, 1.6, clamp((t + tail) / (tip + tail), 0.0, 1.0));
        c = put(c, vec3(0.957, 0.91, 0.745), cov(s - hw) * step(-tail, t) * step(t, tip));
        float hr = 26.0 * k;
        vec2 hd = d + vec2(3.0, 4.0) * (1.0 - r / hr);
        float hv = 70.0 + 150.0 * pow(clamp(1.0 - length(d + vec2(4.0, 5.0)) / hr, 0.0, 1.0), 0.7);
        c = put(c, vec3(hv, hv, hv + 6.0) / 255.0, cov(r - hr));
        c = put(c, vec3(0.16), cov(abs(r - hr) - 1.0));
    }

    // --- the left dial: two scales ---
    vec2 dl = p - u_left.xy;
    float rl = length(dl), inl = u_left.z - 22.0 * u_left.z / 322.0;
    if (rl < inl) {
        c *= 1.0 - 0.6 * exp(-(inl - rl) / 16.0) * (0.5 - 0.5 * dl.y / max(rl, 1.0));
        c = arcScale(c, dl, u_left.z, -68.0, 136.0, u_arc0);
        c = arcScale(c, dl, u_left.z, 248.0, -136.0, u_arc1);
        c = put(c, vec3(0.35, 0.36, 0.38), cov(abs(dl.y - 16.0) - 0.5) * step(abs(dl.x), 70.0));
    }
    // --- the right dial: the tyres, coloured by pressure (the car is an image over them) ---
    vec2 dr = p - u_right.xy;
    float rr = length(dr), inr = u_right.z - 22.0 * u_right.z / 322.0;
    if (rr < inr) {
        c = put(c, vec3(0.018 + 0.03 * clamp(1.0 - rr / inr, 0.0, 1.0)), 1.0);
        c *= 1.0 - 0.6 * exp(-(inr - rr) / 16.0) * (0.5 - 0.5 * dr.y / max(rr, 1.0));
        c = put(c, vec3(0.6, 0.61, 0.65), ring(rr, inr - 1.6, inr - 0.2) * 0.7);
        for (int k = 0; k < 4; k++) {
            float sx = (k == 0 || k == 2) ? -1.0 : 1.0, sy = k < 2 ? -1.0 : 1.0;
            float st = k == 0 ? u_tyre.x : k == 1 ? u_tyre.y : k == 2 ? u_tyre.z : u_tyre.w;
            vec2 tc2 = u_car.xy + vec2(sx * (u_car.z + 3.6), sy * u_car.w * 0.6);
            vec3 col = st > 1.5 ? vec3(0.86, 0.16, 0.16) : st > 0.5 ? vec3(0.24, 0.75, 0.36) : vec3(0.3, 0.3, 0.33);
            c = put(c, col, cov(rboxd(p, tc2, vec2(9.6, 26.4), 7.0)) * step(u_hole.z, 0.0));
        }
    }
    // the map in the right dial's face while it shows: see-through inside the inner ring (the map is a layer under this
    // one), its edge feathered over 14 px, its lower part a little darker
    float ma = u_hole.z > 0.0 ? clamp((inr - 3.0 - rr) / 14.0, 0.0, 1.0) * (1.0 - 0.35 * clamp(dr.y / inr, 0.0, 1.0)) : 0.0;
    float al = 1.0 - ma;
    gl_FragColor = vec4(c * (1.0 - ma) / max(al, 0.001), al);
}
`;

const ADASH = `// The Aero theme in one cluster-render "effect" layer (GLSL ES 1.00), layout made by tools/gen_aero.py: a deep navy
// backdrop; a full-width rev rail across the top (a silver top line over a four-band track, light to dark, a white line
// to the needle with an orange glow under it, outlined tabs at each thousand, a flat blade needle with a soft grey and a
// drop shadow, a red zone, fading at both sides); two small straight rails on the left (picked readings); four curved
// frame lines with a gradient and a drop shadow; the tyres round the car on the right; a slim curved fuel column.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_rail;       // the rail: top-line y at its middle, middle x, curve radius, track depth
uniform vec4 u_scale;      // x at 0 rpm, x at the top of the scale, thousands, revs 0..1
uniform vec2 u_zone;       // red from (0..1 of the scale), 0
uniform vec2 u_shift;      // the shift light: count 0..1, flash 0 / 1
uniform vec4 u_bars[2];    // the left rails: left x, top-line y, width, track depth
uniform vec4 u_barV;       // their values 0..1 (x, y), red from (z, w)
uniform vec4 u_frame[12];  // per frame: [x0, y0, x1, y1] the straight run, [cx, cy, r, 0] the bend, [x2, y2, x3, y3] the slant
uniform vec4 u_car;        // the car: centre x, y, tyre offset x, tyre offset y
uniform vec4 u_tyre;       // FL, FR, RL, RR: 0 no reading, 1 fine, 2 low
uniform vec4 u_fuel;       // the fuel column: bottom x, bottom y, top y, level 0..1
uniform float u_plain;     // 1: no backdrop (the "Backgrounds" setting off)
uniform vec4 u_hole;       // the Waze map window x, y, w, h (w 0 = none): see-through, its edge feathered over u_holeF px
uniform float u_holeF;
uniform float u_bgStyle;   // the backdrop (setting "aeroBackdrop"): 0 deep navy, 1 carbon, 2 brushed anthracite
uniform vec2 u_peakA;      // the peak boost (setting "vetroPeak"): its rail (0 / 1), its place 0..1 (< 0: none)

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec3 put(vec3 c, vec3 col, float a) { return mix(c, col, clamp(a, 0.0, 1.0)); }
float segd(vec2 p, vec2 a, vec2 b) {
    vec2 ba = b - a;
    float h = clamp(dot(p - a, ba) / max(dot(ba, ba), 0.001), 0.0, 1.0);
    return length(p - a - ba * h);
}
float rboxd(vec2 p, vec2 c, vec2 h, float r) { vec2 q = abs(p - c) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
// the four bands, lightest at the top: q 0..1 down the track; soft steps (a slight blur)
float bands(float q, float w) {
    return 0.34 - 0.12 * smoothstep(0.25 - w, 0.25 + w, q) - 0.08 * smoothstep(0.5 - w, 0.5 + w, q) - 0.06 * smoothstep(0.75 - w, 0.75 + w, q);
}
// a track: s px under its top line, T deep, lit to (behind, lead), red from (red 0/1); returns the colour over c
// mid: how near the middle of the screen (1 at it): the bar is lit from the middle, its top most, darkening outward
vec3 track(vec3 c, float s, float T, float behind, float lead, float red, float fade, float mid) {
    float q = clamp(s / T, 0.0, 1.0), w = 0.11;   // wide soft steps: the four bands blend into each other (looked rigid on the car)
    float inT = smoothstep(-1.0, 0.6, s) * smoothstep(T + 1.0, T - 0.6, s);
    float bv = bands(q, w) * (0.62 + 0.5 * mid) + 0.13 * mid * pow(1.0 - q, 2.0) + behind * (0.04 + 0.09 * lead) * (1.0 - 0.7 * q);
    vec3 tc = vec3(bv * 0.95, bv * 0.98, bv * 1.06);
    tc = mix(tc, tc * vec3(1.0, 0.4, 0.4) + vec3(0.32, 0.0, 0.0) * exp(-pow((q - 0.4) / 0.35, 2.0)), red);
    c = mix(c, tc, inT * fade);
    // the white line to the value, brightest at it; a faint halo
    float wl = clamp((0.13 * T - abs(s - 0.4 * T)) / 1.2, 0.0, 1.0) * behind * (0.1 + 0.9 * pow(lead, 0.9));
    c = mix(c, vec3(0.97, 0.98, 1.0), wl * fade);
    c += vec3(0.14) * exp(-pow((s - 0.4 * T) / (0.2 * T), 2.0)) * behind * lead * fade;
    // the orange glow under it
    float g = smoothstep(T, T + 2.0, s) * exp(-max(s - T, 0.0) / (T * 1.05)) * smoothstep(T * 2.9, T * 2.4, s);
    c += vec3(0.62, 0.2, 0.08) * g * behind * (0.25 + 0.75 * lead) * fade;
    // the silver top line, the dark lower edge
    c = mix(c, vec3(0.74, 0.76, 0.8) * (0.7 + 0.4 * mid), exp(-pow((s + 0.5) / 1.4, 2.0)) * fade);
    c *= 1.0 - 0.5 * exp(-pow((s - T) / 1.2, 2.0)) * fade;
    return c;
}
// an outlined tapered tab hanging from a top line: a along the line, b down; top bt, bottom bb, half widths w0, w1
vec3 tab(vec3 c, float a, float b, float bt, float bb, float w0, float w1, vec3 edge) {
    float hw = mix(w0, w1, clamp((b - bt) / (bb - bt), 0.0, 1.0));
    float d = max(abs(a) - hw, max(bt - b, b - bb));
    c = put(c, vec3(0.07, 0.078, 0.1), cov(d));
    return put(c, edge, cov(abs(d) - 0.9));
}

void main() {
    vec2 p = v_uv * u_size;
    // --- the backdrop: deep navy, lit behind the middle and along the rail, black at the corners and the foot
    vec2 X = vec2(p.x / 1920.0, p.y / 720.0);
    float gl = exp(-(pow((X.x - 0.5) / 0.42, 2.0) + pow((X.y - 0.42) / 0.55, 2.0)));
    vec3 c;
    if (u_bgStyle > 1.5) {
        // brushed anthracite: a fine horizontal grain (a hash per row, a little per 8 px along it), lit from the top middle
        float row = fract(sin(floor(p.y) * 12.9898) * 43758.55) - 0.5;
        float seg = fract(sin(floor(p.y) * 7.13 + floor(p.x / 8.0) * 3.71) * 24634.63) - 0.5;
        float gm = exp(-(pow((X.x - 0.5) / 0.55, 2.0) + pow((X.y - 0.3) / 0.6, 2.0)));
        float v = (0.02 + 0.075 * gm) * (1.0 + 0.06 * (row + 0.3 * seg));
        c = vec3(v * 0.96, v * 0.98, v * 1.04);
    } else if (u_bgStyle > 0.5) {
        // carbon: a 2 x 2 twill of 7 px strands, lit round the middle, fading to the edges
        vec2 q = p / 7.0;
        vec2 cell = floor(q), fq = fract(q);
        bool across = mod(cell.x + cell.y, 4.0) < 2.0;
        float wv = across ? fq.y : fq.x;
        float lc = across ? 0.62 + 0.38 * sin(3.14159 * fq.y) : 0.3 + 0.22 * sin(3.14159 * fq.x);
        lc *= smoothstep(0.0, 0.12, wv) * smoothstep(1.0, 0.88, wv) * 0.55 + 0.45;
        float gc = exp(-(pow((X.x - 0.5) / 0.5, 2.0) + pow((X.y - 0.45) / 0.5, 2.0)));
        float v = 0.11 * lc * gc;
        c = vec3(v, v * 1.02, v * 1.1);
    } else {
        float v = 0.012 + 0.10 * gl + 0.015 * exp(-pow((X.y - 0.2) / 0.16, 2.0));
        c = vec3(v * 0.45, v * 0.78, v * 1.25);
    }
    c *= 1.0 - u_plain;

    // --- the rev rail
    float T = u_rail.w, R = u_rail.z;
    float dx = p.x - u_rail.y, sl = dx / R;
    float yr = u_rail.x + dx * dx / (2.0 * R);
    float cs = inversesqrt(1.0 + sl * sl);
    float s = (p.y - yr) * cs;
    float f = (p.x - u_scale.x) / (u_scale.y - u_scale.x);
    float span = u_scale.y - u_scale.x;
    if (s > -30.0 && s < T + 150.0) {
        float fade = pow(clamp(min(p.x, u_size.x - p.x) / 220.0, 0.0, 1.0), 1.5);
        float behind = step(f, u_scale.w);
        float lead = pow(clamp(1.0 - (u_scale.w - f) * span / 700.0, 0.0, 1.0), 1.2);
        float red = smoothstep(u_zone.x, u_zone.x + 60.0 / span, f);
        c = track(c, s, T, behind, lead, red, fade, exp(-pow((p.x - u_size.x * 0.5) / 560.0, 2.0)));
        // the shift light: the track glows red over the count-in, bright red while it flashes
        float inT = step(0.0, s) * step(s, T) * fade;
        c = mix(c, vec3(0.95, 0.1, 0.08), inT * (0.35 * u_shift.x * (1.0 - u_shift.y) + 0.8 * u_shift.y));
        // the tab of the nearest thousand
        float k = clamp(floor(f * u_scale.z + 0.5), 0.0, u_scale.z);
        float xk = u_scale.x + span * k / u_scale.z, dk = xk - u_rail.y;
        vec2 Pk = vec2(xk, u_rail.x + dk * dk / (2.0 * R));
        vec2 tk = normalize(vec2(1.0, dk / R)), nk = vec2(-tk.y, tk.x);
        vec2 dp = p - Pk;
        bool redk = k / u_scale.z >= u_zone.x - 0.001;
        c = tab(c, dot(dp, tk), dot(dp, nk), -7.0, T + 12.0, 6.5, 3.5, redk ? vec3(0.8, 0.12, 0.12) : vec3(0.78, 0.8, 0.83));
        // the needle: a flat blade with a rounded head, centred on the revs from head to point, a soft grey down its right
        // side and to the point; its shadow
        float xn = u_scale.x + span * u_scale.w, dn = xn - u_rail.y;
        vec2 Pn = vec2(xn, u_rail.x + dn * dn / (2.0 * R));
        vec2 tn = normalize(vec2(1.0, dn / R)), nn = vec2(-tn.y, tn.x);
        float tip = T + 82.0;
        for (int i = 0; i < 2; i++) {
            vec2 q = p - Pn - (i == 0 ? vec2(7.0, 6.0) : vec2(0.0));
            float a = dot(q, tn), b = dot(q, nn);
            float t = clamp((b + 6.0) / (tip + 6.0), 0.0, 1.0);
            float ctr = 0.0, hw = mix(11.5, 1.2, t);
            float d = b < -6.0 ? length(vec2(a, (b + 6.0) / 0.9)) - 11.5 : max(abs(a - ctr) - hw, b - tip);
            if (i == 0) c *= 1.0 - 0.55 * smoothstep(7.0, -3.0, d);
            else {
                vec3 nc = vec3(0.886, 0.898, 0.922);
                nc = mix(nc, vec3(0.47, 0.486, 0.525), 0.55 * smoothstep(-0.2 * hw, hw, a - ctr) + 0.3 * smoothstep(0.55, 1.0, t));
                c = put(c, nc, cov(d));
            }
        }
    }

    // --- the left rails: one pass for the rail in this pixel's half (the two rails' ink never overlaps;
    // drawing both, and all four frame lines below, put this layer's loop load at 11413, in Giallo's
    // black-cluster range -- Dec 28 2026)
    for (int i = 0; i < 1; i++) {
        int bi = p.y < 490.0 ? 0 : 1;
        vec4 B = bi == 0 ? u_bars[0] : u_bars[1];
        float bs = p.y - B.y, bx = p.x - B.x;
        if (bs < -20.0 || bs > B.w + 60.0 || bx < -40.0 || bx > B.z + 40.0) continue;
        float val = bi == 0 ? u_barV.x : u_barV.y, rz = bi == 0 ? u_barV.z : u_barV.w;
        float bf = bx / B.z;
        float fade = clamp(min(bx + 30.0, B.z + 30.0 - bx) / 30.0, 0.0, 1.0);
        float behind = step(0.0, bf) * step(bf, val);
        float lead = clamp(1.0 - (val - bf) * B.z / 260.0, 0.0, 1.0);
        c = track(c, bs, B.w, behind, lead, step(rz, bf) * step(bf, 1.03) * step(rz, 0.999), fade, 0.6 + 0.3 * exp(-pow((bf - 0.5) / 0.45, 2.0)));
        float kk = clamp(floor(bf * 4.0 + 0.5), 0.0, 4.0);
        c = tab(c, bx - B.z * kk / 4.0, bs, -4.0, B.w + 7.0, 4.0, 2.2, kk / 4.0 >= rz - 0.001 && rz < 0.999 ? vec3(0.8, 0.12, 0.12) : vec3(0.78, 0.8, 0.83));
        // the pointer: a small flat blade at the value, its shadow
        for (int j = 0; j < 2; j++) {
            vec2 q = vec2(bx - B.z * val, bs) - (j == 0 ? vec2(4.0, 4.0) : vec2(0.0));
            float t = clamp((q.y + 9.0) / (B.w + 24.0), 0.0, 1.0);
            float d = q.y < -9.0 ? length(q - vec2(0.0, -9.0)) - 5.5 : max(abs(q.x) - mix(5.5, 0.6, t), q.y - B.w - 15.0);
            if (j == 0) c *= 1.0 - 0.5 * smoothstep(5.0, -2.0, d);
            else c = put(c, mix(vec3(0.886, 0.898, 0.922), vec3(0.5, 0.51, 0.55), 0.5 * smoothstep(-2.0, 4.0, q.x)), cov(d));
        }
        // the peak boost: a hollow orange blade at the pull's peak (the same shape), a glow on the rail under it
        if (u_peakA.y >= 0.0 && abs(u_peakA.x - float(bi)) < 0.5) {
            vec2 q = vec2(bx - B.z * u_peakA.y, bs);
            float t = clamp((q.y + 9.0) / (B.w + 24.0), 0.0, 1.0);
            float d = q.y < -9.0 ? length(q - vec2(0.0, -9.0)) - 5.5 : max(abs(q.x) - mix(5.5, 0.6, t), q.y - B.w - 15.0);
            c += vec3(1.0, 0.45, 0.1) * exp(-q.x * q.x / 20.0) * step(0.0, bs) * step(bs, B.w) * 0.35;
            c = put(c, vec3(1.0, 0.48, 0.1), cov(abs(d + 0.9) - 0.9));
        }
    }

    // --- the frame lines: a straight run, a bend, a slant; faint at the outer end, brightest from the bend on; a drop
    // shadow; a light core over a darker body
    for (int i = 0; i < 1; i++) {   // one pass: the frame line in this pixel's quadrant (four corners)
        int fi = (p.x < 960.0 ? 0 : 2) + (p.y < 450.0 ? 0 : 1);
        vec4 A = fi == 0 ? u_frame[0] : fi == 1 ? u_frame[3] : fi == 2 ? u_frame[6] : u_frame[9];
        vec4 C = fi == 0 ? u_frame[1] : fi == 1 ? u_frame[4] : fi == 2 ? u_frame[7] : u_frame[10];
        vec4 D = fi == 0 ? u_frame[2] : fi == 1 ? u_frame[5] : fi == 2 ? u_frame[8] : u_frame[11];
        if (p.y < min(A.y, D.w) - 30.0 || p.y > max(A.y, D.w) + 30.0) continue;
        for (int j = 0; j < 2; j++) {
            vec2 q = p - (j == 0 ? vec2(3.0, 5.0) : vec2(0.0));
            float d = min(segd(q, A.xy, A.zw), segd(q, D.xy, D.zw));
            vec2 m = q - C.xy;
            vec2 e0 = A.zw - C.xy, e1 = D.xy - C.xy;
            if (e0.x * m.y - e0.y * m.x >= 0.0 == e0.x * e1.y - e0.y * e1.x >= 0.0 && m.x * e1.y - m.y * e1.x >= 0.0 == e0.x * e1.y - e0.y * e1.x >= 0.0)
                d = min(d, abs(length(m) - C.z));
            if (j == 0) c *= 1.0 - 0.6 * exp(-max(d - 2.0, 0.0) / 3.5);
            else {
                float run = clamp((q.x - A.x) / (A.z - A.x), 0.0, 1.0);
                float k = 0.12 + 0.88 * pow(run, 1.6);
                if (abs(q.x - A.x) > abs(A.z - A.x)) k = mix(1.0, 0.6, clamp(abs(q.x - A.z) / max(abs(D.z - A.z), 1.0), 0.0, 1.0));
                c = put(c, vec3(0.47, 0.486, 0.525) * k, cov(d - 2.0));
                c = put(c, vec3(0.92, 0.933, 0.96) * k, cov(d - 0.8) * 0.9);
            }
        }
    }

    // --- the tyres round the car (the car is an image over them): blue, red when low, grey without a reading
    if (u_car.z > 0.0 && u_car.w > 0.0) {
        for (int k = 0; k < 1; k++) {   // one pass: the tyre in this pixel's quadrant
            float sx = p.x < u_car.x ? -1.0 : 1.0, sy = p.y < u_car.y ? -1.0 : 1.0;
            float st = sx < 0.0 ? (sy < 0.0 ? u_tyre.x : u_tyre.z) : (sy < 0.0 ? u_tyre.y : u_tyre.w);
            vec3 col = st > 1.5 ? vec3(0.88, 0.16, 0.16) : st > 0.5 ? vec3(0.27, 0.59, 1.0) : vec3(0.3, 0.3, 0.33);
            c = put(c, col, cov(rboxd(p, u_car.xy + vec2(sx * u_car.z, sy * u_car.w), vec2(9.0, 24.0), 6.0)));
        }
    }

    // --- the fuel column: bowing a little, a dark track, a green fill with a glow, ticks every quarter reaching left
    {
        float t = (u_fuel.y - p.y) / (u_fuel.y - u_fuel.z);
        if (t > -0.2 && t < 1.1 && p.x > u_fuel.x - 60.0 && p.x < u_fuel.x + 40.0) {
            float tc = clamp(t, 0.0, 1.0);
            float xc = u_fuel.x - 12.0 * sin(3.14159 * tc) - 6.0 * tc;
            float dd = abs(p.x - xc), inCol = step(0.0, t) * step(t, 1.0);
            c *= 1.0 - 0.6 * exp(-max(abs(p.x - xc - 3.0) - 3.5, 0.0) / 4.0) * step(-0.02, t) * step(t, 1.02);
            c = put(c, vec3(0.149, 0.157, 0.18), cov(dd - 3.5) * inCol);
            c = put(c, vec3(0.275, 0.286, 0.314), cov(abs(p.x - xc + 1.5) - 1.0) * inCol);
            float on = inCol * step(t, u_fuel.w);
            c += vec3(0.16, 0.86, 0.31) * 0.35 * exp(-max(dd - 3.5, 0.0) / 6.0) * step(0.0, t) * step(t, u_fuel.w);
            c = put(c, vec3(0.18, 0.78, 0.3), cov(dd - 3.5) * on);
            c = put(c, vec3(0.59, 1.0, 0.67), cov(abs(p.x - xc + 0.5) - 1.0) * on);
            for (int k = 0; k < 1; k++) {   // one pass: the nearest tick (ticks are a quarter-column apart)
                float kk = clamp(floor(t * 4.0 + 0.5), 0.0, 4.0);
                float tk = kk * 0.25, yk = u_fuel.y - (u_fuel.y - u_fuel.z) * tk;
                float xk = u_fuel.x - 12.0 * sin(3.14159 * tk) - 6.0 * tk;
                float rx = kk == 0.0 ? -12.0 : -26.0, lx = kk == 0.0 ? 6.0 : 4.0;
                float al = kk == 0.0 ? 1.0 : pow(clamp((p.x - xk - rx) / -rx, 0.0, 1.0), 1.4);
                c = put(c, vec3(0.92, 0.93, 0.95), cov(abs(p.y - yk) - 1.1) * step(xk + rx, p.x) * step(p.x, xk + lx) * al);
            }
        }
        // the filler side arrow beside the pump icon
        vec2 ar = p - vec2(u_fuel.x + 14.0, u_fuel.y + 32.0);
        c = put(c, vec3(0.92, 0.93, 0.95), cov(max(-ar.x, ar.x * 0.875 + abs(ar.y) - 7.0)));
    }
    // the map window: a rounded rect, see-through, its edge fading into the theme
    float alpha = 1.0;
    if (u_hole.z > 0.0) {
        vec2 hs = u_hole.zw * 0.5;
        float d = rboxd(p, u_hole.xy + hs, hs, 28.0);
        float inside = 1.0 - smoothstep(-u_holeF, 0.0, d);
        alpha = 1.0 - inside;
        c = mix(c, vec3(0.0), inside);
    }
    gl_FragColor = vec4(c, alpha);
}
`;

const RDASH = `// The Vetro theme in one cluster-render "effect" layer (GLSL ES 1.00), layout made by tools/gen_vetro.py: a perforated
// metal floor seen low (dots on a perspective grid, lit in front, black in the distance) with the dash's shadows, a soft
// reflection of the dial and the red lines' glow on it; the rev counter in the middle under glass (a raised metal bezel,
// a ladder of ticks with a dot at each thousand, red past the redline, guide lines, two inner rings, a recessed hub, a
// red needle with a glow and a centre cap; the face black, red or yellow by the "vetroDial" setting); see-through navy
// boxes for the speed and the gear; a borderless blue panel on the left, fading into the dial, with four recessed bars;
// the fuel cells under it; a framed glass panel on the right with red lines, the drive mode's stroke and the tyres'
// boxes. All numbers and words are text layers over it.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_tach;       // centre x, y, outer radius (to the bezel's inside), revs 0..1
uniform vec4 u_scale;      // 0 at this angle (deg clockwise from 12 o'clock), sweep deg, thousands, red from 0..1
uniform vec2 u_shift;      // the shift light: count 0..1, flash 0 / 1
uniform float u_dial;      // the face: 0 black, 1 red, 2 yellow
uniform vec4 u_left;       // the left panel: its left end x, top y, bottom y, how far that end bows out
uniform vec4 u_right;      // the right panel: top y, bottom y, its right end's x at the top, at the bottom
uniform vec4 u_bars[4];    // the left bars: x, y, width, value 0..1
uniform vec4 u_fuel;       // the fuel cells: x, y, width, level 0..1
uniform vec4 u_car;        // the tyres: the car's centre x, y, the boxes' x offset, the wheels' y offset
uniform vec4 u_tyre;       // FL, FR, RL, RR: 0 no reading, 1 fine, 2 low
uniform float u_plain;     // 1: no floor (the "Backgrounds" setting off)
uniform vec4 u_hole;       // the Waze map's window in the left panel while it shows: x, y, w, h (w 0: none)
uniform vec4 u_tbox;       // the tyre boxes' half width, half height, the wheels' x offset, the wheels' scale
uniform float u_tune;      // 1: the Tuning panel ("vetroRight"): the tyre boxes are its tiles (u_car / u_tbox), each with a track
uniform vec4 u_tuneV;      // the tiles' tracks: AFR, HPFP, timing, knock retard, 0..1
uniform float u_bright;    // "vetroBright": 1 the brighter look (a lifted face, more sheen, lighter panels, full white)
uniform vec3 u_rev;        // "vetroRev": x 1 the lit ladder (no needle), 0 the needle; y the revs' peak 0..1, z its fade 1..0
uniform float u_peak;      // the peak boost on the first bar, 0..1 (< 0: none; setting "vetroPeak")
uniform float u_hvLie;     // 1: the HV gauge lies down (u_hv.z its length), filled from the left
uniform vec4 u_hv;         // the HV battery gauge (setting "vetroHv"): x, y, height, charge 0..1; x < 0: none

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec3 put(vec3 c, vec3 col, float a) { return mix(c, col, clamp(a, 0.0, 1.0)); }
float rbox(vec2 p, vec2 c, vec2 h, float r) { vec2 q = abs(p - c) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float segd(vec2 p, vec2 a, vec2 b) {
    vec2 ba = b - a;
    float h = clamp(dot(p - a, ba) / dot(ba, ba), 0.0, 1.0);
    return length(p - a - ba * h);
}
// the lit ladder's colour at t (0..1 of the scale): cool blue-white, warm white, amber, orange, red
vec3 revCol(float t) {
    vec3 c = mix(vec3(0.45, 0.62, 0.95), vec3(0.85, 0.9, 1.0), smoothstep(0.0, 0.35, t));
    c = mix(c, vec3(1.0, 0.72, 0.3), smoothstep(0.35, 0.62, t));
    c = mix(c, vec3(1.0, 0.4, 0.1), smoothstep(0.62, 0.8, t));
    return mix(c, vec3(1.0, 0.1, 0.07), smoothstep(0.8, 0.92, t));
}

void main() {
    vec2 p = v_uv * u_size;
    vec2 C = u_tach.xy;
    float R = u_tach.z;
    vec2 q = p - C;
    float d = length(q);
    float up = clamp(-q.y / R, -1.0, 1.0);          // 1 at the dial's top, -1 at its foot
    vec3 BLUE = vec3(0.62, 0.70, 0.82);
    vec3 RED = vec3(0.92, 0.10, 0.08);

    // --- the floor: a perforated plate, dots on a perspective grid; lit in a pool in front, black toward the horizon
    float dy = max(p.y - 40.0, 1.0);
    float z = 700.0 / dy;
    vec2 g = vec2((p.x - 960.0) * z / 21.0, z * 24.0);
    vec2 ga = g - floor(g + 0.5), gb = g + 0.5 - floor(g + 1.0);
    vec2 e = dot(ga, ga) < dot(gb, gb) ? ga : gb;
    float r = length(e);
    float foot = max(z / 21.0, 16800.0 / (dy * dy));     // cells per px: past ~0.35 the dots fade to their average
    float aa = max(foot, 0.02);
    float dome = clamp((0.30 - r) / aa, 0.0, 1.0);
    float tone = dome * (0.35 + 0.65 * clamp(1.0 - r * r / 0.09, 0.0, 1.0)) * (0.55 + 0.45 * clamp(-e.y / 0.3, -1.0, 1.0)) + (1.0 - dome) * 0.10;
    tone *= 1.0 - 0.6 * exp(-pow((r - 0.335) / 0.03, 2.0)) * (1.0 - clamp(foot * 3.0, 0.0, 1.0));
    tone = mix(tone, 0.2, clamp((foot - 0.2) / 0.3, 0.0, 1.0));
    float yy = clamp((p.y - 40.0) / 680.0, 0.0, 1.0);
    float pool = pow(yy, 1.3) * exp(-pow((p.x - 960.0) / 1056.0, 2.0) * 1.2);
    float lum = tone * (0.045 + 0.38 * pool) * pow(clamp((p.y - 40.0) / 420.0, 0.0, 1.0), 1.6) * 1.25;
    vec3 c = vec3(0.78, 0.84, 0.95) * lum;
    // the dial's shadow straight down
    c *= 1.0 - 0.7 * exp(-max(length(p - C - vec2(0.0, 16.0)) - R, 0.0) / 30.0) * clamp((q.y + 0.3 * R) / (0.6 * R), 0.0, 1.0);
    c *= 1.0 - u_plain;

    // --- the left panel: borderless, its left end a long bow with round corners; bluish, lighter low on the left
    float lt = u_left.y, lb = u_left.z, mid = (lt + lb) * 0.5, half_ = (lb - lt) * 0.5;
    float tt = clamp((p.y - lt) / (lb - lt), 0.0, 1.0);
    float xl = u_left.x - u_left.w * (1.0 - pow((p.y - mid) / half_, 2.0));
    float dl = max(max(xl - p.x, max(lt - p.y, p.y - lb)), p.x - C.x);
    vec2 cn = vec2(u_left.x + 22.0, clamp(p.y, lt + 22.0, lb - 22.0));
    if (p.x < cn.x && abs(p.y - mid) > half_ - 22.0) dl = max(dl, length(p - cn) - 22.0);
    // its shadow on the floor, straight down
    c *= 1.0 - 0.45 * clamp(1.0 - max(dl - 0.0, 0.0) / 12.0, 0.0, 1.0) * step(lb - 4.0, p.y) * step(d, 9999.0) * step(R + 1.0, d);
    float lin = cov(dl) * step(R + 1.0, d);
    if (lin > 0.0) {
        float k = smoothstep(R + 14.0, R + 54.0, d);
        vec3 pc = mix(vec3(0.085, 0.10, 0.14), vec3(0.13, 0.20, 0.30), clamp(tt / 0.62, 0.0, 1.0));
        pc = mix(pc, vec3(0.06, 0.085, 0.12), clamp((tt - 0.62) / 0.38, 0.0, 1.0));
        pc += vec3(0.03, 0.07, 0.12) * exp(-(pow((p.x - u_left.x - 110.0) / 260.0, 2.0) + pow((p.y - C.y - 0.3 * R) / 150.0, 2.0)));
        pc *= 1.0 - 0.45 * clamp((p.x - xl) / 460.0, 0.0, 1.0);
        c = put(c, pc * (1.0 + 0.35 * u_bright), lin * (0.35 + 0.6 * k));
        // the dark ring it ends against at the dial, a fine line at its edge
        c = put(c, vec3(0.012, 0.018, 0.03), lin * clamp(1.0 - (d - R - 34.0) / 16.0, 0.0, 1.0) * 0.92);
        c = put(c, vec3(0.45, 0.52, 0.62), lin * cov(abs(d - R - 40.0) - 0.6) * 0.35);
        // light borders in places: down the bowed end (brightest a little low), along the top and the foot from the left
        float wl = (0.25 + 0.75 * exp(-pow((tt - 0.6) / 0.3, 2.0))) * step(p.x, u_left.x + 30.0);
        float wt = max(cov(abs(p.y - lt) - 0.8) * clamp(1.0 - (p.x - u_left.x) / 300.0, 0.0, 1.0) * 0.55,
                       cov(abs(p.y - lb) - 0.8) * clamp(1.0 - (p.x - u_left.x) / 460.0, 0.0, 1.0) * 0.75);
        c = put(c, BLUE, max(cov(abs(dl + 0.8) - 0.7) * wl, wt) * 0.85);
    }

    // --- the fuel: slanted cells filled amber (a yellow lower edge), a dark track, a slanted yellow stroke at its end
    vec4 F = u_fuel;
    float fy = (p.y - F.y) / 24.0;                      // the track 24 px tall
    if (fy > -0.4 && fy < 1.4 && p.x > F.x - 10.0 && p.x < F.x + F.z + 34.0) {
        float rel = p.x - F.x - 7.0 * (1.0 - fy);
        float inT = step(0.0, rel) * step(rel, F.z) * step(0.0, fy) * step(fy, 1.0);
        c = put(c, vec3(0.10, 0.14, 0.21), inT * 0.9);
        c = put(c, vec3(0.45, 0.52, 0.64), inT * (1.0 - step(1.3, rel) * step(rel, F.z - 1.3) * step(1.3 / 24.0, fy) * step(fy, 1.0 - 1.3 / 24.0)) * 0.7);
        float cell = inT * step(2.6, mod(rel, F.z / 10.0)) * step(rel, F.w * F.z) * step(2.5 / 24.0, fy) * step(fy, 21.5 / 24.0);
        vec3 amb = F.w < 0.12 ? vec3(0.95, 0.16, 0.10) : vec3(0.98, 0.42 + 0.30 * fy, 0.05 + 0.05 * fy);
        c = put(c, amb, cell);
        c = put(c, vec3(1.0, 0.85, 0.2), cell * step(18.0 / 24.0, fy) * 0.8);
        float sx = p.x - (F.x + F.z + 12.0) - 0.55 * (p.y - F.y + 6.0);
        c = put(c, vec3(1.0, 0.86, 0.15), cov(abs(sx) - 1.3) * step(-6.0, p.y - F.y) * step(p.y - F.y, 30.0));
    }

    // --- the HV battery (a plug-in hybrid's charge): a tall recessed track left of the panel, filled from the foot in
    //     cyan with a glow at the top (its battery icon and numbers are layers over it)
    // lying down (u_hvLie): z long and 15 px thick, filled from the left (above the panel while the map shows)
    float hz = u_hv.z;
    vec2 hp = p - u_hv.xy;
    if (u_hvLie > 0.5) hp = vec2(hp.y * 2.0, hz - hp.x);
    if (u_hv.x > 0.0 && hp.x > -2.0 && hp.x < 32.0 && hp.y > -2.0 && hp.y < hz + 12.0) {
        float bd = max(abs(hp.x - 15.0) - 15.0, abs(hp.y - hz * 0.5) - hz * 0.5);
        float pos = 1.0 - hp.y / hz;
        vec3 hcl = mix(vec3(0.008, 0.012, 0.02), vec3(0.32, 0.86, 0.99) * (0.85 + 0.15 * sin(hp.x * 0.1047)),
                       step(pos, u_hv.w) * step(4.0, hp.x) * step(hp.x, 27.0) * step(hp.y, hz - 3.0));
        hcl += vec3(0.2, 0.7, 1.0) * exp(-pow((pos - u_hv.w) * hz / 5.0, 2.0)) * 0.3;
        hcl *= 1.0 - 0.75 * clamp(1.0 - min(hp.y - 3.0, hp.x - 2.0) / 4.0, 0.0, 1.0);
        c *= 1.0 - 0.4 * step(0.0, bd) * step(hz, hp.y) * (1.0 - u_hvLie);
        c = put(c, hcl, cov(bd));
        c = put(c, BLUE * 0.85, cov(abs(bd) - 0.6) * step(15.0, hp.x + max(hp.y - hz + 15.0, 0.0)) * 0.7);
    }

    // --- the right panel: navy glass framed by fine light lines, a darker ring band round the dial, red lines along the
    //     top (from the dial out, fading) and the foot (round the corner and up the right end), the mode's slanted stroke
    float rt = u_right.x, rb = u_right.y;
    float xr = mix(u_right.z, u_right.w, (p.y - rt) / (rb - rt));
    float BAND = R + 36.0;
    if (p.x > C.x && p.y > rt - 20.0 && p.y < rb + 40.0) {
        float inP = step(rt, p.y) * step(p.y, rb) * step(BAND, d) * step(p.x, xr);
        c *= 1.0 - 0.5 * exp(-max(p.y - rb, 0.0) / 10.0) * step(rb, p.y) * step(BAND, d) * step(p.x, xr);
        float tr = clamp((p.y - rt) / (rb - rt), 0.0, 1.0);
        vec3 gc = vec3(0.035 + 0.03 * (1.0 - tr), 0.06 + 0.045 * (1.0 - tr), 0.10 + 0.07 * (1.0 - tr));
        c = put(c, gc * (1.0 + 0.35 * u_bright), inP * 0.82);
        float inB = step(R + 2.0, d) * step(d, BAND) * step(rt, p.y) * step(p.y, rb) * step(C.x + 0.25 * R, p.x);
        c = put(c, vec3(0.02, 0.035, 0.06), inB * 0.7);
        float ok = step(rt, p.y) * step(p.y, rb) * step(C.x + 0.25 * R, p.x);
        c = put(c, vec3(0.55, 0.62, 0.72), (cov(abs(d - BAND) - 0.8) * 0.55 + cov(abs(d - R - 6.0) - 0.8) * 0.25) * ok);
        c = put(c, vec3(0.55, 0.62, 0.72), cov(abs(p.x - xr) - 0.8) * step(rt, p.y) * step(p.y, rb) * 0.45);
        c = put(c, vec3(0.70, 0.76, 0.86), cov(abs(p.y - rt) - 0.7) * step(BAND, d) * step(p.x, xr) * 0.6);
        float yl = rt + 34.0;
        float m = cov(abs(p.y - yl) - 1.1) * step(R + 4.0, d) * clamp((1760.0 - p.x) / 420.0, 0.0, 1.0);
        float m2 = max(cov(abs(p.y - rb + 2.0) - 1.3) * step(R + 4.0, d) * step(p.x, xr - 6.0) * clamp((p.x - C.x - 0.5 * R) / 300.0, 0.0, 1.0),
                       cov(abs(p.x - xr + 4.0) - 1.3) * step(rb - 200.0, p.y) * step(p.y, rb - 2.0) * clamp((p.y - rb + 200.0) / 160.0, 0.0, 1.0));
        c = put(c, RED, max(m, m2));
        c += RED * 0.5 * (exp(-pow((p.y - yl) / 3.5, 2.0)) * step(R + 4.0, d) * clamp((1760.0 - p.x) / 420.0, 0.0, 1.0) * 0.4
                          + exp(-max(p.y - rb, 0.0) / 14.0) * step(rb, p.y) * step(p.x, xr) * clamp((p.x - C.x - 0.5 * R) / 300.0, 0.0, 1.0) * 0.35);
        float tx = C.x + sqrt(max(pow(BAND + 6.0, 2.0) - pow(rt + 18.0 - C.y, 2.0), 0.0)) + 10.0;
        c = put(c, vec3(1.0, 0.70, 0.17), cov(abs((p.x - tx - 2.5) - 0.48 * (p.y - rt - 6.0)) - 2.0) * step(rt + 6.0, p.y) * step(p.y, yl - 6.0));
        // the tyres: a box each out to the side (a bright edge toward the car), a leader to its wheel, the wheel outlined
        // green (fine) or red (low) beside the body
        for (int i = 0; i < 1; i++) {   // one pass: the box in this pixel's quadrant (the four never overlap;
        // drawing all four, all four bars and both boxes per pixel put this layer's loop load at 12505, in
        // Giallo's black-cluster range -- Dec 28 2026)
            float sx_ = p.x < u_car.x ? -1.0 : 1.0, sy_ = p.y < u_car.y ? -1.0 : 1.0;
            int ti = sx_ < 0.0 ? (sy_ < 0.0 ? 0 : 2) : (sy_ < 0.0 ? 1 : 3);
            float st = ti == 0 ? u_tyre.x : ti == 1 ? u_tyre.y : ti == 2 ? u_tyre.z : u_tyre.w;
            vec2 wc = u_car.xy + vec2(sx_ * u_tbox.z, sy_ * u_car.w);
            vec2 bc = vec2(u_car.x + sx_ * u_car.z, wc.y);
            float bd = rbox(p, bc, u_tbox.xy, 6.0);
            c = put(c, vec3(0.03, 0.063, 0.118), cov(bd));
            c = put(c, vec3(0.27, 0.35, 0.47), cov(abs(bd) - 0.6));
            float bx = bc.x - sx_ * (u_tbox.x - 1.0);
            c = put(c, vec3(0.78, 0.82, 0.88), cov(abs(p.x - bx) - 0.8) * step(abs(p.y - bc.y), u_tbox.y - 8.0));
            if (u_tune > 0.5) {                   // the Tuning tiles: a dark track filled to its value, no wheel
                float f = ti == 0 ? u_tuneV.x : ti == 1 ? u_tuneV.y : ti == 2 ? u_tuneV.z : u_tuneV.w;
                vec2 q = (p - bc + vec2(u_tbox.x - 18.0, -u_tbox.y + 36.0)) / vec2(2.0 * u_tbox.x - 36.0, 16.0);
                float inT = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
                c = put(c, mix(vec3(0.01, 0.015, 0.025), ti == 3 ? vec3(1.0, 0.55, 0.2) : vec3(0.86, 0.91, 1.0), step(q.x, f) * step(0.2, q.y) * step(q.y, 0.8)), inT);
                continue;
            }
            c = put(c, vec3(0.47, 0.59, 0.75), cov(abs(p.y - wc.y) - 0.6) * step(min(bx, wc.x - sx_ * 12.0), p.x) * step(p.x, max(bx, wc.x - sx_ * 12.0)));
            vec3 wcol = st > 1.5 ? vec3(0.92, 0.2, 0.16) : st > 0.5 ? vec3(0.31, 0.86, 0.47) : vec3(0.35, 0.38, 0.44);
            c = put(c, wcol, cov(abs(rbox(p, wc, vec2(9.0, 22.0) * u_tbox.w, 5.0)) - 1.0));
        }
    }

    // --- the bars (in the left panel; two under the car while the map shows): recessed tracks (an inset shadow along their top and left, a light lip along the foot and the
    //     right end), a crisp light fill from the left, a blue start, a small red mark at the end
    for (int i = 0; i < 1; i++) {   // one pass: the bar in this pixel's band (four stacked, or two under
        // the car while the map shows -- u_bars[2] is then parked off-screen at y -999)
        int bi = u_bars[2].y < 0.0 ? (p.x < 1564.0 ? 0 : 1)
               : p.y < 267.0 ? 0 : p.y < 353.0 ? 1 : p.y < 439.0 ? 2 : 3;
        vec4 B = bi == 0 ? u_bars[0] : bi == 1 ? u_bars[1] : bi == 2 ? u_bars[2] : u_bars[3];
        vec2 bh = vec2(B.z * 0.5, 13.0), bc = B.xy + bh;
        float bd = rbox(p, bc, bh, 4.0);
        if (bd > 3.0) continue;
        float m = cov(bd);
        vec3 bcol = vec3(0.008, 0.012, 0.02);
        float pos = (p.x - B.x) / B.z;
        float fl = step(pos, B.w) * step(B.y + 4.0, p.y) * step(p.y, B.y + 23.0) * step(B.x + 3.0, p.x);
        bcol = mix(bcol, vec3(0.86, 0.91, 1.0) * (0.95 - 0.2 * clamp((B.y + 9.0 - p.y) / 5.0, 0.0, 1.0)) * clamp(1.0 - (B.w - pos) * 1.2, 0.82, 1.0), fl);
        bcol = mix(bcol, vec3(0.30, 0.50, 1.0), clamp(1.0 - (p.x - B.x) / 40.0, 0.0, 1.0) * 0.55);
        bcol = mix(bcol, vec3(0.85, 0.12, 0.10), step(B.x + B.z - 18.0, p.x) * step(p.x, B.x + B.z - 4.0) * step(B.y + 19.0, p.y) * step(p.y, B.y + 22.0));
        bcol *= 1.0 - 0.75 * clamp(1.0 - min(p.y - B.y - 3.0, p.x - B.x - 2.0) / 4.0, 0.0, 1.0);
        c = put(c, bcol, m);
        c = put(c, BLUE * 0.85, cov(abs(p.y - B.y - 26.0) - 0.7) * step(B.x + 4.0, p.x) * step(p.x, B.x + B.z - 4.0) * 0.75);
        c = put(c, BLUE * 0.85, cov(abs(p.x - B.x - B.z) - 0.6) * step(B.y + 4.0, p.y) * step(p.y, B.y + 22.0) * 0.4);
        c = put(c, vec3(0.0), cov(abs(p.y - B.y) - 0.7) * step(B.x + 4.0, p.x) * step(p.x, B.x + B.z - 4.0) * 0.7);
        // the peak: an amber line across the first bar with a soft glow and a small arrow over it
        if (bi == 0 && u_peak >= 0.0) {
            float px = p.x - B.x - u_peak * B.z, py = p.y - B.y;
            c += vec3(1.0, 0.6, 0.15) * exp(-px * px / 18.0) * step(abs(py - 13.0), 12.0) * 0.4;
            c = put(c, vec3(1.0, 0.73, 0.24), cov(abs(px) - 1.2) * step(abs(py - 13.0), 11.0) + cov(max(abs(px) - (py + 6.0), abs(py + 3.5) - 2.5)));
        }
    }

    // --- the dial
    if (d < R + 10.0) {
        float a = degrees(atan(q.x, -q.y));
        float k = mod(a - u_scale.x + 720.0, 360.0) / u_scale.y * u_scale.z;      // thousands round the scale
        bool onScale = k <= u_scale.z + 0.02;
        float redK = u_scale.w * u_scale.z;
        float pxk = R * radians(u_scale.y) / u_scale.z;                            // px per thousand at the rim
        // the face: black, faintly lighter toward the rim; red or yellow from the inner ring out, lit from above
        float fv = 0.018 + 0.05 * pow(clamp((d / R - 0.5) / 0.5, 0.0, 1.0), 2.0) + u_bright * (0.035 + 0.05 * exp(-pow(d / (0.75 * R), 2.0)));
        vec3 fc = vec3(fv, fv, fv * 1.08);
        vec3 FC = u_dial > 1.5 ? vec3(0.96, 0.74, 0.04) : vec3(0.62, 0.04, 0.03);
        fc = mix(fc, FC * (0.78 + 0.28 * up - 0.18 * clamp((d / R - 0.75) / 0.25, 0.0, 1.0)), step(0.5, u_dial) * clamp(d - 0.5 * R + 0.5, 0.0, 1.0));
        // the shift light: the face warms red over the count-in and glows while it flashes
        fc = mix(fc, vec3(0.75, 0.05, 0.04), (0.18 * u_shift.x * (1.0 - u_shift.y) + 0.5 * u_shift.y) * clamp((d - 0.5 * R) / (0.4 * R), 0.0, 1.0));
        vec3 col = fc;
        // the hub: dark charcoal, recessed (a shadow inside its edge, deepest under its top), a fine grey edge
        float HUB = 0.43 * R;
        col = mix(col, vec3(0.040, 0.043, 0.052) * (1.0 + 0.6 * u_bright), cov(d - HUB));
        col *= 1.0 - pow(clamp(1.0 - (HUB - d) / 34.0, 0.0, 1.0), 1.6) * step(d, HUB) * (0.55 + 0.35 * clamp(up / 0.43, 0.0, 1.0));
        vec3 ink = u_dial > 1.5 ? vec3(0.59, 0.44, 0.04) : u_dial > 0.5 ? vec3(0.37, 0.04, 0.03) : vec3(0.20, 0.21, 0.235);
        col += vec3(0.18 + 0.2 * clamp(up, 0.0, 1.0)) * cov(abs(d - HUB) - 0.6);
        col += vec3(0.9, 0.93, 1.0) * (0.16 + 0.14 * clamp(up, 0.0, 1.0)) * cov(abs(d - 0.5 * R) - 0.6);
        // the guide lines, level and upright through the centre, between the inner ring and the ticks
        float gld = min(abs(q.y), abs(q.x));
        col = mix(col, ink, cov(gld - 0.6) * step(HUB + 2.0, d) * step(d, R - 27.0) * step(-0.5, -q.x * 0.0 + 1.0));
        // the ticks: two fine rings with rungs every 100 rpm between them, a dot on the inner one at each thousand
        vec3 tick = u_dial > 1.5 ? vec3(0.16) : vec3(0.77, 0.78, 0.82);
        vec3 tickR = u_dial > 0.5 && u_dial < 1.5 ? vec3(0.08, 0.016, 0.016) : vec3(0.92, 0.14, 0.12);
        // the red zone fades in from 6500 to 85 % at 7000, to full at the top: almost solid from 7 to 8
        float rz = 0.85 * smoothstep(6.5, 7.0, k) + 0.15 * clamp(k - 7.0, 0.0, 1.0);
        float ro = R - 7.0, ri = R - 26.0;
        float inL = float(onScale) * step(ri, d) * step(d, ro);
        float lit = u_rev.x * step(k, u_tach.w * u_scale.z) * inL;            // the lit ladder: up to the revs
        float lead = clamp(1.0 - (u_tach.w * u_scale.z - k) / 3.0, 0.0, 1.0);
        vec3 tc = mix(tick, tickR, rz) * (1.0 - 0.45 * u_rev.x * (1.0 - lit));     // the unlit ladder dimmer with it
        float rng = min(abs(d - ro) - 0.85, abs(d - ri) - 0.75);
        float rung = abs(fract(k * 10.0 + 0.5) - 0.5) / 10.0 * pxk * (d / R) - 0.75;
        float lad = onScale ? min(rng, max(rung, max(ri - d, d - ro))) : 99.0;
        col = mix(col, tc, cov(lad));
        col = mix(col, tickR, rz * inL * 0.92 * (1.0 - lit));
        // the lit ladder: the band filled in the revs' colour, brightest at the value, a white-hot tip, an orange glow
        // spilling inward; red and bright while the shift light flashes
        vec3 rc = mix(revCol(k / u_scale.z), vec3(1.0, 0.12, 0.08), u_shift.y);
        col = mix(col, rc * (1.0 + 0.6 * u_shift.y), lit * (0.55 + 0.45 * max(lead, u_shift.y)));
        float tipd = (k - u_tach.w * u_scale.z) * pxk * (d / R);
        col += u_rev.x * float(onScale) * (vec3(1.0) * exp(-tipd * tipd / 4.0) * 0.9 * step(ri - 4.0, d) * step(d, ro + 4.0)
               + mix(rc, vec3(1.0, 0.45, 0.12), 0.5) * exp(-max(ri - d, 0.0) / 16.0) * step(d, ri) * step(ri - 60.0, d)
                 * step(k, u_tach.w * u_scale.z) * lead * 0.6);
        // the revs' peak after a pull: a thin bright mark on the ladder, fading out
        float pkd = (k - u_rev.y * u_scale.z) * pxk * (d / R);
        col = mix(col, vec3(1.0, 0.92, 0.85), clamp(1.6 - abs(pkd), 0.0, 1.0) * inL * u_rev.z * u_rev.x);
        col += vec3(1.0, 0.5, 0.2) * exp(-pkd * pkd / 18.0) * inL * u_rev.z * u_rev.x * 0.5;
        float kk = floor(k + 0.5);
        float ak = radians(u_scale.x + u_scale.y * kk / u_scale.z);
        vec2 dot_ = C + ri * vec2(sin(ak), -cos(ak));
        col = mix(col, kk > 7.5 ? tickR : (u_dial > 1.5 ? vec3(0.1) : vec3(0.94, 0.95, 0.97)), cov(length(p - dot_) - 2.6) * step(kk, u_scale.z + 0.01));
        // the shift light on the ladder (needle): the ticks glow red while it flashes
        col = mix(col, vec3(1.0, 0.2, 0.15), cov(lad) * u_shift.y);
        // (the needle and its cap are a layer of their own over the numbers: rneedle)
        // the speed and gear boxes: navy glass (the face through it), round corners at the left, a bright border along
        // the curved right end, dim on the top and left
        for (int i = 0; i < 1; i++) {   // one pass: the box in this pixel's half (speed above, gear below)
            int gi = p.y < C.y + 0.1 * R ? 0 : 1;
            float y0 = C.y + (gi == 0 ? -0.27 : 0.115) * R, y1 = C.y + (gi == 0 ? 0.085 : 0.62) * R;
            float rr = R - (gi == 0 ? 25.0 : 34.0);
            float bd = max(max(C.x - 1.0 - p.x, max(y0 - p.y, p.y - y1)), d - rr);
            vec2 cc = vec2(C.x + 8.0, clamp(p.y, y0 + 9.0, y1 - 9.0));
            if (p.x < cc.x && (p.y < y0 + 9.0 || p.y > y1 - 9.0)) bd = max(bd, length(p - cc) - 9.0);
            float bt = clamp((p.y - y0) / (y1 - y0), 0.0, 1.0);
            vec3 tint = mix(gi == 0 ? vec3(0.06, 0.10, 0.17) : vec3(0.075, 0.11, 0.17), vec3(0.03, 0.055, 0.10), bt);
            tint += vec3(0.6, 0.85, 1.0) * 0.045 * exp(-pow(((p.x - C.x) * 0.35 + (p.y - y0)) / (y1 - y0) - 0.55, 2.0) / 0.048);
            col = mix(col, tint * (1.0 + 0.35 * u_bright), cov(bd) * 0.72);
            float edgeR = cov(abs(d - rr + 1.5) - 1.3) * step(y0 + 2.0, p.y) * step(p.y, y1 - 2.0) * step(C.x, p.x) * (0.35 + 0.65 * clamp(min(p.y - y0, y1 - p.y) / 14.0, 0.0, 1.0));
            // with the lit ladder, the right edges take the revs' colour as they climb
            vec3 ec = mix(vec3(0.80, 0.84, 0.90), revCol(u_tach.w), u_rev.x * smoothstep(0.45, 0.8, u_tach.w));
            col = mix(col, ec, edgeR * (gi == 0 ? 0.95 : 0.9));
            float dim = max(cov(abs(p.y - y0 - 0.6) - 0.6) * 0.55, cov(abs(p.x - C.x + 0.4) - 0.6) * 0.35) * cov(bd);
            col = mix(col, vec3(0.35, 0.42, 0.52), dim * 0.5 * (1.0 - edgeR));
        }
        // the glass over it all: a faint diagonal sheen from the top left, a soft arc under the bezel's top, the lower
        // right a touch darker
        float u_ = (q.x + q.y) / R;
        col *= 1.0 - clamp(u_, 0.0, 1.4) * 0.12;
        col += vec3(0.85, 0.9, 1.0) * (1.0 + 1.2 * u_bright) * (exp(-pow((u_ + 0.55) / 0.22, 2.0)) * 0.055 + exp(-pow((u_ + 0.95) / 0.08, 2.0)) * 0.03);
        // the bezel's shadow inside, deepest under its top
        col *= 1.0 - pow(clamp(1.0 - (R - 4.0 - d) / 16.0, 0.0, 1.0), 2.0) * (0.35 + 0.45 * clamp(up, 0.0, 1.0));
        c = mix(c, col, cov(d - R + 4.0));
        // the bezel: a rounded metal ring lit from above, a bright lip outside, dark inside; red while the light flashes
        float qb = clamp((d - R + 4.0) / 10.0, 0.0, 1.0);
        float crown = sin(qb * 3.14159);
        vec3 metal = vec3(0.92, 0.94, 1.0) * (0.10 + 0.20 * crown + 0.30 * clamp(up, 0.0, 1.0) * crown + 0.06 * up);
        metal = mix(metal, vec3(0.95, 0.15, 0.1) * (0.4 + 0.6 * crown), u_shift.y * 0.8);
        c = mix(c, metal, cov(abs(d - R - 1.0) - 5.0));
        c += vec3(0.10 + 0.35 * clamp(up, 0.0, 1.0)) * cov(abs(d - R - 5.2) - 0.5);
        c *= 1.0 - 0.6 * cov(abs(d - R + 3.4) - 0.5);
    }

    // the map's window: see-through in the left panel (the map is a layer under this one), its left end bowed and round,
    // fading out toward the dial; its lower part a little darker
    float ma = 0.0, mf = 1.0;
    if (u_hole.z > 0.0) {
        // its left end follows the panel's bow, 12 px in (so it keeps the panel's round corners), top and bottom straight
        float hd = max(abs(p.y - u_hole.y - u_hole.w * 0.5) - u_hole.w * 0.5, dl + 12.0);
        ma = cov(hd) * cov(dl) * pow(clamp((d - R - 20.0) / 90.0, 0.0, 1.0), 1.2);
        mf = 1.0 - 0.45 * clamp((p.y - u_hole.y - 0.55 * u_hole.w) / (0.45 * u_hole.w), 0.0, 1.0);
    }
    float al = 1.0 - ma * mf;
    gl_FragColor = vec4(clamp(c, 0.0, 0.965 + 0.035 * u_bright) * (1.0 - ma) / max(al, 0.001), al);
}
`;

const RNEEDLE = `// Vetro's needle on a layer of its own (over the rev counter's numbers): a soft glow along it, its shadow, the blade
// with a bright core, the centre cap; the rest see-through. The layer is the dial's square. highp where the GPU has
// it: the blade's squared length (288 px: 82944) is past mediump's range on the car (fp16, 65504), and drew nothing.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_tach;       // centre x, y (in this layer), radius, revs 0..1
uniform vec2 u_sweep;      // 0 at this angle (deg clockwise from 12 o'clock), sweep deg
uniform vec3 u_col;        // the blade's colour (red; white on the red face)
float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
float segd(vec2 p, vec2 a, vec2 b) { vec2 ba = b - a; float h = clamp(dot(p - a, ba) / dot(ba, ba), 0.0, 1.0); return length(p - a - ba * h); }
void main() {
    vec2 p = v_uv * u_size, C = u_tach.xy;
    float R = u_tach.z, d = length(p - C);
    float an = radians(u_sweep.x + u_sweep.y * u_tach.w);
    vec2 un = vec2(sin(an), -cos(an));
    vec2 n0 = C + un * 0.04 * R, n1 = C + un * (R - 12.0);
    float t = clamp(dot(p - n0, un) / (R - 12.0 - 0.04 * R), 0.0, 1.0);
    float nd = segd(p, n0, n1) - mix(3.5, 1.2, t);
    float sd = segd(p - vec2(4.0), n0, n1) - 3.0;
    // shadow, glow, blade, core
    vec4 o = vec4(0.0, 0.0, 0.0, 0.6 * cov(sd) * step(36.0, d));
    float g = exp(-pow(max(nd, 0.0) / 6.0, 2.0)) * 0.45 * (1.0 - cov(nd));
    o = vec4(mix(o.rgb, u_col, g / max(o.a + g, 0.001)), max(o.a, g));
    o = mix(o, vec4(u_col, 1.0), cov(nd));
    o = mix(o, vec4(mix(u_col, vec3(1.0), 0.45), 1.0), cov(segd(p, n0 + un * 6.0, n1 - un * 8.0) - 0.4) * 0.8);
    // the cap: its shadow, a dark disc lit at the top, a grey edge, a red ring, a dark centre
    o = mix(o, vec4(0.0, 0.0, 0.0, 1.0), 0.6 * cov(length(p - C - vec2(0.0, 5.0)) - 26.0) * step(22.0, d) * (1.0 - o.a));
    float cd = d - 22.0;
    o = mix(o, vec4(vec3(0.07 + 0.12 * clamp(1.0 - length(p - C + vec2(0.0, 6.0)) / 22.0, 0.0, 1.0)), 1.0), cov(cd));
    o = mix(o, vec4(0.47, 0.49, 0.53, 1.0), cov(abs(cd) - 0.7));
    o = mix(o, vec4(0.78, 0.12, 0.09, 1.0), cov(abs(d - 11.0) - 1.0));
    o = mix(o, vec4(0.03, 0.03, 0.03, 1.0), cov(d - 5.0));
    gl_FragColor = o;
}
`;

const HFLOOR = `// The Hexa theme's backdrop in one cluster-render "effect" layer (GLSL ES 1.00), layout made by tools/gen_hexa.py: a
// floor of raised hex tiles seen low (each tile's back edges lit cyan, its front edges in shadow, lit in a pool low in
// the middle), a black well under the rev arc behind the gear and the speed, dark pockets for "RPM x 1000", two thin
// glass plates, and the eight glass gauge panels (cyan frames, an amber or red frame on a warning) with the power,
// torque and fuel bars. The rev arc and all text are layers over it. The Waze map shows through the well (u_hole).
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_pv[24];     // the panels: 8 x 6 corners, two to a vec4 (x, y, x, y), in this layer's px
uniform float u_warn[8];   // per panel: 0 fine (cyan), 1 warning (amber), 2 alarm (red)
uniform vec4 u_bars;       // power, torque, fuel 0..1; w unused
uniform vec4 u_barAt[3];   // the power and torque tick bars' left x, middle y, ticks; the fuel bar's x, y, w, h
uniform vec4 u_arc;        // the rev arc's centre x, y, its inner edge's radius, the well's foot y
uniform vec4 u_hole;       // the map's window while it shows (w 0: none)

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec3 put(vec3 c, vec3 col, float a) { return mix(c, col, clamp(a, 0.0, 1.0)); }
float segd(vec2 p, vec2 a, vec2 b) { vec2 ba = b - a; float h = clamp(dot(p - a, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0); return length(p - a - ba * h); }
// one polygon edge: the distance so far (min) and the inside test (crossings)
void edge(vec2 p, vec2 a, vec2 b, inout float d, inout float s) {
    d = min(d, segd(p, a, b));
    if ((a.y > p.y) != (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) s = -s;
}

void main() {
    vec2 p = v_uv * u_size;
    // --- the floor: raised flat-top hexes on a plane, horizon at y 250
    float dy = max(p.y - 250.0, 1.0);
    float sc = dy / 300.0;
    vec2 F = vec2((p.x - 960.0) / sc, 300000.0 / dy);
    float HR = 96.0;
    float qa = (2.0 / 3.0 * F.x) / HR, ra = (-1.0 / 3.0 * F.x + 0.57735 * F.y) / HR, ya = -qa - ra;
    vec3 rc = floor(vec3(qa, ya, ra) + 0.5), df = abs(rc - vec3(qa, ya, ra));
    if (df.x > df.y && df.x > df.z) rc.x = -rc.y - rc.z; else if (df.y <= df.z) rc.z = -rc.x - rc.y;
    vec2 hp = F - vec2(HR * 1.5 * rc.x, HR * 1.7320508 * (rc.z + rc.x * 0.5));
    float h = HR * 0.8660254;
    float etb = abs(hp.y), esd = 0.866 * abs(hp.x) + 0.5 * abs(hp.y);
    float d = max(etb, esd) - h + 3.8;
    float ny = etb >= esd ? sign(hp.y) : 0.5 * sign(hp.y);
    float dpx = d * sc * (etb >= esd ? 0.45 : 0.926);
    float light = (exp(-pow((p.x - 960.0) / 760.0, 2.0) - pow((p.y - 660.0) / 230.0, 2.0)) * 1.1 + 0.22)
        * pow(clamp((p.y - 372.0) / 110.0, 0.0, 1.0), 1.3) * clamp(1.0 - abs(p.x - 960.0) / 1100.0, 0.25, 1.0);
    float tile = clamp(-dpx / 1.2, 0.0, 1.0);
    float bev = clamp(1.0 + d / 10.0, 0.0, 1.0) * step(d, 0.0);
    float gy = clamp(hp.y / h, -1.0, 1.0);
    vec3 col = vec3(0.047, 0.11, 0.204) * (0.7 + 0.45 * gy);
    col += vec3(0.04, 0.176, 0.353) * exp(-max(h - 3.8 - hp.y, 0.0) * sc / 26.0) * step(0.0, gy);
    col += clamp(ny, 0.0, 1.0) * bev * vec3(0.22, 0.77, 1.29);
    col *= 1.0 - clamp(-ny, 0.0, 1.0) * bev * 0.75;
    float rim = exp(-pow((dpx + 1.2) / 1.3, 2.0)) * step(0.0, ny) * (0.65 + 0.35 * clamp(ny, 0.0, 1.0));
    float rimG = exp(-pow((dpx + 1.2) / 6.0, 2.0)) * step(0.0, ny) * 0.35;
    col += rim * vec3(0.75, 1.35, 1.6) + rimG * vec3(0.2, 0.6, 1.0);
    col = mix(vec3(0.008, 0.024, 0.055), col, tile) * light;
    vec3 sky = vec3(0.016, 0.031, 0.059) + vec3(0.016, 0.055, 0.118) * exp(-pow((p.x - 960.0) / 700.0, 2.0) - pow((p.y - 430.0) / 160.0, 2.0));
    float fb = clamp((p.y - 372.0) / 60.0, 0.0, 1.0);
    vec3 c = (col + sky * 0.35) * fb + sky * (1.0 - fb);

    // --- the black well: inside the arc down past the numbers, behind the speed, and the two pockets
    float rin = length(p - u_arc.xy);
    float inside = clamp((u_arc.z - 6.0 - rin) / 40.0, 0.0, 1.0) * clamp((u_arc.w - p.y) / 70.0, 0.0, 1.0);
    float fade = pow(clamp(1.45 - abs(p.x - 960.0) / 300.0, 0.0, 1.0), 0.7) * (1.0 - 0.75 * clamp((p.y - 535.0) / 100.0, 0.0, 1.0)) * clamp((p.y - 445.0) / 20.0, 0.0, 1.0);
    vec2 pk = vec2(abs(p.x - 960.0) - 292.0, p.y - 517.0);
    float pocket = exp(-pow(pk.x / 170.0, 4.0) - pow(pk.y / 30.0, 4.0));
    c *= 1.0 - clamp(max(max(inside, fade), pocket * 0.95) * 0.97, 0.0, 1.0);

    // the thin glass plates over the pockets: a level lit top edge, a short slant in
    float ax = abs(p.x - 960.0), keep = 0.0;     // keep: the plates and lines stay over the map
    float nm = step(u_hole.z, 0.0);              // 0 while the map shows: the plates and the gear's line step aside
    float xin = 225.0 - (p.y - 469.0) * 40.0 / 18.0;
    if (p.y > 469.0 && p.y < 487.0 && ax > xin && ax < 560.0 - (p.y - 469.0) * 30.0 / 18.0) {
        float f = (p.y - 469.0) / 18.0;
        c = mix(c, mix(vec3(0.118, 0.282, 0.47), vec3(0.02, 0.047, 0.094), f), 0.55 * nm);
        keep = nm;
    }
    c *= 1.0 - 0.6 * nm * exp(-pow((p.y - 493.0) / 8.0, 2.0)) * step(200.0, ax) * step(ax, 540.0);
    float pe = min(segd(vec2(ax, p.y), vec2(225.0, 469.0), vec2(560.0, 469.0)), segd(vec2(ax, p.y), vec2(225.0, 469.0), vec2(185.0, 487.0)) + 0.6);
    c += (vec3(0.67, 0.88, 1.0) * cov(pe - 1.0) * 0.9 + vec3(0.27, 0.67, 1.0) * exp(-pe / 5.0) * 0.35) * nm;
    keep = max(keep, cov(pe - 2.0) * nm);
    // the faint horizon under the gear, the bright bar low in the middle
    float hz = cov(abs(p.y - 462.0) - 0.75) * step(abs(p.x - 960.0), 140.0) * nm;
    c += vec3(0.47, 0.75, 1.0) * hz * 0.43;
    keep = max(keep, hz);
    float bb = segd(p, vec2(620.0, 652.0), vec2(1300.0, 652.0));
    c += vec3(0.67, 0.88, 1.0) * cov(bb - 1.5) + vec3(0.24, 0.63, 1.0) * exp(-bb / 8.0) * 0.6;

    // --- the panels: a soft shadow, the dark glass, a fine inner frame, the glowing frame
    if (abs(p.x - 960.0) > 440.0) {
        bool rt = p.x > 960.0;
        for (int i = 0; i < 4; i++) {
            vec4 a = rt ? u_pv[12 + i * 3] : u_pv[i * 3], b = rt ? u_pv[13 + i * 3] : u_pv[i * 3 + 1], e = rt ? u_pv[14 + i * 3] : u_pv[i * 3 + 2];
            float y0 = min(min(a.y, b.y), e.y), y1 = max(max(a.w, b.w), e.w);
            if (a.x < 0.0 || p.y < y0 - 24.0 || p.y > y1 + 30.0) continue;
            float pd = 1e5, ps = 1.0;
            edge(p, a.xy, a.zw, pd, ps); edge(p, a.zw, b.xy, pd, ps); edge(p, b.xy, b.zw, pd, ps);
            edge(p, b.zw, e.xy, pd, ps); edge(p, e.xy, e.zw, pd, ps); edge(p, e.zw, a.xy, pd, ps);
            pd *= ps;
            // its shadow on the floor under it, the dark glass (lighter at the top), a fine inner frame, the glowing frame
            c *= 1.0 - 0.6 * exp(-max(pd, 0.0) / 10.0) * clamp((p.y - y1 + 10.0) / 10.0, 0.0, 1.0) * step(0.0, pd);
            float f = pow(clamp((p.y - y0) / max(y1 - y0, 1.0), 0.0, 1.0), 0.7);
            c = put(c, mix(vec3(0.059, 0.11, 0.173), vec3(0.016, 0.031, 0.055), f), cov(pd) * 0.92);
            c += vec3(0.35, 0.55, 0.75) * cov(abs(pd + 6.6) - 0.6) * 0.45;
            float wv = rt ? u_warn[4 + i] : u_warn[i];
            vec3 ec = wv > 1.5 ? vec3(1.0, 0.2, 0.16) : wv > 0.5 ? vec3(1.0, 0.59, 0.12) : vec3(0.275, 0.686, 1.0);
            c = put(c, min(ec * 1.3, vec3(1.0)), cov(abs(pd) - 1.1));
            c += ec * exp(-abs(pd) / 5.0) * 0.45;
        }
        // the power and torque tick bars, the fuel bar
        for (int j = 0; j < 2; j++) {
            vec4 B = u_barAt[j];
            float v = j == 0 ? u_bars.x : u_bars.y;
            float t = (p.x - B.x + (p.y - B.y) * 0.17) / 4.8;
            if (t > 0.0 && t < B.z && abs(p.y - B.y) < 6.0 && fract(t) < 0.46)
                c = floor(t) < v * B.z ? vec3(0.275, 0.725, 1.0) : vec3(0.176, 0.243, 0.345);
        }
        vec4 Fb = u_barAt[2];
        float fd = max(abs(p.x - Fb.x - Fb.z * 0.5) - Fb.z * 0.5, abs(p.y - Fb.y - Fb.w * 0.5) - Fb.w * 0.5);
        c = put(c, vec3(0.78, 0.82, 0.88), cov(abs(fd) - 0.75));
        c = put(c, vec3(0.92, 0.157, 0.176), step(p.x, Fb.x + 2.0 + (Fb.z - 4.0) * u_bars.z) * cov(fd + 2.0));
    }

    // the map's window: the well see-through while it shows, its foot fading out
    float ma = 0.0;
    if (u_hole.z > 0.0) ma = clamp((u_arc.z - 24.0 - rin) / 30.0, 0.0, 1.0) * clamp((u_arc.w + 20.0 - p.y) / 40.0, 0.0, 1.0) * (1.0 - keep);
    float al = 1.0 - ma;
    gl_FragColor = vec4(clamp(c, 0.0, 1.0) * (1.0 - ma) / max(al, 0.001), al);
}
`;

const HDASH = `// The Hexa theme's rev arc on a layer of its own (GLSL ES 1.00), layout made by tools/gen_hexa.py: one wide circular
// arc of 23 glass blocks, blue through white to orange and red, lit right up to the needle (the last 700 rpm brighter), each
// block glossy and light outside, a shadow line across its middle, deep inside, a dark gap between blocks; a white scale
// line with ticks inside it, a cyan cap at 0, the needle (two red lines), the peak of the last pull (held, fading), and
// the shift light (every lit block red, glowing). The rest see-through (the backdrop and the map are under it).
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_arc;        // centre x, y (this layer's px), outer radius, band width
uniform vec4 u_ang;        // the arc's ends (deg, counter-clockwise from 3 o'clock): 0 at x, the scale's end at y; thousands
                           // over that span z; drawn to w thousands
uniform vec4 u_rev;        // the last pull's peak 0..1 and its fade 1..0; z unused; w the revs 0..1 of u_ang.z thousands
uniform vec2 u_shift;      // the shift light: count 0..1, flash 0 / 1

vec3 revCol(float k) {
    vec3 c = mix(vec3(0.157, 0.549, 1.0), vec3(0.353, 0.706, 1.0), clamp(k / 2.5, 0.0, 1.0));
    c = mix(c, vec3(0.784, 0.882, 0.961), clamp((k - 2.5) / 1.7, 0.0, 1.0));
    c = mix(c, vec3(0.922), clamp((k - 4.2) / 1.0, 0.0, 1.0));
    c = mix(c, vec3(1.0, 0.745, 0.275), clamp((k - 5.2) / 0.8, 0.0, 1.0));
    c = mix(c, vec3(1.0, 0.431, 0.118), clamp((k - 6.0) / 0.8, 0.0, 1.0));
    c = mix(c, vec3(0.941, 0.118, 0.118), clamp((k - 6.8) / 0.6, 0.0, 1.0));
    return mix(c, vec3(0.824, 0.059, 0.078), clamp((k - 7.4) / 1.6, 0.0, 1.0));
}
float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }

void main() {
    vec2 p = v_uv * u_size;
    vec2 q = p - u_arc.xy;
    float r = length(q), R = u_arc.z, TH = u_arc.w;
    float a = degrees(atan(-q.y, q.x));
    float span = u_ang.x - u_ang.y, Kt = u_ang.z, KE = u_ang.w;
    float k = (u_ang.x - a) / span * Kt;                   // thousands at this angle
    float pxk = radians(span / Kt) * r;                     // px per thousand along the arc here
    float rk = u_rev.w * Kt;
    vec2 un = q / max(r, 1.0);                              // outward
    vec2 tg = vec2(-un.y, un.x);
    vec4 o = vec4(0.0);                                     // premultiplied
    float flash = u_shift.y;

    // the glow of the lit blocks round the band (red while the light flashes)
    float litK = clamp(rk, 0.0, KE);
    float along = max(max(-k, k - litK), 0.0) * pxk;
    float outB = max(max(r - R, R - TH - r), 0.0);
    float gl = exp(-outB / (14.0 + 12.0 * flash)) * exp(-along / 14.0) * step(0.05, litK) * (0.4 + 0.5 * flash);
    vec3 gc = mix(vec3(0.353, 0.667, 1.0), vec3(1.0, 0.157, 0.118), flash);
    o = vec4(gc * gl, gl);

    // the blocks
    float BW = KE / 23.0;
    if (r < R && r > R - TH && k > 0.0 && k < KE) {
        float bi = floor(k / BW), w = fract(k / BW), kc = (bi + 0.5) * BW;
        float u = (R - r) / TH;
        bool on = k <= rk;                                  // lit right up to the needle, part of a block too
        vec3 base = on && flash > 0.5 ? vec3(1.0, 0.157, 0.157) : revCol(k);
        float hi = max(0.0, 1.0 - u / 0.42) * max(0.0, 1.0 - 0.8 * w);
        vec3 col = base * (u < 0.46 ? 1.12 : 0.62 - 0.22 * (u - 0.46) / 0.54) + (1.0 - base) * 0.38 * hi * hi;
        col *= 1.0 - 0.55 * exp(-pow((u - 0.47) / 0.05, 2.0));
        col *= (1.08 - 0.22 * w) * (1.0 - 0.5 * exp(-w / 0.05));
        if (u < 0.045) col = col * 0.45 + 0.55;
        if (u > 0.955) col = col * 0.6 + 0.3;
        if (!on) col *= k >= 6.0 ? 0.735 : 0.42;
        else if (rk - k < 0.7 && flash < 0.5) col = col * 1.22 + 0.07;
        float gapd = min(w, 1.0 - w) * BW * pxk;
        col = mix(vec3(0.008, 0.016, 0.031), clamp(col, 0.0, 1.0), clamp(gapd - 2.25 + 0.5, 0.0, 1.0));
        float ca = clamp(min(R - r, r - R + TH) + 0.5, 0.0, 1.0) * clamp(min(k, KE - k) * pxk - 1.75, 0.0, 1.0);
        o = o * (1.0 - ca) + vec4(col, 1.0) * ca;
    }

    // the scale line and its ticks (every 250 rpm; longer at 500, longest at each thousand), soft blue glow
    float RS = R - TH - 6.0;
    if (k > -0.05 && k < KE + 0.05) {
        float sl = cov(abs(r - RS) - 1.25);
        float kq = k * 4.0, tk = abs(kq - floor(kq + 0.5)) * pxk / 4.0;
        float nk = floor(kq + 0.5);
        float len = mod(nk, 4.0) < 0.5 ? 18.0 : mod(nk, 2.0) < 0.5 ? 9.0 : 5.0;
        float tw = mod(nk, 4.0) < 0.5 ? 1.5 : 1.0;
        float tl = cov(tk - tw) * step(r, RS) * step(RS - len, r);
        float s = max(sl, tl);
        float sg = exp(-abs(r - RS) / 5.0) * 0.25;
        o = o * (1.0 - sg) + vec4(vec3(0.47, 0.706, 1.0) * sg, sg);
        o = o * (1.0 - s) + vec4(vec3(0.92, 0.94, 0.98), 1.0) * s;
    }
    // the cyan cap at 0
    float c0 = abs(k) * pxk;
    float cap = cov(c0 - 2.5) * step(R - TH - 8.0, r) * step(r, R + 4.0);
    float capG = exp(-c0 / 8.0) * exp(-max(max(r - R - 4.0, R - TH - 8.0 - r), 0.0) / 8.0) * 0.8;
    o = o * (1.0 - capG) + vec4(vec3(0.235, 0.745, 1.0) * capG, capG);
    o = o * (1.0 - cap) + vec4(0.59, 0.9, 1.0, 1.0) * cap;
    // the peak of the last pull, held a moment then fading
    if (u_rev.y > 0.0 && u_rev.x > 0.0) {
        float pd = abs(k - u_rev.x * Kt) * pxk;
        float pl = cov(pd - 1.5) * step(R - TH - 2.0, r) * step(r, R + 6.0) * u_rev.y;
        float pg = exp(-pd / 8.0) * exp(-max(max(r - R - 6.0, R - TH - 2.0 - r), 0.0) / 8.0) * 0.6 * u_rev.y;
        o = o * (1.0 - pg) + vec4(vec3(1.0, 0.82, 0.59) * pg, pg);
        o = o * (1.0 - pl) + vec4(1.0, 0.94, 0.86, 1.0) * pl;
    }
    // the needle: two fine red lines across the band, a little past it, glowing
    float nd = (k - rk) * pxk;
    float nl = max(cov(abs(nd - 4.0) - 1.5), cov(abs(nd + 4.0) - 1.5)) * step(RS, r) * step(r, R + 10.0);
    float ng = exp(-abs(nd) / 10.0) * exp(-max(max(r - R - 10.0, RS - r), 0.0) / 10.0) * 0.9;
    o = o * (1.0 - ng) + vec4(vec3(1.0, 0.118, 0.118) * ng, ng);
    o = o * (1.0 - nl) + vec4(1.0, 0.235, 0.216, 1.0) * nl;
    gl_FragColor = vec4(o.rgb / max(o.a, 0.001), clamp(o.a, 0.0, 1.0));
}
`;

const GIBASE = `// The Giallo theme's backdrop in one cluster-render "effect" layer (GLSL ES 1.00), layout made by tools/gen_giallo.py: the
// background (plain, a spotlight, or a spotlight on carbon: u_bg), a housing plate, the two side pods (a lit rim, a dark
// glossy face, the tach's warm light on them), their panels (header bands and gold lines; the right one's gauge bars or
// tyre wheels and the fuel; the left one's progress line and art tile, or Waze's map through it: u_hole), and the tach's
// hood (a flat rim, its glossy wall lit by the face's colour, orange-red while the shift light flashes). The face, its
// numbers and the needle are layers over it.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_geo;     // the tach: centre x, y, face radius, how far the hood's circle sits above the centre
uniform vec4 u_pod;     // the pods: their centres' x from the tach's, y, outer radius, rim width
uniform float u_bg;     // 0 plain, 1 spotlight, 2 spotlight on carbon
uniform vec3 u_face;    // the face's colour (its light on the hood and the pods)
uniform vec2 u_shift;   // the shift light: count 0..1, flash 0 / 1
uniform vec4 u_panel;   // right: 0 tyres, 1 gauges; left: 0 the pod, 1 the whole left side; the right header's middle x, the left's
uniform vec4 u_rows;    // the gauge bars: left x, right x, the first bar's y, the step between them
uniform vec4 u_barV;    // the four bars' values 0..1
uniform vec4 u_barR;    // where each turns red 0..1 (1: never)
uniform vec4 u_fuel;    // the fuel's segments: left x, right x, middle y, level 0..1
uniform vec2 u_fuelL;   // the line over it: left x, right x
uniform vec4 u_car;     // the tyres' car: centre x, y, the wheels' x and y offset
uniform vec4 u_tyre;    // FL, FR, RL, RR: 0 no reading, 1 fine, 2 low
uniform vec4 u_prog;    // the song's progress: left x, right x, y, done 0..1 (< 0: none)
uniform vec4 u_tile;    // the art tile: left x, top y, size
uniform vec4 u_hole;    // Waze's map in the left pod while it shows (w 0: none)
uniform float u_bc;     // BC widget page index (0 now playing, 1 average, 2 trip, 3 map)

const vec3 GOLD = vec3(1.0, 0.737, 0.086);
float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec3 put(vec3 c, vec3 k, float a) { return mix(c, k, clamp(a, 0.0, 1.0)); }
float rbox(vec2 p, vec2 c, vec2 h, float r) { vec2 q = abs(p - c) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }

void main() {
    vec2 p = v_uv * u_size;
    vec2 C = u_geo.xy;
    float RF = u_geo.z, RR = RF + 26.0 + u_geo.w;
    vec2 C2 = C - vec2(0.0, u_geo.w);
    float d = length(p - C), d2 = length(p - C2);
    float up = clamp((C.y - p.y) / max(d, 1.0), -1.0, 1.0), upc = max(up, 0.0);
    float clear = step(RR + 4.0, d2);                 // clear of the tach's rim
    // --- the background
    vec3 c = vec3(0.055, 0.055, 0.063) * (0.75 + 0.35 * clamp(1.0 - p.y / 720.0, 0.0, 1.0));
    if (u_bg > 0.5) {
        float s = exp(-pow((p.x - C.x) / 900.0, 2.0) - pow((p.y - C.y) / 420.0, 2.0));
        c = c * (0.45 + 0.95 * s) + vec3(0.04, 0.04, 0.047) * s;
    }
    if (u_bg > 1.5) {
        vec2 q = p / 6.0, ce = floor(q), fq = fract(q);
        float l = mod(ce.x + ce.y, 4.0) < 2.0 ? 0.62 + 0.38 * sin(3.14159 * fq.y) : 0.32 + 0.22 * sin(3.14159 * fq.x);
        c *= 0.78 + 0.32 * l;
    }
    // --- the housing plate behind the dials
    float PDX = u_pod.x, PY = u_pod.y, PR = u_pod.z, PF = PR - u_pod.w;
    float ht = PY - 0.62 * PR, hb = PY + 0.86 * PR, ax = abs(p.x - C.x);
    float inpl = step(ht, p.y) * step(p.y, hb) * step(ax, PDX);
    c = mix(c, vec3(0.078, 0.078, 0.086) * (0.85 + 0.25 * clamp(1.0 - (p.y - ht) / (hb - ht), 0.0, 1.0)), inpl);
    c = put(c, vec3(0.275, 0.275, 0.29), cov(abs(p.y - ht) - 0.8) * step(ax, PDX) * 0.5);
    c *= 1.0 - 0.45 * inpl * pow(clamp((ax - 0.55 * PDX) / (0.45 * PDX), 0.0, 1.0), 1.5);
    float warm = exp(-max(d - RF - 60.0, 0.0) / 45.0) * step(d, RF + 200.0);
    bool mapOn = u_hole.z > 0.0;
    float ma = 0.0, vis = 1.0;
    // --- the pods: one pass for the side this pixel is on (the pods never overlap:
    // centres 2*PDX apart, radius PR, 2*PDX > 2*(PR+30)). Drawing both pods per
    // pixel doubled this layer's loop load to 10875 and the KOMBI dropped the whole
    // theme to black on switching (owner's G38, Dec 28 2026); one pass halves it.
    for (int i = 0; i < 1; i++) {
        bool right = p.x >= C.x;
        if (!right && u_panel.y > 0.5) continue;
        vec2 q = p - vec2(C.x + (right ? PDX : -PDX), PY);
        float rp = length(q);
        if (rp > PR + 30.0) continue;
        float upp = clamp(-q.y / max(rp, 1.0), -1.0, 1.0);
        c *= 1.0 - 0.6 * clamp(1.0 - (rp - PR) / 24.0, 0.0, 1.0) * step(PR, rp);
        c = put(c, vec3(0.016), cov(abs(rp - PR - 2.5) - 1.2) * inpl * 0.8);
        c = put(c, vec3(0.35, 0.35, 0.376), cov(abs(rp - PR - 5.0) - 0.6) * inpl * (0.3 + 0.4 * max(upp, 0.0)));
        if (rp > PR) continue;
        if (rp > PF) {        // the rim: lit from above, warmed by the tach near it, a light outer edge, a dark inner one
            vec3 rc = vec3(0.133, 0.133, 0.141) * (0.7 + 0.45 * clamp(upp + 0.1, 0.0, 1.0)) * (0.8 + 0.3 * sin((rp - PF) / u_pod.w * 3.14159));
            c = mix(rc, u_face * 0.59, 0.5 * warm);
            c = put(c, vec3(0.51, 0.51, 0.533), cov(abs(rp - PR + 1.2) - 1.0) * (0.25 + 0.6 * pow(clamp(upp + 0.1, 0.0, 1.0), 1.5)));
            c = put(c, vec3(0.024), cov(abs(rp - PF) - 0.9) * 0.8);
            continue;
        }
        // the face: dark, the rim's shadow inward, a soft glass sheen, the tach's light on its edge
        vec3 f = vec3(0.051, 0.051, 0.055) + vec3(0.035, 0.035, 0.039) * clamp(1.0 - rp / PF, 0.0, 1.0);
        float rs = 0.75 * exp(-max(PF - rp, 0.0) / (14.0 + 10.0 * max(upp, 0.0)));
        f *= 1.0 - rs;
        float dg = (q.x + q.y) / PR;
        f += (1.0 - f) * (exp(-pow((dg + 0.6) / 0.3, 2.0)) * 0.06 + exp(-abs(rp - PF + 2.5) / 1.8) * pow(max(upp, 0.0), 2.0) * 0.3);
        f += u_face * 0.47 * 0.35 * exp(-max(d - RF - 60.0, 0.0) / 60.0) * step(d, RF + 220.0) * exp(-max(PF - rp, 0.0) / 30.0);
        if (!right && mapOn) {    // Waze's map shows through, darkened by the rim's shadow
            ma = clamp((d2 - RR - 2.0) / 3.0, 0.0, 1.0);
            vis = (1.0 - rs) * (0.88 + 0.12 * clamp(1.0 - rp / PF, 0.0, 1.0));
            c = f;
            continue;
        }
        // the panel: a header band, its gold line out to the rims; the foot's gold line (left)
        float hx = right ? u_panel.z : u_panel.w, hy0 = PY - 196.0, hy1 = PY - 160.0;
        float t = (p.y - hy0) / 36.0;
        if (t > 0.0 && t < 1.0 && abs(p.x - hx) < 122.0 + 18.0 * t) f = vec3(0.094, 0.094, 0.106);
        f = put(f, vec3(0.353, 0.353, 0.376), cov(abs(p.y - hy0) - 0.5) * step(abs(p.x - hx), 122.0));
        float inF = clear * step(rp, PF - 4.0);
        f = put(f, GOLD, cov(abs(p.y - hy1) - 1.0) * inF);
        if (right) {
            // the fuel: a line over it, ten slanted segments, gold (amber under 25 %, red under 12 %)
            f = put(f, vec3(0.314, 0.314, 0.337), cov(abs(p.y - u_fuel.z + 22.0) - 0.5) * step(u_fuelL.x, p.x) * step(p.x, u_fuelL.y));
            float sw = (u_fuel.y - u_fuel.x) / 10.0, xs = p.x - u_fuel.x + (p.y - u_fuel.z) * 0.21;
            float k = floor(xs / sw), wi = fract(xs / sw) * sw;
            if (k >= 0.0 && k < 10.0 && abs(p.y - u_fuel.z) < 7.0 && wi > 1.5 && wi < sw - 1.5) {
                vec3 fc = u_fuel.w >= 0.25 ? GOLD : u_fuel.w >= 0.12 ? vec3(1.0, 0.55, 0.08) : vec3(0.9, 0.12, 0.1);
                f = (k + 0.5) / 10.0 <= u_fuel.w ? fc : vec3(0.149, 0.149, 0.165);
            }
            if (u_panel.x > 0.5) {
                // the gauges: four slim bars, a graphite track with ticks under it, gold to the value, red at its end
                float bw = u_rows.y - u_rows.x;
                for (int k2 = 0; k2 < 4; k2++) {
                    float by = u_rows.z + float(k2) * u_rows.w;
                    if (abs(p.y - by) > 16.0 || p.x < u_rows.x - 10.0 || p.x > u_rows.y + 10.0) continue;
                    float v = k2 == 0 ? u_barV.x : k2 == 1 ? u_barV.y : k2 == 2 ? u_barV.z : u_barV.w;
                    float rz = k2 == 0 ? u_barR.x : k2 == 1 ? u_barR.y : k2 == 2 ? u_barR.z : u_barR.w;
                    float bd = rbox(p, vec2((u_rows.x + u_rows.y) * 0.5, by), vec2(bw * 0.5, 5.0), 2.0);
                    float tt = (p.x - u_rows.x) / bw;
                    vec3 bc = tt >= rz ? vec3(0.43, 0.07, 0.063) : vec3(0.118, 0.118, 0.129);
                    if (tt <= v) bc = tt > v - 3.0 / bw ? vec3(1.0, 0.886, 0.47) : GOLD;
                    f = put(f, bc, cov(bd));
                    f += vec3(1.0, 0.78, 0.24) * exp(-length(p - vec2(u_rows.x + bw * v, by)) / 6.0) * 0.6 * step(0.005, v);
                    float tk = abs(fract(tt * 10.0 + 0.5) - 0.5) * bw / 10.0;
                    float big = step(abs(fract(tt * 2.0 + 0.5) - 0.5) * bw / 2.0, 1.0);
                    f = put(f, vec3(0.59, 0.59, 0.61), cov(tk - 0.6) * step(by + 8.0, p.y) * step(p.y, by + 11.0 + 3.0 * big) * step(-0.01, tt) * step(tt, 1.01));
                }
            } else {
                // the tyres: each wheel a rounded outline beside the car, glowing green (fine) or red (low)
                for (int k2 = 0; k2 < 4; k2++) {
                    float sx = (k2 == 0 || k2 == 2) ? -1.0 : 1.0, sy = k2 < 2 ? -1.0 : 1.0;
                    float st = k2 == 0 ? u_tyre.x : k2 == 1 ? u_tyre.y : k2 == 2 ? u_tyre.z : u_tyre.w;
                    float wd = rbox(p, u_car.xy + vec2(sx * u_car.z, sy * u_car.w), vec2(7.0, 19.0), 6.0);
                    vec3 wc = st > 1.5 ? vec3(0.95, 0.16, 0.12) : st > 0.5 ? vec3(0.16, 0.86, 0.35) : vec3(0.4, 0.4, 0.43);
                    f += wc * exp(-abs(wd) / 5.0) * 0.5;
                    f = put(f, min(wc * 1.25, vec3(1.0)), cov(abs(wd) - 1.0));
                }
            }
        } else {
            f = put(f, GOLD, cov(abs(p.y - PY - 196.0) - 1.0) * inF);
            // the art tile: graphite, lighter at its top, a fine grey edge
            float td = rbox(p, u_tile.xy + u_tile.z * 0.5, vec2(u_tile.z * 0.5), 10.0);
            f = put(f, vec3(0.102, 0.102, 0.114) + vec3(0.063) * clamp(1.0 - (p.y - u_tile.y) / u_tile.z, 0.0, 1.0), cov(td));
            f = put(f, vec3(0.275, 0.275, 0.3), cov(abs(td) - 0.6));
            // the progress: a slim track, gold to the song's place, a small bright head
            if (u_prog.w >= 0.0) {
                float px = u_prog.x + (u_prog.y - u_prog.x) * u_prog.w;
                float pd = rbox(p, vec2((u_prog.x + u_prog.y) * 0.5, u_prog.z), vec2((u_prog.y - u_prog.x) * 0.5, 2.5), 2.0);
                f = put(f, p.x <= px ? GOLD : vec3(0.157, 0.157, 0.173), cov(pd));
                float hd = length(p - vec2(px, u_prog.z));
                f += vec3(1.0, 0.78, 0.24) * exp(-hd / 6.0) * 0.6;
                f = put(f, vec3(1.0, 0.886, 0.47), cov(hd - 4.5));
            }
        }
        c = f;
    }
    // --- "Left side: Full": everything left of the hood is one panel (the map, or now playing: its header and foot lines,
    // the art tile and the progress), shadowed along the hood with a fine light edge
    if (u_panel.y > 0.5 && p.x < C.x && d2 > RR + 8.0) {
        float e = d2 - RR - 8.0, sh = 1.0 - 0.8 * exp(-e / 22.0);
        vec3 f = vec3(0.063, 0.063, 0.071) * (1.0 - 0.35 * p.y / 660.0);
        if (mapOn) { ma = clamp(e / 2.0, 0.0, 1.0); vis = sh; f = vec3(0.04); }
        else {
            float lx = step(u_prog.x - 40.0, p.x) * step(p.x, u_prog.y + 40.0);
            f = put(f, GOLD, (cov(abs(p.y - u_tile.y + 32.0) - 1.0) + cov(abs(p.y - u_prog.z - 50.0) - 1.0)) * lx);
            float td = rbox(p, u_tile.xy + u_tile.z * 0.5, vec2(u_tile.z * 0.5), 14.0);
            f *= 1.0 - 0.5 * clamp(1.0 - rbox(p - vec2(0.0, 8.0), u_tile.xy + u_tile.z * 0.5, vec2(u_tile.z * 0.5), 14.0) / 16.0, 0.0, 1.0) * step(0.0, td);
            f = put(f, vec3(0.102, 0.102, 0.114) + vec3(0.063) * clamp(1.0 - (p.y - u_tile.y) / u_tile.z, 0.0, 1.0), cov(td));
            f = put(f, vec3(0.275, 0.275, 0.3), cov(abs(td) - 0.6));
            if (u_prog.w >= 0.0) {
                float px = u_prog.x + (u_prog.y - u_prog.x) * u_prog.w;
                float pd = rbox(p, vec2((u_prog.x + u_prog.y) * 0.5, u_prog.z), vec2((u_prog.y - u_prog.x) * 0.5, 3.0), 3.0);
                f = put(f, p.x <= px ? GOLD : vec3(0.157, 0.157, 0.173), cov(pd));
                float hd = length(p - vec2(px, u_prog.z));
                f += vec3(1.0, 0.78, 0.24) * exp(-hd / 6.0) * 0.6;
                f = put(f, vec3(1.0, 0.886, 0.47), cov(hd - 5.5));
            }
            f *= sh;
        }
        c = put(f, vec3(0.5, 0.5, 0.53) * (0.4 + 0.6 * upc), cov(abs(e) - 0.6) * 0.6);
    }
    // --- the tach's hood: its shadow round it, a flat rim, the wall inside lit by the face (orange-red while flashing)
    c *= 1.0 - 0.7 * clamp(1.0 - (d2 - RR) / 26.0, 0.0, 1.0) * step(RR, d2);
    if (d2 <= RR && d > RF) {
        if (d2 > RR - 18.0) {
            c = vec3(0.133, 0.133, 0.141) * (0.85 + 0.35 * clamp(up + 0.2, 0.0, 1.0));
            c += (fract(sin(dot(floor(p * 2.0), vec2(12.9898, 78.233))) * 43758.5) - 0.5) * 0.017;
            c = put(c, vec3(0.51, 0.51, 0.533), cov(abs(d2 - RR + 1.2) - 1.0) * (0.25 + 0.75 * pow(clamp(up + 0.1, 0.0, 1.0), 1.5)));
            c = put(c, vec3(0.035), cov(abs(d2 - RR + 18.0) - 0.9) * 0.7);
        } else {
            float dout = d - RF;
            float wt = clamp(dout / max((RR - 18.0) - d2 + dout, 1.0), 0.0, 1.0);
            vec3 wb = vec3(0.118, 0.11, 0.102) * (0.6 + 0.3 * wt + 0.2 * upc);
            float gl = exp(-pow((dout - (34.0 + 18.0 * upc)) / (16.0 + 14.0 * upc), 2.0)) * (0.25 + 0.75 * pow(upc, 1.1)) * 0.58;
            vec3 am = mix(u_face * 0.55, vec3(0.75, 0.24, 0.07), u_shift.y);
            c = wb * (1.0 - gl) + am * gl;
            c *= 1.0 - 0.8 * exp(-max(dout, 0.0) / 13.0);
            c *= 1.0 - 0.82 * exp(-max(RR - 18.0 - d2, 0.0) / 24.0);
            c += (vec3(0.9) - c) * exp(-pow((dout - 24.0 - 10.0 * upc) / 3.5, 2.0)) * exp(-pow((abs(degrees(atan(p.x - C.x, C.y - p.y))) - 38.0) / 22.0, 2.0)) * 0.22;
        }
    }
    // ---- the BC widget's four page dots, at the foot of the left panel (x 402, gap 10, y 566) ----
    //      u_bc carries the current page; the active dot is gold, the others a dim blue-grey. Hidden on the map page,
    //      where the left panel is cut open for Waze. Drawn into c (opaque) before the premultiplied-alpha output.
    if (u_bc < 2.5 && !mapOn) {
        for (int i = 0; i < 4; i++) {
            float dp = length(p - vec2(402.0 + float(i) * 10.0, 566.0));
            float on = 1.0 - step(0.5, abs(float(i) - u_bc));
            c = mix(c, mix(vec3(0.22, 0.25, 0.33), GOLD, on), cov(dp - 2.4));
        }
    }
    float al = 1.0 - ma * vis;
    gl_FragColor = vec4(clamp(c, 0.0, 1.0) * (1.0 - ma) / max(al, 0.001), al);
}
`;

const GIFACE = `// The Giallo theme's rev counter face (GLSL ES 1.00), layout made by tools/gen_giallo.py: black, a graphite tick ring
// (thin white ticks every 100 rpm, a silver bar each thousand, a red band past 7), a band in the face's colour (u_face:
// yellow, red, silver or gunmetal) over the scale only, backlit, its high end striped toward the zone's colour, a
// see-through black behind the needle (its numbers white there: litBand in tools/gen_giallo.py); a black
// centre, the gear's lit band, the clock's panel at the foot; the hood's shadow, a glass sheen. The shift light brightens
// the red band, then lights the whole ring red. Transparent outside the face (the hood is the backdrop's).
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_tach;    // centre x, y (this layer), face radius, revs 0..1 of the scale
uniform vec4 u_ang;     // 0 at this angle (deg clockwise from 12 o'clock), sweep deg, thousands, 0
uniform vec3 u_face;    // the band's colour
uniform vec3 u_zone;    // its stripes' colour near the top of the scale
uniform vec2 u_shift;   // the shift light: count 0..1, flash 0 / 1

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec3 put(vec3 c, vec3 k, float a) { return mix(c, k, clamp(a, 0.0, 1.0)); }

void main() {
    vec2 p = v_uv * u_size, q = p - u_tach.xy;
    float RF = u_tach.z, d = length(q);
    if (d > RF + 1.0) { gl_FragColor = vec4(0.0); return; }
    float RY0 = RF * 0.528, RY1 = RF * 0.86, RT0 = RF * 0.879;
    float a12 = degrees(atan(q.x, -q.y));
    float ang = mod(a12 - u_ang.x + 720.0, 360.0), f = ang / u_ang.y;
    float up = clamp(-q.y / max(d, 1.0), -1.0, 1.0);
    vec3 c = vec3(0.035, 0.035, 0.039);
    if (d > RT0 + 1.0) c += vec3(0.094, 0.094, 0.106) * (0.4 + 0.6 * clamp((d - RT0) / (RF - RT0), 0.0, 1.0));
    // the band: backlit (brightest mid band), fine grooves, striped toward the zone's colour from 6.7
    vec3 yc = min(u_face * (0.88 + 0.16 * sin(clamp((d - RY0) / (RY1 - RY0), 0.0, 1.0) * 3.14159)), vec3(1.0)) * (0.985 + 0.015 * cos((d - RY0) * 1.2566));
    float zk = clamp((f * u_ang.z - 6.7) / 0.9, 0.0, 1.0) * step(0.0, q.x) * (0.35 + 0.45 * (0.5 + 0.5 * cos((d - RY0) * 0.8976)));
    yc = yc * (1.0 - zk) + u_zone * zk;
    // behind the needle the band goes a see-through black: the face's colour only a dim tint through it
    if ((a12 - u_ang.x) / u_ang.y <= u_tach.w) yc = yc * 0.2 + vec3(0.012);
    c = put(c, yc, cov(max(max(RY0 - d, d - RY1), (abs(a12) - 139.0) * 0.01745 * d)));
    // the centre: lighter at its top, an inner shadow, a grey rim
    if (d < RY0 - 1.0 && q.y < 0.42 * RF) c = (vec3(0.035, 0.035, 0.039) + vec3(0.063, 0.063, 0.07) * pow(clamp(-q.y / RY0, 0.0, 1.0), 1.4)) * (1.0 - 0.7 * exp(-max(RY0 - d, 0.0) / 9.0));
    c *= 1.0 - exp(-max(RF - d, 0.0) / (9.0 + 40.0 * max(up, 0.0))) * (0.5 + 0.42 * max(up, 0.0)) * (d > RY1 ? 1.0 : 0.35);
    c = put(c, vec3(0.235, 0.235, 0.25), cov(abs(d - RY0 + 3.0) - 2.5) * 0.5);
    // the speed's unit lines
    c = put(c, vec3(0.43, 0.43, 0.46), cov(abs(q.y - 0.2 * RF) - 0.5) * step(26.0, abs(q.x)) * step(abs(q.x), 92.0));
    // the gear's band between the band's ends, the clock's panel under it
    if (!(d >= RY0 - 1.0 && d <= RY1 + 1.0 && abs(a12) <= 140.0) && d < RF - 4.0 && abs(q.x) < 0.66 * RF) {
        float bv = clamp(1.0 - (abs(q.y - 0.535 * RF) - 0.0286 * RF) / (0.0234 * RF), 0.0, 1.0);
        c = put(c, vec3(0.408, 0.345, 0.33), bv * (exp(-pow(q.x / (0.36 * RF), 2.0)) * 0.85 + 0.15));
        c *= 1.0 - 0.6 * cov(abs(q.y - 0.587 * RF) - 0.8) * step(abs(q.x), 0.6 * RF);
    }
    float pt = 0.665 * RF, cw = 0.42 * RF;
    float pd = max(max(pt - q.y, abs(q.x) - cw - max(q.y - pt - 14.0, 0.0) * 0.55), d - RF + 6.0);
    if (abs(q.x) > cw - 14.0 && q.y < pt + 14.0) pd = max(length(vec2(max(abs(q.x) - (cw - 14.0), 0.0), max(pt + 14.0 - q.y, 0.0))) - 14.0, d - RF + 6.0);
    c = put(c, vec3(0.094, 0.094, 0.102) * (1.0 - 0.5 * clamp((q.y - pt) / (0.3 * RF), 0.0, 1.0)), cov(pd));
    c = put(c, vec3(0.51, 0.51, 0.533), cov(abs(pd + 1.5) - 0.9) * clamp(1.0 - (q.y - pt) / (0.22 * RF), 0.0, 1.0) * 0.8 * step(d, RF - 7.0));
    // the ticks; past 7 the red band (brighter as the shift light counts in); flashing, the whole ring red
    float on = step(-0.002, f) * step(f, 1.002), per = u_ang.y / u_ang.z, fl = u_shift.y;
    float noz = 1.0 - step(6.95 / u_ang.z, f);
    float m1 = abs(mod(ang + per * 0.5, per) - per * 0.5) * 0.01745 * d;
    float m10 = abs(mod(ang + per * 0.05, per * 0.1) - per * 0.05) * 0.01745 * d;
    float span = step(RF - 21.0, d) * step(d, RF - 4.0) * on * noz;
    c *= 1.0 - 0.6 * cov(m10 - 2.3) * span;
    c = put(c, mix(vec3(0.92, 0.92, 0.933), vec3(1.0, 0.2, 0.16), fl), cov(m10 - 1.3) * step(RF - 20.0, d) * step(d, RF - 5.0) * on * noz);
    float mz = cov(max(RT0 + 2.0 - d, d - RF + 3.0)) * on * noz;
    vec3 sil = (vec3(0.41, 0.42, 0.44) + vec3(0.47, 0.46, 0.45) * clamp(1.0 - pow(m1 / 5.2, 2.0), 0.0, 1.0)) * (0.85 + 0.3 * clamp((d - RT0) / (RF - RT0), 0.0, 1.0));
    c = put(c, mix(sil, vec3(1.0, 0.16, 0.12), fl * 0.75), cov(m1 - 5.2) * mz);
    c = put(c, vec3(0.08), cov(abs(m1 - 5.2) - 0.6) * mz * 0.6);
    c += vec3(0.47, 0.04, 0.02) * fl * step(RT0 + 1.0, d) * step(d, RF - 1.0) * on * 0.55;
    c += mix(vec3(0.78, 0.8, 0.84), vec3(1.0, 0.16, 0.12), fl) * exp(-max(m10 - 1.3, 0.0) / 3.0) * span * (0.08 + 0.25 * fl);
    float zone = (1.0 - noz) * on;
    float rstr = 0.75 + 0.25 * step(1.2, abs(mod(ang + per / 16.0, per / 8.0) - per / 16.0) * 0.01745 * d);
    c = put(c, vec3(1.0, 0.133, 0.118) * rstr, cov(max(abs(d - RF + 12.0) - 6.0, 0.0)) * zone);
    c += vec3(1.0, 0.12, 0.08) * exp(-abs(d - RF + 12.0) / 8.0) * zone * (0.25 + 0.45 * u_shift.x * (1.0 - fl) + 0.6 * fl);
    // the glass: a soft diagonal sheen, a fine light lip under the hood at the top; the seam at the edge
    float dg = (q.x + q.y) / RF;
    c += (1.0 - c) * (exp(-pow((dg + 0.55) / 0.32, 2.0)) * 0.11 + exp(-pow((dg + 1.05) / 0.06, 2.0)) * 0.05 + exp(-abs(d - RF + 2.5) / 1.8) * pow(max(up, 0.0), 2.0) * 0.35);
    c *= 1.0 - 0.85 * cov(abs(d - RF + 0.5) - 1.2);
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), cov(d - RF));
}
`;

const GINEEDLE = `// The Giallo theme's needle on a layer of its own over the numbers (GLSL ES 1.00): from the centre's edge across the band to
// its outer edge, widening, a bright core; the rest see-through.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_tach;    // centre x, y (this layer), face radius, revs 0..1
uniform vec4 u_ang;     // 0 at this angle (deg clockwise from 12), sweep deg
uniform vec3 u_col;     // the needle's colour (red; white on the red face)
float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
void main() {
    vec2 q = v_uv * u_size - u_tach.xy;
    float an = radians(u_ang.x + u_ang.y * u_tach.w);
    vec2 un = vec2(sin(an), -cos(an)), nn = vec2(cos(an), sin(an));
    float r0 = u_tach.z * 0.528 - 2.0, r1 = u_tach.z * 0.86 - 0.5;
    float al = dot(q, un), pe = abs(dot(q, nn));
    float w = 2.6 + 1.4 * clamp((al - r0) / (r1 - r0), 0.0, 1.0);
    vec4 o = vec4(0.0);
    float seg = step(r0, al) * step(al, r1);
    o = mix(o, vec4(u_col, 1.0), cov(pe - w) * seg);
    o.rgb = mix(o.rgb, vec3(1.0, 0.84, 0.75), cov(pe - 0.8) * seg * 0.7);
    gl_FragColor = o;
}
`;

const GIHV = `// Giallo's HV battery gauge ("HV battery gauge" on), its own small layer left of the left pod (GLSL ES 1.00): a dark
// rounded housing with a fine grey edge, a vertical bar of u_segs.x segments filling from the bottom to u_lvl (gold, amber
// under 20 %, red under 10 %), small ticks at the quarters. The bar's box: u_bar (left, top, right, bottom, this layer).
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_bar;
uniform float u_lvl;    // 0..1 (< 0: no reading)
float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
float rbox(vec2 p, vec2 c, vec2 h, float r) { vec2 q = abs(p - c) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
    vec2 p = v_uv * u_size;
    float hd = rbox(p, u_size * 0.5, u_size * 0.5 - 1.0, 14.0);
    vec4 o = vec4(0.063, 0.063, 0.07, 0.92 * cov(hd));
    o.rgb = mix(o.rgb, vec3(0.275, 0.275, 0.3), cov(abs(hd + 0.5) - 0.5));
    float H = u_bar.w - u_bar.y, seg = H / 20.0;
    float k = floor((u_bar.w - p.y) / seg), fy = (u_bar.w - p.y) - k * seg;
    float lv = max(u_lvl, 0.0);
    vec3 on = lv < 0.1 ? vec3(0.9, 0.12, 0.1) : lv < 0.2 ? vec3(1.0, 0.55, 0.08) : vec3(1.0, 0.737, 0.086);
    if (k >= 0.0 && k < 20.0 && p.x >= u_bar.x && p.x <= u_bar.z && fy > 1.5 && fy < seg - 1.5) {
        bool lit = (k + 0.5) / 20.0 <= lv;
        o = vec4(lit ? on * (0.9 + 0.1 * fy / seg) : vec3(0.149, 0.149, 0.165), 1.0);
    }
    // a soft glow round the lit part
    float gx = max(max(u_bar.x - p.x, p.x - u_bar.z), 0.0), gy = max(max(u_bar.w - lv * H - p.y, p.y - u_bar.w), 0.0);
    if (lv > 0.0 && o.a > 0.5 && (gx > 0.0 || gy > 0.0)) o.rgb += on * 0.25 * exp(-length(vec2(gx, gy)) / 4.0);
    float qk = abs(fract((u_bar.w - p.y) / H * 4.0 + 0.5) - 0.5) * H / 4.0;
    float tk = cov(qk - 0.5) * step(u_bar.z + 4.0, p.x) * step(p.x, u_bar.z + 9.0) * step(u_bar.y + 4.0, p.y) * step(p.y, u_bar.w - 4.0);
    o.rgb = mix(o.rgb, vec3(0.59, 0.59, 0.61), tk);
    gl_FragColor = o;
}
`;

const ROBASE = `// The Rosso theme's backdrop in one cluster-render "effect" layer (GLSL ES 1.00), layout made by tools/gen_rosso.py:
// red carbon fibre (or grey, or plain: u_bg) lit toward the screen's sides and foot and brighter with the revs; two
// lens-shaped side panels, each with a dark gap and a deep red outline round it (glowing while the shift light flashes),
// a charcoal face lighter in its middle, a fine light top edge and a faint glass sheen; on the left the separator, the
// art tile and the song's progress, on the right four slim bars (a brick track, red to the value, a white peak tick).
// The tach (its own layer) sits in the dark round the middle.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_geo;     // the tach: centre x, y, the panels' cut radius round it, the dark disc's radius
uniform vec4 u_look;    // background 0 red carbon, 1 grey carbon, 2 plain; its light 0..1 (the revs); the flash 0 / 1; 0
uniform vec4 u_rows;    // the bars: left x, right x, the first bar's y, the step
uniform vec4 u_barV;    // the four bars' values 0..1
uniform vec4 u_barP;    // their peaks 0..1 (< 0: none)
uniform vec4 u_prog;    // the song's progress: left x, right x, y, done 0..1 (< 0: none)
uniform vec4 u_left;    // the left panel's separator y, the art tile's x, y, size

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec3 put(vec3 c, vec3 k, float a) { return mix(c, k, clamp(a, 0.0, 1.0)); }
float smax(float a, float b, float k) { float h = clamp(0.5 - 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) + k * h * (1.0 - h); }
float rbox(vec2 p, vec2 c, vec2 h, float r) { vec2 q = abs(p - c) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
// a panel (the left; the right mirrored): a big rounded box, its top sloping up toward the tach, cut round the tach
float panel(vec2 p) {
    float d = rbox(p, vec2(392.0, 380.0), vec2(330.0, 252.0), 96.0);
    d = smax(d, (205.0 - 0.17 * (p.x - 64.0)) - p.y, 60.0);
    return smax(d, u_geo.z - length(p - u_geo.xy), 26.0);
}
vec3 bar(vec3 f, vec2 p, float x0, float x1, float y, float v, float pk) {
    if (abs(p.y - y) > 16.0 || p.x < x0 - 3.0 || p.x > x1 + 3.0) return f;
    float t = (p.x - x0) / (x1 - x0);
    vec3 c = vec3(0.478, 0.251, 0.243);
    if (t <= v) { float u = t / max(v, 0.01); c = vec3(0.59 + 0.31 * u, 0.04 + 0.086 * u, 0.04 + 0.078 * u); }
    f = put(f, c, cov(max(abs(p.y - y) - 6.0, max(x0 - p.x, p.x - x1))));
    f = put(f, vec3(0.8), cov(abs(p.y - y - 14.0) - 0.5) * step(x0, p.x) * step(p.x, x1) * 0.8);
    if (pk >= 0.0) f = put(f, vec3(1.0), cov(max(abs(p.x - x0 - (x1 - x0) * pk) - 1.5, abs(p.y - y) - 10.0)));
    return f;
}

void main() {
    vec2 p = v_uv * u_size;
    // --- the background: carbon fibre (a 6 px twill, turned 28 deg), lit toward the sides and the foot
    vec2 q = mat2(0.883, 0.469, -0.469, 0.883) * p / 6.0;
    vec2 ce = floor(q), fq = fract(q);
    float on = mod(ce.x + ce.y, 2.0) < 1.0 ? step(fq.y, 0.42) * step(0.08, fq.x) : 0.0;
    vec3 cf = mix(vec3(0.102, 0.016, 0.016), vec3(0.47, 0.086, 0.078), on);
    if (u_look.x > 0.5) cf = vec3(dot(cf, vec3(0.3, 0.59, 0.11))) * 0.55;
    float ex = min(p.x, u_size.x - p.x) / u_size.x;
    float lt = clamp((0.25 + 0.75 * exp(-ex / 0.09) + 0.35 * exp(-(u_size.y - p.y) / 160.0)) * (0.55 + 0.9 * u_look.y), 0.0, 1.0);
    vec3 c = mix(u_look.x > 0.5 ? vec3(0.02) : vec3(0.024, 0.008, 0.008), cf, lt);
    if (u_look.x > 1.5) c = vec3(0.039, 0.035, 0.035);
    float dc = length(p - u_geo.xy);
    c = mix(c, vec3(0.055, 0.051, 0.051), clamp((u_geo.w + 4.0 - dc) / 8.0, 0.0, 1.0));
    // --- the panels
    bool right = p.x > u_geo.x;
    vec2 pp = right ? vec2(2.0 * u_geo.x - p.x, p.y) : p;
    float d = panel(pp);
    if (d < 14.0) {
        // the dark gap round it, a deep red line outside that (a red glow while the shift light flashes)
        float fl = u_look.z;
        c = mix(c, vec3(0.027, 0.02, 0.02), clamp(1.0 - (d - 8.0) / 5.0, 0.0, 1.0));
        c = put(c, mix(vec3(0.353, 0.063, 0.055), vec3(1.0, 0.196, 0.141), fl), cov(abs(d - 9.5) - 0.8) * 0.8);
    }
    if (u_look.z > 0.5 && d > 0.0) c += vec3(1.0, 0.16, 0.11) * exp(-abs(d - 9.5) / 9.0) * 0.55;
    if (d < 0.0) {
        float top = 205.0 - 0.17 * (pp.x - 64.0);
        vec2 mid = vec2(380.0, 330.0);
        vec3 f = vec3(0.094, 0.09, 0.09) + vec3(0.09) * exp(-pow((pp.x - mid.x) / 300.0, 2.0) - pow((p.y - mid.y) / 200.0, 2.0));
        f = mix(f, vec3(0.047, 0.043, 0.043), clamp(1.0 + d / 20.0, 0.0, 1.0) * 0.5);
        // the fine edge, brightest along the top
        f = put(f, vec3(0.667, 0.659, 0.667), cov(abs(d + 0.7) - 0.6) * max(0.18, 1.0 - (p.y - 110.0) / 260.0));
        // the glass: a soft diagonal sheen
        float sx = pp.x - 160.0 + (p.y - top) * 0.55;
        f += vec3(1.0) * 0.035 * exp(-pow(sx / 70.0, 2.0)) * clamp(-d / 30.0, 0.0, 1.0);
        if (!right) {
            f = put(f, vec3(0.8), cov(abs(p.y - u_left.x) - 0.5) * step(u_prog.x, p.x) * step(p.x, u_prog.y) * 0.65);
            float td = rbox(p, u_left.yz + u_left.w * 0.5, vec2(u_left.w * 0.5), 10.0);
            f = put(f, vec3(0.118, 0.114, 0.114), cov(td));
            f = put(f, vec3(0.353, 0.345, 0.353), cov(abs(td) - 0.6));
            if (u_prog.w >= 0.0) f = bar(f, p, u_prog.x, u_prog.y, u_prog.z, u_prog.w, -1.0);
        } else {
            for (int k = 0; k < 4; k++) {
                float y = u_rows.z + float(k) * u_rows.w;
                float v = k == 0 ? u_barV.x : k == 1 ? u_barV.y : k == 2 ? u_barV.z : u_barV.w;
                float pk = k == 0 ? u_barP.x : k == 1 ? u_barP.y : k == 2 ? u_barP.z : u_barP.w;
                f = bar(f, p, u_rows.x, u_rows.y, y, v, pk);
            }
        }
        c = f;
    }
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;

const ROPOD = `// The Rosso theme's rev counter (GLSL ES 1.00): a round pod (a dark edge band under a hard thin light line, a charcoal
// face lighter at its top), two arcs (fuel on the left, coolant on the right: a brick track, lit bright red from the
// bottom, deeper at its start; pulsing red when low on fuel or hot), a fine white line inside each with a tick at its
// foot, a sunk inner disc for the gear with a light rim, a faint glass sheen; round it, in the dark, a glow from under
// its edge from 0 round to the revs (the leading end running white near the shift point, the whole ring flashing red at
// it). Transparent outside the dark ring; the numbers and the gear are layers over it.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_tach;    // centre x, y (this layer), the pod's radius, revs 0..1 of the scale
uniform vec4 u_arcs;    // fuel 0..1, coolant 0..1, warnings: 1 fuel, 2 coolant, 3 both; the pulse 0..1
uniform vec2 u_shift;   // the shift light: count 0..1, flash 0 / 1

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec3 put(vec3 c, vec3 k, float a) { return mix(c, k, clamp(a, 0.0, 1.0)); }

void main() {
    vec2 q = v_uv * u_size - u_tach.xy;
    float R = u_tach.z, r = length(q);
    float a = degrees(atan(q.x, -q.y));          // 0 at 12 o'clock, clockwise
    if (r > R + 66.0) { gl_FragColor = vec4(0.0); return; }
    vec3 c;
    if (r > R) {
        // the glow round the pod, 0 (-135 deg) round to the revs
        float e = -135.0 + 270.0 * u_tach.w, fl = u_shift.y;
        if (fl > 0.5) e = 135.0;
        float s1 = clamp((e + 10.0 - a) / 14.0, 0.0, 1.0), s2 = clamp((a + 149.0) / 14.0, 0.0, 1.0);
        float an = s1 * s1 * (3.0 - 2.0 * s1) * s2 * s2 * (3.0 - 2.0 * s2);
        float lead = 1.0 + 0.8 * exp(-pow((a - e) / 10.0, 2.0));
        float hot = clamp((u_tach.w * 8.0 - 6.6) / 1.4, 0.0, 1.0);
        float v = an * lead * (0.95 * exp(-(r - R) / 18.0) + 0.22 * exp(-(r - R) / 45.0));
        vec3 g = vec3(1.0, 0.275 - 0.157 * hot, 0.157 - 0.098 * hot);
        float w = exp(-pow((a - e) / 12.0, 2.0)) * u_shift.x * (1.0 - fl);
        g += vec3(0.0, 0.667, 0.59) * w; v *= 1.0 + 0.25 * u_shift.x;
        if (fl > 0.5) { g = vec3(1.0, 0.133, 0.094); v = an * (1.6 * exp(-(r - R) / 20.0) + 0.5 * exp(-(r - R) / 50.0)); }
        c = vec3(0.055, 0.051, 0.051) + g * v;
        gl_FragColor = vec4(clamp(c, 0.0, 1.0), clamp((R + 66.0 - r) / 6.0, 0.0, 1.0));
        return;
    }
    // --- the pod: the edge band, the face
    float RB = 0.905 * R, up = clamp(-q.y / R, -1.0, 1.0);
    if (r > RB) c = vec3(0.098, 0.094, 0.094) * (0.85 + 0.25 * max(up, 0.0));
    else c = vec3(0.18, 0.173, 0.173) * (1.0 + 0.16 * exp(-pow(q.x / (0.6 * R), 2.0) - pow((q.y + 0.35 * R) / (0.5 * R), 2.0))
            - 0.12 * pow(r / RB, 3.0) - 0.06 * max(-up, 0.0));
    c = put(c, vec3(0.157 + 0.43 * pow((up + 1.0) * 0.5, 3.0)), cov(abs(r - R + 0.8) - 0.7));
    // --- the arcs: fuel (left), coolant (right), filling from the bottom
    float RA = 0.835 * R, TW = 0.0475 * R, aa = abs(a), side = a < 0.0 ? 0.0 : 1.0;
    float fr = side < 0.5 ? u_arcs.x : u_arcs.y;
    float wn = side < 0.5 ? mod(u_arcs.z, 2.0) : step(1.5, u_arcs.z);
    float t = (132.0 - aa) / 98.0;
    float inA = step(0.0, t) * step(t, 1.0);
    if (abs(r - RA) < TW + 6.0 && inA > 0.0) {
        float lit = step(t, fr);
        vec3 ac = vec3(0.478, 0.251, 0.243);
        if (lit > 0.5) { float u = t / max(fr, 0.01); ac = vec3(0.59 + 0.31 * u, 0.04 + 0.086 * u, 0.04 + 0.078 * u); }
        if (lit > 0.5 && wn > 0.5) ac = mix(ac, vec3(1.0, 0.275, 0.196), 0.5 + 0.5 * u_arcs.w);
        c += vec3(1.0, 0.12, 0.08) * lit * exp(-max(abs(r - RA) - TW, 0.0) / 5.0) * (0.35 + 0.5 * wn * u_arcs.w);
        c = put(c, ac, cov(abs(r - RA) - TW));
    }
    // the fine white line inside each arc, longer at its top, a tick out at its foot
    float RL = 0.762 * R;
    float tl = (132.0 - aa) / 102.0;
    c = put(c, vec3(0.804), cov(abs(r - RL) - 0.7) * step(0.0, tl) * step(tl, 1.0));
    vec2 f0 = vec2(sin(radians(132.0)), -cos(radians(132.0))) * RL, f1 = vec2(sin(radians(136.5)), -cos(radians(136.5))) * (RL + 0.045 * R);
    vec2 qa = vec2(abs(q.x), q.y), ba = f1 - f0;
    float h = clamp(dot(qa - f0, ba) / dot(ba, ba), 0.0, 1.0);
    c = put(c, vec3(0.804), cov(length(qa - f0 - ba * h) - 0.7));
    // --- the inner disc: sunk (a shadow under its rim at the top), a fine light rim strongest at its top
    float RI = 0.51 * R;
    if (r < RI) {
        vec3 dc = vec3(0.157, 0.149, 0.149);
        dc *= 1.0 - 0.55 * exp(-(RI - r) / 9.0) * clamp(-q.y / RI + 0.3, 0.0, 1.0);
        c = dc;
    }
    c = put(c, vec3(0.796, 0.796, 0.808), cov(abs(r - RI) - 0.7) * (0.3 + 0.7 * pow((up + 1.0) * 0.5, 1.6)));
    // --- the glass: a faint diagonal sheen
    float dg = (q.x + q.y) / R;
    c += (1.0 - c) * (0.075 * exp(-pow((dg + 0.55) / 0.3, 2.0)) + 0.03 * exp(-pow((dg + 1.0) / 0.06, 2.0)));
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;

const ROGEAR = `// The Rosso theme's gear in its inner disc (GLSL ES 1.00), drawn from the font's glyph atlas bound to u_font: on a change
// the gear glyph is drawn statically; both clipping and centring stay inside the disc. Transparent round the glyph.
precision highp float;
varying vec2 v_uv;
uniform vec2 u_size;
uniform sampler2D u_font;
uniform vec4 u_atlas;   // its columns, rows, cell w, cell h
uniform vec4 u_gear;    // the old glyph's index, the new one's (< 0: none), progress 0..1, direction (1 up, -1 down)
uniform vec4 u_pen;     // the old glyph's x shift, the new one's; the travel px; the disc's radius
uniform vec4 u_color;

float glyph(vec2 p, float code, float dx, float dy) {
    if (code < 0.0) return 0.0;
    vec2 lp = p - (u_size * 0.5 - u_atlas.zw * 0.5) - vec2(dx, dy);
    if (lp.x < 0.0 || lp.y < 0.0 || lp.x > u_atlas.z || lp.y > u_atlas.w) return 0.0;
    float col = mod(code, u_atlas.x), row = floor(code / u_atlas.x);
    return texture2D(u_font, vec2((col * u_atlas.z + lp.x) / (u_atlas.x * u_atlas.z), (row * u_atlas.w + lp.y) / (u_atlas.y * u_atlas.w))).r;
}
void main() {
    vec2 p = v_uv * u_size;
    float t = u_gear.z, e = t * t * (3.0 - 2.0 * t), D = u_pen.z, s = -u_gear.w;
    float a = 0.0;
    if (t < 1.0) a = max(a, glyph(p, u_gear.x, u_pen.x, s * D * e) * (1.0 - 0.6 * e));
    a = max(a, glyph(p, u_gear.y, u_pen.y, -s * D * (1.0 - e)) * (0.4 + 0.6 * e));
    a *= clamp(u_pen.w - 3.0 - length(p - u_size * 0.5), 0.0, 1.0);
    gl_FragColor = vec4(u_color.rgb, u_color.a * a);
}
`;

const VIBASE = `// The Viaggio theme's backdrop in one cluster-render "effect" layer (GLSL ES 1.00), layout made by tools/gen_viaggio.py:
// Waze's map through the whole panel while it shows (u_hole), darkened toward its edges round the car's arrow (and a
// step more at night), or a dark backdrop while it doesn't; the tach's soft shadow on it; a rounded glass bar for the
// gauges with a fine line of the face's colour along its top. The tach and the words are layers over it.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_geo;     // the tach: centre x, y, its housing's radius; night 0 / 1
uniform vec4 u_hole;    // the map: x, y, w, h while it shows (w 0: none)
uniform vec2 u_aim;     // the car's arrow on the panel (the vignette's middle)
uniform vec4 u_bar;     // the gauges' bar: x0, y0, x1, y1
uniform vec3 u_face;    // the face's colour (the bar's line)

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
float rbox(vec2 p, vec2 c, vec2 h, float r) { vec2 q = abs(p - c) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }

void main() {
    vec2 p = v_uv * u_size;
    float night = u_geo.w;
    bool mapUp = u_hole.z > 0.0;
    bool mapOn = mapUp && p.x >= u_hole.x && p.y >= u_hole.y && p.x <= u_hole.x + u_hole.z && p.y <= u_hole.y + u_hole.w;
    // what lies under the pieces: the map darkened toward its edges (alpha: how dark), or the dark backdrop
    vec3 c = vec3(0.024, 0.027, 0.04);
    float a = 1.0;
    if (mapOn) {
        float dd = pow((p.x - u_aim.x) / 1050.0, 2.0) + pow((p.y - u_aim.y) / 520.0, 2.0);
        a = pow(clamp((dd - 0.12) / 0.9, 0.0, 1.0), 1.3) * 0.82;
        a = a + (1.0 - a) * 0.28 * night;
        // its sides fade into black over 170 px, its top and foot a little
        float e = clamp(min(p.x - u_hole.x, u_hole.x + u_hole.z - p.x) / 170.0, 0.0, 1.0);
        e = e * e * (3.0 - 2.0 * e);
        a = 1.0 - (1.0 - a) * e * (1.0 - 0.35 * clamp((abs(p.y - 300.0) - 230.0) / 130.0, 0.0, 1.0));
    } else if (mapUp) {
        c = vec3(0.024, 0.027, 0.04);
    } else {
        float t = exp(-pow((p.x - 1000.0) / 900.0, 2.0) - pow((p.y - 330.0) / 420.0, 2.0));
        c = vec3(0.039, 0.039, 0.051) + vec3(0.063, 0.063, 0.078) * t;
        c = mix(c, u_face, cov(abs(p.y - 452.0) - 0.5) * step(860.0, p.x) * step(p.x, 1160.0) * 0.8);
    }
    // the tach's shadow (its housing covers the rest)
    float sd = length((p - u_geo.xy - vec2(0.0, 10.0)) * vec2(1.0, 0.92)) - u_geo.z;
    float sh = clamp(1.0 - sd / 34.0, 0.0, 1.0) * 0.85;
    if (mapOn) a = a + (1.0 - a) * sh; else c *= 1.0 - sh;
    // pieces over it: the gauges' glass bar
    vec3 pc = vec3(0.0);
    float pa = 0.0;
    vec2 bh = (u_bar.zw - u_bar.xy) * 0.5;
    float bd = rbox(p, u_bar.xy + bh, bh, bh.y);
    if (bd < 1.0) {
        float t = (p.y - u_bar.y) / (u_bar.w - u_bar.y);
        vec3 g = vec3(0.063 + 0.086 * max(0.0, 1.0 - t * 2.2)) * (1.0 - 0.35 * night);
        g = mix(g, vec3(0.39, 0.39, 0.42), cov(abs(bd + 0.5) - 0.5));
        g = mix(g, u_face, cov(abs(p.y - u_bar.y - 4.0) - 1.0) * step(u_bar.x + 40.0, p.x) * step(p.x, u_bar.z - 40.0) * 0.82);
        pc = g; pa = cov(bd);
    }
    // put the pieces over what lies under them (straight alpha)
    float oa = pa + a * (1.0 - pa);
    vec3 oc = (pc * pa + c * a * (1.0 - pa)) / max(oa, 0.001);
    gl_FragColor = vec4(clamp(oc, 0.0, 1.0), oa);
}
`;

const VITACH = `// The Viaggio theme's rev counter (GLSL ES 1.00): a smoked glass housing with a lit edge, a grey bezel, a black face
// with a band in the face's colour (white, yellow, silver, red or black: u_face; warmer and dimmer at night) and its
// top in the zone's colour, fine white marks, a red arc from 7 to 8, a red needle to the revs, a black middle and the
// foot cut away for the gear. The numbers and the words are layers over it.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_tach;    // centre x, y (this layer), the face's radius, revs 0..1 of 0..8
uniform vec3 u_face;    // the band's colour
uniform vec3 u_zone;    // its top's (6.7..8)
uniform vec4 u_misc;    // night 0 / 1, a white needle 0 / 1 (the red face), 0, 0

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec3 put(vec3 c, vec3 k, float a) { return mix(c, k, clamp(a, 0.0, 1.0)); }

void main() {
    vec2 q = v_uv * u_size - u_tach.xy;
    float R = u_tach.z, r = length(q);
    if (r > R + 33.0) { gl_FragColor = vec4(0.0); return; }
    float a = degrees(atan(q.x, -q.y)), up = clamp(-q.y / max(r, 1.0), -1.0, 1.0);
    vec3 face = u_face, zone = u_zone;
    if (u_misc.x > 0.5) { face *= vec3(0.92, 0.72, 0.5); zone *= vec3(0.9, 0.75, 0.6); }
    vec3 c = vec3(0.086, 0.09, 0.106);                                   // the housing
    c = put(c, vec3(0.275 + 0.59 * pow(max(up, 0.0), 2.0)), cov(abs(r - R - 31.0) - 1.0));
    c = put(c, vec3(0.141, 0.141, 0.157), cov(r - R - 18.0));            // the bezel
    c = put(c, vec3(0.47, 0.47, 0.494), cov(abs(r - R - 18.0) - 1.0));
    if (r < R + 0.5) {
        vec3 f = vec3(0.039, 0.039, 0.043);
        float f8 = (a + 127.0) / 254.0;
        float r0 = R * 0.53, r1 = R * 0.86;
        if (r > r0 && r < r1 && f8 >= 0.0 && f8 <= 1.0) f = f8 < 0.84 ? face : zone;
        // the foot cut away (the gear's place), the middle black
        if (abs(a) > 150.0 && r > r0 - 2.0) f = vec3(0.039, 0.039, 0.043);
        if (r < r0) f = vec3(0.047, 0.047, 0.051);
        // the marks: a long one each thousand, short ones each hundred, to 7
        float m = 254.0 / 80.0, k = (a + 127.0) / m, mk = abs(fract(k + 0.5) - 0.5) * radians(m) * r;
        bool big = abs(mod(floor(k + 0.5), 10.0)) < 0.5;
        if (k > -0.5 && k < 70.5) f = put(f, vec3(0.9, 0.9, 0.918), cov(mk - (big ? 2.0 : 0.5)) * step(R - (big ? 16.0 : 11.0), r) * step(r, R - 4.0));
        // the red arc 7..8
        f = put(f, vec3(0.9, 0.133, 0.11), cov(abs(r - R + 12.0) - 4.0) * step(-127.0 + 254.0 * 7.0 / 8.0, a) * step(a, 127.0));
        // the needle to the revs, over the band
        float na = radians(-127.0 + 254.0 * u_tach.w);
        vec2 nd = vec2(sin(na), -cos(na));
        float al = dot(q, nd), pe = abs(dot(q, vec2(-nd.y, nd.x)));
        f = put(f, mix(vec3(0.784, 0.078, 0.063), vec3(0.96), u_misc.y), cov(pe - 2.0) * step(r0, al) * step(al, r1));
        c = f;
    }
    c = put(c, vec3(0.031), cov(abs(r - R) - 0.8) * 0.8);
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), cov(r - R - 33.0));
}
`;

const RUNWAY = `// The Runway theme in one cluster-render "effect" layer (GLSL ES 1.00): black, two rev bars that lean apart towards
// the driver like a runway in perspective (u_bar: the left bar's outer and inner x at the top and the bottom, rows u_barY
// .x .. .y; the right bar is its mirror about u_barY.z). Each bar, after the Audi-style "runway" view: a thick glossy
// white rail up the outer edge that rounds into the top, an inner rail in one piece per thousand, each topped by a hook
// into the column at its tick, a thin line outside each side (the outer one with a short tick per thousand), the
// numbers 1 .. u_n on the outer part (glyphs from the R8 atlas u_font: u_grid columns x rows, digit 0 at code u_cell.y,
// a cell's width / height u_cell.x), a carbon weave column on the inner part with a tick per thousand across it (the
// scale runs to u_n + 0.5, spaced by PERSP so the near thousands are longer), and the red zone from u_redFrom
// (thousands) under a thick red bar: rails and lines red, red dots in the column, dark red under the number. Lit from
// the far end down to the revs (u_val, thousands): white, the numbers dark (u_ink); the red zone bright red. Then two ring gauges (u_ring: centre, radius, value
// 0..1, lit clockwise from 6 o'clock), two segmented bars (u_mtr: left x, y, width, value) and thin lines (u_line,
// u_nline of them). u_flash 1: the lit part in the shift red. v_uv (0,0) is the top-left; layer px = panel px.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_bar;        // left bar: outer x top, inner x top, outer x bottom, inner x bottom
uniform vec3 u_barY;       // top y, bottom y, the mirror line x
uniform float u_val;       // revs, in thousands
uniform float u_n;         // thousands on the scale
uniform float u_redFrom;   // where the red zone starts, in thousands
uniform float u_flash;
uniform float u_bc;        // BC page (0 now playing, 1 trip, 2 average, 3 map) + 4 while the map shows in the theme
uniform sampler2D u_font;
uniform vec2 u_grid;
uniform vec2 u_cell;
uniform vec4 u_ring[2];
uniform vec4 u_mtr[2];
uniform vec4 u_line[8];
uniform float u_nline;
uniform vec3 u_lit;
uniform vec3 u_off;
uniform vec3 u_frame;
uniform vec3 u_red;
uniform vec3 u_redOff;
uniform vec3 u_trk;
uniform vec3 u_ink;

const float PERSP = 1.9;   // r thousand sits at ((r + LEAD) / (u_n + LEAD + 0.5)) ^ PERSP of the bar (fits the photo's spacing)
const float LEAD = 0.6;
const float SPLIT = 0.58;  // where the carbon column starts, outer edge 0 .. inner edge 1
const float CORNER = 22.0; // the far outer corner's radius, px
const float RAIL = 9.0;    // the white rails' width, px
const float HOOK = 30.0;   // how far a tick's hook reaches in from the inner edge, px
const float OUTLINE = 11.0; // the thin lines outside the bar, px off its sides
const float PI = 3.14159265359;

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
float segd(vec2 p, vec2 a, vec2 b) {
    vec2 ba = b - a;
    float h = clamp(dot(p - a, ba) / max(dot(ba, ba), 0.001), 0.0, 1.0);
    return length(p - a - ba * h);
}

void main() {
    vec2 p = v_uv * u_size;
    vec3 c = vec3(0.0);
    float H = u_barY.y - u_barY.x;
    float E = u_n + LEAD + 0.5;
    // the bars: the right one folded onto the left one (rt 1 on the right). Distances in px: dO from the outer edge,
    // dI from the inner edge (both > 0 inside), dy from the top
    float rt = step(u_barY.z, p.x);
    float px = rt > 0.5 ? 2.0 * u_barY.z - p.x : p.x;
    float t = (p.y - u_barY.x) / H;
    if (t > -0.06 && t < 1.04) {
        float tc = clamp(t, 0.0, 1.0);
        float xo = mix(u_bar.x, u_bar.z, tc), xi = mix(u_bar.y, u_bar.w, tc);
        float dy = p.y - u_barY.x;
        if (dy < CORNER) xo += CORNER - sqrt(max(0.0, CORNER * CORNER - (CORNER - dy) * (CORNER - dy)));
        float w = xi - xo;
        float dO = px - xo, dI = xi - px, dB = u_barY.y - p.y;
        float tv = pow(clamp((u_val + LEAD) / E, 0.0, 1.0), PERSP);
        float tr = pow((u_redFrom + LEAD) / E, PERSP);
        bool red = tc >= tr;
        bool on = tc <= tv && u_val > 0.0;
        vec3 W = red ? u_red : u_frame;                      // the rails and lines: white, red in the red zone
        // the nearest thousand: its row (yk) and distance
        float kf = pow(tc, 1.0 / PERSP) * E - LEAD;
        float k = floor(kf + 0.5);
        float yk = pow((k + LEAD) / E, PERSP) * H;
        float dk = abs(dy - yk);
        bool tick = k >= 1.0 && k <= u_n;
        // outside the bar: a thin line along each side, the outer one with a short tick per thousand
        if (dy > 0.0 && dB > 0.0) {
            c = mix(c, W * 0.6, cov(abs(dO + OUTLINE) - 0.8));
            c = mix(c, W * 0.6, cov(abs(dI + OUTLINE) - 0.8));
            if (tick) c = mix(c, W * 0.7, cov(dk - 0.9) * step(-OUTLINE - 10.0, dO) * step(dO, -3.0));
        }
        if (dO > 0.0 && dI > 0.0 && dy > 0.0 && dB > 0.0) {
            float u = dO / w;                                // 0 outer edge .. 1 inner edge
            bool carbon = u > SPLIT && dI > RAIL;
            vec3 col;
            if (on) {
                vec3 L = u_flash > 0.5 || red ? u_red : u_lit;
                float wv = mod(floor((p.x + p.y) / 6.0) + floor((p.x - p.y) / 6.0), 2.0);
                col = carbon ? L * (0.84 + 0.08 * wv) : L;
            } else if (red) {
                // dark red under the number, the carbon column as bright red dots
                vec2 q = mod(p, 7.0) - 3.5;
                col = carbon ? mix(u_redOff * 0.35, u_red, cov(length(q) - 2.6)) : u_redOff * (0.22 + 0.3 * (1.0 - u));
            } else {
                float wv = mod(floor((p.x + p.y) / 5.0) + floor((p.x - p.y) / 5.0), 2.0);
                col = carbon ? u_off * (0.38 + 0.4 * wv) : vec3(0.02);
            }
            vec3 ink = on ? u_ink : W * 0.62;
            // a tick per thousand: across the carbon column to the inner rail's hook, and a short one at the outer rail
            if (tick) col = mix(col, ink, cov(dk - 0.8) * step(SPLIT - 0.08, u));
            // the number, from the glyph atlas, sized with the bar's width there
            if (tick) {
                float tk = yk / H;
                float wk = mix(u_bar.y - u_bar.x, u_bar.w - u_bar.z, tk);
                float gh = 0.27 * wk, gw = gh * u_cell.x;
                float nx = mix(u_bar.x, u_bar.z, tk) + 0.34 * wk;
                vec2 g = vec2((px - nx) / gw + 0.5, (dy - yk) / gh + 0.5);
                if (rt > 0.5) g.x = 1.0 - g.x;                // the right bar's glyphs read the right way round
                if (g.x > 0.0 && g.x < 1.0 && g.y > 0.0 && g.y < 1.0) {
                    float code = u_cell.y + k;
                    float gc = mod(code, u_grid.x), gr = floor(code / u_grid.x);
                    float gi = texture2D(u_font, vec2((gc + g.x) / u_grid.x, (gr + g.y) / u_grid.y)).r;
                    col = mix(col, on ? u_ink : (red ? u_red : u_frame), gi);
                }
            }
            // the outer rail: a thick glossy white band up the outer edge that rounds into the top bar
            float rail = min(dO, dy);
            float gloss = 0.78 + 0.22 * sin(clamp(rail / RAIL, 0.0, 1.0) * PI);
            col = mix(col, W * gloss, clamp(RAIL - rail + 0.5, 0.0, 1.0));
            // the inner rail: one glossy piece per thousand, each topped by a hook into the carbon column at its tick, with
            // a gap just above it
            float gl = 0.8 + 0.2 * sin(clamp(dI / RAIL, 0.0, 1.0) * PI);
            float seg = clamp(RAIL - dI + 0.5, 0.0, 1.0) * (1.0 - cov(abs(dy - yk + 5.0) - 1.5) * float(dy < yk && tick));
            float hook = tick ? clamp(2.5 - abs(dy - yk - 1.0) + 0.5, 0.0, 1.0) * clamp(HOOK - dI + 0.5, 0.0, 1.0) : 0.0;
            col = mix(col, W * gl, seg);
            col = mix(col, W * 0.95, hook);
            // the red zone's top: a thick red bar across the whole bar
            col = mix(col, u_red, cov(abs(dy - tr * H) - 3.0));
            c = col;
        }
        // the edge: antialias the outer and inner sides against the black
        float edge = min(dO, dI);
        if (edge > -1.0 && edge <= 0.0 && dy > 0.0 && dB > 0.0) c = mix(c, W * 0.8, 0.5 + 0.5 * edge);
    }
    // the ring gauges, after the Audi-style dials: a thick grey band (lit white clockwise from 6 o'clock) with a dark halo
    // outside and a glossy white line along its inside, cut by black radial lines at 3, 9 and 12 o'clock, a red mark at 6
    for (int i = 0; i < 2; i++) {
        vec4 g = u_ring[i];
        if (g.z <= 0.0) continue;
        vec2 d = p - g.xy;
        float r = length(d), R = g.z;
        if (r > R + 17.0 || r < R - 12.0) continue;
        float a = atan(-d.x, d.y);                       // 0 at 6 o'clock, clockwise
        if (a < 0.0) a += 2.0 * PI;
        float on = step(a, g.w * 2.0 * PI) * step(0.001, g.w);
        float fine = mod(floor(p.x / 2.0) + floor(p.y / 2.0), 2.0);
        float halo = clamp(R + 15.0 - r, 0.0, 1.0) * clamp(r - R - 8.0, 0.0, 1.0);
        c = mix(c, vec3(0.13), halo);
        float band = clamp(R + 8.5 - r, 0.0, 1.0) * clamp(r - R + 6.0, 0.0, 1.0);
        float sh = 0.9 + 0.1 * (r - R + 6.0) / 14.5;      // a little lighter towards the outside
        c = mix(c, on > 0.5 ? u_lit * (0.9 + 0.04 * fine) : u_trk * sh * (0.94 + 0.08 * fine), band);
        float rim = cov(abs(r - R + 8.0) - 2.0);
        c = mix(c, u_frame * (0.85 + 0.15 * cov(abs(r - R + 8.0) - 0.8)), rim);
        // the black cuts at 9, 12 and 3 o'clock (a = PI/2, PI, 3 PI/2), across the halo, band and line
        float q = mod(a, PI * 0.5);
        q = min(q, PI * 0.5 - q);
        float cut = cov(q * r - 1.0) * step(0.5, a) * step(a, 2.0 * PI - 0.5) * step(R - 11.0, r) * step(r, R + 15.0);
        c = mix(c, vec3(0.0), cut);
        // the red mark at 6 o'clock
        float a0 = a > PI ? a - 2.0 * PI : a;
        c = mix(c, u_red, cov(abs(a0) * r - 1.8) * step(R - 11.0, r) * step(r, R + 8.5));
    }
    // the segmented bars, 14 segments, 8 px tall
    for (int i = 0; i < 2; i++) {
        vec4 m = u_mtr[i];
        if (m.z <= 0.0 || p.y < m.y || p.y > m.y + 8.0 || p.x < m.x || p.x > m.x + m.z) continue;
        float sw = m.z / 14.0, f = (p.x - m.x) / sw;
        float s = floor(f);
        float in_ = step(f - s, 1.0 - 4.0 / sw);
        c = mix(c, (s + 0.5) / 14.0 <= m.w + 0.001 && m.w > 0.0 ? u_lit : u_trk, in_);
    }
    // the lines
    for (int i = 0; i < 8; i++) {
        if (float(i) >= u_nline) break;
        c = mix(c, u_frame, cov(segd(p, u_line[i].xy, u_line[i].zw) - 1.0));
    }

    // ---- the BC widget's page dots (four), at the foot of the left panel, x 318, gap 8, y 500 ----
    //      u_bc carries the page (+ 4 while the map shows); the active dot is red, the others a
    //      dim blue-grey. Hidden on the map page while the map shows; kept while waiting for it.
    float bcPage = mod(u_bc, 4.0);
    if (bcPage < 2.5 || u_bc < 3.5) {
        for (int i = 0; i < 4; i++) {
            float dx = length(p - vec2(300.0 + float(i) * 8.0, 500.0));
            float on = 1.0 - step(0.5, abs(float(i) - bcPage));
            c = mix(c, mix(vec3(0.28, 0.32, 0.40), u_red, on), cov(dx - 2.3));
        }
    }

    // ---- page 3 — the BC map page: open the whole left black frame to the car's Waze map ----
    //      The window is the rectangle the layout declares (x 30..560, y 112..620), trimmed on the right by the
    //      leaning outer rail of the left bar (x = mix(u_bar.x, u_bar.z, t)). Everything inside it goes see-through
    //      so cluster-render's hosted map (there is a hole on this connection) fills the frame. A 2 px feather keeps
    //      the edge clean. The bright bars, rings and bottom row are all outside, so they stay.
    //      Only while the map actually shows (u_bc >= 4): without hosted video an open frame
    //      shows BMW's own gauges through the theme.
    float alpha = 1.0;
    if (bcPage > 2.5 && u_bc > 3.5) {
        float t = clamp((p.y - u_barY.x) / (u_barY.y - u_barY.x), 0.0, 1.0);
        float rail = mix(u_bar.x, u_bar.z, t) - 4.0;          // just inside the left bar's outer edge
        float inside = step(30.0, p.x) * step(p.x, rail)
                     * step(112.0, p.y) * step(p.y, 620.0);
        // feather the top, bottom and right edges; the far-left panel edge is the panel boundary
        float e = min(min(p.y - 112.0, 620.0 - p.y), rail - p.x);
        alpha = 1.0 - inside * smoothstep(0.0, 2.0, e);
    }
    gl_FragColor = vec4(c, alpha);
}
`;

const MCLASSIC = `// Neskuchno M cluster, ported 1:1 from sargsyanvlad/neskuchno's M look (shaders/bg.glsl wings+road,
// mside.glsl, mgauge.glsl, shift.glsl rail). One whole-panel "effect" layer (GLSL ES 1.00): panel px 1920x720,
// v_uv (0,0) top-left, so p = v_uv * u_size is the panel px. Geometry is the source look's fitted constants,
// colours its palette, hard-coded; only the live values (rpm, fuel, oil, the bars) come as uniforms.
// The lower-left corner arc is a fuel gauge (full at the top, a red low-fuel band at the bottom); the
// lower-right one stays the oil-temperature arc (blue cold end, red hot end). Layer order (z): bg -> mside
// -> mgauge -> shift rail.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;      // 1920 x 720
uniform vec4 u_st;        // rpm frac (-1 none), red start, amber start, shift flash (all 0..1)
uniform vec4 u_gv;        // fuel frac (full at the top -> empty at the bottom), oil frac, fuel low-mark frac, oil hot-mark frac
uniform vec4 u_bars;      // consumption fill, average-speed fill, info alpha, oil warm-mark frac (-1 none)
uniform float u_bc;       // BC widget page index 0..2 (the BC button turns the right wing's page)

const float PI = 3.14159265;
// M palette (THEMES.M)
const vec3 INK  = vec3(0.9725, 0.9725, 0.9725);   // #f8f8f8
const vec3 RED  = vec3(0.9569, 0.0314, 0.0235);   // #f40806
const vec3 AMB  = vec3(0.9569, 0.6588, 0.0196);   // #f4a805
const vec3 BLU  = vec3(0.01, 0.54, 0.89);         // the arc's cold end
const vec3 FIB  = vec3(0.176, 0.169, 0.192);      // the fibre's crest
const vec3 BGF  = vec3(0.043, 0.043, 0.055);      // bg0 #0b0b0e (floor mid), edge fades to black

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
float sstep(float a, float b, float x) { return clamp((x - a) / (b - a), 0.0, 1.0); }
float sdBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void put(inout vec4 a, vec3 c, float k) { k = clamp(k, 0.0, 1.0); a = vec4(mix(a.rgb, c, k), a.a + k - a.a * k); }
vec4 over(vec4 top, vec4 under) {
    float a = top.a + under.a * (1.0 - top.a);
    if (a <= 0.0) return vec4(0.0);
    return vec4((top.rgb * top.a + under.rgb * under.a * (1.0 - top.a)) / a, a);
}
vec4 finP(vec4 a) { return vec4(a.rgb / max(a.a, 0.0001), a.a); }   // premultiplied -> straight

// ---- bg.glsl: the floor, the M wings and the road ----
float ray(float m, float dy, float k, float y0, float y1, float w) {
    return cov(abs(m - k) * dy - w) * sstep(y0 - 6.0, y0 + 12.0, dy + 448.4) * sstep(y1 + 3.0, y1 - 9.0, dy + 448.4);
}
vec3 bgColor(vec2 p) {
    vec2 d = p - vec2(960.0, 330.0);
    vec3 c = mix(BGF, vec3(0.0), clamp(length(d) / 1150.0, 0.0, 1.0));
    c *= 1.0 - 0.55 * clamp((length(p - vec2(960.0, 360.0)) / 1100.0 - 0.55) / 0.45, 0.0, 1.0);   // vignette
    float x = min(p.x, 1920.0 - p.x), e = max(518.0 - x, 0.0);
    float dt = p.y - 126.3 - e * (0.06326 + e * (-0.00044186 + e * 0.000003));
    float yd = p.y - 325.3, xi = 431.7 - 0.166 * yd + 0.67 * (sqrt(yd * yd + 4078.0) - 63.86);
    float k = cov(-dt) * sstep(105.0, 140.0, x) * sstep(605.0, 585.0, p.y) * sstep(xi, xi - 30.0, x);
    c = mix(c, vec3(0.059, 0.082, 0.114) * mix(0.35, 1.0, exp(-dt / 120.0)) * mix(0.5, 1.0, sstep(150.0, 350.0, x)), k * 0.95);
    c += vec3(0.24, 0.28, 0.345) * mix(0.6, 1.0, sstep(200.0, 320.0, x)) * cov(abs(dt - 1.1) - 1.1) * k;
    float dy = max(p.y - 448.4, 1.0), m = (960.0 - x) / dy;
    c = mix(c, vec3(0.118, 0.165, 0.212), sstep(530.0, 590.0, p.y) * step(1.22, m) * step(m, 1.95) * 0.8);
    c += (vec3(0.247, 0.322, 0.369) * ray(m, dy, 1.95, 531.0, 581.0, 1.0) + vec3(0.141, 0.18, 0.22) * ray(m, dy, 1.83, 547.0, 586.0, 0.8)
        + vec3(0.325, 0.404, 0.471) * ray(m, dy, 1.52, 543.0, 608.0, 1.0) + vec3(0.569, 0.663, 0.725) * ray(m, dy, 1.22, 545.0, 633.0, 1.2)
        + vec3(0.81, 1.0, 1.0) * ray(m, dy, 1.08, 543.0, 578.0, 0.9) + vec3(1.0) * ray(m, dy, 1.16, 604.0, 645.0, 1.2));
    return c;
}

// ---- mside.glsl: the two boomerang rev counters ----
const vec4 KR = vec4(493.669, -0.16594, 0.67006, 63.858);   const float ER = 325.28;
const vec4 KI = vec4(577.733, -0.12592, 0.49995, 59.207);   const float EI = 318.37;
const vec4 KF = vec4(1.2371292320, -0.0021362989, 0.0001677419, 0.0225759726);
const float MLEN = 559.346394, INNMAX = 680.0, TOPY = 100.0, CUTY = 614.0, NSTEPS = 8.0;

vec3 edge(vec4 k, float d) {
    float q = sqrt(d * d + k.w * k.w), s = k.y + k.z * d / q, c = inversesqrt(1.0 + s * s);
    return vec3(k.x + k.y * d + k.z * (q - k.w), c, s * c);
}

vec4 boomerangs(vec2 p) {
    float x = mix(p.x, 1920.0 - p.x, step(960.0, p.x)), y = p.y;
    vec3 R = edge(KR, y - ER), I = edge(KI, y - EI);
    I.x = min(I.x, INNMAX);
    float xo = R.x - 3.05, xb = R.x + 3.05;
    float hw = 14.0 + 13.0 * sstep(300.0, 130.0, y);
    if (x > I.x + 8.0 || x < xo - hw - 14.0) return vec4(0.0);
    vec4 acc = vec4(0.0);
    float top = TOPY - 0.11 * (x - 647.0), cut = CUTY, n = NSTEPS;
    float dr = y - ER, qr = sqrt(dr * dr + KR.w * KR.w), t = dr / qr;
    float f = KF.x + KF.y * y + KF.z * qr + KF.w * t;
    float fy = -(KF.y + KF.z * t + KF.w * KR.w * KR.w / (qr * qr * qr));
    float fn = u_st.x, dn = (f - fn) / fy;
    float lit = step(0.0, fn) * step(dn, 0.0), redz = step(u_st.y, f);
    vec3 red = mix(RED, vec3(1.0), u_st.w * 0.6);
    float dH = max(max((xo - hw - x) * R.y, x - I.x - 1.0), max(top - 8.0 - y, y - cut - 24.0));
    put(acc, vec3(0.094, 0.098, 0.114), cov(dH) * 0.96);
    put(acc, vec3(0.15, 0.16, 0.18), cov(abs(dH + 0.8) - 0.6) * step(x, xo));
    put(acc, red * 0.5, redz * exp(-max(xo - x, 0.0) / 6.0) * cov(dH) * step(x, xo + 10.0) * 0.45);
    float dE = max(y - cut, top - y);
    float dB = max(max((xb - x) * R.y, (x - I.x) * I.y), dE);
    float s = clamp((x - xb) / max(I.x - xb, 1.0), 0.0, 1.0);
    float fib = 0.5 + 0.5 * sin(6.2832 * (f * MLEN - (x - R.x) * R.z) / 4.3 + 0.6 * sin((x - xb) * 0.35));
    vec3 c = FIB * mix(0.31, 1.0, fib) * mix(0.62, 0.95, sstep(150.0, 600.0, y)) * (1.0 + 0.15 * s);
    c = mix(c, vec3(0.85, 0.9, 1.0) * (0.15 + 0.3 * exp(dn / 55.0)) * mix(0.62, 1.3, fib) * (1.0 + 0.1 * s), lit);
    put(acc, c, cov(dB));
    put(acc, vec3(0.24, 0.25, 0.28), exp(-max(I.x - x, 0.0) * I.y / 3.0) * cov(dB) * 0.8);
    put(acc, mix(vec3(0.86), vec3(0.2), s), cov(abs(y - top) - 1.0) * cov(max((xo - x) * R.y, (x - I.x) * I.y)));
    float end = cov(max(max((xb - x) * R.y, (x - I.x) * I.y), max(cut - y, y - cut - 9.5)));
    put(acc, vec3(0.08, 0.05, 0.047), end);
    put(acc, RED, end * cov(abs(y - cut - 8.2) - 1.05) * step(xb + 7.0, x));
    float band = cov(max(max((xb + 3.2 - x) * R.y, (x - I.x - 1.8) * I.y), dE)) * step(0.0, fn);
    put(acc, mix(red, vec3(0.92, 0.17, 0.19), step(1.8, dn)), band * cov(abs(dn) - 2.8));
    put(acc, red, band * step(2.8, dn) * 0.9 * exp((2.8 - dn) / 18.5));
    float lane = cov(abs(x - xo - 14.45) - 4.45) * cov(dE);
    put(acc, red, lane * redz);
    put(acc, AMB, lane * step(u_st.z, f) * step((f - u_st.y) / fy, -3.3));
    put(acc, red, cov(abs((f - 1.0) / fy + 1.6) - 1.65) * cov(abs(x - xo - 14.45) - 10.55));
    float kk = floor(f * n + 0.5), dk = (f - kk / n) / fy, W = I.x - xo;
    float tl = mix(0.36, 0.51, (1.0 - mod(kk, 2.0)) * step(0.5, kk)) * W;
    float mm = floor(f * n * 13.0 + 0.5), dm = (f - mm / (n * 13.0)) / fy;
    float below = step(f, u_st.z - 0.006) * cov(dE);
    put(acc, vec3(0.93), cov(abs(dk) - 1.65) * step(xo + 9.7, x) * step(x, xo + tl) * below);
    put(acc, vec3(mix(0.85, 0.94, lit)), cov(abs(dm) - 1.1) * step(0.5, mod(mm, 13.0)) * step(xo + 16.1 - lit, x) * step(x, xo + 24.5 - 3.4 * lit) * below);
    float split = max(lit * step(0.0, fn), redz), inner = step(xo + 3.3, x) * split;
    float dR = max(abs(x - R.x) * R.y - 3.05, max(top - y, y - cut - 11.0));
    put(acc, mix(INK, mix(vec3(0.5), vec3(0.89, 0.8, 0.8), redz), inner), cov(dR));
    put(acc, vec3(0.12), cov(abs(x - xo - 2.75) - 0.55) * split * cov(dR));
    put(acc, vec3(0.93, 0.95, 0.94), cov(abs(x - I.x) * I.y - 1.5) * cov(max(top - y, y - cut - 9.5)));
    return acc;
}

// ---- mgauge.glsl: the corner arcs, the car and the average bars (M part) ----
const vec2 GAC = vec2(121.53, 526.90);
const vec2 GAS = vec2(105.11, 85.23);
const float GN = 2.6211, CPSI = 0.59381843, SPSI = 0.80459908;
const float P0 = 0.5236, PS = 2.2689;
const vec2 CARC = vec2(318.8, 368.7);

void carIcon(inout vec4 acc, vec2 q, float a) {
    put(acc, vec3(0.78, 0.8, 0.84), cov(sdBox(vec2(abs(q.x) - 37.0, abs(q.y - 1.55) - 43.45), vec2(6.5, 15.0), 6.5)) * a);
}

// ---- iDrive widget underline: a fine cool-white rule from x0 to x1 at y, with a small upward
//      hook at the right end (the BMW underline glyph). ticks > 0 adds evenly spaced hanging
//      marks under the rule (the now-playing progress / an average scale). ----
void wline(inout vec4 acc, vec2 p, float x0, float x1, float y, float ticks) {
    float thin = 1.1;
    float rule = cov(abs(p.y - y) - thin)
               * sstep(x0 - 1.0, x0 + 1.0, p.x) * sstep(x1 + 1.0, x1 - 1.0, p.x);
    float hook = cov(abs(p.x - x1) - thin) * step(y - 9.0, p.y) * step(p.y, y + 1.0);
    float glow = exp(-abs(p.y - y) / 2.5) * 0.22
               * sstep(x0, x0 + 6.0, p.x) * sstep(x1, x1 - 6.0, p.x);
    put(acc, INK, rule + hook + glow);
    if (ticks > 0.5) {
        float seg = (p.x - x0) / (x1 - x0) * ticks;
        float at = abs(seg - floor(seg + 0.5));
        float tk = cov(at * (x1 - x0) / ticks - 0.45) * step(y, p.y) * step(p.y, y + 5.0)
                 * step(x0, p.x) * step(p.x, x1);
        put(acc, INK, tk * 0.9);
    }
}

vec4 gauges(vec2 p) {
    float right = step(960.0, p.x);
    vec2 h = vec2(mix(p.x, 1920.0 - p.x, right), p.y);
    if (h.x > 460.0) return vec4(0.0);
    vec4 acc = vec4(0.0);
    vec2 q = h - GAC;
    vec2 r = vec2(q.x * CPSI + q.y * SPSI, q.y * CPSI - q.x * SPSI) / GAS;
    vec2 a = abs(r) + 0.0001, pw = pow(a, vec2(GN));
    float S = pw.x + pw.y, Rr = pow(S, 1.0 / GN);
    float d = (Rr - 1.0) / length(Rr / S * pw / a / GAS);
    // The source's mgauge ran its value from the cold end at the BOTTOM to the hot end at the top; the
    // car's M cluster runs it the other way (the blue cold mark at the top, the red hot end at the
    // bottom), so the angle is flipped about the mid. 1 - (atan - P0)/PS keeps every marker, the
    // needle and the hot mark on the same value just on the mirrored arc.
    float L = length(q) * PS, v = 1.0 - (atan(r.y, r.x) - P0) / PS;
    float val = mix(u_gv.x, u_gv.y, right), on = step(0.0, val), below = on * step(v, val);
    float inA = step(-0.02, v) * step(v, 1.02), tr = cov(abs(d + 11.15) - 3.35) * inA;
    put(acc, vec3(0.22, 0.22, 0.24), cov(abs(d - 10.5) - 0.75) * inA);
    put(acc, INK, cov(abs(d + 1.95) - 1.95) * sstep(-0.05, 0.0, v) * step(v, 1.02));
    put(acc, vec3(0.063, 0.071, 0.078), tr * 0.9);
    put(acc, vec3(0.32), cov(abs(v - floor(v * 16.0 + 0.5) / 16.0) * L - 0.8) * cov(abs(d + 11.15) - 2.0) * inA);
    put(acc, INK, cov(abs(v - floor(v * 4.0 + 0.5) / 4.0) * L - 1.1) * tr);
    put(acc, RED * mix(0.7, 1.0, sstep(-14.5, -3.9, d)), cov(abs(d + 9.2) - 5.3) * step(mix(u_gv.z, u_gv.w, right), v) * inA);   // hot end (right) / low fuel (left)
    put(acc, BLU, cov(abs(d + 4.8) - 2.75) * step(-0.21, v) * step(v, -0.02) * right);                                            // the oil arc's cold end
    put(acc, INK, cov(abs(d + 4.8) - 2.75) * step(-0.21, v) * step(v, -0.02) * (1.0 - right));                                   // the fuel arc's full end
    put(acc, INK, cov(abs(v - u_bars.w) * L - 1.2) * cov(abs(d + 11.15) - 5.0) * right * step(0.0, u_bars.w));
    put(acc, mix(vec3(0.24), vec3(0.91, 0.92, 0.94), below), cov(abs(d + 17.8) - 1.1) * inA);
    put(acc, vec3(0.95), exp((d + 18.9) / 11.0) * step(d, -18.9) * inA * mix(0.06, 0.5, below));
    put(acc, RED, cov(abs(v - val) * L - 3.3) * cov(max(-45.0 - d, d + 1.0)) * on);
    carIcon(acc, h - CARC, (1.0 - right) * u_bars.z);
    // ---- the right wing's iDrive BC widget (the same underline glyph as ID8 Sport), rebuilt from the
    //      owner's real car: three pages turned by the BC button (u_bc = 0 now playing, 1 average, 2 trip).
    //      A fine hooked rule under the heading on the average and trip pages (the average gets a
    //      second scale rule). The now-playing page is a clean title / song / artist stack with NO
    //      rules at all. ----
    float pg = u_bc;
    if (pg > 0.5 && pg < 1.5) {
        wline(acc, p, 1503.2, 1721.0, 272.0, 0.0);                   // average: heading rule
        wline(acc, p, 1503.2, 1721.0, 386.0, 0.0);                   // average: second scale rule
        // live pointers at each value's place: u_bars.x is consumption over 0..20 L/100km,
        // u_bars.y the average speed over 0..100 km/h. The tick labels sit at x 1517 (=0)
        // and x 1707 (=max), so map the fill onto that span.
        if (u_bars.x >= 0.0) {
            float cx = 1517.0 + clamp(u_bars.x, 0.0, 1.0) * 190.0;
            float tip = abs(p.x - cx) * 0.55 + (p.y - 268.0);
            put(acc, INK, cov(tip) * step(266.0, p.y) * step(p.y, 276.0));
            put(acc, INK, cov(abs(p.x - cx) - 1.0) * step(276.0, p.y) * step(p.y, 281.0));
        }
        if (u_bars.y >= 0.0) {
            float cx = 1517.0 + clamp(u_bars.y, 0.0, 1.0) * 190.0;
            float tip = abs(p.x - cx) * 0.55 + (p.y - 382.0);
            put(acc, INK, cov(tip) * step(380.0, p.y) * step(p.y, 390.0));
            put(acc, INK, cov(abs(p.x - cx) - 1.0) * step(390.0, p.y) * step(p.y, 395.0));
        }
    } else if (pg > 1.5) {
        wline(acc, p, 1503.2, 1721.0, 272.0, 0.0);                   // trip: heading rule
    }
    return acc;
}

// ---- shift.glsl: M's rail under the gear (never lit) ----
vec4 rail(vec2 p) {
    vec4 acc = vec4(0.0);
    vec2 m = p - vec2(960.0, 415.4);
    float h = 245.65, ax = abs(m.x);
    vec2 t = vec2(ax - h + 39.6, m.y + 64.2);
    put(acc, vec3(0.65, 0.67, 0.7), cov(max(-t.x, (abs(t.y) * 13.4 + t.x * 10.9 - 146.0) / 17.27)));
    put(acc, vec3(0.36, 0.37, 0.4), cov(abs(m.y + 1.4) - 1.05) * cov(ax - h + 65.5));
    put(acc, vec3(0.165, 0.18, 0.2), cov(abs(m.y - 0.65) - 1.05) * cov(ax - h));
    put(acc, vec3(mix(0.27, 0.52, exp(-m.x * m.x / 30000.0))), cov(abs(m.y - 2.8) - 1.1) * cov(ax - h));
    put(acc, INK, cov(sdBox(vec2(ax - h + 31.1, m.y + 2.55), vec2(31.1, 2.05), 0.6)));
    return acc;
}

void main() {
    vec2 p = v_uv * u_size;
    vec4 acc = vec4(bgColor(p), 1.0);
    acc = over(finP(boomerangs(p)), acc);
    acc = over(finP(gauges(p)), acc);
    acc = over(finP(rail(p)), acc);
    // BC page dots under the right-wing widget (axis x 1612): the active page is red.
    // The now-playing card (pg 0) runs lower — cover / lyric / song / progress bar — so its dots
    // sit below the bar at y=490; the average and trip pages keep the original y=442.
    float dotY = u_bc < 0.5 ? 490.0 : 442.0;
    vec4 dots = vec4(0.0);
    for (int i = 0; i < 3; i++) {
        float dx = length(p - vec2(1612.0 + (float(i) - 1.0) * 12.0, dotY));
        float on = 1.0 - step(0.5, abs(float(i) - u_bc));
        put(dots, mix(vec3(0.28, 0.32, 0.40), RED, on), cov(dx - 2.3));
    }
    acc = over(finP(dots), acc);
    gl_FragColor = acc;
}
`;

const ID8SPORT = `// Neskuchno ID8 SPORT (the look ID8M), ported 1:1 from sargsyanvlad/neskuchno's isport.glsl
// (the six-sided plate, the car, the drive-mode box), isrev.glsl (the slanted rev bar, the coolant / fuel
// segment gauges, the hairline and the power / torque bars) and car.glsl (the four wheels). One whole-panel
// "effect" layer, GLSL ES 1.00: panel px 1920x720, v_uv (0,0) top-left, p = v_uv * u_size. Geometry is the
// source look's fitted constants (IS / IS_PW, scaled 1.12 round [1228.9, 582]), the palette its ID8M colours,
// both hard-coded; only the live values (rpm, limit, shift, coolant, fuel, power, torque, tyres-page flag,
// drive-box width) come as uniforms. Straight-alpha output, premultiplied inside.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;      // 1920 x 720
uniform vec4 u_st;        // rpm frac (-1 none), predicted limit frac, shift cue 0..1, BC page index 0..2 (the dots)
uniform vec4 u_gv;        // coolant fill (whole sevenths, -1 none), fuel fill (whole sevenths, -1 none), car alpha (tyres page), drive-box half width (0: none)
uniform vec4 u_pw;        // power share (-1 none), torque share (-1 none), -, -

const float PI = 3.14159265;
const vec3 INK   = vec3(1.0);                       // #ffffff
const vec3 RED   = vec3(1.0, 0.10196, 0.12157);     // accent #ff1a1f
const vec3 BLU   = vec3(0.30980, 0.62353, 0.94118); // edge light blue (zoneA) #4f9ff0
const vec3 PLATE = vec3(0.00784, 0.09412, 0.17647); // deep blue #02182d
const vec3 WLINE = vec3(0.86, 0.95, 1.0);          // iDrive widget underline: cool white with a blue cast

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
float sstep(float a, float b, float x) { return clamp((x - a) / (b - a), 0.0, 1.0); }
float sdBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void put(inout vec4 a, vec3 c, float k) { k = clamp(k, 0.0, 1.0); a = vec4(mix(a.rgb, c, k), a.a + k - a.a * k); }
vec4 over(vec4 top, vec4 under) {
    float a = top.a + under.a * (1.0 - top.a);
    if (a <= 0.0) return vec4(0.0);
    return vec4((top.rgb * top.a + under.rgb * under.a * (1.0 - top.a)) / a, a);
}
vec4 finP(vec4 a) { return vec4(a.rgb / max(a.a, 0.0001), a.a); }
float hp(vec2 p, vec2 a, vec2 b) { vec2 d = normalize(b - a); return (p.x - a.x) * d.y - (p.y - a.y) * d.x; }
void carIcon(inout vec4 acc, vec2 q, float s, float a) {
    q /= s;
    put(acc, vec3(0.78, 0.8, 0.84), cov(sdBox(vec2(abs(q.x) - 37.0, abs(q.y - 1.55) - 43.45), vec2(6.5, 15.0), 6.5) * s) * a);
}

// ---- iDrive widget underline: a fine cool-white rule from x0 to x1 at y, with a small
//      upward hook at the right end (the BMW underline glyph). ticks > 0 adds evenly spaced
//      little tick marks hanging under the rule, as on the now-playing progress rule. ----
void wline(inout vec4 acc, vec2 p, float x0, float x1, float y, float ticks) {
    float thin = 1.1;
    float rule = cov(abs(p.y - y) - thin)
               * sstep(x0 - 1.0, x0 + 1.0, p.x) * sstep(x1 + 1.0, x1 - 1.0, p.x);
    // the right end hooks upward ~9 px, with a soft pixel of bloom
    float hook = cov(abs(p.x - x1) - thin) * step(y - 9.0, p.y) * step(p.y, y + 1.0);
    float glow = exp(-abs(p.y - y) / 2.5) * 0.22
               * sstep(x0, x0 + 6.0, p.x) * sstep(x1, x1 - 6.0, p.x);
    put(acc, WLINE, rule + hook + glow);
    if (ticks > 0.5) {
        // hanging ticks under the rule at even intervals (now-playing progress)
        float seg = (p.x - x0) / (x1 - x0) * ticks;
        float at = abs(seg - floor(seg + 0.5));
        float tk = cov(at * (x1 - x0) / ticks - 0.45) * step(y, p.y) * step(p.y, y + 5.0)
                 * step(x0, p.x) * step(p.x, x1);
        put(acc, WLINE, tk * 0.9);
    }
}

// ---- isport.glsl: the plate, the red stripe, the car and the drive-mode box ----
vec4 plate(vec2 p) {
    vec4 acc = vec4(0.0);
    // IS.L / IS.R / top / bot / corners, scaled 1.12
    const vec2 L = vec2(47.4120, 382.6400), R = vec2(1311.8920, 308.7200);
    const float TOPY = 106.0, BOTY = 582.0, TL = 217.6520, BL = 224.3720, TR = 1193.1720, BR = 1158.4520;
    const float G1 = 867.2520, G2 = 1289.4920, BANDT = 220.2400, BANDB = 389.3600, STRIPE = 717.1720;
    const vec2 CAR = vec2(330.0, 334.48);
    float k = 0.563, nk = inversesqrt(1.0 + k * k);
    float dA = max(max(TOPY - p.y, p.y - BOTY), max(max(hp(p, L, vec2(TL, TOPY)), hp(p, vec2(TR, TOPY), R)),
        max(hp(p, R, vec2(BR, BOTY)), hp(p, vec2(BL, BOTY), L))));
    float inA = cov(dA), s = p.x + (p.y - TOPY) * k, g1 = (s - G1) * nk, g2 = (s - G2) * nk;
    float og = cov(-min(abs(g1) - 4.5, abs(g2) - 3.0)), lf = step(g1, 0.0);
    float band = step(BANDT, p.y) * step(p.y, BANDB) * step(0.0, g1) * step(g2, 0.0);
    vec2 q = (p - CAR) / 1.12;
    float r = length(q);
    vec3 c = PLATE * mix(0.9 + 0.16 * sin(s * 1.4), 0.48 + 0.8 * exp(-r / 110.0), lf) * mix(1.08, 0.95, sstep(TOPY, BOTY, p.y));
    put(acc, mix(c, vec3(0.004, 0.008, 0.018), band), inA * og * 0.97);
    put(acc, RED * (0.7 + 0.3 * sin(s * 1.6)), sstep(51.5, 15.7, abs(s - STRIPE) * nk) * sstep(602.0, 121.0, p.y) * lf * inA * 0.6);
    put(acc, BLU, cov(abs(dA + 1.0) - 0.8) * 0.85 + exp(-abs(dA) / 4.0) * 0.12);
    put(acc, BLU, cov(min(abs(g1 - 5.2), abs(g2 - 3.6)) - 0.6) * inA * 0.75);
    put(acc, BLU, cov(min(abs(p.y - BANDT), abs(p.y - BANDB)) - 0.7) * step(4.5, g1) * step(g2, -3.0) * inA * 0.8);
    carIcon(acc, q - vec2(0.0, 7.83), 1.4, u_gv.z);
    // the leaning drive-mode box: half height 22 (was 16.5), corner 7; u_gv.w is its live half width.
    vec2 d = vec2(p.x - 116.0 + (p.y - 615.0) * k, p.y - 615.0);
    float bx = sdBox(d, vec2(u_gv.w, 22.0), 7.0);
    put(acc, INK * 0.85, (cov(abs(bx) - 1.0) + exp(-abs(bx) / 3.0) * 0.2) * step(1.0, u_gv.w));
    return acc;
}

// ---- isrev.glsl: the rev bar, the hairline, the gauges and their icons ----
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
vec2 gauge(inout vec4 acc, vec2 p, float gx, float fill, float k, float hot) {
    const float Gfoot = 608.8, Gtop = 432.7, GW = 22.0;
    float h = Gfoot - Gtop, t = (Gfoot - p.y) / h, w = GW, u = p.x - gx - (Gfoot - p.y) * k;
    float d = max(abs(u - w * 0.5) - w * 0.5, abs(t - 0.5) * h - h * 0.5), lit = step(t, fill);
    put(acc, INK * (0.5 + 0.5 * step(w * 0.5, u)) * (0.4 + 0.6 * step(-0.5, fill)), cov(abs(d) - 0.7));
    vec3 c = mix(vec3(0.12), INK * (0.55 + 0.45 * u / w), lit);
    put(acc, mix(c, RED, step(hot, t) * lit), cov(d + 3.0) * step(2.5, fract(t * 7.0) * h / 7.0));
    return (p - vec2(gx + 50.0 * k - 46.0, Gfoot - 50.0)) * 0.8;
}
vec4 revbar(vec2 p) {
    vec4 acc = vec4(0.0);
    vec3 R = RED, ink = INK;
    float k = 0.563, nk = inversesqrt(1.0 + k * k);
    // u is px right of the bar's outer line; s the scale's fraction at this height. Bar foot (1161,626), top y 123, scale 606..150, 8 steps
    float u = p.x - 1161.0 - (626.0 - p.y) * k, H = 606.0 - 150.0, s = (606.0 - p.y) / H, rpm = u_st.x;
    float inY = step(123.0, p.y) * step(p.y, 626.0), lit = step(0.0, rpm) * step(s, rpm), fx = step(24.0, u) * step(u, 156.0) * inY;
    put(acc, R, exp(-abs(u) * nk / 7.0) * 0.45 * inY);
    put(acc, R + vec3(0.0, 0.23, 0.17), cov(abs(u) * nk - 1.1) * inY);
    put(acc, R * 0.8, cov(abs(u - 22.0) * nk - 0.6) * inY);
    put(acc, R * (0.17 + 0.13 * sin(p.y * 1.5 + 2.0 * sin(u * 0.12))), fx * sstep(150.0, 100.0, u) * (1.0 - lit));
    put(acc, mix(R * (0.9 + 0.1 * sin(p.y * 1.7)) + step(u_st.y, s) * vec3(0.0, 0.25, 0.2), vec3(1.0), u_st.z * u_st.z * u_st.z * 0.6), fx * lit);
    put(acc, R, (cov(abs(u - 173.5) * nk - 6.0) + exp(-abs(u - 173.5) * nk / 8.0) * 0.35) * inY);
    float ts = s * 8.0, dk = abs(ts - floor(ts + 0.5)) * H / 8.0;
    put(acc, R, cov(dk - 1.4) * step(134.0, u) * step(u, 158.0) * step(-0.02, s) * step(s, 1.02) * (1.0 - lit));
    put(acc, ink, cov(abs(s - rpm) * H - 3.5) * step(20.0, u) * step(u, 181.0) * step(0.0, rpm) * inY);
    put(acc, R, cov(abs(p.y - 626.0) - 1.2) * step(0.0, u) * step(u, 160.0));
    float yf = abs(p.y - 626.0 - 14.0), yt = abs(p.y - 123.0 + 3.5), xr = 1161.0 + (626.0 - 123.0) * k + 175.0;
    put(acc, R, (cov(yf - 1.0) + exp(-yf / 3.0) * 0.5) * sstep(-8.0, 36.0, u) * sstep(190.0, 140.0, u));
    put(acc, R, (cov(yt - 1.0) + exp(-yt / 3.0) * 0.5) * sstep(xr - 370.0, xr - 150.0, p.x) * step(p.x, xr));
    // the hairline (y 266, x 1614..1833) and the power / torque bars under it (feet 333 / 405)
    float b = step((333.0 + 405.0) * 0.5, p.y), w = u - 262.0, e = 1833.0 - p.x;
    put(acc, ink * mix(max(0.13, step(w, mix(u_pw.x, u_pw.y, b) * (e + w))), 0.4, step(p.y, 266.0 + 9.0)),
        cov(abs(p.y - 266.0) - 0.6) * sstep(1614.0, 1614.0 + 40.0, p.x) * sstep(0.0, 40.0, e)
        + cov(abs(p.y - mix(333.0, 405.0, b)) - 3.0) * step(0.0, w * e) * step(2.5, mod(w, 11.0)));
    // the coolant / fuel segment gauges (gx 1542.7 / 1707.9, foot 608.8, top 432.7), the coolant's hot end at 4/7
    vec2 v = gauge(acc, p, 1542.7, u_gv.x, k, 0.571429), f = gauge(acc, p, 1707.9, u_gv.y, k, 2.0);
    float wy = v.y - 1.5 * sin(v.x * 0.7);
    put(acc, ink, cov(min(sdBox(v + vec2(0.0, 5.0), vec2(2.2, 9.5), 2.2), length(v - vec2(0.0, 6.0)) - 4.2))
        + cov(min(abs(wy - 13.0), abs(wy - 17.5)) - 0.8) * step(abs(v.x), 15.0));
    put(acc, ink, cov(sdBox(f + vec2(3.0, 0.0), vec2(7.0, 11.0), 1.5)) + cov(min(min(seg(f, vec2(4.0, -7.0), vec2(9.0, -4.0)), max(abs(f.x - 9.0), abs(f.y - 1.5) - 5.5)),
        seg(f, vec2(9.0, 7.0), vec2(6.5, 9.5))) - 1.0));
    put(acc, vec3(0.0), cov(sdBox(f + vec2(3.0, 5.0), vec2(4.5, 3.5), 1.0)));
    return acc;
}

// ---- the source's bg layer: a near-black radial wash behind the plate, opaque so the cluster's
//      own blue-grey dials cannot peek through (Neskuchno's ID8M fills 0..652 with this; the black
//      bottom strip is drawn by separate fill widgets, so stop it at y 652). Centre is a faint blue
//      (#010206), falling to black at the edges, with a soft dark vignette and the two side edge rays. ----
vec4 backdrop(vec2 p) {
    vec2 d = p - vec2(960.0, 330.0);
    vec3 c = mix(vec3(0.0048, 0.0095, 0.0238), vec3(0.0), clamp(length(d) / 1150.0, 0.0, 1.0));
    c *= 1.0 - 0.62 * clamp((length(p - vec2(960.0, 360.0)) / 1100.0 - 0.55) / 0.45, 0.0, 1.0);
    float ry = clamp(1.0 - abs(p.y - 360.0) / 210.0, 0.0, 1.0);
    c += vec3(0.498, 0.70, 1.0) * 0.85 * ry * (cov(abs(p.x - 5.5) - 1.5) + cov(abs(p.x - 1914.5) - 1.5));
    return vec4(c, 1.0 - step(652.0, p.y));
}

void main() {
    vec2 p = v_uv * u_size;
    vec4 scene = over(over(finP(revbar(p)), finP(plate(p))), backdrop(p));

    // ---- iDrive widget underlines (the BMW underline glyph), one rule under each label,
    //      drawn per BC page (u_st.w). The widget axis is x=330; its rules run x 185..475. ----
    vec4 wl = vec4(0.0);
    float pg = u_st.w;
    // average (page 1) and trip (page 2): a rule under the heading at y 250.
    // The now-playing page (0) is a clean title / song / artist stack, with no rules at all.
    // Page 3 is the map: no rules here; the left pentagon is cut out below so Waze shows through.
    if (pg > 0.5 && pg < 2.5) wline(wl, p, 185.0, 475.0, 250.0, 0.0);
    // page 1 (average): a second rule under the km/h label at y 358
    if (pg > 0.5 && pg < 1.5) {
        wline(wl, p, 185.0, 475.0, 358.0, 0.0);
        // live pointers: a small down-arrow on each rule at the value's place. u_pw.z is the
        // consumption fill over 0..20 L/100km, u_pw.w the average-speed fill over 0..100 km/h;
        // the rule's tick labels sit at x 204 (=0) .. 456 (=max), so map fill onto that span.
        if (u_pw.z >= 0.0) {
            float cx = 204.0 + clamp(u_pw.z, 0.0, 1.0) * 252.0;
            float tip = abs(p.x - cx) * 0.55 + (p.y - 246.0);
            put(wl, WLINE, cov(tip) * step(244.0, p.y) * step(p.y, 254.0));
            put(wl, WLINE, cov(abs(p.x - cx) - 1.0) * step(254.0, p.y) * step(p.y, 259.0));
        }
        if (u_pw.w >= 0.0) {
            float cx = 204.0 + clamp(u_pw.w, 0.0, 1.0) * 252.0;
            float tip = abs(p.x - cx) * 0.55 + (p.y - 354.0);
            put(wl, WLINE, cov(tip) * step(352.0, p.y) * step(p.y, 362.0));
            put(wl, WLINE, cov(abs(p.x - cx) - 1.0) * step(362.0, p.y) * step(p.y, 367.0));
        }
    }
    scene = over(finP(wl), scene);

    // page 3 — the BC map page: cut only the LEFT pentagon of the six-sided plate (the face left of
    // the g1 slant, where the BC widget sits) to a see-through window, so the hosted Waze map fills
    // that half of the frame while the right half keeps its gauges. max(dA, g1) = hexagon ∩ g1-left-half.
    // u_gv.z is 1 only while the map actually shows in the theme; without hosted video the plate
    // stays closed (an open hole shows BMW's own blue plate, gear letter and speed through it).
    if (pg > 2.5 && u_gv.z > 0.5) {
        const vec2 L = vec2(47.4120, 382.6400), R = vec2(1311.8920, 308.7200);
        const float TOPY = 106.0, BOTY = 582.0, TL = 217.6520, BL = 224.3720, TR = 1193.1720, BR = 1158.4520;
        const float G1 = 867.2520;
        float k = 0.563, nk = inversesqrt(1.0 + k * k);
        float dA = max(max(TOPY - p.y, p.y - BOTY), max(max(hp(p, L, vec2(TL, TOPY)), hp(p, vec2(TR, TOPY), R)),
            max(hp(p, R, vec2(BR, BOTY)), hp(p, vec2(BL, BOTY), L))));
        float g1 = (p.x + (p.y - TOPY) * k - G1) * nk;   // < 0 on the left pentagon
        float dPent = max(dA, g1);                        // left pentagon SDF (intersection)
        scene.a *= smoothstep(-3.0, -0.5, dPent);         // pentagon face gone, a hairline of its edge kept
    }

    // the BC page dots under the widget (source IS_WC.dots: x 330, y 500, DOTS.gap 12, four dots).
    // u_st.w carries the current page; the active dot is red, the others a dim blue-grey.
    // Hidden on the map page while the map shows, so they don't sit on it; kept while the
    // plate is still closed waiting for the map, so the page doesn't look stranded.
    vec4 dots = vec4(0.0);
    if (pg < 2.5 || u_gv.z < 0.5) {
        for (int i = 0; i < 4; i++) {
            float dx = length(p - vec2(318.0 + float(i) * 8.0, 500.0));
            float on = 1.0 - step(0.5, abs(float(i) - u_st.w));
            put(dots, mix(vec3(0.28, 0.32, 0.40), RED, on), cov(dx - 2.3));
        }
    }
    gl_FragColor = over(finP(dots), scene);
}
`;

// ---- ShakTheme / EVO theme shaders (ported from ShakHybridLab/apps) ----
const EVO = `// The Shak theme in one cluster-render "effect" layer (GLSL ES 1.00), after the owner's picture of a race cluster (23 Nov 2026): on black,
// neon magenta lines; the rev counter as a band of blocks stretched across the top (flat in the middle, its two ends bending down on rounded
// shoulders), the speed as the same band upside down at the bottom, the two joined into a hexagon by slanted sides; a visor line under the revs'
// numbers; the gear's slanted box; the ledge and the tray of the bottom row. The Waze map shows in the hexagon while
// u_hole is 1 (cut through u_hr). The side panels are chamfered, outlined in neon; the bottom row's bars are their own layer (EVOBARS). Each band is a path symmetric about x 960: A = [y of its straight part, half length of the straight part,
// the shoulder's radius, the end's angle (radians)], B = [length of the end, the band's width, 1 = bends down (the revs) / -1 = bends up (the
// speed), blocks]. The band lies on the inner side of its path. v_uv (0,0) is the top-left.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec2 u_rect;
uniform vec2 u_org;
uniform vec4 u_ra;        // the rev band's path (A, B above)
uniform vec4 u_rb;
uniform vec4 u_sa;        // the speed band's path
uniform vec4 u_sb;
uniform vec4 u_va;        // the visor line's path
uniform vec4 u_vb;
uniform float u_hole;     // 1: the map shows in the hexagon
uniform vec4 u_hr;        // the map's window: x, y, w, h
uniform float u_rev;      // 0..1 along the rev band
uniform float u_speed;    // 0..1 along the speed band
uniform vec2 u_zone;      // the speed's and the revs' zone: 0 = none, 2 = in it
uniform float u_redFrom;  // 0..1 along the rev band: red blocks from here (2 = none)
uniform float u_szone;    // 0..1 along the speed band: red blocks from the speed zone's start (2 = none), as on the picture
uniform vec4 u_hy;        // the hybrid rev counter's colour (a = 1 while the battery drives or charges)

uniform vec3 u_mag;       // the neon's colour: magenta, or the drive mode's (blue in Electric, red in Sport: hud.js, setting accentByMode)
uniform float u_peak;     // the rev band's held peak 0..1 (0 = none): its block outlined in white
#define MAG u_mag
float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
float len64(vec2 v) { return length(v / 64.0) * 64.0; }       // (half precision cannot hold a squared panel length)
vec4 over(vec4 top, vec4 under) {
    float k = under.a * (1.0 - top.a), a = top.a + k;
    return vec4((top.rgb * top.a + under.rgb * k) / max(a, 0.0001), a);
}
float segD(vec2 p, vec2 a, vec2 b) { vec2 pa = (p - a) / 64.0, ba = (b - a) / 64.0; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h) * 64.0; }
// signed distance to the line a -> b, > 0 on its left (outside, for a polygon drawn clockwise on screen)
float hp(vec2 p, vec2 a, vec2 b) { vec2 d = normalize(b - a); return dot(p - a, vec2(d.y, -d.x)); }
vec4 neon(float d, float w, vec4 c) {
    c = over(vec4(MAG, 0.4 * exp(-max(d - w, 0.0) / 6.0)), c);
    return over(vec4(mix(MAG, vec3(1.0, 0.85, 0.97), 0.35), cov(d - w)), c);
}
// blue, white, red along a band (the owner, 23 Nov 2026: "bleu blanc rouge, le compte-tours et la vitesse")
vec3 ramp(float t) {
    vec3 a = mix(vec3(0.12, 0.36, 1.0), vec3(0.94, 0.96, 1.0), smoothstep(0.0, 0.42, t));
    return mix(a, vec3(1.0, 0.14, 0.18), smoothstep(0.58, 0.9, t));
}
// where p stands against a path: x = its distance (> 0 on the band's side), y = how far along it from the middle (< 0 on the left), z = half its length
vec3 pathAt(vec2 p, vec4 A, vec4 B) {
    float f = B.z;
    vec2 q = vec2(abs(p.x - 960.0), f * p.y);
    float y0 = f * A.x, a = A.y, R = A.z, ph = A.w;
    float cx = clamp(q.x, 0.0, a);
    float d = len64(q - vec2(cx, y0)), sd = q.y >= y0 ? d : -d, s = cx;
    vec2 C = vec2(a, y0 + R), v = q - C;
    float an = clamp(atan(v.x, -v.y), 0.0, ph);
    float d2 = len64(q - C - R * vec2(sin(an), -cos(an)));
    if (d2 < d) { d = d2; sd = len64(v) <= R ? d2 : -d2; s = a + R * an; }
    vec2 T = C + R * vec2(sin(ph), -cos(ph)), dir = vec2(cos(ph), sin(ph)), nr = vec2(-sin(ph), cos(ph));
    float u = clamp(dot(q - T, dir), 0.0, B.x);
    float d3 = len64(q - T - dir * u);
    if (d3 < d) { d = d3; sd = dot(q - T, nr) >= 0.0 ? d3 : -d3; s = a + R * ph + u; }
    float L = a + R * ph + B.x;
    return vec3(sd, p.x < 960.0 ? -s : s, L);
}
// the end of a path (its right one; mirror x for the left), on its outer edge pushed out by o px
vec2 pathEnd(vec4 A, vec4 B, float o) {
    float ph = A.w;
    vec2 e = vec2(A.y + A.z * sin(ph) + B.x * cos(ph), B.z * A.x + A.z * (1.0 - cos(ph)) + B.x * sin(ph)) - o * vec2(-sin(ph), cos(ph));
    return vec2(960.0 + e.x, B.z * e.y);
}
// tk: the scale's ticks, one at each number (owner, 23 Nov 2026: "des traits pour chaque étape"): steps, and the band of distances they span
vec4 band(vec3 at, vec4 B, float v, float zone, float redFrom, vec4 hy, vec3 tk, float pk, vec4 c) {
    float d = at.x, w = B.y;
    if (d < -30.0 || d > w + 30.0) return c;
    float t = 0.5 + at.y / (2.0 * at.z);
    float inside = step(abs(at.y), at.z - 0.01);
    float n = B.w, k = floor(t * n), f = fract(t * n);
    float tc = (k + 0.5) / n;
    float on = step(tc, v) * step(0.002, v);
    // a block: a thin gap between blocks, the band's width
    float block = cov(abs(f - 0.5) * at.z * 2.0 / n - (at.z / n - 1.6)) * cov(-d + 0.5) * cov(d - w + 0.5) * inside;
    vec3 col = mix(ramp(tc), vec3(1.0, 0.16, 0.2), max(step(redFrom, tc), clamp(zone * 0.5, 0.0, 1.0) * on));
    col = mix(col, hy.rgb, hy.a * on);
    // the lit part glows, the unlit blocks stay dark in their own colour
    c = over(vec4(col, on * 0.4 * exp(-max(max(-d, d - w), 0.0) / 8.0) * inside * step(t, v)), c);
    c = over(vec4(col * mix(0.22, 1.0, on) * (0.82 + 0.18 * smoothstep(0.0, w, d)), block * mix(0.9, 1.0, on)), c);
    // the held peak (the highest rpm of the last moments): its block outlined in white, a few seconds, as on Navi and Sport
    float pb = pk > v + 0.01 ? step(abs(k - floor(pk * n)), 0.5) : 0.0;
    float edge = block * (1.0 - cov(abs(f - 0.5) * at.z * 2.0 / n - (at.z / n - 4.0)) * cov(-d + 2.5) * cov(d - w + 2.5));
    c = over(vec4(1.0, 1.0, 1.0, 0.95 * pb * edge), c);
    // the frame: a silver line on the outer edge with the neon just outside it, a thin dark-magenta line on the inner edge
    c = over(vec4(0.86, 0.88, 0.94, 0.9 * cov(abs(d + 3.0) - 0.8) * inside), c);
    c = over(vec4(MAG, (0.45 * exp(-abs(d + 9.0) / 5.0) + cov(abs(d + 9.0) - 1.0)) * inside), c);
    c = over(vec4(MAG * 0.8, 0.6 * cov(abs(d - w - 4.0) - 0.7) * inside), c);
    // the ticks: a short white line at each step of the scale (red from the red zone on), between the band and its numbers
    float e = 1.6 / (2.0 * at.z);                       // the two end ticks sit just inside the band's ends (past them the distance turns round)
    float ts = clamp(floor(t * tk.x + 0.5) / tk.x, e, 1.0 - e);
    float tl = cov(abs((t - ts) * 2.0 * at.z) - 1.3) * cov(max(tk.y - d, d - tk.z)) * inside;
    c = over(vec4(ts >= redFrom - 0.001 ? vec3(1.0, 0.2, 0.22) : vec3(0.95, 0.96, 1.0), 0.95 * tl), c);
    return c;
}

void main() {
    vec2 p = v_uv * u_rect + u_org;
    vec4 c = vec4(0.0, 0.0, 0.0, 1.0);
    // the cluster's outline, the ledge over the bottom row, the dividers under the side panels' top rows
    // (the sides 50 px further in than at first: BMW's parking brake light sits at the top right, x ~1845..1900, y ~225..270, the car's photo of 23 Nov 2026)
    float o = segD(p, vec2(90.0, 616.0), vec2(105.0, 262.0));
    o = min(o, segD(p, vec2(105.0, 262.0), vec2(190.0, 163.0)));
    o = min(o, segD(p, vec2(190.0, 163.0), vec2(700.0, 76.0)));
    o = min(o, segD(p, vec2(700.0, 76.0), vec2(830.0, 76.0)));
    o = min(o, segD(p, vec2(830.0, 76.0), vec2(872.0, 36.0)));
    o = min(o, segD(p, vec2(1048.0, 36.0), vec2(1090.0, 76.0)));
    o = min(o, segD(p, vec2(1090.0, 76.0), vec2(1220.0, 76.0)));
    o = min(o, segD(p, vec2(1220.0, 76.0), vec2(1730.0, 163.0)));
    o = min(o, segD(p, vec2(1730.0, 163.0), vec2(1815.0, 262.0)));
    o = min(o, segD(p, vec2(1815.0, 262.0), vec2(1830.0, 616.0)));
    // the ledge over the bottom row, dipping into the middle tray (oil, coolant) whose sides run down to the bottom edge, as on the picture
    o = min(o, segD(p, vec2(90.0, 616.0), vec2(588.0, 616.0)));
    o = min(o, segD(p, vec2(588.0, 616.0), vec2(618.0, 628.0)));
    o = min(o, segD(p, vec2(618.0, 628.0), vec2(1302.0, 628.0)));
    o = min(o, segD(p, vec2(1302.0, 628.0), vec2(1332.0, 616.0)));
    o = min(o, segD(p, vec2(1332.0, 616.0), vec2(1830.0, 616.0)));
    o = min(o, segD(p, vec2(618.0, 628.0), vec2(652.0, 716.0)));
    o = min(o, segD(p, vec2(1302.0, 628.0), vec2(1268.0, 716.0)));
    // the hexagon's slanted sides, from the rev band's ends to the speed band's, on their neon lines
    vec2 re = pathEnd(u_ra, u_rb, 9.0), se = pathEnd(u_sa, u_sb, 9.0);
    o = min(o, segD(p, re, se));
    o = min(o, segD(p, vec2(1920.0 - re.x, re.y), vec2(1920.0 - se.x, se.y)));
    // the side panels, as on the picture: a chamfered panel on each side (the right one mirrors the left), dark inside with a faint diagonal
    // hatch and a magenta glow along its edge, outlined in neon; the time row sits above the left one, the drive mode above the right one
    vec2 m = vec2(p.x < 960.0 ? p.x : 1920.0 - p.x, p.y);
    float pd = max(max(max(hp(m, vec2(118.0, 290.0), vec2(165.0, 214.0)), hp(m, vec2(165.0, 214.0), vec2(480.0, 214.0))),
                       max(hp(m, vec2(480.0, 214.0), vec2(502.0, 238.0)), hp(m, vec2(502.0, 238.0), vec2(540.0, 520.0)))),
                   max(max(hp(m, vec2(540.0, 520.0), vec2(520.0, 600.0)), hp(m, vec2(520.0, 600.0), vec2(160.0, 600.0))),
                       max(hp(m, vec2(160.0, 600.0), vec2(118.0, 540.0)), hp(m, vec2(118.0, 540.0), vec2(118.0, 290.0)))));
    float hatch = 0.5 + 0.5 * step(fract((p.x + p.y) / 7.0), 0.45);
    c = over(vec4(mix(vec3(0.03, 0.01, 0.035), vec3(0.06, 0.015, 0.06), hatch), step(pd, 0.0)), c);
    c = over(vec4(MAG, 0.32 * exp(pd / 16.0) * step(pd, 0.0)), c);
    o = min(o, abs(pd));
    c = neon(o, 1.0, c);
    // inside the hexagon (inside both bands' outer edges, inside the slanted sides): a magenta glow along the sides with a faint hatch, as on the picture
    vec3 aR = pathAt(p, u_ra, u_rb), aS = pathAt(p, u_sa, u_sb);
    vec2 sd = normalize(vec2(se.y - re.y, re.x - se.x));
    float side = -dot(vec2(abs(p.x - 960.0) + 960.0, p.y) - re, sd);         // > 0 inside
    float inHex = step(0.0, aR.x) * step(0.0, aS.x) * step(0.0, side);
    c = over(vec4(0.42, 0.03, 0.3, inHex * 0.42 * exp(-side / 70.0) * (0.75 + 0.25 * step(fract((p.x - p.y) / 6.0), 0.5))), c);
    // the visor under the revs' numbers, its ends running out to the side panels
    vec3 vs = pathAt(p, u_va, u_vb);
    vec2 ve = pathEnd(u_va, u_vb, 0.0);
    float vl = min(abs(vs.x) + step(vs.z - 0.01, abs(vs.y)) * 99.0, min(segD(p, ve, vec2(ve.x + 110.0, ve.y)), segD(p, vec2(1920.0 - ve.x, ve.y), vec2(1810.0 - ve.x, ve.y))));
    if (u_hole < 0.5) c = neon(vl, 1.0, c);         // (not with the map: its three lines showed through round the map, the car's photo of 23 Nov 2026)
    // the gear's slanted box (in the hexagon, or on the left while the map is up)
    vec2 gc = u_hole > 0.5 ? vec2(1615.0, 425.0) : vec2(960.0, 454.0);     // (with the map: the right panel, in place of the BC views)
    vec2 gq = p - gc;
    gq.x += gq.y * 0.3;
    float gd = max(abs(gq.x) - 86.0, abs(gq.y) - 30.0);
    c = over(vec4(0.14, 0.0, 0.1, 0.85 * cov(gd)), c);
    c = neon(abs(gd), 1.0, c);
    // the map's window
    if (u_hole > 0.5) {
        vec2 hs = u_hr.zw * 0.5;
        vec2 hq = abs(p - (u_hr.xy + hs)) - (hs - vec2(24.0));
        float hd = len64(max(hq, 0.0)) + min(max(hq.x, hq.y), 0.0) - 24.0;
        c.a *= clamp(hd + 0.5, 0.0, 1.0);
    }
    c = band(aR, u_rb, u_rev, u_zone.y, u_redFrom, u_hy, vec3(7.0, u_rb.y + 5.0, u_rb.y + 17.0), u_peak, c);
    c = band(aS, u_sb, u_speed, 0.0, u_szone, vec4(0.0), vec3(8.0, u_sb.y + 5.0, u_sb.y + 11.0), 0.0, c);      // (short ticks: the numbers sit close, the map window reaches lower)
    // BMW's gear-letter window in the bottom strip stays uncovered (x1380..1460):
    // covering it makes BMW draw a black box over the panel (visible.js)
    if (p.y >= 652.0 && p.x >= 1380.0 && p.x < 1460.0) c.a = 0.0;
    gl_FragColor = c;
}
`;

const EVOBARS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec4 u_box;       // the layer on the panel: x, y, w, h
uniform vec4 u_lv;        // the bars' levels 0..1: fuel, battery, oil, coolant
uniform vec3 u_bF;
uniform vec3 u_bB;
uniform vec3 u_bO;
uniform vec3 u_bC;
uniform vec3 u_bP;        // the left panel's live energy (the Shak theme without the map): the electric power and the recuperation
uniform vec3 u_bR;
uniform vec2 u_lv2;       // their levels 0..1
float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec4 over(vec4 top, vec4 under) {
    float k = under.a * (1.0 - top.a), a = top.a + k;
    return vec4((top.rgb * top.a + under.rgb * k) / max(a, 0.0001), a);
}
// a bar of slanted blocks along the bottom, as on the picture: 22 px blocks leaning right, 6 px apart, lit to the level, each block in the blue ->
// white -> red of the bands, left to right (owner, 23 Nov 2026: "bleu blanc rouge dégradé dans tous les petits carrés"); with "low" 1 (the fuel,
// the battery) it fills from the right, so the red blocks are the last ones left; the top half a little lighter; the blocks above the level dark with a thin outline
vec3 bwr(float t) {
    vec3 a = mix(vec3(0.15, 0.42, 1.0), vec3(0.94, 0.96, 1.0), smoothstep(0.0, 0.45, t));
    return mix(a, vec3(1.0, 0.16, 0.2), smoothstep(0.55, 1.0, t));
}
vec4 bar(vec2 p, vec3 b, float lv, float low, vec4 c) {
    float dy = p.y - b.y;
    float x = p.x - b.x + dy * 0.55;
    if (x < -6.0 || x > b.z + 6.0 || abs(dy) > 14.0) return c;
    float n = floor((b.z + 6.0) / 28.0);
    float k = floor(x / 28.0), m = x - k * 28.0;
    float inb = step(0.0, k) * step(k, n - 1.0);
    float body = cov(abs(m - 11.0) - 11.0) * cov(abs(dy) - 7.0) * inb;
    float tk = (k + 0.5) / n;
    // a level that empties ("low" 1: the fuel, a charge) fills from the right: its last blocks, the red ones, are what is left when little is
    // (owner, 23 Nov 2026: "vraiment bleu blanc rouge, pas rouge blanc bleu", and red when there is little left)
    float kk = low > 0.5 ? n - 1.0 - k : k;
    float on = step(kk + 0.5, lv * n + 0.001) * step(0.01, lv);
    vec3 col = bwr(tk);
    c = over(vec4(col, on * 0.4 * exp(-abs(dy) / 5.0) * inb * step(-3.0, m) * step(m, 25.0)), c);
    vec3 lit = min(col * (dy < -1.0 ? 1.12 : 0.92) + (dy < -1.0 ? 0.06 : 0.0), vec3(1.0));
    float rim = body * (1.0 - cov(abs(m - 11.0) - 9.8) * cov(abs(dy) - 5.8));
    c = over(vec4(on > 0.5 ? lit : vec3(0.07, 0.07, 0.1), body), c);
    c = over(vec4(col * 0.75, (1.0 - on) * 0.85 * rim), c);
    return c;
}

void main() {
    vec2 p = v_uv * u_box.zw + u_box.xy;
    vec4 c = vec4(0.0);
    c = bar(p, u_bF, u_lv.x, 1.0, c);      // fuel: red at the empty end
    c = bar(p, u_bO, u_lv.z, 0.0, c);      // oil and coolant: blue cold, red hot
    c = bar(p, u_bC, u_lv.w, 0.0, c);
    c = bar(p, u_bB, u_lv.y, 1.0, c);      // battery: red at the empty end
    c = bar(p, u_bP, u_lv2.x, 0.0, c);     // the live energy
    c = bar(p, u_bR, u_lv2.y, 0.0, c);
    gl_FragColor = c;
}
`;

const EVBARS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec4 u_box;
uniform vec2 u_bx;
uniform vec4 u_ry;
uniform vec4 u_lv;
uniform float u_pitch;    // a block and its gap, px (28; the drive settings' three levels: three wide blocks)
uniform vec4 u_lo;        // 1: red at the bar's empty end (a charge, a fuel level), 0: blue -> white -> red as it fills
float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec4 over(vec4 top, vec4 under) {
    float k = under.a * (1.0 - top.a), a = top.a + k;
    return vec4((top.rgb * top.a + under.rgb * k) / max(a, 0.0001), a);
}
// a bar of slanted blocks along the bottom, as on the picture: 22 px blocks leaning right, 6 px apart, lit to the level, each block in the blue ->
// white -> red of the bands, left to right (owner, 23 Nov 2026: "bleu blanc rouge dégradé dans tous les petits carrés"); with "low" 1 (the fuel,
// the battery) it fills from the right, so the red blocks are the last ones left; the top half a little lighter; the blocks above the level dark with a thin outline
vec3 bwr(float t) {
    vec3 a = mix(vec3(0.15, 0.42, 1.0), vec3(0.94, 0.96, 1.0), smoothstep(0.0, 0.45, t));
    return mix(a, vec3(1.0, 0.16, 0.2), smoothstep(0.55, 1.0, t));
}
vec4 bar(vec2 p, vec3 b, float lv, float low, vec4 c) {
    float dy = p.y - b.y;
    float x = p.x - b.x + dy * 0.55;
    if (x < -6.0 || x > b.z + 6.0 || abs(dy) > 14.0) return c;
    float n = floor((b.z + 6.0) / u_pitch);
    float k = floor(x / u_pitch), m = x - k * u_pitch, hb = (u_pitch - 6.0) * 0.5;
    float inb = step(0.0, k) * step(k, n - 1.0);
    float body = cov(abs(m - hb) - hb) * cov(abs(dy) - 7.0) * inb;
    float tk = (k + 0.5) / n;
    // a level that empties ("low" 1: the fuel, a charge) fills from the right: its last blocks, the red ones, are what is left when little is
    // (owner, 23 Nov 2026: "vraiment bleu blanc rouge, pas rouge blanc bleu", and red when there is little left)
    float kk = low > 0.5 ? n - 1.0 - k : k;
    float on = step(kk + 0.5, lv * n + 0.001) * step(0.01, lv);
    vec3 col = bwr(tk);
    c = over(vec4(col, on * 0.4 * exp(-abs(dy) / 5.0) * inb * step(-3.0, m) * step(m, u_pitch - 3.0)), c);
    vec3 lit = min(col * (dy < -1.0 ? 1.12 : 0.92) + (dy < -1.0 ? 0.06 : 0.0), vec3(1.0));
    float rim = body * (1.0 - cov(abs(m - hb) - (hb - 1.2)) * cov(abs(dy) - 5.8));
    c = over(vec4(on > 0.5 ? lit : vec3(0.07, 0.07, 0.1), body), c);
    c = over(vec4(col * 0.75, (1.0 - on) * 0.85 * rim), c);
    return c;
}
vec4 row(vec2 p, float y, float lv, float lo, vec4 c) {
    if (y <= 0.0 || abs(p.y - y) > 14.0) return c;
    return bar(p, vec3(u_bx.x, y, u_bx.y - u_bx.x), lv, lo, c);
}
void main() {
    vec2 p = v_uv * u_box.zw + u_box.xy;
    vec4 c = vec4(0.0);
    c = row(p, u_ry.x, u_lv.x, u_lo.x, c);
    c = row(p, u_ry.y, u_lv.y, u_lo.y, c);
    c = row(p, u_ry.z, u_lv.z, u_lo.z, c);
    c = row(p, u_ry.w, u_lv.w, u_lo.w, c);
    gl_FragColor = c;
}
`;

const MPANEL = `// M Blade's view panel in one cluster-render "effect" layer (GLSL ES 1.00). BMW M's own cluster opens its views (the engine's
// readings, the tyres...) in a blue panel on the left, in place of the speed scale: the hexagon's shape carried on to the far left (owner's
// photos of Nov 18 2026). The panel: a band whose two sides are both "<" (the left one ends in a point, the right one follows the hexagon's
// left side a gap away), flat top and bottom, dark blue lit towards the right, a lighter facet like the hexagon's panels, a thin light line
// along the top, the bottom and the point. Up to four level bars across it (u_ry), each a thin track with marks (u_div parts), a red end
// (u_rz) and the level lit in its tone. v_uv (0,0) is the top-left.
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec4 u_pan;    // the point's y, the sides' slope (x per y px), the band's width, the point's x (layer px)
uniform vec2 u_bx;     // the bars' left and right ends x
uniform vec4 u_ry;     // each bar's middle y (< 0: no bar)
uniform vec4 u_lvl;      // each bar's level 0..1
uniform vec4 u_rz;     // where each bar's red end starts 0..1 (>= 1: none)
uniform vec4 u_tone;   // each bar's colour: 0 white, 1 cold blue, 2 warm green, 3 red, 4 dark red, 5 light blue
uniform float u_div;   // the marks cut each bar in this many parts (2: the ends and the middle)
uniform float u_seg;   // each bar's segments (24: a fine band; 3: the drive view's three steps)
uniform float u_lean;  // the bars' lean, x per y px (0: upright)
uniform float u_rule;  // the thin line between two rows is this far above a row's bar (M Blade: 47)
uniform float u_mode;  // 0: the rows of bars; 1: the tyres' view (the car from above, see tyresView)
uniform vec4 u_wh;     // the tyres' view: each wheel's state, front left, front right, rear left, rear right (0 fine, 1 low, 2 very low)
uniform float u_flip;  // 1: the panel mirrored, its point to the right and its two colour bands on the left (with the Waze map up: right of the blade)
uniform float u_bs;    // the colour bands' and the facet's size (1; the small panel beside the map: 0.42)
uniform float u_car;   // the tyres' view: the car's size (1); under 1 the car alone, no plate behind the readings (the small panel)

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
vec4 over(vec4 t, vec4 u) {
    float k = u.a * (1.0 - t.a), a = t.a + k;
    return vec4((t.rgb * t.a + u.rgb * k) / max(a, 0.0001), a);
}
vec3 tone(float t) {
    if (t < 0.5) return vec3(0.94, 0.96, 1.0);
    if (t < 1.5) return vec3(0.3, 0.62, 1.0);
    if (t < 2.5) return vec3(0.2, 0.85, 0.5);
    if (t < 3.5) return vec3(1.0, 0.16, 0.2);
    if (t < 4.5) return vec3(0.47, 0.06, 0.09);
    return vec3(0.31, 0.71, 1.0);
}
// A level bar in the hexagon's own language (19 Nov 2026, the owner: "trop simple", "moderne"): a leaning band cut in segments (u_seg; a wide
// gap between few segments, as the drive view's three steps), a faint track with its red end, the level lit in its tone and brighter towards the
// top, a soft glow of that tone above and under it, a white needle at the level and small marks under the band (u_div parts).
vec4 bar(vec2 p, float y, float v, float rz, float t, vec4 c) {
    float dy = p.y - y;
    if (y < 0.0 || abs(dy) > 24.0) return c;
    float x0 = u_bx.x, x1 = u_bx.y, L = x1 - x0, H = 9.0;
    float xs = p.x + dy * u_lean;                                     // the band leans (M Blade: 0.5, as the blade does): its top to the right
    float n = max(u_seg, 1.0), sw = L / n, sx = mod(xs - x0, sw), gap = n > 6.0 ? 3.0 : 6.0;
    float fs = (floor((xs - x0) / sw) + 0.5) / n;                     // the middle of this segment, 0..1
    float inX = cov(max(x0 - xs, xs - x1)), inY = cov(abs(dy) - H);
    float a = inX * inY * cov(max(gap * 0.5 - sx, sx - (sw - gap * 0.5)));
    vec3 red = vec3(1.0, 0.2, 0.25), col = fs >= rz ? red : tone(t);
    float on = step(0.002, v), xv = x0 + clamp(v, 0.0, 1.0) * L;
    float lit = on * step(fs, v + 0.5 / n - 0.001);
    // the needle, the lit segments, the track, then the glow under them all
    vec4 top = vec4(1.0, 1.0, 1.0, 0.95 * on * cov(abs(xs - xv) - 1.5) * cov(abs(dy) - H - 4.0));
    top = over(top, vec4(col * (1.0 - 0.3 * clamp((dy + H) / (2.0 * H), 0.0, 1.0)) + 0.1, lit * a));
    top = over(top, vec4(fs >= rz ? red : vec3(0.55, 0.68, 0.95), (fs >= rz ? 0.36 : 0.2) * a));
    if (n > 6.0 && u_div > 0.5) {                                     // (u_div under 1: no marks, as in the other themes' card, whose rows are close)
        float m = floor((xs - x0) / L * u_div + 0.5) / u_div, xm = x0 + clamp(m, 0.0, 1.0) * L;
        top = over(top, vec4(m >= rz ? red : vec3(0.8, 0.86, 1.0), 0.75 * cov(abs(xs - xm) - 1.0) * cov(abs(dy - H - 8.0) - 3.0)));
    }
    float gy = clamp(1.0 - (abs(dy) - H) / 13.0, 0.0, 1.0);
    top = over(top, vec4(tone(t), 0.3 * on * cov(max(x0 - xs, xs - xv)) * gy * gy));
    return over(top, c);
}
// a thin line across the panel above a row: the rows read as a list
vec4 rule(vec2 p, float y, float u, vec4 c) {
    if (y < 0.0) return c;
    return over(vec4(0.5, 0.68, 1.0, 0.22 * cov(abs(p.y - (y - u_rule)) - 0.6) * step(0.05, u) * step(u, 0.95)), c);
}
float rbox(vec2 q, vec2 half_, float r) { return length(max(abs(q) - (half_ - r), 0.0)) - r; }
// (green while the tyre is fine since 19 Nov 2026: the owner, "ajoute des couleurs sur les roues")
vec3 wheelTone(float t) { return t < 0.5 ? vec3(0.2, 0.85, 0.5) : t < 1.5 ? vec3(1.0, 0.8, 0.2) : vec3(1.0, 0.2, 0.25); }
// One wheel of the tyres' view (sxn, syn: -1 / 1 for left / right, front / rear; wt: its state) with its plate and line, for the quarter the pixel is in:
// no "for" and no "int", which no drawing that shows on the car uses (the car answered "effect did not compile" for the views, 21 Nov 2026).
vec4 tyreWheel(vec4 top, vec2 q, vec2 ctr, float sxn, float syn, float wt, float s, float wy, float bw) {
    vec2 wc = vec2(sxn * (bw + 5.0 * s), syn * wy);
    float dw = rbox(q - wc, vec2(9.0, 25.0) * s, 5.0 * s);
    top = over(top, vec4(wheelTone(wt), cov(dw)));
    top = over(top, vec4(wheelTone(wt), 0.3 * clamp(1.0 - dw / 10.0, 0.0, 1.0) * step(0.5, wt)));
    if (s >= 0.99) {                                              // (the small panel: the car alone)
        vec2 tc = vec2(sxn < 0.0 ? u_bx.x : u_bx.y, syn < 0.0 ? u_ry.x : u_ry.y) - ctr;
        float dt = rbox(q - tc, vec2(58.0, 42.0), 10.0);
        top = over(top, vec4(0.5, 0.7, 1.0, 0.6 * cov(abs(dt) - 0.8)));
        top = over(top, vec4(0.01, 0.05, 0.16, 0.5 * cov(dt)));
        // the line from the plate's inner side to the wheel
        float lx0 = min(tc.x - sxn * 58.0, wc.x + sxn * 9.0), lx1 = max(tc.x - sxn * 58.0, wc.x + sxn * 9.0);
        top = over(top, vec4(0.5, 0.7, 1.0, 0.5 * cov(abs(q.y - wc.y) - 0.7) * step(lx0, q.x) * step(q.x, lx1)));
    }
    return top;
}
// The tyres' view: the car seen from above in the middle (a body that narrows to the nose, its two windows, a light outline), its four wheels each in
// its tyre's state (u_wh: 0 fine, 1 low, 2 very low), and a glass plate behind each corner's readings (u_bx: the plates' middles x, u_ry.xy: y), with a
// line from the plate to its wheel.
vec4 tyresView(vec2 p, vec4 c) {
    vec2 ctr = vec2(0.5 * (u_bx.x + u_bx.y), 0.5 * (u_ry.x + u_ry.y)), q = p - ctr;
    float s = u_car;
    float wy = 0.5 * (u_ry.y - u_ry.x) - 4.0 * s, bl = wy + 36.0 * s, bw = 44.0 * s;
    vec4 top = vec4(0.0);
    // each wheel, its plate and its line lie in their own quarter round the car's middle: the one of this pixel's quarter is drawn
    float sxn = q.x < 0.0 ? -1.0 : 1.0, syn = q.y < 0.0 ? -1.0 : 1.0;
    float wt = q.x < 0.0 ? (q.y < 0.0 ? u_wh.x : u_wh.z) : (q.y < 0.0 ? u_wh.y : u_wh.w);
    top = tyreWheel(top, q, ctr, sxn, syn, wt, s, wy, bw);
    // the body: narrower towards the nose (up)
    vec2 b = vec2(q.x * (1.0 + 0.2 * clamp((-q.y - 0.25 * bl) / (0.75 * bl), 0.0, 1.0)), q.y);
    float db = rbox(b, vec2(bw, bl), 24.0 * s);
    vec4 body = vec4(0.6, 0.78, 1.0, 0.85 * cov(abs(db) - 1.0));
    body = over(body, vec4(0.5, 0.72, 1.0, 0.55 * cov(rbox(b - vec2(0.0, -0.36 * bl), vec2(bw - 11.0 * s, 0.13 * bl), 7.0 * s))));
    body = over(body, vec4(0.5, 0.72, 1.0, 0.4 * cov(rbox(b - vec2(0.0, 0.52 * bl), vec2(bw - 13.0 * s, 0.09 * bl), 6.0 * s))));
    body = over(body, vec4(0.5, 0.72, 1.0, 0.35 * cov(abs(rbox(b - vec2(0.0, 0.06 * bl), vec2(bw - 9.0 * s, 0.3 * bl), 10.0 * s)) - 0.7)));
    body = over(body, vec4(mix(vec3(0.05, 0.14, 0.36), vec3(0.02, 0.06, 0.18), clamp(0.5 + q.y / (2.0 * bl), 0.0, 1.0)), 0.92 * cov(db)));
    top = over(body, top);
    return over(top, c);
}
void main() {
    vec2 p = v_uv * u_size;
    float k = u_pan.y, cs = 1.0 / sqrt(1.0 + k * k);
    float px = u_flip > 0.5 ? u_size.x - p.x : p.x;                  // (mirrored: the point to the right)
    float xl = u_pan.w + abs(p.y - u_pan.x) * k;
    float u = (px - xl) / u_pan.z;                                  // 0 on the left side, 1 on the right one
    float d = max(max(-u, u - 1.0) * u_pan.z * cs, max(1.0 - p.y, p.y - u_size.y + 1.0));
    float inside = cov(d);
    if (inside <= 0.0) { gl_FragColor = vec4(0.0); return; }
    // (darker since 19 Nov 2026, the owner: "le fond un peu plus foncé": the readings stand out, the hexagon stays the bright piece)
    vec4 c = vec4(mix(vec3(0.015, 0.045, 0.16), vec3(0.04, 0.14, 0.42), u * u), 1.0);
    // a lighter facet along the upper arm, as the hexagon's panels
    c = over(vec4(0.08, 0.26, 0.66, 0.4 * step(p.y, u_pan.x) * cov(abs(u - 0.7) * u_pan.z * cs - 34.0 * u_bs)), c);
    // two leaning bands along the panel's right side, in the theme's own two colours (its light blue, its blade's red), fading towards the
    // point: the panel ends on colour where it meets the hexagon (owner, 19 Nov 2026: "ajouter des couleurs derrière le fond")
    float du = u * u_pan.z * cs, wR = u_pan.z * cs;
    float fadeB = 0.35 + 0.65 * clamp(abs(p.y - u_pan.x) / (0.5 * u_size.y), 0.0, 1.0);
    c = over(vec4(0.32, 0.66, 1.0, 0.7 * fadeB * cov(abs(du - (wR - 62.0 * u_bs)) - 15.0 * u_bs)), c);
    c = over(vec4(0.95, 0.16, 0.22, 0.75 * fadeB * cov(abs(du - (wR - 26.0 * u_bs)) - 15.0 * u_bs)), c);
    // the thin light lines along the top, the bottom and the pointed left side
    float e = min(min(p.y, u_size.y - p.y), u * u_pan.z * cs);
    c = over(vec4(0.45, 0.65, 1.0, 0.75 * cov(abs(e - 2.0) - 1.0)), c);
    if (u_mode > 0.5) c = tyresView(p, c);
    else {
        c = rule(p, u_ry.y, u, c); c = rule(p, u_ry.z, u, c); c = rule(p, u_ry.w, u, c);
        c = bar(p, u_ry.x, u_lvl.x, u_rz.x, u_tone.x, c);
        c = bar(p, u_ry.y, u_lvl.y, u_rz.y, u_tone.y, c);
        c = bar(p, u_ry.z, u_lvl.z, u_rz.z, u_tone.z, c);
        c = bar(p, u_ry.w, u_lvl.w, u_rz.w, u_tone.w, c);
    }
    gl_FragColor = vec4(c.rgb, c.a * inside);
}
`;

const NLINE = MPANEL.slice(0, MPANEL.indexOf('void main() {')).replace(/^\/\/ M Blade's view panel[^\n]*\n(\/\/[^\n]*\n)*/, '// Navi\'s thin lines (see NLINE in shaders.js).\n') + `uniform vec3 u_card;
uniform vec3 u_ca;
uniform vec3 u_cb;
vec4 lrow(vec2 p, float y, float v, float rz, float t, vec4 c) {
    float dy = p.y - y;
    if (y < 0.0 || abs(dy) > 14.0) return c;
    float x0 = u_bx.x, x1 = u_bx.y, L = x1 - x0, f = (p.x - x0) / L;
    float inX = cov(max(x0 - p.x, p.x - x1)), on = step(0.002, v), xv = x0 + clamp(v, 0.0, 1.0) * L;
    vec3 red = vec3(1.0, 0.25, 0.3), col = tone(t);
    vec4 top = vec4(0.0);
    if (u_seg < 6.0) {
        float n = max(u_seg, 1.0), sw = L / n, sx = mod(p.x - x0, sw), fs = (floor((p.x - x0) / sw) + 0.5) / n;
        float inSeg = inX * cov(max(5.0 - sx, sx - (sw - 5.0)));
        float lit = on * step(fs, v + 0.5 / n - 0.001);
        top = over(top, vec4(col, lit * inSeg * cov(abs(dy) - 2.2)));
        top = over(top, vec4(col, 0.3 * lit * inSeg * clamp(1.0 - abs(dy) / 9.0, 0.0, 1.0)));
        top = over(top, vec4(u_cb, 0.5 * inSeg * cov(abs(dy) - 0.7)));
        return over(top, c);
    }
    // the ring and its dot at the level
    float r = length(vec2(p.x - xv, dy));
    top = over(top, vec4(1.0, 1.0, 1.0, on * cov(abs(r - 6.5) - 0.9)));
    top = over(top, vec4(col, on * cov(r - 3.0)));
    top = over(top, vec4(u_ca, 0.9 * on * cov(r - 6.5)));
    // the level, its glow, the hairline with its red end, a small mark at each end
    top = over(top, vec4(col, on * cov(max(x0 - p.x, p.x - xv)) * cov(abs(dy) - 1.7)));
    top = over(top, vec4(col, 0.28 * on * cov(max(x0 - p.x, p.x - xv)) * clamp(1.0 - abs(dy) / 9.0, 0.0, 1.0)));
    top = over(top, vec4(f >= rz ? red : u_cb, (f >= rz ? 0.9 : 0.55) * inX * cov(abs(dy) - 0.7)));
    top = over(top, vec4(u_cb, 0.7 * cov(min(abs(p.x - x0), abs(p.x - x1)) - 0.7) * cov(abs(dy) - 5.0)));
    return over(top, c);
}
vec4 lineWheel(vec4 top, vec2 q, vec2 ctr, float sxn, float syn, float wt, float wy, float bw) {
    vec2 wc = vec2(sxn * (bw + 6.0), syn * wy);
    float dw = rbox(q - wc, vec2(8.0, 23.0), 4.0);
    top = over(top, vec4(wheelTone(wt), cov(dw)));
    top = over(top, vec4(wheelTone(wt), 0.3 * clamp(1.0 - dw / 9.0, 0.0, 1.0)));
    // the line from the wheel out to its readings, a dot at its end
    float tx = (sxn < 0.0 ? u_bx.x : u_bx.y) - ctr.x - sxn * 60.0;
    float lx0 = min(tx, wc.x + sxn * 10.0), lx1 = max(tx, wc.x + sxn * 10.0);
    top = over(top, vec4(u_cb, 0.7 * cov(abs(q.y - wc.y) - 0.7) * step(lx0, q.x) * step(q.x, lx1)));
    top = over(top, vec4(u_cb, cov(length(q - vec2(tx, wc.y)) - 2.6)));
    return top;
}
vec4 lineTyres(vec2 p, vec4 c) {
    vec2 ctr = vec2(0.5 * (u_bx.x + u_bx.y), 0.5 * (u_ry.x + u_ry.y)), q = p - ctr;
    float wy = 0.5 * (u_ry.y - u_ry.x) - 2.0, bl = wy + 34.0, bw = 40.0;
    vec4 top = vec4(0.0);
    // each wheel, its plate and its line lie in their own quarter round the car's middle: the one of this pixel's quarter is drawn
    float sxn = q.x < 0.0 ? -1.0 : 1.0, syn = q.y < 0.0 ? -1.0 : 1.0;
    float wt = q.x < 0.0 ? (q.y < 0.0 ? u_wh.x : u_wh.z) : (q.y < 0.0 ? u_wh.y : u_wh.w);
    top = lineWheel(top, q, ctr, sxn, syn, wt, wy, bw);
    vec2 b = vec2(q.x * (1.0 + 0.2 * clamp((-q.y - 0.25 * bl) / (0.75 * bl), 0.0, 1.0)), q.y);
    float db = rbox(b, vec2(bw, bl), 22.0);
    top = over(top, vec4(1.0, 1.0, 1.0, 0.95 * cov(abs(db) - 0.9)));
    top = over(top, vec4(u_cb, 0.8 * cov(abs(rbox(b - vec2(0.0, -0.36 * bl), vec2(bw - 10.0, 0.13 * bl), 6.0)) - 0.7)));
    top = over(top, vec4(u_cb, 0.8 * cov(abs(rbox(b - vec2(0.0, 0.52 * bl), vec2(bw - 12.0, 0.09 * bl), 5.0)) - 0.7)));
    top = over(top, vec4(u_ca, 0.6 * cov(db)));
    return over(top, c);
}
void main() {
    vec2 p = v_uv * u_size;
    vec4 c = vec4(0.0);
    // the stepped line along the bottom: flat, up at 45 degrees, flat again; it fades at both ends
    float yb = u_size.y - 3.0, sx0 = u_card.x, sh = u_card.y;
    float yl = p.x < sx0 ? yb : p.x < sx0 + sh ? yb - (p.x - sx0) : yb - sh;
    float thick = (p.x >= sx0 && p.x < sx0 + sh) ? 1.0 : 0.7;
    float fade = clamp(p.x / 40.0, 0.0, 1.0) * clamp((u_size.x - p.x) / 70.0, 0.0, 1.0);
    c = over(vec4(1.0, 1.0, 1.0, 0.85 * fade * cov(abs(p.y - yl) - thick) * step(0.5, sh)), c);
    if (u_mode > 0.5) c = lineTyres(p, c);
    else {
        c = lrow(p, u_ry.x, u_lvl.x, u_rz.x, u_tone.x, c);
        c = lrow(p, u_ry.y, u_lvl.y, u_rz.y, u_tone.y, c);
        c = lrow(p, u_ry.z, u_lvl.z, u_rz.z, u_tone.z, c);
        c = lrow(p, u_ry.w, u_lvl.w, u_rz.w, u_tone.w, c);
    }
    gl_FragColor = c;
}
`;

const SHIFTPILLS = `precision mediump float;
varying vec2 v_uv;
uniform vec2 u_size;
uniform float u_n;
uniform float u_lit;
uniform float u_flash;
uniform float u_cw;
uniform float u_gap;
uniform float u_skew;
uniform float u_lean;
uniform vec3 u_color;
uniform vec3 u_red;
uniform float u_off;

void main() {
    float W = u_size.x, H = u_size.y;
    vec2 p = vec2(v_uv.x * W, v_uv.y * H);
    float m = 2.0 * u_n + 1.0;
    float pitch = W / m;
    float k = floor(p.x / pitch);
    float cx = (k + 0.5) * pitch;
    float hw = (pitch - u_gap) * 0.5 - 4.0, hh = H * 0.3, r = 3.0;
    vec2 pp = p - vec2(cx, H * 0.5);
    pp.x += pp.y * 0.6;                                    // slanted, as on the picture
    vec2 q = abs(pp) - vec2(hw - r, hh - r);
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    float side = min(k, m - 1.0 - k);                     // 0 at the outer ends, u_n in the middle
    bool every = u_flash > 0.5;
    bool on = every || side < u_lit - 0.5;
    float t = k / (m - 1.0);
    vec3 col = mix(vec3(0.15, 0.42, 1.0), vec3(0.94, 0.96, 1.0), smoothstep(0.0, 0.42, t));      // blue, white, red
    col = mix(col, vec3(1.0, 0.16, 0.2), smoothstep(0.58, 1.0, t));
    if (every) col = u_red;
    float core = clamp(0.5 - d, 0.0, 1.0);
    float glow = on ? 0.5 * exp(-max(d, 0.0) / 4.0) : 0.0;
    float a = max(core * (on ? 1.0 : u_off * 1.6), glow * (1.0 - core));
    gl_FragColor = vec4(col * (on ? 1.0 : 0.6), a);
}
`;


const SPORTNAV = `// Sport Nav: a navigation-led sport cluster (owner's reference picture, Dec 16 2026), geometry
// measured off the 1398x524 picture x1.373. One whole-panel effect layer, GLSL ES 1.00, 1920x720.
// Top: segmented rev bar x178..1634 y104..141, red from 7. Left: map polygon y165..625, right edge
// slanting (1298,165)->(1069,625) (procedural streets / river / route / arrow; u_st.w cuts it
// see-through for the hosted Waze map). Right: slanted panel (1387,186)->(1881,186)->(1881,573)->
// (1835,618)->(1009,618) for speed, gear, boost and oil, split from the map by blue/red bands.
// Everything above the badge shifted down 28px Dec 28 2026 (owner on-car: black gap under
// the red/blue bands, rev numerals 1 half-cut and 8 hidden by the cluster top arc mask;
// numerals stay flat, no arc, and now sit 28px clear of it). Badge/bottom row unmoved.
// SPORT badge x659..1099 y597..638. Bottom row y652..720: fuel segment bar and dividers here,
// icons/text as widgets. Only live values come as uniforms.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;      // 1920 x 720
uniform vec4 u_st;        // rpm frac (-1 none), red-from frac, shift flash, map hole on
uniform vec4 u_gv;        // boost frac, oil frac, BC page, fuel frac

const vec3 CYAN = vec3(0.10, 0.75, 1.00);
const vec3 BLUE = vec3(0.02, 0.45, 0.95);
const vec3 RED  = vec3(0.92, 0.05, 0.10);
const vec3 INK  = vec3(1.0);

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
float sstep(float a, float b, float x) { return clamp((x - a) / (b - a), 0.0, 1.0); }
void put(inout vec4 a, vec3 c, float k) { k = clamp(k, 0.0, 1.0); a = vec4(mix(a.rgb, c, k), a.a + k - a.a * k); }
vec4 over(vec4 top, vec4 under) {
    float a = top.a + under.a * (1.0 - top.a);
    if (a <= 0.0) return vec4(0.0);
    return vec4((top.rgb * top.a + under.rgb * under.a * (1.0 - top.a)) / a, a);
}
vec4 finP(vec4 a) { return vec4(a.rgb / max(a.a, 0.0001), a.a); }
float hp(vec2 p, vec2 a, vec2 b) { vec2 d = normalize(b - a); return (p.x - a.x) * d.y - (p.y - a.y) * d.x; }
float segD(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
float hash(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
float streets(float u, float spacing, float w) {
    float d = abs(fract(u / spacing) - 0.5) * spacing;
    return cov(d - w);
}

// map polygon: y165..625, left x8, right edge (1298,165)->(1069,625); the hosted
// map's hole rect is this polygon's bounding box (gen_sportnav.py), so the whole
// polygon has map behind it — a narrower rect left a black triangle top right.
float mapD(vec2 p) {
    return max(max(165.0 - p.y, p.y - 625.0),
               max(8.0 - p.x, hp(p, vec2(1298.0, 165.0), vec2(1069.0, 625.0))));
}
// right panel: (1387,186) -> (1881,186) -> (1881,573) -> (1835,618) -> (1009,618) -> up the slant
float panelD(vec2 p) {
    return max(max(186.0 - p.y, p.y - 618.0),
           max(max(hp(p, vec2(1430.0, 186.0), vec2(1881.0, 186.0)), p.x - 1881.0),
           max(hp(p, vec2(1881.0, 573.0), vec2(1835.0, 618.0)),
               hp(p, vec2(1215.0, 618.0), vec2(1430.0, 186.0)))));
}

vec4 fakeMap(vec2 p) {
    vec4 acc = vec4(0.0);
    float shade = hash(floor(p / 78.0));
    vec3 base = mix(vec3(0.010, 0.065, 0.130), vec3(0.018, 0.105, 0.190), shade);
    base *= 0.72 + 0.50 * sstep(620.0, 140.0, p.y);
    put(acc, base, 1.0);
    // dense fine city blocks: three rotated minor grids, as in the picture
    float u1 = p.x * 0.94 + p.y * 0.34, v1 = -p.x * 0.34 + p.y * 0.94;
    float u2 = p.x * 0.71 - p.y * 0.70, v2 = p.x * 0.70 + p.y * 0.71;
    float u3 = p.x * 0.99 - p.y * 0.12, v3 = p.x * 0.12 + p.y * 0.99;
    float minor = max(max(streets(u1, 34.0, 0.7), streets(v1, 41.0, 0.7)),
                  max(max(streets(u2, 52.0, 0.65), streets(v2, 61.0, 0.65)),
                      max(streets(u3, 73.0, 0.6), streets(v3, 86.0, 0.6))));
    float minor2 = max(max(streets(u1 + 17.0, 71.0, 1.0), streets(v1 + 23.0, 83.0, 1.0)),
                       streets(v2 + 31.0, 109.0, 1.0));
    put(acc, vec3(0.09, 0.26, 0.43), minor * 0.48);
    put(acc, vec3(0.15, 0.38, 0.60), minor2 * 0.55);
    // parks: dark teal blobs
    float park = 0.0;
    park = max(park, cov(length((p - vec2(190.0, 455.0)) / vec2(140.0, 38.0)) * 38.0 - 38.0));
    park = max(park, cov(length((p - vec2(980.0, 270.0)) / vec2(105.0, 48.0)) * 48.0 - 48.0));
    park = max(park, cov(length((p - vec2(640.0, 530.0)) / vec2(100.0, 30.0)) * 30.0 - 30.0));
    park = max(park, cov(length((p - vec2(300.0, 215.0)) / vec2(90.0, 30.0)) * 30.0 - 30.0));
    put(acc, vec3(0.015, 0.20, 0.19), park * 0.8);
    // the river, winding down the right of the map
    float rcx = 858.0 + 68.0 * sin((p.y - 140.0) * 0.0095) + 34.0 * sin(p.y * 0.022);
    float rd = abs(p.x - rcx);
    put(acc, vec3(0.030, 0.30, 0.50), cov(rd - 40.0));
    put(acc, vec3(0.10, 0.45, 0.68), cov(abs(rd - 40.0) - 2.0) * 0.8);
    put(acc, vec3(0.05, 0.38, 0.60), cov(rd - 18.0) * 0.55);
    // major streets, brighter
    float maj = 1e5;
    maj = min(maj, segD(p, vec2(8.0, 285.0), vec2(720.0, 235.0)));
    maj = min(maj, segD(p, vec2(105.0, 597.0), vec2(410.0, 137.0)));
    maj = min(maj, segD(p, vec2(400.0, 597.0), vec2(790.0, 165.0)));
    maj = min(maj, segD(p, vec2(8.0, 450.0), vec2(860.0, 410.0)));
    maj = min(maj, segD(p, vec2(230.0, 137.0), vec2(530.0, 597.0)));
    maj = min(maj, segD(p, vec2(660.0, 597.0), vec2(1040.0, 225.0)));
    maj = min(maj, segD(p, vec2(8.0, 195.0), vec2(610.0, 310.0)));
    maj = min(maj, segD(p, vec2(80.0, 597.0), vec2(730.0, 340.0)));
    maj = min(maj, segD(p, vec2(920.0, 597.0), vec2(1180.0, 275.0)));
    maj = min(maj, segD(p, vec2(8.0, 540.0), vec2(560.0, 500.0)));
    // roundabouts
    maj = min(maj, abs(length(p - vec2(285.0, 272.0)) - 48.0));
    maj = min(maj, abs(length(p - vec2(168.0, 448.0)) - 35.0));
    put(acc, vec3(0.38, 0.66, 0.90), cov(maj - 2.8) * 0.92);
    put(acc, vec3(0.60, 0.84, 1.00), cov(maj - 1.2) * 0.92);
    // the glowing route: down from the top, S-bend to the arrow at (494,467), as in the picture
    float rt = 1e5;
    rt = min(rt, segD(p, vec2(494.0, 137.0), vec2(494.0, 205.0)));
    rt = min(rt, segD(p, vec2(494.0, 205.0), vec2(545.0, 255.0)));
    rt = min(rt, segD(p, vec2(545.0, 255.0), vec2(612.0, 300.0)));
    rt = min(rt, segD(p, vec2(612.0, 300.0), vec2(628.0, 355.0)));
    rt = min(rt, segD(p, vec2(628.0, 355.0), vec2(575.0, 408.0)));
    rt = min(rt, segD(p, vec2(575.0, 408.0), vec2(505.0, 445.0)));
    rt = min(rt, segD(p, vec2(505.0, 445.0), vec2(494.0, 495.0)));
    rt = min(rt, segD(p, vec2(494.0, 495.0), vec2(494.0, 597.0)));
    put(acc, vec3(0.0, 0.85, 1.0), exp(-rt / 9.0) * 0.55);
    put(acc, vec3(0.25, 0.95, 1.0), cov(rt - 4.2));
    put(acc, vec3(0.85, 1.0, 1.0), cov(rt - 1.6));
    // the red navigation arrow, tip (494,467), white-edged
    float tri = max(467.0 - p.y, max((494.0 - (p.y - 467.0) * 0.78) - p.x,
                                     p.x - (494.0 + (p.y - 467.0) * 0.78)));
    tri = max(tri, p.y - 520.0);
    put(acc, INK, cov(tri - 4.0));
    put(acc, RED, cov(tri));
    return acc;
}

// thin outlined segment bar (boost/oil: 10 segs; fuel: 8), lit segs filled blue
vec3 segBarCol(vec2 p, float x0, float x1, float y, float halfH, float n, float frac, inout float k) {
    float t = (p.x - x0) / (x1 - x0);
    float seg = floor(t * n);
    float fx = fract(t * n), segW = (x1 - x0) / n;
    float dx = min(fx, 1.0 - fx) * segW, dy = halfH - abs(p.y - y);
    float inBar = step(0.0, t) * step(t, 1.0) * step(0.0, dy);
    float edge = cov(min(dx, dy) - 0.7);
    float lit = step(seg + 0.5, frac * n) * step(0.0, frac) * step(1.6, dx);
    k = inBar * max(edge * 0.55, lit);
    return mix(vec3(0.35, 0.55, 0.75), CYAN, lit);
}

void main() {
    vec2 p = v_uv * u_size;
    vec4 acc = vec4(0.0, 0.0, 0.0, 1.0);

    // ---- the map (or the hole for the real one); BC page 1 (u_gv.z) is now
    //      playing over the whole polygon: deep-blue plate under the cover
    //      wash / art / text widgets, no fake streets (owner Dec 28 2026) ----
    float dMap = mapD(p);
    if (u_gv.z > 0.5) {
        vec3 plate = mix(vec3(0.006, 0.055, 0.15), vec3(0.002, 0.020, 0.06),
                         clamp((p.x - 8.0) / 1290.0 * 0.6 + (p.y - 165.0) / 460.0 * 0.4, 0.0, 1.0));
        plate += vec3(0.015, 0.08, 0.19) * exp(-abs(p.x - 420.0) / 160.0);
        put(acc, plate, cov(dMap) * 0.98);
    } else if (u_st.w < 0.5) {
        vec4 m = finP(fakeMap(p - vec2(0.0, 28.0)));   // map art drawn in pre-shift coords
        m.a *= cov(dMap);
        acc = over(m, acc);
        put(acc, vec3(0.0), (sstep(80.0, 8.0, p.x) * 0.55 + sstep(563.0, 625.0, p.y) * 0.35) * cov(dMap));
    }
    put(acc, CYAN, cov(abs(dMap + 1.0) - 0.8) * 0.55);
    // BC page dots, bottom left inside the polygon
    float dot0 = cov(length(p - vec2(70.0, 593.0)) - 5.0);
    float dot1 = cov(length(p - vec2(100.0, 593.0)) - 5.0);
    put(acc, CYAN, (u_gv.z > 0.5 ? dot1 : dot0) * 0.9);
    put(acc, vec3(0.35, 0.45, 0.60), (u_gv.z > 0.5 ? dot0 : dot1) * 0.55);

    // ---- blue / red diagonal light bands hugging the panel slant (edge s=1387) ----
    float s = p.x + (p.y - 186.0) * 0.875;
    float bandY = step(146.0, p.y) * step(p.y, 628.0);
    // picture: a WIDE deep-blue band left of the panel slant, then a thin red
    // line hugging the slant, black gap between them (panel edge s=1387)
    // picture: blue and red bands sit ADJACENT, hugging the map side, black
    // gap between the red band and the panel slant (s=1387)
    // the bands lean less than the panel slant: picture top centre x1208 at
    // y165, bottom centre x947 at y625 -> slope 0.57, not the panel's 0.875
    float sb = p.x + (p.y - 165.0) * 0.498;
    // translucent like the picture: solid colour at partial alpha, the map
    // streets show through; edges crisp, only a whisper of glow
    float blueStrip = smoothstep(1285.0, 1293.0, sb) * smoothstep(1341.0, 1333.0, sb);
    put(acc, mix(vec3(0.01, 0.22, 0.62), vec3(0.03, 0.38, 0.85), clamp((sb - 1285.0) / 56.0, 0.0, 1.0)),
        blueStrip * bandY * 0.58);
    float redStrip = smoothstep(1333.0, 1341.0, sb) * smoothstep(1381.0, 1373.0, sb);
    put(acc, vec3(0.85, 0.05, 0.10), redStrip * bandY * 0.62);

    // ---- the right panel ----
    float dP = panelD(p);
    vec3 panel = mix(vec3(0.006, 0.055, 0.15), vec3(0.002, 0.020, 0.06),
                     clamp((p.x - 1009.0) / 872.0 * 0.6 + (p.y - 186.0) / 432.0 * 0.4, 0.0, 1.0));
    panel += vec3(0.015, 0.08, 0.19) * exp(-abs(s - 1620.0) / 80.0);
    panel += vec3(0.018, 0.085, 0.19) * exp(-abs(s - 1950.0) / 46.0);   // sheen band at the right edge
    panel += vec3(0.012, 0.055, 0.13) * exp(-abs(s - 2080.0) / 30.0);
    panel += vec3(0.10, 0.02, 0.03) * exp(-abs(s - 1460.0) / 55.0);
    put(acc, panel, cov(dP) * 0.98);
    put(acc, CYAN, exp(-abs(dP) / 5.0) * 0.38);            // frame glow
    put(acc, CYAN, cov(abs(dP + 1.0) - 0.9) * 0.9);
    put(acc, CYAN, cov(abs(dP + 16.0) - 0.7) * 0.30);
    // boost / oil inset box lines
    float ln = 1e5;
    ln = min(ln, segD(p, vec2(1531.0, 430.0), vec2(1852.0, 430.0)));
    ln = min(ln, segD(p, vec2(1531.0, 430.0), vec2(1486.0, 516.0)));
    ln = min(ln, segD(p, vec2(1486.0, 516.0), vec2(1852.0, 516.0)));
    ln = min(ln, segD(p, vec2(1486.0, 516.0), vec2(1452.0, 590.0)));
    ln = min(ln, segD(p, vec2(1452.0, 590.0), vec2(1840.0, 590.0)));
    // the gear cell: hairline over the gear, slanted divider right of it (picture)
    ln = min(ln, segD(p, vec2(1330.0, 430.0), vec2(1531.0, 430.0)));
    ln = min(ln, segD(p, vec2(1452.0, 590.0), vec2(1531.0, 430.0)));
    put(acc, CYAN, exp(-ln / 4.5) * 0.35);                  // inset lines glow
    put(acc, CYAN, cov(ln - 0.8) * 0.7);
    put(acc, CYAN, exp(-abs(p.y - 616.0) / 3.0) * step(1080.0, p.x) * step(p.x, 1860.0) * cov(dP) * 0.5);
    float bk;
    put(acc, segBarCol(p, 1531.0, 1833.0, 474.0, 5.5, 9.0, u_gv.x, bk), bk);
    put(acc, segBarCol(p, 1531.0, 1833.0, 557.0, 5.5, 9.0, u_gv.y, bk), bk);

    // ---- the segmented rev bar across the top: x178..1634, y104..141 ----
    // a parallelogram like the picture: top edge shifted 30px right of the
    // bottom, segment cuts parallel to the slanted ends
    float dBar = max(max(104.0 - p.y, p.y - 141.0),
                 max(hp(p, vec2(178.0, 141.0), vec2(208.0, 104.0)),
                     hp(p, vec2(1664.0, 104.0), vec2(1634.0, 141.0))));
    float t = (p.x - 178.0 - (141.0 - p.y) / 37.0 * 30.0) / 1456.0;
    float seg = floor(t * 8.0);
    float cut = fract(t * 8.0);
    float gap = step(0.02, cut) * step(cut, 0.98);
    // continuous fill (owner Dec 28: whole-segment jumps, no transition): the
    // lit edge sits at the exact rpm fraction inside a segment; rpm itself
    // arrives exp-smoothed (rpmF, tau 120ms) so the edge glides. Owner Dec 28
    // on-car: the fill looked blurry -- the first cut softened the edge over
    // ~8px. Now a 1.5px anti-aliased edge, a brighter lit colour against a
    // darker unlit segment, and a crisp 2px bright-red leading edge
    // (owner Dec 28: red, not white; hotter red-orange inside the red zone
    // so it stays visible against the lit red segment).
    float lit = clamp((u_st.x - t) * 1456.0 / 1.5 + 0.5, 0.0, 1.0) * step(0.0, u_st.x);
    float redSeg = step(u_st.y * 8.0 - 0.5, seg);
    vec3 litCol = mix(vec3(0.05, 0.55, 1.00), vec3(0.40, 0.92, 1.00), sstep(141.0, 104.0, p.y));
    vec3 barCol = mix(vec3(0.008, 0.07, 0.16), litCol, lit);
    barCol = mix(barCol, mix(vec3(0.28, 0.015, 0.03), vec3(1.00, 0.10, 0.14), max(lit, 0.55)), redSeg);
    if (u_st.z > 0.5) barCol = mix(barCol, INK, 0.65);
    put(acc, barCol, cov(dBar) * gap * step(0.0, t) * step(t, 1.0));
    float lead = cov(abs((u_st.x - t) * 1456.0) - 1.0) * step(0.001, u_st.x) * step(u_st.x, 0.999);
    put(acc, mix(vec3(1.00, 0.06, 0.10), vec3(1.00, 0.32, 0.06), redSeg), lead * cov(dBar) * gap);
    put(acc, CYAN, exp(-abs(p.y - 144.0) / 4.0) * step(163.0, p.x) * step(p.x, 1634.0) * 0.35);

    // ---- divider under map/panel, blue into red ----
    float divT = clamp((p.x - 660.0) / 1221.0, 0.0, 1.0);
    vec3 divCol = mix(vec3(0.05, 0.55, 1.0), vec3(0.95, 0.06, 0.12), divT);
    float divX = step(10.0, p.x) * step(p.x, 1881.0);
    put(acc, divCol, exp(-abs(p.y - 632.0) / 4.0) * divX * 0.55);   // glow
    put(acc, divCol, cov(abs(p.y - 632.0) - 1.1) * divX * 0.95);    // upper line
    put(acc, divCol, exp(-abs(p.y - 642.0) / 3.0) * divX * 0.35);
    put(acc, divCol, cov(abs(p.y - 642.0) - 0.8) * divX * 0.8);     // lower line

    // ---- the SPORT trapezoid badge: x659..1099, y597..638, top narrower ----
    float dBadge = max(max(588.0 - p.y, p.y - 650.0),
                   max(hp(p, vec2(690.0, 650.0), vec2(762.0, 588.0)),
                   max(hp(p, vec2(1048.0, 588.0), vec2(1124.0, 619.0)),
                       hp(p, vec2(1124.0, 619.0), vec2(1058.0, 650.0)))));
    put(acc, vec3(0.004, 0.02, 0.05), cov(dBadge) * 0.97);
    vec3 badgeEdge = mix(vec3(0.05, 0.55, 1.0), vec3(0.95, 0.06, 0.12), clamp((p.x - 705.0) / 407.0, 0.0, 1.0));
    put(acc, badgeEdge, exp(-abs(dBadge) / 6.0) * 0.5);
    put(acc, badgeEdge, cov(abs(dBadge + 1.5) - 1.8));
    // checkered flag, skewed, left of the SPORT word
    vec2 fq = vec2(p.x + (p.y - 619.0) * 0.45, p.y);
    float inFlag = step(812.0, fq.x) * step(fq.x, 864.0) * step(604.0, p.y) * step(p.y, 634.0);
    float check = step(0.5, fract(floor((fq.x - 812.0) / 13.0) * 0.5 + floor((p.y - 604.0) / 10.0) * 0.5));
    put(acc, INK, inFlag * check * cov(dBadge));
    put(acc, vec3(0.05), inFlag * (1.0 - check) * cov(dBadge));

    // ---- bottom row y652..720: black, hairline on top, fuel segments, dividers ----
    put(acc, vec3(0.0), step(652.0, p.y));
    put(acc, vec3(0.35, 0.45, 0.60), cov(abs(p.y - 652.0) - 0.7) * 0.8);
    float fk;
    put(acc, segBarCol(p, 345.0, 545.0, 686.0, 5.0, 8.0, u_gv.w, fk), fk);
    float vdiv = max(cov(abs(p.x - 288.0) - 0.7), cov(abs(p.x - 1732.0) - 0.7))
               * step(666.0, p.y) * step(p.y, 706.0);
    put(acc, vec3(0.45, 0.52, 0.65), vdiv * 0.8);

    vec4 scene = finP(acc);
    if (u_st.w > 0.5) scene.a *= smoothstep(-3.0, -0.5, dMap);
    // BMW's gear-letter window in the bottom strip stays uncovered (x1380..1460,
    // as in every other theme): covering it makes BMW draw a black box over the
    // panel at x1406..1597, y342..419 (visible.js).
    if (p.y >= 652.0 && p.x >= 1380.0 && p.x < 1460.0) scene.a = 0.0;
    // (A Cavallino map-cut block pasted here Dec 18 2026 referenced u_hole/dH/rr,
    // none declared in this shader, so Sport Nav did not compile at all; removed
    // Dec 23 2026. Sport Nav's own map cut is the u_st.w line above.)
    gl_FragColor = scene;
}
`;



// Cavallino: Italian supercar cluster after the owner's reference picture (Dec 18 2026).
// GLSL ES 1.00, panel 1920x720, split over FOUR effect layers (Dec 23 2026): as one
// whole-panel shader it was 13,996 inlined tokens, far past the 8,748 known to hold
// on a car (8,724 crashed another car's display; tools/shader_budget.js), so switching
// to it risked the KOMBI dropping the theme. The split keeps the exact drawing code
// and order, one program per layer, each well under the budget:
//   CAVALLINO (base, full panel): carbon-weave ground with red corner glow, the
//     streamlined cowl (thin red rim, blue-black gradient, diagonal sheen), gear
//     backdrop block, the music page's dim red-black panel. Opaque; cuts BMW's
//     gear-letter window and the BC map region see-through.
//   CAVTACH (x560..1360): the big yellow tachometer (0..8 x1000, red zone 6.5..8,
//     black needle with red tip, shift-light segments in the bezel top).
//   CAVGAUGES (x1240..1740, y50..580): the three small round gauges cascading on
//     the right (boost / oil temp / water temp), BC page 0 only.
//   CAVBAR (x80..1840, y440..720): BC page dots, G-force circle, the manettino
//     mode bar (red highlight follows the drive mode) and the self-drawn bottom
//     row y652..720 with fuel segments -- drawn over the tach layer, as the mode
//     bar overlaps the dial's bottom edge. Cuts the gear-letter window too.
// BMW's gear-letter window x1380..1460 in the bottom strip is cut see-through
// (covering it makes BMW draw a black box, visible.js). Numerals/labels are text
// widgets; only live values come as uniforms. Layer-local px + u_org = panel px.
const CAVALLINO = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;      // 1920 x 720
uniform vec4 u_st;        // rpm frac of 8000 (-1 none), drive-mode index 0..4 (-1 none), shift flash, fuel frac
uniform vec4 u_gv;        // boost frac, oil frac, coolant frac, lateral g / 1.2 (signed)
uniform vec4 u_pw;        // longitudinal g / 1.2 (signed), BC page (0 gauges, 1 music, 2 map)
uniform vec4 u_hole;      // map window x, y, w, h px (w 0 = none): cut see-through on BC page 2

const vec3 RED = vec3(0.90, 0.04, 0.08);
const vec3 INK = vec3(0.02, 0.02, 0.03);

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
float sstep(float a, float b, float x) { return clamp((x - a) / (b - a), 0.0, 1.0); }
void put(inout vec4 a, vec3 c, float k) { k = clamp(k, 0.0, 1.0); a = vec4(mix(a.rgb, c, k), a.a + k - a.a * k); }
vec4 finP(vec4 a) { return vec4(a.rgb / max(a.a, 0.0001), a.a); }
float segD(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
float rbox(vec2 p, vec2 c, vec2 b, float r) {
    vec2 q = abs(p - c) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
float hp2(vec2 p, vec2 a, vec2 b) { vec2 d = normalize(b - a); return (p.x - a.x) * d.y - (p.y - a.y) * d.x; }
float smax(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0); return mix(b, a, h) + k * h * (1.0 - h); }
float smin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float cowlD(vec2 p) {
    vec2 q = p - vec2(960.0, 338.0);
    float rx = 806.0 - 24.0 * sstep(338.0, 70.0, p.y);
    float ry = q.y < 0.0 ? 298.0 : 280.0;
    float n = q.y < 0.0 ? 4.1 : 3.3;
    vec2 t = vec2(abs(q.x) / rx, abs(q.y) / ry);
    float d = (pow(pow(t.x, n) + pow(t.y, n), 1.0 / n) - 1.0) * 268.0;
    d = smax(d, p.y - 614.0, 26.0);
    d = smin(d, rbox(p, vec2(960.0, 608.0), vec2(448.0, 27.0), 27.0), 42.0);
    return d;
}

void main() {
    vec2 p = v_uv * u_size;
    vec4 acc = vec4(0.0, 0.0, 0.0, 1.0);
    vec2 c = vec2(960.0, 308.0);          // tachometer centre (the music panel clears its bezel)
    float rr = length(p - c);

    // ---- carbon-fibre weave: 2x2 twill cells, alternating diagonal strands ----
    vec2 cell = floor(p / 13.0);
    float weave = mod(cell.x + cell.y, 2.0);
    float diag = weave > 0.5 ? fract((p.x + p.y) / 13.0) : fract((p.x - p.y) / 13.0);
    float strand = sin(diag * 3.14159);
    vec3 carbon = vec3(0.012 + 0.052 * strand * strand) * (weave > 0.5 ? 1.0 : 0.72);
    carbon *= 0.55 + 0.75 * sstep(720.0, 0.0, p.y);
    carbon += vec3(0.10, 0.13, 0.19) * exp(-abs(p.x - p.y * 1.4 - 500.0) / 260.0);
    carbon += vec3(0.09, 0.12, 0.18) * exp(-abs(p.x + p.y * 1.2 - 1750.0) / 300.0);
    put(acc, carbon, 1.0);
    // red ambient reflections in the corners + vignette
    float corner = exp(-length(p - vec2(0.0, 720.0)) / 420.0) + exp(-length(p - vec2(1920.0, 720.0)) / 420.0)
                 + 0.5 * exp(-length(p - vec2(0.0, 0.0)) / 380.0) + 0.5 * exp(-length(p - vec2(1920.0, 0.0)) / 380.0);
    put(acc, vec3(0.65, 0.03, 0.05), corner * 0.10);
    float vig = sstep(0.55, 1.25, length((p - vec2(960.0, 360.0)) / vec2(1050.0, 430.0)));
    put(acc, vec3(0.0), vig * 0.45);

    // ---- one instrument cowl over the carbon: streamlined outer contour,
    //      sides low, dial bursting through the top, bottom narrowing to the
    //      manettino bar; content sits directly inside, no separate panels ----
    float dH = cowlD(p);
    put(acc, vec3(0.0), exp(-max(dH, 0.0) / 26.0) * step(0.0, dH) * 0.75);                // cowl shadow on carbon
    put(acc, vec3(0.55, 0.02, 0.04), exp(-max(dH, 0.0) / 55.0) * step(0.0, dH) * exp(-abs(p.y - 605.0) / 90.0) * 0.30); // red glow under cowl
    vec3 cowl = mix(vec3(0.045, 0.055, 0.105), vec3(0.004, 0.005, 0.016), sstep(60.0, 610.0, p.y));
    cowl += vec3(0.07, 0.09, 0.17) * exp(-abs(p.x + p.y * 0.55 - 700.0) / 170.0) * step(p.x, 960.0);
    cowl += vec3(0.08, 0.08, 0.18) * exp(-abs(p.x - p.y * 0.55 - 1220.0) / 170.0) * step(960.0, p.x);
    cowl += vec3(0.10, 0.11, 0.13) * exp(-abs(p.y - 78.0) / 46.0) * 0.5;  // top sheen
    put(acc, cowl, cov(dH));
    put(acc, RED, exp(-abs(dH) / 11.0) * 0.30);
    put(acc, RED, cov(abs(dH + 1.0) - 1.0) * 0.95);                       // red line round the cowl
    put(acc, vec3(0.50, 0.06, 0.08), cov(abs(dH + 6.0) - 0.7) * 0.65);    // inner hairline
    put(acc, vec3(0.85, 0.88, 0.95), cov(abs(dH + 2.5) - 0.8) * sstep(240.0, 70.0, p.y) * 0.35); // top edge highlight
    // gear slanted backdrop block, left inside the cowl
    float dGear = max(max(hp2(p, vec2(430.0, 428.0), vec2(520.0, 298.0)),
                          hp2(p, vec2(520.0, 298.0), vec2(655.0, 298.0))),
                      max(hp2(p, vec2(655.0, 298.0), vec2(655.0, 428.0)),
                          hp2(p, vec2(655.0, 428.0), vec2(430.0, 428.0))));
    put(acc, mix(vec3(0.09, 0.10, 0.13), vec3(0.01, 0.01, 0.02), sstep(298.0, 428.0, p.y)), cov(dGear) * 0.92);
    put(acc, vec3(0.85, 0.88, 0.95), cov(abs(dGear + 1.0) - 0.9) * step(p.x, 600.0) * 0.7);
    put(acc, RED, cov(abs(p.y - 428.0) - 0.9) * step(430.0, p.x) * step(p.x, 655.0) * 0.85);
    put(acc, vec3(0.35, 0.37, 0.43), cov(abs(p.y - 268.0) - 0.6) * step(250.0, p.x) * step(p.x, 640.0) * 0.6);
    put(acc, vec3(0.35, 0.37, 0.43), cov(abs(p.y - 462.0) - 0.6) * step(250.0, p.x) * step(p.x, 640.0) * 0.5);

    // ---- right BC widget: page 1 now playing (the gauges and the map hole
    //      live on their own layers / the cut at the end) ----
    float bc = u_pw.y;
    if (bc > 0.5 && bc < 1.5) {
        // music page, no panel frame (owner, Dec 18 2026): the cover wash fills
        // the cowl's whole right region -- inside the cowl outline (dH), clear of
        // the dial bezel (rr), above the page dots. This is the dim red-black
        // base under the wash (and the whole backdrop when nothing plays);
        // paintCavallinoSail in hud.js masks the wash by this same region.
        float dR = max(max(dH + 7.0, 295.0 - rr), max(1100.0 - p.x, p.y - 545.0));
        vec3 pan = mix(vec3(0.055, 0.028, 0.042), vec3(0.006, 0.004, 0.010), sstep(60.0, 545.0, p.y));
        pan += vec3(0.10, 0.02, 0.03) * exp(-abs(p.x - p.y * 0.6 - 1180.0) / 170.0);
        put(acc, pan, cov(dR));
        // cover-art frame behind the mediaart widget (1430,128,160x160)
        float dArt = rbox(p, vec2(1510.0, 208.0), vec2(84.0, 84.0), 12.0);
        put(acc, vec3(0.02, 0.02, 0.03), cov(dArt));
        put(acc, RED, cov(abs(dArt + 1.0) - 1.0) * 0.9);
    }
    vec4 scene = finP(acc);
    // BMW's gear-letter window in the bottom strip stays uncovered (x1380..1460):
    // covering it makes BMW draw a black box over the panel (visible.js)
    if (p.y >= 652.0 && p.x >= 1380.0 && p.x < 1460.0) scene.a = 0.0;
    // BC map page, no frame (owner, Dec 18 2026): cut the cowl's whole right
    // region see-through for the hosted Waze map -- the same region the music
    // wash fills (inside the cowl, clear of the dial, above the page dots),
    // so the map itself takes the streamlined shape. u_hole is only the gate;
    // its rect is the region's bounding box for hosting the map layer.
    if (u_hole.z > 0.0) {
        float dR = max(max(dH + 7.0, 295.0 - rr), max(1100.0 - p.x, p.y - 545.0));
        scene.a *= clamp(dR + 0.5, 0.0, 1.0);
    }
    gl_FragColor = scene;
}
`;

const CAVTACH = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec2 u_org;       // layer origin in panel px
uniform vec4 u_st;        // rpm frac of 8000 (-1 none), drive-mode index, shift flash, fuel frac
uniform vec4 u_pw;        // longitudinal g / 1.2 (signed), BC page (2 = map: cut see-through)

const vec3 RED = vec3(0.90, 0.04, 0.08);
const vec3 INK = vec3(0.02, 0.02, 0.03);

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
float sstep(float a, float b, float x) { return clamp((x - a) / (b - a), 0.0, 1.0); }
void put(inout vec4 a, vec3 c, float k) { k = clamp(k, 0.0, 1.0); a = vec4(mix(a.rgb, c, k), a.a + k - a.a * k); }
vec4 finP(vec4 a) { return vec4(a.rgb / max(a.a, 0.0001), a.a); }
float ang(vec2 p, vec2 c) {
    float a = degrees(atan(p.y - c.y, p.x - c.x));
    return a < 0.0 ? a + 360.0 : a;
}
float needle(vec2 p, vec2 c, float frac, float a0, float sweep, float len, float tail, float w) {
    float a = radians(a0 + clamp(frac, 0.0, 1.0) * sweep);
    vec2 dir = vec2(cos(a), sin(a));
    vec2 q = p - c;
    float t = dot(q, dir);
    float side = abs(dot(q, vec2(-dir.y, dir.x)));
    float taper = w * (1.0 - 0.78 * clamp(t / len, 0.0, 1.0));
    return cov(max(side - taper, max(t - len, -tail - t)));
}
float tick(float f, float rr, float n, float sweepDeg, float r0, float r1, float halfW) {
    float arc = abs(fract(f * n + 0.5) - 0.5) / n * sweepDeg * 0.0174533 * rr;
    return cov(arc - halfW) * step(r0, rr) * step(rr, r1) * step(0.0, f) * step(f, 1.0);
}

void main() {
    vec2 p = v_uv * u_size + u_org;
    vec4 acc = vec4(0.0);
    vec2 c = vec2(960.0, 308.0);          // tachometer centre (bezel top y25, clear of the panel edge)
    float rr = length(p - c);
    float a = ang(p, c);

    // ---- central yellow tachometer: yellow r245, metal bezel to r283, centre (960,308) so the bezel top (y25) and shift lights stay on-panel ----
    float f = (a - 135.0) / 270.0;                    // 0 lower-left, 0.5 top, 1 lower-right
    if (a < 135.0) f = (a + 225.0) / 270.0;
    put(acc, vec3(0.0), exp(-max(rr - 283.0, 0.0) / 22.0) * 0.65);        // dial shadow
    float hl = 0.30 + 0.70 * clamp(dot(normalize(p - c + vec2(0.001)), normalize(vec2(-0.55, -0.84))) * 0.5 + 0.5, 0.0, 1.0);
    put(acc, vec3(0.16, 0.16, 0.18) * (0.5 + hl), cov(rr - 283.0));       // bezel
    put(acc, vec3(0.55, 0.56, 0.60) * hl, cov(abs(rr - 281.0) - 1.6));    // polished edge
    put(acc, RED, cov(abs(rr - 287.0) - 0.9) * 0.85);                     // red pinstripe
    put(acc, RED, exp(-abs(rr - 257.0) / 10.0) * 0.20);
    put(acc, vec3(0.05, 0.05, 0.06), cov(rr - 265.0));                    // inner bezel ring
    // shift lights: small segments embedded in the bezel top, centred on the
    // dial's top (270 deg) and symmetric about it (owner, Dec 18 2026): the
    // 13 segments span 232..308 deg with the middle segment centred at 270,
    // and each segment is drawn centred in its cell so both ends of the
    // strip carry the same gap (drawing only the cell's right half left the
    // strip looking shifted to one side).
    float segF = (a - 232.0) / 76.0;
    float segCell = fract(segF * 13.0);
    float inSeg = step(0.0, segF) * step(segF, 1.0) * step(253.0, rr) * step(rr, 261.0)
                * step(0.225, segCell) * step(segCell, 0.775);
    // 13 segments map evenly onto 0..8000 rpm: segment i lights when the
    // needle reaches its number, i.e. centre (i+0.5)/13 of full scale
    // (~615 rpm per segment; 5800 rpm lights 9, 7200 lights 12).
    float lit = step((floor(segF * 13.0) + 0.5) / 13.0, u_st.x);
    float flash = u_st.z > 0.5 ? 1.0 : 0.0;
    put(acc, vec3(0.34, 0.04, 0.05), inSeg * 0.95);                       // unlit dark red, visible so the whole centred strip reads
    put(acc, mix(vec3(1.0, 0.10, 0.12), vec3(1.0, 0.35, 0.35), flash),
        inSeg * max(lit, flash * step(0.0, u_st.x)));
    put(acc, RED, inSeg * lit * exp(-abs(rr - 257.0) / 13.0) * 0.45);
    // yellow face: radial gradient, centre bright, edge deep; inner rings
    vec3 face = mix(vec3(1.00, 0.83, 0.04), vec3(0.98, 0.68, 0.00), pow(clamp(rr / 245.0, 0.0, 1.0), 2.2));
    face += vec3(0.06, 0.05, 0.0) * exp(-length(p - c - vec2(-70.0, -80.0)) / 190.0);
    put(acc, face, cov(rr - 245.0));
    put(acc, vec3(0.82, 0.58, 0.0), cov(abs(rr - 151.0) - 0.9) * 0.55);
    put(acc, vec3(0.82, 0.58, 0.0), cov(abs(rr - 157.0) - 0.7) * 0.40);
    put(acc, vec3(0.78, 0.52, 0.0), cov(abs(rr - 243.0) - 1.6));
    // ticks like the reference: hairline minors every 100 rpm, mediums every
    // 500, long majors at each 1000 carrying the numerals; red zone 6.5..8 is
    // a solid outer band with red majors, not segmented blocks
    float inTick = step(0.0, f) * step(f, 1.0);
    put(acc, RED, inTick * step(0.8125, f) * step(225.0, rr) * step(rr, 242.0) * 0.96);
    put(acc, INK, tick(f, rr, 80.0, 270.0, 229.0, 240.0, 1.0) * 0.85);
    put(acc, INK, tick(f, rr, 16.0, 270.0, 222.0, 240.0, 1.6) * 0.95);
    put(acc, INK, tick(f, rr, 8.0, 270.0, 213.0, 242.0, 2.6));
    put(acc, vec3(1.0, 0.06, 0.08), tick(f, rr, 8.0, 270.0, 213.0, 242.0, 2.6) * step(0.8125, f));
    put(acc, INK, cov(abs(rr - 241.5) - 1.1) * inTick * 0.9);            // outer tick ring line
    // needle: shadow, black body, red tip, red tail dot, metal hub
    if (u_st.x >= 0.0) {
        put(acc, vec3(0.25, 0.16, 0.0), needle(p, c + vec2(6.0, 8.0), u_st.x, 135.0, 270.0, 222.0, 40.0, 5.2) * 0.35);
        put(acc, INK, needle(p, c, u_st.x, 135.0, 270.0, 227.0, 42.0, 5.2));
        float na = radians(135.0 + clamp(u_st.x, 0.0, 1.0) * 270.0);
        vec2 nd = vec2(cos(na), sin(na));
        put(acc, RED, needle(p, c + nd * 151.0, u_st.x, 135.0, 270.0, 76.0, 0.0, 1.9));
        put(acc, RED, cov(length(p - (c - nd * 50.0)) - 8.0));
    }
    // glass sheen over the face
    float sheen = exp(-abs(dot(p - c, normalize(vec2(0.65, 1.0))) + 118.0) / 85.0);
    put(acc, vec3(1.0, 0.98, 0.90), sheen * cov(rr - 245.0) * 0.13);
    put(acc, vec3(1.0), exp(-abs(rr - 234.0) / 26.0) * sstep(0.2, 0.9, hl) * step(rr, 245.0) * 0.10);
    put(acc, vec3(0.07, 0.07, 0.08), cov(rr - 30.0));
    put(acc, vec3(0.45, 0.46, 0.50) * (0.5 + hl), cov(abs(rr - 30.0) - 1.6));
    put(acc, vec3(0.20), cov(rr - 9.0));
    put(acc, vec3(0.85), cov(length(p - c - vec2(-8.0, -10.0)) - 4.0) * 0.7);

    vec4 scene = finP(acc);
    // BC map page: cut the map region see-through (the base layer's exact cut
    // also follows the cowl outline; near the dial that edge never binds, so
    // the dial-clearance terms alone reproduce it where this layer draws)
    if (u_pw.y > 1.5) {
        float dR = max(max(295.0 - rr, 1100.0 - p.x), p.y - 545.0);
        scene.a *= clamp(dR + 0.5, 0.0, 1.0);
    }
    gl_FragColor = scene;
}
`;

const CAVGAUGES = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec2 u_org;       // layer origin in panel px
uniform vec4 u_gv;        // boost frac, oil frac, coolant frac, lateral g / 1.2 (signed)
uniform vec4 u_pw;        // longitudinal g / 1.2 (signed), BC page (0 gauges, 1 music, 2 map)

const vec3 RED = vec3(0.90, 0.04, 0.08);
const vec3 INK = vec3(0.02, 0.02, 0.03);

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
void put(inout vec4 a, vec3 c, float k) { k = clamp(k, 0.0, 1.0); a = vec4(mix(a.rgb, c, k), a.a + k - a.a * k); }
vec4 finP(vec4 a) { return vec4(a.rgb / max(a.a, 0.0001), a.a); }
float ang(vec2 p, vec2 c) {
    float a = degrees(atan(p.y - c.y, p.x - c.x));
    return a < 0.0 ? a + 360.0 : a;
}
float needle(vec2 p, vec2 c, float frac, float a0, float sweep, float len, float tail, float w) {
    float a = radians(a0 + clamp(frac, 0.0, 1.0) * sweep);
    vec2 dir = vec2(cos(a), sin(a));
    vec2 q = p - c;
    float t = dot(q, dir);
    float side = abs(dot(q, vec2(-dir.y, dir.x)));
    float taper = w * (1.0 - 0.78 * clamp(t / len, 0.0, 1.0));
    return cov(max(side - taper, max(t - len, -tail - t)));
}
float tick(float f, float rr, float n, float sweepDeg, float r0, float r1, float halfW) {
    float arc = abs(fract(f * n + 0.5) - 0.5) / n * sweepDeg * 0.0174533 * rr;
    return cov(arc - halfW) * step(r0, rr) * step(rr, r1) * step(0.0, f) * step(f, 1.0);
}
vec4 gauge(vec4 acc, vec2 p, vec2 c, float r, float frac, float redFrom) {
    vec2 q = p - c;
    float rr = length(q);
    float d = rr - r;
    put(acc, vec3(0.0), exp(-max(d, 0.0) / 14.0) * 0.55);                 // drop shadow
    vec3 face = mix(vec3(0.055, 0.06, 0.075), vec3(0.012, 0.012, 0.018), clamp(rr / r, 0.0, 1.0));
    face += vec3(0.05, 0.055, 0.07) * exp(-length(q - vec2(-r * 0.35, -r * 0.4)) / (r * 0.75));
    put(acc, face, cov(d));
    float a = ang(p, c);
    float f = (a - 150.0) / 240.0;
    if (a < 150.0) f = (a + 210.0) / 240.0;
    float inArc = step(0.0, f) * step(f, 1.0);
    float minor = tick(f, rr, 50.0, 240.0, r - 12.0, r - 6.0, 0.7);
    float major = tick(f, rr, 10.0, 240.0, r - 16.0, r - 6.0, 1.2);
    put(acc, vec3(0.80, 0.82, 0.86), max(minor, major) * 0.9);
    put(acc, RED, inArc * step(redFrom, f) * step(r - 15.0, rr) * step(rr, r - 5.0) * 0.95);
    put(acc, vec3(0.35, 0.37, 0.42), cov(abs(rr - (r - 26.0)) - 0.8) * 0.5);   // inner ring
    if (frac >= 0.0) {
        put(acc, vec3(0.0), needle(p, c + vec2(3.0, 4.0), frac, 150.0, 240.0, r - 24.0, 13.0, 3.4) * 0.45);
        put(acc, vec3(0.96), needle(p, c, frac, 150.0, 240.0, r - 24.0, 13.0, 3.2));
    }
    // glass sheen: diagonal band upper-left
    float sheen = exp(-abs(dot(q, normalize(vec2(0.7, 1.0))) + r * 0.42) / (r * 0.30));
    put(acc, vec3(0.85, 0.90, 1.0), sheen * cov(d) * 0.10);
    // metal rim with top-left highlight
    float hl = 0.35 + 0.65 * clamp(dot(normalize(q + vec2(0.001)), normalize(vec2(-0.6, -0.8))) * 0.5 + 0.5, 0.0, 1.0);
    put(acc, vec3(0.62, 0.64, 0.68) * hl, cov(abs(d + 2.5) - 2.6));
    put(acc, vec3(0.10), cov(abs(d + 6.0) - 1.0) * 0.8);
    put(acc, RED, exp(-abs(d) / 9.0) * 0.16);
    put(acc, vec3(0.08, 0.08, 0.09), cov(rr - 10.0));
    put(acc, vec3(0.55) * hl, cov(abs(rr - 10.0) - 1.2));
    return acc;
}

void main() {
    vec2 p = v_uv * u_size + u_org;
    vec4 acc = vec4(0.0);
    if (u_pw.y < 0.5) {
        acc = gauge(acc, p, vec2(1385.0, 185.0), 82.0, u_gv.x, 0.85);
        acc = gauge(acc, p, vec2(1500.0, 310.0), 92.0, u_gv.y, 0.82);
        acc = gauge(acc, p, vec2(1595.0, 450.0), 86.0, u_gv.z, 0.80);
    }
    gl_FragColor = finP(acc);
}
`;

const CAVBAR = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform vec2 u_size;
uniform vec2 u_org;       // layer origin in panel px
uniform vec4 u_st;        // rpm frac, drive-mode index 0..4 (-1 none), shift flash, fuel frac
uniform vec4 u_gv;        // boost / oil / coolant fracs, lateral g / 1.2 (signed)
uniform vec4 u_pw;        // longitudinal g / 1.2 (signed), BC page (0 gauges, 1 music, 2 map)

const vec3 RED = vec3(0.90, 0.04, 0.08);
const vec3 INK = vec3(0.02, 0.02, 0.03);

float cov(float d) { return clamp(0.5 - d, 0.0, 1.0); }
float sstep(float a, float b, float x) { return clamp((x - a) / (b - a), 0.0, 1.0); }
void put(inout vec4 a, vec3 c, float k) { k = clamp(k, 0.0, 1.0); a = vec4(mix(a.rgb, c, k), a.a + k - a.a * k); }
vec4 finP(vec4 a) { return vec4(a.rgb / max(a.a, 0.0001), a.a); }
float segD(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
float rbox(vec2 p, vec2 c, vec2 b, float r) {
    vec2 q = abs(p - c) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
float hp2(vec2 p, vec2 a, vec2 b) { vec2 d = normalize(b - a); return (p.x - a.x) * d.y - (p.y - a.y) * d.x; }
vec3 segBarCol(vec2 p, float x0, float x1, float y, float halfH, float n, float frac, inout float k) {
    float t = (p.x - x0) / (x1 - x0);
    float seg = floor(t * n);
    float fx = fract(t * n), segW = (x1 - x0) / n;
    float dx = min(fx, 1.0 - fx) * segW, dy = halfH - abs(p.y - y);
    float inBar = step(0.0, t) * step(t, 1.0) * step(0.0, dy);
    float edge = cov(min(dx, dy) - 0.7);
    float lit = step(seg + 0.5, frac * n) * step(0.0, frac) * step(1.6, dx);
    k = inBar * max(edge * 0.55, lit);
    return mix(vec3(0.45, 0.10, 0.12), RED, lit);
}

void main() {
    vec2 p = v_uv * u_size + u_org;
    vec4 acc = vec4(0.0);
    float bc = u_pw.y;
    // the carbon weave again, only as the bottom strip's fill (same maths as
    // the base layer, so the strip matches the ground around it)
    vec2 cell = floor(p / 13.0);
    float weave = mod(cell.x + cell.y, 2.0);
    float diag = weave > 0.5 ? fract((p.x + p.y) / 13.0) : fract((p.x - p.y) / 13.0);
    float strand = sin(diag * 3.14159);
    vec3 carbon = vec3(0.012 + 0.052 * strand * strand) * (weave > 0.5 ? 1.0 : 0.72);
    carbon *= 0.55 + 0.75 * sstep(720.0, 0.0, p.y);
    carbon += vec3(0.10, 0.13, 0.19) * exp(-abs(p.x - p.y * 1.4 - 500.0) / 260.0);
    carbon += vec3(0.09, 0.12, 0.18) * exp(-abs(p.x + p.y * 1.2 - 1750.0) / 300.0);
    // BC page dots under the right widget
    for (int i = 0; i < 3; i++) {
        vec2 dc = vec2(1478.0 + float(i) * 32.0, 562.0);
        float on = abs(bc - float(i)) < 0.5 ? 1.0 : 0.0;
        put(acc, mix(vec3(0.30, 0.32, 0.38), RED, on), cov(length(p - dc) - (4.0 + on * 1.5)));
    }
    // G-force circle, lower left inside the cowl: ring, cross, live dot
    vec2 gc = vec2(318.0, 500.0);
    float gd = length(p - gc);
    put(acc, vec3(0.03, 0.04, 0.07), cov(gd - 34.0) * 0.9);
    put(acc, vec3(0.75, 0.78, 0.84), cov(abs(gd - 34.0) - 1.0) * 0.9);
    put(acc, vec3(0.40, 0.43, 0.50), cov(abs(gd - 18.0) - 0.7) * 0.7);
    put(acc, vec3(0.40, 0.43, 0.50), cov(segD(p, gc + vec2(-34.0, 0.0), gc + vec2(34.0, 0.0)) - 0.7) * 0.7);
    put(acc, vec3(0.40, 0.43, 0.50), cov(segD(p, gc + vec2(0.0, -34.0), gc + vec2(0.0, 34.0)) - 0.7) * 0.7);
    vec2 gdot = gc + vec2(clamp(u_gv.w, -1.0, 1.0), clamp(u_pw.x, -1.0, 1.0)) * 30.0;
    put(acc, RED, exp(-length(p - gdot) / 12.0) * 0.5);
    put(acc, vec3(1.0, 0.25, 0.25), cov(length(p - gdot) - 4.5));

    // ---- drive-mode bar: thin red lines on carbon, pill highlight follows mode ----
    float dBar = rbox(p, vec2(960.0, 608.0), vec2(478.0, 24.0), 24.0);
    put(acc, mix(vec3(0.035, 0.04, 0.055), vec3(0.005, 0.005, 0.01), sstep(584.0, 632.0, p.y)), cov(dBar));
    put(acc, RED, cov(abs(dBar + 1.0) - 0.9) * 0.85);
    put(acc, RED, exp(-abs(dBar) / 8.0) * 0.15);
    if (u_st.y >= 0.0) {
        float hx = 620.0 + u_st.y * 170.0;
        float dHi = rbox(p, vec2(hx, 608.0), vec2(80.0, 20.0), 20.0);
        put(acc, RED, cov(dHi) * 0.30);
        put(acc, RED, exp(-abs(dHi) / 6.0) * 0.40);
        put(acc, vec3(1.0, 0.16, 0.18), cov(abs(dHi + 1.0) - 1.3));
        put(acc, RED, cov(segD(p, vec2(hx - 9.0, 580.0), vec2(hx, 570.0)) - 1.6));
        put(acc, RED, cov(segD(p, vec2(hx, 570.0), vec2(hx + 9.0, 580.0)) - 1.6));
    }

    // ---- bottom row: gradient, thin red line, fuel segments, slanted dividers ----
    float dStrip = max(max(hp2(p, vec2(205.0, 652.0), vec2(1715.0, 652.0)),
                           hp2(p, vec2(1715.0, 652.0), vec2(1765.0, 720.0))),
                       max(hp2(p, vec2(1765.0, 720.0), vec2(155.0, 720.0)),
                           hp2(p, vec2(155.0, 720.0), vec2(205.0, 652.0))));
    put(acc, vec3(0.0), exp(-max(dStrip, 0.0) / 18.0) * step(0.0, dStrip) * 0.6);
    put(acc, carbon * 1.2 + vec3(0.014, 0.015, 0.020), cov(dStrip));
    put(acc, vec3(0.55, 0.02, 0.04), exp(-abs(p.y - 700.0) / 30.0) * cov(dStrip) * 0.18);
    put(acc, RED, cov(abs(dStrip + 1.0) - 0.8) * 0.9);
    put(acc, RED, exp(-abs(dStrip) / 7.0) * 0.22);
    float fk;
    put(acc, segBarCol(p, 268.0, 402.0, 694.0, 6.0, 10.0, u_st.w, fk), fk);
    float vdiv = 9e3;
    vdiv = min(vdiv, segD(p, vec2(518.0, 656.0), vec2(492.0, 716.0)));
    vdiv = min(vdiv, segD(p, vec2(788.0, 656.0), vec2(762.0, 716.0)));
    vdiv = min(vdiv, segD(p, vec2(1138.0, 656.0), vec2(1112.0, 716.0)));
    vdiv = min(vdiv, segD(p, vec2(1472.0, 656.0), vec2(1468.0, 716.0)));
    put(acc, vec3(0.55, 0.10, 0.12), cov(vdiv - 0.8) * 0.85);

    vec4 scene = finP(acc);
    // BMW's gear-letter window in the bottom strip stays uncovered (x1380..1460):
    // covering it makes BMW draw a black box over the panel (visible.js)
    if (p.y >= 652.0 && p.x >= 1380.0 && p.x < 1460.0) scene.a = 0.0;
    gl_FragColor = scene;
}
`;

module.exports = { evo: EVO, evobars: EVOBARS, evbars: EVBARS, nline: NLINE, shiftpills: SHIFTPILLS, mpanel: MPANEL, shiftbar: SHIFTBAR, arc: ARC, revbar: REVBAR, lights: LIGHTS, fill: FILL, box: BOX, grid: GRID, segbar: SEGBAR, mdash: MDASH, mtach: MTACH, sdash: SDASH, boxes: BOXES, atext: ATEXT, meter: METER, gmeter: GMETER, revarc: REVARC, tiles: TILES, ribbon: RIBBON, deco: DECO, mview: MVIEW, vdash: VDASH, runway: RUNWAY, cdash: CDASH, ldash: LDASH, gdash: GDASH, adash: ADASH, gtext: GTEXT, rdash: RDASH, rneedle: RNEEDLE, hfloor: HFLOOR, hdash: HDASH, gibase: GIBASE, giface: GIFACE, gineedle: GINEEDLE, gihv: GIHV, robase: ROBASE, ropod: ROPOD, rogear: ROGEAR, vibase: VIBASE, vitach: VITACH, mclassic: MCLASSIC, id8sport: ID8SPORT, sportnav: SPORTNAV, cavallino: CAVALLINO, cavtach: CAVTACH, cavgauges: CAVGAUGES, cavbar: CAVBAR };
