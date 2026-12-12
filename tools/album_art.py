#!/usr/bin/env python3
"""Album art: a record's cover, gathered from a source that is known, wherever the record's page has none.

An Artificial Dumb. It reads; it decides nothing. Justin, by voice in #ramp, 12 Dec 2026, 02:12Z: "I do want it done
via Artificial Dumb. I do wanna gather album art whenever we need it. If it's Creative Commons, then I wanna gather a
high-resolution version that we can archive and help the artist to distribute to their fans wherever it's needed. If
the artist is asking us not to do that by taking an all rights reserved kind of approach, then I still want to get a
fair use size, a good enough size for our various uses, like on bacon graphs and such." And at 02:05Z, asked whether
his own record's cover might be brought in: "look at the totality of circumstances and see what you think you're
supposed to do automatically." So nobody is asked record by record.

Which records. Every page that carries {{Record}} with no art= in its box.

From where. Only a page somebody has already tied to the record:
  - the record's own page on Bandcamp, where its box says so (listen= with via=bandcamp), or
  - the Bandcamp page a line of connectome_sources.txt gives one of cryptograss's own records
    ("bandcamp <page> arthel:<name>"), where that name is the wiki page's, letter for letter.
No search and no guess: a record with neither is listed as having no known source, and waits.

How big, by the licence its page here states (the box's license=):
  Creative Commons or public domain   the file as the artist uploaded it, whole (Bandcamp's _0)
  anything else, or nothing stated     1024 on its long side (Bandcamp's _20)
Bandcamp serves a cover uncropped at 300, 1024 and 1200 and as uploaded; its 350, 380 and 700 come square whatever the cover's shape, and a
sleeve is never cropped (Justin, #connectome, 29 Nov 2026, of the Folkways sleeves). The Record box draws art 300
wide, so 300 is soft on a phone's screen; 1024 is the next one up. That size is blu's pick, for Justin to change.

What it makes. `plan` lists each record wanting art and what would be fetched. `fetch` puts each file in a folder
under the name it takes on the wiki, "<record> album art.<ext>", with a manifest beside them: the file page's text
({{Album art}}, saying the page it came from and what that page says of its rights) and the line the record's box
gains. Putting a file on the wiki takes an account that may upload; this does not log in.

    album_art.py plan  --sources connectome_sources.txt
    album_art.py fetch --sources connectome_sources.txt --out /moods/connectome/covers
"""
import argparse
import json
import os
import re
import sys
import urllib.parse
import urllib.request

import bandcamp_harvest
import recording_credits as sideman

WIKI = "https://pickipedia.xyz"
RECORD_BOX = re.compile(r"\{\{\s*Record\s*((?:\|[^{}]*)*)\}\}", re.I)
BANDCAMP_PAGE = re.compile(r"^https://[a-z0-9-]+\.bandcamp\.com/(?:album|track)/[A-Za-z0-9_-]+$")
BANDCAMP_PICTURE = re.compile(r"^(https://f4\.bcbits\.com/img/a\d+)_\d+\.(jpg|png)$")
OURS = re.compile(r"^bandcamp (\S+) arthel:(.+)$")
WHOLE, FAIR = "0", "20"                 # Bandcamp's own names for a cover's sizes: as uploaded; 1024 on its long side
FREE = re.compile(r"^\s*(cc\b|cc0|creative commons|public domain)", re.I)


def record_box(text):
    """A page's {{Record}} box as {parameter: value}, keys in lower case; None for a page with no box."""
    m = RECORD_BOX.search(text or "")
    if not m:
        return None
    box = {}
    for part in m.group(1).split("|"):
        k, eq, v = part.partition("=")
        if eq:
            box[k.strip().lower()] = v.strip()
    return box


def our_pages(lines):
    """The Bandcamp page connectome_sources.txt gives each of cryptograss's own records, by the letters of its name."""
    out = {}
    for line in lines:
        m = OURS.match(line.strip())
        if m and BANDCAMP_PAGE.match(m.group(1)):
            out.setdefault(bandcamp_harvest.letters(m.group(2)), m.group(1))
    return out


def source_for(title, box, ours):
    """The page a record's cover is read from: (address, how it is known), or ('', '') where none is known."""
    listen = (box.get("listen") or "").strip()
    if (box.get("via") or "").strip().lower() == "bandcamp" and BANDCAMP_PAGE.match(listen):
        return listen, "the record's box"
    mine = ours.get(bandcamp_harvest.letters(shown(title)))
    return (mine, "connectome_sources.txt") if mine else ("", "")


def shown(title):
    """A record page's name without the parenthetical that tells it from another page: as Template:Record shows it."""
    return re.sub(r"\s*\([^()]*\)\s*$", "", title).strip()


def free(box):
    """Whether the licence a record's page states lets anyone copy it: Creative Commons, or the public domain."""
    return bool(FREE.match(box.get("license") or ""))


def sized(picture, whole):
    """A Bandcamp cover's address at the size wanted: as uploaded, or 1024 on its long side. '' for an address that is
    not one of Bandcamp's covers."""
    m = BANDCAMP_PICTURE.match(picture or "")
    return f"{m.group(1)}_{WHOLE if whole else FAIR}.{m.group(2)}" if m else ""


def file_title(title, ext):
    return f"{shown(title)} album art.{ext}"


def file_text(title, page, rights, whole):
    """The file page's text: {{Album art}}, with the page the cover came from and what that page says of its rights."""
    says = f", which says of the record: {rights}" if rights else ""
    size = "the file as uploaded there" if whole else "a copy 1024 on its long side"
    return f"{{{{Album art|record={title}|source=[{page} the record's own Bandcamp page]{says}; {size}}}}}"


def plan(pages, ours, get=None):
    """What each record page without art would get. pages: {title: wikitext}. One entry a record wanting art, by
    title: {record, page, known, picture, whole, file_text} where a source is known and its page shows a cover, else
    {record, why}."""
    get = get or bandcamp_harvest._get               # a page every 1.5 seconds, under Sideman's name
    out = []
    for title in sorted(pages):
        box = record_box(pages[title])
        if box is None or (box.get("art") or "").strip():
            continue
        page, known = source_for(title, box, ours)
        if not page:
            out.append({"record": title, "why": "no known source"})
            continue
        try:
            facts = bandcamp_harvest.page_facts(get(page), page)
        except Exception as e:                      # the page is down, or is no record's: said, and tried next time
            out.append({"record": title, "page": page, "why": f"not read: {e}"})
            continue
        whole = free(box)
        picture = sized(facts.get("picture"), whole)
        if not picture:
            out.append({"record": title, "page": page, "why": "its page shows no cover"})
            continue
        rights = facts.get("licence") or facts.get("rights") or ""
        out.append({"record": title, "page": page, "known": known, "picture": picture, "whole": whole,
                    "licence": (box.get("license") or "").strip(),
                    "file_text": file_text(title, page, rights, whole)})
    return out


def wiki_records(wiki=WIKI, get=None):
    """Every page that carries {{Record}}, with its wikitext."""
    get = get or (lambda q: json.load(urllib.request.urlopen(urllib.request.Request(
        wiki.rstrip("/") + "/api.php?" + urllib.parse.urlencode(dict(q, format="json", formatversion=2)),
        headers={"User-Agent": "pickipedia-connectome/1.0"}), timeout=30)))
    titles, cont = [], {}
    while True:
        r = get(dict({"action": "query", "list": "embeddedin", "eititle": "Template:Record", "eilimit": 500,
                      "einamespace": 0, "eifilterredir": "nonredirects"}, **cont))
        titles += [p["title"] for p in r["query"]["embeddedin"]]
        if "continue" not in r:
            break
        cont = r["continue"]
    pages = {}
    for i in range(0, len(titles), 50):
        r = get({"action": "query", "titles": "|".join(titles[i:i + 50]), "prop": "revisions", "rvprop": "content",
                 "rvslots": "main"})
        for p in r["query"]["pages"]:
            if p.get("revisions"):
                pages[p["title"]] = p["revisions"][0]["slots"]["main"]["content"]
    return pages


EXT = {b"\x89PNG": "png", b"\xff\xd8\xff": "jpg", b"GIF8": "gif"}


def fetch(entry, folder, get=None):
    """One planned cover into folder, under the name it takes on the wiki; returns the entry with `file` and `art`.
    The name's ending is what the file is, read from its first bytes, whatever its address ends in."""
    get = get or (lambda url: urllib.request.urlopen(urllib.request.Request(
        url, headers={"User-Agent": sideman.BANDCAMP_UA}), timeout=60).read())
    body = get(entry["picture"])
    ext = next((e for magic, e in EXT.items() if body.startswith(magic)), None)
    if not ext:
        return dict(entry, why="what came back is no picture")
    name = file_title(entry["record"], ext)
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, name), "wb") as f:
        f.write(body)
    return dict(entry, file=name, bytes=len(body), art=f"|art={name}")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("do", choices=("plan", "fetch"))
    ap.add_argument("--sources", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "connectome_sources.txt"))
    ap.add_argument("--wiki", default=WIKI)
    ap.add_argument("--out", help="fetch: the folder the files and their manifest go in")
    args = ap.parse_args(argv)
    if args.do == "fetch" and not args.out:
        ap.error("fetch needs --out")
    with open(args.sources) as f:
        ours = our_pages(f)
    entries = plan(wiki_records(args.wiki), ours)
    if args.do == "fetch":
        entries = [fetch(e, args.out) if e.get("picture") else e for e in entries]
        with open(os.path.join(args.out, "album-art.json"), "w") as f:
            json.dump(entries, f, indent=1, ensure_ascii=False)
    for e in entries:
        if e.get("why"):
            print(f"{e['record']}: {e['why']}")
        else:
            print(f"{e['record']}: {'as uploaded' if e['whole'] else '1024 on its long side'}, from {e['page']} ({e['known']})"
                  + (f" -> {e['file']}, {e['bytes']:,} bytes" if e.get("file") else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
