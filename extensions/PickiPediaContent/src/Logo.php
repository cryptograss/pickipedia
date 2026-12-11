<?php
/**
 * The wiki's mark in the sidebar: one of six drawings of the circle round the fire, with women among
 * the players, a different one on each page (Justin, #interfaces, 8 Dec 2026). The drawings are edits
 * of File:Pickipedia-quarter-transparent.png, uploaded as File:Pickipedia-quarter-women-1.png to -6;
 * assets/logos/ holds each cut for the sidebar, by day (day-N.png) and by night (night-N.png, the
 * name in night's ink), 270px drawn at 135.
 *
 * Which one is a class on <body>, pp-logo-N, chosen by the server: the stylesheets
 * (ext.pickipediaContent.css by day, night/night.less by night) put the matching picture behind
 * #p-logo, so the page paints with it, with no script and no swap.
 *
 * @file
 */

namespace MediaWiki\Extension\PickiPediaContent;

use MediaWiki\Output\OutputPage;

class Logo {

	/** How many drawings there are: assets/logos/day-1.png to day-COUNT.png, and night's the same. */
	public const COUNT = 6;

	/**
	 * The class for each drawing, written out whole and in double quotes: tests/check-classes.php reads
	 * names, not arithmetic, and a name the stylesheets style but nothing here says fails it, which stops
	 * the build at its gate ("styled but nothing emits it"). As 'pp-logo-' . $n it stopped every build
	 * from 01:25Z on 9 Dec 2026 until this.
	 */
	public const CLASSES = [ "pp-logo-1", "pp-logo-2", "pp-logo-3", "pp-logo-4", "pp-logo-5", "pp-logo-6" ];

	/** The class for drawing $n. */
	public static function bodyClass( int $n ): string {
		return self::CLASSES[ $n - 1 ];
	}

	public static function onPage( OutputPage $out ): void {
		$out->addBodyClasses( self::bodyClass( random_int( 1, self::COUNT ) ) );
	}
}
