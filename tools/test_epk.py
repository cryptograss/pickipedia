"""The press kits under assets/epks/ hang together: every file a kit's page names is there, every poster a
show names is there, its bacon graphs are framed the way a wiki page frames one, nothing is fetched from
another site but the video, and .htaccess serves the kit at /epks/<whose>/<which>.

    python3 -m unittest tools/test_epk.py
"""

import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KITS = sorted(p.parent for p in (ROOT / 'assets' / 'epks').glob('*/*/index.html'))
GATEWAY = 'https://ipfs.delivery-kid.pickipedia.xyz/'


def shows_of(kit):
    text = (kit / 'shows.js').read_text(encoding='utf-8')
    start = text.index('window.EPK_SHOWS = ') + len('window.EPK_SHOWS = ')
    return json.loads(text[start:text.index('];', start) + 1]), text


class KitTest(unittest.TestCase):
    def test_there_is_a_kit(self):
        self.assertIn(ROOT / 'assets/epks/justin-holmes/2027-tour-epk', KITS)

    def test_htaccess_serves_it_at_its_address(self):
        rule = r'RewriteRule ^epks/([a-z0-9-]+)/([a-z0-9-]+)/?$ assets/epks/$1/$2/index.html [END]'
        self.assertIn(rule, (ROOT / '.htaccess').read_text())
        for kit in KITS:
            self.assertRegex(f'{kit.parent.name}/{kit.name}', r'^[a-z0-9-]+/[a-z0-9-]+$')

    def test_every_file_the_page_names_is_there(self):
        for kit in KITS:
            page = (kit / 'index.html').read_text(encoding='utf-8')
            own = f'/assets/epks/{kit.parent.name}/{kit.name}/'
            named = set(re.findall(r'(?:src|href)="(' + re.escape(own) + r'[^"]+)"', page))
            self.assertGreater(len(named), 3)
            for path in named:
                self.assertTrue((ROOT / path.lstrip('/')).is_file(), path)
                self.assertNotIn('/images/', path)     # .gitignore keeps every images/ out: the file would never be deployed
            # by its whole path: the page is served at /epks/..., where a bare name would be looked for
            self.assertEqual(re.findall(r'(?:src|href)="(?!/|#|https?:|mailto:)[^"]*"', page), [])

    def test_nothing_from_another_site_but_the_video(self):
        for kit in KITS:
            page = (kit / 'index.html').read_text(encoding='utf-8')
            for url in re.findall(r'(?:src|poster|data-hls)="(https?://[^"]+)"', page):
                self.assertTrue(url.startswith(GATEWAY), url)
            self.assertNotIn('<link rel="stylesheet" href="http', page)

    def test_the_graphs_are_framed_as_a_wiki_page_frames_one(self):
        for kit in KITS:
            page = (kit / 'index.html').read_text(encoding='utf-8')
            graphs = re.findall(r'data-graph="([^"]+)"', page)
            self.assertTrue(graphs)
            for at in graphs:
                self.assertRegex(at, r'^/bacon\?[^"]*host=page$')    # host=: past Rabbithole's shell, to the graph's own page

    def test_the_shows_and_their_posters(self):
        for kit in KITS:
            shows, text = shows_of(kit)
            self.assertGreater(len(shows), 40)
            for show in shows:
                self.assertTrue(show['title'] and show['city'], show)
                self.assertTrue(-90 <= show['lat'] <= 90 and -180 <= show['lng'] <= 180, show['title'])
                if show.get('poster'):
                    self.assertTrue((kit / 'pictures' / 'posters' / show['poster']).is_file(), show['poster'])
            self.assertRegex(text, r'window\.EPK_LAND = "M[0-9. lz\-M]+";')


if __name__ == '__main__':
    unittest.main()
