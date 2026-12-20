#!/usr/bin/env python3
"""
How the sources spell a picker, said on the picker's talk page (Artificial Dumb).

Justin, #connectome, 20 Dec 2026, 11:47Z: "it makes sense to maintain a section in the picker's talk page about
spellings, where we parse what we believe to be mis-spellings and pickers with similar names from one another";
12:03Z, of blu's plan for it: "Yeah, go." It takes the place of spellings.html, a page the build wrote beside the
graph (Justin, #connectome, 17 Dec 2026), so there is one place to look.

Each build, for each picker with a page, the build works out two things and writes them in a section of the page's
talk page, "== Spellings ==", between two marks:

  - Joined: every other spelling the bacon graphs already draw as this picker, and how it came to be joined: a
    redirect to the page, an also_spelled= on it, or a line of tools/connectome_same_names.txt. For each, its
    tapes and records, and which of them share nobody with the picker's other music: a tape like that may be
    another person of that name (Justin, #connectome, 19 Dec 2026, 21:32Z: "that's fine", of joining David
    Mansfield to David Mansfield III by a redirect and flagging a tape whose David Mansfield shares nobody with
    III's company). That is the company check.
  - May be the same picker: names the tapes may spell this picker by, as spellings.html gave them (close letters,
    on one act's tapes, never on one stage together), with the bandmates the two have in common.

Nothing written there joins or parts anyone. A person decides, where the verification gate reads it: a redirect to
the page, {{MusicianInfo|also_spelled=}} on it, or a line of the same-names list. A talk page is outside the gate,
so the build never reads one. Where a section has something for a person to decide, it puts its page in
Category:Spellings to look at.

A section is written only where its words change, ten a run at the most (MOST), and not at all past the first
refusal of a run for coming too fast (connectome_walk.the_wiki_is_full). It is saved against the revision it was
read at, so a person's edit meanwhile is never written over. Everything else on the talk page, and anything a
person writes under the section, outside its marks, stays as it is. Its login is the walk's
(CONNECTOME_WALK_BOT_USER, CONNECTOME_WALK_BOT_PASSWORD); without one it says what it would write and writes nothing.

    python3 connectome_spellings.py --credits STORE/credits.jsonl --names OUT/names.json --graph OUT/graph.json \\
        --cache CACHE [--same-names connectome_same_names.txt] [--most 10] [--dry]

Standard library only, as the build's image is bare.
"""
import argparse
import hashlib
import json
import os
import sys
import time
import urllib.parse

import connectome_store
import connectome_walk

STATE = "spellings_talk.json"                  # in the cache: what each talk page was last given, and when
CATEGORY = "Spellings to look at"
MARK, END = "<!-- spellings -->", "<!-- /spellings -->"
HEADING = "Spellings"
MOST = 10                                      # sections written in one run at the most: the wiki's own limit is a minute's
SHOWN = 3                                      # a spelling's music named, the rest counted
FLAGGED = 10                                   # music sharing nobody named, at the most
BANDMATES = 6                                  # bandmates in common named, at the most
SUMMARY = "Connectome (Artificial Dumb): how the sources spell this picker"
ON_A_STAGE = connectome_store.ON_A_STAGE
SEATED = connectome_store.SEATED


def read_credits(path):
    with open(path) as f:
        return [json.loads(line) for line in f if line.strip()]


def graph_names(names):
    """names.json ({graph name: [the store's names for it]}) the other way round: store name -> graph name."""
    back = {}
    for g, ns in names.items():
        for n in ns:
            back.setdefault(n, g)
    return back


def pickers_of(graph):
    """The graph's pickers: graph.json's people. A band a source credited as a person is not among them (the card's
    build takes it out: Cryptograss:Bacon graphs/Bands), and is nobody's bandmate here."""
    return {p[0] for p in graph.get("people", [])}


def pages_of(graph):
    """The graph's names that are a page of the wiki: graph.json's people, [name, 1 where it has a page, ...]."""
    return {p[0] for p in graph.get("people", []) if len(p) > 1 and p[1]}


def how_joined(g, written, row):
    """How a spelling came to be drawn as picker g: 'own' (it is g), 'letters' (the same letters: only case or marks
    differ), 'told apart' (the same-names list made g of it), 'also spelled' (g's page gives it), or 'redirect'."""
    if written == g:
        return "own"
    if connectome_store.plain(written) == connectome_store.plain(g):
        return "letters"
    if "as_written" in row:
        return "told apart" if g.startswith(written + " (") and g.endswith(")") else "also spelled"
    return "redirect"


def gather(rows, back, pickers=None):
    """From the store's credits: {graph name: {spelling: {"how", "music": {target id: target}}}} for what puts a
    picker in the music (SEATED), and {target id: {graph names on it}}; of the graph's pickers only, where given."""
    of, on = {}, {}
    for r in rows:
        if r.get("scope") not in SEATED:
            continue
        s = r["person"]
        g = back.get(s, s)
        if pickers is not None and g not in pickers:
            continue
        w = r.get("as_written", s)
        t = r["target"]
        sp = of.setdefault(g, {}).setdefault(w, {"how": how_joined(g, w, r), "music": {}})
        sp["music"][t["id"]] = t
        on.setdefault(t["id"], set()).add(g)
    return of, on


def company(g, spellings, on, leave=None):
    """Who picker g is on music with, by every spelling but `leave`: {name: on how many pieces together}."""
    out = {}
    for w, sp in spellings.items():
        if w == leave:
            continue
        for t in sp["music"]:
            for x in on.get(t, ()):
                if x != g:
                    out[x] = out.get(x, 0) + 1
    return out


def apart(g, spellings, on):
    """The company check: the pieces of picker g's music that stand apart from the rest. Two pieces hang together
    where someone besides g is on both; the biggest such cluster is g, and a piece outside it, with nobody on it who
    is on any piece of that cluster, may be another person of the name. A cluster, not each piece alone: three tapes of
    some other Corey Walker's band would vouch for each other, but not for the Cory Walker of the rest. A piece that
    names nobody but g says nothing either way, and is never apart (a tape whose notes name the one picker: 83 of Sam
    Grisman's 250 on 20 Dec 2026)."""
    pieces = sorted({t for sp in spellings.values() for t in sp["music"] if on.get(t, set()) - {g}})
    up = {t: t for t in pieces}

    def top(t):
        while up[t] != t:
            up[t] = up[up[t]]
            t = up[t]
        return t
    first = {}
    for t in pieces:
        for x in sorted(on.get(t, set()) - {g}):
            if x in first:
                up[top(t)] = top(first[x])
            else:
                first[x] = t
    size = {}
    for t in pieces:
        size[top(t)] = size.get(top(t), 0) + 1
    if not size:
        return set()
    main = min(size, key=lambda r: (-size[r], r))
    return {t for t in pieces if top(t) != main}


def lookalikes(rows, back, pickers=None):
    """The groups of graph names the tapes may spell one picker by (connectome_store.candidate_groups, over the
    graph's names, so what is joined already is one name and no question); of the graph's pickers only, where given."""
    seen = []
    for r in rows:
        if r.get("source_kind") == "LMA" and r.get("scope") in ON_A_STAGE:
            s = r["person"]
            g = back.get(s, s)
            if pickers is None or g in pickers:
                seen.append((g, r["target"]["id"], r["target"].get("artist") or ""))
    return connectome_store.candidate_groups(seen)


def music_link(t):
    """A piece of music as wikitext: its title, and its date where it has one, linked to where its credit was read.
    Every word a source gave is made inert (connectome_walk.plain)."""
    kind, _, ident = t["id"].partition(":")
    title, date = t.get("title") or ident, t.get("date") or ""
    say = connectome_walk.plain(title) + (f" ({connectome_walk.plain(date)})" if date and date not in title else "")
    url = {"lma": "https://archive.org/details/", "discogs": "https://www.discogs.com/release/",
           "mb": "https://musicbrainz.org/release/"}.get(kind)
    return f"[{url}{urllib.parse.quote(ident, safe='')} {say}]" if url and ident else say


def some(targets, n=SHOWN):
    ts = sorted(targets.values(), key=lambda t: (t.get("date") or "", t["id"]))
    return ", ".join(music_link(t) for t in ts[:n]) + (f" and {len(ts) - n} more" if len(ts) > n else "")


def count(n, word):
    return f"{n} {word}" + ("" if n == 1 else "s")


HOW = {"redirect": "a redirect to this page", "also spelled": "the page's also_spelled=",
       "told apart": "the same-names list, which tells this picker apart from others of the name",
       "letters": "the same letters, in another case or with other marks"}


def section(g, spellings, on, alike):
    """The section's words for picker g, between its marks; and whether it has a question for a person. None where
    there is nothing to say: one spelling and no look-alike."""
    lines, ask = [], False
    joined = sorted((w for w in spellings if spellings[w]["how"] != "own"), key=lambda w: (-len(spellings[w]["music"]), w))
    if joined:
        lines.append("'''Joined.''' The bacon graphs draw these spellings as this picker:")
        off = apart(g, spellings, on)
        for w in joined:
            sp = spellings[w]
            alone = {t: d for t, d in sp["music"].items() if t in off}
            line = f"* {connectome_walk.plain(w)}, by {HOW[sp['how']]}: {count(len(sp['music']), 'piece')} of music ({some(sp['music'])})"
            if sp["how"] == "told apart":
                lines.append(line + ".")
                continue
            if not alone:
                line += "; every one shares someone with the rest of this picker's music."
            else:
                ask = True
                line += (f"; '''{len(alone)} share" + ("s" if len(alone) == 1 else "") + " nobody with the rest of this "
                         f"picker's music''', and may be another {connectome_walk.plain(w)}: {some(alone, FLAGGED)}.")
            lines.append(line)
    if alike:
        ask = True
        lines.append("'''May be the same picker.''' The tapes may spell this picker so: close letters, on one act's tapes, "
                     "never on one stage together.")
        mine = company(g, spellings, on)
        for h, h_spellings in alike:
            theirs = company(h, h_spellings, on)
            both = sorted(set(mine) & set(theirs), key=lambda x: (-(mine[x] + theirs[x]), x))
            tapes = {t: d for sp in h_spellings.values() for t, d in sp["music"].items()}
            line = f"* [[{connectome_walk.plain(h)}]]: {count(len(tapes), 'piece')} of music ({some(tapes)}); "
            line += (f"{count(len(both), 'bandmate')} in common: " + ", ".join(connectome_walk.plain(x) for x in both[:BANDMATES])
                     + (f" and {len(both) - BANDMATES} more" if len(both) > BANDMATES else "") + "." if both else "no bandmate in common.")
            lines.append(line)
    if not lines:
        return None, False
    head = [f"What the sources call [[:{g}]], as the bacon graphs' build reads them, written by the "
            "[[PickiPedia:Artificial Dumb|Artificial Dumb]] (<code>tools/connectome_spellings.py</code>) and rewritten "
            "whenever they change. Nothing here joins or parts anyone. A redirect to the page, or "
            "<code><nowiki>{{MusicianInfo|also_spelled=…}}</nowiki></code> on it, joins a spelling to this picker; a line "
            "in <code>tools/connectome_same_names.txt</code> tells two pickers of one name apart. Anything written below "
            "the second mark stays."]
    return "\n".join(head + lines + ([f"[[Category:{CATEGORY}]]"] if ask else [])), ask


NOTHING = ("Nothing to say any more: every spelling the sources give is this picker's own. Written by the "
           "[[PickiPedia:Artificial Dumb|Artificial Dumb]] (<code>tools/connectome_spellings.py</code>).")


def sections(rows, names, graph):
    """{page title: (its section's words, whether it asks something of a person)} for every picker that has something
    to say: one with a page, and one without whose name the tapes may spell another by."""
    back = graph_names(names)
    pickers = pickers_of(graph)
    of, on = gather(rows, back, pickers)
    pages = pages_of(graph)
    # A group of look-alikes goes on the talk page of each of them with a page; where none has one (most, on 20 Dec
    # 2026: 52 of 58), on that of the most-taped, made before its page is: the question is the picker's either way,
    # and Category:Spellings to look at lists it with the rest.
    alike = {}
    for group in lookalikes(rows, back, pickers):
        members = [n for n, _ in group]
        for g in [n for n in members if n in pages] or members[:1]:
            alike[g] = [(h, of.get(h, {})) for h in members if h != g]
    out = {}
    for g in sorted(pages | set(alike)):
        words, ask = section(g, of.get(g, {}), on, alike.get(g, []))
        if words:
            out[g] = (words, ask)
    return out


def with_section(text, words):
    """The talk page's text with the section's words between its marks: in place where the marks are, else a new
    section at the end. None where it says that already."""
    body = f"{MARK}\n{words}\n{END}"
    text = text or ""
    a, b = text.find(MARK), text.find(END)
    if a >= 0 and b > a:
        new = text[:a] + body + text[b + len(END):]
    else:
        new = text.rstrip("\n") + ("\n\n" if text.strip() else "") + f"== {HEADING} ==\n{body}\n"
    return None if new == text else new


def digest(words):
    return hashlib.sha256(words.encode()).hexdigest()[:16]


def run(found, state, write, stamp, most=MOST, now=None):
    """Write each section whose words have changed since the state says they were written; where a page had one and
    now has nothing, say so once (NOTHING). `write(title, words)` saves one, or raises. Returns (written, waiting,
    report lines); the state is changed in place."""
    now = now or stamp()
    want = {t: w for t, (w, _) in found.items()}
    for t in state:
        if t not in want and state[t].get("sha") and state[t].get("sha") != digest(NOTHING):
            want[t] = NOTHING
    due = [t for t in sorted(want) if state.get(t, {}).get("sha") != digest(want[t])
           and not connectome_walk.too_soon(state.get(t, {}).get("wanted"), now)]
    written, report = 0, []
    for t in due[:most]:
        try:
            rev = write(t, want[t])
            state[t] = {"sha": digest(want[t]), "rev": rev, "at": stamp()}
            written += 1
            report.append(f"{t}: written" + (f" (revision {rev})" if rev else " (it said so already)"))
        except Exception as e:
            state.setdefault(t, {})["wanted"] = {"note": str(e)[:120], "tried": stamp()}
            report.append(f"{t}: not written ({str(e)[:120]})")
    return written, len(due) - written, report


def talk_writer(editor, sleep=time.sleep):
    """write(title, words) for run(): the picker's talk page, read and saved against the revision it was read at
    (the editor's .rewrite), made where it doesn't exist yet."""
    def write(title, words):
        return editor.rewrite("Talk:" + title, lambda text: with_section(text, words), SUMMARY)
    return write


def main(argv):
    ap = argparse.ArgumentParser(description="Say on each picker's talk page how the sources spell them (Artificial Dumb).")
    ap.add_argument("--credits", required=True, help="the store's credits.jsonl")
    ap.add_argument("--names", required=True, help="the build's names.json: each graph name and the store's names for it")
    ap.add_argument("--graph", required=True, help="the build's graph.json: which names have a page")
    ap.add_argument("--cache", required=True, help="the connectome cache: spellings_talk.json goes here")
    ap.add_argument("--wiki", default="https://pickipedia.xyz/")
    ap.add_argument("--most", type=int, default=MOST, help="sections written in one run at the most")
    ap.add_argument("--dry", action="store_true", help="write nothing to the wiki, login or not: say what would be written")
    args = ap.parse_args(argv[1:])
    rows = read_credits(args.credits)
    found = sections(rows, json.load(open(args.names)), json.load(open(args.graph)))
    path = os.path.join(args.cache, STATE)
    state = json.load(open(path)) if os.path.exists(path) else {}
    asks = sum(1 for _, a in found.values() if a)
    bare = len(set(found) - pages_of(json.load(open(args.graph))))
    print(f"Spellings: {len(found)} pickers have something to say ({bare} of them with no page yet), {asks} of them a question for a person")
    user, password = os.environ.get(connectome_walk.BOT_USER, ""), os.environ.get(connectome_walk.BOT_PASSWORD, "")
    if args.dry or not (user and password):
        due = [t for t in sorted(found) if state.get(t, {}).get("sha") != digest(found[t][0])]
        print(f"Spellings: {'a dry run' if args.dry else 'no login'}; {len(due)} talk pages would be written" +
              "".join(f"\n  {t}" for t in due[:20]) + (f"\n  and {len(due) - 20} more" if len(due) > 20 else ""))
        return 0
    full = {"now": False}
    write = connectome_walk.the_wiki_is_full(talk_writer(connectome_walk.wiki_editor(args.wiki, user, password)), full)
    written, waiting, report = run(found, state, write, connectome_walk.now_iso, args.most)
    with open(path + ".part", "w") as f:
        json.dump(state, f, ensure_ascii=False, sort_keys=True, indent=1)
    os.replace(path + ".part", path)
    print(f"Spellings: {written} talk pages written" + (f"; {waiting} waiting for the next run" if waiting else "")
          + "".join("\n  " + r for r in report))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
