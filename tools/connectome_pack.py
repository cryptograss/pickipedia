#!/usr/bin/env python3
"""
graph.json in a sixth of the words, for the page that draws it: graph-packed.json.

    python3 tools/connectome_pack.py <graph.json> <graph-packed.json>

Justin, #connectome, 19 Nov 2026, 02:00Z: "let's do nothing for now, but let's agree to optimize like crazy at 1MB"; and
2 Jan 2027, 01:38Z, at 677 KB as served: "I think it's needed; load times are getting long."

Nine tenths of graph.json is its ties: each pair of pickers, and under it each record and show they share, how closely,
and the songs. A record with 130 pickers on it is written there 8,385 times, and nearly always with the same words. Here
each record or show is written once, in `on`, beside its place in `music`:

    0                      nobody on it is tied by it
    [ value ]              every two on it are tied by it alike
    [ values, runs ]       runs: [ which, how many, which, how many, ... ], over the pairs of its cast in order (the first
                           with the second, the first with the third, ...); which counts from 1, and 0 is a pair it
                           doesn't tie
    value                  [ how, weight, song, song, ... ], as a tie's own entry has them; a song by its number in `titles`

`rest` holds what that can't say, as ties are written in graph.json: a tie between two whom `cast` doesn't both have.
It is absent while there is none.

`fetched` keeps the day and drops the time: the page says the day, and the time was new with every build, so that
nobody's browser could ever keep the file. Written so, the same graph is the same file.

connectome-core.js's unpack() reads it back into graph.json's own words. write() reads it back too, and won't write one
that doesn't come out the same. graph.json itself stays, for everything else that reads it.
"""
import json
import sys


def by_day(graph):
    """graph.json as the page is to have it: when each source was read, to the day."""
    return dict(graph, fetched=[f[:10] for f in graph['fetched']]) if 'fetched' in graph else dict(graph)


def pack(graph):
    out = by_day(graph)
    ties, cast = out.pop('ties'), out.get('cast') or []
    at = [{p: i for i, (p, _) in enumerate(c)} for c in cast]
    shared, rest = [{} for _ in cast], []
    for a, b, evs in ties:
        for m, how, w, songs in evs:
            here = at[m] if m < len(at) else {}
            if a in here and b in here and here[a] < here[b] and (here[a], here[b]) not in shared[m]:
                shared[m][(here[a], here[b])] = (how, w, *songs)
            else:
                rest.append([a, b, [[m, how, w, songs]]])
    titles, number, on = [], {}, []
    for c, pairs in zip(cast, shared):
        values, runs = {}, []
        for i in range(len(c)):
            for j in range(i + 1, len(c)):
                v = pairs.get((i, j))
                n = 0 if v is None else values.setdefault(v, len(values) + 1)
                if runs and runs[-2] == n:
                    runs[-1] += 1
                else:
                    runs += [n, 1]
        rows = []
        for how, w, *songs in values:
            for s in songs:
                if s not in number:
                    number[s] = len(titles)
                    titles.append(s)
            rows.append([how, w, *(number[s] for s in songs)])
        on.append(0 if not rows else [rows[0]] if len(runs) == 2 else [rows, runs])
    out.update(packed=1, titles=titles, on=on)
    if rest:
        out['rest'] = rest
    return out


def unpack(packed):
    """graph.json again, with by_day's fetched. connectome-core.js's unpack() says the same in the page's language."""
    out = {k: v for k, v in packed.items() if k not in ('packed', 'titles', 'on', 'rest')}
    titles, ties = packed['titles'], {}
    for m, (said, c) in enumerate(zip(packed['on'], packed['cast'])):
        if not said:
            continue
        values, runs = said if len(said) == 2 else ([said[0]], [1, len(c) * (len(c) - 1) // 2])
        which = (n for k in range(0, len(runs), 2) for n in [runs[k]] * runs[k + 1])
        for i in range(len(c)):
            for j in range(i + 1, len(c)):
                n = next(which)
                if n:
                    how, w, *songs = values[n - 1]
                    ties.setdefault((c[i][0], c[j][0]), []).append([m, how, w, [titles[s] for s in songs]])
    for a, b, evs in packed.get('rest', []):
        ties.setdefault((a, b), []).extend(evs)
    out['ties'] = [[a, b, sorted(ev, key=lambda e: (-e[1], -e[2], e[0]))] for (a, b), ev in sorted(ties.items())]
    return out


def write(graph, path):
    packed = pack(graph)
    if unpack(packed) != by_day(graph):
        raise ValueError('graph-packed.json would not read back as graph.json')
    with open(path, 'w') as f:
        json.dump(packed, f, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    with open(sys.argv[1]) as f:
        write(json.load(f), sys.argv[2])
