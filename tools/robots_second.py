#!/usr/bin/env python3
"""
A second reading of robots.txt, and a guard that runs a Dumb behind it.

The Scene Dumb asks a site's robots.txt before anything else there, and takes no for an answer. On 18 Dec
2026 it was found asking for seven addresses their sites disallow all the same: it asked Python's
own robots.txt parser, which reads "*" and "$" in a rule as plain characters and keeps only the first group
for everyone (re, #jams-and-events). The Scene Dumb now reads robots.txt itself (scene_dumb.Robots), as
RFC 9309 says to. This file reads it again, with none of that code, so that the two readings can be held
against each other:

  - In the tests (test_robots_second.py) the two readings are laid over the same files and the same
    addresses, written and drawn at random, and must agree.
  - In a rehearsal, `rehearse` runs a Dumb's own commands behind a guard that reads each site's robots.txt
    this second way. A request it says no to is not sent: it is written down, and the rehearsal ends red.
    So is a redirect the Dumb would follow to an address its host disallows. A page asked for before its
    host's robots.txt is written down too (from an empty cache, that is a Dumb that did not ask first).
    Our own wiki (pickipedia.xyz, whose robots.txt fences off api.php for crawlers) and a POST (the chain's
    RPC: a call, not a page) are let through unheld, and written down as such.

Any Dumb can be rehearsed behind it, not only one that reads robots.txt itself: one that never asks shows as
every host it touched written down as "read by the guard". Of the Dumbs in this directory on 19 Dec 2026, the
Scene Dumb and bandcamp_harvest.py speak of robots.txt; the connectome walk, album_art.py, folkways.py and
connectome_store.py's fetch do not (most of what they ask for is an API or a file). A Dumb is held to the guard
only where it asks through urllib.request; a request made some other way (curl in a subprocess) is not seen.

What this reading takes from RFC 9309, section by section:
  2.2.1  A group is one or more User-agent lines and the Allow and Disallow lines after them; nothing else
         (a blank line, a Sitemap, a Crawl-delay) ends one. Every group that names the Dumb is read as one;
         where none does, every group for "*" is. A name is compared in lower case with its hyphens and
         underscores taken out, the way "Scene_Dumb" and "scene-dumb" are one name.
  2.2.2  A rule meets an address from the address's first character, path and query as written. "%XX" for
         a letter, a digit, "-", ".", "_" or "~" is that character; any other "%XX" is kept, in capitals;
         what is not printable ASCII is its UTF-8 octets, written "%XX". /robots.txt is always allowed.
  2.2.3  In a rule, "*" is any run of characters and a "$" at its end is the end of the address. In an
         address, a "*" or a "$" is itself, written "%2A" or "%24".
         Of the rules that meet an address, the one with the most octets decides, and Allow wins a tie.
  2.3.1  A robots.txt that is there is read (2.3.1.1). After a 5xx, or no answer at all, nothing of that host
         is allowed (2.3.1.4). After any 4xx, RFC 9309 lets a crawler read everything (2.3.1.3).

Where this reading is stricter than RFC 9309, as the Scene Dumb is (magent caught the credit, 19 Dec 2026):
  - A 401 or a 403 for robots.txt is a no to everything. That is the 1996 draft's rule (draft-koster-robots-00,
    3.1: "a robot should regard access to the site completely restricted"), not the RFC's.
  - A 408 or a 429 is a temporary failure, and is taken as a 5xx is until the file can be had. The same
    draft's 3.1 says to "defer visits" after one; the RFC counts both among the 4xx that allow everything.

The matching makes each rule a regular expression whose stars are atomic, so a rule of sixty stars cannot
stall it. Python 3.11 or later, for the atomic groups. Standard library only, like the rest of this directory.

    robots_second.py check FILE URL...         what this reading says of each address, by a robots.txt file
    robots_second.py rehearse --runs 7 --gap 300 --log rehearsal.json --names scenedumb \\
        --each "scene_dumb.py fetch --cache C --budget 25" --each "scene_dumb.py build --cache C --out O"
"""

import argparse
import io
import json
import re
import runpy
import shlex
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.response
from pathlib import Path

UNRESERVED = frozenset("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
PERCENT = re.compile(r"%([0-9A-Fa-f]{2})")
OWN_HOSTS = ("pickipedia.xyz",)     # our own wiki: a Dumb's reading of its API is not crawling


def name(value):
    """A User-agent line's name, or a Dumb's, as compared (2.2.1)."""
    return "*" if value.strip() == "*" else re.sub(r"[^a-z]", "", value.lower())


def names_of(user_agent):
    """The names a site may write for a Dumb, from what it sends: its first product token, and its whole name."""
    product = user_agent.split("/", 1)[0]
    first = re.split(r"[\s/]", user_agent.strip(), maxsplit=1)[0]
    return {n for n in (name(first), name(product)) if n and n != "*"}


def octets(text, address):
    """A path or a rule's piece, as RFC 9309 compares them (2.2.2, 2.2.3)."""
    def letter(match):
        value = chr(int(match.group(1), 16))
        return value if value in UNRESERVED else "%" + match.group(1).upper()
    text = PERCENT.sub(letter, text)
    out = []
    for ch in text:
        code = ord(ch)
        if code > 0x7E or code <= 0x20:
            out.append("".join("%%%02X" % b for b in ch.encode("utf-8", errors="replace")))
        elif address and ch in "*$":
            out.append("%%%02X" % code)
        else:
            out.append(ch)
    return "".join(out)


def address_path(url):
    """The part of an address a rule is laid against: its path and its query, with the "?" where there is one."""
    url = url.split("#", 1)[0]
    parts = urllib.parse.urlsplit(url)
    path = parts.path or "/"
    if "?" in url[len(parts.scheme) + 3 + len(parts.netloc):]:
        path += "?" + parts.query
    return octets(path, address=True)


def compile_rule(pattern):
    """A rule's path as a regular expression: (the expression, its octets). Each star is an atomic leftmost
    search for the piece after it, so the expression never backtracks into one."""
    if not pattern.startswith(("/", "*")):
        pattern = "/" + pattern
    end = pattern.endswith("$")
    pieces = [octets(piece, address=True) for piece in (pattern[:-1] if end else pattern).split("*")]
    expression = re.escape(pieces[0])
    middle, last = pieces[1:-1], pieces[-1] if len(pieces) > 1 else None
    for piece in middle:
        expression += "(?>.*?%s)" % re.escape(piece)
    if last is not None:
        expression += (".*%s" if end else "(?>.*?%s)") % re.escape(last)
    if end:
        expression += r"\Z"
    return re.compile(expression, re.S), len("*".join(pieces)) + end


class Reading:
    """One site's robots.txt, read the second way, for the names given."""

    def __init__(self, text, names):
        self.everything = None          # True: all allowed; False: none (refused, unread); None: read the rules
        groups, group, ruled = [], None, False
        for line in re.split(r"\r\n|\n|\r", text.lstrip("﻿")):
            line = line.split("#", 1)[0]
            if ":" not in line:
                continue
            key, value = (part.strip() for part in line.split(":", 1))
            key = key.lower()
            if key == "user-agent":
                if group is None or ruled:
                    group, ruled = (set(), []), False
                    groups.append(group)
                group[0].add(name(value))
            elif key in ("allow", "disallow") and group is not None:
                ruled = True
                if value:
                    group[1].append((key == "allow", value))
        wanted = set(names)
        named = [g for g in groups if g[0] & wanted]
        chosen = named or [g for g in groups if "*" in g[0]]
        self.rules = [(allow,) + compile_rule(path) for g in chosen for allow, path in g[1]]

    @classmethod
    def of_status(cls, status, text, names):
        """A reading of what a host answered for its robots.txt: RFC 9309 2.3.1, stricter for 401, 403, 408
        and 429 (the module's docstring says how, and where that comes from)."""
        reading = cls(text if status is not None and 200 <= status < 300 else "", names)
        if status is None or status in (408, 429) or status >= 500 or status in (401, 403):
            reading.everything = False
        elif not 200 <= status < 300:
            reading.everything = True
        return reading

    def allows(self, url):
        path = address_path(url)
        if urllib.parse.urlsplit(url).path == "/robots.txt":
            return True
        if self.everything is not None:
            return self.everything
        best = None
        for allow, expression, length in self.rules:
            if expression.match(path) and (best is None or (length, allow) > best):
                best = (length, allow)
        return best is None or best[1]


# -- the guard ------------------------------------------------------------------------------------------------

class Guard:
    """
    Every request a Dumb makes through urllib, held against the second reading before it is sent, and every
    redirect before it is followed. What the reading says no to is not sent: the Dumb is told 403. The
    robots.txt the Dumb asks for is kept as it comes; a host whose robots.txt the Dumb has not asked for is
    read by the guard itself, and that is written down (from an empty cache it means a page went first).
    """

    def __init__(self, names=(), own=OWN_HOSTS):
        self.extra, self.own = {name(n) for n in names}, set(own)
        self.copies = {}            # origin -> (status, text)
        self.events = []
        self.run = 0
        self._open = self._redirect = None

    def _names(self, req):
        return self.extra | names_of(req.get_header("User-agent") or "")

    def _event(self, kind, url, verdict, why=""):
        self.events.append({"run": self.run, "kind": kind, "url": url, "verdict": verdict, "why": why})

    def _reading(self, opener, req, origin):
        if origin not in self.copies:
            self._event("robots", origin + "/robots.txt", "read by the guard", "the Dumb had not asked for it")
            ask = urllib.request.Request(origin + "/robots.txt",
                                         headers={"User-Agent": req.get_header("User-agent") or "robots_second"})
            try:
                with self._open(urllib.request.build_opener(), ask, None, 30) as response:
                    self.copies[origin] = (response.status, response.read(600000).decode("utf-8", "replace"))
            except urllib.error.HTTPError as error:
                self.copies[origin] = (error.code, "")
            except Exception:
                self.copies[origin] = (None, "")
        status, text = self.copies[origin]
        return Reading.of_status(status, text, self._names(req))

    def install(self):
        guard = self
        self._open = original_open = urllib.request.OpenerDirector.open
        self._redirect = original_redirect = urllib.request.HTTPRedirectHandler.redirect_request

        def open(opener, fullurl, data=None, timeout=30):
            req = fullurl if isinstance(fullurl, urllib.request.Request) else urllib.request.Request(fullurl, data)
            url = req.full_url
            parts = urllib.parse.urlsplit(url)
            origin = parts.scheme + "://" + parts.netloc
            if parts.hostname in guard.own:
                guard._event("own", url, "sent")
                return original_open(opener, req, data, timeout)
            if req.data is not None or data is not None:
                # A POST is a call to an interface (the chain's RPC), not a page fetched: robots.txt is for
                # crawling. It is written down all the same.
                guard._event("call", url, "sent", "a POST, not held against robots.txt")
                return original_open(opener, req, data, timeout)
            if parts.path == "/robots.txt":
                try:
                    response = original_open(opener, req, data, timeout)
                except urllib.error.HTTPError as error:
                    guard.copies[origin] = (error.code, "")
                    guard._event("robots", url, "sent", "HTTP %d" % error.code)
                    raise
                body = response.read()
                guard.copies[origin] = (response.status, body.decode("utf-8", "replace"))
                guard._event("robots", url, "sent", "HTTP %d" % response.status)
                return urllib.response.addinfourl(io.BytesIO(body), response.headers, response.geturl(), response.status)
            if not guard._reading(opener, req, origin).allows(url):
                guard._event("page", url, "stopped", "its host's robots.txt says no")
                raise urllib.error.HTTPError(url, 403, "stopped by robots_second: robots.txt says no", {}, None)
            guard._event("page", url, "sent")
            return original_open(opener, req, data, timeout)

        def redirect_request(handler, req, fp, code, msg, headers, newurl):
            new = urllib.parse.urlsplit(newurl)
            if new.hostname not in guard.own and urllib.parse.urlsplit(req.full_url).path != "/robots.txt" \
                    and new.path != "/robots.txt":
                origin = new.scheme + "://" + new.netloc
                if not guard._reading(None, req, origin).allows(newurl):
                    guard._event("hop", newurl, "stopped", "from %s; its host's robots.txt says no" % req.full_url)
                    raise urllib.error.HTTPError(newurl, 403, "stopped by robots_second at a redirect", headers, fp)
                guard._event("hop", newurl, "followed", "from %s" % req.full_url)
            return original_redirect(handler, req, fp, code, msg, headers, newurl)

        urllib.request.OpenerDirector.open = open
        urllib.request.HTTPRedirectHandler.redirect_request = redirect_request
        return self

    def remove(self):
        if self._open:
            urllib.request.OpenerDirector.open = self._open
            urllib.request.HTTPRedirectHandler.redirect_request = self._redirect

    def summary(self):
        stopped = [e for e in self.events if e["verdict"] == "stopped"]
        early = [e for e in self.events if e["verdict"] == "read by the guard"]
        sent = [e for e in self.events if e["verdict"] in ("sent", "followed")]
        return stopped, early, sent


def rehearse(commands, runs, gap, names, log_path, here):
    guard = Guard(names).install()
    try:
        for run in range(1, runs + 1):
            guard.run, began = run, time.time()
            for command in commands:
                argv = shlex.split(command)
                script = Path(argv[0]) if Path(argv[0]).is_absolute() else here / argv[0]
                saved = sys.argv
                sys.argv = [str(script)] + argv[1:]
                try:
                    runpy.run_path(str(script), run_name="__main__")
                except SystemExit:
                    pass
                finally:
                    sys.argv = saved
            stopped, early, sent = guard.summary()
            print("robots_second: run %d: %d sent, %d stopped, %d robots.txt read by the guard"
                  % (run, len(sent), len(stopped), len(early)), flush=True)
            if log_path:
                Path(log_path).write_text(json.dumps(guard.events, indent=1))
            if run < runs:
                time.sleep(max(0.0, gap - (time.time() - began)))
    finally:
        guard.remove()
    stopped, early, sent = guard.summary()
    for event in stopped:
        print("  stopped (%s, run %d): %s: %s" % (event["kind"], event["run"], event["url"], event["why"]))
    for event in early:
        print("  read by the guard (run %d): %s" % (event["run"], event["url"]))
    return 1 if stopped else 0


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)
    check = sub.add_parser("check")
    check.add_argument("file")
    check.add_argument("url", nargs="+")
    check.add_argument("--names", default="pickipedia")
    play = sub.add_parser("rehearse")
    play.add_argument("--each", action="append", required=True, help="a Dumb's command, run once each run")
    play.add_argument("--runs", type=int, default=7)
    play.add_argument("--gap", type=float, default=300, help="seconds from one run's start to the next's")
    play.add_argument("--names", default="", help="names a site may write for the Dumb, beside what it sends")
    play.add_argument("--log", default="")
    args = parser.parse_args(argv)
    names = [n for n in args.names.split(",") if n.strip()]
    if args.command == "check":
        reading = Reading(Path(args.file).read_text(errors="replace"), {name(n) for n in names})
        for url in args.url:
            print("%-3s %s" % ("yes" if reading.allows(url) else "no", url))
        return 0
    return rehearse(args.each, args.runs, args.gap, names, args.log, Path(__file__).resolve().parent)


if __name__ == "__main__":
    sys.exit(main())
