#!/usr/bin/env python3
"""Generate apps/cluster_themes/hud/layouts/cavallino.json.

Cavallino, from the owner's Italian-supercar reference picture (Dec 18 2026):
carbon ground, curved side panels with red rims, a big yellow central
tachometer (centre 960,315, yellow r262, numerals 0..10 at r205, red zone
8..10, shift lights round the bezel top), speed/gear on the left panel,
three small round gauges cascading on the right (boost 1470,205 r102;
oil temp 1605,360 r112; water temp 1715,500 r102), a manettino bar under
the dial (ECO PRO COMFORT ADAPTIVE SPORT SPORT PLUS, highlight follows the drive mode),
and a self-drawn bottom row y652..720. BMW's gear-letter window x1380..1460
stays uncovered (shader cuts it see-through), bottom widgets carry stripRow.
The shader draws every graphic; numerals, labels and icons are widgets here.

    python3 tools/gen_cavallino.py apps/cluster_themes/hud/layouts/cavallino.json
"""
import json, math, sys

W, H = 1920, 720

w = []
n = 0

def add(d):
    global n
    d.setdefault("z", 5)
    d["id"] = d.get("id", "w%d" % n)
    n += 1
    w.append(d)
    return d

# A baked font draws glyphs FROM THE TOP of the box and clips past boxH, so every
# text box is at least its font's cell height + 2; cy stays the visual centre.
CELLH = {"v_title": 42, "m_label": 23, "m_tiny": 34, "ro_speed": 110, "hx_speed": 78, "hx_num": 39, "m_badge": 28,
         "m_label_lg": 28, "w_val": 34, "r_label": 30, "hx_lab": 22, "hx_mode": 28, "a_tach": 47, "a_tach_cs": 35, "ae_tiny": 16}

def text(cx, cy, tw, t, font, color="fg", align="center", conn=1, **kw):
    h = CELLH.get(font, 0) + 2
    return add(dict(type="text", x=round(cx - tw / 2), y=round(cy - h / 2), w=tw, h=h,
                    text=t, font=font, color=color, align=align, conn=conn, **kw))

def textL(x, cy, tw, t, font, color="fg", **kw):
    return text(x + tw / 2, cy, tw, t, font, color, "left", **kw)

def textR(x, cy, tw, t, font, color="fg", **kw):
    return text(x - tw / 2, cy, tw, t, font, color, "right", **kw)

# ---- the look in four effect layers (connection 0): base full panel, then the
#      tachometer, the three small gauges and the mode bar / bottom row over it.
#      As one shader it was 13,996 inlined tokens, past the 8,748 known to hold
#      on a car (tools/shader_budget.js); split, each layer is well under.
add(dict(type="cavallino", **{"class": "content"}, z=0, x=0, y=0, w=W, h=H, conn=0,
         hole=[1100, 40, 680, 505], holeWhen="bcPage:cavallino:2", holeInset=0,
         holeAim=[0.5, 0.5], holeTheme="cavallino"))
add(dict(type="cavtach", **{"class": "content"}, z=0, x=560, y=0, w=800, h=H, conn=0))
add(dict(type="cavgauges", **{"class": "content"}, z=0, x=1240, y=50, w=500, h=530, conn=0))
add(dict(type="cavbar", **{"class": "content"}, z=0, x=80, y=440, w=1760, h=280, conn=0))

# ---- tachometer numerals 0..8 (the owner's car revs to 8000) at r185 round
#      centre (960,308): 0 at 135 deg (lower left), sweep 270 deg clockwise.
#      Dial shrunk/moved down (Dec 18 2026) so bezel top + shift lights are on-panel.
for i in range(9):
    a = math.radians(135 + i * 33.75)
    cx, cy = 960 + 185 * math.cos(a), 308 + 185 * math.sin(a)
    text(cx, cy, 70, str(i), "a_tach", "accent" if i >= 7 else "ink")
text(960, 488, 200, "x1000 r/min", "m_badge", "ink")

# ---- left panel: SPEED label, big speed + unit, gear + GEAR, data rows
text(455, 122, 340, "S P E E D", "m_label_lg", "label")
add(dict(type="icon", x=600, y=106, w=30, h=30, icon="cog", color="dim", conn=1))
text(430, 205, 400, "{{speed}}", "ro_speed", "fg")
textL(590, 244, 64, "{{u:speedLc}}", "hx_lab", "dim")
text(562, 362, 170, "{{gearNum}}", "ro_speed", "fg")
text(624, 410, 96, "GEAR", "hx_lab", "label")
textL(248, 322, 130, "RANGE", "hx_lab", "label")
textL(372, 322, 140, "{{range}} {{u:distLc}}", "r_label", "fg")
textL(248, 362, 130, "AVG CONS", "hx_lab", "label")
textL(372, 362, 140, "{{avgCons}}", "r_label", "fg")
textL(248, 402, 130, "TRIP", "hx_lab", "label")
textL(372, 402, 140, "{{tripDist}} {{u:distLc}}", "r_label", "fg")
textL(248, 442, 160, "AVG SPEED", "hx_lab", "label")
textL(398, 442, 180, "{{avgSpeed}} {{u:speedLc}}", "r_label", "fg")
textL(368, 486, 200, "G-FORCE", "hx_lab", "label")
textL(368, 520, 200, "{{gTotal}} g", "r_label", "fg")

# ---- right small gauges: labels above/left, value inside lower half
P0, P1, P2 = "bcPage:cavallino:0", "bcPage:cavallino:1", "bcPage:cavallino:2"
def gauge_nums(cx, cy, r, vals):
    # vals: (frac, label) round the 150..390 deg arc, numerals inside the tick ring
    for frac, lab in vals:
        a = math.radians(150 + frac * 240)
        text(cx + (r - 34) * math.cos(a), cy + (r - 34) * math.sin(a), 44, lab, "ae_tiny", "dim", showWhen=P0)
gauge_nums(1385, 185, 88, [(0, "0"), (0.5, "1"), (1, "2")])
gauge_nums(1500, 310, 92, [(0, "50"), (0.3, "80"), (0.6, "110"), (0.8, "130"), (1, "150")])
gauge_nums(1595, 450, 86, [(0.11, "50"), (0.33, "70"), (0.56, "90"), (0.78, "110"), (1, "130")])
text(1385, 88, 260, "BOOST PRESSURE", "hx_lab", "label", showWhen=P0)
text(1385, 240, 170, "{{boost}} {{u:boostLc}}", "r_label", "fg", showWhen=P0)
text(1340, 310, 120, "OIL TEMP", "hx_lab", "label", showWhen=P0)
text(1500, 362, 170, "{{oil}} {{u:temp}}", "r_label", "fg", showWhen=P0)
text(1412, 450, 150, "WATER TEMP", "hx_lab", "label", showWhen=P0)
text(1595, 500, 170, "{{coolant}} {{u:temp}}", "r_label", "fg", showWhen=P0)


# ---- BC page 1: now playing filling the cowl's whole right region, no
#      panel frame (owner, Dec 18 2026): wash bbox covers the region, the
#      painter masks it to the cowl outline / dial arc; art and text centre
#      on x1510, the region's middle. Page 2's map hole is the same bbox.
add(dict(type="mcover", shape="cavallino", x=1170, y=45, w=610, h=500, z=5, conn=1, showWhen=P1 + "&media"))
text(1510, 92, 300, "NOW PLAYING", "m_label", "label", showWhen=P1)
add(dict(type="mediaart", x=1430, y=128, w=160, h=160, z=6, conn=1, radius=10, showWhen=P1 + "&media"))
add(dict(type="icon", x=1478, y=176, w=64, h=64, icon="note", color="accent", conn=1, showWhen=P1 + "&!media"))
text(1510, 338, 420, "{{mediaTitle}}", "m_badge", "fg", showWhen=P1, glow=1)
text(1510, 374, 420, "{{mediaArtist}}", "r_label", "label", showWhen=P1)
textL(1320, 430, 380, "{{mediaLyric:13}}", "v_title", "fg", showWhen=P1, glow=1, rate=240)
add(dict(type="mcprog", x=1355, y=484, w=310, h=12, z=6, conn=1, showWhen=P1))
text(1370, 514, 90, "{{mediaElapsed}}", "r_label", "dim", showWhen=P1)
text(1650, 514, 90, "{{mediaLeft}}", "r_label", "dim", showWhen=P1)
text(1510, 300, 340, "NOTHING PLAYING", "hx_lab", "label", showWhen=P1 + "&!media")

# ---- drive-mode bar labels: the car's own modes (owner, Dec 18 2026; no
#      MANETTINO word, no mode name / flag at the right). Shader draws the
#      bar + moving highlight at 620+i*170.
for i, word in enumerate(["ECO PRO", "COMFORT", "ADAPTIVE", "SPORT", "SPORT PLUS"]):
    text(620 + i * 170, 608, 164, word, "m_badge", "fg")  # hx_mode is 208px for SPORT PLUS, clipped

# ---- bottom row y652..720, five cells in an inset strip x155..1765:
#      fuel | range | clock (time + am/pm together) | outside temp | TPMS.
#      BMW gear window x1380..1460 sits between temp and TPMS, left clear.
add(dict(type="icon", x=212, y=667, w=38, h=38, icon="fuel", color="fg", conn=1, stripRow="l"))
textL(266, 668, 90, "FUEL", "hx_lab", "label", stripRow="l")
text(452, 694, 84, "{{fuelPct}}%", "w_val", "fg", stripRow="l")
add(dict(type="icon", x=532, y=667, w=38, h=38, icon="flag", color="accent", conn=1, stripRow="l"))
textL(586, 668, 110, "RANGE", "hx_lab", "label", stripRow="l")
textL(586, 696, 180, "{{range}} {{u:distLc}}", "r_label", "fg", stripRow="l")
textR(1018, 686, 220, "{{time}}", "w_val", "fg", stripRow="l")
textL(1028, 694, 60, "{{ampmLc}}", "m_badge", "dim", stripRow="l")
add(dict(type="icon", x=1152, y=667, w=38, h=38, icon="therm", color="accent", conn=1, stripRow="l"))
textL(1196, 668, 168, "OUTSIDE TEMP", "hx_lab", "label", stripRow="l")
textL(1196, 696, 168, "{{ambient}} {{u:temp}}", "r_label", "fg", stripRow="l")
add(dict(type="icon", x=1488, y=667, w=38, h=38, icon="tyre", color="fg", conn=1, stripRow="r"))
textL(1540, 668, 110, "TPMS", "hx_lab", "label", stripRow="r")
textL(1540, 696, 200, "{{tyreP:FL}} {{u:pressure}}", "r_label", "fg", stripRow="r")

layout = {"schemaVersion": 2, "name": "Cavallino", "theme": "cavallino",
          "_about": "Cavallino, from the owner's Italian-supercar reference picture (Dec 18 2026): "
                    "carbon ground, curved side panels with red rims, big yellow central tachometer "
                    "(0..8 x1000, red zone 6.5..8, shift lights round the bezel), speed/gear left, "
                    "boost/oil/water small gauges right, drive-mode bar (ECO PRO..SPORT PLUS) following the mode, "
                    "self-drawn bottom row with BMW's gear-letter window left clear. "
                    "Right side is a BC widget: page 0 the three gauges, page 1 now playing and "
                    "page 2 the hosted map, both filling the cowl's whole right region with no panel frame. "
                    "Generated by tools/gen_cavallino.py.",
          "_bcPages": 3, "packWaste": 3,
          "widgets": w}
out = sys.argv[1] if len(sys.argv) > 1 else "apps/cluster_themes/hud/layouts/cavallino.json"
with open(out, "w") as f:
    json.dump(layout, f, indent=2, ensure_ascii=False)
    f.write("\n")
print("wrote %s with %d widgets" % (out, len(w)))
