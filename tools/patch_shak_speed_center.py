"""
patch_shak_speed_center.py - OBSOLETE (Dec 18 2026): the owner reverted Shak's map-up
speed and gear readouts to their upstream right-panel places, so this patch now does nothing.

    python3 tools/patch_shak_speed_center.py apps/cluster_themes/hud/layouts/shak.json

Upstream Shak centres the big speed + gear when no map is shown (widgets `speed`, `gear`,
toggle "!mapUp"), but moves them to the right edge when the map is up (`mspeed`, `mgear`,
toggle "mapUp") because the map hole occupies the middle. On a real car the map flag can be
on while the map itself is not drawn, leaving the middle empty and the readouts stranded on
the right. This patch centres the map-up widgets too, so the speed and gear stay in the
middle in both states -- matching the baked preview. Idempotent.
"""
import json
import sys

DEFAULT = 'apps/cluster_themes/hud/layouts/shak.json'

# the no-map centred widgets are the reference; the map-up widgets copy their geometry/font
REF = {}  # was mspeed/mspeed_unit/mgear -> centred; reverted by the owner
# only geometry + look are copied; keep the map-up widgets' id/toggle/text/sheet/conn
COPY_KEYS = ('x', 'y', 'w', 'h', 'font', 'align', 'color', 'z')


def patch(path):
    d = json.load(open(path, encoding='utf-8'))
    by_id = {w.get('id'): w for w in d['widgets']}
    changed = []
    for target, ref in REF.items():
        tw, rw = by_id.get(target), by_id.get(ref)
        if not tw or not rw:
            continue
        for k in COPY_KEYS:
            if k in rw and tw.get(k) != rw[k]:
                tw[k] = rw[k]
                changed.append('%s.%s' % (target, k))
    json.dump(d, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
    open(path, 'a').write('\n')
    return changed


if __name__ == '__main__':
    path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT
    changed = patch(path)
    print(('centred: ' + ', '.join(changed)) if changed else 'already centred (no change)')
