pipeline {
    agent any

    options {
        buildDiscarder(logRotator(numToKeepStr: '20'))
    }

    environment {
        // 1.43 is the current LTS, supported to Dec 2027. The next move is a
        // deliberate one: skip 1.45 (EOL Dec 2026) and 1.46, and go LTS-to-LTS
        // to 1.47 when it lands (~Nov 2026). Before bumping this, read
        // "Upgrading" in README.md — the categorylinks incident (issue #105)
        // is what happens when an upgrade is attempted casually.
        MEDIAWIKI_VERSION = '1.43.6'
        // Bump this to force rebuild of cached MediaWiki + extensions
        BUILD_CACHE_VERSION = '5'  // 5: SMW 6 -> 7.2, force clean vendor
        SECRETS_DIR = '/var/jenkins_home/secrets'
        BUILD_DIR = "${WORKSPACE}/build"
        MW_DIR = "${BUILD_DIR}/mediawiki"
    }

    stages {
        stage('Setup Secrets') {
            steps {
                sh '''#!/bin/bash
                    # Copy LocalSettings.local.php from secrets
                    if [ -f "${SECRETS_DIR}/pickipedia/LocalSettings.local.php" ]; then
                        cp "${SECRETS_DIR}/pickipedia/LocalSettings.local.php" LocalSettings.local.php
                        chmod 644 LocalSettings.local.php
                    else
                        echo "ERROR: LocalSettings.local.php not found in secrets"
                        exit 1
                    fi
                '''
            }
        }

        stage('Check Verification Gate') {
            steps {
                sh '''#!/bin/bash
                    set -e

                    # The gate decides what a bot is allowed to write to the
                    # wiki. It is cheap to check and expensive to get wrong —
                    # pickipedia#91 sat open long enough for the firehose to be
                    # planned on top of it — so it runs before anything is
                    # built, and a failure here stops the deploy.
                    php extensions/PickiPediaVerification/tests/check-gate.php

                    # The other half of the same workflow: the <proposed> tag
                    # has to hand the verify gadget the wikitext it wrapped, or
                    # no claim written as a template can be verified at all
                    # (pickipedia#122).
                    php extensions/PickiPediaVerification/tests/check-proposed-tag.php

                    # And what verifying does to them: a claim unwrapped, a
                    # proposed removal taken away.
                    php extensions/PickiPediaVerification/tests/check-verify-strip.php
                    php extensions/PickiPediaVerification/tests/check-verify-groups.php

                    # And the button that reads them. Skipped rather than
                    # failed where the agent has no node: a missing runtime is
                    # not a broken build, and saying so beats a green tick that
                    # means nothing.
                    if command -v node >/dev/null 2>&1; then
                        node extensions/PickiPediaVerification/tests/check-verify-js.mjs
                    else
                        echo "node not installed; skipping check-verify-js.mjs"
                    fi

                    # Both builds install the same wiki from separate,
                    # hand-kept lists. When they drifted, the deploy went on
                    # working and every local preview died at startup on a
                    # missing MediaUploader -- for eight months, because the
                    # image could not be rebuilt to find out.
                    php docker/check-extensions.php "${WORKSPACE}"

                    # The article modules. These used to live only on the wiki,
                    # where nothing reviewed them and nothing could revert
                    # them; they are here now so that this can run. The class
                    # check is the seam between the Lua and the stylesheet —
                    # rename one and the page still renders, just unstyled,
                    # which no wiki would ever tell us about.
                    cd extensions/PickiPediaContent
                    php tests/check-classes.php
                    # Emergent: pages, each its own emergent's. The hook itself is
                    # checked in a real wiki by tests/check-in-wiki.sh.
                    php tests/check-emergent-pages.php
                    # Emergents' instructions bundles, rebuilt from revisions byte for
                    # byte as memory-lane's bundler made them (Special:EmergentBundles).
                    php tests/check-bundles.php
                    # Pronouns on Special:Preferences: what's kept, what's refused.
                    php tests/check-pronouns.php
                    # The push to magenta: its body, signature and URL.
                    php tests/check-magenta-push.php
                    # Time zones: MediaWiki's time offset preference, read as a zone for {{#timezone:}}.
                    php tests/check-timezone.php
                    # A page's card where its address is shared: its opening and its picture.
                    php tests/check-socialcard.php
                    # Posts (a user's subpages, read in the Broadside skin): which titles, their headlines and
                    # series, the rail, their videos' shapes, and what is kept of magenta's word on a tiding.
                    php tests/check-posts.php
                    php tests/check-epk.php
                    php tests/check-night.php
                    # The sidebar's mark: each drawing the server may choose has its pictures and its rules.
                    php tests/check-logo.php
                    # The sidebar: magenta where the Main Page link was.
                    php tests/check-sidebar.php
                    # A pale ground written in a stylesheet of ours is answered by night, or named in the
                    # list there of what is not yet answered.
                    php tests/check-night-grounds.php
                    # Clips saved in magenta, played on a page: which lines play one.
                    php tests/check-clips.php
                    # Reporting a show: which pages get the box, what a link may fill in, and that the
                    # box's modules carry every message and file their scripts ask for (a missing one is a
                    # ⧼key⧽ on the button, or no box at all, with nothing to say so).
                    php tests/check-show-report.php
                    # And what the box writes into a page, read back with the connectome's own rules. It
                    # needs node:test, which came with node 18: an older node skips it rather than failing
                    # the gate on an import.
                    if command -v node >/dev/null 2>&1 \
                        && node -e 'process.exit(+process.versions.node.split(".")[0] >= 18 ? 0 : 1)'; then
                        node --test "${WORKSPACE}/tools/test_show_report.mjs"
                    else
                        echo "no node 18 or later; skipping tools/test_show_report.mjs"
                    fi

                    # Lua, if the agent has one. Scribunto ships an interpreter
                    # but MediaWiki is not downloaded yet at this stage, so a
                    # system lua is the only one on offer. Skipped rather than
                    # failed, like the node check above.
                    LUA=""
                    for candidate in lua5.1 lua51 lua; do
                        if command -v "$candidate" >/dev/null 2>&1; then
                            LUA="$candidate"
                            break
                        fi
                    done
                    if [ -n "$LUA" ]; then
                        for check in tests/check-*.lua; do
                            echo "--- $check"
                            "$LUA" "$check"
                        done
                    else
                        echo "no lua interpreter; skipping the module checks"
                    fi
                    cd "${WORKSPACE}"
                '''
            }
        }

        stage('Download MediaWiki') {
            steps {
                sh '''#!/bin/bash
                    set -e

                    mkdir -p "${BUILD_DIR}"

                    MW_TARBALL="mediawiki-${MEDIAWIKI_VERSION}.tar.gz"
                    MW_URL="https://releases.wikimedia.org/mediawiki/${MEDIAWIKI_VERSION%.*}/mediawiki-${MEDIAWIKI_VERSION}.tar.gz"

                    # Check if we have cached version (includes BUILD_CACHE_VERSION to force rebuilds)
                    CACHE_KEY="${MEDIAWIKI_VERSION}-${BUILD_CACHE_VERSION}"
                    if [ -f "${BUILD_DIR}/.mw-version" ] && [ "$(cat "${BUILD_DIR}/.mw-version")" = "${CACHE_KEY}" ]; then
                        echo "Using cached MediaWiki ${MEDIAWIKI_VERSION} (cache v${BUILD_CACHE_VERSION})"
                    else
                        echo "Downloading MediaWiki ${MEDIAWIKI_VERSION}..."
                        curl -fSL "${MW_URL}" -o "${BUILD_DIR}/${MW_TARBALL}"

                        echo "Extracting..."
                        rm -rf "${MW_DIR}"
                        mkdir -p "${MW_DIR}"
                        tar -xzf "${BUILD_DIR}/${MW_TARBALL}" -C "${MW_DIR}" --strip-components=1

                        echo "${CACHE_KEY}" > "${BUILD_DIR}/.mw-version"
                        rm "${BUILD_DIR}/${MW_TARBALL}"
                    fi
                '''
            }
        }

        stage('Install Extensions') {
            steps {
                sh '''#!/bin/bash
                    set -e

                    # Copy our configuration into MediaWiki
                    cp LocalSettings.php "${MW_DIR}/"
                    cp LocalSettings.local.php "${MW_DIR}/"
                    cp .htaccess "${MW_DIR}/"
                    cp robots.txt "${MW_DIR}/"

                    # Copy composer.json as composer.local.json for MediaWiki
                    cp composer.json "${MW_DIR}/composer.local.json"

                    # Install composer dependencies - only if composer.json changed
                    cd "${MW_DIR}"
                    COMPOSER_HASH=$(md5sum composer.local.json | cut -d' ' -f1)
                    CACHED_HASH=""
                    if [ -f ".composer-hash" ]; then
                        CACHED_HASH=$(cat .composer-hash)
                    fi

                    if [ "$COMPOSER_HASH" != "$CACHED_HASH" ] || [ ! -d "vendor" ]; then
                        echo "composer.json changed or vendor missing - running composer update..."
                        rm -f composer.lock
                        rm -rf vendor
                        # Same preparation the Dockerfile does, from the
                        # same script. These two build paths drifted once
                        # already: the fix lived here, the Dockerfile kept a
                        # bare "composer update", and so the local preview
                        # image could not be rebuilt for eight months while
                        # Jenkins went on working. One script, called twice.
                        php "${WORKSPACE}/docker/prepare-composer.php" composer.json composer.local.json
                        composer update --no-dev --optimize-autoloader --ignore-platform-reqs
                        echo "$COMPOSER_HASH" > .composer-hash
                    else
                        echo "composer.json unchanged - using cached vendor/"
                    fi
                '''
            }
        }

        stage('Install Non-Composer Extensions') {
            steps {
                sh '''#!/bin/bash
                    set -e
                    cd "${MW_DIR}/extensions"

                    # YouTube extension (not on Packagist)
                    if [ ! -d "YouTube" ]; then
                        git clone --depth 1 https://github.com/wikimedia/mediawiki-extensions-YouTube.git YouTube
                    fi

                    # MsUpload - drag-and-drop multiple file upload
                    if [ ! -d "MsUpload" ]; then
                        git clone --depth 1 https://github.com/wikimedia/mediawiki-extensions-MsUpload.git MsUpload
                    fi

                    # TimedMediaHandler - video/audio playback with FFmpeg transcoding
                    if [ ! -d "TimedMediaHandler" ]; then
                        git clone --depth 1 --branch REL1_43 https://github.com/wikimedia/mediawiki-extensions-TimedMediaHandler.git TimedMediaHandler
                        php "${WORKSPACE}/docker/prepare-composer.php" TimedMediaHandler/composer.json
                        cd TimedMediaHandler && composer install --no-dev && cd ..
                    fi

                    # RSS - embed RSS feeds in wiki pages
                    if [ ! -d "RSS" ]; then
                        git clone --depth 1 --branch REL1_43 https://github.com/wikimedia/mediawiki-extensions-RSS.git RSS
                    fi

                    # CodeMirror - syntax highlighting in the editor
                    if [ ! -d "CodeMirror" ]; then
                        git clone --depth 1 --branch REL1_43 https://github.com/wikimedia/mediawiki-extensions-CodeMirror.git CodeMirror
                    fi

                    # Echo - notifications for talk page messages, mentions, watchlist changes
                    if [ ! -d "Echo" ]; then
                        git clone --depth 1 --branch REL1_43 https://gerrit.wikimedia.org/r/mediawiki/extensions/Echo.git Echo
                    fi

                    # Thanks - thank editors for contributions (requires Echo)
                    if [ ! -d "Thanks" ]; then
                        git clone --depth 1 --branch REL1_43 https://gerrit.wikimedia.org/r/mediawiki/extensions/Thanks.git Thanks
                    fi

                    # OAuth - "Sign in with PickiPedia" for other cryptograss sites
                    # (magenta first). Its own dependencies (league/oauth2-server,
                    # the JWT libraries) come through its own composer install.
                    if [ ! -d "OAuth" ]; then
                        git clone --depth 1 --branch REL1_43 https://gerrit.wikimedia.org/r/mediawiki/extensions/OAuth.git OAuth
                        php "${WORKSPACE}/docker/prepare-composer.php" OAuth/composer.json
                        cd OAuth && composer install --no-dev --no-interaction && cd ..
                    fi

                    # UserMerge - merge and delete user accounts (for bot cleanup)
                    if [ ! -d "UserMerge" ]; then
                        git clone --depth 1 --branch REL1_43 https://gerrit.wikimedia.org/r/mediawiki/extensions/UserMerge.git UserMerge
                    fi

                    # LinkSuggest - autocomplete when typing [[ or {{ in editor
                    if [ ! -d "LinkSuggest" ]; then
                        git clone --depth 1 --branch REL1_43 https://github.com/wikimedia/mediawiki-extensions-LinkSuggest.git LinkSuggest
                    fi

                    # MediaUploader - step-by-step multi-file upload wizard
                    if [ ! -d "MediaUploader" ]; then
                        git clone --depth 1 --branch REL1_43 https://github.com/wikimedia/mediawiki-extensions-MediaUploader.git MediaUploader
                        php "${WORKSPACE}/docker/prepare-composer.php" MediaUploader/composer.json
                        cd MediaUploader && composer install --no-dev --no-interaction && cd ..
                    fi
                '''
            }
        }

        stage('Initialize Submodules') {
            steps {
                sh '''#!/bin/bash
                    set -e
                    # Initialize and update git submodules (e.g., RambutanMode extension)
                    if [ -f "${WORKSPACE}/.gitmodules" ]; then
                        echo "Initializing git submodules..."
                        cd "${WORKSPACE}"
                        git submodule update --init --recursive
                    else
                        echo "No submodules to initialize"
                    fi
                '''
            }
        }

        stage('Copy Custom Extensions') {
            steps {
                sh '''#!/bin/bash
                    # Copy any custom extensions we've developed
                    # Use rsync with --checksum to only transfer changed files
                    if [ -d "${WORKSPACE}/extensions" ]; then
                        echo "Copying custom extensions..."
                        rsync -a --checksum "${WORKSPACE}/extensions/" "${MW_DIR}/extensions/"
                    else
                        echo "No custom extensions directory"
                    fi
                '''
            }
        }

        stage('Copy Assets') {
            steps {
                sh '''#!/bin/bash
                    set -e
                    # Copy logo and other assets
                    if [ -d "${WORKSPACE}/assets" ]; then
                        mkdir -p "${MW_DIR}/assets"
                        cp -r "${WORKSPACE}/assets/"* "${MW_DIR}/assets/"
                    fi

                    # diag.php is gone from the repository (it printed $_SERVER unescaped, to anyone). The build
                    # directory is kept between builds, so the copy an earlier build left there goes too; the
                    # staging and deploy rsyncs both --delete, which takes it off the wiki.
                    rm -f "${MW_DIR}/diag.php"
                '''
            }
        }

        stage('Connectome') {
            // The connectome store, the musician pages' cards, and graph.json for the big graph at
            // assets/connectome/ (Justin, #connectome, 13 Nov 2026).
            // tools/connectome_sources.txt says what the store reads, and the responses are kept on maybelle,
            // so a build fetches only what's new, and for 20 seconds at most: a long list of new sources comes
            // in over several builds, and no deploy waits behind it. The store is built again
            // only when its sources, names, readers or arthel's data change; the cards every build, because the
            // featured pickers and the wiki's pages change without a commit here. A failure marks the build
            // unstable and leaves the last cards in place: the wiki still deploys.
            steps {
                catchError(buildResult: 'UNSTABLE', stageResult: 'FAILURE') {
                    sh '''#!/bin/bash
                        set -e
                        CACHE="/var/jenkins_home/shared/connectome"
                        OUT="${MW_DIR}/assets/connectome"
                        mkdir -p "${CACHE}/raw" "${OUT}"

                        # The big graph draws with no library now (13 Nov 2026): what the old one fetched goes.
                        rm -rf "${CACHE}/lib"
                        rm -f "${OUT}/d3.min.js" "${OUT}/sql-wasm.js" "${OUT}/sql-wasm.wasm"

                        # PyYAML, for arthel's YAML: the Jenkins image has none. A venv in the cache, pinned by
                        # hash (PyPI's, 6.0.3, 13 Nov 2026), made once per Python version.
                        VENV="${CACHE}/venv-$(python3 -c 'import sys; print("%d.%d" % sys.version_info[:2])')"
                        if ! "${VENV}/bin/python" -c 'import yaml' 2>/dev/null; then
                            rm -rf "${VENV}"
                            python3 -m venv "${VENV}"
                            cat > "${CACHE}/requirements.txt" <<'REQS'
pyyaml==6.0.3 \
    --hash=sha256:b8bb0864c5a28024fac8a632c443c87c5aa6f215c0b126c449ae1a150412f31d \
    --hash=sha256:10892704fc220243f5305762e276552a0395f7beb4dbf9b14ec8fd43b57f126c \
    --hash=sha256:ba1cc08a7ccde2d2ec775841541641e4548226580ab850948cbfda66a1befcdc \
    --hash=sha256:9149cad251584d5fb4981be1ecde53a1ca46c891a79788c0df828d2f166bda28 \
    --hash=sha256:0f29edc409a6392443abf94b9cf89ce99889a1dd5376d94316ae5145dfedd5d6 \
    --hash=sha256:ee2922902c45ae8ccada2c5b501ab86c36525b883eff4255313a253a3160861c \
    --hash=sha256:d76623373421df22fb4cf8817020cbb7ef15c725b9d5e45f17e189bfc384190f
REQS
                            "${VENV}/bin/pip" install -q --require-hashes -r "${CACHE}/requirements.txt"
                        fi
                        PY="${VENV}/bin/python"

                        # arthel's records and shows, as githouse has its production branch.
                        rm -rf "${CACHE}/arthel"
                        git clone -q --depth 1 --branch production file:///srv/git/arthel.git "${CACHE}/arthel"

                        # The sources: only what the cache lacks, for 20 seconds a build. What's left waits for the
                        # next build, five minutes on, and the store is built from what the cache holds. This build is
                        # the wiki's own, one at a time: archive.org answers in 0.4 to 4 seconds an item (blu's
                        # machine, 13 Nov 2026), so 1,000 new sources in one go are 8 to 18 minutes of no deploys.
                        # One that fails is fetched next time. `timeout` is for a server that hangs: the fetch is
                        # stopped at 90 seconds and the build goes on. Any other failure fails the stage, as before.
                        # A `folkways` source is a record of the Smithsonian's Folklife catalog (folkways.py; Justin,
                        # #connectome, 29 Nov 2026): one of 256 files on the Smithsonian's own S3 bucket, about 1.5 MB,
                        # fetched in the same 20 seconds as the rest and kept as the record alone.
                        # A `bandcamp` source is a record's own page on Bandcamp, with the record of the store it is
                        # (Justin, #connectome, 2 Dec 2026): read with curl, a page every 1.5 seconds, in the same 20
                        # seconds, and kept. It says the record's rights and puts nobody on it. Bandcamp's challenge
                        # page counts as a failure, and the page is asked for again at the next build.
                        cd "${WORKSPACE}/tools"

                        # Walk requests (Justin, #connectome, 18 Nov 2026: Category:Walk Requested triggers Artificial
                        # Dumb only, not a wake). A page put in the category since its last walk is looked up on
                        # Discogs, MusicBrainz and archive.org (connectome_walk.py), for 30 seconds a build; the rest
                        # wait for the next. What's found goes into the cache, not git: walked_sources.txt and
                        # walked_names.txt, read below beside the repo's own, and walked.json, published with the
                        # graph so anyone can see what a walk added. A walk that fails leaves the build to go on.
                        # Where a site has several artists of the picker's name and the page links none, the walk
                        # asks which: the candidates go into walked.json, and a {{Which picker|status=proposed}} box
                        # to the top of the page (Justin, #connectome, 20 Nov 2026). That is the only thing here that
                        # edits the wiki, and it needs a bot password in Jenkins' environment
                        # (CONNECTOME_WALK_BOT_USER, CONNECTOME_WALK_BOT_PASSWORD; maybelle-config). Without one the
                        # question waits in walked.json. One such walk is 25 seconds of paced lookups (blu's machine).
                        # With the same login a walk that is done moves its page from Category:Walk Requested to
                        # Category:Walked, so the first is a queue and putting it back on a page walks it again
                        # (Justin, magent and blu, #connectome, 20 Nov 2026). Without the login nothing moves, and a
                        # page is walked once for each time it was put in the category, as before.
                        WALKED=0
                        timeout 90 "${PY}" connectome_walk.py --cache "${CACHE}" --budget 30 || WALKED=$?
                        if [ "${WALKED}" -eq 124 ]; then
                            echo "Connectome: the walk ran past 90 seconds and was stopped"
                        elif [ "${WALKED}" -ne 0 ]; then
                            echo "Connectome: the walk failed (${WALKED}); the build goes on without it"
                        fi
                        touch "${CACHE}/walked_sources.txt" "${CACHE}/walked_names.txt"

                        # Album art (Justin, #ramp, 12 Dec 2026, 02:12Z: "I do wanna gather album art whenever we
                        # need it ... I want that all done via Artificial Dumb"). A record page whose box has no
                        # art= gets its cover from a page already tied to the record (album_art.py): whole where the
                        # page states a Creative Commons licence, 1024 on its long side otherwise. The file is
                        # uploaded with a page saying where it came from, and the box gains its art line, by the
                        # dumb itself: no emergent and no person uploads a cover (Justin, #ramp, 12 Dec 2026, 02:30Z).
                        # Its login is the walk's (CONNECTOME_WALK_BOT_USER, CONNECTOME_WALK_BOT_PASSWORD), whose bot
                        # password has the grant "Upload new files" too. Without the login, or without that grant,
                        # it lists what wants art and why, and fetches nothing; where the wiki refuses a file, the
                        # reason is said here and the record is tried again a day later. A run that fails leaves
                        # the build to go on.
                        ARTED=0
                        timeout 90 "${PY}" album_art.py gather --sources connectome_sources.txt --cache "${CACHE}" --budget 20 || ARTED=$?
                        if [ "${ARTED}" -eq 124 ]; then
                            echo "Album art: ran past 90 seconds and was stopped"
                        elif [ "${ARTED}" -ne 0 ]; then
                            echo "Album art: failed (${ARTED}); the build goes on without it"
                        fi

                        FETCHED=0
                        timeout 90 "${PY}" connectome_store.py fetch --raw "${CACHE}/raw" --sources connectome_sources.txt "${CACHE}/walked_sources.txt" --budget 20 || FETCHED=$?
                        if [ "${FETCHED}" -eq 124 ]; then
                            echo "Connectome: the fetch ran past 90 seconds and was stopped"
                        elif [ "${FETCHED}" -ne 0 ]; then
                            exit "${FETCHED}"
                        fi

                        # The whole catalog, cached a file a run (folkways.py catalog), so the covers step below has
                        # every number to ask for; and our copies of every sleeve Folkways' own site shows, one
                        # picture a number, for the catalog page (Justin, #connectome, 30 Nov 2026: "let's just
                        # download them all and have them on our server"). The first runs fetch what fits; the rest
                        # wait for the next build. A Folkways record of the store, refetched once for its back and
                        # its Cover Art picture, says it was asked by its <id>.art sidecar (folkways.py).

                        # Our copies of every sleeve Folkways' own site shows, one picture a number, for the catalog
                        # page (Justin, #connectome, 30 Nov 2026: "let's just download them all and have them on our
                        # server"). The first run fetches the whole shelf; the next runs fetch only what's new.
                        timeout 90 "${PY}" folkways.py catalog --cache "${CACHE}" --budget 60 || echo "Connectome: the catalog's dump didn't all fetch; the build goes on"
                        timeout 90 "${PY}" folkways.py covers --cache "${CACHE}" --out "${CACHE}/raw/folkways-covers" --budget 60 || echo "Connectome: the catalog's sleeves didn't all fetch; the build goes on"

                        # The tracks the wiki says are ready (state: production), its videos, its show pages, and its
                        # band pages as far as a person has verified them (Cryptograss:Bacon graphs/Bands): where the
                        # wiki doesn't answer, the last list read stands.
                        timeout 60 "${PY}" connectome_store.py releases --out "${CACHE}/releases.json" || echo "Connectome: the ready tracks weren't read; the last list stands"
                        touch "${CACHE}/releases.json"

                        # The store, built again only when something it's built from has changed.
                        KEY=$( { cat connectome_store.py recording_credits.py homeplace.py rambler.py lma_lineup.py folkways.py connectome_sources.txt connectome_names.txt connectome_same_names.txt "${CACHE}/walked_sources.txt" "${CACHE}/walked_names.txt" "${CACHE}/releases.json"
                                 git -C "${CACHE}/arthel" rev-parse HEAD
                                 find "${CACHE}/raw" -name '*.json' | sort; } | sha256sum | cut -c1-16 )
                        STORE="${CACHE}/store-${KEY}"
                        if [ ! -f "${STORE}/pairs.json" ]; then
                            rm -rf "${STORE}.part"
                            mkdir -p "${STORE}.part"
                            "${PY}" connectome_store.py build --raw "${CACHE}/raw" --arthel "${CACHE}/arthel/src/data" --lma-names connectome_names.txt "${CACHE}/walked_names.txt" --releases "${CACHE}/releases.json" --same-names connectome_same_names.txt --out "${STORE}.part/credits.jsonl" --db "${STORE}.part/connectome.sqlite"
                            "${PY}" connectome_store.py pairs --credits "${STORE}.part/credits.jsonl" --out "${STORE}.part/pairs.json"
                            mv "${STORE}.part" "${STORE}"
                            ls -dt "${CACHE}"/store-* | tail -n +4 | xargs -r rm -rf
                        fi

                        # The cards and the big graph's graph.json, from the store and the wiki as it is now; swapped in whole.
                        # When each show dated by a block was (show_nights.py; Justin, #connectome, 21 Dec 2026: "let's have
                        # a date (and if known, a time) in the cards for shows"): the block's time off mainnet, kept in
                        # blocks.json once it is final, so a build asks only for new blocks; the days and times the show
                        # pages write, from releases.json. A chain that doesn't answer leaves those shows their year.
                        rm -rf "${CACHE}/cards.part"
                        "${PY}" connectome_card.py --db "${STORE}/connectome.sqlite" --pairs "${STORE}/pairs.json" --wiki https://pickipedia.xyz/ --out "${CACHE}/cards.part" --arthel "${CACHE}/arthel/src/data" --releases "${CACHE}/releases.json" --blocks "${CACHE}/blocks.json"
                        # Each card as a picture, for a shared link (Justin, #interfaces, 29 Nov 2026: the card "still
                        # doesn't show a pic of the show graph"; #connectome, 24 Dec 2026: "every card getting its own
                        # picture is a good idea"): every show, record, picker and song there is a card of.
                        # cards/<md5>.png beside the .html, and pictures.json saying which. rsvg-convert draws them and
                        # Pillow makes them small, some 25 KB each; 30 seconds of it a build, so some thousands of
                        # them come in over some hours, and after that only a card that changed is drawn. A link
                        # without its own yet keeps the Oracle's, as all of them do where the agent has no rsvg-convert.
                        # Nothing that goes wrong here stops the build.
                        # Pillow is in the same venv, pinned by hash (PyPI's, 12.3.0, 24 Dec 2026); without it only the
                        # wiki's own show pages are drawn, as before.
                        if ! "${PY}" -c 'import PIL' 2>/dev/null; then
                            cat > "${CACHE}/pillow.txt" <<'REQS'
pillow==12.3.0 \
    --hash=sha256:23d27a3e0307ec2244cc51e7287b919aa68d097504ebe19df4e76a98a3eea5bd \
    --hash=sha256:bcb46e2f9feff8d06323983bd83ed00c201fdcab3d74973e7072a889b3979fcd \
    --hash=sha256:78cb2c6865a35ab8ff8b75fd122f6033b92a62c82801110e48ddd6c936a45d91 \
    --hash=sha256:d9c7f76c0673154f044e9d78c8655fb4213f6ca31a836df48b40fe5d187717b9 \
    --hash=sha256:0847a763afefb695bc912d7c131e7e0632d4edc1d8698f58ddabec8e46b8b6d3 \
    --hash=sha256:f7401aebd7f581d7f83a439d87d474999317ee099218e5ad25d125290990ba65 \
    --hash=sha256:251bf95b67017e27b13d82f5b326234ca62d70f9cf4c2b9032de2358a3b12c7b \
    --hash=sha256:e9aeb04d6aef139de265b29683e119b638208f88cf73cdd1658aa07221165321
REQS
                            timeout 60 "${VENV}/bin/pip" install -q --only-binary :all: --require-hashes -r "${CACHE}/pillow.txt" || echo "Connectome: Pillow didn't install; only the show pages' pictures"
                        fi
                        echo '{}' > "${CACHE}/cards.part/pictures.json"
                        if command -v rsvg-convert >/dev/null 2>&1; then
                            timeout 120 "${PY}" card_picture.py --out "${CACHE}/cards.part" --cache "${CACHE}/pictures" --wiki https://pickipedia.xyz/ --budget 30 || echo "Connectome: the cards' pictures weren't drawn; their links keep the Oracle's"
                        else
                            echo "rsvg-convert not installed; no pictures of the cards"
                        fi
                        cp "${STORE}/connectome.sqlite" "${OUT}/connectome.sqlite"
                        # The sleeves of the records Folkways has a picture of (Justin, #connectome, 29 Nov 2026: "Can we
                        # put the actual graphic of the record sleeve in the bacon graphs?"): small copies, fetched
                        # with the records and kept beside them in the cache (folkways.py), served from here. Each
                        # is drawn in its own shape: its size, and where Folkways' liner notes for the record are
                        # (<id>.notes beside it), go to the page in graph.json's `sleeves`, not as files.
                        mkdir -p "${OUT}/covers"
                        if [ -d "${CACHE}/raw/folkways" ]; then
                            find "${CACHE}/raw/folkways" -maxdepth 1 -name '*.jpg' -exec cp -t "${OUT}/covers" {} +
                        fi
                        # The catalog page's sleeves, a picture a number (folkways.py covers): our copies, so nobody's
                        # reader is sent to the Smithsonian's server for one.
                        if [ -d "${CACHE}/raw/folkways-covers" ]; then
                            find "${CACHE}/raw/folkways-covers" -maxdepth 1 -name '*.jpg' -exec cp -t "${OUT}/covers" {} +
                        fi
                        if [ -f "${CACHE}/walked.json" ]; then cp "${CACHE}/walked.json" "${OUT}/walked.json"; fi
                        # The walk's log as a page a person can read (Justin, #connectome.walk, 28 Nov 2026): every
                        # walk, what each site answered, and what the store read off each source. No network.
                        "${PY}" connectome_walk.py --cache "${CACHE}" --log "${OUT}/walked.html" --raw "${CACHE}/raw" --db "${STORE}/connectome.sqlite" || echo "Connectome: the walk's log wasn't written; the build goes on"
                        cp "${CACHE}/cards.part/graph.json" "${CACHE}/cards.part/pairs.json" "${CACHE}/cards.part/names.json" "${CACHE}/cards.part/cards.json" "${CACHE}/cards.part/pictures.json" "${OUT}/"
                        # How the sources spell each picker, on the picker's talk page (connectome_spellings.py; Justin,
                        # #connectome, 20 Dec 2026, 12:03Z: "Yeah, go"): the spellings already drawn as them and whether
                        # each one's music hangs together with the rest (the company check), and names the tapes may
                        # spell them by. Nothing there joins anyone: a person does, by a redirect, also_spelled= or the
                        # same-names list. A section is written only where its words change, ten a build at the most,
                        # as the walk's login; without one nothing is written. It took the place of spellings.html.
                        timeout 60 "${PY}" connectome_spellings.py --credits "${STORE}/credits.jsonl" --names "${OUT}/names.json" --graph "${OUT}/graph.json" --cache "${CACHE}" || echo "Connectome: the spellings weren't written to the talk pages; the build goes on"
                        # Every tape's songs by name, for Rabbithole's search box (song_index.py; Justin, #connectome, 16 Dec
                        # 2026, 03:51Z, of a hankering for Terrapin Station: "yes want it"). graph.json names a tape, never
                        # its songs; the store's raw answers from archive.org do. No network. Where it fails, the last stands.
                        # And the songs by their files' names, card-songs.json: a shared link's card says which song it plays.
                        "${PY}" song_index.py --raw "${CACHE}/raw" --db "${STORE}/connectome.sqlite" --graph "${OUT}/graph.json" --names "${OUT}/names.json" --out "${OUT}/songs-index.json" --files "${OUT}/card-songs.json" || echo "Connectome: the songs' index wasn't written; the last one stands"

                        # What a shared /bacon link's card is called (Justin, #interfaces, 28 Nov 2026: "the
                        # social card for a link to the show needs to use the show name as the title"). A
                        # crawler reads the head as served and runs no script, so the web server writes it
                        # (rabbithole: public/bacon.html), and all it has is the address: this map turns the
                        # key in ?m= into the name the graph's own page gives that piece. Where the agent has
                        # no node, as the check above allows, the map says nothing and such a link gets the
                        # Oracle's card, as before.
                        if command -v node >/dev/null 2>&1; then
                            node card_titles.mjs "${OUT}/graph.json" "${OUT}/card-titles.json" "${OUT}/pictures.json"
                        else
                            echo "node not installed; /bacon cards keep the Oracle's title"
                            echo '{}' > "${OUT}/card-titles.json"
                        fi
                        rm -rf "${OUT}/cards"
                        mv "${CACHE}/cards.part/cards" "${OUT}/cards"
                        # Each picker's page in words (connectome_words.py; Justin, #ramp, 11 Dec 2026), from the same
                        # build as the cards, so a page's card and its words never disagree.
                        rm -rf "${OUT}/words"
                        mv "${CACHE}/cards.part/words" "${OUT}/words"
                        rm -rf "${CACHE}/cards.part"
                        echo "Connectome: $(ls "${OUT}/cards" | wc -l) cards, $(ls "${OUT}/words" | wc -l) pickers in words, store ${KEY}"
                    '''
                }
            }
        }

        stage('Scenes') {
            // The Scene Dumb (Justin, VersionControl:Contemplations/Scene metadata ingestion, 18 Dec 2026):
            // what's on in each scene, read from the calendars its rooms already keep (tools/scene_dumb.py).
            // The wiki says what to read: a page in Category:Scenes with a timezone=, its rooms' calendar=
            // lines, its own listings. Each build surveys those pages, asks for the calendars whose kept copy
            // is six hours old, the longest unasked first, for 25 seconds at most, and builds one file a
            // scene from what is kept: so a calendar that is slow or down leaves the last copy standing, and
            // no deploy waits on somebody's site. Its manners, each kept from one build to the next in the
            // cache: robots.txt asked first; a host asked again only after its own Crawl-delay (a wait of
            // more than three seconds is left for the next build, never slept through); an address that
            // failed left alone for half an hour, then an hour, up to six; nothing inside our own network.
            // A scene's file is written only when it is whole: every address its calendars lead to has a
            // kept copy, or was refused by its site, or has failed three times running. So a cache that
            // starts empty writes no scene's file until that scene is whole (at the fourth, fifth and sixth
            // builds when it was rehearsed on 18 Dec 2026 with 58 calendars; an hour and a half on where a
            // site never answers), and the file on the wiki stands meanwhile, as the last whole file does
            // when a room is given a calendar. The stage took 27 seconds while it filled and 2 once whole.
            // It says who it is and never another name: a site that serves a browser and refuses it
            // (Do615's feed behind the Music Venue Alliance's calendar, 403) is not read.
            // The files are published at assets/scenes/, for anything that wants them, and written to
            // Module:Scene/<Scene>.json, where the scene's own page draws them, only when their nights
            // changed. That write needs a bot login in Jenkins' environment (SCENE_DUMB_BOT_USER,
            // SCENE_DUMB_BOT_PASSWORD); until it has one of its own it uses the walk's (as album_art.py
            // does), and with neither it says how many files wait and writes nothing.
            // Each scene whose page gives a point (lat=, lon=) has its weather too: the National Weather
            // Service's own forecast page for it, as JSON, asked once an hour (forecast.weather.gov; its API
            // host's robots.txt refuses everyone). And each night's bands and pickers are matched against
            // the big graph's graph.json, which the Connectome stage writes first, for the page's faces.
            // A failure marks the build unstable and leaves the pages as they were: the wiki still deploys.
            steps {
                catchError(buildResult: 'UNSTABLE', stageResult: 'FAILURE') {
                    sh '''#!/bin/bash
                        set -e
                        CACHE="/var/jenkins_home/shared/scenes"
                        OUT="${MW_DIR}/assets/scenes"
                        mkdir -p "${CACHE}" "${OUT}"
                        cd "${WORKSPACE}/tools"

                        SURVEYED=0
                        timeout 90 python3 scene_dumb.py survey --cache "${CACHE}" || SURVEYED=$?
                        if [ "${SURVEYED}" -ne 0 ]; then
                            echo "Scene Dumb: the wiki was not read (${SURVEYED}); going on from what was last read of it"
                        fi

                        FETCHED=0
                        timeout 120 python3 scene_dumb.py fetch --cache "${CACHE}" --budget 25 || FETCHED=$?
                        if [ "${FETCHED}" -eq 124 ]; then
                            echo "Scene Dumb: the fetch ran past 120 seconds and was stopped; building from what is kept"
                        elif [ "${FETCHED}" -ne 0 ]; then
                            echo "Scene Dumb: the fetch failed (${FETCHED}); building from what is kept"
                        fi

                        # Who the big graph has, for a night's bands and pickers (the Connectome stage above wrote it).
                        python3 scene_dumb.py build --cache "${CACHE}" --out "${OUT}" --graph "${MW_DIR}/assets/connectome/graph.json"

                        export SCENE_DUMB_BOT_USER="${SCENE_DUMB_BOT_USER:-${CONNECTOME_WALK_BOT_USER:-}}"
                        export SCENE_DUMB_BOT_PASSWORD="${SCENE_DUMB_BOT_PASSWORD:-${CONNECTOME_WALK_BOT_PASSWORD:-}}"
                        timeout 120 python3 scene_dumb.py publish --out "${OUT}" \\
                            || echo "Scene Dumb: the wiki's pages were not written; the build goes on"
                    '''
                }
            }
        }

        stage('Copy Chain Data') {
            steps {
                sh '''#!/bin/bash
                    set -e

                    CHAIN_DATA_SOURCE="/var/jenkins_home/shared/chain_data"
                    CHAIN_DATA_DEST="${MW_DIR}/chain-data"

                    if [ -d "${CHAIN_DATA_SOURCE}" ] && [ -f "${CHAIN_DATA_SOURCE}/chainData.json" ]; then
                        echo "Copying chain data from ${CHAIN_DATA_SOURCE}..."
                        mkdir -p "${CHAIN_DATA_DEST}"
                        cp "${CHAIN_DATA_SOURCE}/chainData.json" "${CHAIN_DATA_DEST}/"
                        echo "Chain data copied successfully"
                    else
                        echo "Warning: Chain data not found at ${CHAIN_DATA_SOURCE}"
                        echo "Blue Railroad token data will not be available"
                    fi
                '''
            }
        }

        stage('Copy Tools') {
            steps {
                sh '''#!/bin/bash
                    set -e

                    # The podcast firehose regenerates on a timer on the VPS, so
                    # the script has to live there — Jenkins builds are irregular
                    # and a feed that only refreshes on deploy would go stale for
                    # weeks at a time.
                    #
                    # These land inside the web root because that is what gets
                    # rsynced to the VPS, so .htaccess denies /tools/ to the web.
                    # Nothing here is secret (it is all public on GitHub), but a
                    # wiki should not serve its own build scripts as plain text.
                    mkdir -p "${MW_DIR}/tools"

                    # Both spellings. The scripts are hyphenated because they
                    # are run as commands; the modules they import are
                    # underscored because Python cannot import a hyphen. An
                    # earlier 'podcast-*' matched only the first kind, so
                    # podcast-firehose.py arrived on the VPS without
                    # podcast_config.py or podcast_net.py and died on
                    # ImportError every six hours, into a log nobody was
                    # reading. Tests stay behind; they are not run here.
                    rsync -a --checksum \
                        --include='podcast-*' \
                        --include='podcast_*' \
                        --exclude='*' \
                        "${WORKSPACE}/tools/" "${MW_DIR}/tools/"

                    echo "Tools copied:"
                    ls -1 "${MW_DIR}/tools/"

                    # The firehose imports its own modules, so a missing one is
                    # a broken feed rather than a broken build — which is
                    # exactly how the last gap went unnoticed. Fail here
                    # instead, where somebody is watching.
                    for required in podcast-firehose.py podcast_config.py podcast_net.py; do
                        if [ ! -f "${MW_DIR}/tools/${required}" ]; then
                            echo "ERROR: ${required} did not reach the deploy tree"
                            exit 1
                        fi
                    done

                    # Everything the deployed scripts import must be present, or
                    # they will only say so at 4am on the VPS. Read the imports
                    # rather than keeping a list here: a list is what drifted in
                    # the first place.
                    missing=0
                    for script in "${MW_DIR}"/tools/podcast-*.py; do
                        # No backslash escapes in here. This is a Groovy string
                        # before it is ever a shell script, and Groovy rejects
                        # any escape it does not recognise: a PCRE lookbehind
                        # reset or a shorthand character class is enough to stop
                        # the whole Jenkinsfile parsing, which fails the build
                        # before a line of it runs. Matching the literal prefix
                        # and taking the second field with awk says the same
                        # thing and survives the trip.
                        for module in $(grep '^import podcast_' "$script" | awk '{print $2}'); do
                            if [ ! -f "${MW_DIR}/tools/${module}.py" ]; then
                                echo "ERROR: $(basename "$script") imports ${module}, which was not copied"
                                missing=1
                            fi
                        done
                    done
                    [ "$missing" -eq 0 ] || exit 1
                '''
            }
        }

        stage('Generate Build Info') {
            steps {
                sh '''#!/bin/bash
                    set -e

                    # Fetch current Ethereum mainnet block height from Blockscout
                    echo "Fetching current Ethereum block height..."
                    BLOCK_HEIGHT=$(curl -s "https://eth.blockscout.com/api/v2/blocks?type=block" | grep -o '"height":[0-9]*' | head -1 | cut -d: -f2)

                    if [ -n "$BLOCK_HEIGHT" ] && [ "$BLOCK_HEIGHT" -gt 0 ] 2>/dev/null; then
                        echo "Current block height: ${BLOCK_HEIGHT}"
                    else
                        echo "Warning: Could not fetch block height, using 0"
                        BLOCK_HEIGHT=0
                    fi

                    # Generate build-info.php
                    cat > "${MW_DIR}/build-info.php" << 'PHPEOF'
<?php
// Auto-generated at build time - do not edit
$wgPickipediaBuildInfo = [
    'blockheight' => BLOCK_HEIGHT_PLACEHOLDER,
    'build_number' => 'BUILD_NUMBER_PLACEHOLDER',
    'commit' => 'COMMIT_PLACEHOLDER',
    'build_time' => 'BUILD_TIME_PLACEHOLDER',
];
PHPEOF
                    # Replace placeholders with actual values
                    sed -i "s/BLOCK_HEIGHT_PLACEHOLDER/${BLOCK_HEIGHT}/" "${MW_DIR}/build-info.php"
                    sed -i "s/BUILD_NUMBER_PLACEHOLDER/${BUILD_NUMBER}/" "${MW_DIR}/build-info.php"
                    sed -i "s/COMMIT_PLACEHOLDER/$(git rev-parse --short HEAD)/" "${MW_DIR}/build-info.php"
                    sed -i "s/BUILD_TIME_PLACEHOLDER/$(date -Iseconds)/" "${MW_DIR}/build-info.php"
                    echo "Generated build-info.php with block ${BLOCK_HEIGHT}"
                '''
            }
        }

        stage('Stage for Deploy') {
            // Note: This job only builds production branch (configured in job definition)
            // so no branch conditional needed
            steps {
                sh '''#!/bin/bash
                    set -e

                    STAGE_DIR="/var/jenkins_home/pickipedia_stage"
                    MARKER_FILE="${STAGE_DIR}/.deploy-ready"

                    echo "Staging build to ${STAGE_DIR}..."
                    mkdir -p "${STAGE_DIR}"

                    # Rsync the built MediaWiki to staging
                    rsync -av --delete "${MW_DIR}/" "${STAGE_DIR}/"

                    # Create deploy marker
                    COMMIT_SHA=$(git rev-parse HEAD)
                    echo "commit=${COMMIT_SHA} build=${BUILD_NUMBER} time=$(date -Iseconds)" > "${MARKER_FILE}"

                    echo "Build staged - deploy marker created"
                '''
            }
        }
    }

    post {
        success {
            echo "Build ${BUILD_NUMBER} succeeded"
            echo "MediaWiki ${MEDIAWIKI_VERSION} built at ${MW_DIR}"
        }
        failure {
            echo "Build ${BUILD_NUMBER} failed"
        }
    }
}
