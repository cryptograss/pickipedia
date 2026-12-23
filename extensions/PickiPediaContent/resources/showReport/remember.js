/**
 * "Were you there?" on a show page: what somebody remembers of the night, under "Reflections", signed.
 *
 * Justin, #connectome, 23 Dec 2026, hearing in Rabbithole a show he had been at: "There's no obvious way to make a
 * page for it and/or place to put reflections." Every show page has the place now, a section or none. Like the box
 * beside it (onStage.js) it writes in the reader's own name, on the page as it is at that moment; what it writes is
 * lineup.js's addReflection().
 */
'use strict';

var lineup = require( './lineup.js' );
var el = require( './picker.js' ).el;

var api = new mw.Api();
var page = mw.config.get( 'wgPageName' ).replace( /_/g, ' ' );

/** The words onto the page as it is now; one edit somebody else saved in between is read and written after, once. */
function save( words, again ) {
	return api.get( {
		action: 'query', prop: 'revisions', titles: page, rvprop: 'content|ids|timestamp', rvslots: 'main',
		curtimestamp: 1, formatversion: 2
	} ).then( function ( data ) {
		var p = data.query.pages[ 0 ];
		if ( !p || p.missing || !p.revisions ) {
			return $.Deferred().reject( 'missingtitle' ).promise();
		}
		var rev = p.revisions[ 0 ];
		return api.postWithEditToken( {
			action: 'edit', title: page, text: lineup.addReflection( rev.slots.main.content, words ), nocreate: 1,
			summary: '/* ' + lineup.REFLECTIONS + ' */ Was there',
			baserevid: rev.revid, basetimestamp: rev.timestamp, starttimestamp: data.curtimestamp, formatversion: 2
		} ).then( null, function ( code, err ) {
			if ( code === 'editconflict' && !again ) {
				return save( words, true );
			}
			return $.Deferred().reject( code, err ).promise();
		} );
	} );
}

/** Where the box goes: at the end of the Reflections section, or at the page's foot, where the section will be. */
function placeBox( box ) {
	var content = document.querySelector( '#mw-content-text .mw-parser-output' );
	if ( !content ) {
		return false;
	}
	var id = document.getElementById( lineup.REFLECTIONS );
	var heading = id && ( id.closest( '.mw-heading' ) || id.closest( 'h2' ) );
	var next = heading && heading.nextElementSibling;
	while ( next && !next.matches( 'h1, h2, .mw-heading1, .mw-heading2' ) ) {
		next = next.nextElementSibling;
	}
	( heading ? heading.parentNode : content ).insertBefore( box, next || null );
	return true;
}

function build() {
	var words = el( 'textarea', { id: 'pp-remember-words', class: 'pp-remember-words', rows: 5,
		placeholder: mw.msg( 'pickipediacontent-remember-placeholder' ) } );
	var add = el( 'button', { type: 'button', class: 'pp-onstage-add', text: mw.msg( 'pickipediacontent-remember-add' ) } );
	var form = el( 'div', { class: 'pp-onstage-form' }, [
		el( 'label', { class: 'pp-onstage-label', for: 'pp-remember-words', text: mw.msg( 'pickipediacontent-remember-label' ) } ),
		words, add
	] );
	var open = el( 'button', { type: 'button', class: 'pp-onstage-open', 'aria-expanded': 'false',
		text: mw.msg( 'pickipediacontent-remember-open' ) } );
	var status = el( 'div', { class: 'pp-onstage-status', role: 'status', 'aria-live': 'polite' } );
	var box = el( 'section', { class: 'pp-onstage pp-remember', 'aria-label': mw.msg( 'pickipediacontent-remember-open' ) },
		[ open, form, status ] );

	form.hidden = true;
	open.addEventListener( 'click', function () {
		var shown = form.hidden;
		form.hidden = !shown;
		open.setAttribute( 'aria-expanded', shown ? 'true' : 'false' );
		box.classList.toggle( 'pp-onstage-shown', shown );
		if ( shown ) {
			words.focus();
		}
	} );
	add.addEventListener( 'click', function () {
		if ( !words.value.trim() ) {
			words.focus();
			return;
		}
		add.disabled = true;
		status.textContent = mw.msg( 'pickipediacontent-remember-adding' );
		save( words.value ).then( function () {
			// The page read again, at the section: the words as the wiki draws them, with the name and the time.
			var at = mw.util.getUrl( page ) + '#' + lineup.REFLECTIONS;
			if ( location.pathname + location.search + '#' + lineup.REFLECTIONS === at ) {
				location.hash = lineup.REFLECTIONS;
				location.reload();
			} else {
				location.href = at;
			}
		}, function ( code, err ) {
			// Their words stay in the box: nobody writes a night down twice.
			add.disabled = false;
			status.textContent = mw.msg( 'pickipediacontent-onstage-error', ( err && err.error && err.error.info ) ||
				( code === 'http' ? mw.msg( 'pickipediacontent-onstage-offline' ) : String( code ) ) );
		} );
	} );

	if ( placeBox( box ) && mw.util.getParamValue( 'showreport' ) === 'remember' ) {
		// From the bacon graph's "I was there", or the form's: open, ready for the first word.
		words.value = mw.storage.session.get( 'pp-remember' ) || '';   // begun on the form, which found the show had a page
		mw.storage.session.remove( 'pp-remember' );
		open.click();
		box.scrollIntoView( { block: 'center' } );
	}
}

module.exports = { build: build };
