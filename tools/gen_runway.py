"""
gen_runway.py - writes the Runway cluster layout (apps/cluster_themes/hud/layouts/runway.json). Edit this, not the JSON.

    python3 tools/gen_runway.py apps/cluster_themes/hud/layouts/runway.json

Runway: two rev bars that lean apart towards the driver like a runway seen from the cockpit, the gear, drive mode and
speed between them, two ring gauges on the right, a BC-button widget on the left (now playing / trip / average /
Waze map), a top bar with the range and what is playing, and a bottom row with two segmented bars, the clock and the
outside temperature. The bars, rings, segmented bars, the four BC page dots and the map window are one shader
(shaders.js runway); everything else is text on top. The left black frame doubles as the map window on BC page 3.
"""
import json
import sys

BAR_Y = (100, 610)          # the bars' top and bottom rows
MID = 960                   # the mirror line
BAR = (738, 848, 584, 796)  # the left bar: outer x and inner x at the top, outer x and inner x at the bottom

# font cell heights (tools/bake_fonts.py prints them)
H = {'w_big': 99, 'w_num2': 37, 'w_val': 34, 'w_mid': 51, 'w_label': 28, 'w_title': 40, 'r_label': 30}

W = []


def text(id, x, y, w, font, txt, color='fg', align='center', **kw):
    d = {'id': id, 'type': 'text', 'z': 5, 'x': int(round(x)), 'y': int(round(y)), 'w': int(round(w)), 'h': H[font],
         'text': txt, 'font': font, 'color': color, 'align': align}
    d.update(kw)
    W.append(d)


# ---- the backdrop: one shader -------------------------------------------------------------------------------------
RINGS = [{'cx': 1500, 'cy': 390, 'r': 94, 'slot': 'r1'}, {'cx': 1752, 'cy': 390, 'r': 94, 'slot': 'r2'}]
MTRS = [{'x': 215, 'y': 640, 'w': 300, 'slot': 'b1'}, {'x': 1480, 'y': 640, 'w': 290, 'slot': 'b2'}]
LINES = [
    [600, 80, 1320, 80],        # the top bar's underline
    [830, 34, 830, 80],         # its divider
    [545, 644, 1400, 644],      # the bottom row's line, between the two bars
]
# On BC page 3 the shader cuts the whole left black frame open and cluster-render hosts Waze into it. The hole is the
# bounding box of that frame (x 30..740, y 112..620): the map is hosted into the full rectangle, and the shader trims
# it to the leaning outer rail of the left bar (rail x = mix(738,584,t)-4, i.e. ~734 at the top to ~580 at the bottom),
# so the map fills the frame right up to the bar while the opaque bar covers the rest. A smaller hole would leave the
# cut-open right side empty. holeAim 0.5/0.5 crops the map source around its centre (where the car sits), so the
# blue position marker lands in the middle of the window rather than off to the left; it also zooms to fill the frame.
W.append({'id': 'runway', 'type': 'runway', 'class': 'content', 'z': 0, 'x': 0, 'y': 0, 'w': 1920, 'h': 660,
          'bars': list(BAR), 'barY': [BAR_Y[0], BAR_Y[1], MID], 'font': 'w_num2', 'rings': RINGS, 'mtrs': MTRS, 'lines': LINES,
          'hole': [30, 112, 710, 508], 'holeWhen': 'bcPage:runway:3', 'holeInset': 0,
          'holeAim': [0.5, 0.5], 'holeTheme': 'runway'})

# ---- the left panel: the iDrive BC widget (BC button turns it), like the owner's ID8 Sport / M pages ---------------
#      Four pages: 0 now playing, 1 trip, 2 average (consumption + speed), 3 map. The four page dots and the map
#      window are drawn by the shader; each page's text carries showWhen so the BC button switches it.
#      The panel's visual centre is x=330. text() takes the box's LEFT edge, so a centred box of width w starts at
#      CW(w) = WC - w/2; using align='center' inside it lands the text on x=330, not off to the right.
WC = 330
PW = 360                       # the widget's usable width, x 150..510
def CW(w): return WC - w / 2   # left edge of a box centred on WC
P0, P1, P2 = 'bcPage:runway:0', 'bcPage:runway:1', 'bcPage:runway:2'

# page 0 - NOW PLAYING: the M Classic music card, rebuilt in the Runway left panel. A rounded square cover
#      heads a centred column of the live lyric and the song name, with the amber progress bar beneath —
#      no curved cover background. Every row is centred on x=330 (CW(w) is the centred box's left edge).
#      Song / lyric can hold upper + lower case and CJK, so w_title / w_label with hud_text's CJK fallback;
#      the 360 px box holds the ~245 px CJK lyric. Everything is painted on ordinary image layers (the
#      car-proven mediaart path), so the shader is untouched. The four BC dots sit at y=566, well below.
W.append(dict(id='bc0_cover', type='mediaart', x=270, y=175, w=120, h=120, z=6, radius=6,
              showWhen=P0 + '&media'))                                   # square cover, centred x=330
text('bc0_title', CW(PW), 305, PW, 'w_title', '{{mediaTitle}}', align='center', showWhen=P0, offsetY=2, z=7)
text('bc0_lyric', CW(PW), 357, PW, 'w_label', '{{mediaLyric:12}}', align='center', showWhen=P0, offsetY=2, rate=240, z=7)
W.append(dict(id='bc0_prog', type='mcprog', x=225, y=415, w=170, h=12, z=6, showWhen=P0))  # bar x225..395
text('bc0_time', 400, 403, 80, 'w_label', '{{mediaElapsed}}', color='dim', align='left', showWhen=P0, z=7)

# page 1 - TRIP: this drive's live figures, all from the car's own data. Row label + value, centred as a pair.
text('bc1_head', CW(PW), 168, PW, 'w_label', 'TRIP', color='dim', align='center', spacing=2, showWhen=P1)
for i, (lab, tok) in enumerate([('TIME', '{{tripTime}}'), ('DIST', '{{tripDist}}'),
                                ('AVG', '{{avgSpeed}}'), ('CONS', '{{avgCons}}')]):
    y = 252 + i * 68
    text('bc1_l%d' % i, 150, y, 150, 'w_label', lab, color='dim', align='right', showWhen=P1)
    text('bc1_v%d' % i, 310, y - 4, 200, 'w_val', tok, align='left', showWhen=P1)

# page 2 - AVERAGE: consumption and speed, each a big value over a static scale with three ticks. Everything centred
#      on x=330. w_num2 digits are 29 px wide each, so a three-digit tick ("100") needs 87 px: use 100 px boxes.
text('bc2_head', CW(PW), 168, PW, 'w_label', 'AVERAGE', color='dim', align='center', spacing=2, showWhen=P2)
text('bc2_cl', CW(PW), 220, PW, 'w_label', 'l/100km', color='dim', align='center', showWhen=P2)
text('bc2_cv', CW(PW), 248, PW, 'w_val', '{{avgCons}}', align='center', showWhen=P2)
for lab, cx in (('0', 190), ('10', WC), ('20', 470)):
    text('bc2_ct' + lab, cx - 50, 300, 100, 'w_num2', lab, color='dim', align='center', showWhen=P2)
text('bc2_sl', CW(PW), 356, PW, 'w_label', 'km/h', color='dim', align='center', showWhen=P2)
text('bc2_sv', CW(PW), 384, PW, 'w_val', '{{avgSpeed}}', align='center', showWhen=P2)
for lab, cx in (('0', 190), ('50', WC), ('100', 470)):
    text('bc2_st' + lab, cx - 50, 440, 100, 'w_num2', lab, color='dim', align='center', showWhen=P2)

# page 3 - MAP: no text; the shader opens the left window and hud.js hosts Waze into it.

# ---- the top bar: the range, what is playing ---------------------------------------------------------------------
W.append({'id': 'fuel_icon', 'type': 'icon', 'icon': 'fuel', 'z': 5, 'x': 640, 'y': 36, 'w': 26, 'h': 30, 'color': 'fg'})
text('range', 676, 34, 96, 'w_val', '{{range}}', align='right')
text('range_u', 778, 41, 44, 'w_label', '{{u:distLc}}', align='left')
text('media', 850, 32, 460, 'w_title', '{{mediaTitle}}', ellipsis=True, showWhen='media')
text('media_off', 850, 38, 460, 'w_label', '{{mode}}', color='dim', showWhen='!media', spacing=2)

# ---- between the bars: READY, the scale's unit, the gear, the drive mode, the speed -------------------------------
text('ready', 880, 102, 160, 'w_label', 'READY', spacing=1)
text('rpm_unit', 860, 130, 200, 'w_label', '1 / min x 1000', color='dim')
text('gear', 840, 292, 240, 'w_big', '{{gear}}', hotWhen='now')
text('mode', 855, 404, 210, 'w_label', '{{mode}}', spacing=1)
text('speed', 830, 446, 260, 'w_big', '{{speed}}')
text('speed_u', 900, 552, 120, 'w_label', '{{u:speedLc}}', color='dim')

# ---- the right panel: two rings -----------------------------------------------------------------------------------
for i, g in enumerate(RINGS):
    s = g['slot']
    text('ring_head%d' % (i + 1), g['cx'] - 110, g['cy'] - g['r'] - 70, 220, 'w_title', '{{slotTitle:%s}}' % s)
    text('ring_unit%d' % (i + 1), g['cx'] - 60, g['cy'] - 52, 120, 'w_label', '{{slotUnit:%s}}' % s)
    text('ring_val%d' % (i + 1), g['cx'] - 75, g['cy'] - 20, 150, 'w_mid', '{{slot:%s}}' % s)

# ---- the bottom row: the strip (BMW's gear letter at x 1380..1460 left uncovered, clear of the belt light) --------
W.append({'id': 'strip_cover_l', 'type': 'fill', 'class': 'content', 'z': 0, 'x': 0, 'y': 660, 'w': 1380, 'h': 60,
          'color': 'bg', 'stripRow': 'l'})
W.append({'id': 'strip_cover_r', 'type': 'fill', 'class': 'content', 'z': 0, 'x': 1460, 'y': 660, 'w': 460, 'h': 60,
          'color': 'bg', 'stripRow': 'r'})
text('b1_head', 215, 674, 140, 'w_label', '{{slotHead:b1}}', color='dim', align='left', stripRow='l')
text('b1_val', 360, 672, 110, 'w_val', '{{slot:b1}}', align='right', stripRow='l')
text('b1_unit', 474, 680, 60, 'w_label', '{{slotUnit:b1}}', color='dim', align='left', stripRow='l')
text('time', 720, 672, 130, 'w_val', '{{time}}', align='right', stripRow='l')
text('ampm', 856, 680, 40, 'w_label', '{{ampmLc}}', color='dim', align='left', stripRow='l')
text('outside', 1060, 672, 110, 'w_val', '{{ambient}}', align='right', stripRow='l')
text('outside_u', 1174, 680, 40, 'w_label', '{{u:temp}}', color='dim', align='left', stripRow='l')
text('b2_min', 1480, 676, 60, 'w_label', 'MIN', color='dim', align='left', stripRow='r')
text('b2_head', 1545, 674, 160, 'w_label', '{{slotHead:b2}}', align='center', spacing=1, stripRow='r')
text('b2_max', 1710, 676, 60, 'w_label', 'MAX', color='dim', align='right', stripRow='r')

layout = {
    'schemaVersion': 2,
    'name': 'Runway',
    'packWaste': 6,
    'theme': 'runway',
    '_bcPages': 4,
    'mapLive': True,
    'slots': [
        {'id': 'r1', 'where': 'right, first ring', 'default': 'powerPct'},
        {'id': 'r2', 'where': 'right, second ring', 'default': 'torquePct'},
        {'id': 'b1', 'where': 'bottom left bar', 'default': 'fuel'},
        {'id': 'b2', 'where': 'bottom right bar', 'default': 'boost'},
        {'id': 'l1', 'where': 'left panel, top left', 'default': 'oil'},
        {'id': 'l2', 'where': 'left panel, top right', 'default': 'intake'},
        {'id': 'l3', 'where': 'left panel, bottom left', 'default': 'fuel'},
        {'id': 'l4', 'where': 'left panel, bottom right', 'default': 'gLat'},
    ],
    '_about': 'Runway cluster, generated by tools/gen_runway.py (edit that and regenerate): two rev bars leaning apart '
              'towards the driver like a runway, numbered per thousand, lit from the far end down to the revs and red past '
              'the redline; READY, the gear, the drive mode and the speed between them; two ring gauges on the right (power '
              'and torque out of the box); a BC-button widget on the left replacing the old G-meter: now playing, trip, '
              'average (consumption + speed) and a live Waze map page that fills the whole left black frame (turn on Show '
              'Waze map inside the theme). A top bar with the range and what is playing; a bottom row with two segmented '
              'bars (fuel level and boost), the clock and the outside temperature. Every ring and bar is a readout slot. '
              'BMW\'s gear letter left uncovered. Widget reference: shared/hud.js header.',
    'widgets': W,
}

out = sys.argv[1] if len(sys.argv) > 1 else 'apps/cluster_themes/hud/layouts/runway.json'
with open(out, 'w') as f:
    json.dump(layout, f, indent=2, ensure_ascii=False)
    f.write('\n')
print('%s: %d widgets' % (out, len(W)))
