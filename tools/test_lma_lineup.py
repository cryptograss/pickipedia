#!/usr/bin/env python3
"""
Tests for the LMA lineup reader. Every line here is copied from a real Live
Music Archive item (named beside it), so the shapes are the archive's own.
No test touches the network.
"""
import pytest

import lma_lineup as L


def shape(lines, name, creator=""):
    i = next(k for k, l in enumerate(lines) if name in l)
    return L.classify(lines, i, name, creator)


def test_footnote_resolves_to_the_marked_songs():
    # billystrings2019-05-10.mbho.ka300
    lines = ["06. Home Of The Red Fox > %", "07. Hobo Song %", "08. Other Song", "% w/ Kyle Tuttle"]
    assert shape(lines, "Kyle Tuttle") == ("footnote", "song", ["06. Home Of The Red Fox", "07. Hobo Song"])


def test_footnote_mark_is_not_confused_with_a_longer_run():
    # gsbg2018-12-29.Neumann: * and ** are different footnotes
    lines = ["9.Reuben’s Train>*", "15.Ashes**", "*w/ Jeff Austin and Kyle Tuttle", "** First Time Played"]
    assert shape(lines, "Kyle Tuttle")[2] == ["9.Reuben’s Train"]


def test_two_marks_on_one_song():
    # SGP2025-07-05: "My Mountain so High $@" carries Kyle ($) and Molly (@)
    lines = ["Dawggy Mountain Breakdown $", "My Mountain so High $@", "Fanny Hill *", "$-with Kyle Tuttle", "@-With Molly Tuttle"]
    assert shape(lines, "Kyle Tuttle")[2] == ["Dawggy Mountain Breakdown", "My Mountain so High"]
    assert shape(lines, "Molly Tuttle")[2] == ["My Mountain so High"]


@pytest.mark.parametrize("line,expected", [
    ("Kyle Tuttle - Banjo", ("name-instrument", "show")),                       # JeffAustinBand2018-10-12
    ("Love Please Come Home (w/ Kyle Tuttle on Banjo)", ("song-inline", "song")),  # AIRSHOW2025-10-11
    ("08. Wild Bill Jones - With Kyle Tuttle", ("song-inline", "song")),        # pns2024-06-29.Audience
    ("Kyle Tuttle Band opened", ("same bill", "bill")),                        # TG2020-05-30.flac.24
    ("04. Anders Banter - Kyle Tuttle Intro", ("banter track", "stage")),      # gsbg2025-09-20
    ("Taper: Dan Knobler", ("crew (taper, transfer)", "none")),                # CapCo2007-06-27
    ("Thank you to Sam Grisman for allowing recording and Peter for the Soundboard Feed.", ("thanks / permission", "none")),
    ("These Days- by Jackson Browne", None),                                   # a songwriter credit we don't catch yet
])
def test_single_line_shapes(line, expected):
    got = L.classify([line], 0, "Kyle Tuttle")
    assert (got[:2] if got else None) == expected


def test_festival_roster_is_a_trap():
    # the same block sat on 7 bands' sets at one festival, 20 Sep 2025
    lines = ["Artists at Large :", "Holly Bowling", "Kyle Tuttle", "Patrick Rainey"]
    assert shape(lines, "Kyle Tuttle")[:2] == ("festival roster", "festival")


def test_listed_under_a_header():
    # SGP2024-10-16
    lines = ["Lineup :", "Sam Grisman", "Chris J. English", "Victor Furtado"]
    assert shape(lines, "Victor Furtado")[:2] == ("listed under header", "show")


def test_band_name_heading_is_the_band():
    assert L.classify(["Sam Grisman Project"], 0, "Sam Grisman", "Sam Grisman Project")[:2] == ("band name", "show")


def test_song_parenthetical_is_flagged_as_ambiguous():
    # "Song (Name)" is a guest in one taper's notes and a songwriter in another's
    assert L.classify(["Plane (Jason Mraz)"], 0, "Jason Mraz")[1] == "song?"


def test_read_item_covers_description_files_and_fields():
    item = {"metadata": {"creator": "Billy Strings", "description": "07. Hobo Song %<br>% w/ Kyle Tuttle"},
            "files": [{"name": "t07.flac", "title": "Hobo Song", "comment": "w/ Kyle Tuttle"}]}
    got = L.read_item(item, ["Kyle Tuttle"])["Kyle Tuttle"]
    assert ("description", "footnote", "song", ["07. Hobo Song"]) in got
    assert ("files", "file comment", "song", "Hobo Song") in got


def test_song_key_meets_across_footnote_inline_and_file_title():
    # SGP2025-07-05 writes the song three ways for the same guest
    assert L.song_key("07. Hobo Song %") == L.song_key("d1t07 Hobo Song (w/ Kyle Tuttle)") == L.song_key("Hobo Song") == "hobosong"
    assert L.song_key("My Mountain so High $@") == "mymountainsohigh"


def test_a_line_about_a_player_puts_nobody_on_the_stage():
    # The Arabesque tapes of 1980: their notes liken Mike Scap to two players and list his bassist's career
    likened = ("Former band mate Tim O\u2019Brien places Scap \u201cin a class with David Grier, or Bryan Sutton, "
               "or any of the top players in bluegrass\u201d. Pete Wernick says, \u201chis sound was different\u201d.")
    for n in ("David Grier", "Bryan Sutton", "Tim O'Brien"):
        assert L.classify([likened], 0, n)[1] == "none", n
    career = ("In 1980 he moved to Colorado with the band Arabesque, and has since been a sought after sideman on "
              "over 100 albums, including Grammy award winner Tim O'Brien, Tim and Mollie O'Brien.")
    assert L.classify([career], 0, "Tim O'Brien")[1] == "none"
    bio = "Reminiscent of genre-benders like Jack White, Chris Thile, and Sam Bush, Dead Winter Carpenters blends"
    assert L.classify([bio], 0, "Sam Bush")[1] == "none"
    # Larry Keel, 2019-06-30; Tyler Grant, 2017-11-10; a festival's Friday in a Saturday tape's notes
    assert L.classify(["\u201cI love jamming with Keel. Larry does.\u201d \u2014 Sam Bush"], 0, "Sam Bush")[1] == "none"
    assert L.classify(["Bill Monroe, Peter Rowan, and Danny Barnes to name a few."], 0, "Peter Rowan")[1] == "none"
    assert L.classify(["In 2004 he joined Casey and Chris Henry and the Two-Stringers."], 0, "Chris Henry")[1] == "none"
    day = ("Friday: the Wailers (4:30pm-5:45pm);  Peter Rowan w/ Sam Grisman Project (6:15pm-7:45pm);  "
           "Dark Star Orchestra (8:30pm-10:30pm)")
    assert L.classify([day], 0, "Sam Grisman")[1] == "festival"
    assert L.classify(["Start of 1st song missing (I was at the Peter Rowan show)"], 0, "Peter Rowan")[1] == "none"


def test_a_song_called_the_likes_of_me_is_not_a_comparison():
    # Billy Strings, 2021-12-11: a description with no stops, a setlist with that song, then the lineup
    line = ("02 The Likes Of Me >03 Meet Me At The Creek08 Wharf Rat >09 All Fall DownRoyal Masat - Bass And Vocals"
            "Jarrod Walker - Mandolin And VocalsBilly Failing - BanJo And VocalsJohn Mailander - Fiddle")
    assert L.about_a_player(line, "John Mailander") is None
    assert L.classify(["William Apostle - Acoustic Guitar And Vocals", "John Mailander - Fiddle"], 1,
                      "John Mailander")[1] == "show"
    assert L.classify(["Peter Rowan-Guitar, Vocals Chris Henry-Mandolin, Vocals David Grier-Guitar"], 0,
                      "David Grier")[1] == "show"


def test_pairs_song_show_and_apart():
    found = {
        # SGP2025-07-05: "My Mountain so High $@", "$ with Kyle Tuttle", "@ With Molly Tuttle"
        "Kyle Tuttle": [("description", "footnote", "song", ["My Mountain so High"])],
        "Molly Tuttle": [("description", "footnote", "song", ["My Mountain so High"])],
        # in the lineup for the whole show
        "Sam Grisman": [("description", "listed under header", "show", "Lineup:")],
        # a taper is not a player
        "Jamie Burks": [("description", "crew (taper, transfer)", "none", "Taped by Jamie Burks")],
    }
    got = {(p["a"], p["b"]): p for p in L.pairs(found)}
    assert got[("Kyle Tuttle", "Molly Tuttle")] == {"a": "Kyle Tuttle", "b": "Molly Tuttle", "kind": "song", "songs": ["mymountainsohigh"]}
    assert got[("Kyle Tuttle", "Sam Grisman")]["kind"] == "show"
    assert got[("Jamie Burks", "Kyle Tuttle")]["kind"] == "apart"


def test_pairs_different_songs_is_show_not_song():
    found = {"A Person": [("description", "song-inline", "song", "05. Julius (w/ A Person)")],
             "B Person": [("description", "song-inline", "song", "09. Reuben's Train (w/ B Person)")]}
    assert L.pairs(found)[0]["kind"] == "show"


# Names must be whole names, not strings inside longer ones. Each line is
# copied from a real item (identifier in the comment).
def test_mentions_not_inside_a_longer_name():
    # kglw2018-08-22.amt: Ambrose Kenny-Smith of King Gizzard, not Kenny Smith
    assert not L.mentions("Kenny Smith", "Ambrose Kenny Smith - harmonica, keyboards, synthesizer, organ, vocals")
    # travelinmccourys2011-05-28
    assert not L.mentions("Chris Davis", "+ Donnie Davisson, Chris Davisson")
    assert not L.mentions("Kenny Smith", "Kenny Smith-Jones")


def test_mentions_glued_by_stripped_markup():
    # travelinmccourys2025-09-30: <br> lost, names run into the line before
    line = "Rob McCoury - Banjo And VocalsChristian Ward - Fiddle And Vocals"
    assert L.mentions("Christian Ward", line)
    assert L.mentions("Mike Merenda", "Mike Merenda-Vocals,Guitars,Harmonica")
    # SB_ws2014-09-27: a file title with the track number run on
    assert L.mentions("Sam Bush", "STE-010Sam Bush ws01")
    assert L.mentions("Chris Elliott", "Bill Browning-Mandolin, Chris Elliott-Banjo, Paul Murin-Guitar")


def test_mentions_after_lead_in_words_and_known_names():
    assert L.mentions("Sam Bush", "Enter Sam Bush")
    assert L.mentions("Sam Grisman", "(with The Sam Grisman Project)")
    assert L.mentions("Jerry Douglas", "JD\tJerry Douglas - dobro & vocals")  # SGP2025-01-09.sgp
    assert L.mentions("Jackson Browne", "THESE DAYS Jackson Browne")
    assert L.mentions("Bronwyn Keith-Hynes", "Kyle Tuttle Bronwyn Keith-Hynes and North Fork Crossing",
                      ["Kyle Tuttle", "Bronwyn Keith-Hynes"])
    assert L.mentions("Kenny Smith", "Sat in: Kenny Smith.")
    assert L.mentions("Kenny Smith", "Kenny Smith’s band")


def test_read_item_skips_a_longer_name():
    item = {"metadata": {"creator": "King Gizzard & The Lizard Wizard",
                         "description": "Lineup:\nStu Mackenzie - guitar\nAmbrose Kenny Smith - harmonica, keyboards"}}
    assert "Kenny Smith" not in L.read_item(item, ["Kenny Smith"])


# narrowed(): read_item asks mentions() only about the names that are somewhere in the item (13 Nov 2026).
# The store's build went from minutes to seconds by it, and must read exactly what it read before.

def every_name_on_every_string(j, names):
    """read_item as it was before narrowed(): mentions() asked about every name, on every string."""
    m = j.get("metadata", {})
    out = {}
    creator = m.get("creator"); creator = creator[0] if isinstance(creator, list) else (creator or "")
    fields = [("description", L.lines_of(m.get("description"))), ("notes", L.lines_of(m.get("notes")))]
    for where, lines in fields:
        for i, l in enumerate(lines):
            for n in names:
                if L.mentions(n, l, names):
                    out.setdefault(n, []).append((where, *(L.classify(lines, i, n, creator) or (None, None, l))))
    for f in j.get("files", []):
        for key in ("comment", "artist", "creator", "title"):
            v = str(f.get(key, ""))
            for n in names:
                if L.mentions(n, v, names):
                    shape = ("file comment", "song", f.get("title") or f["name"]) if key == "comment" else \
                            ("file " + key, "song" if " ft. " in v or " feat" in v.lower() else "show", v)
                    out.setdefault(n, []).append(("files", *shape))
    for key in ("creator", "title", "subject"):
        v = m.get(key)
        v = " / ".join(v) if isinstance(v, list) else str(v or "")
        for n in names:
            if L.mentions(n, v, names):
                out.setdefault(n, []).append((key, "item " + key, "show", v))
    return out


NAMES = ["Kyle Tuttle", "Sam Bush", "Kenny Smith", "Honza Špringl", "Christian Ward", "Kim Lee", "Jason Carter",
         "Bronwyn Keith-Hynes", "Molly Tuttle", "Jerry Douglas"]

ITEMS = [
    # plain ASCII, in three cases, with a footnote and a file title
    {"metadata": {"identifier": "a", "creator": "Billy Strings", "title": "Billy Strings Live with KYLE TUTTLE",
                  "description": "06. Home Of The Red Fox > %<br>07. Hobo Song %<br>% w/ kyle tuttle<br>Lineup: Sam Bush, Jerry Douglas, Molly Tuttle",
                  "subject": ["bluegrass", "Sam Bush"]},
     "files": [{"name": "t01.flac", "title": "Hobo Song ft. Sam Bush"}, {"name": "t02.flac", "artist": "Billy Strings"},
               {"name": "t03.flac", "comment": "with Jerry Douglas", "title": "Freeborn Man"}]},
    # lines that are not ASCII: a curly quote, a long dash, a name in capitals with its háček
    {"metadata": {"identifier": "b", "creator": ["Kyle Tuttle Band"], "title": "Kyle Tuttle Band — Station Inn",
                  "notes": "9.Reuben’s Train>*\n*w/ Jeff Austin and Kyle Tuttle\nSpecial guest: HONZA ŠPRINGL on banjo\nwith Honza Špringl"},
     "files": [{"name": "x.flac", "title": "Reuben’s Train (w/ Molly Tuttle)"}]},
    # letters a regex's re.I takes for i, s and k, and lower() does not
    {"metadata": {"identifier": "c", "creator": "Somebody",
                  "description": "with Jaſon Carter on fiddle\nwith Kİm Lee\nwith Kim Lee and Kım Lee\nwith ſam Buſh"},
     "files": []},
    # glued by stripped markup; a longer name that is not the shorter one; nobody known at all
    {"metadata": {"identifier": "d", "creator": "King Gizzard",
                  "description": "<b>Vocals</b>Christian Ward - Fiddle<br>Ambrose Kenny Smith - harmonica<br>Kyle Tuttle Bronwyn Keith-Hynes"},
     "files": [{"name": "y.flac", "title": "The River", "creator": "Ambrose Kenny Smith"}]},
    {"metadata": {"identifier": "e", "creator": "Nobody Here", "description": "A fine night.\nTaped by a friend."}, "files": [{"name": "z.flac"}]},
    {"metadata": {}},
]


def test_read_item_reads_what_asking_every_name_on_every_string_reads():
    found = 0
    for j in ITEMS:
        was, now = every_name_on_every_string(j, NAMES), L.read_item(j, NAMES)
        assert now == was
        assert list(now) == list(was)                      # and the names in the same order
        found += len(was)
    assert found >= 12                                     # the items do name people: the test isn't empty


def test_narrowed_never_drops_a_name_the_regex_finds():
    import re
    texts = [l for j in ITEMS for l in L.lines_of(j["metadata"].get("description")) + L.lines_of(j["metadata"].get("notes"))]
    texts += ["KENNY SMITH", "kenny smith", "Kenny  Smith", "", "sam bush\nJerry Douglas"]
    worth = L.narrowed(NAMES, texts)
    hits = 0
    for t in texts:
        for n in NAMES:
            if re.search(re.escape(n), t, re.I):
                assert n in worth(t), (n, t)
                hits += 1
    assert hits >= 15
    # the letters only a regex folds: these are found, so they are asked about
    assert "Jason Carter" in worth("with Jaſon Carter on fiddle")
    assert "Kim Lee" in worth("with Kİm Lee") and "Kim Lee" in worth("with Kim Lee and Kım Lee")
    assert "Honza Špringl" in worth("Special guest: HONZA ŠPRINGL on banjo")


def test_narrowed_asks_only_about_names_in_the_item():
    texts = ["01. Tune", "02. Song", "% w/ Kyle Tuttle", "Taped by a friend"]
    worth = L.narrowed(NAMES, texts)
    assert worth("% w/ Kyle Tuttle") == ["Kyle Tuttle"] and worth("01. Tune") == ["Kyle Tuttle"]
    asked = []
    real = L.mentions
    L.mentions = lambda n, t, known=(): asked.append(n) or real(n, t, known)
    try:
        L.read_item({"metadata": {"description": "<br>".join(texts)}, "files": [{"name": "a.flac", "title": "Tune"}] * 50}, NAMES)
    finally:
        L.mentions = real
    assert set(asked) == {"Kyle Tuttle"}                   # not 10 names on 200-odd strings
    assert len(asked) < 300


@pytest.mark.parametrize("line, name", [
    ("28: E.M.D.#~ (The David Grisman Quintet cover)", "David Grisman"),   # billystrings2025-06-14
    ("[3] David Grisman cover", "David Grisman"),                          # smoothkentucky2009-05-30
    ("14. I’m Yours (Jason Mraz cover)", "Jason Mraz"),                    # josie-sanken-2023-05-05
    ("4 Rich Gal (Jeff White Country Version)", "Jeff White"),             # ymsb2001-10-14
    ("Dawg After Dark (David Grisman Quintet)", "David Grisman"),          # SGP2025-02-16
])
def test_a_cover_is_not_a_sit_in(line, name):
    # Justin, #connectome, 15 Nov 2026: "obviously a cover is not a sit-in"
    assert L.classify([line], 0, name)[1] == "none"


@pytest.mark.parametrize("line, name, scope", [
    ("* Let's Go Hunting (Tim O'Brien sings lead on a Tim-written song)", "Tim O'Brien", "song?"),   # donna2011-08-12
    ("13. Nashville Cats (Lovin' Spoonful cover) w/ Kyle Tuttle", "Kyle Tuttle", "song"),
    ("w/ Kyle Tuttle on the Nashville Cats cover", "Kyle Tuttle", "show"),                          # the cover is someone else's
    ("Kyle Tuttle (Kyle Tuttle Band, Jeff Austin Band, banjo, vocals)", "Kyle Tuttle", "song?"),     # jab2021-05-15
    ("Sing Me Back Home (w Jim Lauderdale)", "Jim Lauderdale", "song?"),                            # SGP2024-03-28
    ("8.  Cody Kilby tune", "Cody Kilby", "song?"),                       # travelinmccourys2022-08-06: his own, and he plays it
    ("3.  unknown3 (Alison Brown song)", "Alison Brown", "song?"),         # cc2019-06-19
])
def test_a_player_beside_the_word_cover_still_plays(line, name, scope):
    assert L.classify([line], 0, name)[1] == scope


def test_a_cover_in_a_file_title_is_not_a_sit_in():
    item = {"metadata": {"identifier": "billystrings2025-06-14", "creator": "Billy Strings"},
            "files": [{"name": "t28.flac", "title": "E.M.D.#~ (The David Grisman Quintet cover)"}]}
    assert {r[2] for r in L.read_item(item, ["David Grisman"])["David Grisman"]} == {"none"}



def test_a_bands_biography_puts_neither_its_influences_nor_a_pickers_father_on_the_stage():
    """Found 2 Dec 2026, reading the tapes for 59 more names: two biographies the reader took for lineups, because
    each has an instrument in it."""
    influences = ("Violinist John Brighton mentions some names familiar to the Compass roster as key influences, "
                  "musicians like Darol Anger, Edgar Meyer, Mike Marshall and Mark O\u2019Connor, all of whom have "
                  "collaborated with Brown in the past.")
    for n in ("Darol Anger", "Edgar Meyer", "Mike Marshall"):
        assert L.classify([influences], 0, n)[1] == "none", n
    sons = ("No other band today has the same credentials for playing traditional and progressive music. As the sons "
            "of bluegrass legend Del McCoury, Ronnie McCoury on mandolin and Rob McCoury on banjo continue their "
            "father\u2019s work.")
    assert L.classify([sons], 0, "Del McCoury")[1] == "none"
    # a lineup is still a lineup, and a band's name is not a sentence about anybody
    assert L.classify(["Ronnie McCoury on mandolin and Rob McCoury on banjo"], 0, "Ronnie McCoury")[1] == "show"
    assert L.about_a_player("Sons Of The Pioneers with Sam Bush on mandolin", "Sam Bush") is None
    assert L.about_a_player("Musicians Like Us (Sam Bush)", "Sam Bush") is None


@pytest.mark.parametrize("lines,name,expected", [
    # instruments between slashes are a lineup line's, not a bill's (39 Aaron Lipp lines on blu's cache, 17 Dec 2026)
    (["Aaron Lipp - Guitar / Organ / Keys / Vox"], "Aaron Lipp", ("name-instrument", "show")),
    (["Vocals / Guitar / Keys: Stu Mackenzie"], "Stu Mackenzie", ("name-instrument", "show")),
    # a footnote whose guests are between slashes is still the footnote (los2022-11-26)
    (["05. Shady Grove $", "$ w/ Dave Johnston / Kyle Tuttle / Torrin Daniels (banjers)"], "Kyle Tuttle", ("footnote", "song")),
    # a footnote in a lineup line's shape is still the footnote, tied to its songs
    (["05. Shady Grove $", "$ Tim O'Brien - fiddle"], "Tim O'Brien", ("footnote", "song")),
    # an instrument in the plural (sbb2005-01-20.flac), in a lineup line and in prose
    (["Keith Sewell - Guitars"], "Keith Sewell", ("name-instrument", "show")),
    (["Keith Sewell played guitars all night"], "Keith Sewell", ("name-instrument", "show")),
    # a bill of acts between slashes is still a bill
    (["Sam Bush / Del McCoury / Kyle Tuttle Band"], "Kyle Tuttle", ("bill list", "bill")),
])
def test_lineup_lines_with_slashes_and_plurals(lines, name, expected):
    assert shape(lines, name)[:2] == expected


def test_lineup_names_finds_whom_nobody_asked_about():
    # Justin, #connectome, 17 Dec 2026, 06:12Z: "If somebody is on an archive.org page, regardless of whether they are
    # on any of our lists, we definitely want to capture that information"
    j = {"metadata": {"creator": "Carter & Cleveland", "description": "\n".join([
        "Jed Clark - bass", "Andy Stack: bass", "Joe Craven, fiddle", "Lead vocal and guitar-Del McCoury",
        "Bob Weir-guitar, vocals", "BS Billy Strings - guitar", "+ Shook Twins - vocals", "Dawg - mandolin",
        "w/ Kyle Tuttle (banjo), Bronwyn Keith-Hynes (fiddle) and Shelby Means (bass) of Molly Tuttle's Golden Highway",
        "This show is Jason, Toca, and Gregg (flute).", "Source - Schoeps MK4 > Sound Devices", "Lineup:", "Sam Leslie",
        "Leftover Salmon", "FOH-Ed Griffin", "01. Shady Grove", "Thanks to Some Engineer, bass player of the year"])}}
    got = L.lineup_names(j, acts={"leftover salmon"})
    assert sorted(got) == ["Andy Stack", "Billy Strings", "Bob Weir", "Bronwyn Keith-Hynes", "Del McCoury", "Jed Clark",
                           "Joe Craven", "Kyle Tuttle", "Sam Leslie", "Shelby Means"]
    assert got["Jed Clark"] == [("description", 0)]
    # read by classify on those lines only; a name the caller reads already is skipped
    read = L.read_lineup(j, skip=["Kyle Tuttle"], acts={"leftover salmon"})
    assert "Kyle Tuttle" not in read and read["Jed Clark"] == [("description", "name-instrument", "show", "Jed Clark - bass")]


def test_a_lineup_on_its_headers_own_line_is_read_and_a_nickname_in_a_name_is_dropped():
    # Justin, #connectome, 18 Dec 2026, 23:31Z, of David Grisman's 80th birthday at the Moore Theatre: "Why is The Dawg
    # not on this graph?" The tape's lineup is one line after "Featuring:", and names him David “Dawg” Grisman.
    j = {"metadata": {"creator": "Sam Grisman Project", "description": "\n".join([
        "Dawg at 80! feat. David Grisman & Friends + the Sam Grisman Project",
        "11 - Pneumonia (w Dawg, Darol Anger)",
        "Featuring: David “Dawg” Grisman, Samson Grisman, Sam Bush, Joe Craven, Dom Leslie, Leftover Salmon",
        'Chris "Hollywood" English - Percussion And Vocals', "Ron 'Pigpen' McKernan: organ"])}}
    got = L.read_lineup(j, acts={"leftover salmon"})
    assert sorted(got) == ["Chris English", "David Grisman", "Dom Leslie", "Joe Craven", "Ron McKernan", "Sam Bush", "Samson Grisman"]
    assert got["David Grisman"] == [("description", "billing", "show", j["metadata"]["description"].split("\n")[2])]
    assert got["Chris English"][0][1:3] == ("name-instrument", "show")
    # every item a person's name, and two of them at the least: else the line is not a lineup, and nobody is read from it
    for line in ["Featuring: the music of Jerry Garcia and David Grisman", "Featuring: Sam Bush", "Special Guests: (Young Guns)",
                 "Source: Schoeps MK4, Sound Devices",
                 "Band: Yonder Mountain, String Band", "feat. David Grisman & Friends"]:
        assert L.lineup_names({"metadata": {"description": line}}) == {}, line
    assert sorted(L.lineup_names({"metadata": {"description": "guests:Vince Herman,Darol Anger,Robert Bowlin"}})) == \
        ["Darol Anger", "Robert Bowlin", "Vince Herman"]
    assert sorted(L.lineup_names({"metadata": {"description": "With: Sam Bush (mandolin) & Jerry Douglas, and many more."}})) == \
        ["Jerry Douglas", "Sam Bush"]
    # a festival day's lineup is still a bill, whoever is harvested from it (classify)
    day = L.read_lineup({"metadata": {"description": "Lineup: Greensky Bluegrass, Railroad Earth, Billy Strings"}})
    assert {r[0][2] for r in day.values()} == {"festival"}
    # quotes that are no nickname inside a name leave the line as it was
    assert L.lineup_names({"metadata": {"description": 'Tim O\'Brien - fiddle\n05 "Shady Grove" Medley - banjo'}}) == \
        {"Tim O'Brien": [("description", 0)]}


def test_one_word_nobody_knows_does_not_lose_the_player():
    # Winter Wondergrass, 1 Mar 2024 (Justin, #connectome, 31 Dec 2026: "I'm certain I hear Ric Robinson, but he's
    # not listed. Parser bug?"): "Vov" for Vox, on 39 of the band's tapes
    def who(*lines):
        return sorted(L.lineup_names({"metadata": {"creator": "Sam Grisman Project", "description": "\n".join(lines)}}))
    sgp = ["Sam Grisman Project:", "Sam Grisman - Bass / Vox", "Ric Robinson - Keys /Guitar / Vov",
           "Aaron Lipp - Guitar / Organ / Keys / Vox", "Chris J. English - Drums / Vox"]
    assert who(*sgp) == ["Aaron Lipp", "Chris J. English", "Ric Robinson", "Sam Grisman"]
    got = L.read_lineup({"metadata": {"creator": "Sam Grisman Project", "description": "\n".join(sgp)}})
    assert got["Ric Robinson"] == [("description", "name-instrument", "show", sgp[2])]
    # each of these lost its player, as the live tapes write them
    for line in ("Drew Emmitt - Mandolin, Electric Guitar, And Vocals", "Marcus King - Guitar, Pedal Steel Guitar & Vocals",
                 "Alan Bartram - Double Bass", "Max Flansburg - guitar  vocals", "Jason Carter - Fidle, Vocals",
                 "Chris English- percusssion", "Chris Elliott - Bajo, Vocals", "Mark Vann - Electric and Acoustic Banjos, Vocals",
                 "Kevin B. Selby - Keyboards, Bass, Arrangements, Vocals", "Sharde Thomas - Cane Fife, Keyboards, Drums, And Vocals",
                 "Bill Payne - keys, vocals entire set", "Victor Furtado - Banjo (His First Gig With The SGP)",
                 "Special Guest - Alex Hargreaves - Fiddle - Entire Show", "# w Pappy Biondo - Banjo",
                 "Fred Tackett (Fredrick O.Tackett) - guitar, mandolin, trumpet, vox", "Jamal Risbrook (of BT Express) - bass",
                 'Amy Helm (Amy Louise Helm;  aka "You\'re Not My Jackie") - mandolin, vox, b.vox',
                 "Mikaela Davis (Mikaela Conan Davis;  Mikaela Conan-Davis) - harp, vox, b.vox",
                 "Jesse Dunn (acoustic and electric guitars, vocals)", "JOE KYLE, JR: standup bass, vocals"):
        assert len(who(line)) == 1, line
    # two players on one line
    assert who("$ Bonnie Paine - washboard, Bridget Law - fiddle") == ["Bonnie Paine", "Bridget Law"]
    assert who("w/ the Gotham Horns (Matt Wayne - tenor sax;  Greg Sanderson - tenor sax;  Gershon Rosen - trumpet)")[:2] == \
        ["Gershon Rosen", "Greg Sanderson"]
    # and these name nobody who played: a place, a crew, a costume and who is in it, a song, a list of names
    for line in ("Oak Hill, NY", "Union Block Italian Bistro - Hammondsport, NY", "FOH Sound Engineer - Ed Griffin",
                 "Kenny Rogers (Travis Book) - Bass", "Bob Smith - Mastering, Edits", "Total Time - Bass, Unknown, Unsure",
                 "Sam Bush, Jerry Douglas, Bass", "Amy Ray - opening act and guest vocals", "Photo Credit - Dick Goldsmith",
                 "Ed Reed - Hub City Vinyl Drum Shop", "The Fool (RR)", "Wagon Wheel (Bars)"):
        assert who(line) == [], line


def test_a_guest_told_of_by_a_name_and_on():
    # the names list's pickers were read from these lines, and nobody else: 225 guests on 145 tapes (31 Dec 2026)
    def who(line):
        return sorted(L.lineup_names({"metadata": {"description": line}}))
    for line, want in [
            ("[1] Eli Frieders on upright bass", ["Eli Frieders"]),
            ("(3) w/ Anders Beck on dobro and Jason Carter on fiddle around single mic front of stage", ["Anders Beck", "Jason Carter"]),
            ("Guests: *with Chris Thile on mandolin, Noam Pikelny on banjo", ["Chris Thile", "Noam Pikelny"]),
            ("x = w/Hans Broeking (Electric Hill) on drums or percussion, Olivia Cornell on vocals", ["Hans Broeking", "Olivia Cornell"]),
            ("* With Megan Lovell Of Larkin Poe On Slide Steel", ["Megan Lovell"]),
            ("Featured Adam Becker on keys and Matt Todd on drums for the entire set.", ["Adam Becker", "Matt Todd"]),
            ("* only w/Del McCoury on guitar and vocals only/no band", ["Del McCoury"])]:
        assert who(line) == want, line
    # a guest a footnote ties to a song is on that song
    j = {"metadata": {"creator": "Arkansauce", "description": "07 Rain [1]\n08 Hobo Song\n[1] Eli Frieders on upright bass"}}
    assert L.read_lineup(j) == {"Eli Frieders": [("description", "footnote", "song", ["07 Rain"])]}
    for line in ("Sam Bush on Telluride", "Doc Watson on Banjo Signal", "Live on Mountain Stage", "Walk Out Music on organ music",
                 "Jeff on Dobro, w Harry"):
        assert who(line) == [], line


def test_lineup_lines_with_short_parts_typos_and_a_footnotes_with():
    # Water Tower at Redwood Ramble, 16 Jul 2026: the band named, and nobody read (Justin, #connectome, 17 Dec 2026,
    # 08:03Z: "still nothing for Water Tower")
    j = {"metadata": {"creator": "Water Tower", "description": "\n".join([
        "11- Seven Nation Army * > Minnie The Moocher *", "* w/ Joe Craven - Mandolin", "        Hattie Craven - vocals",
        "Kenny Feinstein - Guitar, Voc", "John Seltzer - voc, manolin", "Billy Payne - kbds, vocals",
        "Dr. Ralph Stanley - banjo", "Bob Smith - mastering, edits", "Source - Schoeps, Neumann", "Taper - me, myself", "Recorded - flac, wav"])}}
    got = L.read_lineup(j)
    assert sorted(got) == ["Billy Payne", "Hattie Craven", "Joe Craven", "John Seltzer", "Kenny Feinstein", "Ralph Stanley"]
    assert got["Joe Craven"] == [("description", "footnote", "song", ["11- Seven Nation Army > Minnie The Moocher"])]
    assert got["John Seltzer"][0][1:3] == ("name-instrument", "show")


def test_a_paragraph_the_markup_wraps_is_one_line_and_notes_typed_by_hand_keep_theirs():
    """The Wandering Hours at The Ale and The Witch, 14 Nov 2025 (twh2025-11-14), as its taper's word processor wrote
    it; and the Arabesque tapes' notes, one paragraph with the taper's own line ends."""
    said = ["Patrick Doyle -\nBanjo", "Gabby Hoover -\nAcoustic Guitar \n", "John Hoover -\nMandolin",
            "Savannah Lee -\nFiddle", "Nilu Ross - Upright\nBass"]
    tape = {"metadata": {"creator": "The Wandering Hours", "description":
            "".join('<p style="margin-bottom:0in;">%s</p>\n' % line for line in ["The Wandering Hours\nare:"] + said)}}
    read = L.read_lineup(tape)
    assert sorted(read) == ["Gabby Hoover", "John Hoover", "Nilu Ross", "Patrick Doyle", "Savannah Lee"]
    assert all(r[2] in L.ON_STAGE for rs in read.values() for r in rs)
    by_hand = "<p>These are now the 16-bit files.\n\nEric Levine - violin / fiddle\nFt. Collins, CO</p>"
    assert "Eric Levine - violin / fiddle" in L.lines_of(by_hand)
    assert L.lines_of("<p>Del - guitar<br />\nRonnie - mandolin</p>") == ["Del - guitar", "Ronnie - mandolin"]

