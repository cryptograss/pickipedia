"""
What a card is drawn from, in one file that is read a row at a time: cards.sqlite.

    save(path, result, titles)      connectome_card.py writes it beside graph.json, at each build
    Cards(path).html(key)           card_picture.py draws one card from it, when somebody shares that card's link

A build used to draw every show's and record's card, and a picture of each, in case it was ever shared. There were
some 2,800, and there are to be a hundred times as many (Justin, #connectome, 24 Dec 2026, 19:14Z: "Wait wait wait -
we're _pre-drawing_ every possible picture?"; 19:19Z: "we're set to grow at least two more orders of magnitude"). So
a build writes down what they are drawn from, and one is drawn when it is asked for. Drawing one reads the rows of
its own pickers and what they played, whatever the size of the rest.

The drawing is connectome_card.py's own card() and show_card(), the same as a page's: the classes here stand in for
the lists and dicts those are given in a build, and fetch from the file what they are asked.
"""

import json
import os
import sqlite3

SCHEMA = '''
CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT) WITHOUT ROWID;
CREATE TABLE people (id INTEGER PRIMARY KEY, row TEXT);
CREATE TABLE music (id INTEGER PRIMARY KEY, key TEXT UNIQUE, row TEXT, cast_ TEXT, acts TEXT);
CREATE TABLE wikipages (name TEXT PRIMARY KEY, url TEXT) WITHOUT ROWID;
CREATE TABLE aka (key TEXT PRIMARY KEY, id INTEGER) WITHOUT ROWID;
CREATE TABLE names (name TEXT PRIMARY KEY, page INTEGER, plays TEXT) WITHOUT ROWID;
CREATE TABLE spelled (said TEXT PRIMARY KEY COLLATE NOCASE, name TEXT) WITHOUT ROWID;
CREATE TABLE targets (id TEXT PRIMARY KEY, title TEXT, date TEXT, artist TEXT, grp TEXT, tier INTEGER, show INTEGER, made TEXT) WITHOUT ROWID;
CREATE TABLE wrote (target TEXT, song TEXT, names TEXT, PRIMARY KEY (target, song)) WITHOUT ROWID;
CREATE TABLE pairs (id INTEGER PRIMARY KEY, a TEXT, b TEXT, pair TEXT);
'''


def _json(x):
    return json.dumps(x, ensure_ascii=False, separators=(',', ':'))


def save(path, result, titles):
    """result: connectome_card.build's. titles: its ARTHEL_TITLES, by which a store's file is named as its song."""
    import connectome_card
    store, graph, exists, inst = result['store'], result.get('graph') or {}, result['exists'], result['inst']
    made, wrote = connectome_card.owners(graph)
    if os.path.exists(path):
        os.remove(path)
    db = sqlite3.connect(path)
    db.executescript('PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;' + SCHEMA)
    db.executemany('INSERT INTO meta VALUES (?, ?)', [('icons', _json(sorted(result.get('icons') or ()))), ('titles', _json(titles))])
    db.executemany('INSERT INTO people VALUES (?, ?)', ((i, _json(p)) for i, p in enumerate(graph.get('people') or [])))
    acts, cast = graph.get('acts') or {}, graph.get('cast') or []
    db.executemany('INSERT INTO music VALUES (?, ?, ?, ?, ?)',
                   ((i, m[0], _json(m), _json(cast[i]), _json(acts.get(str(i), []))) for i, m in enumerate(graph.get('music') or [])))
    db.executemany('INSERT INTO wikipages VALUES (?, ?)', (graph.get('wikipages') or {}).items())
    # the other key a piece answers to (graph.json's aka): a Show: page's, of a night that goes by arthel's
    db.executemany('INSERT INTO aka VALUES (?, ?)', (graph.get('aka') or {}).items())
    db.executemany('INSERT INTO names VALUES (?, ?, ?)',
                   ((n, int(n in exists), inst.get(n)) for n in sorted(set(store.by) | {p[0] for p in graph.get('people') or []})))
    # A name goes before another's spelling of itself, and either is found whatever its capitals.
    db.executemany('INSERT OR IGNORE INTO spelled VALUES (?, ?)', ((n, n) for n in sorted(store.by)))
    db.executemany('INSERT OR IGNORE INTO spelled VALUES (?, ?)', ((s, n) for n in sorted(store.raw) for s in sorted(store.raw[n])))
    db.executemany('INSERT INTO targets VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                   ((t, *row, store.groups.get(t), store.tiers.get(t), int(t in store.shows), _json(sorted(made.get(t, ()))))
                    for t, row in store.targets.items()))
    db.executemany('INSERT INTO wrote VALUES (?, ?, ?)', ((t, s, _json(sorted(ns))) for (t, s), ns in wrote.items()))
    db.executemany('INSERT INTO pairs VALUES (?, ?, ?, ?)', ((i, p['a'], p['b'], _json(p)) for i, p in enumerate(store.pairs)))
    db.executescript('CREATE INDEX pairs_a ON pairs (a); CREATE INDEX pairs_b ON pairs (b);')
    db.commit()
    db.close()


class Found:
    """A dict's reading half: look(key) gives a value, or None where there is none. Each is looked up once."""
    def __init__(self, look):
        self.look, self.seen = look, {}

    def get(self, key, default=None):
        if key not in self.seen:
            self.seen[key] = self.look(key)
        got = self.seen[key]
        return default if got is None else got

    def __contains__(self, key):
        return self.get(key) is not None

    def __getitem__(self, key):
        got = self.get(key)
        if got is None:
            raise KeyError(key)
        return got


class Listed(Found):
    """A list's reading half."""
    def __init__(self, look, size):
        super().__init__(look)
        self.size = size

    def __len__(self):
        return self.size


class Cards:
    def __init__(self, path):
        import connectome_card
        self.cc = connectome_card
        self.db = db = sqlite3.connect(f'file:{path}?mode=ro&immutable=1', uri=True)

        def one(sql, read=lambda v: v):
            def look(key):
                row = db.execute(sql, key if isinstance(key, tuple) else (key,)).fetchone()
                return None if row is None or row[0] is None else read(row[0] if len(row) == 1 else row)
            return look

        def many(table):
            return db.execute(f'SELECT count(*) FROM {table}').fetchone()[0]

        meta = {k: json.loads(v) for k, v in db.execute('SELECT k, v FROM meta')}
        connectome_card.ARTHEL_TITLES.update(meta['titles'])
        self.icons = set(meta['icons'])
        self.graph = {'people': Listed(one('SELECT row FROM people WHERE id = ?', json.loads), many('people')),
                      'music': Listed(one('SELECT row FROM music WHERE id = ?', json.loads), many('music')),
                      'cast': Listed(one('SELECT cast_ FROM music WHERE id = ?', json.loads), many('music')),
                      'acts': Found(one('SELECT acts FROM music WHERE id = CAST(? AS INTEGER)', json.loads)),
                      'wikipages': Found(one('SELECT url FROM wikipages WHERE name = ?'))}
        self.has_page = Found(one('SELECT page FROM names WHERE name = ?'))
        self.inst = Found(one('SELECT plays FROM names WHERE name = ?'))
        self.made = Found(one('SELECT made FROM targets WHERE id = ?', json.loads))
        self.wrote = Found(one('SELECT names FROM wrote WHERE target = ? AND song = ?', json.loads))
        self.store = store = connectome_card.Store([], Found(one("SELECT title, date, artist, 1 FROM targets WHERE id = ?", lambda r: r[:3])),
                                                   Found(one('SELECT grp FROM targets WHERE id = ?')), {}, shows=())
        store.tiers = Found(one('SELECT tier FROM targets WHERE id = ?'))
        store.shows = Found(one('SELECT 1 FROM targets WHERE id = ? AND show = 1'))
        store.by = Found(self._by)

    def _by(self, name):
        """Everyone this picker is paired with, in the build's own order: Store.by's row, or None."""
        out = []
        for a, b, p in self.db.execute('SELECT a, b, pair FROM pairs WHERE a = ?1 OR b = ?1 ORDER BY id', (name,)):
            out.append((b if a == name else a, json.loads(p)))
        return out or None

    def name(self, said):
        """The graph's own name for a picker, however a link spells them; None where it knows no such picker."""
        row = self.db.execute('SELECT name FROM names WHERE name = ?', (said,)).fetchone() or \
            self.db.execute('SELECT name FROM spelled WHERE said = ?', (said,)).fetchone()
        return row[0] if row else None

    def html(self, key):
        """The card of a picker (p:<name>) or of a show or a record (its key in graph.json's music); None for no such."""
        if key.startswith('p:'):
            who = self.name(key[2:])
            if who is None or who not in self.store.by:
                return None
            return self.cc.card(who, self.store, lambda n: bool(self.has_page.get(n)), self.inst, made=self.made, wrote=self.wrote)
        row = self.db.execute('SELECT id FROM music WHERE key = ?', (key,)).fetchone()
        if row is None:
            try:                                           # a night's other key; a store made before it kept any has none
                row = self.db.execute('SELECT id FROM aka WHERE key = ?', (key,)).fetchone()
            except sqlite3.OperationalError:
                row = None
        if row is None or self.graph['music'][row[0]][1] not in ('show', 'record'):
            return None
        return self.cc.show_card(key, row[0], self.graph, self.store, lambda n: bool(self.has_page.get(n)), self.icons)
