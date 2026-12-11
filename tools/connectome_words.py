"""A picker's page, in words: what the bacon graphs know of them.

Justin, by voice in #ramp, 11 Dec 2026, 18:05Z: "we want to be able to include on picker pages all that we know from
bacon graphs ... all the records and shows that we know they appear on ... if it's more than 10 or something, then
we probably need to collapse them, but, again, in the same priority"; the section that lists a picker's Creative
Commons studio work "needs to kind of grow to be a textual representation of the priority ordered way in which we
build bacon graphs for that picker". So the wiki and the graphs "stop being two different things".

This reads graph.json as the build has just made it (connectome_graph.export), and nothing else: a page says in
words what its picker's graph draws, no more and no less. One file per picker under assets/connectome/words/, named
as a card is (the md5 of the page's title); {{#connectome:|words}} puts it in the page (src/Connectome.php).

The order is the graphs' own (Cryptograss:Bacon graphs/Priority, rule 2): Permanent studio work, Permanent shows,
Full studio work, other shows; then what he didn't name, the records not known to be free of DRM. Inside a step the
newest is first, as on a picker's card in the graph (connectome-core.js, career): Justin hasn't said how a step is
ordered within itself, and this is blu's reading. A step with more than a dozen lines shows ten and folds the rest.

Every line is a way into its own graph, and names the source a reader can check it at.
"""
import hashlib
import html
import re
from datetime import datetime, timezone
from urllib.parse import quote, unquote, urlencode

VIEWER = '/bacon'
PRIORITY = '/wiki/Cryptograss:Bacon_graphs/Priority'
RELEASE_TYPES = '/wiki/PickiPedia:Release_Types'
OPENING = '<div class="connectome-words"'       # how every file here begins (Connectome.php reads nothing else)
SHOWN = 10                                      # how many lines of a step are in sight ...
FOLD_PAST = 12                                  # ... once it has more than this ("more than ten or so")
MOST_SONGS = {'record': 12, 'show': 4}          # the most songs one line names; the rest are counted

MONTHS = ('Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec')
MERGE_BLOCK, MERGE_TIME, GENESIS_TIME = 15537394, 1663224162, 1438269973
SPELLED = re.compile(r'^(?:\d{1,2}(?:st|nd|rd|th)?\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]{0,6}\.?'
                     r'(?:\s+\d{1,2}(?:st|nd|rd|th)?)?,?\s+(\d{4})$', re.I)
NO_ROLE = {'featuring', 'guest', 'musician', 'performer', 'additional', 'other'}   # says nothing of what was played

# The steps, in the graphs' order: the key's class (the line's colour in the graph), what the step is called, and
# what puts a record or a show in it.
STEPS = (
    ('gold', f'<a href="{RELEASE_TYPES}">Permanent</a> studio work', 'Creative Commons: anybody may share it.'),
    ('green', f'<a href="{RELEASE_TYPES}">Permanent</a> shows',
     "A tape in the Live Music Archive's etree collection, or Creative Commons."),
    ('blue', f'<a href="{RELEASE_TYPES}">Full</a> studio work', 'No DRM, by how its source says it was put out.'),
    ('ink', 'Other shows',
     'A tape kept outside etree, a night archive.org only streams, or a night nobody has a tape of here.'),
    ('rest', 'Other records', 'Not known to be free of DRM.'),
)


def step_of(kind, tier):
    """Which step a record or a show stands at: 0 to 4, as STEPS."""
    if kind == 'show':
        return 1 if tier == 2 else 3
    return 0 if tier == 2 else (2 if tier == 1 else 4)


def key_of(kind, tier):
    """The colour its lines are drawn in: connectome_card.hue's, by the key's class."""
    if kind == 'show':
        return 'green' if tier == 2 else ('ink' if tier == 1 else 'rest')
    return 'gold' if tier == 2 else ('blue' if tier == 1 else 'rest')


def year_of(date):
    """The year a date says, as connectome-core.js's yearOf: its own, a day in words' ("3 April, 2024"), or the year
    an Ethereum block height falls in. '' where it says none."""
    s = str(date or '').strip()
    y = re.match(r'^(\d{4})(?:-|$)', s) or SPELLED.match(s)
    if y:
        return y.group(1)
    b = re.match(r'^block (\d+)$', s)
    if not b:
        return ''
    n = int(b.group(1))
    t = MERGE_TIME + (n - MERGE_BLOCK) * 12 if n >= MERGE_BLOCK else GENESIS_TIME + n * (MERGE_TIME - GENESIS_TIME) / MERGE_BLOCK
    return str(datetime.fromtimestamp(t, timezone.utc).year)


def when(date):
    """A date as its source wrote it, easier to read where its shape is certain (connectome-core.js, when and night):
    "19 Jun 2021"; "May 2024" for Discogs's 2024-05-00; the year alone for a show dated by block."""
    s = str(date or '').strip()
    m = re.match(r'^(\d{4})-(\d{2})-(\d{2})$', s)
    if m and 1 <= int(m.group(2)) <= 12:
        return (f'{int(m.group(3))} ' if int(m.group(3)) else '') + f'{MONTHS[int(m.group(2)) - 1]} {m.group(1)}'
    if m and m.group(2) == '00' and m.group(3) == '00':
        return m.group(1)
    if re.match(r'^block \d+$', s):
        return year_of(s)
    return s


def roughly(date):
    """Roughly when, in seconds, for putting the newest first and for nothing else (connectome-core.js, roughly);
    None where the date can't be told."""
    s = str(date or '').strip()
    m = re.match(r'^block (\d+)$', s)
    if m:
        n = int(m.group(1))
        return 1663224179 + (n - MERGE_BLOCK) * 12 if n >= MERGE_BLOCK else 1438269973 + n * 13.3
    m = re.match(r'^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$', s)
    if m:
        try:
            return datetime(int(m.group(1)), int(m.group(2) or 1) or 1, int(m.group(3) or 1) or 1,
                            tzinfo=timezone.utc).timestamp()
        except ValueError:
            pass
    y = year_of(s) or (re.search(r'\b(1[89]\d\d|20\d\d)\b', s) or [''])[0]
    return datetime(int(y), 1, 1, tzinfo=timezone.utc).timestamp() if y else None


def licence_name(url):
    """A Creative Commons licence by the name people know it by (connectome-core.js, licenceName)."""
    m = re.search(r'creativecommons\.org/(licenses|publicdomain)/([a-z-]+)/([0-9.]+)', str(url or ''), re.I)
    if not m:
        return 'Creative Commons'
    if m.group(1).lower() == 'publicdomain':
        return ('CC0 ' if m.group(2).lower() == 'zero' else 'Public Domain Mark ') + m.group(3)
    return 'CC ' + m.group(2).upper() + ' ' + m.group(3)


def source_name(url, key='', tier=0):
    """A source by its own name, from its address (connectome-core.js, sourceName)."""
    u = str(url or '')
    if 'archive.org' in u:
        return 'archive.org' if tier != 2 and key.startswith('lma:') else 'the Live Music Archive'
    if 'discogs.com' in u:
        return 'Discogs'
    if 'musicbrainz.org' in u:
        return 'MusicBrainz'
    if re.match(r'^https://[a-z0-9-]+\.bandcamp\.com/', u):
        return 'Bandcamp'
    if 'github.com/cryptograss/arthel' in u:
        return "cryptograss's own notes"
    if re.match(r'^https://(?:www\.)?si\.edu/object/', u):
        return "the Smithsonian's Folklife catalog"
    if re.match(r'^https://pickipedia\.xyz/|^/wiki/', u):
        return 'its page on PickiPedia'
    return 'the source'


def roles_said(said):
    """What a picker is credited as on one piece, as the sources word it: lower case, a bracketed aside left off,
    the words that say nothing of what was played left out; each once, in the order first said."""
    out = []
    for r in re.split(r'[;,]', re.sub(r'\[[^\]]*\]', '', str(said or ''))):
        role = ' '.join(r.split()).lower()
        if role and role not in NO_ROLE and role not in out:
            out.append(role)
    return out


def show_name(m):
    """A show by a name a person would call it. A show's own page is "Show:KyleTuttle-26482267": whose it was and
    where say more. A tape's title ends in its day, which the line says beside it."""
    key, _, artist, date, title = m[:5]
    place = m[9] if len(m) > 9 else ['', '', '']
    if key.startswith('wiki:') and artist:
        return artist + (' at ' + place[1] if place[1] else '')
    name = (title or '').strip()
    if key.startswith('wiki:'):
        name = re.sub(r'^Show:', '', name)
    day = str(date or '').strip()
    if day and name.endswith(' on ' + day):
        name = name[:-len(' on ' + day)]
    return name or key


def e(s):
    return html.escape(str(s), quote=True)


def link(href, text, cls=''):
    return f'<a href="{e(href)}"' + (f' class="{cls}"' if cls else '') + f'>{e(text)}</a>'


def graph_of(key):
    """Where a record's or a show's own graph is."""
    return VIEWER + '?' + urlencode({'m': key})


def file_for(title):
    """Where a page's words are kept: named as its card is (connectome_card.card_file)."""
    return hashlib.md5(title.encode('utf-8')).hexdigest() + '.html'


def index(graph):
    """What pieces_of asks of the graph for every picker, found once: who -> [(music index, roles said)],
    who -> [(music index, songs)] from the ties, and who -> {music index: [(track number or None, song)]} from the
    cuts the wiki's own song pages state (songcast)."""
    on, tied, cuts = {}, {}, {}
    for i, cast in enumerate(graph.get('cast') or []):
        for c in cast:
            on.setdefault(c[0], []).append((i, c[1]))
    for cut in (graph.get('songcast') or {}).values():
        n = str(cut.get('number') or '').strip()
        for p in cut.get('pickers') or []:
            for i in cut.get('on') or []:
                cuts.setdefault(p[0], {}).setdefault(i, []).append((int(n) if n.isdigit() else None, cut.get('song') or ''))
    for a, b, ev in graph.get('ties') or []:
        for en in ev:
            if en[3]:
                tied.setdefault(a, []).append((en[0], en[3]))
                tied.setdefault(b, []).append((en[0], en[3]))
    return on, tied, cuts


def song_page(title):
    """A song's page, as connectome_card.page_url writes it."""
    return '/wiki/' + quote(('Song:' + title).replace(' ', '_'))


def page_says(url):
    """A song's name as its page has it, from the page's address: the store calls "Barlow's Jig" by its file,
    "Barlows Jig". '' for an address that is no song's page."""
    t = unquote(str(url or ''))
    return t[len('/wiki/Song:'):].replace('_', ' ') if t.startswith('/wiki/Song:') else ''


def pieces_of(graph, who, grp=None, idx=None):
    """Every record and show the graph has picker `who` (an index into its people) on, as lines: the tapes of one
    night are one line (grp: a piece's key -> its group, as the store groups them). Each line is
    {step, key, m, rows: [music index, ...], roles, songs: [(name, its page or '')]}; the line's own row, m, is its
    freest, and of those the first by key. idx: index(graph), where many pickers are asked for."""
    music = graph['music']
    on, tied, cuts = idx or index(graph)
    pages = graph.get('songs') or {}
    lines, at = {}, {}
    for i, said in on.get(who, ()):
        row = music[i]
        k = (row[1], (grp or {}).get(row[0]) or row[0])
        ln = lines.setdefault(k, {'rows': [], 'roles': [], 'songs': []})
        if i not in ln['rows']:
            ln['rows'].append(i)
            at[i] = k
        for r in roles_said(said):
            if r not in ln['roles']:
                ln['roles'].append(r)
    # The songs a line names. The wiki's own pages first (PickiPedia first: Justin, #ramp, 11 Dec 2026, 17:20Z): where
    # a song's page states the cut and the picker on it, those are the line's songs, by the pages' names and in the
    # record's order where the pages number it. So a picker's page and the song's page say one thing, and a song the
    # store knows by its file ("Hohw") isn't listed beside its own name.
    for i, said in (cuts.get(who) or {}).items():
        if i in at:
            lines[at[i]].setdefault('cuts', []).extend(said)
    for ln in lines.values():
        if ln.get('cuts'):
            seen = set()
            for n, title in sorted(ln.pop('cuts'), key=lambda c: (c[0] is None, c[0] or 0, c[1].lower())):
                if title and title not in seen:
                    seen.add(title)
                    ln['songs'].append((title, song_page(title)))
            ln['paged'] = True
    # Elsewhere, those the picker is on with somebody there, as the ties say them: the longest list first, which keeps
    # a source's order as near as the ties do; by its page's name where a song has a page.
    said = {}
    for i, titles in tied.get(who, ()):
        if i in at and not lines[at[i]].get('paged'):
            said.setdefault(at[i], []).append(titles)
    for k, lists in said.items():
        for titles in sorted(lists, key=len, reverse=True):
            for t in titles:
                one = (page_says(pages.get(t)) or t, pages.get(t) or '')
                if one not in lines[k]['songs']:
                    lines[k]['songs'].append(one)
    out = []
    for ln in lines.values():
        ln['rows'].sort(key=lambda i: (-music[i][5], music[i][0]))
        m = music[ln['rows'][0]]
        out.append(dict(ln, m=m, key=m[0], step=step_of(m[1], m[5])))
    # newest first; what has no date a reader can place, last; then by name, so two builds agree
    out.sort(key=lambda ln: (ln['step'], roughly(ln['m'][3]) is None, -(roughly(ln['m'][3]) or 0),
                             show_name(ln['m']).lower() if ln['m'][1] == 'show' else str(ln['m'][4]).lower(), ln['key']))
    return out


def line_html(graph, who, ln, paged=None):
    """One record or one show, as a row of the page: a head line and a detail line (ext.pickipediaContent.css).
    paged: the pickers who have a page here, by name (found from the graph where not given)."""
    music, people = graph['music'], graph['people']
    if paged is None:
        paged = {p[0] for p in people if p[1]}
    m = ln['m']
    key, kind, artist, date, title, tier, source, page = m[:8]
    name = show_name(m) if kind == 'show' else (title or key)
    head = [f'<span class="cw-key cw-{key_of(kind, tier)}"></span>', link(graph_of(key), name)]
    me = people[who][0]
    if kind != 'show' and artist and artist != me:
        head.append('<span class="pp-by">by '
                    + (link('/wiki/' + quote(artist.replace(' ', '_')), artist) if artist in paged else e(artist)) + '</span>')
    if when(date):
        head.append(f'<span class="pp-qualifier cw-when">{e(when(date))}</span>')
    licence = (graph.get('licences') or {}).get(str(ln['rows'][0]))
    if licence and licence[0]:
        head.append(f'<span class="pp-chip">{e(licence_name(licence[0]))}</span>')
    detail = []
    if ln['roles']:
        detail.append(e(', '.join(ln['roles'])))
    if ln['songs']:
        named = [link(at, s) if at else e(s) for s, at in ln['songs'][:MOST_SONGS.get(kind, 4)]]
        more = len(ln['songs']) - len(named)
        detail.append(', '.join(named) + (f' and {more} more' if more > 0 else ''))
    # Where a reader checks it: its page here, where it has one; else each source that says it. The tapes of one
    # night are each their own source.
    if page:
        detail.append(link(page, 'its page on PickiPedia'))
    else:
        srcs = [(music[i][6], music[i]) for i in ln['rows'] if music[i][6]]
        if len(srcs) == 1:
            detail.append(link(srcs[0][0], source_name(srcs[0][0], key, tier)))
        elif srcs:
            detail.append(e(source_name(srcs[0][0], key, tier)) + ': '
                          + ', '.join(link(u, f'tape {n}') for n, (u, _) in enumerate(srcs, 1)))
    # A line with nothing to say but its source says it beside its name: seventy tapes are seventy lines, not twice that.
    if len(detail) == 1 and not ln['roles'] and not ln['songs']:
        head.append(f'<span class="pp-qualifier cw-source">&middot; {detail.pop()}</span>')
    return ('<div class="pp-row"><div class="pp-row-head">' + ' '.join(head) + '</div>'
            + (f'<div class="pp-row-detail">{" &middot; ".join(detail)}</div>' if detail else '') + '</div>')


def plural(n, one, many=None):
    return f'{n} {one if n == 1 else (many or one + "s")}'


def words_for(graph, who, grp=None, idx=None, paged=None):
    """The page's words for picker `who`; '' for a picker the graph has on nothing."""
    lines = pieces_of(graph, who, grp, idx)
    if not lines:
        return ''
    name = graph['people'][who][0]
    records = sum(1 for ln in lines if ln['m'][1] != 'show')
    shows = len(lines) - records
    years = sorted(int(y) for y in (year_of(ln['m'][3]) for ln in lines) if y)
    span = '' if not years else (f', {years[0]}' if years[0] == years[-1] else f', {years[0]} to {years[-1]}')
    count = ' and '.join(x for x in (plural(records, 'record') if records else '', plural(shows, 'show') if shows else '') if x)
    out = [f'{OPENING} data-picker="{e(name)}">',
           f'<p class="cw-lead">What the {link(VIEWER + "?" + urlencode({"p": name}), "bacon graphs")} know of {e(name)}: '
           f'{count}{span}, in {link(PRIORITY, "the order the graphs draw from")}. '
           'Each name opens its own graph, and each line says where a reader can check it.</p>']
    for n, (cls, called, what) in enumerate(STEPS):
        mine = [ln for ln in lines if ln['step'] == n]
        if not mine:
            continue
        out.append(f'<div class="cw-step"><span class="cw-key cw-{cls}"></span> {called} '
                   f'<span class="cw-count">{len(mine)}</span></div>'
                   f'<div class="pp-row-note cw-what">{e(what)}</div>')
        rows = [line_html(graph, who, ln, paged) for ln in mine]
        if len(rows) > FOLD_PAST:
            out.append(''.join(rows[:SHOWN]))
            out.append(f'<details class="cw-more"><summary>and {len(rows) - SHOWN} more</summary>'
                       + ''.join(rows[SHOWN:]) + '</details>')
        else:
            out.append(''.join(rows))
    out.append('</div>')
    return ''.join(out)


def words(graph, grp=None):
    """Every picker's words: name -> HTML, for each the graph has on a record or a show."""
    out, idx = {}, index(graph)
    paged = {p[0] for p in graph.get('people') or [] if p[1]}
    for who, p in enumerate(graph.get('people') or []):
        text = words_for(graph, who, grp, idx, paged)
        if text:
            out[p[0]] = text
    return out
