<?php
/**
 * <epk> (src/Epk.php), without a wiki:  php tests/check-epk.php
 */

require dirname( __DIR__ ) . '/src/Epk.php';

use MediaWiki\Extension\PickiPediaContent\Epk;

$failures = 0;
function check( string $name, bool $ok, string $detail = '' ): void {
	global $failures;
	if ( !$ok ) {
		$failures++;
	}
	echo ( $ok ? '  ok   ' : '  FAIL ' ) . $name . ( !$ok && $detail ? "\n       $detail" : '' ) . "\n";
}

$s = Epk::settings( "\nstyle: 2027-tour\nname: Justin Holmes\nrecord: 4masks | /rabbithole/?record=Qm | a.png\n"
	. "not a setting\nempty:\nrecord: Vowel Sounds | /bacon?m=x | b.png\nemail: a@b.c\n" );
check( 'a key is a string', $s['style'] === '2027-tour' && $s['name'] === 'Justin Holmes', json_encode( $s ) );
check( 'record is a list, in order', $s['record'] === [ '4masks | /rabbithole/?record=Qm | a.png', 'Vowel Sounds | /bacon?m=x | b.png' ] );
check( 'lines without a key, and empty values, are left out', !isset( $s['empty'] ) && count( $s ) === 4, json_encode( $s ) );
check( 'one record is still a list', Epk::settings( 'record: x' ) === [ 'record' => [ 'x' ] ] );

check( 'a user\'s EPKs page has a kit', Epk::kitPath( 2, 'JMyles/EPKs/2027_tour' ) === '/epks/JMyles/2027_tour' );
check( 'another page has none', Epk::kitPath( 0, 'JMyles/EPKs/2027_tour' ) === null && Epk::kitPath( 2, 'JMyles/2027' ) === null
	&& Epk::kitPath( 2, 'JMyles/EPKs/a/b' ) === null );

$html = Epk::render( "name: <script>x</script>\nlink: A \"quote\" | https://x", '/epks/JMyles/a' );
check( 'nothing in it is markup', strpos( $html, '<script>' ) === false );
preg_match( '/data-epk="([^"]*)"/', $html, $m );
$back = json_decode( html_entity_decode( $m[1] ?? '', ENT_QUOTES ), true );
check( 'the settings ride along as JSON', ( $back['name'] ?? '' ) === '<script>x</script>' && ( $back['link'][0] ?? '' ) === 'A "quote" | https://x', $m[1] ?? '' );
check( 'it links the kit', strpos( $html, 'href="/epks/JMyles/a"' ) !== false );

echo $failures ? "\n$failures failed\n" : "\nall passed\n";
exit( $failures ? 1 : 0 );
