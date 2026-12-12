#!/usr/bin/env python3
"""Generate apps/cluster_themes/hud/layouts/id8sport.json.

Neskuchno ID8 SPORT (the look ID8M), ported 1:1 from sargsyanvlad/neskuchno's M
look. The id8sport effect shader draws every graphic (the six-sided blue plate,
the red slanted rev bar, the coolant / fuel segment gauges, the four wheels, the
drive-mode box, the hairline and the power / torque bars); the numerals and
readings are text widgets at the source look's places.

    python3 tools/gen_id8sport.py apps/cluster_themes/hud/layouts/id8sport.json

Panel px = layer px: the effect widget covers the whole 1920x720 panel, so the
source's fitted constants (IS, IS_PW, scaled 1.12 round [1228.9, 582]) are used
unchanged. Text slots are the source look's own (shared/nsk_model.js): OWN_SLOTS
id8m (mGear, mSpeed, mUnit, isPwSlots), the isport info layout (the tyres round
the car, the widget on the plate), the route card (IS_RC) and the rev bar's
thousands + the gauges' labels (_ownScaleSlots with isKey). neskuchno's SLM
slots put their left end at x and the cap's middle at cy; SLJ slots put their
middle at cx. Here `text()` takes a slot's middle, so an SLM slot (x, cy, w)
becomes cx = x + w/2.
"""
import json, math, sys

W, H = 1920, 720

# ---- the source look's fitted constants (shared/nsk_model.js) ----
K = 1.12
OX, OY = 1228.9, 582.0
def px(x): return OX + (x - OX) * K
def py(y): return OY + (y - OY) * K

LEAN = 0.563
NUM_TOP = 8                      # mMax(rpmMax=8000)/1000; the rev bar's top thousand
SCALE_Y0, SCALE_Y1 = 606, 150    # the scale's 0 and top y (picture px, not scaled)
HAIR_Y = 266

# gauge geometry (panel px, not scaled)
G0_X, G1_X = 1542.7, 1707.9
G_FOOT, G_TOP = 608.8, 432.7

w = []
n = 0

def add(d):
    global n
    d.setdefault("z", 5)
    d["id"] = d.get("id", "w%d" % n)
    n += 1
    w.append(d)
    return d

def text(cx, cy, tw, th, t, font, color="fg", align="center", conn=0, **kw):
    return add(dict(type="text", x=round(cx - tw / 2), y=round(cy - th / 2), w=tw, h=th,
                    text=t, font=font, color=color, align=align, conn=conn, **kw))

def slm(x, cy, tw, th, t, font, color="fg", align="left", conn=0, **kw):
    """A source SLM slot: x is the slot's left end, cy the cap's middle."""
    return text(x + tw / 2, cy, tw, th, t, font, color, align, conn, **kw)

def slj(cx, cy, tw, th, t, font, color="fg", align="center", conn=0, **kw):
    """A source SLJ slot: cx is the slot's middle."""
    return text(cx, cy, tw, th, t, font, color, align, conn, **kw)

# ---- the whole look in one effect layer (connection 0); it stops at y 652 so BMW's
#      bottom strip (range, clock, outside temperature) stays uncovered ----
add(dict(type="id8sport", **{"class": "content"}, z=0, x=0, y=0, w=W, h=720, conn=0))

# ---- the rev bar's thousands, right of its stripe (isKey / _ownScaleSlots, squared numerals).
#      isKey: rn0..rn7 show 0..7 (each <= 8), sn7 shows the top (8); a thousand's y is at isAt(k*1000/mMax).
#      The numerals sit IS.num=215 px right of the bar's outer line x=isX(y). ----
def is_x(y):
    return 1161.0 + (626.0 - y) * LEAN

def num_y(k):
    f = k / NUM_TOP
    return SCALE_Y0 + (SCALE_Y1 - SCALE_Y0) * f

for k in range(0, 8):
    y = num_y(k)
    cx = is_x(y) + 215
    slm(cx - 44 / 2, y, 44, 22, str(k), "m_num", "fg", "center", conn=0)
# the top (8) sits at sn7, same place as k=8
y8 = num_y(8)
slm(is_x(y8) + 215 - 44 / 2, y8, 44, 22, str(NUM_TOP), "m_num", "fg", "center", conn=0)

# ---- the gauges' labels, left of each bar (isLabel / IS_LABELS, Jost-like small text).
#      coolant: 160 / 100 / 50 degC at f 1 / .5 / 0; fuel: 1/1 / 1/2 / 0. ----
def is_gx(j, y):
    return [G0_X, G1_X][j] + (G_FOOT - y) * LEAN

def is_label(j, f):
    y = (G_FOOT - 6) + ((G_TOP + 6) - (G_FOOT - 6)) * f
    return is_gx(j, y) - 22, y

for j, labs in ((0, [("160", 1.0), ("100", 0.5), ("50", 0.0)]),
                (1, [("1/1", 1.0), ("1/2", 0.5), ("0", 0.0)])):
    for t, f in labs:
        lx, ly = is_label(j, f)
        slm(lx - 60, ly, 60, 17, t, "m_tiny", "dim", "right", conn=0)

# ---- "RPM x 1000" label over the rev bar's top (the M label font has uppercase only) ----
slm(1170, 92, 160, 16, "RPM X 1000", "m_label", "dim", "left", conn=0)

# ---- the drive mode in the leaning box, bottom left (isport's drive box; its name is a text layer) ----
#      u_gv.w (box half width) is set live from the mode string in hud.js.
text(116, 615, 150, 30, "{{mode}}", "m_label", "fg", "center", conn=1)

# ---- the gear (D6) on the black band, the speed under it and km/h (OWN_SLOTS id8m) ----
slj(px(997), py(342), round(340 * K), round(100 * K), "{{gear}}", "m_gear", "fg", "center", conn=1)
slj(px(1084) - round(300 * K), py(468), round(300 * K), round(52 * K), "{{speed}}", "m_speed", "fg", "right", conn=1)
slm(px(1118), py(477), round(90 * K), round(16 * K), "{{u:speedLc}}", "m_tiny", "dim", "left", conn=1)

# ---- power and torque where the widget was, right of the rev bar under the hairline (isPwSlots).
#      each word at the widget's leaning edge, its number right-aligned at the hairline's right end. ----
def is_w(y):
    return is_x(y) + 262

for word, numtok, foot in (("POWER - HP", "{{power}}", 318), ("TORQUE - NM", "{{torque}}", 390)):
    ly = foot - 12 / 2
    vy = foot - 28 / 2
    slm(is_w(ly), ly, 170, 12, word, "m_label", "dim", "left", conn=1)
    slm(1833 - 150, vy, 150, 28, numtok, "m_num", "fg", "right", conn=1)

# ---- the tyres round the car (isTyreSlots / IS.tyre): each pressure beside its wheel, its
#      temperature under it; the label over the car. The car (four wheels) is drawn by the
#      shader only on the tyres page (u_gv.z car alpha) ----
CAR_X, CAR_Y = 330.0, py(361)
WP = round(90 * K)
def ty_px(r): return CAR_X + ([-92, 92][r]) * K
def ty_py(row): return CAR_Y + ([-60, 62][row]) * K
def ty_ty(row): return CAR_Y + ([-36, 86][row]) * K
for key, r, row in (("FL", 0, 0), ("FR", 1, 0), ("RL", 0, 1), ("RR", 1, 1)):
    x = ty_px(r)
    slj(x + WP / 2 if r else x - WP / 2, ty_py(row), WP, round(21 * K),
        "{{tyreP:%s}}" % key, "m_tiny", "fg", "left" if r else "right", conn=1,
        showWhen="bcPage:id8sport:2")
    slj(x + WP / 2 if r else x - WP / 2, ty_ty(row), WP, round(21 * K),
        "{{tyreT:%s}}" % key, "m_tiny", "dim", "left" if r else "right", conn=1,
        showWhen="bcPage:id8sport:2")
slj(CAR_X, CAR_Y + (-140 * K), 300, round(13 * K), "TYRES - BAR", "m_label", "dim", "center", conn=1,
    showWhen="bcPage:id8sport:2")

# ---- the widget on the plate's left part (BC button turns it): 0 trip, 1 now playing, 2 tyres.
#      The source centres each line on the widget's axis x=CAR_X, as wide as the plate allows (isWC). ----
WC_X = CAR_X
# page 0: the trip (the source's base layout: val0, lbl1, ln2a, ln2b). The M fonts here are
#      split by charset: m_mid holds the digits, m_tiny the lowercase words/units.
slj(WC_X, 232, 300, round(13 * K), "TRIP", "m_label", "dim", "center", conn=1, showWhen="bcPage:id8sport:0")
slj(WC_X - 24, 290, 240, 44, "{{tripDist}}", "m_mid", "fg", "right", conn=1, showWhen="bcPage:id8sport:0")
slj(WC_X + 96, 296, 60, 21, "km", "m_tiny", "dim", "left", conn=1, showWhen="bcPage:id8sport:0")
slj(WC_X, 350, 300, 21, "{{avgSpeed}} km/h", "m_tiny", "fg", "center", conn=1, showWhen="bcPage:id8sport:0")
# page 1: now playing
slj(WC_X, 290, 300, 26, "{{mediaTitle}}", "m_tiny", "fg", "center", conn=1, showWhen="bcPage:id8sport:1")
slj(WC_X, 340, 300, 21, "{{mediaArtist}}", "m_tiny", "dim", "center", conn=1, showWhen="bcPage:id8sport:1")
# page 2: tyres (the label above the car is drawn above on the tyres page)

# ---- the bottom strip: BMW draws the range, the clock and the outside temperature under y ~652;
#      the theme draws its own in the same places over a dark fill that leaves BMW's gear-letter
#      window (x 1380..1460) clear. The strip widgets carry stripRow (l / r); hud.js puts them on
#      their own connection. (Same as the M Classic theme.) ----
add(dict(type="fill", x=0, y=652, w=1380, h=68, color="bg", z=0, stripRow="l"))
add(dict(type="fill", x=1460, y=652, w=460, h=68, color="bg", z=0, stripRow="r"))
add(dict(type="text", x=144, y=668, w=124, h=36, text="{{time}}", font="m_mid", color="fg", align="right", z=3, stripRow="l"))
add(dict(type="text", x=274, y=672, w=40, h=28, text="{{ampmLc}}", font="m_tiny", color="dim", align="left", z=3, stripRow="l"))
add(dict(type="text", x=874, y=668, w=116, h=36, text="{{range}}", font="m_mid", color="fg", align="right", z=3, stripRow="l"))
add(dict(type="text", x=996, y=672, w=40, h=28, text="{{u:distLc}}", font="m_tiny", color="dim", align="left", z=3, stripRow="l"))
add(dict(type="text", x=1676, y=668, w=90, h=36, text="{{ambient}}", font="m_mid", color="fg", align="right", z=3, stripRow="r"))
add(dict(type="text", x=1770, y=672, w=30, h=28, text="{{u:temp}}", font="m_tiny", color="dim", align="left", z=3, stripRow="r"))

doc = {
    "schemaVersion": 2,
    "name": "ID8 Sport",
    "theme": "id8sport",
    "packWaste": 3,
    "_bcPages": 3,
    "_about": "Neskuchno's ID8 SPORT cluster (the look ID8M), ported 1:1 from sargsyanvlad/neskuchno's "
              "isport.glsl / isrev.glsl / car.glsl: a six-sided deep-blue plate pointing left and right, cut by "
              "two gaps that lean with the red slanted rev bar (lit to the rpm, a predicted-limit warm strip, a "
              "shift flash), the four wheels seen from above, a leaning drive-mode box, a slanted coolant / fuel "
              "segment gauge pair with their labels, a hairline and the power / torque bars. The gear, the speed, "
              "km/h, the bar's thousands, the gauges' labels and the widget / tyre readings are text widgets. The "
              "BC button turns the widget's page (trip / now playing / tyres). The bottom strip shows the clock, "
              "the range and the outside temperature over a dark fill that leaves BMW's gear-letter window clear. "
              "Generated by tools/gen_id8sport.py.",
    "widgets": w,
}

out = sys.argv[1] if len(sys.argv) > 1 else "apps/cluster_themes/hud/layouts/id8sport.json"
with open(out, "w", encoding="utf-8") as f:
    json.dump(doc, f, ensure_ascii=False, indent=2)
print("wrote", out, "with", len(w), "widgets")
