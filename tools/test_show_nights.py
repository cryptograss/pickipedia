"""show_nights.py: when each show was, for its card. No network: the chain is a stand-in."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import show_nights as N  # noqa: E402

HEAD = (26676000, 1797822000)
PRUNED = 15500000           # publicnode keeps nothing under this


def chain(times, head=HEAD, keeps_from=0, most=None, asked=None, down=()):
    """A node: blocks' times, the newest block, what it has kept, how many calls a request it takes."""
    def call(url, calls):
        if url in down:
            raise OSError('connection refused')
        if most is not None and len(calls) > most:
            raise OSError('HTTP Error 400: Batch of more than 3 requests are not allowed')
        out = []
        for method, params in calls:
            assert method == 'eth_getBlockByNumber' and params[1] is False
            if params[0] == 'latest':
                out.append({'number': hex(head[0]), 'timestamp': hex(head[1])})
                continue
            n = int(params[0], 16)
            if asked is not None:
                asked.append((url, n))
            ok = n in times and n >= keeps_from and n <= head[0]
            out.append({'number': hex(n), 'timestamp': hex(times[n])} if ok else None)
        return out
    return call


def show(key, date):
    return [key, 'show', '', date, key]


GRAPH = {'music': [
    show('arthel:show:0-20150677', 'block 20150677'),                   # 0: arthel's, its zone in its YAML
    show('lma:x2024-07-16', '2024-07-16'),                              # 1: a tape: its day says itself
    show('wiki:Show:KyleTuttle-26482267', 'block 26482267'),            # 2: a page that writes its day
    show('wiki:Show:AllmanBettsFamilyRevival-26531994', 'block 26531994'),   # 3: its day and its time
    show('wiki:Show: BronwynAndJason-24401908', 'block 24401908'),      # 4: a page that writes no day
    show('video:Qm1', 'block 20415961'),                                 # 5: a video: its day only
    ['arthel:rec', 'record', 'X', 'block 20150677', 'A record'],         # 6: no show
    show('arthel:show:0-26700000', 'block 26700000'),                   # 7: yet to come
    show('arthel:show:0-11908068', 'block 11908068'),                   # 8: before the Merge
    show('wiki:Show:TexLoganHouse-1965-06-17', '1965-06-17'),           # 9: no block, its day on its page
]}
TIMES = {20150677: 1719100811, 26482267: 1795490243, 26531994: 1796088671, 24401908: 1770430655, 20415961: 1722301139,
         11908068: 1614013201}
RELEASES = [{'show': 'Show:KyleTuttle-26482267', 'said_day': '2026-11-23', 'said_clock': ''},
            {'show': 'Show:AllmanBettsFamilyRevival-26531994', 'said_day': '2026-11-30', 'said_clock': '19:30'},
            {'show': 'Show: BronwynAndJason-24401908', 'said_day': '', 'said_clock': ''},
            {'show': 'Show:TexLoganHouse-1965-06-17', 'said_day': '1965-06-17', 'said_clock': ''},
            {'video': 'Qm1', 'performers': ['A', 'B']}]


def arthel(tmp_path):
    d = tmp_path / 'data' / 'shows'
    d.mkdir(parents=True)
    (d / '0-20150677.yaml').write_text('title: "A night"\ntimezone: "America/New_York"\n')
    (d / '0-26700000.yaml').write_text('title: "To come"\ntimezone: Europe/Berlin\n')
    (d / '0-11908068.yaml').write_text('title: "Hello Decentralization"\ntimezone: "Europe/Paris"\n')
    rel = tmp_path / 'releases.json'
    rel.write_text(json.dumps(RELEASES))
    return str(tmp_path / 'data'), str(rel)


def test_each_show_says_when_it_was_as_far_as_its_sources_do(tmp_path):
    data, rel = arthel(tmp_path)
    g = json.loads(json.dumps(GRAPH))
    got = N.into(g, data, rel, str(tmp_path / 'blocks.json'), call=chain(TIMES), urls=('a',))
    assert got == g['nights']
    assert got == {
        '0': [1719100811, 'America/New_York', '', '', 'block', 0],     # arthel's: the block is the show's moment
        '2': [1795490243, '', '2026-11-23', '', 'page', 0],            # the page's day; no time, as it writes none
        '3': [1796088671, '', '2026-11-30', '19:30', 'page', 0],
        '4': [1770430655, '', '', '', 'block', 0],                     # no day written: the block, on no named clock
        '5': [1722301139, '', '', '', 'day', 0],                       # a video's block marks its day
        '7': [HEAD[1] + (26700000 - HEAD[0]) * 12, 'Europe/Berlin', '', '', 'block', 1],   # reckoned: ahead
        '8': [1614013201, 'Europe/Paris', '', '', 'block', 0],
        '9': [0, '', '1965-06-17', '', 'page', 0],                     # before the chain: the page's day alone
    }


def test_a_night_that_goes_by_arthels_key_takes_the_day_its_show_page_writes(tmp_path):
    # connectome_store.one_night: the Bundy night is arthel:show:0-25254342 and answers to its page's key (graph.json's aka)
    d = tmp_path / 'data' / 'shows'
    d.mkdir(parents=True)
    (d / '0-25254342.yaml').write_text('title: "Justin Holmes at The Bundy Museum"\ntimezone: "America/New_York"\n')
    rel = tmp_path / 'releases.json'
    rel.write_text(json.dumps([{'show': 'Show:JustinHolmes-25254342', 'said_day': '2026-06-05', 'said_clock': '20:00'},
                               {'show': 'Show:KyleTuttle-26482267', 'said_day': '2026-11-23', 'said_clock': ''}]))
    g = {'music': [show('arthel:show:0-25254342', 'block 25254342'), show('wiki:Show:KyleTuttle-26482267', 'block 26482267')],
         'aka': {'wiki:Show:JustinHolmes-25254342': 0}}
    times = {25254342: 1780704011, 26482267: 1795490243}
    got = N.into(g, str(tmp_path / 'data'), str(rel), str(tmp_path / 'blocks.json'), call=chain(times), urls=('a',))
    assert got['0'] == [1780704011, 'America/New_York', '2026-06-05', '20:00', 'page', 0]     # the file's clock, the page's day and time
    assert got['1'] == [1795490243, '', '2026-11-23', '', 'page', 0]
    del g['aka']                                                    # no page of its own: the block, as before
    assert N.into(g, str(tmp_path / 'data'), str(rel), str(tmp_path / 'blocks.json'), call=chain(times), urls=('a',))['0'] == \
        [1780704011, 'America/New_York', '', '', 'block', 0]


def test_a_mined_block_is_asked_for_once_and_one_to_come_every_build(tmp_path):
    data, rel = arthel(tmp_path)
    blocks, asked = str(tmp_path / 'blocks.json'), []
    N.into(json.loads(json.dumps(GRAPH)), data, rel, blocks, call=chain(TIMES, asked=asked), urls=('a',))
    assert sorted(n for _, n in asked) == sorted(TIMES)                # the one to come is never asked for
    kept = json.load(open(blocks))
    assert kept == {str(n): t for n, t in sorted(TIMES.items())}       # each 64 blocks deep and more
    asked.clear()
    g = json.loads(json.dumps(GRAPH))
    N.into(g, data, rel, blocks, call=chain(TIMES, asked=asked), urls=('a',))
    assert asked == [] and g['nights']['7'][5] == 1                    # only the newest block, for the one to come
    # a block not yet 64 deep is said, and asked for again next time
    near = {**TIMES, 26675990: HEAD[1] - 120}
    g = {'music': [show('wiki:Show:X-26675990', 'block 26675990')]}
    N.into(g, data, rel, blocks, call=chain(near), urls=('a',))
    assert g['nights']['0'][0] == HEAD[1] - 120 and '26675990' not in json.load(open(blocks))


def test_what_one_node_hasnt_kept_is_asked_of_the_next_in_small_requests_where_it_takes_no_more(tmp_path):
    data, rel = arthel(tmp_path)
    nodes = {'publicnode': chain(TIMES, keeps_from=PRUNED), 'drpc': chain(TIMES, most=3)}
    asked = []

    def call(url, calls):
        asked.append((url, len(calls)))
        return nodes[url](url, calls)
    g = json.loads(json.dumps(GRAPH))
    N.into(g, data, rel, None, call=call, urls=('publicnode', 'drpc'))
    assert g['nights']['8'][0] == 1614013201                           # from before the Merge, by the second
    assert [n for url, n in asked if url == 'drpc'] == [1]             # it was asked only for that one block
    # the first down: the second is asked for all six, refuses six in one request, and answers three at a time
    nodes['publicnode'], asked[:] = chain(TIMES, down=('publicnode',)), []
    g = json.loads(json.dumps(GRAPH))
    N.into(g, data, rel, None, call=call, urls=('publicnode', 'drpc'))
    assert [n for url, n in asked if url == 'drpc'] == [1, 6, 3, 3]    # the newest, then all six, then three and three
    assert {k: v[0] for k, v in g['nights'].items()} == {'0': 1719100811, '2': 1795490243, '3': 1796088671,
                                                         '4': 1770430655, '5': 1722301139,
                                                         '7': HEAD[1] + (26700000 - HEAD[0]) * 12, '8': 1614013201,
                                                         '9': 0}


def test_a_chain_that_doesnt_answer_leaves_only_the_pages_days(tmp_path):
    data, rel = arthel(tmp_path)
    g = json.loads(json.dumps(GRAPH))
    N.into(g, data, rel, str(tmp_path / 'blocks.json'), call=chain(TIMES, down=('a', 'b')), urls=('a', 'b'))
    assert g['nights'] == {'2': [0, '', '2026-11-23', '', 'page', 0], '3': [0, '', '2026-11-30', '19:30', 'page', 0],
                           '9': [0, '', '1965-06-17', '', 'page', 0]}
    assert not os.path.exists(tmp_path / 'blocks.json')               # nothing new to keep
    # and with neither arthel nor the releases, the blocks still date their shows, on no named clock
    g = json.loads(json.dumps(GRAPH))
    N.into(g, None, None, None, call=chain(TIMES), urls=('a',))
    assert g['nights']['0'] == [1719100811, '', '', '', 'block', 0] and '9' not in g['nights']


def test_a_pages_day_is_a_whole_day_and_its_time_a_time():
    assert N.pages_of([{'show': 'Show:A', 'said_day': '1965', 'said_clock': '19:30'},
                       {'show': 'Show:B', 'said_day': '1965-06', 'said_clock': ''},
                       {'show': 'Show:C', 'said_day': '1965-06-17', 'said_clock': '7:30 PM'},
                       {'show': 'Show:D', 'said_day': '1965-06-17', 'said_clock': '19:30'},
                       {'video': 'Qm', 'said_day': '1965-06-17'}]) == {'wiki:Show:C': ('1965-06-17', ''),
                                                                      'wiki:Show:D': ('1965-06-17', '19:30')}
