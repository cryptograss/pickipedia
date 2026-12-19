#!/usr/bin/env python3
"""
Create or update a wiki page for every episode the extractor found.

Composes with it:

    python3 podcast-episodes.py --json --with-wikitext > episodes.json
    python3 podcast-episodes-to-wiki.py --dry-run < episodes.json
    python3 podcast-episodes-to-wiki.py --write   < episodes.json

This is an import bot, in the same sense as blue-railroad-import: it transcribes
a feed into wiki pages and makes no judgements of its own. It therefore runs
under its own account, not under Magent's.

That distinction is the point rather than bookkeeping. An edit by Magent is a
claim by an AI that a person should check, and the verification workflow wraps
it in <proposed> and files it for review. An episode page is a mechanical
transcription — title, date, link and audio, straight off the feed, re-derivable
by anyone who runs this again. Filing several hundred of those for human review
does not make the wiki more careful; it buries the handful of claims that
genuinely wanted checking. The provenance is on the page itself, in
Has episode url and Has audio url, which is a better audit trail than a tag.

So the bot account belongs to the exempt-from-verification group, and this
script refuses to run as an account that is not — see check_identity below.
Importing under an editorial identity is the mistake it exists to prevent.

Idempotent, which is what makes a run of this size safe. Each page is compared
with what is already on the wiki and skipped when identical, so a re-run after
fixing a pattern touches only what changed. A bad extraction is a re-run rather
than a cleanup.

Credentials come from the environment; see podcast_wiki.
"""

import argparse
import hashlib
import json
import os
import sys
import time
import unicodedata
from collections import Counter

sys.path.insert(0, str(__import__("pathlib").Path(__file__).parent))

import podcast_config                                      # noqa: E402
import podcast_preserve                                      # noqa: E402
import podcast_wiki                                        # noqa: E402

# The wiki is a small VPS running its own database and there is no hurry.
WRITE_PAUSE = 0.4

EXEMPT_GROUP = "exempt-from-verification"

# How many pages a run may change before it stops and asks.
#
# A normal run changes nothing, or the handful of episodes published since the
# last one. Adding a whole show's worth of patterns changed twenty-two. A
# pattern accidentally written too broadly would change every episode of that
# show — two hundred and fifty-eight, for the largest feed here.
#
# There is an order of magnitude between honest pattern work and a runaway, so
# a ceiling in between lets people keep improving patterns freely while making
# it impossible for an unattended run to do something big. When a large change
# is meant — a new show with a deep back catalogue — raising it is a deliberate
# act by somebody who is watching.
DEFAULT_MAX_CHANGES = 50

SUMMARY_CREATE = "Import podcast episode from feed"
SUMMARY_UPDATE = "Refresh podcast episode from feed"


def base_account(name):
    """
    The account name a revision is signed with, given a login name.

    Bot passwords log in as "HearThatWhistleBlow@import", but every edit they
    make is signed "HearThatWhistleBlow". Comparing the two forms directly is
    how the importer would conclude it had never edited anything.

    @param name: a login name, a plain account name, or "".
    @return: the account name without the bot-password suffix.
    """
    return (name or "").split("@")[0].strip()


def is_ours(last_editor, bot_name):
    """
    @return: True if the revision now on the page is one the importer made.
        An unknown editor counts as somebody else, which errs towards leaving
        a person's work alone.
    """
    if not bot_name or not last_editor:
        return False
    return base_account(last_editor) == bot_name


def text_sha1(text):
    """
    The hash MediaWiki would record for a page holding this text.

    MediaWiki stores a revision's sha1 over its text as saved, and saving
    trims trailing whitespace and normalises to Unicode NFC. Do the same here,
    or a page that has not changed looks changed — which is not dangerous, it
    only sends that page down the slow path to be read in full.

    @return: lowercase hex sha1, the form the API returns with formatversion=2.
    """
    saved = unicodedata.normalize("NFC", text).rstrip()
    return hashlib.sha1(saved.encode("utf-8")).hexdigest()


def decide_text(wiki, title, wanted, bot_name):
    """
    What to write to one page, given what the feed says and what is there.

    The feed owns the date, url, audio, duration and artwork outright, and
    they are regenerated every night. Two fields are not the feed's to take
    back: the topics, which the parser only guessed at, and the description,
    which a person may have turned into links. Each belongs to whoever last
    *set* it — which is not whoever last edited the page, because keeping a
    person's value still means writing the page, and that write is signed by
    the bot. See podcast_preserve.who_set.

    History is read once per page, and only when it can matter: when a
    protected field differs from what this run produced. On a normal night
    that is the pages people have corrected, and any show whose pattern was
    just changed.

    @return: (current, text, kept) — the page as it stands (None if missing),
        the text to compare and write, and a list of (field, editor, note)
        for each protected field kept from a person.
    """
    current, _last_editor = wiki.get_text_and_last_editor(title)
    if current is None:
        return None, wanted, []

    fields = [
        ("topics", podcast_preserve.same_topics,
         podcast_preserve.who_set_topics, podcast_preserve.keep_human_topics),
        ("description", podcast_preserve.same_description,
         podcast_preserve.who_set_description,
         podcast_preserve.keep_human_description),
    ]

    contested = [f for f in fields if not f[1](current, wanted)]
    if not contested:
        return current, wanted, []

    history = None
    text = wanted
    kept = []
    for name, _same, who_set, merge in contested:
        # Always ask who *set* this field, never who edited the page last.
        #
        # The page's last editor used to be taken as the answer whenever it
        # was not the bot, which was fine while topics were the only thing
        # protected. With two fields it credits a person with both whenever
        # they touched either: link a name in the blurb and the topic freezes
        # too, so a corrected show pattern can never reach that page again.
        # Walking the history answers the narrower question the field is
        # actually asking.
        if history is None:
            history = wiki.history(title)
        setter = who_set(history)

        if is_ours(setter, bot_name):
            # The bot set this itself, so a different answer from the feed
            # means the pattern or the feed changed. Take the new one.
            continue

        text, changed = merge(text, current)
        if not changed:
            continue

        note = ""
        if name == "description" and not podcast_preserve.is_annotation(
                podcast_preserve.description(current),
                podcast_preserve.description(wanted)):
            # They did not merely add links: the words differ too. Either the
            # publisher rewrote the blurb or the person did. Their text stands
            # either way, but this is the one case worth a look, so it is the
            # one case named — and named without guessing which it was.
            note = " (their wording differs from the feed's too)"
        kept.append((name, setter or "an unknown editor", note))

    return current, text, kept


def only_art_changed(current, wanted):
    """Do two texts of an episode's page differ only in their |image= lines? The show's cover is every episode's
    picture, so a show that puts up a new cover changes every page it has (Bluegrass Jam Along, Dec 2026: 150 pages,
    and the limit held every podcast's new episodes back for days)."""
    def rest(text):
        return [line for line in text.strip().splitlines() if not line.lstrip().startswith("|image=")]
    return current.strip() != wanted.strip() and rest(current) == rest(wanted)


def main():
    ap = argparse.ArgumentParser(
        description="Import podcast episode pages into PickiPedia")
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", default=True,
                      help="report what would change, touch nothing (default)")
    mode.add_argument("--write", action="store_true",
                      help="actually create and update pages")
    ap.add_argument("--show", action="append",
                    help="restrict to one podcast; repeatable")
    ap.add_argument("--limit", type=int, help="stop after this many episodes")
    ap.add_argument("--api", default=podcast_wiki.DEFAULT_API,
                    help="MediaWiki api.php to write to")
    ap.add_argument("--max-changes", type=int, default=DEFAULT_MAX_CHANGES,
                    metavar="N",
                    help=f"refuse to write if more than N pages would change "
                         f"(default {DEFAULT_MAX_CHANGES}; 0 disables)")
    ap.add_argument("--bot-user", metavar="NAME",
                    help="the importer's own account, so a dry run can tell "
                         "its edits from a person's (default: "
                         "$PICKIPEDIA_BOT_USER)")
    ap.add_argument("--allow-stale-config", action="store_true",
                    help="import anyway when the extractor fell back to the "
                         "checked-in config; say so out loud")
    args = ap.parse_args()

    payload = json.load(sys.stdin)

    # The extractor used to emit a bare list and now emits an object carrying
    # the configuration's provenance. Accept both, so an episodes.json produced
    # before this change still imports.
    if isinstance(payload, dict):
        episodes = payload["episodes"]
        config_source = payload.get("config_source", "unrecorded")
    else:
        episodes = payload
        config_source = "unrecorded"

    # A fallback config is right for the firehose and wrong here. The feed must
    # keep publishing when the wiki is unreachable; an import must not run on a
    # checked-in copy that may be months behind the patterns people have since
    # fixed. It would not fail — it would write several hundred pages that are
    # quietly wrong, with nothing but a log line to say why.
    if config_source == podcast_config.SOURCE_REPO_FALLBACK:
        if not args.allow_stale_config:
            raise SystemExit(
                "refusing to import: the extractor could not reach the wiki and "
                "fell back to the checked-in config.\n"
                "  Re-run podcast-episodes.py with a connection, or take a "
                "snapshot while you have one:\n"
                "    podcast-episodes.py --save-config-snapshot cfg.json ...\n"
                "    podcast-episodes.py --config-snapshot cfg.json ...\n"
                "  Or pass --allow-stale-config if you are sure."
            )
        print("WARNING: importing from a fallback config, as asked",
              file=sys.stderr)
    print(f"config source: {config_source}", file=sys.stderr)

    if args.show:
        wanted = set(args.show)
        episodes = [e for e in episodes if e["podcast"] in wanted]
    if args.limit:
        episodes = episodes[:args.limit]

    missing = [e["page_title"] for e in episodes if not e.get("wikitext")]
    if missing:
        raise SystemExit(
            f"{len(missing)} episodes carry no wikitext. Regenerate the input "
            f"with: podcast-episodes.py --json --with-wikitext")

    writing = bool(args.write)
    wiki = podcast_wiki.Wiki(api_url=args.api)

    # Who "we" are, for deciding whether a page has been edited since. A dry
    # run logs in to nothing, so it takes the name from the environment or the
    # flag — otherwise it would report every page as human-edited and say the
    # opposite of what the real run will do.
    bot_name = base_account(args.bot_user or os.environ.get("PICKIPEDIA_BOT_USER", ""))

    if writing:
        wiki.login()
        account = wiki.require_group(EXEMPT_GROUP, because=(
            "This is an import bot and needs its own account; running it as a "
            "reviewing identity files machine output for human verification, "
            "which drowns the claims that actually wanted reviewing."))
        print(f"writing as {account}", file=sys.stderr)
        bot_name = base_account(account)
    else:
        print("dry run: reading only, no credentials needed", file=sys.stderr)

    if not bot_name:
        print("WARNING: no bot account name known, so every page with topics "
              "set by anyone will look human-edited. Pass --bot-user or set "
              "PICKIPEDIA_BOT_USER.", file=sys.stderr)

    print(f"{len(episodes)} episodes", file=sys.stderr)

    tally = {"created": 0, "updated": 0, "art": 0, "unchanged": 0, "failed": 0}
    failures = []

    # Survey everything before writing anything. A budget that stops a run
    # halfway is worse than no budget at all: it leaves the wiki in a state
    # nobody chose, with some pages on the new patterns and some on the old.
    # Reading is cheap; being half-applied is not.
    plan = []
    kept_human = []

    # First pass: one small batched request per fifty pages, asking only for
    # each page's content hash and last editor. Most nights nearly every page
    # matches the text we would write, and those need nothing more.
    started = time.time()
    try:
        hashes = wiki.survey(e["page_title"] for e in episodes)
    except Exception as exc:                                # noqa: BLE001
        # Not fatal: every page falls through to being read on its own, which
        # is slow but is exactly what the importer did before batching.
        print(f"WARNING: batched survey failed ({str(exc)[:120]}); "
              f"reading pages one at a time", file=sys.stderr)
        hashes = {}
    print(f"  surveyed {len(hashes)}/{len(episodes)} pages by hash in "
          f"{time.time() - started:.1f}s", file=sys.stderr)

    read_in_full = 0
    for episode in episodes:
        title = episode["page_title"]
        wanted_text = episode["wikitext"]
        known = hashes.get(title)
        try:
            if known and known["missing"]:
                outcome = "created"
            elif known and known["sha1"] == text_sha1(wanted_text):
                outcome = "unchanged"
            else:
                # Differs, or the survey said nothing: read it, and let the
                # topic rules decide what to write.
                read_in_full += 1
                current, wanted_text, kept = decide_text(
                    wiki, title, wanted_text, bot_name)
                for field, editor, note in kept:
                    kept_human.append((title, field, editor, note))
                if current is None:
                    outcome = "created"
                elif current.strip() != wanted_text.strip():
                    outcome = "art" if only_art_changed(current, wanted_text) else "updated"
                else:
                    outcome = "unchanged"
            plan.append((title, wanted_text, outcome, episode["podcast"]))
            tally[outcome] += 1
        except Exception as exc:                            # noqa: BLE001
            tally["failed"] += 1
            failures.append((title, str(exc)[:160]))

    print(f"  read {read_in_full} page(s) in full", file=sys.stderr)

    # Say which pages the run deferred on, and to whom. A count alone would
    # make this feel like something going wrong, when it is the feature
    # working: the wiki correcting the parser.
    if kept_human:
        print(f"\nkept what a person wrote on {len(kept_human)} page(s):",
              file=sys.stderr)
        for title, field, editor, note in kept_human[:25]:
            print(f"  {title[:52]:52} {field} set by {editor}{note}",
                  file=sys.stderr)
        if len(kept_human) > 25:
            print(f"  … and {len(kept_human) - 25} more", file=sys.stderr)

    changes = [row for row in plan if row[2] != "unchanged"]
    # A show's new cover touches every one of its episodes and says nothing about the patterns, which is what the
    # limit is there to catch: those pages are written, and don't count.
    counted = [row for row in changes if row[2] != "art"]
    print(f"\n{len(changes)} pages would change "
          f"({tally['created']} created, {tally['updated']} updated, {tally['art']} with only a new cover)",
          file=sys.stderr)

    if args.max_changes and len(counted) > args.max_changes:
        by_show = Counter(show for _, _, _, show in counted)
        detail = "\n".join(f"      {count:>4}  {show}"
                            for show, count in by_show.most_common())
        raise SystemExit(
            f"refusing to write: {len(counted)} pages would change, over the "
            f"limit of {args.max_changes}.\n\n"
            f"  by show:\n{detail}\n\n"
            f"  A run normally changes a handful — the episodes published since\n"
            f"  the last one. A number like this means a pattern changed, which\n"
            f"  is often intended and occasionally a mistake nobody has noticed\n"
            f"  yet. Look at the list above; if it is what you meant, re-run\n"
            f"  with --max-changes {len(counted)} (or 0 for no limit)."
        )

    if writing:
        # The survey above took several minutes and several hundred requests.
        # The token taken at login is old by now, and one taken here is not —
        # the retry in podcast_wiki covers the rest, but not needing it is
        # better than needing it seven hundred times.
        wiki._refresh_csrf()

        for index, (title, wanted_text, outcome, _show) in enumerate(changes, 1):
            try:
                summary = SUMMARY_CREATE if outcome == "created" else SUMMARY_UPDATE
                wiki.save(title, wanted_text, summary)
                time.sleep(WRITE_PAUSE)
            except Exception as exc:                        # noqa: BLE001
                tally[outcome] -= 1
                tally["failed"] += 1
                failures.append((title, str(exc)[:160]))
                outcome = "FAILED"
            if index % 25 == 0 or outcome == "FAILED":
                print(f"  [{index}/{len(changes)}] {outcome:9} {title[:60]}",
                      file=sys.stderr)

    print("\n" + ", ".join(f"{k}={v}" for k, v in tally.items()), file=sys.stderr)
    if failures:
        print(f"\n{len(failures)} failures:", file=sys.stderr)
        for title, why in failures[:25]:
            print(f"  {title[:66]} :: {why}", file=sys.stderr)

    return 1 if tally["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
