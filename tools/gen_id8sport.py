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

# A baked font draws glyphs FROM THE TOP of the box and drops rows past boxH (hud_text.js mask()),
# so a box shorter than the font's cell height clips the glyphs' feet — that is why the car showed
# the "RPM X 1000", the gauge labels, the BC labels and the scale digits only half-height. Keep every
# text box at least its font's cell height + 2; `cy` stays the visual centre, the box grows around it.
CELLH = {"m_num": 30, "m_gear": 101, "m_speed": 66, "m_label": 21, "m_label_lg": 28, "m_tiny": 32,
         "m_val": 42, "m_mid": 29, "m_badge": 28, "m_unit": 36, "m_tyre": 23, "m_gl": 23, "v_title": 42}


def text(cx, cy, tw, th, t, font, color="fg", align="center", conn=0, **kw):
    h = max(th, CELLH.get(font, 0) + 2)
    return add(dict(type="text", x=round(cx - tw / 2), y=round(cy - h / 2), w=tw, h=h,
                    text=t, font=font, color=color, align=align, conn=conn, **kw))

def slm(x, cy, tw, th, t, font, color="fg", align="left", conn=0, **kw):
    """A source SLM slot: x is the slot's left end, cy the cap's middle."""
    return text(x + tw / 2, cy, tw, th, t, font, color, align, conn, **kw)

def slj(cx, cy, tw, th, t, font, color="fg", align="center", conn=0, **kw):
    """A source SLJ slot: cx is the slot's middle."""
    return text(cx, cy, tw, th, t, font, color, align, conn, **kw)

# ---- the whole look in one effect layer (connection 0); it stops at y 652 so BMW's
#      bottom strip (range, clock, outside temperature) stays uncovered ----
# The effect layer itself carries the BC map window. holeWhen "bcPage:id8sport:3" opens it only on
# the fourth BC page; hud.js hosts Waze there and the shader cuts the window out on that page.
# The hole covers the LEFT PENTAGON of the plate (the face left of the g1 slant, where the BC widget
# sits): bounding box x 47..867, y 106..582. The shader's max(dA, g1) trims the map to that pentagon
# so the right half of the plate keeps its gauges; the map does not fill the whole hexagon.
add(dict(type="id8sport", **{"class": "content"}, z=1, x=0, y=0, w=W, h=720, conn=0,
         hole=[47, 106, 820, 476], holeWhen="bcPage:id8sport:3", holeInset=0,
         holeAim=[0.5, 0.5], holeTheme="id8sport"))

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
#      u_gv.w (box half width) is set live from the mode string in hud.js, fitted to the enlarged
#      m_label_lg glyphs. The box itself (shader) is 44 px tall with 7 px corners.
text(116, 615, 210, 30, "{{mode}}", "m_label_lg", "fg", "center", conn=1)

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

# ---- the iDrive underline widget on the plate's left part (BC button turns it), after the owner's
#      real-car photos. Each page: a small left-aligned label sitting just above a fine rule that hooks
#      up at its right end (the rule is drawn by the effect shader at y 250 / 358, average and trip only),
#      with the value or scale below it. The now-playing page has no rules. Widget box x 190..470 (axis 330).
#      Three page dots: shader x 330, y 500, u_st.w.
WC_X = 330.0                     # = IS.car[0], the widget's upright axis
WX0, WX1 = 190, 470
P0, P1, P2 = "bcPage:id8sport:0", "bcPage:id8sport:1", "bcPage:id8sport:2"

# page 0 — NOW PLAYING: the M Classic music card, rebuilt in the ID8 Sport left panel. A rounded square
#      cover heads a centred column of the song name and the live lyric, with the amber progress bar
#      beneath — no curved cover background. Song / lyric can hold upper + lower case and CJK, so m_badge
#      with hud_text's cjk fallback (the 280 px box holds the ~265 px CJK lyric). Everything is painted on
#      ordinary image layers (the car-proven mediaart path), so the shader is untouched. The four BC dots
#      sit at y=500, well below the card.
# the blurred cover wash fills the whole left pentagon (owner, Dec 16 2026), under the card
add(dict(type="mcover", shape="id8pentagon", x=47, y=106, w=820, h=476, z=5, conn=1, showWhen=P0 + "&media"))
add(dict(type="mediaart", x=270, y=195, w=120, h=120, z=6, radius=6, conn=1, showWhen=P0 + "&media"))
slj(WC_X, 345, 280, 28, "{{mediaTitle}}", "m_badge", "fg", "center", conn=1, showWhen=P0, offsetY=2, z=7)
# the lyric is the prominent line while playing (owner, Dec 16 2026): v_title (38px SemiBold)
# instead of the title's 26px m_badge, wider box and a longer scroll window to match
slj(WC_X, 386, 340, 28, "{{mediaLyric:14}}", "v_title", "fg", "center", conn=1, showWhen=P0, offsetY=2, rate=240, z=7)
add(dict(type="mcprog", x=225, y=412, w=170, h=12, z=6, conn=1, showWhen=P0))  # bar x225..395
text(430, 428, 60, 24, "{{mediaElapsed}}", "m_tiny", "dim", "right", conn=1, showWhen=P0, z=7)

# Pages 1/2 text sits on connection 2, not 1 (Dec 23 2026): on conn 1 the
# sheet packer merged the 820x476 cover wash with the POWER/TORQUE readouts
# into one 1786x476 sheet and the layout needed 16.27 MiB of the 16 MiB pixel
# memory, so switching to ID8 Sport could be refused / OOM-killed back to
# BMW's cluster. On conn 2 (otherwise idle) the layout is ~8.4 MiB and the
# wash keeps its own 820x476 sheet. The page 1/2 text (x190..470) overlaps
# nothing on conn 1, so z order is unchanged in practice.
# page 1 — AVERAGE: two scale bars, each a label over a hooked rule and three evenly spaced ticks
#      below it. {{avgCons}} (L/100km, derived from fuel burned over distance) and {{avgSpeed}} are
#      live values; the shader draws a small pointer on each rule at the value's position. Ticks are
#      static labels (0/10/20 and 0/50/100) in the squared m_num font, as on the owner's photo.
slm(WX0, 232, 200, 15, "l/100km", "m_tiny", "dim", "left", conn=2, showWhen=P1)
slj(WX1 - 90, 232, 90, 20, "{{avgCons}}", "m_num", "fg", "right", conn=2, showWhen=P1)
for lab, cx in (("0", WX0 + 14), ("10", WC_X), ("20", WX1 - 14)):
    slj(cx, 288, max(40, len(lab) * 32), 24, lab, "m_num", "fg", "center", conn=2, showWhen=P1)
slm(WX0, 340, 200, 15, "km/h", "m_tiny", "dim", "left", conn=2, showWhen=P1)
slj(WX1 - 96, 340, 96, 20, "{{avgSpeed}}", "m_num", "fg", "right", conn=2, showWhen=P1)
for lab, cx in (("0", WX0 + 14), ("50", WC_X), ("100", WX1 - 14)):
    slj(cx, 396, max(44, len(lab) * 32), 24, lab, "m_num", "fg", "center", conn=2, showWhen=P1)

# page 2 — TRIP: the caption over the rule, then this drive's live figures. All from the car's own
#      data (elapsed moving time, distance, average speed, average consumption) so the page is never
#      a dead '--' the way it was before.
slm(WX0, 232, 280, 15, "TRIP", "m_label", "fg", "left", conn=2, showWhen=P2)
slm(WX0, 292, 120, 21, "TIME", "m_label", "dim", "left", conn=2, showWhen=P2)
slj(WX1 - 40, 292, 130, 30, "{{tripTime}}", "m_num", "fg", "right", conn=2, showWhen=P2)
slm(WX0, 336, 120, 21, "DIST", "m_label", "dim", "left", conn=2, showWhen=P2)
slj(WX1 - 40, 336, 130, 30, "{{tripDist}}", "m_num", "fg", "right", conn=2, showWhen=P2)
slm(WX0, 380, 120, 21, "AVG", "m_label", "dim", "left", conn=2, showWhen=P2)
slj(WX1 - 40, 380, 130, 30, "{{avgSpeed}}", "m_num", "fg", "right", conn=2, showWhen=P2)
slm(WX0, 424, 120, 21, "CONS", "m_label", "dim", "left", conn=2, showWhen=P2)
slj(WX1 - 40, 424, 130, 30, "{{avgCons}}", "m_num", "fg", "right", conn=2, showWhen=P2)


# ---- the bottom strip: BMW draws the range, the clock and the outside temperature under y ~652;
#      the theme draws its own in the same places over a dark fill that leaves BMW's gear-letter
#      window (x 1380..1460) clear. The strip widgets carry stripRow (l / r); hud.js puts them on
#      their own connection. (Same as the M Classic theme.) ----
add(dict(type="fill", x=0, y=652, w=1380, h=68, color="bg", z=0, stripRow="l"))
add(dict(type="fill", x=1460, y=652, w=460, h=68, color="bg", z=0, stripRow="r"))
add(dict(type="text", x=144, y=668, w=124, h=36, text="{{time}}", font="m_mid", color="fg", align="right", z=3, stripRow="l"))
add(dict(type="text", x=274, y=670, w=40, h=34, text="{{ampmLc}}", font="m_tiny", color="dim", align="left", z=3, stripRow="l"))
add(dict(type="text", x=874, y=668, w=116, h=36, text="{{range}}", font="m_mid", color="fg", align="right", z=3, stripRow="l"))
add(dict(type="text", x=996, y=670, w=40, h=34, text="{{u:distLc}}", font="m_tiny", color="dim", align="left", z=3, stripRow="l"))
add(dict(type="text", x=1676, y=668, w=90, h=36, text="{{ambient}}", font="m_mid", color="fg", align="right", z=3, stripRow="r"))
add(dict(type="text", x=1770, y=670, w=30, h=34, text="{{u:temp}}", font="m_tiny", color="dim", align="left", z=3, stripRow="r"))

doc = {
    "schemaVersion": 2,
    "name": "ID8 Sport",
    "theme": "id8sport",
    "packWaste": 3,
    "_bcPages": 4,
    "mapLive": True,
    "_about": "Neskuchno's ID8 SPORT cluster (the look ID8M), ported 1:1 from sargsyanvlad/neskuchno's "
              "isport.glsl / isrev.glsl / car.glsl: a six-sided deep-blue plate pointing left and right, cut by "
              "two gaps that lean with the red slanted rev bar (lit to the rpm, a predicted-limit warm strip, a "
              "shift flash), a leaning drive-mode box, a slanted coolant / fuel "
              "segment gauge pair with their labels, a hairline and the power / torque bars. The gear, the speed, "
              "km/h, the bar's thousands and the gauges' labels are text widgets. The BC button turns the iDrive "
              "underline widget through four pages: now playing (a clean song / artist stack with no rules and "
              "a live lyric line that scrolls when long, sourced from the active MediaPlayer's TITLE metadata), "
              "average (live l/100km and km/h figures with pointers on their hooked scale rules), trip "
              "(live TIME / DIST / AVG / CONS figures) and a map page. On the map "
              "page only the left pentagon of the six-sided plate (the face left of the g1 slant, where the BC "
              "widget sits) is cut out and the car's Waze navigation map is hosted into it (turn on Show Waze map "
              "inside the theme), so the map fills just that half of the frame and the right half keeps its gauges. "
              "The fine hooked rules "
              "and the page dots are drawn by the effect shader. The bottom strip shows the clock, "
              "the range and the outside temperature over a dark fill that leaves BMW's gear-letter window clear. "
              "Generated by tools/gen_id8sport.py.",
    "widgets": w,
}

out = sys.argv[1] if len(sys.argv) > 1 else "apps/cluster_themes/hud/layouts/id8sport.json"
with open(out, "w", encoding="utf-8") as f:
    json.dump(doc, f, ensure_ascii=False, indent=2)
print("wrote", out, "with", len(w), "widgets")
