<?php
/**
 * Clips: magenta's saved clips (Magenta:Clips), played on a page here as in a Mood (Justin, #interfaces,
 * 3 Dec 2026). A line of its own, "/clips huh" or "/clip huh", plays the clip saved as "huh"; so does
 * {{#clip:huh}}, anywhere. A width after the name, "/clips huh 200px" or {{#clip:huh|200px}}, makes it
 * no wider than that. A name magenta doesn't know is left as it was written.
 *
 * The video is magenta's kept copy (/moods/media/…), never Yarn's: Yarn's Cloudflare stops a reader with
 * a human check. Which clip a name is comes from magenta's /api/clips/, and its video from /api/yarn/<id>/,
 * both asked from here, on the server, and kept a while, so a page arrives with its clips in it. What a
 * clip is for (Magenta:Clips) is advice to us, and stays there.
 */

namespace MediaWiki\Extension\PickiPediaContent;

use MediaWiki\Html\Html;
use MediaWiki\MediaWikiServices;
use MediaWiki\Title\Title;

class Clips {
	/** A line that plays a clip: magenta's own pattern for an emergent's (services/clips.py, AGENT_PLAY). */
	public const LINE = "/^\\/(?:clips?|yarn)[ \\t]+([a-z0-9][a-z0-9_'’-]{0,90})(?:[ \\t]+(\\d{1,4}(?:px|em|rem|%)?))?[ \\t]*$/mi";
	/** How wide a clip may be asked to be: "200px", "12em", "50%", or a bare number of pixels. */
	public const WIDTH = '/^(\\d{1,4})(px|em|rem|%)?$/';
	/** The names, kept an hour: a clip saved in a Mood plays here within that. */
	private const NAMES_TTL = 3600;
	/** A clip's video: kept a day (its address is its hash, so it never changes under a name's id). */
	private const VIDEO_TTL = 86400;
	/** magenta didn't answer: asked again in five minutes. */
	private const MISS_TTL = 300;
	private const TIMEOUT = 3;

	/**
	 * What one clip is on the page: its video, and its name under it. $video and $still are addresses a
	 * reader's browser can reach. What it's for (Magenta:Clips) is advice to us, not words for a reader: left off.
	 */
	public static function html( string $name, string $video, ?string $still, string $width = '' ): string {
		$attrs = [
			'class' => "pp-clip-video",
			'src' => $video,
			'controls' => '',
			'playsinline' => '',
			'preload' => $still ? 'none' : 'metadata',
		];
		if ( $still ) {
			$attrs['poster'] = $still;
		}
		// Spans, not a figure: it may sit in a paragraph, and a video is allowed there.
		$box = [ 'class' => "pp-clip" ];
		$width = self::width( $width );
		if ( $width !== '' ) {
			$box['style'] = "max-width: min( 100%, $width );";
		}
		return Html::rawElement( 'span', $box,
			Html::element( 'video', $attrs )
			. Html::rawElement( 'span', [ 'class' => "pp-clip-name" ],
				Html::element( 'a', [ 'href' => Title::newFromText( 'Magenta:Clips' )->getLocalURL() ], "/clips $name" ) )
		);
	}

	/**
	 * $text with each line that plays a known clip replaced by what $play gives for its name (a strip
	 * marker, from the parser); a line naming no clip is left as written.
	 *
	 * @param callable(string):?string $play
	 */
	/** A width as asked for ("200", "200px", "12em", "50%"), as CSS; '' for none, or for anything else. */
	public static function width( string $asked ): string {
		if ( !preg_match( self::WIDTH, trim( $asked ), $m ) || (int)$m[1] === 0 ) {
			return '';
		}
		return (int)$m[1] . ( ( $m[2] ?? '' ) ?: 'px' );
	}

	public static function lines( string $text, callable $play ): string {
		if ( !preg_match( '/^\/(?:clips?|yarn)[ \t]/mi', $text ) ) {
			return $text;
		}
		return preg_replace_callback( self::LINE, static function ( $m ) use ( $play ) {
			return $play( mb_strtolower( $m[1] ), $m[2] ?? '' ) ?? $m[0];
		}, $text );
	}

	/**
	 * The clip saved under $name, as a reader's browser reaches it: ['video' =>, 'still' =>?],
	 * or null if magenta knows no such clip, or hasn't a copy of its video.
	 */
	public static function find( string $name ): ?array {
		$name = mb_strtolower( trim( $name ) );
		$saved = self::saved()[$name] ?? null;
		if ( !$saved ) {
			return null;
		}
		$kept = self::kept( $saved['clip'] );
		if ( !$kept ) {
			return null;
		}
		$public = self::public();
		return [
			'video' => self::absolute( $kept['url'], $public ),
			'still' => isset( $kept['still'] ) ? self::absolute( $kept['still'], $public ) : null,
		];
	}

	/** An address magenta gave ("/moods/media/…"), as a reader's browser reaches it. */
	public static function absolute( string $url, string $public ): string {
		return preg_match( '#^https?://#', $url ) ? $url : rtrim( $public, '/' ) . '/' . ltrim( $url, '/' );
	}

	/** {name: {clip}}: magenta's /api/clips/. */
	private static function saved(): array {
		return self::asked( 'names', '/api/clips/', self::NAMES_TTL, static function ( array $said ) {
			$by = [];
			foreach ( $said['clips'] ?? [] as $c ) {
				if ( isset( $c['name'], $c['clip'] ) ) {
					$by[mb_strtolower( $c['name'] )] = [ 'clip' => (string)$c['clip'] ];
				}
			}
			return $by;
		} );
	}

	/** {url, still?} of a clip's kept copy: magenta's /api/yarn/<id>/. */
	private static function kept( string $clip ): array {
		if ( !preg_match( '/^[0-9a-f-]{36}$/i', $clip ) ) {
			return [];
		}
		return self::asked( "video:$clip", "/api/yarn/$clip/", self::VIDEO_TTL, static function ( array $said ) {
			return isset( $said['url'] ) ? array_filter( [ 'url' => (string)$said['url'], 'still' => $said['still'] ?? null ] ) : [];
		} );
	}

	private static function public(): string {
		$config = MediaWikiServices::getInstance()->getMainConfig();
		return (string)$config->get( 'PickiPediaContentMagentaPublicUrl' );
	}

	/** magenta's answer at $path, shaped by $shape and kept $ttl seconds; [] kept briefly if it didn't say. */
	private static function asked( string $what, string $path, int $ttl, callable $shape ): array {
		$services = MediaWikiServices::getInstance();
		$base = rtrim( (string)$services->getMainConfig()->get( 'PickiPediaContentMagentaUrl' ), '/' );
		if ( $base === '' ) {
			return [];
		}
		$cache = $services->getMainWANObjectCache();
		return $cache->getWithSetCallback(
			$cache->makeKey( 'pp-clips', sha1( $what ) ),
			$ttl,
			static function ( $old, &$ttl ) use ( $services, $base, $path, $shape ) {
				try {
					$answer = $services->getHttpRequestFactory()->get( $base . $path,
						[ 'timeout' => self::TIMEOUT, 'connectTimeout' => 1, 'userAgent' => 'PickiPedia/1.0 (clips)' ],
						__METHOD__ );
					$said = $answer === null ? null : json_decode( $answer, true );
				} catch ( \Throwable $e ) {
					$said = null;
				}
				$found = is_array( $said ) ? $shape( $said ) : [];
				if ( !$found ) {
					$ttl = self::MISS_TTL;
				}
				return $found;
			}
		);
	}
}
