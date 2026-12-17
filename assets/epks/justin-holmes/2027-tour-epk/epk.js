/* What moves in the 2027 tour press kit: the video, the bacon graphs' frames, and the map of shows.
   No library. shows.js, loaded before this, has the shows (EPK_SHOWS) and the land (EPK_LAND). */
( function () {
	'use strict';

	const $ = ( sel, root ) => ( root || document ).querySelector( sel );
	const el = ( tag, props, ...kids ) => {
		const node = Object.assign( document.createElement( tag ), props || {} );
		kids.forEach( ( k ) => k !== null && k !== undefined && node.append( k ) );
		return node;
	};

	/* --- The video, from delivery-kid -----------------------------------------------------------------
	   Nothing is asked of the gateway but the poster until Play is pressed. Then, Rabbithole's rule
	   (its src/player/picture.js, hlsPath): hls.js where the browser has classic MediaSource; else the
	   browser's own HLS (an iPhone, which showed black through hls.js); else say so, with the way to the
	   video's own page. hls.js is Rabbithole's copy, already on this site. */
	const film = $( '#film' );
	const play = $( '#film-play' );
	const trouble = $( '#film-trouble' );

	function hlsLibrary() {
		return new Promise( ( resolve ) => {
			if ( window.Hls ) {
				resolve();
				return;
			}
			const script = el( 'script', { src: '/rabbithole/vendor/hls.min.js' } );
			script.onload = script.onerror = () => resolve();
			document.head.append( script );
		} );
	}

	async function startFilm() {
		const src = film.dataset.hls;
		play.hidden = true;
		film.controls = true;
		if ( 'MediaSource' in window ) {
			await hlsLibrary();
		}
		if ( window.Hls && 'MediaSource' in window && window.Hls.isSupported() ) {
			const hls = new window.Hls( { capLevelToPlayerSize: true } );
			hls.on( window.Hls.Events.ERROR, ( _e, data ) => {
				if ( data && data.fatal ) {
					trouble.hidden = false;
				}
			} );
			hls.loadSource( src );
			hls.attachMedia( film );
		} else if ( film.canPlayType( 'application/vnd.apple.mpegurl' ) !== '' ) {
			film.src = src;
		} else {
			trouble.hidden = false;
			return;
		}
		film.play().catch( () => {} );   // refused without a fresh press: the controls are there to press
	}
	if ( film && play ) {
		play.addEventListener( 'click', startFilm, { once: true } );
	}

	/* --- The bacon graphs -----------------------------------------------------------------------------
	   Each is the graph's own page (/bacon) in a frame, which only a page of this site may do. A cover
	   lies over it until it is pressed: before that the page scrolls past it, and after it the graph has
	   the pointer. The graph's own way of closing (it tells its parent) puts the cover back. */
	const frames = [];
	document.querySelectorAll( '.frame[data-graph]' ).forEach( ( box ) => {
		const cover = $( '.cover', box );
		const frame = el( 'iframe', { src: box.dataset.graph, loading: 'lazy', title: cover.textContent.trim().replace( /: click.*$/i, '' ) || 'A bacon graph' } );
		frame.tabIndex = -1;
		box.prepend( frame );
		cover.addEventListener( 'click', () => {
			cover.hidden = true;
			frame.tabIndex = 0;
			frame.focus();
		} );
		frames.push( { frame, cover } );
	} );
	window.addEventListener( 'message', ( ev ) => {
		if ( ev.origin !== location.origin || ! ev.data || ev.data.connectome !== 'close' ) {
			return;
		}
		const which = frames.find( ( f ) => f.frame.contentWindow === ev.source );
		if ( which ) {
			which.cover.hidden = false;
			which.frame.tabIndex = -1;
		}
	} );

	/* --- The map --------------------------------------------------------------------------------------
	   Flat: x = (lng + 180) / 0.36, y = (90 - lat) / 0.36, the land's own projection (shows.js). A dot
	   is a place, not a show: shows within a quarter of a degree of each other share one, and it grows
	   with how many. Three views, since most of the dots are in Europe and North America. */
	const shows = window.EPK_SHOWS || [];
	const map = $( '#map' );
	const count = $( '#show-count' );
	if ( count ) {
		count.textContent = String( shows.length );
	}
	if ( ! map || ! shows.length ) {
		return;
	}

	const SVG = 'http://www.w3.org/2000/svg';
	const VIEWS = { world: [ 0, 30, 1000, 385 ], europe: [ 484, 92, 82, 52 ], america: [ 140, 108, 180, 68 ] };
	const NEAR = 0.25;
	const x = ( lng ) => ( lng + 180 ) / 0.36;
	const y = ( lat ) => ( 90 - lat ) / 0.36;

	const spots = [];
	shows.forEach( ( show ) => {
		let spot = spots.find( ( s ) => Math.abs( s.lat - show.lat ) < NEAR && Math.abs( s.lng - show.lng ) < NEAR );
		if ( ! spot ) {
			spot = { lat: show.lat, lng: show.lng, shows: [] };
			spots.push( spot );
		}
		spot.shows.push( show );
	} );
	// A spot is named for the town with the most shows there; with others beside it, "and nearby".
	spots.forEach( ( s ) => {
		const towns = {};
		s.shows.forEach( ( sh ) => {
			towns[ sh.city ] = ( towns[ sh.city ] || 0 ) + 1;
		} );
		const names = Object.keys( towns ).sort( ( a, b ) => towns[ b ] - towns[ a ] );
		s.several = names.length > 1;
		s.name = names[ 0 ].replace( /,.*$/, '' ) + ( s.several ? ' and nearby' : '' );
		s.whole = names[ 0 ] + ( s.several ? ' and nearby' : '' );
	} );

	const land = document.createElementNS( SVG, 'path' );
	land.setAttribute( 'class', 'land' );
	land.setAttribute( 'd', window.EPK_LAND || '' );
	map.append( land );

	let view = VIEWS.world.slice();
	let picked = null;
	const places = $( '#places' );
	const panel = $( '#place' );

	// Bigger dots under smaller, so a small one beside a big one can still be pressed.
	spots.slice().sort( ( a, b ) => b.shows.length - a.shows.length ).forEach( ( spot ) => {
		const dot = document.createElementNS( SVG, 'circle' );
		const say = spot.name + ': ' + spot.shows.length + ( spot.shows.length === 1 ? ' show' : ' shows' );
		dot.setAttribute( 'class', 'dot' );
		dot.setAttribute( 'cx', x( spot.lng ).toFixed( 2 ) );
		dot.setAttribute( 'cy', y( spot.lat ).toFixed( 2 ) );
		dot.setAttribute( 'tabindex', '0' );
		dot.setAttribute( 'role', 'button' );
		dot.setAttribute( 'aria-label', say );
		dot.append( Object.assign( document.createElementNS( SVG, 'title' ), { textContent: say } ) );
		dot.addEventListener( 'click', () => pick( spot ) );
		dot.addEventListener( 'keydown', ( ev ) => {
			if ( ev.key === 'Enter' || ev.key === ' ' ) {
				ev.preventDefault();
				pick( spot );
			}
		} );
		spot.dot = dot;
		map.append( dot );
	} );

	spots.slice().sort( ( a, b ) => b.shows.length - a.shows.length || a.name.localeCompare( b.name ) ).forEach( ( spot ) => {
		spot.chip = el( 'button', { type: 'button', textContent: spot.name + ( spot.shows.length > 1 ? ' (' + spot.shows.length + ')' : '' ) } );
		spot.chip.addEventListener( 'click', () => pick( spot ) );
		places.append( spot.chip );
	} );

	/** A dot's size is said in pixels; the map's units per pixel change with the view and the window. */
	function sizeDots() {
		const box = map.getBoundingClientRect();
		if ( ! box.width ) {
			return;
		}
		const perPixel = Math.max( view[ 2 ] / box.width, view[ 3 ] / box.height );
		spots.forEach( ( s ) => s.dot.setAttribute( 'r', ( ( 4.5 + 2.2 * Math.sqrt( s.shows.length - 1 ) ) * perPixel ).toFixed( 3 ) ) );
	}

	function show( box ) {
		view = box;
		map.setAttribute( 'viewBox', box.map( ( n ) => n.toFixed( 2 ) ).join( ' ' ) );
		sizeDots();
	}

	function go( name ) {
		const from = view.slice();
		const to = VIEWS[ name ];
		document.querySelectorAll( '.views button' ).forEach( ( b ) => b.setAttribute( 'aria-pressed', String( b.dataset.view === name ) ) );
		if ( window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches ) {
			show( to.slice() );
			return;
		}
		const began = performance.now();
		const step = ( now ) => {
			const t = Math.min( 1, ( now - began ) / 380 );
			const ease = t * t * ( 3 - 2 * t );
			show( from.map( ( n, i ) => n + ( to[ i ] - n ) * ease ) );
			if ( t < 1 ) {
				requestAnimationFrame( step );
			}
		};
		requestAnimationFrame( step );
	}
	document.querySelectorAll( '.views button' ).forEach( ( b ) => b.addEventListener( 'click', () => go( b.dataset.view ) ) );
	window.addEventListener( 'resize', sizeDots );

	function showCard( sh, open, sayTown ) {
		const where = [ sh.venue !== sh.title ? sh.venue : '', sayTown ? sh.city : '' ].filter( Boolean ).join( ', ' );
		const night = el( 'div', { className: 'night' } );
		if ( sh.poster ) {
			night.append( el( 'img', { className: 'poster', loading: 'lazy', alt: 'The poster for ' + sh.title,
				src: '/assets/epks/justin-holmes/2027-tour-epk/pictures/posters/' + sh.poster } ) );
		}
		if ( sh.ensemble.length ) {
			night.append( el( 'div', null, el( 'h4', { textContent: 'Who played' } ),
				el( 'ul', null, ...sh.ensemble.map( ( [ name, plays ] ) => el( 'li', null, name, plays ? el( 'span', { className: 'inst', textContent: ', ' + plays } ) : null ) ) ) ) );
		}
		if ( sh.setlist.length ) {
			night.append( el( 'div', null, el( 'h4', { textContent: 'Setlist' } ),
				el( 'ol', { className: sh.setlist.length > 9 ? 'long' : '' }, ...sh.setlist.map( ( song ) => el( 'li', { textContent: song } ) ) ) ) );
		}
		return el( 'details', { open },
			el( 'summary', null, sh.title, where ? el( 'small', { textContent: ' · ' + where } ) : null ),
			night,
			sh.block ? el( 'p', { className: 'block', textContent: 'Ethereum block ' + sh.block.toLocaleString( 'en-US' ) } ) : null );
	}

	function pick( spot ) {
		if ( picked ) {
			picked.dot.classList.remove( 'on' );
			picked.chip.classList.remove( 'on' );
		}
		picked = spot;
		// A place picked from the list that the map isn't showing: back out to the world.
		const px = x( spot.lng ), py = y( spot.lat );
		if ( px < view[ 0 ] || px > view[ 0 ] + view[ 2 ] || py < view[ 1 ] || py > view[ 1 ] + view[ 3 ] ) {
			go( 'world' );
		}
		spot.dot.classList.add( 'on' );
		spot.chip.classList.add( 'on' );
		map.append( spot.dot );                       // on top, so the one picked is seen among its neighbours
		const newest = spot.shows.slice().reverse();
		panel.replaceChildren( el( 'h3', { textContent: spot.whole } ), ...newest.map( ( sh, i ) => showCard( sh, i === 0, spot.several ) ) );
	}

	show( view );
	pick( spots.find( ( s ) => s.shows.includes( shows[ shows.length - 1 ] ) ) );
}() );
