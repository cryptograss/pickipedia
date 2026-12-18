#!/usr/bin/env python3
"""
Tests for scene_dumb.py. No network: calendars are strings here, and the wiki is a dict.

    python3 -m pytest -q test_scene_dumb.py
"""

import datetime as dt
import json
import os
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
    def __init__(self, pages):
        self.pages, self.asked, self.problems, self.untried = pages, [], [], []

    def get(self, url):
        self.asked.append(url)
        if url not in self.pages:
            return None
        body, ctype = self.pages[url] if isinstance(self.pages[url], tuple) else (self.pages[url], "text/html")
        if not isinstance(body, str):
            body = json.dumps(body)
        return sd.Fetched(url, url, 200, ctype, body.encode(), "2026-12-18T20:00:00Z")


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


def test_the_same_pages_and_calendars_give_the_same_bytes():
    one = sd.dump(sd.build_scene("Nashville", a_wiki(), a_net(), D(2026, 12, 18), 14)[0])
    two = sd.dump(sd.build_scene("Nashville", a_wiki(), a_net(), D(2026, 12, 18), 14)[0])
    assert one == two
    assert json.loads(one)["scene"] == "Nashville"
    assert all(line.startswith("[") for line in one.split('"events":[\n')[1].split("\n],")[0].split("\n"))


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


def test_a_crawl_delay_written_for_everyone_is_read_where_the_parser_drops_it():
    """Seven of the 59 hosts read on 18 Dec 2026 begin their robots.txt as the first of these does."""
    assert sd.delay_for_all("Crawl-delay: 10\nUser-agent: *\nDisallow:\nSitemap: https://a.example/sitemap.xml\n") == 10
    # a later group for everyone: the parser keeps only the file's first
    assert sd.delay_for_all("User-agent: *\nDisallow:\n\nUser-agent: *\nCrawl-delay: 10\n") == 10
    assert sd.delay_for_all("User-agent: *\nCrawl-delay: 2.5   # be gentle\n") == 2.5
    assert sd.delay_for_all("User-agent: slowbot\nUser-agent: *\nCrawl-delay: 4\n") == 4
    # written for somebody else by name: not ours (Wix writes these for dotbot and AhrefsBot)
    assert sd.delay_for_all("User-agent: *\nAllow: /\n\nUser-agent: dotbot\nCrawl-delay: 10\n\n"
                            "User-agent: AhrefsBot\nCrawl-delay: 10\n") == 0
    # the longest, where it says more than one; and nonsense is no delay at all
    assert sd.delay_for_all("Crawl-delay: 5\nUser-agent: *\nCrawl-delay: 20\n") == 20
    for nonsense in ("Crawl-delay: soon\n", "Crawl-delay: -3\n", "Crawl-delay: inf\n", "Crawl-delay: nan\n", ""):
        assert sd.delay_for_all(nonsense) == 0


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
    assert [(source["page"], source["notes"]) for source in data["sources"] if not source["reader"]] == [
        ("The Station Inn", "not fetched")]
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
