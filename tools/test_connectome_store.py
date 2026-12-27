#!/usr/bin/env python3
"""
Tests for the connectome store. Canned Discogs and MusicBrainz documents shaped
like the real ones (Julia Belle, discogs 34168519; Safe, Sensible And Sane,
discogs 35460307); nothing touches the network.
"""
import json
import os

import connectome_store as S

JULIA = {"id": 34168519, "title": "Julia Belle", "year": 2025, "master_id": 1,
         "artists": [{"name": "Various"}],
         "tracklist": [{"position": "A1", "title": "Irish Familiarity"}, {"position": "A5", "title": "Fiddle Tune"},
                       {"position": "C1", "title": "Another"}],
         "extraartists": [{"name": "Maddie Denton", "role": "Fiddle", "tracks": "A1"},
                          {"name": "Vickie Vaughn", "role": "Bass, Vocals", "tracks": "A5, C1"},
                          {"name": "Some Engineer", "role": "Mixed By", "tracks": ""},
                          {"name": "Whole Band (2)", "role": "Banjo", "tracks": ""}]}

SAFE = {"id": 35460307, "title": "Safe, Sensible And Sane", "year": 2025, "artists": [{"name": "Alison Brown"}],
        "tracklist": [{"position": "9", "title": "Girl, Have Money When You're Old", "extraartists": [
            {"name": "Molly Tuttle", "role": "Vocals"}, {"name": "Vickie Vaughn", "role": "Vocals"}]}],
        "extraartists": []}


def test_discogs_credit_keeps_the_tracks_it_covers():
    rows = {r["person"]: r for r in S.from_discogs(JULIA)}
    assert rows["Maddie Denton"]["scope"] == "track"
    assert rows["Maddie Denton"]["tracks"] == [{"position": "A1", "title": "Irish Familiarity"}]
    assert [t["position"] for t in rows["Vickie Vaughn"]["tracks"]] == ["A5", "C1"]
    assert rows["Vickie Vaughn"]["tracks_as_written"] == "A5, C1"
    assert rows["Whole Band"]["scope"] == "release" and rows["Whole Band"]["tracks"] == []
    assert "Some Engineer" not in rows  # not a performance
    assert rows["Maddie Denton"]["source"] == "https://www.discogs.com/release/34168519"


def test_same_record_different_tracks_is_not_together(tmp_path):
    db = S.to_sqlite(S.from_discogs(JULIA) + S.from_discogs(SAFE), str(tmp_path / "c.sqlite"))
    got = list(db.execute(S.SAME_TRACK, ("Vickie Vaughn",)))
    assert [g[0] for g in got] == ["Molly Tuttle"]  # Maddie is on A1, Vickie on A5 and C1
    assert got[0][2] == "9"


def test_mb_track_position_is_medium_and_number():
    rel = {"id": "x", "title": "R", "date": "2020", "artist-credit": [{"name": "A", "joinphrase": ""}],
           "relations": [{"type": "instrument", "attributes": ["guitar"], "artist": {"name": "G", "id": "g"}}],
           "media": [{"position": 2, "tracks": [{"number": "3", "title": "T", "recording": {"relations": [
               {"type": "vocal", "attributes": [], "artist": {"name": "V", "id": "v"}}]}}]}]}
    rows = {r["person"]: r for r in S.from_mb(rel)}
    assert rows["G"]["scope"] == "release" and rows["G"]["mbid"] == "g"
    assert rows["V"]["tracks"] == [{"position": "2-3", "title": "T"}]


def test_lma_song_credit_carries_the_songs_and_the_line():
    item = {"metadata": {"identifier": "SGP2025-07-05", "creator": "Sam Grisman Project", "date": "2025-07-05",
                         "description": "01. My Mountain so High $@\n$ with Kyle Tuttle\n@ With Molly Tuttle"}}
    rows = {r["person"]: r for r in S.from_lma(item, ["Kyle Tuttle", "Molly Tuttle"])}
    assert rows["Kyle Tuttle"]["scope"] == "song"
    assert rows["Kyle Tuttle"]["tracks"] == [{"position": "", "title": "01. My Mountain so High"}]
    assert rows["Kyle Tuttle"]["target"]["id"] == "lma:SGP2025-07-05"


def test_a_tape_carries_its_collections():
    item = {"metadata": {"identifier": "slocanramblers-2025-06-22", "creator": "The Slocan Ramblers",
                         "collection": ["taperssection", "audio_music"], "description": "Frank Evans - banjo"}}
    row = S.from_lma(item, ["Frank Evans"])[0]
    assert row["target"]["formats"] == ["archive.org collection: taperssection", "archive.org collection: audio_music"]
    item["metadata"]["collection"] = "etree"
    assert S.from_lma(item, ["Frank Evans"])[0]["target"]["formats"] == ["archive.org collection: etree"]


def test_pairs_track_record_show_apart():
    rows = S.from_discogs(JULIA) + S.from_discogs(SAFE)
    item = {"metadata": {"identifier": "X", "creator": "Band", "date": "2025",
                         "description": "01. Song One $\n$ with Kyle Tuttle\nTaped by Jamie Burks\nLineup:\nMolly Tuttle"}}
    rows += S.from_lma(item, ["Kyle Tuttle", "Molly Tuttle", "Jamie Burks"])
    got = {(p["a"], p["b"], p["target"]): p for p in S.pairs(rows)}
    assert got[("Molly Tuttle", "Vickie Vaughn", "discogs:35460307")]["kind"] == "track"
    assert got[("Maddie Denton", "Vickie Vaughn", "discogs:34168519")]["kind"] == "record"
    assert got[("Kyle Tuttle", "Molly Tuttle", "lma:X")]["kind"] == "show"
    assert got[("Jamie Burks", "Kyle Tuttle", "lma:X")]["kind"] == "apart"


def test_a_record_keeps_the_formats_its_source_lists(tmp_path):
    julia = dict(JULIA, formats=[{"name": "Vinyl", "qty": "2", "descriptions": ["LP", "Album"]},
                                 {"name": "CD", "qty": "1", "descriptions": ["Album", "Copy Protected"]}])
    target = S.from_discogs(julia)[0]["target"]
    assert target["formats"] == ["Vinyl (LP, Album)", "CD (Album, Copy Protected)"]
    assert S.from_discogs(JULIA)[0]["target"]["formats"] == []          # the source lists none: none is kept
    rel = {"id": "x", "title": "R", "date": "2020", "artist-credit": [{"name": "A", "joinphrase": ""}],
           "relations": [{"type": "instrument", "attributes": ["guitar"], "artist": {"name": "G", "id": "g"}}],
           "media": [{"position": 1, "format": "CD", "tracks": []}, {"position": 2, "format": "CD", "tracks": []},
                     {"position": 3, "tracks": []}]}
    assert S.from_mb(rel)[0]["target"]["formats"] == ["CD"]
    db = S.to_sqlite(S.from_discogs(julia), str(tmp_path / "c.sqlite"))
    assert db.execute("SELECT formats FROM targets").fetchall() == [("Vinyl (LP, Album); CD (Album, Copy Protected)",)]


# A tape archive.org only streams, and the night it is of (Justin, by voice in #ramp, 11 Dec 2026, 20:09Z).
BOARD = {"metadata": {"identifier": "gd1971-07-02.sbd.vault", "creator": "Grateful Dead", "date": "1971-07-02",
                      "collection": ["GratefulDead", "etree", "stream_only"],
                      "description": "Jerry Garcia - guitar; Bob Weir - guitar"}}


def test_a_stream_only_tape_asks_for_its_night_and_no_other_tape_does():
    assert S.night_query(BOARD) == ('creator:"Grateful Dead" AND date:1971-07-02 AND collection:etree '
                                    'AND NOT collection:stream_only')
    kept = {"metadata": dict(BOARD["metadata"], collection=["GratefulDead", "etree"])}
    assert S.night_query(kept) == ""                                        # it can be kept: nothing to ask
    for lacking in ("creator", "date"):
        assert S.night_query({"metadata": {k: v for k, v in BOARD["metadata"].items() if k != lacking}}) == ""
    assert S.night_query({"metadata": dict(BOARD["metadata"], date="1971")}) == ""      # a year is no night
    # a day with a time on it is that day; a name is never let end the quote it is asked in
    assert "date:1971-07-02 " in S.night_query({"metadata": dict(BOARD["metadata"], date="1971-07-02T00:00:00Z")})
    assert S.night_query({"metadata": dict(BOARD["metadata"], creator='The "Dead"')}).startswith('creator:"The  Dead" AND')


def test_fetch_asks_a_stream_only_tapes_night_once_and_the_store_says_a_tape_to_keep(tmp_path):
    raw = tmp_path / "raw"
    (raw / "lma" / "items").mkdir(parents=True)
    (raw / "lma" / "items" / "gd1971-07-02.sbd.vault.json").write_text(json.dumps(BOARD))
    kept = {"metadata": dict(BOARD["metadata"], identifier="gd1971-07-02.aud", collection=["GratefulDead", "etree"])}
    (raw / "lma" / "items" / "gd1971-07-02.aud.json").write_text(json.dumps(kept))
    asked = []

    def search(query):
        asked.append(query)
        return ["gd1971-07-02.sbd.vault", "gd1971-07-02.prefm", "gd1971-07-02.aud"]    # itself too, were it to come back

    assert S.fetch(str(raw), search=search) == (1, [], 0)
    assert asked == [S.night_query(BOARD)]                                  # the board's night, and not the kept tape's
    assert json.loads((raw / "lma-nights" / "gd1971-07-02.sbd.vault.json").read_text()) == {
        "item": "gd1971-07-02.sbd.vault", "asked": asked[0], "downloadable": ["gd1971-07-02.prefm", "gd1971-07-02.aud"]}
    assert S.fetch(str(raw), search=search) == (0, [], 0) and len(asked) == 1           # kept: not asked again
    assert S.keepable(str(raw), "gd1971-07-02.sbd.vault") == ["gd1971-07-02.prefm", "gd1971-07-02.aud"]
    formats = {r["target"]["id"]: r["target"]["formats"] for r in S.build(str(raw), lma_names=["Jerry Garcia"])}
    assert formats["lma:gd1971-07-02.sbd.vault"] == [
        "archive.org collection: GratefulDead", "archive.org collection: etree", "archive.org collection: stream_only",
        "archive.org same night, downloadable: gd1971-07-02.prefm"]         # one, for a reader to check
    assert formats["lma:gd1971-07-02.aud"] == ["archive.org collection: GratefulDead", "archive.org collection: etree"]
    # the answers are not tapes: the store reads none of them as one
    assert sorted(formats) == ["lma:gd1971-07-02.aud", "lma:gd1971-07-02.sbd.vault"]


def test_a_night_with_no_tape_to_keep_says_none_and_one_not_asked_yet_says_none(tmp_path):
    raw = tmp_path / "raw"
    (raw / "lma" / "items").mkdir(parents=True)
    (raw / "lma" / "items" / "gd1971-07-02.sbd.vault.json").write_text(json.dumps(BOARD))
    collections = ["archive.org collection: GratefulDead", "archive.org collection: etree", "archive.org collection: stream_only"]
    assert S.keepable(str(raw), "gd1971-07-02.sbd.vault") == []             # not asked yet
    assert S.build(str(raw), lma_names=["Jerry Garcia"])[0]["target"]["formats"] == collections
    assert S.fetch(str(raw), budget=0) == (0, [], 1)                        # no time: it waits, and says so
    down = lambda query: (_ for _ in ()).throw(OSError("no answer"))
    got, failed, waiting = S.fetch(str(raw), search=down)
    assert (got, waiting) == (0, 0) and failed == ["lma night gd1971-07-02.sbd.vault: no answer"]
    assert not (raw / "lma-nights").exists()                                # nothing kept of a failure: asked next time
    assert S.fetch(str(raw), search=lambda query: ["gd1971-07-02.sbd.vault"]) == (1, [], 0)     # only itself
    assert S.keepable(str(raw), "gd1971-07-02.sbd.vault") == []
    assert S.build(str(raw), lma_names=["Jerry Garcia"])[0]["target"]["formats"] == collections
    (raw / "lma-nights" / "gd1971-07-02.sbd.vault.json").write_text("not json")
    assert S.keepable(str(raw), "gd1971-07-02.sbd.vault") == []             # a broken answer is no answer


def test_the_store_and_the_graph_say_a_tape_to_keep_in_the_same_words():
    import connectome_graph
    assert connectome_graph.KEEPABLE == S.KEEPABLE
    assert connectome_graph.STREAM_ONLY == "archive.org collection: " + S.STREAM_ONLY


# ---------------------------------------------------------------------------
# fetch, and its budget
# ---------------------------------------------------------------------------

class Clock:
    """Time that moves only when a fetch is made: each one takes a second."""
    def __init__(self):
        self.t = 100.0

    def __call__(self):
        return self.t


def a_net(monkeypatch, clock, down=()):
    """The three services, answered from here; returns the list of what was asked for, in order."""
    asked = []

    def answer(kind, ident):
        asked.append(f"{kind} {ident}")
        clock.t += 1.0
        if ident in down:
            raise OSError("no answer")
        return {"metadata": {"identifier": ident}} if kind == "lma" else {"id": ident}

    monkeypatch.setattr(S.lma_lineup, "fetch", lambda ident: answer("lma", ident))
    monkeypatch.setattr(S.sideman, "discogs_get", lambda path: answer("discogs", path.rsplit("/", 1)[-1]))
    monkeypatch.setattr(S.sideman, "mb_get", lambda path, **params: answer("mb", path.rsplit("/", 1)[-1]))
    return asked


def cached(raw):
    return sorted(str(p.relative_to(raw)) for p in raw.rglob("*.json"))


TAPES = [f"tape{n}" for n in range(8)]


def test_fetch_with_no_budget_takes_all_the_cache_lacks(tmp_path, monkeypatch):
    clock = Clock()
    asked = a_net(monkeypatch, clock)
    assert S.fetch(str(tmp_path), ["34168519"], ["an-mbid"], TAPES, clock=clock) == (10, [], 0)
    assert asked == ["discogs 34168519", "mb an-mbid"] + [f"lma {t}" for t in TAPES]
    assert S.fetch(str(tmp_path), ["34168519"], ["an-mbid"], TAPES, clock=clock) == (0, [], 0)
    assert len(asked) == 10                                 # the second run asks for nothing: it's all cached


def test_a_budget_stops_the_run_and_the_next_one_goes_on(tmp_path, monkeypatch):
    whole = tmp_path / "whole"
    clock = Clock()
    a_net(monkeypatch, clock)
    S.fetch(str(whole), ["34168519"], ["an-mbid"], TAPES, clock=clock)     # what an unbudgeted fetch leaves
    clock = Clock()
    asked = a_net(monkeypatch, clock)
    raw = tmp_path / "raw"
    runs = []
    for _ in range(5):                                      # a second a fetch, 2.5 seconds a run: three start
        runs.append(S.fetch(str(raw), ["34168519"], ["an-mbid"], TAPES, budget=2.5, clock=clock))
    assert runs == [(3, [], 7), (3, [], 4), (3, [], 1), (1, [], 0), (0, [], 0)]
    assert asked == ["discogs 34168519", "mb an-mbid"] + [f"lma {t}" for t in TAPES]     # each once, in order
    assert cached(raw) == cached(whole) and len(cached(raw)) == 10
    for name in cached(raw):
        assert (raw / name).read_bytes() == (whole / name).read_bytes()


def test_what_the_cache_holds_is_never_counted_as_waiting(tmp_path, monkeypatch):
    clock = Clock()
    asked = a_net(monkeypatch, clock)
    S.fetch(str(tmp_path), [], ["an-mbid"], ["tape7"], clock=clock)         # a release and the last tape: here already
    del asked[:]
    # Three records use the budget up. The release and tape 7 come after that, and are not waiting for anything.
    assert S.fetch(str(tmp_path), ["1", "2", "3"], ["an-mbid"], TAPES, budget=2.5, clock=clock) == (3, [], 7)
    assert asked == ["discogs 1", "discogs 2", "discogs 3"]


def test_a_budget_of_no_seconds_fetches_nothing(tmp_path, monkeypatch):
    clock = Clock()
    asked = a_net(monkeypatch, clock)
    assert S.fetch(str(tmp_path), ["34168519"], [], TAPES, budget=0, clock=clock) == (0, [], 9)
    assert asked == [] and cached(tmp_path) == []


def test_a_source_that_fails_is_failed_not_waiting_and_is_asked_for_again(tmp_path, monkeypatch):
    clock = Clock()
    asked = a_net(monkeypatch, clock, down={"tape1"})
    got, failed, waiting = S.fetch(str(tmp_path), [], [], TAPES[:4], budget=3.5, clock=clock)
    assert (got, waiting) == (3, 0) and len(failed) == 1 and "tape1" in failed[0]
    assert S.fetch(str(tmp_path), [], [], TAPES[:4], budget=3.5, clock=clock)[0] == 0
    assert asked == ["lma tape0", "lma tape1", "lma tape2", "lma tape3", "lma tape1"]
    assert not list(tmp_path.rglob("*.part"))


def test_fetch_says_how_many_wait(tmp_path, monkeypatch, capsys):
    a_net(monkeypatch, Clock())
    sources = tmp_path / "sources.txt"
    sources.write_text("# three\ndiscogs 34168519\nlma tape0\nlma tape1\n")
    raw = str(tmp_path / "raw")
    assert S.main(["x", "fetch", "--raw", raw, "--sources", str(sources), "--budget", "0"]) == 0
    assert capsys.readouterr().out == "fetched 0; 0 failed; 3 waiting for the next run\n"
    assert S.main(["x", "fetch", "--raw", raw, "--sources", str(sources)]) == 0
    assert capsys.readouterr().out == "fetched 3; 0 failed\n"                # no budget: the line it always printed


def test_an_arthel_show_is_its_bands_where_the_id_is_known(tmp_path):
    # Justin, #connectome, 15 Nov 2026: artist 0 is Justin Holmes and the Immutable String Band; not the venue
    (tmp_path / "shows").mkdir()
    (tmp_path / "shows" / "0-11908068.yaml").write_text(
        'title: "Hello Decentralization"\nvenue: "chiva lounge"\nensemble:\n  "Justin Holmes": ["guitar"]\n  "Leify Green": ["fiddle"]\n')
    (tmp_path / "shows" / "0_7-22575700.yaml").write_text(
        'title: "ETHPrague 2025 First Show"\nvenue: "Burza #4"\nensemble:\n  "Justin Holmes": ["guitar"]\n  "Skyler Golden": ["bass"]\n')
    artist = {r["target"]["title"]: r["target"]["artist"] for r in S.from_arthel(str(tmp_path))}
    assert artist == {"Hello Decentralization": "Justin Holmes and the Immutable String Band",
                      "ETHPrague 2025 First Show": ""}                      # an id nobody has named: no band, no venue


def test_a_show_page_and_the_arthel_file_of_one_number_are_one_night(tmp_path):
    # magent, #merch.table, 27 Dec 2026: the Bundy Museum night stood on /bacon/ twice, as arthel:show:0-25254342 and
    # wiki:Show:JustinHolmes-25254342, and its set stones hung on the first alone. The page's own block is 25247741:
    # the number in the two names is what says they are one.
    (tmp_path / "shows").mkdir()
    (tmp_path / "shows" / "0-25254342.yaml").write_text(
        'title: "Justin Holmes at The Bundy Museum"\nvenue: "The Bundy Museum"\nlocality: "Binghamton"\nregion1: "New York"\n'
        'ensemble:\n  "Justin Holmes": ["guitar"]\n  "Skyler Golden": ["bass"]\n')
    # a show to come: its file names nobody, so by itself it is no night at all
    (tmp_path / "shows" / "0-26983638.yaml").write_text(
        'title: "Justin Holmes\' immutable strings at Dee\'s"\nvenue: "Dee\'s Country Cocktail Lounge"\nlocality: "Madison"\nregion1: "Tennessee"\n')
    for stem in ("0-22575700", "0_7-22575700"):                             # one number, two files: which is the page's?
        (tmp_path / "shows" / (stem + ".yaml")).write_text('title: "Prague"\nensemble:\n  "Justin Holmes": ["guitar"]\n  "Skyler Golden": ["bass"]\n')
    releases = [
        {"show": "Show:JustinHolmes-25254342", "artist": "Justin Myles Holmes", "venue": "The Bundy", "block": "25247741",
         "poster": "BUNDY POSTER.png", "ensemble": {"Justin Holmes": [], "Christina Docenko": ["fiddle"]},
         "bands": [{"title": "The String Band", "members": ["Justin Holmes", "Christina Docenko"]}]},
        {"show": "Show:JustinHolmes-26983638", "artist": "Justin Myles Holmes", "venue": "Dee's", "block": "26983638",
         "ensemble": {"Justin Holmes": ["guitar"], "Gabe Zinser": ["mandolin"]}},
        {"show": "Show:ETHPrague-22575700", "artist": "", "venue": "", "block": "22575700", "ensemble": {"Justin Holmes": [], "Skyler Golden": []}},
        {"show": "Show:KyleTuttle-26482267", "artist": "Kyle Tuttle", "venue": "Dee's", "block": "26482267",
         "ensemble": {"Kyle Tuttle": [], "Geoff Saunders": ["bass"]}}]
    before = S.from_arthel(str(tmp_path)) + S.from_releases(releases)
    assert {r["target"]["id"] for r in before} >= {"wiki:Show:JustinHolmes-25254342", "arthel:show:0-25254342"}     # twice, as it was
    assert "arthel:show:0-26983638" not in {r["target"]["id"] for r in before}
    said = []
    rows = S.one_night(before, releases, str(tmp_path), say=said.append)
    on = {}
    for r in rows:
        on.setdefault(r["target"]["id"], set()).add(r["person"])
    assert on == {"arthel:show:0-25254342": {"Justin Holmes", "Skyler Golden", "Christina Docenko"},      # both sources' pickers
                  "arthel:show:0-26983638": {"Justin Holmes", "Gabe Zinser"},                             # the page's, on the file's night
                  "arthel:show:0-22575700": {"Justin Holmes", "Skyler Golden"}, "arthel:show:0_7-22575700": {"Justin Holmes", "Skyler Golden"},
                  "wiki:Show:ETHPrague-22575700": {"Justin Holmes", "Skyler Golden"},                     # two files end in its number: left alone
                  "wiki:Show:KyleTuttle-26482267": {"Kyle Tuttle", "Geoff Saunders"}}                     # no file: a night of its own, as before
    bundy = [r["target"] for r in rows if r["target"]["id"] == "arthel:show:0-25254342"]
    assert len(bundy) == 4 and all(t == bundy[0] for t in bundy)             # the file's credits and the page's, on one target
    assert bundy[0] == {"kind": "show", "id": "arthel:show:0-25254342", "group": "arthel:show:0-25254342",
                        "title": "Justin Holmes at The Bundy Museum", "date": "block 25254342",        # the file's name and block
                        "artist": "Justin Holmes and the Immutable String Band", "venue": "The Bundy Museum", "city": "Binghamton, New York",
                        "poster": "BUNDY POSTER.png",                                                    # the file names none: the page's
                        "bands": [{"title": "The String Band", "members": ["Justin Holmes", "Christina Docenko"]}],
                        "formats": ["show page: Show:JustinHolmes-25254342"]}
    by = {(r["person"], r["source_kind"]): r["source"] for r in rows if r["target"]["id"] == "arthel:show:0-25254342"}
    assert by[("Christina Docenko", "pickipedia")] == "https://pickipedia.xyz/wiki/Show:JustinHolmes-25254342"   # each credit by its own source
    assert by[("Skyler Golden", "arthel")].endswith("shows/0-25254342.yaml")
    dees = next(r["target"] for r in rows if r["target"]["id"] == "arthel:show:0-26983638")
    assert (dees["title"], dees["date"], dees["venue"], dees["city"]) == \
        ("Justin Holmes' immutable strings at Dee's", "block 26983638", "Dee's Country Cocktail Lounge", "Madison, Tennessee")
    assert dees["formats"] == ["show page: Show:JustinHolmes-26983638"] and "bands" not in dees
    assert sorted(said) == ["Show:ETHPrague-22575700: 2 of arthel's shows end in 22575700 (0-22575700, 0_7-22575700), so it stays a night of its own",
                            "Show:JustinHolmes-25254342 and arthel's 0-25254342 are one night: arthel:show:0-25254342",
                            "Show:JustinHolmes-26983638 and arthel's 0-26983638 are one night: arthel:show:0-26983638"]
    # the pairs: Christina, whom only the page names, is on stage with Skyler, whom only the file names
    assert ("Christina Docenko", "Skyler Golden") in {(p["a"], p["b"]) for p in S.pairs(rows) if p["target"] == "arthel:show:0-25254342"}
    # the store keeps the page among the night's formats, where the graph reads it
    S.to_sqlite(rows, str(tmp_path / "c.sqlite"))
    import sqlite3
    kept = dict(sqlite3.connect(str(tmp_path / "c.sqlite")).execute("SELECT id, formats FROM targets WHERE kind = 'show'"))
    assert kept["arthel:show:0-25254342"] == "show page: Show:JustinHolmes-25254342" and "wiki:Show:JustinHolmes-25254342" not in kept
    # with no arthel to read, nothing is paired
    alone = S.from_releases(releases)
    assert S.one_night(alone, releases) is alone and {r["target"]["id"] for r in alone} >= {"wiki:Show:JustinHolmes-25254342"}


def test_build_makes_the_page_and_the_file_one_night(tmp_path, capsys):
    arthel, raw = tmp_path / "arthel", tmp_path / "raw"
    (arthel / "shows").mkdir(parents=True)
    raw.mkdir()
    (arthel / "shows" / "0-26983638.yaml").write_text('title: "At Dee\'s"\nvenue: "Dee\'s Country Cocktail Lounge"\n')
    releases = [{"show": "Show:JustinHolmes-26983638", "artist": "Justin Myles Holmes", "venue": "Dee's", "block": "26983638",
                 "ensemble": {"Justin Holmes": ["guitar"], "Gabe Zinser": ["mandolin"]}}]
    rows = S.build(str(raw), str(arthel), releases=releases)
    assert {r["target"]["id"] for r in rows} == {"arthel:show:0-26983638"} and {r["person"] for r in rows} == {"Justin Holmes", "Gabe Zinser"}
    assert "are one night: arthel:show:0-26983638" in capsys.readouterr().out


def test_a_show_keeps_where_it_was_as_its_source_says(tmp_path):
    # Justin, #connectome, 21 Nov 2026: "if the name of the show (festival or if the show itself has a name), city
    # and venue are available, display them in various relevant places."
    (tmp_path / "shows").mkdir()
    (tmp_path / "shows" / "0-11908068.yaml").write_text(
        'title: "Hello Decentralization"\nvenue: "chiva lounge"\nlocality: "Barcelona"\nregion1: "Catalonia"\nregion2: "Spain"\n'
        'ensemble:\n  "Justin Holmes": ["guitar"]\n  "Leify Green": ["fiddle"]\n')
    (tmp_path / "shows" / "0-14628177.yaml").write_text('title: "No place said"\nensemble:\n  "Justin Holmes": ["guitar"]\n  "Leify Green": ["fiddle"]\n')
    where = {r["target"]["title"]: (r["target"]["venue"], r["target"]["city"]) for r in S.from_arthel(str(tmp_path))}
    assert where == {"Hello Decentralization": ("chiva lounge", "Barcelona, Catalonia"), "No place said": ("", "")}
    tape = {"metadata": {"identifier": "EastNashGrass2026-07-16", "creator": "East Nash Grass", "date": "2026-07-16",
                         "venue": " Grey Fox Bluegrass Festival, High Meadow stage ", "coverage": ["Oak Hill, NY"],
                         "description": "Harry Clark - mandolin"}}
    target = S.from_lma(tape, ["Harry Clark"])[0]["target"]
    assert (target["venue"], target["city"]) == ("Grey Fox Bluegrass Festival, High Meadow stage", "Oak Hill, NY")
    tape["metadata"].update(venue="Unknown", coverage=None)              # a taper's placeholder is not a place
    target = S.from_lma(tape, ["Harry Clark"])[0]["target"]
    assert (target["venue"], target["city"]) == ("", "")
    db = S.to_sqlite(S.from_arthel(str(tmp_path)), str(tmp_path / "s.sqlite"))
    assert db.execute("SELECT venue, city FROM targets WHERE title = 'Hello Decentralization'").fetchall() == [("chiva lounge", "Barcelona, Catalonia")]


def test_a_tape_poster_is_a_file_named_poster_or_flyer_first_then_its_cover_and_never_a_mere_photo():
    def item(*names):
        return {"metadata": {"identifier": "ld2016-04-07"},
                "files": [{"name": n, "source": "original"} for n in names] + [{"name": "x_thumb.jpg", "source": "derivative"}]}
    url = S.tape_poster(item("IMG_2754.jpeg", "folder.jpg", "FlyerFromJim.jpg"))
    assert url == "https://iiif.archive.org/image/iiif/3/ld2016-04-07%2FFlyerFromJim.jpg/full/!240,240/0/default.jpg"
    assert S.tape_poster(item("IMG_2754.jpeg", "Folder.JPG")).endswith("%2FFolder.JPG/full/!240,240/0/default.jpg")
    assert S.tape_poster(item("IMG_2754.jpeg", "__ia_thumb.jpg", "setlist.jpg")) == ""
    assert S.tape_poster(item("poster.txt")) == ""
    assert "%2Fart%2Fcover%20one.png/" in S.tape_poster(item("art/cover one.png"))


def test_an_arthel_poster_is_the_wiki_file_named_for_its_show():
    assert S.arthel_poster("0-21940657", {"poster": "posters/SCHELLINGPOINTRC4.png"}) == "Show poster 0-21940657.png"
    assert S.arthel_poster("0-20277935", {"poster": "posters/regens-brussels-2024.jpeg"}) == "Show poster 0-20277935.jpeg"
    assert S.arthel_poster("0-1", {}) == ""


def _wiki(pages, people=(), redirects=None):
    """A wiki that answers the questions fetch_releases asks, from {title: text}: the Release pages, the pages that use
    {{Show}}, and which names have a person's page (people; redirects: a name -> the page it goes to)."""
    redirects = redirects or {}

    def get(q):
        if q.get("list") == "allpages":
            return {"query": {"allpages": [{"title": t} for t in sorted(pages) if t.startswith("Release:")]}}
        if q.get("list") == "embeddedin":
            used = "{{" + q["eititle"][len("Template:"):]
            return {"query": {"embeddedin": [{"title": t, "ns": 0} for t in sorted(pages) if used in pages[t]]}}
        if q.get("list") == "categorymembers":         # the template puts a page giving also_spelled= in one, died= in another
            word = "died=" if q["cmtitle"] == S.DIED_CATEGORY else "also_spelled"
            return {"query": {"categorymembers": [{"title": t, "ns": 0} for t in sorted(pages) if word in pages[t]]}}
        if q.get("redirects"):
            asked = q["titles"].split("|")
            return {"query": {"redirects": [{"from": n, "to": redirects[n]} for n in asked if n in redirects],
                              "pages": [{"title": redirects.get(n, n), "ns": 0} if redirects.get(n, n) in people else
                                        {"title": n, "ns": 0, "missing": True} for n in asked]}}
        to = "redirects" in q.get("prop", "")         # and the redirects to each page, where they are asked for
        return {"query": {"pages": [dict({"title": t, "revisions": [{"slots": {"main": {"content": pages[t]}}}]},
                                         **({"redirects": [{"title": n} for n in sorted(redirects) if redirects[n] == t]} if to else {}))
                                    for t in q["titles"].split("|") if t in pages]}}
    return get


# ---- videos and show pages: the wiki's own word on who played together (Justin, #connectome, 24 Nov 2026) ----

def test_a_video_is_read_with_whoever_in_it_has_a_page():
    pages = {
        "Release:QmV": "release_type: video\ntitle: Station Inn sit in with\nvenue: Station Inn 12_8_23\nblockheight: 18773279\n"
                       "performers:\n- Justin Holmes\n- Luke Monday\n- Tristan Scroggins\n",
        "Release:QmM": "release_type: video\ntitle: A joke\nperformers:\n- Justin Holmes\n- Your mom\n",          # one real name
        "Release:QmS": "release_type: video\ntitle: Alone\nperformers:\n- Skyler Golden\n",
        "Release:QmT": "release_type: audio\ntitle: A track\nperformers:\n- Skyler Golden\n- Tristan Scroggins\n",  # not a video
    }
    got = S.fetch_releases("https://wiki.example/", get=_wiki(pages, people={"Justin Myles Holmes", "Tristan Scroggins", "Skyler Golden"},
                                                              redirects={"Justin Holmes": "Justin Myles Holmes"}))
    assert got == [{"video": "QmV", "title": "Station Inn sit in with", "performers": ["Justin Myles Holmes", "Tristan Scroggins"],
                    "venue": "Station Inn 12_8_23", "block": "18773279"}]


def test_a_show_page_is_read_with_its_ensemble_however_it_is_written():
    text = """{{Show
|artists=[[Kyle Tuttle]]
|venue=[[Dee's Country Cocktail Lounge]]
|blockheight=26,482,267
|ensemble=Ann One; Bob Two
}}
{{Ensemble
|Cat Three:fiddle
|title=Band
}}
== Ensemble ==
* [[Kyle Tuttle]]
* [[Geoff Saunders|Geoff]]: bass
* {{Bot_proposes|[[Mary Mair]]: mandolin|by=Magent}}

== When ==
* [[Not A Picker]]
"""
    got = S.show_page("Show:KyleTuttle-26482267", text)
    assert got == {"show": "Show:KyleTuttle-26482267", "artist": "Kyle Tuttle", "venue": "Dee's Country Cocktail Lounge",
                   "block": "26482267", "day": "", "said_day": "", "said_clock": "", "poster": "", "bands": got["bands"], "ensemble": {"Ann One": [], "Bob Two": [], "Cat Three": ["fiddle"], "Kyle Tuttle": [],
                                                     "Geoff Saunders": ["bass"]}}
    assert S.show_page("Show:Nobody-1", "{{Show|artists=X|venue=Y|blockheight=1}}") is None     # nobody on stage
    assert S.show_page("Show:A-1", "{{Show|artists=X|official_poster=File:Dees.jpg}}\n{{Ensemble|Ann}}")["poster"] == "Dees.jpg"
    two = S.show_page("Show: BronwynAndJason-24401908", """{{Show
|artists=[[Bronwyn Keith-Hynes]] and [[Jason Carter]]
|venue=Bayboro Brewing
|image=Whole thing.jpg
}}
{{Ensemble
|Bronwyn Keith-Hynes
|Jason Carter
|title=BKH & JC
}}
{{Ensemble
|Alexa Toro
|Dani Jaye
|title=Light the Wire
}}""")
    assert two["bands"] == [{"title": "BKH & JC", "members": ["Bronwyn Keith-Hynes", "Jason Carter"]},
                            {"title": "Light the Wire", "members": ["Alexa Toro", "Dani Jaye"]}]      # each block a band, in order
    assert two["poster"] == "Whole thing.jpg"
    assert got["bands"] == [{"title": "Band", "members": ["Cat Three"]},
                            {"title": "", "members": ["Ann One", "Bob Two", "Kyle Tuttle", "Geoff Saunders"]}]
    pages = {"Show:KyleTuttle-26482267": text, "User:Someone/Sandbox": "{{Show|artists=Z}}\n{{Ensemble|Zed}}"}
    got = S.fetch_releases("https://wiki.example/", get=_wiki(pages))
    assert [r["show"] for r in got] == ["Show:KyleTuttle-26482267"]        # only pages called Show:


def test_blocks_of_one_title_are_one_act():
    # What the show page's box writes beside a band whose block is an emergent's claim, once the claim is verified:
    # the claim's wrapper gone, both blocks left (re, #connectome, 3 Dec 2026).
    text = """{{Show|artists=Test Band}}
{{Ensemble
|Ann A
|Bob B
|title=Test Band
}}

{{Ensemble
|Zed Z: guitar
|Bob B: vocals
|title=test band
}}

{{Ensemble
|Cy C
|title=Sit-ins
}}
"""
    got = S.show_page("Show:TestBand-1", text)
    assert got["bands"] == [{"title": "Test Band", "members": ["Ann A", "Bob B", "Zed Z"]},
                            {"title": "Sit-ins", "members": ["Cy C"]}]
    assert got["ensemble"]["Bob B"] == ["vocals"]
    # Untitled blocks stay apart: nothing says they're one act.
    two = S.show_page("Show:X-1", "{{Show|artists=X}}\n{{Ensemble|Ann}}\n{{Ensemble|Bob}}")
    assert two["bands"] == [{"title": "", "members": ["Ann"]}, {"title": "", "members": ["Bob"]}]


def test_a_show_pages_sit_ins_under_a_heading_are_an_act_of_their_own():
    text = """{{Show
|artists=The Tennessee Warblers
|venue=The Station Inn
|blockheight=26510890
}}
== Ensemble ==
* [[John Beck]]: vocals, fiddle, mandolin
* [[Luke Sands]]: upright bass

===Sit-ins===
* [[Allen Cooke]]: dobro
* Laura Ray banjo
* {{Bot_proposes|[[Erinn Peet-Lukes]]: vocals|by=Blu}}

=== More of the band ===
* [[Adam Dalton]]: vocals, guitar

== When ==
* [[Not A Picker]]
"""
    got = S.show_page("Show:TennesseeWarblers-26510890", text)
    assert got["ensemble"] == {"John Beck": ["vocals, fiddle, mandolin"], "Luke Sands": ["upright bass"],
                               "Allen Cooke": ["dobro"], "Adam Dalton": ["vocals, guitar"]}    # unlinked and proposed: not read
    assert got["bands"] == [{"title": "", "members": ["John Beck", "Luke Sands"]},               # the band, by the page's artist
                            {"title": "Sit-ins", "members": ["Allen Cooke"]},
                            {"title": "More of the band", "members": ["Adam Dalton"]}]


def test_a_night_with_no_block_is_dated_by_the_day_its_page_says():
    # Justin, #connectome, 10 Dec 2026: the nights at Tex Logan's house, 1965 and 1966, as show pages. Ethereum's
    # first block is from 2015: such a night has no block to give, and its page's date= is its date.
    for said, day in (("1965-06-17", "1965-06-17"), ("17 June 1965", "1965-06-17"), ("June 17, 1965", "1965-06-17"),
                      ("Thursday, 17 June 1965", "1965-06-17"), ("Friday, November 27, 2026", "2026-11-27"),
                      ("Wednesday, 2 September 2026", "2026-09-02"), ("[[1966]]", "1966"), ("1964-10", "1964-10"),
                      ("June 20th, 1966", "1966-06-20"), ("31 Oct 1964", ""), ("30 February 1965", ""),
                      ("1965-13-01", ""), ("a summer night", ""), ("", ""), (None, "")):
        assert S.day_said(said) == day, said
    night = S.show_page("Show:TexLoganHouse-1965-06-17", """{{Show
|status=proposed
|artists=[[Bill Monroe]]
|venue=Tex Logan's house
|date=Thursday, 17 June 1965
}}
== Ensemble ==
* [[Tex Logan]]: fiddle, vocals
* [[Bill Monroe]]: mandolin
""")
    assert night["block"] == "" and night["day"] == "1965-06-17"
    assert set(night["ensemble"]) == {"Tex Logan", "Bill Monroe"}
    rows = S.from_releases([night])
    assert {r["target"]["date"] for r in rows} == {"1965-06-17"} and {r["target"]["kind"] for r in rows} == {"show"}
    # with a block, the block is the date, whatever date= says beside it (every show page of 2026 has both)
    both = S.show_page("Show:X-26510890", "{{Show|artists=X|blockheight=26510890|date=Friday, November 27, 2026}}\n{{Ensemble|Ann|Bob}}")
    assert both["block"] == "26510890" and both["day"] == ""
    assert {r["target"]["date"] for r in S.from_releases([both])} == {"block 26510890"}
    # but the day and the time the page writes are kept beside it, on the show's own clock, for its card (show_nights.py):
    # the block's time is the world's, and Kyle Tuttle's Monday night at Dee's is a Tuesday by it
    timed = S.show_page("Show:X-26531994", "{{Show|artists=X|blockheight=26531994|date=Monday, November 30, 2026"
                        "|show_time=7:30 PM}}\n{{Ensemble|Ann|Bob}}")
    assert (timed["said_day"], timed["said_clock"]) == ("2026-11-30", "19:30")
    assert (both["said_day"], both["said_clock"]) == ("2026-11-27", "")
    assert all(r["target"]["date"] == "block 26531994" and "said_day" not in r["target"] for r in S.from_releases([timed]))
    # and a date nobody can read is no date: the night is still read, undated
    vague = S.show_page("Show:X-1", "{{Show|artists=X|date=a summer night}}\n{{Ensemble|Ann|Bob}}")
    assert vague["day"] == "" and {r["target"]["date"] for r in S.from_releases([vague])} == {""}


def test_a_show_pages_lineup_is_read_only_as_far_as_a_person_has_verified_it():
    # A whole {{Ensemble}} inside a wrapper used to be read: the names in it carry no brace of their own.
    box = "{{Show|artists=X|date=1965-06-17}}\n"
    block = "{{Ensemble\n|Tex Logan\n|Bill Monroe\n|title=Cotton-Eyed Joe\n}}"
    assert set(S.show_page("Show:A-1", box + block)["ensemble"]) == {"Tex Logan", "Bill Monroe"}
    assert S.show_page("Show:A-1", box + '<proposed by="Blu">' + block + "</proposed>") is None
    assert S.show_page("Show:A-1", box + "{{Bot_proposes|" + block + "|by=Blu}}") is None
    # a verified block beside a proposed one: only the verified one's people stood there
    mixed = S.show_page("Show:A-1", box + "{{Ensemble|Peter Rowan|Bill Keith}}\n{{Bot_proposes|" + block + "|by=Blu}}")
    assert set(mixed["ensemble"]) == {"Peter Rowan", "Bill Keith"}
    # list lines: the verified ones, and a heading whose every line still waits names no act
    listed = S.show_page("Show:A-1", box + """== Ensemble ==
* [[Tex Logan]]: fiddle
* {{Bot_proposes|[[David Grisman]]: bass|by=Blu}}
<proposed by="Blu">
* [[Bill Keith]]: banjo
</proposed>
=== White House Blues ===
* {{Bot_proposes|[[Richard Greene]]: fiddle|by=Blu}}
""")
    assert listed["ensemble"] == {"Tex Logan": ["fiddle"]} and [b["title"] for b in listed["bands"]] == [""]
    # what somebody proposes to take off still stands until a person agrees
    going = S.show_page("Show:A-1", box + '== Ensemble ==\n<proposed by="Blu" action="remove">\n* [[Tex Logan]]\n</proposed>\n')
    assert set(going["ensemble"]) == {"Tex Logan"}


def test_videos_and_show_pages_put_their_people_on_stage_together():
    rows = S.from_releases([
        {"video": "QmV", "title": "Station Inn sit in with", "performers": ["Justin Myles Holmes", "Tristan Scroggins"],
         "venue": "Station Inn 12_8_23", "block": "18773279"},
        {"show": "Show:KyleTuttle-26482267", "artist": "Kyle Tuttle", "venue": "Dee's", "block": "26482267",
         "ensemble": {"Kyle Tuttle": [], "Geoff Saunders": ["bass"]}}])
    v = [r for r in rows if r["target"]["id"] == "video:QmV"]
    assert {r["person"] for r in v} == {"Justin Myles Holmes", "Tristan Scroggins"}
    assert v[0]["target"]["kind"] == "show" and v[0]["target"]["date"] == "block 18773279" and v[0]["scope"] == "show"
    assert v[0]["source"] == "https://pickipedia.xyz/wiki/Release:QmV"
    s = [r for r in rows if r["target"]["id"] == "wiki:Show:KyleTuttle-26482267"]
    assert {r["person"]: r["roles"] for r in s} == {"Kyle Tuttle": [], "Geoff Saunders": ["bass"]}
    assert s[0]["target"]["artist"] == "Kyle Tuttle" and s[0]["source"] == "https://pickipedia.xyz/wiki/Show:KyleTuttle-26482267"
    kinds = {(p["a"], p["b"]): p["kind"] for p in S.pairs(rows)}
    assert kinds == {("Justin Myles Holmes", "Tristan Scroggins"): "show", ("Geoff Saunders", "Kyle Tuttle"): "show"}


def test_a_video_that_says_which_show_it_is_of_hangs_on_that_night(tmp_path):
    by_sa = "https://creativecommons.org/licenses/by-sa/4.0/"
    pages = {
        "Release:QmN": "release_type: video\ntitle: Night one\nblockheight: 15735471\nshow: arthel:show:0-15735471\nfilmed_by: Sam Sample\n"
                       "performers:\n- Ann One\n- Guest Three\n- Your mom\n",
        "Release:QmO": "release_type: video\ntitle: From the bar\nshow: arthel:show:0-15735471\n",                    # names nobody
        "Release:QmW": "release_type: video\ntitle: At Dee's\nshow: 'wiki:Show:Dees-1'\nperformers: [Guest Three]\nlicense: " + by_sa + "\n",
        "Release:QmX": "release_type: video\ntitle: No such night\nshow: arthel:show:0-9\nperformers: [Ann One, Guest Three]\n",
        "Release:QmY": "release_type: video\ntitle: Nor this\nshow: arthel:show:0-9\nperformers: [Ann One]\n",
    }
    got = [r for r in S.fetch_releases("https://wiki.example/", get=_wiki(pages, people={"Ann One", "Guest Three"})) if r.get("video")]
    assert got[0] == {"video": "QmN", "title": "Night one", "performers": ["Ann One", "Guest Three"], "venue": "", "block": "15735471",
                      "of": "arthel:show:0-15735471", "by": "Sam Sample"}
    assert [r["video"] for r in got] == ["QmN", "QmO", "QmW", "QmX", "QmY"]
    assert S.from_releases(got) == []                                       # none is a night of its own yet
    night = {"kind": "show", "id": "arthel:show:0-15735471", "title": "devcon VI night 1", "date": "block 15735471", "artist": "The Band"}
    dees = {"kind": "show", "id": "wiki:Show:Dees-1", "title": "Show:Dees-1", "date": "", "artist": ""}
    arthel, page = "https://github.com/cryptograss/arthel/x.yaml", "https://pickipedia.xyz/wiki/Show:Dees-1"
    held = [S.credit("Ann One", ["banjo"], night, "show", [], arthel, "arthel", "t"), S.credit("Bob Two", [], night, "show", [], arthel, "arthel", "t"),
            S.credit("Ann One", [], dees, "show", [], page, "pickipedia", "t"), S.credit("Bob Two", [], dees, "show", [], page, "pickipedia", "t")]
    rows, lost = S.hang_videos(held, got)
    on = lambda t: sorted((r["person"], r["source"]) for r in rows if r["target"]["id"] == t)
    # whoever the show has already is not credited twice; whom only the video names is there by its Release
    assert on(night["id"]) == [("Ann One", arthel), ("Bob Two", arthel), ("Guest Three", "https://pickipedia.xyz/wiki/Release:QmN")]
    assert {r["target"]["id"] for r in rows} == {night["id"], dees["id"], "video:QmX"}
    assert [v["video"] for v in lost] == ["QmX", "QmY"]                      # their show isn't here: the one that names two is a night of its own
    # into the store and out of it, and on into graph.json
    rows = [json.loads(json.dumps(r)) for r in rows]
    db = str(tmp_path / "c.sqlite")
    S.to_sqlite(rows, db).close()
    import connectome_card
    import connectome_graph as cg
    whole, credits = connectome_card.load_whole(db)
    assert whole[night["id"]]["videos"] == [{"cid": "QmN", "title": "Night one", "by": "Sam Sample"}, {"cid": "QmO", "title": "From the bar", "by": ""}]
    # a show page's night is as free as the video of it; ours is Permanent as it was; neither says the video's licence is its own
    tier = lambda t: cg.tier(t, whole[t]["formats"], whole[t]["date"])
    assert (tier(night["id"]), tier(dees["id"]), cg.tier(dees["id"], ["video: QmO"]), cg.tier(dees["id"], [])) == (2, 2, 1, 0)
    assert cg.licence_of(whole[dees["id"]]["formats"]) == ("", "")
    g = cg.export(S.pairs(rows), whole, credits, lambda n: True, {}, [], "", lambda t, x: "", {}, "")
    at = {m[0]: i for i, m in enumerate(g["music"])}
    assert g["videos"] == {str(at[night["id"]]): [["QmN", "Night one", "Sam Sample"], ["QmO", "From the bar", ""]],
                           str(at[dees["id"]]): [["QmW", "At Dee's", ""]]}
    assert (g["music"][at[night["id"]]][6], g["music"][at[dees["id"]]][6]) == (arthel, page)   # where to check the night: never its video


def test_a_video_finds_a_night_that_is_a_page_and_a_file_by_either_id(tmp_path):
    # one_night gives the Bundy night arthel's id; a video's Release may say `show:` by the page's
    (tmp_path / "shows").mkdir()
    (tmp_path / "shows" / "0-25254342.yaml").write_text('title: "Justin Holmes at The Bundy Museum"\nensemble:\n  "Justin Holmes": ["guitar"]\n')
    page = {"show": "Show:JustinHolmes-25254342", "artist": "", "venue": "", "block": "25247741", "ensemble": {"Justin Holmes": [], "Skyler Golden": []}}
    videos = [{"video": "QmP", "title": "By the page", "performers": ["Paul Sanna"], "venue": "", "block": "", "of": "wiki:Show:JustinHolmes-25254342", "by": ""},
              {"video": "QmF", "title": "By the file", "performers": [], "venue": "", "block": "", "of": "arthel:show:0-25254342", "by": "Sam Sample"}]
    rows = S.one_night(S.from_arthel(str(tmp_path)) + S.from_releases([page] + videos), [page], str(tmp_path), say=lambda *a: None)
    rows, lost = S.hang_videos(rows, videos)
    assert lost == [] and {r["target"]["id"] for r in rows} == {"arthel:show:0-25254342"}
    night = rows[0]["target"]
    assert night["videos"] == [{"cid": "QmP", "title": "By the page", "by": ""}, {"cid": "QmF", "title": "By the file", "by": "Sam Sample"}]
    assert night["formats"] == ["show page: Show:JustinHolmes-25254342", "video: QmP", "video: QmF"]
    assert sorted({r["person"] for r in rows}) == ["Justin Holmes", "Paul Sanna", "Skyler Golden"]    # whom only the video names is there too
    assert sum(r["person"] == "Paul Sanna" for r in rows) == 1


def test_a_ready_track_is_read_with_its_ensemble_and_its_release_title():
    pages = {
        "Release:QmA": "title: Immutable Strings - Reuben's Train (from web3summit 2024)\n",
        "Release:QmA/Metadata": "State: production\nensemble:\n  Kuba Hejhal: [fiddle]\n  Justin Holmes: [guitar, vocals]\n",
        "Release:QmB/Metadata": "state: beta\nensemble:\n  Someone: [banjo]\n",            # not ready
        "Release:QmC/Metadata": "ensemble:\n  Someone: [banjo]\n",                         # no state: alpha
        "Release:QmD": "title: Paint Exchange\n",
        "Release:QmD/Metadata": "state: production\ntitle: QmD/Metadata\nensemble:\n  Cory Walker: banjo\n",
        "Release:QmE/Metadata": "state: production\ntitle: QmE/Metadata\nensemble:\n  Nobody Named: [bass]\n",
    }
    got = S.fetch_releases("https://wiki.example/", get=_wiki(pages))
    assert [r["cid"] for r in got] == ["QmA", "QmD", "QmE"]
    assert got[0]["title"] == "Immutable Strings - Reuben's Train (from web3summit 2024)"
    assert got[0]["ensemble"] == {"Kuba Hejhal": ["fiddle"], "Justin Holmes": ["guitar", "vocals"]}
    assert got[1] == {"cid": "QmD", "title": "Paint Exchange", "ensemble": {"Cory Walker": ["banjo"]}}
    assert got[2]["title"] == ""                     # its only title is its own path: no name to give it


def test_a_ready_track_is_a_record_of_its_own_unless_arthel_holds_the_cut(tmp_path):
    songs = tmp_path / "songs_and_tunes"
    songs.mkdir()
    (songs / "paint-exchange.yaml").write_text("title: Paint Exchange\n")
    rels = [{"cid": "QmA", "title": "Reuben's Train (live)", "ensemble": {"Kuba Hejhal": ["fiddle"], "Justin Holmes": ["guitar"]}},
            {"cid": "QmD", "title": "Paint Exchange", "ensemble": {"Cory Walker": ["banjo"]}},
            {"cid": "QmE", "title": "", "ensemble": {"Nobody Named": ["bass"]}}]
    rows = S.from_releases(rels, str(tmp_path))
    assert {r["person"] for r in rows} == {"Kuba Hejhal", "Justin Holmes"}
    r = rows[0]
    assert r["target"] == {"kind": "record", "id": "release:QmA", "title": "Reuben's Train (live)", "date": "", "artist": "",
                           "group": "release:QmA"}
    assert r["scope"] == "track" and r["tracks"] == [{"position": "", "title": "Reuben's Train (live)"}]
    assert r["source"] == "https://pickipedia.xyz/wiki/Release:QmA/Metadata"
    pair = S.pairs(rows)
    assert len(pair) == 1 and pair[0]["kind"] == "track"


# ---- bands: a page, its stints, and the lineups worked out of them (Justin, #connectome, 27 Nov 2026) ----

MCCOURYS = """<proposed by="Blu">
{{BandInfo
|kind=regular
|offshoot_of=Del McCoury Band
}}
</proposed>
== Members ==
{{Band member|Ronnie McCoury|mandolin|source=https://www.thetravelinmccourys.com/about|checked=2026-11-27}}
{{Band member|[[Rob McCoury|Robbie]]|banjo}}
{{Band member|1=Alan Bartram|2=bass}}
{{Band member|Jason Carter|fiddle|until=2025-02-10|source=https://example.com/story?id=7&x=y}}
<proposed by="Blu">
{{Band member|Cody Kilby|guitar|from=2015-11-10}}
</proposed>
* {{Bot_proposes|{{Band member|Christian Ward|fiddle|from=2025-02-24}}|by=Blu}}
{{Band member|Somebody Else|dobro|status=proposed}}
<proposed by="Re" action="remove">
{{Band member|Still Here|guitar|from=2019}}
</proposed>
"""


def test_a_band_page_is_read_only_as_far_as_a_person_has_verified_it():
    got = S.band_page("The Travelin' McCourys", MCCOURYS)
    # the infobox still waits for a person, so its kind and what it grew out of aren't read
    assert (got["band"], got["kind"], got["offshoot_of"], got["billed_as"]) == ("The Travelin' McCourys", "", "", [])
    # nor a stint in a <proposed> block, in {{Bot_proposes}}, or marked status=proposed; one whose removal is only
    # proposed still stands
    assert [s["name"] for s in got["stints"]] == ["Ronnie McCoury", "Rob McCoury", "Alan Bartram", "Jason Carter", "Still Here"]
    assert got["stints"][0] == {"name": "Ronnie McCoury", "plays": "mandolin", "from": "", "until": "",
                                "source": "https://www.thetravelinmccourys.com/about", "checked": "2026-11-27"}
    assert got["stints"][3]["until"] == "2025-02-10" and got["stints"][3]["source"] == "https://example.com/story?id=7&x=y"
    assert S.band_page("Nobody Yet", '<proposed by="Blu">\n{{BandInfo|kind=regular}}\n{{Band member|Ann}}\n</proposed>') is None


def test_a_verified_infobox_says_the_kind_the_leader_and_the_other_names():
    got = S.band_page("Billy Strings (band)", "{{BandInfo\n|kind=Regular\n|leader=[[Billy Strings]]\n"
                      "|billed_as=Billy Strings; [[Billy Strings Band]]\n|website=https://x.example/?a=b\n}}")
    assert (got["kind"], got["leader"], got["billed_as"], got["stints"]) == ("regular", "Billy Strings",
                                                                          ["Billy Strings", "Billy Strings Band"], [])
    assert S.band_page("Odd", "{{BandInfo|kind=supergroup}}")["kind"] == ""        # a kind the model doesn't have is not guessed at


def test_a_stint_with_a_date_nobody_can_read_is_left_out_and_named():
    got = S.band_page("A Band", "{{BandInfo}}\n{{Band member|Ann|fiddle|from=2015}}\n{{Band member|Bob|bass|from=November 2015}}\n"
                      "{{Band member|Cat|banjo|from=2015-13}}\n{{Band member|Dee|guitar|from=2019|until=2017}}\n"
                      "{{Band member|Eve|mandolin|from=2015-11|until=2015-11-30}}")
    assert [s["name"] for s in got["stints"]] == ["Ann", "Eve"]
    assert got["unread"] == ["Bob: November 2015 to ?", "Cat: 2015-13 to ?", "Dee: 2019 to 2017"]


def test_a_part_date_is_read_at_its_widest():
    assert [S.day_from(d) for d in ("", "2015", "2015-11", "2015-11-10")] == ["", "2015-01-01", "2015-11-01", "2015-11-10"]
    assert [S.day_until(d) for d in ("", "2015", "2015-11", "2015-12", "2015-11-10")] == [
        "", "2016-01-01", "2015-12-01", "2016-01-01", "2015-11-10"]


STINTS = [{"name": "Ronnie", "from": "", "until": ""}, {"name": "Jason", "from": "", "until": "2025-02-10"},
          {"name": "Cody", "from": "2015-11-10", "until": ""}, {"name": "Christian", "from": "2025-02-24", "until": ""}]


def test_lineups_are_worked_out_of_the_stints():
    assert S.lineups(STINTS) == [("", "2015-11-10", ["Ronnie", "Jason"]),
                                 ("2015-11-10", "2025-02-10", ["Ronnie", "Jason", "Cody"]),
                                 ("2025-02-10", "2025-02-24", ["Ronnie", "Cody"]),       # the two weeks between two stories
                                 ("2025-02-24", "", ["Ronnie", "Cody", "Christian"])]
    assert S.lineup_at(STINTS, "2014-05-24") == ["Ronnie", "Jason"]
    assert S.lineup_at(STINTS, "2025-02-10") == ["Ronnie", "Cody"]                      # gone the day the leaving was news
    assert S.lineup_at(STINTS, "2025-02-24") == ["Ronnie", "Cody", "Christian"]
    assert S.lineups([]) == []


def test_a_change_of_instrument_is_a_second_stint_and_the_same_lineup():
    stints = [{"name": "Ann", "plays": "fiddle", "from": "2015", "until": "2019"},
              {"name": "Ann", "plays": "mandolin", "from": "2020", "until": ""},
              {"name": "Bob", "plays": "bass", "from": "2015", "until": "2017"},
              {"name": "Bob", "plays": "bass", "from": "2022", "until": ""}]      # left, and came back
    assert S.lineups(stints) == [("2015-01-01", "2018-01-01", ["Ann", "Bob"]), ("2018-01-01", "2022-01-01", ["Ann"]),
                                 ("2022-01-01", "", ["Ann", "Bob"])]
    assert S.lineups([{"name": "Ann", "from": "2001", "until": "2003"}, {"name": "Bob", "from": "2010", "until": ""}]) == [
        ("2001-01-01", "2004-01-01", ["Ann"]), ("2010-01-01", "", ["Bob"])]       # the years with nobody are no lineup


def test_the_wikis_band_pages_come_with_the_ready_tracks_and_put_nobody_on_a_stage(tmp_path):
    pages = {"The Travelin' McCourys": MCCOURYS, "Arkansauce": "{{BandInfo|kind=regular}}",
             "Waiting": '<proposed by="Blu">{{BandInfo}}</proposed>'}
    got = S.fetch_releases("https://wiki.example/", get=_wiki(pages))
    assert [(b["band"], b["kind"], len(b["stints"])) for b in got] == [("Arkansauce", "regular", 0), ("The Travelin' McCourys", "", 5)]
    assert S.from_releases(got) == []                                       # a stint is no credit
    db = S.to_sqlite([], str(tmp_path / "c.sqlite"), got)
    assert db.execute("SELECT name, kind FROM bands ORDER BY name").fetchall() == [("Arkansauce", "regular"), ("The Travelin' McCourys", "")]
    on = lambda day: [r[0] for r in db.execute(
        "SELECT member FROM stints WHERE band = :band AND (from_day = '' OR from_day <= :day) "
        "AND (until_day = '' OR :day < until_day) ORDER BY n", {"band": "The Travelin' McCourys", "day": day})]
    assert on("2017-07-03") == ["Ronnie McCoury", "Rob McCoury", "Alan Bartram", "Jason Carter"]
    assert on("2025-03-01") == ["Ronnie McCoury", "Rob McCoury", "Alan Bartram", "Still Here"]


def test_a_verified_bands_members_and_its_names_are_given_to_the_tape_reader(tmp_path):
    bands = [{"band": "The Band", "billed_as": ["Band, The", "Ann Leader"], "leader": "Ann Leader",
              "stints": [{"name": "Bob Member"}, {"name": "Cher"}, {"name": "Bob Member"}]},
             {"band": "Arkansauce", "stints": []}]
    # a member of one word is too loose; a band billed as its leader doesn't put the leader on the list
    assert S.band_names(bands) == ["Bob Member", "The Band", "Band, The", "Arkansauce"]
    (tmp_path / "lma" / "x").mkdir(parents=True)
    (tmp_path / "lma" / "x" / "tape.json").write_text(json.dumps({"metadata": {
        "identifier": "tape", "creator": "Somebody", "date": "2020-01-01",
        "description": "Bob Member - bass\nKyle Tuttle - banjo\nw/ Arkansauce"}}))
    read = lambda releases: sorted({r["person"] for r in S.build(str(tmp_path), None, ["Kyle Tuttle"], releases)})
    assert read([]) == ["Kyle Tuttle"]
    assert read([dict(b, kind="", offshoot_of="") for b in bands]) == ["Arkansauce", "Bob Member", "Kyle Tuttle"]


def test_everyone_a_tapes_lineup_names_is_on_its_stage_known_or_not(tmp_path):
    # Justin, #connectome, 17 Dec 2026, 06:12Z: "If somebody is on an archive.org page, regardless of whether they are
    # on any of our lists, we definitely want to capture that information". Jed Clark, "Jed Clark - bass" on a Station
    # Inn tape the cache held, was never read, since nothing told the reader to look for him.
    (tmp_path / "lma" / "x").mkdir(parents=True)
    (tmp_path / "lma" / "x" / "tape.json").write_text(json.dumps({"metadata": {
        "identifier": "tape", "creator": "Somebody", "date": "2020-01-01",
        "description": "Maddie Denton - fiddle\nKyle Tuttle - banjo\nBass: Jed Clark\nBS Billy Strings - guitar, vocals\n"
                       "Special Guests:\nSam Leslie\nLeftover Salmon\n"
                       "04. Lonesome Road (a Vickie Vaughn song)\n05. Shady Grove $\n$ w/ Silas Herman (electric guitar)\n"
                       "Thanks to Some Engineer for the board\nDawg - mandolin\n"
                       "As the sons of bluegrass legend Del McCoury, Ronnie McCoury (mandolin) and Rob McCoury (banjo) "
                       "continue their father's work."}}))
    (tmp_path / "lma" / "x" / "other.json").write_text(json.dumps({"metadata": {
        "identifier": "other", "creator": "Leftover Salmon", "date": "2020-01-02", "description": ""}}))
    on_tape = lambda: {r["person"]: (r["scope"], r["shape"]) for r in S.build(str(tmp_path), None, ["Kyle Tuttle"])
                       if r["target"]["id"] == "lma:tape"}
    assert on_tape() == {
        "Kyle Tuttle": ("show", "name-instrument"),             # on the list, as before
        "Maddie Denton": ("show", "name-instrument"),           # on no list, in a lineup line of each shape
        "Jed Clark": ("show", "name-instrument"),
        "Billy Strings": ("show", "name-instrument"),           # a key's initials before the name are not the name
        "Sam Leslie": ("show", "listed under header"),          # under a lineup's header, bare
        "Silas Herman": ("song", "footnote"),                   # a footnote's guest, on the song it marks
    }   # not a writer, a thank-you, one word, an act listed bare (Leftover Salmon made a tape of its own), or a
        # biography's pickers, though it gives them instruments (the reader puts them off the stage)
    silas = [r for r in S.build(str(tmp_path), None, []) if r["person"] == "Silas Herman"]
    assert [t["title"] for r in silas for t in r["tracks"]] == ["05. Shady Grove"]


def test_a_tapes_featuring_line_puts_everyone_it_names_on_the_stage(tmp_path):
    # Justin, #connectome, 18 Dec 2026, 23:31Z: "Why is The Dawg not on this graph?" (Sam Grisman Project at the Moore
    # Theatre, 25 Mar 2025.) The tape's lineup is one line, "Featuring: David “Dawg” Grisman, ...": the names on the
    # list were read from it, and nobody else was.
    (tmp_path / "lma" / "x").mkdir(parents=True)
    (tmp_path / "lma" / "x" / "tape.json").write_text(json.dumps({"metadata": {
        "identifier": "tape", "creator": "Sam Grisman Project", "date": "2025-03-25",
        "description": "David Grisman\n02 - Dawg's Waltz (David Grisman)\n"
                       "Featuring: David “Dawg” Grisman, Samson Grisman, Sam Bush, Jim Kerwin, Tracy Grisman"}}))
    on_tape = lambda names: {r["person"]: (r["scope"], r["shape"]) for r in S.build(str(tmp_path), None, names)
                             if r["target"]["id"] == "lma:tape" and r["scope"] in S.ON_STAGE}
    assert on_tape(["Sam Bush"]) == {n: ("show", "billing") for n in
                                     ["David Grisman", "Samson Grisman", "Sam Bush", "Jim Kerwin", "Tracy Grisman"]}
    # with no such line he is on no stage for being the tune's writer, or for his name alone on a line
    (tmp_path / "lma" / "x" / "tape.json").write_text(json.dumps({"metadata": {
        "identifier": "tape", "creator": "Sam Grisman Project", "date": "2025-03-25",
        "description": "David Grisman\n02 - Dawg's Waltz (David Grisman)\nFeaturing: the music of Jerry Garcia and David Grisman"}}))
    assert on_tape(["Sam Bush"]) == {}


def test_a_picker_another_source_names_is_read_in_a_name_instrument_line_and_nowhere_else(tmp_path):
    # Jed Clark was in the graph from Discogs (Justin, #connectome, 17 Dec 2026, 05:51Z: "it's probably time to revisit
    # this process"): a picker another source names is read where a line gives them an instrument, though the line is
    # no lineup's, and nowhere else
    (tmp_path / "lma" / "x").mkdir(parents=True)
    (tmp_path / "lma" / "x" / "tape.json").write_text(json.dumps({"metadata": {
        "identifier": "tape", "creator": "Somebody", "date": "2020-01-01",
        "description": "Kyle Tuttle - banjo\nMaddie Denton played fiddle all night.\n04. Lonesome Road (a Vickie Vaughn song)"}}))
    on_tape = lambda: sorted({r["person"] for r in S.build(str(tmp_path), None, ["Kyle Tuttle"]) if r["target"]["id"] == "lma:tape"})
    assert on_tape() == ["Kyle Tuttle"]                          # nobody else is known, and no lineup line names them
    (tmp_path / "discogs").mkdir()
    (tmp_path / "discogs" / "34168519.json").write_text(json.dumps(JULIA))
    # Maddie Denton and Vickie Vaughn are on a Discogs record now: Maddie's line is read; Vickie, named as the
    # song's writer, is not
    assert on_tape() == ["Kyle Tuttle", "Maddie Denton"]
    maddie = [r for r in S.build(str(tmp_path), None, ["Kyle Tuttle"]) if r["person"] == "Maddie Denton" and r["target"]["id"] == "lma:tape"]
    assert [(r["scope"], r["shape"]) for r in maddie] == [("show", "name-instrument")]


def test_a_source_was_fetched_when_its_file_was_written_and_the_rest_when_the_store_was_built(tmp_path):
    import os
    raw = tmp_path / "raw"
    for rel, t in (("discogs/34168519.json", 1763000000), ("lma/items/22-true-life-blues.json", 1762000000)):
        (raw / rel).parent.mkdir(parents=True, exist_ok=True)
        (raw / rel).write_text("{}")
        os.utime(raw / rel, (t, t))
    tape = {"person": "X", "roles": [], "scope": "show", "tracks": [], "source": "", "source_kind": "LMA", "read_by": "",
            "target": {"kind": "show", "id": "lma:22-true-life-blues", "title": "", "date": ""}}
    ours = {"person": "Y", "roles": [], "scope": "show", "tracks": [], "source": "", "source_kind": "arthel", "read_by": "",
            "target": {"kind": "show", "id": "arthel:show:0-21940657", "title": "", "date": ""}}
    odd = {"person": "Z", "roles": [], "scope": "show", "tracks": [], "source": "", "source_kind": "", "read_by": "",
           "target": {"kind": "show", "id": "lma:../../etc/passwd", "title": "", "date": ""}}
    rows = S.stamp_fetched(S.from_discogs(JULIA) + [tape, ours, odd], str(raw), 1764400000)
    when = {r["target"]["id"]: r["target"]["fetched"] for r in rows}
    assert when == {"discogs:34168519": "2025-11-13T02:13:20Z",          # its file's time: fetched once and kept
                    "lma:22-true-life-blues": "2025-11-01T12:26:40Z",    # a tape's file, under its collection
                    "arthel:show:0-21940657": "2025-11-29T07:06:40Z",    # read again at each build: the build's time
                    "lma:../../etc/passwd": "2025-11-29T07:06:40Z"}      # no path out of the cache is looked at
    db = S.to_sqlite(rows, str(tmp_path / "c.sqlite"))
    assert db.execute("SELECT fetched FROM targets WHERE id = 'discogs:34168519'").fetchone() == ("2025-11-13T02:13:20Z",)


# ---------------------------------------------------------------------------
# Bandcamp: a record's own page, and what it says of the record
# ---------------------------------------------------------------------------

SIDEWAYS = "https://thesteelwheels.bandcamp.com/album/sideways discogs:34168519"
CC_ND = "https://creativecommons.org/licenses/by-nc-nd/4.0/"


def a_bandcamp(monkeypatch, pages, asked=None):
    """Bandcamp, answered from here: url -> (rights, licence); a url not in pages is its challenge page."""
    def reading(url):
        if asked is not None:
            asked.append(url)
        if url not in pages:
            raise S.sideman.NotABandcampRecord(url)
        return {"source": "Bandcamp", "url": url, "artist": "The Steel Wheels", "title": "Sideways", "people": {},
                "credits_text": "Trent Wagler: guitar", "rights": pages[url][0], "licence": pages[url][1]}
    monkeypatch.setattr(S.sideman, "bandcamp_reading", reading)


def test_a_bandcamp_line_names_a_record_page_and_the_record_it_is(tmp_path):
    f = tmp_path / "sources.txt"
    f.write_text("discogs 34168519\nbandcamp " + SIDEWAYS + "\n"
                 "bandcamp https://x.bandcamp.com/track/one mb:656396d5-0224-4959-9ba2-734697fe0117\n")
    got = S.read_sources(str(f))
    assert got["bandcamp"] == [SIDEWAYS, "https://x.bandcamp.com/track/one mb:656396d5-0224-4959-9ba2-734697fe0117"]
    assert S.bandcamp_ident(SIDEWAYS) == "thesteelwheels--album--sideways"
    # one of cryptograss's own records, as arthel names it, spaces and all (Vowel Sounds, 4 Dec 2026)
    f.write_text("bandcamp https://justinholmes.bandcamp.com/album/vowel-sounds arthel:vowel sounds\n")
    own = S.read_sources(str(f))["bandcamp"]
    assert own == ["https://justinholmes.bandcamp.com/album/vowel-sounds arthel:vowel sounds"]
    assert S.bandcamp_ident(own[0]) == "justinholmes--album--vowel-sounds"
    for bad in ("bandcamp https://thesteelwheels.bandcamp.com/album/sideways",            # no record named
                "bandcamp https://x.bandcamp.com/album/x arthel:",                        # nor one of ours with no name
                "bandcamp https://x.bandcamp.com/album/x arthel:Vowel Sounds",            # arthel's names are lower case
                "bandcamp https://bandcamp.com.example.org/album/x discogs:1",            # not Bandcamp
                "bandcamp http://x.bandcamp.com/album/x discogs:1",
                "bandcamp https://x.bandcamp.com/album/../x discogs:1",
                "bandcamp https://x.bandcamp.com/music discogs:1",                        # a band's page, not a record's
                "bandcamp https://x.bandcamp.com/album/x lma:tape0"):
        f.write_text(bad + "\n")
        try:
            S.read_sources(str(f))
        except ValueError:
            continue
        raise AssertionError(bad)


def test_a_bandcamp_page_is_fetched_once_and_kept_with_the_record_it_is(tmp_path, monkeypatch):
    asked, raw = [], tmp_path / "raw"
    a_bandcamp(monkeypatch, {SIDEWAYS.split(" ")[0]: ("some rights reserved", CC_ND)}, asked)
    assert S.fetch(str(raw), bandcamp=[SIDEWAYS]) == (1, [], 0)
    doc = json.load(open(raw / "bandcamp" / "thesteelwheels--album--sideways.json"))
    assert doc["is"] == "discogs:34168519" and doc["licence"] == CC_ND and doc["credits_text"] == "Trent Wagler: guitar"
    assert S.fetch(str(raw), bandcamp=[SIDEWAYS]) == (0, [], 0) and len(asked) == 1       # kept: not asked for again
    # the line now says another record: the cache says so too, and the page is not fetched again
    assert S.fetch(str(raw), bandcamp=[SIDEWAYS.replace("discogs:34168519", "discogs:7")]) == (0, [], 0)
    assert json.load(open(raw / "bandcamp" / "thesteelwheels--album--sideways.json"))["is"] == "discogs:7"
    assert len(asked) == 1


def test_bandcamps_challenge_page_is_a_failure_that_waits_and_a_budget_holds_it_too(tmp_path, monkeypatch):
    a_bandcamp(monkeypatch, {})
    got, failed, waiting = S.fetch(str(tmp_path), bandcamp=[SIDEWAYS])
    assert (got, waiting) == (0, 0) and failed[0].startswith("bandcamp thesteelwheels--album--sideways")
    assert not (tmp_path / "bandcamp" / "thesteelwheels--album--sideways.json").exists()
    assert S.fetch(str(tmp_path), bandcamp=[SIDEWAYS], budget=0) == (0, [], 1)


def page_kept(raw, name, **doc):
    os.makedirs(os.path.join(raw, "bandcamp"), exist_ok=True)
    with open(os.path.join(raw, "bandcamp", name + ".json"), "w") as out:
        json.dump(dict({"url": "https://thesteelwheels.bandcamp.com/album/" + name, "is": "discogs:34168519"}, **doc), out)


def test_what_a_records_bandcamp_page_says_goes_onto_the_record_and_onto_nobody(tmp_path):
    raw = str(tmp_path)
    julia = dict(JULIA, formats=[{"name": "CD", "descriptions": ["Album"]}])
    page_kept(raw, "sideways", rights="some rights reserved", licence=CC_ND)
    rows = S.bandcamp_says(S.from_discogs(julia) + S.from_discogs(SAFE), raw)
    ours = [r for r in rows if r["target"]["id"] == "discogs:34168519"]
    assert ours and all(r["target"]["formats"] == ["CD (Album)", "Bandcamp: https://thesteelwheels.bandcamp.com/album/sideways",
                                                    "licence: " + CC_ND] for r in ours)      # said once, on every row
    assert {tuple(r["target"]["formats"]) for r in rows if r["target"]["id"] == "discogs:35460307"} == {()}   # the other record: untouched
    assert len(rows) == len(S.from_discogs(julia) + S.from_discogs(SAFE))                    # and nobody new is on anything
    db = S.to_sqlite(rows, str(tmp_path / "c.sqlite"))
    assert db.execute("SELECT formats FROM targets WHERE id = 'discogs:34168519'").fetchone()[0].endswith("; licence: " + CC_ND)


def test_a_page_with_all_rights_reserved_says_only_that_bandcamp_sells_it_and_one_with_no_word_says_nothing(tmp_path):
    raw = str(tmp_path / "a")
    page_kept(raw, "sideways", rights="all rights reserved", licence="")
    assert S.bandcamp_says(S.from_discogs(JULIA), raw)[0]["target"]["formats"] == [
        "Bandcamp: https://thesteelwheels.bandcamp.com/album/sideways"]
    raw = str(tmp_path / "b")
    page_kept(raw, "sideways", rights="", licence="")                 # a page that sells only a pressing
    assert S.bandcamp_says(S.from_discogs(JULIA), raw)[0]["target"]["formats"] == []
    raw = str(tmp_path / "c")
    page_kept(raw, "sideways", rights="some rights reserved", licence=CC_ND, **{"is": "discogs:999"})
    assert S.bandcamp_says(S.from_discogs(JULIA), raw)[0]["target"]["formats"] == []      # a record the store lacks: no one's


def test_build_reads_the_bandcamp_pages_in_the_cache_and_fetch_takes_them_from_a_sources_file(tmp_path, monkeypatch, capsys):
    raw = tmp_path / "raw"
    (raw / "discogs").mkdir(parents=True)
    (raw / "discogs" / "34168519.json").write_text(json.dumps(JULIA))
    a_bandcamp(monkeypatch, {SIDEWAYS.split(" ")[0]: ("some rights reserved", CC_ND)})
    sources = tmp_path / "sources.txt"
    sources.write_text("bandcamp " + SIDEWAYS + "\n")
    assert S.main(["x", "fetch", "--raw", str(raw), "--sources", str(sources)]) == 0
    assert capsys.readouterr().out == "fetched 1; 0 failed\n"
    rows = S.build(str(raw))
    assert rows and all(r["target"]["formats"][-1] == "licence: " + CC_ND for r in rows)


# ---- a Release that states its licence (magent, #connectome, 2 Dec 2026, 00:35Z: `license`, `license_source`) ----

BY_ND = "https://creativecommons.org/licenses/by-nd/4.0/"
WHISKEY = "https://railyardghosts.bandcamp.com/album/medicinal-whiskey"


def test_a_ready_track_has_its_own_licence_or_its_records_and_a_video_has_its_own():
    pages = {
        "Release:QmRecord": "title: Medicinal Whiskey\nlicense: " + BY_ND + "\nlicense_source: " + WHISKEY + "\n",
        "Release:QmOne": "title: One\nparent_release: QmRecord\ntrack_number: 1\n",
        "Release:QmOne/Metadata": "state: production\nensemble:\n  A B: [banjo]\n  C D: [fiddle]\n",
        # a track that says its own: a page that sends the reader to each track's licence
        "Release:QmTwo": "title: Two\nparent_release: QmRecord\nlicense: https://creativecommons.org/licenses/by-sa/4.0/\n",
        "Release:QmTwo/Metadata": "state: production\nensemble:\n  A B: [banjo]\n  C D: [fiddle]\n",
        "Release:QmLone": "title: Lone\n",                                        # no licence, no record: none
        "Release:QmLone/Metadata": "state: production\nensemble:\n  A B: [banjo]\n  C D: [fiddle]\n",
        "Release:QmSelf": "title: Self\nparent_release: QmSelf\n",                # a record that is its own parent
        "Release:QmSelf/Metadata": "state: production\nensemble:\n  A B: [banjo]\n  C D: [fiddle]\n",
        "Release:QmVid": "title: A Night\nrelease_type: video\nperformers: [A B, C D]\nlicense: " + BY_ND + "\n",
    }
    got = {r.get("cid") or r.get("video"): r for r in S.fetch_releases("https://wiki.example/", get=_wiki(pages, people={"A B", "C D"}))}
    assert (got["QmOne"]["licence"], got["QmOne"]["licence_source"]) == (BY_ND, WHISKEY)             # its record's
    assert (got["QmTwo"]["licence"], got["QmTwo"]["licence_source"]) == ("https://creativecommons.org/licenses/by-sa/4.0/", "")
    assert "licence" not in got["QmLone"] and "licence" not in got["QmSelf"]
    assert (got["QmVid"]["licence"], got["QmVid"]["licence_source"]) == (BY_ND, "")


def test_a_release_that_states_a_licence_carries_it_onto_its_target():
    import connectome_graph as cg
    rels = [{"cid": "QmOne", "title": "One", "ensemble": {"A B": ["banjo"], "C D": ["fiddle"]}, "licence": BY_ND, "licence_source": WHISKEY},
            {"cid": "QmLone", "title": "Lone", "ensemble": {"A B": ["banjo"], "C D": ["fiddle"]}},
            {"video": "QmVid", "title": "A Night", "performers": ["A B", "C D"], "venue": "", "block": "", "licence": BY_ND, "licence_source": ""}]
    targets = {r["target"]["id"]: r["target"] for r in S.from_releases(rels)}
    assert targets["release:QmOne"]["formats"] == ["licence source: " + WHISKEY, "licence: " + BY_ND]
    assert "formats" not in targets["release:QmLone"]
    assert cg.tier("release:QmOne", targets["release:QmOne"]["formats"]) == 2          # delivered, and free to copy: Permanent
    assert cg.tier("release:QmLone", targets["release:QmLone"].get("formats")) == 1    # ours to take, licence unsaid: Full
    assert cg.licence_of(targets["release:QmOne"]["formats"]) == (BY_ND, WHISKEY)
    assert cg.tier("video:QmVid", targets["video:QmVid"]["formats"]) == 2 and cg.licence_of(targets["video:QmVid"]["formats"]) == (BY_ND, "")
    # what a person typed is read, not trusted: a licence only at Creative Commons, a page only where it is one
    assert cg.tier("release:QmOne", ["licence: CC BY-ND 4.0"]) == 1
    assert cg.licence_of(["licence source: javascript:alert(1)", "licence: " + BY_ND]) == (BY_ND, "")
    assert cg.licence_of(["licence source: " + WHISKEY + '"><b>', "licence: " + BY_ND]) == (BY_ND, "")


# ---------------------------------------------------------------------------------------------------------------
# Work of other kinds than picking: wrote (Justin, #connectome, 10 Dec 2026)
# ---------------------------------------------------------------------------------------------------------------
CASSIDY = {"id": 77, "title": "Ace", "artists": [{"name": "Bob Weir"}], "tracklist": [
    {"position": "A1", "title": "Greatest Story Ever Told", "extraartists": [
        {"name": "Bob Weir", "role": "Guitar, Vocals, Written-By"}, {"name": "Robert Hunter", "role": "Written By"},
        {"name": "Mickey Hart (2)", "role": "Songwriter"}, {"name": "Keith Godchaux", "role": "Piano"}]},
    {"position": "B4", "title": "Cassidy", "extraartists": [
        {"name": "Bob Weir", "role": "Guitar, Vocals"}, {"name": "Jerry Garcia", "role": "Guitar"}]},
    {"position": "B5", "title": "A Medley", "extraartists": [
        {"name": "Ann One", "role": "Written-By [Honey Babe]"}, {"name": "Woody Guthrie", "role": "Written-By [Pastures Of Plenty]"},
        {"name": "Bob Two", "role": "Written-By [Honey Babe]"}, {"name": "Traditional", "role": "Written-By"},
        {"name": "Cat Three", "role": "Written-By"}, {"name": "Dan Four", "role": "Written By [Miscredited]"},
        {"name": "Eve Five", "role": "Written-By [Uncredited]"}]}],
    "extraartists": [{"name": "Bob Weir", "role": "Music By", "tracks": "B4"},
                     {"name": "John Barlow", "role": "Lyrics By", "tracks": "B4"},
                     {"name": "Some Publisher", "role": "Written-By"},                # which track? it doesn't say
                     {"name": "Phil Lesh", "role": "Bass", "tracks": "B4"}]}


def test_who_wrote_a_track_is_read_apart_from_who_played_it():
    rows = S.works_from_discogs(CASSIDY)
    assert {r["work"] for r in rows} == {"wrote"} and {r["target"] for r in rows} == {"discogs:77"}
    by = {}
    for r in rows:
        by.setdefault(r["title"], set()).add(r["person"])
    assert by["Greatest Story Ever Told"] == {"Bob Weir", "Robert Hunter", "Mickey Hart"}   # 'Guitar, Vocals, Written-By'; "(2)" off
    assert by["Cassidy"] == {"Bob Weir", "John Barlow"}                                   # release-level, with its tracks
    # nobody (Traditional), the sleeve's mistake (Miscredited) and a credit that names no track are left out
    assert by["A Medley"] == {"Ann One", "Bob Two", "Woody Guthrie", "Cat Three", "Eve Five"}
    assert not {"Traditional", "Dan Four", "Some Publisher", "Keith Godchaux", "Jerry Garcia", "Phil Lesh"} & {r["person"] for r in rows}
    assert [r["roles"] for r in rows if r["person"] == "Bob Weir" and r["title"] == "Cassidy"] == [["Music By"]]
    # and the players are what they were: writing changes no credit
    played = {(r["person"], tuple(r["roles"])) for r in S.from_discogs(CASSIDY)}
    assert ("John Barlow", ("Lyrics By",)) not in played and not any(p == "John Barlow" for p, _ in played)
    assert ("Bob Weir", ("Guitar", "Vocals")) in played and ("Jerry Garcia", ("Guitar",)) in played


def test_two_who_wrote_one_song_are_joined_and_nobody_who_only_played_it():
    pairs = {(p["a"], p["b"]): p for p in S.work_pairs(S.works_from_discogs(CASSIDY))}
    assert pairs[("Bob Weir", "John Barlow")]["things"] == [["discogs:77", "B4", "Cassidy", ""]]
    assert pairs[("Bob Weir", "John Barlow")]["work"] == "wrote"
    # Garcia played Cassidy and Lesh played bass on it: neither is joined to Barlow, by this or by anything
    assert not [k for k in pairs if "Jerry Garcia" in k or "Phil Lesh" in k or "Keith Godchaux" in k]
    assert {k for k in pairs if "Robert Hunter" in k} == {("Bob Weir", "Robert Hunter"), ("Mickey Hart", "Robert Hunter")}
    # a medley: the two who wrote Honey Babe are joined; Guthrie wrote another song of it, and is joined to nobody;
    # the two whose credits name no part are joined to each other and to neither song's writers
    assert ("Ann One", "Bob Two") in pairs and pairs[("Ann One", "Bob Two")]["things"][0][3] == "Honey Babe"
    assert not [k for k in pairs if "Woody Guthrie" in k]
    assert ("Cat Three", "Eve Five") in pairs and ("Ann One", "Cat Three") not in pairs
    # the same song on a second record is a second thing, and still one pair
    again = dict(CASSIDY, id=78, title="A cover band plays Ace")
    both = S.work_pairs(S.works_from_discogs(CASSIDY) + S.works_from_discogs(again))
    weir = [p for p in both if (p["a"], p["b"]) == ("Bob Weir", "John Barlow")]
    assert len(weir) == 1 and [t[0] for t in weir[0]["things"]] == ["discogs:77", "discogs:78"]


def test_works_have_a_table_of_their_own_and_change_no_other(tmp_path):
    rows = S.from_discogs(CASSIDY)
    S.to_sqlite(rows, str(tmp_path / "without.sqlite")).close()
    S.to_sqlite(rows, str(tmp_path / "with.sqlite"), works=S.works_from_discogs(CASSIDY)).close()
    import sqlite3
    a, b = sqlite3.connect(str(tmp_path / "without.sqlite")), sqlite3.connect(str(tmp_path / "with.sqlite"))
    for table in ("targets", "credits", "credit_tracks", "people", "bands", "stints"):
        q = f"SELECT * FROM {table} ORDER BY 1, 2, 3"
        assert a.execute(q).fetchall() == b.execute(q).fetchall(), table
    assert a.execute("SELECT count(*) FROM works").fetchone() == (0,)
    got = b.execute("SELECT person, work, roles, target, record, position, title, part FROM works WHERE title = 'Cassidy' ORDER BY person").fetchall()
    assert got == [("Bob Weir", "wrote", "Music By", "discogs:77", "Ace", "B4", "Cassidy", ""),
                   ("John Barlow", "wrote", "Lyrics By", "discogs:77", "Ace", "B4", "Cassidy", "")]
    assert b.execute("SELECT count(*) FROM credits WHERE person = 'John Barlow'").fetchone() == (0,)


# ---- two pickers with one name (connectome_same_names.txt) ----

def _named(person, target_id, kind="show", scope="show"):
    return S.credit(person, [], {"kind": kind, "id": target_id, "title": target_id, "date": ""}, scope, [],
                    "https://example.org/" + target_id, "arthel", "test")


def _same(tmp_path, text):
    path = tmp_path / "same.txt"
    path.write_text(text)
    return S.read_same_names(str(path))


def test_one_sources_name_is_a_picker_of_its_own_and_the_rest_stay(tmp_path):
    same = _same(tmp_path, "# a note\n\narthel:show:pearl | Jeff White | Pearl | scene | Justin, 22 Nov 2026\n")
    assert same == {("arthel:show:pearl", "Jeff White"): {"picker": "Jeff White (Pearl)", "mark": "Pearl", "what": "scene",
                                                         "says": "Justin, 22 Nov 2026"}}
    rows = [_named("Jeff White", "arthel:show:pearl"), _named("Justin Holmes", "arthel:show:pearl"),
            _named("Jeff White", "lma:mcb2002"), _named("Ronnie McCoury", "lma:mcb2002")]
    rows, idle = S.told_apart(rows, same)
    assert idle == []
    assert [(r["person"], r.get("as_written")) for r in rows] == [
        ("Jeff White (Pearl)", "Jeff White"), ("Justin Holmes", None), ("Jeff White", None), ("Ronnie McCoury", None)]
    # and so the two are tied to nobody the other played with
    assert {(p["a"], p["b"]) for p in S.pairs(rows)} == {("Jeff White (Pearl)", "Justin Holmes"), ("Jeff White", "Ronnie McCoury")}


def test_a_line_nothing_answers_to_is_said(tmp_path):
    same = _same(tmp_path, "discogs:1 | Jeff White | Pearl | scene | somebody\narthel:show:pearl | Jeff Whyte | Pearl | scene | somebody\n")
    rows, idle = S.told_apart([_named("Jeff White", "arthel:show:pearl")], same)
    assert idle == [("arthel:show:pearl", "Jeff Whyte"), ("discogs:1", "Jeff White")]
    assert rows[0]["person"] == "Jeff White" and "as_written" not in rows[0]


def test_a_line_that_cant_be_read_stops_the_build_with_its_number(tmp_path):
    import pytest
    for text, word in [("arthel:show:pearl | Jeff White | Pearl | scene\n", "five things"),
                       ("arthel:show:pearl | Jeff White |  | scene | somebody\n", "five things"),
                       ("arthel:show:pearl | Jeff White | Pearl | town | somebody\n", "name, scene, other"),
                       ("arthel:show:pearl | Jeff White | (Pearl) | scene | somebody\n", "brackets"),
                       ("a | Jeff White | Pearl | scene | x\na | Jeff White | Texas | scene | y\n", "twice")]:
        with pytest.raises(ValueError) as e:
            _same(tmp_path, "# first line\n" + text)
        assert word in str(e.value) and "same.txt:" in str(e.value)
    with pytest.raises(ValueError) as e:
        _same(tmp_path, "# one\n\na | Jeff White | Pearl | town | x\n")
    assert "same.txt:3:" in str(e.value)


def test_the_repos_own_list_reads_and_says_who_says_so():
    same = S.read_same_names(os.path.join(os.path.dirname(__file__), "connectome_same_names.txt"))
    assert same[("arthel:show:0-23955770", "Jeff White")]["picker"] == "Jeff White (Pearl)"
    for line in same.values():
        assert line["what"] in S.SAME_NAME_MARKS and len(line["says"]) > 10


# ---- one picker, spelt several ways: also_spelled= on the picker's page (Justin, #connectome, 17 Dec 2026) ----

def test_a_pickers_page_gives_its_other_spellings():
    page = "{{MusicianInfo\n|name=Max Flansburg\n|show_instrument=bass\n|also_spelled=Max Flansburgh;  Max Flasburg ; MAX FLANSBURG;\n}}"
    assert S.also_spelled(page, "Max Flansburg") == ["Max Flansburgh", "Max Flasburg"]     # never the page's own name
    assert S.also_spelled("{{MusicianInfo|name=X Y}}", "X Y") == []
    pages = {"Max Flansburg": page, "Kyle Tuttle": "{{MusicianInfo|show_instrument=banjo}}"}
    got = S.fetch_releases("https://wiki.example/", get=_wiki(pages))
    assert [r for r in got if r.get("spelled")] == [{"spelled": "Max Flansburg", "as": ["Max Flansburgh", "Max Flasburg"]}]
    # what an emergent proposed waits for a person, as a band's stint does (re, #connectome, 17 Dec 2026, 06:58Z)
    pages = {"Max Flansburg": "{{MusicianInfo\n|name=Max Flansburg\n<proposed by=\"blu\">|also_spelled=Max Flansburgh</proposed>\n}}",
             "Dominick Leslie": "{{MusicianInfo\n|name=Dominick Leslie\n{{Bot_proposes|also_spelled=Dominic Leslie|by=blu}}\n}}",
             "Cody Kilby": "{{MusicianInfo\n|also_spelled=Kody Kilby\n}} <proposed by=\"blu\">More.</proposed>"}
    got = S.fetch_releases("https://wiki.example/", get=_wiki(pages))
    assert [r for r in got if r.get("spelled")] == [{"spelled": "Cody Kilby", "as": ["Kody Kilby"]}]


def test_each_spelling_a_page_gives_is_that_pages_picker():
    spellings = [{"spelled": "Max Flansburg", "as": ["Max Flansburgh", "Max Flasburg"]},
                 {"spelled": "Béla Fleck", "as": ["Bela Fleck"]},
                 {"spelled": "Dave Johnston", "as": ["Dave Johnson"]}, {"spelled": "Dave Johnson Sr", "as": ["dave johnson"]},
                 {"spelled": "Jeff White", "as": ["Jeff White (Pearl)"]}]
    rows = [_named("Max Flansburgh", "lma:a"), _named("max flasburg", "lma:b"), _named("Max Flansburg", "lma:c"),
            _named("BELA FLECK", "lma:d"), _named("Dave Johnson", "lma:e"), _named("Jeff White (Pearl)", "arthel:show:pearl")]
    rows[-1]["as_written"] = "Jeff White"             # told apart already (told_apart), so no page's spelling moves it
    rows, joined, twice = S.spelled_as(rows, spellings)
    assert [(r["person"], r.get("as_written")) for r in rows] == [
        ("Max Flansburg", "Max Flansburgh"), ("Max Flansburg", "max flasburg"), ("Max Flansburg", None),
        ("Béla Fleck", "BELA FLECK"),                                        # letters, without case or accents
        ("Dave Johnson", None),                                              # two pages give it: neither has it
        ("Jeff White (Pearl)", "Jeff White")]
    assert joined == {"Max Flansburg": {"Max Flansburgh": 1, "max flasburg": 1}, "Béla Fleck": {"BELA FLECK": 1}}
    assert twice == ["dave johnson"]


def test_the_build_joins_the_spellings_and_says_who_each_is(tmp_path, capsys):
    (tmp_path / "raw" / "lma" / "x").mkdir(parents=True)
    # and writers, two of one track: the build's count of who wrote together beside it (it took the spellings' name,
    # and every build with both stopped there: 17 Dec 2026, Jenkins 104025-104029)
    (tmp_path / "raw" / "discogs").mkdir()
    (tmp_path / "raw" / "discogs" / "77.json").write_text(json.dumps(CASSIDY))
    for ident, line in (("t1", "Max Flansburg - bass"), ("t2", "Max Flansburgh - bass"), ("t3", "Max Flasburg - bass")):
        (tmp_path / "raw" / "lma" / "x" / f"{ident}.json").write_text(json.dumps({"metadata": {
            "identifier": ident, "creator": "Sam Grisman Project", "date": "2024-01-01",
            "description": f"Sam Grisman - bass\n{line}\nKyle Tuttle - banjo"}}))
    (tmp_path / "releases.json").write_text(json.dumps([{"spelled": "Max Flansburg", "as": ["Max Flansburgh"]}]))
    db = tmp_path / "c.sqlite"
    assert S.main(["x", "build", "--raw", str(tmp_path / "raw"), "--releases", str(tmp_path / "releases.json"),
                   "--out", str(tmp_path / "c.jsonl"), "--db", str(db)]) == 0
    said = capsys.readouterr().out
    assert "pairs who wrote one track together" in said and "0 pairs who wrote" not in said
    assert "also spelled: 1 spellings joined to 1 pickers\n  Max Flansburg: Max Flansburgh (1)" in said
    import sqlite3
    c = sqlite3.connect(str(db))
    assert sorted(r[0] for r in c.execute("SELECT DISTINCT target FROM credits WHERE person = 'Max Flansburg'")) == ["lma:t1", "lma:t2"]
    assert list(c.execute("SELECT * FROM people")) == [("Max Flansburgh", "Max Flansburg", "also_spelled on Max Flansburg")]
    # the spelling no page gives yet is a candidate, beside the picker it may be; the two on one stage never are
    groups = S.spelling_candidates(c)
    assert groups == [[("Max Flansburg", ["lma:t1", "lma:t2"]), ("Max Flasburg", ["lma:t3"])]]


# ---- nobody is on a stage after the day they died (Justin, #connectome, 20 Dec 2026, 01:19Z) ----

EARL = "{{MusicianInfo\n|name=Earl Scruggs\n|born=1924-01-06\n|died=2012-03-28\n|show_instrument=banjo\n}}"


def test_a_pickers_page_gives_the_day_they_died():
    assert S.died(EARL) == "2012-03-28"
    assert S.died("{{PersonInfo|name=Ralph Rinzler|died=1994}}") == "1994"                  # as far as it is known
    assert S.died("{{MusicianInfo|died=1979-05}}") == "1979-05"
    assert S.died("{{MusicianInfo|died=March 28, 2012}}") == "2012-03-28"                   # written out: read, as a show's date is
    assert S.died("{{MusicianInfo|born=1924-01-06|died=}}") == "" and S.died("{{MusicianInfo|born=1924}}") == ""
    assert S.died("{{MusicianInfo|died=in the spring}}") == "" and S.died("{{MusicianInfo|died=2012-02-31}}") == ""
    assert S.died("{{Show|date=2012-03-28|died=2012}} {{Band member|name=X|died=2012}}") == ""   # only the picker's own box
    pages = {"Earl Scruggs": EARL, "Kyle Tuttle": "{{MusicianInfo|show_instrument=banjo}}",
             "Lester Flatt": "{{MusicianInfo\n|name=Lester Raymond Flatt\n|died=1979-05-11\n}}",
             "Ralph Rinzler": "{{PersonInfo|name=Ralph Rinzler|died=1994}}",
             "Somebody Else": "{{MusicianInfo|died=one day}}"}
    got = S.fetch_releases("https://wiki.example/", get=_wiki(pages, redirects={"Earl Eugene Scruggs": "Earl Scruggs", "Earle Scruggs": "Earl Scruggs"}))
    assert [r for r in got if r.get("died")] == [
        {"died": "Earl Scruggs", "day": "2012-03-28", "names": ["Earl Scruggs", "Earl Eugene Scruggs", "Earle Scruggs"]},
        {"died": "Lester Flatt", "day": "1979-05-11", "names": ["Lester Flatt", "Lester Raymond Flatt"]},   # the box's own name=
        {"died": "Ralph Rinzler", "day": "1994", "names": ["Ralph Rinzler"]}]
    # a day an emergent proposed waits for a person, as a spelling does: until then it seats and unseats nobody
    pages = {"Earl Scruggs": "{{MusicianInfo\n|name=Earl Scruggs\n<proposed by=\"blu\">|died=2012-03-28</proposed>\n}}",
             "Lester Flatt": "{{MusicianInfo\n|name=Lester Flatt\n{{Bot_proposes|died=1979-05-11|by=blu}}\n}}",
             "Bill Monroe": "{{MusicianInfo\n|died=1996-09-09\n}} <proposed by=\"blu\">More.</proposed>"}
    got = S.fetch_releases("https://wiki.example/", get=_wiki(pages))
    assert [r for r in got if r.get("died")] == [{"died": "Bill Monroe", "day": "1996-09-09", "names": ["Bill Monroe"]}]
    assert S.DIED_CATEGORY == "Category:People with a day of death"


def test_the_redirects_to_a_page_may_come_in_two_answers():
    asked = []

    def get(q):
        asked.append(q)
        if q.get("list") == "categorymembers":
            return {"query": {"categorymembers": [{"title": "Earl Scruggs", "ns": 0}]}}
        if "rdcontinue" not in q:
            return {"continue": {"rdcontinue": "2", "continue": "||revisions"},
                    "query": {"pages": [{"title": "Earl Scruggs", "revisions": [{"slots": {"main": {"content": EARL}}}],
                                         "redirects": [{"title": "Earle Scruggs"}]}]}}
        return {"query": {"pages": [{"title": "Earl Scruggs", "redirects": [{"title": "Earl Eugene Scruggs"}]}]}}
    assert S.fetch_died(get) == [{"died": "Earl Scruggs", "day": "2012-03-28",
                                  "names": ["Earl Scruggs", "Earl Eugene Scruggs", "Earle Scruggs"]}]
    assert len(asked) == 3 and asked[2]["rdcontinue"] == "2"


def test_a_show_is_after_a_day_only_as_far_as_both_are_written():
    assert S.show_floor("2012-03-29T00:00:00Z") == "2012-03-29" and S.show_floor("2012-03") == "2012-03" and S.show_floor("2012") == "2012"
    assert S.show_floor("") == "" and S.show_floor(None) == "" and S.show_floor("a night in March") == ""
    # a block height: twelve seconds a block since the Merge is the earliest it can have been (18773279: 8 Dec 2023,
    # as its video's venue says, "Station Inn 12_8_23"); before the Merge, no earlier than the chain
    assert S.show_floor("block 18773279") == "2023-12-08" and S.show_floor("block 15537394") == "2022-09-15"
    assert S.show_floor("block 15537393") == "2015-07-30" and S.show_floor("block 1") == "2015-07-30"
    assert S.after("2012-03-29", "2012-03-28") and not S.after("2012-03-28", "2012-03-28") and not S.after("2012-03-27", "2012-03-28")
    assert S.after("2012-04", "2012-03-28") and not S.after("2012-03", "2012-03-28")       # that month: can't tell
    assert S.after("2013", "2012-03-28") and not S.after("2012", "2012-03-28")             # that year: can't tell
    assert S.after("2012-06-01", "2012-03") and not S.after("2012-06-01", "2012")          # the day itself only a year
    assert not S.after("", "2012-03-28") and not S.after("2013", "")                       # no date is after nothing


def _on(person, target_id, date, kind="show", scope="show"):
    return S.credit(person, [], {"kind": kind, "id": target_id, "title": target_id, "date": date}, scope, [],
                    "https://example.org/" + target_id, "LMA", "test")


def test_nobody_is_on_a_stage_after_the_day_they_died():
    days = [{"died": "Earl Scruggs", "day": "2012-03-28", "names": ["Earl Scruggs", "Earl Eugene Scruggs"]},
            {"died": "Béla Somebody", "day": "2000", "names": ["Béla Somebody"]},
            {"died": "Dave Johnson", "day": "1990-01-01", "names": ["Dave Johnson"]},
            {"died": "Dave Johnson Sr", "day": "2001-01-01", "names": ["Dave Johnson Sr", "Dave Johnson"]}]
    rows = [_on("Earl Scruggs", "lma:billy2025", "2025-12-14", scope="song?"),             # his tune, read as a sit-in
            _on("Earl Scruggs", "lma:sci2002", "2002-07-03"),                              # he was there
            _on("Earl Scruggs", "lma:tribute", "2012-03-29T00:00:00Z"),                    # the night after
            _on("Earl Scruggs", "lma:thatday", "2012-03-28"),
            _on("Earl Scruggs", "lma:thatyear", "2012"),                                   # can't tell: kept
            _on("Earl Scruggs", "lma:undated", ""),
            _on("Earl Scruggs", "lma:cover", "2019-03-24", scope="none"),                  # a cover's own artist: on no stage anyway
            _on("Earl Scruggs", "lma:seen", "2019-03-24", scope="unread"),
            _on("Earl Scruggs", "discogs:1", "2015", kind="record", scope="track"),        # a record can come out after
            _on("EARL EUGENE SCRUGGS", "lma:festival", "2022-09-03", scope="stage"),       # a redirect's name, however cased
            _on("Earl Scruggs", "video:QmV", "block 18773279"),                            # a video of 8 Dec 2023
            _on("Earl Scruggs", "wiki:Old Show", "block 100"),                             # before the Merge: 2015 at the earliest
            _on("Bela Somebody", "lma:x", "2000-12-31"), _on("Bela Somebody", "lma:y", "2001-01-01", scope="song"),
            _on("Dave Johnson", "lma:z", "2020-01-01"),                                    # two pages, two days: nobody's
            _on("Lester Flatt", "lma:billy2025", "2025-12-14")]                            # no page says: as it was
    kept, gone = S.after_death([dict(r) for r in rows], days)
    assert [r["target"]["id"] for r in rows if r not in kept] == ["lma:billy2025", "lma:tribute", "lma:festival", "video:QmV", "wiki:Old Show", "lma:y"]
    assert [r["target"]["id"] for r in kept if r["person"] == "Lester Flatt"] == ["lma:billy2025"]
    assert gone == {"Earl Scruggs": ["2012-03-28", 5, 5], "Béla Somebody": ["2000", 1, 1]}
    assert S.after_death(rows, []) == (rows, {})
    # two credits on one tape are one show
    two = [_on("Earl Scruggs", "lma:t", "2013-01-01", scope="song"), _on("Earl Scruggs", "lma:t", "2013-01-01", scope="show")]
    assert S.after_death(two, days[:1]) == ([], {"Earl Scruggs": ["2012-03-28", 2, 1]})
    import connectome_graph
    assert set(S.SEATED) == connectome_graph.ON_STAGE          # what seats a picker, as the graph has it


def test_the_build_leaves_out_who_had_died_and_says_so(tmp_path, capsys):
    (tmp_path / "raw" / "lma" / "x").mkdir(parents=True)
    for ident, date in (("before", "2002-07-03"), ("after", "2025-12-14")):
        (tmp_path / "raw" / "lma" / "x" / f"{ident}.json").write_text(json.dumps({"metadata": {
            "identifier": ident, "creator": "String Cheese Incident", "date": date,
            "description": "Earl Scruggs - banjo\nJeff Austin - mandolin\nKyle Tuttle - banjo"}}))
    (tmp_path / "releases.json").write_text(json.dumps([{"died": "Earl Scruggs", "day": "2012-03-28", "names": ["Earl Scruggs"]}]))
    db = tmp_path / "c.sqlite"
    args = ["x", "build", "--raw", str(tmp_path / "raw"), "--lma-names", str(tmp_path / "names.txt"), "--out", str(tmp_path / "c.jsonl"), "--db", str(db)]
    (tmp_path / "names.txt").write_text("Earl Scruggs\nJeff Austin\n")
    assert S.main(args + ["--releases", str(tmp_path / "releases.json")]) == 0
    said = capsys.readouterr().out
    assert "died: 1 credits on 1 shows left out, dated after the day 1 pickers' pages say they died\n  Earl Scruggs (2012-03-28): 1 on 1" in said
    import sqlite3
    c = sqlite3.connect(str(db))
    assert sorted(r[0] for r in c.execute("SELECT DISTINCT target FROM credits WHERE person = 'Earl Scruggs'")) == ["lma:before"]
    assert sorted(r[0] for r in c.execute("SELECT DISTINCT target FROM credits WHERE person = 'Jeff Austin'")) == ["lma:after", "lma:before"]
    # with no day on any page, as it was, and nothing said
    (tmp_path / "releases.json").write_text("[]")
    assert S.main(args + ["--releases", str(tmp_path / "releases.json")]) == 0
    assert "died:" not in capsys.readouterr().out
    assert sorted(r[0] for r in sqlite3.connect(str(db)).execute("SELECT DISTINCT target FROM credits WHERE person = 'Earl Scruggs'")) == ["lma:after", "lma:before"]


def test_close_names_on_one_stage_or_on_no_act_in_common_are_no_candidates(tmp_path):
    rows = []
    for ident, act, names in (("a", "Act", ["Rob McCoury", "Ron McCoury"]), ("b", "Act", ["Rob McCoury"]),
                              ("c", "Other", ["Dave Johnson"]), ("d", "Act", ["Dave Johnston"])):
        target = {"kind": "show", "id": f"lma:{ident}", "title": ident, "date": "", "artist": act}
        rows += [S.credit(n, [], target, "show", [], "https://archive.org/details/" + ident, "LMA", "test") for n in names]
    S.to_sqlite(rows, str(tmp_path / "c.sqlite"))
    import sqlite3
    assert S.spelling_candidates(sqlite3.connect(str(tmp_path / "c.sqlite"))) == []


# ---- 78s: the Great 78 Project's sides, each a record (Justin, #connectome, 17 Dec 2026, 07:21Z: "build it") ----

def _side(ident, performer, creator, date="", writer=""):
    desc = f"<p><b>Performer:</b> {performer}" + (f"<br /><b>Writer:</b> {writer}" if writer else "") + "</p><p>Arr.</p>"
    return {"metadata": {"identifier": ident, "collection": ["78rpm", "georgeblood", "audio_music"], "creator": creator,
                         "title": ident.split("_")[1].replace("-", " "), "description": desc, "publisher": "Coast",
                         "publisher-catalog-number": "2010-B", **({"date": date} if date else {})}}


def test_a_78s_side_is_a_record_with_the_people_its_label_names_on_it():
    walt = _side("78_two-timed_walt", "WALT SHRUM and His Colorado Hillbillies; Jeannie Akers and Trio",
                 ["WALT SHRUM and His Colorado Hillbillies", "Jeannie Akers and Trio", "JENNY LOU CARSON"], "1945-09", "JENNY LOU CARSON")
    assert S.is_78(walt) and not S.is_78({"metadata": {"collection": ["etree"]}})
    assert S.label_says(walt, "Writer") == ["JENNY LOU CARSON"]
    rows = S.from_78(walt)
    assert [(r["person"], r["scope"], r["tracks"]) for r in rows] == [
        ("Walt Shrum", "track", [{"position": "", "title": "two timed"}]),      # the leader, cased as a name
        ("Jeannie Akers", "track", [{"position": "", "title": "two timed"}])]   # the writer is no player
    t = rows[0]["target"]
    assert (t["kind"], t["id"], t["date"], t["artist"]) == \
        ("record", "78:78_two-timed_walt", "1945-09", "WALT SHRUM and His Colorado Hillbillies; Jeannie Akers and Trio")
    assert t["formats"] == ["archive.org collection: 78rpm", "78 rpm: Coast 2010-B"]          # 1945: not public domain yet
    # an act is no picker: a side by a band alone credits nobody, unless the band's page is verified, and then the
    # band itself, so the page can say who of it is presumed there (connectome_card.presume)
    hb = _side("78_dying-cowboy_hb", "The Hill Billies", ["The Hill Billies", "Hill Billies"], "1925")
    assert S.from_78(hb) == []
    rows = S.from_78(hb, {"the hill billies"})
    assert [r["person"] for r in rows] == ["The Hill Billies"]
    assert "public domain in the US (published 1925)" in rows[0]["target"]["formats"]


def test_public_domain_in_the_us_by_the_year_a_side_was_published():
    from datetime import date
    on = date(2026, 12, 17)
    assert [S.public_domain_us(y, on) for y in ("1922", "1925-03", "1926", "1946", "1950", "")] == [True, True, False, False, False, None]
    assert S.public_domain_us("1926", date(2027, 1, 1))                       # 1 January 2027: 1926 is out


def test_the_build_reads_a_78_as_a_record_and_a_tape_as_a_night(tmp_path):
    (tmp_path / "lma" / "x").mkdir(parents=True)
    (tmp_path / "lma" / "x" / "side.json").write_text(json.dumps(_side("78_side_x", "Roy Hall", ["Roy Hall"], "1953")))
    (tmp_path / "lma" / "x" / "tape.json").write_text(json.dumps({"metadata": {
        "identifier": "tape", "creator": "Somebody", "date": "2020-01-01", "description": "Roy Hall - guitar\nKyle Tuttle - banjo"}}))
    rows = S.build(str(tmp_path), None, ["Kyle Tuttle"])
    assert sorted((r["person"], r["target"]["kind"], r["target"]["id"]) for r in rows) == [
        ("Kyle Tuttle", "show", "lma:tape"), ("Roy Hall", "record", "78:78_side_x"), ("Roy Hall", "show", "lma:tape")]


def test_a_show_pages_time_is_read_as_its_pages_write_it():
    for said, clock in [("4:20 PM", "16:20"), ("7pm", "19:00"), ("7 p.m.", "19:00"), ("12:00 AM", "00:00"),
                        ("12 pm", "12:00"), ("19:30", "19:30"), (" 8:00 PM ", "20:00"), ("13 pm", ""),
                        ("doors at 7", ""), ("TBA", ""), ("", ""), ("25:00", ""), ("7:75 PM", "")]:
        assert S.clock_said(said) == clock, said


def test_a_tape_says_how_it_was_made_in_its_tapers_words_and_one_word_is_read_off_its_source(tmp_path):
    # Justin, #connectome, 27 Dec 2026, 19:37Z: "let's capture all of the provenance data we can."
    made = {"SBD": "soundboard", "sbd > CA-9100 > Sony D-50 @ 24/48": "soundboard", "Soundboard feed > Tascam DR-40": "soundboard",
            "Soundboard;Dick Latvala;Charlie Miller": "soundboard", "CD - unknown SBD source": "soundboard",
            "SBD (Zoom R16) + Room (Q3HD) > .wav": "matrix", "sbd+aud matrix mix": "matrix",
            "(1) Studio Projects LSD2 > Edirol R-44 (2) SBD > Edirol R-44": "matrix",          # the board beside another source
            "AKG CK1x (ORTF) > Zoom F8 + SBD > Zoom F8": "matrix",
            "FM Broadcast > master cassette": "broadcast", "pre-FM": "broadcast",
            "Schoeps MK4 > active cables > Nbox+ > iHP-120": "mics", "AUD": "mics", "sE7 (PAS) > Zoom F3": "mics",
            # what its words don't say stays unsaid: a recorder alone, a make this doesn't know, a keyboard, nothing
            "Tascam DR-05": "", "ADK A51 TLs > UA5 > Sony D8": "", "keyboard feed": "", "Multi-Track": "", "78": "", "": "", None: ""}
    for source, want in made.items():
        assert S.tape_made(source) == want, source
    tape = {"metadata": {"identifier": "eng2026-07-16", "creator": "East Nash Grass", "date": "2026-07-16", "collection": ["etree"],
                         "source": "SBD > HD-P2", "lineage": ["HD-P2 > USB", " Audacity  > flac "], "taper": "Jon Koch",
                         "transferer": "unknown", "description": "Harry Clark - mandolin"}}
    rows = S.from_lma(tape, ["Harry Clark"])
    assert rows[0]["target"]["tape"] == {"source": "SBD > HD-P2", "lineage": "HD-P2 > USB; Audacity > flac", "taper": "Jon Koch",
                                         "made": "soundboard"}                                  # a placeholder is nobody
    db = S.to_sqlite(rows, str(tmp_path / "t.sqlite"))
    assert json.loads(db.execute("SELECT tape FROM targets WHERE id = 'lma:eng2026-07-16'").fetchone()[0])["made"] == "soundboard"
    tape["metadata"].update(source="Tascam DR-05", lineage=None, taper="", transferer=None)     # gear it can't read: the words, no word of its own
    assert S.from_lma(tape, ["Harry Clark"])[0]["target"]["tape"] == {"source": "Tascam DR-05"}
    del tape["metadata"]["source"]                                                              # and a tape that says nothing has nothing
    rows = S.from_lma(tape, ["Harry Clark"])
    assert "tape" not in rows[0]["target"]
    assert S.to_sqlite(rows, str(tmp_path / "u.sqlite")).execute("SELECT tape FROM targets").fetchone()[0] == ""
