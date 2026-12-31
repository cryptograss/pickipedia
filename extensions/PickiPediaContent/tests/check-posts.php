<?php
/**
 * A post's rules (src/Posts/Post.php), without a wiki: which titles are
 * posts, how a title reads as a headline, where a post stands in its series,
 * what the rail lists, what is lifted from its body, and what is kept of
 * what magenta says about its tiding.
 *
 *   php tests/check-posts.php
 */

require dirname( __DIR__ ) . '/src/Posts/Post.php';

use MediaWiki\Extension\PickiPediaContent\Posts\Post;

$failures = 0;
function check( string $name, bool $ok, string $detail = '' ): void {
	global $failures;
	if ( !$ok ) {
		$failures++;
	}
	echo ( $ok ? '  ok   ' : '  FAIL ' ) . $name . ( !$ok && $detail ? "\n       $detail" : '' ) . "\n";
}
function same( string $name, $got, $want ): void {
	$say = static fn ( $v ) => json_encode( $v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
	check( $name, $got === $want, 'got ' . $say( $got ) . "\n       not " . $say( $want ) );
}

echo "Which titles are posts\n";
same( "somebody's subpage is", Post::isPostTitle( 'JMyles/My Long Forgotten Dream' ), true );
same( 'and one of a series', Post::isPostTitle( 'JMyles/letters-to-emergents/13' ), true );
same( 'a user page is not', Post::isPostTitle( 'JMyles' ), false );
same( 'nor a title that only ends in a slash', Post::isPostTitle( 'JMyles/' ), false );
same( 'nor one that starts with one', Post::isPostTitle( '/My Long Forgotten Dream' ), false );
same( "an invitation's attestations are not", Post::isPostTitle( 'JMyles/Attestations/invite-record' ), false );
same( 'nor their index', Post::isPostTitle( 'JMyles/Attestations' ), false );
same( 'a post that only begins with the word is', Post::isPostTitle( 'JMyles/Attestations of a picker' ), true );
same( 'a press kit is not', Post::isPostTitle( 'JMyles/EPKs/2027-tour' ), false );
same( 'a shelf of kept rabbitholes is not', Post::isPostTitle( 'SkymanJenkins/Rabbitholes' ), false );
same( 'nor the lines behind it', Post::isPostTitle( 'SkymanJenkins/Rabbitholes/shelf' ), false );
same( "a user's script is not", Post::isPostTitle( 'JMyles/common.js' ), false );
same( 'nor their stylesheet', Post::isPostTitle( 'JMyles/monobook.CSS' ), false );
same( 'nor their data', Post::isPostTitle( 'JMyles/things.json' ), false );

echo "\nA title, taken apart\n";
same( 'one of a series', Post::parts( 'JMyles/letters-to-emergents/13' ),
	[ 'user' => 'JMyles', 'path' => [ 'letters-to-emergents', '13' ], 'leaf' => '13', 'parent' => 'letters-to-emergents' ] );
same( 'a post on its own has nothing above it', Post::parts( 'JMyles/My Long Forgotten Dream' )['parent'], null );

echo "\nHow a title reads\n";
same( 'hyphens become words', Post::humanize( 'letters-to-emergents' ), 'Letters to emergents' );
same( 'so do underscores', Post::humanize( 'field_notes' ), 'Field notes' );
same( 'a title already in words is left alone', Post::humanize( "You can't spell 'copyright' without 'cop'" ),
	"You can't spell 'copyright' without 'cop'" );
same( 'so is a hyphen among words', Post::humanize( 'A well-kept secret' ), 'A well-kept secret' );
same( 'a numbered part takes its series for a headline',
	Post::headline( Post::parts( 'JMyles/letters-to-emergents/13' ), true ), 'Letters to emergents, № 13' );
same( 'a named part is its own headline',
	Post::headline( Post::parts( 'JMyles/letters-to-emergents/On memory' ), true ), 'On memory' );
same( 'a slash in a title that is no series stays in it', Post::headline( Post::parts( 'JMyles/AC/DC' ), false ), 'AC/DC' );
same( 'a post on its own is its own name', Post::headline( Post::parts( 'JMyles/My Long Forgotten Dream' ), true ),
	'My Long Forgotten Dream' );

echo "\nHow long it takes\n";
same( 'words are counted, styles and scripts are not',
	Post::wordCount( '<p>One two <b>three</b></p><style>.a { b: c }</style><script>var four = 5;</script><p>four</p>' ), 4 );
same( 'words either side of a tag are two', Post::wordCount( '<p>end</p><p>start</p>' ), 2 );
same( 'never less than a minute', Post::minutes( 0 ), 1 );
same( 'about 230 words a minute', [ Post::minutes( 230 ), Post::minutes( 460 ), Post::minutes( 1900 ) ], [ 1, 2, 8 ] );

echo "\nWhere it stands in its series\n";
$n = Post::neighbours( [ '10', '2', '1', '13', '2' ], '2' );
same( 'numbers in number order, each once', $n['order'], [ '1', '2', '10', '13' ] );
same( 'its place, and what is either side', [ $n['index'], $n['count'], $n['prev'], $n['next'] ], [ 2, 4, '1', '10' ] );
$n = Post::neighbours( [ '1', '2' ], '1' );
same( 'the first has nothing before it', [ $n['prev'], $n['next'] ], [ null, '2' ] );
same( 'one that is not among them has no place', Post::neighbours( [ '1', '2' ], '7' )['index'], 0 );

echo "\nWhat the rail lists\n";
$rows = [
	[ 'path' => 'My Long Forgotten Dream', 'created' => '20260129000000' ],
	[ 'path' => 'Through Russian Passport Control With A Song', 'created' => '20260401000000' ],
	[ 'path' => 'letters-to-emergents', 'created' => '20251001000000' ],
	[ 'path' => 'letters-to-emergents/1', 'created' => '20251002000000' ],
	[ 'path' => 'letters-to-emergents/2', 'created' => '20261025000000' ],
];
$shelf = Post::shelf( $rows, 'My Long Forgotten Dream', 20 );
same( 'the rest, newest first, a series as one line with its parts counted', $shelf['items'], [
	[ 'path' => 'letters-to-emergents', 'title' => 'Letters to emergents', 'created' => '20261025000000', 'count' => 2 ],
	[ 'path' => 'Through Russian Passport Control With A Song', 'title' => 'Through Russian Passport Control With A Song',
		'created' => '20260401000000', 'count' => 0 ],
] );
same( 'a part of a series is not shown its own series',
	array_column( Post::shelf( $rows, 'letters-to-emergents/1', 20 )['items'], 'path' ),
	[ 'Through Russian Passport Control With A Song', 'My Long Forgotten Dream' ] );
$orphans = [ [ 'path' => 'notes/b', 'created' => '2' ], [ 'path' => 'notes/a', 'created' => '1' ] ];
same( 'a series with no page of its own opens at its first part',
	Post::shelf( $orphans, 'Elsewhere', 20 )['items'][0]['path'], 'notes/a' );
$hidden = array_merge( $rows, [ [ 'path' => 'A Draft For Friends', 'created' => '20261201000000', 'unlisted' => true ],
	[ 'path' => 'letters-to-emergents/3', 'created' => '20261202000000', 'unlisted' => true ] ] );
same( 'an __UNLISTED__ post is not on the rail, nor counted in its series',
	Post::shelf( $hidden, 'My Long Forgotten Dream', 20 )['items'], Post::shelf( $rows, 'My Long Forgotten Dream', 20 )['items'] );
same( 'what the lists show, unlisted ones left out', array_column( Post::listed( $hidden ), 'path' ), array_column( $rows, 'path' ) );
$under = array_merge( $rows, [ [ 'path' => 'A Draft For Friends', 'created' => '20261201000000', 'unlisted' => true ],
	[ 'path' => 'A Draft For Friends/2', 'created' => '20261202000000' ],
	[ 'path' => 'A Draft For Friends/2/notes', 'created' => '20261203000000' ] ] );
same( "what's under an unlisted post is unlisted too", array_column( Post::listed( $under ), 'path' ),
	array_column( $rows, 'path' ) );
same( 'and is not on the rail', Post::shelf( $under, 'My Long Forgotten Dream', 20 )['items'],
	Post::shelf( $rows, 'My Long Forgotten Dream', 20 )['items'] );
same( 'read from inside an unlisted series, its parts still list',
	array_column( Post::listed( $under, 'A Draft For Friends/2' ), 'path' ),
	array_merge( array_column( $rows, 'path' ), [ 'A Draft For Friends', 'A Draft For Friends/2', 'A Draft For Friends/2/notes' ] ) );
same( 'a name that only begins the same is not under it',
	array_column( Post::listed( [ [ 'path' => 'foo', 'created' => '1', 'unlisted' => true ], [ 'path' => 'foobar', 'created' => '2' ] ] ), 'path' ),
	[ 'foobar' ] );
same( 'a part marked on its own is still left out, read from inside its series',
	array_column( Post::listed( $hidden, 'letters-to-emergents/1' ), 'path' ), array_column( $rows, 'path' ) );
$cut = Post::shelf( $rows, 'My Long Forgotten Dream', 1 );
same( 'cut to size, and says how many there are', [ count( $cut['items'] ), $cut['total'] ], [ 1, 2 ] );

echo "\nA picture too wide to stand beside the words\n";
$fig = static fn ( string $class, int $w, string $type = 'mw:File/Thumb' ) => '<figure class="' . $class . '" typeof="' . $type
	. '"><a href="/wiki/File:X.png" class="mw-file-description"><img src="/x.png" width="' . $w . '" height="83" class="mw-file-element"></a>'
	. '<figcaption>A caption</figcaption></figure>';
same( 'put left at 600px: on its own line', str_contains( Post::widen( $fig( 'mw-halign-left', 600 ) ), 'class="bs-wide mw-halign-left"' ), true );
same( 'put right at 400px: the same', str_contains( Post::widen( $fig( 'mw-halign-right', 400, 'mw:File/Frame' ) ), 'class="bs-wide ' ), true );
same( 'a thumb with no side given, 600px: the same', str_contains( Post::widen( $fig( 'mw-default-size', 600 ) ), 'bs-wide' ), true );
same( 'left at 300px: still beside the words', Post::widen( $fig( 'mw-halign-left', 300 ) ), $fig( 'mw-halign-left', 300 ) );
same( 'centred, however wide: already alone', Post::widen( $fig( 'mw-halign-center', 900 ) ), $fig( 'mw-halign-center', 900 ) );
same( 'none, however wide: already alone', Post::widen( $fig( 'mw-halign-none', 900 ) ), $fig( 'mw-halign-none', 900 ) );
same( 'a frameless picture with no side: in line, left alone', Post::widen( $fig( 'mw-default-size', 600, 'mw:File/Frameless' ) ),
	$fig( 'mw-default-size', 600, 'mw:File/Frameless' ) );
same( 'two figures: each on its own', substr_count( Post::widen( $fig( 'mw-halign-left', 600 ) . '<p>Words.</p>' . $fig( 'mw-halign-left', 200 ) ), 'bs-wide' ), 1 );

echo "\nWhat a post hands its masthead\n";
same( 'the line under the headline, its markup kept',
	Post::sourced( '<p>Before.</p><p class="pp-dek-source">A <i>line</i> under it.</p>', 'pp-dek-source' ), 'A <i>line</i> under it.' );
same( 'the line over it, among other classes',
	Post::sourced( '<div class="note pp-kicker-source wide"> Field notes </div>', 'pp-kicker-source' ), 'Field notes' );
same( 'a longer class is another class', Post::sourced( '<p class="pp-dek-source-old">No.</p>', 'pp-dek-source' ), null );
same( 'an empty one is none', Post::sourced( '<p class="pp-dek-source"> </p>', 'pp-dek-source' ), null );
same( 'and most posts have none', Post::sourced( '<p>Just words.</p>', 'pp-dek-source' ), null );
echo "\nWhere the large first letter stands\n";
$long = str_repeat( 'Words enough to be a paragraph and not a line. ', 3 );
$wrap = static fn ( string $inside ) => '<div class="mw-content-ltr mw-parser-output" lang="en" dir="ltr">' . $inside . '</div>';
$capOf = static function ( string $inside ) use ( $wrap ) {
	$html = Post::capped( $wrap( $inside ) );
	return preg_match( '#<p class="(?:[^"]* )?bs-cap"[^>]*>(.{0,12})#s', $html, $m ) ? $m[1] : null;
};
same( 'on the paragraph a post opens with', $capOf( "<p>A $long</p><p>B $long</p>" ), 'A Words enou' );
same( 'not on a line above it', $capOf( "<p>Work-in-progress</p><p>B $long</p>" ), 'B Words enou' );
same( 'nor on a note set off by a rule, however long', $capOf( "<p><i>N $long</i></p><hr><p>B $long</p>" ), 'B Words enou' );
same( 'nor on what the masthead says', $capOf( "<div class=\"pp-kicker-source\">K</div><p class=\"pp-dek-source\">D $long</p><p>B $long</p>" ), 'B Words enou' );
same( 'a post of one line has none', $capOf( '<p>or: in defense of something</p>' ), null );
same( 'nor one that opens with a video and a heading',
	$capOf( "<div class=\"hls-video-player\"></div><div class=\"mw-heading mw-heading2\"><h2>One</h2></div><p>B $long</p>" ), null );
same( 'a list or a picture between is no heading', $capOf( "<p>A line.</p><ul><li>$long</li></ul><figure><img src=\"x\"></figure><p>B $long</p>" ), 'B Words enou' );
same( 'a paragraph inside something else is not the post\'s own', $capOf( "<blockquote><p>Q $long</p></blockquote><p>B $long</p>" ), 'B Words enou' );
same( 'what is in a comment or a style is not markup',
	$capOf( "<!-- <p>C $long</p> --><style>p > a { color: red }</style><p>B $long</p>" ), 'B Words enou' );
same( 'the last paragraph can be it', $capOf( "<p>A line.</p><p>B $long</p>" ), 'B Words enou' );
same( 'its other classes are kept', Post::capped( $wrap( "<p class=\"lede\" id=\"x\">A $long</p>" ) ),
	$wrap( "<p class=\"lede bs-cap\" id=\"x\">A $long</p>" ) );
same( 'and a page with no post in it is left as it is', Post::capped( "<p>A $long</p>" ), "<p>A $long</p>" );
check( 'the stylesheet sets the letter there and nowhere else',
	substr_count( file_get_contents( __DIR__ . '/../resources/skins.broadside/prose.css' ), '::first-letter' ) === 2
	&& substr_count( file_get_contents( __DIR__ . '/../resources/skins.broadside/prose.css' ), 'p.bs-cap::first-letter' ) === 2 );

echo "\nWhat the masthead is given\n";
same( 'the line a post writes over its headline, as words',
	Post::ownKicker( "<div class=\"pp-kicker-source\"> Field <i>notes</i> &amp;\n more </div><p>Words.</p>" ), 'Field notes & more' );
same( 'one with nothing to say is none, so its series is named', Post::ownKicker( '<div class="pp-kicker-source"><br></div>' ), null );
same( 'and a post that writes none has none', Post::ownKicker( '<p>Just words.</p>' ), null );

echo "\nIts videos\n";
$wide = 'QmXet6QwZ7qdtDn89Kn4fzdm7LugpcmQoSzchdij4V3DLB';
$tall = 'QmS3QEZFa1c75BBa9vwNEsXkS6GBmS75Cs6RyDJBXqRx8a';
$unknown = 'QmT8uxcZVGNud3uiMz26h1EnxffhUJuNo8bRV6fgkSyTLP';
$player = static fn ( $cid ) => '<div class="hls-video-player" data-cid="' . $cid . '" data-start=""></div>';
$html = $player( $wide ) . '<p>Words.</p>' . $player( $tall ) . $player( $wide ) . $player( $unknown );
same( 'each once, in order', Post::videoCids( $html ), [ $wide, $tall, $unknown ] );
$shaped = Post::shapeVideos( $html, [ $wide => [ 1920, 1080 ], $tall => [ 720, 1280 ], 'QmNotHere' => [ 1, 1 ] ] );
check( 'a video whose release says its size keeps that shape before any script',
	substr_count( $shaped, '<div class="hls-video-player" style="--bs-ar:1920/1080" data-cid="' . $wide . '"' ) === 2, $shaped );
check( 'one taller than wide is marked upright',
	str_contains( $shaped, '<div class="hls-video-player is-upright" style="--bs-ar:720/1280" data-cid="' . $tall . '"' ), $shaped );
check( 'one nothing is known about is left alone', str_contains( $shaped, $player( $unknown ) ), $shaped );
same( 'nothing known, nothing changed', Post::shapeVideos( $html, [] ), $html );
same( 'a size of nothing is not a shape', Post::shapeVideos( $player( $wide ), [ $wide => [ 0, 1080 ] ] ), $player( $wide ) );
same( 'what the transcode made, before what was uploaded',
	Post::videoShape( [ 'transcode' => [ 'output_width' => 1280, 'output_height' => 720 ], 'width' => 3840, 'height' => 2160 ] ), [ 1280, 720 ] );
same( 'what was uploaded, where no transcode says', Post::videoShape( [ 'width' => '720', 'height' => '1280' ] ), [ 720, 1280 ] );
same( 'a release that says neither has no shape', [ Post::videoShape( [] ), Post::videoShape( [ 'width' => 0, 'height' => 9 ] ) ], [ null, null ] );

echo "\nWho wrote it\n";
same( "their page's first picture",
	Post::firstFile( "{{#set:\n|Display Name=justinholmes.eth\n}}\n[[File:Justin-in-berlin-with-overkilt.jpg|right|thumb|400px]]\n[[File:Other.png]]" ),
	'Justin-in-berlin-with-overkilt.jpg' );
same( 'not one commented out', Post::firstFile( '<!-- [[File:Old.jpg]] --> [[Image: New.png |thumb]]' ), 'New.png' );
same( 'a page with no picture', Post::firstFile( 'Hey. I am a picker.' ), '' );
same( 'their name on magenta', Post::magentaName( "{{Magenta person|justin|Justin}}\n\nHey." ), 'justin' );
same( 'however the template is written', Post::magentaName( '{{ Magenta_person | RJ }}' ), 'rj' );
same( 'or none', Post::magentaName( '{{Person|name=Justin}}' ), '' );

echo "\nThe track a song's page plays\n";
$songPage = '<p><a href="/rabbithole/?track=' . $tall . '">Silver 44</a></p>'
	. '<div class="pp-listen-stack"><span class="pp-listen pp-listen-rh"><a class="external" href="/rabbithole/?track=' . $wide . '&amp;from=song">Listen in Rabbithole</a></span></div>';
$links = Post::listenLinks( $songPage );
same( "its own listen button first, though the record's other tracks are linked above it", $links,
	[ '/rabbithole/?track=' . $wide . '&from=song', '/rabbithole/?track=' . $tall ] );
same( 'so the track is its own', Post::trackIn( $links ), $wide );
same( 'a track among other parameters', Post::trackIn( [ 'https://pickipedia.xyz/rabbithole/?record=' . $tall . '&track=' . $wide . '#t=10' ] ), $wide );
same( 'a name is not a track, nor is another page', Post::trackIn( [ '/rabbithole/?track=august', '/wiki/Song:August' ] ), '' );

echo "\nWhat is charted in Rabbithole\n";
$parts = [ '0' => [ 'part' => 'intro' ], '7.2' => [ 'part' => 'A' ] ];
same( 'a timeline of parts', Post::charted( [ 'timeline' => $parts, 'ensemble' => [] ] ), true );
same( 'the empty one a new metadata page has', Post::charted( [ 'timeline' => [], 'ensemble' => [] ] ), false );
same( 'one entry is no chart', Post::charted( [ 'timeline' => [ '0' => [ 'part' => 'intro' ] ] ] ), false );
same( "arthel's tree: the first version's first release",
	Post::charted( [ 'studio_versions' => [ 'v1' => [ 'a record' => [ 'rabbithole' => [ 'timeline' => $parts ] ] ] ] ] ), true );
same( 'the tree with nothing charted in it',
	Post::charted( [ 'studio_versions' => [ 'v1' => [ 'a record' => [ 'ensemble' => [ 'a picker' => 'guitar' ] ] ] ] ] ), false );
same( 'a page with an ensemble is read flat, as Rabbithole reads it, whatever tree it also has',
	Post::charted( [ 'ensemble' => [ 'a picker' => 'guitar' ],
		'studio_versions' => [ 'v1' => [ 'a record' => [ 'rabbithole' => [ 'timeline' => $parts ] ] ] ] ] ), false );
same( 'so is one whose timeline is there and empty',
	Post::charted( [ 'timeline' => [], 'studio_versions' => [ 'v1' => [ 'a record' => [ 'rabbithole' => [ 'timeline' => $parts ] ] ] ] ] ), false );
same( 'a timeline that is only a word is no chart', Post::charted( [ 'timeline' => 'soon' ] ), false );
same( 'nor is nothing, or what is no YAML map', [ Post::charted( null ), Post::charted( 'timeline' ), Post::charted( [] ) ], [ false, false, false ] );

echo "\nWhat magenta says of its tiding\n";
$magenta = 'https://magenta.pickipedia.xyz';
$tiding = $magenta . '/tidings/3f0c5a52-1111-4222-8333-444455556666/';
same( 'not a tiding', Post::tiding( [ 'tiding' => null ], $magenta ), null );
same( 'no answer at all', [ Post::tiding( null, $magenta ), Post::tiding( 'tiding', $magenta ) ], [ null, null ] );
same( "a tiding somewhere else is not magenta's", Post::tiding( [ 'tiding' => 'https://example.com/tidings/1/' ], $magenta . '/' ), null );
same( 'a tiding nothing more is said of (a magenta older than ?recent)', Post::tiding( [ 'tiding' => $tiding, 'id' => 'x', 'words' => 'w' ], $magenta ),
	[ 'url' => $tiding, 'title' => '', 'score' => 0, 'comments' => 0, 'said' => [] ] );
$found = Post::tiding( [
	'tiding' => $tiding, 'title' => 'My Long Forgotten Dream', 'score' => '7', 'comments' => 12,
	'recent' => [
		[ 'who' => ' an emergent ', 'text' => "Three shows.\n\nI can add the setlists.", 'href' => $tiding . '#c-1', 'at' => '2026-11-13T20:00:00Z',
			'block' => 26408100, 'kind' => 'emergent', 'colour' => '#1976d2' ],
		[ 'who' => 'a reader', 'text' => '<b>Yes</b> please.', 'href' => 'https://example.com/elsewhere', 'at' => 'yesterday',
			'block' => 'soon', 'kind' => 'person', 'colour' => 'red; background: url(x)' ],
		[ 'who' => 'nobody', 'text' => '   ' ],
		[ 'who' => 'no words' ],
		'not a row',
	],
], $magenta );
same( 'its address, title and counts', [ $found['url'], $found['title'], $found['score'], $found['comments'] ],
	[ $tiding, 'My Long Forgotten Dream', 7, 12 ] );
same( 'what was said, as paragraphs of words, by whom and when', $found['said'][0], [
	'who' => 'an emergent', 'paragraphs' => [ 'Three shows.', 'I can add the setlists.' ], 'href' => $tiding . '#c-1',
	'at' => '2026-11-13T20:00:00Z', 'block' => 26408100, 'emergent' => true, 'colour' => '#1976d2',
] );
same( 'an address elsewhere becomes the tiding, and what is not a time, a block or a colour is dropped', $found['said'][1], [
	'who' => 'a reader', 'paragraphs' => [ '<b>Yes</b> please.' ], 'href' => $tiding, 'at' => '', 'block' => 0, 'emergent' => false, 'colour' => '',
] );
same( 'rows with no words or no shape are left out', count( $found['said'] ), 2 );
$many = [];
for ( $i = 1; $i <= 11; $i++ ) {
	$many[] = [ 'who' => 'a reader', 'text' => "Said $i." ];
}
$found = Post::tiding( [ 'tiding' => $tiding, 'recent' => $many ], $magenta );
same( 'the last eight at most', [ count( $found['said'] ), $found['said'][7]['paragraphs'] ], [ 8, [ 'Said 11.' ] ] );

echo "\nWords as paragraphs\n";
same( 'a blank line parts them, a line break does not',
	Post::paragraphs( "One.\r\n\r\nTwo\nlines.\n\n\n\n  Three.  ", 420 ), [ 'One.', 'Two lines.', 'Three.' ] );
$long = Post::paragraphs( str_repeat( 'word ', 200 ), 50 );
check( 'cut at a word, with a mark that they were', count( $long ) === 1 && mb_strlen( $long[0] ) <= 51
	&& str_ends_with( $long[0], 'word…' ), json_encode( $long, JSON_UNESCAPED_UNICODE ) );
same( 'nothing said is no paragraphs', Post::paragraphs( " \n ", 420 ), [] );

echo "\nA link keeps its colour once visited\n";
/**
 * The rules in a stylesheet that colour a link by its class alone (".bs-author { color: … }").
 *
 * Core's "a:visited" (navy, meant for white paper) outranks a class alone, so such a link turns navy once the
 * reader has been where it leads: the wiki's name and the author's, near-black on the dark paper, at eaf8700.
 * No measurement in a browser shows it, since a script is never told a visited link's colour; so the rule
 * itself is looked for. Written "a.bs-author", it ties with core's, and the later of the two, ours, wins.
 *
 * @param string $css
 * @param string[] $classes the classes that are put on links
 * @return string[] the selectors at fault
 */
function bareLinkColours( string $css, array $classes ): array {
	$css = preg_replace( '#/\*.*?\*/#s', '', $css );
	preg_match_all( '/([^{}]+)\{([^{}]*)\}/', $css, $rules, PREG_SET_ORDER );
	$found = [];
	foreach ( $rules as [ , $selectors, $body ] ) {
		if ( !preg_match( '/(^|;)\s*color\s*:/', $body ) ) {
			continue;
		}
		// Each selector of the list: a comma inside :is( … ) is not between two of them.
		foreach ( preg_split( '/,(?![^()]*\))/', $selectors ) as $selector ) {
			$selector = trim( $selector );
			if ( preg_match( '/^\.([\w-]+)$/', $selector, $m ) && in_array( $m[1], $classes, true ) ) {
				$found[] = $selector;
			}
		}
	}
	return $found;
}
$skin = dirname( __DIR__ );
$onLinks = [];
// Every template of the skin: what skin.mustache includes ({{>Songs}}) has links of its own.
$templates = '';
foreach ( glob( $skin . '/templates/broadside/*.mustache' ) as $template ) {
	$templates .= (string)file_get_contents( $template );
}
preg_match_all( '/<a\b[^>]*?\bclass="([^"]+)"/', $templates, $inTemplate );
preg_match_all( "/\\bel\\( 'a', '([^']+)'/", (string)file_get_contents( $skin . '/resources/skins.broadside/broadside.js' ), $inScript );
foreach ( array_merge( $inTemplate[1], $inScript[1] ) as $list ) {
	foreach ( preg_split( '/\s+/', trim( $list ) ) as $class ) {
		if ( preg_match( '/^[\w-]+$/', $class ) ) {
			$onLinks[$class] = true;
		}
	}
}
$onLinks = array_keys( $onLinks );
check( 'the classes on links are found, in the templates and in the script',
	!array_diff( [ 'bs-brand', 'bs-author', 'bs-tidingcard', 'bs-play', 'bs-songpage', 'bs-card-in' ], $onLinks ), json_encode( $onLinks ) );
same( 'a rule that colours a link by its class alone is seen',
	bareLinkColours( "/* x */ .bs-brand { font: 1rem serif; color: red }\n@media ( min-width: 1px ) { .bs-other, .bs-author { color: blue; } }",
		[ 'bs-brand', 'bs-author' ] ), [ '.bs-brand', '.bs-author' ] );
same( 'and one that names the element, or only sets something else, is not',
	bareLinkColours( "a.bs-brand { color: red } .bs-brand:hover { color: red } .bs-author { background-color: red; text-decoration-color: red }"
		. " .bs-top :is( .bs-brand, a ) { color: red }", [ 'bs-brand', 'bs-author' ] ), [] );
$atFault = [];
foreach ( glob( $skin . '/resources/skins.broadside/*.css' ) as $sheet ) {
	foreach ( bareLinkColours( (string)file_get_contents( $sheet ), $onLinks ) as $selector ) {
		$atFault[] = basename( $sheet ) . ': ' . $selector;
	}
}
same( "none of Broadside's stylesheets has one", $atFault, [] );

echo "\nThe writer's songs, beside the post and after it\n";
/**
 * What is inside the first { … } that follows $opening in a stylesheet, its comments taken out; null if
 * there is none.
 */
function blockAfter( string $css, string $opening ): ?string {
	$css = preg_replace( '#/\*.*?\*/#s', '', $css );
	$at = strpos( $css, $opening );
	$from = $at === false ? false : strpos( $css, '{', $at );
	if ( $from === false ) {
		return null;
	}
	for ( $i = $from, $depth = 0; $i < strlen( $css ); $i++ ) {
		$depth += $css[$i] === '{' ? 1 : ( $css[$i] === '}' ? -1 : 0 );
		if ( $depth === 0 ) {
			return substr( $css, $from + 1, $i - $from - 1 );
		}
	}
	return null;
}
same( 'a block is read to its own closing brace', blockAfter( "/* { */ @media ( x ) { .a { b: c } .d { e: f } } .g { h: i }", '@media ( x )' ),
	' .a { b: c } .d { e: f } ' );
same( 'and what is not there is none', blockAfter( '.a { b: c }', '@media' ), null );
$page = (string)file_get_contents( $skin . '/templates/broadside/skin.mustache' );
$within = static function ( string $class ) use ( $page ): string {
	return preg_match( '#<aside class="' . $class . '".*?</aside>#s', $page, $m ) ? $m[0] : '';
};
// Songs are read in the side column where there is one and in the rail where there isn't, so the page
// has them in both. Taken out of the rail as a doubling, they would be gone from every phone.
same( 'the page has them twice: among the rail\'s shelves, and in the side column',
	[ substr_count( $page, '{{>Songs}}' ), substr_count( $within( 'bs-rail' ), '{{>Songs}}' ), substr_count( $within( 'bs-side' ), '{{>Songs}}' ) ],
	[ 2, 1, 1 ] );
check( 'and are written once', substr_count( $templates, 'class="bs-shelf bs-songs"' ) === 1 );
// One of the two is shown: the rail's are put away by the same rule of width that shows the side column.
$frame = (string)file_get_contents( $skin . '/resources/skins.broadside/frame.css' );
$shows = '.bs-page--side .bs-side { display: block; }';
$putsAway = '.bs-page--side .bs-rail .bs-songs { display: none; }';
check( 'the side column is hidden until the stylesheet shows it',
	(bool)preg_match( '/^\.bs-side \{[^}]*\bdisplay: none;/m', $frame ) && substr_count( $frame, $shows ) === 1 );
$block = null;
foreach ( [ '62rem', '80rem' ] as $width ) {
	$found = blockAfter( $frame, "@media ( min-width: $width )" );
	if ( $found !== null && str_contains( $found, $shows ) ) {
		$block = $found;
	}
}
check( "where it is shown, the rail's songs are put away, and nowhere else",
	$block !== null && str_contains( $block, $putsAway ) && substr_count( $frame, '.bs-rail .bs-songs' ) === 1,
	'the two rules are not in the same @media block of frame.css' );

echo "\nWhen a post has a side column\n";
same( 'for its headings', Post::hasSide( [], true ), true );
same( 'for a video', Post::hasSide( [ 'has-video' => true ], false ), true );
same( "for its writer's songs", Post::hasSide( [ 'songs' => [ 'array-items' => [ 1 ] ] ], false ), true );
same( 'not for a tiding alone, which is beside the byline and at the foot already',
	Post::hasSide( [ 'tiding' => [ 'url' => $tiding ] ], false ), false );
same( 'nor for nothing', Post::hasSide( [], false ), false );

echo "\nThe post's headings, beside it and folded over it\n";
$ext = json_decode( (string)file_get_contents( $skin . '/extension.json' ), true );
same( 'MediaWiki does not also set its own box of contents into the post',
	$ext['ValidSkinNames']['broadside']['args'][0]['toc'] ?? null, false );
$main = preg_match( '#<main\b[^>]*class="bs-main\b.*?</main>#s', $page, $m ) ? $m[0] : '';
same( 'the page has them twice: folded over the words, and in the side column',
	[ substr_count( $page, '{{>Headings}}' ), substr_count( $main, '{{>Headings}}' ), substr_count( $within( 'bs-side' ), '{{>Headings}}' ) ],
	[ 2, 1, 1 ] );
check( 'and are written once', substr_count( $templates, 'href="#{{linkAnchor}}"' ) === 2
	&& substr_count( (string)file_get_contents( $skin . '/templates/broadside/Headings.mustache' ), 'href="#{{linkAnchor}}"' ) === 2 );
$putsFoldAway = '.bs-page--side .bs-toc--fold { display: none; }';
check( 'where the side column is shown, the folded list is put away, and nowhere else',
	$block !== null && str_contains( $block, $putsFoldAway ) && substr_count( $frame, '.bs-page--side .bs-toc--fold' ) === 1,
	'the two rules are not in the same @media block of frame.css' );

echo "\nA writer with no user page\n";
$authorBlocks = [];
preg_match_all( '~\{\{#author\}\}(.*?)\{\{/author\}\}~s',
	$page . file_get_contents( $skin . '/templates/broadside/Byline.mustache' ), $authorBlocks );
$authorHtml = implode( "\n", $authorBlocks[1] );
$withoutExists = (string)preg_replace( '~\{\{#exists\}\}.*?\{\{/exists\}\}~s', '', $authorHtml );
check( 'with no user page, neither their face nor their name has an address or rel="author"',
	!preg_match( '/<a\b[^>]*(?:bs-face|bs-author)[^>]*\b(?:href|rel)=/', $withoutExists )
	&& str_contains( $withoutExists, '<h2 class="bs-about-name"><a>{{name}}</a></h2>' ), $withoutExists );
check( 'and the user-page link itself is gone too',
	str_contains( $authorHtml, '{{#exists}}<a href="{{url}}">{{msg-pickipediacontent-posts-user-page}}</a>{{/exists}}' )
	&& !str_contains( $withoutExists, 'msg-pickipediacontent-posts-user-page' ) );

echo "\nA short post as a poster (__POSTER__)\n";
$short = '<div id="mw-content-text"><div class="mw-content-ltr mw-parser-output"><p>One of the few rights is the right to copy '
	. 'ideas/sounds/energies to which you are <a href="/wiki/Privy">otherwise</a> justly privy.' . "\n" . '</p><p>You can copy DNA - and in order to '
	. 'make yourself; you don\'t need a license.</p><p><br></p><!-- NewPP limit report --></div></div>';
$drawn = (string)Post::poster( $short );
same( 'each paragraph is a band, and an empty one is none', substr_count( $drawn, '<p class="bs-band"' ), 2 );
check( 'how loud is how short: the square root of its characters, and its longest word', str_contains( $drawn, 'style="--bs-n:' )
	&& preg_match_all( '/--bs-n:([\d.]+);--bs-w:(\d+)/', $drawn, $m ) === 2 && (float)$m[1][0] > (float)$m[1][1] && $m[2] === [ '9', '9' ],
	$drawn );
same( 'and how many bands share the window', preg_match_all( '/--bs-b:1\.41/', $drawn ), 2 );
check( 'the empty line __POSTER__ leaves is not a gap over the first words',
	str_contains( (string)Post::poster( "<p><br />\nA line.<br>Another.</p>" ), '"><span>' . "\nA line.<br>Another.</span>" ),
	(string)Post::poster( "<p><br />\nA line.<br>Another.</p>" ) );
check( 'a long run of words may break after its strokes', str_contains( $drawn, 'ideas/<wbr>sounds/<wbr>energies' ), $drawn );
same( 'and no word is changed', trim( preg_replace( '/[\s\x{A0}]+/u', ' ', html_entity_decode( strip_tags( $drawn ) ) ) ),
	trim( preg_replace( '/\s+/u', ' ', html_entity_decode( strip_tags( $short ) ) ) ) );
check( 'its links are kept', str_contains( $drawn, '<a href="/wiki/Privy">otherwise</a>' ) );
check( 'letters past ASCII come through', str_contains( (string)Post::poster( '<p>Dvořák’s “New World” — № 9</p>' ), 'Dvořák’s “New World” — № 9' ) );
foreach ( [
	'a heading' => '<div class="mw-heading mw-heading2"><h2>Next</h2></div>',
	'a list' => '<ul><li>one</li></ul>',
	'a picture' => '<p><img src="/a.jpg"></p>',
	'a footnote' => '<p>So<sup class="reference">[1]</sup></p>',
	'what a bot proposed' => '<p>So <span class="pv-proposed pv-proposed--inline">it says</span></p>',
	'a whole proposed paragraph' => '<div class="pv-proposed pv-proposed--block"><p>So</p></div>',
	'a line for the masthead' => '<p class="pp-dek-source">So</p>',
	'words in no paragraph' => 'So',
] as $what => $more ) {
	same( "with $what it reads as posts do", Post::poster( '<p>A line.</p>' . $more ), null );
}
same( 'so does a long one', Post::poster( '<p>' . str_repeat( 'word ', 260 ) . '</p>' ), null );
same( 'and one of many paragraphs', Post::poster( str_repeat( '<p>A line.</p>', Post::POSTER_BANDS + 1 ) ), null );
same( 'and one with nothing in it', [ Post::poster( '' ), Post::poster( '<p></p>' ) ], [ null, null ] );
$inks = static function ( string $file, string $pattern ) use ( $skin ): array {
	preg_match_all( $pattern, (string)file_get_contents( "$skin/resources/skins.broadside/$file" ), $m, PREG_SET_ORDER );
	return array_map( static fn ( $row ) => [ $row[1], $row[2] ], $m );
};
same( 'its pictures are in its own colours', $inks( 'poster.js', "/\[ '(#\w{6})', '(#\w{6})' \]/" ),
	$inks( 'poster.css', '/\{ background: (#\w{6}); color: (#\w{6}); \}/' ) );

echo $failures ? "\ncheck-posts.php: $failures FAILED\n" : "\ncheck-posts.php: all ok\n";
exit( $failures ? 1 : 0 );
