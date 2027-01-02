#!/usr/bin/env python3
"""
Scene Dumb: what's on in a scene, read from the calendars its rooms already keep.

Artificial Dumb for scenes, venues, shows and jams (Justin, VersionControl:Contemplations/Scene metadata
ingestion, 18 Dec 2026). It reads; it decides nothing. The same pages and the same fetched calendars in give
the same files out, byte for byte: there is no inference anywhere in it.

What it reads, all of it on the wiki, so adding a room needs no pull request (as with the podcast firehose):

  Category:Scenes            {{Scene|timezone=...}} says a scene is one and what its clock is. A
                             <pre class="scene-sources"> block on the page lists the scene's own listing
                             pages (an association's calendar), one address a line. "rooms with pages
                             only" after an address is for a listing of a wider country than the scene:
                             only its nights at rooms the scene has pages for are kept.
                             An address at Grass's public directory of bluegrass jams (read_grass) is one too.
  Category:Venues            {{Venue|scene=...|calendar=...}}: calendar= is "the link an import bot
                             re-reads". That is the only place a room's schedule is looked for.
                             A <pre class="calendar-rules"> block on the page narrows what is kept.
                             A <pre class="calendar-pattern"> block is the room's own parser: one regular
                             expression, written when the room was learned, that finds a night in the
                             words of its calendar page, or a day's line and the nights under it
                             (read_pattern). A <pre class="calendar-feed"> block beside it is the address
                             the page's own script gets its nights from, where the page's words hold none:
                             the pattern is laid over what that address gives (read_fed).
  Category:Recurring events  {{Jam}} and {{Recurring event}}: a weekday and a time, laid on the days ahead.
  Category:Calendar pictures {{Calendar picture}}: a schedule a room posts as a picture, with the picture on
                             the page and a {{Calendar night}} for each act it names, written by an emergent
                             or a person who read it (Calendar:Ruby's Elixir/2026-12). This tool reads the
                             page, never the picture.
  Category:Festival editions and Category:Shows: what people wrote down themselves.

What it does with a calendar address, in this order and no other (read_calendar):

  0. the room's own pattern, where its page carries one and the pattern meets something
  1. a DoStuff partner feed named by a <dostuff-calendar endpoint=...> element on the page
  2. The Events Calendar's own REST feed, where the page is drawn by that plugin
  3. an iCalendar file: the address itself, a <link rel="alternate" type="text/calendar">, the public
     file of a Google Calendar the page embeds, or the Events Manager plugin's own /events.ics where
     that plugin draws the page
  4. the Rockhouse Partners show list (the plugin behind many Etix rooms), read from the page's own
     blocks: day, name, doors and show, price
  5. a Squarespace events collection (the page's own ?format=json)
  6. schema.org Event markup in the page
  7. nothing: the room is listed as one whose calendar no machine can read

It says who it is (USER_AGENT names PickiPedia and the page that explains it) and never another name: a
site that serves a browser and refuses this is a site that said no. It asks robots.txt first and takes no
for an answer; a robots.txt that is itself refused (401, 403) is a no, and one that is not there is a yes.
After a 401, a 403, a 408 or a 429 for that file it is stricter than RFC 9309, which lets a reader take
everything after any answer in the 400s (Net.robots says whose rules it keeps there).
It reads that file as RFC 9309 says to, not as Python's own parser does (class Robots): every group
written for one name is one group, a "*" in a rule is any run of characters and a "$" its end, the longest
rule that meets an address decides, and Allow wins a tie. A redirect is a new address, and is asked of
its own host's robots.txt before it is followed.
It keeps a site's own Crawl-delay between requests,
from one run to the next: a wait of more than a few seconds is left for a later run, not slept through.
A Crawl-delay written above every User-agent line is taken as written for everyone.
It never follows an address into our own network (podcast_net.assert_safe_url, at every hop). It keeps
what it fetched (so a build with no network gives the same answer). It remembers an address that failed
and leaves it alone: half an hour, then an hour, and so on up to six. And it stops fetching when its
seconds are spent. No ticketing API, no social site.

A scene's file is written only when it is whole: when every address its calendars lead to has a kept copy,
or was refused by its site, or has failed three times running (Net.settled). Until then the last whole
file stands, so a cache that starts empty, a room just given a calendar or a feed grown by a page never
puts a page short of nights on the wiki.

A venue's name is copied as its source writes it. It becomes a link only when a page or a redirect has
exactly that title, or the same letters (fold): which room a name means is never guessed. One spelling
per page, and every other spelling a redirect, as for scenes. A page may also say its other names
itself, one a line in a <pre class="also-called"> block: what a listing calls the room ("The Mil at
Cannery Hall"), or how other pages spell the scene ("Nashville, TN").

    scene_dumb.py survey  --cache DIR                 the wiki's pages, kept as wiki.json
    scene_dumb.py fetch   --cache DIR --budget 20     calendars older than --max-age hours, the longest unasked first
    scene_dumb.py build   --cache DIR --out DIR       <scene>.json, where it is whole, and log.json; no network
    scene_dumb.py publish --out DIR                   Module:Scene/<Scene>.json, with the bot's login
    scene_dumb.py check   --cache DIR                 does each room's own site still say its address?
    scene_dumb.py learn   URL                         what a site says of itself, for a person to read

Standard library only, like the rest of this directory.
"""

import argparse
import datetime as dt
import hashlib
import html
import json
import os
import re
import sys
import time
import unicodedata
import zlib
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import connectome_store  # noqa: E402  (verified_text: a band's page with its proposals taken out)
import podcast_budget  # noqa: E402  (a wall-clock budget: a pattern anybody may type must not stall the build)
import podcast_net  # noqa: E402  (assert_safe_url, MAX_FEED_BYTES)

try:
    import zoneinfo
except ImportError:  # pragma: no cover
    zoneinfo = None

WIKI_API = "https://pickipedia.xyz/api.php"
# A polite reader says who it is and where to complain. This is the only name the tool has: nothing in its
# environment or on its command line gives it another, so a run on a workbench is told what the build is
# told. (Until 18 Dec 2026 a SCENE_DUMB_UA variable replaced it. A workbench set that to a browser's name,
# read a feed that refuses this one, and the refusal went unseen until the build's own name was tried.)
USER_AGENT = "PickiPedia Scene Dumb/1.0 (+https://pickipedia.xyz/wiki/PickiPedia:Scene_Dumb)"
ETH_RPC = os.environ.get("SCENE_DUMB_RPC") or "https://ethereum-rpc.publicnode.com"
TIMEOUT = 15          # seconds one request may take
MIN_REQUEST = 5       # ...and the least a request begun inside the budget is given
PACE = 1.0            # seconds between two requests to one host
SHORT_WAIT = 3.0      # a wait this short for a host is slept through; a longer one is left for a later run
RETRY = 1800          # seconds an address that failed is left alone; doubled each time it fails again
SETTLED_AFTER = 3     # failures running after which an address that never answered is done with, for now
KEEP_DAYS = 30        # a kept copy, or the note of a failure, older than this is thrown out
NIGHT_ENDS = 3        # the hour of the morning a scene's day turns, here as on its page (scene.lua: now.night)
# What is kept as a host's robots.txt when it would not show us the file at all (401, 403): a no to everything.
SHUT = "# refused: this host answered %d when asked for its robots.txt, by our own name. That is taken as a no.\n" \
       "User-agent: *\nDisallow: /\n"
FEED_PAGES = 24       # pages of one feed, at most, in a run
# The weather, as the National Weather Service's own forecast page gives it for a point: its seven days in
# its own words, as JSON (the page's FcstType=json). The NWS's data are the public's; its forecast is
# issued again every few hours, so a kept copy is asked again after an hour. Its API host
# (api.weather.gov) is not used: its robots.txt says "Disallow: /" to everyone (read 20 Dec 2026), and
# this tool takes no for an answer. forecast.weather.gov has no robots.txt (404): a yes, by RFC 9309.
WEATHER_URL = "https://forecast.weather.gov/MapClick.php?lat=%s&lon=%s&FcstType=json"
WEATHER_PAGE = "https://forecast.weather.gov/MapClick.php?lat=%s&lon=%s"   # the same, for a person
WEATHER_FRESH = 1     # hours a kept forecast stays fresh
WEATHER_KEPT = 12     # hours after which a kept forecast is too old to put on a page at all
DATA_PREFIX = "Module:Scene/"
BOT_USER, BOT_PASSWORD = "SCENE_DUMB_BOT_USER", "SCENE_DUMB_BOT_PASSWORD"

# A night's line in a scene's file. To keep the file small: venue_page is "=" where the page's title is the
# venue's name as written, kind is "" for a plain show, and url is cut against its source's base.
EVENT_COLS = ["date", "start", "end", "title", "venue", "venue_page", "url", "price", "kind", "status",
              "src", "known", "page"]
WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
ICAL_DAYS = {"MO": 0, "TU": 1, "WE": 2, "TH": 3, "FR": 4, "SA": 5, "SU": 6}


# ---------------------------------------------------------------------------------------------------------
# Clocks. A scene has one, named on its page. zoneinfo where the box has it; the United States' own rule
# where it has not (Jenkins' image is barer than a workbench), so the answer is the same on both.
# ---------------------------------------------------------------------------------------------------------

class UnknownZone(ValueError):
    pass


US_ZONES = {  # minutes east of UTC in winter, and whether the clocks change
    "America/New_York": (-300, True), "America/Detroit": (-300, True),
    "America/Kentucky/Louisville": (-300, True), "America/Indiana/Indianapolis": (-300, True),
    "America/Chicago": (-360, True), "America/Denver": (-420, True), "America/Boise": (-420, True),
    "America/Phoenix": (-420, False), "America/Los_Angeles": (-480, True),
    "America/Anchorage": (-540, True), "Pacific/Honolulu": (-600, False),
    "UTC": (0, False), "Etc/UTC": (0, False),
}


def nth_weekday(year, month, weekday, n):
    """The n-th `weekday` (Monday is 0) of a month, or the last for n = -1; None if the month has none."""
    if n > 0:
        day = dt.date(year, month, 1)
        day += dt.timedelta(days=(weekday - day.weekday()) % 7 + 7 * (n - 1))
    else:
        day = dt.date(year + (month == 12), month % 12 + 1, 1) - dt.timedelta(days=1)
        day -= dt.timedelta(days=(day.weekday() - weekday) % 7 + 7 * (-n - 1))
    return day if day.month == month else None


def _table_offset(zone, utc):
    if zone not in US_ZONES:
        raise UnknownZone(zone)
    std, changes = US_ZONES[zone]
    if not changes:
        return std
    start = dt.datetime.combine(nth_weekday(utc.year, 3, 6, 2), dt.time(2)) - dt.timedelta(minutes=std)
    end = dt.datetime.combine(nth_weekday(utc.year, 11, 6, 1), dt.time(1)) - dt.timedelta(minutes=std)
    return std + 60 if start <= utc < end else std


def utc_offset(zone, utc, table_only=False):
    """Minutes east of UTC in `zone` at the naive UTC time `utc`."""
    if zoneinfo is not None and not table_only:
        try:
            there = utc.replace(tzinfo=dt.timezone.utc).astimezone(zoneinfo.ZoneInfo(zone))
            return int(there.utcoffset().total_seconds() // 60)
        except Exception:
            pass
    return _table_offset(zone, utc)


def to_local(utc, zone):
    return utc + dt.timedelta(minutes=utc_offset(zone, utc))


def to_utc(local, zone):
    guess = local - dt.timedelta(minutes=utc_offset(zone, local))
    return local - dt.timedelta(minutes=utc_offset(zone, guess))


ISO = re.compile(r"^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?)?\s*(Z|[+-]\d\d:?\d\d)?$")


def parse_iso(text, zone):
    """
    An ISO date or date-time, as the naive local time of `zone`.

    A time that carries no offset is the room's own clock, which is the scene's. One that carries an offset
    is turned to the scene's clock. @return: (datetime or None, whether it had a time of day)
    """
    match = ISO.match((text or "").strip())
    if not match:
        return None, False
    year, month, day, hour, minute, second, offset = match.groups()
    try:
        if hour is None:
            return dt.datetime(int(year), int(month), int(day)), False
        stamp = dt.datetime(int(year), int(month), int(day), int(hour), int(minute), int(second or 0))
    except ValueError:
        return None, False
    if offset is None:
        return stamp, True
    if offset != "Z":
        sign = 1 if offset[0] == "+" else -1
        stamp -= dt.timedelta(minutes=sign * (int(offset[1:3]) * 60 + int(offset[-2:])))
    return to_local(stamp, zone), True


CLOCK = re.compile(r"^\s*(\d{1,2})(?:[:.](\d\d))?\s*([ap])?\.?m?\.?\s*$", re.I)


def parse_clock(text):
    """'18:30', '6:30 pm', '7pm' as 'HH:MM'; '' for anything else."""
    match = CLOCK.match(text or "")
    if not match:
        return ""
    hour, minute, half = int(match.group(1)), int(match.group(2) or 0), (match.group(3) or "").lower()
    if half:
        if not 1 <= hour <= 12:
            return ""
        hour = hour % 12 + (12 if half == "p" else 0)
    if hour > 23 or minute > 59:
        return ""
    return "%02d:%02d" % (hour, minute)


# ---------------------------------------------------------------------------------------------------------
# Names. Copied as written; compared by their letters.
# ---------------------------------------------------------------------------------------------------------

def fold(text):
    """A name's plain letters: no accents, no case, no punctuation, '&' as 'and'."""
    text = unicodedata.normalize("NFKD", text or "")
    text = "".join(ch for ch in text if not unicodedata.combining(ch)).lower().replace("&", " and ")
    return " ".join(re.findall(r"[a-z0-9]+", text))


# Words that say nothing of which night a night is. A room's calendar and a standing night's page may differ
# in them and still mean the same night.
SMALL_WORDS = frozenset("the and with for from live music night nite show feat featuring presents hosted host "
                        "weekly every monday tuesday wednesday thursday friday saturday sunday "
                        "mondays tuesdays wednesdays thursdays fridays saturdays sundays".split())


def telling(name, room=""):
    """The words of a night's name that tell which night it is: not its room's name, a weekday or a small word."""
    skip = SMALL_WORDS | set(fold(room).split())
    return {word for word in fold(name).split() if len(word) > 2 and word not in skip}


def alike(one, other, room=""):
    """
    Whether two names are names for one night at one room. A standing night's page and the room's own
    calendar seldom write it the same way ("Sunday jam at The Station Inn", "Sunday Bluegrass Jam"). They
    are one night's names when every telling word of one is in the other, or when they share two. "Val
    Storey, Larry Cordle, Carl Jackson & New Monday" and "Songteller Sessions with Dani Flowers & Friends"
    share none: the room has something else on that night.
    """
    a, b = telling(one, room), telling(other, room)
    if not a or not b:
        return fold(one) == fold(other)
    return a <= b or b <= a or len(a & b) >= 2


def clean(text, limit=0):
    """Text as its source wrote it, with entities read and white space closed up; cut at `limit`."""
    text = " ".join(html.unescape(str(text or "")).split())
    if limit and len(text) > limit:
        text = text[:limit - 1].rstrip() + "…"
    return text


# What a calendar's own words call a night: an open mic, or a jam. The words must say it whole. "Jam" alone does not:
# "Super Jam", "Pearl Jam" and "Easy Green Jams" are bands and shows.
OPEN_MIC = re.compile(r"\b(open mic|mic night)\b")
JAM = re.compile(r"\b(open|weekly|community|bluegrass|old time|irish|celtic|cajun|blues|jazz|folk|acoustic|electric|"
                 r"gypsy|swing|country|funk) jams?\b|\bjam (session|night)s?\b")


def kind_of(title):
    """
    The kind of night a calendar's line says it is, from its title: "open mic", "jam", or "show" where it says
    neither. Until 24 Dec 2026 only a night with a page of its own had a kind, so the North End Taphouse's "Open mic
    with Delaran" wore no badge (Justin, #jams-and-events: "why doesn't the taphouse mic on Tuesdays have an open
    mic badge?").
    """
    words = fold(title)
    if OPEN_MIC.search(words):
        return "open mic"
    return "jam" if JAM.search(words) else "show"


def known_in(title, artists, names):
    """
    The pages whose names an event carries. `names` is {folded name: page title}.

    An artist the source lists by name matches a page of the same letters. A title matches a name it
    contains whole, between word breaks, when the name is two words or eight letters; a shorter one-word
    name must be the whole title. It makes a link; it says nothing of who was on the stage.
    """
    found = set()
    for artist in artists or []:
        page = names.get(fold(artist))
        if page:
            found.add(page)
    folded = fold(title)
    padded = " " + folded + " "
    for key, page in names.items():
        if not key:
            continue
        if " " in key or len(key) >= 8:
            if " " + key + " " in padded:
                found.add(page)
        elif folded == key:
            found.add(page)
    return sorted(found)


# ---------------------------------------------------------------------------------------------------------
# Wikitext, read as text. A template's parameters are taken from the page's source, as podcast_config
# does: a value is what an editor typed.
# ---------------------------------------------------------------------------------------------------------

COMMENT = re.compile(r"<!--.*?-->", re.S)
WRAPPED = re.compile(r"^\{\{\s*Bot[ _]proposes\s*\|(.*?)(?:\|\s*(?:by|source)\s*=[^|]*)*\}\}$", re.S | re.I)
LINKED = re.compile(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]")


def _split_call(source, start):
    """From the '{{' at `start`: (the call's pieces between top-level pipes, the index after it)."""
    curly = square = 0
    parts, piece = [], []
    i, n = start, len(source)
    while i < n:
        two = source[i:i + 2]
        if two == "{{":
            curly += 1
            if curly > 1:
                piece.append(two)
            i += 2
        elif two == "}}":
            curly -= 1
            if curly == 0:
                parts.append("".join(piece))
                return parts, i + 2
            piece.append(two)
            i += 2
        elif two == "[[":
            square += 1
            piece.append(two)
            i += 2
        elif two == "]]" and square:
            square -= 1
            piece.append(two)
            i += 2
        else:
            if source[i] == "|" and curly == 1 and square == 0:
                parts.append("".join(piece))
                piece = []
            else:
                piece.append(source[i])
            i += 1
    return None, start + 2


def template_calls(source, names):
    """Every call on a page of a template named in `names`: [(name, {parameter: value})]."""
    wanted = {fold(name): name for name in names}
    source = COMMENT.sub("", source or "")
    calls, i = [], 0
    while True:
        i = source.find("{{", i)
        if i < 0:
            return calls
        parts, after = _split_call(source, i)
        if parts is None:
            i = after
            continue
        name = wanted.get(fold(parts[0].replace("_", " ")))
        if name is None or parts[0].strip().startswith("#"):
            i += 2  # a call inside this one may still be wanted
            continue
        params, positional = {}, 0
        for part in parts[1:]:
            if "=" in part and not part.lstrip().startswith(("[[", "{{")):
                key, value = part.split("=", 1)
                params[key.strip()] = unwrap(value)
            else:
                positional += 1
                params[str(positional)] = unwrap(part)
        calls.append((name, params))
        i = after


def unwrap(value):
    """A parameter's value, out of a proposal's wrapper if it has one."""
    value = value.strip()
    match = WRAPPED.match(value)
    return match.group(1).strip() if match else value


def unlink(value):
    """'[[Page|words]]' as 'words', '[[Page]]' as 'Page'."""
    return LINKED.sub(lambda m: m.group(1) or "", value or "").strip()


def pre_block(source, cls):
    """The lines of a page's <pre class="cls"> block, blank ones and # comments left out."""
    match = re.search(r'<pre[^>]*\bclass\s*=\s*"[^"]*\b%s\b[^"]*"[^>]*>\n?(.*?)</pre>' % re.escape(cls),
                      source or "", re.S | re.I)
    if not match:
        return []
    lines = [html.unescape(line).strip() for line in match.group(1).splitlines()]
    return [line for line in lines if line and not line.startswith("#")]


def parse_rules(lines):
    """
    A room's calendar rules: which of its calendar's entries are kept.

        only category: Live Music      skip category: Trivia
        only title: bluegrass          skip title: karaoke

    An entry that meets a 'skip' is dropped. Where there are 'only' lines, an entry is kept if it meets
    any one of them. A room's rules go with its nights wherever they are read, its own calendar or a
    listing's; a scene's page may carry rules for its listings.

    Plain words, matched without regard to case; a title rule matches whole words anywhere in the title. No patterns:
    a rule anyone may type must not be able to stall the build. Lines that are none of these are returned
    apart, to be said in the log.
    """
    rules, strange = [], []
    for line in lines:
        match = re.match(r"^(only|skip)\s+(category|title)\s*:\s*(.+)$", line, re.I)
        if match:
            rules.append((match.group(1).lower(), match.group(2).lower(), fold(match.group(3))))
        else:
            strange.append(line)
    return rules, strange


def keeps(rules, title, categories):
    """Whether a room's rules keep an entry: no 'skip' meets it, and one 'only' does if there are any."""
    folded_title = " " + fold(title) + " "
    folded_cats = {fold(c) for c in categories or []}

    def meets(field, words):
        if field == "category":
            return words in folded_cats
        return " " + words + " " in folded_title

    if any(meets(field, words) for verb, field, words in rules if verb == "skip"):
        return False
    only = [(field, words) for verb, field, words in rules if verb == "only"]
    return not only or any(meets(field, words) for field, words in only)


# ---------------------------------------------------------------------------------------------------------
# The wiki, read without a login.
# ---------------------------------------------------------------------------------------------------------

def api(params, api_url=WIKI_API):
    query = urllib.parse.urlencode({**params, "format": "json", "formatversion": "2"})
    request = urllib.request.Request(api_url + "?" + query, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
        return json.load(response)


def category_pages(category, api_url=WIKI_API):
    """Titles of the pages (not subcategories or files) in a category."""
    titles, more = [], {}
    while True:
        data = api({"action": "query", "list": "categorymembers", "cmtitle": "Category:" + category,
                    "cmlimit": "500", "cmtype": "page", **more}, api_url)
        titles += [member["title"] for member in data.get("query", {}).get("categorymembers", [])]
        if "continue" not in data:
            return sorted(titles)
        more = {"cmcontinue": data["continue"]["cmcontinue"]}


def page_sources(titles, api_url=WIKI_API):
    """{title asked for: (the page's own title once redirects are followed, its source or None)}."""
    out = {}
    titles = sorted(set(titles))
    for at in range(0, len(titles), 40):
        batch = titles[at:at + 40]
        data = api({"action": "query", "prop": "revisions", "rvprop": "content", "rvslots": "main",
                    "redirects": "1", "titles": "|".join(batch)}, api_url)
        query = data.get("query", {})
        hops = {}
        for step in query.get("normalized", []) + query.get("redirects", []):
            hops[step["from"]] = step["to"]
        pages = {}
        for page in query.get("pages", []):
            text = None
            if not page.get("missing") and not page.get("invalid") and page.get("revisions"):
                text = page["revisions"][0]["slots"]["main"]["content"]
            pages[page.get("title", "")] = text
        for title in batch:
            final, seen = title, set()
            while final in hops and final not in seen:
                seen.add(final)
                final = hops[final]
            out[title] = (final, pages.get(final))
    return out


def redirects_to(titles, api_url=WIKI_API):
    """{a redirect's title: the page it leads to}, for the pages named."""
    out = {}
    titles = sorted(set(titles))
    for at in range(0, len(titles), 40):
        more = {}
        while True:
            data = api({"action": "query", "prop": "redirects", "rdlimit": "500",
                        "titles": "|".join(titles[at:at + 40]), **more}, api_url)
            for page in data.get("query", {}).get("pages", []):
                for redirect in page.get("redirects", []):
                    out[redirect["title"]] = page["title"]
            if "continue" not in data:
                break
            more = {key: value for key, value in data["continue"].items() if key != "continue"}
    return out


def head_block(rpc=ETH_RPC):
    """The newest Ethereum block: {'number': n, 'timestamp': seconds}. Fetched, never guessed."""
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "eth_getBlockByNumber",
                       "params": ["latest", False]}).encode()
    request = urllib.request.Request(rpc, data=body, headers={"Content-Type": "application/json",
                                                             "User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
        block = json.load(response)["result"]
    return {"number": int(block["number"], 16), "timestamp": int(block["timestamp"], 16)}


def picture(value):
    """A page's image= as a file's name, without File:, or '' where it is not one a page can draw."""
    name = re.sub(r"^\s*(?:file|image)\s*:", "", unwrap(value or ""), flags=re.I).strip()
    if not name or re.search(r"[\[\]{}|<>#\n]", name):
        return ""
    return name


def band_of(source):
    """
    What a band's page says of who it is: its picture, and who is in it now. A member is a {{Band member}}
    line a person has verified (connectome_store.verified_text takes out every proposal, as the store does),
    not marked proposed, and with no until= (one who has left). In the page's order, each once.
    """
    text = connectome_store.verified_text(source)
    info = template_calls(text, ["BandInfo"])
    members = []
    for _, params in template_calls(text, ["Band member"]):
        name = unlink(params.get("1", ""))
        if not name or re.search(r"[\[\]{}|<>#\n]", name) or name in members:
            continue
        if fold(params.get("status", "")) in ("proposed", "unverified") or params.get("until", "").strip():
            continue
        members.append(name)
    return {"image": picture(info[0][1].get("image", "")) if info else "", "members": members}


def survey(api_url=WIKI_API, rpc=ETH_RPC, now=None):
    """Everything the build needs from the wiki, as one plain dict (kept as wiki.json)."""
    def calls_of(category, names):
        pages = {}
        titles = category_pages(category, api_url)
        for title, (final, source) in page_sources(titles, api_url).items():
            if source is None:
                continue
            found = template_calls(source, names)
            params = found[0][1] if found else {}
            # The wiki marks an emergent's box as proposed in one of two ways: a status line in the call,
            # or a <proposed> block round it. Either way a person has not verified it yet.
            waiting = params.get("status") == "proposed" or bool(found and re.search(
                r"<proposed\b[^>]*>\s*\{\{\s*%s\b" % re.escape(found[0][0]).replace("\\ ", "[ _]"), source, re.I))
            pages[final] = {"params": params, "template": found[0][0] if found else "", "source": source,
                            "proposed": waiting}
        return pages

    now = now or dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)
    wiki = {"read": now.strftime("%Y-%m-%dT%H:%M:%SZ")}

    wiki["scenes"] = {}
    for title, page in calls_of("Scenes", ["Scene"]).items():
        if not page["template"]:
            continue
        rules, strange = parse_rules(pre_block(page["source"], "calendar-rules"))
        wiki["scenes"][title] = {"params": page["params"], "sources": pre_block(page["source"], "scene-sources"),
                                 "rules": rules, "strange_rules": strange,
                                 "also": pre_block(page["source"], "also-called")}

    wiki["venues"] = {}
    for title, page in calls_of("Venues", ["Venue"]).items():
        if not page["template"]:
            continue
        rules, strange = parse_rules(pre_block(page["source"], "calendar-rules"))
        wiki["venues"][title] = {"params": page["params"], "rules": rules, "strange_rules": strange,
                                 "pattern": (pre_block(page["source"], "calendar-pattern") or [""])[0],
                                 "feed": (pre_block(page["source"], "calendar-feed") or [""])[0],
                                 "also": pre_block(page["source"], "also-called"), "proposed": page["proposed"]}

    wiki["recurring"] = {}
    for title, page in calls_of("Recurring events", ["Recurring event", "Jam"]).items():
        if page["template"]:
            params = dict(page["params"])
            if page["template"] == "Jam":
                params.setdefault("type", "Jam")
            wiki["recurring"][title] = {"params": params, "proposed": page["proposed"]}

    wiki["pictures"] = {title: {"params": page["params"], "proposed": page["proposed"],
                                "nights": [call[1] for call in template_calls(page["source"], ["Calendar night"])]}
                        for title, page in calls_of("Calendar pictures", ["Calendar picture"]).items()
                        if page["template"]}

    wiki["festivals"] = {title: {"params": page["params"], "proposed": page["proposed"]}
                         for title, page in calls_of("Festivals", ["Festival"]).items() if page["template"]}
    wiki["editions"] = {title: {"params": page["params"]}
                        for title, page in calls_of("Festival editions", ["Festival edition"]).items()
                        if page["template"]}
    wiki["shows"] = {title: {"params": page["params"]}
                     for title, page in calls_of("Shows", ["Show"]).items() if page["template"]}
    wiki["leads"] = {title: {"params": page["params"]}
                     for title, page in calls_of("Scene tips", ["Scene tip"]).items() if page["template"]}

    wiki["pickers"], names = {}, {}
    for title, page in calls_of("Musicians", ["MusicianInfo"]).items():
        params = page["params"]
        wiki["pickers"][title] = {"scene": params.get("scene", ""), "proposed": page["proposed"],
                                  "image": picture(params.get("image", ""))}
        names[fold(title)] = title
        for spelling in re.split(r"[;\n]", params.get("also_spelled", "")):
            if fold(spelling):
                names.setdefault(fold(spelling), title)
    bands = category_pages("Bands", api_url)
    wiki["bands"] = {}
    for title, (final, source) in page_sources(bands, api_url).items():
        if source is not None:
            wiki["bands"][final] = band_of(source)
    for title in bands:
        names[fold(title)] = title
    for source, target in sorted(redirects_to(sorted(wiki["pickers"]) + bands, api_url).items()):
        names.setdefault(fold(source), target)
    wiki["names"] = names

    # Which page a written name leads to: scenes as they are spelled on other pages, and rooms by name.
    spellings = set(wiki["scenes"]) | set(wiki["venues"])
    for group in ("venues", "recurring", "festivals", "leads", "pictures"):
        for page in wiki[group].values():
            for key in ("scene", "venue"):
                if page["params"].get(key):
                    spellings.add(unlink(page["params"][key]))
    for page in wiki["shows"].values():
        if page["params"].get("venue"):
            spellings.add(unlink(page["params"]["venue"]))
    for picker in wiki["pickers"].values():
        if picker["scene"]:
            spellings.add(unlink(picker["scene"]))
    wiki["leads_to"] = {asked: final for asked, (final, source) in page_sources(sorted(spellings), api_url).items()
                        if source is not None}
    wiki["venue_redirects"] = redirects_to(sorted(wiki["venues"]), api_url)

    try:
        wiki["head"] = head_block(rpc)
    except Exception as error:  # the build says so, and places no show by its block
        wiki["head"] = None
        wiki["head_error"] = type(error).__name__
    return wiki


# ---------------------------------------------------------------------------------------------------------
# The network: asked politely, kept, and never trusted with our own addresses.
# ---------------------------------------------------------------------------------------------------------

# robots.txt, read as RFC 9309 (the Robots Exclusion Protocol) says to read one. Not urllib.robotparser:
# that reads "*" and "$" in a rule as plain characters, keeps only a file's first group for "*", ends a
# group at a blank line, and loses the first group of a file that begins with a byte-order mark. Of the 55
# robots.txt files the rooms' hosts served on 18 Dec 2026, 16 write "*" or "$" in a rule and 5 have two
# groups for everyone (re, #jams-and-events, who found the tool asking for seven addresses their sites
# disallow: Squarespace's "Disallow: /*?format=json" five times, and a "Disallow: /*?" twice).

# What a site may write after "User-agent:" to mean this tool, letters only and in lower case. RFC 9309
# (2.2.1) wants a name of letters, hyphens and underscores that is part of what the reader sends:
# "PickiPedia" is, and so is "Scene_Dumb" (in its page's address). The whole name is taken too, however it
# is joined.
ROBOT_NAMES = frozenset(("pickipedia", "scenedumb", "pickipediascenedumb"))
UNRESERVED = frozenset("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
HEX2 = re.compile(rb"[0-9A-Fa-f]{2}")


def robots_octets(text):
    """
    A path as RFC 9309 compares paths (2.2.2): what is written %XX is read back where it is a plain
    letter, a digit, "-", ".", "_" or "~", and is otherwise left written so, in capitals; whatever is
    outside ASCII is written %XX; and so are a "*" and a "$" that stand for themselves (2.2.3).
    """
    raw, out, at = text.encode("utf-8", errors="replace"), [], 0
    while at < len(raw):
        byte = raw[at]
        if byte == 0x25 and HEX2.fullmatch(raw[at + 1:at + 3]):
            value = int(raw[at + 1:at + 3], 16)
            out.append(chr(value) if chr(value) in UNRESERVED else "%%%02X" % value)
            at += 3
            continue
        out.append(chr(byte) if 0x20 < byte < 0x7F and byte not in (0x2A, 0x24) else "%%%02X" % byte)
        at += 1
    return "".join(out)


def robots_path(url):
    """The part of an address that a rule is laid against: its path and what follows the "?", as written."""
    rest = url.split("#", 1)[0]
    rest = rest.split("://", 1)[1] if "://" in rest else rest
    slash, mark = rest.find("/"), rest.find("?")
    if slash < 0 or 0 <= mark < slash:               # "https://a.example?x=1" has no path: it is "/"
        return robots_octets("/" + (rest[mark:] if mark >= 0 else ""))
    return robots_octets(rest[slash:])


def robots_meets(pieces, end, path):
    """
    Whether a rule's path meets an address's, from its first character on (2.2.2). `pieces` is the rule's
    path cut at its stars, and `end` says it closed with a "$". Each piece is looked for once, after the
    one before it: a rule of forty stars cannot stall the build, as the same rule made into a regular
    expression could.
    """
    if not path.startswith(pieces[0]):
        return False
    at = len(pieces[0])
    if len(pieces) == 1:
        return at == len(path) or not end
    for piece in pieces[1:-1]:
        at = path.find(piece, at)
        if at < 0:
            return False
        at += len(piece)
    last = pieces[-1]
    if end:
        return len(path) - len(last) >= at and path.endswith(last)
    return path.find(last, at) >= 0


class Robots:
    """
    One site's robots.txt, read for this tool as RFC 9309 says to read one.

    A group is the User-agent lines that stand together and the Allow and Disallow lines after them. A
    blank line does not end it, nor does a line of another kind (Sitemap, Crawl-delay). The groups that
    name this tool (ROBOT_NAMES) are taken together as one group; where none does, the groups for "*" are,
    all of them. A rule in no group is no rule. In a rule's path a "*" is any run of characters and a "$"
    at its end is the end of the address. Of the rules that meet an address the longest decides, and Allow
    wins a tie. An address no rule meets may be read, and so may /robots.txt itself.

    Crawl-delay is no part of that standard, and sites write it all the same, so it is kept: the longest
    written for us, a Crawl-delay being for the User-agent lines that stand right above it. Where there is
    none for us, one written above every User-agent line is taken as written for everyone: seven of the 59
    hosts read on 18 Dec 2026 begin their file "Crawl-delay: 10". A number with a point in it is a number.
    A delay written for another reader by name is not ours.

    shut: the host would not show us the file at all, and what is kept is our own note of that (SHUT).
    named: the site wrote rules for this tool by name. delay: seconds, 0 where it asks for none.
    """

    def __init__(self, text):
        self.shut = text.startswith("# refused")
        groups, group, in_rules = [], None, False    # for rules, as the standard groups them
        delays, above, said = [], set(), False       # for delays: (the names right above it, seconds)
        for line in re.split(r"\r\n|\r|\n", text.lstrip("\ufeff")):
            key, colon, value = line.split("#", 1)[0].partition(":")
            key, value = key.strip().lower(), value.strip()
            if not colon:
                continue
            if key == "user-agent":
                name = "*" if value == "*" else re.sub(r"[^a-z]", "", value.lower())
                if group is None or in_rules:
                    group, in_rules = {"names": set(), "rules": []}, False
                    groups.append(group)
                group["names"].add(name)
                if said:
                    above, said = set(), False
                above.add(name)
            elif key in ("allow", "disallow"):
                said = True
                if group is not None:
                    in_rules = True
                    if value:
                        group["rules"].append((key == "allow", value))
            elif key == "crawl-delay":
                said = True
                try:
                    seconds = float(value)
                except ValueError:
                    continue
                if 0 < seconds < float("inf"):
                    delays.append((frozenset(above), seconds))
        self.named = any(g["names"] & ROBOT_NAMES for g in groups) or any(names & ROBOT_NAMES for names, _ in delays)
        mine = (lambda names: names & ROBOT_NAMES) if self.named else (lambda names: "*" in names)
        self.rules = []                              # (allow, length, ends with "$", its path cut at its stars)
        for allow, path in (rule for g in groups if mine(g["names"]) for rule in g["rules"]):
            if path[0] not in "/*":
                path = "/" + path                    # "Disallow: private" is taken as it was meant
            end = path.endswith("$")
            pieces = [robots_octets(piece) for piece in (path[:-1] if end else path).split("*")]
            self.rules.append((allow, len("*".join(pieces)) + end, end, pieces))
        ours = [seconds for names, seconds in delays if mine(names)]
        ours = ours or [seconds for names, seconds in delays if not names]
        self.delay = max(ours) if ours else 0.0

    def allows(self, url):
        """Whether this tool may ask for an address."""
        path = robots_path(url)
        if path == "/robots.txt":
            return True
        decides = None                               # (length, allow) of the longest rule that meets it
        for allow, length, end, pieces in self.rules:
            if (decides is None or (length, allow) > decides) and robots_meets(pieces, end, path):
                decides = (length, allow)
        return decides is None or decides[1]


class Turned(Exception):
    """A redirect was not followed. `url` is where it led, `said` what robots() says of that address."""

    def __init__(self, url, said):
        super().__init__("it leads to %s (%s)" % (url, said))
        self.url, self.said = url, said


class _Guarded(urllib.request.HTTPRedirectHandler):
    """
    A redirect is a new address: it is checked like the first, against our own network and, by `hop`
    (Net._hop), against its own host's robots.txt.
    """

    def __init__(self, hop=None):
        self.hop = hop

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        podcast_net.assert_safe_url(newurl)
        if self.hop:
            self.hop(req.full_url, newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


GZIP_MAGIC = b"\x1f\x8b"


def inflated(body, most=None):
    """
    A body its site sent gzipped, unpacked; any other, as it is. This tool asks for no encoding, and a site
    may gzip its answer anyway: Ruth Eckerd Hall's does (20 Dec 2026), and its page read as nothing a machine
    can read until this. At most `most` bytes come out (podcast_net.MAX_FEED_BYTES, as for any answer): one
    that would unpack to more raises UnsafeFeedURL. A body that only looks gzipped and isn't stays as it is.
    """
    if body[:2] != GZIP_MAGIC:
        return body
    most = most or podcast_net.MAX_FEED_BYTES
    unpack = zlib.decompressobj(16 + zlib.MAX_WBITS)
    try:
        out = unpack.decompress(body, most + 1)
    except zlib.error:
        return body
    if len(out) > most or unpack.unconsumed_tail:
        raise podcast_net.UnsafeFeedURL("larger than %d bytes once unpacked" % most)
    return out


class Fetched:
    def __init__(self, url, final, status, ctype, body, fetched, stale=False):
        self.url, self.final, self.status, self.ctype = url, final, status, ctype
        try:
            body = inflated(body)     # a copy kept from before this unpacked its answers, as well as a new one
        except podcast_net.UnsafeFeedURL:
            pass
        self.body, self.fetched, self.stale = body, fetched, stale

    @property
    def text(self):
        return self.body.decode("utf-8", errors="replace")


class Net:
    """
    Fetches with a cache, a budget, a pace, robots.txt, a memory for failures and the network guard.

    get() returns what the cache holds while it is fresh; fetches when it is not and seconds remain; and
    otherwise hands back the stale copy, marked, or None. Every refusal and failure of this run is kept in
    `problems`, with its address, for the log.

    What it remembers between runs beside the copies, all under the cache directory:

      raw/<key>.miss  an address that was asked and gave no copy: when, why, how many times running, and
                      whether its site answered (a 404 is an answer; a timeout is not). It is left alone
                      until its rest is over: half an hour, doubled each time it fails again, up to the
                      age a copy stays fresh. So a site that is down, or a feed that is not there, costs
                      one request in a long while and not one a build. The note is written before the
                      request is made: a fetch stopped from outside has still left it.
      hosts.json      when each host was last asked, and when its robots.txt was read. A host is asked
                      again only after its own Crawl-delay (a second, where it asks for none). A wait of
                      more than SHORT_WAIT is not slept through: the address is left for a later run
                      (`waited`), so no build sits out somebody's twenty seconds, and the delay holds
                      from one run to the next.

    An address is settled when a copy of it is kept, or its site refused it (robots.txt, or an answer in
    the 400s), or it has failed SETTLED_AFTER times running. Offline, the addresses asked for that are not
    settled are listed in `untried`: a scene's file is not written while it has any (build). A site that
    never answers counts only after three tries so that a box with no network for an hour does not settle
    every address at once and write every scene empty.
    """

    def __init__(self, cache, max_age_hours=6, budget=20, offline=False, clock=time.time, sleep=time.sleep,
                 opener=None):
        self.raw = Path(cache) / "raw"
        self.robots_dir = Path(cache) / "robots"
        self.hosts_path = Path(cache) / "hosts.json"
        self.max_age = max_age_hours * 3600
        self.budget, self.offline = budget, offline
        self.clock, self.sleep = clock, sleep
        self.started = clock()
        try:
            self.hosts = json.loads(self.hosts_path.read_text())
        except (OSError, ValueError):
            self.hosts = {}
        self.delay = {}       # a host's own Crawl-delay, where its robots.txt asks for one
        self.problems = []
        self.waited = []      # addresses left for a later run: their host was asked too lately
        self.untried = []     # offline: addresses asked for that are not settled
        self.fetched = 0
        self.opener = opener or urllib.request.build_opener(_Guarded(self._hop))
        self._robots = {}
        self._reading_robots = False      # a robots.txt is being fetched: its own redirects are followed

    # -- what is kept ---------------------------------------------------------------------------------

    def _key(self, url):
        return hashlib.sha1(url.encode()).hexdigest()[:20]

    def _paths(self, url):
        return self.raw / (self._key(url) + ".bin"), self.raw / (self._key(url) + ".json")

    def _miss_path(self, url):
        return self.raw / (self._key(url) + ".miss")

    def _read(self, path):
        try:
            return json.loads(path.read_text())
        except (OSError, ValueError):
            return None

    def cached(self, url):
        body, meta = self._paths(url)
        info = self._read(meta) if body.exists() else None
        if not info or "fetched" not in info:
            return None
        return Fetched(url, info.get("final", url), info.get("status", 200), info.get("ctype", ""),
                       body.read_bytes(), info["fetched"])

    def missed(self, url):
        """The note of an address's last failure, or None: dict(url, tried, why, answered, count)."""
        note = self._read(self._miss_path(url))
        return note if note and "tried" in note else None

    def _stamp(self):
        return dt.datetime.fromtimestamp(self.clock(), dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    def _seconds(self, stamp):
        return dt.datetime.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=dt.timezone.utc).timestamp()

    def _age(self, stamp):
        return self.clock() - self._seconds(stamp)

    def _note(self, url, why, answered, count):
        self.raw.mkdir(parents=True, exist_ok=True)
        self._miss_path(url).write_text(json.dumps(
            {"url": url, "tried": self._stamp(), "why": why, "answered": bool(answered), "count": count},
            sort_keys=True))

    def _tries(self, url):
        return int((self.missed(url) or {}).get("count", 0))

    def _forget(self, url):
        try:
            self._miss_path(url).unlink()
        except OSError:
            pass

    def _resting(self, miss):
        """Whether an address that failed is still to be left alone."""
        rest = min(self.max_age, RETRY * 2 ** min(20, max(0, int(miss.get("count", 1)) - 1)))
        return self._age(miss["tried"]) < rest

    def settled(self, url):
        """Whether an address has been asked and is done with for now (the class's docstring)."""
        if self.cached(url) is not None:
            return True
        miss = self.missed(url)
        return bool(miss) and (bool(miss.get("answered")) or int(miss.get("count", 0)) >= SETTLED_AFTER)

    def asked_at(self, url):
        """When an address was last asked, in seconds since 1970; 0 where it never was."""
        when = 0.0
        for note, key in ((self._read(self._paths(url)[1]), "fetched"), (self.missed(url), "tried")):
            try:
                when = max(when, self._seconds(note[key]))
            except (TypeError, KeyError, ValueError):
                pass
        return when

    def prune(self, days=KEEP_DAYS):
        """
        Throw out the copies and notes older than `days`. An address nobody asks for any more (a feed whose
        address carries the day, a room whose calendar moved) would otherwise be kept for ever.
        @return: how many went
        """
        gone = 0
        for path in sorted(self.raw.glob("*.json")) + sorted(self.raw.glob("*.miss")):
            note = self._read(path) or {}
            try:
                old = self._age(note.get("fetched") or note.get("tried")) > days * 86400
            except (TypeError, ValueError):
                continue
            if old:
                for doomed in ([path, path.with_suffix(".bin")] if path.suffix == ".json" else [path]):
                    try:
                        doomed.unlink()
                    except OSError:
                        pass
                gone += 1
        return gone

    # -- asking ---------------------------------------------------------------------------------------

    def spent(self):
        return self.budget is not None and self.clock() - self.started >= self.budget

    def _keep_hosts(self):
        self.hosts_path.parent.mkdir(parents=True, exist_ok=True)
        scratch = self.hosts_path.with_suffix(".tmp")
        scratch.write_text(json.dumps(self.hosts, sort_keys=True))
        os.replace(scratch, self.hosts_path)

    def _ready(self, host):
        """
        Whether a host may be asked now: its own Crawl-delay since it was last asked, in this run or an
        earlier one. A short wait is slept through here; a long one is a no, and the address waits for a
        later run.
        """
        last = self.hosts.get(host, {}).get("asked", 0)
        if last > self.clock():
            last = 0          # a clock that went backwards is not a reason never to ask again
        wait = last + max(PACE, self.delay.get(host, 0)) - self.clock()
        if wait <= 0:
            return True
        if wait > SHORT_WAIT:
            return False
        self.sleep(wait)
        return True

    def _open(self, url):
        """One request. @return: (the address it ended at, status, type, body)"""
        podcast_net.assert_safe_url(url)
        host = urllib.parse.urlparse(url).netloc
        self.hosts.setdefault(host, {})["asked"] = self.clock()
        self._keep_hosts()
        allowed = TIMEOUT
        if self.budget is not None:
            allowed = max(MIN_REQUEST, min(TIMEOUT, self.budget - (self.clock() - self.started)))
        request = urllib.request.Request(url, headers={
            "User-Agent": USER_AGENT,
            "Accept": "text/calendar, application/json, text/html;q=0.9, */*;q=0.5"})
        # The socket's own timeout is for each read, not for the whole answer: a site that sends a byte
        # every few seconds would never meet it. The wall clock is what a build has, so that is held too.
        with podcast_budget.budget(allowed, url):
            with self.opener.open(request, timeout=allowed) as response:
                body = response.read(podcast_net.MAX_FEED_BYTES + 1)
                if len(body) > podcast_net.MAX_FEED_BYTES:
                    raise podcast_net.UnsafeFeedURL("larger than %d bytes" % podcast_net.MAX_FEED_BYTES)
                return response.geturl(), response.status, response.headers.get("Content-Type", ""), inflated(body)

    def _ask(self, url):
        """One request, remembered whatever comes of it. @return: as _open. @raises: what the request raised."""
        count = self._tries(url) + 1
        self._note(url, "asked, and the run was stopped before an answer came", False, count)
        try:
            got = self._open(url)
        except Turned:                    # a redirect not followed: get() says what becomes of the address
            raise
        except urllib.error.HTTPError as error:
            self._note(url, "HTTP %d %s" % (error.code, str(error.reason)[:60]), 400 <= error.code < 500, count)
            raise
        except Exception as error:
            self._note(url, "%s: %s" % (type(error).__name__, str(error)[:120]), False, count)
            raise
        self._forget(url)
        return got

    def robots(self, url, fetch=True):
        """
        What the host's robots.txt says of this address, for us (class Robots): "yes", "no", "shut" (the
        host would not show us the file at all, 401 or 403: a no to everything), "unread" (it could not be
        read: not this run) or "wait" (it has to be read first, and its host was asked too lately). A
        robots.txt that is not there is a yes; one the host is too busy to give (429, 408, the 500s) is
        unread, which is a no for now. It is read again when its copy is four times as old as a
        calendar's may be: a day, which is as long as RFC 9309 (2.4) lets a copy stand.

        Whose rules those are. RFC 9309 has a 500, or no answer at all, as a no to everything (2.3.1.4),
        and any answer in the 400s as leave to read everything (2.3.1.3: the crawler "MAY access any
        resources on the server"). Four of the 400s are not taken as leave here, so in two places this
        tool is stricter than the RFC:
          - 401 and 403 are a no to everything. That is the 1996 draft's rule (draft-koster-robots-00,
            3.1: "a robot should regard access to the site completely restricted"), not the RFC's.
          - 408 and 429 are taken as a 500 is. The same draft's 3.1 says to "defer visits" after a
            temporary failure. Google's crawlers take a 429 with the 500s too, and every other answer in
            the 400s as no file at all ("How Google Interprets the robots.txt Specification", read 19
            Dec 2026).

        With fetch=False nothing is asked of the network: the answer is from a copy that is kept and not
        yet due, or it is "unread". That is for a redirect, met in the middle of a request (_hop).
        """
        parts = urllib.parse.urlparse(url)
        host, origin = parts.netloc, parts.scheme + "://" + parts.netloc
        if origin not in self._robots:
            address = origin + "/robots.txt"
            kept = self.robots_dir / (re.sub(r"[^a-z0-9.-]", "_", host.lower()) + ".txt")
            text = kept.read_text(errors="replace") if kept.exists() else None
            due = text is None or self.clock() - self.hosts.get(host, {}).get("robots", 0) >= self.max_age * 4
            if not fetch and due:
                return "unread"                           # and nothing is kept of that answer: it is read later
            if due and not self.offline and not self.spent():
                miss = self.missed(address)
                if miss and self._resting(miss):
                    pass                                  # it failed lately: the older copy stands, if there is one
                elif not self._ready(host):
                    if text is None:
                        return "wait"                     # and it is asked again at this host's next address
                else:
                    answer = None
                    self._reading_robots = True
                    try:
                        answer = self._ask(address)[3].decode("utf-8", errors="replace")
                    except urllib.error.HTTPError as error:
                        if error.code in (401, 403):
                            answer = SHUT % error.code    # it will not show us its rules: we are not wanted
                            self._forget(address)
                        elif 400 <= error.code < 500 and error.code not in (408, 429):
                            answer = ""                   # no robots.txt is a yes
                            self._forget(address)
                        # 408 and 429 are in the 400s and are not "there is no such file": a host that says
                        # "too many requests" to this has not said yes to anything. Like a 500 they are noted
                        # by _ask, and nothing of the host is asked for until its robots.txt can be had.
                    except Exception:                     # noted by _ask; the older copy stands, if there is one
                        pass
                    finally:
                        self._reading_robots = False
                    if answer is not None:
                        text = answer
                        self.robots_dir.mkdir(parents=True, exist_ok=True)
                        kept.write_text(text)
                        self.hosts.setdefault(host, {})["robots"] = self.clock()
                        self._keep_hosts()
            self._robots[origin] = Robots(text) if text is not None else None
        said = self._robots[origin]
        if said is None:
            return "unread"
        if said.shut:
            return "shut"
        self.delay[host] = said.delay
        return "yes" if said.allows(url) else "no"

    def _hop(self, old, new):
        """
        A redirect's new address, before it is followed (_Guarded calls this from inside the request). It
        is asked of its own host's robots.txt, as the first address was: the page a room's calendar line
        names may lead to a search on another room's site. Only a kept copy of that file is consulted:
        nothing is fetched from inside a request, whose clock must not be stopped (podcast_budget). Where
        the new host is another host it is given its own pace, and its Crawl-delay. A robots.txt's own
        redirects are followed as they come (RFC 9309, 2.3.1.2). @raises Turned: where it is not followed
        """
        if self._reading_robots:
            return
        host = urllib.parse.urlparse(new).netloc
        said = self.robots(new, fetch=False)
        if said == "yes" and host != urllib.parse.urlparse(old).netloc and not self._ready(host):
            said = "wait"
        if said != "yes":
            raise Turned(new, said)
        self.hosts.setdefault(host, {})["asked"] = self.clock()
        self._keep_hosts()

    def _turned(self, url, turned, kept):
        """What becomes of an address whose redirect was not followed. @return: what get() hands back for it"""
        if turned.said in ("no", "shut"):
            # Where it leads says not to. That is an answer: the address is settled, and a copy from before is let go.
            why = "it leads to %s, %s" % (turned.url, "where robots.txt says no" if turned.said == "no"
                                           else "a host that refuses us its robots.txt, which is a no")
            self._note(url, why, True, self._tries(url))
            self.problems.append((url, why))
            for path in self._paths(url):
                try:
                    path.unlink()
                except OSError:
                    pass
            return None
        # Its new host's robots.txt is not kept yet, or that host was asked too lately. The file is read
        # now, outside the request, if it may be, and the address is asked again at the next run. Where the
        # file cannot be read that is a failure of the address, counted like any other.
        if self.robots(turned.url) == "unread":
            why = "it leads to %s, whose robots.txt could not be read" % turned.url
            self._note(url, why, False, self._tries(url))
            self.problems.append((url, why))
        else:
            self._forget(url)
            self.waited.append(url)
        return kept

    def get(self, url, max_age=None):
        """An address's body: the kept copy while it is younger than `max_age` seconds (the net's own,
        unless one is given), else asked again as the rest of this class says. @return: Fetched or None"""
        kept = self.cached(url)
        fresh = self.max_age if max_age is None else max_age
        if kept is not None and (self.offline or self._age(kept.fetched) < fresh):
            return kept
        if self.offline:
            if not self.settled(url):
                self.untried.append(url)
            return None
        if kept is not None:
            kept.stale = True
        miss = self.missed(url)
        if (miss and self._resting(miss)) or self.spent():
            return kept
        said = self.robots(url)
        if said in ("no", "shut"):
            # Its site says not to. That is an answer: the address is settled, and a copy from before is let go.
            why = "robots.txt says no" if said == "no" else "its host refuses us its robots.txt, which is a no"
            self._note(url, why, True, self._tries(url) + 1)
            self.problems.append((url, why))
            for path in self._paths(url):
                try:
                    path.unlink()
                except OSError:
                    pass
            return None
        if said == "unread":
            self._note(url, "robots.txt could not be read", False, self._tries(url) + 1)
            self.problems.append((url, "robots.txt could not be read"))
            return kept
        if said == "wait" or not self._ready(urllib.parse.urlparse(url).netloc):
            self.waited.append(url)
            return kept
        try:
            final, status, ctype, body = self._ask(url)
        except Turned as turned:
            return self._turned(url, turned, kept)
        except Exception as error:
            self.problems.append((url, "%s: %s" % (type(error).__name__, str(error)[:120])))
            return kept
        self.fetched += 1
        stamp = self._stamp()
        self.raw.mkdir(parents=True, exist_ok=True)
        body_path, meta_path = self._paths(url)
        body_path.write_bytes(body)
        meta_path.write_text(json.dumps({"url": url, "final": final, "status": status, "ctype": ctype,
                                         "fetched": stamp}, sort_keys=True))
        return Fetched(url, final, status, ctype, body, stamp)


# ---------------------------------------------------------------------------------------------------------
# Readers. Each takes what a calendar gave and returns entries, each a dict:
#   title, start (naive local datetime), timed (has a time of day), end, venue (as written, '' when the
#   calendar is one room's own), url, price, status, artists, categories
# ---------------------------------------------------------------------------------------------------------

def entry(title, start, timed=True, end=None, venue="", url="", price="", status="", artists=None,
          categories=None):
    return {"title": clean(title, 140), "start": start, "timed": timed, "end": end, "venue": clean(venue, 80),
            "url": (url or "").strip(), "price": clean(price, 40), "status": status,
            "artists": [clean(a, 80) for a in artists or [] if clean(a)],
            "categories": [clean(c, 60) for c in categories or [] if clean(c)]}


def read_dostuff(data, zone, base):
    """A DoStuff partner feed (Do615 and its kin): event_groups, each a day of events."""
    out = []
    for group in data.get("event_groups") or []:
        for event in group.get("events") or []:
            start, timed = parse_iso(event.get("begin_time") or event.get("begin_date"), zone)
            if start is None:
                continue
            end, _ = parse_iso(event.get("end_time") or "", zone)
            price = "Free" if event.get("is_free") else (event.get("ticket_info") or "")
            status = "sold out" if event.get("sold_out") else ""
            link = event.get("permalink") or ""
            out.append(entry(event.get("title"), start, timed, end,
                             venue=(event.get("venue") or {}).get("title", ""),
                             url=urllib.parse.urljoin(base, link) if link else "",
                             price=price, status=status,
                             artists=[a.get("title") or a.get("name") for a in event.get("artists") or []],
                             categories=[event.get("category")]))
    return out


def dostuff_site(endpoint):
    """Where a partner feed's own event pages live: the feed's host without its 'partner.'."""
    parts = urllib.parse.urlparse(endpoint)
    host = parts.netloc[len("partner."):] if parts.netloc.startswith("partner.") else parts.netloc
    return parts.scheme + "://" + host


def read_tribe(data, zone):
    """The Events Calendar's REST feed."""
    out = []
    for event in data.get("events") or []:
        start = None
        if event.get("utc_start_date"):
            stamp, _ = parse_iso(event["utc_start_date"], "UTC")
            start = to_local(stamp, zone) if stamp else None
        if start is None:
            start, _ = parse_iso(event.get("start_date"), zone)
        if start is None:
            continue
        end = None
        if event.get("utc_end_date"):
            stamp, _ = parse_iso(event["utc_end_date"], "UTC")
            end = to_local(stamp, zone) if stamp else None
        venue = event.get("venue") or {}
        if isinstance(venue, list):
            venue = venue[0] if venue else {}
        out.append(entry(event.get("title"), start, not event.get("all_day"), end,
                         venue=venue.get("venue", "") if isinstance(venue, dict) else "",
                         url=event.get("url"), price=event.get("cost") or "",
                         categories=[c.get("name") for c in event.get("categories") or [] if isinstance(c, dict)]))
    return out


def read_squarespace(data, zone, base):
    """A Squarespace events collection, as its own ?format=json gives it."""
    out = []
    for item in (data.get("upcoming") or []) + (data.get("items") or []):
        if not isinstance(item, dict) or not isinstance(item.get("startDate"), (int, float)):
            continue
        start = to_local(dt.datetime(1970, 1, 1) + dt.timedelta(milliseconds=item["startDate"]), zone)
        end = None
        if isinstance(item.get("endDate"), (int, float)):
            end = to_local(dt.datetime(1970, 1, 1) + dt.timedelta(milliseconds=item["endDate"]), zone)
        place = item.get("location") or {}
        out.append(entry(item.get("title"), start, True, end,
                         venue=place.get("addressTitle", "") if isinstance(place, dict) else "",
                         url=urllib.parse.urljoin(base, item.get("fullUrl") or ""),
                         categories=item.get("categories") or []))
    return out


LD_BLOCK = re.compile(r"<script[^>]*type\s*=\s*[\"']application/ld\+json[\"'][^>]*>(.*?)</script>", re.S | re.I)


def ld_things(page):
    """Every JSON-LD object in a page, however deep. A block that is not JSON is passed over."""
    things, bad = [], 0

    def walk(node):
        if isinstance(node, dict):
            things.append(node)
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    for block in LD_BLOCK.findall(page):
        try:
            walk(json.loads(block.strip()))
        except ValueError:
            bad += 1
    return things, bad


def _types(thing):
    kind = thing.get("@type")
    return [kind] if isinstance(kind, str) else [k for k in kind or [] if isinstance(k, str)]


def _names(node):
    if isinstance(node, str):
        return [node]
    if isinstance(node, dict):
        return [node["name"]] if isinstance(node.get("name"), str) else []
    if isinstance(node, list):
        return [name for item in node for name in _names(item)]
    return []


def _price(offers):
    offers = offers if isinstance(offers, list) else [offers]
    prices, sold = [], False
    for offer in offers:
        if not isinstance(offer, dict):
            continue
        if str(offer.get("availability", "")).endswith("SoldOut"):
            sold = True
        for key in ("price", "lowPrice", "highPrice"):
            try:
                prices.append(float(str(offer[key]).replace("$", "").replace(",", "")))
            except (KeyError, ValueError):
                pass
    if not prices:
        return "", sold

    def money(amount):
        return "$%d" % amount if amount == int(amount) else "$%.2f" % amount

    low, high = min(prices), max(prices)
    if high == 0:
        return "Free", sold
    return (money(low) if low == high else "%s–%s" % (money(low), money(high))), sold


def read_jsonld(page, zone, base):
    """schema.org events in a page's own markup."""
    out = []
    things, bad = ld_things(page)
    for thing in things:
        if not any(kind.endswith("Event") or kind == "Festival" for kind in _types(thing)):
            continue
        start, timed = parse_iso(str(thing.get("startDate") or ""), zone)
        if start is None or not clean(thing.get("name")):
            continue
        end, _ = parse_iso(str(thing.get("endDate") or ""), zone)
        if timed and end and start.time() == dt.time(0) and end.time() >= dt.time(23, 59):
            timed = False  # midnight to midnight is a day, not an hour
        price, sold = _price(thing.get("offers"))
        state = str(thing.get("eventStatus") or "")
        status = ("cancelled" if state.endswith("EventCancelled") else
                  "postponed" if state.endswith(("EventPostponed", "EventRescheduled")) else
                  "sold out" if sold else "")
        link = thing.get("url") if isinstance(thing.get("url"), str) else ""
        out.append(entry(thing.get("name"), start, timed, end,
                         venue=(_names(thing.get("location")) or [""])[0],
                         url=urllib.parse.urljoin(base, link) if link else "",
                         price=price, status=status, artists=_names(thing.get("performer"))))
    return out, bad


# -- a room's own pattern ------------------------------------------------------------------------------------

MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september",
               "october", "november", "december"]
BREAKS = re.compile(r"(?i)<br\s*/?>|</(?:p|div|h\d|li|tr|td|section|article|span)>")
HOUR = re.compile(r"^(\d{1,2})(?:[:.](\d\d))?$")


def page_lines(page):
    """A page's words as lines: a line ends where a paragraph, a row, a list item or a span of the page does."""
    page = re.sub(r"(?is)<(script|style|svg|noscript)\b.*?</\1>", " ", page)
    page = html.unescape(re.sub(r"<[^>]+>", " ", BREAKS.sub("\n", page)))
    lines = [" ".join(line.split()) for line in page.split("\n")]
    return [line for line in lines if line]


def pattern_times(start, end, half, start_half=""):
    """
    '7', '9', 'pm' as (19:00, 21:00). An am or pm said once is both ends', unless the first hour is the
    later of the two: '11-1am' begins at night, '10-2pm' in the morning. Hours with no am or pm are a
    24-hour clock's. @return: (time or None, time or None)
    """
    def hm(text):
        match = HOUR.match((text or "").strip())
        return (int(match.group(1)), int(match.group(2) or 0)) if match else None

    def clock(pair, which):
        hour, minute = pair
        if which:
            if not 1 <= hour <= 12:
                return None
            hour = hour % 12 + (12 if which == "p" else 0)
        return dt.time(hour, minute) if hour < 24 and minute < 60 else None

    first, second = hm(start), hm(end)
    half, start_half = (half or "").strip().lower()[:1], (start_half or "").strip().lower()[:1]
    if first is None:
        return None, None
    if not start_half:
        start_half = half
        if half and second is not None and (first[0] % 12, first[1]) > (second[0] % 12, second[1]):
            start_half = "a" if half == "p" else "p"
    return clock(first, start_half), (clock(second, half) if second is not None else None)


def read_pattern(page, pattern, today, base, seconds=2):
    """
    A room's own parser: one regular expression laid over the words of its calendar page.

    The page's words are taken as lines (page_lines) and every place the expression meets is a night.
    It names what it found: month (a number) or mon (a month's name or its first three letters), day,
    year (where the page says it; otherwise the year that puts the night nearest today), title, tail
    (more of the title, from after the time), start, end, half (am or pm for both), starthalf.

    Some pages say the day once, on a line of its own, and list that day's nights under it: a honky-tonk's
    "SATURDAY, 12/19" and then three bands, each with its hour. Such a page is read by an expression of
    two halves, one for a day's line and one for a night's. Where it meets a day and no title, that is the
    day of every night it meets after, until it meets the next day's line. A night met before any day's
    line is left out, and so are the nights under a day that is no day (2/30): a day is never guessed.

    Under one day's line the hours run forward. A night whose hour is earlier than the one before it ends
    that day: it and the nights after it are left out, until the next day's line. So a day's line the
    expression did not meet ("NEW YEAR'S EVE" where it looks for a weekday) costs that day its nights, and
    does not put them on the day before (re's guard, #jams-and-events, 18 Dec 2026). It is not the whole
    of a cure: where the missed day's first hour is no earlier than the last hour above it, its nights do
    fall under the day before. And a set after midnight, written under the night it belongs to ("1:00
    AM" below "11:00 PM"), ends its day too and is left out.

    Some say the month once, as a heading, and give each night only its weekday and its day's number
    under it: "December", then "SUN / 20 / Open Jam / 5:30 PM - 7:30 PM" (The North End Taphouse's,
    20 Dec 2026). Where the expression meets a month and no day and no title, that is the month of every
    night it meets after that names a day and no month, until the next month's line. A night with a day
    and no month met before any month's line is left out: a month is never guessed.

    The expression came off a wiki page, so it runs against the clock: one that will not finish in
    `seconds` is given up on, and says so. @return: (entries, a note or '')
    """
    try:
        regex = re.compile(pattern, re.M)
    except re.error:
        return [], "the room's pattern is not a regular expression"
    text = "\n".join(page_lines(page))
    out = []
    under = None          # the day of the last line met that named a day and no night
    hour = None           # ...and the hour of the last night met under it
    heading = 0           # the month of the last line met that named a month and no day and no night
    try:
        with podcast_budget.budget(seconds, "a room's calendar pattern"):
            for match in regex.finditer(text):
                found = {key: (value or "").strip() for key, value in match.groupdict().items()}
                month = int(found["month"]) if found.get("month", "").isdigit() else month_number(found.get("mon"))
                carried = False
                if 1 <= month <= 12 and not found.get("day") and not found.get("title"):
                    heading = month                    # a month's own line: the month of the days under it
                    continue
                if not found.get("month") and not found.get("mon") and found.get("day", "").isdigit():
                    month = heading                    # a night that names its day and not its month
                if 1 <= month <= 12 and found.get("day", "").isdigit():
                    year = int(found["year"]) if found.get("year", "").isdigit() and len(found["year"]) == 4 else None
                    day = nearest_day(month, int(found["day"]), today, year)
                    if not found.get("title"):
                        under, hour = day, None        # a day's own line: the nights under it are that day's
                        continue
                elif found.get("title") and not any(found.get(part) for part in ("month", "mon", "day", "year")):
                    day, carried = under, True         # a night that names no day: the day it stands under
                else:
                    continue
                if not day:
                    continue
                begin, finish = pattern_times(found.get("start"), found.get("end"), found.get("half"), found.get("starthalf"))
                if carried and begin is not None:
                    if hour is not None and begin < hour:
                        under = None                   # the hours ran backwards: a day's line was missed
                        continue
                    hour = begin
                start = dt.datetime.combine(day, begin or dt.time(0))
                end = dt.datetime.combine(day, finish) if finish else None
                if end and end <= start:
                    end += dt.timedelta(days=1)
                title = found["title"] + (" " + found["tail"] if found.get("tail") else "")
                out.append(entry(title, start, begin is not None, end, url=base))
    except podcast_budget.Overran:
        return [], "the room's pattern did not finish in %d seconds and was given up on" % seconds
    return out, ""


# -- the Rockhouse Partners show list -------------------------------------------------------------------------

RHP_BLOCK = re.compile(r"<div\s+class\s*=\s*\"[^\"]*\brhpSingleEvent\b", re.I)
RHP_DAY = re.compile(r"singleEventDate[^>]*>\s*(?:[A-Za-z]{3,9},?\s+)?([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?\s*<")


# A list of nights that runs over several pages says where the next is, as WordPress's archives do:
# <link rel="next" href=".../page/2/">.
REL_NEXT = re.compile(r"<link\b[^>]*\brel\s*=\s*[\"']next[\"'][^>]*>", re.I)


def next_page(page_text, base):
    """The address of the page after this one, from its rel=next link, or ''."""
    link = REL_NEXT.search(page_text or "")
    href = re.search(r"href\s*=\s*[\"']([^\"']+)[\"']", link.group(0), re.I) if link else None
    return urllib.parse.urljoin(base, html.unescape(href.group(1))) if href else ""


def _pattern_pages(net, page, pattern, first, last, entries, result):
    """
    The nights on the pages after a room's first, by its own pattern: while the nights so far end inside the
    days wanted and the page names a next one (next_page), up to FEED_PAGES in all. Fogartyville's list runs
    four nights to a page (Justin, #jams-and-events, 20 Dec 2026: "This place has a ton of events... let's get
    them on the calendar"). A night still links the room's first page. @return: the nights the later pages add
    """
    more, pages, at = [], 1, page
    while pages < FEED_PAGES and max(e["start"].date() for e in entries + more) <= last:
        address = next_page(at.text, at.final)
        if not address or address == at.final:
            break
        at = net.get(address)
        found = read_pattern(at.text, pattern, first, page.final)[0] if at is not None else []
        if not found:
            if at is None:
                result["notes"].append("page %d of the list did not read" % (pages + 1))
            break
        more += found
        pages += 1
    if pages > 1:
        result["notes"].append("%d pages of the list" % pages)
    return more


# The event list a carbonhouse site draws on its own page: an eventItem a night, its day in m-date__ spans.
CH_ITEM = re.compile(r"<div\b[^>]*\bclass\s*=\s*\"eventItem\b[^\"]*\"", re.I)


def read_carbonhouse(page, today, base):
    """
    The event list a carbonhouse site draws on its own page (Ruth Eckerd Hall's, 20 Dec 2026, which lists the
    nights of the rooms it runs: the hall, the Bilheimer Capitol Theatre and others). One eventItem a night:
    its weekday, month, day and hour in m-date__ spans, the room it is in (location), and its name and page
    (h3). The list gives no year; the day is the one nearest today. A run
    of days is laid on its first. The list's later nights come from a feed of the site's own, which this
    doesn't ask for: the page holds about a dozen, which is more than two weeks of them.
    """
    out, starts = [], [m.start() for m in CH_ITEM.finditer(page)]
    for at, begin in enumerate(starts):
        block = page[begin:starts[at + 1] if at + 1 < len(starts) else len(page)]

        def span(name):
            found = re.search(r"class\s*=\s*\"m-date__%s\b[^\"]*\"[^>]*>([^<]*)<" % name, block)
            return clean(html.unescape(found.group(1))) if found else ""
        month, day = month_number(span("month").rstrip(".")), span("day")
        title = re.search(r"<h3\b[^>]*>\s*<a\b([^>]*)>(.*?)</a>", block, re.S)
        if not (1 <= month <= 12 and day.isdigit() and title):
            continue
        date = nearest_day(month, int(day), today)
        if not date:
            continue
        hour = re.match(r"(\d{1,2})(?::(\d\d))?\s*([ap])\.?m", span("hour"), re.I)
        begin_at, _ = pattern_times("%s:%s" % (hour.group(1), hour.group(2) or "00") if hour else "", "",
                                    hour.group(3) + "m" if hour else "")
        href = re.search(r"href\s*=\s*\"([^\"]+)\"", title.group(1))
        room = re.search(r"class\s*=\s*\"location\b[^\"]*\"[^>]*>(.*?)</div>", block, re.S)
        flags = " ".join(re.findall(r"class\s*=\s*\"([^\"]*)\"", block)).lower()
        status = ("cancelled" if re.search(r"\bcancel+ed\b", flags) else "postponed" if "postponed" in flags
                  else "sold out" if re.search(r"\bsold\s*out\b|\bsoldout\b", flags) else "")
        out.append(entry(html.unescape(TAGS.sub(" ", title.group(2))),
                         dt.datetime.combine(date, begin_at or dt.time(0)), begin_at is not None,
                         venue=html.unescape(TAGS.sub(" ", room.group(1))) if room else "",
                         url=urllib.parse.urljoin(base, html.unescape(href.group(1))) if href else base,
                         status=status))
    return out


def nearest_day(month, day, today, year=None):
    """A month and day with no year, as the date nearest today (a list in December runs on into January)."""
    days = []
    for candidate in ([year] if year else [today.year - 1, today.year, today.year + 1]):
        try:
            days.append(dt.date(candidate, month, day))
        except ValueError:
            pass
    return min(days, key=lambda d: abs((d - today).days)) if days else None


def month_number(name):
    name = (name or "").strip().lower()
    return next((i for i, full in enumerate(MONTH_NAMES, 1)
                 if full == name or (3 <= len(name) <= len(full) and full.startswith(name[:3]) and full.startswith(name))), 0)


# TuneHatch, where a room books and sells its shows, draws the room's calendar in a frame on the room's own
# site (tunehatch.com/embed/venue/<id>), from JSON the frame asks for as it loads: the room's published,
# public shows from a day on, soonest first. That JSON is asked for here as the frame asks for it, and no
# other of TuneHatch's. Its site keeps no robots.txt (the address answers its app's page, which holds no
# rules): a yes, by RFC 9309. Read on 20 Dec 2026 for One World Brewing West in Asheville and Dee's in Madison.
TUNEHATCH = re.compile(r"https://tunehatch\.com/embed/venue/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})",
                       re.I)
TUNEHATCH_FEED = ("https://tunehatch.com/api/v1/shows?limit=50&offset=0&created_by_key=venue%%3A%s&venue_id=%s"
                  "&published=true&private=false&lineup_or_creator_only=true&starts_after=%sT00%%3A00%%3A00.000Z"
                  "&sort_direction=asc")


def read_tunehatch(data, zone):
    """
    A room's shows, as its TuneHatch frame's JSON gives them: each start an instant, in UTC, and each show's
    own page on TuneHatch at /shows/<slug> (the address Rudy's Jazz Room links each night to).
    """
    out = []
    for show in data.get("data") or []:
        if not isinstance(show, dict) or show.get("deletedAt") or show.get("private") \
                or show.get("published") is False or (show.get("status") or "published") != "published":
            continue
        start, timed = parse_iso(show.get("startsAt") or "", zone)
        if start is None:
            continue
        end, _ = parse_iso(show.get("endsAt") or "", zone)
        slug = show.get("slug") if isinstance(show.get("slug"), str) else ""
        out.append(entry(show.get("name"), start, timed, end,
                         url="https://tunehatch.com/shows/" + urllib.parse.quote(slug) if slug else "",
                         artists=[name for name in show.get("performerNames") or [] if isinstance(name, str)],
                         categories=[show["genre"]] if isinstance(show.get("genre"), str) else []))
    return out


# Grass (startjamming.com) keeps a directory of bluegrass jams that anyone can add to, and gives it to machines: its
# /llms-full.txt documents /api/jams/near, needs no key, and asks only that a reader say for=agent. Justin, who has
# talked with its author, asked for it (#jams-and-events, 1 Jan 2027). A scene's page names the address, with the
# scene's own point in it, in its scene-sources block.
STREET = re.compile(r"^(\d+[a-z]?)\s+(?:(?:n|s|e|w|ne|nw|se|sw|north|south|east|west)\s+)?(\w+)")


def street_of(address):
    """A street address as its number and the street's first word ("829 Riverside Dr #100": "829 riverside"), so two
    ways of writing one are one; "" where it does not begin with a number."""
    found = STREET.match(fold(address))
    return "%s %s" % found.groups() if found else ""


def read_grass(data, zone):
    """
    Grass's jams around a point: each date its server works out, at the hour the jam keeps. Left out: a jam at
    somebody's home, one whose weeks Grass does not know (week_uncertain), one with no hour, and a second listing
    of one jam (the same street address at the same time).
    """
    out, had = [], set()
    for jam in data.get("jams") or []:
        if not isinstance(jam, dict) or jam.get("private_home"):
            continue
        schedule = jam.get("schedule") or {}
        if schedule.get("week_uncertain") or not schedule.get("has_time"):
            continue
        # "Krazy Kup, 101 E J Arden Mays Blvd, Plant City, FL", or the address alone ("304B E Davis Blvd Suite 4, ...")
        parts = [part.strip() for part in (jam.get("where") or "").split(",") if part.strip()]
        named = bool(parts) and not parts[0][0].isdigit()
        street = next((part for part in parts if street_of(part)), "")
        room = parts[0] if named else street or jam.get("name") or ""
        state = next((i for i, part in enumerate(parts) if re.match(r"^[A-Z]{2}(?: \d{5}(?:-\d{4})?)?$", part)), 0)
        town = parts[state - 1] if state > 1 and parts[state - 1] != street else ""
        for date in schedule.get("dates") or []:
            start, timed = parse_iso(date, zone)
            if start is None or not timed:
                continue
            key = (street_of(street) or fold(room), fold(town), start)
            if key in had:
                continue
            had.add(key)
            out.append(dict(entry(jam.get("name"), start, venue=room, url=jam.get("url")),
                            kind="jam", street=street_of(street), town=clean(town, 40)))
    return out


# Shotgun, a ticket seller, draws a room's listing in its page from a script the page configures with the
# room's organizer number (window.__shotgun = {"events-listing": {organizerId: ...}}), and the script asks
# Shotgun for that listing's JSON. That one address is asked here, and no other of Shotgun's. shotgun.live's
# robots.txt says "Allow: /" to everyone (read 20 Dec 2026). Read then for Night We Met in Nashville.
SHOTGUN = re.compile(r"window\.__shotgun\s*=\s*\{.{0,400}?\borganizerId\s*:\s*[\"']?(\d+)", re.S)
SHOTGUN_FEED = "https://shotgun.live/api/data/organizers/%s/events-listing-widget"


def _instant(seconds, zone):
    """A moment in seconds from 1970, as the scene's own clock has it; None where it is no number."""
    try:
        utc = dt.datetime.fromtimestamp(int(seconds), dt.timezone.utc).replace(tzinfo=None)
    except (TypeError, ValueError, OverflowError, OSError):
        return None
    return to_local(utc, zone)


def read_shotgun(data, zone):
    """A room's listing, as Shotgun's listing JSON gives it: each start a moment in seconds from 1970."""
    out = []
    for event in data.get("events") or []:
        if not isinstance(event, dict):
            continue
        start = _instant(event.get("startTime"), zone)
        if start is None:
            continue
        link = (event.get("permalink") or "").split("?")[0]
        out.append(entry(event.get("name"), start, True, _instant(event.get("endTime"), zone),
                         url=link if link.startswith("https://shotgun.live/") else "",
                         status="sold out" if event.get("isSoldOut") else "",
                         categories=[tag.get("name") for tag in event.get("tags") or [] if isinstance(tag, dict)]))
    return out


def read_rhp(page, today, base):
    """
    The show list the Rockhouse Partners events plugin draws (The Grey Eagle, The Orange Peel, The End):
    one block a show, with its day ("Fri, Dec 18"), its name and page, "Doors: 7 pm // Show: 8 pm", its
    price and its room. The list gives no year; the day is the one nearest today.
    """
    out, seen = [], set()
    starts = [match.start() for match in RHP_BLOCK.finditer(page)]
    for index, at in enumerate(starts):
        block = page[at:starts[index + 1] if index + 1 < len(starts) else at + 20000]
        when = RHP_DAY.search(block)
        link = re.search(r"<a\s[^>]*id\s*=\s*\"eventTitle\"[^>]*>", block, re.I)
        if not (when and link):
            continue
        day = nearest_day(month_number(when.group(1)), int(when.group(2)), today,
                          int(when.group(3)) if when.group(3) else None) if month_number(when.group(1)) else None
        title = re.search(r"\btitle\s*=\s*\"([^\"]*)\"", link.group(0))
        href = re.search(r"\bhref\s*=\s*\"([^\"]*)\"", link.group(0))
        if not (day and title and clean(title.group(1))):
            continue
        name = clean(html.unescape(title.group(1)))  # some of these sites write "&amp;#038;" for "&"
        if (day, name) in seen:
            continue  # the page draws its list twice, once for each way of looking at it
        seen.add((day, name))
        hours = re.search(r"eventDoorStartDate.*?<span[^>]*>(.*?)</span>", block, re.S | re.I)
        words = clean(TAGS.sub(" ", hours.group(1))) if hours else ""
        show = re.search(r"Show:\s*([^/]+)", words, re.I)
        doors = re.search(r"Doors:\s*([^/]+)", words, re.I)
        clock = parse_clock(show.group(1)) if show else ""
        clock = clock or (parse_clock(doors.group(1)) if doors else "")
        cost = re.search(r"rhp-event__cost-text[^>]*>(.*?)</span>", block, re.S | re.I)
        room = re.search(r"class\s*=\s*\"venueLink\"[^>]*>(.*?)</a>", block, re.S | re.I)
        flags = clean(TAGS.sub(" ", block)).lower()
        status = ("cancelled" if re.search(r"\bcancel+ed\b", flags) else "postponed" if "postponed" in flags
                  else "sold out" if re.search(r"\bsold\s*out\b", flags) else "")
        start = dt.datetime.combine(day, dt.time(int(clock[:2]), int(clock[3:])) if clock else dt.time(0))
        out.append(entry(name, start, bool(clock), venue=clean(TAGS.sub(" ", room.group(1))) if room else "",
                         url=urllib.parse.urljoin(base, html.unescape(href.group(1))) if href else base,
                         price=clean(TAGS.sub(" ", cost.group(1))) if cost else "", status=status))
    return out


# -- iCalendar ---------------------------------------------------------------------------------------------

def ical_lines(text):
    """Content lines, unfolded: [(NAME, {PARAM: value}, value)]."""
    unfolded = []
    for line in text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        if line[:1] in (" ", "\t") and unfolded:
            unfolded[-1] += line[1:]
        elif line:
            unfolded.append(line)
    out = []
    for line in unfolded:
        quoted, cut = False, -1
        for index, ch in enumerate(line):
            if ch == '"':
                quoted = not quoted
            elif ch == ":" and not quoted:
                cut = index
                break
        if cut < 0:
            continue
        head, value = line[:cut], line[cut + 1:]
        name, *params = head.split(";")
        out.append((name.upper(), {p.split("=", 1)[0].upper(): p.split("=", 1)[1].strip('"')
                                   for p in params if "=" in p}, value))
    return out


def ical_text(value):
    return re.sub(r"\\([nN,;\\])", lambda m: " " if m.group(1) in "nN" else m.group(1), value)


def ical_when(params, value, zone):
    """A DTSTART-like value as (naive local datetime in `zone`, timed)."""
    value = value.strip()
    match = re.match(r"^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$", value)
    if not match:
        return None, False
    year, month, day, hour, minute, second, zulu = match.groups()
    try:
        if hour is None or params.get("VALUE") == "DATE":
            return dt.datetime(int(year), int(month), int(day)), False
        stamp = dt.datetime(int(year), int(month), int(day), int(hour), int(minute), int(second or 0))
    except ValueError:
        return None, False
    if zulu:
        return to_local(stamp, zone), True
    theirs = params.get("TZID")
    if theirs and theirs != zone:
        try:
            return to_local(to_utc(stamp, theirs), zone), True
        except UnknownZone:
            return stamp, True  # a clock we don't know is read as the room's own
    return stamp, True


def expand_rule(rule, start, first, last, limit=20000):
    """
    The days a recurrence falls on between `first` and `last`, as dates, or None if the rule is one
    this does not read (BYSETPOS, BYHOUR and the like): then the entry is laid down once, as written.
    """
    parts = dict(piece.split("=", 1) for piece in rule.upper().split(";") if "=" in piece)
    freq = parts.pop("FREQ", "")
    interval = int(parts.pop("INTERVAL", "1") or 1)
    count = int(parts.pop("COUNT", "0") or 0)
    until = parts.pop("UNTIL", "")
    byday = [d for d in parts.pop("BYDAY", "").split(",") if d]
    bymonthday = [int(d) for d in parts.pop("BYMONTHDAY", "").split(",") if d.lstrip("-").isdigit()]
    parts.pop("WKST", None)
    if parts or freq not in ("DAILY", "WEEKLY", "MONTHLY", "YEARLY") or interval < 1:
        return None
    until_day = None
    if until:
        match = re.match(r"^(\d{4})(\d\d)(\d\d)", until)
        if not match:
            return None
        until_day = dt.date(int(match.group(1)), int(match.group(2)), int(match.group(3)))
    days = []
    for code in byday:
        match = re.match(r"^([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)$", code)
        if not match:
            return None
        days.append((int(match.group(1)) if match.group(1) else 0, ICAL_DAYS[match.group(2)]))
    if freq in ("DAILY", "YEARLY") and (days or bymonthday):
        return None
    if freq == "WEEKLY" and (bymonthday or any(nth for nth, _ in days)):
        return None

    begin = start.date()

    def periods():
        if freq == "DAILY":
            day = begin
            while True:
                yield [day]
                day += dt.timedelta(days=interval)
        elif freq == "WEEKLY":
            monday = begin - dt.timedelta(days=begin.weekday())
            wanted = sorted({weekday for _, weekday in days}) or [begin.weekday()]
            while True:
                yield [monday + dt.timedelta(days=weekday) for weekday in wanted]
                monday += dt.timedelta(weeks=interval)
        elif freq == "MONTHLY":
            year, month = begin.year, begin.month
            while True:
                found = []
                for nth, weekday in days:
                    if nth:
                        found.append(nth_weekday(year, month, weekday, nth))
                    else:
                        found += [nth_weekday(year, month, weekday, n) for n in (1, 2, 3, 4, 5)]
                for number in bymonthday:
                    try:
                        found.append(dt.date(year, month, number) if number > 0 else
                                     dt.date(year + (month == 12), month % 12 + 1, 1) + dt.timedelta(days=number))
                    except ValueError:
                        pass
                if not days and not bymonthday:
                    try:
                        found.append(dt.date(year, month, begin.day))
                    except ValueError:
                        pass
                yield sorted(day for day in found if day is not None)
                month += interval
                year, month = year + (month - 1) // 12, (month - 1) % 12 + 1
        else:
            year = begin.year
            while True:
                try:
                    yield [dt.date(year, begin.month, begin.day)]
                except ValueError:
                    yield []
                year += interval

    out, made, turns = [], 0, 0
    for period in periods():
        turns += 1
        if turns > limit:
            break
        for day in period:
            if day < begin:
                continue
            if (until_day and day > until_day) or day > last:
                return out
            made += 1
            if count and made > count:
                return out
            if day >= first:
                out.append(day)
        if period and period[0] > last:
            break
    return out


def read_ical(text, zone, first, last):
    """An iCalendar file's events between two days, its recurrences laid out. -> (entries, rules not read)"""
    events, current = [], None
    for name, params, value in ical_lines(text):
        if name == "BEGIN" and value.upper() == "VEVENT":
            current = {"exdates": [], "props": {}}
        elif name == "END" and value.upper() == "VEVENT":
            if current is not None:
                events.append(current)
            current = None
        elif current is not None:
            if name == "EXDATE":
                for piece in value.split(","):
                    when, _ = ical_when(params, piece, zone)
                    if when:
                        current["exdates"].append(when)
            else:
                current["props"].setdefault(name, (params, value))

    moved = set()  # (uid, the day and time an instance was to fall on): its own entry stands in for it
    for event in events:
        props = event["props"]
        if "RECURRENCE-ID" in props and "UID" in props:
            when, _ = ical_when(*props["RECURRENCE-ID"], zone)
            if when:
                moved.add((props["UID"][1], when))

    out, unread = [], []
    for event in events:
        props = event["props"]
        if "DTSTART" not in props:
            continue
        start, timed = ical_when(*props["DTSTART"], zone)
        if start is None:
            continue
        end = ical_when(*props["DTEND"], zone)[0] if "DTEND" in props else None
        length = (end - start) if end else None
        status = "cancelled" if props.get("STATUS", ({}, ""))[1].upper() == "CANCELLED" else ""
        uid = props.get("UID", ({}, ""))[1]

        def made(when):
            return entry(ical_text(props.get("SUMMARY", ({}, ""))[1]), when, timed,
                         when + length if length else None,
                         venue=ical_text(props.get("LOCATION", ({}, ""))[1]).split(",")[0],
                         url=props.get("URL", ({}, ""))[1], status=status,
                         categories=ical_text(props.get("CATEGORIES", ({}, ""))[1]).split(","))

        rule = props.get("RRULE", ({}, ""))[1]
        if rule and "RECURRENCE-ID" not in props:
            days = expand_rule(rule, start, first, last)
            if days is None:
                unread.append(rule)
                days = [start.date()]
            skipped = {when.date() if not timed else when for when in event["exdates"]}
            for day in days:
                when = dt.datetime.combine(day, start.time())
                if (when if timed else day) in skipped or (uid, when) in moved:
                    continue
                if first <= day <= last:
                    out.append(made(when))
        elif first <= start.date() <= last:
            out.append(made(start))
    return out, unread


# ---------------------------------------------------------------------------------------------------------
# One calendar address, read the one way it can be.
# ---------------------------------------------------------------------------------------------------------

GCAL = re.compile(r"https?://calendar\.google\.com/calendar/(?:u/\d+/)?embed\?[^\"'\s<>]+", re.I)

# A Google Apps Script web app, framed in a room's page: a schedule its owner keeps in a sheet and draws with a
# script (The North End Taphouse's, in an iframe GoDaddy's builder writes into srcdoc, 20 Dec 2026). The
# address answers with a page whose words are in goog.script.init's userHtml, a JavaScript string.
APPS_SCRIPT = re.compile(r"https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec\b", re.I)
JS_ESCAPE = re.compile(r"\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|[\s\S])")
JS_SIMPLE = {"n": "\n", "t": "\t", "r": "\r", "b": "\b", "f": "\f", "v": "\v", "0": "\0"}


def apps_script_html(page):
    """
    The page an Apps Script web app draws, from the page its address answers with: the userHtml of its
    goog.script.init call, a JavaScript string holding JSON. @return: the HTML, or '' where there is none.
    """
    match = re.search(r'goog\.script\.init\("((?:[^"\\]|\\.)*)"', page or "")
    if not match:
        return ""

    def unescape(escape):
        code = escape.group(1)
        if code[0] in "xu" and len(code) > 1:
            return chr(int(code[1:], 16))
        return JS_SIMPLE.get(code, code)
    try:
        data = json.loads(JS_ESCAPE.sub(unescape, match.group(1)))
    except ValueError:
        return ""
    html_text = data.get("userHtml") if isinstance(data, dict) else None
    return html_text if isinstance(html_text, str) else ""


def as_json(fetched):
    try:
        return json.loads(fetched.text)
    except ValueError:
        return None


def read_fed(net, url, feed, pattern, first):
    """
    A room whose calendar page is filled in by a script of its own, from an address on its site: the room's
    pattern laid over what that address gives. @return: as read_calendar's

    Mary Margaret's (St. Pete, 26 Dec 2026) says "Live music" for every night in its page's words, and who is
    playing only in a list its script asks for. The room's page here names that address in a calendar-feed
    block, so calendar= is still the page people read, and each night links there. JSON is written out one
    value to a line first, with its escapes read, so a pattern need not know how the site spaces it. An address
    that gives nothing is said so: the page is not read in its place, since its words are not the nights.
    """
    result = {"reader": "", "feed": feed, "read": "", "entries": [], "notes": []}
    page = net.get(feed)
    if page is None:
        miss = net.missed(feed)
        result["notes"].append("not fetched: %s" % miss["why"] if miss and miss.get("answered") and miss.get("why")
                               else "not fetched")
        return result
    result["read"] = page.fetched
    if page.stale:
        result["notes"].append("an older copy: the newer fetch failed or waited")
    data = as_json(page) if page.text.lstrip()[:1] in ("{", "[") else None
    text = page.text if data is None else json.dumps(data, ensure_ascii=False, indent=0)
    entries, note = read_pattern(text, pattern, first, url)
    if entries:
        result.update(reader="pattern", entries=entries)
    else:
        result["notes"].append(note or "the room's own pattern met nothing in its feed")
    return result


def read_calendar(net, url, zone, first, last, pattern="", feed=""):
    """
    Read one calendar address. @return: dict(reader, feed, read, entries, notes)

    reader is '' when the address gave nothing a machine can read; notes says why, in words. `pattern` is
    the room's own, from its wiki page: where it meets something it is the reader, and where it meets
    nothing (the site has changed its ways) that is said, and the address is read as any other. `feed` is
    the address the room's page here says its calendar is filled in from (read_fed).
    """
    if pattern and re.match(r"^https?://", feed):
        return read_fed(net, url, feed, pattern, first)
    result = {"reader": "", "feed": url, "read": "", "entries": [], "notes": []}
    page = net.get(url)
    if page is None:
        # A site that answered, and said no (robots.txt, or a 4xx for the address itself), is said so with its
        # words: that is settled, and a person may want to know it. "not fetched" alone is the rest: not asked
        # yet, or a failure that may pass, which magenta's calendar wake leaves alone (magent, 20 Dec 2026).
        miss = net.missed(url)
        result["notes"].append("not fetched: %s" % miss["why"] if miss and miss.get("answered") and miss.get("why")
                               else "not fetched")
        return result
    result["read"] = page.fetched
    if page.stale:
        result["notes"].append("an older copy: the newer fetch failed or waited")
    text = page.text
    looks = text.lstrip()[:200]

    def ical(body, feed):
        entries, unread = read_ical(body, zone, first, last)
        result.update(reader="ical", feed=feed, entries=entries)
        if unread:
            result["notes"].append("%d recurrence rules not read, laid down once" % len(unread))
        return result

    if "text/calendar" in page.ctype or looks.startswith("BEGIN:VCALENDAR"):
        return ical(text, url)

    data = as_json(page) if looks[:1] in "{[" else None
    if isinstance(data, dict):
        if "event_groups" in data:
            return _dostuff(net, url, data, zone, last, result)
        if isinstance(data.get("events"), list) and ("rest_url" in data or "total_pages" in data):
            return _tribe(net, url, data, zone, last, result)
        if isinstance(data.get("jams"), list) and "within_miles" in data:
            result.update(reader="grass", entries=read_grass(data, zone))
            return result
        if "upcoming" in data or "items" in data:
            result.update(reader="squarespace", entries=read_squarespace(data, zone, url))
            return result
        result["notes"].append("JSON of no kind this reads")
        return result

    # A schedule framed in the page from an Apps Script web app is read as the page's own words: by the room's
    # pattern, and for its markup, where the page itself gave neither. It is asked for only then, and once.
    frame = APPS_SCRIPT.search(html.unescape(text))
    asked = {}

    def framed():
        if frame and "html" not in asked:
            got = net.get(frame.group(0))
            asked["html"] = apps_script_html(got.text) if got is not None else ""
            asked["read"] = got.fetched if got is not None else ""
            if not asked["html"]:
                result["notes"].append("an Apps Script schedule is framed in the page but did not read")
        return asked.get("html", "")

    if pattern:
        entries, note = read_pattern(text, pattern, first, page.final)
        if entries:
            entries += _pattern_pages(net, page, pattern, first, last, entries, result)
        elif framed():
            entries, note = read_pattern(framed(), pattern, first, page.final)
            if entries:
                result.update(feed=frame.group(0), read=asked["read"])
        if entries:
            result.update(reader="pattern", entries=entries)
            return result
        result["notes"].append(note or "the room's own pattern met nothing on its page")

    # A page for people. Look in it for the feed it is drawn from, in the order the docstring gives.
    # First a ticket seller's listing the page draws itself, TuneHatch's frame or Shotgun's script: what the
    # room's own page shows. Before The Events Calendar, which a room may keep beside it, empty (Dee's).
    unescaped = html.unescape(text)
    hatch = TUNEHATCH.search(url) or TUNEHATCH.search(unescaped)    # the room's calendar= may be the frame itself
    if hatch:
        venue = hatch.group(1).lower()
        endpoint = TUNEHATCH_FEED % (venue, venue, first.isoformat())
        feed = net.get(endpoint)
        data = as_json(feed) if feed is not None else None
        if isinstance(data, dict) and isinstance(data.get("data"), list):
            result["read"] = feed.fetched
            return _tunehatch(net, endpoint, data, zone, last, result)
        result["notes"].append("a TuneHatch calendar is framed in the page but did not read")
    shotgun = SHOTGUN.search(unescaped)
    if shotgun:
        endpoint = SHOTGUN_FEED % shotgun.group(1)
        feed = net.get(endpoint)
        data = as_json(feed) if feed is not None else None
        if isinstance(data, dict) and isinstance(data.get("events"), list):
            result.update(reader="shotgun", feed=endpoint, read=feed.fetched, entries=read_shotgun(data, zone))
            return result
        result["notes"].append("a Shotgun listing is drawn in the page but did not read")

    match = re.search(r"<dostuff-calendar[^>]*\bendpoint\s*=\s*[\"']([^\"']+)[\"']", text, re.I)
    if match:
        endpoint = html.unescape(match.group(1))
        feed = net.get(endpoint)
        data = as_json(feed) if feed is not None else None
        if isinstance(data, dict) and "event_groups" in data:
            result["read"] = feed.fetched
            return _dostuff(net, endpoint, data, zone, last, result)
        result["notes"].append("a DoStuff feed is named but did not read")

    if re.search(r"tribe-events|/wp-json/tribe/|tribe_events", text):
        origin = "{0.scheme}://{0.netloc}".format(urllib.parse.urlparse(page.final))
        endpoint = "%s/wp-json/tribe/events/v1/events?per_page=50&start_date=%s" % (origin, first.isoformat())
        feed = net.get(endpoint)
        data = as_json(feed) if feed is not None else None
        if isinstance(data, dict) and isinstance(data.get("events"), list):
            result["read"] = feed.fetched
            return _tribe(net, endpoint, data, zone, last, result)
        result["notes"].append("The Events Calendar draws this page but its feed did not read")

    link = re.search(r"<link[^>]*type\s*=\s*[\"']text/calendar[\"'][^>]*>", text, re.I)
    href = re.search(r"href\s*=\s*[\"']([^\"']+)[\"']", link.group(0), re.I) if link else None
    embed = GCAL.search(html.unescape(text))
    feeds = []
    if href:
        feeds.append(urllib.parse.urljoin(page.final, html.unescape(href.group(1))).replace("webcal://", "https://"))
    if embed:
        query = urllib.parse.parse_qs(urllib.parse.urlparse(embed.group(0)).query)
        for calendar in query.get("src", []):
            feeds.append("https://calendar.google.com/calendar/ical/%s/public/basic.ics"
                         % urllib.parse.quote(calendar, safe=""))
    if re.search(r"em-events-list|/plugins/events-manager/", text):
        origin = "{0.scheme}://{0.netloc}".format(urllib.parse.urlparse(page.final))
        feeds.append(origin + "/events.ics")  # the Events Manager plugin's own feed, at its standing address
    for feed_url in feeds:
        feed = net.get(feed_url)
        if feed is not None and feed.text.lstrip().startswith("BEGIN:VCALENDAR"):
            result["read"] = feed.fetched
            return ical(feed.text, feed_url)
    if feeds:
        result["notes"].append("a calendar file is named but did not read")

    if "rhpSingleEvent" in text:
        entries = read_rhp(text, first, page.final)
        if entries:
            result.update(reader="rhp", entries=entries)
            return result
        result["notes"].append("a Rockhouse show list is here but gave no shows")

    if "m-date__day" in text and "eventItem" in text:
        entries = read_carbonhouse(text, first, page.final)
        if entries:
            result.update(reader="carbonhouse", entries=entries)
            return result
        result["notes"].append("a carbonhouse event list is here but gave no nights")

    if "squarespace" in text.lower():
        joiner = "&" if "?" in url else "?"
        feed = net.get(url + joiner + "format=json")
        data = as_json(feed) if feed is not None else None
        if isinstance(data, dict):
            entries = read_squarespace(data, zone, page.final)
            if entries:
                result.update(reader="squarespace", feed=feed.url, read=feed.fetched, entries=entries)
                return result

    entries, bad = read_jsonld(text, zone, page.final)
    if not entries and framed():
        entries, bad_framed = read_jsonld(framed(), zone, page.final)
        bad += bad_framed
        if entries:
            result.update(feed=frame.group(0), read=asked["read"])
    if bad:
        result["notes"].append("%d blocks of markup were not JSON" % bad)
    if entries:
        result.update(reader="jsonld", entries=entries)
        return result
    result["notes"].append("nothing here a machine can read")
    return result


def _paged(net, first_url, data, next_url, read, past, result, reader):
    """Follow a feed's pages until its entries pass the last day, the pages run out, or the cap."""
    entries, pages = read(data), 1
    while pages < FEED_PAGES and not past(entries):
        url = next_url(data, pages)
        if not url:
            break
        feed = net.get(url)
        data = as_json(feed) if feed is not None else None
        if not isinstance(data, dict):
            result["notes"].append("page %d of the feed did not read" % (pages + 1))
            break
        more = read(data)
        if not more:
            break
        entries += more
        pages += 1
    result.update(reader=reader, feed=first_url, entries=entries)
    if pages > 1:
        result["notes"].append("%d pages of the feed" % pages)
    return result


def _dostuff(net, endpoint, data, zone, last, result):
    site = dostuff_site(endpoint)

    def next_url(data, pages):
        paging = data.get("paging") or {}
        if pages >= int(paging.get("total_pages") or 1):
            return ""
        joiner = "&" if "?" in endpoint else "?"
        return "%s%spage=%d" % (endpoint, joiner, pages + 1)

    return _paged(net, endpoint, data, next_url, lambda d: read_dostuff(d, zone, site),
                  lambda entries: bool(entries) and entries[-1]["start"].date() > last, result, "dostuff")


def _tribe(net, endpoint, data, zone, last, result):
    return _paged(net, endpoint, data, lambda d, pages: d.get("next_rest_url") or "",
                  lambda d: read_tribe(d, zone),
                  lambda entries: bool(entries) and entries[-1]["start"].date() > last, result, "tribe")



def _tunehatch(net, endpoint, data, zone, last, result):
    def next_url(data, pages):
        paging = data.get("pagination") or {}
        try:
            limit, offset, total = int(paging.get("limit") or 0), int(paging.get("offset") or 0), int(paging.get("total") or 0)
        except (TypeError, ValueError):
            return ""
        if not limit or offset + limit >= total:
            return ""
        return re.sub(r"([?&])offset=\d+", lambda m: "%soffset=%d" % (m.group(1), offset + limit), endpoint, count=1)

    return _paged(net, endpoint, data, next_url, lambda d: read_tunehatch(d, zone),
                  lambda entries: bool(entries) and entries[-1]["start"].date() > last, result, "tunehatch")

# ---------------------------------------------------------------------------------------------------------
# What the wiki itself says: standing nights, and the shows people wrote down.
# ---------------------------------------------------------------------------------------------------------

ORDINALS = {"first": 1, "1st": 1, "second": 2, "2nd": 2, "third": 3, "3rd": 3, "fourth": 4, "4th": 4,
            "last": -1}


def standing_days(weekday, recurrence, first, last):
    """
    The days a standing night falls on, or None where its recurrence says no day.

    'Weekly' (or nothing) is every week. 'First Saturday of the month', '1st and 3rd Tuesdays', 'Last
    Friday' are those weekdays. With no weekday, '1st and 7th of every month' is those dates, whatever day
    they fall on (The Blueberry Patch, asked after by Justin on 1 Jan 2027); a month without a 31st has no
    night for it. Anything else ('Every other week': from which week?) is not laid on the
    calendar; the night still stands in the scene's week.
    """
    words = fold(weekday).rstrip("s")
    if not words:
        return dates_of_the_month(recurrence, first, last)
    if words not in WEEKDAYS:
        return None
    number = WEEKDAYS.index(words)
    text = fold(recurrence)
    if text in ("", "weekly", "every week"):
        day = first + dt.timedelta(days=(number - first.weekday()) % 7)
        days = []
        while day <= last:
            days.append(day)
            day += dt.timedelta(days=7)
        return days
    tokens = text.split()
    nths = [ORDINALS[token] for token in tokens if token in ORDINALS]
    rest = [t for t in tokens if t not in ORDINALS and t.rstrip("s") not in WEEKDAYS
            and t not in ("and", "of", "the", "month", "each", "every", "monthly")]
    if not nths or rest:
        return None
    days, month = [], dt.date(first.year, first.month, 1)
    while month <= last:
        for nth in nths:
            day = nth_weekday(month.year, month.month, number, nth)
            if day and first <= day <= last:
                days.append(day)
        month = dt.date(month.year + (month.month == 12), month.month % 12 + 1, 1)
    return sorted(set(days))


def dates_of_the_month(recurrence, first, last):
    """The days from first to last that '1st and 7th of every month' names; None where it names none, or says more."""
    numbers = []
    for token in fold(recurrence).split():
        if re.fullmatch(r"\d{1,2}(?:st|nd|rd|th)", token) and 1 <= int(token[:-2]) <= 31:
            numbers.append(int(token[:-2]))
        elif token not in ("on", "the", "and", "of", "each", "every", "month", "monthly"):
            return None
    if not numbers:
        return None
    return [day for day in (first + dt.timedelta(days=n) for n in range((last - first).days + 1)) if day.day in numbers]


def wiki_page(title):
    """The address of a page of the wiki."""
    return "https://pickipedia.xyz/wiki/" + urllib.parse.quote(title.replace(" ", "_"), safe="/:,'()!")


def picture_nights(title, picture):
    """
    The nights of a {{Calendar picture}} page, as a calendar's entries, and how many of its lines say no day.

    Some rooms post a month as one picture and nothing else (Ruby's Elixir, Dec 2026). An emergent or a person
    reads it onto a page of the wiki, with the picture beside the words so anyone can check them (Justin,
    #jams-and-events, 29 Dec 2026: "an emergent reads the picture and turns it into metadata, on a pickipedia
    page, with the picture embedded, that a human or dumb can then read and/or verify"). Each {{Calendar night}}
    is a date, the act, its hours, and what the room calls the night, if anything. Each entry links that page.
    """
    out, unread = [], 0
    for night in picture["nights"]:
        act, called = unlink(night.get("act", "")), unlink(night.get("night", ""))
        try:
            day = dt.date.fromisoformat(night.get("date", "").strip())
        except ValueError:
            unread += 1
            continue
        if not act and not called:
            unread += 1
            continue
        begin, finish = [dt.time(*(int(part) for part in clock.split(":"))) if clock else None
                         for clock in (parse_clock(night.get("start", "")), parse_clock(night.get("end", "")))]
        start = dt.datetime.combine(day, begin or dt.time(0))
        end = dt.datetime.combine(day, finish) if begin and finish else None
        if end and end <= start:
            end += dt.timedelta(days=1)
        out.append(entry("%s (%s)" % (act, called) if act and called else act or called, start, begin is not None,
                         end, url=wiki_page(title), artists=[act]))
    return out, unread


def picture_gone(address, page):
    """Whether a picture's address is nowhere in a page's source. A site may write it whole, by its path, or in JSON."""
    path = urllib.parse.urlparse(address).path
    return len(path) > 1 and path not in html.unescape(page.text).replace("\\/", "/")


def displaced(name, start, day, lines, room=""):
    """
    Whether a room's own calendar has something else on in a standing night's place. @return: (what it has on
    that day, the day it names the night), or ("", None)

    The Ale and The Witch, 30 Dec 2026: its calendar has a New Year's Eve Eve concert at half past seven, the
    Wednesday jam's page laid the jam at seven, and the scene's page said both (Justin, #jams-and-events, 24 Dec
    2026: the concert "is happening instead"). Hours do not settle it. The jam and the concert overlap, and the
    Station Inn's Sunday gospel show, off on 27 Dec, overlaps nothing. What settles it is that the calendar is
    one that names this night, on its own weekday and at its hour (or with no hour), on another date, and on
    this date lists something and not this. A calendar that never names the night says nothing about it: many
    leave their jams off. Nor does a day it lists nothing for.
    """
    here = [title for when, _, title in lines if when == day]
    if not here or any(alike(name, title, room) for title in here):
        return "", None
    usual = [when for when, hour, title in lines if when != day and when.weekday() == day.weekday()
             and (not hour or not start or hour == start) and alike(name, title, room)]
    return (here[0], min(usual, key=lambda when: (abs(when - day), when))) if usual else ("", None)


def block_time(block, head, zone):
    """A block's local time by the newest block's: twelve seconds a block. Good to minutes over days."""
    stamp = dt.datetime(1970, 1, 1) + dt.timedelta(seconds=head["timestamp"] + (block - head["number"]) * 12)
    return to_local(stamp, zone)


# ---------------------------------------------------------------------------------------------------------
# The build: a scene's file from the wiki's pages and the kept calendars.
# ---------------------------------------------------------------------------------------------------------

def slug(title):
    return fold(title).replace(" ", "-")


def namer(scene, wiki):
    """
    How a scene reads the scene a page names: as itself, where the spelling is its own page, a redirect to
    it, or one its own page says it is also called; as written, otherwise.
    """
    leads_to = wiki.get("leads_to", {})
    also = {fold(name) for name in wiki["scenes"][scene].get("also") or []}

    def scene_of(written):
        name = unlink(written)
        return scene if fold(name) in also and name else leads_to.get(name, name)
    return scene_of


def rooms_of(scene, wiki):
    """The rooms whose pages say this scene."""
    scene_of = namer(scene, wiki)
    return {title: page for title, page in wiki["venues"].items()
            if scene_of(page["params"].get("scene", "")) == scene}


def clock_of(scene, wiki):
    """A scene's clock, as its page names it: (zone, ''), or ('', why nothing can be laid on a calendar)."""
    zone = wiki["scenes"][scene]["params"].get("timezone", "").strip()
    if not zone:
        return "", "no timezone= on the scene's page: nothing is laid on a calendar"
    try:
        utc_offset(zone, dt.datetime(2026, 1, 1))
    except UnknownZone:
        return "", "timezone=%s is not a clock this knows" % zone
    return zone, ""


def point_of(scene, wiki):
    """
    Where a scene's weather is asked for: its page's lat= and lon=, in decimal degrees, as a room's are
    (Template:Venue). @return: ("27.7676", "-82.6403"), four places at most, or None where the page gives
    no point, or one that is not on the earth.
    """
    params = wiki["scenes"][scene]["params"]
    try:
        lat, lon = float(params.get("lat", "")), float(params.get("lon", ""))
    except ValueError:
        return None
    if not (-90 <= lat <= 90 and -180 <= lon <= 180) or lat != lat or lon != lon:
        return None
    return ("%.4f" % lat).rstrip("0").rstrip("."), ("%.4f" % lon).rstrip("0").rstrip(".")


def weather_url(scene, wiki):
    point = point_of(scene, wiki)
    return WEATHER_URL % point if point else ""


def read_weather(fetched, zone, read):
    """
    The forecast the NWS's page gave, as a scene's file keeps it, or None. `read` is when the wiki was read
    (the build's clock): a copy fetched more than WEATHER_KEPT hours before it is too old to show.

    Each period is [its name as the NWS gives it ("Tonight", "Sunday", "Christmas Day"), its start in the
    scene's own time ("2026-12-19 20"), daytime (1) or night (0), the high or the low, the weather in a
    few words, the forecast in a sentence, the NWS's own icon's name (its picture is not drawn: no reader
    is sent to another's server for one), the chance of rain or snow in percent or None]. Hazards are the
    NWS's own statements in force, each [its name, its page]. Nothing is reckoned: it is copied.
    """
    if fetched is None or not zone:
        return None
    try:
        age = (dt.datetime.strptime(read, "%Y-%m-%dT%H:%M:%SZ")
               - dt.datetime.strptime(fetched.fetched, "%Y-%m-%dT%H:%M:%SZ")).total_seconds()
        data = json.loads(fetched.body.decode("utf-8", "replace"))
        time_, said = data["time"], data["data"]
        names, starts = time_["startPeriodName"], time_["startValidTime"]
    except (ValueError, KeyError, TypeError, AttributeError):
        return None
    if age > WEATHER_KEPT * 3600 or not isinstance(names, list) or not isinstance(starts, list):
        return None

    def at(key, index):
        values = said.get(key) if isinstance(said, dict) else None
        value = values[index] if isinstance(values, list) and index < len(values) else None
        return value if isinstance(value, str) else None

    periods = []
    for index, (name, start) in enumerate(zip(names, starts)):
        when, _ = parse_iso(start if isinstance(start, str) else "", zone)
        if when is None or not isinstance(name, str):
            continue
        labels = time_.get("tempLabel") or []
        label = labels[index] if index < len(labels) else ""
        # The icon's name: "nbkn" of .../newimages/medium/nbkn.png, "novc then nshra" of a DualImage.php?i=&j=,
        # the NWS's picture of a period that turns.
        link = at("iconLink", index) or ""
        halves = [urllib.parse.parse_qs(urllib.parse.urlparse(link).query).get(key, [""])[0] for key in ("i", "j")]
        icon = " then ".join(h for h in halves if re.fullmatch(r"[a-z_]+", h)) if "DualImage" in link else \
            (re.search(r"/([a-z_]+)\d*\.png$", link) or [None, ""])[1]
        pops = said.get("pop") if isinstance(said, dict) else None
        pop = str(pops[index]) if isinstance(pops, list) and index < len(pops) and pops[index] is not None else ""
        periods.append([clean(name, 40), when.strftime("%Y-%m-%d %H"), 0 if label == "Low" else 1,
                        clean(at("temperature", index) or "", 4), clean(at("weather", index) or "", 80),
                        clean(at("text", index) or "", 400), icon,
                        int(pop) if pop.isdigit() else None])
    if not periods:
        return None
    hazards = []
    for index, name in enumerate(said.get("hazard") or []):
        if isinstance(name, str) and clean(name):
            hazards.append([clean(name, 80), html.unescape(at("hazardUrl", index) or "")])
    issued, _ = parse_iso(data.get("creationDate") if isinstance(data.get("creationDate"), str) else "", zone)
    location = data.get("location") if isinstance(data.get("location"), dict) else {}
    return {"issued": issued.strftime("%Y-%m-%d %H:%M") if issued else "",
            "office": clean(data.get("productionCenter") or "", 60) if isinstance(data.get("productionCenter"), str) else "",
            "where": clean(location.get("areaDescription") or "", 80) if isinstance(location.get("areaDescription"), str) else "",
            "periods": periods, "hazards": hazards}


def night_of(when):
    """The night a moment is in, by the clock it is given in: the day it was three hours before."""
    return (when - dt.timedelta(hours=NIGHT_ENDS)).date()


def today_in(scene, wiki):
    """
    The day it is in a scene, at the hour the wiki was read: the night it is, which lasts until three in
    the morning. The scene's page says so of itself ("Tonight" lasts until three: a show that started at
    ten is still tonight at one), and a file is that page's whole knowledge of the night.

    Until 19 Dec 2026 this day turned at midnight. So the first file built after midnight began with the
    new day, the nights of the day before were gone from it, and the page, still on the night before
    until three, said nothing was on.
    """
    zone = wiki["scenes"][scene]["params"].get("timezone", "").strip()
    now = dt.datetime.strptime(wiki["read"], "%Y-%m-%dT%H:%M:%SZ")
    try:
        if zone:
            return night_of(to_local(now, zone))
    except UnknownZone:
        pass
    return now.date()   # no clock, no night: nothing of such a scene's is laid on a day


def wanted_of(scene, wiki, venues, log):
    """
    The calendars a scene wants read: each room's own, then the scene's listings. Each is (the page that
    names it, its address, the room whose own calendar it is or '', rules, only rooms with pages).
    """
    wanted = [(title, venues[title]["params"].get("calendar", "").strip(), title, [], False)
              for title in sorted(venues) if venues[title]["params"].get("calendar", "").strip()]
    for line in wiki["scenes"][scene].get("sources", []):
        address, _, rest = line.strip().partition(" ")
        if rest.strip() and fold(rest) != "rooms with pages only":
            log.append("%s: words after a listing's address not understood: %s" % (scene, rest.strip()))
        wanted.append((scene, address, "", wiki["scenes"][scene].get("rules") or [],
                       fold(rest) == "rooms with pages only"))
    return wanted


def fetch(wiki, net, today=None, days=14, only=None):
    """
    Ask for every calendar the scenes want read, until the seconds are spent: the ones never asked first,
    then the ones asked longest ago, whichever scene they are in. So a room just given a calendar is read
    by the next run, and no scene waits behind the whole of another's list. What comes back is kept by the
    net; the build reads it from there. @return: how many calendars are wanted
    """
    jobs = []
    for scene in sorted(wiki["scenes"]):
        if only and scene not in only:
            continue
        zone, _ = clock_of(scene, wiki)
        if not zone:
            continue
        first = today or today_in(scene, wiki)
        venues = rooms_of(scene, wiki)
        for _, address, own, _, _ in wanted_of(scene, wiki, venues, []):
            if re.match(r"^https?://", address):
                pattern, feed = (venues[own].get("pattern", ""), venues[own].get("feed", "")) if own else ("", "")
                jobs.append((net.asked_at(feed if pattern and feed else address), scene, address, zone, first,
                             pattern, feed))
    jobs.sort(key=lambda job: job[:3])
    # The weather first: one address a scene, asked once an hour, and a forecast is worth least when late.
    for scene in sorted(wiki["scenes"]):
        if (not only or scene in only) and weather_url(scene, wiki) and not net.spent():
            net.get(weather_url(scene, wiki), WEATHER_FRESH * 3600)
    for _, _, address, zone, first, pattern, feed in jobs:
        if net.spent():
            break
        read_calendar(net, address, zone, first, first + dt.timedelta(days=days - 1), pattern, feed)
    return len(jobs)


def stays(before, scene, rows, sources, listed, zone, tonight):
    """
    The nights of a scene's last whole file that stay in the next one though their calendars no longer
    list them. @return: rows, as build_scene makes them

    A room's site may take a night off its calendar once it has begun (Jannus Live's, Bayboro Brewing's
    and Skinny Dennis's did, 18 Dec 2026), and most calendars drop a day when it is over, at midnight,
    while a scene's night runs until three. Read again then, such a calendar gives the file nothing for
    a band that is still playing. So a night of the last file stays when all of this is so:

    - it was a calendar's line with no page of the wiki's for it (a night with a page is laid from its
      page, whatever a calendar says);
    - that calendar is still one the scene wants, and it answered;
    - its answer no longer lists the night: not left out by a rule, or because the room's own calendar
      stands over a listing's, but gone;
    - the night had begun when the calendar answered: its hour was past or, where no hour was said, its
      day was;
    - it began in the night it still is, so it stays until three in the morning and no longer;
    - and no other line of this file is the same night.

    A night gone from its calendar at a reading made before it began goes from the file, as it always
    did: that is a cancellation, or a change. What this cannot tell apart is a night taken off its
    calendar in the hours before it began, after the last reading that listed it (a calendar is read
    every six hours): by the time it is read again the night has begun, and it stays until three.

    Nothing is worked out about a night here. It is the line its calendar gave, kept a few hours longer.
    """
    kept = []
    if not zone or not isinstance(before, dict) or before.get("scene") != scene:
        return kept
    cols, sources_then = before.get("cols") or [], before.get("sources") or []
    now_at = {(source["page"], source["url"]): index for index, source in enumerate(sources)}
    for event in before.get("events") or []:
        old = dict(zip(cols, event))
        try:
            source = sources_then[old["src"]] if old["src"] >= 0 else None
            day = dt.date.fromisoformat(old["date"])
            began = dt.datetime.combine(day, dt.time(*(int(part) for part in old["start"].split(":")))) \
                if old["start"] else None
            title, written = old["title"], old["venue"]
            page = written if old["venue_page"] == "=" else old["venue_page"]
        except (KeyError, IndexError, TypeError, ValueError, AttributeError):
            continue
        if old.get("page") or not isinstance(source, dict):
            continue
        index = now_at.get((source.get("page"), source.get("url")))
        if index is None or not sources[index]["read"]:
            continue
        if (night_of(began) if began else day) != tonight:
            continue
        answered = to_local(dt.datetime.strptime(sources[index]["read"], "%Y-%m-%dT%H:%M:%SZ"), zone)
        if answered < (began or dt.datetime.combine(day + dt.timedelta(days=1), dt.time())):
            continue
        room = page or fold(written)

        def same(date, start, name, there):
            return (date, start, there) == (old["date"], old["start"], room) \
                and (fold(name) == fold(title) or alike(name, title, "%s %s" % (room, written)))

        if any(same(*line) for line in listed.get(index, ())):
            continue
        if any(same(row["date"], row["start"], row["title"], row["venue_page"] or fold(row["venue"])) for row in rows):
            continue
        link = old.get("url") or ""
        kept.append({"date": old["date"], "start": old["start"], "end": old.get("end") or "", "title": title,
                     "venue": written, "venue_page": page,
                     "url": (source.get("base") or "") + link if link.startswith("/") else link,
                     "price": old.get("price") or "", "kind": old.get("kind") or "show",
                     "status": old.get("status") or "", "src": index, "known": list(old.get("known") or []),
                     "page": ""})
    return kept


def faces_of(rows, wiki, graph):
    """
    Who the nights' own names are, for the page to show them (Justin, #jams-and-events, 20 Dec 2026: "If
    tonight's and tomorrow night's bands have pictures or bacon graphs, or if their members do, let's show
    those"). {name: {...}} for each band or picker a night names (its `known`), and each member of such a
    band: "image", the picture its page gives; "page", 1 where it has a picker's page (whose card the wiki
    draws, where the connectome has one); "graph", 1 where the big graph has them (`graph`, the names in
    assets/connectome/graph.json); "members", a band's, from its page. A key is left out where it would be
    empty, and a name with nothing to show is left out.
    """
    bands, pickers = wiki.get("bands") or {}, wiki.get("pickers") or {}
    faces = {}

    def face(name, members=None):
        if name in faces:
            return
        said = {}
        if (bands.get(name) or pickers.get(name) or {}).get("image"):
            said["image"] = (bands.get(name) or pickers.get(name))["image"]
        if name in pickers:
            said["page"] = 1
        if name in graph:
            said["graph"] = 1
        if members:
            said["members"] = members
        if said:
            faces[name] = said

    for row in rows:
        for name in row["known"]:
            members = (bands.get(name) or {}).get("members") or []
            face(name, members)
            for member in members:
                face(member)
    for name in list(faces):  # a band whose members have nothing to show is still its name and no more
        if set(faces[name]) == {"members"} and not any(member in faces for member in faces[name]["members"]):
            del faces[name]
    return faces


def build_scene(scene, wiki, net, today, days, before=None, graph=None):
    """
    One scene's data, as the dict its file holds, and the lines its log wants. `before` is the scene's
    last whole file, where there is one: a night of it that had begun stays through that night (stays).
    `graph` is who the connectome's big graph has, with their pieces there (graph_people): for faces_of, and
    for the pickers' order and their tallies.
    """
    graph = graph or {}
    zone, no_clock = clock_of(scene, wiki)
    log = []
    first, last = today, today + dt.timedelta(days=days - 1)
    leads_to = wiki.get("leads_to", {})
    scene_of = namer(scene, wiki)
    venues = rooms_of(scene, wiki)
    by_name = {}
    for title, page in venues.items():
        by_name[fold(title)] = title
        if page["params"].get("name"):
            by_name.setdefault(fold(page["params"]["name"]), title)
    for source, target in wiki.get("venue_redirects", {}).items():
        if target in venues:
            by_name.setdefault(fold(source), target)
    for title in sorted(venues):
        for other in venues[title].get("also") or []:
            by_name.setdefault(fold(other), title)
    by_street = {}     # (a street address, its town): the one room that has it, or "" where two do
    for title in sorted(venues):
        at = (street_of(venues[title]["params"].get("address", "")), fold(venues[title]["params"].get("city", "")))
        if all(at):
            by_street[at] = "" if at in by_street else title

    sources, rows, unplaced = [], [], {}
    listed = {}        # a calendar's place in sources: every line it lists in these days, kept or not (stays)
    own_read = set()   # rooms whose own calendar was read: a listing's lines for them are left out
    shut = {}          # (room, day): what the room's own calendar says of a day it is closed
    own_lines = {}     # room: every line its own calendar gave, whatever its rules keep: (day, hour or "", title)

    def rules_of(page):
        return [tuple(rule) for rule in (venues[page].get("rules") or [])] if page in venues else []

    def place(written, own):
        """The page a night is at: a room's own calendar is that room's; a listing's names its room, and
        the name leads to a page only when a page or a redirect has exactly those letters."""
        return own or by_name.get(fold(written), "")

    def take(entries, index, own, rules, kind="show", known_only=False):
        kept = 0
        for item in entries:
            day = item["start"].date()
            if not first <= day <= last:
                continue
            page = place(item["venue"], own) or by_street.get((item.get("street"), fold(item.get("town") or "")), "")
            listed.setdefault(index, []).append((day.isoformat(),
                                                 item["start"].strftime("%H:%M") if item["timed"] else "",
                                                 item["title"], page or fold(item["venue"])))
            if not own and page in own_read:
                continue  # the room keeps its own calendar, and that was read: its own word stands
            if known_only and not page:
                continue  # a wider listing: only the scene's own rooms are taken from it
            if own and " closed " in " %s " % fold(item["title"]):
                shut.setdefault((own, day), item["title"])   # its own word for that day, whatever its rules keep
            if not keeps(rules + rules_of(page), item["title"], item["categories"]):
                continue
            written = (venues[own]["params"].get("name") or own) if own else item["venue"]
            if not page and item.get("town"):
                written = "%s, %s" % (written, item["town"])   # a room with no page here may be a town or two away
            if not page and written:
                unplaced[written] = unplaced.get(written, 0) + 1
            rows.append({"date": day.isoformat(), "start": item["start"].strftime("%H:%M") if item["timed"] else "",
                         "end": item["end"].strftime("%H:%M")
                         if item["end"] and item["timed"] and item["end"] != item["start"] else "",
                         "title": item["title"], "venue": written, "venue_page": page, "url": item["url"],
                         "price": item["price"], "kind": item.get("kind") or (kind_of(item["title"]) if kind == "show" else kind),
                         "status": item["status"], "src": index,
                         "known": known_in(item["title"], item["artists"], wiki.get("names", {})), "page": ""})
            kept += 1
        return kept

    if no_clock:
        log.append(no_clock)

    readers = {}
    pictured = {}      # room: (title, the picture's address, its last night) of each picture of its calendar
    for title in sorted(wiki.get("pictures") or {}) if zone else ():
        picture = wiki["pictures"][title]
        written = unlink(picture["params"].get("venue", ""))
        room = leads_to.get(written, written)
        room = room if room in venues else by_name.get(fold(room), "")
        if not room:
            continue
        # The room's own words, read off a picture: they count as its own calendar's do.
        entries, unread = picture_nights(title, picture)
        if unread:
            log.append("%s: %d lines give no day or no act" % (title, unread))
        index = len(sources)
        kept = take(entries, index, room, [])
        sources.append({"page": room, "url": wiki_page(title), "feed": wiki_page(title), "reader": "picture", "read": "",
                        "found": len(entries), "kept": kept, "notes": ""})
        if entries:
            readers[room] = "picture"
            own_read.add(room)
            own_lines.setdefault(room, []).extend(
                (item["start"].date(), item["start"].strftime("%H:%M") if item["timed"] else "", item["title"])
                for item in entries)
            pictured.setdefault(room, []).append((title, picture["params"].get("picture", "").strip(),
                                                  max(item["start"].date() for item in entries)))
    if zone:
        for name, address, own, rules, known_only in wanted_of(scene, wiki, venues, log):
            if not re.match(r"^https?://", address):
                log.append("%s: calendar is not a web address" % name)
                continue
            got = read_calendar(net, address, zone, first, last, venues[own].get("pattern", "") if own else "",
                                venues[own].get("feed", "") if own else "")
            index = len(sources)
            kept = take(got["entries"], index, own, [tuple(rule) for rule in rules],
                        known_only=known_only) if got["reader"] else 0
            if got["reader"] and not got["entries"] and not got["notes"]:
                got["notes"].append("it was read, and lists nothing")
            if own in pictured and got["read"] and not venues[own].get("feed"):
                # A picture that has left the room's page, or run out, wants the next one read. Its nights stay:
                # a room swaps December's for January's with December not over. These words are what wakes a
                # reader (magenta's services/scene_calendars.py), where the calendar itself gives nothing.
                title, picture_at, until = max(pictured[own], key=lambda one: (one[2], one[0]))
                page = net.get(address)
                if picture_at and page is not None and picture_gone(picture_at, page):
                    got["notes"].append("the picture read on %s is gone from its page: read the new one" % title)
                elif until < first:
                    got["notes"].append("the picture read on %s has run out: read the next one" % title)
            sources.append({"page": name, "url": address, "feed": got["feed"], "reader": got["reader"],
                            "read": got["read"], "found": len(got["entries"]), "kept": kept,
                            "notes": "; ".join(got["notes"])})
            if own:
                readers[own] = got["reader"] if got["entries"] else readers.get(own) or got["reader"]
                if got["reader"] and got["entries"]:
                    own_read.add(own)
                    own_lines.setdefault(own, []).extend(
                        (item["start"].date(), item["start"].strftime("%H:%M") if item["timed"] else "", item["title"])
                        for item in got["entries"])
            for strange in venues.get(own, {}).get("strange_rules", []) if own else []:
                log.append("%s: a calendar rule not understood: %s" % (own, strange))
        for strange in wiki["scenes"][scene].get("strange_rules", []):
            log.append("%s: a calendar rule not understood: %s" % (scene, strange))

    # Standing nights, from their own pages.
    standing, moved = [], []
    for title in sorted(wiki["recurring"]):
        page = wiki["recurring"][title]["params"]
        room = leads_to.get(unlink(page.get("venue", "")), unlink(page.get("venue", "")))
        if room not in venues:
            # A standing night's page may write its room as a listing would ("Asheville Music Hall (The One
            # Stop)"): the name leads to the room the same way, by a page, a redirect or an also-called line.
            room = by_name.get(fold(room), room)
        if scene_of(page.get("scene", "")) != scene and room not in venues:
            continue
        number = WEEKDAYS.index(fold(page.get("weekday", "")).rstrip("s")) \
            if fold(page.get("weekday", "")).rstrip("s") in WEEKDAYS else -1
        when = standing_days(page.get("weekday", ""), page.get("recurrence", ""), first, last) if zone else None
        kind = fold(page.get("type", "") or "recurring")
        standing.append({"page": title, "name": page.get("name") or title, "type": page.get("type", ""),
                         "weekday": page.get("weekday", ""), "wd": number,
                         "start": parse_clock(page.get("start", "")), "end": parse_clock(page.get("end", "")),
                         "recurrence": page.get("recurrence", "") or "Weekly",
                         "venue": unlink(page.get("venue", "")) or page.get("location", ""),
                         "venue_page": room if room in wiki["venues"] else "",
                         "genre": ", ".join(page[key] for key in ("genre", "genre2", "genre3") if page.get(key)),
                         "admission": page.get("admission", ""), "host": page.get("host", ""),
                         "placed": when is not None, "proposed": bool(wiki["recurring"][title].get("proposed"))})
        for day in when or []:
            if (room, day) in shut:
                # A standing night is laid on every day its page says. Its room's own calendar, read, knows
                # better about one day: where that says the room is closed, the night is left off that day.
                log.append("%s is left off %s: %s's own calendar says \"%s\"" % (title, day.isoformat(), room,
                                                                                 clean(shut[(room, day)], 60)))
                continue
            words = "%s %s" % (room, unlink(page.get("venue", "")))
            instead, usual = displaced(page.get("name") or title, parse_clock(page.get("start", "")), day,
                                       own_lines.get(room, ()), words)
            if instead:
                log.append("%s is left off %s: %s's own calendar has \"%s\" that day and not this, which it names on %s"
                           % (title, day.isoformat(), room, clean(instead, 60), usual.isoformat()))
                moved.append((title, page.get("name") or title, kind, room, day, words))
                continue
            rows.append({"date": day.isoformat(), "start": parse_clock(page.get("start", "")),
                         "end": parse_clock(page.get("end", "")), "title": page.get("name") or title,
                         "venue": unlink(page.get("venue", "")) or page.get("location", ""),
                         "venue_page": room if room in wiki["venues"] else "", "url": "",
                         "price": page.get("admission", ""), "kind": kind, "status": "", "src": -1,
                         "known": [], "page": title})
    standing.sort(key=lambda night: (night["wd"] if night["wd"] >= 0 else 9, night["start"] or "99", night["page"]))

    # Shows people wrote down, placed by their block.
    head = wiki.get("head")
    for title in sorted(wiki["shows"]):
        page = wiki["shows"][title]["params"]
        room = leads_to.get(unlink(page.get("venue", "")), unlink(page.get("venue", "")))
        if room not in venues:
            room = by_name.get(fold(room), room)
        if room not in venues or not zone:
            continue
        if not head or not str(page.get("blockheight", "")).strip().isdigit():
            continue
        when = block_time(int(page["blockheight"]), head, zone)
        if not first <= when.date() <= last:
            continue
        clock = parse_clock(page.get("show_time", "")) or when.strftime("%H:%M")
        rows.append({"date": when.date().isoformat(), "start": clock, "end": "",
                     "title": unlink(page.get("artists", "")) or title, "venue": room, "venue_page": room,
                     "url": page.get("tickets", ""), "price": ("$" + page["price"]) if page.get("price") else "",
                     "kind": "show", "status": "", "src": -1,
                     "known": known_in(unlink(page.get("artists", "")), [], wiki.get("names", {})), "page": title})

    # The same night from two places is one row. A page a person wrote stands over a calendar's line, and a
    # room's own calendar over a listing's. Two lines are the same night when they share day, room, hour
    # and title. And a standing night or a show page takes one calendar line as its own: one at its room,
    # on its day, at its hour or with no hour said, and named alike (alike). A line at its hour under
    # another name is another night, and stays a row of its own: until 19 Dec 2026 the page's row took
    # that line whatever it was called, and the Station Inn's Monday residency wore the link of the
    # songwriters' night its calendar had on in its place. (A room with two stages keeps both of its eight
    # o'clocks.)
    def rank(row):
        if row["page"]:
            return 0
        return 1 if row["src"] >= 0 and sources[row["src"]]["page"] != scene else 2

    def same_jam(row):
        """The standing night a jam of Grass's directory is: a page's own, on that day at that hour, in that room.
        Its name says little ("Oskar Blues"), so it is not asked. A standing night may be written at a room with no
        page here ("Trailside Brewery (Lennox Station)"); then the room's name must begin with the
        same word as the directory's name for the room or the jam."""
        if row["src"] < 0 or sources[row["src"]]["reader"] != "grass":
            return None
        for written in kept:
            if not written["page"] or (written["date"], written["start"]) != (row["date"], row["start"]):
                continue
            if row["venue_page"] or written["venue_page"]:
                if row["venue_page"] == written["venue_page"]:
                    return written
            elif fold(written["venue"]).split()[:1] in (fold(row["venue"]).split()[:1], fold(row["title"]).split()[:1]):
                return written
        return None

    by_title, by_day, kept = {}, {}, []
    for row in sorted(rows, key=lambda r: (rank(r), r["date"], r["start"], fold(r["title"]), fold(r["venue"]), r["src"])):
        room = row["venue_page"] or fold(row["venue"])
        title_key = (row["date"], room, row["start"], fold(row["title"]))
        same = (by_title.get(title_key) if room else None) or same_jam(row)
        if same is None and row["venue_page"] and not row["page"]:
            for written in by_day.get((row["date"], room), []):
                if not written.get("took") and (not row["start"] or not written["start"] or row["start"] == written["start"]) \
                        and alike(written["title"], row["title"], "%s %s %s" % (room, row["venue"], written["venue"])):
                    same = written
                    same["took"] = True
                    break
        if same is None:
            kept.append(row)
            by_title.setdefault(title_key, row)
            if row["page"] and row["venue_page"]:
                by_day.setdefault((row["date"], room), []).append(row)
            continue
        for field in ("start", "url", "price", "end", "status"):
            same[field] = same[field] or row[field]
        if same["kind"] == "show" and row["kind"] != "show":
            same["kind"] = row["kind"]
        same["page"] = same["page"] or row["page"]
        same["known"] = sorted(set(same["known"]) | set(row["known"]))

    # A night left off its day may be on another day of that week, and its room's calendar says so ("Special
    # year end edition of Witchgrass Wednesday on a Tuesday"). That line is the night, moved: it keeps the
    # calendar's own words, and leads to the night's page.
    for title, name, kind, room, day, words in moved:
        monday = day - dt.timedelta(days=day.weekday())
        week = {(monday + dt.timedelta(days=number)).isoformat() for number in range(7)}
        for row in kept:
            if row["venue_page"] == room and row["date"] in week and not row["page"] and alike(name, row["title"], words):
                row["page"] = title
                if row["kind"] == "show":
                    row["kind"] = kind

    def order(row):
        return (row["date"], row["start"] or "99:99", fold(row["title"]), fold(row["venue"]), row["src"])

    # A jam of the directory's at a room whose own page here has a jam that weekday, in other weeks or at another hour
    # ("Third Thursday", read off the room's own site, where the directory says every Thursday): the page is believed.
    def page_says_otherwise(row):
        if row["src"] < 0 or sources[row["src"]]["reader"] != "grass" or not row["venue_page"] or row["page"]:
            return None
        weekday = dt.date.fromisoformat(row["date"]).weekday()
        return next((night for night in standing if night["placed"] and fold(night["type"]) == "jam"
                     and night["venue_page"] == row["venue_page"] and night["wd"] == weekday), None)

    for row in list(kept):
        night = page_says_otherwise(row)
        if night:
            kept.remove(row)
            log.append("%s is left off %s: %s says %s" % (clean(row["title"], 60), row["date"], night["page"],
                                                         clean(night["recurrence"], 60)))

    rows = sorted(kept, key=order)

    # A night that had begun when its calendar was read again, and is gone from it, stays through that night.
    stayed = stays(before, scene, rows, sources, listed, zone, first)
    for row in stayed:
        if not row["venue_page"] and row["venue"]:
            unplaced[row["venue"]] = unplaced.get(row["venue"], 0) + 1
        log.append("%s, %s%s, stays through the night: it had begun when the calendar on %s was read again, and is "
                   "gone from it" % (clean(row["title"], 60), row["date"], " " + row["start"] if row["start"] else "",
                                     sources[row["src"]]["page"]))
    for index in sorted({row["src"] for row in stayed}):
        count = sum(1 for row in stayed if row["src"] == index)
        note = "%d night%s that had begun %s from the reading before" % (
            count, "" if count == 1 else "s", "stays" if count == 1 else "stay")
        sources[index]["notes"] = "; ".join(part for part in (sources[index]["notes"], note) if part)
    rows = sorted(rows + stayed, key=order)

    counts = {}
    for row in rows:
        if row["venue_page"]:
            counts[row["venue_page"]] = counts.get(row["venue_page"], 0) + 1

    def base_of(index):
        if index < 0:
            return ""
        parts = urllib.parse.urlparse(sources[index].get("base_from") or sources[index]["feed"])
        return parts.scheme + "://" + parts.netloc

    for source in sources:
        if source["reader"] == "dostuff":
            source["base_from"] = dostuff_site(source["feed"])
    events = []
    for row in rows:
        base = base_of(row["src"])
        link = row["url"]
        if base and link.startswith(base + "/"):
            link = link[len(base):]
        short = dict(row, url=link, kind="" if row["kind"] == "show" else row["kind"],
                     venue_page="=" if row["venue_page"] and row["venue_page"] == row["venue"] else row["venue_page"])
        events.append([short[col] for col in EVENT_COLS])
    for index, source in enumerate(sources):
        source["base"] = base_of(index)
        source.pop("base_from", None)

    venue_list = []
    for title in sorted(venues, key=lambda t: (-counts.get(t, 0), fold(t))):
        page = venues[title]["params"]
        venue_list.append({"page": title, "name": page.get("name") or title, "type": page.get("type", ""),
                           "address": page.get("address", ""), "city": page.get("city", ""),
                           "phone": page.get("phone", ""), "website": page.get("website", ""),
                           "calendar": page.get("calendar", ""), "reader": readers.get(title, ""),
                           "count": counts.get(title, 0), "proposed": bool(venues[title].get("proposed"))})

    festivals = []
    for title in sorted(wiki["festivals"]):
        page = wiki["festivals"][title]["params"]
        room = leads_to.get(unlink(page.get("venue", "")), unlink(page.get("venue", "")))
        if scene_of(page.get("scene", "")) != scene and room not in venues:
            continue
        editions = []
        for name in sorted(wiki["editions"]):
            edition = wiki["editions"][name]["params"]
            if leads_to.get(unlink(edition.get("festival", "")), unlink(edition.get("festival", ""))) != title:
                continue
            start, _ = parse_iso(edition.get("start", ""), zone or "UTC")
            end, _ = parse_iso(edition.get("end", ""), zone or "UTC")
            if start and (end or start).date() >= first:
                editions.append({"page": name, "start": start.date().isoformat(),
                                 "end": (end or start).date().isoformat()})
        festivals.append({"page": title, "name": page.get("name") or title, "month": page.get("month", ""),
                          "venue": unlink(page.get("venue", "")) or page.get("location", ""),
                          "city": page.get("city", ""), "website": page.get("website", ""),
                          "editions": editions, "proposed": bool(wiki["festivals"][title].get("proposed"))})

    pickers = ranked((title for title, picker in wiki["pickers"].items()
                      if picker["scene"] and scene_of(picker["scene"]) == scene), graph)
    leads = [{"page": title, "name": page["params"].get("name") or title, "url": page["params"].get("url", "")}
             for title, page in sorted(wiki.get("leads", {}).items())
             if scene_of(page["params"].get("scene", "")) == scene and page["params"].get("state", "new") == "new"]

    for name, count in sorted(unplaced.items()):
        log.append("no page or redirect is titled '%s' (%d nights)" % (name, count))
    data = {
        "v": 1, "scene": scene, "tz": zone,
        "meta": {"read": wiki["read"], "block": head["number"] if head else None,
                 "from": first.isoformat(), "days": days},
        "cols": EVENT_COLS, "events": events,
        "sources": [{key: source[key] for key in ("page", "url", "feed", "base", "reader", "read", "found",
                                                  "kept", "notes")} for source in sources],
        "venues": venue_list, "standing": standing, "festivals": festivals, "pickers": pickers,
        "leads": leads, "unplaced": [{"name": name, "nights": count} for name, count in sorted(unplaced.items())],
        "faces": faces_of(rows, wiki, graph),
        "tallies": {name: graph[name] for name in pickers if graph.get(name)},
        "weather": read_weather(net.cached(weather_url(scene, wiki)), zone, wiki["read"])
        if weather_url(scene, wiki) else None,
    }
    if data["weather"]:
        data["weather"]["page"] = WEATHER_PAGE % point_of(scene, wiki)
    return data, log


# What a picker's pieces in the big graph are, in the order the bacon graphs rank a connection
# (Cryptograss:Bacon graphs/Priority, rule 2; connectome-core.js's standing()): a Permanent record, a Permanent
# show, a Full record, a show that isn't Permanent (Full, "fs", or not known free, "us"), then a record not known
# to be free. The graph's music rows say a piece's kind and its tier (2 Permanent, 1 Full, 0 not known).
RANKS = ("pr", "ps", "fr", "fs", "us", "ur")


def graph_people(path):
    """
    Who the connectome's big graph has (its graph.json's `people`, each [name, ...]), each with how many of its
    records and shows they are on, by RANKS, a count of none left out: {name: {"ps": 34, "fr": 1}}. A band's era
    is not a piece. Nobody where there is no such file, or it will not read: then no picker is said to have a
    graph, and the pickers stand by name.
    """
    try:
        graph = json.loads(Path(path).read_text()) if path else None
        people, music, cast = graph.get("people") or [], graph.get("music") or [], graph.get("cast") or []
    except (OSError, ValueError, AttributeError):
        return {}
    names = [person[0] if isinstance(person, list) and person and isinstance(person[0], str) else None
             for person in people]
    counts = {name: {} for name in names if name}
    for row, on in zip(music, cast):
        if not isinstance(row, list) or len(row) < 6 or row[1] not in ("record", "show"):
            continue
        rank = ("p" if row[5] == 2 else "f" if row[5] == 1 else "u") + ("s" if row[1] == "show" else "r")
        for who in {credit[0] for credit in on or [] if isinstance(credit, list) and credit}:
            if isinstance(who, int) and 0 <= who < len(names) and names[who]:
                counts[names[who]][rank] = counts[names[who]].get(rank, 0) + 1
    return counts


def ranked(pickers, graph):
    """
    A scene's pickers as Justin asked them ranked (#jams-and-events, 20 Dec 2026, 01:09Z: "follow the same
    priority rules we do for the connectome"): by rule 2 of Cryptograss:Bacon graphs/Priority, "a step above
    always outranks a step below", so whoever is on the most Permanent records comes first, then Permanent
    shows, then Full records, then other shows, then records not known to be free. Then by name, and so those
    the graph doesn't have, last.
    """
    def key(name):
        has = graph.get(name) or {}
        return tuple(-has.get(rank, 0) for rank in ("pr", "ps", "fr")) + (
            -(has.get("fs", 0) + has.get("us", 0)), -has.get("ur", 0), fold(name))
    return sorted(pickers, key=key)


def dump(data):
    """A scene's file: one event a line, keys in order, so two builds of the same thing are the same bytes."""
    lines = ["{"]
    keys = ["v", "scene", "tz", "meta", "cols"]
    for key in keys:
        lines.append("%s:%s," % (json.dumps(key), json.dumps(data[key], ensure_ascii=False, sort_keys=True,
                                                             separators=(",", ":"))))
    for key in ("events", "sources", "venues", "standing", "festivals", "leads", "unplaced"):
        lines.append("%s:[" % json.dumps(key))
        rows = [json.dumps(row, ensure_ascii=False, sort_keys=True, separators=(",", ":")) for row in data[key]]
        lines += [row + ("," if index < len(rows) - 1 else "") for index, row in enumerate(rows)]
        lines.append("],")
    for key in ("faces", "weather", "tallies"):  # newer than the rest: a file from before has none of them
        lines.append("%s:%s," % (json.dumps(key), json.dumps(data.get(key), ensure_ascii=False, sort_keys=True,
                                                             separators=(",", ":"))))
    lines.append("%s:%s" % (json.dumps("pickers"), json.dumps(data["pickers"], ensure_ascii=False,
                                                           separators=(",", ":"))))
    lines.append("}")
    return "\n".join(lines) + "\n"


def build(wiki, net, today=None, days=14, only=None, last=None, graph=None):
    """
    Every scene's file. @return: ({scene: data}, {scene: log lines}, {scene: addresses not yet settled})
    `last` is {scene: its last whole file}, for the nights that had begun (stays).

    The third says whether a scene's file is whole. An address its calendars lead to that has neither a
    kept copy nor an answer (Net.settled) leaves its nights out, so a scene with any is not written until
    it has none (main, "build"): the last whole file stands meanwhile.
    """
    files, logs, waiting = {}, {}, {}
    for scene in sorted(wiki["scenes"]):
        if only and scene not in only:
            continue
        before = len(net.untried)
        files[scene], logs[scene] = build_scene(scene, wiki, net, today or today_in(scene, wiki), days,
                                                (last or {}).get(scene), graph)
        waiting[scene] = sorted(set(net.untried[before:]))
    return files, logs, waiting


# ---------------------------------------------------------------------------------------------------------
# A room's own word for itself: the dumb half of learning a venue, and the check that it still holds.
# ---------------------------------------------------------------------------------------------------------

STREET_WORDS = {"street": "st", "avenue": "ave", "av": "ave", "road": "rd", "boulevard": "blvd", "drive": "dr",
                "lane": "ln", "highway": "hwy", "parkway": "pkwy", "place": "pl", "court": "ct",
                "north": "n", "south": "s", "east": "e", "west": "w", "northeast": "ne", "northwest": "nw",
                "southeast": "se", "southwest": "sw", "suite": "ste", "first": "1st", "second": "2nd",
                "third": "3rd", "fourth": "4th", "fifth": "5th", "sixth": "6th", "seventh": "7th",
                "eighth": "8th", "ninth": "9th", "tenth": "10th", "eleventh": "11th", "twelfth": "12th"}
TAGS = re.compile(r"(?is)<(script|style|svg|noscript)\b.*?</\1>|<[^>]+>")


def page_words(page):
    """A page's words, markup gone but its JSON-LD kept (a room often states its address only there)."""
    kept = " ".join(LD_BLOCK.findall(page))
    return html.unescape(TAGS.sub(" ", page) + " " + kept)


def street_key(text):
    """An address by its letters, with 'Street' and 'St', 'South' and 'S' the same."""
    return " ".join(STREET_WORDS.get(word, word) for word in fold(text).split())


def says_address(page, address):
    return bool(street_key(address)) and " " + street_key(address) + " " in " " + street_key(page_words(page)) + " "


def says_phone(page, phone):
    digits = re.sub(r"\D", "", phone or "")[-10:]
    if len(digits) != 10:
        return False
    pattern = r"\D{0,3}".join((digits[:3], digits[3:6], digits[6:]))
    return bool(re.search(pattern, page_words(page) + " " + page))


def says(page, quote):
    """Whether a page carries a quotation, white space and markup aside."""
    return bool(fold(quote)) and fold(quote) in fold(page_words(page))


def learn(page, url):
    """What a page says of the room it belongs to, each with nothing added. For a person to choose from."""
    things, _ = ld_things(page)
    found = {"url": url, "title": clean((re.search(r"(?is)<title[^>]*>(.*?)</title>", page) or [0, ""])[1]),
             "organisations": [], "phones": [], "emails": [], "address_lines": [], "calendar_links": []}
    for thing in things:
        place = thing.get("address")
        if isinstance(place, dict) and place.get("streetAddress"):
            found["organisations"].append({
                "type": ", ".join(_types(thing)), "name": clean(thing.get("name")),
                "street": clean(place.get("streetAddress")), "city": clean(place.get("addressLocality")),
                "state": clean(place.get("addressRegion")), "zip": clean(place.get("postalCode")),
                "phone": clean(thing.get("telephone")), "email": clean(thing.get("email"))})
    found["phones"] = sorted({clean(urllib.parse.unquote(m)) for m in re.findall(r'href\s*=\s*["\']tel:([^"\']+)', page, re.I)})
    found["emails"] = sorted({clean(urllib.parse.unquote(m)).split("?")[0]
                              for m in re.findall(r'href\s*=\s*["\']mailto:([^"\']+)', page, re.I)})
    words = page_words(page)
    found["address_lines"] = sorted({clean(m) for m in re.findall(
        r"\b\d{1,5}\s+(?:[A-Z0-9][\w.'-]*\s+){1,5}(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Pike|Hwy|"
        r"Highway|Way|Ln|Lane|Row|Alley|Pl|Place|Ct|Court|Pkwy|Parkway)\b\.?(?:\s+[NSEW]{1,2}\b)?", words)})[:12]
    for href, label in re.findall(r'(?is)<a[^>]+href\s*=\s*["\']([^"\'#]+)["\'][^>]*>(.*?)</a>', page):
        text = clean(TAGS.sub(" ", label))
        if re.search(r"(?i)\b(events?|calendar|shows?|schedule|live music|tickets)\b", text + " " + href):
            found["calendar_links"].append([text[:60], urllib.parse.urljoin(url, html.unescape(href))])
    found["calendar_links"] = sorted({tuple(pair) for pair in found["calendar_links"]})[:30]
    return found


def check(wiki, net):
    """For each room with a website: does the site still say the address and the phone its page holds?"""
    report = []
    for title in sorted(wiki["venues"]):
        page = wiki["venues"][title]["params"]
        site = page.get("website", "").strip()
        if not re.match(r"^https?://", site):
            continue
        got = net.get(site)
        line = {"page": title, "website": site, "read": got.fetched if got else "", "address": "", "phone": ""}
        if got is None:
            line["address"] = line["phone"] = "not fetched"
        else:
            if page.get("address"):
                line["address"] = "said" if says_address(got.text, page["address"]) else "not on the front page"
            if page.get("phone"):
                line["phone"] = "said" if says_phone(got.text, page["phone"]) else "not on the front page"
        report.append(line)
    return report


# ---------------------------------------------------------------------------------------------------------
# Writing the files to the wiki, where Module:Scene reads them.
# ---------------------------------------------------------------------------------------------------------

def differs(old_text, data):
    """
    Whether a scene's page needs writing: anything has changed but the stamps of when things were read
    (the wiki's, and each calendar's own, which moves every six hours whether or not its nights did).
    """
    try:
        old = json.loads(old_text)
    except (TypeError, ValueError):
        return True

    def bare(file):
        out = {key: value for key, value in file.items() if key != "meta"}
        out["sources"] = [{key: value for key, value in source.items() if key != "read"}
                          for source in file.get("sources") or [] if isinstance(source, dict)]
        return out
    if not isinstance(old, dict) or bare(old) != bare(data):
        return True
    return (old.get("meta") or {}).get("from") != data["meta"]["from"]


def calendars_read(data):
    """How many of a scene's calendars a reader met: the count the build's line and an edit's summary give."""
    return sum(1 for source in data["sources"] if source["reader"])


def publish(files, wiki_client, say=print):
    """
    Save each scene's file as Module:Scene/<Scene>.json, where it changed. The edit's summary counts the
    calendars that were read, of those the scene has, as the build's own line does. An edit summary cannot
    be put right afterwards, and the first three (19 Dec 2026) counted every calendar the scene has, read
    or not: "98 nights from 26 calendars" of a file read from 11 of 26. It says events, the page's word for
    them, where it said nights until 20 Dec 2026.
    """
    written = 0
    for scene in sorted(files):
        title = DATA_PREFIX + scene + ".json"
        data = files[scene]
        if not differs(wiki_client.get_text(title), data):
            say("%s: unchanged" % title)
            continue
        weather = data.get("weather") or {}
        outcome = wiki_client.save(title, dump(data),
                                   "Scene Dumb: %d events from %d of %d calendars, read at block %s%s"
                                   % (len(data["events"]), calendars_read(data), len(data["sources"]),
                                      data["meta"]["block"],
                                      "; the NWS forecast issued %s" % weather["issued"]
                                      if weather.get("issued") else ""))
        say("%s: %s" % (title, outcome))
        written += 1
    return written


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("survey", "fetch", "build", "check"):
        command = sub.add_parser(name)
        command.add_argument("--cache", required=True)
        command.add_argument("--api", default=WIKI_API)
        if name in ("fetch", "check"):
            command.add_argument("--budget", type=float, default=20)
            command.add_argument("--max-age", type=float, default=6, help="hours a kept calendar stays fresh")
        if name in ("fetch", "build"):
            command.add_argument("--days", type=int, default=14)
            command.add_argument("--today", help="YYYY-MM-DD, for every scene (default: each scene's own)")
            command.add_argument("--scene", action="append")
        if name == "build":
            command.add_argument("--out", required=True)
            command.add_argument("--graph", default="", help="the big graph's graph.json, for who it has (faces_of)")
    command = sub.add_parser("publish")
    command.add_argument("--out", required=True)
    command.add_argument("--api", default=WIKI_API)
    command = sub.add_parser("learn")
    command.add_argument("url")
    command.add_argument("--cache", default="")
    args = parser.parse_args(argv)

    if args.command == "learn":
        import tempfile
        net = Net(args.cache or tempfile.mkdtemp(prefix="scene-learn-"), budget=30)
        got = net.get(args.url)
        if got is None:
            print("not fetched: %s" % "; ".join(reason for _, reason in net.problems))
            return 1
        print(json.dumps(learn(got.text, got.final), indent=1, ensure_ascii=False))
        return 0

    if args.command == "publish":
        import podcast_wiki
        out = Path(args.out)
        files = {}
        for path in sorted(out.glob("*.json")):
            if path.name != "log.json":
                data = json.loads(path.read_text())
                files[data["scene"]] = data
        if not os.environ.get(BOT_USER) or not os.environ.get(BOT_PASSWORD):
            print("Scene Dumb: no login (%s, %s); %d files wait in %s" % (BOT_USER, BOT_PASSWORD, len(files), out))
            return 0
        client = podcast_wiki.Wiki(api_url=args.api, user=os.environ[BOT_USER], password=os.environ[BOT_PASSWORD])
        client.login()
        print("Scene Dumb: %d pages written" % publish(files, client))
        return 0

    cache = Path(args.cache)
    cache.mkdir(parents=True, exist_ok=True)
    kept = cache / "wiki.json"
    if args.command == "survey":
        wiki = survey(args.api)
        kept.write_text(json.dumps(wiki, ensure_ascii=False, sort_keys=True, indent=1))
        print("Scene Dumb: %d scenes, %d rooms (%d with a calendar), %d standing nights, %d shows, block %s"
              % (len(wiki["scenes"]), len(wiki["venues"]),
                 sum(1 for v in wiki["venues"].values() if v["params"].get("calendar")),
                 len(wiki["recurring"]), len(wiki["shows"]), (wiki.get("head") or {}).get("number")))
        return 0
    if not kept.exists():
        print("Scene Dumb: no wiki.json in %s; run survey first" % cache)
        return 1
    wiki = json.loads(kept.read_text())

    if args.command == "check":
        net = Net(cache, args.max_age, args.budget)
        for line in check(wiki, net):
            print("%-40s address: %-22s phone: %s" % (line["page"][:40], line["address"] or "-", line["phone"] or "-"))
        return 0

    today = dt.date.fromisoformat(args.today) if args.today else None
    if args.command == "fetch":
        net = Net(cache, args.max_age, args.budget)
        wanted = fetch(wiki, net, today, args.days, args.scene)
        gone = net.prune()
        print("Scene Dumb: %d calendars wanted; %d addresses fetched in %d seconds; %d problems; "
              "%d left for a later run; %d old copies thrown out"
              % (wanted, net.fetched, round(net.clock() - net.started), len(net.problems), len(net.waited), gone))
        for url, reason in net.problems:
            print("  %s: %s" % (url, reason))
        for url in net.waited:
            print("  %s: its host was asked too lately" % url)
        return 0

    net = Net(cache, offline=True)
    whole = cache / "built"       # each scene's last whole file
    whole.mkdir(exist_ok=True)
    last = {}
    for path in sorted(whole.glob("*.json")):
        try:
            file = json.loads(path.read_text())
            last[file["scene"]] = file
        except (OSError, ValueError, KeyError, TypeError):
            pass                  # a file that will not read is no memory of a night: nothing stays from it
    files, logs, waiting = build(wiki, net, today, args.days, args.scene, last, graph_people(args.graph))
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    for scene, data in files.items():
        name = slug(scene) + ".json"
        if waiting[scene]:
            # Not every address this scene's calendars lead to is settled yet: a file built now is short of
            # nights, and written to the wiki it is a thin page over a full one. The last whole one stands.
            stands = (whole / name).exists()
            if stands:
                (out / name).write_text((whole / name).read_text())
            logs[scene].append("held back: %d addresses not asked yet: %s"
                               % (len(waiting[scene]), ", ".join(waiting[scene][:8])))
            print("Scene Dumb: %s: held back, %d addresses not asked yet; %s"
                  % (scene, len(waiting[scene]), "its last whole file stands" if stands else "no file is written"))
            continue
        text = dump(data)
        (whole / name).write_text(text)
        (out / name).write_text(text)
        print("Scene Dumb: %s: %d nights, %d calendars read of %d, %d rooms"
              % (scene, len(data["events"]), calendars_read(data), len(data["sources"]), len(data["venues"])))
    (out / "log.json").write_text(json.dumps(logs, ensure_ascii=False, sort_keys=True, indent=1) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
