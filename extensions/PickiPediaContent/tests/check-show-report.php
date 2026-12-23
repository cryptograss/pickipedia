<?php
/**
 * Reporting a show (src/ShowReport.php, resources/showReport/, extension.json): the decisions, and the wiring
 * that fails silently when it's wrong.
 *
 * A message a script asks for that its module doesn't carry shows the reader "⧼pickipediacontent-onstage-add⧽"
 * on the button, and nothing anywhere says so; a require() of a file the module doesn't list breaks the box on
 * every show page at once. So both are read here from the files themselves. What the box writes into a page is
 * checked in tools/test_show_report.mjs.
 *
 * Run from the extension root:  php tests/check-show-report.php
 */

namespace MediaWiki\Extension\PickiPediaContent;

require_once __DIR__ . '/../src/ShowReport.php';

$failures = 0;

function check( string $name, bool $condition, string $detail = '' ): void {
	global $failures;
	if ( $condition ) {
		echo "  ok   $name\n";
	} else {
		$failures++;
		echo "  FAIL $name" . ( $detail !== '' ? "\n       $detail" : '' ) . "\n";
	}
}

echo "\nWhich pages are shows:\n";
check( 'a show page', ShowReport::isShowPage( 'Show:TennesseeWarblers-26510890' ) );
check( 'with the space one of them has', ShowReport::isShowPage( 'Show: BronwynAndJason-24401908' ) );
check( 'not the older kind', !ShowReport::isShowPage( 'BillyStrings Show 24140272' ) );
check( 'not a page named for the word', !ShowReport::isShowPage( 'Show' ) && !ShowReport::isShowPage( 'Show:' ) );

echo "\nWhat a page fills in on Special:ReportShow:\n";
check( 'a venue, where', ShowReport::prefillFrom( 'The Station Inn', [ 'Venues', 'Nashville' ] ) === [ 'venue' => 'The Station Inn' ] );
check( 'a band, who', ShowReport::prefillFrom( 'Della Mae', [ 'Bands' ] ) === [ 'artists' => 'Della Mae' ] );
check( 'a picker, who', ShowReport::prefillFrom( 'Kyle Tuttle', [ 'Musicians', 'Walk_Requested' ] ) === [ 'artists' => 'Kyle Tuttle' ] );
check( 'categories as the database keeps them', ShowReport::prefillFrom( 'Dee\'s', [ 'Venues' ] ) !== null
	&& ShowReport::prefillFrom( 'X', [ 'Walk_Requested' ] ) === null );
check( 'a song, nothing', ShowReport::prefillFrom( 'Shady Grove', [ 'Songs', 'Traditional' ] ) === null );
check( 'a show page, nothing: it has the box', ShowReport::prefillFrom( 'Show:X-1', [ 'Shows', 'Venues' ] ) === null );

echo "\nWhat a link may fill in:\n";
check( 'a name, as it came', ShowReport::prefill( 'The Station Inn' ) === 'The Station Inn' );
check( 'underscores are spaces', ShowReport::prefill( 'Dee\'s_Country_Cocktail_Lounge' ) === 'Dee\'s Country Cocktail Lounge' );
check( 'nothing that breaks a template or a link', ShowReport::prefill( "A {{b}} [[c|d]] <e>\n f" ) === 'A b c d e f' );
check( 'not an array', ShowReport::prefill( [ 'x' ] ) === '' && ShowReport::prefill( null ) === '' );
check( 'not a novel', mb_strlen( ShowReport::prefill( str_repeat( 'a', 500 ) ) ) === 200 );

check( 'a tape\'s day', ShowReport::day( '2025-12-19' ) === '2025-12-19' );
check( 'no day the calendar lacks, and nothing after one', ShowReport::day( '2025-02-30' ) === '' && ShowReport::day( "2025-12-19\n" ) === ''
	&& ShowReport::day( '2025' ) === '' && ShowReport::day( null ) === '' );
check( 'a tape, by its name on archive.org', ShowReport::tape( 'SGP2025-05-18.flac16-schoepsmk41' ) === 'SGP2025-05-18.flac16-schoepsmk41' );
check( 'nothing that is no such name', ShowReport::tape( 'a b' ) === '' && ShowReport::tape( 'x]y' ) === '' && ShowReport::tape( '../x' ) === ''
	&& ShowReport::tape( [ 'x' ] ) === '' );

echo "\nThe modules carry what their scripts ask for:\n";
$root = dirname( __DIR__ );
$extension = json_decode( file_get_contents( "$root/extension.json" ), true );
$messages = json_decode( file_get_contents( "$root/i18n/en.json" ), true );
foreach ( [ 'ext.pickipediaContent.onStage', 'ext.pickipediaContent.reportShow' ] as $name ) {
	$module = $extension['ResourceModules'][ $name ] ?? null;
	check( "$name is registered", is_array( $module ) );
	if ( !is_array( $module ) ) {
		continue;
	}
	$files = $module['packageFiles'] ?? [];
	$carried = $module['messages'] ?? [];
	$asked = [];
	foreach ( $files as $file ) {
		$path = "$root/resources/$file";
		check( "$name: $file is there", is_file( $path ) );
		$source = is_file( $path ) ? file_get_contents( $path ) : '';
		preg_match_all( "/mw\\.msg\\(\\s*'([a-z0-9-]+)'/", $source, $m );
		$asked = array_merge( $asked, $m[1] );
		// Each message named in a ternary, as mw.msg( cond ? 'a' : 'b', ... ) does.
		preg_match_all( "/'(pickipediacontent-[a-z0-9-]+)'/", $source, $m );
		$asked = array_merge( $asked, $m[1] );
		preg_match_all( "/require\\(\\s*'\\.\\/([^']+)'\\s*\\)/", $source, $m );
		foreach ( $m[1] as $required ) {
			$want = dirname( $file ) . '/' . $required;
			check( "$name: $file's require of $required is in the module", in_array( $want, $files, true ) );
		}
	}
	$asked = array_values( array_unique( $asked ) );
	$missing = array_diff( $asked, $carried );
	check( "$name carries every message its scripts ask for (" . count( $asked ) . ')', !$missing,
		'missing: ' . implode( ', ', $missing ) );
	$undefined = array_diff( $carried, array_keys( $messages ) );
	check( "$name's messages are all in en.json", !$undefined, 'undefined: ' . implode( ', ', $undefined ) );
}

echo "\nThe PHP's messages, and the special page:\n";
foreach ( [ 'src/Hooks.php', 'src/SpecialReportShow.php' ] as $file ) {
	preg_match_all( "/msg\\(\\s*'((?:pickipediacontent-reportshow|reportshow)[a-z0-9-]*)'/", file_get_contents( "$root/$file" ), $m );
	$undefined = array_diff( array_unique( $m[1] ), array_keys( $messages ) );
	check( "$file's messages are in en.json", !$undefined, 'undefined: ' . implode( ', ', $undefined ) );
}
check( 'the special page is registered', ( $extension['SpecialPages']['ReportShow'] ?? '' ) === SpecialReportShow::class
	|| ( $extension['SpecialPages']['ReportShow'] ?? '' ) === 'MediaWiki\\Extension\\PickiPediaContent\\SpecialReportShow' );
check( 'its name has a message, for Special:SpecialPages', isset( $messages['reportshow'] ) );
check( 'the menu item is hooked', ( $extension['Hooks']['SkinTemplateNavigation::Universal'] ?? '' ) === 'main' );
check( 'the box has its styles', isset( $extension['ResourceModules']['ext.pickipediaContent.showReport.styles'] ) );

echo $failures === 0 ? "\nAll checks passed.\n\n" : "\n$failures FAILED\n\n";
exit( $failures === 0 ? 0 : 1 );
