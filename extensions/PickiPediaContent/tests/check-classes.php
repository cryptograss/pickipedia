<?php
/**
 * The Lua and the stylesheet have to agree on class names.
 *
 * This is the seam the split creates. Putting presentation in a stylesheet and
 * markup in a module is the right shape, but it means a class name now lives
 * in two files, and renaming it in one of them fails silently: the page still
 * renders, the icons just quietly lose their styling. Nothing in a wiki
 * catches that — the whole point of moving this into the repository is that
 * something here can.
 *
 * Run from the extension root:  php tests/check-classes.php
 */

$root = dirname( __DIR__ );

/**
 * Class names this extension emits — from its Lua modules, its PHP, and the scenes' script.
 *
 * It used to read only the Lua, which was true until the <todo> tag
 * (#134) rendered its checklist from src/Todo.php. Its classes were then
 * "styled but nothing emits it", this check failed, the Jenkins gate
 * stopped the build before it marked a deploy, and the wiki silently
 * stayed on the 5 October build while #134 and #131 sat merged. Reading
 * both is what the comment above the CSS always meant.
 *
 * Only ours. A module also emits class="error", which is MediaWiki's own and
 * styled by MediaWiki; claiming it here would either fail this check forever
 * or push us into redefining a core class, and both are worse than the prefix
 * rule. Everything this extension styles is named pp-something.
 */
function emittedClasses( array $patterns ): array {
	$found = [];
	$files = [];
	foreach ( $patterns as $pattern ) {
		$files = array_merge( $files, glob( $pattern ) ?: [] );
	}
	foreach ( $files as $file ) {
		$source = file_get_contents( $file );
		// class="a b c" and class="' .. concat .. '" — take the literal
		// names out of both, since a built list still starts with one.
		if ( preg_match_all( '/class="([^"\'\\\\]*)/', $source, $matches ) ) {
			foreach ( $matches[1] as $literal ) {
				foreach ( preg_split( '/\s+/', trim( $literal ) ) as $name ) {
					if ( str_starts_with( $name, 'pp-' ) ) {
						$found[ $name ] = true;
					}
				}
			}
		}
		// Names pushed into a class list: table.insert( classes, "pp-..." )
		if ( preg_match_all( '/"(pp-[a-z0-9_-]+)"/', $source, $matches ) ) {
			foreach ( $matches[1] as $name ) {
				$found[ $name ] = true;
			}
		}
		// A script's are in single quotes: button.className = 'pp-...'
		if ( str_ends_with( $file, '.js' ) && preg_match_all( "/'(pp-[a-z0-9_-]+)'/", $source, $matches ) ) {
			foreach ( $matches[1] as $name ) {
				$found[ $name ] = true;
			}
		}
	}
	return array_keys( $found );
}

/** Class names the stylesheet defines. */
function definedClasses( string $file ): array {
	$css = file_get_contents( $file );
	// Ignore comments, so prose mentioning a class is not a definition.
	$css = preg_replace( '#/\*.*?\*/#s', '', $css );
	preg_match_all( '/\.(pp-[a-zA-Z0-9_-]+)/', $css, $matches );
	return array_values( array_unique( $matches[1] ) );
}

$emitted = emittedClasses( [ "$root/lua/pickipedia/*.lua", "$root/src/*.php",
	"$root/resources/scenes/*.js" ] );
$day = definedClasses( "$root/resources/ext.pickipediaContent.css" );

// A class can have nothing to say by day and something to say by night: the
// instrument icons drawn in black on nothing are turned over so they are not
// lost in the dark, and are left alone otherwise. night.less is this
// extension's stylesheet too, so a rule there is styling. It counts only
// towards "emitted but not styled" -- the other direction below stays on the
// day sheet, because night styles plenty that templates and other extensions
// emit, and this check only knows what this extension emits.
$defined = array_values( array_unique( array_merge(
	$day, definedClasses( "$root/resources/night/night.less" ) ) ) );

$failures = [];

sort( $emitted );
foreach ( $emitted as $name ) {
	if ( !in_array( $name, $defined, true ) ) {
		$failures[] = "  emitted but not styled: .$name";
	}
}

// No doubled underscores, however tempting BEM is. MediaWiki breaks "__" up
// in its output so it cannot be read as a behaviour switch like __NOTOC__,
// and the class arrives as pp-instrument&#95;_box. Browsers decode that and
// the rule still matches, which is exactly the problem: it works until
// something in the chain stops decoding, and nothing here would notice.
foreach ( $emitted as $name ) {
	if ( str_contains( $name, '__' ) ) {
		$failures[] = "  doubled underscore, which MediaWiki mangles: .$name";
	}
}

// And the other way. A rule for markup nothing produces any more is worse
// than no rule, because the next person cannot tell which half is live.
sort( $day );
foreach ( $day as $name ) {
	if ( !in_array( $name, $emitted, true ) ) {
		$failures[] = "  styled but nothing emits it: .$name";
	}
}

// The other half of the bargain: with classes to carry it, no module writes
// a style attribute of its own. The Lua checks used to assert this of one
// rendered row each; reading the modules says it of everything they can emit.
// The one exception is the instrument icon's box (README, "Layers").
$styleAllowed = [ 'instruments.lua' => 1 ];
foreach ( glob( "$root/lua/pickipedia/*.lua" ) ?: [] as $file ) {
	$written = substr_count( file_get_contents( $file ), 'style=' );
	$allowed = $styleAllowed[ basename( $file ) ] ?? 0;
	if ( $written > $allowed ) {
		$failures[] = "  a style attribute written in Lua: " . basename( $file )
			. " has $written, and may have $allowed";
	}
}

if ( $failures ) {
	echo "check-classes.php FAILED\n";
	echo implode( "\n", $failures ) . "\n";
	exit( 1 );
}

printf(
	"check-classes.php: %d classes, emitted and styled, agree.\n",
	count( $emitted )
);
exit( 0 );
