"""The press kits hang together. A kit is a wiki page, User:<who>/EPKs/<which>, shown at /epks/<who>/<which>
by one page, assets/epks/kit.html, in a style from assets/epks/styles/<style>/ (Justin, #interfaces.other-web,
17 Dec 2026). Here: .htaccess sends every kit's address to kit.html; every style has its two files; nothing
a kit loads comes from another site but the video; the graphs are framed as a wiki page frames one; and each
file of shows is whole, with its posters beside it.

    python3 -m unittest tools/test_epk.py
"""

import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EPKS = ROOT / 'assets' / 'epks'
STYLES = sorted(p for p in (EPKS / 'styles').iterdir() if p.is_dir())
SHOWS = sorted(EPKS.glob('*/shows.js'))
GATEWAY = 'https://ipfs.delivery-kid.pickipedia.xyz/'


def shows_of(path):
    text = path.read_text(encoding='utf-8')
    start = text.index('window.EPK_SHOWS = ') + len('window.EPK_SHOWS = ')
    return json.loads(text[start:text.index('];', start) + 1]), text


class KitTest(unittest.TestCase):
    def test_htaccess_sends_every_kit_to_the_one_page(self):
        self.assertIn(r'RewriteRule ^epks/[^/]+/[^/]+/?$ assets/epks/kit.html [END]', (ROOT / '.htaccess').read_text())

    def test_the_page_names_its_loader_by_its_whole_path(self):
        page = (EPKS / 'kit.html').read_text(encoding='utf-8')
        self.assertIn('<script src="/assets/epks/kit.js"></script>', page)
        self.assertTrue((EPKS / 'kit.js').is_file())
        # served at /epks/..., where a bare name would be looked for
        self.assertEqual(re.findall(r'(?:src|href)="(?!/|#|https?:|mailto:)[^"]*"', page), [])

    def test_the_loader_asks_this_wiki_and_loads_a_named_style(self):
        loader = (EPKS / 'kit.js').read_text(encoding='utf-8')
        self.assertIn("fetch( '/api.php?'", loader)
        self.assertIn("'/assets/epks/styles/' + style + '/'", loader)
        self.assertIn('/^[a-z0-9-]+$/.test( settings.style', loader)    # a style's name can't climb out of styles/

    def test_every_style_has_its_files(self):
        self.assertIn(EPKS / 'styles' / '2027-tour', STYLES)
        for style in STYLES:
            self.assertTrue((style / 'epk.css').is_file(), style)
            self.assertTrue((style / 'epk.js').is_file(), style)

    def test_nothing_from_another_site_but_the_video(self):
        for style in STYLES:
            for f in ('epk.css', 'epk.js'):
                text = (style / f).read_text(encoding='utf-8')
                for url in re.findall(r"""['"(](https?://[^'")\s]+)""", text):
                    if url.startswith('http://www.w3.org/'):
                        continue
                    self.assertTrue(url.startswith(GATEWAY), url)

    def test_the_graphs_are_framed_as_a_wiki_page_frames_one(self):
        for style in STYLES:
            text = (style / 'epk.js').read_text(encoding='utf-8')
            if 'graph' in text:
                self.assertIn("'/bacon?' + graph + '&host=page'", text)    # host=: past Rabbithole's shell, to the graph's own page

    def test_the_shows_and_their_posters(self):
        self.assertTrue(SHOWS)
        for path in SHOWS:
            shows, text = shows_of(path)
            self.assertGreater(len(shows), 40)
            for show in shows:
                self.assertTrue(show['title'] and show['city'], show)
                self.assertTrue(-90 <= show['lat'] <= 90 and -180 <= show['lng'] <= 180, show['title'])
                if show.get('poster'):
                    self.assertTrue((path.parent / 'pictures' / 'posters' / show['poster']).is_file(), show['poster'])
            self.assertRegex(text, r'window\.EPK_LAND = "M[0-9. lz\-M]+";')
            self.assertNotIn('/images/', str(path))     # .gitignore keeps every images/ out


if __name__ == '__main__':
    unittest.main()
