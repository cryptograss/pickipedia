#!/usr/bin/env python3
"""
A track's ensemble, copied dumbly from arthel to its Release:<cid>/Metadata page.

Justin, #rabbithole, 18 Dec 2026, 23:03Z: "Yes by all means run the ensemble lists, just not the actual track
metadata (ie, who's soloing). But if you have a dumb tool to get ensemble metadata from arthel, that's fine."

So this copies one thing, `ensemble:`, from arthel's song file (src/data/songs_and_tunes/<slug>.yaml,
studio_versions.0.<record>.ensemble) and touches nothing else on the page: not the timeline, not who solos, not the
state. It fills only an ensemble the page leaves empty (`ensemble: {}` or none); one a person has written is never
overwritten, only set beside arthel's and the differences listed for a person.

    python3 arthel_ensemble.py ARTHEL_DIR RECORD SLUG=CID ...            the report, and each page as it would become
    python3 arthel_ensemble.py ARTHEL_DIR RECORD SLUG=CID ... --write    and fill the empty ones

    ARTHEL_DIR   a checkout of arthel (its production branch is the record)
    RECORD       the key under studio_versions.0 (4masks)
    SLUG=CID     a song file's name and its track's Release CID (moon-factory=QmdvL8HK...)

Release pages are protected (release-edit), and no emergent has the right, so --write runs as whoever holds it:
PICKIPEDIA_USER and PICKIPEDIA_PASSWORD, a bot password (Special:BotPasswords) with the release-edit grant.
"""
import json
import os
import sys
from http.cookiejar import CookieJar
from pathlib import Path
from urllib.parse import quote, urlencode
from urllib.request import HTTPCookieProcessor, Request, build_opener

import yaml

WIKI = "https://pickipedia.xyz"
UA = "PickiPedia-arthel-ensemble/1.0"


def arthel_ensemble(arthel_dir, slug, record):
    """{name: [instruments]} as arthel's song file has it for that record; None where it has none."""
    path = Path(arthel_dir) / "src" / "data" / "songs_and_tunes" / f"{slug}.yaml"
    if not path.is_file():
        return None
    song = yaml.safe_load(path.read_text()) or {}
    versions = (song.get("studio_versions") or {}).get(0) or (song.get("studio_versions") or {}).get("0") or {}
    ens = (versions.get(record) or {}).get("ensemble")
    if not isinstance(ens, dict) or not ens:
        return None
    return {str(n): [str(i) for i in (r if isinstance(r, list) else [r]) if i] for n, r in ens.items()}


def page_ensemble(text):
    """{name: [instruments]} from a Metadata page's YAML; {} where it says none."""
    meta = yaml.safe_load(text or "") or {}
    ens = meta.get("ensemble") if isinstance(meta, dict) else None
    if not isinstance(ens, dict):
        return {}
    return {str(n): [str(i) for i in (r if isinstance(r, list) else [r]) if i] for n, r in ens.items()}


def differences(arthel, wiki):
    """What differs, as lines for a person: who is on one side only, and whose instruments differ."""
    out = []
    for name in arthel:
        if name not in wiki:
            out.append(f"only in arthel: {name} {arthel[name]}")
    for name in wiki:
        if name not in arthel:
            out.append(f"only on the wiki: {name} {wiki[name]}")
    for name in arthel:
        if name in wiki and arthel[name] != wiki[name]:
            out.append(f"{name}: arthel {arthel[name]}, wiki {wiki[name]}")
    return out


def block(ensemble):
    """The ensemble as the page's YAML writes it: one flow list a person."""
    return "ensemble:\n" + "".join(f"  {json.dumps(n)}: [{', '.join(json.dumps(i) for i in r)}]\n"
                                   for n, r in ensemble.items())


def filled(text, ensemble):
    """The page with its empty ensemble filled, every other byte as it was; None where the ensemble isn't empty."""
    if page_ensemble(text):
        return None
    lines = text.split("\n")
    at = [i for i, line in enumerate(lines) if line.rstrip() in ("ensemble: {}", "ensemble:", "ensemble: null")]
    if len(at) > 1:
        return None
    new = block(ensemble).rstrip("\n").split("\n")
    out = lines[:at[0]] + new + lines[at[0] + 1:] if at else lines + new
    result = "\n".join(out)
    assert page_ensemble(result) == ensemble
    meta_before, meta_after = yaml.safe_load(text) or {}, yaml.safe_load(result)
    meta_before.pop("ensemble", None), meta_after.pop("ensemble", None)
    assert meta_before == meta_after, "something besides the ensemble changed"
    return result


class Wiki:
    def __init__(self, base=WIKI):
        self.base, self.http = base, build_opener(HTTPCookieProcessor(CookieJar()))

    def api(self, post=None, **params):
        params.update(format="json", formatversion="2")
        data = urlencode(post).encode() if post is not None else None
        req = Request(f"{self.base}/api.php?{urlencode(params)}", data=data, headers={"User-Agent": UA})
        return json.loads(self.http.open(req, timeout=30).read())

    def raw(self, title):
        req = Request(f"{self.base}/index.php?action=raw&title={quote(title.replace(' ', '_'))}",
                      headers={"User-Agent": UA})
        return self.http.open(req, timeout=30).read().decode("utf-8")

    def login(self, user, password):
        token = self.api(action="query", meta="tokens", type="login")["query"]["tokens"]["logintoken"]
        r = self.api(post={"lgname": user, "lgpassword": password, "lgtoken": token}, action="login")
        if r.get("login", {}).get("result") != "Success":
            sys.exit(f"login refused: {r.get('login', {}).get('reason', r)}")

    def edit(self, title, text, summary):
        token = self.api(action="query", meta="tokens")["query"]["tokens"]["csrftoken"]
        r = self.api(post={"title": title, "text": text, "summary": summary, "token": token, "nocreate": "1"},
                     action="edit")
        if r.get("edit", {}).get("result") != "Success":
            sys.exit(f"{title}: edit refused: {r}")
        return r["edit"].get("newrevid")


def main(argv):
    write = "--write" in argv
    args = [a for a in argv if a != "--write"]
    if len(args) < 3 or not all("=" in a for a in args[2:]):
        sys.exit(__doc__)
    arthel_dir, record, pairs = args[0], args[1], [a.split("=", 1) for a in args[2:]]
    wiki = Wiki()
    if write:
        user, password = os.environ.get("PICKIPEDIA_USER"), os.environ.get("PICKIPEDIA_PASSWORD")
        if not (user and password):
            sys.exit("--write needs PICKIPEDIA_USER and PICKIPEDIA_PASSWORD (a bot password with release-edit)")
        wiki.login(user, password)
    for slug, cid in pairs:
        title = f"Release:{cid}/Metadata"
        theirs = arthel_ensemble(arthel_dir, slug, record)
        if theirs is None:
            print(f"== {slug}: arthel has no {record} ensemble; left for a person\n")
            continue
        text = wiki.raw(title)
        ours = page_ensemble(text)
        if ours:
            diff = differences(theirs, ours)
            print(f"== {slug} ({title}): the page has its own ensemble, left as it is.")
            print("\n".join("   " + d for d in diff) if diff else "   the same as arthel's")
            print()
            continue
        new = filled(text, theirs)
        if new is None:
            print(f"== {slug}: the page's ensemble line is not one this tool can find alone; left for a person\n")
            continue
        print(f"== {slug} ({title}): empty; arthel names {len(theirs)}.")
        if write:
            rev = wiki.edit(title, new, f"ensemble copied from arthel src/data/songs_and_tunes/{slug}.yaml, "
                                        f"studio_versions.0.{record}.ensemble (tools/arthel_ensemble.py)")
            print(f"   written, revision {rev}\n")
        else:
            print(new + "\n")


if __name__ == "__main__":
    main(sys.argv[1:])
