"""
A card's own graph as a picture: what a shared bacon link carries (Justin, #interfaces, 28 Nov 2026: "is it possible
to use a screen grab or SVG of the show itself as the image"; #connectome, 24 Dec 2026, 18:00Z: "every card getting
its own picture is a good idea").

    python3 card_picture.py --assets DIR --key KEY --out FILE.png [--photos DIR] [--wiki https://pickipedia.xyz/]

One picture, drawn when somebody shares that link (19:19Z: "we're set to grow at least two more orders of magnitude"),
and not one for every link there could be. assets/connectome/picture.php runs this in the wiki's container and keeps
what it draws. KEY is what the link names: p:<a picker>, s:<a song>, page:<a page>, or a show's or a record's key in
graph.json. DIR is assets/connectome as deployed: cards.sqlite, from which a picker's, a show's and a record's card is
drawn here (card_store.py), and cards/<md5>.html, where a song's and a page's were drawn by the build for their pages.
Or it is dig:<a shared rabbithole's room>, with whatever tells one state of it from the next after another colon: drawn as
that rabbithole stands, which Rabbithole's relay says (dig_picture.py; Justin, #connectome, 31 Dec 2026, 20:53Z).

Exit: 0, drawn; 4, drawn without a photo that didn't come in time (worth asking for again soon); 3, no card of that
name; anything else, it failed. The picture is 1200 by 630, the size Telegram, Signal, Mastodon and X want.

It is the card's own SVG, so it says what the card says. A link's picture has to be raster, and the card is drawn for
a browser, so before it is drawn here:
  - the notes a pointer opens (.cc-tip, .cc-hi), the wide invisible lines a finger lands on (.cc-hit) and the
    ▶ of a song (.cc-play) go: nothing on a picture can be pressed;
  - a photo's round crop, CSS's circle() in clip-path, which librsvg doesn't draw, becomes a <clipPath>;
  - a photo, which the card names by its address, comes in as data, and is kept in --photos;
  - the one look the card takes from the wiki's stylesheet, the paper-coloured edge round a label
    (ext.pickipediaContent.connectome.css, .cc-lab), comes in as a <style>;
  - Georgia, which the container hasn't got, is stood in for by Liberation Serif, not DejaVu Serif (FONTS).
rsvg-convert draws it (librsvg2-bin and fonts-liberation, in the wiki's image: maybelle-config, docker-wiki).
"""

import argparse
import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, wait

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))     # python3 -I leaves it out

SVG = 'http://www.w3.org/2000/svg'
ET.register_namespace('', SVG)

W, H, PAD = 1200, 630, 24
PATIENCE = 5                                             # seconds for a card's photos, all of them at once: a link's reader won't wait long
PAPER = '#fcfcfb'
# .cc-lab, as ext.pickipediaContent.connectome.css draws it.
STYLE = '.cc-lab { paint-order: stroke; stroke: #fcfcfb; stroke-width: 4px; stroke-linejoin: round; }'
GONE = ('cc-tip', 'cc-hi', 'cc-hit', 'cc-play')
# The card's type is Georgia, which the container has no copy of, and its labels are placed for Georgia's widths:
# fontconfig's serif is DejaVu Serif, wider still, and a long name ran into the next one. Liberation Serif
# (fonts-liberation, in the wiki's image) is a little narrower than Georgia, as the browsers' own stand-ins are.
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
    """fetch(href) -> (bytes, mime) for a photo by its address, fetched once and kept in cache_dir by it; None where
    it can't be had."""
    os.makedirs(cache_dir, exist_ok=True)

    def fetch(href):
        url = urllib.parse.urljoin(wiki, href)
        parts = urllib.parse.urlsplit(url)
        if parts.netloc != urllib.parse.urlsplit(wiki).netloc and not (parts.scheme == 'https' and parts.netloc in HOSTS):
            return None
        body = os.path.join(cache_dir, hashlib.sha1(url.encode()).hexdigest())
        try:
            with open(body, 'rb') as f:                  # its type on the first line, then the photo
                mime, _, data = f.read().partition(b'\n')
                return data, mime.decode()
        except OSError:
            pass
        try:
            with opener(urllib.request.Request(url, headers={'User-Agent': 'pickipedia-card-picture'}), timeout=15) as r:
                data, mime = r.read(MOST + 1), r.headers.get_content_type()
        except Exception as e:  # noqa: BLE001 -- a photo missing leaves the picture without it, and says so
            print(f'card picture: {url} not fetched ({e})', file=sys.stderr)
            return None
        if not data or len(data) > MOST or not mime.startswith('image/'):
            return None
        part = f'{body}.{os.getpid()}.part'
        with open(part, 'wb') as f:
            f.write(mime.encode() + b'\n' + data)
        os.replace(part, body)
        return data, mime
    return fetch


def photos(svg, fetch, patience=PATIENCE):
    """Every photo the card names, asked for at once: {href: (bytes, mime)}, and whether one didn't come in time.
    One that can't be had at all is only left out: asking again soon wouldn't bring it."""
    hrefs = {el.get('href') or el.get(HREF) for el in ET.fromstring(svg).iter(f'{{{SVG}}}image')} - {None}
    if not hrefs:
        return {}, False
    pool = ThreadPoolExecutor(8)
    asked = {pool.submit(fetch, h): h for h in hrefs}
    done, late = wait(asked, timeout=patience)
    pool.shutdown(wait=False, cancel_futures=True)
    return {asked[f]: f.result() for f in done if f.result()}, bool(late)


def draw(svg_text, png_path, run=subprocess.run):
    """svg_text drawn to png_path by rsvg-convert."""
    run(['rsvg-convert', '--width', str(W), '--height', str(H), '--format', 'png', '--output', png_path],
        input=svg_text.encode(), check=True, timeout=15)


def card_of(assets, key):
    """The card a link's key names, as html, or None: a song's or a page's is on a page of the wiki, and the build
    wrote it for that; a picker's, a show's and a record's is drawn now."""
    import card_store
    import connectome_card
    if key.startswith(('s:', 'page:')):
        kind, name = key.split(':', 1)
        try:
            with open(os.path.join(assets, 'cards', connectome_card.card_file('Song:' + name if kind == 's' else name))) as f:
                return f.read()
        except FileNotFoundError:
            return None
    return card_store.Cards(os.path.join(assets, 'cards.sqlite')).html(key)


DIG = re.compile(r'^dig:([a-z0-9]{6,40})(?::[a-z0-9]{1,40})?$')


def dig_svg(assets, key, wiki, opener=urllib.request.urlopen):
    """A dig's drawing, or None where the relay knows no such room, or nothing is on in it."""
    import dig_picture
    room = DIG.match(key)
    if not room:
        return None
    asked = urllib.request.Request(urllib.parse.urljoin(wiki, f'/together/{room.group(1)}/card'), headers={'User-Agent': 'pickipedia-card-picture'})
    with opener(asked, timeout=PATIENCE) as r:
        dig = json.loads(r.read(200_000))
    if not dig.get('songs'):
        return None
    with open(os.path.join(assets, 'graph.json')) as f:
        return dig_picture.svg(json.load(f), dig)


def imports():
    """This file and every one beside it that drawing imports: what has to be copied for it to run elsewhere."""
    import card_store  # noqa: F401
    import connectome_card  # noqa: F401
    import dig_picture  # noqa: F401
    here = os.path.dirname(os.path.abspath(__file__))
    files = {os.path.abspath(m.__file__) for m in list(sys.modules.values()) if getattr(m, '__file__', None)}
    return sorted(os.path.basename(f) for f in files if os.path.dirname(f) == here)


def main(argv):
    if argv == ['--imports']:
        print('\n'.join(imports()))
        return 0
    ap = argparse.ArgumentParser(description="The picture of one card, for a shared link.")
    ap.add_argument('--assets', required=True, help='assets/connectome, as deployed')
    ap.add_argument('--key', required=True, help='p:<picker>, s:<song>, page:<page>, dig:<room>, or a key in graph.json')
    ap.add_argument('--out', required=True, help='the .png to write')
    ap.add_argument('--photos', required=True, help='where fetched photos are kept')
    ap.add_argument('--wiki', default='https://pickipedia.xyz/')
    args = ap.parse_args(argv)
    if args.key.startswith('dig:'):
        svg = dig_svg(args.assets, args.key, args.wiki)
    else:
        html = card_of(args.assets, args.key)
        svg = svg_of(html) if html else None
    if not svg:
        return 3
    got, late = photos(svg, fetcher(args.wiki, args.photos))
    draw(picture_svg(svg, got.get), args.out)
    return 4 if late else 0


if __name__ == '__main__':
    code = main(sys.argv[1:])
    sys.stdout.flush()
    sys.stderr.flush()
    os._exit(code)                                       # not waiting on a photo that is still coming
