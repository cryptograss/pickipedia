<?php
/**
 * "Show preview" of a post, as the post will read: Broadside's own page, in a frame over the edit form.
 *
 * Justin, #interfaces, 31 Dec 2026: "is there a way for the mediawiki 'Show Preview' to show our styled preview
 * instead of the default mediawiki style?" The edit form stays in the wiki's own skin; a frame, because the two
 * have stylesheets that would restyle each other, and because a poster is sized by its window. The page in the
 * frame is made here with the preview, by the same skin that draws it once it's saved, and sent inside the form's
 * page (srcdoc): nothing is asked for a second time, and nothing unsaved is kept anywhere.
 *
 * @file
 */

namespace MediaWiki\Extension\PickiPediaContent\Posts;

use MediaWiki\Content\Content;
use MediaWiki\Context\DerivativeContext;
use MediaWiki\EditPage\EditPage;
use MediaWiki\Html\Html;
use MediaWiki\MediaWikiServices;
use MediaWiki\Output\OutputPage;
use MediaWiki\Parser\ParserOutput;
use MediaWiki\Title\Title;

class Preview {

	/** Set on the framed page's OutputPage: Broadside then leaves off all but the post (frame.css, bs-previewing). */
	public const PROP = 'pp-post-preview';

	/** Whether what is being edited will be read as a post. A new one isn't a page yet, so PostData::isPost can't say. */
	public static function applies( Title $title ): bool {
		return PostData::enabled() && $title->getNamespace() === NS_USER && Post::isPostTitle( $title->getText() )
			&& $title->getContentModel() === CONTENT_MODEL_WIKITEXT;
	}

	/**
	 * The preview, and its ParserOutput; null when the wiki's own preview is the right one: not a post, marked
	 * __NOTAPOST__, a redirect, or a form that came back with something to say (a conflict, a lost session).
	 */
	public static function of( EditPage $edit, Content $content ): ?array {
		$title = $edit->getTitle();
		if ( !self::applies( $title ) || $edit->section === 'new' || $edit->isConflict || $content->isRedirect()
			|| $edit->getContext()->getRequest()->getCheck( 'wpSave' )
		) {
			return null;
		}
		// As EditPage::doPreviewParse does it, which is its own.
		$services = MediaWikiServices::getInstance();
		$context = new DerivativeContext( $edit->getContext() );
		$options = $edit->getArticle()->getPage()->makeParserOptions( $context );
		$options->setRenderReason( 'page-preview' );
		$options->setIsPreview( true );
		$options->setIsSectionPreview( (string)$edit->section !== '' );
		$written = $services->getContentTransformer()->preSaveTransform( $content, $title, $context->getUser(), $options );
		$parsed = $services->getContentRenderer()->getParserOutput( $written, $title, null, $options );
		if ( $parsed->getPageProperty( PostData::PROP_NOT ) !== null ) {
			return null;
		}

		$out = new OutputPage( $context );
		$context->setOutput( $out );
		$context->setSkin( $services->getSkinFactory()->makeSkin( 'broadside' ) );
		$out->setProperty( self::PROP, true );
		$out->setPageTitle( htmlspecialchars( $title->getPrefixedText() ) );
		$out->setArticleFlag( true );
		// It is meant to be in a frame: without this MediaWiki's script takes the whole window for it, form and all.
		// The form's own page still says it may not be framed.
		$out->setPreventClickjacking( false );
		// A link in the frame opens beside the form, never over what isn't saved yet.
		$out->addHeadItem( 'pp-preview-base', '<base target="_blank">' );
		$out->addModules( 'skins.broadside.preview' );
		$out->addParserOutput( $parsed, [ 'enableSectionEditLinks' => false ] );
		$page = (string)$out->output( true );

		return [ self::note( $edit, $parsed ) . Html::element( 'iframe', [
			'class' => 'pp-post-preview',
			'title' => $context->msg( 'preview' )->text(),
			'srcdoc' => $page,
		] ), $parsed ];
	}

	/** What the wiki says over any preview: that it is one, the way down to the form, and what the parser warns of. */
	private static function note( EditPage $edit, ParserOutput $parsed ): string {
		$context = $edit->getContext();
		$note = $context->msg( 'previewnote' )->plain() . ' <span class="mw-continue-editing">[[#' . EditPage::EDITFORM_ID
			. '|' . $context->getLanguage()->getArrow() . ' ' . $context->msg( 'continue-editing' )->text() . ']]</span>';
		foreach ( $parsed->getWarnings() as $warning ) {
			$note .= "\n\n" . $warning;
		}
		return Html::rawElement( 'div', [ 'class' => 'previewnote' ],
			Html::rawElement( 'h2', [ 'id' => 'mw-previewheader' ], $context->msg( 'preview' )->escaped() )
			. Html::warningBox( $context->getOutput()->parseAsInterface( $note ) ) );
	}
}
