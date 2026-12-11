#!/usr/bin/env python3
"""
Tests for Folkways, the reader of the Smithsonian's Folklife catalog. The record below is the catalog's own
siris_arc_324623 (Ralph Rinzler's tape of a Sunday afternoon at Fincastle), cut down to the fields the reader uses
and to eight of its track lines; every heading and line in it is as the Smithsonian wrote it. No test touches the
network.
"""
import json

import pytest

import connectome_store as S
import folkways as F


def name(label, filed):
    return {"label": label, "content": filed}


def track(line):
    return {"label": "Track information", "content": line}


def record(ident="siris_arc_324623", access="CC0", kind="edanmdm", title=None, **freetext):
    ft = {"name": [name("field worker", "Rinzler, Ralph"), name("performer", "Martin, Benny"),
                   name("performer", "Monroe, Bill 1911-1996"), name("performer", "Wiseman, Mac"),
                   name("performer", "Baker, Kenny 1926-2011"), name("performer", "Rowan, Peter 1942-"),
                   name("performer", "Greene, Richard, violinist"), name("performer", "Smiley, Red 1925-1972"),
                   name("performer", "Osborne Brothers"), name("performer", "Wilson Brothers (Musical group)"),
                   name("Subject", "Stanley, Carter"), name("performer", "Somebody, Unindexed")],
          "notes": [{"label": "Notes", "content": "Recorded in: Fincastle (Va.), United States, Virginia, 1966."},
                    track("101 Traveling Down This Lonesome Road / Benny Martin, Bill Monroe, Mac Wiseman. Guitar,Mandolin,Banjo,Fiddle"),
                    track("103 Molly and Tenbrooks / Bill Monroe, Kenny Baker, Peter Rowan. Guitar,Mandolin,Banjo,Fiddle"),
                    track("107 Somebody Touched Me / Bill Monroe, Osborne Brothers, Clyde Moody. Guitar,Mandolin,Banjo,Fiddle"),
                    track("108 I'm Going Back to Old Kentucky / Bill Monroe. Guitar,Mandolin,Banjo,Fiddle"),
                    track("110 Scotland / Kenny Baker, Richard Greene. Fiddle"),
                    track("111 Love, Please Come Home / Red Smiley. Guitar,Mandolin,Banjo,Fiddle"),
                    track("117 Cumberland Gap / Bill Monroe, Wilson Brothers (Musical group). Guitar,Mandolin,Banjo,Fiddle"),
                    track("118. Tom Joad/Hooverville /")],
          "topic": [{"label": "Topic", "content": "Bluegrass music"}],
          "setName": [{"label": "See more items in", "content": "Ralph Rinzler papers and audiorecordings, 1950-1994 292071"}],
          "identifier": [{"label": "Local number", "content": "FP-RINZ-7RR-0169"}],
          "physicalDescription": [{"label": "Physical description", "content": "1 sound-tape reel : analog ; 7 in"}]}
    ft.update(freetext)
    index = [{"type": "personal_main", "content": c} for c in
             ("Rinzler, Ralph", "Martin, Benny", "Monroe, Bill", "Wiseman, Mac", "Baker, Kenny", "Rowan, Peter",
              "Greene, Richard", "Smiley, Red", "Seeger, Peggy")] + \
            [{"type": "corporate_main", "content": "Osborne Brothers"},
             {"type": "corporate_main", "content": "Wilson Brothers (Musical group)"},
             {"type": "personal_subj", "content": "Stanley, Carter"}, "a bare string, as a few records have"]
    return {"type": kind, "url": f"{kind}:{ident}", "content": {
        "freetext": ft, "indexedStructured": {"name": index},
        "descriptiveNonRepeating": {"metadata_usage": {"access": access} if access else None, "title": {
            "label": "Title", "content": title or "Rinzler Fieldwork: Fincastle Bluegrass Festival- The Story of Bluegrass, Part 3 [sound recording]"}}}}


def test_a_filed_name_is_turned_round_and_nothing_else():
    for filed, as_said in (("Monroe, Bill", "Bill Monroe"), ("Mainer, J. E. (Joseph E.)", "J. E. Mainer"),
                           ("Greene, Richard, violinist", "Richard Greene"), ("Williams, Hank, Jr.", "Hank Williams Jr."),
                           ("Smith, John.", "John Smith"), ("Leadbelly", "Leadbelly"), ("De Castro, Ada", "Ada De Castro"),
                           ("", "")):
        assert F.straight(filed) == as_said


def test_who_played_is_who_the_catalog_labels_so_and_indexes_as_a_person():
    persons, groups = F.people(record())
    assert persons == [("Benny Martin", "Martin, Benny"), ("Bill Monroe", "Monroe, Bill 1911-1996"),
                       ("Mac Wiseman", "Wiseman, Mac"), ("Kenny Baker", "Baker, Kenny 1926-2011"),
                       ("Peter Rowan", "Rowan, Peter 1942-"), ("Richard Greene", "Greene, Richard, violinist"),
                       ("Red Smiley", "Smiley, Red 1925-1972")]          # no field worker, no subject, nobody unindexed
    assert groups == ["Osborne Brothers", "Wilson Brothers"]              # a band is kept, and is no picker
    assert F.people(record(name=[name("artist", "Seeger, Peggy 1935-")])) == ([("Peggy Seeger", "Seeger, Peggy 1935-")], [])


def test_a_track_line_is_its_number_its_title_and_who_it_names():
    r = F.reading(record())
    assert r["tracks"][0] == ("101", "Traveling Down This Lonesome Road", ["Benny Martin", "Bill Monroe", "Mac Wiseman"])
    assert r["tracks"][1] == ("103", "Molly and Tenbrooks", ["Bill Monroe", "Kenny Baker", "Peter Rowan"])
    assert r["tracks"][2] == ("107", "Somebody Touched Me", ["Bill Monroe"])       # Clyde Moody: the record doesn't name him
    assert r["tracks"][5] == ("111", "Love, Please Come Home", ["Red Smiley"])      # a comma in a title is the title's
    assert r["tracks"][7] == ("118", "Tom Joad/Hooverville", [])                    # a slash in one too; nobody named
    assert F.tracks(record(notes=[track("Untitled jam")])) == [("", "Untitled jam", "")]
    assert not F.names("Bill Monroe", "Bill Monroeville Band") and F.names("Bill Monroe", "bill monroe, Kenny Baker")


def test_a_record_reads_as_the_catalog_has_it():
    r = F.reading(record())
    assert r["title"] == "Rinzler Fieldwork: Fincastle Bluegrass Festival- The Story of Bluegrass, Part 3"
    assert r["page"] == "https://www.si.edu/object/siris_arc_324623"
    assert r["date"] == "1966"                                            # no date of its own: the year it was recorded in
    assert F.reading(record(date=[{"label": "Date", "content": "196x"}]))["date"] == "196x"      # its own, as written
    assert F.reading(record(notes=[]))["date"] == ""
    assert (r["formats"], r["numbers"]) == (["1 sound-tape reel : analog ; 7 in"], ["FP-RINZ-7RR-0169"])


def test_credits_say_which_tracks_and_never_what_was_played():
    rows = {r["person"]: r for r in F.credits(record())}
    assert sorted(rows) == ["Benny Martin", "Bill Monroe", "Kenny Baker", "Mac Wiseman", "Peter Rowan", "Red Smiley",
                            "Richard Greene"]
    bill = rows["Bill Monroe"]
    assert bill["scope"] == "track" and [t["position"] for t in bill["tracks"]] == ["101", "103", "107", "108", "117"]
    assert bill["roles"] == [] and bill["excerpt"] == "Monroe, Bill 1911-1996"
    assert (bill["source"], bill["source_kind"], bill["read_by"]) == \
        ("https://www.si.edu/object/siris_arc_324623", "Smithsonian", "folkways.credits")
    t = bill["target"]
    assert (t["kind"], t["id"], t["date"], t["artist"]) == ("record", "folkways:siris_arc_324623", "1966", "")
    assert t["groups"] == ["Osborne Brothers", "Wilson Brothers"] and t["formats"] == ["1 sound-tape reel : analog ; 7 in"]
    # named by the record and by no track line: on the record, and the source doesn't say where
    nowhere = F.credits(record(notes=[]))
    assert {r["scope"] for r in nowhere} == {"release"} and all(r["tracks"] == [] for r in nowhere)


def test_two_are_tied_to_a_track_only_when_one_line_names_both():
    kinds = {(p["a"], p["b"]): p["kind"] for p in S.pairs(F.credits(record()))}
    assert kinds[("Bill Monroe", "Kenny Baker")] == "track"               # Molly and Tenbrooks
    assert kinds[("Kenny Baker", "Richard Greene")] == "track"            # Scotland
    assert kinds[("Bill Monroe", "Red Smiley")] == "record"               # one tape, never one line
    assert kinds[("Mac Wiseman", "Peter Rowan")] == "record"


def test_only_what_the_smithsonian_marks_cc0_is_read():
    for raw in (record(access="Usage conditions apply"), record(access=None),
                record(kind="ead_component"), record(ident="sova-cfch-rinz-ref1")):
        assert F.reading(raw) is None and F.credits(raw) == [] and list(F.records(json.dumps(raw))) == []


def test_only_a_sound_recording_is_read():
    # siris_arc_228418, "Diana Davies photographs, 1963-2004", names Doc Watson and Bill Monroe as performers too
    photos = record(title="Diana Davies photographs, 1963-2004", objectType=[{"label": "Type", "content": "Photographic prints"}])
    assert F.reading(photos) is None and F.credits(photos) == []
    typed = record(title="Atlantic City sounds", objectType=[{"label": "Type", "content": "Musical sound recordings"}])
    assert F.reading(typed)["title"] == "Atlantic City sounds"
    assert F.reading(record(title="Canta para una semilla [sound recording] : homage"))["title"] == "Canta para una semilla : homage"
    assert F.reading(record(title="Last Dollar [sound recording}"))["title"] == "Last Dollar"       # as one record has it


def test_one_record_is_one_file_of_the_dump():
    assert F.where("siris_arc_324623") == "06.txt"
    other = record(ident="siris_arc_1")
    asked = []
    get = lambda url: (asked.append(url), json.dumps(other) + "\nnot json\n" + json.dumps(record()) + "\n")[1]
    assert F.ident_of(F.fetch("siris_arc_324623", get=get)) == "siris_arc_324623"
    assert asked == [F.DUMP + "06.txt"]
    with pytest.raises(LookupError):
        F.fetch("siris_arc_999", get=get)
    with pytest.raises(ValueError):
        F.fetch("../../etc/passwd", get=get)


def test_the_catalog_is_kept_a_file_at_a_time_and_only_who_played(tmp_path):
    nobody = record(ident="siris_arc_2", name=[name("recorder", "Rinzler, Ralph")])
    photos = record(ident="siris_arc_3", title="Diana Davies photographs, 1963-2004")
    served = []
    get = lambda url: (served.append(url), "\n".join(json.dumps(r) for r in (record(), nobody, photos)) if url.endswith("/00.txt") else "")[1]
    ticks = iter(range(1000))
    assert F.keep(str(tmp_path), get=get, budget=3, clock=lambda: next(ticks)) == (2, 254)       # what the seconds allow
    assert F.keep(str(tmp_path), get=get) == (254, 0) and len(served) == 256
    assert F.keep(str(tmp_path), get=get) == (0, 0) and len(served) == 256                       # never fetched twice
    assert [r["id"] for r in F.catalog(str(tmp_path))] == ["siris_arc_324623"]
    assert len(open(tmp_path / "folkways" / "00.jsonl").readlines()) == 1                         # and nothing else kept
    assert [r["id"] for r in F.naming(str(tmp_path), "bill monroe")] == ["siris_arc_324623"]
    assert F.naming(str(tmp_path), "Clyde Moody") == []
    shared, beside = F.with_whom(next(F.catalog(str(tmp_path))), "Kenny Baker")
    assert shared == [("103 Molly and Tenbrooks", ["Bill Monroe", "Peter Rowan"]), ("110 Scotland", ["Richard Greene"])]
    assert beside == ["Benny Martin", "Mac Wiseman", "Red Smiley"]


def test_it_says_who_with_whom_and_which_lines_to_add(tmp_path, capsys):
    (tmp_path / "folkways").mkdir()
    (tmp_path / "folkways" / "06.jsonl").write_text(json.dumps(record()) + "\n")
    cache = ["--cache", str(tmp_path)]
    F.main(["x", "who", "Kenny Baker"] + cache)
    out = capsys.readouterr().out
    assert "Kenny Baker: 1 records" in out and "103 Molly and Tenbrooks: with Bill Monroe, Peter Rowan" in out
    assert "on the same record: Benny Martin, Mac Wiseman, Red Smiley" in out and "https://www.si.edu/object/siris_arc_324623" in out
    F.main(["x", "between", "Bill Monroe", "Peter Rowan"] + cache)
    assert "1 records name both, 1 tracks on 1 of them" in capsys.readouterr().out
    F.main(["x", "sources", "Red Smiley"] + cache)
    assert capsys.readouterr().out == "folkways siris_arc_324623\n"
    F.main(["x", "sources", "--topic", "Bluegrass music"] + cache)
    assert capsys.readouterr().out == "folkways siris_arc_324623\n"
    F.main(["x", "sources", "Nobody Here"] + cache)
    assert capsys.readouterr().out == ""


JPEG = (b"\xff\xd8\xff\xe0\x00\x04JF" + b"\xff\xc0\x00\x11\x08" + (238).to_bytes(2, "big") + (270).to_bytes(2, "big")
        + b"\x03\x01\x22\x00\x02\x11\x01\x03\x11\x01" + b"\xff\xd9")      # a sleeve 270 wide and 238 tall, as its frame header says


def numbered(number, **more):
    return record(identifier=[{"label": "Local number", "content": "FW-ASCH-LP-0001"}, {"label": "Local number", "content": number}], **more)


def test_a_sleeve_is_asked_for_by_the_number_folkways_gives_the_record():
    for number, code in (("Folkways.2426", "FW02426"), ("Smithsonian Folkways.40115", "SFW40115"), ("Monitor.367", "MON00367"),
                         ("Paredon 1010", "PAR01010"), ("Cook.5017", "COOK05017"), ("Rounder.0044", ""), ("Folkways.FOL4", ""),
                         ("Folkways.97/6", "")):
        assert F.album(numbered(number)) == code
    assert F.album(record()) == ""                                        # a field tape has no sleeve
    asked = []
    get = lambda url: (asked.append(url), JPEG)[1]
    assert F.cover(numbered("Folkways.2426"), get=get) == JPEG
    assert asked == ["https://folkways-media.si.edu/images/album_covers/SF270/FW02426.jpg"]
    assert F.cover(record(), get=get) is None and F.cover(numbered("Folkways.2426", access=None), get=get) is None
    assert len(asked) == 1                                                # no number, or not free to read: not asked
    assert F.cover(numbered("Folkways.2426"), get=lambda url: b"<html>Not here</html>") is None      # a page is no picture

    def gone(url):
        raise F.HTTPError(url, 404, "Not Found", None, None)

    def down(url):
        raise F.HTTPError(url, 503, "Busy", None, None)
    assert F.cover(numbered("Folkways.2366"), get=gone) is None           # Folkways has no picture under that number
    with pytest.raises(F.HTTPError):
        F.cover(numbered("Folkways.2366"), get=down)                      # down today is not "none"


def test_a_record_says_where_its_sleeve_is_only_when_we_keep_a_copy(tmp_path, monkeypatch):
    assert "poster" not in F.credits(numbered("Folkways.2426"))[0]["target"]
    assert F.credits(numbered("Folkways.2426"), sleeve={"w": 270, "h": 238, "notes": ""})[0]["target"]["poster"] == \
        "https://pickipedia.xyz/assets/connectome/covers/siris_arc_324623.jpg"
    docs = {"siris_arc_1": numbered("Folkways.2426", ident="siris_arc_1"), "siris_arc_2": numbered("Folkways.2366", ident="siris_arc_2"),
            "siris_arc_3": numbered("Folkways.1", ident="siris_arc_3")}
    monkeypatch.setattr(S.folkways_dumb, "fetch", lambda ident: docs[ident])

    def cover(doc, get=None):
        if F.ident_of(doc) == "siris_arc_3":
            raise OSError("the pictures are down today")
        return JPEG if F.album(doc) == "FW02426" else None
    monkeypatch.setattr(S.folkways_dumb, "cover", cover)
    # Folkways' own site has the first record's sleeve; the second has none there, and its Cover Art release (found
    # by its number) has the front and the back: the striped one (Justin, #connectome, 30 Nov 2026: "do we have the
    # backs? ... Let's get those and show both on cards").
    monkeypatch.setattr(S.folkways_dumb, "mb_by_catno",
                        lambda code, get=S.folkways_dumb.http_get: {"FW02426": "mb-arc-1", "FW02366": "mb-arc-2"}.get(code, ""))

    def caa(mbid, kind, get=S.folkways_dumb.http_bytes):
        return JPEG if (mbid, kind) == ("mb-arc-1", "back") or (mbid, kind) == ("mb-arc-2", "front") else None
    monkeypatch.setattr(S.folkways_dumb, "caa_bytes", caa)
    asked = []
    monkeypatch.setattr(S.folkways_dumb, "http_there", lambda url: (asked.append(url), True)[1])
    raw = tmp_path / "raw"
    got, failed, waiting = S.fetch(str(raw), folkways=list(docs))
    assert (got, waiting) == (2, 0) and failed == ["folkways siris_arc_3: the pictures are down today"]
    assert sorted(p.name for p in (raw / "folkways").iterdir()) == ["siris_arc_1.art", "siris_arc_1.back.jpg", "siris_arc_1.jpg",
                                                                    "siris_arc_1.json", "siris_arc_1.notes", "siris_arc_2.art",
                                                                    "siris_arc_2.jpg", "siris_arc_2.json", "siris_arc_2.notes"]
    assert (raw / "folkways" / "siris_arc_1.jpg").read_bytes() == JPEG          # the record waits for its picture's answer
    notes = "https://folkways-media.si.edu/docs/folkways/artwork/FW02426.pdf"
    assert asked == [notes, "https://folkways-media.si.edu/docs/folkways/artwork/FW02366.pdf"]   # the notes are asked for any record with a picture
    assert (raw / "folkways" / "siris_arc_1.notes").read_text() == notes
    assert json.loads((raw / "folkways" / "siris_arc_1.art").read_text()) == {"art": "folkways", "mbid": "mb-arc-1"}
    assert json.loads((raw / "folkways" / "siris_arc_2.art").read_text()) == {"art": "caa", "mbid": "mb-arc-2"}
    sleeves = {r["target"]["id"]: r["target"].get("sleeve") for r in S.build(str(raw))}
    assert sleeves == {"folkways:siris_arc_1": {"w": 270, "h": 238, "notes": notes, "back": {"w": 270, "h": 238}, "art": "folkways", "mbid": "mb-arc-1"},
                       "folkways:siris_arc_2": {"w": 270, "h": 238, "notes": "https://folkways-media.si.edu/docs/folkways/artwork/FW02366.pdf", "back": None, "art": "caa", "mbid": "mb-arc-2"}}
    posters = {r["target"]["id"]: r["target"].get("poster") for r in S.build(str(raw))}
    assert posters == {"folkways:siris_arc_1": "https://pickipedia.xyz/assets/connectome/covers/siris_arc_1.jpg",
                       "folkways:siris_arc_2": "https://pickipedia.xyz/assets/connectome/covers/siris_arc_2.jpg"}
    db = S.to_sqlite(S.build(str(raw)), str(tmp_path / "c.sqlite"))
    assert db.execute("SELECT poster, sleeve FROM targets ORDER BY id").fetchall() == [
        ("https://pickipedia.xyz/assets/connectome/covers/siris_arc_1.jpg",
         json.dumps({"w": 270, "h": 238, "notes": notes, "back": {"w": 270, "h": 238}, "art": "folkways", "mbid": "mb-arc-1"}, sort_keys=True)),
        ("https://pickipedia.xyz/assets/connectome/covers/siris_arc_2.jpg",
         json.dumps({"w": 270, "h": 238, "notes": "https://folkways-media.si.edu/docs/folkways/artwork/FW02366.pdf", "back": None, "art": "caa", "mbid": "mb-arc-2"}, sort_keys=True))]


def test_a_sleeve_says_its_own_shape_and_where_folkways_notes_are(tmp_path):
    assert F.shape(JPEG) == (270, 238)
    assert F.shape(b"<html>Not here</html>") == (0, 0) and F.shape(b"") == (0, 0) and F.shape(b"\xff\xd8\xff\xd9") == (0, 0)
    asked = []
    there = lambda url: (asked.append(url), url.endswith("FW02426.pdf"))[1]
    assert F.notes(numbered("Folkways.2426"), there=there) == "https://folkways-media.si.edu/docs/folkways/artwork/FW02426.pdf"
    assert F.notes(numbered("Folkways.2366"), there=there) == ""                  # Folkways has no notes under that number
    assert F.notes(record(), there=there) == "" and len(asked) == 2               # no number: not asked
    (tmp_path / "a.json").write_text("{}")
    assert F.kept(str(tmp_path / "a.json")) is None                               # no picture kept
    (tmp_path / "a.jpg").write_bytes(JPEG)
    assert F.kept(str(tmp_path / "a.json")) == {"w": 270, "h": 238, "notes": "", "back": None, "art": "folkways", "mbid": ""}
    (tmp_path / "a.notes").write_text("https://folkways-media.si.edu/docs/folkways/artwork/FW02426.pdf\n")
    assert F.kept(str(tmp_path / "a.json"))["notes"] == "https://folkways-media.si.edu/docs/folkways/artwork/FW02426.pdf"
    (tmp_path / "a.notes").write_text("https://elsewhere.example/x.pdf")
    assert F.kept(str(tmp_path / "a.json"))["notes"] == ""                        # only Folkways' own address is a link
    (tmp_path / "a.jpg").write_bytes(b"not a picture")
    assert F.kept(str(tmp_path / "a.json")) is None                               # a picture that doesn't say its size is not drawn


def test_the_store_takes_a_folkways_line_as_any_other_source(tmp_path, monkeypatch):
    sources = tmp_path / "sources.txt"
    sources.write_text("# a tape\nfolkways siris_arc_324623\ndiscogs 1\n")
    assert S.read_sources(str(sources)) == {"discogs": ["1"], "mb": [], "lma": [], "folkways": ["siris_arc_324623"], "bandcamp": []}
    sources.write_text("folkways 324623\n")
    with pytest.raises(ValueError):
        S.read_sources(str(sources))
    asked = []
    monkeypatch.setattr(S.folkways_dumb, "fetch", lambda ident: (asked.append(ident), record())[1])
    raw = tmp_path / "raw"
    assert S.fetch(str(raw), folkways=["siris_arc_324623"]) == (1, [], 0)
    assert S.fetch(str(raw), folkways=["siris_arc_324623"]) == (0, [], 0) and asked == ["siris_arc_324623"]   # kept: not asked again
    rows = S.build(str(raw))
    assert len(rows) == 7 and {r["source_kind"] for r in rows} == {"Smithsonian"}
    db = S.to_sqlite(rows, str(tmp_path / "c.sqlite"))
    assert db.execute("SELECT title, formats FROM targets").fetchall() == [
        ("Rinzler Fieldwork: Fincastle Bluegrass Festival- The Story of Bluegrass, Part 3", "1 sound-tape reel : analog ; 7 in")]
    assert [r[0] for r in db.execute(S.SAME_TRACK, ("Peter Rowan",))] == ["Bill Monroe", "Kenny Baker"]


def test_covers_keeps_one_picture_a_number_and_marks_the_missing(tmp_path):
    # the kept catalog, as keep() leaves it: two records of one number, one of another, one with no number
    import json as _json
    from urllib.error import HTTPError as _HTTPError
    rec = lambda ident, number: {"url": "edanmdm:" + ident, "content": {"freetext": {"identifier": (
        [{"label": "Label Name and Number", "content": number}] if number else [])}}}
    (tmp_path / "folkways").mkdir()
    (tmp_path / "folkways" / (F.FILES[0][:2] + ".jsonl")).write_text("\n".join(_json.dumps(r) for r in (
        rec("siris_arc_1", "Folkways.2426"), rec("siris_arc_2", "Folkways.2426"), rec("siris_arc_3", "Monitor.367"),
        rec("siris_arc_4", ""))) + "\n")
    asked = []

    def get(url):
        asked.append(url)
        if url.endswith("MON00367.jpg"):
            raise _HTTPError(url, 404, "Not Found", {}, None)
        return b"\xff\xd8\xff picture"
    out = tmp_path / "covers"
    assert F.covers(str(tmp_path), str(out), get=get) == (1, 0)
    assert sorted(asked) == ["https://folkways-media.si.edu/images/album_covers/SF270/FW02426.jpg",
                             "https://folkways-media.si.edu/images/album_covers/SF270/MON00367.jpg"]
    assert (out / "FW02426.jpg").read_bytes() == b"\xff\xd8\xff picture"
    assert (out / "MON00367.none").exists()
    asked.clear()
    assert F.covers(str(tmp_path), str(out), get=get) == (0, 0)       # nothing asked twice
    assert asked == []


def test_covers_leaves_what_the_budget_doesnt_reach_for_the_next_run(tmp_path):
    import json as _json
    (tmp_path / "folkways").mkdir()
    (tmp_path / "folkways" / (F.FILES[0][:2] + ".jsonl")).write_text("\n".join(_json.dumps(
        {"url": "edanmdm:siris_arc_%d" % i, "content": {"freetext": {"identifier": [
            {"label": "Label Name and Number", "content": "Folkways.%d" % i}]}}}) for i in (1, 2, 3)) + "\n")
    ticks = iter([0, 0, 5, 11, 12])
    got = F.covers(str(tmp_path), str(tmp_path / "c"), get=lambda u: b"\xff\xd8\xff", budget=10,
                          clock=lambda: next(ticks))
    assert got == (2, 1)


def test_a_folkways_number_is_looked_up_by_its_labels_letters_however_many():
    """Jenkins, 2 Dec 2026, each of the 20 builds it keeps: "folkways siris_arc_324703: 'FW0'", and another. The label's letters
    were taken as the number's first three characters, so FW02366 asked for a label called FW0 and fell over, and
    the two Folkways albums in the graph never got their sleeves."""
    asked = []

    def get(url):
        asked.append(url)
        hit = {"id": "an-mbid", "date": "1963", "media": [{"format": '12" Vinyl'}],
               "label-info": [{"catalog-number": "FA 2366", "label": {"name": "Folkways Records"}}]}
        return json.dumps({"releases": [hit] if "FA+2366" in url else []})
    assert F.mb_by_catno("FW02366", get=get) == "an-mbid"
    assert any('catno:"FA+2366"' in u for u in asked) and any('catno:"FW+2366"' in u for u in asked)
    asked.clear()
    assert F.mb_by_catno("COOK01234", get=get) == ""                      # four letters: asked for, and nothing found
    assert any('catno:"COOK+1234"' in u for u in asked) and any('catno:"Cook+1234"' in u for u in asked)
    assert F.mb_by_catno("SFW40115", get=get) == "" and F.mb_by_catno("XYZ00001", get=get) == ""
    assert F.mb_by_catno("", get=get) == ""
