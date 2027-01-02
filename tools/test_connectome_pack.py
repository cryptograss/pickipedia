"""Tests for connectome_pack.py: graph.json in fewer words, and back again."""
import json
import os
import subprocess
import sys

import pytest

sys.path.insert(0, os.path.dirname(__file__))
import connectome_pack as cp  # noqa: E402

CORE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'connectome', 'connectome-core.js')


def graph():
    """Five pickers: a record of four where two share songs, a night of three, a record two are on and not tied by, and a
    tie whose record's cast has only one of them."""
    return {
        'v': 1, 'built': '2027-01-02', 'people': [[n, 0, ''] for n in 'ABCDE'],
        'music': [['r:1', 'record'], ['lma:2', 'show'], ['r:3', 'record'], ['r:4', 'record'], ['r:5', 'record']],
        'cast': [[[0, 'banjo'], [1, ''], [2, ''], [4, '']], [[0, ''], [1, ''], [3, 'fiddle']], [[2, ''], [3, '']], [[0, '']], []],
        'ties': [
            [0, 1, [[0, 3, 1.5, ['Loser', 'Bertha']], [1, 2, 0.5, []]]],
            [0, 2, [[0, 1, 0.3333, []]]],
            [0, 3, [[1, 2, 0.5, []], [3, 1, 0.25, ['Loser']]]],
            [0, 4, [[0, 1, 0.3333, []]]],
            [1, 2, [[0, 3, 1, ['Bertha']]]],
            [1, 3, [[1, 2, 0.5, []]]],
            [1, 4, [[0, 1, 0.3333, []]]],
            [2, 4, [[0, 1, 0.3333, []]]],
        ],
        'fetched': ['2027-01-02T01:39:42Z', '', '2026-11-30T00:00:00Z', '', ''],
    }


def test_it_reads_back_as_the_graph_it_was():
    g = graph()
    p = cp.pack(g)
    assert cp.unpack(p) == cp.by_day(g)
    assert g == graph()                                                     # and the one it was given is as it was
    assert p['on'][1] == [[2, 0.5]]                                         # everybody alike: said once
    assert p['on'][2] == 0 and p['on'][4] == 0                              # on it, and not tied by it; nobody on it
    assert p['titles'] == ['Loser', 'Bertha']
    assert p['rest'] == [[0, 3, [[3, 1, 0.25, ['Loser']]]]]                 # D is on no cast of r:4
    assert p['fetched'] == ['2027-01-02', '', '2026-11-30', '', '']


def test_a_build_later_in_the_day_writes_the_same_file():
    later = graph()
    later['fetched'][0] = '2027-01-02T09:00:00Z'
    assert cp.pack(later) == cp.pack(graph())


def test_the_page_reads_it_as_the_build_does(tmp_path):
    cp.write(graph(), str(tmp_path / 'packed.json'))
    script = (f"import {{ readFileSync }} from 'node:fs'; import {{ unpack }} from {json.dumps('file://' + os.path.abspath(CORE))};"
              "const g = JSON.parse( readFileSync( process.argv[ 1 ], 'utf8' ) );"
              "console.log( JSON.stringify( [ unpack( g ), unpack( unpack( g ) ) ] ) );")
    said = subprocess.run(['node', '--input-type=module', '-e', script, str(tmp_path / 'packed.json')], capture_output=True, text=True, check=True)
    once, twice = json.loads(said.stdout)
    assert once == cp.by_day(graph()) and twice == once                     # a graph.json is given back as it is


def test_one_that_does_not_read_back_is_not_written(tmp_path):
    g = graph()
    g['ties'].reverse()                                                     # not in graph.json's order
    with pytest.raises(ValueError):
        cp.write(g, str(tmp_path / 'packed.json'))
    assert not (tmp_path / 'packed.json').exists()
