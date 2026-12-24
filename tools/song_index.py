#!/usr/bin/env python3
"""The songs of every tape the connectome holds, by name, for Rabbithole's search box.

Justin, #connectome, 16 Dec 2026, 03:10Z: "if I'm listening on rabbithole, and I suddenly have a hankering for
Terrapin Station ... how can I reliably find it in order to chase there? Maybe we need a search box." And 03:51Z:
"yes want it." graph.json names a tape, never its songs: those are in the tape's own answer from archive.org, which
the store keeps under raw/lma/<collection>/<item>.json. This reads them, the way Rabbithole reads one
(rabbithole src/wiki/archive.js tracksOf and tapeSongs), and writes one file the box fetches the first time it is
used:

    {"built": "<iso>", "tapes": [[item, tier, [title, ...]], [item, tier, [title, ...], artist, date, venue,
                                  city, [name, ...]], ...]}

A song goes by its title alone: Rabbithole, asked for `archive.org/<item>` and a song's name, settles on the song
of that title (archive.js settleArchive and songOfTape, by titleKey), so the files' names need not ride along;
they were half the file. A tape graph.json draws is just that; the box takes who and where from the graph. One it
doesn't draw carries its own: who made it, when, where, and the names the store read off it, as the wiki calls
them. A tape that names one picker makes no line, but it can still be played, and a rabbithole can still reach it
through that picker (the Sam Grisman Project's two Terrapins of 2025 name only Sam). Only tapes a browser can
play: a stream-only tape is left out, whatever its night's tier, and so is one nobody the graph knows is on. No network; the standard library and connectome_graph.tier.
"""

import argparse
import datetime
import glob
import json
import os
import re
import sqlite3
import sys
import unicodedata

import connectome_graph

AUDIO = re.compile(r"\.(flac|shn|wav|aiff?|mp3|ogg|oga|m4a)$", re.I)
PLAYS = re.compile(r"\.(mp3|og[ga]|flac|m4a|wav)$", re.I)
OGG = re.compile(r"\.og[ga]$", re.I)
MP3 = re.compile(r"\.mp3$", re.I)
# What is on a tape between its songs (archive.js BETWEEN): under two minutes, no place for a rabbithole to stand.
BETWEEN = re.compile(r"\b(intro(duction)?|tuning|banter|crowd|encore break|set ?break|stage announcements?|soundcheck)\b",
                     re.I)


def seconds_of(length):
    """A length as archive.org writes one, "248.41" or "04:08" or "1:02:03", in seconds; 0 where it says none."""
    s = str(length if length is not None else "").strip()
    if re.fullmatch(r"\d+(\.\d+)?", s):
        return float(s)
    if re.fullmatch(r"\d+(:\d{1,2}){1,2}", s):
        total = 0
        for part in s.split(":"):
            total = total * 60 + int(part)
        return total
    return 0


def without_extension(name):
    return re.sub(r"\.[^./]+$", "", name)


def songs_of(item, between=False):
    """A tape's songs in running order, [(file, title)], as Rabbithole's tracksOf + tapeSongs give them; with
    `between`, what is between the songs too (its tracksOf alone): a link can be to an introduction."""
    files = [f for f in (item.get("files") or []) if isinstance(f, dict) and isinstance(f.get("name"), str)]
    out = []
    for i, original in enumerate(f for f in files if f.get("source") == "original" and AUDIO.search(f["name"])):
        derived = [f for f in files if f.get("original") == original["name"]]
        plays = (next((f for f in derived if f.get("format") == "VBR MP3"), None)
                 or next((f for f in derived if MP3.search(f["name"])), None)
                 or next((f for f in derived if OGG.search(f["name"])), None)
                 or (original if PLAYS.search(original["name"]) else None))
        if not plays:
            continue

        def said(key):
            return original.get(key) or next((f.get(key) for f in derived if f.get(key)), None)

        file = without_extension(original["name"])
        title = str(said("title") or re.sub(r"^.*/", "", file)).strip()
        try:
            number = int(str(said("track") or "").split("/")[0])
        except ValueError:
            number = i + 1
        secs = seconds_of(original.get("length")) or seconds_of(plays.get("length"))
        if not between and BETWEEN.search(title) and secs < 120:
            continue
        out.append((number, file, title))
    out.sort(key=lambda t: (t[0], t[1]))
    return [(f, t) for _, f, t in out]


# What a taper hangs on a title: footnote marks, and a ">" into the next song. A "?" or a "!" is the song's own.
MARKS = re.compile(r"[\s>*+#^%~@$&=\\/|,;:-]+$")
LEADING = re.compile(r"^[\s*+#^%~@$]+")
NUMBERED = re.compile(r"^\d+[\s._-]+(?=\S)")


def by_file(file):
    """A song's name off its file's, "08 Loser" as "Loser": bacon.html's own rule, for a file files_of leaves out.
    One word with a digit in it ("gd77-05-08d1t01") is no song's name."""
    name = NUMBERED.sub("", re.sub(r"^.*/", "", file))
    return "" if re.fullmatch(r"\S*[0-9]\S*", name) else name


# Two songs with one name, and nothing on the tape says which: no cover is said of it. Danny Barnes's Loser, Horning's
# Hideout, 27 June 2004, may be the Dead's or Beck's; whoever knows by ear takes the line out.
UNSURE = {("loser", "dannybarnes")}


def song_key(name):
    """As connectome_card.song_key: lower case, no accents, letters and digits only."""
    plain = "".join(c for c in unicodedata.normalize("NFKD", str(name or "").lower()) if not unicodedata.combining(c))
    return re.sub(r"[\W_]+", "", plain)


def act_key(name):
    """An act's name as two spellings of it agree: "The Grateful Dead" is "Grateful Dead"."""
    return song_key(re.sub(r"^\s*the\s+", "", str(name or ""), flags=re.I))


def covers_by(originals):
    """{a song's name, as song_key has it: (its page's name, whose song it is)} from graph.json's originals. A name two
    pages claim is nobody's: which song it is, a title can't say."""
    out = {}
    for title, (act, *also) in (originals or {}).items():
        for name in {song_key(n) for n in (title, *also)} - {""}:
            out[name] = None if name in out else (title, act)
    return {name: whose for name, whose in out.items() if whose}


def files_of(item, covers=None):
    """{file: the song's name} for a tape's files whose own names don't say it (by_file). An address names a song by
    its file, "archive.org/<item>/TravelinMcCourys2025-09-21-t-08", and the server has nothing else to go on.

    A song whose page says whose it is (covers, of covers_by) has that said after its name, "Loser (Grateful Dead
    cover)", unless the tape is that act's own (Justin, #connectome, 23 Dec 2026, 23:20Z and 23:45Z). It goes by the
    whole title and nothing less: "Scarlet > Fire" and "Lucky Loser" are not Loser."""
    out = {}
    act = act_key(one((item.get("metadata") or {}).get("creator")))
    for file, title in songs_of(item, between=True):
        # "16 Tons" is a name and "15. Loser" a number and one: as written first, then less the number
        keys = [k for k in (song_key(title), song_key(NUMBERED.sub("", LEADING.sub("", title)))) if k in (covers or {})]
        song, whose = covers[keys[0]] if keys else ("", "")
        # its own act by a shorter name or a longer one ("The Dead" of 2003, the Jerry Garcia Band) covers nobody
        own = act in act_key(whose) or act_key(whose) in act
        if whose and act and not own and (song_key(song), act) not in UNSURE:
            out[file] = f"{song} ({whose} cover)"
            continue
        if title == re.sub(r"^.*/", "", file):
            continue                                            # named after its file: the file's name is all there is
        title = MARKS.sub("", LEADING.sub("", title)) or title
        if title != by_file(file):
            out[file] = title
    return out


def one(value):
    return (value[0] if isinstance(value, list) and value else value) or ""


def build(raw, db, graph, names):
    """The index, from the store's raw tapes, its targets and credits, graph.json and names.json."""
    # a tape, or a side of a 78 (connectome_store.from_78), which plays from archive.org as a tape does
    drawn = {row[0] for row in graph.get("music", []) if row and str(row[0]).startswith(("lma:", "78:"))}
    called = {}                                                 # a source's spelling -> the name the wiki uses
    for name, spellings in (names or {}).items():
        for s in spellings:
            called.setdefault(s, name)
    known = {p[0] for p in graph.get("people", []) if p}
    con = sqlite3.connect(db)
    formats = {t: (f or "").split("; ") for t, f in con.execute(
        "SELECT id, formats FROM targets WHERE id LIKE 'lma:%' OR id LIKE '78:%'")}
    cast = {}
    for person, target in con.execute("SELECT DISTINCT person, target FROM credits WHERE target LIKE 'lma:%' OR target LIKE '78:%'"):
        name = called.get(person, person)
        if name in known:
            cast.setdefault(target, set()).add(name)
    con.close()

    tapes, seen = [], set()
    for fn in sorted(glob.glob(os.path.join(raw, "lma", "*", "*.json"))):
        try:
            with open(fn, encoding="utf-8") as f:
                item = json.load(f)
        except (OSError, ValueError):
            continue
        if not isinstance(item, dict):
            continue
        meta = item.get("metadata") or {}
        ident = one(meta.get("identifier")) or os.path.basename(fn)[:-len(".json")]
        collections = meta.get("collection") if isinstance(meta.get("collection"), list) else [meta.get("collection")]
        target = ("78:" if "78rpm" in collections else "lma:") + ident
        if ident in seen or target not in formats:
            continue
        seen.add(ident)
        tier = connectome_graph.tier(target, formats[target])
        if tier < 1 or connectome_graph.STREAM_ONLY in formats[target]:   # archive.org lets nobody have its files
            continue
        songs = songs_of(item)
        if not songs:
            continue
        # A tape nobody known is on has no graph to show and no way to chase to: the search leaves it out (Justin,
        # #connectome, 16 Dec 2026, 05:53Z: "I presume because nobody known is on it - so why is it appearing?").
        if target not in drawn and not cast.get(target):
            continue
        tape = [ident, tier, [t for _, t in songs]]
        if target not in drawn:
            tape += [one(meta.get("creator")), one(meta.get("date"))[:10], one(meta.get("venue")),
                     one(meta.get("coverage")), sorted(cast.get(target, ()))]
        tapes.append(tape)
    return {"built": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "tapes": tapes}


def files(raw, originals=None):
    """Every tape held, {item: files_of}: what a shared link's card calls the song it plays (card-songs.json; Justin,
    #connectome, 23 Dec 2026, 23:20Z). A tape whose files all say their songs is there too, with nothing in it."""
    out, covers = {}, covers_by(originals)
    for fn in sorted(glob.glob(os.path.join(raw, "lma", "*", "*.json"))):
        try:
            with open(fn, encoding="utf-8") as f:
                item = json.load(f)
        except (OSError, ValueError):
            continue
        if isinstance(item, dict):
            out[one((item.get("metadata") or {}).get("identifier")) or os.path.basename(fn)[:-len(".json")]] = files_of(item, covers)
    return out


def write(path, what):
    with open(path + ".part", "w", encoding="utf-8") as f:
        json.dump(what, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(path + ".part", path)


def main(argv):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--raw", required=True, help="the store's raw cache (raw/lma/<collection>/<item>.json)")
    ap.add_argument("--db", required=True, help="the store's connectome.sqlite")
    ap.add_argument("--graph", required=True, help="graph.json, as built")
    ap.add_argument("--names", required=True, help="names.json, as built")
    ap.add_argument("--out", required=True)
    ap.add_argument("--files", help="card-songs.json, the songs by their files' names, for a shared link's card")
    a = ap.parse_args(argv)
    with open(a.graph, encoding="utf-8") as f:
        graph = json.load(f)
    with open(a.names, encoding="utf-8") as f:
        names = json.load(f)
    index = build(a.raw, a.db, graph, names)
    write(a.out, index)
    if a.files:
        write(a.files, files(a.raw, graph.get("originals")))
    songs = sum(len(t[2]) for t in index["tapes"])
    print(f"Songs: {songs} songs on {len(index['tapes'])} tapes, {os.path.getsize(a.out)} bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
