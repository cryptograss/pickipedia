"""Tests for connectome_card.py: the card on a musician's page, from the connectome store."""
import hashlib
import urllib.parse
import os
import pathlib
import re
import sqlite3
import sys
from datetime import date

import pytest

sys.path.insert(0, os.path.dirname(__file__))
import card_store  # noqa: E402
import connectome_card as cc  # noqa: E402

FEATURED = """{{Bot_proposes|intro|by=Blu}}

== 2026-12 ==
* [[Someone Later]]

== 2026-11 ==
* [[Justin Myles Holmes]]
* [[Jake Stargel|Jake]]
* [[Gaven_Largent]]

== 2026-10 ==
* [[Older Picker]]
"""


def pair(a, b, kind, target, tracks=()):
    return {'a': a, 'b': b, 'kind': kind, 'target': target, 'tracks': [list(t) for t in tracks]}


TARGETS = {
    'arthel:4masks': ('4masks', '', ''),
    'lma:show1': ('Kyle Live', '2025-07-05', 'Sam Grisman Project'),
    'discogs:1': ('Some Record', '2015', 'Somebody'),
}
GROUPS = {t: t for t in TARGETS}


class FakeWiki:
    def __init__(self, redirects=None, pages=(), musicians=(), inst=None, featured=FEATURED, listens=None, cuts=None,
                 record_artists=None, epoch=''):
        self.redirects, self.pages, self.heard = redirects or {}, set(pages), listens or {}
        self._epoch = epoch
        self.musicians, self.inst, self.featured = list(musicians), inst or {}, featured
        self.cuts = cuts or {}
        self._ra = record_artists or {}

    def resolve(self, names):
        out = {}
        for n in names:
            t = self.redirects.get(n, n)
            out[n] = (t, t in self.pages)
        return out

    def raw(self, title):
        assert title == cc.FEATURED_PAGE
        return self.featured

    def epoch(self):
        return self._epoch

    def listens(self, titles):
        return {t: self.heard[t] for t in titles if t in self.heard}

    def musician_pages(self):
        return self.musicians

    def instruments(self):
        return self.inst

    def portraits(self, titles):
        return {t: self.pics[t] for t in titles if t in getattr(self, 'pics', {})}

    def studio_cuts(self):
        return self.cuts

    def record_artists(self, titles):
        return {t: self._ra[t] for t in titles if t in self._ra}

    def record_art(self, titles):
        return {t: self.art[t] for t in titles if t in getattr(self, 'art', {})}


def test_featured_is_the_newest_month_begun():
    month, names = cc.featured_from(FEATURED, date(2026, 11, 13))
    assert month == '2026-11'
    assert names == ['Justin Myles Holmes', 'Jake Stargel', 'Gaven Largent']


def test_featured_before_any_month_is_nobody():
    assert cc.featured_from(FEATURED, date(2026, 9, 1)) == (None, [])


def test_featured_takes_the_next_month_when_it_begins():
    assert cc.featured_from(FEATURED, date(2026, 12, 1)) == ('2026-12', ['Someone Later'])


def test_two_spellings_the_wiki_joins_are_one_picker():
    pairs = [pair('Sam Grisman', 'Kyle Tuttle', 'show', 'lma:show1'),
             pair('Samson Grisman', 'Kyle Tuttle', 'track', 'arthel:4masks'),
             pair('Sam Grisman', 'Samson Grisman', 'track', 'arthel:4masks')]
    store = cc.Store(pairs, TARGETS, GROUPS, {'Sam Grisman': 'Samson Grisman'})
    assert {p['a'] for p in store.pairs} | {p['b'] for p in store.pairs} == {'Samson Grisman', 'Kyle Tuttle'}
    assert store.raw['Samson Grisman'] == {'Sam Grisman', 'Samson Grisman'}
    ev = store.evidence('Kyle Tuttle', 'Samson Grisman')
    assert ev['kind'] == 'track' and len(ev['list']) == 2


def test_path_takes_fewest_hops_then_the_closest_links():
    pairs = [pair('A', 'B', 'record', 'discogs:1'),                      # one hop, loose
             pair('A', 'M', 'track', 'arthel:4masks'), pair('M', 'B', 'track', 'arthel:4masks')]
    store = cc.Store(pairs, TARGETS, GROUPS, {})
    assert store.path('A', 'B') == [('A', 'B')]                          # a Bacon number counts hops
    pairs += [pair('A', 'N', 'show', 'lma:show1'), pair('N', 'C', 'show', 'lma:show1'),
              pair('M', 'C', 'track', 'arthel:4masks')]
    store = cc.Store(pairs, TARGETS, GROUPS, {})
    assert store.path('A', 'C') == [('A', 'M'), ('M', 'C')]              # two hops either way; tracks win


def test_path_ignores_people_who_were_not_on_stage_together():
    store = cc.Store([pair('A', 'B', 'apart', 'lma:show1')], TARGETS, GROUPS, {})
    assert store.path('A', 'B') is None


def test_arthel_songs_get_their_titles():
    p = pair('A', 'B', 'track', 'arthel:4masks',
             [('https://github.com/x/silver-44.yaml', '', 'silver-44'), ('u', '', 'victory-ff7')])
    assert cc.describe(p, TARGETS) == '“Silver 44”, “Victory”, 4masks'
    show = pair('A', 'B', 'show', 'lma:show1')
    assert cc.describe(show, TARGETS) == 'Sam Grisman Project, 2025-07-05'


def _store():
    pairs = [pair('Kyle Tuttle', 'Justin Holmes', 'track', 'arthel:4masks', [('u', '', 'silver-44')]),
             pair('Kyle Tuttle', 'Molly Tuttle', 'show', 'lma:show1'),
             pair('Molly Tuttle', 'Gaven Largent', 'record', 'discogs:1'),
             pair('Kyle Tuttle', '<script>alert(1)</script>', 'show', 'lma:show1')]
    alias = {'Justin Holmes': 'Justin Myles Holmes'}
    return cc.Store(pairs, TARGETS, GROUPS, alias)


def test_a_card_names_their_closest_and_escapes_every_name():
    # the featured pickers set aside (Justin, #connectome, 15 Nov 2026): a card names who its picker played with
    store = _store()
    html = cc.card('Kyle Tuttle', store, lambda n: n in ('Justin Myles Holmes', 'Kyle Tuttle'), {'Justin Myles Holmes': 'guitar'})
    assert html.startswith('<div class="connectome-card"')
    assert '<script>' not in html and '&lt;script&gt;alert(1)&lt;/script&gt;' in html
    assert '>Justin Myles Holmes</text></a>' in html and '>Molly Tuttle</text></a>' in html   # named round them, linked
    assert 'Instrument-icon-guitar.png' in html
    assert '<table' not in html and 'Featured' not in html and 'Bacon' not in html   # no table of paths to anyone
    assert '"/bacon?a=Kyle+Tuttle&amp;b=Justin+Myles+Holmes"' in html     # a click opens the two of them
    assert 'Gaven Largent' not in html                                               # two hops off: not on a card now


def test_a_card_names_two_at_most_by_any_one_record_or_show_by_justins_order():
    # Justin, #connectome, 15 Nov 2026: "Priority list as described above, but only at most two 1-hop connections
    # from any given record or show, unless there are no other connecting objects available"
    targets = {'r': ('Ours', '2025', 'K'), 's': ('Live', '2025-01-01', 'K'), 'f': ('Theirs', '2024', 'Z')}
    pairs = ([pair('K', n, 'track', 'r', [('u', '1', 'Song')]) for n in ('A', 'B', 'C')]
             + [pair('K', n, 'show', 's') for n in ('D', 'E', 'F')]
             + [pair('K', 'G', 'track', 'f', [('u', '1', 'Other')])])
    store = cc.Store(pairs, targets, {t: t for t in targets}, {}, {'r': 2, 's': 2, 'f': 1})
    nb = store.evidence('K')
    # a Creative Commons record's two, then the show's two, then the DRM-free record; and only then a third of the record
    assert cc.closest(store, 'K', nb, want=6) == ['A', 'B', 'D', 'E', 'G', 'C']
    assert cc.closest(store, 'K', nb, want=4) == ['A', 'B', 'D', 'E']
    assert cc.closest(store, 'K', nb, want=7, cap=3) == ['A', 'B', 'C', 'D', 'E', 'F', 'G']
    html = cc.card('K', store, lambda n: True, {})
    assert all(f'>{n}</text></a>' in html for n in 'ABDE') and '>C</text></a>' not in html   # the card names four


def test_a_sit_in_on_one_song_of_a_tape_is_a_show_not_a_studio_track():
    # a tape's track-level sit-in ranked as a Creative Commons studio track filled Kyle Tuttle's card with shows
    targets = {'r': ('Ours', '2025', 'K'), 'tape': ('Live', '2025-01-01', 'Band')}
    pairs = [pair('K', 'Studio', 'track', 'r', [('u', '1', 'Song')]), pair('K', 'Sitin', 'track', 'tape', [('u', '1', 'Tune')])]
    store = cc.Store(pairs, targets, {t: t for t in targets}, {}, {'r': 2, 'tape': 2}, shows={'tape'})
    assert cc.closest(store, 'K', store.evidence('K')) == ['Studio', 'Sitin']
    assert cc.standing('track', 2, show=True) == cc.standing('show', 2) == 4 and cc.standing('track', 2) == 5


def test_the_cards_tiers_go_by_each_records_own_date_and_the_wikis_epoch():
    # a pressing counts from before the DRM period (Justin, #connectome, 20 Dec 2026: the FLAC epoch), on the cards as
    # on the graph; and the day is the wiki's to say (02:24Z: "the date defined there, rather than hard-coded")
    whole = {'discogs:1': {'kind': 'record', 'formats': ['CD (Album)'], 'date': '1996'},
             'discogs:2': {'kind': 'record', 'formats': ['CD (Album)'], 'date': '2019'},
             'discogs:3': {'kind': 'record', 'formats': ['CD (Album)']},
             'lma:tape': {'kind': 'show', 'formats': ['archive.org collection: etree'], 'date': '2025-07-05'}}
    assert cc.tiers_of(whole, '2001-07-20') == {'discogs:1': 1, 'discogs:2': 0, 'discogs:3': 1, 'lma:tape': 2}
    assert cc.tiers_of(whole, '2020-01-01') == {'discogs:1': 1, 'discogs:2': 1, 'discogs:3': 1, 'lma:tape': 2}   # the wiki moves the day: the records follow
    assert cc.tiers_of(whole) == cc.tiers_of(whole, '') == {'discogs:1': 1, 'discogs:2': 1, 'discogs:3': 1, 'lma:tape': 2}   # no day defined: no period
    assert cc.tiers_of(None, '2001-07-20') == {}


def test_the_build_asks_the_wiki_for_the_epoch_and_the_graph_says_it_back():
    pairs = [pair('Kyle Tuttle', 'Molly Tuttle', 'track', 'discogs:2', [('u', '1', 'Tune')])]
    whole = {'discogs:2': {'kind': 'record', 'title': 'A CD', 'date': '2019', 'artist': 'X', 'grp': 'discogs:2', 'formats': ['CD (Album)']}}
    targets = {'discogs:2': ('A CD', '2019', 'X')}

    def built(epoch):
        wiki = FakeWiki(pages={'Kyle Tuttle', 'Molly Tuttle'}, musicians=['Kyle Tuttle'], epoch=epoch)
        return cc.build(pairs, targets, {'discogs:2': 'discogs:2'}, wiki, date(2026, 12, 20), None, whole, [])
    some, none = built('2001-07-20'), built('')
    assert some['epoch'] == some['graph']['epoch'] == '2001-07-20'
    assert {m[0]: m[5] for m in some['graph']['music']} == {'discogs:2': 0}          # a CD of 2019: of the period the wiki defines
    assert none['epoch'] == '' and 'epoch' not in none['graph']
    assert {m[0]: m[5] for m in none['graph']['music']} == {'discogs:2': 1}          # the page gives no day: it counts, as before


def test_the_epoch_is_read_off_its_page_as_far_as_a_person_has_verified_it():
    class Raw(cc.Wiki):
        def __init__(self, text=None, code=None):
            self.text, self.code = text, code

        def raw(self, title):
            assert title == 'PickiPedia:FLAC epoch'
            if self.code:
                raise cc.urllib.error.HTTPError('u', self.code, 'no', {}, None)
            return self.text
    page = "The FLAC epoch is the day the DRM period begins.\n\n; The FLAC epoch : 2001-07-20\n\nFLAC 1.0 came out that day."
    assert Raw(page).epoch() == '2001-07-20'
    assert Raw('<proposed by="Blu">\n; The FLAC epoch : 2001-07-20\n</proposed>\nProse.').epoch() == ''      # a bot's day waits for a person
    assert Raw('{{Bot_proposes|\n; The FLAC epoch : 2001-07-20\n|by=Blu}}').epoch() == ''
    assert Raw('; The FLAC epoch : 1998-10-28\n<proposed by="Blu">\n; The FLAC epoch : 2001-07-20\n</proposed>').epoch() == '1998-10-28'   # the verified day stands
    assert Raw(code=404).epoch() == ''                                             # no such page yet: no period
    try:
        Raw(code=503).epoch()
        assert False, 'a wiki that cannot be reached is no answer'
    except cc.urllib.error.HTTPError:
        pass


def test_a_side_that_plays_comes_before_a_cd_a_source_only_lists():
    # Justin, #connectome, 19 Dec 2026, 23:25Z: what has "a Great78 release" is "still listenable", and comes first
    # of what is not copyleft; as connectome-core.js's standing()
    assert cc.standing('track', 1, plays=True) > cc.standing('track', 1) > cc.standing('show', 1)
    assert cc.standing('show', 2) > cc.standing('track', 1, plays=True)
    assert cc.standing('track', 0, plays=True) == cc.standing('track', 0) == 1 and cc.standing('record', 1, plays=True) == 0
    assert cc.plays_here('78:78_gone-home') and cc.plays_here('release:QmX') and cc.plays_here('lma:x', show=True)
    assert not cc.plays_here('discogs:1182568') and not cc.plays_here('folkways:siris_arc_330505') and not cc.plays_here('arthel:x', show=True)
    targets = {'cd': ('A CD', '1983', 'K'), '78:side': ('A Side', '1951', 'K')}
    # "Aaron" would come first by his name alone, the two being alike in everything else a card counts
    pairs = [pair('K', 'Aaron Listed', 'track', 'cd', [('u', '1', 'Song')]), pair('K', 'Zeke Heard', 'track', '78:side', [('u', '', 'Side')])]
    store = cc.Store(pairs, targets, {t: t for t in targets}, {}, {'cd': 1, '78:side': 1})
    assert cc.closest(store, 'K', store.evidence('K')) == ['Zeke Heard', 'Aaron Listed']


def test_a_card_names_a_songs_artist_before_its_sidemen_then_its_writer():
    # Justin, #connectome, 15 Nov 2026, 07:29Z, and 20:15Z: Maddie Denton's card named Harry and Gaven by 4masks,
    # and Justin, whose record it is, nowhere. Of those by one record, the one who made it first; then the writer.
    targets = {'r': ('Ours', '2025', 'Zed'), 's': ('Live', '2025-01-01', 'Band'), 'q': ('Theirs', '2024', 'Band X')}
    pairs = ([pair('M', n, 'track', 'r', [('u', '1', 'One')]) for n in ('Harry', 'Gaven', 'Zed')]
             + [pair('M', 'Cory', 'show', 's')]
             + [pair('M', n, 'track', 'q', [('u', '1', "Barlow's Jig")]) for n in ('Side', 'Writer')])
    store = cc.Store(pairs, targets, {t: t for t in targets}, {}, {'r': 2, 's': 2, 'q': 1})
    nb = store.evidence('M')
    made, wrote = {'r': {'Zed'}}, {('q', cc.song_key('Barlows Jig')): {'Writer'}}
    assert cc.closest(store, 'M', nb, want=6) == ['Gaven', 'Harry', 'Cory', 'Side', 'Writer', 'Zed']   # nobody's: the alphabet
    assert cc.closest(store, 'M', nb, want=6, made=made, wrote=wrote) == ['Zed', 'Gaven', 'Cory', 'Writer', 'Side', 'Harry']
    html = cc.card('M', store, lambda n: True, {}, made=made, wrote=wrote)
    assert '>Zed</text></a>' in html and '>Writer</text></a>' in html and '>Harry</text></a>' not in html
    assert cc.song_key("Barlow\u2019s  Jig") == cc.song_key('barlows jig') == 'barlows jig'


def test_the_build_knows_who_made_a_record_by_the_wikis_own_name(tmp_path):
    # a credit writes "Bronwyn Keith-Hynes" where her page is Bronwyn: Rattlin' Bones is hers, in the graph and on the card
    whole = {'discogs:9': {'kind': 'record', 'title': "Rattlin' Bones", 'date': '2026', 'artist': 'Bronwyn Keith-Hynes',
                           'grp': 'discogs:9', 'formats': ['CD (Album)']}}
    targets = {'discogs:9': ("Rattlin' Bones", '2026', 'Bronwyn Keith-Hynes')}
    pairs = [pair('Kyle Tuttle', n, 'track', 'discogs:9', [('u', '1', 'Sticks And Stones')])
             for n in ('Allen Cooke', 'Ann Picker', 'Bronwyn Keith-Hynes')]
    wiki = FakeWiki(redirects={'Bronwyn Keith-Hynes': 'Bronwyn'}, pages={'Bronwyn', 'Kyle Tuttle', 'Allen Cooke'},
                    musicians=['Kyle Tuttle'])
    out = cc.build(pairs, targets, {t: t for t in targets}, wiki, date(2026, 11, 15), None, whole, [])
    g = out['graph']
    assert [g['people'][i][0] for i in g['made'][0]] == ['Bronwyn']
    store = cc.Store(pairs, targets, {t: t for t in targets}, {'Bronwyn Keith-Hynes': 'Bronwyn'}, {'discogs:9': 1})
    nb = store.evidence('Kyle Tuttle')
    assert cc.closest(store, 'Kyle Tuttle', nb) == ['Allen Cooke', 'Ann Picker', 'Bronwyn']           # nobody's: the alphabet
    assert cc.closest(store, 'Kyle Tuttle', nb, made=cc.owners(g)[0]) == ['Bronwyn', 'Allen Cooke', 'Ann Picker']
    card = out['cards']['Kyle Tuttle']                                # the ring's names in its order, the middle's last
    assert card.index('>Bronwyn</text></a>') < card.index('>Allen Cooke</text></a>') < card.index('>Ann Picker</text></a>')


def test_a_card_is_gold_or_green_for_permanent_blue_or_ink_for_full_and_dotted_for_the_rest():
    targets = dict(TARGETS, **{'discogs:2': ('Looser', '2016', 'Else'), 'lma:show2': ('Off Etree', '2024-01-01', 'A Band')})
    pairs = [pair('K', 'Tape', 'show', 'lma:show1'), pair('K', 'Disc', 'track', 'discogs:1', [('u', '1', 'Song')]),
             pair('K', 'Unknown', 'track', 'discogs:2', [('u', '1', 'Other')]),
             pair('K', 'Cut', 'track', 'arthel:4masks', [('u', '', 'silver-44')]), pair('K', 'Loose', 'show', 'lma:show2')]
    tiers = {'lma:show1': 2, 'discogs:1': 1, 'discogs:2': 0, 'arthel:4masks': 2, 'lma:show2': 1}
    store = cc.Store(pairs, targets, {t: t for t in targets}, {}, tiers)
    assert store.evidence('K', 'Tape')['tier'] == 2 and store.evidence('K', 'Disc')['tier'] == 1
    assert store.evidence('K', 'Tape')['show'] and not store.evidence('K', 'Cut')['show']
    # a Permanent cut and a Permanent night between the same two: the cut's colour, as it comes first
    both = cc.Store(pairs + [pair('K', 'Tape', 'track', 'arthel:4masks', [('u', '', 'silver-44')])], targets, {t: t for t in targets}, {}, tiers)
    assert not both.evidence('K', 'Tape')['show']
    assert [cc.hue(2, False), cc.hue(2, True), cc.hue(1, False), cc.hue(1, True)] == [cc.GOLD, cc.GREEN, cc.BLUE, cc.INK2]

    def spoke(html, name):                                                # the lines drawn before this picker's dot
        return html[:html.index('>' + name + ' ')]

    for name, colour in (('Cut', cc.GOLD), ('Tape', cc.GREEN), ('Disc', cc.BLUE), ('Loose', cc.INK2)):
        html = cc.card('K', cc.Store([p for p in pairs if name in (p['a'], p['b'])], targets, {t: t for t in targets}, {}, tiers),
                       lambda n: True, {})
        assert f'stroke="{colour}"' in html and 'stroke-dasharray="1 5"' not in html
    # each kind lighter than the one before, and gold a step further ahead ("make the gold lines a little bolder")
    heavy = [float(re.search(rf'stroke="{colour}" stroke-width="([\d.]+)"', cc.strokes_svg((0, 0), (9, 0), tier, False, False, show)).group(1))
             for tier, show, colour in ((2, False, cc.GOLD), (2, True, cc.GREEN), (1, False, cc.BLUE), (1, True, cc.INK2))]
    assert heavy == sorted(heavy, reverse=True) and len(set(heavy)) == 4 and heavy[0] == 2.8 and heavy[0] - heavy[1] > heavy[1] - heavy[2]
    # the key's marks are classes of the card's stylesheet: each one it names is there, in the colour the lines are
    css = (pathlib.Path(__file__).parent.parent / 'extensions/PickiPediaContent/resources/ext.pickipediaContent.connectome.css').read_text()
    for cls in re.findall(r'cc-key (cc-\w+)', cc.KEY_LINES):
        assert f'.connectome-card .{cls} {{' in css
    assert 'cc-green' in cc.KEY_LINES and f'solid {cc.GREEN};' in css and f'solid {cc.GOLD};' in css and f'solid {cc.BLUE};' in css
    html = cc.card('K', cc.Store(pairs[2:3], targets, {t: t for t in targets}, {}, tiers), lambda n: True, {})
    assert 'stroke-dasharray="1 5"' in html and f'stroke="{cc.GOLD}"' not in html
    for said in ('Permanent</a> track', 'Permanent show', 'Full track', 'Full show'):       # the key names the four kinds
        assert said in html


def test_a_store_with_no_tiers_given_draws_a_tape_full_not_permanent():
    # the build always gives tiers, read from each tape's collections; with none given, nothing says etree
    store = cc.Store([pair('K', 'Tape', 'show', 'lma:show1'), pair('K', 'Disc', 'record', 'discogs:1')], TARGETS, GROUPS, {})
    assert store.evidence('K', 'Tape')['tier'] == 1 and store.evidence('K', 'Disc')['tier'] == 0


def test_build_writes_the_big_graphs_file_beside_the_cards(tmp_path):
    pairs = [pair('Kyle Tuttle', 'Justin Holmes', 'track', 'arthel:4masks', [('u', '', 'silver-44')]),
             pair('Kyle Tuttle', 'Molly Tuttle', 'show', 'lma:show1')]
    whole = {'arthel:4masks': {'kind': 'record', 'title': '4masks', 'date': '', 'artist': '', 'grp': 'arthel:4masks', 'formats': []},
             'lma:show1': {'kind': 'show', 'title': 'Kyle Live', 'date': '2025-07-05', 'artist': 'Sam Grisman Project',
                           'grp': 'lma:show1', 'formats': []}}
    wiki = FakeWiki(redirects={'Justin Holmes': 'Justin Myles Holmes'},
                    pages={'Justin Myles Holmes', 'Kyle Tuttle', '4masks', 'Song:Silver 44'},
                    musicians=['Kyle Tuttle'], inst={'Kyle Tuttle': 'banjo'})
    credits = [('Justin Holmes', 'guitar', 'arthel:4masks', 'track', 'u')]
    result = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 13), None, whole, credits)
    g = result['graph']
    names = [p[0] for p in g['people']]
    assert 'Justin Myles Holmes' in names and 'Justin Holmes' not in names   # the wiki's name, as on the cards
    assert g['songs'] == {'Silver 44': '/wiki/Song%3ASilver_44'}
    assert g['plays'] == {}                                    # the song's page names no track to play
    assert [names[i] for i, _ in g['cast'][[m[0] for m in g['music']].index('arthel:4masks')]] == ['Justin Myles Holmes']
    cc.write(result, str(tmp_path), {})
    assert (tmp_path / 'graph.json').exists()
    assert cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 13))['graph'] is None   # the cards alone, as before


def test_no_card_for_someone_who_played_with_nobody():
    store = cc.Store([pair('A', 'B', 'record', 'discogs:1')], TARGETS, GROUPS, {})
    assert cc.card('A', store, lambda n: True, {}) is None


def test_card_file_is_the_md5_the_wiki_looks_for():
    assert cc.card_file('Kyle Tuttle') == hashlib.md5(b'Kyle Tuttle').hexdigest() + '.html'
    assert cc.card_file('Bronwyn Keith-Hynés') == hashlib.md5('Bronwyn Keith-Hynés'.encode()).hexdigest() + '.html'


def test_build_makes_cards_only_for_musician_pages_the_store_knows(tmp_path):
    pairs = [pair('Kyle Tuttle', 'Justin Holmes', 'track', 'arthel:4masks', [('u', '', 'silver-44')]),
             pair('Kyle Tuttle', 'Molly Tuttle', 'show', 'lma:show1')]
    wiki = FakeWiki(redirects={'Justin Holmes': 'Justin Myles Holmes'},
                    pages={'Justin Myles Holmes', 'Kyle Tuttle', 'Jake Stargel', 'Gaven Largent'},
                    musicians=['Kyle Tuttle', 'Justin Myles Holmes', 'Billy Strings'])
    result = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 13))
    assert sorted(result['cards']) == ['Justin Myles Holmes', 'Kyle Tuttle']
    assert result['skipped'] == ['Billy Strings']
    assert result['names']['Justin Myles Holmes'] == ['Justin Holmes']
    cc.write(result, str(tmp_path), {'db': 'x'})
    assert (tmp_path / 'cards' / cc.card_file('Kyle Tuttle')).read_text().startswith('<div class="connectome-card"')
    assert {p['a'] for p in __import__('json').load(open(tmp_path / 'pairs.json'))} <= {'Kyle Tuttle', 'Justin Myles Holmes'}


def test_build_draws_a_card_for_the_search_for_each_picker_without_a_page(tmp_path):
    # Justin, #emergence, 8 Dec 2026: a search for a person with no page showed nothing, though the graph knew them.
    pairs = [pair('Kyle Tuttle', 'Justin Holmes', 'track', 'arthel:4masks', [('u', '', 'silver-44')]),
             pair('Kyle Tuttle', 'Molly Tuttle', 'show', 'lma:show1')]
    wiki = FakeWiki(redirects={'Justin Holmes': 'Justin Myles Holmes'},
                    pages={'Justin Myles Holmes', 'Kyle Tuttle'}, musicians=['Kyle Tuttle'])
    result = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 12, 8))
    # Molly has no page: her card is for the search. Justin has a page: his page's card is the one, not a second.
    assert sorted(result['search_cards']) == ['Molly Tuttle']
    assert sorted(result['cards']) == ['Kyle Tuttle']
    cc.write(result, str(tmp_path), {'db': 'x'})
    drawn = (tmp_path / 'cards' / cc.card_file('Molly Tuttle')).read_text()
    assert drawn.startswith('<div class="connectome-card"') and 'Kyle Tuttle' in drawn
    listed = __import__('json').load(open(tmp_path / 'cards.json'))
    assert listed['search_cards'] == {'Molly Tuttle': cc.card_file('Molly Tuttle')}
    # one picker's trial card (--only) draws nobody else's
    assert cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 12, 8), 'Kyle Tuttle')['search_cards'] == {}


class PageWiki(FakeWiki):
    """A wiki where some pages carry {{Bacon graph of this page}}, and what each links."""
    def __init__(self, asking=(), links=None, **kw):
        super().__init__(**kw)
        self.asking, self._links = list(asking), links or {}

    def bacon_pages(self):
        return self.asking

    def links(self, titles):
        return {t: self._links.get(t, []) for t in titles}


def test_a_page_that_asks_gets_a_graph_of_the_pickers_it_links_for_that_page_only(tmp_path):
    pairs = [pair('Kyle Tuttle', 'Justin Holmes', 'track', 'arthel:4masks', [('u', '', 'silver-44')]),
             pair('Kyle Tuttle', 'Bronwyn Keith-Hynes', 'show', 'lma:show1'),
             pair('Molly Tuttle', 'Somebody Else', 'record', 'discogs:1'),
             pair('Molly Tuttle', 'Kyle Tuttle', 'record', 'discogs:1')]
    grammys = '69th Annual Grammy Awards'
    wiki = PageWiki(asking=[grammys, 'Kyle Tuttle', 'A Page Of Nobody'],
                    links={grammys: ['Bronwyn Keith-Hynes', 'Molly Tuttle', 'Recording Academy', 'Kyle Tuttle'],
                           'A Page Of Nobody': ['Recording Academy'], 'Kyle Tuttle': ['Bronwyn Keith-Hynes']},
                    redirects={'Justin Holmes': 'Justin Myles Holmes', 'Bronwyn Keith-Hynes': 'Bronwyn'},
                    pages={'Justin Myles Holmes', 'Kyle Tuttle', 'Bronwyn'}, musicians=['Kyle Tuttle'])
    result = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 17))
    assert sorted(result['page_cards']) == [grammys]          # a picker's own page keeps its card; no pickers, no graph
    html = result['page_cards'][grammys]
    # round the page, the pickers it links, by the wiki's own names (a redirect followed; a red link counts too)
    assert '>Bronwyn<' in html and '>Kyle Tuttle<' in html and '>Molly Tuttle<' in html
    assert 'Recording Academy' not in html and '>Bronwyn Keith-Hynes<' not in html
    # a line where two played together, with its note; Molly only shares a record with Kyle: dotted, and said so
    assert 'Kyle Tuttle &amp; Bronwyn' in html or 'Bronwyn &amp; Kyle Tuttle' in html
    assert '>on a record: Some Record' in html and 'Molly Tuttle &amp; Bronwyn' not in html
    assert html.count('played with') == 2                     # Kyle's and Bronwyn's notes; not Molly's
    # each one's way to cryptograss, in jumps of playing together; a shared record is no jump
    assert '>2 jumps from Justin Myles Holmes<' in html and '>by way of Kyle Tuttle<' in html
    assert '>1 jump from Justin Myles Holmes<' in html
    assert '…' not in html                                     # no note's line cut short
    assert html.count('jump') == 2
    # on the page together is a connection here and nowhere else: the store gained no tie
    assert sorted((p['a'], p['b']) for p in result['pairs']) == [
        ('Kyle Tuttle', 'Bronwyn'), ('Kyle Tuttle', 'Justin Myles Holmes'), ('Molly Tuttle', 'Kyle Tuttle'),
        ('Molly Tuttle', 'Somebody Else')]
    cc.write(result, str(tmp_path), {'db': 'x'})
    assert (tmp_path / 'cards' / cc.card_file(grammys)).read_text() == html
    assert __import__('json').load(open(tmp_path / 'cards.json'))['page_cards'] == {grammys: cc.card_file(grammys)}


def test_the_big_graph_learns_a_pages_pickers_for_that_pages_view_and_no_tie():
    pairs = [pair('Kyle Tuttle', 'Justin Holmes', 'track', 'arthel:4masks', [('u', '', 'silver-44')]),
             pair('Kyle Tuttle', 'Molly Tuttle', 'show', 'lma:show1')]
    whole = {'arthel:4masks': {'kind': 'record', 'title': '4masks', 'date': '', 'artist': '', 'grp': 'arthel:4masks', 'formats': []},
             'lma:show1': {'kind': 'show', 'title': 'Kyle Live', 'date': '2025-07-05', 'artist': 'Sam Grisman Project',
                           'grp': 'lma:show1', 'formats': []}}
    wiki = PageWiki(asking=['Awards'], links={'Awards': ['Molly Tuttle', 'Justin Holmes', 'Kyle Tuttle', 'Nobody']},
                    redirects={'Justin Holmes': 'Justin Myles Holmes'}, pages={'Justin Myles Holmes', 'Kyle Tuttle'})
    plain = cc.build(pairs, TARGETS, GROUPS, FakeWiki(redirects={'Justin Holmes': 'Justin Myles Holmes'},
                     pages={'Justin Myles Holmes', 'Kyle Tuttle'}), date(2026, 11, 17), None, whole, [])['graph']
    result = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 17), None, whole, [])
    g = result['graph']
    names = [p[0] for p in g['people']]
    # the page's pickers, by their places in people: Kyle first (he played with both), then the others
    assert [names[i] for i in g['pages']['Awards']] == ['Kyle Tuttle', 'Justin Myles Holmes', 'Molly Tuttle']
    # and nothing else changed: Molly and Justin, on one page and never on a stage, are no tie
    assert g['ties'] == plain['ties'] and g['people'] == plain['people']
    # the card's paper, its middle and its explore all open this page's graph on the big one
    html = result['page_cards']['Awards']
    assert html.count(f'href="{cc.VIEWER}?page=Awards"') == 3


def test_a_page_graph_escapes_every_name_and_draws_sixteen_at_most():
    pairs = [pair(f'P{i:02} <i>', 'Hub & Co', 'show', 'lma:show1') for i in range(20)]
    store = cc.Store(pairs, TARGETS, GROUPS, {})
    html = cc.page_card('A <b>page</b> & more', [f'P{i:02} <i>' for i in range(20)], store, lambda n: False, {})
    assert '<b>' not in html and '<i>' not in html and 'A &lt;b&gt;page&lt;/b&gt; &amp; more' in html
    assert html.count('r="15" fill="transparent"') == cc.PAGE_MOST
    assert '16 of the pickers this page links (4 more not drawn)' in html
    assert 'jump' not in html                                  # nobody here has a way to cryptograss
    assert cc.page_card('A page', ['Nobody'], store, lambda n: False, {}) is None


def test_a_song_plays_in_rabbithole_where_its_page_says_which_track(tmp_path):
    pairs = [pair('Kyle Tuttle', 'Justin Holmes', 'track', 'arthel:4masks', [('u', '', 'silver-44'), ('u', '', 'august')])]
    whole = {'arthel:4masks': {'kind': 'record', 'title': '4masks', 'date': '', 'artist': '', 'grp': 'arthel:4masks', 'formats': []}}
    wiki = FakeWiki(pages={'Kyle Tuttle', '4masks', 'Song:Silver 44', 'Song:August'}, musicians=['Kyle Tuttle'],
                    listens={'Song:August': 'QmS3QEZFa1c75BBa9vwNEsXkS6GBmS75Cs6RyDJBXqRx8a', 'Song:Elsewhere': 'QmNotAsked'})
    g = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 13), None, whole, [])['graph']
    assert g['plays'] == {'August': 'QmS3QEZFa1c75BBa9vwNEsXkS6GBmS75Cs6RyDJBXqRx8a'}        # Silver 44's page names none
    assert sorted(g['songs']) == ['August', 'Silver 44']


def test_a_song_whose_slug_drops_its_marks_has_its_page_and_plays_from_it(tmp_path):
    # Justin, #connectome, 4 Dec 2026, 07:06Z: The Place to Which I'll Return, Someday, on Vowel Sounds. arthel's slug
    # has neither the apostrophe nor the comma, and no redirect stands at the slug's spelling.
    PLACE = "Song:The Place to Which I'll Return, Someday"
    slug = 'the-place-to-which-ill-return-someday'
    pairs = [pair('Cory Walker', 'Justin Holmes', 'track', 'arthel:vowel sounds', [('u', '', slug), ('u', '', 'bank-run')])]
    whole = {'arthel:vowel sounds': {'kind': 'record', 'title': 'Vowel Sounds', 'date': '', 'artist': '', 'grp': 'arthel:vowel sounds', 'formats': []}}
    cut = [{'record': 'Vowel Sounds', 'number': '', 'cid': '', 'recorded': '', 'cast': {'Cory Walker': '5-string banjo'}}]
    targets = dict(TARGETS, **{'arthel:vowel sounds': ('Vowel Sounds', '', '')})
    groups = {t: t for t in targets}
    wiki = FakeWiki(pages={'Cory Walker', 'Vowel Sounds', PLACE}, musicians=['Cory Walker'], cuts={PLACE: cut})
    g = cc.build(pairs, targets, groups, wiki, date(2026, 12, 4), None, whole, [])['graph']
    title = next(t for t in g['songs'] if t.lower().startswith('the place'))
    assert g['songs'][title] == '/wiki/Song%3AThe_Place_to_Which_I%27ll_Return%2C_Someday'
    assert 'Bank Run' not in g['songs']                         # no page has those letters: still none
    assert g['plays'] == {}                                     # its page names no track yet
    wiki = FakeWiki(pages={'Cory Walker', 'Vowel Sounds', PLACE}, musicians=['Cory Walker'], cuts={PLACE: cut}, listens={PLACE: 'QmPlaceCid'})
    g = cc.build(pairs, targets, groups, wiki, date(2026, 12, 4), None, whole, [])['graph']
    assert g['plays'] == {title: 'QmPlaceCid'}                  # and once it does, the song plays
    assert cc.song_letters(PLACE) == cc.song_letters('The Place To Which Ill Return Someday') == 'theplacetowhichillreturnsomeday'


def test_the_track_a_page_plays_is_read_from_its_listen_template():
    cid = 'QmS3QEZFa1c75BBa9vwNEsXkS6GBmS75Cs6RyDJBXqRx8a'

    class Api(cc.Wiki):
        def api(self, **q):
            assert q['prop'] == 'revisions' and q['titles'] == 'Song:August|Song:Plain|Song:Silver 44'
            text = {'Song:August': '{{Listen in Rabbithole|%s}}\n\n{{Song}}' % cid,
                    'Song:Silver 44': '<proposed by="Magent">\n{{ Listen_in_Rabbithole | %s |label=Hear it}} Nobody has charted it.' % cid[::-1],
                    'Song:Plain': 'A song. [https://pickipedia.xyz/rabbithole/?track=%s]' % cid}
            return {'query': {'pages': [{'title': t, 'revisions': [{'slots': {'main': {'content': x}}}]} for t, x in text.items()]
                              + [{'title': 'Song:Gone', 'missing': True}]}}

    heard = Api('https://example.test/').listens(['Song:Silver 44', 'Song:August', 'Song:Plain', 'Song:August'])
    assert heard == {'Song:August': cid, 'Song:Silver 44': cid[::-1]}       # a bare link in prose is not the template


# ---- the song-centred card: who the store's credits put on a cut (Justin, #rabbithole, 15 Nov 2026) ----

AUG = 'https://github.com/cryptograss/arthel/blob/main/src/data/songs_and_tunes/august.yaml'


def song_whole():
    return {'arthel:4masks': {'kind': 'record', 'title': '4masks', 'date': '2025', 'artist': '', 'grp': 'arthel:4masks', 'formats': []},
            'arthel:vowel sounds': {'kind': 'record', 'title': 'Vowel Sounds', 'date': '2026', 'artist': '', 'grp': 'arthel:vowel sounds', 'formats': []}}


def test_the_store_alone_makes_no_songcast():
    import connectome_graph as cg
    pairs = [pair('Kyle Tuttle', 'Maddie Denton', 'track', 'arthel:vowel sounds', [(AUG, '', 'august')])]
    credits = [('Justin Holmes', 'guitar; vocals', 'arthel:vowel sounds', 'track', AUG),
               ('Maddie Denton', 'fiddle', 'arthel:vowel sounds', 'track', AUG),
               ('Kyle Tuttle', '5-string banjo', 'arthel:vowel sounds', 'track', AUG)]
    g = cg.export(pairs, song_whole(), credits, lambda n: True, {}, [], '2026-11', cc.song, {}, '2026-11-15', {})
    assert g['songcast'] == {}                                             # a page's cut is the only source


def test_the_pages_cuts_alone_are_songcast_and_carry_their_icons():
    import connectome_graph as cg
    songcuts = {'August': [{'record': '4masks', 'number': '5', 'cid': 'QmAugustCut', 'recorded': '', 'cast': {'Kyle Tuttle': '5-string banjo', 'Justin Holmes': 'guitar; six-whistle'}}]}
    g = cg.export([], song_whole(), [], lambda n: True, {}, [], '2026-11', cc.song, {}, '2026-11-15', {},
                  songcuts=songcuts, icons={'banjo', 'guitar', 'tin_whistle'})
    cast = g['songcast']['QmAugustCut']['pickers']
    names = [p[0] for p in g['people']]
    by_name = {names[p]: (r, i) for p, r, i in cast}
    assert by_name['Kyle Tuttle'] == ('5-string banjo', 'banjo')           # the qualifier goes; the icon is banjo's
    assert by_name['Justin Holmes'] == ('guitar; six-whistle', 'guitar')   # the first role that has an icon
    assert cg and __import__('connectome_graph').icon_for('six-whistle', {'tin_whistle'}) == 'tin_whistle'
    g2 = cg.export([], song_whole(), [], lambda n: True, {}, [], '2026-11', cc.song, {}, '2026-11-15', {}, songcuts={'August': [{'record': '4masks', 'number': '5', 'cid': 'QmAugustCut', 'recorded': '', 'cast': {'Kyle Tuttle': 'x', 'Justin Holmes': 'y'}}]})
    assert [i for _, _, i in g2['songcast']['QmAugustCut']['pickers']] == ['', '']   # no icons known: none said


def test_a_song_card_labels_the_cut_and_escapes_every_name():
    store = _store()
    cut = cc.song_cut(song_whole(), {}, {'4masks': '/wiki/4masks'}, 'arthel:4masks')
    html = cc.song_card('<b>Silver 44</b>', cut, [('Kyle Tuttle', '5-string banjo'), ('Molly Tuttle', '')],
                        store, lambda n: n == 'Kyle Tuttle', {'Kyle Tuttle': 'banjo'}, play='QmTest')
    assert html.startswith('<div class="connectome-card"') and 'data-song="' in html
    assert '&lt;b&gt;' in html and '<b>' not in html                       # nothing reaches the card as markup
    assert '5-string banjo' in html                                        # the instrument this cut gave them
    assert cc.attr(viewer := cc.viewer(s='<b>Silver 44</b>')) in html or 's=%3Cb%3E' in html
    assert 'Rabbithole' in html and 'On ' in html


def test_a_song_cards_lines_are_the_ways_on_elsewhere():
    pairs = [pair('A', 'B', 'track', 'arthel:4masks', [('u', '', 'the-song')]),
             pair('A', 'C', 'show', 'lma:show1'),                          # A and C: elsewhere, a stage
             pair('B', 'C', 'record', 'discogs:1'),                        # B and C: elsewhere, a record only
             pair('A', 'D', 'track', 'lma:show1', [('u', '', 'the-song')]),     # A and D: the same song again, on a tape
             pair('B', 'D', 'track', 'arthel:4masks', [('u', '', 'the-song')])]  # B and D: this cut, nothing else
    store = cc.Store(pairs, TARGETS, GROUPS, {})
    cut = cc.song_cut(song_whole(), {}, {}, 'arthel:4masks')
    html = cc.song_card('The Song', cut, [('A', 'fiddle'), ('B', 'banjo'), ('C', 'guitar'), ('D', 'bass')],
                        store, lambda n: True, {})
    assert html.count('stroke-width="2.2"') == 1                           # the same song on another stage: solid
    assert html.count('stroke-width="1.2"') == 2                           # a stage or a record: thin
    assert 'also: ' in html


def test_a_song_card_without_another_cut_says_so():
    pairs = [pair('A', 'B', 'track', 'arthel:4masks', [('u', '', 'the-song')])]
    store = cc.Store(pairs, TARGETS, GROUPS, {})
    html = cc.song_card('The Song', cc.song_cut(song_whole(), {}, {}, 'arthel:4masks'),
                        [('A', ''), ('B', '')], store, lambda n: True, {})
    assert 'stroke-width' not in html.split('</svg>')[0].split('viewBox')[1] or 'also: ' not in html
    assert 'only here' not in html                                          # the ring's tips say the cut itself


def test_build_builds_a_song_card_for_a_song_page_and_names_it_like_the_wiki_does(tmp_path):
    pairs = [pair('Kyle Tuttle', 'Justin Holmes', 'track', 'arthel:vowel sounds', [(AUG, '', 'august')]),
             pair('Kyle Tuttle', 'Maddie Denton', 'track', 'arthel:vowel sounds', [(AUG, '', 'august')])]
    whole = song_whole()
    wiki = FakeWiki(redirects={'Justin Holmes': 'Justin Myles Holmes'},
                    pages={'Justin Myles Holmes', 'Kyle Tuttle', 'Vowel Sounds', 'Song:August'},
                    musicians=['Kyle Tuttle'], inst={'Kyle Tuttle': 'banjo'},
                    listens={'Song:August': 'QmSongCid'},
                    cuts={'Song:August': [{'record': 'Vowel Sounds', 'number': '1', 'cid': 'QmSongCid', 'recorded': '',
                                           'cast': {'Justin Holmes': 'guitar; vocals', 'Kyle Tuttle': '5-string banjo',
                                                    'Maddie Denton': 'fiddle'}}]})
    credits = [('Justin Holmes', 'guitar; vocals', 'arthel:vowel sounds', 'track', AUG),
               ('Kyle Tuttle', '5-string banjo', 'arthel:vowel sounds', 'track', AUG),
               ('Maddie Denton', 'fiddle', 'arthel:vowel sounds', 'track', AUG)]
    result = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 15), None, whole, credits)
    assert 'Song:August' in result['song_cards']                            # keyed as the page names itself
    card = result['song_cards']['Song:August']
    assert 'August' in card
    # the CID goes in the links (data-cut, the explore href, the paper, the centre's link, the play chip), not the text
    assert card.count('QmSongCid') == 5 and card.count('href="/rabbithole/?track=QmSongCid"') == 1
    assert '"/bacon?s=August&amp;cut=QmSongCid"' in card                      # the explore link opens this cut's graph,
    assert '?cut=' not in card                                               # written as /bacon's own address writes it
    assert 'Justin Myles Holmes' in card and 'guitar; vocals' in card
    cc.write(result, str(tmp_path), {})
    want = hashlib.md5('Song:August'.encode()).hexdigest() + '.html'
    assert (tmp_path / 'cards' / want).exists()                             # the wiki looks for exactly this file
    cards = (tmp_path / 'cards.json')
    assert '"Song:August"' in cards.read_text()
    only = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 15), 'Song:August', whole, credits)
    assert only['song_cards'] and only['cards'] == {}                       # a song page alone: the song card only


def test_a_song_page_whose_cut_says_its_cid_plays_that(tmp_path):
    class Api(cc.Wiki):
        def api(self, **q):
            text = {'Song:August': "{{Song}}\n{{Studio cut\n|record=4masks\n|cid=QmStudioCidThisIsLongEnoughForARealOne\n}}"}
            return {'query': {'pages': [{'title': t, 'revisions': [{'slots': {'main': {'content': x}}}]} for t, x in text.items()]}}
    heard = Api('https://example.test/').listens(['Song:August'])
    assert heard == {'Song:August': 'QmStudioCidThisIsLongEnoughForARealOne'}                     # the cut's cid plays when no Listen line says one


# ---- the song pages' cuts come first (magent, #connectome, 15 Nov 2026) ----

def test_the_song_pages_cut_names_the_record_and_the_whole_cast(tmp_path):
    pairs = [pair('Kyle Tuttle', 'Maddie Denton', 'track', 'arthel:vowel sounds', [(AUG, '', 'august')])]
    whole = song_whole()
    wiki = FakeWiki(redirects={'Justin Holmes': 'Justin Myles Holmes'},
                    pages={'Kyle Tuttle', 'Justin Myles Holmes', '4masks', 'Song:August'}, musicians=['Kyle Tuttle'],
                    cuts={'Song:August': [{'record': '4masks', 'number': '5',
                                           'cid': 'QmCutCid', 'recorded': '3 April, 2024', 'cast': {'Justin Holmes': 'guitar; vocals',
                                                                       'Lauren Luz': 'vocals',
                                                                       'Harry Clark': 'mandolin'}}]})
    credits = [('Justin Holmes', 'guitar', 'arthel:vowel sounds', 'track', AUG)]
    result = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 15), None, whole, credits)
    sc = result['graph']['songcast']['QmCutCid']
    assert sc['song'] == 'August' and sc['number'] == '5' and sc['recorded'] == '3 April, 2024'
    music = result['graph']['music']
    cut = music[sc['on'][0]]
    assert cut[0] == 'arthel:4masks'                                       # the page's record, not the store's grouping
    cast = {p[0]: p[1] for p in sc['pickers']}
    names = [p[0] for p in result['graph']['people']]
    assert cast[names.index('Justin Myles Holmes')] == 'guitar; vocals'    # the page's roles, in the store's shape
    assert cast[names.index('Lauren Luz')] == 'vocals'                     # whom the store's credits left out
    assert result['song_cards']['Song:August']


def test_the_page_writes_roles_with_commas_the_store_with_semicolons():
    cuts = cc.studio_cuts_from('{{Studio cut\n|record=4masks\n|cid=QmS3QEZFa1c75BBa9vwNEsXkS6GBmS75Cs6RyDJBXqRx8a\n'
                               '|Justin Holmes=guitar, six-whistle\n|Kyle Tuttle=5-string banjo\n}}')
    assert cuts == [{'record': '4masks', 'number': '', 'cid': 'QmS3QEZFa1c75BBa9vwNEsXkS6GBmS75Cs6RyDJBXqRx8a', 'recorded': '',
                     'cast': {'Justin Holmes': 'guitar; six-whistle', 'Kyle Tuttle': '5-string banjo'}, 'omit': False}]
    assert cc.studio_cuts_from('no cut here') == []


# ---- a cut its page leaves off Rabbithole (Justin, #connectome, 21 Dec 2026, 02:10Z: "I'd like to omit the version of
# Bank Run from the Nanny State Fiddler single entirely. Can we have an omit_on_rabbithole setting?") ----

BANK = 'https://github.com/cryptograss/arthel/blob/main/src/data/songs_and_tunes/bank-run.yaml'
NSF = 'https://github.com/cryptograss/arthel/blob/main/src/data/songs_and_tunes/nanny-state-fiddler.yaml'


def test_omit_on_rabbithole_is_read_and_is_nobody():
    cuts = cc.studio_cuts_from('{{Studio cut\n|record=Nanny State Fiddler\n|omit_on_rabbithole=yes\n|Dani Jaye=fiddle\n}}\n'
                               '{{Studio cut\n|record=Vowel Sounds\n|omit_on_rabbithole=No\n|Harry Clark=mandolin\n}}\n'
                               '{{Studio cut\n|record=4masks\n|blockheight=24638686\n|Kyle Tuttle=5-string banjo\n}}')
    assert [c['omit'] for c in cuts] == [True, False, False]
    assert [c['cast'] for c in cuts] == [{'Dani Jaye': 'fiddle'}, {'Harry Clark': 'mandolin'}, {'Kyle Tuttle': '5-string banjo'}]


def test_a_cut_left_off_rabbithole_is_off_its_record_and_its_card(monkeypatch):
    monkeypatch.setitem(cc.ARTHEL_TITLES, 'bank-run', 'The Morning of The Bank Run')
    nsf = 'arthel:nanny state fiddler'
    pairs = [pair('Dani Jaye', 'Cory Walker', 'track', nsf, [(BANK, '1', 'bank-run'), (NSF, '2', 'nanny-state-fiddler')]),
             pair('Dani Jaye', 'Ice Quilitz', 'track', nsf, [(BANK, '1', 'bank-run')]),
             pair('Cory Walker', 'Harry Clark', 'track', 'arthel:vowel sounds', [(BANK, '8', 'bank-run')])]
    whole = dict(song_whole(), **{nsf: {'kind': 'record', 'title': 'Nanny State Fiddler', 'date': '2026', 'artist': '',
                                        'grp': nsf, 'formats': []}})
    wiki = FakeWiki(pages={'Dani Jaye', 'Cory Walker', 'Ice Quilitz', 'Harry Clark', 'Song:The Morning of The Bank Run'},
                    cuts={'Song:The Morning of The Bank Run': [
                        {'record': 'Nanny State Fiddler', 'number': '', 'cid': '', 'recorded': '', 'omit': True,
                         'cast': {'Dani Jaye': 'fiddle', 'Cory Walker': '5-string banjo', 'Ice Quilitz': 'bass'}},
                        {'record': 'Vowel Sounds', 'number': '8', 'cid': 'QmVowelBankRun', 'recorded': '', 'omit': False,
                         'cast': {'Cory Walker': '5-string banjo', 'Harry Clark': 'mandolin'}}]})
    g = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 12, 21), None, whole, [])['graph']
    names, keys = [p[0] for p in g['people']], [m[0] for m in g['music']]
    on = {(names[a], names[b], keys[e[0]]): e[3] for a, b, evs in g['ties'] for e in evs}
    assert on[('Cory Walker', 'Dani Jaye', nsf)] == ['Nanny State Fiddler']           # its other song stays
    assert not any(k[2] == nsf and 'Ice Quilitz' in k for k in on)                     # who shared only the cut: no line by it
    assert on[('Cory Walker', 'Harry Clark', 'arthel:vowel sounds')] == ['The Morning of The Bank Run']   # the other cut stands
    assert list(g['songcast']) == ['QmVowelBankRun']                                   # no card for it, nothing to play


def test_a_cut_left_off_rabbithole_is_never_what_its_page_plays():
    class Api(cc.Wiki):
        def api(self, **q):
            text = {'Song:Bank Run': "{{Song}}\n{{Studio cut\n|record=Nanny State Fiddler\n|cid=QmLeftOffThisIsLongEnoughForARealOne\n"
                                     "|omit_on_rabbithole=yes\n}}\n{{Studio cut\n|record=Vowel Sounds\n"
                                     "|cid=QmVowelSoundsThisIsLongEnoughForOne\n}}"}
            return {'query': {'pages': [{'title': t, 'revisions': [{'slots': {'main': {'content': x}}}]} for t, x in text.items()]}}
    assert Api('https://example.test/').listens(['Song:Bank Run']) == {'Song:Bank Run': 'QmVowelSoundsThisIsLongEnoughForOne'}


def test_a_store_song_the_pages_dont_reach_has_no_songcast():
    import connectome_graph as cg
    pairs = [pair('A', 'B', 'track', 'arthel:4masks', [('u', '', 'only-in-store')])]
    credits = [('A', 'fiddle', 'arthel:4masks', 'track', 'u'), ('B', 'banjo', 'arthel:4masks', 'track', 'u')]
    g = cg.export(pairs, song_whole(), credits, lambda n: True, {}, [], '2026-11', cc.song, {}, '2026-11-15', {})
    assert 'Only In Store' not in g['songcast']                            # no page, no song node: the ties still know them
    assert g['ties']                                                       # and the credits' work is the ties


def test_a_cut_whose_record_the_store_doesnt_know_is_left_out():
    import connectome_graph as cg
    pairs = [pair('A', 'B', 'track', 'arthel:4masks', [('u', '', 'other-song')])]
    g = cg.export(pairs, song_whole(), [], lambda n: True, {}, [], '2026-11', cc.song, {}, '2026-11-15', {},
                  songcuts={'August': [{'record': 'Some Other Record', 'number': '', 'cid': '', 'recorded': '', 'cast': {'A': 'guitar'}},
                                       {'record': '4masks', 'number': '5', 'cid': 'QmCutCid', 'recorded': '', 'cast': {'A': 'guitar'}}]})
    want = g['music'].index(next(m for m in g['music'] if m[0] == 'arthel:4masks'))
    assert all( e['on'] == [want] for e in g['songcast'].values() ) and len(g['songcast']) == 1


def test_each_cut_of_a_page_carries_its_own_graph_in_the_pages_order():
    pairs = [pair('Kyle Tuttle', 'Justin Holmes', 'track', 'arthel:vowel sounds', [(AUG, '', 'barlow')])]
    whole = song_whole()
    wiki = FakeWiki(redirects={'Justin Holmes': 'Justin Myles Holmes'},
                    pages={'Justin Myles Holmes', 'Kyle Tuttle', 'Vowel Sounds', 'Song:Barlow'},
                    musicians=['Kyle Tuttle'], inst={'Kyle Tuttle': 'banjo'},
                    cuts={'Song:Barlow': [
                        {'record': 'Vowel Sounds', 'number': '6', 'cid': 'QmCutOne', 'recorded': '3 April, 2024',
                         'cast': {'Justin Holmes': 'guitar', 'Kyle Tuttle': 'banjo'}},
                        {'record': 'Vowel Sounds', 'number': '2', 'cid': 'QmCutTwo', 'recorded': '20 June, 2024',
                         'cast': {'Justin Holmes': 'guitar', 'Kyle Tuttle': 'banjo'}}]})
    result = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 15), None, whole, [])
    card = result['song_cards']['Song:Barlow']
    assert card.count('data-cut=') == 2                                          # each cut its own graph
    assert card.index('QmCutOne') < card.index('QmCutTwo')                       # in the page's own order
    assert 'track 6' in card and 'recorded 3 April, 2024' in card                # each cut named by its own facts
    g = result['graph']
    assert set(g['songcast']) == {'QmCutOne', 'QmCutTwo'}
    assert g['songcast']['QmCutOne']['recorded'] == '3 April, 2024'
    assert g['songcast']['QmCutTwo']['song'] == 'Barlow'


def test_each_cuts_card_file_is_named_as_the_php_names_it(tmp_path):
    pairs = [pair('Kyle Tuttle', 'Justin Holmes', 'track', 'arthel:vowel sounds', [(AUG, '', 'barlow')])]
    whole = song_whole()
    wiki = FakeWiki(redirects={'Justin Holmes': 'Justin Myles Holmes'},
                    pages={'Justin Myles Holmes', 'Kyle Tuttle', 'Vowel Sounds', 'Song:Barlow'},
                    musicians=['Kyle Tuttle'], inst={'Kyle Tuttle': 'banjo'},
                    cuts={'Song:Barlow': [
                        {'record': 'Vowel Sounds', 'number': '6', 'cid': 'QmCutOne', 'recorded': '',
                         'cast': {'Justin Holmes': 'guitar', 'Kyle Tuttle': 'banjo'}}]})
    result = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 15), None, whole, [])
    cc.write(result, str(tmp_path), {'today': '2026-11-15'})
    # Connectome::cutFileFor: md5( title|record|number|cid ) — the template passes the block's own params
    want = hashlib.md5("Song:Barlow|Vowel Sounds|6|QmCutOne".encode()).hexdigest() + '.html'
    assert (tmp_path / 'cards' / want).exists()
    html = (tmp_path / 'cards' / want).read_text()
    assert html.count('data-cut=') == 1                                     # one cut, its own graph


def test_a_cut_with_no_cid_keys_itself_by_its_record_and_track():
    import connectome_graph as cg

    wiki = FakeWiki(pages={'Kyle Tuttle', 'Song:August'}, musicians=['Kyle Tuttle'],
                    cuts={'Song:August': [{'record': '4masks', 'number': '5', 'cid': '',
                                           'recorded': '', 'cast': {'Kyle Tuttle': 'banjo'}}]})
    g = cg.export([], song_whole(), [], lambda n: True, {}, [], '2026-11', cc.song, {}, '2026-11-15', {},
                  songcuts={'August': [{'record': '4masks', 'number': '5', 'cid': '', 'recorded': '',
                                        'cast': {'Kyle Tuttle': 'banjo'}}]})
    assert 'QmAugCut' not in g and [k for k in g['songcast']] == ['arthel:4masks|August']  # record and song, since no cid
    assert g['songcast']['arthel:4masks|August']['song'] == 'August'


def test_a_cuts_entry_says_who_the_record_names_as_the_artist():
    import connectome_graph as cg
    whole = song_whole()
    wiki = FakeWiki(pages={'Kyle Tuttle', 'Song:August', '4masks'}, musicians=['Kyle Tuttle'],
                    record_artists={'4masks': 'Justin Myles Holmes'},
                    cuts={'Song:August': [{'record': '4masks', 'number': '5', 'cid': 'QmAugCut', 'recorded': '',
                                           'cast': {'Kyle Tuttle': 'banjo'}}]})
    g = cg.export([], song_whole(), [], lambda n: True, {}, [], '2026-11', cc.song, {}, '2026-11-15', {},
                  songcuts={'August': [{'record': '4masks', 'number': '5', 'cid': 'QmAugCut', 'recorded': '',
                                        'artist': 'Justin Myles Holmes', 'cast': {'Kyle Tuttle': 'banjo'}}]})
    names = [p[0] for p in g['people']]
    assert 'Justin Myles Holmes' in names                        # the record's artist is a node even off the cast
    assert g['songcast']['QmAugCut']['artist'] == names.index('Justin Myles Holmes')
    # and the one who made the record, though its credit is blank
    assert g['made'][[m[0] for m in g['music']].index('arthel:4masks')] == [names.index('Justin Myles Holmes')]


def test_a_cut_with_no_artist_said_carries_none():
    import connectome_graph as cg
    g = cg.export([], song_whole(), [], lambda n: True, {}, [], '2026-11', cc.song, {}, '2026-11-15', {},
                  songcuts={'August': [{'record': '4masks', 'number': '5', 'cid': 'QmAugCut', 'recorded': '',
                                        'artist': '', 'cast': {'Kyle Tuttle': 'banjo'}}]})
    assert g['songcast']['QmAugCut']['artist'] is None


def test_cryptograss_records_carry_their_pages_artist_and_art():
    # Justin, #connectome, 15 Nov 2026: a cut says whose it is; where there's an image, use it
    pairs = [pair('Kyle Tuttle', 'Justin Holmes', 'track', 'arthel:vowel sounds', [(AUG, '', 'barlow')]),
             pair('Kyle Tuttle', 'Justin Holmes', 'track', 'arthel:4masks', [(AUG, '', 'august')])]
    wiki = FakeWiki(redirects={'Justin Holmes': 'Justin Myles Holmes'},
                    pages={'Justin Myles Holmes', 'Kyle Tuttle', 'Vowel Sounds', '4masks'}, musicians=['Kyle Tuttle'],
                    record_artists={'Vowel Sounds': 'Justin Holmes', '4masks': 'Justin Myles Holmes'})
    wiki.art = {'4masks': 'Four-masks-temp.png'}
    g = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 15), None, song_whole(), [])['graph']
    music = {m[0]: m for m in g['music']}
    assert music['arthel:vowel sounds'][2] == 'Justin Myles Holmes'          # the page's artist, by the wiki's own name
    assert music['arthel:vowel sounds'][8] == ''                             # no art said
    assert music['arthel:4masks'][8] == 'Four-masks-temp.png'


def test_the_cards_paper_is_a_way_in_and_lies_under_everything_else():
    # Justin, #connectome, 15 Nov 2026: a click on whitespace opens the big graph on the picker, or the cut.
    html = cc.card('Kyle Tuttle', _store(), lambda n: True, {})
    svg = html[html.index('<svg'):]
    first = svg[svg.index('>') + 1:]
    assert first.startswith('<a class="cc-bg" href="/bacon?p=Kyle+Tuttle" aria-label="Explore Kyle Tuttle in the connectome"><rect ')
    assert svg.count('class="cc-bg"') == 1 and svg.index('cc-bg') < svg.index('<line')        # under every line and dot
    cut = cc.song_cut(song_whole(), {}, {'4masks': '/wiki/4masks'}, 'arthel:4masks')
    song = cc.song_card('<b>Silver 44</b>', cut, [('Kyle Tuttle', 'banjo'), ('Molly Tuttle', '')], _store(), lambda n: True, {})
    svg = song[song.index('<svg'):]
    assert svg[svg.index('>') + 1:].startswith('<a class="cc-bg" href="/bacon?')
    assert 'aria-label="Explore &lt;b&gt;Silver 44&lt;/b&gt; in the connectome"' in svg and '<b>' not in song


def test_a_pickers_picture_is_the_one_their_page_gives():
    # Justin, #connectome, 15 Nov 2026: a profile pic in the graph instead of the icon, where the object has one.
    find = lambda text: (cc.PORTRAIT.search(text) or [None, None])[1]
    assert find('{{MusicianInfo\n|image=Kyle Tuttle under the lights.jpg\n|does1=Has a band.\n}}').strip() == 'Kyle Tuttle under the lights.jpg'
    assert find('{{ musicianInfo | does1=x | image = File:A B.png }}').strip() == 'A B.png'
    assert find('{{MusicianInfo|does1=no picture given}}') is None
    assert find('{{MusicianInfo|image=|does1=x}}') is None                    # given empty: none
    assert find('[[File:Loose thumb.jpg|thumb]] {{MusicianInfo|does1=x}}') is None      # a loose thumb is not the page's say
    assert find('{{Other|image=Not theirs.jpg}} {{MusicianInfo|does1=x}}') is None


def test_the_graph_carries_a_picture_only_for_those_whose_page_gives_one(tmp_path):
    pairs = [pair('Kyle Tuttle', 'Justin Holmes', 'track', 'arthel:4masks', [('u', '', 'silver-44')]),
             pair('Kyle Tuttle', 'Molly Tuttle', 'show', 'lma:show1')]
    whole = {'arthel:4masks': {'kind': 'record', 'title': '4masks', 'date': '', 'artist': '', 'grp': 'arthel:4masks', 'formats': []},
             'lma:show1': {'kind': 'show', 'title': 'Kyle Live', 'date': '2025-07-05', 'artist': 'Sam Grisman Project',
                           'grp': 'lma:show1', 'formats': []}}
    wiki = FakeWiki(redirects={'Justin Holmes': 'Justin Myles Holmes'}, pages={'Justin Myles Holmes', 'Kyle Tuttle'},
                    musicians=['Kyle Tuttle', 'Justin Myles Holmes'], inst={'Kyle Tuttle': 'banjo'})
    wiki.pics = {'Kyle Tuttle': 'Kyle <b>.jpg'}
    result = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 15), None, whole, [])
    people = {p[0]: p for p in result['graph']['people']}
    assert people['Kyle Tuttle'] == ['Kyle Tuttle', 1, 'banjo', 'Kyle <b>.jpg']     # as the page wrote it: the page escapes it
    assert len(people) > 2 and all(len(p) == 3 for n, p in people.items() if n != 'Kyle Tuttle')    # nobody else gets one


def test_short_names_are_what_the_page_gives_and_nothing_made_up():
    # Justin, #connectome, 4 Dec 2026, 02:54Z: "a system for determining short names, defined on the picker's page"
    page = '{{MusicianInfo\n|name=Justin Myles Holmes\n|does1=plays with {{musician|Jake Stargel}}\n|short_names=Justin Holmes; JM Holmes; JMH\n|scene=St. Pete\n}}'
    assert cc.short_names(page, 'Justin Myles Holmes') == ['Justin Holmes', 'JM Holmes', 'JMH']
    assert cc.short_names('{{MusicianInfo|short_names=Doc, Doc W.}}') == ['Doc', 'Doc W.']                # commas, where no semicolon
    assert cc.short_names('{{MusicianInfo|short_names=Watson, Doc; Doc}}') == ['Watson, Doc', 'Doc']      # a comma inside a name
    assert cc.short_names('{{MusicianInfo|short_names= Doc ;; Doc ; Doc Watson}}', 'Doc Watson') == ['Doc']   # none twice, not the page's own
    assert cc.short_names('{{MusicianInfo\n|name=Mary Chapin Carpenter\n}}') == []                       # nobody guessed
    assert cc.short_names('') == [] and cc.short_names(None) == []


def test_a_pickers_short_names_reach_the_graph_after_their_picture():
    pairs = [pair('Kyle Tuttle', 'Justin Holmes', 'track', 'arthel:4masks', [('u', '', 'silver-44')]),
             pair('Kyle Tuttle', 'Molly Tuttle', 'show', 'lma:show1')]
    whole = {'arthel:4masks': {'kind': 'record', 'title': '4masks', 'date': '', 'artist': '', 'grp': 'arthel:4masks', 'formats': []},
             'lma:show1': {'kind': 'show', 'title': 'Kyle Live', 'date': '2025-07-05', 'artist': 'Sam Grisman Project',
                           'grp': 'lma:show1', 'formats': []}}
    wiki = FakeWiki(redirects={'Justin Holmes': 'Justin Myles Holmes'}, pages={'Justin Myles Holmes', 'Kyle Tuttle', 'Molly Tuttle'},
                    musicians=['Kyle Tuttle', 'Justin Myles Holmes', 'Molly Tuttle'], inst={'Kyle Tuttle': 'banjo'})
    wiki.pics = {'Kyle Tuttle': 'Kyle.jpg', 'Molly Tuttle': 'Molly.jpg'}
    wiki.short_names = lambda titles: {'Justin Myles Holmes': ['Justin Holmes', 'JMH'], 'Molly Tuttle': ['Molly']}
    people = {p[0]: p for p in cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 12, 4), None, whole, [])['graph']['people']}
    assert people['Justin Myles Holmes'] == ['Justin Myles Holmes', 1, '', '', ['Justin Holmes', 'JMH']]   # no picture: its place kept
    assert people['Molly Tuttle'] == ['Molly Tuttle', 1, '', 'Molly.jpg', ['Molly']]
    assert people['Kyle Tuttle'] == ['Kyle Tuttle', 1, 'banjo', 'Kyle.jpg']                                # none given: as before


def test_a_song_pages_writers_are_its_composer_as_written():
    assert cc.writers_from('{{Song\n|status=proposed\n|composer=Justin Holmes\n}}') == ['Justin Holmes']
    assert cc.writers_from('{{Song|composer=[[Bill Monroe|Monroe]] and Lester Flatt, Earl Scruggs}}') == \
        ['Bill Monroe', 'Lester Flatt', 'Earl Scruggs']
    assert cc.writers_from('{{Song\n|traditional=yes\n}}') == []                      # nobody guessed
    assert cc.writers_from('{{Studio cut\n|composer=Somebody\n}}') == []              # only the Song block says


def test_a_cuts_writers_are_those_of_them_on_the_cut():
    # Justin, #connectome, 15 Nov 2026, 07:29Z: the song writer, if they're on the track
    import connectome_graph as cg
    g = cg.export([], song_whole(), [], lambda n: True, {}, [], '2026-11', cc.song, {}, '2026-11-15', {},
                  songcuts={'August': [{'record': '4masks', 'number': '5', 'cid': 'QmAugCut', 'recorded': '',
                                        'artist': 'Justin Myles Holmes',
                                        'writers': ['Kyle Tuttle', 'Justin Myles Holmes', 'Nobody Here'],   # Justin: not on it
                                        'cast': {'Kyle Tuttle': 'banjo', 'Harry Clark': 'mandolin'}}]})
    names = [p[0] for p in g['people']]
    assert g['songcast']['QmAugCut']['writers'] == [names.index('Kyle Tuttle')]
    g = cg.export([], song_whole(), [], lambda n: True, {}, [], '2026-11', cc.song, {}, '2026-11-15', {},
                  songcuts={'August': [{'record': '4masks', 'number': '5', 'cid': 'QmAugCut', 'recorded': '',
                                        'artist': '', 'cast': {'Kyle Tuttle': 'banjo'}}]})
    assert g['songcast']['QmAugCut']['writers'] == []


def test_a_cuts_writer_comes_through_the_build_by_the_wikis_own_name():
    # the page writes "Justin Holmes"; the wiki redirects it, and the graph knows him by his page
    pairs = [pair('Kyle Tuttle', 'Justin Holmes', 'track', 'arthel:vowel sounds', [(AUG, '', 'barlow')])]
    wiki = FakeWiki(redirects={'Justin Holmes': 'Justin Myles Holmes'},
                    pages={'Justin Myles Holmes', 'Kyle Tuttle', 'Vowel Sounds', 'Song:Barlow'},
                    musicians=['Kyle Tuttle'], inst={'Kyle Tuttle': 'banjo'},
                    cuts={'Song:Barlow': [
                        {'record': 'Vowel Sounds', 'number': '6', 'cid': 'QmCutOne', 'recorded': '', 'writers': ['Justin Holmes'],
                         'cast': {'Justin Holmes': 'guitar', 'Kyle Tuttle': 'banjo'}}]})
    g = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 15), None, song_whole(), [])['graph']
    names = [p[0] for p in g['people']]
    assert g['songcast']['QmCutOne']['writers'] == [names.index('Justin Myles Holmes')]


def test_a_chartifact_belongs_to_the_cut_it_names_or_the_page_s_only_cut():
    one = ("{{Studio cut\n|record=4masks\n|cid=QmA\n|Harry Clark=mandolin\n}}\n"
           "{{Chartifact\n|section=third A part\n|picker= Harry Clark\n|kind= break\n|instrument= mandolin\n}}\n"
           "{{Chartifact\n|section= second B part \n|kind=break\n|picker=Kyle Tuttle\n|instrument=5-string banjo\n|cut=QmB\n}}\n"
           "{{Chartifact\n|section=tag\n|instrument=fiddle\n}}\n")
    cuts = cc.studio_cuts_from(one)
    assert cc.chartifacts_from(one, cuts) == {"QmA": [["third A part", "break", "Harry Clark", "mandolin"]],
                                               "QmB": [["second B part", "break", "Kyle Tuttle", "5-string banjo"]]}
    two = one.replace("{{Chartifact", "{{Studio cut\n|record=Other\n|cid=QmC\n}}\n{{Chartifact", 1)
    # two cuts on the page: one naming no cut is no cut's
    assert cc.chartifacts_from(two, cc.studio_cuts_from(two)) == {"QmB": [["second B part", "break", "Kyle Tuttle", "5-string banjo"]]}


# ---- who wrote a song: its card says "by" them or "traditional" (Justin, #connectome, 23 Nov 2026, 18:30Z) ----

def test_a_songs_authors_are_its_composer_or_the_tradition():
    assert cc.authors_from('{{Song\n|composer=Justin Holmes\n}}') == ['Justin Holmes']
    assert cc.authors_from('{{Song\n|status=proposed\n|traditional=yes\n}}') == 'traditional'
    assert cc.authors_from('{{Song|traditional = Yes}}') == 'traditional'
    assert cc.authors_from('{{Song\n|composer=Justin Holmes\n|traditional=yes\n}}') == ['Justin Holmes']   # as the template shows it
    assert cc.authors_from('{{Song\n|status=proposed\n}}') is None                                         # nobody guessed
    assert cc.authors_from('{{Song\n|traditional=\n}}') is None
    assert cc.authors_from('Traditional, says the prose. {{Song}}') is None


def test_song_authors_are_read_off_every_page_with_a_song_block():
    class Api(cc.Wiki):
        def api(self, **q):
            if q.get('list') == 'embeddedin':
                assert q['eititle'] == 'Template:Song'
                return {'query': {'embeddedin': [{'title': 'Song:August'}, {'title': 'Song:Drowsy Maggie'}, {'title': 'Song:Victory'}]}}
            text = {'Song:August': '{{Song\n|composer=Justin Holmes\n}}', 'Song:Drowsy Maggie': '{{Song\n|traditional=yes\n}}',
                    'Song:Victory': '{{Song\n|status=proposed\n}}'}
            return {'query': {'pages': [{'title': t, 'revisions': [{'slots': {'main': {'content': x}}}]} for t, x in text.items()]}}

    assert Api('https://example.test/').song_authors() == {'August': ['Justin Holmes'], 'Drowsy Maggie': 'traditional'}


def test_a_song_page_says_whose_song_it_is():
    # Justin, #connectome, 23 Dec 2026, 23:45Z: original= on the Song page
    assert cc.original_from('{{Song\n|status=proposed\n|composer=Jerry Garcia, Robert Hunter\n|original=Grateful Dead\n}}') == ['Grateful Dead']
    assert cc.original_from('{{Song|original=[[Flatt & Scruggs|Flatt and Scruggs]]|also=Foggy, The Breakdown}}') == \
        ['Flatt & Scruggs', 'Foggy', 'The Breakdown']
    assert cc.original_from('{{Song\n|original=\n|also=Other\n}}') is None                       # nobody guessed
    assert cc.original_from('{{Studio cut\n|original=Somebody\n}}') is None

    class Api(cc.Wiki):
        def api(self, **q):
            if q.get('list') == 'embeddedin':
                return {'query': {'embeddedin': [{'title': 'Song:Loser'}, {'title': 'Song:August'}]}}
            text = {'Song:Loser': '{{Song|original=Grateful Dead}}', 'Song:August': '{{Song|composer=Justin Holmes}}'}
            return {'query': {'pages': [{'title': t, 'revisions': [{'slots': {'main': {'content': x}}}]} for t, x in text.items()]}}

    wiki = Api('https://example.test/')
    assert wiki.song_originals() == {'Loser': ['Grateful Dead']}
    assert wiki.song_authors() == {'August': ['Justin Holmes']}


def test_the_graph_carries_the_authors_of_the_songs_it_names():
    pairs = [pair('Kyle Tuttle', 'Justin Holmes', 'track', 'arthel:4masks', [('u', '', 'august'), ('u', '', 'barlows-jig')])]
    whole = {'arthel:4masks': {'kind': 'record', 'title': '4masks', 'date': '', 'artist': '', 'grp': 'arthel:4masks', 'formats': []}}
    wiki = FakeWiki(pages={'Kyle Tuttle', '4masks'}, musicians=['Kyle Tuttle'])
    wiki.song_authors = lambda: {'August': ['Justin Holmes'], "Barlow's Jig": ['Justin Holmes'], 'Elsewhere': 'traditional'}
    wiki.song_originals = lambda: {'Loser': ['Grateful Dead']}
    g = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 13), None, whole, [])['graph']
    named = {s for _, _, ev in g['ties'] for e in ev for s in e[3]}
    assert named == {'August', 'Barlows Jig'}
    assert g['originals'] == {'Loser': ['Grateful Dead']}                                    # every one: a tape's songs are on no graph
    assert g['authors'] == {'August': ['Justin Holmes'], 'Barlows Jig': ['Justin Holmes']}   # by the graph's own spelling; Elsewhere isn't in it


def test_the_graph_says_which_venues_and_acts_have_a_page():
    pairs = [pair('Kyle Tuttle', 'Sam Leslie', 'show', 'wiki:Show:K')]
    whole = {'wiki:Show:K': {'kind': 'show', 'title': 'Show:K', 'date': 'block 1', 'artist': 'Kyle Tuttle', 'grp': 'wiki:Show:K',
                             'formats': [], 'venue': "Dee's Country Cocktail Lounge", 'city': '', 'poster': '',
                             'bands': [{'title': '', 'members': ['Kyle Tuttle', 'Sam Leslie']}]}}
    wiki = FakeWiki(pages={'Kyle Tuttle', 'Sam Leslie', "Dee's Country Cocktail Lounge"}, musicians=['Kyle Tuttle'])
    credits = [('Kyle Tuttle', '', 'wiki:Show:K', 'show', 'u'), ('Sam Leslie', 'bass', 'wiki:Show:K', 'show', 'u')]
    g = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 26), None, whole, credits)['graph']
    names = [p[0] for p in g['people']]
    k = [i for i, m in enumerate(g['music']) if m[0] == 'wiki:Show:K'][0]
    assert g['acts'][str(k)] == [['Kyle Tuttle', [names.index('Kyle Tuttle'), names.index('Sam Leslie')], names.index('Kyle Tuttle')]]
    assert "Dee's Country Cocktail Lounge" in g['wikipages'] and 'Kyle Tuttle' in g['wikipages']


# ---- a show page's own card (Justin, #connectome, 26 Nov 2026, 02:15Z: "The show page itself needs to have the bacon
# graph SVG embedded and clickable") ----

def show_build(bands, artist='Kyle Tuttle', venue="Dee's Country Cocktail Lounge", poster='', also='lma:KT1',
               formats=('archive.org collection: etree',)):
    """A store with one show page (Show:K) and a tape two of its pickers are also on, with a third who wasn't at the show.
    also, formats: what that other thing is, for a line of another kind (a tape off etree, a record on Discogs)."""
    stage = [n for b in bands for n in b['members']]
    kind = 'show' if also.startswith('lma:') else 'record'
    pairs = [pair(a, b, 'show', 'wiki:Show:K') for i, a in enumerate(stage) for b in stage[i + 1:]]
    pairs += [pair('Kyle Tuttle', 'Dominick Leslie', kind, also), pair('Kyle Tuttle', 'Billy Strings', kind, also),
              pair('Dominick Leslie', 'Billy Strings', kind, also)]
    whole = {'wiki:Show:K': {'kind': 'show', 'title': 'Show:K', 'date': 'block 26482267', 'artist': artist, 'grp': 'wiki:Show:K',
                             'formats': [], 'venue': venue, 'city': '', 'poster': poster, 'bands': bands},
             also: {'kind': kind, 'title': 'Kyle Tuttle Live at Aisle 5', 'date': '2024-02-18', 'artist': 'Kyle Tuttle',
                    'grp': also, 'formats': list(formats), 'venue': 'Aisle 5', 'city': '', 'poster': ''}}
    credits = [(n, 'bass' if n == 'Sam Leslie' else '', 'wiki:Show:K', 'show', 'u') for n in stage] + \
              [(n, '', also, kind, 'v') for n in ('Kyle Tuttle', 'Dominick Leslie', 'Billy Strings')]
    targets = dict(TARGETS, **{t: (d['title'], d['date'], d['artist']) for t, d in whole.items()})
    wiki = FakeWiki(pages={'Kyle Tuttle', 'Sam Leslie', 'Billy Strings', venue, 'Light the Wire'}, musicians=['Kyle Tuttle'])
    return cc.build(pairs, targets, {**GROUPS, 'wiki:Show:K': 'wiki:Show:K', also: also}, wiki, date(2026, 11, 26),
                    None, whole, credits)


def test_a_show_page_gets_its_shows_graph_its_stage_and_nobody_else():
    res = show_build([{'title': '', 'members': ['Kyle Tuttle', 'Geoff Saunders', 'Dominick Leslie', 'Sam Leslie']}])
    html = res['show_cards']['Show:K']
    assert html.startswith('<div class="connectome-card"')                    # Connectome::OPENING, or the wiki drops it
    assert cc.card_file('Show:K') == hashlib.md5(b'Show:K').hexdigest() + '.html'
    for n in ('Kyle Tuttle', 'Geoff Saunders', 'Dominick Leslie', 'Sam Leslie'):
        assert 'href="/bacon?p=' + urllib.parse.quote_plus(n) + '"' in html     # each of the stage is a way to them
    assert 'Billy Strings' not in html                                         # two hops out: not here
    assert 'href="/bacon?m=wiki%3AShow%3AK"' in html                          # the show, and the paper, to the show's view
    assert "Dee&#x27;s Country Cocktail Lounge" in html and 'href="/wiki/Dee%27s_Country_Cocktail_Lounge"' in html
    assert '>bass</text>' in html                                               # what they played, where the page says
    assert 'and with Kyle Tuttle elsewhere: Kyle Tuttle, 2024' in html          # their spoke says what else they share (a note is cut to the card)
    assert '>2026</text>' in html                                               # the night by its year, not its block
    assert 'billed to Kyle Tuttle' in html


def test_a_show_with_two_bands_marks_each_and_links_one_with_a_page():
    res = show_build([{'title': 'BKH & JC', 'members': ['Kyle Tuttle', 'Dominick Leslie']},
                      {'title': 'Light the Wire', 'members': ['Geoff Saunders', 'Sam Leslie']}], artist='BKH & JC',
                     poster='Whole thing.jpg')
    html = res['show_cards']['Show:K']
    assert 'BKH &amp; JC' in html and 'Light the Wire' in html
    assert 'href="/wiki/Light_the_Wire"' in html                              # a band with a page is a way to it
    assert 'billed to BKH &amp; JC, then Light the Wire' in html
    # no leader: BKH & JC names nobody on stage, so Kyle stands on the ring like the rest
    assert html.count('href="/bacon?p=Kyle+Tuttle"') >= 1


def test_a_show_is_drawn_in_the_colours_the_big_graph_gives_a_show():
    # Its spokes and its lines are nights: a Permanent one green, never the gold of a Permanent track (Justin, 28 Nov).
    html = show_build([{'title': '', 'members': ['Kyle Tuttle', 'Geoff Saunders', 'Dominick Leslie']}])['show_cards']['Show:K']
    drawing = html[:html.index('</svg>')]
    assert f'stroke="{cc.GREEN}"' in drawing and f'stroke="{cc.GOLD}"' not in drawing


def test_a_night_by_arthels_key_still_gives_its_show_page_a_card_and_answers_to_the_pages_key(tmp_path):
    # connectome_store.one_night: the page and arthel's file are one night, by arthel's key; the page's card is that night's
    night = 'arthel:show:0-25254342'
    two = ('Kyle Tuttle', 'Dominick Leslie')
    whole = {night: {'kind': 'show', 'title': 'Justin Holmes at The Bundy Museum', 'date': 'block 25254342', 'artist': 'Kyle Tuttle',
                     'grp': night, 'formats': ['show page: Show:JustinHolmes-25254342'], 'venue': 'The Bundy Museum', 'city': '',
                     'poster': '', 'bands': [{'title': '', 'members': list(two)}]}}
    res = cc.build([pair(*two, 'show', night)], dict(TARGETS, **{night: ('Justin Holmes at The Bundy Museum', 'block 25254342', 'Kyle Tuttle')}),
                   {**GROUPS, night: night}, FakeWiki(pages={'Kyle Tuttle'}, musicians=['Kyle Tuttle']), date(2026, 12, 27), None, whole,
                   [(n, '', night, 'show', 'u') for n in two])
    graph = res['graph']
    mi = [m[0] for m in graph['music']].index(night)
    assert graph['aka'] == {'wiki:Show:JustinHolmes-25254342': mi}
    html = res['show_cards']['Show:JustinHolmes-25254342']                    # what Template:Show asks {{#connectome:}} for
    assert list(res['show_cards']) == ['Show:JustinHolmes-25254342']
    assert 'href="/bacon?m=arthel%3Ashow%3A0-25254342"' in html and 'wiki%3AShow' not in html     # its links go by the night's key
    for n in two:
        assert 'href="/bacon?p=' + urllib.parse.quote_plus(n) + '"' in html
    cc.write(res, str(tmp_path), {})
    cards = card_store.Cards(str(tmp_path / 'cards.sqlite'))
    by_page, by_night = cards.html('wiki:Show:JustinHolmes-25254342'), cards.html(night)
    assert by_night and by_page == by_night.replace(f'data-show="{night}"', 'data-show="wiki:Show:JustinHolmes-25254342"')
    assert cards.html('wiki:Show:Nobody-1') is None
    # a store written before a night had two keys has no such table: the page's key finds nothing, and nothing breaks
    old = sqlite3.connect(str(tmp_path / 'cards.sqlite'))
    old.execute('DROP TABLE aka')
    old.commit()
    old.close()
    cards = card_store.Cards(str(tmp_path / 'cards.sqlite'))
    assert cards.html('wiki:Show:JustinHolmes-25254342') is None and cards.html(night) == by_night


def test_a_card_drawn_from_the_file_is_the_card_drawn_in_a_build(tmp_path):
    # card_store.py: a show's, a record's and a picker's, with nothing in memory but what the file is asked for.
    three = ('Kyle Tuttle', 'Dominick Leslie', 'Billy Strings')
    pairs = [pair(a, b, 'record', 'discogs:9') for i, a in enumerate(three) for b in three[i + 1:]] + \
        [pair('Kyle Tuttle', 'Dominick Leslie', 'show', 'wiki:Show:K'), pair('Kyle Tuttle', 'Dominick Leslie', 'track', 'discogs:9')]
    whole = {'wiki:Show:K': {'kind': 'show', 'title': 'Show:K', 'date': '2026', 'artist': 'Kyle Tuttle', 'grp': 'wiki:Show:K', 'formats': []},
             'discogs:9': {'kind': 'record', 'title': 'Kyle Tuttle Live at Aisle 5', 'date': '2024-02-18', 'artist': 'Kyle Tuttle', 'grp': 'discogs:9', 'formats': []}}
    res = cc.build(pairs, dict(TARGETS, **{t: (d['title'], d['date'], d['artist']) for t, d in whole.items()}),
                   {**GROUPS, **{t: t for t in whole}}, FakeWiki(pages={'Kyle Tuttle'}, musicians=['Kyle Tuttle']), date(2026, 12, 24), None, whole,
                   [(n, '', 'discogs:9', 'release', 'v') for n in three] + [(n, '', 'wiki:Show:K', 'show', 'u') for n in three[:2]])
    cc.write(res, str(tmp_path), {})
    cards = card_store.Cards(str(tmp_path / 'cards.sqlite'))
    assert cards.html('p:Kyle Tuttle') == res['cards']['Kyle Tuttle'] and cards.html('p:Dominick Leslie') == res['search_cards']['Dominick Leslie']
    assert cards.html('p:Billy Strings') is None                               # on a record with them, and played with nobody
    assert cards.html('p:kyle tuttle') == cards.html('p:Kyle Tuttle')         # however a link spells them
    assert cards.html('wiki:Show:K') == res['show_cards']['Show:K'].replace('data-show="Show:K"', 'data-show="wiki:Show:K"')
    graph = res['graph']
    mi = [m[0] for m in graph['music']].index('discogs:9')
    html = cards.html('discogs:9')
    assert html == cc.show_card('discogs:9', mi, graph, res['store'], lambda n: n in res['exists'], res['icons'])
    assert cc.DISC in html and cc.TICKET not in html                           # a record, marked as one
    assert '>Kyle Tuttle Live at Aisle 5</text>' in html and '>Kyle Tuttle · 2024</text>' in html
    for n in three:
        assert f'>{n}</text>' in html
    for none in ('p:Nobody', 'discogs:10', '', 'p:', "p:' OR 1=1 --"):
        assert cards.html(none) is None


def test_a_stage_too_big_to_name_names_those_with_a_page_first():
    many = [f'Picker {i:02d}' for i in range(20)] + ['Zed Pagely']
    pairs = [pair(a, b, 'record', 'discogs:9') for i, a in enumerate(many) for b in many[i + 1:]]
    whole = {'discogs:9': {'kind': 'record', 'title': 'Everybody', 'date': '2024', 'artist': 'Various', 'grp': 'discogs:9', 'formats': []}}
    res = cc.build(pairs, dict(TARGETS, **{'discogs:9': ('Everybody', '2024', 'Various')}), {**GROUPS, 'discogs:9': 'discogs:9'},
                   FakeWiki(pages={'Zed Pagely'}, musicians=['Kyle Tuttle']), date(2026, 12, 24), None, whole,
                   [(n, '', 'discogs:9', 'release', 'v') for n in many])
    html = cc.show_card('discogs:9', [m[0] for m in res['graph']['music']].index('discogs:9'), res['graph'], res['store'],
                        lambda n: n in res['exists'], res['icons'])
    assert '>Zed Pagely</text>' in html and '(5 more not named)' in html


def test_what_a_picker_played_is_said_whole_as_far_as_it_fits():
    assert cc.first_of('Percussion; Shaker; Tambourine', 40) == 'Percussion; Shaker; Tambourine'
    assert cc.first_of('Percussion; Shaker; Tambourine', 20) == 'Percussion; Shaker…'
    assert cc.first_of('Acoustic Guitar; Fiddle', 18) == 'Acoustic Guitar…'
    assert cc.first_of('An instrument of very many words', 12) == 'An instrume…' and cc.first_of('', 12) == ''


def test_seats_keep_their_order_and_room():
    a = cc.seat_angles([180, 180, 180], 40, 110, 320)
    assert a == sorted(a) and min(b - a_ for a_, b in zip(a, a[1:])) >= 40 - 1e-9 and all(110 <= x < 430 for x in a)
    many = cc.seat_angles([180] * 8 + [0] * 8, 20, 110, 320)
    assert all(110 + 10 - 1e-9 <= x <= 430 - 10 + 1e-9 for x in many)
    assert cc.year_of('block 26482267') == '2026' and cc.year_of('block 18773279') == '2023' and cc.year_of('3 April, 2024') == '2024'


def test_a_band_named_in_a_source_is_the_band_and_never_a_picker():
    pairs = [pair('Kyle Tuttle', 'Della Mae', 'show', 'lma:show1'), pair('Kyle Tuttle', 'Molly Tuttle', 'show', 'lma:show1'),
             pair('Della Mae', 'Molly Tuttle', 'show', 'lma:show1'), pair('Kyle Tuttle', 'The Dellas', 'record', 'discogs:1'),
             pair('Kyle Tuttle', 'Molly Tuttle', 'track', 'arthel:4masks', [('u', '', 'silver-44')])]
    whole = {'lma:show1': {'kind': 'show', 'title': 'Kyle Live', 'date': '2025-07-05', 'artist': 'Sam Grisman Project',
                           'grp': 'lma:show1', 'formats': []},
             'discogs:1': {'kind': 'record', 'title': 'Some Record', 'date': '2015', 'artist': 'Somebody', 'grp': 'discogs:1',
                           'formats': []},
             'arthel:4masks': {'kind': 'record', 'title': '4masks', 'date': '', 'artist': '', 'grp': 'arthel:4masks', 'formats': []}}
    credits = [('Kyle Tuttle', 'banjo', 'lma:show1', 'show', 'u'), ('Molly Tuttle', 'guitar', 'lma:show1', 'show', 'u'),
               ('della mae', '', 'lma:show1', 'show', 'u'), ('The Dellas', '', 'discogs:1', 'release', 'v'),
               ('Della Mae', '', 'arthel:4masks', 'none', 'w')]      # named there, and not as playing ("a Della Mae cover")
    wiki = FakeWiki(redirects={'The Dellas': 'Della Mae', 'Kimber': 'Kimber Ludiker'},
                    pages={'Kyle Tuttle', 'Molly Tuttle', 'Della Mae', 'Kimber Ludiker'}, musicians=['Kyle Tuttle'])
    bands = [{'band': 'Della Mae', 'kind': 'regular', 'leader': '', 'offshoot_of': '', 'billed_as': ['della mae'],
              'stints': [{'name': 'Kimber', 'plays': 'fiddle', 'from': '', 'until': ''}]}]
    result = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 27), None, whole, credits, bands)
    g = result['graph']
    names = [p[0] for p in g['people']]
    assert names == ['Kimber Ludiker', 'Kyle Tuttle', 'Molly Tuttle']       # the band is out; its member is in, by her page's name
    assert [(names[a], names[b]) for a, b, _ in g['ties']] == [('Kyle Tuttle', 'Molly Tuttle')]
    music = [m[0] for m in g['music']]
    assert 'presumed' not in g          # named on Sam Grisman Project's night, not billed: nothing of it presumed
    # where a source names it: the show. Not the record nobody else here is on, nor where it is named and not playing
    assert 'arthel:4masks' in music and 'discogs:1' not in music
    assert g['bands'] == [['Della Mae', 'regular', -1, '', ['della mae'], [[0, 'fiddle', '', '']], [music.index('lma:show1')], []]]   # one member: no era
    assert 'Della Mae' not in result['cards']['Kyle Tuttle']                # nor on anybody's card
    before = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 27), None, whole, credits)['graph']
    assert 'Della Mae' in [p[0] for p in before['people']] and 'bands' not in before    # with no band page, as it was


def test_the_bands_are_read_back_from_the_store_and_an_older_store_has_none(tmp_path):
    import sqlite3
    import connectome_store
    bands = [{'band': 'The Band', 'kind': 'regular', 'leader': 'Ann', 'offshoot_of': '', 'billed_as': ['Band', 'Them'],
              'stints': [{'name': 'Ann', 'plays': 'fiddle', 'from': '2015', 'until': '', 'source': 'u', 'checked': '2026-11-27'},
                         {'name': 'Bob', 'plays': 'bass', 'from': '', 'until': '2019-03'}]}]
    connectome_store.to_sqlite([], str(tmp_path / 'c.sqlite'), bands).close()
    assert cc.load_bands(str(tmp_path / 'c.sqlite')) == [
        {'band': 'The Band', 'kind': 'regular', 'leader': 'Ann', 'offshoot_of': '', 'billed_as': ['Band', 'Them'],
         'stints': [{'name': 'Ann', 'plays': 'fiddle', 'from': '2015', 'until': ''},
                    {'name': 'Bob', 'plays': 'bass', 'from': '', 'until': '2019-03'}]}]
    sqlite3.connect(str(tmp_path / 'old.sqlite')).execute('CREATE TABLE targets (id TEXT)').connection.commit()
    assert cc.load_bands(str(tmp_path / 'old.sqlite')) == []


def test_a_band_billed_as_its_leader_leaves_the_leader_a_picker():
    pairs = [pair('Billy Strings', 'Jarrod Walker', 'show', 'lma:show1'), pair('Billy Strings Band', 'Jarrod Walker', 'show', 'lma:show1')]
    whole = {'lma:show1': {'kind': 'show', 'title': 'Live', 'date': '2025-07-05', 'artist': 'Billy Strings', 'grp': 'lma:show1',
                           'formats': []}}
    credits = [('Billy Strings', 'guitar', 'lma:show1', 'show', 'u'), ('Jarrod Walker', 'mandolin', 'lma:show1', 'show', 'u')]
    wiki = FakeWiki(pages={'Billy Strings', 'Jarrod Walker', 'Billy Strings (band)'})
    bands = [{'band': 'Billy Strings (band)', 'kind': 'regular', 'leader': 'Billy Strings', 'offshoot_of': '',
              'billed_as': ['Billy Strings', 'Billy Strings Band'], 'stints': [{'name': 'Jarrod Walker', 'plays': 'mandolin', 'from': '', 'until': ''}]}]
    g = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 11, 27), None, whole, credits, bands)['graph']
    names = [p[0] for p in g['people']]
    assert names == ['Billy Strings', 'Jarrod Walker']                      # the leader stays; "Billy Strings Band" is the band
    assert g['bands'][0][:3] == ['Billy Strings (band)', 'regular', 0]
    assert [(names[a], names[b]) for a, b, _ in g['ties']] == [('Billy Strings', 'Jarrod Walker')]


def test_a_pieces_own_picture_is_an_address_or_for_a_show_a_file_the_wiki_has():
    sleeve = 'https://pickipedia.xyz/assets/connectome/covers/siris_arc_324703.jpg'
    assert cc.poster_art({'kind': 'record', 'poster': sleeve}) == sleeve                 # a Folkways sleeve, our copy
    assert cc.poster_art({'kind': 'show', 'poster': 'https://iiif.archive.org/x.jpg'}) == 'https://iiif.archive.org/x.jpg'
    assert cc.poster_art({'kind': 'show', 'poster': 'Whole thing.jpg'}, {'Whole thing.jpg'}) == 'Whole thing.jpg'
    assert cc.poster_art({'kind': 'show', 'poster': 'Not there.jpg'}, {'Whole thing.jpg'}) == ''
    assert cc.poster_art({'kind': 'record', 'poster': 'Whole thing.jpg'}, {'Whole thing.jpg'}) == ''     # a record's file is its page's to name
    assert cc.poster_art({'kind': 'record'}) == ''


def test_a_sleeve_goes_to_the_graph_with_its_shape_and_folkways_notes():
    import connectome_graph as cg
    ours = 'https://pickipedia.xyz/assets/connectome/covers/siris_arc_324703.jpg'
    notes = 'https://folkways-media.si.edu/docs/folkways/artwork/FW02426.pdf'
    back = {'w': 400, 'h': 400}
    targets = {'a': {'kind': 'record', 'poster': ours, 'art': ours, 'sleeve': {'w': 400, 'h': 400, 'notes': notes, 'back': back, 'art': 'folkways', 'mbid': ''}},
               'b': {'kind': 'record', 'poster': ours, 'art': ours, 'sleeve': {'w': 270, 'h': 238, 'notes': '', 'back': None, 'art': 'caa', 'mbid': '9cdd3833'}},
               'c': {'kind': 'record', 'poster': ours, 'art': 'Its own cover.jpg', 'sleeve': {'w': 270, 'h': 238, 'notes': ''}},
               'd': {'kind': 'show', 'poster': 'https://iiif.archive.org/x.jpg', 'art': 'https://iiif.archive.org/x.jpg', 'sleeve': None}}
    assert cg.sleeves_of(targets, ['d', 'a', 'gone', 'b', 'c']) == {
        '1': [400, 400, notes, 400, 400, 'folkways', ''], '3': [270, 238, '', 0, 0, 'caa', '9cdd3833']}


def cards_of_every_kind():
    """Cards as this file's other tests render them, one or more of each kind and a line on each kind of ground."""
    targets = dict(TARGETS, **{'discogs:2': ('Looser', '2016', 'Else'), 'lma:show2': ('Off Etree', '2024-01-01', 'A Band')})
    pairs = [pair('K', 'Tape', 'show', 'lma:show1'), pair('K', 'Disc', 'track', 'discogs:1', [('u', '1', 'Song')]),
             pair('K', 'Unknown', 'track', 'discogs:2', [('u', '1', 'Other')]),
             pair('K', 'Cut', 'track', 'arthel:4masks', [('u', '', 'silver-44')]), pair('K', 'Loose', 'show', 'lma:show2')]
    tiers = {'lma:show1': 2, 'discogs:1': 1, 'discogs:2': 0, 'arthel:4masks': 2, 'lma:show2': 1}
    every = cc.Store(pairs, targets, {t: t for t in targets}, {}, tiers)
    out = {'a picker, every kind of line': cc.card('K', every, lambda n: n != 'Unknown', {'Tape': 'guitar'}),
           'a picker': cc.card('Kyle Tuttle', _store(), lambda n: n in ('Justin Myles Holmes', 'Kyle Tuttle'), {'Justin Myles Holmes': 'guitar'})}
    crowd = cc.Store([pair(f'P{i:02}', 'Hub & Co', 'show', 'lma:show1') for i in range(20)], TARGETS, GROUPS, {})
    out['a page'] = cc.page_card('A page', [f'P{i:02}' for i in range(20)], crowd, lambda n: n < 'P10', {})
    cut = cc.song_cut(song_whole(), {}, {'4masks': '/wiki/4masks'}, 'arthel:4masks')
    out['a song'] = cc.song_card('Silver 44', cut, [('Kyle Tuttle', '5-string banjo'), ('Molly Tuttle', '')],
                                 _store(), lambda n: n == 'Kyle Tuttle', {'Kyle Tuttle': 'banjo'}, play='QmTest')
    ways = cc.Store([pair('A', 'B', 'track', 'arthel:4masks', [('u', '', 'the-song')]), pair('A', 'C', 'show', 'lma:show1'),
                     pair('B', 'C', 'record', 'discogs:1'), pair('A', 'D', 'track', 'lma:show1', [('u', '', 'the-song')]),
                     pair('B', 'D', 'track', 'arthel:4masks', [('u', '', 'the-song')])], TARGETS, GROUPS, {})
    out['a song, with ways on'] = cc.song_card('The Song', cc.song_cut(song_whole(), {}, {}, 'arthel:4masks'),
                                               [('A', 'fiddle'), ('B', 'banjo'), ('C', 'guitar'), ('D', 'bass')], ways, lambda n: True, {})
    one = [{'title': '', 'members': ['Kyle Tuttle', 'Geoff Saunders', 'Dominick Leslie', 'Sam Leslie']}]
    two = [{'title': 'BKH & JC', 'members': ['Kyle Tuttle', 'Dominick Leslie']}, {'title': 'Light the Wire', 'members': ['Geoff Saunders', 'Sam Leslie']}]
    out['a show, a Permanent tape besides'] = show_build(one)['show_cards']['Show:K']
    out['a show, a Full tape besides'] = show_build(one, formats=())['show_cards']['Show:K']
    out['a show, a record besides'] = show_build(one, also='discogs:9', formats=())['show_cards']['Show:K']
    out['a show, two bands, a poster'] = show_build(two, artist='BKH & JC', poster='Whole thing.jpg')['show_cards']['Show:K']
    return out


PAINTS = ('fill', 'stroke', 'stop-color', 'flood-color', 'lighting-color', 'color')


def paints_of(html):
    """Every colour a card's drawing is given, as (what it paints, the colour): its attributes, and any written in a style."""
    drawn = ''.join(re.findall(r'<svg\b.*?</svg>', html, re.S))
    found = set(re.findall(r'[\s"\'](%s)="([^"]*)"' % '|'.join(PAINTS), drawn))
    for style in re.findall(r'\sstyle="([^"]*)"', drawn):
        found |= {(k.strip(), v.strip()) for k, v in (p.split(':', 1) for p in style.split(';') if ':' in p) if k.strip() in PAINTS}
    return found


def test_every_colour_a_card_is_drawn_in_has_its_night_colour():
    # By night the wiki answers each colour in a card with a rule on that attribute, by its exact text
    # (extensions/PickiPediaContent/resources/night/night.less; an attribute selector's value is matched case for case).
    # A colour drawn here that night has no rule for stays day's on night's ground: INK written #0B0B0B, a name
    # ("crimson"), an eight-digit hex. tests/check-night.php reads the names in connectome_card.py; this reads what is
    # drawn (magent, #connectome, 6 Dec 2026, 14:29Z: four such changes passed the first, and none should).
    less = (pathlib.Path(__file__).parent.parent / 'extensions/PickiPediaContent/resources/night/night.less').read_text()
    night = re.search(r'\.night\(\) \{.*?\n\}\n', re.sub(r'/\*.*?\*/', '', less, flags=re.S), re.S).group(0)
    cards = cards_of_every_kind()
    assert all(cards.values()), [k for k, v in cards.items() if not v]
    seen, unanswered = set(), []
    for name, html in cards.items():
        for paint, colour in sorted(paints_of(html)):
            seen.add(colour)
            if colour in ('none', 'transparent', cc.GOLD):              # nothing to answer; and gold stays gold
                continue
            if paint not in ('fill', 'stroke') or f'svg.cc [{paint}="{colour}"] {{ {paint}: ' not in night:
                unanswered.append(f'{name}: {paint}="{colour}"')
    assert not unanswered, unanswered
    # and the cards above do draw every colour the card has, so a rule taken out of night.less is missed here too
    assert {cc.GOLD, cc.GREEN, cc.BLUE, cc.INK2, cc.SHUT, cc.PAPER, cc.INK} <= seen, seen


def test_build_says_each_pickers_page_in_words_beside_the_cards(tmp_path):
    # Justin, by voice in #ramp, 11 Dec 2026: a picker's page says in words what the graphs know (connectome_words.py).
    pairs = [pair('Kyle Tuttle', 'Justin Holmes', 'track', 'arthel:vowel sounds', [(AUG, '', 'barlow')])]
    whole = song_whole()
    credits = [('Kyle Tuttle', 'banjo', 'arthel:vowel sounds', 'track', AUG),
               ('Justin Holmes', 'guitar', 'arthel:vowel sounds', 'track', AUG)]
    wiki = FakeWiki(redirects={'Justin Holmes': 'Justin Myles Holmes'},
                    pages={'Justin Myles Holmes', 'Kyle Tuttle', 'Vowel Sounds'}, musicians=['Kyle Tuttle'])
    result = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 12, 11), None, whole, credits)
    # by the wiki's own names, as the graph has them: the redirect's target, not the source's spelling
    assert sorted(result['words']) == ['Justin Myles Holmes', 'Kyle Tuttle']
    cc.write(result, str(tmp_path), {'today': '2026-12-11'})
    said = (tmp_path / 'words' / cc.card_file('Kyle Tuttle')).read_text()            # named as its card is
    assert said.startswith('<div class="connectome-words" data-picker="Kyle Tuttle">')
    assert 'Vowel Sounds' in said and 'banjo' in said and 'class="cw-line"' in said
    assert not (tmp_path / 'cards' / cc.card_file('Kyle Tuttle')).read_text().startswith('<div class="connectome-words"')
    # a store with no whole (cards alone) says nothing, and still leaves the folder the build moves
    bare = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 12, 11))
    assert bare['words'] == {}
    cc.write(bare, str(tmp_path / 'bare'), {})
    assert (tmp_path / 'bare' / 'words').is_dir()
    # one page tried alone (--only) says only its own
    assert sorted(cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 12, 11), 'Kyle Tuttle', whole, credits)['words']) == ['Kyle Tuttle']


# ---- Presumed lineups (Justin, #connectome, 17 Dec 2026, 04:52Z: "let's do the 'presumed lineup' thing for now - it's
# better than listing nothing. Just make sure it's clearly marked where appropriate") ----

FULL_CORD = {'band': 'Full Cord', 'kind': '', 'leader': '', 'offshoot_of': '', 'billed_as': ['Full Cord Bluegrass'],
             'stints': [{'name': 'Brian Oberlin', 'plays': 'mandolin, vocals', 'from': '', 'until': ''},
                        {'name': 'Eric Langejans', 'plays': 'guitar, vocals', 'from': '', 'until': ''},
                        {'name': 'Todd Kirchner', 'plays': 'bass', 'from': '2019', 'until': ''},
                        {'name': 'Old Bassist', 'plays': 'bass', 'from': '', 'until': '2018'}]}


def presumed_graph(credits, whole=None, bands=(FULL_CORD,)):
    whole = whole or {
        'lma:fcb2024-09-26': {'kind': 'show', 'title': 'Full Cord Live', 'date': '2024-09-26', 'artist': 'Full Cord',
                              'grp': 'lma:fcb2024-09-26', 'formats': ['archive.org collection: etree']},
        'lma:fcb2026-08-28': {'kind': 'show', 'title': 'Full Cord Live', 'date': '2026-08-28', 'artist': 'Full Cord',
                              'grp': 'lma:fcb2026-08-28', 'formats': ['archive.org collection: etree']},
        'lma:FC_ThunderBay_201810': {'kind': 'show', 'title': 'Full Cord Live', 'date': '2018-09-29', 'artist': 'Full Cord',
                                     'grp': 'lma:FC_ThunderBay_201810', 'formats': ['archive.org collection: etree']},
        'discogs:9': {'kind': 'record', 'title': 'A Record', 'date': '2020-05-01', 'artist': 'Full Cord', 'grp': 'discogs:9', 'formats': []}}
    pairs = []
    by = {}
    for person, roles, t, scope, src in credits:
        by.setdefault(t, []).append(person)
    for t, who in by.items():
        for i, a in enumerate(sorted(who)):
            for b in sorted(who)[i + 1:]:
                pairs.append(pair(a, b, 'show' if whole[t]['kind'] == 'show' else 'record', t))
    wiki = FakeWiki(pages={'Brian Oberlin', 'Eric Langejans', 'Todd Kirchner', 'Billy Strings', 'Alex Hargreaves', 'Full Cord'},
                    musicians=['Billy Strings'])
    g = cc.build(pairs, TARGETS, GROUPS, wiki, date(2026, 12, 17), None, whole, credits, list(bands))['graph']
    names = [p[0] for p in g['people']]
    music = [m[0] for m in g['music']]
    # the band's eras tie its members too (cc.eras, tested apart); these tests are of what is presumed on a show
    ties = {(names[a], names[b], music[e[0]]): e[1] for a, b, ev in g['ties'] for e in ev if not music[e[0]].startswith('era:')}
    return g, names, music, ties


def test_a_show_billed_to_a_band_that_names_none_of_it_has_its_lineup_that_night_presumed():
    # the Renewal Festival tape: "Full Cord" and nobody else
    g, names, music, ties = presumed_graph([('Full Cord', '', 'lma:fcb2024-09-26', 'show', 'u')])
    show = str(music.index('lma:fcb2024-09-26'))
    assert g['presumed'] == {show: ['Full Cord', [names.index('Brian Oberlin'), names.index('Eric Langejans'),
                                                  names.index('Todd Kirchner')]]}
    # each two of them, by the band's page alone: how 0, below a record shared
    assert ties == {('Brian Oberlin', 'Eric Langejans', 'lma:fcb2024-09-26'): 0, ('Brian Oberlin', 'Todd Kirchner', 'lma:fcb2024-09-26'): 0,
                    ('Eric Langejans', 'Todd Kirchner', 'lma:fcb2024-09-26'): 0}
    # on its stage in the cast, each with what their stint says they play
    cast = {names[p]: r for p, r in g['cast'][int(show)]}
    assert cast == {'Brian Oberlin': 'mandolin, vocals', 'Eric Langejans': 'guitar, vocals', 'Todd Kirchner': 'bass'}
    assert 'Full Cord' not in names


def test_guests_a_source_names_are_tied_to_the_presumed_band_and_to_each_other_by_what_the_source_says():
    # Ionia: the tape names its guests, not the band
    g, names, music, ties = presumed_graph([('Full Cord', '', 'lma:fcb2026-08-28', 'show', 'u'),
                                            ('Billy Strings', 'guitar', 'lma:fcb2026-08-28', 'show', 'u'),
                                            ('Alex Hargreaves', 'fiddle', 'lma:fcb2026-08-28', 'show', 'u')])
    assert ties[('Alex Hargreaves', 'Billy Strings', 'lma:fcb2026-08-28')] == 2           # the source's word: a stage
    assert ties[('Billy Strings', 'Brian Oberlin', 'lma:fcb2026-08-28')] == 0             # with the band: presumed
    assert ties[('Alex Hargreaves', 'Todd Kirchner', 'lma:fcb2026-08-28')] == 0
    assert len(ties) == 1 + 3 + 3 * 2


def test_a_source_that_names_any_of_the_band_is_its_word_and_nothing_is_presumed():
    g, names, music, ties = presumed_graph([('Full Cord', '', 'lma:fcb2024-09-26', 'show', 'u'),
                                            ('Brian Oberlin', 'mandolin', 'lma:fcb2024-09-26', 'show', 'u'),
                                            ('Eric Langejans', 'guitar', 'lma:fcb2024-09-26', 'show', 'u')])
    assert 'presumed' not in g
    assert ties == {('Brian Oberlin', 'Eric Langejans', 'lma:fcb2024-09-26'): 2}


def test_the_lineup_is_the_band_that_night_and_a_record_is_never_presumed():
    g, names, music, ties = presumed_graph([('Full Cord', '', 'lma:FC_ThunderBay_201810', 'show', 'u'),
                                            ('Full Cord', '', 'discogs:9', 'release', 'u')])
    # 29 Sep 2018: the old bassist ("until 2018" reaches to the year's end), not Todd ("from 2019")
    assert {names[p] for p in g['presumed'][str(music.index('lma:FC_ThunderBay_201810'))][1]} == \
        {'Brian Oberlin', 'Eric Langejans', 'Old Bassist'}
    assert 'discogs:9' not in music


def test_a_band_named_on_somebody_elses_night_is_not_presumed_there():
    # Della Mae on Sam Bush's tape: named, not billed; who of it sat in, nobody says
    whole = {'lma:SamBush2014-10-31': {'kind': 'show', 'title': 'Sam Bush Live', 'date': '2014-10-31', 'artist': 'Sam Bush',
                                       'grp': 'lma:SamBush2014-10-31', 'formats': []},
             'lma:fcb2024-09-26': {'kind': 'show', 'title': 'Full Cord Live', 'date': '2024-09-26', 'artist': 'FULL  CORD',
                                   'grp': 'lma:fcb2024-09-26', 'formats': []}}
    g, names, music, ties = presumed_graph([('Full Cord', '', 'lma:SamBush2014-10-31', 'show', 'u'),
                                            ('Billy Strings', 'guitar', 'lma:SamBush2014-10-31', 'show', 'u'),
                                            ('Full Cord', '', 'lma:fcb2024-09-26', 'show', 'u')], whole=whole)
    assert list(g['presumed']) == [str(music.index('lma:fcb2024-09-26'))]      # its own night, however the tape spells it
    assert 'lma:SamBush2014-10-31' not in g['presumed'] and all(t != 'lma:SamBush2014-10-31' for _, _, t in ties)


def test_with_no_verified_band_page_nothing_is_presumed():
    g, names, music, ties = presumed_graph([('Full Cord', '', 'lma:fcb2024-09-26', 'show', 'u'),
                                            ('Billy Strings', 'guitar', 'lma:fcb2024-09-26', 'show', 'u')], bands=())
    assert 'presumed' not in g
    assert all(h != 0 for h in ties.values())



# A band that goes by one of its members' names (Justin, #connectome, 18 Dec 2026, 21:24Z: "'William Apostol' is Billy
# Strings, the man. Who is in turn the frontman of a band that is usually also called Billy Strings.")
BILLYS = {'band': 'Billy Strings (band)', 'kind': 'regular', 'leader': 'Billy Strings', 'offshoot_of': '',
          'billed_as': ['Billy Strings'],
          'stints': [{'name': 'Billy Strings', 'plays': 'guitar, vocals', 'from': '', 'until': ''},
                     {'name': 'Billy Failing', 'plays': 'banjo, vocals', 'from': '', 'until': ''},
                     {'name': 'Alex Hargreaves', 'plays': 'fiddle', 'from': '2022-07-03', 'until': ''}]}
BILLYS_NIGHTS = {
    'lma:bs2025': {'kind': 'show', 'title': 'Billy Strings Live', 'date': '2025-05-15', 'artist': 'Billy Strings',
                   'grp': 'lma:bs2025', 'formats': []},
    'lma:bs2019': {'kind': 'show', 'title': 'Billy Strings Live', 'date': '2019-03-31', 'artist': 'billy  strings',
                   'grp': 'lma:bs2019', 'formats': []},
    'lma:duo2014': {'kind': 'show', 'title': 'Live', 'date': '2014-06-01', 'artist': 'Billy Strings & Don Julin',
                    'grp': 'lma:duo2014', 'formats': []}}

only = lambda *nights: {t: BILLYS_NIGHTS[t] for t in nights}


def test_a_band_that_goes_by_its_leaders_name_has_the_rest_presumed_beside_him():
    # the tape of 15 May 2025: "Billy Strings", as every tape of the band says, and Sierra Hull sitting in
    g, names, music, ties = presumed_graph([('Billy Strings', '', 'lma:bs2025', 'show', 'u'),
                                            ('Sierra Hull', 'mandolin', 'lma:bs2025', 'show', 'u')],
                                           whole=only('lma:bs2025'), bands=(BILLYS,))
    show = str(music.index('lma:bs2025'))
    # the two the tape doesn't name, by the band's page; Billy himself is there by the tape, not presumed
    assert g['presumed'] == {show: ['Billy Strings (band)', [names.index('Billy Failing'), names.index('Alex Hargreaves')]]}
    assert ties[('Billy Strings', 'Sierra Hull', 'lma:bs2025')] == 2                   # the source's word
    assert ties[('Billy Failing', 'Billy Strings', 'lma:bs2025')] == 0                 # the band's page
    assert ties[('Billy Failing', 'Sierra Hull', 'lma:bs2025')] == 0
    assert ties[('Alex Hargreaves', 'Billy Failing', 'lma:bs2025')] == 0
    assert len(ties) == 1 + 2 * 2 + 1
    cast = {names[p]: r for p, r in g['cast'][int(show)]}
    assert cast['Billy Failing'] == 'banjo, vocals' and cast['Billy Strings'] == ''    # his line is the tape's, as it was
    assert names.count('Billy Strings') == 1 and 'Billy Strings (band)' not in names   # the man stays a picker
    band = next(b for b in g['bands'] if b[0] == 'Billy Strings (band)')
    assert int(show) in band[6]                                                        # and the night is the band's


def test_the_namesake_alone_is_the_billing_and_a_bandmate_named_is_the_sources_word():
    g, names, music, ties = presumed_graph([('Billy Strings', '', 'lma:bs2025', 'show', 'u'),
                                            ('Alex Hargreaves', 'fiddle', 'lma:bs2025', 'show', 'u')],
                                           whole=only('lma:bs2025'), bands=(BILLYS,))
    assert 'presumed' not in g                                   # the tape names one of the band: nothing is added to it
    assert ties == {('Alex Hargreaves', 'Billy Strings', 'lma:bs2025'): 2}


def test_a_leader_named_bands_night_takes_its_lineup_of_that_day_and_another_acts_night_is_not_its():
    g, names, music, ties = presumed_graph([('Billy Strings', '', 'lma:bs2019', 'show', 'u'),
                                            ('Billy Strings', '', 'lma:duo2014', 'show', 'u'),
                                            ('Don Julin', 'mandolin', 'lma:duo2014', 'show', 'u')],
                                           whole=only('lma:bs2019', 'lma:duo2014'), bands=(BILLYS,))
    # 31 Mar 2019, however the tape spaces the name: the fiddler joined on 3 Jul 2022 and is not presumed there
    assert g['presumed'] == {str(music.index('lma:bs2019')): ['Billy Strings (band)', [names.index('Billy Failing')]]}
    # "Billy Strings & Don Julin" is another act: nobody of the band is presumed on its night
    assert all(t != 'lma:duo2014' or h == 2 for (_, _, t), h in ties.items())
    assert ('Billy Strings', 'Don Julin', 'lma:duo2014') in ties


def test_a_person_billed_alone_with_no_band_page_is_only_himself():
    g, names, music, ties = presumed_graph([('Billy Strings', '', 'lma:bs2025', 'show', 'u'),
                                            ('Sierra Hull', 'mandolin', 'lma:bs2025', 'show', 'u')],
                                           whole=only('lma:bs2025'), bands=(FULL_CORD,))
    assert 'presumed' not in g and ties == {('Billy Strings', 'Sierra Hull', 'lma:bs2025'): 2}


STRING_BAND = {'band': 'Some String Band', 'kind': '', 'leader': '', 'offshoot_of': '', 'billed_as': [],
               'stints': [{'name': 'Picker One', 'plays': 'fiddle', 'from': '', 'until': ''},
                          {'name': 'Picker Two', 'plays': 'banjo', 'from': '', 'until': ''}]}


def test_a_78_side_billed_to_a_band_has_its_members_presumed_by_the_year_its_label_gives():
    # Justin, #connectome, 17 Dec 2026, 07:21Z, of "if the band page is verified, its members go on as presumed
    # players" on the 78s a walk finds: "yes that sounds good; build it"
    side = lambda t, date, band: {'kind': 'record', 'title': t, 'date': date, 'artist': band, 'grp': t,
                                  'formats': ['archive.org collection: 78rpm']}
    whole = {'78:a': side('78:a', '2019-05', 'Full Cord'),                 # the band that month: Todd, not the old bassist
             '78:b': side('78:b', '', 'Full Cord'),                        # no date, and the page gives two lineups: nobody
             '78:c': side('78:c', '', 'Some String Band'),                 # no date, one lineup: that one
             'discogs:9': {'kind': 'record', 'title': 'A Record', 'date': '2020-05-01', 'artist': 'Full Cord', 'grp': 'discogs:9',
                           'formats': []}}
    g, names, music, ties = presumed_graph([('Full Cord', '', '78:a', 'track', 'u'), ('Full Cord', '', '78:b', 'track', 'u'),
                                            ('Some String Band', '', '78:c', 'track', 'u'), ('Full Cord', '', 'discogs:9', 'track', 'u')],
                                           whole=whole, bands=(FULL_CORD, STRING_BAND))
    got = {music[int(m)]: (band, sorted(names[p] for p in who)) for m, (band, who) in g['presumed'].items()}
    assert got == {'78:a': ('Full Cord', ['Brian Oberlin', 'Eric Langejans', 'Todd Kirchner']),
                   '78:c': ('Some String Band', ['Picker One', 'Picker Two'])}
    assert 'discogs:9' not in music                                       # another record's players are a session's


MCCOURYS = {'band': "The Travelin' McCourys", 'kind': '', 'leader': '', 'offshoot_of': '', 'billed_as': [],
            'stints': [{'name': 'Ronnie McCoury', 'plays': 'mandolin', 'from': '', 'until': ''},
                       {'name': 'Jason Carter', 'plays': 'fiddle', 'from': '', 'until': '2025-02-10'},
                       {'name': 'Cody Kilby', 'plays': 'guitar', 'from': '2015-11-10', 'until': ''},
                       {'name': 'Christian Ward', 'plays': 'fiddle', 'from': '2025-02-24', 'until': ''}]}


def test_a_bands_lineups_are_eras_and_a_short_one_is_left_out():
    # Justin, #connectome, 17 Dec 2026, 17:39Z: "snapshots/eras with discrete membership (including 'current'), which
    # can then serve as very simple vectors"; 17:47Z, to dropping one shorter than 90 days: "sure"
    credits, pairs, whole, of = cc.eras([MCCOURYS, STRING_BAND], {'Cody Kilby': 'Cody Kilby'})
    assert of == {"The Travelin' McCourys": ["era:The Travelin' McCourys|", "era:The Travelin' McCourys|2015-11-10",
                                             "era:The Travelin' McCourys|2025-02-24"],
                  'Some String Band': ['era:Some String Band|']}
    assert [whole[e]['title'] for e in of["The Travelin' McCourys"]] == [
        "The Travelin' McCourys (until 2015)", "The Travelin' McCourys (2015–2025)", "The Travelin' McCourys (2025–now)"]
    assert whole['era:Some String Band|']['title'] == 'Some String Band (current)' and whole['era:Some String Band|']['kind'] == 'era'
    # the 14 days between Carter's leaving and Ward's coming make no era
    assert not any(e.endswith('2025-02-10') for e in whole)
    first = "era:The Travelin' McCourys|2015-11-10"
    assert sorted((c[0], c[1]) for c in credits if c[2] == first) == [('Cody Kilby', 'guitar'), ('Jason Carter', 'fiddle'), ('Ronnie McCoury', 'mandolin')]
    assert {c[3] for c in credits} == {'era'} and all(c[4].endswith('/wiki/The_Travelin%27_McCourys') for c in credits if 'McCourys' in c[2])
    assert sorted((p['a'], p['b']) for p in pairs if p['target'] == first) == [
        ('Jason Carter', 'Cody Kilby'), ('Ronnie McCoury', 'Cody Kilby'), ('Ronnie McCoury', 'Jason Carter')]
    assert {p['kind'] for p in pairs} == {'era'}


def test_an_eras_members_are_a_step_apart_below_everything_played_and_the_band_lists_its_eras():
    import connectome_graph as cg
    credits, pairs, whole, of = cc.eras([STRING_BAND], {})
    era = 'era:Some String Band|'
    played = [pair('Picker One', 'Picker Two', 'show', 'lma:x')]
    targets = dict(whole, **{'lma:x': {'kind': 'show', 'title': 'A night', 'date': '2020-01-01', 'artist': 'Somebody', 'grp': 'lma:x',
                                        'formats': ['archive.org collection: etree']}})
    g = cg.export(played + pairs, targets, credits + [('Picker One', '', 'lma:x', 'show', 'u'), ('Picker Two', '', 'lma:x', 'show', 'u')],
                  lambda n: False, {}, [], '', lambda t, tr: '', {}, '2026-12-17',
                  bands=[dict(STRING_BAND, on=[], eras=of['Some String Band'])])
    music = [m[0] for m in g['music']]
    assert g['music'][music.index(era)][1] == 'era' and g['music'][music.index(era)][4] == 'Some String Band (current)'
    assert g['bands'][0][7] == [music.index(era)]
    (a, b, ev), = g['ties']
    assert [(music[e[0]], e[1]) for e in ev] == [('lma:x', 2), (era, 0)]        # the show first; the era at how 0
    assert {g['people'][p][0]: r for p, r in g['cast'][music.index(era)]} == {'Picker One': 'fiddle', 'Picker Two': 'banjo'}


def test_arthel_titles_name_a_song_by_its_own_name_where_its_file_differs(tmp_path):
    songs = tmp_path / 'songs_and_tunes'
    songs.mkdir()
    (songs / 'hohw.yaml').write_text('primary_display_name: "Hell or High Water (A Policeman and a Fortune Teller)"\n')
    (songs / 'bank-run.yaml').write_text('primary_display_name: "The Morning of The Bank Run"\n')
    (songs / 'gm.yaml').write_text('primary_display_name: "Gm☕"\n')                    # the same letters: left
    (songs / 'swords-to-ploughshares.yaml').write_text('primary_display_name: "Swords to Ploughshares"\n')
    (songs / 'broken.yaml').write_text('primary_display_name: [\n')
    (songs / 'nameless.yaml').write_text('by_artist_id: 0\n')
    assert cc.arthel_titles(str(songs)) == {'hohw': 'Hell or High Water (A Policeman and a Fortune Teller)',
                                            'bank-run': 'The Morning of The Bank Run'}
    assert cc.arthel_titles(str(tmp_path / 'none')) == {}


def test_main_names_arthel_songs_before_it_builds(tmp_path, monkeypatch):
    songs = tmp_path / 'data' / 'songs_and_tunes'
    songs.mkdir(parents=True)
    (songs / 'hohw.yaml').write_text('primary_display_name: "Hell or High Water"\n')
    (songs / 'victory-ff7.yaml').write_text('primary_display_name: "Victory (Final Fantasy VII)"\n')
    seen = {}

    def stop(*a, **k):
        seen['hohw'] = cc.song('arthel:x', ('u', '', 'hohw'))
        seen['victory'] = cc.song('arthel:x', ('u', '', 'victory-ff7'))
        raise SystemExit(0)
    monkeypatch.setattr(cc, 'ARTHEL_TITLES', dict(cc.ARTHEL_TITLES))
    monkeypatch.setattr(cc, 'load_store', stop)
    with pytest.raises(SystemExit):
        cc.main(['--db', 'x', '--pairs', 'y', '--out', str(tmp_path / 'o'), '--arthel', str(tmp_path / 'data')])
    assert seen == {'hohw': 'Hell or High Water', 'victory': 'Victory'}             # a name set by hand stays
