#!/usr/bin/env python3
"""
LMA lineup: who played, read out of a Live Music Archive item. A prototype.

    python3 tools/lma_lineup.py SGP2025-07-05 --name "Kyle Tuttle" --name "Molly Tuttle"

An Artificial Dumb reader for the connectome (Justin, #connectome, 9-10 Nov
2026). The archive's tapers write who played in free text, in many shapes:
"Lineup:" lists, "Name - Instrument" lines, footnote marks tied to setlist
songs ("% w/ Kyle Tuttle" under "07. Hobo Song %"), song-inline credits,
"with" lines, prose. Each line that names a person is put into one shape, and
each shape says how far the line reaches:

  song      the line ties the person to songs (a resolved footnote, an inline credit)
  show      on the stage for the show or a set (a lineup, a "with" line)
  stage     introduced on stage; no songs claimed (a banter track)
  bill      the same night, not the same stage ("opened", "also performing")
  festival  a festival's roster, pasted onto a set ("Artists at Large")
  none      names someone, but not as a player (taper, thanks, songwriter)
  song?     "Song (Name)": a guest or the songwriter; the line can't say which

A line no shape fits comes back with shape None, verbatim, for a person.
Names are copied as written and never merged. Nothing is written anywhere.

Measured 10 Nov 2026 on lines that name one of 115 people from Justin's and
Vickie Vaughn's circles: 98.1% of 1,630 lines read on the 1,030 items the
shapes were written against, and 94.7% of 436 lines on 400 items held out.
"Read" means a shape was assigned, not that it was right: whether each shape
is right is for a person to check on a sample.
"""
import argparse
import html
import json
import re
import sys
from urllib.request import Request, urlopen

MARKS = r"(?:\*{1,3}|\^{1,2}|#{1,2}|\${1,2}|%{1,2}|@{1,2}|&{1,2}|~{1,2}|§|\+{1,2}|!{1,2}|†|‡|\(\d{1,2}\)|\[\d{1,2}\]|\d{1,2}\))"
INSTR = (r"(?<=\()(?:g|m|b|f|bj|v|bs|dob|mand|gtr|vcl)(?=\))|banjo|banjer|guitar|mandolin|mando|fiddle|violin|viola|cello|bass|upright|dobro|resonator|"
         r"steel|vocals?|vox|harmony|harmonica|keys|keyboards?|piano|organ|b3|drums?|percussion|"
         r"sax(?:ophone)?|trumpet|trombone|horns?|flute|accordion|washboard|spoons|bones|ukulele|"
         r"clarinet|whistle|pipes|harp|melodica|synth|lap steel|pedal steel|slide")
HEADER = re.compile(r"(?i)^(?:the\s+)?(lineup|line-up|line up|personnel|band|musicians|players|"
                    r"guests?|special guests?|featuring|with|the guests|sit-?ins?|also appearing)\b[^a-z0-9]*$")
SETLIST_LINE = re.compile(r"^(?:d\d+t\d+|[a-z]?\d{1,3})\s*[.)\-:]?\s*[A-Za-z\"'(]|^(?:encore|set\s*[12i]+)\b", re.I)
TRAP_FESTIVAL = re.compile(r"(?i)^artists?\s+at\s+large\b")
TRAP_BILL = re.compile(r"(?i)\b(opened|opening(?: set| act)?|openers?|support(?:ed)? by|headlin)")
STAGE = re.compile(r"(?i)\b(intro|introduction|banter|tuning|band intros?)\b")


# Words a capitalised name can follow, or be hyphened to, without being part
# of a longer name: "Special Guest Kenny Smith", "Enter Sam Bush",
# "The Sam Grisman Project", "Chris Elliott-Banjo".
LEAD_IN = re.compile(rf"(?i)^(?:{INSTR}|the|special|guests?|featuring|feat|ft|with|w|and|plus|also|by|on|"
                     r"enter|welcome|introducing|vocals?|drums?|keys|keyboards?|piano|harmonica|sax|"
                     r"saxophone|percussion|trumpet|organ|pedal|steel|lap|harp|flute|accordion|bassist|"
                     r"guitarist|drummer|fiddler|mandolinist|banjoist|singer|lead|harmony|backing|speaks)$")


def mentions(name, text, known=()):
    """True when text names this person, not just contains the string.
    Kenny Smith is not in "Ambrose Kenny Smith", "Kenny Smithson" or
    "Kenny Smith-Jones". Names glued on by stripped markup still count
    ("VocalsChristian Ward - Fiddle"), and so does a name right after
    another known name ("Kyle Tuttle Bronwyn Keith-Hynes")."""
    for m in re.finditer(re.escape(name), text, re.I):
        s, e = m.span()
        pre, post = text[s - 1:s], text[e:e + 1]
        if pre.isalnum() and not ((pre.islower() or pre.isdigit()) and text[s].isupper()):
            continue
        if pre in "'’" and pre:
            continue
        if post.isalnum() and not (post.isupper() and text[e - 1].islower()):
            continue
        if post and post in "'’" and not re.match(r"['’]s\b", text[e:]):
            continue
        if post == "-" and re.match(r"-[A-Za-z]", text[e:]):
            if not LEAD_IN.match(re.match(r"-([\w'’]+)", text[e:]).group(1)):
                continue
        before = re.search(r"([A-Z][a-z][\w'’.-]*) $", text[:s])
        if before and not LEAD_IN.match(before.group(1).rstrip(".")):
            head = text[:s].rstrip().lower()
            if not any(head.endswith(k.lower()) for k in known if k.lower() != name.lower()):
                continue
        return True
    return False


# Whose song it is, not who played it (Justin, #connectome, 15 Nov 2026: "obviously a cover is not a
# sit-in"). A cover, a version, or an act as a whole: "(The David Grisman Quintet cover)", "[3] David
# Grisman cover", "(Jeff White Country Version)", "Dawg After Dark (David Grisman Quintet)": not on stage.
# "Cody Kilby tune" is his own tune, and on a Travelin' McCourys tape he is playing it: a writer who may
# be on the stage too, as "Song (Name)" already is. The name and the word that says so sit together:
# "Tim O'Brien sings lead on a Tim-written song" is Tim O'Brien singing, and "(Lovin' Spoonful cover)
# w/ Kyle Tuttle" is Kyle Tuttle playing.
ACT = r"(?:quintet|quartet|trio|band|project|orchestra|ensemble)"


def credited_as_source(name, text):
    """None, or how text names this person as the song's own artist rather than a player:
    "cover" (a cover, their version, their act), off the stage; "writer" (their tune, their song), maybe on it."""
    n = re.escape(name)
    lead = rf"(?i)(?<![\w])(?:the\s+)?{n}(?:['’]s)?(?:\s+{ACT})?(?:['’]s)?\s+"
    if re.search(lead + r"(?:cover|(?:[\w-]+\s+)?version)\b", text) \
            or re.search(rf"(?i)\(\s*(?:the\s+)?{n}\s+{ACT}\s*\)", text):
        return "cover"
    if re.search(lead + r"(?:song|tune)\b", text):
        return "writer"
    return None


# A taper's word processor writes each line of its notes as a paragraph and wraps the long ones in the markup, where a
# page shows a space: "<p>Patrick Doyle -\nBanjo</p>" is one line (twh2025-11-14, found 1 Jan 2027: its five pickers
# went unread). A paragraph with a <br> or a blank line in it is notes typed by hand, its line ends the taper's own.
_PARAGRAPH = re.compile(r"(?is)<p\b[^>]*>.*?</p>")
_BY_HAND = re.compile(r"(?i)<br|\S[^\S\n]*\n[^\S\n]*\n\s*\S")


def _unwrapped(paragraph):
    text = paragraph.group(0).replace("\r\n", "\n").replace("\r", "\n")
    return text if _BY_HAND.search(text) else re.sub(r"\s*\n\s*", " ", text)


def lines_of(value):
    s = value if isinstance(value, str) else "\n".join(value or [])
    s = _PARAGRAPH.sub(_unwrapped, s)
    s = re.sub(r"(?i)<br\s*/?>|</p>|</div>|<p[^>]*>|<div[^>]*>|</li>|<li[^>]*>|</tr>", "\n", s)
    s = html.unescape(re.sub(r"<[^>]+>", "", s))
    return [l.strip() for l in s.replace("\r", "\n").split("\n") if l.strip()]


def footnote_mark(line):
    m = re.match(rf"^\s*({MARKS})\s*(?:[-=:–—]\s*)?(.+)$", line)
    return (m.group(1), m.group(2)) if m and not SETLIST_LINE.match(line) else None


def songs_marked(lines, mark):
    esc = re.escape(mark.strip("()[]") if mark[0] in "([" else mark)
    if mark[0] in "([":
        pat = re.compile(rf"[(\[]{esc}[)\]]")
    elif mark[0].isdigit():
        pat = re.compile(rf"\({esc}\b")
    else:
        # the mark, not part of a longer run of the same symbol (* vs **)
        sym = re.escape(mark[0])
        pat = re.compile(rf"(?<!{sym}){esc}(?!{sym})")
    out = []
    for l in lines:
        if footnote_mark(l):
            continue
        if pat.search(l):
            out.append(re.sub(rf"\s*{MARKS}+\s*$|\s*{MARKS}(?=\s|$)", "", l).strip(" >"))
    return out


# A sentence about a player, not about this music: who someone is likened to or learned from, what a peer
# or a critic says of them, their career. Names in it are not on the stage. The Arabesque tapes of 1980
# put David Grier, Bryan Sutton and Tim O'Brien on stage with Mike Scap (16 Nov 2026) from a line of their
# notes: "Former band mate Tim O'Brien places Scap “in a class with David Grier, or Bryan Sutton”", and from
# their bassist's biography: "a sought after sideman on over 100 albums, including ... Tim O'Brien".
ABOUT = re.compile(r"\b(?:[Ii]n (?:a|the same) (?:class|league) (?:with|as)|[Cc]ompar(?:ed|es|ing|isons?) (?:\w+ ){0,2}(?:to|with)"
                   r"|(?:[Tt]he )?likes of|[Rr]eminiscent of|[Ii]n the (?:vein|tradition|mou?ld) of|(?:[Ii]nfluenced|[Ii]nspired) by"
                   r"|[Ii]n the words of|during (?:his|her|their) (?:\w+ )?careers?|sought.after sideman|\d+ (?:albums|records)"
                   r"|(?:has|have) (?:since )?(?:played|performed|toured|recorded) with|to name a few|shared the stage with"
                   r"|appear(?:s|ed)? as guests? on|[Ii] was (?:at|over at) the"
                   r"|as (?:\w+ )?influences|musicians like|(?:has|have) collaborated with"
                   r"|(?:sons?|daughters?|grandsons?|granddaughters?|nephews?|nieces?) of"
                   r"|[Ii]n (?:19|20)\d\d,? (?:he|she|they) (?:joined|formed|moved|toured|recorded))\b"
                   r"|[\u201d\"]\s*[\u2014\u2013]\s*[A-Z]")    # a blurb's signature: \u201c...\u201d \u2014 Sam Bush
# Larry Keel's biography (LKE2019-06-30): "... Bill Monroe, Peter Rowan, and Danny Barnes to name a few"; a taper
# elsewhere: "(I was at the Peter Rowan show with Mike Marshall & Brynn Bright)" (ymsb2004-10-07); the blurbs
# on Keel's tape ("...Larry does.\u201d \u2014 Sam Bush"); Tyler Grant's: "In 2004 he joined Casey and Chris Henry".
# A band's own biography (OldSaltUnion2018-03-22, 2 Dec 2026): "Violinist John Brighton mentions some names familiar
# to the Compass roster as key influences, musicians like Darol Anger, Edgar Meyer, Mike Marshall and Mark O'Connor,
# all of whom have collaborated with Brown in the past" put Darol Anger on Old Salt Union's stage. And whose child
# a picker is (JeffAustinBand2017-02-24, the Travelin' McCourys' biography): "As the sons of bluegrass legend Del
# McCoury, Ronnie McCoury on mandolin and Rob McCoury on banjo continue their father's work" is not Del on the stage.
# Lower case, as prose writes it: a setlist's "The Likes Of Me" is a song (Billy Strings, 2021-12-11, where
# John Mailander is on the fiddle). And a sentence's length: a description with no stops in it reads as one.
PROSE_LONGEST = 600


def about_a_player(line, name):
    """The sentence of line naming name, when that sentence is about a player rather than this music; or None."""
    flat = lambda t: t.replace("\u2019", "'").replace("\u2018", "'").lower()
    for s in re.split(r"(?<=[.!?\u201d\"])\s+(?=[A-Z\u201c\"])", line):
        if len(s) <= PROSE_LONGEST and flat(name) in flat(s) and ABOUT.search(s):
            return s
    return None


def classify(lines, i, name="", creator=""):
    """The shape of lines[i], which contains name. Returns (shape, scope, detail) or None."""
    l = lines[i]
    core = re.sub(r"(?i)^the\s+|[:.]$|\s+(?:and friends|band)$", "", l.strip())
    if creator and (core.lower() in creator.lower() or creator.lower() in core.lower()) and len(core) <= len(creator) + 25:
        return ("band name", "show", l)
    # Not connections, though they name someone: say so, so a person never ticks them.
    if re.search(r"(?i)\b(thanks?|thank you)\b.*\b(for|to)\b|\ballowing (?:audio )?(?:recording|taping)\b", l):
        return ("thanks / permission", "none", l)
    if re.search(r"(?i)^(?:taper|taped by|recorded by|transfer(?:red)?(?: by)?|conversion by|shn conversion|mixed by|mastered by|seeded by|edited by|lineage|source)\b|\b(?:conversion|transfer|seeded|edited)\s+by\b", l):
        return ("crew (taper, transfer)", "none", l)
    if re.search(r"(?i)\b(other acts|also on the bill|before any of the others)\b", l):
        return ("same bill", "bill", l)
    if re.search(r"(?i)\b(written|composed|penned)\s+by\b|original artist|\bcover(?:ed)? of\b", l):
        return ("songwriter", "none", l)
    said = name and credited_as_source(name, l)
    if said == "cover":
        return ("the song's own artist (a cover, their version, their act)", "none", l)
    if said == "writer":
        return ("the song's writer (on the stage too?)", "song?", l)
    if re.search(r"(?i)\b(check out|online at|buy one of|support (?:the|this) (?:band|artist)|free .* concerts|available for download)\b", l):
        return ("promotion", "none", l)
    if len(re.findall(r"(?i)\d{1,2}(?::\d\d)?\s*[ap]\.?m\.?\s*[-\u2013]\s*\d{1,2}(?::\d\d)?\s*[ap]\.?m", l)) >= 2:
        return ("festival schedule (acts and their hours)", "festival", l)
    about = name and about_a_player(l, name)
    if about:
        return ("about a player, not this music (likened, quoted, a career)", "none", about)
    if re.search(r"(?i)\b(filler|bonus)\b.*\bfrom\b|\(on bt\.etree\.org\)|^barn\d+", l):
        return ("other recording", "none", l)
    if re.search(r"(?i)\.(flac|shn|mp3|wav|ffp|md5)\b|:[0-9a-f]{32}\b", l):
        return ("checksum / file list", "none", l)
    if creator and core.lower().startswith(creator.lower()) and re.search(r"\d{1,4}[/-]\d{1,2}[/-]\d{2,4}|\b(?:19|20)\d\d\b|\blive (?:from|at)\b", l):
        return ("band name", "show", l)
    if re.search(r"(?i)\b(lineup|line-up)\s*:", l) and l.count(",") >= 2:
        return ("festival day lineup", "festival", l)
    if re.search(r"(?i)\b(also performing|in support of|on the bill|same night)\b", l):
        return ("same bill", "bill", l)
    if re.search(r"(?i)\(([^()]*/[^()]*)\)", l) and re.search(r"(?i)\b(band|revival|boys|project)\b", l) and name and name.lower() in re.search(r"\(([^()]*)\)", l).group(1).lower():
        return ("affiliation", "none", l)
    if re.search(r"(?i)\b(billed as|feat\s*:|featuring\s*:)", l):
        return ("billing", "show", l)
    if re.search(r"(?i)\b(enter|welcome|introducing)\s+[A-Z]", l) or re.search(r"(?i)\[\s*welcome\b", l):
        return ("banter track", "stage", l)
    if re.search(r"(?i)\b(sitting in|sat in|played the whole show|for most of the show|whole show|entire show)\b", l):
        return ("prose", "show", l)
    if re.match(r"^[^,]{3,40}(?:,\s*[^,]{3,40}){1,}(?:,?\s*(?:and|&)\s+[^,]{3,40})?\s*(?:trio|duo|quartet|band)?\.?$", l, re.I) \
            and all(re.match(r"^(?:and |& )?[A-Z][\w.'’-]+(?: [A-Z&][\w.'’-]*){0,3}(?: (?:trio|duo|quartet))?$", p.strip(), re.I) for p in re.split(r",", l)):
        return ("billing names", "show", l)
    if re.search(r"(?i)\b(duo|trio)\b", l) and re.search(r"&|\band\b", l):
        return ("billing names", "show", l)
    m = re.match(r"^(?:\d{1,3}[.)]?\s*)?([^()]+?)\s*\(([^()]+)\)\s*[>*^%#$@&~+]*$", l)
    if m and name and name.lower() in m.group(2).lower() and not re.match(r"(?i)\s*(?:w/|with\b|feat)", m.group(2)):
        # "Song (Name, Name)": a guest or the songwriter; the line alone can't say which
        return ("song parenthetical (guest or writer?)", "song?", l)
    # A lineup line is one, though its instruments are put between slashes ("Aaron Lipp - Guitar / Organ / Keys /
    # Vox", "Vocals / Guitar / Keys: Stu Mackenzie"); so is a footnote's ("$ w/ Dave Johnston / Kyle Tuttle /
    # Torrin Daniels (banjers)"). Both were read as a bill (17 Dec 2026).
    if not footnote_mark(l) and (name_plays(l) or _LINE_INST_NAME.match(l)):
        return ("name-instrument", "show", l)
    if re.search(r"\s[/|]\s.*\s[/|]\s", l) and not footnote_mark(l):
        return ("bill list", "bill", l)
    if re.search(r"(?i)\b(intro(?:duction)?|outro|call back|thank you'?s)\b.*\bby\b", l):
        return ("banter track", "stage", l)
    if re.match(r"(?i)^notes?\s*:\s*", l):
        l = re.sub(r"(?i)^notes?\s*:\s*", "", l); lines = lines[:i] + [l] + lines[i+1:]
    # traps first: they look like connections
    for k in range(i, max(-1, i - 6), -1):
        if TRAP_FESTIVAL.match(lines[k]):
            return ("festival roster", "festival", lines[k])
        if lines[k] == "" or (k < i and not re.match(r"^[A-Z][\w.'’ -]+$", lines[k])):
            break
    if TRAP_BILL.search(l) and not re.search(r"(?i)\bw/|\bwith\b.*\bon\b", l):
        return ("same bill", "bill", l)
    fm = footnote_mark(l)
    if fm:
        songs = songs_marked(lines, fm[0])
        return ("footnote", "song" if songs else "show", songs)
    if SETLIST_LINE.match(l) or re.search(r"(?i)\((?:w/|with\b|feat\.?|featuring\b)", l) or re.search(r"(?i)\s[-–]\s*(?:w/|with)\s", l):
        if STAGE.search(l) and not re.search(r"(?i)\bw/|\bwith\b", l):
            return ("banter track", "stage", l)
        return ("song-inline", "song", l)
    if re.search(rf"(?i)\b({INSTR})s?\b", l):    # "guitars", "percussions", "Saxophones - Carlos Sosa"
        if re.search(rf"(?i)\bon\s+(?!{INSTR}).+?[.]?$", l) and re.search(r"(?i)^with\b|^w/", l) and not re.search(rf"(?i)\bon\s+({INSTR})", l):
            return ("prose", "song", l)
        return ("name-instrument", "show", l)
    if HEADER.match(l):
        return ("header", "show", l)
    for k in range(i - 1, max(-1, i - 15), -1):
        if HEADER.match(lines[k]):
            return ("listed under header", "show", lines[k])
        if SETLIST_LINE.match(lines[k]):
            break
    if re.match(r"(?i)^(with|w/|featuring|feat\.?|ft\.?|special guests?|featured)\b", l) or re.search(r"(?i)\b(?:with|featuring|feat\.?)\s|\bw/\s*[A-Z]", l):
        return ("with-line", "show", l)
    if re.search(r"(?i)\b(sat in|sits in|joined|joins|guest|guests)\b", l):
        return ("prose", "show", l)
    if re.match(r"^[A-Z][\w.'’-]+(?: [A-Z][\w.'’-]+){1,3}$", l):
        # a bare name on its own line, in a block of bare names: a list with no header
        nb = [x for x in lines[max(0, i - 3):i + 4] if re.match(r"^[A-Z][\w.'’-]+(?: [A-Z][\w.'’-]+){1,3}$", x)]
        if len(nb) >= 3:
            return ("bare name list", "show", l)
    return None


def narrowed(names, texts):
    """Which of names are worth asking mentions() about, for any one of texts: a function, text -> [names],
    each list in names' own order.

    read_item used to ask mentions() about every name on every line and on four fields of every file: 260
    names, a few hundred strings an item, some hundred million regex searches over the store's 1,400 tapes,
    and all but a few thousand of them for a name that is nowhere in the item. That was the whole of the
    store's build: 4 minutes on blu's machine and 21 on Jenkins, with every pickipedia deploy waiting behind
    it (13 Nov 2026).

    So the item's strings are joined into two texts and each name is looked for once in each. A name found
    in neither is in no one string, so nobody asks about it. Nothing else changes: mentions() still decides,
    about the same names, in the same order.

    Two texts, because lower() is the same test as the regex's re.I only where everything is ASCII (to a
    regex, 'ſ' is an s and 'ı' an i; to lower() they are not). The ASCII strings are searched as one lowered
    text, with `in`. The others, and any name that is not ASCII, are searched with the regex mentions() uses.
    """
    plain = "\n".join(t for t in texts if t.isascii())
    fancy = "\n".join(t for t in texts if not t.isascii())
    low = plain.lower()
    in_plain, in_fancy = [], []
    for n in names:
        found = n.lower() in low if n.isascii() else re.search(re.escape(n), plain, re.I)
        if found:
            in_plain.append(n)
        if fancy and re.search(re.escape(n), fancy, re.I):
            in_fancy.append(n)
    return lambda text: in_plain if text.isascii() else in_fancy


# Everyone a tape's lineup names, whether or not anyone has asked about them (Justin, #connectome, 17 Dec 2026,
# 06:12Z: "If somebody is on an archive.org page, regardless of whether they are on any of our lists, we definitely
# want to capture that information ... if we are capturing a show, we don't want to fail to credit the pickers on
# that show under any circumstances"). read_item finds only the names it is given; lineup_names finds the names
# themselves, in the shapes a lineup is written in, and nowhere else:
#   "Jed Clark - bass", "Andy Stack: bass", "Joe Craven, fiddle", "Sam Grisman - Bass And Vocals"
#   "Bass: Lucas Harwood", "Lead vocal and guitar-Del McCoury"
#   "w/ Kyle Tuttle (banjo), Bronwyn Keith-Hynes (fiddle)", "Members include Jesse Dunn (acoustic guitar)"
#   and a list of bare names under a "Lineup:" or "Personnel:" line, or after one on its own line:
#   "Featuring: David “Dawg” Grisman, Samson Grisman, Sam Bush, Joe Craven", "guests:Vince Herman,Darol Anger"
# A name is two to four capitalised words. One word ("Dawg - mandolin") is too little to know anyone by. Nothing is
# read from the file tags, the title or the subject: those are where writers and other acts turn up.
_MOD = (r"(?:lead|harmony|backing|background|acoustic|electric|upright|rhythm|tenor|baritone|bari|5-string|"
        r"five-string|twin|second|2nd|first|1st|occasional|some|bass|fretless|slide|tenor)")
_INST = rf"(?:(?:{_MOD}\s+)*(?:{INSTR}|cajon(?: box)?|bgv|bvs?|vox|vocal|voc|gtr|bjo|fid|perc|kbd|mand)s?)"
_SHORT = r"(?:g|m|b|f|bj|v|bs|dob|mand|gtr|vcl|bv|bgv)"
_JOIN = r"\s*(?:,|/|&|\+|\band\b|;)\s*"
_INSTS = rf"(?:{_INST})(?:{_JOIN}(?:{_INST}))*"
_INSTS_SHORT = rf"(?:{_INST}|{_SHORT})(?:{_JOIN}(?:{_INST}|{_SHORT}))*"
# "* w/ Joe Craven - Mandolin": a footnote's guest, written as a lineup's line
_WITH = r"(?:(?:w/|w\s|with|feat\.?|featuring|special\s+guests?\s*[-–:])\s*)?"
_PARTICLE = r"(?:de|del|della|da|van|von|der|la|le|du|dos|di|st\.?)"
_WORD = rf"[^\W\d_][\w.'’]*(?:-(?!(?:{INSTR})\b)[^\W\d_][\w.'’]*)*"
_NAME = rf"{_WORD}(?:\s+(?:{_PARTICLE}\s+)?{_WORD}){{1,3}}"
# What stands between the name and its instruments may say who that is: "Bill Payne (William H.Payne) - keys, vox"
_LINE_NAME_PLAYS = re.compile(rf"(?i)^\W{{0,4}}{_WITH}({_NAME})(?:,\s*[JS]r\.?)?(?:\s*\(([^()]*)\))?\s*([-–—:=]+|,)\s*(\S.*)$")
_LINE_INST_NAME = re.compile(rf"(?i)^\W{{0,4}}({_INSTS})\s*[-–—:=]+\s*({_NAME})\s*\.?$")
_NAME_PAREN = re.compile(rf"(?i)({_NAME})\s*\(\s*([^()]+?)\s*\)")
# "(3) w/ Anders Beck on dobro and Jason Carter on fiddle", "[1] Eli Frieders on upright bass": a guest, as a footnote
# or a setlist tells of one. The names list's pickers were read out of these; nobody else was.
_NAME_ON = re.compile(rf"(?i)(?<![\w'’])({_NAME})(?:\s*\([^()]*\)|\s+of\s+[^,;()]{{2,40}}?)?\s+on\s+(.+?)"
                      r"(?=$|[,;.()\[\]*:>]|\s+(?:and|or|&|with|w/|around|for|from|during|in|at|to|throughout)\s)")
_BEFORE_NAME = re.compile(r"(?i)^(?:w/?|with|and|&|plus|also|featur(?:ing|ed)|feat\.?|special|guests?|guest:|enter|welcome|"
                          r"introducing|then|by|our|friend)\s+(?=\S)")
# Two players on one line: "Vince Herman - guitar; Drew Emmitt - mandolin", "$ Bonnie Paine - washboard, Bridget Law -
# fiddle"; not the stop between two of one player's names, "Amy Helm (Amy Louise Helm;  aka ...)"
_PLAYERS_APART = re.compile(rf"(?i)\s*;\s*(?![^()]*\))|\s+\|\s+|"
                            rf"\s*[,;]\s*(?=[^,;()]{{1,40}}?\s[-–—]\s|{_NAME}[-–—]\s*(?:{INSTR}))")
_ALL_SHORT = re.compile(rf"(?i)^{_INSTS_SHORT}$")

# What a player's list of instruments is made of. The list was one pattern that every word of it had to fit, so one
# word nobody had written down here lost the player: "Ric Robinson - Keys /Guitar / Vov", a slip for Vox, pasted onto
# 39 of Sam Grisman Project's tapes, is why he was on none of those (Justin, #connectome, 31 Dec 2026: "I'm certain I
# hear Ric Robinson, but he's not listed. Parser bug?"). "Pedal Steel Guitar", "Double Bass" and "Fiddle, And Vocals"
# lost theirs the same way. Now each part of the list is looked at alone (instruments).
_PLAYED = set("""banjo banjer guitar mandolin mando fiddle violin viola cello bass dobro resonator steel vocal vox voc vcl
    voice harmony harmonica keys key keyboard piano organ b3 b-3 drum percussion sax saxophone trumpet trombone horn flute
    accordion washboard spoon bones ukulele uke clarinet whistle pipes harp melodica synth synthesizer synthesiser slide
    gtr bjo fid perc kbd mand bv bgv cajon cajón conga bongo scrubboard rubboard tambourine shaker clavinet clav hammond
    wurlitzer rhodes mandola bouzouki banjolele kazoo telecaster stratocaster stompboard triangle jug washtub autoharp
    dulcimer tuba beatbox vibraphone marimba
    banjoist guitarist mandolinist fiddler bassist drummer pianist vocalist keyboardist percussionist""".split())
_KIND_OF = set("""lead harmony backing backup back background bg b el acoustic electric upright rhythm tenor baritone bari
    alto soprano twin second 2nd first 1st occasional some auxiliary fretless octave double stand up standup stand-up lap pedal peddle
    string 5-string five-string 5 five 6-string 12-string hand foot mouth penny irish grand toy flat top fingerstyle
    hammond bender b-bender bass steel slide jaw musical saw box kit rub board set and""".split())
# When they played, not what: "keys, vocals entire set", "Fiddle, Vocals (special guest - entire show)"
_WHEN = re.compile(r"(?i)\s*[([][^()\[\]]*[)\]]?|[\s,–-]+(?:for\s+)?(?:the\s+)?(?:entire|whole|full|complete)\s+(?:second\s+|first\s+)?"
                   r"(?:show|set)\b.*$")


def _one_slip(a, b):
    """Whether a is b but for one slip of the hand: a letter wrong, missing or over, or two swapped."""
    if abs(len(a) - len(b)) > 1:
        return False
    k = next((n for n, (x, y) in enumerate(zip(a, b)) if x != y), min(len(a), len(b)))
    return a[k + 1:] == b[k + 1:] or a[k + 1:] == b[k:] or a[k:] == b[k + 1:] \
        or (a[k:k + 2] == b[k:k + 2][::-1] and a[k + 2:] == b[k + 2:])


def _part(text):
    """One part of a list of instruments: "plays", an instrument or a voice; "kind", only a word that goes with one
    ("Acoustic" of "Acoustic & Electric Guitar"); "slip", a short word one letter off one ("Vov"); "odd", a word or
    two nobody knows ("Cane Fife"); or None, anything else."""
    words = [re.sub(r"^\W+|\W+$", "", w) for w in re.sub(r"[™®]", "", text).replace(".", " ").lower().split()]
    words = [w for w in words if w]
    if not words:
        return "kind"
    plays = slip = False
    for w in words:
        one = w[:-1] if w.endswith("s") else w
        if w in _PLAYED or one in _PLAYED:
            plays = True
        elif w in _KIND_OF or one in _KIND_OF:
            continue
        elif len(w) >= 5 and any(len(q) >= 5 and _one_slip(w, q) for p in _PLAYED for q in (p, p + "s")):
            plays = True
        elif len(w) >= 5 and any(len(p) >= 5 and _one_slip(w, p) for p in _KIND_OF):
            continue
        elif len(words) == 1 and len(w) >= 3 and any(w[0] == p[0] and _one_slip(w, p) for p in _PLAYED):
            slip = True
        else:
            known_to_nobody = len(words) < 3 and all(re.fullmatch(r"[^\W\d_]{3,12}", x) for x in words)
            return "odd" if known_to_nobody and not re.search(r"\s[-–—]\s", text) else None
    return "plays" if plays else "slip" if slip else "kind"


def instruments(text, sure=True):
    """Whether text is what somebody plays: a list where one part at least is an instrument or a voice, and the rest
    are too, or are words that go with one, or a slip for one. A word nobody knows is let by in lower case ("voc,
    manolin"), as it has been, and with a capital where the instruments outnumber such words ("Keyboards, Bass,
    Arrangements, Vocals"), but not after a comma (sure=False), where the next word with a capital may be the next
    player: "Sam Bush, Mandolin, Fiddle, Jerry"."""
    parts = [p.strip() for p in re.split(rf"(?:{_JOIN})+", _WHEN.sub("", text).strip(" .*^#$%@~†‡?"), flags=re.I) if p.strip()]
    said = [_part(p) for p in parts]
    plays = said.count("plays")
    if not plays or None in said:
        return False
    odd = [p for p, s in zip(parts, said) if s == "odd" and not (p.islower() and " " not in p)]
    return not odd or (sure and plays > len(odd))


def name_plays(line):
    """The name a line gives with what they play ("Jed Clark - bass", "Joe Craven, fiddle"), or None."""
    hit = _LINE_NAME_PLAYS.match(line)
    if not hit or not instruments(hit.group(4), sure=hit.group(3) != ","):
        return None
    # "Kenny Rogers (Travis Book) - Bass": a costume, and who is in it. Not Kenny Rogers; left for a person.
    who = re.sub(r"[.]", " ", hit.group(2) or "").strip()
    if re.match(rf"^{_NAME}$", who) and _a_name(who) and not re.match(r"(?i)the\s", who) \
            and not set(who.lower().split()) & set(hit.group(1).lower().split()):
        return None
    return hit.group(1)


_BARE = re.compile(rf"^\W{{0,4}}({_NAME})\s*$")
# A lineup on its header's own line (Justin, #connectome, 18 Dec 2026, 23:31Z, of David Grisman's 80th birthday at
# the Moore Theatre: "Why is The Dawg not on this graph?"). The tape says "Featuring: David “Dawg” Grisman, Samson
# Grisman, ..., Chris Bickley", thirty names; the reader knew a header only with its names on the lines under it, so
# of the thirty it read the twelve somebody had asked about by name. Such a line is a lineup where every item of it
# is a person's name, and there are two at least: "Featuring: the music of Jerry Garcia and David Grisman" is not one.
HEADER_LIST = re.compile(r"(?i)^\W{0,4}(?:the\s+)?(?:lineup|line-up|line up|personnel|band|musicians|players|"
                         r"guests?|special guests?|featuring|feat\.?|with|the guests|sit-?ins?|also appearing)"
                         r"\s*[:\-–—]+\s*(\S.*)$")
_AND_MORE = re.compile(r"(?i)^(?:and\s+|&\s*)?(?:many\s+)?(?:more|others|friends|special guests?)$")
# What a person goes by, written into their name: David “Dawg” Grisman, Matthew "Matt" Kelly
_NICK = re.compile(r"(?<=[\w.])\s+[\"“‘'][A-Z][\w.' -]{0,18}[\"”’'](?=\s+[A-Z])")
# Words that start a lineup's neighbours, never a name: "Source - Schoeps", "Set 1: ...", "Mics - ...".
_NOT_A_NAME = set("set sets disc cd source lineage encore band notes mics mic recorded recording track tracks taper "
                  "transfer lineup line-up personnel the and with featuring feat guests guest special sound mix "
                  "soundboard aud sbd matrix master equipment location venue setlist show tour members member "
                  "artist artists live festival stage early late night day opening opener headliner foh engineer "
                  # an act, not a person: "+ Shook Twins - vocals"
                  "twins brothers sisters family quartet trio quintet orchestra ensemble project company collective "
                  "revival choir".split())
# Two acts a tape says are "on" something as a person is: "@ Raining Jane on vocals" (Bushwalla, 1 Jun 2007), and a line
# broken after "Rayna Gellert of", "Uncle Earl on fiddle" (moe., 2 Sep 2007)
_ACTS = {"raining jane", "uncle earl"}


def _a_name(name):
    words = name.split()
    if len(words) < 2 or name.casefold() in _ACTS:
        return False
    if not all(w[0].isupper() or re.fullmatch(_PARTICLE, w) for w in words):
        return False
    return not any(p.lower().strip(".:,") in _NOT_A_NAME or re.fullmatch(rf"(?i)(?:{INSTR})s?", p)
                   for w in words for p in w.split("-"))


def lineup_names(j, acts=()):
    """{name: [(where, i)]}: each name a lineup line of the item gives with an instrument, or lists under a lineup's
    header, and the lines (the field, the line's index in lines_of) where it does. Names copied as written, but for a
    key's initials before one ("BS Billy Strings - guitar"). acts: names, casefolded, of acts, not people; a bare name
    under a header that is one is left ("Special Guests:" over "Sam Bush", "Larry Campbell", "Leftover Salmon"). With
    an instrument, a name is a person's, though an act's name is the same ("Vocals - Jason Mraz")."""
    m = j.get("metadata", {})
    out = {}
    def spelt(name):
        name = re.sub(r"\s+", " ", name).strip(" .")
        name = re.sub(r"^[A-Z]{1,3}\d?\s+(?=\S+\s+\S)", "", name)
        name = re.sub(r"^(?:Dr|Doctor|Prof|Rev|Mr|Mrs|Ms)\.?\s+(?=\S+\s+\S)", "", name)    # "Dr. Ralph Stanley"
        if name.isupper() and len(name) > 6:    # "WARREN HOOD - fiddle": a name, not initials
            name = re.sub(r"\bMc([a-z])", lambda m: "Mc" + m.group(1).upper(), name.title())
        return name
    def found(name, where, i, bare=False):
        name = spelt(name)
        if bare and name.casefold() in acts:
            return
        if _a_name(name) and (where, i) not in out.get(name, []):
            out.setdefault(name, []).append((where, i))
    def listed(line):
        """The names of a lineup written after its header on one line, or [] where the line is not one."""
        hit = HEADER_LIST.match(line)
        if not hit:
            return []
        items = [x.strip() for x in re.split(r"\s*[,;]\s*(?:(?:and|&)\s+)?|\s+(?:and|&)\s+", hit.group(1).strip(" ."))]
        items = [re.sub(r"\s*\([^()]*\)$", "", x) for x in items if x]
        if items and _AND_MORE.match(items[-1]):
            items = items[:-1]
        if len(items) < 2 or not all(_BARE.match(x) and _a_name(spelt(x)) for x in items):
            return []
        return items
    for where in ("description", "notes"):
        lines = lines_of(m.get(where))
        under = False
        for i, l in enumerate(lines):
            if HEADER.match(l):
                under = True
                continue
            l = _NICK.sub("", l)
            bare = _BARE.match(l)
            if under and bare:
                found(bare.group(1), where, i, bare=True)
                continue
            under = False
            names = listed(l)
            if names:
                for name in names:
                    found(name, where, i, bare=True)
                continue
            for part in _PLAYERS_APART.split(l):
                name = name_plays(part)
                if name:
                    found(name, where, i)
                    continue
                hit = _LINE_INST_NAME.match(part)
                if hit:
                    found(hit.group(2), where, i)
                    continue
                for hit in _NAME_ON.finditer(part):
                    if instruments(hit.group(2), sure=False) and " of " not in hit.group(1).lower():
                        name = hit.group(1)
                        while _BEFORE_NAME.match(name):
                            name = _BEFORE_NAME.sub("", name, count=1)
                        found(name, where, i)
                if SETLIST_LINE.match(part) and not footnote_mark(part):
                    continue
                for hit in _NAME_PAREN.finditer(part):
                    if not (_ALL_SHORT.match(hit.group(2)) or instruments(hit.group(2), sure=False)):
                        continue
                    found(re.sub(r"(?i)^(?:w/\s*|with\s+|and\s+|&\s*|plus\s+|featuring\s+|feat\.?\s+)", "", hit.group(1)), where, i)
    return out


def read_lineup(j, skip=(), acts=()):
    """{name: [(where, shape, scope, detail)]} for the names lineup_names finds, but for those in skip (read
    already, by read_item), each read by classify on the lines it was found on, and on no other."""
    m = j.get("metadata", {})
    creator = m.get("creator"); creator = creator[0] if isinstance(creator, list) else (creator or "")
    skip = {n.casefold() for n in skip}
    fields = {w: lines_of(m.get(w)) for w in ("description", "notes")}
    out = {}
    for name, places in lineup_names(j, acts).items():
        if name.casefold() in skip:
            continue
        for where, i in places:
            lines = fields[where]
            out.setdefault(name, []).append((where, *(classify(lines, i, name, creator) or (None, None, lines[i]))))
    return out


def read_item(j, names):
    """{name: [(where, shape, scope, detail)]} for each known name in the item.
    A name with no shape is listed with shape None."""
    m = j.get("metadata", {})
    out = {}
    creator = m.get("creator"); creator = creator[0] if isinstance(creator, list) else (creator or "")
    fields = [("description", lines_of(m.get("description"))), ("notes", lines_of(m.get("notes")))]
    files = [(f, key, str(f.get(key, ""))) for f in j.get("files", []) for key in ("comment", "artist", "creator", "title")]
    tops = [(key, " / ".join(m[key]) if isinstance(m.get(key), list) else str(m.get(key) or ""))
            for key in ("creator", "title", "subject")]
    worth = narrowed(names, [l for _, lines in fields for l in lines] + [v for _, _, v in files] + [v for _, v in tops])
    for where, lines in fields:
        for i, l in enumerate(lines):
            for n in worth(l):
                if mentions(n, l, names):
                    out.setdefault(n, []).append((where, *(classify(lines, i, n, creator) or (None, None, l))))
    for f, key, v in files:
        for n in worth(v):
            if mentions(n, v, names):
                said = credited_as_source(n, v)
                if said:
                    out.setdefault(n, []).append(("files", f"file {key}: the song's " +
                                                  ("own artist (a cover)" if said == "cover" else "writer"),
                                                  "none" if said == "cover" else "song?", v))
                    continue
                shape = ("file comment", "song", f.get("title") or f["name"]) if key == "comment" else \
                        ("file " + key, "song" if " ft. " in v or " feat" in v.lower() else "show", v)
                out.setdefault(n, []).append(("files", *shape))
    for key, v in tops:
        for n in worth(v):
            if mentions(n, v, names):
                out.setdefault(n, []).append((key, "item " + key, "show", v))
    return out


ON_STAGE = {"song", "song?", "show", "stage"}


def song_key(text):
    """A song as a footnote, an inline credit or a file title writes it, cut to
    what the three share: '07. Hobo Song %', 'd1t07 Hobo Song (w/ Kyle Tuttle)'
    and 'Hobo Song' all give 'hobosong'."""
    t = re.sub(r"(?i)^\s*(?:d\d+\s*t\d+|[a-z]?\d{1,3})\s*[.)\-:]?\s*", "", str(text))
    t = re.sub(r"(?i)\([^)]*\)|\[[^\]]*\]|\s[-–]\s*(?:w/|with)\s.*$|\bw/.*$", "", t)
    t = re.sub(rf"{MARKS}+", "", t)
    return re.sub(r"[^a-z0-9]", "", t.casefold())


def songs_of(rows):
    """The song keys a person's song-scope readings in one item name."""
    out = set()
    for where, shape, scope, detail in rows:
        if scope == "song":
            for d in detail if isinstance(detail, list) else [detail]:
                k = song_key(d)
                if len(k) >= 3:
                    out.add(k)
    return out


def pairs(found):
    """Each two people read out of one item, and how far the item puts them together:

      song   both are tied to the same song (by its key; see song_key)
      show   both are on the stage that night (song, song?, show or stage scope)
      apart  at least one of them isn't on the stage: a bill, a festival
             roster, a taper, a thank-you, or a line no shape fits

    Returns [{"a", "b", "kind", "songs"}], names sorted, songs as keys.
    """
    out = []
    names = sorted(found)
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            shared = sorted(songs_of(found[a]) & songs_of(found[b]))
            sa = {r[2] for r in found[a]}
            sb = {r[2] for r in found[b]}
            kind = "song" if shared else "show" if (sa & ON_STAGE and sb & ON_STAGE) else "apart"
            out.append({"a": a, "b": b, "kind": kind, "songs": shared})
    return out


def fetch(identifier):
    req = Request(f"https://archive.org/metadata/{identifier}",
                  headers={"User-Agent": "pickipedia-lma-lineup/0.1 (https://pickipedia.xyz)"})
    with urlopen(req, timeout=60) as resp:
        return json.load(resp)


def main(argv):
    ap = argparse.ArgumentParser(description="Who played, read out of a Live Music Archive item.")
    ap.add_argument("item", help="an archive.org identifier, or an archive.org/details/... URL")
    ap.add_argument("--name", action="append", required=True, help="a person to look for (repeatable)")
    ap.add_argument("--pairs", action="store_true", help="also say how far the item puts each two of them together")
    args = ap.parse_args(argv[1:])
    ident = re.sub(r"^https?://archive\.org/details/", "", args.item).strip("/")
    found = read_item(fetch(ident), args.name)
    print(f"https://archive.org/details/{ident}")
    for n in args.name:
        for where, shape, scope, detail in found.get(n, []):
            print(f"  {n}: [{scope or '?'}] {shape or 'not read; for a person'} ({where}): {detail}")
        if n not in found:
            print(f"  {n}: not named in this item")
    if args.pairs:
        for p in pairs(found):
            print(f"  {p['a']} + {p['b']}: {p['kind']}" + (f" ({', '.join(p['songs'])})" if p["songs"] else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
