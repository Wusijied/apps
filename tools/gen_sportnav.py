#!/usr/bin/env python3
"""Generate apps/cluster_themes/hud/layouts/sportnav.json.

Sport Nav, from the owner's reference picture (Dec 16 2026), geometry measured
off the 1398x524 picture x1.373: segmented rev bar x178..1634 y76..113 (red
from 7), slant-edged map y137..597 on the left (the sportnav shader draws a
procedural map, or cuts the polygon see-through for the hosted Waze map while
mapUp), slanted deep-blue panel on the right with speed, gear, boost and oil
temperature, the SPORT trapezoid badge x659..1099 y597..638, and the bottom
row y652..720 (fuel/range, car, mode/stage, coolant, outside temperature).
The shader draws every graphic; numerals, labels and icons are widgets here.

    python3 tools/gen_sportnav.py apps/cluster_themes/hud/layouts/sportnav.json
"""
import json, sys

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
CELLH = {"badge": 34, "hx_rpm": 21, "hx_mode": 28, "ro_speed": 110, "n_gear": 83,
         "m_label": 21, "m_label_lg": 28, "m_badge": 28, "v_title": 42,
         "w_val": 34, "m_tiny": 32, "b_gear": 27, "ro_gear": 103, "hx_lab": 22, "hx_speed": 78, "hx_num": 39, "r_label": 30}

def text(cx, cy, tw, th, t, font, color="fg", align="center", conn=1, **kw):
    h = max(th, CELLH.get(font, 0) + 2)
    return add(dict(type="text", x=round(cx - tw / 2), y=round(cy - h / 2), w=tw, h=h,
                    text=t, font=font, color=color, align=align, conn=conn, **kw))

def textL(x, cy, tw, t, font, color="fg", align="left", **kw):
    return text(x + tw / 2, cy, tw, 0, t, font, color, align, **kw)

def textR(x, cy, tw, t, font, color="fg", **kw):
    return text(x - tw / 2, cy, tw, 0, t, font, color, "right", **kw)

# ---- the whole look in one effect layer (connection 0), full panel height: it
#      draws the bottom row's black ground, fuel segments and dividers too.
#      The map hole is the slant polygon's bounding box (x8..1298, the shader's
#      mapD top corner); the shader trims it to the slant. It was 1200 wide
#      (right edge x1208, the pre-shift slant), which left the triangle
#      (1208,137)-(1298,137)-(1208,318) cut see-through with no hosted map
#      behind it: a black wedge at the map's top right (owner photo Dec 28).
add(dict(type="sportnav", **{"class": "content"}, z=0, x=0, y=0, w=W, h=H, conn=0,
         hole=[8, 137, 1290, 460], holeWhen="mapUp", holeInset=0,
         holeAim=[0.5, 0.5], holeTheme="sportnav"))

# ---- rev bar numerals 0..8, small, left-aligned over each segment boundary
#      (bar x178..1634 in 8 segments of 182, y76..113)
for i in range(9):
    textL(178 + i * 182 - 2, 56, 44, str(i), "hx_num", "fg")  # cy56: numerals hug the bar (owner Dec 28: too high)
textR(1634, 128, 170, "RPM x 1000", "hx_rpm", "dim")

# ---- speed, large italic at the panel's top right, unit beneath
text(1627, 252, 360, 110, "{{speed}}", "ro_speed", "fg")
text(1627, 332, 120, 28, "{{u:speedLc}}", "m_badge", "dim")

# ---- gear, bare number at the panel's lower left (picture centre 1208,453)
text(1390, 470, 170, 78, "{{gearNum}}", "hx_speed", "fg")

# ---- boost and oil temperature: small label left, value right, thin segment
#      bars in the shader at y446 / y529, x1531..1833
textL(1531, 419, 150, "BOOST", "hx_lab", "label")
textR(1833, 428, 240, "{{boost}} {{u:boostLc}}", "r_label", "fg")
textL(1531, 501, 170, "OIL TEMP", "hx_lab", "label")
textR(1833, 510, 240, "{{oil}} {{u:temp}}", "r_label", "fg")

# ---- BC page 1: now playing filling the whole map polygon (owner Dec 28:
#      same as the other themes, sized up for the big frame). BC short press
#      cycles map (page 0) <-> music (page 1); the shader swaps the fake map
#      for a deep-blue plate on page 1 and hud.js keeps the hosted-map hole
#      shut there. Wash = paintSportNavSail (shape sportnavmap), masked to
#      the polygon; cover art 240px left, title/artist/lyric/progress right.
P1 = "bcPage:sportnav:1"
add(dict(type="mcover", shape="sportnavmap", x=8, y=137, w=1290, h=460, z=5, conn=1,
         showWhen=P1 + "&media"))
textL(420, 195, 340, "NOW PLAYING", "m_label", "label", showWhen=P1)
add(dict(type="mediaart", x=110, y=217, w=240, h=240, z=6, conn=1, radius=12,
         showWhen=P1 + "&media"))
add(dict(type="icon", x=182, y=289, w=96, h=96, icon="note", color="accent", conn=1,
         showWhen=P1 + "&!media"))
textL(420, 262, 700, "{{mediaTitle}}", "v_title", "fg", showWhen=P1, glow=1, ellipsis=True)
textL(420, 312, 700, "{{mediaArtist}}", "r_label", "label", showWhen=P1, ellipsis=True)
textL(420, 392, 700, "{{mediaLyric:18}}", "v_title", "fg", showWhen=P1, glow=1, rate=240)
add(dict(type="mcprog", x=420, y=470, w=560, h=12, z=6, conn=1, showWhen=P1))
textL(420, 506, 110, "{{mediaElapsed}}", "r_label", "dim", showWhen=P1)
textR(980, 506, 110, "{{mediaLeft}}", "r_label", "dim", showWhen=P1)
text(700, 337, 460, 28, "NOTHING PLAYING", "hx_lab", "label", showWhen=P1 + "&!media")

# ---- SPORT badge word (shader draws trapezoid + checkered flag at x812..864)
text(955, 619, 320, 28, "{{mode}}", "hx_mode", "fg")

# ---- bottom row y652..720, centre 686: fuel icon, range, E [segments] F
add(dict(type="icon", x=52, y=666, w=40, h=40, icon="fuel", color="fg", conn=1, stripRow="l"))
textL(112, 686, 110, "{{range}}", "w_val", "fg", stripRow="l")
textL(228, 690, 52, "{{u:distLc}}", "m_badge", "dim", stripRow="l")
text(312, 686, 36, 28, "E", "m_badge", "fg", stripRow="l")
text(566, 686, 36, 28, "F", "m_badge", "fg", stripRow="l")
# car top, centre
# BMW's own gear letter shows through the shader's window x1380..1460 (covering
# it makes BMW draw a black box over the panel), so no {{stage}} widget here.
# coolant icon + value, divider (shader, x1702), outside temperature
add(dict(type="icon", x=1548, y=664, w=44, h=44, icon="therm", color="fg", conn=1, stripRow="r"))
textL(1602, 686, 96, "{{coolant}}", "w_val", "fg", stripRow="r")
textL(1696, 690, 34, "{{u:temp}}", "m_label_lg", "dim", stripRow="r")
textL(1752, 686, 76, "{{ambient}}", "w_val", "fg", stripRow="r")
textL(1828, 690, 52, "{{u:temp}}", "m_label_lg", "dim", stripRow="r")

layout = {"schemaVersion": 2, "name": "Sport Nav", "theme": "sportnav", "mapLive": True,
          "_bcPages": 2,
          "_about": "Sport Nav, from the owner's reference picture (Dec 16 2026), measured x1.373: "
                    "segmented rev bar x178..1634 y76..113 (red from 7), slant-edged map y137..597 "
                    "(procedural streets, river, glowing route and arrow in the shader, cut "
                    "see-through for the hosted Waze map while mapUp), blue/red diagonal light "
                    "bands, slanted deep-blue panel with speed, gear, boost and oil temperature, "
                    "SPORT badge x659..1099 y597..638, and the bottom row (fuel/range, car, "
                    "mode/stage, coolant, outside temperature). Generated by tools/gen_sportnav.py.",
          "widgets": w}
out = sys.argv[1] if len(sys.argv) > 1 else "apps/cluster_themes/hud/layouts/sportnav.json"
with open(out, "w") as f:
    json.dump(layout, f, indent=2, ensure_ascii=False)
    f.write("\n")
print("wrote %s with %d widgets" % (out, len(w)))
