"""
patch_giallo_bc.py - add the four-page BC widget to the Giallo layout (giallo.json).

    python3 tools/patch_giallo_bc.py apps/cluster_themes/hud/layouts/giallo.json

Giallo has no checked-in generator, so this patch script edits the shipped JSON in place and is idempotent:
it strips any previous BC-page additions, then rebuilds them. The BC button cycles four pages on the left
panel: 0 now playing (existing music widgets), 1 average, 2 trip, 3 map (Waze through the pod hole).

Both left-panel modes (normal pod and "full" half) get their own page widgets, gated by their existing toggle.
"""
import json
import sys

PAGES = {0: 'bcPage:giallo:0', 1: 'bcPage:giallo:1', 2: 'bcPage:giallo:2', 3: 'bcPage:giallo:3'}
MUSIC_IDS = {'l_head', 'note', 'media_cover', 'song', 'artist', 'idle', 't_el', 't_left',
             'lf_head', 'lf_note', 'lf_media_cover', 'lf_song', 'lf_artist', 'lf_idle', 'lf_el', 'lf_left'}
ADDED_PREFIX = 'bc1_'          # average page widgets (bc1_a* normal pod / bc1_f* full)
TRIP_PREFIX = 'bc2_'           # trip page widgets


def strip_previous(widgets):
    """Remove widgets this script added and undo BC showWhen / hole changes, so we can rebuild cleanly."""
    out = []
    for w in widgets:
        wid = w.get('id', '')
        if wid.startswith(ADDED_PREFIX) or wid.startswith(TRIP_PREFIX):
            continue
        sw = w.get('showWhen')
        if isinstance(sw, str) and 'bcPage:giallo:' in sw:
            # remove the BC condition, keep any other condition (e.g. media / !media)
            parts = [p for p in sw.split('&') if not p.startswith('bcPage:giallo:')]
            if parts:
                w['showWhen'] = '&'.join(parts)
            else:
                w.pop('showWhen', None)
        if w.get('type') == 'gibase':
            if w.get('holeWhen', '').startswith('bcPage:'):
                w['holeWhen'] = 'mapUp'          # restore original trigger
            w.pop('holeTheme', None)
        out.append(w)
    return out


def add_show(w, page):
    """Gate an existing widget on a BC page, preserving any other showWhen condition."""
    existing = w.get('showWhen')
    w['showWhen'] = PAGES[page] + ('&' + existing if existing else '')


FONT_H = {'gi_hdr': 19, 'gi_artist': 25, 'gi_title': 40, 'gi_lab': 17, 'gi_num': 34}


def txt(wid, x, y, w, font, text, toggle, page, **kw):
    d = {'id': wid, 'type': 'text', 'z': 5, 'x': int(x), 'y': int(y), 'w': int(w), 'h': FONT_H[font],
         'text': text, 'font': font, 'color': 'fg', 'align': 'center', 'toggle': toggle,
         'showWhen': PAGES[page], 'conn': 2}
    d.update(kw)
    return d


def build_pages(cx, width, top, toggle, pf):
    """Average (page 1) and trip (page 2) widgets for one left-panel mode. pf is the id prefix (a / f)."""
    W = []
    a, t = 'bc1_' + pf, 'bc2_' + pf
    x0 = cx - width / 2
    # ---- average page: two scale rules with live values and static ticks ----
    W.append(txt(a + 'head', x0, top, width, 'gi_hdr', 'AVERAGE', toggle, 1, color='head', spacing=2))
    W.append(txt(a + 'cl', x0, top + 58, width, 'gi_artist', 'l/100km', toggle, 1, color='dim'))
    W.append(txt(a + 'cv', x0, top + 106, width, 'gi_title', '{{avgCons}}', toggle, 1))
    for lab, tcx in (('0', cx - width * 0.32), ('10', cx), ('20', cx + width * 0.32)):
        W.append(txt(a + 'ct' + lab, tcx - 50, top + 166, 100, 'gi_num', lab, toggle, 1, color='dim'))
    W.append(txt(a + 'sl', x0, top + 216, width, 'gi_artist', 'km/h', toggle, 1, color='dim'))
    W.append(txt(a + 'sv', x0, top + 264, width, 'gi_title', '{{avgSpeed}}', toggle, 1))
    for lab, tcx in (('0', cx - width * 0.32), ('50', cx), ('100', cx + width * 0.32)):
        W.append(txt(a + 'st' + lab, tcx - 52, top + 324, 104, 'gi_num', lab, toggle, 1, color='dim'))
    # ---- trip page: four live rows ----
    W.append(txt(t + 'head', x0, top, width, 'gi_hdr', 'TRIP', toggle, 2, color='head', spacing=2))
    rows = [('TIME', '{{tripTime}}'), ('DIST', '{{tripDist}}'),
            ('AVG', '{{avgSpeed}}'), ('CONS', '{{avgCons}}')]
    for i, (lab, tok) in enumerate(rows):
        y = top + 72 + i * 68
        W.append(txt(t + 'l%d' % i, x0, y, width * 0.42, 'gi_lab', lab, toggle, 2,
                     color='dim', align='right'))
        W.append(txt(t + 'v%d' % i, x0 + width * 0.44, y - 8, width * 0.56, 'gi_title', tok, toggle, 2,
                     align='left'))
    return W


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else 'apps/cluster_themes/hud/layouts/giallo.json'
    layout = json.load(open(path))
    widgets = strip_previous(layout['widgets'])

    for w in widgets:
        # (1) the two backdrop layers open the map on BC page 3 instead of the mapUp setting
        if w.get('type') == 'gibase':
            w['holeWhen'] = PAGES[3]
            w['holeTheme'] = 'giallo'
        # (2) the music widgets show only on page 0; drop the old mapUp toggle (the map is a BC page now)
        if w.get('id') in MUSIC_IDS:
            tg = w.get('toggle')
            if isinstance(tg, str) and '!mapUp' in tg:
                w['toggle'] = tg.replace('&!mapUp', '').replace('!mapUp', '')
            add_show(w, 0)

    # (3) average + trip pages, one set per left-panel mode
    # normal pod: centre ~454, usable width ~360, header y 178
    widgets += build_pages(454, 360, 178, '!gialloLeft=full', 'a')
    # full left side: centre ~400, usable width ~440, header y 110
    widgets += build_pages(400, 440, 110, 'gialloLeft=full', 'f')

    layout['widgets'] = widgets
    layout['_bcPages'] = 4
    layout['mapLive'] = True
    with open(path, 'w') as f:
        json.dump(layout, f, indent=2, ensure_ascii=False)
        f.write('\n')
    print('%s: %d widgets, _bcPages=%d' % (path, len(widgets), layout['_bcPages']))


if __name__ == '__main__':
    main()
