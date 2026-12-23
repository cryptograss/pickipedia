<?php
/**
 * Special:ReportShow — who's playing, where, and when, and a show has its page.
 *
 * Justin, #connectome, 2 Dec 2026: "make that box, and a solid show form generally - make the experience of
 * reporting a show more seamless". The form is drawn and sent by resources/showReport/reportShow.js, which makes
 * the page in the reader's own name through the API; what it writes is resources/showReport/lineup.js's. This
 * gives it a signed-in reader, the block as it is now, and anything the link that brought them here filled in
 * (?artists=, ?venue=, from a band's, a picker's or a venue's page: Hooks::addShowReport; and ?day=, ?tape=, from a
 * tape's bacon graph, by its "I was there": Justin, #connectome, 23 Dec 2026).
 */

namespace MediaWiki\Extension\PickiPediaContent;

use MediaWiki\Extension\PickiPediaReleases\BlockHeight;
use MediaWiki\Html\Html;
use MediaWiki\SpecialPage\SpecialPage;

class SpecialReportShow extends SpecialPage {

	public function __construct() {
		parent::__construct( 'ReportShow', 'edit' );
	}

	/**
	 * The block now: BlockHeight's, as every other "now" on this wiki is (each Deliver page stamps an upload with
	 * it): from the chain, cached two minutes, or BlockHeight's own estimate when the node won't answer. Null
	 * without PickiPediaReleases, and the form then works from lineup.js's anchor and says the block is an
	 * estimate.
	 *
	 * @return int|null
	 */
	public static function blockNow(): ?int {
		return class_exists( BlockHeight::class ) ? BlockHeight::current() : null;
	}

	/**
	 * @param string|null $par Unused
	 */
	public function execute( $par ) {
		$this->setHeaders();
		$this->requireNamedUser( 'pickipediacontent-reportshow-login' );
		$this->checkPermissions();

		$out = $this->getOutput();
		$request = $this->getRequest();
		$out->addModuleStyles( [ 'ext.pickipediaContent.showReport.styles' ] );
		$out->addModules( [ 'ext.pickipediaContent.reportShow' ] );
		$out->addJsConfigVars( 'wgPickipediaReportShow', [
			'block' => self::blockNow(),
			'artists' => ShowReport::prefill( $request->getVal( 'artists' ) ),
			'venue' => ShowReport::prefill( $request->getVal( 'venue' ) ),
			'day' => ShowReport::day( $request->getVal( 'day' ) ),
			'tape' => ShowReport::tape( $request->getVal( 'tape' ) ),
		] );
		$out->addHTML( Html::rawElement( 'div', [ 'id' => 'pp-report-show' ],
			Html::element( 'p', [], $this->msg( 'pickipediacontent-reportshow-noscript' )->text() ) ) );
	}

	/** @inheritDoc */
	protected function getGroupName() {
		return 'pagetools';
	}
}
