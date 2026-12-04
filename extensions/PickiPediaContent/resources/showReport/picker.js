/**
 * Who's on stage: one picker at a time, as a thumb at a show gives them.
 *
 * A name (the wiki's own pickers and the connectome's offered as it is typed), what they play (the common ones a
 * tap each, anything else typed), and whether they are with the band (or which act of a bill) or sitting in. Used
 * by the box on a show page (onStage.js) and by Special:ReportShow (reportShow.js); what it gives back is written by
 * lineup.js.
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

/** How many names are offered at once. */
var MOST = 8;

/**
 * The connectome's own list of its pickers, written at each build beside graph.json
 * (ext.pickipediaContent.connectome.js reads the cards from the same place). The wiki has a page for few of
 * them: on 2 Dec 2026, 42 of the graph's 2,629.
 */
var NAMES_FILE = '/assets/connectome/names.json';

/** The graph's names once fetched, and the pages the wiki has offered: lineup.knownNames()'s shape. */
var known = { spelled: {}, list: [] };

/** The fetch of the graph's names: true once they're in, false when they couldn't be had (asked again next time). */
var names = null;

/**
 * Fetch the graph's names, when a name is first about to be typed. Without them a name goes in as it's typed, so
 * the form says so when they can't be had (re, #connectome, 3 Dec 2026: "nothing says so").
 *
 * @return {Promise<boolean>}
 */
function loadNames() {
	if ( names ) {
		return names;
	}
	if ( typeof fetch !== 'function' ) {
		return Promise.resolve( false );
	}
	names = fetch( NAMES_FILE ).then( function ( answer ) {
		if ( !answer.ok ) {
			throw new Error( 'names.json: ' + answer.status );
		}
		return answer.json();
	} ).then( function ( json ) {
		var graph = lineup.knownNames( json );
		if ( !graph.list.length ) {
			throw new Error( 'names.json: no names' );
		}
		// A page the wiki offered meanwhile keeps its place: its spelling is the page's title.
		Object.keys( known.spelled ).forEach( function ( key ) {
			graph.spelled[ key ] = known.spelled[ key ];
		} );
		known = graph;
		return true;
	} ).catch( function () {
		names = null;
		return false;
	} );
	return names;
}

/** The graph's names, or a moment's wait for them on a venue's thin signal, and then on without them. */
function namesOrNot( ms ) {
	return Promise.race( [ loadNames(), new Promise( function ( done ) {
		setTimeout( function () {
			done( false );
		}, ms );
	} ) ] );
}

/**
 * Offer names as one is typed: the wiki's own pages first (one category's members, or several's, best match
 * first), then, for a picker, the connectome's.
 *
 * @param {mw.Api} api
 * @param {HTMLInputElement} input
 * @param {string[]} categories "Category:Musicians", ...
 * @param {boolean} [pickers] The name is a picker's: offer the graph's names too
 */
function suggest( api, input, categories, pickers ) {
	var list = el( 'datalist', { id: input.id + '-list' } );
	input.setAttribute( 'list', list.id );
	input.parentNode.appendChild( list );
	var pending = null, timer = null, asked = '', titles = [];
	var draw = function () {
		var offered = titles.slice( 0, MOST );
		if ( pickers ) {
			lineup.namesLike( input.value, known.list, MOST ).forEach( function ( name ) {
				var there = offered.some( function ( title ) {
					return lineup.nameKey( title ) === lineup.nameKey( name );
				} );
				if ( !there && offered.length < MOST ) {
					offered.push( name );
				}
			} );
		}
		while ( list.firstChild ) {
			list.removeChild( list.firstChild );
		}
		offered.forEach( function ( name ) {
			list.appendChild( el( 'option', { value: name } ) );
		} );
	};
	if ( pickers ) {
		input.addEventListener( 'focus', loadNames );
	}
	input.addEventListener( 'input', function () {
		var typed = input.value.trim();
		clearTimeout( timer );
		if ( typed.length < 2 || typed === asked ) {
			return;
		}
		if ( pickers ) {
			// The graph's names are here already: offered at once, the wiki's pages ahead of them when they come.
			titles = titles.filter( function ( title ) {
				return lineup.namesLike( typed, [ title ], 1 ).length;
			} );
			draw();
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
				titles = pages.map( function ( p ) {
					return p.title;
				} );
				if ( pickers ) {
					titles.forEach( function ( title ) {
						known.spelled[ lineup.nameKey( title ) ] = title;
					} );
				}
				draw();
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
 * @param {function(Object)} options.onAdd Given { name, instruments, sitIn, act } when the button is pressed: act
 *   is the title of the act chosen, '' for the band
 * @return {{element: HTMLElement, current: Function, focus: Function, reset: Function, busy: Function,
 *   setSitIn: Function, setActs: Function}}
 */
function create( options ) {
	var id = 'pp-onstage-' + ( ++count );
	var form = el( 'form', { class: 'pp-onstage-form', novalidate: true } );

	var name = el( 'input', {
		id: id + '-name', class: 'pp-onstage-name', type: 'text', autocomplete: 'off', autocapitalize: 'words',
		spellcheck: 'false', enterkeyhint: 'next', placeholder: mw.msg( 'pickipediacontent-onstage-name-placeholder' )
	} );
	// Said when the graph's names can't be had: a name then goes in as it's typed.
	var unchecked = el( 'p', { class: 'pp-onstage-unchecked', hidden: true,
		text: mw.msg( 'pickipediacontent-onstage-names-failed' ) } );
	var nameField = el( 'div', { class: 'pp-onstage-field' }, [
		el( 'label', { class: 'pp-onstage-label', for: name.id, text: mw.msg( 'pickipediacontent-onstage-name' ) } ),
		name,
		unchecked
	] );
	var checkNames = function ( ms ) {
		// Names that come after the wait was given up on still take the words back.
		loadNames().then( function ( ok ) {
			if ( ok ) {
				unchecked.hidden = true;
			}
		} );
		return namesOrNot( ms ).then( function ( ok ) {
			unchecked.hidden = !!ok;
			return ok;
		} );
	};
	name.addEventListener( 'focus', function () {
		checkNames( 15000 );
	} );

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

	var sitIn = el( 'input', { type: 'radio', name: id + '-act', value: 'sitin', checked: !!options.sitIn } );
	var sitInLabel = el( 'label', { class: 'pp-onstage-act' }, [ sitIn,
		document.createTextNode( mw.msg( 'pickipediacontent-onstage-sitin' ) ) ] );
	var acts = el( 'fieldset', { class: 'pp-onstage-acts' }, [
		el( 'legend', { class: 'pp-onstage-label', text: mw.msg( 'pickipediacontent-onstage-act' ) } ),
		sitInLabel
	] );
	/** One "with" for each act a picker can be with, each knowing its act's title (lineup.bandsOf()). */
	var bands = [];

	/** The act chosen, by its title: '' for the band, or the first act. */
	function chosenAct() {
		var on = bands.filter( function ( radio ) {
			return radio.checked;
		} )[ 0 ];
		return on ? on.act : '';
	}

	/**
	 * Offer the page's acts: one is "With the band"; a bill of two or more is "With" each, by its title. What was
	 * chosen stays chosen while it's still offered.
	 *
	 * @param {string[]} titles
	 */
	function setActs( titles ) {
		titles = titles && titles.length ? titles : [ '' ];
		var was = chosenAct();
		bands.forEach( function ( radio ) {
			acts.removeChild( radio.parentNode );
		} );
		bands = titles.map( function ( title ) {
			var radio = el( 'input', { type: 'radio', name: id + '-act', value: 'band' } );
			radio.act = title;
			acts.insertBefore( el( 'label', { class: 'pp-onstage-act' }, [ radio, document.createTextNode(
				titles.length > 1 && title ? mw.msg( 'pickipediacontent-onstage-with', title ) :
					mw.msg( 'pickipediacontent-onstage-band' ) ) ] ), sitInLabel );
			return radio;
		} );
		if ( !sitIn.checked ) {
			( bands.filter( function ( radio ) {
				return lineup.sameTitle( radio.act, was );
			} )[ 0 ] || bands[ 0 ] ).checked = true;
		}
	}
	setActs( [ '' ] );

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
		// What they play, when it was typed on the name ("Allen Cooke: dobro"), goes with the rest of it; and the name
		// is spelled as the wiki's page or the graph has it, when either does: "ronnie mccoury" is Ronnie McCoury.
		var typed = lineup.splitName( name.value );
		return { name: lineup.spelledAs( lineup.cleanName( typed.name ), known ),
			instruments: lineup.cleanInstruments( instruments().concat( typed.instruments ) ),
			sitIn: sitIn.checked, act: sitIn.checked ? '' : chosenAct() };
	}

	form.addEventListener( 'submit', function ( e ) {
		e.preventDefault();
		if ( add.disabled ) {
			return;
		}
		// Tapped before the graph's names came: wait for them a moment, so the name is spelled the graph's way.
		add.disabled = true;
		checkNames( 4000 ).then( function () {
			add.disabled = false;
			options.onAdd( current() );
		} );
	} );
	// The "next" key on a phone's keyboard, from the name to what they play.
	name.addEventListener( 'keydown', function ( e ) {
		if ( e.key === 'Enter' && !name.value.trim() ) {
			e.preventDefault();
		}
	} );

	// Once the form is on the page, so its list can go beside it.
	setTimeout( function () {
		suggest( options.api, name, [ 'Category:Musicians', 'Category:Bands' ], true );
	} );

	return {
		element: form,
		/** What is typed and picked now, whether or not the button has been pressed. */
		current: current,
		/** current(), once the graph's names are in, or after a moment without them. */
		ready: function () {
			return checkNames( 4000 ).then( current );
		},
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
			if ( !on ) {
				bands[ 0 ].checked = true;
			}
		},
		setActs: setActs
	};
}

module.exports = { create: create, suggest: suggest, el: el };
