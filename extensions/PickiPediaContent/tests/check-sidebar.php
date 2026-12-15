<?php
/**
 * The sidebar's navigation (src/Sidebar.php), without a wiki: magenta takes the Main Page's place.
 *
 *   php tests/check-sidebar.php
 */

require dirname( __DIR__ ) . '/src/Todo.php';
require dirname( __DIR__ ) . '/src/Sidebar.php';

use MediaWiki\Extension\PickiPediaContent\Sidebar;

$failures = 0;
function check( string $name, bool $ok, string $detail = '' ): void {
	global $failures;
	$failures += $ok ? 0 : 1;
	echo ( $ok ? '  ok   ' : '  FAIL ' ) . $name . ( !$ok && $detail ? "\n       $detail" : '' ) . "\n";
}

$nav = [
	[ 'text' => 'Main Page', 'href' => '/wiki/Main_Page', 'id' => 'n-mainpage-description' ],
	[ 'text' => 'Recent changes', 'href' => '/wiki/Special:RecentChanges', 'id' => 'n-recentchanges' ],
	[ 'text' => 'Random page', 'href' => '/wiki/Special:Random', 'id' => 'n-randompage' ],
];
$out = Sidebar::magentaForMainPage( $nav, 'magenta' );
$ids = array_column( $out, 'id' );

check( 'no Main Page link', !in_array( 'n-mainpage-description', $ids, true ), implode( ', ', $ids ) );
check( 'magenta first, where the Main Page was', $ids[0] === 'n-magenta', implode( ', ', $ids ) );
check( "magenta's new address", $out[0]['href'] === 'https://magenta.pickipedia.xyz/', $out[0]['href'] );
check( 'the rest as they were', array_slice( $out, 1 ) === array_slice( $nav, 1 ) );
check( 'a box with no Main Page link is left alone',
	Sidebar::magentaForMainPage( array_slice( $nav, 1 ), 'magenta' ) === array_slice( $nav, 1 ) );

echo $failures ? "\n$failures failed\n" : "\nall good\n";
exit( $failures ? 1 : 0 );
