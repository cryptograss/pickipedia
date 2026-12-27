#!/usr/bin/env python3
"""
When each show was, for its card in the bacon graphs (Justin, #connectome, 21 Dec 2026, 03:07Z: "let's have a date
(and if known, a time) in the cards for shows").

A tape names its night as a day (2024-07-16), and the card says that day. A show dated by an Ethereum block height
(arthel's, a show page's, a video's) said only its year and its block. Here, at the cards' build, the block's own
time is read off mainnet, and graph.json carries, beside each such show and each show page that writes its day:

  nights   music index (as a string) -> [at, zone, day, clock, how, ahead]
           at     unix seconds: the time of the block the show is dated by, as mainnet has it; 0 where it wasn't read
           zone   the show's own clock, as its source names it (arthel's YAML: timezone); '' where none does
           day    'YYYY-MM-DD', the day the show's page writes (Template:Show date=), on the show's own clock; ''
           clock  'HH:MM', the time the page writes (show_time=), on the same clock; ''
           how    what the card may say of it: 'page', the page's own day and time; 'block', the block is the show's
                  moment, its day and time (arthel's, as arthel's own show pages say it; a page's that writes no
                  day); 'day', the block marks its day only (a video's: its upload puts the block at noon of the day
                  it names, ext.pickipediaReleases.deliverVideo.js)
           ahead  1 where the block is yet to come, and `at` is reckoned from the newest at twelve seconds a block

A block's time is the world's: a show at 9 PM in Nashville is the next day by it. So a card says the time on the
show's own clock, arthel's zone or the page's words, worked out in the reader's browser (connectome-core.js showWhen),
which knows every zone; and where no source names the show's clock, on the reader's own, named.

A mined block's time never changes. Each is kept in a file (--blocks) once it is 64 blocks deep, so a build asks only
for what's new. publicnode keeps nothing from before the Merge (21 Dec 2026: "pruned history unavailable: requested
11908068, earliest available 15500000"), so what it can't answer is asked of another (ETHEREUM_ARCHIVE_RPC, Blast's
public node by default), then of drpc. A chain that can't be read leaves out only `at`: a page's day still stands. Only the standard library and PyYAML.

    python3 tools/show_nights.py graph.json [arthel/src/data] [releases.json]     # print what would be attached
"""
import json
import os
import re
import sys
import urllib.request

RPCS = (os.environ.get('ETHEREUM_RPC', 'https://ethereum-rpc.publicnode.com'),
        os.environ.get('ETHEREUM_ARCHIVE_RPC', 'https://eth-mainnet.public.blastapi.io'),
        'https://eth.drpc.org')
AGENT = 'pickipedia-connectome (https://pickipedia.xyz/wiki/Cryptograss:Bacon_graphs)'
BATCH = 25          # calls in one request
SMALL = 3           # and in one request where that was refused: drpc's free plan takes no more (21 Dec 2026)
DEEP = 64           # a block this far under the newest is kept: two epochs, final
SLOT = 12           # seconds a block, since the Merge
A_DAY = re.compile(r'\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])')
A_CLOCK = re.compile(r'(?:[01]\d|2[0-3]):[0-5]\d')


def batch(url, calls):
    """[result or None, ...] for [(method, params), ...], asked of url in one request. A call the node refuses (a block
    it hasn't kept) is None; a request it refuses whole raises."""
    body = json.dumps([{'jsonrpc': '2.0', 'id': i, 'method': m, 'params': p} for i, (m, p) in enumerate(calls)]).encode()
    req = urllib.request.Request(url, data=body, headers={'Content-Type': 'application/json', 'User-Agent': AGENT})
    with urllib.request.urlopen(req, timeout=30) as r:
        got = json.load(r)
    if not isinstance(got, list):
        raise ValueError(f'{url} answered no batch: {str(got)[:200]}')
    out = [None] * len(calls)
    for x in got:
        if isinstance(x, dict) and isinstance(x.get('id'), int) and 0 <= x['id'] < len(calls):
            out[x['id']] = x.get('result')
    return out


def stamp(block):
    """(number, unix seconds) of an eth_getBlockByNumber answer; None for none."""
    try:
        return int(block['number'], 16), int(block['timestamp'], 16)
    except (TypeError, KeyError, ValueError):
        return None


def block_times(numbers, kept=None, call=batch, urls=RPCS):
    """({number: unix seconds} for the blocks mined, with kept's; the newest block as (number, seconds), or None). Each
    url is asked for what those before it didn't answer, BATCH blocks a request, or SMALL where it refuses that many;
    one that fails is passed over."""
    times, head = dict(kept or {}), None

    def ask(url, ns):
        for got in call(url, [('eth_getBlockByNumber', [hex(n), False]) for n in ns]):
            s = stamp(got)
            if s:
                times[s[0]] = s[1]

    for url in urls:
        try:
            if head is None:
                head = stamp(call(url, [('eth_getBlockByNumber', ['latest', False])])[0])
            want = sorted(n for n in set(numbers) if n not in times and (head is None or n <= head[0]))
            for i in range(0, len(want), BATCH):
                try:
                    ask(url, want[i:i + BATCH])
                except Exception:
                    for j in range(i, min(i + BATCH, len(want)), SMALL):
                        ask(url, want[j:j + SMALL])
        except Exception as err:                                    # the next may answer
            print(f'Show nights: {url} not read ({err})', file=sys.stderr)
    return times, head


def zones_of(arthel_data):
    """{graph key: zone} for arthel's shows whose YAML names their clock (timezone:)."""
    import yaml
    out, d = {}, os.path.join(arthel_data or '', 'shows')
    for fn in sorted(os.listdir(d)) if arthel_data and os.path.isdir(d) else []:
        if fn.endswith('.yaml'):
            with open(os.path.join(d, fn)) as f:
                zone = str((yaml.safe_load(f) or {}).get('timezone') or '').strip()
            if zone:
                out['arthel:show:' + fn[:-5]] = zone
    return out


def pages_of(releases):
    """{graph key: (day, clock)} for the show pages that write their day (connectome_store.show_page: said_day and
    said_clock), from the store's releases.json. A day as far as its month or year only is no day here."""
    out = {}
    for rel in releases or []:
        day, clock = str(rel.get('said_day') or ''), str(rel.get('said_clock') or '')
        if rel.get('show') and A_DAY.fullmatch(day):
            out['wiki:' + rel['show']] = (day, clock if A_CLOCK.fullmatch(clock) else '')
    return out


def nights(graph, zones, pages, times, head):
    """graph.json's nights (see the notes above), for the shows its music has."""
    out = {}
    # a night that is a Show: page and one of arthel's files at once goes by the file's key, and graph.json's aka
    # says which page's key is it too (connectome_store.one_night): the page's written day is that night's
    also = {}
    for alias, i in sorted((graph.get('aka') or {}).items()):
        also.setdefault(i, []).append(alias)
    for i, m in enumerate(graph.get('music') or []):
        if len(m) < 4 or m[1] != 'show':
            continue
        key, b = m[0], re.fullmatch(r'block (\d+)', str(m[3] or '').strip())
        day, clock = next((pages[k] for k in [key] + also.get(i, []) if k in pages), ('', ''))
        if not b and not day:
            continue                                                # a tape's day says itself
        at, ahead = 0, 0
        if b:
            n = int(b.group(1))
            if n in times:
                at = times[n]
            elif head and n > head[0]:
                at, ahead = head[1] + (n - head[0]) * SLOT, 1
        how = 'page' if day else ('day' if key.startswith('video:') else 'block')
        if how != 'page' and not at:
            continue                                                # nothing more than its year: as before
        out[str(i)] = [at, zones.get(key, ''), day, clock, how, ahead]
    return out


def into(graph, arthel_data=None, releases=None, blocks=None, call=batch, urls=RPCS):
    """The build's one call: attach graph.json's nights. releases: the store's releases.json, its path; blocks: the
    file mined blocks' times are kept in, its path. Nothing here fails the build: what can't be read is left out."""
    try:
        zones = zones_of(arthel_data)
    except Exception as err:
        print(f'Show nights: arthel\'s zones not read ({err})', file=sys.stderr)
        zones = {}
    try:
        with open(releases) as f:
            pages = pages_of(json.load(f))
    except Exception as err:
        if releases:
            print(f'Show nights: the show pages\' days not read ({err})', file=sys.stderr)
        pages = {}
    kept = {}
    if blocks and os.path.exists(blocks):
        try:
            with open(blocks) as f:
                kept = {int(k): int(v) for k, v in json.load(f).items()}
        except Exception as err:
            print(f'Show nights: the kept blocks not read ({err})', file=sys.stderr)
    numbers = {int(x.group(1)) for m in graph.get('music') or [] if len(m) > 3 and m[1] == 'show'
               for x in [re.fullmatch(r'block (\d+)', str(m[3] or '').strip())] if x}
    times, head = block_times(numbers, kept, call, urls) if numbers - set(kept) else (kept, None)
    graph['nights'] = nights(graph, zones, pages, times, head)
    if blocks:
        deep = {n: t for n, t in times.items() if n in kept or (head and n <= head[0] - DEEP)}
        if deep != kept:
            tmp = blocks + '.part'
            with open(tmp, 'w') as f:
                json.dump({str(n): deep[n] for n in sorted(deep)}, f)
            os.replace(tmp, blocks)
    said = graph['nights'].values()
    print(f"Show nights: {len(graph['nights'])} shows dated "
          f"({sum(1 for x in said if x[4] == 'page')} by their pages, {sum(1 for x in said if x[4] == 'block')} by their "
          f"blocks, {sum(1 for x in said if x[4] == 'day')} a day by a block, {sum(1 for x in said if x[5])} to come); "
          f"{len(numbers - set(times) - {n for n in numbers if head and n > head[0]})} blocks not read", file=sys.stderr)
    return graph['nights']


if __name__ == '__main__':
    with open(sys.argv[1]) as f:
        g = json.load(f)
    into(g, sys.argv[2] if len(sys.argv) > 2 else None, sys.argv[3] if len(sys.argv) > 3 else None)
    print(json.dumps(g['nights'], indent=1, ensure_ascii=False))
