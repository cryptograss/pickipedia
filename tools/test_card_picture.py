"""Tests for card_picture.py: a show's card as the picture a shared link carries."""
import os
import sys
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


def test_a_drawing_already_made_is_copied_not_drawn_again(tmp_path):
    calls = []

    def run(cmd, input, check, timeout):
        calls.append(cmd)
        with open(cmd[cmd.index('--output') + 1], 'wb') as f:
            f.write(b'\x89PNG drawn')

    for n in (1, 2):
        cp.draw('<svg/>', str(tmp_path / f'{n}.png'), str(tmp_path / 'drawn'), run=run)
    assert len(calls) == 1
    assert (tmp_path / '2.png').read_bytes() == b'\x89PNG drawn'


def test_only_the_wikis_own_files_are_fetched(tmp_path):
    asked = []

    def opener(request, timeout):
        asked.append(request.full_url)
        raise OSError('offline')

    fetch_ = cp.fetcher('https://pickipedia.xyz/', str(tmp_path), opener=opener)
    assert fetch_('https://elsewhere.example/x.jpg') is None
    assert fetch_('/images/a.jpg') is None                            # tried, and it said why
    assert asked == ['https://pickipedia.xyz/images/a.jpg']
