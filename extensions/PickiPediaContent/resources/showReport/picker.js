/**
 * Who's on stage: one picker at a time, as a thumb at a show gives them.
 *
 * A name (the wiki's own pickers offered as it is typed), what they play (the common ones a tap each, anything
 * else typed), and whether they are with the band or sitting in. Used by the box on a show page (onStage.js)
 * and by Special:ReportShow (reportShow.js); what it gives back is written by lineup.js.
 */
'use strict';

var lineup = require( './lineup.js' );

var count = 0;

function el( tag, attrs, children ) {
	var node = document.createElement( tag );
	Object.keys( attrs || {} ).forEach( function ( key ) {
		if ( key === 'text' ) {
			node.textContent = attrs[ key ];
		} else if ( attrs[ key ] !== false && attrs[ key ] !== null && attrs[ key ] !== undefined ) {
			node.setAttribute( key, attrs[ key ] === true ? '' : attrs[ key ] );
		}
	} );
	( children || [] ).forEach( function ( child ) {
		if ( child ) {
			node.appendChild( child );
		}
	} );
	return node;
}

/**
 * Offer the wiki's own pages as a name is typed: one category's members, or several's, best match first.
 *
 * @param {mw.Api} api
 * @param {HTMLInputElement} input
 * @param {string[]} categories "Category:Musicians", ...
 */
function suggest( api, input, categories ) {
	var list = el( 'datalist', { id: input.id + '-list' } );
	input.setAttribute( 'list', list.id );
	input.parentNode.appendChild( list );
	var pending = null, timer = null, asked = '';
	input.addEventListener( 'input', function () {
		var typed = input.value.trim();
		clearTimeout( timer );
		if ( typed.length < 2 || typed === asked ) {
			return;
		}
		timer = setTimeout( function () {
			if ( pending && pending.abort ) {
				pending.abort();
			}
			asked = typed;
			pending = api.get( {
				action: 'query',
				generator: 'prefixsearch',
				gpssearch: typed,
				gpsnamespace: 0,
				gpslimit: 20,
				prop: 'categories',
				clcategories: categories.join( '|' ),
				cllimit: 'max',
				formatversion: 2
			} );
			pending.then( function ( data ) {
				var pages = ( ( data.query || {} ).pages || [] ).filter( function ( p ) {
					return p.categories && p.categories.length;
				} ).sort( function ( a, b ) {
					return a.index - b.index;
				} );
				while ( list.firstChild ) {
					list.removeChild( list.firstChild );
				}
				pages.slice( 0, 8 ).forEach( function ( p ) {
					list.appendChild( el( 'option', { value: p.title } ) );
				} );
			} );
		}, 180 );
	} );
}

/**
 * The picker form.
 *
 * @param {Object} options
 * @param {mw.Api} options.api
 * @param {boolean} [options.sitIn] Which act it starts on
 * @param {string} options.addLabel The button's words
 * @param {function(Object)} options.onAdd Given { name, instruments, sitIn } when the button is pressed
 * @return {{element: HTMLElement, focus: Function, reset: Function, busy: Function}}
 */
function create( options ) {
	var id = 'pp-onstage-' + ( ++count );
	var form = el( 'form', { class: 'pp-onstage-form', novalidate: true } );

	var name = el( 'input', {
		id: id + '-name', class: 'pp-onstage-name', type: 'text', autocomplete: 'off', autocapitalize: 'words',
		spellcheck: 'false', enterkeyhint: 'next', placeholder: mw.msg( 'pickipediacontent-onstage-name-placeholder' )
	} );
	var nameField = el( 'div', { class: 'pp-onstage-field' }, [
		el( 'label', { class: 'pp-onstage-label', for: name.id, text: mw.msg( 'pickipediacontent-onstage-name' ) } ),
		name
	] );

	var chips = el( 'div', { class: 'pp-onstage-chips', role: 'group',
		'aria-label': mw.msg( 'pickipediacontent-onstage-plays' ) } );
	lineup.COMMON_INSTRUMENTS.forEach( function ( instrument ) {
		var chip = el( 'button', { type: 'button', class: 'pp-onstage-chip', 'aria-pressed': 'false', text: instrument } );
		chip.addEventListener( 'click', function () {
			chip.setAttribute( 'aria-pressed', chip.getAttribute( 'aria-pressed' ) === 'true' ? 'false' : 'true' );
		} );
		chips.appendChild( chip );
	} );
	var other = el( 'input', {
		id: id + '-other', class: 'pp-onstage-other', type: 'text', autocomplete: 'off', autocapitalize: 'none',
		enterkeyhint: 'done', placeholder: mw.msg( 'pickipediacontent-onstage-other' ),
		'aria-label': mw.msg( 'pickipediacontent-onstage-other-label' )
	} );
	var playsField = el( 'div', { class: 'pp-onstage-field' }, [
		el( 'span', { class: 'pp-onstage-label', text: mw.msg( 'pickipediacontent-onstage-plays' ) } ),
		chips,
		other
	] );

	var band = el( 'input', { type: 'radio', name: id + '-act', value: 'band', checked: !options.sitIn } );
	var sitIn = el( 'input', { type: 'radio', name: id + '-act', value: 'sitin', checked: !!options.sitIn } );
	var acts = el( 'fieldset', { class: 'pp-onstage-acts' }, [
		el( 'legend', { class: 'pp-onstage-label', text: mw.msg( 'pickipediacontent-onstage-act' ) } ),
		el( 'label', { class: 'pp-onstage-act' }, [ band, document.createTextNode( mw.msg( 'pickipediacontent-onstage-band' ) ) ] ),
		el( 'label', { class: 'pp-onstage-act' }, [ sitIn, document.createTextNode( mw.msg( 'pickipediacontent-onstage-sitin' ) ) ] )
	] );

	var add = el( 'button', { type: 'submit', class: 'pp-onstage-add', text: options.addLabel } );

	form.appendChild( nameField );
	form.appendChild( playsField );
	form.appendChild( acts );
	form.appendChild( add );

	function instruments() {
		var picked = Array.prototype.filter.call( chips.children, function ( chip ) {
			return chip.getAttribute( 'aria-pressed' ) === 'true';
		} ).map( function ( chip ) {
			return chip.textContent;
		} );
		return lineup.cleanInstruments( picked.concat( [ other.value ] ) );
	}

	function current() {
		return { name: lineup.cleanName( name.value ), instruments: instruments(), sitIn: sitIn.checked };
	}

	form.addEventListener( 'submit', function ( e ) {
		e.preventDefault();
		if ( add.disabled ) {
			return;
		}
		options.onAdd( current() );
	} );
	// The "next" key on a phone's keyboard, from the name to what they play.
	name.addEventListener( 'keydown', function ( e ) {
		if ( e.key === 'Enter' && !name.value.trim() ) {
			e.preventDefault();
		}
	} );

	// Once the form is on the page, so its list can go beside it.
	setTimeout( function () {
		suggest( options.api, name, [ 'Category:Musicians', 'Category:Bands' ] );
	} );

	return {
		element: form,
		/** What is typed and picked now, whether or not the button has been pressed. */
		current: current,
		focus: function () {
			name.focus();
		},
		/** Ready for the next name; which act stays as it was, since sit-ins come one after another. */
		reset: function () {
			name.value = '';
			other.value = '';
			Array.prototype.forEach.call( chips.children, function ( chip ) {
				chip.setAttribute( 'aria-pressed', 'false' );
			} );
			name.focus();
		},
		busy: function ( on ) {
			add.disabled = !!on;
			form.classList.toggle( 'pp-onstage-busy', !!on );
		},
		setSitIn: function ( on ) {
			sitIn.checked = !!on;
			band.checked = !on;
		}
	};
}

module.exports = { create: create, suggest: suggest, el: el };
