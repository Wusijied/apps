#!/usr/bin/env python3
"""Generate apps/cluster_themes/hud/layouts/mclassic.json.

Neskuchno M cluster, ported 1:1 from sargsyanvlad/neskuchno's M look. The mclassic effect
shader draws every graphic (the two mirrored boomerang rev counters, the fuel / oil corner
arcs, the top-down car, the average bars, the rail under the gear and the graphite-blue floor
with its road); the numerals and readings are text widgets at the source look's places.

    python3 tools/gen_mclassic.py apps/cluster_themes/hud/layouts/mclassic.json

Panel px = layer px: the effect widget covers the whole 1920x720 panel, so the shader's
geometry constants (M_SIDE, M_F, MG of the source) are used unchanged.

Text slots are the source look's own (shared/nsk_model.js): M_SLOTS (mGear, mSpeed, mUnit,
mCool*, mOil*), M_WR (wr0..wr5), the side info layout (the tyres round the car in the left
wing, the averages over their bars in the right wing), the drive label (drv), the rev
counters' unit (bstL) and the scale numerals (_mScaleSlots). neskuchno's SLM slots put their
left end at x and the cap's middle at cy; SLJ slots put their middle at cx. Here `text()`
takes a slot's middle, so an SLM slot (x, cy, w) becomes cx = x + w/2.
"""
import json, math, sys

W, H = 1920, 720

# ---- the source look's fitted constants (shared/nsk_model.js) ----
S_RIM = [493.669, -0.16594, 0.67006, 63.858, 325.28]
S_INN = [577.733, -0.12592, 0.49995, 59.207, 318.37]
Y_T, Y_B = 118, 612
KF = [1.2371292320, -0.0021362989, 0.0001677419, 0.0225759726]
COWL_X = 730
TOP = 8                     # the scale's top thousand (8); rpmMax rounded up to an even thousand


def hyp(k, y):
    d = y - k[4]
    return k[0] + k[1] * d + k[2] * (math.sqrt(d * d + k[3] * k[3]) - k[3])


def m_frac(y):
    d = y - S_RIM[4]
    q = math.sqrt(d * d + S_RIM[3] * S_RIM[3])
    return KF[0] + KF[1] * y + KF[2] * q + KF[3] * d / q


def m_y(f):
    lo, hi = Y_T - 20, Y_B + 20
    for _ in range(40):
        m = (lo + hi) / 2
        if m_frac(m) > f:
            lo = m
        else:
            hi = m
    return (lo + hi) / 2


w = []
n = 0


def add(d):
    global n
    d.setdefault("z", 5)
    d["id"] = d.get("id", "w%d" % n)
    n += 1
    w.append(d)
    return d


# A baked font draws its glyphs FROM THE TOP of the widget box and clips anything past boxH
# (shared/hud_text.js mask(): `if dy < 0 || dy >= boxH) continue`). So the box height must be at
# least the font's cellHeight or the glyph's feet are cut off — that is why the car showed the
# l/100km, km/h, 10 / 20 / 50 / 100 and the tyre labels truncated. Keep every text box tall
# enough; `cy` stays the glyphs' top-to-bottom centre, the box grows symmetrically about it.
CELLH = {"m_num": 30, "m_gear": 101, "m_speed": 66, "m_label": 21, "m_tiny": 32,
         "m_val": 42, "m_mid": 40, "m_badge": 28, "m_unit": 36, "m_tyre": 23, "m_gl": 23, "v_title": 42}


def text(cx, cy, tw, th, t, font, color="fg", align="center", conn=0, **kw):
    h = max(th, CELLH.get(font, 0) + 2)   # never clip the font's descenders / digits
    return add(dict(type="text", x=round(cx - tw / 2), y=round(cy - h / 2), w=tw, h=h,
                    text=t, font=font, color=color, align=align, conn=conn, **kw))


# ---- the whole look in one effect layer (connection 0); it stops at y 652 as the source's bg does,
#      so BMW's bottom strip (range, clock, drive mode, the gear letter) stays uncovered ----
add(dict(type="mclassic", **{"class": "content"}, z=0, x=0, y=0, w=W, h=652, conn=0))

# ---- rev numerals 0 2 4 6 8, just inside each boomerang's band (squared, as the picture) ----
# the source puts the numeral 16 px in from the inner edge (22 at 2 and 4), on its tick (7 px over
# it at the others); the slot is 44 px wide and its middle is the numeral's middle.
for k in (0, 2, 4, 6, 7):
    kk = TOP if k == 7 else k
    f = kk / TOP
    mid = kk in (2, 4)
    cy = m_y(f) - (0 if mid else 7)
    cx = min(hyp(S_INN, cy) + (22 if mid else 16), COWL_X - 3 - 44) + 22
    text(cx, cy, 44, 38, str(kk), "m_num", "fg", "center", conn=0)
    text(1920 - cx, cy, 44, 38, str(kk), "m_num", "fg", "center", conn=0)

# ---- the drive mode over the gear (the source's drv slot; its name comes from the car) ----
text(960, 182.4, 460, 26, "{{mode}}", "m_label", "fg", "center", conn=1)

# ---- gear over the speed, the speed and km/h (M_SLOTS) ----
text(960, 340, 200, 110, "{{gear}}", "m_gear", "fg", "center", conn=1)
text(960, 481.2, 320, 82, "{{speed}}", "m_speed", "fg", "center", conn=1)
text(1111 + 45, 467, 90, 29, "{{u:speedLc}}", "m_tiny", "dim", "left", conn=1)

# ---- the rev counters' unit at the right one's foot (the source's bstL slot) ----
text(1354 + 85, 613.1, 170, 20, "1/min x 1000", "m_tiny", "dim", "left", conn=1)

# ---- fuel / oil corner arcs: the word over the arc's top (wr4 / wr5), the reading inside it
#      (mFuelV / mOilV) and its unit under it (mFuelL / mOilL). The fuel reading is a percent
#      ({{fuelPct}}); the oil reading keeps its degree sign. ----
text(63 + 50, 463, 100, 16, "FUEL", "m_label", "dim", "center", conn=1)
text(1757 + 50, 463, 100, 16, "OIL", "m_label", "dim", "center", conn=1)
text(81 + 40, 531.6, 80, 28, "{{fuelPct}}", "m_label", "fg", "right", conn=1)
text(100 + 30, 563, 60, 24, "%", "m_label", "dim", "right", conn=1)
text(1759 + 40, 531.6, 80, 28, "{{oil}}", "m_label", "fg", "left", conn=1)
text(1760 + 30, 563, 60, 24, "\u00b0C", "m_label", "dim", "left", conn=1)

# ---- the left wing: TYRES over the top-down car, each pressure beside its wheel (SLJ, Jost in the
#      source) with its temperature under it (M_WR wr0..wr3). The source writes "TYRES . BAR"; the
#      M label font here has no middle dot, so a slash stands in. ----
text(318.8, 258, 170, 23, "TYRES / BAR", "m_label", "dim", "center", conn=1)
for t, cx, cy in [("{{tyreP:FL}}", 194, 312), ("{{tyreP:FR}}", 441, 312),
                  ("{{tyreP:RL}}", 194, 399), ("{{tyreP:RR}}", 441, 399)]:
    text(cx, cy, 90, 34, t, "m_tiny", "fg", "right" if cx < 300 else "left", conn=1)
for t, cx, cy in [("{{tyreT:FL}}\u00b0C", 205, 350), ("{{tyreT:FR}}\u00b0C", 439, 350),
                  ("{{tyreT:RL}}\u00b0C", 205, 437), ("{{tyreT:RR}}\u00b0C", 439, 437)]:
    text(cx, cy, 72, 34, t, "m_tiny", "dim", "right" if cx < 300 else "left", conn=1)

# ---- the right wing's iDrive BC widget (the BC button turns it), rebuilt from the owner's real-car
#      photos in the same three-page style as ID8 Sport: page 0 now playing, page 1 average, page 2 trip.
#      The fine hooked rules and the page dots are drawn by the effect shader (heading rule y 272 on
#      the average and trip pages, average's second scale rule y 386, dots y 442). The now-playing page
#      is a clean centred title / song / artist stack with NO rules at all.
#      Song and artist can hold upper + lower case and CJK, so m_badge (U/L/digits) with hud_text's CJK
#      fallback. The car does not publish average consumption, so its value is '--' while the live speed
#      fills the km/h value beside static 0 / 50 / 100 scale ticks, as on the car. ----
P0 = "bcPage:mclassic:0"; P1 = "bcPage:mclassic:1"; P2 = "bcPage:mclassic:2"

# page 0 — NOW PLAYING: a compact music card CENTRED in the right wing panel, now over a soft cover
#      background. The square cover heads a left-aligned column of the scrolling lyric and the song name,
#      with a progress bar and its elapsed time beneath. The whole column shares a left edge of x=1485 so
#      it sits centred in the ~1450..1790 panel. The lyric box is 320 px wide because CJK fallback draws
#      each Han glyph 26 px wide in m_badge — a 10-char line like "结局平躺下来 看谁厉害" is ~265 px and
#      overflowed the old 240 px box. Rows, by TOP edge: cover 240..360, lyric 368..398, song 403..433
#      (above the y=442 page dots), progress 448..460 with elapsed time to its right.
#      The cover background (mcover) fills the WHOLE right-wing crescent ("half-moon"): the album art
#      is enlarged, blurred and dimmed, then clipped in paintMcSail to the wedge JUST inside the red
#      boomerang arc (left edge = shader KI/edge mirrored to screen px), bulging to the outer lip at
#      x=1780 (short of the corner oil/temp gauge) and tapering to nothing at the top/bottom tips. So
#      the wash covers the entire moon, not just a rectangle behind the square cover — like the owner's
#      real-car photo where the "Jay Chou" art fills the crescent. It sits at z=5 (below cover z=6 /
#      text z=7) and only shows while a track plays. Everything is painted on ordinary image layers
#      (the car-proven mediaart path): no shader sampler / texture binding.
add(dict(type="mcover", x=1270, y=130, w=560, h=520, z=5, conn=1, showWhen=P0 + "&media"))
add(dict(type="mediaart", x=1485, y=250, w=120, h=120, z=6, conn=1,
         radius=6, showWhen=P0 + "&media"))
# Lyric enlarged + glowing so it reads clearly over the busy blurred cover (owner 16 Dec 2026),
# same treatment as ID8 Sport: v_title (38px SemiBold, real letter glyphs) instead of m_mid
# (34px Orbitron digits, letters only via fallback), 14-char scroll window. glow=1 uses the
# theme's glow (0.4 here; mclassic has no other glowing widget).
text(1645, 394, 340, 42, "{{mediaLyric:14}}", "v_title", "fg", "left", conn=1, showWhen=P0, z=7, glow=1, rate=240)
text(1645, 431, 320, 30, "{{mediaTitle}}", "m_badge", "fg", "left", conn=1, showWhen=P0, z=7)
add(dict(type="mcprog", x=1485, y=458, w=200, h=12, z=6, conn=1, showWhen=P0))
text(1710, 456, 60, 34, "{{mediaElapsed}}", "m_tiny", "dim", "right", conn=1, showWhen=P0, z=7)
# no track yet: keep a small hint so the card is not an empty box (mutually exclusive with the lyric)
text(1645, 393, 320, 30, "NOW PLAYING", "m_label", "dim", "left", conn=1,
     showWhen=P0 + "&!media", z=7)

# page 1 — AVERAGE: l/100km label and live {{avgCons}} over the heading rule (y 272), its 0 / 10 / 20
#      ticks under it; km/h label and live {{avgSpeed}} over the second rule (y 386), its 0 / 50 / 100
#      ticks under that. The shader draws a pointer on each rule at the value's place (u_bars.xy).
#      Every box is tall enough for its font (see CELLH), rows spaced so the glyphs clear the rules
#      and the page dots (y 442).
text(1560, 252, 120, 34, "l/100km", "m_tiny", "dim", "left", conn=1, showWhen=P1)
text(1690, 252, 62, 32, "{{avgCons}}", "m_num", "fg", "right", conn=1, showWhen=P1)
for lab, cx in [("0", 1517), ("10", 1612), ("20", 1707)]:
    text(cx, 299, max(44, len(lab) * 32), 32, lab, "m_num", "fg", "center", conn=1, showWhen=P1)
text(1560, 366, 120, 34, "km/h", "m_tiny", "dim", "left", conn=1, showWhen=P1)
text(1696, 366, 96, 32, "{{avgSpeed}}", "m_num", "fg", "right", conn=1, showWhen=P1)
for lab, cx in [("0", 1517), ("50", 1612), ("100", 1707)]:
    text(cx, 413, max(44, len(lab) * 32), 32, lab, "m_num", "fg", "center", conn=1, showWhen=P1)

# page 2 — TRIP: caption over the heading rule, then this drive's live figures in four rows, all
#      derived from the car's own data. m_label carries the uppercase captions (m_tiny has none).
text(1590, 258, 174, 16, "TRIP", "m_label", "fg", "left", conn=1, showWhen=P2)
text(1540, 298, 90, 21, "TIME", "m_label", "dim", "left", conn=1, showWhen=P2)
text(1660, 298, 120, 30, "{{tripTime}}", "m_num", "fg", "right", conn=1, showWhen=P2)
text(1540, 334, 90, 21, "DIST", "m_label", "dim", "left", conn=1, showWhen=P2)
text(1660, 334, 120, 30, "{{tripDist}}", "m_num", "fg", "right", conn=1, showWhen=P2)
text(1540, 370, 90, 21, "AVG", "m_label", "dim", "left", conn=1, showWhen=P2)
text(1660, 370, 120, 30, "{{avgSpeed}}", "m_num", "fg", "right", conn=1, showWhen=P2)
text(1540, 406, 90, 21, "CONS", "m_label", "dim", "left", conn=1, showWhen=P2)
text(1660, 406, 120, 30, "{{avgCons}}", "m_num", "fg", "right", conn=1, showWhen=P2)

# ---- the bottom strip: BMW draws the range, the clock and the outside temperature under y ~652; the M
#      theme draws its own in the same places (the M fonts' numbers and units) over a dark fill that
#      leaves BMW's gear-letter window (x 1380..1460) clear, so BMW shows no black box. The strip widgets
#      carry stripRow (l / r); hud.js puts them on their own connection. ----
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
    "name": "M Neskuchno",
    "theme": "mclassic",
    "packWaste": 3,
    "_bcPages": 3,
    "_about": "Neskuchno's M cluster, ported 1:1 from sargsyanvlad/neskuchno's M look: two mirrored "
              "boomerang rev counters (fitted hyperbola edges, a brushed-fibre band lit to the rpm, a red "
              "marker with an amber strip and a red end), the fuel arc in the lower-left corner and the "
              "oil arc mirrored in the lower-right (superellipse rim, dark track, lit inner line, red needle), "
              "a top-down car with its tyre pressures and temperatures in the left wing, and the rail under the gear. "
              "The drive mode, the rev counters' unit, the gear, the speed, km/h and the corner-arc readings are text "
              "widgets. The BC button turns the right wing's iDrive underline widget through three pages as on the "
              "owner's real car (the same style as ID8 Sport): now playing (a clean centred title / song / artist "
              "stack with no rules at all), average (live l/100km and km/h figures with pointers on their hooked "
              "scale rules) and trip (live TIME / DIST / AVG / CONS figures). The fine hooked rules (on the average "
              "and trip pages), the value pointers and page dots are drawn by the "
              "effect shader. The bottom strip shows the clock, the range and the outside "
              "temperature in the M fonts, over a dark fill that leaves BMW's gear-letter window clear. Generated by "
              "tools/gen_mclassic.py.",
    "widgets": w,
}

out = sys.argv[1] if len(sys.argv) > 1 else "apps/cluster_themes/hud/layouts/mclassic.json"
with open(out, "w", encoding="utf-8") as f:
    json.dump(doc, f, ensure_ascii=False, indent=2)
print("wrote", out, "with", len(w), "widgets")
