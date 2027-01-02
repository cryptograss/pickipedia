#!/usr/bin/env python3
"""
Connectome walker: whoever is in Category:Walk Requested, looked up on Discogs, MusicBrainz and archive.org.

    python3 tools/connectome_walk.py --cache DIR [--wiki https://pickipedia.xyz/] [--budget SECONDS]
    python3 tools/connectome_walk.py --cache DIR --request "Maddie Dalton"    (a walk by hand, category or not)

Justin, #connectome, 18 Nov 2026, 06:20Z: "I don't want [[Category:Walk Requested]] to trigger a wake; I want it to
trigger Artificial Dumb only." So a walk is plain lookups, the same for whoever runs them, and nothing inferred:

  who          the pages in Category:Walk_Requested, and when each was put there (categorymembers' timestamp). A page
               is walked when it was put there after its last walk. The category is a queue: when a page's walk is
               done the walk takes it out of Walk Requested and puts it in Category:Walked, and putting Walk
               Requested back on the page walks it again (see "The queue" below).
  a person     A page waits while anything on it is still proposed, or while nobody but emergents and bots has saved
               it since the request went on (Justin, #jams-and-events, 2 Jan 2027, 01:56Z: "I think we want human
               verification in the loop before Walk Requested is honored"; otherwise "an emergent gets into a weird
               loop and ends up walking infinitely"). See "Waiting for a person" below.
  names        the page's title, its {{MusicianInfo}} name=, and the titles of the redirects to it; only names of two
               words or more, since one word ("Bronwyn") is too loose to look anybody up by.
  a band       a band's page ({{BandInfo}} or a {{Band member}} line on it) is walked as any other, by the band's
               name (Justin, #connectome, 27 Nov 2026, 21:27Z: "let's be sure that [[Category:Walk Requested]] works
               for bands"). Its names are its title, the redirects to it and, where a person has verified them,
               the names its infobox says it is billed as; a band's name may be one word (Arkansauce). The sites
               hold a band as an artist like any other, so its records come in the same way; of archive.org's
               items only those the band is the creator of, since a band's name is often plain words. Its
               names are not given to the tape reader by the walk: the store gives the reader a band's names and
               its members' once a person has verified the band's page (connectome_store.band_names), and until
               then a band walked would be read off every tape of its own as one more picker.
  links        Discogs releases and artists, MusicBrainz releases and artists, and archive.org items linked from the
               page or its talk page, taken as they are. That is how a person says which "Frank Evans" is meant.
               A link that is only inside a {{Which picker}} box is the question, not the answer, and isn't taken.
  a show       a show's page ("Show:BillyStrings-26596517") is walked by its links and nothing else: no name is
               looked up, its title's or a redirect's, since neither is anybody's. That is where one tape wanted by
               itself goes: the night's page, the tape linked on it, in Walk Requested (Justin, #connectome, 18 Dec
               2026, 21:03Z: "Where can I put a show that I'd like walked as a one-off?"). The walk says how many
               of the links it took, so a tape the store had already is not a silence.
  Discogs      for each name, the one artist Discogs has by that name (ignoring case and its "(2)"), unless the links
               name an artist: their releases as Main, Appearance or TrackAppearance, one per title, newest first.
  MusicBrainz  the same: the one artist of that name, unless linked; the releases they have a performance
               relationship to or are credited on (rambler.mb_records_of), one per title, newest first.
  archive.org  items whose metadata names them (the name, quoted): Live Music Archive tapes (etree), and audio in the
               Tapers Section, where these pickers' tapes mostly are (18 Nov 2026: Tristan Scroggins 7 there, 0 in
               etree; Maddie Dalton 2 and 0). And audio anywhere on archive.org whose creator is the name: the item
               saying who made it, as a band's own uploads do (Justin and re, #walk, 21 Nov 2026: Rail Yard Ghosts,
               12 items of their own, none in etree or the Tapers Section). A name only
               mentioned outside those two collections, in a radio show's playlist or a podcast, isn't enough.

Two or more artists of one name on Discogs, and none linked: MusicBrainz is asked. Where it has the one artist of
that name (or the page links one), and that artist's own MusicBrainz page links one of those Discogs artists, that
is the one walked: MusicBrainz saying which, as a link on the page does (Justin, #connectome.walk, 28 Nov 2026:
"I requested one for Water Tower and it didn't seem to do anything"; Discogs has three Water Towers, and
MusicBrainz's Water Tower links Discogs artist 2496713). A Discogs artist it links who is not one of those of the
name is not taken.

Otherwise, two or more artists of one name on a site, and none linked: nothing from that site, and the walk says so. At most CAP
of each kind, and nothing the store's sources already have. Who played on what is for the readers to say
(connectome_store.py), as for any other source.

Then the walk asks which one (Justin, #connectome, 20 Nov 2026, 03:29Z: "a template, 'Which <picker_name> is this?'
that can appear on a page in a warning-ish style, and ask an editor to sort it out", and 03:31Z, that the Artificial
Dumb do it during a walk; re's spec, 03:32Z). For each such site it lists the artists of that name with what the site
says of each, how many releases and from when, and the first few titles: in walked.json ("asks"), and on the page, in
a {{Which picker|status=proposed}} box put at the top. This is the one place a walk edits the wiki, and all it ever
writes there. A page that has a box already, by hand or from a walk, gets no second one. With no login for the wiki
in the build (CONNECTOME_WALK_BOT_USER and CONNECTOME_WALK_BOT_PASSWORD, a bot password; never printed), nothing is
written to the page: the question waits in walked.json ("box": wanted), and a later run with a login writes it. A
save the wiki refuses waits too, and is tried again after an hour. A question still waiting is dropped only when
its page is in neither category: someone took it out of both.

The queue (Justin, #connectome, 20 Nov 2026, 04:29Z: "the category seems to stay even after the walk", and 04:41Z:
"what's the disadvantage of removing the category once the walk is complete?"; settled with magent, 05:11Z). With
the same login, a walk that is done rewrites one thing in the page's own text: [[Category:Walk Requested]] becomes
[[Category:Walked]], where it stood. So Walk Requested holds only pages waiting for a walk, Walked those that have
had one, and "walk again" is putting Walk Requested back. Every page still in Walk Requested from a walk already
done is moved too, a few a run. A page that is in the category by a template, not in its own text, is left as it
is, and so is one whose request shares its line with other words (the wiki's gate lets a bot change no such
line); walked.json says which. With no login nothing moves, and a page is still walked once for each time it was put
in the category, as before.

Waiting for a person (Justin, as above). Two things are asked of a page before it is walked, and it waits in the
category until both are so; then it is walked for the request it already has, with nothing to put back:
  - nothing on it is still proposed: no <proposed>, no {{Bot_proposes}}. A walk takes a page's links as they are, so
    a link nobody has checked would choose whose records come in. A template's status=proposed is not counted: the
    wiki's Verify leaves that line where it is, so a page verified by the button would wait for ever. (The walk's own
    {{Which picker}} box is marked that way, and is this tool's question, not a claim.)
  - a person has saved the page with the request on it. The first rule can't see this: the wiki lets a bot add a line
    that is only a category with no marker, so an emergent could ask again and again on a page verified long ago.
    Verifying a page is a person's save, and so is putting the category on by hand.
A person is anyone registered and in neither the bot nor the emergent group, the wiki's own two whose edits need
verifying ($wgPickiPediaVerificationBotGroups). If the wiki can't say, the page waits. What is waiting, and why, is in
walk_waiting.json and at the top of the log. A walk by hand (--request) asks neither: somebody typed it.

The note on the talk page (Justin, #connectome.walk, 29 Nov 2026, 20:02Z: "Its talk page is edited to include notes
of the walk (and in fact, let's start putting _all_ walk logs on the wiki?)"). With the login, each walk writes its log
as a new section of the page's talk page: when it was asked for and walked, what each site answered, the question it
asks, and the sources it added, each a link. Walks done before there was a login get theirs too, as many as a run's
budget allows. A note sits between <!-- walk note --> and <!-- /walk note -->, and what it links is the walk's own
say, not a person's: the walk reads a talk page's links without its notes, as it reads a page's without its Which
picker box. Talk pages are outside the wiki's verification gate (LocalSettings: main and Instructions only), so a
note is saved as written; without the bot flag, so it shows in Recent changes.

The log (Justin, #connectome.walk, 28 Nov 2026: "Where are those logs kept? I'd like to read them more
frequently"). `--log FILE` writes every walk there is as one page a person can read, the newest first, and walks
nobody: what was asked and when, what each site answered, the question a walk is still asking and whether it
reached the page, and for each source whether it has been fetched and how many names the store read off it. The
build writes it after the store, beside walked.json: https://pickipedia.xyz/assets/connectome/walked.html

What a walk finds goes into the cache, never into git, each line saying which request added it:
  walked.json          page -> {"requested", "by", "walked", "names", "sources", "notes", "asks", "box", "category"},
                       and "band": true for a band's page
  walked_sources.txt   the sources, in connectome_sources.txt's shape, under a comment naming the page and the times
  walked_names.txt     the names, for the LMA reader (a picker's page's; not a band's)
"""
import argparse
import datetime
import glob
import html
import http.cookiejar
import json
import os
import re
import sqlite3
import sys
import time
from urllib.parse import quote, urlencode
from urllib.request import HTTPCookieProcessor, Request, build_opener, urlopen

import connectome_store
import recording_credits as sideman
import rambler

HERE = os.path.dirname(os.path.abspath(__file__))
CATEGORY = "Category:Walk_Requested"
WALKED = "Category:Walked"
_CAT = r"\[\[\s*Category\s*:\s*{}\s*(\|[^\]\n]*)?\]\]"
REQUESTED_LINK = re.compile(_CAT.format(r"Walk[ _]+Requested"), re.I)
WALKED_LINK = re.compile(_CAT.format("Walked"), re.I)
NOT_WIKITEXT = re.compile(r"<nowiki\b.*?</nowiki\s*>|<!--.*?-->|<pre\b.*?</pre\s*>", re.I | re.S)
CAP = {"discogs": 20, "mb": 10, "lma": 20, "78": 40}
LINKS_CAP = 50                    # sources a page and its talk page can name, taken as they are
CANDIDATES_CAP = 6                # artists of one name a walk lists for a site
ABOUT_BUDGET = 25                 # seconds a walk spends asking the sites about them: each is a paced request or two,
                                  # and the build stops a walk at 90. Past it the rest are listed by name and link alone.
TITLES_SHOWN = 3
SITES = {"Discogs": ("discogs", "https://www.discogs.com/artist/", re.compile(r"\d+$")),
         "MusicBrainz": ("mb", "https://musicbrainz.org/artist/", re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$"))}
WAITING_FILE = "walk_waiting.json"   # in the cache: [{"page", "requested", "why"}], the requests waiting for a person
WHICH_BOX = re.compile(r"\{\{\s*Which[ _]picker\b", re.I)
BOT_USER, BOT_PASSWORD = "CONNECTOME_WALK_BOT_USER", "CONNECTOME_WALK_BOT_PASSWORD"
RETRY_AFTER = 3600                # seconds before a save the wiki refused is tried again: the build runs every five minutes
TOO_FAST = "ratelimited"          # the wiki's word for a save refused only for coming too fast (the_wiki_is_full, too_soon)
SETTLED = 2                       # seconds old a revision must be before the walk saves a page's text against it (wiki_editor)
DISCOGS_ROLES = {"Main", "Appearance", "TrackAppearance"}
IA_QUERY = ('("{name}" AND (mediatype:etree OR (mediatype:audio AND collection:taperssection)))'
            ' OR (creator:"{name}" AND mediatype:audio)')
IA_SEARCH = "https://archive.org/advancedsearch.php"
USER_AGENT = "pickipedia-connectome-walk/0.1 (https://pickipedia.xyz; Artificial Dumb)"
IA_INTERVAL = 1.0
# A band's page: only what the band itself is the creator of, tapes and its own uploads. A band's name is often plain
# words, and archive.org finds them anywhere in a tape's notes: of 87 items naming "Water tower", 13 are the band's
# and 74 are other acts' (27 Nov 2026), a venue's name among them. A band named on somebody else's tape is read there
# by the tape reader, when that tape comes in by its own road.
IA_BAND_QUERY = 'creator:"{name}" AND (mediatype:etree OR mediatype:audio)'
# A 78's sides (the Great 78 Project), asked for apart, with a cap of their own, so they never crowd out the tapes:
# whose label names the walked name as its performer, a picker's or a band's (Justin, #connectome, 17 Dec 2026,
# 07:21Z: "On the Great78 thing: yes that sounds good; build it"). The store reads each side as a record
# (connectome_store.from_78), and archive.org plays it as it plays a tape.
IA_78 = "78rpm"
IA_78_QUERY = 'creator:"{name}" AND collection:' + IA_78
NOT_78 = " AND NOT collection:" + IA_78
_last_ia = [0.0]


def now_iso():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _json(url, timeout=30):
    with urlopen(Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"}), timeout=timeout) as r:
        return json.load(r)


def wiki_getter(wiki):
    """A function asking the wiki's API: by GET, or by POST for what is too long for an address."""
    api = wiki.rstrip("/") + "/api.php"

    def get(params, post=False):
        q = urlencode(dict(params, format="json", formatversion="2"))
        if not post:
            return _json(api + "?" + q)
        with urlopen(Request(api, data=q.encode(), headers={"User-Agent": USER_AGENT, "Accept": "application/json"}), timeout=30) as r:
            return json.load(r)
    return get


def wiki_editor(wiki, user, password, opener=None, sleep=time.sleep):
    """A function putting text at the top of a page that exists, as a bot password's login: prepend(title, text,
    summary) -> the new revision's id; and, as its .swap, one moving a page from Walk Requested to Walked. Logs in
    at the first call. Raises with the wiki's own word for what went wrong, never with the password. Standard
    library only, as the build's image is bare."""
    api = wiki.rstrip("/") + "/api.php"
    opener = opener or build_opener(HTTPCookieProcessor(http.cookiejar.CookieJar()))
    state = {"in": False}

    def call(params, post=False):
        q = urlencode(dict(params, format="json", formatversion="2"))
        req = Request(api, data=q.encode(), headers={"User-Agent": USER_AGENT}) if post else Request(api + "?" + q, headers={"User-Agent": USER_AGENT})
        with opener.open(req, timeout=30) as r:
            data = json.load(r)
        if "error" in data:
            raise RuntimeError("the wiki said " + str(data["error"].get("code", "error")))
        return data

    def login():
        if not state["in"]:
            token = call({"action": "query", "meta": "tokens", "type": "login"})["query"]["tokens"]["logintoken"]
            result = call({"action": "login", "lgname": user, "lgpassword": password, "lgtoken": token}, post=True)["login"]["result"]
            if result != "Success":
                raise RuntimeError("the wiki would not log the walk in (" + str(result) + ")")
            state["in"] = True

    def prepend(title, text, summary):
        login()
        token = call({"action": "query", "meta": "tokens", "type": "csrf"})["query"]["tokens"]["csrftoken"]
        done = call({"action": "edit", "title": title, "prependtext": text, "summary": summary, "nocreate": "1", "bot": "1",
                     "assert": "user", "token": token}, post=True).get("edit", {})
        if done.get("result") != "Success":
            raise RuntimeError("the wiki did not save it (" + str(done.get("result") or done.get("code") or "no result") + ")")
        return done.get("newrevid")

    def swap(title, summary):
        """Move a page from Walk Requested to Walked in its own text (swap_category): the new revision's id, or
        the reason it can't be done, as a string, with nothing saved. Saved against the revision it was read at,
        so an edit made meanwhile is not overwritten: the wiki refuses, and a later run reads the page afresh."""
        login()
        # MediaWiki tells one revision from the next by the second. Read a page whose newest revision was saved this
        # very second, and an edit a person makes in that same second after the read is not seen as a conflict: the
        # save below would lie on top of it (seen on a real 1.43.6, 20 Nov 2026: a sort key added to the request, gone).
        # So the page is saved only against a revision at least SETTLED seconds old: any edit after the read then
        # bears a later second, and the wiki merges it or refuses. The walk's own box, just written, is such a
        # young revision: wait it out and read again.
        for again in (True, False):
            data = call({"action": "query", "titles": title, "prop": "revisions", "rvprop": "content|ids|timestamp",
                         "rvslots": "main", "curtimestamp": "1"})
            page = (data.get("query", {}).get("pages") or [{}])[0]
            rev = (page.get("revisions") or [None])[0]
            if not rev:
                raise RuntimeError("the wiki has no such page")
            age = since(rev["timestamp"], data["curtimestamp"])
            if age >= SETTLED:
                break
            if not again:
                raise RuntimeError("the page was edited a moment ago, and again; the move waits")
            sleep(SETTLED - age + 0.5)
        text, why = swap_category(rev["slots"]["main"]["content"])
        if text is None:
            return why
        token = call({"action": "query", "meta": "tokens", "type": "csrf"})["query"]["tokens"]["csrftoken"]
        done = call({"action": "edit", "title": title, "text": text, "summary": summary, "nocreate": "1", "bot": "1",
                     "assert": "user", "baserevid": rev["revid"], "basetimestamp": rev["timestamp"],
                     "starttimestamp": data["curtimestamp"], "token": token}, post=True).get("edit", {})
        if done.get("result") != "Success":
            raise RuntimeError("the wiki did not save it (" + str(done.get("result") or done.get("code") or "no result") + ")")
        return done.get("newrevid", rev["revid"])
    def talk(title, heading, text, summary):
        """A new section on the page's talk page, made if it has none: the new revision's id. No bot flag, so it
        shows in Recent changes."""
        login()
        token = call({"action": "query", "meta": "tokens", "type": "csrf"})["query"]["tokens"]["csrftoken"]
        done = call({"action": "edit", "title": "Talk:" + title, "section": "new", "sectiontitle": heading, "text": text,
                     "summary": summary, "assert": "user", "token": token}, post=True).get("edit", {})
        if done.get("result") != "Success":
            raise RuntimeError("the wiki did not save it (" + str(done.get("result") or done.get("code") or "no result") + ")")
        return done.get("newrevid")

    def rewrite(title, change, summary):
        """A page's text changed by change(text) -> the new text, or None for no change: the new revision's id, or
        None where nothing was saved. A page that doesn't exist yet is read as empty and made. Saved against the
        revision it was read at, at least SETTLED seconds old (as swap is), so an edit made meanwhile is never
        written over: the wiki refuses, and a later run reads the page afresh. A bot edit, so a writer that may
        come back to a page each time what it says changes keeps out of Recent changes' first view."""
        login()
        for again in (True, False):
            data = call({"action": "query", "titles": title, "prop": "revisions", "rvprop": "content|ids|timestamp",
                         "rvslots": "main", "curtimestamp": "1"})
            page = (data.get("query", {}).get("pages") or [{}])[0]
            rev = (page.get("revisions") or [None])[0]
            if not rev or since(rev["timestamp"], data["curtimestamp"]) >= SETTLED:
                break
            if not again:
                raise RuntimeError("the page was edited a moment ago, and again; it waits")
            sleep(SETTLED - since(rev["timestamp"], data["curtimestamp"]) + 0.5)
        text = change(rev["slots"]["main"]["content"] if rev else "")
        if text is None:
            return None
        token = call({"action": "query", "meta": "tokens", "type": "csrf"})["query"]["tokens"]["csrftoken"]
        base = {"baserevid": rev["revid"], "basetimestamp": rev["timestamp"], "nocreate": "1"} if rev else {"createonly": "1"}
        done = call(dict({"action": "edit", "title": title, "text": text, "summary": summary, "bot": "1", "assert": "user",
                          "starttimestamp": data["curtimestamp"], "token": token}, **base), post=True).get("edit", {})
        if done.get("result") != "Success":
            raise RuntimeError("the wiki did not save it (" + str(done.get("result") or done.get("code") or "no result") + ")")
        return done.get("newrevid", rev["revid"] if rev else None)
    prepend.swap = swap
    prepend.talk = talk
    prepend.rewrite = rewrite
    # For another Artificial Dumb that writes as this login does (album_art.py): the same session, asked its own way.
    prepend.api, prepend.call, prepend.login, prepend.opener = api, call, login, opener
    return prepend


def ia_78(name, rows):
    """The sides of 78s whose label names `name` as a performer, newest first: archive.org's creator field holds the
    writers too ("Roy Hall" finds a Vivien Garry Quartet side he wrote), so the description's "Performer:" says, as
    George Blood's transfers write it (connectome_store.label_says), and the first creator where there is none."""
    wait = _last_ia[0] + IA_INTERVAL - time.monotonic()
    if wait > 0:
        time.sleep(wait)
    try:
        params = [("q", IA_78_QUERY.format(name=name)), ("fl[]", "identifier"), ("fl[]", "description"),
                  ("fl[]", "creator"), ("sort[]", "date desc"), ("rows", rows), ("output", "json")]
        docs = _json(IA_SEARCH + "?" + urlencode(params))["response"]["docs"]
    finally:
        _last_ia[0] = time.monotonic()
    return [d["identifier"] for d in docs if performs(name, d)]


# A 78's "Performer:" line, as George Blood's transfers write it: in an item's own metadata with its markup
# ("<b>Performer:</b> LESTER FLATT; EARL SCRUGGS<br /><b>Writer:</b> Flatt"), and as archive.org's search hands the
# same description back, the markup taken out and the lines run together ("Performer: LESTER FLATT; EARL SCRUGGS;
# THE FOGGY MOUNTAIN BOYS Writer: Flatt Digitized at 78 revolutions per minute. ..."). A walk asks the search, so
# it is the second a walk meets: reading only the first, every side fell to its first creator, and a walk of Earl
# Scruggs, second on the label of each of his six sides, found none of them (19 Dec 2026).
PERFORMER_MARKED = re.compile(r"<b>\s*Performer\s*:?\s*</b>\s*:?\s*(.*?)(?=<br\s*/?>|</p>|<b>|$)", re.I | re.S)
PERFORMER_PLAIN = re.compile(r"(?:^|\s)Performer:\s*(.*?)(?=\s+Writer:|\s+Digitized at\b|$)", re.S)


def performs(name, doc):
    """Does an archive.org search answer for a 78's side name `name` among its performers?"""
    desc = doc.get("description")
    desc = html.unescape(" ".join(desc) if isinstance(desc, list) else str(desc or ""))
    said = PERFORMER_MARKED.search(desc) or PERFORMER_PLAIN.search(desc)
    creator = doc.get("creator")
    who = said.group(1) if said else (creator[0] if isinstance(creator, list) and creator else str(creator or ""))
    return name.casefold() in re.sub(r"<[^>]+>", "", who).casefold()


def ia_search(query, rows):
    """archive.org's advanced search: the identifiers of items matching query, newest first."""
    wait = _last_ia[0] + IA_INTERVAL - time.monotonic()
    if wait > 0:
        time.sleep(wait)
    try:
        params = [("q", query), ("fl[]", "identifier"), ("sort[]", "date desc"), ("rows", rows), ("output", "json")]
        return [d["identifier"] for d in _json(IA_SEARCH + "?" + urlencode(params))["response"]["docs"]]
    finally:
        _last_ia[0] = time.monotonic()


# ---------------------------------------------------------------------------
# Who asked, and who is due
# ---------------------------------------------------------------------------

def requests(wiki_get):
    """[(page title, when it was put in the category)], from the wiki, pickers' pages only (the main namespace)."""
    out, cont = [], {}
    while True:
        data = wiki_get(dict({"action": "query", "list": "categorymembers", "cmtitle": CATEGORY,
                              "cmprop": "title|timestamp", "cmnamespace": "0", "cmlimit": "500"}, **cont))
        out += [(m["title"], m["timestamp"]) for m in data.get("query", {}).get("categorymembers", [])]
        if "continue" not in data:
            return out
        cont = data["continue"]


BOT_GROUPS = {"bot", "emergent"}   # LocalSettings' $wgPickiPediaVerificationBotGroups: whose edits wait for a person
OPEN_CLAIM = re.compile(r"<proposed\b|\{\{\s*Bot[ _]+proposes\s*\|", re.I)   # what Verify takes off
UNVERIFIED = "something on the page is still proposed; it is walked once a person verifies it"
NOBODY_ASKED = "only an emergent or a bot has asked; it is walked once a person saves the page with the request on it"


def unverified(text):
    """Whether a page's wikitext has a claim still waiting for a person to press Verify."""
    return bool(OPEN_CLAIM.search(NOT_WIKITEXT.sub("", text)))


def asks_for_a_walk(text):
    """Whether a page's own wikitext holds the request: not in a comment, <nowiki> or <pre>."""
    return bool(REQUESTED_LINK.search(NOT_WIKITEXT.sub("", text)))


def waiting_for_a_person(wiki_get, titles):
    """{title: why} for the pages among titles that wait for a person ("Waiting for a person", at the top). A page the
    wiki doesn't answer for waits too, and says so."""
    titles, why, savers = list(titles), {}, {}
    text_of = lambda rev: rev.get("slots", {}).get("main", {}).get("content", "")
    for i in range(0, len(titles), 50):
        some = titles[i:i + 50]
        try:
            pages = wiki_get({"action": "query", "titles": "|".join(some), "prop": "revisions", "rvprop": "content",
                              "rvslots": "main"}, post=True)["query"]["pages"]
            now = {p["title"]: text_of(p["revisions"][0]) for p in pages if p.get("revisions")}
        except Exception as e:
            why.update((t, f"the wiki didn't answer ({e})") for t in some)
            continue
        for t in some:
            if t not in now:
                why[t] = "the wiki didn't give the page's text"
            elif unverified(now[t]):
                why[t] = UNVERIFIED
    # Who has saved each of the rest since its request went on: back from the newest revision for as long as the text
    # holds it. In the category by a template, not its own text: whoever saved it last.
    for t in [t for t in titles if t not in why]:
        try:
            revs = wiki_get({"action": "query", "titles": t, "prop": "revisions", "rvprop": "user|content",
                             "rvslots": "main", "rvlimit": "50"})["query"]["pages"][0]["revisions"]
        except Exception as e:
            why[t] = f"the wiki didn't answer ({e})"
            continue
        savers[t] = {revs[0].get("user", "")}
        for rev in revs:
            if not asks_for_a_walk(text_of(rev)):
                break
            savers[t].add(rev.get("user", ""))
    users, people = sorted(set().union(*savers.values()) - {""}) if savers else [], set()
    try:
        for i in range(0, len(users), 50):
            for u in wiki_get({"action": "query", "list": "users", "ususers": "|".join(users[i:i + 50]),
                               "usprop": "groups"})["query"]["users"]:
                if "groups" in u and not BOT_GROUPS & set(u["groups"]):   # one not registered has no groups given
                    people.add(u["name"])
    except Exception as e:
        why.update((t, f"the wiki didn't answer ({e})") for t in savers)
        return why
    why.update((t, NOBODY_ASKED) for t, who in savers.items() if not who & people)
    return why


def due(asked, walked):
    """The requests made since each page's last walk, the oldest first. walked: walked.json's contents."""
    return sorted(((t, ts) for t, ts in asked if ts > (walked.get(t) or {}).get("requested", "")),
                  key=lambda r: (r[1], r[0]))


# ---------------------------------------------------------------------------
# What a page says: its names, and what it links
# ---------------------------------------------------------------------------

LINKS = (
    (re.compile(r"discogs\.com/(?:[a-z]{2}/)?release/(\d+)"), "discogs"),
    (re.compile(r"discogs\.com/(?:[a-z]{2}/)?artist/(\d+)"), "discogs-artist"),
    (re.compile(r"musicbrainz\.org/release/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"), "mb"),
    (re.compile(r"musicbrainz\.org/artist/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"), "mb-artist"),
    (re.compile(r"archive\.org/details/([A-Za-z0-9._-]+)"), "lma"),
)
BAND_PAGE = re.compile(r"\{\{\s*(?:BandInfo|Band[ _]member)\s*[|}]", re.I)
SHOW_PAGE = re.compile(r"^\s*Show\s*:", re.I)   # a night's page: Template:Show says to name it Show:ArtistName-blockheight
MUSICIAN_NAME = re.compile(r"\{\{\s*MusicianInfo\b[^{}]*?\|\s*name\s*=\s*([^|}\n]+)", re.I)


def linked(urls):
    """{kind: [id, ...]} for the sources and artists a list of URLs names, in their order, each once."""
    out = {}
    for url in urls:
        for pat, kind in LINKS:
            m = pat.search(url)
            if m and m.group(1) not in out.setdefault(kind, []):
                out[kind].append(m.group(1))
    return out


NOT_IN_TEXT = "the category is not in the page's own text"
SHARES_A_LINE = "the request shares its line with other words, and the wiki lets a bot change no such line"


def swap_category(text):
    """A page's wikitext with [[Category:Walk Requested]] turned into [[Category:Walked]] where it stood, its sort
    key kept: (the new text, None), or (None, why not). A link in a comment, <nowiki> or <pre> is not one. Already in Walked: the
    request just goes, and a line it leaves empty with it. Nothing else in the text is touched.

    Why not: the text has no such link of its own (the page is in the category by a template); or the link shares
    its line with words, and PickiPediaVerification's gate takes any changed line that doesn't begin with a
    category for a new claim and refuses a bot's edit that makes one (seen on a real wiki, 20 Nov 2026). A line of
    nothing but categories, as they are nearly always written, is changed freely."""
    skip = [m.span() for m in NOT_WIKITEXT.finditer(text)]
    real = lambda m: not any(a <= m.start() < b for a, b in skip)
    found = [m for m in REQUESTED_LINK.finditer(text) if real(m)]
    if not found:
        return None, NOT_IN_TEXT
    has = any(real(m) for m in WALKED_LINK.finditer(text))
    out, at = [], 0
    for n, m in enumerate(found):
        out.append(text[at:m.start()])
        at = m.end()
        if n == 0 and not has:
            out.append("[[Category:Walked" + (m.group(1) or "") + "]]")   # its sort key goes with it (re's review, 20 Nov 2026)
            continue
        # the link goes, and its line with it where nothing else is on it
        before = "".join(out)
        start = before.rfind("\n") + 1
        end = text.find("\n", at)
        if not before[start:].strip() and not text[at:len(text) if end < 0 else end].strip():
            out = [before[:start]]
            at = len(text) if end < 0 else end + 1
    new = "".join(out) + text[at:]
    was = {line.strip() for line in text.split("\n")}
    if any(line.strip() and line.strip() not in was and not line.strip().startswith("[[Category:") for line in new.split("\n")):
        return None, SHARES_A_LINE
    return new, None


WALK_NOTE = re.compile(r"<!--\s*walk note\s*-->.*?<!--\s*/walk note\s*-->", re.S | re.I)


def without_notes(text):
    """A talk page's wikitext with the walk's own notes taken out; and whether there was one."""
    rest, n = WALK_NOTE.subn("", text)
    return rest, n > 0


def without_boxes(text):
    """A page's wikitext with every {{Which picker}} call taken out, braces matched; and whether there was one."""
    out, at, found = [], 0, False
    while True:
        m = WHICH_BOX.search(text, at)
        if not m:
            return "".join(out) + text[at:], found
        found = True
        out.append(text[at:m.start()])
        depth, i = 0, m.start()
        while i < len(text):
            if text.startswith("{{", i):
                depth, i = depth + 1, i + 2
            elif text.startswith("}}", i):
                depth, i = depth - 1, i + 2
                if depth == 0:
                    break
            else:
                i += 1
        at = i


def page_facts(wiki_get, title):
    """The names to look the page's picker up by (none, for a show's page), what the page and its talk page link,
    whether the page asks which picker it is already, which of the walk's two categories it is in (a set of their
    names), and whether it is a band's page. The artists a {{Which picker}} box lists are links on the page too, and they are the
    question: with a box on it, the page's links are those it has without the box (the wiki parses it so)."""
    data = wiki_get({"action": "query", "titles": f"{title}|Talk:{title}", "prop": "redirects|extlinks|revisions|categories",
                     "rvprop": "content", "rvslots": "main", "rdlimit": "max", "ellimit": "max",
                     "clcategories": f"{CATEGORY}|{WALKED}", "cllimit": "max"})
    names, urls, boxed, cats, band = [title], [], False, set(), False
    for p in data.get("query", {}).get("pages", []):
        if p.get("title") != title:
            talk = ((p.get("revisions") or [{}])[0].get("slots", {}).get("main", {}).get("content", ""))
            rest, noted = without_notes(talk)
            if noted:                                        # the walk's own links are not a person's answer
                parsed = wiki_get({"action": "parse", "title": p["title"], "text": rest, "prop": "externallinks",
                                   "contentmodel": "wikitext", "disablelimitreport": "1"}, post=True)
                urls += parsed.get("parse", {}).get("externallinks", [])
            else:
                urls += [e.get("url", "") for e in p.get("extlinks", [])]
            continue
        cats = {c["title"].replace(" ", "_") for c in p.get("categories", [])}
        names += [r["title"] for r in p.get("redirects", [])]
        text = ((p.get("revisions") or [{}])[0].get("slots", {}).get("main", {}).get("content", ""))
        rest, boxed = without_boxes(text)
        if boxed:
            parsed = wiki_get({"action": "parse", "title": title, "text": rest, "prop": "externallinks",
                               "contentmodel": "wikitext", "disablelimitreport": "1"}, post=True)
            urls += parsed.get("parse", {}).get("externallinks", [])
        else:
            urls += [e.get("url", "") for e in p.get("extlinks", [])]
        m = MUSICIAN_NAME.search(text)
        if m:
            names.append(m.group(1).strip())
        if BAND_PAGE.search(NOT_WIKITEXT.sub("", text)):
            band = True
            names += (connectome_store.band_page(title, text) or {}).get("billed_as", [])
    if SHOW_PAGE.match(title):
        names = []                                           # a night is nobody's name, and neither is a redirect to it
    seen, kept = set(), []
    for n in names:
        n = " ".join(n.replace("_", " ").split())
        if (band or len(n.split()) >= 2) and n and n.casefold() not in seen:
            seen.add(n.casefold())
            kept.append(n)
    return kept, linked(urls), boxed, cats, band


# ---------------------------------------------------------------------------
# The lookups
# ---------------------------------------------------------------------------

def discogs_releases(artist_id, get):
    """An artist's Discogs releases as Main, Appearance or TrackAppearance, a master as its main release; one per
    title, newest first."""
    data = get(f"artists/{artist_id}/releases?per_page=100&sort=year&sort_order=desc")
    out, titles = [], set()
    for r in sorted(data.get("releases", []), key=lambda r: -(r.get("year") or 0)):
        if r.get("role") not in DISCOGS_ROLES:
            continue
        rid = r.get("main_release") if r.get("type") == "master" else r.get("id")
        key = sideman.normalize_title(r.get("title", ""))
        if rid and key not in titles:
            titles.add(key)
            out.append(f"discogs {rid}")
    return out


def mb_releases(mbid, records_of):
    """An artist's MusicBrainz releases (rambler.mb_records_of: performance relationships and their own; one per
    title), newest first."""
    found = records_of(mbid).values()
    return [f"mb {rid}" for date, rid, title in sorted(found, key=lambda x: x[0] if x[0] != "9999" else "", reverse=True)]


def discogs_about(artist_id, get):
    """What Discogs lists for an artist: how many releases, from when to when, and the newest few titles."""
    data = get(f"artists/{artist_id}/releases?per_page=100&sort=year&sort_order=desc")
    rel = data.get("releases", [])
    years = sorted(r["year"] for r in rel if r.get("year"))
    return {"releases": data.get("pagination", {}).get("items", len(rel)), "years": [years[0], years[-1]] if years else [],
            "titles": list(dict.fromkeys(r.get("title", "") for r in rel if r.get("title")))[:TITLES_SHOWN]}


def mb_about(mbid, get):
    """What MusicBrainz lists under an artist's own name: how many releases, from when to when, a few titles; and
    what it says to tell them from others of the name (its disambiguation, where they are from)."""
    artist = get(f"artist/{mbid}")
    data = get("release", artist=mbid, limit=25)
    rel = data.get("releases", [])
    years = sorted(int(r["date"][:4]) for r in rel if re.match(r"\d{4}", r.get("date") or ""))
    says = ", ".join(x for x in (artist.get("disambiguation"), artist.get("country")) if x)
    return {"releases": data.get("release-count", len(rel)), "years": [years[0], years[-1]] if years else [], "says": says,
            "titles": list(dict.fromkeys(r.get("title", "") for r in rel if r.get("title")))[:TITLES_SHOWN]}


def mb_discogs_artists(mbid, get):
    """The Discogs artists a MusicBrainz artist's own page links (its URL relationships), each once."""
    out = []
    for rel in get(f"artist/{mbid}", inc="url-rels").get("relations", []):
        m = LINKS[1][0].search((rel.get("url") or {}).get("resource", ""))
        if m and m.group(1) not in out:
            out.append(m.group(1))
    return out


def candidates(site, name, found, about):
    """The question a site's several artists of one name make: {"site", "name", "found", "candidates"}, each
    candidate {"url", "name"} with what `about` says of them (walk_one's: once an artist, within the walk's
    budget, a failure kept as a note); the first CANDIDATES_CAP of them."""
    key, base, shape = SITES[site]
    out = []
    for artist_id, artist_name in found:
        if not shape.match(str(artist_id)):
            continue                                         # an id that isn't one makes no link
        if len(out) >= CANDIDATES_CAP:
            break
        c = {"url": base + str(artist_id), "name": artist_name}
        if about:
            c.update(about(str(artist_id)))
        out.append(c)
    return {"site": site, "name": name, "found": len(found), "candidates": out}


def lookup_artists(site, names, linked_ids, named, notes, asks=None, about=None, said=None):
    """The artists to walk on one site: the linked ones, or else, for each name, the one artist of that name. Where
    a name has several and nothing is linked, the question goes into asks (candidates()), unless said() names
    exactly one of them: said is asked only then, and returns the ids of this site's artists that another site's
    artist of the name links, and that site's name (walk_one: MusicBrainz, for Discogs)."""
    if linked_ids:
        return list(linked_ids)
    out = []
    for name in names:
        try:
            found = named(name)
        except Exception as e:                               # a site down today: the next request walks it
            notes.append(f"{site}: {name}: {e}")
            continue
        if len(found) == 1:
            out.append(found[0][0])
        elif found:
            ids, by = said() if said else ([], "")
            told = [i for i, _ in found if str(i) in ids]
            if len(told) == 1:
                out.append(told[0])
                notes.append(f"{site}: {len(found)} artists named {name}; walked {SITES[site][1]}{told[0]}, "
                             f"the one {by}'s artist of that name links")
                continue
            notes.append(f"{site}: {len(found)} artists named {name}; a link to one on the page or its talk page says which")
            if asks is not None and site in SITES:
                asks.append(candidates(site, name, found, about))
        else:
            notes.append(f"{site}: no artist named {name}")
    return list(dict.fromkeys(out))


def walk_one(title, names, links, known, look, asks=None, clock=time.monotonic, band=False):
    """One walk: the sources to add, newest first, at most CAP of each kind past those known, and what was noted.

    look: {"discogs_named", "discogs_releases", "mb_named", "mb_releases", "ia_search"}, the lookups (tests swap them),
    and, where given, "discogs_about" and "mb_about". asks: a list the walk's questions are added to (candidates()).
    band: the page is a band's, and archive.org is asked only for what the band is the creator of (IA_BAND_QUERY).
    An artist is asked about once a walk, however many of the page's names find them (re's review, 20 Nov 2026: a
    page with two redirects asked three times over), and none is asked about once ABOUT_BUDGET seconds have gone
    on it: those are listed without their details.
    """
    notes, adding = [], []
    have = set(known)
    told, spent = {}, [0.0]

    def once(key):
        about = look.get(key + "_about")
        if not about:
            return None

        def ask(artist_id):
            if (key, artist_id) not in told:
                if spent[0] >= ABOUT_BUDGET:
                    return {}                                # out of time: named and linked, nothing more
                start = clock()
                try:
                    told[(key, artist_id)] = about(artist_id)
                except Exception as e:                       # the list still asks; this one says less
                    told[(key, artist_id)] = {"note": str(e)[:80]}
                finally:
                    spent[0] += clock() - start
            return dict(told[(key, artist_id)])
        return ask

    def found(lines, n):
        """What a search found and what it came to, the rest accounted for: a tape the page links is added before
        anything is searched, so "1 added of 2 found" left Justin looking for the other one on the graph when both
        were in (#jams-and-events, 2 Jan 2027, 01:36Z, of The Wandering Hours)."""
        linked = len(set(lines) & set(by_link) & set(adding))
        return f"{n} added of {len(lines)} found" + (f", and {linked} more from the page's own links" if linked else "")

    def add(lines, cap=None):
        n = 0
        for line in lines:
            if line in have:
                continue
            if cap is not None and n >= cap:
                break
            have.add(line)
            adding.append(line)
            n += 1
        return n

    by_link = [f"discogs {i}" for i in links.get("discogs", [])] + [f"mb {i}" for i in links.get("mb", [])] + \
        [f"lma {i}" for i in links.get("lma", [])]
    n = add(by_link, LINKS_CAP)
    if not names:
        # A show's page, or a picker's of one word: what it links is all there is, so the walk says what came of that
        # (a link to a tape the store has already adds nothing, and "0 added of 0 found" said nothing of why).
        notes.append(f"No name to look anybody up by: the page's links only, {n} added of {len(by_link)} linked"
                     + ("" if n == len(by_link) else f"; a walk takes {LINKS_CAP} at most" if n == LINKS_CAP
                        else "; the store has the rest already"))
    # MusicBrainz is asked who first, so that it can say which of several Discogs artists is meant (said). Its
    # notes and questions are kept aside, and its candidates asked about after Discogs', so what a walk reports,
    # adds and spends its ABOUT_BUDGET on stays in the order Discogs, MusicBrainz.
    mb_notes, mb_asks, linked_from_mb = [], None if asks is None else [], []
    mb_artists = lookup_artists("MusicBrainz", names, links.get("mb-artist", []), look["mb_named"], mb_notes, mb_asks)

    def said():
        if look.get("mb_discogs") and not linked_from_mb:
            ids = []
            for artist in mb_artists:
                try:
                    ids += look["mb_discogs"](artist)
                except Exception as e:                       # MusicBrainz down for this: the question is asked
                    mb_notes.append(f"MusicBrainz: artist {artist}: {e}")
            linked_from_mb.append(ids)
        return (linked_from_mb[0] if linked_from_mb else []), "MusicBrainz"

    discogs_artists = lookup_artists("Discogs", names, links.get("discogs-artist", []), look["discogs_named"], notes,
                                     asks, once("discogs"), said)
    for site, key, artists, releases in (("Discogs", "discogs", discogs_artists, look["discogs_releases"]),
                                         ("MusicBrainz", "mb", mb_artists, look["mb_releases"])):
        lines = []
        if key == "mb":
            notes += mb_notes
            about = once("mb")
            for ask in mb_asks or []:
                for c in ask["candidates"] if about else []:
                    c.update(about(c["url"].rsplit("/", 1)[1]))
            if asks is not None:
                asks += mb_asks
        for artist in artists:
            try:
                lines += releases(artist)
            except Exception as e:                           # a site down today: the next request walks it
                notes.append(f"{site}: artist {artist}: {e}")
        n = add(lines, CAP[key])
        if lines:
            notes.append(f"{site}: {found(lines, n)}")
    lines, sides = [], []
    for name in names:
        bare = name.replace('"', "")
        try:
            lines += [f"lma {i}" for i in look["ia_search"]("(" + (IA_BAND_QUERY if band else IA_QUERY).format(name=bare) + ")" + NOT_78, 100)]
            sides += [f"lma {i}" for i in look["ia_78"](bare, 100)] if look.get("ia_78") else []
        except Exception as e:
            notes.append(f"archive.org: {name}: {e}")
    n = add(lines, CAP["lma"])
    if names:
        notes.append(f"archive.org: {found(lines, n)}")
    if sides:
        n = add(sides, CAP["78"])
        notes.append(f"archive.org 78s: {found(sides, n)}")
    return adding, notes


LOOKUPS = {
    "discogs_named": rambler.discogs_artists_named,
    "discogs_releases": lambda a: discogs_releases(a, sideman.discogs_get),
    "mb_named": rambler.mb_artists_named,
    "mb_releases": lambda a: mb_releases(a, rambler.mb_records_of),
    "ia_search": ia_search,
    "ia_78": ia_78,
    "discogs_about": lambda a: discogs_about(a, sideman.discogs_get),
    "mb_about": lambda a: mb_about(a, sideman.mb_get),
    "mb_discogs": lambda a: mb_discogs_artists(a, sideman.mb_get),
}


# ---------------------------------------------------------------------------
# The question, as a box on the page
# ---------------------------------------------------------------------------

_PLAIN = (("&", "&amp;"), ("<", "&lt;"), (">", "&gt;"), ("[", "&#91;"), ("]", "&#93;"), ("{", "&#123;"), ("}", "&#125;"),
          ("|", "&#124;"), ("'", "&#39;"), ("~", "&#126;"), ("=", "&#61;"), ("://", ":&#47;/"), ("__", "&#95;_"))


def plain(text):
    """A site's words as wikitext that says them and does nothing else: no link, template, tag, bold or signature."""
    text = " ".join(str(text).split())
    for a, b in _PLAIN:
        text = text.replace(a, b)
    return text


def candidate_line(c):
    """One artist of the name, as a line of the box: the link, what the site says to tell them apart, how many
    releases and from when, and a few titles; only what the site gave."""
    line = f"* [{c['url']} {plain(c['name'])}]" + (f" ({plain(c['says'])})" if c.get("says") else "")
    parts = []
    if c.get("releases") is not None:
        years = c.get("years") or []
        when = "" if not years else (f", {years[0]}" if years[0] == years[-1] else f", {years[0]} to {years[-1]}")
        parts.append(f"{c['releases']} release" + ("" if c["releases"] == 1 else "s") + when)
    if c.get("titles"):
        parts.append(", ".join('"' + plain(t) + '"' for t in c["titles"]))
    return line + (": " + ": ".join(parts) if parts else "")


def which_boxes(asks):
    """The {{Which picker}} boxes a walk's questions make, one a site, each marked as a bot's and not yet checked
    (status=proposed, which the wiki's gate asks of a bot and Template:Which picker says on the box)."""
    out = []
    for site in SITES:
        mine = [a for a in asks if a["site"] == site and a["candidates"]]
        if not mine:
            continue
        lines, seen = [], set()
        for a in mine:
            for c in a["candidates"]:
                if c["url"] in seen:
                    continue
                seen.add(c["url"])
                lines.append(candidate_line(c))
            if a["found"] > len(a["candidates"]):
                lines.append(f"* and {a['found'] - len(a['candidates'])} more named {plain(a['name'])} that this walk did not look at")
        out.append("{{Which picker\n|status=proposed\n|site=" + site + "\n|1=\n" + "\n".join(lines) + "\n}}\n")
    return "".join(out)


def talk_note(title, w):
    """A walk's log as wikitext for its page's talk page: (heading, text). Every word a site or a page gave is made
    inert (plain()); links are made only from ids the walk took apart itself, and the page's own title."""
    utc = lambda t: t.replace("T", " ").replace("Z", " UTC")
    lines = ["<!-- walk note -->",
             f"Walked {utc(w['walked'])} by the [[PickiPedia:Artificial Dumb|Artificial Dumb]] (<code>tools/connectome_walk.py</code>)" +
             (f", asked for in [[:Category:Walk Requested]] {utc(w['requested'])}." if w.get("by", "category") == "category"
              else ", asked for by hand.")]
    if len(w.get("names", [])) > 1:
        lines.append("Looked up as: " + "; ".join(plain(n) for n in w["names"]) + ".")
    lines += [f"* {plain(n)}" for n in w.get("notes", [])]
    for ask in [a for a in w.get("asks", []) if a.get("candidates")]:
        lines.append(f"'''Which {plain(ask['name'])} is this?''' {ask['site']} has {ask['found']}. A link to the right one "
                     f"on [[:{title}]], or on this page outside these notes, answers it; then put the page back in Walk Requested.")
        lines += [candidate_line(c) for c in ask["candidates"]]
    sources = w.get("sources", [])
    if sources:
        lines.append(f"'''{len(sources)} source" + ("" if len(sources) == 1 else "s") + " added.''' The build fetches them and "
                     "reads who played on each over its next runs, into the bacon graphs.")
        lines.append('<div class="mw-collapsible mw-collapsed">')
        lines += [f"* [{SOURCE_URL[line.split(' ', 1)[0]]}{line.split(' ', 1)[1]} {line}]" for line in sources]
        lines.append("</div>")
    else:
        lines.append("No sources added.")
    lines.append("<!-- /walk note -->")
    return f"Walk of {w['walked'][:10]}", "\n".join(lines) + "\n"


def settle_talk(title, w, talk, stamp):
    """Write the walk's note on the page's talk page: w["talk"] says what came of it. With no login nothing is tried
    and nothing is said; a save the wiki refuses is wanted still, and tried again after RETRY_AFTER."""
    if talk is None:
        return
    heading, text = talk_note(title, w)
    try:
        rev = talk(title, heading, text, "Connectome walk (Artificial Dumb): what this walk found")
        w["talk"] = {"state": "written", "at": stamp(), "rev": rev}
    except Exception as e:
        w["talk"] = {"state": "wanted", "note": str(e)[:120], "tried": stamp()}


def talk_says(w):
    t = w.get("talk")
    return "" if not t else f"; talk page: {t['state']}" + (f" (revision {t['rev']})" if t.get("rev") else "") + (f" ({t['note']})" if t.get("note") else "")


def settle_box(title, w, boxed, links, prepend, stamp):
    """What becomes of a walk's question: w["box"] is set to what was done. Nothing is written where the page has a
    box already, where the page or its talk page now links an artist on each site that was asked about, or where
    there is no login; a failure to save is kept as wanted, for the next run."""
    asks = [a for a in w.get("asks", []) if a["candidates"]]
    if not asks:
        return
    if boxed:
        w["box"] = {"state": "the page has one", "at": stamp()}
        return
    asks = [a for a in asks if not links.get(SITES[a["site"]][0] + "-artist")]
    if not asks:
        w["box"] = {"state": "answered: the page links one", "at": stamp()}
        return
    if prepend is None:
        w["box"] = {"state": "wanted", "note": "no login for the wiki in this build; the candidates are in asks"}
        return
    sites = " and ".join(dict.fromkeys(a["site"] for a in asks))
    try:
        rev = prepend(title, which_boxes(asks), f"Connectome walk (Artificial Dumb): more than one artist of this name on {sites}; which is this?")
        w["box"] = {"state": "written", "at": stamp(), "rev": rev}
    except Exception as e:
        w["box"] = {"state": "wanted", "note": str(e)[:120], "tried": stamp()}


# ---------------------------------------------------------------------------
# The cache's files
# ---------------------------------------------------------------------------

def known_sources(paths):
    """Every source line in the files given (connectome_sources.txt's shape), comments and blanks left out."""
    out = set()
    for path in paths:
        if os.path.exists(path):
            out |= {l.strip() for l in open(path) if l.strip() and not l.lstrip().startswith("#")}
    return out


def _write(path, text):
    with open(path + ".part", "w") as f:
        f.write(text)
    os.replace(path + ".part", path)


def write_files(cache, walked):
    """walked.json, and walked_sources.txt and walked_names.txt made from it, the oldest walk first."""
    _write(os.path.join(cache, "walked.json"), json.dumps(walked, indent=1, ensure_ascii=False, sort_keys=True) + "\n")
    order = sorted(walked, key=lambda t: (walked[t]["walked"], t))
    src = ["# Sources the connectome build's walker added for Category:Walk Requested (tools/connectome_walk.py).",
           "# Not in git; each one under the page whose request added it. connectome_sources.txt's shape."]
    names, seen = [], set()
    for t in order:
        w = walked[t]
        src.append(f"# {t}: " + (f"put in the category {w['requested']}" if w.get("by", "category") == "category"
                                  else "asked for by hand") + f", walked {w['walked']}")
        src += w["sources"]
        for n in ([] if w.get("band") else w["names"]):       # a band's names reach the reader by its verified page
            if n.casefold() not in seen:
                seen.add(n.casefold())
                names.append(n)
    _write(os.path.join(cache, "walked_sources.txt"), "\n".join(src) + "\n")
    _write(os.path.join(cache, "walked_names.txt"), "".join(n + "\n" for n in names))


def run(cache, asked, facts, known_paths, budget=None, look=LOOKUPS, clock=time.monotonic, stamp=now_iso, by="category",
        prepend=None, swap=None, talk=None, waiting=None):
    """Walk the requests due, the oldest first, starting no new walk once budget seconds have gone; a walk started
    is finished. asked: [(page, when it was asked for)], from the category (by="category") or by hand ("hand", asked
    now). A page the wiki doesn't answer for waits for the next run. Writes the cache's files. Returns (walks,
    waiting, report lines).

    facts(title) -> (names, links), or with whether the page has a {{Which picker}} box, or with that and the set
    of the walk's categories the page is in. prepend: the wiki's editor (wiki_editor), or None with no login: then
    a walk's question waits in walked.json, and a later run that has a login writes it, while there is budget
    left. swap: the editor's .swap, moving a walked page from Walk Requested to Walked; None, and nothing moves.
    talk: the editor's .talk, writing each walk's note on its page's talk page; None, and nothing is written, and the
    walks wait for a run that has it.
    waiting(titles) -> {title: why} for the pages a person has yet to stand behind (waiting_for_a_person): those are
    not walked, nor counted as waiting for the next run, and walk_waiting.json says why. None, or a walk by hand, and
    nobody is asked."""
    full = {"now": False}
    prepend, swap, talk = (the_wiki_is_full(write, full) for write in (prepend, swap, talk))
    path = os.path.join(cache, "walked.json")
    walked = json.load(open(path)) if os.path.exists(path) else {}
    todo = due(asked, walked)
    start, done, report = clock(), 0, []
    if by == "category" and waiting is not None:
        held = waiting([t for t, _ in todo]) if todo else {}
        _write(os.path.join(cache, WAITING_FILE), json.dumps([{"page": t, "requested": ts, "why": held[t]} for t, ts in todo if t in held],
                                                             indent=1, ensure_ascii=False) + "\n")
        report += [f"{t}: not walked: {held[t]}" for t, _ in todo if t in held]
        todo = [(t, ts) for t, ts in todo if t not in held]
    for title, requested in todo:
        if budget is not None and clock() - start >= budget:
            break
        try:
            said = tuple(facts(title))
            names, links, boxed, cats = four(said)
        except Exception as e:
            report.append(f"{title}: not walked, the wiki didn't answer ({e}); next run")
            continue
        known = known_sources(known_paths) | {s for t, w in walked.items() if t != title for s in w["sources"]}
        asks = []
        sources, notes = walk_one(title, names, links, known, look, asks, clock, band=len(said) > 4 and bool(said[4]))
        walked[title] = {"requested": requested, "by": by, "walked": stamp(), "names": names, "sources": sources,
                         "notes": notes}
        if len(said) > 4 and said[4]:
            walked[title]["band"] = True
        if asks:
            walked[title]["asks"] = asks
            settle_box(title, walked[title], boxed, links, prepend, stamp)
        write_files(cache, walked)                           # the walk is kept before the page is moved: a move that fails loses nothing
        settle_talk(title, walked[title], talk, stamp)       # its note before the move, so the history reads as it happened
        write_files(cache, walked)
        if by == "category":                                 # the box first, then out of the queue: the page reads top to bottom as it happened
            settle_category(title, walked[title], swap, stamp)
            write_files(cache, walked)
        done += 1
        report.append(f"{title}: {len(sources)} sources ({'; '.join(notes)})" + box_says(walked[title]) + talk_says(walked[title])
                      + category_says(walked[title]))
    # Questions an earlier run could not put on their pages (no login then, or the wiki said no): now, one by one.
    # A page someone has taken out of both categories since is not asked which (re's review; the walk itself moves
    # a page from one to the other, and that drops nothing).
    for title in sorted(t for t, w in walked.items() if (w.get("box") or {}).get("state") == "wanted"):
        if by != "category":
            break                                            # a walk by hand settles only what it walked
        if prepend is None or full["now"] or (budget is not None and clock() - start >= budget):
            break
        if too_soon(walked[title]["box"], stamp()):
            continue                                         # the wiki said no not long ago (or in this very run)
        try:
            names, links, boxed, cats = four(facts(title))
        except Exception as e:
            report.append(f"{title}: its question waits, the wiki didn't answer ({e})")
            continue
        if cats is not None and not cats:
            walked[title]["box"] = {"state": "dropped: the page is in neither category", "at": stamp()}
        else:
            settle_box(title, walked[title], boxed, links, prepend, stamp)
        write_files(cache, walked)
        report.append(f"{title}: the question from its walk of {walked[title]['walked']}" + box_says(walked[title]))
    # Walks whose note is not on the talk page yet (done before there was a login, or the wiki said no): now, the
    # oldest first. Only the newest walk of a page is kept, so that is the one written.
    for title in sorted((t for t, w in walked.items() if (w.get("talk") or {}).get("state") != "written"),
                        key=lambda t: (walked[t]["walked"], t)):
        if by != "category" or talk is None or full["now"] or (budget is not None and clock() - start >= budget):
            break
        if too_soon(walked[title].get("talk"), stamp()):
            continue
        settle_talk(title, walked[title], talk, stamp)
        write_files(cache, walked)
        report.append(f"{title}: the note of its walk of {walked[title]['walked']}" + talk_says(walked[title]))
    # Pages still in Walk Requested whose walk is done: walked before there was a login, or before the walk moved
    # pages at all, or the wiki refused the move. Out of the queue now, one by one.
    for title, requested in sorted(asked):
        w = walked.get(title)
        if by != "category" or swap is None or full["now"] or (budget is not None and clock() - start >= budget):
            break
        if not w or requested > w.get("requested", "") or (w.get("category") or {}).get("at", "") >= w["walked"]:
            continue                                         # never walked, or due a walk, or moved since this walk
        if too_soon(w.get("category"), stamp()):
            continue
        settle_category(title, w, swap, stamp)
        write_files(cache, walked)
        report.append(f"{title}: walked {w['walked']}" + category_says(w))
    if not os.path.exists(os.path.join(cache, "walked_sources.txt")):
        write_files(cache, walked)
    return done, len(todo) - done, report


def four(facts):
    """What a page says, whichever shape it came in: names, links, whether it has a box (no, if unsaid), and the
    set of the walk's categories it is in (None, if unsaid: then nothing is concluded from it)."""
    facts = tuple(facts)
    return facts[0], facts[1], facts[2] if len(facts) > 2 else False, facts[3] if len(facts) > 3 else None


def the_wiki_is_full(write, full):
    """One of the editor's writes, stopped for the rest of this run once the wiki has said TOO_FAST to any of them.

    The wiki lets an account save so many times a minute and no more (MediaWiki's own limit: a bot is under it
    unless its group has noratelimit, and PickiPedia's has not). The first run with a login had 40 walks' notes to
    write: 45 saves went in over eight seconds, the wiki said ratelimited to the 46th, and the run asked it 37 times
    more, each refused, each then waiting RETRY_AFTER (6 Dec 2026, build 100855). So: after the first such word
    nothing more is asked of the wiki in this run, what is left says why, and it is all tried at the next run
    (too_soon), five minutes on, when the minute has long passed."""
    if write is None:
        return None

    def paced(*a):
        if full["now"]:
            raise RuntimeError("the wiki said " + TOO_FAST + " earlier in this run; not asked")
        try:
            return write(*a)
        except Exception as e:
            full["now"] = full["now"] or TOO_FAST in str(e)
            raise
    return paced


def too_soon(entry, now):
    """Whether a save the wiki refused was refused too lately to try again: within RETRY_AFTER, unless the wiki only
    said it came too fast (TOO_FAST). That one is tried at the next run."""
    tried = (entry or {}).get("tried")
    return bool(tried) and TOO_FAST not in (entry.get("note") or "") and since(tried, now) < RETRY_AFTER


def settle_category(title, w, swap, stamp):
    """Take a walked page out of Walk Requested and into Walked: w["category"] says what came of it. With no login
    nothing is tried and nothing is said. A save the wiki refuses (an edit made meanwhile, say) is wanted still,
    and tried again after RETRY_AFTER."""
    if swap is None:
        return
    try:
        rev = swap(title, "Connectome walk (Artificial Dumb): walked, so out of Walk Requested and into Walked. Put Walk Requested back to walk again.")
        w["category"] = ({"state": "left: " + rev, "tried": stamp()} if isinstance(rev, str) else
                         {"state": "moved to Walked", "at": stamp(), "rev": rev})
    except Exception as e:
        w["category"] = {"state": "wanted", "note": str(e)[:120], "tried": stamp()}


def category_says(w):
    c = w.get("category")
    return "" if not c else f"; category: {c['state']}" + (f" (revision {c['rev']})" if c.get("rev") else "") + (f" ({c['note']})" if c.get("note") else "")


def since(then, now):
    """Seconds from one of the walk's own stamps to another."""
    at = lambda t: datetime.datetime.strptime(t, "%Y-%m-%dT%H:%M:%SZ")
    return (at(now) - at(then)).total_seconds()


def box_says(w):
    box = w.get("box")
    if not box:
        return ""
    return f"; Which picker box: {box['state']}" + (f" (revision {box['rev']})" if box.get("rev") else "") + (f" ({box['note']})" if box.get("note") else "")


# ---------------------------------------------------------------------------
# The log, as a page
# ---------------------------------------------------------------------------

SOURCE_URL = {"discogs": "https://www.discogs.com/release/", "mb": "https://musicbrainz.org/release/",
              "lma": "https://archive.org/details/"}
LOG_NAMES_SHOWN = 12
LOG_STYLE = """
:root { color-scheme: light dark; }
body { font: 16px/1.5 system-ui, sans-serif; max-width: 46rem; margin: 0 auto; padding: 1rem; }
h1 { font-size: 1.5rem; margin-bottom: 0; } h2 { font-size: 1.15rem; margin: 2rem 0 .2rem; border-top: 1px solid #8886; padding-top: 1rem; }
p, ul { margin: .3rem 0; } ul { padding-left: 1.3rem; } small, .when { opacity: .75; }
.tag { font-size: .75rem; border: 1px solid; border-radius: 1rem; padding: 0 .5rem; vertical-align: middle; }
.waits { border-left: 4px solid #c77700; padding-left: .6rem; }
summary { cursor: pointer; } li.none { opacity: .7; }
"""


def source_states(sources, raw, db):
    """[(source line, "waiting" | "fetched" | "read", the names the store read off it)] for a walk's sources: a
    source is fetched when the cache has its file, and read when the store has a row for it. raw: the cache's raw
    directory, or None; db: the store's connectome.sqlite, or None. Without them nothing is claimed ("")."""
    names = {}
    if db and os.path.exists(db):
        con = sqlite3.connect(db)
        try:
            for line in sources:
                kind, ident = line.split(" ", 1)
                target = f"{kind}:{ident}"
                if con.execute("SELECT 1 FROM targets WHERE id = ?", (target,)).fetchone():
                    names[line] = [r[0] for r in con.execute(
                        "SELECT DISTINCT person FROM credits WHERE target = ? ORDER BY person", (target,))]
        finally:
            con.close()
    out = []
    for line in sources:
        kind, ident = line.split(" ", 1)
        if line in names:
            state = "read"
        elif not raw:
            state = ""
        elif (glob.glob(os.path.join(raw, "lma", "*", glob.escape(ident) + ".json")) if kind == "lma" else
              os.path.exists(os.path.join(raw, kind, ident + ".json"))):
            state = "fetched"
        else:
            state = "waiting"
        out.append((line, state, names.get(line, [])))
    return out


def log_page(walked, raw=None, db=None, wiki="https://pickipedia.xyz/", written=None, waiting=()):
    """Every walk in walked.json as one HTML page, the newest first, under the requests waiting for a person.
    Everything a site or a page said is escaped."""
    e = html.escape
    page_url = lambda t: wiki.rstrip("/") + "/wiki/" + quote(t.replace(" ", "_"), safe=":/()',")
    link = lambda url, text: f'<a href="{e(url, quote=True)}">{e(text)}</a>'
    some = lambda n, one, many=None: f"{n} {one if n == 1 else many or one + 's'}"
    out = ["<!doctype html>", '<html lang="en"><head><meta charset="utf-8">',
           '<meta name="viewport" content="width=device-width, initial-scale=1">',
           "<title>The walk's log</title>", f"<style>{LOG_STYLE}</style></head><body>",
           "<h1>The walk's log</h1>",
           f'<p class="when">{some(len(walked), "walk")}, the newest first; written {e(written or now_iso())} by the wiki\'s build '
           f'(every five minutes). A page is walked when it is put in {link(page_url("Category:Walk Requested"), "Category:Walk Requested")} '
           f'and a person has verified it. '
           f'The same, for a machine: {link("walked.json", "walked.json")}.</p>']
    if waiting:
        out.append('<div class="waits"><p><b>Waiting for a person</b></p><ul>' + "".join(
            f'<li>{link(page_url(w["page"]), w["page"])}, asked for {e(w["requested"])}: {e(w["why"])}.</li>' for w in waiting) + "</ul></div>")
    for title in sorted(walked, key=lambda t: (walked[t].get("walked", ""), t), reverse=True):
        w = walked[title]
        out.append(f'<h2>{link(page_url(title), title)}' + (' <span class="tag">band</span>' if w.get("band") else "") + "</h2>")
        if w.get("by", "category") == "category":
            took = since(w["requested"], w["walked"])
            out.append(f'<p class="when">Put in the category {e(w["requested"])}; walked {e(w["walked"])}, '
                       f'{int(took // 60)} min {int(took % 60)} s later.</p>')
        else:
            out.append(f'<p class="when">Asked for by hand; walked {e(w["walked"])}.</p>')
        if len(w.get("names", [])) > 1:
            out.append("<p>Looked up as: " + e("; ".join(w["names"])) + ".</p>")
        out.append("<ul>" + "".join(f"<li>{e(n)}</li>" for n in w.get("notes", [])) + "</ul>")
        for ask in [a for a in w.get("asks", []) if a.get("candidates")]:
            rows = []
            for c in ask["candidates"]:
                years = c.get("years") or []
                about = [some(c["releases"], "release")] if "releases" in c else []
                about += [str(years[0]) if years[0] == years[-1] else f"{years[0]} to {years[-1]}"] if years else []
                about += [c["says"]] if c.get("says") else []
                about += ["; ".join(c["titles"])] if c.get("titles") else []
                rows.append(f'<li>{link(c["url"], c["url"])}' + (": " + e(", ".join(about)) if about else "") + "</li>")
            out.append(f'<div class="waits"><p><b>Which {e(ask["name"])} is this?</b> {e(ask["site"])} has {ask["found"]}. '
                       f"A link to the right one, on the page or its talk page, answers it; then put the page back in "
                       f"Walk Requested.</p><ul>{''.join(rows)}</ul></div>")
        box, cat = w.get("box"), w.get("category")
        if box:
            out.append(f'<p>The question, as a box on the page: {e(box["state"])}' +
                       (f' ({e(box["note"])})' if box.get("note") else "") + ".</p>")
        if w.get("talk"):
            t = w["talk"]
            out.append(f'<p>The note on {link(page_url("Talk:" + title), "the talk page")}: {e(t["state"])}' +
                       (f' ({e(t["note"])})' if t.get("note") else "") + ".</p>")
        if cat:
            out.append(f'<p>The page\'s category: {e(cat["state"])}' + (f' ({e(cat["note"])})' if cat.get("note") else "") + ".</p>")
        elif w.get("by", "category") == "category":
            out.append("<p>The page was not moved to Category:Walked: that walk had no login for the wiki.</p>")
        states = source_states(w.get("sources", []), raw, db)
        if not states:
            out.append("<p>No sources added.</p>")
            continue
        count = lambda s: sum(1 for _, state, _ in states if state == s)
        people = sorted({n for _, _, names in states for n in names})
        said = [f"{count('read')} read into the store"] if db else []
        said += [f"{count('fetched')} fetched, nothing read into the store",
                 f"{count('waiting')} waiting to be fetched"] if raw else []
        out.append(f"<p><b>{some(len(states), 'source')} added</b>" + (": " + "; ".join(said) if said else "") + ".</p>")
        if db:
            out.append(f"<p>{some(len(people), 'name')} read off them" +
                       (": " + e("; ".join(people[:LOG_NAMES_SHOWN])) +
                        (f"; and {len(people) - LOG_NAMES_SHOWN} more" if len(people) > LOG_NAMES_SHOWN else "") if people else "") + ".</p>")
        rows = []
        for line, state, names in states:
            kind, ident = line.split(" ", 1)
            what = {"read": some(len(names), "name"), "fetched": "fetched, nothing read", "waiting": "waiting to be fetched", "": ""}[state]
            rows.append(f'<li class="{"none" if state != "read" or not names else "has"}">{link(SOURCE_URL[kind] + ident, line)}'
                        + (f" <small>{e(what)}</small>" if what else "") + "</li>")
        out.append(f"<details><summary>The {some(len(states), 'source')}</summary><ul>{''.join(rows)}</ul></details>")
    out.append("</body></html>")
    return "\n".join(out) + "\n"


def main(argv):
    ap = argparse.ArgumentParser(description="Walk whoever is in Category:Walk Requested (Artificial Dumb).")
    ap.add_argument("--cache", required=True, help="the connectome cache: walked.json and the walked_* files go here")
    ap.add_argument("--wiki", default="https://pickipedia.xyz/")
    ap.add_argument("--budget", type=float, metavar="SECONDS", help="start no walk after this long; the rest wait")
    ap.add_argument("--sources", nargs="*", default=[os.path.join(HERE, "connectome_sources.txt")],
                    help="sources files the store already reads: what's in them isn't added again")
    ap.add_argument("--request", action="append", default=[], metavar="PAGE",
                    help="walk this page now, in the category or not (repeatable)")
    ap.add_argument("--no-edit", action="store_true",
                    help="write nothing to the wiki, login or not: no Which picker box, and no page moved to Walked")
    ap.add_argument("--log", metavar="FILE", help="write every walk in the cache as a page a person can read, and walk nobody")
    ap.add_argument("--raw", metavar="DIR", help="with --log: the cache's raw directory, to say which sources are fetched")
    ap.add_argument("--db", metavar="FILE", help="with --log: the store's connectome.sqlite, to say what was read off each source")
    args = ap.parse_args(argv[1:])
    os.makedirs(args.cache, exist_ok=True)
    if args.log:
        path = os.path.join(args.cache, "walked.json")
        walked = json.load(open(path)) if os.path.exists(path) else {}
        path = os.path.join(args.cache, WAITING_FILE)
        waiting = json.load(open(path)) if os.path.exists(path) else []
        _write(args.log, log_page(walked, args.raw, args.db, args.wiki, waiting=waiting))
        print(f"Connectome walk: the log of {len(walked)} walks is written")
        return 0
    wiki_get = wiki_getter(args.wiki)
    user, password = os.environ.get(BOT_USER, ""), os.environ.get(BOT_PASSWORD, "")
    prepend = wiki_editor(args.wiki, user, password) if user and password and not args.no_edit else None
    asked = [(t, now_iso()) for t in args.request] if args.request else requests(wiki_get)
    done, waiting, report = run(args.cache, asked, lambda t: page_facts(wiki_get, t), args.sources, args.budget,
                                by="hand" if args.request else "category", prepend=prepend,
                                swap=prepend.swap if prepend else None, talk=prepend.talk if prepend else None,
                                waiting=lambda titles: waiting_for_a_person(wiki_get, titles))
    print(f"Connectome walk: {done} walked" + (f"; {waiting} waiting for the next run" if waiting else "")
          + "".join("\n  " + r for r in report))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
