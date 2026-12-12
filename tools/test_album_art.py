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
    assert v["file_text"] == ("{{Album art|record=Vowel Sounds|source=[" + VOWEL + " the record's own Bandcamp page], which says of the "
                              "record: https://creativecommons.org/licenses/by-sa/4.0/; the file as uploaded there}}")
    s = got["Sold Record"]                           # no licence on its page here: the fair-use size, whatever Bandcamp says
    assert (s["whole"], s["picture"]) == (False, "https://f4.bcbits.com/img/a0164170152_20.jpg")
    assert s["file_text"].endswith("; a copy 1024 on its long side}}")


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
