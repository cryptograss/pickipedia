<?php
/**
 * Clips (src/Clips.php): which lines play a clip, and the address a reader's browser is given.
 *
 * Run from the extension root:  php tests/check-clips.php
 */

namespace {
	require dirname( __DIR__ ) . '/src/Clips.php';

	use MediaWiki\Extension\PickiPediaContent\Clips;

	$failures = 0;
	function check( string $name, bool $ok, string $detail = '' ): void {
		global $failures;
		if ( !$ok ) {
			$failures++;
		}
		echo ( $ok ? '  ok   ' : '  FAIL ' ) . $name . ( !$ok && $detail ? "\n       $detail" : '' ) . "\n";
	}

	$known = [ 'huh' => 'HUH', 'separate-incidents' => 'SEP', "goy's" => 'GOY' ];
	$play = static fn ( string $n, string $w = '' ) => isset( $known[$n] ) ? $known[$n] . ( $w !== '' ? "@$w" : '' ) : null;
	$lines = static fn ( string $t ) => Clips::lines( $t, $play );

	check( 'a line of its own plays', $lines( "Before.\n/clips huh\nAfter." ) === "Before.\nHUH\nAfter." );
	check( '/clip, as the emergents write it', $lines( '/clip huh' ) === 'HUH' );
	check( 'a name as written in capitals', $lines( '/clips Huh' ) === 'HUH' );
	check( 'trailing space', $lines( "/clips huh  \nx" ) === "HUH\nx" );
	check( 'hyphens', $lines( '/clips separate-incidents' ) === 'SEP' );
	check( 'an apostrophe', $lines( "/clips goy's" ) === 'GOY' );
	check( 'two on two lines', $lines( "/clips huh\n/clip separate-incidents" ) === "HUH\nSEP" );
	check( 'a name no clip has stays as written', $lines( "/clips nope\n" ) === "/clips nope\n" );
	check( 'mid-sentence stays words', $lines( 'Say /clips huh to play it.' ) === 'Say /clips huh to play it.' );
	check( 'indented stays words', $lines( ' /clips huh' ) === ' /clips huh' );
	check( '"/clips save" stays words', $lines( '/clips save huh https://x' ) === '/clips save huh https://x' );
	check( 'no clip line, untouched', $lines( "plain\ntext" ) === "plain\ntext" );

	check( 'a width after the name', $lines( '/clips huh 200px' ) === 'HUH@200px' );
	check( 'a bare number of pixels', $lines( '/clip huh 200' ) === 'HUH@200' );
	check( 'a share of the column', $lines( '/clips huh 50%' ) === 'HUH@50%' );
	check( 'something else after the name stays words', $lines( '/clips huh big' ) === '/clips huh big' );

	foreach ( [ '200' => '200px', '200px' => '200px', ' 12em ' => '12em', '50%' => '50%', '10rem' => '10rem',
		'' => '', '0' => '', 'big' => '', '200px; color: red' => '', '-5px' => '', '12345' => '' ] as $asked => $css ) {
		check( 'width ' . json_encode( $asked ) . ' is ' . json_encode( $css ), Clips::width( (string)$asked ) === $css,
			Clips::width( (string)$asked ) );
	}

	$public = 'https://magenta.cryptograss.live';
	check( "magenta's path, as a browser reaches it",
		Clips::absolute( '/moods/media/abc.mp4', $public ) === 'https://magenta.cryptograss.live/moods/media/abc.mp4' );
	check( 'a full address kept', Clips::absolute( 'https://x.example/a.mp4', $public ) === 'https://x.example/a.mp4' );
	check( 'a slash at the end of the base', Clips::absolute( '/m.mp4', "$public/" ) === "$public/m.mp4" );

	echo $failures === 0 ? "\nAll checks passed.\n" : "\n$failures FAILED\n";
	exit( $failures ? 1 : 0 );
}
