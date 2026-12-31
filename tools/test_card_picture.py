"""Tests for card_picture.py: a card as the picture a shared link carries."""
import hashlib
import http.client
import io
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.parse
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

import pytest

sys.path.insert(0, os.path.dirname(__file__))
import card_picture as cp  # noqa: E402

SVG = '{http://www.w3.org/2000/svg}'
CARD = (
    '<div class="connectome-card"><div class="cc-head">Connectome</div>'
    '<svg xmlns="http://www.w3.org/2000/svg" class="cc cc-show" viewBox="-94 19 587 381" width="100%" '
    'font-family="Georgia, serif" font-size="22" role="img" aria-label="Who was on stage">'
    '<rect x="-94" y="19" width="587" height="381" fill="#fcfcfb"/>'
    '<line class="cc-hit" x1="0" y1="0" x2="9" y2="9"/>'
    '<image href="/index.php?title=Special:Redirect/file/Dees.jpg&amp;width=304" x="282.0" y="182.0" '
    'width="76.0" height="76.0" clip-path="circle(38.0px at 38.0px 38.0px)"/>'
    '<image href="https://elsewhere.example/face.jpg" x="0" y="0" width="10" height="10"/>'
    '<text class="cc-lab" x="1" y="2">Kyle Tuttle</text>'
    '<g class="cc-h"><a href="/bacon?p=Kyle+Tuttle"><circle cx="1" cy="1" r="3"/></a>'
    '<g class="cc-tip"><text>led by Kyle Tuttle</text></g></g>'
    '</svg><div class="cc-foot">4 on its stage</div></div>'
)


def fetch(href):
    return (b'\xff\xd8jpeg', 'image/jpeg') if href.startswith('/index.php') else None


def picture():
    return ET.fromstring(cp.picture_svg(cp.svg_of(CARD), fetch))


def test_the_picture_is_1200_by_630_with_the_card_inside_it():
    root = picture()
    assert (root.get('width'), root.get('height')) == ('1200', '630')
    card = root.find(f'{SVG}svg')
    assert card.get('viewBox') == '-94 19 587 381'                 # its own drawing, kept
    assert (card.get('width'), card.get('height')) == ('1152', '582')


def test_what_only_a_pointer_sees_is_gone():
    text = cp.picture_svg(cp.svg_of(CARD), fetch)
    assert 'cc-tip' not in text and 'led by Kyle Tuttle' not in text
    assert 'cc-hit' not in text
    assert 'Kyle Tuttle</text>' in text                               # the label stays


def test_a_photo_comes_in_as_data_with_its_round_crop_as_a_clip_path():
    root = picture()
    images = list(root.iter(f'{SVG}image'))
    assert len(images) == 1                                           # the other site's face is left out
    assert images[0].get('href').startswith('data:image/jpeg;base64,')
    assert images[0].get('clip-path') == 'url(#pic-crop-1)'
    circle = root.find(f'.//{SVG}clipPath[@id="pic-crop-1"]/{SVG}circle')
    assert (circle.get('cx'), circle.get('cy'), circle.get('r')) == ('320.0', '220.0', '38.0')


def test_its_type_is_stood_in_for_by_liberation_serif_and_its_labels_keep_their_edge():
    root = picture()
    assert root.find(f'{SVG}svg').get('font-family') == cp.FONTS
    assert '.cc-lab' in root.find(f'.//{SVG}style').text


def test_a_song_cut_more_than_once_is_pictured_by_its_first_drawing():
    two = CARD + CARD.replace('Kyle Tuttle', 'Somebody Else')
    assert cp.svg_of(two) == cp.svg_of(CARD)
    inside = '<div><svg a="1"><svg/><svg b="2"></svg></svg></div>'.replace('<svg/>', '<svg></svg>')
    assert cp.svg_of(inside) == inside[5:-6]


def test_only_the_wikis_files_and_archive_orgs_covers_are_fetched_and_each_once(tmp_path):
    asked = []

    class Photo:
        headers = type('H', (), {'get_content_type': staticmethod(lambda: 'image/jpeg')})
        __enter__ = lambda self: self
        __exit__ = lambda self, *a: None
        read = lambda self, n: b'\xff\xd8\njpeg'

    def opener(request, timeout):
        asked.append(request.full_url)
        if 'gone' in request.full_url:
            raise OSError('offline')
        return Photo()

    fetch_ = cp.fetcher('https://pickipedia.xyz/', str(tmp_path), opener=opener)
    assert fetch_('https://elsewhere.example/x.jpg') is None
    assert fetch_('http://iiif.archive.org/x.jpg') is None
    assert fetch_('/images/gone.jpg') is None
    for _ in (1, 2):
        assert fetch_('/images/a.jpg') == (b'\xff\xd8\njpeg', 'image/jpeg')     # the second time from what was kept, whole
    fetch_('https://iiif.archive.org/image/iiif/3/x.jpg')
    assert asked == ['https://pickipedia.xyz/images/gone.jpg', 'https://pickipedia.xyz/images/a.jpg', 'https://iiif.archive.org/image/iiif/3/x.jpg']


def test_a_photo_that_is_slow_is_not_waited_for_and_one_that_is_not_there_is_not_late():
    held = threading.Event()

    def slow(href):
        held.wait(10)
    svg = cp.svg_of(CARD)
    assert cp.photos(svg, slow, patience=0.05) == ({}, True)
    held.set()
    assert cp.photos(svg, lambda href: None) == ({}, False)
    got, late = cp.photos(svg, fetch)
    assert list(got) == ['/index.php?title=Special:Redirect/file/Dees.jpg&width=304'] and not late


# assets/connectome/picture.php, as a link's reader meets it: PHP's own server, on a tree as deployed.

PNG = b'\x89PNG\r\n\x1a\n'


@pytest.fixture
def site(tmp_path):
    """The address of picture.php, and the folder its drawing writes a line in each time it is run. rsvg-convert is a
    stand-in: the branches agent may have none."""
    if not shutil.which('php'):
        pytest.skip('no php')
    tools = os.path.dirname(os.path.abspath(cp.__file__))
    here = tmp_path / 'www' / 'assets' / 'connectome'
    (here / 'cards').mkdir(parents=True)
    (tmp_path / 'www' / 'tools').symlink_to(tools)
    shutil.copy(os.path.join(tools, '..', 'assets', 'connectome', 'picture.php'), here)
    name = hashlib.md5(b'Song:Victory').hexdigest() + '.html'
    (here / 'cards' / name).write_text(CARD.replace('<image href="/index.php', '<image href="https://elsewhere.example/index.php'))
    (tmp_path / 'bin').mkdir()
    rsvg = tmp_path / 'bin' / 'rsvg-convert'
    rsvg.write_text(f"""#!/bin/sh
echo drawn >> '{tmp_path}/runs'
[ -e '{tmp_path}/broken' ] && exit 1
while [ $# -gt 1 ]; do [ "$1" = --output ] && printf '\\211PNG\\r\\n\\032\\n' > "$2"; shift; done
""")
    rsvg.chmod(0o755)
    (tmp_path / 'tmp').mkdir()
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        port = s.getsockname()[1]
    env = dict(os.environ, PATH=f"{tmp_path / 'bin'}:{os.environ['PATH']}", TMPDIR=str(tmp_path / 'tmp'), PHP_CLI_SERVER_WORKERS='4')
    php = subprocess.Popen(['php', '-S', f'127.0.0.1:{port}', '-t', str(tmp_path / 'www')], env=env,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    for _ in range(100):
        try:
            socket.create_connection(('127.0.0.1', port), 1).close()
            break
        except OSError:
            time.sleep(0.05)

    def ask(of):
        c = http.client.HTTPConnection('127.0.0.1', port, timeout=30)
        c.request('GET', '/assets/connectome/picture.php?' + urllib.parse.urlencode({'of': of}))
        r = c.getresponse()
        return r.status, r.getheader('Location') or r.getheader('Content-Type'), r.read()
    yield ask, tmp_path
    os.killpg(php.pid, signal.SIGTERM)
    php.wait()


def runs(tmp):
    return len((tmp / 'runs').read_text().split()) if (tmp / 'runs').exists() else 0


def test_a_shared_links_picture_is_drawn_once_and_kept(site):
    ask, tmp = site
    with ThreadPoolExecutor(6) as pool:                               # six readers at once, as a link in a busy chat gets
        got = list(pool.map(ask, ['s:Victory'] * 6))
    assert {g[:2] for g in got} == {(200, 'image/png')} and all(g[2] == PNG for g in got)
    assert runs(tmp) <= 2                                             # two may start before either is done; no more
    before = runs(tmp)
    assert ask('s:Victory')[0] == 200 and runs(tmp) == before


def test_a_name_nobody_has_and_a_drawing_that_fails_get_the_oracles_picture(site):
    ask, tmp = site
    oracle = (302, '/rabbithole/cards/oracle.png')
    for of in ('s:Nothing', 's:../../../secret', '--help', "s:'; touch pwned; '", '', 'x' * 400, 's:\x00', 's:\n'):
        assert ask(of)[:2] == oracle, of
    assert runs(tmp) == 0
    (tmp / 'broken').touch()
    assert ask('s:Victory')[:2] == oracle


def test_a_picture_a_day_old_is_drawn_again_and_stands_where_that_fails(site):
    ask, tmp = site
    assert ask('s:Victory')[0] == 200 and runs(tmp) == 1
    kept, = (tmp / 'tmp' / 'bacon-pictures' / 'drawn').glob('*.png')
    os.utime(kept, (time.time() - 90000,) * 2)
    (tmp / 'broken').touch()
    assert ask('s:Victory') == (200, 'image/png', PNG) and runs(tmp) == 2
    (tmp / 'broken').unlink()
    assert ask('s:Victory')[0] == 200 and runs(tmp) == 3
    assert ask('s:Victory')[0] == 200 and runs(tmp) == 3


# Justin, #connectome, 31 Dec 2026, 20:53Z: "the social card for a Dig Together link needs to be much better"
def test_a_dig_is_drawn_as_the_relay_has_it_and_one_nobody_is_in_is_not(tmp_path):
    song = lambda cid, name, via=None: {'cid': cid, 'song': name, 'via': via}
    graph = {'people': [], 'songcast': {}}
    (tmp_path / 'graph.json').write_text(json.dumps(graph))
    asked, said = [], {'songs': [song('a', 'August'), song('b', '27 Lazy <River> Road *', 'Nobody & Co'), song('c', 'Next')], 'at': 1, 'in': 9, 'playing': True, 'by': 'JMyles'}

    def relay(request, timeout):
        asked.append(request.full_url)
        return io.BytesIO(json.dumps(said).encode())
    svg = cp.dig_svg(str(tmp_path), 'dig:abcdef0123:9f', 'https://pickipedia.xyz/', relay)
    assert asked == ['https://pickipedia.xyz/together/abcdef0123/card']
    words = ' '.join(''.join(t.itertext()) for t in ET.fromstring(svg).iter() if t.tag.endswith('text'))
    for w in ('Dig with JMyles', '9 songs into the rabbithole', 'Lazy <River> Road', 'on now', 'Next', 'up next'):
        assert w in words, (w, words)
    said['songs'] = []
    assert cp.dig_svg(str(tmp_path), 'dig:abcdef0123', 'https://pickipedia.xyz/', relay) is None
    asked.clear()
    for key in ('dig:../here', 'dig:NOWAY1', 'dig:abc', 'dig:abcdef0123/x', 'dig:abcdef0123:9f:x'):
        assert cp.dig_svg(str(tmp_path), key, 'https://pickipedia.xyz/', relay) is None, key
    assert asked == []


def test_a_dig_nobody_is_in_has_a_picture_of_its_own(site):
    ask, tmp = site
    assert ask('dig:nobodyhere')[:2] == (302, '/rabbithole/cards/dig.png')


def test_what_it_copies_to_run_elsewhere_is_all_it_needs():
    names = subprocess.run([sys.executable, '-I', '-B', cp.__file__, '--imports'], capture_output=True, text=True, check=True).stdout.split()
    assert {'card_picture.py', 'card_store.py', 'dig_picture.py', 'connectome_card.py', 'connectome_graph.py'} <= set(names)
    assert not [n for n in names if n.startswith('test_')]
