<?php
/**
 * The names a Release's YAML gives for who plays on it, and where.
 *
 * Plain PHP, no MediaWiki classes, so it can be checked without a wiki:
 * php extensions/PickiPediaReleases/tests/check-release-download.php
 *
 * @file
 * @ingroup Extensions
 */

namespace MediaWiki\Extension\PickiPediaReleases;

class ReleaseCredits {

	/**
	 * Names from a YAML value: a list (`- Justin Holmes`), or one line
	 * ("Justin Holmes, Luke Monday"), as a person editing by hand may write
	 * it. Blanks and repeats dropped; "[[Name]]" is taken as Name. A venue
	 * is one place even with a comma in its name ("Dee's, Madison"), so it
	 * isn't split: $split false.
	 *
	 * @param mixed $value
	 * @param bool $split
	 * @return string[]
	 */
	public static function names( $value, bool $split = true ): array {
		if ( is_string( $value ) ) {
			$value = $split ? explode( ',', $value ) : [ $value ];
		}
		if ( !is_array( $value ) ) {
			return [];
		}
		$names = [];
		foreach ( $value as $item ) {
			if ( !is_string( $item ) ) {
				continue;
			}
			$name = trim( preg_replace( '/^\[\[([^|\]]*)(\|[^\]]*)?\]\]$/', '$1', trim( $item ) ) );
			$name = preg_replace( '/\s+/', ' ', $name );
			if ( $name !== '' && !in_array( $name, $names, true ) ) {
				$names[] = $name;
			}
		}
		return $names;
	}
}
