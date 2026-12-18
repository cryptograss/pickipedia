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
    assert html.count('cw-key cw-gold') == 1             # its one line, and no heading
    assert 'cw-key cw-rest"></span> <a href="/bacon?m=wiki%3AShow%3AKyleTuttle-26482267"' in html


def test_the_tapes_of_one_night_are_one_line():
    lines = cw.pieces_of(G, 0, GRP)
    night = next(ln for ln in lines if ln['key'] == 'lma:lo2024-03-30.a')
    assert night['rows'] == [3, 4]
    assert night['roles'] == ['banjo']                      # the bracketed aside and "guest" left off
    assert cw.words_for(G, 0, GRP).count('class="cw-line"') == 6
    # with no groups given, each tape is a line of its own
    assert len(cw.pieces_of(G, 0)) == 7


def test_no_preamble_and_no_headings():
    # Justin, #interfaces, 15 Dec 2026: "Take out the description ... I never asked for that."
    said = text(cw.words_for(G, 0, GRP))
    assert said.startswith('4masks by Justin Myles Holmes 3 April, 2024')
    assert 'bacon graphs' not in said and 'studio work' not in said and 'Creative Commons' not in said


def test_a_line_says_whose_when_and_what_on_one_line():
    html = cw.words_for(G, 0, GRP)
    own = html[html.index('/bacon?m=arthel%3A4masks'):]
    own = own[:own.index('</div>')]
    assert '>4masks</a>' in own
    assert 'by <a href="/wiki/Justin_Myles_Holmes">Justin Myles Holmes</a>' in own      # a picker with a page
    assert '<span class="cw-when">3 April, 2024</span>' in own
    assert '<span class="cw-roles">5-string banjo</span>' in own
    # the songs are the name's hover, the longest list first; the licence and the sources are the graph's to say
    assert 'title="Silver 44, August, Victory"' in own
    assert 'pp-chip' not in own and 'its page on PickiPedia' not in own
    # a record of the picker's own doesn't say "by" them; Discogs's month with no day is a month
    lust = html[html.index('/bacon?m=discogs%3A1"'):]
    lust = lust[:lust.index('</div>')]
    assert 'cw-by' not in lust and 'May 2024' in lust and 'banjo, vocals' in lust and 'Discogs' not in lust
    # an artist with no page here is named, not linked
    assert 'by Somebody</span>' in html


def test_a_show_is_named_as_a_person_would():
    assert cw.show_name(MUSIC[1]) == "Kyle Tuttle at Dee's Country Cocktail Lounge"
    assert cw.show_name(MUSIC[3]) == 'Leftover Salmon Live at Woodward Theatre'
    html = cw.words_for(G, 0, GRP)
    assert '<span class="cw-when">30 Mar 2024</span>' in html
    assert '<span class="cw-when">2026</span>' in html                     # a block says its year


def test_ten_in_sight_five_of_a_colour_the_rest_folded():
    # Justin, #interfaces, 15 Dec 2026: "10 total, 5 at most of each color, by priority, and then the 'more' button"
    def many(n, tier=2, kind='show', at=0):
        return [row(f'k{tier}{kind}{i:03d}', kind, f'{kind} {tier} {i:03d}', f'2020-01-{i + 1:02d}', 'Band', tier)
                for i in range(at, at + n)]

    def page(music):
        return cw.words_for(graph(music, [[[0, '']] for _ in music]), 0)

    def keys(part):
        return re.findall(r'/bacon\?m=k(\d)(record|show)', part)
    # one colour alone: five in sight, the newest, and the rest folded
    head, fold = page(many(13)).split('<details class="cw-more">')
    assert head.count('class="cw-line"') == 5 and fold.count('class="cw-line"') == 8
    assert '<summary>8 more</summary>' in fold
    assert 'show 2 012' in head and 'show 2 000' in fold
    # four colours of plenty: five gold, five green, and nothing further down in sight
    music = many(7, 2, 'record') + many(7, 2, 'show') + many(7, 1, 'record') + many(7, 1, 'show')
    head, fold = page(music).split('<details class="cw-more">')
    assert keys(head) == [('2', 'record')] * 5 + [('2', 'show')] * 5
    # in the fold, the rest in the same order
    assert keys(fold) == [('2', 'record')] * 2 + [('2', 'show')] * 2 + [('1', 'record')] * 7 + [('1', 'show')] * 7
    # a thin colour leaves room for the next: two gold, five green, three blue
    music = many(2, 2, 'record') + many(7, 2, 'show') + many(7, 1, 'record')
    head, fold = page(music).split('<details class="cw-more">')
    assert keys(head) == [('2', 'record')] * 2 + [('2', 'show')] * 5 + [('1', 'record')] * 3
    # a colour, not a step: the dotted shows and the dotted records share their five
    music = many(4, 1, 'show') + many(4, 0, 'show', 10) + many(4, 0, 'record')
    head, fold = page(music).split('<details class="cw-more">')
    assert keys(head).count(('0', 'show')) + keys(head).count(('0', 'record')) == 5 and len(keys(head)) == 9
    # ten or fewer, five of a colour at most: no fold
    assert '<details' not in page(many(5, 2, 'record') + many(5, 2, 'show'))


def test_songs_past_the_most_are_counted():
    songs = [f'Song {i}' for i in range(15)]
    g = graph([MUSIC[2], MUSIC[6]], [[[0, ''], [1, '']], [[0, ''], [1, '']]], [[0, 1, [[0, 3, 1.0, songs], [1, 2, 1.0, songs]]]])
    html = cw.words_for(g, 0)
    assert 'Song 11 and 3 more"' in html                                     # a record names twelve
    assert 'Song 3 and 11 more"' in html                                     # a show, four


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


def test_every_line_is_one_line():
    html = cw.words_for(G, 0, GRP)
    assert 'pp-row' not in html and 'archive.org' not in html
    for line in re.findall(r'<div class="cw-line">(.*?)</div>', html):
        assert '<div' not in line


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
    assert 'Hohw' not in html and 'title="Silver 44, Victory, Hell or High Water"' in html
    # a record no song page states keeps the ties' songs, each by its page's name where it has a page
    g2 = graph(MUSIC, CAST, [[0, 1, [[2, 3, 1.0, ['Barlows Jig', 'No Page Tune']]]]], songs={'Barlows Jig': '/wiki/Song%3ABarlow%27s_Jig'})
    lust = next(ln for ln in cw.pieces_of(g2, 0, GRP) if ln['key'] == 'discogs:1')
    assert lust['songs'] == [("Barlow's Jig", '/wiki/Song%3ABarlow%27s_Jig'), ('No Page Tune', '')]
    assert cw.page_says('/wiki/Song%3AThe_Place_to_Which_I%27ll_Return%2C_Someday') == "The Place to Which I'll Return, Someday"
    assert cw.page_says('/wiki/4masks') == '' and cw.song_page("Barlow's Jig") == '/wiki/Song%3ABarlow%27s_Jig'


def test_a_bands_lineup_is_no_line_on_a_pickers_page():
    # an era (connectome_card.eras) is a roster by the band's page, not music the picker played on
    graph = {'people': [['A B', 1, ''], ['C D', 1, '']], 'music': [['era:Band|', 'era', 'Band', '', 'Band (current)', 0, '', '', ''],
                                                                ['lma:x', 'show', 'Band', '2020-01-01', 'A night', 2, '', '', '']],
             'cast': [[[0, 'banjo'], [1, 'fiddle']], [[0, 'banjo'], [1, 'fiddle']]], 'ties': [[0, 1, [[1, 2, 1, []], [0, 0, 1, []]]]]}
    assert [ln["key"] for ln in cw.pieces_of(graph, 0)] == ["lma:x"]
