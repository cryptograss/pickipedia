"""Tests for card_picture.py: a card as the picture a shared link carries."""
import hashlib
import os
import shutil
import struct
import sys
import zlib
import xml.etree.ElementTree as ET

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


def ink(cmd, input, check, timeout):
    """rsvg-convert's part, in a PNG written by hand: the branches agent may have no Pillow, as the build may not."""
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))
    with open(cmd[cmd.index('--output') + 1], 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 2, 1, 8, 2, 0, 0, 0))
                + chunk(b'IDAT', zlib.compress(b'\0' + b'\xfc' * 6)) + chunk(b'IEND', b''))


class Made:
    """A build's --out with a card for each key, and the cache that outlives it."""
    def __init__(self, tmp, words):
        self.out, self.cache = str(tmp / 'out'), str(tmp / 'cache')
        shutil.rmtree(self.out, ignore_errors=True)
        os.makedirs(os.path.join(self.out, 'cards'))
        self.todo, self.drawn = [], []
        for key, word in words.items():
            card = 'cards/' + hashlib.md5(key.encode()).hexdigest() + '.html'
            with open(os.path.join(self.out, card), 'w') as f:
                f.write(CARD.replace('Kyle Tuttle</text>', word + '</text>'))
            self.todo.append([key, card])

    def draw(self, budget=100, today='2026-12-24', fetch=None, clock=None):
        def run(cmd, input, check, timeout):
            self.drawn.append(input.decode())
            ink(cmd, input, check, timeout)
        got = fetch or type('F', (), {'missed': 0, '__call__': lambda s, href: None})()
        return cp.pictures(self.todo, self.out, self.cache, got, budget, today, run=run,
                           **({'clock': clock} if clock else {}))


def test_a_card_is_drawn_once_and_again_only_when_it_changes(tmp_path):
    first = Made(tmp_path, {'p:A': 'one', 'p:B': 'two'})
    named, drawn, waiting = first.draw()
    assert (sorted(named), drawn, waiting) == (['p:A', 'p:B'], 2, 0)
    assert os.path.exists(os.path.join(first.out, 'cards', named['p:A']))
    again = Made(tmp_path, {'p:A': 'one', 'p:B': 'two, now'})
    assert again.draw()[1:] == (1, 0)
    assert 'two, now' in again.drawn[0]


def test_what_only_a_pointer_sees_changing_draws_nothing_again(tmp_path):
    Made(tmp_path, {'p:A': 'one'}).draw()
    b = Made(tmp_path, {'p:A': 'one'})
    path = os.path.join(b.out, b.todo[0][1])
    with open(path) as f:
        html = f.read()
    with open(path, 'w') as f:
        f.write(html.replace('led by Kyle Tuttle', 'led by nobody'))
    assert b.draw()[1:] == (0, 0)


def test_out_of_time_the_new_ones_go_first_and_a_changed_one_keeps_the_picture_it_had(tmp_path):
    Made(tmp_path, {'p:A': 'one'}).draw()
    b = Made(tmp_path, {'p:A': 'one, now', 'p:B': 'two', 'p:C': 'three'})
    ticks = iter([0, 0, 5, 20, 20, 20])                              # B, then no time for C or A
    named, drawn, waiting = b.draw(budget=10, clock=lambda: next(ticks))
    assert (drawn, waiting) == (2, 1)
    assert sorted(named) == ['p:A', 'p:B', 'p:C']
    assert 'one, now' not in ''.join(b.drawn)
    c = Made(tmp_path, {'p:A': 'one, now', 'p:B': 'two', 'p:C': 'three'})
    assert c.draw()[1:] == (1, 0)                                     # the next build has it


def test_a_picture_short_of_a_photo_is_tried_again_another_day(tmp_path):
    fetch_ = cp.fetcher('https://pickipedia.xyz/', str(tmp_path / 'photos'), opener=lambda r, timeout: (_ for _ in ()).throw(OSError('offline')))
    assert Made(tmp_path, {'p:A': 'one'}).draw(fetch=fetch_)[1] == 1
    asked = []

    def opener(request, timeout):
        asked.append(request.full_url)
        raise OSError('offline')
    for day, times in (('2026-12-24', 0), ('2026-12-25', 1)):
        Made(tmp_path, {'p:A': 'one'}).draw(today=day, fetch=cp.fetcher('https://pickipedia.xyz/', str(tmp_path / 'photos'), opener=opener))
        assert len(asked) == times


def test_a_picture_nothing_asks_for_goes_but_not_at_once(tmp_path):
    Made(tmp_path, {'p:A': 'one', 'p:B': 'two'}).draw(today='2026-12-01')
    kept = tmp_path / 'cache' / 'kept'
    Made(tmp_path, {'p:A': 'one'}).draw(today='2026-12-10')
    assert len(os.listdir(kept)) == 2
    Made(tmp_path, {'p:A': 'one'}).draw(today='2026-12-24')
    assert len(os.listdir(kept)) == 1


def test_a_kept_picture_keeps_its_time_so_an_rsync_sends_it_once(tmp_path):
    a = Made(tmp_path, {'p:A': 'one'})
    name = a.draw()[0]['p:A']
    os.utime(tmp_path / 'cache' / 'kept' / name, (1000, 1000))
    b = Made(tmp_path, {'p:A': 'one'})
    b.draw()
    assert os.path.getmtime(os.path.join(b.out, 'cards', name)) == 1000


def test_a_thin_line_keeps_its_colour_in_the_small_file(tmp_path):
    # Gold means a Permanent track and nothing else: it can't come out tan because there is little of it.
    image = __import__('pytest').importorskip('PIL.Image')

    def busy(cmd, input, check, timeout):
        im = image.new('RGB', (1200, 630), '#fcfcfb')
        im.paste(image.effect_noise((200, 200), 90).convert('RGB'), (500, 200))          # a photo's worth of other colours
        im.paste('#eda100', (100, 100, 400, 103))
        im.save(cmd[cmd.index('--output') + 1], format='PNG')
    cp.draw('<svg/>', str(tmp_path / 'a.png'), run=busy)
    with image.open(tmp_path / 'a.png') as im:
        assert im.mode == 'P'
        r, g, b = im.convert('RGB').getpixel((200, 101))
    assert abs(r - 0xed) + abs(g - 0xa1) + abs(b) < 40


def test_a_song_cut_more_than_once_is_pictured_by_its_first_drawing():
    two = CARD + CARD.replace('Kyle Tuttle', 'Somebody Else')
    assert cp.svg_of(two) == cp.svg_of(CARD)
    inside = '<div><svg a="1"><svg/><svg b="2"></svg></svg></div>'.replace('<svg/>', '<svg></svg>')
    assert cp.svg_of(inside) == inside[5:-6]


def test_only_the_wikis_files_and_archive_orgs_covers_are_fetched(tmp_path):
    asked = []

    def opener(request, timeout):
        asked.append(request.full_url)
        raise OSError('offline')

    fetch_ = cp.fetcher('https://pickipedia.xyz/', str(tmp_path), opener=opener)
    assert fetch_('https://elsewhere.example/x.jpg') is None
    assert fetch_('http://iiif.archive.org/x.jpg') is None
    assert fetch_('/images/a.jpg') is None                            # tried, and it said why
    assert fetch_('/images/a.jpg') is None                            # and isn't tried twice in a build
    fetch_('https://iiif.archive.org/image/iiif/3/x.jpg')
    assert asked == ['https://pickipedia.xyz/images/a.jpg', 'https://iiif.archive.org/image/iiif/3/x.jpg']
    assert fetch_.missed == 3
    for n in 'bcdef':                                                 # a site that doesn't answer is left be after three
        fetch_(f'/images/{n}.jpg')
    assert [u for u in asked if 'pickipedia' in u] == [f'https://pickipedia.xyz/images/{n}.jpg' for n in 'abc']
