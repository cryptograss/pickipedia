"""
Every card's own graph as a picture: what a shared bacon link carries (Justin, #interfaces, 28 Nov 2026: "is it
possible to use a screen grab or SVG of the show itself as the image"; #connectome, 24 Dec 2026, 18:00Z: "every card
getting its own picture is a good idea").

    python3 card_picture.py --out DIR --cache DIR [--budget 30] [--wiki https://pickipedia.xyz/]

DIR is connectome_card.py's --out. Its to-picture.json lists each link there is a card for (a show's or a record's
key, p:<a picker>, s:<a song>, page:<a page>) and the card's file, the likelier to be shared first. For each this
writes cards/<the card's md5>.png, 1200 by 630 (the size Telegram, Signal, Mastodon and X want a link's picture), and
pictures.json, {the link's key: file}. card_titles.mjs reads that and names the picture in the map that rabbithole's
public/bacon.html writes a link's head from. A link with no picture yet keeps the Oracle's.

The picture is the card's own SVG, so it says what the card says. A link's picture has to be raster, and the
card is drawn for a browser, so before it is drawn here:
  - the notes a pointer opens (.cc-tip, .cc-hi), the wide invisible lines a finger lands on (.cc-hit) and the
    ▶ of a song (.cc-play) go: nothing on a picture can be pressed;
  - a photo's round crop, CSS's circle() in clip-path, which librsvg doesn't draw, becomes a <clipPath>;
  - a photo, which the card names by its address, comes in as data, fetched once and kept in --cache;
  - the one look the card takes from the wiki's stylesheet, the paper-coloured edge round a label
    (ext.pickipediaContent.connectome.css, .cc-lab), comes in as a <style>;
  - Georgia, which the build hasn't got, is stood in for by Liberation Serif, not DejaVu Serif (FONTS).
rsvg-convert draws it (librsvg2-bin, in the Jenkins image), and Pillow keeps it in COLOURS colours, a quarter to a
third of the size: there are some thousands of these and three machines' worth of copies. Without Pillow only the
wiki's own show pages are drawn, as they were before 24 Dec 2026.

What is drawn is kept in --cache, one picture a link, and drawn again only when its card changes. A build draws for
--budget seconds and leaves the rest to the next, those with no picture first; until then a changed card's link
keeps the picture it had. A picture nothing has asked for in KEEP days goes.
"""

import argparse
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, timedelta

SVG = 'http://www.w3.org/2000/svg'
ET.register_namespace('', SVG)

try:
    from PIL import Image
except ImportError:                                      # the build goes on without it (above)
    Image = None

W, H, PAD = 1200, 630, 24
COLOURS = 64                                             # line art, and a few small round photos
KEEP = 14                                                # days
LOOK = 1                                                 # up by one when what this file does to a card changes: all drawn again
PAPER = '#fcfcfb'
# .cc-lab, as ext.pickipediaContent.connectome.css draws it.
STYLE = '.cc-lab { paint-order: stroke; stroke: #fcfcfb; stroke-width: 4px; stroke-linejoin: round; }'
GONE = ('cc-tip', 'cc-hi', 'cc-hit', 'cc-play')
# The card's type is Georgia, which the build has no copy of, and its labels are placed for Georgia's widths:
# fontconfig's serif is DejaVu Serif, wider still, and a long name ran into the next one. Liberation Serif
# (fonts-liberation, in the Jenkins image) is a little narrower than Georgia, as the browsers' own stand-ins are.
FONTS = "Georgia, 'Liberation Serif', serif"
CIRCLE = re.compile(r'^\s*circle\(\s*([\d.]+)px\s+at\s+([\d.]+)px\s+([\d.]+)px\s*\)\s*$')
HREF = '{http://www.w3.org/1999/xlink}href'


def svg_of(card_html):
    """The <svg> of a card's html, as text: the card is a div with a head, the drawing and a foot. A song cut more
    than once has a drawing for each; the first is the one the page opens on."""
    start, depth = card_html.find('<svg'), 0
    if start < 0:
        return None
    for tag in re.finditer(r'<svg\b|</svg>', card_html[start:]):
        depth += 1 if tag.group() == '<svg' else -1
        if depth == 0:
            return card_html[start:start + tag.end()]
    return None


def _classes(el):
    return (el.get('class') or '').split()


def _strip(parent):
    for child in list(parent):
        if any(c in GONE for c in _classes(child)):
            parent.remove(child)
        else:
            _strip(child)


def _num(v, default=0.0):
    try:
        return float(v)
    except (TypeError, ValueError):
        return default


def picture_svg(card_svg, fetch):
    """The card's drawing as a picture's: W by H, the card fitted in the middle on its own paper.

    fetch(url) -> (bytes, mime), or None where it can't be had: a photo that can't be fetched is left out.
    """
    root = ET.fromstring(card_svg)
    _strip(root)
    defs = ET.Element(f'{{{SVG}}}defs')
    style = ET.SubElement(defs, f'{{{SVG}}}style')
    style.text = STYLE
    clips = 0
    for parent in root.iter():
        for image in [c for c in parent if c.tag == f'{{{SVG}}}image']:
            href = image.get('href') or image.get(HREF)
            got = fetch(href) if href else None
            if not got:
                parent.remove(image)
                continue
            data, mime = got
            image.set('href', f'data:{mime};base64,' + base64.b64encode(data).decode('ascii'))
            image.attrib.pop(HREF, None)
            crop = CIRCLE.match(image.get('clip-path') or '')
            if crop:
                r, cx, cy = (float(g) for g in crop.groups())
                clips += 1
                clip = ET.SubElement(defs, f'{{{SVG}}}clipPath', id=f'pic-crop-{clips}')
                ET.SubElement(clip, f'{{{SVG}}}circle', cx=f'{_num(image.get("x")) + cx:.1f}',
                              cy=f'{_num(image.get("y")) + cy:.1f}', r=f'{r:.1f}')
                image.set('clip-path', f'url(#pic-crop-{clips})')
    root.insert(0, defs)
    # The card drawn inside the picture's own frame: its viewBox kept, fitted and centred (preserveAspectRatio's
    # default), on paper that fills the frame.
    for attr in ('width', 'height', 'class', 'role', 'aria-label'):
        root.attrib.pop(attr, None)
    if 'Georgia' in (root.get('font-family') or ''):
        root.set('font-family', FONTS)
    root.set('x', str(PAD))
    root.set('y', str(PAD))
    root.set('width', str(W - 2 * PAD))
    root.set('height', str(H - 2 * PAD))
    frame = ET.Element(f'{{{SVG}}}svg', width=str(W), height=str(H), viewBox=f'0 0 {W} {H}')
    ET.SubElement(frame, f'{{{SVG}}}rect', width=str(W), height=str(H), fill=PAPER)
    frame.append(root)
    return ET.tostring(frame, encoding='unicode')


# Whose pictures a card may carry: the wiki's own files, and the covers archive.org shows for a tape.
HOSTS = ('iiif.archive.org',)
MOST = 5_000_000


def fetcher(wiki, cache_dir, opener=urllib.request.urlopen):
    """fetch(href) for picture_svg: a photo by its address, fetched once and kept in cache_dir by it. fetch.missed
    counts what couldn't be had, for a caller to know a picture is short of one."""
    os.makedirs(cache_dir, exist_ok=True)
    failed = set()                                       # asked for once a build, however many cards show it
    silent = {}                                          # a host -> how many times it didn't answer: three, and it's left be

    def fetch(href):
        url = urllib.parse.urljoin(wiki, href)
        parts = urllib.parse.urlsplit(url)
        if parts.netloc != urllib.parse.urlsplit(wiki).netloc and not (parts.scheme == 'https' and parts.netloc in HOSTS):
            return None
        key = hashlib.sha1(url.encode()).hexdigest()
        body, kind = os.path.join(cache_dir, key), os.path.join(cache_dir, key + '.mime')
        if os.path.exists(body) and os.path.exists(kind):
            with open(body, 'rb') as f, open(kind) as m:
                return f.read(), m.read().strip()
        data = mime = None
        if url not in failed and silent.get(parts.netloc, 0) < 3:
            try:
                with opener(urllib.request.Request(url, headers={'User-Agent': 'pickipedia-card-picture'}), timeout=10) as r:
                    data, mime = r.read(MOST + 1), r.headers.get_content_type()
            except Exception as e:  # noqa: BLE001 -- a photo missing leaves the picture without it, and says so
                print(f'card picture: {url} not fetched ({e})', file=sys.stderr)
                if not isinstance(e, urllib.error.HTTPError):
                    silent[parts.netloc] = silent.get(parts.netloc, 0) + 1
        if not data or len(data) > MOST or not mime.startswith('image/'):
            failed.add(url)
            fetch.missed += 1
            return None
        with open(body, 'wb') as f:
            f.write(data)
        with open(kind, 'w') as m:
            m.write(mime)
        return data, mime
    fetch.missed = 0
    return fetch


def draw(svg_text, png_path, run=subprocess.run):
    """svg_text drawn to png_path by rsvg-convert, in COLOURS colours where Pillow is there to do it."""
    part = png_path + '.part'
    run(['rsvg-convert', '--width', str(W), '--height', str(H), '--format', 'png', '--output', part],
        input=svg_text.encode(), check=True, timeout=60)
    if Image is not None:
        with Image.open(part) as im:
            # an octree, not Pillow's median cut, which gives a thin line's colour away: gold came out tan
            small = im.convert('RGB').quantize(COLOURS, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        small.save(part, format='PNG')
    os.replace(part, png_path)


def place(kept, to):
    """The kept picture where the build wants it: the same file under a second name, or a copy with its time where the
    two are on different disks. Its time stays either way, so an rsync sends only what was drawn again."""
    if os.path.exists(to):
        os.remove(to)
    try:
        os.link(kept, to)
    except OSError:
        shutil.copy2(kept, to)


def pictures(todo, out, cache, fetch, budget, today, run=subprocess.run, clock=time.monotonic):
    """Every [key, card file] of todo that has a picture, placed in out/cards: {key: file}; and how many were drawn,
    and how many wait. kept.json says of each picture what it was drawn from: [the card's hash, the picture's SVG's
    hash, the day last asked for, the day a photo of it couldn't be had or '']."""
    kept_dir, book = os.path.join(cache, 'kept'), os.path.join(cache, 'kept.json')
    os.makedirs(kept_dir, exist_ok=True)
    try:
        with open(book) as f:
            kept = json.load(f)
    except (OSError, ValueError):
        kept = {}
    fresh, changed = [], []
    for key, card in todo:
        with open(os.path.join(out, card)) as f:
            svg = svg_of(f.read())
        if not svg:
            continue
        name = os.path.splitext(os.path.basename(card))[0] + '.png'
        have = kept.get(name) if os.path.exists(os.path.join(kept_dir, name)) else None
        raw = hashlib.sha256(f'{LOOK} {COLOURS if Image else 0} {svg}'.encode()).hexdigest()
        if not have:
            fresh.append((key, name, svg, raw))
        else:
            have[2] = today
            if have[0] != raw or have[3] not in ('', today):
                changed.append((key, name, svg, raw))
    until, drawn, waiting = clock() + budget, 0, 0
    for key, name, svg, raw in fresh + changed:
        if clock() >= until:
            waiting += 1
            continue
        missed = fetch.missed
        try:
            text = picture_svg(svg, fetch)
            sig = hashlib.sha256(f'{LOOK} {COLOURS if Image else 0} {text}'.encode()).hexdigest()
            if name not in kept or kept[name][1] != sig or not os.path.exists(os.path.join(kept_dir, name)):
                draw(text, os.path.join(kept_dir, name), run)
                drawn += 1
        except (ET.ParseError, subprocess.SubprocessError, OSError) as e:
            print(f'card picture: {key} not drawn ({e})', file=sys.stderr)
            continue
        kept[name] = [raw, sig, today, today if fetch.missed > missed else '']
    out_of = {}
    for key, card in todo:
        name = os.path.splitext(os.path.basename(card))[0] + '.png'
        if name in kept and os.path.exists(os.path.join(kept_dir, name)):
            place(os.path.join(kept_dir, name), os.path.join(out, 'cards', name))
            out_of[key] = name
    old = (date.fromisoformat(today) - timedelta(days=KEEP)).isoformat()
    kept = {n: row for n, row in kept.items() if row[2] >= old}
    for n in os.listdir(kept_dir):
        if n not in kept:
            os.remove(os.path.join(kept_dir, n))
    with open(book + '.part', 'w') as f:
        json.dump(kept, f)
    os.replace(book + '.part', book)
    return out_of, drawn, waiting


def main(argv):
    ap = argparse.ArgumentParser(description="Pictures of the cards, for a shared link.")
    ap.add_argument('--out', required=True, help="connectome_card.py's --out")
    ap.add_argument('--cache', required=True, help='kept between builds: photos fetched, pictures drawn')
    ap.add_argument('--wiki', default='https://pickipedia.xyz/')
    ap.add_argument('--budget', type=float, default=30, help='seconds of drawing; the rest waits for the next build')
    args = ap.parse_args(argv)
    with open(os.path.join(args.out, 'to-picture.json')) as f:
        todo = json.load(f)
    if Image is None:
        todo = [t for t in todo if t[0].startswith('wiki:')]
        print("card picture: no Pillow, so only the wiki's show pages are drawn", file=sys.stderr)
    fetch = fetcher(args.wiki, os.path.join(args.cache, 'photos'))
    named, drawn, waiting = pictures(todo, args.out, args.cache, fetch, args.budget, time.strftime('%Y-%m-%d', time.gmtime()))
    shutil.rmtree(os.path.join(args.cache, 'drawn'), ignore_errors=True)     # where they were kept before, full size, for good
    with open(os.path.join(args.out, 'pictures.json'), 'w') as f:
        json.dump(named, f, ensure_ascii=False, indent=1, sort_keys=True)
    print(f'Card pictures: {len(named)} of {len(todo)} links have their own; {drawn} drawn, {waiting} wait for the next build')


if __name__ == '__main__':
    main(sys.argv[1:])
