"""Album art: which records want a cover, from which page, at which size (Justin, #ramp, 12 Dec 2026, 02:12Z)."""
import json

import album_art as A

LD = '<script type="application/ld+json">%s</script>'
VOWEL = "https://justinholmes.bandcamp.com/album/vowel-sounds"
NANNY = "https://justinholmes.bandcamp.com/album/nanny-state-fiddler-single"


def a_page(picture="https://f4.bcbits.com/img/a0164170152_10.jpg", licence="https://creativecommons.org/licenses/by-sa/4.0/"):
    d = {"@type": "MusicAlbum", "name": "A Record", "image": picture, "byArtist": {"name": "Somebody"}}
    rights = f'<div id="license" class="info license"><a href="{licence}">some rights reserved</a></div>' if licence else ""
    return LD % json.dumps(d) + rights


OURS = A.our_pages([f"bandcamp {VOWEL} arthel:vowel sounds", f"bandcamp {NANNY} arthel:nanny state fiddler",
                    "bandcamp https://thesteelwheels.bandcamp.com/album/sideways discogs:29959405", "discogs 1", ""])


def test_a_record_box_is_read_and_a_page_without_one_is_none():
    box = A.record_box("<proposed by=\"Magent\">\n{{Record\n|artist=Justin Myles Holmes\n|license=CC BY-SA 4.0\n|listen=" + VOWEL + "\n|via=bandcamp\n}}\n</proposed>")
    assert box == {"artist": "Justin Myles Holmes", "license": "CC BY-SA 4.0", "listen": VOWEL, "via": "bandcamp"}
    assert A.record_box("{{MusicianInfo|name=Nobody}}") is None
    assert A.record_box("{{Record}}") == {}


def test_only_our_own_records_have_a_page_in_the_sources_file_and_a_source_is_never_guessed():
    assert OURS == {"vowelsounds": VOWEL, "nannystatefiddler": NANNY}          # a Discogs record's line gives none
    assert A.source_for("Vowel Sounds", {"listen": VOWEL, "via": "bandcamp"}, {}) == (VOWEL, "the record's box")
    assert A.source_for("Nanny State Fiddler", {"license": "CC BY-SA 4.0"}, OURS) == (NANNY, "connectome_sources.txt")
    assert A.source_for("Vowel Sounds (Justin Holmes record)", {}, OURS)[0] == VOWEL      # the page's own name, as shown
    assert A.source_for("Flame Keeper (Michael Cleveland album)", {}, OURS) == ("", "")
    # a listen= that is not the record's own Bandcamp page is no source: another host, or a band's front page
    assert A.source_for("X", {"listen": "https://example.org/x", "via": "bandcamp"}, {}) == ("", "")
    assert A.source_for("X", {"listen": "https://somebody.bandcamp.com/", "via": "bandcamp"}, {}) == ("", "")
    assert A.source_for("X", {"listen": VOWEL, "via": "archive.org"}, {}) == ("", "")


def test_the_licence_the_page_states_chooses_the_size_and_a_cover_is_never_one_cut_square():
    assert A.free({"license": "CC BY-SA 4.0"}) and A.free({"license": "CC0"}) and A.free({"license": "public domain"})
    assert not A.free({"license": "all rights reserved"}) and not A.free({}) and not A.free({"license": "ccc"})
    art = "https://f4.bcbits.com/img/a0164170152_10.jpg"
    assert A.sized(art, True) == "https://f4.bcbits.com/img/a0164170152_0.jpg"            # as uploaded
    assert A.sized(art, False) == "https://f4.bcbits.com/img/a0164170152_20.jpg"          # 1024 on its long side
    assert A.sized(art.replace("_10", "_16"), False).endswith("_20.jpg")                  # whatever size the page named
    assert A.sized("https://example.org/cover_10.jpg", True) == "" and A.sized("", True) == ""


def test_the_plan_lists_each_record_wanting_art_and_leaves_one_that_has_it():
    pages = {
        "Vowel Sounds": "{{Record\n|artist=Justin Myles Holmes\n|license=CC BY-SA 4.0\n|listen=" + VOWEL + "\n|via=bandcamp\n}}",
        "Nanny State Fiddler": "{{Record\n|artist=Justin Myles Holmes\n|license=CC BY-SA 4.0\n}}",
        "Sold Record": "{{Record\n|artist=Somebody\n|listen=https://somebody.bandcamp.com/album/sold\n|via=bandcamp\n}}",
        "4masks": "{{Record\n|artist=Justin Myles Holmes\n|license=CC BY-SA 4.0\n|art=Four-masks-temp.png\n}}",
        "Flame Keeper (Michael Cleveland album)": "{{Record\n|artist=Michael Cleveland\n}}",
        "Kyle Tuttle": "{{MusicianInfo}}",
    }
    asked = []

    def get(url):
        asked.append(url)
        return a_page(licence="" if "sold" in url else "https://creativecommons.org/licenses/by-sa/4.0/")

    got = {e["record"]: e for e in A.plan(pages, OURS, get)}
    assert sorted(got) == ["Flame Keeper (Michael Cleveland album)", "Nanny State Fiddler", "Sold Record", "Vowel Sounds"]
    assert sorted(asked) == sorted([VOWEL, NANNY, "https://somebody.bandcamp.com/album/sold"])     # nothing asked for 4masks
    assert got["Flame Keeper (Michael Cleveland album)"] == {"record": "Flame Keeper (Michael Cleveland album)", "why": "no known source"}
    v = got["Vowel Sounds"]
    assert (v["whole"], v["picture"], v["known"]) == (True, "https://f4.bcbits.com/img/a0164170152_0.jpg", "the record's box")
    # a cover kept whole says whose it is and under which licence, in the box's own words
    assert v["file_text"] == ("{{Album art|record=Vowel Sounds|by=[[Justin Myles Holmes]]|licence=[https://creativecommons.org/licenses/by-sa/4.0/ CC BY-SA 4.0]|source=[" + VOWEL + " the record's own Bandcamp page], which says of the "
                              "record: https://creativecommons.org/licenses/by-sa/4.0/; the file as uploaded there}}")
    s = got["Sold Record"]                           # no licence on its page here: the fair-use size, whatever Bandcamp says
    assert (s["whole"], s["picture"]) == (False, "https://f4.bcbits.com/img/a0164170152_20.jpg")
    assert s["file_text"].endswith("; a copy 1024 on its long side}}")
    assert "|licence=" not in s["file_text"] and "|by=" not in s["file_text"]            # a fair-use copy claims no licence


def test_a_licence_is_linked_to_its_deed_only_from_its_own_name():
    assert A.licence_said("CC BY-NC-ND 4.0") == "[https://creativecommons.org/licenses/by-nc-nd/4.0/ CC BY-NC-ND 4.0]"
    assert A.licence_said("cc-by 3.0") == "[https://creativecommons.org/licenses/by/3.0/ cc-by 3.0]"
    assert A.licence_said("CC0 1.0") == "[https://creativecommons.org/publicdomain/zero/1.0/ CC0 1.0]"
    assert A.licence_said("Public domain") == "Public domain" and A.licence_said("") == "" and A.licence_said(None) == ""


def test_a_page_that_is_down_or_shows_no_cover_is_said_and_nothing_is_made_up():
    pages = {"Vowel Sounds": "{{Record|listen=" + VOWEL + "|via=bandcamp}}"}
    down = A.plan(pages, {}, lambda url: (_ for _ in ()).throw(OSError("no answer")))
    assert down == [{"record": "Vowel Sounds", "page": VOWEL, "why": "not read: no answer"}]
    assert A.plan(pages, {}, lambda url: a_page(picture=""))[0]["why"] == "its page shows no cover"
    assert A.plan(pages, {}, lambda url: "<html>a band's front page</html>")[0]["why"].startswith("not read: ")


def test_a_fetched_cover_is_named_for_its_record_and_for_what_the_file_is(tmp_path):
    entry = {"record": "Best of New Grass Revival (New Grass Revival album)", "picture": "https://f4.bcbits.com/img/a1_0.jpg"}
    got = A.fetch(entry, str(tmp_path), get=lambda url: b"\x89PNG\r\n\x1a\n....")        # a .jpg address, a PNG inside
    assert got["file"] == "Best of New Grass Revival album art.png" and got["art"] == "|art=Best of New Grass Revival album art.png"
    assert (tmp_path / got["file"]).read_bytes().startswith(b"\x89PNG") and got["bytes"] == 12
    assert A.fetch(entry, str(tmp_path), get=lambda url: b"<html>no")["why"] == "what came back is no picture"
    assert A.fetch(entry, str(tmp_path), get=lambda url: b"\xff\xd8\xff\xe0")["file"].endswith(".jpg")


BOX = "<proposed by=\"Magent\">\n{{Record\n|artist=Justin Myles Holmes\n|license=CC BY-SA 4.0\n}}\n</proposed>\n\nA record.\n"


def test_the_box_gains_one_line_that_begins_with_a_pipe_and_nothing_else_changes():
    text, why = A.with_art(BOX, "Vowel Sounds album art.png")
    assert why == "" and text == BOX.replace("|license=CC BY-SA 4.0\n", "|license=CC BY-SA 4.0\n|art=Vowel Sounds album art.png\n")
    filled, _ = A.with_art("{{Record\n|artist = X\n|art    =\n|license=\n}}\nWords.", "X album art.jpg")       # an empty art= line is filled
    assert filled == "{{Record\n|artist = X\n|art    =X album art.jpg\n|license=\n}}\nWords."
    assert A.with_art("{{Record|artist=X}}\nWords.", "X album art.jpg") == (None, "its box is not written a part a line, so the art line waits for a person")
    assert A.with_art("{{DISPLAYTITLE:Flame Keeper}}{{Record\n|artist = Michael Cleveland\n}}\n", "F album art.jpg")[0] == (
        "{{DISPLAYTITLE:Flame Keeper}}{{Record\n|artist = Michael Cleveland\n|art=F album art.jpg\n}}\n")
    assert A.with_art(text, "Another.png") == (None, "its box names a cover already")
    assert A.with_art("No box here.", "X.png") == (None, "the page has no Record box")


def test_a_file_name_has_nothing_the_wiki_refuses_in_a_name():
    assert A.file_title("Will the Circle Be Unbroken: Volume Two (album)", "jpg") == "Will the Circle Be Unbroken- Volume Two album art.jpg"
    assert A.file_title("AC/DC [live] #1", "png") == "AC-DC -live- -1 album art.png"


class Wiki:
    """A wiki that answers as MediaWiki does, for put: which files it has (name -> sha1), its pages, what it was sent."""
    def __init__(self, files=None, pages=None, upload=None, age="2026-12-12T02:00:00Z", rights=("edit", "upload")):
        self.files, self.pages, self.sent, self.logins, self.rights = dict(files or {}), dict(pages or {}), [], 0, list(rights)
        self.upload, self.age, self.api = upload or {"upload": {"result": "Success"}}, age, "https://wiki.example/api.php"
        self.opener = self

    def login(self):
        self.logins += 1

    def call(self, q, post=False):
        self.sent.append(q)
        if q.get("prop") == "imageinfo":
            name = q["titles"][len("File:"):]
            return {"query": {"pages": [{"imageinfo": [{"sha1": self.files[name]}]} if name in self.files else {"missing": True}]}}
        if q.get("meta") == "userinfo":
            return {"query": {"userinfo": {"name": "ConnectomeWalk-bot", "rights": self.rights}}}
        if q.get("meta") == "tokens":
            return {"query": {"tokens": {"csrftoken": "t+\\"}}}
        if q.get("prop") == "revisions":
            text = self.pages.get(q["titles"])
            revs = [{"revid": 7, "timestamp": self.age, "slots": {"main": {"content": text}}}] if text is not None else []
            return {"curtimestamp": "2026-12-12T02:10:00Z", "query": {"pages": [{"revisions": revs}]}}
        if q.get("action") == "edit":
            self.pages[q["title"]] = q["text"]
            return {"edit": {"result": "Success", "newrevid": 8}}
        raise AssertionError(q)

    def open(self, request, timeout=None):                  # the upload: a form with the file in it
        import io
        self.sent.append({"action": "upload", "body": request.data, "kind": request.get_header("Content-type")})
        return io.BytesIO(json.dumps(self.upload).encode())


PNG = b"\x89PNG\r\n\x1a\n...."
ENTRY = {"record": "Vowel Sounds", "page": VOWEL, "file": "Vowel Sounds album art.png", "whole": True, "bytes": len(PNG),
         "file_text": "{{Album art|record=Vowel Sounds|source=x}}"}


def test_a_cover_is_uploaded_with_its_page_text_and_the_box_gains_its_line():
    wiki = Wiki(pages={"Vowel Sounds": BOX})
    got = A.put(wiki, ENTRY, PNG)
    assert (got["uploaded"], got["art_rev"], got.get("why")) == (True, 8, None) and wiki.logins == 1
    form = next(q for q in wiki.sent if q.get("action") == "upload")
    assert form["kind"].startswith("multipart/form-data; boundary=") and PNG in form["body"]
    assert b'name="filename"\r\n\r\nVowel Sounds album art.png\r\n' in form["body"] and b"{{Album art|record=Vowel Sounds|source=x}}" in form["body"]
    assert b'name="ignorewarnings"' not in form["body"]                                 # the wiki's warnings are never waved through
    assert wiki.pages["Vowel Sounds"] == A.with_art(BOX, "Vowel Sounds album art.png")[0]
    edit = wiki.sent[-1]
    assert (edit["baserevid"], edit["nocreate"], edit["summary"]) == (7, "1", "Album art (Artificial Dumb): its cover, File:Vowel Sounds album art.png")


def test_a_file_already_on_the_wiki_is_never_replaced():
    import hashlib
    same = Wiki(files={"Vowel Sounds album art.png": hashlib.sha1(PNG).hexdigest()}, pages={"Vowel Sounds": BOX})
    got = A.put(same, ENTRY, PNG)                      # the same picture: used as it is, and the line still goes in
    assert got["uploaded"] == "the wiki had it" and got["art_rev"] == 8 and not [q for q in same.sent if q.get("action") == "upload"]
    other = Wiki(files={"Vowel Sounds album art.png": "0" * 40}, pages={"Vowel Sounds": BOX})
    assert A.put(other, ENTRY, PNG)["why"] == "the wiki has another picture under that name"
    assert other.pages["Vowel Sounds"] == BOX and len(other.sent) == 1


def test_what_the_wiki_refuses_is_said_in_its_own_word_and_the_page_is_left():
    refused = Wiki(pages={"Vowel Sounds": BOX}, upload={"error": {"code": "permissiondenied", "info": "..."}})
    assert A.put(refused, ENTRY, PNG)["why"] == "the wiki said permissiondenied" and refused.pages["Vowel Sounds"] == BOX
    warned = Wiki(pages={"Vowel Sounds": BOX}, upload={"upload": {"result": "Warning", "warnings": {"duplicate": ["Other.png"]}}})
    assert A.put(warned, ENTRY, PNG)["why"] == "the wiki would not take the file (duplicate)" and warned.pages["Vowel Sounds"] == BOX
    one_line = Wiki(pages={"Vowel Sounds": "{{Record|artist=X}}"})                       # the file goes up; the line waits
    got = A.put(one_line, ENTRY, PNG)
    assert got["uploaded"] is True and got["why"].startswith("its box is not written a part a line") and one_line.pages["Vowel Sounds"] == "{{Record|artist=X}}"
    slept = []
    young = Wiki(pages={"Vowel Sounds": BOX}, age="2026-12-12T02:10:00Z")                # edited this very second, twice over
    assert A.put(young, ENTRY, PNG, sleep=slept.append)["why"] == "the page was edited a moment ago, and again; the art line waits"
    assert slept == [2.5] and young.pages["Vowel Sounds"] == BOX


def test_a_run_gathers_what_is_due_and_keeps_when_it_could_not_finish():
    pages = {"Vowel Sounds": "{{Record\n|artist=Justin Myles Holmes\n|license=CC BY-SA 4.0\n|listen=" + VOWEL + "\n|via=bandcamp\n}}",
             "Nanny State Fiddler": "{{Record\n|license=CC BY-SA 4.0\n}}", "4masks": "{{Record\n|art=Four-masks-temp.png\n}}",
             "Flame Keeper (Michael Cleveland album)": "{{Record\n|artist = Michael Cleveland\n}}", "Kyle Tuttle": "{{MusicianInfo}}"}
    asked = []
    page = lambda url: asked.append(url) or a_page()
    # no login: what wants art is listed, and nothing is asked of anybody
    cache = {"4masks": {"at": 1, "why": "old"}}
    said = {e["record"]: e["why"] for e in A.gather(pages, OURS, cache, None, get_page=page, get_picture=lambda u: PNG)}
    assert said == {"Flame Keeper (Michael Cleveland album)": "no known source", "Nanny State Fiddler": "no login, so nothing fetched",
                    "Vowel Sounds": "no login, so nothing fetched"} and asked == [] and cache == {}        # 4masks has its cover: forgotten
    # a login whose bot password may not upload: asked once, before anything is fetched, and nothing kept, so a
    # grant given is used at the next run
    wiki = Wiki(pages=pages, rights=("edit",))
    said = {e["record"]: e["why"] for e in A.gather(pages, OURS, cache, wiki, get_page=page, get_picture=lambda u: PNG)}
    assert said["Vowel Sounds"] == said["Nanny State Fiddler"] == A.NO_UPLOAD and asked == [] and cache == {}
    assert len([q for q in wiki.sent if q.get("meta") == "userinfo"]) == 1
    # a login the wiki refuses all the same: said in its own word, kept, and not tried again within the day
    wiki = Wiki(pages=pages, upload={"error": {"code": "permissiondenied"}})
    got = {e["record"]: e for e in A.gather(pages, OURS, cache, wiki, get_page=page, get_picture=lambda u: PNG, clock=lambda: 1000)}
    assert got["Vowel Sounds"]["why"] == "the wiki said permissiondenied" and sorted(asked) == sorted([VOWEL, NANNY])
    assert cache == {t: {"at": 1000, "why": "the wiki said permissiondenied"} for t in ("Vowel Sounds", "Nanny State Fiddler")}
    again = {e["record"]: e["why"] for e in A.gather(pages, OURS, cache, wiki, get_page=page, get_picture=lambda u: PNG, clock=lambda: 1000 + A.RETRY - 1)}
    assert again["Vowel Sounds"] == "tried within the day: the wiki said permissiondenied" and len(asked) == 2
    # a day on, with a login that may: both go up, their boxes gain the line, and nothing is left to remember
    wiki = Wiki(pages=pages)
    done = {e["record"]: e for e in A.gather(pages, OURS, cache, wiki, get_page=page, get_picture=lambda u: PNG, clock=lambda: 1000 + A.RETRY)}
    assert done["Vowel Sounds"]["art_rev"] == 8 and "|art=Vowel Sounds album art.png\n}}" in wiki.pages["Vowel Sounds"]
    assert "|art=Nanny State Fiddler album art.png\n}}" in wiki.pages["Nanny State Fiddler"]
    assert A.gather(wiki.pages, OURS, cache, wiki, get_page=page, get_picture=lambda u: PNG)[0]["record"].startswith("Flame Keeper") and cache == {}
    # a box all on one line cannot take the line: said before anything is fetched, and nothing kept
    flat, before = {"Vowel Sounds": "{{Record|listen=" + VOWEL + "|via=bandcamp}}"}, len(asked)
    assert A.gather(flat, OURS, cache, Wiki(pages=flat), get_page=page)[0]["why"].startswith("its box is not written a part a line")
    assert len(asked) == before and cache == {}
    # past the budget no further record is begun, and what broke on the way is said without the login's words
    late = iter([0, 100, 100, 100])
    waits = A.gather(pages, OURS, {}, Wiki(pages=pages), budget=20, get_page=page, get_picture=lambda u: PNG, tick=lambda: next(late))
    assert [e.get("why") for e in waits if e["record"] != "Flame Keeper (Michael Cleveland album)"] == ["waits for the next run"] * 2
    boom = lambda u: (_ for _ in ()).throw(ValueError("secret-in-here"))
    broke = {e["record"]: e.get("why") for e in A.gather(pages, OURS, {}, Wiki(pages=pages), get_page=page, get_picture=boom)}
    assert broke["Vowel Sounds"] == "not finished: ValueError"
