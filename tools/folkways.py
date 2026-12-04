#!/usr/bin/env python3
"""
Folkways: who the Smithsonian's own catalog says played with whom.

    python3 tools/folkways.py record siris_arc_324623                   one record, straight from the Smithsonian
    python3 tools/folkways.py catalog --cache DIR                       the whole catalog, once (360 MB read, 40 kept)
    python3 tools/folkways.py who "Bill Monroe" --cache DIR             every record that names him, and who with
    python3 tools/folkways.py between "Bill Monroe" "Peter Rowan" --cache DIR
    python3 tools/folkways.py sources "Bill Monroe" --cache DIR         lines for connectome_sources.txt

Justin, #connectome, 29 Nov 2026: "you know we haven't thought about Folkways", and then: "please build a specific
Artificial Dumb for Folkways, as its own module that we can show off to the community."

What it reads. Moses Asch's Folkways masters and 78s, Ralph Rinzler's field tapes and his shelf of records, and the
rest of the Ralph Rinzler Folklife Archives and Collections are catalogued by the Smithsonian's Center for Folklife
and Cultural Heritage, one record a tape or a disc. The Smithsonian gives that catalog away: every record marked
CC0, in 256 plain files anyone can fetch with no key (DUMP below; a record's file is named by the first two
letters of the SHA-1 of its address, so one record costs one file). Only the catalog is free. The recordings
themselves are not ("No duplication allowed listening and viewing for research purposes only", most of them say),
and nothing here goes near the sound.

How it reads. No guessing, and nothing a person couldn't do with the record open beside them:

  a record    a line of the dump the Smithsonian marks CC0, for a thing it calls a sound recording (in the
              title, "[sound recording]", or in its type). Anything else gives nothing: a box of photographs
              names performers too, and is no stage.
  who         the names the catalog labels "performer" or "artist", where its own index calls the name a person.
              A group ("Stone Mountain Boys (Musical group)", "Osborne Brothers") is kept on the record, in
              `groups`, and is no picker: a band is not a credit. Who a record is billed to the catalog
              doesn't say, so `artist` is empty.
  when        the catalog's date, as written ("196x"); for a tape with none, the year its "Recorded in:" note
              ends with.
  the name    the catalog files people as a library does: "Monroe, Bill 1911-1996". Turned round it is
              "Bill Monroe" (straight), and the heading as filed is kept beside it, in `excerpt`.
  where       the catalog's "Track information" lines: "103 Molly and Tenbrooks / Bill Monroe, Kenny Baker,
              Peter Rowan. Guitar,Mandolin,Banjo,Fiddle". Someone is on a track when its line names them, and
              their credit says which tracks. Someone the record names and no track line does is credited
              on the record, with no tracks: the source doesn't say where.
  what        nothing. The catalog gives a track's instruments, not who held which, so `roles` stays empty.

  the sleeve  where the catalog gives the record a number on one of the labels Folkways keeps (LABELS), Folkways' own
              site has a small picture of its sleeve under that number, 270 px wide (COVERS). `cover` fetches it
              and the store keeps the copy beside the record, to be served from our side: nobody's reader is
              sent to the Smithsonian's server for a picture. The sleeves are Folkways' (c), not CC0 as the
              catalog is: a small copy beside the record it identifies, as a discography shows one (Justin,
              #connectome, 29 Nov 2026: "Can we put the actual graphic of the record sleeve in the bacon
              graphs?", and to the fair-use reading of it, "Yep, go ahead"). A field tape has no sleeve.
              A sleeve is drawn in its own shape, never cut to a circle (Justin, 20:35Z: "I think it's a bad look
              to represent them as anything other than their original shape"), so the record says how wide and
              how tall its picture is (`shape`), read from the copy. And it says where Folkways' own liner notes
              for it are (`notes`, NOTES: the booklet, with the sleeve at full size), for the same message's "a
              link to the folkways page to show their info (and the full-size images)": only where Folkways
              answers for that address the day the record is fetched. The album's page on folkways.si.edu is
              named by its title, not its number, and that site turns away anything that isn't a person's
              browser, so no reader here can find it: the notes are the link this tool can check.

So two pickers are tied to one track only when the cataloguer wrote both names on that track's line. Two on one
tape and never on one line (Bill Monroe and Red Smiley, an afternoon at Fincastle in 1966) share the record and
nothing more, which is what connectome_store.pairs calls "record". A compilation ties nobody tighter than that.

Which records the store reads is said in connectome_sources.txt, one `folkways <id>` a line, as for any other
source: a person puts the line there, and `sources` prints them to be looked over first. No walk adds them yet. Two
people of one name are one name here; the catalog's dates ("1911-1996") are in the excerpt for whoever has to tell
them apart.

Nothing but the standard library.
"""
import argparse
import hashlib
import json
import os
import re
import sys
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

DUMP = "https://smithsonian-open-access.s3-us-west-2.amazonaws.com/metadata/edan/cfchfolklife/"
PAGE = "https://www.si.edu/object/"            # a record's own page: PAGE + "siris_arc_324623"
COVERS = "https://folkways-media.si.edu/images/album_covers/SF270/"      # a sleeve as Folkways shows it: + "FW02366.jpg"
OURS = "https://pickipedia.xyz/assets/connectome/covers/"                # our copy of one: + "siris_arc_328964.jpg"
NOTES = "https://folkways-media.si.edu/docs/folkways/artwork/"           # Folkways' liner notes for one: + "FW02366.pdf"
MB = "https://musicbrainz.org/ws/2/release/?query="                      # + a quoted search + "&fmt=json&limit=25"
CAA = "https://coverartarchive.org/release/"                             # one release's art: CAA + mbid + "/back"
# What MusicBrainz may file one of Folkways' own numbers under: the site's prefix, and the prefix printed on
# the old sleeves ("FW02318" is printed "FA 2318"). A number only matches a release whose label is this family's.
PREFIXES = {"FW": ("FW", "FA"), "SFW": ("SFW",), "MON": ("MON",), "COOK": ("COOK", "Cook"), "PAR": ("PAR",)}
FAMILY = ("folkways", "monitor", "cook", "paredon")                      # in a MusicBrainz label's name
# The labels Folkways keeps, as the catalog writes them before a record's number, and as Folkways' site does.
LABELS = {"Folkways": "FW", "Smithsonian Folkways": "SFW", "Monitor": "MON", "Cook": "COOK", "Paredon": "PAR"}
USER_AGENT = "pickipedia-folkways/0.1 (https://pickipedia.xyz; Artificial Dumb)"
FILES = [f"{n:02x}.txt" for n in range(256)]
IDENT = re.compile(r"siris_arc_[0-9]+$")
WHO = ("performer", "artist")
SUFFIX = re.compile(r"(jr|sr|ii|iii|iv)\.?$", re.I)
TRACK = re.compile(r"^(\S*\d\S*?)\.?\s+(.*)$")


def http_get(url, timeout=60):
    with urlopen(Request(url, headers={"User-Agent": USER_AGENT}), timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")


def http_bytes(url, timeout=60):
    with urlopen(Request(url, headers={"User-Agent": USER_AGENT}), timeout=timeout) as r:
        return r.read()


def http_there(url, timeout=60):
    """Is there something at this address: True, or False where the server says there is not (404). Any other
    trouble is the caller's to hear of."""
    try:
        with urlopen(Request(url, method="HEAD", headers={"User-Agent": USER_AGENT}), timeout=timeout) as r:
            return r.status == 200
    except HTTPError as e:
        if e.code == 404:
            return False
        raise


def where(ident):
    """The file of the dump a record is in."""
    return hashlib.sha1(("edanmdm:" + ident).encode()).hexdigest()[:2] + ".txt"


def ident_of(raw):
    return str(raw.get("url") or "").partition(":")[2]


def is_free(raw):
    """Whether the Smithsonian marks this record's metadata CC0."""
    usage = (raw.get("content") or {}).get("descriptiveNonRepeating", {}).get("metadata_usage") or {}
    return raw.get("type") == "edanmdm" and usage.get("access") == "CC0" and bool(IDENT.match(ident_of(raw)))


def sounds(raw):
    """Whether the catalog calls the thing a sound recording: in its title, or in its type."""
    title = str(((raw.get("content") or {}).get("descriptiveNonRepeating", {}).get("title") or {}).get("content") or "")
    return "[sound recording" in title.lower() or any("sound recording" in t.lower() for t in said(raw, "objectType"))


def records(text):
    """The free catalog records in one file of the dump, each as the Smithsonian wrote it."""
    for line in text.splitlines():
        if '"edanmdm:' not in line:
            continue
        try:
            raw = json.loads(line)
        except ValueError:
            continue
        if is_free(raw):
            yield raw


def fetch(ident, get=http_get, dump=DUMP):
    """One record, by the id in its address (siris_arc_324623): the file it is in is fetched and it is picked out."""
    if not IDENT.match(ident):
        raise ValueError(f"not a Folklife catalog record: {ident!r}")
    for raw in records(get(dump + where(ident))):
        if ident_of(raw) == ident:
            return raw
    raise LookupError(f"{ident} is not in {dump}{where(ident)}, or is not marked CC0")


def straight(heading):
    """A name as people say it, from the catalog's heading: "Mainer, J. E. (Joseph E.)" is J. E. Mainer."""
    parts = [p.strip() for p in re.sub(r"\s*\([^)]*\)", "", heading or "").split(",") if p.strip()]
    if len(parts) < 2:
        return parts[0] if parts else ""
    name = re.sub(r"(?<=\w\w)\.$", "", parts[1]) + " " + parts[0]         # "Smith, John." but "Mainer, J. E."
    return name + (" " + parts[2] if len(parts) > 2 and SUFFIX.match(parts[2]) else "")


def said(raw, label):
    return [str(x.get("content") or "").strip() for x in (raw.get("content") or {}).get("freetext", {}).get(label) or []]


def people(raw):
    """Who the record names as playing: ([(name, heading as filed)], [groups])."""
    content = raw.get("content") or {}
    index = [i for i in content.get("indexedStructured", {}).get("name") or [] if isinstance(i, dict) and i.get("content")]
    persons, groups = [], []
    for n in content.get("freetext", {}).get("name") or []:
        filed = str(n.get("content") or "").strip()
        hits = [i for i in index if filed.startswith(i["content"])]
        if str(n.get("label") or "").lower() not in WHO or not hits:
            continue
        hit = max(hits, key=lambda i: len(i["content"]))
        if str(hit.get("type")).startswith("personal"):
            name = straight(hit["content"])
            if name and name.casefold() not in {p.casefold() for p, _ in persons}:
                persons.append((name, filed))
        elif str(hit.get("type")).startswith("corporate"):
            group = re.sub(r"\s*\(Musical group\)\s*$", "", hit["content"]).strip()
            if group and group not in groups:
                groups.append(group)
    return persons, groups


def tracks(raw):
    """The record's track lines: [(position, title, what the line says after the title)]."""
    out = []
    for x in (raw.get("content") or {}).get("freetext", {}).get("notes") or []:
        if x.get("label") != "Track information":
            continue
        line = str(x.get("content") or "").strip()
        head, slash, after = line.partition(" /")
        m = TRACK.match(head.strip())
        out.append((m.group(1), m.group(2).strip(), after.strip()) if m else ("", head.strip(), after.strip()))
    return out


def names(name, text):
    """Whether a line names somebody: the whole name, as a name."""
    return bool(re.search(r"(?<!\w)" + re.escape(name) + r"(?!\w)", text, re.I))


def recorded(raw):
    """The year a "Recorded in:" note ends with ("Recorded in: Fincastle (Va.), United States, Virginia, 1966."),
    for a tape the catalog gives no other date; '' where no note says."""
    for note in said(raw, "notes"):
        m = re.match(r"Recorded in:.*\b(\d{4})\.?$", note)
        if m:
            return m.group(1)
    return ""


def album(raw):
    """Folkways' own number for the record, as its site writes it: "Folkways.2366" is FW02366; '' where the catalog
    gives none on a label Folkways keeps."""
    for number in said(raw, "identifier"):
        m = re.match(r"^(.+?)[. ](\d{1,5})$", number)
        if m and m.group(1) in LABELS:
            return LABELS[m.group(1)] + m.group(2).zfill(5)
    return ""


def digits(text):
    """A number's digits, leading zeros gone: "FW02318" and "FA 2318" are both "2318"; "FW-318" is "318"."""
    return re.sub(r"^0+", "", "".join(ch for ch in str(text).upper() if ch.isdigit()))


def mb_by_catno(code, get=http_get):
    """The MusicBrainz release Folkways' own number names, or '' where no release on MusicBrainz carries it: the
    number is searched as its site spells it and as the old sleeves print it ("FW02318" as "FA 2318"), and a
    release only counts where one of its labels is this family's and its own number's digits are the same ones.
    Where several count, the one with the oldest date wins; a dateless one loses to a dated one."""
    if not code:
        return ""
    number = digits(code)
    forms = []
    # the letters the number starts with are its label's: "FW" of FW02366, "COOK" of COOK01234. Its first three
    # characters are not ("FW0"): asked for that way, every Folkways number was a KeyError, and its record's
    # pictures failed (Jenkins, 2 Dec 2026, in each of the 20 builds it keeps: "folkways siris_arc_324703: 'FW0'").
    for prefix in PREFIXES.get(re.match(r"[A-Z]*", code).group(0), ()):
        for say in {number, number.zfill(5)}:
            forms += [f'catno:"{prefix} {say}"', f'catno:"{prefix}{say}"']
    best = None
    for form in dict.fromkeys(forms):
        try:
            said = json.loads(get(MB + form.replace(" ", "+") + "&fmt=json&limit=25"))
        except Exception:
            continue
        for release in said.get("releases", []):
            own = [(l.get("label") or {}).get("name") or "" for l in release.get("label-info", []) if isinstance(l.get("label"), dict)]
            if not any(any(word in name.casefold() for word in FAMILY) for name in own):
                continue
            carried = [l.get("catalog-number") or "" for l in release.get("label-info", [])]
            if not any(digits(c) == number and c for c in carried):
                continue
            date = str(release.get("date") or "9999")
            vinyl = not any((m.get("format") or "") == "CD" for m in release.get("media", []))
            key = (0 if vinyl else 1, date, release.get("id", ""))
            if best is None or key < best[0]:
                best = (key, release["id"])
    return best[1] if best else ""


def same_words(a, b):
    """Whether two titles are the same words: their letters and digits only, so "Bunk Johnson: The Last
    Testament" and "The Last Testament of ..." are not the same, but "Folk Festival at Newport, 1960, Vol. 1"
    and "Folk Festival at Newport 1960 Vol 1" are."""
    key = lambda t: "".join(ch for ch in str(t).casefold() if ch.isalnum())
    return bool(key(a)) and key(a) == key(b)


def mb_by_title_artist(title, people, groups, get=http_get):
    """The MusicBrainz release a record's title and its own people name, for a record that carries no Folkways
    number (Rinzler's shelf: County, Vanguard, Takoma...), or '' where MusicBrainz has none that says so. A
    release only counts where its title is the same words, and one of the record's own people or groups is
    among its artists, whole or by its last name. Where several count, the oldest wins."""
    said_any = False
    best = None
    for who in list(dict.fromkeys([g for g in groups if g] + [p for p, _ in people if p])):
        last = who.split()[-1] if who.split() else ""
        for ask in (f'release:"{title}" AND artist:"{who}"', f'"{title}" AND artist:"{who}"'):
            said_any = True
            try:
                said = json.loads(get(MB + ask.replace(" ", "+") + "&fmt=json&limit=25"))
            except Exception:
                continue
            for release in said.get("releases", []):
                if not same_words(release.get("title") or "", title):
                    continue
                credit = " ".join(a.get("name", "") if isinstance(a, dict) else str(a.get("name", ""))
                                  for a in release.get("artist-credit", [])).casefold()
                words = who.casefold()
                if words not in credit and (len(last) < 3 or last.casefold() not in credit):
                    continue
                date = str(release.get("date") or "9999")
                key = (date, release.get("id", ""))
                if best is None or key < best[0]:
                    best = (key, release["id"])
            if best:
                return best[1]
    return ""


def caa_bytes(mbid, kind, get=http_bytes):
    """One side of a release's art, as the Cover Art Archive keeps it: the picture's bytes, or None where the
    archive has none under that side. The archive answers a miss with a 404."""
    if not mbid:
        return None
    try:
        picture = get(CAA + mbid + "/" + kind)
    except HTTPError as e:
        if e.code in (404, 307):
            return None
        raise
    return picture if picture[:3] in (b"\xff\xd8\xff", b"\x89PN") else None


def pictures(raw, get=http_bytes, search=http_get, there=http_there):
    """What our side keeps of a record's pictures: {"front", "back", "art", "mbid"} — the bytes of the sleeve and
    of the back (None where there is none), where the front came from ("folkways" where Folkways' own site has
    it, "caa" where the Cover Art Archive does, '' for none), and the MusicBrainz release the Cover Art one is
    ('' where Folkways' own site does). A record with Folkways' own sleeve gets its back from the Cover Art
    release of its own number; a record with no number (Rinzler's shelf of other labels' LPs) is matched by its
    title and its people, and only a release that says both gives a picture (blu, 30 Nov 2026: four covers in
    twelve by title alone was the wrong record four times)."""
    out = {"front": None, "back": None, "art": "", "mbid": ""}
    r = reading(raw)
    if not r:
        return out
    front = cover(raw, get=get)
    if front:
        out["front"], out["art"] = front, "folkways"
    code = album(raw)
    mbid = mb_by_catno(code, get=search)
    if not mbid:
        mbid = mb_by_title_artist(r["title"], r["people"], r["groups"], get=search)
    if not mbid:
        return out
    out["mbid"] = mbid
    back = caa_bytes(mbid, "back", get=get)
    if back:
        out["back"] = back
    if not front:
        front_caa = caa_bytes(mbid, "front", get=get)
        if front_caa:
            out["front"], out["art"] = front_caa, "caa"
    return out


def cover(raw, get=http_bytes):
    """The picture of the record's sleeve, as Folkways' site has it: a JPEG's bytes, or None where the record has no
    Folkways number or the site has no picture under it. Any other trouble is the caller's to hear of."""
    code = album(raw)
    if not code or not reading(raw):
        return None
    try:
        picture = get(COVERS + code + ".jpg")
    except HTTPError as e:
        if e.code == 404:
            return None
        raise
    return picture if picture[:3] == b"\xff\xd8\xff" else None


def notes(raw, there=None):
    """Where Folkways' own liner notes for the record are, the sleeve at full size in them: '' where the record has
    no Folkways number, or Folkways has no notes under it."""
    code = album(raw)
    return NOTES + code + ".pdf" if code and reading(raw) and (there or http_there)(NOTES + code + ".pdf") else ""


def shape(picture):
    """How wide and how tall a JPEG is, from its own frame header: (0, 0) for anything that doesn't say."""
    at = 2
    while picture[:2] == b"\xff\xd8" and at + 9 <= len(picture):
        if picture[at] != 0xFF:
            return (0, 0)
        mark, size = picture[at + 1], int.from_bytes(picture[at + 2:at + 4], "big")
        if 0xC0 <= mark <= 0xCF and mark not in (0xC4, 0xC8, 0xCC):       # a frame header: its height, then its width
            return (int.from_bytes(picture[at + 7:at + 9], "big"), int.from_bytes(picture[at + 5:at + 7], "big"))
        at += 2 + size
    return (0, 0)


def kept(path):
    """What the store keeps of a record's sleeve beside the record at `path` (<id>.json): {"w", "h", "notes",
    "back", "art", "mbid"} — the picture's own size from our copy of it (<id>.jpg), where Folkways' liner notes
    for it are (<id>.notes, where there are any), the back's own size (<id>.back.jpg, where there is one), and
    where the picture came from and which MusicBrainz release said so (<id>.art, where the Cover Art Archive
    does). None for a record with no picture kept, or one whose picture doesn't say its size."""
    stem = path[:-len(".json")]
    if not os.path.exists(stem + ".jpg"):
        return None
    with open(stem + ".jpg", "rb") as f:
        w, h = shape(f.read(65536))
    if not (w and h):
        return None
    said_notes = open(stem + ".notes").read().strip() if os.path.exists(stem + ".notes") else ""
    back = (0, 0)
    if os.path.exists(stem + ".back.jpg"):
        with open(stem + ".back.jpg", "rb") as f:
            back = shape(f.read(65536))
    came = {}
    if os.path.exists(stem + ".art"):
        try:
            came = json.load(open(stem + ".art"))
        except ValueError:
            came = {}
    return {"w": w, "h": h, "notes": said_notes if said_notes.startswith(NOTES) else "",
            "back": {"w": back[0], "h": back[1]} if back[0] and back[1] else None,
            "art": came.get("art") or "folkways", "mbid": came.get("mbid") or ""}


def reading(raw):
    """One record as this tool reads it; None for one that isn't free, or isn't a sound recording. Everything in it
    is the catalog's."""
    if not (is_free(raw) and sounds(raw)):
        return None
    ident = ident_of(raw)
    title = str((raw["content"]["descriptiveNonRepeating"].get("title") or {}).get("content") or "")
    persons, groups = people(raw)
    lines = tracks(raw)
    return {"id": ident, "page": PAGE + ident, "title": re.sub(r"\s*\[sound recording[\]}]", "", title, flags=re.I).strip(),
            "date": (said(raw, "date") or [recorded(raw)])[0], "groups": groups, "people": persons,
            "tracks": [(pos, name, [p for p, _ in persons if names(p, after)]) for pos, name, after in lines],
            "formats": said(raw, "physicalDescription"), "collection": (said(raw, "setName") or [""])[0],
            "numbers": said(raw, "identifier"), "topics": said(raw, "topic")}


def credits(raw, sleeve=None):
    """The record's credits, in connectome_store's shape: one a person. sleeve: what is kept of its sleeve (`kept`),
    where our copy of the picture is: the record then says where its picture is, its shape, and Folkways' notes."""
    r = reading(raw)
    if not r:
        return []
    target = {"kind": "record", "id": "folkways:" + r["id"], "title": r["title"], "date": r["date"],
              "artist": "", "group": "folkways:" + r["id"], "formats": r["formats"],
              "groups": r["groups"], "collection": r["collection"], "numbers": r["numbers"]}
    if sleeve:
        target["poster"] = OURS + r["id"] + ".jpg"
        target["sleeve"] = {"w": sleeve["w"], "h": sleeve["h"], "notes": sleeve.get("notes") or "",
                            "back": sleeve.get("back") or None, "art": sleeve.get("art") or "folkways",
                            "mbid": sleeve.get("mbid") or ""}
    rows = []
    for name, filed in r["people"]:
        on = [{"position": pos, "title": title} for pos, title, who in r["tracks"] if name in who]
        rows.append({"person": name, "mbid": None, "roles": [], "target": target, "scope": "track" if on else "release",
                     "tracks": on, "source": r["page"], "source_kind": "Smithsonian", "read_by": "folkways.credits",
                     "excerpt": filed})
    return rows


# ---------------------------------------------------------------------------------------------------------------
# The whole catalog, for looking people up: kept under the cache as the Smithsonian wrote it, less the records
# that name nobody playing.
# ---------------------------------------------------------------------------------------------------------------

def keep(cache, get=http_get, dump=DUMP, budget=None, clock=time.monotonic):
    """Fetch the files of the dump the cache lacks, for `budget` seconds at most. Returns (got, waiting)."""
    start, got, waiting = clock(), 0, 0
    os.makedirs(os.path.join(cache, "folkways"), exist_ok=True)
    for name in FILES:
        path = os.path.join(cache, "folkways", name[:2] + ".jsonl")
        if os.path.exists(path):
            continue
        if budget is not None and clock() - start >= budget:
            waiting += 1
            continue
        with open(path + ".part", "w") as out:
            for raw in records(get(dump + name)):
                if sounds(raw) and any(people(raw)):
                    out.write(json.dumps(raw, ensure_ascii=False, sort_keys=True) + "\n")
        os.replace(path + ".part", path)
        got += 1
    return got, waiting


def covers(cache, out, get=http_bytes, budget=None, clock=time.monotonic):
    """Our copy of every sleeve Folkways' own site shows for a record of the kept catalog (see keep), one picture
    a number: <out>/<number>.jpg ("FW02426.jpg"), for the catalog page (Justin, #connectome, 30 Nov 2026: "let's
    just download them all and have them on our server"). A number the site has no picture for is marked
    <out>/<number>.none, so it isn't asked again. For `budget` seconds at most; trouble with one number leaves it
    for the next run. Returns (got, waiting)."""
    os.makedirs(out, exist_ok=True)
    codes = set()
    for name in FILES:
        path = os.path.join(cache, "folkways", name[:2] + ".jsonl")
        for line in open(path) if os.path.exists(path) else ():
            code = album(json.loads(line))
            if code:
                codes.add(code)
    start, got, waiting = clock(), 0, 0
    for code in sorted(codes):
        jpg, none = os.path.join(out, code + ".jpg"), os.path.join(out, code + ".none")
        if os.path.exists(jpg) or os.path.exists(none):
            continue
        if budget is not None and clock() - start >= budget:
            waiting += 1
            continue
        try:
            picture = get(COVERS + code + ".jpg")
        except HTTPError as e:
            if e.code == 404:
                open(none, "w").close()
            else:
                waiting += 1
            continue
        except OSError:
            waiting += 1
            continue
        if picture[:3] != b"\xff\xd8\xff":
            open(none, "w").close()
            continue
        with open(jpg + ".part", "wb") as f:
            f.write(picture)
        os.replace(jpg + ".part", jpg)
        got += 1
    return got, waiting


def catalog(cache):
    """Every record kept, as reading gives it."""
    for name in FILES:
        path = os.path.join(cache, "folkways", name[:2] + ".jsonl")
        for line in open(path) if os.path.exists(path) else ():
            r = reading(json.loads(line))
            if r:
                yield r


def naming(cache, name):
    """The records that name somebody, oldest first."""
    return sorted((r for r in catalog(cache) if any(p.casefold() == name.casefold() for p, _ in r["people"])),
                  key=lambda r: (r["date"] or "9999", r["title"], r["id"]))


def with_whom(r, name):
    """On one record: [(track, the others on it)] for the tracks that name them and somebody else, and the people
    the record names beside them on no track of theirs."""
    me = name.casefold()
    shared = [(f"{pos} {title}".strip(), [w for w in who if w.casefold() != me])
              for pos, title, who in r["tracks"] if len(who) > 1 and me in {w.casefold() for w in who}]
    near = {w for _, others in shared for w in others}
    return shared, [p for p, _ in r["people"] if p.casefold() != me and p not in near]


def main(argv):
    ap = argparse.ArgumentParser(description="Folkways: who the Smithsonian's Folklife catalog says played with whom.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    one = sub.add_parser("record", help="one record's credits, read straight from the Smithsonian's files")
    one.add_argument("id")
    cat = sub.add_parser("catalog", help="fetch the whole catalog into the cache, once")
    cat.add_argument("--budget", type=float, metavar="SECONDS")
    who = sub.add_parser("who", help="every record that names somebody, and who with")
    who.add_argument("name")
    two = sub.add_parser("between", help="the records that name two people, and the tracks that name both")
    two.add_argument("a")
    two.add_argument("b")
    src = sub.add_parser("sources", help="connectome_sources.txt lines: the records naming somebody and one more")
    src.add_argument("name", nargs="*")
    src.add_argument("--topic", help="or: the records the catalog files under a topic (\"Bluegrass music\")")
    cvr = sub.add_parser("covers", help="our copy of every sleeve Folkways' site shows, one picture a number")
    cvr.add_argument("--cache", required=True)
    cvr.add_argument("--out", required=True)
    cvr.add_argument("--budget", type=float, metavar="SECONDS")
    for p in (one, cat):
        p.add_argument("--dump", default=DUMP, help="where the dump is; a copy on disk is file:///a/directory/")
    for p in (cat, who, two, src):
        p.add_argument("--cache", required=True)
    args = ap.parse_args(argv[1:])
    if args.cmd == "record":
        for row in credits(fetch(args.id, dump=args.dump)):
            print(json.dumps(row, ensure_ascii=False, sort_keys=True))
    elif args.cmd == "catalog":
        got, waiting = keep(args.cache, dump=args.dump, budget=args.budget)
        all_ = list(catalog(args.cache))
        print(f"fetched {got} files" + (f"; {waiting} waiting for the next run" if waiting else "")
              + f". {len(all_)} records name somebody playing, {len({p for r in all_ for p, _ in r['people']})} people; "
              + f"{sum(1 for r in all_ if len(r['people']) > 1)} records name two or more, and "
              + f"{sum(1 for r in all_ for _, _, w in r['tracks'] if len(w) > 1)} tracks do.")
    elif args.cmd == "who":
        found = naming(args.cache, args.name)
        print(f"{args.name}: {len(found)} records in the Smithsonian's Folklife catalog")
        for r in found:
            shared, beside = with_whom(r, args.name)
            print(f"\n{r['date'] or '?':<6}{r['title']}" + (f" ({', '.join(r['groups'])})" if r["groups"] else ""))
            for track, others in shared:
                print(f"        {track}: with {', '.join(others)}")
            if beside:
                print(f"        on the same record: {', '.join(beside)}")
            print(f"        {r['page']}")
    elif args.cmd == "between":
        found = [r for r in naming(args.cache, args.a) if any(p.casefold() == args.b.casefold() for p, _ in r["people"])]
        on = [(r, [t for t, others in with_whom(r, args.a)[0] if args.b.casefold() in {o.casefold() for o in others}])
              for r in found]
        print(f"{args.a} and {args.b}: {len(found)} records name both, "
              f"{sum(len(t) for _, t in on)} tracks on {sum(1 for _, t in on if t)} of them")
        for r, both in on:
            print(f"\n{r['date'] or '?':<6}{r['title']}" + "".join(f"\n        {t}" for t in both) + f"\n        {r['page']}")
    elif args.cmd == "sources":
        want = {n.casefold() for n in args.name}
        for r in sorted(catalog(args.cache), key=lambda r: int(r["id"].rsplit("_", 1)[1])):
            if len(r["people"]) > 1 and (want & {p.casefold() for p, _ in r["people"]}
                                         or (args.topic and args.topic in r["topics"])):
                print(f"folkways {r['id']}")
    elif args.cmd == "covers":
        got, waiting = covers(args.cache, args.out, budget=args.budget)
        kept = sum(1 for f in os.listdir(args.out) if f.endswith(".jpg"))
        print(f"fetched {got} sleeves" + (f"; {waiting} waiting for the next run" if waiting else "")
              + f". {kept} kept under {args.out}.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
