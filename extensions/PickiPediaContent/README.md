# PickiPediaContent

A home in the repository for the code and styling that render articles.

## Why

Two kinds of program code were living only on wiki pages:

- `MediaWiki:Common.css`, loaded for every reader on every page.
- `Module:*`, several hundred lines of Lua deciding what articles say.

Neither was reviewed, neither had history anyone could read, and neither could
be reverted with anything better than a hand-edit. The usual fix — grant a bot
account write access to those pages — makes it worse:

- Site CSS runs for every visitor on the real domain with the real
  certificate. It can exfiltrate through selector-triggered requests, overlay
  a convincing fake login, and place invisible targets over destructive
  actions. MediaWiki models this as its own privilege (`interface-admin`) for
  exactly that reason.
- Interface and module pages are **exempt from the verification gate** that
  covers ordinary bot edits, so this would be an unreviewed write path around
  the review system PickiPediaVerification exists to provide.
- Bot credentials are long-lived and sit in a vault and an environment
  variable. Compromise of one machine would become site-wide control.

So the code comes here, where a pull request is the way in, and no bot needs
write access to anything.

## How the Lua works

`Hooks::onScribuntoExternalLibraryPaths` adds this extension's `lua/`
directory to the paths Scribunto searches. Scribunto checks files **before**
wiki pages, mapping dots to directories, so:

```lua
require( 'pickipedia.instruments' )   -->   lua/pickipedia/instruments.lua
```

The `Module:` page keeps working as every `{{#invoke:}}` on the wiki expects —
it just becomes a shim:

```lua
-- Module:Instruments
return require( 'pickipedia.instruments' )
```

No syncing, no bot writing to `Module:` pages, and therefore no chance of the
repository and the wiki drifting apart. That drift is not hypothetical: it is
why the arthel studio importer was retired.

### Deploy order matters

The extension deploys through Jenkins; the wiki shim is an ordinary page edit
that takes effect instantly. **Deploy first, then replace the module page.**
The other order leaves `require()` failing on a path that does not exist yet.

## Layers

| what | where | why there |
|---|---|---|
| logic | `lua/` in this extension | reviewed, versioned, testable without a wiki |
| markup | wikitext templates on the wiki | editors can change it; VisualEditor sees it |
| styling | `resources/*.css` here | reviewed, and it lets the Lua emit classes |

No module states any presentation of its own — `check-classes.php` refuses a
`style=` written in any of them. The one
exception is the instrument icon's box, whose width and height mirror the
thumbnail size the module asked MediaWiki to generate; a stylesheet guessing
at that is a stylesheet that can disagree with the image.

The third row is what makes the first tolerable. Lua was building
`style="..."` strings by concatenation only because classes had nowhere to
live.

## Tests

Two kinds, by what they need.

**No wiki.** Run from this directory:

```
php tests/check-classes.php        # Lua and CSS agree on class names; no style written in Lua
php tests/check-night-grounds.php  # a pale ground in a stylesheet of ours is answered by night
lua  tests/check-instruments.lua   # instrument name -> icon family
lua  tests/check-studio.lua        # what identifies a cut
```

A Lua check defines no `mw` and no frame. `check-studio.lua` and
`check-ensemble.lua` used to: thirteen stand-ins for MediaWiki between them,
and on 15 Nov 2026 one of them answered `fullUrl` with an address the wiki
never makes, while its check asserted the stand-in. What a module asks of
MediaWiki is checked where the answers are real.

**A running wiki.**

```
tests/smoke.py                            # the live wiki
tests/smoke.py --wiki http://host:4010    # a preview
tests/smoke.py -v --page "Song:August"    # one page, every check
```

It reads every page that carries a `{{Studio cut}}`, `{{Record tracks}}`,
`{{In the studio}}` or `{{Lineup}}`: the page's source on one side, what the
wiki rendered and what Semantic MediaWiki stored on the other, and checks that
the second follows from the first. Record and musician pages are checked
against the song pages' sources, because that is where their lists come from.
A link is found by the page it names and a URL is checked by opening it, so
nothing in it says what MediaWiki's output looks like. Which parameters are
session details and not players is read from `lua/pickipedia/studio.lua` in
the checkout, so a wiki still running an older module fails. It only reads.
Run it against a preview before a deploy and against the wiki after one.

One of its checks is of the bacon graphs, not the modules: `graph.json`, as
the wiki serves it, has each pair of pickers in one row of its ties, and no
row ties a picker to themselves. The viewer files a row under both of its
pickers, so a pair's second row takes the first one's place. On 17 Dec 2026
that hid what 18 pairs of bandmates had played together, and the tools' tests
passed. It runs only without `--page`.

**Where they run.** `ci/test`, at the repository's root, runs the first kind
on every branch pushed to githouse, with the Lua interpreter Scribunto ships,
and the result is the branch's badge on the ramp. GitHub's `checks` workflow
runs them too. The Jenkinsfile's gate runs every `tests/check-*.lua` only if
the build host has a `lua`, and maybelle's has none: the build's console says
"no lua interpreter; skipping the module checks". `smoke.py` runs after a
wiki deploy, against the live wiki (maybelle-config's `smoke-pickipedia.sh`):
once for each commit it hasn't checked, and hourly otherwise. Its tally is a
SMOKE line in the deploy log, which cron-health's "pickipedia smoke" stage
reads, and #ops is told when that turns red or green.

One more needs docker, and is a local tool rather than a CI step:

```
tests/check-in-wiki.sh [host-path-to-extensions]
```

It stands up a throwaway MediaWiki on SQLite, points a `Module:` page at this
directory through `require()`, and parses it — proving that a `Module:` page
reaches this directory at all, on a wiki with nothing else in it. Pass the host path when running from inside a
container, where this directory has a different path on the docker host. It
skips rather than fails without docker or the image.

It earned itself on the first run: `pp-instrument__box` came back as
`pp-instrument&#95;_box`, because MediaWiki breaks `__` up so it cannot be read
as a behaviour switch like `__NOTOC__`. Browsers decode it and the rule still
matches, so nothing looked wrong. Class names here use single hyphens, and
`check-classes.php` now refuses a doubled underscore.

`check-classes.php` guards the seam the split creates: a class name now lives
in two files, and renaming it in one fails *silently* — the page still
renders, just unstyled. It fails in both directions, so a rule for markup
nothing emits is also an error. Both run in the Jenkinsfile's
`Check Verification Gate` stage, before anything is built.

## `<todo>`: a Mood's to-do list

`Cryptograss:Moods/<slug>/todo` keeps what a magenta Mood's people have to do,
as YAML that magenta reads and shows beside the Mood. Between `<todo>` tags it
renders here as a checklist: a task with a `link` is the link (a web address, a
page here, `#m-<id>` for a message in that Mood, `#<slug>` for a Mood), with
`who`, `kind` and `note` beneath it and `done: true` items folded away. YAML
that can't be read says where, over the text. `src/Todo.php`;
`php tests/check-todo.php path/to/vendor/autoload.php` runs its checks.

## `<moodlinks>`: the magenta messages that link a page

magenta keeps a ledger of every PickiPedia page its Moods' messages link, at
`Cryptograss:Moods/<slug>/links/<YYYY-MM>` (memory-lane
`services/wiki_ledger.py`, written whole by its bot from magenta's record).
Between `<moodlinks>` tags it is YAML, a row for each page a message links:
`page`, `message` (its id), `who`, `when`, `block` and `words` (its first
words). The ledger page shows the rows, and records a link to each page named,
so the wiki's own link table knows which ledgers name which page. Every page
-- read, edited or its history, and one not written yet, a red link's edit form
-- asks that table for the ledgers naming it, and lists their rows for it at
its foot, under "Linked from magenta", newest first, each going to its
message in magenta. `src/MoodLinks.php`;
`php tests/check-moodlinks.php path/to/vendor/autoload.php` runs its checks,
and `tests/check-in-wiki.sh` checks the foot of real pages.

## Special:EmergentBundles: what each emergent was told

Each turn an emergent of cryptograss is woken for, its runner gathers its instructions
from pages here into one text, its system prompt, and magenta records it
(memory-lane `poller/instructions.py`, `conversations/views_bundles.py`): not
the text, but its parts -- the bundle's own words as strings and, in each
page's place, only `{page, revision}` -- with the sha256 of the whole, and when
it was asked for, made and delivered. Special:EmergentBundles lists those records
from magenta (`$wgPickiPediaContentMagentaUrl`), newest first, with the
revisions each was made of. **Read** (Special:EmergentBundles/<id>) rebuilds one
from this wiki's own revisions, never from a copy, and checks it against the
recorded sha256: identical, differs, or a revision this wiki no longer shows.
`src/Bundles.php`; `php tests/check-bundles.php` rebuilds a record the Python
bundler made (`tests/fixtures/bundle-record.json`) and must match it byte for
byte.
