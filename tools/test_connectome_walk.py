"""Tests for connectome_walk.py: who is due, what a page says, the lookups, the caps, the budget, the cache's files,
and the question a walk asks when a site has several artists of one name (the Which picker box).

No network: every lookup is handed in. python3 -m pytest -q test_connectome_walk.py
"""
import json
import os

import connectome_store as store
import connectome_walk as walk


def test_a_page_is_due_when_put_in_the_category_after_its_last_walk_oldest_first():
    walked = {"A B": {"requested": "2026-11-18T06:00:00Z"}, "C D": {"requested": "2026-11-18T06:00:00Z"}}
    asked = [("A B", "2026-11-18T06:00:00Z"),              # walked for this very request: not again
             ("C D", "2026-11-18T07:00:00Z"),              # taken off and put back since: again
             ("E F", "2026-11-18T05:00:00Z")]              # never walked
    assert walk.due(asked, walked) == [("E F", "2026-11-18T05:00:00Z"), ("C D", "2026-11-18T07:00:00Z")]


def test_requests_read_every_page_of_the_category_in_the_main_namespace():
    calls = []

    def wiki_get(params):
        calls.append(params)
        if "cmcontinue" not in params:
            return {"query": {"categorymembers": [{"title": "A B", "timestamp": "t1"}]}, "continue": {"cmcontinue": "x"}}
        return {"query": {"categorymembers": [{"title": "C D", "timestamp": "t2"}]}}
    assert walk.requests(wiki_get) == [("A B", "t1"), ("C D", "t2")]
    assert calls[0]["cmtitle"] == "Category:Walk_Requested" and calls[0]["cmnamespace"] == "0"


def test_a_page_says_its_names_and_what_it_and_its_talk_page_link():
    def wiki_get(params):
        assert params["titles"] == "Bronwyn|Talk:Bronwyn"
        return {"query": {"pages": [
            {"title": "Bronwyn", "redirects": [{"title": "Bronwyn Keith-Hynes"}, {"title": "BKH"}],
             "extlinks": [{"url": "https://www.discogs.com/artist/123-Bronwyn-Keith-Hynes"}],
             "revisions": [{"slots": {"main": {"content": "{{MusicianInfo\n|name = Bronwyn Keith Hynes\n|image=x.jpg}}"}}}]},
            {"title": "Talk:Bronwyn", "extlinks": [
                {"url": "https://www.discogs.com/release/38267088-Rattlin-Bones"},
                {"url": "https://musicbrainz.org/release/0b4f1d3e-1111-2222-3333-444455556666"},
                {"url": "https://archive.org/details/bkh2026-03-01.sbd"},
                {"url": "https://www.discogs.com/release/38267088"}]}]}}
    names, links, boxed, cats, band = walk.page_facts(wiki_get, "Bronwyn")
    assert band is False
    assert boxed is False and cats == set()
    # one word is too loose to look anybody up by; the redirect and MusicianInfo's name are full names
    assert names == ["Bronwyn Keith-Hynes", "Bronwyn Keith Hynes"]
    assert links == {"discogs-artist": ["123"], "discogs": ["38267088"], "mb": ["0b4f1d3e-1111-2222-3333-444455556666"],
                     "lma": ["bkh2026-03-01.sbd"]}


def test_discogs_releases_are_main_or_appearances_a_master_as_its_main_release_one_per_title_newest_first():
    def get(path):
        assert path.startswith("artists/7/releases")
        return {"releases": [
            {"type": "release", "role": "Main", "id": 1, "title": "Old One", "year": 2001},
            {"type": "master", "role": "Appearance", "id": 900, "main_release": 2, "title": "Mastered", "year": 2010},
            {"type": "release", "role": "Producer", "id": 3, "title": "Produced", "year": 2020},
            {"type": "release", "role": "TrackAppearance", "id": 4, "title": "Newest", "year": 2024},
            {"type": "release", "role": "Appearance", "id": 5, "title": "Newest", "year": 2024},
            {"type": "release", "role": "UnofficialRelease", "id": 6, "title": "Bootleg", "year": 2022}]}
    assert walk.discogs_releases("7", get) == ["discogs 4", "discogs 2", "discogs 1"]


def test_musicbrainz_releases_newest_first_the_undated_last():
    found = {"a": ("2001-01-01", "aaa", "A"), "b": ("9999", "bbb", "B"), "c": ("2019", "ccc", "C")}
    assert walk.mb_releases("m", lambda mbid: found) == ["mb ccc", "mb aaa", "mb bbb"]


def test_one_artist_of_a_name_is_walked_two_are_not_and_a_link_settles_it():
    notes = []
    named = {"Frank Evans": [("1", "Frank Evans"), ("2", "Frank Evans")], "Luke Munday": [("9", "Luke Munday")],
             "No Body": []}
    pick = lambda names, linked=(): walk.lookup_artists("Discogs", names, list(linked), lambda n: named[n], notes)
    assert pick(["Luke Munday"]) == ["9"]
    assert pick(["Frank Evans"]) == []
    assert notes[-1] == "Discogs: 2 artists named Frank Evans; a link to one on the page or its talk page says which"
    assert pick(["Frank Evans"], ["2"]) == ["2"]
    assert pick(["No Body"]) == [] and notes[-1] == "Discogs: no artist named No Body"

    def down(name):
        raise OSError("timed out")
    assert walk.lookup_artists("MusicBrainz", ["Luke Munday"], [], down, notes) == []
    assert notes[-1] == "MusicBrainz: Luke Munday: timed out"


def fake_look(n_discogs=30, n_mb=15, n_lma=25, queries=None):
    def ia(query, rows):
        if queries is not None:
            queries.append(query)
        return [f"tape{i}" for i in range(n_lma)]
    return {"discogs_named": lambda name: [("7", name)],
            "discogs_releases": lambda a: [f"discogs {i}" for i in range(n_discogs)],
            "mb_named": lambda name: [("m1", name)],
            "mb_releases": lambda a: [f"mb {i:08x}-0000-0000-0000-000000000000" for i in range(n_mb)],
            "ia_search": ia}


def test_a_walk_adds_at_most_cap_of_each_kind_past_what_the_store_has_links_first():
    queries = []
    known = {"discogs 0", "discogs 1", "lma tape0"}
    links = {"discogs": ["555"], "lma": ["linked-tape"]}
    sources, notes = walk.walk_one("Kyle Tuttle", ["Kyle Tuttle"], links, known, fake_look(queries=queries))
    assert sources[:2] == ["discogs 555", "lma linked-tape"]
    assert sum(s.startswith("discogs ") for s in sources) == 1 + walk.CAP["discogs"]
    assert sum(s.startswith("mb ") for s in sources) == walk.CAP["mb"]
    assert sum(s.startswith("lma ") for s in sources) == 1 + walk.CAP["lma"]
    assert not set(sources) & known                                  # what the store has is never added, nor counted
    assert "discogs 2" in sources and "lma tape1" in sources
    assert queries == ['(("Kyle Tuttle" AND (mediatype:etree OR (mediatype:audio AND collection:taperssection)))'
                       ' OR (creator:"Kyle Tuttle" AND mediatype:audio)) AND NOT collection:78rpm']
    assert "Discogs: 20 added of 30 found" in notes and "archive.org: 20 added of 25 found" in notes
    assert not any(n.startswith("archive.org 78s") for n in notes)          # none found, nothing said of them


def test_a_tape_the_page_links_is_counted_beside_what_the_search_added():
    # The Wandering Hours, 1 Jan 2027: two tapes, one linked from the page. Both went in; the note said "1 added of 2 found".
    look = dict(fake_look(0, 0, 0), ia_search=lambda query, rows: ["twh2025-11-14", "2022-03-24-the-wandering-hours"])
    sources, notes = walk.walk_one("A B", ["A B"], {"lma": ["twh2025-11-14"]}, set(), look)
    assert len(sources) == 2 and notes == ["archive.org: 1 added of 2 found, and 1 more from the page's own links"]
    # one the store has already was added by nobody today, linked or not
    sources, notes = walk.walk_one("A B", ["A B"], {"lma": ["twh2025-11-14"]}, {"lma twh2025-11-14"}, look)
    assert len(sources) == 1 and notes == ["archive.org: 1 added of 2 found"]


def test_links_on_a_page_are_capped_too():
    links = {"lma": [f"t{i}" for i in range(80)]}
    sources, _ = walk.walk_one("A B", [], links, set(), fake_look(0, 0, 0))
    assert len(sources) == walk.LINKS_CAP


def test_a_shows_page_is_walked_by_its_links_and_by_no_name():
    # Justin, #connectome, 18 Dec 2026: "Where can I put a show that I'd like walked as a one-off?" On the night's page.
    def wiki_get(params, post=False):
        assert params["titles"] == "Show: Some Night-1|Talk:Show: Some Night-1"
        return {"query": {"pages": [
            {"title": "Show: Some Night-1", "redirects": [{"title": "Billy Strings at Sugar Land"}],
             "extlinks": [{"url": "https://etherscan.io/block/26596517"},
                          {"url": "https://archive.org/details/billystrings2026-12-09"}],
             "revisions": [{"slots": {"main": {"content": "{{Show\n|artists=Billy Strings\n|venue=A Room\n}}"}}}]},
            {"title": "Talk:Show: Some Night-1", "extlinks": [{"url": "https://www.discogs.com/release/77"}]}]}}
    names, links, boxed, cats, band = walk.page_facts(wiki_get, "Show: Some Night-1")
    # its title and the redirect to it are words enough for a picker's page; a night is nobody's name
    assert names == [] and band is False
    assert links == {"lma": ["billystrings2026-12-09"], "discogs": ["77"]}
    asked = []
    look = {k: (lambda *a, k=k: asked.append(k) or []) for k in fake_look()}
    sources, notes = walk.walk_one("Show: Some Night-1", names, links, set(), look)
    assert sources == ["discogs 77", "lma billystrings2026-12-09"] and asked == []      # nobody was looked up anywhere
    assert notes == ["No name to look anybody up by: the page's links only, 2 added of 2 linked"]
    # a tape the store has already is not a silence
    sources, notes = walk.walk_one("Show: Some Night-1", names, links, {"lma billystrings2026-12-09"}, look)
    assert sources == ["discogs 77"]
    assert notes == ["No name to look anybody up by: the page's links only, 1 added of 2 linked; the store has the rest already"]
    many = {"lma": [f"t{i}" for i in range(walk.LINKS_CAP + 5)]}
    assert walk.walk_one("Show: Some Night-1", [], many, set(), look)[1] == [
        f"No name to look anybody up by: the page's links only, {walk.LINKS_CAP} added of {walk.LINKS_CAP + 5} linked; "
        f"a walk takes {walk.LINKS_CAP} at most"]
    # and a picker's page is looked up as it was, its links said nothing of
    assert walk.walk_one("A B", ["A B"], {"lma": ["x"]}, set(), fake_look(0, 0, 0))[1] == ["archive.org: 0 added of 0 found"]


def test_a_show_walked_leaves_the_queue_with_its_note_and_gives_the_tape_reader_no_name(tmp_path):
    cache, title = str(tmp_path), "Show:BillyStrings-26596517"
    wrote, moved = [], []
    facts = lambda t: ([], {"lma": ["billystrings2026-12-09"]}, False, {"Category:Walk_Requested"}, False)
    done, waiting, report = walk.run(cache, [(title, "2026-12-18T21:10:27Z")], facts, [], look=fake_look(),
                                     stamp=lambda: "2026-12-18T21:15:00Z", swap=lambda t, why: moved.append(t) or 5,
                                     talk=lambda t, h, x, why: wrote.append((t, h, x)) or 6)
    walked = json.load(open(os.path.join(cache, "walked.json")))[title]
    assert (done, waiting) == (1, 0) and walked["names"] == [] and walked["sources"] == ["lma billystrings2026-12-09"]
    assert "lma billystrings2026-12-09" in open(os.path.join(cache, "walked_sources.txt")).read()
    assert open(os.path.join(cache, "walked_names.txt")).read() == ""
    assert moved == [title] and [w[:2] for w in wrote] == [(title, "Walk of 2026-12-18")]
    assert "* No name to look anybody up by: the page&#39;s links only, 1 added of 1 linked" in wrote[0][2]
    assert "[https://archive.org/details/billystrings2026-12-09 lma billystrings2026-12-09]" in wrote[0][2]


def test_a_run_walks_the_due_oldest_first_and_starts_none_past_its_budget(tmp_path):
    cache = str(tmp_path)
    sources_file = tmp_path / "connectome_sources.txt"
    sources_file.write_text("# the repo's\ndiscogs 0\n")
    ticks = iter([0, 0, 5, 40, 41])                                  # start; before each walk
    asked = [("C D", "2026-11-18T07:00:00Z"), ("A B", "2026-11-18T06:00:00Z"), ("E F", "2026-11-18T08:00:00Z")]
    facts = lambda t: ([t], {})
    done, waiting, report = walk.run(cache, asked, facts, [str(sources_file)], budget=30, look=fake_look(2, 0, 1),
                                     clock=lambda: next(ticks), stamp=lambda: "2026-11-18T09:00:00Z")
    assert (done, waiting) == (2, 1)
    walked = json.load(open(os.path.join(cache, "walked.json")))
    assert sorted(walked) == ["A B", "C D"]                          # the two oldest; E F waits
    assert walked["A B"]["sources"] == ["discogs 1", "lma tape0"]   # discogs 0 is the repo's
    assert walked["C D"]["sources"] == []                            # A B's finds aren't added twice
    text = open(os.path.join(cache, "walked_sources.txt")).read().splitlines()
    assert "# A B: put in the category 2026-11-18T06:00:00Z, walked 2026-11-18T09:00:00Z" in text
    assert text.index("discogs 1") > text.index("# A B: put in the category 2026-11-18T06:00:00Z, walked 2026-11-18T09:00:00Z")
    assert open(os.path.join(cache, "walked_names.txt")).read() == "A B\nC D\n"
    # the store reads what the walker writes
    assert store.read_sources(os.path.join(cache, "walked_sources.txt")) == {"discogs": ["1"], "mb": [], "lma": ["tape0"], "folkways": [], "bandcamp": []}
    # the next run: only E F is due
    done, waiting, _ = walk.run(cache, asked, facts, [str(sources_file)], look=fake_look(0, 0, 0),
                                stamp=lambda: "2026-11-18T10:00:00Z")
    assert (done, waiting) == (1, 0)


def test_a_page_the_wiki_does_not_answer_for_waits_and_a_walk_by_hand_says_so(tmp_path):
    cache = str(tmp_path)

    def facts(title):
        raise OSError("502")
    done, waiting, report = walk.run(cache, [("A B", "t")], facts, [], look=fake_look(0, 0, 0))
    assert done == 0 and "not walked" in report[0] and not json.load(open(os.path.join(cache, "walked.json")))
    walk.run(cache, [("A B", "2026-11-18T09:00:00Z")], lambda t: ([t], {}), [], look=fake_look(0, 0, 0), by="hand")
    assert "# A B: asked for by hand, walked" in open(os.path.join(cache, "walked_sources.txt")).read()
    # a request put in the category later than the walk by hand walks again; an older one doesn't
    walked = json.load(open(os.path.join(cache, "walked.json")))
    assert walk.due([("A B", "2026-11-18T08:00:00Z")], walked) == []
    assert walk.due([("A B", "2026-11-18T10:00:00Z")], walked) == [("A B", "2026-11-18T10:00:00Z")]


def test_the_store_fetches_from_both_sources_files_and_reads_both_names_files(tmp_path, capsys):
    raw = tmp_path / "raw"
    (raw / "lma" / "items").mkdir(parents=True)
    item = {"metadata": {"identifier": "x2025", "creator": "Band", "date": "2025-01-01", "title": "Band Live",
                         "description": "Lineup: Kyle Tuttle - banjo, Maddie Dalton - bass",
                         "collection": ["taperssection"]}, "files": []}
    (raw / "lma" / "items" / "x2025.json").write_text(json.dumps(item))
    one, two = tmp_path / "names.txt", tmp_path / "walked_names.txt"
    one.write_text("Kyle Tuttle\n")
    two.write_text("Maddie Dalton\nKyle Tuttle\n")
    out = tmp_path / "credits.jsonl"
    store.main(["x", "build", "--raw", str(raw), "--lma-names", str(one), str(two), "--out", str(out)])
    people = sorted({json.loads(l)["person"] for l in open(out)})
    assert people == ["Kyle Tuttle", "Maddie Dalton"]
    a, b = tmp_path / "a.txt", tmp_path / "b.txt"
    a.write_text("discogs 1\nlma x2025\n")
    b.write_text("# walked\ndiscogs 1\ndiscogs 2\n")
    seen = {}
    orig = store.fetch
    store.fetch = lambda raw, discogs=(), mb=(), lma=(), budget=None, folkways=(), again=(), bandcamp=(): (seen.update(d=list(discogs), l=list(lma)), (0, [], 0))[1]
    try:
        store.main(["x", "fetch", "--raw", str(raw), "--sources", str(a), str(b)])
    finally:
        store.fetch = orig
    assert seen == {"d": ["1", "2"], "l": ["x2025"]}


# ---------------------------------------------------------------------------
# Which picker: several artists of one name on a site
# ---------------------------------------------------------------------------

SIX = [(str(n), "Jack Schneider") for n in (3847115, 3926070, 5499013, 7190407, 14173018, 17542158)]
ABOUT = {"3847115": {"releases": 24, "years": [1975, 2025], "titles": ["Streets Of September", "Something Crossed My Mind"]},
         "3926070": {"releases": 3, "years": [2014, 2016], "titles": ["Plaza"]}}
MB_TWO = [("7b031960-b66f-4af0-b3f8-d9d957105631", "Jack Schneider"), ("8b031960-b66f-4af0-b3f8-d9d957105631", "Jack Schneider")]


def ask_look(discogs=SIX, mb=(), about=ABOUT):
    def discogs_about(artist_id):
        if artist_id not in about:
            raise RuntimeError("HTTP Error 404")
        return dict(about[artist_id])
    return {"discogs_named": lambda name: list(discogs), "discogs_releases": lambda a: [f"discogs {a}00"],
            "mb_named": lambda name: list(mb), "mb_releases": lambda a: ["mb " + a],
            "ia_search": lambda q, rows: [], "discogs_about": discogs_about, "mb_about": lambda a: {"releases": 1, "says": "fiddler, US"}}


def test_several_artists_of_one_name_are_asked_about_each_with_what_the_site_says():
    asks = []
    sources, notes = walk.walk_one("Jack Schneider", ["Jack Schneider"], {}, set(), ask_look(), asks)
    assert sources == [] and "Discogs: 6 artists named Jack Schneider" in notes[0]
    assert [(a["site"], a["name"], a["found"], len(a["candidates"])) for a in asks] == [("Discogs", "Jack Schneider", 6, 6)]
    first, third = asks[0]["candidates"][0], asks[0]["candidates"][2]
    assert first == {"url": "https://www.discogs.com/artist/3847115", "name": "Jack Schneider", "releases": 24,
                     "years": [1975, 2025], "titles": ["Streets Of September", "Something Crossed My Mind"]}
    assert third["url"].endswith("/5499013") and "releases" not in third and "404" in third["note"]   # the site said nothing of this one: still asked


def test_a_linked_artist_or_a_single_one_asks_nothing():
    asks = []
    walk.walk_one("Jack Schneider", ["Jack Schneider"], {"discogs-artist": ["3847115"]}, set(), ask_look(), asks)
    assert asks == []
    walk.walk_one("Jack Schneider", ["Jack Schneider"], {}, set(), ask_look(discogs=SIX[:1]), asks)
    assert asks == []


def test_no_more_than_the_cap_are_looked_at_and_the_box_says_how_many_were_left():
    many = [(str(n), "Sam Jones") for n in range(100, 100 + walk.CANDIDATES_CAP + 3)]
    looked = []

    def about(artist_id):
        looked.append(artist_id)
        return {"releases": 1}
    ask = walk.candidates("Discogs", "Sam Jones", many, about)
    assert len(looked) == walk.CANDIDATES_CAP == len(ask["candidates"]) and ask["found"] == walk.CANDIDATES_CAP + 3
    assert "* and 3 more named Sam Jones that this walk did not look at" in walk.which_boxes([ask])


def test_an_id_that_is_not_one_makes_no_link():
    ask = walk.candidates("Discogs", "Sam Jones", [("12", "Sam Jones"), ("12]] [[evil", "Sam Jones"), ("../x", "Sam Jones")], None)
    assert [c["url"] for c in ask["candidates"]] == ["https://www.discogs.com/artist/12"]
    ask = walk.candidates("MusicBrainz", "Sam Jones", [MB_TWO[0], ("nope", "Sam Jones")], None)
    assert [c["url"] for c in ask["candidates"]] == ["https://musicbrainz.org/artist/7b031960-b66f-4af0-b3f8-d9d957105631"]


def test_the_box_is_one_a_site_marked_proposed_and_says_only_what_the_site_gave():
    asks = []
    walk.walk_one("Jack Schneider", ["Jack Schneider"], {}, set(), ask_look(mb=MB_TWO), asks)
    box = walk.which_boxes(asks)
    assert box.count("{{Which picker\n|status=proposed\n|site=") == 2 and box.index("site=Discogs") < box.index("site=MusicBrainz")
    assert '* [https://www.discogs.com/artist/3847115 Jack Schneider]: 24 releases, 1975 to 2025: "Streets Of September", "Something Crossed My Mind"\n' in box
    assert '* [https://www.discogs.com/artist/3926070 Jack Schneider]: 3 releases, 2014 to 2016: "Plaza"\n' in box
    assert "* [https://www.discogs.com/artist/5499013 Jack Schneider]\n" in box                      # nothing known: nothing said
    assert "* [https://musicbrainz.org/artist/7b031960-b66f-4af0-b3f8-d9d957105631 Jack Schneider] (fiddler, US): 1 release\n" in box
    assert box.endswith("}}\n")
    assert walk.candidate_line({"url": "u", "name": "N", "releases": 2, "years": [1956, 1956]}) == "* [u N]: 2 releases, 1956"
    assert walk.candidate_line({"url": "u", "name": "N", "releases": 0, "years": [], "titles": []}) == "* [u N]: 0 releases"


def test_a_sites_words_cannot_be_wikitext():
    hostile = "A|B {{Delete}} [[Category:X]] <script>x</script> " + "'" * 3 + " ~~~~ status=verified __NOTOC__ http://evil.example }}"
    ask = {"site": "Discogs", "name": hostile, "found": 1, "candidates": [
        {"url": "https://www.discogs.com/artist/1", "name": hostile, "releases": 1, "says": hostile, "titles": [hostile]}]}
    box = walk.which_boxes([ask])
    body = box[len("{{Which picker\n|status=proposed\n|site=Discogs\n|1=\n"):-len("}}\n")]
    for bad in ("{{", "}}", "[[", "]]", "<", "|", "'" * 2, "~~~", "=", "__", "://evil"):
        assert bad not in body.replace("* [https://www.discogs.com/artist/1 ", ""), bad
    assert box.count("{{") == 1 and box.count("}}") == 1          # the wiki's gate reads the call by its braces
    assert "\n" not in walk.plain("two\nlines\r\n* three")        # nor can they start a line of their own


def test_a_box_on_the_page_is_taken_out_before_its_links_are_read():
    text = ("{{Which picker\n|status=proposed\n|site=Discogs\n|1=\n* [https://www.discogs.com/artist/3847115 Jack Schneider]: {{nested|x}}\n"
            "* [https://www.discogs.com/artist/3926070 Jack Schneider (2)]\n}}\n{{MusicianInfo|name=Jack Schneider}}\nHe is [https://www.discogs.com/artist/3847115 this one].")
    rest, boxed = walk.without_boxes(text)
    assert boxed and "3926070" not in rest and "MusicianInfo" in rest and "this one" in rest
    assert walk.without_boxes("{{MusicianInfo|name=A B}}") == ("{{MusicianInfo|name=A B}}", False)
    assert walk.without_boxes("x {{which_picker|1=a") == ("x ", True)                              # never closed: all of it goes

    posted = []

    def wiki_get(params, post=False):
        if params["action"] == "parse":
            posted.append((params, post))
            return {"parse": {"externallinks": ["https://www.discogs.com/artist/3847115"]}}
        return {"query": {"pages": [
            {"title": "Jack Schneider", "revisions": [{"slots": {"main": {"content": text}}}],
             "categories": [{"title": "Category:Walk Requested"}],
             "extlinks": [{"url": "https://www.discogs.com/artist/3847115"}, {"url": "https://www.discogs.com/artist/3926070"}]},
            {"title": "Talk:Jack Schneider", "extlinks": [{"url": "https://archive.org/details/js2020-01-01"}]}]}}
    names, links, boxed, cats = walk.page_facts(wiki_get, "Jack Schneider")[:4]
    assert cats == {"Category:Walk_Requested"}
    assert boxed and links == {"discogs-artist": ["3847115"], "lma": ["js2020-01-01"]}                # the one said outside the box, and the talk page's
    assert posted[0][1] is True and "Which picker" not in posted[0][0]["text"] and posted[0][0]["title"] == "Jack Schneider"


def run_ask(cache, facts, prepend, asked=(("Jack Schneider", "2026-11-20T03:11:18Z"),), look=None):
    return walk.run(str(cache), list(asked), facts, [], look=look or ask_look(), stamp=lambda: "2026-11-20T04:00:00Z", prepend=prepend)


def test_a_walk_puts_its_question_at_the_top_of_the_page_once(tmp_path):
    saved = []

    def prepend(title, text, summary):
        saved.append((title, text, summary))
        return 18200
    done, waiting, report = run_ask(tmp_path, lambda t: (["Jack Schneider"], {}, False), prepend)
    w = json.load(open(tmp_path / "walked.json"))["Jack Schneider"]
    assert done == 1 and len(saved) == 1 and saved[0][0] == "Jack Schneider"
    assert saved[0][1].startswith("{{Which picker\n|status=proposed\n|site=Discogs\n") and "Artificial Dumb" in saved[0][2]
    assert w["box"] == {"state": "written", "at": "2026-11-20T04:00:00Z", "rev": 18200} and len(w["asks"][0]["candidates"]) == 6
    assert "Which picker box: written (revision 18200)" in report[0]
    # the next run: not due, nothing wanted, nothing written
    run_ask(tmp_path, lambda t: (["Jack Schneider"], {}, True), prepend)
    assert len(saved) == 1


def test_a_page_that_has_a_box_gets_no_second_one(tmp_path):
    saved = []
    run_ask(tmp_path, lambda t: (["Jack Schneider"], {}, True), lambda *a: saved.append(a))
    w = json.load(open(tmp_path / "walked.json"))["Jack Schneider"]
    assert saved == [] and w["box"]["state"] == "the page has one" and w["asks"]                      # the candidates are still listed


def test_with_no_login_the_question_waits_and_a_later_run_writes_it(tmp_path):
    run_ask(tmp_path, lambda t: (["Jack Schneider"], {}, False), None)
    w = json.load(open(tmp_path / "walked.json"))["Jack Schneider"]
    assert w["box"]["state"] == "wanted" and "no login" in w["box"]["note"]
    saved = []
    done, waiting, report = run_ask(tmp_path, lambda t: (["Jack Schneider"], {}, False), lambda *a: saved.append(a) or 7)
    w = json.load(open(tmp_path / "walked.json"))["Jack Schneider"]
    assert done == 0 and len(saved) == 1 and w["box"]["state"] == "written" and w["box"]["rev"] == 7
    assert "the question from its walk of 2026-11-20T04:00:00Z; Which picker box: written" in report[0]


def test_a_question_that_waited_is_dropped_when_the_page_has_answered_or_been_asked(tmp_path):
    for n, (facts, state) in enumerate(((lambda t: (["Jack Schneider"], {"discogs-artist": ["3847115"]}, False), "answered: the page links one"),
                                        (lambda t: (["Jack Schneider"], {}, True), "the page has one"))):
        cache = tmp_path / str(n)
        cache.mkdir()
        run_ask(cache, lambda t: (["Jack Schneider"], {}, False), None)
        saved = []
        run_ask(cache, facts, lambda *a: saved.append(a))
        assert saved == [] and json.load(open(cache / "walked.json"))["Jack Schneider"]["box"]["state"] == state


def test_one_site_answered_leaves_the_other_sites_question(tmp_path):
    saved = []
    run_ask(tmp_path, lambda t: (["Jack Schneider"], {}, False), None, look=ask_look(mb=MB_TWO))
    run_ask(tmp_path, lambda t: (["Jack Schneider"], {"discogs-artist": ["3847115"]}, False), lambda *a: saved.append(a) or 9)
    assert len(saved) == 1 and "site=MusicBrainz" in saved[0][1] and "site=Discogs" not in saved[0][1] and "MusicBrainz" in saved[0][2]


def test_a_save_the_wiki_refuses_is_tried_again_next_run_and_the_walk_still_counts(tmp_path):
    def refuses(title, text, summary):
        raise RuntimeError("the wiki said pickipediaverification-bot-needs-proposed")
    done, waiting, report = run_ask(tmp_path, lambda t: (["Jack Schneider"], {}, False), refuses)
    w = json.load(open(tmp_path / "walked.json"))["Jack Schneider"]
    assert done == 1 and w["box"] == {"state": "wanted", "note": "the wiki said pickipediaverification-bot-needs-proposed",
                                      "tried": "2026-11-20T04:00:00Z"}
    assert os.path.exists(tmp_path / "walked_sources.txt")
    tries = []
    later = lambda when: walk.run(str(tmp_path), [("Jack Schneider", "2026-11-20T03:11:18Z")], lambda t: (["Jack Schneider"], {}, False), [],
                                  look=ask_look(), stamp=lambda: when, prepend=lambda *a: tries.append(a) or 3)
    later("2026-11-20T04:05:00Z")                                # the next build, five minutes on: not yet
    later("2026-11-20T04:59:59Z")
    assert tries == []
    later("2026-11-20T05:00:00Z")                                # an hour on: again
    assert len(tries) == 1 and json.load(open(tmp_path / "walked.json"))["Jack Schneider"]["box"]["rev"] == 3


def test_old_walks_and_walks_that_asked_nothing_have_no_box(tmp_path):
    saved = []
    run_ask(tmp_path, lambda t: ([t], {}), lambda *a: saved.append(a), look=ask_look(discogs=SIX[:1]))   # facts in the old shape, two things
    w = json.load(open(tmp_path / "walked.json"))["Jack Schneider"]
    assert saved == [] and "box" not in w and "asks" not in w and w["sources"] == ["discogs 384711500"]


class FakeWiki:
    """The wiki's API as the editor meets it: tokens, a bot password's login, an edit."""
    def __init__(self, login="Success", edit=None):
        self.calls, self.login, self.edit = [], login, edit or {"edit": {"result": "Success", "newrevid": 18201}}
        self.text = "{{MusicianInfo|name=Jack Schneider}}\n[[Category:Walk Requested]]\n"
        self.saved = ["2026-11-20T05:00:00Z"]                    # when the page's newest revision was saved, at each read; the wiki's clock says 05:20:00

    def open(self, req, timeout=None):
        from urllib.parse import parse_qs, urlsplit
        q = {k: v[0] for k, v in parse_qs(req.data.decode() if req.data else urlsplit(req.full_url).query).items()}
        self.calls.append((req.get_method(), q))
        if q["action"] == "query" and "meta" not in q:
            body = {"curtimestamp": "2026-11-20T05:20:00Z", "query": {"pages": [
                {"title": q["titles"], "revisions": [{"revid": 41, "timestamp": (self.saved.pop(0) if len(self.saved) > 1 else self.saved[0]),
                                                      "slots": {"main": {"content": self.text}}}]}
                if self.text is not None else {"title": q["titles"], "missing": True}]}}
        elif q["action"] == "query":
            body = {"query": {"tokens": {q["type"] + "token": q["type"] + "+\\"}}}
        elif q["action"] == "login":
            body = {"login": {"result": self.login}}
        else:
            body = self.edit

        class Answer:
            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

            def read(self, *a):
                return json.dumps(body).encode()
        return Answer()


def test_the_editor_logs_in_once_and_prepends_to_a_page_that_exists():
    wiki = FakeWiki()
    prepend = walk.wiki_editor("https://wiki.example/", "Blu@walk", "s3cret", opener=wiki)
    assert prepend("Jack Schneider", "{{Which picker}}\n", "why") == 18201
    assert prepend("Sam Jones", "{{Which picker}}\n", "why") == 18201
    acts = [(m, q["action"]) for m, q in wiki.calls]
    assert acts == [("GET", "query"), ("POST", "login"), ("GET", "query"), ("POST", "edit"), ("GET", "query"), ("POST", "edit")]
    edit = wiki.calls[3][1]
    assert edit["prependtext"] == "{{Which picker}}\n" and edit["nocreate"] == "1" and edit["assert"] == "user" and edit["token"] == "csrf+\\"
    assert "text" not in edit and "appendtext" not in edit                                             # it can only add to the top
    assert all("s3cret" not in json.dumps(q) for m, q in wiki.calls if m == "GET")                     # the password goes by POST only


def test_the_editor_says_what_the_wiki_said_and_never_the_password():
    for wiki, word in ((FakeWiki(login="Failed"), "would not log the walk in (Failed)"),
                       (FakeWiki(edit={"error": {"code": "protectedpage", "info": "s3cret"}}), "the wiki said protectedpage"),
                       (FakeWiki(edit={"edit": {"result": "Failure"}}), "did not save it (Failure)")):
        try:
            walk.wiki_editor("https://wiki.example/", "Blu@walk", "s3cret", opener=wiki)("A B", "x", "y")
            assert False, "it should have raised"
        except RuntimeError as e:
            assert word in str(e) and "s3cret" not in str(e)


def test_an_artist_is_asked_about_once_a_walk_however_many_names_find_them():
    looked = []
    look = ask_look()
    look["discogs_about"] = lambda a: looked.append(a) or {"releases": 2}
    asks = []
    walk.walk_one("Jack Schneider", ["Jack Schneider", "Jack W. Schneider", "J. Schneider"], {}, set(), look, asks)
    assert len(asks) == 3 and sorted(looked) == sorted(i for i, _ in SIX)                           # three names, six lookups, not eighteen
    assert all(c["releases"] == 2 for a in asks for c in a["candidates"])
    assert walk.which_boxes(asks).count("* [https://www.discogs.com/artist/") == 6                  # and each once in the box


def test_past_its_budget_a_walk_lists_the_rest_by_name_and_link_alone():
    now = [0.0]
    look = ask_look(mb=MB_TWO)

    def slow(artist_id):                                         # a site answering in ten seconds
        now[0] += 10
        return {"releases": 1}
    look["discogs_about"] = look["mb_about"] = slow
    asks = []
    walk.walk_one("Jack Schneider", ["Jack Schneider"], {}, set(), look, asks, clock=lambda: now[0])
    told = [("releases" in c) for a in asks for c in a["candidates"]]
    assert told == [True, True, True] + [False] * 5 and now[0] == 30   # 25 seconds gone after the third: no fourth is asked, on either site
    box = walk.which_boxes(asks)
    assert "* [https://www.discogs.com/artist/7190407 Jack Schneider]\n" in box and "* [https://musicbrainz.org/artist/" + MB_TWO[1][0] + " Jack Schneider]\n" in box


def test_a_question_still_waiting_is_dropped_only_when_its_page_is_in_neither_category(tmp_path):
    # the walk itself moves a page from Walk Requested to Walked: its question stays (magent and blu, 20 Nov 2026)
    run_ask(tmp_path, lambda t: (["Jack Schneider"], {}, False), None)
    saved = []
    run_ask(tmp_path, lambda t: (["Jack Schneider"], {}, False, {"Category:Walked"}), lambda *a: saved.append(a) or 5, asked=())
    assert len(saved) == 1 and json.load(open(tmp_path / "walked.json"))["Jack Schneider"]["box"]["state"] == "written"
    # someone took it out of both: it isn't asked
    other = tmp_path / "out"
    other.mkdir()
    run_ask(other, lambda t: (["Jack Schneider"], {}, False), None)
    saved = []
    done, waiting, report = run_ask(other, lambda t: (["Jack Schneider"], {}, False, set()), lambda *a: saved.append(a) or 5, asked=())
    w = json.load(open(other / "walked.json"))["Jack Schneider"]
    assert saved == [] and w["box"] == {"state": "dropped: the page is in neither category", "at": "2026-11-20T04:00:00Z"} and w["asks"]
    assert "dropped: the page is in neither category" in report[0]
    run_ask(other, lambda t: (["Jack Schneider"], {}, False, {"Category:Walk_Requested"}), lambda *a: saved.append(a) or 5)
    assert saved == []                                           # put back with no new walk due: it stays dropped


def test_a_walk_by_hand_leaves_other_pages_questions_waiting(tmp_path):
    run_ask(tmp_path, lambda t: (["Jack Schneider"], {}, False), None)
    saved = []
    walk.run(str(tmp_path), [("Sam Jones", "2026-11-20T05:00:00Z")], lambda t: ([t], {}, False), [], look=ask_look(discogs=SIX[:1]),
             stamp=lambda: "2026-11-20T05:00:00Z", prepend=lambda *a: saved.append(a) or 5, by="hand")
    assert saved == [] and json.load(open(tmp_path / "walked.json"))["Jack Schneider"]["box"]["state"] == "wanted"


# ---------------------------------------------------------------------------
# The queue: a walked page goes from Walk Requested to Walked
# ---------------------------------------------------------------------------

def test_the_request_becomes_walked_where_it_stood_and_nothing_else_changes():
    swap = lambda text: walk.swap_category(text)[0]
    page = "{{MusicianInfo|name=J}}\nHe plays.\n[[Category:Walk Requested]]\n[[Category:Banjo players]]\n"
    assert walk.swap_category(page) == (page.replace("Walk Requested", "Walked"), None)
    assert swap("a\n[[category:walk_requested|Schneider, Jack]] [[Category:X]]\nb") == "a\n[[Category:Walked|Schneider, Jack]] [[Category:X]]\nb"
    assert swap("[[Category:Walk_Requested| ]]") == "[[Category:Walked| ]]"                             # a sort key of a space, to head the list: kept as it is
    assert swap("[[Category:Walked|Schneider, Jack]]\n[[Category:Walk Requested|Jack]]") == "[[Category:Walked|Schneider, Jack]]\n"   # in Walked already: its own key stands
    assert swap("a\n[[Category:X]] [[Category:Walk Requested]]") == "a\n[[Category:X]] [[Category:Walked]]"
    assert swap("a\n  [[ Category : Walk  Requested ]]") == "a\n  [[Category:Walked]]"
    # in Walked already: the request goes, and its own line with it
    assert swap("a\n[[Category:Walked]]\n[[Category:Walk Requested]]\nb\n") == "a\n[[Category:Walked]]\nb\n"
    assert swap("[[Category:Walk Requested]]\n[[Category:Walk Requested]]") == "[[Category:Walked]]\n"
    assert swap("a\n[[Category:Walked]] [[Category:Walk Requested]]") == "a\n[[Category:Walked]] "


def test_a_page_whose_own_text_does_not_hold_the_category_is_not_rewritten():
    for text in ("{{Walk me}}", "see [[:Category:Walk Requested]]", "<nowiki>[[Category:Walk Requested]]</nowiki>",
                 "<!-- [[Category:Walk Requested]] -->", "<pre>[[Category:Walk Requested]]</pre>", "[[Category:Walk Requested players]]", ""):
        assert walk.swap_category(text) == (None, walk.NOT_IN_TEXT), text
    both = "<!-- [[Category:Walk Requested]] -->\n[[Category:Walk Requested]]"
    assert walk.swap_category(both)[0] == "<!-- [[Category:Walk Requested]] -->\n[[Category:Walked]]"   # the real one moves, the comment stays


def test_a_request_that_shares_its_line_with_words_is_left_for_the_gate_would_refuse_it():
    # PickiPediaVerification lets a bot add or change a line unmarked only where it begins with a category
    for text in ("He plays bass. [[Category:Bassists]] [[Category:Walk Requested|Partin, Jeff]]\n",
                 "a [[Category:Walked]] x [[Category:Walk Requested]] y", "[[category:x]] [[Category:Walk Requested]]",
                 "{{MusicianInfo|name=J}}[[Category:Walk Requested]]", "* [[Category:Walk Requested]]"):
        assert walk.swap_category(text) == (None, walk.SHARES_A_LINE), text


def moved(tmp_path):
    return json.load(open(tmp_path / "walked.json"))["Jack Schneider"].get("category")


def test_a_walk_that_is_done_moves_its_page_the_box_first(tmp_path):
    did = []
    done, waiting, report = walk.run(str(tmp_path), [("Jack Schneider", "2026-11-20T03:11:18Z")], lambda t: (["Jack Schneider"], {}, False), [],
                                     look=ask_look(), stamp=lambda: "2026-11-20T04:00:00Z",
                                     prepend=lambda *a: did.append("box") or 7, swap=lambda title, summary: did.append(("swap", title, summary)) or 8)
    assert did[0] == "box" and did[1][:2] == ("swap", "Jack Schneider") and "Put Walk Requested back to walk again" in did[1][2] and len(did) == 2
    assert moved(tmp_path) == {"state": "moved to Walked", "at": "2026-11-20T04:00:00Z", "rev": 8}
    assert "Which picker box: written (revision 7); category: moved to Walked (revision 8)" in report[0]


def test_with_no_login_nothing_moves_and_the_walk_is_as_it_was(tmp_path):
    done, waiting, report = run_ask(tmp_path, lambda t: (["Jack Schneider"], {}, False), None)
    assert done == 1 and moved(tmp_path) is None and "category" not in report[0]
    done, waiting, report = run_ask(tmp_path, lambda t: (["Jack Schneider"], {}, False), None)     # still in the category: not walked again
    assert done == 0 and report == []


def test_pages_walked_before_and_still_in_the_category_are_moved_by_a_later_run(tmp_path):
    asked = [("Charlie Worsham", "2026-11-19T18:00:00Z"), ("Jack Schneider", "2026-11-20T03:11:18Z")]
    one = ask_look(discogs=SIX[:1])
    walk.run(str(tmp_path), asked, lambda t: ([t], {}), [], look=one, stamp=lambda: "2026-11-20T04:00:00Z")       # no login: both walked, both stay
    did = []
    done, waiting, report = walk.run(str(tmp_path), asked, lambda t: ([t], {}), [], look=one, stamp=lambda: "2026-11-20T06:00:00Z",
                                     swap=lambda title, summary: did.append(title) or 9)
    assert done == 0 and did == ["Charlie Worsham", "Jack Schneider"] and moved(tmp_path)["state"] == "moved to Walked"
    assert "Charlie Worsham: walked 2026-11-20T04:00:00Z; category: moved to Walked (revision 9)" in report
    walk.run(str(tmp_path), asked, lambda t: ([t], {}), [], look=one, stamp=lambda: "2026-11-20T06:05:00Z", swap=lambda title, summary: did.append(title) or 9)
    assert len(did) == 2                                         # the wiki's list a build behind: not moved twice


def test_putting_the_request_back_walks_the_page_again_and_moves_it_again(tmp_path):
    one, did, facts = ask_look(discogs=SIX[:1]), [], lambda t: ([t], {})
    swap = lambda title, summary: did.append(title) or 9
    walk.run(str(tmp_path), [("Jack Schneider", "2026-11-20T03:11:18Z")], facts, [], look=one, stamp=lambda: "2026-11-20T04:00:00Z", swap=swap)
    done, _, _ = walk.run(str(tmp_path), [], facts, [], look=one, stamp=lambda: "2026-11-20T04:05:00Z", swap=swap)     # out of the queue: nothing to do
    assert done == 0 and did == ["Jack Schneider"]
    done, _, report = walk.run(str(tmp_path), [("Jack Schneider", "2026-11-27T12:00:00Z")], facts, [], look=one, stamp=lambda: "2026-11-27T12:03:00Z", swap=swap)
    w = json.load(open(tmp_path / "walked.json"))["Jack Schneider"]
    assert done == 1 and did == ["Jack Schneider"] * 2 and w["walked"] == "2026-11-27T12:03:00Z" and w["category"]["at"] == "2026-11-27T12:03:00Z"


def test_a_move_the_wiki_refuses_keeps_the_walk_and_is_tried_again_after_an_hour(tmp_path):
    asked, one, tries = [("Jack Schneider", "2026-11-20T03:11:18Z")], ask_look(discogs=SIX[:1]), []

    def conflict(title, summary):
        raise RuntimeError("the wiki said editconflict")
    done, _, report = walk.run(str(tmp_path), asked, lambda t: ([t], {}), [], look=one, stamp=lambda: "2026-11-20T04:00:00Z", swap=conflict)
    assert done == 1 and moved(tmp_path) == {"state": "wanted", "note": "the wiki said editconflict", "tried": "2026-11-20T04:00:00Z"}
    assert json.load(open(tmp_path / "walked.json"))["Jack Schneider"]["sources"] == ["discogs 384711500"]
    later = lambda when: walk.run(str(tmp_path), asked, lambda t: ([t], {}), [], look=one, stamp=lambda: when, swap=lambda t, s: tries.append(t) or 9)
    later("2026-11-20T04:05:00Z")
    assert tries == []
    later("2026-11-20T05:00:00Z")
    assert tries == ["Jack Schneider"] and moved(tmp_path)["state"] == "moved to Walked"


def test_a_wiki_that_says_too_fast_is_asked_no_more_this_run_and_again_at_the_next(tmp_path):
    # The first build with a login, 6 Dec 2026: 45 saves in eight seconds, then "ratelimited" to each of 38 moves,
    # every one asked for, and none tried again for an hour.
    asked = [(f"Picker {n}", "2026-11-20T03:00:00Z") for n in "ABCD"]
    one, tries = ask_look(discogs=SIX[:1]), []

    def two_then_full(title, summary):
        tries.append(title)
        if len(tries) > 2:
            raise RuntimeError("the wiki said ratelimited")
        return 9
    run = lambda when, swap: walk.run(str(tmp_path), asked, lambda t: ([t], {}), [], look=one, stamp=lambda: when, swap=swap)
    done, _, report = run("2026-11-20T04:00:00Z", two_then_full)
    state = lambda: {t: (w.get("category") or {}).get("state") for t, w in json.load(open(tmp_path / "walked.json")).items()}
    assert done == 4                                             # every walk is kept: only the moves wait
    assert tries == ["Picker A", "Picker B", "Picker C"]         # D's move was not asked of a wiki that had just said no
    assert state() == {"Picker A": "moved to Walked", "Picker B": "moved to Walked", "Picker C": "wanted", "Picker D": "wanted"}
    assert "not asked" in json.load(open(tmp_path / "walked.json"))["Picker D"]["category"]["note"]
    again = []
    run("2026-11-20T04:05:00Z", lambda t, s: again.append(t) or 10)     # the next build, not an hour on
    assert again == ["Picker C", "Picker D"] and set(state().values()) == {"moved to Walked"}


def test_too_fast_stops_the_notes_and_the_questions_as_well(tmp_path):
    asked = [(f"Picker {n}", "2026-11-20T03:00:00Z") for n in "AB"]
    one, wrote = ask_look(discogs=SIX[:1]), []
    walk.run(str(tmp_path), asked, lambda t: ([t], {}), [], look=one, stamp=lambda: "2026-11-20T04:00:00Z")   # walked with no login

    def full(*a):
        wrote.append(a[0])
        raise RuntimeError("the wiki said ratelimited")
    walk.run(str(tmp_path), asked, lambda t: ([t], {}), [], look=one, stamp=lambda: "2026-11-20T04:05:00Z",
             talk=full, swap=lambda t, s: wrote.append("move " + t) or 9)
    assert wrote == ["Picker A"]                                 # one note refused; no second note, and no move, is asked for
    later = []
    walk.run(str(tmp_path), asked, lambda t: ([t], {}), [], look=one, stamp=lambda: "2026-11-20T04:10:00Z",
             talk=lambda t, h, x, s: later.append("note " + t) or 11, swap=lambda t, s: later.append("move " + t) or 12)
    assert later == ["note Picker A", "note Picker B", "move Picker A", "move Picker B"]


def test_a_page_in_the_category_by_a_template_is_left_and_said_so_once_an_hour(tmp_path):
    asked, one, tries = [("Jack Schneider", "2026-11-20T03:11:18Z")], ask_look(discogs=SIX[:1]), []
    swap = lambda title, summary: tries.append(title) or walk.NOT_IN_TEXT   # a reason, not a revision: nothing was saved
    for when in ("2026-11-20T04:00:00Z", "2026-11-20T04:05:00Z", "2026-11-20T04:10:00Z"):
        walk.run(str(tmp_path), asked, lambda t: ([t], {}), [], look=one, stamp=lambda: when, swap=swap)
    assert len(tries) == 1 and moved(tmp_path) == {"state": "left: the category is not in the page's own text", "tried": "2026-11-20T04:00:00Z"}


def test_a_walk_by_hand_moves_nothing(tmp_path):
    did = []
    walk.run(str(tmp_path), [("Jack Schneider", "2026-11-20T03:11:18Z")], lambda t: ([t], {}), [], look=ask_look(discogs=SIX[:1]),
             stamp=lambda: "2026-11-20T04:00:00Z", swap=lambda *a: did.append(a) or 9, by="hand")
    assert did == [] and moved(tmp_path) is None


def test_moving_stops_with_the_budget(tmp_path):
    asked = [(f"Picker {n}", "2026-11-20T03:00:00Z") for n in "ABC"]
    one = ask_look(discogs=SIX[:1])
    walk.run(str(tmp_path), asked, lambda t: ([t], {}), [], look=one, stamp=lambda: "2026-11-20T04:00:00Z")
    now, did = [0.0], []

    def swap(title, summary):
        now[0] += 20
        did.append(title)
        return 9
    walk.run(str(tmp_path), asked, lambda t: ([t], {}), [], budget=30, look=one, clock=lambda: now[0], stamp=lambda: "2026-11-20T06:00:00Z", swap=swap)
    assert did == ["Picker A", "Picker B"]                       # the third waits for the next build


def test_the_editor_moves_a_page_against_the_revision_it_read():
    wiki = FakeWiki()
    prepend = walk.wiki_editor("https://wiki.example/", "Blu@walk", "s3cret", opener=wiki)
    assert prepend.swap("Jack Schneider", "why") == 18201
    edit = [q for m, q in wiki.calls if q["action"] == "edit"][0]
    assert edit["text"] == "{{MusicianInfo|name=Jack Schneider}}\n[[Category:Walked]]\n" and edit["nocreate"] == "1" and edit["assert"] == "user"
    assert (edit["baserevid"], edit["basetimestamp"], edit["starttimestamp"]) == ("41", "2026-11-20T05:00:00Z", "2026-11-20T05:20:00Z")
    assert [q["action"] for m, q in wiki.calls].count("login") == 1 and prepend("A B", "x", "y") == 18201      # one login for both
    assert [q["action"] for m, q in wiki.calls].count("login") == 1


def test_the_editor_saves_nothing_where_the_text_has_no_request_and_says_what_the_wiki_said():
    wiki = FakeWiki()
    wiki.text = "{{MusicianInfo|name=Jack Schneider}}\n{{Walk me}}\n"
    assert walk.wiki_editor("https://wiki.example/", "Blu@walk", "s3cret", opener=wiki).swap("Jack Schneider", "why") == walk.NOT_IN_TEXT
    wiki.text = "He plays bass. [[Category:Walk Requested]]\n"
    assert walk.wiki_editor("https://wiki.example/", "Blu@walk", "s3cret", opener=wiki).swap("Jeff Partin", "why") == walk.SHARES_A_LINE
    assert not [q for m, q in wiki.calls if q["action"] == "edit"]
    wiki = FakeWiki(edit={"error": {"code": "editconflict", "info": "s3cret"}})
    for text, word in ((wiki.text, "the wiki said editconflict"), (None, "no such page")):
        wiki.text = text
        try:
            walk.wiki_editor("https://wiki.example/", "Blu@walk", "s3cret", opener=wiki).swap("Jack Schneider", "why")
            assert False, "it should have raised"
        except RuntimeError as e:
            assert word in str(e) and "s3cret" not in str(e)


def test_the_editor_does_not_save_over_a_revision_made_this_second():
    # the walk's own box, a second old: wait, read again, then save
    wiki, slept = FakeWiki(), []
    wiki.saved = ["2026-11-20T05:19:59Z", "2026-11-20T05:19:57Z"]
    prepend = walk.wiki_editor("https://wiki.example/", "Blu@walk", "s3cret", opener=wiki, sleep=slept.append)
    assert prepend.swap("Jack Schneider", "why") == 18201 and slept == [1.5]
    assert [q["action"] for m, q in wiki.calls if "meta" not in q].count("query") == 2 and [q for m, q in wiki.calls if q["action"] == "edit"][0]["basetimestamp"] == "2026-11-20T05:19:57Z"
    # edited again meanwhile: nothing is saved, and the move waits
    wiki, slept = FakeWiki(), []
    wiki.saved = ["2026-11-20T05:20:00Z", "2026-11-20T05:19:59Z"]
    try:
        walk.wiki_editor("https://wiki.example/", "Blu@walk", "s3cret", opener=wiki, sleep=slept.append).swap("Jack Schneider", "why")
        assert False, "it should have raised"
    except RuntimeError as e:
        assert "edited a moment ago" in str(e) and slept == [2.5] and not [q for m, q in wiki.calls if q["action"] == "edit"]


# ---- a band's page in the queue (Justin, #connectome, 27 Nov 2026, 21:27Z) ----

def _band_wiki(text, redirects=()):
    def wiki_get(q, post=False):
        return {"query": {"pages": [{"title": "Arkansauce", "redirects": [{"title": r} for r in redirects], "extlinks": [],
                                     "revisions": [{"slots": {"main": {"content": text}}}]}]}}
    return wiki_get


def test_a_bands_page_is_walked_by_the_bands_name_however_short():
    text = "{{BandInfo\n|kind=regular\n|billed_as=The Sauce; [[Arkansauce String Band]]\n}}\n{{Band member|Ann One|fiddle}}"
    names, links, boxed, cats, band = walk.page_facts(_band_wiki(text, ["Sauce"]), "Arkansauce")
    assert band is True
    assert names == ["Arkansauce", "Sauce", "The Sauce", "Arkansauce String Band"]   # one word will do for a band; a member is no name of it
    # an infobox still waiting for a person makes it a band's page, and its other names aren't taken yet
    waiting = '<proposed by="Blu">\n{{BandInfo|billed_as=The Sauce}}\n</proposed>'
    assert walk.page_facts(_band_wiki(waiting), "Arkansauce")[0::4] == (["Arkansauce"], True)
    # and a page that only writes about the template is nobody's band: one word is too loose again
    assert walk.page_facts(_band_wiki("See <nowiki>{{BandInfo}}</nowiki>."), "Arkansauce")[0::4] == ([], False)


def test_a_band_walked_gives_its_sources_and_not_its_name_to_the_tape_reader(tmp_path):
    cache = str(tmp_path)
    asked = [("Arkansauce", "2026-11-27T21:30:00Z"), ("A B", "2026-11-27T21:31:00Z")]
    facts = lambda t: ([t], {}, False, None, t == "Arkansauce")
    done, _, _ = walk.run(cache, asked, facts, [], look=fake_look(2, 0, 1), stamp=lambda: "2026-11-27T21:40:00Z")
    walked = json.load(open(os.path.join(cache, "walked.json")))
    assert done == 2 and walked["Arkansauce"]["band"] is True and "band" not in walked["A B"]
    assert walked["Arkansauce"]["sources"] == ["discogs 0", "discogs 1", "lma tape0"]      # its records and tapes come in
    assert walked["Arkansauce"]["names"] == ["Arkansauce"]
    assert open(os.path.join(cache, "walked_names.txt")).read() == "A B\n"                 # the picker's name only


def test_a_band_is_asked_of_archive_org_only_as_the_creator():
    queries = []
    look = dict(fake_look(0, 0, 0), ia_search=lambda q, rows: queries.append(q) or ["own1"])
    sources, _ = walk.walk_one("Water tower", ["Water tower"], {}, set(), look, band=True)
    assert queries == ['(creator:"Water tower" AND (mediatype:etree OR mediatype:audio)) AND NOT collection:78rpm'] \
        and sources == ["lma own1"]
    walk.walk_one("A B", ["A B"], {}, set(), look)
    assert queries[1] == "(" + walk.IA_QUERY.format(name="A B") + ") AND NOT collection:78rpm"   # a picker's, as before


def test_a_walk_takes_78s_apart_with_a_cap_of_their_own():
    # Justin, #connectome, 17 Dec 2026, 07:21Z: "On the Great78 thing: yes that sounds good; build it"
    look = dict(fake_look(0, 0, 30), ia_78=lambda name, rows: [f"side{i}" for i in range(60)])
    sources, notes = walk.walk_one("The Hill Billies", ["The Hill Billies"], {}, set(), look, band=True)
    assert sum(s.startswith("lma tape") for s in sources) == walk.CAP["lma"]
    assert sum(s.startswith("lma side") for s in sources) == walk.CAP["78"] == 40
    assert "archive.org 78s: 40 added of 60 found" in notes


# ---------------------------------------------------------------------------
# MusicBrainz says which Discogs artist
# ---------------------------------------------------------------------------

WT, OTHER = "c2bef72b-4711-4be7-af27-95c89df2b564", "deadbeef-0000-0000-0000-000000000000"
THREE = [("4278481", "Water Tower"), ("2496713", "Water Tower"), ("4604789", "Water Tower")]


def towers(mb=((WT, "Water Tower"),), mb_links=("2496713",), asked=None):
    def mb_discogs(mbid):
        if asked is not None:
            asked.append(mbid)
        if isinstance(mb_links, Exception):
            raise mb_links
        return list(mb_links)
    return {"discogs_named": lambda name: list(THREE), "discogs_releases": lambda a: [f"discogs {a}00", f"discogs {a}01"],
            "mb_named": lambda name: list(mb), "mb_releases": lambda a: ["mb a9408b4c-fbee-4341-a907-91c5e02ab4c5"],
            "ia_search": lambda q, rows: [], "discogs_about": lambda a: {"releases": 1}, "mb_about": lambda a: {"releases": 1},
            "mb_discogs": mb_discogs}


def test_musicbrainz_says_which_of_several_discogs_artists_is_meant():
    asks = []
    sources, notes = walk.walk_one("Water tower", ["Water tower"], {}, set(), towers(), asks, band=True)
    assert sources == ["discogs 249671300", "discogs 249671301", "mb a9408b4c-fbee-4341-a907-91c5e02ab4c5"]
    assert asks == []                                                # nothing left to ask a person
    assert notes[0] == ("Discogs: 3 artists named Water tower; walked https://www.discogs.com/artist/2496713, "
                        "the one MusicBrainz's artist of that name links")
    assert notes[1:3] == ["Discogs: 2 added of 2 found", "MusicBrainz: 1 added of 1 found"]


def test_musicbrainz_says_nothing_it_cannot_say_plainly():
    asked = lambda look: (lambda asks: (walk.walk_one("Water tower", ["Water tower"], {}, set(), look, asks), asks)[1])([])
    was_asked = lambda asks: [(a["site"], len(a["candidates"])) for a in asks]
    # it links a Discogs artist who isn't one of the three of that name: not taken, and the question stands
    assert was_asked(asked(towers(mb_links=("999",)))) == [("Discogs", 3)]
    # it links two of the three, or none: the question stands
    assert was_asked(asked(towers(mb_links=("2496713", "4604789")))) == [("Discogs", 3)]
    assert was_asked(asked(towers(mb_links=()))) == [("Discogs", 3)]
    # MusicBrainz has two of the name itself: neither is asked for a link, and both sites ask
    seen = []
    two = towers(mb=((WT, "Water Tower"), (OTHER, "Water Tower")), asked=seen)
    assert was_asked(asked(two)) == [("Discogs", 3), ("MusicBrainz", 2)] and seen == []
    # MusicBrainz down for the link: the question stands, and the walk says why
    sources, notes = walk.walk_one("Water tower", ["Water tower"], {}, set(), towers(mb_links=OSError("503")))
    assert not any(s.startswith("discogs") for s in sources) and f"MusicBrainz: artist {WT}: 503" in notes


def test_musicbrainz_is_asked_for_its_link_only_when_discogs_has_several_and_once_a_walk():
    seen = []
    look = towers(asked=seen)
    look["discogs_named"] = lambda name: THREE[1:2]                  # Discogs has the one: nothing to settle
    walk.walk_one("Water tower", ["Water tower"], {}, set(), look)
    assert seen == []
    walk.walk_one("Water tower", ["Water tower"], {"discogs-artist": ["4278481"]}, set(), towers(asked=seen))
    assert seen == []                                                # the page says which: a person's word stands
    walk.walk_one("Water tower", ["Water tower", "Water Tower Band", "WT"], {}, set(), towers(asked=seen))
    assert seen == [WT]                                      # three names, each with three on Discogs: asked once


def test_a_person_linking_the_musicbrainz_artist_is_enough_for_it_to_say_which():
    look = towers(mb=((WT, "Water Tower"), (OTHER, "Water Tower")))
    asks = []
    sources, _ = walk.walk_one("Water tower", ["Water tower"], {"mb-artist": [WT]}, set(), look, asks)
    assert "discogs 249671300" in sources and asks == []


def test_the_discogs_artists_a_musicbrainz_page_links():
    page = {"relations": [{"type": "discogs", "url": {"resource": "https://www.discogs.com/artist/2496713"}},
                          {"type": "official homepage", "url": {"resource": "https://www.watertowerband.com/"}},
                          {"type": "discogs", "url": {"resource": "https://www.discogs.com/artist/2496713"}},
                          {"type": "member of band", "artist": {"name": "Kenny Feinstein"}},
                          {"type": "discogs", "url": {"resource": "https://www.discogs.com/label/77"}}]}
    calls = []
    get = lambda path, **params: (calls.append((path, params)), page)[1]
    assert walk.mb_discogs_artists(WT, get) == ["2496713"]
    assert calls == [(f"artist/{WT}", {"inc": "url-rels"})]


# ---------------------------------------------------------------------------
# The log, as a page
# ---------------------------------------------------------------------------

def a_store(tmp_path, rows):
    import sqlite3
    db = str(tmp_path / "connectome.sqlite")
    con = sqlite3.connect(db)
    con.execute("CREATE TABLE targets (id TEXT)")
    con.execute("CREATE TABLE credits (person TEXT, target TEXT)")
    for target, people in rows.items():
        con.execute("INSERT INTO targets VALUES (?)", (target,))
        con.executemany("INSERT INTO credits VALUES (?, ?)", [(p, target) for p in people])
    con.commit()
    con.close()
    return db


def test_the_log_says_of_each_source_whether_it_is_waiting_fetched_or_read(tmp_path):
    raw = tmp_path / "raw"
    for d in ("discogs", "mb", "lma/2026"):
        (raw / d).mkdir(parents=True)
    (raw / "mb" / "aaaa.json").write_text("{}")
    (raw / "lma" / "2026" / "tape[1].json").write_text("{}")         # a name glob would read as a pattern
    (raw / "lma" / "2026" / "tape2.json").write_text("{}")
    db = a_store(tmp_path, {"lma:tape2": ["Water tower", "Joe Craven", "Joe Craven"], "discogs:7": []})
    states = walk.source_states(["discogs 7", "discogs 8", "mb aaaa", "lma tape[1]", "lma tape2", "lma tape3"], str(raw), db)
    assert states == [("discogs 7", "read", []), ("discogs 8", "waiting", []), ("mb aaaa", "fetched", []),
                      ("lma tape[1]", "fetched", []), ("lma tape2", "read", ["Joe Craven", "Water tower"]),
                      ("lma tape3", "waiting", [])]
    assert walk.source_states(["discogs 8"], None, None) == [("discogs 8", "", [])]      # nothing known, nothing claimed


def test_the_log_is_a_page_of_every_walk_the_newest_first_with_its_question(tmp_path):
    walked = {
        "Water tower": {"requested": "2026-11-28T00:56:08Z", "walked": "2026-11-28T01:02:46Z", "by": "category", "band": True,
                        "names": ["Water tower"], "sources": ["lma tape2", "mb aaaa"],
                        "notes": ["Discogs: 3 artists named Water tower; a link to one on the page or its talk page says which"],
                        "asks": [{"site": "Discogs", "name": "Water tower", "found": 3, "candidates": [
                            {"url": "https://www.discogs.com/artist/2496713", "name": "Water Tower", "releases": 6,
                             "years": [2012, 2026], "titles": ["Fly Around", "<b>Stickerville</b>"]},
                            {"url": "https://www.discogs.com/artist/4604789", "name": "Water Tower", "releases": 1, "years": [2012, 2012]}]}],
                        "box": {"state": "wanted", "note": "no login for the wiki in this build; the candidates are in asks"}},
        "Sam O'Leslie": {"requested": "2026-11-24T00:32:36Z", "walked": "2026-11-24T00:36:20Z", "by": "hand",
                         "names": ["Sam O'Leslie", "Sam <i>Leslie</i>"], "sources": [], "notes": ["archive.org: 0 added of 0 found"],
                         "category": {"state": "moved to Walked", "at": "2026-11-24T00:36:21Z", "rev": 5}},
    }
    db = a_store(tmp_path, {"lma:tape2": ["Water tower"]})
    page = walk.log_page(walked, None, db, written="2026-11-28T02:00:00Z")
    assert page.index(">Water tower</a>") < page.index("Sam O&#x27;Leslie</a>")           # the newest first
    assert 'href="https://pickipedia.xyz/wiki/Water_tower"' in page and '<span class="tag">band</span>' in page
    assert "6 min 38 s later" in page and "Asked for by hand" in page
    assert "<b>Which Water tower is this?</b> Discogs has 3." in page
    assert "6 releases, 2012 to 2026, Fly Around; &lt;b&gt;Stickerville&lt;/b&gt;" in page and "1 release, 2012</li>" in page
    assert "The question, as a box on the page: wanted (no login for the wiki in this build" in page
    assert "The page was not moved to Category:Walked: that walk had no login for the wiki." in page
    assert "<b>2 sources added</b>: 1 read into the store." in page and "1 name read off them: Water tower." in page
    assert 'href="https://archive.org/details/tape2"' in page and 'href="https://musicbrainz.org/release/aaaa"' in page
    assert "Looked up as: Sam O&#x27;Leslie; Sam &lt;i&gt;Leslie&lt;/i&gt;." in page and "<i>" not in page
    assert "The page&#x27;s category" not in page and "The page's category: moved to Walked." in page
    assert "No sources added." in page and page.count("<h2>") == 2
    assert walk.log_page({}, written="x").count("<h2>") == 0 and "0 walks" in walk.log_page({}, written="x")


def test_log_writes_the_page_and_walks_nobody(tmp_path, monkeypatch, capsys):
    (tmp_path / "walked.json").write_text(json.dumps({"A B": {"requested": "2026-11-28T00:00:00Z", "walked": "2026-11-28T00:01:00Z",
                                                              "names": ["A B"], "sources": ["discogs 9"], "notes": []}}))
    monkeypatch.setattr(walk, "wiki_getter", lambda wiki: (_ for _ in ()).throw(AssertionError("the wiki was asked")))
    monkeypatch.setattr(walk, "requests", lambda get: (_ for _ in ()).throw(AssertionError("the category was read")))
    out = tmp_path / "walked.html"
    assert walk.main(["x", "--cache", str(tmp_path), "--log", str(out), "--raw", str(tmp_path / "raw")]) == 0
    assert "the log of 1 walks is written" in capsys.readouterr().out
    assert ">A B</a>" in out.read_text() and "1 waiting to be fetched" in out.read_text()
    (tmp_path / "walked.json").unlink()
    assert walk.main(["x", "--cache", str(tmp_path), "--log", str(out)]) == 0 and "0 walks" in out.read_text()


# ---------------------------------------------------------------------------
# The note on the talk page
# ---------------------------------------------------------------------------

def a_walk(**more):
    w = {"requested": "2026-11-29T19:57:30Z", "walked": "2026-11-29T20:01:12Z", "by": "category",
         "names": ["Water tower"], "notes": ["Discogs: 3 artists named Water tower; a link to one on the page or its talk page says which",
                                             "archive.org: 2 added of 2 found"],
         "sources": ["mb a9408b4c-fbee-4341-a907-91c5e02ab4c5", "lma watertower2026-07-11", "discogs 16803768"]}
    w.update(more)
    return w


def test_a_walks_note_says_what_it_found_and_links_its_sources():
    heading, text = walk.talk_note("Water tower", a_walk(asks=[{"site": "Discogs", "name": "Water tower", "found": 3, "candidates": [
        {"url": "https://www.discogs.com/artist/2496713", "name": "Water Tower", "releases": 6, "years": [2012, 2026]}]}]))
    assert heading == "Walk of 2026-11-29"
    lines = text.splitlines()
    assert lines[0] == "<!-- walk note -->" and lines[-1] == "<!-- /walk note -->"
    assert lines[1] == ("Walked 2026-11-29 20:01:12 UTC by the [[PickiPedia:Artificial Dumb|Artificial Dumb]] (<code>tools/connectome_walk.py</code>), "
                        "asked for in [[:Category:Walk Requested]] 2026-11-29 19:57:30 UTC.")
    assert "* archive.org: 2 added of 2 found" in lines and "Looked up as" not in text             # one name: nothing to say
    assert "'''Which Water tower is this?''' Discogs has 3." in text and "[[:Water tower]]" in text
    assert "* [https://www.discogs.com/artist/2496713 Water Tower]: 6 releases, 2012 to 2026" in lines
    assert "'''3 sources added.'''" in text and '<div class="mw-collapsible mw-collapsed">' in lines
    assert "* [https://musicbrainz.org/release/a9408b4c-fbee-4341-a907-91c5e02ab4c5 mb a9408b4c-fbee-4341-a907-91c5e02ab4c5]" in lines
    assert "* [https://archive.org/details/watertower2026-07-11 lma watertower2026-07-11]" in lines
    assert "* [https://www.discogs.com/release/16803768 discogs 16803768]" in lines
    assert "[[Category:" not in text                                                               # a link to the category, never in it
    _, none = walk.talk_note("A B", a_walk(sources=[], by="hand", names=["A B", "A. B."]))
    assert "asked for by hand." in none and "No sources added." in none and "Looked up as: A B; A. B." in none


def test_nothing_a_site_said_can_end_the_note_or_make_wikitext():
    _, text = walk.talk_note("A B", a_walk(names=["A B", "<!-- /walk note --> [[Category:X]]"],
                                          notes=["MusicBrainz: {{boom}} ~~~~ <!-- /walk note --> [https://evil.example x]"]))
    assert text.count("<!-- /walk note -->") == 1 and text.endswith("<!-- /walk note -->\n")
    assert "{{" not in text and "~~~~" not in text and "[[Category:X" not in text and "evil.example x]" not in text
    rest, noted = walk.without_notes("Said by a person: [https://www.discogs.com/artist/1 this one].\n" + text + "\nAnd after.")
    assert noted and "artist/1 this one" in rest and "And after." in rest and "walk note" not in rest and "a9408b4c" not in rest
    assert walk.without_notes("plain talk") == ("plain talk", False)


def test_a_talk_page_is_read_without_the_walks_own_notes():
    _, note = walk.talk_note("Water tower", a_walk(asks=[{"site": "Discogs", "name": "Water tower", "found": 3, "candidates": [
        {"url": "https://www.discogs.com/artist/4278481", "name": "Water Tower"}, {"url": "https://www.discogs.com/artist/2496713", "name": "Water Tower"}]}]))
    talk = "== Which one ==\nIt's [https://www.discogs.com/artist/2496713 this one]. ~~~~\n\n== Walk of 2026-11-29 ==\n" + note
    posted = []

    def wiki_get(params, post=False):
        if params["action"] == "parse":
            posted.append(params)
            return {"parse": {"externallinks": ["https://www.discogs.com/artist/2496713"]}}
        return {"query": {"pages": [
            {"title": "Water tower", "revisions": [{"slots": {"main": {"content": "{{BandInfo|name=Water Tower}}"}}}], "extlinks": []},
            {"title": "Talk:Water tower", "revisions": [{"slots": {"main": {"content": talk}}}],
             "extlinks": [{"url": "https://www.discogs.com/artist/2496713"}, {"url": "https://www.discogs.com/artist/4278481"},
                          {"url": "https://archive.org/details/watertower2026-07-11"}]}]}}
    names, links, boxed, cats, band = walk.page_facts(wiki_get, "Water tower")
    assert links == {"discogs-artist": ["2496713"]}                                              # the person's say, not the note's
    assert posted[0]["title"] == "Talk:Water tower" and "walk note" not in posted[0]["text"] and "this one" in posted[0]["text"]


def run_talk(cache, talk, asked=(("Jack Schneider", "2026-11-20T03:11:18Z"),), when="2026-11-20T04:00:00Z", **more):
    return walk.run(str(cache), list(asked), lambda t: ([t], {}), [], look=ask_look(discogs=SIX[:1]), stamp=lambda: when, talk=talk, **more)


def test_a_walk_writes_its_note_on_the_talk_page_before_the_page_leaves_the_queue(tmp_path):
    did = []
    talk = lambda title, heading, text, summary: did.append(("talk", title, heading, text, summary)) or 31
    done, _, report = run_talk(tmp_path, talk, swap=lambda title, summary: did.append(("swap", title)) or 32)
    w = json.load(open(tmp_path / "walked.json"))["Jack Schneider"]
    assert [d[:2] for d in did] == [("talk", "Jack Schneider"), ("swap", "Jack Schneider")]
    assert did[0][2] == "Walk of 2026-11-20" and did[0][3].startswith("<!-- walk note -->") and "Artificial Dumb" in did[0][4]
    assert w["talk"] == {"state": "written", "at": "2026-11-20T04:00:00Z", "rev": 31}
    assert "; talk page: written (revision 31); category: moved to Walked" in report[0]
    run_talk(tmp_path, talk, when="2026-11-20T04:05:00Z")
    assert len(did) == 2                                                                          # written once


def test_with_no_login_no_note_and_a_later_run_writes_every_walks_the_oldest_first(tmp_path):
    asked = [("Picker B", "2026-11-20T03:00:00Z"), ("Picker A", "2026-11-20T03:05:00Z")]
    walk.run(str(tmp_path), asked[:1], lambda t: ([t], {}), [], look=ask_look(discogs=SIX[:1]), stamp=lambda: "2026-11-20T04:00:00Z")
    walk.run(str(tmp_path), asked[1:], lambda t: ([t], {}), [], look=ask_look(discogs=SIX[:1]), stamp=lambda: "2026-11-20T04:05:00Z")
    assert all("talk" not in w for w in json.load(open(tmp_path / "walked.json")).values())
    did = []
    done, _, report = run_talk(tmp_path, lambda title, *a: did.append(title) or 40, asked=asked, when="2026-11-29T21:00:00Z")
    assert done == 0 and did == ["Picker B", "Picker A"]                                        # walked first, written first
    assert "Picker B: the note of its walk of 2026-11-20T04:00:00Z; talk page: written (revision 40)" in report
    run_talk(tmp_path, lambda title, *a: did.append(title) or 40, asked=asked, when="2026-11-29T21:05:00Z")
    assert len(did) == 2


def test_a_note_the_wiki_refuses_is_tried_again_after_an_hour_and_the_walk_still_moves(tmp_path):
    def refuses(*a):
        raise RuntimeError("the wiki said protectedpage")
    moved_ = []
    done, _, _ = run_talk(tmp_path, refuses, swap=lambda t, s: moved_.append(t) or 9)
    w = json.load(open(tmp_path / "walked.json"))["Jack Schneider"]
    assert done == 1 and moved_ == ["Jack Schneider"]
    assert w["talk"] == {"state": "wanted", "note": "the wiki said protectedpage", "tried": "2026-11-20T04:00:00Z"}
    tries = []
    run_talk(tmp_path, lambda title, *a: tries.append(title) or 5, when="2026-11-20T04:30:00Z")
    assert tries == []
    run_talk(tmp_path, lambda title, *a: tries.append(title) or 5, when="2026-11-20T05:00:00Z")
    assert tries == ["Jack Schneider"] and json.load(open(tmp_path / "walked.json"))["Jack Schneider"]["talk"]["rev"] == 5


def test_writing_old_notes_stops_with_the_budget_and_a_walk_by_hand_writes_only_its_own(tmp_path):
    asked = [(f"Picker {n}", "2026-11-20T03:00:00Z") for n in "ABC"]
    walk.run(str(tmp_path), asked, lambda t: ([t], {}), [], look=ask_look(discogs=SIX[:1]), stamp=lambda: "2026-11-20T04:00:00Z")
    now, did = [0.0], []

    def talk(title, *a):
        now[0] += 20
        did.append(title)
        return 9
    walk.run(str(tmp_path), asked, lambda t: ([t], {}), [], budget=30, look=ask_look(discogs=SIX[:1]), clock=lambda: now[0],
             stamp=lambda: "2026-11-20T06:00:00Z", talk=talk)
    assert did == ["Picker A", "Picker B"]
    did.clear()
    walk.run(str(tmp_path), [("Picker D", "2026-11-20T07:00:00Z")], lambda t: ([t], {}), [], look=ask_look(discogs=SIX[:1]),
             stamp=lambda: "2026-11-20T07:00:00Z", talk=talk, by="hand")
    assert did == ["Picker D"]                                                                     # not Picker C's


def test_the_editor_writes_a_new_section_on_the_talk_page_without_the_bot_flag():
    wiki = FakeWiki()
    talk = walk.wiki_editor("https://wiki.example/", "Blu@walk", "s3cret", opener=wiki).talk
    assert talk("Water tower", "Walk of 2026-11-29", "<!-- walk note -->\nx\n<!-- /walk note -->\n", "why") == 18201
    edit = [q for m, q in wiki.calls if q["action"] == "edit"][0]
    assert edit["title"] == "Talk:Water tower" and edit["section"] == "new" and edit["sectiontitle"] == "Walk of 2026-11-29"
    assert edit["text"].startswith("<!-- walk note -->") and edit["assert"] == "user" and "bot" not in edit and "nocreate" not in edit
    try:
        walk.wiki_editor("https://wiki.example/", "Blu@walk", "s3cret", opener=FakeWiki(edit={"edit": {"result": "Failure"}})).talk("A", "h", "t", "s")
        assert False
    except RuntimeError as e:
        assert "did not save it (Failure)" in str(e)


def test_the_log_page_says_where_the_note_went(tmp_path):
    page = walk.log_page({"Water tower": a_walk(talk={"state": "written", "at": "2026-11-29T20:01:13Z", "rev": 19400})}, written="x")
    assert 'href="https://pickipedia.xyz/wiki/Talk:Water_tower">the talk page</a>: written.' in page


def test_a_side_is_the_walked_names_only_where_its_label_says_they_perform():
    # "Roy Hall" as archive.org's creator: his own side, and a Vivien Garry Quartet side he wrote (17 Dec 2026)
    own = {"identifier": "78_going-down-the-road", "creator": ["ROY HALL And His Cohutta Mountain Boys"],
           "description": "<p><b>Performer:</b> ROY HALL And His Cohutta Mountain Boys</p>"}
    wrote = {"identifier": "78_i-surrender-dear", "creator": ["Vivien Garry Quartet", "Roy Hall"],
             "description": "<p><b>Performer:</b> Vivien Garry Quartet<br /><b>Writer:</b> Roy Hall</p>"}
    bare = {"identifier": "78_x", "creator": ["Roy Hall and his Boys", "Somebody"]}           # no Performer: the first creator
    assert [walk.performs("Roy Hall", d) for d in (own, wrote, bare)] == [True, False, True]


def test_a_side_is_read_as_the_search_hands_it_back_with_its_markup_gone():
    # archive.org's search, 19 Dec 2026, creator:"Earl Scruggs" AND collection:78rpm: the description comes back as
    # plain words. Read only with its markup, every side fell to its first creator, and Earl Scruggs had none.
    side = {"identifier": "78_im-gonna-sleep-with-one-eye-open_lester-flatt-earl-scruggs-the-foggy-mountain-boys-_gbia3025594a",
            "creator": ["LESTER FLATT", "EARL SCRUGGS", "THE FOGGY MOUNTAIN BOYS", "Flatt"],
            "description": "Performer: LESTER FLATT; EARL SCRUGGS; THE FOGGY MOUNTAIN BOYS Writer: Flatt Digitized at 78 "
                           "revolutions per minute. Four stylii were used to transfer this record."}
    assert walk.performs("Earl Scruggs", side) and walk.performs("Lester Flatt", side)
    # its writer is no performer, though the search lists him as a creator and the words run on after the names
    wrote = {"identifier": "78_kentucky-waltz", "creator": ["Eddy Arnold", "Bill Monroe"],
             "description": "Performer: Eddy Arnold; The Tennessee Plowboy and his Guitar Writer: Bill Monroe Digitized at 78 revolutions per minute."}
    assert walk.performs("Eddy Arnold", wrote) and not walk.performs("Bill Monroe", wrote)
    # no Writer line: the names end where the transfer's own notes begin
    notes = {"identifier": "78_x", "creator": ["Woody Woodward"],
             "description": "Performer: Woody Woodward; Wade Holmes; Pete Pike Digitized at 78 revolutions per minute by George Blood, L.P."}
    assert walk.performs("Pete Pike", notes) and not walk.performs("George Blood", notes)
    # a side somebody else put up says who made it in its own words: the first creator, as before
    theirs = {"identifier": "earls-breakdown", "creator": ["Lester Flatt", "Earl Scruggs"],
              "description": '"Earl\'s Breakdown", by Earl Scruggs Lester Flatt, Earl Scruggs & the Foggy Mountain Boys Columbia 20886'}
    assert walk.performs("Lester Flatt", theirs) and not walk.performs("Earl Scruggs", theirs)


# ---------------------------------------------------------------------------
# Waiting for a person (Justin, #jams-and-events, 2 Jan 2027, 01:56Z)
# ---------------------------------------------------------------------------

ASK = "[[Category:Walk Requested]]"
GROUPS = {"JMyles": ["sysop", "user"], "Blu": ["bot", "emergent", "user"], "Hydro": ["emergent", "user"],
          "ConnectomeWalk-bot": ["bot", "user"]}


def histories(pages, groups=GROUPS, fail=()):
    """A wiki of {title: [(who, text), ...]}, the newest first. fail: what it won't answer, "text", "history" or "users"."""
    def rev(who, text):
        return {"user": who, "slots": {"main": {"content": text}}}

    def wiki_get(q, post=False):
        kind = "users" if q.get("list") == "users" else "history" if "rvlimit" in q else "text"
        if kind in fail:
            raise OSError("502")
        if kind == "users":
            return {"query": {"users": [{"name": u, "groups": groups[u]} if u in groups else {"name": u, "missing": True}
                                        for u in q["ususers"].split("|")]}}
        titles = q["titles"].split("|")
        assert kind == "text" or len(titles) == 1
        return {"query": {"pages": [{"title": t, "revisions": [rev(*r) for r in (pages[t] if kind == "history" else pages[t][:1])]}
                                    if t in pages else {"title": t, "missing": True} for t in titles]}}
    return wiki_get


def why(pages, **more):
    return walk.waiting_for_a_person(histories(pages, **more), list(pages))


def test_a_page_with_anything_still_proposed_waits_until_it_is_verified():
    page = '<proposed by="Blu">{{BandInfo|name=The Wandering Hours}}</proposed>\n' + ASK
    assert why({"W H": [("Blu", page)]}) == {"W H": walk.UNVERIFIED}
    assert why({"W H": [("Blu", "{{Bot_proposes|A band.|by=Blu}}\n" + ASK)]}) == {"W H": walk.UNVERIFIED}
    # a person putting the request on does not verify what is there
    assert why({"W H": [("JMyles", page), ("Blu", page.replace(ASK, ""))]}) == {"W H": walk.UNVERIFIED}
    # Verify takes the wrapper off, saved as the person: walked for the request it had
    assert why({"W H": [("JMyles", "{{BandInfo|name=The Wandering Hours}}\n" + ASK), ("Blu", page)]}) == {}


def test_an_emergents_request_on_a_page_verified_long_ago_waits_for_a_person():
    # the wiki takes a category from a bot with no marker, so nothing on the page says it is proposed
    asked = [("Blu", "A picker.\n" + ASK), ("ConnectomeWalk-bot", "A picker.\n[[Category:Walked]]"), ("JMyles", "A picker.\n" + ASK)]
    assert why({"A B": asked}) == {"A B": walk.NOBODY_ASKED}           # the person's save was of the last request, not this one
    assert why({"A B": [("Hydro", "A picker.\n" + ASK)]}) == {"A B": walk.NOBODY_ASKED}   # an emergent with no bot group
    assert why({"A B": [("JMyles", "A good picker.\n" + ASK)] + asked}) == {}              # a person saves it: walked
    assert why({"A B": [("Blu", "A picker, and more.\n" + ASK), ("JMyles", "A picker.\n" + ASK)]}) == {}   # a person asked
    assert why({"A B": [("203.0.113.9", "A picker.\n" + ASK)]}) == {"A B": walk.NOBODY_ASKED}                # not registered


def test_what_does_not_make_a_page_unverified():
    for text in ("{{Which picker\n|status=proposed\n|site=Discogs\n|1=\n* x\n}}\n", "{{Show\n|status=proposed\n}}\n",
                 "<!-- <proposed> -->", "<nowiki>{{Bot_proposes|x}}</nowiki>"):
        assert why({"A B": [("JMyles", text + ASK)]}) == {}, text


def test_a_page_in_the_category_by_a_template_goes_by_who_saved_it_last():
    assert why({"A B": [("JMyles", "{{Asks}}"), ("Blu", "{{Asks}}")]}) == {}
    assert why({"A B": [("Blu", "{{Asks}}"), ("JMyles", "{{Asks}}")]}) == {"A B": walk.NOBODY_ASKED}


def test_when_the_wiki_cannot_say_the_page_waits():
    page = {"A B": [("JMyles", ASK)]}
    for part in ("text", "history", "users"):
        assert "didn't answer" in why(page, fail=(part,))["A B"], part
    assert walk.waiting_for_a_person(histories({}), ["Gone Page"]) == {"Gone Page": "the wiki didn't give the page's text"}


def test_a_run_leaves_a_waiting_page_in_the_queue_says_why_and_walks_it_once_it_is_cleared(tmp_path):
    cache, moves = str(tmp_path), []
    asked = [("A B", "2027-01-01T06:00:00Z"), ("C D", "2027-01-01T07:00:00Z")]
    go = lambda waiting: walk.run(cache, asked, lambda t: ([t], {}), [], look=fake_look(1, 0, 0), stamp=lambda: "2027-01-02T09:00:00Z",
                                  swap=lambda title, summary: moves.append(title) or 5, waiting=waiting)
    done, left, report = go(lambda titles: {"A B": walk.NOBODY_ASKED})
    assert (done, left) == (1, 0) and moves == ["C D"] and report[0] == "A B: not walked: " + walk.NOBODY_ASKED
    assert sorted(json.load(open(tmp_path / "walked.json"))) == ["C D"]
    assert json.load(open(tmp_path / walk.WAITING_FILE)) == [{"page": "A B", "requested": "2027-01-01T06:00:00Z", "why": walk.NOBODY_ASKED}]
    asked.pop()                                                        # C D is out of the queue
    done, left, _ = go(lambda titles: {})
    assert done == 1 and moves == ["C D", "A B"] and json.load(open(tmp_path / walk.WAITING_FILE)) == []


def test_a_walk_by_hand_asks_nobody(tmp_path):
    def never(titles):
        raise AssertionError("asked")
    done, _, _ = walk.run(str(tmp_path), [("A B", "2027-01-01T06:00:00Z")], lambda t: ([t], {}), [], look=fake_look(0, 0, 0),
                          by="hand", waiting=never)
    assert done == 1


def test_the_log_lists_what_waits_for_a_person(tmp_path, capsys):
    (tmp_path / walk.WAITING_FILE).write_text(json.dumps([{"page": "A <B>", "requested": "2027-01-01T06:00:00Z", "why": walk.UNVERIFIED}]))
    out = tmp_path / "walked.html"
    assert walk.main(["x", "--cache", str(tmp_path), "--log", str(out)]) == 0
    assert "Waiting for a person" in out.read_text() and "A &lt;B&gt;</a>, asked for 2027-01-01T06:00:00Z: something on the page" in out.read_text()
    (tmp_path / walk.WAITING_FILE).write_text("[]")
    assert walk.main(["x", "--cache", str(tmp_path), "--log", str(out)]) == 0 and "Waiting for a person" not in out.read_text()
