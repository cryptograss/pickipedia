"""Tests for song_index.py: every tape's songs by name, for Rabbithole's search box.

What these guard: a song is named as Rabbithole names it (tracksOf: the original's title, else its file's name,
in running order, what is only between songs and short left out); a drawn tape carries only its songs, one the
graph doesn't draw carries who and where, by the wiki's names; a stream-only tape and a tape the store doesn't
hold are left out. Every tape here is made up. No test touches the network.
"""
import json
import sqlite3

import song_index as si


def f(name, **kw):
    return dict(name=name, **kw)


def tape(ident, files, creator="The Band", date="2025-03-06", venue="Somewhere Hall", city="Woodstock, NY"):
    return {"metadata": {"identifier": ident, "creator": creator, "date": date, "venue": venue, "coverage": city},
            "files": files}


def make(tmp_path, tapes, targets, credits, graph, names):
    raw = tmp_path / "raw" / "lma" / "coll"
    raw.mkdir(parents=True)
    for t in tapes:
        (raw / (t["metadata"]["identifier"] + ".json")).write_text(json.dumps(t))
    db = tmp_path / "c.sqlite"
    con = sqlite3.connect(db)
    con.execute("CREATE TABLE targets (id TEXT PRIMARY KEY, formats TEXT)")
    con.execute("CREATE TABLE credits (person TEXT, target TEXT)")
    con.executemany("INSERT INTO targets VALUES (?, ?)", targets)
    con.executemany("INSERT INTO credits VALUES (?, ?)", credits)
    con.commit()
    con.close()
    return si.build(str(tmp_path / "raw"), str(db), graph, names)


ETREE = "archive.org collection: etree"
STREAM = "archive.org collection: stream_only"


def test_songs_named_as_rabbithole_names_them(tmp_path):
    files = [
        f("t02 Loser.flac", source="original", title="Loser", track="2", length="300"),
        f("t02 Loser.mp3", source="derivative", original="t02 Loser.flac", format="VBR MP3"),
        f("t01 intro.flac", source="original", title="Intro", track="1", length="45"),
        f("t01 intro.mp3", source="derivative", original="t01 intro.flac", format="VBR MP3"),
        f("t03 Terrapin Station.flac", source="original", track="3", length="16:40"),
        f("t03 Terrapin Station.mp3", source="derivative", original="t03 Terrapin Station.flac", format="VBR MP3"),
        f("t04 Long Banter.flac", source="original", title="Banter / Old Joe Clark", track="4", length="420"),
        f("t04 Long Banter.mp3", source="derivative", original="t04 Long Banter.flac", format="VBR MP3"),
        f("t05 Gone.shn", source="original", title="Gone", track="5", length="200"),     # nothing a browser plays
        f("cover.jpg", source="original"),
    ]
    out = make(tmp_path, [tape("SGP2025-03-06", files)], [("lma:SGP2025-03-06", ETREE)], [],
               {"music": [["lma:SGP2025-03-06", "show"]], "people": []}, {})
    assert out["tapes"] == [["SGP2025-03-06", 2, ["Loser", "t03 Terrapin Station", "Banter / Old Joe Clark"]]]


def test_a_tape_the_graph_does_not_draw_says_who_and_where(tmp_path):
    files = [f("a.flac", source="original", title="Terrapin Station", track="1", length="900")]
    out = make(tmp_path, [tape("SGP2025-02-16", files, creator="Sam Grisman Project", date="2025-02-16T00:00:00")],
               [("lma:SGP2025-02-16", ETREE)],
               [("Sam Grisman", "lma:SGP2025-02-16"), ("Nobody Known", "lma:SGP2025-02-16")],
               {"music": [], "people": [["Samson Grisman", 1, "bass"]]},
               {"Samson Grisman": ["Sam Grisman", "Samson Grisman"]})
    assert out["tapes"] == [["SGP2025-02-16", 2, ["Terrapin Station"], "Sam Grisman Project", "2025-02-16",
                             "Somewhere Hall", "Woodstock, NY", ["Samson Grisman"]]]


def test_stream_only_and_unheld_tapes_are_left_out(tmp_path):
    files = [f("a.flac", source="original", title="Dark Star", track="1", length="900")]
    out = make(tmp_path, [tape("gd1972", files), tape("stray", files)],
               [("lma:gd1972", ETREE + "; " + STREAM)], [], {"music": [], "people": []}, {})
    assert out["tapes"] == []


def test_a_tape_nobody_known_is_on_is_left_out(tmp_path):
    files = [f("a.flac", source="original", title="Terrapin Station", track="1", length="900")]
    out = make(tmp_path, [tape("nobody2020", files), tape("drawn2020", files)],
               [("lma:nobody2020", ETREE), ("lma:drawn2020", ETREE)], [("Somebody Unknown", "lma:nobody2020")],
               {"music": [["lma:drawn2020", "show"]], "people": [["Maggie Rose", 0, ""]]}, {})
    assert [t[0] for t in out["tapes"]] == ["drawn2020"]


def test_a_song_by_its_files_name_for_a_links_card(tmp_path):
    """A file that says its song is left out, whatever its number; one that doesn't is named, without a taper's marks."""
    def song(name, title, track, length="300"):
        return [f(name + ".flac", source="original", title=title, track=track, length=length),
                f(name + ".mp3", source="derivative", original=name + ".flac", format="VBR MP3")]
    files = (song("08 Loser", "Loser", "8") + song("ttm-t-01", "John Way Intro", "1", "45") + song("ttm-t-02", "Loser +", "2")
             + song("d1/03. Who Knows?", "Who Knows?", "3") + song("04 Uncle Pen", "*^Uncle Pen#% >", "4") + song("24 Bird Song", "24 Bird Song", "24")
             + song("05 1952", "1952", "5") + song("gd77t06", None, "6"))
    raw = tmp_path / "raw" / "lma" / "coll"
    raw.mkdir(parents=True)
    (raw / "a.json").write_text(json.dumps(tape("ttm", files)))
    (raw / "b.json").write_text(json.dumps(tape("plain", song("1 Loser", "Loser", "1"))))
    (raw / "c.json").write_text("not json")
    assert si.files(str(tmp_path / "raw")) == {"ttm": {"ttm-t-01": "John Way Intro", "ttm-t-02": "Loser", "05 1952": "1952"}, "plain": {}}


def test_a_song_whose_page_says_whose_it_is_is_a_cover_of_theirs(tmp_path):
    """Justin, 23 Dec 2026: "Loser (Grateful Dead cover)", by original= on the Song page; not on the act's own tape,
    not where the title is only partly that song's, not where nobody can say which song of that name it is."""
    def song(name, title, track):
        return [f(name + ".mp3", source="original", title=title, track=track, length="300")]
    originals = {"Loser": ["Grateful Dead"], "16 Tons": ["Merle Travis", "Sixteen Tons"],
                 "Fire": ["One Act"], "Fire on High": ["Another", "Fire"]}
    raw = tmp_path / "raw" / "lma" / "coll"
    raw.mkdir(parents=True)
    names = ["Loser", "@!=Loser", "15. Loser", "Loser +", "16 Tons", "Sixteen Tons", "I'm A Lucky Loser", "Loser > Bertha", "Fire"]
    mine = [x for i, n in enumerate(names) for x in song(f"t{i}", n, str(i + 1))]
    (raw / "a.json").write_text(json.dumps(tape("ttm", mine + song("08 Loser", "Loser", "30"), creator="The Travelin' McCourys")))
    (raw / "b.json").write_text(json.dumps(tape("gd", song("t1", "Loser", "1"), creator="The Grateful Dead")))
    (raw / "c.json").write_text(json.dumps(tape("db", song("t1", "Loser", "1"), creator="Danny Barnes")))
    (raw / "d.json").write_text(json.dumps(tape("who", song("t1", "Loser", "1"), creator="")))
    (raw / "e.json").write_text(json.dumps(tape("dead", song("t1", "Loser", "1"), creator="The Dead")))
    got = si.files(str(tmp_path / "raw"), originals)
    dead, tons = "Loser (Grateful Dead cover)", "16 Tons (Merle Travis cover)"
    assert got["ttm"] == {"t0": dead, "t1": dead, "t2": dead, "t3": dead, "t4": tons, "t5": tons,
                          "t6": "I'm A Lucky Loser", "t7": "Loser > Bertha", "t8": "Fire", "08 Loser": dead}
    assert got["gd"] == got["db"] == got["who"] == got["dead"] == {"t1": "Loser"}
