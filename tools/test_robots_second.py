#!/usr/bin/env python3
"""
Tests for robots_second.py: the second reading of robots.txt, held against RFC 9309's own examples and
against the Scene Dumb's reading (scene_dumb.Robots), and the guard a rehearsal runs a Dumb behind.
No network: robots.txt files are strings here, and the guard's requests go to a fake transport.

    python3 -m pytest -q test_robots_second.py
"""

import io
import random
import sys
import time
import urllib.error
import urllib.request
import urllib.response
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import robots_second as rs  # noqa: E402
import scene_dumb as sd  # noqa: E402

OURS = {"pickipedia", "scenedumb", "pickipediascenedumb"}

# (robots.txt, address, allowed?, why). Each is a reading of RFC 9309, or of a file one of the scenes' rooms
# served on 18 Dec 2026, and each is asked of both readings.
CASES = [
    ("User-agent: *\nDisallow: /foo/bar/%62%61%7A\n", "/foo/bar/baz", False, "%62%61%7A in a rule is baz (2.2.2)"),
    ("User-agent: *\nDisallow: /foo/bar/baz\n", "/foo/bar/%62%61%7A", False, "%62%61%7A in an address is baz"),
    ("User-agent: *\nDisallow: /fish*.php\n", "/fish.PHP", True, "paths are compared with their case"),
    ("User-agent: *\nDisallow: /*.php$\n", "/filename.php?parameters", True, "a $ is the end of the address"),
    ("User-agent: *\nDisallow: /*.php$\n", "/a.php/b.php", False, "a $ after a piece met twice"),
    ("User-agent: *\nAllow: /page\nDisallow: /page\n", "/page", True, "a tie goes to Allow"),
    ("User-agent: *\nDisallow: /\nAllow: /$\n", "/", True, "Allow: /$ lets the root through"),
    ("User-agent: *\nDisallow: /\nAllow: /$\n", "/x", False, "and nothing else"),
    ("User-agent: *\nDisallow: /a\n\nUser-agent: *\nDisallow: /b\n", "/b", False, "two groups for * are one (2.2.1)"),
    ("User-agent: *\nDisallow: /\n\nUser-agent: PickiPedia\nDisallow: /private\n", "/events", True,
     "a group for us by name stands in place of everyone's"),
    ("User-agent: *\nDisallow: /\n\nUser-agent: Scene_Dumb\nDisallow: /private\n", "/private/x", False,
     "Scene_Dumb is one of our names, and its rules hold"),
    ("User-agent: *\nCrawl-delay: 5\nUser-agent: Googlebot\nDisallow: /x\n", "/x", False,
     "a Crawl-delay line ends no group"),
    ("﻿User-agent: *\r\nDisallow: /x\r\n", "/x", False, "a byte-order mark and CRLF"),
    ("User-agent: *\nDisallow: /\n", "/robots.txt", True, "/robots.txt is always allowed (2.2.2)"),
    ("User-agent: *\nDisallow: /calendar/action*\nAllow: /*.css\nDisallow: /*?\nCrawl-delay: 3\n",
     "/events/?ical=1", False, "Warner Parks' Disallow: /*?"),
    ("User-agent: *\nDisallow:/*?format=json\nDisallow:/*&format=json\n", "/calendar?format=json", False,
     "Squarespace's Disallow: /*?format=json"),
    ("User-agent: *\nDisallow:/*?format=json\n", "/calendar?view=x&format=json", True, "the ? form only"),
    ("User-agent: *\nDisallow: /caf%C3%A9\n", "/café", False, "an address outside ASCII is its UTF-8 octets"),
    ("User-agent: *\nDisallow:\n", "/anything", True, "an empty Disallow is no rule"),
    ("Disallow: /x\nUser-agent: *\nAllow: /\n", "/x", True, "a rule above every group is no rule"),
    ("User-agent: *\nDisallow: /x\n", "/x#part", False, "a fragment is no part of the address"),
    ("User-agent: *\nDisallow: /*?\n", "/x?", False, "a ? with nothing after it is still a ?"),
    ("User-agent: *\nDisallow: /a*b$\n", "/a-literal-*-b", False, "a * in an address is itself, and a rule's * meets it"),
    ("User-agent: *\nDisallow: /price$5\n", "/price$5", False, "a $ inside a rule is itself"),
]


@pytest.mark.parametrize("text,path,allowed,why", CASES, ids=[c[3] for c in CASES])
def test_the_second_reading_follows_rfc_9309(text, path, allowed, why):
    assert rs.Reading(text, OURS).allows("https://x.example" + path) is allowed, why


@pytest.mark.parametrize("text,path,allowed,why", CASES, ids=[c[3] for c in CASES])
def test_the_scene_dumbs_reading_says_the_same(text, path, allowed, why):
    assert sd.Robots(text).allows("https://x.example" + path) is allowed, why


def test_sixty_stars_cannot_stall_it():
    began = time.time()
    rs.Reading("User-agent: *\nDisallow: /" + "*a" * 60 + "b\n", OURS).allows("https://x.example/" + "a" * 5000)
    assert time.time() - began < 1


# -- the two readings, drawn at random ------------------------------------------------------------------------

PIECES = ["/", "/a", "/b", "a", "b", "?", "=", "&", "x", ".php", "%41", "%2F", "%7e", "é", "-", "_", "%"]
NAMES = ["*", "*", "PickiPedia", "Scene_Dumb", "Googlebot", "pickipedia-scene-dumb", "AhrefsBot"]


def drawn_file(draw):
    lines = []
    for _ in range(draw.randint(0, 4)):
        for _ in range(draw.randint(1, 2)):
            lines.append("User-agent: " + draw.choice(NAMES))
            if draw.random() < 0.2:
                lines.append(draw.choice(["", "Crawl-delay: 10", "Sitemap: https://x.example/s.xml", "# a note"]))
        for _ in range(draw.randint(0, 4)):
            rule = "".join(draw.choice(PIECES + ["*", "*"]) for _ in range(draw.randint(0, 4)))
            if draw.random() < 0.2:
                rule += "$"
            lines.append("%s: %s" % (draw.choice(["Allow", "Disallow", "Disallow", "allow", "DISALLOW"]), rule))
            if draw.random() < 0.15:
                lines.append("")
    return draw.choice(["\n", "\r\n"]).join(lines) + "\n"


def drawn_address(draw):
    path = "/" + "".join(draw.choice(PIECES) for _ in range(draw.randint(0, 5)))
    return "https://x.example" + path.replace("//", "/")


def test_the_two_readings_agree_on_files_and_addresses_drawn_at_random():
    draw = random.Random(9309)
    disagree = []
    for _ in range(400):
        text = drawn_file(draw)
        second, scene = rs.Reading(text, OURS), sd.Robots(text)
        for _ in range(25):
            url = drawn_address(draw)
            if second.allows(url) != scene.allows(url):
                disagree.append((text, url, second.allows(url), scene.allows(url)))
    assert not disagree, "the readings differ on %d of 10000; the first: %r" % (len(disagree), disagree[0])


# -- what a host answered for its robots.txt ----------------------------------------------------------------

@pytest.mark.parametrize("status,allowed", [(200, True), (404, True), (410, True), (401, False), (403, False),
                                            (408, False), (429, False), (500, False), (503, False), (None, False)])
def test_what_a_host_answered_for_its_robots_txt(status, allowed):
    reading = rs.Reading.of_status(status, "User-agent: *\nDisallow: /private\n" if status == 200 else "", OURS)
    assert reading.allows("https://x.example/events") is allowed


def test_a_dumbs_names_are_taken_from_what_it_sends():
    assert rs.names_of(sd.USER_AGENT) == {"pickipedia", "pickipediascenedumb"}
    assert rs.names_of("pickipedia-connectome-walk/0.1 (https://pickipedia.xyz; Artificial Dumb)") == \
        {"pickipediaconnectomewalk"}


# -- the guard --------------------------------------------------------------------------------------------------

class Fake:
    """A transport in place of the network: an address's answer is (status, body) or a redirect's new address."""

    def __init__(self, answers):
        self.answers, self.sent = answers, []

    def open(self, opener, fullurl, data=None, timeout=30):
        req = fullurl if isinstance(fullurl, urllib.request.Request) else urllib.request.Request(fullurl, data)
        self.sent.append(req.full_url)
        status, body = self.answers.get(req.full_url, (404, b""))
        if status != 200:
            raise urllib.error.HTTPError(req.full_url, status, "fake", {}, None)
        return urllib.response.addinfourl(io.BytesIO(body), {}, req.full_url, 200)


@pytest.fixture
def wire(monkeypatch):
    guards = []

    def install(answers, names=()):
        fake = Fake(answers)
        monkeypatch.setattr(urllib.request.OpenerDirector, "open", fake.open)
        guards.append(rs.Guard(names, own=("pickipedia.xyz",)).install())
        return fake, guards[-1]
    yield install
    for guard in guards:                 # the guard's redirect patch is put back whatever a test did
        guard.remove()


def ask(url):
    request = urllib.request.Request(url, headers={"User-Agent": sd.USER_AGENT})
    with urllib.request.build_opener().open(request, timeout=5) as response:
        return response.read()


def test_the_guard_sends_what_robots_txt_allows_and_stops_what_it_does_not(wire):
    fake, guard = wire({"https://room.example/robots.txt": (200, b"User-agent: *\nDisallow: /*?format=json\n"),
                        "https://room.example/calendar": (200, b"<html>nights</html>")})
    ask("https://room.example/robots.txt")
    assert ask("https://room.example/calendar") == b"<html>nights</html>"
    with pytest.raises(urllib.error.HTTPError) as stopped:
        ask("https://room.example/calendar?format=json")
    assert stopped.value.code == 403
    assert "https://room.example/calendar?format=json" not in fake.sent
    assert [e["verdict"] for e in guard.events] == ["sent", "sent", "stopped"]


def test_a_page_asked_before_its_hosts_robots_txt_is_written_down(wire):
    fake, guard = wire({"https://room.example/robots.txt": (200, b"User-agent: *\nDisallow:\n"),
                        "https://room.example/calendar": (200, b"nights")})
    ask("https://room.example/calendar")
    stopped, early, sent = guard.summary()
    assert [e["url"] for e in early] == ["https://room.example/robots.txt"] and not stopped


def test_a_redirect_to_an_address_its_host_disallows_is_not_followed(wire):
    fake, guard = wire({"https://other.example/robots.txt": (200, b"User-agent: *\nDisallow: /search\n")})
    handler = urllib.request.HTTPRedirectHandler()
    req = urllib.request.Request("https://room.example/events", headers={"User-Agent": sd.USER_AGENT})
    with pytest.raises(urllib.error.HTTPError):
        handler.redirect_request(req, None, 302, "Found", {}, "https://other.example/search?q=x")
    assert handler.redirect_request(req, None, 302, "Found", {}, "https://other.example/events") is not None
    assert [(e["kind"], e["verdict"]) for e in guard.events if e["kind"] == "hop"] == [("hop", "stopped"), ("hop", "followed")]


def test_our_own_wiki_and_a_post_are_not_held_against_robots_txt(wire):
    fake, guard = wire({"https://pickipedia.xyz/api.php?action=query": (200, b"{}"),
                        "https://rpc.example/": (200, b"{}"),
                        "https://rpc.example/robots.txt": (200, b"User-agent: *\nDisallow: /\n")})
    ask("https://pickipedia.xyz/api.php?action=query")
    request = urllib.request.Request("https://rpc.example/", data=b"{}", headers={"User-Agent": sd.USER_AGENT})
    urllib.request.build_opener().open(request, timeout=5).read()
    assert [e["kind"] for e in guard.events] == ["own", "call"]
