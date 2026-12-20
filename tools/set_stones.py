#!/usr/bin/env python3
"""
Set stones, read off Arbitrum for the big graph: which show and set each is in, its three colours, the
message it was crystallized with, its favourite song, what was paid, who holds it, and when it was minted.

Justin, #connectome, 21 Nov 2026, 19:41Z: "let's definitely display them anywhere a show is displayed,
including connecting lines." So graph.json carries, beside each show that has stones:

  stones       music index -> [[token, set, [c1, c2, c3], message, favourite song, paid (ETH), holder, bearer,
               minted, ens], ...]
               c1..c3 index the NES palette, as arthel's stones do (setstone_color_palette.js). The favourite
               song is the set's songplay at the stone's index, as arthel's YAML writes it ("" where the set
               has none there). The holder is the address that owns it on chain. The bearer is the holder by
               name: the wiki's name for whoever's Primary ENS name is theirs (as arthel names holders), else
               their own ENS name, read back to the same address; "" where neither says, and the address
               stands for them. minted is [Arbitrum block, Ethereum block, unix time, transaction] of the
               stone's Transfer from nobody; [] where it wasn't found. ens is the ENS name the bearer is known by:
               the Primary ENS name the wiki names them by, else their own; "" where neither points at the holder.
               The front page's boxes find a holder by it and by the address (Justin, #connectome, 20 Dec 2026,
               19:54Z: "I'd like for the search boxes on the front page to also capture ENS names and addresses of
               merch holders").
  stones_read  {chain, contract, block, total}: the Arbitrum block every read was pinned to, and how many
               stones the contract says there are, so a reader can tell a stone the graph missed

A stone ties nobody to anybody: it sits beside its show, and gives no Bacon number. Who bears it comes first
wherever it is said, and when it was minted second (Justin, #connectome, 29 Nov 2026, 19:25Z: "When showing
set-stones, the most important thing to show is the bearer, and second-most are the details of when it was
minted, etc").

Read at the cards' build, not the store's: a stone minted today is on tomorrow's graph without the store
being built again. Only the standard library and PyYAML: the contract is read with eth_call and its
answers decoded here, and ENS's names are hashed here too (keccak256, below). The stones are worth more than
their bearers and mint blocks: a lookup of either that fails leaves them out, and the stones are placed as
before.

    python3 tools/set_stones.py ../arthel/src/data [wiki]      # print what would be attached
"""
import json
import os
import re
import sys
import urllib.parse
import urllib.request

CONTRACT = '0x39269b3FddFc9bf0626e5CFe4424aa51A77f7678'   # arthel src/build_logic/constants.js
RPC = os.environ.get('ARBITRUM_RPC', 'https://arb1.arbitrum.io/rpc')
MAINNET_RPC = os.environ.get('ETHEREUM_RPC', 'https://ethereum-rpc.publicnode.com')    # ENS lives on mainnet
DEPLOYED = 243818991         # the contract's first log (OwnershipTransferred, Arbitrum): no stone is older
LOG_SPAN = 9999999           # arb1.arbitrum.io answers eth_getLogs over at most 10,000,000 blocks at a time
TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'   # Transfer(address,address,uint256)
NOBODY = '0x' + '0' * 64     # a Transfer from here is a mint
ENS_REGISTRY = '0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e'
ENS_SEL = {'resolver': '0178b8bf', 'addr': '3b3b57de', 'name': '691f3431'}   # (bytes32) each: keccak256, as SEL

# keccak-256 selectors of the contract's view functions (arthel src/abi/setStoneABI.js), worked out once
SEL = {
    'getShowData': '528ba72f',            # getShowData(uint16,uint64)
    'getStonesBySetId': '82c9bceb',       # getStonesBySetId(uint16,uint64,uint8)
    'getStoneColor': 'f070228b',          # getStoneColor(uint256)
    'getCrystalizationMsg': '35970803',   # getCrystalizationMsg(uint256)
    'getFavoriteSong': '0ffea278',        # getFavoriteSong(uint256)
    'getPaidAmountWei': 'ab08298a',       # getPaidAmountWei(uint256)
    'ownerOf': '6352211e',                # ownerOf(uint256)
    'totalSupply': '18160ddd',            # totalSupply()
}


def rpc(method, params, url=RPC):
    body = json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': method, 'params': params}).encode()
    req = urllib.request.Request(url, body, {'content-type': 'application/json', 'user-agent': 'pickipedia-connectome'})
    with urllib.request.urlopen(req, timeout=30) as r:
        out = json.load(r)
    if 'error' in out:
        raise RuntimeError(out['error'])
    return out['result']


def words(hexdata):
    h = hexdata[2:] if hexdata.startswith('0x') else hexdata
    return [h[i:i + 64] for i in range(0, len(h), 64)]


def uints(hexdata):
    """A returned uint256[] (the only thing returned)."""
    w = words(hexdata)
    start = int(w[0], 16) // 32
    n = int(w[start], 16)
    return [int(x, 16) for x in w[start + 1:start + 1 + n]]


def string(hexdata):
    """A returned string (the only thing returned); '' for an empty answer."""
    if len(hexdata or '') < 2 + 128:
        return ''
    w = words(hexdata)
    start = int(w[0], 16) // 32
    n = int(w[start], 16)
    return bytes.fromhex(''.join(w[start + 1:])[:n * 2]).decode('utf-8', 'replace')


def show_parts(show_id):
    """'0-14628177' -> (0, 14628177); '0_7-123' asks for the first artist, as arthel's chain reading does."""
    m = re.fullmatch(r'(\d+)(?:_\d+)*-(\d+)', show_id)
    return (int(m.group(1)), int(m.group(2))) if m else None


def songplays(show_yaml, order):
    """The set's songplays by name, in the order arthel indexes them (every entry: teases and reprises too)."""
    sets = (show_yaml or {}).get('sets') or {}
    s = sets.get(order, sets.get(str(order))) or {}
    out = []
    for e in s.get('songplays') or []:
        out.append(e if isinstance(e, str) else (next(iter(e)) if isinstance(e, dict) and e else ''))
    return out


def eth(wei):
    """Wei as ETH, written short: 100000000000000000 -> '0.1'."""
    whole, frac = divmod(int(wei), 10 ** 18)
    return str(whole) + ('.' + str(frac).rjust(18, '0').rstrip('0') if frac else '')


def read(shows, call=rpc):
    """shows: {show id: its YAML}. Every stone in them, as of one block: {'read': {...}, 'stones': [...]}."""
    block = call('eth_blockNumber', [])

    def ask(fn, *args):
        return call('eth_call', [{'to': CONTRACT, 'data': '0x' + SEL[fn] + ''.join(format(int(a), '064x') for a in args)},
                                 block])

    stones = []
    for show_id in sorted(shows):
        parts = show_parts(show_id)
        if not parts:
            continue
        sets = int(words(ask('getShowData', *parts))[1], 16)
        for order in range(sets):
            for token in uints(ask('getStonesBySetId', *parts, order)):
                c = words(ask('getStoneColor', token))
                fav = int(ask('getFavoriteSong', token), 16)
                played = songplays(shows[show_id], order)
                stones.append({
                    'show': show_id, 'set': order, 'token': token,
                    'color': [int(c[0], 16), int(c[1], 16), int(c[2], 16)],
                    'message': string(ask('getCrystalizationMsg', token)),
                    'favorite': played[fav] if 0 <= fav < len(played) else '',
                    'paid': eth(int(ask('getPaidAmountWei', token), 16)),
                    'holder': '0x' + ask('ownerOf', token)[-40:],
                })
    return {'read': {'chain': 'arbitrum', 'contract': CONTRACT, 'block': int(block, 16),
                     'total': int(ask('totalSupply'), 16)},
            'stones': stones}


def mints(tokens, block, call=rpc):
    """When each stone was minted: {token: [Arbitrum block, Ethereum block, unix time, transaction]}. Its Transfer from
    nobody, looked for from the contract's first block up to `block` (the one read() was pinned to), a span at a time
    and oldest first, until every token asked for is found; the Ethereum block is the one Arbitrum's block says it
    was made under (l1BlockNumber), as the project keeps time (Cryptograss:Emergents/GeneralOrders)."""
    want, found, lo = set(tokens), {}, DEPLOYED
    while want - set(found) and lo <= block:
        hi = min(block, lo + LOG_SPAN)
        for log in call('eth_getLogs', [{'address': CONTRACT, 'fromBlock': hex(lo), 'toBlock': hex(hi),
                                         'topics': [TRANSFER, NOBODY]}]):
            token = int(log['topics'][3], 16)
            if token in want and token not in found:
                found[token] = (int(log['blockNumber'], 16), log['transactionHash'])
        lo = hi + 1
    out = {}
    for token, (b, tx) in sorted(found.items()):
        head = call('eth_getBlockByNumber', [hex(b), False])
        out[token] = [b, int(head.get('l1BlockNumber') or '0x0', 16), int(head['timestamp'], 16), tx]
    return out


# Keccak-256 as Ethereum hashes (not NIST's SHA3-256, which pads otherwise; hashlib has only that): for ENS's names.
_RC = [0x0000000000000001, 0x0000000000008082, 0x800000000000808A, 0x8000000080008000, 0x000000000000808B,
       0x0000000080000001, 0x8000000080008081, 0x8000000000008009, 0x000000000000008A, 0x0000000000000088,
       0x0000000080008009, 0x000000008000000A, 0x000000008000808B, 0x800000000000008B, 0x8000000000008089,
       0x8000000000008003, 0x8000000000008002, 0x8000000000000080, 0x000000000000800A, 0x800000008000000A,
       0x8000000080008081, 0x8000000000008080, 0x0000000080000001, 0x8000000080008008]
_ROT = [[0, 36, 3, 41, 18], [1, 44, 10, 45, 2], [62, 6, 43, 15, 61], [28, 55, 25, 21, 56], [27, 20, 39, 8, 14]]
_M64 = (1 << 64) - 1


def keccak256(data):
    rate = 136
    msg = bytearray(data) + b'\x01'
    msg += bytes(-len(msg) % rate)
    msg[-1] |= 0x80
    a = [0] * 25                                                   # lane (x, y) at x + 5y
    for off in range(0, len(msg), rate):
        for i in range(rate // 8):
            a[i] ^= int.from_bytes(msg[off + 8 * i:off + 8 * i + 8], 'little')
        for rc in _RC:
            c = [a[x] ^ a[x + 5] ^ a[x + 10] ^ a[x + 15] ^ a[x + 20] for x in range(5)]
            d = [c[(x - 1) % 5] ^ (((c[(x + 1) % 5] << 1) | (c[(x + 1) % 5] >> 63)) & _M64) for x in range(5)]
            a = [a[i] ^ d[i % 5] for i in range(25)]
            b = [0] * 25
            for x in range(5):
                for y in range(5):
                    r, v = _ROT[x][y], a[x + 5 * y]
                    b[y + 5 * ((2 * x + 3 * y) % 5)] = ((v << r) | (v >> (64 - r))) & _M64 if r else v
            a = [b[i] ^ (~b[(i + 1) % 5 + 5 * (i // 5)] & b[(i + 2) % 5 + 5 * (i // 5)]) for i in range(25)]
            a[0] ^= rc
    return b''.join(a[i].to_bytes(8, 'little') for i in range(4))


def namehash(name):
    node = bytes(32)
    for label in reversed(name.split('.') if name else []):
        node = keccak256(node + keccak256(label.encode()))
    return node


def _ens(to, fn, node, call):
    return call('eth_call', [{'to': to, 'data': '0x' + ENS_SEL[fn] + node.hex()}, 'latest'])


def _resolver(node, call):
    got = _ens(ENS_REGISTRY, 'resolver', node, call)
    return '0x' + got[-40:] if got and int(got, 16) else ''


def ens_address(name, call):
    """The address an ENS name points at, or ''. Plain lowercase names only: anything else ENS would have to
    normalise first (ENSIP-15), and is left alone."""
    name = (name or '').strip().lower()
    if not re.fullmatch(r'[a-z0-9-]+(\.[a-z0-9-]+)+', name):
        return ''
    node = namehash(name)
    res = _resolver(node, call)
    got = _ens(res, 'addr', node, call) if res else ''
    return '0x' + got[-40:] if got and int(got, 16) else ''


def ens_name(address, call):
    """An address's own ENS name (its reverse record), where that name points back at it; '' otherwise."""
    node = namehash(address.lower()[2:] + '.addr.reverse')
    res = _resolver(node, call)
    name = string(_ens(res, 'name', node, call)) if res else ''
    return name if name and ens_address(name, call).lower() == address.lower() else ''


def wiki_ens(wiki, get=None):
    """{ENS name: the wiki's name for them}: each page that says its [[Primary ENS name::...]], by its [[Has display
    name::...]] or else its title (as arthel's chain reading asks the wiki, fetchWikiAddressMap)."""
    query = '[[Primary ENS name::+]]|?Primary ENS name|?Has display name|limit=500'
    url = wiki.rstrip('/') + '/api.php?' + urllib.parse.urlencode({'action': 'ask', 'query': query, 'format': 'json'})
    if get is None:
        def get(u):
            req = urllib.request.Request(u, headers={'user-agent': 'pickipedia-connectome'})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
    out = {}
    for title, page in sorted((((get(url) or {}).get('query') or {}).get('results') or {}).items()):
        said = page.get('printouts') or {}
        shown = (said.get('Has display name') or [title])[0]
        for ens in said.get('Primary ENS name') or []:
            if isinstance(ens, str) and ens:
                out[ens.lower()] = shown
    return out


def mainnet(method, params):
    return rpc(method, params, MAINNET_RPC)


def named(holders, known, call=mainnet):
    """{holder: (bearer, ens)}: whom the wiki knows by an ENS name that points at the holder, by that name; else the
    holder's own ENS name, twice; nobody where neither says. One name that can't be looked up is skipped, not the
    rest."""
    by_address = {}
    for ens, shown in sorted(known.items()):
        try:
            at = ens_address(ens, call)
        except Exception:
            continue
        if at:
            by_address.setdefault(at.lower(), (shown, ens))
    out = {}
    for h in sorted(set(holders)):
        if h.lower() in by_address:
            out[h] = by_address[h.lower()]
            continue
        try:
            name = ens_name(h, call)
        except Exception:
            name = ''
        if name:
            out[h] = (name, name)
    return out


def bearers(holders, known, call=mainnet):
    """{holder: name}: whom the wiki knows by an ENS name that points at the holder; else the holder's own ENS name;
    nobody where neither says (named)."""
    return {h: shown for h, (shown, _) in named(holders, known, call).items()}


def load_shows(arthel_data):
    import yaml
    out = {}
    d = os.path.join(arthel_data, 'shows')
    for fn in sorted(os.listdir(d)) if os.path.isdir(d) else []:
        if fn.endswith('.yaml'):
            with open(os.path.join(d, fn)) as f:
                out[fn[:-5]] = yaml.safe_load(f) or {}
    return out


def attach(graph, got):
    """Put what read() found into graph.json, beside the shows the graph has. Returns how many were placed."""
    at = {m[0]: i for i, m in enumerate(graph.get('music') or [])}
    placed = {}
    n = 0
    for s in sorted(got['stones'], key=lambda s: (s['show'], s['set'], s['token'])):
        i = at.get('arthel:show:' + s['show'])
        if i is None:
            continue
        placed.setdefault(str(i), []).append([s['token'], s['set'], s['color'], s['message'], s['favorite'], s['paid'],
                                              s['holder'], (got.get('bearers') or {}).get(s['holder'], ''),
                                              (got.get('minted') or {}).get(s['token'], []),
                                              (got.get('ens') or {}).get(s['holder'], '')])
        n += 1
    graph['stones'] = placed
    graph['stones_read'] = got['read']
    return n


def into(graph, arthel_data, call=rpc, wiki=None, eth=mainnet, get=None):
    """The build's one call: read and attach; a chain that can't be read leaves the graph as it was, and says so. When
    each was minted is looked up on the same chain, and who bears it by the wiki (wiki, its address) and ENS (eth):
    either that fails leaves only itself out."""
    try:
        got = read(load_shows(arthel_data), call)
    except Exception as err:                                       # the graph is worth more than its stones
        print(f'Set stones: not read ({err})', file=sys.stderr)
        return None
    try:
        got['minted'] = mints([s['token'] for s in got['stones']], got['read']['block'], call)
    except Exception as err:
        print(f'Set stones: when they were minted, not found ({err})', file=sys.stderr)
    if wiki:
        try:
            who = named([s['holder'] for s in got['stones']], wiki_ens(wiki, get), eth)
            got['bearers'] = {h: shown for h, (shown, _) in who.items()}
            got['ens'] = {h: ens for h, (_, ens) in who.items()}
        except Exception as err:
            print(f'Set stones: their bearers, not named ({err})', file=sys.stderr)
    n = attach(graph, got)
    print(f"Set stones: {n} of {got['read']['total']} placed, read at Arbitrum block {got['read']['block']}; "
          f"{len(got.get('minted') or {})} mints found, {len(got.get('bearers') or {})} bearers named", file=sys.stderr)
    return n


if __name__ == '__main__':
    g = {'music': [['arthel:show:' + k, 'show'] for k in sorted(load_shows(sys.argv[1]))]}
    into(g, sys.argv[1], wiki=sys.argv[2] if len(sys.argv) > 2 else 'https://pickipedia.xyz/')
    print(json.dumps(g.get('stones'), indent=1, ensure_ascii=False))
