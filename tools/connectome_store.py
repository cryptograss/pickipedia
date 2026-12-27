#!/usr/bin/env python3
"""
Connectome store: credits, one row per person per source per target, kept off the wiki.

    python3 tools/connectome_store.py fetch --discogs 34168519 --mb 073bfbd6-... --raw DIR
    python3 tools/connectome_store.py build --raw DIR --arthel ../arthel/src/data \\
        --lma-names names.txt --out credits.jsonl --db connectome.sqlite
    python3 tools/connectome_store.py together "Justin Holmes" --db connectome.sqlite

Justin, #connectome, 11 Nov 2026: develop the data structure before the wiki;
record which tracks a credit covers; get a few thousand nodes to query.

The atom is a credit:

  person      the name as the source wrote it (never merged; see the people table)
  mbid        MusicBrainz's id for the person, when the source gives one
  roles       instruments or parts, as written
  target      {"kind": "record" | "show", "id", "title", "date"}; a record also carries
              "formats", what the source says it came out on ("CD (Album)", "Vinyl (LP)"; for a tape,
              "archive.org collection: etree"),
              as written: the release tier is read from this, and nothing is guessed
  scope       how far the credit reaches: track | release (records);
              song | song? | show | stage | bill | festival | none (LMA shows)
  tracks      [{"position", "title"}] the credit covers; [] when it covers the whole
              target or the source doesn't say
  source      the URL the credit was read from (a release page, a YAML file, an item)
  source_kind Discogs | MusicBrainz | arthel | LMA | Smithsonian (the Folklife catalog: folkways.py)
  excerpt     for LMA, the line as the taper wrote it
  read_by     which reader produced it

A band is not a credit. Its page's stints (who was a member, playing what, from when until when, by what source)
are kept beside the credits, in `bands` and `stints`, and only as far as a person has verified them. A stint says
who you'd expect to see; it puts nobody on a stage and ties nobody to anybody (Cryptograss:Bacon graphs/Bands).

Several sources agreeing make several rows. Nothing here judges; each row is
what one reader said about one source. Raw responses are kept under --raw so a
build never refetches.

A fetch can be given a budget of seconds (fetch --budget 20). Past it, the sources
the cache still lacks wait for the next run, so a long list of new ones comes in
over several builds and nothing queues behind it.
"""
import argparse
import datetime
import glob
import html
import json
import os
import re
import sqlite3
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from urllib.parse import quote

import recording_credits as sideman
import folkways as folkways_dumb
import homeplace
import lma_lineup

DISCOGS_PAGE = "https://www.discogs.com/release/"
MB_PAGE = "https://musicbrainz.org/release/"
MB_INC = "artist-credits+release-groups+recordings+artist-rels+recording-level-rels+url-rels"


def credit(person, roles, target, scope, tracks, source, source_kind, read_by, mbid=None, excerpt=None, **extra):
    row = {"person": person.strip(), "mbid": mbid, "roles": sorted({r for r in roles if r}),
           "target": target, "scope": scope, "tracks": tracks, "source": source,
           "source_kind": source_kind, "read_by": read_by}
    if excerpt is not None:
        row["excerpt"] = excerpt
    row.update(extra)
    return row


# ---------------------------------------------------------------------------
# Readers: raw source document -> credits
# ---------------------------------------------------------------------------

def carrier(name, descriptions=()):
    """A format as the source wrote it: its name, and what the source says about it."""
    name = str(name or "").strip()
    said = [str(d).strip() for d in descriptions or () if str(d).strip()]
    return name + (" (" + ", ".join(said) + ")" if name and said else "")


def from_discogs(release):
    rid = str(release["id"])
    artist = ", ".join(sideman.strip_discogs_suffix(a["name"]) for a in release.get("artists", []))
    formats = [carrier(f.get("name"), f.get("descriptions")) for f in release.get("formats") or []]
    target = {"kind": "record", "id": f"discogs:{rid}", "title": release.get("title", ""),
              "date": str(release.get("released") or release.get("year") or ""), "artist": artist,
              "group": f"discogs-master:{release['master_id']}" if release.get("master_id") else f"discogs:{rid}",
              "formats": [f for f in formats if f]}
    return [credit(r["name"], r["roles"], target, r["scope"], r["tracks"], DISCOGS_PAGE + rid, "Discogs",
                   "recording_credits.discogs_credit_rows",
                   **({"tracks_as_written": r["tracks_as_written"]} if "tracks_as_written" in r else {}))
            for r in sideman.discogs_credit_rows(release)]


# ---------------------------------------------------------------------------------------------------------------
# Work of other kinds than picking (Justin, #connectome, 10 Dec 2026, 23:40Z: "'picked with' is special and
# sacred - I don't want to create a situation where 'picked with' gets mistaken for any other kind of connection.
# However... other connections are extremely meaningful as well"; 23:53Z, of the rule below: "Go with it").
#
# The rule: a line joins two people who did the same work on the same thing. Two who wrote one song are joined, by
# writing; whoever plays that song is joined to the others who played it, never to its writers.
#
# So this work is kept apart by construction: its own rows (never a credit), its own table (`works`), its own
# pairs (work_pairs). Nothing that reads credits, targets or pairs sees any of it, and no Bacon number counts it.
# The first kind is `wrote`, from what Discogs says of a track; nothing draws it yet.
# ---------------------------------------------------------------------------------------------------------------
def works_from_discogs(release):
    """Who wrote which track of one Discogs release: [{person, work: "wrote", roles, target, record, position, title,
    part, source, source_kind, read_by}]. `target` is the release's id as the store names it, whether or not anybody
    is credited as playing on it; `part` is the song of a medley's track a credit names, '' otherwise."""
    rid = str(release["id"])
    return [{"person": r["name"], "work": "wrote", "roles": r["roles"], "target": f"discogs:{rid}",
             "record": release.get("title", ""), "position": r["position"], "title": r["title"], "part": r["part"],
             "source": DISCOGS_PAGE + rid, "source_kind": "Discogs", "read_by": "recording_credits.discogs_writing_rows"}
            for r in sideman.discogs_writing_rows(release)]


def works(raw):
    """Every work of another kind than picking that the raw files say, in the files' order."""
    rows = []
    for fn in sorted(glob.glob(os.path.join(raw, "discogs", "*.json"))):
        rows += works_from_discogs(json.load(open(fn)))
    return rows


def work_pairs(rows):
    """Each two people who did the same work on the same thing: [{a, b, work, things: [[target, position, title,
    part]]}], names sorted, one row a pair a kind of work. The thing is one track of one release as its source numbers
    it (one song of it, where the track is a medley and the credits say which): the same song on another record is
    another thing, and the pair is still one row."""
    by_thing = {}
    for r in rows:
        by_thing.setdefault((r["work"], r["target"], r["position"], r["title"], r.get("part", "")), set()).add(r["person"])
    found = {}
    for (work, target, position, title, part), people in sorted(by_thing.items()):
        names = sorted(people)
        for i, a in enumerate(names):
            for b in names[i + 1:]:
                found.setdefault((work, a, b), []).append([target, position, title, part])
    return [{"a": a, "b": b, "work": work, "things": things} for (work, a, b), things in sorted(found.items())]


def from_mb(release):
    rg = release.get("release-group") or {}
    formats = [carrier(m.get("format")) for m in release.get("media") or []]
    target = {"kind": "record", "id": f"mb:{release['id']}", "title": release.get("title", ""),
              "date": release.get("date", ""), "artist": sideman.credit_line(release.get("artist-credit", [])),
              "group": f"mb-group:{rg['id']}" if rg.get("id") else f"mb:{release['id']}",
              "formats": sorted({f for f in formats if f})}
    return [credit(r["name"], r["roles"], target, r["scope"], r["tracks"], MB_PAGE + release["id"], "MusicBrainz",
                   "recording_credits.mb_credit_rows", mbid=r.get("mbid"))
            for r in sideman.mb_credit_rows(release)]


# arthel's artist ids, as a person who knows has named them: the id is what a show's file name starts with.
ARTHEL_ARTISTS = {"0": "Justin Holmes and the Immutable String Band"}


def said(value):
    """One line of what a source gave for a field: the first of a list, trimmed; '' for nothing or a placeholder."""
    if isinstance(value, list):
        value = value[0] if value else ""
    value = re.sub(r"\s+", " ", str(value or "")).strip(" ,;")
    return "" if value.lower() in {"unknown", "n/a", "na", "none", "?", "tba"} else value


def from_arthel(data_dir):
    """Studio cuts (songs_and_tunes) and shows, from arthel's YAML, through Homeplace's readers."""
    import yaml
    rows = []
    songs = os.path.join(data_dir, "songs_and_tunes")
    for fn in sorted(glob.glob(os.path.join(songs, "*.yaml"))):
        with open(fn) as f:
            data = yaml.safe_load(f) or {}
        stem = os.path.basename(fn)[:-5]
        src = homeplace.ARTHEL_BLOB + "songs_and_tunes/" + os.path.basename(fn)
        title = data.get("title") or stem
        for record_title, date, people in homeplace.arthel_cuts(stem, data, src):
            target = {"kind": "record", "id": "arthel:" + sideman.normalize_title(record_title), "title": record_title,
                      "date": str(date or ""), "artist": "", "group": "arthel:" + sideman.normalize_title(record_title)}
            for name, inst in people.items():
                rows.append(credit(name, inst, target, "track", [{"position": "", "title": title}], src, "arthel",
                                   "homeplace.arthel_cuts"))
    shows = os.path.join(data_dir, "shows")
    for fn in sorted(glob.glob(os.path.join(shows, "*.yaml"))):
        with open(fn) as f:
            data = yaml.safe_load(f) or {}
        src = homeplace.ARTHEL_BLOB + "shows/" + os.path.basename(fn)
        stem = os.path.basename(fn)[:-5]
        rec = homeplace.arthel_show(stem, data, src)
        target = arthel_night(stem, data, rec)
        for name, p in rec["people"].items():
            for scope in sorted(p["scopes"]):
                rows.append(credit(name, p["roles"], target, scope, [], src, "arthel", "homeplace.arthel_show"))
    return rows


def arthel_night(stem, data, rec=None):
    """One of arthel's shows as the store's target, whoever its file names, and whether it names anybody.

    Who played it: arthel names a show's artist only by the id its file name starts with. Its YAML's venue was
    standing in as the artist, so the graph named these shows by their title. Artist 0 is Justin Holmes and the
    Immutable String Band (Justin, #connectome, 15 Nov 2026); an id nobody has said stays unnamed (0_7: two ETHPrague
    shows, 2025), and that show goes by its title as before. Where it was, as its file says: the venue, and the town
    with its region ("Barcelona, Catalonia"). (Justin, #connectome, 21 Nov 2026: "if the name of the show (festival
    or if the show itself has a name), city and venue are available, display them in various relevant places.")"""
    rec = rec or homeplace.arthel_show(stem, data, homeplace.ARTHEL_BLOB + "shows/" + stem + ".yaml")
    return {"kind": "show", "id": "arthel:" + rec["id"], "title": rec["title"], "date": rec["date"],
            "artist": ARTHEL_ARTISTS.get(stem.split("-")[0], ""), "group": "arthel:" + rec["id"],
            "venue": said(data.get("venue")),
            "city": ", ".join(x for x in (said(data.get("locality")), said(data.get("region1"))) if x),
            "poster": arthel_poster(stem, data)}


def arthel_nights(data_dir):
    """{a show file's stem: its target} for every show arthel has a file of: those that name nobody too."""
    import yaml
    out = {}
    for fn in sorted(glob.glob(os.path.join(data_dir, "shows", "*.yaml"))):
        with open(fn) as f:
            data = yaml.safe_load(f) or {}
        stem = os.path.basename(fn)[:-5]
        out[stem] = arthel_night(stem, data)
    return out


# A show's wiki page and its file in arthel are one night (magent, #merch.table, 27 Dec 2026: the Bundy Museum night
# stood on /bacon/ twice, as arthel:show:0-25254342 and wiki:Show:JustinHolmes-25254342, and its set stones hung on the
# first alone; Justin, there, 03:01Z, of the merch table at Dee's: "they need to see their newly purchased merch appear
# on it while they're still standing there"). The two are told to be one by the number both names end in. That number
# is the show's name and not its hour: the Bundy page's own blockheight is 25247741, and a show to come is named by a
# block somebody reckoned ahead.
SHOW_PAGE = "show page: "                    # among a night's formats: the Show: page that is the same night
ENDS_IN_NUMBER = re.compile(r"-(\d+)$")


def one_night(rows, releases, arthel=None, say=print):
    """Each Show: page whose name ends in the number one of arthel's show files ends in, made one night with it.

    The night goes by the file's id, arthel:show:<stem>: the set stones are struck under that (set_stones.attach), and
    every link to one of our shows already says it. Its name, its block, whose it was, where and its poster are the
    file's; what the file leaves empty the page says, and the page's bands are the night's. Both sources' credits stand
    on it, so a file that names nobody (a show to come) is a night as soon as a person has verified who the page puts
    on its stage. The page is said among the night's formats (SHOW_PAGE), and connectome_graph answers to the page's
    old key by it (aka), so a link to wiki:Show:... still finds the night.

    A number two of arthel's files end in pairs nothing: the page stays a night of its own, and the build says so."""
    if not arthel:
        return rows
    files = arthel_nights(arthel)
    stems = {}
    for stem in files:
        stems.setdefault(stem.rpartition("-")[2], []).append(stem)
    twin = {}                                              # the page's id -> the file's stem
    for rel in sorted((r for r in releases if r.get("show")), key=lambda r: r["show"]):
        m = ENDS_IN_NUMBER.search(rel["show"].strip())
        found = stems.get(m.group(1), []) if m else []
        if len(found) == 1:
            twin["wiki:" + rel["show"]] = found[0]
        elif found:
            say(f"{rel['show']}: {len(found)} of arthel's shows end in {m.group(1)} ({', '.join(found)}), so it stays a night of its own")
    pages = {}
    for r in rows:
        if r["target"]["id"] in twin:
            pages.setdefault(r["target"]["id"], r["target"])
    nights = {}                                            # the file's id -> the one target both go by
    for page_id in sorted(pages):
        page, stem = pages[page_id], twin[page_id]
        night = nights.setdefault("arthel:show:" + stem, dict(files[stem]))
        for k in ("artist", "venue", "poster"):
            night[k] = night.get(k) or page.get(k) or ""
        if page.get("bands") and not night.get("bands"):
            night["bands"] = page["bands"]
        night["formats"] = list(night.get("formats") or []) + [SHOW_PAGE + page_id[len("wiki:"):]]
        say(f"{page_id[len('wiki:'):]} and arthel's {stem} are one night: {night['id']}")
    for r in rows:
        t = r["target"]["id"]
        if t in pages:
            r["target"] = nights["arthel:show:" + twin[t]]
        elif t in nights:
            r["target"] = nights[t]
    return rows


# A show's poster (Justin, #connectome, 22 Nov 2026, 00:45Z: "Many of the shows (at least my shows) have posters on
# arthel. Have we captured these as part of the dataset? It'd be nice to show them. I wonder if other show posters
# are available as well, eg on archive.org?"; 00:46Z, posters and the tapers' cover art both). arthel's are put on
# the wiki as File:Show poster <show id>.<its extension>, so the wiki makes the small ones; the build draws one only
# where the wiki has it. A tape's is an image uploaded with it: one named a poster or a flyer first, else the cover
# or folder art its taper chose; archive.org's IIIF service gives it small. Nothing else is taken for one: a photo
# called IMG_2754 may be anything.
POSTER_NAMES = (re.compile(r"poster|flyer|flier", re.I), re.compile(r"cover|folder", re.I))
IMAGE = re.compile(r"\.(jpe?g|png|gif)$", re.I)
IIIF = "https://iiif.archive.org/image/iiif/3/{ident}%2F{name}/full/!240,240/0/default.jpg"


def arthel_poster(stem, data):
    """The wiki file arthel's show poster goes by, where its YAML names one: '' where it names none."""
    path = said(data.get("poster"))
    ext = os.path.splitext(path)[1].lower()
    return f"Show poster {stem}{ext}" if path and ext else ""


def tape_poster(item):
    """A small picture of the poster an archive.org item carries, or of its taper's cover art: '' for neither."""
    ident = item.get("metadata", {}).get("identifier", "")
    names = [f.get("name", "") for f in item.get("files") or [] if isinstance(f, dict) and f.get("source") == "original"
             and IMAGE.search(f.get("name", "")) and not re.match(r"(__ia|thumb)", os.path.basename(f.get("name", "")), re.I)]
    for want in POSTER_NAMES:
        for name in sorted(names):
            if want.search(os.path.basename(name)):
                return IIIF.format(ident=quote(ident, safe=""), name=quote(name, safe=""))
    return ""


# A track whose /Metadata page says `state: production` belongs in the connectome (Justin, #connectome, 22 Nov
# 2026, 00:58Z: "for now I think if something is `state:production` we want to treat that as something that
# belongs in the connectome"). Its ensemble is who played it, its Release page's `title` what it is called. Read
# off the wiki by `releases` into a file, so the store is built again when a track is tagged or its ensemble
# changes (the file is in the stage's KEY). A track arthel already holds as a studio cut (August, Paint Exchange:
# a song of that name in songs_and_tunes) is left to arthel, or the graph would have it twice.
RELEASE_PAGE = "https://pickipedia.xyz/wiki/Release:"
VIDEO = "video: "                                               # among a show's formats: a video of it, and that video's licence
LICENCE, LICENCE_SOURCE = "licence: ", "licence source: "      # among a target's formats (connectome_graph.licence_of)
WIKI_PAGE = "https://pickipedia.xyz/wiki/"
READY = "production"


def fetch_releases(wiki, get=None):
    """What the wiki itself says was played, for the store: every Release whose /Metadata says `state: production`
    ({cid, title, ensemble}); every video Release that names two or more performers ({video: cid, title, performers,
    venue, block}), or that says which show it is of ({..., of: the show's id, by: who filmed it}); every Show: page ({show: title, artist, venue, block, day, ensemble}); and every band's page
    ({band: title, kind, leader, offshoot_of, billed_as, stints}), as far as a person has verified it. By cid, then
    by title."""
    import yaml
    get = get or (lambda q: json.load(urllib.request.urlopen(urllib.request.Request(
        wiki.rstrip("/") + "/api.php?" + urllib.parse.urlencode(dict(q, format="json", formatversion=2)),
        headers={"User-Agent": "pickipedia-connectome/1.0"}), timeout=30)))
    titles, cont = [], {}
    while True:
        r = get(dict({"action": "query", "list": "allpages", "apnamespace": 3004, "aplimit": 500}, **cont))
        titles += [p["title"] for p in r["query"]["allpages"]]
        if "continue" not in r:
            break
        cont = r["continue"]
    texts = {}
    for i in range(0, len(titles), 50):               # fifty a request: the most the API gives content for
        r = get({"action": "query", "titles": "|".join(titles[i:i + 50]), "prop": "revisions", "rvprop": "content",
                 "rvslots": "main"})
        for p in r["query"]["pages"]:
            if p.get("revisions"):
                texts[p["title"]] = p["revisions"][0]["slots"]["main"]["content"]

    def yml(text):
        try:
            d = yaml.safe_load(text or "")
        except yaml.YAMLError:
            return {}
        return d if isinstance(d, dict) else {}
    def licensed(cid, up=3):
        """What a Release says its licence is, and the page that states it (`license`, the licence's own address;
        `license_source`: magent, #connectome, 2 Dec 2026, 00:35Z, for the Creative Commons records delivered from
        Bandcamp). A track with none of its own has its record's (`parent_release`). ('', '') where none says."""
        rel = yml(texts.get("Release:" + cid))
        if said(rel.get("license")):
            return said(rel.get("license")), said(rel.get("license_source"))
        parent = said(rel.get("parent_release"))
        return licensed(parent, up - 1) if parent and parent != cid and up else ("", "")

    out = []
    for t in sorted(texts):
        if not t.endswith("/Metadata"):
            continue
        meta = yml(texts[t])
        state = {str(k).lower(): v for k, v in meta.items()}.get("state")      # Justin wrote "State:" on one
        if str(state or "").strip().lower() != READY:
            continue
        cid = t[len("Release:"):-len("/Metadata")]
        ens = meta.get("ensemble") if isinstance(meta.get("ensemble"), dict) else {}
        title = said(yml(texts.get("Release:" + cid)).get("title")) or said(meta.get("title"))
        out.append({"cid": cid, "title": title if "/" not in title else "",
                    "ensemble": {str(n): [str(x) for x in (r if isinstance(r, list) else [r]) if x]
                                 for n, r in ens.items()}})
        if licensed(cid)[0]:
            out[-1]["licence"], out[-1]["licence_source"] = licensed(cid)
    # A video is a source like a recording (Justin, #connectome, 24 Nov 2026, 19:27Z: "videos can be a source just
    # like audio recordings. They aren't a specific _type_ of source ... the video is either (or both) evidence that
    # such a thing occurred, or its intended outcome"). Its Release says who is in it (`performers`, as uploaded);
    # one with fewer than two ties nobody to anybody, unless it says which show it is of (`show:`, that show's id here,
    # "arthel:show:0-15735471": magenta's drop-off writes it, and a person checks it there; magent, #interfaces.other-web,
    # 25 Dec 2026, 21:28Z). Then it hangs on that night (hang_videos), whoever it names.
    for t in sorted(texts):
        if "/" in t:
            continue
        rel = yml(texts[t])
        who = rel.get("performers") if isinstance(rel.get("performers"), list) else []
        who = list(dict.fromkeys(said(n) for n in who if said(n)))
        of = said(rel.get("show"))
        if str(rel.get("release_type") or "").lower() != "video" or (len(who) < 2 and not of):
            continue
        block = str(rel.get("blockheight") or "").strip()
        out.append({"video": t[len("Release:"):], "title": said(rel.get("title")), "performers": who,
                    "venue": said(rel.get("venue")), "block": block if block.isdigit() else "",
                    **({"of": of, "by": said(rel.get("filmed_by"))} if of else {})})
        if licensed(out[-1]["video"])[0]:
            out[-1]["licence"], out[-1]["licence_source"] = licensed(out[-1]["video"])
    # Who's in a video is typed in at upload ("Your mom", "skylergolden.eth"): a name stands only where the wiki has a
    # page for it, and as the page is called ("Justin Holmes" is Justin Myles Holmes). Two or more, or none.
    pages = person_pages(get, {n for v in out if v.get("video") for n in v["performers"]})
    for v in [v for v in out if v.get("video")]:
        v["performers"] = list(dict.fromkeys(pages[n] for n in v["performers"] if n in pages))
    out = [v for v in out if not v.get("video") or v.get("of") or len(v["performers"]) >= 2]
    out += fetch_show_pages(get)
    out += fetch_band_pages(get)
    out += fetch_spellings(get)
    out += fetch_died(get)
    return out


def person_pages(get, names):
    """name -> the wiki page it is, redirects followed, for the names that have one."""
    names, found = sorted(n for n in names if n and not re.search(r"[\[\]{}|#<>]", n)), {}
    for i in range(0, len(names), 50):
        r = get({"action": "query", "titles": "|".join(names[i:i + 50]), "redirects": 1})
        q = r.get("query", {})
        to = {x["from"]: x["to"] for x in q.get("normalized", [])}
        hop = {x["from"]: x["to"] for x in q.get("redirects", [])}
        real = {p["title"] for p in q.get("pages", []) if not p.get("missing") and not p.get("invalid") and p.get("ns", 0) == 0}
        for n in names[i:i + 50]:
            t = to.get(n, n)
            t = hop.get(t, t)
            if t in real:
                found[n] = t
    return found


def fetch_show_pages(get):
    """The wiki's own show pages, {{Show}} on a page called "Show:...": who was on stage, as its {{Show|ensemble=}},
    its {{Ensemble}} or its "== Ensemble ==" list of links say (Justin, #connectome, 24 Nov 2026, 19:27Z: "Last night
    at Dee's was Kyle Tuttle, Geoff Saunders, Dominick Leslie, and Sam Leslie. We need a show page for that")."""
    titles, cont = [], {}
    while True:
        r = get(dict({"action": "query", "list": "embeddedin", "eititle": "Template:Show", "eilimit": 500,
                      "eifilterredir": "nonredirects"}, **cont))
        titles += [p["title"] for p in r["query"]["embeddedin"] if re.match(r"Show:\s*\S", p["title"])]
        if "continue" not in r:
            break
        cont = r["continue"]
    out = []
    for i in range(0, len(titles), 50):
        r = get({"action": "query", "titles": "|".join(titles[i:i + 50]), "prop": "revisions", "rvprop": "content",
                 "rvslots": "main"})
        for p in r["query"]["pages"]:
            if p.get("revisions"):
                show = show_page(p["title"], p["revisions"][0]["slots"]["main"]["content"])
                if show:
                    out.append(show)
    return sorted(out, key=lambda s: s["show"])


MONTHS = ("january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november",
          "december")


def day_said(said):
    """The day a show page's date= names, as 1965-06-17: from that, from "17 June 1965" or "June 17, 1965", with or
    without a weekday before it ("Thursday, 17 June 1965", as the pages write it). A year alone, or a year and a
    month, are kept as far as they go ("1965", "1965-06"). '' for anything else, a day the calendar doesn't have
    among them: a date nobody can read is no date."""
    s = re.sub(r"\[\[([^\]|]*)(?:\|[^\]]*)?\]\]", r"\1", said or "").replace("'", "").strip()
    if re.fullmatch(r"\d{4}(-\d\d){0,2}", s):
        y, mo, d = (s.split("-") + ["", ""])[:3]
    else:
        s = re.sub(r"^[A-Za-z]+,\s*", "", s)                               # the weekday
        m = re.fullmatch(r"(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+),?\s+(\d{4})", s)
        n = re.fullmatch(r"([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})", s)
        if not (m or n):
            return ""
        d, name, y = m.groups() if m else (n.group(2), n.group(1), n.group(3))
        if name.lower() not in MONTHS:
            return ""
        mo = "%02d" % (MONTHS.index(name.lower()) + 1)
    try:
        datetime.date(int(y), int(mo or 1), int(d or 1))
    except ValueError:
        return ""
    return y + ("-" + mo if mo else "") + ("-%02d" % int(d) if mo and d else "")


CLOCK = re.compile(r"^\s*(\d{1,2})(?:[:.](\d\d))?\s*([ap])?\.?m?\.?\s*$", re.I)


def clock_said(said):
    """The time a show page's show_time= names, as 'HH:MM' on the show's own clock: "4:20 PM", "7pm", "19:30". '' for
    anything else ("doors at 7", "TBA"). The grammar is scene_dumb.parse_clock's, which reads the same field."""
    m = CLOCK.match(said or "")
    if not m:
        return ""
    hour, minute, half = int(m.group(1)), int(m.group(2) or 0), (m.group(3) or "").lower()
    if half:
        if not 1 <= hour <= 12:
            return ""
        hour = hour % 12 + (12 if half == "p" else 0)
    return "%02d:%02d" % (hour, minute) if hour <= 23 and minute <= 59 else ""


def show_page(title, text):
    """One Show: page's {show, artist, venue, block, poster, ensemble: {name: [instruments]}, bands: [{title, members}]};
    None with nobody on stage. Each {{Ensemble}} block is a band of the night, in the page's order, under its title= (one
    per band: headliner, openers, sit-ins, as Template:Show says); names given otherwise (|ensemble=, an "== Ensemble =="
    list) not in a band already are one more, untitled.

    A night with no block has `day`, the day its date= says (day_said): a night before the chain has no block to give
    (Tex Logan's house, 17 June 1965; Justin, #connectome, 10 Dec 2026). With a block, the block is the night's date
    and `day` is ''. Either way `said_day` and `said_clock` are the day and the time its date= and show_time= write, on
    the show's own clock, for its card (show_nights.py; Justin, #connectome, 21 Dec 2026, 03:07Z: "let's have a date
    (and if known, a time) in the cards for shows"): a block's time is the world's, and a show at 9 PM in Nashville is
    the next day by it. They date nothing in the store.

    Who was on stage is read from what a person has verified, as a band's page is (verified_text): an {{Ensemble}} an
    emergent proposed, whole inside its wrapper, puts nobody on a stage until someone verifies it. A list line in a
    wrapper was never read; a block in one was, until 10 Dec 2026."""
    m = re.search(r"\{\{\s*Show\s*\|(.*?)\}\}", text, re.S)
    params = {}
    for part in (m.group(1).split("|") if m else []):
        k, eq, v = part.partition("=")
        if eq:
            params[k.strip().lower()] = v.strip()
    ens, bands, loose = {}, [], []

    def add(entry, into=None):
        entry = re.sub(r"\[\[([^\]|]*)(?:\|[^\]]*)?\]\]", r"\1", entry).strip()
        name, _, inst = entry.partition(":")
        name = name.strip()
        if name and not re.search(r"[{}<>=]", name):
            ens.setdefault(name, [])
            if inst.strip() and inst.strip() not in ens[name]:
                ens[name].append(inst.strip())
            if into is not None and name not in into:
                into.append(name)
    for entry in (params.get("ensemble") or "").split(";"):
        add(entry, loose)
    stood = verified_text(text)
    for e in re.finditer(r"\{\{\s*Ensemble\s*((?:\|[^{}]*)*)\}\}", stood):
        band = {"title": "", "members": []}
        for entry in e.group(1).split("|"):
            k, eq, v = entry.partition("=")
            if eq and k.strip().lower() == "title":
                band["title"] = re.sub(r"\[\[([^\]|]*)(?:\|[^\]]*)?\]\]", r"\1", v).strip()
            elif not eq:
                add(entry, band["members"])
        # Blocks of one title are one act. The show page's box puts a person's name in a block of the band's title
        # beside an emergent's claimed one, and verifying the claim takes the wrapper off and leaves both blocks (re,
        # #connectome, 3 Dec 2026). Untitled blocks stay apart: nothing says they're one act.
        same = next((b for b in bands if band["title"] and b["title"].casefold() == band["title"].casefold()), None)
        if same:
            same["members"] += [n for n in band["members"] if n not in same["members"]]
        elif band["members"]:
            bands.append(band)
    # The section runs to the next heading of its own level or above: a "=== Sit-ins ===" under it is still the
    # night's stage (Justin, #connectome, 28 Nov 2026, the Warblers at the Station Inn), and the names under such a
    # heading are an act of their own, named by it, as an {{Ensemble|title=...}} block would be: who sat in stood on
    # the stage, not in the band. (The show view puts anyone in no act into the main one, so "in no act" won't do.)
    sec = re.search(r"^==\s*Ensemble\s*==\s*$(.*?)(?=^==?(?!=)|\Z)", stood, re.M | re.S)
    into, sub_acts = loose, []
    for line in (sec.group(1).splitlines() if sec else []):
        sub = re.match(r"^===+\s*(.*?)\s*=+\s*$", line.strip())
        if sub:
            act = {"title": re.sub(r"\[\[([^\]|]*)(?:\|[^\]]*)?\]\]", r"\1", sub.group(1)).strip(), "members": []}
            sub_acts.append(act)
            into = act["members"]
            continue
        link = re.match(r"\*\s*\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]\s*(?:[(:–-]\s*([^)\n]*))?", line.strip())
        if link:
            add(link.group(1) + (":" + link.group(2) if link.group(2) else ""), into)
    if not ens:
        return None
    banded = {n for b in bands for n in b["members"]}
    if [n for n in loose if n not in banded]:
        bands.append({"title": "", "members": [n for n in loose if n not in banded]})
    for act in sub_acts:
        act["members"] = [n for n in act["members"] if n not in banded and all(n not in b["members"] for b in bands)]
        if act["members"]:
            bands.append(act)
    block = re.sub(r"[^\d]", "", params.get("blockheight", ""))
    return {"show": title, "artist": re.sub(r"\[\[([^\]|]*)(?:\|[^\]]*)?\]\]", r"\1", params.get("artists", "")),
            "venue": re.sub(r"\[\[([^\]|]*)(?:\|[^\]]*)?\]\]", r"\1", params.get("venue", "")), "block": block,
            "day": "" if block else day_said(params.get("date", "")),
            "said_day": day_said(params.get("date", "")), "said_clock": clock_said(params.get("show_time", "")),
            # its picture, a file on the wiki (Template:Show: official_poster, or the older image)
            "poster": re.sub(r"^(?:File|Image):", "", params.get("official_poster") or params.get("image") or "").strip(),
            "ensemble": ens, "bands": bands}


# ---------------------------------------------------------------------------------------------------------------
# Bands (Justin, #connectome, 27 Nov 2026, 18:15Z: "it's time for a model of a band"; decided the same day, 20:13Z;
# Cryptograss:Bacon graphs/Bands). A band is a page: {{BandInfo}} says what kind it is, who leads it, what it grew
# out of and what else it is billed as; each {{Band member}} line is a stint, one picker in one chair from one date
# until another, with its source. Nobody writes a lineup down: lineups() works them out of the stints.
#
# A stint is a claim about the band, never about a night: it puts nobody on a stage, and makes no credit. Who played
# is still only what a tape, a record or a show page says.
#
# Only what a person has verified is read. A claim an emergent wrote sits in <proposed>...</proposed> or
# {{Bot_proposes|...}} until someone clicks it, and verifying takes the wrapper off; so what is outside a wrapper is
# what somebody has stood behind (Justin, 27 Nov: "when we are wrong ... a really easy way for the user to discover
# our good intentions and help us fix the error").
# ---------------------------------------------------------------------------------------------------------------
BAND_KINDS = ("regular", "rotating", "pickup")
A_DAY = re.compile(r"\d{4}(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?")


def verified_text(text):
    """A page's wikitext with every claim that still waits for a person taken out: each <proposed> block and each
    {{Bot_proposes|...}} call. A proposed removal is the other way round: what it wraps still stands until someone
    agrees it goes, so that stays."""
    text, out, i = text or "", [], 0
    for m in re.finditer(r"<proposed\b([^>]*)>(.*?)</proposed\s*>", text, re.S | re.I):
        out.append(text[i:m.start()])
        if re.search(r"\baction\s*=\s*[\"']?remove\b", m.group(1), re.I):
            out.append(m.group(2))
        i = m.end()
    text, out, i = "".join(out) + text[i:], [], 0
    for m in re.finditer(r"\{\{\s*Bot[ _]proposes\s*\|", text, re.I):
        if m.start() < i:
            continue
        depth, j = 2, m.end()
        while j < len(text) and depth:
            if text.startswith("{{", j):
                depth, j = depth + 2, j + 2
            elif text.startswith("}}", j):
                depth, j = depth - 2, j + 2
            else:
                j += 1
        out.append(text[i:m.start()])
        i = j
    return "".join(out) + text[i:]


def template_calls(text, name):
    """Each call of one template in a page, as ([positional values], {named: value}), in the page's order. A pipe
    inside a link or another template is part of its value; a value's own "=" (a source's address) is kept."""
    calls = []
    for m in re.finditer(r"\{\{\s*" + re.escape(name).replace(r"\ ", "[ _]") + r"\s*(?=[|}])", text, re.I):
        parts, cur, depth, j = [], "", 0, m.end()
        while j < len(text):
            two = text[j:j + 2]
            if two in ("{{", "[["):
                depth, cur, j = depth + 1, cur + two, j + 2
            elif two in ("}}", "]]") and depth:
                depth, cur, j = depth - 1, cur + two, j + 2
            elif two == "}}":
                break
            elif text[j] == "|" and not depth:
                parts.append(cur)
                cur, j = "", j + 1
            else:
                cur, j = cur + text[j], j + 1
        else:
            continue                                   # never closed: not a call
        parts.append(cur)
        positional, named = [], {}
        for part in parts[1:]:
            k, eq, v = part.partition("=")
            if eq and re.fullmatch(r"\s*[A-Za-z_][A-Za-z_ ]*\s*|\s*\d+\s*", k):
                named[k.strip().lower()] = v.strip()
            else:
                positional.append(part.strip())
        for n in sorted(k for k in named if k.isdigit()):          # |1=Name is the first value, as the wiki has it
            while len(positional) < int(n):
                positional.append("")
            positional[int(n) - 1] = named.pop(n)
        calls.append((positional, named))
    return calls


def unlinked(value):
    """A value without its link brackets: "[[Rob McCoury|Robbie]]" is Rob McCoury."""
    return re.sub(r"\[\[([^\]|#]*)(?:[|#][^\]]*)?\]\]", r"\1", value or "").strip()


def band_page(title, text):
    """One band's page, as far as it is verified: {band, kind, leader, offshoot_of, billed_as: [...], stints: [{name,
    plays, from, until, source, checked}], unread: [...]}; None where nothing of a band is verified on it. A stint
    whose date isn't a date ("2015", "2015-11", "2015-11-10") is left out and named in `unread`: a date nobody can
    read is not a date to draw."""
    text = verified_text(text)
    info = template_calls(text, "BandInfo")
    said = info[0][1] if info else {}
    kind = said.get("kind", "").strip().lower()
    stints, unread = [], []
    for positional, named in template_calls(text, "Band member"):
        name = unlinked(positional[0]) if positional else ""
        if not name or re.search(r"[\[\]{}|<>]", name):
            continue
        if str(named.get("status") or "").strip().lower() in ("proposed", "unverified"):
            continue
        start, until = named.get("from", "").strip(), named.get("until", "").strip()
        if any(d and not A_DAY.fullmatch(d) for d in (start, until)) or (start and until and day_from(until) < day_from(start)):
            unread.append(f"{name}: {start or '?'} to {until or '?'}")
            continue
        stints.append({"name": name, "plays": unlinked(positional[1]) if len(positional) > 1 else "",
                       "from": start, "until": until, "source": named.get("source", "").strip(),
                       "checked": named.get("checked", "").strip()})
    if not info and not stints:
        return None
    return {"band": title, "kind": kind if kind in BAND_KINDS else "", "leader": unlinked(said.get("leader")),
            "offshoot_of": unlinked(said.get("offshoot_of")),
            "billed_as": [b for b in (unlinked(x) for x in said.get("billed_as", "").split(";")) if b],
            "stints": stints, "unread": unread}


def fetch_band_pages(get):
    """The wiki's band pages: every article that uses {{BandInfo}} or {{Band member}}, each as band_page reads it."""
    titles = set()
    for template in ("Template:BandInfo", "Template:Band member"):
        cont = {}
        while True:
            r = get(dict({"action": "query", "list": "embeddedin", "eititle": template, "eilimit": 500,
                          "einamespace": 0, "eifilterredir": "nonredirects"}, **cont))
            titles |= {p["title"] for p in r["query"]["embeddedin"] if p.get("ns", 0) == 0}
            if "continue" not in r:
                break
            cont = r["continue"]
    titles, out = sorted(titles), []
    for i in range(0, len(titles), 50):
        r = get({"action": "query", "titles": "|".join(titles[i:i + 50]), "prop": "revisions", "rvprop": "content",
                 "rvslots": "main"})
        for p in r["query"]["pages"]:
            if p.get("revisions"):
                band = band_page(p["title"], p["revisions"][0]["slots"]["main"]["content"])
                if band:
                    out.append(band)
    return sorted(out, key=lambda b: b["band"])


def day_from(text):
    """The first day a stint's start can mean: "2015" is 1 Jan 2015. '' (no source gives it) is ''."""
    text = (text or "").strip()
    return text + "-01-01"[len(text) - 4:] if text else ""


def day_until(text):
    """The day after the last one a stint's end can mean: "2015" is 1 Jan 2016, "2015-11" is 1 Dec 2015, and a
    whole date is itself (the day the leaving was news, they are gone). '' (still a member) is ''."""
    text = (text or "").strip()
    if len(text) == 4:
        return f"{int(text) + 1:04d}-01-01"
    if len(text) == 7:
        y, m = int(text[:4]), int(text[5:])
        return f"{y + (m == 12):04d}-{m % 12 + 1:02d}-01"
    return text


def lineup_at(stints, day):
    """Who the stints say was in the band on a day ("2017-07-03"), in the page's order. A stint with no start counts
    from the beginning, and a year alone is read generously at both ends: this is who you'd expect to see, and it
    is never evidence of who played."""
    out = []
    for s in stints:
        a, b = day_from(s.get("from")), day_until(s.get("until"))
        if (not a or a <= day) and (not b or day < b) and s["name"] not in out:
            out.append(s["name"])
    return out


def lineups(stints):
    """The band's versions: [(from, until, [names])], each stretch of days over which the same people were members,
    oldest first. '' at the start is "no source says since when", '' at the end is "still". A stretch with nobody
    in it (the band between two bands) is left out."""
    cuts = sorted({day_from(s.get("from")) for s in stints} | {day_until(s.get("until")) or "9999" for s in stints})
    out = []
    for a, b in zip(cuts, cuts[1:]):
        who = lineup_at(stints, a or "0000")
        if who and out and out[-1][1] == a and sorted(out[-1][2]) == sorted(who):
            out[-1] = (out[-1][0], b, out[-1][2])
        elif who:
            out.append((a, b, who))
    return [(a, "" if b == "9999" else b, who) for a, b, who in out]


def band_names(bands):
    """The names the tape reader is given because a band's page says them: each member a stint names, and the band
    itself, by its page's name and the names it says it is billed as, so "w/ Della Mae" on somebody's tape is read.
    A member of one word is too loose to look for, as anywhere. A band's name that is a person's (a band billed as
    its leader) isn't added here: that person is on the list when a source of their own puts them there."""
    people = {n.casefold() for b in bands for n in [b.get("leader")] + [s["name"] for s in b.get("stints") or []] if n}
    out = []
    for b in bands:
        for n in [s["name"] for s in b.get("stints") or [] if len(s["name"].split()) >= 2] + \
                 [n for n in [b["band"]] + list(b.get("billed_as") or []) if n.casefold() not in people]:
            if n and n.casefold() not in {x.casefold() for x in out}:
                out.append(n)
    return out


def stated(rel):
    """A Release's licence as its target's formats say it, for connectome_graph.licence_of: where it is stated, then
    the licence. [] for a Release that states none. What counts as a licence is the graph's to say."""
    if not rel.get("licence"):
        return []
    return ([LICENCE_SOURCE + rel["licence_source"]] if rel.get("licence_source") else []) + [LICENCE + rel["licence"]]


def hang_videos(rows, releases):
    """The videos that say which show they are of, each on that show: among its target's `videos` (cid, title, who
    filmed it), and among its formats, for the tier (connectome_graph.VIDEO). Whoever a video names whom no credit has
    on the show is credited there, by the video's Release. One whose show isn't here is a night of its own, as a video
    that says none is, where it names two or more. A night that is a Show: page and one of arthel's files at once is
    found by either's id. Returns (rows, [the videos whose show isn't here])."""
    shows, lost = {}, []
    for r in rows:
        if r["target"]["kind"] == "show":
            shows.setdefault(r["target"]["id"], []).append(r)
            for f in r["target"].get("formats") or []:  # a night that is a Show: page too is found by the page's id (one_night)
                if f.startswith(SHOW_PAGE):
                    shows.setdefault("wiki:" + f[len(SHOW_PAGE):], []).append(r)
    rows = list(rows)
    for v in [v for v in releases if v.get("video") and v.get("of")]:
        on = shows.get(v["of"])
        if not on:
            lost.append(v)
            if len(v["performers"]) >= 2:
                rows += from_releases([{k: x for k, x in v.items() if k != "of"}])
            continue
        target = on[0]["target"]
        videos = (target.get("videos") or []) + [{"cid": v["video"], "title": v.get("title") or "", "by": v.get("by") or ""}]
        formats = (target.get("formats") or []) + [" ".join(x for x in (VIDEO + v["video"], v.get("licence")) if x)]
        for r in on:                                   # a show's credits may each have a target of their own, or share one
            r["target"]["videos"], r["target"]["formats"] = videos, formats
        there = {plain(r["person"]) for r in on if r["scope"] in ON_STAGE}
        for name in v["performers"]:
            if plain(name) not in there:
                new = credit(name, [], target, "show", [], RELEASE_PAGE + v["video"], "pickipedia", "connectome_store.hang_videos")
                on.append(new)
                rows.append(new)
    return rows, lost


def from_releases(releases, arthel=None):
    """The ready tracks' ensembles, each a credit on its track: a record of its own, `release:<cid>`. One whose Release
    states a licence carries it (stated), as a video does."""
    import yaml
    held = set()
    if arthel:
        for fn in glob.glob(os.path.join(arthel, "songs_and_tunes", "*.yaml")):
            with open(fn) as f:
                data = yaml.safe_load(f) or {}
            held.add(sideman.normalize_title(str(data.get("title") or os.path.basename(fn)[:-5])))
    rows = []
    for rel in releases:
        if rel.get("band"):
            continue                                   # a band's page puts nobody on a stage: to_sqlite keeps it
        if rel.get("video") and rel.get("of"):
            continue                                   # it says which show it is of: hang_videos, once every show is read
        if rel.get("video"):
            # a video: a night of its own on the graph, `video:<cid>`, everyone in it on stage together
            target = {"kind": "show", "id": "video:" + rel["video"], "title": rel.get("title") or "a video",
                      "date": "block " + rel["block"] if rel.get("block") else "", "artist": "",
                      "group": "video:" + rel["video"], "venue": rel.get("venue") or "", "city": "",
                      **({"formats": stated(rel)} if stated(rel) else {})}
            for name in rel["performers"]:
                rows.append(credit(name, [], target, "show", [], RELEASE_PAGE + rel["video"], "pickipedia",
                                   "connectome_store.from_releases"))
            continue
        if rel.get("show"):
            # a show page: the night it names, `wiki:<page>`, its ensemble on stage
            target = {"kind": "show", "id": "wiki:" + rel["show"], "title": rel["show"],
                      "date": "block " + rel["block"] if rel.get("block") else rel.get("day") or "",
                      "artist": rel.get("artist") or "",
                      "group": "wiki:" + rel["show"], "venue": rel.get("venue") or "", "city": "",
                      "poster": rel.get("poster") or "", "bands": rel.get("bands") or []}
            for name, roles in rel["ensemble"].items():
                rows.append(credit(name, roles, target, "show", [], WIKI_PAGE + rel["show"].replace(" ", "_"),
                                   "pickipedia", "connectome_store.from_releases"))
            continue
        title = rel.get("title") or ""
        if not title or not rel.get("ensemble") or sideman.normalize_title(title) in held:
            continue
        target = {"kind": "record", "id": "release:" + rel["cid"], "title": title, "date": "", "artist": "",
                  "group": "release:" + rel["cid"], **({"formats": stated(rel)} if stated(rel) else {})}
        for name, roles in rel["ensemble"].items():
            rows.append(credit(name, roles, target, "track", [{"position": "", "title": title}],
                               RELEASE_PAGE + rel["cid"] + "/Metadata", "pickipedia", "connectome_store.from_releases"))
    return rows


# A tape archive.org plays and hands nobody the files of: its `stream_only` collection, which is every soundboard of
# the Grateful Dead since December 2005 ([[Grateful Dead and the Internet Archive, 2005]] on the wiki). By itself that
# is a step down, and a night is drawn by its best tape (Justin, by voice in #ramp, 11 Dec 2026, 20:09Z: "we do wanna
# show that as degraded, impaired"; and "If there's an audience recording of a show that is copy left, then that show
# qualifies on our graph as a permanently released vector for the connectome"). So archive.org is asked once, for each
# such tape in the cache, which tapes of the same night it does hand over: the same creator and day (what the store
# calls a night: a tape's `group`), in etree and out of stream_only. Its answer is kept as raw/lma-nights/<item>.json,
# and the first of them is said among the tape's formats, for connectome_graph.tier to read and a reader to check.
# "Hands over" is all that is asked: on 2 Jul 1971 the tapes to be had are radio and board tapes, not audience ones.
# An answer is not asked for again: a night whose first tape to keep comes later stays a step down until its file
# under lma-nights is taken away.
STREAM_ONLY = "stream_only"
KEEPABLE = "archive.org same night, downloadable: "
ARCHIVE_SEARCH = "https://archive.org/advancedsearch.php?"


def tape_says(item):
    """A tape's name on archive.org, who it says played, its collections and its day, as its metadata gives them."""
    m = item.get("metadata", {})
    creator = m.get("creator")
    creator = creator[0] if isinstance(creator, list) else (creator or "")
    collections = m.get("collection")
    collections = collections if isinstance(collections, list) else [collections] if collections else []
    return m.get("identifier", ""), creator, collections, m.get("date", "")


def night_query(item):
    """What to ask archive.org for the tapes of a stream-only tape's night that it hands over; '' for a tape that
    isn't stream-only, or that doesn't say who played or on which day."""
    ident, creator, collections, date = tape_says(item)
    creator, day = str(creator).replace('"', " ").strip(), str(date)[:10]
    if STREAM_ONLY not in collections or not creator or not re.fullmatch(r"\d{4}-\d\d-\d\d", day):
        return ""
    return f'creator:"{creator}" AND date:{day} AND collection:etree AND NOT collection:{STREAM_ONLY}'


def archive_search(query, rows=200):
    """The names of archive.org's items a query finds, in order."""
    req = urllib.request.Request(ARCHIVE_SEARCH + urllib.parse.urlencode(
        {"q": query, "fl[]": "identifier", "rows": rows, "output": "json"}),
        headers={"User-Agent": "pickipedia-connectome/1.0 (https://pickipedia.xyz)"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return sorted(d["identifier"] for d in json.load(resp)["response"]["docs"] if d.get("identifier"))


def night_path(raw, ident):
    return os.path.join(raw, "lma-nights", f"{ident}.json")


def keepable(raw, ident):
    """The tapes of a stream-only tape's night that archive.org hands over, as it answered when asked: [] where it
    named none, or hasn't been asked yet."""
    try:
        with open(night_path(raw, ident)) as f:
            found = json.load(f).get("downloadable")
    except (OSError, ValueError, AttributeError):
        return []
    return [i for i in found if isinstance(i, str) and i != ident] if isinstance(found, list) else []


# How a tape was made, as its taper filled it in (Justin, #connectome, 27 Dec 2026, 19:37Z: "let's capture all of the
# provenance data we can. If a show is from a soundboard, I even think it makes sense for to be a subtly different
# color ... And so many tapes have provenance data; let's show that in the card."). archive.org's etree form has four
# fields for it: `source` (what the sound went into: "SBD > HD-P2", "Schoeps MK4 > Nbox+ > iHP-120"), `lineage`
# (what was done to it since), `taper` and `transferer`. Each is kept as written, on the tape's target as `tape`.
# `made` is one word read off `source`, and only where its own words say it: nothing is read off the lineage, the
# notes or the band. A source that names gear this doesn't know, or none, gets no word: an empty field is honest.
#   soundboard  it names the board and no second source ("SBD", "soundboard feed > ...")
#   matrix      it says matrix, or names the board beside microphones or another source ("SBD + Schoeps ...",
#               "(1) LSD2 > R-44 (2) SBD > R-44"): part board, part room
#   broadcast   off the air ("FM", "pre-FM", "radio broadcast", "webcast")
#   mics        microphones and no board: a make of microphone, a pattern or a way of pointing them (ORTF, DIN,
#               hypercardioid, point at stacks), or the taper's own "AUD"
TAPE_FIELDS = ("source", "lineage", "taper", "transferer")
_END, _START = r"(?![a-z])", r"(?<![a-z])"
BOARD = re.compile(_START + r"(?:d?sbd|sound ?board|board (?:feed|mix|patch|recording|tape)|(?:from|off|out of) the "
                   r"(?:sound ?)?board|mixing (?:desk|board|console)|(?:foh|desk|console|mixer) (?:feed|mix|outs?))" + _END, re.I)
MATRIX = re.compile(_START + r"(?:matrix(?:ed)?|mtx)" + _END, re.I)
ON_AIR = re.compile(_START + r"(?:pre-?fm|fm|broadcast|radio|webcast|simulcast)" + _END, re.I)
MICS = re.compile(_START + r"(?:aud|audience|mics?|microphones?|room|ambient|fob|dfc|ortf|dina?|nos|pas|binaurals?|"
                  r"(?:hyper|sub|super)?-?card(?:ioid)?s?|omnis?|shotguns?|schoeps|neumann|akg|dpa|sennheiser|"
                  r"church audio|busman|mbho|milab|audio[- ]technica|earthworks|gefell|beyerdynamic|core ?sound|"
                  r"sonic studios|nakamichi|naks?|shure|r[oø]de|line audio|oktava|telefunken|studio projects|lsd-?2|"
                  r"ca-?1[14]|mk-?\d+[a-z]*|km-?\d+[a-z]*|ck-?\d+[a-z]*|tlm-?\d+|c4[18]\d[a-z]*|at-?\d{3,4}[a-z]*|"
                  r"ecm-?\d+[a-z]*|cmc-?\d+[a-z]*|sp-cmc-?\d*|406[01]s?|internal mics?)" + _END, re.I)
SECOND = re.compile(r"\+|&|\(\s*2\s*\)|\bsource\s*(?:2|two|b)\b|\band\b", re.I)


def tape_made(source):
    """One word for how a tape was made, read off its `source` as the taper wrote it: 'soundboard', 'matrix',
    'broadcast', 'mics', or '' where its words don't say."""
    s = str(source or "")
    board, mics = bool(BOARD.search(s)), bool(MICS.search(s))
    if MATRIX.search(s) or (board and (mics or SECOND.search(s))):
        return "matrix"
    if board:
        return "soundboard"
    if ON_AIR.search(s):
        return "broadcast"
    return "mics" if mics else ""


def tape_provenance(item):
    """What an archive.org item says of how its tape was made: {source, lineage, taper, transferer, made}, each as
    written (a list's lines joined), only the ones it fills in; {} where it fills in none."""
    m = item.get("metadata", {})
    out = {}
    for field in TAPE_FIELDS:
        value = m.get(field)
        lines = [said(v) for v in (value if isinstance(value, list) else [value])]
        text = "; ".join(v for v in lines if v)
        if text:
            out[field] = text
    made = tape_made(out.get("source"))
    if made:
        out["made"] = made
    return out


def plain(name):
    """A name's letters, without case or accents: 'Béla Fleck' and 'BELA FLECK' are one."""
    return "".join(c for c in unicodedata.normalize("NFKD", name.casefold()) if not unicodedata.combining(c))


def from_lma(item, names, keep=(), lineup_only=(), acts=()):
    """One archive.org item, read by lma_lineup for each of names (the parser finds names it's given). `keep` is
    the tapes of its night that archive.org hands over, where it is a stream-only one (keepable). `lineup_only`: names
    read only where the notes give them a line of their own with an instrument ("Jed Clark - bass"); see build.
    And everyone the tape's own lineup names, though nobody asked about them (lma_lineup.read_lineup), on the lines
    that name them and only where those put them on the stage. `acts`: the names, casefolded, of acts, not people."""
    m = item.get("metadata", {})
    ident, creator, collections, _ = tape_says(item)
    # The tape's collections, as archive.org lists them: the release tier is read from these (etree's
    # policy makes a tape a Permanent Release; connectome_graph.tier).
    # Where the tape was made, as the taper filled it in: archive.org's `venue` and `coverage` (the town).
    target = {"kind": "show", "id": f"lma:{ident}", "title": m.get("title", ""), "date": m.get("date", ""),
              "artist": creator, "group": f"lma-show:{creator}|{m.get('date', '')}",
              "formats": [f"archive.org collection: {c}" for c in collections] + [KEEPABLE + k for k in list(keep)[:1]],
              "venue": said(m.get("venue")), "city": said(m.get("coverage")), "poster": tape_poster(item)}
    made = tape_provenance(item)
    if made:
        target["tape"] = made                     # how the tape was made, as its taper wrote it (tape_provenance)
    rows = []
    # Justin, #connectome, 17 Dec 2026, 06:12Z: "if we are capturing a show, we don't want to fail to credit the
    # pickers on that show under any circumstances." The names list says whom to look for everywhere on a tape; a
    # tape's lineup says who was on its stage, whoever they are. Only the tapes the cache holds are read: "What I
    # don't want is for that logic to creep into capturing all of archive.org - not yet anyway."
    # A name the store has already, spelt as the store spells it: "JESSICA SMITH" is Jessica Smith, "Bela Fleck" is
    # Béla Fleck, as the names list's names are, which read_item reads as the list spells them.
    canon = {plain(n): n for n in list(lineup_only) + list(names)}
    lineup = {}
    for n, rs in lma_lineup.read_lineup(item, skip=names, acts=acts).items():
        rs = [r for r in rs if r[2] in lma_lineup.ON_STAGE]
        if rs:
            lineup.setdefault(canon.get(plain(n), n), []).extend(rs)
    strict = {n for n in lineup_only if n not in lineup}
    read = lma_lineup.read_item(item, list(names) + sorted(strict))
    lineup = {n: rs for n, rs in lineup.items() if n not in read}
    for name, readings in list(read.items()) + list(lineup.items()):
        for where, shape, scope, detail in readings:
            if name in strict and shape != "name-instrument":
                continue
            songs = detail if isinstance(detail, list) else []
            rows.append(credit(name, [], target, scope or "unread",
                               [{"position": "", "title": s} for s in songs] if scope == "song" and songs else [],
                               f"https://archive.org/details/{ident}", "LMA", "lma_lineup.read_item",
                               excerpt=("; ".join(detail) if isinstance(detail, list) else str(detail)),
                               shape=shape, where=where))
    return rows


# ---------------------------------------------------------------------------
# 78s: the Great 78 Project's sides on archive.org, each a record
# ---------------------------------------------------------------------------

# Justin, #connectome, 17 Dec 2026, of the 78s a walk finds (blu, 07:10Z: "when a walked page's act has 78s on
# archive.org, the walk reads each one as a record, with its sides as tracks. If the band page is verified, its
# members go on as presumed players"); 07:21Z: "yes that sounds good; build it". archive.org holds a disc as one item
# a side, each with its own files, so a side is a record of one track here: "78:<item>", and it plays from its item
# as a tape does. Who played is what the label says: George Blood's transfers write it as "<b>Performer:</b>"
# (several, ';' between) and "<b>Writer:</b>"; a performer that is a person is credited on the side, and one that is
# an act is the record's artist. A writer is not a player and is left out.
GREAT78 = "78rpm"
G78_FIELD = r"<b>\s*{}\s*:?\s*</b>\s*:?\s*(.*?)(?=<br\s*/?>|</p>|<b>|$)"
# "WALT SHRUM and His Colorado Hillbillies": the leader, then the band; "Jeannie Akers and Trio": the singer
G78_LEADS = re.compile(r"^(.*?)\s+(?:and|&|with)\s+(?:his|her|their|the)\s+(.+)$", re.I)
G78_BACKED = re.compile(r"^(.*?)\s+(?:and|&|with)\s+(?:trio|quartet|orchestra|chorus|band|string band|"
                        r"guitar|banjo|fiddle|piano|accompaniment|instrumental accomp\.?)\b.*$", re.I)


def is_78(item):
    """Is this archive.org item a side of a 78 (the Great 78 Project's collection)?"""
    c = item.get("metadata", {}).get("collection")
    return GREAT78 in (c if isinstance(c, list) else [c])


def public_domain_us(date, today=None):
    """Whether a US sound recording published on `date` (a year at least) is in the public domain today: before 1923,
    or (Music Modernization Act) 1923 to 1946 once its 100 years are out, on 1 January after. None for no year."""
    year = re.match(r"\s*(\d{4})", date or "")
    if not year:
        return None
    year, now = int(year.group(1)), (today or datetime.date.today()).year
    return year < 1923 or (year <= 1946 and year + 100 < now)


def label_says(item, field):
    """What a 78's description gives for a field ("Performer", "Writer"), each one of them, as written."""
    desc = item.get("metadata", {}).get("description")
    desc = "".join(desc) if isinstance(desc, list) else str(desc or "")
    m = re.search(G78_FIELD.format(field), html.unescape(desc), re.I | re.S)
    out = [re.sub(r"<[^>]+>", "", x).strip(" .") for x in (m.group(1).split(";") if m else [])]
    return [x for x in out if x]


def g78_name(name):
    """A name as a label prints it, cased as a name: "WALT SHRUM" is Walt Shrum."""
    name = re.sub(r"\s+", " ", name).strip(" .,")
    if name.isupper():
        name = re.sub(r"\bMc([a-z])", lambda m: "Mc" + m.group(1).upper(), name.title())
    return name


def g78_performers(item):
    """(people, acts): who a 78's label says performed it, the persons and the acts apart. A performer is a person
    where it is a name of two words or more and no act's (lma_lineup's test for a lineup's name); "X and his Y" is X,
    with Y the act; "X and Trio" is X."""
    names = label_says(item, "Performer")
    if not names:
        c = item.get("metadata", {}).get("creator")
        names = [said(c)] if said(c) else []
    people, acts = [], []
    for n in names:
        n = g78_name(n)
        lead = G78_LEADS.match(n) or G78_BACKED.match(n)
        if lead and lma_lineup._a_name(g78_name(lead.group(1))):
            people.append(g78_name(lead.group(1)))
            acts.append(n)
        elif not re.match(r"(?i)the\s", n) and lma_lineup._a_name(n):
            people.append(n)
        else:
            acts.append(n)
    return list(dict.fromkeys(people)), list(dict.fromkeys(acts))


def from_78(item, bands=()):
    """One side of a 78, as a record of one track: its performers who are people on it, and where the act it is by
    has a verified band page (bands: the names, casefolded, band_names gives), the act too, so the band's page can
    say who of it is presumed there (connectome_card.presume)."""
    m = item.get("metadata", {})
    ident = m.get("identifier", "")
    title = said(m.get("title"))
    people, acts = g78_performers(item)
    date = said(m.get("date"))[:10]
    pd = public_domain_us(date)
    formats = [f"archive.org collection: {GREAT78}"] + \
        ([f"78 rpm: {said(m.get('publisher'))} {said(m.get('publisher-catalog-number'))}".strip()] if said(m.get("publisher")) else []) + \
        ([f"public domain in the US (published {date[:4]})"] if pd else [])
    target = {"kind": "record", "id": f"78:{ident}", "title": title, "date": date,
              "artist": "; ".join(acts) or "; ".join(people), "group": f"78:{ident}", "formats": formats}
    url = f"https://archive.org/details/{ident}"
    track = [{"position": "", "title": title}]
    rows = [credit(p, [], target, "track", track, url, "Great 78", "connectome_store.from_78",
                   excerpt="Performer: " + "; ".join(label_says(item, "Performer") or [said(m.get("creator"))]))
            for p in people]
    rows += [credit(a, [], target, "track", track, url, "Great 78", "connectome_store.from_78", excerpt="Performer: " + a)
             for a in acts if a.casefold() in bands]
    return rows


# ---------------------------------------------------------------------------
# Fetch (raw, once) and build
# ---------------------------------------------------------------------------

MBID = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
# The record it is: a Discogs or a MusicBrainz one, or one of cryptograss's own as arthel has it ("arthel:vowel
# sounds": Justin, #connectome, 4 Dec 2026, 07:26Z, of Vowel Sounds as the test: "preserve the link to the bandcamp
# page"), whose name may have spaces in it.
BANDCAMP_LINE = re.compile(r"^https://([a-z0-9-]+)\.bandcamp\.com/(album|track)/([A-Za-z0-9_-]+) (discogs:[0-9]+|mb:" + MBID +
                           r"|arthel:[a-z0-9]+(?: [a-z0-9]+)*)$")
SOURCE_LINE = re.compile(r"^(discogs [0-9]+|mb " + MBID +
                         r"|lma [A-Za-z0-9._-]+|folkways siris_arc_[0-9]+|bandcamp " + BANDCAMP_LINE.pattern[1:-1] + r")$")


def read_sources(path):
    """A sources file (connectome_sources.txt): `discogs <id>`, `mb <mbid>`, `lma <identifier>`,
    `folkways <record id>`, one a line; and `bandcamp <the record's page> <discogs:id or mb:mbid>`, a record's own
    Bandcamp page and the record of the store it is (bandcamp_says)."""
    out = {"discogs": [], "mb": [], "lma": [], "folkways": [], "bandcamp": []}
    for n, line in enumerate(open(path), 1):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if not SOURCE_LINE.match(line):
            raise ValueError(f"{path}:{n}: not a source: {line!r}")
        kind, ident = line.split(" ", 1)
        out[kind].append(ident)
    return out


def read_names(path):
    return [l.strip() for l in open(path) if l.strip() and not l.lstrip().startswith("#")]


def folkways_record(raw):
    """How fetch gets a record of the Smithsonian's Folklife catalog: the record; with it our copy of the picture
    of its sleeve where Folkways' site has one, as <id>.jpg, and where the Cover Art Archive has one otherwise
    (a record of Rinzler's shelf matched by its title and its people, or one with a Folkways number whose sleeve
    Folkways' site has no picture of); the record's back where the Cover Art release has one, as <id>.back.jpg;
    the address of Folkways' liner notes for it where it has those, as <id>.notes; and where the picture came
    from and which MusicBrainz release said so, as <id>.art. They come together or not at all: a picture or an
    answer that can't be asked for today leaves the record for the next run."""
    def get(ident):
        doc = folkways_dumb.fetch(ident)
        got = folkways_dumb.pictures(doc)
        notes = folkways_dumb.notes(doc) if got["front"] else ""
        stem = os.path.join(raw, "folkways", ident)
        os.makedirs(os.path.dirname(stem), exist_ok=True)
        for ext, said in ((".jpg", got["front"]), (".back.jpg", got["back"]), (".notes", notes.encode()),
                          (".art", json.dumps({"art": got["art"], "mbid": got["mbid"]}).encode())):
            if said:
                with open(stem + ext + ".part", "wb") as out:
                    out.write(said)
                os.replace(stem + ext + ".part", stem + ext)
        return doc
    return get


def bandcamp_ident(line):
    """A `bandcamp` source's file name in the cache: its page, without a slash: thesteelwheels--album--sideways."""
    m = BANDCAMP_LINE.match(line)
    return "--".join(m.group(1, 2, 3))


def bandcamp_page(lines):
    """How fetch gets a `bandcamp` source: the record's own page, read by Sideman (recording_credits.bandcamp_reading:
    with curl, a page every 1.5 seconds, under the name it has always given), kept with the record its line says it
    is. Bandcamp's challenge page, or a page that is no record, is a failure, and waits for the next run."""
    said = {bandcamp_ident(l): l.split(" ", 1) for l in lines}

    def get(ident):
        url, is_ = said[ident]
        return dict(sideman.bandcamp_reading(url), **{"is": is_})
    return get


def bandcamp_named(raw, lines):
    """A `bandcamp` line whose record changed since its page was fetched: the cache says the new one, with no fetch.
    Which record a page is, is the line's to say; what the page says is the page's."""
    for line in lines:
        path = os.path.join(raw, "bandcamp", bandcamp_ident(line) + ".json")
        if os.path.exists(path):
            doc = json.load(open(path))
            if doc.get("is") != line.split(" ", 1)[1]:
                doc["is"] = line.split(" ", 1)[1]
                with open(path + ".part", "w") as out:
                    json.dump(doc, out)
                os.replace(path + ".part", path)


def bandcamp_says(rows, raw):
    """What a record's own Bandcamp page says of it, onto the record (Justin, #connectome, 1 Dec 2026, 21:46Z: "we
    need better sources to find DRM-free, and also permanent releases"; 2 Dec, 00:11Z, of reading the licence off
    the record's page: "this direction is good - build it"). Each page in the cache names the record of the store it
    is (its line in the sources file says so, and a person can check it: the page's artist and title beside the
    record's). That record's formats gain `Bandcamp: <the page>`, since Bandcamp sells a record as files with no
    DRM; and `licence: <the licence>` where the page links a Creative Commons one (connectome_graph.tier: a Full
    Release for the first, a Permanent one for the second). Nobody is put on a record by this: a page's credits are
    prose, and reading who played what out of prose is a person's to do."""
    says = {}
    for fn in sorted(glob.glob(os.path.join(raw, "bandcamp", "*.json"))):
        try:
            doc = json.load(open(fn))
        except ValueError:
            continue
        # a page with no word on its rights sells no files (one that offers only a pressing has none): it says nothing
        if isinstance(doc, dict) and doc.get("is") and doc.get("url") and doc.get("rights"):
            says.setdefault(doc["is"], []).append(doc)
    done = set()
    for r in rows:
        t = r["target"]
        if t["id"] in says and id(t) not in done:      # a reader's rows share one target: said once
            done.add(id(t))
            for doc in says[t["id"]]:
                t["formats"] = (list(t.get("formats") or []) + ["Bandcamp: " + doc["url"]]
                                + ([LICENCE + doc["licence"]] if doc.get("licence") else []))
    return rows


def fetch(raw, discogs=(), mb=(), lma=(), budget=None, clock=time.monotonic, folkways=(), again=(), bandcamp=(),
          search=None):
    """Fetch what the cache under raw lacks; a source that fails is reported and left for the next run.

    budget is how many seconds this run may go on starting fetches; None is as long as it takes. Past it,
    what the cache still lacks is counted as waiting and left for the next run, in the sources' own order.
    The store is built from whatever the cache holds, so new sources reach the graph a run's worth at a time.

    A kind in `again` is fetched again even where the cache has it: Folkways' records are, so a record's
    pictures and its back are asked for once more where they weren't before (blu, #connectome, 30 Nov 2026:
    covers and backs for the whole shelf). One refetch a run of everything the kind holds.

    Why: the Jenkins stage that runs this is in the wiki's own build, one build at a time. archive.org took
    0.4 to 4 seconds an item from blu's machine (13 Nov 2026), so 1,000 new sources fetched in one go keep
    every pickipedia deploy waiting 8 to 18 minutes.

    A fetch already started is not cut short: a run can go past its budget by one request's own timeout.

    Last, each stream-only tape in the cache has archive.org asked, once, which tapes of its night can be kept
    (night_query; `search` is the asking, archive_search unless a test hands in its own). Under the same budget.

    Returns (got, failed, waiting).
    """
    start = clock()
    got, failed, waiting = 0, [], 0
    bandcamp_named(raw, bandcamp)
    for kind, ids, get in (("discogs", discogs, lambda d: sideman.discogs_get(f"releases/{d}")),
                           ("mb", mb, lambda r: sideman.mb_get(f"release/{r}", inc=MB_INC)),
                           (os.path.join("lma", "items"), lma, lma_lineup.fetch),
                           ("folkways", folkways, folkways_record(raw)),
                           ("bandcamp", [bandcamp_ident(l) for l in bandcamp], bandcamp_page(bandcamp))):
        refetch = kind in again
        for ident in ids:
            path = os.path.join(raw, kind, f"{ident}.json")
            if kind.startswith("lma") and any(os.path.exists(p) for p in
                                              glob.glob(os.path.join(raw, "lma", "*", f"{glob.escape(ident)}.json"))):
                continue
            if os.path.exists(path) and not refetch:
                # A Folkways record whose pictures haven't been asked for yet is asked again: its cache predates
                # the backs and the Cover Art matching (its sidecar <id>.art says they were, even when the answer
                # was none), and after that one ask the cache holds (blu, #connectome, 30 Nov 2026).
                if kind != "folkways" or os.path.exists(path[:-len(".json")] + ".art"):
                    continue
            if budget is not None and clock() - start >= budget:
                waiting += 1
                continue
            try:
                doc = get(ident)
            except Exception as e:                      # a source down today is fetched next time
                failed.append(f"{kind} {ident}: {e}")
                continue
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path + ".part", "w") as out:
                json.dump(doc, out)
            os.replace(path + ".part", path)
            got += 1
    for fn in sorted(glob.glob(os.path.join(raw, "lma", "*", "*.json"))):
        with open(fn, "rb") as f:
            text = f.read()
        if STREAM_ONLY.encode() not in text:            # most tapes: not worth reading as JSON to find out
            continue
        try:
            item = json.loads(text)
        except ValueError:
            continue
        query = night_query(item) if isinstance(item, dict) else ""
        ident = tape_says(item)[0] if query else ""
        if not ident or os.path.exists(night_path(raw, ident)):
            continue
        if budget is not None and clock() - start >= budget:
            waiting += 1
            continue
        try:
            found = (search or archive_search)(query)
        except Exception as e:                          # asked again next time
            failed.append(f"lma night {ident}: {e}")
            continue
        path = night_path(raw, ident)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path + ".part", "w") as out:
            json.dump({"item": ident, "asked": query, "downloadable": [i for i in found if i != ident]}, out)
        os.replace(path + ".part", path)
        got += 1
    return got, failed, waiting


def build(raw, arthel=None, lma_names=(), releases=()):
    rows = []
    for fn in sorted(glob.glob(os.path.join(raw, "discogs", "*.json"))):
        rows += from_discogs(json.load(open(fn)))
    for fn in sorted(glob.glob(os.path.join(raw, "mb", "*.json"))):
        rows += from_mb(json.load(open(fn)))
    # the Smithsonian's Folklife catalog, a record a file as it wrote it: who it names on which track (folkways.py)
    for fn in sorted(glob.glob(os.path.join(raw, "folkways", "*.json"))):
        rows += folkways_dumb.credits(json.load(open(fn)), sleeve=folkways_dumb.kept(fn))
    if arthel:
        rows += from_arthel(arthel)
    rows += from_releases(releases, arthel)
    rows = one_night(rows, releases, arthel)
    # and the names the verified band pages give the tape reader (band_names): a band's members are looked for on
    # every tape, so verifying a stint is what puts that picker on the list
    known = {n.casefold() for n in lma_names}
    lma_names = list(lma_names) + [n for n in band_names([r for r in releases if r.get("band")]) if n.casefold() not in known]
    # And every picker another source here already names, read on a tape only in a line of their own with an
    # instrument, the lineup's own shape ("Jed Clark - bass"). Justin, #connectome, 17 Dec 2026: Jed Clark was in the
    # graph from two Discogs records and named on a Station Inn tape the cache held, and the reader never looked for
    # him, since only the names list, the walk and the band pages told it whom to look for (05:51Z: "it's probably time
    # to revisit this process"). Nothing more is fetched: these are pickers the store has, read on tapes it has, so
    # the graph keeps the center of gravity its sources give it (05:59Z: "I'd like to keep bluegrass as a
    # center-of-gravity"). A name of one word is too loose to look for; anywhere else in the notes (a song's writer,
    # a dedication, the file tags) such a name is not read, since that is where writers turn up as players.
    known = {n.casefold() for n in lma_names}
    lineup_only = sorted({r["person"] for r in rows if len(r["person"].split()) >= 2 and r["person"].casefold() not in known})
    def tapes():
        for fn in sorted(glob.glob(os.path.join(raw, "lma", "*", "*.json"))):
            try:
                item = json.load(open(fn))
            except ValueError:
                continue
            if isinstance(item, dict) and "metadata" in item:
                yield item
    # the acts the tapes are by, so a band listed under a tape's "Special Guests:" isn't taken for a person; read in
    # a pass of its own, so the tapes aren't all held at once
    acts = {tape_says(item)[1].casefold() for item in tapes()} - {""}
    # a 78's side is a record, not a night (from_78); the acts with a verified band page are credited on it, so the
    # page can say who of the band is presumed there
    banded = {n.casefold() for r in releases if r.get("band") for n in [r["band"]] + list(r.get("billed_as") or []) if n}
    for item in tapes():
        if is_78(item):
            rows += from_78(item, banded)
        else:
            rows += from_lma(item, lma_names, keepable(raw, tape_says(item)[0]), lineup_only, acts)
    rows, lost = hang_videos(rows, releases)
    for v in lost:
        print(f"video {v['video']} ({v.get('title') or 'no title'}): no show here is {v['of']}, so it hangs on none")
    return bandcamp_says(rows, raw)


# ---------------------------------------------------------------------------
# One picker, spelt several ways (also_spelled= on the picker's page)
# ---------------------------------------------------------------------------

# Justin, #connectome, 17 Dec 2026, 06:26Z, of the five Max Flansburgs the tapes make: "I think we need a 'also
# spelled as, on taper notes' thing on the pickipedia pages for those pickers"; 06:39Z: "yes, go on `also_spelled`".
# A picker's page says it, {{MusicianInfo|also_spelled=Max Flansburgh; Max Flasburg}}, and the template shows it and
# puts the page in this category, so the build asks only for those pages.
ALSO_SPELLED_CATEGORY = "Category:Also spelled on taper notes"
ALSO_SPELLED = re.compile(r"\{\{\s*MusicianInfo\b.*?\|\s*also_spelled\s*=\s*([^|{}\[\]<>\n]+)", re.S | re.I)


def also_spelled(text, title):
    """The other spellings a picker's page gives, in its order: none that is the page's own name."""
    m = ALSO_SPELLED.search(text or "")
    names = [re.sub(r"\s+", " ", n).strip() for n in (m.group(1).split(";") if m else [])]
    return list(dict.fromkeys(n for n in names if n and plain(n) != plain(title)))


def fetch_spellings(get):
    """[{spelled: the page, as: [its other spellings]}] for each page in ALSO_SPELLED_CATEGORY that gives any, as far
    as a person has verified it (verified_text)."""
    titles, cont = [], {}
    while True:
        r = get(dict({"action": "query", "list": "categorymembers", "cmtitle": ALSO_SPELLED_CATEGORY,
                      "cmnamespace": 0, "cmlimit": 500}, **cont))
        titles += [p["title"] for p in r["query"]["categorymembers"]]
        if "continue" not in r:
            break
        cont = r["continue"]
    out = []
    for i in range(0, len(titles), 50):
        r = get({"action": "query", "titles": "|".join(titles[i:i + 50]), "prop": "revisions", "rvprop": "content",
                 "rvslots": "main"})
        for p in r["query"]["pages"]:
            # only what a person has checked: a spelling an emergent proposed waits, as a band's stint does
            # (re, #connectome, 17 Dec 2026, 06:58Z)
            names = also_spelled(verified_text(p["revisions"][0]["slots"]["main"]["content"]), p["title"]) \
                if p.get("revisions") else []
            if names:
                out.append({"spelled": p["title"], "as": names})
    return sorted(out, key=lambda x: x["spelled"])


def spelled_as(rows, spellings):
    """Each credit of a spelling a page gives, given that page's picker: `person` is the page, `as_written` what the
    source wrote. Letters are compared without case or accents. A credit told apart already (told_apart) is left as
    it is, and so is a spelling two pages give: which picker it is, a person says on one of them. Returns (rows,
    {page: {spelling: credits}}, [the spellings two pages give])."""
    owner, twice = {}, set()
    for sp in spellings:
        for n in sp["as"]:
            k = plain(n)
            if k in owner and owner[k] != sp["spelled"]:
                twice.add(n)
            owner.setdefault(k, sp["spelled"])
    owner = {k: v for k, v in owner.items() if k not in {plain(n) for n in twice}}
    joined = {}
    for r in rows:
        page = owner.get(plain(r["person"]))
        if page and "as_written" not in r and r["person"] != page:
            joined.setdefault(page, {}).setdefault(r["person"], 0)
            joined[page][r["person"]] += 1
            r["as_written"], r["person"] = r["person"], page
    return rows, joined, sorted(twice)


# ---------------------------------------------------------------------------
# Nobody is on a stage after the day they died (died= on the picker's page)
# ---------------------------------------------------------------------------

# Justin, #connectome, 20 Dec 2026, 01:19Z, of walking a legend: "yes, let's have day of death if one is known."
# A tape that names a picker is mostly not that picker playing: of the sixty Live Music Archive tapes that name Earl
# Scruggs the reader puts him on the stage of 36, and 18 of those are dated after 28 March 2012, when he died: his
# tunes ("Foggy Mountain Breakdown (Earl Scruggs)"), a medley of them, a festival that bears his name. A picker's
# page says the day, {{MusicianInfo|died=2012-03-28}} (or {{PersonInfo}}), the template shows it and puts the page
# in this category, and the build asks only for those pages. A day counts once a person has verified it
# (verified_text), as a spelling does: "we probably want to mark them to be checked".
DIED_CATEGORY = "Category:People with a day of death"
_INFOBOX = r"\{\{\s*(?:MusicianInfo|PersonInfo)\b.*?\|\s*%s\s*=\s*([^|{}\[\]<>\n]*)"
DIED = re.compile(_INFOBOX % "died", re.S | re.I)
NAME_GIVEN = re.compile(_INFOBOX % "name", re.S | re.I)
# A credit that puts a picker in the music, as connectome_graph.ON_STAGE has it; a name read as a cover's own
# artist ("none"), or only seen ("unread"), puts nobody anywhere and stays as it is.
SEATED = ("song", "song?", "show", "stage", "track", "release")
MERGE_BLOCK, MERGE_TIME, GENESIS_DAY = 15537394, 1663224179, "2015-07-30"


def died(text):
    """The day a picker's page says they died, as far as it says: "2012-03-28", "2012-03", "2012"; "March 28,
    2012" is read too (day_said). '' where the page gives none, or one nobody can read."""
    m = DIED.search(text or "")
    return day_said(m.group(1)) if m else ""


def fetch_died(get):
    """[{died: the page, day: the day it gives, names: [the names the picker goes by]}] for each page in DIED_CATEGORY
    that gives a day, as far as a person has verified it (verified_text). The names are the page's title, its
    infobox's name= where that is another, and the titles of the redirects to it: the names a walk looks the picker
    up by."""
    titles, cont = [], {}
    while True:
        r = get(dict({"action": "query", "list": "categorymembers", "cmtitle": DIED_CATEGORY,
                      "cmnamespace": 0, "cmlimit": 500}, **cont))
        titles += [p["title"] for p in r["query"]["categorymembers"]]
        if "continue" not in r:
            break
        cont = r["continue"]
    out = []
    for i in range(0, len(titles), 50):
        text, also, cont = {}, {}, {}
        while True:                                     # the redirects to fifty pages may come in several answers
            r = get(dict({"action": "query", "titles": "|".join(titles[i:i + 50]), "prop": "revisions|redirects",
                          "rvprop": "content", "rvslots": "main", "rdnamespace": 0, "rdlimit": 500}, **cont))
            for p in r["query"]["pages"]:
                if p.get("revisions"):
                    text[p["title"]] = p["revisions"][0]["slots"]["main"]["content"]
                also.setdefault(p["title"], []).extend(x["title"] for x in p.get("redirects", []))
            if "continue" not in r:
                break
            cont = r["continue"]
        for title in titles[i:i + 50]:
            checked = verified_text(text.get(title, ""))
            day = died(checked)
            if not day:
                continue
            given = NAME_GIVEN.search(checked)
            names = [title] + ([re.sub(r"\s+", " ", given.group(1)).strip()] if given else []) + sorted(also.get(title, []))
            out.append({"died": title, "day": day, "names": list(dict.fromkeys(n for n in names if n))})
    return sorted(out, key=lambda x: x["died"])


def show_floor(date):
    """The earliest day a show's date can mean, as far as it is written: "2012-03-29T00:00:00Z" is 2012-03-29,
    "2012" is 2012. A show dated by a block height ("block 18773279") was no earlier than the day twelve seconds a
    block puts it at since the Merge (a slot is twelve seconds and some go empty, so the block is never earlier
    than that), and one from before the Merge no earlier than the chain itself. '' where it has no date."""
    date = (date or "").strip()
    block = re.fullmatch(r"block (\d+)", date)
    if block:
        n = int(block.group(1))
        if n < MERGE_BLOCK:
            return GENESIS_DAY
        return datetime.datetime.fromtimestamp(MERGE_TIME + (n - MERGE_BLOCK) * 12, datetime.timezone.utc).strftime("%Y-%m-%d")
    m = A_DAY.match(date)
    return m.group(0) if m else ""


def after(show, day):
    """Is a show certainly after a day, comparing only as far as both are written: a tape of 2012-03-29 is after
    2012-03-28; one of 2012-06-01 is not known to be after "2012", nor one of "2012-03" after 2012-03-28; a show
    with no date is after nothing."""
    n = min(len(show), len(day))
    return bool(n) and show[:n] > day[:n]


def after_death(rows, days):
    """The credits without those that put a picker on a show dated after the day their page says they died: a tape,
    a show's page, a video. A record is left alone, since one can come out after its picker has died, and so is a
    credit that puts nobody on the stage. A name two pages give with two days is nobody's: which picker it is, a
    person says. Returns (rows, {page: [the day, how many credits went, on how many shows]})."""
    owner, twice = {}, set()
    for d in days:
        for n in d["names"]:
            k = plain(n)
            if k in owner and owner[k] != (d["died"], d["day"]):
                twice.add(k)
            owner.setdefault(k, (d["died"], d["day"]))
    kept, gone = [], {}
    for r in rows:
        page, day = owner.get(plain(r["person"]), ("", "")) if plain(r["person"]) not in twice else ("", "")
        t = r["target"]
        if page and t.get("kind") == "show" and r["scope"] in SEATED and after(show_floor(t.get("date")), day):
            gone.setdefault(page, {"day": day, "credits": 0, "shows": set()})
            gone[page]["credits"] += 1
            gone[page]["shows"].add(t["id"])
            continue
        kept.append(r)
    return kept, {page: [g["day"], g["credits"], len(g["shows"])] for page, g in gone.items()}


ON_A_STAGE = ("song", "song?", "show", "stage")


def spelling_candidates(db):
    """Names the tapes may spell one picker by, for a person to look at: [[(name, its tapes), ...]], each group the
    most-taped spelling first. Two names are one group's when their letters are close (difflib, 0.85 and over), they
    are on tapes of one act, and never on one tape together: two names on one stage are two pickers."""
    return candidate_groups(db.execute(
        "SELECT c.person, c.target, t.artist FROM credits c JOIN targets t ON t.id = c.target "
        f"WHERE c.source_kind = 'LMA' AND c.scope IN ({','.join('?' * len(ON_A_STAGE))})", ON_A_STAGE))


def candidate_groups(seen):
    """spelling_candidates' groups, of (person, tape, the tape's act) as the caller has them: the store's names, or
    the graph's (connectome_spellings.py, for a picker's talk page)."""
    import difflib
    tapes, acts = {}, {}
    for person, target, artist in seen:
        tapes.setdefault(person, set()).add(target)
        acts.setdefault(person, set()).add((artist or "").casefold())
    names = sorted(tapes)
    keys = {n: plain(n) for n in names}
    up = {n: n for n in names}
    def top(n):
        while up[n] != n:
            up[n] = up[up[n]]
            n = up[n]
        return n
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            if tapes[a] & tapes[b] or not (acts[a] & acts[b]):
                continue
            m = difflib.SequenceMatcher(None, keys[a], keys[b])
            if m.real_quick_ratio() >= 0.85 and m.quick_ratio() >= 0.85 and m.ratio() >= 0.85:
                up[top(a)] = top(b)
    groups = {}
    for n in names:
        groups.setdefault(top(n), []).append(n)
    return sorted(([(n, sorted(tapes[n])) for n in sorted(g, key=lambda n: (-len(tapes[n]), n))]
                   for g in groups.values() if len(g) > 1), key=lambda g: g[0][0])


# ---------------------------------------------------------------------------
# Two pickers with one name (connectome_same_names.txt)
# ---------------------------------------------------------------------------

SAME_NAME_MARKS = ("name", "scene", "other")


def read_same_names(path):
    """The list that tells two pickers of one name apart (Justin, #connectome, 22 Nov 2026, 01:01Z: the Jeff White at
    Pearl is not the Jeff White on the McCoury tapes; his yes to a list, by voice in #ramp, 11 Dec 2026, 17:20Z). A
    line is `source | the name as the source writes it | in the brackets | name, scene or other | who says so`:
    that source's credits of that name are a picker of their own, named the wiki's way, the name and then in
    brackets what tells them apart. What the mark is, in his order: another name the person goes by, else the scene
    they play in, else something else. Returns {(source, name): {"picker", "mark", "what", "says"}}.

    A line that can't be read stops the build, with its number: a picker told apart by half a line is a picker named
    wrong on every graph. The repo's own file is read by a test, so that is found before a merge."""
    out = {}
    with open(path) as f:
        for n, line in enumerate(f, 1):
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = [p.strip() for p in line.split(" | ", 4)]
            if len(parts) != 5 or not all(parts):
                raise ValueError(f"{path}:{n}: five things, ' | ' between: source | name | in the brackets | "
                                 f"name, scene or other | who says so")
            source, name, mark, what, says = parts
            if what not in SAME_NAME_MARKS:
                raise ValueError(f"{path}:{n}: what the brackets hold is one of {', '.join(SAME_NAME_MARKS)}; not {what!r}")
            if "(" in mark or ")" in mark:
                raise ValueError(f"{path}:{n}: the brackets are written by the store; give only what goes in them")
            if (source, name) in out:
                raise ValueError(f"{path}:{n}: {name} of {source} is told apart twice")
            out[(source, name)] = {"picker": f"{name} ({mark})", "mark": mark, "what": what, "says": says}
    return out


def told_apart(rows, same):
    """Each credit a line of the list names, given its own picker: `person` is the picker, `as_written` the name the
    source wrote. Every other credit of that name is left as it was: a line says who is not that picker, and
    nothing of who the rest are. Returns (rows, the lines no credit answered to): such a line names a source the
    store doesn't hold, or a name the source no longer writes."""
    met = set()
    for r in rows:
        key = (r["target"]["id"], r["person"])
        if key in same:
            r["as_written"] = r["person"]
            r["person"] = same[key]["picker"]
            met.add(key)
    return rows, sorted(k for k in same if k not in met)


def fetched_at(raw, target_id):
    """When a target's source was fetched: the time of the file fetch() wrote it into, once, and has kept since
    (raw/<kind>/<id>.json; a tape's under raw/lma/<collection>/). None for a target with no file of its own."""
    kind, _, ident = target_id.partition(":")
    if not ident or "/" in ident or ident.startswith("."):
        return None
    for path in [os.path.join(raw, kind, ident + ".json")] + sorted(glob.glob(os.path.join(raw, kind, "*", glob.escape(ident) + ".json"))):
        if os.path.isfile(path):
            return os.path.getmtime(path)
    return None


def stamp_fetched(rows, raw, read_at):
    """Each row's target says when its source was read (Justin, #connectome, 29 Nov 2026, 19:25Z: a card's bottom line
    is to "clarify what source was used and when it was fetched"): its file's time, where fetch() wrote one (Discogs,
    MusicBrainz, archive.org: fetched once and kept), else read_at, when the store was built: arthel's notes and the
    wiki's pages are read again for each build of it. ISO 8601, UTC, to the second."""
    when = {}
    for r in rows:
        t = r["target"]
        if t["id"] not in when:
            at = fetched_at(raw, t["id"])
            when[t["id"]] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(at if at is not None else read_at))
        t["fetched"] = when[t["id"]]
    return rows


SCHEMA = """
CREATE TABLE targets (id TEXT PRIMARY KEY, kind TEXT, title TEXT, date TEXT, artist TEXT, grp TEXT,
                      formats TEXT,   -- what the source says a record came out on, "; " between
                      venue TEXT, city TEXT,   -- where a show was, as its source says; '' for a record
                      poster TEXT,             -- a show's poster: a wiki file, or a small picture's address
                      sleeve TEXT,             -- a record's sleeve, as JSON: {w, h, notes} (folkways.py); '' for none
                      bands TEXT,              -- a show page's bands, as JSON: [{title, members}], in its order
                      fetched TEXT,            -- when its source was read (stamp_fetched): ISO 8601, UTC
                      videos TEXT,             -- the videos of a show, as JSON: [{cid, title, by}] (hang_videos)
                      tape TEXT);              -- how a tape was made, as JSON: {source, lineage, taper, transferer, made}
CREATE TABLE credits (n INTEGER PRIMARY KEY, person TEXT, mbid TEXT, roles TEXT, target TEXT REFERENCES targets(id),
                      scope TEXT, source TEXT, source_kind TEXT, read_by TEXT, excerpt TEXT);
CREATE TABLE credit_tracks (credit INTEGER REFERENCES credits(n), position TEXT, title TEXT);
CREATE TABLE people (name TEXT PRIMARY KEY, person TEXT, decided_by TEXT);  -- filled by a person, never by a reader
-- Work of another kind than picking, kept apart from credits: no reader of credits, targets or pairs sees these
-- rows (Justin, #connectome, 10 Dec 2026). `work` says the kind ("wrote"); the thing is (target, position, title,
-- part): one track of one release as its source numbers it, and one song of it where the track is a medley;
-- `record` is the release's title, since a record nobody is credited as playing on has no row in targets.
CREATE TABLE works (n INTEGER PRIMARY KEY, person TEXT, work TEXT, roles TEXT, target TEXT, record TEXT,
                    position TEXT, title TEXT, part TEXT, source TEXT, source_kind TEXT, read_by TEXT);
CREATE INDEX credits_person ON credits(person);
CREATE INDEX credits_target ON credits(target);
-- A band's page, as far as a person has verified it (Cryptograss:Bacon graphs/Bands). A stint is one picker in one
-- chair: a claim about the band, never about a night. start and until are as the page writes them ('' where no source
-- says, or still a member); from_day and until_day are the same as whole days, so a day can be asked for:
--   SELECT member, plays FROM stints WHERE band = :band AND (from_day = '' OR from_day <= :day)
--                                                 AND (until_day = '' OR :day < until_day) ORDER BY n
CREATE TABLE bands (name TEXT PRIMARY KEY, kind TEXT, leader TEXT, offshoot_of TEXT,
                    billed_as TEXT);           -- its other names, "; " between
CREATE TABLE stints (n INTEGER PRIMARY KEY, band TEXT REFERENCES bands(name), member TEXT, plays TEXT,
                     start TEXT, until TEXT, from_day TEXT, until_day TEXT, source TEXT, checked TEXT);
CREATE INDEX stints_band ON stints(band);
CREATE INDEX stints_member ON stints(member);
"""


def bands_into(db, bands):
    """The bands and their stints, into a store's database."""
    for b in bands:
        db.execute("INSERT OR IGNORE INTO bands VALUES (?,?,?,?,?)",
                   (b["band"], b.get("kind", ""), b.get("leader", ""), b.get("offshoot_of", ""),
                    "; ".join(b.get("billed_as") or [])))
        for s in b.get("stints") or []:
            db.execute("INSERT INTO stints (band, member, plays, start, until, from_day, until_day, source, checked) "
                       "VALUES (?,?,?,?,?,?,?,?,?)",
                       (b["band"], s["name"], s.get("plays", ""), s.get("from", ""), s.get("until", ""),
                        day_from(s.get("from")), day_until(s.get("until")), s.get("source", ""), s.get("checked", "")))


def to_sqlite(rows, path, bands=(), works=()):
    if os.path.exists(path):
        os.remove(path)
    db = sqlite3.connect(path)
    db.executescript(SCHEMA)
    bands_into(db, bands)
    for i, w in enumerate(works):
        db.execute("INSERT INTO works VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                   (i, w["person"], w["work"], "; ".join(w["roles"]), w["target"], w["record"], w["position"],
                    w["title"], w.get("part", ""), w["source"], w["source_kind"], w["read_by"]))
    for i, r in enumerate(rows):
        t = r["target"]
        db.execute("INSERT OR IGNORE INTO targets VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                   (t["id"], t["kind"], t["title"], t["date"], t.get("artist", ""), t.get("group", t["id"]),
                    "; ".join(t.get("formats") or []), t.get("venue", ""), t.get("city", ""), t.get("poster", ""),
                    json.dumps(t["sleeve"], sort_keys=True) if t.get("sleeve") else "",
                    json.dumps(t["bands"], ensure_ascii=False) if t.get("bands") else "", t.get("fetched", ""),
                    json.dumps(t["videos"], ensure_ascii=False) if t.get("videos") else "",
                    json.dumps(t["tape"], ensure_ascii=False, sort_keys=True) if t.get("tape") else ""))
        db.execute("INSERT INTO credits VALUES (?,?,?,?,?,?,?,?,?,?)",
                   (i, r["person"], r.get("mbid"), "; ".join(r["roles"]), t["id"], r["scope"], r["source"],
                    r["source_kind"], r["read_by"], r.get("excerpt")))
        for tr in r["tracks"]:
            db.execute("INSERT INTO credit_tracks VALUES (?,?,?)", (i, tr["position"], tr["title"]))
    db.commit()
    return db


# Two people on the same track of the same target, by the same source's own numbering.
SAME_TRACK = """
SELECT DISTINCT b.person, t.title, ta.position, ta.title, a.source
FROM credits a JOIN credit_tracks ta ON ta.credit = a.n
JOIN credits b ON b.target = a.target AND b.source = a.source AND b.person != a.person
JOIN credit_tracks tb ON tb.credit = b.n AND tb.position = ta.position AND tb.title = ta.title
JOIN targets t ON t.id = a.target
WHERE a.person = ? ORDER BY b.person
"""


ON_STAGE = {"song", "song?", "show", "stage"}


def pairs(rows):
    """Each two people credited on one target, and how far the credits put them together:

      track   the same source puts both on the same track (position and title)
      show    both on the stage at one show (song, song?, show or stage scope)
      apart   one show, but at least one of them not on its stage (bill, festival, taper, unread)
      record  one record, and no source puts them on the same track

    Returns [{"a", "b", "target", "kind", "tracks"}], names sorted; tracks are
    the shared ones, as [source, position, title].
    """
    by_target = {}
    kinds = {}
    for r in rows:
        t = r["target"]["id"]
        kinds[t] = r["target"]["kind"]
        p = by_target.setdefault(t, {}).setdefault(r["person"], {"tracks": set(), "scopes": set()})
        p["scopes"].add(r["scope"])
        for tr in r["tracks"]:
            p["tracks"].add((r["source"], tr["position"], tr["title"]))
    out = []
    for t in sorted(by_target):
        people = by_target[t]
        names = sorted(people)
        for i, a in enumerate(names):
            for b in names[i + 1:]:
                shared = sorted(people[a]["tracks"] & people[b]["tracks"])
                if shared:
                    kind = "track"
                elif kinds[t] == "show":
                    kind = "show" if (people[a]["scopes"] & ON_STAGE and people[b]["scopes"] & ON_STAGE) else "apart"
                else:
                    kind = "record"
                out.append({"a": a, "b": b, "target": t, "kind": kind, "tracks": [list(x) for x in shared]})
    return out


def main(argv):
    ap = argparse.ArgumentParser(description="Connectome store: credits off the wiki.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch")
    f.add_argument("--raw", required=True)
    f.add_argument("--discogs", nargs="*", default=[])
    f.add_argument("--mb", nargs="*", default=[])
    f.add_argument("--sources", nargs="+", default=[],
                   help="sources files (connectome_sources.txt; the walker's walked_sources.txt), fetched as well")
    f.add_argument("--budget", type=float, metavar="SECONDS",
                   help="stop starting fetches after this long; what's left waits for the next run")
    f.add_argument("--again", nargs="*", default=[], metavar="KIND",
                   help="a kind fetched again where the cache has it (folkways: its records' pictures and backs)")
    b = sub.add_parser("build")
    b.add_argument("--raw", required=True)
    b.add_argument("--arthel")
    b.add_argument("--lma-names", nargs="+", default=[],
                   help="files, one name per line, for the LMA parser to look for (connectome_names.txt; walked_names.txt)")
    b.add_argument("--out", required=True)
    b.add_argument("--db")
    b.add_argument("--releases", help="the ready tracks, as `releases` wrote them")
    b.add_argument("--same-names", help="the list that tells two pickers of one name apart (connectome_same_names.txt)")
    r = sub.add_parser("releases", help="read the wiki's ready tracks (state: production), its videos, its show "
                                        "pages and its band pages into a file")
    r.add_argument("--wiki", default="https://pickipedia.xyz/")
    r.add_argument("--out", required=True)
    e = sub.add_parser("pairs", help="write every pair as JSON, for a viewer")
    e.add_argument("--credits", required=True)
    e.add_argument("--out", required=True)
    q = sub.add_parser("together")
    q.add_argument("name")
    q.add_argument("--db", required=True)
    args = ap.parse_args(argv[1:])
    if args.cmd == "fetch":
        src = {"discogs": [], "mb": [], "lma": [], "folkways": [], "bandcamp": []}
        for path in args.sources:
            for kind, ids in read_sources(path).items():
                src[kind] += [i for i in ids if i not in src[kind]]
        got, failed, waiting = fetch(args.raw, args.discogs + src["discogs"], args.mb + src["mb"], src["lma"],
                                     budget=args.budget, folkways=src["folkways"], again=args.again,
                                     bandcamp=src["bandcamp"])
        print(f"fetched {got}; {len(failed)} failed" + (f"; {waiting} waiting for the next run" if waiting else "")
              + "".join("\n  " + f for f in failed[:20]))
    elif args.cmd == "build":
        names = []
        for path in args.lma_names:
            names += [n for n in read_names(path) if n not in names]
        text = open(args.releases).read() if args.releases and os.path.exists(args.releases) else ""
        releases = json.loads(text) if text.strip() else []
        same = read_same_names(args.same_names) if args.same_names else {}
        rows, idle = told_apart(build(args.raw, args.arthel, names, releases), same)
        rows, spelt, twice = spelled_as(rows, [r for r in releases if r.get("spelled")])
        rows, gone = after_death(rows, [r for r in releases if r.get("died")])
        rows = stamp_fetched(rows, args.raw, time.time())
        with open(args.out, "w") as out:
            for r in rows:
                out.write(json.dumps(r, ensure_ascii=False, sort_keys=True) + "\n")
        bands = [r for r in releases if r.get("band")]
        other = works(args.raw)
        if args.db:
            to_sqlite(rows, args.db, bands, other)
            # who each spelling is, as the picker's page says: the table a person fills, never a reader
            with sqlite3.connect(args.db) as db:
                db.executemany("INSERT OR REPLACE INTO people VALUES (?, ?, ?)",
                               [(n, page, f"also_spelled on {page}") for page, ns in spelt.items() for n in ns])
        people = {r["person"] for r in rows}
        targets = {r["target"]["id"] for r in rows}
        print(f"{len(rows)} credits, {len(people)} names, {len(targets)} targets"
              + (f", {len(bands)} bands with {sum(len(b['stints']) for b in bands)} stints" if bands else ""))
        # work of other kinds, kept apart: counted here so a build says what it holds before anything draws it
        wrote = [w for w in other if w["work"] == "wrote"]
        joined = work_pairs(wrote)
        print(f"wrote: {len(wrote)} credits on {len({(w['target'], w['position'], w['title']) for w in wrote})} tracks, "
              f"{len({w['person'] for w in wrote})} writers, {len(joined)} pairs who wrote one track together, "
              f"{len({n for p in joined for n in (p['a'], p['b'])} - people)} of those writers credited as playing nowhere")
        if spelt or twice:
            print(f"also spelled: {sum(len(ns) for ns in spelt.values())} spellings joined to {len(spelt)} pickers"
                  + "".join(f"\n  {page}: " + ", ".join(f"{n} ({k})" for n, k in ns.items()) for page, ns in sorted(spelt.items()))
                  + "".join(f"\n  given on two pages, so joined to neither: {n}" for n in twice))
        if gone:
            print(f"died: {sum(g[1] for g in gone.values())} credits on {sum(g[2] for g in gone.values())} shows left out, "
                  f"dated after the day {len(gone)} pickers' pages say they died"
                  + "".join(f"\n  {page} ({day}): {n} on {shows}" for page, (day, n, shows) in sorted(gone.items())))
        if same:
            apart = sorted({(r["person"], r["target"]["id"]) for r in rows if "as_written" in r and (r["target"]["id"], r["as_written"]) in same})
            print(f"same names: {len(same)} told apart" + "".join(f"\n  {p} on {t}" for p, t in apart)
                  + "".join(f"\n  nothing answers to: {name} of {source}" for source, name in idle))
    elif args.cmd == "releases":
        rels = fetch_releases(args.wiki)
        with open(args.out + ".part", "w") as out:
            json.dump(rels, out, ensure_ascii=False, sort_keys=True, indent=1)
        os.replace(args.out + ".part", args.out)
        tracks = [r for r in rels if r.get("cid")]
        videos = [r for r in rels if r.get("video")]
        shows = [r for r in rels if r.get("show")]
        print(f"{len(tracks)} tracks ready: " + "; ".join(r["title"] or r["cid"] for r in tracks))
        print(f"{len(videos)} videos of two or more, or of a show they name: " + "; ".join(r["title"] or r["video"] for r in videos))
        print(f"{len(shows)} show pages: " + "; ".join(r["show"] for r in shows))
        bands = [r for r in rels if r.get("band")]
        print(f"{len(bands)} band pages with something verified: "
              + "; ".join(f"{b['band']} ({len(b['stints'])} stints, {len(lineups(b['stints']))} lineups"
                          + (f"; not read: {', '.join(b['unread'])}" if b.get("unread") else "") + ")" for b in bands))
    elif args.cmd == "pairs":
        rows = [json.loads(l) for l in open(args.credits)]
        ps = pairs(rows)
        json.dump(ps, open(args.out, "w"), ensure_ascii=False)
        from collections import Counter
        print(len(ps), "pairs", dict(Counter(p["kind"] for p in ps)))
    elif args.cmd == "together":
        db = sqlite3.connect(args.db)
        for other, title, pos, track, src in db.execute(SAME_TRACK, (args.name,)):
            print(f"{other}: {track} ({pos or 'no position'}) on {title}  {src}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
