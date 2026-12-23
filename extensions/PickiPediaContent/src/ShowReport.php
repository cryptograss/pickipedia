<?php
/**
 * Reporting a show, the decisions that need no wiki: which pages are shows, what a page can fill in on
 * Special:ReportShow, and what may be filled in from a link. Kept apart from Hooks.php and SpecialReportShow.php
 * so tests/check-show-report.php can ask them without a MediaWiki to load them in.
 */

namespace MediaWiki\Extension\PickiPediaContent;

class ShowReport {

	/**
	 * Whether a page in the main namespace is a show's own page: "Show:" and a name, as Template:Show names
	 * them and as the connectome looks for them (tools/connectome_store.py, fetch_show_pages).
	 */
	public static function isShowPage( string $text ): bool {
		return (bool)preg_match( '/^Show:\s*\S/', $text );
	}

	/**
	 * What Special:ReportShow can be given from a page, by what the page is: a venue fills in where, a band or a
	 * picker who's playing; anything else, nothing.
	 *
	 * @param string $text The page's title, without a namespace
	 * @param string[] $categories Its categories, as OutputPage or the database gives them
	 * @return array<string,string>|null The query for Special:ReportShow
	 */
	public static function prefillFrom( string $text, array $categories ): ?array {
		if ( self::isShowPage( $text ) ) {
			return null;
		}
		$in = array_map( static fn ( $c ) => str_replace( '_', ' ', (string)$c ), $categories );
		if ( in_array( 'Venues', $in, true ) ) {
			return [ 'venue' => $text ];
		}
		if ( array_intersect( [ 'Bands', 'Musicians' ], $in ) ) {
			return [ 'artists' => $text ];
		}
		return null;
	}

	/**
	 * A day the form may start with, from the address: the day a tape on archive.org says it was made, or nothing.
	 *
	 * @param mixed $value
	 * @return string 'YYYY-MM-DD', a day the calendar has, or ''
	 */
	public static function day( $value ): string {
		return is_string( $value ) && preg_match( '/^(\d{4})-(\d\d)-(\d\d)$/D', $value, $m )
			&& checkdate( (int)$m[2], (int)$m[3], (int)$m[1] ) ? $value : '';
	}

	/**
	 * A tape the form may start with, from the address: an item's name on archive.org, by archive.org's own rule for
	 * one (letters, digits, dots, dashes and underscores, a letter or a digit first), or nothing.
	 *
	 * @param mixed $value
	 * @return string
	 */
	public static function tape( $value ): string {
		return is_string( $value ) && preg_match( '/^[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/D', $value ) ? $value : '';
	}

	/**
	 * A value the form may start with, from the address that brought the reader: a name, as a page title would
	 * hold it, or nothing.
	 *
	 * @param mixed $value
	 * @return string
	 */
	public static function prefill( $value ): string {
		if ( !is_string( $value ) ) {
			return '';
		}
		$value = preg_replace( '/[\x00-\x1F\x7F\[\]{}|<>]+/u', ' ', $value ) ?? '';
		$value = trim( preg_replace( '/[\s_]+/u', ' ', $value ) ?? '' );
		return mb_substr( $value, 0, 200 );
	}
}
