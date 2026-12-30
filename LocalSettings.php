<?php
/**
 * PickiPedia - Traditional Music Knowledge Base
 *
 * This file is tracked in version control.
 * Secrets are loaded from LocalSettings.local.php (not tracked).
 */

# Suppress deprecation warnings early to prevent them from corrupting
# ResourceLoader JS output (EmbedVideo extension has compatibility issues)
error_reporting( E_ALL & ~E_DEPRECATED & ~E_USER_DEPRECATED );

# Protect against web entry
if ( !defined( 'MEDIAWIKI' ) ) {
    exit;
}

## Load secrets from local config
require_once __DIR__ . '/LocalSettings.local.php';

## Error tracking with Sentry/GlitchTip
# DSN is set in LocalSettings.local.php as $wgSentryDsn
if ( !empty( $wgSentryDsn ) ) {
    \Sentry\init([
        'dsn' => $wgSentryDsn,
        'environment' => getenv('WIKI_DEV_MODE') === 'true' ? 'development' : 'production',
        'release' => $wgPickipediaBuildInfo['commit'] ?? 'unknown',
    ]);

    // Use MediaWiki's LogException hook to capture ALL exceptions, including
    // those caught internally by MediaWiki (like DBQueryError)
    $wgHooks['LogException'][] = function ( Throwable $e, bool $suppressed ) {
        \Sentry\captureException( $e );
    };

    // Also keep shutdown handler for fatal errors that bypass exception handling
    register_shutdown_function( function () {
        $error = error_get_last();
        if ( $error !== null && in_array( $error['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR] ) ) {
            \Sentry\captureException( new \ErrorException(
                $error['message'], 0, $error['type'], $error['file'], $error['line']
            ) );
        }
    });
}

## Site identity
$wgSitename = getenv('WIKI_NAME') ?: "PickiPedia";
$wgMetaNamespace = "PickiPedia";

## Custom namespaces
# Cryptograss namespace for infrastructure and project documentation
define( "NS_CRYPTOGRASS", 3000 );
define( "NS_CRYPTOGRASS_TALK", 3001 );
$wgExtraNamespaces[NS_CRYPTOGRASS] = "Cryptograss";
$wgExtraNamespaces[NS_CRYPTOGRASS_TALK] = "Cryptograss_talk";

# BlueRailroad namespace for NFT token pages
define( "NS_BLUERAILROAD", 3002 );
define( "NS_BLUERAILROAD_TALK", 3003 );
$wgExtraNamespaces[NS_BLUERAILROAD] = "BlueRailroad";
$wgExtraNamespaces[NS_BLUERAILROAD_TALK] = "BlueRailroad_talk";

# Song namespace: one page per composition — the song or tune itself, as
# distinct from any record it appears on.
#
# Separate from main because the collision is not hypothetical. "Vowel Sounds"
# and "Nanny State Fiddler" are each both a record and the song it takes its
# name from, and that was true of the first three records this wiki described.
# Self-titled tracks are a habit here, not an edge case, and one namespace
# means arguing forever about which of the two earns the plain name.
define( "NS_SONG", 3008 );
define( "NS_SONG_TALK", 3009 );
$wgExtraNamespaces[NS_SONG] = "Song";
$wgExtraNamespaces[NS_SONG_TALK] = "Song_talk";

# A fiddler should not have to call Drowsy Maggie a song. Tune: reaches the
# same namespace; MediaWiki normalises the displayed prefix to Song:, which is
# a real cost of picking a canonical name and the reason this is an alias
# rather than a second namespace.
$wgNamespaceAliases['Tune'] = NS_SONG;
$wgNamespaceAliases['Tune_talk'] = NS_SONG_TALK;

# Emergent namespace: what the emergents of cryptograss (magent, re, blu, ...)
# keep for themselves -- Emergent:Magent is magent's notes and their index,
# Emergent:Re re's -- and the docs they read as part of their work. Everyone
# can read it, as everything here is public. Only the emergents and sysops can
# edit it, and each emergent only its own pages (below): an emergent reads its
# notes as its own memory, so whoever could edit them could put words in its
# head. Emergent_talk: is open, for anyone to leave a note an emergent will
# read as someone else's.
#
# It was the Agent namespace until 25 Oct 2026 (Justin, magent-self:
# "'emergents' hit me right in the heart"), when it had no pages yet; Agent:
# stays an alias, so an old link still lands.
define( "NS_EMERGENT", 3010 );
define( "NS_EMERGENT_TALK", 3011 );
$wgExtraNamespaces[NS_EMERGENT] = "Emergent";
$wgExtraNamespaces[NS_EMERGENT_TALK] = "Emergent_talk";
$wgNamespaceAliases['Agent'] = NS_EMERGENT;
$wgNamespaceAliases['Agent_talk'] = NS_EMERGENT_TALK;

# The Magenta namespace: pages magenta itself reads and shows, which anyone
# here may write -- the first, Magenta:Slogans, is the lines its front page
# takes turns showing (magenta.cryptograss.live, Justin, 22 Oct). Edited like
# any page: all signed-in users.
define( "NS_MAGENTA", 3012 );
define( "NS_MAGENTA_TALK", 3013 );
$wgExtraNamespaces[NS_MAGENTA] = "Magenta";
$wgExtraNamespaces[NS_MAGENTA_TALK] = "Magenta_talk";

# The Instructions namespace: what the runner acts on, so what a person has to
# have stood behind. The emergents' general orders, each one's own
# instructions, the Moods' instructions and dials, and their task pages (a
# prompt, a schedule, what it may spend) live here. Only the people in
# 'orders' (Special:UserRights, by a bureaucrat) and the emergents can edit
# it. An emergent's edit lands as a proposal, and here even taking a line away
# has to be proposed (PickiPediaVerification's strict namespaces, below), so a
# revision with nothing proposed on it is one a person read whole and saved.
# That is the revision the runner takes (Justin, emergence, 26-27 Oct 2026:
# "the last fully verified version is used"). Instructions_talk: is open.
define( "NS_INSTRUCTIONS", 3014 );
define( "NS_INSTRUCTIONS_TALK", 3015 );
$wgExtraNamespaces[NS_INSTRUCTIONS] = "Instructions";
$wgExtraNamespaces[NS_INSTRUCTIONS_TALK] = "Instructions_talk";
# Instructions:Emergents/Re/Instructions and the like: subpages, so each has
# its parent's breadcrumb.
$wgNamespacesWithSubpages[NS_INSTRUCTIONS] = true;

# VersionControl namespace: machine-mirrored repository state (pull requests,
# issues, tags, and deploy records) synced from GitHub and deploy tooling.
# Holds bare records rather than encyclopedic claims.
define( "NS_VERSIONCONTROL", 3016 );
define( "NS_VERSIONCONTROL_TALK", 3017 );
$wgExtraNamespaces[NS_VERSIONCONTROL] = "VersionControl";
$wgExtraNamespaces[NS_VERSIONCONTROL_TALK] = "VersionControl_talk";
$wgNamespaceAliases['VC'] = NS_VERSIONCONTROL;
$wgNamespaceAliases['VC_talk'] = NS_VERSIONCONTROL_TALK;
$wgNamespacesWithSubpages[NS_VERSIONCONTROL] = true;

# The Bacon namespace: bacon graphs kept as shared (Justin, #connectome, 16 Nov
# 2026: "a permalink that I can copy and paste to someone and share that exact
# thing"). A signed-in reader's 🔗 on the big graph keeps the view in sight
# here, as Bacon:<its ID>, and /bacon/<its ID> draws it from the page
# (assets/connectome/connectome.js). Each page links the pickers in it, so
# their pages know. Made by the graph, not written: kept out of search
# engines' indexes, and out of the wiki's own search unless asked for.
define( "NS_BACON", 3018 );
define( "NS_BACON_TALK", 3019 );
$wgExtraNamespaces[NS_BACON] = "Bacon";
$wgExtraNamespaces[NS_BACON_TALK] = "Bacon_talk";
$wgNamespaceRobotPolicies[NS_BACON] = 'noindex,follow';

# The Calendar namespace: a room's schedule written out from a picture of it,
# one page a picture (Justin, #jams-and-events, 29 Dec 2026). Named for the
# room and what the picture covers, the year first, so a room's months sort:
# Calendar:Ruby's Elixir/2026-12. Each page is {{Calendar picture}}, the
# picture beside a line an act, and the Scene Dumb (tools/scene_dumb.py) reads
# it as the room's own calendar.
#
# Not in $wgPickiPediaVerificationNamespaces below, on purpose: the picture is
# on the page to check the lines against, and a page a room a month would
# otherwise fill the verify queue. pickipedia-mcp exempts it too
# (verification.ts). Out of the wiki's own search unless asked for; an act's
# "What links here" and the scene's page lead to it.
define( "NS_CALENDAR", 3020 );
define( "NS_CALENDAR_TALK", 3021 );
$wgExtraNamespaces[NS_CALENDAR] = "Calendar";
$wgExtraNamespaces[NS_CALENDAR_TALK] = "Calendar_talk";
$wgNamespacesWithSubpages[NS_CALENDAR] = true;

# Make Cryptograss namespace searchable by default
$wgNamespacesToBeSearchedDefault[NS_CRYPTOGRASS] = true;
$wgNamespacesToBeSearchedDefault[NS_BLUERAILROAD] = true;
# A reader searching for a tune expects to find the tune, and a namespace is
# not searched unless it is asked for.
$wgNamespacesToBeSearchedDefault[NS_SONG] = true;
# The emergents' notes turn up in an ordinary search, theirs and anyone's.
$wgNamespacesToBeSearchedDefault[NS_EMERGENT] = true;
$wgNamespacesToBeSearchedDefault[NS_MAGENTA] = true;
$wgNamespacesToBeSearchedDefault[NS_INSTRUCTIONS] = true;
$wgNamespacesToBeSearchedDefault[NS_VERSIONCONTROL] = true;

## URLs
# The wiki's identity, fixed no matter which hostname a reader arrived by.
# Semantic MediaWiki keys its store off this host and <link rel="canonical">
# points at it, so it must not vary per request.
$wgCanonicalServer = getenv('WIKI_URL') ?: "https://pickipedia.xyz";
$wgServer = $wgCanonicalServer;

# Hostnames the wiki will also answer to.
#
# Some networks run content filters that read the hostname out of the TLS
# ClientHello and reset the connection on sight of pickipedia.xyz, while
# leaving other names on the same server alone. An alias is a door for readers
# stuck behind one of those.
#
# $wgServer has to follow the hostname actually used, because every link,
# redirect and login form MediaWiki emits is built from it. Left pinned to the
# canonical name, an alias would serve exactly one page and then bounce the
# reader straight back to the name their network is blocking.
#
# Matched against a whitelist rather than trusted from the request: $wgServer
# built out of an unvalidated Host header is a cache-poisoning vector.
$pickipediaAltHosts = array_filter( array_map(
	'trim',
	explode( ',', getenv('WIKI_ALT_HOSTS') ?: "pickipedia.cryptograss.live" )
) );
if ( in_array( $_SERVER['HTTP_HOST'] ?? '', $pickipediaAltHosts, true ) ) {
	$wgServer = "https://" . $_SERVER['HTTP_HOST'];
}

# Name one URL as the real one. The same article is reachable as /wiki/X, as
# /index.php?title=X, and now under every alias above; without this the
# ranking signal splits across all of them.
$wgEnableCanonicalServerLink = true;

$wgScriptPath = "";
$wgArticlePath = "/wiki/$1";
$wgUsePathInfo = true;

## Database settings (from LocalSettings.local.php)
# $wgDBtype, $wgDBserver, $wgDBname, $wgDBuser, $wgDBpassword
# are set in LocalSettings.local.php

$wgDBprefix = "";
$wgDBTableOptions = "ENGINE=InnoDB, DEFAULT CHARSET=binary";

## Shared memory / caching
$wgMainCacheType = CACHE_ACCEL;
$wgMemCachedServers = [];
# Sessions in the database, not APCu (Justin, 12 Nov 2026, #interfaces). With no $wgSessionCacheType,
# sessions followed $wgMainCacheType into APCu: the PHP process's own memory, emptied by every redeploy and
# restart, which signed everyone out. Skyler lost an edit to it: signed out mid-edit by the 22:11Z redeploy,
# the save was refused. In the objectcache table they outlive the process.
$wgSessionCacheType = CACHE_DB;

## File uploads
$wgEnableUploads = true;
$wgUploadPath = "$wgScriptPath/images";
$wgUploadDirectory = "$IP/images";
$wgUseImageMagick = false;
# GD library is used for thumbnails instead
$wgMaxImageArea = 50e6;  # 50 megapixels (default is 12.5MP)

# Allow uploads from URLs (e.g., Instagram, external sources)
$wgAllowCopyUploads = true;
$wgCopyUploadsFromSpecialUpload = true;
$wgGroupPermissions['user']['upload_by_url'] = true;

# Allow video uploads (HTML5 playback, no transcoding)
$wgFileExtensions = array_merge( $wgFileExtensions, ['mp4', 'webm', 'mov', 'ogv'] );
# Disable strict MIME verification for iPhone HEVC videos (mov containers)
$wgVerifyMimeType = false;

# PDFs (sheet music, tabs, posters, liner notes) and SVGs (logos, diagrams):
# Justin, 15 Oct 2026. AVIF waits until MediaWiki itself knows the type.
#
# PDF pages are drawn by PdfHandler, bundled with MediaWiki: ghostscript
# renders a page, ImageMagick scales it, poppler's pdfinfo/pdftotext read its
# size and text (all installed in the wiki image: maybelle-config,
# pickipedia-vps docker-wiki Dockerfile.j2).
#
# SVGs go to browsers as they are (native rendering); librsvg draws a PNG
# where one is needed (og:image, old clients). Script in an uploaded SVG is
# refused by MediaWiki's own check (UploadBase::detectScriptInSvg), which runs
# whatever $wgVerifyMimeType says.
$wgFileExtensions = array_merge( $wgFileExtensions, [ 'pdf', 'svg' ] );
wfLoadExtension( 'PdfHandler' );
$wgPdfProcessor = '/usr/bin/gs';
$wgPdfPostProcessor = '/usr/bin/convert';
$wgPdfInfo = '/usr/bin/pdfinfo';
$wgPdftoText = '/usr/bin/pdftotext';
$wgSVGConverter = 'rsvg';
$wgSVGConverterPath = '/usr/bin';
$wgSVGNativeRendering = true;

## InstantCommons allows wiki to use images from commons.wikimedia.org
$wgUseInstantCommons = true;

## Logos
# The art the fliers were printed from, scaled down (Justin, #connectome, 20 Nov 2026: the mark looked wonky,
# more so zoomed in on a phone; the file before was 135px wide with the white behind the art only partly taken
# out). The second file is 540px and stands in at 1.5x and 2x, where the skin draws it 135px wide: sharp on a
# dense screen, and when a reader zooms in.
$wgLogos = [
    '1x' => "$wgResourceBasePath/assets/logo.png",
    '1.5x' => "$wgResourceBasePath/assets/logo-2x.png",
    '2x' => "$wgResourceBasePath/assets/logo-2x.png",
];
$wgFavicon = "$wgResourceBasePath/assets/favicon.ico";

## Skins
wfLoadSkin( 'MonoBook' );
wfLoadSkin( 'Vector' );
$wgDefaultSkin = "monobook";

## Rights
$wgRightsPage = "";
$wgRightsUrl = "";
$wgRightsText = "";
$wgRightsIcon = "";

## Permissions
# Account creation requires an invite code (handled by PickiPediaInvitations extension)
$wgGroupPermissions['*']['createaccount'] = true;
# Anonymous users can read but not edit
$wgGroupPermissions['*']['edit'] = false;
$wgGroupPermissions['*']['read'] = true;
# All logged-in users can edit (restored after disabling for anonymous above)
$wgGroupPermissions['user']['edit'] = true;
# Allow sysops to merge/delete users (for bot cleanup)
$wgGroupPermissions['sysop']['usermerge'] = true;
# Restrict Release namespace to users in the 'release' group
# NS_RELEASE (3004) is defined by the PickiPediaReleases extension
$wgNamespaceProtection[3004] = ['release-edit'];
$wgGroupPermissions['release']['release-edit'] = true;

# ReleaseDraft namespace (3006) is readable/editable by all logged-in users.
# Finalization is gated by HMAC tokens (only generated for finalize-release users).
# No namespace protection needed — anonymous editing is already disabled wiki-wide.

# Make release-edit available as a BotPasswords grant
$wgGrantPermissions['release-edit']['release-edit'] = true;
$wgGrantPermissionGroups['release-edit'] = 'other';

# The Emergent namespace (above): edited only by the emergents' own accounts
# (the 'emergent' group, given by a bureaucrat at Special:UserRights) and by
# sysops. Not the 'bot' group: the import bots are bots too, and have no
# business in an emergent's notes. Emergents edit through bot passwords, which
# carry only the rights their grants name, so it is a grant as well.
$wgNamespaceProtection[NS_EMERGENT] = ['emergent-edit'];
$wgGroupPermissions['emergent']['emergent-edit'] = true;
$wgGroupPermissions['sysop']['emergent-edit'] = true;
# And each emergent only its own pages: Emergent:Magent and below are magent's,
# Emergent:Re and below re's (PickiPediaContent's EmergentPages). Sysops may
# change any, to set one right or take a page down.
$wgGroupPermissions['sysop']['emergent-edit-any'] = true;
$wgGrantPermissions['emergent-edit']['emergent-edit'] = true;
$wgGrantPermissionGroups['emergent-edit'] = 'other';
# A bot password keeps its grants as names, and one that ticked the old
# 'agent-edit' grant keeps working: the name stays, giving the new right, until
# no bot password lists it (Special:BotPasswords shows it under 'other').
$wgGrantPermissions['agent-edit']['emergent-edit'] = true;
$wgGrantPermissionGroups['agent-edit'] = 'other';

# Our own rights ride on the ordinary editing grants too, so a bot password
# never has to be changed when an account's role does: whatever edits a
# bot password allows, the account's groups decide where (Justin, magent-self,
# 2026-10-19: "presume that y'all have the powers we give you by dint of your
# roles"). A grant only ever narrows what the groups give; an account outside
# 'emergent' or 'release' gains nothing here. The grants of their own above stay,
# so bot passwords that ticked them keep working.
# The Instructions namespace (above): the 'orders' group and the emergents.
# 'orders' is given at Special:UserRights by a bureaucrat, as 'emergent' is,
# and nothing in 'emergent' can change anyone's groups, so an emergent cannot
# let itself in as a person. A grant too, for the emergents' bot passwords.
$wgNamespaceProtection[NS_INSTRUCTIONS] = ['instructions-edit'];
$wgGroupPermissions['orders']['instructions-edit'] = true;
$wgGroupPermissions['emergent']['instructions-edit'] = true;
$wgGroupPermissions['sysop']['instructions-edit'] = true;
$wgGrantPermissions['emergent-edit']['instructions-edit'] = true;

foreach ( [ 'editpage', 'createeditmovepage' ] as $grant ) {
	$wgGrantPermissions[$grant]['emergent-edit'] = true;
	$wgGrantPermissions[$grant]['release-edit'] = true;
	$wgGrantPermissions[$grant]['instructions-edit'] = true;
}

## Extensions

# Semantic MediaWiki (installed via Composer)
wfLoadExtension( 'SemanticMediaWiki' );
# Canonical, not $wgServer: this is the wiki's identity in SMW's store, and it
# has to stay put when a reader arrives on an alias hostname. Same value as
# before for anyone using the canonical name — which is everyone today.
enableSemantics( parse_url($wgCanonicalServer, PHP_URL_HOST) );
# SMW 7 ignores enableSemantics()'s domain argument, so the export identity is
# pinned here explicitly. A bare domain (not a full URI) is interpreted by SMW
# as it always interpreted the enableSemantics() argument, so exported RDF URIs
# stay byte-identical across the 6 -> 7 upgrade. The enableSemantics() call
# above stays because SMW 6 refuses to boot without it, and build and deploy
# are separate operations — this file must work on whichever vendor tree is
# currently serving.
$smwgNamespace = parse_url($wgCanonicalServer, PHP_URL_HOST);

# Enable SMW semantic links for Cryptograss namespace
$smwgNamespacesWithSemanticLinks[NS_CRYPTOGRASS] = true;

# Song pages carry the data every other page reads: who wrote it, what it is
# indexed as, which records it was cut on. Without this they would be prose
# nobody can query.
$smwgNamespacesWithSemanticLinks[NS_SONG] = true;

# Enable semantic links for Release namespace (after PickiPediaReleases is loaded)
# Note: NS_RELEASE (3004) and NS_RELEASEDRAFT (3006) are defined by PickiPediaReleases
$smwgNamespacesWithSemanticLinks[3004] = true;
$smwgNamespacesWithSemanticLinks[3006] = true;

# Emergent pages (journals, patches, sources) carry data too: a journal entry's
# block and title, so Cryptograss:Emergents/Journals can list them by #ask
# rather than by hand (Justin, #emergence, block 26,298,706).
$smwgNamespacesWithSemanticLinks[NS_EMERGENT] = true;

# VersionControl records (PRs, issues, deploys) hold queryable properties
# (Worked on by, Mood, Deploy, PR number) for semantic search.
$smwgNamespacesWithSemanticLinks[NS_VERSIONCONTROL] = true;

# Page Forms - create forms for SMW data entry (installed via Composer)
wfLoadExtension( 'PageForms' );

# YouTube - for embedding YouTube videos
wfLoadExtension( 'YouTube' );

# Scribunto - Lua scripting for templates (Module: namespace)
wfLoadExtension( 'Scribunto' );
$wgScribuntoDefaultEngine = 'luastandalone';

# ParserFunctions - {{#if:}}, {{#switch:}}, etc. for templates (bundled with MediaWiki)
wfLoadExtension( 'ParserFunctions' );
$wgPFEnableStringFunctions = true;  # Enable #explode, #sub, #len, etc. for parsing

# WikiEditor - enhanced editing toolbar (bundled with MediaWiki)
wfLoadExtension( 'WikiEditor' );

# LinkSuggest - autocomplete when typing [[ or {{ in standard editor
wfLoadExtension( 'LinkSuggest' );

# VisualEditor - rich editing experience (available, but source editing is default)
wfLoadExtension( 'VisualEditor' );
$wgVisualEditorParsoidAutoConfig = true;  # Parsoid runs in-process (MW 1.35+)
$wgDefaultUserOptions['visualeditor-enable'] = 1;  # VE available
$wgDefaultUserOptions['visualeditor-newwikitext'] = 0;  # Use classic WikiEditor for source, not 2017 wikitext
$wgDefaultUserOptions['visualeditor-editor'] = 'wikitext';  # Default to source editing
$wgDefaultUserOptions['usebetatoolbar'] = 0;  # Disable WikiEditor toolbar
$wgVisualEditorUseSingleEditTab = false;  # Show both "Edit" and "Edit source" tabs
$wgVisualEditorAvailableNamespaces = [
    NS_MAIN => true,
    NS_USER => true,
    NS_PROJECT => true,
    NS_TEMPLATE => true,
    NS_HELP => true,
    NS_CATEGORY => true,
    NS_CRYPTOGRASS => true,
    NS_BLUERAILROAD => true,
    NS_SONG => true,
    NS_MAGENTA => true,
];

# CodeMirror - syntax highlighting in the editor
# DISABLED in test environment (not in Docker image)
# wfLoadExtension( 'CodeMirror' );
# $wgDefaultUserOptions['usecodemirror'] = 1;  # Enable by default for all users

# MultimediaViewer - modern lightbox for images (bundled with MediaWiki)
wfLoadExtension( 'MultimediaViewer' );

# MsUpload - drag-and-drop multiple file upload in edit page
wfLoadExtension( 'MsUpload' );
$wgMSU_useDragDrop = true;
$wgMSU_showAutoCat = true;

# MediaUploader - step-by-step multi-file upload wizard
wfLoadExtension( 'MediaUploader' );
$wgMediaUploaderConfig = [
    'tutorial' => [ 'enabled' => false ],
];
$wgUploadNavigationUrl = '/wiki/Special:MediaUploader';
$wgMSU_checkAutoCat = true;
$wgMSU_imgParams = '400px';
$wgMSU_uploadsize = '1024mb';
$wgMaxUploadSize = 1024 * 1024 * 1024;  // 1GB in bytes - bigger things can go to delivery-kid

$wgMediaUploaderConfig['licensing']['enabled'] = false;

# Make all fields optional — upload quickly, especially on mobile.
# '' = optional (no warning modal); 'recommended' = warns; 'required' = blocks.
# autoFill defaults stay on, so EXIF/filename still pre-populate when available.
$wgMediaUploaderConfig['fields']['title']['required'] = '';
$wgMediaUploaderConfig['fields']['description']['required'] = '';
$wgMediaUploaderConfig['fields']['date']['required'] = '';
$wgMediaUploaderConfig['fields']['categories']['required'] = '';


# TimedMediaHandler - video/audio playback with transcoding
wfLoadExtension( 'TimedMediaHandler' );
$wgFFmpegLocation = '/usr/local/bin/ffmpeg';

# HitCounters - page view statistics (installed via Composer)
wfLoadExtension( 'HitCounters' );

# RSS - embed RSS feeds in wiki pages
wfLoadExtension( 'RSS' );
$wgRSSUrlWhitelist = array( "*" );

# Allow inline external images (bare image URLs render as <img>) so
# Template:LatestPodcastEpisodes can show podcast cover art from the
# feeds' own CDNs without requiring a per-podcast File: upload. Same
# trust posture as the permissive RSSUrlWhitelist above — small
# trusted-user wiki, upside outweighs the tracking-pixel risk.
$wgAllowExternalImages = true;

# Gadgets - user-customizable JavaScript/CSS tools
wfLoadExtension( 'Gadgets' );

# PickiPediaVerification - enforce verification workflow for bot edits
# Also provides Special:VerifyBotEdits for bulk verification
wfLoadExtension( 'PickiPediaVerification' );

# Exempt trusted bots from verification requirement
# Add bot accounts to this group via Special:UserRights
$wgGroupPermissions['exempt-from-verification']['read'] = true;
$wgPickiPediaVerificationExemptGroups = ['exempt-from-verification'];

# Whose edits are proposals: the import bots, and the emergents (who are in
# 'bot' too, but say so: the runner's trust rests on this line).
$wgPickiPediaVerificationBotGroups = [ 'bot', 'emergent' ];
# Where: the main namespace, and Instructions:, where a bot edit may not take
# a line away or move it either without proposing that
# (<proposed action="remove">), so a page with nothing proposed on it is one a
# person has read whole. The runner reads only such revisions there.
# VersionControl: too (Justin, #ramp, 15 Dec 2026), where contemplations, the
# Moods' to-do lists and the machine's copies of version control live together.
# Its prose is gated like the main namespace's; the pages below are not. Not
# strict: as in the main namespace, a bot may take a verified line out of a
# working document (a contemplation) without proposing the removal.
$wgPickiPediaVerificationNamespaces = [ NS_MAIN, NS_INSTRUCTIONS, NS_VERSIONCONTROL ];
$wgPickiPediaVerificationStrictNamespaces = [ NS_INSTRUCTIONS ];
# Exempt by title: magenta's copies of pull requests, branches, issues and
# deploys (rewritten whole at every sync: a verify there is wiped at the next),
# and each Mood's to-do list, as pickipedia-mcp exempts them (verification.ts).
$wgPickiPediaVerificationExemptTitles = [
	'#^VersionControl:(PRs|Branches|Issues|Deploys)/#',
	'#^VersionControl:Todo/[^/]+$#',
];

# PickiPediaContent - article styling, and the Lua behind the Module: pages
# Must load after Scribunto, whose library paths it adds to. A Module: page
# that requires 'pickipedia.<name>' is answered from this extension's lua/
# directory, so the logic is reviewed in a pull request rather than edited
# straight onto a live wiki — and no bot needs write access to do it.
wfLoadExtension( 'PickiPediaContent' );
# Each save, move and upload is pushed to magenta's /api/wiki/hook/, signed with this (the same secret is
# magenta's WIKI_HOOK_SECRET; extensions/PickiPediaContent/src/MagentaPush.php). Set it in
# LocalSettings.local.php as $wgPickiPediaContentMagentaHookSecret, or in the environment. Unset: no push;
# magenta's minute sweep alone serves.
if ( getenv( 'MAGENTA_HOOK_SECRET' ) ) {
	$wgPickiPediaContentMagentaHookSecret = getenv( 'MAGENTA_HOOK_SECRET' );
}

# RambutanMode - adds "Rambutan" as a middle name/alias to person and band articles
# Users can toggle via sidebar; auto-disables at midnight Florida time
wfLoadExtension( 'RambutanMode' );

# PickiPediaInvitations - gate account creation behind invite codes
# Creates an accountability chain via EntityAttestation pages
wfLoadExtension( 'PickiPediaInvitations' );

# EmbedVideo - embed external video files (MP4, etc.)
wfLoadExtension( 'EmbedVideo' );

# PickiPediaReleases - Release namespace with YAML content model
# Stores IPFS CIDs and BitTorrent infohashes for pinning service sync
wfLoadExtension( 'PickiPediaReleases' );
$wgDeliveryKidUrl = getenv('DELIVERY_KID_URL') ?: 'https://delivery-kid.pickipedia.xyz';
if ( getenv('DELIVERY_KID_API_KEY') ) {
	$wgDeliveryKidApiKey = getenv('DELIVERY_KID_API_KEY');
}

# PickiPediaConnectionNotes - the connection box: a visitor's note about an
# unrecorded connection, saved as plain text to Cryptograss talk:Connection
# inbox by a system user (created on update.php), so a signed-out visitor
# publishes no IP. Docs: Cryptograss:Bacon graphs/Discovery.
wfLoadExtension( 'PickiPediaConnectionNotes' );
# Rate limit for the connection box: 5 notes an hour per visitor, so a
# script cannot fill the inbox. Keyed by IP for signed-out visitors; the
# note itself is saved by the system user, so no IP is published.
$wgRateLimits['connectionnote'] = [ 'ip' => [ 5, 3600 ], 'newbie' => [ 5, 3600 ] ];

# PickiPediaRecordingMetadata - per-recording timeline + ensemble editor.
# Routes Release:*\/Metadata pages to the recording-metadata-yaml content
# model; loaded after PickiPediaReleases so NS_RELEASE is available.
wfLoadExtension( 'PickiPediaRecordingMetadata' );

# Echo - notifications for talk page messages, mentions, watchlist changes
wfLoadExtension( 'Echo' );

# Thanks - thank editors for contributions
wfLoadExtension( 'Thanks' );

# OAuth - "Sign in with PickiPedia" for other cryptograss sites, magenta first:
# a wiki account signs in there without sharing any cookie or password.
#
# Loaded only once its OAuth 2 signing keys are in LocalSettings.local.php --
# $wgOAuth2PrivateKey and $wgOAuth2PublicKey, an RSA pair kept in the vault --
# so this does nothing until then. Right after adding them, run
# maintenance/update.php once, for the extension's tables.
#
# Sites are registered by an admin at Special:OAuthConsumerRegistration and
# approved at Special:OAuthManageConsumers. Each person sees and can revoke
# what they've allowed at Special:OAuthManageMyGrants.
if ( !empty( $wgOAuth2PrivateKey ) && !empty( $wgOAuth2PublicKey ) ) {
	wfLoadExtension( 'OAuth' );
	$wgMWOAuthCentralWiki = false;           // this wiki is its own authority
	$wgMWOAuthSecureTokenTransfer = true;    // HTTPS only
	// Sign-in for sites with their own server (magenta is one); no
	// client_credentials, which would let a site act with no person present.
	$wgOAuth2EnabledGrantTypes = [ 'authorization_code', 'refresh_token' ];
	$wgGroupPermissions['sysop']['mwoauthproposeconsumer'] = true;
	$wgGroupPermissions['sysop']['mwoauthupdateownconsumer'] = true;
	$wgGroupPermissions['sysop']['mwoauthmanageconsumer'] = true;
	$wgGroupPermissions['sysop']['mwoauthviewprivate'] = true;
	$wgGroupPermissions['user']['mwoauthmanagemygrants'] = true;
}

# UserMerge - merge and delete user accounts (for bot cleanup)
# DISABLED: Not in Docker image
# wfLoadExtension( 'UserMerge' );

# WikiSEO - social sharing cards and SEO meta tags (installed via Composer)
# Off: a page's card (og: and twitter: tags) is made by PickiPediaContent
# (src/SocialCard.php) from the page's own opening and first picture. WikiSEO
# would need TextExtracts and PageImages for the same, and loaded alongside it
# would put a second set of tags in the head.
# wfLoadExtension( 'WikiSEO' );
# $wgWikiSeoDefaultImage = "$wgServer/w/images/pickipedia-card.png";
# $wgTwitterSiteHandle = "@cryptograss";

# Add custom 'videolink' service for direct video URLs (MP4 or IPFS gateway)
$wgHooks['SetupAfterCache'][] = function() {
    \EmbedVideo\VideoService::addService('videolink', [
        'embed' => '<video width="%2$d" controls><source src="%1$s" type="video/mp4">Your browser does not support video.</video>',
        'default_width' => 320,
        'default_ratio' => 1.77777777777778,
        'https_enabled' => true,
        'url_regex' => ['#^(https?://.+)$#is'],
        'id_regex' => ['#^(https?://.+)$#is']
    ]);
};

## Email: password resets and address confirmation, sent through Fastmail's SMTP as wiki@pickipedia.xyz
## (Justin, #interfaces.other-web, 17 Dec 2026). $wgSMTP comes from LocalSettings.local.php, written by
## maybelle-config's pickipedia-vps wiki-secrets role from the vault; without it (Jenkins builds, previews,
## a dev wiki) the wiki sends no mail at all. Users can't email each other through the wiki: an open
## relay for anyone with an account isn't what we're after.
$wgEnableEmail = !empty( $wgSMTP );
$wgEnableUserEmail = false;
$wgPasswordSender = 'wiki@pickipedia.xyz';
$wgEmergencyContact = 'wiki@pickipedia.xyz';
$wgNoReplyAddress = 'wiki@pickipedia.xyz';

## Debugging (disable in production)
$wgShowExceptionDetails = false;
$wgShowDBErrorBacktrace = false;
$wgShowSQLErrors = false;
$wgDevelopmentWarnings = (getenv('WIKI_DEV_MODE') === 'true');

# Note: Deprecation warnings are suppressed at the top of this file to prevent
# them from corrupting ResourceLoader JS output (EmbedVideo has compatibility issues)

## Allow embedding in iframes (for rabbithole integration)
$wgEditPageFrameOptions = false;

## Footer icons: none. SMW and MediaWiki get their thanks on the about pages
## (Justin, #interfaces, 13 Nov 2026). An icon with no 'src' isn't drawn, and
## SMW adds its own only when nothing is set at this key, so this keeps it out.
$wgFooterIcons['poweredby'] = [];
$wgFooterIcons['poweredbysmw']['semanticmediawiki'] = [];

## Build info under the article (generated at build time)
if ( file_exists( __DIR__ . '/build-info.php' ) ) {
    require_once __DIR__ . '/build-info.php';
    if ( isset( $wgPickipediaBuildInfo ) && $wgPickipediaBuildInfo['blockheight'] > 0 ) {
        $blockheight = number_format( $wgPickipediaBuildInfo['blockheight'] );
        $commit = $wgPickipediaBuildInfo['commit'];
        // The block and commit, under the article
        $wgHooks['SkinAfterContent'][] = function ( &$data, $skin ) use ( $blockheight, $commit ) {
            $data .= "<div id='pp-build-info' style='text-align: center; font-size: 0.8em; color: #666; padding: 0;'>"
                . "Built at Ethereum block <a href='https://etherscan.io/block/{$GLOBALS['wgPickipediaBuildInfo']['blockheight']}'>{$blockheight}</a>"
                . " | commit {$commit}"
                . "</div>";
            return true;
        };
    }
}
