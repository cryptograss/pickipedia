<?php

namespace MediaWiki\Extension\PickiPediaVerification;

use MediaWiki\Hook\BeforePageDisplayHook;
use MediaWiki\Hook\ParserFirstCallInitHook;
use Parser;
use PPFrame;

/**
 * The <proposed> tag.
 *
 * Marks a single bot-proposed claim, whatever shape that claim takes.
 *
 *     <proposed by="Magent" source="stationinn.com" note="the 2019 setlist">
 *     {{Show|artists=Billy Strings|venue=The Station Inn|blockheight=24140272}}
 *     </proposed>
 *
 * Why a tag rather than a template. {{Bot_proposes}} is a template call, so a
 * pipe anywhere in the content splits the parameter and has to be escaped to
 * {{!}} going in and unescaped coming out. Missing that unescape is what left
 * [[File:Ahbck4.jpg{{!}}right{{!}}thumb{{!}}...]] on ~25 pages, and escaping
 * into the middle of a template call is what produced
 * [[File:Instrument-icon-banjo[unverified].png]] in cryptograss/pickipedia#43.
 *
 * The preprocessor pulls extension-tag content out before it parses templates
 * and parameters — the same reason <nowiki> and <pre> can hold braces and
 * pipes freely — so none of that applies here. There is nothing to escape,
 * which means there is nothing to forget to unescape.
 *
 * It also means a claim can be marked without the template it lives in knowing
 * anything about verification. {{Show}} implements |status=proposed and renders
 * it better than a generic wrapper can, so prefer that where it exists; this is
 * for everything else, including markup that cannot carry a parameter at all.
 */
class ParserHooks implements ParserFirstCallInitHook, BeforePageDisplayHook {

	/** Review queue that {{Bot_proposes}} also feeds. */
	private const TRACKING_CATEGORY = 'Pages with unverified bot claims';

	/**
	 * Elements that must not be wrapped in a <span>.
	 *
	 * A proposed claim is usually a template that renders a block — an
	 * infobox, a list — but it can equally be a clause inside a sentence.
	 * Wrapping a <div> in a <span> produces invalid nesting that browsers
	 * silently restructure, which moves the marker off the thing it marks.
	 */
	private const BLOCK_ELEMENTS = 'div|table|ul|ol|dl|h[1-6]|blockquote|p|figure|section|hr|pre';

	/**
	 * @param Parser $parser
	 * @return void
	 */
	public function onParserFirstCallInit( $parser ) {
		$parser->setHook( 'proposed', [ self::class, 'render' ] );
	}

	/**
	 * Load the Verify button.
	 *
	 * For readers who could actually verify something, and on views of a page
	 * rather than its history or its source. The script itself finds the
	 * markers; it does nothing on a page that holds none.
	 *
	 * @param \OutputPage $out
	 * @param \Skin $skin
	 * @return void
	 */
	public function onBeforePageDisplay( $out, $skin ): void {
		if ( !$out->getUser()->isRegistered() ) {
			return;
		}
		if ( $out->getRequest()->getVal( 'action', 'view' ) !== 'view' ) {
			return;
		}
		$out->addModules( [ 'ext.pickipediaVerification.verify' ] );
	}

	/**
	 * Render a <proposed> block.
	 *
	 * @param string|null $input Wikitext between the tags.
	 * @param array $args Tag attributes.
	 * @param Parser $parser
	 * @param PPFrame $frame
	 * @return string HTML.
	 */
	public static function render( ?string $input, array $args, Parser $parser, PPFrame $frame ): string {
		if ( $input === null || trim( $input ) === '' ) {
			// An empty marker would claim nothing while still counting as a
			// marker, which is worse than no tag at all.
			return '';
		}

		// Register the category by parsing it along with the content rather
		// than calling ParserOutput::addCategory(), whose signature has moved
		// around between releases. Categories are extracted during parsing, so
		// this adds nothing to the rendered output.
		$wikitext = $input . "\n[[Category:" . self::TRACKING_CATEGORY . "]]";
		$html = $parser->recursiveTagParse( $wikitext, $frame );

		$parser->getOutput()->addModuleStyles( [ 'ext.pickipediaVerification.styles' ] );

		$by = isset( $args['by'] ) ? trim( $args['by'] ) : '';
		$source = isset( $args['source'] ) ? trim( $args['source'] ) : '';
		// What the proposer says about the claim, for the person verifying it:
		// where in the source to look, or "supporting text" for words that
		// only explain the page and cite nothing (Justin, 10 Nov).
		$note = isset( $args['note'] ) ? trim( $args['note'] ) : '';
		// action="remove": a proposal that this goes, not that it is so. It
		// stays on the page, struck through, so the person verifying sees
		// what would be lost; verifying it takes it away (SpecialVerifyBotEdits).
		$removal = isset( $args['action'] ) && strtolower( trim( $args['action'] ) ) === 'remove';

		$element = preg_match( '/^\s*<(?:' . self::BLOCK_ELEMENTS . ')\b/i', $html ) ? 'div' : 'span';
		$classes = 'pv-proposed pv-proposed--' . ( $element === 'div' ? 'block' : 'inline' )
			. ( $removal ? ' pv-proposed--removal' : '' );

		$attributes = [
			'class' => $classes,
			'title' => self::hoverText( $by, $removal ),
			// The wikitext this marker wraps, so the verify gadget can find the
			// block it has to rewrite.
			//
			// Without it the gadget has only the rendered text to go on, and
			// searches the page source for that — which works for a sentence,
			// where source and output are nearly the same, and cannot work for
			// a template call, where the output appears nowhere in the source.
			// Every claim that was a template answered "could not find the
			// claim in page source", about a page nobody had touched
			// (pickipedia#122).
			//
			// Trimmed, because that is the form the gadget puts back when it
			// unwraps the marker.
			'data-pv-claim' => trim( $input ),
		];
		if ( $by !== '' ) {
			$attributes['data-proposed-by'] = $by;
		}
		if ( $source !== '' ) {
			$attributes['data-source'] = $source;
		}
		if ( $note !== '' ) {
			$attributes['data-note'] = $note;
		}
		if ( $removal ) {
			$attributes['data-pv-action'] = 'remove';
		}

		// Line breaks go in as character references, so the opening tag is one line. What a tag hook
		// returns still goes through the parser's block-level pass, which works line by line: a line
		// break inside data-pv-claim began a paragraph there, and every proposed infobox carried
		// "{{MusicianInfo\n<p>|name=..." for a claim, which matches nothing in the page source. Its
		// Verify answered "Could not find the claim in page source" (Skyler, #connectome, 15 Dec 2026,
		// on Samson Grisman; the same on every proposed MusicianInfo, BandInfo and Record box). The
		// browser reads &#10; back as the line break, so the gadget gets the wikitext as written.
		$open = '<' . $element;
		foreach ( $attributes as $name => $value ) {
			$open .= ' ' . $name . '="'
				. str_replace( [ "\r", "\n" ], [ '&#13;', '&#10;' ], htmlspecialchars( $value, ENT_QUOTES ) )
				. '"';
		}
		$open .= '>';

		return $open . $html . self::badge( $by, $source, $removal, $note ) . '</' . $element . '>';
	}

	/**
	 * Hover text naming who proposed the claim.
	 *
	 * @param string $by Proposer, possibly empty.
	 * @return string
	 */
	private static function hoverText( string $by, bool $removal = false ): string {
		$key = $removal ? 'pickipediaverification-removal-hover' : 'pickipediaverification-proposed-hover';
		return $by === ''
			? wfMessage( $key . '-anon' )->text()
			: wfMessage( $key )->params( $by )->text();
	}

	/**
	 * The visible "unverified" marker.
	 *
	 * @param string $by Proposer, possibly empty.
	 * @param string $source Source hint, possibly empty.
	 * @param bool $removal Whether this proposes a removal.
	 * @param string $note The proposer's note, possibly empty.
	 * @return string HTML.
	 */
	private static function badge( string $by, string $source, bool $removal = false, string $note = '' ): string {
		$label = wfMessage( $removal ? 'pickipediaverification-removal-badge' : 'pickipediaverification-proposed-badge' )->text();
		$badge = '<sup class="pv-proposed__badge">[' . htmlspecialchars( $label ) . ']</sup>';

		if ( $by === '' && $source === '' ) {
			return $badge;
		}

		$byline = $removal
			? wfMessage( 'pickipediaverification-removal-byline' )->params( $by )->text()
			: ( $source === ''
			? wfMessage( 'pickipediaverification-proposed-byline' )->params( $by )->text()
			: wfMessage( 'pickipediaverification-proposed-byline-source' )
				->params( $by, $source )->text() );

		if ( $note !== '' ) {
			$byline .= ' · ' . $note;
		}

		return $badge . '<span class="pv-proposed__byline">'
			. htmlspecialchars( $byline ) . '</span>';
	}
}
