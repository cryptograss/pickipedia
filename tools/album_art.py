#!/usr/bin/env python3
"""Album art: a record's cover, gathered from a source that is known, wherever the record's page has none.

An Artificial Dumb. It reads; it decides nothing; and it puts what it read on the wiki itself. Justin, by voice in
#ramp, 12 Dec 2026, 02:30Z, on hearing it had stopped at the upload: "Isn't the whole point that we want an Artificial
Dumb to do that? We don't want emergents to be going, finding cover art and uploading it ... it's gonna just download
it and plop it." Justin, by voice in #ramp, 12 Dec 2026, 02:12Z: "I do want it done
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
gains.

`gather` is the whole of it, and what the build runs: each record wanting art, from its known page, onto the wiki.
The file is uploaded under that name with that text, and the record's box gains its |art= line, so nobody uploads a
cover by hand and nobody is asked record by record. It needs a bot password that may upload, in the environment
(CONNECTOME_WALK_BOT_USER, CONNECTOME_WALK_BOT_PASSWORD: the walk's own login, ConnectomeWalk-bot's; never printed),
with the grant "Upload new files" beside the ones that edit. The walk's login, not one of its own: the build already
has it, so the grant is the one thing to add (Justin, #connectome, 16 Dec 2026, 01:43Z, rather than a Harvest-bot
made and vaulted for it).
Without a login it lists what wants art and fetches nothing.
  - It never replaces a file: a name the wiki already has is used as it is when the picture is the same, byte for
    byte, and left alone, with a word said, when it is another.
  - The box's line is the one line it writes on a record's page, saved against the revision it read, at least two
    seconds old (connectome_walk's reason). The wiki's gate passes a bot's new line unmarked only where the line
    begins with a pipe (PickiPediaVerification, cannotCarryMarker), so a box written a part a line gains its line,
    and a box written all on one line does not: that page is named at every run, nothing is fetched for it, and
    once a person breaks the box into lines the next run does the rest.
  - Before it fetches anything, it asks the wiki whether the login may upload; where it may not, every record is
    listed with that reason and nothing is fetched, so a grant given is used at the next build.
  - A record it could not finish is tried again a day later, not at every build; --cache keeps when (album_art.json).
    A record with no known source costs no request, and is listed at every run.

    album_art.py plan   --sources connectome_sources.txt
    album_art.py fetch  --sources connectome_sources.txt --out /moods/connectome/covers
    album_art.py gather --sources connectome_sources.txt --cache "${CACHE}" --budget 20
"""
import argparse
import hashlib
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import uuid

import bandcamp_harvest
import connectome_walk as walk
import recording_credits as sideman

WIKI = "https://pickipedia.xyz"
RECORD_BOX = re.compile(r"\{\{\s*Record\s*((?:\|[^{}]*)*)\}\}", re.I)
BANDCAMP_PAGE = re.compile(r"^https://[a-z0-9-]+\.bandcamp\.com/(?:album|track)/[A-Za-z0-9_-]+$")
BANDCAMP_PICTURE = re.compile(r"^(https://f4\.bcbits\.com/img/a\d+)_\d+\.(jpg|png)$")
OURS = re.compile(r"^bandcamp (\S+) arthel:(.+)$")
WHOLE, FAIR = "0", "20"                 # Bandcamp's own names for a cover's sizes: as uploaded; 1024 on its long side
FREE = re.compile(r"^\s*(cc\b|cc0|creative commons|public domain)", re.I)
BOT_USER, BOT_PASSWORD = walk.BOT_USER, walk.BOT_PASSWORD   # ConnectomeWalk-bot's: the walk's login, with Upload new files
RETRY = 86400                           # seconds before a record that could not be finished is tried again
NO_UPLOAD = "the login may not upload: its bot password wants the grant Upload new files"
SUMMARY = "Album art (Artificial Dumb)"
NOT_IN_A_FILE_NAME = re.compile(r"[:/\\#<>\[\]|{}]")    # what the wiki will not have in a file's name
EMPTY_ART = re.compile(r"^(\|[ \t]*art[ \t]*=)[ \t]*$", re.M)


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
    return f"{NOT_IN_A_FILE_NAME.sub('-', shown(title))} album art.{ext}"


CC_NAME = re.compile(r"^\s*CC[ -](BY(?:-(?:SA|NC|ND))*)[ -](\d\.\d)\s*$", re.I)


def licence_said(text):
    """A licence as the record's box names it, for {{Album art|licence=}}: linked to its deed where the name is one of
    Creative Commons' own (CC BY-SA 4.0, CC0), the name alone otherwise. The link is made from the name, so it can say
    nothing the box doesn't."""
    text = (text or "").strip()
    m = CC_NAME.match(text)
    if m:
        return f"[https://creativecommons.org/licenses/{m.group(1).lower()}/{m.group(2)}/ {text}]"
    if re.match(r"^\s*CC0\b", text, re.I):
        return f"[https://creativecommons.org/publicdomain/zero/1.0/ {text}]"
    return text


def file_text(title, page, rights, whole, box=None):
    """The file page's text: {{Album art}}, with the page the cover came from and what that page says of its rights.
    A cover kept whole also says whose it is (by=) and under which licence (licence=), in the words of the record's
    own box: that is what lets it be kept whole, and what anyone passing it on has to say. Without licence= the
    template calls the file a fair-use copy, as a cover cut to 1024 is."""
    says = f", which says of the record: {rights}" if rights else ""
    size = "the file as uploaded there" if whole else "a copy 1024 on its long side"
    box = box or {}
    artist, licence = (box.get("artist") or "").strip(), licence_said(box.get("license"))
    whose = (f"|by=[[{artist}]]" if whole and artist else "") + (f"|licence={licence}" if whole and licence else "")
    return f"{{{{Album art|record={title}{whose}|source=[{page} the record's own Bandcamp page]{says}; {size}}}}}"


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
                    "file_text": file_text(title, page, rights, whole, box)})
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


def read(entry, get=None):
    """One planned cover, read: (the entry with `file`, `bytes` and `art`, the picture). The name's ending is what
    the file is, read from its first bytes, whatever its address ends in. (The entry with `why`, None) where what
    came back is no picture."""
    get = get or (lambda url: urllib.request.urlopen(urllib.request.Request(
        url, headers={"User-Agent": sideman.BANDCAMP_UA}), timeout=60).read())
    body = get(entry["picture"])
    ext = next((e for magic, e in EXT.items() if body.startswith(magic)), None)
    if not ext:
        return dict(entry, why="what came back is no picture"), None
    name = file_title(entry["record"], ext)
    return dict(entry, file=name, bytes=len(body), art=f"|art={name}"), body


def fetch(entry, folder, get=None):
    """One planned cover into folder, under the name it takes on the wiki; returns the entry with `file` and `art`."""
    entry, body = read(entry, get)
    if body is not None:
        os.makedirs(folder, exist_ok=True)
        with open(os.path.join(folder, entry["file"]), "wb") as f:
            f.write(body)
    return entry


def with_art(text, name):
    """A record page's text with its box naming the cover: (text, ''), or (None, why) where it can't be done by a
    bot. One line is added, or the box's empty art= line filled, and that line begins with a pipe: the only kind
    of new line the wiki's gate lets a bot save unmarked. Every other line stays byte for byte."""
    m = RECORD_BOX.search(text or "")
    if not m:
        return None, "the page has no Record box"
    if (record_box(text).get("art") or "").strip():
        return None, "its box names a cover already"
    box = m.group(0)
    empty = EMPTY_ART.search(box)
    if empty:
        new = box[:empty.start()] + empty.group(1) + name + box[empty.end():]
    elif box.endswith("\n}}"):
        new = box[:-2] + f"|art={name}\n" + "}}"
    else:
        return None, "its box is not written a part a line, so the art line waits for a person"
    out = text[:m.start()] + new + text[m.end():]
    old = {line.strip() for line in text.split("\n")}
    added = [line.strip() for line in out.split("\n") if line.strip() and line.strip() not in old]
    if len(added) != 1 or not added[0].startswith("|"):
        return None, "the art line would not pass the wiki's gate, so it waits for a person"
    return out, ""


def multipart(fields, name, body):
    """A form with one file in it, as the wiki's upload wants it: (the bytes to send, their Content-Type)."""
    edge = uuid.uuid4().hex
    parts = [f'--{edge}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in fields.items()]
    parts.append(f'--{edge}\r\nContent-Disposition: form-data; name="file"; filename="{name.replace(chr(34), "%22")}"\r\n'
                 f'Content-Type: application/octet-stream\r\n\r\n'.encode() + body + f"\r\n--{edge}--\r\n".encode())
    return b"".join(parts), f"multipart/form-data; boundary={edge}"


def put(editor, entry, body, sleep=time.sleep):
    """One read cover onto the wiki, as the login `editor` holds (connectome_walk.wiki_editor): the file under its
    name with its page's text, then the art line into the record's box. Returns the entry with `uploaded` (True,
    or 'the wiki had it' for the same picture already there) and `art_rev`, the revision that put the line in; or
    with `why`, the wiki's own word where it has one. Never replaces a file, and never prints the password."""
    name, call = entry["file"], editor.call
    editor.login()
    page = (call({"action": "query", "titles": "File:" + name, "prop": "imageinfo", "iiprop": "sha1"})["query"]["pages"] or [{}])[0]
    have = ((page.get("imageinfo") or [{}])[0]).get("sha1")
    if have and have != hashlib.sha1(body).hexdigest():
        return dict(entry, why="the wiki has another picture under that name")
    uploaded = "the wiki had it"
    if not have:
        token = call({"action": "query", "meta": "tokens", "type": "csrf"})["query"]["tokens"]["csrftoken"]
        data, kind = multipart({"action": "upload", "format": "json", "formatversion": "2", "filename": name,
                                "text": entry["file_text"], "comment": f"{SUMMARY}: the cover of {entry['record']}, from {entry['page']}",
                                "assert": "user", "token": token}, name, body)
        with editor.opener.open(urllib.request.Request(editor.api, data=data, headers={
                "Content-Type": kind, "User-Agent": walk.USER_AGENT}), timeout=120) as r:
            said = json.load(r)
        if "error" in said:
            return dict(entry, why="the wiki said " + str(said["error"].get("code", "error")))
        up = said.get("upload", {})
        if up.get("result") != "Success":
            return dict(entry, why="the wiki would not take the file (" + (", ".join(sorted(up.get("warnings") or {})) or str(up.get("result") or "no result")) + ")")
        uploaded = True
    for again in (True, False):                     # a revision at least SETTLED seconds old: connectome_walk's reason
        data = call({"action": "query", "titles": entry["record"], "prop": "revisions", "rvprop": "content|ids|timestamp",
                     "rvslots": "main", "curtimestamp": "1"})
        rev = (((data.get("query", {}).get("pages") or [{}])[0]).get("revisions") or [None])[0]
        if not rev:
            return dict(entry, uploaded=uploaded, why="the wiki has no such record page")
        age = walk.since(rev["timestamp"], data["curtimestamp"])
        if age >= walk.SETTLED:
            break
        if not again:
            return dict(entry, uploaded=uploaded, why="the page was edited a moment ago, and again; the art line waits")
        sleep(walk.SETTLED - age + 0.5)
    text, why = with_art(rev["slots"]["main"]["content"], name)
    if text is None:
        return dict(entry, uploaded=uploaded, why=why)
    token = call({"action": "query", "meta": "tokens", "type": "csrf"})["query"]["tokens"]["csrftoken"]
    done = call({"action": "edit", "title": entry["record"], "text": text, "summary": f"{SUMMARY}: its cover, File:{name}",
                 "nocreate": "1", "bot": "1", "assert": "user", "baserevid": rev["revid"], "basetimestamp": rev["timestamp"],
                 "starttimestamp": data["curtimestamp"], "token": token}, post=True).get("edit", {})
    if done.get("result") != "Success":
        return dict(entry, uploaded=uploaded, why="the wiki did not save the art line (" + str(done.get("result") or done.get("code") or "no result") + ")")
    return dict(entry, uploaded=uploaded, art_rev=done.get("newrevid", rev["revid"]))


def may_upload(editor, said):
    """Whether the login may upload a file, by the wiki's own word on its rights (a bot password's grants
    included); asked once, and kept in said."""
    if "upload" not in said:
        editor.login()
        rights = editor.call({"action": "query", "meta": "userinfo", "uiprop": "rights"})["query"]["userinfo"].get("rights") or []
        said["upload"] = "upload" in rights
    return said["upload"]


def gather(pages, ours, cache, editor, budget=20, get_page=None, get_picture=None, clock=time.time, tick=time.monotonic):
    """One run of the whole: each record page without art, from its known page, onto the wiki. pages: {title:
    wikitext}. cache: {title: {at, why}}, what an earlier run could not finish and when, changed in place; a record
    in it is left alone for a day, and one that has its cover now is dropped. editor: the login, or None,
    and then nothing is fetched. One entry a record wanting art, by title, as plan gives them, with what put added."""
    wanting = {}
    for title, text in pages.items():
        box = record_box(text)
        if box is not None and not (box.get("art") or "").strip():
            wanting[title] = box
    for title in [t for t in cache if t not in wanting]:
        del cache[title]
    out, began, said = [], tick(), {}
    for title in sorted(wanting):
        page, _ = source_for(title, wanting[title], ours)
        if not page:
            out.append({"record": title, "why": "no known source"})
        elif with_art(pages[title], "a.png")[0] is None:      # said before anything is fetched: a person's line to break
            out.append({"record": title, "page": page, "why": with_art(pages[title], "a.png")[1]})
        elif editor is None:
            out.append({"record": title, "page": page, "why": "no login, so nothing fetched"})
        elif title in cache and clock() - cache[title].get("at", 0) < RETRY:
            out.append({"record": title, "page": page, "why": "tried within the day: " + (cache[title].get("why") or "not finished")})
        elif not may_upload(editor, said):              # asked once a run, before anything is fetched
            out.append({"record": title, "page": page, "why": NO_UPLOAD})
        elif tick() - began > budget:
            out.append({"record": title, "page": page, "why": "waits for the next run"})
        else:
            entry = plan({title: pages[title]}, ours, get_page)[0]
            try:
                if entry.get("picture"):
                    entry, body = read(entry, get_picture)
                    if body is not None:
                        entry = put(editor, entry, body)
            except Exception as e:                  # the wiki's own word, or the network's; never the password
                entry = dict(entry, why=str(e) if isinstance(e, RuntimeError) else f"not finished: {type(e).__name__}")
            if entry.get("why"):
                cache[title] = {"at": clock(), "why": entry["why"]}
            out.append(entry)
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("do", choices=("plan", "fetch", "gather"))
    ap.add_argument("--sources", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "connectome_sources.txt"))
    ap.add_argument("--wiki", default=WIKI)
    ap.add_argument("--out", help="fetch: the folder the files and their manifest go in")
    ap.add_argument("--cache", help="gather: the folder that keeps what could not be finished, and when (album_art.json)")
    ap.add_argument("--budget", type=float, default=20, help="gather: seconds after which no further record is begun")
    args = ap.parse_args(argv)
    if args.do == "fetch" and not args.out:
        ap.error("fetch needs --out")
    if args.do == "gather" and not args.cache:
        ap.error("gather needs --cache")
    with open(args.sources) as f:
        ours = our_pages(f)
    if args.do == "gather":
        os.makedirs(args.cache, exist_ok=True)
        kept = os.path.join(args.cache, "album_art.json")
        try:
            with open(kept) as f:
                cache = json.load(f)
        except (OSError, ValueError):
            cache = {}
        user, password = os.environ.get(BOT_USER), os.environ.get(BOT_PASSWORD)
        editor = walk.wiki_editor(args.wiki, user, password) if user and password else None
        entries = gather(wiki_records(args.wiki), ours, cache, editor, args.budget)
        with open(kept + ".part", "w") as f:
            json.dump(cache, f, indent=1, ensure_ascii=False)
        os.replace(kept + ".part", kept)
    else:
        entries = plan(wiki_records(args.wiki), ours)
    if args.do == "fetch":
        entries = [fetch(e, args.out) if e.get("picture") else e for e in entries]
        with open(os.path.join(args.out, "album-art.json"), "w") as f:
            json.dump(entries, f, indent=1, ensure_ascii=False)
    for e in entries:
        if e.get("art_rev"):
            print(f"Album art: {e['record']}: File:{e['file']} ({e['bytes']:,} bytes, {'as uploaded' if e['whole'] else '1024 on its long side'}), from {e['page']}")
        elif e.get("why"):
            print(f"{'Album art: ' if args.do == 'gather' else ''}{e['record']}: {e['why']}")
        else:
            print(f"{e['record']}: {'as uploaded' if e['whole'] else '1024 on its long side'}, from {e['page']} ({e['known']})"
                  + (f" -> {e['file']}, {e['bytes']:,} bytes" if e.get("file") else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
