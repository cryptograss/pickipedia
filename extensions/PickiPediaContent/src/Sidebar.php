<?php
/**
 * The sidebar's navigation: magenta where "Main Page" was (Justin, #interfaces, 14 Dec 2026: "I don't
 * think we need the Main Page button in the left sidebar"; what's needed is "a link to magenta in its
 * new location"). The mark above it already leads to the Main Page.
 *
 * @file
 */

namespace MediaWiki\Extension\PickiPediaContent;

class Sidebar {

	/** The id MediaWiki gives the Main Page's link in the navigation box. */
	public const MAIN_PAGE_ID = 'n-mainpage-description';

	/**
	 * $nav (the 'navigation' box, as SidebarBeforeOutput hands it over) with the Main Page's link
	 * swapped for magenta's, in its place. A box with no Main Page link is returned as it was.
	 *
	 * @param array[] $nav
	 * @param string $text the link's words
	 * @return array[]
	 */
	public static function magentaForMainPage( array $nav, string $text ): array {
		$out = [];
		foreach ( $nav as $key => $item ) {
			if ( is_array( $item ) && ( $item['id'] ?? '' ) === self::MAIN_PAGE_ID ) {
				$item = [ 'text' => $text, 'href' => Todo::MAGENTA . '/', 'id' => 'n-magenta' ];
			}
			$out[$key] = $item;
		}
		return $out;
	}
}
