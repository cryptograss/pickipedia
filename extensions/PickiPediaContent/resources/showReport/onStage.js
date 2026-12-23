/**
 * "Who's on stage" on a show page: a name, what they play, with the band or sitting in, and it is on the page.
 *
 * Justin, #connectome, 2 Dec 2026, from the Station Inn night: "please go ahead and make that box". The edit is
 * the reader's own, made through the API in their name, so it is theirs to stand behind and there is nothing to
 * verify. It reads the page as it is now, not as it was when it loaded, so two people at one show don't write
 * over each other; and what it writes is lineup.js's, which the connectome reads.
 *
 * Loaded for a signed-in reader on a Show: page as read (Hooks.php, addOnStage).
 */
'use strict';

var lineup = require( './lineup.js' );
var picker = require( './picker.js' );
var el = picker.el;

var api = new mw.Api();
var page = mw.config.get( 'wgPageName' ).replace( /_/g, ' ' );

/** The block a heading stands in, as MediaWiki 1.43 writes it either way: <h2><span id>, or <div.mw-heading><h2 id>. */
function headingBlock( node ) {
	return node && ( node.closest( '.mw-heading' ) || node.closest( 'h1, h2, h3, h4, h5, h6' ) );
}

function levelOf( block ) {
	var h = block && ( /^H[1-6]$/.test( block.tagName ) ? block : block.querySelector( 'h1, h2, h3, h4, h5, h6' ) );
	return h ? Number( h.tagName.charAt( 1 ) ) : 0;
}

function headingText( block ) {
	var h = /^H[1-6]$/.test( block.tagName ) ? block : block.querySelector( 'h1, h2, h3, h4, h5, h6' );
	var line = h && ( h.querySelector( '.mw-headline' ) || h );
	return line ? line.textContent.trim() : '';
}

/** The Ensemble section as the page shows it: its heading and what follows, to the next section. */
function ensembleSection() {
	var heading = headingBlock( document.getElementById( 'Ensemble' ) );
	if ( !heading ) {
		return null;
	}
	var parts = [];
	for ( var next = heading.nextElementSibling; next; next = next.nextElementSibling ) {
		var level = levelOf( next );
		if ( level && level <= 2 ) {
			break;
		}
		parts.push( next );
	}
	return { heading: heading, parts: parts };
}

/** Where the box goes: at the end of the Ensemble section, or under the show's own box on a page with none. */
function placeBox( box ) {
	var content = document.querySelector( '#mw-content-text .mw-parser-output' );
	if ( !content ) {
		return false;
	}
	var section = ensembleSection();
	if ( section ) {
		var last = section.parts.length ? section.parts[ section.parts.length - 1 ] : section.heading;
		last.parentNode.insertBefore( box, last.nextSibling );
		return true;
	}
	var anchor = content.querySelector( '.pp-show-graph, .show-infobox' );
	while ( anchor && anchor.parentNode !== content ) {
		anchor = anchor.parentNode;
	}
	content.insertBefore( box, anchor ? anchor.nextSibling : content.firstChild );
	return true;
}

/** The list an act's names are in, made where the page has none yet (until the page is next read). */
function listFor( result, box ) {
	var section = ensembleSection();
	var main = !result.sitIn && result.act === '';
	if ( section ) {
		var inAct = main;
		for ( var i = 0; i < section.parts.length; i++ ) {
			var part = section.parts[ i ];
			if ( levelOf( part ) >= 3 ) {
				inAct = !main && ( result.sitIn ? lineup.isSitInAct( headingText( part ) ) :
					lineup.sameTitle( headingText( part ), result.act ) );
				continue;
			}
			if ( inAct && part.tagName === 'UL' ) {
				return part;
			}
		}
	}
	// No list for that act on the page yet: one where the page will have it once read again. The band's goes
	// under the section's heading, a sit-in's at the section's end, just above this box.
	var ul = el( 'ul' );
	if ( main && section ) {
		section.heading.parentNode.insertBefore( ul, section.heading.nextSibling );
		return ul;
	}
	if ( !section ) {
		// As the page will draw it, id and all, so the next name finds this section rather than making another.
		box.parentNode.insertBefore( el( 'h2', {}, [ el( 'span', { class: 'mw-headline', id: 'Ensemble', text: 'Ensemble' } ) ] ), box );
	}
	if ( !main ) {
		box.parentNode.insertBefore( el( 'h3', { text: result.act } ), box );
	}
	box.parentNode.insertBefore( ul, box );
	return ul;
}

function nameLink( name, exists ) {
	return el( 'a', {
		href: mw.util.getUrl( name ), title: name, class: exists === false ? 'new' : null, text: name
	} );
}

/** The {{Ensemble}} boxes as the page draws them (Template:Ensemble): a title, then a name a line. */
function ensembleBoxes() {
	return Array.prototype.slice.call( document.querySelectorAll( '#mw-content-text .ensemble-infobox' ) );
}

function boxTitle( ensemble ) {
	return ensemble.firstElementChild ? ensemble.firstElementChild.textContent.trim() : '';
}

/**
 * A change to a block, shown in its box: the box drawn where its block is on the page (by its title, if the count
 * is off); for a block the change made, a box like the others beside them, where the page will draw it.
 */
function showInBox( result ) {
	var boxes = ensembleBoxes();
	var made = null;
	var titled = function ( b ) {
		return result.sitIn ? lineup.isSitInAct( boxTitle( b ) ) : lineup.sameTitle( boxTitle( b ), result.act || 'Ensemble' );
	};
	var ensemble = null;
	if ( !result.made ) {
		ensemble = boxes[ result.block ] && titled( boxes[ result.block ] ) ? boxes[ result.block ] :
			boxes.filter( titled )[ 0 ] || null;
	} else if ( boxes.length ) {
		var like = boxes[ Math.min( result.block, boxes.length ) - 1 ] || boxes[ 0 ];
		made = like.cloneNode( false );
		made.appendChild( like.firstElementChild.cloneNode( false ) ).textContent = result.act || 'Ensemble';
		made.appendChild( like.lastElementChild.cloneNode( false ) );
		if ( result.block > 0 ) {
			like.parentNode.insertBefore( made, like.nextSibling );
		} else {
			like.parentNode.insertBefore( made, like );
		}
		ensemble = made;
	}
	if ( !ensemble ) {
		return function () {};
	}
	var names = ensemble.lastElementChild;
	if ( result.outcome === 'joined' ) {
		var had = Array.prototype.filter.call( names.querySelectorAll( 'a' ), function ( a ) {
			return lineup.sameName( a.textContent, result.name );
		} )[ 0 ];
		if ( had ) {
			had.classList.add( 'pp-onstage-new' );
		}
		return function () {
			if ( had ) {
				had.classList.remove( 'pp-onstage-new' );
			}
		};
	}
	var plays = result.instruments.length ? ': ' + result.instruments.join( ', ' ) : '';
	var line = el( 'span', { class: 'pp-onstage-new' }, [ nameLink( result.name ), document.createTextNode( plays ) ] );
	var parts = [ line, el( 'br' ) ];
	if ( names.lastChild && names.lastChild.nodeName !== 'BR' && names.textContent.trim() ) {
		parts.unshift( el( 'br' ) );
	}
	parts.forEach( function ( part ) {
		names.appendChild( part );
	} );
	return function () {
		parts.forEach( function ( part ) {
			if ( part.parentNode ) {
				part.parentNode.removeChild( part );
			}
		} );
		if ( made && made.parentNode ) {
			made.parentNode.removeChild( made );
		}
	};
}

/** Show the change on the page now, rather than at the next reload. Returns how to take it back off. */
function showOnPage( result, box ) {
	if ( result.block >= 0 ) {
		return showInBox( result );
	}
	var ul = listFor( result, box );
	var items = Array.prototype.slice.call( ul.children );
	var existing = items.filter( function ( li ) {
		var a = li.querySelector( 'a' );
		return a && lineup.sameName( a.textContent, result.name );
	} )[ 0 ];
	var plays = result.instruments.length ? ': ' + result.instruments.join( ', ' ) : '';
	if ( existing ) {
		var before = existing.innerHTML;
		var link = existing.querySelector( 'a' );
		while ( link.nextSibling ) {
			existing.removeChild( link.nextSibling );
		}
		existing.appendChild( document.createTextNode( plays ) );
		existing.classList.add( 'pp-onstage-new' );
		return function () {
			existing.innerHTML = before;
		};
	}
	var li = el( 'li', { class: 'pp-onstage-new' }, [ nameLink( result.name ), document.createTextNode( plays ) ] );
	ul.appendChild( li );
	return function () {
		li.parentNode.removeChild( li );
	};
}

function summaryFor( result ) {
	var plays = result.instruments.length ? ' (' + result.instruments.join( ', ' ) + ')' : '';
	return ( result.sitIn ? 'Sat in: ' : 'On stage' + ( result.act ? ' with ' + result.act : '' ) + ': ' ) +
		result.name + plays;
}

/**
 * Write one picker onto the page as it is now. An edit someone else saved in between is read and written
 * around, once.
 */
function save( who, again ) {
	return api.get( {
		action: 'query', prop: 'revisions', titles: page, rvprop: 'content|ids|timestamp', rvslots: 'main',
		curtimestamp: 1, formatversion: 2
	} ).then( function ( data ) {
		var p = data.query.pages[ 0 ];
		if ( !p || p.missing || !p.revisions ) {
			return $.Deferred().reject( 'missingtitle' ).promise();
		}
		var rev = p.revisions[ 0 ];
		var text = rev.slots.main.content;
		var result = lineup.addToLineup( text, who.name, who.instruments, who.sitIn || who.act || '' );
		result.params = lineup.showParams( text );
		if ( result.text === text ) {
			return result;
		}
		return api.postWithEditToken( {
			action: 'edit', title: page, text: result.text, summary: summaryFor( result ), nocreate: 1,
			baserevid: rev.revid, basetimestamp: rev.timestamp, starttimestamp: data.curtimestamp, formatversion: 2
		} ).then( function ( saved ) {
			result.revid = saved.edit && saved.edit.newrevid;
			return result;
		}, function ( code, err ) {
			if ( code === 'editconflict' && !again ) {
				return save( who, true );
			}
			return $.Deferred().reject( code, err ).promise();
		} );
	} );
}

function errorText( code, err ) {
	var info = err && err.error && err.error.info;
	return info || ( code === 'http' ? mw.msg( 'pickipediacontent-onstage-offline' ) : String( code ) );
}

function build() {
	var box = el( 'section', { class: 'pp-onstage', 'aria-label': mw.msg( 'pickipediacontent-onstage-heading' ) } );
	var open = el( 'button', { type: 'button', class: 'pp-onstage-open', 'aria-expanded': 'false',
		text: mw.msg( 'pickipediacontent-onstage-open' ) } );
	var status = el( 'div', { class: 'pp-onstage-status', role: 'status', 'aria-live': 'polite' } );
	var section = ensembleSection();
	// A page that already names its band: what's added next is most likely somebody sitting in.
	var named = !!document.querySelector( '#mw-content-text .ensemble-infobox a' ) ||
		( section && section.parts.some( function ( part ) {
			return part.tagName === 'UL' && part.querySelector( 'li a' );
		} ) );

	function say( words, actions ) {
		while ( status.firstChild ) {
			status.removeChild( status.firstChild );
		}
		status.appendChild( el( 'span', { text: words } ) );
		( actions || [] ).forEach( function ( action ) {
			status.appendChild( document.createTextNode( ' ' ) );
			status.appendChild( action );
		} );
	}

	function action( words, run ) {
		var button = el( 'button', { type: 'button', class: 'pp-onstage-action', text: words } );
		button.addEventListener( 'click', function () {
			button.disabled = true;
			run( button );
		} );
		return button;
	}

	var form = picker.create( {
		api: api,
		sitIn: !!named,
		addLabel: mw.msg( 'pickipediacontent-onstage-add' ),
		onAdd: function ( who ) {
			if ( !who.name ) {
				say( mw.msg( 'pickipediacontent-onstage-need-name' ) );
				form.focus();
				return;
			}
			form.busy( true );
			say( mw.msg( 'pickipediacontent-onstage-adding', who.name ) );
			save( who ).then( function ( result ) {
				form.busy( false );
				var act = result.act === '' ? mw.msg( 'pickipediacontent-onstage-the-band' ) : result.act;
				if ( result.outcome === 'already' ) {
					say( mw.msg( 'pickipediacontent-onstage-already', result.name ) );
					return;
				}
				if ( result.outcome === 'elsewhere' ) {
					say( mw.msg( 'pickipediacontent-onstage-elsewhere', result.name, act ) );
					return;
				}
				if ( result.outcome === 'proposed' ) {
					say( mw.msg( 'pickipediacontent-onstage-proposed', result.name ) );
					return;
				}
				var takeOff = showOnPage( result, box );
				form.reset();
				var words = ( result.outcome === 'joined' ?
					mw.msg( 'pickipediacontent-onstage-joined', result.name, result.instruments.join( ', ' ) ) :
					result.sitIn ? mw.msg( 'pickipediacontent-onstage-added-sitin', result.name ) :
						mw.msg( 'pickipediacontent-onstage-added', result.name, act ) ) +
					' ' + mw.msg( 'pickipediacontent-onstage-graph' );
				var undo = action( mw.msg( 'pickipediacontent-onstage-undo' ), function () {
					api.postWithEditToken( {
						action: 'edit', title: page, undo: result.revid, formatversion: 2,
						summary: 'Took back: ' + result.name
					} ).then( function () {
						takeOff();
						say( mw.msg( 'pickipediacontent-onstage-undone', result.name ) );
					}, function ( code, err ) {
						say( mw.msg( 'pickipediacontent-onstage-error', errorText( code, err ) ) );
					} );
				} );
				say( words, [ undo ] );
				// A picker with no page yet: one tap makes it, from what was just said, and asks for a walk.
				api.get( { action: 'query', titles: result.name, formatversion: 2 } ).then( function ( data ) {
					var p = data.query.pages[ 0 ];
					if ( !p || !p.missing || p.invalid ) {
						return;
					}
					say( words, [ undo, action( mw.msg( 'pickipediacontent-onstage-make-page', result.name ), function () {
						api.postWithEditToken( {
							action: 'edit', title: result.name, createonly: 1, formatversion: 2,
							text: lineup.pickerPage( result.name, result.instruments, result.sitIn, page, result.params ),
							summary: 'A page for ' + result.name + ', from [[' + page + ']]'
						} ).then( function () {
							document.querySelectorAll( '.pp-onstage-new a.new' ).forEach( function ( a ) {
								if ( lineup.sameName( a.textContent, result.name ) ) {
									a.classList.remove( 'new' );
								}
							} );
							say( mw.msg( 'pickipediacontent-onstage-made-page', result.name ), [ undo ] );
						}, function ( code, err ) {
							say( mw.msg( 'pickipediacontent-onstage-error', errorText( code, err ) ) );
						} );
					} ) ] );
				} );
			}, function ( code, err ) {
				form.busy( false );
				say( mw.msg( 'pickipediacontent-onstage-error', errorText( code, err ) ) );
			} );
		}
	} );

	form.element.hidden = true;
	open.addEventListener( 'click', function () {
		var shown = form.element.hidden;
		form.element.hidden = !shown;
		open.setAttribute( 'aria-expanded', shown ? 'true' : 'false' );
		box.classList.toggle( 'pp-onstage-shown', shown );
		if ( shown ) {
			form.focus();
		}
	} );

	box.appendChild( open );
	box.appendChild( form.element );
	box.appendChild( status );
	if ( !placeBox( box ) ) {
		return;
	}
	// A bill of two acts or more: "with" each of them, by its title, read from the page's text.
	api.get( { action: 'query', prop: 'revisions', titles: page, rvprop: 'content', rvslots: 'main', formatversion: 2 } )
		.then( function ( data ) {
			var p = data.query.pages[ 0 ];
			var rev = p && p.revisions && p.revisions[ 0 ];
			var titles = rev ? lineup.bandsOf( rev.slots.main.content ) : [];
			if ( titles.length > 1 ) {
				form.setActs( titles );
			}
		} );
	// Straight from Special:ReportShow, which made the page a moment ago: open, ready for the first name.
	if ( mw.util.getParamValue( 'showreport' ) === 'new' ) {
		open.click();
		box.scrollIntoView( { block: 'center' } );
	}
}

if ( mw.config.get( 'wgAction' ) === 'view' && mw.config.get( 'wgIsArticle' ) && mw.config.get( 'wgArticleId' ) &&
	!mw.user.isAnon() && /^Show:\s*\S/.test( page ) ) {
	$( build );
	$( require( './remember.js' ).build );
}
