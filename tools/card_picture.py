"""
A show's card as a picture: what a shared link to the show carries (Justin, #interfaces, 28 Nov 2026: "is it
possible to use a screen grab or SVG of the show itself as the image"; 29 Nov: "still doesn't show a pic of the
show graph").

    python3 card_picture.py --out DIR --cache DIR [--wiki https://pickipedia.xyz/]

DIR is connectome_card.py's --out: for every card in its cards.json's show_cards, this writes
cards/<the same md5>.png beside the card's .html, 1200 by 630 (the size Telegram, Signal, Mastodon and X want a
link's picture), and pictures.json, {page title: file}. card_titles.mjs reads that and names the picture in the
map that rabbithole's public/bacon.html writes a link's head from.

The picture is the card's own SVG, so it says what the page says. A link's picture has to be raster, and the
card is drawn for a browser, so before it is drawn here:
  - the notes a pointer opens (.cc-tip, .cc-hi) and the wide invisible lines a finger lands on (.cc-hit) go;
  - a photo's round crop, CSS's circle() in clip-path, which librsvg doesn't draw, becomes a <clipPath>;
  - a photo, which the card names by the wiki's address, comes in as data, fetched once and kept in --cache;
  - the one look the card takes from the wiki's stylesheet, the paper-coloured edge round a label
    (ext.pickipediaContent.connectome.css, .cc-lab), comes in as a <style>;
  - Georgia, which the build hasn't got, is stood in for by Liberation Serif, not DejaVu Serif (FONTS).
rsvg-convert draws it (librsvg2-bin, in the Jenkins image). A picture drawn from the same SVG as last time is
copied from --cache, not drawn again: the build runs every few minutes and the shows seldom change.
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
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

SVG = 'http://www.w3.org/2000/svg'
ET.register_namespace('', SVG)

W, H, PAD = 1200, 630, 24
PAPER = '#fcfcfb'
# .cc-lab, as ext.pickipediaContent.connectome.css draws it.
STYLE = '.cc-lab { paint-order: stroke; stroke: #fcfcfb; stroke-width: 4px; stroke-linejoin: round; }'
GONE = ('cc-tip', 'cc-hi', 'cc-hit')
# The card's type is Georgia, which the build has no copy of, and its labels are placed for Georgia's widths:
# fontconfig's serif is DejaVu Serif, wider still, and a long name ran into the next one. Liberation Serif
# (fonts-liberation, in the Jenkins image) is a little narrower than Georgia, as the browsers' own stand-ins are.
FONTS = "Georgia, 'Liberation Serif', serif"
CIRCLE = re.compile(r'^\s*circle\(\s*([\d.]+)px\s+at\s+([\d.]+)px\s+([\d.]+)px\s*\)\s*$')
HREF = '{http://www.w3.org/1999/xlink}href'


def svg_of(card_html):
    """The <svg> of a card's html, as text: the card is a div with a head, the drawing and a foot."""
    start, end = card_html.find('<svg'), card_html.rfind('</svg>')
    if start < 0 or end < 0:
        return None
    return card_html[start:end + len('</svg>')]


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


def fetcher(wiki, cache_dir, opener=urllib.request.urlopen):
    """fetch(href) for picture_svg: the wiki's address of a photo, fetched once and kept in cache_dir by it."""
    os.makedirs(cache_dir, exist_ok=True)

    def fetch(href):
        url = urllib.parse.urljoin(wiki, href)
        if urllib.parse.urlsplit(url).netloc != urllib.parse.urlsplit(wiki).netloc:
            return None                                  # only the wiki's own files
        key = hashlib.sha1(url.encode()).hexdigest()
        body, kind = os.path.join(cache_dir, key), os.path.join(cache_dir, key + '.mime')
        if os.path.exists(body) and os.path.exists(kind):
            with open(body, 'rb') as f, open(kind) as m:
                return f.read(), m.read().strip()
        try:
            with opener(urllib.request.Request(url, headers={'User-Agent': 'pickipedia-card-picture'}), timeout=20) as r:
                data, mime = r.read(), r.headers.get_content_type()
        except Exception as e:  # noqa: BLE001 -- a photo missing leaves the picture without it, and says so
            print(f'card picture: {url} not fetched ({e})', file=sys.stderr)
            return None
        if not mime.startswith('image/'):
            return None
        with open(body, 'wb') as f:
            f.write(data)
        with open(kind, 'w') as m:
            m.write(mime)
        return data, mime
    return fetch


def draw(svg_text, png_path, cache_dir, run=subprocess.run):
    """svg_text drawn to png_path by rsvg-convert, or copied from cache_dir if this very SVG was drawn before."""
    os.makedirs(cache_dir, exist_ok=True)
    kept = os.path.join(cache_dir, hashlib.sha256(svg_text.encode()).hexdigest() + '.png')
    if not os.path.exists(kept):
        part = kept + '.part'
        run(['rsvg-convert', '--width', str(W), '--height', str(H), '--format', 'png', '--output', part],
            input=svg_text.encode(), check=True, timeout=60)
        os.replace(part, kept)
    shutil.copyfile(kept, png_path)


def main(argv):
    ap = argparse.ArgumentParser(description='Pictures of the show cards, for a shared link.')
    ap.add_argument('--out', required=True, help="connectome_card.py's --out")
    ap.add_argument('--cache', required=True, help='kept between builds: photos fetched, pictures drawn')
    ap.add_argument('--wiki', default='https://pickipedia.xyz/')
    args = ap.parse_args(argv)
    with open(os.path.join(args.out, 'cards.json')) as f:
        shows = json.load(f).get('show_cards', {})
    fetch = fetcher(args.wiki, os.path.join(args.cache, 'photos'))
    pictures = {}
    for title, card in sorted(shows.items()):
        with open(os.path.join(args.out, 'cards', card)) as f:
            svg = svg_of(f.read())
        if not svg:
            continue
        png = card[:-len('.html')] + '.png' if card.endswith('.html') else card + '.png'
        try:
            draw(picture_svg(svg, fetch), os.path.join(args.out, 'cards', png), os.path.join(args.cache, 'drawn'))
        except (ET.ParseError, subprocess.SubprocessError, OSError) as e:
            print(f'card picture: {title} not drawn ({e})', file=sys.stderr)
            continue
        pictures[title] = png
    with open(os.path.join(args.out, 'pictures.json'), 'w') as f:
        json.dump(pictures, f, indent=1, sort_keys=True)
    print(f'Card pictures: {len(pictures)} of {len(shows)} shows')


if __name__ == '__main__':
    main(sys.argv[1:])
