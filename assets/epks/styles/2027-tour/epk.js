/* The 2027-tour style of press kit: one column of plain sections, a video from delivery-kid, bacon graphs to
   click into, records, and a flat map of shows. kit.js has read the kit's wiki page into window.EPK; this lays
   it out and makes it move. No library.

   The page's sections fill this style's places in order: the first heading gets the video (setting "video", a
   delivery-kid CID) and its stage's bacon graph; the second, the big bacon graph (setting "graph", a person);
   the third, the records ("record: title | link | sleeve", a line each); the fourth, the map (setting "shows",
   the file of shows); the fifth is prose; the sixth, booking, with the buttons ("email", and "contact: label |
   link" a line each). Any more are prose. What's above the first heading goes beside the picture ("hero"). */
( function () {
	'use strict';

	const $ = ( sel, root ) => ( root || document ).querySelector( sel );
	const el = ( tag, props, ...kids ) => {
		const { dataset, ...rest } = props || {};
		const node = Object.assign( document.createElement( tag ), rest );
		Object.assign( node.dataset, dataset || {} );
		kids.forEach( ( k ) => k !== null && k !== undefined && k !== false && node.append( k ) );
		return node;
	};

	/* --- The page, from the wiki ---------------------------------------------------------------------- */
	const EPK = window.EPK || { settings: {}, intro: [], sections: [], page: {} };
	const S = EPK.settings;
	const one = ( key ) => ( Array.isArray( S[ key ] ) ? S[ key ][ 0 ] : S[ key ] ) || '';
	const many = ( key ) => ( Array.isArray( S[ key ] ) ? S[ key ] : S[ key ] ? [ S[ key ] ] : [] ).map( ( line ) => line.split( '|' ).map( ( s ) => s.trim() ) );
	// A picture: a path or an address as given, or else the name of a file on the wiki.
	const picture = ( name, width ) => /^(\/|https:)/.test( name ) ? name
		: '/wiki/Special:FilePath/' + encodeURIComponent( name.replace( /^(File|Image)\s*:\s*/i, '' ).replace( / /g, '_' ) ) + ( width ? '?width=' + width : '' );
	const safeHref = ( href ) => /^(\/|https:|mailto:|#)/.test( href ) ? href : '#';
	const GATEWAY = 'https://ipfs.delivery-kid.pickipedia.xyz/ipfs/';

	const name = one( 'name' ) || EPK.page.who || '';
	const kicker = one( 'kicker' ) || 'Press kit';
	const email = one( 'email' );
	const video = /^[A-Za-z0-9]+$/.test( one( 'video' ) ) ? one( 'video' ) : '';
	document.title = name + ': ' + kicker.toLowerCase();

	const say = ( nodes, className ) => el( 'div', { className: className || 'say' }, ...nodes );
	const mail = ( quiet ) => email ? el( 'a', { className: 'btn' + ( quiet ? ' quiet' : '' ), href: 'mailto:' + email, textContent: email } ) : null;
	const frame = ( graph, size, words ) => el( 'div', { className: 'frame ' + size, dataset: { graph: '/bacon?' + graph + '&host=page' } },
		el( 'button', { type: 'button', className: 'cover' }, el( 'span', { textContent: words } ) ) );

	const PLACES = [
		function watch( sec ) {
			if ( ! video ) {
				return [ say( sec.nodes ) ];
			}
			return [
				el( 'div', { className: 'screen' },
					el( 'video', { id: 'film', playsInline: true, preload: 'none', poster: GATEWAY + video + '/poster.jpg', dataset: { hls: GATEWAY + video + '/master.m3u8' } } ),
					el( 'button', { type: 'button', id: 'film-play', ariaLabel: 'Play the video', textContent: '▶' } ) ),
				el( 'div', { className: 'watch' },
					el( 'div', { className: 'film-words' }, ...sec.nodes,
						el( 'p', { id: 'film-trouble', role: 'status', hidden: true }, 'The video won\'t play in this browser: ',
							el( 'a', { href: '/wiki/Release:' + video, textContent: 'try its own page' } ), '.' ) ),
					frame( 'm=video:' + video, 'small', 'That stage: click to explore' ) ),
			];
		},
		function graph( sec ) {
			const who = one( 'graph' );
			if ( ! who ) {
				return [ say( sec.nodes ) ];
			}
			const q = new URLSearchParams( { p: who } ).toString();
			return [ say( sec.nodes ), frame( q, 'big', 'Click to start exploring' ),
				el( 'p', { className: 'aside' }, el( 'a', { href: '/bacon?' + q, textContent: 'Open it on its own, with the music playing ↗' } ) ) ];
		},
		function listen( sec ) {
			return [ say( sec.nodes ), el( 'div', { className: 'records' }, ...many( 'record' ).map( ( [ title, link, sleeve ] ) =>
				el( 'a', { className: 'record', href: safeHref( link || '#' ) },
					sleeve ? el( 'img', { src: picture( sleeve, 480 ), alt: '', loading: 'lazy', width: 480, height: 480 } ) : null,
					el( 'b', { textContent: title } ) ) ) ) ];
		},
		function shows( sec ) {
			return [ say( sec.nodes ),
				el( 'p', { className: 'views', role: 'group', ariaLabel: 'Which part of the map' },
					...[ [ 'world', 'World' ], [ 'europe', 'Europe' ], [ 'america', 'North America' ] ].map( ( [ v, words ], i ) =>
						el( 'button', { type: 'button', dataset: { view: v }, ariaPressed: String( i === 0 ), textContent: words } ) ) ),
				el( 'div', { className: 'mapbox' },
					document.createElementNS( 'http://www.w3.org/2000/svg', 'svg' ),
					el( 'div', { className: 'zoom', role: 'group', ariaLabel: 'Zoom' },
						el( 'button', { type: 'button', className: 'zoom-in', ariaLabel: 'Zoom in', textContent: '+' } ),
						el( 'button', { type: 'button', className: 'zoom-out', ariaLabel: 'Zoom out', textContent: '−' } ) ),
					el( 'p', { className: 'hint', ariaHidden: 'true' } ) ),
				el( 'p', { id: 'places', className: 'places' } ),
				el( 'div', { id: 'place', className: 'place', ariaLive: 'polite' } ) ];
		},
		function about( sec ) {
			return [ say( sec.nodes, 'prose' ) ];
		},
		function booking( sec ) {
			return [ el( 'div', { className: 'booking' }, say( sec.nodes, 'prose' ),
				el( 'p', { className: 'reach' }, mail( false ),
					...many( 'contact' ).map( ( [ label, link ] ) => el( 'a', { className: 'btn quiet', href: safeHref( link || '#' ), textContent: label } ) ) ) ) ];
		},
	];

	const logo = one( 'logo' );
	const header = el( 'header', { className: 'top' },
		el( 'a', { className: 'name', href: '#' }, logo ? el( 'img', { src: picture( logo ), alt: '', width: 26, height: 26 } ) : null, name ),
		el( 'nav', { ariaLabel: 'This page' }, ...EPK.sections.map( ( sec ) => el( 'a', { href: '#' + sec.id, textContent: sec.heading } ) ) ) );

	const intro = EPK.intro.slice();
	const firstWords = intro.find( ( n ) => n.nodeName === 'P' );
	if ( firstWords ) {
		firstWords.classList.add( 'lede' );
	}
	const hero = el( 'section', { className: 'hero' },
		el( 'div', { className: 'hero-words' },
			el( 'p', { className: 'kicker', textContent: kicker } ),
			el( 'h1', { textContent: name } ),
			...intro,
			el( 'p', { className: 'go' }, mail( false ), video ? el( 'a', { className: 'btn quiet', href: '#' + ( EPK.sections[ 0 ] || {} ).id, textContent: 'Watch a tune' } ) : null ) ),
		one( 'hero' ) ? el( 'img', { className: 'hero-pic', src: picture( one( 'hero' ), 1600 ), alt: one( 'hero-alt' ) || name } ) : null );

	const main = el( 'main', null, hero, ...EPK.sections.map( ( sec, i ) =>
		el( 'section', { id: sec.id }, el( 'h2', { textContent: sec.heading } ), ...( PLACES[ i ] || PLACES[ 4 ] )( sec ) ) ) );
	const map0 = main.querySelector( 'svg' );
	if ( map0 ) {
		map0.id = 'map';
		map0.setAttribute( 'viewBox', '0 30 1000 385' );
		map0.setAttribute( 'role', 'group' );
		map0.setAttribute( 'aria-label', 'A map of the shows' );
	}

	const links = many( 'link' );
	const footer = el( 'footer', null,
		links.length ? el( 'p', null, ...links.flatMap( ( [ label, link ], i ) => [ i ? ' · ' : '', el( 'a', { href: safeHref( link || '#' ), textContent: label } ) ] ) ) : null,
		el( 'p', null, 'This kit lives on ', el( 'a', { href: '/wiki/Main_Page', textContent: 'PickiPedia' } ), ', beside ',
			el( 'a', { href: '/rabbithole/', textContent: 'Rabbithole' } ), ', ', el( 'a', { href: '/bacon', textContent: 'the Oracle of Bluegrass Bacon' } ),
			' and ', el( 'a', { href: '/delivery-kid', textContent: 'the deliveries' } ), '. Its words are the page ',
			el( 'a', { href: EPK.page.view, textContent: EPK.page.title } ), '.' ) );

	document.body.replaceChildren( header, main, footer );
	if ( location.hash ) {
		const to = document.getElementById( location.hash.slice( 1 ) );
		if ( to ) {
			to.scrollIntoView();
		}
	}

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

	/* --- The shows, from the kit's file of them (setting "shows"); posters beside it, in pictures/posters/. */
	const showsFile = one( 'shows' );
	const posters = showsFile.replace( /[^/]*$/, '' ) + 'pictures/posters/';
	if ( showsFile && /^\/assets\/epks\/[A-Za-z0-9/_.-]+\.js$/.test( showsFile ) && $( '#map' ) ) {
		const script = el( 'script', { src: showsFile } );
		script.onload = drawMap;
		document.head.append( script );
	}

	function drawMap() {
		/* --- The map --------------------------------------------------------------------------------------
		   Flat: x = (lng + 180) / 0.36, y = (90 - lat) / 0.36, the land's own projection (shows.js). A dot
		   is a place, not a show: shows within a quarter of a degree of each other share one, and it grows
		   with how many. Three views, since most of the dots are in Europe and North America. */
		const shows = window.EPK_SHOWS || [];
		const map = $( '#map' );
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
			map.classList.toggle( 'zoomed', name !== 'world' );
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

		/* --- Zooming and moving the map (Justin, 17 Dec 2026: "+/- in the lower-left and ctrl-scroll to zoom").
		   Ctrl (or ⌘) and the wheel zoom about the pointer, as a trackpad's pinch does, which the browser sends
		   as the same; the wheel alone still scrolls the page, and says how to zoom. Zoomed in, the map is
		   dragged with a mouse to move it; a drag isn't a click, so no dot is picked by one. The world's
		   edges hold it: nothing past them, and zoomed all the way out it is the world view again. */
		const WORLD = VIEWS.world;
		const MOST = 24;                                        // the narrowest view, in map units: a region of a country
		const clamp = ( n, lo, hi ) => Math.min( Math.max( n, lo ), Math.max( lo, hi ) );
		const unpress = () => document.querySelectorAll( '.views button' ).forEach( ( b ) => b.setAttribute( 'aria-pressed', 'false' ) );
		const zoomed = () => view[ 2 ] < WORLD[ 2 ] - 1;
		function place( x, y, w, h ) {
			show( [ clamp( x, 0, 1000 - w ), clamp( y, 0, 500 - h ), w, h ] );
			map.classList.toggle( 'zoomed', zoomed() );
		}
		function zoomAt( factor, cx, cy ) {
			const w = clamp( view[ 2 ] * factor, MOST, WORLD[ 2 ] );
			if ( w >= WORLD[ 2 ] - 1 ) {
				go( 'world' );
				map.classList.remove( 'zoomed' );
				return;
			}
			const k = w / view[ 2 ];
			unpress();
			place( cx - ( cx - view[ 0 ] ) * k, cy - ( cy - view[ 1 ] ) * k, w, view[ 3 ] * k );
		}
		const middle = () => [ view[ 0 ] + view[ 2 ] / 2, view[ 1 ] + view[ 3 ] / 2 ];
		$( '.zoom-in' ).addEventListener( 'click', () => zoomAt( 1 / 1.6, ...middle() ) );
		$( '.zoom-out' ).addEventListener( 'click', () => zoomAt( 1.6, ...middle() ) );

		function mapPoint( ev ) {
			const p = new DOMPoint( ev.clientX, ev.clientY ).matrixTransform( map.getScreenCTM().inverse() );
			return [ p.x, p.y ];
		}
		const hint = $( '.mapbox .hint' );
		hint.textContent = ( /Mac|iP(hone|ad)/.test( navigator.platform ) ? '⌘' : 'Ctrl' ) + ' + scroll to zoom';
		let hintTimer = 0;
		map.addEventListener( 'wheel', ( ev ) => {
			if ( ! ev.ctrlKey && ! ev.metaKey ) {
				hint.classList.add( 'on' );
				clearTimeout( hintTimer );
				hintTimer = setTimeout( () => hint.classList.remove( 'on' ), 1200 );
				return;
			}
			ev.preventDefault();
			const dy = ev.deltaY * ( ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 400 : 1 );
			zoomAt( Math.exp( clamp( dy, -120, 120 ) * 0.004 ), ...mapPoint( ev ) );
		}, { passive: false } );

		let drag = null;
		let dragged = false;
		map.addEventListener( 'pointerdown', ( ev ) => {
			if ( ev.pointerType !== 'mouse' || ev.button !== 0 || ! zoomed() ) {
				return;
			}
			drag = { x: ev.clientX, y: ev.clientY, from: view.slice(), id: ev.pointerId };
			dragged = false;
		} );
		map.addEventListener( 'pointermove', ( ev ) => {
			if ( ! drag || ev.pointerId !== drag.id ) {
				return;
			}
			const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
			if ( ! dragged && Math.hypot( dx, dy ) < 4 ) {
				return;
			}
			if ( ! dragged ) {
				dragged = true;
				map.setPointerCapture( ev.pointerId );
				map.classList.add( 'moving' );
				unpress();
			}
			const box = map.getBoundingClientRect();
			const per = Math.max( drag.from[ 2 ] / box.width, drag.from[ 3 ] / box.height );
			place( drag.from[ 0 ] - dx * per, drag.from[ 1 ] - dy * per, drag.from[ 2 ], drag.from[ 3 ] );
		} );
		const stop = () => {
			drag = null;
			map.classList.remove( 'moving' );
		};
		map.addEventListener( 'pointerup', stop );
		map.addEventListener( 'pointercancel', stop );
		// The click that ends a drag picks nothing.
		map.addEventListener( 'click', ( ev ) => {
			if ( dragged ) {
				ev.stopPropagation();
				dragged = false;
			}
		}, true );

		function showCard( sh, open, sayTown ) {
			const where = [ sh.venue !== sh.title ? sh.venue : '', sayTown ? sh.city : '' ].filter( Boolean ).join( ', ' );
			const night = el( 'div', { className: 'night' } );
			if ( sh.poster ) {
				night.append( el( 'img', { className: 'poster', loading: 'lazy', alt: 'The poster for ' + sh.title,
					src: posters + sh.poster } ) );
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
	}
}() );
