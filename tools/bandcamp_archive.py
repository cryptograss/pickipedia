#!/usr/bin/env python3
"""
The archiver: a record a page asks to have kept on delivery-kid, harvested and delivered there (Artificial Dumb).

    python3 tools/bandcamp_archive.py --cache DIR [--arthel SONGS_DIR] [--wiki https://pickipedia.xyz/] [--budget SECONDS]
    python3 tools/bandcamp_archive.py --cache DIR --only "Vowel Sounds"     (one page, in the category or not)
    python3 tools/bandcamp_archive.py --cache DIR --look                    (say what each request needs; fetch and write nothing)

Justin, #connectome, 4 Dec 2026, 07:48Z: "the bandcamp url ... gets put on a page (the record page?) on the wiki, and it
gets put in a category, 'archival on delivery-kid requested' ... Then, another artificial dumb does the archival, logs
it on the talk page, and moves it to a category archived by request." This is that second dumb. And 18 Dec 2026,
22:44Z: "can we expect Creative Commons albums from bandcamp to be walked? Is Vowel Sounds all up and good?" It was
not: its ten FLACs had sat harvested for a fortnight with nothing to deliver them.

  who        the pages in Category:Archival on delivery-kid requested whose {{Record}} box has listen= a record's own
             page on Bandcamp. The page is the request and says where; what the record is, and under what licence, is
             read from Bandcamp's page, never from the wiki's box.
  which      only a record its own page gives away (least price nothing, no email asked) and licenses whole under a
             Creative Commons licence (Justin, 4 Dec 2026, 08:09Z, and of the non-commercial ones 11 Dec, 21:53Z).
             Anything else is said on the talk page and left where it is: a person can deliver it by hand.
  how        as a person does at Special:DeliverRecord, step for step, with the same login the walk has
             (ConnectomeWalk-bot: Justin, 17 Dec 2026, 07:21Z), which must be in the release group and carry the bot
             password grant "Deliver to delivery-kid":
               1 harvest    bandcamp_harvest reads the page and fetches the FLACs Bandcamp gives
               2 upload     the wiki hands out delivery-kid's tokens (action=deliverykidtokens); every track goes up
                            in one post to /draft-album
               3 draft      ReleaseDraft:<id> is written as Special:DeliverRecord writes it, the record's name, its
                            artist and its tracks' titles filled in from Bandcamp's page
               4 finalize   /draft-album/<id>/finalize pins the record; the draft page is marked finalized, with the
                            words the import job looks for ("Finalized: pinned to IPFS as <cid>")
               5 tracks     delivery-kid says each track's own cid (/album-tracks/<cid>)
               6 cuts       each track's Song page already carries the record's {{Studio cut}}, from its session:
                            the cut gets number= and cid=, and so the song plays (magent, 18 Dec 2026, 22:57Z: "It
                            goes on the cut itself ... Nothing will take it off again"). A cut that has a cid already
                            is left as it is; a track with no Song page of that record is said in the log
               7 licence    the record's own Release page, once the import job has made it (the sole maker of Release
                            pages: blue-railroad-import), gets license and license_source, which its tracks inherit
               8 log        what was done, on the page's talk page; and the page moves to Archived by request
               9 ensembles  each track's Release:<cid>/Metadata page, which the import job makes with `ensemble: {}`,
                            gets the ensemble arthel gives that song on this record, where the page has none of its
                            own (tools/arthel_ensemble.py; Justin, #rabbithole, 18 Dec 2026, 23:03Z: ensembles may be
                            copied from arthel by a dumb tool, nothing else on a track). Asked for on 19 Dec 2026
                            (#connectome, 02:57Z: "why is there no ensemble data for the Vowel Sounds tracks?!"); a
                            record archived before then gets it at the next run, as one archived since
  when       each run takes every request as far as it can and keeps where it stands in the cache (archive.json), so
             a run that is stopped, or a step the wiki or delivery-kid refuses, is taken up again by the next. A
             record is uploaded once: a draft that has gone from delivery-kid is uploaded afresh.

It writes nobody onto a record but whom arthel names: who played is the Song pages', from arthel, as before, and
each track's ensemble is arthel's, copied. Standard library only, but for arthel's YAML (step 9), which waits
without it.
"""
import argparse
import datetime
import http.client
import json
import os
import re
import sys
import time
import uuid
import zipfile
from urllib.parse import quote, urlsplit
from urllib.request import Request, urlopen

import bandcamp_harvest as harvest
import connectome_walk as walk

CATEGORY = "Category:Archival_on_delivery-kid_requested"
ARCHIVED = "Category:Archived_by_request"
USER_AGENT = "pickipedia-archiver/0.1 (https://pickipedia.xyz; Artificial Dumb)"
SONG_NS = "3008"
AUDIO = (".flac", ".wav")
MAY_NOT = ("permissiondenied", "notloggedin", "badaccess-groups", "assertuserfailed")
NEEDS = "its login may not deliver yet: it needs the release group, and the grant Deliver to delivery-kid on its bot password"
_CAT = r"\[\[\s*Category\s*:\s*{}\s*(\|[^\]\n]*)?\]\][ \t]*"
ASKED_LINK = re.compile(_CAT.format(r"Archival[ _]+on[ _]+delivery-kid[ _]+requested"), re.I)
ARCHIVED_LINK = re.compile(_CAT.format(r"Archived[ _]+by[ _]+request"), re.I)
BANDCAMP = re.compile(r"https?://[\w.-]+\.bandcamp\.com/(?:album|track)/[\w-]+", re.I)
STEPS = ("asked", "harvested", "uploaded", "drafted", "finalized", "marked", "tracks", "cut", "licensed", "done")


def now_iso():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class Waits(Exception):
    """A step that can't be taken now and may be later: said in the report, kept in the state, tried by the next run."""


# ---------------------------------------------------------------------------
# What is asked, and whether it may be taken
# ---------------------------------------------------------------------------

def requests(wiki_get):
    """[(page, when it was put in the category)], records' pages only (the main namespace)."""
    out, cont = [], {}
    while True:
        data = wiki_get(dict({"action": "query", "list": "categorymembers", "cmtitle": CATEGORY, "cmprop": "title|timestamp",
                              "cmnamespace": "0", "cmlimit": "500"}, **cont))
        out += [(m["title"], m["timestamp"]) for m in data.get("query", {}).get("categorymembers", [])]
        if "continue" not in data:
            return out
        cont = data["continue"]


def box(text, name):
    """Each call of a template in a page's wikitext, braces matched: [(where it starts, where it ends, its text)]."""
    out, at = [], 0
    start = re.compile(r"\{\{\s*" + re.escape(name).replace(r"\ ", "[ _]") + r"\s*[|}\n]", re.I)
    while True:
        m = start.search(text, at)
        if not m:
            return out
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
        out.append((m.start(), i, text[m.start():i]))
        at = i


def said(call, key):
    """What a template call gives for a named parameter, or ''."""
    m = re.search(r"\|\s*" + re.escape(key) + r"\s*=[ \t]*([^\n|}]*)", call)
    return m.group(1).strip() if m else ""


def asked_of(text):
    """The record's own page on Bandcamp, as the page's {{Record}} box gives it in listen=; None where it gives none."""
    for _, _, call in box(walk.NOT_WIKITEXT.sub("", text), "Record"):
        m = BANDCAMP.search(said(call, "listen"))
        if m:
            return m.group(0)
    return None


def may_take(manifest):
    """Whether a harvested record is one the archiver takes, and why not where it isn't."""
    tracks = manifest.get("tracks") or []
    if not tracks:
        return False, "its page lists no tracks"
    closed = [t["title"] for t in tracks if not t.get("cc")]
    if closed:
        return False, f"{len(closed)} of its {len(tracks)} tracks state no Creative Commons licence ({closed[0]})"
    if not manifest.get("given_away"):
        return False, f"its page does not give it away (least price {manifest.get('least_price')}, or an email asked)"
    return True, ""


def audio_of(folder, manifest):
    """The audio files in a folder, one a track, in the record's order: by the number each file's name carries
    ("Artist - Record - 07 Title.flac", as Bandcamp names them), else in name order. None unless there is exactly
    one for each track."""
    names = sorted(n for n in os.listdir(folder) if n.lower().endswith(AUDIO))
    tracks = manifest.get("tracks") or []
    if len(names) != len(tracks):
        return None
    numbered = {}
    for n in names:
        m = re.findall(r"(?:^| - |_)(\d{1,3})[ ._-]", n)
        if m:
            numbered.setdefault(int(m[-1]), n)
    want = [t.get("number") or i + 1 for i, t in enumerate(tracks)]
    if len(numbered) == len(names) and all(w in numbered for w in want):
        names = [numbered[w] for w in want]
    return [os.path.join(folder, n) for n in names]


def fetch_files(manifest, folder, get=None, fetch=None):
    """Bandcamp's FLACs for a record it gives away, into folder; the zip is taken apart and thrown away. Returns the
    audio files in the record's order. Raises Waits where Bandcamp gives no file now."""
    os.makedirs(folder, exist_ok=True)
    have = audio_of(folder, manifest)
    if have:
        return have
    get, fetch = get or harvest._get, fetch or harvest.fetch_file
    where = harvest.formats(get(manifest["download_page"])).get("flac")
    at = harvest.ready(where, get) if where else None
    if not at:
        raise Waits("Bandcamp gave no FLAC download this time")
    path, size, sha = fetch(at, folder)
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            for info in z.infolist():
                name = os.path.basename(info.filename)
                if name and name.lower().endswith(AUDIO) and not info.is_dir():
                    with z.open(info) as src, open(os.path.join(folder, name), "wb") as out:
                        while True:
                            block = src.read(1 << 20)
                            if not block:
                                break
                            out.write(block)
        os.remove(path)
    have = audio_of(folder, manifest)
    if not have:
        raise Waits(f"what Bandcamp gave ({os.path.basename(path)}, {size} bytes) is not one audio file a track")
    return have


# ---------------------------------------------------------------------------
# delivery-kid, as Special:DeliverRecord's page speaks to it
# ---------------------------------------------------------------------------

def tokens(call):
    """delivery-kid's address and the wiki's tokens for it, for the login that asks: {url, user, timestamp, upload,
    finalize}. Raises Waits where the login may not deliver. Never printed: a token is as good as the login for the
    quarter of an hour it lasts."""
    try:
        got = call({"action": "deliverykidtokens", "assert": "user"}, post=True).get("deliverykidtokens") or {}
    except RuntimeError as e:
        if any(code in str(e) for code in MAY_NOT):
            raise Waits(NEEDS)
        raise
    if not got.get("url") or not got.get("upload") or not got.get("finalize"):
        raise Waits(NEEDS)
    return got


def auth(given, which="upload"):
    return {"X-Upload-Token": given[which], "X-Upload-User": given["user"], "X-Upload-Timestamp": str(given["timestamp"])}


def multipart(paths, field="files"):
    """A multipart/form-data body of files, never held in memory: (content type, its length, its blocks)."""
    boundary = "----pickipedia-archiver-" + uuid.uuid4().hex
    heads = []
    for p in paths:
        name = os.path.basename(p).replace("\\", "_").replace('"', "%22").replace("\r", "").replace("\n", "")
        heads.append((f'--{boundary}\r\nContent-Disposition: form-data; name="{field}"; filename="{name}"\r\n'
                      f"Content-Type: application/octet-stream\r\n\r\n").encode("utf-8"))
    tail = f"--{boundary}--\r\n".encode()
    length = sum(len(h) + os.path.getsize(p) + 2 for h, p in zip(heads, paths)) + len(tail)

    def blocks():
        for h, p in zip(heads, paths):
            yield h
            with open(p, "rb") as f:
                while True:
                    block = f.read(1 << 20)
                    if not block:
                        break
                    yield block
            yield b"\r\n"
        yield tail
    return f"multipart/form-data; boundary={boundary}", length, blocks()


def _connect(url, timeout):
    u = urlsplit(url)
    conn = (http.client.HTTPSConnection if u.scheme == "https" else http.client.HTTPConnection)(u.netloc, timeout=timeout)
    return conn, (u.path.rstrip("/") or "")


def _refused(what, status, body):
    try:
        detail = json.loads(body).get("detail")
        detail = detail.get("error") if isinstance(detail, dict) else detail
    except (ValueError, AttributeError):
        detail = body[:200].decode("utf-8", "replace") if isinstance(body, bytes) else str(body)[:200]
    return RuntimeError(f"delivery-kid refused the {what} ({status}): {detail}")


def upload(url, headers, paths, timeout=3600):
    """Every file in one post to /draft-album (a second post to a draft wipes the first): {draft_id, files, commit}."""
    kind, length, blocks = multipart(paths)
    conn, base = _connect(url, timeout)
    try:
        conn.putrequest("POST", base + "/draft-album")
        for k, v in dict(headers, **{"Content-Type": kind, "Content-Length": str(length), "User-Agent": USER_AGENT}).items():
            conn.putheader(k, v)
        conn.endheaders()
        try:
            for block in blocks:
                conn.send(block)
        except (BrokenPipeError, ConnectionResetError):
            pass                                            # turned away before the end: its answer says why
        r = conn.getresponse()
        body = r.read()
        if r.status != 200:
            raise _refused("upload", r.status, body)
        return json.loads(body)
    finally:
        conn.close()


def events(lines):
    """Server-sent events out of a response's lines: (event, data as it was sent)."""
    event, data = "message", []
    for raw in lines:
        line = raw.decode("utf-8", "replace").rstrip("\r\n") if isinstance(raw, bytes) else raw.rstrip("\r\n")
        if not line:
            if data:
                yield event, "\n".join(data)
            event, data = "message", []
        elif line.startswith("event:"):
            event = line[6:].strip()
        elif line.startswith("data:"):
            data.append(line[5:].lstrip())
    if data:
        yield event, "\n".join(data)


def finalize(url, headers, draft_id, body, say=lambda m: None, timeout=3600):
    """Finalize a draft record: its cid, when delivery-kid says complete. Gone (404) raises LookupError: the draft is
    to be uploaded again. What delivery-kid says as it goes is handed to say."""
    conn, base = _connect(url, timeout)
    try:
        payload = json.dumps(body).encode()
        conn.request("POST", f"{base}/draft-album/{quote(draft_id)}/finalize", body=payload,
                     headers=dict(headers, **{"Content-Type": "application/json", "Accept": "text/event-stream",
                                              "User-Agent": USER_AGENT}))
        r = conn.getresponse()
        if r.status == 404:
            raise LookupError("delivery-kid has no such draft")
        if r.status != 200:
            raise _refused("finalize", r.status, r.read())
        for event, data in events(iter(r.readline, b"")):
            try:
                d = json.loads(data)
            except ValueError:
                d = {"message": data}
            if event == "complete" and d.get("cid"):
                return d["cid"]
            if event == "error":
                raise RuntimeError("delivery-kid could not finalize it: " + str(d.get("message") or d)[:200])
            if d.get("message"):
                say(f"{event}: {d['message']}")
        raise RuntimeError("delivery-kid's answer ended before it said complete")
    finally:
        conn.close()


def album_tracks(url, cid, timeout=120):
    """What delivery-kid says a pinned record's tracks are: [(number, title, cid)], the FLAC's cid where it has one."""
    req = Request(f"{url.rstrip('/')}/album-tracks/{quote(cid)}", headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urlopen(req, timeout=timeout) as r:
        data = json.load(r)
    out = []
    for t in data.get("tracks") or []:
        enc = t.get("encodings") or {}
        own = next((enc[f]["cid"] for f in ("flac", "ogg", "wav", "m4a", "mp3") if (enc.get(f) or {}).get("cid")), None)
        if own:
            out.append((t.get("track_number"), t.get("title") or "", own))
    return out


# ---------------------------------------------------------------------------
# What is written to the wiki
# ---------------------------------------------------------------------------

def q(value):
    """A string as a YAML scalar in double quotes (JSON's quoting is YAML's)."""
    return json.dumps("" if value is None else str(value), ensure_ascii=False)


def year_of(released):
    m = re.search(r"\b(1[89]\d\d|20\d\d)\b", str(released or ""))
    return m.group(1) if m else ""


def what_it_is(manifest, when):
    """One sentence for the draft's description: the licence, who gives the record away and where, and when it was fetched."""
    return (f"{manifest.get('licence') or 'Creative Commons'}. Given away by {manifest['artist']} at {manifest['page']}; "
            f"fetched from there on {when[:10]} by PickiPedia's archiver (tools/bandcamp_archive.py).")


def draft_yaml(draft, manifest, uploader, page, when, cid=None):
    """ReleaseDraft:<id>'s text, as Special:DeliverRecord's page writes it (buildAlbumYaml), with what Bandcamp's page
    says filled in; and, once pinned, as the draft's own page marks it finalized."""
    titles = {os.path.basename(f["original_filename"]): t["title"] for f, t in zip(draft["files"], manifest["tracks"])}
    lines = [f"draft_id: {draft['draft_id']}", "type: record", "source: bandcamp-archive", f"commit: {draft.get('commit') or 'unknown'}",
             f"uploader: {q(uploader)}", "blockheight: null", "album:", f"    title: {q(manifest['title'])}",
             f"    artist: {q(manifest['artist'])}", '    version: ""', f"    description: {q(what_it_is(manifest, when))}", "tracks:"]
    for f in draft["files"]:
        lines += ["    -", f"        filename: {q(f['original_filename'])}", f"        title: {q(titles.get(os.path.basename(f['original_filename'])))}"]
        if f.get("format"):
            lines.append(f"        format: {q(f['format'])}")
        if f.get("duration_seconds"):
            lines.append(f"        duration: {f['duration_seconds']}")
        if f.get("size_bytes"):
            lines.append(f"        size_bytes: {f['size_bytes']}")
        lines.append('        metadata: ""')
    lines += [f"license: {q(manifest.get('licence'))}", f"license_source: {q(manifest['page'])}", f"asked_on: {q(page)}"]
    if cid:
        lines += ["status: finalized", f"final_cid: {q(cid)}", f"finalized_at: {q(when)}"]
    return "\n".join(lines) + "\n"


def finalize_body(draft, manifest):
    """What /draft-album/<id>/finalize is told: the record, its artist, its year, and each file's title in order."""
    tags = {"LICENSE": manifest["licence"]} if manifest.get("licence") else None
    return {"album_title": manifest["title"], "artist": manifest["artist"], "year": year_of(manifest.get("released")) or None,
            "description": None, "tags": tags,
            "tracks": [{"filename": f["original_filename"], "title": t["title"], "tags": None}
                       for f, t in zip(draft["files"], manifest["tracks"])]}


def names_of(track):
    """The names a track may go by on the wiki, letters only: Bandcamp's, and arthel's for the song it is."""
    return {harvest.letters(n) for n in (track.get("title"), track.get("song_name"), (track.get("arthel_song") or "").replace("-", " ")) if n} - {""}


def with_cid(text, record, number, cid):
    """A Song page's wikitext with number= and cid= put on its {{Studio cut}} of this record: (new text, what was
    done). Nothing is changed where that cut has a cid already ("has one": said, with the cid, where it is another),
    or the page has no cut of the record ("no cut")."""
    for start, end, call in box(text, "Studio cut"):
        if harvest.letters(said(call, "record")) != harvest.letters(record):
            continue
        has = said(call, "cid")
        if has:
            return text, ("has it" if has == cid else f"has another ({has})")
        m = re.search(r"\|\s*record\s*=[^\n|}]*", call)
        lines = "" if said(call, "number") else f"\n|number={number}"
        new = call[:m.end()] + lines + f"\n|cid={cid}" + call[m.end():]
        return text[:start] + new + text[end:], "written"
    return text, "no cut"


def turn_category(text):
    """A page's wikitext with the request turned into Archived by request, where it stood: (new text, None), or
    (None, why not): the request is not in the page's own text."""
    plain = [m for m in ASKED_LINK.finditer(text) if not any(a <= m.start() < b for a, b in
                                                             [n.span() for n in walk.NOT_WIKITEXT.finditer(text)])]
    if not plain:
        return None, "the category is not in the page's own text"
    m = plain[0]
    if ARCHIVED_LINK.search(text):
        return text[:m.start()].rstrip(" \t") + text[m.end():], None
    return text[:m.start()] + "[[Category:Archived by request" + (m.group(1) or "") + "]]" + text[m.end():], None


def with_release(text, cid):
    """A record page's wikitext with {{Record release}} naming its delivered Release, as [[4masks]] has it, where the
    page links no Release of that cid yet: just above its Tracks heading, or at its foot. Rabbithole finds a track's
    record by the page that links the record's Release (wiki/api.js recordPagesOf); with none, a chase passed over
    every Vowel Sounds song as on some other record (Justin, #connectome, 19 Dec 2026, 07:28Z: "it surprisingly ran
    out of material")."""
    if not cid or re.search(r"(?i)Release:\s*" + re.escape(cid) + r"|\|\s*cid\s*=\s*" + re.escape(cid), text):
        return text
    line = "Tracks are here: {{Record release|cid=" + cid + "|version=Bandcamp|current=yes}}\n\n"
    m = re.search(r"(?m)^==\s*Tracks\s*==\s*$", text)
    return text[:m.start()] + line + text[m.start():] if m else text.rstrip("\n") + "\n\n" + line.rstrip("\n") + "\n"


def with_licence(text, licence, source):
    """A Release page's YAML with license and license_source added at its foot, where it has neither."""
    if re.search(r"(?m)^license\s*:", text) or not licence:
        return text
    return text.rstrip("\n") + f"\nlicense: {q(licence)}\nlicense_source: {q(source)}\n"


def log_text(page, w):
    """What was done for a request, as wikitext for the page's talk page: (heading, text). Words from Bandcamp and
    from delivery-kid are made inert (connectome_walk.plain)."""
    utc = lambda t: (t or "").replace("T", " ").replace("Z", " UTC")
    m = w.get("manifest") or {}
    lines = [f"Archived by the [[PickiPedia:Artificial Dumb|Artificial Dumb]] (<code>tools/bandcamp_archive.py</code>), asked for in "
             f"[[:{CATEGORY.replace('_', ' ')}]] {utc(w.get('requested'))}.",
             f"* From {walk.plain(w.get('from') or '')}, read {utc(m.get('read'))}: {walk.plain(m.get('licence') or '')}.",
             f"* Pinned on delivery-kid {utc(w.get('finalized'))} as [[Release:{w['cid']}]], from [[ReleaseDraft:{w['draft_id']}]]."]
    for t in w.get("tracks") or []:
        lines.append(f"* {t['number']}. {walk.plain(t['title'])}: [[Release:{t['cid']}]]"
                     + (f"; [[:{t['song']}]]'s cut: {t['cut']}" if t.get("song") else "; no Song page carries a cut of this record for it"))
    lines += [f"* {walk.plain(n)}" for n in w.get("notes") or []]
    return f"Archived on delivery-kid, {(w.get('finalized') or '')[:10]}", "\n".join(lines) + "\n"


def wiki_writer(editor):
    """save(title, text, summary, create=False, base=None) -> the new revision's id, as the editor's login; and
    read(title) -> (text, revision, timestamp) or (None, None, None)."""
    def read(title):
        data = editor.call({"action": "query", "titles": title, "prop": "revisions", "rvprop": "content|ids|timestamp", "rvslots": "main"})
        page = (data.get("query", {}).get("pages") or [{}])[0]
        rev = (page.get("revisions") or [None])[0]
        return (rev["slots"]["main"]["content"], rev["revid"], rev["timestamp"]) if rev else (None, None, None)

    def save(title, text, summary, create=False, base=None):
        editor.login()
        token = editor.call({"action": "query", "meta": "tokens", "type": "csrf"})["query"]["tokens"]["csrftoken"]
        params = {"action": "edit", "title": title, "text": text, "summary": summary, "bot": "1", "assert": "user", "token": token}
        params.update({"createonly": "1"} if create else {"nocreate": "1"})
        if base:
            params.update({"baserevid": str(base[0]), "basetimestamp": base[1]})
        done = editor.call(params, post=True).get("edit", {})
        if done.get("result") != "Success":
            raise RuntimeError("the wiki did not save it (" + str(done.get("result") or done.get("code") or "no result") + ")")
        return done.get("newrevid")
    save.read = read
    return save


def song_pages(wiki_get, record):
    """The Song pages that carry a {{Studio cut}} of a record: {title: (its text, its names as letters)}; a page's
    names are its title's, those of the redirects to it, and what its {{Song}} box says it is also called."""
    titles, cont = [], {}
    while True:
        data = wiki_get(dict({"action": "query", "list": "embeddedin", "eititle": "Template:Studio cut", "einamespace": SONG_NS,
                              "eilimit": "500"}, **cont))
        titles += [p["title"] for p in data.get("query", {}).get("embeddedin", [])]
        if "continue" not in data:
            break
        cont = data["continue"]
    out = {}
    for i in range(0, len(titles), 50):
        data = wiki_get({"action": "query", "titles": "|".join(titles[i:i + 50]), "prop": "revisions|redirects", "rvprop": "content",
                         "rvslots": "main", "rdlimit": "max"})
        for p in data.get("query", {}).get("pages", []):
            text = ((p.get("revisions") or [{}])[0].get("slots", {}).get("main", {}).get("content", ""))
            if not any(harvest.letters(said(c, "record")) == harvest.letters(record) for _, _, c in box(text, "Studio cut")):
                continue
            names = [p["title"].split(":", 1)[-1]] + [r["title"].split(":", 1)[-1] for r in p.get("redirects", [])]
            for _, _, call in box(text, "Song"):
                names += [n.strip() for n in said(call, "also").split(",")]
            out[p["title"]] = (text, {harvest.letters(n) for n in names if n.strip()} - {""})
    return out


# ---------------------------------------------------------------------------
# A run
# ---------------------------------------------------------------------------

def _keep(cache, state):
    os.makedirs(os.path.join(cache, "archive"), exist_ok=True)
    path = os.path.join(cache, "archive", "archive.json")
    with open(path + ".part", "w") as f:
        json.dump(state, f, indent=1, ensure_ascii=False, sort_keys=True)
    os.replace(path + ".part", path)


def _slug(title):
    return re.sub(r"[^\w.-]+", "_", title).strip("_") or "record"


def take(title, w, cache, wiki_get, save, editor, dk, arthel=None, stamp=now_iso, read_page=None, say=lambda m: None, keep=lambda: None):
    """One request, as far as it goes now: w is its state, changed in place and kept after every step. dk: the calls
    to Bandcamp and delivery-kid ({harvest, fetch_files, tokens, upload, finalize, album_tracks}), as tests swap them.
    Raises Waits with what it is waiting for."""
    def at(step):
        return STEPS.index(w.get("step", "asked")) >= STEPS.index(step)

    def done(step):
        w["step"] = step
        w.pop("waits", None)
        keep()

    folder = os.path.join(cache, "archive", _slug(title))
    if not at("harvested"):
        text = (read_page or (lambda t: save.read(t)[0]))(title)
        where = asked_of(text or "")
        if not where:
            raise Waits("its {{Record}} box has no listen= a record's page on Bandcamp")
        manifest = dk["harvest"](where, arthel=arthel)
        ok, why = may_take(manifest)
        w.update({"from": where, "manifest": {k: manifest.get(k) for k in ("page", "title", "artist", "released", "licence", "licence_name",
                                                                           "least_price", "given_away", "download_page", "read", "tracks")}})
        if not ok:
            raise Waits("not taken: " + why)
        dk["tokens"](editor.call)                           # before a gigabyte is fetched: may this login deliver at all?
        w["files"] = [os.path.basename(p) for p in dk["fetch_files"](manifest, folder)]
        done("harvested")
    manifest = w["manifest"]
    paths = [os.path.join(folder, n) for n in w["files"]]
    if not at("finalized"):
        for again in (True, False):
            if not at("uploaded"):
                if not all(os.path.exists(p) for p in paths):
                    w["step"] = "asked"
                    keep()
                    raise Waits("its files are gone from the cache: harvested again by the next run")
                given = dk["tokens"](editor.call)
                say(f"{title}: uploading {len(paths)} files, {sum(os.path.getsize(p) for p in paths)} bytes")
                draft = dk["upload"](given["url"], auth(given), paths)
                if len(draft.get("files") or []) != len(manifest["tracks"]):
                    raise RuntimeError(f"delivery-kid read {len(draft.get('files') or [])} tracks of {len(manifest['tracks'])}")
                by_name = {os.path.basename(f["original_filename"]): f for f in draft["files"]}
                if set(by_name) != set(w["files"]):
                    raise RuntimeError("delivery-kid names the files otherwise than they were sent: " + ", ".join(sorted(by_name))[:160])
                draft["files"] = [by_name[n] for n in w["files"]]       # the record's order, whatever order they were read in
                w.update({"draft": draft, "draft_id": draft["draft_id"], "uploaded": stamp(), "uploader": given["user"]})
                done("uploaded")
            if not at("drafted"):
                w["draft_page"] = save("ReleaseDraft:" + w["draft_id"], draft_yaml(w["draft"], manifest, w["uploader"], title, stamp()),
                                       f"Archiver: {manifest['artist']} - {manifest['title']}, {len(w['files'])} tracks, from {manifest['page']}",
                                       create=True)
                done("drafted")
            given = dk["tokens"](editor.call)
            try:
                w["cid"] = dk["finalize"](given["url"], auth(given, "finalize"), w["draft_id"], finalize_body(w["draft"], manifest), say)
            except LookupError:
                if not again:
                    raise
                w["step"] = "harvested"                         # the draft has gone from delivery-kid: up it goes again
                keep()
                continue
            w["finalized"] = stamp()
            done("finalized")
            break
    if not at("marked"):
        text, rev, ts = save.read("ReleaseDraft:" + w["draft_id"])
        save("ReleaseDraft:" + w["draft_id"], draft_yaml(w["draft"], manifest, w["uploader"], title, w["finalized"], cid=w["cid"]),
             f"Finalized: pinned to IPFS as {w['cid']}", base=(rev, ts) if rev else None)
        done("marked")
    if not at("tracks"):
        given = dk["tokens"](editor.call)
        w["url"] = given["url"]
        found = dk["album_tracks"](given["url"], w["cid"])
        if len(found) != len(manifest["tracks"]):
            raise Waits(f"delivery-kid lists {len(found)} tracks of the record's {len(manifest['tracks'])}")
        found = sorted(found, key=lambda t: (t[0] is None, t[0] or 0))
        w["tracks"] = [{"number": t.get("number") or i + 1, "title": t["title"], "cid": c[2], "names": sorted(names_of(t))}
                       for i, (t, c) in enumerate(zip(manifest["tracks"], found))]
        done("tracks")
    if not at("cut"):
        pages = song_pages(wiki_get, manifest["title"])
        for t in w["tracks"]:
            if t.get("cut") in ("written", "has it"):
                continue
            mine = [p for p, (_, names) in pages.items() if names & set(t["names"])]
            if len(mine) != 1:
                t["song"], t["cut"] = "", ("no Song page" if not mine else f"{len(mine)} Song pages")
                continue
            text, rev, ts = save.read(mine[0])
            new, what = with_cid(text or "", manifest["title"], t["number"], t["cid"])
            if what == "written":
                save(mine[0], new, f"Archiver: {manifest['title']}, track {t['number']}, is Release:{t['cid']} on delivery-kid", base=(rev, ts))
            t["song"], t["cut"] = mine[0], what
            keep()
        done("cut")
    if not at("licensed"):
        text, rev, ts = save.read("Release:" + w["cid"])
        if text is None:
            raise Waits("the import job has not made Release:" + w["cid"] + " yet; its licence goes on once it has")
        new = with_licence(text, manifest.get("licence"), manifest["page"])
        if new != text:
            save("Release:" + w["cid"], new, f"Archiver: its licence, as {manifest['page']} states it", base=(rev, ts))
        done("licensed")
    if not at("done"):
        if not w.get("logged"):
            heading, text = log_text(title, w)
            w["logged"] = editor.talk(title, heading, text, "Archiver (Artificial Dumb): what was delivered to delivery-kid")
            keep()
        text, rev, ts = save.read(title)
        new, why = turn_category(with_release(text or "", w["cid"]))
        if new is None:
            w["category"] = "left: " + why
        elif new != text:
            save(title, new, "Archiver (Artificial Dumb): archived: its Release linked, and out of Archival on delivery-kid requested into Archived by request",
                 base=(rev, ts))
            w["category"] = "moved"
        for p in paths:                                         # delivery-kid has them now
            if os.path.exists(p):
                os.remove(p)
        done("done")


def ensembles(title, w, save, songs_dir):
    """Step 9 for one archived record: each track's Release:<cid>/Metadata gets arthel's ensemble for that song on
    this record, where the page's own is empty. w["tracks"][i] is w["manifest"]["tracks"][i] (step 5 zips them).
    Marks each track with what came of it, and the record with ensembles_done once none waits; returns a line for
    the report, or None where there was nothing to say."""
    import arthel_ensemble as AE
    by = harvest.arthel_songs(songs_dir)
    docs = {slug: doc for slug, doc in by.values()}
    record = harvest.letters(w["manifest"]["title"])
    written, waiting = 0, 0
    for t, mt in zip(w.get("tracks") or [], w["manifest"]["tracks"]):
        if t.get("ensemble") in ("written", "has its own", "none in arthel", "left for a person"):
            continue
        slug = mt.get("arthel_song") or by.get(harvest.letters(mt.get("title") or ""), (None, None))[0]
        ens = None
        for versions in ((docs.get(slug) or {}).get("studio_versions") or {}).values():
            for name, cut in (versions or {}).items():
                if harvest.letters(str(name)) == record and isinstance(cut, dict) and isinstance(cut.get("ensemble"), dict) and cut["ensemble"]:
                    ens = {str(who): [str(i) for i in (plays if isinstance(plays, list) else [plays]) if i] for who, plays in cut["ensemble"].items()}
        if not ens:
            t["ensemble"] = "none in arthel"
            continue
        page = "Release:" + t["cid"] + "/Metadata"
        text, rev, ts = save.read(page)
        if text is None:
            waiting += 1                                        # the import job makes it: the next run
            continue
        if AE.page_ensemble(text):
            t["ensemble"] = "has its own"                       # a person's, or one copied before: never overwritten
            continue
        new = AE.filled(text, ens)
        if new is None:
            t["ensemble"] = "left for a person"
            continue
        save(page, new, f"Archiver: ensemble copied from arthel src/data/songs_and_tunes/{slug}.yaml, {w['manifest']['title']} "
                        f"(Artificial Dumb; nothing else on the track)", base=(rev, ts))
        t["ensemble"] = "written"
        written += 1
    if not waiting:
        w["ensembles_done"] = True
    if not written and not waiting:
        return None
    return f"{title}: ensembles from arthel: {written} written" + (f", {waiting} wait for the import job" if waiting else "")


def run(cache, asked, wiki_get, save, editor, dk, arthel=None, budget=None, clock=time.monotonic, stamp=now_iso, say=print):
    """Every request, the oldest first, each as far as it goes; none started once budget seconds have gone. Returns
    the report's lines."""
    path = os.path.join(cache, "archive", "archive.json")
    state = json.load(open(path)) if os.path.exists(path) else {}
    start, report = clock(), []
    for title, requested in sorted(asked, key=lambda r: (r[1], r[0])):
        w = state.get(title)
        if w and w.get("step") == "done" and requested <= w.get("requested", ""):
            continue                                            # archived for this very request
        if budget is not None and clock() - start >= budget:
            report.append(f"{title}: waits for the next run (out of time)")
            continue
        if not w or (w.get("step") == "done" and requested > w.get("requested", "")):
            w = state[title] = {"requested": requested, "step": "asked"}
        try:
            take(title, w, cache, wiki_get, save, editor, dk, arthel=arthel, stamp=stamp, say=say, keep=lambda: _keep(cache, state))
            report.append(f"{title}: archived as Release:{w['cid']}, {len(w['tracks'])} tracks, "
                          f"{sum(1 for t in w['tracks'] if t.get('cut') in ('written', 'has it'))} on their Song pages")
        except Waits as e:
            w["waits"] = str(e)
            report.append(f"{title}: at '{w.get('step', 'asked')}', waiting: {e}")
        except Exception as e:                                  # one record's trouble is not the next one's
            w["waits"] = str(e)[:200]
            report.append(f"{title}: at '{w.get('step', 'asked')}', stopped: {str(e)[:200]}")
        _keep(cache, state)
    # step 9, for every record with its tracks' cids: those archived before step 9 was, too
    for title, w in sorted(state.items()):
        if not arthel or w.get("ensembles_done") or STEPS.index(w.get("step", "asked")) < STEPS.index("cut"):
            continue
        try:
            line = ensembles(title, w, save, arthel)
        except ImportError:
            line, arthel = f"{title}: ensembles wait for a Python with PyYAML", None
        except Exception as e:                                  # one record's trouble is not the next one's
            line = f"{title}: ensembles stopped: {str(e)[:200]}"
        if line:
            report.append(line)
        _keep(cache, state)
    return report


LIVE = {"harvest": lambda url, arthel=None: harvest.harvest(url, arthel=arthel), "fetch_files": fetch_files, "tokens": tokens,
        "upload": upload, "finalize": finalize, "album_tracks": album_tracks}


def look(asked, wiki_get, call=None, dk=LIVE, arthel=None):
    """What each request would need, with nothing fetched and nothing written."""
    out = []
    may = None
    if call:
        try:
            dk["tokens"](call)
            may = "its login may deliver"
        except Waits as e:
            may = str(e)
    for title, _ in sorted(asked):
        data = wiki_get({"action": "query", "titles": title, "prop": "revisions", "rvprop": "content", "rvslots": "main"})
        text = (((data.get("query", {}).get("pages") or [{}])[0].get("revisions") or [{}])[0].get("slots", {}).get("main", {}).get("content", ""))
        where = asked_of(text)
        if not where:
            out.append(f"{title}: its {{{{Record}}}} box has no listen= a record's page on Bandcamp")
            continue
        m = dk["harvest"](where, arthel=arthel)
        ok, why = may_take(m)
        out.append(f"{title}: {m['artist']} - {m['title']}, {len(m['tracks'])} tracks, {m.get('licence') or 'no licence'}; "
                   + ("would be taken" if ok else "not taken: " + why))
    return out + ([may] if may else ["no login: nothing could be delivered"])


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    ap.add_argument("--cache", required=True, help="the connectome cache: archive/ under it holds the state and the files in passing")
    ap.add_argument("--wiki", default="https://pickipedia.xyz/")
    ap.add_argument("--arthel", help="arthel's songs_and_tunes folder, so a track is known by the name its song has there")
    ap.add_argument("--budget", type=float, metavar="SECONDS", help="start no record after this long")
    ap.add_argument("--only", action="append", default=[], metavar="PAGE", help="this page, in the category or not (repeatable)")
    ap.add_argument("--look", action="store_true", help="say what each request needs; fetch and write nothing")
    a = ap.parse_args(argv)
    wiki_get = walk.wiki_getter(a.wiki)
    user, password = os.environ.get(walk.BOT_USER, ""), os.environ.get(walk.BOT_PASSWORD, "")
    editor = walk.wiki_editor(a.wiki, user, password) if user and password else None
    asked = [(t, now_iso()) for t in a.only] if a.only else requests(wiki_get)
    if a.look or not editor:
        if editor:
            editor.login()
        lines = look(asked, wiki_get, editor.call if editor else None, arthel=a.arthel)
        print(f"Archiver: {len(asked)} asked" + ("" if a.look else "; no login in this build, so nothing is delivered")
              + "".join("\n  " + line for line in lines))
        return 0
    editor.login()
    report = run(a.cache, asked, wiki_get, wiki_writer(editor), editor, LIVE, arthel=a.arthel, budget=a.budget,
                 say=lambda m: print("  " + m, flush=True))
    print(f"Archiver: {len(asked)} asked" + "".join("\n  " + line for line in report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
