"""
A dig's picture: what a Dig Together link carries (Justin, #connectome, 31 Dec 2026, 20:53Z: "the social card for a Dig
Together link needs to be much better").

The rabbithole as it stands, the way "Your rabbithole" is drawn on a graph: the song on now, the one or two before it and
the one up next, on the path's own band, each picker followed on it with their face, and everyone else on both songs on a
strand over it. A shared link is seen some 400 pixels wide, so it says little and says it large.

    svg(graph, dig) -> the drawing, for card_picture.py's picture_svg to fit in its frame

graph: graph.json. dig: what the relay says of a room (Rabbithole's server/together.py, /together/<room>/card):
{'by': whose, or None, 'songs': [{'cid', 'song', 'via'}], oldest first, 'at': which is on, 'playing'}. Everything in it is
what somebody's browser said, so every word is cut to a length and escaped, and a picker is one the graph knows or nobody.

    python3 dig_picture.py --graph graph.json --say "Dig together" --songs <cid>~<song>~<picker> ... > dig.svg

draws the two that stand still: /rabbithole/cards/dig.png, for a dig nobody is in, and rabbithole.png (rabbithole's repo).
"""

import math
import re
import urllib.parse
from xml.sax.saxutils import escape, quoteattr

W, H = 1152, 582                                         # card_picture.py's frame, less its margin
Y = 372                                                  # the path
INK, SOFT, LINK, GOLD, GREEN, HERE = '#0b0b0b', '#52514e', '#0645ad', '#eda100', '#2a9441', '#4a7c59'
AHEAD, PAPER = '#f25ca6', '#fcfcfb'
DIRT, HOLLOW, GRIT = '#6e5348', '#33231c', '#dcc9bd'                # the way behind, a tunnel (connectome.css, .ln .dirt)
FACE = '/index.php?title=Special:Redirect/file/'
WIDE = {**dict.fromkeys("iljtfrI.,'!|:;()[]- ", 0.33), **dict.fromkeys('mwMW@%', 0.92)}   # of a bold sans, near enough
NOTE = 'M-3 9a5 4 0 1 1 -1.6-3.2V-12l13-3v18a5 4 0 1 1-1.8-3.1v-10.6l-9.6 2.2z'


def wide(text, size):
    return sum(WIDE.get(c, 0.66 if c.isupper() else 0.56) for c in text) * size


def cut(text, size, room):
    text = ' '.join(str(text or '').split())[:120]
    if wide(text, size) <= room:
        return text
    while text and wide(text + '…', size) > room:
        text = text[:-1]
    return text.rstrip(' ,.-') + '…'


def lines(text, size, room, most=2):
    """A name on as many lines as `most`, broken between words; the last cut to its room."""
    words, out = ' '.join(str(text or '').split())[:120].split(' '), []
    while words and len(out) < most - 1:
        n = len(words)
        while n > 1 and wide(' '.join(words[:n]), size) > room:
            n -= 1
        out.append(cut(' '.join(words[:n]), size, room))
        words = words[n:]
    return out + ([cut(' '.join(words), size, room)] if words else [])


def tidy(song):
    """A tape's song by its name, as a reader wants it said: no track number, no segue (connectome-core.js, tapeTitle)."""
    name = re.sub(r'^\s*\d{1,3}[\s._)-]+(?=\D)', '', str(song or ''))
    return re.sub(r'[\s*>#@^-]+$', '', name).strip() or str(song or '').strip() or 'a song'


def cast(graph, cid):
    """Who is on a song: its cut's pickers, or its tape's night's."""
    on = graph['songcast'].get(cid)
    if on:
        return [p[0] for p in on['pickers'] if 0 <= p[0] < len(graph['people'])]
    tape = re.match(r'archive\.org/([^/]+)', cid)
    if tape:
        for m, c in zip(graph['music'], graph['cast']):
            if m[0] == 'lma:' + tape.group(1):
                return [p[0] for p in c if 0 <= p[0] < len(graph['people'])]
    return []


def steps(graph, dig):
    """The songs to draw, four at most: two before, the one on, and the next. [{song, tape, when, via, others}]"""
    songs, at = dig['songs'], dig['at']
    first = max(0, at - 2)
    out = []
    ids = {p[0]: i for i, p in enumerate(graph['people'])}
    before = None
    for i, s in enumerate(songs[first:at + 2], first):
        on = cast(graph, s['cid'])
        via = ids.get(s.get('via')) if i > first else None
        out.append({'song': tidy(s.get('song')), 'tape': s['cid'].startswith('archive.org/'), 'when': 'now' if i == at else 'next' if i > at else '',
                    'via': via, 'others': [p for p in on if before and p in before and p != via] if i > first else []})
        before = on
    return out


def face(graph, p, x, y, r):
    person = graph['people'][p]
    img = person[3] if len(person) > 3 else ''
    ring = f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r}" fill="{PAPER}" stroke="{INK}" stroke-width="4"/>'
    if not img:
        return ring + f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r * 0.36:.0f}" fill="{INK}"/>'
    href = FACE + urllib.parse.quote(img.replace(' ', '_')) + '&width=240'
    return (ring + f'<image href={quoteattr(href)} x="{x - r:.0f}" y="{y - r:.0f}" width="{2 * r}" height="{2 * r}" preserveAspectRatio="xMidYMid slice" '
            f'clip-path="circle({r}px at {r}px {r}px)"/><circle cx="{x:.0f}" cy="{y:.0f}" r="{r}" fill="none" stroke="{INK}" stroke-width="4"/>')


def text(x, y, said, size, colour=INK, anchor='middle', weight=700, family='sans', style=''):
    font = "'Liberation Sans', Arial, sans-serif" if family == 'sans' else "Georgia, 'Liberation Serif', serif"
    return (f'<text x="{x:.0f}" y="{y:.0f}" font-family="{font}" font-size="{size}" font-weight="{weight}" fill="{colour}" text-anchor="{anchor}" '
            f'paint-order="stroke" stroke="{PAPER}" stroke-width="8" stroke-linejoin="round"{style}>{escape(said)}</text>')


def rabbit(x, y, size, edge):
    """The rabbit on the path (connectome.js, runner), stretched out over the ground."""
    ovals = [(0.5, -6.2, 7, 3.4, -6), (-4, -5.8, 4, 3.5, 0), (7.8, -9, 3, 2.4, 12), (3.4, -12.2, 4.3, 1.25, 24), (4.8, -13.4, 4.3, 1.25, 42), (-8.2, -7.6, 1.7, 1.6, 0)]
    legs = 'M4.6 -4.4L10.6 -1.6M3.4 -4L8.6 -0.4M-5 -4L-11.4 -1.2M-4 -3.4L-9.4 0'
    body = ''.join(f'<ellipse cx="{a}" cy="{b}" rx="{c}" ry="{d}" transform="rotate({t} {a} {b})"/>' for a, b, c, d, t in ovals)
    return (f'<g transform="translate({x:.0f} {y:.0f}) scale({size})" stroke-linecap="round" stroke-linejoin="round">'
            f'<g fill="{edge}" stroke="{edge}" stroke-width="2.6"><path d="{legs}" fill="none" stroke-width="4"/>{body}</g>'
            f'<g fill="#fff"><path d="{legs}" fill="none" stroke="#fff" stroke-width="1.7"/>{body}</g><circle cx="8.8" cy="-9.4" r="0.75" fill="{edge}"/></g>')


def tunnel(way):
    """The way behind, dug through dirt (connectome.js, dug): its clods and pebbles are dashes of the same line, a little to each side of it."""
    row = lambda colour, wide, dash, dx, dy: f'<path {way} stroke="{colour}" stroke-width="{wide}" stroke-dasharray="{dash}" transform="translate({dx} {dy})"/>'
    return (f'<path {way} stroke="{DIRT}" stroke-width="34"/>' + row(DIRT, 33, '.1 37 .1 22 .1 52 .1 30', 4, 5) + row(DIRT, 33, '.1 27 .1 47 .1 20 .1 59', -4, -5)
            + row(GRIT, 4.6, '.1 76 .1 42 .1 108', 8, 11) + row(GRIT, 4.6, '.1 56 .1 128 .1 88', -8, -11) + f'<path {way} stroke="{HOLLOW}" stroke-width="17"/>')


def svg(graph, dig, say=None, under=None):
    st = steps(graph, dig)
    n = len(st)
    side = 118 if n > 1 else W / 2
    x = [side + (W - 2 * side) * i / max(1, n - 1) for i in range(n)]
    gap = (W - 2 * side) / max(1, n - 1) if n > 1 else W * 0.8
    out, over = [], []
    for i in range(1, n):
        ahead, mid = st[i]['when'] == 'next', (x[i - 1] + x[i]) / 2
        for k, p in enumerate(st[i]['others'][:2]):               # everyone else on both, a strand each
            up = 108 + 92 * k + (18 if st[i]['via'] is not None else -40)
            out.append(f'<path d="M{x[i - 1]:.0f} {Y}Q{mid:.0f} {Y - 2 * up} {x[i]:.0f} {Y}" fill="none" stroke="{SOFT}" stroke-width="5" stroke-dasharray="9 5"/>')
            over.append(face(graph, p, mid, Y - up, 32))
        way = f'd="M{x[i - 1]:.0f} {Y}H{x[i]:.0f}" stroke-linecap="round"'
        out.append(f'<path {way} stroke="{AHEAD}" stroke-width="24" opacity=".88"/>' if ahead else tunnel(way))
        if st[i]['via'] is not None:
            over.append(face(graph, st[i]['via'], mid, Y, 44))
    if n == 1:                                                                     # nothing behind it yet: whoever is on it, round it
        band = cast(graph, dig['songs'][dig['at']]['cid'])[:7]
        for k, p in enumerate(band):
            turn = math.pi * (0.5 if len(band) == 1 else 0.06 + 0.88 * k / (len(band) - 1))
            fx, fy = x[0] - 400 * math.cos(turn), Y - 236 * math.sin(turn)
            out.append(f'<path d="M{x[0]:.0f} {Y}L{fx:.0f} {fy:.0f}" stroke="{SOFT}" stroke-width="5" stroke-dasharray="9 5"/>')
            over.append(face(graph, p, fx, fy, 44))
    else:                                                                          # the rabbit, on the last of the path, past whoever is followed
        ahead, r = st[-1]['when'] == 'next', 38 if st[-1]['when'] == 'next' else 66
        over.append(rabbit((x[-2] + x[-1]) / 2 + (44 + gap / 2 - r) / 2, Y - 8, 2.8 if gap < 420 else 3.6, '#8f2f5f' if ahead else '#3a2212'))
    for i, s in enumerate(st):
        now, colour = s['when'] == 'now', GREEN if s['tape'] else GOLD
        r = 50 if now else 38
        if now:
            over.append(f'<circle cx="{x[i]:.0f}" cy="{Y}" r="{r + 16}" fill="{PAPER}" stroke="{HERE}" stroke-width="8" opacity=".95"/>')
        over.append(f'<circle cx="{x[i]:.0f}" cy="{Y}" r="{r}" fill="{PAPER}" stroke="{colour}" stroke-width="{12 if now else 9}"/>'
                    f'<path d="{NOTE}" transform="translate({x[i]:.0f} {Y}) scale({1.9 if now else 1.5})" fill="{INK}"/>')
        room, size = min(gap * 0.94, 2 * min(x[i], W - x[i])), 34 if now else 29
        top = Y + r + (56 if now else 42)
        for k, line in enumerate(lines(s['song'], size, room)):
            over.append(text(x[i], top + k * (size + 4), line, size, INK if s['when'] != 'next' else SOFT))
            foot = top + k * (size + 4)
        if s['when']:
            said = ('▶ on now' if dig.get('playing', True) else 'on now, paused') if now else 'up next'
            over.append(text(x[i], foot + 36, said, 27, HERE if now else '#b03070'))
    say = say or ('Dig with ' + dig['by'] if dig.get('by') else 'Dig together')
    head = text(0, 58, cut(say, 62, 800), 62, INK, 'start', family='serif')
    if under is None and dig.get('songs'):
        k = dig.get('in') or dig['at'] + 1                            # the relay sends the last few songs, and says how many there were
        under = f'{k} song{"" if k == 1 else "s"} into the rabbithole'
    if under:
        head += text(0, 102, cut(under, 31, W), 31, SOFT, 'start', 400)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}">{"".join(out)}{"".join(over)}{head}</svg>'


if __name__ == '__main__':
    import argparse
    import json
    ap = argparse.ArgumentParser(description='A picture of a rabbithole by hand.')
    ap.add_argument('--graph', required=True)
    ap.add_argument('--say', required=True)
    ap.add_argument('--under', default='')
    ap.add_argument('--at', type=int, default=0)
    ap.add_argument('--songs', nargs='+', required=True, help='<cid>~<its name>~<who was followed to it>')
    a = ap.parse_args()
    with open(a.graph) as f:
        g = json.load(f)
    print(svg(g, {'songs': [dict(zip(('cid', 'song', 'via'), s.split('~'))) for s in a.songs], 'at': a.at, 'playing': True}, a.say, a.under))
