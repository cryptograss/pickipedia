"""
How the sources spell a picker, on the picker's talk page (connectome_spellings.py; Justin, #connectome, 20 Dec 2026,
11:47Z and 12:03Z: "Yeah, go").

    python3 -m pytest -q test_connectome_spellings.py
"""
import json

import connectome_spellings as S
import connectome_walk as walk
from test_connectome_walk import FakeWiki


def credit(person, tape, act="Act", kind="LMA", scope="show", written=None, title=None):
    r = {"person": person, "scope": scope, "source_kind": kind,
         "target": {"id": tape, "kind": "show", "title": title or tape, "date": "2024-01-12", "artist": act}}
    if written:
        r["as_written"] = written
    return r


def stage(tape, *people, act="Act", **kw):
    return [credit(p, tape, act, **kw) for p in people]


# Cory Walker on two nights with Jason Carter and David Grier; the tapes of two more nights spell him Corey; and a
# Corey Walker on a night of another band, with nobody Cory has played with.
CORY = (stage("lma:a", "Cory Walker", "Jason Carter", "David Grier") + stage("lma:b", "Cory Walker", "Jason Carter")
        + stage("lma:c", "Corey Walker", "David Grier", "Reid Stutts") + stage("lma:d", "Corey Walker", "Reid Stutts")
        + stage("lma:e", "Corey Walker", "Somebody Else", act="Other Band"))
GRAPH = {"people": [["Cory Walker", 1, "banjo"], ["Jason Carter", 1, "fiddle"], ["David Grier", 1, "guitar"],
                    ["Reid Stutts", 0, ""], ["Somebody Else", 0, ""], ["Corey Walker", 0, ""]]}


def redirected(graph, page, other):
    """names.json and graph.json as the card's build makes them once the wiki has a redirect from other to page."""
    names = {p[0]: [p[0]] for p in graph["people"]}
    names[page] = sorted([page, other])
    del names[other]
    return names, {"people": [p for p in graph["people"] if p[0] != other]}


def test_each_spelling_is_its_pickers_and_says_how_it_was_joined():
    back = {"Corey Walker": "Cory Walker", "Max Flansburg": "Max Flansburg", "Jeff White (Pearl)": "Jeff White (Pearl)"}
    rows = CORY + [credit("Max Flansburg", "lma:f", written="Max Flansburgh"), credit("Jeff White (Pearl)", "arthel:p", written="Jeff White"),
                   credit("cory walker", "lma:g"), credit("Cory Walker", "lma:h", scope="writer")]
    back["cory walker"] = "Cory Walker"
    of, on = S.gather(rows, back)
    assert {w: sp["how"] for w, sp in of["Cory Walker"].items()} == {"Cory Walker": "own", "Corey Walker": "redirect", "cory walker": "letters"}
    assert of["Max Flansburg"]["Max Flansburgh"]["how"] == "also spelled"
    assert of["Jeff White (Pearl)"]["Jeff White"]["how"] == "told apart"
    assert "lma:h" not in on                                        # a writer's credit puts nobody on the stage
    assert sorted(of["Cory Walker"]["Corey Walker"]["music"]) == ["lma:c", "lma:d", "lma:e"]


def test_a_piece_apart_from_the_pickers_music_is_flagged_and_one_naming_nobody_else_is_not():
    names, graph = redirected(GRAPH, "Cory Walker", "Corey Walker")
    rows = CORY + [credit("Corey Walker", "lma:solo")]               # a tape whose notes name him alone
    words, ask = S.sections(rows, names, graph)["Cory Walker"]
    assert ask and "[[Category:Spellings to look at]]" in words
    line = [x for x in words.split("\n") if x.startswith("* Corey Walker")][0]
    assert "by a redirect to this page: 4 pieces of music" in line
    assert "'''1 shares nobody with the rest of this picker's music''', and may be another Corey Walker" in line
    assert line.split("may be another Corey Walker: ")[1] == "[https://archive.org/details/e lma:e (2024-01-12)]."


def test_a_cluster_of_another_bands_tapes_does_not_vouch_for_itself():
    names, graph = redirected(GRAPH, "Cory Walker", "Corey Walker")
    rows = CORY + stage("lma:e2", "Corey Walker", "Somebody Else", act="Other Band") + stage("lma:e3", "Corey Walker", "Somebody Else", act="Other Band")
    of, on = S.gather(rows, S.graph_names(names), S.pickers_of(graph))
    assert S.apart("Cory Walker", of["Cory Walker"], on) == {"lma:e", "lma:e2", "lma:e3"}


def test_a_join_whose_music_all_hangs_together_is_said_and_asks_nothing():
    names, graph = redirected(GRAPH, "Cory Walker", "Corey Walker")
    words, ask = S.sections(CORY[:-3], names, graph)["Cory Walker"]
    assert not ask and "Category:" not in words
    assert "* Corey Walker, by a redirect to this page: 2 pieces of music" in words
    assert "every one shares someone with the rest of this picker's music." in words


def test_look_alikes_go_on_the_talk_page_of_whichever_has_a_page_with_the_bandmates_in_common():
    rows = (stage("lma:1", "Alan Bartram", "Del McCoury", "Jason Carter", "The Travelin' McCourys", act="Del McCoury Band")
            + stage("lma:2", "Allen Bartram", "Del McCoury", act="Del McCoury Band")
            + stage("lma:3", "Allen Bartram", "The Travelin' McCourys", act="Del McCoury Band"))
    graph = {"people": [["Alan Bartram", 0, ""], ["Allen Bartram", 1, ""], ["Del McCoury", 1, ""], ["Jason Carter", 1, ""]]}
    names = {p[0]: [p[0]] for p in graph["people"]}
    found = S.sections(rows, names, graph)
    assert list(found) == ["Allen Bartram"]                         # the one with a page; a band is nobody's bandmate
    words, ask = found["Allen Bartram"]
    assert ask and "* [[Alan Bartram]]: 1 piece of music" in words and "1 bandmate in common: Del McCoury." in words
    # where neither has a page, the most-taped one's talk page, made before the page is
    graph["people"][1][1] = 0
    assert list(S.sections(rows, names, graph)) == ["Allen Bartram"]
    # two on one stage are two pickers, and no question
    assert S.sections(rows + stage("lma:4", "Alan Bartram", "Allen Bartram", act="Del McCoury Band"), names, graph) == {}


def test_every_word_a_source_gave_is_inert():
    rows = stage("lma:x", "Bob '''Bold''' [[Link]]", "Jason Carter", act="A") + stage("lma:y", "Bob '''Bold''' [[Lynk]]", "Jason Carter", act="A")
    graph = {"people": [["Bob '''Bold''' [[Link]]", 1, ""], ["Bob '''Bold''' [[Lynk]]", 0, ""], ["Jason Carter", 1, ""]]}
    rows[0]["target"]["title"] = "{{Delete}} night"
    words, _ = S.sections(rows, {p[0]: [p[0]] for p in graph["people"]}, graph)["Bob '''Bold''' [[Link]]"]
    body = words.split("\n", 1)[1]
    assert "'''Bold'''" not in body.replace("'''May be the same picker.'''", "") and "[[Lynk]]" not in body and "{{Delete}}" not in body


def test_the_section_goes_between_its_marks_and_everything_else_stays():
    new = S.with_section("", "Words.")
    assert new == "== Spellings ==\n<!-- spellings -->\nWords.\n<!-- /spellings -->\n"
    old = "== Verification ==\nA claim.\n"
    new = S.with_section(old, "Words.")
    assert new.startswith(old) and new.endswith("== Spellings ==\n<!-- spellings -->\nWords.\n<!-- /spellings -->\n")
    replied = new + ":Those are all him, he told me. ~~~~\n"
    again = S.with_section(replied, "Other words.")
    assert again == replied.replace("Words.", "Other words.")      # a person's reply under it stays
    assert S.with_section(again, "Other words.") is None             # said already: nothing to save


def test_a_run_writes_what_changed_ten_at_the_most_and_says_once_where_nothing_is_left():
    found = {f"P{i:02}": (f"words {i}", True) for i in range(12)}
    state, wrote = {}, []
    write = lambda t, w: wrote.append(t) or 7
    assert S.run(found, state, write, lambda: "2026-12-20T12:00:00Z")[:2] == (10, 2)
    assert wrote == [f"P{i:02}" for i in range(10)]
    S.run(found, state, write, lambda: "2026-12-20T12:05:00Z")
    assert wrote[10:] == ["P10", "P11"]
    assert S.run(found, state, write, lambda: "2026-12-20T12:10:00Z")[:2] == (0, 0)   # nothing changed: nothing asked
    del found["P03"]
    S.run(found, state, lambda t, w: wrote.append((t, w)) or 8, lambda: "2026-12-20T12:15:00Z")
    assert wrote[-1] == ("P03", S.NOTHING)
    assert S.run(found, state, write, lambda: "2026-12-20T12:20:00Z")[:2] == (0, 0)   # said once


def test_a_refusal_waits_and_coming_too_fast_stops_the_run():
    found = {"A": ("a", True), "B": ("b", True), "C": ("c", True)}
    state, asked = {}, []

    def write(t, w):
        asked.append(t)
        raise RuntimeError("the wiki said ratelimited")
    full = {"now": False}
    S.run(found, state, walk.the_wiki_is_full(write, full), lambda: "2026-12-20T12:00:00Z")
    assert asked == ["A"] and all(state[t]["wanted"] for t in "ABC")   # after the first, nothing more is asked
    asked.clear()
    S.run(found, state, lambda t, w: asked.append(t) or 1, lambda: "2026-12-20T12:05:00Z")
    assert asked == ["A", "B", "C"]                                    # too fast: tried again at the next run
    state["A"] = {"wanted": {"note": "the wiki said protectedpage", "tried": "2026-12-20T12:05:00Z"}}
    found["A"] = ("a2", True)
    asked.clear()
    S.run(found, state, lambda t, w: asked.append(t) or 1, lambda: "2026-12-20T12:10:00Z")
    assert asked == []                                                 # another refusal waits RETRY_AFTER


def test_the_editor_rewrites_a_page_against_the_revision_it_read_and_makes_one_that_is_not_there():
    wiki = FakeWiki()
    wiki.text = "== Verification ==\nA claim.\n"
    edit = walk.wiki_editor("https://wiki.example/", "Blu@walk", "s3cret", opener=wiki)
    write = S.talk_writer(edit)
    assert write("Cory Walker", "Words.") == 18201
    q = [q for m, q in wiki.calls if q["action"] == "edit"][-1]
    assert q["title"] == "Talk:Cory Walker" and q["text"].endswith("<!-- /spellings -->\n") and q["text"].startswith("== Verification ==")
    assert (q["baserevid"], q["basetimestamp"], q["nocreate"], q["bot"]) == ("41", "2026-11-20T05:00:00Z", "1", "1") and "createonly" not in q
    wiki.text = None
    assert write("Alan Bartram", "Words.") == 18201
    q = [q for m, q in wiki.calls if q["action"] == "edit"][-1]
    assert q["createonly"] == "1" and "nocreate" not in q and "baserevid" not in q
    wiki.text = "== Spellings ==\n<!-- spellings -->\nWords.\n<!-- /spellings -->\n"
    n = len([q for m, q in wiki.calls if q["action"] == "edit"])
    assert write("Cory Walker", "Words.") is None and len([q for m, q in wiki.calls if q["action"] == "edit"]) == n


def test_without_a_login_it_says_what_it_would_write_and_writes_nothing(tmp_path, capsys, monkeypatch):
    monkeypatch.delenv(walk.BOT_USER, raising=False)
    names, graph = redirected(GRAPH, "Cory Walker", "Corey Walker")
    (tmp_path / "c.jsonl").write_text("".join(json.dumps(r) + "\n" for r in CORY))
    (tmp_path / "names.json").write_text(json.dumps(names))
    (tmp_path / "graph.json").write_text(json.dumps(graph))
    assert S.main(["x", "--credits", str(tmp_path / "c.jsonl"), "--names", str(tmp_path / "names.json"),
                   "--graph", str(tmp_path / "graph.json"), "--cache", str(tmp_path)]) == 0
    said = capsys.readouterr().out
    assert "Spellings: 1 pickers have something to say (0 of them with no page yet), 1 of them a question for a person" in said
    assert "no login; 1 talk pages would be written\n  Cory Walker" in said and not (tmp_path / S.STATE).exists()
