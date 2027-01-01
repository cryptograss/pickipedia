<?php
/**
 * Night (src/Night.php, resources/night/night.less), without a wiki: what
 * counts as the reader's choice, and that the stylesheet is written so it
 * holds by day, by the system's night and by the reader's.
 *
 *   php tests/check-night.php
 */

namespace MediaWiki\Extension\PickiPediaContent\Posts { class SkinBroadside { public const MODE_COOKIE = 'pickipedia-mode'; } }

namespace {
	require dirname( __DIR__ ) . '/src/Night.php';

	use MediaWiki\Extension\PickiPediaContent\Night;

	$failures = 0;
	function check( string $name, bool $ok, string $detail = '' ): void {
		global $failures;
		$failures += $ok ? 0 : 1;
		echo ( $ok ? '  ok   ' : '  FAIL ' ) . $name . ( !$ok && $detail ? "\n       $detail" : '' ) . "\n";
	}
	$root = dirname( __DIR__ );

	echo "The reader's choice\n";
	check( 'dark is a choice', Night::chosen( 'dark' ) === 'dark' );
	check( 'so is light', Night::chosen( 'light' ) === 'light' );
	check( 'nothing is the system\'s', Night::chosen( '' ) === '' );
	check( 'and so is anything else a cookie might hold', Night::chosen( 'dark" onload="x' ) === '' && Night::chosen( 'Dark' ) === '' );
	check( 'a choice is what the browser is told', Night::scheme( 'dark' ) === 'dark' && Night::scheme( 'light' ) === 'light' );
	check( 'with none, both, and the system picks', Night::scheme( '' ) === 'light dark' );

	echo "\nThe stylesheet\n";
	$less = (string)file_get_contents( $root . '/resources/night/night.less' );
	$bare = preg_replace( '#/\*.*?\*/#s', '', $less );
	check( 'its rules are written once and set down twice: for the system, and for the choice',
		substr_count( $bare, '.night();' ) === 2
		&& (bool)preg_match( '/@media screen and \( prefers-color-scheme: dark \) \{\s*:root:not\( \.pp-light \) \{\s*\.night\(\);/', $bare )
		&& (bool)preg_match( '/:root\.pp-dark,\s*\.pp-night \{\s*\.night\(\);/', $bare ) );
	check( 'the choice\'s also answers to pp-night, for a page shown inside something else (Rabbithole\'s pane)',
		(bool)preg_match( '/^\s*\.pp-night \{\s*\.night\(\);/m', $bare ) );
	// By day MonoBook is as it was: nothing that colours is outside .night().
	$outside = preg_replace( '/\.night\(\) \{.*?\n\}\n/s', '', $bare );
	check( 'nothing is coloured outside them, so day is untouched',
		!preg_match( '/(^|[\s;{])(color|background(-color)?|border-color)\s*:/', $outside ), trim( $outside ) );
	// Its colours have names of their own: --pp-* are the Show gadget's, set on <body>, and would be taken back by day's.
	// They are named only where night gives the gadget its own back, and where it gives the user-subpage zine
	// (MediaWiki:Common.css, which uses the same names) its own night ones.
	$notShow = preg_replace( '/body\.pickipedia-(show|userpost) \{.*?\}/s', '', $bare );
	check( "its colours don't share a name with the Show gadget's (--pp-*)",
		!str_contains( $notShow, '--pp-' ) && str_contains( $bare, 'body.pickipedia-show {' ) );
	// The minifier takes a plain space out of an attribute selector's string; "\20 " survives it.
	check( 'an ink written by hand is met with and without a space after its colon',
		str_contains( $less, '[style*="color:@{day}"], [style*="color:\\20 @{day}"]' ) );

	echo "\nOne choice, read everywhere\n";
	$cookie = 'pickipedia-mode';
	check( 'the switch keeps it in the cookie Broadside reads',
		str_contains( (string)file_get_contents( $root . '/resources/night/night.js' ), "var COOKIE = '$cookie';" )
		&& str_contains( (string)file_get_contents( $root . '/src/Posts/SkinBroadside.php' ), "MODE_COOKIE = '$cookie'" ) );
	$js = (string)file_get_contents( $root . '/resources/night/night.js' );
	check( 'and giving it up takes the cookie away, so the system is followed again',
		str_contains( $js, "COOKIE + '=; path=/; max-age=0" ) && str_contains( $js, "'content', 'light dark'" )
		&& str_contains( $less, '#pt-night-system[hidden] { display: none !important; }' ) );
	$graph = dirname( $root, 2 ) . '/assets/connectome/';
	check( "the connectome's graph reads it before it paints",
		str_contains( (string)file_get_contents( $graph . 'index.html' ), "$cookie=(dark|light)" ) );
	$css = (string)file_get_contents( $graph . 'connectome.css' );
	check( 'and follows the system when there is none',
		str_contains( $css, 'color-scheme: light dark;' ) && str_contains( $css, ':root.pp-dark { color-scheme: dark; }' )
		&& str_contains( $css, ':root.pp-light { color-scheme: light; }' ) );

	// The connectome card is drawn by tools/connectome_card.py with each colour written into the SVG as an attribute,
	// by its hex; night answers each with a rule on that attribute. Nothing else ties the two files together, so a
	// colour changed or added there would be day's colour on night's ground, with every other check passing.
	echo "\nThe connectome card's colours\n";
	$card = (string)file_get_contents( dirname( $root, 2 ) . '/tools/connectome_card.py' );
	// Case for case, as a browser matches an attribute's value: "#0B0B0B" in the card is not "#0b0b0b" in a rule
	// (magent, #connectome, 6 Dec 2026, 14:29Z). A hex of any length CSS takes, so one with an alpha is seen too.
	// What the cards are drawn in, whatever names them (a keyword, a helper's dict), is tools/test_connectome_card.py's
	// to check: test_every_colour_a_card_is_drawn_in_has_its_night_colour.
	preg_match_all( '/#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/', $card, $found );
	$written = array_values( array_unique( $found[0] ) );
	preg_match( "/^GOLD = '(#[0-9a-fA-F]{6})'/m", $card, $gold );
	check( 'the card names its colours by hex, gold among them', count( $written ) >= 2 && isset( $gold[1] ), implode( ' ', $written ) );
	$inNight = '';
	if ( preg_match( '/\.night\(\) \{.*?\n\}\n/s', $bare, $m ) ) {
		$inNight = $m[0];
	}
	$unanswered = [];
	foreach ( $written as $hex ) {
		foreach ( [ 'fill', 'stroke' ] as $paint ) {
			if ( !preg_match( '/svg\.cc \[' . $paint . '="' . preg_quote( $hex, '/' ) . '"\] \{ ' . $paint . ': [^;}]+; \}/', $inNight ) ) {
				$unanswered[] = "$paint $hex";
			}
		}
	}
	check( 'each one has a night colour, as a fill and as a stroke', !$unanswered,
		'no rule in night.less for: ' . implode( ', ', $unanswered ) );
	check( "and gold by night is the big graph's", preg_match( '/--gold: light-dark\( (#\w{6}), (#\w{6}) \);/', $css, $two )
		&& $two[1] === ( $gold[1] ?? '' ) && str_contains( $inNight, "svg.cc [stroke=\"$two[1]\"] { stroke: $two[2]; }" )
		&& str_contains( $inNight, "svg.cc [fill=\"$two[1]\"] { fill: $two[2]; }" )
		&& preg_match_all( '/(?:\.c[cw]-gold \{ border-top-color|--scene-key-gold): ' . $two[2] . ';/', $inNight ) === 3 );
	// A colour written any other way (a name, rgb()) would slip past the list above.
	preg_match_all( '/\b(?:fill|stroke|stop-color|color)=\\\\?["\']([^"\'{%]+)["\']/', $card, $literal );
	$odd = array_values( array_diff( array_unique( $literal[1] ), [ 'none', 'transparent' ], $found[0] ) );
	check( 'and none is written as a name or a function', !$odd && !preg_match( '/\b(?:rgb|hsl)a?\(/', $card ), implode( ', ', $odd ) );

	echo $failures ? "\ncheck-night.php: $failures FAILED\n" : "\ncheck-night.php: all ok\n";
	exit( $failures ? 1 : 0 );
}
