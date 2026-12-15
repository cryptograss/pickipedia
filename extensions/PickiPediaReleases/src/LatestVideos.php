<?php
/**
 * {{#latestvideos:4}}: the newest video Releases, as thumbs, each its poster
 * and its title, each a link to its Release page. For delivery-kid's place on
 * the Main Page, where its tagline was (Justin, #interfaces, 15 Dec 2026:
 * "nix the tagline and instead put thumbs for some of the latest video
 * uploads").
 *
 * A video is a Release whose YAML says so (release_type: video, or a
 * file_type of video/...), as ReleaseContentHandler decides it. Only those
 * with a poster are shown, since a thumb is the poster; and none with a
 * content_warning (as ReleaseContentHandler::contentWarning() reads it),
 * since a warning masks the video wherever it is shown, and a thumb on the
 * front page shows it unasked.
 *
 * Newest is by upload_blockheight, or by when its Release page was made where
 * it has none. The list is read when the page is drawn, and a page that shows
 * it is drawn again within an hour, so a new upload is on it within the hour.
 *
 * render() is pure, so it can be checked without a wiki
 * (tests/check-latest-videos.php); forPage() reads the Release pages.
 *
 * @file
 * @ingroup Extensions
 */

namespace MediaWiki\Extension\PickiPediaReleases;

class LatestVideos {

	public const GATEWAY = 'https://ipfs.delivery-kid.pickipedia.xyz/ipfs/';

	/** How many Release pages, newest first, are read to find the videos among them. */
	private const LOOK_AT = 60;

	/** A CID as far as it is one: letters and digits only, or ''. */
	private static function cid( $value ): string {
		return is_string( $value ) && preg_match( '/^[A-Za-z0-9]{20,120}$/', trim( $value ) ) ? trim( $value ) : '';
	}

	/**
	 * A video worth a thumb, as [ cid, title, poster URL, newness ], or null.
	 *
	 * @param array $data The Release's YAML, parsed
	 * @param string $cid The Release's CID (its page's name)
	 * @param int $pageId Its page's id, for newness where it has no upload_blockheight
	 */
	public static function entry( array $data, string $cid, int $pageId = 0 ): ?array {
		$cid = self::cid( $cid );
		$fileType = is_string( $data['file_type'] ?? null ) ? $data['file_type'] : '';
		$isVideo = $fileType === 'video' || str_starts_with( $fileType, 'video/' )
			|| ( $data['release_type'] ?? '' ) === 'video';
		$poster = $data['transcode']['poster'] ?? null;
		if ( $cid === '' || !$isVideo || !is_string( $poster ) || trim( $poster ) === ''
			|| ( is_string( $data['content_warning'] ?? null ) && trim( $data['content_warning'] ) !== '' )
		) {
			return null;
		}
		$normalized = str_starts_with( $cid, 'Bafy' ) ? strtolower( $cid ) : $cid;
		$title = is_scalar( $data['title'] ?? null ) ? trim( (string)$data['title'] ) : '';
		$height = is_numeric( $data['upload_blockheight'] ?? null ) ? (int)$data['upload_blockheight'] : 0;
		return [
			'cid' => $cid,
			'title' => $title !== '' ? $title : 'A video',
			'poster' => self::GATEWAY . $normalized . '/' . implode( '/', array_map( 'rawurlencode', explode( '/', trim( $poster ) ) ) ),
			'newness' => [ $height, $pageId ],
		];
	}

	/**
	 * The newest $limit of them, newest first.
	 *
	 * @param array[] $entries From entry()
	 * @return array[]
	 */
	public static function newest( array $entries, int $limit ): array {
		usort( $entries, static function ( $a, $b ) {
			return $b['newness'] <=> $a['newness'];
		} );
		return array_slice( $entries, 0, max( 0, $limit ) );
	}

	/**
	 * The thumbs, as HTML: two to a row, each its poster with a play mark and
	 * its title under it, on two lines at most. The colours are the front
	 * page's own, which night.less knows to turn.
	 *
	 * @param array[] $videos From newest(), each with 'href', its Release page's address
	 */
	public static function render( array $videos ): string {
		if ( !$videos ) {
			return '';
		}
		$e = static function ( string $s ): string {
			return htmlspecialchars( $s, ENT_QUOTES );
		};
		$out = '<div class="pp-latest-videos" style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:.8em .7em; margin:.2em 0 .4em;">';
		foreach ( $videos as $v ) {
			$out .= '<a class="pp-latest-video" href="' . $e( $v['href'] ) . '" title="' . $e( $v['title'] ) . '" style="display:block; text-decoration:none; min-width:0;">'
				. '<span style="display:block; position:relative; aspect-ratio:16 / 9; border-radius:6px; overflow:hidden; background:#2b1d12;">'
				. '<img src="' . $e( $v['poster'] ) . '" alt="" loading="lazy" decoding="async" style="display:block; width:100%; height:100%; object-fit:cover;">'
				. '<span aria-hidden="true" style="position:absolute; left:.45em; bottom:.45em; width:1.9em; height:1.9em; border-radius:50%; background:rgba(0,0,0,.55); color:#fff; font-size:.8em; line-height:1.9em; text-align:center;">&#9654;</span>'
				. '</span>'
				. '<span style="display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; margin-top:.35em; font-size:.82em; line-height:1.3; color:#2b1d12;">'
				. $e( $v['title'] ) . '</span>'
				. '</a>';
		}
		return $out . '</div>';
	}

	/**
	 * The thumbs, read from the wiki: the newest Release pages, the videos
	 * among them. Each one read is recorded as the page's template, so
	 * editing it (adding a content_warning) draws the page again.
	 *
	 * @param \Parser $parser
	 * @return array [ HTML, 'isHTML' => true ]
	 */
	public static function forPage( $parser, string $limit = '' ): array {
		$n = max( 1, min( 12, (int)( trim( $limit ) !== '' ? $limit : 4 ) ) );
		$output = $parser->getOutput();
		$output->updateCacheExpiry( 3600 );

		$services = \MediaWiki\MediaWikiServices::getInstance();
		$dbr = $services->getDBLoadBalancer()->getConnection( DB_REPLICA );
		$rows = $dbr->newSelectQueryBuilder()
			->select( [ 'page_id', 'page_title' ] )
			->from( 'page' )
			->where( [
				'page_namespace' => NS_RELEASE,
				'page_is_redirect' => 0,
				'page_content_model' => 'release-yaml',
			] )
			->orderBy( 'page_id', \Wikimedia\Rdbms\SelectQueryBuilder::SORT_DESC )
			->limit( self::LOOK_AT )
			->caller( __METHOD__ )
			->fetchResultSet();

		$entries = [];
		foreach ( $rows as $row ) {
			$title = \MediaWiki\Title\Title::makeTitle( NS_RELEASE, $row->page_title );
			$revision = $parser->fetchCurrentRevisionRecordOfTitle( $title );
			if ( !$revision ) {
				continue;
			}
			$content = $revision->getContent( \MediaWiki\Revision\SlotRecord::MAIN );
			if ( !$content instanceof ReleaseContent ) {
				continue;
			}
			$entry = self::entry( $content->getData(), (string)$row->page_title, (int)$row->page_id );
			if ( $entry ) {
				$output->addTemplate( $title, (int)$row->page_id, $revision->getId() );
				$entry['href'] = $title->getLocalURL();
				$entries[] = $entry;
			}
		}
		return [ self::render( self::newest( $entries, $n ) ), 'isHTML' => true ];
	}
}
