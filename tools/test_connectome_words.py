"""Tests for connectome_words.py: a picker's page in words, from the graph the build has just made."""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(__file__))
import connectome_words as cw  # noqa: E402

CC = 'https://creativecommons.org/licenses/by-sa/4.0/'


def graph(music, cast, ties=(), people=None, **more):
    people = people or [['Kyle Tuttle', 1, 'banjo'], ['Justin Myles Holmes', 1, 'guitar'], ['Sam Bush', 0, '']]
    return dict({'people': people, 'music': music, 'cast': cast, 'ties': list(ties)}, **more)


def row(key, kind, title, date='', artist='', tier=0, source='', page='', place=None):
    r = [key, kind, artist, date, title, tier, source, page, '']
    return r + [place] if place else r


# One of each step, written out of order, and two tapes of one night.
MUSIC = [
    row('discogs:9', 'record', 'A Shut Record', '1999', 'Somebody', 0, 'https://www.discogs.com/release/9'),
    row('wiki:Show:KyleTuttle-26482267', 'show', 'Show:KyleTuttle-26482267', 'block 26482267', 'Kyle Tuttle', 0,
        'https://pickipedia.xyz/wiki/Show:KyleTuttle-26482267', place=['', "Dee's Country Cocktail Lounge", '']),
    row('discogs:1', 'record', 'Labor Of Lust', '2024-05-00', 'Kyle Tuttle', 1, 'https://www.discogs.com/release/1'),
    row('lma:lo2024-03-30.a', 'show', 'Leftover Salmon Live at Woodward Theatre on 2024-03-30', '2024-03-30',
        'Leftover Salmon', 2, 'https://archive.org/details/lo2024-03-30.a'),
    row('lma:lo2024-03-30.b', 'show', 'Leftover Salmon Live at Woodward Theatre on 2024-03-30', '2024-03-30',
        'Leftover Salmon', 2, 'https://archive.org/details/lo2024-03-30.b'),
    row('arthel:4masks', 'record', '4masks', '3 April, 2024', 'Justin Myles Holmes', 2,
        'https://github.com/cryptograss/arthel/blob/main/src/data/songs_and_tunes/august.yaml', '/wiki/4masks'),
    row('lma:old1998', 'show', 'Somebody Live at A Barn on 1998-08-02', '1998-08-02', 'Somebody', 1,
        'https://archive.org/details/old1998'),
]
CAST = [
    [[0, 'Banjo']],
    [[0, ''], [1, '']],
    [[0, 'Banjo; Vocals']],
    [[0, ''], [2, '']],
    [[0, 'Banjo [5-String]; Guest'], [2, '']],
    [[0, '5-string banjo'], [1, 'guitar']],
    [[0, '']],
]
TIES = [
    [0, 1, [[5, 3, 1.0, ['August', 'Victory']], [1, 2, 0.5, []]]],
    [0, 2, [[3, 2, 1.0, ['08. Sing Up']], [5, 3, 1.0, ['Silver 44', 'August', 'Victory']]]],
]
GRP = {'lma:lo2024-03-30.a': 'lma-show:Leftover Salmon|2024-03-30', 'lma:lo2024-03-30.b': 'lma-show:Leftover Salmon|2024-03-30'}
G = graph(MUSIC, CAST, TIES, licences={'5': [CC, '']}, songs={'August': '/wiki/Song%3AAugust'})


def text(html):
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', html)).strip()


def test_the_steps_are_the_graphs_order():
    # Cryptograss:Bacon graphs/Priority, rule 2, and then the records not known to be free
    assert [cw.step_of(k, t) for k, t in (('record', 2), ('show', 2), ('record', 1), ('show', 1), ('show', 0), ('record', 0))] \
        == [0, 1, 2, 3, 3, 4]
    lines = cw.pieces_of(G, 0, GRP)
    assert [ln['key'] for ln in lines] == ['arthel:4masks', 'lma:lo2024-03-30.a', 'discogs:1',
                                           'wiki:Show:KyleTuttle-26482267', 'lma:old1998', 'discogs:9']
    assert [ln['step'] for ln in lines] == [0, 1, 2, 3, 3, 4]


def test_a_line_is_drawn_in_its_own_colour():
    assert [cw.key_of(k, t) for k, t in (('record', 2), ('show', 2), ('record', 1), ('show', 1), ('show', 0), ('record', 0))] \
        == ['gold', 'green', 'blue', 'ink', 'rest', 'rest']
    html = cw.words_for(G, 0, GRP)
    assert html.count('cw-key cw-gold') == 2             # the step's heading and its one line
    assert 'cw-key cw-rest"></span> <a href="/bacon?m=wiki%3AShow%3AKyleTuttle-26482267"' in html


def test_the_tapes_of_one_night_are_one_line_and_each_is_a_source():
    lines = cw.pieces_of(G, 0, GRP)
    night = next(ln for ln in lines if ln['key'] == 'lma:lo2024-03-30.a')
    assert night['rows'] == [3, 4]
    assert night['roles'] == ['banjo']                      # the bracketed aside and "guest" left off
    html = cw.words_for(G, 0, GRP)
    assert ('the Live Music Archive: <a href="https://archive.org/details/lo2024-03-30.a">tape 1</a>, '
            '<a href="https://archive.org/details/lo2024-03-30.b">tape 2</a>') in html
    # with no groups given, each tape is a line of its own
    assert len(cw.pieces_of(G, 0)) == 7


def test_it_counts_what_it_lists():
    said = text(cw.words_for(G, 0, GRP))
    assert said.startswith('What the bacon graphs know of Kyle Tuttle: 3 records and 3 shows, 1998 to 2026, in the order')
    one = graph([MUSIC[2]], [[[0, 'Banjo']]])
    assert 'know of Kyle Tuttle: 1 record, 2024, in' in text(cw.words_for(one, 0))


def test_a_line_says_whose_when_what_and_where_to_check():
    html = cw.words_for(G, 0, GRP)
    own = html[html.index('/bacon?m=arthel%3A4masks'):]
    own = own[:own.index('</div></div>')]
    assert '>4masks</a>' in own
    assert 'by <a href="/wiki/Justin_Myles_Holmes">Justin Myles Holmes</a>' in own      # a picker with a page
    assert '<span class="pp-qualifier cw-when">3 April, 2024</span>' in own
    assert '<span class="pp-chip">CC BY-SA 4.0</span>' in own
    # the longest list of songs first, and a song with a page is a way to it
    assert '5-string banjo &middot; Silver 44, <a href="/wiki/Song%3AAugust">August</a>, Victory &middot; ' in own
    assert '<a href="/wiki/4masks">its page on PickiPedia</a>' in own
    # a record of the picker's own doesn't say "by" them; Discogs's month with no day is a month
    lust = html[html.index('/bacon?m=discogs%3A1"'):]
    lust = lust[:lust.index('</div></div>')]
    assert 'pp-by' not in lust and 'May 2024' in lust and 'banjo, vocals' in lust
    assert '<a href="https://www.discogs.com/release/1">Discogs</a>' in lust
    # an artist with no page here is named, not linked
    assert 'by Somebody</span>' in html


def test_a_show_is_named_as_a_person_would():
    assert cw.show_name(MUSIC[1]) == "Kyle Tuttle at Dee's Country Cocktail Lounge"
    assert cw.show_name(MUSIC[3]) == 'Leftover Salmon Live at Woodward Theatre'
    html = cw.words_for(G, 0, GRP)
    assert '<span class="pp-qualifier cw-when">30 Mar 2024</span>' in html
    assert '<span class="pp-qualifier cw-when">2026</span>' in html                 # a block says its year
    assert 'archive.org</a>' in html                                        # a tape outside etree is archive.org's


def test_a_long_step_shows_ten_and_folds_the_rest():
    def many(n):
        music = [row(f'lma:t{i:03d}', 'show', f'Band Live at Hall {i:03d} on 2020-01-{i + 1:02d}', f'2020-01-{i + 1:02d}', 'Band', 2,
                     f'https://archive.org/details/t{i:03d}') for i in range(n)]
        return graph(music, [[[0, '']] for _ in range(n)])
    twelve = cw.words_for(many(12), 0)
    assert '<details' not in twelve and twelve.count('class="pp-row"') == 12
    thirteen = cw.words_for(many(13), 0)
    head, fold = thirteen.split('<details class="cw-more">')
    assert head.count('class="pp-row"') == 10 and fold.count('class="pp-row"') == 3
    assert '<summary>and 3 more</summary>' in fold
    assert 'Hall 012' in head and 'Hall 000' in fold                         # the newest are the ones in sight


def test_songs_past_the_most_are_counted():
    songs = [f'Song {i}' for i in range(15)]
    g = graph([MUSIC[2], MUSIC[6]], [[[0, ''], [1, '']], [[0, ''], [1, '']]], [[0, 1, [[0, 3, 1.0, songs], [1, 2, 1.0, songs]]]])
    html = cw.words_for(g, 0)
    assert 'Song 11 and 3 more' in html                                      # a record names twelve
    assert 'Song 3 and 11 more' in html                                      # a show, four


def test_nobody_on_nothing_and_nothing_unescaped():
    assert cw.words_for(G, 2, GRP) != ''
    assert cw.words_for(graph(MUSIC, CAST, people=[['A', 0, ''], ['B', 0, ''], ['C', 0, ''], ['Nobody', 0, '']]), 3) == ''
    bad = graph([row('discogs:5', 'record', '<script>alert(1)</script>', '2001', 'A "B" & <i>C</i>', 1,
                     'https://www.discogs.com/release/5"onmouseover="x')],
                [[[0, '<b>Banjo</b>'], [1, '']]], [[0, 1, [[0, 3, 1.0, ['<img src=x>']]]]],
                people=[['Ky<le', 0, ''], ['J', 0, '']])
    html = cw.words_for(bad, 0)
    assert '<script' not in html and '<img' not in html and '<b>' not in html and '<i>' not in html
    assert 'Ky&lt;le' in html and '"onmouseover' not in html


def test_every_picker_once_and_the_same_twice():
    all_ = cw.words(G, GRP)
    assert sorted(all_) == ['Justin Myles Holmes', 'Kyle Tuttle', 'Sam Bush']
    assert all(h.startswith(cw.OPENING) and h.endswith('</div>') for h in all_.values())
    assert all_ == cw.words(G, GRP)
    assert all_['Kyle Tuttle'] == cw.words_for(G, 0, GRP)
    import hashlib
    assert cw.file_for('Kyle Tuttle') == hashlib.md5(b'Kyle Tuttle').hexdigest() + '.html'


def test_dates_as_the_graph_reads_them():
    assert cw.year_of('3 April, 2024') == '2024' and cw.year_of('2024-05-00') == '2024' and cw.year_of('196x') == ''
    assert cw.year_of('block 26482267') == '2026'
    assert cw.when('2021-06-19') == '19 Jun 2021' and cw.when('2024-00-00') == '2024' and cw.when('block 26482267') == '2026'
    assert cw.roughly('2024-05-00') < cw.roughly('2024-05-02') < cw.roughly('block 26482267')
    assert cw.roughly('') is None and cw.roughly('3 April, 2024') == cw.roughly('2024')


def test_a_night_stands_at_its_freest_tape():
    # one night, two tapes: the one kept outside etree comes first by key, and the night is still a Permanent show
    music = [row('lma:a-outside', 'show', 'Band Live at Hall on 2020-01-01', '2020-01-01', 'Band', 1, 'https://archive.org/details/a-outside'),
             row('lma:b-etree', 'show', 'Band Live at Hall on 2020-01-01', '2020-01-01', 'Band', 2, 'https://archive.org/details/b-etree')]
    g = graph(music, [[[0, '']], [[0, '']]])
    (night,) = cw.pieces_of(g, 0, {'lma:a-outside': 'n', 'lma:b-etree': 'n'})
    assert night['key'] == 'lma:b-etree' and night['step'] == 1 and night['rows'] == [1, 0]
    html = cw.words_for(g, 0, {'lma:a-outside': 'n', 'lma:b-etree': 'n'})
    assert '/bacon?m=lma%3Ab-etree' in html and 'cw-key cw-green' in html and 'Other shows' not in html


def test_a_line_with_only_its_source_says_it_beside_its_name():
    html = cw.words_for(G, 0, GRP)
    old = html[html.index('/bacon?m=lma%3Aold1998'):]
    old = old[:old.index('</div></div>')]
    assert 'pp-row-detail' not in old
    assert '<span class="pp-qualifier cw-source">&middot; <a href="https://archive.org/details/old1998">archive.org</a></span>' in old
    # a line that says what was played keeps its second line, the source at its end
    lust = html[html.index('/bacon?m=discogs%3A1"'):]
    lust = lust[:lust.index('</div></div>')]
    assert 'cw-source' not in lust and '<div class="pp-row-detail">banjo, vocals &middot; <a href="https://www.discogs.com/release/1">Discogs</a>' in lust


def test_the_wikis_own_song_pages_say_a_lines_songs_first():
    # the pages number two of the three, name one the store calls by its file, and put Kyle on a fourth the store lacks
    g = graph(MUSIC, CAST, [[0, 1, [[5, 3, 1.0, ['August', 'Victory', 'Hohw']]]]],
              songcast={'QmA': {'song': 'Victory', 'on': [5], 'number': '10', 'pickers': [[0, 'banjo', ''], [1, 'guitar', '']]},
                        'QmB': {'song': 'Silver 44', 'on': [5], 'number': '1', 'pickers': [[0, 'banjo', '']]},
                        'QmC': {'song': 'Hell or High Water', 'on': [5], 'number': '', 'pickers': [[0, 'banjo', '']]},
                        'QmD': {'song': 'August', 'on': [5], 'number': '5', 'pickers': [[1, 'guitar', '']]},      # not Kyle
                        'QmE': {'song': 'Elsewhere', 'on': [2], 'number': '1', 'pickers': [[1, 'guitar', '']]}})
    own = next(ln for ln in cw.pieces_of(g, 0, GRP) if ln['key'] == 'arthel:4masks')
    assert own['songs'] == [('Silver 44', '/wiki/Song%3ASilver_44'), ('Victory', '/wiki/Song%3AVictory'),
                            ('Hell or High Water', '/wiki/Song%3AHell_or_High_Water')]
    html = cw.words_for(g, 0, GRP)
    assert 'Hohw' not in html and '<a href="/wiki/Song%3ASilver_44">Silver 44</a>, <a href="/wiki/Song%3AVictory">Victory</a>' in html
    # a record no song page states keeps the ties' songs, each by its page's name where it has a page
    g2 = graph(MUSIC, CAST, [[0, 1, [[2, 3, 1.0, ['Barlows Jig', 'No Page Tune']]]]], songs={'Barlows Jig': '/wiki/Song%3ABarlow%27s_Jig'})
    lust = next(ln for ln in cw.pieces_of(g2, 0, GRP) if ln['key'] == 'discogs:1')
    assert lust['songs'] == [("Barlow's Jig", '/wiki/Song%3ABarlow%27s_Jig'), ('No Page Tune', '')]
    assert cw.page_says('/wiki/Song%3AThe_Place_to_Which_I%27ll_Return%2C_Someday') == "The Place to Which I'll Return, Someday"
    assert cw.page_says('/wiki/4masks') == '' and cw.song_page("Barlow's Jig") == '/wiki/Song%3ABarlow%27s_Jig'
