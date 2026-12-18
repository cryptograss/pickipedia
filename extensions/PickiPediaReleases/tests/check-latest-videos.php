<?php
/**
 * Checks for {{#latestvideos:}}'s thumbs (src/LatestVideos.php), runnable
 * without a wiki: php extensions/PickiPediaReleases/tests/check-latest-videos.php
 */

require __DIR__ . '/../src/LatestVideos.php';

use MediaWiki\Extension\PickiPediaReleases\LatestVideos;

$failures = 0;
function check( bool $ok, string $what ): void {
	global $failures;
	echo ( $ok ? 'ok   ' : 'FAIL ' ) . $what . "\n";
	if ( !$ok ) {
		$failures++;
	}
}

// Dragon Roost Island, as its Release page has it (trimmed).
$dragon = 'QmehWUaSJp8vJM2vc2oJkjeLbs54sAY78HEn6ArSNw1Q3Z';
$video = [
	'release_type' => 'video', 'file_type' => 'video/mp4',
	'title' => "Justin Holmes' immutable_strings: Dragon Roost Island (live at EthDenver)",
	'transcode' => [ 'poster' => 'poster.jpg' ], 'upload_blockheight' => 26638738,
];
$e = LatestVideos::entry( $video, $dragon, 4134 );
check( $e !== null, 'a video with a poster is a thumb' );
check( $e['poster'] === LatestVideos::GATEWAY . $dragon . '/poster.jpg', 'its poster is in its own folder, on the gateway' );
check( $e['newness'] === [ 26638738, 4134 ], 'its newness is its upload block, then its page' );

check( LatestVideos::entry( [ 'file_type' => 'video' ] + $video, $dragon ) !== null, "a Blue Railroad's bare \"video\" is a video" );
check( LatestVideos::entry( [ 'release_type' => 'record', 'file_type' => 'audio/flac' ] + $video, $dragon ) === null, 'a record is not' );
check( LatestVideos::entry( [ 'transcode' => [] ] + $video, $dragon ) === null, 'a video with no poster has no thumb' );
check( LatestVideos::entry( [ 'content_warning' => 'Flashing lights' ] + $video, $dragon ) === null, 'a video with a content warning has no thumb' );
check( LatestVideos::entry( [ 'content_warning' => '  ' ] + $video, $dragon ) !== null, 'a blank content warning is none' );
check( LatestVideos::entry( $video, 'not a cid/../x' ) === null, 'a name that is not a CID has no thumb' );
check( LatestVideos::entry( [ 'title' => '' ] + $video, $dragon )['title'] === 'A video', 'a video with no title is "A video"' );
$bafy = 'Bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi';
check( str_contains( LatestVideos::entry( $video, $bafy )['poster'], strtolower( $bafy ) . '/poster.jpg' ), 'a Bafy CID is lowercased, as the gateway names it' );
check( str_ends_with( LatestVideos::entry( [ 'transcode' => [ 'poster' => 'hls/a b.jpg' ] ] + $video, $dragon )['poster'], '/hls/a%20b.jpg' ), "a poster's path keeps its slashes and escapes the rest" );

// Newest first, by upload block, then page.
$a = [ 'newness' => [ 100, 5 ], 'cid' => 'a' ];
$b = [ 'newness' => [ 300, 1 ], 'cid' => 'b' ];
$c = [ 'newness' => [ 0, 9 ], 'cid' => 'c' ];
$d = [ 'newness' => [ 300, 2 ], 'cid' => 'd' ];
check( array_column( LatestVideos::newest( [ $a, $b, $c, $d ], 3 ), 'cid' ) === [ 'd', 'b', 'a' ], 'newest first, three of four' );
check( LatestVideos::newest( [ $a ], 0 ) === [], 'none asked, none given' );

// The HTML.
check( LatestVideos::render( [] ) === '', 'no videos, nothing drawn' );
$hostile = [ 'title' => '<script>"x"</script>', 'poster' => 'https://g/x"onerror="y', 'href' => '/wiki/Release:Qm"x' ];
$html = LatestVideos::render( [ $hostile ] );
check( !str_contains( $html, '<script>' ) && !str_contains( $html, '"onerror' ) && !str_contains( $html, 'Qm"x' ), 'titles, posters and links are escaped' );
$html = LatestVideos::render( [ $e + [ 'href' => '/wiki/Release:' . $dragon ] ] );
check( substr_count( $html, 'class="pp-latest-video"' ) === 1, 'one video, one thumb' );
check( str_contains( $html, 'href="/wiki/Release:' . $dragon . '"' ), 'the thumb goes to its Release page' );
check( str_contains( $html, 'Dragon Roost Island' ) && str_contains( $html, 'loading="lazy"' ), 'its title shows, its poster loads lazily' );
check( str_contains( $html, 'color:#2b1d12' ), "the title is in the front page's ink, which night turns" );

echo $failures ? "\n$failures failed\n" : "\nall passed\n";
exit( $failures ? 1 : 0 );
