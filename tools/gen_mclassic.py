#!/usr/bin/env python3
"""Generate apps/cluster_themes/hud/layouts/mclassic.json.

Neskuchno M cluster, ported 1:1 from sargsyanvlad/neskuchno's M look. The mclassic effect
shader draws every graphic (the two mirrored boomerang rev counters, the coolant / oil corner
arcs, the top-down car, the average bars, the rail under the gear and the graphite-blue floor
with its road); the numerals and readings are text widgets at the source look's places.

    python3 tools/gen_mclassic.py apps/cluster_themes/hud/layouts/mclassic.json

Panel px = layer px: the effect widget covers the whole 1920x720 panel, so the shader's
geometry constants (M_SIDE, M_F, MG of the source) are used unchanged.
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
N_CAP = 28                  # the rev numerals' cap px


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


def text(cx, cy, tw, th, t, font, color="fg", align="center", conn=0, **kw):
    return add(dict(type="text", x=round(cx - tw / 2), y=round(cy - th / 2), w=tw, h=th,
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

# ---- gear over the speed, the speed and km/h (M_SLOTS) ----
text(960, 340, 200, 110, "{{gear}}", "m_gear", "fg", "center", conn=1)
text(960, 481.2, 320, 82, "{{speed}}", "m_speed", "fg", "center", conn=1)
text(1111 + 45, 467, 90, 29, "{{u:speedLc}}", "m_tiny", "dim", "center", conn=1)

# ---- coolant / oil labels and readings at the corner arcs (M_SLOTS) ----
# the label right of the left arc, the value under it; the right side is the mirror image
text(160 - 60, 563, 120, 24, "COOLANT", "m_label", "dim", "right", conn=1)
text(161 - 40, 531.6, 80, 24, "{{coolant}}\u00b0C", "m_label", "fg", "right", conn=1)
text(1760 + 30, 563, 60, 24, "OIL", "m_label", "dim", "left", conn=1)
text(1759 + 40, 531.6, 80, 24, "{{oil}}\u00b0C", "m_label", "fg", "left", conn=1)

# ---- the tyre temperatures round the car (M_WR wr0..wr3) ----
for label, cx, cy in [("{{tyreT:FL}}\u00b0C", 205, 343), ("{{tyreT:FR}}\u00b0C", 439, 343),
                      ("{{tyreT:RL}}\u00b0C", 205, 430), ("{{tyreT:RR}}\u00b0C", 439, 430)]:
    text(cx, cy, 66, 29, label, "m_tiny", "dim", "center", conn=1)

# ---- the right wing's page (the BC button turns it): the source's averages / trip / media ----
text(1503.2 + 108, 286.2 - 33, 217, 26, "l/100km", "m_tiny", "dim", "center", conn=1, showWhen="bcPage:mclassic:0")
text(1503.2 + 108, 405.4 - 33, 217, 26, "{{u:speedLc}}", "m_tiny", "dim", "center", conn=1, showWhen="bcPage:mclassic:0")
text(1503.2 + 108, 286.2 - 33, 217, 26, "TRIP", "m_label", "dim", "center", conn=1, showWhen="bcPage:mclassic:1")
text(1503.2 + 108, 405.4 - 33, 217, 26, "{{time}}", "m_val", "dim", "center", conn=1, showWhen="bcPage:mclassic:1")
text(1503.2 + 108, 286.2 - 33, 217, 26, "NOW PLAYING", "m_label", "dim", "center", conn=1, showWhen="bcPage:mclassic:2")

doc = {
    "schemaVersion": 2,
    "name": "M Neskuchno",
    "theme": "mclassic",
    "packWaste": 3,
    "_bcPages": 3,
    "_about": "Neskuchno's M cluster, ported 1:1 from sargsyanvlad/neskuchno's M look: two mirrored "
              "boomerang rev counters (fitted hyperbola edges, a brushed-fibre band lit to the rpm, a red "
              "marker with an amber strip and a red end), the coolant arc in the lower-left corner and the "
              "oil arc mirrored in the lower-right (superellipse rim, dark track, lit inner line, red needle), "
              "a top-down car with its four tyre readouts in the left wing, the average consumption / speed "
              "bars in the right wing, and the rail under the gear. The whole look is one mclassic effect "
              "layer; the numerals and readings are text widgets. The BC button turns the right wing's page "
              "(averages / trip / now playing). Generated by tools/gen_mclassic.py.",
    "widgets": w,
}

out = sys.argv[1] if len(sys.argv) > 1 else "apps/cluster_themes/hud/layouts/mclassic.json"
with open(out, "w", encoding="utf-8") as f:
    json.dump(doc, f, ensure_ascii=False, indent=2)
print("wrote", out, "with", len(w), "widgets")
