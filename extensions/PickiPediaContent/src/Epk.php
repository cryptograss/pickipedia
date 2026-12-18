<?php
/**
 * <epk>: a press kit's settings, on its wiki page.
 *
 * A press kit is a user's page, User:<who>/EPKs/<which>, shown as a kit at
 * /epks/<who>/<which> (Justin, #interfaces.other-web, 17 Dec 2026). The page
 * holds the words, as any page does, and at its top an <epk> block of
 * settings, one "key: value" a line; a key given again adds to a list:
 *
 *     <epk>
 *     style: 2027-tour
 *     name: Justin Holmes
 *     record: 4masks | /rabbithole/?record=Qm… | Four-masks-temp.png
 *     record: Vowel Sounds | /bacon?m=arthel:vowel+sounds | Vowel_Sounds_album_art.png
 *     </epk>
 *
 * Which keys mean anything is the style's business (assets/epks/styles/).
 * On the wiki the block shows as a small table, with the way to the kit; its
 * settings ride along as JSON in data-epk, so the kit (assets/epks/kit.js)
 * gets them and the words from one parse of the page.
 */

namespace MediaWiki\Extension\PickiPediaContent;

class Epk {

	/** Keys that are always lists, even with one line. */
	private const LISTS = [ 'record', 'contact', 'link' ];

	/**
	 * @return array<string,string|string[]>
	 */
	public static function settings( string $input ): array {
		$out = [];
		foreach ( preg_split( '/\R/', $input ) as $line ) {
			if ( !preg_match( '/^\s*([a-z][a-z0-9-]*)\s*:\s*(.*?)\s*$/i', $line, $m ) || $m[2] === '' ) {
				continue;
			}
			$key = strtolower( $m[1] );
			if ( in_array( $key, self::LISTS, true ) ) {
				$out[$key][] = $m[2];
			} elseif ( isset( $out[$key] ) ) {
				$out[$key] = array_merge( (array)$out[$key], [ $m[2] ] );
			} else {
				$out[$key] = $m[2];
			}
		}
		return $out;
	}

	/**
	 * Where the kit of a page is, or null for a page that isn't one.
	 *
	 * @param int $ns The page's namespace (2 is User).
	 * @param string $dbKey The page's name, with underscores.
	 */
	public static function kitPath( int $ns, string $dbKey ): ?string {
		if ( $ns !== 2 || !preg_match( '#^([^/]+)/EPKs/([^/]+)$#', $dbKey, $m ) ) {
			return null;
		}
		return '/epks/' . rawurlencode( $m[1] ) . '/' . rawurlencode( $m[2] );
	}

	public static function render( string $input, ?string $kitPath ): string {
		$settings = self::settings( $input );
		$rows = '';
		foreach ( $settings as $key => $value ) {
			foreach ( (array)$value as $one ) {
				$rows .= '<tr><th>' . htmlspecialchars( $key ) . '</th><td>' . htmlspecialchars( $one ) . '</td></tr>';
			}
		}
		$head = $kitPath === null
			? 'Press kit settings (a kit is shown only from User:<who>/EPKs/<which>)'
			: 'Press kit settings. <a href="' . htmlspecialchars( $kitPath ) . '">See it as a press kit →</a>';
		if ( $kitPath === null ) {
			$head = htmlspecialchars( $head );
		}
		return '<div class="pp-epk-settings" data-epk="'
			. htmlspecialchars( json_encode( $settings, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ), ENT_QUOTES )
			. '"><p>' . $head . '</p><table>' . $rows . '</table></div>';
	}
}
