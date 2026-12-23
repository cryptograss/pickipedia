/**
 * Special:ReportShow: who's playing, where, and when, and the show has its page.
 *
 * Justin, #connectome, 2 Dec 2026: "a solid show form generally - make the experience of reporting a show more
 * seamless". Three answers make a show page; who's on stage can be said here too, or on the page after, where
 * this sends the reader with the box already open. The page is made in the reader's own name, through the API.
 *
 * The block: for "now", the server's (BlockHeight.php: the chain's, when its node answers), carried on by the
 * reader's clock; for another time, worked out from it at 12.044 s a block, and the page says it was estimated.
 * Checked against the chain on 2 Dec 2026: a show nine days back came out 7.6 minutes off. Two people at one show both reporting it is
 * the likeliest way to get two pages for one night, so a page for the same act within half a day is offered
 * first.
 */
'use strict';

var lineup = require( './lineup.js' );
var picker = require( './picker.js' );
var el = picker.el;

var api = new mw.Api();
var config = mw.config.get( 'wgPickipediaReportShow' ) || {};
var loadedAt = Date.now();
/** About half a day of blocks: a page for the same act this near is likely the same night. */
var SAME_NIGHT = 3600;

/**
 * The block the server gave, as at the moment this page arrived by this reader's own clock: so the reader's
 * clock is the only one in the sum, and a phone a minute off the server's makes no difference to "now".
 */
function reference() {
	return config.block ? { block: config.block, at: loadedAt / 1000 } : null;
}

function field( label, input, hint ) {
	return el( 'div', { class: 'pp-report-show-field' }, [
		el( 'label', { class: 'pp-onstage-label', for: input.id, text: label } ),
		input,
		hint ? el( 'div', { class: 'pp-report-show-hint', text: hint } ) : null
	] );
}

/** A local date and time for <input type="datetime-local">: "2026-12-02T20:00". */
function localValue( date ) {
	var pad = function ( n ) {
		return ( n < 10 ? '0' : '' ) + n;
	};
	return date.getFullYear() + '-' + pad( date.getMonth() + 1 ) + '-' + pad( date.getDate() ) + 'T' +
		pad( date.getHours() ) + ':' + pad( date.getMinutes() );
}

function build( root ) {
	var artists = el( 'input', { id: 'pp-report-show-artists', type: 'text', autocomplete: 'off', autocapitalize: 'words',
		enterkeyhint: 'next', placeholder: mw.msg( 'pickipediacontent-reportshow-artists-placeholder' ) } );
	var venue = el( 'input', { id: 'pp-report-show-venue', type: 'text', autocomplete: 'off', autocapitalize: 'words',
		enterkeyhint: 'next', placeholder: mw.msg( 'pickipediacontent-reportshow-venue-placeholder' ) } );
	artists.value = config.artists || '';
	venue.value = config.venue || '';

	var now = el( 'input', { type: 'radio', name: 'pp-report-show-when', value: 'now', checked: true } );
	var other = el( 'input', { type: 'radio', name: 'pp-report-show-when', value: 'other' } );
	var at = el( 'input', { id: 'pp-report-show-at', type: 'datetime-local', class: 'pp-report-show-at' } );
	var tonight = new Date();
	tonight.setHours( 20, 0, 0, 0 );
	at.value = localValue( tonight );
	at.hidden = true;
	var when = el( 'fieldset', { class: 'pp-onstage-acts pp-report-show-when' }, [
		el( 'legend', { class: 'pp-onstage-label', text: mw.msg( 'pickipediacontent-reportshow-when' ) } ),
		el( 'label', { class: 'pp-onstage-act' }, [ now, document.createTextNode( mw.msg( 'pickipediacontent-reportshow-now' ) ) ] ),
		el( 'label', { class: 'pp-onstage-act' }, [ other, document.createTextNode( mw.msg( 'pickipediacontent-reportshow-other-time' ) ) ] ),
		at
	] );
	[ now, other ].forEach( function ( radio ) {
		radio.addEventListener( 'change', function () {
			at.hidden = !other.checked;
			if ( other.checked ) {
				at.focus();
			}
		} );
	} );

	// Who's on stage, said before the page is made: a list here, written into the page with it.
	var said = [];
	var list = el( 'ul', { class: 'pp-report-show-lineup' } );
	function drawList() {
		while ( list.firstChild ) {
			list.removeChild( list.firstChild );
		}
		said.forEach( function ( who, i ) {
			var remove = el( 'button', { type: 'button', class: 'pp-report-show-remove',
				'aria-label': mw.msg( 'pickipediacontent-reportshow-remove', who.name ), text: '×' } );
			remove.addEventListener( 'click', function () {
				said.splice( i, 1 );
				drawList();
			} );
			list.appendChild( el( 'li', {}, [
				el( 'span', { text: who.name + ( who.instruments.length ? ': ' + who.instruments.join( ', ' ) : '' ) +
					( who.sitIn ? ' · ' + mw.msg( 'pickipediacontent-onstage-sitin' ).toLowerCase() : '' ) } ),
				remove
			] ) );
		} );
	}
	/** One picker onto the list: a second telling of a name adds what they play to the first. */
	function take( one ) {
		if ( !one.name ) {
			who.focus();
			return;
		}
		var dup = said.filter( function ( w ) {
			return lineup.sameName( w.name, one.name );
		} )[ 0 ];
		if ( dup ) {
			dup.instruments = lineup.cleanInstruments( dup.instruments.concat( one.instruments ) );
		} else {
			said.push( one );
		}
		drawList();
		who.reset();
	}
	var who = picker.create( {
		api: api,
		sitIn: false,
		addLabel: mw.msg( 'pickipediacontent-reportshow-add' ),
		onAdd: take
	} );

	var create = el( 'button', { type: 'button', class: 'pp-report-show-create',
		text: mw.msg( 'pickipediacontent-reportshow-create' ) } );
	var status = el( 'div', { class: 'pp-onstage-status', role: 'status', 'aria-live': 'polite' } );

	function say( words, actions ) {
		while ( status.firstChild ) {
			status.removeChild( status.firstChild );
		}
		status.appendChild( el( 'span', { text: words } ) );
		( actions || [] ).forEach( function ( node ) {
			status.appendChild( document.createTextNode( ' ' ) );
			status.appendChild( node );
		} );
	}

	function open( title ) {
		// The box for who was on stage is open on the page a report makes; with a tape, the tape has said.
		location.href = mw.util.getUrl( title, config.tape ? {} : { showreport: 'new' } );
	}

	// What they remember of it (Justin, #connectome, 23 Dec 2026: a "place to put reflections").
	var remember = el( 'textarea', { id: 'pp-report-show-remember', class: 'pp-remember-words', rows: 5,
		placeholder: mw.msg( 'pickipediacontent-remember-placeholder' ) } );

	/** The way to a page the show has already, with what was written here carried over to the place for it there. */
	function openLink( title ) {
		var link = el( 'a', { href: mw.util.getUrl( title, { showreport: remember.value.trim() ? 'remember' : 'new' } ),
			text: mw.msg( 'pickipediacontent-reportshow-open' ) } );
		link.addEventListener( 'click', function () {
			mw.storage.session.set( 'pp-remember', remember.value );
		} );
		return link;
	}

	// Straight from a tape's bacon graph: the day is the tape's, and so is who was on stage, which the graph has read.
	// Names said here too would be a second show of the same night in the graph, so they aren't asked for.
	var eightThatNight = config.day ? config.day + 'T20:00' : '';
	if ( eightThatNight ) {
		other.checked = true;
		at.value = eightThatNight;
		at.hidden = false;
	}

	/** A page for this act within half a day of this block, if there is one. */
	function sameNight( title, block ) {
		var prefix = title.replace( /-\d+$/, '-' );
		return api.get( { action: 'query', list: 'allpages', apnamespace: 0, apprefix: prefix, aplimit: 50,
			formatversion: 2 } ).then( function ( data ) {
			return ( data.query.allpages || [] ).map( function ( p ) {
				return { title: p.title, block: Number( p.title.slice( prefix.length ) ) };
			} ).filter( function ( p ) {
				return p.block && Math.abs( p.block - block ) <= SAME_NIGHT;
			} ).sort( function ( a, b ) {
				return Math.abs( a.block - block ) - Math.abs( b.block - block );
			} )[ 0 ] || null;
		} );
	}

	function make( show ) {
		var title = lineup.showTitle( show.artists, show.block );
		create.disabled = true;
		say( mw.msg( 'pickipediacontent-reportshow-creating' ) );
		return api.postWithEditToken( {
			action: 'edit', title: title, createonly: 1, formatversion: 2, text: lineup.showPage( show ),
			summary: 'A show: ' + show.artists + ' at ' + show.venue + ( show.room ? ', reported from the room' : '' )
		} ).then( function () {
			open( title );
		}, function ( code, err ) {
			create.disabled = false;
			if ( code === 'articleexists' ) {
				say( mw.msg( 'pickipediacontent-reportshow-exists', title ), [
					openLink( title )
				] );
				return;
			}
			say( mw.msg( 'pickipediacontent-onstage-error', ( err && err.error && err.error.info ) || code ) );
		} );
	}

	create.addEventListener( 'click', function () {
		create.disabled = true;
		// A name typed into the lineup and not yet added is meant: it goes on with the rest, not into the bin, spelled
		// as the graph has it once its names are in.
		who.ready().then( function ( typed ) {
			create.disabled = false;
			if ( typed.name ) {
				take( typed );
			}
			report();
		} );
	} );

	/** Make the show's page from the form, once a page for the same act on the same night has been offered. */
	function report() {
		var show = {
			artists: artists.value.trim(),
			venue: venue.value.trim(),
			user: mw.config.get( 'wgUserName' ),
			room: now.checked,
			lineup: said.slice(),
			tape: config.tape || '',
			reflection: remember.value
		};
		if ( !show.artists || !show.venue ) {
			say( mw.msg( 'pickipediacontent-reportshow-need' ) );
			( show.artists ? venue : artists ).focus();
			return;
		}
		var moment = now.checked ? new Date() : new Date( at.value );
		if ( isNaN( moment.getTime() ) ) {
			say( mw.msg( 'pickipediacontent-reportshow-need-time' ) );
			at.focus();
			return;
		}
		var ref = reference();
		show.block = lineup.blockAt( moment.getTime(), ref );
		show.estimated = !now.checked || !ref;
		show.guessed = !!config.tape && other.checked && at.value === eightThatNight;
		show.date = lineup.longDate( moment );
		var title = lineup.showTitle( show.artists, show.block );
		create.disabled = true;
		sameNight( title, show.block ).then( function ( found ) {
			create.disabled = false;
			if ( !found ) {
				return make( show );
			}
			var anyway = el( 'button', { type: 'button', class: 'pp-onstage-action',
				text: mw.msg( 'pickipediacontent-reportshow-anyway' ) } );
			anyway.addEventListener( 'click', function () {
				anyway.disabled = true;
				make( show );
			} );
			say( mw.msg( 'pickipediacontent-reportshow-same-night', found.title ), [
				openLink( found.title ),
				anyway
			] );
		}, function () {
			create.disabled = false;
			make( show );
		} );
	}

	while ( root.firstChild ) {
		root.removeChild( root.firstChild );
	}
	root.classList.add( 'pp-report-show' );
	if ( !config.tape ) {
		root.appendChild( el( 'p', { class: 'pp-report-show-intro', text: mw.msg( 'pickipediacontent-reportshow-intro' ) } ) );
	}
	root.appendChild( field( mw.msg( 'pickipediacontent-reportshow-artists' ), artists ) );
	root.appendChild( field( mw.msg( 'pickipediacontent-reportshow-venue' ), venue ) );
	root.appendChild( when );
	if ( config.tape ) {
		root.appendChild( el( 'p', { class: 'pp-report-show-tape' }, [
			document.createTextNode( mw.msg( 'pickipediacontent-reportshow-tape' ) + ' ' ),
			el( 'a', { href: 'https://archive.org/details/' + config.tape, target: '_blank', rel: 'noopener', text: config.tape } )
		] ) );
	} else {
		root.appendChild( el( 'h3', { class: 'pp-report-show-heading', text: mw.msg( 'pickipediacontent-reportshow-lineup' ) } ) );
		root.appendChild( who.element );
		root.appendChild( list );
	}
	root.appendChild( field( mw.msg( 'pickipediacontent-remember-label' ), remember ) );
	root.appendChild( create );
	root.appendChild( status );

	picker.suggest( api, artists, [ 'Category:Bands', 'Category:Musicians' ] );
	picker.suggest( api, venue, [ 'Category:Venues' ] );
	( artists.value ? venue.value ? config.tape ? remember : create : venue : artists ).focus();
}

$( function () {
	var root = document.getElementById( 'pp-report-show' );
	if ( root ) {
		build( root );
	}
} );
