<?php
/**
 * PickiPediaContent — a home in the repository for the code and styling that
 * render articles.
 *
 * Why this exists: a Scribunto module and a line of site CSS are both program
 * code, and both were living only on the wiki, where nothing reviews them,
 * nothing records why they changed, and nothing can revert them. The
 * alternative usually proposed — giving a bot write access to
 * MediaWiki:Common.css and the Module: namespace — makes that worse rather
 * than better: site CSS is loaded for every reader on the real domain, it is
 * exempt from the verification gate that covers ordinary bot edits, and a
 * long-lived credential able to change it is a site-wide compromise waiting
 * for a bad day.
 *
 * So the code comes here instead, where a pull request is the way in.
 */

namespace MediaWiki\Extension\PickiPediaContent;

use MediaWiki\Extension\PickiPediaContent\Posts\Post;
use MediaWiki\Extension\PickiPediaContent\Posts\PostData;
use MediaWiki\Extension\PickiPediaContent\Posts\Preview;
use MediaWiki\Hook\AlternateEditPreviewHook;
use MediaWiki\Hook\BeforePageDisplayHook;
use MediaWiki\Hook\EditFilterMergedContentHook;
use MediaWiki\Html\Html;
use MediaWiki\Hook\GetDoubleUnderscoreIDsHook;
use MediaWiki\Hook\InternalParseBeforeLinksHook;
use MediaWiki\Hook\LinksUpdateCompleteHook;
use MediaWiki\Hook\RequestContextCreateSkinHook;
use MediaWiki\Page\Hook\PageDeleteCompleteHook;
use MediaWiki\Hook\PageMoveCompleteHook;
use MediaWiki\Hook\ParserFirstCallInitHook;
use MediaWiki\Hook\UploadCompleteHook;
use MediaWiki\Storage\Hook\PageSaveCompleteHook;
use MediaWiki\Hook\SidebarBeforeOutputHook;
use MediaWiki\Hook\SkinAfterContentHook;
use MediaWiki\Hook\SkinTemplateNavigation__UniversalHook;
use MediaWiki\Hook\LoginFormValidErrorMessagesHook;
use MediaWiki\MediaWikiServices;
use MediaWiki\Output\Hook\OutputPageParserOutputHook;
use MediaWiki\Revision\SlotRecord;
use MediaWiki\Permissions\Hook\GetUserPermissionsErrorsHook;
use MediaWiki\Preferences\Hook\GetPreferencesHook;
use MediaWiki\User\Options\Hook\SaveUserOptionsHook;
use MediaWiki\SpecialPage\Hook\ChangesListSpecialPageStructuredFiltersHook;
use MediaWiki\SpecialPage\SpecialPage;
use MediaWiki\Title\Title;
use Wikimedia\Rdbms\IExpression;
use Wikimedia\Rdbms\IReadableDatabase;
use Wikimedia\Rdbms\LikeValue;

class Hooks implements BeforePageDisplayHook, ParserFirstCallInitHook, GetUserPermissionsErrorsHook,
	ChangesListSpecialPageStructuredFiltersHook, SkinAfterContentHook, GetPreferencesHook, SaveUserOptionsHook,
	PageSaveCompleteHook, PageMoveCompleteHook, UploadCompleteHook, RequestContextCreateSkinHook,
	GetDoubleUnderscoreIDsHook, LinksUpdateCompleteHook, PageDeleteCompleteHook, InternalParseBeforeLinksHook,
	SkinTemplateNavigation__UniversalHook, LoginFormValidErrorMessagesHook, SidebarBeforeOutputHook,
	EditFilterMergedContentHook, OutputPageParserOutputHook, AlternateEditPreviewHook {

	/**
	 * A search for a picker the bacon graph knows shows that picker's graph above the results (Justin,
	 * #emergence, 8 Dec 2026: "It's weird behavior if someone searches someone and gets no apparent response, even
	 * if we have a bacon graph for them"). Most of the graph's pickers have no page here, so a search is where a
	 * reader asking for one of them lands. The card is the one tools/connectome_card.py drew for the name, as a
	 * page's card is; a picker with no card of their own still gets the way into the big graph.
	 *
	 * @param \MediaWiki\Specials\SpecialSearch $specialSearch
	 * @param \MediaWiki\Output\OutputPage $output
	 * @param string $term
	 * @return bool
	 */
	public function onSpecialSearchResultsPrepend( $specialSearch, $output, $term ) {
		$dir = Connectome::dir();
		$name = Connectome::pickerNamed( Connectome::namesFile( $dir ), (string)$term );
		if ( $name === '' ) {
			return true;
		}
		$title = Title::newFromText( $name );
		$known = $title && $title->exists();
		$card = Connectome::cardFor( $dir, $name );
		$line = $known ? '' : $output->msg( 'pickipediacontent-search-bacon' )->plaintextParams( $name )->escaped()
			. ' ' . Html::element( 'a', [ 'href' => Connectome::graphUrl( $name ) ],
				$output->msg( 'pickipediacontent-search-bacon-open' )->text() );
		if ( $line === '' && $card === '' ) {
			return true;
		}
		$output->addModuleStyles( [ 'ext.pickipediaContent.connectome.styles' ] );
		if ( $card !== '' ) {
			$output->addModules( [ 'ext.pickipediaContent.connectome' ] );
		}
		$output->addHTML( '<div class="connectome-search">' . $card
			. ( $line === '' ? '' : '<p class="connectome-search-line">' . $line . '</p>' ) . '</div>' );
		return true;
	}

	/**
	 * A post is read in its own skin, Broadside (Posts/SkinBroadside.php): chosen here, on the server, so the
	 * page arrives as it will look. Only the post as it reads: its edit form, its history, a diff and an old
	 * revision are the wiki's own pages. A skin asked for by name (?useskin=) is the one given, which is also
	 * the way to see a post as a plain wiki page.
	 */
	public function onRequestContextCreateSkin( $context, &$skin ) {
		$title = $context->getTitle();
		$request = $context->getRequest();
		if ( !$title || $request->getRawVal( 'useskin' ) !== null
			|| $request->getRawVal( 'action', 'view' ) !== 'view' || $request->getRawVal( 'veaction' ) !== null
			|| $request->getRawVal( 'diff' ) !== null || $request->getRawVal( 'oldid' ) !== null
			|| $request->getRawVal( 'redirect' ) === 'no' || $request->getCheck( 'printable' )
		) {
			return;
		}
		if ( PostData::enabled() && PostData::isPost( $title ) ) {
			$skin = 'broadside';
		}
	}

	/** "Show preview" of a post shows it as it will read, in Broadside (Posts/Preview.php). */
	public function onAlternateEditPreview( $editPage, &$content, &$previewHTML, &$parserOutput ) {
		$preview = Preview::of( $editPage, $content );
		if ( $preview === null ) {
			return true;
		}
		[ $previewHTML, $parserOutput ] = $preview;
		$editPage->getContext()->getOutput()->addModuleStyles( 'ext.pickipediaContent.postPreview.styles' );
		return false;
	}

	/** __NOTAPOST__: a user subpage that is read as an ordinary wiki page (PostData::isPost). __POSTER__: a
	 * short post drawn as a poster. __NOMAGENTALINKS__: no
	 * "Linked from magenta" at the page's foot (MoodLinks::PROP_NONE). */
	public function onGetDoubleUnderscoreIDs( &$doubleUnderscoreIDs ) {
		$doubleUnderscoreIDs[] = PostData::PROP_NOT;
		$doubleUnderscoreIDs[] = PostData::PROP_UNLISTED;
		$doubleUnderscoreIDs[] = PostData::PROP_POSTER;
		$doubleUnderscoreIDs[] = MoodLinks::PROP_NONE;
	}

	/**
	 * __POSTER__, told to the skin from the page as parsed (SkinBroadside::poster). Not read from page_props: those
	 * are written after the save has answered, so the writer's first look could still be the plain post.
	 * And the script for the scene nearest you, on a page that shows it.
	 */
	public function onOutputPageParserOutput( $outputPage, $parserOutput ): void {
		if ( $parserOutput->getPageProperty( PostData::PROP_POSTER ) !== null ) {
			$outputPage->setProperty( PostData::PROP_POSTER, true );
		}
		// The scene nearest you, on the Main Page ({{#invoke:Scene|nearest}}): a Lua module can't ask for a script.
		if ( str_contains( $parserOutput->getRawText(), 'pp-scene-near-all' ) ) {
			$outputPage->addModules( [ 'ext.pickipediaContent.scenes' ] );
		}
	}

	/** A page under User:Name was saved and its links and properties written: what's kept of Name is read again. */
	public function onLinksUpdateComplete( $linksUpdate, $ticket ) {
		self::touchPosts( $linksUpdate->getTitle() );
	}

	public function onPageDeleteComplete( $page, $deleter, $reason, $pageID, $deletedRev, $logEntry, $archivedRevisionCount ) {
		self::touchPosts( Title::newFromPageIdentity( $page ) );
	}

	private static function touchPosts( ?Title $title ): void {
		if ( $title && $title->getNamespace() === NS_USER ) {
			PostData::touch( explode( '/', $title->getText(), 2 )[0] );
		}
	}

	/** A save, told to magenta at once (MagentaPush.php). */
	public function onPageSaveComplete( $wikiPage, $user, $summary, $flags, $revisionRecord, $editResult ) {
		MagentaPush::tell( MagentaPush::payload(
			$wikiPage->getTitle()->getPrefixedText(), $revisionRecord->getId(), $user->getName(),
			( $flags & EDIT_NEW ) ? 'new' : 'edit'
		) );
	}

	/** A move: both titles, so magenta forgets the old and reads the new. */
	public function onPageMoveComplete( $old, $new, $user, $pageid, $redirid, $reason, $revision ) {
		$from = Title::newFromLinkTarget( $old )->getPrefixedText();
		self::touchPosts( Title::newFromLinkTarget( $old ) );
		self::touchPosts( Title::newFromLinkTarget( $new ) );
		MagentaPush::tell( MagentaPush::payload(
			Title::newFromLinkTarget( $new )->getPrefixedText(), $revision ? $revision->getId() : null,
			$user->getName(), 'move', $from
		) );
	}

	/** An upload: its File: page, so a picture's embed is read again. */
	public function onUploadComplete( $uploadBase ) {
		$title = $uploadBase->getTitle();
		if ( !$title ) {
			return;
		}
		$file = $uploadBase->getLocalFile();
		$user = $file ? $file->getUploader() : null;
		MagentaPush::tell( MagentaPush::payload(
			$title->getPrefixedText(), null, $user ? $user->getName() : '', 'upload'
		) );
	}

	/**
	 * Pronouns on Special:Preferences, in place of MediaWiki's own three (Pronouns.php; Justin, 26 Oct: one field,
	 * not two). Its gender stays a preference -- the API still sets it -- set from the pronouns when they're saved.
	 */
	public function onGetPreferences( $user, &$preferences ) {
		$field = Pronouns::preference();
		$lookup = MediaWikiServices::getInstance()->getUserOptionsLookup();
		if ( Pronouns::clean( $lookup->getOption( $user, Pronouns::OPTION, '' ) ) === '' ) {
			$field['default'] = Pronouns::fromGender( $lookup->getOption( $user, 'gender' ) );
		}
		$preferences[Pronouns::OPTION] = $field;
		// The time offset is MediaWiki's own field; it says here that it's read by others (TimeZone.php).
		if ( isset( $preferences[TimeZone::OPTION] ) ) {
			$preferences[TimeZone::OPTION]['help-message'] = 'pickipediacontent-timezone-help';
		}
		if ( isset( $preferences['gender'] ) ) {
			$preferences['gender'] = [ 'type' => 'api' ];
		}
	}

	/** Saving pronouns sets MediaWiki's gender to match (Pronouns::genderFor). */
	public function onSaveUserOptions( $user, &$modifiedOptions, $originalOptions ) {
		if ( array_key_exists( Pronouns::OPTION, $modifiedOptions ) ) {
			$modifiedOptions['gender'] = Pronouns::genderFor( $modifiedOptions[Pronouns::OPTION] );
		}
	}

	/** A user's pronouns, as they set them; '' if they haven't, or there's no such user. */
	public static function pronounsOf( string $name ): string {
		$services = MediaWikiServices::getInstance();
		$user = $services->getUserFactory()->newFromName( $name );
		if ( !$user || !$user->isRegistered() ) {
			return '';
		}
		return Pronouns::clean( $services->getUserOptionsLookup()->getOption( $user, Pronouns::OPTION, '' ) );
	}

	/** A user's time zone, as their time offset preference names it (TimeZone::zoneOf); '' if it doesn't. */
	public static function timeZoneOf( string $name ): string {
		$services = MediaWikiServices::getInstance();
		$user = $services->getUserFactory()->newFromName( $name );
		if ( !$user || !$user->isRegistered() ) {
			return '';
		}
		return TimeZone::zoneOf( $services->getUserOptionsLookup()->getOption( $user, TimeZone::OPTION, '' ) );
	}

	/**
	 * A line of its own, "/clips huh", plays the clip as it does in a Mood (Clips.php). Here, after the
	 * templates and before the links, <nowiki> and <pre> are already set aside, so a line written inside
	 * them stays words.
	 *
	 * @param \Parser $parser
	 * @param string &$text
	 * @param \StripState $stripState
	 */
	public function onInternalParseBeforeLinks( $parser, &$text, $stripState ) {
		$text = Clips::lines( $text, static function ( string $name, string $width = '' ) use ( $parser ) {
			$html = self::clipHtml( $parser, $name, $width );
			return $html === null ? null : $parser->insertStripItem( $html );
		} );
	}

	/** A clip's HTML for a page being parsed, its stylesheet asked for; null if magenta has no such clip. */
	private static function clipHtml( $parser, string $name, string $width = '' ): ?string {
		$clip = $name === '' ? null : Clips::find( $name );
		$output = $parser->getOutput();
		if ( $clip === null ) {
			// Perhaps saved since, or magenta didn't answer: the page is parsed again within the hour.
			$output->updateCacheExpiry( 3600 );
			return null;
		}
		$output->addModuleStyles( [ 'ext.pickipediaContent.styles' ] );
		return Clips::html( mb_strtolower( $name ), $clip['video'], $clip['still'], $width );
	}

	/**
	 * <todo>: a to-do list kept as YAML, shown as a checklist (Todo.php).
	 *
	 * @param \Parser $parser
	 */
	public function onParserFirstCallInit( $parser ): void {
		// {{#pronouns:Name}}: theirs, or nothing. A preference changes without an edit, so a page using it is
		// parsed again within the hour.
		$parser->setFunctionHook( 'pronouns', static function ( $parser, $name = '' ) {
			$parser->getOutput()->updateCacheExpiry( 3600 );
			return wfEscapeWikiText( self::pronounsOf( trim( (string)$name ) ) );
		} );
		// {{#timezone:Name}}: the zone their time offset preference names, or nothing (TimeZone.php).
		$parser->setFunctionHook( 'timezone', static function ( $parser, $name = '' ) {
			$parser->getOutput()->updateCacheExpiry( 3600 );
			return wfEscapeWikiText( self::timeZoneOf( trim( (string)$name ) ) );
		} );
		// {{#clip:huh}}: the clip saved as "huh" in magenta (Clips.php); a name it doesn't know, as written.
		// {{#clip:huh|200px}}: no wider than that (Justin, #interfaces, 3 Dec 2026).
		$parser->setFunctionHook( 'clip', static function ( $parser, $name = '', $width = '' ) {
			$html = self::clipHtml( $parser, trim( (string)$name ), (string)$width );
			return $html === null ? wfEscapeWikiText( '/clips ' . trim( (string)$name ) )
				: [ $html, 'isHTML' => true, 'noparse' => true ];
		} );
		// {{#connectome:}}: the page's connectome card, or nothing (Connectome.php). The cards are rebuilt at each
		// deploy, without an edit to the page, so a page takes its new card within a day.
		$parser->setFunctionHook( 'connectome', static function ( $parser, $name = '', ...$args ) {
			$output = $parser->getOutput();
			$output->updateCacheExpiry( 86400 );
			$name = trim( (string)$name );
			// A cut naming itself ({{#connectome:|record=…|number=…|cid=…}}) gets that cut's own card:
			// the graph lives beside the {{Studio cut}} block that states it (Justin, #connectome, 15 Nov 2026).
			$record = $number = $cid = '';
			$words = false;
			foreach ( $args as $arg ) {
				if ( preg_match( '/^\s*(record|number|cid)\s*=\s*(.*)$/s', (string)$arg, $m ) ) {
					$$m[1] = trim( $m[2] );
				} elseif ( trim( (string)$arg ) === 'words' ) {
					$words = true;
				}
			}
			$page = $parser->getPage();
			$title = $name !== '' ? Title::newFromText( $name ) : ( $page ? Title::newFromPageReference( $page ) : null );
			// {{#connectome:|words}}: the picker's page in words, under a heading of its own: every record and show
			// the graphs have them on, in the graphs' order (Justin, by voice in #ramp, 11 Dec 2026, 18:05Z;
			// Template:In the studio asks for it). The heading is the parser's to make, so the page's contents list
			// it: written as a tag, it is a heading wherever the call stands in its line, and has no edit link to
			// a section no page holds. The words are the builder's own HTML, kept whole. Nothing at all for a
			// picker the graph has on nothing.
			if ( $words ) {
				$html = $title ? Connectome::wordsFor( Connectome::wordsDir(), $title->getPrefixedText() ) : '';
				if ( $html === '' ) {
					return '';
				}
				$output->addModuleStyles( [ 'ext.pickipediaContent.connectome.styles' ] );
				return [ '<h2>Records and shows</h2>' . $parser->insertStripItem( $html ), 'noparse' => false ];
			}
			$html = $title ? Connectome::cardFor( Connectome::dir(), $title->getPrefixedText(), $record, $number, $cid ) : '';
			if ( $html === '' ) {
				return '';
			}
			$output->addModuleStyles( [ 'ext.pickipediaContent.connectome.styles' ] );
			$output->addModules( [ 'ext.pickipediaContent.connectome' ] );
			return [ $html, 'isHTML' => true, 'noparse' => true ];
		} );
		// {{#byline:name=|person=|picture=|says=}}, on a user's own page: who they are under what they write
		// (Posts/PostData::author). name: as they sign; person: their page here, whose songs are theirs;
		// picture: a file, in place of the page's first; says: a line about them. It draws nothing.
		$parser->setFunctionHook( 'byline', static function ( $parser, ...$args ) {
			$page = $parser->getPage();
			if ( !$page || $page->getNamespace() !== NS_USER || str_contains( $page->getDBkey(), '/' ) ) {
				return '';
			}
			$output = $parser->getOutput();
			foreach ( $args as $arg ) {
				[ $key, $value ] = array_pad( explode( '=', (string)$arg, 2 ), 2, '' );
				$key = strtolower( trim( $key ) );
				$value = trim( html_entity_decode( strip_tags( $value ), ENT_QUOTES | ENT_HTML5 ) );
				if ( !isset( PostData::BYLINE[$key] ) || $value === '' ) {
					continue;
				}
				if ( $key === 'person' || $key === 'picture' ) {
					$value = trim( $value, "[] \t" );
				}
				if ( $key === 'picture' ) {
					$value = preg_replace( '/^(File|Image)\s*:\s*/i', '', $value );
				}
				$output->setUnsortedPageProperty( PostData::BYLINE[$key], mb_substr( $value, 0, 255 ) );
			}
			return '';
		} );
		$parser->setHook( 'todo', static function ( $input, array $args, $parser, $frame ) {
			$page = $parser->getPage();
			$pageTitle = $page ? Title::newFromPageReference( $page )->getPrefixedText() : '';
			return Todo::render( (string)$input, static fn ( string $link ) => Todo::hrefFrom(
				$link, $pageTitle,
				static function ( string $title ) {
					$t = Title::newFromText( $title );
					return $t ? $t->getLocalURL() : null;
				}
			) );
		} );
		$parser->setHook( 'epk', static function ( $input, array $args, $parser, $frame ) {
			$page = $parser->getPage();
			$title = $page ? Title::newFromPageReference( $page ) : null;
			return Epk::render( (string)$input, $title ? Epk::kitPath( $title->getNamespace(), $title->getDBkey() ) : null );
		} );
		$parser->setHook( 'moodlinks', static function ( $input, array $args, $parser, $frame ) {
			$page = $parser->getPage();
			$title = $page ? Title::newFromPageReference( $page ) : null;
			$mood = $title ? MoodLinks::moodOf( $title->getNamespace(), $title->getDBkey() ) : null;
			$out = $parser->getOutput();
			// A link to every page named, so the wiki's link table says which ledgers name a page.
			foreach ( MoodLinks::rows( (string)$input ) ?? [] as $row ) {
				$linked = Title::newFromText( $row['page'] );
				if ( $linked ) {
					$out->addLink( $linked );
				}
			}
			return MoodLinks::render( (string)$input, $mood ?? '', static function ( string $name ) {
				$t = Title::newFromText( $name );
				return $t ? $t->getLocalURL() : null;
			} );
		} );
	}

	/**
	 * "Linked from magenta", at the foot of a page some Mood message links (MoodLinks.php):
	 * the ledgers naming it are found in the link table, and their rows for it shown.
	 *
	 * On every view of the page -- reading, editing, its history -- and on a page that
	 * doesn't exist yet: a red link from a Mood leads to the page's edit form, where
	 * what was said about it is what whoever starts it wants (Justin, 19 Oct 2026).
	 * Not on the ledgers themselves, nor special pages.
	 *
	 * @param string &$data
	 * @param \Skin $skin
	 */
	public function onSkinAfterContent( &$data, $skin ) {
		$title = $skin->getTitle();
		if ( !$title || $title->getNamespace() < 0
			|| MoodLinks::moodOf( $title->getNamespace(), $title->getDBkey() ) !== null
		) {
			return;
		}
		$services = MediaWikiServices::getInstance();
		if ( $services->getPageProps()->getProperties( $title, MoodLinks::PROP_NONE ) ) {
			return;  // __NOMAGENTALINKS__
		}
		$dbr = $services->getConnectionProvider()->getReplicaDatabase();
		$links = $services->getLinksMigration();
		$info = $links->getQueryInfo( 'pagelinks' );
		// The page, and every title that redirects to it: a page moved for a better headline keeps the links
		// said to its old title (Justin, #interfaces, 13 Nov 2026).
		$targets = [ $title ];
		$redirects = $dbr->newSelectQueryBuilder()
			->select( [ 'page_namespace', 'page_title' ] )
			->from( 'redirect' )
			->join( 'page', null, 'page_id = rd_from' )
			->where( [ 'rd_namespace' => $title->getNamespace(), 'rd_title' => $title->getDBkey(), 'rd_interwiki' => '' ] )
			->limit( 20 )
			->caller( __METHOD__ )
			->fetchResultSet();
		foreach ( $redirects as $redirect ) {
			$targets[] = Title::makeTitle( (int)$redirect->page_namespace, $redirect->page_title );
		}
		$ledgers = [];
		foreach ( $targets as $target ) {
			$found = $dbr->newSelectQueryBuilder()
				->select( [ 'page_id', 'page_title' ] )
				->tables( $info['tables'] )
				->joinConds( $info['joins'] )
				->join( 'page', null, 'page_id = pl_from' )
				->where( $links->getLinksConditions( 'pagelinks', $target ) )
				->andWhere( [ 'pl_from_namespace' => MoodLinks::NAMESPACE ] )
				->andWhere( $dbr->expr( 'page_title', IExpression::LIKE,
					new LikeValue( MoodLinks::PREFIX, $dbr->anyString(), MoodLinks::INFIX, $dbr->anyString() ) ) )
				->orderBy( 'page_title', 'DESC' )
				->limit( 48 )
				->caller( __METHOD__ )
				->fetchResultSet();
			foreach ( $found as $ledger ) {
				$ledgers[(int)$ledger->page_id] = $ledger;
			}
		}
		$rows = [];
		$revisions = $services->getRevisionLookup();
		foreach ( $ledgers as $ledger ) {
			$mood = MoodLinks::moodOf( MoodLinks::NAMESPACE, $ledger->page_title );
			$revision = $mood !== null ? $revisions->getRevisionByPageId( (int)$ledger->page_id ) : null;
			$content = $revision ? $revision->getContent( SlotRecord::MAIN ) : null;
			if ( !$content instanceof \TextContent ) {
				continue;
			}
			foreach ( MoodLinks::rows( MoodLinks::body( $content->getText() ) ) ?? [] as $row ) {
				$named = Title::newFromText( $row['page'] );
				foreach ( $targets as $target ) {
					if ( $named && $named->equals( $target ) ) {
						$rows[] = $row + [ 'mood' => $mood ];
						break;
					}
				}
			}
		}
		$data .= MoodLinks::footer( $rows, $skin->msg( 'pickipediacontent-moodlinks-heading' )->text() );
	}

	/**
	 * Let wiki modules require() the Lua that ships in this extension.
	 *
	 * Scribunto merges these paths with its own and searches them before it
	 * looks for a wiki page, mapping dots to directories: a module asking for
	 * "pickipedia.instruments" is answered by lua/pickipedia/instruments.lua.
	 *
	 * A Module: page then holds a one-line shim, and the logic it used to
	 * hold lives in git — reviewed in a pull request, kept in history,
	 * revertable, and testable outside a running wiki.
	 *
	 * This hook is defined by Scribunto rather than by core, so there is no
	 * interface to implement; declaring one would make Scribunto a hard
	 * dependency of this file. PickiPediaReleases handles PageForms the same
	 * way.
	 *
	 * @param string $engine Scripting engine being set up.
	 * @param string[] &$paths Filesystem directories to search, appended to.
	 */
	public function onScribuntoExternalLibraryPaths(
		string $engine, array &$paths
	): void {
		if ( $engine !== 'lua' ) {
			return;
		}
		$paths[] = dirname( __DIR__ ) . '/lua';
	}

	/**
	 * Load the article styles on every page.
	 *
	 * addModuleStyles rather than addModules: these are styles with no
	 * behaviour, so they belong in the head, applied before the first paint
	 * rather than after it.
	 *
	 * @param \MediaWiki\Output\OutputPage $out
	 * @param \Skin $skin
	 */
	public function onBeforePageDisplay( $out, $skin ): void {
		$out->addModuleStyles( [ 'ext.pickipediaContent.styles' ] );
		// Day or night, as the reader's system or their own choice says (Night.php).
		Night::onPage( $out, $skin );
		// One of the six drawings of the circle in the sidebar, a different one each page (Logo.php).
		Logo::onPage( $out );
		// A user page says whose pronouns are what, under its title.
		$title = $out->getTitle();
		if ( $title && $title->getNamespace() === NS_USER && !$title->isSubpage()
			&& $out->getRequest()->getVal( 'action', 'view' ) === 'view' ) {
			$pronouns = self::pronounsOf( $title->getText() );
			if ( $pronouns !== '' ) {
				$out->addSubtitle( htmlspecialchars( $out->msg( 'pickipediacontent-pronouns-subtitle', $pronouns )->text() ) );
			}
		}
		self::addCard( $out );
		// "Show preview" of a post is drawn by the server, whatever the writer's preference (Posts/Preview.php).
		if ( $title && in_array( $out->getRequest()->getVal( 'action', 'view' ), [ 'edit', 'submit' ], true )
			&& Preview::applies( $title ) ) {
			$out->addModules( 'ext.pickipediaContent.postPreview' );
		}
		// A post's page carries its tiding itself, sent with the page (Posts/SkinBroadside.php).
		if ( $skin->getSkinName() !== 'broadside' ) {
			self::addTidingBanner( $out );
		}
		// "+ chartifact" on the edit toolbar, and beside a Chartifacts
		// heading's "edit source" for whoever can edit (Skyler, #rabbithole,
		// 13 Nov 2026).
		$action = $out->getRequest()->getVal( 'action', 'view' );
		if ( in_array( $action, [ 'edit', 'submit' ], true )
			|| ( $action === 'view' && $out->getUser()->isRegistered() ) ) {
			$out->addModules( [ 'ext.pickipediaContent.chartifactButton' ] );
		}
		// The editor's [[ menu also offers shows by who played or where (Justin, #interfaces, 3 Dec 2026):
		// wherever LinkSuggest is (an edit page, for whoever hasn't turned it off in their preferences).
		if ( in_array( 'ext.LinkSuggest', $out->getModules(), true ) ) {
			$out->addModules( [ 'ext.pickipediaContent.linkSuggestShows' ] );
		}
		self::addShowReport( $out );
	}

	/**
	 * Reporting a show, where a reader signed in is likely to want to (Justin, #connectome, 2 Dec 2026: "make
	 * the experience of reporting a show more seamless"): on a show page, the "who's on stage" box
	 * (resources/showReport/onStage.js) and the place for what somebody there remembers (remember.js); under a venue's, a band's or a picker's title, a link to
	 * Special:ReportShow with that name already filled in. Only on the page as it is, read by someone with a
	 * name of their own, since what either makes is an edit in that name.
	 *
	 * @param \OutputPage $out
	 */
	private static function addShowReport( $out ): void {
		$title = $out->getTitle();
		$request = $out->getRequest();
		if ( !$title || $title->getNamespace() !== NS_MAIN || !$title->exists()
			|| $request->getVal( 'action', 'view' ) !== 'view'
			|| $request->getVal( 'oldid' ) !== null || $request->getVal( 'diff' ) !== null ) {
			return;
		}
		if ( !$out->getUser()->isNamed() ) {
			// Signed out, a show's page still says there is a place for what you remember, and the way in to it.
			if ( ShowReport::isShowPage( $title->getText() ) ) {
				$out->addSubtitle( '<a class="pp-report-show-link" rel="nofollow" href="'
					. htmlspecialchars( SpecialPage::getTitleFor( 'Userlogin' )->getLocalURL( [
						'returnto' => $title->getPrefixedDBkey(), 'returntoquery' => 'showreport=remember' ] ) ) . '">'
					. $out->msg( 'pickipediacontent-remember-signin' )->escaped() . '</a>' );
			}
			return;
		}
		if ( ShowReport::isShowPage( $title->getText() ) ) {
			$out->addModuleStyles( [ 'ext.pickipediaContent.showReport.styles' ] );
			$out->addModules( [ 'ext.pickipediaContent.onStage' ] );
			return;
		}
		$prefill = ShowReport::prefillFrom( $title->getText(), $out->getCategories() );
		if ( $prefill ) {
			$words = isset( $prefill['venue'] )
				? $out->msg( 'pickipediacontent-reportshow-here' )->text()
				: $out->msg( 'pickipediacontent-reportshow-with', $title->getText() )->text();
			$out->addSubtitle( '<a class="pp-report-show-link" href="'
				. htmlspecialchars( SpecialPage::getTitleFor( 'ReportShow' )->getLocalURL( $prefill ) ) . '">'
				. htmlspecialchars( $words ) . '</a>' );
		}
	}

	/**
	 * Special:ReportShow, opened signed out (a link kept on a phone, say): the login form, saying why, and then
	 * back to the form with what the link filled in. A message is only shown there if it's named here.
	 *
	 * @param string[] &$messages
	 */
	public function onLoginFormValidErrorMessages( array &$messages ) {
		$messages[] = 'pickipediacontent-reportshow-login';
	}

	/**
	 * magenta where "Main Page" was in the sidebar's navigation (src/Sidebar.php).
	 *
	 * @param \Skin $skin
	 * @param array &$sidebar
	 */
	public function onSidebarBeforeOutput( $skin, &$sidebar ): void {
		if ( isset( $sidebar['navigation'] ) && is_array( $sidebar['navigation'] ) ) {
			$sidebar['navigation'] = Sidebar::magentaForMainPage( $sidebar['navigation'],
				$skin->msg( 'pickipediacontent-sidebar-magenta' )->text() );
		}
	}

	/**
	 * "Report a show" among a signed-in reader's own links, which a phone keeps one tap from the top of every
	 * page (MonoBook puts the sidebar under the article there). After it "My trophies", once they have kept a
	 * rabbithole or a graph: nothing else on the wiki led to their shelf (Skyler, #rabbithole, 23 Dec 2026).
	 *
	 * @param \SkinTemplate $sktemplate
	 * @param array &$links
	 */
	public function onSkinTemplateNavigation__Universal( $sktemplate, &$links ): void {
		if ( !$sktemplate->getUser()->isNamed() ) {
			return;
		}
		$page = SpecialPage::getTitleFor( 'ReportShow' );
		$ours = [ 'reportshow' => [
			'text' => $sktemplate->msg( 'pickipediacontent-reportshow-menu' )->text(),
			'href' => $page->getLocalURL(),
			'active' => $sktemplate->getTitle() && $sktemplate->getTitle()->isSpecial( 'ReportShow' ),
		] ];
		$shelf = $sktemplate->getUser()->getUserPage()->getSubpage( 'Rabbitholes' );
		if ( $shelf && $shelf->exists() ) {
			$ours['trophies'] = [
				'text' => $sktemplate->msg( 'pickipediacontent-trophies-menu' )->text(),
				'href' => $shelf->getLocalURL(),
				'active' => $sktemplate->getTitle() && $sktemplate->getTitle()->equals( $shelf ),
			];
		}
		$links['user-menu'] = $ours + ( $links['user-menu'] ?? [] );
	}

	/**
	 * A page that is a tiding on magenta says so at its foot, linking to the
	 * discussion there (Justin, #interfaces, 13 Nov 2026). Whether it is, and
	 * the words (Magenta:Interface's wiki-tiding-banner), are magenta's to say:
	 * the reader's browser asks it, so the page here stays cached as it is.
	 *
	 * @param \OutputPage $out
	 */
	private static function addTidingBanner( $out ): void {
		$title = $out->getTitle();
		$request = $out->getRequest();
		if ( !$title || !$title->exists() || $title->isSpecialPage() || $title->isTalkPage()
			|| $request->getVal( 'action', 'view' ) !== 'view'
			|| $request->getVal( 'diff' ) !== null || $request->getVal( 'oldid' ) !== null ) {
			return;
		}
		$out->addJsConfigVars( 'wgPickiPediaMagenta',
			rtrim( (string)$out->getConfig()->get( 'PickiPediaContentMagentaPublicUrl' ), '/' ) );
		$out->addModules( [ 'ext.pickipediaContent.tidingBanner' ] );
	}

	/**
	 * The page's card where its address is shared (SocialCard.php): Open Graph
	 * and Twitter tags, for a page as it reads -- not an edit, a diff, an old
	 * revision or a special page.
	 *
	 * @param \OutputPage $out
	 */
	private static function addCard( $out ): void {
		$title = $out->getTitle();
		$request = $out->getRequest();
		if ( !$title || !$title->exists() || $title->isSpecialPage()
			|| $request->getVal( 'action', 'view' ) !== 'view'
			|| $request->getVal( 'diff' ) !== null || $request->getVal( 'oldid' ) !== null ) {
			return;
		}
		$config = $out->getConfig();
		$server = $config->get( 'CanonicalServer' );
		$card = SocialCard::fromHtml( $out->getHTML(), $server );
		$urls = MediaWikiServices::getInstance()->getUrlUtils();
		$logo = $config->get( 'Logos' )['1x'] ?? '';
		$image = $card['image'] ?? ( $logo !== '' ? $urls->expand( $logo, PROTO_CANONICAL ) : null );
		$tags = [
			'og:site_name' => $config->get( 'Sitename' ),
			'og:type' => 'article',
			'og:title' => $title->getPrefixedText(),
			'og:url' => $title->getCanonicalURL(),
			'og:description' => $card['description'],
			'og:image' => $image,
		];
		foreach ( $tags as $property => $content ) {
			if ( $content !== null && $content !== '' ) {
				$out->addHeadItem( $property, \MediaWiki\Html\Html::element( 'meta', [ 'property' => $property, 'content' => $content ] ) );
			}
		}
		$out->addHeadItem( 'twitter:card', \MediaWiki\Html\Html::element( 'meta',
			[ 'name' => 'twitter:card', 'content' => $card['image'] ? 'summary_large_image' : 'summary' ] ) );
		if ( $card['description'] !== '' ) {
			$out->addMeta( 'description', $card['description'] );
		}
	}

	/**
	 * An Emergent: page is changed only by the emergent it belongs to, or a
	 * sysop (EmergentPages.php). Every action but reading is a change: edit, create,
	 * move (asked of both the page and where it would go), delete.
	 *
	 * @param Title $title
	 * @param \User $user
	 * @param string $action
	 * @param array|string|\MessageSpecifier &$result
	 * @return bool|void
	 */
	public function onGetUserPermissionsErrors( $title, $user, $action, &$result ) {
		if ( $action === 'read' || !defined( 'NS_EMERGENT' ) || $title->getNamespace() !== NS_EMERGENT ) {
			return;
		}
		if ( EmergentPages::mayChange( $title->getText(), $user->getName(), $user->isAllowed( 'emergent-edit-any' ) ) ) {
			return;
		}
		$result = [ 'pickipediacontent-emergent-not-yours', EmergentPages::owner( $title->getText() ) ];
		return false;
	}

	/**
	 * A save of a Mood's to-do list that adds a verify item naming more than one page,
	 * or linking none, is refused; so is one that leaves the list unreadable
	 * (Todo::refusals says which and why). For everyone: people and emergents alike.
	 *
	 * @param \IContextSource $context
	 * @param \Content $content
	 * @param \Status $status
	 * @param string $summary
	 * @param \User $user
	 * @param bool $minoredit
	 * @return bool
	 */
	public function onEditFilterMergedContent( $context, $content, $status, $summary, $user, $minoredit ) {
		$title = $context->getTitle();
		if ( !$title || !Todo::isMoodList( $title->getNamespace(), $title->getDBkey() )
			|| !$content instanceof \TextContent ) {
			return true;
		}
		$services = MediaWikiServices::getInstance();
		$old = $services->getWikiPageFactory()->newFromTitle( $title )->getContent();
		$problems = Todo::refusals( $old instanceof \TextContent ? $old->getText() : null, $content->getText(),
			(string)$services->getMainConfig()->get( 'CanonicalServer' ) );
		if ( !$problems ) {
			return true;
		}
		// A fatal on $status and true back: EditPage reads it as an expected hook error and shows the
		// message above the edit box, the text kept. False back means the hook showed its own page instead.
		$status->fatal( 'pickipediacontent-todo-refused', implode( '; ', $problems ) );
		return true;
	}

	/**
	 * Mood to-do lists, hidden from Recent Changes (and the watchlist, and related
	 * changes) unless asked for (Justin, 18 Oct 2026: of a day's 115 changes, 74 were to-do
	 * edits, most of them not bot edits, so hiding bots didn't help). The lists stay on
	 * the wiki, linked to and from; magenta shows each Mood its own.
	 *
	 * Shaped as core's Bot / Human filter is: two choices, "Mood to-do lists" and
	 * "Everything else", the first hidden by default, so the filter bar shows
	 * "Everything else" chosen, and taking it off shows all.
	 *
	 * @param \ChangesListSpecialPage $special
	 */
	public function onChangesListSpecialPageStructuredFilters( $special ) {
		$notTodo = static function ( IReadableDatabase $dbr ): IExpression {
			return $dbr->expr( 'rc_namespace', '!=', Todo::NAMESPACE )->or( 'rc_title', IExpression::NOT_LIKE,
				new LikeValue( Todo::PREFIX, $dbr->anyString() ) );
		};
		$special->registerFilterGroup( new \ChangesListBooleanFilterGroup( [
			'name' => 'pickipediatodo',
			'title' => 'pickipediacontent-rcfilters-todo-title',
			'priority' => -10,
			'filters' => [
				[
					'name' => 'hidemoodtodos',
					'label' => 'pickipediacontent-rcfilters-todo-label',
					'description' => 'pickipediacontent-rcfilters-todo-description',
					'showHide' => 'pickipediacontent-rcfilters-todo-showhide',
					'default' => true,
					'queryCallable' => static function ( string $specialClassName, $ctx, IReadableDatabase $dbr,
						&$tables, &$fields, &$conds, &$query_options, &$join_conds
					) use ( $notTodo ) {
						$conds[] = $notTodo( $dbr );
					},
					'isRowApplicableCallable' => static function ( $ctx, $rc ) {
						return Todo::isMoodList( (int)$rc->getAttribute( 'rc_namespace' ),
							(string)$rc->getAttribute( 'rc_title' ) );
					},
				],
				[
					'name' => 'hidenotmoodtodos',
					'label' => 'pickipediacontent-rcfilters-nottodo-label',
					'description' => 'pickipediacontent-rcfilters-nottodo-description',
					'default' => false,
					'queryCallable' => static function ( string $specialClassName, $ctx, IReadableDatabase $dbr,
						&$tables, &$fields, &$conds, &$query_options, &$join_conds
					) use ( $notTodo ) {
						$conds[] = $dbr->expr( 'rc_namespace', '=', Todo::NAMESPACE )->and( 'rc_title', IExpression::LIKE,
							new LikeValue( Todo::PREFIX, $dbr->anyString() ) );
					},
					'isRowApplicableCallable' => static function ( $ctx, $rc ) {
						return !Todo::isMoodList( (int)$rc->getAttribute( 'rc_namespace' ),
							(string)$rc->getAttribute( 'rc_title' ) );
					},
				],
			],
		] ) );
	}
}
