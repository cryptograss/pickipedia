<?php
/**
 * <todo>: a to-do list kept as YAML, shown as a checklist.
 *
 * Each magenta Mood keeps a running list of what its people have to do at
 * VersionControl:Todo/<slug> (memory-lane services/todo.py; until 20 Dec 2026 at
 * Cryptograss:Moods/<slug>/todo, which now redirects), and magenta
 * shows it beside the Mood. It is YAML, so emergents can keep it current and
 * magenta can read it:
 *
 *     <todo>
 *     - task: Merge memory-lane#117
 *       who: justin
 *       kind: merge
 *       link: https://github.com/jMyles/memory-lane/pull/117
 *       note: optional
 *       done: false
 *     </todo>
 *
 * Inside <pre> it read as YAML here too, with nothing a reader could click.
 * This tag shows it as a checklist instead: a task with a link is the link
 * (a web address, a page here, or a magenta Mood or message), done items are
 * folded away, and a list that cannot be read says where, over the text.
 *
 * render() is the whole of it and needs no wiki, so tests/check-todo.php can
 * run it; the hook only supplies how a link becomes an address.
 */

namespace MediaWiki\Extension\PickiPediaContent;

use Symfony\Component\Yaml\Exception\ParseException;
use Symfony\Component\Yaml\Yaml;

class Todo {

	public const MAGENTA = 'https://magenta.pickipedia.xyz';

	/** Where Mood to-do lists live: VersionControl:Todo/<mood> (Justin, #ramp, 14-18 Dec 2026; moved 20 Dec). */
	public const NAMESPACE = 3016;  // NS_VERSIONCONTROL (LocalSettings.php)
	public const PREFIX = 'Todo/';

	/** The kinds magenta reads as verify (todo_types.KINDS): one page each, linked. */
	public const VERIFY_KINDS = [ 'verify', 'check', 'qa' ];

	/**
	 * Whether a page is a Mood's to-do list. Its edits come many an hour, from people,
	 * emergents and the bot that ticks merges, and they're magenta's working state rather
	 * than the encyclopedia: Recent Changes hides them unless asked (Hooks).
	 *
	 * @param int $namespace
	 * @param string $dbKey The title without its namespace, underscores for spaces
	 * @return bool
	 */
	public static function isMoodList( int $namespace, string $dbKey ): bool {
		return $namespace === self::NAMESPACE
			&& str_starts_with( $dbKey, self::PREFIX ) && strlen( $dbKey ) > strlen( self::PREFIX );
	}

	/**
	 * Why a save of a to-do list is refused, or [] if it isn't.
	 *
	 * A verify item ticks itself by the one page its link names (magenta's
	 * todo_types.verified). Written by hand, one often named three pages and linked
	 * one, or linked Special:VerifyBotEdits: the first page verified ticked it, and the
	 * other two were never asked for again. So a verify item is one page, linked
	 * (Justin, #ramp, 20 Dec 2026: "one page per todo item, and we need links ... so
	 * that you are forced to provide exactly one link per item"). magenta writes them
	 * that way from a ```verify block in a Mood (magenta:magent/verify-form).
	 *
	 * Only an open verify item this save adds or changes (its task or its link) is
	 * read: the ones already there stay until someone touches them, and a tick, which
	 * only marks an item done, always passes. And a list this save makes unreadable,
	 * when it could be read before: Python's YAML takes a doubled key quietly, this
	 * wiki's refuses the list, so magenta showed lists the wiki couldn't (five, found
	 * 20 Dec 2026, the oldest broken since before 15 Nov).
	 *
	 * As magenta reads them (todo_types.verify_problem): a link is a page when it is
	 * this wiki's address for one, Special: pages aside; [[names]] in the task are
	 * compared with their first letter capitalised and underscores read as spaces.
	 *
	 * @param string|null $oldText The page as it was, or null if it's new.
	 * @param string $newText The page as this save leaves it.
	 * @param string $server This wiki's address, as in its links ("https://pickipedia.xyz").
	 * @return string[] One line per problem, naming the item.
	 */
	public static function refusals( ?string $oldText, string $newText, string $server ): array {
		$new = self::items( $newText );
		if ( !is_array( $new ) ) {
			return is_array( self::items( (string)$oldText ) ) ? [ $new ] : [];
		}
		$before = [];
		foreach ( self::items( (string)$oldText ) ?: [] as $item ) {
			$before[self::itemKey( $item )] = true;
		}
		$problems = [];
		foreach ( $new as $item ) {
			if ( !empty( $item['done'] ) || !in_array( strtolower( trim( (string)( $item['kind'] ?? '' ) ) ), self::VERIFY_KINDS, true )
				|| isset( $before[self::itemKey( $item )] ) ) {
				continue;
			}
			$problem = self::verifyProblem( $item, $server );
			if ( $problem !== '' ) {
				$problems[] = '"' . mb_strimwidth( trim( (string)$item['task'] ), 0, 80, '…' ) . '" ' . $problem;
			}
		}
		return $problems;
	}

	/**
	 * What's wrong with a verify item: '' if nothing.
	 *
	 * @param array $item
	 * @param string $server
	 * @return string
	 */
	public static function verifyProblem( array $item, string $server ): string {
		$title = self::pageOf( is_scalar( $item['link'] ?? null ) ? (string)$item['link'] : '', $server );
		if ( $title === null || stripos( $title, 'special:' ) === 0 ) {
			return 'links no page (its link must be the address of the one page to verify)';
		}
		preg_match_all( '/\[\[([^\[\]|]+?)(?:\|[^\[\]]+?)?\]\]/', (string)( $item['task'] ?? '' ), $m );
		foreach ( $m[1] as $named ) {
			$named = self::normal( $named );
			if ( $named !== '' && $named !== self::normal( $title ) ) {
				return "names [[$named]] as well as the page it links";
			}
		}
		return '';
	}

	/**
	 * The page a link is this wiki's address for, or null.
	 *
	 * @param string $link
	 * @param string $server
	 * @return string|null
	 */
	public static function pageOf( string $link, string $server ): ?string {
		$link = trim( $link );
		$base = rtrim( $server, '/' );
		if ( str_starts_with( $link, $base . '/wiki/' ) ) {
			$title = strtok( substr( $link, strlen( $base . '/wiki/' ) ), '#?' );
		} elseif ( str_starts_with( $link, $base . '/index.php?' ) ) {
			parse_str( (string)parse_url( $link, PHP_URL_QUERY ), $query );
			$title = is_string( $query['title'] ?? null ) ? $query['title'] : '';
		} else {
			return null;
		}
		$title = trim( str_replace( '_', ' ', rawurldecode( (string)$title ) ) );
		return $title === '' ? null : $title;
	}

	/**
	 * A title as the lists compare them: spaces for underscores, one space each, its first letter capitalised.
	 *
	 * @param string $title
	 * @return string
	 */
	private static function normal( string $title ): string {
		$title = trim( preg_replace( '/\s+/u', ' ', str_replace( '_', ' ', $title ) ) );
		return $title === '' ? '' : mb_strtoupper( mb_substr( $title, 0, 1 ) ) . mb_substr( $title, 1 );
	}

	/**
	 * An item, as far as whether a save changed it: its task and its link.
	 *
	 * @param array $item
	 * @return string
	 */
	private static function itemKey( array $item ): string {
		$field = static fn ( string $key ) => is_scalar( $item[$key] ?? null ) ? trim( (string)$item[$key] ) : '';
		return $field( 'task' ) . "\n" . $field( 'link' );
	}

	/**
	 * The items of every <todo> on a page, as arrays with a task: [] if it has none, or
	 * why its YAML can't be read.
	 *
	 * @param string $wikitext
	 * @return array[]|string
	 */
	public static function items( string $wikitext ) {
		$items = [];
		preg_match_all( '#<todo>(.*?)</todo>#is', $wikitext, $blocks );
		foreach ( $blocks[1] as $block ) {
			try {
				$parsed = Yaml::parse( trim( $block ) );
			} catch ( ParseException $e ) {
				$line = $e->getParsedLine();
				return 'leaves the list unreadable' . ( $line > 0 ? " at line $line of its YAML" : '' ) . ': '
					. $e->getMessage();
			}
			if ( $parsed === null ) {
				continue;
			}
			if ( !is_array( $parsed ) || !array_is_list( $parsed ) ) {
				return 'leaves the list unreadable: its YAML should be a list, each item starting "- task: ..."';
			}
			foreach ( $parsed as $raw ) {
				if ( is_string( $raw ) ) {
					$raw = [ 'task' => $raw ];
				}
				if ( is_array( $raw ) && is_scalar( $raw['task'] ?? null ) && trim( (string)$raw['task'] ) !== '' ) {
					$items[] = $raw;
				}
			}
		}
		return $items;
	}

	/**
	 * The list as HTML.
	 *
	 * @param string $text The YAML between the tags.
	 * @param callable $hrefFor string $link -> ?string address, or null for no link.
	 * @return string Escaped HTML, safe to return from a tag hook.
	 */
	public static function render( string $text, callable $hrefFor ): string {
		try {
			$items = Yaml::parse( trim( $text ) );
		} catch ( ParseException $e ) {
			$line = $e->getParsedLine();
			return self::problem( 'This list\'s YAML has a problem' . ( $line > 0 ? " at line $line" : '' )
				. ': ' . $e->getMessage(), $text );
		}
		if ( $items === null ) {
			$items = [];
		}
		if ( !is_array( $items ) || !array_is_list( $items ) ) {
			return self::problem( 'This list\'s YAML should be a list, each item starting "- task: ..."', $text );
		}
		$open = [];
		$done = [];
		foreach ( $items as $raw ) {
			if ( is_string( $raw ) ) {
				$raw = [ 'task' => $raw ];
			}
			if ( !is_array( $raw ) || !is_scalar( $raw['task'] ?? null ) || trim( (string)$raw['task'] ) === '' ) {
				continue;
			}
			if ( !empty( $raw['done'] ) ) {
				$done[] = self::item( $raw, $hrefFor );
			} else {
				$open[] = self::item( $raw, $hrefFor );
			}
		}
		$html = '<div class="pp-todo">';
		$html .= $open
			? '<ul class="pp-todo-open">' . implode( '', $open ) . '</ul>'
			: '<p class="pp-todo-empty">Nothing to do.</p>';
		if ( $done ) {
			$html .= '<details class="pp-todo-done"><summary>Done (' . count( $done ) . ')</summary>'
				. '<ul>' . implode( '', $done ) . '</ul></details>';
		}
		return $html . '</div>';
	}

	/**
	 * One item: its box, its task (a link, if it has one), who and what kind, its note.
	 *
	 * @param array $raw The item as parsed.
	 * @param callable $hrefFor As for render().
	 * @return string
	 */
	private static function item( array $raw, callable $hrefFor ): string {
		$words = trim( (string)$raw['task'] );
		$link = is_scalar( $raw['link'] ?? null ) ? trim( (string)$raw['link'] ) : '';
		$href = $link !== '' ? $hrefFor( $link ) : null;
		// A task with a link is one link, whole: a [[page]] inside it would be a
		// link in a link, which browsers cut apart (re's review of #164). The
		// note is never wrapped, so its pages stay links.
		$task = self::text( $words, $href === null ? $hrefFor : null );
		if ( $href !== null ) {
			$external = preg_match( '#^https?://#i', $href ) === 1;
			$task = '<a href="' . htmlspecialchars( $href ) . '"'
				. ( $external ? ' class="external" rel="nofollow"' : '' ) . '>' . $task . '</a>';
		}
		$who = $raw['who'] ?? [];
		if ( is_string( $who ) ) {
			$who = explode( ',', $who );
		}
		$who = array_values( array_filter( array_map(
			static fn ( $w ) => is_scalar( $w ) ? trim( (string)$w ) : '',
			is_array( $who ) ? $who : []
		) ) );
		$kind = is_scalar( $raw['kind'] ?? null ) ? trim( (string)$raw['kind'] ) : '';
		$meta = array_values( array_filter( [ $kind, implode( ', ', $who ) ] ) );
		$note = is_scalar( $raw['note'] ?? null ) ? trim( (string)$raw['note'] ) : '';
		return '<li class="pp-todo-item" id="' . htmlspecialchars( self::anchor( $words ) ) . '"><span class="pp-todo-box">' . ( empty( $raw['done'] ) ? '☐' : '☑' ) . '</span>'
			. '<div class="pp-todo-text"><span class="pp-todo-task">' . $task . '</span>'
			. ( $meta ? '<div class="pp-todo-meta">' . htmlspecialchars( implode( ' · ', $meta ) ) . '</div>' : '' )
			. ( $note !== '' ? '<div class="pp-todo-note">' . self::text( $note, $hrefFor ) . '</div>' : '' )
			. '</div></li>';
	}

	/**
	 * Words of a task or note: escaped, with `code` as code and [[Page]] or
	 * [[Page|label]] a link, as magenta shows them (Justin, 27 Oct 2026: the
	 * list names a dozen pages a reader had to search for). Brackets inside
	 * code stay as written.
	 *
	 * @param string $words
	 * @param callable|null $hrefFor As for render(); with none, brackets stay.
	 * @return string
	 */
	public static function text( string $words, ?callable $hrefFor = null ): string {
		$codes = [];
		$out = preg_replace_callback( '/`([^`\n]+)`/', static function ( array $m ) use ( &$codes ): string {
			$codes[] = '<code>' . $m[1] . '</code>';
			return "\x01" . ( count( $codes ) - 1 ) . "\x01";
		}, htmlspecialchars( $words ) );
		if ( $hrefFor !== null ) {
			$out = preg_replace_callback( '/\[\[([^\[\]|]+?)(?:\|([^\[\]]+?))?\]\]/',
				static function ( array $m ) use ( $hrefFor ): string {
					$title = trim( html_entity_decode( $m[1], ENT_QUOTES ) );
					$label = isset( $m[2] ) && trim( $m[2] ) !== '' ? trim( $m[2] ) : htmlspecialchars( $title );
					$href = $title !== '' ? $hrefFor( $title ) : null;
					return $href === null ? $m[0] : '<a href="' . htmlspecialchars( $href ) . '">' . $label . '</a>';
				}, $out );
		}
		return preg_replace_callback( '/\x01(\d+)\x01/', static fn ( array $m ) => $codes[(int)$m[1]], $out );
	}

	/**
	 * An item's name in a link (#todo-<its words>), the same one magenta gives it.
	 *
	 * @param string $task
	 * @return string
	 */
	public static function anchor( string $task ): string {
		$slug = trim( preg_replace( '/[^a-z0-9]+/', '-', strtolower( $task ) ), '-' );
		return 'todo-' . substr( $slug, 0, 60 );
	}

	/**
	 * A list that can't be read: why, then the text as it is.
	 *
	 * @param string $why
	 * @param string $text
	 * @return string
	 */
	private static function problem( string $why, string $text ): string {
		return '<div class="pp-todo pp-todo-problem"><p class="error">' . htmlspecialchars( $why ) . '</p>'
			. '<pre>' . htmlspecialchars( trim( $text ) ) . '</pre></div>';
	}

	/**
	 * Where a link field goes, from a page: a web address as it is; "#m-<id>"
	 * (a magenta message) and "#<slug>" (a Mood) in magenta -- a message in the
	 * Mood whose list this is; anything else, a page here.
	 *
	 * @param string $link The link field.
	 * @param string $pageTitle The page the list is on, prefixed ("VersionControl:Todo/x").
	 * @param callable $pageUrl string $title -> ?string, for a page here.
	 * @return string|null
	 */
	public static function hrefFrom( string $link, string $pageTitle, callable $pageUrl ): ?string {
		if ( preg_match( '#^https?://\S+$#i', $link ) ) {
			return $link;
		}
		if ( preg_match( '/^#m-[0-9a-f-]{8,36}$/i', $link ) ) {
			$at = str_replace( '_', ' ', $pageTitle );
			$slug = preg_match( '#^VersionControl:Todo/([^/]+)$#i', $at, $m )
				|| preg_match( '#^Cryptograss:Moods/([^/]+)/todo$#i', $at, $m )
				? rawurlencode( $m[1] ) : null;
			return $slug ? self::MAGENTA . "/moods/$slug/" . $link : null;
		}
		if ( preg_match( '/^#([\w-]+(?:\.[\w-]+)*)$/', $link, $m ) ) {
			return self::MAGENTA . '/moods/' . rawurlencode( $m[1] ) . '/';
		}
		return $pageUrl( $link );
	}
}
