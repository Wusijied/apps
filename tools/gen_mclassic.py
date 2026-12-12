#!/usr/bin/env python3
"""Generate apps/cluster_themes/hud/layouts/mclassic.json.

Classic BMW F8X M3 cluster, traced from IMG_7922: two white dials with black tick rings and red
needles drawn by the mclassic effect shader; the numbers, the M3 badge, the car, the G-force bar
and the readouts are text / icon widgets. Edit this file and regenerate, not the JSON.

    python3 tools/gen_mclassic.py apps/cluster_themes/hud/layouts/mclassic.json

Geometry notes: the dial labels are placed far enough apart that their boxes do not overlap, so the
engine packs them into a single text sheet per connection (cluster-render allows 8 layers per socket).
"""
import json, math, sys

W, H = 1920, 720
STRIP = 660                      # keep BMW's bottom strip clear
L = (360, 330, 250)              # left (speed) dial: cx, cy, radius
R = (1560, 330, 250)             # right (rev) dial
R0 = 320                         # speed scale max (km/h)
R0_US = 160                      # mph

F_BIG = "ci_num"     # 59px numerals (dial labels)
F_NUM = "ae_num"     # 62px numerals (dynamic readouts)
F_MED = "b_val"      # 44px letters + digits (units, labels)
F_TINY = "vt_sub"    # 16px text
F_GEAR = "ci_gear"   # gear letter + number (has S / D / M)


def pos(cx, cy, r, frac):
    a = math.radians(-135 + 270 * frac)
    return cx + r * math.sin(a), cy - r * math.cos(a)


w = []
n = 0

def add(d):
    global n
    d.setdefault("z", 5)
    d["id"] = d.get("id", "w%d" % n)
    n += 1
    w.append(d)
    return d


def text(x, y, tw, th, t, font, color="fg", align="center", conn=0, **kw):
    return add(dict(type="text", x=round(x), y=round(y), w=tw, h=th, text=t, font=font,
                    color=color, align=align, conn=conn, **kw))


# ---- effect widgets first, so the text packs into few sheets ----
# whole backdrop in one layer (connection 0)
add(dict(type="mclassic", **{"class": "content"}, z=0, x=0, y=0, w=W, h=STRIP,
         left=list(L), right=list(R), cfg=[9, 9, 0.8, 0.09],
         fuelGauge=[L[0], L[1] + 208, 96, 22], tempGauge=[R[0], R[1] + 208, 96, 22],
         spdMax={"us": R0_US, "metric": R0}, conn=0))
# G-force meter (effect) on connection 1
add(dict(type="meter", **{"class": "content"}, z=4, x=786, y=330, w=24, h=150,
         signal="gLat", min=0, max=1, segments=12, vertical=True,
         colors=["fg", "accent", "mred"], trackColor="faint", conn=1))
# two readout pills (effects) on connection 1
add(dict(type="box", **{"class": "content"}, z=3, x=L[0] - 150, y=L[1] + 172, w=300, h=40,
         fill="pill", line="pill", border=0, radius=6, conn=1))
add(dict(type="box", **{"class": "content"}, z=5, x=R[0] + 30, y=R[1] + 150, w=80, h=56,
         fill="fg", line="fg", border=0, radius=8, conn=1))
# M tricolour badges (stripe image widgets, one layer each) on connection 1
add(dict(type="stripe", z=5, x=872, y=184, w=132, h=30, conn=1))
add(dict(type="stripe", z=5, x=L[0] - 60, y=L[1] + 224, w=120, h=24, conn=1))
# top-down car + fuel icons on connection 1
add(dict(type="icon", icon="carTop", z=5, x=906, y=282, w=108, h=200, conn=1))
add(dict(type="icon", icon="fuel", z=5, x=L[0] - 210, y=L[1] + 150, w=26, h=26, color="dim", conn=1))

# ---- all text below, z 5, on connection 0 (dials + captions + strip) and connection 1 (centre) ----
label_r = 172
# speed: the real F8X scale is non-linear (20..120 every 20, then wider steps to 360)
SPEED_LABELS = [(20,0.08),(40,0.15),(60,0.22),(80,0.29),(100,0.36),(120,0.43),
                (150,0.52),(180,0.60),(210,0.68),(240,0.76),(270,0.84),(300,0.92),(360,1.0)]
for v, frac in SPEED_LABELS:
    x, y = pos(L[0], L[1], label_r, frac)
    text(x - 26, y - 22, 52, 44, str(v), F_BIG, "face", conn=0)
# speed inner mph ring: 20..160, eight small numbers closer to the centre
for i in range(8):
    frac = 0.08 + i * 0.12
    x, y = pos(L[0], L[1], 116, frac)
    text(x - 18, y - 12, 36, 24, str(20 * (i + 1)), F_TINY, "dim", conn=0)
# rev: 0..8 -> 9 labels, evenly spaced
for i in range(9):
    x, y = pos(R[0], R[1], label_r, i / 8)
    text(x - 29, y - 23, 58, 46, str(i), F_BIG, "face", conn=0)
# dial captions
text(L[0] - 90, L[1] - 118, 180, 52, "km/h", F_MED, "face", conn=0)
text(L[0] - 70, L[1] - 74, 140, 34, "MTH", F_TINY, "face", conn=0)
text(R[0] - 120, R[1] + 88, 240, 34, "x1000 r/min", F_TINY, "face", conn=0)
# left footer: range pill, then the fuel arc's E / F / 1/2 labels (arc base y=cy+208, dip 22)
text(L[0] - 140, L[1] + 156, 280, 30, "RANGE  {{range}}", F_MED, "fg", "center", conn=0)
text(L[0] - 128, L[1] + 196, 40, 28, "E", F_TINY, "face", "center", conn=0)
text(L[0] + 88, L[1] + 196, 40, 28, "F", F_TINY, "face", "center", conn=0)
text(L[0] - 22, L[1] + 232, 44, 26, "1/2", F_TINY, "face", "center", conn=0)
# right footer: gear pill, M PERFORMANCE, then the coolant arc's 70 / 170 / 120 labels
text(R[0] + 30, R[1] + 158, 80, 44, "{{gear}}", F_GEAR, "ink", "center", conn=0)
text(R[0] - 130, R[1] + 194, 220, 26, "///M PERFORMANCE", F_TINY, "dim", "center", conn=0)
text(R[0] - 140, R[1] + 196, 44, 28, "70", F_TINY, "face", "center", conn=0)
text(R[0] + 96, R[1] + 196, 52, 28, "170", F_TINY, "face", "center", conn=0)
text(R[0] - 22, R[1] + 232, 44, 26, "120", F_TINY, "face", "center", conn=0)
# bottom strip
text(240, 676, 220, 40, "{{time}}", F_MED, "fg", "left", conn=0)
text(850, 676, 220, 40, "{{u:dist}}", F_MED, "fg", "center", conn=0)
text(1460, 676, 240, 40, "{{ambient}}°{{u:temp}}", F_MED, "fg", "center", conn=0)
# centre readouts (connection 1)
text(1010, 176, 90, 60, "3", F_BIG, "fg", "left", conn=1)
text(760, 300, 120, 28, "G-FORCE", F_TINY, "dim", "center", conn=1)
text(758, 490, 120, 28, "kW/h", F_TINY, "dim", "center", conn=1)
text(1090, 300, 40, 34, "!", F_TINY, "dim", "left", conn=1)
text(1130, 298, 200, 40, "{{oil}} °C", F_NUM, "fg", "left", conn=1)
text(1130, 356, 200, 40, "{{coolant}} °C", F_NUM, "fg", "left", conn=1)
text(1130, 414, 200, 40, "{{u:signal:batteryVoltage}} V", F_NUM, "fg", "left", conn=1)
text(1090, 470, 220, 34, "Nm  {{torque}}", F_MED, "dim", "left", conn=1)

doc = {
    "schemaVersion": 2,
    "name": "M Classic",
    "theme": "mclassic",
    "packWaste": 3,
    "_about": "Classic F8X M3 cluster traced off IMG_7922, generated by tools/gen_mclassic.py (edit that and regenerate). "
              "One mclassic effect layer draws the black backdrop and both white dials (their alternating black/white "
              "tick rings, fine ticks, redline on the rev dial and red needles); the numbers, km/h caption, M3 badge, "
              "car, range strip, G-force meter, oil/coolant/voltage readouts, gear pill and the clock / odometer / "
              "outside temperature are text and icon widgets on top. Full screen; BMW's own gear letter is left "
              "uncovered in the bottom strip.",
    "widgets": w,
}

out = sys.argv[1] if len(sys.argv) > 1 else "apps/cluster_themes/hud/layouts/mclassic.json"
with open(out, "w", encoding="utf-8") as f:
    json.dump(doc, f, ensure_ascii=False, indent=2)
print("wrote", out, "with", len(w), "widgets")
