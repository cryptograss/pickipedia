<?php
/**
 * A scene's page is small type, and each ink it is drawn in has to be readable on each ground it is drawn on.
 *
 * Day's muted ink was #777 on MonoBook's white: 4.48 to 1, where WCAG 2.2 asks "a contrast ratio of at least
 * 4.5:1" of text this size (Success Criterion 1.4.3, Contrast (Minimum), level AA; 3:1 is for text of "at least
 * 18 point or 14 point bold", and a scene's page has none: its largest is a heading of 19 pixels, which is
 * 14 point and not bold). 168 of the 927 pieces of text on Nashville's page wore it, the kickers, the days'
 * names and the notes under each room, and every check here passed: it was found by measuring the page as
 * drawn (blu, 19 Dec 2026). The same grey was the ground of a chip, with white on it, by night too (magent).
 * And measuring the fix found one nobody had looked at: the green of "free" on a tinted row, 4.37.
 *
 * A browser is not needed to know any of that. The page is drawn in a few inks, named once on .pp-scene
 * (resources/ext.pickipediaContent.css, "a scene's page") and answered once by night (resources/night/night.less),
 * and it has few grounds: the page, the tint behind the nights this wiki is for, and a chip's own. So this
 * reads the two rules and reckons each ink against each ground, by day and by night, as WCAG reckons it:
 * (L1 + 0.05) / (L2 + 0.05), with a see-through ground laid over the page first.
 *
 * And it holds the stylesheet to the shape that lets it: an ink is one of the named ones, never a colour
 * written into a rule (night could not answer that one), and a ground is the tint, a chip's, or a part
 * listed below as having no words on it. A new ground is taken to have words on it until it is listed.
 *
 * What it cannot see: a link's colour, which is the skin's (the palest of MonoBook's, its blue for a link
 * that leaves the wiki, was 5.0 on the tint when measured), and a ground a template or the verify gate puts
 * round the page.
 *
 * Run from the extension root:  php tests/check-scene-inks.php
 */

const ENOUGH = 4.5;

// MonoBook's #content, by day: white, as measured on the live page. Its sheet is MediaWiki's, not this repository's.
const DAY_PAGE = '#ffffff';

// Parts of the page with a ground and no words on it: a picker's marks, each a square in the bacon graph key's
// colour with its count beside it, in ink, on the page; and the bar of a day's high and low, whose figures stand
// above it and below it, on the page.
const NO_WORDS = [ '.pp-scene-glance-bar', '.pp-scene-mark--pr', '.pp-scene-mark--ps', '.pp-scene-mark--fr', '.pp-scene-mark--fs' ];

$root = dirname( __DIR__ );
$failures = 0;
$pairs = 0;

function check( string $name, bool $ok, string $detail = '' ): void {
	global $failures;
	$failures += $ok ? 0 : 1;
	echo ( $ok ? '  ok   ' : '  FAIL ' ) . $name . ( !$ok && $detail ? "\n       $detail" : '' ) . "\n";
}

/** A colour as [ red, green, blue, how solid ], from a hex or an rgb() or rgba(); null written any other way. */
function colour( string $value ): ?array {
	$value = trim( $value );
	if ( preg_match( '/^#([0-9a-f]{3}|[0-9a-f]{6})$/i', $value, $m ) ) {
		$hex = strlen( $m[1] ) === 3 ? $m[1][0] . $m[1][0] . $m[1][1] . $m[1][1] . $m[1][2] . $m[1][2] : $m[1];
		return [ hexdec( substr( $hex, 0, 2 ) ), hexdec( substr( $hex, 2, 2 ) ), hexdec( substr( $hex, 4, 2 ) ), 1.0 ];
	}
	if ( preg_match( '/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/', $value, $m ) ) {
		return [ (float)$m[1], (float)$m[2], (float)$m[3], ( $m[4] ?? '' ) !== '' ? (float)$m[4] : 1.0 ];
	}
	return null;
}

/** What a value comes to, following var( --name ) through the names given; null where it ends nowhere. */
function resolve( string $value, array $names, int $depth = 0 ): ?array {
	if ( preg_match( '/^\s*var\(\s*(--[a-z0-9-]+)\s*\)\s*$/', $value, $m ) ) {
		return $depth < 8 && isset( $names[ $m[1] ] ) ? resolve( $names[ $m[1] ], $names, $depth + 1 ) : null;
	}
	return colour( $value );
}

/** One colour laid over a solid one, as a browser lays it: each part mixed by how solid the top one is. */
function over( array $top, array $ground ): array {
	$mixed = [];
	foreach ( [ 0, 1, 2 ] as $part ) {
		$mixed[] = $top[3] * $top[ $part ] + ( 1 - $top[3] ) * $ground[ $part ];
	}
	$mixed[] = 1.0;
	return $mixed;
}

/** WCAG 2.2's relative luminance of a solid sRGB colour. */
function luminance( array $colour ): float {
	$parts = [];
	foreach ( [ 0, 1, 2 ] as $part ) {
		$v = $colour[ $part ] / 255;
		$parts[] = $v <= 0.04045 ? $v / 12.92 : ( ( $v + 0.055 ) / 1.055 ) ** 2.4;
	}
	return 0.2126 * $parts[0] + 0.7152 * $parts[1] + 0.0722 * $parts[2];
}

/** WCAG 2.2's contrast ratio of two solid colours: 1 for the same colour, 21 for black and white. */
function ratio( array $a, array $b ): float {
	$la = luminance( $a );
	$lb = luminance( $b );
	return ( max( $la, $lb ) + 0.05 ) / ( min( $la, $lb ) + 0.05 );
}

/** A colour as it would be written, for a line a person reads. */
function written( array $colour ): string {
	return sprintf( '#%02x%02x%02x', (int)round( $colour[0] ), (int)round( $colour[1] ), (int)round( $colour[2] ) );
}

/**
 * A stylesheet's rules, each as [ selector, [ property => value ] ]. A rule inside an @media is found by its
 * own selector. Comments are not rules.
 */
function rules( string $css ): array {
	$css = preg_replace( '#/\*.*?\*/#s', '', $css );
	preg_match_all( '/([^{}]+)\{([^{}]*)\}/', $css, $found, PREG_SET_ORDER );
	$rules = [];
	foreach ( $found as $rule ) {
		$said = [];
		foreach ( explode( ';', $rule[2] ) as $line ) {
			if ( preg_match( '/^\s*([a-z0-9-]+)\s*:\s*(.+?)\s*$/s', $line, $m ) ) {
				$said[ $m[1] ] = $m[2];
			}
		}
		$rules[] = [ trim( $rule[1] ), $said ];
	}
	return $rules;
}

/** One ink on one ground: counted, printed with its ratio, and failed if it is under the line. */
function pair( string $when, string $ink, array $inkColour, string $ground, array $groundColour ): void {
	global $pairs;
	$pairs++;
	$ratio = ratio( $inkColour, $groundColour );
	check( sprintf( '%-6s%-7s%s on %-36s%5.2f', $when, $ink, written( $inkColour ),
		$ground . ' ' . written( $groundColour ), $ratio ), $ratio >= ENOUGH,
		sprintf( '%.5f is under %.1f to 1', $ratio, ENOUGH ) );
}

echo "The reckoning\n";
$black = colour( '#000' );
$white = colour( '#fff' );
check( 'black on white is 21 to 1, and a colour on itself 1', abs( ratio( $black, $white ) - 21 ) < 1e-9
	&& abs( ratio( $white, $white ) - 1 ) < 1e-9 );
$old = ratio( colour( '#777' ), $white );
check( 'the grey this was written for, #777 on white, is under the line: 4.48', $old < ENOUGH && round( $old, 2 ) === 4.48,
	(string)$old );
$tinted = over( colour( 'rgba( 154, 59, 27, .07 )' ), $white );
$oldGreen = ratio( colour( '#4a7c59' ), $tinted );
check( 'and so is the wiki\'s green on rust laid 7 parts in 100 over white: 4.37',
	$oldGreen < ENOUGH && round( $oldGreen, 2 ) === 4.37, (string)$oldGreen );
check( 'a colour written any other way is not guessed at', colour( 'rebeccapurple' ) === null
	&& resolve( 'var( --nowhere )', [] ) === null && resolve( 'var( --a )', [ '--a' => 'var( --a )' ] ) === null );

echo "\nThe stylesheet's shape\n";
$scene = array_values( array_filter( rules( (string)file_get_contents( "$root/resources/ext.pickipediaContent.css" ) ),
	static fn ( array $rule ): bool => str_contains( $rule[0], '.pp-scene' ) ) );
$day = [];          // the names on .pp-scene, by day
$inks = [];         // those of them something is written in
$grounds = [];      // those of them words sit on
$chips = [];        // a chip's selector => the ground it is given
$chipInk = null;
$odd = [];
foreach ( $scene as [ $selector, $said ] ) {
	$chip = str_contains( $selector, '.pp-scene-chip' );
	if ( $selector === '.pp-scene' ) {
		foreach ( $said as $property => $value ) {
			if ( str_starts_with( $property, '--scene-' ) ) {
				$day[ $property ] = $value;
			}
		}
	}
	if ( isset( $said['color'] ) ) {
		if ( preg_match( '/^var\(\s*(--scene-[a-z0-9-]+)\s*\)$/', $said['color'], $m ) ) {
			$inks[ $m[1] ] = true;
		} elseif ( $chip ) {
			$chipInk = $said['color'];
		} else {
			$odd[] = "$selector { color: {$said['color']} }";
		}
	}
	foreach ( [ 'background', 'background-color' ] as $property ) {
		if ( !isset( $said[ $property ] ) ) {
			continue;
		}
		if ( $chip ) {
			$chips[ $selector ] = $said[ $property ];
		} elseif ( in_array( $selector, NO_WORDS, true ) ) {
			continue;
		} elseif ( preg_match( '/^var\(\s*(--scene-[a-z0-9-]+)\s*\)$/', $said[ $property ], $m ) ) {
			$grounds[ $m[1] ] = true;
		} else {
			$odd[] = "$selector { $property: {$said[ $property ]} }";
		}
	}
}
$inks = array_keys( $inks );
$grounds = array_keys( $grounds );
check( 'the page has its rules, and its inks are named on .pp-scene', count( $scene ) > 50 && count( $day ) >= 5,
	count( $scene ) . ' rules, ' . count( $day ) . ' names' );
check( 'every ink a rule writes in is one of the named ones, and so is every ground', !$odd,
	"night answers the names, not these:\n       " . implode( "\n       ", $odd ) );
$unnamed = array_values( array_diff( array_merge( $inks, $grounds ), array_keys( $day ) ) );
check( 'and each name a rule uses is given a colour there', count( $inks ) >= 5 && $grounds && !$unnamed,
	'used and not named: ' . implode( ', ', $unnamed ) );
check( 'a chip has a ground of its own and one ink', count( $chips ) >= 2 && $chipInk !== null && colour( $chipInk ) !== null,
	count( $chips ) . ' chips, written in ' . var_export( $chipInk, true ) );

$less = (string)file_get_contents( "$root/resources/night/night.less" );
$bare = preg_replace( '#/\*.*?\*/#s', '', $less );
$night = $day;      // a name night does not answer keeps day's colour by night, and is reckoned so
preg_match_all( '/(--night-[a-z0-9-]+):\s*(#[0-9a-f]{3,6})\s*;/i', $bare, $found, PREG_SET_ORDER );
foreach ( $found as $name ) {
	$night[ $name[1] ] = $name[2];
}
$answered = [];
if ( preg_match( '/^\s*\.pp-scene \{([^{}]*)\}/m', $bare, $m ) ) {
	foreach ( explode( ';', $m[1] ) as $line ) {
		if ( preg_match( '/^\s*(--scene-[a-z0-9-]+)\s*:\s*(.+?)\s*$/s', $line, $said ) ) {
			$night[ $said[1] ] = $said[2];
			$answered[] = $said[1];
		}
	}
}
$unanswered = array_values( array_diff( array_merge( $inks, $grounds ), $answered ) );
check( 'night answers each ink and each ground by its name', !$unanswered,
	'day\'s colour by night: ' . implode( ', ', $unanswered ) );
check( 'night\'s page is night\'s panel, as day\'s is MonoBook\'s white', isset( $night['--night-panel'] )
	&& (bool)preg_match( '/#content,[^{}]*\{[^{}]*background:\s*var\( --night-panel \)/', $bare ) );
check( 'and night leaves a chip as day drew it, so a chip is reckoned once', !str_contains( $bare, '.pp-scene-chip' ) );

echo "\nEach ink on each ground, by day and by night: at least " . ENOUGH . " to 1\n";
$short = static fn ( string $name ): string => substr( $name, strlen( '--scene-' ) );
foreach ( [ 'day' => [ $day, DAY_PAGE ], 'night' => [ $night, $night['--night-panel'] ?? '' ] ] as $when => [ $names, $page ] ) {
	$pageColour = colour( $page );
	if ( $pageColour === null ) {
		check( "$when: the page's ground can be read", false, var_export( $page, true ) );
		continue;
	}
	$under = [ 'the page' => $pageColour ];
	foreach ( $grounds as $ground ) {
		$colour = resolve( $names[ $ground ] ?? '', $names );
		if ( $colour === null ) {
			check( "$when: the ground " . $short( $ground ) . ' can be read', false, var_export( $names[ $ground ] ?? null, true ) );
			continue;
		}
		$under[ 'the ' . $short( $ground ) ] = over( $colour, $pageColour );
	}
	foreach ( $inks as $ink ) {
		$colour = resolve( $names[ $ink ] ?? '', $names );
		if ( $colour === null || $colour[3] < 1 ) {
			check( "$when: the ink " . $short( $ink ) . ' is a solid colour', false, var_export( $names[ $ink ] ?? null, true ) );
			continue;
		}
		foreach ( $under as $ground => $groundColour ) {
			pair( $when, $short( $ink ), $colour, $ground, $groundColour );
		}
	}
}
foreach ( $chips as $selector => $ground ) {
	$groundColour = colour( $ground );
	if ( $groundColour === null || $groundColour[3] < 1 || $chipInk === null || colour( $chipInk ) === null ) {
		check( "a chip's ground is a solid colour: $selector", false, var_export( $ground, true ) );
		continue;
	}
	pair( 'both', 'chip', colour( $chipInk ), substr( $selector, 1 ), $groundColour );
}

echo $failures
	? "\ncheck-scene-inks.php: $failures FAILED\n"
	: "\ncheck-scene-inks.php: $pairs pairs, each at least " . ENOUGH . " to 1.\n";
exit( $failures ? 1 : 0 );
