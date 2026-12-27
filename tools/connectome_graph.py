#!/usr/bin/env python3
"""
Connectome graph: the one file the big graph (assets/connectome/) draws from.

Built beside the cards, by connectome_card.py, from the same store and the same
names, so a card and the graph it opens never disagree. (Justin, #connectome,
13 Nov 2026: the big graph, again from scratch.)

graph.json:
  people    [name, has a page (1/0), instrument]; a picker's place in this list is
            its number everywhere below. The instrument is the wiki's own
            (Primary instrument), or "" when the wiki doesn't say
  music     [id, kind, artist, date, title, tier, source, page]: a record or a show.
            In the file a row has a ninth item, its cover art, and a show that has them a tenth,
            [name, venue, city]: its own name, and where it was.
            source is where a reader can check it; page is its wiki page, "" without one
  cast      beside each music: [picker, roles as the source wrote them], who is on it
  music     [key, kind, artist, date, title, tier, source, page, art]: art, the file its Record page's
            {{Record|art=}} names, for cryptograss's own records ('' where none is said)
  ties      [a, b, [[music, how, weight, songs], ...]]: each time two pickers are on
            one record or show; one entry per record or show, the closest way the
            sources put them together
  songs     song title -> its wiki page, for the songs that have one
  songcast   cut cid -> { song, on: [music...], number, recorded, artist, writers, pickers: [[picker, roles, icon], ...] }:
            each cut of each song on cryptograss's own records, as its Song: page's {{Studio cut}} states
            it — the record, the track number, when it was recorded, who the page says is on it and with
            what, each with the icon the wiki keeps for that role. Keyed by the cut's cid, or by its record
            and number when no cid is stated. The store's credits and pairs stay out of it: a page's key is
            the song's real title, and the store's arthel slugs made ghosts beside them
  plays     song title -> the track its Song: page says to play in Rabbithole (the CID in
            its {{Listen in Rabbithole}}), for songs on cryptograss's own records. A taped
            show's song of the same name is another recording, and gets none
  made      beside each music: [picker, ...], who made a record: each picker its artist credit names, as
            the wiki knows them ("Jerry Garcia, David Grisman": both), and the artist its Record page names
            where cryptograss cut it; [] for a show. At the other end of a song's line the recording artist
            stands first, then the writer (Justin, #connectome, 15 Nov 2026, 07:29Z)
  fetched   beside each music: when its source was read, as the store says (connectome_store.py stamp_fetched):
            ISO 8601, UTC; '' where it doesn't. The key is absent while no music says (Justin, #connectome, 29 Nov
            2026, 19:25Z: a card's bottom line says "what source was used and when it was fetched")
  taped     music (its place in the list, as a string) -> b, x, a or m: how a tape was made, where its taper's
            `source` says: off the soundboard, a matrix, off the air, microphones (tapes, below). What the taper
            wrote, whole, is in tapes.json beside this file: tape key -> [source, lineage, taper, transferer]
  sleeves   music (its place in the list, as a string) -> [width, height, notes]: a record whose art is the sleeve
            Folkways shows for it (folkways.py), the picture's own size, so it is drawn in its own shape and never
            cut to a circle, and where Folkways' liner notes for it are, '' for none (Justin, #connectome, 29 Nov
            2026, 20:35Z). The key is absent while no record has one
  licences  music (its place in the list, as a string) -> [licence, where]: a record or a show a source states a
            Creative Commons licence for: the licence's own address, and the page that states it (its Bandcamp page,
            or the page its Release on the wiki names; '' where that is no web address).
            The key is absent while none does (Justin, #connectome, 2 Dec 2026, 00:11Z)
  featured  this month's featured pickers (Cryptograss:Connectome/Featured), and month
  epoch     the day the DRM period begins, "2001-07-20", as PickiPedia:FLAC epoch defines it (epoch_from): what the
            tiers here were told apart by, and what the key says. The key is absent while the page gives none
  bands     [name, kind, leader, offshoot of, [billed as, ...], [[picker, plays, from, until], ...], [music, ...]]:
            each band the wiki has a page for, as far as a person has verified it (Cryptograss:Bacon graphs/Bands).
            name is its page; kind is regular, rotating, pickup or '' where the page doesn't say; leader is a picker,
            or -1; the stints are its page's {{Band member}} lines in its order, dates as written ('' where no source
            gives a start, or for someone still in it); the music is where a source names the band itself ("w/ Della
            Mae"). A stint says who you'd expect to see and is no tie of its own. Then the band's eras, oldest first:
            the music entries (kind 'era') of its lineups (connectome_card.eras), each tying its members at how 0,
            below everything played. The key is absent while the wiki has no band
  nights    music (its place in the list, as a string) -> [at, zone, day, clock, how, ahead]: when a show dated by a
            block, or by its page's day, was, for its card. Added at the cards' build, as the stones are: see
            show_nights.py
  aka       another key -> music (its place in the list): the key of a night's own Show: page, wiki:<page>, where the
            night is one of arthel's shows too and goes by arthel's key (connectome_store.one_night; magent,
            #merch.table, 27 Dec 2026: the Bundy Museum night stood here twice, and its stones hung on one of the
            two). A link that names the page's key opens the night; the night's row names the page as its page.
            The key is absent while no night has two

how:    3 the same track, 2 the same stage, 1 the same record (no source puts them
        on the same track). Only 3 and 2 are "played with".

tier (PickiPedia:Release_Types), read from the source and never guessed:
        2 Permanent Release: a Live Music Archive tape (archive.org's etree collection,
          whose policy keeps a tape free to trade; one it only streams, a Grateful Dead
          soundboard, counts where archive.org hands over another tape of the same
          night: a night is drawn by its best tape), one of cryptograss's Creative
          Commons records, or anything a source states a Creative Commons licence for
          (a record's own Bandcamp page: connectome_store.bandcamp_says)
        1 Full Release: the source lists it on a carrier with no DRM (a CD that isn't
          marked copy-protected, vinyl, tape), dated before the DRM period (the FLAC epoch,
          whose day the wiki defines: epoch_from, in_drm_period), or as a lossless file (FLAC, WAV, AIFF) of any
          year, and doesn't mark that pressing a promo, a test pressing or an unofficial release; a
          "phonograph record", the Smithsonian's Folklife catalog's words for one (PRESSED); a
          record its artist sells on Bandcamp, which sells files with no DRM; or
          a tape archive.org holds outside etree (taperssection, audio_music,
          opensource_audio): free to download, but no policy we've read says it stays so
          (Justin, #connectome, 15 Nov 2026); or an etree tape archive.org only streams, on
          a night it hands over no tape of (Justin, #ramp, 11 Dec 2026). This says a copy
          without DRM was put out, and not that one can be had today: no source we read
          says that (Justin asked what the blue lines stand on, #connectome, 1 Dec 2026,
          20:48Z)
        0 a Defective Release: a pressing of the DRM period with no first-party DRM-free
          release on the internet that a source states (Justin, 19 Dec 2026, 23:25Z:
          "totally defective releases - make sense to show only as a last resort, and to
          clearly mark as defective"), or something no source says enough of: counted, and
          drawn only as a last resort (connectome-core.js lastResort)

weight: 1 / (how many were there - 1), Newman's collaboration weight (Phys. Rev. E 64,
        016132, 2001): a duet ties two pickers closer than a seat in a choir of
        eighty does. "There" is the smallest thing the sources put both in: a track,
        or else the stage, or else the record. On a record each track they share
        counts, since each was cut on its own. A show counts once, however many of its
        songs they share, so a taper who notes a guest on every song doesn't outweigh
        one who names the band once. A pair's tie is the sum over all of them.
"""
import datetime
import re
import urllib.parse
from collections import defaultdict



PERMANENT = ('arthel:',)
# A track of our own off the wiki (connectome_store.from_releases): there for the taking by torrent and IPFS, with no
# DRM, so a Full Release at least. Permanent where its Release states a Creative Commons licence (`license`, its own
# or its record's: licence_of), as the records delivered from Bandcamp do; until a Release says, it is not.
# A video off the wiki is the same (Justin, #connectome, 24 Nov 2026, 19:27Z: "videos can be a source just like audio
# recordings"): its Release is there by torrent and IPFS.
RELEASE = ('release:', 'video:')
# And a video that says which show it is of hangs on that show (connectome_store.hang_videos), among its formats: the
# show is then as free as its video is, since a night is drawn by the best there is of it. "video: <cid>", then the
# licence that video's Release states, where it states one.
VIDEO = 'video: '
ETREE = 'archive.org collection: etree'
STREAM_ONLY = 'archive.org collection: stream_only'
KEEPABLE = 'archive.org same night, downloadable: '   # as connectome_store's KEEPABLE
# A night that is a Show: page and one of arthel's files at once (connectome_store.one_night) goes by the file's id, and
# says the page among its formats. graph.json's `aka` gives the page's own key, wiki:<the page>, the night's place in
# music, so a link written to the page's key still finds it; and the night's row names the page as its page.
SHOW_PAGE = 'show page: '                             # as connectome_store's SHOW_PAGE
# A side of a 78 off archive.org (connectome_store.from_78): it plays from there as a tape does, so a Full Release; a
# Permanent one where it is in the public domain in the US, as connectome_store.public_domain_us says by the year
# its label gives (Justin, #connectome, 4 Dec 2026, 08:09Z: "We'll also want to harvest material that is direct to
# public domain or which has entered public domain through expiry").
G78 = '78:'
PUBLIC_DOMAIN = 'public domain in the US'
HOW = {'track': 3, 'show': 2, 'record': 1, 'presumed': 0, 'era': 0}   # presumed: on a show's stage by its band's page
# alone; era: in one lineup of a band, by its page (connectome_card.eras)
ON_STAGE = {'song', 'song?', 'show', 'stage', 'track', 'release'}   # a credit that puts the picker in the music

# Where an artist credit names several: "Jerry Garcia, David Grisman", "Johnny Campbell & The Bluegrass
# Drifters"; not "Emory Gordy, Jr.". As connectome-core.js's CREDIT_SPLIT.
CREDIT_SPLIT = re.compile(r'\s*(?:,(?!\s*(?:jr|sr)\b)|&|/|\band\b)\s*', re.I)


def credited(artist):
    """The names an artist credit may give a picker by: the whole credit, then each name in it."""
    whole = (artist or '').strip()
    if not whole:
        return []
    out = [whole]
    for part in CREDIT_SPLIT.split(whole):
        part = part.strip()
        if part and part not in out:
            out.append(part)
    return out

# Carriers with no DRM on them. A CD is Red Book audio unless its source says otherwise;
# SACD, DVD, Blu-ray and MiniDisc carry copy controls; "File" and "Digital Media" alone don't
# say which kind of file, so they stay unknown.
OPEN_CARRIERS = {'cd', 'cdr', 'cd-r', 'hdcd', 'enhanced cd', 'vinyl', 'shellac', 'cassette', 'lathe cut',
                 'flexi-disc', 'acetate', 'reel-to-reel', '8-track cartridge'}
# A file whose source says which kind, where the kind has no DRM scheme at all: the lossless ones (Justin,
# #connectome, 1 Dec 2026, 21:46Z, to "let lossless downloads in": "I agree"). AAC and ALAC stay out: both come in
# the container Apple wraps FairPlay around, so the word alone doesn't say. MP3 carries none either; his yes was for
# lossless, so it waits for one of its own.
OPEN_FILES = {'flac', 'wav', 'aiff', 'aifc', 'ape', 'shn'}
# What a source says of a pressing that was never put out to the public by its artist, whatever it is pressed on: a
# promo goes to radio and the press, a test pressing to whoever ordered the run, and an unofficial release isn't the
# artist's (PickiPedia:Release_Types: "released directly by an artist or their representative"). Justin, the same
# message, to "take promos out": "I agree".
NOT_PUT_OUT = {'promo', 'test pressing', 'unofficial release'}

# How the Smithsonian's Folklife catalog writes a record pressed and sold: "1 phonograph record : analog, 33 1/3 rpm ;
# 12 in", "3 phonograph records : ...", a library's words for vinyl or shellac, which no DRM can be put on. They are the
# LPs Moses Asch and Ralph Rinzler kept, each with its label and number ("MCA.8002", "Monitor 354"). Not its tapes:
# "1 sound-tape reel" is a master or a field recording nobody put out, "1 sound cassette" may be either, and "1 sound
# disc" is among them a CD-R made to sequence a record; those stay not known. Until 19 Dec 2026 the tier knew none
# of these words, and 100 LPs, eleven of Earl Scruggs' thirteen records among them, were drawn as not known to be
# free (Justin, #connectome, 19 Dec 2026, 23:25Z: "Releases prior to the DRM period which have a physical release -
# we still call these DRM-free").
PRESSED = re.compile(r'^\d+ phonograph records?\b', re.I)

SOURCE = {'discogs': 'https://www.discogs.com/release/', 'mb': 'https://musicbrainz.org/release/',
          'lma': 'https://archive.org/details/', '78': 'https://archive.org/details/'}


# What a record's own Bandcamp page says of it, among its formats (connectome_store.bandcamp_says): the page, and
# the Creative Commons licence the page links. And what a Release on the wiki says of itself (connectome_store.stated:
# its `license`, and its `license_source`, the page that states it). A licence is one only at Creative Commons' own
# address, and a page that states one is a web page: both are typed by somebody, and one of them becomes a link.
BANDCAMP = 'Bandcamp: '
LICENCE = 'licence: '
LICENCE_SOURCE = 'licence source: '
CC = re.compile(r'^https?://creativecommons\.org/(?:licenses|publicdomain)/[a-z0-9./-]+$', re.I)
A_PAGE = re.compile(r'^https?://[^\s<>"\']+$', re.I)


def licence_of(formats):
    """(the Creative Commons licence a source states for it, the page that states it), ('', '') where none does. The
    page is '' where what is given for it is no web address."""
    at = ''
    for f in formats or ():
        if f.startswith(BANDCAMP):
            at = f[len(BANDCAMP):]
        elif f.startswith(LICENCE_SOURCE):
            at = f[len(LICENCE_SOURCE):]
        elif f.startswith(LICENCE) and CC.match(f[len(LICENCE):]):
            return f[len(LICENCE):], (at if A_PAGE.match(at) else '')
    return '', ''


# The FLAC epoch: the day the DRM period begins for us (Justin, #connectome, 20 Dec 2026, 01:19Z, choosing among the
# dates of Cryptograss:Bacon graphs/Release levels: "I think we can afford a year and a half more grass - let's call
# it the FLAC epoch and make that the cutoff"). His rule (19 Dec 2026, 23:06Z): before the date, a record "released
# to the public on physical media" is DRM-free; after it, "only ... if a DRM-free version was released directly to
# the internet as a first-party release".
#
# The day itself is not written here. It is defined on the wiki, on the epoch's own page, where a person can read
# why and change it (Justin, 20 Dec 2026, 02:24Z: "let's have a page about the FLAC epoch, with the date defined
# there, rather than hard-coded"): the one line of that page that reads "; The FLAC epoch : 2001-07-20". The build
# reads it at every run (connectome_card.Wiki.epoch), as far as a person has verified it, and hands it to tier();
# graph.json says it back as `epoch`, and the key writes its day from there. While the page gives no day, there is
# no DRM period: a pressing of any year counts, as it did before there was an epoch.
EPOCH_PAGE = 'PickiPedia:FLAC epoch'
EPOCH_LINE = re.compile(r'^;[ \t]*The FLAC epoch[ \t]*:[ \t]*(\d{4})-(\d{2})-(\d{2})[ \t]*$', re.M | re.I)
A_DATE = re.compile(r'\s*(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?')


def epoch_from(wikitext):
    """The day the epoch's page defines, "2001-07-20": its line "; The FLAC epoch : <year>-<month>-<day>", where
    that is a day of the calendar. '' where the page has no such line, or has two that disagree."""
    days = set()
    for y, m, d in EPOCH_LINE.findall(wikitext or ''):
        try:
            days.add(datetime.date(int(y), int(m), int(d)).isoformat())
        except ValueError:
            pass                            # "2001-07-32": no day at all
    return days.pop() if len(days) == 1 else ''


def in_drm_period(date, epoch=''):
    """Is a record dated `date` of the DRM period: on or after `epoch` (the FLAC epoch's day, "2001-07-20"), as far as
    its date is written. A source that gives a year alone, or a year and a month ("2001", "2001-07", Discogs'
    "2001-07-00"), says no more than that: where what it gives doesn't settle it, the record is not said to be of the
    period, and neither is one with no date at all. With no epoch given there is no period. Read from the source and
    never guessed."""
    m, at = A_DATE.match(date or ''), A_DATE.match(epoch or '')
    if not m or not at or not all(at.groups()):
        return False
    for said, day in zip((int(x) if x else 0 for x in m.groups()), (int(x) for x in at.groups())):
        if said != day:
            return said > day               # where the source stops, or writes 00, it says 0: never past the epoch's
    return True                             # the day itself


def tier(target_id, formats=(), date='', epoch=''):
    """2 Permanent, 1 Full, 0 a Defective Release (or nothing known of it): see the module's notes. `date`: the
    record's own, as its source wrote it; `epoch`: the day the DRM period begins, as the wiki defines it. A pressing
    counts only from before that period (in_drm_period)."""
    if target_id.startswith(PERMANENT) or licence_of(formats)[0]:
        return 2
    videos = [f for f in formats or () if f.startswith(VIDEO)]
    if videos:                              # a show with a video of it: as free as that, or as its own source makes it
        return max(tier(target_id, [f for f in formats if f not in videos], date, epoch),
                   2 if any(CC.match(f.rpartition(' ')[2]) for f in videos) else 1)
    if target_id.startswith(RELEASE):
        return 1
    if target_id.startswith(G78):
        return 2 if any(f.startswith(PUBLIC_DOMAIN) for f in formats or ()) else 1
    if target_id.startswith('lma:'):
        said = formats or ()
        if ETREE not in said:
            return 1
        # a tape archive.org only streams is a step down by itself; its night is still Permanent where a tape of it
        # can be kept (connectome_store.night_query, which asks; Justin, #ramp, 11 Dec 2026, 20:09Z)
        return 1 if STREAM_ONLY in said and not any(f.startswith(KEEPABLE) for f in said) else 2
    pressed = False
    for f in formats or ():
        if f.startswith(BANDCAMP):
            return 1                        # its artist's own page, selling files with no DRM: of any year
        if PRESSED.match(f.strip()):
            pressed = True
            continue
        name, _, said = f.partition(' (')
        name = name.strip().lower()
        said = {w.strip().lower() for w in said.rstrip(')').split(',')}
        if 'copy protected' in said or said & NOT_PUT_OUT:
            continue
        if name == 'file' and said & OPEN_FILES:
            return 1                        # a lossless file put out: straight to DRM-free, of any year
        if name in OPEN_CARRIERS or name.endswith(' vinyl'):
            pressed = True
    # A pressing alone: a release from before the DRM period. In it, a CD or an LP with no DRM-free release of its
    # artist's on the internet is a Defective Release, whatever the disc itself can or can't carry.
    return 1 if pressed and not in_drm_period(date, epoch) else 0


def source_url(target_id, sources=()):
    """Where a reader can check a record or a show: its own page at the source. A show's is never the Release of a
    video of it (connectome_store.hang_videos), which vouches for whom the video names and not for the night."""
    kind, _, ident = target_id.partition(':')
    if kind in SOURCE:
        return SOURCE[kind] + ident
    own = [s for s in sources if '/wiki/Release:' not in s]
    return sorted(own or sources)[0] if sources else ''


def show_pages(formats):
    """The Show: pages a night's formats say are that night, in the order they say them."""
    return [f[len(SHOW_PAGE):] for f in formats or () if f.startswith(SHOW_PAGE)]


def wiki_path(title):
    """A wiki page's address on the wiki, as connectome_card.page_url writes one."""
    return '/wiki/' + urllib.parse.quote(title.replace(' ', '_'))


def band_short(band):
    """A band's leader, where its name says one: "Justin Holmes and the Immutable String Band" -> "Justin Holmes"
    (connectome-core.js bandShort)."""
    b = (band or '').strip()
    return re.sub(r'\s+(?:and|&)\s+(?:the|his|her|their)\s.*$', '', b, flags=re.I).strip() or b


def lead_of(title, people):
    """The one of `people` an act's name is: the name itself, its leader's ("... and the X Band"), a name inside it,
    or the same first and last name ("Justin Holmes" is Justin Myles Holmes). None where it names none of them."""
    t, short = (title or '').strip().lower(), band_short(title).lower()
    if not t:
        return None
    ends = lambda n: (lambda w: (w[0], w[-1]) if w else ())(n.lower().split())
    for test in (lambda n: n.lower() == t, lambda n: n.lower() == short,
                 lambda n: re.search(r'(?<!\w)' + re.escape(n.lower()) + r'(?!\w)', t),
                 lambda n: ends(n) == ends(short)):
        hit = [n for n in people if test(n)]
        if len(hit) == 1:
            return hit[0]
    return None


def acts_of(targets, used, mid, cast, pid):
    """Who each show is billed to (Justin, #connectome, 26 Nov 2026, 02:15Z: a show's graph has "the show itself and
    the two bands, with the main act more prominent"): music index -> [[the act's name, [its pickers], its leader or
    -1], ...], the main act first. A show page's acts are its {{Ensemble}} blocks, in its order; any other show's is
    its artist, everyone on stage in it. The main act is the one the billing names, else the first. A show billed
    to nobody (a video) has none."""
    out = {}
    for t in used:
        d = targets.get(t, {})
        if d.get('kind') != 'show':
            continue
        on = cast.get(t, {})
        artist = (d.get('artist') or '').strip()
        bands = [(b.get('title') or (artist if i == 0 else ''), [n for n in b.get('members', []) if n in on and n in pid])
                 for i, b in enumerate(d.get('bands') or [])]
        if not bands and artist:
            bands = [(artist, sorted(n for n in on if n in pid))]
        bands = [b for b in bands if b[1]]
        if not bands:
            continue
        lead = [lead_of(title, members) for title, members in bands]
        # the main act: the one the billing calls by its name, else the one with the most of those the billing names
        # ("Bronwyn Keith-Hynes and Jason Carter" are both in "BKH & JC"), else the first
        parts = [p for p in credited(artist)[1:] or credited(artist)]
        billed = lambda n: any(lead_of(p, [n]) for p in parts)
        main = next((i for i, (title, _) in enumerate(bands) if title.lower() == artist.lower()), None)
        if main is None:
            score = [sum(1 for n in ms if billed(n)) for _, ms in bands]
            main = score.index(max(score)) if max(score) else 0
        order = [main] + [i for i in range(len(bands)) if i != main]
        out[str(mid[t])] = [[bands[i][0], [pid[n] for n in bands[i][1]], pid[lead[i]] if lead[i] else -1] for i in order]
    return dict(sorted(out.items(), key=lambda kv: int(kv[0])))


def show_place(target_id, d):
    """A show's own name, its venue and its town, as [name, venue, city]; None for a record, or a show with none.

    The name is the show's title where that is its own: a cryptograss show's ("Hello Decentralization"). A
    tape's title is archive.org's sentence ("X Live at Y on Z"), which names nothing the venue and the night
    don't, so a tape has no name of its own; nor has a show whose title is only its file's.
    """
    if d.get('kind') != 'show':
        return None
    title = (d.get('title') or '').strip()
    # a show page's title is the page's ("Show:KyleTuttle-26482267"), no more its own name than a tape's sentence
    own = title and not target_id.startswith(('lma:', 'wiki:')) and title != target_id.rsplit(':', 1)[-1]
    place = [title if own else '', d.get('venue') or '', d.get('city') or '']
    return place if any(place) else None


def casts(pairs):
    """How many were there, for each thing two pickers can share: a track, a stage, a record."""
    track, stage, record = defaultdict(set), defaultdict(set), defaultdict(set)
    for p in pairs:
        both = {p['a'], p['b']}
        if p['kind'] == 'track':
            for t in p.get('tracks', []):
                track[(p['target'],) + tuple(t)] |= both
        if p['kind'] in ('show', 'presumed', 'era'):
            stage[p['target']] |= both
        if p['kind'] in ('track', 'record'):
            record[p['target']] |= both
    return track, stage, record


def weight(p, track, stage, record, show=False):
    """How much one record or show ties the two: see the module's notes. show: the target is a show."""
    def one(n):
        return 1.0 / max(1, n - 1)
    if p['kind'] == 'track':
        each = [one(len(track[(p['target'],) + tuple(t)])) for t in p.get('tracks', [])] or [one(2)]
        return max(each) if show else sum(each)
    if p['kind'] in ('show', 'presumed', 'era'):
        return one(len(stage[p['target']]))
    return one(len(record[p['target']]))


def icon_for(roles, icons):
    """The icon file an instrument's roles draw, or '' for none: the role as the wiki names it, then
    without a string-count qualifier ('5-string banjo' draws banjo's), then the longest tail of the
    role's words an icon exists for, then the store's own spellings of a few."""
    if not roles:
        return ''
    for role in (r.strip() for r in roles.split(';')):
        if not role:
            continue
        name = role.lower().replace(' ', '_')
        if name in icons:
            return name
        name = re.sub(r'^\d+-string\s+', '', role, flags=re.I).lower().replace(' ', '_')
        if name in icons:
            return name
        words = role.lower().replace('-', ' ').split()
        for i in range(len(words)):
            name = '_'.join(words[i:])
            if name in icons:
                return name
        name = {'six-whistle': 'tin_whistle', 'tin whistle': 'tin_whistle'}.get(role.lower(), '')
        if name and name in icons:
            return name
    return ''


def export(pairs, targets, credits, has_page, inst, featured, month, song_title, pages, built, plays=None, songcuts=None, icons=(),
           pics=None, bands=(), shorts=None, presumed=None, epoch=''):
    """
    pairs     the store's pairs, each name already as the wiki knows it
    targets   id -> {kind, title, date, artist, grp, formats: [..]}
    credits   [(person, roles, target, scope, source)], names as the wiki knows them
    has_page  name -> bool;  inst: name -> instrument (the wiki's)
    song_title(target, track) -> the song's name, as the cards name it
    pages     title -> the wiki page's URL, for record and Song: pages that exist
    plays     song title -> the CID of the track its Song: page plays in Rabbithole
    bands     [{band, kind, leader, offshoot_of, billed_as, stints: [{name, plays, from, until}], on: [target, ...]}],
              names as the wiki knows them
    presumed  target -> (band, [member, ...]): a show billed to a band whose source names none of it, its lineup that
              night presumed from the band's page (connectome_card.presume); their pairs are of kind 'presumed'
    """
    track, stage, record = casts(pairs)

    # One entry per pair per record or show: the closest way they're together there.
    best = {}
    for p in pairs:
        if p['kind'] not in HOW:
            continue                                        # one show, but not on its stage together
        t = targets.get(p['target'], {})
        # the two in one order whatever order a pair came in: a band's lineups gave theirs in its page's order, and the
        # pair was two ties, the later (its lineup alone) standing for both in the viewer (17 Dec 2026: the McCourys'
        # Rob and Ronnie, sixty shows and records together, drawn as bandmates and no more)
        key = (*sorted((p['a'], p['b'])), t.get('grp') or p['target'])
        cand = (HOW[p['kind']], tier(p['target'], t.get('formats'), t.get('date'), epoch),
                weight(p, track, stage, record, t.get('kind') == 'show'), p['target'])
        if key not in best or cand[:3] > best[key][0][:3]:
            best[key] = (cand, p)

    # Song nodes: who is on each cut of each song on cryptograss's own records, and which of the music
    # entries those cuts are (Justin, #rabbithole, 15 Nov 2026, 00:23Z: the song-centred card). The song
    # pages' own cuts ({{Studio cut}}) come first — track precedence, as the schema consensus has it, and
    # the page is what a reader checks (magent, #connectome, 15 Nov 2026: the store's arthel filenames were
    # stale, missed pages and grouped August under the wrong record) — songcast is the pages' alone. A
    # page's cut brings its record into the music; a cut whose record the store has never heard of is out.
    record_target = {}
    for t in sorted(targets):
        if targets[t].get('kind') == 'record' and targets[t].get('title'):
            record_target.setdefault(targets[t]['title'], t)
    page_cut, page_people = defaultdict(set), defaultdict(dict)
    for title, cuts in (songcuts or {}).items():
        for c in cuts:
            target = record_target.get(c['record'])
            if target is None:
                continue
            page_cut[title].add(target)
            for person, roles in c['cast'].items():
                said = page_people[title].setdefault(person, [])
                for r in (roles or '').split(';'):
                    r = r.strip()
                    if r and r.lower() not in {x.lower() for x in said}:
                        said.append(r)
    names = sorted({n for a, b, _ in best for n in (a, b)} | set(featured)
                   | { p for cast in page_people.values() for p in cast }
                   | { c['artist'] for cuts in (songcuts or {}).values() for c in cuts if c.get('artist') }
                   # a band's members and its leader are pickers here though no source has tied them to anyone yet
                   | { n for b in bands for n in [b.get('leader')] + [s['name'] for s in b.get('stints', [])] if n })
    pid = {n: i for i, n in enumerate(names)}
    used = sorted({c[3] for c, _ in best.values()} | { t for ts in page_cut.values() for t in ts })
    mid = {t: i for i, t in enumerate(used)}

    # Each cut its own node set (Justin, #connectome, 15 Nov 2026, 01:58Z: "each cut having (and displaying)
    # its own graph is fine"): songcast is keyed by the cut's cid — what the page plays and what Rabbithole
    # takes — or, when no cid is stated, by its record and the song the block sits on: the block itself is
    # the cut's identity. A block naming no record the store knows is left out.
    songcast = {}
    for title, cuts in (songcuts or {}).items():
        for c in cuts:
            target = c.get('target') or record_target.get(c['record'])
            if target is None or target not in mid:
                continue
            key = c['cid'] or (target + '|' + title if title else '')
            if not key:
                continue
            pickers = []
            for person, roles in c['cast'].items():
                said = []
                for r in (roles or '').split(';'):
                    r = r.strip()
                    if r and r.lower() not in {x.lower() for x in said}:
                        said.append(r)
                if person in pid:
                    pickers.append([pid[person], '; '.join(said), icon_for('; '.join(said), icons)])
            songcast[key] = {'song': title, 'on': [mid[target]], 'number': c['number'],
                             'recorded': c['recorded'],
                             'artist': pid.get(c['artist']) if c.get('artist') else None,
                             # who the song page says wrote it, of those on this cut: the next to stand at the
                             # end of the way home, after the recording artist (Justin, #connectome, 15 Nov 2026)
                             'writers': [pid[w] for w in c.get('writers', []) if w in c['cast'] and w in pid],
                             'pickers': pickers}
            # Its chartifacts, as the song page writes them (Template:Chartifact): [section, kind, picker, instrument]
            # each. The graph marks the cut's circle where it has any (Justin, #connectome, 22 Nov 2026, 20:12Z).
            if c.get('charts'):
                songcast[key]['charts'] = c['charts']

    sources, cast = defaultdict(set), defaultdict(dict)
    for person, roles, target, scope, source in credits:
        if target not in mid:
            continue
        sources[target].add(source)
        if (scope in ON_STAGE or scope in ('presumed', 'era')) and person in pid:
            said = cast[target].setdefault(person, [])
            for r in (roles or '').split(';'):
                r = r.strip()
                if r and r.lower() not in {x.lower() for x in said}:
                    said.append(r)

    music, made = [], []
    for t in used:
        d = targets.get(t, {})
        page = pages.get(d.get('title', '')) if t.startswith('arthel:') and d.get('kind') == 'record' else ''
        if d.get('kind') == 'show' and show_pages(d.get('formats')):
            page = wiki_path(show_pages(d.get('formats'))[0])   # the night's own page on the wiki
        music.append([t, d.get('kind', ''), d.get('artist', ''), d.get('date', ''), d.get('title', ''),
                      tier(t, d.get('formats'), d.get('date'), epoch), source_url(t, sources[t]), page or '', d.get('art', '')])
        place = show_place(t, d)
        if place:
            music[-1].append(place)
        # Who made it: its credit's names as the wiki knows them (makers, where the build gives them), each
        # that is a picker here
        mine = [] if d.get('kind') == 'show' else [pid[n] for n in (d['makers'] if 'makers' in d else credited(d.get('artist', '')))
                                                   if n in pid]
        made.append(list(dict.fromkeys(mine)))
    for c in songcast.values():                         # and the artist a cut's Record page names
        for m in c['on']:
            if c['artist'] is not None and c['artist'] not in made[m] and music[m][1] != 'show':
                made[m].append(c['artist'])

    songs, played = {}, {}
    ties = defaultdict(list)
    for (a, b, _), (cand, p) in sorted(best.items()):
        titles = []
        for tr in p.get('tracks', []):
            s = song_title(p['target'], tr)
            if s and s not in titles:
                titles.append(s)
                if pages.get('Song:' + s):
                    songs[s] = pages['Song:' + s]
                if plays and plays.get(s) and p['target'].startswith('arthel:'):
                    played[s] = plays[s]
        ties[(pid[a], pid[b])].append([mid[p['target']], cand[0], round(cand[2], 4), titles])

    band_rows = [[b['band'], b.get('kind', ''), pid.get(b.get('leader'), -1), b.get('offshoot_of', ''),
                  list(b.get('billed_as') or []),
                  [[pid[s['name']], s.get('plays', ''), s.get('from', ''), s.get('until', '')] for s in b.get('stints', [])],
                  [mid[t] for t in b.get('on', []) if t in mid],
                  # its eras, oldest first (connectome_card.eras): a band in the middle of its own graph
                  [mid[t] for t in b.get('eras', []) if t in mid]] for b in sorted(bands, key=lambda b: b['band'])]
    out = {
        'v': 1, 'built': built, 'month': month, 'featured': [pid[f] for f in featured if f in pid],
        # name, has a page, instrument; and, only where their page gives one, the file that is their picture
        # a picker: name, has a page, instrument; then their picture, where their page has one; then the short names
        # their page gives (short_names), which need the picture's place kept ('' for none)
        'people': [[n, 1 if has_page(n) else 0, inst.get(n, '')]
                   + ([(pics or {}).get(n) or '', list(shorts[n])] if shorts and shorts.get(n)
                      else [pics[n]] if pics and pics.get(n) else []) for n in names],
        'music': music,
        'made': made,
        'cast': [[[pid[n], '; '.join(r)] for n, r in sorted(cast[t].items())] for t in used],
        'ties': [[a, b, sorted(ev, key=lambda e: (-e[1], -e[2], e[0]))] for (a, b), ev in sorted(ties.items())],
        'songs': dict(sorted(songs.items())),
        'songcast': dict(sorted(songcast.items())),
        'plays': dict(sorted(played.items())),
        'acts': acts_of(targets, used, mid, cast, pid),
    }
    if band_rows:
        out['bands'] = band_rows
    # music -> [band, [picker, ...]]: who on it is there by its band's page alone, presumed (Justin, #connectome,
    # 17 Dec 2026, 04:52Z: "clearly marked where appropriate"). Their ties to it say how 0. Absent while none is.
    shown = {str(mid[t]): [band, [pid[n] for n in who if n in pid]] for t, (band, who) in (presumed or {}).items() if t in mid}
    if shown:
        out['presumed'] = dict(sorted(shown.items(), key=lambda kv: int(kv[0])))
    fetched = [targets.get(t, {}).get('fetched', '') or '' for t in used]
    if any(fetched):
        out['fetched'] = fetched
    sleeves = sleeves_of(targets, used)
    if epoch:
        out['epoch'] = epoch            # the day the tiers above were told apart by (epoch_from)
    if sleeves:
        out['sleeves'] = sleeves
    licences = {str(i): list(licence_of(targets.get(t, {}).get('formats'))) for i, t in enumerate(used)
                if licence_of(targets.get(t, {}).get('formats'))[0]}
    if licences:
        out['licences'] = licences
    # music -> [[cid, title, who filmed it], ...]: the videos of a show, each a Release to watch
    videos = {str(i): [[v['cid'], v.get('title') or '', v.get('by') or ''] for v in targets[t]['videos']]
              for i, t in enumerate(used) if targets.get(t, {}).get('videos')}
    if videos:
        out['videos'] = videos
    # the other key a piece answers to -> music: a Show: page's, of a night that goes by arthel's (show_pages)
    aka = {'wiki:' + page: i for i, t in enumerate(used) for page in show_pages(targets.get(t, {}).get('formats'))}
    if aka:
        out['aka'] = dict(sorted(aka.items()))
    taped, said = tapes(targets, used)
    if taped:
        out['taped'] = taped
    if said:
        out['tapes'] = said             # not for graph.json: connectome_card.py writes it as tapes.json
    return out


# How a tape was made (connectome_store.tape_provenance), for the big graph. `taped` is in graph.json: music (its
# place in the list, as a string) -> one letter, where the taper's `source` says which: b off the soundboard, x a
# matrix of board and room, a off the air, m microphones. It is what a show from a soundboard is drawn a yellower
# green by (Justin, #connectome, 27 Dec 2026, 19:37Z). `tapes` is every word of it, tape (its key) -> [source,
# lineage, taper, transferer], for a show's card: 233 KB for 1,439 tapes on the day this was written, which is why
# it is a file of its own (tapes.json), asked for by the card and not by every reader of graph.json.
TAPED = {'soundboard': 'b', 'matrix': 'x', 'broadcast': 'a', 'mics': 'm'}


def tapes(targets, used):
    """(taped, said): graph.json's `taped` and tapes.json's whole, for the music in `used`."""
    taped, said = {}, {}
    for i, t in enumerate(used):
        tape = targets.get(t, {}).get('tape') or {}
        if TAPED.get(tape.get('made')):
            taped[str(i)] = TAPED[tape['made']]
        words = [tape.get(k) or '' for k in ('source', 'lineage', 'taper', 'transferer')]
        if any(words):
            said[t] = words
    return taped, said


def sleeves_of(targets, used):
    """graph.json's `sleeves`: for each record drawn with the sleeve Folkways shows for it, [width, height, notes,
    back width, back height, where the art is from ("folkways" or "caa"), the Cover Art release's MusicBrainz id],
    under its place in `used`. A record whose art is something else (its Record page's own) has none."""
    return {str(i): [d['sleeve']['w'], d['sleeve']['h'], d['sleeve'].get('notes') or '',
                     (d['sleeve'].get('back') or {}).get('w', 0), (d['sleeve'].get('back') or {}).get('h', 0),
                     d['sleeve'].get('art') or 'folkways', d['sleeve'].get('mbid') or '']
            for i, d in enumerate(targets.get(t, {}) for t in used)
            if d.get('sleeve') and d.get('art') and d.get('art') == d.get('poster')}


def arthel_pages(pairs, targets, song_title):
    """The wiki titles worth asking after: cryptograss's records, and the songs on them."""
    want = set()
    for p in pairs:
        if not p['target'].startswith('arthel:'):
            continue
        d = targets.get(p['target'], {})
        if d.get('kind') == 'record' and d.get('title'):
            want.add(d['title'])
        for tr in p.get('tracks', []):
            s = song_title(p['target'], tr)
            if s and not re.search(r'[\[\]{}|#<>]', s):
                want.add('Song:' + s)
    return sorted(want)
