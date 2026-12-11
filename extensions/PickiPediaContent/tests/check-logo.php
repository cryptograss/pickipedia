<?php
/**
 * The sidebar's mark (src/Logo.php), without a wiki: every drawing the server may choose has its
 * picture by day and by night, and a rule in each stylesheet to show it.
 *
 *   php tests/check-logo.php
 */

namespace MediaWiki\Output { class OutputPage {} }

namespace {
	require dirname( __DIR__ ) . '/src/Logo.php';

	use MediaWiki\Extension\PickiPediaContent\Logo;

	$failures = 0;
	function check( string $name, bool $ok, string $detail = '' ): void {
		global $failures;
		$failures += $ok ? 0 : 1;
		echo ( $ok ? '  ok   ' : '  FAIL ' ) . $name . ( !$ok && $detail ? "\n       $detail" : '' ) . "\n";
	}
	$root = dirname( __DIR__ );
	$assets = dirname( $root, 2 ) . '/assets/logos/';
	$day = (string)file_get_contents( $root . '/resources/ext.pickipediaContent.css' );
	$night = (string)file_get_contents( $root . '/resources/night/night.less' );
	$nightRules = preg_match( '/\.night\(\) \{.*?\n\}\n/s', preg_replace( '#/\*.*?\*/#s', '', $night ), $m ) ? $m[0] : '';

	echo "The classes, written out for tests/check-classes.php to read\n";
	check( 'one a drawing', count( Logo::CLASSES ) === Logo::COUNT, count( Logo::CLASSES ) . ' classes, ' . Logo::COUNT . ' drawings' );
	for ( $n = 1; $n <= Logo::COUNT; $n++ ) {
		check( "$n is pp-logo-$n", ( Logo::CLASSES[ $n - 1 ] ?? null ) === "pp-logo-$n" );
	}
	check( 'and the class check finds each in src/Logo.php as a quoted name',
		preg_match_all( '/"(pp-logo-[0-9]+)"/', (string)file_get_contents( $root . '/src/Logo.php' ), $quoted ) === Logo::COUNT
			&& $quoted[1] === Logo::CLASSES );

	echo "\nEach drawing the server may choose\n";
	for ( $n = 1; $n <= Logo::COUNT; $n++ ) {
		$class = Logo::bodyClass( $n );
		$missing = [];
		foreach ( [ "day-$n.png", "night-$n.png" ] as $file ) {
			$size = @getimagesize( $assets . $file );
			if ( !$size || $size[0] !== 270 || $size[1] !== 270 ) {
				$missing[] = $file;
			}
		}
		check( "$n has its pictures, 270px, by day and by night", !$missing, implode( ', ', $missing ) );
		check( "$n is shown by day",
			str_contains( $day, "body.$class #p-logo a.mw-wiki-logo { background-image: url( /assets/logos/day-$n.png );" ) );
		check( "$n is shown by night, inside .night()",
			str_contains( $nightRules, "body.$class #p-logo a.mw-wiki-logo { background-image: url( /assets/logos/night-$n.png ) !important; }" ) );
	}
	check( 'and there are no more pictures than the server chooses among',
		count( glob( $assets . 'day-*.png' ) ) === Logo::COUNT && count( glob( $assets . 'night-*.png' ) ) === Logo::COUNT );

	echo $failures ? "\n$failures failed\n" : "\nall good\n";
	exit( $failures ? 1 : 0 );
}
