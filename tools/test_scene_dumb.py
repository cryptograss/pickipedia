#!/usr/bin/env python3
"""
Tests for scene_dumb.py. No network: calendars are strings here, and the wiki is a dict.

    python3 -m pytest -q test_scene_dumb.py
"""

import datetime as dt
import gzip
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import podcast_net  # noqa: E402
import scene_dumb as sd  # noqa: E402

D = dt.date
T = dt.datetime


# -- clocks -----------------------------------------------------------------------------------------------

def test_the_table_and_zoneinfo_agree_through_both_changes_of_the_clock():
    if sd.zoneinfo is None:
        pytest.skip("no zoneinfo on this box")
    for zone in ("America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles"):
        hour = T(2026, 1, 1)
        while hour < T(2028, 1, 1):
            assert sd.utc_offset(zone, hour) == sd.utc_offset(zone, hour, table_only=True), (zone, hour)
            hour += dt.timedelta(hours=1)


def test_an_unknown_clock_is_refused_not_guessed():
    with pytest.raises(sd.UnknownZone):
        sd.utc_offset("Mars/Olympus_Mons", T(2026, 12, 18))


def test_a_time_with_an_offset_is_turned_to_the_scenes_clock_and_one_without_is_the_rooms_own():
    assert sd.parse_iso("2026-12-18T19:00:00-06:00", "America/New_York") == (T(2026, 12, 18, 20, 0), True)
    assert sd.parse_iso("2026-12-18T19:00:00", "America/New_York") == (T(2026, 12, 18, 19, 0), True)
    assert sd.parse_iso("2026-12-19T01:30:00Z", "America/Chicago") == (T(2026, 12, 18, 19, 30), True)
    assert sd.parse_iso("2026-12-18", "America/Chicago") == (T(2026, 12, 18), False)
    assert sd.parse_iso("next Friday", "America/Chicago") == (None, False)
    assert sd.parse_iso("2026-13-40T25:00:00", "America/Chicago") == (None, False)


def test_clock_words():
    assert [sd.parse_clock(t) for t in ("18:30", "6:30 pm", "7pm", "12 am", "12:15 PM", "noon", "25:00", "13 pm")] == \
        ["18:30", "18:30", "19:00", "00:00", "12:15", "", "", ""]


def test_nth_weekday():
    assert sd.nth_weekday(2026, 12, 5, 1) == D(2026, 12, 5)      # first Saturday
    assert sd.nth_weekday(2026, 12, 4, -1) == D(2026, 12, 25)    # last Friday
    assert sd.nth_weekday(2026, 12, 3, 5) == D(2026, 12, 31)     # a fifth Thursday
    assert sd.nth_weekday(2026, 12, 0, 5) is None                # no fifth Monday


# -- names ------------------------------------------------------------------------------------------------

def test_fold_is_letters_only():
    assert sd.fold("Béla Fleck") == "bela fleck"
    assert sd.fold("3rd & Lindsley Bar and Grill") == sd.fold("3rd and Lindsley, Bar & Grill")
    assert sd.fold("  The   5 Spot ") == "the 5 spot"


def test_known_names_need_the_whole_name():
    names = {"sierra hull": "Sierra Hull", "east nash grass": "East Nash Grass", "bronwyn": "Bronwyn",
             "arkansauce": "Arkansauce"}
    assert sd.known_in("An Evening with Sierra Hull & Friends", [], names) == ["Sierra Hull"]
    assert sd.known_in("Bluegrass Monday", ["East Nash Grass"], names) == ["East Nash Grass"]
    assert sd.known_in("Sierra Hullabaloo", [], names) == []
    assert sd.known_in("Bronwyn and the Boys", [], names) == []          # short one-word name: whole title only
    assert sd.known_in("Bronwyn", [], names) == ["Bronwyn"]
    assert sd.known_in("ARKANSAUCE w/ Friends", [], names) == ["Arkansauce"]


# -- wikitext ---------------------------------------------------------------------------------------------

PAGE = """{{Venue
|status=proposed
|name=The Example Room
|address=12 Main St
|scene=[[St. Pete]]
|website=https://example.org/?a=1&b=2
|calendar=https://example.org/shows
|description=Home of {{m|Some Picker}} and [[Another|a | piped]] link
}}
<!-- {{Venue|name=Hidden}} -->
'''The Example Room''' is a room.

<pre class="calendar-rules">
# what to keep
only category: Live Music
skip title: Trivia
keep everything please
</pre>
"""


def test_a_calendars_line_that_calls_itself_an_open_mic_or_a_jam_is_one():
    # As the three scenes' calendars wrote them, 24 Dec 2026.
    for title in ("Open mic with Delaran", "Hanah Selby open mic", "Sober Open Mic", "Open-Mic", "Open Jam Mic Night"):
        assert sd.kind_of(title) == "open mic", title
    for title in ("Open Jam", "Jake's Open Jam", "Cajun Jam", "Rudy's Jazz Jam", "Jazz Jam Sundays | Celebrating 3 years!",
                  "Open Electric Jam ft. the King Street House Band", "Live Bluegrass Weekly Jam with host Fil Pate",
                  "NYE at Leveller with an Old-Time Jam, toast, and pickle drop! Open late."):
        assert sd.kind_of(title) == "jam", title
    for title in ("One Weird World West Super Jam", "Easy Green Jams", "Pearl Jam Tribute", "Songteller Sessions",
                  "Mike and the Mechanics", "Opening Night", "live music", ""):
        assert sd.kind_of(title) == "show", title


def test_a_templates_parameters_are_read_from_the_source():
    calls = sd.template_calls(PAGE, ["Venue"])
    assert len(calls) == 1
    name, params = calls[0]
    assert name == "Venue"
    assert params["name"] == "The Example Room" and params["status"] == "proposed"
    assert params["website"] == "https://example.org/?a=1&b=2"
    assert params["description"] == "Home of {{m|Some Picker}} and [[Another|a | piped]] link"
    assert sd.unlink(params["scene"]) == "St. Pete"


def test_a_jam_is_found_beside_a_recurring_event_and_wrappers_come_off():
    source = "{{Jam|venue=The Room|weekday={{Bot_proposes|Thursday|by=Blu}}|start=18:30}}"
    assert sd.template_calls(source, ["Recurring event", "Jam"]) == \
        [("Jam", {"venue": "The Room", "weekday": "Thursday", "start": "18:30"})]


def test_rules_are_plain_words():
    rules, strange = sd.parse_rules(sd.pre_block(PAGE, "calendar-rules"))
    assert rules == [("only", "category", "live music"), ("skip", "title", "trivia")]
    assert strange == ["keep everything please"]
    assert sd.keeps(rules, "The Band", ["Live Music"])
    assert not sd.keeps(rules, "Trivia Night", ["Live Music"])
    assert not sd.keeps(rules, "The Band", ["Sports"])
    either = rules + [("only", "title", "open jam")]
    assert sd.keeps(either, "Open Jam Mic Night", ["Weekly Events"])     # any one 'only' keeps
    assert not sd.keeps(either, "Bingo", ["Weekly Events"])
    assert sd.keeps([("skip", "title", "jam")], "Pajama Party", [])        # whole words only
    assert sd.keeps([], "Anything", [])


# -- readers ----------------------------------------------------------------------------------------------

ICS = "\r\n".join([
    "BEGIN:VCALENDAR", "VERSION:2.0",
    "BEGIN:VEVENT", "UID:jam@x", "DTSTART;TZID=America/New_York:20261104T190000",
    "DTEND;TZID=America/New_York:20261104T220000", "RRULE:FREQ=WEEKLY;BYDAY=WE",
    "EXDATE;TZID=America/New_York:20261223T190000", "SUMMARY:Witchgrass Wednesday\\, the jam",
    "LOCATION:The Ale and the Witch\\, 111 2nd Ave NE", "END:VEVENT",
    "BEGIN:VEVENT", "UID:jam@x", "RECURRENCE-ID;TZID=America/New_York:20261230T190000",
    "DTSTART;TZID=America/New_York:20261230T180000", "SUMMARY:Witchgrass Wednesday (early)", "END:VEVENT",
    "BEGIN:VEVENT", "UID:one@x", "DTSTART:20261220T000000Z", "SUMMARY:Late show, a long",
    " name folded", "URL:https://example.org/late", "END:VEVENT",
    "BEGIN:VEVENT", "UID:day@x", "DTSTART;VALUE=DATE:20261224", "SUMMARY:Closed", "STATUS:CANCELLED", "END:VEVENT",
    "BEGIN:VEVENT", "UID:odd@x", "DTSTART:20261221T230000Z", "RRULE:FREQ=MONTHLY;BYDAY=MO;BYSETPOS=3",
    "SUMMARY:Third Monday", "END:VEVENT",
    "END:VCALENDAR", ""])


def test_ical_recurrences_exceptions_and_moved_nights():
    entries, unread = sd.read_ical(ICS, "America/New_York", D(2026, 12, 18), D(2026, 12, 31))
    got = sorted((e["start"], e["title"], e["timed"], e["status"]) for e in entries)
    assert got == [
        (T(2026, 12, 19, 19, 0), "Late show, a longname folded", True, ""),
        (T(2026, 12, 21, 18, 0), "Third Monday", True, ""),               # rule not read: laid down once
        (T(2026, 12, 24, 0, 0), "Closed", False, "cancelled"),
        (T(2026, 12, 30, 18, 0), "Witchgrass Wednesday (early)", True, ""),
    ]
    # 23 Dec is excepted, 30 Dec moved to its own entry; neither is laid down twice.
    assert unread == ["FREQ=MONTHLY;BYDAY=MO;BYSETPOS=3"]
    assert [e["title"] for e in entries if e["title"].startswith("Witchgrass")] == ["Witchgrass Wednesday (early)"]
    before, _ = sd.read_ical(ICS, "America/New_York", D(2026, 12, 9), D(2026, 12, 17))
    assert [(e["start"], e["end"], e["title"], e["venue"]) for e in before] == [
        (T(2026, 12, 9, 19, 0), T(2026, 12, 9, 22, 0), "Witchgrass Wednesday, the jam", "The Ale and the Witch"),
        (T(2026, 12, 16, 19, 0), T(2026, 12, 16, 22, 0), "Witchgrass Wednesday, the jam", "The Ale and the Witch")]


def test_recurrence_rules():
    start = T(2026, 1, 6, 19, 0)   # a Tuesday
    first, last = D(2026, 12, 1), D(2026, 12, 31)
    assert sd.expand_rule("FREQ=WEEKLY", start, first, last) == [D(2026, 12, d) for d in (1, 8, 15, 22, 29)]
    assert sd.expand_rule("FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH", start, first, last) == \
        [D(2026, 12, d) for d in (8, 10, 22, 24)]
    assert sd.expand_rule("FREQ=MONTHLY;BYDAY=1SA", start, first, last) == [D(2026, 12, 5)]
    assert sd.expand_rule("FREQ=MONTHLY;BYDAY=-1FR", start, first, last) == [D(2026, 12, 25)]
    assert sd.expand_rule("FREQ=MONTHLY;BYMONTHDAY=15", start, first, last) == [D(2026, 12, 15)]
    assert sd.expand_rule("FREQ=WEEKLY;UNTIL=20261210T000000Z", start, first, last) == [D(2026, 12, 1), D(2026, 12, 8)]
    assert sd.expand_rule("FREQ=WEEKLY;COUNT=3", start, first, last) == []           # ended in January
    assert sd.expand_rule("FREQ=DAILY;INTERVAL=10", T(2026, 12, 1, 9), first, last) == \
        [D(2026, 12, 1), D(2026, 12, 11), D(2026, 12, 21), D(2026, 12, 31)]
    assert sd.expand_rule("FREQ=YEARLY", T(2020, 12, 25, 9), first, last) == [D(2026, 12, 25)]
    assert sd.expand_rule("FREQ=MONTHLY;BYDAY=MO;BYSETPOS=3", start, first, last) is None
    assert sd.expand_rule("FREQ=HOURLY", start, first, last) is None


DOSTUFF = {"paging": {"total_pages": 2}, "event_groups": [{"date": "2026-12-18", "events": [
    {"title": "East Nash Grass", "begin_time": "2026-12-18T19:00:00-06:00", "end_time": None,
     "permalink": "/events/2026/12/18/east-nash-grass", "is_free": False, "ticket_info": "$10", "sold_out": True,
     "category": "Music", "venue": {"title": "Dee's Country Cocktail Lounge"}, "artists": [{"title": "East Nash Grass"}]},
    {"title": "Polar Express (2004)", "begin_time": "2026-12-18T10:00:00-06:00", "is_free": True,
     "category": "Film", "venue": {"title": "Franklin Theatre"}, "artists": []}]}]}


def test_dostuff_feed():
    entries = sd.read_dostuff(DOSTUFF, "America/Chicago", sd.dostuff_site("https://partner.do615.com/mvan.json"))
    assert [(e["title"], e["start"], e["venue"], e["price"], e["status"], e["url"]) for e in entries] == [
        ("East Nash Grass", T(2026, 12, 18, 19, 0), "Dee's Country Cocktail Lounge", "$10", "sold out",
         "https://do615.com/events/2026/12/18/east-nash-grass"),
        ("Polar Express (2004)", T(2026, 12, 18, 10, 0), "Franklin Theatre", "Free", "", "")]
    assert entries[0]["artists"] == ["East Nash Grass"] and entries[1]["categories"] == ["Film"]


TRIBE = {"rest_url": "x", "total_pages": 1, "events": [
    {"title": "Trivia &amp; Wings", "start_date": "2026-12-18 19:00:00", "utc_start_date": "2026-12-19 00:00:00",
     "utc_end_date": "2026-12-19 02:00:00", "url": "https://bar.example/event/trivia/", "cost": "&#36;5",
     "all_day": False, "venue": {"venue": "The Bar"}, "categories": [{"name": "Trivia"}]},
    {"title": "No date"}]}


def test_tribe_feed():
    entries = sd.read_tribe(TRIBE, "America/New_York")
    assert len(entries) == 1
    e = entries[0]
    assert (e["title"], e["start"], e["end"], e["price"], e["categories"]) == \
        ("Trivia & Wings", T(2026, 12, 18, 19, 0), T(2026, 12, 18, 21, 0), "$5", ["Trivia"])


def test_squarespace_collection():
    start = int((T(2026, 12, 19, 1, 0) - T(1970, 1, 1)).total_seconds() * 1000)
    data = {"upcoming": [{"title": "House Band", "startDate": start, "fullUrl": "/shows/house-band",
                          "location": {"addressTitle": "The Room"}}, {"title": "no date"}]}
    entries = sd.read_squarespace(data, "America/Chicago", "https://room.example/shows")
    assert [(e["title"], e["start"], e["venue"], e["url"]) for e in entries] == \
        [("House Band", T(2026, 12, 18, 19, 0), "The Room", "https://room.example/shows/house-band")]


LD_PAGE = """<html><head>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[
 {"@type":"MusicEvent","name":"Full Cord","startDate":"2026-12-19T20:00:00-05:00","url":"/e/full-cord",
  "location":{"@type":"MusicVenue","name":"The Hall","address":{"streetAddress":"185 Clingman Ave"}},
  "offers":[{"price":"15.00","availability":"https://schema.org/InStock"},{"price":"20"}],
  "performer":[{"@type":"MusicGroup","name":"Full Cord"}]},
 {"@type":["Event","SocialEvent"],"name":"Old-Time Jam","startDate":"2026-12-20T15:00","offers":{"price":0},
  "eventStatus":"https://schema.org/EventCancelled"},
 {"@type":"Organization","name":"The Hall","telephone":"(828) 555-0100",
  "address":{"@type":"PostalAddress","streetAddress":"185 Clingman Ave","addressLocality":"Asheville",
             "addressRegion":"NC","postalCode":"28801"}}]}</script>
<script type="application/ld+json">{not json}</script>
</head><body><footer>185 Clingman Avenue &middot; <a href="tel:+18285550100">(828) 555-0100</a>
<a href="mailto:booking@hall.example?subject=hi">write</a> <a href="/calendar">Shows</a></footer></body></html>"""


def test_schema_org_events_in_a_page():
    entries, bad = sd.read_jsonld(LD_PAGE, "America/New_York", "https://hall.example/calendar")
    assert bad == 1
    assert [(e["title"], e["start"], e["venue"], e["price"], e["status"], e["url"], e["artists"]) for e in entries] == [
        ("Full Cord", T(2026, 12, 19, 20, 0), "The Hall", "$15–$20", "", "https://hall.example/e/full-cord", ["Full Cord"]),
        ("Old-Time Jam", T(2026, 12, 20, 15, 0), "", "Free", "cancelled", "", [])]


WITCH = """<html><body><div><p>DECEMBER 2026</p>
<p>SA 12/12 The Applebutter Express 4:30-7:30pm</p><p>WE 12/23 Witchgrass Wednesday Weekly Live Bluegrass Jam 7-9pm w/ Host Fil Pate</p>
<p>SU 1/3 Sunday Session w/ Host Josh Nelms &amp; friends 4-7pm</p><p>ALL SHOWS ARE SUBJECT TO CHANGE</p></div>
<div class="show"><span>Friday Dec 18 /</span><span>06:30PM</span><span>ZINGARA: The Tour</span><span>All ages</span></div>
</body></html>"""
WITCH_PATTERN = (r"^(?:MO|TU|WE|TH|FR|SA|SU) (?P<month>\d{1,2})/(?P<day>\d{1,2}) (?P<title>.+?) "
                 r"(?P<start>\d{1,2}(?::\d\d)?)-(?P<end>\d{1,2}(?::\d\d)?)(?P<half>[ap]m)(?P<tail>.*)$")


def test_a_rooms_own_pattern_finds_the_nights_in_its_pages_words():
    entries, note = sd.read_pattern(WITCH, WITCH_PATTERN, D(2026, 12, 18), "https://witch.example/about")
    assert note == ""
    assert [(e["start"], e["end"], e["title"], e["url"]) for e in entries] == [
        (T(2026, 12, 12, 16, 30), T(2026, 12, 12, 19, 30), "The Applebutter Express", "https://witch.example/about"),
        (T(2026, 12, 23, 19, 0), T(2026, 12, 23, 21, 0),
         "Witchgrass Wednesday Weekly Live Bluegrass Jam w/ Host Fil Pate", "https://witch.example/about"),
        (T(2027, 1, 3, 16, 0), T(2027, 1, 3, 19, 0), "Sunday Session w/ Host Josh Nelms & friends",
         "https://witch.example/about")]                      # January after December is next year's


def test_a_pattern_may_run_over_several_lines_and_name_its_month():
    pattern = r"^\w+day (?P<mon>[A-Z][a-z]{2}) (?P<day>\d{2}) /\n(?P<start>\d\d:\d\d)(?P<half>[AP]M)\n(?P<title>.+)$"
    entries, _ = sd.read_pattern(WITCH, pattern, D(2026, 12, 18), "https://hall.example/shows")
    assert [(e["start"], e["title"], e["timed"]) for e in entries] == [(T(2026, 12, 18, 18, 30), "ZINGARA: The Tour", True)]


# A honky-tonk's calendar, as Skinny Dennis's page wrote it on 18 Dec 2026: the day once, its nights under it.
TONK = """<div class="months"><span>December</span><span>January</span></div>
<div><p>9:00 PM</p><p>A BAND WITH NO DAY OVER IT</p></div>
<div class="day"><h3>SATURDAY, 12/19</h3>
<div><p>3:00 PM</p><p>HAPPIEST OF HAPPY HOURS FT. SANTA'S ICE COLD PICKERS</p><p>Happy hour 'til 6pm every Saturday</p><p>NO COVER</p></div>
<div><p>7:00 PM</p><p>ZG SMITH</p><p>$10 COVER | 21+</p></div>
<div><p>9:00 PM</p><p>THE COUNTRYSIDERS</p><p>$10 COVER</p></div></div>
<div class="day"><h3>SUNDAY, 12/20</h3>
<div><p>9:00 PM</p><p>LIVESTOCK SWING</p><p>NO COVER | 21+</p></div></div>
<div class="day"><h3>TUESDAY, 02/30</h3>
<div><p>9:00 PM</p><p>A BAND ON A DAY THAT IS NO DAY</p></div></div>
<div class="day"><h3>SATURDAY, 01/02</h3>
<div><p>11:00 PM</p><p>LATE ONES</p></div></div>"""
TONK_PATTERN = r"^(?:[A-Z]+DAY, (?P<month>\d{1,2})/(?P<day>\d{1,2})|(?P<start>\d{1,2}:\d\d) (?P<half>[AP]M)\n(?P<title>.+))$"


def test_a_day_said_once_is_the_day_of_the_nights_under_it():
    entries, note = sd.read_pattern(TONK, TONK_PATTERN, D(2026, 12, 18), "https://tonk.example/calendar/")
    assert note == ""
    assert [(e["start"], e["title"]) for e in entries] == [
        (T(2026, 12, 19, 15, 0), "HAPPIEST OF HAPPY HOURS FT. SANTA'S ICE COLD PICKERS"),
        (T(2026, 12, 19, 19, 0), "ZG SMITH"),
        (T(2026, 12, 19, 21, 0), "THE COUNTRYSIDERS"),
        (T(2026, 12, 20, 21, 0), "LIVESTOCK SWING"),
        (T(2027, 1, 2, 23, 0), "LATE ONES")]             # January under December is next year's
    # Left out, not guessed: the band above every day's line, and the one under a day that is no day,
    # which is not given to the Sunday before it.
    assert not [e for e in entries if "NO DAY" in e["title"]]


def test_hours_that_run_backwards_under_one_day_end_that_day():
    """re's guard: a day's line the pattern missed costs that day its nights; they do not land on the day before."""
    page = """<h3>SATURDAY, 12/19</h3><p>7:00 PM</p><p>ZG SMITH</p><p>9:00 PM</p><p>THE COUNTRYSIDERS</p>
<h3>NEW YEAR'S EVE EVE!</h3><p>3:00 PM</p><p>SANTA'S ICE COLD PICKERS</p><p>9:00 PM</p><p>COWTOWN COUNTDOWN</p>
<h3>MONDAY, 12/21</h3><p>8:00 PM</p><p>ROCK NITE</p><p>8:00 PM</p><p>ROCK NITE, ON THE PATIO</p>
<p>11:00 PM</p><p>LATE BAND</p><p>1:00 AM</p><p>LATER BAND</p><p>2:00 AM</p><p>LAST BAND</p>
<h3>TUESDAY, 12/22</h3><p>5:00 PM</p><p>POP A TOP</p>"""
    entries, note = sd.read_pattern(page, TONK_PATTERN, D(2026, 12, 18), "https://tonk.example/calendar/")
    assert note == ""
    assert [(e["start"], e["title"]) for e in entries] == [
        (T(2026, 12, 19, 19, 0), "ZG SMITH"),
        (T(2026, 12, 19, 21, 0), "THE COUNTRYSIDERS"),          # and not the two bands of the day whose line was missed
        (T(2026, 12, 21, 20, 0), "ROCK NITE"),
        (T(2026, 12, 21, 20, 0), "ROCK NITE, ON THE PATIO"),    # the same hour twice is two stages, not a day gone by
        (T(2026, 12, 21, 23, 0), "LATE BAND"),                  # the sets after midnight end their day, and are left out
        (T(2026, 12, 22, 17, 0), "POP A TOP")]


def test_a_pattern_whose_every_night_names_its_own_day_reads_as_it_did():
    """A day's line changes nothing for an expression that never meets one: the three St. Pete rooms' kind."""
    entries, _ = sd.read_pattern(WITCH, WITCH_PATTERN, D(2026, 12, 18), "https://witch.example/about")
    assert len(entries) == 3 and all(e["title"] for e in entries)
    # A night that names a month and no day of it is still left out: it does not fall under the last day's line.
    page = "<p>SATURDAY, 12/19</p><p>Dec</p><p>9:00 PM</p><p>HALF A DATE</p>"
    half = r"^(?:[A-Z]+DAY, (?P<month>\d{1,2})/(?P<day>\d{1,2})|(?P<mon>[A-Z][a-z]{2})\n(?P<start>\d{1,2}:\d\d) (?P<half>[AP]M)\n(?P<title>.+))$"
    assert sd.read_pattern(page, half, D(2026, 12, 18), "x") == ([], "")


def test_a_look_behind_must_be_of_one_width_which_is_why_a_day_line_needs_the_readers_help():
    """
    Python's re looks behind only by a fixed width. Cannery Hall's pattern does (a name is the line after a
    TICKETS button). "The nearest day's line above this night" is a look-behind of any length, and re
    refuses it: so the reader carries the day down, and a pattern that tries the other way is told so.
    """
    page = "<p>TICKETS</p><p>Big Mo</p><p>January 21</p><p>TICKETS</p><p>Sparkbird</p><p>February 11</p>"
    fixed = r"(?<=TICKETS\n)(?P<title>.+)\n(?P<mon>[A-Z][a-z]+) (?P<day>\d{1,2})$"
    entries, note = sd.read_pattern(page, fixed, D(2026, 12, 18), "x")
    assert note == "" and [(e["start"].date(), e["title"]) for e in entries] == [(D(2027, 1, 21), "Big Mo"),
                                                                              (D(2027, 2, 11), "Sparkbird")]
    any_length = r"(?<=^[A-Z]+DAY, (?P<month>\d{1,2})/(?P<day>\d{1,2})\n(?:.*\n)*?)(?P<start>\d{1,2}:\d\d) (?P<half>[AP]M)\n(?P<title>.+)$"
    assert sd.read_pattern(TONK, any_length, D(2026, 12, 18), "x") == ([], "the room's pattern is not a regular expression")


def test_a_time_said_once_is_both_ends_unless_the_first_hour_is_the_later():
    time = sd.dt.time
    assert sd.pattern_times("7", "9", "pm") == (time(19, 0), time(21, 0))
    assert sd.pattern_times("11", "1", "am") == (time(23, 0), time(1, 0))
    assert sd.pattern_times("10", "2", "pm") == (time(10, 0), time(14, 0))
    assert sd.pattern_times("12", "3", "pm") == (time(12, 0), time(15, 0))
    assert sd.pattern_times("4:20", "7:37", "PM") == (time(16, 20), time(19, 37))
    assert sd.pattern_times("19:30", "", "") == (time(19, 30), None)
    assert sd.pattern_times("", "9", "pm") == (None, None)
    assert sd.pattern_times("13", "", "pm") == (None, None)


def test_a_pattern_that_is_broken_or_never_finishes_is_said_not_obeyed():
    assert sd.read_pattern(WITCH, "(unclosed", D(2026, 12, 18), "x") == ([], "the room's pattern is not a regular expression")
    slow = "<p>" + "a" * 40 + "!</p>"
    entries, note = sd.read_pattern(slow, r"^(?P<title>(a+)+)$(?P<month>1)(?P<day>1)", D(2026, 12, 18), "x", seconds=1)
    assert entries == [] and note == "the room's pattern did not finish in 1 seconds and was given up on"


def test_a_pattern_stands_before_the_ladder_and_its_silence_is_said():
    net = FakeNet({"https://witch.example/about": WITCH, "https://hall.example/calendar": LD_PAGE})
    got = sd.read_calendar(net, "https://witch.example/about", "America/New_York", D(2026, 12, 18), D(2026, 12, 31), WITCH_PATTERN)
    assert got["reader"] == "pattern" and len(got["entries"]) == 3
    changed = sd.read_calendar(net, "https://hall.example/calendar", "America/New_York", D(2026, 12, 18), D(2026, 12, 31), WITCH_PATTERN)
    assert changed["reader"] == "jsonld" and changed["notes"] == ["the room's own pattern met nothing on its page", "1 blocks of markup were not JSON"]


# The North End Taphouse's schedule, as its Apps Script draws it (20 Dec 2026), cut short.
SHEET = """<!DOCTYPE html><html><head><style>.event-title { font-weight: 800; }</style></head><body>
<div class="month-card"><h2 class="month-title">December</h2><div class="month-subtitle">Live Music Schedule</div>
<div class="event-tile"><div class="event-day-name">SUN</div><div class="event-day-number">20</div>
<div class="event-title">T&#39;was – By Matt Hobbs and Travis Sharp</div><div class="event-time">7:00 PM - 9:00 PM</div>
<div class="event-description">Interactive Xmas Fun</div></div>
<div class="event-tile"><div class="event-day-name">MON</div><div class="event-day-number">21</div>
<div class="event-title">Open Jam</div><div class="event-time">5:30 PM - 7:30 PM</div></div></div>
<div class="month-card"><h2 class="month-title">January</h2>
<div class="event-tile"><div class="event-day-name">SAT</div><div class="event-day-number">2</div>
<div class="event-title">Hot Tonic</div><div class="event-time">6:30 PM - 9:30 PM</div></div></div></body></html>"""
SHEET_PATTERN = (r"^(?P<mon>January|February|March|April|May|June|July|August|September|October|November|December)$"
                 r"|^(?:SUN|MON|TUE|WED|THU|FRI|SAT)\n(?P<day>\d{1,2})\n(?P<title>[^\n]+)\n"
                 r"(?P<start>\d{1,2}:\d\d) (?P<starthalf>[AP]M) - (?P<end>\d{1,2}:\d\d) (?P<half>[AP]M)$")
EXEC = "https://script.google.com/macros/s/AKfyc-Example_1/exec"


def as_js_string(text):
    """A string as Apps Script writes it into its page: every character that could close a tag or a string, escaped."""
    out = []
    for ch in text:
        if ch in '<>="\'&\\/' or ord(ch) < 32:
            out.append("\\x%02x" % ord(ch) if ch != "\n" else "\\n")
        elif ord(ch) > 126:
            out.append("\\u%04x" % ord(ch))
        else:
            out.append(ch)
    return "".join(out)


def apps_script_page(user_html):
    init = json.dumps({"functionNames": [], "userHtml": user_html, "ncc": "x"})
    return ('<!doctype html><html><head><script nonce="n">var a = 1;</script></head><body><script nonce="n">'
            'goog.script.init("%s", "", undefined, true, false);</script></body></html>' % as_js_string(init))


def test_a_pattern_takes_a_months_heading_for_the_days_under_it():
    entries, note = sd.read_pattern(SHEET, SHEET_PATTERN, D(2026, 12, 20), "https://tap.example/schedule")
    assert note == ""
    assert [(e["start"], e["end"], e["title"]) for e in entries] == [
        (dt.datetime(2026, 12, 20, 19, 0), dt.datetime(2026, 12, 20, 21, 0), "T'was – By Matt Hobbs and Travis Sharp"),
        (dt.datetime(2026, 12, 21, 17, 30), dt.datetime(2026, 12, 21, 19, 30), "Open Jam"),
        (dt.datetime(2027, 1, 2, 18, 30), dt.datetime(2027, 1, 2, 21, 30), "Hot Tonic")]
    # A night that names its day before any month's line is left out: its month is not guessed.
    headless = SHEET.replace("<h2 class=\"month-title\">December</h2>", "")
    assert [e["title"] for e in sd.read_pattern(headless, SHEET_PATTERN, D(2026, 12, 20), "x")[0]] == ["Hot Tonic"]


def test_an_apps_script_page_gives_up_the_page_it_draws_and_nothing_else_does():
    assert sd.apps_script_html(apps_script_page(SHEET)) == SHEET
    assert sd.apps_script_html("<html>no script here</html>") == ""
    assert sd.apps_script_html('goog.script.init("\\x7bnot json", "");') == ""
    assert sd.apps_script_html('goog.script.init("\\x7b\\x22userHtml\\x22:3\\x7d", "");') == ""


def test_a_schedule_framed_from_an_apps_script_is_read_by_the_rooms_pattern():
    # GoDaddy's builder writes the room's embed into the iframe's srcDoc, escaped, and draws it in the browser.
    outer = ('<html><body><h1>Events &amp; Music Schedule</h1><iframe src="javascript: window.frameElement.getAttribute('
             '&quot;srcdoc&quot;);" srcDoc="&lt;body&gt;&lt;iframe\nsrc=&quot;%s&quot;\nwidth=&quot;100%%&quot;&gt;'
             '&lt;/iframe&gt;&lt;/body&gt;"></iframe></body></html>' % EXEC)
    net = FakeNet({"https://tap.example/schedule": outer, EXEC: apps_script_page(SHEET)})
    got = sd.read_calendar(net, "https://tap.example/schedule", "America/New_York", D(2026, 12, 20), D(2027, 1, 2),
                           SHEET_PATTERN)
    assert got["reader"] == "pattern" and got["feed"] == EXEC and got["notes"] == []
    assert [e["title"] for e in got["entries"]] == ["T'was – By Matt Hobbs and Travis Sharp", "Open Jam", "Hot Tonic"]
    assert all(e["url"] == "https://tap.example/schedule" for e in got["entries"])  # a night links the room's page
    # Without a pattern, and with nothing else to read in it, the frame is said to have been looked in.
    plain = sd.read_calendar(net, "https://tap.example/schedule", "America/New_York", D(2026, 12, 20), D(2027, 1, 2))
    assert plain["reader"] == "" and plain["notes"] == ["nothing here a machine can read"]
    # A frame whose address gives nothing to read is said so.
    gone = FakeNet({"https://tap.example/schedule": outer})
    missed = sd.read_calendar(gone, "https://tap.example/schedule", "America/New_York", D(2026, 12, 20), D(2027, 1, 2),
                              SHEET_PATTERN)
    assert missed["reader"] == "" and missed["notes"][:2] == [
        "an Apps Script schedule is framed in the page but did not read", "the room's own pattern met nothing on its page"]


# Ruth Eckerd Hall's event list, as its carbonhouse site draws it (20 Dec 2026), cut to three nights and the
# template its search box fills in the browser.
CARBON = """<template id="search_events_template"><div class="eventItem entry small clearfix"><h3><a :href="data.full_url">{{decodeURI(data.name)}}</a></h3></div></template>
<div class="eventList__wrapper list" id="list">
<div class="eventItem entry holiday home featured clearfix">
<div class="thumb"><a href="https://hall.example/events/detail/celtic-angels" title="More Info for Celtic Angels Christmas"><img src="x.png"/></a></div>
<div class="info clearfix"><div class="date">
<span class="m-date__singleDate"><span class="m-date__weekday">Sunday </span><span class="m-date__month">Dec </span><span class="m-date__day">20</span><span class="m-date__hour"> 7:00 PM</span></span></div>
<div
    class="location venue-2">
    Nancy &amp; David Bilheimer Capitol Theatre</div>
<h3
    class="title  ">
    <a href="https://hall.example/events/detail/celtic-angels" title="More Info">Celtic Angels Christmas</a></h3>
<div class="buttons"><a href="https://secure.hall.example/1/2" class="tickets onsalenow ">Buy Tickets</a></div></div></div>
<div class="eventItem entry clearfix">
<div class="info clearfix"><div class="date"><span class="m-date__singleDate"><span class="m-date__weekday">Sunday </span><span class="m-date__month">Jan </span><span class="m-date__day">3</span><span class="m-date__hour"> 7:00 PM</span></span></div>
<div class="location venue-2">Nancy &amp; David Bilheimer Capitol Theatre</div>
<h3 class="title"><a href="/events/detail/donna-the-buffalo" title="More Info">Donna The Buffalo</a></h3>
<div class="buttons"><a href="https://secure.hall.example/3/4" class="tickets soldout">Sold Out</a></div></div></div>
<div class="eventItem entry clearfix">
<div class="info clearfix"><div class="date"><span class="m-date__rangeFirst"><span class="m-date__month">Jan </span><span class="m-date__day">16</span></span> - <span class="m-date__rangeLast"><span class="m-date__month">Jan </span><span class="m-date__day">17</span></span></div>
<div class="location venue-1">Ruth Eckerd Hall</div>
<h3 class="title title-withTagline"><a href="https://hall.example/events/detail/nutcracker" title="More Info">The Nutcracker</a></h3>
<h4 class="tagline">with the orchestra</h4></div></div>
</div>"""


def test_the_carbonhouse_event_list_names_each_nights_room():
    entries = sd.read_carbonhouse(CARBON, D(2026, 12, 20), "https://hall.example/events")
    assert [(e["start"], e["timed"], e["venue"], e["title"], e["url"], e["status"]) for e in entries] == [
        (dt.datetime(2026, 12, 20, 19, 0), True, "Nancy & David Bilheimer Capitol Theatre", "Celtic Angels Christmas",
         "https://hall.example/events/detail/celtic-angels", ""),
        (dt.datetime(2027, 1, 3, 19, 0), True, "Nancy & David Bilheimer Capitol Theatre", "Donna The Buffalo",
         "https://hall.example/events/detail/donna-the-buffalo", "sold out"),
        # A run of days is laid on its first, and with no hour it is untimed.
        (dt.datetime(2027, 1, 16, 0, 0), False, "Ruth Eckerd Hall", "The Nutcracker",
         "https://hall.example/events/detail/nutcracker", "")]
    net = FakeNet({"https://hall.example/events": CARBON})
    got = sd.read_calendar(net, "https://hall.example/events", "America/New_York", D(2026, 12, 20), D(2027, 1, 2))
    assert got["reader"] == "carbonhouse" and len(got["entries"]) == 3 and got["notes"] == []


def test_an_answer_gzipped_unasked_is_unpacked_and_so_is_a_copy_kept_from_before(tmp_path, open_door):
    page = "<html><body>" + CARBON + "</body></html>"
    pages = {"https://hall.example/events": gzip.compress(page.encode())}
    net = sd.Net(tmp_path, budget=60, opener=FakeOpener(pages))
    got = net.get("https://hall.example/events")
    assert got.text == page
    assert (tmp_path / "raw").exists() and not any(p.read_bytes()[:2] == sd.GZIP_MAGIC for p in (tmp_path / "raw").glob("*.bin"))
    # A copy kept still gzipped, by the tool before this, reads as its page too.
    assert sd.Fetched("u", "u", 200, "text/html", gzip.compress(b"<p>kept</p>"), "2026-12-20T00:00:00Z").text == "<p>kept</p>"
    # Not gzipped, or only looking it, stays as it is; and an answer that would unpack past the limit is refused.
    assert sd.inflated(b"<p>plain</p>") == b"<p>plain</p>" and sd.inflated(sd.GZIP_MAGIC + b"junk") == sd.GZIP_MAGIC + b"junk"
    with pytest.raises(podcast_net.UnsafeFeedURL):
        sd.inflated(gzip.compress(b"a" * 1000), most=100)


LIST_PAGE = """<html><head>%s</head><body><h1>Fogartyville</h1>
%s
</body></html>"""
LIST_PATTERN = r"^(?P<day>\d{2})\n(?P<mon>Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (?P<year>\d{4})\n(?P<title>[^\n]+)$"


def listing(nights, next_url=""):
    link = '<link rel="next" href="%s" />' % next_url if next_url else ""
    return LIST_PAGE % (link, "".join("<div>%s</div><div>%s</div><h3>%s</h3>" % n for n in nights))


def test_a_rooms_pattern_reads_its_lists_next_pages_while_they_are_inside_the_days_wanted():
    one = "https://wslr.example/eventtype/fogartyville/"
    two, three = one + "page/2/", one + "page/3/"
    net = FakeNet({one: listing([("20", "Dec 2026", "Betty Fox Band"), ("02", "Jan 2027", "The Shaelyn Band")], "/eventtype/fogartyville/page/2/"),
                   two: listing([("03", "Jan 2027", "Antsy McClain"), ("08", "Jan 2027", "David Wilcox")], three),
                   three: listing([("09", "Jan 2027", "Claudia Schmidt")])})
    got = sd.read_calendar(net, one, "America/New_York", D(2026, 12, 20), D(2027, 1, 2), LIST_PATTERN)
    assert got["reader"] == "pattern" and got["notes"] == ["2 pages of the list"]
    assert [e["title"] for e in got["entries"]] == ["Betty Fox Band", "The Shaelyn Band", "Antsy McClain", "David Wilcox"]
    assert three not in net.asked and all(e["url"] == one for e in got["entries"])  # past the days wanted: not asked
    # A next page that gives nothing is said, and what came before stands.
    gone = FakeNet({one: listing([("20", "Dec 2026", "Betty Fox Band")], two)})
    got = sd.read_calendar(gone, one, "America/New_York", D(2026, 12, 20), D(2027, 1, 2), LIST_PATTERN)
    assert [e["title"] for e in got["entries"]] == ["Betty Fox Band"] and got["notes"] == ["page 2 of the list did not read"]
    # A page that names itself as the next is read once.
    looped = FakeNet({one: listing([("20", "Dec 2026", "Betty Fox Band")], one)})
    got = sd.read_calendar(looped, one, "America/New_York", D(2026, 12, 20), D(2027, 1, 2), LIST_PATTERN)
    assert len(got["entries"]) == 1 and got["notes"] == [] and looped.asked.count(one) == 1


RHP = """<div class = "row"><div class = "col-12 eventWrapper rhpSingleEvent rhp-event__single-event--grid h-100 p-0">
<div id="eventDate" class = "mb-0 eventMonth singleEventDate text-uppercase "> Fri, Dec 18</div>
<a id = "eventTitle" class="url" href="https://hall.example/event/honeycutters/" title="Amanda Anne Platt &#038; The Honeycutters" rel="bookmark"><h2> Amanda Anne Platt &#038; The Honeycutters </h2></a>
<div class = "eventsColor eventDoorStartDate d-flex"><i class="clock"></i><span class = "font0by75"> Doors: 7 pm // Show: 8 pm </span></div>
<span class="rhp-event__cost-text--grid"> $27.41 to $35.65 </span>
<a class="venueLink" href="https://hall.example/venue/hall/" title="Music Hall" >Music Hall</a></div>
<div class = "col-12 eventWrapper rhpSingleEvent h-100"><div class = "singleEventDate"> Sat, Jan 2</div>
<a class="url" id = "eventTitle" title="Traditional Irish Session" href="/event/irish/"><h2>Traditional Irish Session</h2></a>
<div class = "eventDoorStartDate"><span> Show: 3:30 pm </span></div><span class="rhp-event__cost-text--grid"> Free </span>
<span class="badge">Sold Out</span></div></div>"""


def test_the_rockhouse_show_list():
    entries = sd.read_rhp(RHP, D(2026, 12, 18), "https://hall.example/calendar/")
    assert [(e["start"], e["title"], e["venue"], e["price"], e["status"], e["url"]) for e in entries] == [
        (T(2026, 12, 18, 20, 0), "Amanda Anne Platt & The Honeycutters", "Music Hall", "$27.41 to $35.65", "",
         "https://hall.example/event/honeycutters/"),
        (T(2027, 1, 2, 15, 30), "Traditional Irish Session", "", "Free", "sold out", "https://hall.example/event/irish/")]
    net = FakeNet({"https://hall.example/calendar/": RHP})
    assert sd.read_calendar(net, "https://hall.example/calendar/", "America/New_York", D(2026, 12, 18), D(2026, 12, 31))["reader"] == "rhp"


def test_the_events_manager_plugins_own_feed_is_tried_where_it_draws_the_page():
    net = FakeNet({"https://pub.example/events/": '<div class="em-list em-events-list" id="em-events-list-1"></div>',
                   "https://pub.example/events.ics": (ICS, "text/calendar")})
    got = sd.read_calendar(net, "https://pub.example/events/", "America/New_York", D(2026, 12, 18), D(2026, 12, 31))
    assert got["reader"] == "ical" and got["feed"] == "https://pub.example/events.ics"


# -- one calendar address, read the one way it can be -------------------------------------------------------

class FakeNet:
    def __init__(self, pages, fetched="2026-12-18T20:00:00Z"):
        self.pages, self.asked, self.problems, self.untried = pages, [], [], []
        self.fetched = fetched      # when every page here was read: two in the afternoon in Nashville

    def get(self, url):
        self.asked.append(url)
        if url not in self.pages:
            return None
        body, ctype = self.pages[url] if isinstance(self.pages[url], tuple) else (self.pages[url], "text/html")
        if not isinstance(body, str):
            body = json.dumps(body)
        return sd.Fetched(url, url, 200, ctype, body.encode(), self.fetched)

    def missed(self, url):
        return (getattr(self, "misses", None) or {}).get(url)


WINDOW = ("America/Chicago", D(2026, 12, 18), D(2026, 12, 31))


def test_a_page_that_names_a_dostuff_feed_is_read_from_the_feed_page_by_page():
    second = {"paging": {"total_pages": 2}, "event_groups": [{"events": [
        {"title": "Later", "begin_time": "2027-01-05T19:00:00-06:00", "venue": {"title": "X"}}]}]}
    net = FakeNet({
        "https://assoc.example/calendar": '<p>hi</p><dostuff-calendar endpoint="https://partner.do615.com/mvan.json" layout="grid">',
        "https://partner.do615.com/mvan.json": DOSTUFF,
        "https://partner.do615.com/mvan.json?page=2": second})
    got = sd.read_calendar(net, "https://assoc.example/calendar", *WINDOW)
    assert got["reader"] == "dostuff" and got["feed"] == "https://partner.do615.com/mvan.json"
    assert [e["title"] for e in got["entries"]] == ["East Nash Grass", "Polar Express (2004)", "Later"]
    assert net.asked[-1].endswith("page=2")


def test_the_ladder_takes_the_first_reader_that_fits_and_says_when_none_does():
    tribe_page = '<div class="tribe-events">…</div>' + LD_PAGE
    net = FakeNet({
        "https://bar.example/events/": tribe_page,
        "https://bar.example/wp-json/tribe/events/v1/events?per_page=50&start_date=2026-12-18": TRIBE,
        "https://hall.example/calendar": LD_PAGE,
        "https://patch.example/": '<iframe src="https://calendar.google.com/calendar/embed?src=patch%40gmail.com&amp;ctz=America%2FNew_York"></iframe>',
        "https://calendar.google.com/calendar/ical/patch%40gmail.com/public/basic.ics": (ICS, "text/calendar"),
        "https://feed.example/cal.ics": (ICS, "text/calendar; charset=utf-8"),
        "https://nothing.example/": "<html><body>Follow us for shows!</body></html>"})
    assert sd.read_calendar(net, "https://bar.example/events/", *WINDOW)["reader"] == "tribe"
    assert sd.read_calendar(net, "https://hall.example/calendar", *WINDOW)["reader"] == "jsonld"
    patch = sd.read_calendar(net, "https://patch.example/", *WINDOW)
    assert patch["reader"] == "ical" and "basic.ics" in patch["feed"]
    assert sd.read_calendar(net, "https://feed.example/cal.ics", *WINDOW)["reader"] == "ical"
    nothing = sd.read_calendar(net, "https://nothing.example/", *WINDOW)
    assert nothing["reader"] == "" and nothing["notes"] == ["nothing here a machine can read"]
    gone = sd.read_calendar(net, "https://gone.example/", *WINDOW)
    assert gone["reader"] == "" and gone["notes"] == ["not fetched"]


def test_a_calendar_its_site_said_no_to_says_why_and_one_that_may_yet_answer_does_not():
    net = FakeNet({})
    net.misses = {"https://bowl.example/": {"why": "HTTP 403 Forbidden", "answered": True, "count": 1},
                  "https://shut.example/": {"why": "robots.txt says no", "answered": True, "count": 1},
                  "https://slow.example/": {"why": "TimeoutError: timed out", "answered": False, "count": 2}}
    assert sd.read_calendar(net, "https://bowl.example/", *WINDOW)["notes"] == ["not fetched: HTTP 403 Forbidden"]
    assert sd.read_calendar(net, "https://shut.example/", *WINDOW)["notes"] == ["not fetched: robots.txt says no"]
    # A failure that may pass, and an address never asked, are "not fetched" and no more.
    assert sd.read_calendar(net, "https://slow.example/", *WINDOW)["notes"] == ["not fetched"]
    assert sd.read_calendar(net, "https://new.example/", *WINDOW)["notes"] == ["not fetched"]


# -- the build --------------------------------------------------------------------------------------------

def a_wiki():
    return {
        "read": "2026-12-18T20:00:00Z", "head": {"number": 26659500, "timestamp": 1797624000},
        "scenes": {"Nashville": {"params": {"timezone": "America/Chicago"},
                                 "sources": ["https://assoc.example/calendar"]},
                   "Nowhere": {"params": {}, "sources": []}},
        "venues": {
            "Dee's Country Cocktail Lounge": {"params": {"scene": "Nashville", "calendar": "https://dees.example/shows",
                                                        "address": "102 E Palestine Ave"}, "rules": [], "strange_rules": []},
            "The Station Inn": {"params": {"scene": "Nashville, TN"}, "proposed": True, "rules": [], "strange_rules": []},
            "Elsewhere Hall": {"params": {"scene": "Denver", "calendar": "https://else.example/"}, "rules": [], "strange_rules": []}},
        "venue_redirects": {"Dee's": "Dee's Country Cocktail Lounge"},
        "leads_to": {"Nashville, TN": "Nashville", "Nashville": "Nashville"},
        "recurring": {
            "Sunday jam at The Station Inn": {"params": {"type": "Jam", "venue": "The Station Inn", "scene": "Nashville",
                                                         "weekday": "Sunday", "start": "8 pm", "admission": "Free"}},
            "Every other Tuesday somewhere": {"params": {"type": "Jam", "scene": "Nashville", "weekday": "Tuesday",
                                                         "recurrence": "Every other week", "location": "A porch"}}},
        "festivals": {}, "editions": {},
        "shows": {"Show:Somebody-26660400": {"params": {"artists": "[[Sierra Hull]]", "venue": "The Station Inn",
                                                        "blockheight": "26660400", "show_time": "9:00 PM"}}},
        "pickers": {"Sierra Hull": {"scene": "Nashville", "proposed": False},
                    "John Mailander": {"scene": "Nashville, TN", "proposed": False},
                    "Billy Strings": {"scene": "Michigan", "proposed": False}},
        "names": {"sierra hull": "Sierra Hull", "east nash grass": "East Nash Grass"},
        "leads": {},
    }


def a_net():
    own = {"event_groups": [{"events": [
        {"title": "East Nash Grass", "begin_time": "2026-12-18T19:00:00-06:00", "permalink": "/e/eng",
         "ticket_info": "$10 at the door", "venue": {"title": "Dee's"}}]}]}
    listing = {"paging": {"total_pages": 1}, "event_groups": [{"events": DOSTUFF["event_groups"][0]["events"] + [
        {"title": "Sunday Bluegrass Jam", "begin_time": "2026-12-20T20:00:00-06:00", "permalink": "/e/jam",
         "venue": {"title": "The Station Inn"}},
        {"title": "A Band", "begin_time": "2026-12-19T21:00:00-06:00", "venue": {"title": "Rudy's Jazz Room"}}]}]}
    return FakeNet({"https://dees.example/shows": own,
                    "https://assoc.example/calendar": '<dostuff-calendar endpoint="https://partner.do615.com/mvan.json">',
                    "https://partner.do615.com/mvan.json": listing})


def rows(data):
    out = []
    for event in data["events"]:
        row = dict(zip(data["cols"], event))
        row["venue_page"] = row["venue"] if row["venue_page"] == "=" else row["venue_page"]
        row["kind"] = row["kind"] or "show"
        out.append(row)
    return out


def test_a_scene_is_built_from_its_pages_and_calendars():
    data, log = sd.build_scene("Nashville", a_wiki(), a_net(), D(2026, 12, 18), 14)
    got = rows(data)
    by_title = {row["title"]: row for row in got}

    # Dee's keeps its own calendar and it was read, so the listing's line for Dee's is left out: one row.
    eng = [row for row in got if row["title"] == "East Nash Grass"]
    assert len(eng) == 1
    assert eng[0]["venue_page"] == "Dee's Country Cocktail Lounge" and eng[0]["price"] == "$10 at the door"
    assert eng[0]["status"] == ""                               # the listing's "sold out" is not the room's word
    assert eng[0]["known"] == ["East Nash Grass"]
    assert data["events"][0][data["cols"].index("venue_page")] in ("=", "")     # kept short in the file
    assert data["sources"][eng[0]["src"]]["page"] == "Dee's Country Cocktail Lounge"

    # A standing night takes the calendar's line for its own hour, and stays a jam with a page.
    jams = [row for row in got if row["page"] == "Sunday jam at The Station Inn"]
    assert [row["date"] for row in jams] == ["2026-12-20", "2026-12-27"]
    assert jams[0]["kind"] == "jam" and jams[0]["url"] == "https://do615.com/e/jam" and jams[0]["start"] == "20:00"
    assert "Sunday Bluegrass Jam" not in by_title

    # A show a person wrote down is placed by its block: 900 blocks after the head is three hours on.
    show = by_title["Sierra Hull"]
    assert (show["date"], show["start"], show["page"]) == ("2026-12-18", "21:00", "Show:Somebody-26660400")
    assert show["known"] == ["Sierra Hull"]

    # A name with no page is kept as written and said in the log; nothing guesses which room it is.
    assert by_title["A Band"]["venue"] == "Rudy's Jazz Room" and by_title["A Band"]["venue_page"] == ""
    assert data["unplaced"] == [{"name": "Franklin Theatre", "nights": 1}, {"name": "Rudy's Jazz Room", "nights": 1}]
    assert "no page or redirect is titled 'Rudy's Jazz Room' (1 nights)" in log

    # A listing's own links are kept short against its site.
    listing = next(i for i, s in enumerate(data["sources"]) if s["page"] == "Nashville")
    assert data["sources"][listing]["base"] == "https://do615.com" and data["sources"][listing]["reader"] == "dostuff"
    assert by_title["Polar Express (2004)"]["src"] == listing

    # The scene's rooms and pickers come through its other spelling's redirect; another scene's do not.
    # Rooms are in order of how much is on: the Station Inn's two jams and a show come before Dee's one night.
    assert [(v["page"], v["count"]) for v in data["venues"]] == [("The Station Inn", 3), ("Dee's Country Cocktail Lounge", 1)]
    assert data["venues"][0]["proposed"] is True and data["venues"][1]["reader"] == "dostuff"
    assert data["pickers"] == ["John Mailander", "Sierra Hull"]
    assert [(n["page"], n["placed"]) for n in data["standing"]] == \
        [("Every other Tuesday somewhere", False), ("Sunday jam at The Station Inn", True)]
    assert data["meta"] == {"read": "2026-12-18T20:00:00Z", "block": 26659500, "from": "2026-12-18", "days": 14}


PUB, PUB_FEED = "https://pub.example/whats-on/", "https://pub.example/functions/music"
PUB_PATTERN = (r'"name": "(?P<title>[^"]+)",\n"start": "(?P<year>\d{4})-(?P<month>\d\d)-(?P<day>\d\d)T(?P<start>\d\d:\d\d)",\n'
               r'"end": "[\d-]+T(?P<end>\d\d:\d\d)"')


def test_a_page_its_own_script_fills_in_is_read_from_the_address_its_room_names():
    """Mary Margaret's, 26 Dec 2026: "Live music" in the page's words, and who plays in a list its script asks for."""
    page = "<p>Friday</p><p>Live music 9pm</p><script src=/js/music.js></script>"
    shows = r'{"shows":[{"name":"Cage O\u2019Hanlon","start":"2026-12-20T19:00","end":"2026-12-20T22:00"},' \
            r'{"name":"Karaoke","start":"2026-12-21T21:30","end":"2026-12-21T23:55"}]}'
    net = FakeNet({PUB: page, PUB_FEED: (shows, "application/json")})
    window = ("America/New_York", D(2026, 12, 18), D(2026, 12, 31))
    got = sd.read_calendar(net, PUB, *window, PUB_PATTERN, PUB_FEED)
    assert (got["reader"], got["feed"], got["notes"]) == ("pattern", PUB_FEED, [])
    assert [(e["start"], e["end"], e["title"], e["url"]) for e in got["entries"]] == [
        (T(2026, 12, 20, 19, 0), T(2026, 12, 20, 22, 0), "Cage O\u2019Hanlon", PUB),      # each links the page people read
        (T(2026, 12, 21, 21, 30), T(2026, 12, 21, 23, 55), "Karaoke", PUB)]
    assert net.asked == [PUB_FEED]
    changed = sd.read_calendar(FakeNet({PUB: page, PUB_FEED: "[]"}), PUB, *window, PUB_PATTERN, PUB_FEED)
    assert (changed["reader"], changed["notes"]) == ("", ["the room's own pattern met nothing in its feed"])
    assert sd.read_calendar(FakeNet({PUB: page}), PUB, *window, PUB_PATTERN, PUB_FEED)["notes"] == ["not fetched"]
    # A feed with no pattern to read it by, or one that is no web address, leaves the page read as any other.
    for pattern, feed in (("", PUB_FEED), (PUB_PATTERN, "/functions/music")):
        plain = FakeNet({PUB: page, PUB_FEED: shows})
        assert sd.read_calendar(plain, PUB, *window, pattern, feed)["feed"] == PUB and PUB_FEED not in plain.asked


def test_a_rooms_feed_goes_from_its_page_to_the_scene():
    wiki = inn_wiki()
    wiki["venues"]["The Station Inn"].update(pattern=PUB_PATTERN, feed=PUB_FEED)
    net = FakeNet({PUB_FEED: '{"shows":[{"name":"A Band","start":"2026-12-19T20:00","end":"2026-12-19T22:00"}]}'})
    data, _ = sd.build_scene("Nashville", wiki, net, D(2026, 12, 18), 14)
    assert nights(data) == [("2026-12-19", "20:00", "A Band")]
    source = inn_of(data)
    assert (source["url"], source["feed"], source["kept"]) == (INN, PUB_FEED, 1)


def pictured_wiki(picture="https://inn.example/up/dec-2026.webp", calendar=True):
    """The Station Inn, whose month is a picture: Ruby's Elixir's case, 29 Dec 2026."""
    wiki = inn_wiki()
    if not calendar:
        wiki["venues"]["The Station Inn"]["params"].pop("calendar")
    source = """<proposed by="Magent">
{{Calendar picture|venue=The Station Inn|image=Inn.webp|picture=%s|nights=
{{Calendar night|date=2026-12-18|start=18:30|end=21:30|act=Sierra Hull|night=Blues Open Mic}}
{{Calendar night|date=2026-12-18|start=22:00|end=02:00|act=Magic the Band}}
{{Calendar night|date=2026-12-19|night=Closed}}
{{Calendar night|date=the 20th|act=Nobody}}
}}
</proposed>""" % picture
    wiki["pictures"] = {"Calendar:The Station Inn/2026-12": {
        "params": sd.template_calls(source, ["Calendar picture"])[0][1], "proposed": True,
        "nights": [call[1] for call in sd.template_calls(source, ["Calendar night"])]}}
    return wiki


def test_a_room_whose_calendar_is_a_picture_is_read_from_the_page_that_wrote_it_out():
    page = '<img src="http://inn.example/up/dec-2026.webp">'
    empty = "https://inn.example/events"
    data, log = sd.build_scene("Nashville", pictured_wiki(), FakeNet({empty: page}), D(2026, 12, 18), 14)
    got = [(row["date"], row["start"], row["end"], row["title"], row["kind"], row["url"], row["known"]) for row in rows(data)]
    link = "/wiki/Calendar:The_Station_Inn/2026-12"
    assert got == [("2026-12-18", "18:30", "21:30", "Sierra Hull (Blues Open Mic)", "open mic", link, ["Sierra Hull"]),
                   ("2026-12-18", "22:00", "02:00", "Magic the Band", "show", link, []),
                   ("2026-12-19", "", "", "Closed", "show", link, [])]
    assert "Calendar:The Station Inn/2026-12: 1 lines give no day or no act" in log
    source = data["sources"][0]
    assert (source["page"], source["reader"], source["found"], source["kept"], source["base"]) == \
        ("The Station Inn", "picture", 3, 3, "https://pickipedia.xyz")
    assert next(v for v in data["venues"] if v["page"] == "The Station Inn")["reader"] == "picture"
    # A room with no calendar= of its own, one that lives on Instagram, is laid the same way.
    bare, _ = sd.build_scene("Nashville", pictured_wiki(calendar=False), FakeNet({}), D(2026, 12, 18), 14)
    assert nights(bare) == nights(data)


def test_a_rooms_rules_hold_for_the_lines_of_its_picture_too():
    wiki = pictured_wiki()
    wiki["venues"]["The Station Inn"]["rules"] = [("skip", "title", "blues open mic")]
    data, _ = sd.build_scene("Nashville", wiki, FakeNet({}), D(2026, 12, 18), 14)
    assert [row["title"] for row in rows(data)] == ["Magic the Band", "Closed"]
    assert (data["sources"][0]["found"], data["sources"][0]["kept"]) == (3, 2)


def test_a_picture_gone_from_its_page_or_run_out_asks_for_the_next():
    def said(page, today=D(2026, 12, 18), **more):
        data, _ = sd.build_scene("Nashville", pictured_wiki(**more), FakeNet({INN: page}), today, 14)
        return next(s["notes"] for s in data["sources"] if s["url"] == INN), len(data["events"])
    there, gone = '<img src="/up/dec-2026.webp">', '<img src="/up/jan-2027.webp">'
    asks = "the picture read on Calendar:The Station Inn/2026-12 "
    plain = said(there)[0]
    assert asks not in plain                                         # nothing new to read, so no new words to wake anyone
    assert said('{"src":"https:\\/\\/inn.example\\/up\\/dec-2026.webp"}')[0].count(asks) == 0
    notes, count = said(gone)
    assert notes.endswith(asks + "is gone from its page: read the new one") and count == 3      # its nights stay
    assert said(there, D(2026, 12, 21))[0].endswith(asks + "has run out: read the next one")
    assert asks not in said(gone, picture="")[0]                     # no address to look for


def test_the_same_pages_and_calendars_give_the_same_bytes():
    one = sd.dump(sd.build_scene("Nashville", a_wiki(), a_net(), D(2026, 12, 18), 14)[0])
    two = sd.dump(sd.build_scene("Nashville", a_wiki(), a_net(), D(2026, 12, 18), 14)[0])
    assert one == two
    assert json.loads(one)["scene"] == "Nashville"
    assert all(line.startswith("[") for line in one.split('"events":[\n')[1].split("\n],")[0].split("\n"))


def test_a_scenes_day_turns_at_three_in_the_morning():
    wiki = a_wiki()

    def day_at(read, scene="Nashville"):
        wiki["read"] = read
        return sd.today_in(scene, wiki)
    assert day_at("2026-12-19T05:59:59Z") == D(2026, 12, 18)      # a second to midnight in Nashville
    assert day_at("2026-12-19T06:00:00Z") == D(2026, 12, 18)      # midnight: still the night of the 18th
    assert day_at("2026-12-19T08:59:59Z") == D(2026, 12, 18)      # a second to three
    assert day_at("2026-12-19T09:00:00Z") == D(2026, 12, 19)      # three in the morning: the 19th
    assert day_at("2026-12-19T20:00:00Z") == D(2026, 12, 19)      # two in the afternoon
    # In summer the clock there is an hour on, and three in the morning is 08:00 UTC.
    assert day_at("2027-07-04T07:59:59Z") == D(2027, 7, 3) and day_at("2027-07-04T08:00:00Z") == D(2027, 7, 4)
    # A scene with no clock has no night: its day is the day it is at Greenwich, as it was.
    assert day_at("2026-12-19T01:00:00Z", "Nowhere") == D(2026, 12, 19)
    wiki["scenes"]["Nowhere"]["params"]["timezone"] = "Mars/Olympus_Mons"
    assert day_at("2026-12-19T01:00:00Z", "Nowhere") == D(2026, 12, 19)


def test_after_midnight_the_file_still_holds_the_night_its_page_calls_tonight():
    # The wiki's build, read at half past midnight in Nashville. The page's "Tonight" is the 18th until
    # three (scene.lua: now.night), and East Nash Grass went on at seven on the 18th.
    wiki = a_wiki()
    wiki["read"] = "2026-12-19T06:30:00Z"
    files, _, _ = sd.build(wiki, a_net())
    assert files["Nashville"]["meta"]["from"] == "2026-12-18"
    assert [(row["date"], row["start"]) for row in rows(files["Nashville"]) if row["title"] == "East Nash Grass"] == \
        [("2026-12-18", "19:00")]
    # At three the day turns, and the night before goes.
    wiki["read"] = "2026-12-19T09:00:00Z"
    files, _, _ = sd.build(wiki, a_net())
    assert files["Nashville"]["meta"]["from"] == "2026-12-19"
    assert not [row for row in rows(files["Nashville"]) if row["date"] < "2026-12-19"]


def test_the_tool_and_the_page_end_a_night_at_the_same_hour():
    # Two files say when a night ends, and nothing else ties them: the page reckons its own "tonight"
    # from the clock (now.night), the tool the day a file begins with. An hour apart, "Tonight" is empty.
    lua = (Path(__file__).resolve().parent.parent / "extensions" / "PickiPediaContent" / "lua" / "pickipedia"
           / "scene.lua").read_text()
    said = re.findall(r"now\.night = now\.hour < (\d+) and now\.day - 1 or now\.day", lua)
    assert said and set(said) == {str(sd.NIGHT_ENDS)}      # the scene's page, and a room's "Coming up here"


# -- a night that had begun -------------------------------------------------------------------------------

EIGHT = {"title": "A Band at Eight", "begin_time": "2026-12-18T20:00:00-06:00", "permalink": "/event/eight/",
         "ticket_info": "$20"}
LATE = {"title": "A Late Set", "begin_time": "2026-12-19T00:30:00-06:00", "permalink": "/event/late/"}
NO_HOUR = {"title": "Pickin' on the Porch", "begin_time": "2026-12-18", "permalink": "/event/porch/"}
TOMORROW = {"title": "Tomorrow's Band", "begin_time": "2026-12-19T20:00:00-06:00", "permalink": "/event/tomorrow/"}
INN = "https://inn.example/events"
HALF_PAST_NINE, ONE_IN_THE_MORNING = "2026-12-19T03:30:00Z", "2026-12-19T07:00:00Z"      # in Nashville


def inn_wiki():
    """Nashville with one calendar read: The Station Inn's own. No listing, and no page for any night."""
    wiki = a_wiki()
    wiki["scenes"]["Nashville"]["sources"] = []
    wiki["shows"], wiki["recurring"] = {}, {}
    wiki["venues"]["The Station Inn"]["params"]["calendar"] = INN
    return wiki


def inn_net(events, fetched="2026-12-18T20:00:00Z"):
    return FakeNet({"https://dees.example/shows": {"event_groups": []}, INN: {"event_groups": [{"events": events}]}},
                   fetched)


def as_kept(data):
    """A scene's file as the build reads its last whole one back: from the file's own bytes."""
    return json.loads(sd.dump(data))


def nights(data):
    return [(row["date"], row["start"], row["title"]) for row in rows(data)]


def inn_of(data):
    return next(source for source in data["sources"] if source["page"] == "The Station Inn")


def test_a_night_that_had_begun_stays_through_the_night_when_its_calendar_drops_it():
    """
    St. Pete, 18 Dec 2026: Jannus Live's and Bayboro Brewing's sites took the night's bands off their
    calendars once they were on, and "Tonight" went from three nights to one at the half past nine reading.
    """
    wiki = inn_wiki()
    first, _ = sd.build_scene("Nashville", wiki, inn_net([EIGHT, LATE, TOMORROW]), D(2026, 12, 18), 14)
    assert nights(first) == [("2026-12-18", "20:00", "A Band at Eight"), ("2026-12-19", "00:30", "A Late Set"),
                             ("2026-12-19", "20:00", "Tomorrow's Band")]
    assert inn_of(first)["notes"] == ""

    # Read again at half past nine. The site has dropped the band that is on: it stays, the line it was.
    gone = inn_net([LATE, TOMORROW], HALF_PAST_NINE)
    second, log = sd.build_scene("Nashville", wiki, gone, D(2026, 12, 18), 14, as_kept(first))
    assert second["events"] == first["events"]
    assert (inn_of(second)["found"], inn_of(second)["kept"]) == (2, 2)      # what this reading found, and kept of it
    assert inn_of(second)["notes"] == "1 night that had begun stays from the reading before"
    assert log == ["A Band at Eight, 2026-12-18 20:00, stays through the night: it had begun when the calendar on "
                   "The Station Inn was read again, and is gone from it"]

    # The build after it reads that file back, and makes the same bytes.
    third, _ = sd.build_scene("Nashville", wiki, gone, D(2026, 12, 18), 14, as_kept(second))
    assert sd.dump(third) == sd.dump(second)

    # Read again at one in the morning: the calendar has dropped the day before, and the late set that is on.
    # It is still the night of the 18th (today_in), and both stay.
    small_hours = inn_net([TOMORROW], ONE_IN_THE_MORNING)
    fourth, _ = sd.build_scene("Nashville", wiki, small_hours, D(2026, 12, 18), 14, as_kept(third))
    assert fourth["events"] == first["events"]
    assert inn_of(fourth)["notes"] == "2 nights that had begun stay from the reading before"

    # At three the night is over. Neither is in the file, and nothing says they were.
    fifth, log = sd.build_scene("Nashville", wiki, small_hours, D(2026, 12, 19), 14, as_kept(fourth))
    assert nights(fifth) == [("2026-12-19", "20:00", "Tomorrow's Band")]
    assert inn_of(fifth)["notes"] == "" and log == []


def test_a_night_taken_off_its_calendar_before_it_began_goes():
    wiki = inn_wiki()
    first, _ = sd.build_scene("Nashville", wiki, inn_net([EIGHT, TOMORROW]), D(2026, 12, 18), 14)
    # Read again at six, two hours before the band, and it is not there: a cancellation, or a change.
    at_six, log = sd.build_scene("Nashville", wiki, inn_net([TOMORROW], "2026-12-19T00:00:00Z"), D(2026, 12, 18), 14,
                                 as_kept(first))
    assert nights(at_six) == [("2026-12-19", "20:00", "Tomorrow's Band")] and log == []
    # And the build after that has no memory of it, however late it is read.
    later, _ = sd.build_scene("Nashville", wiki, inn_net([TOMORROW], HALF_PAST_NINE), D(2026, 12, 18), 14, as_kept(at_six))
    assert nights(later) == [("2026-12-19", "20:00", "Tomorrow's Band")]
    # What cannot be told apart: the same calendar not read again until half past nine. It was taken off at
    # five, or at a quarter past eight; all that is known is that it was listed, has begun, and is gone.
    # It stays.
    at_nine, _ = sd.build_scene("Nashville", wiki, inn_net([TOMORROW], HALF_PAST_NINE), D(2026, 12, 18), 14,
                                as_kept(first))
    assert ("2026-12-18", "20:00", "A Band at Eight") in nights(at_nine)


def test_a_night_with_no_hour_said_stays_only_once_its_day_is_over():
    wiki = inn_wiki()
    first, _ = sd.build_scene("Nashville", wiki, inn_net([NO_HOUR, TOMORROW]), D(2026, 12, 18), 14)
    assert ("2026-12-18", "", "Pickin' on the Porch") in nights(first)
    # Gone at half past nine: nothing says it had begun.
    evening, _ = sd.build_scene("Nashville", wiki, inn_net([TOMORROW], HALF_PAST_NINE), D(2026, 12, 18), 14, as_kept(first))
    assert nights(evening) == [("2026-12-19", "20:00", "Tomorrow's Band")]
    # Gone at one in the morning, with the rest of its day: it stays until three.
    small_hours, _ = sd.build_scene("Nashville", wiki, inn_net([TOMORROW], ONE_IN_THE_MORNING), D(2026, 12, 18), 14,
                                    as_kept(first))
    assert nights(small_hours) == nights(first)


def test_only_a_night_gone_from_its_own_calendar_stays():
    late = inn_net([TOMORROW], HALF_PAST_NINE)
    first, _ = sd.build_scene("Nashville", inn_wiki(), inn_net([EIGHT, TOMORROW]), D(2026, 12, 18), 14)
    eight = ("2026-12-18", "20:00", "A Band at Eight")

    def after(wiki, net=late, before=first):
        return nights(sd.build_scene("Nashville", wiki, net, D(2026, 12, 18), 14, as_kept(before))[0])
    assert eight in after(inn_wiki())                                     # (it does stay, left alone)

    # Still on its calendar, and left out by a rule a person wrote since: a person's word stands.
    wiki = inn_wiki()
    wiki["venues"]["The Station Inn"]["rules"] = [["skip", "title", "eight"]]
    assert eight not in after(wiki, inn_net([EIGHT, TOMORROW], HALF_PAST_NINE))

    # Its room's page gives no calendar any more: nothing is kept from a calendar nobody asks for.
    wiki = inn_wiki()
    wiki["venues"]["The Station Inn"]["params"].pop("calendar")
    assert eight not in after(wiki)

    # Its room's calendar is another address now: that one never listed it.
    wiki = inn_wiki()
    wiki["venues"]["The Station Inn"]["params"]["calendar"] = "https://inn.example/shows"
    assert eight not in after(wiki, FakeNet({"https://inn.example/shows": {"event_groups": []}}, HALF_PAST_NINE))

    # The calendar gave no answer at all: there is no reading for it to be gone from.
    assert eight not in after(inn_wiki(), FakeNet({}, HALF_PAST_NINE))

    # Another scene's file, or something that is no file, is no memory of this one's night.
    for other in (dict(as_kept(first), scene="Asheville"), ["not", "a", "file"], {"scene": "Nashville", "events": [[1, 2]]},
                  {"scene": "Nashville", "cols": first["cols"], "events": [["2026-12-18", "8 pm"] + [None] * 11],
                   "sources": first["sources"]}):
        assert eight not in nights(sd.build_scene("Nashville", inn_wiki(), late, D(2026, 12, 18), 14, other)[0])

    # A line the file gives a page of the wiki's is that page's to lay, whatever calendar it also names.
    with_page = as_kept(first)
    with_page["events"][0][with_page["cols"].index("page")] = "Show:A band at eight"
    assert eight not in after(inn_wiki(), late, with_page)

    # A night with a page of the wiki's is laid from its page, begun or not: take the page away, and it goes.
    wiki = a_wiki()
    paged, _ = sd.build_scene("Nashville", wiki, a_net(), D(2026, 12, 18), 14)
    assert ("2026-12-18", "21:00", "Sierra Hull") in nights(paged)
    wiki["shows"] = {}
    assert ("2026-12-18", "21:00", "Sierra Hull") not in after(wiki, FakeNet(a_net().pages, "2026-12-19T04:00:00Z"), paged)


def test_a_night_that_stays_is_not_doubled_by_the_same_night_from_another_place():
    # Dee's own calendar listed East Nash Grass at seven, and so does the alliance's listing, whose line was
    # left out while the room's own calendar was read. Dee's drops it once it is on; the listing has it still.
    wiki = a_wiki()
    first, _ = sd.build_scene("Nashville", wiki, a_net(), D(2026, 12, 18), 14)
    pages = dict(a_net().pages, **{"https://dees.example/shows": {"event_groups": []}})
    second, log = sd.build_scene("Nashville", wiki, FakeNet(pages, HALF_PAST_NINE), D(2026, 12, 18), 14, as_kept(first))
    grass = [row for row in rows(second) if row["title"] == "East Nash Grass"]
    assert len(grass) == 1
    assert second["sources"][grass[0]["src"]]["page"] == "Nashville" and grass[0]["status"] == "sold out"
    assert not [line for line in log if "stays through the night" in line]


def test_the_build_reads_a_night_back_from_its_own_last_whole_file(tmp_path, open_door):
    cache = tmp_path / "cache"
    cache.mkdir()
    wiki = inn_wiki()
    wiki["read"] = "2026-12-19T03:35:00Z"            # no --today below: the night is reckoned from this
    (cache / "wiki.json").write_text(json.dumps(wiki))
    clock = Clock()                                  # two in the afternoon in Nashville, 18 Dec 2026

    def read(events):
        pages = as_bytes({"https://dees.example/shows": {"event_groups": []}, INN: {"event_groups": [{"events": events}]}})
        net = sd.Net(cache, budget=60, clock=clock, sleep=clock.sleep, opener=FakeOpener(pages))
        assert sd.fetch(wiki, net) == 2

    def build(name):
        assert sd.main(["build", "--cache", str(cache), "--out", str(tmp_path / name)]) == 0
        return (tmp_path / name / "nashville.json").read_text(), json.loads((tmp_path / name / "log.json").read_text())

    read([EIGHT, TOMORROW])
    first, _ = build("one")
    assert ("2026-12-18", "20:00", "A Band at Eight") in nights(json.loads(first))
    clock.now += 7.5 * 3600                          # half past nine: both copies are stale, and the band is on
    read([TOMORROW])
    second, log = build("two")
    assert nights(json.loads(second)) == nights(json.loads(first))
    assert inn_of(json.loads(second))["notes"] == "1 night that had begun stays from the reading before"
    assert [line for line in log["Nashville"] if "A Band at Eight" in line]
    third, _ = build("three")
    assert third == second                           # read back from built/, and the same bytes again
    assert (cache / "built" / "nashville.json").read_text() == second


def test_two_names_are_one_nights_only_when_they_say_so():
    assert sd.alike("Sunday jam at The Station Inn", "Sunday Bluegrass Jam", "The Station Inn")       # its room and its weekday aside
    assert sd.alike("Witchgrass Wednesday", "Witchgrass Wednesday Weekly Live Bluegrass Jam w/ Host Fil Pate")
    assert sd.alike("Coors Country Banquet", "COORS COUNTRY BANQUET WITH GOWA GIBBS & THE COUNTRY BANQUET BAND")
    assert sd.alike("Sit a Spell - Traditional Music Sessions with Warren Wilson College", "Sit A Spell | Old Time Session")   # they share two
    assert sd.alike("Tim Carroll's Rock'n Roll Happy Hour", "Tim Carroll Rock’n Roll Happy Hour")
    # The Station Inn's Monday residency and what its calendar had on in its place, 28 Dec 2026.
    assert not sd.alike("Val Storey, Larry Cordle, Carl Jackson & New Monday", "Songteller Sessions with Dani Flowers & Friends", "The Station Inn")
    assert not sd.alike("Old Time Jam", "Traditional Irish Session") and not sd.alike("Old Time Jam", "Bluegrass Jam")
    assert not sd.alike("Thursday dance at American Legion Post 82 Inglewood", "The Cowpokes", "American Legion Post 82 Inglewood")
    assert sd.alike("Live Music", "LIVE MUSIC") and not sd.alike("Live Music", "Sunday Night")   # nothing telling in them: only the same name will do


def residency_wiki(calendar_events, rules=()):
    wiki = a_wiki()
    wiki["scenes"]["Nashville"]["sources"] = []
    wiki["shows"] = {}
    wiki["venues"]["The Station Inn"]["params"]["calendar"] = "https://inn.example/events"
    wiki["venues"]["The Station Inn"]["rules"] = [list(rule) for rule in rules]
    wiki["recurring"] = {"Monday residency at The Station Inn": {"params": {
        "type": "Residency", "name": "Val Storey, Larry Cordle, Carl Jackson & New Monday", "venue": "The Station Inn",
        "scene": "Nashville", "weekday": "Monday", "start": "8 pm"}}}
    net = FakeNet({"https://dees.example/shows": {"event_groups": []},
                   "https://inn.example/events": {"event_groups": [{"events": calendar_events}]}})
    return wiki, net


def test_a_standing_night_does_not_take_another_nights_line_at_its_hour():
    """The Station Inn, 28 Dec 2026: the residency's row wore the link of the night the room had on in its place."""
    wiki, net = residency_wiki([
        {"title": "New Monday with Val Storey, Larry Cordle & Carl Jackson", "begin_time": "2026-12-21T20:00:00-06:00", "permalink": "/event/new-monday/"},
        {"title": "Songteller Sessions with Dani Flowers & Friends", "begin_time": "2026-12-28T20:00:00-06:00", "permalink": "/event/songteller/"}])
    data, log = sd.build_scene("Nashville", wiki, net, D(2026, 12, 18), 14)
    got = [(row["date"], row["start"], row["title"], row["page"], row["url"]) for row in rows(data)]
    assert got == [
        # the same night, named a little differently: one row, the page's, with the calendar's link
        ("2026-12-21", "20:00", "Val Storey, Larry Cordle, Carl Jackson & New Monday", "Monday residency at The Station Inn", "https://inn.example/event/new-monday/"),
        # another night in its place: a row of its own, under its own name and link, and the residency is off that
        # day, since the calendar names it on the 21st (until 24 Dec 2026 both rows stood)
        ("2026-12-28", "20:00", "Songteller Sessions with Dani Flowers & Friends", "", "/event/songteller/")]
    assert "Monday residency at The Station Inn is left off 2026-12-28: The Station Inn's own calendar has \"Songteller " \
           "Sessions with Dani Flowers & Friends\" that day and not this, which it names on 2026-12-21" in log


def test_a_standing_night_is_off_a_day_its_calendar_gives_to_something_else():
    """The Ale and The Witch, 30 Dec 2026: the jam moved to Tuesday for a New Year's Eve Eve concert, and both stood on Wednesday."""
    page = "Monday residency at The Station Inn"
    named = {"title": "New Monday Weekly Live Session w/ Val Storey", "begin_time": "2026-12-28T20:00:00-06:00", "permalink": "/event/usual/"}
    concert = {"title": "Holiday Concert with Some Band", "begin_time": "2026-12-21T20:30:00-06:00", "permalink": "/event/concert/"}
    moved = {"title": "Special edition of New Monday on a Tuesday, with Val Storey", "begin_time": "2026-12-22T20:00:00-06:00", "permalink": "/event/moved/"}

    def on(events, rules=()):
        wiki, net = residency_wiki(events, rules)
        return [(row["date"], row["title"][:15], row["page"], row["kind"])
                for row in rows(sd.build_scene("Nashville", wiki, net, D(2026, 12, 18), 14)[0]) if row["date"] < "2026-12-28"]
    the_night, the_concert = ("2026-12-21", "Val Storey, Lar", page, "residency"), ("2026-12-21", "Holiday Concert", "", "show")
    assert on([concert, named]) == [the_concert]
    # Moved within its week: the calendar's line, in its own words, leads to the night's page.
    assert on([concert, moved, named]) == [the_concert, ("2026-12-22", "Special edition", page, "residency")]
    # The hours settle nothing: something that overlaps it not at all says as much (the Station Inn, 27 Dec 2026).
    assert on([dict(concert, begin_time="2026-12-21T12:00:00-06:00"), named]) == [the_concert]
    # What the room's rules keep off the page is still its calendar's word.
    assert on([concert, named], (("skip", "title", "holiday"),)) == []
    # A calendar that never names the night says nothing of it, nor one that names it on another weekday or at another hour.
    assert on([concert]) == [the_night, the_concert]
    assert on([concert, moved]) == [the_night, the_concert, ("2026-12-22", "Special edition", "", "show")]
    assert on([concert, dict(named, begin_time="2026-12-28T15:00:00-06:00")]) == [the_night, the_concert]
    # Nor does a day it lists nothing for.
    assert on([named]) == [the_night]


def test_a_calendars_line_with_no_hour_is_its_standing_nights_line_when_named_alike():
    """Ginger's Revenge lists its Friday session with no hour; the session's own page knows the hour."""
    wiki, net = residency_wiki([{"title": "New Monday | Val Storey & friends", "begin_time": "2026-12-21", "permalink": "/event/round/"},
                                {"title": "Trivia", "begin_time": "2026-12-21", "permalink": "/event/trivia/"}])
    data, _ = sd.build_scene("Nashville", wiki, net, D(2026, 12, 18), 14)
    got = [(row["date"], row["start"], row["title"], row["url"]) for row in rows(data) if row["date"] == "2026-12-21"]
    assert got == [("2026-12-21", "20:00", "Val Storey, Larry Cordle, Carl Jackson & New Monday", "https://inn.example/event/round/"),
                   ("2026-12-21", "", "Trivia", "/event/trivia/")]


def test_a_standing_night_is_left_off_a_day_its_own_room_says_it_is_closed():
    """Ginger's Revenge, Christmas Day 2026: a rule hid the room's CLOSED line and its Friday session stood there alone."""
    closed = [{"title": "CLOSED | Christmas Week", "begin_time": "2026-12-21", "permalink": "/event/closed/"},
              {"title": "Closed Captioned Film Night", "begin_time": "2026-12-28T18:00:00-06:00", "permalink": "/event/film/"}]
    for rules in ((), (("skip", "title", "closed"),)):
        wiki, net = residency_wiki(closed, rules)
        data, log = sd.build_scene("Nashville", wiki, net, D(2026, 12, 18), 14)
        got = [(row["date"], row["title"]) for row in rows(data)]
        assert ("2026-12-21", "Val Storey, Larry Cordle, Carl Jackson & New Monday") not in got
        assert "Monday residency at The Station Inn is left off 2026-12-21: The Station Inn's own calendar says \"CLOSED | Christmas Week\"" in log
        assert (("2026-12-21", "CLOSED | Christmas Week") in got) == (not rules)      # the room's line shows unless its rules hide it
    # The word is the room's own, whatever it meant by it: a film with captions closes the room to its residency too, and the log says so.
    assert ("2026-12-28", "Val Storey, Larry Cordle, Carl Jackson & New Monday") not in got
    # A listing's word that a room is closed is not the room's own, and closes nothing.
    wiki, net = residency_wiki([])
    wiki["venues"]["The Station Inn"]["params"].pop("calendar")
    wiki["scenes"]["Nashville"]["sources"] = ["https://assoc.example/calendar"]
    net = FakeNet({"https://dees.example/shows": {"event_groups": []},
                   "https://assoc.example/calendar": {"event_groups": [{"events": [
                       {"title": "Closed for a wedding", "begin_time": "2026-12-21", "venue": {"title": "The Station Inn"}}]}]}})
    data, _ = sd.build_scene("Nashville", wiki, net, D(2026, 12, 18), 14)
    assert ("2026-12-21", "Val Storey, Larry Cordle, Carl Jackson & New Monday") in [(row["date"], row["title"]) for row in rows(data)]


def test_a_standing_nights_room_is_found_by_its_other_names_as_a_listings_is():
    """Shakedown Sunday's page writes "Asheville Music Hall (The One Stop)", and the night was listed twice."""
    wiki, net = residency_wiki([{"title": "New Monday", "begin_time": "2026-12-21T20:00:00-06:00", "permalink": "/event/new-monday/"}])
    wiki["recurring"]["Monday residency at The Station Inn"]["params"].update(venue="The Station Inn (the back room)", name="New Monday")
    twice, _ = sd.build_scene("Nashville", wiki, net, D(2026, 12, 18), 14)
    assert len([row for row in rows(twice) if row["date"] == "2026-12-21"]) == 2      # the room's name on the page leads nowhere
    wiki["venues"]["The Station Inn"]["also"] = ["The Station Inn (the back room)"]
    once, _ = sd.build_scene("Nashville", wiki, net, D(2026, 12, 18), 14)
    got = [(row["title"], row["venue"], row["venue_page"], row["page"], row["url"]) for row in rows(once) if row["date"] == "2026-12-21"]
    assert got == [("New Monday", "The Station Inn (the back room)", "The Station Inn", "Monday residency at The Station Inn",
                    "https://inn.example/event/new-monday/")]


def test_an_end_that_is_its_own_start_is_no_end_and_an_empty_calendar_says_so():
    wiki, net = residency_wiki([{"title": "A Band", "begin_time": "2026-12-19T21:00:00-06:00", "end_time": "2026-12-19T21:00:00-06:00"},
                                {"title": "B Band", "begin_time": "2026-12-20T19:00:00-06:00", "end_time": "2026-12-20T22:00:00-06:00"}])
    data, _ = sd.build_scene("Nashville", wiki, net, D(2026, 12, 18), 14)
    assert [(row["title"], row["start"], row["end"]) for row in rows(data) if "Band" in row["title"]] == [("A Band", "21:00", ""), ("B Band", "19:00", "22:00")]
    notes = {source["page"]: source["notes"] for source in data["sources"]}
    assert notes["Dee's Country Cocktail Lounge"] == "it was read, and lists nothing" and notes["The Station Inn"] == ""


def test_a_room_with_two_stages_keeps_both_of_its_eight_oclocks():
    wiki = a_wiki()
    wiki["recurring"] = {}
    wiki["shows"] = {}
    wiki["scenes"]["Nashville"]["sources"] = []
    net = FakeNet({"https://dees.example/shows": {"event_groups": [{"events": [
        {"title": "Front room", "begin_time": "2026-12-18T20:00:00-06:00"},
        {"title": "Back room", "begin_time": "2026-12-18T20:00:00-06:00"}]}]}})
    data, _ = sd.build_scene("Nashville", wiki, net, D(2026, 12, 18), 14)
    assert sorted(row["title"] for row in rows(data)) == ["Back room", "Front room"]


def test_a_rooms_rules_narrow_its_calendar_and_strange_ones_are_said():
    wiki = a_wiki()
    wiki["scenes"]["Nashville"]["sources"] = []
    wiki["venues"]["Dee's Country Cocktail Lounge"]["rules"] = [["skip", "title", "east nash grass"]]
    wiki["venues"]["Dee's Country Cocktail Lounge"]["strange_rules"] = ["keep everything please"]
    data, log = sd.build_scene("Nashville", wiki, a_net(), D(2026, 12, 18), 14)
    assert "East Nash Grass" not in [row["title"] for row in rows(data)]
    assert data["sources"][0]["found"] == 1 and data["sources"][0]["kept"] == 0
    assert "Dee's Country Cocktail Lounge: a calendar rule not understood: keep everything please" in log


def test_a_page_may_say_its_own_other_names():
    wiki = a_wiki()
    wiki["leads_to"].pop("Nashville, TN")                     # no redirect: the scene's page says it instead
    wiki["scenes"]["Nashville"]["also"] = ["Nashville, TN"]
    wiki["venues"]["The Station Inn"]["also"] = ["Rudy's Jazz Room"]      # as a listing might call a room
    data, log = sd.build_scene("Nashville", wiki, a_net(), D(2026, 12, 18), 14)
    assert [v["page"] for v in data["venues"]] == ["The Station Inn", "Dee's Country Cocktail Lounge"]
    assert data["pickers"] == ["John Mailander", "Sierra Hull"]
    band = next(row for row in rows(data) if row["title"] == "A Band")
    assert band["venue"] == "Rudy's Jazz Room" and band["venue_page"] == "The Station Inn"
    assert data["unplaced"] == [{"name": "Franklin Theatre", "nights": 1}]


def test_a_wider_listing_gives_only_the_scenes_own_rooms():
    wiki = a_wiki()
    wiki["scenes"]["Nashville"]["sources"] = ["https://assoc.example/calendar rooms with pages only",
                                              "https://assoc.example/other and some words"]
    wiki["venues"]["Dee's Country Cocktail Lounge"]["params"].pop("calendar")
    data, log = sd.build_scene("Nashville", wiki, a_net(), D(2026, 12, 18), 14)
    assert sorted({row["venue"] for row in rows(data) if row["src"] >= 0}) == ["Dee's Country Cocktail Lounge"]
    jam = next(row for row in rows(data) if row["page"] == "Sunday jam at The Station Inn")
    assert jam["url"] == "https://do615.com/e/jam"             # the listing's line for a room of ours, taken by its jam
    assert "Polar Express (2004)" not in [row["title"] for row in rows(data)]
    assert data["unplaced"] == []                              # the rooms of other places are not ours to learn
    assert "Nashville: words after a listing's address not understood: and some words" in log


def test_a_scene_with_no_clock_lays_nothing_on_a_calendar():
    data, log = sd.build_scene("Nowhere", a_wiki(), a_net(), D(2026, 12, 18), 14)
    assert data["events"] == [] and data["sources"] == []
    assert log == ["no timezone= on the scene's page: nothing is laid on a calendar"]


def test_standing_nights():
    first, last = D(2026, 12, 18), D(2026, 12, 31)
    assert sd.standing_days("Wednesday", "", first, last) == [D(2026, 12, 23), D(2026, 12, 30)]
    assert sd.standing_days("Fridays", "Weekly", first, last) == [D(2026, 12, 18), D(2026, 12, 25)]
    assert sd.standing_days("Saturday", "First Saturday of the month", D(2026, 12, 1), last) == [D(2026, 12, 5)]
    assert sd.standing_days("Tuesday", "1st and 3rd Tuesdays", D(2026, 12, 1), last) == [D(2026, 12, 1), D(2026, 12, 15)]
    assert sd.standing_days("Friday", "Last Friday", first, last) == [D(2026, 12, 25)]
    assert sd.standing_days("Tuesday", "Every other week", first, last) is None
    assert sd.standing_days("Someday", "Weekly", first, last) is None


def test_standing_nights_by_the_date():
    """The Blueberry Patch: "The Patch has celebrations on the 1st, 7th, 11th, and 22nd of every month"."""
    first, last = D(2027, 1, 1), D(2027, 2, 7)
    assert sd.standing_days("", "1st and 7th of every month", first, last) == [D(2027, 1, 1), D(2027, 1, 7), D(2027, 2, 1), D(2027, 2, 7)]
    assert sd.standing_days("", "On the 1st, 7th, 11th, and 22nd of every month", first, D(2027, 1, 14)) == [
        D(2027, 1, 1), D(2027, 1, 7), D(2027, 1, 11)]
    assert sd.standing_days("", "31st of the month", D(2027, 1, 30), D(2027, 3, 2)) == [D(2027, 1, 31)]   # February has none
    for no_date in ("", "Weekly", "First Saturday of the month", "Every 7 days", "45th of the month", "1st and 7th, from March"):
        assert sd.standing_days("", no_date, first, last) is None, no_date
    # with a weekday the same words are that weekday's, as ever
    assert sd.standing_days("Friday", "1st of the month", first, D(2027, 1, 14)) == [D(2027, 1, 1)]


def test_a_night_by_the_date_is_on_its_date_and_takes_its_rooms_own_line_for_it():
    wiki, net = residency_wiki([{"title": "Open Mic featuring Ethan Smith", "begin_time": "2026-12-22", "permalink": "/event/mic/"}])
    wiki["recurring"] = {"Open mic at The Station Inn": {"proposed": False, "params": {
        "type": "Open mic", "name": "Open mic", "venue": "The Station Inn", "scene": "Nashville", "start": "19:00",
        "recurrence": "19th and 22nd of every month"}}}
    data, _ = sd.build_scene("Nashville", wiki, net, D(2026, 12, 18), 14)
    got = [(row["date"], row["start"], row["page"], row["kind"], row["url"]) for row in rows(data)]
    assert got == [("2026-12-19", "19:00", "Open mic at The Station Inn", "open mic", ""),
                   ("2026-12-22", "19:00", "Open mic at The Station Inn", "open mic", "https://inn.example/event/mic/")]
    assert [(night["wd"], night["placed"]) for night in data["standing"]] == [(-1, True)]


# -- a room's own word for itself ---------------------------------------------------------------------------

def test_an_address_is_matched_by_its_letters_whatever_the_abbreviations():
    assert sd.says_address(LD_PAGE, "185 Clingman Ave")
    assert sd.says_address("<p>402 12th Avenue South, Nashville</p>", "402 12th Ave S")
    assert sd.says_address("<p>1 Cannery Row</p>", "1 Cannery Row")
    assert not sd.says_address("<p>1185 Clingman Ave</p>", "185 Clingman Ave")
    assert not sd.says_address("<p>nothing</p>", "")


def test_a_phone_is_matched_by_its_digits():
    assert sd.says_phone(LD_PAGE, "828-555-0100")
    assert sd.says_phone("<a href='tel:6152553307'>call</a>", "(615) 255-3307")
    assert not sd.says_phone(LD_PAGE, "(828) 555-0199")
    assert not sd.says_phone(LD_PAGE, "555-0100")


def test_a_quotation_is_matched_markup_aside():
    assert sd.says("<p>Bluegrass jam <b>every Thursday</b>&nbsp;at 7</p>", "bluegrass jam every Thursday at 7")
    assert not sd.says("<p>Bluegrass jam</p>", "old-time jam")


def test_learn_lists_what_a_page_says_and_adds_nothing():
    found = sd.learn(LD_PAGE, "https://hall.example/")
    assert found["organisations"] == [
        {"type": "MusicVenue", "name": "The Hall", "street": "185 Clingman Ave", "city": "", "state": "", "zip": "",
         "phone": "", "email": ""},                                     # the room, as an event's place names it
        {"type": "Organization", "name": "The Hall", "street": "185 Clingman Ave", "city": "Asheville",
         "state": "NC", "zip": "28801", "phone": "(828) 555-0100", "email": ""}]
    assert found["phones"] == ["+18285550100"] and found["emails"] == ["booking@hall.example"]
    assert "185 Clingman Avenue" in found["address_lines"]
    assert ("Shows", "https://hall.example/calendar") in found["calendar_links"]


# -- the network ------------------------------------------------------------------------------------------

class FakeResponse:
    def __init__(self, url, body, ctype="text/html", status=200):
        self.url, self.body, self.status = url, body, status
        self.headers = {"Content-Type": ctype}

    def read(self, limit=-1):
        return self.body[:limit] if limit and limit > 0 else self.body

    def geturl(self):
        return self.url

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


class FakeOpener:
    def __init__(self, pages):
        self.pages, self.asked = pages, []

    def open(self, request, timeout=None):
        url = request.full_url
        self.asked.append(url)
        if url not in self.pages:
            raise sd.urllib.error.HTTPError(url, 404, "Not Found", {}, None)
        return FakeResponse(url, self.pages[url])


class Clock:
    def __init__(self, now=1797624000.0):
        self.now, self.slept = now, []

    def __call__(self):
        return self.now

    def sleep(self, seconds):
        self.slept.append(round(seconds, 3))
        self.now += seconds


@pytest.fixture
def open_door(monkeypatch):
    monkeypatch.setattr(podcast_net, "assert_safe_url", lambda url: None)


def test_the_tool_has_one_name_and_its_environment_cannot_give_it_another():
    """
    SCENE_DUMB_UA once replaced the name. A workbench set it to a browser's, and read a feed that answers
    403 to the tool's own: what the build would be refused went unseen (re, #jams-and-events, 18 Dec 2026).
    """
    browser = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0"
    said = subprocess.run([sys.executable, "-c", "import scene_dumb; print(scene_dumb.USER_AGENT, end='')"],
                          cwd=str(Path(sd.__file__).resolve().parent), capture_output=True, text=True, check=True,
                          env={**os.environ, "SCENE_DUMB_UA": browser, "SCENE_DUMB_USER_AGENT": browser}).stdout
    assert said == sd.USER_AGENT
    assert said.startswith("PickiPedia Scene Dumb/") and "pickipedia.xyz/wiki/PickiPedia:Scene_Dumb" in said
    assert "Mozilla" not in said


def test_every_request_to_a_site_carries_the_tools_name_robots_txt_too(tmp_path, open_door):
    class Listens(FakeOpener):
        def __init__(self, pages):
            super().__init__(pages)
            self.names = []

        def open(self, request, timeout=None):
            self.names.append((request.full_url, request.get_header("User-agent")))
            return super().open(request, timeout)

    opener = Listens({"https://a.example/robots.txt": b"User-agent: *\nAllow: /\n", "https://a.example/shows": b"<p>shows</p>"})
    clock = Clock()
    net = sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep, opener=opener)
    assert net.get("https://a.example/shows").text == "<p>shows</p>"
    assert opener.names == [("https://a.example/robots.txt", sd.USER_AGENT), ("https://a.example/shows", sd.USER_AGENT)]


def test_a_site_may_turn_the_tool_away_by_its_name_in_robots_txt(tmp_path, open_door):
    """The name a site is asked under is the name its robots.txt is read for: a rule for us alone is kept."""
    opener = FakeOpener({"https://picky.example/robots.txt": b"User-agent: PickiPedia Scene Dumb\nDisallow: /\n\n"
                                                             b"User-agent: *\nAllow: /\n",
                         "https://picky.example/shows": b"<p>shows</p>"})
    clock = Clock()
    net = sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep, opener=opener)
    assert net.get("https://picky.example/shows") is None
    assert opener.asked == ["https://picky.example/robots.txt"]
    assert net.problems == [("https://picky.example/shows", "robots.txt says no")]


def test_robots_is_asked_first_and_no_means_no(tmp_path, open_door):
    opener = FakeOpener({"https://a.example/robots.txt": b"User-agent: *\nDisallow: /private/\n",
                         "https://a.example/shows": b"<p>shows</p>",
                         "https://a.example/private/x": b"secret"})
    clock = Clock()
    net = sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep, opener=opener)
    assert net.get("https://a.example/shows").text == "<p>shows</p>"
    assert net.get("https://a.example/private/x") is None
    assert opener.asked == ["https://a.example/robots.txt", "https://a.example/shows"]
    assert net.problems == [("https://a.example/private/x", "robots.txt says no")]
    assert clock.slept == [1.0]                      # one host, one request a second
    assert net.settled("https://a.example/private/x")    # a no is an answer: no scene waits on it


def test_a_no_from_robots_lets_go_of_a_copy_from_before(tmp_path, open_door):
    clock = Clock()
    pages = {"https://f.example/cal": b"nights"}
    sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep, opener=FakeOpener(pages)).get("https://f.example/cal")
    clock.now += 25 * 3600                           # robots.txt is read again after a day, and has changed its mind
    pages["https://f.example/robots.txt"] = b"User-agent: *\nDisallow: /\n"
    net = sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep, opener=FakeOpener(pages))
    assert net.get("https://f.example/cal") is None
    offline = sd.Net(tmp_path, offline=True, clock=clock)
    assert offline.get("https://f.example/cal") is None and offline.untried == []


def test_a_robots_file_that_is_refused_is_a_no_and_one_that_is_not_there_is_a_yes(tmp_path, open_door):
    class Refuses(FakeOpener):
        """A host that serves a browser and answers 403 to anything that says it is a machine, robots.txt too."""

        def open(self, request, timeout=None):
            if "shut.example" in request.full_url:
                self.asked.append(request.full_url)
                raise sd.urllib.error.HTTPError(request.full_url, 403, "Forbidden", {}, None)
            return super().open(request, timeout)

    clock = Clock()
    opener = Refuses({"https://bare.example/cal": b"nights"})

    def net():
        return sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep, opener=opener)

    first = net()
    assert first.get("https://bare.example/cal").text == "nights"          # no robots.txt there: a yes
    assert first.get("https://shut.example/feed.json") is None
    assert first.get("https://shut.example/feed.json?page=2") is None
    assert first.problems == [("https://shut.example/feed.json", "its host refuses us its robots.txt, which is a no"),
                              ("https://shut.example/feed.json?page=2", "its host refuses us its robots.txt, which is a no")]
    # The feed itself was never asked for, and the no is an answer: nothing waits on it.
    assert [url for url in opener.asked if "shut.example" in url] == ["https://shut.example/robots.txt"]
    assert first.settled("https://shut.example/feed.json")
    clock.now += 7 * 3600                             # and the host is not asked again that day, robots.txt or feed
    assert net().get("https://shut.example/feed.json") is None
    assert [url for url in opener.asked if "shut.example" in url] == ["https://shut.example/robots.txt"]
    clock.now += 18 * 3600                            # a day on, its robots.txt is asked for once more
    assert net().get("https://shut.example/feed.json") is None
    assert [url for url in opener.asked if "shut.example" in url] == ["https://shut.example/robots.txt"] * 2


def test_a_host_too_busy_to_give_its_robots_txt_has_not_said_yes(tmp_path, open_door):
    """A 404 is "there is no such file", and a yes. A 429 is in the 400s too, and is no such thing."""
    class Busy(FakeOpener):
        def open(self, request, timeout=None):
            for host, code, word in (("busy.example", 429, "Too Many Requests"), ("slow.example", 408, "Request Timeout"),
                                     ("down.example", 503, "Service Unavailable")):
                if request.full_url == "https://%s/robots.txt" % host:
                    self.asked.append(request.full_url)
                    raise sd.urllib.error.HTTPError(request.full_url, code, word, {}, None)
            return super().open(request, timeout)

    clock = Clock()
    opener = Busy({"https://%s/shows" % host: b"<p>shows</p>" for host in ("busy.example", "slow.example", "down.example", "bare.example")})
    net = sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep, opener=opener)
    for host in ("busy.example", "slow.example", "down.example"):
        assert net.get("https://%s/shows" % host) is None
        assert "https://%s/shows" % host not in opener.asked
    assert net.problems == [("https://%s/shows" % host, "robots.txt could not be read") for host in ("busy.example", "slow.example", "down.example")]
    assert net.get("https://bare.example/shows").text == "<p>shows</p>"       # 404 for its robots.txt: a yes


def test_a_short_crawl_delay_is_slept(tmp_path, open_door):
    opener = FakeOpener({"https://calm.example/robots.txt": b"User-agent: *\nCrawl-delay: 2\n",
                         "https://calm.example/a": b"a", "https://calm.example/b": b"b"})
    clock = Clock()
    net = sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep, opener=opener)
    assert net.get("https://calm.example/a").text == "a" and net.get("https://calm.example/b").text == "b"
    assert clock.slept == [2.0, 2.0]                 # after robots.txt, and between the two pages


def test_a_long_crawl_delay_is_kept_from_one_run_to_the_next_and_never_slept_through(tmp_path, open_door):
    opener = FakeOpener({"https://slow.example/robots.txt": b"User-agent: *\nCrawl-delay: 20\n",
                         "https://slow.example/a": b"a", "https://slow.example/b": b"b"})
    clock = Clock()

    def run():
        net = sd.Net(tmp_path, budget=25, clock=clock, sleep=clock.sleep, opener=opener)
        return net, net.get("https://slow.example/a"), net.get("https://slow.example/b")

    net, a, b = run()                                # robots.txt is the first run's one request to that host
    assert (a, b) == (None, None) and net.waited == ["https://slow.example/a", "https://slow.example/b"]
    assert opener.asked == ["https://slow.example/robots.txt"] and net.problems == []
    assert not net.settled("https://slow.example/a")     # left for later is not asked: its scene still waits
    clock.now += 5                                   # a run begun five seconds on is still too soon
    net, a, b = run()
    assert (a, b) == (None, None) and len(opener.asked) == 1
    clock.now += 300                                 # the next build
    net, a, b = run()
    assert a.text == "a" and b is None and net.waited == ["https://slow.example/b"]
    clock.now += 300
    net, a, b = run()
    assert a.text == "a" and b.text == "b" and net.waited == []
    assert opener.asked == ["https://slow.example/robots.txt", "https://slow.example/a", "https://slow.example/b"]
    assert clock.slept == []                         # its twenty seconds were kept each time, and none slept through


# -- robots.txt, by RFC 9309 ------------------------------------------------------------------------------

def may(robots, path):
    return sd.Robots(robots).allows("https://room.example" + path)


def test_a_star_in_a_rule_is_any_run_of_characters_and_a_dollar_is_the_end():
    """What re found the tool asking for, 18 Dec 2026: Python's parser reads these two rules as plain letters."""
    squarespace = "User-agent: *\nDisallow: /config\nDisallow: /*?format=json\nDisallow: /*&format=json\nAllow: /api/ui-extensions/\n"
    assert may(squarespace, "/music") and may(squarespace, "/music?month=12")
    assert not may(squarespace, "/music?format=json")                  # the Squarespace reader's own address
    assert not may(squarespace, "/music?month=12&format=json")
    no_questions = "User-agent: *\nDisallow: /*?\n"                    # Warner Parks'
    assert may(no_questions, "/upcoming-events/")
    assert not may(no_questions, "/upcoming-events/?ical=1")
    assert not may(no_questions, "/wp-json/tribe/events/v1/events?per_page=50&start_date=2026-12-18")
    pdfs = "User-agent: *\nDisallow: /*.pdf$\nDisallow: /exactly$\n"
    assert not may(pdfs, "/menus/dinner.pdf") and may(pdfs, "/menus/dinner.pdf?v=2") and may(pdfs, "/menus/dinner.pdfs")
    assert not may(pdfs, "/exactly") and may(pdfs, "/exactly/") and may(pdfs, "/exactly?x=1")
    assert not may("User-agent: *\nDisallow: *?lightbox=\n", "/events?lightbox=dataItem-1")   # Wix's, with no slash
    assert may("User-agent: *\nDisallow: *?lightbox=\n", "/events")
    assert not may("User-agent: *\nDisallow: /a*b*c\n", "/a-b-c") and may("User-agent: *\nDisallow: /a*b*c\n", "/a-c-b")
    assert not may("User-agent: *\nDisallow: private\n", "/private/x")  # no slash at its head: taken as it was meant


# Two robots.txt files as their sites served them to the tool on 18 Dec 2026, whole. The first is Squarespace's
# own, the same at six rooms' sites but for the Sitemap line (Zuma's, Acme Feed & Seed, Anzie Blue, the MVAN,
# Old Marshall Jail, Leveller): 29 names and "*" stand over one set of rules, some written with no space.
# The second is Warner Parks'.
SQUARESPACE_ROBOTS = """# Squarespace Robots Txt

User-agent: AI2Bot
User-agent: Ai2Bot-Dolma
User-agent: aiHitBot
User-agent: Amazonbot
User-agent: anthropic-ai
User-agent: Applebot-Extended
User-agent: Bytespider
User-agent: CCBot
User-agent: ClaudeBot
User-agent: cohere-ai
User-agent: cohere-training-data-crawler
User-agent: DuckAssistBot
User-agent: FacebookBot
User-agent: Google-Extended
User-agent: GoogleOther
User-agent: GoogleOther-Image
User-agent: GoogleOther-Video
User-agent: GPTBot
User-agent: img2dataset
User-agent: Meta-ExternalAgent
User-agent: MyCentralAIScraperBot
User-agent: omgili
User-agent: omgilibot
User-agent: Quora-Bot
User-agent: TikTokSpider
User-agent: YouBot
User-agent: AdsBot-Google
User-agent: AdsBot-Google-Mobile
User-agent: AdsBot-Google-Mobile-Apps
User-agent: *
Disallow: /config
Disallow: /search
Disallow: /account$
Disallow: /account/
Disallow: /commerce/digital-download/
Disallow: /api/
Allow: /api/ui-extensions/
Disallow: /static/
Disallow:/*?author=*
Disallow:/*&author=*
Disallow:/*?tag=*
Disallow:/*&tag=*
Disallow:/*?month=*
Disallow:/*&month=*
Disallow:/*?view=*
Disallow:/*&view=*
Disallow:/*?format=json
Disallow:/*&format=json
Disallow:/*?format=page-context
Disallow:/*&format=page-context
Disallow:/*?format=main-content
Disallow:/*&format=main-content
Disallow:/*?format=json-pretty
Disallow:/*&format=json-pretty
Disallow:/*?format=ical
Disallow:/*&format=ical
Disallow:/*?reversePaginate=*
Disallow:/*&reversePaginate=*

Sitemap: https://room.example/sitemap.xml
"""
WARNER_PARKS_ROBOTS = """# Default Flywheel robots file
User-agent: *
Disallow: /calendar/action*
Disallow: /events/action*
Allow: /*.css
Allow: /*.js
Disallow: /*?
Crawl-delay: 3
"""


def test_two_robots_files_as_their_sites_wrote_them():
    assert may(SQUARESPACE_ROBOTS, "/music") and may(SQUARESPACE_ROBOTS, "/events/2026/12/19/old-time-jam")
    assert not may(SQUARESPACE_ROBOTS, "/music?format=json")           # what the Squarespace reader asks for
    assert not may(SQUARESPACE_ROBOTS, "/calendar?view=list&format=json") and not may(SQUARESPACE_ROBOTS, "/calendar?format=ical")
    assert not may(SQUARESPACE_ROBOTS, "/calendar?month=12-2026")      # and a month of its calendar, which nothing here asks for
    assert not may(SQUARESPACE_ROBOTS, "/api/census/RecordHit") and may(SQUARESPACE_ROBOTS, "/api/ui-extensions/x")
    assert not may(SQUARESPACE_ROBOTS, "/account") and not may(SQUARESPACE_ROBOTS, "/account/orders") and may(SQUARESPACE_ROBOTS, "/accounting")
    squarespace = sd.Robots(SQUARESPACE_ROBOTS)
    assert not squarespace.named and squarespace.delay == 0 and len(squarespace.rules) == 28
    assert may(WARNER_PARKS_ROBOTS, "/upcoming-events/")
    assert not may(WARNER_PARKS_ROBOTS, "/upcoming-events/?ical=1")
    assert not may(WARNER_PARKS_ROBOTS, "/wp-json/tribe/events/v1/events?per_page=50&start_date=2026-12-18")
    assert not may(WARNER_PARKS_ROBOTS, "/events/action~agenda/") and may(WARNER_PARKS_ROBOTS, "/events/")
    assert may(WARNER_PARKS_ROBOTS, "/wp-content/themes/circa/style.css?ver=6")     # "Allow: /*.css" is longer than "Disallow: /*?"
    assert sd.Robots(WARNER_PARKS_ROBOTS).delay == 3


def test_the_longest_rule_decides_and_allow_wins_a_tie():
    rules = "User-agent: *\nDisallow: /events\nAllow: /events/list\nDisallow: /events/list/private\n"
    assert not may(rules, "/events") and not may(rules, "/events/2026")
    assert may(rules, "/events/list") and may(rules, "/events/list/week")
    assert not may(rules, "/events/list/private/x")
    assert may("User-agent: *\nDisallow: /shows\nAllow: /shows\n", "/shows")              # a tie
    assert may("User-agent: *\nDisallow: /\nAllow: /$\n", "/") and not may("User-agent: *\nDisallow: /\nAllow: /$\n", "/x")
    assert may("User-agent: *\nDisallow:\n", "/anything")                                 # an empty rule is none
    assert may("User-agent: *\nDisallow: /\n", "/robots.txt")                             # always (2.2.2)
    assert not may("User-agent: *\nDisallow: /a   # and a word after it\n", "/a")


def test_every_group_for_one_name_is_one_group():
    """Five of the 55 hosts write two groups for everyone, and Python's parser keeps the first alone."""
    twice = "User-agent: *\nDisallow: /a\n\nSitemap: https://room.example/sitemap.xml\n\nUser-agent: *\nDisallow: /b\n"
    assert not may(twice, "/a") and not may(twice, "/b") and may(twice, "/c")
    # A blank line does not end a group, and neither does a line of another kind.
    assert not may("User-agent: *\n\nDisallow: /private\n", "/private")
    assert not may("User-agent: slowbot\nCrawl-delay: 5\nUser-agent: *\nDisallow: /private\n", "/private")
    assert not may("User-agent: a\nUser-agent: *\nUser-agent: b\nDisallow: /private\n", "/private")
    # A rule in no group is no rule, and a file that begins with a byte-order mark is still read from its first line.
    assert may("Disallow: /\n", "/shows")
    assert not may("﻿User-agent: *\nDisallow: /private\n", "/private")
    assert not may("user-agent : *\r\ndisallow : /private\r\n", "/private") and not may("USER-AGENT:*\rDISALLOW:/private\r", "/private")


def test_rules_written_for_us_by_name_stand_in_place_of_everyones():
    for name in ("PickiPedia", "pickipedia", "Scene_Dumb", "PickiPedia Scene Dumb", "PickiPedia-Scene-Dumb", "PickiPedia Scene Dumb/1.0"):
        named = "User-agent: *\nDisallow: /\n\nUser-agent: %s\nDisallow: /private\n" % name
        assert sd.Robots(named).named and may(named, "/shows") and not may(named, "/private"), name
        shut_out = "User-agent: *\nAllow: /\n\nUser-agent: %s\nDisallow: /\n" % name
        assert not may(shut_out, "/shows"), name
    for name in ("PickiPediaBot", "Scene", "Dumb", "Googlebot"):                         # somebody else
        other = "User-agent: *\nDisallow: /private\n\nUser-agent: %s\nDisallow: /\n" % name
        assert not sd.Robots(other).named and may(other, "/shows") and not may(other, "/private"), name
    both = "User-agent: PickiPedia\nDisallow: /a\n\nUser-agent: *\nDisallow: /c\n\nUser-agent: Scene_Dumb\nDisallow: /b\n"
    assert not may(both, "/a") and not may(both, "/b") and may(both, "/c")                # ours are one group; everyone's is not ours
    # Every part of the name the tool sends that a site may write is in what it sends (RFC 9309, 2.2.1).
    assert "PickiPedia" in sd.USER_AGENT and "Scene_Dumb" in sd.USER_AGENT


def test_paths_are_compared_as_the_standard_says():
    cafe = "User-agent: *\nDisallow: /caf%C3%A9\nDisallow: /b%61r\nDisallow: /star-%2A\nDisallow: /cash-%24\n"
    assert not may(cafe, "/café") and not may(cafe, "/caf%c3%a9/menu")             # outside ASCII, either way it is written
    assert not may(cafe, "/bar") and not may(cafe, "/%62ar")                             # a plain letter written %XX is that letter
    assert not may(cafe, "/star-*") and may(cafe, "/star-x")                             # %2A is a star that stands for itself
    assert not may(cafe, "/cash-$") and may(cafe, "/cash-")
    assert may("User-agent: *\nDisallow: /a%2Fb\n", "/a/b")                               # a written slash is not a slash
    assert sd.robots_path("https://room.example") == "/" and sd.robots_path("https://room.example?x=1") == "/?x=1"
    assert sd.robots_path("https://room.example/a b?q=1#top") == "/a%20b?q=1"


def test_a_rule_of_many_stars_cannot_stall_the_build():
    import time
    rule = "User-agent: *\nDisallow: /" + "*a" * 60 + "$\n"
    began = time.time()
    assert may(rule, "/" + "a" * 5000 + "b")                                             # never ends in "a": no match
    assert not may(rule, "/" + "a" * 5000)
    assert time.time() - began < 1


def test_a_crawl_delay_is_kept_for_us_however_the_file_writes_it():
    """Seven of the 59 hosts read on 18 Dec 2026 begin their robots.txt as the first of these does."""
    def delay(text):
        return sd.Robots(text).delay

    assert delay("Crawl-delay: 10\nUser-agent: *\nDisallow:\nSitemap: https://a.example/sitemap.xml\n") == 10
    # a later group for everyone: Python's parser keeps only the file's first
    assert delay("User-agent: *\nDisallow:\n\nUser-agent: *\nCrawl-delay: 10\n") == 10
    assert delay("User-agent: *\nCrawl-delay: 2.5   # be gentle\n") == 2.5
    assert delay("User-agent: slowbot\nUser-agent: *\nCrawl-delay: 4\n") == 4
    # written for somebody else by name: not ours (Wix writes these for dotbot and AhrefsBot)
    assert delay("User-agent: *\nAllow: /\n\nUser-agent: dotbot\nCrawl-delay: 10\nUser-agent: AhrefsBot\nCrawl-delay: 10\n") == 0
    assert delay("User-agent: dotbot\nCrawl-delay: 10\nUser-agent: *\nDisallow: /private\n") == 0
    # the longest, where it says more than one; one for us by name stands over everyone's, and over one above them all
    assert delay("User-agent: *\nCrawl-delay: 5\nDisallow: /a\nCrawl-delay: 20\n") == 20
    assert delay("Crawl-delay: 30\nUser-agent: PickiPedia\nCrawl-delay: 2\n\nUser-agent: *\nCrawl-delay: 9\n") == 2
    assert delay("Crawl-delay: 30\nUser-agent: Scene_Dumb\nDisallow: /private\n\nUser-agent: *\nCrawl-delay: 9\n") == 30
    for nonsense in ("Crawl-delay: soon\n", "Crawl-delay: -3\n", "Crawl-delay: inf\n", "Crawl-delay: nan\n", ""):
        assert delay(nonsense) == 0


def test_a_delay_above_every_user_agent_line_is_kept_between_requests_and_builds(tmp_path, open_door):
    opener = FakeOpener({"https://first.example/robots.txt": b"Crawl-delay: 10\nUser-agent: *\nDisallow:\n",
                         "https://first.example/shows": b"<p>shows</p>"})
    clock = Clock()

    def run():
        net = sd.Net(tmp_path, budget=25, clock=clock, sleep=clock.sleep, opener=opener)
        return net, net.get("https://first.example/shows")

    net, page = run()                                # robots.txt is this build's one request to the host
    assert page is None and net.waited == ["https://first.example/shows"] and net.delay["first.example"] == 10
    assert opener.asked == ["https://first.example/robots.txt"] and clock.slept == []
    clock.now += 300                                 # the next build
    net, page = run()
    assert page.text == "<p>shows</p>" and net.waited == []
    assert opener.asked == ["https://first.example/robots.txt", "https://first.example/shows"]


def test_a_delay_written_for_us_stands_over_one_written_for_everyone(tmp_path, open_door):
    robots = b"Crawl-delay: 30\nUser-agent: PickiPedia Scene Dumb\nCrawl-delay: 2\nDisallow:\n\nUser-agent: *\nDisallow:\n"
    opener = FakeOpener({"https://kind.example/robots.txt": robots, "https://kind.example/a": b"a"})
    clock = Clock()
    net = sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep, opener=opener)
    assert net.get("https://kind.example/a").text == "a" and net.delay["kind.example"] == 2
    assert clock.slept == [2.0]


def test_the_squarespace_reader_is_refused_where_the_site_disallows_its_address(tmp_path, open_door):
    """Squarespace's own robots.txt: the page may be read, and its ?format=json may not. Never asked for."""
    page = b'<html><!-- This is Squarespace. --><body><p>Music every Friday</p></body></html>'
    opener = FakeOpener({"https://sq.example/robots.txt": b"User-agent: *\nDisallow: /config\nDisallow: /*?format=json\n",
                         "https://sq.example/music": page,
                         "https://sq.example/music?format=json": b'{"upcoming": [{"title": "Never read", "startDate": 1797700000000}]}'})
    clock = Clock()
    net = sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep, opener=opener)
    got = sd.read_calendar(net, "https://sq.example/music", "America/New_York", D(2026, 12, 18), D(2026, 12, 31))
    assert got["reader"] == "" and got["entries"] == []
    assert opener.asked == ["https://sq.example/robots.txt", "https://sq.example/music"]
    assert net.problems == [("https://sq.example/music?format=json", "robots.txt says no")]
    assert net.settled("https://sq.example/music?format=json")      # a no is an answer: no scene waits on it


class Redirects(FakeOpener):
    """An opener that follows a redirect as urllib does: it asks the guard (Net._hop) before each hop."""

    def __init__(self, pages, moves):
        super().__init__(pages)
        self.moves, self.hop = moves, None

    def open(self, request, timeout=None):
        url = request.full_url
        hops = 0
        while url in self.moves and hops < 5:
            self.asked.append(url)
            self.hop(url, self.moves[url])
            url, hops = self.moves[url], hops + 1
        self.asked.append(url)
        if url not in self.pages:
            raise sd.urllib.error.HTTPError(url, 404, "Not Found", {}, None)
        return FakeResponse(url, self.pages[url])


def redirecting(tmp_path, clock, pages, moves):
    opener = Redirects(pages, moves)
    net = sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep, opener=opener)
    opener.hop = net._hop
    return net, opener


def test_a_redirect_is_asked_of_robots_txt_before_it_is_followed(tmp_path, open_door):
    """The Outpost's events page leads to a search on The Grey Eagle's site: another host, with its own rules."""
    pages = {"https://small.example/robots.txt": b"User-agent: *\nDisallow:\n",
             "https://big.example/robots.txt": b"User-agent: *\nDisallow: /*?\n",
             "https://big.example/calendar/?search=SMALL": b"<p>never read</p>", "https://big.example/calendar/": b"<p>shows</p>"}
    clock = Clock()
    moves = {"https://small.example/events/": "https://big.example/calendar/?search=SMALL"}
    net, opener = redirecting(tmp_path, clock, pages, moves)
    # The first time, the new host's robots.txt is not kept: it is read, outside the request, and the address waits.
    assert net.get("https://small.example/events/") is None
    assert net.waited == ["https://small.example/events/"] and net.problems == []
    assert opener.asked == ["https://small.example/robots.txt", "https://small.example/events/", "https://big.example/robots.txt"]
    assert not net.settled("https://small.example/events/")
    # The next build: its robots.txt says no to an address with a question in it. That is an answer.
    clock.now += 300
    net, opener = redirecting(tmp_path, clock, pages, moves)
    assert net.get("https://small.example/events/") is None
    assert opener.asked == ["https://small.example/events/"]                    # the address it leads to was never asked for
    assert net.problems == [("https://small.example/events/",
                             "it leads to https://big.example/calendar/?search=SMALL, where robots.txt says no")]
    assert net.settled("https://small.example/events/")


def test_a_redirect_that_may_be_followed_is_and_its_host_keeps_its_own_pace(tmp_path, open_door):
    pages = {"https://small.example/robots.txt": b"", "https://big.example/robots.txt": b"User-agent: *\nCrawl-delay: 10\nDisallow: /private\n",
             "https://big.example/calendar/": b"<p>shows</p>", "https://small.example/shows/": b"<p>its own</p>"}
    clock = Clock()
    moves = {"https://small.example/events/": "https://big.example/calendar/", "https://small.example/shows": "https://small.example/shows/"}
    net, opener = redirecting(tmp_path, clock, pages, moves)
    # A redirect on the room's own host is followed as it comes, once robots.txt has been asked about where it leads.
    assert net.get("https://small.example/shows").text == "<p>its own</p>"
    assert net.cached("https://small.example/shows").final == "https://small.example/shows/"
    # One to another host waits for that host's robots.txt, and then for the ten seconds that file asks for.
    assert net.get("https://small.example/events/") is None and net.waited == ["https://small.example/events/"]
    clock.now += 5                                                             # big.example was asked five seconds ago
    net, opener = redirecting(tmp_path, clock, pages, moves)
    assert net.get("https://small.example/events/") is None and net.waited == ["https://small.example/events/"]
    assert opener.asked == ["https://small.example/events/"] and clock.slept[-1:] != [5.0]
    clock.now += 300
    net, opener = redirecting(tmp_path, clock, pages, moves)
    got = net.get("https://small.example/events/")
    assert got.text == "<p>shows</p>" and got.final == "https://big.example/calendar/"
    assert opener.asked == ["https://small.example/events/", "https://big.example/calendar/"]
    assert net.hosts["big.example"]["asked"] == clock.now                       # and the next address there waits its ten seconds


def test_a_redirect_to_a_host_whose_robots_txt_cannot_be_read_is_a_failure_that_settles(tmp_path, open_door):
    class Down(Redirects):
        def open(self, request, timeout=None):
            if request.full_url == "https://down.example/robots.txt":
                self.asked.append(request.full_url)
                raise sd.urllib.error.HTTPError(request.full_url, 503, "Service Unavailable", {}, None)
            return super().open(request, timeout)

    clock = Clock()
    moves = {"https://small.example/events/": "https://down.example/list"}
    seen = []
    for _ in range(4):
        opener = Down({"https://small.example/robots.txt": b"", "https://down.example/list": b"<p>never read</p>"}, moves)
        net = sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep, opener=opener)
        opener.hop = net._hop
        assert net.get("https://small.example/events/") is None
        seen.append((net.settled("https://small.example/events/"), "https://down.example/list" in opener.asked))
        clock.now += 7 * 3600
    assert seen[-1] == (True, False) and not any(asked for _, asked in seen)   # settled in the end; never fetched


def test_the_guard_asks_about_each_hop_and_a_robots_txt_may_lead_where_it_likes(tmp_path, open_door):
    asked = []
    guard = sd._Guarded(lambda old, new: asked.append((old, new)))
    request = sd.urllib.request.Request("https://small.example/events/")
    assert guard.redirect_request(request, None, 302, "Found", {}, "https://big.example/calendar/").full_url == "https://big.example/calendar/"
    assert asked == [("https://small.example/events/", "https://big.example/calendar/")]
    # A robots.txt that is itself moved is followed and read for the host that was asked (RFC 9309, 2.3.1.2).
    pages = {"https://www.moved.example/robots.txt": b"User-agent: *\nDisallow: /private\n", "https://moved.example/private": b"x",
             "https://moved.example/shows": b"<p>shows</p>"}
    clock = Clock()
    net, opener = redirecting(tmp_path, clock, pages, {"https://moved.example/robots.txt": "https://www.moved.example/robots.txt"})
    assert net.get("https://moved.example/private") is None and net.get("https://moved.example/shows").text == "<p>shows</p>"
    assert net.problems == [("https://moved.example/private", "robots.txt says no")]


def test_no_robots_file_is_a_yes_and_a_kept_copy_is_not_fetched_twice(tmp_path, open_door):
    opener = FakeOpener({"https://b.example/cal": b"BEGIN:VCALENDAR"})
    clock = Clock()
    net = sd.Net(tmp_path, max_age_hours=6, budget=60, clock=clock, sleep=clock.sleep, opener=opener)
    first = net.get("https://b.example/cal")
    assert first.fetched == "2026-12-18T20:00:01Z" and net.fetched == 1
    again = sd.Net(tmp_path, max_age_hours=6, budget=60, clock=clock, sleep=clock.sleep, opener=opener)
    assert again.get("https://b.example/cal").body == b"BEGIN:VCALENDAR" and again.fetched == 0
    clock.now += 7 * 3600
    later = sd.Net(tmp_path, max_age_hours=6, budget=60, clock=clock, sleep=clock.sleep, opener=opener)
    assert later.get("https://b.example/cal").stale is False and later.fetched == 1


def test_offline_and_out_of_seconds_hand_back_what_is_kept(tmp_path, open_door):
    opener = FakeOpener({"https://c.example/cal": b"one"})
    clock = Clock()
    sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep, opener=opener).get("https://c.example/cal")
    clock.now += 9 * 3600
    offline = sd.Net(tmp_path, offline=True, clock=clock, sleep=clock.sleep, opener=FakeOpener({}))
    assert offline.get("https://c.example/cal").text == "one"
    assert offline.get("https://c.example/never") is None
    assert offline.untried == ["https://c.example/never"]     # never asked: whatever wants it is not whole yet
    spent = sd.Net(tmp_path, budget=0, clock=clock, sleep=clock.sleep, opener=opener)
    got = spent.get("https://c.example/cal")
    assert got.text == "one" and got.stale is True and spent.fetched == 0


def test_a_failed_fetch_keeps_the_older_copy_and_says_so(tmp_path, open_door):
    clock = Clock()
    sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep,
           opener=FakeOpener({"https://d.example/cal": b"old"})).get("https://d.example/cal")
    clock.now += 9 * 3600
    net = sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep, opener=FakeOpener({}))
    got = net.get("https://d.example/cal")
    assert got.text == "old" and got.stale is True
    assert net.problems and net.problems[0][0] == "https://d.example/cal"


class HangingOpener(FakeOpener):
    """Answers what it holds. A host named in `hangs` never answers: the request takes its whole time."""

    def __init__(self, pages, hangs, clock):
        super().__init__(pages)
        self.hangs, self.clock, self.timeouts = set(hangs), clock, []

    def open(self, request, timeout=None):
        self.timeouts.append(timeout)
        if sd.urllib.parse.urlparse(request.full_url).netloc in self.hangs:
            self.asked.append(request.full_url)
            self.clock.now += timeout
            raise TimeoutError("timed out")
        return super().open(request, timeout)


def test_a_host_that_hangs_is_left_alone_for_a_while_so_it_cannot_keep_the_rest_from_being_read(tmp_path, open_door):
    clock = Clock()
    opener = HangingOpener({"https://fine.example/cal": b"fine"}, {"dead.example"}, clock)

    def run():
        net = sd.Net(tmp_path, budget=25, clock=clock, sleep=clock.sleep, opener=opener)
        return net, net.get("https://dead.example/cal"), net.get("https://fine.example/cal")

    net, dead, fine = run()
    assert dead is None and fine.text == "fine"
    assert opener.asked == ["https://dead.example/robots.txt", "https://fine.example/robots.txt", "https://fine.example/cal"]
    assert opener.timeouts == [15, 10, 9]            # a request gets fifteen seconds, or what is left of the budget
    assert net.problems == [("https://dead.example/cal", "robots.txt could not be read")]
    clock.now += 300                                 # the next build does not ask the dead host at all
    net, dead, fine = run()
    assert dead is None and fine.text == "fine" and len(opener.asked) == 3 and net.problems == []
    clock.now += 1800                                # half an hour after it failed, once more
    net, dead, fine = run()
    assert opener.asked[3:] == ["https://dead.example/robots.txt"]
    clock.now += 1800                                # it failed twice running: an hour this time
    run()
    assert len(opener.asked) == 4
    assert not sd.Net(tmp_path, offline=True, clock=clock).settled("https://dead.example/cal")
    clock.now += 1800
    run()
    assert len(opener.asked) == 5
    # Three times running it never answered: it is done with for now, and its scene goes on without it.
    assert sd.Net(tmp_path, offline=True, clock=clock).settled("https://dead.example/cal")


def test_an_answer_settles_an_address_at_once_and_a_later_copy_wipes_the_note(tmp_path, open_door):
    clock = Clock()
    pages = {}
    net = sd.Net(tmp_path, budget=25, clock=clock, sleep=clock.sleep, opener=FakeOpener(pages))
    assert net.get("https://g.example/feed") is None           # a 404: its site answered
    note = net.missed("https://g.example/feed")
    assert note["why"].startswith("HTTP 404") and note["answered"] is True and note["count"] == 1
    assert net.settled("https://g.example/feed")
    pages["https://g.example/feed"] = b"here now"
    clock.now += 600                                           # ten minutes on it is not asked again
    again = sd.Net(tmp_path, budget=25, clock=clock, sleep=clock.sleep, opener=FakeOpener(pages))
    assert again.get("https://g.example/feed") is None and again.fetched == 0
    clock.now += 1800
    later = sd.Net(tmp_path, budget=25, clock=clock, sleep=clock.sleep, opener=FakeOpener(pages))
    assert later.get("https://g.example/feed").text == "here now"
    assert later.missed("https://g.example/feed") is None


def test_a_fetch_stopped_from_outside_has_still_left_its_note(tmp_path, open_door):
    class Stopped(BaseException):
        pass

    class Stalls(FakeOpener):
        def open(self, request, timeout=None):
            self.asked.append(request.full_url)
            raise Stopped()

    clock = Clock()
    opener = Stalls({})
    with pytest.raises(Stopped):
        sd.Net(tmp_path, budget=25, clock=clock, sleep=clock.sleep, opener=opener).get("https://stall.example/cal")
    clock.now += 300
    net = sd.Net(tmp_path, budget=25, clock=clock, sleep=clock.sleep, opener=opener)
    assert net.get("https://stall.example/cal") is None and len(opener.asked) == 1     # not asked again yet
    assert net.missed("https://stall.example/robots.txt")["why"].startswith("asked, and the run was stopped")


def test_copies_and_notes_nobody_has_touched_in_a_month_are_thrown_out(tmp_path, open_door):
    clock = Clock()
    opener = FakeOpener({"https://e.example/feed?day=1": b"old", "https://e.example/new": b"new"})
    net = sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep, opener=opener)
    assert net.get("https://e.example/feed?day=1").text == "old" and net.get("https://e.example/gone") is None
    assert net.prune() == 0
    clock.now += 31 * 86400
    net = sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep, opener=opener)
    assert net.get("https://e.example/new").text == "new"
    assert net.prune() == 2
    assert net.cached("https://e.example/feed?day=1") is None and net.missed("https://e.example/gone") is None
    assert sorted(path.suffix for path in (tmp_path / "raw").iterdir()) == [".bin", ".json"]


def as_bytes(pages):
    return {url: (body if isinstance(body, str) else json.dumps(body)).encode() for url, body in pages.items()}


def test_the_fetch_asks_first_for_what_was_never_asked_then_for_what_was_asked_longest_ago(tmp_path, open_door):
    wiki = a_wiki()
    wiki["venues"]["The Station Inn"]["params"]["calendar"] = "https://station.example/shows"
    opener = FakeOpener({url: b"<p>nothing a machine reads</p>" for url in (
        "https://dees.example/shows", "https://station.example/shows", "https://assoc.example/calendar")})
    clock = Clock()

    def net(budget=60):
        return sd.Net(tmp_path, budget=budget, clock=clock, sleep=clock.sleep, opener=opener)

    net().get("https://station.example/shows")
    clock.now += 3600
    net().get("https://dees.example/shows")
    clock.now += 7 * 3600                            # both have gone stale; the listing was never asked
    del opener.asked[:]
    assert sd.fetch(wiki, net(), D(2026, 12, 18)) == 3
    assert [url for url in opener.asked if not url.endswith("/robots.txt")] == [
        "https://assoc.example/calendar", "https://station.example/shows", "https://dees.example/shows"]
    clock.now += 7 * 3600
    del opener.asked[:]
    assert sd.fetch(wiki, net(budget=0), D(2026, 12, 18)) == 3 and opener.asked == []     # no seconds, no asking


def test_a_scenes_file_is_written_only_when_it_is_whole_and_the_last_whole_one_stands_meanwhile(tmp_path, open_door):
    cache = tmp_path / "cache"
    cache.mkdir()
    wiki = a_wiki()
    (cache / "wiki.json").write_text(json.dumps(wiki))

    def build(name):
        assert sd.main(["build", "--cache", str(cache), "--out", str(tmp_path / name), "--today", "2026-12-18"]) == 0
        return tmp_path / name

    # A cache that starts empty: neither of Nashville's two calendars has been asked, and no file is written.
    out = build("one")
    assert not (out / "nashville.json").exists() and (out / "nowhere.json").exists()
    assert json.loads((out / "log.json").read_text())["Nashville"][-1].startswith("held back: 2 addresses not asked yet")

    # One of the two is read: still not whole.
    clock = Clock()
    pages = as_bytes(a_net().pages)
    sd.Net(cache, budget=60, clock=clock, sleep=clock.sleep, opener=FakeOpener(pages)).get("https://dees.example/shows")
    assert not (build("two") / "nashville.json").exists()

    # Both, and the feed the listing's page names: whole, and written.
    net = sd.Net(cache, budget=60, clock=clock, sleep=clock.sleep, opener=FakeOpener(pages))
    assert sd.fetch(wiki, net, D(2026, 12, 18)) == 2 and net.fetched == 2
    whole = (build("three") / "nashville.json").read_text()
    assert len(json.loads(whole)["events"]) == 6

    # A room is given a calendar. Until it has been asked, the last whole file stands, to the byte.
    wiki["venues"]["The Station Inn"]["params"]["calendar"] = "https://station.example/shows"
    (cache / "wiki.json").write_text(json.dumps(wiki))
    out = build("four")
    assert (out / "nashville.json").read_text() == whole
    assert "https://station.example/shows" in json.loads((out / "log.json").read_text())["Nashville"][-1]

    # Its site answers that there is no such page. That is an answer: the scene is whole again, without it.
    clock.now += 300
    net = sd.Net(cache, budget=60, clock=clock, sleep=clock.sleep, opener=FakeOpener(pages))
    sd.fetch(wiki, net, D(2026, 12, 18))
    data = json.loads((build("five") / "nashville.json").read_text())
    # And the page says what the site said: a wrong calendar= is a person's to put right.
    assert [(source["page"], source["notes"]) for source in data["sources"] if not source["reader"]] == [
        ("The Station Inn", "not fetched: HTTP 404 Not Found")]
    assert len(data["events"]) == 6


def test_our_own_network_is_never_fetched(tmp_path):
    net = sd.Net(tmp_path, budget=60, opener=FakeOpener({}))
    for url in ("http://127.0.0.1:8080/job/", "http://10.0.0.2:8080/", "http://169.254.169.254/latest/", "file:///etc/passwd"):
        assert net.get(url) is None
    assert len(net.problems) == 4
    with pytest.raises(podcast_net.UnsafeFeedURL):
        sd._Guarded().redirect_request(None, None, 302, "Found", {}, "http://10.0.0.2:8080/")


# -- writing ----------------------------------------------------------------------------------------------

class FakeWiki:
    def __init__(self, pages=None):
        self.pages, self.saved = pages or {}, []

    def get_text(self, title):
        return self.pages.get(title)

    def save(self, title, text, summary):
        self.saved.append((title, summary))
        self.pages[title] = json.dumps(json.loads(text), indent="\t")   # the wiki sets JSON out its own way
        return "updated"


def test_a_scenes_page_is_written_only_when_something_but_the_stamp_changed():
    data, _ = sd.build_scene("Nashville", a_wiki(), a_net(), D(2026, 12, 18), 14)
    wiki = FakeWiki()
    said = []
    assert sd.publish({"Nashville": data}, wiki, said.append) == 1
    assert wiki.saved[0][0] == "Module:Scene/Nashville.json" and "read at block 26659500" in wiki.saved[0][1]
    later = json.loads(json.dumps(data))
    later["meta"]["read"], later["meta"]["block"] = "2026-12-18T20:05:00Z", 26659525
    assert sd.publish({"Nashville": later}, wiki, said.append) == 0          # same nights, five minutes on
    later["sources"][0]["read"] = "2026-12-19T02:05:00Z"
    assert sd.publish({"Nashville": later}, wiki, said.append) == 0          # a calendar read again, saying the same
    later["events"] = later["events"][1:]
    assert sd.publish({"Nashville": later}, wiki, said.append) == 1          # a night gone
    tomorrow = json.loads(json.dumps(later))
    tomorrow["meta"]["from"] = "2026-12-19"
    assert sd.publish({"Nashville": tomorrow}, wiki, said.append) == 1       # the day turned
    assert said == ["Module:Scene/Nashville.json: updated", "Module:Scene/Nashville.json: unchanged",
                    "Module:Scene/Nashville.json: unchanged",
                    "Module:Scene/Nashville.json: updated", "Module:Scene/Nashville.json: updated"]


def test_an_edits_summary_counts_the_calendars_read_and_not_the_ones_wanted():
    # The first file the build wrote said "98 nights from 26 calendars" of a file read from 11 of 26.
    data, _ = sd.build_scene("Nashville", a_wiki(), a_net(), D(2026, 12, 18), 14)
    data = json.loads(json.dumps(data))
    one = data["sources"][0]
    data["sources"] = [dict(one, reader="ical"), dict(one, reader=""), dict(one, reader="pattern")]
    assert sd.calendars_read(data) == 2
    wiki = FakeWiki()
    assert sd.publish({"Nashville": data}, wiki, lambda line: None) == 1
    assert wiki.saved == [("Module:Scene/Nashville.json", "Scene Dumb: %d events from 2 of 3 calendars, "
                           "read at block 26659500" % len(data["events"]))]


# -- the weather: the NWS's own forecast page for a scene's point ------------------------------------------

# What forecast.weather.gov/MapClick.php?lat=27.7627&lon=-82.6441&FcstType=json gave on 20 Dec 2026 at 01:12Z,
# cut to five of its fourteen periods: the fifth is one that turns, drawn by a DualImage.php of two icons.
NWS = """{
 "creationDate": "2026-12-19T13:57:18-05:00",
 "productionCenter": "Tampa Bay, FL",
 "location": {
  "areaDescription": "St. Petersburg, Whitted Airport FL"
 },
 "time": {
  "startPeriodName": [
   "Tonight",
   "Sunday",
   "Sunday Night",
   "Monday",
   "Monday Night"
  ],
  "startValidTime": [
   "2026-12-19T20:00:00-05:00",
   "2026-12-20T06:00:00-05:00",
   "2026-12-20T18:00:00-05:00",
   "2026-12-21T06:00:00-05:00",
   "2026-12-21T18:00:00-05:00"
  ],
  "tempLabel": [
   "Low",
   "High",
   "Low",
   "High",
   "Low"
  ]
 },
 "data": {
  "temperature": [
   "48",
   "65",
   "57",
   "68",
   "63"
  ],
  "pop": [
   null,
   null,
   null,
   null,
   "30"
  ],
  "weather": [
   "Mostly Cloudy",
   "Mostly Cloudy",
   "Mostly Cloudy",
   "Cloudy",
   "Cloudy then Scattered Showers"
  ],
  "iconLink": [
   "https://forecast.weather.gov/newimages/medium/nbkn.png",
   "https://forecast.weather.gov/newimages/medium/bkn.png",
   "https://forecast.weather.gov/newimages/medium/nbkn.png",
   "https://forecast.weather.gov/newimages/medium/ovc.png",
   "https://forecast.weather.gov/DualImage.php?i=novc&j=nshra&jp=30"
  ],
  "hazard": [
   "Rip Current Statement"
  ],
  "hazardUrl": [
   "https://forecast.weather.gov/showsigwx.php?warnzone=FLZ050&amp;warncounty=FLC103&amp;firewxzone=FLZ050&amp;local_place1=St.+Petersburg%2C+Whitted+Airport+FL&amp;product1=Rip+Current+Statement"
  ],
  "text": [
   "Mostly cloudy, with a low around 48. North northeast wind 9 to 14 mph. ",
   "Mostly cloudy, with a high near 65. North northeast wind 7 to 9 mph. ",
   "Mostly cloudy, with a low around 57. East northeast wind around 9 mph. ",
   "Cloudy, with a high near 68. East northeast wind around 8 mph. ",
   "Scattered showers after 1am.  Mostly cloudy, with a low around 63. East wind 9 to 14 mph.  Chance of precipitation is 30%."
  ]
 }
}"""


def weather_wiki():
    wiki = a_wiki()
    wiki["scenes"]["Nashville"]["params"].update({"lat": "27.762727", "lon": "-82.644131"})
    return wiki


def test_a_scene_point_is_its_pages_lat_and_lon_and_nothing_else():
    wiki = weather_wiki()
    assert sd.point_of("Nashville", wiki) == ("27.7627", "-82.6441")
    assert sd.weather_url("Nashville", wiki) == \
        "https://forecast.weather.gov/MapClick.php?lat=27.7627&lon=-82.6441&FcstType=json"
    for lat, lon in (("", ""), ("27.7", ""), ("north", "-82"), ("91", "-82"), ("27", "-181"), ("nan", "nan")):
        wiki["scenes"]["Nashville"]["params"].update({"lat": lat, "lon": lon})
        assert sd.point_of("Nashville", wiki) is None and sd.weather_url("Nashville", wiki) == ""
    del wiki["scenes"]["Nashville"]["params"]["lat"]
    assert sd.point_of("Nashville", wiki) is None


def test_the_forecast_is_copied_in_the_nws_own_words_on_the_scenes_clock():
    got = sd.read_weather(sd.Fetched("u", "u", 200, "application/json", NWS.encode(), "2026-12-20T01:12:00Z"),
                          "America/New_York", "2026-12-20T01:30:00Z")
    assert got["issued"] == "2026-12-19 13:57" and got["office"] == "Tampa Bay, FL"
    assert got["where"] == "St. Petersburg, Whitted Airport FL"
    assert got["periods"][0] == ["Tonight", "2026-12-19 20", 0, "48", "Mostly Cloudy",
                                 "Mostly cloudy, with a low around 48. North northeast wind 9 to 14 mph.", "nbkn", None]
    assert [p[0] for p in got["periods"]] == ["Tonight", "Sunday", "Sunday Night", "Monday", "Monday Night"]
    assert [p[2] for p in got["periods"]] == [0, 1, 0, 1, 0]
    turning = got["periods"][4]
    assert turning[6] == "novc then nshra" and turning[7] == 30 and "  " not in turning[5]
    assert got["hazards"] == [["Rip Current Statement", "https://forecast.weather.gov/showsigwx.php?warnzone=FLZ050"
                               "&warncounty=FLC103&firewxzone=FLZ050&local_place1=St.+Petersburg%2C+Whitted+Airport+FL"
                               "&product1=Rip+Current+Statement"]]
    # In Chicago's clock the same hours are an hour earlier: an offset is laid on the scene's own time.
    assert sd.read_weather(sd.Fetched("u", "u", 200, "", NWS.encode(), "2026-12-20T01:12:00Z"),
                           "America/Chicago", "2026-12-20T01:30:00Z")["periods"][0][1] == "2026-12-19 19"


def test_a_forecast_too_old_or_unreadable_is_no_weather():
    def read(body, fetched="2026-12-20T01:12:00Z", read="2026-12-20T01:30:00Z", zone="America/New_York"):
        return sd.read_weather(sd.Fetched("u", "u", 200, "", body.encode(), fetched), zone, read)
    assert read(NWS, read="2026-12-20T13:12:00Z") is not None              # twelve hours: still shown
    assert read(NWS, read="2026-12-20T13:13:00Z") is None                  # a minute more: not
    assert read(NWS, zone="") is None
    for body in ("", "<html>Service unavailable</html>", "[]", '{"time": {}, "data": {}}',
                 '{"time": {"startPeriodName": [], "startValidTime": []}, "data": {}}'):
        assert read(body) is None
    assert sd.read_weather(None, "America/New_York", "2026-12-20T01:30:00Z") is None


def test_a_kept_forecast_is_asked_again_after_an_hour_and_a_calendar_after_six(tmp_path, open_door):
    url = "https://forecast.weather.gov/MapClick.php?lat=27.7627&lon=-82.6441&FcstType=json"
    pages = {"https://forecast.weather.gov/robots.txt": b"", url: NWS.encode()}
    opener, clock = FakeOpener(pages), Clock()

    def run():                                      # each build's fetch is a net of its own
        return sd.Net(tmp_path, budget=60, clock=clock, sleep=clock.sleep, opener=opener)
    assert run().get(url, 3600) is not None and opener.asked.count(url) == 1
    clock.now += 3599
    run().get(url, 3600)
    assert opener.asked.count(url) == 1
    clock.now += 2
    run().get(url, 3600)
    assert opener.asked.count(url) == 2
    clock.now += 3601
    run().get(url)                                  # the net's own six hours: still fresh
    assert opener.asked.count(url) == 2


def test_the_build_puts_the_weather_in_the_file_and_a_change_of_it_is_written(tmp_path):
    wiki = weather_wiki()
    url = sd.weather_url("Nashville", wiki)

    class Kept(FakeNet):
        def cached(self, address):
            return sd.Fetched(address, address, 200, "", NWS.encode(), "2026-12-18T19:30:00Z") if address == url else None
    data, _ = sd.build_scene("Nashville", wiki, Kept({}), D(2026, 12, 18), 14)
    assert data["weather"]["page"] == "https://forecast.weather.gov/MapClick.php?lat=27.7627&lon=-82.6441"
    assert len(data["weather"]["periods"]) == 5
    assert json.loads(sd.dump(data)) == data
    older = json.loads(sd.dump(data))
    older["weather"]["periods"][0][3] = "47"
    assert sd.differs(sd.dump(older), data)
    wiki_client = FakeWiki()
    sd.publish({"Nashville": data}, wiki_client, lambda line: None)
    assert wiki_client.saved[0][1].endswith("; the NWS forecast issued 2026-12-19 12:57")   # on Nashville's clock
    # A scene with no point has none, and its file says so.
    no_point = a_wiki()
    assert sd.build_scene("Nashville", no_point, Kept({}), D(2026, 12, 18), 14)[0]["weather"] is None


# -- who is playing: a band's picture and members, a picker's picture, and who the big graph has -------------

BAND_PAGE = """{{BandInfo|name=The Ridge Runners|image=File:Ridge Runners.jpg|kind=regular}}
{{Band member|Ada Fiddle|fiddle|source=https://ridge.example/about}}
{{Band member|[[Bo Banjo]]|banjo|source=https://ridge.example/about}}
{{Band member|Cy Gone|bass|until=2024-05-01|source=https://ridge.example/about}}
{{Band member|Di Maybe|guitar|status=proposed}}
<proposed by="Blu">{{Band member|Ed Unread|dobro}}</proposed>
{{Band member|Ada Fiddle|vocals}}
"""


def test_a_bands_page_says_its_picture_and_who_is_in_it_now_as_a_person_verified():
    assert sd.band_of(BAND_PAGE) == {"image": "Ridge Runners.jpg", "members": ["Ada Fiddle", "Bo Banjo"]}
    assert sd.band_of("{{BandInfo|name=X|image=[[File:x.jpg]]}}") == {"image": "", "members": []}
    assert sd.picture("Image:Some One.png") == "Some One.png" and sd.picture("a|b.jpg") == ""


def test_faces_are_the_nights_bands_and_pickers_with_something_to_show():
    wiki = {"bands": {"The Ridge Runners": sd.band_of(BAND_PAGE),
                      "Quiet Band": {"image": "", "members": ["Nobody Known"]}},
            "pickers": {"Bo Banjo": {"image": "Bo.jpg"}, "Fil Pate": {"image": ""}}}
    rows = [{"known": ["The Ridge Runners"]}, {"known": ["Quiet Band", "Fil Pate"]}, {"known": []}]
    faces = sd.faces_of(rows, wiki, frozenset({"Ada Fiddle", "Bo Banjo"}))
    assert faces == {"The Ridge Runners": {"image": "Ridge Runners.jpg", "members": ["Ada Fiddle", "Bo Banjo"]},
                     "Ada Fiddle": {"graph": 1}, "Bo Banjo": {"image": "Bo.jpg", "page": 1, "graph": 1},
                     "Fil Pate": {"page": 1}}


def test_who_the_big_graph_has_is_read_from_its_file_or_is_no_one(tmp_path):
    graph = tmp_path / "graph.json"
    graph.write_text(json.dumps({"people": [["Ada Fiddle", 0, ""], ["Bo Banjo", 1, ""], [], [3]]}))
    assert sd.graph_people(str(graph)) == {"Ada Fiddle": {}, "Bo Banjo": {}}
    assert sd.graph_people("") == {} and sd.graph_people(str(tmp_path / "none.json")) == {}
    graph.write_text("not json")
    assert sd.graph_people(str(graph)) == {}


def test_a_pickers_pieces_are_counted_by_kind_and_tier_and_an_era_is_none(tmp_path):
    music = [["a", "record", "", "", "", 2], ["b", "show", "", "", "", 2], ["c", "show", "", "", "", 2],
             ["d", "record", "", "", "", 1], ["e", "show", "", "", "", 1], ["f", "show", "", "", "", 0],
             ["g", "record", "", "", "", 0], ["h", "era", "", "", "", 2], ["short", "record"]]
    cast = [[[0, "fiddle"], [0, "vocals"]], [[0, ""], [1, ""]], [[0, ""]], [[1, ""]], [[1, ""]], [[1, ""], [9, ""]],
            [[1, ""]], [[0, ""], [1, ""]], [[0, ""]]]
    graph = tmp_path / "graph.json"
    graph.write_text(json.dumps({"people": [["Ada Fiddle"], ["Bo Banjo"]], "music": music, "cast": cast}))
    # Two lines of one cast are one piece; an era, a row too short to say its tier, and a stranger count for nobody.
    assert sd.graph_people(str(graph)) == {"Ada Fiddle": {"pr": 1, "ps": 2},
                                           "Bo Banjo": {"ps": 1, "fr": 1, "fs": 1, "us": 1, "ur": 1}}


def test_a_scenes_pickers_are_ranked_as_the_bacon_graphs_rank_a_connection():
    graph = {"Many Shows": {"ps": 110, "fr": 11}, "One Record": {"pr": 1}, "Record And Shows": {"pr": 1, "ps": 25},
             "Full Only": {"fr": 14, "fs": 6}, "Fuller": {"fr": 14, "us": 7}, "Loose": {"ur": 3}, "Nobody": {}}
    names = ["Nobody", "Loose", "Full Only", "Fuller", "Many Shows", "One Record", "Record And Shows", "Unknown",
             "Also unknown"]
    # A step above always outranks a step below: one Permanent record before 110 Permanent shows.
    assert sd.ranked(names, graph) == ["Record And Shows", "One Record", "Many Shows", "Fuller", "Full Only",
                                       "Loose", "Also unknown", "Nobody", "Unknown"]
    assert sd.ranked(["b", "A"], {}) == ["A", "b"]


def test_a_scenes_file_ranks_its_pickers_and_tallies_those_the_graph_has_pieces_for():
    graph = {"Sierra Hull": {"fr": 11, "ps": 18}, "John Mailander": {"pr": 1, "ps": 25}, "Fil Pate": {}}
    data = sd.build_scene("Nashville", a_wiki(), a_net(), D(2026, 12, 18), 14, graph=graph)[0]
    assert data["pickers"] == ["John Mailander", "Sierra Hull"]
    assert data["tallies"] == {"John Mailander": {"pr": 1, "ps": 25}, "Sierra Hull": {"fr": 11, "ps": 18}}
    assert json.loads(sd.dump(data))["tallies"] == data["tallies"]
    # With no graph, by name, and no tallies.
    assert sd.build_scene("Nashville", a_wiki(), a_net(), D(2026, 12, 18), 14)[0]["tallies"] == {}

# -- a ticket seller's listing a room's own page draws: TuneHatch's frame, Shotgun's script -------------------

# What TuneHatch's frame asked for for One World Brewing West on 20 Dec 2026, cut to its fields that are read
# and to four shows: one private, one taken down; and a second page, as its pagination says there is.
TUNEHATCH_ID = "fb7fddc6-b4bd-43cb-ac1f-ff3d759241ce"
TUNEHATCH_FIRST = sd.TUNEHATCH_FEED % (TUNEHATCH_ID, TUNEHATCH_ID, "2026-12-20")
TUNEHATCH_PAGE = {"success": True, "pagination": {"limit": 50, "offset": 0, "total": 51}, "data": [
    {"name": "Bluegrass Solstice Sunday", "startsAt": "2026-12-20T19:00:00Z", "endsAt": "2026-12-20T22:00:00Z",
     "status": "published", "published": True, "private": False, "deletedAt": None, "genre": None,
     "performerNames": [], "venueName": "One World Brewing West", "slug": "bluegrass-solstice-sunday"},
    {"name": "Quack Shack", "startsAt": "2026-12-21T00:00:00Z", "endsAt": None, "status": "published",
     "published": True, "private": False, "deletedAt": None, "genre": "Rock", "performerNames": ["Quack Shack"]},
    {"name": "A private party", "startsAt": "2026-12-22T00:00:00Z", "status": "published", "published": True,
     "private": True, "deletedAt": None},
    {"name": "Called off", "startsAt": "2026-12-23T00:00:00Z", "status": "published", "published": True,
     "private": False, "deletedAt": "2026-12-19T12:00:00Z"}]}
TUNEHATCH_SECOND = {"success": True, "pagination": {"limit": 50, "offset": 50, "total": 51}, "data": [
    {"name": "Mashup Mondays", "startsAt": "2026-12-22T01:00:00Z", "status": "published", "published": True,
     "private": False, "deletedAt": None}]}


def test_a_tunehatch_frame_is_read_from_the_json_it_asks_for_page_by_page_before_an_empty_events_calendar():
    entries = sd.read_tunehatch(TUNEHATCH_PAGE, "America/New_York")
    assert [(e["start"], e["timed"], e["end"], e["title"], e["artists"], e["categories"]) for e in entries] == [
        (dt.datetime(2026, 12, 20, 14, 0), True, dt.datetime(2026, 12, 20, 17, 0), "Bluegrass Solstice Sunday", [], []),
        (dt.datetime(2026, 12, 20, 19, 0), True, None, "Quack Shack", ["Quack Shack"], ["Rock"])]
    assert [e["url"] for e in entries] == ["https://tunehatch.com/shows/bluegrass-solstice-sunday", ""]
    # Dee's page draws its frame, escaped as WordPress writes it, beside The Events Calendar's markup.
    page = ('<div class="tribe-events"></div><iframe src="https://tunehatch.com/embed/venue/%s?view=flyer&#038;hidePast=false">'
            '</iframe>' % TUNEHATCH_ID.upper())
    second = TUNEHATCH_FIRST.replace("offset=0", "offset=50")
    net = FakeNet({"https://room.example/shows/": page, TUNEHATCH_FIRST: TUNEHATCH_PAGE, second: TUNEHATCH_SECOND})
    got = sd.read_calendar(net, "https://room.example/shows/", "America/New_York", D(2026, 12, 20), D(2027, 1, 2))
    assert got["reader"] == "tunehatch" and got["feed"] == TUNEHATCH_FIRST
    assert [e["title"] for e in got["entries"]] == ["Bluegrass Solstice Sunday", "Quack Shack", "Mashup Mondays"]
    assert got["notes"] == ["2 pages of the feed"]
    assert not any("tribe" in url for url in net.asked)      # the frame is what the page shows: asked first
    assert "starts_after=2026-12-20T00%3A00%3A00.000Z" in TUNEHATCH_FIRST and "venue_id=" + TUNEHATCH_ID in TUNEHATCH_FIRST
    # A room whose calendar= is the frame itself (Rudy's Jazz Room, whose own calendar page draws the same
    # shows by script from its own copy of them, with every hour marked UTC that is the room's own).
    frame = "https://tunehatch.com/embed/venue/" + TUNEHATCH_ID
    own = FakeNet({frame: "<html><body><div id=app></div></body></html>", TUNEHATCH_FIRST: TUNEHATCH_PAGE,
                   second: TUNEHATCH_SECOND})
    framed = sd.read_calendar(own, frame, "America/New_York", D(2026, 12, 20), D(2027, 1, 2))
    assert framed["reader"] == "tunehatch" and len(framed["entries"]) == 3
    broken = FakeNet({"https://room.example/shows/": page})
    gone = sd.read_calendar(broken, "https://room.example/shows/", "America/New_York", D(2026, 12, 20), D(2027, 1, 2))
    assert "a TuneHatch calendar is framed in the page but did not read" in gone["notes"]


# What Shotgun's listing script asked for for Night We Met on 20 Dec 2026, cut to two events.
SHOTGUN_JSON = {"events": [
    {"id": "632107", "name": "Selecta Sessions",
     "permalink": "https://shotgun.live/events/selecta-sessions12-26?utm_medium=widget&utm_term=html_widget",
     "startTime": 1798340400, "endTime": 1798362000, "timezone": "America/Chicago", "tags": [], "isSoldOut": False},
    {"id": "617245", "name": "Neil Frances", "permalink": "https://shotgun.live/events/neil-frances?utm_medium=widget",
     "startTime": 1798772400, "endTime": 1798794000, "timezone": "America/Chicago",
     "tags": [{"id": "6", "name": "House"}, {"id": "28", "name": "Electro"}], "isSoldOut": True}]}


def test_a_shotgun_listing_is_read_from_the_organizer_its_page_names():
    entries = sd.read_shotgun(SHOTGUN_JSON, "America/Chicago")
    assert [(e["start"], e["end"], e["title"], e["url"], e["status"], e["categories"]) for e in entries] == [
        (dt.datetime(2026, 12, 26, 21, 0), dt.datetime(2026, 12, 27, 3, 0), "Selecta Sessions",
         "https://shotgun.live/events/selecta-sessions12-26", "", []),
        (dt.datetime(2026, 12, 31, 21, 0), dt.datetime(2027, 1, 1, 3, 0), "Neil Frances",
         "https://shotgun.live/events/neil-frances", "sold out", ["House", "Electro"])]
    page = ('<div id="diceeventcalendar"><script> window.__shotgun = { "events-listing": { organizerId: 235887, '
            'layout: "shotgun", showEventTags: true } }; </script></div>')
    feed = "https://shotgun.live/api/data/organizers/235887/events-listing-widget"
    net = FakeNet({"https://club.example/calendar/": page, feed: SHOTGUN_JSON})
    got = sd.read_calendar(net, "https://club.example/calendar/", *WINDOW)
    assert got["reader"] == "shotgun" and got["feed"] == feed and len(got["entries"]) == 2 and got["notes"] == []
    bad = sd.read_shotgun({"events": [{"name": "No time", "startTime": "soon"}, "not an event"]}, "America/Chicago")
    assert bad == []


# -- Grass's directory of bluegrass jams --------------------------------------------------------------------

GRASS_NEAR = "https://www.startjamming.com/api/jams/near?for=agent&lat=36.1718&lng=-86.785002&within=30&limit=50"


def a_jam(name, where, dates, **more):
    return dict({"name": name, "where": where, "private_home": False, "url": "https://www.startjamming.com/jams/" + sd.fold(name).replace(" ", "-"),
                 "schedule": {"has_time": True, "week_uncertain": False, "dates": dates, "zone": "America/Chicago"}}, **more)


GRASS = {"within_miles": 30, "farther": [], "jams": [
    a_jam("Legion Jam", "American Legion Post 82, 3204 Gallatin Pike, Nashville, TN 37216", ["2026-12-23T19:00-06:00"]),
    a_jam("Inn", "301 12th Ave S, Nashville, TN", ["2026-12-20T20:00-06:00"]),
    a_jam("Coffee Jam", "Authentic Coffee Co, 1650 US-31W, Goodlettsville, TN 37072", ["2026-12-25T17:00-06:00"]),
    a_jam("coffee jam again", "Authentic, 1650 US-31W, Goodlettsville, TN 37072", ["2026-12-25T17:00-06:00"]),
    a_jam("Dave's house jam", "Lawrenceville area", ["2026-12-22T19:00-06:00"], private_home=True),
    a_jam("Every other week", "Hall, 1 Main St, Nashville, TN", ["2026-12-22T19:00-06:00"],
          schedule={"has_time": True, "week_uncertain": True, "dates": ["2026-12-22T19:00-06:00"]}),
    a_jam("No hour", "Hall, 1 Main St, Nashville, TN", [], schedule={"has_time": False, "dates": ["2026-12-22"]}),
    None]}


def test_a_street_address_is_one_however_it_is_written():
    assert sd.street_of("829 Riverside Dr #100") == sd.street_of("829 Riverside Drive, Suite 100") == "829 riverside"
    assert sd.street_of("304B E Davis Blvd Suite 4") == "304b davis"
    assert sd.street_of("The Ale and the Witch") == sd.street_of("") == ""


def test_grass_jams_are_read_at_their_hours_and_homes_and_unsure_weeks_are_left_out():
    found = sd.read_grass(GRASS, "America/Chicago")
    assert [(e["title"], e["start"], e["venue"], e["town"], e["kind"]) for e in found] == [
        ("Legion Jam", T(2026, 12, 23, 19, 0), "American Legion Post 82", "Nashville", "jam"),
        ("Inn", T(2026, 12, 20, 20, 0), "301 12th Ave S", "Nashville", "jam"),
        ("Coffee Jam", T(2026, 12, 25, 17, 0), "Authentic Coffee Co", "Goodlettsville", "jam")]
    assert sd.read_grass({"jams": [a_jam("Nowhere said", None, ["2026-12-20T19:00-06:00"])]}, "America/Chicago")[0]["venue"] \
        == "Nowhere said"


def test_a_grass_jam_goes_to_the_room_at_its_address_and_is_its_standing_nights_own():
    wiki = a_wiki()
    wiki["scenes"]["Nashville"]["sources"] = [GRASS_NEAR]
    wiki["venues"]["The Station Inn"]["params"].update(address="301 12th Avenue South", city="Nashville")
    wiki["venues"]["Legion Hall"] = {"params": {"scene": "Nashville", "address": "3204 Gallatin Pike", "city": "Nashville"},
                                     "rules": [], "strange_rules": []}
    net = a_net()
    net.pages[GRASS_NEAR] = (GRASS, "application/json")
    data, log = sd.build_scene("Nashville", wiki, net, D(2026, 12, 18), 14)
    source = next(s for s in data["sources"] if s["reader"] == "grass")
    assert (source["found"], source["kept"]) == (3, 3)
    by_title = {row["title"]: row for row in rows(data) if row["venue_page"] or row["venue"]}
    assert by_title["Legion Jam"]["venue_page"] == "Legion Hall"                       # by its address, not its name
    assert by_title["Coffee Jam"]["venue"] == "Authentic Coffee Co, Goodlettsville"    # no page: the town is said
    assert "Inn" not in by_title                                                       # the standing jam's page has it
    sunday = [row for row in rows(data) if row["date"] == "2026-12-20" and row["page"] == "Sunday jam at The Station Inn"]
    assert [row["url"] for row in sunday] == ["https://www.startjamming.com/jams/inn"]


def test_a_rooms_own_page_says_which_week_its_jam_is_over_the_directory():
    wiki = a_wiki()
    wiki["scenes"]["Nashville"]["sources"] = [GRASS_NEAR]
    wiki["venues"]["Coffee"] = {"params": {"scene": "Nashville", "address": "1650 US-31W", "city": "Goodlettsville"},
                                "rules": [], "strange_rules": []}
    wiki["recurring"]["Friday jam at Coffee"] = {"params": {
        "type": "Jam", "venue": "Coffee", "scene": "Nashville", "weekday": "Friday", "start": "17:00",
        "recurrence": "Third Friday of the month", "name": "Third Friday jam"}}
    net = a_net()
    net.pages[GRASS_NEAR] = (GRASS, "application/json")
    data, log = sd.build_scene("Nashville", wiki, net, D(2026, 12, 18), 14)
    assert [row["title"] for row in rows(data) if row["venue_page"] == "Coffee"] == ["Third Friday jam"]
    assert "Coffee Jam is left off 2026-12-25: Friday jam at Coffee says Third Friday of the month" in log

