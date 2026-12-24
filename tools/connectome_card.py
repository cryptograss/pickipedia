#!/usr/bin/env python3
"""
Connectome card: the small graph on a musician's page, drawn from the connectome store.

    python3 tools/connectome_card.py --db connectome.sqlite --pairs pairs.json \\
        --wiki https://pickipedia.xyz/ --out DIR [--only "Kyle Tuttle"] [--today 2026-11-13]

Writes, into DIR:
  cards/<md5 of the page title>.html   one card per musician page the store knows
  graph.json                           the big graph's one file (connectome_graph.py)
  pairs.json                           the store's pairs, each name as the wiki knows it
  names.json                           each of those names -> the spellings the sources used
  cards.json                           what was built, and from what
  pieces/<md5 of the key>.html         every other show and record, for its shared link's picture (card_picture.py)
  to-picture.json                      what to draw a picture of, and the card it is drawn from, first things first

Justin, #connectome, 13 Nov 2026: the card on every musician page, from the Kyle Tuttle mock.

What a card shows:
  the page's picker at the centre (a rabbit), and a spoke to each of the ones it names:
  those they played with, by Justin's order (standing(): Creative Commons studio tracks,
  Creative Commons shows, DRM-free studio tracks, other shows), two at most by any one
  record or show while there are others, as the big graph's ring is (connectome-core.js
  fewPer); the next closest as small dots, named on hover. Only people who played *with*
  the picker (same track or same show) get a dot. The featured pickers
  (Cryptograss:Connectome/Featured) are set aside for now (Justin, #connectome,
  15 Nov 2026: "something that needs to be revisited later"): no card draws paths to
  them, and featured_from() waits for that.
  The marks are the big graph's (assets/connectome/) and Rabbithole's: one colour, and
  it means one thing. A gold line is a Permanent Release (a tape in archive.org's etree collection, or
  one of cryptograss's Creative Commons records); plain ink is a Full Release (no DRM);
  dotted grey is the rest, counted and not vouched for (PickiPedia:Release_Types;
  connectome_graph.tier reads which from the source). A bigger dot is more times
  together; a hollow dot has no page yet.

Names: a source's spelling becomes the page title the wiki resolves it to (a
redirect counts), so "Sam Grisman" and "Samson Grisman" are one picker, as the
wiki says. A spelling with no page stays as the source wrote it.

Every string that reaches the card is escaped here: the wiki puts the card into
the page as HTML, unparsed.
"""
import argparse
import hashlib
import heapq
import json
import math
import os
import re
import sqlite3
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import date, datetime, timezone
from html import escape

import connectome_graph
import connectome_store
import connectome_words
import set_stones
import show_nights
from connectome_graph import icon_for

FEATURED_PAGE = 'Cryptograss:Connectome/Featured'
WIKI_BASE = 'https://pickipedia.xyz/'                     # where a band's page is, as a presumed credit's source says
TEMPLATE = 'Template:MusicianInfo'
# The picture a musician's page gives for them: {{MusicianInfo|image=Some file.jpg|...}}, with or without "File:".
PORTRAIT = re.compile(r'\{\{\s*MusicianInfo\b[^{}]*?\|\s*image\s*=\s*(?:File:|Image:)?\s*([^|{}\[\]<>\n]+)', re.S | re.I)
# What to call a picker where the whole name won't go, as their page says: {{MusicianInfo|short_names=Justin Holmes; JM
# Holmes; JMH}} (Justin, #connectome, 4 Dec 2026, 02:54Z: "a system for determining short names, defined on the
# picker's page on the wiki"). Nothing here makes one up: a page that gives none has none.
SHORT_NAMES = re.compile(r'\{\{\s*MusicianInfo\b.*?\|\s*short_names\s*=\s*([^|{}\[\]<>\n]+)', re.S | re.I)


def short_names(text, title=''):
    """The short names a musician page's wikitext gives, as written, in the page's order: split at semicolons (at
    commas where there is no semicolon), none of them the page's own name, none twice, six at most."""
    m = SHORT_NAMES.search(text or '')
    if not m:
        return []
    said = m.group(1)
    out = []
    for name in (said.split(';') if ';' in said else said.split(',')):
        name = ' '.join(name.split())
        if name and name != title and name not in out and len(name) <= 40:
            out.append(name)
    return out[:6]
VIEWER = '/bacon'                      # the big graph's page (Justin, 16 Nov 2026); its files: assets/connectome/
ICON = '/index.php?title=Special:Redirect/file/Instrument-icon-{}.png'
UA = 'PickiPedia-connectome-card/1.0'
# The track a song page plays in Rabbithole: the first parameter of its {{Listen in Rabbithole}}; or, since
# the song pages state their cut (HearThatWhistleBlow), the cid of that page's {{Studio cut}}.
LISTEN = re.compile(r'\{\{\s*Listen[ _]in[ _]Rabbithole\s*\|\s*([A-Za-z0-9]{20,})\s*[|}]')
STUDIO_CUT_CID = re.compile(r'\{\{\s*Studio[ _]cut\b[^}]*?\bcid\s*=\s*([A-Za-z0-9]{20,})', re.S)

GOLD = '#eda100'                        # a Permanent Release, and nothing else: a studio track
GREEN = '#2a9441'                       # a Permanent Release that is a night: a show
BLUE = '#2f6fb3'                        # a Full Release: a studio track
INK2 = '#52514e'                        # a Full Release that is a show
SHUT = '#898781'                        # the rest: counted, not vouched for
PAPER = '#fcfcfb'
INK = '#0b0b0b'
RANK = {'record': 1, 'show': 2, 'track': 3}
WEIGHT = {'track': 1, 'show': 2, 'record': 3}
MAX_CROWD = 12
NAMED = 4                                # who a card names round its picker: as many as the featured four were
FS = 22.0                               # font size, in the card's own units (it scales to its box)
C = (320.0, 220.0)                      # the centre

# arthel names a song by its file; where the record's track list calls it something
# else, the record's name wins (4masks, track 10, is "Victory").
ARTHEL_TITLES = {'victory-ff7': 'Victory'}


def arthel_titles(songs_dir):
    """arthel's own name for each song whose file is called something else: its primary_display_name, where
    that is not the file's name in other letters. Vowel Sounds' track 2 is hohw.yaml and track 8 bank-run.yaml:
    called "Hohw" and "Bank Run", neither found its Song page, so neither played (19 Dec 2026)."""
    try:
        import yaml
    except ImportError:
        return {}
    out = {}
    for fn in sorted(os.listdir(songs_dir)) if os.path.isdir(songs_dir) else []:
        if not fn.endswith('.yaml'):
            continue
        slug = fn[:-len('.yaml')]
        try:
            with open(os.path.join(songs_dir, fn), encoding='utf-8') as f:
                name = ((yaml.safe_load(f) or {}).get('primary_display_name') or '')
        except (OSError, yaml.YAMLError, AttributeError):
            continue
        name = name.strip() if isinstance(name, str) else ''
        if name and song_letters(name) != song_letters(slug.replace('-', ' ')):
            out[slug] = name
    return out


# ---------------------------------------------------------------------------
# The wiki
# ---------------------------------------------------------------------------

class Wiki:
    """What the card needs from PickiPedia, read through its API."""

    def __init__(self, base):
        self.base = base.rstrip('/') + '/'

    def api(self, **q):
        q['format'] = 'json'
        req = urllib.request.Request(self.base + 'api.php?' + urllib.parse.urlencode(q),
                                     headers={'User-Agent': UA})
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.load(r)

    def raw(self, title):
        req = urllib.request.Request(self.base + 'index.php?' + urllib.parse.urlencode(
            {'title': title, 'action': 'raw'}), headers={'User-Agent': UA})
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.read().decode('utf-8')

    def epoch(self):
        """The day the DRM period begins, "2001-07-20": what the epoch's own page defines (connectome_graph.EPOCH_PAGE,
        epoch_from), as far as a person has verified it, so a day a bot proposed waits for one (Justin, #connectome,
        20 Dec 2026, 02:24Z: "a page about the FLAC epoch, with the date defined there, rather than hard-coded").
        '' while the page isn't there or gives none; a wiki that can't be reached fails the build as for any page."""
        try:
            text = self.raw(connectome_graph.EPOCH_PAGE)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return ''
            raise
        return connectome_graph.epoch_from(connectome_store.verified_text(text))

    def resolve(self, names):
        """name -> (the title the wiki shows for it, whether that page exists)."""
        out = {}
        names = sorted(set(names))
        for i in range(0, len(names), 50):
            batch = names[i:i + 50]
            q = self.api(action='query', titles='|'.join(batch), redirects=1)['query']
            norm = {x['from']: x['to'] for x in q.get('normalized', [])}
            red = {x['from']: x['to'] for x in q.get('redirects', [])}
            missing = {p['title'] for p in q.get('pages', {}).values() if 'missing' in p or 'invalid' in p}
            for n in batch:
                t = norm.get(n, n)
                t = red.get(t, t)
                out[n] = (t, t not in missing)
        return out

    def listens(self, titles):
        """title -> the track that page says to play in Rabbithole, for the pages that say one."""
        out = {}
        titles = sorted(set(titles))
        for i in range(0, len(titles), 50):
            q = self.api(action='query', titles='|'.join(titles[i:i + 50]), prop='revisions', rvprop='content',
                         rvslots='main', formatversion=2)['query']
            for page in q.get('pages', []):
                revs = page.get('revisions') or []
                text = revs[0]['slots']['main'].get('content', '') if revs else ''
                m = LISTEN.search(text)
                # (a cut its page leaves off Rabbithole is never what the page plays: the first cut with a track that isn't)
                cid = m.group(1) if m else next((c['cid'] for c in studio_cuts_from(text) if c['cid'] and not c['omit']
                                                 and re.fullmatch(r'[A-Za-z0-9]{20,}', c['cid'])), None)
                if cid:
                    out[page['title']] = cid
        return out

    def musician_pages(self):
        out, cont = [], {}
        while True:
            q = self.api(action='query', list='embeddedin', eititle=TEMPLATE, einamespace=0,
                         eilimit=500, **cont)
            out += [p['title'] for p in q['query']['embeddedin']]
            if 'continue' not in q:
                return out
            cont = {'eicontinue': q['continue']['eicontinue']}

    def bacon_pages(self):
        """The pages that ask for a bacon graph of their own: those that carry {{Bacon graph of this page}},
        in any namespace."""
        out, cont = [], {}
        while True:
            q = self.api(action='query', list='embeddedin', eititle=PAGE_TEMPLATE, eilimit=500, **cont)
            out += [p['title'] for p in q['query']['embeddedin']]
            if 'continue' not in q:
                return out
            cont = {'eicontinue': q['continue']['eicontinue']}

    def links(self, titles):
        """title -> the main-namespace pages it links to, as the page writes them (redirects not yet followed)."""
        out = {}
        for t in sorted(set(titles)):
            cont, got = {}, []
            while True:
                q = self.api(action='query', titles=t, prop='links', plnamespace=0, pllimit='max',
                             formatversion=2, **cont)
                for page in q['query'].get('pages', []):
                    got += [x['title'] for x in page.get('links', [])]
                if 'continue' not in q:
                    break
                cont = {'plcontinue': q['continue']['plcontinue']}
            out[t] = got
        return out

    def musician_texts(self, titles):
        """title -> its wikitext, for the musician pages: read once, for their pictures and their short names."""
        titles = sorted(set(titles))
        kept = getattr(self, '_musician_texts', None)
        if kept is not None and kept[0] == titles:
            return kept[1]
        out = {}
        for i in range(0, len(titles), 50):
            q = self.api(action='query', titles='|'.join(titles[i:i + 50]), prop='revisions', rvprop='content',
                         rvslots='main', formatversion=2)['query']
            for page in q.get('pages', []):
                revs = page.get('revisions') or []
                out[page['title']] = revs[0]['slots']['main'].get('content', '') if revs else ''
        self._musician_texts = (titles, out)
        return out

    def portraits(self, titles):
        """title -> the file its {{MusicianInfo}} gives as image=, for the pages that give one. The page says which
        picture is the picker's; nothing here chooses one."""
        out = {}
        for title, text in self.musician_texts(titles).items():
            m = PORTRAIT.search(text)
            if m and m.group(1).strip():
                out[title] = m.group(1).strip()
        return out

    def short_names(self, titles):
        """title -> the short names its {{MusicianInfo}} gives as short_names=, for the pages that give any."""
        out = {}
        for title, text in self.musician_texts(titles).items():
            names = short_names(text, title)
            if names:
                out[title] = names
        return out

    def instruments(self):
        q = self.api(action='ask', query='[[Primary instrument::+]]|?Primary instrument|limit=1000')
        out = {}
        for row in (q.get('query', {}).get('results') or {}).values():
            v = row['printouts'].get('Primary instrument') or []
            if v:
                out[row['fulltext']] = v[0]['fulltext'].lower()
        return out

    def studio_cuts(self):
        """The song pages that state a cut: title -> [{'record', 'number', 'cid', 'cast': {name: roles}}],
        one entry per {{Studio cut}} on the page. The page is the source here (track precedence, as the
        schema consensus has it); the store's credits fill the songs these don't reach."""
        titles, cont = [], {}
        while True:
            q = self.api(action='query', list='embeddedin', eititle='Template:Studio cut',
                         eilimit=500, eifilterredir='nonredirects', **cont)
            titles += [p['title'] for p in q['query']['embeddedin']]
            if 'continue' not in q:
                break
            cont = {'eicontinue': q['continue']['eicontinue']}
        out = {}
        for i in range(0, len(titles), 50):
            q = self.api(action='query', titles='|'.join(titles[i:i + 50]), prop='revisions', rvprop='content',
                         rvslots='main', formatversion=2)['query']
            for page in q.get('pages', []):
                revs = page.get('revisions') or []
                text = revs[0]['slots']['main'].get('content', '') if revs else ''
                cuts = studio_cuts_from(text)
                writers = writers_from(text)
                charts = chartifacts_from(text, cuts)
                for c in cuts:
                    c['writers'] = writers
                    c['charts'] = charts.get(c['cid'], [])
                if cuts:
                    out[page['title']] = cuts
        return out

    def song_texts(self):
        """title (without "Song:") -> its wikitext, for every page with a {{Song}} box: read once a build."""
        kept = getattr(self, '_song_texts', None)
        if kept is not None:
            return kept
        titles, cont = [], {}
        while True:
            q = self.api(action='query', list='embeddedin', eititle='Template:Song', eilimit=500,
                         eifilterredir='nonredirects', **cont)
            titles += [p['title'] for p in q['query']['embeddedin']]
            if 'continue' not in q:
                break
            cont = {'eicontinue': q['continue']['eicontinue']}
        out = {}
        for i in range(0, len(titles), 50):
            q = self.api(action='query', titles='|'.join(titles[i:i + 50]), prop='revisions', rvprop='content',
                         rvslots='main', formatversion=2)['query']
            for page in q.get('pages', []):
                revs = page.get('revisions') or []
                out[page['title'][len('Song:'):] if page['title'].startswith('Song:') else page['title']] = \
                    revs[0]['slots']['main'].get('content', '') if revs else ''
        self._song_texts = out
        return out

    def song_authors(self):
        """Who wrote each song, as its page's {{Song}} says: title -> its composers as written, or 'traditional' where
        the page says the tradition carries it (Template:Song: composer=, traditional=yes). A page that says neither
        is left out: nobody is guessed."""
        said = {t: authors_from(text) for t, text in self.song_texts().items()}
        return {t: by for t, by in said.items() if by}

    def song_originals(self):
        """Whose each song is, for those who cover it (Justin, #connectome, 23 Dec 2026, 23:45Z, of original= on the
        Song page): title -> [the act, the song's other names (also=) ...]. A page that names no act is left out."""
        said = {t: original_from(text) for t, text in self.song_texts().items()}
        return {t: of for t, of in said.items() if of}

    def record_artists(self, titles):
        """Who a record page's {{Record}} names as the artist: title -> name. The recording artist of a
        cut's track is the node a route home points at (Justin, #connectome, 15 Nov 2026)."""
        out = {}
        for i in range(0, len(titles), 50):
            q = self.api(action='query', titles='|'.join(titles[i:i + 50]), prop='revisions', rvprop='content',
                         rvslots='main', formatversion=2)['query']
            for page in q.get('pages', []):
                revs = page.get('revisions') or []
                text = revs[0]['slots']['main'].get('content', '') if revs else ''
                m = re.search(r'\|\s*artist\s*=\s*([^\n|}]+)', text)
                if m:
                    out[page['title']] = m.group(1).strip()
        return out

    def record_art(self, titles):
        """The file a record page's {{Record|art=}} names: title -> file name (no File: prefix)."""
        out = {}
        for i in range(0, len(titles), 50):
            q = self.api(action='query', titles='|'.join(titles[i:i + 50]), prop='revisions', rvprop='content',
                         rvslots='main', formatversion=2)['query']
            for page in q.get('pages', []):
                revs = page.get('revisions') or []
                text = revs[0]['slots']['main'].get('content', '') if revs else ''
                m = re.search(r'\{\{\s*Record\b[^{}]*?\|\s*art\s*=\s*([^\n|}]+)', text)
                if m and m.group(1).strip():
                    out[page['title']] = re.sub(r'^(?:File|Image):', '', m.group(1).strip())
        return out

    def instrument_icons(self):
        """The instruments the wiki keeps an icon for: the names after Instrument-icon-."""
        q = self.api(action='query', list='allimages', aiprefix='Instrument-icon-', ailimit=100)
        return {i['name'].split('Instrument-icon-')[-1].replace('.png', '')
                for i in q.get('query', {}).get('allimages', [])}


def studio_cuts_from(text):
    """The {{Studio cut}} blocks of a page's wikitext: their record, number, cid, and each person's roles.
    The store writes roles "; "-joined; a page writes them with commas, so they arrive in the store's shape.
    `omit`: the cut says omit_on_rabbithole (any word but no, 0 or false, as Module:Studio sessions reads it)."""
    cuts = []
    for m in re.finditer(r'\{\{\s*Studio[ _]cut\b(.*?)\}\}', text, re.S):
        fields, cast = {}, {}
        for line in m.group(1).split('\n'):
            k, _, v = line.strip().lstrip('|').partition('=')
            k, v = k.strip(), v.strip()
            if not k:
                continue
            if k in ('record', 'number', 'cid', 'recorded', 'omit_on_rabbithole'):
                fields[k] = v
            elif k not in ('studio', 'recorded', 'engineer', 'status', 'note', 'cut', 'blockheight') and v:
                cast[k] = re.sub(r'\s*,\s*', '; ', v)
        cuts.append({'record': fields.get('record', ''), 'number': fields.get('number', ''),
                     'cid': fields.get('cid', ''), 'recorded': fields.get('recorded', ''), 'cast': cast,
                     'omit': fields.get('omit_on_rabbithole', '').lower() not in ('', 'no', '0', 'false')})
    return cuts


def omitted_cuts(cuts):
    """The cuts the Song pages leave off Rabbithole (Justin, #connectome, 21 Dec 2026, 02:10Z: "I'd like to omit the
    version of Bank Run from the Nanny State Fiddler single entirely. Can we have an omit_on_rabbithole setting?"), as
    studio_cuts gives them: {(record, song_key(song))}, the record as the cut names it, folded."""
    return {(' '.join(c['record'].casefold().split()), song_key(title[len('Song:'):] if title.startswith('Song:') else title))
            for title, cs in cuts.items() for c in cs if c.get('omit') and c.get('record')}


def without_omitted(pairs, whole, left_off):
    """The pairs with each cut left off Rabbithole (omitted_cuts) taken off its record: its track out of every pair's
    tracks on that record, and a pair that shared only such tracks there out altogether, so nobody is joined by it and
    no bacon graph draws or plays it. A pair on the record with no tracks named (the record as a whole) stands."""
    out = []
    for p in pairs:
        d = whole.get(p['target']) or {}
        rec = ' '.join(str(d.get('title') or '').casefold().split())
        if not p.get('tracks') or not rec or not any(r == rec for r, _ in left_off):
            out.append(p)
            continue
        kept = [tr for tr in p['tracks'] if (rec, song_key(song(p['target'], tr))) not in left_off
                and (rec, song_key((list(tr) + ['', '', ''])[2])) not in left_off]
        if kept:
            out.append(dict(p, tracks=kept) if len(kept) < len(p['tracks']) else p)
    return out


def chartifacts_from(text, cuts=()):
    """The {{Chartifact}} blocks of a song page, each given to its cut: the cid its `cut=` names, or, where it names
    none, the page's only studio cut (Template:Chartifact's own rule). On a page of two cuts a chartifact naming
    neither is no cut's, and is left out. -> {cid: [[section, kind, picker, instrument], ...]}, in page order."""
    out = {}
    cids = [c['cid'] for c in cuts if c.get('cid')]
    for m in re.finditer(r'\{\{\s*Chartifact\b(.*?)\}\}', text, re.S):
        f = {}
        for part in m.group(1).split('|'):
            k, _, v = part.partition('=')
            if k.strip():
                f[k.strip()] = re.sub(r'\s+', ' ', v).strip()
        cid = f.get('cut') or (cids[0] if len(cids) == 1 else '')
        if cid and f.get('picker'):
            out.setdefault(cid, []).append([f.get('section', ''), f.get('kind', ''), f['picker'], f.get('instrument', '')])
    return out


def writers_from(text):
    """Who a song page's {{Song|composer=}} says wrote it, as written: "Justin Holmes", "[[A|a]] and B" -> A, B.
    A traditional song has nobody here, and nobody is guessed."""
    m = re.search(r'\{\{\s*Song\b[^{}]*?\|\s*composer\s*=\s*((?:\[\[[^\]]*\]\]|[^\n|{}\[])*)', text)
    if not m:
        return []
    said = re.sub(r'\[\[([^\]|]*)(?:\|[^\]]*)?\]\]', r'\1', m.group(1))             # a link: the page it names
    return [n.strip() for n in re.split(r'\s*(?:,|;|&|/|\band\b)\s*', said) if n.strip()]


def song_key(name):
    """A song's name as two spellings of it agree: lower case, no accents, letters and digits only ("Barlows Jig" and
    "Barlow's Jig" are one song)."""
    plain = ''.join(c for c in unicodedata.normalize('NFKD', (name or '').lower()) if not unicodedata.combining(c))
    return re.sub(r'[\W_]+', '', plain)


def authors_from(text):
    """Who a song page says wrote it: its composers as written (writers_from), else 'traditional' where its {{Song}}
    says traditional=yes, else None. The composer is the one the template shows where a page says both."""
    by = writers_from(text)
    if by:
        return by
    m = re.search(r'\{\{\s*Song\b[^{}]*?\|\s*traditional\s*=\s*(?:yes|true|1)\s*(?:\||\}\})', text, re.I)
    return 'traditional' if m else None


def original_from(text):
    """Whose song a song page says it is, [the act, the song's other names ...], by its {{Song|original=|also=}}; None
    where it names no act. The act is one name whatever is in it ("Flatt & Scruggs"); a link is the page it names."""
    said = {}
    for field in ('original', 'also'):
        m = re.search(r'\{\{\s*Song\b[^{}]*?\|\s*' + field + r'\s*=[ \t]*((?:\[\[[^\]]*\]\]|[^\n|{}\[])*)', text)
        said[field] = re.sub(r'\[\[([^\]|]*)(?:\|[^\]]*)?\]\]', r'\1', m.group(1)).strip() if m else ''
    return [said['original']] + [n.strip() for n in said['also'].split(',') if n.strip()] if said['original'] else None


def featured_from(wikitext, today):
    """The [[links]] under the newest `== YYYY-MM ==` heading that has begun by today."""
    month = today.strftime('%Y-%m')
    best = None
    for m in re.finditer(r'^==\s*(\d{4}-\d{2})\s*==\s*$(.*?)(?=^==[^=]|\Z)', wikitext, re.M | re.S):
        if m.group(1) <= month and (best is None or m.group(1) > best[0]):
            best = (m.group(1), m.group(2))
    if not best:
        return None, []
    names = re.findall(r'^\*\s*\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]', best[1], re.M)
    return best[0], [n.strip().replace('_', ' ') for n in names]


# ---------------------------------------------------------------------------
# The store, in the wiki's names
# ---------------------------------------------------------------------------

def song(target, t):
    """A track as the card names it: arthel's file names become song titles."""
    source, position, title = (list(t) + ['', '', ''])[:3]
    if target.startswith('arthel:') and title:
        return ARTHEL_TITLES.get(title, title.replace('-', ' ').title())
    return title or re.sub(r'^\d+\s+', '', position or '')


def describe(p, targets):
    """What two played together, in a few words: the songs, then the record or the show."""
    title, when, artist = targets.get(p['target'], (p['target'], '', ''))
    where = f"{artist}, {when}" if p['target'].startswith(('lma:', 'arthel:show:')) and artist else \
        (title or p['target']) + (f", {when}" if when else '')
    songs = [s for s in (song(p['target'], t) for t in p.get('tracks', [])[:2]) if s]
    return ('“' + '”, “'.join(songs) + '”, ' if songs else '') + where


class Store:
    def __init__(self, pairs, targets, groups, alias, tiers=None, shows=None):
        """alias: a source's spelling -> the name the card uses. tiers: target -> 2, 1 or 0 (connectome_graph.tier).
        shows: the targets that are shows (the store's own kinds); not given, those any pair calls a show."""
        self.targets, self.groups = targets, groups
        self.tiers = tiers or {}
        self.shows = set(shows) if shows is not None else {p['target'] for p in pairs if p['kind'] == 'show'}
        self.raw = defaultdict(set)
        self.pairs = []
        for p in pairs:
            a, b = alias.get(p['a'], p['a']), alias.get(p['b'], p['b'])
            self.raw[a].add(p['a'])
            self.raw[b].add(p['b'])
            if a == b:
                continue                                    # two spellings of one picker
            self.pairs.append(dict(p, a=a, b=b))
        self.by = defaultdict(list)                         # name -> [(other, pair)]
        for p in self.pairs:
            self.by[p['a']].append((p['b'], p))
            self.by[p['b']].append((p['a'], p))

    def evidence(self, x, y=None):
        """Each time x played with y (or with anyone): one per show or record, its closest kind."""
        ev = defaultdict(dict)
        for o, p in self.by[x]:
            if p['kind'] not in RANK or (y is not None and o != y):
                continue
            g = self.groups.get(p['target'], p['target'])
            cur = ev[o].get(g)
            if cur is None or RANK[p['kind']] > RANK[cur['kind']]:
                ev[o][g] = {'kind': p['kind'], 'text': describe(p, self.targets), 'target': p['target'],
                            'songs': [s for s in (song(p['target'], t) for t in p.get('tracks', [])) if s],
                            'tier': self.tiers.get(p['target'], connectome_graph.tier(p['target'])),
                            'show': p['target'] in self.shows}
        out = {}
        for o, gs in ev.items():
            lst = sorted(gs.values(), key=lambda e: (-e['tier'], -RANK[e['kind']], e['text']))
            with_ = [e for e in lst if e['kind'] != 'record'] or lst     # played with, when they have
            tier = max(e['tier'] for e in with_)
            out[o] = {'list': lst, 'kind': max((e['kind'] for e in lst), key=RANK.get), 'tier': tier,
                      # the freest thing they share is a night, and no cut is as free: its line is a show's colour
                      'show': all(a_show(e) for e in with_ if e['tier'] == tier)}
        return out if y is None else out.get(y)

    def path(self, s, t):
        """Fewest hops first; among those, the closest links. Same-record counts; same-show-apart doesn't."""
        if s == t:
            return []
        dist, prev, heap = {s: (0, 0)}, {}, [(0, 0, s)]
        while heap:
            h, w, u = heapq.heappop(heap)
            if (h, w) > dist.get(u, (h, w)):
                continue
            if u == t:
                break
            best = {}
            for o, p in self.by[u]:
                if p['kind'] in WEIGHT and (o not in best or WEIGHT[p['kind']] < best[o]):
                    best[o] = WEIGHT[p['kind']]
            for o, k in best.items():
                c = (h + 1, w + k)
                if c < dist.get(o, (math.inf, math.inf)):
                    dist[o], prev[o] = c, u
                    heapq.heappush(heap, (c[0], c[1], o))
        if t not in dist:
            return None
        hops, c = [], t
        while c != s:
            hops.append((prev[c], c))
            c = prev[c]
        return hops[::-1]


# ---------------------------------------------------------------------------
# One card
# ---------------------------------------------------------------------------

def pol(r, deg):
    a = math.radians(deg)
    return (C[0] + r * math.cos(a), C[1] + r * math.sin(a))


def tw(s, fs=None, bold=False):
    return (0.56 if bold else 0.5) * (fs or FS) * len(s)     # Georgia, roughly


def hits(a, b, pad=4):
    return not (a[2] + pad < b[0] or b[2] + pad < a[0] or a[3] + pad < b[1] or b[3] + pad < a[1])


def seg_dist(p, a, b):
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    t = max(0, min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / ((dx * dx + dy * dy) or 1)))
    return math.dist(p, (ax + t * dx, ay + t * dy))


def ang(pt):
    return math.degrees(math.atan2(pt[1] - C[1], pt[0] - C[0])) % 360


def apart(a, b):
    return min(abs(a - b) % 360, 360 - abs(a - b) % 360)


def song_letters(title):
    """A song's name as its letters and figures alone, for telling a slug's spelling of it from its page's:
    "Song:The Place to Which I'll Return, Someday" and "The Place To Which Ill Return Someday" are both
    theplacetowhichillreturnsomeday."""
    title = title[len('Song:'):] if title.startswith('Song:') else title
    plain = unicodedata.normalize('NFKD', title).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]', '', plain)


def page_url(name):
    return '/wiki/' + urllib.parse.quote(name.replace(' ', '_'))


def viewer(**q):
    return VIEWER + '?' + urllib.parse.urlencode(q)


def attr(s):
    return escape(str(s), quote=True)


def line_svg(a, b, **kw):
    attrs = ' '.join(f'{k.replace("_", "-")}="{attr(v)}"' for k, v in kw.items())
    return f'<line x1="{a[0]:.1f}" y1="{a[1]:.1f}" x2="{b[0]:.1f}" y2="{b[1]:.1f}" {attrs}/>'


def trim_svg(a, b, ra, rb):
    d = math.dist(a, b) or 1
    ux, uy = (b[0] - a[0]) / d, (b[1] - a[1]) / d
    return (a[0] + ux * ra, a[1] + uy * ra), (b[0] - ux * rb, b[1] - uy * rb)


def tip_box(lines, x, y, box):
    """A hover note, kept inside the card's box (x0, y0, x1, y1); the first line bold."""
    x0, y0, x1, y1 = box
    maxc = int((x1 - x0 - 8) / (0.52 * FS))
    lines = [ln if len(ln) <= maxc else ln[:maxc - 1] + '…' for ln in lines]
    w = max(tw(ln, bold=(i == 0)) for i, ln in enumerate(lines))
    h = FS * 1.2 * len(lines)
    cx = min(max(x, x0 + 4 + w / 2), x1 - 4 - w / 2)
    ty = y - 14 - h + FS if y - 14 - h > y0 + 2 else y + 14 + FS
    spans = ''.join(f'<tspan x="{cx:.1f}" dy="{0 if i == 0 else FS * 1.2:.1f}"'
                    + (' font-weight="bold"' if i == 0 else '') + f'>{escape(ln)}</tspan>'
                    for i, ln in enumerate(lines))
    return (f'<g class="cc-tip"><rect x="{cx - w / 2 - 5:.1f}" y="{ty - FS - 2:.1f}" width="{w + 10:.1f}" '
            f'height="{h + 6:.1f}" rx="4" fill="{PAPER}" stroke="#a2a9b1"/>'
            f'<text x="{cx:.1f}" y="{ty:.1f}" text-anchor="middle" fill="{INK}">{spans}</text></g>')


# The start of every card's key: the five lines, as the card and the big graph draw them (the classes are in
# ext.pickipediaContent.connectome.css). Each card ends it with a line of its own.
KEY_LINES = ('<div class="cc-legend">'
             '<span class="cc-key cc-gold"></span> <a href="/wiki/PickiPedia:Release_Types">Permanent</a> track '
             '<span class="cc-key cc-green"></span> Permanent show: an etree tape, or Creative Commons<br>'
             '<span class="cc-key cc-blue"></span> Full track '
             '<span class="cc-key cc-ink"></span> Full show: no DRM '
             '<span class="cc-key cc-rest"></span> the rest<br>')


def hue(tier, show):
    """The colour of a kind of connection, as the big graph draws it (connectome-core.js, shade; Justin, #connectome,
    27 Nov 2026, 23:20Z: "more colors to differentiate the various types of connection"): a Permanent track gold, a
    Permanent show green (28 Nov, 00:52Z: "let's use green instead of ember"), a Full track blue, a Full show ink."""
    return (GREEN if show else GOLD) if tier == 2 else (INK2 if show else BLUE)


def a_show(e):
    """Whether what two share is a night: a show, or a sit-in on one song of a tape."""
    return bool(e.get('show')) or e.get('kind') == 'show'


def strokes_svg(a, b, tier, loose, lit, show=False):
    """A line by what it stands on: gold or green for a Permanent Release, blue or ink for a Full one (hue), dotted for
    the rest. Each kind a little lighter than the one before, so what comes first is seen first; gold a quarter heavier
    than it was (Justin, 28 Nov 2026, 00:52Z: "make the gold lines a little bolder")."""
    if loose or tier == 0:
        return line_svg(a, b, stroke=SHUT, stroke_width=2 if lit else 1.2, stroke_dasharray='1 5', stroke_linecap='round')
    if tier == 2 and lit:
        return (line_svg(a, b, stroke=hue(2, show), stroke_width=8, opacity='.6', stroke_linecap='round')
                + line_svg(a, b, stroke=INK, stroke_width=2, stroke_linecap='round'))
    if tier == 2:
        return line_svg(a, b, stroke=hue(2, show), stroke_width=2 if show else 2.8, stroke_linecap='round')
    return line_svg(a, b, stroke=hue(1, show), stroke_width=2 if lit else (1.2 if show else 1.4), stroke_linecap='round')


NOTE = ('<circle r="21" fill="%s" stroke="%s" stroke-width="1.5"/>' % (PAPER, INK) +
        '<g fill="%s">' % INK +
        '<ellipse cx="-3.5" cy="7" rx="5" ry="3.8" transform="rotate(-18 -3.5 7)"/>' +
        '<rect x="1.2" y="-13" width="2.4" height="20"/>' +
        '<path d="M1.2 -13 q 7.5 1.5 7.5 7 q 0 -3.4 -7.5 -4.4 z"/></g>')


RABBIT = ('<circle r="21" fill="%s" stroke="%s" stroke-width="1.5"/>' % (PAPER, INK) +
          '<g fill="%s" transform="translate(1 2)">' % INK +
          '<ellipse cx="-5" cy="-12" rx="2.2" ry="6.5" transform="rotate(-8 -5 -12)"/>'
          '<ellipse cx="-1" cy="-11" rx="2.2" ry="6.5" transform="rotate(22 -1 -11)"/>'
          '<ellipse cx="3" cy="5" rx="9" ry="6.5"/><circle cx="7" cy="5" r="6"/>'
          '<circle cx="-6" cy="-2" r="5.2"/><circle cx="13" cy="2" r="2.6"/>'
          '<ellipse cx="-2" cy="11" rx="4.5" ry="1.8"/>'
          '<circle cx="-7.6" cy="-3" r="1" fill="%s"/></g>' % PAPER)


def plays_here(target, show=False):
    """Is there something of this to play here, as connectome-core.js's plays(): a track of ours off the wiki, a
    video, a record of cryptograss's own, a tape on archive.org, a side of a 78 there."""
    t = str(target or '')
    return (t.startswith(('release:', 'video:')) or (t.startswith('arthel:') and not show)
            or (t.startswith('lma:') and show) or (t.startswith('78:') and not show))


def standing(kind, tier, show=False, plays=False):
    """Justin's order (#connectome, 15 Nov 2026), as connectome-core.js's standing(): 1 Creative Commons
    studio tracks, 2 Creative Commons shows, 3 DRM-free studio tracks, 4 other shows; then a track not known
    to be free, then a record two are only both on. show: the thing is a show, though the two may be on one
    song of it (a sit-in on a tape is a show, not a studio track). plays: there is something of it to play here
    (plays_here); among the DRM-free studio tracks such a one comes first (Justin, 19 Dec 2026, 23:25Z: what has
    "a Great78 release" is "still listenable", and comes before what only has "a physical release")."""
    if kind not in ('track', 'show'):
        return 0
    if show or kind == 'show':
        return 4 if tier == 2 else 2
    return 5 if tier == 2 else ((3.5 if plays else 3) if tier == 1 else 1)


def song_key(name):
    """A song's name as two spellings of it agree ("Barlow's Jig", "Barlows Jig"): connectome-core.js's songKey()."""
    s = unicodedata.normalize('NFKD', str(name or '').lower())
    s = ''.join(ch for ch in s if not unicodedata.combining(ch) and ch not in "'\u2019")
    return ' '.join(re.sub(r'[\W_]+', ' ', s).split())


def owners(graph):
    """Whose each record is and who wrote each song, by name, from graph.json: target -> {name}, the pickers who
    made it (its made); (target, song_key) -> {name}, whoever the song's page says wrote it, of those on the cut."""
    people = [p[0] for p in graph.get('people', [])]
    music = graph.get('music', [])
    made = {m[0]: {people[i] for i in ids} for m, ids in zip(music, graph.get('made', []))}
    wrote = defaultdict(set)
    for c in (graph.get('songcast') or {}).values():
        for mi in c.get('on', []):
            wrote[(music[mi][0], song_key(c['song']))] |= {people[w] for w in c.get('writers', [])}
    return made, dict(wrote)


def closest(store, center, nb, want=NAMED, cap=2, made=None, wrote=None):
    """Who a card names round its picker: down those they played with by Justin's order, each by the best
    record or show they share that hasn't already brought in `cap` others (Justin, #connectome, 15 Nov 2026:
    "only at most two 1-hop connections from any given record or show, unless there are no other connecting
    objects available"); those whose every one is full come after, in their own order.

    Of those who'd come in as near the front by one record, its recording artist first, then a writer of the
    song (Justin, #connectome, 15 Nov 2026, 07:29Z: "1. the recording artist who made it, 2. the song writer if
    they're on the track, 3. another person from the ensemble"), as connectome-core.js's fewPer(). made and
    wrote: owners()."""
    made, wrote = made or {}, wrote or {}

    def claim(o, e):
        if e['kind'] != 'track' or e.get('show'):
            return 2
        if o in made.get(e['target'], ()):
            return 0
        return 1 if any(o in wrote.get((e['target'], song_key(s)), ()) for s in e.get('songs', ())) else 2

    def ways(o):
        return [(standing(e['kind'], e['tier'], e.get('show', False), plays_here(e['target'], e.get('show', False))),
                 store.groups.get(e['target'], e['target']), claim(o, e))
                for e in nb[o]['list']]
    order = sorted(nb, key=lambda o: (-max(w[0] for w in ways(o)), -len(nb[o]['list']), o))
    used, out, left = defaultdict(int), [], list(order)
    while left and len(out) < want:
        pick = None
        for i, o in enumerate(left):
            room = [w for w in ways(o) if used[w[1]] < cap]
            if room:
                best = max(room, key=lambda w: (w[0], -w[2]))
                if pick is None or (best[0], -best[2]) > (pick[1][0], -pick[1][2]):
                    pick = (i, best)
        if pick is None:
            break
        used[pick[1][1]] += 1
        out.append(left.pop(pick[0]))
    return out + left[:max(0, want - len(out))]


def card(center, store, has_page, inst, named=None, made=None, wrote=None):
    """The card's HTML for one picker, or None when the store has nobody they played with. named: who it
    names round them, in order (closest() when not given, with made and wrote)."""
    nb = store.evidence(center)
    nb = {o: d for o, d in nb.items() if d['kind'] in ('track', 'show')}   # played *with*
    if not nb:
        return None

    def hop_ev(a, b):
        e = store.evidence(a, b)
        return e['list'][0] if e else None

    ring = [n for n in (closest(store, center, nb, made=made, wrote=wrote) if named is None else named) if n in nb and n != center]
    pos = {}
    if ring:
        step = 360 / len(ring)
        for i, n in enumerate(ring):                 # a quarter step past noon: nobody at noon or six
            pos[n] = pol(120, -90 + step / 4 + step * i)
    named = ring

    def label_box(n, below=None):
        x, y = pos[n]
        w = tw(n, bold=True)
        if below is None:
            below = y > C[1] + 1
        by = y + 17 + FS * 0.8 if below else y - 17
        return (x, by, (x - w / 2, by - FS * 0.8, x + w / 2, by + FS * 0.25))

    labels = {}
    for n in named:                                  # a name that runs into one already placed flips sides
        lb = label_box(n)
        if any(hits(lb[2], b[2]) for b in labels.values()):
            lb = label_box(n, below=not (pos[n][1] > C[1] + 1))
        labels[n] = lb
    cw = tw(center, FS * 1.25, True)
    boxes = [b[2] for b in labels.values()] + [(C[0] - cw / 2, 266 - FS * 1.25, C[0] + cw / 2, 270)]
    segs = [(C, pos[n]) for n in ring]

    def clear(x, y, pad=6):
        if any(b[0] - pad < x < b[2] + pad and b[1] - pad < y < b[3] + pad for b in boxes):
            return False
        if any(seg_dist((x, y), a, b) < 14 for a, b in segs):
            return False
        return all(math.dist((x, y), p) > 20 for p in pos.values()) and math.dist((x, y), C) > 60

    crowd = sorted((o for o in nb if o not in named),
                   key=lambda o: (-len(nb[o]['list']), -RANK[nb[o]['kind']], o))[:MAX_CROWD]
    taken = [ang(pos[n]) for n in named]
    placed = []
    for i, o in enumerate(crowd):                    # strongest first; each takes the widest gap left
        rings = (150, 180, 210, 240) if i % 2 == 0 else (180, 150, 210, 240)
        best = None
        for a in range(0, 360, 2):
            r = next((r for r in rings if clear(*pol(r, a))), None)
            if r is None:
                continue
            gap = min((apart(a, t) for t in taken), default=180)
            if best is None or gap > best[0]:
                best = (gap, a, r)
        if best:
            pos[o] = pol(best[2], best[1])
            taken.append(best[1])
            placed.append(o)

    def rad(o):
        return 3 + 1.6 * math.sqrt(len(nb[o]['list']))

    fedges = [(center, n, hop_ev(center, n)) for n in ring]

    xs = [C[0]] + [p[0] for p in pos.values()] + [b[0] for b in boxes] + [b[2] for b in boxes]
    ys = [C[1]] + [p[1] for p in pos.values()] + [b[1] for b in boxes] + [b[3] for b in boxes]
    x0, y0, x1, y1 = min(xs) - 14, min(ys) - 14, max(xs) + 14, max(ys) + 14

    def line(a, b, **kw):
        return line_svg(a, b, **kw)

    def trim(a, b, ra, rb):
        return trim_svg(a, b, ra, rb)

    def tip(lines, x, y):
        return tip_box(lines, x, y, (x0, y0, x1, y1))

    def what(n):
        ev = nb[n]['list']
        more = f' (+{len(ev) - 1} more)' if len(ev) > 1 else ''
        return ev[0]['text'] + more

    def focus(n):
        """Click: the big graph, lit on this connection, or on the path when it's two hops. Written as /bacon writes
        it in the address bar once it is there (?a=&b=, which it reads ?from=&to= as too), so a card's way in is the
        same address as the graph's own (Justin, #connectome, 26 Nov 2026, 02:15Z: "Same URLs too")."""
        return attr(viewer(a=center, b=n))

    def dot(n, r):
        x, y = pos[n]
        fill = INK if has_page(n) else PAPER
        return f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{fill}" stroke="{INK}" stroke-width="1.5"/>'

    strokes = strokes_svg

    out = []
    o = out.append
    o(f'<svg xmlns="http://www.w3.org/2000/svg" class="cc" viewBox="{x0:.0f} {y0:.0f} {x1 - x0:.0f} {y1 - y0:.0f}" '
      f'width="100%" font-family="Georgia, serif" font-size="{FS:g}" role="img" '
      f'aria-label="{attr("Who " + center + " has played with")}">')
    # The paper itself is a way in: a click that lands on nothing else opens the big graph on this picker
    # (Justin, #connectome, 15 Nov 2026: "too easy to click ... and not hit anything").
    o(f'<a class="cc-bg" href="{attr(viewer(p=center))}" aria-label="{attr("Explore " + center + " in the connectome")}">'
      f'<rect x="{x0:.0f}" y="{y0:.0f}" width="{x1 - x0:.0f}" height="{y1 - y0:.0f}" fill="{PAPER}"/></a>')
    for n in placed:                                 # the crowd: thin spokes
        o(strokes(C, pos[n], nb[n]['tier'], False, False, nb[n].get('show', False)))
    for a, b, ev in fedges:
        pa = C if a == center else pos[a]
        o(strokes(pa, pos[b], ev['tier'] if ev else 0, not ev or ev['kind'] == 'record', True, bool(ev and ev.get('show'))))
    for n in named:
        x, y = pos[n]
        lx, ly, _ = labels[n]
        r = 10
        ic = ''
        if n in inst:                                # the instrument is the dot
            href = attr(ICON.format(urllib.parse.quote(inst[n])))
            ic = (f'<circle cx="{x:.1f}" cy="{y:.1f}" r="14" fill="{PAPER}" stroke="{INK}" stroke-width="2"/>'
                  f'<image href="{href}" x="{x - 10:.1f}" y="{y - 10:.1f}" width="20" height="20"></image>')
        o(f'<a href="{focus(n)}">{dot(n, r)}{ic}<text class="cc-lab" x="{lx:.1f}" y="{ly:.1f}" '
          f'text-anchor="middle" fill="{INK}" font-weight="bold">{escape(n)}</text></a>')
    o(f'<a href="{attr(viewer(p=center))}"><g transform="translate({C[0]:.0f} {C[1]:.0f})">{RABBIT}</g>'
      f'<text class="cc-lab" x="{C[0]:.0f}" y="266" text-anchor="middle" fill="{INK}" font-weight="bold" '
      f'font-size="1.25em" stroke-width="5px">{escape(center)}</text></a>')
    for a, b, ev in fedges:                          # named pickers: the same hover as the dots, no more
        pa = C if a == center else pos[a]
        x, y = pos[b]
        s, e = trim(pa, (x, y), 23 if a == center else 9, 12)
        if a == center:
            one = what(b) if b in nb else (ev['text'] if ev else '')
        else:
            one = f'via {a}: ' + (ev['text'] if ev else '')
        head = b + (f' · {inst[b]}' if b in inst else '')
        bx = labels[b][2]
        o(f'<g class="cc-h"><a href="{focus(b)}">{line(s, e, **{"class": "cc-hit"})}</a>'
          f'<a href="{focus(b)}"><circle cx="{x:.1f}" cy="{y:.1f}" r="15" fill="transparent"/>'
          f'<rect x="{bx[0]:.1f}" y="{bx[1]:.1f}" width="{bx[2] - bx[0]:.1f}" height="{bx[3] - bx[1]:.1f}" '
          f'fill="transparent"/></a>{tip([head, one], x, y)}</g>')
    for n in placed:                                 # last, so a shown note sits on top
        x, y = pos[n]
        s, e = trim(C, (x, y), 23, rad(n) + 2)
        head = n + (f' · {inst[n]}' if n in inst else '')
        o(f'<g class="cc-h"><a href="{focus(n)}">{line(s, e, **{"class": "cc-hit"})}</a>'
          f'{line(C, (x, y), **{"class": "cc-hi", "stroke": hue(nb[n]["tier"], nb[n].get("show", False)) if nb[n]["tier"] else INK2, "stroke_width": 3.5})}'
          f'<a href="{focus(n)}">{dot(n, rad(n))}<circle cx="{x:.1f}" cy="{y:.1f}" r="9" fill="transparent"/></a>'
          f'{tip([head, what(n)], x, y)}</g>')
    o('</svg>')

    legend = (KEY_LINES +
              'bigger = more times · hollow = no page yet</div>')
    return (f'<div class="connectome-card" data-picker="{attr(center)}">'
            f'<div class="cc-head">Connectome <a class="cc-explore" href="{attr(viewer(p=center))}">⤢ explore</a></div>'
            + ''.join(out) + legend + '</div>')


def card_file(title):
    """Where a page's card is kept: the wiki finds it by the same hash of its title."""
    return hashlib.md5(title.encode('utf-8')).hexdigest() + '.html'


SONG_RING = 120.0                      # the ring a song's cast sits on; wider when the cast is a big one
PAGE_TEMPLATE = 'Template:Bacon graph of this page'   # a page that carries it asks for a graph of its own
PAGE_MOST = 16                          # the most a page's graph names round it; the rest are counted under it
PAGE_WIDE = 440                         # a page's graph is never narrower, so a note's line isn't cut short
HOME = 'Justin Myles Holmes'            # whose way each picker on a page's graph is given: how far from cryptograss


def song_cut(whole, tiers, pages, target):
    """What a song's card says about the cut it draws: its record, when, its page, its release kind."""
    d = whole.get(target, {})
    return {'target': target, 'tier': tiers.get(target, connectome_graph.tier(target, d.get('formats'))),
            'title': d.get('title') or target, 'date': d.get('date') or '', 'artist': d.get('artist') or '',
            'page': pages.get(d.get('title', '')) or ''}


def song_card(title, cut, cast, store, has_page, inst, play=None, icons=()):
    """The song-centred card: the song in the middle, the pickers of its cut on the ring, each labelled
    with the instrument the track-level credits gave them, and a line between two of them when the store
    knows they played together elsewhere (Justin, #rabbithole, 15 Nov 2026, 00:23Z). cut: what song_cut()
    returned; cast: [(picker, roles as that cut's credits wrote them)]."""
    if not cast:
        return None
    ring = [n for n, _ in cast]
    roles = dict(cast)
    r = SONG_RING + max(0, len(ring) - 8) * 9
    step = 360 / len(ring)
    pos = {n: pol(r, -90 + step / 4 + step * i) for i, n in enumerate(ring)}

    def label(n, below=None):
        x, y = pos[n]
        if below is None:
            below = y > C[1] + 1
        w = max(tw(n, bold=True), tw(roles[n]) * 0.62 if roles[n] else 0)
        ny = y + 17 + FS * 0.8 if below else y - 17                 # the name's baseline
        top = ny - FS * 0.8 if below else ny - FS * 1.5
        h = FS * (1.55 if roles[n] else 1.0)
        return [x, ny, below, (x - w / 2, top, x + w / 2, top + h)]

    labels = {}
    for n in ring:                                                  # a label that runs into one placed flips sides
        lb = label(n)
        if any(hits(lb[3], L[3]) for L in labels.values()):
            lb = label(n, below=not lb[2])
        labels[n] = lb
    cw = tw(title, FS * 1.25, True)
    boxes = [L[3] for L in labels.values()] + [(C[0] - cw / 2, 266 - FS * 1.25, C[0] + cw / 2, 270)]

    def elsewhere(n):
        ev = store.evidence(n) or {}                                # every cut they're on, this one left out
        out = [e for d in ev.values() for e in d['list'] if e['target'] != cut['target']]
        out.sort(key=lambda e: (-e['tier'], -RANK[e['kind']], e['text']))
        return out

    edges = []
    for i, x in enumerate(ring):
        for y in ring[i + 1:]:
            ev = store.evidence(x, y) or {'list': []}
            others = [e for e in ev['list'] if e['target'] != cut['target']]
            if not others:
                continue
            e = others[0]
            s, t = trim_svg(pos[x], pos[y], 12, 12)
            if e['tier'] == 0:
                html = line_svg(s, t, stroke=SHUT, stroke_width=1.2, stroke_dasharray='1 5', stroke_linecap='round')
            else:
                col = hue(e['tier'], a_show(e))
                w = (2.8 if col == GOLD else 2.2) if e['kind'] == 'track' else 1.2      # the same cut again: solid (gold, bolder); a record or a stage: thin
                html = line_svg(s, t, stroke=col, stroke_width=w, stroke_linecap='round')
            edges.append((x, y, html, e, len(others)))

    xs = [C[0]] + [p[0] for p in pos.values()] + [b[0] for b in boxes] + [b[2] for b in boxes]
    ys = [C[1]] + [p[1] for p in pos.values()] + [b[1] for b in boxes] + [b[3] for b in boxes]
    x0, y0, x1, y1 = min(xs) - 14, min(ys) - 14, max(xs) + 14, max(ys) + 14

    def tip(lines, x, y):
        return tip_box(lines, x, y, (x0, y0, x1, y1))

    out = []
    o = out.append
    o(f'<svg xmlns="http://www.w3.org/2000/svg" class="cc" viewBox="{x0:.0f} {y0:.0f} {x1 - x0:.0f} {y1 - y0:.0f}" '
      f'width="100%" font-family="Georgia, serif" font-size="{FS:g}" role="img" '
      f'aria-label="{attr("Who played " + title)}">')
    # the cut's graph, as /bacon writes it in the address bar: its song, then its cut (?s=&cut=), not the cut alone,
    # which the graph would rewrite (Justin, #connectome, 26 Nov 2026, 02:15Z: "Same URLs too")
    whole = viewer(s=title, cut=cut["key"]) if cut.get("key") else viewer(s=title)
    o(f'<a class="cc-bg" href="{attr(whole)}" aria-label="{attr("Explore " + title + " in the connectome")}">'    # the paper is a way in, too
      f'<rect x="{x0:.0f}" y="{y0:.0f}" width="{x1 - x0:.0f}" height="{y1 - y0:.0f}" fill="{PAPER}"/></a>')
    for _, _, html, _, _ in edges:
        o(html)
    for n in ring:
        x, y = pos[n]
        icon = icon_for(roles[n], icons)                            # the icon the wiki has for this cut's own roles
        if icon:
            href = attr(ICON.format(urllib.parse.quote(icon)))
            ic = (f'<circle cx="{x:.1f}" cy="{y:.1f}" r="14" fill="{PAPER}" stroke="{INK}" stroke-width="2"/>'
                  f'<image href="{href}" x="{x - 10:.1f}" y="{y - 10:.1f}" width="20" height="20"></image>')
        else:
            ic = (f'<circle cx="{x:.1f}" cy="{y:.1f}" r="10" fill="{INK if has_page(n) else PAPER}" '
                  f'stroke="{INK}" stroke-width="1.5"/>')
        x_lab, ny, below, nbox = labels[n]
        ry = ny + FS * 1.05 if below else ny - FS * 1.05            # the roles line, out from the name
        o(f'<a href="{attr(viewer(p=n))}">{ic}<text class="cc-lab" x="{x_lab:.1f}" y="{ny:.1f}" '
          f'text-anchor="middle" fill="{INK}" font-weight="bold">{escape(n)}</text>'
          + (f'<text class="cc-lab" x="{x_lab:.1f}" y="{ry:.1f}" text-anchor="middle" fill="{INK2}" '
             f'font-size="0.62em">{escape(roles[n])}</text>' if roles[n] else '') + '</a>')
    o(f'<a href="{attr(whole)}"><g transform="translate({C[0]:.0f} {C[1]:.0f})">{NOTE}</g>'
      f'<text class="cc-lab" x="{C[0]:.0f}" y="266" text-anchor="middle" fill="{INK}" font-weight="bold" '
      f'font-size="1.25em" stroke-width="5px">{escape(title)}</text></a>')
    if play:
        o(f'<a class="cc-play" href="/rabbithole/?track={attr(play)}" aria-label="Play {escape(title)} in Rabbithole">'
          f'<text x="{C[0] + tw(title, FS * 1.25, True) / 2 + 14:.1f}" y="266" fill="{INK}" font-weight="bold">▶</text></a>')
    for x, y, _, e, more in edges:                                  # the lines say where else the two have played
        mx, my = (pos[x][0] + pos[y][0]) / 2, (pos[x][1] + pos[y][1]) / 2
        tail = f' (+{more - 1} more)' if more > 1 else ''
        o(f'<g class="cc-h">{tip([f"{x} & {y}", "also: " + e["text"] + tail], mx, my)}</g>')
    for n in ring:
        x, y = pos[n]
        ev = elsewhere(n)
        here = f"on {cut['title']}" + (f", {cut['date']}" if cut['date'] else '')
        where = ('elsewhere: ' + ev[0]['text'] + (f' (+{len(ev) - 1} more)' if len(ev) > 1 else '')) if ev else here
        head = n + (f' · {roles[n]}' if roles[n] else '')
        o(f'<g class="cc-h"><a href="{attr(viewer(p=n))}"><circle cx="{x:.1f}" cy="{y:.1f}" r="15" fill="transparent"/></a>'
          f'<rect x="{labels[n][3][0]:.1f}" y="{labels[n][3][1]:.1f}" width="{labels[n][3][2] - labels[n][3][0]:.1f}" '
          f'height="{labels[n][3][3] - labels[n][3][1]:.1f}" fill="transparent"/>'
          f'{tip([head, where], x, y)}</g>')
    o('</svg>')

    legend = (KEY_LINES +
              'a solid line: the same cut again · a thin one: a record or a stage</div>')
    record = f'<a href="{attr(cut["page"])}">{escape(cut["title"])}</a>' if cut['page'] else escape(cut['title'])
    which = ', track ' + escape(cut['number']) if cut.get('number') else ''
    took = ', recorded ' + escape(cut['recorded']) if cut.get('recorded') else ''
    playnote = ' The ▶ opens it in Rabbithole.' if play else ''
    return (f'<div class="connectome-card" data-song="{attr(title)}" data-cut="{attr(cut.get("key", ""))}">'
            f'<div class="cc-head">Connectome <a class="cc-explore" href="{attr(whole)}">⤢ explore</a></div>'
            + ''.join(out) + legend +
            f'<div class="cc-foot">On {record}{which}{took}.{playnote}</div></div>')


PAGE = ('<circle r="21" fill="%s" stroke="%s" stroke-width="1.5"/>' % (PAPER, INK) +
        '<path d="M-7 -11 h9 l5 5 v17 h-14 z" fill="%s" stroke="%s" stroke-width="1.6" stroke-linejoin="round"/>'
        % (PAPER, INK) +
        '<path d="M2 -11 v5 h5 M-4 -1 h8 M-4 3 h8 M-4 7 h5" fill="none" stroke="%s" stroke-width="1.3"/>' % INK)


def played_way(store, s, t):
    """The fewest jumps from s to t, a jump being two who played together on a stage or a track (as the
    challenge and the big graph count them; a shared record is no jump): [s, ..., t], or None."""
    if s == t:
        return [s]
    prev, front = {s: None}, [s]
    while front and t not in prev:
        nxt = []
        for u in front:
            for o, p in sorted(store.by[u], key=lambda op: op[0]):
                if p['kind'] in ('track', 'show') and o not in prev:
                    prev[o] = u
                    nxt.append(o)
        front = nxt
    if t not in prev:
        return None
    way = [t]
    while prev[way[-1]] is not None:
        way.append(prev[way[-1]])
    return way[::-1]


def page_order(title, members, store):
    """The pickers a page links, as its graph takes them: once each, the store's own, those with the most ties among
    the page's own first, then those with the most company. Returns (ranked, ties: name -> those of the page's own
    they played with, on a stage or a track; a shared record isn't playing together)."""
    members = [n for n in dict.fromkeys(members) if n != title and n in store.by]

    def played(x, y):
        ev = store.evidence(x, y)
        return bool(ev) and any(e['kind'] != 'record' for e in ev['list'])

    ties = {n: [o for o in members if o != n and played(n, o)] for n in members}
    return sorted(members, key=lambda n: (-len(ties[n]), -len(store.by[n]), n)), ties


def page_card(title, members, store, has_page, inst, home=HOME):
    """A page's own bacon graph (Justin, #connectome, 17 Nov 2026, 19:39Z: "a tag which makes a graph for the
    page itself, understand every linked page as a connection through that page ... a reasonable way to connect,
    for example, awards pages"): the page in the middle, the pickers it links round it, and a line between two of
    them where the store knows they played together. Being on the page together joins them here and nowhere else
    (19:42Z: "only for the purposes of that page. It doesn't otherwise count as a connectome link unless it has
    some other reason to"): the lines out from the middle are faint, and the store, the big graph and every jump
    stay as they were. members: the pickers the page links, as the store names them. Those with the most ties
    among the page's own come first, PAGE_MOST at most, each set beside one they played with where it can be."""
    ranked, ties = page_order(title, members, store)
    if not ranked:
        return None
    chosen, more = ranked[:PAGE_MOST], max(0, len(ranked) - PAGE_MOST)
    ring, left = [], list(chosen)
    while left:                                     # round the ring: next, one the last played with, if any is left
        last = ring[-1] if ring else None
        n = next((o for o in left if last is not None and o in ties[last]), left[0])
        ring.append(n)
        left.remove(n)
    roles = {n: inst.get(n, '') for n in ring}
    r = SONG_RING + max(0, len(ring) - 8) * 9
    step = 360 / len(ring)
    pos = {n: pol(r, -90 + step / 4 + step * i) for i, n in enumerate(ring)}

    def label(n, below=None):
        x, y = pos[n]
        if below is None:
            below = y > C[1] + 1
        w = max(tw(n, bold=True), tw(roles[n]) * 0.62 if roles[n] else 0)
        ny = y + 17 + FS * 0.8 if below else y - 17
        top = ny - FS * 0.8 if below else ny - FS * 1.5
        h = FS * (1.55 if roles[n] else 1.0)
        return [x, ny, below, (x - w / 2, top, x + w / 2, top + h)]

    labels = {}
    for n in ring:                                  # a label that runs into one placed flips sides
        lb = label(n)
        if any(hits(lb[3], L[3]) for L in labels.values()):
            lb = label(n, below=not lb[2])
        labels[n] = lb
    boxes = [L[3] for L in labels.values()]        # the page's own name isn't drawn: the card is on that page

    edges = []
    for i, x in enumerate(ring):
        for y in ring[i + 1:]:
            ev = store.evidence(x, y)
            if not ev:
                continue
            with_ = [e for e in ev['list'] if e['kind'] != 'record']
            e = (with_ or ev['list'])[0]
            s, t = trim_svg(pos[x], pos[y], 12, 12)
            if not with_ or e['tier'] == 0:         # only a record shared, or nothing to vouch for it: dotted
                html = line_svg(s, t, stroke=SHUT, stroke_width=1.2, stroke_dasharray='1 5', stroke_linecap='round')
            else:
                col = hue(e['tier'], a_show(e))
                html = line_svg(s, t, stroke=col, stroke_width=(2.8 if col == GOLD else 2.2) if e['kind'] == 'track' else 1.4,
                                stroke_linecap='round')
            said = e['text'] if with_ else 'on a record: ' + e['text']
            edges.append((x, y, html, dict(e, text=said), len(ev['list'])))

    xs = [C[0]] + [p[0] for p in pos.values()] + [b[0] for b in boxes] + [b[2] for b in boxes]
    ys = [C[1]] + [p[1] for p in pos.values()] + [b[1] for b in boxes] + [b[3] for b in boxes]
    x0, y0, x1, y1 = min(xs) - 14, min(ys) - 14, max(xs) + 14, max(ys) + 14
    if x1 - x0 < PAGE_WIDE:                         # room for a note's line, however few are round the page
        x0, x1 = x0 - (PAGE_WIDE - (x1 - x0)) / 2, x1 + (PAGE_WIDE - (x1 - x0)) / 2

    def tip(lines, x, y):
        return tip_box(lines, x, y, (x0, y0, x1, y1))

    out = []
    o = out.append
    o(f'<svg xmlns="http://www.w3.org/2000/svg" class="cc" viewBox="{x0:.0f} {y0:.0f} {x1 - x0:.0f} {y1 - y0:.0f}" '
      f'width="100%" font-family="Georgia, serif" font-size="{FS:g}" role="img" '
      f'aria-label="{attr("The pickers " + title + " names, and who of them played together")}">')
    here = attr(viewer(page=title))                 # the paper and the middle: this page's graph on the big one
    o(f'<a class="cc-bg" href="{here}" aria-label="{attr("Explore " + title + " on the big graph")}">'
      f'<rect x="{x0:.0f}" y="{y0:.0f}" width="{x1 - x0:.0f}" height="{y1 - y0:.0f}" fill="{PAPER}"/></a>')
    for n in ring:                                  # on the page together: here and only here; a hairline, not a tie
        s, t = trim_svg(C, pos[n], 22, 12)
        o(line_svg(s, t, stroke=SHUT, stroke_width=1, opacity=0.35))
    for _, _, html, _, _ in edges:
        o(html)
    for n in ring:
        x, y = pos[n]
        if roles[n]:
            href = attr(ICON.format(urllib.parse.quote(roles[n])))
            ic = (f'<circle cx="{x:.1f}" cy="{y:.1f}" r="14" fill="{PAPER}" stroke="{INK}" stroke-width="2"/>'
                  f'<image href="{href}" x="{x - 10:.1f}" y="{y - 10:.1f}" width="20" height="20"></image>')
        else:
            ic = (f'<circle cx="{x:.1f}" cy="{y:.1f}" r="10" fill="{INK if has_page(n) else PAPER}" '
                  f'stroke="{INK}" stroke-width="1.5"/>')
        x_lab, ny, below, _ = labels[n]
        ry = ny + FS * 1.05 if below else ny - FS * 1.05
        o(f'<a href="{attr(viewer(p=n))}">{ic}<text class="cc-lab" x="{x_lab:.1f}" y="{ny:.1f}" '
          f'text-anchor="middle" fill="{INK}" font-weight="bold">{escape(n)}</text>'
          + (f'<text class="cc-lab" x="{x_lab:.1f}" y="{ry:.1f}" text-anchor="middle" fill="{INK2}" '
             f'font-size="0.62em">{escape(roles[n])}</text>' if roles[n] else '') + '</a>')
    o(f'<a href="{here}"><g transform="translate({C[0]:.0f} {C[1]:.0f})"><title>{escape(title)}</title>{PAGE}</g></a>')
    for x, y, _, e, n_ev in edges:                  # a line says where the two played together
        mx, my = (pos[x][0] + pos[y][0]) / 2, (pos[x][1] + pos[y][1]) / 2
        tail = f' (+{n_ev - 1} more)' if n_ev > 1 else ''
        o(f'<g class="cc-h">{tip([f"{x} & {y}", e["text"] + tail], mx, my)}</g>')
    for n in ring:
        x, y = pos[n]
        lines = [n + (f' · {roles[n]}' if roles[n] else '')]
        if ties[n]:
            lines.append('played with ' + ties[n][0] + (f' and {len(ties[n]) - 1} more' if len(ties[n]) > 1 else ''))
        if n != home:
            way = played_way(store, n, home) if home in store.by else None
            if way:
                jumps = len(way) - 1
                lines.append(f'{jumps} jump{"s" if jumps != 1 else ""} from {home}')
                if jumps > 1:
                    lines.append(f'by way of {way[1]}')
        box = labels[n][3]
        o(f'<g class="cc-h"><a href="{attr(viewer(p=n))}"><circle cx="{x:.1f}" cy="{y:.1f}" r="15" fill="transparent"/>'
          f'<rect x="{box[0]:.1f}" y="{box[1]:.1f}" width="{box[2] - box[0]:.1f}" height="{box[3] - box[1]:.1f}" '
          f'fill="transparent"/></a>{tip(lines, x, y)}</g>')
    o('</svg>')

    legend = (KEY_LINES +
              'a line between two: they played together; dotted: only a record, or the rest · '
              'a hairline from the middle: on this page, and only here'
              '</div>')
    count = f'{len(ring)} of the pickers this page links' + (f' ({more} more not drawn)' if more else '')
    return (f'<div class="connectome-card" data-page="{attr(title)}">'
            f'<div class="cc-head">Connectome <a class="cc-explore" href="{here}">⤢ explore</a></div>'
            + ''.join(out) + legend +
            f'<div class="cc-foot">{escape(count)}. A name opens their bacon graph.</div></div>')


# ---------------------------------------------------------------------------
# A show page's own card (Justin, #connectome, 26 Nov 2026, 02:15Z: "The show page itself needs to have the bacon
# graph SVG embedded and clickable"), drawn as the big graph's show view draws a show (connectome.js showScene):
# the show in the middle, its picture where the wiki has one; who it is billed to beside it, the main act first and
# bigger (an act led by a picker is that picker: Kyle Tuttle at Dee's; an act led by nobody one picker, like "BKH &
# JC", is the band's own mark, with its name); the venue under it; everyone else on its stage round them, each on a
# spoke from their act, with what they played where the page says; a line between two of them where they have
# played together anywhere else; and nobody who wasn't on its stage ("only show the ensemblists of the show, and
# not other connections (because it can be deceiving at first blush, as it looks like the 2-hop people played at
# the show?)").
# ---------------------------------------------------------------------------

SHOW_DX, SHOW_DY = 165.0, 125.0          # the acts beside the show, the venue under it (showScene's dx and dy)
SHOW_RX, SHOW_RY = 315.0, 215.0          # the ring the rest of the stage stands on, round them
SHOW_RING = 16                           # the most a show's card names round it; the rest are small dots
SHOW_R, ACT_R, ACT_R2, VENUE_R = 38.0, 31.0, 24.0, 16.0
FACE = '/index.php?title=Special:Redirect/file/{}&width={}'
MERGE_BLOCK, MERGE_TIME, GENESIS_TIME = 15537394, 1663224162, 1438269988


def year_of(date_said):
    """The year a show's date says: its own, or the year an Ethereum block height falls in (connectome-core.js yearOf):
    after the merge a block every twelve seconds from 15,537,394; before it, the average from the genesis block."""
    s = str(date_said or '').strip()
    b = re.match(r'^block (\d+)$', s)
    if b:
        n = int(b.group(1))
        t = MERGE_TIME + (n - MERGE_BLOCK) * 12 if n >= MERGE_BLOCK else \
            GENESIS_TIME + n * (MERGE_TIME - GENESIS_TIME) / MERGE_BLOCK
        return str(datetime.fromtimestamp(t, timezone.utc).year)
    y = re.search(r'\b(1[89]\d\d|20\d\d)\b', s)
    return y.group(1) if y else ''


def picture(file, wide):
    """A wiki file as a picture's address, or a picture's own address as it is."""
    if not file:
        return ''
    return file if file.startswith('https://') else FACE.format(urllib.parse.quote(file.replace(' ', '_')), wide)


def first_of(roles, n):
    """As many of what a picker played, whole, as go into n letters, and … for the rest: "Percussion; Shaker…"."""
    said = [r.strip() for r in (roles or '').split(';') if r.strip()]
    for k in range(len(said), 0, -1):
        line = '; '.join(said[:k]) + ('…' if k < len(said) else '')
        if len(line) <= n:
            return line
    return clip(said[0], n) if said else ''


def act_rest(title, name):
    """The rest of an act's name past its leader's ("and the Immutable String Band"), or '' (connectome-core.js actRest)."""
    t, short = (title or '').strip(), connectome_graph.band_short(title)
    if not t or t.lower() == (name or '').lower() or short == t:
        return ''
    return t[len(short):].strip()


def seat_angles(wants, step, lo, span):
    """Seats on the ring for those who want to be at the given angles (degrees), in their order round it, no two nearer
    than `step`, all inside [lo, lo + span): each as near as that allows to where they want to be."""
    if not wants:
        return []
    order = sorted(range(len(wants)), key=lambda i: (((wants[i] - lo) % 360), i))
    at = [((wants[i] - lo) % 360) + lo for i in order]
    first, last = lo + step / 2, lo + span - step / 2
    for k in range(len(at)):                              # out of each other's way, forward
        at[k] = max(at[k], first if k == 0 else at[k - 1] + step)
    if at[-1] > last:                                     # past the end: back, as little as fits
        at[-1] = last
        for k in range(len(at) - 2, -1, -1):
            at[k] = min(at[k], at[k + 1] - step)
    out = [0.0] * len(wants)
    for k, i in enumerate(order):
        out[i] = at[k]
    return out


def show_card(title, mi, graph, store, has_page, icons=()):
    """The card for one piece at graph.json's music index mi: a Show: page's own show (its key wiki:<title>), or any
    show or record, for the picture its shared link carries (card_picture.py; Justin, #connectome, 24 Dec 2026, 18:00Z:
    "every card getting its own picture is a good idea"). A record is drawn the same way: its sleeve in the middle,
    whole, and who played on it round it. None when nobody is on its stage."""
    people, music = graph.get('people') or [], graph.get('music') or []
    if mi is None or mi >= len(music):
        return None
    m = music[mi]
    key, tier, art = m[0], m[5], (m[8] if len(m) > 8 else '')
    place = m[9] if len(m) > 9 and m[9] else ['', '', '']
    own, venue, city = place[0], place[1], place[2]
    record = m[1] == 'record'
    if record:
        own, venue, city = m[4], '', ''
    cast = [(pid, roles or '') for pid, roles in (graph.get('cast') or [])[mi] if 0 <= pid < len(people)]
    if not cast:
        return None
    name = {pid: people[pid][0] for pid, _ in cast}
    roles = {pid: r for pid, r in cast}
    pages = graph.get('wikipages') or {}
    acts = []
    for a in (graph.get('acts') or {}).get(str(mi), []):
        members = [p for p in a[1] if p in name]
        if members:
            acts.append({'title': a[0], 'members': members, 'lead': a[2] if a[2] in name else None})
    acts = acts[:4]                                        # four beside it at most; the rest of their pickers on the ring
    if acts:                                               # anyone on stage in no act stands with the main one
        banded = {p for a in acts for p in a['members']}
        acts[0]['members'] += [p for p, _ in cast if p not in banded]
    leaders = {a['lead'] for a in acts if a['lead'] is not None}
    act_of = {}
    for i, a in enumerate(acts):
        for p in a['members']:
            act_of.setdefault(p, i)
    ring = sorted((p for p, _ in cast if p not in leaders), key=lambda p: (act_of.get(p, 99), name[p]))
    if len(ring) > SHOW_RING:                              # more than it names: those with a page, then the best connected
        first = sorted(ring, key=lambda p: (act_of.get(p, 99), not people[p][1], -len(store.by.get(name[p], ())), name[p]))[:SHOW_RING]
        ring = [p for p in ring if p in first] + [p for p in ring if p not in first]
    cx, cy = C
    act_at = [(cx - SHOW_DX, cy - SHOW_DY * 0.12), (cx + SHOW_DX, cy - SHOW_DY * 0.12),
              (cx - SHOW_DX * 0.62, cy - SHOW_DY * 0.95), (cx + SHOW_DX * 0.62, cy - SHOW_DY * 0.95)]
    venue_at = (cx, cy + SHOW_DY)

    # The ring: each as near their act's side as it allows, the bottom left to the venue's name where there is one.
    named_ring = ring[:SHOW_RING]
    step = min(40.0, (320.0 if venue else 360.0) / max(1, len(named_ring)))
    lo, span = (110.0, 320.0) if venue else (90.0, 360.0)
    wants, by_act = [], defaultdict(list)
    for p in named_ring:
        by_act[act_of.get(p)].append(p)
    for i, members in by_act.items():
        ax, ay = act_at[i] if i is not None else (cx, cy - 1)
        toward = math.degrees(math.atan2(ay - cy, ax - cx))
        for j, p in enumerate(members):
            wants.append((p, toward + (j - (len(members) - 1) / 2) * step))
    angles = seat_angles([w for _, w in wants], step, lo, span)
    pos = {p: (cx + SHOW_RX * math.cos(math.radians(a)), cy + SHOW_RY * math.sin(math.radians(a)))
           for (p, _), a in zip(wants, angles)}

    # Names: the ring's over or under each mark, as the song card's; the middle's laid first, so a ring's name gives way.
    def two_lines(x, y, top, line1, line2, bold1=True):
        w = max(tw(line1, bold=bold1), tw(line2) * 0.62 if line2 else 0)
        h = FS * (1.55 if line2 else 1.0)
        return (x - w / 2, top, x + w / 2, top + h)

    sub = FS * 0.62 * 1.05 + 3                            # from a name's baseline to the baseline of the line under it
    boxes = []
    act_lab = []
    for i, a in enumerate(acts):
        x, y = act_at[i]
        r = ACT_R if i == 0 else ACT_R2
        if a['lead'] is not None:
            line1, line2 = name[a['lead']], act_rest(a['title'], name[a['lead']]) or \
                ', '.join(x.strip() for x in roles.get(a['lead'], '').split(';') if x.strip())
        else:
            line1, line2 = a['title'] or 'the band', f"{len(a['members'])} on stage"
        line1, line2 = clip(line1, 30), clip(line2, 40)
        nb = y - r - 10                                    # the name's baseline over the mark; its second line under it
        if line2:
            nb -= sub
        box = two_lines(x, y, nb - FS * 0.8, line1, line2)
        act_lab.append((x, nb, line1, line2, r))
        boxes.append(box)
    show_line = clip(own, 28) if own else year_of(m[3])
    show_sub = year_of(m[3]) if own else ''
    if record:
        show_sub = ' · '.join(x for x in (clip(m[2], 34), show_sub) if x)
    sy = cy + SHOW_R + FS * 0.95
    if show_line:
        boxes.append(two_lines(cx, cy, sy - FS * 0.8, show_line, show_sub))
    if venue:
        vy = venue_at[1] + VENUE_R + FS * 0.95
        boxes.append(two_lines(venue_at[0], venue_at[1], vy - FS * 0.8, clip(venue, 34), clip(city, 40), bold1=False))

    # Under a name, what fits by the next one: the more on the ring, the less of a long list; the note says it all.
    under = {p: first_of(roles[p], max(18, 44 - 2 * len(named_ring))) for p in named_ring}

    def label(p, below=None):
        """Where a picker on the ring is named: [x, the name's baseline, under the mark?, its box, the instrument's
        baseline]. What they played is always under their name (Justin, #connectome, 23 Nov 2026, 19:02Z: "let's put
        their instrument underneath"): a name over its mark goes up a line for it."""
        x, y = pos[p]
        if below is None:
            below = y > cy + 1
        n, r = name[p], under[p]
        w = max(tw(n, bold=True), tw(r) * 0.62 if r else 0)
        if below:
            ny = y + 17 + FS * 0.8
            rl = ny + sub if r else None
        else:
            rl = y - 19 if r else None
            ny = rl - sub if r else y - 17
        bottom = (rl + 4) if r else ny + 5
        return [x, ny, below, (x - w / 2, ny - FS * 0.8, x + w / 2, bottom), rl]

    def beside(p):
        """The same, at the outer side of their mark: for where neither over it nor under it is free."""
        x, y = pos[p]
        n, r = name[p], under[p]
        w = max(tw(n, bold=True), tw(r) * 0.62 if r else 0)
        x += (w / 2 + 20) * (1 if x >= cx else -1)
        ny = y + (0 if r else FS * 0.3)
        rl = ny + sub if r else None
        return [x, ny, True, (x - w / 2, ny - FS * 0.8, x + w / 2, (rl + 4) if r else ny + 5), rl]

    labels = {}
    for p in named_ring:
        lb = label(p)
        taken = boxes + [L[3] for L in labels.values()]
        if any(hits(lb[3], b) for b in taken):
            # nor by another's mark, where it reads as theirs
            taken += [(x - 14, y - 14, x + 14, y + 14) for q, (x, y) in pos.items() if q != p]
            flipped = label(p, below=not lb[2])
            lb = next((t for t in (flipped, beside(p)) if not any(hits(t[3], b) for b in taken)), flipped)
        labels[p] = lb

    # Where each of the stage is drawn: the ring's, or a leader's act.
    where = dict(pos)
    for i, a in enumerate(acts):
        if a['lead'] is not None:
            where[a['lead']] = act_at[i]

    def others(x, y):
        """What two of the show share besides this show: the store's evidence, this night left out."""
        ev = store.evidence(name[x], name[y]) or {'list': []}
        group = store.groups.get(key, key)
        return [e for e in ev['list'] if e['target'] != key and store.groups.get(e['target'], e['target']) != group]

    def bow(a, b):
        """A line between two on the ring, bowed out from the middle so it doesn't run over the show."""
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        vx, vy = mx - cx, my - cy
        d = math.hypot(vx, vy)
        if d < 1:
            vx, vy, d = -(b[1] - a[1]), b[0] - a[0], math.hypot(b[0] - a[0], b[1] - a[1]) or 1
        k = 0.28 * math.dist(a, b) / d
        return (mx + vx * k, my + vy * k)

    def styled(e, spoke=False):
        if e['tier'] == 0:
            return {'stroke': SHUT, 'stroke-width': 1.4 if spoke else 1.2, 'stroke-dasharray': '1 5', 'stroke-linecap': 'round'}
        return {'stroke': hue(e['tier'], a_show(e)), 'stroke-width': (2.2 if spoke else 1.4) if e['kind'] != 'record' else 1.2,
                'stroke-linecap': 'round'}

    def path_svg(a, b, ctrl, st):
        attrs = ' '.join(f'{k}="{attr(v)}"' for k, v in st.items())
        return f'<path d="M{a[0]:.1f} {a[1]:.1f} Q{ctrl[0]:.1f} {ctrl[1]:.1f} {b[0]:.1f} {b[1]:.1f}" fill="none" {attrs}/>'

    lines, notes, arcs = [], [], []
    # the acts, from the show: who it was billed to
    for i, a in enumerate(acts):
        s, t = trim_svg((cx, cy), act_at[i], SHOW_R + 3, (ACT_R if i == 0 else ACT_R2) + 3)
        lines.append(line_svg(s, t, stroke=INK2, stroke_width=3.4 if i == 0 else 2.4, stroke_linecap='round'))
    if venue:                                             # under the show's own name, to the venue
        top = sy + (sub if show_sub else 0) + 8 if show_line else cy + SHOW_R + 4
        lines.append(line_svg((cx, top), (venue_at[0], venue_at[1] - VENUE_R - 3), stroke=SHUT, stroke_width=1.2,
                              stroke_linecap='round'))
    # the spokes: each from their act (from the show, where they are in none); where they and their act's leader
    # have played together anywhere else, the spoke says so, drawn as that is
    spoke_from = {}
    for p in named_ring:
        i = act_of.get(p)
        frm = act_at[i] if i is not None and i < len(act_at) else (cx, cy)
        r0 = (ACT_R if i == 0 else ACT_R2) if i is not None else SHOW_R
        s, t = trim_svg(frm, pos[p], r0 + 3, 13)
        lead = acts[i]['lead'] if i is not None else None
        also = others(lead, p) if lead is not None else []
        spoke_from[p] = (lead, also)
        if also:
            lines.append(line_svg(s, t, **{k.replace('-', '_'): v for k, v in styled(also[0], spoke=True).items()}))
        else:
            lines.append(strokes_svg(s, t, tier, False, False, show=not record))
    # between the rest of them, wherever they have played together anywhere else
    stage = named_ring + [a['lead'] for a in acts if a['lead'] is not None]
    for i, x in enumerate(stage):
        for y in stage[i + 1:]:
            if (spoke_from.get(y, (None,))[0] == x) or (spoke_from.get(x, (None,))[0] == y):
                continue                                   # their spoke says it already
            also = others(x, y)
            if not also:
                continue
            a, b = where[x], where[y]
            s, t = trim_svg(a, b, 15, 15)
            lines.append(path_svg(s, t, bow(s, t), styled(also[0])))
            mx, my = bow(s, t)
            arcs += [tuple((1 - k) ** 2 * s[i] + 2 * k * (1 - k) * (mx, my)[i] + k * k * t[i] for i in (0, 1)) for k in (0.25, 0.5, 0.75)]
            tail = f' (+{len(also) - 1} more)' if len(also) > 1 else ''
            hit = path_svg(s, t, (mx, my), {'class': 'cc-hit'})
            notes.append(([f'{name[x]} & {name[y]}', 'also: ' + also[0]['text'] + tail], mx, my, hit))

    xs = [cx - SHOW_R, cx + SHOW_R] + [p[0] for p in pos.values()] + [p[0] for p in arcs] + [b[0] for b in boxes] + [b[2] for b in boxes] + \
         [L[3][0] for L in labels.values()] + [L[3][2] for L in labels.values()]
    ys = [cy - SHOW_R, cy + SHOW_R] + [p[1] for p in pos.values()] + [p[1] for p in arcs] + [b[1] for b in boxes] + [b[3] for b in boxes] + \
         [L[3][1] for L in labels.values()] + [L[3][3] for L in labels.values()]
    x0, y0, x1, y1 = min(xs) - 14, min(ys) - 14, max(xs) + 14, max(ys) + 14
    if x1 - x0 < PAGE_WIDE:
        x0, x1 = x0 - (PAGE_WIDE - (x1 - x0)) / 2, x1 + (PAGE_WIDE - (x1 - x0)) / 2

    def tip(lns, x, y):
        return tip_box(lns, x, y, (x0, y0, x1, y1))

    here = attr(viewer(m=key))
    billed = [a['title'] or (name[a['lead']] if a['lead'] is not None else '') for a in acts]
    billed = [b for b in billed if b]
    out = []
    o = out.append
    o(f'<svg xmlns="http://www.w3.org/2000/svg" class="cc cc-show" viewBox="{x0:.0f} {y0:.0f} {x1 - x0:.0f} {y1 - y0:.0f}" '
      f'width="100%" font-family="Georgia, serif" font-size="{FS:g}" role="img" '
      f'aria-label="{attr("Who was on stage" + (" with " + " and ".join(billed) if billed else "") + ", and who of them played together elsewhere")}">')
    o(f'<a class="cc-bg" href="{here}" aria-label="{attr("Explore this show on the big graph")}">'
      f'<rect x="{x0:.0f}" y="{y0:.0f}" width="{x1 - x0:.0f}" height="{y1 - y0:.0f}" fill="{PAPER}"/></a>')
    out.extend(lines)

    def mark(p, x, y, r):
        """A picker's mark: their face where the graph has their picture, else what they play, else a dot."""
        pic = people[p][3] if len(people[p]) > 3 else ''
        if pic:
            return (f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{PAPER}" stroke="{INK}" stroke-width="2"/>'
                    f'<image href="{attr(picture(pic, int(4 * r)))}" x="{x - r:.1f}" y="{y - r:.1f}" width="{2 * r:.1f}" '
                    f'height="{2 * r:.1f}" preserveAspectRatio="xMidYMid slice" clip-path="circle({r:.1f}px at {r:.1f}px {r:.1f}px)"></image>'
                    f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="none" stroke="{INK}" stroke-width="2"/>')
        icon = icon_for(roles.get(p, ''), icons)
        if icon:
            k = r / 14
            return (f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{PAPER}" stroke="{INK}" stroke-width="2"/>'
                    f'<image href="{attr(ICON.format(urllib.parse.quote(icon)))}" x="{x - 10 * k:.1f}" y="{y - 10 * k:.1f}" '
                    f'width="{20 * k:.1f}" height="{20 * k:.1f}"></image>')
        return (f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{min(r, 10 if r <= 14 else r * 0.7):.1f}" '
                f'fill="{INK if people[p][1] else PAPER}" stroke="{INK}" stroke-width="1.5"/>')

    # the ring
    for p in named_ring:
        x, y = pos[p]
        x_lab, ny, below, _, rl = labels[p]
        o(f'<a href="{attr(viewer(p=name[p]))}">{mark(p, x, y, 14)}<text class="cc-lab" x="{x_lab:.1f}" y="{ny:.1f}" '
          f'text-anchor="middle" fill="{INK}" font-weight="bold">{escape(name[p])}</text>'
          + (f'<text class="cc-lab" x="{x_lab:.1f}" y="{rl:.1f}" text-anchor="middle" '
             f'fill="{INK2}" font-size="0.62em">{escape(under[p])}</text>' if under[p] else '') + '</a>')
    # the acts
    for i, a in enumerate(acts):
        x, y = act_at[i]
        lx, nb, line1, line2, r = act_lab[i]
        texts = (f'<text class="cc-lab" x="{lx:.1f}" y="{nb:.1f}" text-anchor="middle" fill="{INK}" font-weight="bold"'
                 + (' font-size="1.08em"' if i == 0 else '') + f'>{escape(line1)}</text>'
                 + (f'<text class="cc-lab" x="{lx:.1f}" y="{nb + sub:.1f}" text-anchor="middle" fill="{INK2}" '
                    f'font-size="0.62em">{escape(line2)}</text>' if line2 else ''))
        if a['lead'] is not None:
            o(f'<a href="{attr(viewer(p=name[a["lead"]]))}">{mark(a["lead"], x, y, r)}{texts}</a>')
        else:
            band = (f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{PAPER}" stroke="{INK}" stroke-width="2"/>'
                    f'<g transform="translate({x:.1f} {y:.1f}) scale({r / 24:.3f})">{BAND}</g>')
            page = pages.get(a['title'])
            o(f'<a href="{attr(page)}">{band}{texts}</a>' if page else f'<g>{band}{texts}</g>')
    # the show
    pic = picture(art, 2 * int(4 * SHOW_R)) if art else ''
    ticket = f'<g transform="translate({cx:.1f} {cy:.1f}) scale({SHOW_R / 21:.3f})">{DISC if record else TICKET}</g>'
    middle = ((ticket +                                   # under its picture, for where that can't be had
               f'<image href="{attr(pic)}" x="{cx - SHOW_R:.1f}" y="{cy - SHOW_R:.1f}" width="{2 * SHOW_R:.1f}" height="{2 * SHOW_R:.1f}" '
               f'preserveAspectRatio="xMidYMid slice" clip-path="circle({SHOW_R:.1f}px at {SHOW_R:.1f}px {SHOW_R:.1f}px)"></image>'
               f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{SHOW_R:.1f}" fill="none" stroke="{INK}" stroke-width="2.5"/>') if pic else
              ticket)
    if record and pic:                                    # a sleeve is drawn whole, in its own shape: never cropped round
        middle = (f'<rect x="{cx - SHOW_R:.1f}" y="{cy - SHOW_R:.1f}" width="{2 * SHOW_R:.1f}" height="{2 * SHOW_R:.1f}" fill="{PAPER}"/>'
                  f'<image href="{attr(pic)}" x="{cx - SHOW_R:.1f}" y="{cy - SHOW_R:.1f}" width="{2 * SHOW_R:.1f}" height="{2 * SHOW_R:.1f}"></image>')
    o(f'<a href="{here}">{middle}' + (f'<text class="cc-lab" x="{cx:.1f}" y="{sy:.1f}" text-anchor="middle" fill="{INK}" '
                                      f'font-weight="bold">{escape(show_line)}</text>' if show_line else '')
      + (f'<text class="cc-lab" x="{cx:.1f}" y="{sy + sub:.1f}" text-anchor="middle" fill="{INK2}" '
         f'font-size="0.62em">{escape(show_sub)}</text>' if show_sub else '') + '</a>')
    # the venue
    if venue:
        vx_, vy_ = venue_at
        vmark = (f'<circle cx="{vx_:.1f}" cy="{vy_:.1f}" r="{VENUE_R:.1f}" fill="{PAPER}" stroke="{INK}" stroke-width="1.6"/>'
                 f'<g transform="translate({vx_:.1f} {vy_:.1f}) scale({VENUE_R / 21:.3f})">{VENUE}</g>'
                 f'<text class="cc-lab" x="{vx_:.1f}" y="{vy:.1f}" text-anchor="middle" fill="{INK}" font-style="italic">{escape(clip(venue, 34))}</text>'
                 + (f'<text class="cc-lab" x="{vx_:.1f}" y="{vy + sub:.1f}" text-anchor="middle" fill="{INK2}" '
                    f'font-size="0.62em">{escape(clip(city, 40))}</text>' if city else ''))
        page = pages.get(venue)
        o(f'<a href="{attr(page)}">{vmark}</a>' if page else f'<g>{vmark}</g>')
    # the notes, over everything: the lines', then each picker's
    for lns, x, y, hit in notes:
        o(f'<g class="cc-h">{hit}{tip(lns, x, y)}</g>')
    for p in named_ring:
        x, y = pos[p]
        lead, also = spoke_from.get(p, (None, []))
        lns = [name[p] + (f' · {roles[p]}' if roles[p] else '')]
        i = act_of.get(p)
        if i is not None and acts[i]['title']:
            lns.append('with ' + acts[i]['title'])
        if also:
            lns.append(f'and with {name[lead]} elsewhere: ' + also[0]['text'] + (f' (+{len(also) - 1} more)' if len(also) > 1 else ''))
        box = labels[p][3]
        o(f'<g class="cc-h"><a href="{attr(viewer(p=name[p]))}"><circle cx="{x:.1f}" cy="{y:.1f}" r="15" fill="transparent"/>'
          f'<rect x="{box[0]:.1f}" y="{box[1]:.1f}" width="{box[2] - box[0]:.1f}" height="{box[3] - box[1]:.1f}" fill="transparent"/>'
          f'</a>{tip(lns, x, y)}</g>')
    for i, a in enumerate(acts):
        x, y = act_at[i]
        r = act_lab[i][4]
        who = [name[p] for p in a['members'] if p != a['lead']]
        lns = [a['title'] or 'the band', ('led by ' + name[a['lead']] + ', with ' if a['lead'] is not None else 'with ')
               + ', '.join(who[:3]) + (f' and {len(who) - 3} more' if len(who) > 3 else '') if who else 'on stage alone']
        if i == 0 and len(acts) > 1:
            lns.append('the main act')
        go = viewer(p=name[a['lead']]) if a['lead'] is not None else pages.get(a['title'], '')
        hit = f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r + 2:.1f}" fill="transparent"/>'
        o(f'<g class="cc-h">' + (f'<a href="{attr(go)}">{hit}</a>' if go else hit) + f'{tip(lns, x, y)}</g>')
    o('</svg>')

    legend = (KEY_LINES + 'a spoke: on its stage with their act · a line between two: they have played together elsewhere'
              '</div>')
    on_stage = len(cast)
    foot = f'{on_stage} on its stage' + (', billed to ' + ', then '.join(billed) if billed else '') + \
        (f' ({len(ring) - len(named_ring)} more not named)' if len(ring) > len(named_ring) else '') + '. A name opens their bacon graph.'
    return (f'<div class="connectome-card" data-show="{attr(title)}">'      # Connectome::OPENING, to the quote
            f'<div class="cc-head">Connectome <a class="cc-explore" href="{here}">⤢ explore</a></div>'
            + ''.join(out) + legend + f'<div class="cc-foot">{escape(foot)}</div></div>')


def clip(s, n):
    """A line cut to n letters, with an ellipsis where it was cut."""
    s = str(s or '')
    return s if len(s) <= n else s[:n - 1].rstrip() + '…'


# A show, a band, a venue, as the card marks them (each drawn for a circle of radius 21).
TICKET = ('<circle r="21" fill="%s" stroke="%s" stroke-width="1.5"/>' % (PAPER, INK) +
          '<path d="M-11 -7 h22 v4 a3 3 0 0 0 0 6 v4 h-22 v-4 a3 3 0 0 0 0 -6 z" fill="none" stroke="%s" stroke-width="1.8" '
          'stroke-linejoin="round"/>' % INK +
          '<path d="M-3 -7 v14" stroke="%s" stroke-width="1.2" stroke-dasharray="2 2"/>' % INK)
DISC = ('<circle r="21" fill="%s" stroke="%s" stroke-width="1.5"/>' % (PAPER, INK) +
        '<circle r="11" fill="none" stroke="%s" stroke-width="2"/><circle r="2.6" fill="%s"/>' % (INK, INK))
BAND = ('<g fill="%s">' % INK +
        '<circle cx="-8" cy="-5" r="4"/><circle cx="8" cy="-5" r="4"/><circle cx="0" cy="-8" r="4.4"/>'
        '<path d="M-14 9 q6 -11 12 0 z"/><path d="M2 9 q6 -11 12 0 z"/><path d="M-7 10 q7 -13 14 0 z"/></g>')
VENUE = ('<g fill="none" stroke="%s" stroke-width="2" stroke-linejoin="round">' % INK +
         '<path d="M-11 0 L0 -10 L11 0"/><path d="M-8 -2 v11 h16 v-11"/><path d="M-2 9 v-6 h4 v6"/></g>')

# ---------------------------------------------------------------------------

def load_store(db_path, pairs_path):
    db = sqlite3.connect(db_path)
    targets = {r[0]: r[1:] for r in db.execute('SELECT id, title, date, artist FROM targets')}
    groups = dict(db.execute('SELECT id, grp FROM targets'))
    with open(pairs_path) as f:
        pairs = json.load(f)
    return pairs, targets, groups


def load_whole(db_path):
    """What the big graph needs beyond the cards: each record or show in full, and every credit."""
    db = sqlite3.connect(db_path)
    cols = [c[1] for c in db.execute('PRAGMA table_info(targets)')]
    formats = 'formats' if 'formats' in cols else "''"      # a store built before records kept their formats
    venue, city = ('venue', 'city') if 'venue' in cols else ("''", "''")     # or before shows kept where they were
    poster = 'poster' if 'poster' in cols else "''"                           # or their posters
    bands = 'bands' if 'bands' in cols else "''"                              # or a show page's bands
    fetched = 'fetched' if 'fetched' in cols else "''"                        # or when each source was read
    sleeve = 'sleeve' if 'sleeve' in cols else "''"                           # or a record's sleeve
    whole = {r[0]: {'kind': r[1], 'title': r[2], 'date': r[3], 'artist': r[4], 'grp': r[5],
                    'formats': [f for f in (r[6] or '').split('; ') if f], 'venue': r[7] or '', 'city': r[8] or '',
                    'poster': r[9] or '', 'bands': json.loads(r[10]) if r[10] else [], 'fetched': r[11] or '',
                    'sleeve': json.loads(r[12]) if r[12] else None}
             for r in db.execute(f'SELECT id, kind, title, date, artist, grp, {formats}, {venue}, {city}, {poster}, {bands}, '
                                 f'{fetched}, {sleeve} FROM targets')}
    credits = db.execute('SELECT person, roles, target, scope, source FROM credits').fetchall()
    return whole, credits


def load_bands(db_path):
    """The bands the store holds, each with its stints in its page's order (connectome_store.py, band_page); [] from a
    store made before it kept them."""
    db = sqlite3.connect(db_path)
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'bands'").fetchone():
        return []
    bands = {r[0]: {'band': r[0], 'kind': r[1] or '', 'leader': r[2] or '', 'offshoot_of': r[3] or '',
                    'billed_as': [b for b in (r[4] or '').split('; ') if b], 'stints': []}
             for r in db.execute('SELECT name, kind, leader, offshoot_of, billed_as FROM bands ORDER BY name')}
    for band, member, plays, start, until in db.execute('SELECT band, member, plays, start, until FROM stints ORDER BY n'):
        if band in bands:
            bands[band]['stints'].append({'name': member, 'plays': plays or '', 'from': start or '', 'until': until or ''})
    return list(bands.values())


def presume(bands, named_on, whole, credits, alias):
    """Who a band's page says was in it on the night of each show billed to the band whose source names none of its
    members, presumed on that stage (Justin, #connectome, 17 Dec 2026, 04:52Z: "let's do the 'presumed lineup'
    thing for now - it's better than listing nothing. Just make sure it's clearly marked where appropriate"). Eight of
    Full Cord's eleven tapes name the band and nobody in it; a tape that names any member of the band is the source's
    word on who of it was there, and nothing is presumed of it. A band that goes by one of its members' names
    ("Billy Strings" is the man, and the band he fronts: Justin, #connectome, 18 Dec 2026, 21:24Z) is the exception
    in one thing: that member is named wherever the band is billed, so their name alone is the billing, not word of
    who else was there, and the rest are presumed beside them; they themselves, on the stage by the source, are not.
    Shows, and the sides of 78s (connectome_store.from_78:
    Justin, #connectome, 17 Dec 2026, 07:21Z, of "if the band page is verified, its members go on as presumed
    players": "yes that sounds good; build it"); another record's players are a session's. A 78's label gives a year
    or a month at most, read as its middle; a side with none is presumed only where the band's page gives one lineup.

    bands: verified pages only (load_bands), each member by their stints that day (connectome_store.lineup_at, read
    generously at both ends); named_on: band -> the targets a source names it on; credits: (person, roles, target,
    scope, source), the bands already out of them. Returns (credits, pairs, presumed): credits of scope 'presumed',
    each member's instrument as their stint that day says it and the band's page as the source; pairs of kind
    'presumed' between each presumed member and everyone else on that stage; and target -> (band, [members]).
    Names as the wiki knows them."""
    on_stage = defaultdict(set)
    for person, roles, target, scope, source in credits:
        if scope in connectome_graph.ON_STAGE:
            on_stage[target].add(alias.get(person, person))
    def fold(x):
        return ' '.join(str(x or '').casefold().split())

    def billed(d, b):
        # billed to the band: the tape's artist is the band, by its name or one it is billed as, with or without more
        # words after it ("Full Cord Bluegrass"), or a show page's act is. A band a source names on somebody else's
        # night (Della Mae on Sam Bush's) is named there, not billed: who of it sat in, nobody says.
        names = [fold(n) for n in [b['band']] + list(b.get('billed_as') or []) if n]
        a = fold(d.get('artist'))
        return any(a == n or a.startswith(n + ' ') for n in names) or \
            any(fold(act.get('title')) in names for act in d.get('bands') or [])

    out_credits, out_pairs, presumed = [], [], {}
    for b in bands:
        stints = b.get('stints') or []
        members = {alias.get(s['name'], s['name']) for s in stints}
        # whose name the band goes by: named on every night billed to it, which says nothing of the others
        goes_by = {fold(n) for n in [b['band']] + list(b.get('billed_as') or []) if n}
        namesake = {m for m in members | {alias.get(b.get('leader'), b.get('leader'))} if m and fold(m) in goes_by}
        page = WIKI_BASE + 'wiki/' + urllib.parse.quote(b['band'].replace(' ', '_'))
        for t in sorted(named_on.get(b['band'], ())):
            d = (whole or {}).get(t) or {}
            day = (d.get('date') or '')[:10]
            side = t.startswith(connectome_graph.G78)
            if side and len(day) in (4, 7):
                day = day + ('-07-01' if len(day) == 4 else '-15')
            if not (d.get('kind') == 'show' or side) or on_stage[t] & (members - namesake) or t in presumed or not billed(d, b):
                continue
            if len(day) == 10:
                at = lambda some: connectome_store.lineup_at(some, day)
            elif side and len(connectome_store.lineups(stints)) == 1:
                at = lambda some: [s['name'] for s in some]
            else:
                continue
            # the band's namesake, where the source has them on the stage, is there by the source and not presumed
            who = [w for w in dict.fromkeys(alias.get(n, n) for n in at(stints)) if w not in on_stage[t]]
            if not who:
                continue
            for w in who:
                plays = [s.get('plays') or '' for s in stints if alias.get(s['name'], s['name']) == w
                         and w in [alias.get(n, n) for n in at([s])]]
                out_credits.append((w, '; '.join(p for p in plays if p), t, 'presumed', page))
            everyone = sorted(set(who) | on_stage[t])
            for i, x in enumerate(everyone):
                for y in everyone[i + 1:]:
                    if x in who or y in who:
                        out_pairs.append({'a': x, 'b': y, 'target': t, 'kind': 'presumed', 'tracks': []})
            presumed[t] = (b['band'], who)
    return out_credits, out_pairs, presumed


ERA_SHORTEST = 90          # days: a lineup that lasted less is the news of two changes landing apart, not an era


def eras(bands, alias):
    """Each verified band's lineups (connectome_store.lineups, from its page's stints) as eras, each a node two of its
    members are one step apart through (Justin, #connectome, 17 Dec 2026, 17:39Z: "For bands whose personnel are
    documented on pickipedia, we can, at a minimum, have snapshots/eras with discrete membership (including
    'current'), which can then serve as very simple vectors. It'd be nice to just be able to have a band at the center
    of a graph"; 17:47Z, to blu's eras, era lines below every shared show and record, and dropping an era shorter than
    90 days: "sure"). It is a roster, not a recording: who you'd expect, never evidence of who played.

    An era shorter than ERA_SHORTEST, between two dated changes, is left out: the McCourys' page makes one of 14 days
    in February 2025, between Jason Carter's leaving and Christian Ward's coming, each the day it was news.

    Returns (credits, pairs, whole, of): credits of scope 'era', each member's instrument as their stint says and the
    band's page as the source; pairs of kind 'era' between each two members; whole: era id -> its target ({kind:
    'era', title, date, until, artist: the band}); of: band -> its era ids, oldest first. Names as the wiki knows them."""
    import datetime as dt
    credits, pairs, whole, of = [], [], {}, {}
    for b in bands:
        stints = b.get('stints') or []
        page = WIKI_BASE + 'wiki/' + urllib.parse.quote(b['band'].replace(' ', '_'))
        for start, until, names in connectome_store.lineups(stints):
            if start and until and (dt.date.fromisoformat(until) - dt.date.fromisoformat(start)).days < ERA_SHORTEST:
                continue
            last = (dt.date.fromisoformat(until) - dt.timedelta(days=1)).year if until else None
            span = (f"{start[:4]}–{last}" if start[:4] != str(last) else start[:4]) if start and last else \
                f"{start[:4]}–now" if start else f"until {last}" if last else 'current'
            era = f"era:{b['band']}|{start}"
            who = list(dict.fromkeys(alias.get(n, n) for n in names))
            whole[era] = {'kind': 'era', 'title': f"{b['band']} ({span})", 'date': start, 'until': until,
                          'artist': b['band'], 'grp': era, 'formats': [], 'makers': []}
            of.setdefault(b['band'], []).append(era)
            day = start or '0000-01-01'
            for w in who:
                plays = [st.get('plays') or '' for st in stints if alias.get(st['name'], st['name']) == w
                         and st['name'] in connectome_store.lineup_at([st], day)]
                credits.append((w, '; '.join(dict.fromkeys(x for x in plays if x)), era, 'era', page))
            for i, x in enumerate(who):
                for y in who[i + 1:]:
                    pairs.append({'a': x, 'b': y, 'target': era, 'kind': 'era', 'tracks': []})
    return credits, pairs, whole, of


def tiers_of(whole, epoch=''):
    """Each record's and show's tier, by what its source says it came out on, its own date and the day the DRM
    period begins (connectome_graph.tier: a pressing counts from before that period)."""
    return {t: connectome_graph.tier(t, d.get('formats'), d.get('date'), epoch) for t, d in (whole or {}).items()}


def build(pairs, targets, groups, wiki, today, only=None, whole=None, credits=(), bands=()):
    names = {p['a'] for p in pairs} | {p['b'] for p in pairs} | {c[0] for c in credits}   # a credit's spelling joins too
    # and each band's members and leader, who are pickers whether or not a source has put them on a stage yet
    names |= {n for b in bands for n in [b.get('leader')] + [s['name'] for s in b.get('stints', [])] if n}
    # and each name a record's artist credit gives, so who made it is known by the wiki's own name
    names |= {n for d in (whole or {}).values() if d.get('kind') == 'record' for n in connectome_graph.credited(d.get('artist', ''))}
    resolved = wiki.resolve(names)
    alias = {n: (t if ok else n) for n, (t, ok) in resolved.items()}
    exists = {t for t, ok in resolved.values() if ok}
    epoch = wiki.epoch()
    tiers = tiers_of(whole, epoch)
    shows = {t for t, d in (whole or {}).items() if d.get('kind') == 'show'} if whole else None
    # A band is never a picker (Cryptograss:Bacon graphs/Bands; decided 27 Nov 2026): a name a source wrote down
    # that is a band's page, or one of the names that page says it is billed as, comes out of the pickers, and
    # where the source named it is kept with the band. The wiki says what is a band; nothing here guesses one.
    # A band billed under its leader's name ("Billy Strings" is Billy Strings (band)) leaves the leader a picker:
    # a name that is anybody's leader or member is a person's.
    persons = {x.lower() for b in bands for n in [b.get('leader')] + [s['name'] for s in b.get('stints', [])] if n
               for x in (n, alias.get(n, n))}
    called = {}
    for b in bands:
        for n in [b['band']] + list(b.get('billed_as') or []):
            if n.lower() not in persons and alias.get(n, n).lower() not in persons:
                called.setdefault(n.lower(), b['band'])
    banded = {n: called[k] for n in names for k in (alias.get(n, n).lower(), n.lower()) if k in called}
    named_on = defaultdict(set)                             # band -> the records and shows a source names it on
    for c in credits:
        if c[0] in banded and c[3] != 'none':
            named_on[banded[c[0]]].add(c[2])
    # A band that goes by a person's name is in no credit: a credit of that name is the person's. Its nights are the
    # shows billed to exactly that name, the tape's own artist line or a show page's ("Billy Strings Live at ..." is
    # the band's night, and Billy Strings the man is on its stage). Exactly: "Billy Strings & Don Julin" is another act.
    fold = lambda x: ' '.join(str(x or '').casefold().split())
    goes_by_a_person = {}
    for b in bands:
        for n in [b['band']] + list(b.get('billed_as') or []):
            if n.lower() in persons or alias.get(n, n).lower() in persons:
                goes_by_a_person.setdefault(fold(n), b['band'])
    for t, d in (whole or {}).items() if goes_by_a_person else ():
        if d.get('kind') == 'show' and fold(d.get('artist')) in goes_by_a_person:
            named_on[goes_by_a_person[fold(d.get('artist'))]].add(t)
    pairs = [p for p in pairs if p['a'] not in banded and p['b'] not in banded]
    credits = [c for c in credits if c[0] not in banded]
    # The song pages' cuts, read once (for the song cards below too), and a cut a page leaves off Rabbithole taken off
    # its record here (omitted_cuts, without_omitted). (A credit names no track, so whoever is on such a cut alone
    # stays on its record's cast; on Nanny State Fiddler, the first, everyone is on its other song too.)
    cuts_said = wiki.studio_cuts() if hasattr(wiki, 'studio_cuts') else {}
    left_off = omitted_cuts(cuts_said)
    if left_off and whole:
        pairs = without_omitted(pairs, whole, left_off)
    # and where a show is billed to a band and names nobody in it, its lineup that night, presumed (presume)
    more_credits, more_pairs, presumed = presume(bands, named_on, whole, credits, alias)
    pairs, credits = pairs + more_pairs, list(credits) + more_credits
    store = Store(pairs, targets, groups, alias, tiers, shows)

    # The featured pickers are set aside for now (Justin, #connectome, 15 Nov 2026): the page isn't read.
    month, featured = None, []
    inst = wiki.instruments()

    def has_page(n):
        return n in exists

    musicians = [only] if only and not only.startswith('Song:') else ([] if only else wiki.musician_pages())
    pics = wiki.portraits(musicians) if musicians else {}   # each musician page's own picture, for the big graph
    shorts = wiki.short_names(musicians) if musicians and hasattr(wiki, 'short_names') else {}   # and what to call them in a tight spot
    graph = None
    song_cards = {}
    cut_cards = {}
    if whole is not None:                            # the big graph's one file, from the same store and names
        # The song pages' own cuts are the source (magent, #connectome, 15 Nov 2026); the store's credits
        # and pairs stay out of songcast — a page's key is the song's real title, and the store's arthel
        # slugs made ghosts beside them. The icons the wiki keeps decide what a role draws.
        icons = wiki.instrument_icons() if hasattr(wiki, 'instrument_icons') else set()
        cutmap = {}
        for page_title, cs in cuts_said.items():
            song_title = page_title[len('Song:'):] if page_title.startswith('Song:') else page_title
            entry = []
            for c in cs:
                if c.get('omit'):
                    continue                                        # left off Rabbithole: no cut card, nothing to play
                target = next((t for t, d in whole.items() if d.get('kind') == 'record' and d.get('title') == c['record']), None)
                if target is None:
                    continue
                entry.append({'record': c['record'], 'number': c['number'], 'cid': c['cid'],
                              'recorded': c.get('recorded', ''), 'target': target,
                              'cast': {alias.get(n, n): r for n, r in c['cast'].items()},
                              'writers': [alias.get(n, n) for n in c.get('writers', [])],
                              'charts': [[sec, kind, alias.get(who, who), inst] for sec, kind, who, inst in c.get('charts', [])]})
            if entry:
                cutmap[song_title] = entry
        # The recording artist of each cut: the record page's {{Record|artist=}} — the node a route home
        # points at when a reader walks out of a cut's graph (Justin, #connectome, 15 Nov 2026, 04:53Z).
        recs = sorted({c['record'] for cs in cutmap.values() for c in cs})
        artists = wiki.record_artists(recs) if recs and hasattr(wiki, 'record_artists') else {}
        for cs in cutmap.values():
            for c in cs:
                c['artist'] = artists.get(c['record'], '')
        asked = connectome_graph.arthel_pages(store.pairs, whole, song)
        found = wiki.resolve(asked) if asked else {}
        # The store's arthel slugs are titles of their own mind ('To' where the page has 'to'); ask the
        # pages' own titles too, so a cut's card reaches the page it sits on.
        stale = ['Song:' + s for s in cutmap if 'Song:' + s not in found]
        if stale:
            found.update(wiki.resolve(stale))
        # And a slug that drops a page's marks has no page by its own name and, unless someone wrote one, no redirect:
        # arthel's "The Place To Which Ill Return Someday" is Song:The Place to Which I'll Return, Someday, the page
        # its cut on Vowel Sounds is written on. The song then had no page on the graph, and could not have played
        # whatever its page said (Justin, #connectome, 4 Dec 2026, 07:06Z, found it unplayable). The same letters in
        # the same order are the same song: a name with no page of its own takes the page of one found that has them.
        by_letters = {}
        for n, (t, ok) in found.items():
            if ok and n.startswith('Song:'):
                by_letters.setdefault(song_letters(t), (t, ok))
        for n in asked:
            if n.startswith('Song:') and not found.get(n, ('', False))[1] and song_letters(n) in by_letters:
                found[n] = by_letters[song_letters(n)]
        pages = {n: page_url(t) for n, (t, ok) in found.items() if ok}
        # a page may be asked for by two names, the slug's and its own: what it plays is said under each
        song_names = {}
        for n, (t, ok) in found.items():
            if ok and n.startswith('Song:'):
                song_names.setdefault(t, []).append(n[len('Song:'):])
        heard = wiki.listens(song_names) if song_names else {}
        plays = {name: cid for t, cid in heard.items() for name in song_names.get(t, [])}
        # cryptograss's own records, as their Record pages give them (Justin, #connectome, 15 Nov 2026): the
        # artist, so a cut says whose it is; and the art, drawn in the record's circle and its cuts'.
        own = sorted({d['title'] for t, d in whole.items() if t.startswith('arthel:') and d.get('kind') == 'record'
                      and d.get('title')})
        who = wiki.record_artists(own) if own and hasattr(wiki, 'record_artists') else {}
        art = wiki.record_art(own) if own and hasattr(wiki, 'record_art') else {}
        for t, d in whole.items():
            if t.startswith('arthel:') and d.get('kind') == 'record':
                if who.get(d.get('title')) and not d.get('artist'):
                    d['artist'] = alias.get(who[d['title']], who[d['title']])
                if art.get(d.get('title')):
                    d['art'] = art[d['title']]
        # A show's poster, in its circle as a record's art is (connectome_store.py, arthel_poster and tape_poster):
        # a small picture's address as it stands; a wiki file only where the wiki has it, so a poster not yet put
        # there draws nothing rather than a broken picture.
        files = sorted({'File:' + d['poster'] for d in whole.values() if d.get('kind') == 'show' and d.get('poster')
                        and not d['poster'].startswith('https://')})
        there = {n[len('File:'):] for n, (_, ok) in (wiki.resolve(files) if files else {}).items() if ok}
        for d in whole.values():
            if poster_art(d, there):
                d['art'] = poster_art(d, there)
        # Who made each record, by the wiki's own names: the recording artist stands first at the end of a
        # song's line (Justin, #connectome, 15 Nov 2026, 07:29Z), and a credit writes "Bronwyn Keith-Hynes"
        # where her page is Bronwyn.
        for t, d in whole.items():
            if d.get('kind') == 'record':
                d['makers'] = [alias.get(n, n) for n in connectome_graph.credited(d.get('artist', ''))]
            if d.get('bands'):                                      # a show page's bands, by the wiki's names
                d['bands'] = [{'title': b.get('title', ''), 'members': [alias.get(n, n) for n in b.get('members', [])]}
                              for b in d['bands']]
        # and each band's eras, a node of their own (eras): the graph's alone, as presumed shows are the cards' too
        era_credits, era_pairs, era_whole, era_of = eras(bands, alias)
        graph = connectome_graph.export(
            store.pairs + era_pairs, dict(whole, **era_whole),
            [(alias.get(c[0], c[0]),) + tuple(c[1:]) for c in credits] + era_credits,
            has_page, inst, featured, month, song, pages, today.isoformat(), plays, cutmap, icons,
            pics=pics, shorts=shorts, presumed=presumed, epoch=epoch,
            bands=[dict(b, leader=alias.get(b.get('leader'), b.get('leader') or ''),
                        stints=[dict(s, name=alias.get(s['name'], s['name'])) for s in b.get('stints', [])],
                        on=sorted(named_on.get(b['band'], ())), eras=era_of.get(b['band'], [])) for b in bands])
        # Who wrote each song, where its page says (Justin, #connectome, 23 Nov 2026, 18:30Z: a song's card says
        # "by <author(s)>" or "traditional", and its pills the authors "in most situations"): song -> [names], or
        # 'traditional'. Only songs the graph names: a track's songs, and the cuts'.
        named = {s for _, _, ev in graph['ties'] for e in ev for s in e[3]} | {c['song'] for c in graph['songcast'].values()}
        heard_by = wiki.song_authors() if hasattr(wiki, 'song_authors') else {}
        # keyed by the graph's own name for the song: a store's slug may say "Barlows Jig" for "Barlow's Jig"
        by_key = {song_key(s): said for s, said in heard_by.items()}
        graph['authors'] = {s: by_key[song_key(s)] for s in sorted(named) if song_key(s) in by_key}
        # Whose song each is, for a night that covers it: every Song page that says, on a graph or not, since a tape's
        # songs are in none of them (song_index.py writes "Loser (Grateful Dead cover)" by it).
        graph['originals'] = dict(sorted(wiki.song_originals().items())) if hasattr(wiki, 'song_originals') else {}
        # The places and the acts of the shows, where the wiki has a page for them (Justin, #connectome, 26 Nov 2026,
        # 02:15Z: "The venue also makes sense to have a bacon vector, at least if it has a pickipedia page"): name ->
        # its page. A venue or an act with no page is drawn all the same, and goes nowhere.
        places = {m[9][1] for m in graph['music'] if len(m) > 9 and m[9][1]} | \
                 {a[0] for acts in graph.get('acts', {}).values() for a in acts if a[0]}
        placed = wiki.resolve(sorted(n for n in places if not re.search(r'[\[\]{}|#<>]', n))) if places and hasattr(wiki, 'resolve') else {}
        graph['wikipages'] = {n: page_url(tt) for n, (tt, ok) in sorted(placed.items()) if ok}
        # Song cards: one graph per cut, the page's file carrying each of its cuts in the page's own order
        # (Justin, #connectome, 15 Nov 2026, 01:58Z: each cut displays its own graph).
        songcast = graph.get('songcast') or {}
        people = graph.get('people') or []
        targets = graph.get('music') or []
        real = {t for t, ok in found.values() if ok}                # found is keyed by the asked slug; the
        for song_title, cs in cutmap.items():                       # page's own title is what a cut names
            page_title = 'Song:' + song_title
            if page_title not in real or (only and only != page_title):
                continue
            parts = []
            for c in cs:
                key = c['cid'] or (c['target'] + '|' + song_title if song_title else '')
                sc = songcast.get(key)
                if not sc or not sc['pickers'] or not sc['on']:
                    continue
                cast = [(people[i][0], r) for i, r, _ in sc['pickers'] if 0 <= i < len(people)]
                cut = song_cut(whole, tiers, pages, targets[sc['on'][0]][0])
                if not cast:
                    continue
                cut['key'] = key
                cut['number'] = sc.get('number', '')
                cut['recorded'] = sc.get('recorded', '')
                html = song_card(song_title, cut, cast, store, has_page, inst, play=c['cid'], icons=icons)
                if html:
                    parts.append(html)
                    cut_cards.setdefault(page_title, {})[f"{c['record']}|{c['number']}|{c['cid']}"] = html
            if parts:
                song_cards[page_title] = ''.join(parts)
    # The cards, once whose each record and song is is known: a card names a song's artist before its sidemen.
    made, wrote = owners(graph) if graph else ({}, {})
    cards, skipped = {}, []
    for title in musicians:
        html = card(title, store, has_page, inst, made=made, wrote=wrote) if title in store.by else None
        if html is None:
            skipped.append(title)
        else:
            cards[title] = html
    # Every picker the graph knows who has no page here yet gets a card too, for the wiki's search to show
    # (Justin, #emergence, 8 Dec 2026: someone who searches a person "gets no apparent response, even if we have a
    # bacon graph for them"). Named as a page's card is, by the md5 of the name, so the search finds it by the
    # graph's own name (names.json), and the card is the page's already on the day the page is made.
    search_cards = {}
    if not only:
        for n in sorted(store.by):
            if has_page(n) or n in cards:
                continue
            html = card(n, store, has_page, inst, made=made, wrote=wrote)
            if html is not None:
                search_cards[n] = html
    # The pages that ask for a graph of their own ({{Bacon graph of this page}}): the pickers they link, through
    # the wiki's redirects, round them. A picker's own page, or a song's, keeps the card it has.
    page_cards = {}
    if not (only and only.startswith('Song:')):
        asking = [only] if only else (wiki.bacon_pages() if hasattr(wiki, 'bacon_pages') else [])
        asking = [t for t in asking if t not in cards and t not in song_cards]
        linked = wiki.links(asking) if asking and hasattr(wiki, 'links') else {}
        seen = wiki.resolve(sorted({x for xs in linked.values() for x in xs})) if linked else {}
        for t in asking:
            html = page_card(t, [seen.get(x, (x, False))[0] for x in linked.get(t, [])], store, has_page, inst)
            if html:
                page_cards[t] = html
                if graph is not None:
                    idx = {row[0]: i for i, row in enumerate(graph.get('people') or [])}
                    ranked, _ = page_order(t, [seen.get(x, (x, False))[0] for x in linked.get(t, [])], store)
                    graph.setdefault('pages', {})[t] = [idx[n] for n in ranked if n in idx]
    # The wiki's own show pages, each with its show's graph (Justin, #connectome, 26 Nov 2026, 02:15Z: "The show page
    # itself needs to have the bacon graph SVG embedded and clickable"): Template:Show puts it there by {{#connectome:}}.
    show_cards = {}
    if graph is not None and not (only and not only.startswith('Show:')):
        for mi, row in enumerate(graph.get('music') or []):
            if not row[0].startswith('wiki:'):
                continue
            t = row[0][len('wiki:'):]
            if only and only != t:
                continue
            html = show_card(t, mi, graph, store, has_page, icons)
            if html:
                show_cards[t] = html
    # Every other show and record, drawn the same way: no page shows one, but a shared link's picture is made of it
    # (Justin, #connectome, 24 Dec 2026, 18:00Z; card_picture.py). A lineup by a band's page is neither, and isn't.
    piece_cards = {}
    if graph is not None and not only:
        for mi, row in enumerate(graph.get('music') or []):
            if row[1] in ('show', 'record') and not row[0].startswith('wiki:'):
                html = show_card(row[0], mi, graph, store, has_page, icons)
                if html:
                    piece_cards[row[0]] = html
    # Each picker's page in words: what the graph just made knows of them, in the graphs' own order (Justin, by voice
    # in #ramp, 11 Dec 2026, 18:05Z: picker pages "include ... all that we know from bacon graphs"; connectome_words.py).
    # The tapes of one night are one line there, by the store's own groups.
    words = {}
    if graph is not None and not (only and only.startswith(('Song:', 'Show:'))):
        words = connectome_words.words(graph, {t: d.get('grp') for t, d in whole.items()})
        if only:
            words = {n: h for n, h in words.items() if n == only}
    return {'month': month, 'featured': featured, 'cards': cards, 'skipped': sorted(skipped), 'graph': graph,
            'words': words, 'epoch': epoch,
            'song_cards': song_cards, 'cut_cards': cut_cards, 'page_cards': page_cards, 'show_cards': show_cards,
            'piece_cards': piece_cards,
            'search_cards': search_cards, 'pairs': store.pairs, 'names': {k: sorted(v) for k, v in sorted(store.raw.items())}}


def to_picture(result):
    """What a shared link may name and there is a card of: [[the link's key, the card's file under --out], ...], the
    ones likelier to be shared first, since a build draws as many as it has time for (card_picture.py). A show or a
    record goes by its key in graph.json's music; a picker, a song and a page by p:, s: and page: and their name, as
    /bacon's ?p=, ?s= and ?page= say them. No key of the music's starts with any of those."""
    out = [['wiki:' + t, 'cards/' + card_file(t)] for t in sorted(result.get('show_cards', {}))]
    out += [['s:' + t.removeprefix('Song:'), 'cards/' + card_file(t)] for t in sorted(result.get('song_cards', {}))]
    out += [['page:' + t, 'cards/' + card_file(t)] for t in sorted(result.get('page_cards', {}))]
    out += [['p:' + n, 'cards/' + card_file(n)] for n in sorted(result['cards'])]
    out += [[k, 'pieces/' + card_file(k)] for k in sorted(result.get('piece_cards', {}), key=lambda k: (not k.startswith('arthel:'), k))]
    out += [['p:' + n, 'cards/' + card_file(n)] for n in sorted(result.get('search_cards', {})) if n not in result['cards']]
    return out


def write(result, out_dir, built_from):
    os.makedirs(os.path.join(out_dir, 'cards'), exist_ok=True)
    # The search's cards first: a page's own card of the same name, written after, is the one kept.
    for name, html in result.get('search_cards', {}).items():
        with open(os.path.join(out_dir, 'cards', card_file(name)), 'w') as f:
            f.write(html)
    for title, html in result['cards'].items():
        with open(os.path.join(out_dir, 'cards', card_file(title)), 'w') as f:
            f.write(html)
    for title, html in result.get('song_cards', {}).items():
        with open(os.path.join(out_dir, 'cards', card_file(title)), 'w') as f:
            f.write(html)
    for title, html in result.get('page_cards', {}).items():
        with open(os.path.join(out_dir, 'cards', card_file(title)), 'w') as f:
            f.write(html)
    for title, html in result.get('show_cards', {}).items():
        with open(os.path.join(out_dir, 'cards', card_file(title)), 'w') as f:
            f.write(html)
    # The shows and records no page shows: beside the cards, not among them, so only their pictures are published.
    os.makedirs(os.path.join(out_dir, 'pieces'), exist_ok=True)
    for key, html in result.get('piece_cards', {}).items():
        with open(os.path.join(out_dir, 'pieces', card_file(key)), 'w') as f:
            f.write(html)
    with open(os.path.join(out_dir, 'to-picture.json'), 'w') as f:
        json.dump(to_picture(result), f, ensure_ascii=False)
    # Each cut its own file, named as Connectome::cutFileFor names it: the page's title and the cut's own
    # params, as {{Studio cut}} passes them (Justin, #connectome, 15 Nov 2026: the graph lives with the block).
    for title, cuts in result.get('cut_cards', {}).items():
        for key, html in cuts.items():
            record, number, cid = (key.split('|') + ['', '', ''])[:3]
            with open(os.path.join(out_dir, 'cards',
                                   card_file(title + '|' + record + '|' + number + '|' + cid)), 'w') as f:
                f.write(html)
    # A picker's page in words, beside the cards and named as a card is; a folder of its own, swapped in whole.
    os.makedirs(os.path.join(out_dir, 'words'), exist_ok=True)
    for name, html in result.get('words', {}).items():
        with open(os.path.join(out_dir, 'words', connectome_words.file_for(name)), 'w') as f:
            f.write(html)
    with open(os.path.join(out_dir, 'pairs.json'), 'w') as f:
        json.dump(result['pairs'], f)
    with open(os.path.join(out_dir, 'names.json'), 'w') as f:
        json.dump(result['names'], f)
    if result.get('graph') is not None:
        with open(os.path.join(out_dir, 'graph.json'), 'w') as f:
            json.dump(result['graph'], f, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(out_dir, 'cards.json'), 'w') as f:
        json.dump({'month': result['month'], 'featured': result['featured'],
                   'cards': {t: card_file(t) for t in sorted(result['cards'])},
                   'song_cards': {t: card_file(t) for t in sorted(result.get('song_cards', {}))},
                   'page_cards': {t: card_file(t) for t in sorted(result.get('page_cards', {}))},
                   'show_cards': {t: card_file(t) for t in sorted(result.get('show_cards', {}))},
                   'search_cards': {t: card_file(t) for t in sorted(result.get('search_cards', {}))},
                   'cut_cards': {t: {k: card_file(t + '|' + k) for k in sorted(ks)}
                                 for t, ks in sorted(result.get('cut_cards', {}).items())},
                   'no_card': result['skipped'], 'built_from': built_from}, f, indent=1)


def poster_art(d, there=()):
    """The picture a piece's own source gives it, to draw in its circle: a small picture's address as it stands, for
    a show's poster or a record's sleeve (folkways.py keeps a copy of Folkways' own); a wiki file only for a show,
    and only where the wiki has it (`there`). '' for none."""
    p = d.get('poster') or ''
    return p if p.startswith('https://') or (p in there and d.get('kind') == 'show') else ''


def main(argv):
    ap = argparse.ArgumentParser(description='Connectome cards for musician pages.')
    ap.add_argument('--db', required=True)
    ap.add_argument('--pairs', required=True)
    ap.add_argument('--wiki', default='https://pickipedia.xyz/')
    ap.add_argument('--out', required=True)
    ap.add_argument('--only', help='one page title, for trying a card')
    ap.add_argument('--today', help="YYYY-MM-DD; the build's date")
    ap.add_argument('--arthel', help="arthel's src/data: the shows whose set stones graph.json carries (set_stones.py)")
    ap.add_argument('--releases', help="the store's releases.json: the days and times the show pages write (show_nights.py)")
    ap.add_argument('--blocks', help='a file of mined blocks\' times, kept between builds (show_nights.py)')
    a = ap.parse_args(argv)
    today = date.fromisoformat(a.today) if a.today else date.today()
    if a.arthel:
        ARTHEL_TITLES.update({k: v for k, v in arthel_titles(os.path.join(a.arthel, 'songs_and_tunes')).items()
                              if k not in ARTHEL_TITLES})
    pairs, targets, groups = load_store(a.db, a.pairs)
    whole, credits = load_whole(a.db)
    result = build(pairs, targets, groups, Wiki(a.wiki), today, a.only, whole, credits, load_bands(a.db))
    if a.arthel and result.get('graph') is not None:
        set_stones.into(result['graph'], a.arthel, wiki=a.wiki)        # and who bears each, by the wiki's names (set_stones.py)
    if result.get('graph') is not None and (a.arthel or a.releases or a.blocks):
        show_nights.into(result['graph'], a.arthel, a.releases, a.blocks)   # when each show was, for its card
    write(result, a.out, {'db': os.path.basename(a.db), 'wiki': a.wiki, 'today': today.isoformat()})
    print(f"The DRM period begins {result['epoch']}, as {connectome_graph.EPOCH_PAGE} defines it" if result.get('epoch') else
          f"No day on {connectome_graph.EPOCH_PAGE} that a person has verified: no DRM period, and a pressing of any year counts")
    print(f"{len(result['cards'])} cards; "
          f"{len(result.get('song_cards', {}))} song cards; "
          f"{len(result.get('page_cards', {}))} page cards; "
          f"{len(result.get('show_cards', {}))} show cards; "
          f"{len(result.get('piece_cards', {}))} other shows and records drawn for their links; "
          f"{len(result.get('search_cards', {}))} cards for the search; "
          f"{len(result.get('words', {}))} pickers in words; "
          f"no card for {len(result['skipped'])} pages", file=sys.stderr)


if __name__ == '__main__':
    main(sys.argv[1:])
