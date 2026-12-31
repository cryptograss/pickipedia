/**
 * A post's "Show preview" is the server's (src/Posts/Preview.php), also for someone who has "Show previews without
 * reloading the page" on: that one draws the words in the wiki's own style, and this stops it, so that the button
 * sends the form as it does for everyone else.
 */
document.addEventListener( 'click', ( e ) => {
	if ( e.target.closest && e.target.closest( '#wpPreview' ) ) {
		e.stopPropagation();
	}
}, true );
