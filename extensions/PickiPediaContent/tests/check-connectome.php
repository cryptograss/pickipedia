<?php
/**
 * {{#connectome:}} (src/Connectome.php): which file is a page's card, and what is never put into a page.
 *
 * Run from the extension root:  php tests/check-connectome.php
 */

require dirname( __DIR__ ) . '/src/Connectome.php';

use MediaWiki\Extension\PickiPediaContent\Connectome;

$failures = 0;
function check( string $name, bool $ok, string $detail = '' ): void {
	global $failures;
	if ( !$ok ) {
		$failures++;
	}
	echo ( $ok ? '  ok   ' : '  FAIL ' ) . $name . ( !$ok && $detail ? "\n       $detail" : '' ) . "\n";
}

$dir = sys_get_temp_dir() . '/check-connectome-' . getmypid();
mkdir( $dir );
$card = '<div class="connectome-card" data-picker="Kyle Tuttle"><svg class="cc"></svg></div>';
file_put_contents( "$dir/" . md5( 'Kyle Tuttle' ) . '.html', $card );
file_put_contents( "$dir/" . md5( 'Not A Card' ) . '.html', '<script>alert(1)</script>' );
file_put_contents( "$dir/" . md5( 'Bronwyn Keith-Hynés' ) . '.html', $card );

// The builder (tools/connectome_card.py card_file) names a card by the md5 of the page title's UTF-8.
check( 'a card is named by the md5 of its title',
	Connectome::fileFor( $dir, 'Kyle Tuttle' ) === "$dir/" . md5( 'Kyle Tuttle' ) . '.html' );
check( 'the md5 matches Python\'s for the same title', md5( 'Kyle Tuttle' ) === '1797298007fc4b98a450736b550a2af4' );
check( 'a page with a card gets it', Connectome::cardFor( $dir, 'Kyle Tuttle' ) === $card );
check( 'a title beyond ASCII finds its card', Connectome::cardFor( $dir, 'Bronwyn Keith-Hynés' ) === $card );
check( 'a page with no card gets nothing, not an empty box', Connectome::cardFor( $dir, 'Billy Strings' ) === '' );
check( 'no title, nothing', Connectome::cardFor( $dir, '' ) === '' );
check( 'a file that is not a card is never put into a page', Connectome::cardFor( $dir, 'Not A Card' ) === '' );
check( 'a missing folder is nothing', Connectome::cardFor( "$dir/nowhere", 'Kyle Tuttle' ) === '' );

// A cut naming itself: {{#connectome:|record=…|number=…|cid=…}} finds the cut's own card, named as the
// builder names it — the page's title and the block's own params (Connectome::cutFileFor).
$cutcard = '<div class="connectome-card" data-cut="QmCutOne"><svg class="cc"></svg></div>';
file_put_contents( "$dir/" . md5( "Song:Barlow's Jig|4masks|6|QmCutOne" ) . '.html', $cutcard );
check( 'a cut card is named by the md5 of the title and the block\'s params',
	Connectome::cutFileFor( $dir, "Song:Barlow's Jig", '4masks', '6', 'QmCutOne' )
		=== "$dir/" . md5( "Song:Barlow's Jig|4masks|6|QmCutOne" ) . '.html' );
check( 'the cut md5 matches Python\'s for the same block',
	md5( "Song:Barlow's Jig|4masks|6|QmCutOne" ) === '7e4c313277091f2874160e2b518d987a' );
check( 'a block that names its cut gets that cut\'s card',
	Connectome::cardFor( $dir, "Song:Barlow's Jig", '4masks', '6', 'QmCutOne' ) === $cutcard );
check( 'a block naming nothing gets the page\'s stack, not a cut card',
	Connectome::cardFor( $dir, 'Kyle Tuttle', '', '', '' ) === $card );
check( 'a cut whose card was never built gets nothing, not an empty box',
	Connectome::cardFor( $dir, "Song:Barlow's Jig", 'Vowel Sounds', '', '' ) === '' );

// A search for a picker (Hooks::onSpecialSearchResultsPrepend; Justin, #emergence, 8 Dec 2026): the graph's own
// name for what was searched, from names.json beside the cards folder.
$names = "$dir/names.json";
file_put_contents( $names, json_encode( [
	'Samson Grisman' => [ 'Sam Grisman', 'Samson Grisman' ],
	'Bronwyn Keith-Hynés' => [ 'Bronwyn Keith-Hynes' ],
	'Sam' => [ 'Sam' ],
] ) );
check( 'names.json sits beside the cards folder', Connectome::namesFile( "$dir/cards" ) === $names );
check( 'the name as the graph writes it', Connectome::pickerNamed( $names, 'Samson Grisman' ) === 'Samson Grisman' );
check( 'any spelling a source used', Connectome::pickerNamed( $names, 'Sam Grisman' ) === 'Samson Grisman' );
check( 'case, spaces, underscores and quotes don\'t count',
	Connectome::pickerNamed( $names, '  "sam_grisman" ' ) === 'Samson Grisman' );
check( 'beyond ASCII, in either case', Connectome::pickerNamed( $names, 'BRONWYN KEITH-HYNÉS' ) === 'Bronwyn Keith-Hynés' );
check( 'a picker\'s own name wins over a spelling', Connectome::pickerNamed( $names, 'sam' ) === 'Sam' );
check( 'a name the graph doesn\'t know is nothing', Connectome::pickerNamed( $names, 'Billy Strings' ) === '' );
check( 'an empty search is nothing', Connectome::pickerNamed( $names, '  ' ) === '' );
check( 'no names file, nothing', Connectome::pickerNamed( "$dir/nowhere.json", 'Sam Grisman' ) === '' );
check( 'the big graph opens on the picker as the cards write it',
	Connectome::graphUrl( 'Aaron McDaris' ) === '/bacon?p=Aaron+McDaris' );

// A picker's page in words ({{#connectome:|words}}; Justin, #ramp, 11 Dec 2026): a folder beside the cards, a file
// named as a card is, and nothing that isn't the builder's own.
$wdir = "$dir/words";
mkdir( $wdir );
$said = '<div class="connectome-words" data-picker="Kyle Tuttle"><p class="cw-lead">3 records</p></div>';
file_put_contents( "$wdir/" . md5( 'Kyle Tuttle' ) . '.html', $said );
file_put_contents( "$wdir/" . md5( 'Somebody Else' ) . '.html', '<script>alert(1)</script>' );
file_put_contents( "$wdir/" . md5( 'A Card' ) . '.html', $card );
check( 'the words folder sits beside the cards folder', Connectome::wordsDir( "$dir/cards" ) === $wdir );
check( 'a picker\'s words are read as they were written', Connectome::wordsFor( $wdir, 'Kyle Tuttle' ) === $said );
check( 'a picker the graph has on nothing gets nothing', Connectome::wordsFor( $wdir, 'Nobody Here' ) === '' );
check( 'a file that isn\'t the builder\'s words is not put into a page', Connectome::wordsFor( $wdir, 'Somebody Else' ) === '' );
check( 'a card is not a page\'s words', Connectome::wordsFor( $wdir, 'A Card' ) === '' );
check( 'nor are the words a card', Connectome::cardFor( $wdir, 'Kyle Tuttle' ) === '' );
check( 'no title, nothing', Connectome::wordsFor( $wdir, '' ) === '' );
array_map( 'unlink', glob( "$wdir/*" ) );
rmdir( $wdir );

array_map( 'unlink', glob( "$dir/*" ) );
rmdir( $dir );

echo $failures ? "\n$failures failed\n" : "\nall passed\n";
exit( $failures ? 1 : 0 );
