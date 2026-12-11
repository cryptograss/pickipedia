#!/usr/bin/env python3
"""Bandcamp harvest: all a record's own Bandcamp page states of it, and its files where the artist gives them away.

An Artificial Dumb. It reads; it decides nothing and writes nothing on the wiki. What it makes is a manifest, one
JSON file beside the record's zip, for whoever delivers the record to delivery-kid so Rabbithole can play it.

Justin, #connectome, 4 Dec 2026, 07:26Z, of Vowel Sounds as the test case for Bandcamp: "We need to: discover it;
harvest metadata from it; copy the songs over to delivery-kid, with whatever ensemble and other metadata is
available, intact; make it playable; show it as orange on bacon graphs; preserve the link to the bandcamp page; in
the card in bacon graphs, show these CC bandcamp records as 'Support this artist on bandcamp'. I'd like to be doing
this for every CC track for every artist in our walk." This is the second step and the first half of the third.

What a record's page states, each as the page has it and nothing worked out from it:

  the record    its name, artist, publisher, the day it came out, its tags, its picture, its UPC where it has one,
                its credits and its "about" as written, what it says of its rights and the Creative Commons licence
                it links (recording_credits.bandcamp_licence), its least price, and whether it is given away
  each track    its number, name, length, own page, and the licence the page names for it: a record may be licensed
                track by track ("Please refer to individual track pages"), and then only some of it is anyone's to
                copy. `cc` says, for each track, whether its licence is a Creative Commons one.
  --tracks      each track's own page too, for its credits, its "about" and its words, where it has any

Who played what is not on a Bandcamp page in any form a program can trust: credits are prose. `claims` lists the
lines of it shaped like "Name - banjo" or "Name: guitar, vocals" as that and no more: claims for a person to check,
never credits. For a record of cryptograss's own, --arthel joins each track to arthel's song of the same name and
copies the ensemble arthel gives for that record, which people wrote.

The files. A record given away (least price 0, and no address asked for) has a page of downloads; this follows it
as a browser does: the page lists each format's address, the address is asked whether the file is ready
(statdownload), and what it answers is fetched. --download flac. A record that is sold is not fetched: someone buys
it. Nothing here checks that a licence allows the copy: that is for whoever runs it, and the manifest says the
licence of every track so they can.

Bandcamp's robots.txt (read 4 Dec 2026) allows record pages and bars AI crawlers by name. This goes under the name
Sideman has always given, a page every 1.5 seconds (recording_credits.bandcamp_get), and is run on a record a person
named or a walk found, not on Bandcamp at large.

    bandcamp_harvest.py https://justinholmes.bandcamp.com/album/vowel-sounds --out /moods/connectome/cc \\
        --arthel ~/workspace/arthel/src/data/songs_and_tunes --tracks --download flac
"""
import argparse
import datetime
import glob
import hashlib
import html
import json
import os
import re
import subprocess
import sys
import time
import unicodedata

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import recording_credits as sideman  # noqa: E402

LD_JSON = re.compile(r'<script type="application/ld\+json">\s*(.*?)\s*</script>', re.S)
TRALBUM = re.compile(r'data-tralbum="([^"]+)"')
BLOB = re.compile(r'data-blob="([^"]+)"')

# The names Bandcamp gives a track's licence (JSON-LD `license_name`), as Creative Commons' own codes. The page's
# licence link has the version; the name has none.
LICENCES = {
    "attribution": "by",
    "attribution_share_alike": "by-sa",
    "attribution_no_derivatives": "by-nd",
    "attribution_non_commercial": "by-nc",
    "attribution_non_commercial_share_alike": "by-nc-sa",
    "attribution_non_commercial_no_derivatives": "by-nc-nd",
}


class NotARecord(Exception):
    pass


def _text(value):
    return html.unescape(value).replace("\r\n", "\n").strip() if value else ""


def _prop(node, name):
    for p in node.get("additionalProperty") or []:
        if p.get("name") == name:
            return p.get("value")
    return None


def _seconds(iso):
    m = re.match(r"^P(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$", (iso or "").replace("T", ""))
    return sum(int(n or 0) * k for n, k in zip(m.groups(), (3600, 60, 1))) if m else None


def letters(name):
    """A name as its letters and figures alone: "gm☕" and "Gm" are both gm."""
    plain = unicodedata.normalize("NFKD", name or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", plain)


def page_facts(page, url):
    """What a record's page states: see the module's notes. NotARecord for a page that is none."""
    m = LD_JSON.search(page or "")
    try:
        d = json.loads(m.group(1)) if m else {}
    except ValueError:
        d = {}
    if d.get("@type") not in ("MusicAlbum", "MusicRecording"):
        raise NotARecord(f"{url}: no record on the page (a band's page, or Bandcamp's challenge)")
    t = TRALBUM.search(page)
    try:
        tralbum = json.loads(html.unescape(t.group(1))) if t else {}
    except ValueError:
        tralbum = {}
    current = tralbum.get("current") or {}
    rights, licence = sideman.bandcamp_licence(page)
    code = (re.search(r"creativecommons\.org/licenses/([a-z-]+)/", licence) or [None, ""])[1]
    listed = [(i.get("item") or {}) for i in (d.get("track") or {}).get("itemListElement", [])] or [d]
    info = {str(x.get("track_id")): x for x in tralbum.get("trackinfo") or []}
    tracks = []
    for n, item in enumerate(listed, 1):
        name = _prop(item, "license_name") or ""
        more = info.get(str(_prop(item, "track_id"))) or {}
        tracks.append({
            "number": more.get("track_num") or n,
            "title": _text(item.get("name")),
            "seconds": more.get("duration") or _seconds(item.get("duration")),
            "page": item.get("@id") or item.get("mainEntityOfPage") or "",
            "licence_name": name,
            "cc": name in LICENCES,
            # the licence's own address is the record's where the track is licensed as the record is
            "licence": licence if name in LICENCES and LICENCES[name] == code else "",
            "has_info": bool(more.get("has_info")), "has_lyrics": bool(more.get("has_lyrics")),
        })
    least = current.get("minimum_price")
    return {
        "source": "Bandcamp",
        "page": url,
        "kind": "record" if d.get("@type") == "MusicAlbum" else "track",
        "title": _text(d.get("name")),
        "artist": _text((d.get("byArtist") or {}).get("name")),
        "publisher": _text((d.get("publisher") or {}).get("name")),
        "released": re.sub(r"\s+00:00:00 GMT$", "", d.get("datePublished") or ""),
        "tags": d.get("keywords") or [],
        "picture": d.get("image") or "",
        "upc": current.get("upc") or "",
        "credits_text": _text(d.get("creditText")),
        "about_text": _text(d.get("description")),
        "rights": rights,
        "licence": licence,
        "licence_name": _prop(d, "license_name") or "",
        "least_price": least,
        "given_away": least == 0 and bool(tralbum.get("freeDownloadPage")) and not current.get("require_email"),
        "download_page": tralbum.get("freeDownloadPage") or "",
        "tracks": tracks,
    }


CLAIM = re.compile(r"^\s*[-*•]?\s*([A-Z][\w.'’-]*(?: (?:[A-Z][\w.'’-]*|\"[^\"]+\"|“[^”]+”|de|van|von|del|la)){1,4})\s*(?::|[-–—]+)\s*(.+?)\s*$")
PLAYS = re.compile(r"vocal|voice|sing|guitar|banjo|mandolin|mandola|fiddle|violin|viola|cello|bass|dobro|resonator|steel|drum|"
                   r"percussion|piano|keys|keyboard|organ|accordion|harmonica|autoharp|dulcimer|ukulele|washboard|saw|whistle|"
                   r"flute|trumpet|sax|clarinet|bouzouki|spoons|jug|kazoo|melodica", re.I)
NOT_PLAYING = re.compile(r"produc|engineer|mix|master|record|writ|publish|design|photo|layout|thanks|manage|©|℗|compos|lyric|music by", re.I)


def claims(text):
    """The lines of a credits text shaped like "Name - banjo": [{name, plays, line}], claims and no more.

    A line of instruments carried over from the one above ("Tin Whistle, Wood Flute, Melodica" under "Justin Holmes -
    Guitar, Vocals,") is joined to it, not read as somebody called Tin Whistle. Prose is left alone."""
    out = []
    for line in re.split(r"\n+", (text or "").replace("\r", "")):
        line = line.strip()
        m = CLAIM.match(line) if line and len(line) <= 140 else None
        if m and PLAYS.search(m.group(2)) and not NOT_PLAYING.search(line) and not PLAYS.search(m.group(1)):
            out.append({"name": m.group(1), "plays": m.group(2).rstrip(" ,."), "line": line})
        elif out and line and out[-1]["line"].endswith(",") and PLAYS.search(line) and not NOT_PLAYING.search(line) and ":" not in line and " - " not in line:
            out[-1]["plays"] += ", " + line.rstrip(" ,.")
            out[-1]["line"] += " " + line
    return out


def track_page_facts(page):
    """A track's own page: its credits, its "about" and its words, as written; {} where it says none of them."""
    m = LD_JSON.search(page or "")
    try:
        d = json.loads(m.group(1)) if m else {}
    except ValueError:
        return {}
    said = {"credits_text": _text(d.get("creditText")), "about_text": _text(d.get("description")),
            "lyrics": _text((d.get("recordingOf") or {}).get("lyrics", {}).get("text"))}
    return {k: v for k, v in said.items() if v}


def arthel_songs(songs_dir):
    """arthel's songs, by the letters of each name it gives one: its slug, its display name, its other names."""
    import yaml
    by = {}
    for fn in sorted(glob.glob(os.path.join(songs_dir, "*.yaml"))):
        try:
            doc = yaml.safe_load(open(fn)) or {}
        except yaml.YAMLError:
            continue
        slug = os.path.basename(fn)[:-len(".yaml")]
        for name in [slug.replace("-", " "), doc.get("primary_display_name") or ""] + list(doc.get("alternate_names") or []):
            if letters(name):
                by.setdefault(letters(name), (slug, doc))
    return by


def arthel_ensembles(manifest, songs_dir):
    """Each track joined to arthel's song of the same name, with the ensemble arthel gives for this record: people
    wrote it (arthel's session data). A track arthel has no song for, or no ensemble for on this record, gets none."""
    by = arthel_songs(songs_dir)
    for track in manifest["tracks"]:
        slug, doc = by.get(letters(track["title"]), (None, {}))
        if slug is None:
            continue
        track["arthel_song"] = slug
        track["song_name"] = doc.get("primary_display_name") or ""
        for versions in (doc.get("studio_versions") or {}).values():
            for record, cut in (versions or {}).items():
                if letters(str(record)) == letters(manifest["title"]) and isinstance(cut, dict) and cut.get("ensemble"):
                    track["ensemble"] = {who: list(plays) if isinstance(plays, list) else [str(plays)] for who, plays in cut["ensemble"].items()}
                    track["ensemble_source"] = f"https://github.com/cryptograss/arthel/blob/main/src/data/songs_and_tunes/{slug}.yaml"
    return manifest


def formats(download_page):
    """A page of downloads: {format: the address to ask for it} (flac, mp3-320, …); {} for a page that lists none."""
    m = BLOB.search(download_page or "")
    try:
        blob = json.loads(html.unescape(m.group(1))) if m else {}
    except ValueError:
        return {}
    items = blob.get("digital_items") or blob.get("download_items") or []
    return {enc: d.get("url") for enc, d in ((items[0].get("downloads") or {}) if items else {}).items() if d.get("url")}


def _answer(text):
    """statdownload's answer: JSON, bare or as Bandcamp wraps it for a page's script
    (`if ( window.Downloads ) { Downloads.statResult( {...} ) };`). {} for anything else."""
    at = (text or "").find('{"')
    try:
        said = json.JSONDecoder().raw_decode(text[at:])[0] if at >= 0 else {}
    except ValueError:
        said = {}
    return said if isinstance(said, dict) else {}


def ready(address, get, tries=6, wait=time.sleep):
    """Where a format's file is, once Bandcamp has it ready: its statdownload answer's download_url. An address gone
    stale answers with the one to ask instead (retry_url), which is followed. None where it never comes ready."""
    for n in range(tries):
        ask = address.replace("/download/", "/statdownload/", 1) + "&.rand=%d&.vrs=1" % int(time.time() * 1000)
        said = _answer(get(ask))
        if said.get("result") == "ok" and said.get("download_url"):
            return said["download_url"]
        if said.get("retry_url"):
            address = said["retry_url"]
        wait(3)
    return None


def _get(url):
    return sideman.bandcamp_get(url)[1]


def fetch_file(url, folder):
    """The file at url into folder, under the name Bandcamp gives it; (path, bytes, sha256)."""
    os.makedirs(folder, exist_ok=True)
    before = set(os.listdir(folder))
    subprocess.run(["curl", "-sSL", "--fail", "--max-time", "3600", "-A", sideman.BANDCAMP_UA, "-OJ", "--", url], cwd=folder, check=True)
    new = sorted(set(os.listdir(folder)) - before)
    if len(new) != 1:
        raise RuntimeError(f"expected one new file in {folder}, found {new}")
    path = os.path.join(folder, new[0])
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            digest.update(chunk)
    return path, os.path.getsize(path), digest.hexdigest()


def harvest(url, get=_get, arthel=None, tracks=False):
    """The manifest of one record: its page's facts, its claims, and what was asked for besides."""
    manifest = page_facts(get(url), url)
    manifest["read"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    manifest["claims"] = claims(manifest["credits_text"])
    if tracks:
        for track in manifest["tracks"]:
            if track["page"] and (track["has_info"] or track["has_lyrics"]):
                track.update(track_page_facts(get(track["page"])))
    if arthel:
        arthel_ensembles(manifest, arthel)
    return manifest


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("url", help="a record's own page on Bandcamp")
    ap.add_argument("--out", required=True, help="the folder the manifest and the files go in")
    ap.add_argument("--arthel", help="arthel's songs_and_tunes folder: join each track to its song there, with its ensemble")
    ap.add_argument("--tracks", action="store_true", help="read each track's own page too, where it has credits or words")
    ap.add_argument("--download", metavar="FORMAT", help="fetch the record's files in this format (flac), where it is given away")
    a = ap.parse_args(argv)
    manifest = harvest(a.url, arthel=a.arthel, tracks=a.tracks)
    if a.download:
        if not manifest["given_away"]:
            print(f"{manifest['title']}: not given away (least price {manifest['least_price']}): nothing fetched", file=sys.stderr)
        else:
            where = formats(_get(manifest["download_page"])).get(a.download)
            at = ready(where, _get) if where else None
            if not at:
                print(f"{manifest['title']}: no {a.download} came ready", file=sys.stderr)
                return 1
            path, size, sha = fetch_file(at, a.out)
            manifest["files"] = {"format": a.download, "name": os.path.basename(path), "bytes": size, "sha256": sha}
    os.makedirs(a.out, exist_ok=True)
    name = (manifest.get("files") or {}).get("name") or re.sub(r"[^\w .()'-]", "_", f"{manifest['artist']} - {manifest['title']}") + ".zip"
    out = os.path.join(a.out, re.sub(r"\.zip$", "", name) + ".json")
    with open(out + ".part", "w") as f:
        json.dump(manifest, f, indent=1, ensure_ascii=False)
    os.replace(out + ".part", out)
    cc = sum(1 for t in manifest["tracks"] if t["cc"])
    print(f"{manifest['artist']} - {manifest['title']}: {len(manifest['tracks'])} tracks, {cc} under a Creative Commons licence; {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
