"""Tests for bandcamp_archive.py: what is asked and what is taken, the calls to delivery-kid as bytes, what is written
to the wiki, and a request's run from the category to Archived by request, stopped and taken up again.

No network: Bandcamp, delivery-kid and the wiki are handed in. python3 -m pytest -q test_bandcamp_archive.py
(The three calls to delivery-kid were tried against delivery-kid's own routes, run from maybelle-config's
delivery-kid/pinning-service with a folder for IPFS, on 18 Dec 2026: the commit message says how.)
"""
import json
import os

import pytest

import bandcamp_archive as A

PAGE = ("<proposed by=\"Magent\">\n{{Record\n|artist=Justin Myles Holmes\n|license=CC BY-SA 4.0\n"
        "|listen=https://justinholmes.bandcamp.com/album/vowel-sounds\n|via=bandcamp\n}}\n</proposed>\n"
        "== Tracks ==\n{{Record tracks}}\n\n[[Category:Archival on delivery-kid requested]]\n")
SONGS = {
    "Song:Lost": "{{Studio cut\n|record=Vowel Sounds\n|Justin Holmes=guitar\n|Cory Walker=5-string banjo\n}}\n",
    "Song:Gm☕": "{{Studio cut\n|record=Vowel Sounds\n|Justin Holmes=guitar\n}}\n",
    "Song:The Place to Which I'll Return, Someday": "{{Studio cut\n|record=Vowel Sounds\n|Justin Holmes=guitar\n}}\n",
    "Song:Barlow's Jig": ("{{Song\n|also=Barlows, Barlows Jig\n}}\n<proposed by=\"Magent\">\n{{Studio cut\n|record=4masks\n|number=6\n"
                          "|cid=Qm4masks\n|David Grier=guitar\n}}\n{{Studio cut\n|record=Vowel Sounds\n|Cory Walker=5-string banjo\n}}\n</proposed>\n"),
    "Song:August": "{{Studio cut\n|record=4masks\n|number=5\n|cid=QmAugust\n}}\n",
}
CC = "https://creativecommons.org/licenses/by-sa/4.0/"


def manifest(**over):
    tracks = [{"number": 1, "title": "Lost", "cc": True, "arthel_song": "lost"},
              {"number": 2, "title": "return(Place)", "cc": True, "arthel_song": "the-place-to-which-ill-return-someday"},
              {"number": 3, "title": "gm☕", "cc": True, "arthel_song": "gm"},
              {"number": 4, "title": "Barlow's Jig", "cc": True, "arthel_song": "barlows-jig"},
              {"number": 5, "title": "A Tune With No Page", "cc": True}]
    m = {"page": "https://justinholmes.bandcamp.com/album/vowel-sounds", "title": "Vowel Sounds", "artist": "Justin Holmes",
         "released": "09 Sep 2023", "licence": CC, "licence_name": "attribution_share_alike", "least_price": 0.0, "given_away": True,
         "download_page": "https://bandcamp.com/download?x", "read": "2026-12-18T23:00:00Z", "tracks": tracks}
    m.update(over)
    return m


class Wiki:
    """A wiki in a dict: what the archiver reads and writes, with every save kept in order."""
    def __init__(self, pages, may=True):
        self.pages, self.saves, self.talks, self.may, self.asked_tokens = dict(pages), [], [], may, 0

    def get(self, params, post=False):
        if params.get("list") == "categorymembers":
            return {"query": {"categorymembers": [{"title": t, "timestamp": "2026-12-18T23:10:00Z"} for t, x in self.pages.items()
                                                   if ":" not in t and A.ASKED_LINK.search(x)]}}
        if params.get("list") == "embeddedin":
            return {"query": {"embeddedin": [{"title": t} for t, x in self.pages.items() if t.startswith("Song:") and "{{Studio cut" in x]}}
        titles = params["titles"].split("|")
        return {"query": {"pages": [{"title": t, "revisions": [{"revid": 7, "timestamp": "2026-12-18T23:00:00Z",
                                                                "slots": {"main": {"content": self.pages[t]}}}],
                                     "redirects": [{"title": "Song:Gm"}] if t == "Song:Gm☕" else []} if t in self.pages else
                                    {"title": t, "missing": True} for t in titles]}}

    def call(self, params, post=False):
        if params.get("action") == "deliverykidtokens":
            self.asked_tokens += 1
            if not self.may:
                raise RuntimeError("the wiki said permissiondenied")
            return {"deliverykidtokens": {"url": "https://dk.example", "user": "ConnectomeWalk-bot", "timestamp": 1797635000000,
                                          "upload": "u" * 64, "finalize": "f" * 64}}
        return self.get(params, post)

    def login(self):
        pass

    def talk(self, title, heading, text, summary):
        self.talks.append((title, heading, text))
        return 99

    def save(self, title, text, summary, create=False, base=None):
        assert not (create and title in self.pages), "createonly on a page that is there"
        assert create or title in self.pages, "nocreate on a page that is not there"
        self.pages[title] = text
        self.saves.append((title, summary))
        return 100 + len(self.saves)

    def read(self, title):
        return (self.pages[title], 7, "2026-12-18T23:00:00Z") if title in self.pages else (None, None, None)


def kit(tmp_path, wiki, m=None, import_job=True, gone=()):
    """Bandcamp and delivery-kid, stood in for: files of a few bytes, a draft a post, a cid a finalize."""
    m, calls = m or manifest(), []

    def fetch_files(man, folder):
        os.makedirs(folder, exist_ok=True)
        calls.append("fetch")
        paths = []
        for t in man["tracks"]:
            p = os.path.join(folder, f"Justin Holmes - Vowel Sounds - {t['number']:02d} {t['title']}.flac")
            open(p, "wb").write(b"fLaC" + bytes([t["number"]]))
            paths.append(p)
        return paths

    def upload(url, headers, paths):
        assert headers["X-Upload-Token"] == "u" * 64 and headers["X-Upload-User"] == "ConnectomeWalk-bot"
        calls.append("upload")
        n = calls.count("upload")
        return {"draft_id": f"draft-{n}", "commit": "abc123",
                "files": [{"original_filename": os.path.basename(p), "detected_title": "x", "format": "FLAC", "duration_seconds": 60.5,
                           "size_bytes": os.path.getsize(p)} for p in reversed(paths)]}       # in no order of the record's

    def finalize(url, headers, draft_id, body, say=None):
        assert headers["X-Upload-Token"] == "f" * 64
        calls.append("finalize " + draft_id)
        if draft_id in gone:
            raise LookupError("delivery-kid has no such draft")
        assert [t["title"] for t in body["tracks"]] == [t["title"] for t in m["tracks"]] and body["album_title"] == "Vowel Sounds"
        if import_job:
            wiki.pages["Release:QmRecord"] = "title: Justin Holmes - Vowel Sounds\nrelease_type: record\nipfs_cid: QmRecord\n"
        return "QmRecord"

    def album_tracks(url, cid):
        calls.append("tracks")
        return [(i + 1, "x", f"QmTrack{i + 1}") for i in range(len(m["tracks"]))][::-1]

    dk = {"harvest": lambda url, arthel=None: calls.append("harvest") or m, "fetch_files": fetch_files, "tokens": A.tokens,
          "upload": upload, "finalize": finalize, "album_tracks": album_tracks}
    save = wiki.save
    save.__dict__["read"] = wiki.read
    return dk, calls, save


def go(tmp_path, wiki, dk, save, **more):
    return A.run(str(tmp_path), A.requests(wiki.get), wiki.get, save, wiki, dk, stamp=lambda: "2026-12-18T23:30:00Z", say=lambda m: None, **more)


def test_a_request_is_a_record_page_in_the_category_whose_box_gives_its_bandcamp_page():
    wiki = Wiki({"Vowel Sounds": PAGE, "Talk:Vowel Sounds": "[[Category:Archival on delivery-kid requested]]"})
    assert A.requests(wiki.get) == [("Vowel Sounds", "2026-12-18T23:10:00Z")]
    assert A.asked_of(PAGE) == "https://justinholmes.bandcamp.com/album/vowel-sounds"
    assert A.asked_of("{{Record|listen=https://example.org/album/x}}") is None
    assert A.asked_of("<!-- {{Record|listen=https://a.bandcamp.com/album/x}} -->") is None     # a comment is no box
    assert A.asked_of("See https://a.bandcamp.com/album/x in the text") is None                  # nor is a link in passing


def test_only_a_record_given_away_and_licensed_whole_is_taken():
    assert A.may_take(manifest()) == (True, "")
    assert A.may_take(manifest(given_away=False, least_price=7.0))[1].startswith("its page does not give it away")
    mixed = manifest()
    mixed["tracks"][2]["cc"] = False
    assert A.may_take(mixed) == (False, "1 of its 5 tracks state no Creative Commons licence (gm☕)")
    assert A.may_take(manifest(tracks=[]))[0] is False


def test_a_folders_audio_is_one_file_a_track_in_the_records_order(tmp_path):
    for n in ("B - R - 10 Ten.flac", "B - R - 02 Two.flac", "B - R - 01 One 44.flac", "cover.png"):
        open(tmp_path / n, "wb").write(b"x")
    m = {"tracks": [{"number": 1, "title": "One 44"}, {"number": 2, "title": "Two"}, {"number": 10, "title": "Ten"}]}
    assert [os.path.basename(p) for p in A.audio_of(str(tmp_path), m)] == ["B - R - 01 One 44.flac", "B - R - 02 Two.flac", "B - R - 10 Ten.flac"]
    assert A.audio_of(str(tmp_path), {"tracks": m["tracks"][:2]}) is None                # a file more than the record has tracks


def test_the_upload_is_one_multipart_body_whose_length_is_said_before_it_is_sent(tmp_path):
    a, b = tmp_path / "01 gm☕.flac", tmp_path / 'two "quoted".flac'
    a.write_bytes(b"A" * 5)
    b.write_bytes(b"B" * 3_000_000)
    kind, length, blocks = A.multipart([str(a), str(b)])
    body = b"".join(blocks)
    boundary = kind.split("boundary=")[1].encode()
    assert len(body) == length and body.count(b"--" + boundary) == 3 and body.endswith(b"--" + boundary + b"--\r\n")
    assert 'name="files"; filename="01 gm☕.flac"'.encode() in body and b'filename="two %22quoted%22.flac"' in body
    assert b"\r\n\r\nAAAAA\r\n--" in body


def test_server_sent_events_are_read_one_by_one():
    lines = [b"event: progress\r\n", b'data: {"message": "Transcoding"}\r\n', b"\r\n", b": ping\r\n", b"\r\n",
             b"event: complete\r\n", b'data: {"cid": "QmX"}\r\n', b"\r\n"]
    assert list(A.events(lines)) == [("progress", '{"message": "Transcoding"}'), ("complete", '{"cid": "QmX"}')]


def test_a_draft_page_is_written_as_the_deliver_page_writes_it_and_marked_as_the_import_job_reads_it():
    yaml = pytest.importorskip("yaml")
    m = manifest()
    draft = {"draft_id": "d-1", "commit": "abc", "files": [{"original_filename": f"V - 0{t['number']} x.flac", "format": "FLAC",
                                                           "duration_seconds": 61.5, "size_bytes": 9} for t in m["tracks"]]}
    d = yaml.safe_load(A.draft_yaml(draft, m, "ConnectomeWalk-bot", "Vowel Sounds", "2026-12-18T23:30:00Z"))
    assert (d["type"], d["source"], d["album"]["title"], d["album"]["artist"]) == ("record", "bandcamp-archive", "Vowel Sounds", "Justin Holmes")
    assert [t["title"] for t in d["tracks"]] == ["Lost", "return(Place)", "gm☕", "Barlow's Jig", "A Tune With No Page"]
    assert d["license"] == CC and d["license_source"] == m["page"] and "status" not in d
    done = yaml.safe_load(A.draft_yaml(draft, m, "ConnectomeWalk-bot", "Vowel Sounds", "2026-12-18T23:31:00Z", cid="QmRecord"))
    assert (done["status"], done["final_cid"]) == ("finalized", "QmRecord")               # blue-railroad-import's cid_from_draft
    body = A.finalize_body(draft, m)
    assert body["year"] == "2023" and body["tags"] == {"LICENSE": CC} and body["tracks"][1] == {"filename": "V - 02 x.flac", "title": "return(Place)", "tags": None}


def test_a_cut_gets_its_number_and_cid_once_and_only_the_cut_of_that_record():
    text, what = A.with_cid(SONGS["Song:Barlow's Jig"], "Vowel Sounds", 10, "QmNew")
    assert what == "written"
    assert "|record=Vowel Sounds\n|number=10\n|cid=QmNew\n|Cory Walker=5-string banjo" in text
    assert "|record=4masks\n|number=6\n|cid=Qm4masks" in text                               # the other record's cut as it was
    assert A.with_cid(text, "Vowel Sounds", 10, "QmNew") == (text, "has it")
    assert A.with_cid(text, "vowel  sounds", 10, "QmOther") == (text, "has another (QmNew)")   # a person's cid is not written over
    assert A.with_cid(SONGS["Song:August"], "Vowel Sounds", 1, "QmNew") == (SONGS["Song:August"], "no cut")


def test_the_request_turns_into_archived_where_it_stood_and_a_release_gets_its_licence_once():
    new, why = A.turn_category(PAGE)
    assert why is None and new == PAGE.replace("[[Category:Archival on delivery-kid requested]]", "[[Category:Archived by request]]")
    assert A.turn_category(new) == (None, "the category is not in the page's own text")
    assert A.turn_category("<nowiki>[[Category:Archival on delivery-kid requested]]</nowiki>")[0] is None
    rel = "title: X\nrelease_type: record\n"
    licensed = A.with_licence(rel, CC, "https://a.bandcamp.com/album/x")
    assert licensed == rel + f'license: "{CC}"\nlicense_source: "https://a.bandcamp.com/album/x"\n'
    assert A.with_licence(licensed, "other", "y") == licensed and A.with_licence(rel, "", "y") == rel


def test_a_request_goes_from_the_category_to_archived_by_request(tmp_path):
    wiki = Wiki(dict(SONGS, **{"Vowel Sounds": PAGE}))
    dk, calls, save = kit(tmp_path, wiki)
    report = go(tmp_path, wiki, dk, save)
    assert report == ["Vowel Sounds: archived as Release:QmRecord, 5 tracks, 4 on their Song pages"]
    assert calls == ["harvest", "fetch", "upload", "finalize draft-1", "tracks"]
    # the draft page, made once and then marked with the words the import job looks for
    assert [s for s in wiki.saves if s[0] == "ReleaseDraft:draft-1"][1] == ("ReleaseDraft:draft-1", "Finalized: pinned to IPFS as QmRecord")
    assert "status: finalized" in wiki.pages["ReleaseDraft:draft-1"] and 'title: "return(Place)"' in wiki.pages["ReleaseDraft:draft-1"]
    # each song's cut, by Bandcamp's name for the track or arthel's for the song, with the track's own number and cid
    assert "|record=Vowel Sounds\n|number=1\n|cid=QmTrack1\n" in wiki.pages["Song:Lost"]
    assert "|number=2\n|cid=QmTrack2\n" in wiki.pages["Song:The Place to Which I'll Return, Someday"]
    assert "|number=3\n|cid=QmTrack3\n" in wiki.pages["Song:Gm☕"]
    assert "|record=Vowel Sounds\n|number=4\n|cid=QmTrack4\n" in wiki.pages["Song:Barlow's Jig"] and "cid=Qm4masks" in wiki.pages["Song:Barlow's Jig"]
    assert wiki.pages["Song:August"] == SONGS["Song:August"]
    # the record's Release has its licence; the page is out of the queue; the talk page says what was done
    assert wiki.pages["Release:QmRecord"].endswith(f'license: "{CC}"\nlicense_source: "https://justinholmes.bandcamp.com/album/vowel-sounds"\n')
    assert "[[Category:Archived by request]]" in wiki.pages["Vowel Sounds"] and not A.ASKED_LINK.search(wiki.pages["Vowel Sounds"])
    # and links its Release, as [[4masks]] does: Rabbithole knows a track's record by it
    assert "Tracks are here: {{Record release|cid=QmRecord|version=Bandcamp|current=yes}}\n\n== Tracks ==" in wiki.pages["Vowel Sounds"]
    (title, heading, text), = wiki.talks
    assert (title, heading) == ("Vowel Sounds", "Archived on delivery-kid, 2026-12-18")
    assert "* 5. A Tune With No Page: [[Release:QmTrack5]]; no Song page carries a cut of this record for it" in text
    assert "* 3. gm☕: [[Release:QmTrack3]]; [[:Song:Gm☕]]'s cut: written" in text
    assert not [f for f in os.listdir(tmp_path / "archive" / "Vowel_Sounds") if f.endswith(".flac")]     # delivery-kid has them now
    # and a second run does nothing at all
    before = (list(wiki.saves), list(calls))
    assert go(tmp_path, wiki, dk, save) == [] and (wiki.saves, calls) == before


def test_a_login_that_may_not_deliver_fetches_nothing_and_waits(tmp_path):
    wiki = Wiki(dict(SONGS, **{"Vowel Sounds": PAGE}), may=False)
    dk, calls, save = kit(tmp_path, wiki)
    report = go(tmp_path, wiki, dk, save)
    assert report == ["Vowel Sounds: at 'asked', waiting: " + A.NEEDS] and calls == ["harvest"] and wiki.saves == []
    wiki.may = True                                              # the group and the grant given: the next run delivers
    assert go(tmp_path, wiki, dk, save)[0].startswith("Vowel Sounds: archived as Release:QmRecord")


def test_what_is_not_given_away_is_said_and_left(tmp_path):
    wiki = Wiki({"Vowel Sounds": PAGE})
    dk, calls, save = kit(tmp_path, wiki, m=manifest(given_away=False, least_price=7.0))
    assert go(tmp_path, wiki, dk, save) == ["Vowel Sounds: at 'asked', waiting: not taken: its page does not give it away "
                                            "(least price 7.0, or an email asked)"]
    assert calls == ["harvest"] and wiki.asked_tokens == 0 and wiki.saves == []


def test_a_run_stopped_before_the_import_job_is_taken_up_where_it_stood(tmp_path):
    wiki = Wiki(dict(SONGS, **{"Vowel Sounds": PAGE}))
    dk, calls, save = kit(tmp_path, wiki, import_job=False)
    assert go(tmp_path, wiki, dk, save) == ["Vowel Sounds: at 'cut', waiting: the import job has not made Release:QmRecord yet; "
                                            "its licence goes on once it has"]
    assert "|cid=QmTrack1" in wiki.pages["Song:Lost"] and wiki.talks == [] and A.ASKED_LINK.search(wiki.pages["Vowel Sounds"])
    state = json.load(open(tmp_path / "archive" / "archive.json"))["Vowel Sounds"]
    assert state["step"] == "cut" and state["cid"] == "QmRecord"
    wiki.pages["Release:QmRecord"] = "title: X\nrelease_type: record\n"                 # the import job has run
    assert go(tmp_path, wiki, dk, save)[0].startswith("Vowel Sounds: archived as Release:QmRecord")
    assert calls.count("upload") == 1 and calls.count("fetch") == 1 and len(wiki.talks) == 1    # nothing done twice


def test_a_draft_gone_from_delivery_kid_is_uploaded_again_once(tmp_path):
    wiki = Wiki(dict(SONGS, **{"Vowel Sounds": PAGE}))
    dk, calls, save = kit(tmp_path, wiki, gone=("draft-1",))
    assert go(tmp_path, wiki, dk, save)[0].startswith("Vowel Sounds: archived as Release:QmRecord")
    assert calls == ["harvest", "fetch", "upload", "finalize draft-1", "upload", "finalize draft-2", "tracks"]
    assert "status: finalized" in wiki.pages["ReleaseDraft:draft-2"] and "status" not in wiki.pages["ReleaseDraft:draft-1"]


def test_a_cut_that_has_a_cid_of_its_own_is_left_and_said(tmp_path):
    songs = dict(SONGS, **{"Song:Lost": "{{Studio cut\n|record=Vowel Sounds\n|number=1\n|cid=QmByHand\n}}\n"})
    wiki = Wiki(dict(songs, **{"Vowel Sounds": PAGE}))
    dk, calls, save = kit(tmp_path, wiki)
    assert go(tmp_path, wiki, dk, save) == ["Vowel Sounds: archived as Release:QmRecord, 5 tracks, 3 on their Song pages"]
    assert wiki.pages["Song:Lost"] == songs["Song:Lost"] and "[[:Song:Lost]]'s cut: has another (QmByHand)" in wiki.talks[0][2]


def test_looking_says_what_each_request_needs_and_touches_nothing(tmp_path):
    wiki = Wiki({"Vowel Sounds": PAGE, "No Box": "words\n[[Category:Archival on delivery-kid requested]]"}, may=False)
    dk, calls, save = kit(tmp_path, wiki)
    lines = A.look(A.requests(wiki.get), wiki.get, wiki.call, dk)
    assert lines == ["No Box: its {{Record}} box has no listen= a record's page on Bandcamp",
                     f"Vowel Sounds: Justin Holmes - Vowel Sounds, 5 tracks, {CC}; would be taken", A.NEEDS]
    assert calls == ["harvest"] and wiki.saves == [] and not os.path.exists(tmp_path / "archive")


def arthel_dir(tmp_path):
    songs = tmp_path / "arthel" / "src" / "data" / "songs_and_tunes"
    songs.mkdir(parents=True)
    (songs / "lost.yaml").write_text("primary_display_name: Lost\nstudio_versions:\n  0:\n    Vowel Sounds:\n      ensemble:\n"
                                     "        Justin Holmes: [guitar]\n        Cory Walker: [5-string banjo]\n")
    (songs / "gm.yaml").write_text('primary_display_name: "Gm☕"\nstudio_versions:\n  0:\n    Vowel Sounds:\n      ensemble:\n'
                                   "        Harry Clark: [mandolin]\n")
    (songs / "barlows-jig.yaml").write_text("primary_display_name: Barlow's Jig\nstudio_versions:\n  0:\n    4masks:\n      ensemble:\n"
                                            "        David Grier: [guitar]\n")
    return str(songs)


META = "# Recording metadata for {}.\n# Edited via the timeline editor on this page.\n\ntimeline: {{}}\nensemble: {{}}\n"


def test_each_tracks_metadata_gets_arthels_ensemble_for_that_record_and_nothing_else(tmp_path):
    pytest.importorskip("yaml")
    songs = arthel_dir(tmp_path)
    wiki = Wiki(dict(SONGS, **{"Vowel Sounds": PAGE}))
    dk, calls, save = kit(tmp_path, wiki)
    report = go(tmp_path, wiki, dk, save, arthel=songs)
    # no Metadata pages yet: the import job makes them, so step 9 waits and says so
    assert report[1:] == ["Vowel Sounds: ensembles from arthel: 0 written, 2 wait for the import job"]
    for i in range(1, 6):
        wiki.pages[f"Release:QmTrack{i}/Metadata"] = META.format(i)
    wiki.pages["Release:QmTrack3/Metadata"] = META.format(3).replace("ensemble: {}", 'ensemble:\n  "Someone": ["fiddle"]')
    saves = len(wiki.saves)
    assert go(tmp_path, wiki, dk, save, arthel=songs) == ["Vowel Sounds: ensembles from arthel: 1 written"]
    # Lost: arthel's two, every other line as it was; gm's page had its own, left; Barlow's Jig: arthel has it on
    # 4masks only; the tune with no song: nothing
    assert wiki.pages["Release:QmTrack1/Metadata"] == META.format(1).replace(
        "ensemble: {}", 'ensemble:\n  "Justin Holmes": ["guitar"]\n  "Cory Walker": ["5-string banjo"]')
    assert '"Someone"' in wiki.pages["Release:QmTrack3/Metadata"] and "Harry Clark" not in wiki.pages["Release:QmTrack3/Metadata"]
    assert wiki.pages["Release:QmTrack4/Metadata"] == META.format(4) and wiki.pages["Release:QmTrack5/Metadata"] == META.format(5)
    assert [s[0] for s in wiki.saves[saves:]] == ["Release:QmTrack1/Metadata"]
    assert calls.count("upload") == 1                                                   # nothing delivered twice
    assert go(tmp_path, wiki, dk, save, arthel=songs) == [] and len(wiki.saves) == saves + 1    # and then done


def test_a_record_archived_before_step_nine_gets_its_ensembles_at_the_next_run(tmp_path):
    pytest.importorskip("yaml")
    songs = arthel_dir(tmp_path)
    wiki = Wiki(dict(SONGS, **{"Vowel Sounds": PAGE}))
    dk, calls, save = kit(tmp_path, wiki)
    go(tmp_path, wiki, dk, save)                                 # archived with no arthel: as on 19 Dec, 02:51Z
    assert "Vowel Sounds" not in [t for t, _ in A.requests(wiki.get)]
    for i in range(1, 6):
        wiki.pages[f"Release:QmTrack{i}/Metadata"] = META.format(i)
    assert go(tmp_path, wiki, dk, save, arthel=songs) == ["Vowel Sounds: ensembles from arthel: 2 written"]
    assert '"Harry Clark": ["mandolin"]' in wiki.pages["Release:QmTrack3/Metadata"]
    assert calls == ["harvest", "fetch", "upload", "finalize draft-1", "tracks"]          # it is not asked for, nor fetched, again


def test_a_record_page_links_its_release_once():
    once = A.with_release(PAGE, "QmRecord")
    assert once.count("Record release|cid=QmRecord") == 1 and A.with_release(once, "QmRecord") == once
    assert A.with_release("{{Record}}\n", "QmX").endswith("\n\nTracks are here: {{Record release|cid=QmX|version=Bandcamp|current=yes}}\n")
    assert A.with_release("see [[Release:QmX]]", "QmX") == "see [[Release:QmX]]"
