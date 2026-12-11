<?php
/**
 * Checks for {{#downloadflac:}}'s buttons (src/CutFlac.php), runnable without
 * a wiki: php extensions/PickiPediaReleases/tests/check-cut-flac.php
 */

require __DIR__ . '/../src/OnTheRecord.php';
require __DIR__ . '/../src/ReleaseDownload.php';
require __DIR__ . '/../src/CutFlac.php';

use MediaWiki\Extension\PickiPediaReleases\CutFlac;

$failures = 0;
function check( bool $ok, string $what ): void {
	global $failures;
	echo ( $ok ? 'ok   ' : 'FAIL ' ) . $what . "\n";
	if ( !$ok ) {
		$failures++;
	}
}

// Victory, as its Release page has it (trimmed), and 4masks, the record it names.
$victory = 'QmZunwcFkZfUc3LS6XxSpXdCSUGzJEdumxBQxjushdGjqQ';
$ogg = 'QmXAXcTTas9BiabWezaReFsoCrzZJdqUHXZfbLt6R17DK2';
$masks = 'QmUWtV7fG1K9pM5TQSf5c38vmh9MtU6p3VNQuzaxvYr6ep';
$track = [
	'encodings' => [ 'flac' => $victory, 'ogg' => $ogg ],
	'encoding_sizes' => [ 'flac' => 23574754, 'ogg' => 6201709 ],
	'file_type' => 'audio/flac', 'parent_release' => $masks, 'release_type' => 'track',
	'title' => 'Victory', 'track_number' => 10,
];
$record = [
	'title' => 'Justin Myles Holmes - 4masks (RC1)', 'release_type' => 'record',
	'tracks' => [
		[ 'cid' => 'QmXJ8Ko7nx4SDrvRh3J5AZDjHf46UWbW3SaVymRhEhqHBv', 'title' => 'Silver 44', 'track_number' => 1 ],
		[ 'cid' => $victory, 'title' => 'Victory', 'track_number' => 10 ],
	],
];
$gateway = 'https://ipfs.delivery-kid.cryptograss.live/ipfs/';
$out = CutFlac::render( $track, $victory, $record, $masks );

check( strpos( $out, "\n" ) === false, 'one line, so no stray paragraphs inside the div' );
check(
	strpos( $out, '[' . $gateway . $victory . '?filename=10-Victory.flac&download=true <span' ) !== false,
	'the track: its flac by its own CID, named as in its record\'s folder, sent as an attachment'
);
check( strpos( $out, 'Download this track (flac)</span>] <span style="color:#2d5016;">&middot; 24 MB</span>' ) !== false, 'in Justin\'s words, with its size' );
check(
	strpos( $out, '[' . $gateway . $masks . '/flac?format=tar&filename='
		. 'Justin%20Myles%20Holmes%20-%204masks%20%28RC1%29%20%28flac%29.tar&download=true <span' ) !== false,
	'the record: its flac folder as one tar, under the record\'s name'
);
check( strpos( $out, 'Download this whole dang record (flac)</span>] <span style="color:#2d5016;">&middot; 2 tracks, one .tar</span>' ) !== false,
	'in his words too, with how many tracks' );
check( strpos( $out, $ogg ) === false, 'the ogg is not offered: it is what plays' );
check( substr_count( $out, 'border:1px solid #9aa895; background:#f1f4ef;' ) === 2 && substr_count( $out, 'color:#2d5016;' ) === 4 && strpos( $out, 'pp-qualifier' ) === false,
	'drawn as the pills of the record\'s row are, so night colours them as it does those' );

// A track on no record, or on a record that does not list it: its own button only.
$alone = CutFlac::render( $track, $victory, [], '' );
check( strpos( $alone, 'Download this track (flac)' ) !== false && strpos( $alone, 'whole dang record' ) === false, 'a cut on no record has the one button' );
$unlisted = CutFlac::render( $track, $victory, [ 'title' => 'Vowel Sounds', 'tracks' => [] ], $masks );
check( strpos( $unlisted, 'whole dang record' ) === false, 'a record that lists no tracks (the encrypted one) has no folder to hand over' );
$other = CutFlac::render( $track, $victory, [ 'title' => 'X', 'tracks' => [ [ 'cid' => 'QmSomeOtherTrackOfThisRecord000000000000000000', 'title' => 'Y' ] ] ], $masks );
check( strpos( $other, 'whole dang record' ) === false, 'nor one that does not list this track' );

// No flac, no buttons.
check( CutFlac::render( [ 'encodings' => [ 'ogg' => $ogg ], 'title' => 'Ogg only' ], $ogg, $record, $masks ) === '', 'a track with no flac has none' );
check( CutFlac::render( [ 'file_type' => 'video/mp4', 'title' => 'A video' ], $victory, [], '' ) === '', 'nor has a video' );
check( CutFlac::render( [], $victory, [], '' ) === '', 'nor a Release that says nothing' );

// A Release that is itself the flac, with no encodings listed: the page's own CID, and its file size.
$bare = CutFlac::trackFlac( [ 'file_type' => 'audio/flac', 'file_size' => 1500000000, 'title' => 'Long One' ], $victory );
check( $bare && $bare['href'] === $gateway . $victory . '?filename=Long%20One.flac&download=true' && $bare['size'] === '1.5 GB',
	'a Release that is the flac itself: by the page\'s CID, no number, its size' );

// Nothing typed into a Release page gets out of the link or the name.
$odd = CutFlac::trackFlac( [ 'encodings' => [ 'flac' => $victory ], 'title' => "../Barlow's [Jig] | {{x}}\n<b>", 'track_number' => '6' ], $victory );
check( $odd['name'] === "06--Barlow's [Jig] - {{x}} -b-.flac", 'a name no filesystem refuses, with no way up a folder: ' . $odd['name'] );
check( !preg_match( '/[\s\[\]{}|<>"\']/', $odd['href'] ), 'and an address with nothing in it that ends a wikitext link' );
$oddOut = CutFlac::render( [ 'encodings' => [ 'flac' => $victory ], 'title' => 'T "q" [x]' ], $victory, [], '' );
check( strpos( $oddOut, 'title="T -q- &#91;x&#93;.flac"' ) !== false, 'the name in the button\'s title is escaped' );
check( CutFlac::trackFlac( [ 'encodings' => [ 'flac' => 'not a cid]] {{x}}' ] ], $victory ) === null, 'a flac "CID" that is not one is no link' );
check( CutFlac::recordFlac( $record, 'Qm]]|bad', $victory ) === null, 'nor is a record\'s' );
check( CutFlac::fileName( ' . ' ) === 'track' && CutFlac::fileName( '', 'record' ) === 'record', 'a name of nothing falls back' );
check( CutFlac::sizeSaid( 6201709 ) === '6 MB' && CutFlac::sizeSaid( 900 ) === '1 kB' && CutFlac::sizeSaid( 0 ) === '' && CutFlac::sizeSaid( 'x' ) === '',
	'sizes as a person says them' );

echo $failures ? "\n$failures check(s) failed.\n" : "\nAll checks passed.\n";
exit( $failures ? 1 : 0 );
