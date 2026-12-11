<?php
/**
 * {{#connectome:}}: the connectome card on a musician's page (Justin, #connectome, 13 Nov 2026), put there by
 * Template:MusicianInfo.
 *
 * The cards are drawn at deploy, by tools/connectome_card.py from the connectome store, one file per page under
 * assets/connectome/cards/, named by the md5 of the page's title. Here a card is only read and put into the page
 * as it is: an inline SVG can't pass through wikitext (the sanitizer drops it), and nothing a reader or editor
 * writes reaches the file -- the builder escapes every name and title it draws. A page the store doesn't know
 * gets nothing, not an empty box.
 */

namespace MediaWiki\Extension\PickiPediaContent;

class Connectome {

	/** How every card the builder writes begins; anything else in the folder is not a card. */
	public const OPENING = '<div class="connectome-card"';

	/** Where the builder keeps the cards, under the wiki's root. */
	public static function dir(): string {
		$root = defined( 'MW_INSTALL_PATH' ) ? MW_INSTALL_PATH : ( $GLOBALS['IP'] ?? '' );
		return rtrim( (string)$root, '/' ) . '/assets/connectome/cards';
	}

	/** How every picker's page in words begins (tools/connectome_words.py); anything else there is not one. */
	public const WORDS_OPENING = '<div class="connectome-words"';

	/** Where the builder keeps each picker's page in words: beside the cards folder. */
	public static function wordsDir( ?string $cards = null ): string {
		return dirname( rtrim( $cards ?? self::dir(), '/' ) ) . '/words';
	}

	/**
	 * A picker's page in words, as HTML: the records and shows the bacon graphs have them on, in the graphs' own
	 * order (Justin, by voice in #ramp, 11 Dec 2026, 18:05Z: the wiki and the graphs are to "stop being two different
	 * things"). Written at each build from the graph just made, one file a picker, named as a card is. '' for a
	 * page the graph has on nothing.
	 */
	public static function wordsFor( string $dir, string $title ): string {
		if ( $title === '' ) {
			return '';
		}
		$file = self::fileFor( $dir, $title );
		if ( !is_file( $file ) ) {
			return '';
		}
		$html = file_get_contents( $file );
		if ( !is_string( $html ) || strncmp( $html, self::WORDS_OPENING, strlen( self::WORDS_OPENING ) ) !== 0 ) {
			return '';
		}
		return $html;
	}

	/** The graph's names (tools/connectome_card.py writes names.json beside the cards): each picker the graph
	 *  knows -> the spellings its sources used. */
	public static function namesFile( string $dir ): string {
		return dirname( rtrim( $dir, '/' ) ) . '/names.json';
	}

	/** How a name is compared: case, spacing, underscores and surrounding quotes don't count. */
	public static function fold( string $s ): string {
		$s = trim( str_replace( '_', ' ', $s ), " \t\n\r\0\x0B\"'" );
		$s = preg_replace( '/\s+/u', ' ', $s ) ?? $s;
		return mb_strtolower( $s, 'UTF-8' );
	}

	/** @var array<string,array<string,string>> each names file read, as fold(spelling) -> the graph's name */
	private static $named = [];

	/**
	 * The graph's own name for what a reader searched, or '' when the graph knows nobody by it (Justin,
	 * #emergence, 8 Dec 2026: a search for a person "gets no apparent response, even if we have a bacon graph for
	 * them"). The name as the graph writes it, or any spelling a source used for that picker.
	 */
	public static function pickerNamed( string $namesFile, string $term ): string {
		$term = self::fold( $term );
		if ( $term === '' ) {
			return '';
		}
		if ( !isset( self::$named[$namesFile] ) ) {
			$index = [];
			$raw = is_file( $namesFile ) ? file_get_contents( $namesFile ) : false;
			$names = is_string( $raw ) ? json_decode( $raw, true ) : null;
			if ( is_array( $names ) ) {
				// A spelling first, so that a picker's own name, set after, wins where two pickers share a spelling.
				foreach ( $names as $name => $spellings ) {
					foreach ( is_array( $spellings ) ? $spellings : [] as $sp ) {
						$index[self::fold( (string)$sp )] ??= (string)$name;
					}
				}
				foreach ( $names as $name => $spellings ) {
					$index[self::fold( (string)$name )] = (string)$name;
				}
			}
			self::$named[$namesFile] = $index;
		}
		return self::$named[$namesFile][$term] ?? '';
	}

	/** Where the big graph opens on one picker, as the cards write it. */
	public static function graphUrl( string $name ): string {
		return '/bacon?' . http_build_query( [ 'p' => $name ] );
	}

	/** The file that holds a page's card. */
	public static function fileFor( string $dir, string $title ): string {
		return rtrim( $dir, '/' ) . '/' . md5( $title ) . '.html';
	}

	/** The file that holds one cut's card: the page's title and the cut's own params, as the block states
	 *  them — so {{Studio cut}} can name its own card from the very params it renders, and a page with five
	 *  cuts carries five graphs beside its five blocks. The builder (tools/connectome_card.py) derives the
	 *  same name from the same block. */
	public static function cutFileFor( string $dir, string $title, string $record, string $number, string $cid ): string {
		return rtrim( $dir, '/' ) . '/' . md5( $title . '|' . $record . '|' . $number . '|' . $cid ) . '.html';
	}

	/** A page's card, as HTML; '' when the store has none for it. A cut that names itself by its block's
	 *  record, number or cid gets that cut's own card; a bare call gets the page's whole stack. */
	public static function cardFor( string $dir, string $title, string $record = '', string $number = '',
		string $cid = '' ): string {
		if ( $title === '' ) {
			return '';
		}
		$file = ( $record === '' && $number === '' && $cid === '' )
			? self::fileFor( $dir, $title )
			: self::cutFileFor( $dir, $title, $record, $number, $cid );
		if ( !is_file( $file ) ) {
			return '';
		}
		$html = file_get_contents( $file );
		if ( !is_string( $html ) || strncmp( $html, self::OPENING, strlen( self::OPENING ) ) !== 0 ) {
			return '';
		}
		return $html;
	}
}
