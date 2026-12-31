/**
 * In a post's preview (src/Posts/Preview.php) every link opens in a tab of its own, so nothing unsaved is lost.
 * A link within the post, to a footnote or a heading, goes there in the frame instead.
 */
document.addEventListener( 'click', ( e ) => {
	const link = e.target.closest( 'a[href^="#"]' );
	if ( !link ) {
		return;
	}
	e.preventDefault();
	let id = link.getAttribute( 'href' ).slice( 1 );
	try {
		id = decodeURIComponent( id );
	} catch ( err ) {
		// Not encoded: as it is.
	}
	const place = id && document.getElementById( id );
	if ( place ) {
		place.scrollIntoView();
	}
} );
