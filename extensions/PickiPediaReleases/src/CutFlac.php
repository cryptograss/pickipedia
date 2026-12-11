<?php
/**
 * {{#downloadflac:<track CID>}}: "Download this track (flac)" and "Download
 * this whole dang record (flac)", for the box of a studio cut on its song's
 * page ({{Studio cut}}, Module:Studio sessions).
 *
 * Justin, #connectome, 8 Dec 2026, 07:06Z: "if you're listening to an ogg
 * track on rabbithole, we need a "Download this track (flac)" button, and a
 * "Download this whole dang record (flac)" button". They were built under
 * Rabbithole's player first, and came off it the same day (23:07Z: "these
 * buttons are taking up real-estate that's much too valuable. Maybe instead
 * it belongs on the Studio Cut template?"). A download is something done
 * once, from the page that says what the cut is; the player's room is for
 * what is playing.
 *
 * Both are links to delivery-kid's gateway and nothing more, so nothing is
 * stored twice and nothing runs in the browser:
 *
 *   - the track: its flac's own CID (the Release's encodings.flac), with
 *     ?filename= and ?download=true, which the gateway answers as an
 *     attachment under that name: "10-Victory.flac", as it is called in its
 *     record's folder;
 *   - the record: the track's parent_release is a folder with flac/ in it,
 *     and the gateway hands a folder over as one tar (?format=tar), made as
 *     it is sent. Inside the tar the folder goes by its CID; the gateway
 *     names it.
 *
 * Nothing on a record's Release page says it has a flac/ folder. Every
 * record that lists its tracks has had one (two, on 8 Dec 2026), and the one
 * that has none, the encrypted Vowel Sounds, lists no tracks: so the record's
 * button is given where the record lists this track among its own.
 *
 * render() is pure, so it can be checked without a wiki
 * (tests/check-cut-flac.php); forTrack() reads the two Release pages.
 *
 * @file
 * @ingroup Extensions
 */

namespace MediaWiki\Extension\PickiPediaReleases;

class CutFlac {

	/** Text as a file's name: nothing a filesystem refuses, no path, no dots to lead with, one space where there were several. */
	public static function fileName( string $text, string $fallback = 'track' ): string {
		$clean = preg_replace( '/[\x00-\x1f\x7f]/u', ' ', $text ) ?? '';
		$clean = preg_replace( '/[\\\\\/:*?"<>|]/u', '-', $clean ) ?? '';
		$clean = preg_replace( '/\s+/u', ' ', $clean ) ?? '';
		$clean = trim( mb_substr( trim( $clean, " ." ), 0, 120 ), " ." );
		return $clean !== '' ? $clean : $fallback;
	}

	/** Bytes, the way a person says them: "24 MB", "1.2 GB"; '' for none. */
	public static function sizeSaid( $bytes ): string {
		if ( !is_numeric( $bytes ) || $bytes <= 0 ) {
			return '';
		}
		$n = (float)$bytes;
		if ( $n >= 1e9 ) {
			return number_format( $n / 1e9, 1 ) . ' GB';
		}
		if ( $n >= 1e6 ) {
			return round( $n / 1e6 ) . ' MB';
		}
		return max( 1, round( $n / 1e3 ) ) . ' kB';
	}

	/** A CID as far as it is one: letters and digits only, or ''. */
	private static function cid( $value ): string {
		return is_string( $value ) && preg_match( '/^[A-Za-z0-9]{20,120}$/', trim( $value ) ) ? trim( $value ) : '';
	}

	private static function link( string $path, string $name, string $extra = '' ): string {
		return ReleaseDownload::GATEWAY . $path . '?' . $extra . 'filename=' . rawurlencode( $name ) . '&download=true';
	}

	/**
	 * The track's flac: [ href, name, size ], or null where its Release has
	 * none (a video, a lone upload in another format).
	 *
	 * @param array $track The track's Release YAML, parsed
	 */
	public static function trackFlac( array $track, string $trackCid ): ?array {
		$flac = self::cid( $track['encodings']['flac'] ?? null );
		if ( $flac === '' && ( $track['file_type'] ?? '' ) === 'audio/flac' ) {
			$flac = self::cid( $trackCid );                      // a Release that is the flac itself
		}
		if ( $flac === '' ) {
			return null;
		}
		$n = is_numeric( $track['track_number'] ?? null ) ? (int)$track['track_number'] : 0;
		$title = is_scalar( $track['title'] ?? null ) ? (string)$track['title'] : '';
		$name = ( $n > 0 ? str_pad( (string)$n, 2, '0', STR_PAD_LEFT ) . '-' : '' ) . self::fileName( $title ) . '.flac';
		return [
			'href' => self::link( $flac, $name ),
			'name' => $name,
			'size' => self::sizeSaid( $track['encoding_sizes']['flac'] ?? ( $flac === $trackCid ? ( $track['file_size'] ?? null ) : null ) ),
		];
	}

	/**
	 * The record's flacs as one tar: [ href, name, tracks ], or null where
	 * the record does not list this track among its own.
	 *
	 * @param array $record The record's Release YAML, parsed
	 */
	public static function recordFlac( array $record, string $recordCid, string $trackCid ): ?array {
		$recordCid = self::cid( $recordCid );
		$tracks = OnTheRecord::tracks( $record );
		if ( $recordCid === '' || !in_array( $trackCid, array_column( $tracks, 'cid' ), true ) ) {
			return null;
		}
		$title = is_scalar( $record['title'] ?? null ) ? (string)$record['title'] : '';
		$name = self::fileName( $title, 'record' ) . ' (flac).tar';
		return [ 'href' => self::link( $recordCid . '/flac', $name, 'format=tar&' ), 'name' => $name, 'tracks' => count( $tracks ) ];
	}

	/**
	 * The two buttons, as wikitext on one line (a newline inside a div turns
	 * into a paragraph); '' where the track has no flac. They are drawn as
	 * the pills of the record's row are ({{#ontherecord:}}), so day and night
	 * colour them alike.
	 */
	public static function render( array $track, string $trackCid, array $record, string $recordCid ): string {
		$one = self::trackFlac( $track, $trackCid );
		if ( !$one ) {
			return '';
		}
		$all = self::recordFlac( $record, $recordCid, $trackCid );
		$pill = 'display:inline-block; padding:.1em .6em; border-radius:999px; line-height:1.4;'
			. ' white-space:nowrap; font-size:.85em; border:1px solid #9aa895; background:#f1f4ef;';
		$button = static function ( array $file, string $says, string $more ) use ( $pill ): string {
			return '<span class="pp-cut-flac-button" style="' . $pill . '" title="' . OnTheRecord::escape( $file['name'] ) . '">'
				. '[' . $file['href'] . ' <span style="color:#2d5016;">&#x2B07; ' . $says . '</span>]'
				// (what goes with it, its size or its tracks, in the words' own colour: as a qualifier it was grey
				// on the pill, 4.3 to 1 by day, and by night brighter than the words it goes with)
				. ( $more !== '' ? ' <span style="color:#2d5016;">&middot; ' . $more . '</span>' : '' ) . '</span>';
		};
		$out = $button( $one, 'Download this track (flac)', $one['size'] );
		if ( $all ) {
			$out .= $button( $all, 'Download this whole dang record (flac)',
				$all['tracks'] . ( $all['tracks'] === 1 ? ' track' : ' tracks' ) . ', one .tar' );
		}
		return '<div class="pp-cut-flac plainlinks" style="margin:.3em 0 .6em; display:flex; flex-wrap:wrap; gap:.3em .35em;">'
			. $out . '</div>';
	}

	/**
	 * The buttons for a track, read from the wiki: its Release page, and the
	 * one it names as its parent_release. Both are recorded as the page's
	 * templates, so editing either re-renders it.
	 *
	 * @param \Parser $parser
	 * @return string Wikitext, or '' when the track has no flac
	 */
	public static function forTrack( $parser, string $trackCid ): string {
		$trackCid = trim( $trackCid );
		if ( $trackCid === '' ) {
			return '';
		}
		$track = OnTheRecord::read( $parser, $trackCid );
		if ( !$track ) {
			return '';
		}
		$recordCid = is_string( $track['parent_release'] ?? null ) ? trim( $track['parent_release'] ) : '';
		$record = $recordCid !== '' ? OnTheRecord::read( $parser, $recordCid ) : [];
		return self::render( $track, $trackCid, $record, $recordCid );
	}
}
