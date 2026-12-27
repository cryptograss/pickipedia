"""Tests for set_stones.py: the contract's answers decoded, a favourite song found in its set, the stones placed
beside the graph's shows, and a chain that can't be read leaving the graph alone.

No network: the chain is handed in. python3 -m pytest -q test_set_stones.py
"""
import set_stones as ss


def word(n):
    return format(n, '064x')


def enc_uints(xs):
    return '0x' + word(32) + word(len(xs)) + ''.join(word(x) for x in xs)


def enc_string(s):
    b = s.encode().hex()
    return '0x' + word(32) + word(len(s.encode())) + b.ljust(((len(b) + 63) // 64) * 64 or 64, '0')


SCHELLING = {'sets': {0: {'songplays': ["Rueben's Train", {'Terrapin Station': {'mode': 'tease'}},
                                        {'From Bill to Brewster': {'mode': 'reprise'}}]}}}


def chain(stones, sets=1, total=None):
    """A fake Arbitrum: stones {token: (set, colours, message, favourite index, wei, holder)}, one show of `sets`."""
    seen = []

    def call(method, params):
        seen.append(params[-1] if params else None)
        if method == 'eth_blockNumber':
            return hex(526324266)
        data = params[0]['data'][2:]
        sel, args = data[:8], [int(data[8 + i:8 + i + 64], 16) for i in range(0, len(data) - 8, 64)]
        if sel == ss.SEL['getShowData']:
            return '0x' + word(0) + word(sets) + word(10 ** 17) + word(160) + word(192) + word(0) + word(0)
        if sel == ss.SEL['getStonesBySetId']:
            return enc_uints([t for t, s in sorted(stones.items()) if s[0] == args[2]])
        s = stones[args[0]] if args else None
        if sel == ss.SEL['getStoneColor']:
            return '0x' + ''.join(word(c) for c in s[1])
        if sel == ss.SEL['getCrystalizationMsg']:
            return enc_string(s[2])
        if sel == ss.SEL['getFavoriteSong']:
            return '0x' + word(s[3])
        if sel == ss.SEL['getPaidAmountWei']:
            return '0x' + word(s[4])
        if sel == ss.SEL['ownerOf']:
            return '0x' + '0' * 24 + s[5]
        if sel == ss.SEL['totalSupply']:
            return '0x' + word(len(stones) if total is None else total)
        raise AssertionError('unasked ' + sel)
    call.seen = seen
    return call


def graph():
    return {'music': [['lma:x', 'show'], ['arthel:show:0-21940657', 'show'], ['arthel:record', 'record']]}


def test_a_stone_is_read_with_its_show_set_colours_message_favourite_price_and_holder():
    call = chain({4: (0, [23, 10, 34], 'Loved dancing with Z to this diddy.', 2, 10 ** 17, '839395e2' + '0' * 32)})
    got = ss.read({'0-21940657': SCHELLING}, call)
    assert got['read'] == {'chain': 'arbitrum', 'contract': ss.CONTRACT, 'block': 526324266, 'total': 5 - 4}
    assert got['stones'] == [{'show': '0-21940657', 'set': 0, 'token': 4, 'color': [23, 10, 34],
                              'message': 'Loved dancing with Z to this diddy.',
                              'favorite': 'From Bill to Brewster',   # index 2: teases and reprises count, as arthel's do
                              'paid': '0.1', 'holder': '0x839395e2' + '0' * 32}]


def test_every_read_is_pinned_to_one_block():
    call = chain({4: (0, [1, 2, 3], '', 0, 10 ** 17, 'ab' * 20)})
    ss.read({'0-21940657': SCHELLING}, call)
    assert set(call.seen[1:]) == {hex(526324266)}


def test_a_favourite_past_the_set_list_is_left_empty_not_guessed():
    call = chain({0: (0, [1, 2, 3], '', 9, 10 ** 17, 'ab' * 20)})
    assert ss.read({'0-21940657': SCHELLING}, call)['stones'][0]['favorite'] == ''


def test_a_show_of_several_artists_asks_for_the_first_and_a_strange_file_name_is_skipped():
    assert ss.show_parts('0_7-20550008') == (0, 20550008)
    assert ss.show_parts('notes') is None


def test_wei_reads_as_short_eth():
    assert ss.eth(10 ** 17) == '0.1' and ss.eth(2 * 10 ** 18) == '2' and ss.eth(1234500000000000000) == '1.2345'


def test_stones_sit_beside_the_graphs_own_show_and_nowhere_else():
    g = graph()
    got = {'read': {'block': 1, 'total': 3}, 'stones': [
        {'show': '0-21940657', 'set': 1, 'token': 7, 'color': [1, 2, 3], 'message': 'b', 'favorite': '', 'paid': '0.1',
         'holder': '0xb'},
        {'show': '0-21940657', 'set': 0, 'token': 4, 'color': [4, 5, 6], 'message': 'a', 'favorite': 'X', 'paid': '0.1',
         'holder': '0xa'},
        {'show': '0-1', 'set': 0, 'token': 9, 'color': [7, 8, 9], 'message': '', 'favorite': '', 'paid': '0.1',
         'holder': '0xc'}]}
    assert ss.attach(g, got) == 2
    assert g['stones'] == {'1': [[4, 0, [4, 5, 6], 'a', 'X', '0.1', '0xa', '', [], ''], [7, 1, [1, 2, 3], 'b', '', '0.1', '0xb', '', [], '']]}
    assert g['stones_read'] == {'block': 1, 'total': 3}
    # who bears each, the ENS name they go by, and when it was minted, where they were found: after the rest
    got.update(bearers={'0xa': 'Justin Myles Holmes'}, ens={'0xa': 'justinholmes.eth'}, minted={7: [266351073, 21018565, 1729569306, '0xt']})
    ss.attach(g, got)
    assert g['stones']['1'] == [[4, 0, [4, 5, 6], 'a', 'X', '0.1', '0xa', 'Justin Myles Holmes', [], 'justinholmes.eth'],
                                [7, 1, [1, 2, 3], 'b', '', '0.1', '0xb', '', [266351073, 21018565, 1729569306, '0xt'], '']]


def test_a_stone_lands_on_a_night_whose_band_only_its_show_page_names(tmp_path):
    # Dee's (magent, #merch.table, 27 Dec 2026): arthel's file names no band, the Show: page does. The store makes them
    # one night under arthel's key (connectome_store.one_night), the key a stone is struck under.
    import connectome_card as cc
    import connectome_graph as cg
    import connectome_store as cs
    d = tmp_path / 'shows'
    d.mkdir()
    (d / '0-26983638.yaml').write_text('title: "Justin Holmes\' immutable strings at Dee\'s"\nvenue: "Dee\'s Country Cocktail Lounge"\n')
    page = {'show': 'Show:JustinHolmes-26983638', 'block': '26983638', 'artist': "Justin Holmes' immutable strings", 'venue': '',
            'ensemble': {'Justin Holmes': ['guitar'], 'Skyler Golden': ['bass']},
            'bands': [{'title': "Justin Holmes' immutable strings", 'members': ['Justin Holmes', 'Skyler Golden']}]}
    assert cs.from_arthel(str(tmp_path)) == []                                # the file alone puts nobody on stage
    rows = cs.one_night(cs.from_releases([page]), [page], str(tmp_path), say=lambda *a: None)
    targets = {r['target']['id']: dict(r['target'], grp=r['target']['group']) for r in rows}
    assert list(targets) == ['arthel:show:0-26983638']
    people = sorted({r['person'] for r in rows})
    pairs = [{'a': people[0], 'b': people[1], 'kind': 'show', 'target': 'arthel:show:0-26983638', 'tracks': []}]
    g = cg.export(pairs, targets, [], lambda n: True, {}, [], '2026-12', cc.song, {}, '2026-12-27')
    got = {'read': {'block': 1, 'total': 1}, 'stones': [
        {'show': '0-26983638', 'set': 0, 'token': 6, 'color': [1, 2, 3], 'message': 'at the table', 'favorite': '', 'paid': '0.1', 'holder': '0xf'}]}
    assert ss.attach(g, got) == 1
    i = [m[0] for m in g['music']].index('arthel:show:0-26983638')
    assert g['stones'] == {str(i): [[6, 0, [1, 2, 3], 'at the table', '', '0.1', '0xf', '', [], '']]}
    assert g['aka'] == {'wiki:Show:JustinHolmes-26983638': i}


def test_a_chain_that_cannot_be_read_leaves_the_graph_as_it_was(tmp_path):
    (tmp_path / 'shows').mkdir()
    (tmp_path / 'shows' / '0-21940657.yaml').write_text('title: x\n')

    def down(method, params):
        raise OSError('no route to host')
    g = graph()
    assert ss.into(g, str(tmp_path), down) is None
    assert 'stones' not in g and 'stones_read' not in g


def test_keccak_is_ethereums_and_names_hash_as_ens_hashes_them():
    assert ss.keccak256(b'').hex() == 'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470'
    assert ss.keccak256(b'abc').hex() == '4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45'
    # across the rate's edge (136 bytes), as viem hashes them
    assert ss.keccak256(b'y' * 135).hex() == '381d81af29434d050b0d038b59157d96015ad07ad6f4267838db2d3c245d383a'
    assert ss.keccak256(b'y' * 136).hex() == '299eb9c75467c19fbc1653d67b1f49ff3bb50fc9c1c9ce98c205e5ac6a05b9c8'
    assert ss.namehash('').hex() == '0' * 64
    assert ss.namehash('eth').hex() == '93cdeb708b7545dc668eb9280176169d1c33cfd8ed6f04690a0bcc88a93fc4ae'
    assert ss.namehash('justinholmes.eth').hex() == '44b0cd4063fc4176b82dc24901bd6a045c2acfbeecdde3f718f34118d3d3969f'
    # the selectors written down by hand are the ones the hash gives
    for fn, sel in ss.ENS_SEL.items():
        assert ss.keccak256(f'{fn}(bytes32)'.encode()).hex()[:8] == sel
    assert ss.keccak256(b'Transfer(address,address,uint256)').hex() == ss.TRANSFER[2:]
    assert ss.keccak256(b'ownerOf(uint256)').hex()[:8] == ss.SEL['ownerOf']


def logs_chain(minted, top=300000000):
    """A fake Arbitrum for mints: minted {token: (block, tx)}; eth_getLogs answers a span, as arb1 does, and no wider."""
    asked = []

    def call(method, params):
        if method == 'eth_getLogs':
            q = params[0]
            lo, hi = int(q['fromBlock'], 16), int(q['toBlock'], 16)
            assert hi - lo < 10000000 and q['topics'] == [ss.TRANSFER, ss.NOBODY] and q['address'] == ss.CONTRACT
            asked.append((lo, hi))
            return [{'blockNumber': hex(b), 'transactionHash': tx, 'topics': [ss.TRANSFER, ss.NOBODY, '0x' + '0' * 24 + 'ab' * 20,
                     '0x' + word(t)]} for t, (b, tx) in sorted(minted.items()) if lo <= b <= hi]
        if method == 'eth_getBlockByNumber':
            b = int(params[0], 16)
            return {'timestamp': hex(1700000000 + b // 4), 'l1BlockNumber': hex(20000000 + b // 48)}
        raise AssertionError(method)
    call.asked = asked
    return call


def test_a_stone_was_minted_where_its_transfer_from_nobody_is_and_the_looking_stops_once_all_are_found():
    call = logs_chain({0: (247711350, '0xa'), 3: (266351073, '0xb'), 9: (299000000, '0xc')})
    got = ss.mints([0, 3], 300000000, call)
    assert got == {0: [247711350, 20000000 + 247711350 // 48, 1700000000 + 247711350 // 4, '0xa'],
                   3: [266351073, 20000000 + 266351073 // 48, 1700000000 + 266351073 // 4, '0xb']}
    assert call.asked[0][0] == ss.DEPLOYED                        # from the contract's first block, oldest first
    assert call.asked[-1][0] <= 266351073 <= call.asked[-1][1]     # and no further than the last one asked for
    assert len(call.asked) == 3
    # one never minted is looked for up to the block the stones were read at, and no further
    call = logs_chain({0: (247711350, '0xa')})
    assert ss.mints([0, 5], 270000000, call) == {0: [247711350, 20000000 + 247711350 // 48, 1700000000 + 247711350 // 4, '0xa']}
    assert call.asked[-1][1] == 270000000


def ens_chain(forward, reverse):
    """A fake mainnet: forward {name: address}, reverse {address: name}, each behind one resolver."""
    nodes = {ss.namehash(n): ('addr', a) for n, a in forward.items()}
    nodes.update({ss.namehash(a.lower()[2:] + '.addr.reverse'): ('name', n) for a, n in reverse.items()})

    def call(method, params):
        assert method == 'eth_call'
        to, data = params[0]['to'], params[0]['data'][2:]
        sel, node = data[:8], bytes.fromhex(data[8:])
        if to == ss.ENS_REGISTRY:
            assert sel == ss.ENS_SEL['resolver']
            return '0x' + word(int('5e' * 20, 16) if node in nodes else 0)
        kind, value = nodes[node]
        if sel == ss.ENS_SEL['addr']:
            return '0x' + '0' * 24 + value[2:].lower() if kind == 'addr' else '0x' + word(0)
        if sel == ss.ENS_SEL['name']:
            return enc_string(value) if kind == 'name' else '0x'
        raise AssertionError(sel)
    return call


def test_a_bearer_is_the_wikis_name_for_them_else_their_own_ens_name_and_else_nobody():
    justin, griff, liar, stranger = '0x' + '4f' * 20, '0x' + '83' * 20, '0x' + '6c' * 20, '0x' + '12' * 20
    call = ens_chain({'justinholmes.eth': justin, 'griff.eth': griff, 'someoneelse.eth': stranger},
                     {griff: 'griff.eth', liar: 'someoneelse.eth', justin: 'whatever.eth'})
    known = {'justinholmes.eth': 'Justin Myles Holmes'}
    assert ss.bearers([justin, griff, liar, stranger.upper().replace('0X', '0x')], known, call) == {
        justin: 'Justin Myles Holmes',   # the wiki's name, over any ENS name of their own
        griff: 'griff.eth'}              # their own name, which points back at them; liar's points elsewhere: nobody
    # a name ENS would have to normalise is left alone, not guessed at
    assert ss.ens_address('Émile.eth', call) == ''


def test_a_holder_goes_by_the_ens_name_that_named_them_for_the_front_pages_boxes():
    justin, griff, liar, stranger = '0x' + '4f' * 20, '0x' + '83' * 20, '0x' + '6c' * 20, '0x' + '12' * 20
    call = ens_chain({'justinholmes.eth': justin, 'griff.eth': griff, 'someoneelse.eth': stranger},
                     {griff: 'griff.eth', liar: 'someoneelse.eth', justin: 'whatever.eth'})
    assert ss.named([justin, griff, liar], {'justinholmes.eth': 'Justin Myles Holmes'}, call) == {
        justin: ('Justin Myles Holmes', 'justinholmes.eth'),   # the wiki's Primary ENS name, not the reverse record
        griff: ('griff.eth', 'griff.eth')}                     # liar's own name points elsewhere: no name to find them by


def test_the_wiki_says_whose_ens_name_is_whose():
    answer = {'query': {'results': {
        'Justin Myles Holmes': {'printouts': {'Primary ENS name': ['justinholmes.eth'], 'Has display name': ['Justin Myles Holmes']}},
        'Skyler Golden': {'printouts': {'Primary ENS name': ['SkylerGolden.eth'], 'Has display name': []}}}}}
    asked = []
    assert ss.wiki_ens('https://pickipedia.xyz/', lambda u: asked.append(u) or answer) == {
        'justinholmes.eth': 'Justin Myles Holmes', 'skylergolden.eth': 'Skyler Golden'}
    assert asked[0].startswith('https://pickipedia.xyz/api.php?action=ask&query=%5B%5BPrimary+ENS+name')


def test_a_mint_or_a_bearer_that_cannot_be_looked_up_leaves_the_stones_as_they_were(tmp_path):
    (tmp_path / 'shows').mkdir()
    (tmp_path / 'shows' / '0-21940657.yaml').write_text('title: x\n')
    stones = chain({4: (0, [1, 2, 3], '', 0, 10 ** 17, 'ab' * 20)})

    def call(method, params):
        if method in ('eth_getLogs', 'eth_getBlockByNumber'):
            raise OSError('range too wide')
        return stones(method, params)

    def no_wiki(url):
        raise OSError('wiki down')
    g = graph()
    assert ss.into(g, str(tmp_path), call, wiki='https://pickipedia.xyz/', get=no_wiki) == 1
    assert g['stones'] == {'1': [[4, 0, [1, 2, 3], '', '', '0.1', '0x' + 'ab' * 20, '', [], '']]}
