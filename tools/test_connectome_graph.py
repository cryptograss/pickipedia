"""Tests for connectome_graph.py: the big graph's one file, and the release tier read from a record's source."""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import connectome_card as cc  # noqa: E402
import connectome_graph as cg  # noqa: E402


def pair(a, b, kind, target, tracks=()):
    return {'a': a, 'b': b, 'kind': kind, 'target': target, 'tracks': [list(t) for t in tracks]}


def test_an_etree_tape_or_a_cryptograss_record_is_permanent():
    assert cg.tier('lma:SGP2025-07-05', ['archive.org collection: etree']) == 2
    assert cg.tier('lma:x', ['archive.org collection: stringcheeseincident', 'archive.org collection: etree']) == 2
    assert cg.tier('arthel:4masks', []) == 2
    assert cg.tier('release:QmNogiUdf4xR98WZ3beGCUHJJ9RK9gkd91dsBKereUNVBd', []) == 1


def test_a_stream_only_tape_is_full_unless_its_night_has_a_tape_to_keep():
    # Justin, by voice in #ramp, 11 Dec 2026, 20:09Z: the board alone is "degraded, impaired"; a night with a tape
    # that can be kept "qualifies on our graph as a permanently released vector"
    board = ['archive.org collection: GratefulDead', 'archive.org collection: etree', 'archive.org collection: stream_only']
    assert cg.tier('lma:gd1971-08-06.sbd', board) == 1
    assert cg.tier('lma:gd1971-07-02.sbd', board + ['archive.org same night, downloadable: gd1971-07-02.prefm']) == 2
    assert cg.tier('lma:gd1971-07-02.aud', board[:2]) == 2                   # the tape to keep, as before
    # outside etree nothing lifts it: a night's other tape counts only for a tape etree holds
    assert cg.tier('lma:x', ['archive.org collection: stream_only', 'archive.org same night, downloadable: y']) == 1


def test_a_night_is_drawn_by_its_best_tape():
    # two tapes of one night in the store, the pair on both: the line is the one that can be kept
    board = ['archive.org collection: etree', 'archive.org collection: stream_only']
    targets = {'lma:b.sbd': {'kind': 'show', 'title': 'Board', 'date': '1971-08-06', 'artist': 'Grateful Dead',
                             'grp': 'lma-show:Grateful Dead|1971-08-06', 'formats': board},
               'lma:a.aud': {'kind': 'show', 'title': 'Audience', 'date': '1971-08-06', 'artist': 'Grateful Dead',
                             'grp': 'lma-show:Grateful Dead|1971-08-06', 'formats': board[:1]}}
    pairs = [pair('Bob Weir', 'Jerry Garcia', 'show', t) for t in targets]
    out = cg.export(pairs, targets, [], {}.get, {}, [], '', lambda t, n: n, {}, 'now')
    assert [(m[0], m[5]) for m in out['music']] == [('lma:a.aud', 2)]
    # the board by itself: a step down
    out = cg.export(pairs[:1], targets, [], {}.get, {}, [], '', lambda t, n: n, {}, 'now')
    assert [(m[0], m[5]) for m in out['music']] == [('lma:b.sbd', 1)]


def test_a_tape_outside_etree_is_full():
    # Justin, #connectome, 15 Nov 2026: Frank Evans's and Luke Munday's tapes, full but not permanent
    assert cg.tier('lma:slocanramblers-2025-06-22', ['archive.org collection: taperssection']) == 1
    assert cg.tier('lma:ENG2018-03-05.kel.MP3', ['archive.org collection: opensource_audio']) == 1
    assert cg.tier('lma:x', []) == 1                                         # no collection said: not etree
    assert cg.tier('lma:x') == 1


E = '2001-07-20'        # the day PickiPedia:FLAC epoch defines, as the build hands it down


def test_the_drm_period_begins_at_the_epoch_the_wiki_defines_as_far_as_a_date_is_written():
    # Justin, #connectome, 20 Dec 2026, 01:19Z: "let's call it the FLAC epoch and make that the cutoff"
    for date, of_it in (('2001-07-19', False), ('2001-07-20', True), ('2001-07-21', True), ('2001-06-30', False),
                        ('2001-08-01', True), ('2002', True), ('2000', False), ('1983', False), ('2019-05-00', True),
                        ('2001', False), ('2001-07', False), ('2001-07-00', False), ('2001-08', True), ('2001-06', False),
                        ('2001-00-00', False), ('2002-00-00', True), ('', False), (None, False), ('196x', False), ('n.d.', False)):
        assert cg.in_drm_period(date, E) is of_it, date
        assert cg.in_drm_period(date) is False and cg.in_drm_period(date, '') is False, date     # no epoch: no period
    assert cg.in_drm_period('2019', '1998-10-28') and not cg.in_drm_period('1998-10-27', '1998-10-28')   # whatever day the wiki defines
    assert not cg.in_drm_period('2019', '2001') and not cg.in_drm_period('2019', 'soon')              # an epoch is a whole day, or none


def test_the_epochs_day_is_the_one_line_of_its_page_that_defines_it():
    # Justin, #connectome, 20 Dec 2026, 02:24Z: "a page about the FLAC epoch, with the date defined there, rather than hard-coded"
    assert cg.EPOCH_PAGE == 'PickiPedia:FLAC epoch'
    assert cg.epoch_from("Words about it.\n\n; The FLAC epoch : 2001-07-20\n\nFLAC 1.0 came out on 20 July 2001.") == '2001-07-20'
    assert cg.epoch_from(';The FLAC epoch:1998-10-28') == '1998-10-28' and cg.epoch_from('; the flac epoch :  2003-04-28  \n') == '2003-04-28'
    for none in ('', None, 'The FLAC epoch is 2001-07-20.', '; The FLAC epoch : 20 July 2001', '; The FLAC epoch : 2001-07', '; The FLAC epoch : 2001-07-32',
                 '; The FLAC epoch : 2001-13-01', ': The FLAC epoch : 2001-07-20', '; The FLAC epoch : 2001-07-20 or so',
                 '; The FLAC epoch : 2001-07-20\n; The FLAC epoch : 1998-10-28'):
        assert cg.epoch_from(none) == '', none
    assert cg.epoch_from('; The FLAC epoch : 2001-07-20\n; The FLAC epoch : 2001-07-20') == '2001-07-20'      # said twice alike: said


def test_a_pressing_counts_from_before_the_drm_period_and_a_file_of_any_year():
    cd, lp = ['CD (Album)'], ['Vinyl (LP, Album)']
    assert cg.tier('discogs:1182568', lp, '1983', E) == 1                   # Dawg Jazz / Dawg Grass
    assert cg.tier('discogs:1', cd, '2001-07-19', E) == 1 and cg.tier('discogs:1', cd, '2001-07-20', E) == 0
    assert cg.tier('discogs:2', cd, '2019', E) == 0 and cg.tier('discogs:2', lp, '2019', E) == 0   # the merch table's CD, and its LP
    assert cg.tier('discogs:2', cd, '2019') == 1 and cg.tier('discogs:2', cd, '2019', '') == 1    # no day defined: no period, as before
    assert cg.tier('discogs:2', cd, '2019', '2020-01-01') == 1                                    # the wiki moves the day: the record follows
    assert cg.tier('discogs:3', cd, '', E) == 1 and cg.tier('discogs:3', cd, None, E) == 1        # no date: nothing says it is of the period
    # straight to DRM-free: its artist's Bandcamp page, a lossless file, a stated licence, of any year
    assert cg.tier('discogs:4', cd + ['Bandcamp: https://thesteelwheels.bandcamp.com/album/wild-as-we-came-here'], '2017', E) == 1
    assert cg.tier('discogs:5', cd + ['File (FLAC, Album)'], '2022', E) == 1 and cg.tier('discogs:5', ['File (FLAC, Album)'] + cd, '2022', E) == 1
    assert cg.tier('discogs:6', cd + ['File (MP3, Album)'], '2022', E) == 0
    assert cg.tier('discogs:7', cd + ['Bandcamp: https://x.bandcamp.com/album/y', 'licence: https://creativecommons.org/licenses/by-sa/4.0/'], '2024', E) == 2
    # a copy-protected or promo pressing is none, before the period as in it
    assert cg.tier('discogs:8', ['CD (Album, Copy Protected)'], '1999', E) == 0 and cg.tier('discogs:8', ['CDr (Promo)'], '1999', E) == 0
    # the Smithsonian's LPs carry their own dates where they have them
    assert cg.tier('folkways:siris_arc_334228', ['1 phonograph record : analog, 33 1/3 rpm ; 12 in'], '1959', E) == 1
    assert cg.tier('folkways:x', ['1 phonograph record : analog, 33 1/3 rpm ; 12 in'], '2005', E) == 0
    # what plays is of no period: a tape, a side of a 78, a track of ours
    assert cg.tier('lma:SGP2025-07-05', ['archive.org collection: etree'], '2025-07-05', E) == 2
    assert cg.tier('78:x', ['archive.org collection: 78rpm'], '1951', E) == 1
    assert cg.tier('release:QmNogiUdf4xR98WZ3beGCUHJJ9RK9gkd91dsBKereUNVBd', [], '2026-11-01', E) == 1


def test_a_phonograph_record_is_the_smithsonians_word_for_one_pressed_and_sold():
    # Earl Scruggs' records in the Folklife catalog, 19 Dec 2026: LPs, drawn as not known to be free
    assert cg.tier('folkways:siris_arc_330505', ['1 phonograph record : analog, 33 1/3 rpm ; 12 in']) == 1
    assert cg.tier('folkways:siris_arc_331152', ['3 phonograph records : analog, 33 1/3 rpm ; 12 in']) == 1
    # a master, a field tape, a festival's cassette and a disc cut to sequence a record were never put out
    for kept in ('1 sound-tape reel : analog ; 7 in', '1 sound cassette : analog', '1 sound disc : digital ; 4 3/4 in',
                 '10 phonograph needles', 'photograph of 1 phonograph record'):
        assert cg.tier('folkways:x', [kept]) == 0, kept
    assert cg.tier('folkways:x', []) == 0


def test_a_record_is_full_only_when_its_source_lists_a_carrier_with_no_drm():
    assert cg.tier('discogs:1', ['CD (Album)']) == 1
    assert cg.tier('discogs:1', ['Vinyl (LP, Album, Limited Edition)']) == 1
    assert cg.tier('mb:x', ['12" Vinyl']) == 1
    assert cg.tier('discogs:1', ['File (AAC)', 'CDr (EP)']) == 1           # one open carrier is enough


def test_a_file_is_full_only_where_the_source_names_a_lossless_kind():
    """Justin, #connectome, 1 Dec 2026, 21:46Z: lossless downloads count. Sierra Ferrell's Washington By The Sea is
    on Discogs as "File (AIFF, Album)" and nothing else, and was drawn as nothing."""
    assert cg.tier('discogs:26064130', ['File (AIFF, Album)']) == 1
    assert cg.tier('discogs:25283860', ['File (FLAC, Album)']) == 1
    assert cg.tier('discogs:21130051', ['File (WAV, Single, Stereo)']) == 1
    assert cg.tier('discogs:1', ['File (FLAC)']) == 1
    assert cg.tier('discogs:25953664', ['File (AAC, Album)']) == 0         # the container FairPlay comes in
    assert cg.tier('discogs:1', ['File (ALAC, Album)']) == 0
    assert cg.tier('discogs:30793380', ['File (MP3, Album)']) == 0         # no DRM either, but nobody has said yes
    assert cg.tier('discogs:1', ['File (Album)']) == 0                      # a file, of a kind nobody says
    assert cg.tier('discogs:1', ['File']) == 0
    assert cg.tier('discogs:1', ['FLAC (Album)']) == 0                      # the kind is said of a File, not a name
    assert cg.tier('discogs:1', ['File (FLAC, Promo)']) == 0


def test_a_pressing_never_put_out_to_the_public_is_not_a_full_release():
    """Justin, the same message: promos out. Three radio samplers were drawn blue (Prime Cuts Of Bluegrass Volume
    89 among them): on a CD, and sent to stations, never sold."""
    assert cg.tier('discogs:11685337', ['CD (Album, Promo)']) == 0
    assert cg.tier('discogs:13676457', ['CDr (Album, Promo)', 'Box Set (Album, Promo)']) == 0
    assert cg.tier('discogs:1', ['Vinyl (LP, Test Pressing)']) == 0
    assert cg.tier('discogs:1', ['CD (Album, Unofficial Release)']) == 0
    assert cg.tier('discogs:1', ['CD (Album, Promo)', 'Vinyl (LP, Album)']) == 1    # the LP in the same box was put out
    assert cg.tier('discogs:1', ['CD (Album, Promotional Copy Stamp)']) == 1       # a word that only holds "promo"
    assert cg.tier('discogs:1', ['Vinyl (LP, Album, Limited Edition)']) == 1
    assert cg.tier('arthel:4masks', ['CD (Album, Promo)']) == 2                     # ours is ours whatever it's pressed on
    assert cg.tier('lma:x', ['archive.org collection: etree', 'CD (Promo)']) == 2


def test_what_the_source_does_not_say_is_not_guessed():
    assert cg.tier('discogs:1', []) == 0                                    # no format listed
    assert cg.tier('discogs:1') == 0
    assert cg.tier('mb:x', ['Digital Media']) == 0
    assert cg.tier('discogs:1', ['CD (Album, Copy Protected)']) == 0
    assert cg.tier('discogs:1', ['SACD (Album)', 'DVD']) == 0


def test_a_duet_weighs_more_than_a_seat_in_a_choir():
    duet = pair('A', 'B', 'track', 'discogs:1', [('u', '1', 'Duet')])
    choir = [pair(x, y, 'track', 'discogs:1', [('u', '2', 'Choir')])
             for i, x in enumerate('CDEFG') for y in 'CDEFG'[i + 1:]]
    track, stage, record = cg.casts([duet] + choir)
    assert cg.weight(duet, track, stage, record) == 1.0
    assert cg.weight(choir[0], track, stage, record) == 0.25               # five were there: 1 / (5 - 1)


def test_a_show_counts_once_however_many_songs_they_share_and_a_record_by_its_tracks():
    p = pair('A', 'B', 'track', 'lma:x', [('u', '', '01 One'), ('u', '', '02 Two'), ('u', '', '03 Three')])
    crowd = [pair('A', 'C', 'track', 'lma:x', [('u', '', '02 Two')]), pair('B', 'C', 'track', 'lma:x', [('u', '', '02 Two')])]
    track, stage, record = cg.casts([p] + crowd)
    assert cg.weight(p, track, stage, record, show=True) == 1.0             # a show: the closest they got there, a duet
    assert cg.weight(p, track, stage, record) == 2.5                        # a record: two duets and a trio, each cut
    show = [pair('A', 'B', 'show', 'lma:y'), pair('A', 'C', 'show', 'lma:y'), pair('B', 'C', 'show', 'lma:y')]
    track, stage, record = cg.casts(show)
    assert cg.weight(show[0], track, stage, record) == 0.5


TARGETS = {
    'arthel:4masks': {'kind': 'record', 'title': '4masks', 'date': '', 'artist': '', 'grp': 'arthel:4masks', 'formats': []},
    'lma:tape1': {'kind': 'show', 'title': 'SGP Live at Grassfire on 2025-07-05', 'date': '2025-07-05',
                  'artist': 'Sam Grisman Project', 'grp': 'lma-show:SGP|2025-07-05', 'formats': ['archive.org collection: etree']},
    'lma:tape2': {'kind': 'show', 'title': 'SGP Live at Grassfire on 2025-07-05 (aud)', 'date': '2025-07-05',
                  'artist': 'Sam Grisman Project', 'grp': 'lma-show:SGP|2025-07-05', 'formats': ['archive.org collection: etree']},
    'discogs:7': {'kind': 'record', 'title': 'Safe, Sensible And Sane', 'date': '2025', 'artist': 'Alison Brown',
                  'grp': 'discogs-master:9', 'formats': ['CD (Album)']},
    'discogs:8': {'kind': 'record', 'title': 'Streamed Only', 'date': '2024', 'artist': 'X', 'grp': 'discogs:8',
                  'formats': ['File (AAC)']},
}


def _export(pairs, credits=(), featured=('Kyle Tuttle',), pages=None, plays=None):
    return cg.export(pairs, TARGETS, list(credits), lambda n: n in ('Kyle Tuttle', 'Molly Tuttle'), {'Kyle Tuttle': 'banjo'},
                     list(featured), '2026-11', cc.song, pages or {}, '2026-11-13', plays)


def test_export_keeps_one_entry_a_show_the_closest_way_they_are_together():
    pairs = [pair('Kyle Tuttle', 'Molly Tuttle', 'show', 'lma:tape1'),
             pair('Kyle Tuttle', 'Molly Tuttle', 'track', 'lma:tape2', [('u', '', '01. My Mountain so High')]),
             pair('Kyle Tuttle', 'Sam Bush', 'apart', 'lma:tape1')]             # one bill, not one stage: no tie
    g = _export(pairs)
    names = [p[0] for p in g['people']]
    assert names == ['Kyle Tuttle', 'Molly Tuttle']                             # Sam Bush has no tie, so no place
    assert g['people'][0] == ['Kyle Tuttle', 1, 'banjo'] and g['featured'] == [0]
    assert len(g['ties']) == 1
    a, b, ev = g['ties'][0]
    assert (a, b) == (0, 1) and len(ev) == 1                                    # two tapes of one show: one time
    m, how, w, songs = ev[0]
    assert g['music'][m][0] == 'lma:tape2' and how == 3 and w == 1.0 and songs == ['01. My Mountain so High']
    two = _export([pair('Kyle Tuttle', 'Justin Myles Holmes', 'track', 'arthel:4masks', [('u', '', 'silver-44'), ('u', '', 'victory-ff7')])])
    assert two['ties'][0][2][0][2] == 2.0                                       # a record: each track they share counts
    assert g['music'][m][5] == 2 and g['music'][m][6] == 'https://archive.org/details/tape2'


def test_an_artist_credit_names_itself_and_each_name_in_it():
    assert cg.credited('Alison Brown') == ['Alison Brown']
    assert cg.credited('Jerry Garcia, David Grisman') == ['Jerry Garcia, David Grisman', 'Jerry Garcia', 'David Grisman']
    assert cg.credited('David Grisman, Emory Gordy, Jr.') == ['David Grisman, Emory Gordy, Jr.', 'David Grisman', 'Emory Gordy, Jr.']
    assert cg.credited('Johnny Campbell & The Bluegrass Drifters')[1:] == ['Johnny Campbell', 'The Bluegrass Drifters']
    assert cg.credited('') == [] and cg.credited(None) == []


def test_export_says_who_made_each_record_and_nobody_made_a_show():
    # Justin, #connectome, 15 Nov 2026, 07:29Z: at the other end of a song's line, the recording artist who made it first
    pairs = [pair('Kyle Tuttle', 'Alison Brown', 'track', 'discogs:7', [('u', '1', 'Tune')]),
             pair('Kyle Tuttle', 'Molly Tuttle', 'show', 'lma:tape1')]
    g = _export(pairs)
    people = [p[0] for p in g['people']]
    made = {m[0]: [people[i] for i in ids] for m, ids in zip(g['music'], g['made'])}
    assert made == {'discogs:7': ['Alison Brown'], 'lma:tape1': []}
    # a band's night named for a picker is still nobody's record
    named = dict(TARGETS, **{'lma:tape1': dict(TARGETS['lma:tape1'], artist='Molly Tuttle')})
    g = cg.export(pairs, named, [], lambda n: True, {}, [], '2026-11', cc.song, {}, '2026-11-15')
    assert g['made'][[m[0] for m in g['music']].index('lma:tape1')] == []
    # the build's makers, by the wiki's own names, over the credit as written
    targets = dict(TARGETS, **{'discogs:7': dict(TARGETS['discogs:7'], artist='Alison Brown & Friends', makers=['Kyle Tuttle'])})
    g = cg.export(pairs, targets, [], lambda n: True, {}, [], '2026-11', cc.song, {}, '2026-11-15')
    assert [g['people'][i][0] for i in g['made'][[m[0] for m in g['music']].index('discogs:7')]] == ['Kyle Tuttle']


def test_export_says_each_records_tier_and_where_to_check_it():
    pairs = [pair('Molly Tuttle', 'Vickie Vaughn', 'track', 'discogs:7', [('u', '9', "Girl, Have Money When You're Old")]),
             pair('Molly Tuttle', 'Vickie Vaughn', 'record', 'discogs:8'),
             pair('Kyle Tuttle', 'Justin Myles Holmes', 'track', 'arthel:4masks', [('gh/silver-44.yaml', '', 'silver-44')])]
    credits = [('Kyle Tuttle', '5-string banjo', 'arthel:4masks', 'track', 'gh/silver-44.yaml'),
               ('Justin Myles Holmes', 'guitar; Guitar; vocals', 'arthel:4masks', 'track', 'gh/silver-44.yaml'),
               ('Molly Tuttle', 'Vocals', 'discogs:7', 'track', 'https://www.discogs.com/release/7'),
               ('Somebody Else', 'Bass', 'discogs:7', 'release', 'https://www.discogs.com/release/7')]
    g = _export(pairs, credits, pages={'4masks': '/wiki/4masks', 'Song:Silver 44': '/wiki/Song:Silver_44'})
    music = {m[0]: m for m in g['music']}
    assert music['discogs:7'][5] == 1 and music['discogs:7'][6] == 'https://www.discogs.com/release/7'
    assert 'epoch' not in g                                                     # no day handed down: no DRM period, and the graph says none
    # With the day the wiki defines: a CD of 2025 with no DRM-free release of its artist's on the internet is of the
    # DRM period (Justin, 20 Dec 2026), the same CD dated before it is not, and the graph says which day that was
    args = (credits, lambda n: n in ('Kyle Tuttle', 'Molly Tuttle'), {'Kyle Tuttle': 'banjo'}, ['Kyle Tuttle'], '2026-11', cc.song, {}, '2026-11-13', None)
    late = cg.export(pairs, TARGETS, *args, epoch=E)
    early = cg.export(pairs, dict(TARGETS, **{'discogs:7': dict(TARGETS['discogs:7'], date='1999')}), *args, epoch=E)
    assert {m[0]: m[5] for m in late['music']}['discogs:7'] == 0 and {m[0]: m[5] for m in early['music']}['discogs:7'] == 1
    assert late['epoch'] == early['epoch'] == E
    assert music['discogs:8'][5] == 0                                           # a file, of a kind nobody says
    assert music['arthel:4masks'][5:] == [2, 'gh/silver-44.yaml', '/wiki/4masks', '']        # no art said
    assert g['songs'] == {'Silver 44': '/wiki/Song:Silver_44'}
    names = [p[0] for p in g['people']]
    cast = dict(zip([m[0] for m in g['music']], g['cast']))
    assert [names[i] for i, _ in cast['arthel:4masks']] == ['Justin Myles Holmes', 'Kyle Tuttle']
    assert dict((names[i], r) for i, r in cast['arthel:4masks'])['Justin Myles Holmes'] == 'guitar; vocals'
    assert [names[i] for i, _ in cast['discogs:7']] == ['Molly Tuttle']         # only pickers the graph has a place for
    tie = next(ev for a, b, ev in g['ties'] if {names[a], names[b]} == {'Molly Tuttle', 'Vickie Vaughn'})
    assert [e[1] for e in tie] == [3, 1]                                        # the track first, the looser record after


def test_the_pages_asked_after_are_cryptograsss_records_and_their_songs():
    pairs = [pair('A', 'B', 'track', 'arthel:4masks', [('u', '', 'silver-44'), ('u', '', 'victory-ff7')]),
             pair('A', 'B', 'track', 'lma:tape1', [('u', '', '01. Not [a] title')])]
    assert cg.arthel_pages(pairs, TARGETS, cc.song) == ['4masks', 'Song:Silver 44', 'Song:Victory']


def test_only_a_cryptograss_records_own_track_plays_in_rabbithole():
    pairs = [pair('Kyle Tuttle', 'Justin Myles Holmes', 'track', 'arthel:4masks', [('gh/silver-44.yaml', '', 'silver-44')]),
             pair('Kyle Tuttle', 'Molly Tuttle', 'track', 'lma:tape2', [('https://archive.org/details/tape2', '', '01. Silver 44')]),
             pair('Molly Tuttle', 'Vickie Vaughn', 'track', 'discogs:7', [('u', '9', 'Victory')])]
    plays = {'Silver 44': 'QmSilver', '01. Silver 44': 'QmTaped', 'Victory': 'QmVictory', 'Unasked': 'QmNo'}
    assert _export(pairs, plays=plays)['plays'] == {'Silver 44': 'QmSilver'}      # not the tape's take, nor another label's record
    assert _export(pairs)['plays'] == {}


def test_a_show_says_its_own_name_and_where_it_was_and_a_record_says_neither():
    # Justin, #connectome, 21 Nov 2026: a show's name, city and venue, where its source has them
    assert cg.show_place('arthel:show:0-11908068', {'kind': 'show', 'title': 'Hello Decentralization', 'venue': 'chiva lounge',
                                                    'city': 'Barcelona, Catalonia'}) == ['Hello Decentralization', 'chiva lounge', 'Barcelona, Catalonia']
    # a tape's title is archive.org's sentence, not a name of its own; a title that is only the file's is none either
    assert cg.show_place('lma:tape1', {'kind': 'show', 'title': 'SGP Live at Grassfire on 2025-07-05', 'venue': 'Grassfire', 'city': ''}) == ['', 'Grassfire', '']
    assert cg.show_place('arthel:show:0-14628177', {'kind': 'show', 'title': '0-14628177', 'venue': '', 'city': ''}) is None
    assert cg.show_place('lma:tape2', {'kind': 'show', 'title': 'SGP Live at Grassfire'}) is None           # a store built before shows kept places
    assert cg.show_place('arthel:4masks', {'kind': 'record', 'title': '4masks', 'venue': 'x'}) is None
    targets = dict(TARGETS, **{'lma:tape1': dict(TARGETS['lma:tape1'], venue='Grassfire', city='Boone, NC')})
    pairs = [pair('Kyle Tuttle', 'Molly Tuttle', 'show', 'lma:tape1'), pair('Kyle Tuttle', 'Molly Tuttle', 'track', 'arthel:4masks', [('u', '', 'silver-44')])]
    g = cg.export(pairs, targets, [], lambda n: True, {}, [], '2026-11', cc.song, {}, '2026-11-21')
    rows = {m[0]: m for m in g['music']}
    assert rows['lma:tape1'][9] == ['', 'Grassfire', 'Boone, NC'] and len(rows['arthel:4masks']) == 9


def test_a_night_that_is_a_show_page_too_answers_to_the_pages_key_and_names_its_page():
    # connectome_store.one_night: the Bundy night goes by arthel's key, and says its Show: page among its formats
    bundy = {'kind': 'show', 'title': 'Justin Holmes at The Bundy Museum', 'date': 'block 25254342', 'grp': 'arthel:show:0-25254342',
             'artist': 'Justin Holmes and the Immutable String Band', 'formats': ['show page: Show:JustinHolmes-25254342']}
    targets = dict(TARGETS, **{'arthel:show:0-25254342': bundy})
    pairs = [pair('Kyle Tuttle', 'Molly Tuttle', 'show', 'arthel:show:0-25254342'), pair('Kyle Tuttle', 'Molly Tuttle', 'show', 'lma:tape1')]
    g = cg.export(pairs, targets, [], lambda n: True, {}, [], '2026-12', cc.song, {}, '2026-12-27')
    keys = [m[0] for m in g['music']]
    i = keys.index('arthel:show:0-25254342')
    assert g['aka'] == {'wiki:Show:JustinHolmes-25254342': i} and 'wiki:Show:JustinHolmes-25254342' not in keys
    assert g['music'][i][7] == '/wiki/Show%3AJustinHolmes-25254342'           # the night's own page on the wiki
    assert g['music'][i][5] == 2 and g['music'][keys.index('lma:tape1')][7] == ''    # as free as it was; a tape names no page
    assert cg.show_pages(['archive.org collection: etree', 'show page: Show:A-1', 'show page: Show:B-1']) == ['Show:A-1', 'Show:B-1']
    assert 'aka' not in _export([pair('Kyle Tuttle', 'Molly Tuttle', 'show', 'lma:tape1')])       # nothing said where no night has two keys


# ---- who a show is billed to: its acts, the main one first (Justin, #connectome, 26 Nov 2026, 02:15Z) ----

def test_an_act_is_led_by_the_one_its_name_names():
    people = ['Kyle Tuttle', 'Justin Myles Holmes', 'Bronwyn Keith-Hynes', 'Jason Carter']
    assert cg.lead_of('Kyle Tuttle', people) == 'Kyle Tuttle'
    assert cg.lead_of('Justin Holmes and the Immutable String Band', people) == 'Justin Myles Holmes'   # first and last name
    assert cg.lead_of('Justin Myles Holmes and The Immutable String Band', people) == 'Justin Myles Holmes'
    assert cg.lead_of('Bronwyn Keith-Hynes and Jason Carter', people) is None                       # two: no one leader
    assert cg.lead_of('BKH & JC', people) is None
    assert cg.lead_of('Yonder Mountain String Band', people) is None
    assert cg.band_short('Justin Holmes & his Band') == 'Justin Holmes'


def test_a_shows_acts_are_its_bands_the_main_one_first():
    targets = {'wiki:Show:B': {'kind': 'show', 'artist': 'Bronwyn Keith-Hynes and Jason Carter',
                               'bands': [{'title': 'Light the Wire', 'members': ['Alexa Toro']},
                                         {'title': 'BKH & JC', 'members': ['Bronwyn Keith-Hynes', 'Jason Carter', 'Nobody Here']}]},
               'lma:t': {'kind': 'show', 'artist': 'Kyle Tuttle', 'bands': []},
               'video:Q': {'kind': 'show', 'artist': '', 'bands': []},
               'discogs:1': {'kind': 'record', 'artist': 'Kyle Tuttle'}}
    cast = {'wiki:Show:B': {'Alexa Toro': [], 'Bronwyn Keith-Hynes': [], 'Jason Carter': []},
            'lma:t': {'Kyle Tuttle': [], 'Sam Leslie': []}, 'video:Q': {'Sam Leslie': [], 'Kyle Tuttle': []},
            'discogs:1': {'Kyle Tuttle': []}}
    pid = {n: i for i, n in enumerate(['Alexa Toro', 'Bronwyn Keith-Hynes', 'Jason Carter', 'Kyle Tuttle', 'Sam Leslie'])}
    used = ['discogs:1', 'lma:t', 'video:Q', 'wiki:Show:B']
    mid = {t: i for i, t in enumerate(used)}
    acts = cg.acts_of(targets, used, mid, cast, pid)
    # the act whose members the billing names comes first, though the page has it second; who isn't on stage isn't in it
    assert acts['3'] == [['BKH & JC', [1, 2], -1], ['Light the Wire', [0], -1]]
    assert acts['1'] == [['Kyle Tuttle', [3, 4], 3]]                  # a taper's tape: its artist, everyone on it
    assert '2' not in acts and '0' not in acts                         # a video is billed to nobody; a record isn't a show


def test_two_who_came_in_either_order_are_one_tie():
    # a band's lineup gave its pairs in the page's order, the store's own in the alphabet's: two rows for one pair, and
    # the viewer kept the later, the lineup alone (17 Dec 2026: Rob and Ronnie McCoury drawn as bandmates and no more)
    targets = dict(TARGETS, **{'era:B|': {'kind': 'era', 'title': 'B (current)', 'date': '', 'artist': 'B', 'grp': 'era:B|', 'formats': []}})
    pairs = [pair('Kyle Tuttle', 'Molly Tuttle', 'show', 'lma:tape1'), pair('Molly Tuttle', 'Kyle Tuttle', 'era', 'era:B|')]
    g = cg.export(pairs, targets, [], lambda n: True, {}, [], '2026-11', cc.song, {}, '2026-11-27')
    assert len(g['ties']) == 1
    assert sorted(g['music'][e[0]][1] for e in g['ties'][0][2]) == ['era', 'show']


def test_a_band_is_its_stints_and_where_a_source_names_it_and_makes_no_tie():
    pairs = [pair('Kyle Tuttle', 'Molly Tuttle', 'show', 'lma:tape1')]
    bands = [{'band': 'The Band', 'kind': 'regular', 'leader': 'Kyle Tuttle', 'offshoot_of': 'An Older Band', 'billed_as': ['Band, The'],
              'stints': [{'name': 'Kyle Tuttle', 'plays': 'banjo', 'from': '', 'until': ''},
                         {'name': 'Never Taped', 'plays': 'fiddle', 'from': '2015-11-10', 'until': '2025'}],
              'on': ['lma:tape1', 'discogs:nowhere']},
             {'band': 'A Band With A Page Only', 'stints': []}]
    g = cg.export(pairs, TARGETS, [], lambda n: True, {}, [], '2026-11', cc.song, {}, '2026-11-27', bands=bands)
    names = [p[0] for p in g['people']]
    assert names == ['Kyle Tuttle', 'Molly Tuttle', 'Never Taped']             # a member is a picker, tied to anyone or not
    assert g['bands'] == [['A Band With A Page Only', '', -1, '', [], [], [], []],
                          ['The Band', 'regular', 0, 'An Older Band', ['Band, The'],
                           [[0, 'banjo', '', ''], [2, 'fiddle', '2015-11-10', '2025']],
                           [[m[0] for m in g['music']].index('lma:tape1')], []]]    # only music the graph holds; no eras given
    assert len(g['ties']) == 1                                                  # a stint ties nobody to anybody
    assert 'bands' not in _export(pairs)                                        # and with no band, nothing is added



def test_export_says_when_each_source_was_read_and_nothing_where_the_store_does_not_say():
    pairs = [pair('Molly Tuttle', 'Vickie Vaughn', 'track', 'discogs:7', [('u', '9', "Girl, Have Money When You're Old")]),
             pair('Molly Tuttle', 'Vickie Vaughn', 'record', 'discogs:8')]
    g = cg.export(pairs, TARGETS, [], lambda n: True, {}, [], '2026-11', cc.song, {}, '2026-11-15')
    assert 'fetched' not in g                                  # a store from before it kept them: the graph as it was
    targets = dict(TARGETS, **{'discogs:7': dict(TARGETS['discogs:7'], fetched='2026-11-13T02:13:20Z')})
    g = cg.export(pairs, targets, [], lambda n: True, {}, [], '2026-11', cc.song, {}, '2026-11-15')
    assert dict(zip([m[0] for m in g['music']], g['fetched'])) == {'discogs:7': '2026-11-13T02:13:20Z', 'discogs:8': ''}


CC_ND = 'https://creativecommons.org/licenses/by-nc-nd/4.0/'
ITS_PAGE = 'Bandcamp: https://thesteelwheels.bandcamp.com/album/sideways'


def test_a_record_whose_own_bandcamp_page_states_a_creative_commons_licence_is_permanent():
    """Justin, #connectome, 2 Dec 2026, 00:11Z, of reading the licence off a record's Bandcamp page: "build it".
    The Steel Wheels' Sideways was drawn blue, by its LP on Discogs; its page says CC BY-NC-ND 4.0."""
    assert cg.tier('discogs:29959405', ['Vinyl (LP, Album)', ITS_PAGE, 'licence: ' + CC_ND]) == 2
    assert cg.tier('mb:x', ['Digital Media', ITS_PAGE, 'licence: ' + CC_ND]) == 2
    assert cg.tier('discogs:1', [ITS_PAGE, 'licence: https://creativecommons.org/publicdomain/zero/1.0/']) == 2
    assert cg.licence_of(['Vinyl (LP, Album)', ITS_PAGE, 'licence: ' + CC_ND]) == (CC_ND, ITS_PAGE[len('Bandcamp: '):])
    assert cg.licence_of(['Vinyl (LP, Album)']) == ('', '') and cg.licence_of(None) == ('', '')


def test_a_record_bandcamp_sells_is_full_and_a_licence_is_one_only_at_creative_commons():
    assert cg.tier('mb:x', ['Digital Media', ITS_PAGE]) == 1                 # sold as files with no DRM, all rights reserved
    assert cg.tier('discogs:1', ['File (AAC, Album)', ITS_PAGE]) == 1
    assert cg.tier('discogs:1', ['CD (Album, Promo)', ITS_PAGE]) == 1         # the promo is not it; the page is
    assert cg.tier('discogs:1', ['Digital Media']) == 0
    for not_one in ('licence: all rights reserved', 'licence: https://creativecommons.org.example/licenses/by/4.0/',
                    'licence: https://example.org/?https://creativecommons.org/licenses/by/4.0/', 'licence: ',
                    'licence: https://creativecommons.org/', 'License: ' + CC_ND):
        assert cg.tier('discogs:1', ['Digital Media', not_one]) == 0, not_one
        assert cg.licence_of([not_one]) == ('', '')


def test_export_says_which_music_has_a_licence_stated_and_where():
    targets = dict(TARGETS, **{'discogs:7': dict(TARGETS['discogs:7'], formats=TARGETS['discogs:7']['formats'] + [ITS_PAGE, 'licence: ' + CC_ND])})
    pairs = [pair('Molly Tuttle', 'Kyle Tuttle', 'track', 'discogs:7', [('u', '9', 'A Song')]),
             pair('Molly Tuttle', 'Kyle Tuttle', 'record', 'discogs:8')]
    args = (lambda n: True, {}, [], '2026-12', cc.song, {}, '2026-12-02')
    g = cg.export(pairs, targets, [], *args)
    at = [m[0] for m in g['music']].index('discogs:7')
    assert g['music'][at][5] == 2
    assert g['licences'] == {str(at): [CC_ND, 'https://thesteelwheels.bandcamp.com/album/sideways']}
    assert 'licences' not in cg.export(pairs, TARGETS, [], *args)             # no key while nothing has one


def test_a_78s_side_plays_from_archive_org_and_is_permanent_once_in_the_public_domain():
    # Justin, #connectome, 17 Dec 2026, 07:21Z (the Great 78 Project), and 4 Dec 2026, 08:09Z: "material ... which has
    # entered public domain through expiry"
    side = ['archive.org collection: 78rpm', '78 rpm: Coast 2010-B']
    assert cg.tier('78:78_two-timed_walt', side) == 1
    assert cg.tier('78:78_dying-cowboy_hb', side + ['public domain in the US (published 1925)']) == 2
    assert cg.tier('discogs:1', side + ['public domain in the US (published 1925)']) == 0      # the words alone are no tier
    assert cg.source_url('78:78_two-timed_walt') == 'https://archive.org/details/78_two-timed_walt'


def test_how_a_tape_was_made_is_one_letter_in_the_graph_and_its_words_are_kept_apart():
    targets = {"lma:a": {"kind": "show", "tape": {"source": "SBD", "taper": "Jon Koch", "made": "soundboard"}},
               "lma:b": {"kind": "show", "tape": {"source": "Tascam DR-05", "lineage": "x > flac"}},
               "lma:c": {"kind": "show", "tape": {"source": "sbd + aud", "made": "matrix"}},
               "lma:d": {"kind": "show"}, "mb:r": {"kind": "record"}}
    taped, said = cg.tapes(targets, ["mb:r", "lma:a", "lma:b", "lma:c", "lma:d", "lma:gone"])
    assert taped == {"1": "b", "3": "x"}                       # by its place among the music; a tape with no word has no letter
    assert said == {"lma:a": ["SBD", "", "Jon Koch", ""], "lma:b": ["Tascam DR-05", "x > flac", "", ""], "lma:c": ["sbd + aud", "", "", ""]}
    assert set(cg.TAPED.values()) == {"b", "x", "a", "m"}
