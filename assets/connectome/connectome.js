/*
 * The connectome's big graph, drawn (index.html). connectome-core.js says what a view holds and where each
 * thing sits; this puts it on the page, moves it when the view changes, and answers the pointer.
 *
 * Three views, and a click never leaves them (Justin, #connectome, 13 Nov 2026, 23:05Z):
 *
 *   one picker      their company around them. A click on any picker goes to that picker: the picture slides
 *                   until they're in the middle, those who were in sight and belong stay, the line the reader
 *                   came down stays lit with what it is said on it, and the rest of their company comes in.
 *   two pickers     what they share along the middle, and who both have played with between them.
 *   one piece       a click on a piece of music turns the graph inside out: the music is the circles now, and
 *                   the pickers are the lines, each named on its line, leading to what else they're on.
 *
 * The marks: a circle is whatever the view is made of (pickers: solid with a page, open without one yet, the
 * rabbit whose company you're in; or pieces: a ring with a show, a record or a track in it); a rounded pill is
 * music on a line between pickers; a square tag is a picker on a line between pieces. Gold is a Permanent
 * Release, on a line or round a circle; plain ink a Full Release; dotted what's only counted. A green rabbit
 * beside a track's name plays it in Rabbithole.
 *
 * The ways out to a wiki page are always said as that: "page ↗" by the headline, an arrow beside a name in a
 * list, a button on the sheet a finger's hold opens. A name itself goes to that picker or that piece, here.
 *
 * The web (Justin, #connectome, 14 Nov 2026): round one picker, or one piece, the lines among those around them
 * are drawn too where the frame has room, thin and behind the rest: who of the company have played with each
 * other, which of the pieces share pickers. Without room they wait for a pointer or a finger on one of them.
 *
 * A step further (Justin, #connectome, 14 Nov 2026, 02:18Z): with more room still, each of a picker's company has
 * their own way on drawn straight out from them, directly away from the picker in the middle, to a couple of
 * pickers they have played with and the one in the middle hasn't, one of them named. A click on one goes to them,
 * and the way there stays drawn.
 *
 * what() says what any mark stands for and the ways on from it; a pointer gets that as a note and a click, a
 * finger as a tap that goes and, held still, a sheet of buttons. A thing that is in two views running keeps its place or slides to its new one,
 * whatever its shape in each: a pill that becomes a circle grows from where the pill was.
 *
 * Every string from graph.json reaches the page as text, never as markup.
 */
import * as K from './connectome-core.js';

const NS = 'http://www.w3.org/2000/svg';
const HOME = /(^|\.)pickipedia\.xyz$/.test( location.hostname ) ? '' : 'https://pickipedia.xyz';
const ICON = HOME + '/index.php?title=Special:Redirect/file/Instrument-icon-';
const FACE = HOME + '/index.php?title=Special:Redirect/file/';       // a picker's own picture, by its file's name on the wiki
/*
 * How big the graph's words are written beside its marks. Justin, #connectome, 20 Nov 2026, 02:42Z: "on desktop at
 * least, text needs to be about 25% bigger per graph-zoom-level than it current is. It's difficult to get robust
 * readable names and also a vibrant graph in the same view." So at every step of zoom a name, a pill's words and a
 * tag's are a quarter bigger than the circles and lines were drawn for, and a view holds what it held. T is that,
 * set with the frame (frame()): 1 on a finger's screen, in the dock and in the walk, which keep their own sizes.
 * FONT says each kind of word at T, for measuring; the stylesheet writes them at --t, which frame() sets alike.
 * tx( n ): a length that is a word's (its height, the room a name may take) at T. down( px ): how much lower a
 * word of px sits under its mark, so that its top stays where it was.
 */
const TEXT = 1.25;
let T = 1;
const SERIF = 'Georgia, "Times New Roman", serif', SANS = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const KINDS = { named: [ '700', 14, SERIF ], subject: [ '700', 17, SERIF ], far: [ '400', 13, SERIF ], bead: [ '400', 11, SERIF ],
	pill: [ '600', 12.5, SANS ], tag: [ '700', 12.5, SERIF ], piece: [ '600', 13, SANS ], own: [ '600', 17, SANS ], sub: [ '400', 11.5, SANS ],
	road: [ 'italic 400', 12, SERIF ], inst: [ '400', 12, SERIF ] };
const FONT = {};
Object.keys( KINDS ).forEach( ( k ) => Object.defineProperty( FONT, k, { get: () => `${ KINDS[ k ][ 0 ] } ${ +( KINDS[ k ][ 1 ] * T ).toFixed( 3 ) }px ${ KINDS[ k ][ 2 ] }` } ) );
const tx = ( n ) => Math.round( n * T * 10 ) / 10;
const down = ( px ) => Math.round( ( T - 1 ) * 0.74 * px );
const still = window.matchMedia && window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches;
const FAINT = 0.22;              // between two pickers, a route through someone not named: behind the rest, still there
const STRAIGHT = { x: 0, y: 0 };
const coarse = window.matchMedia && window.matchMedia( '(pointer: coarse)' ).matches;   // a finger: bigger beads, further apart
const narrow = () => window.matchMedia( '(max-width: 760px)' ).matches;                 // the list is under the graph

const $ = ( id ) => document.getElementById( id );
const svg = $( 'g' ), stage = $( 'stage' ), tip = $( 'tip' ), sheet = $( 'sheet' );

let G = null;
let RAW = null;                   // graph.json as shown: what a kept graph is cut from
let WHOLE = null;                 // graph.json as read, all of it (showAll)
let PART = null;                  // and the part of it shown first (K.shownPart)
let ALL = false;                  // is all of it shown, or only what is shown first (K.shownPart)?
let ASKED = false;                // has the reader asked for all of it: the box, an address, what the browser remembers
let RESORT = null;                // what the part shown first can't show (K.resortInfo): when a view is a last resort
let KEPT = null;                  // a kept graph in sight: { id, doc, kept, live, since, edited } (keptSay, below)
// The view: { a } one picker and their company; { a, b } two pickers and what's between; { m } one piece of music
// and where its pickers lead. With it, what the reader came by, so it stays in sight: keep (pickers, or pieces),
// hand (the pickers a piece was reached by), by (the piece a picker was reached by).
let view = null;
let sel = { picker: null };
let scene = null;
let was = new Map();             // where each thing in sight is, by what it stands for, as the view changes
let homes = null;                // where each stood round the middle when this view first seated them (seatHome); null: a new view
let fingers = false;             // the last pointer down was a finger or a pen: nothing hovers, so a touch asks before it acts
let held = null;                 // the mark whose sheet is open
let heldAs = null;               // and which it is: its kind of mark, and its link (or its name), for a graph drawn again under it (sheetStays)
const alone = window.parent === window;   // a page of its own, not the graph over a wiki page: its steps are the browser's too
// Inside Rabbithole, as its "Your rabbithole" (Justin, #connectome, 15 Nov 2026): the player says what has been on,
// and the graph asks it to play, to open a page in its pane, to open the drawer. MINI: the few steps the dock has
// room for, until the drawer opens.
const HOST = new URLSearchParams( location.search ).get( 'host' ) === 'rabbithole' && !alone ? 'rabbithole' : '';
// One shell (Justin, #connectome, 19 Nov 2026: "I want to be sure that we don't have parallel logical paths
// happening ... precisely the same application state"; 20:45Z: "build one shell in place of the dock"). /bacon is
// Rabbithole's own app, with this page as the graph in its pane (shell=1) whether the reader came by /bacon or by
// the player. There the shell keeps the one history: a step here is said to it (`at`), it puts the step in the
// browser's history and the address, and Back and Forward come here as its word (`step`). The search bar and the
// way come show while the reader steers (the shell's traverse mode off), and stand aside while the music does.
const SHELL = HOST && new URLSearchParams( location.search ).get( 'shell' ) === '1';
let steering = SHELL && new URLSearchParams( location.search ).get( 'steer' ) === '1';
// One bar (Justin, #connectome, 21 Nov 2026, 01:56Z: "integrate the top bar of rabbithole with the top bar of
// /bacon/ ... Let's get all that stuff on one unified top bar"). A shell that has the link, the FAQ and the way to
// PickiPedia on its own bar says so in the frame's address (bar=1), and this page puts its own bar away for good;
// the shell's buttons then ask for the two that are this page's work ({ rabbithole: 'bar', act: 'share' | 'faq' }).
// A shell that doesn't say so (Rabbithole as it was before) leaves this page its bar.
const BARLESS = SHELL && new URLSearchParams( location.search ).get( 'bar' ) === '1';
// Come to by a link that asks to play (play=1), the shell asks for it to play on arrival (autoplay=1; tellArrival).
const ARRIVING = SHELL && new URLSearchParams( location.search ).get( 'autoplay' ) === '1';
let freshStep = false;            // the shell opened a graph as a step of its own: this view gets a number of its own
let MINI = new URLSearchParams( location.search ).get( 'walk' ) === 'mini';
const trail = [];
// Each step as it was drawn, so that going back brings it back as it was (Justin, #connectome, 19 Nov 2026: "back
// to the previous state entirely, with the same related pickers in the same positions"). A view is laid out from
// where things were in the view before it, so the same address reached another way draws differently; what was
// drawn is kept, and Back, Forward and a step of the strip put it back.
const drawn = new WeakMap();      // a view -> { scene, fit, box, S, sel }: as it was last drawn, and the frame it was drawn for
const steps = new Map();          // one of the browser's entries, by its number -> { view, trail, g }
const SESSION = Math.random().toString( 36 ).slice( 2 );   // this load of the page: its numbers mean nothing to another
let stepAt = 0, stepSeq = 0;      // the number of the entry in sight, and the last number given out
let asDrawn = null;               // for one show(): what to draw the view as, a view brought back
let GAME = null;                 // the challenge in play: { to, from, par, jumps, path, done, won } (challenge(), below)
const SIX = 6;                   // the jumps a challenge is won in, at most (Justin, #connectome, 19 Nov 2026)

/* ------------------------------------------------------------------------------------------------------------
 * Small tools
 * --------------------------------------------------------------------------------------------------------- */

function s( name, attrs, ...kids ) {
	const e = document.createElementNS( NS, name );
	for ( const k in attrs || {} ) {
		if ( attrs[ k ] !== null && attrs[ k ] !== undefined && attrs[ k ] !== false ) {
			e.setAttribute( k, attrs[ k ] );
		}
	}
	kids.forEach( ( c ) => e.appendChild( typeof c === 'string' ? document.createTextNode( c ) : c ) );
	return e;
}

function h( tag, props, ...kids ) {
	const e = document.createElement( tag );
	for ( const k in props || {} ) {
		const v = props[ k ];
		if ( v === null || v === undefined || v === false ) {
			continue;
		}
		if ( k === 'class' ) {
			e.className = v;
		} else if ( k.slice( 0, 2 ) === 'on' ) {
			e.addEventListener( k.slice( 2 ), v );
		} else {
			e.setAttribute( k, v );
		}
	}
	kids.flat( Infinity ).forEach( ( c ) => {
		if ( c !== null && c !== undefined && c !== false ) {
			e.appendChild( typeof c === 'string' ? document.createTextNode( c ) : c );
		}
	} );
	return e;
}

const pen = document.createElement( 'canvas' ).getContext( '2d' );
function wide( text, font ) {
	pen.font = font;
	return pen.measureText( text ).width;
}

/**
 * How wide the first letters of a name are as the browser drew them, `label` being those letters: where something
 * stands beside a name already drawn (the play chip by the middle's name). The hidden canvas's guess is in the font
 * asked for, and a browser may draw another (re, #connectome, 18 Dec 2026, 00:49Z); it is the answer only where
 * nothing is drawn yet to measure (a frame out of sight).
 */
function drawnWide( text, label, font ) {
	try {
		const w = label ? text.getSubStringLength( 0, label.length ) : 0;
		if ( w > 0 ) {
			return w;
		}
	} catch ( e ) {
		// more letters asked for than it holds, or nothing laid out: the guess
	}
	return wide( label, font );
}

/*
 * A name where the whole of it won't go (Justin, #connectome, 4 Dec 2026, 02:54Z: "Let's make the allowed length of
 * names before truncation longer ... Also, if truncation is needed, let's have a system for determining short names,
 * defined on the picker's page on the wiki. For example, instead of mine shortening to 'Justin Myles H...' - let's
 * shorten it to 'Justin Holmes', and then 'JM Holmes', and then 'JMH'."). A name is written whole up to NAME_MOST
 * letters (it was 26). Where that is wider than its room, the longest of the short names its page gives that fits
 * (graph.json people[4], from MusicianInfo's short_names; SHORT, filled by raise()); only where there is none, or
 * none fits, is a name cut with "…": the shortest there is, cut. Nothing here makes a short name up.
 */
const NAME_MOST = 34;
let SHORT = new Map();           // a picker's name -> the shorter names their page gives, widest first
/** What a name may be written as, the whole of it first. */
function saidAs( name ) {
	return [ K.clip( name, NAME_MOST ) ].concat( SHORT.get( name ) || [] );
}
/** A name, as much of it as fits in `room` pixels. */
function cut( name, font, room ) {
	const all = saidAs( name ), fits = all.find( ( n ) => wide( n, font ) <= room );
	if ( fits !== undefined ) {
		return fits;
	}
	const least = all[ all.length - 1 ];
	let label = least;
	for ( let n = label.length - 1; wide( label, font ) > room && n > 4; n-- ) {
		label = K.clip( least, n );
	}
	return label;
}

/**
 * A name on two lines, where one line won't hold it and the line under it is free (Justin, #connectome, 6 Dec 2026,
 * 20:10Z: "there are some situations where a person's name is truncated, but there is room underneath to just have
 * their name a a second line"). Broken at a space, the break that leaves the narrower pair, each line within `room`:
 * { a, b, w } (w the wider line's width), or null where no break fits. Asked only after cut() has had to write "…":
 * the whole name on one line comes first, then a short name its page gives, then this, and the cut name last. The
 * scene that asks is the one that knows the line under is free.
 */
const NAME_LH = { subject: 20, named: 16 };
function twoLines( name, font, room ) {
	const ws = K.clip( name, 2 * NAME_MOST ).split( ' ' );
	let best = null;
	for ( let i = 1; i < ws.length; i++ ) {
		const a = ws.slice( 0, i ).join( ' ' ), b = ws.slice( i ).join( ' ' ), w = Math.max( wide( a, font ), wide( b, font ) );
		if ( w <= room && ( !best || w < best.w ) ) {
			best = { a, b, w };
		}
	}
	return best;
}

/** A name centred on x, kept between lo and hi: what to write, and how far off centre to write it. */
function fitName( name, x, lo, hi, font ) {
	const label = cut( name, font, hi - lo );
	return { label, dx: Math.round( K.nudge( x, wide( label, font ) / 2, lo, hi ) ) };
}

/**
 * A name by a place on the oval: centred on it, or leaning outward as far as the place says (K.ego: the web's
 * lines leave a picker along the oval and inward, never outward), and kept in the frame.
 */
function nameAt( name, pos, W, font ) {
	const lean = ( pos.lean || 0 ) * ( wide( K.clip( name, NAME_MOST ), font ) / 2 + 3 );
	const fit = fitName( name, pos.x + lean, 4, W - 4, font );
	return { label: fit.label, dx: Math.round( lean ) + fit.dx };
}

/**
 * A picker's name, with what they play on a line of its own under it (Justin, #connectome, 23 Nov 2026, 19:02Z: "let's
 * put their instrument underneath (ie, have a line-break)"). `role` as a cut's page says it ("guitar; six-whistle"):
 * all of it where that fits the frame, the first where only that does, else nothing. { label, dx, inst }: the name as
 * nameAt has it, placed so the wider of the two lines stays in the frame; inst the second line's words ('' for none).
 */
function playsAs( name, role, pos, W, font ) {
	const nm = nameAt( name, pos, W, font );
	const all = String( role || '' ).split( ';' ).map( ( r ) => r.trim() ).filter( Boolean );
	for ( const inst of all.length ? [ all.join( ', ' ), all[ 0 ] ] : [] ) {
		const half = Math.max( wide( nm.label, font ), wide( inst, FONT.inst ) ) / 2;
		if ( inst.length <= 40 && 2 * half <= W - 8 ) {
			const lean = ( pos.lean || 0 ) * ( half + 3 );
			return { label: nm.label, dx: Math.round( lean ) + Math.round( K.nudge( pos.x + lean, half, 4, W - 4 ) ), inst };
		}
	}
	return Object.assign( nm, { inst: '' } );
}

/** A name's second line, what they play: set, changed or taken away, the name moved to keep both clear of its mark. */
const INST_LH = 15;
function instLine( text, inst ) {
	let span = text.querySelector( 'tspan.inst' );
	// (rise: a name of two lines beside its mark sits half a line up, the pair level with the mark, whatever is under it)
	const y = ( parseFloat( text.dataset.y ) || 0 ) - tx( parseFloat( text.dataset.rise ) || 0 ), up = parseFloat( text.dataset.up ) || 0;
	if ( !inst ) {
		if ( span ) {
			span.remove();
		}
		text.setAttribute( 'y', y );
		return;
	}
	if ( !span ) {
		span = s( 'tspan', { class: 'inst' } );
		text.appendChild( span );
	}
	span.setAttribute( 'x', text.getAttribute( 'x' ) || 0 );
	span.setAttribute( 'dy', tx( INST_LH ) );
	if ( span.textContent !== inst ) {
		span.textContent = inst;
	}
	text.setAttribute( 'y', y - tx( up ) );
}

/** Where a name is, in the frame: `half` its width either side of its middle, from `top` to `bottom` off its place. */
function nameBox( pos, dx, half, top, bottom ) {
	return { x1: pos.x + dx - half, x2: pos.x + dx + half, y1: pos.y + top, y2: pos.y + bottom };
}

function pageUrl( title ) {
	return HOME + '/wiki/' + encodeURIComponent( title.replace( / /g, '_' ) ).replace( /%2F/g, '/' ).replace( /%3A/g, ':' );
}

function wikiUrl( path ) {
	return path && path[ 0 ] === '/' ? HOME + path : path;
}

const P = ( id ) => G.people[ id ];
const first = ( id ) => P( id ).name;
const instOf = ( id ) => P( id ).inst ? ' · ' + P( id ).inst : '';
const lineKey = ( u, v ) => 'l' + Math.min( u, v ) + '-' + Math.max( u, v );
const M = ( id ) => G.pieces[ id ];
const threadKey = ( x, y ) => 't' + Math.min( x, y ) + '-' + Math.max( x, y );

/** A few names, and how many more. */
function listNames( ids ) {
	return ids.slice( 0, 3 ).map( first ).join( ', ' ) + ( ids.length > 3 ? ` and ${ ids.length - 3 } more` : '' );
}

/** A view's address: what the bar shows, and what a link to somewhere in the graph points at. */
function address( v ) {
	const raw = rawAddress( v );
	if ( ! HOST ) {
		return raw;
	}
	// Inside Rabbithole, every step carries who it is, so a frame that reloads on an address comes back
	// hosted (a pushed step lives in the browser's history, and a reload can land on any of them).
	const q = new URLSearchParams( raw.slice( 1 ) );
	q.set( 'host', HOST );
	if ( SHELL ) {
		q.set( 'shell', '1' );
		if ( BARLESS ) {
			q.set( 'bar', '1' );
		}
	}
	return '?' + q;
}

/**
 * A view's address as a link has it, for a reader to follow, copy or open in a tab of its own (Justin, #connectome, 29
 * Dec 2026, 04:37Z: "I can't right-click on anything to copy its link or open it in a new tab"). `address` says who
 * hosts the frame, and in a tab of its own that is the graph with no player round it: never what a link is to say. The
 * lens stays on, as it does for a click (go).
 */
function linkTo( v ) {
	return HOME + ( /^\/bacon(\/|$)/.test( location.pathname ) ? '/bacon' : location.pathname ) + K.shortLink( rawAddress( v.lens === undefined ? Object.assign( {}, v, { lens: K.lens() } ) : v ) );
}

/** A song's own link: Rabbithole, playing it. */
const songLink = ( cid ) => HOME + '/rabbithole/?track=' + encodeURIComponent( K.shortCid( cid ) ).replace( /%2F/g, '/' );

/** This page's address as the shell's own: without what says it is hosted. */
function shellAddress() {
	const q = new URLSearchParams( location.search );
	[ 'host', 'shell', 'steer', 'bar', 'autoplay' ].forEach( ( k ) => q.delete( k ) );
	const query = q.toString();
	return location.pathname + ( query ? '?' + query : '' );
}

/** In the shell: where the graph is now, for its address and its history; `step`, one the reader took. */
function tellAt( step ) {
	if ( SHELL ) {
		tell( { at: shellAddress(), step: !!step, n: stepAt, s: SESSION, title: document.title } );
	}
}

function rawAddress( v ) {
	// the middle's card: asked for by a click on the middle; a soloist's view (playing) has it unless it was put away
	const card = v.way || v.walk ? '' : ( cardFirst( v ) ? ( v.card === false ? '&card=0' : '' ) : ( v.card ? '&card=1' : '' ) );
	return rawAddress0( v ) + card + ( v.lens ? '&lens=' + v.lens : '' ) + ( UP && turnable( v ) ? '&up=1' : '' ) +
		( pairView( v ) && LONGER !== null ? '&longer=' + LONGER : '' ) + ( ( pairView( v ) || ( v && v.x ) ) && !HOPS ? '&hops=0' : '' ) + ( KEPT ? '' : ( ASKED ? '&defective=1' : ( allKept() ? '&defective=0' : '' ) ) );    // what the reader asked to be shown, where it isn't what a browser shows as it comes
}

/*
 * Top to bottom (Justin, #connectome, 3 Dec 2026, 23:14Z: "I'd like to be able to change the orientation of the
 * relationship graphs, from left-right to top-bottom"). A relationship graph is two pickers and what is between
 * them, or several such ways (complexScene). The box "top to bottom" stands by the key on those views; a browser
 * remembers it, and an address that was made with it on says so (&up=1), so a link opens as it was drawn.
 */
const UP_KEY = 'bacon-upright';
let UP = ( () => {
	try {
		return new URLSearchParams( location.search ).get( 'up' ) === '1' || window.localStorage.getItem( UP_KEY ) === '1';
	} catch ( e ) {
		return false;
	}
} )();
const turnable = ( v ) => !!v && !v.walk && !v.way && ( !!v.x || ( v.b !== undefined && v.a !== undefined ) || twoView( v ) );

/*
 * How much of what is between two pickers is drawn (Justin, #connectome, 18 Dec 2026, 17:59Z, of a picture of Skyler
 * Golden and Béla Fleck made when they were three hops apart: the way by Kyle Tuttle and Sam Bush down the line, the
 * way by Maddie Denton and Sierra Hull to its left, a rainbow by each hop to its right: "I can't seem to recreate it
 * now. The 'leap frogs' on the left don't seem to appear at all. If I just make one between Sky and Bela, it shows
 * on the single line of their connection through Sam Grisman. I'd like to have the option of showing more detail,
 * even when there's a single trunk connecting two pickers. If two pickers have a single one-hop, I don't want to
 * only see that (at least not most of the time), I also want to see the 2-hops and 3-hops (and also the hops between
 * those). The different lenghts of hops on the left and right side of the pasted graph are part of what make it
 * interesting - showing the shorter vs longer relations. Think of what tuning knobs and controls we can put in
 * options to make these details available"). The two had come to be two hops apart, by one picker; and top to
 * bottom, two that near were a bare line with a bead beside it.
 *
 * Two knobs, in the options; the browser keeps each, and an address made with one set other than as it comes says
 * so, as top to bottom does:
 *
 *   longer ways (LONGER; &longer=0, 1 or 2): the ways across that are longer than the shortest, each by pickers of
 *     its own and with no shortcut inside it (K.routes' `more`, K.stretches). As it comes (null) they stand where
 *     the shorter are few: beside fewer than three shortest ways between two with nothing of their own together,
 *     and in the rows nobody nearer has taken between two a hop or two apart. 0: never. 1, 2: always, up to that
 *     many hops longer, a way of each length before a second of any.
 *   a rainbow over each hop (HOPS; &hops=0 is without): round each hop of the way down the middle, the pickers
 *     tied to both its ends (hopLenses, uprightWay).
 *
 * And two who share nothing themselves, with no more than TRUNK_MOST tied to both, are drawn top to bottom as two
 * far apart are (uprightPair): the loudest way down the line, what its hops are said on them, a rainbow by each,
 * the other ways to the left.
 */
const LONGER_KEY = 'bacon-longer-ways', HOPS_KEY = 'bacon-hop-rainbows', TRUNK_MOST = 3;
const remembered = ( key ) => {
	try {
		return window.localStorage.getItem( key );
	} catch ( e ) {
		return null;
	}
};
let LONGER = ( () => {
	const asked = new URLSearchParams( location.search ).get( 'longer' ), said = asked !== null ? asked : remembered( LONGER_KEY );
	return /^[012]$/.test( said || '' ) ? Number( said ) : null;
} )();
let HOPS = ( () => {
	const asked = new URLSearchParams( location.search ).get( 'hops' );
	return asked === '0' ? false : ( asked === '1' ? true : remembered( HOPS_KEY ) !== '0' );
} )();
/** What K.routes is asked for by way of longer ways (its `more`); null for none. */
const longerAsk = () => ( LONGER === 0 ? null : { longer: LONGER === null ? 2 : LONGER, sure: LONGER !== null } );
/** A view of two pickers and what is between them: where the longer ways are. */
const pairView = ( v ) => !!v && !v.walk && !v.way && !v.x && v.a !== undefined && v.b !== undefined;

function rawAddress0( v ) {
	if ( v.x ) {
		return '?' + new URLSearchParams( Object.assign( { x: v.x.map( ( t ) => t.map( ( id ) => ( id === null ? '' : first( id ) ) ).join( '~' ) ).join( ';' ) },
			v.turn ? { turn: v.turn } : null ) );                        // which turn of the others round its hops (othersButton)
	}
	if ( v.way ) {
		return '?' + new URLSearchParams( { p: first( GAME.to ) } );           // the way found ends where it ended
	}
	if ( v.walk ) {
		return '?' + new URLSearchParams( Object.assign( { walk: MINI ? 'mini' : '' }, HOST ? { host: HOST } : null, WHOSE ? { whose: '1' } : null ) );
	}
	if ( v.pg !== undefined ) {
		if ( v.band ) {                                              // a band in the middle (bandScene), by its name as an address says it, and which lineup
			const bd = K.bandPage( G, v.pg ), said = bd ? K.lineupSaid( G, bd, v.era ) : '';
			return '?' + new URLSearchParams( Object.assign( { band: bd ? K.bandSlug( bd.name ) : v.pg }, said ? { lineup: said } : null ) );
		}
		return '?' + new URLSearchParams( { page: v.pg } );           // a page
	}
	if ( v.playing !== undefined ) {
		return '?' + new URLSearchParams( { p: first( v.a ), playing: v.playing } );
	}
	if ( v.cut !== undefined ) {
		return '?' + new URLSearchParams( v.s !== undefined ? { s: v.s, cut: v.cut } : { cut: v.cut } );
	}
	if ( v.s !== undefined ) {
		return '?' + new URLSearchParams( { s: v.s } );
	}
	if ( v.m !== undefined ) {
		const pc = M( v.m ), two = v.mb !== undefined ? M( v.mb ) : null;   // two: the other of two pieces (twoScene)
		return '?' + new URLSearchParams( Object.assign( { m: G.music[ pc.m ].key }, pc.song ? { s: pc.song } : null,
			two ? { m2: G.music[ two.m ].key } : null, two && two.song ? { s2: two.song } : null, two && v.turn ? { turn: v.turn } : null,
			!two && v.hold ? { hold: v.hold } : null, !two && v.venue ? { venue: 1 } : null ) );
	}
	if ( v.b === undefined ) {
		const q = { p: first( v.a ) };
		if ( ( v.keep || [] ).length ) {
			q.keep = v.keep.map( ( x ) => first( x ) ).join( ',' );
		}
		const by = v.by !== undefined && v.by !== null ? M( v.by ) : null;   // the piece come by: a show, a record, or one track of a record
		if ( by ) {
			q.by = G.music[ by.m ].key;                                   // (a track's number is not a record's: read as one, this threw, and the address stayed behind)
			if ( by.song ) {
				q.on = by.song;
			}
		}
		if ( v.via !== undefined && v.via !== null ) {
			q.via = v.via;
		}
		if ( v.turn ) {
			q.turn = v.turn;
		}
		return '?' + new URLSearchParams( q );
	}
	// the two, and the record whose tracks the reader asked to see spread out between them (its "+n")
	// (a band at an end by its name: its picker nearest the other end is worked out again from it, in the graph of the day)
	const ends = v.bands || [];
	return '?' + new URLSearchParams( Object.assign( { a: ends[ 0 ] || first( v.a ), b: ends[ 1 ] || first( v.b ) }, v.rec !== undefined && G.music[ v.rec ] ? { rec: G.music[ v.rec ].key } : null,
		v.turn ? { turn: v.turn } : null ) );                        // another turn of those between them (othersButton)
}

/** The view an address asks for; null when it names nothing the graph knows. (?from= and ?to= are read as a and b.) */
function parse( q ) {
	const v = parse0( q );
	if ( v && q.get( 'card' ) === '1' && cardable( v ) ) {
		v.card = true;
	} else if ( v && q.get( 'card' ) === '0' && cardFirst( v ) ) {
		v.card = false;
	}
	if ( v ) {
		v.lens = Object.prototype.hasOwnProperty.call( K.LENSES, q.get( 'lens' ) || '' ) ? q.get( 'lens' ) : null;
	}
	return v;
}

/** A view with one thing in its middle that has a card: a picker's own, a song's cut, a piece of music. */
// A show has a card too (Justin, #connectome, 22 Nov 2026, 21:55Z: "Let's have a card for the shows too, like we do
// with pickers"); and so has a record or a track, which said where it came from nowhere a pointer could reach (29 Nov
// 2026, 19:25Z: "'Life Goes On' for example - one can hover to get some metadata, but clicking doesn't give a card").
/** Two pieces of music and what is between them (twoScene): { m, mb }. Neither is the middle: no card, and a show among them is an end like any other. */
const twoView = ( v ) => !!v && v.m !== undefined && v.mb !== undefined && !!M( v.m ) && !!M( v.mb );
const showView = ( v ) => v.m !== undefined && v.mb === undefined && !!M( v.m ) && M( v.m ).kind === 'show';
/** A record in the middle, or a track of one, drawn as a show is: everybody on it round it, each on a braid (showScene; Justin, #connectome, 28 Dec 2026, 21:06Z). */
const recordView = ( v ) => v.m !== undefined && v.mb === undefined && !!M( v.m ) && M( v.m ).kind !== 'show' && !K.isEra( G.music[ M( v.m ).m ] );
/** What the middle is called, where a line or a mark says somebody is on it. */
const recordSays = () => 'this ' + ( M( view.m ).kind === 'track' ? 'track' : 'record' );
const pieceView = ( v ) => v.m !== undefined && !!M( v.m );
/** A band's own graph (bandScene), and what of theirs there is to hear (bandHear): { band, shows, records }; null for any other view, or a band with nothing. */
const bandView = ( v ) => ( v && v.band && v.pg !== undefined && v.pg !== '' ? bandHear( v.pg ) : null );
const cardable = ( v ) => !!bandView( v ) || !!v && !v.walk && !v.way && !v.x && v.pg === undefined && ( v.m === undefined || pieceView( v ) ) && v.b === undefined && v.mb === undefined &&
	( v.cut !== undefined || v.a !== undefined || v.m !== undefined );
/** Is the middle's card out? Asked for; or the view is a soloist's, the music's own, and nobody put it away. */
// Out from the start: the soloist's, while the music steers; and a piece's that has a picture of its own, so the picture
// is seen (Justin, #connectome, 26 Nov 2026: "if there's a photo of the show, it makes sense to show that").
// And a band's with music to hear, where there is room for it beside the graph (Justin, #connectome, 23 Dec 2026, 05:14Z:
// "If you're on the vector of a band, and they have playable shows, that needs to be really obvious").
const cardFirst = ( v ) => v.playing !== undefined || ( pieceView( v ) && !!G.music[ M( v.m ).m ].art ) ||
	( !!bandView( v ) && K.cardColumn( stage.clientWidth, stage.clientHeight ) > 0 );
const cardOn = ( v ) => cardable( v ) && ( v.hold || v.venue || cardFirst( v ) ? v.card !== false : !!v.card );
/**
 * A picker's card as a column down the right of the drawing, the graph beside it (K.cardColumn): how wide it is on
 * the page, or 0 where the card keeps to the corner: a song's card, a piece's, a frame too narrow or too low, the
 * walk's dock, a picture. Asked of the stage, not of the drawing, which the column narrows.
 */
const colOf = ( v ) => ( cardOn( v ) && !MINI && !PIC && ( v.a !== undefined || !!bandView( v ) ) && !pieceView( v ) && !( v.cut !== undefined && v.playing === undefined )
	? K.cardColumn( stage.clientWidth, stage.clientHeight ) : 0 );
/** Out, or away again: a step of its own, so Back puts it as it was. */
const cardTurn = () => go( Object.assign( {}, view, { card: cardOn( view ) ? ( cardFirst( view ) ? false : undefined ) : true } ) );

/**
 * The relationships an address names (complexScene): "A~V~B;C~~D", each a start, who the way goes by, and an end.
 * One whose start the graph doesn't know is left out; a middle or an end it doesn't know is as if not named.
 */
function xRead( text ) {
	return String( text || '' ).split( ';' ).map( ( t ) => {
		const ids = t.split( '~' ).map( ( n ) => ( n.trim() ? K.find( G, n.trim() ) : null ) );
		return xTidy( [ ids[ 0 ], ids[ 1 ], ids[ 2 ] ] );
	} ).filter( Boolean ).slice( 0, 12 );
}
/** One relationship as K.byWay reads it: an end that is the start, or a middle that is either, says nothing; a middle with no end is the end. null with no start. */
function xTidy( [ a, via, b ] ) {
	const id = ( x ) => ( x === null || x === undefined ? null : x );
	if ( id( a ) === null ) {
		return null;
	}
	const end = id( b ) === a ? null : id( b ), mid = id( via ) === a || id( via ) === end ? null : id( via );
	return end === null ? [ a, null, mid ] : [ a, mid, end ];         // with no end, the way goes as far as the one in the middle: they are its end
}
const xKey = ( v ) => ( v && v.x ? JSON.stringify( v.x ) : '' );
const xName = ( t ) => t.filter( ( id ) => id !== null ).map( first ).join( ' → ' );

/**
 * A lineup (K.isEra) as a view: its band's graph, that lineup round it (bandScene); null for anything else. A lineup's
 * own graph was the piece's (pieceScene): the lineup in the middle and one show beside it, its members folded into a
 * pill (Justin, #connectome, 17 Dec 2026, 19:33Z: "The graph itself is incoherent - I think that the nodes need to be
 * the members"). The newest is the band's own graph's, and is said as nothing.
 */
function asBand( v ) {
	if ( !v || v.m === undefined || v.mb !== undefined || !M( v.m ) ) {
		return null;
	}
	const mi = M( v.m ).m, bd = K.isEra( G.music[ mi ] ) ? K.bandPage( G, G.music[ mi ].artist ) : null;
	return bd ? Object.assign( { pg: bd.name, band: true }, newestEra( bd ) === mi ? null : { era: mi } ) : null;
}

/** A band's newest lineup (its music), or undefined where its page has none. */
function newestEra( bd ) {
	const eras = ( bd.eras || [] ).filter( ( e ) => !!G.music[ e ] );
	return eras.length ? eras[ eras.length - 1 ] : undefined;
}

function parse0( q ) {
	if ( q.has( 'x' ) ) {
		const x = xRead( q.get( 'x' ) ), turn = parseInt( q.get( 'turn' ) || '', 10 );
		return x.length ? Object.assign( { a: x[ 0 ][ 0 ], x }, turn > 0 ? { turn } : null ) : null;
	}
	if ( q.has( 'walk' ) ) {
		return { walk: true };                                       // your rabbithole: the songs heard in Rabbithole, and who was followed
	}
	// A band in the middle of its own graph (bandScene): its page's name, or one it is billed as. A page's graph by
	// another road: what is round it is the band's own, and being in it is no tie beyond its eras'.
	const bd = q.get( 'band' ) ? K.bandPage( G, q.get( 'band' ) ) : null;
	if ( bd && ( bd.eras.length || bd.stints.length ) ) {
		const era = K.lineupOf( G, bd, q.get( 'lineup' ) );           // one of its lineups; the newest where none is named
		return Object.assign( { pg: bd.name, band: true }, era !== undefined && era !== newestEra( bd ) ? { era } : null );
	}
	const pg = q.get( 'page' );                                  // a page's own graph: the pickers it links ({{Bacon graph of this page}})
	if ( pg && G.pages && G.pages[ pg ] ) {
		return { pg };
	}
	const m = q.get( 'm' ) ? K.findPiece( G, q.get( 'm' ), q.get( 's' ) ) : null;
	if ( m !== null && m !== undefined && !q.get( 'm2' ) && asBand( { m } ) ) {
		return asBand( { m } );                                      // a lineup's address of before: its band's graph, that lineup round it
	}
	if ( m !== null ) {
		// two pieces, and what is between them (twoScene): the second by its own key, and its song where it is a track
		const mb = q.get( 'm2' ) ? K.findPiece( G, q.get( 'm2' ), q.get( 's2' ) ) : null, round = parseInt( q.get( 'turn' ) || '', 10 );
		// who holds one of a show's stones, their card out (holderCard)
		const hold = String( q.get( 'hold' ) || '' ).toLowerCase(), held = hold && K.holdersOf( G, m ).some( ( x ) => x.holder === hold );
		return mb !== null && mb !== undefined && mb !== m ? Object.assign( { m, mb }, round > 0 ? { turn: round } : null ) :
			Object.assign( { m }, held ? { hold } : null, !held && q.get( 'venue' ) && M( m ) && G.music[ M( m ).m ].venue ? { venue: true } : null );   // or where it was, its card out (venueCard)
	}
	// Rabbithole's traverse (Justin, #connectome, 18 Nov 2026): a picker taking a solo, the song on now beside them.
	// A soloist the graph doesn't know (a name it has under another, a guest): the song stays, in its own view.
	const playing = K.cutFrom( G.songcast, q.get( 'playing' ) );     // whole, or as a link says it short (K.cutFrom)
	if ( playing && G.songcast && G.songcast[ playing ] ) {
		const p = K.find( G, q.get( 'p' ) || q.get( 'a' ) );
		return p !== null ? { a: p, playing } : { s: G.songcast[ playing ].song, cut: playing };
	}
	const s = q.get( 's' );                                      // a song, by name: its cut's cast (the song card's explore)
	const cut = K.cutFrom( G.songcast, q.get( 'cut' ) );         // a cut, by its cid, or the beginning of it: its own graph (Justin, #connectome, 01:58Z)
	if ( cut && G.songcast && G.songcast[ cut ] && ( !s || G.songcast[ cut ].song === s ) ) {
		return { s: G.songcast[ cut ].song, cut };
	}
	if ( s && G.songcast ) {
		const mine = Object.entries( G.songcast ).filter( ( [ , c ] ) => c.song === s );
		if ( mine.length ) {
			const played = G.plays[ s ] && mine.some( ( [ k ] ) => k === G.plays[ s ] ) ? G.plays[ s ] : mine[ 0 ][ 0 ];
			return { s, cut: played };
		}
	}
	const a = K.find( G, q.get( 'a' ) || q.get( 'from' ) || q.get( 'p' ) ), b = K.find( G, q.get( 'b' ) || q.get( 'to' ) );
	// a band at either end, by its name (bandWay): where no picker has that name
	const an = q.get( 'a' ) || q.get( 'from' ) || q.get( 'p' ), bn = q.get( 'b' ) || q.get( 'to' );
	const ex = a !== null ? { ids: [ a ], band: '' } : bandEnd( an ), ey = b !== null ? { ids: [ b ], band: '' } : bandEnd( bn );
	if ( ex && ey && ( ex.band || ey.band ) && ex.band !== ey.band ) {
		const way = bandWay( ex, ey ), round = parseInt( q.get( 'turn' ) || '', 10 );
		if ( way ) {
			return Object.assign( way, round > 0 ? { turn: round } : null );
		}
	}
	if ( a === null && ex && ex.band ) {
		return { pg: ex.band, band: true };                          // a band alone, by its name: its own graph
	}
	if ( a === null ) {
		return null;
	}
	if ( b === null || b === a ) {
		// The way the reader came (Justin, #connectome, 13 Nov 2026): who they passed, and on what.
		const keep = ( q.get( 'keep' ) || '' ).split( ',' ).map( ( n ) => K.find( G, n ) ).filter( ( x ) => x !== null && x !== a );
		const byRaw = q.get( 'by' );
		const by = byRaw ? K.findPiece( G, byRaw, q.get( 'on' ) ) : undefined;
		const via = q.get( 'via' ), turn = parseInt( q.get( 'turn' ) || '', 10 );
		return { a, keep, by: by === null ? undefined : by, via: via || undefined, turn: turn > 0 ? turn : undefined };
	}
	const rec = q.get( 'rec' ) ? K.findPiece( G, q.get( 'rec' ) ) : null, round = parseInt( q.get( 'turn' ) || '', 10 );
	return Object.assign( rec !== null && rec !== undefined ? { a, b, rec: M( rec ).m } : { a, b }, round > 0 ? { turn: round } : null );
}

/** A plain click on a link to somewhere in the graph goes there without leaving; any other kind of click is the browser's. */
function inApp( ev, run ) {
	if ( ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button ) {
		return;
	}
	ev.preventDefault();
	run();
}

function glyph( kind ) {
	if ( kind === 'track' ) {
		return s( 'g', { class: 'gl' }, s( 'circle', { class: 'f', cx: -2, cy: 3.6, r: 2.7 } ),
			s( 'path', { d: 'M0.4 3.6V-5.2L4.6 -3.4' } ) );
	}
	if ( kind === 'record' ) {
		return s( 'g', { class: 'gl' }, s( 'circle', { r: 5.6 } ), s( 'circle', { class: 'f', r: 1.5 } ) );
	}
	if ( kind === 'era' ) {                                          // a band's lineup (K.isEra): three of them, side by side
		return s( 'g', { class: 'gl' }, s( 'circle', { class: 'f', cx: -4.4, cy: -1.2, r: 1.7 } ), s( 'circle', { class: 'f', cx: 0, cy: -2.2, r: 1.7 } ),
			s( 'circle', { class: 'f', cx: 4.4, cy: -1.2, r: 1.7 } ), s( 'path', { d: 'M-6.8 4.6 Q-4.4 1 -2 4.6 M-2.4 3.6 Q0 0 2.4 3.6 M2 4.6 Q4.4 1 6.8 4.6' } ) );
	}
	return s( 'g', { class: 'gl' }, s( 'rect', { x: -6.8, y: -4.6, width: 13.6, height: 9.2, rx: 1.8 } ),
		s( 'circle', { cx: -2.9, cy: 0, r: 1.5 } ), s( 'circle', { cx: 2.9, cy: 0, r: 1.5 } ) );
}

function glyphBox( kind ) {
	const g = glyph( kind );
	g.setAttribute( 'transform', 'translate(9 9)' );
	return s( 'svg', { width: 18, height: 18, 'aria-hidden': 'true' }, g );
}

/* ------------------------------------------------------------------------------------------------------------
 * A view, as a scene: which pickers, lines and pills, and where
 * --------------------------------------------------------------------------------------------------------- */

/**
 * The frame a view is laid out in, and drawn into. A page zoomed in lays it out as if it were bigger and draws it
 * that much smaller (K.shrink), so a zoomed page shows what a page less zoomed in did (K.drawnAs). The dock, the walk
 * (own: its height is the walk's own), and a finger's screen keep their own pixels.
 */
let S = 1;                                                          // how many times smaller the drawing is than the frame's pixels
let PIC = null;                                                     // the frame of a picture being made (picture), or null
function words( t ) {
	T = t;
	svg.style.setProperty( '--t', String( t ) );
}
function frame( own ) {
	const cw = svg.clientWidth, ch = svg.clientHeight;
	if ( PIC ) {                                                     // a picture's own frame, whatever the screen's (picture)
		S = PIC.W / Math.max( 1, cw );
		words( PIC.T * ( UP && view && turnable( view ) ? PIC_TALL : 1 ) );   // a way drawn top to bottom: a quarter bigger again (PIC_TALL)
		svg.setAttribute( 'viewBox', `0 0 ${ PIC.W } ${ PIC.H }` );
		return { W: PIC.W, H: PIC.H };
	}
	const far = ( closer < 0 && !( MINI || own || coarse ) ? FARTHER[ -closer ] : 1 ) * ( MINI || own || coarse ? 1 : cardDense( cw ) );
	S = MINI || own || coarse ? 1 : K.shrink( cw, ch, zoomed(), CLOSER[ Math.max( 0, closer ) ] ) * far;
	words( MINI || own || coarse ? 1 : TEXT * Math.pow( far, FAR_WORDS ) );
	const W = Math.max( MINI ? 200 : 300, Math.round( cw * S ) ), H = Math.max( MINI ? 120 : 240, Math.round( ch * S ) );   // the dock's few steps: its own size
	svg.setAttribute( 'viewBox', `0 0 ${ W } ${ H }` );
	return { W, H };
}

/**
 * Closer in on the graph itself, the page staying as it is (Justin, #connectome, 17 Nov 2026: "a way to scroll-zoom
 * around the graph without also zooming the entire page"): the wheel over the graph draws it bigger or smaller, a step
 * at a time, and lays it out afresh each time, so the middle stays in the middle and the whole constellation in sight
 * (18 Nov: "I want the zoom to always keep the center in the center, and always keep the whole constellation on
 * screen"). It counts as the page's zoom does (K.drawnAs): bigger shows less, but not as much less. CLOSER: the steps,
 * as many times closer; closer: which step. It stays as it is from one view to the next, as the page's zoom does.
 */
const CLOSER = [ 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3 ];
let closer = 0;
/*
 * And further out (Justin, #connectome, 4 Dec 2026, 08:19Z: "I'd still like to be able to zoom out more in top-bottom
 * mode; I can't get more complex charts without zooming way out on the actual web page, which of course makes the
 * text too small"; 06:30Z the same day: the wheel only went closer). The wheel the other way from the first step lays
 * the view out in a frame FARTHER times the screen's each way and draws it that much smaller, so it holds more; and
 * the words grow by that to the power FAR_WORDS in the frame laid out, so on the screen they shrink about half as
 * fast as the marks do, where the page's own zoom shrinks both alike. closer under 0: which step out.
 */
const FARTHER = [ 1, 1.25, 1.5, 1.8, 2.2, 2.6 ], FAR_WORDS = 0.5;
/*
 * With a picker's card down the right (colOf), the graph beside it is drawn a little further out, as a step of the
 * wheel's is, so the room left of the card holds about what the whole frame did (Justin, #connectome, 15 Dec 2026,
 * 21:08Z: "if the card is present, then let's increase the information density on the left side of the pane"): as
 * many times as the frame is wider than the drawing, and DENSE at the most, the words shrinking half as fast.
 */
const DENSE = 1.3;
function cardDense( cw ) {
	return stage.classList.contains( 'card-col' ) && cw > 0 ? Math.max( 1, Math.min( DENSE, stage.clientWidth / cw ) ) : 1;
}

/**
 * How far the page is zoomed in, as near as a page can tell: the window's size against the page's, the narrower
 * of the two ways (a sidebar or a docked inspector makes the other look zoomed). Over a wiki page, the wiki
 * page's window; a frame on another site can't see that, and says 1, as does a browser that doesn't tell.
 */
const LEAST_RATIO = 'bacon-least-pixel-ratio';                    // Firefox's least pixel ratio here, for K.foxZoom
function zoomed() {
	let w = window;
	if ( !alone ) {
		try {
			w = window.top;
			void w.innerWidth;
		} catch ( e ) {
			return 1;
		}
	}
	let z = Math.min( w.outerWidth / w.innerWidth, w.outerHeight / w.innerHeight );
	// Firefox gives the window's size in the page's own pixels, zoomed with it, so that says 1 at any zoom (Justin
	// didn't see the change, 17 Nov 2026: Firefox on Ubuntu). There it's read from the pixel ratio (K.foxZoom).
	if ( 'mozInnerScreenX' in w ) {
		let least = 0;
		try {
			least = +localStorage.getItem( LEAST_RATIO ) || 0;
		} catch ( e ) {}
		const fox = K.foxZoom( w.devicePixelRatio || 1, least );
		if ( fox.least !== least ) {
			try {
				localStorage.setItem( LEAST_RATIO, String( fox.least ) );
			} catch ( e ) {}
		}
		z = Math.max( Number.isFinite( z ) ? z : 1, fox.zoom );
	}
	return Number.isFinite( z ) && z > 1 ? z : 1;
}

function lineWidth( tie ) {
	return Math.max( 1.6, Math.min( 7, 1.6 + 2.1 * Math.sqrt( tie.w || 0.1 * tie.loose ) ) );
}

function dotRadius( w ) {
	return Math.max( coarse ? 4.6 : 3.2, Math.min( 8, 3.2 + 2.6 * Math.sqrt( w ) ) );
}

/*
 * Another turn of a relationship (Justin, #connectome, 4 Dec 2026, 07:08Z, of Earl Scruggs and Skyler Golden: "the
 * 'others' button doesn't appear on relationships. But I know there are quite a few options for this one, and I'd
 * like to be able to peruse them"). A graph of two pickers draws as many of those tied to both, or to both ends of
 * a hop, as it has room for, the loudest first; the rest had no way into sight. "↻ others" draws the next of them
 * in the same places, hop by hop, and round to the first again; the address says which turn (&turn=2), and Back
 * undoes one.
 *
 * The ways across come round with it (Justin, #connectome, 4 Dec 2026, 07:48Z: "'others' only cycles the rainbows
 * across records (ie, the top in the left-right view, or right in the top-bottom view) and doesn't cycle the hops
 * that live on the bottom / left. But I'd really like to cycle those"): each turn K.routes (two far apart) and
 * K.ways (a near pair's ways by two pickers) give the next ways, by pickers who have stood on none yet; and where
 * more are on a shortest way than have a place as beads, the beads come round a roomful a turn.
 *
 * turnNow: the turn of the view being drawn (show sets it). turnSkips: how far into each hop's list this turn
 * starts, found by drawing every turn before it out of sight, since how many a hop holds depends on whose names
 * they are: draw( skips ) lays one turn out and says, for each hop, how many it set down and of how many.
 */
let turnNow = 0;
function turnSkips( draw, n = turnNow ) {
	let skips = [];
	for ( let i = 0; i < Math.min( n, 60 ); i++ ) {
		skips = draw( skips ).map( ( hp, k ) => {
			// `on`: how far down its list a hop got with nobody passed over, where that is fewer than it set down (a
			// name too long for the room left is passed over for a shorter one: it comes first next turn)
			const on = hp.on === undefined ? hp.put : hp.on, next = ( skips[ k ] || 0 ) + on;
			return on && next < hp.of ? next : 0;                    // past the last of them: the first again
		} );
	}
	return skips;
}
/** A hop's list, begun `skip` in and come round. */
const fromSkip = ( list, skip ) => ( skip ? list.slice( skip ).concat( list.slice( 0, skip ) ) : list );
/** The button, for a view whose hops hold `per` ([{ put, of }]) and whose ways across come round in `turns` turns
 *  (K.routes, K.ways), with `beads` more on a shortest way than have a place; null where everyone and every way is
 *  in sight on the first turn. `to`: the view of a turn, where it is not a pair's (several ways: complexScene). */
function othersButton( a, b, rec, per, turns = 1, beads = 0, to = null ) {
	const more = per.reduce( ( sum, hp ) => sum + Math.max( 0, hp.of - hp.put ), 0 ), turn = turnNow;
	const says = [ turns > 1 ? `Other ways across: turn ${ turn % turns + 1 } of ${ turns }` : null,
		more ? `Others tied to both: ${ more } more than are drawn here` : null,
		beads > 0 ? `Others on a shortest way: ${ beads } more than are drawn here` : null ].filter( Boolean );
	return says.length || turn ? h( 'button', { type: 'button', class: 'turn',
		title: says.join( ' · ' ) || 'Back round to the first of them',
		onclick: () => go( to ? to( turn + 1 ) : Object.assign( { a, b, turn: turn + 1 }, rec !== undefined ? { rec } : null ) ) }, '↻ others' ) : null;
}

function newScene() {
	return { nodes: new Map(), lines: new Map(), pills: new Map(), head: '', sub: [], homes: new Map( homes || [] ), oval: null, client: [ svg.clientWidth, svg.clientHeight ] };
}

function addNode( sc, id, at, kind, more ) {
	sc.nodes.set( 'p' + id, Object.assign( { id, stands: 'picker', is: 'p' + id, x: at.x, y: at.y, kind, below: kind === 'subject' ? true : !!at.below, o: 1 }, more ) );
}

/**
 * Where the stage's own buttons stand over the drawing (key, options, "↻ others"), in the drawing's own measure: no
 * bead's name is set down under one. A picture has none. "↻ others" stands beside the key once a view has it; on a
 * first view it is not out yet when the names are placed, so the room it takes is kept for it.
 */
function buttonsOver() {
	if ( PIC || MINI ) {
		return [];
	}
	const at = svg.getBoundingClientRect(), out = [];
	const boxOf = ( id ) => {
		const el = $( id ), r = el && !el.hidden ? el.getBoundingClientRect() : null;
		return r && r.width > 0 && r.height > 0 ? { x1: ( r.left - at.left ) * S - 3, y1: ( r.top - at.top ) * S - 3, x2: ( r.right - at.left ) * S + 3, y2: ( r.bottom - at.top ) * S + 3 } : null;
	};
	const key = boxOf( 'key' ), more = boxOf( 'more' );
	out.push( key, boxOf( 'optbtn' ), boxOf( 'there' ), more || ( key ? { x1: key.x2, y1: key.y1, x2: key.x2 + 100 * S, y2: key.y2 } : null ) );
	return out.filter( Boolean );
}

/**
 * Names for a view's beads, small, beside each where there's room: clear of the lines (pts) and of every name and
 * circle already set down (boxes) and of the stage's buttons (buttonsOver), the strongest of the company first.
 * all: name every bead, a crowded one straight out from the middle all the same (the challenge).
 */
function nameBeads( sc, C, pts, boxes, W, H, all ) {
	boxes.push( ...buttonsOver() );
	const beads = [ ...sc.nodes.values() ].filter( ( d ) => d.stands === 'picker' && d.kind === 'dot' );
	// Their circles first: no name is set down on one. On a finger's screen a bead keeps a wider ground of its own
	// (draw.node's halo, for the finger), which is drawn over whatever lies under it: a name keeps clear of that too.
	for ( const d of beads ) {
		const keep = coarse && !d.tight ? 14 : d.r + 2;
		boxes.push( { x1: d.x - keep, y1: d.y - keep, x2: d.x + keep, y2: d.y + keep } );
	}
	for ( const d of beads ) {
		const label = cut( first( d.id ), FONT.bead, tx( 170 ) ), w = wide( label, FONT.bead );
		let b = K.beside( d, d.r + 2, w, tx( 12 ), pts, boxes, { W, H }, { x: d.x - C.x, y: d.y - C.y } );
		if ( !b && all ) {
			const t = Math.atan2( d.y - C.y, d.x - C.x ), cx = Math.cos( t ), side = Math.abs( cx ) > 0.4;
			const x = side ? Math.sign( cx ) * ( d.r + 4 ) : 0, y = side ? tx( 4 ) : ( Math.sin( t ) > 0 ? d.r + 12 + down( 11 ) : -d.r - 5 );
			const anchor = side ? ( cx > 0 ? 'start' : 'end' ) : 'middle';
			const x1 = d.x + x - ( anchor === 'start' ? 0 : anchor === 'end' ? w : w / 2 );
			b = { x, y, anchor, box: { x1, y1: d.y + y - tx( 10 ), x2: x1 + w, y2: d.y + y + tx( 3 ) } };
		}
		if ( b ) {
			d.label = label;
			d.at = { x: b.x, y: b.y, anchor: b.anchor };
			boxes.push( b.box );
		}
	}
}

/** Room for the two ends' names: beside each picker when the frame is wide, under it when it isn't. */
function endNames( a, b, W ) {
	const wa = wide( K.clip( first( a ), NAME_MOST ), FONT.subject ), wb = wide( K.clip( first( b ), NAME_MOST ), FONT.subject );
	const beside = W >= 700 && wa + wb + 2 * 46 < W * 0.5;
	return beside ? { la: wa + 34, lb: wb + 34, sa: 'left', sb: 'right' } :
		{ la: Math.min( wa / 2, 64 ), lb: Math.min( wb / 2, 64 ), sa: null, sb: null };
}

/** The two ends, set down: a name under its picker is kept to its own half of the frame, cut short if it must be. */
function addEnds( sc, a, b, lay, en, W ) {
	const beads = ( lay.dots || [] ).filter( ( p ) => p.y > lay.A.y ).map( ( p ) => Math.abs( p.x - W / 2 ) + 16 );
	const clear = Math.max( 20, ...beads );                         // the beads just under the middle line: the names stop short of them
	const na = en.sa ? {} : fitName( first( a ), lay.A.x, 6, W / 2 - clear, FONT.subject );
	const nb = en.sb ? {} : fitName( first( b ), lay.B.x, W / 2 + clear, W - 6, FONT.subject );
	addNode( sc, a, lay.A, 'subject', { rabbit: true, side: en.sa, label: na.label, dx: na.dx } );
	addNode( sc, b, lay.B, 'subject', { side: en.sb, label: nb.label, dx: nb.dx } );
}

/*
 * The hue of a line from the song, the show or the band in the middle to one who is on it, or in it: a braid of two
 * strands, in ink, where a tie between two pickers is one line (Justin, #connectome, 26 Dec 2026, 07:38Z: "if I'm listening to a track, it doesn't
 * make sense for the connections from that track's center node to the pickers who are _on the track_ to be the same
 * color (ie, orange or green) as though connected by track of that same type. Those are two different pieces of
 * knowledge."). A colour is kept for what two pickers share; how free the middle one is, its own ring says.
 * It was a plain ink line for ten minutes, and a Full show two pickers share is nearly that (07:47Z: "Is there something
 * similarly neutral to plain ink, but also distinguished?  Like a braided line or something?").
 */
const ON_IT = 'mb';
// Smaller and tighter, with a hint of the colour of what they are on (Justin, 26 Dec 2026, 18:04Z: "too much grayscale -
// the lettering of the show name, and especially the date, clash a bit with the braid. Can we make the braid smaller and
// tighter, and have just a hint of the color of its connection type?"): `kin` on such a line is that kind (K.shade).
const PLAIT = { half: 5.5, high: 1.5, under: 0.2 };                // from one crossing to the next, how far a strand swings out (px), and how much of a half turn the one beneath is broken for

/**
 * One strand (side 1 or -1) of a braid along the curve from a to b that bows q: over the other at every second
 * crossing, broken where it goes under. A whole number of crossings, so both ends of it look alike.
 */
function plait( a, b, q, side, k = 1 ) {
	const cx = ( a.x + b.x ) / 2 + q.x, cy = ( a.y + b.y ) / 2 + q.y, long = Math.hypot( b.x - a.x, b.y - a.y ) + 0.5 * Math.hypot( q.x, q.y );
	const turns = Math.max( 2, Math.round( long / ( PLAIT.half * k ) ) ), per = 6;
	let out = '', on = false;
	for ( let i = 0; i <= turns * per; i++ ) {
		const at = i / per, near = Math.round( at ), t = at / turns, u = 1 - t;
		if ( Math.abs( at - near ) < PLAIT.under && ( near % 2 ? 1 : -1 ) === side && near > 0 && near < turns ) {
			on = false;                                              // beneath, here
			continue;
		}
		const tx0 = 2 * u * ( cx - a.x ) + 2 * t * ( b.x - cx ), ty0 = 2 * u * ( cy - a.y ) + 2 * t * ( b.y - cy ), n = Math.hypot( tx0, ty0 ) || 1;
		const off = side * PLAIT.high * k * Math.sin( Math.PI * at );
		out += ( on ? 'L' : 'M' ) + ( u * u * a.x + 2 * u * t * cx + t * t * b.x - ty0 / n * off ).toFixed( 1 ) + ' ' + ( u * u * a.y + 2 * u * t * cy + t * t * b.y + tx0 / n * off ).toFixed( 1 );
		on = true;
	}
	return out;
}

/*
 * A show, whose it was and where it was are one thing said three ways, not three things that happen to be tied (Justin,
 * #connectome, 26 Dec 2026, 18:04Z: "we have three different nodes - show, band, and venue, and they need to feel more
 * programmatically connected instead of feeling like they're just bacon-graph-happenstance"). The line from the show to
 * its act, and on to its venue, is a rail: two fine rules side by side, as no tie and no braid is drawn.
 */
const RAIL = 'rl';

/*
 * The listener's own word on the song on now, as Rabbithole holds it (its ratings store): { track, sound, awesome, end,
 * href, sign, whole }, or null where the song can't be rated or the graph is in no player. The dials are drawn under the song in the
 * middle (Justin, #connectome, 26 Dec 2026, 18:04Z: "let's move the ratings - sound qual and show qual - over to there,
 * right under the song in the middle of the graph"); a press is said to the player, which keeps it, and says back: `sign`
 * is how the keeping goes, 'saving' and then 'saved' (29 Dec 2026, 04:33Z: "there needs to be some indication that
 * they've saved / updated"). `whole`: the sound is the whole tape's, and the awesome this song's (the same day, 04:39Z),
 * so each dial says which, "tape" and "song": beside its picture, or on the narrowest phone, whose dots take the width,
 * under its dots.
 */
let shellSignsIn = false;                                           // the player signs a listener in over the graph (its walk message says so): a way to the wiki's sign-in asks for that
let walkRate = null, toldDials;                                    // toldDials: the last said to the player of whose dials are in sight; the first drawing says it, whatever it is
const rateSig = () => ( walkRate ? [ walkRate.track, walkRate.sound, walkRate.awesome, walkRate.end || '', walkRate.sign || '', walkRate.whole ? 'whole' : '' ].join( '|' ) : '' );
const RATE_DIALS = [ [ 'sound', '🎧', 'Sound', [ 'mud', 'rough', 'fair', 'clear', 'pristine' ], 'tape', 'the whole tape' ],
	[ 'awesome', '🔥', 'Awesome', [ 'not for me', 'meh', 'good', 'great', 'awesome' ], 'song', 'this song' ] ];
const RATE_WORD = 32;                                                // the width "tape" or "song" takes beside its dial's picture
/** How the line under the song ends: { say, cls, href, retry }, or null for nothing to say. */
function rateEnd( r ) {
	if ( r.end === 'retry' ) {
		return { say: 'not saved · retry', cls: 'wrong', retry: true, tip: 'Kept in this browser; the wiki did not take it. Press to try again.' };
	}
	if ( r.end === 'signin' && r.href ) {
		return { say: 'sign in to save', cls: '', href: r.href, tip: 'Kept in this browser. Sign in, and it goes on your ratings page.' };
	}
	const mine = r.end === 'mine' && r.href ? { href: r.href, tab: true, tip: 'Your ratings, on your own page. Anybody can read them.' } : null;
	return r.sign ? Object.assign( { say: r.sign === 'saved' ? '✓ saved' : 'saving…', cls: r.sign }, mine ) : mine && Object.assign( { say: 'mine', cls: '' }, mine );
}
/** The track whose dials a view draws: the song on now, where that is the song in its middle (a night's, or the cut itself). */
function dialsOf( v ) {
	if ( !HOST || MINI || PIC || !G || !v || !walkRate || walkRate.track !== walkNow.cid ) {
		return null;
	}
	if ( v.m !== undefined ) {
		return showView( v ) && nowOfNight( v.m ) ? walkRate.track : null;
	}
	return v.cut !== undefined && v.playing === undefined && v.a === undefined && v.cut === walkRate.track ? walkRate.track : null;
}
/** The dials, set down at x, y in a scene, with `room` to the nearer edge: how wide they are, by the pointer (a finger's are further apart). */
function addDials( sc, x, y, room ) {
	const step = coarse ? 21 : 14, bare = 17 + 5 * step, beside = tx( RATE_WORD );
	const word = walkRate.whole && room >= bare + beside + 10 ? beside : 0, each = bare + word, half = each + 6;
	const end = rateEnd( walkRate ), under = coarse && ( !!end || ( walkRate.whole && !word ) );
	sc.pills.set( 'rate', { stands: 'rate', label: rateSig(), w: 2 * half, x, y, step, each, word, under, r: coarse ? 6 : 4.4, rate: Object.assign( {}, walkRate ), o: 1, delay: 30 } );
	return { half: half + ( end && !under ? 8 + Math.max( 46, wide( end.say, FONT.sub ) ) : 0 ), y1: y - 11, y2: y + ( coarse ? 13 + tx( 13 ) : 11 ) };                // a finger's keeps the line under it, said or not: nobody's seat moves as it comes
}
function drawDials( g, d ) {
	g.textContent = '';
	g.setAttribute( 'class', 'pill rate' );
	g.setAttribute( 'role', 'group' );
	g.setAttribute( 'aria-label', 'What you make of the song on now' );
	layers.pills.appendChild( g );
	RATE_DIALS.forEach( ( [ key, mark, name, words, of, ofAll ], i ) => {
		const has = d.rate[ key ] || 0, x0 = i ? 6 : -6 - d.each, pips = x0 + 17 + d.word;
		const what = d.rate.whole ? name + ' of ' + ofAll : name;
		const dial = s( 'g', { class: 'dial ' + key, role: 'group', 'aria-label': what + ( has ? `, ${ has } of 5` : ', not rated' ) },
			s( 'text', { class: 'mk', x: x0 + 7, y: 4.5, 'text-anchor': 'middle', 'aria-hidden': 'true' }, mark ) );
		if ( d.rate.whole && ( d.word || d.under ) && !( i && d.under && !d.word && rateEnd( d.rate ) ) ) {
			dial.appendChild( s( 'text', d.word ? { class: 'of', x: x0 + 20, y: 4, 'aria-hidden': 'true' } :
				{ class: 'of', x: pips + 2.5 * d.step, y: 13 + tx( 9 ), 'text-anchor': 'middle', 'aria-hidden': 'true' }, of ) );
		}
		for ( let n = 1; n <= 5; n++ ) {
			dial.appendChild( s( 'g', { class: 'rate-pip' + ( n <= has ? ' on' : '' ), role: 'button', tabindex: 0, 'aria-pressed': String( has === n ), 'aria-label': `${ what } ${ n }`,
				'data-dial': key, 'data-n': n },
			s( 'title', {}, `${ what }: ${ n }, ${ words[ n - 1 ] }` + ( has === n ? ' (press to take it back)' : '' ) ),
			s( 'rect', { class: 'hit', x: pips + ( n - 1 ) * d.step, y: -13, width: d.step, height: 26 } ),
			s( 'circle', { cx: pips + ( n - 0.5 ) * d.step, cy: 0, r: d.r } ) ) );
		}
		g.appendChild( dial );
	} );
	const end = rateEnd( d.rate );
	if ( !end ) {
		return;
	}
	// at the end of the line; for a finger under the second dial's dots, where there is room for a thumb. (Not in the
	// middle: a show's band stands there, and its mark covered the word.)
	const at = d.under ? { x: 6 + d.each - 2.5 * d.step, y: 13 + tx( 9 ), 'text-anchor': 'middle' } : { x: d.each + 14, y: 4 };
	const cls = 'rate-end ' + end.cls + ( end.retry ? ' rate-retry' : '' );
	g.appendChild( s( end.href ? 'a' : 'g', Object.assign( { class: cls }, end.retry ? { role: 'button', tabindex: 0 } : { role: d.rate.sign ? 'status' : null },
		end.href ? Object.assign( { href: end.href }, end.tab ? { target: '_blank', rel: 'noopener' } : { target: '_top' } ) : null ),
	...( end.tip ? [ s( 'title', {}, end.tip ) ] : [] ), s( 'text', at, end.say ) ) );
}
/** A pip of the dials pressed, or their "retry": said to the player, whose word comes back with the next it sends. */
function dialPress( el ) {
	if ( !walkRate ) {
		return;
	}
	tell( el.classList.contains( 'rate-retry' ) ? { rate: { retry: true } } : { rate: { track: walkRate.track, dial: el.dataset.dial, n: Number( el.dataset.n ) } } );
}

function addLine( sc, u, v, tie, more ) {
	sc.lines.set( lineKey( u, v ), Object.assign( { a: 'p' + u, b: 'p' + v, u, v, tie, stands: 'tie', w: lineWidth( tie ), o: 1 }, more ) );
}

/*
 * Whose record it is, under its name (Justin, #connectome, 4 Dec 2026, 02:54Z, of 4masks and Dawggy Mountain
 * Breakdown on the way from Skyler Golden to Earl Scruggs: "In both left-right and top-down, let's show the recording
 * artist who's track it is in the pill, on a second line."). A record's pill or a track's, on a relationship's graph,
 * says its recording artist as its source gives it (graph.json music[2]) on a line of its own, smaller: the whole
 * name where the pill has the width or the room to grow to it, else a shorter one (cut). A show's pill has its band
 * in its first line already, and one with no artist said has one line, as before. PILL2: half the height of a pill
 * of two lines (one line: 12).
 */
const PILL2 = () => Math.max( 20, tx( 15 ) ), PILL1 = () => Math.max( 12, tx( 7.6 ) );
const pillHalf = ( p ) => ( p && p.byline ? PILL2() : PILL1() );
/** Is this the one who wrote the song: by the same name, or by one of the short names their page gives. */
const sameWho = ( author, artist ) => author === artist || ( SHORT.get( artist ) || [] ).includes( author );

/**
 * A show's name on two lines (Justin, #connectome, 6 Dec 2026, 21:51Z: "show names are still truncated - if and only
 * if there's room, can we putt them on two lines as well?"). `n`: the show as K.naming has it, its band, its name and
 * its year; `room`: the pixels a line has. In this order, the first that goes:
 *  - all of it, broken at a " · " where both lines fit that way, else at a space: the break that leaves the narrower pair;
 *  - its name and its year without the band, on two lines, whole: the ask is of names cut, and the band is in the
 *    show's own view, a click away (blu's reading: "The band name is crucial", 22 Nov 2026, was said of one line);
 *  - its band on the first line and its name under it, cut, its year kept: where eight letters of the name still go;
 *  - as many words of its name as the first line holds, and the rest cut on the second, its year kept where six
 *    letters of the rest still go beside it.
 * { a, b, w } (w: the wider line), or null where not even the first word of its name fits a line. Whether the taller
 * pill has room is the scene's to say, as it is for a record's second line (pillHalf).
 */
function showLines( n, room ) {
	const font = FONT.pill, fits = ( t ) => wide( t, font ) <= room;
	const yr = n.year && n.short.endsWith( ' · ' + n.year ) ? ' · ' + n.year : '';
	const body = K.clip( n.short.slice( 0, n.short.length - yr.length ), 2 * 34 - yr.length );
	const crew = n.crew && body.startsWith( n.crew + ' · ' ) ? n.crew : '', name = crew ? body.slice( crew.length + 3 ) : body;
	const join = ( list ) => list.join( ' ' ).replace( /^· | ·$/g, '' );
	const made = ( a, b ) => ( { a, b, w: Math.max( wide( a, font ), wide( b, font ) ) } );
	/** The breaks of `text` at a space that leave two lines that fit: the best of them, one at a " · " first. */
	const broken = ( text ) => {
		const ws = text.split( ' ' );
		let best = null;
		for ( let i = 1; i < ws.length; i++ ) {
			const a = join( ws.slice( 0, i ) ), b = join( ws.slice( i ) ), dot = ws[ i ] === '·';
			if ( !fits( a ) ) {
				break;
			}
			if ( ws[ i - 1 ] !== '·' && fits( b ) && ( !best || ( dot && !best.dot ) || ( dot === best.dot && Math.max( wide( a, font ), wide( b, font ) ) < best.w ) ) ) {
				best = Object.assign( made( a, b ), { dot } );
			}
		}
		return best;
	};
	/** `text` and what comes after it, cut to a line: never under `least` letters of it. */
	const shrink = ( text, after, least ) => {
		let t = text + after;
		for ( let most = text.length; !fits( t ) && most > least; most-- ) {
			t = K.clip( text, most ) + after;
		}
		return t;
	};
	const all = broken( body + yr ), own = all ? null : broken( name + yr );
	if ( all || own ) {
		return all || own;
	}
	if ( crew && fits( crew ) && fits( K.clip( name, 9 ) + yr ) ) {
		return made( crew, shrink( name, yr, 8 ) );
	}
	const ws = name.split( ' ' );
	let i = 0;
	while ( i < ws.length - 1 && fits( ws.slice( 0, i + 1 ).join( ' ' ) ) ) {
		i++;
	}
	if ( !i ) {
		return null;
	}
	const rest = ws.slice( i ).join( ' ' ), b = yr && fits( K.clip( rest, 7 ) + yr ) ? shrink( rest, yr, 6 ) : shrink( rest, '', 6 );
	return fits( b ) ? made( ws.slice( 0, i ).join( ' ' ), b ) : null;
}

/**
 * The best of what a tie holds, as pills that fit in `room` pixels; and how many more there are. `by`: a record's or
 * a track's says whose it is, on a second line, and a show whose name one line would cut goes on two ('artist': the
 * first of those and not the second, where a scene has found no room for a taller show).
 */
const FLAW = 'Defective';
const flawWide = () => wide( FLAW, FONT.sub ) + 8;
function pillsFor( tie, room, most, prefer, entry, bare, by ) {
	const shown = [];
	let used = 0;
	const worth = tie.ev.filter( ( e ) => e.how >= K.STAGE && G.music[ e.m ].tier >= K.FULL );
	let pool = worth.length ? worth : tie.ev.slice( 0, 1 );        // nothing named up front: still say the one thing
	// `entry`: the one to say, as fresh() chose it, its song first
	let came = entry;
	if ( !came && prefer !== undefined ) {
		const by = M( prefer );
		came = tie.ev.find( ( e ) => e.m === by.m );
		if ( came && by.kind === 'track' && came.songs.includes( by.song ) ) {      // come by a track of it: the line says that track
			came = Object.assign( {}, came, { songs: [ by.song, ...came.songs.filter( ( x ) => x !== by.song ) ], asSong: true } );
		}
	}
	if ( came ) {                                                 // the piece the reader came by is the one to say
		pool = [ came ].concat( pool.filter( ( e ) => ( came.one !== undefined ? e !== came : e.m !== came.m ) ) );
	}
	for ( const said of pool ) {
		if ( shown.length >= most ) {
			break;
		}
		const e = K.asRecord( G, said );                             // a record says itself, not a song of it
		let n = K.naming( G, e );
		const artist = by && n.glyph !== 'show' ? ( G.music[ e.m ].artist || '' ) : '';
		if ( artist && n.glyph === 'track' && n.by && sameWho( n.by, artist ) ) {
			n = Object.assign( {}, n, { short: n.brief, by: '', sur: '' } );          // written by the one whose record it is: said once, under it
		}
		// a track of ours, or a tape (K.tapePlay); a record of ours, whole, from the top (wholePlay; Justin, #connectome,
		// 19 Dec 2026, 22:43Z, of the records on a fork's stem: "how come the records don't have play buttons?")
		const play = n.glyph !== 'record' ? K.playOf( G, G.music[ e.m ], e.songs[ 0 ] ) : ( ( wholePlay( e.m ) || {} ).to || ( n.rec ? K.playOf( G, G.music[ e.m ], e.songs[ 0 ] ) : '' ) );
		const watch = videoOf( G.music[ e.m ] );                     // a video of it: a ▶ to watch it, in the graph
		// A show's set stones ride inside its pill, at its right end (Justin, #connectome, 22 Nov 2026, 21:55Z: "Let's
		// put the set stones _inside_ the show pill"): their room is the pill's too.
		const stones = n.glyph === 'show' ? K.stonesOf( G, K.pieceFor( G, e ) ).length : 0;
		// The words are fitted to the room as before; the stones make the pill that much longer, so a show with
		// stones is never named shorter for having them.
		// A record's sleeve stands on the line at the head of what the line says, in the glyph's place (Justin,
		// #connectome, 29 Nov 2026, 20:35Z: "let's put them _on the lines_ where they go"): its width is the pill's too.
		// As with a show's stones, the words are fitted as before and the sleeve makes the pill that much longer.
		const sleeve = sleeveOn( G.music[ M( K.pieceFor( G, e ) ).m ] );
		// A Defective Release says so, inside its pill at the right end (Justin, #connectome, 19 Dec 2026, 23:25Z:
		// "clearly mark as defective"). As with a show's stones, the name is fitted as before and the word makes the pill
		// that much longer: cut to the word's room, a record was "Will Y… Defective".
		const flaw = K.defective( G.music[ e.m ] ) ? flawWide() : 0;
		const pad = 34 + ( play || watch ? 38 : 0 );                 // the glyph and the ends; Rabbithole's way
		const gemW = ( stones ? gemsIn( stones ) + 4 : 0 ) + ( sleeve ? K.sleeveBox( sleeve, PILL_SLEEVE ).w - 19 : 0 ) + flaw;   // the stones; what a sleeve takes over a glyph; "Defective"
		// a show's year stays whole at the end of it, however much of the rest is cut
		const yearEnd = n.glyph === 'show' && n.year ? ' · ' + n.year : '';
		// a song's "+n" stays whole at the end of it too: a name and its author too long for a pill give up the author;
		// and a record's tracks, "8 tracks" or, where that is too long, "(8)"
		const tail = n.few || n.plus;
		let label = yearEnd ? K.clip( n.short.slice( 0, -yearEnd.length ), 34 - yearEnd.length ) + yearEnd :
			( n.plus !== undefined && n.short.length > 34 ? K.clip( n.song, 34 - tail.length ) + tail : K.clip( n.short, 34 ) );
		let w = pad + gemW + wide( label, FONT.pill );
		if ( used + w - gemW > room && !shown.length ) {                     // the first one always goes in: briefer, then cut to fit
			label = n.brief;
			const fits = ( text ) => pad + wide( text, FONT.pill ) <= room;
			// cut a name to fit beside `tail`, never under six letters
			const shrink = ( name, tail ) => {
				let text = name + tail;
				for ( let most = name.length; !fits( text ) && most > 6; most-- ) {
					text = K.clip( name, most ) + tail;
				}
				return text;
			};
			if ( fits( label ) && !( n.glyph === 'track' && n.sur ) ) {
				// as it is
			} else if ( n.glyph === 'show' && n.crew ) {
				// A show with its band named keeps the band and the year, and gives up its own name or place first
				// (Justin, 22 Nov 2026: "The band name is crucial"); where even the band won't go whole, the band is cut.
				// Not past the point where two of a band's nights would read alike: with no room for eight letters of
				// the night's own name beside the band, the name and the year, as before, and the band in its line.
				const yr = n.year ? ' · ' + n.year : '';
				label = fits( K.clip( n.crew + ' · ' + n.who, n.crew.length + 11 ) + yr ) ? shrink( n.crew + ' · ' + n.who, yr ) :
					( fits( K.clip( n.who, 10 ) + yr ) ? shrink( n.who, yr ) : shrink( n.who, '' ) );
			} else if ( n.plus !== undefined ) {
				// a song gives up its author's first names, then its author (that is `brief`), then letters of its
				// name, never its "+n"
				const sur = n.sur ? n.song + ' · ' + n.sur + n.plus : '';
				label = sur && fits( sur ) ? sur : ( fits( n.brief ) ? n.brief : shrink( n.song, tail ) );
			} else if ( n.named ) {
				// a show with a name of its own gives up its night before any of its name (K.naming)
				label = shrink( n.who, '' );
			} else if ( n.placed ) {
				// one known by where it was keeps the place, with as much of its night as fits beside it: the day,
				// the month, the year (K.nights). Where not even the year fits beside the whole of it, the year stays
				// only if ten letters of the place still fit with it: "Ryman Audito…" says more than "Ryman… · 2025",
				// and the pill's own mark says it is a show.
				const night = n.year && fits( n.who + ' · ' + n.year ) ? n.year : '';
				const year = n.year ? ' · ' + n.year : '';
				// A short place keeps its year though that runs a little past the room: two summers at Town Park
				// are two labels, not one twice.
				const near = year && pad + wide( n.who + year, FONT.pill ) <= room + 28;
				label = night ? n.who + ' · ' + night : ( near ? n.who + year :
					( year && fits( K.clip( n.who, 10 ) + year ) && !fits( n.who ) ? shrink( n.who, year ) : shrink( n.who, '' ) ) );
			} else {
				// a show known by its band keeps its night and gives up some of its name; a record is cut as it is
				label = n.year ? shrink( n.who, ' · ' + n.year ) : shrink( n.brief, '' );
			}
			// `bare`: where even that is wider than the room, a show says the least that is its own: its name or its
			// place alone, or the night alone for one known by its band. Six letters of a name and a block height
			// are 232 wide, on a line that may have 150 between two faces.
			if ( bare && !fits( label ) && n.glyph === 'show' ) {
				label = n.crew ? shrink( n.crew, '' ) : ( n.named || n.placed ? shrink( n.who, '' ) : ( n.year || label ) );
			}
			w = pad + gemW + wide( label, FONT.pill );
		}
		if ( used + w > room && shown.length && n.glyph === 'track' && n.by ) {     // a song after the first: its author's surname, then none, before not at all
			const sur = n.song + ' · ' + n.sur + n.plus;
			label = sur.length <= 34 && used + pad + wide( sur, FONT.pill ) <= room ? sur : K.clip( n.song, 34 - n.plus.length ) + n.plus;
			w = pad + gemW + wide( label, FONT.pill );
		}
		if ( used + w > room && shown.length ) {
			break;
		}
		let byline = '', wrap = false;
		if ( by === true && n.glyph === 'show' && label !== n.short ) {
			// (only where the two lines say more of it than the one did: "Town Park" over "2010" says what "Town Park · 2010"
			// said; and never a name cut under its band where the one line had the name whole without the band)
			const two = showLines( n, room - used - pad ), said = ( t ) => t.replace( /[\s·…]/g, '' ).length;
			if ( two && said( two.a + two.b ) > said( label ) && !( two.b.indexOf( '…' ) >= 0 && label.indexOf( '…' ) < 0 ) ) {
				label = two.a;
				byline = two.b;
				wrap = true;
				w = pad + gemW + two.w;
			}
		}
		if ( artist ) {
			// the pill is as wide as its first line asks; it grows for the artist's name as far as the room goes
			const words = w - pad - gemW, grow = Math.max( 0, Math.min( wide( K.clip( artist, NAME_MOST ), FONT.sub ) - words, room - used - w ) );
			w += grow;
			byline = cut( artist, FONT.sub, words + grow );
		}
		shown.push( { e, label, w, glyph: n.glyph, tier: G.music[ e.m ].tier, play, watch, song: e.songs[ 0 ], stones, byline, wrap } );
		used += w + 8;
	}
	return { shown, more: tie.ev.length - shown.length, used: Math.max( 0, used - 8 ) };
}

function placePills( sc, u, v, tie, x1, x2, y, most, o, delay, prefer, more, entry, bare, by ) {
	const room = Math.abs( x2 - x1 );
	const fit = pillsFor( tie, room - ( most > 1 ? 52 : 0 ), most, prefer, entry, bare, by );
	const moreW = fit.more > 0 && most > 1 ? 16 + wide( '+' + fit.more + ' more', FONT.pill ) : 0;
	let x = ( x1 + x2 ) / 2 - ( fit.used + ( moreW ? moreW + 8 : 0 ) ) / 2;
	for ( const p of fit.shown ) {
		const piece = K.pieceFor( G, p.e );
		sc.pills.set( 'm' + lineKey( u, v ) + '.' + p.e.m, Object.assign( { stands: 'piece', piece, is: 'm' + piece, x: x + p.w / 2, y, w: p.w, label: p.label,
			glyph: p.glyph, tier: p.tier, e: p.e, u, v, o, delay, play: p.play, watch: p.watch, song: p.song, byline: p.byline, wrap: p.wrap }, more ) );
		x += p.w + 8;
	}
	if ( moreW ) {
		sc.pills.set( 'm' + lineKey( u, v ) + '.more', { stands: 'piece', x: x + moreW / 2, y, w: moreW, label: '+' + fit.more + ' more', more: true,
			u, v, o, delay } );
	}
}

/**
 * The room the middle's card takes, in the frame's upper right corner: its size on the page, and its box in the
 * drawing's own measure, which nothing of the graph is set down in. One size whatever it says, so the words
 * arriving never re-lay the graph.
 *
 * Justin, #connectome, 20 Nov 2026, 19:41Z: "it can afford to be a _little_ bigger ... I still want it to include
 * the first 3 or so details from their MusicianInfo card. And the picture can be maybe 30% bigger." So it holds
 * a picture of 84px (58 on the small one, from 64 and 44), the name, and what their page says they do. How big it
 * may be is what the ring leaves of the corner, which goes by the drawing's shape (each was swept for marks under it):
 *   `side`, a drawing 675px wide or more (Rabbithole's pane on a laptop, now that no list stands beside the
 *     graph): the picture beside everything, 300 to 430px wide (0.44 of the drawing) and 130 to 180 high (0.24 of
 *     it; from 21 Nov, 23:27Z to 22 Nov, 00:55Z, 166 to 236 high with a 109px picture, which Justin found awkward:
 *     the picture opens a closer look instead, zoomOpen). It was 300 by 104 to 150, which
 *     held some 40 characters of each line. Justin, #connectome, 21 Nov 2026,
 *     01:56Z: "The cards can be much longer now that you've made room - we can afford ~200 characters of the first
 *     three items instead of 40 or whatever we're doing now." At the pane's size (909 by 734) it is 400 by 176:
 *     eight lines of some 48 characters among the three, so a long line has about 190 where the others are short.
 *     The ring is set down below the card as far as the frame has room under it (egoScene): a taller card moves the
 *     ring down, and past that room stands beside the ring's top seats;
 *   520 to 675px wide and 640 tall: 208 to 269px by 176 to 200, the picture and the name in a row, the lines under;
 *   `tower`, 440 to 520px wide and 560 tall or more (the pane on a 1280px laptop): the song's name beside a
 *     soloist comes to within 150px of the corner there, so 150px by 212, the picture over the name over the lines;
 *   `compact`, under 440px wide and over 500 tall (a phone with the graph alone: a ring of six in a narrow frame,
 *     with a name 90px under the top and 150 from the side): the size it was, 150px by 80, a 44px picture, one line;
 *   `small`, anything else (a phone in Rabbithole; a low window): up to 200px by 126, laid as the second.
 */
const SIDE = { w: 430, h: 180 }, MID_H = 200;       // the most a card beside a wide drawing takes, and the height of one on a middling drawing
function cardRoom( W ) {
	const wide = svg.clientWidth || W, tall = svg.clientHeight || 0, k = W / wide;
	// A song's own card says its name and a line or two: the size it had, so the ring round a song keeps all its pickers.
	const song = !!view && view.cut !== undefined && view.playing === undefined;
	// and a line more where it says its page is where its people come from (cardSay)
	const said = song && G.songcast[ view.cut ] && G.songs[ G.songcast[ view.cut ].song ] ? 20 : 0;
	const side = !song && wide >= 675, tower = !song && wide >= 440 && wide < 520 && tall >= 560, compact = !song && wide < 440 && tall > 500;
	const small = song ? wide < 520 : ( !side && !tower && !compact && !( wide >= 520 && tall >= 640 ) );
	const cw = Math.round( song ? Math.max( 150, Math.min( 236, wide * 0.3 ) ) : ( side ? Math.max( 300, Math.min( SIDE.w, wide * 0.44 ) ) : ( tower || compact ? 150 :
		( small ? Math.max( 160, Math.min( 200, wide * 0.46 ) ) : Math.max( 208, Math.min( 269, wide * 0.4 ) ) ) ) ) );
	const ch = Math.round( song ? ( wide < 520 ? 80 : 100 ) + said :
		( side ? Math.max( 130, Math.min( SIDE.h, tall * 0.24 ) ) : ( tower ? 212 : ( compact ? 80 : ( small ? 126 : Math.max( 176, Math.min( MID_H, tall * 0.28 ) ) ) ) ) ) );
	return { cw, ch, side, tower, compact, small, box: { x1: W - ( cw + 14 ) * k, y1: -1e5, x2: 1e5, y2: ( ch + 14 ) * k } };
}

/** K.ego's ring, with a place left empty at the upper right when the middle's card is out (K.gapFor). */
function ringFor( o, card ) {
	if ( !card ) {
		return K.ego( o );
	}
	const g = K.gapFor( o.named, !!o.over );
	const lay = K.ego( Object.assign( {}, o, { turn: g.turn } ) );
	lay.named = lay.named.filter( ( _, i ) => i !== g.gap );
	if ( lay.far ) {
		lay.far = lay.far.filter( ( _, i ) => i !== g.gap );
	}
	return lay;
}

/** Nothing small under the card: a bead or one a step further out that came to stand in its corner goes, with its lines and what they say. */
function clearCard( sc, W ) {
	const b = cardRoom( W ).box;
	// A bead by its own size, and by its name's where it has one written beside it (nameBeads); one a step out by
	// its name's, which is always written beside it.
	const under = ( d ) => {
		if ( d.kind === 'far' ) {
			return d.x > b.x1 - tx( 110 ) && d.y < b.y2 + tx( 20 );
		}
		if ( d.x > b.x1 - 12 && d.y < b.y2 + 12 ) {
			return true;
		}
		if ( d.label && d.at ) {
			const w = wide( d.label, FONT.bead ), x1 = d.x + d.at.x - ( d.at.anchor === 'start' ? 0 : ( d.at.anchor === 'end' ? w : w / 2 ) );
			return x1 + w > b.x1 - 6 && d.y + d.at.y - tx( 10 ) < b.y2 + 6;
		}
		return false;
	};
	for ( const [ key, d ] of [ ...sc.nodes ] ) {
		if ( ( d.kind === 'dot' || d.kind === 'far' ) && under( d ) ) {
			sc.nodes.delete( key );
			for ( const part of [ sc.lines, sc.pills ] ) {
				for ( const [ k, l ] of [ ...part ] ) {
					if ( l.a === key || l.b === key || l.owner === key ) {
						part.delete( k );
					}
				}
			}
		}
	}
	return sc;
}

/* ------------------------------------------------------------------------------------------------------------
 * Two pickers: the rainbow between them (Justin, #connectome, 19 Nov 2026: "Showing a single path is boring. Give
 * me a full rainbow for their directs, and also a multi-hop rainbow for their two hops; fill the screen with the
 * richness of the ecosystem connecting them"). K.rainbow says where each strand goes; these say what's on them.
 * From the straight line outward: what the two share, a strand each; whoever has played with both, a strand each;
 * those only on a record with each, as beads; and the ways across by two pickers, outermost.
 * --------------------------------------------------------------------------------------------------------- */

const ROW = () => Math.max( 15, tx( 8.5 ) );   // half the room a strand with names on it takes: 15, and more where the words are bigger than a screen's (a picture, the wheel far out)
const rowOf = ( fit ) => ( fit && fit.byline ? PILL2() + 3 : ROW() );     // and one whose pill has two lines
const TURN = 0.4;                // how much of its length a branch of a trunk takes to reach its own picker's arc: it runs level for the rest
const R_OF = ( id ) => ( P( id ).img ? 16 : ( P( id ).inst ? 14 : 9 ) );      // a named picker's circle, as draw.node draws it
const nameMark = ( id ) => ( { r: R_OF( id ), w: wide( K.clip( first( id ), NAME_MOST ), FONT.named ) + 4 } );
/** How far apart the two ends stand, as K.rainbow will set them: what a hop of a way across has for its name and what it says. */
function spanOf( W, en ) {
	const inset = Math.max( 76, Math.min( W * 0.13, 170 ) );
	return W - Math.max( inset, en.la + 12 ) - Math.max( inset, en.lb + 12 );
}
const strandWidth = ( e ) => Math.max( 1.6, Math.min( 5, 1.6 + 2.1 * Math.sqrt( e.w || 0.1 ) ) );

const beadMark = ( id, r ) => ( { r: Math.min( 6, r ), w: wide( cut( first( id ), FONT.bead, 160 ), FONT.bead ) + 3, small: true } );

/**
 * A picker set down where the rainbow put them: named beside their circle (or under it, on the straight line), a
 * bead with its name small beside it, or a bead alone where no name would go.
 */
function addOnStrand( sc, id, mk, more, bead ) {
	const side = ( R, y ) => ( { x: mk.at === 'right' ? R + 5 : -R - 5, y, anchor: mk.at === 'right' ? 'start' : 'end' } );
	if ( bead || !mk.named ) {
		const r = Math.min( 6, more.r || 5 );
		addNode( sc, id, mk, 'dot', Object.assign( { tight: true }, bead && mk.named ? { label: cut( first( id ), FONT.bead, 160 ), at: side( r, 3.5 ) } : null, more, { r } ) );
	} else if ( mk.at === 'under' ) {
		addNode( sc, id, Object.assign( {}, mk, { below: true } ), 'named', Object.assign( { label: cut( first( id ), FONT.named, more.room || 200 ) }, more ) );
	} else {
		addNode( sc, id, mk, 'named', Object.assign( { at: side( R_OF( id ), 5 ) }, more ) );
	}
}

/** How the two ends are named, for K.rainbow: nothing is set down on them. */
function endsNamed( a, b, en ) {
	const R = ( id, rabbit ) => ( P( id ).img ? 26 : ( rabbit || P( id ).inst ? 22 : 13 ) );
	return { a: { w: wide( K.clip( first( a ), NAME_MOST ), FONT.subject ), side: en.sa, r: R( a, true ) },
		b: { w: wide( K.clip( first( b ), NAME_MOST ), FONT.subject ), side: en.sb, r: R( b, false ) } };
}

/**
 * What a hop of a lit way is, said on it: where a pill is clear of the pickers, names and pills already set down, a
 * briefer one where the full one finds nowhere, and then the least it can say (a show its night alone). A hop with
 * no room even for that says nothing here: the line is still the tie, and a click on it opens its two pickers.
 * opts, for a hop of another way across (farScene): plain, one line only; o, how strongly it is drawn; delay;
 * within, [ x1, x2 ] that the pill and its margin must lie between.
 *
 * It used to end by lapping a show's pill 17px onto the hop's own two pickers, so a show kept its night however
 * short the hop: on the running site that put a label's body into a face on 3 of 60 pairs (21 Nov 2026), up to
 * 9.6px in. A face is never under a label (re and Justin, #connectome, 20 Nov 2026): now the last try touches the
 * rim of a picker's ground and no more.
 */
function sayHop( sc, lay, h, t1, t2, u, v, tie, room, opts = {} ) {
	// (within: the stretch across the frame that the pill must keep to, where the line it is on runs on this arc
	// for only part of the hop: a branch of a trunk, which leaves the trunk across its fellows' rows)
	const free = ( box ) => ( !opts.within || ( box.x1 >= opts.within[ 0 ] && box.x2 <= opts.within[ 1 ] ) ) &&
		!lay.taken.some( ( q ) => box.x1 < q.x2 && box.x2 > q.x1 && box.y1 < q.y2 && box.y2 > q.y1 );
	const pad = opts.plain ? 6 : 3;                                  // another way's pill keeps further off: its hop is not the one being read
	const boxAt = ( p, w, half ) => ( { x1: p.x - w / 2 - pad, y1: p.y - half - ( pad - 3 ), x2: p.x + w / 2 + pad, y2: p.y + half + ( pad - 3 ) } );
	const put = ( p, part, box, bare, by ) => {
		lay.taken.push( box );
		placePills( sc, u, v, tie, p.x - room * part / 2, p.x + room * part / 2, p.y, 1, opts.o || 1, opts.delay || 60, undefined, undefined, undefined, bare, by );
	};
	// With whose record it is under its name, where a pill of two lines is clear and still says the name; else the
	// one line. A pill of two lines is taller, so it clears the names round a hop only where it is narrower: on the
	// running site, in Rabbithole's pane (4 Dec 2026, Skyler Golden to Earl Scruggs), that left "Dawggy…" over
	// "David Gri…" on a hop with room for "Dawggy Mountain Bre…". A name cut under twelve letters for the sake of a
	// second line says less than the name alone: there the second line is given up. The steps between a pill as
	// wide as the room and one half of it are finer than they were, and so are the places along the hop, so a pill
	// is no shorter than it has to be.
	const named = ( p ) => p.label.indexOf( '…' ) < 0 || p.label.indexOf( '…' ) >= 12;
	const letters = ( p ) => ( p ? ( p.label + ( p.wrap ? p.byline : '' ) ).replace( /…/g, '' ).length : 0 );
	const flat = pillsFor( tie, room, 1, undefined, undefined, false, false ).shown[ 0 ], widest = letters( flat );   // what one line says with all the hop's room
	const whole = !!flat && flat.label.indexOf( '…' ) < 0;          // and whether it says its name whole
	for ( const by of ( opts.plain ? [ false ] : [ true, false ] ) ) {
		for ( const [ part, bare ] of [ [ 1, false ], [ 0.86, false ], [ 0.72, false ], [ 0.6, false ], [ 0.5, false ], [ 0.5, true ], [ 0.34, true ] ] ) {
			const fit = pillsFor( tie, room * part, 1, undefined, undefined, bare, by ), w = fit.used, half = pillHalf( fit.shown[ 0 ] ) + ( by ? 4 : 0 );
			if ( by && fit.shown[ 0 ] && fit.shown[ 0 ].wrap && ( letters( fit.shown[ 0 ] ) <= widest || ( whole && fit.shown[ 0 ].byline.indexOf( '…' ) >= 0 ) ) ) {
				break;                                                   // two narrow lines that say no more than the one wide one, or cut a name it has whole: the one line's own tries
			}
			// a show: whole on one line at this width, it goes there if the place is free; cut, it is tried on two lines
			// at this width before it is tried on one at a narrower (showLines)
			const show = by && fit.shown[ 0 ] && fit.shown[ 0 ].glyph === 'show', level = show && !fit.shown[ 0 ].wrap;   // level: a show on one line
			if ( by && !show && ( half < PILL2() || !named( fit.shown[ 0 ] ) ) ) {
				break;                                                   // nothing to say under it, or no room to say it: the one line's own tries
			}
			if ( level && fit.shown[ 0 ].label.indexOf( '…' ) >= 0 ) {
				break;                                                   // no two lines of it at this width: the one line's own tries
			}
			const tall = level ? pillHalf( fit.shown[ 0 ] ) : half;
			for ( const f of [ 0.5, 0.44, 0.56, 0.38, 0.62, 0.32, 0.68, 0.26, 0.74 ] ) {
				const p = K.onArc( lay.A, lay.B, h, t1 + ( t2 - t1 ) * f );
				if ( free( boxAt( p, w, tall ) ) ) {
					put( p, part, boxAt( p, w, tall ), bare, level ? false : by );
					return;
				}
			}
		}
	}
	// At the hop's middle, its ends as far as the rim of the ground its own two pickers stand on.
	const w = pillsFor( tie, room * 0.34, 1, undefined, undefined, true ).used, mid = K.onArc( lay.A, lay.B, h, ( t1 + t2 ) / 2 );
	if ( free( boxAt( mid, w - 10, 12 ) ) ) {
		put( mid, 0.34, boxAt( mid, w, 12 ), true, false );
	}
}

/**
 * The name to write over a fork that is a band (K.forkBand), as { name, label, label2, cut, w, h, m, ids, of }: what is
 * written beside a band's own mark, in the room between where the way forks and where it joins (at: K.fork), on two
 * lines (label2) where one won't hold it and lines is 2; cut: one line won't hold it; how wide it is and how much
 * height it takes. null for a fork that is no band the wiki has a verified page for.
 */
const BAND_MARK = 24;                // a band's mark and the gap after it, before the name (glyph 'era')
const BAND_LH = 20;                  // from one line of its name to the next
function bandOver( g, members, a, b, at, lines = 1 ) {
	const of = K.forkBand( G, g, members.map( ( m ) => m.id ), [ a, b ] );
	if ( !of ) {
		return null;
	}
	const name = of.band.name, room = 1.9 * ( at.fan + 16 ) - BAND_MARK, one = cut( name, FONT.own, room ), short = one.indexOf( '…' ) >= 0;
	const pair = short && lines > 1 ? twoLines( name, FONT.own, room ) : null;
	return { name, label: pair ? pair.a : one, label2: pair ? pair.b : '', cut: short, w: ( pair ? pair.w : wide( one, FONT.own ) ) + BAND_MARK,
		h: tx( 17 ) + 9 + ( pair ? tx( BAND_LH ) : 0 ), m: of.m, ids: of.ids, of: of.of };
}

/**
 * The same, for a band in a hop's rainbow (K.hopBands): smaller, as the names there are, and on the one line or the two
 * that stand lower between the arcs. `stack( head )`: the rainbow with that name in it (K.hopStack), or null for no room.
 * Returns { name, label, label2, w, tall, m, ids, of, got (the rainbow) }, or null.
 */
const CREW_MARK = 19, CREW_LH = 16;
function crewSaid( crew, stack ) {
	const name = crew.band.name, two = twoLines( name, FONT.piece, Infinity );
	const ways = [ { label: name, label2: '', w: wide( name, FONT.piece ) + CREW_MARK, tall: tx( 15 ) } ]
		.concat( two ? { label: two.a, label2: two.b, w: two.w + CREW_MARK, tall: tx( 15 + CREW_LH ) } : [] )
		.map( ( x ) => Object.assign( x, { got: stack( x ) } ) ).filter( ( x ) => x.got );
	const tops = ( x ) => x.got.heads[ x.got.heads.length - 1 ].top + ( x.label2 ? tx( 16 ) : 0 );      // two lines only where they save a row, near enough
	const best = ways.sort( ( x, y ) => tops( x ) - tops( y ) )[ 0 ];
	return best ? Object.assign( best, { name, m: crew.m, ids: crew.ids, of: crew.of } ) : null;
}

/**
 * Whose bands stand in the rainbows of a way's hops: for each hop, those K.hopBands finds among the ones tied to both
 * its ends. Nobody stands in two rainbows and no band is written twice on a way, so each goes to the hop where the
 * most of it is, that hop's own two among them.
 */
function crewsOf( chain, between, gone = new Set() ) {
	const out = between.map( () => [] ), taken = new Set( gone ), said = new Set();
	for ( ;; ) {
		let best = null;
		between.forEach( ( list, k ) => {
			for ( const c of K.hopBands( G, chain[ k ], chain[ k + 1 ], list.filter( ( m ) => !taken.has( m.id ) ) ) ) {
				if ( !said.has( c.band.name ) && ( !best || c.ids.length > best.c.ids.length ) ) {
					best = { k, c };
				}
			}
		} );
		if ( !best ) {
			return out;
		}
		out[ best.k ].push( best.c );
		said.add( best.c.band.name );
		best.c.members.forEach( ( m ) => taken.add( m.id ) );
	}
}

/** Such a band, set down on the hop from u to v (A to B): its ground, between two arcs, and its name. at: { x, y, foot, top, most } (K.hopGround). */
function addCrew( sc, A, B, u, v, x, at ) {
	const key = 'hb' + lineKey( u, v ) + '.' + x.m;
	sc.lines.set( key, { a: 'p' + u, b: 'p' + v, stands: 'thread', role: 'ground', who: [], quiet: true, w: 1, o: 1, delay: 380, pin: [ false, false ],
		pts: K.hopGround( A, B, at.foot, at.top, { a: x.ids.includes( u ), b: x.ids.includes( v ), most: at.most } ) } );
	sc.pills.set( key, { stands: 'forkband', small: true, label: x.label, label2: x.label2, w: x.w, h: x.tall, x: at.x, y: at.y, o: 1, delay: 400, band: x.name, m: x.m, ids: x.ids, of: x.of } );
	sc.banded = true;
}

/**
 * The bands in a hop's rainbow where the hop runs more down the frame than across it (uprightWay, sideLens): names
 * stand level beside their beads there, so a band is one bunch of arcs, its own one under another with its name over
 * them, and the ground holds the lot. The same hop, left to right, has it in hopLenses.
 *
 * list: the hop's own, crews those of it that are bands (crewsOf); h, where the first arc goes; room, how far off the
 * line anything may stand; cap, how many pickers at most; taken, the boxes of what is set down; span, as addNode's. On
 * the first turn (skip 0) they are drawn on sc. Returns { list (theirs first, for the turns to go by), h (where the next
 * arc may go), put (the ids of those drawn) }.
 */
function sideCrews( sc, A, B, u, v, list, crews, skip, h, room, cap, delay, taken = [], span = [ u, v ] ) {
	const BUNCH = 13, sg = B.y > A.y ? 1 : -1, drop = Math.abs( B.y - A.y ), step = tx( 19 ), block = [], late = [];
	const free = ( b ) => !taken.some( ( q ) => b.x1 < q.x2 && b.x2 > q.x1 && b.y1 < q.y2 && b.y2 > q.y1 );
	const plan = ( c, mine, still, h0, two ) => {
		const label = two ? two.a : c.band.name, w = ( two ? two.w : wide( label, FONT.piece ) ) + CREW_MARK, head = two ? 2 : 1, rows = mine.length + head;
		const outer = h0 + ( mine.length - 1 ) * BUNCH, tAt = ( i ) => 0.5 + sg * ( i - ( rows - 1 ) / 2 ) * step / drop;      // the i-th line down the page
		if ( rows * step > drop * 0.72 ) {
			return null;
		}
		const past = ( i ) => K.onArc( A, B, outer, tAt( i ) );            // where a line's words begin: just past the bunch's outermost arc
		const x0 = ( i ) => past( i ).x + sg * 9, names = mine.map( ( m, j ) => {
			const said = cut( first( m.id ), FONT.bead, 150 * Math.max( 1, T / TEXT ) ), hh = h0 + j * BUNCH, t = tAt( j + head ), p = K.onArc( A, B, hh, t );
			return { m, label: said, hh, t, p, x: x0( j + head ), w: wide( said, FONT.bead ) };
		} );
		const hx = sg * Math.max( ...Array.from( { length: head }, ( q, i ) => sg * x0( i ) ) ), hy = ( past( 0 ).y + past( head - 1 ).y ) / 2 - tx( 2 ), tall = tx( 15 + ( two ? CREW_LH : 0 ) );
		const boxes = names.map( ( n ) => ( { x1: sg > 0 ? n.x - 2 : n.x - n.w - 2, y1: n.p.y - tx( 8 ), x2: sg > 0 ? n.x + n.w + 2 : n.x + 2, y2: n.p.y + tx( 5 ) } ) )
			.concat( { x1: sg > 0 ? hx - 2 : hx - w - 2, y1: hy - tall / 2, x2: sg > 0 ? hx + w + 2 : hx + 2, y2: hy + tall / 2 } );
		const corners = boxes.flatMap( ( b ) => [ [ b.x1, b.y1 ], [ b.x2, b.y1 ], [ b.x1, b.y2 ], [ b.x2, b.y2 ] ] ), len = Math.hypot( B.x - A.x, B.y - A.y );
		const top = 8 + 1.04 * Math.max( ...corners.map( ( q ) => K.arcThrough( A, B, q[ 0 ], q[ 1 ] ) ) );
		const most = 12 + 1.06 * Math.max( ...corners.map( ( q ) => ( ( q[ 0 ] - A.x ) * ( B.y - A.y ) - ( q[ 1 ] - A.y ) * ( B.x - A.x ) ) / len ) );
		// (the ground is levelled off a little past the names, so it is they that want the room; the next arc out, all of `top`)
		return most - 10 > room || top === Infinity || !boxes.every( free ) ? null : { names, boxes, says: { name: c.band.name, label, label2: two ? two.b : '', w, tall, m: c.m, ids: still.ids, of: still.of },
			at: { x: hx + sg * w / 2, y: hy, foot: h0 - 8, top, most } };
	};
	let next = h;
	for ( const c of crews ) {
		for ( let n = Math.min( c.members.length, cap - block.length ), got = null; n >= 2 && !got; n-- ) {
			const mine = c.members.slice( 0, n ), still = K.forkBand( G, { m: c.m, far: null }, mine.map( ( m ) => m.id ), [ u, v ] );
			got = still ? plan( c, mine, still, next, null ) || plan( c, mine, still, next, twoLines( c.band.name, FONT.piece, Infinity ) ) : null;
			if ( !got ) {
				continue;
			}
			if ( !skip ) {
				taken.push( ...got.boxes );
				got.names.forEach( ( x, j ) => {
					const at = delay + ( block.length + j ) * 25, leg = { o: 0.85, fine: true, role: 'leg', c: x.m.id, delay: at + 30 };
					addNode( sc, x.m.id, x.p, 'dot', { tight: true, r: 4, delay: at, o: 1, label: x.label, span, at: { x: x.x - x.p.x, y: 3.5, anchor: sg > 0 ? 'start' : 'end' } } );
					addLine( sc, u, x.m.id, x.m.ta, Object.assign( { bow: K.arcBow( A, B, x.hh, 0, x.t ) }, leg ) );
					addLine( sc, x.m.id, v, x.m.tb, Object.assign( { bow: K.arcBow( A, B, x.hh, x.t, 1 ) }, leg ) );
				} );
				addCrew( sc, A, B, u, v, got.says, got.at );
			}
			block.push( ...mine );
			late.push( ...c.members.slice( n ) );
			next = got.at.top + 14;
		}
	}
	return { list: block.length ? block.concat( list.filter( ( m ) => !block.includes( m ) && !late.includes( m ) ), late ) : list, h: skip ? h : next, put: skip ? [] : block.map( ( m ) => m.id ) };
}

function pairScene( a, b, rec, plain, most = Infinity, strong = 6 ) {
	const { W, H } = frame();
	const sc = newScene();
	const whole = G.adj[ a ].get( b ) || null;
	// A record the two share several tracks of says one of them on a line and "+n" for the rest. Asked for by its
	// "+n" (Justin, #connectome, 20 Nov 2026, 14:16Z: "if we have '+<n>' in there, that needs to do something.
	// Probably a rainbow graph showing all those songs in between the two, with other involved pickers as hops
	// where relevant"), that record is spread out here: a strand to each of its tracks, named, before the rest of
	// what the two share; and those who are on that record with both come first among the ways by one picker.
	const spread = rec !== undefined && whole ? whole.ev.find( ( e ) => e.m === rec && e.how === K.TRACK && e.songs.length > 1 ) : null;
	const tie = spread ? Object.assign( {}, whole, { ev: spread.songs.map( ( song ) => Object.assign( {}, spread, { songs: [ song ], one: song } ) )
		.concat( whole.ev.filter( ( e ) => e !== spread ) ) } ) : whole;
	const onRec = ( t ) => !!t && t.ev.some( ( e ) => e.m === rec );
	const all = K.mutuals( G, a, b );
	if ( spread ) {
		all.sort( ( x, y ) => ( onRec( y.ta ) && onRec( y.tb ) ? 1 : 0 ) - ( onRec( x.ta ) && onRec( x.tb ) ? 1 : 0 ) );      // a stable sort: otherwise as they were
	}
	const played = all.filter( ( m ) => m.played );
	if ( !tie && !all.length ) {
		return ladderScene( a, b, W, H, sc );
	}
	const needLoose = !played.length && !( tie && tie.played );      // only looser ties join them: show those
	let pool = played.length ? played : ( needLoose ? all : [] );
	const rest = needLoose ? [] : all.filter( ( m ) => !m.played );  // on a record with each, and never on a stage with both: beads
	const en = endNames( a, b, W );
	const small = W < 560, TOP = 20, BOTTOM = 20;

	// What the two share: the loudest few said on their strands, the rest thin strands round them.
	const usual = small ? 1 : ( H > 640 ? 4 : ( H > 460 ? 3 : 2 ) );
	// what's said on the straight line keeps clear of a name under either end
	const pillRoom = Math.max( 96, Math.min( 300, W * 0.36, W - 2 * 76 - ( en.sa ? 0 : en.la + en.lb ) ) );
	const sharing = ( evs ) => {
		// the record spread out: every track of it named, as far as the frame's height goes with three rows left for the ways round
		const said = Math.min( evs.length, spread ? Math.max( usual, Math.min( spread.songs.length, Math.floor( ( H - TOP - BOTTOM ) / ( 2 * ROW() ) ) - 3 ) ) : usual );
		const thin = Math.min( evs.length - said, H > 460 ? 12 : 6 );
		// (a show's name on two lines only in a frame with room round the line between the two: on a phone a taller pill
		// there stood in an end's name; seen at 390x844, Jason Mraz and Chaska Potter)
		return evs.slice( 0, said + thin ).map( ( e ) => K.asRecord( G, e ) ).map( ( e, i ) => ( { e, fit: i < said ? pillsFor( tie, pillRoom, 1, undefined, e, false, small ? 'artist' : true ).shown[ 0 ] : null } ) );
	};
	const tallOf = ( list ) => list.reduce( ( sum, x ) => sum + ( x.fit ? 2 * rowOf( x.fit ) : 6 ), 0 );

	// Those who share one show or record with an end, on one trunk (Justin, #connectome, 21 Nov 2026, 01:56Z: "A way
	// to make relationship rainbows look less chaotic: Share initial connections on one side ... Make this a
	// single line emerging from one side, then have a pill for the show, and then have it branch into the three
	// (or more) common pickers that the two ends of the rainbow share, and then back into one line (with another
	// fully shared pill, if one is available) connecting all the way to the other picker."). Where the frame is
	// wide enough for what the trunk says and a branch each way, and as many of a group as it is tall enough for:
	// the rest of them, and every group there is no room for, are ways of their own as before. One whose way is
	// lit is out of their group, on the straight line. A record spread out keeps the old shape: its tracks are
	// what that view is for.
	const trunked = [], inTrunk = new Set(), onTrunk = new Set(), everyone = pool;
	if ( !spread && !plain ) {
		const across = spanOf( W, en ) - 2 * 38 - 120;              // less the ends' own room and the least two branches take (K.fork)
		// The room there is, as K.rainbow will hand it out: over the straight line and under it, each strand to
		// the side less taken. What the two share is counted whole here, though what a trunk says will not be a
		// strand of its own: so a trunk planned for is a trunk there is room for.
		const sides = [ Math.round( H / 2 ) - TOP, H - BOTTOM - Math.round( H / 2 ) ], edge = [ 0, 0 ];
		let begun = false;
		const seat = ( half, take ) => {
			if ( !begun ) {
				if ( half > Math.min( sides[ 0 ], sides[ 1 ] ) ) {
					return false;
				}
				if ( take ) {
					edge[ 0 ] = edge[ 1 ] = half;
					begun = true;
				}
				return true;
			}
			let side = edge[ 0 ] <= edge[ 1 ] ? 0 : 1;
			if ( edge[ side ] + 2 * half > sides[ side ] + 0.5 ) {
				side = 1 - side;
			}
			if ( edge[ side ] + 2 * half > sides[ side ] + 0.5 ) {
				return false;
			}
			if ( take ) {
				edge[ side ] += 2 * half;
			}
			return true;
		};
		const near = pool.filter( ( m ) => m.id !== sel.picker ).slice( 0, 40 );
		const plant = ( crews ) => {                                  // the forks there is room for, the bands' first; how many bands are named
			begun = false;
			edge[ 0 ] = edge[ 1 ] = trunked.length = 0;
			inTrunk.clear();
			onTrunk.clear();
			if ( sel.picker !== null || !tie ) {
				seat( 34, true );                                          // a lit way on the straight line
			}
			sharing( tie ? tie.ev : [] ).forEach( ( x ) => seat( x.fit ? ROW() : 3, true ) );
			// a fork that is a band has its place before the others: where the frame runs short, theirs is the one given up
			const isBand = ( g ) => ( K.forkBand( G, g, g.members.map( ( m ) => m.id ), [ a, b ] ) ? 0 : 1 );
			for ( const g of K.trunks( G, near, { most: strong, crews, ends: [ a, b ] } ).groups.sort( ( x, y ) => isBand( x ) - isBand( y ) ) ) {
				if ( trunked.length >= most ) {
					break;
				}
				const says = ( e, room ) => pillsFor( { ev: [ e ] }, room, 1, undefined, e, true ).shown[ 0 ];
				const each = Math.max( 92, Math.min( 240, ( across - 24 ) / 2 ) );
				const key = says( g.say, g.far ? each : Math.min( 240, across - 34 ) );
				let far = g.far ? says( g.far.say, each ) : null;
				const forkOf = ( fw ) => ( g.side === 'a' ? K.fork( W, H, en.la, en.lb, key.w, fw ) : K.fork( W, H, en.la, en.lb, fw, key.w ) );
				let at = forkOf( far ? far.w : 0 );
				if ( !at && far ) {                                         // no room to say both: the far end's trunk says nothing
					far = null;
					at = forkOf( 0 );
				}
				if ( !at ) {
					continue;
				}
				if ( far && ( bandOver( g, g.members, a, b, at ) || {} ).cut && forkOf( 0 ) ) {      // a band's name is worth more than what the far end's trunk says
					far = null;
					at = forkOf( 0 );
				}
				const room = Math.max( 64, Math.min( 200, 2 * ( 1 - TURN ) * ( at.fan + 16 ) - 6 ) );     // a name under its circle: no wider than the branches run level either side
				const mark = ( m ) => ( { r: R_OF( m.id ), w: Math.min( room, wide( first( m.id ), FONT.named ) ) } );
				let members, band;                                        // band: whose fork it is, where it is a band's: its name goes over the first of them
				const halfOf = () => K.trunkHalf( members.map( mark ), at, band ? band.h : 0 );
				const fill = ( lines ) => {                                  // as many of them as have room, with the band's name over them on so many lines
					const over = () => ( lines ? bandOver( g, members, a, b, at, lines ) : null );
					members = g.members.slice();
					band = over();
					while ( members.length > 1 && !seat( halfOf(), false ) ) {
						members = members.slice( 0, -1 );
						band = over();
					}
					return band ? members.length : 0;
				};
				// The name whole, on two lines if one won't hold it; cut to one where the second line costs one of its pickers
				// a place; and none where too few of the band have room under it: then as many as have without it.
				const two = fill( 2 );
				if ( two < g.members.length && fill( 1 ) <= two && !( two && fill( 2 ) ) ) {
					fill( 0 );
				}
				if ( members.length < 2 ) {
					continue;
				}
				seat( halfOf(), true );
				trunked.push( { g, members, key, far, room, band, marks: members.map( mark ) } );
				members.forEach( ( m ) => inTrunk.add( m.id ) );
				onTrunk.add( K.pieceFor( G, g.say ) );
				if ( far ) {
					onTrunk.add( K.pieceFor( G, g.far.say ) );
				}
			}
			return trunked.filter( ( x ) => x.band ).length;
		};
		// The bands among them (Justin, #connectome, 29 Dec 2026, 20:53Z, of Jason Carter to Ronnie McCoury: "Not seeing the
		// band name(s) is a bit odd"). Two that share their pickers are both named where the frame has room for a fork
		// of each; where it hasn't, the one more of whom are here, whole.
		const crews = K.hopBands( G, a, b, near ), both = K.hopBands( G, a, b, near, { lend: true } );
		if ( !( both.length > crews.length && plant( both ) >= both.length ) ) {
			plant( crews );
		}
		pool = pool.filter( ( m ) => !inTrunk.has( m.id ) );
	}
	// Each piece is said once ([[Cryptograss:Bacon graphs/Priority]], rule 5): what a trunk says is not a strand of its own as well.
	// But a record the two are on tracks of together keeps its strand, with how many: that is what is between the two, and
	// a trunk by the same record is who else is on it (they were a song's name and the record's until records said themselves).
	const shared = sharing( tie ? tie.ev.filter( ( e ) => K.asRecord( G, e ).rec || !onTrunk.has( K.pieceFor( G, e ) ) ) : [] );

	// The room left, in strands with names on them: most to those who have played with both, some to the ways by two.
	const span = H - TOP - BOTTOM - tallOf( shared ) - trunked.reduce( ( sum, x ) => sum + 2 * K.trunkHalf( x.marks, K.fork( W, H, en.la, en.lb, x.g.side === 'a' ? x.key.w : ( x.far ? x.far.w : 0 ), x.g.side === 'a' ? ( x.far ? x.far.w : 0 ) : x.key.w ), x.band ? x.band.h : 0 ), 0 );
	// (a lit way has a rainbow over each of its hops, as between two far apart: lensRoom is the room kept for them)
	// Where many are tied to both, their names are what the frame is for, and the hops keep to a row or two.
	const lensRoom = HOPS && !small && !spread && ( sel.picker !== null || !tie ) ? Math.max( 34, Math.min( ( pool.length + rest.length > 8 ? 76 : 160 ) * roomy( W, H ), 0.45 * ( H / 2 - TOP ) ) ) : 0;
	const rows = Math.max( trunked.length ? 0 : 1, Math.floor( ( span - ( lensRoom ? lensRoom - ROW() : 0 ) ) / ( 2 * ROW() ) ) );
	// The ways by two pickers, and by three (LONGER): by two as they always were, unless the knob says never; by
	// three in a third of those places where the knob asks for ways two hops longer, and as it comes in the rows
	// that nobody nearer has taken.
	const ask = longerAsk(), nearer = pool.map( ( m ) => m.id ).concat( [ ...inTrunk ] );
	const wantWays = ask ? Math.min( 8, Math.max( rows - pool.length, Math.round( rows * 0.3 ) ) ) : 0;
	const sureThree = ask && ask.sure && ask.longer > 1 && wantWays > 1 ? Math.max( 1, Math.round( wantWays / 3 ) ) : 0;
	const byTwos = K.ways( G, a, b, wantWays - sureThree, nearer, turnNow );
	const spare = rows - Math.min( pool.length, Math.max( 0, rows - byTwos.length ) ) - byTwos.length;
	// (on a phone, only where asked for: nine names more is a crowd there)
	const byThrees = ask && ask.longer > 1 && ( sureThree || ( spare > 0 && !small ) ) ? K.stretches( G, a, b, 4, sureThree || Math.min( 3, spare ), nearer.concat( byTwos.flat() ), turnNow ) : [];
	const twos = Object.defineProperty( byTwos.concat( byThrees ), 'turns', { value: Math.max( byTwos.turns, byThrees.turns || 1 ) } );
	const onTwo = new Set( twos.flat() );
	const named = Math.max( 0, Math.min( pool.length, rows - twos.length ) );
	const turns = [ { put: named, of: pool.length } ];           // another turn names the next of them (othersButton)
	pool = K.turned( pool, 0, named, turnNow );
	const beads = pool.slice( named ).concat( rest ).filter( ( m ) => !onTwo.has( m.id ) );
	const beadRoom = Math.max( 0, Math.min( 60, Math.floor( ( span - 2 * ROW() * ( named + twos.length ) ) / 13 ) ) );
	// the beads come round too, a roomful a turn: those only on a record with each are among them, and are never named
	turns.push( { put: Math.max( 0, Math.min( rest.length, beadRoom - ( pool.length - named ) ) ), of: rest.length } );
	const ways = pool.slice( 0, named ).map( ( m ) => ( { m } ) ).concat( K.turned( beads, 0, beadRoom, turnNow ).map( ( m, i ) => ( { m, bead: true, spare: i >= beadRoom } ) ), twos.map( ( chain ) => ( { chain } ) ) );

	// The lit way takes the straight line, its pickers named under it and its hops said; with none lit, what the
	// two share has it. One picked from the list who had no room is lit all the same.
	const onWay = ( x ) => ( x.m ? x.m.id === sel.picker : x.chain.slice( 1, -1 ).includes( sel.picker ) );
	let litWay = sel.picker !== null ? ways.find( onWay ) : null;
	if ( !litWay ) {
		sel.picker = null;
		litWay = tie ? null : ways[ 0 ];
	}
	const picked = sel.picker !== null;
	const lit = litWay ? ( litWay.m ? litWay.m.id : sel.picker ) : null;
	const hopOf = ( chain ) => spanOf( W, en ) / ( chain.length - 1 );    // a hop's width on a way by two pickers, or by three
	const under = ( id, room ) => ( { r: R_OF( id ), w: Math.min( room, wide( first( id ), FONT.named ) ), under: true } );
	const is = ( litWay ? [ litWay ] : [] ).concat( shared, trunked, ways.filter( ( x ) => x !== litWay && !x.spare ) );
	const pillAt = ( x, end ) => ( ( x.g.side === end ? x.key : x.far ) || { w: 0 } ).w;      // how wide what a trunk says at this end is
	const strands = is.map( ( x ) => ( x.g ? { half: 0, marks: [], group: { marks: x.marks, wa: pillAt( x, 'a' ), wb: pillAt( x, 'b' ), head: x.band } } : x.e ? ( x.fit ? { half: rowOf( x.fit ), marks: [ { pill: true, w: x.fit.w } ] } : { half: 3, marks: [] } ) :
		x === litWay ? { half: 34, marks: x.m ? [ under( x.m.id, 200 ) ] : x.chain.slice( 1, -1 ).map( ( id ) => under( id, hopOf( x.chain ) - 12 ) ) } :
			x.m ? { half: x.bead ? 6.5 : ROW(), marks: [ x.bead ? beadMark( x.m.id, dotRadius( x.m.w ) ) : nameMark( x.m.id ) ] } :
				{ half: ROW(), marks: x.chain.slice( 1, -1 ).map( nameMark ) } ) );

	// Each hop of the lit way has a rainbow of its own, as between two far apart (farScene): those tied to both the
	// hop's ends who are nowhere in sight. Two a hop or two apart had none: by one picker, the way was a line and
	// two pills (Justin, #connectome, 18 Dec 2026, 17:59Z: "and also the hops between those").
	const litChain = litWay ? ( litWay.m ? [ a, litWay.m.id, b ] : litWay.chain ) : null;
	const inSight = new Set( [ a, b ].concat( is.flatMap( ( x ) => ( x.m ? [ x.m.id ] : x.chain ? x.chain : x.members ? x.members.map( ( m ) => m.id ) : [] ) ) ) );
	const between = litChain && lensRoom && hopOf( litChain ) >= 150 ? litChain.slice( 0, -1 ).map( ( u, k ) => K.mutuals( G, u, litChain[ k + 1 ] ).filter( ( m ) => !inSight.has( m.id ) ) ) : [];
	const hopsLit = between.some( ( list ) => list.length );
	if ( hopsLit ) {
		strands[ 0 ].over = lensRoom;
	}
	const lay = K.rainbow( { W, H, la: en.la, lb: en.lb, strands, top: TOP, bottom: BOTTOM, fill: 3, names: endsNamed( a, b, en ) } );
	if ( is.some( ( x, i ) => x.g && !lay.strands[ i ] ) ) {      // a trunk the frame turned out to have no room for: none of its pickers is left out for it
		// One trunk fewer, not none: the last planned goes back to ways of their own and the rest keep their forks;
		// a lone trunk the frame has no room for is tried with fewer on it, down to two. Before, one trunk with no
		// room took every fork with it (Justin, #connectome, 19 Dec 2026, 02:59Z: Harry Clark and Jake Stargel,
		// "a huge football of interesting connections ... I'd rather see more forks").
		return trunked.length > 1 ? pairScene( a, b, rec, false, trunked.length - 1, strong ) :
			( trunked[ 0 ].members.length > 2 ? pairScene( a, b, rec, false, 1, trunked[ 0 ].members.length - 1 ) : pairScene( a, b, rec, true ) );
	}

	addEnds( sc, a, b, lay, en, W );
	const bow = ( st, t1, t2 ) => K.arcBow( lay.A, lay.B, st.h, t1, t2 );
	const branchSays = [];                                           // what the branches of a trunk say at an end where the trunk says nothing: set down last
	is.forEach( ( x, i ) => {
		const st = lay.strands[ i ];
		if ( !st ) {
			return;
		}
		if ( x.g ) {                                                 // a trunk: one line from an end, what it is, a branch to each of its pickers, and one line on
			const gr = st.group, o = picked ? 0.28 : 0.9;
			x.members.forEach( ( m, k ) => {
				const row = gr.rows[ k ], leg = { o, role: 'leg', c: m.id, delay: 170 + i * 30 + k * 20 };
				addOnStrand( sc, m.id, row, { r: dotRadius( m.w ), delay: 130 + i * 30 + k * 20, o: picked ? 0.55 : 1, m, room: x.room } );
				addLine( sc, a, m.id, m.ta, Object.assign( { pts: K.run( lay.A, lay.B, st.h, row.h, gr.tF, gr.tM, 0, TURN, 30 ), pin: [ false, true ] }, leg ) );
				addLine( sc, m.id, b, m.tb, Object.assign( { pts: K.run( lay.A, lay.B, row.h, st.h, gr.tM, gr.tJ, 1 - TURN, 1, 30 ), pin: [ true, false ] }, leg ) );
			} );
			if ( x.band && gr.head ) {                               // they are a band: its name over them, its ground under it all, along to an end who is in it
				const of = { band: x.band.name, m: x.band.m, ids: x.band.ids, of: x.band.of };
				sc.lines.set( 'fb' + x.g.m, { a: 'p' + a, b: 'p' + b, stands: 'thread', role: 'ground', who: [], quiet: true, w: 1, o: picked ? 0.4 : 1, delay: 90 + i * 30, pin: [ false, false ],
					pts: K.forkGround( lay.A, lay.B, st.h, gr, gr.top - 6, gr.foot + 6, { a: x.band.ids.includes( a ), b: x.band.ids.includes( b ), turn: TURN } ) } );
				sc.pills.set( 'fb' + x.g.m, Object.assign( { stands: 'forkband', label: x.band.label, label2: x.band.label2, w: x.band.w, h: x.band.h, x: gr.head.x, y: gr.head.y, o: picked ? 0.4 : 1, delay: 150 + i * 30 }, of ) );
				sc.banded = true;
			}
			const heavy = Math.min( 5.5, 2.4 + 0.55 * x.members.length );
			for ( const end of [ 'a', 'b' ] ) {
				const mine = x.g.side === end, id = end === 'a' ? a : b, fit = mine ? x.key : x.far, at = end === 'a' ? gr.pa : gr.pb;
				// what this stretch is: the piece the group goes by; at the far end the other piece all of them
				// share with it, where there was room to say so, or the same one, where they share that with
				// both; else only that their ways on are one line here
				const say = mine ? x.g.say : ( fit ? x.g.far.say : ( x.g.same ? x.g.say : null ) );
				const pts = end === 'a' ? K.run( lay.A, lay.B, st.h, st.h, 0, gr.tF, 0, 1, 8 ) : K.run( lay.A, lay.B, st.h, st.h, gr.tJ, 1, 0, 1, 8 );
				const ties = x.members.map( ( m ) => ( end === 'a' ? m.ta : m.tb ) );
				const more = { a: 'p' + id, b: undefined, u: id, v: x.members[ 0 ].id, pts, pin: end === 'a' ? [ true, false ] : [ false, true ], role: 'trunk', w: heavy, o: picked ? 0.4 : 1, delay: 110 + i * 30 };
				if ( say ) {
					const piece = K.pieceFor( G, say );
					sc.lines.set( 'tk' + end + i, Object.assign( { tie: { ev: [ say ], played: say.how >= K.STAGE, tier: G.music[ say.m ].tier }, e: say, piece, stands: 'piece', strand: true }, more ) );
					if ( fit && at ) {
						sc.pills.set( 'mtk' + end + say.m, { stands: 'piece', piece, is: 'm' + piece, x: at.x, y: at.y, w: fit.w, label: fit.label, glyph: fit.glyph, tier: fit.tier,
							e: say, u: id, v: x.members[ 0 ].id, o: picked ? 0.4 : 1, delay: 150 + i * 30, play: fit.play, song: fit.song } );
					}
				} else {
					// Nothing joins all of them to this end: the stretch is their several ties run as one line, and no
					// connection of its own. It is drawn as the least of them is (K.bundleShade: it was gold whatever
					// they were), a pointer on it is told who they are and what each is by (aBundle: it answered as
					// the end itself), and each branch says its own tie where its level run has the room (Justin,
					// #connectome, 18 Dec 2026, 23:25Z: "why is the leftmost part of it orange? And for forks like
					// this, how can one tell what the connection is which is being depicted?").
					sc.lines.set( 'tk' + end + i, Object.assign( { tie: { ev: [], played: ties.every( ( t ) => t.played ), tier: Math.min( ...ties.map( ( t ) => t.tier ) ) }, stands: 'tie', quiet: true,
						hue: K.bundleShade( ties, G.music ), bundle: x.members.map( ( m, k ) => ( { id: m.id, tie: ties[ k ] } ) ) }, more ) );
					if ( !small ) {
						x.members.forEach( ( m, k ) => {
							// A branch keeps to its picker's own arc for all but the TURN of it nearest the fork (K.run),
							// where it crosses the rows of the branches between: what it says goes on that level run and
							// nowhere else, short of its picker's circle. One line, as another way's hop says (farScene),
							// and after the lit way's rainbows have their places.
							const row = gr.rows[ k ], t1 = end === 'a' ? gr.tF + ( gr.tM - gr.tF ) * TURN : gr.tM, t2 = end === 'a' ? gr.tM : gr.tJ - ( gr.tJ - gr.tM ) * TURN;
							const x1 = K.onArc( lay.A, lay.B, row.h, t1 ).x + ( end === 'a' ? 0 : R_OF( m.id ) + 4 ), x2 = K.onArc( lay.A, lay.B, row.h, t2 ).x - ( end === 'a' ? R_OF( m.id ) + 4 : 0 );
							const level = x2 - x1 - 12;                               // less a pill's margin at each end (sayHop)
							if ( level >= 64 ) {
								branchSays.push( () => sayHop( sc, lay, row.h, t1, t2, id, m.id, ties[ k ], Math.min( 270 * Math.max( 1, T / TEXT ), level ), { plain: true, within: [ x1, x2 ], o: picked ? 0.4 : 1, delay: 190 + i * 30 + k * 20 } ) );
							}
						} );
					}
				}
			}
			return;
		}
		if ( x.e ) {                                                 // something the two share: its own arc, end to end
			const piece = K.pieceFor( G, x.e ), o = lit === null ? 1 : 0.4;
			const key = lineKey( a, b ) + '.' + x.e.m + ( x.e.one !== undefined ? '·' + x.e.one : '' );            // a track of the record spread out: a strand of its own
			sc.lines.set( 's' + key, { a: 'p' + a, b: 'p' + b, u: a, v: b, tie, e: x.e, piece, stands: 'piece', strand: true,
				role: 'direct', fine: !x.fit, emph: x === shared[ 0 ] && lit === null, w: strandWidth( x.e ) + ( x.fit ? 1.5 : 0 ), o: x.fit ? o : o * 0.8,
				bow: bow( st, 0, 1 ), delay: 100 + i * 25 } );
			if ( x.fit ) {
				const mk = st.marks[ 0 ], p = x.fit;
				sc.pills.set( 'm' + key, { stands: 'piece', piece, is: 'm' + piece, x: mk.x, y: mk.y, w: p.w, label: p.label,
					glyph: p.glyph, tier: p.tier, e: p.e, u: a, v: b, o, delay: 140 + i * 25, play: p.play, watch: p.watch, song: p.song, byline: p.byline, wrap: p.wrap } );
			}
			return;
		}
		if ( x.m ) {                                                 // someone with a tie to both: a to them to b
			const m = x.m, mk = st.marks[ 0 ], on = x === litWay, bead = x.bead && !on, plain = !bead && mk.named;
			addOnStrand( sc, m.id, mk, { r: dotRadius( m.w ), lit: on, delay: plain ? 120 + i * 30 : 330, o: !picked || on || !plain ? 1 : 0.55, m, room: 200 }, bead );
			// a bead's legs are thin and faint, and still lines a pointer finds (Justin, #connectome, 30 Nov 2026, 19:53Z:
			// "The dashed lines appear to mostly be folkways records, but they aren't clickable")
			const leg = { o: on ? 1 : ( plain ? ( picked ? 0.28 : 0.9 ) : ( picked ? FAINT / 2 : ( m.played ? 0.5 : FAINT ) ) ), fine: !plain && !on,
				emph: on, delay: plain ? 160 + i * 30 : 360, role: 'leg', c: m.id };
			addLine( sc, a, m.id, m.ta, Object.assign( { bow: bow( st, 0, mk.t ) }, leg ) );
			addLine( sc, m.id, b, m.tb, Object.assign( { bow: bow( st, mk.t, 1 ) }, leg ) );
			if ( on && !small ) {
				const room = Math.min( 230, ( lay.B.x - lay.A.x ) / 2 - 50 );
				sayHop( sc, lay, st.h, 0, mk.t, a, m.id, m.ta, room );
				sayHop( sc, lay, st.h, mk.t, 1, m.id, b, m.tb, room );
			}
			return;
		}
		const chain = x.chain, on = x === litWay, ts = [ 0, ...st.marks.map( ( mk ) => mk.t ), 1 ];
		chain.slice( 1, -1 ).forEach( ( id, k ) => {                 // a way by two: a, one, the other, b
			addOnStrand( sc, id, st.marks[ k ], { lit: on, delay: 200 + i * 30, o: !picked || on ? 1 : 0.55, chain: i, room: hopOf( chain ) - 12 } );
		} );
		for ( let k = 0; k < chain.length - 1; k++ ) {
			const u = chain[ k ], v = chain[ k + 1 ], t = G.adj[ u ].get( v );
			addLine( sc, u, v, t, { bow: bow( st, ts[ k ], ts[ k + 1 ] ), o: on ? 1 : ( picked ? 0.28 : 0.8 ), emph: on, role: 'hop', c: k === 0 ? v : u, delay: 240 + i * 30 } );
			if ( on && !small ) {
				sayHop( sc, lay, st.h, ts[ k ], ts[ k + 1 ], u, v, t, Math.min( 210, hopOf( chain ) - 44 ) );
			}
		}
		if ( on ) {
			sc.chain = chain;
		}
	} );

	// another turn: each hop's rainbow begun further into its list, as farScene's
	const lens = ( scene, into, skips ) => hopLenses( scene, into, litChain, between, W, H, TOP, BOTTOM, skips );
	const over = hopsLit && lay.strands[ 0 ] ? lens( sc, lay, turnSkips( ( skips ) => lens( newScene(), Object.assign( {}, lay, { taken: lay.taken.slice() } ), skips ).per ) ) : { round: 0, per: [] };
	branchSays.forEach( ( say ) => say() );
	sc.pool = everyone;
	sc.tie = whole;
	sc.lit = lit;
	sc.loose = needLoose;
	sc.ways = twos;
	sc.head = [ nameLink( a ), ' and ', nameLink( b ), othersButton( a, b, rec, turns.concat( over.per ), twos.turns ) ];
	const both = played.length;
	if ( spread ) {
		sc.sub = [ h( 'b', null, K.plural( spread.songs.length, 'track' ) + ' together on ' + K.clip( K.naming( G, spread ).long, 60 ) ), ' · ', K.together( whole ), ' in all' ];
	} else if ( tie && tie.played ) {
		sc.sub = [ h( 'b', null, K.together( tie ) ) ];
	} else if ( tie ) {
		sc.sub = [ K.together( tie ) ];
	} else {
		sc.sub = [ 'Never on one stage or one track, so far as the sources here say' ];
	}
	const through = picked && pool.concat( rest ).find( ( m ) => m.id === sel.picker );
	if ( sc.chain ) {
		sc.sub = [ h( 'b', null, 'By way of ' + listNames( sc.chain.slice( 1, -1 ) ) ) ];
	} else if ( through ) {
		sc.sub = [ h( 'b', null, 'By way of ' + first( through.id ) ), `: ${ K.times( through.ta ) } with ${ first( a ) }, ${ K.times( through.tb ) } with ${ first( b ) }` ];
	} else if ( both ) {
		sc.sub.push( ' · ', h( 'b', null, K.plural( both, 'picker' ) ), both === 1 ? ' has played with both' : ' have played with both' );
	} else if ( needLoose && all.length ) {
		sc.sub.push( ' · ', K.plural( all.length, 'picker' ), ' tied to each, short of playing together (a record, a band\'s page)' );
	}
	const drawn = is.filter( ( x, i ) => x.chain && lay.strands[ i ] ), byTwo = drawn.filter( ( x ) => x.chain.length === 4 ).length, byThree = drawn.length - byTwo;    // the outermost strands, said: what they are
	if ( drawn.length && !sc.chain && !through ) {
		sc.sub.push( ' · ' + ( byTwo ? K.plural( byTwo, 'way' ) + ' across by two pickers' + ( byThree ? ', ' + byThree + ' by three' : '' ) : K.plural( byThree, 'way' ) + ' across by three pickers' ) );
	}
	if ( over.round ) {
		sc.sub.push( ' · over its hops, ', h( 'b', null, K.plural( over.round, 'picker' ) ), ' tied to both ends of one' );
	}
	return sc;
}

/**
 * Two pickers three hops apart or more: every shortest way across that shares no picker with another is a strand
 * of the rainbow, the loudest along the straight line; and whoever else sits on a shortest way is a bead at their
 * own hop, tied to the loudest of those before and after them in sight.
 */
function farScene( a, b, W, H, sc, r, en ) {
	// (L: the hops of the shortest ways, whose pickers the beads stand level with; a longer way, K.routes' `more`, has
	// hops of its own width, and its pickers stand as far along their strand as they are along their own way)
	const TOP = 20, BOTTOM = 20, L = r.hops, hopOf = ( chain ) => spanOf( W, en ) / ( chain.length - 1 );
	let on = r.chains.findIndex( ( c ) => c.includes( sel.picker ) );
	if ( on < 0 ) {
		on = 0;
		sel.picker = null;
	}
	const picked = sel.picker !== null;
	// The lit way takes the straight line, its pickers named under it and every hop said; the others, round it.
	const chains = [ r.chains[ on ], ...r.chains.filter( ( c, i ) => i !== on ) ];
	const wayStrands = () => chains.map( ( chain, c ) => ( { half: c ? ROW() + 1 : 34, at: chain.slice( 1, -1 ).map( ( id, k ) => ( k + 1 ) / ( chain.length - 1 ) ),
		marks: chain.slice( 1, -1 ).map( ( id ) => ( c ? nameMark( id ) : { r: R_OF( id ), w: Math.min( hopOf( chain ) - 12, wide( first( id ), FONT.named ) ), under: true } ) ) } ) );
	const every = [];                                                // whoever else is on a shortest way, a few from each hop in turn
	const most = Math.max( ...r.others.map( ( level ) => level.length ), 0 );
	for ( let k = 0; k < most; k++ ) {
		r.others.forEach( ( level, i ) => {
			if ( level[ k ] !== undefined ) {
				every.push( { id: level[ k ], level: i + 1 } );
			}
		} );
	}
	// Each hop of the lit way has a rainbow of its own (Justin, #connectome, 29 Nov 2026, 20:57Z: "let's show a better
	// rainbow between intermediate pickers. For example, the relationship between Charles Butler and Jerry Garcia goes
	// through Vickie Vaughn - Darol Anger, but by default only shows their one-degree connection (Drift), but we
	// actually have some greens and blues we can show between them. Can we display a version of their rainbow there?"):
	// round what the hop's two share, those tied to both of them, each on an arc from the one to the other, its two
	// halves the colour of what ties them to each. Whoever is in sight already stays where they are. The lit way takes
	// the room for it over itself, and the other ways across stand further out there; under it, where its pickers are
	// named, all is as it was.
	const lensed = HOPS && W >= 560 && hopOf( chains[ 0 ] ) >= 150;
	const laid = ( others ) => {
		const strands = wayStrands().concat( others.map( ( o ) => ( { half: 6.5, marks: [ beadMark( o.id, 5 ) ], at: [ o.level / L ] } ) ) );
		const inSight = new Set( [ ...chains.flat(), ...others.map( ( o ) => o.id ) ] );
		const between = chains[ 0 ].slice( 0, -1 ).map( ( u, k ) => ( lensed ? K.mutuals( G, u, chains[ 0 ][ k + 1 ] ).filter( ( m ) => !inSight.has( m.id ) ) : [] ) );
		if ( between.some( ( list ) => list.length ) ) {
			strands[ 0 ].over = Math.max( 34, Math.min( 220 * roomy( W, H ), 0.55 * ( H / 2 - TOP ) ) );
		}
		const lay = K.rainbow( { W, H, la: en.la, lb: en.lb, strands, top: TOP, bottom: BOTTOM, fill: 3, names: endsNamed( a, b, en ) } );
		return { others, between, lay, fit: others.filter( ( o, i ) => lay.strands[ chains.length + i ] ).length };
	};
	// Where more are on a shortest way than have a place, another turn begins a roomful further into them.
	let set = laid( every.slice( 0, 40 ) );
	if ( turnNow && set.fit && set.fit < every.length ) {
		set = laid( K.turned( every, 0, set.fit, turnNow ).slice( 0, 40 ) );
	}
	const { others, between, lay } = set;
	addEnds( sc, a, b, lay, en, W );
	const level = Array.from( { length: L + 1 }, () => [] );          // who is in sight at each hop
	level[ 0 ].push( a );
	level[ L ].push( b );
	const shown = [], aside = [];                                    // aside: the other ways drawn, for what their hops say
	chains.forEach( ( chain, c ) => {
		const st = lay.strands[ c ];
		if ( !st ) {
			return;
		}
		shown.push( chain );
		const lit = c === 0, ts = [ 0, ...st.marks.map( ( mk ) => mk.t ), 1 ];
		if ( !lit ) {
			aside.push( { chain, st, ts } );
		}
		chain.slice( 1, -1 ).forEach( ( id, k ) => {
			addOnStrand( sc, id, st.marks[ k ], { lit, o: lit || !picked ? 1 : 0.6, delay: 120 + c * 40, chain: c, room: hopOf( chain ) - 12 } );
			if ( chain.length === L + 1 ) {
				level[ k + 1 ].push( id );
			}
		} );
		for ( let k = 0; k < chain.length - 1; k++ ) {
			const u = chain[ k ], v = chain[ k + 1 ], tie = G.adj[ u ].get( v );
			addLine( sc, u, v, tie, { bow: K.arcBow( lay.A, lay.B, st.h, ts[ k ], ts[ k + 1 ] ), o: lit ? 1 : ( picked ? 0.3 : 0.75 ), emph: lit, role: 'hop',
				c: k === 0 ? v : u, delay: 160 + c * 40 } );
			if ( lit && W >= 560 ) {
				sayHop( sc, lay, st.h, ts[ k ], ts[ k + 1 ], u, v, tie, Math.min( 220 * Math.max( 1, T / TEXT ), hopOf( chain ) - 44 ) );
			}
		}
	} );
	// Whoever else is on a shortest way: a bead at their own hop. One a hop from an end hangs from it by its own
	// strand; any other tie of theirs to someone in sight crosses the rainbow, and lies faint behind it.
	others.forEach( ( o, i ) => {
		const st = lay.strands[ chains.length + i ];
		if ( !st ) {
			return;
		}
		const mk = st.marks[ 0 ];
		addOnStrand( sc, o.id, mk, { r: 5, delay: 360, o: 1 }, true );
		for ( const [ near, t1, t2 ] of [ [ level[ o.level - 1 ], 0, mk.t ], [ level[ o.level + 1 ], mk.t, 1 ] ] ) {
			const best = near.filter( ( u ) => G.adj[ u ].has( o.id ) ).sort( ( u, v ) => K.loudness( G.adj[ v ].get( o.id ) ) - K.loudness( G.adj[ u ].get( o.id ) ) )[ 0 ];
			if ( best !== undefined ) {
				const along = best === a || best === b;
				addLine( sc, best, o.id, G.adj[ best ].get( o.id ), { o: along ? 0.5 : FAINT * 0.6, quiet: true, fine: true, role: 'leg', c: o.id, delay: 380,
					bow: along ? K.arcBow( lay.A, lay.B, st.h, t1, t2 ) : undefined } );
			}
		}
	} );
	// another turn: each hop's rainbow begun further into its list (turnSkips draws the turns before, out of sight)
	const lens = ( scene, into, skips ) => hopLenses( scene, into, chains[ 0 ], between, W, H, TOP, BOTTOM, skips );
	const got = lay.strands[ 0 ] ? lens( sc, lay, turnSkips( ( skips ) => lens( newScene(), Object.assign( {}, lay, { taken: lay.taken.slice() } ), skips ).per ) ) : { round: 0, per: [] };
	const round = got.round;
	sc.per = got.per;                                                // each hop's count, for whoever draws several ways (complexScene)
	// The other ways say what their hops are too, where a pill is clear of everything set down (Justin, #connectome,
	// 4 Dec 2026, 08:20Z: "I wish some of the hop lines (ie, those on the left or bottom) had pills naming the
	// show/record/track"): one line each, after the lit way's and its rainbows have their places.
	if ( W >= 560 ) {
		for ( const w of aside ) {
			for ( let k = 0; k < w.chain.length - 1; k++ ) {
				const u = w.chain[ k ], v = w.chain[ k + 1 ];
				sayHop( sc, lay, w.st.h, w.ts[ k ], w.ts[ k + 1 ], u, v, G.adj[ u ].get( v ), Math.min( 190 * Math.max( 1, T / TEXT ), hopOf( w.chain ) - 44 ), { plain: true, o: picked ? 0.45 : 1, delay: 300 } );
			}
		}
	}
	sc.head = [ nameLink( a ), ' and ', nameLink( b ), othersButton( a, b, undefined, got.per, r.turns, set.fit ? every.length - set.fit : 0 ) ];
	sc.chain = shown[ 0 ];
	sc.routes = r;
	sc.sub = [ h( 'b', null, K.plural( r.hops, 'hop' ) + ' apart' ), ': never on one stage or one track, so far as the sources here say' ];
	if ( shown.length > 1 ) {
		const far = shown.filter( ( c ) => c.length > L + 1 ).length;
		sc.sub.push( ' · ', h( 'b', null, K.plural( shown.length, 'way' ) + ' across' ), ' that share no picker' + ( far ? `, ${ far } of them longer` : '' ) );
	}
	if ( round ) {
		sc.sub.push( ' · over its hops, ', h( 'b', null, K.plural( round, 'picker' ) ), ' tied to both ends of one' );
	}
	return sc;
}

/** How many times a desktop's frame (1280 by 800) this one is, each way: 1 to 2.6. */
const roomy = ( W, H ) => Math.max( 1, Math.min( 2.6, Math.sqrt( W * H / ( 1280 * 800 ) ) ) );

/**
 * The rainbows of the lit way's hops (farScene): for each hop, the pickers of `between` tied to both its ends, the
 * loudest nearest the hop's line (K.hopLens), as beads, each named small over itself, between its own arc and the
 * next one out, where that is clear of everything set down. A
 * hop near an end has less room than one in the middle: the other ways across come down to the ends there, and no
 * arc of a hop reaches one. Someone tied to both ends of two hops is drawn once, at the hop that has a place for
 * them first, each hop taking one in turn. Returns how many were set down.
 *
 * A way that is not the one straight line of a frame (hubWays: an arm out from the one in the middle) gives its own
 * `lay`: A and B, its two ends, with the rainbows on the left of the way from A to B; rooms, how far each hop's may
 * stand off; under, the names under their beads (a rainbow that hangs down); used, whoever has a place on another
 * way already.
 */
function hopLenses( sc, lay, chain, between, W, H, top, bottom, skips = [] ) {
	const st0 = lay.strands[ 0 ], ts = [ 0, ...st0.marks.map( ( mk ) => mk.t ), 1 ];
	// the other ways that stand over the line; of a trunk (pairScene), its picker nearest the line, and their name under them
	const outer = lay.strands.slice( 1 ).filter( ( st ) => st && st.h > 0 ).map( ( st ) => ( st.group ? Math.min( ...st.group.rows.map( ( row ) => row.h ) ) - 26 : st.h ) );
	// A frame bigger than a desktop's (the wheel out, a picture) holds more rows, and rows as far apart as its words are big.
	// On a way that slopes (hubWays), the arcs are that much further apart: it is up and down that a name wants its room,
	// between its own bead and the next one out, and a sloping way's rainbow goes off it at a lean.
	const lean = lay.rooms ? Math.max( 0.6, Math.abs( lay.B.x - lay.A.x ) / ( Math.hypot( lay.B.x - lay.A.x, lay.B.y - lay.A.y ) || 1 ) ) : 1;
	const big = roomy( W, H ), wd = Math.max( 1, T / TEXT ), lens = ( A, B, n, room ) => K.hopLens( A, B, n, room, Math.round( 10 * big ), 30 * wd, 26 * wd / lean, 30 * wd / lean );
	const free = ( box ) => box.x1 >= 4 && box.x2 <= W - 4 && !lay.taken.some( ( q ) => box.x1 < q.x2 && box.x2 > q.x1 && box.y1 < q.y2 && box.y2 > q.y1 );
	const used = lay.used || new Set(), crews = crewsOf( chain, between, used );
	const hops = between.map( ( all, k ) => {
		const tm = ( ts[ k ] + ts[ k + 1 ] ) / 2;
		const room = lay.rooms ? lay.rooms[ k ] : Math.min( lay.A.y - top - 16, 250 * big, ...outer.map( ( oh ) => 4 * oh * tm * ( 1 - tm ) - 40 ) );
		const A = K.onArc( lay.A, lay.B, st0.h, ts[ k ] ), B = K.onArc( lay.A, lay.B, st0.h, ts[ k + 1 ] );
		const hp = { u: chain[ k ], v: chain[ k + 1 ], A, B, room, picks: [], heads: [] };
		// A band among them has its place first, next to the line and next to each other, its name past the outermost
		// of them (Justin, #connectome, 28 Dec 2026, 21:14Z: "why doesn't it appear in rainbow hops?"): as many of
		// it as have room, while they are the band still (K.forkBand). Those who had none come round last of all.
		const stack = ( n, heads ) => K.hopStack( A, B, n, room, heads, { first: 30 * wd, least: 26 * wd / lean, most: 30 * wd / lean } );
		const block = [], late = [], cap = Math.round( 10 * big );
		for ( const c of crews[ k ] ) {
			for ( let n = Math.min( c.members.length, cap - block.length ); n >= 2; n-- ) {
				const mine = c.members.slice( 0, n ), still = K.forkBand( G, { m: c.m, far: null }, mine.map( ( m ) => m.id ), [ hp.u, hp.v ] );
				const span = { from: block.length, to: block.length + n - 1 };
				const said = still && crewSaid( Object.assign( {}, c, still ), ( x ) => stack( block.length + n, hp.heads.concat( Object.assign( {}, x, span ) ) ) );
				const at = said ? said.got.heads[ hp.heads.length ] : null;
				if ( at && free( { x1: at.x - said.w / 2 - 2, y1: at.y - said.tall / 2, x2: at.x + said.w / 2 + 2, y2: at.y + said.tall / 2 } ) ) {
					hp.heads.push( Object.assign( said, span ) );
					block.push( ...mine );
					late.push( ...c.members.slice( n ) );
					break;
				}
			}
		}
		const list = block.length ? block.concat( all.filter( ( m ) => !block.includes( m ) && !late.includes( m ) ), late ) : all;
		if ( skips[ k ] ) {
			hp.heads = [];                                           // another turn begins past the bands
		}
		let rows = lens( A, B, list.length, room ).length;
		if ( hp.heads.length ) {
			rows = Math.min( cap, list.length );
			while ( rows > block.length && !stack( rows, hp.heads ) ) {
				rows--;
			}
			hp.stack = ( n ) => stack( n, hp.heads );
			block.forEach( ( m ) => used.add( m.id ) );
			hp.picks.push( ...block );
		}
		return Object.assign( hp, { list: fromSkip( list, skips[ k ] || 0 ), most: rows } );
	} );
	for ( let more = true; more; ) {                               // each hop one in turn, its loudest left first
		more = false;
		for ( const hp of hops ) {
			const m = hp.picks.length < hp.most ? hp.list.find( ( x ) => !used.has( x.id ) ) : undefined;
			if ( m ) {
				used.add( m.id );
				hp.picks.push( m );
				more = true;
			}
		}
	}
	hops.forEach( ( hp ) => {                                       // the bands' names before any picker's, on whichever hop
		const got = hp.stack ? hp.stack( hp.picks.length ) : null;
		hp.spots = got ? got.spots : lens( hp.A, hp.B, hp.picks.length, hp.room );
		( got ? got.heads : [] ).forEach( ( at, i ) => {
			const x = hp.heads[ i ];
			lay.taken.push( { x1: at.x - x.w / 2 - 2, y1: at.y - x.tall / 2, x2: at.x + x.w / 2 + 2, y2: at.y + x.tall / 2 } );
			addCrew( sc, hp.A, hp.B, hp.u, hp.v, x, at );
		} );
	} );
	hops.forEach( ( hp, k ) => {
		const spots = hp.spots;
		spots.forEach( ( p ) => lay.taken.push( { x1: p.x - 6, y1: p.y - 5, x2: p.x + 6, y2: p.y + 5 } ) );     // every bead first: no name is set down on one
		hp.picks.slice( 0, spots.length ).forEach( ( m, i ) => {
			// their name over them: the whole of it where that is clear, else the longest shorter one their page gives that is
			const p = spots[ i ], r = 4, boxOf = ( w ) => ( lay.under ? { x1: p.x - w / 2 - 2, y1: p.y + r + 2, x2: p.x + w / 2 + 2, y2: p.y + r + 13 } :
				{ x1: p.x - w / 2 - 2, y1: p.y - r - 13, x2: p.x + w / 2 + 2, y2: p.y - r - 2 } );
			const tries = [ ...new Set( saidAs( first( m.id ) ).map( ( n ) => cut( n, FONT.bead, 170 ) ).concat( cut( first( m.id ), FONT.bead, 110 ) ) ) ];
			const label = tries.find( ( n ) => free( boxOf( wide( n, FONT.bead ) ) ) ), named = label !== undefined;
			if ( named ) {
				lay.taken.push( boxOf( wide( label, FONT.bead ) ) );
			}
			const delay = 420 + k * 40 + p.row * 25;
			addNode( sc, m.id, p, 'dot', Object.assign( { tight: true, r, delay, o: 1, span: [ hp.u, hp.v ] },
				named ? { label, at: { x: 0, y: lay.under ? r + 11.5 : -r - 4.5, anchor: 'middle' } } : null ) );
			const leg = { o: 0.85, fine: true, role: 'leg', c: m.id, delay: delay + 30 };             // found by a pointer, as a bead's legs are
			addLine( sc, hp.u, m.id, m.ta, Object.assign( { bow: K.arcBow( hp.A, hp.B, p.h, 0, p.t ) }, leg ) );
			addLine( sc, m.id, hp.v, m.tb, Object.assign( { bow: K.arcBow( hp.A, hp.B, p.h, p.t, 1 ) }, leg ) );
		} );
		hp.put = Math.min( hp.picks.length, spots.length );
	} );
	return { round: used.size, per: hops.map( ( hp ) => ( { put: hp.put, of: hp.list.length } ) ) };
}

/**
 * One way drawn top to bottom, in the column of the frame from x0, cw wide: its pickers down a line, the first at
 * the top, each named to the line's left. It is the lit way of a far pair (farScene) turned a quarter, and as that
 * has things on both sides of its line, so has this (Justin, #connectome, 4 Dec 2026, 02:54Z, of Skyler Golden and
 * Earl Scruggs: "It looks quite different in top-bottom mode - it shows far less information, including entirely
 * omitting the two-hops which are visible in left-right mode on the underside. I'd like top-bottom mode to show, as
 * left-right mode does, connections on both sides of the main line."):
 *
 *   on the line, at each hop's middle, what the hop's two share (a record or a track with whose it is under it);
 *   to its right, each hop's rainbow: those tied to both the hop's ends, each on an arc of their own from the one
 *     to the other, named beside themselves, the loudest nearest the line;
 *   to its left, the other ways across (way.others: chains by other pickers, each on an arc of its own from the top
 *     to the bottom, its pickers at the height of the lit way's and named to their own left), and past them
 *     whoever else is on a shortest way (way.beads: a bead at their hop's height). Where there are no other ways,
 *     the hops' rainbows take both sides, turn about.
 *
 * Names stand level, so an arc is a name's width from the next one, where left to right they are a row's height
 * apart: each side holds as many as its width has names for, and the count of those left out is said. A column
 * under 620px (a phone; one of several ways side by side) and a way with a road off it (spur) keep the line at
 * the left with everything to its right, as it was.
 *
 * way: { chain, spur (K.byWay's), tie (for a chain of two: what to say on the line, or null for none: two who
 * share nothing but those tied to both), fan (for a chain of two: who is tied to both, in place of K.mutuals),
 * others, beads ([{ id, level }]), picked (a way was chosen: the others stand back) }.
 * opts.rabbit: the first picker is where the reader starts. Returns { round, left, ways, per, beads }: how many were
 * set down round the hops, how many more there are that had no room, how many ways across are drawn, each hop's
 * count (othersButton), and how many of way.beads have a place.
 */
function uprightWay( sc, way, x0, cw, H, opts ) {
	// Where not one of the other ways has the width to stand to the left of a line down the middle (bigger words; a
	// narrow frame), the line stands as far right of the middle as the first of them is short of room, up to 62 parts
	// in 100 of the way across: a way across says more than the names its width would have held on the right.
	const dry = uprightWayAt( newScene(), way, x0, cw, H, opts );
	const slide = dry.short > 0 && dry.ways === 1 && dry.short + 2 <= cw * 0.12 ? dry.short + 2 : 0;
	return uprightWayAt( sc, way, x0, cw, H, slide ? Object.assign( {}, opts, { slide } ) : opts );
}
function uprightWayAt( sc, way, x0, cw, H, opts ) {
	const c = way.chain, n = c.length, L = n - 1, TOP = 44, BOTTOM = coarse || cw < 560 ? 78 : 64;      // under it, the key's button and the options'
	const both = cw >= 620 && !( way.spur && way.spur.length ) && n > 1;
	const lanes = both ? ( way.others || [] ) : [], beads = both ? ( way.beads || [] ) : [];
	const walled = lanes.length + beads.length > 0;                  // the left is the other ways'
	const gutter = Math.max( 118, Math.min( 250, cw * 0.46 ) ), X = x0 + ( both ? cw * ( walled || n === 2 ? 0.5 : 0.4 ) + ( walled ? opts.slide || 0 : 0 ) : gutter );
	const yAt = ( i ) => ( n > 1 ? TOP + i * ( H - TOP - BOTTOM ) / L : H / 2 );
	const one = n === 2 && way.tie !== undefined;                    // a pair's own view: the whole frame is their one hop
	const A0 = { x: X, y: yAt( 0 ) }, B0 = { x: X, y: yAt( L ) }, fAt = ( t ) => 4 * t * ( 1 - t );
	const edge = [];                                                 // at each picker's height, how far left of the line is taken
	// (wd: how many times a screen's size the words are, in a frame laid out for a picture or with the wheel out: what
	// is cut to a width, a name or a pill, is given that many times the width)
	const wd = Math.max( 1, T / TEXT );
	c.forEach( ( id, i ) => {
		const end = i === 0 || i === n - 1, font = end ? FONT.subject : FONT.named;
		const room = both ? Math.max( 110, Math.min( 230 * wd, X - x0 - 40 ) ) : gutter - ( end ? 44 : 34 );
		const said = cut( first( id ), font, room );
		// A name that would be cut goes on two lines. In a narrow column nothing else is written left of the line at
		// a picker's own height, and the pair stands level with the mark. Where both sides of the line are drawn on,
		// arcs leave a picker to the left as well, downward from the first and upward from the last: there only an
		// end's name goes on two lines, and away from them, the first's upward and the last's downward (seen at
		// 1366x900 on the way to Michael "Porkchop" Branch: level with the mark, "Michael" stood in two arcs).
		const two = said.indexOf( '…' ) >= 0 && ( end || !both ) ? twoLines( first( id ), font, room ) : null, label = two ? two.a : said;
		edge.push( ( end ? 24 : R_OF( id ) ) + 20 + ( two ? two.w : wide( label, font ) ) );
		addNode( sc, id, { x: X, y: yAt( i ) }, end ? 'subject' : 'named', Object.assign( { side: 'left', delay: end ? 0 : 120, label, label2: two ? two.b : '',
			grows: two && both ? ( i === 0 ? 'up' : 'down' ) : '' },
			end ? { rabbit: i === 0 && !!opts.rabbit } : { lit: true } ) );
	} );
	const seen = new Set( c.concat( way.spur || [], lanes.flat(), beads.map( ( o ) => o.id ) ) );
	// (what a hop says is no wider than 42 parts in 100 of the frame; 36 where other ways stand to the left: their arc has
	// to clear it, and the wider it is the further out they go, off the paper in the end. A way across says more than
	// the last letters of a record's name.)
	const nameW = wd * ( both ? 150 : ( cw - gutter < 200 ? 80 : 110 ) ), pillRoom = Math.max( 110, Math.min( cw * ( walled ? 0.36 : 0.42 ), wd * Math.max( 150, Math.min( 280, cw * 0.26 ) ),
		one && both ? cw - 2 * ( 66 + 0.6 * wd * 150 ) : Infinity ) );   // a pair's own view: and each side keeps the width of a name past what they share
	// A frame bigger than a desktop's at 100% (the page zoomed out, or a big screen) shows that much more: more of what
	// a pair shares, more of those tied to both, more of them on each bunch of arcs. Justin, #connectome, 4 Dec 2026,
	// 06:30Z: "It still feels like I can't quite zoom out as far as I'd like in top-bottom mode, to get more detail."
	// Its counts were fixed whatever the frame: at 2560x1600 Sam Bush and David Grisman drew 21 of the 45 tied to
	// both and 4 of what they share, as at 1920x1200, while left to right drew more with every step out. `big`: how
	// many times a 1280x800 frame this one is, 1 to 3; at 1 the most it draws is as it was.
	const big = Math.max( 1, Math.min( 6, cw * H / ( 1280 * 800 ) ) );
	const hops = [], late = [];                                      // late: the way's own pills that may yet say a show on two lines
	for ( let k = 0; k < L; k++ ) {
		const u = c[ k ], v = c[ k + 1 ], A = { x: X, y: yAt( k ) }, B = { x: X, y: yAt( k + 1 ) }, len = B.y - A.y, mid = ( A.y + B.y ) / 2;
		const tie = one ? way.tie : G.adj[ u ].get( v );
		let half = 0;                                                // how far either side of the line what the hop says reaches
		if ( tie ) {
			addLine( sc, u, v, tie, { role: one ? 'direct' : 'hop', emph: true, c: v, delay: 160 } );
			// what the two share: one thing on a hop of several, the first few where the hop is the whole view
			const room = both ? pillRoom : gutter - 24;
			const rows = Math.max( 1, Math.min( tie.ev.length, one ? Math.min( Math.round( 4 * big ), Math.floor( ( len - 150 ) / ( both ? 46 : 30 ) ) ) : 1 ) );
			const more = one ? tie.ev.length - rows : 0;
			const fitsBy = ( by ) => Array.from( { length: rows }, ( x, j ) => {
				// in a narrow column a pill gives up its extras to fit; one that still can't keeps inside the column, over the line if it must
				const e = one ? tie.ev[ j ] : undefined, bare = !both && pillsFor( tie, room, 1, undefined, e ).used > room;
				const fit = pillsFor( tie, room, 1, undefined, e, bare, by );
				return { e, bare, by, w: fit.used, tall: 2 * pillHalf( fit.shown[ 0 ] ) + 4 };
			} );
			const tallOf = ( list ) => list.reduce( ( sum, f ) => sum + f.tall, 0 ) + ( more > 0 ? 28 : 0 );
			// A show's name on two lines only where the hop is long enough for what it says so, clear of its two pickers
			// and their names (showLines): else on one, as it was. With other ways to the left, their pills find their
			// places first, round the one line: a taller pill here took the place of one of theirs (seen at 909x734,
			// Del McCoury to Fibonacci Emery Holmes: "Ozark Moun…" gone). There it is asked last (`late`).
			const clearOf = 26 + tx( 22 );
			let fits = fitsBy( lanes.length ? 'artist' : true );
			if ( tallOf( fits ) > len - 2 * clearOf ) {
				fits = fitsBy( 'artist' );
			}
			const tall = tallOf( fits );
			let y = mid - tall / 2;
			fits.forEach( ( f, j ) => {
				// on the line where both its sides are drawn on; else to its left
				const cx = both ? X : Math.max( x0 + 4 + f.w / 2, X - 14 - f.w / 2 );
				if ( lanes.length ) {
					late.push( { u, v, tie, e: f.e, bare: f.bare, top: A.y + clearOf, bottom: B.y - clearOf } );
				}
				placePills( sc, u, v, tie, cx - room / 2, cx + room / 2, y + f.tall / 2, 1, 1, 200 + j * 30, undefined, undefined, f.e, f.bare, f.by );
				y += f.tall;
				half = Math.max( half, f.w / 2 );
			} );
			if ( more > 0 ) {
				const label = '+' + more + ' more', w = 16 + wide( label, FONT.pill );
				sc.pills.set( 'm' + lineKey( u, v ) + '.more', { stands: 'piece', x: both ? X : X - 14 - w / 2, y: y + 14, w, label, more: true, u, v, o: 1, delay: 320 } );
			}
		}
		hops.push( { k, u, v, A, B, len, mid, half: both ? half : 0 } );
	}
	// The other ways across, to the left: each on an arc of its own from the top to the bottom, far enough out that
	// its pickers and their names are clear of what is at their height already, and of what the hops say.
	const leftRoom = X - x0 - 6, level = Array.from( { length: n }, ( x, i ) => [ c[ i ] ] );
	const rowsOf = [];
	// (A way longer than the one down the line, K.routes' `more`, has more pickers than it has: each stands as far
	// along their arc as they are along their own way, so at heights between those of the line's pickers. A mark's
	// `t`: how far down; `i`: which of the line's pickers it is level with, undefined on a way of another length.)
	// A name of theirs that one line would cut goes on two (Justin, #connectome, 18 Dec 2026, 19:08Z, of Jon Stickley and
	// Doc Watson with the way by Kyle Tuttle and Abigail Washburn to the left: "there's room for Abigail W... to fit on
	// two lines, but it's not getting two-lined"): each line no wider than the one line was, so the way stands no
	// further out for it. The second line goes to the side the way's arc leaves a picker toward the line: over the
	// name in the upper half, under it in the lower, half each way at the middle. (w: the name's width as written.)
	lanes.forEach( ( chain ) => {
		const Lc = chain.length - 1;
		rowsOf.push( { chain, marks: chain.slice( 1, -1 ).map( ( id, i ) => {
			const t = ( i + 1 ) / Lc, said = cut( first( id ), FONT.named, 170 ), two = said.indexOf( '…' ) >= 0 ? twoLines( first( id ), FONT.named, 170 ) : null;
			return { id, i: Lc === L ? i + 1 : undefined, t, r: R_OF( id ), label: two ? two.a : said, label2: two ? two.b : '', w: two ? two.w : wide( said, FONT.named ),
				grows: two ? ( t < 0.49 ? 'up' : ( t > 0.51 ? 'down' : '' ) ) : '', font: FONT.named };
		} ) } );
	} );
	const byLevel = Array.from( { length: n }, () => [] );
	beads.forEach( ( o ) => byLevel[ o.level ] && byLevel[ o.level ].push( o.id ) );
	for ( let j = 0; byLevel.some( ( list ) => list[ j ] !== undefined ); j++ ) {      // a bead lane: one from each hop's height
		rowsOf.push( { marks: byLevel.map( ( list, i ) => {
			const label = list[ j ] === undefined ? '' : cut( first( list[ j ] ), FONT.bead, 150 );
			return list[ j ] === undefined ? null : { id: list[ j ], i, t: i / L, r: 5, bead: true, label, w: wide( label, FONT.bead ), font: FONT.bead };
		} ).filter( Boolean ) } );
	}
	let hLast = 0, ways = 1, beadsPut = 0, short = 0;                // short: by how much the first way that had no room was short of it
	const lanesDrawn = [];
	// walls: what is written at a height that is not one of the line's own pickers' (a longer way's picker, and their
	// name): { t, reach, band }, how far left of the line is taken there, and from what height to what (band: a name
	// of two lines is a line taller, the way it grows). A mark keeps clear of whatever is written within a line's
	// height of it; and a way's arc passes to the left of every name it has no picker of its own beside: of a name
	// of two lines, at its top and at its foot (fOver). bands: the same heights for each of the line's own pickers,
	// and whoever is level with them.
	const walls = [], drop = B0.y - A0.y;
	const bandOf = ( mk ) => {
		const y = A0.y + mk.t * drop, lh = mk.label2 ? tx( NAME_LH.named ) : 0, up = mk.grows === 'up' ? lh : ( mk.grows === 'down' ? 0 : lh / 2 );
		return { y1: y - tx( 12 ) - up, y2: y + tx( 12 ) + lh - up };
	};
	const bands = c.map( ( id, j ) => bandOf( { t: j / L } ) );
	const beside = ( b1, b2 ) => b1.y1 < b2.y2 + 6 && b2.y1 < b1.y2 + 6;
	// the least of an arc's reach over a name's height: an arc is nearest the line at whichever end of the name is nearer an end of the way
	const fOver = ( band ) => Math.min( ...[ band.y1, band.y2 ].map( ( y ) => fAt( Math.max( 0.02, Math.min( 0.98, ( y - A0.y ) / drop ) ) ) ) );
	for ( const row of rowsOf ) {
		let hh = hLast ? hLast + 26 : Math.max( 40, ...hops.map( ( hp ) => ( hp.half + 12 ) / fAt( ( hp.k + 0.5 ) / L ) ) );
		row.marks.forEach( ( mk ) => {
			if ( mk.i !== undefined ) {
				hh = Math.max( hh, ( edge[ mk.i ] + mk.r + 4 ) / fAt( mk.t ) );
			} else {
				edge.forEach( ( e, j ) => {
					if ( j > 0 && j < L && beside( bands[ j ], bandOf( mk ) ) ) {
						hh = Math.max( hh, ( e + mk.r + 4 ) / fAt( mk.t ) );
					}
				} );
			}
			walls.forEach( ( w ) => {
				if ( beside( w.band, bandOf( mk ) ) ) {
					hh = Math.max( hh, ( w.reach + mk.r + 4 ) / fAt( mk.t ) );
				}
			} );
		} );
		if ( row.chain ) {
			walls.forEach( ( w ) => {
				hh = Math.max( hh, ( w.reach - 10 ) / ( w.two ? fOver( w.band ) : fAt( w.t ) ) );
			} );
			for ( let j = 1; j < L && row.chain.length - 1 !== L; j++ ) {
				hh = Math.max( hh, ( edge[ j ] - 10 ) / fAt( j / L ) );
			}
		}
		const reach = Math.max( ...row.marks.map( ( mk ) => hh * fAt( mk.t ) + mk.r + 12 + mk.w ) );
		if ( reach > leftRoom ) {
			if ( row.chain ) {
				short = short || reach - leftRoom;
				continue;                                                // a way with a long name on it; a bead may still go
			}
			break;
		}
		hLast = hh;
		const lane = ways;
		row.marks.forEach( ( mk ) => {
			const t = mk.t, p = K.onArc( A0, B0, -hh, t ), took = hh * fAt( t ) + mk.r + 20 + mk.w, band = bandOf( mk );
			if ( mk.i !== undefined ) {
				edge[ mk.i ] = took;
				bands[ mk.i ] = { y1: Math.min( bands[ mk.i ].y1, band.y1 ), y2: Math.max( bands[ mk.i ].y2, band.y2 ) };
			} else {
				walls.push( { t, reach: took, band, two: !!mk.label2 } );
				edge.forEach( ( e, j ) => {
					if ( j > 0 && j < L && beside( bands[ j ], band ) ) {
						edge[ j ] = Math.max( e, took );                     // level with one of the line's pickers after all
					}
				} );
			}
			if ( mk.bead ) {
				beadsPut++;
				addNode( sc, mk.id, p, 'dot', { tight: true, r: 5, delay: 360, o: 1, label: mk.label, at: { x: -10, y: 3.5, anchor: 'end' } } );
				// one a hop from an end hangs from it by this arc; any other tie of theirs to someone in sight lies faint behind
				for ( const [ near, t1, t2 ] of [ [ level[ mk.i - 1 ], 0, t ], [ level[ mk.i + 1 ], t, 1 ] ] ) {
					const best = near.filter( ( u ) => G.adj[ u ].has( mk.id ) ).sort( ( u, v ) => K.loudness( G.adj[ v ].get( mk.id ) ) - K.loudness( G.adj[ u ].get( mk.id ) ) )[ 0 ];
					if ( best !== undefined ) {
						const along = best === c[ 0 ] || best === c[ L ];
						addLine( sc, best, mk.id, G.adj[ best ].get( mk.id ), { o: along ? 0.5 : FAINT * 0.6, quiet: true, fine: true, role: 'leg', c: mk.id, delay: 380,
							bow: along ? K.arcBow( A0, B0, -hh, t1, t2 ) : undefined } );
					}
				}
			} else {
				addNode( sc, mk.id, p, 'named', { side: 'left', label: mk.label, label2: mk.label2, grows: mk.grows, delay: 120 + lane * 40, o: way.picked ? 0.6 : 1, chain: lane } );
			}
		} );
		if ( row.chain ) {
			const Lc = row.chain.length - 1;
			lanesDrawn.push( { chain: row.chain, hh, lane } );
			if ( Lc === L ) {
				row.chain.slice( 1, -1 ).forEach( ( id, i ) => level[ i + 1 ].push( id ) );
			}
			for ( let k = 0; k < Lc; k++ ) {
				const u = row.chain[ k ], v = row.chain[ k + 1 ];
				addLine( sc, u, v, G.adj[ u ].get( v ), { bow: K.arcBow( A0, B0, -hh, k / Lc, ( k + 1 ) / Lc ), o: way.picked ? 0.3 : 0.75, role: 'hop', c: k === 0 ? v : u, delay: 160 + lane * 40 } );
			}
			ways++;
		}
	}
	// Each hop's rainbow: the loudest nearest the line. To the right; and to the left too, turn about, where no other
	// way stands there: not so far out that an arc runs through a name by the line. A name stands level beside its
	// bead, so where left to right has an arc every row's height, here two or three arcs go close together (BUNCH
	// apart), their beads at different heights, each named just past the outermost of the bunch: no name is written
	// over a line, and the next bunch starts past the longest of these names.
	const BUNCH = 13, fixed = new Set( seen ), per = [];              // per: for each hop, how many set down, and of how many (othersButton)
	let round = 0, left = 0;
	// (HOPS: a hop's rainbow is a knob; those tied to both of a pair with a line of their own are the view itself)
	const wholes = hops.map( ( hp ) => ( one && way.fan ? way.fan : ( HOPS || one ? K.mutuals( G, hp.u, hp.v ) : [] ) ).filter( ( m ) => !fixed.has( m.id ) ) );
	// The bands among them first, on whichever hop, nearest the line and to its right (sideCrews).
	const crews = crewsOf( c, wholes );
	hops.forEach( ( hp, k ) => {
		hp.first0 = Math.max( 30, hp.half + 18 );
		hp.most = Math.round( ( one ? ( both ? 30 : 12 ) : ( both ? 12 : 8 ) ) * big );
		hp.crew = sideCrews( sc, hp.A, hp.B, hp.u, hp.v, wholes[ k ], crews[ k ], ( opts.skips || [] )[ k ] || 0, hp.first0, x0 + cw - X - 10, hp.most, 380 + k * 40, [], one ? null : [ hp.u, hp.v ] );
		hp.crew.put.forEach( ( id ) => seen.add( id ) );
	} );
	for ( const hp of hops ) {
		// another turn begins further into the hop's own list; whoever an earlier hop set down this turn is passed over
		const whole = hp.crew.list, turnedList = fromSkip( whole, ( opts.skips || [] )[ hp.k ] || 0 ), list = turnedList.filter( ( m ) => !seen.has( m.id ) );
		const first0 = hp.first0, most = hp.most;
		// a bunch's heights: one for every 90 of a long hop, up to eight (8 * wd), the middle ones first. Where the words are bigger
		// than a screen's (a picture; the wheel far out) the frame was asked to hold more: one for every 90 / wd, and
		// never more than one for every tx( 24 ), which keeps a name clear of the next (Justin, #connectome, 4 Dec 2026, 18:30Z: "for picture
		// mode, I think we can still make the text about 25% bigger per zoom level": at 90 a hop named two where its
		// length had room for five, and the names it could not stack went to a second bunch the paper had no width for)
		const high = Math.min( Math.round( 8 * wd ), Math.floor( hp.len / Math.max( tx( 24 ), 90 / wd ) ) );
		const ts = high >= 4 ? Array.from( { length: high }, ( x, i ) => 0.24 + 0.52 * i / ( high - 1 ) ).sort( ( p, q ) => Math.abs( p - 0.5 ) - Math.abs( q - 0.5 ) ) :
			( hp.len >= 420 ? [ 0.5, 0.33, 0.67 ] : ( hp.len >= 150 ? [ 0.39, 0.61 ] : [ 0.5 ] ) );
		const sides = [ { sg: 1, h: hp.crew.h, room: x0 + cw - X - 10, on: true },
			{ sg: -1, h: first0, room: Math.min( leftRoom - 4, hp.len * ( one ? 0.8 : 0.5 ) ), on: both && !walled } ];
		let put = hp.crew.put.length, turn = 0, rest = list.slice();
		while ( rest.length && put < most && sides.some( ( sd ) => sd.on ) ) {
			const sd = sides[ turn % 2 ].on ? sides[ turn % 2 ] : sides[ ( turn + 1 ) % 2 ];
			turn++;
			// as many of the next few as this bunch has heights for and the side has width for
			// (each name stands past the bunch's outermost arc, so it is asked whether it fits past the outermost there may be:
			// asked past its own arc, a name set down early in a bunch of eight ran off the frame's edge)
			// A bunch of fewer leaves its names more width: where the side is too narrow for a bunch of all its heights
			// (bigger words on a narrow paper), the bunch that names the most is the one drawn; and a name the room is
			// short for by a few letters is cut to it, down to twelve letters, where it was left out whole.
			let bunch = [];
			const cap = Math.min( ts.length, most - put, rest.length ), said = ( label, room ) => label.indexOf( '…' ) < 0 || label.indexOf( '…' ) >= 12 || room >= nameW;
			for ( let tries = cap; tries >= 1 && bunch.length < tries; tries-- ) {
				// (a name's room is what is left past the bunch's outermost arc at its own height, where the arc is nearer the
				// line than at its middle. Each takes, of the heights still free, the one with the least room that holds its
				// name whole, so the loudest are not passed over for want of the widest place; else the roomiest, cut to it.)
				const outer = sd.h + ( tries - 1 ) * BUNCH, free = ( tries === 1 ? [ 0.5 ] : ts.slice( 0, tries ) ).map( ( t ) => ( { t, room: sd.room - outer * fAt( t ) - 12 } ) );
				const got = [];
				for ( const m of ( outer <= sd.room * ( sd.sg > 0 ? 1 : 0.75 ) ? rest : [] ) ) {      // (past a band's name an arc may run off the frame where its own name wouldn't)
					if ( !free.length ) {
						break;
					}
					const whole = cut( first( m.id ), FONT.bead, nameW ), w = wide( whole, FONT.bead );
					free.sort( ( p, q ) => p.room - q.room );
					let at = free.findIndex( ( f ) => f.room >= w ), label = whole;
					if ( at < 0 ) {
						at = free.length - 1;
						label = free[ at ].room > 30 ? cut( first( m.id ), FONT.bead, free[ at ].room ) : '';
						if ( !label || !said( label, free[ at ].room ) || wide( label, FONT.bead ) > free[ at ].room ) {
							continue;
						}
					}
					got.push( { m, label, w: wide( label, FONT.bead ), t: free[ at ].t } );
					free.splice( at, 1 );
				}
				if ( got.length > bunch.length ) {
					bunch = got;
				}
			}
			if ( !bunch.length ) {
				sd.on = false;                                           // nobody left whose name goes here
				continue;
			}
			const outer = sd.h + ( bunch.length - 1 ) * BUNCH;
			bunch.forEach( ( x, j ) => {
				const hh = sd.h + j * BUNCH, t = x.t, p = K.onArc( hp.A, hp.B, sd.sg * hh, t ), delay = 380 + hp.k * 40 + put * 25;
				seen.add( x.m.id );
				addNode( sc, x.m.id, p, 'dot', Object.assign( { tight: true, r: 4, delay, o: 1, label: x.label,
					at: { x: sd.sg * ( ( outer - hh ) * fAt( t ) + 9 ), y: 3.5, anchor: sd.sg > 0 ? 'start' : 'end' } }, one ? null : { span: [ hp.u, hp.v ] } ) );
				const leg = { o: 0.85, fine: true, role: 'leg', c: x.m.id, delay: delay + 30 };
				addLine( sc, hp.u, x.m.id, x.m.ta, Object.assign( { bow: K.arcBow( hp.A, hp.B, sd.sg * hh, 0, t ) }, leg ) );
				addLine( sc, x.m.id, hp.v, x.m.tb, Object.assign( { bow: K.arcBow( hp.A, hp.B, sd.sg * hh, t, 1 ) }, leg ) );
				put++;
			} );
			rest = rest.filter( ( m ) => !seen.has( m.id ) );
			// the next bunch: clear of each of these names at its own height
			sd.h = outer + Math.max( ...bunch.map( ( x ) => ( x.w + 21 ) / fAt( x.t ) ) );
		}
		round += put;
		left += list.length + hp.crew.put.length - put;
		let on = 0;
		while ( on < turnedList.length && seen.has( turnedList[ on ].id ) ) {
			on++;                                                    // in sight, down to the first who is not
		}
		per[ hp.k ] = { put, of: whole.length, on: put ? Math.max( 1, on ) : 0 };
	}
	// The other ways say what their hops are too (Justin, #connectome, 4 Dec 2026, 08:20Z: "I wish some of the hop lines
	// (ie, those on the left or bottom) had pills naming the show/record/track"): a pill of one line on the hop's own
	// arc, where it is clear of every circle, name and pill set down by now; a hop with no such place says nothing.
	/** Every circle, name and pill set down by now, as boxes; a pill's box knows its pill. */
	const takenNow = () => {
		const taken = [];
		for ( const d of sc.nodes.values() ) {
			const R = d.kind === 'dot' ? d.r : ( d.kind === 'subject' ? 24 : R_OF( d.id ) ), font = d.kind === 'subject' ? FONT.subject : ( d.kind === 'named' ? FONT.named : FONT.bead );
			const w = d.label ? Math.max( wide( d.label, font ), d.label2 ? wide( d.label2, font ) : 0 ) : 0, th = tx( d.kind === 'dot' ? 8 : 12 ), ax = d.at ? d.at.x : -R - 12, end = d.at ? d.at.anchor === 'end' : true;
			// (a name of two lines: a line taller, upward, downward or half each way, as draw.node sets it)
			const lh = d.label2 ? tx( NAME_LH[ d.kind === 'subject' ? 'subject' : 'named' ] ) : 0, up = d.grows === 'up' ? lh : ( d.grows === 'down' ? 0 : lh / 2 );
			taken.push( { x1: d.x - R - 3, y1: d.y - R - 3, x2: d.x + R + 3, y2: d.y + R + 3 } );
			if ( w ) {
				taken.push( { x1: d.x + ax - ( end ? w : 0 ) - 4, y1: d.y - th - up, x2: d.x + ax + ( end ? 0 : w ) + 4, y2: d.y + th + lh - up } );
			}
		}
		for ( const q of sc.pills.values() ) {
			taken.push( { x1: q.x - q.w / 2 - 4, y1: q.y - pillHalf( q ) - 3, x2: q.x + q.w / 2 + 4, y2: q.y + pillHalf( q ) + 3, q } );
		}
		return taken;
	};
	if ( lanesDrawn.length ) {
		const taken = takenNow();
		const free = ( box ) => box.x1 >= x0 + 4 && !taken.some( ( q ) => box.x1 < q.x2 && box.x2 > q.x1 && box.y1 < q.y2 && box.y2 > q.y1 );
		const room = wd * Math.max( 110, Math.min( 190, leftRoom * 0.4 ) );
		for ( const ln of lanesDrawn ) {
			for ( let k = 0, Lc = ln.chain.length - 1; k < Lc; k++ ) {
				const u = ln.chain[ k ], v = ln.chain[ k + 1 ], tie = G.adj[ u ].get( v );
				let done = false;
				for ( const part of [ 1, 0.75, 0.55 ] ) {
					const fit = pillsFor( tie, room * part, 1, undefined, undefined, part < 0.6, false );
					for ( const f of ( fit.shown.length ? [ 0.5, 0.4, 0.6, 0.32, 0.68 ] : [] ) ) {
						const p = K.onArc( A0, B0, -ln.hh, ( k + f ) / Lc ), box = { x1: p.x - fit.used / 2 - 3, y1: p.y - PILL1(), x2: p.x + fit.used / 2 + 3, y2: p.y + PILL1() };
						if ( free( box ) ) {
							taken.push( box );
							placePills( sc, u, v, tie, p.x - room * part / 2, p.x + room * part / 2, p.y, 1, way.picked ? 0.45 : 1, 300 + ln.lane * 40, undefined, undefined, undefined, part < 0.6, false );
							done = true;
							break;
						}
					}
					if ( done ) {
						break;
					}
				}
			}
		}
	}
	// And last, the way's own shows: each on two lines where its taller pill, no wider than it is, is clear of
	// everything set down, the other ways' pills too, and of its hop's two pickers.
	if ( late.length ) {
		const taken = takenNow();
		for ( const m of late ) {
			const was = pillsFor( m.tie, pillRoom, 1, undefined, m.e, m.bare, 'artist' ).shown[ 0 ];
			const q = was ? sc.pills.get( 'm' + lineKey( m.u, m.v ) + '.' + was.e.m ) : null;
			const now = q && was.glyph === 'show' ? pillsFor( m.tie, q.w, 1, undefined, m.e, m.bare, true ).shown[ 0 ] : null;
			if ( !now || !now.wrap || now.e !== was.e || now.w > q.w + 0.5 ) {
				continue;
			}
			const box = { x1: q.x - now.w / 2 - 4, y1: q.y - PILL2() - 3, x2: q.x + now.w / 2 + 4, y2: q.y + PILL2() + 3 };
			if ( box.y1 >= m.top && box.y2 <= m.bottom && !taken.some( ( t ) => t.q !== q && box.x1 < t.x2 && box.x2 > t.x1 && box.y1 < t.y2 && box.y2 > t.y1 ) ) {
				Object.assign( q, { label: now.label, byline: now.byline, wrap: true, w: now.w } );
				Object.assign( taken.find( ( t ) => t.q === q ), box );
			}
		}
	}
	// the road to a middle the way doesn't pass: down and to the left of where it turns, each step named to its own left
	const foot = way.spur && way.spur.length ? sc.nodes.get( 'p' + way.spur[ 0 ] ) : null;
	( foot ? way.spur.slice( 1 ) : [] ).forEach( ( id, k ) => {
		const from = way.spur[ k ];
		addNode( sc, id, { x: Math.max( x0 + 60, foot.x - ( k + 1 ) * 40 ), y: Math.min( H - 16, foot.y + ( k + 1 ) * 36 ) }, 'named',
			{ side: 'left', label: cut( first( id ), FONT.named, Math.max( 50, gutter - 80 - k * 40 ) ), delay: 240 } );
		addLine( sc, from, id, G.adj[ from ].get( id ), { role: 'hop', emph: true, c: id, delay: 260 } );
	} );
	return { round, left, ways, per, beads: beadsPut, short, lanes: lanesDrawn.map( ( ln ) => ln.chain ) };
}

/**
 * Two pickers, top to bottom (uprightWay): what they share on the line between them, and those tied to both on arcs
 * either side of it; three hops apart or more, the ways between them as farScene has them: the lit one down the
 * line, each hop with its own rainbow to the right, the other ways and whoever else is on a shortest way to the left.
 */
function uprightPair( a, b, rec ) {
	const { W, H } = frame(), sc = newScene();
	const whole = G.adj[ a ].get( b ) || null, all = K.mutuals( G, a, b );
	// a record asked for by its "+n": each of its tracks said, before the rest (as pairScene)
	const spread = rec !== undefined && whole ? whole.ev.find( ( e ) => e.m === rec && e.how === K.TRACK && e.songs.length > 1 ) : null;
	const tie = spread ? Object.assign( {}, whole, { ev: spread.songs.map( ( song ) => Object.assign( {}, spread, { songs: [ song ], one: song } ) )
		.concat( whole.ev.filter( ( e ) => e !== spread ) ) } ) : whole;
	// no wider than 1500, or than 1.6 times as wide as the frame is tall where that is more: a tall frame's arcs reach out as far as they rise
	const cw = Math.min( W, Math.max( 1500, Math.round( H * 1.6 ) ) );
	// a narrow column draws one way and no other (uprightWay's `both`): there a turn is the next way down the line
	// Two with nothing of their own together and few tied to both (TRUNK_MOST; in a narrow column, one) are drawn as
	// two far apart are: the loudest way by one picker down the line, its two hops said, a rainbow by each, and the
	// other ways to the left, the longer ones among them (LONGER). They were a line with nothing on it and a bead
	// beside it (Justin, #connectome, 18 Dec 2026, 17:59Z, of Skyler Golden and Béla Fleck: "it shows on the single
	// line of their connection through Sam Grisman"). With more tied to both, they fan out either side as before.
	const ask = cw >= 620 ? longerAsk() : null;                      // a narrow column draws the one way
	const trunk = !tie && all.length > 0 && all.length <= ( cw >= 620 ? TRUNK_MOST : 1 );
	const far = !tie && ( !all.length || trunk ), r = far ? K.routes( G, a, b, cw >= 620 ? ( cw >= 1200 ? 4 : 3 ) : 1, turnNow, ask ) : null;
	if ( far && !r ) {
		return ladderScene( a, b, W, H, sc );                        // no way between them: it says so
	}
	let way = { chain: [ a, b ], spur: [], tie, fan: all };
	const every = [];                                                // whoever else is on a shortest way (far)
	if ( far ) {
		// the way chosen takes the line (a click on a picker of another way: choose), as in farScene
		let on = r.chains.findIndex( ( ch ) => ch.includes( sel.picker ) );
		if ( on < 0 ) {
			on = 0;
			sel.picker = null;
		}
		const most = Math.max( ...r.others.map( ( lv ) => lv.length ), 0 );
		for ( let k = 0; k < most; k++ ) {                                // a few from each hop in turn
			r.others.forEach( ( lv, i ) => lv[ k ] !== undefined && every.push( { id: lv[ k ], level: i + 1 } ) );
		}
		// (a longer way chosen for the line has no heights the beads of the shortest ways are level with)
		way = { chain: r.chains[ on ], spur: [], others: r.chains.filter( ( ch, i ) => i !== on ), beads: r.chains[ on ].length === r.hops + 1 ? every.slice( 0, 40 ) : [], picked: sel.picker !== null };
	}
	// Asked for outright (LONGER 1 or 2), the longer ways stand to the left of a pair's own line too, and those tied
	// to both keep to its right: a way by two pickers, and by three.
	let roundTurns = 1;
	if ( !far && ask && ask.sure && !spread ) {
		const by2 = K.stretches( G, a, b, 3, ask.longer > 1 ? 1 : 2, [], turnNow ), by3 = ask.longer > 1 ? K.stretches( G, a, b, 4, 1, by2.flat(), turnNow ) : [];
		way.others = by2.concat( by3 );
		roundTurns = Math.max( by2.turns, by3.turns || 1 );
	}
	const draw = ( scene, skips ) => uprightWay( scene, way, ( W - cw ) / 2, cw, H, { rabbit: true, skips } );
	// where more are on a shortest way than have a place, another turn begins a roomful further into them (as farScene)
	const fit = far && turnNow && every.length ? draw( newScene(), [] ).beads : 0;
	if ( fit && fit < every.length ) {
		way.beads = K.turned( every, 0, fit, turnNow ).slice( 0, 40 );
	}
	const got = draw( sc, turnSkips( ( skips ) => draw( newScene(), skips ).per ) );
	sc.upright = true;
	sc.head = [ nameLink( a ), ' and ', nameLink( b ), othersButton( a, b, rec, got.per, far ? r.turns : roundTurns, far && got.beads ? every.length - got.beads : 0 ) ];
	sc.sub = far ? [ h( 'b', null, K.plural( r.hops, 'hop' ) + ' apart' ), ': never on one stage or one track, so far as the sources here say' ] :
		[ tie ? h( 'b', null, K.together( tie ) ) : 'nothing together, so far as the sources here say' ];
	const longer = ( got.lanes || [] ).filter( ( ch ) => ch.length > ( far ? r.hops + 1 : 2 ) ).length;
	if ( far && got.ways > 1 ) {
		sc.sub.push( ' · ', h( 'b', null, K.plural( got.ways, 'way' ) + ' across' ), ' that share no picker' + ( longer ? `, ${ longer } of them longer` : '' ) );
	} else if ( longer ) {
		sc.sub.push( ' · ', h( 'b', null, K.plural( longer, 'way' ) + ' round' ), ', by two pickers or more' );
	}
	if ( got.round ) {
		sc.sub.push( ' · ', h( 'b', null, K.plural( got.round, 'picker' ) ), far ? ' tied to both ends of a hop' : ' tied to both' + ( got.left ? ', of ' + ( got.round + got.left ) : '' ) );
	}
	if ( far ) {
		sc.chain = way.chain;
		sc.routes = r;
	}
	return sc;
}

/*
 * A more complex relationship (Justin, #connectome, 3 Dec 2026, 04:20Z: "allow any number of triples, with the first
 * and last field behaving as the others currently do (and with the second optional), but with the middle field
 * acting as a 'by way of' field, showing you the all of the multi-hop rainbows involving that third person. If you
 * specify more than one triple, they graph independently (ie, follow the relations according to priority) but then
 * also show lines between each other").
 *
 * Each relationship is a way of its own across the frame, one under another: from its start to its end by way of
 * its middle (K.byWay: the first way to the middle and the first way on, each by priority), drawn as the lit way
 * of two far pickers is (farScene): its pickers named under it, what each hop's two share said on the hop, and
 * over each hop its own rainbow, those tied to both its ends. A middle up a road the way comes back down stands
 * off the way, on that road, under it. Then the lines between the ways: every tie between a picker of one and a picker of
 * another, thin, and found by a pointer like any other; and a picker who is on two of them is set down on each,
 * with a thin ink line from the one to the other. Top to bottom (UP), each way is a column (uprightWay), side by
 * side, and the lines between them run across.
 */
const X_WEB = 60;                // the most lines drawn between the ways: the loudest
/**
 * One way's drawing (sub), set down in the whole one (sc) as way i of it, dy lower: anything already there by its
 * name goes under a name of its own, with a thin ink line from the one to the other; `one`, the picker all the ways
 * share (hubWays), is there once and is nobody's second. Returns the way's pickers, each with the name they stand by.
 */
function setDown( sc, sub, i, dy, one ) {
	const named = new Map(), mine = new Map();
	for ( const [ k, d ] of sub.nodes ) {
		if ( one !== undefined && k === 'p' + one ) {
			if ( !sc.nodes.has( k ) ) {
				sc.nodes.set( k, d );
			}
			continue;                                                // the one in the middle: no line between the ways is theirs
		}
		const nk = sc.nodes.has( k ) ? k + '~' + i : k;
		named.set( k, nk );
		d.y += dy;
		if ( nk !== k ) {
			d.is = nk;
			d.rabbit = false;
			sc.lines.set( 'same' + nk, { a: k, b: nk, same: d.id, stands: 'thread', role: 'web', who: [ d.id ], w: 3.2, o: 0.55, delay: 420 } );
		}
		if ( d.stands === 'picker' && !d.span ) {
			mine.set( d.id, nk );
		}
		sc.nodes.set( nk, d );
	}
	for ( const [ k, d ] of sub.lines ) {
		d.a = named.get( d.a ) || d.a;
		d.b = named.get( d.b ) || d.b;
		if ( d.pts && dy ) {
			d.pts = d.pts.map( ( p ) => ( { x: p.x, y: p.y + dy } ) );
		}
		sc.lines.set( sc.lines.has( k ) ? k + '~' + i : k, d );
	}
	sc.banded = sc.banded || sub.banded;
	for ( const [ k, d ] of sub.pills ) {
		d.y += dy;
		sc.pills.set( sc.pills.has( k ) ? k + '~' + i : k, d );
	}
	return mine;
}

/*
 * Several ways by one picker (Justin, #connectome, 8 Dec 2026, 22:55Z, of Aoife O'Donovan to Molly Tuttle, Wila
 * Frank to Sierra Hull and Sharon Gilchrist to Erinn Peet-Lukes, each by way of Lindsay Lou: "we see three different
 * nodes for Lindsay. Is there a way for the chart to detect this and put her at the center of all three?"). Where
 * every way passes one picker (K.hubOf), that picker stands once, in the middle of the frame, and each way runs
 * through them: its start at the left, its end at the right, one way under another as before, so its two halves are
 * two arms out from the middle (the middle of the frame, or nearer the side whose arms have fewer hops: hubRoom). A way that begins or ends at the one in the middle has the one arm, on the side
 * with fewer. On each arm, as on a way of its own: its pickers, what each hop's two share said on the hop, and each
 * hop's rainbow, those tied to both its ends. The rainbows of the ways over the middle stand up from their arms and
 * those of the ways under it hang down, so each has the frame's edge or the room between two arms; a picker
 * between is named on the arm's other side. Nobody is in two rainbows.
 *
 * hubRoom: where things go, or null in a frame without the room (under 700px wide, or a way's share of its height
 * under 84), where the ways are drawn one under another as they were.
 *
 * Top to bottom too, and so in a tall picture (Justin, #connectome, 9 Dec 2026, 00:14Z: "the "one lindsay" mode is
 * great. But it doesn't seem to work for top-to-bottom or for picture export"): the ways stand side by side, each
 * start at the top with its name over it and each end at the foot with its name under it, and the arms run down
 * to the middle and down from it. The ways left of the middle have their rainbows to the left, those right of it
 * to the right. An arm that stands steeper than it lies has its hops' rainbows as a way drawn top to bottom has
 * them (sideLens): names level beside their beads. Null where a way's share of the width is under 120 or the frame
 * under 480 high, where the ways keep their columns.
 */
function hubRoom( rows, hub, W, H ) {
	// A frame too narrow for the ways to lie across it (a phone; a square picture of few steps) has them stand down
	// it, where they have the room that way: the picker once in the middle says more than which way the ways run.
	return hubRoomAs( rows, hub, W, H, UP ) || ( UP ? null : hubRoomAs( rows, hub, W, H, true ) );
}
function hubRoomAs( rows, hub, W, H, up ) {
	// Left to right the ways lie one under another, their ends at the frame's left and right; top to bottom (UP) they
	// stand side by side, their ends at its top and its foot, each end's name over it or under it.
	const n = rows.length, TOP = 26, BOTTOM = 40, slot = up ? ( W - 16 ) / n : ( H - TOP - BOTTOM ) / n;
	if ( up ? ( slot < 120 || H < 480 ) : ( W < 700 || slot < 84 ) ) {
		return null;
	}
	const nameOf = ( id ) => cut( K.clip( first( id ), NAME_MOST ), FONT.subject, up ? Math.max( 80, slot - 16 ) : Math.max( 96, W * 0.2 ) );
	let lefts = 0, rights = 0;
	const arms = rows.map( ( row, i ) => {                           // each arm from its end in to the middle
		const c = row.chain, at = c.indexOf( hub );
		if ( at > 0 && at < c.length - 1 ) {
			return { i, left: c.slice( 0, at + 1 ), right: c.slice( at ).reverse() };
		}
		const ids = at ? c : c.slice().reverse(), left = lefts <= rights;
		lefts += left ? 1 : 0;
		rights += left ? 0 : 1;
		return left ? { i, left: ids, right: null } : { i, left: null, right: ids };
	} );
	const widest = ( side ) => Math.max( 0, ...arms.filter( ( a ) => a[ side ] ).map( ( a ) => wide( nameOf( a[ side ][ 0 ] ), FONT.subject ) ) );
	// Top to bottom an end's name has its way's share of the width and no more: one that would be cut goes on two
	// lines, and the ends at that edge stand a line further in for it.
	const two = ( id ) => ( up && nameOf( id ).indexOf( '…' ) >= 0 ? twoLines( first( id ), FONT.subject, Math.max( 80, slot - 16 ) ) : null );
	const lines = ( side ) => ( arms.some( ( a ) => a[ side ] && two( a[ side ][ 0 ] ) ) ? tx( NAME_LH.subject ) : 0 );
	// where the first ends stand and where the last, along the ways: clear of their names, and at the foot of the key's button
	const from = up ? 36 + tx( 22 ) + lines( 'left' ) : widest( 'left' ) + 46, to = up ? H - 42 - tx( 22 ) - lines( 'right' ) - ( PIC ? 0 : 38 ) : W - widest( 'right' ) - 46;
	if ( to - from < 400 ) {
		return null;
	}
	// The middle stands in the frame's middle where the arms either side have as many hops; where one side's longest
	// arm has more, it has more of the room, as the root of its hops (three hops to one: 63 parts in 100), so a
	// way of four hops keeps hops long enough to say what they are. Never under 190px a side (170 top to bottom).
	const hops = ( side ) => Math.sqrt( Math.max( 1, ...arms.filter( ( a ) => a[ side ] ).map( ( a ) => a[ side ].length - 1 ) ) );
	const even = hops( 'left' ) === hops( 'right' ), least = up ? 170 : 190;
	const along = Math.max( from + least, Math.min( to - least, even ? ( up ? ( from + to ) / 2 : W / 2 ) : from + ( to - from ) * hops( 'left' ) / ( hops( 'left' ) + hops( 'right' ) ) ) );
	const cross = ( i ) => ( up ? 8 + slot * ( i + 0.5 ) : TOP + slot * ( i + 0.5 ) ), mid = up ? W / 2 : TOP + ( H - TOP - BOTTOM ) / 2;
	return { up, arms, nameOf, two, cross,
		C: up ? { x: mid, y: along } : { x: along, y: mid },
		at: ( i, side ) => ( up ? { x: cross( i ), y: side === 'left' ? from : to } : { x: side === 'left' ? from : to, y: cross( i ) } ),
		// how far a rainbow may stand off a point of the outermost way, toward the frame's edge on side c of the middle
		edge: ( M, c ) => ( up ? ( c < 0 ? M.x - 14 : W - M.x - 14 ) : ( c < 0 ? M.y - TOP - 14 : H - 60 - M.y - tx( 14 ) ) ) };
}
/**
 * A hop's rainbow on an arm that runs more down the frame than across it (hubWays, top to bottom): as a way drawn
 * top to bottom has them (uprightWay). A name stands level beside its bead, so arcs go two to eight close together
 * (BUNCH apart), their beads at different heights, each named just past the outermost of the bunch; the next bunch
 * starts past the longest of those names. From A to B with the rainbow on the left of that way; `half`, how far what
 * the hop says reaches off its line; `room`, how far off the line the last name may end; `used`, whoever has a place
 * already; `taken`, the boxes of what is set down, which no name here is written on; `crews`, the bands in the list, which
 * go first (sideCrews); `hold`, whoever another hop's band is keeping; `skip`, how far into the list this turn begins.
 * Returns how many were set down.
 */
function sideLens( sc, A, B, u, v, whole, half, room, most, used, delay0, taken, skip = 0, crews = [], hold = new Set() ) {
	const free = ( b ) => !taken.some( ( q ) => b.x1 < q.x2 && b.x2 > q.x1 && b.y1 < q.y2 && b.y2 > q.y1 );
	const len = Math.hypot( B.x - A.x, B.y - A.y ) || 1, lean = Math.max( 0.6, Math.abs( B.y - A.y ) / len ), fAt = ( t ) => 4 * t * ( 1 - t );
	const wd = Math.max( 1, T / TEXT ), nameW = wd * 150, BUNCH = 13, sg = B.y > A.y ? 1 : -1;      // the left of a way down the frame is its right on the page
	const high = Math.min( Math.round( 8 * wd ), Math.floor( len * lean / Math.max( tx( 24 ), 90 / wd ) ) );
	const ts = high >= 4 ? Array.from( { length: high }, ( x, i ) => 0.24 + 0.52 * i / ( high - 1 ) ).sort( ( p, q ) => Math.abs( p - 0.5 ) - Math.abs( q - 0.5 ) ) :
		( len >= 420 ? [ 0.5, 0.33, 0.67 ] : ( len >= 150 ? [ 0.39, 0.61 ] : [ 0.5 ] ) );
	const said = ( label ) => label.indexOf( '…' ) < 0 || label.indexOf( '…' ) >= 12;
	const crew = sideCrews( sc, A, B, u, v, whole, crews, skip, Math.max( 30, half + 18 ), room, most, delay0, taken );
	crew.put.forEach( ( id ) => used.add( id ) );
	crews.forEach( ( c ) => c.members.forEach( ( m ) => hold.delete( m.id ) ) );
	let h = crew.h, put = crew.put.length, rest = fromSkip( crew.list, skip ).filter( ( m ) => !used.has( m.id ) && !hold.has( m.id ) );
	while ( rest.length && put < most ) {
		let bunch = [];
		const cap = Math.min( ts.length, most - put, rest.length );
		for ( let tries = cap; tries >= 1 && bunch.length < tries; tries-- ) {
			const outer = h + ( tries - 1 ) * BUNCH, free = ( tries === 1 ? [ 0.5 ] : ts.slice( 0, tries ) ).map( ( t ) => ( { t, room: room - outer * fAt( t ) / lean - 12 } ) );
			const got = [];
			for ( const m of ( crew.put.length && outer > room ? [] : rest ) ) {      // (nor an arc past a band's name, off into the next arm's room)
				if ( !free.length ) {
					break;
				}
				const whole = cut( first( m.id ), FONT.bead, nameW ), w = wide( whole, FONT.bead );
				free.sort( ( p, q ) => p.room - q.room );
				let at = free.findIndex( ( f ) => f.room >= w ), label = whole;
				if ( at < 0 ) {
					at = free.length - 1;
					label = free[ at ].room > 30 ? cut( first( m.id ), FONT.bead, free[ at ].room ) : '';
					if ( !label || !said( label ) || wide( label, FONT.bead ) > free[ at ].room ) {
						continue;
					}
				}
				got.push( { m, label, w: wide( label, FONT.bead ), t: free[ at ].t } );
				free.splice( at, 1 );
			}
			if ( got.length > bunch.length ) {
				bunch = got;
			}
		}
		if ( !bunch.length ) {
			break;                                                   // nobody left whose name goes here
		}
		const outer = h + ( bunch.length - 1 ) * BUNCH;
		bunch.forEach( ( x, j ) => {
			const hh = h + j * BUNCH, p = K.onArc( A, B, hh, x.t ), delay = delay0 + put * 25, ax = sg * ( ( outer - hh ) * fAt( x.t ) / lean + 9 );
			// where another arm's name or what its hop says stands already, this one waits for the next bunch out
			const name = { x1: sg > 0 ? p.x + ax - 2 : p.x + ax - x.w - 2, y1: p.y - tx( 8 ), x2: sg > 0 ? p.x + ax + x.w + 2 : p.x + ax + 2, y2: p.y + tx( 5 ) };
			if ( !free( name ) || !free( { x1: p.x - 6, y1: p.y - 5, x2: p.x + 6, y2: p.y + 5 } ) ) {
				return;
			}
			taken.push( name, { x1: p.x - 6, y1: p.y - 5, x2: p.x + 6, y2: p.y + 5 } );
			used.add( x.m.id );
			addNode( sc, x.m.id, p, 'dot', { tight: true, r: 4, delay, o: 1, label: x.label, span: [ u, v ],
				at: { x: ax, y: 3.5, anchor: sg > 0 ? 'start' : 'end' } } );
			const leg = { o: 0.85, fine: true, role: 'leg', c: x.m.id, delay: delay + 30 };
			addLine( sc, u, x.m.id, x.m.ta, Object.assign( { bow: K.arcBow( A, B, hh, 0, x.t ) }, leg ) );
			addLine( sc, x.m.id, v, x.m.tb, Object.assign( { bow: K.arcBow( A, B, hh, x.t, 1 ) }, leg ) );
			put++;
		} );
		rest = rest.filter( ( m ) => !used.has( m.id ) );
		h = outer + Math.max( ...bunch.map( ( x ) => ( x.w + 21 ) / fAt( x.t ) ) );      // the next bunch: clear of each of these names at its own height
	}
	return put;
}
function hubWays( sc, rows, hub, geo, W, H, skips ) {
	const n = rows.length, C = geo.C, up = geo.up, big = roomy( W, H ), wd = Math.max( 1, T / TEXT );
	const taken = [], used = new Set(), inSight = new Set( rows.flatMap( ( r ) => r.chain ) );
	const box = ( x1, y1, x2, y2 ) => taken.push( { x1, y1, x2, y2 } );
	const RS = ( id ) => ( P( id ).img ? 26 : ( P( id ).inst ? 22 : 13 ) );      // an end's circle, as draw.node draws it
	// Which side of the middle a way is on, across the ways: -1 over it (left of it, top to bottom), 1 under it (right
	// of it); the way through the very middle counts as over it (as right of it, top to bottom). A way's rainbows
	// stand on that side of its arms, toward the frame's edge, and the names of its pickers between on the other.
	const sideOf = ( i ) => Math.sign( i - ( n - 1 ) / 2 ) || ( up ? 1 : -1 );
	const arms = geo.arms.flatMap( ( a ) => [ [ a.left, 'left' ], [ a.right, 'right' ] ].filter( ( [ ids ] ) => ids ).map( ( [ ids, side ] ) => {
		const E = geo.at( a.i, side ), len = Math.hypot( C.x - E.x, C.y - E.y );
		return { i: a.i, ids, side, E, len, L: ids.length - 1, c: sideOf( a.i ), d: { x: ( C.x - E.x ) / len, y: ( C.y - E.y ) / len } };
	} ) );
	const hubName = geo.nameOf( hub ), hw = wide( hubName, FONT.subject ), hr = RS( hub );
	// The middle's name: every hop out of the middle has its rainbow's arcs start there, and the shorter the hop, the
	// closer they keep to the middle. So the name goes to the side whose shortest hop is the longer: over the middle
	// or under it (left of it or right of it, top to bottom); under it (right of it), where they are as long.
	const least = ( c ) => Math.min( Infinity, ...arms.filter( ( a ) => a.c === c ).map( ( a ) => a.len / a.L ) ), first1 = least( -1 ) > least( 1 );
	box( C.x - hr - 2, C.y - hr - 2, C.x + hr + 2, C.y + hr + 2 );
	if ( up ) {
		box( first1 ? C.x - hr - 14 - hw : C.x + hr + 10, C.y - tx( 12 ), first1 ? C.x - hr - 10 : C.x + hr + 14 + hw, C.y + tx( 12 ) );
	} else {
		box( C.x - hw / 2 - 3, first1 ? C.y - hr - 10 - tx( 20 ) : C.y + hr + 6, C.x + hw / 2 + 3, first1 ? C.y - hr - 4 : C.y + hr + 12 + tx( 20 ) );
	}
	const subs = rows.map( () => newScene() ), ways = [];
	// Every picker and every hop's line first, so that nothing said after is set down on one.
	for ( const arm of arms ) {
		const { i, ids, E, L, len, d } = arm, sub = subs[ i ];
		addNode( sub, hub, C, 'subject', Object.assign( { label: hubName, rabbit: !i && rows[ 0 ].chain[ 0 ] === hub }, up ? { side: first1 ? 'left' : 'right' } : { below: !first1 } ) );
		const at = ( k ) => ( { x: E.x + ( C.x - E.x ) * k / L, y: E.y + ( C.y - E.y ) * k / L } );
		const split = geo.two( ids[ 0 ] ), label = split ? split.a : geo.nameOf( ids[ 0 ] ), lw = split ? split.w : wide( label, FONT.subject ), R0 = RS( ids[ 0 ] );
		const tall = Math.max( R0, tx( 12 ) ) + 2, start = arm.side === 'left', more = split ? tx( NAME_LH.subject ) : 0;
		addNode( sub, ids[ 0 ], E, 'subject', Object.assign( { rabbit: !i && rows[ 0 ].chain[ 0 ] === ids[ 0 ], label, label2: split ? split.b : '' }, up ? { below: !start } : { side: start ? 'left' : 'right' } ) );
		if ( up ) {
			box( E.x - Math.max( R0, lw / 2 ) - 3, start ? E.y - R0 - 10 - tx( 20 ) - more : E.y - R0 - 2, E.x + Math.max( R0, lw / 2 ) + 3, start ? E.y + R0 + 2 : E.y + R0 + 12 + tx( 20 ) + more );
		} else {
			box( start ? E.x - R0 - 14 - lw : E.x - R0 - 2, E.y - tall, start ? E.x + R0 + 2 : E.x + R0 + 14 + lw, E.y + tall );
		}
		// The arm's outer side: the one of its two that looks away from the middle, across the ways.
		let out = { x: d.y, y: -d.x };
		if ( ( up ? out.x : out.y ) * arm.c < 0 ) {
			out = { x: -out.x, y: -out.y };
		}
		// Those between, each named on the side of the arm its rainbows are not: under a level arm, beside one that
		// stands straight up, and beside a sloping one where the arm runs away from the name.
		const inner = { x: -out.x, y: -out.y };
		for ( let k = 1; k < L; k++ ) {
			// (a name beside a sloping arm has the room out to the frame's edge, or top to bottom to the middle way, where
			// each picker stands a line lower than the last; under a level one, its own hop's width)
			const p = at( k ), R = R_OF( ids[ k ] ), level = Math.abs( d.y ) < 0.1, straight = Math.abs( d.x ) < 0.1, clear = !level && Math.abs( d.y ) * len / L >= tx( 18 );
			const room = up ? ( straight ? slot0( geo, n, W ) * Math.abs( p.y - C.y ) / Math.abs( E.y - C.y ) : Math.abs( C.x - p.x ) ) - R - 26 : ( inner.x > 0 ? W - 8 - p.x - R : p.x - R - 8 );
			const wideAs = Math.max( 60, Math.min( 170, clear ? room : len / L - 16 ) ), one = cut( first( ids[ k ] ), FONT.named, wideAs );
			// a name that would be cut goes on two lines, where it stands beside its picker
			const two = !level && one.indexOf( '…' ) >= 0 ? twoLines( first( ids[ k ] ), FONT.named, wideAs ) : null;
			// and one that neither holds (hard by the middle way, top to bottom) stands level on the arm's outer side,
			// whole, where its hops' rainbows part: their names keep off it
			const flip = !level && !two && one.indexOf( '…' ) >= 0;
			const name = flip ? cut( first( ids[ k ] ), FONT.named, 170 ) : ( two ? two.a : one ), w = two ? two.w : wide( name, FONT.named ), lh = two ? tx( NAME_LH.named ) : 0;
			if ( level ) {
				addNode( sub, ids[ k ], Object.assign( p, { below: true } ), 'named', { label: name, lit: true, delay: 120 } );
				box( p.x - w / 2 - 2, p.y + R + 4, p.x + w / 2 + 2, p.y + R + 10 + tx( 16 ) );
			} else {
				const east = flip ? out.x > 0 : inner.x > 0, ax = ( east ? 1 : -1 ) * ( straight || flip ? R + 6 : R * 0.75 + 4 ), ay = straight || flip ? tx( 4 ) : ( inner.y > 0 ? R * 0.75 + tx( 11 ) : -R * 0.75 - 3 );
				// (a second line goes under the first: a name over its picker starts a line higher for it)
				const y0 = ay < 0 ? ay - lh : ay;
				addNode( sub, ids[ k ], p, 'named', { label: name, label2: two ? two.b : '', lit: true, delay: 120, at: { x: ax, y: y0, anchor: east ? 'start' : 'end' } } );
				box( east ? p.x + ax - 2 : p.x + ax - w - 2, p.y + y0 - tx( 11 ), east ? p.x + ax + w + 2 : p.x + ax + 2, p.y + y0 + lh + 3 );
			}
			box( p.x - R - 2, p.y - R - 2, p.x + R + 2, p.y + R + 2 );
		}
		for ( let k = 0; k < L; k++ ) {
			addLine( sub, ids[ k ], ids[ k + 1 ], G.adj[ ids[ k ] ].get( ids[ k + 1 ] ), { o: 1, emph: true, role: 'hop', c: k === 0 ? ids[ k + 1 ] : ids[ k ], delay: 160 } );
		}
		// A rainbow stands to the left of the way from A to B (K.hopLens): the arm is read from the end that puts its
		// outer side there. An arm more across the frame than down it has its names over their beads, or under them
		// where the rainbow hangs (hopLenses); a steeper one, beside them (sideLens).
		const fwd = -out.y * d.x + out.x * d.y > 0, chain = fwd ? ids : ids.slice().reverse();
		ways.push( { sub, i, c: arm.c, out, chain, L, hop: len / L, E, steep: Math.abs( d.x ) < 0.64, halves: [],
			lay: { A: fwd ? E : C, B: fwd ? C : E, strands: [ { h: 0, marks: chain.slice( 1, -1 ).map( ( id, k ) => ( { t: ( k + 1 ) / L } ) ) } ], taken, used, under: out.y > 0 } } );
	}
	// Then what each hop's two share, on the hop.
	for ( const w of ways ) {
		const room = Math.min( 220 * wd, w.steep ? Math.max( 110, geo.up ? slot0( geo, n, W ) * 0.6 : 220 ) : w.hop - 44 );
		for ( let k = 0; k < w.L && room >= 60; k++ ) {
			const before = taken.length;
			sayHop( w.sub, w.lay, 0, k / w.L, ( k + 1 ) / w.L, w.chain[ k ], w.chain[ k + 1 ], G.adj[ w.chain[ k ] ].get( w.chain[ k + 1 ] ), room );
			w.halves[ k ] = taken.length > before ? ( taken[ taken.length - 1 ].x2 - taken[ taken.length - 1 ].x1 ) / 2 : 0;
		}
	}
	// Then each hop's rainbow, as far off its arm as the frame's edge or the next arm leaves room for.
	const per = [], every = new Set(), pt = ( A, B, t ) => ( { x: A.x + ( B.x - A.x ) * t, y: A.y + ( B.y - A.y ) * t } );
	let at = 0;
	for ( const w of ways ) {
		const A = w.lay.A, B = w.lay.B;
		const between = w.chain.slice( 0, -1 ).map( ( u, k ) => ( HOPS && w.hop >= 150 ? K.mutuals( G, u, w.chain[ k + 1 ] ).filter( ( m ) => !inSight.has( m.id ) ) : [] ) );
		between.flat().forEach( ( m ) => every.add( m.id ) );
		const rooms = between.map( ( list, k ) => {
			const M = pt( A, B, ( k + 0.5 ) / w.L );
			const closing = Math.hypot( C.x - M.x, C.y - M.y ) / Math.hypot( C.x - w.E.x, C.y - w.E.y );     // two arms are this much of their ends' distance apart here
			const next = w.i + w.c, side = next < 0 || next >= n ? geo.edge( M, w.c ) : Math.abs( geo.cross( next ) - geo.cross( w.i ) ) * closing - 46;
			// and not past the middle, along the ways: the arm on the middle's other side has its own rainbow there
			const past = ( up ? Math.abs( C.y - M.y ) / Math.max( 0.2, Math.abs( w.out.y ) ) : Math.abs( C.x - M.x ) / Math.max( 0.2, Math.abs( w.out.x ) ) ) - 16;
			return Math.min( side, past );
		} );
		if ( w.steep ) {
			const crews = crewsOf( w.chain, between, used ), hold = new Set( crews.flat().flatMap( ( c ) => c.members.map( ( m ) => m.id ) ) );
			between.forEach( ( list, k ) => {
				const put = sideLens( w.sub, pt( A, B, k / w.L ), pt( A, B, ( k + 1 ) / w.L ), w.chain[ k ], w.chain[ k + 1 ], list, w.halves[ k ] || 0, rooms[ k ], Math.round( 10 * big ), used, 420 + k * 40, taken, skips[ at + k ] || 0, crews[ k ], hold );
				per.push( { put, of: list.length } );
			} );
		} else {
			w.lay.rooms = rooms.map( ( r ) => Math.min( 250 * big, r ) );
			per.push( ...hopLenses( w.sub, w.lay, w.chain, between, W, H, 0, 0, skips.slice( at, at + w.L ) ).per );
		}
		at += w.L;
	}
	// of: how many there are to draw in all, each counted once, though they be tied to both ends of several hops
	return { per, round: used.size, of: every.size, who: [ ...used ], on: subs.map( ( sub, i ) => setDown( sc, sub, i, 0, hub ) ) };
}
/** A way's share of the frame's width, top to bottom (hubRoom). */
const slot0 = ( geo, n, W ) => ( W - 16 ) / n;

function complexScene( v ) {
	const { W, H } = frame(), sc = newScene();
	const rows = v.x.map( ( t ) => K.byWay( G, t[ 0 ], t[ 1 ], t[ 2 ] ) ).filter( ( r ) => r && r.chain );
	const n = Math.max( 1, rows.length ), rowH = H / n, on = [];     // on[i]: picker -> the key they stand by on way i
	let per = [];                                                    // each hop's count, for the button (othersButton)
	const hub = K.hubOf( rows ), star = hub === null ? null : hubRoom( rows, hub, W, H );
	let round = 0;
	if ( star ) {
		const draw = ( scene, skips ) => hubWays( scene, rows, hub, star, W, H, skips );
		const got = draw( sc, turnSkips( ( skips ) => draw( newScene(), skips ).per ) );
		round = got.round;
		// Nobody is in two of its rainbows: the button says how many more people. And where another turn would draw
		// the very same ones (a phone, with room for one short name), there are no others to offer: no button.
		turnNow++;
		const next = draw( newScene(), turnSkips( ( skips ) => draw( newScene(), skips ).per ) ).who;
		turnNow--;
		per = next.length === got.who.length && next.every( ( id ) => got.who.includes( id ) ) ? [] : [ { put: got.round, of: got.of } ];
		on.push( ...got.on );
	}
	( star ? [] : rows ).forEach( ( row, i ) => {
		const sub = newScene(), c = row.chain, a = c[ 0 ], b = c[ c.length - 1 ];
		if ( UP ) {
			// another turn: each hop's rainbow begun further into its list (turnSkips draws the turns before, out of sight)
			const up = ( scene, skips ) => uprightWay( scene, row, i * W / n, W / n, H, { rabbit: !i, skips } );
			const got = up( sub, turnSkips( ( skips ) => up( newScene(), skips ).per ) );
			round += got.round;
			per.push( ...got.per );
		} else if ( c.length > 1 ) {
			farScene( a, b, W, Math.max( 180, rowH ), sub, { hops: c.length - 1, chains: [ c ], others: [] }, endNames( a, b, W ) );
			per.push( ...( sub.per || [] ) );
		} else {
			addNode( sub, a, { x: W / 2, y: rowH / 2 }, 'subject', { rabbit: !i, label: K.clip( first( a ), NAME_MOST ) } );
		}
		// the road to a middle the way doesn't pass: each step under the last, named beside it (over the way are the hops' rainbows)
		const foot = row.spur.length && !UP ? sub.nodes.get( 'p' + row.spur[ 0 ] ) : null;
		( foot ? row.spur.slice( 1 ) : [] ).forEach( ( id, k ) => {
			const from = row.spur[ k ];
			addNode( sub, id, { x: foot.x + ( k + 1 ) * 30, y: Math.min( Math.max( 180, rowH ) - 20, foot.y + 16 + ( k + 1 ) * 52 ) }, 'named',
				{ at: { x: R_OF( id ) + 5, y: 5, anchor: 'start' }, label: cut( first( id ), FONT.named, 170 ), delay: 240 } );
			addLine( sub, from, id, G.adj[ from ].get( id ), { role: 'hop', emph: true, c: id, delay: 260 } );
		} );
		round += UP ? 0 : [ ...sub.nodes.values() ].filter( ( d ) => d.span ).length;
		// Set down in the whole drawing: its own height down (a column is set down where it stands).
		on.push( setDown( sc, sub, i, UP ? 0 : i * rowH ) );
	} );
	// The lines between the ways: who of one has a tie to who of another, the loudest first.
	const cross = [];
	on.forEach( ( mine, i ) => on.slice( i + 1 ).forEach( ( theirs, dj ) => {
		for ( const [ u, ku ] of mine ) {
			for ( const [ w, kw ] of theirs ) {
				const tie = u !== w && G.adj[ u ] ? G.adj[ u ].get( w ) : null;
				if ( tie ) {
					cross.push( { u, v: w, a: ku, b: kw, tie, key: 'x' + i + '.' + ( i + 1 + dj ) + '.' + lineKey( u, w ) } );
				}
			}
		}
	} ) );
	cross.sort( ( p, q ) => K.loudness( q.tie ) - K.loudness( p.tie ) );
	for ( const t of cross.slice( 0, X_WEB ) ) {
		sc.lines.set( t.key, { a: t.a, b: t.b, u: t.u, v: t.v, tie: t.tie, stands: 'tie', role: 'web', w: lineWidth( t.tie ), o: 0.42, delay: 460 } );
	}
	sc.web = cross.length > 0;
	sc.upright = UP;
	const lost = v.x.length - rows.length;
	sc.head = rows.length === 1 ? rows[ 0 ].chain.length > 1 || rows[ 0 ].via !== null ?
		[ nameLink( v.x[ 0 ][ 0 ] ), v.x[ 0 ][ 2 ] !== null ? [ ' and ', nameLink( v.x[ 0 ][ 2 ] ) ] : null, v.x[ 0 ][ 1 ] !== null ? [ ', by way of ', nameLink( v.x[ 0 ][ 1 ] ) ] : null ] :
		[ nameLink( v.x[ 0 ][ 0 ] ) ] : [ K.plural( rows.length, 'relationship' ) ];
	// "↻ others", where a hop has more tied to both its ends than its rainbow holds (Justin, #connectome, 8 Dec 2026,
	// 22:55Z: "Why don't we have an "others" button for graphs like this?" It was made for a picker and for a pair,
	// and nobody had asked it of these): every hop's rainbow, on every way, begins further into its list.
	sc.head = sc.head.flat().concat( othersButton( v.a, undefined, undefined, per, 1, 0, ( turn ) => ( { a: v.a, x: v.x, turn } ) ) ).filter( Boolean );
	sc.sub = [];
	if ( star ) {
		sc.sub.push( h( 'b', null, first( hub ) ), ' is on every one of them, and stands once, in the middle · ' );
	}
	rows.forEach( ( row, i ) => {
		sc.sub.push( i ? ' · ' : null, rows.length > 1 ? h( 'b', null, row.chain.concat( row.spur.slice( 1 ) ).length > 1 ? first( row.chain[ 0 ] ) + ' → ' + first( row.chain[ row.chain.length - 1 ] ) : first( row.chain[ 0 ] ) ) : null,
			rows.length > 1 ? ': ' : null, row.chain.length > 1 ? K.plural( row.chain.length - 1, 'hop' ) : 'alone',
			row.spur.length ? ', turning at ' + first( row.spur[ 0 ] ) + ' for ' + first( row.via ) : ( row.via !== null && rows.length > 1 ? ' by way of ' + first( row.via ) : '' ) );
	} );
	if ( round ) {
		sc.sub.push( star ? ' · round the hops, ' : ( UP ? ' · beside the hops, ' : ' · over the hops, ' ), h( 'b', null, K.plural( round, 'picker' ) ), ' tied to both ends of one' );
	}
	if ( cross.length ) {
		sc.sub.push( ' · ', h( 'b', null, K.plural( Math.min( cross.length, X_WEB ), 'line' ) ), ' between the ways' + ( cross.length > X_WEB ? ', of ' + cross.length : '' ) );
	}
	if ( lost ) {
		sc.sub.push( ' · ', K.plural( lost, 'relationship' ) + ' with no way the graph knows, left out' );
	}
	sc.sub = sc.sub.filter( Boolean );
	return sc;
}

function ladderScene( a, b, W, H, sc ) {
	const standing = W < 560 && H > W;                              // a phone: the ladder stands up (K.ladder)
	const r = K.routes( G, a, b, standing ? ( H > 520 ? 3 : 2 ) : Math.max( 2, Math.floor( ( H - 40 ) / ( 2 * ROW() + 2 ) ) ), turnNow, standing ? null : longerAsk() );
	const en = endNames( a, b, W );
	sc.head = [ nameLink( a ), ' and ', nameLink( b ) ];
	if ( r && !standing ) {
		return farScene( a, b, W, H, sc, r, en );
	}
	if ( !r ) {
		const lay = K.ladder( { W, H, hops: 1, chains: 1, la: en.la, lb: en.lb } );
		addEnds( sc, a, b, lay, en, W );
		sc.sub = [ 'No way between them yet: nobody the sources here know has played with someone who has, all the way across.' ];
		sc.none = true;
		return sc;
	}
	const lay = K.ladder( { W, H, hops: r.hops, chains: r.chains.length, la: en.la, lb: en.lb } );
	sc.head.push( othersButton( a, b, undefined, [], r.turns ) );    // the ways come round here too
	let on = r.chains.findIndex( ( c ) => c.includes( sel.picker ) );
	if ( on < 0 ) {
		on = 0;
		sel.picker = null;
	}
	if ( lay.upright ) {                                             // a phone: a at the top, b at the bottom, names beside
		addNode( sc, a, lay.A, 'subject', { rabbit: true, side: 'right', label: cut( first( a ), FONT.subject, W - lay.A.x - 42 ) } );
		addNode( sc, b, lay.B, 'subject', { side: 'right', label: cut( first( b ), FONT.subject, W - lay.B.x - 42 ) } );
	} else {
		addEnds( sc, a, b, lay, en, W );
	}
	const room = ( lay.B.x - lay.A.x ) / r.hops - 10;               // a hop's width: a name on the ladder keeps to its own rung
	r.chains.forEach( ( chain, c ) => {
		const row = c === on ? 0 : ( c < on ? c + 1 : c );          // the lit chain takes the middle row
		chain.forEach( ( id, level ) => {
			if ( level > 0 && level < r.hops && lay.upright ) {     // the lit chain named, beside; the others as beads
				const at = lay.at( row, level );
				addNode( sc, id, at, c === on ? 'named' : 'dot', c === on ?
					{ lit: true, side: 'right', label: cut( first( id ), FONT.named, W - at.x - 30 ), delay: 120, chain: c } :
					{ r: 6, o: 0.8, delay: 120 + c * 60, chain: c } );
			} else if ( level > 0 && level < r.hops ) {
				const at = lay.at( row, level );
				addNode( sc, id, Object.assign( at, { below: row === 0 || row % 2 === 0 } ), 'named',
					Object.assign( { lit: c === on, o: c === on ? 1 : 0.6, delay: 120 + c * 60, chain: c },
						fitName( first( id ), at.x, Math.max( 4, at.x - room / 2 ), Math.min( W - 4, at.x + room / 2 ), FONT.named ) ) );
			}
		} );
	} );
	r.chains.forEach( ( chain, c ) => {
		for ( let i = 0; i < chain.length - 1; i++ ) {
			const u = chain[ i ], v = chain[ i + 1 ];
			const tie = G.adj[ u ].get( v );
			const pu = sc.nodes.get( 'p' + u ), pv = sc.nodes.get( 'p' + v );
			const prev = sc.lines.get( lineKey( u, v ) );
			if ( prev && prev.o >= ( c === on ? 1 : 0.2 ) ) {
				continue;
			}
			addLine( sc, u, v, tie, { o: c === on ? 1 : 0.3, emph: c === on, role: 'hop', c: i === 0 ? v : u, delay: 160 + c * 60 } );
			if ( c === on ) {
				const span = lay.upright ? Math.min( 230, W - 2 * Math.abs( W / 2 - pu.x ) - 16 ) : Math.abs( pv.x - pu.x ) - 44;
				placePills( sc, u, v, tie, ( pu.x + pv.x ) / 2 - span / 2, ( pu.x + pv.x ) / 2 + span / 2, ( pu.y + pv.y ) / 2, 1, 1, 200 );
			}
		}
	} );
	sc.chain = r.chains[ on ];
	sc.routes = r;
	sc.sub = [ h( 'b', null, K.plural( r.hops, 'hop' ) + ' apart' ), ': never on one stage or one track, so far as the sources here say' ];
	return sc;
}

/** How far the picture slides, when what's becoming the middle is already in sight. */
function slide( is, C ) {
	const w = was.get( is );
	return w ? { x: C.x - w.x, y: C.y - w.y } : { x: 0, y: 0 };
}

/**
 * Seats round the middle that stay put while the view does (Justin, #connectome, 29 Dec 2026, 04:07Z, of one graph a step
 * of the wheel apart: "the nodes have jumped all over the place ... Things need to be stable when zooming and not jump
 * around"). Where each was first seated in this view is kept, as a place on the oval and not on the page (homes), and
 * each layout of the same view after that gives them that place, or the nearest to it there is: the wheel in and out
 * again, a card's column, a window narrowed, all come back to the graph the reader knew. Whoever a smaller frame leaves
 * out keeps their place for when there is room. all: every place there is, where that is more than `places`: whoever is
 * new to a view already seated takes the one nearest where they want to be. leave: one whose own place this frame hasn't
 * got (a name's room is on it, or the frame ends short of it), with none by it to be had either, may be left out of it,
 * seat -1, and not be moved far round to another ("compress but not really move too much, other than possibly omitting
 * some": his words of 17 Dec 2026). That is a few of them and no more (K.seatStill).
 *
 * is: what each stands for; first( is ): where a newcomer wants to be, on the page, or null. Returns each one's index
 * into the places it was seated in, and those: { at, seats }.
 */
function seatHome( sc, lay, places, is, first, all, leave ) {
	const unit = ( p ) => ( { x: ( p.x - lay.C.x ) / lay.rx, y: ( p.y - lay.C.y ) / lay.ry } );
	const aim = ( k ) => {
		const w = first ? first( k ) : null;
		return w ? unit( w ) : null;
	};
	sc.oval = { C: { x: lay.C.x, y: lay.C.y }, rx: lay.rx, ry: lay.ry };
	const known = !!homes && is.some( ( k ) => homes.has( k ) );
	const from = known && all && all.length >= is.length ? all : places, on = from.map( unit );
	const wants = is.map( ( k ) => ( known ? homes.get( k ) || null : aim( k ) ) );
	let seats;
	if ( known && leave ) {
		seats = K.seatStill( on, wants );
	} else {
		seats = K.seatClose( on, wants );
	}
	if ( known ) {                                                   // those new to it, after everybody who was there
		const free = new Set( on.map( ( _, k ) => k ) );
		seats.forEach( ( s, i ) => wants[ i ] && free.delete( s ) );
		// whoever was in sight some other way (a step further out, say) chooses before those who come from nowhere
		const come = is.map( ( k, i ) => ( { i, w: wants[ i ] ? null : aim( k ) } ) ).filter( ( c ) => !wants[ c.i ] );
		come.filter( ( c ) => c.w ).concat( come.filter( ( c ) => !c.w ) ).forEach( ( { i, w } ) => {
			const open = [ ...free ];
			seats[ i ] = !open.length ? -1 : !w ? open[ 0 ] : open.reduce( ( best, s ) => ( Math.hypot( on[ s ].x - w.x, on[ s ].y - w.y ) <
				Math.hypot( on[ best ].x - w.x, on[ best ].y - w.y ) ? s : best ), open[ 0 ] );
			free.delete( seats[ i ] );
		} );
	}
	is.forEach( ( k, i ) => {
		if ( seats[ i ] >= 0 && !sc.homes.has( k ) ) {
			sc.homes.set( k, on[ seats[ i ] ] );
		}
	} );
	return { at: from, seats };
}

/** Where those a step out from the ring want to be: straight out past the one on it whose company they are, so the line
 *  to them is short and crosses little. seated: [{ id, by }]; seatOf: where each of the ring sits. For seatHome. */
function beyond( lay, seated, seatOf ) {
	const by = new Map( seated.map( ( c ) => [ 'p' + c.id, seatOf.get( c.by ) ] ) );
	return ( is ) => {
		const p = by.get( is );
		return p ? { x: lay.C.x + ( p.x - lay.C.x ) * 1.42, y: lay.C.y + ( p.y - lay.C.y ) * 1.42 } : null;
	};
}

/** Where something in sight would be if the whole picture slid as one; null when it isn't in sight. */
function wanted( is, pan ) {
	const w = was.get( is );
	return w ? { x: w.x + pan.x, y: w.y + pan.y } : null;
}

/**
 * How plain a line of the web is, by how far apart round the oval its two ends sit: neighbours' lines run along
 * the rim and cross nothing; the further apart, the more a line crosses, and the quieter it lies. All of them are
 * there, and each is plain when either end is pointed at.
 */
const WEB = [ 0, 0.52, 0.34, 0.17 ];
const webShade = ( bow, plain ) => ( plain ? 0.85 : WEB[ Math.min( bow.apart, WEB.length - 1 ) ] );

/**
 * A step further out, where the frame has room for it (K.ego's far): who each of the company leads on to, set
 * straight out from them, and with that where everything else in the view goes. The lines are set down first;
 * then each name where no line runs through it (K.beside); then, of the places a bead might go, those still clear.
 *
 * mine: the company round the middle; seatOf: where each sits; seats: which of lay's places that is; web: the
 * lines among them. Returns { names: for each of mine, { label, at } (at: where the text goes, from the circle);
 * fars: [{ id, tie, by, at, named, name }], those a step further; open: the places left for the rest of the company }.
 */
function further( v, lay, mine, seats, seatOf, web, W, H, given ) {
	const pts = [], discs = [], labels = [];
	const line = ( p, q, bow ) => pts.push( ...K.along( p, q, bow ) );
	const disc = ( p, r ) => discs.push( { x1: p.x - r, y1: p.y - r, x2: p.x + r, y2: p.y + r } );
	// inst: what they play, a line under the name (a band's lineup, bandScene): the two lines are one box, the name on its first
	const place = ( name, at, r, font, high, most, inst ) => {
		const label = cut( name, font, most ), two = inst ? cut( inst, FONT.inst, most ) : '', more = two ? tx( INST_LH ) : 0;
		const b = K.beside( at, r, Math.max( wide( label, font ), two ? wide( two, FONT.inst ) : 0 ), high + more, pts, discs.concat( labels ), { W, H },
			{ x: at.x - lay.C.x, y: at.y - lay.C.y } );
		if ( b ) {
			labels.push( b.box );
		}
		return b ? Object.assign( { label, at: { x: b.x, y: Math.round( b.y - 0.78 * more ), anchor: b.anchor } }, two ? { inst: two } : null ) : null;
	};
	const clear = ( l, of, pad ) => K.clearOf( l, of, pad ).length === l.length;
	// One of the band the middle has no tie with has a seat here all the same (egoScene's `apart`): not a step further too.
	// given: { on, mid, inst } where the middle is no picker (bandScene): who is a step out from each, the box of what
	// the middle says under it, and what each of the ring plays
	const seated = new Set( mine.map( ( c ) => c.id ) ), strangers = mine.filter( ( c ) => c.apart ).length;
	const on = given ? given.on : K.beyond( G, v.a, mine.map( ( c ) => c.id ), 2 + strangers, v.keep || [] )
		.map( ( l ) => ( strangers ? l.filter( ( f ) => !seated.has( f.id ) ).slice( 0, 2 ) : l ) ), fars = [];
	disc( lay.C, 26 );
	if ( given ) {
		discs.push( given.mid );
	} else {
		const mid = wide( cut( first( v.a ), FONT.subject, Math.min( tx( 240 ), W - 24 ) ), FONT.subject ) / 2;
		discs.push( { x1: lay.C.x - mid, y1: lay.C.y + 22, x2: lay.C.x + mid, y2: lay.C.y + 22 + tx( 19 ) } );   // the middle's own name, tucked under it
	}
	mine.forEach( ( c, i ) => {
		const from = seatOf.get( c.id );
		line( lay.C, from );
		disc( from, 15 );
		if ( on[ i ][ 0 ] ) {                                        // the first of theirs: straight on, and named
			const at = lay.far[ seats[ i ] ].main;
			fars.push( Object.assign( { at, named: true }, on[ i ][ 0 ] ) );
			line( from, at );
			disc( at, 8 );
		}
	} );
	web.forEach( ( t ) => line( seatOf.get( t.u ), seatOf.get( t.v ), t.bow ) );
	const names = mine.map( ( c, i ) => place( first( c.id ), seatOf.get( c.id ), 14, FONT.named, tx( 16 ), tx( 150 ), given && given.inst ? given.inst[ i ] : '' ) ||
		nameAt( first( c.id ), seatOf.get( c.id ), W, FONT.named ) );
	mine.forEach( ( c, i ) => {                                      // the second: a bead, to whichever side its line keeps clear of the names; a third, the other
		const from = seatOf.get( c.id ), sides = lay.far[ seats[ i ] ].sides;
		const left = seats[ i ] % 2 ? [ sides[ 1 ], sides[ 0 ] ] : sides.slice();
		for ( const f of on[ i ].slice( 1, 3 ) ) {
			const k = left.findIndex( ( p ) => clear( K.along( from, p ).slice( 6 ), discs.concat( labels ), 5 ) );
			if ( k < 0 ) {
				break;
			}
			const at = left.splice( k, 1 )[ 0 ];
			fars.push( Object.assign( { at, named: false }, f ) );
			line( from, at );
			disc( at, 6 );
		}
	} );
	for ( const f of fars ) {
		f.name = f.named ? place( first( f.id ), f.at, 6, FONT.far, tx( 15 ), tx( 132 ) ) : null;
		f.named = !!f.name;                                          // no room for the name: a bead, and the note says who
	}
	// The rest of the company: where nothing else is, and where the thin line to it from the middle crosses no name.
	const open = K.away( K.clearOf( lay.dots, discs.concat( labels ), 9 ), pts, 11 ).filter( ( p ) => clear( K.along( lay.C, p ), labels, 4 ) );
	return { names, fars, open, pts, boxes: discs.concat( labels ) };
}

/** Where along the line come down its label may lie, from the middle (0) to the far end (1): a little past halfway first, then out and in by turns. */
const WAY = [ 0.56, 0.6, 0.52, 0.64, 0.48, 0.68, 0.44, 0.72, 0.4, 0.76, 0.36, 0.8, 0.32, 0.84, 0.28, 0.88 ];

/** ?forks=0: a picker's view draws a spoke to everyone, as it did before forks. */
const NO_FORKS = /[?&]forks=0(&|$)/.test( location.search );

/**
 * How many pickers a picker's view names round the middle (options, "density"; &dense=0..4 asks for one): 0 fewer
 * than it would (and a fork says its stem alone, its tines nothing), 1 as before forks, 2 (as it comes) as many more
 * as its forks free room for, 3 and 4 more again.
 *
 * It comes at the middle of the knob (Justin, #connectome, 20 Dec 2026, 05:30Z: "Let's have the default be the middle
 * setting"). It did already, for a browser that had kept nothing; but the knob was 14 pixels wide for its first day
 * (blu/density-slides), any press on it read 0, and the browser kept that 0. So what is kept is kept under a new
 * name, and whatever the stuck knob left under the old one (DENSE_WAS) is thrown away.
 */
const DENSE_KEY = 'bacon-density-2', DENSE_WAS = 'bacon-density';
try {
	window.localStorage.removeItem( DENSE_WAS );
} catch ( err ) {
	// a browser that keeps nothing kept nothing of the stuck knob either
}
let NAMED_DENSITY = ( () => {
	const asked = new URLSearchParams( location.search ).get( 'dense' ), said = asked !== null ? asked : remembered( DENSE_KEY );
	return /^[0-4]$/.test( said || '' ) ? Number( said ) : 2;
} )();

/**
 * What a picker's line may lead with, of all they share with the middle: the best of it, by what plays first, then
 * the higher tier (Permanent over Full), then a track over a stage over a record; every entry that ties for best.
 * So a fork never takes someone off a copyleft studio track for a show (Justin, #connectome, 19 Dec 2026, 21:32Z,
 * of Skyler Golden and himself: "we're already connected by some copyleft studio recordings - why aren't those
 * getting priority?").
 */
function leadsOf( tie ) {
	const on = tie.ev.filter( ( e ) => e.how >= K.STAGE ), pool = on.length ? on : tie.ev;
	const rank = ( e ) => {
		const m = G.music[ e.m ] || {};
		return ( K.plays( m ) ? 100 : 0 ) + ( m.tier || 0 ) * 10 + e.how;
	};
	const top = Math.max( ...pool.map( rank ) );
	return pool.filter( ( e ) => rank( e ) === top );
}

/**
 * The forks of a picker's view: those named on the ring whose lines lead with the same show or record (leadsOf),
 * two or more of them; where a line could lead with any of several, the one most others share. The one the
 * reader came by, and a challenge's goal, are in none (their line says itself, onTheWay). [{ piece, e, members }],
 * the most members first.
 */
function forksOf( mine, came, goal ) {
	const left = mine.filter( ( c ) => !c.apart && c.tie && ( c.tie.ev || [] ).length && !came.has( c.id ) && c.id !== goal )
		.map( ( c ) => ( { c, leads: leadsOf( c.tie ) } ) );
	const forks = [];
	for ( ;; ) {
		const by = new Map();
		for ( const x of left ) {
			for ( const e of x.leads ) {
				if ( !by.has( e.m ) ) {
					by.set( e.m, { piece: K.pieceFor( G, e ), e, members: [] } );
				}
				if ( !by.get( e.m ).members.includes( x.c ) ) {
					by.get( e.m ).members.push( x.c );
				}
			}
		}
		const best = [ ...by.values() ].reduce( ( b, f ) => ( f.members.length >= 2 && ( !b || f.members.length > b.members.length ) ? f : b ), null );
		if ( !best ) {
			return forks;
		}
		forks.push( best );
		best.members.forEach( ( c ) => left.splice( left.findIndex( ( x ) => x.c === c ), 1 ) );
	}
}

/**
 * Seats again, so each fork's pickers sit side by side round the ring: the forks and the rest in the order their
 * seats already had them, turned to where they move least.
 */
function forkSeats( lay, mine, seats, forks ) {
	const ang = ( p ) => Math.atan2( p.y - lay.C.y, p.x - lay.C.x );
	const order = lay.named.map( ( _, j ) => j ).sort( ( x, y ) => ang( lay.named[ x ] ) - ang( lay.named[ y ] ) );
	const rank = new Map( order.map( ( j, k ) => [ j, k ] ) ), nn = order.length;
	const blocks = [], blockOf = new Map();
	mine.forEach( ( c, i ) => {
		const k = forks.findIndex( ( f ) => f.members.includes( c ) ), key = k < 0 ? 's' + i : 'f' + k;
		if ( !blockOf.has( key ) ) {
			blockOf.set( key, blocks.length );
			blocks.push( [] );
		}
		blocks[ blockOf.get( key ) ].push( i );
	} );
	const at = ( b ) => {
		let sx = 0, sy = 0;
		b.forEach( ( i ) => {
			const t = 2 * Math.PI * rank.get( seats[ i ] ) / nn;
			sx += Math.cos( t );
			sy += Math.sin( t );
		} );
		return ( Math.atan2( sy, sx ) + 2 * Math.PI ) % ( 2 * Math.PI );
	};
	blocks.sort( ( x, y ) => at( x ) - at( y ) );
	const seq = blocks.flat();
	let bestOff = 0, bestCost = Infinity;
	for ( let off = 0; off < nn; off++ ) {
		let cost = 0;
		seq.forEach( ( i, k ) => {
			const d = Math.abs( ( k + off ) % nn - rank.get( seats[ i ] ) );
			cost += Math.min( d, nn - d );
		} );
		if ( cost < bestCost ) {
			bestCost = cost;
			bestOff = off;
		}
	}
	const out = seats.slice();
	seq.forEach( ( i, k ) => {
		out[ i ] = order[ ( k + bestOff ) % nn ];
	} );
	return out;
}

/** Where a fork splits: toward its pickers, a little short of halfway to the nearest of them. Sets f.at, f.dir. */
function forkAt( C, f, ps ) {
	let sx = 0, sy = 0;
	ps.forEach( ( p ) => {
		const d = Math.hypot( p.x - C.x, p.y - C.y ) || 1;
		sx += ( p.x - C.x ) / d;
		sy += ( p.y - C.y ) / d;
	} );
	const len = Math.hypot( sx, sy ) || 1, near = Math.min( ...ps.map( ( p ) => Math.hypot( p.x - C.x, p.y - C.y ) ) );
	f.dir = { x: sx / len, y: sy / len };
	f.at = { x: C.x + f.dir.x * near * 0.45, y: C.y + f.dir.y * near * 0.45 };
}

/** A run of points from p to q: straight, or (dir given) leaving p along dir and bending round to q. */
function K_branch( p, dir, q ) {
	const n = 14, d = Math.hypot( q.x - p.x, q.y - p.y );
	const c = dir ? { x: p.x + dir.x * d * 0.4, y: p.y + dir.y * d * 0.4 } : { x: ( p.x + q.x ) / 2, y: ( p.y + q.y ) / 2 };
	const pts = [];
	for ( let i = 0; i <= n; i++ ) {
		const t = i / n;
		pts.push( { x: ( 1 - t ) * ( 1 - t ) * p.x + 2 * t * ( 1 - t ) * c.x + t * t * q.x, y: ( 1 - t ) * ( 1 - t ) * p.y + 2 * t * ( 1 - t ) * c.y + t * t * q.y } );
	}
	return pts;
}

function egoScene( v ) {
	const a = v.a;
	const { W, H } = frame();
	const sc = newScene();
	// Those they have played with, the loudest first; and after every one of them, those they are only on a record
	// with, no source saying on which track (Justin, #connectome, 2 Dec 2026, 20:52Z: "it's mostly OK to show a
	// connection between pickers across a record ... of course we'll want it to be a lower priority than confirmed
	// track co-apperaance"). K.loudness keeps that order, and the line to each is dashed (K.tieShade).
	const playedWith = K.company( G, a ).length;
	const comp = K.company( G, a, true );
	const looseOnly = !playedWith;
	// of the rest, those presumed on a show with them and on no record (K.PRESUMED): said as presumed, not as a record
	const presumedOnly = comp.filter( ( c ) => { const t = G.adj[ a ].get( c.id === undefined ? c : c.id ); return t && !t.played && t.presumed && !t.looseRecords; } ).length;
	const onRecord = comp.length - playedWith - presumedOnly;
	// Those the reader came by stay, whatever their rank, and the line to each says what it is; then the closest,
	// two at most by any one record or show while there are others to name (Justin, #connectome, 15 Nov 2026).
	// In a challenge, the goal one step away stays named among them too, never left for "others" (Justin,
	// #connectome, 19 Nov 2026, 03:21Z: "if you get to the penultimate node (ie, a picker who is one away from the
	// goal), then the goal _needs_ to be displayed, and in the big six that are nearest").
	const came = new Set( ( v.keep || [] ).filter( ( k ) => G.adj[ a ].has( k ) ) );
	const goal = GAME && !GAME.done && GAME.to !== a && G.adj[ a ].has( GAME.to ) && !came.has( GAME.to ) ? GAME.to : undefined;
	// Rabbithole's traverse (Justin, #connectome, 18 Nov 2026: "I want the solos to traverse to the picker, but
	// ensuring that the song still remains very visible; as big as the picker"): the one taking the solo in the
	// middle, and the song in the ring's top seat, drawn as the song's own view draws it in its middle. Going from
	// the song's view to here, the soloist moves into the middle and the song to the seat they left (below).
	const playing = v.playing !== undefined && G.songcast ? G.songcast[ v.playing ] : null;
	// And the rest of the band round them the whole time (Justin, #connectome, 20 Nov 2026, 19:41Z: "whoever is next
	// in order of solos is already shown. Otherwise, it jumps to someone who is, at the time the jump starts, off
	// the page ... it probably just makes sense to keep the ensemble visible the whole time"): everyone else on the
	// cut holds a named seat ahead of the soloist's other company, the same seat from one solo to the next. `band`:
	// those of them the soloist has a tie with; `apart`: those the sources tie to nobody here, who are on the song
	// all the same, and hang on a line from it.
	const others = playing ? K.bandOf( G, playing, a ) : [];
	const band = others.filter( ( id ) => G.adj[ a ].has( id ) ), apart = others.filter( ( id ) => !G.adj[ a ].has( id ) );
	const inBand = new Set( band );
	const pinned = ( c ) => came.has( c.id ) || c.id === goal || inBand.has( c.id );
	const queue = K.keeping( G, a, comp, band.concat( goal === undefined ? ( v.keep || [] ) : ( v.keep || [] ).concat( goal ) ) );
	const kept = K.fewPer( G, queue, 2, queue.filter( pinned ).length );
	// their card in the upper right corner: one seat fewer round them. As a column beside the drawing (colOf) it
	// takes nothing of the drawing's own, and the ring has every place.
	const carded = cardOn( v ) && !colOf( v );
	// The places round the middle: as many as the frame names, and while a song plays as many as its band takes
	// (K.bandSeats: with the song's own and the card's empty one), where the frame holds them.
	// A picture's words are PIC_WORDS times a screen's, so its frame holds what a screen that many times smaller holds:
	// its places, and whether a step further is drawn round them (below), go by the frame as its own words measure it
	// (Ww, Hw). By its own units a picture 800 across got a wide screen's eight places and a second ring, under words
	// 1.7 times a screen's (Justin, #connectome, 20 Dec 2026, 05:30Z: "When I go to options -=> picture, for some
	// pickers, even the most sparse setting is still too dense").
	const wk = PIC ? Math.max( 1, T ) : 1, Ww = W / wk, Hw = H / wk;
	const usual = Hw > 560 && Ww > 700 ? 8 : ( Ww > 460 || Hw > 500 ? 6 : 4 );
	// The room forks free on the ring holds more pickers, as many more as the forks take in, by the density knob
	// (NAMED_DENSITY, in options; Justin, #connectome, 19 Dec 2026, 22:04Z: yes to more named pickers, "maybe it's time to
	// bring the density slider into the options panel, in case it feels overwhelming").
	const freed = playing || NO_FORKS ? 0 : Math.min( 6, forksOf( kept.slice( 0, usual + 6 ), came, goal ).reduce( ( sum, f ) => sum + f.members.length - 1, 0 ) );
	const extra = [ -2, 0, freed, freed + 3, freed + 7 ][ NAMED_DENSITY ], more = usual < 8 ? Math.round( extra / 2 ) : extra;
	const want = playing ? K.bandSeats( others.length, usual, carded, W, H ) : Math.min( kept.length, Math.max( 3, usual + more ) );
	// another turn of the company, where there are more than one view names; those the reader came by stay, and the goal
	const stay = kept.filter( pinned ).length + apart.length;
	const ring = K.turned( kept, stay - apart.length, Math.max( 1, want - stay ), v.turn || 0 );
	ring.splice( band.length, 0, ...apart.map( ( id ) => ( { id, tie: { w: 0.35, ev: [], played: false }, apart: true } ) ) );
	// How many of the company are left for beads: all but those the ring names (a place is the card's, where it is
	// out, and one the song's while it plays).
	const places = want - ( carded && want > 2 ? 1 : 0 );
	const need = Math.max( 0, ring.length - places + ( playing && places > 1 ? 1 : 0 ) );
	// The same picker's graph laid out again in a frame of another size: a card's column opening beside it, a panel
	// narrowing the pane, the window. Each of the company wants the place they had round the middle, the oval squeezed
	// or stretched to the new one, not the place they had on the page: by that, a frame grown taller and narrower sent
	// those at the top to the bottom (Justin, #connectome, 17 Dec 2026, 01:23Z: "If you have a picker's card open on the
	// graph, the course of the graph shrinking causes it to really morph - people from the top might move to the bottom
	// ... Can we have it compress but not really move too much, other than possibly omitting some?"). A frame with fewer
	// places leaves out the quietest, and the ring of places turns to where those left stood (K.seatCost), so the rest
	// keep their side; everyone together moves the least (K.seatClose).
	const before = !PIC && scene && scene.ring && scene.ring.a === a ? scene.ring : null;
	const homeIn = ( L, is ) => {
		const w = homes && homes.get( is );
		return w ? { x: L.C.x + w.x * L.rx, y: L.C.y + w.y * L.ry } : null;
	};
	const squeezeTo = ( L ) => ( w ) => ( w && before ? { x: L.C.x + ( w.x - before.C.x ) * L.rx / before.rx, y: L.C.y + ( w.y - before.C.y ) * L.ry / before.ry } : w );
	// (a step further: wherever a screen's frame has room for it; in a picture, where a frame measured in its words has)
	const deepRoom = !PIC || !!K.ego( { W: Ww, H: Hw, named: want, dots: 0, far: true } ).far;
	const ringO = { W, H, named: want, dots: playing && carded ? Math.ceil( need * 1.5 ) + 2 : need, far: deepRoom, over: !!playing };
	let lay = ringFor( ringO, carded ), held = { of: want, turn: 0 };
	if ( before && homes && !carded && !playing && before.of > want && want > 1 ) {
		// Fewer than this view has had round it: the ring as it was, the seats of those left out standing empty, so nobody
		// moves round to even them out (Justin, #connectome, 29 Dec 2026, 04:07Z: "stable when zooming")
		const L = K.ego( Object.assign( {}, ringO, { named: before.of, turn: before.turn } ) );
		const at = K.seatClose( L.named, ring.slice( 0, want ).map( ( c ) => homeIn( L, 'p' + c.id ) || squeezeTo( L )( was.get( 'p' + c.id ) ) ) );
		const kept = new Set( at.filter( ( i ) => i >= 0 ) );
		L.named = L.named.filter( ( _, i ) => kept.has( i ) );
		L.far = L.far && L.far.filter( ( _, i ) => kept.has( i ) );
		held = { of: before.of, turn: before.turn };
		lay = L;
	} else if ( before && !carded && want > 1 ) {
		const keeps = ring.slice( 0, want ).map( ( c ) => 'p' + c.id ).concat( playing ? [ 'song' ] : [] );
		const costOf = ( L ) => K.seatCost( L.named, keeps.map( ( is ) => homeIn( L, is ) || squeezeTo( L )( was.get( is ) ) ) );
		const step = 360 / want;
		let best = costOf( lay );
		for ( let k = -6; k <= 6; k++ ) {
			const L = k ? K.ego( Object.assign( {}, ringO, { turn: k * step / 13 } ) ) : null;
			const c = L ? costOf( L ) : Infinity;
			if ( c < best ) {
				best = c;
				lay = L;
				held.turn = k * step / 13;
			}
		}
	}
	// The card's corner, in the drawing's own measure: nothing named is set down under it.
	const corner = carded ? cardRoom( W ).box : null;
	if ( playing && carded ) {
		// Nothing small pointing up at the card while the music steers (the same message: "maybe we can reduce the
		// number of small one pointing to the upper-right if rabbithole is playing"): no bead in the upper right,
		// and the beads there would have been are spread round the rest.
		lay.dots = K.spread( lay.dots.filter( ( p ) => !( p.x > lay.C.x + 20 && p.y < lay.C.y - 20 ) ), need + 2 );
	}
	if ( corner && lay.named.length ) {
		// The ring sits clear below the card: where its top place would be under the card's corner, the whole of
		// it is set down lower, as far as the frame has room under it.
		// By the named places alone, which are the same for every one of a band: the ring is as low for each solo.
		const top = Math.min( ...lay.named.map( ( p ) => p.y ) ), foot = Math.max( ...lay.named.map( ( p ) => p.y ) );
		// (Not playing, a seat's name may be written over and beside it, a step further being in sight: the room for that.)
		const lower = Math.round( Math.max( 0, Math.min( corner.y2 + ( playing ? 30 : 24 + tx( 18 ) ) - top, H - 44 - tx( 18 ) - foot ) ) );
		if ( lower > 0 ) {
			const drop = ( p ) => {
				p.y += lower;
			};
			[ lay.C, ...lay.named, ...lay.dots ].forEach( drop );
			( lay.far || [] ).forEach( ( f ) => [ f.main, ...f.sides ].forEach( drop ) );
			lay.dots = lay.dots.filter( ( p ) => p.y < H - 10 );
		}
	}
	// (where each of the company wants to be, the oval as it is now: above)
	const squeeze = squeezeTo( lay );
	if ( !PIC ) {
		sc.ring = Object.assign( { a, C: { x: lay.C.x, y: lay.C.y }, rx: lay.rx, ry: lay.ry }, held );
	}
	let songAt = null;
	if ( playing && lay.named.length > 1 ) {
		// the top seat; where the card's corner comes down over that one, the highest that is clear of it
		const under = ( p ) => !!corner && p.x + 62 > corner.x1 && p.y - 26 < corner.y2;       // its mark, and the way into Rabbithole beside it
		const high = ( from ) => from.reduce( ( best, i ) => ( best < 0 || lay.named[ i ].y < lay.named[ best ].y ? i : best ), -1 );
		const all = lay.named.map( ( _, i ) => i ), clear = all.filter( ( i ) => !under( lay.named[ i ] ) );
		// Not always the top seat (Justin, #connectome, 22 Nov 2026, 00:55Z: "now the song's node just always sits on
		// top; it feels really awkward ... I think I retract that. Not sure if there's a middle ground"). The middle
		// ground: the song and the first soloist trade places. Out of the song's own view, the song goes to the seat
		// the soloist has left for the middle, and keeps that seat from one solo to the next, as the band keeps
		// theirs. Only with nothing in sight to go by (a song come on with the graph) does it take the top seat.
		// (The song was in the middle when it is nearer the middle than half the ring: the ring may have been set down
		// lower under the card since, so not where the middle is now.)
		const ringR = Math.min( ...lay.named.map( ( p ) => Math.hypot( p.x - lay.C.x, p.y - lay.C.y ) ) );
		const from = squeeze( was.get( 'song' ) ), mid = from && Math.hypot( from.x - lay.C.x, from.y - lay.C.y ) < ringR / 2;
		const aim = from && !mid ? from : squeeze( was.get( 'p' + a ) );
		const free = clear.length ? clear : all;
		// Laid out again where it stood, the song's seat is chosen with everyone else's: alone, it took the seat nearest
		// its own, and whoever stood beside it on the far side had to go round it to the one left over (seatClose).
		const together = before && aim && from && !mid ? K.seatClose( lay.named, [ aim ].concat( ring.slice( 0, lay.named.length - 1 )
			.map( ( c ) => squeeze( was.get( 'p' + c.id ) ) ) ) )[ 0 ] : -1;
		const top = free.includes( together ) ? together : aim ? free.reduce( ( best, i ) => ( Math.hypot( lay.named[ i ].x - aim.x, lay.named[ i ].y - aim.y ) <
			Math.hypot( lay.named[ best ].x - aim.x, lay.named[ best ].y - aim.y ) ? i : best ), free[ 0 ] ) : high( free );
		songAt = lay.named[ top ];
		lay.named = lay.named.filter( ( _, i ) => i !== top );
		if ( lay.far ) {
			lay.far = lay.far.filter( ( _, i ) => i !== top );
		}
	}
	const n = lay.named.length, mine = ring.slice( 0, n );
	// While a song plays nothing slides: each of the band wants the seat they have, and the one whose solo is over
	// (they were in the middle) the seat the next one has left. Otherwise the whole picture slides as one.
	const pan = playing ? { x: 0, y: 0 } : slide( 'p' + a, lay.C );
	const left = playing ? squeeze( was.get( 'p' + a ) ) : null;
	const wantOf = ( is ) => {
		const w = before ? homeIn( lay, is ) || squeeze( was.get( is ) ) : wanted( is, pan );
		return w && left && Math.hypot( w.x - lay.C.x, w.y - lay.C.y ) < 24 ? left : w;
	};
	let seats = ( before ? K.seatClose : K.seat )( lay.named, mine.map( ( c ) => wantOf( 'p' + c.id ) ) );
	// Ways that are one connection, drawn as one: those on the ring who are there by the same show or record
	// sit side by side, and one stem goes out from the middle to them, saying what it is, and forks to each
	// (Justin, #connectome, 19 Dec 2026, 19:17Z: "when a node is reusing a connection, for it to appear more like
	// a fork"). The one the reader came by keeps a spoke of their own. ?forks=0 draws spokes, as before.
	const forks = playing || NO_FORKS ? [] : forksOf( mine, came, goal );
	if ( forks.length ) {
		seats = forkSeats( lay, mine, seats, forks );
	}
	const forkOf = new Map( forks.flatMap( ( f, k ) => f.members.map( ( c ) => [ c.id, k ] ) ) );
	const seatOf = new Map( mine.map( ( c, i ) => [ c.id, lay.named[ seats[ i ] ] ] ) );
	forks.forEach( ( f ) => forkAt( lay.C, f, f.members.map( ( c ) => seatOf.get( c.id ) ) ) );
	// The web: who of the company have played with each other.
	const web = K.among( G, [ ...seatOf.keys() ], looseOnly ).filter( ( t ) => forkOf.get( t.u ) === undefined || forkOf.get( t.u ) !== forkOf.get( t.v ) ).map( ( t ) => Object.assign( t, { bow: K.arc( lay, seatOf.get( t.u ), seatOf.get( t.v ) ) } ) );
	// A step further, where there's room: then it says where the names and the beads go, since there are lines out as well as in.
	const out = lay.far ? further( v, lay, mine, seats, seatOf, web, W, H ) : null;
	// Each name as it will be written, so no bead is set down under one, however long it is or far it leans.
	// A name over a seat beside the card's corner ends where the card begins, as one by the frame's edge ends there.
	const edge = ( pos ) => ( corner && !pos.below && pos.y - 18 - tx( 18 ) < corner.y2 + 4 && pos.x < corner.x1 ? Math.min( W, corner.x1 - 2 ) : W );
	// Nor on the song's mark, where a seat beside the song's has its name in the song's own row: it ends short of it.
	const nameFor = ( name, pos ) => {
		let lo = 4, hi = edge( pos ) - 4;
		if ( songAt ) {
			const y1 = pos.below ? pos.y + 18 : pos.y - 18 - tx( 18 ), y2 = pos.below ? pos.y + 18 + tx( 18 ) : pos.y - 18;
			if ( y2 > songAt.y - 34 && y1 < songAt.y + 34 ) {
				if ( pos.x < songAt.x ) {
					hi = Math.min( hi, songAt.x - 38 );
				} else {
					lo = Math.max( lo, songAt.x + 68 );
				}
			}
		}
		const lean = ( pos.lean || 0 ) * ( wide( K.clip( name, NAME_MOST ), FONT.named ) / 2 + 3 );
		const fit = fitName( name, pos.x + lean, lo, Math.max( hi, lo + 40 ), FONT.named );
		return { label: fit.label, dx: Math.round( lean ) + fit.dx };
	};
	const names = out ? out.names : mine.map( ( c, i ) => nameFor( first( c.id ), lay.named[ seats[ i ] ] ) );
	// No bead on the song's mark or under its name, now the song may sit in any seat: a bead's own name is written
	// beside it, so the room kept is a name's width either side.
	const offSong = ( p ) => !songAt || Math.abs( p.x - songAt.x ) > 78 || p.y < songAt.y - 52 - tx( 17 ) || p.y > songAt.y + 46;
	const inPlace = !!homes && ring.slice( n ).some( ( c ) => homes.has( 'p' + c.id ) );   // the beads have their places in this view
	const spots = ( out ? ( inPlace ? out.open.filter( offSong ) : K.spread( out.open.filter( offSong ), ring.length - n ) ) : K.clearOf( ( inPlace ? lay.free : lay.dots ).filter( offSong ), names.map( ( nm, i ) => {
		const pos = lay.named[ seats[ i ] ];
		return nameBox( pos, nm.dx, wide( nm.label, FONT.named ) / 2, pos.below ? 18 : -18 - tx( 18 ), pos.below ? 18 + tx( 18 ) : -18 );
	} ), 10 ) );
	const shown = Math.min( ring.length, n + spots.length );
	const beads = seatHome( sc, lay, spots, ring.slice( n, shown ).map( ( c ) => 'p' + c.id ), wantOf, null, true ).seats;
	mine.forEach( ( c, i ) => {                                      // and the ring's own places, for the next time it is laid out (homeIn)
		if ( !sc.homes.has( 'p' + c.id ) ) {
			const p = lay.named[ seats[ i ] ];
			sc.homes.set( 'p' + c.id, { x: ( p.x - lay.C.x ) / lay.rx, y: ( p.y - lay.C.y ) / lay.ry } );
		}
	} );
	// Where the line the reader came by says what it is: a little past halfway out, or further, until its band
	// is clear of the middle's own name (Justin, #connectome, 15 Nov 2026: a label never on the middle's name).
	// And beside the middle's name, the way to play their music, where any of it plays (pickerPlay): the name is that
	// much shorter, and the box no label goes on that much wider
	const play = MINI ? '' : pickerPlay( a );
	const midName = cut( first( a ), FONT.subject, Math.min( tx( 240 ), W - 24 ) - ( play ? 76 : 0 ) );
	const midBox = ( () => {
		const half = wide( midName, FONT.subject ) / 2;
		const R = G.people[ a ].img ? 26 : 22, base = lay.C.y + R + 10 + down( 17 );        // as draw.node sets the subject's name
		return { x1: lay.C.x - half - 4, y1: base - tx( 16 ), x2: lay.C.x + half + 4 + ( play ? 40 : 0 ), y2: base + 6 };
	} )();
	// Each of the ring's faces and its name as written: what a fork's stem says lies on none of them. (A picture's
	// words are big enough for a name to reach the stem: Jerry Garcia's picture set "Capitol T…" on Bill Kreutzmann.)
	const seated = out ? out.boxes : mine.flatMap( ( c, i ) => {
		const pos = lay.named[ seats[ i ] ], nm = names[ i ];
		return [ { x1: pos.x - 17, y1: pos.y - 17, x2: pos.x + 17, y2: pos.y + 17 },
			nameBox( pos, nm.dx || 0, wide( nm.label, FONT.named ) / 2, pos.below ? 18 : -18 - tx( 18 ), pos.below ? 18 + tx( 18 ) : -18 ) ];
	} );
	const stems = [];                                                // and on none of the stems' own, said before it
	// The one in the middle is named there too, as on the cards, though the headline says who it is (Justin, #connectome, 15 Nov 2026).
	forks.forEach( ( f ) => {                                        // the stem's pill clear of the middle and its name: split further out
		// A fork by a record says the record, and each tine the track that picker is on (Justin, #connectome, 19 Dec
		// 2026, 22:04Z: "it makes sense for it to just be Vowel Sounds ... and for the tines to be tracks ... in the same
		// way it's more coherent for people to see show names instead of songs names from shows, this is also true of
		// records").
		if ( f.e.how === K.TRACK && ( f.e.songs || [] ).length ) {
			f.e = Object.assign( {}, f.e, { songs: [] } );
			f.piece = K.pieceFor( G, f.e );
		}
		f.tie = { ev: [ f.e ], played: f.e.how >= K.STAGE, tier: G.music[ f.e.m ].tier, w: 1 };
		const fit = pillsFor( f.tie, Math.min( 190, W * 0.3 ), 1, f.piece, f.e ), w = fit.shown.length ? fit.shown[ 0 ].w : 120;
		const near = Math.min( ...f.members.map( ( c ) => Math.hypot( seatOf.get( c.id ).x - lay.C.x, seatOf.get( c.id ).y - lay.C.y ) ) );
		const half = Math.max( 13, pillHalf( fit.shown[ 0 ] ) + 1 );
		// What a place for it lies on: the middle or its name counts most, then another stem's pill, then a face or a name
		// of the ring; the first place that lies on nothing, else the one that lies on least.
		const mids = [ { x1: midBox.x1 - 4, y1: midBox.y1 - 2, x2: midBox.x2 + 16, y2: midBox.y2 + 2 }, { x1: lay.C.x - 28, y1: lay.C.y - 28, x2: lay.C.x + 28, y2: lay.C.y + 28 } ];
		const lies = ( p ) => {
			const on = ( b ) => p.x - w / 2 < b.x2 + 4 && b.x1 < p.x + w / 2 + 4 && p.y - half < b.y2 + 4 && b.y1 < p.y + half + 4;
			return 100 * mids.filter( on ).length + 10 * stems.filter( on ).length + seated.filter( on ).length;
		};
		const ts = [ 0.45, 0.52, 0.6, 0.68, 0.76, 0.84 ], split = ( t ) => ( { x: lay.C.x + f.dir.x * near * t, y: lay.C.y + f.dir.y * near * t } );
		// on the stem where it splits; else just over or under it, where a stem that runs level meets the middle's name
		// (and a row further over or under, where a narrow frame's stems leave their first rows to each other)
		const tries = ts.map( ( t ) => [ t, 0 ] ).concat( ts.flatMap( ( t ) => [ [ t, -28 ], [ t, 28 ] ] ), ts.flatMap( ( t ) => [ [ t, -2 * half - 6 ], [ t, 2 * half + 6 ] ] ) );
		let got = tries[ 0 ], least = Infinity;
		for ( const tr of tries ) {
			const c = lies( { x: split( tr[ 0 ] ).x, y: split( tr[ 0 ] ).y + tr[ 1 ] } );
			if ( c < least ) {
				least = c;
				got = tr;
			}
		}
		f.at = split( got[ 0 ] );
		f.pill = { x: f.at.x, y: f.at.y + got[ 1 ] };
		stems.push( { x1: f.pill.x - w / 2, y1: f.pill.y - half, x2: f.pill.x + w / 2, y2: f.pill.y + half } );
	} );
	addNode( sc, a, lay.C, 'subject', { rabbit: true, label: midName, play, playSay: play ? 'Play ' + first( a ) + '’s music in Rabbithole, the rabbit on ' + first( a ) : '' } );
	// The song's name, over it: between whatever is named to either side of it in its own row, the card's corner
	// among them, and cut short where that leaves it less room than it takes.
	const songName = ( () => {
		if ( !songAt ) {
			return null;
		}
		const y1 = songAt.y - 40 - tx( 17 ), y2 = songAt.y - 36;   // written as a middle's name is (FONT.subject), with the paper round its letters
		let lo = 7, hi = W - 7;
		const keep = ( x1, x2 ) => {
			if ( x1 > songAt.x ) {
				hi = Math.min( hi, x1 - 9 );
			} else if ( x2 < songAt.x ) {
				lo = Math.max( lo, x2 + 9 );
			}
		};
		if ( corner && y1 < corner.y2 + 4 ) {
			keep( corner.x1, 1e5 );
		}
		mine.forEach( ( c, i ) => {
			const pos = lay.named[ seats[ i ] ], nm = names[ i ];
			if ( pos.y + 16 > y1 && pos.y - 16 < y2 ) {                // their mark
				keep( pos.x - 16, pos.x + 16 );
			}
			if ( !out && nm ) {                                      // and their name, where this view says where names go
				const b = nameBox( pos, nm.dx || 0, wide( nm.label, FONT.named ) / 2, pos.below ? 18 : -18 - tx( 18 ), pos.below ? 18 + tx( 18 ) : -18 );
				if ( b.y2 > y1 && b.y1 < y2 ) {
					keep( b.x1, b.x2 );
				}
			}
		} );
		return fitName( K.clip( playing.song, 30 ), songAt.x, lo, Math.max( hi, lo + 40 ), FONT.subject );
	} )();
	const songHalf = songName ? Math.max( 34, wide( songName.label, FONT.subject ) / 2 + 3 ) : 0, songDx = songName ? songName.dx : 0;
	if ( songAt ) {                                                  // the song on now, and the line from it to who's taking it
		const cuts = ( playing.on || [] ).map( ( m ) => G.music[ m ] ).filter( Boolean );
		const tier = cuts.length ? Math.max( ...cuts.map( ( c ) => c.tier ) ) : 0;
		sc.nodes.set( 'song', { stands: 'song', is: 'song', x: songAt.x, y: songAt.y, kind: 'song', o: 1, title: playing.song, tier,
			cuts: [ cuts[ 0 ] ].filter( Boolean ), cut: v.playing, above: true, dx: songDx, label: songName.label } );
		sc.lines.set( 'sp' + a, { a: 'song', b: 'p' + a, u: -1, v: a, tie: { played: true, tier, w: 1 }, stands: 'tie', hue: ON_IT, kin: cuts[ 0 ] ? K.shade( cuts[ 0 ], K.TRACK ) : '',
			w: lineWidth( { w: 1 } ), o: 1, role: 'spoke', c: a, quiet: true, delay: 120 } );
	}
	// What stands in the drawing before any line says what it is: the middle and its name, each named face, and the
	// names as written (bigger words reach further along the lines than the circles do), the song's mark and name.
	const settled = [ { x1: lay.C.x - 30, y1: lay.C.y - 30, x2: lay.C.x + 30, y2: lay.C.y + 30 } ]
		.concat( mine.map( ( c ) => seatOf.get( c.id ) ).map( ( p ) => ( { x1: p.x - 17, y1: p.y - 17, x2: p.x + 17, y2: p.y + 17 } ) ) );
	if ( out ) {
		settled.push( ...out.boxes );
	} else {
		mine.forEach( ( c, i ) => {
			const pos = seatOf.get( c.id );
			settled.push( nameBox( pos, names[ i ].dx || 0, wide( names[ i ].label, FONT.named ) / 2, pos.below ? 18 : -18 - tx( 18 ), pos.below ? 18 + tx( 18 ) : -18 ) );
		} );
	}
	const midHalf = wide( midName, FONT.subject ) / 2;
	settled.push( { x1: lay.C.x - midHalf, y1: lay.C.y + 22, x2: lay.C.x + midHalf + ( play ? 40 : 0 ), y2: lay.C.y + 22 + tx( 19 ) } );
	if ( songAt ) {                                                  // the song's mark and its name over it
		settled.push( { x1: songAt.x + songDx - songHalf, y1: songAt.y - 40 - tx( 17 ), x2: songAt.x + Math.max( songDx + songHalf, 34 ), y2: songAt.y + 34 } );
	}
	const labelled = () => [ ...sc.pills.values() ].map( ( p ) => ( { x1: p.x - p.w / 2, y1: p.y - pillHalf( p ), x2: p.x + p.w / 2, y2: p.y + pillHalf( p ) } ) );
	/**
	 * The line the reader came down, saying what it is: a little past halfway out, or wherever along it the label
	 * lies clear of every face, every name and the labels already down. A label lies across its line, so on a line
	 * that runs level it has only the run between the two faces: there it is cut to fit, a show down to its night
	 * alone. Where nothing fits, the faces keep the room, and the line says it when its far end is pointed at.
	 *
	 * It was set down unlooked-at, as wide as it came (re, #connectome, 20 Nov 2026, 21:53Z: at Jonathan Mann, come
	 * by Jake Stargel, "the 'Moon Factory' label and a show label sit on top of Jake's and Justin's circles").
	 * Justin, the same day, 19:41Z: "always show on one of the main spokes whatever we clicked to get there."
	 */
	const onTheWay = ( id, pos, tie, prefer ) => {
		const len = Math.hypot( pos.x - lay.C.x, pos.y - lay.C.y ), busy = labelled().concat( settled, [ midBox ] );
		const point = ( f ) => ( { x: lay.C.x + ( pos.x - lay.C.x ) * f, y: lay.C.y + ( pos.y - lay.C.y ) * f } );
		const clearAt = ( w ) => WAY.find( ( f ) => {
			const { x, y } = point( f );
			return x - w / 2 > 3 && x + w / 2 < W - 3 && !busy.some( ( b ) => x - w / 2 < b.x2 + 2 && b.x1 < x + w / 2 + 2 && y - 12 < b.y2 + 2 && b.y1 < y + 12 + 2 );
		} );
		// as wide as it was first, a show with some of its name; then cut tighter and tighter, a show to its night alone
		const room0 = Math.max( 92, Math.min( 190, len - 64 ) );
		const rungs = [ [ room0, false ] ].concat( [ 150, 120, 96, 72 ].filter( ( r ) => r < room0 ).map( ( r ) => [ r, true ] ) );
		for ( const [ room, bare ] of rungs ) {
			const fit = pillsFor( tie, room, 1, prefer, undefined, bare );
			const f = fit.shown.length ? clearAt( fit.shown[ 0 ].w ) : undefined;
			if ( f !== undefined ) {
				const at = point( f );
				placePills( sc, a, id, tie, at.x - room / 2, at.x + room / 2, at.y, 1, 1, 0, prefer, undefined, undefined, bare );
				return;
			}
		}
		const at = point( 0.58 ), room = Math.min( 200, W * 0.32 );
		placePills( sc, a, id, tie, at.x - room / 2, at.x + room / 2, at.y, 1, 0, 0, prefer, { shy: true, owner: 'p' + id, is: undefined } );
	};
	ring.slice( 0, shown ).forEach( ( c, i ) => {
		const named = i < n;
		const pos = named ? lay.named[ seats[ i ] ] : spots[ beads[ i - n ] ];
		if ( !pos ) {
			return;                                                      // a bead whose place this frame hasn't got (seatHome)
		}
		const by = named && came.has( c.id );
		addNode( sc, c.id, pos, named ? 'named' : 'dot',
			Object.assign( { r: dotRadius( c.tie.w ), delay: named ? 80 + i * 40 : 300, tie: c.apart ? undefined : c.tie }, named ? names[ i ] : null ) );
		if ( c.apart ) {                                             // on the song, and tied to the soloist by nothing the sources name: the song's line says so
			if ( songAt ) {
				sc.lines.set( 'sp' + c.id, { a: 'song', b: 'p' + c.id, u: -1, v: c.id, tie: { played: true, tier: 0, w: 0.35 }, stands: 'tie', hue: ON_IT,
					w: lineWidth( { w: 0.35 } ), o: named ? 0.6 : 0, role: 'spoke', c: c.id, quiet: true, fine: !named, delay: 300 } );
			}
			return;
		}
		// With a step further in sight, the rest of the company are on thin lines from the middle, as on the cards:
		// then every dot says how it is reached. Without, their lines wait for a pointer.
		const fk = named ? forkOf.get( c.id ) : undefined;
		if ( fk !== undefined ) {                                    // a branch of a fork: from where the stem splits, out to them
			addLine( sc, a, c.id, c.tie, { pts: K_branch( forks[ fk ].at, forks[ fk ].dir, pos ), pin: [ false, true ], o: 0.9, role: 'spoke', c: c.id,
				delay: 160 + i * 40 } );
			return;
		}
		addLine( sc, a, c.id, c.tie, { o: named ? ( by ? 1 : 0.9 ) : ( out ? FAINT : 0 ), quiet: !named, fine: !named && !!out, emph: by,
			delay: named ? 120 + i * 40 : 300, role: 'spoke', c: c.id } );
	} );
	// The line the reader came down says what it is, on it: once every face and name is set down, so it lies over none.
	ring.slice( 0, n ).forEach( ( c, i ) => {
		if ( !c.apart && came.has( c.id ) ) {
			onTheWay( c.id, lay.named[ seats[ i ] ], c.tie, v.by );
		}
	} );
	// The route home, said once and said straight (Justin, #connectome, 15 Nov 2026, 04:53Z): the cut's own
	// song on the line to the first one the reader passed — the record's artist, when they're not who this
	// is — with its way into Rabbithole where the cut has one. Not the tie's guess: what the page states.
	const home = G.songcast ? G.songcast[ v.via ] : null;
	if ( home && v.keep && v.keep.length ) {
		const homeId = v.keep[ 0 ] !== a && seatOf.get( v.keep[ 0 ] ) ? v.keep[ 0 ] : ( v.keep[ 1 ] !== a && seatOf.get( v.keep[ 1 ] ) ? v.keep[ 1 ] : null );
		const rec = ( home.on || [] )[ 0 ];
		if ( homeId !== null && rec !== undefined ) {
			onTheWay( homeId, seatOf.get( homeId ), { ev: [ { m: rec, how: K.TRACK, songs: [ home.song ] } ] }, undefined );
		}
	}
	// A line says what it is wherever there's room for it to (Justin, #connectome, 15 Nov 2026: "almost always
	// label lines"): the first thing the two share, by what comes first (K.standing). Where there isn't room, and
	// on the lines to those further off, it's said when the far end is pointed at or touched.
	const said = new Set( [ ...sc.pills.values() ].map( ( p ) => lineKey( p.u, p.v ) ) );
	forks.forEach( ( f, k ) => {                                     // each fork's stem, and what it is, where it splits
		const tie = f.tie;
		sc.lines.set( 'fk' + k, { a: 'p' + a, b: undefined, u: a, v: f.members[ 0 ].id, pts: K_branch( lay.C, null, f.at ), pin: [ true, false ], role: 'trunk',
			tie, e: f.e, piece: f.piece, stands: 'piece', strand: true, w: Math.min( 5.5, 2.4 + 0.55 * f.members.length ), o: 1, delay: 110 + k * 30 } );
		const room = Math.min( 190, W * 0.3 );
		const had = new Set( sc.pills.keys() );
		placePills( sc, a, f.members[ 0 ].id, tie, f.pill.x - room / 2, f.pill.x + room / 2, f.pill.y, 1, 1, 180 + k * 30, f.piece, undefined, f.e );
		for ( const key of [ ...sc.pills.keys() ].filter( ( x ) => !had.has( x ) ) ) {   // keyed by the fork, so a tine's own pill on the same record doesn't take its place
			sc.pills.set( 'fk' + k + key, sc.pills.get( key ) );
			sc.pills.delete( key );
		}
	} );
	const taken = labelled().concat( settled );
	const onLine = ( from, to, f, room ) => ( { x1: from.x + ( to.x - from.x ) * f - room / 2, x2: from.x + ( to.x - from.x ) * f + room / 2, y: from.y + ( to.y - from.y ) * f } );
	// Who is named in sight: a line that says a song ends at its artist or its writer, or at another of its ensemble
	// only with them in sight (K.mayEnd; Justin, #connectome, 15 Nov 2026, 07:29Z).
	const seen = new Set( [ a, ...mine.map( ( c ) => c.id ), ...( out ? out.fars.filter( ( f ) => f.named ).map( ( f ) => f.id ) : [] ) ] );
	const whisper = ( u, id, tie, from, to, f, say ) => {           // said only when the far end is pointed at
		const room = Math.min( 200, W * 0.32 ), clearOf = ( b ) => b.x + 70 < midBox.x1 || b.x - 70 > midBox.x2 ||
			b.y + 13 < midBox.y1 || b.y - 13 > midBox.y2;
		// along the line either way, until clear of the middle's own name; nowhere clear, where it was
		const g = [ f, f + 0.08, f - 0.08, f + 0.16, f - 0.16, f + 0.24, f - 0.24 ].filter( ( x ) => x > 0.12 && x < 0.92 )
			.find( ( x ) => clearOf( { x: from.x + ( to.x - from.x ) * x, y: from.y + ( to.y - from.y ) * x } ) );
		const at = onLine( from, to, g === undefined ? f : g, room );
		placePills( sc, u, id, tie, at.x1, at.x2, at.y, 1, 0, 0, undefined, { shy: true, owner: 'p' + id, is: undefined }, say ? say.e : undefined );
	};
	// Of the things two share that come first alike, a line says one no other line here has said yet: eight
	// lines that all say "August" say less than eight that say what else there is.
	// Each song or show is said on one line only (Justin, #connectome, 15 Nov 2026): of two who share ten songs of
	// a record, the line says one no other line has, not the first by the alphabet; a line with nothing left
	// unsaid says it only when its far end is pointed at.
	const heard = new Set( [ ...sc.pills.values() ].map( ( p ) => p.piece ) );
	// a line first says what its far end was named by (fewPer's `by`), so two lines by one record or show at most;
	// and a song only where it may end at them (K.mayEnd)
	const fresh = ( tie, by, end ) => {
		for ( const say of K.sayings( G, tie, by ) ) {
			if ( !heard.has( say.piece ) && K.maySay( G, say, end, seen ) ) {
				return say;
			}
		}
		return undefined;
	};
	ring.slice( 0, shown ).forEach( ( c, i ) => {
		const pos = i < n ? seatOf.get( c.id ) : spots[ beads[ i - n ] ], len = pos ? Math.hypot( pos.x - lay.C.x, pos.y - lay.C.y ) : 0;
		if ( !pos || c.apart || said.has( lineKey( a, c.id ) ) ) {
			return;
		}
		const fk = i < n ? forkOf.get( c.id ) : undefined;
		if ( fk !== undefined ) {
			// A branch of a fork: the stem has said what they share; the branch says what else of theirs plays, where
			// there's room on it, so a fork shows more music to listen to, not less (Justin, #connectome, 19 Dec 2026,
			// 21:32Z: "let's make sure we're actually using it to increase the number of listenable connections").
			// At the knob's sparsest a fork says its stem and no more: in a picture, whose words are bigger, a picker of
			// many forks had a pill on every tine round a ring of five names (Sam Bush: seven), the densest thing in it.
			if ( NAMED_DENSITY === 0 ) {
				return;
			}
			const run = K_branch( forks[ fk ].at, forks[ fk ].dir, pos ), room = Math.min( 170, W * 0.26 );
			let say;
			const all = [ ...K.sayings( G, c.tie, c.by ) ], tine = forks[ fk ].e.how === K.TRACK;
			// on a record's fork, their track of it first; then whatever else of theirs plays
			for ( const x of ( tine ? all.filter( ( y ) => y.e.m === forks[ fk ].e.m ) : [] ).concat( all ) ) {
				if ( !heard.has( x.piece ) && ( K.plays( G.music[ x.e.m ] ) || ( tine && x.e.m === forks[ fk ].e.m ) ) && K.maySay( G, x, c.id, seen ) ) {
					say = x;
					break;
				}
			}
			const fit = say ? pillsFor( c.tie, room, 1, say.piece, say.e ) : { shown: [] }, w = fit.shown.length ? fit.shown[ 0 ].w : 0;
			const k = w && W >= 560 ? [ 9, 8, 10, 7, 11 ].find( ( j ) => {
				const { x, y } = run[ j ];
				return x - w / 2 > 3 && x + w / 2 < W - 3 && !taken.some( ( b ) => x - w / 2 < b.x2 + 2 && b.x1 < x + w / 2 + 2 && y - 12 < b.y2 + 2 && b.y1 < y + 12 + 2 );
			} ) : undefined;
			if ( k === undefined ) {
				return;
			}
			const at = run[ k ];
			placePills( sc, a, c.id, c.tie, at.x - room / 2, at.x + room / 2, at.y, 1, 1, 220 + i * 40, say.piece, undefined, say.e );
			heard.add( say.piece );
			taken.push( { x1: at.x - w / 2, y1: at.y - 12, x2: at.x + w / 2, y2: at.y + 12 } );
			return;
		}
		// A label lies across its line, not along it: it may be wider than the line is long, if nothing else is there.
		const room = Math.min( out ? 150 : 190, W * 0.3 ), say = fresh( c.tie, c.by, c.id ), fit = say ? pillsFor( c.tie, room, 1, say.piece, say.e ) : { shown: [] };
		const w = fit.shown.length ? fit.shown[ 0 ].w : 0;
		const f = say && i < n && w && W >= 560 && len >= 120 ? [ 0.56, 0.47, 0.65, 0.4, 0.72, 0.34 ].find( ( t ) => {
			const x = lay.C.x + ( pos.x - lay.C.x ) * t, y = lay.C.y + ( pos.y - lay.C.y ) * t;
			return !taken.some( ( b ) => x - w / 2 < b.x2 + 2 && b.x1 < x + w / 2 + 2 && y - 12 < b.y2 + 2 && b.y1 < y + 12 + 2 );
		} ) : undefined;
		if ( f === undefined ) {
			whisper( a, c.id, c.tie, lay.C, pos, 0.58, K.lineSays( G, c.tie, c.id, seen, c.by ) );
			return;
		}
		const at = onLine( lay.C, pos, f, room );
		placePills( sc, a, c.id, c.tie, at.x1, at.x2, at.y, 1, 1, 200 + i * 40, say.piece, undefined, say.e );
		heard.add( say.piece );
		taken.push( { x1: ( at.x1 + at.x2 ) / 2 - w / 2, y1: at.y - 12, x2: ( at.x1 + at.x2 ) / 2 + w / 2, y2: at.y + 12 } );
	} );
	for ( const f of out ? out.fars : [] ) {
		whisper( f.by, f.id, f.tie, seatOf.get( f.by ), f.at, 0.5, f.say );
	}
	// Between two the reader came by, a line of the web is the way they came, and stays as plain as it was.
	for ( const t of web ) {
		sc.lines.set( lineKey( t.u, t.v ), { a: 'p' + t.u, b: 'p' + t.v, u: t.u, v: t.v, tie: t.tie, stands: 'tie', role: 'web', quiet: true,
			w: lineWidth( t.tie ), o: lay.web ? webShade( t.bow, came.has( t.u ) && came.has( t.v ) ) : 0, bow: t.bow, delay: 300 } );
	}
	// A step further: each on a line straight out from the one they're reached by. The way the reader came, on
	// out past the one they came by, is as plain as it was.
	for ( const f of out ? out.fars : [] ) {
		const walked = came.has( f.by ) && ( v.keep || [] ).includes( f.id );
		addNode( sc, f.id, f.at, f.named ? 'far' : 'dot', Object.assign( { r: 3.8, by: f.by, tie: f.tie, delay: 360 }, f.name ) );
		// a line a step out answers a click with the two-hop view, middle and far end (Justin, #connectome, 15 Nov 2026)
		addLine( sc, f.by, f.id, f.tie, { o: walked ? 0.95 : ( f.named ? 0.78 : 0.45 ), role: 'far', c: f.id, delay: 360 } );
	}
	// The beads named too, small (Justin, #connectome, 17 Nov 2026: "In the challenge mode, I think every dot needs
	// to be labeled, even the tiny ones. Otherwise the game turns into a game of hover-over-the-dot-to-see ... in
	// general, I think it makes sense to put small labels on many more dots, even outside challenge mode (maybe not
	// on mobile)"): where a name has room beside its bead, clear of the lines and of every other name; in a
	// challenge every bead, the crowded ones straight out.
	// On a finger's screen and in a narrow frame too, which had them only in a challenge: there a view with few named
	// was a few names and a cloud of dots, with the room to say who they are (Justin, #connectome, 20 Dec 2026, 05:30Z:
	// "Even for the most sparse settings, let's show the names of the small peripheral dots if there's room. I don't
	// like wasting space and leaving the viewer to wonder what the dots are"). Room is all that decides (K.beside),
	// and what a line says on it (a pill that is in sight) is room taken: a bead's name went under one.
	{
		let pts, boxes;
		if ( out ) {
			( { pts, boxes } = out );
		} else {
			pts = [];
			boxes = [ { x1: lay.C.x - 26, y1: lay.C.y - 26, x2: lay.C.x + 26, y2: lay.C.y + 26 }, midBox ];
			mine.forEach( ( c, i ) => {
				const pos = lay.named[ seats[ i ] ], nm = names[ i ];
				pts.push( ...K.along( lay.C, pos ) );
				boxes.push( { x1: pos.x - 15, y1: pos.y - 15, x2: pos.x + 15, y2: pos.y + 15 },
					nameBox( pos, nm.dx || 0, wide( nm.label, FONT.named ) / 2, pos.below ? 18 : -18 - tx( 18 ), pos.below ? 18 + tx( 18 ) : -18 ) );
			} );
			web.forEach( ( t ) => pts.push( ...K.along( seatOf.get( t.u ), seatOf.get( t.v ), t.bow ) ) );
		}
		const said = [ ...sc.pills.values() ].filter( ( p ) => !p.shy ).map( ( p ) => ( { x1: p.x - p.w / 2 - 2, y1: p.y - pillHalf( p ) - 2, x2: p.x + p.w / 2 + 2, y2: p.y + pillHalf( p ) + 2 } ) );
		nameBeads( sc, lay.C, pts, boxes.concat( said ), W, H, !!GAME );
	}
	sc.web = lay.web;
	sc.deep = !!out;
	sc.far = out ? out.fars : [];
	sc.company = comp;
	sc.shown = shown;
	sc.head = [ first( a ), pageMark( a, true ), ring.length > n ? h( 'button', { type: 'button', class: 'turn',
		title: `Others ${ first( a ) } has played with${ comp.length > playedWith ? ', or is on a record with' : '' }: ${ n - stay } more of the ${ ring.length - stay }`,
		onclick: () => go( { a, turn: ( v.turn || 0 ) + 1 } ) }, '↻ others' ) : null ];
	sc.sub = comp.length ?
		( looseOnly && !onRecord ? [ 'Presumed on a show with ', h( 'b', null, K.plural( presumedOnly, 'picker' ) ),
			' the sources here know: billed to a band, its lineup from the band\'s page' ] :
		[ looseOnly ? 'On a record with ' : 'Has played with ', h( 'b', null, K.plural( looseOnly ? onRecord : playedWith, 'picker' ) ), ' the sources here know' +
			( looseOnly ? ', tracks unknown' : ( onRecord ? `, and is on a record with ${ onRecord } more` : '' ) ) +
			( presumedOnly && !( looseOnly && !onRecord ) ? `, and presumed on a show with ${ presumedOnly } more` : '' ) ] ) :
		[ 'Nobody the sources here know has played with them yet.' ];
	return sc;
}

/* ------------------------------------------------------------------------------------------------------------
 * Inside out: one piece of music in the middle, and where its pickers lead. The circles are pieces; a line is
 * the pickers on both ends of it, the first of them named on a tag.
 * --------------------------------------------------------------------------------------------------------- */

/* ------------------------------------------------------------------------------------------------------------
 * Your rabbithole: every song that has been on in Rabbithole, oldest first, and who the listener followed from each
 * to the next (Justin, #connectome, 15 Nov 2026: Rabbithole's walk "with the same UI we've built for this explorer
 * ... more like a flow chart than a constellation"). The songs are circles, as in a piece's view; a line from one
 * to the next is the picker followed, named on it; a song reached without following anyone hangs on a faint line.
 * It runs as a snake, left to right, down a row and back again (Justin, 09:42Z: "I don't like the flow chart being
 * strictly vertical"), the song on now last, and a long walk scrolls. Round each song, faint, the roads it didn't
 * take: where its other pickers lead, each a bead on a thin line, to be pointed at and gone to (the same ask:
 * "constellation-ish in the sense of showing other unused but potential connections and allowing the user to
 * explore those").
 * --------------------------------------------------------------------------------------------------------- */

let walkHops = null;                    // the walk, as Rabbithole keeps it: [{ cid, song, via, at }], oldest first
let walkNow = { cid: null, playing: false, song: null, night: null };   // the song on now: its track, whether it plays,
                                                                     // its name and the night the graph has it in (a tape's)
let walkAt = null;                      // where the walk stands, the player's `at` (magent, 16 Nov): null when it doesn't say
let walkChasing = null;                 // who is chased, by name (Justin, 15 Nov 2026: "very super bigly highlighted")
let walkChaseMode = null;               // and how: 'chase', the rabbit where the reader put it; 'quest', where the music led it
/*
 * Somebody else's rabbithole, looked at in Rabbithole (Justin, #connectome, 30 Dec 2026, 02:56Z: "Isn't the whole point to
 * share the rabbithole, including the experience of digging it?"): the walk word says whose ({ title, here }), and the page
 * is opened saying so (whose=1), so it never shows the reader's own walk while it waits for theirs. The same drawing, in
 * words that say it is theirs; a song pressed plays here, on the reader's own, and there is nothing of it to forget.
 */
const WHOSE = !!HOST && new URLSearchParams( location.search ).get( 'whose' ) === '1';
let walkWhose = WHOSE ? { title: 'Somebody’s rabbithole', here: 'they are here' } : null;
let walkFoot = true;                    // the reader is at the foot of the walk: a new song keeps them there
let road = null;                        // a road from the song on now, gone to: { cid, via }; played from there, it's that picker followed
let walkGlint = null;                   // the walk moved on its own, once: { from, to, back, t }, shown as it moves, then gone
let walkAhead = [];                     // what is queued after the song on now, in the order it plays: [{ cid, song, via, why, own }]
/*
 * The rabbithole's path, behind and ahead (Justin, #connectome, 28 Dec 2026, 00:44Z: "We need to show the path of the
 * current rabbithole, so we need a color for 'behind' and a color for 'ahead' (where we're playing through a playlist).
 * If I'm just questing or chasing, I'd like to see the path ahead of me animate and come to life for the last 10 seconds
 * of the song (or rapidly if I click 'next')").
 *
 * A playlist's next song is ahead all along. A quest's or a chase's (`own`: Rabbithole lined it up itself) is not drawn
 * until the song on now has leadMs left: then the way to it draws itself in RISE_MS, out of the song, through whoever is
 * followed, to the next one, and stands there whole until the song ends (walkLead; Rabbithole says how many seconds are
 * left). It took all thirty, so on a graph the next song was in sight for the last eight (Justin, #connectome, 31 Dec
 * 2026, 20:51Z: "I think it's better for it to start at -30 (on the graph) and be finished by -20, to give the user a
 * chance to decide if they want to go elsewhere"). A song that changes before
 * its way ahead was up -- next pressed, or a song whose length nobody knew -- gets the same in QUICK_MS, and the graph
 * goes to the new song when that is done (walkGoing; goFromHost holds the move).
 */
const QUICK_MS = 560, RISE_MS = 10000;
let leadMs = 30000;                     // how long before a song ends the way ahead starts to come up, as the player says it (walk.js LEAD_S)
let walkLead = null;                    // the last seconds of the song on now: { t0, total, held }; held: how far in it stopped, paused
let walkGoing = null;                   // the song changed with its way ahead not up: { from, to, t0, total }
let walkCame = null;                    // the queued song that came on, until the walk has it as a hop (one is written at its first note)
let aheadGone = 0;                      // the queue came empty with the song still on: a moment's grace before nothing is ahead
let goingTimer = 0, heldGo = null;      // the move the shell asked for while the way ahead was drawing: { to, fresh }
let pathDrawn = '';                     // the path as this view was last drawn with it (pathSig): a way ahead that has come all the way up since is drawn again, as any way is
let pathMid = null;                     // what the path last ran through, by pathId: the next middle slides in from where it stood ahead

/** The clock a way ahead rises by, or null: the quick one while a song changes, else RISE_MS of the song's last seconds.
 *  `done`: all of it is up, and it is drawn as any way is, rabbits and all (rabbitsOut). */
function riseNow() {
	const t = performance.now();
	if ( walkGoing ) {                                               // drawn, it stands until the graph moves on (goFromHost, goingOver)
		return { t0: walkGoing.t0, total: walkGoing.total, held: null, key: 'q' + Math.round( walkGoing.t0 ) };
	}
	if ( !walkLead ) {
		return null;
	}
	const done = ( walkLead.held !== null ? walkLead.held : t - walkLead.t0 ) >= walkLead.total;
	return { t0: walkLead.t0, total: walkLead.total, held: walkLead.held, done,
		key: done ? 'up' : 'l' + Math.round( walkLead.t0 / 100 ) + ( walkLead.held === null ? '' : 'h' + Math.round( walkLead.held / 100 ) ) };
}
const riseSig = ( d ) => ( d.rise ? ( ( riseNow() || { key: '' } ).key + '@' + d.rise.from ) : '' );

/** A mark of the way ahead as it comes up: `d.rise` is the part of the clock that is its own ({ from, len }, in parts of
 *  the whole). A line draws itself from its near end; a song or a name fades in. Paused with the song. */
function riseOn( el, d, kind ) {
	const c = riseNow();
	const target = kind === 'line' ? el.querySelector( '.band, .core' ) : el;
	if ( !c || !target ) {
		return;
	}
	el.classList.add( 'rising' );
	if ( kind === 'line' ) {
		target.setAttribute( 'pathLength', '100' );
	}
	const at = c.held !== null ? c.held : performance.now() - c.t0;
	target.style.animationDuration = Math.max( 1, d.rise.len * c.total ).toFixed( 0 ) + 'ms';
	target.style.animationDelay = ( d.rise.from * c.total - at ).toFixed( 0 ) + 'ms';
	target.style.animationPlayState = c.held !== null ? 'paused' : 'running';
}

/** What a step of the walk is, as the path names it: a tape's song is its night (two songs of one night are one place). */
const pathId = ( cid ) => ( /^archive\.org\/[^/]+\//.test( cid ) ? 'lma:' + cid.split( '/' )[ 1 ] : cid );
let nightPieces = null;
/** The piece a step is in the graph: its track or record (walkSteps), or the night of its tape, where the graph holds it. */
function pathPiece( st ) {
	if ( st.piece !== undefined ) {
		return st.piece;
	}
	const key = pathId( st.cid );
	return key === st.cid ? undefined : nightByKey( key );
}
/** A record or a show of the graph by its key, as a piece; undefined where it holds none by it. */
function nightByKey( key ) {
	if ( !nightPieces || nightPieces.G !== G ) {
		nightPieces = { G, by: new Map( G.music.map( ( m, i ) => [ m.key, G.whole[ i ] ] ).filter( ( e ) => e[ 0 ] && e[ 1 ] !== undefined ) ) };
	}
	return nightPieces.by.get( key );
}

/** The walk's steps, each with how it joins the one before it (K.stepJoins): who is on both, or which two of theirs have
 *  played together. A tape's song goes by its night, whichever tape of it is on. */
const joined = ( hops ) => K.stepJoins( G, K.walkSteps( G, hops ), stepPiece );
function stepPiece( st ) {
	const at = st.cid === walkNow.cid && walkNow.night ? nightByKey( walkNow.night ) : undefined;
	return at === undefined ? pathPiece( st ) : at;
}
/** Two who have played together, between a song and the next: who is on which, and where they did, in a sentence each. */
function joinSays( join, before, after ) {
	return [ first( join.by ) + ' is on ' + before + ', ' + first( join.to ) + ' on ' + after,
		'together: ' + leads( join.tie ).long + ( join.tie.ev.length > 1 ? ' · ' + K.together( join.tie ) : '' ) ];
}

/** What the walk is and what is ahead of it, as a path is drawn from: while a song changes, as it was, with the song
 *  gone to coming up; once it has, with that song as the stand before the walk has written it. */
function pathWalk() {
	let hops = ( walkHops || [] ).filter( ( hp ) => hp && hp.cid );
	let at = walkAt !== null ? Math.max( 0, Math.min( walkAt, hops.length - 1 ) ) : hops.length - 1;
	const rise = riseNow();
	const going = walkGoing;
	let ahead = walkAhead;
	if ( going ) {
		// as the walk stood when the song changed, whatever it has written since: out of the song left, to the one gone to
		const k = hops.map( ( hp ) => hp.cid ).lastIndexOf( going.from );
		if ( k >= 0 ) {
			hops = hops.slice( 0, k + 1 );
			at = k;
		}
		ahead = [ going.to ];
	} else if ( walkCame && walkCame.cid === walkNow.cid && hops.length && at === hops.length - 1 && hops[ at ].cid !== walkNow.cid ) {
		hops = hops.concat( [ walkCame ] );
		at = hops.length - 1;
	}
	return { hops, at, rise, ahead: ahead.filter( ( a ) => !a.own || rise ) };
}

/** What of the walk a path is drawn from, as one word: another word, another drawing. */
function pathSig() {
	const w = pathWalk();
	return [ w.hops.length, w.hops.length ? w.hops[ w.hops.length - 1 ].cid : '', w.at, w.ahead.map( ( a ) => a.cid + ( a.own ? '*' : '' ) ).join( ',' ), w.rise ? w.rise.key : '' ].join( '|' );
}

/**
 * The path through the music in the middle of a graph, laid over its scene: the song the rabbithole came from, out past
 * whoever was followed here, and the song it goes to, out past whoever is followed there, each on a band of the path's
 * own colour under the lines (behind, ahead). A song reached by nobody (next on the record, a warp) hangs from the
 * middle itself. Only in Rabbithole, and only where the middle is a song or a night of the walk.
 */
function pathOver( sc, v ) {
	for ( const part of [ sc.nodes, sc.lines, sc.pills ] ) {
		for ( const k of [ ...part.keys() ] ) {
			if ( k.indexOf( 'path~' ) === 0 ) {
				part.delete( k );
			}
		}
	}
	for ( const l of sc.lines.values() ) {
		delete l.onPath;
	}
	sc.pathed = false;
	if ( !HOST || MINI || PIC || !G || !v || v.walk || v.way || v.x || v.b !== undefined || v.mb !== undefined || !walkHops ) {
		return;
	}
	const cidMid = v.playing !== undefined ? v.playing : ( v.cut !== undefined && v.a === undefined ? v.cut : undefined );
	const anchor = cidMid !== undefined ? 'song' : ( v.m !== undefined ? 'q' + v.m : null );
	const A = anchor ? sc.nodes.get( anchor ) : null;
	if ( !A ) {
		return;
	}
	const nightKey = cidMid === undefined && M( v.m ) ? G.music[ M( v.m ).m ].key : null;
	const midId = cidMid !== undefined ? cidMid : ( nightKey || 'm' + v.m );
	const is = ( st ) => ( cidMid !== undefined ? st.cid === cidMid :
		pathId( st.cid ) === nightKey || ( st.cid === walkNow.cid && walkNow.night === nightKey ) || st.piece === v.m );
	const w = pathWalk();
	const steps = joined( w.hops.concat( w.ahead ) );
	const p = K.pathThrough( steps, w.hops.length, w.at, is );
	// The song that was ahead comes into the middle from where it stood, and the one left goes out from the middle.
	const mid = live.node.get( anchor );
	if ( pathMid && pathMid !== midId ) {
		const came = live.node.get( 'path~' + midId );
		const left = mid || [ ...live.node.values() ].find( ( it ) => !it.dead && it.d && ( it.d.stands === 'song' || it.d.kind === 'subject' ) );
		if ( came && !came.dead && left ) {
			was.set( 'path:' + pathMid, { x: left.x, y: left.y } );
			if ( mid ) {
				mid.x = came.x;
				mid.y = came.y;
			} else if ( A.is ) {
				was.set( A.is, { x: came.x, y: came.y } );
			}
		}
	}
	pathMid = midId;
	if ( !p ) {
		return;
	}
	const { W, H } = frame();
	// What is in the way of a song set down beside the graph: every mark, and every name as near as it can be reckoned.
	const boxes = [];
	const card = cardOn( v ) && !colOf( v ) ? cardRoom( W ).box : null;
	if ( card ) {
		boxes.push( { x: ( card.x1 + card.x2 ) / 2, y: ( card.y1 + card.y2 ) / 2, hw: ( card.x2 - card.x1 ) / 2 + 6, hh: ( card.y2 - card.y1 ) / 2 + 6 } );
	}
	boxes.push( { x: W - 34, y: H - 34, hw: 40, hh: 40 } );           // the QR code's corner
	for ( const d of sc.nodes.values() ) {
		const big = d.kind === 'subject' || [ 'song', 'act', 'venue', 'band', 'page' ].includes( d.stands );
		const r = big ? 34 : ( d.kind === 'dot' ? ( d.r || 4 ) + 4 : ( d.kind === 'far' ? 9 : 21 ) );
		boxes.push( { x: d.x, y: d.y, hw: r, hh: r } );
		const said = d.label || d.title || '';
		if ( said && d.kind !== 'dot' ) {
			const hw = Math.min( 170, wide( said, d.kind === 'far' ? FONT.far : FONT.named ) / 2 + 5 );
			if ( big ) {                                             // a middle's name is under it or over it, a line or three
				boxes.push( { x: d.x + ( d.dx || 0 ), y: d.y + ( d.above ? -52 : 62 ), hw: Math.max( hw, 70 ), hh: 30 } );
			} else if ( d.kind === 'far' ) {                         // one a step out: their name over or under their dot (songScene, egoScene)
				boxes.push( { x: d.x + ( d.dx || 0 ), y: d.y + ( d.below ? 24 : -14 ), hw, hh: tx( 11 ) } );
			} else {                                                 // a name, and under it what they play where the view says
				const two = !!d.inst;
				boxes.push( { x: d.x + ( d.dx || 0 ), y: d.y + ( d.below ? ( two ? 33 : 24 ) : ( two ? -41 : -32 ) ), hw, hh: tx( two ? 20 : 12 ) } );
			}
		} else if ( d.kind === 'dot' && d.label && d.at ) {          // a bead with its own small name beside it (nameBeads)
			const half = wide( d.label, FONT.bead ) / 2;
			boxes.push( { x: d.x + d.at.x + ( d.at.anchor === 'start' ? half : ( d.at.anchor === 'end' ? -half : 0 ) ), y: d.y + d.at.y - 4, hw: half + 2, hh: tx( 8 ) } );
		}
	}
	for ( const d of sc.pills.values() ) {
		if ( !d.shy ) {
			boxes.push( { x: d.x, y: d.y, hw: ( d.w || 40 ) / 2 + 3, hh: 14 } );
		}
	}
	const O = sc.oval;                                               // the oval everybody sits round: a song's place is kept by it (homes)
	const settle = ( is, at ) => O && !sc.homes.has( is ) && sc.homes.set( is, { x: ( at.x - O.C.x ) / O.rx, y: ( at.y - O.C.y ) / O.ry } );
	const over = ( mine ) => boxes.filter( ( b ) => mine.some( ( m ) => Math.abs( m.x - b.x ) < m.hw + b.hw && Math.abs( m.y - b.y ) < m.hh + b.hh ) ).length;
	// A place for a song of the path: out from `from` (who is followed, or the middle) the way `ang` points, as near
	// that as leaves it clear of everything else; null where the frame has no room.
	const seat = ( from, ang, lw, far, is ) => {
		let best = null;
		const stood = O && homes && homes.get( is );                  // where it stood when this view was first drawn: there, or the nearest clear of everything
		if ( stood ) {
			const home = { x: O.C.x + stood.x * O.rx, y: O.C.y + stood.y * O.ry };
			for ( const r of [ 0, 14, 28, 44, 62, 82, 104, 130, 160 ] ) {
				for ( let turn = 0; turn < ( r ? 360 : 1 ); turn += 30 ) {
					const x = Math.max( 22 + lw / 2, Math.min( W - 22 - lw / 2, home.x + r * Math.cos( turn * Math.PI / 180 ) ) );
					const y = Math.max( 62, Math.min( H - 104, home.y + r * Math.sin( turn * Math.PI / 180 ) ) );
					const hits = over( [ { x, y, hw: 22, hh: 22 }, { x, y: y + 41, hw: lw / 2 + 4, hh: 20 } ] );
					const cost = hits * 170 + Math.hypot( x - home.x, y - home.y );
					if ( !best || cost < best.cost ) {
						best = { x: Math.round( x ), y: Math.round( y ), cost, hits };
					}
				}
			}
			return best;
		}
		for ( const r of far ? [ 150, 185, 120, 225, 96 ] : [ 82, 104, 128, 156, 62, 190 ] ) {
			for ( const turn of [ 0, 20, -20, 40, -40, 62, -62, 88, -88, 118, -118, 150, -150 ] ) {
				const a = ang + turn * Math.PI / 180, x = from.x + r * Math.cos( a ), y = from.y + r * Math.sin( a );
				if ( x < 22 + lw / 2 || x > W - 22 - lw / 2 || y < 62 || y > H - 104 ) {
					continue;
				}
				const hits = over( [ { x, y, hw: 22, hh: 22 }, { x, y: y + 41, hw: lw / 2 + 4, hh: 20 } ] );
				const cost = hits * 1000 + Math.abs( turn ) * 1.3 + Math.abs( r - ( far ? 150 : 82 ) ) * 0.6;
				if ( !best || cost < best.cost ) {
					best = { x: Math.round( x ), y: Math.round( y ), cost, hits };
				}
			}
		}
		return best;
	};
	// One end of the path: the song `st`, on the side `how` (behind, ahead), reached by `via` (an id, or null) for `why`.
	// `join`: how the two songs join (K.stepJoins). By two who have played together, the band goes by the one of them on the
	// song in the middle, and the other, who is on the song at the end of it, is said there: it had gone by whoever was
	// followed, on that song or not (Justin, #connectome, 30 Dec 2026, 05:12Z).
	const end = ( st, how, via, why, sub, lean, join, says ) => {
		if ( join ) {
			const two = join.to !== undefined, here = how === 'behind' && !( p.walked && st === p.ahead ) ? join.to : join.by;
			via = two ? here : ( join.by !== undefined ? join.by : null );
			if ( two ) {
				sub = cut( sub + ' · ' + first( here === join.to ? join.by : join.to ), FONT.sub, W < 560 ? 130 : 200 );
			}
		}
		const V = via !== null && via !== undefined ? sc.nodes.get( 'p' + via ) : null;
		const viaAt = V && V !== A && V.kind !== 'dot' ? V : null;
		const label = cut( K.tapeTitle( st.song ) || st.song, FONT.piece, W < 560 ? 104 : 150 );   // a phone has less room for a name
		const lw = Math.max( wide( label, FONT.piece ), wide( sub, FONT.sub ) );
		const ang = viaAt ? Math.atan2( viaAt.y - A.y, viaAt.x - A.x ) : lean;
		const at = seat( viaAt || A, ang, lw, !viaAt, 'path:' + pathId( st.cid ) );
		if ( !at ) {
			return;
		}
		settle( 'path:' + pathId( st.cid ), at );
		boxes.push( { x: at.x, y: at.y, hw: 22, hh: 22 }, { x: at.x, y: at.y + 41, hw: lw / 2 + 4, hh: 20 } );
		const key = 'path~' + pathId( st.cid ), piece = pathPiece( st );
		const up = how === 'ahead' && st.own && w.rise && !w.rise.done;              // a quest's or a chase's: coming up as the song ends
		const common = { x: at.x, y: at.y, kind: 'named', label, path: how, o: 1, delay: 0, cid: st.cid, is: 'path:' + pathId( st.cid ), says,
			...( up ? { rise: { from: 0.74, len: 0.26 } } : {} ) };
		sc.nodes.set( key, piece !== undefined && M( piece ) ? Object.assign( { piece, stands: 'piece', below: true, sub, gemsOff: true }, common ) :
			Object.assign( { stands: 'loose', anchor: 'middle', sub: '', note: sub }, common ) );
		const line = ( k, a, b, rise ) => sc.lines.set( 'path~' + how[ 0 ] + k, { a, b, stands: 'thread', role: 'path', path: how, who: [], w: 6, o: 1,
			quiet: true, warp: why === 'warp', delay: 0, ...( up ? { rise } : {} ) } );
		// drawn the way the music goes: out of the song behind, into the middle; out of the middle, into the song ahead
		const [ a, b ] = how === 'behind' ? [ key, anchor ] : [ anchor, key ];
		if ( viaAt ) {
			line( 1, a, 'p' + via, { from: 0, len: 0.4 } );
			line( 2, 'p' + via, b, { from: 0.4, len: 0.36 } );
			for ( const l of sc.lines.values() ) {                   // their spoke to the middle lies along the band: a press on it is on the path (whatOf)
				if ( l.role !== 'path' && ( ( l.a === anchor && l.b === 'p' + via ) || ( l.b === anchor && l.a === 'p' + via ) ) ) {
					l.onPath = how;
				}
			}
		} else {
			line( 1, a, b, { from: 0, len: 0.76 } );
		}
		sc.pathed = true;
		if ( at.hits ) {
			sc.pathHits = ( sc.pathHits || 0 ) + at.hits;
		}
	};
	sc.pathHits = 0;
	// what the join of a step says, where it is by two and not one: who is on which song, and where they played together
	const saysOf = ( st ) => {
		const before = st.join && st.join.to !== undefined ? steps[ st.i - 1 ] : null;
		return before ? joinSays( st.join, K.tapeTitle( before.song ) || before.song, K.tapeTitle( st.song ) || st.song ) : null;
	};
	// followed there, the walk says, by somebody who is not on the song before: nothing joins the two (K.stepJoins)
	const whyOf = ( st ) => ( st.viaName && st.join && st.join.by === undefined ? 'warp' : st.why );
	if ( p.behind && !is( p.behind ) ) {
		end( p.behind, 'behind', p.into.via, whyOf( p.into ), 'before this', Math.PI * 0.82, p.into.join, saysOf( p.into ) );
	}
	if ( p.ahead ) {
		end( p.ahead, p.walked ? 'behind' : 'ahead', p.ahead.via, whyOf( p.ahead ), p.walked ? 'after this' : 'up next', Math.PI * 0.18, p.ahead.join, saysOf( p.ahead ) );
	}
	if ( p.behind && !is( p.behind ) ) {
		trailBack( sc, { steps, p, is, boxes, settle, W, H, A } );
	}
}
/**
 * The songs before the one before: the trail on back, a song at a time, as far as there is room (Justin, #connectome, 29
 * Dec 2026, 04:07Z: "let's show more than just the most recent track played - show as many as we have room for!"). Each
 * goes on from the one after it on the same band, and says how far back it is, so the order reads off the graph. One is
 * set down only where it and its name lie clear of everything and its band clear of every mark and of the rest of the
 * path. The way that gets the most of them on is taken (a few ways followed at once, TRAIL_WAYS), the shortest of those;
 * the first with no place ends the trail. The further back, the fainter.
 */
const TRAIL_MOST = 9, TRAIL_WAYS = 10;
function trailBack( sc, { steps, p, is, boxes, settle, W, H, A } ) {
	const O = sc.oval, trail = K.trailOf( steps, p.lo, is, ( st ) => pathId( st.cid ), TRAIL_MOST );
	const nodeOf = ( st ) => sc.nodes.get( 'path~' + pathId( st.cid ) );
	const first = trail.length > 1 ? nodeOf( trail[ 0 ].step ) : null;
	if ( !first ) {
		return;
	}
	const marks = [ ...sc.nodes.values() ].filter( ( d ) => d.kind !== 'dot' && d !== first );
	const ahead = p.ahead && nodeOf( p.ahead );
	const fixed = boxes.concat( [ { x: 34, y: H - 22, hw: 40, hh: 24 }, { x: W - 118, y: H - 22, hw: 62, hh: 24 }, { x: 46, y: 18, hw: 52, hh: 22 } ] );   // and the stage's own buttons
	const meets = ( list, x, y, hw, hh ) => list.some( ( b ) => Math.abs( x - b.x ) < hw + b.hw && Math.abs( y - b.y ) < hh + b.hh );
	// how near a point is to the line between two others; whether two lines cross
	const off = ( m, a, b ) => {
		const dx = b.x - a.x, dy = b.y - a.y, t = Math.max( 0, Math.min( 1, ( ( m.x - a.x ) * dx + ( m.y - a.y ) * dy ) / ( dx * dx + dy * dy || 1 ) ) );
		return Math.hypot( m.x - a.x - t * dx, m.y - a.y - t * dy );
	};
	const side = ( a, b, m ) => Math.sign( ( b.x - a.x ) * ( m.y - a.y ) - ( b.y - a.y ) * ( m.x - a.x ) );
	const cross = ( a, b, c, d ) => side( a, b, c ) !== side( a, b, d ) && side( c, d, a ) !== side( c, d, b );
	const songs = trail.slice( 1 ).map( ( { step: st, back } ) => {
		const label = cut( K.tapeTitle( st.song ) || st.song, FONT.piece, W < 560 ? 96 : 124 ), sub = back + ' back', id = pathId( st.cid );
		const stood = O && homes && homes.get( 'path:' + id );
		return { st, back, id, label, sub, half: Math.max( wide( label, FONT.piece ), wide( sub, FONT.sub ) ) / 2 + 5,
			home: stood ? { x: O.C.x + stood.x * O.rx, y: O.C.y + stood.y * O.ry } : null };
	} );
	const low = tx( 21 ), under = 20 + low;                          // half as high as a name and the word under it, and how far under the mark that is
	let ways = [ { at: [ first ], bands: [ [ A, first ] ].concat( ahead ? [ [ A, ahead ] ] : [] ), mine: [], cost: 0 } ], best = ways[ 0 ];
	for ( const song of songs ) {
		if ( sc.nodes.has( 'path~' + song.id ) ) {
			break;                                                       // it is on the graph already, ahead: the trail has come round to it
		}
		const next = [];
		for ( const way of ways ) {
			const from = way.at[ way.at.length - 1 ], to = way.at.length > 1 ? way.at[ way.at.length - 2 ] : A;
			const on = Math.atan2( from.y - to.y, from.x - to.x ), found = [];
			const consider = ( x, y, cost ) => {
				const at = { x: Math.round( x ), y: Math.round( y ) };
				if ( x < 8 + Math.max( 24, song.half ) || x > W - 8 - Math.max( 24, song.half ) || y < 40 || y > H - 14 - under - low ||
					meets( fixed, x, y, 24, 24 ) || meets( fixed, x, y + under, song.half, low ) || meets( way.mine, x, y, 24, 24 ) || meets( way.mine, x, y + under, song.half, low ) ||
					marks.some( ( m ) => off( m, from, at ) < ( m.kind === 'far' ? 13 : 26 ) ) ||
					way.at.some( ( m ) => m !== from && off( m, from, at ) < 30 ) ||
					way.bands.some( ( [ a, b ] ) => a !== from && b !== from && cross( a, b, from, at ) ) ) {
					return;
				}
				found.push( { at, cost } );
			};
			if ( song.home ) {
				consider( song.home.x, song.home.y, 0 );
			}
			if ( !found.length ) {
				for ( const r of [ 92, 112, 134, 158, 184, 214, 250, 290, 340 ] ) {
					for ( let turn = -165; turn <= 165; turn += 15 ) {
						const a = on + turn * Math.PI / 180, x = from.x + r * Math.cos( a ), y = from.y + r * Math.sin( a );
						consider( x, y, song.home ? Math.hypot( x - song.home.x, y - song.home.y ) : Math.abs( turn ) * 0.35 + r );
					}
				}
			}
			// the cheapest few, none beside another
			found.sort( ( a, b ) => a.cost - b.cost );
			const few = [];
			for ( const c of found ) {
				if ( few.length < 6 && few.every( ( q ) => Math.hypot( q.at.x - c.at.x, q.at.y - c.at.y ) > 60 ) ) {
					few.push( c );
				}
			}
			few.forEach( ( c ) => next.push( { at: way.at.concat( [ c.at ] ), bands: way.bands.concat( [ [ from, c.at ] ] ), cost: way.cost + c.cost,
				mine: way.mine.concat( [ { x: c.at.x, y: c.at.y, hw: 24, hh: 24 }, { x: c.at.x, y: c.at.y + under, hw: song.half, hh: low } ] ) } ) );
		}
		if ( !next.length ) {
			break;
		}
		ways = next.sort( ( a, b ) => a.cost - b.cost ).slice( 0, TRAIL_WAYS );
		best = ways[ 0 ];
	}
	best.at.slice( 1 ).forEach( ( at, i ) => {
		const { st, back, id, label, sub } = songs[ i ], key = 'path~' + id, prev = trail[ i ].step;
		settle( 'path:' + id, at );
		const piece = pathPiece( st ), o = Math.max( 0.8, 1 - 0.04 * ( back - 1 ) );
		const common = { x: at.x, y: at.y, kind: 'named', label, path: 'behind', back, o, delay: 0, cid: st.cid, is: 'path:' + id };
		sc.nodes.set( key, piece !== undefined && M( piece ) ? Object.assign( { piece, stands: 'piece', below: true, sub, gemsOff: true }, common ) :
			Object.assign( { stands: 'loose', anchor: 'middle', sub: '', note: sub }, common ) );
		sc.lines.set( 'path~t' + back, { a: key, b: 'path~' + pathId( prev.cid ), stands: 'thread', role: 'path', path: 'behind', who: [], w: 6, o, quiet: true,
			warp: prev.why === 'warp', delay: 0 } );
	} );
}
// The snake's measures: a song's circle; the room at each side for a turn, and how far out it bows; the first row,
// from a row to the next (its names, the gap a turn's name sits in, the roads over the next row), and how far out
// a road's bead sits.
const WALK = { R: 15, side: 78, bend: 58, top: 92, pitch: 186, reach: 54 };

/** Why a line of the walk connects, said on it (Justin, 15 Nov 2026: every single line). The word rides the
 *  hop; the one you followed yourself says so by being a name alone. In the dock, too tight, the name says it. */
// warp: the reader sent the rabbit to a picker nothing playable connects the song before to (Justin, #connectome,
// 7 Dec 2026, 22:01Z: "just warp to them and note that on the rabbithole").
// show: the next song of a night played whole, whoever is on it (Justin, #connectome, 15 Dec 2026, 23:12Z: a show's graph
// needs a play button)
const WORDS = { chase: 'chased', quest: 'quested', trail: 'on the trail', next: 'queued next', now: 'jumped to', record: 'next on the record', show: 'next that night',
	road: 'down the road', warp: 'warped to', after: 'lined up' };
// The next of a night or a record, after something else came between (Justin, #connectome, 30 Dec 2026, 05:03Z: a song
// asked for next plays before the rest of the show): it goes back to it.
const BACK = { record: 'back to the record', show: 'back to the show' };
/** Whether two steps are of one night, or of one record: true where nothing here says. */
function oneWhole( why, a, b ) {
	if ( why === 'show' ) {
		const x = pathPiece( a ), y = pathPiece( b );
		return pathId( a.cid ) === pathId( b.cid ) || ( x !== undefined && x === y );
	}
	return !a.cut || !b.cut || ( a.cut.on || [] ).some( ( m ) => ( b.cut.on || [] ).includes( m ) );
}
function whyWord( why ) {
	return ( !MINI && why && WORDS[ why ] ) || '';
}

/** The walk as a browser keeps it for Rabbithole (localStorage "rabbithole-walk"), junk tolerated. The walk
 *  is one chain of connected songs (rabbithole:blu/walk-reset, 15 Nov 2026: { current, past } — a song played
 *  cold closed the one before); an older page kept a bare array. Either way, the songs of the rabbithole you
 *  are on. */
function storedWalk() {
	if ( WHOSE ) {
		return [];
	}
	try {
		const v = JSON.parse( window.localStorage.getItem( 'rabbithole-walk' ) || '[]' );
		const hops = Array.isArray( v ) ? v : ( v && typeof v === 'object' ? v.current : null );
		return Array.isArray( hops ) ? hops.filter( ( h ) => h && typeof h.cid === 'string' && h.cid ) : [];
	} catch ( e ) {
		return [];
	}
}

/** A word to Rabbithole, where the graph is its drawer; nothing anywhere else. */
function tell( msg ) {
	if ( HOST ) {
		window.parent.postMessage( Object.assign( { connectome: true }, msg ), location.origin );
	}
}

/**
 * A step's name: the song, whose it is, and a word on what it is to the walk. In the snake it hangs under the
 * circle (from its left edge at a row's left end, from its right edge at the right end, so it never runs out over
 * a turn), or, in the dock's middle, sits over it; in a single column, beside it.
 */
function stepLabel( g, d, R, name ) {
	const a = s( 'a', { class: 'way named', href: songLink( d.cid ), 'aria-label': name } );
	const lines = [ [ '', d.label ], d.sub ? [ 'sub', d.sub ] : null, d.note ? [ 'note' + ( d.now ? ' now' : ( d.ahead ? ' ahead' : '' ) ), d.note ] : null ].filter( Boolean );
	const out = d.here ? R + 9 : R;                              // where you are has a ring round it (hereRing): names clear it
	const x = d.anchor === 'start' ? -R : ( d.anchor === 'end' ? R : ( d.anchor ? 0 : out + 10 ) );
	const y0 = !d.anchor ? ( lines.length > 1 ? -3 : 5 ) : ( d.up ? -out - 8 - 14 * ( lines.length - 1 ) : out + 15 );
	if ( d.lit && !MINI && d.anchor ) {                          // the song on now: its ensemble's lines go down behind its name
		const w = Math.max( wide( d.label, FONT.piece ), d.sub ? wide( d.sub, FONT.sub ) : 0, 96 ) + 10;
		g.appendChild( s( 'rect', { class: 'ground', x: d.anchor === 'start' ? -R - 5 : ( d.anchor === 'end' ? R + 5 - w : -w / 2 ), y: y0 - 13, width: w, height: 14 * lines.length + 5, rx: 6 } ) );
	}
	lines.forEach( ( [ cls, text ], k ) => {
		a.appendChild( s( 'text', { class: cls || null, x, y: y0 + k * 14 + ( !d.anchor && k ? 1 : 0 ), 'text-anchor': d.anchor || 'start' }, text ) );
	} );
	g.appendChild( a );
}

/** The ensemble of a step of the walk, round under it: who (the cut's pickers the graph knows, or the night's), each one's name and the
 *  room they take, and in rows that fit a frame W wide, each row a list of their indexes. `left`: how much of the frame's
 *  left the path itself has (a single column's). FACES: how far under the song their circles are, and from row to row. */
const ON_IT_TIE = { played: false, tier: 0, w: 0.5, eras: [] };
const FACES = { at: 124, row: 76, foot: 70 };
function ensembleOf( st, W, left = 0 ) {
	const pc = st && !st.cut ? M( stepPiece( st ) ) : null;
	const band = ( st && st.cut && st.cut.pickers ? st.cut.pickers : pc ? pc.cast.map( ( id ) => [ id, '', '' ] ) : [] ).filter( ( b ) => b[ 0 ] >= 0 && b[ 0 ] < G.people.length );
	const labels = band.map( ( b ) => cut( first( b[ 0 ] ), FONT.named, left ? 76 : 140 ) );
	const ws = labels.map( ( l ) => Math.max( left ? 72 : 84, wide( l, FONT.named ) + ( left ? 12 : 16 ) ) );
	const rows = [];
	let has = 0;
	ws.forEach( ( w, k ) => {
		if ( !rows.length || has < w ) {
			rows.push( [] );
			has = W - 8 - left;
		}
		rows[ rows.length - 1 ].push( k );
		has -= w;
	} );
	return { band, labels, ws, rows };
}

/** A name's last word, for a tight spot: "Hull"; past a "Jr." or a "III". */
function surname( name ) {
	return name.trim().replace( /,?\s+(jr|sr|ii|iii|iv)\.?$/i, '' ).split( /\s+/ ).pop();
}

// The strands between two songs of the walk, one for each picker on both besides whoever was followed: how high the first
// goes, each past it, and how many there is room for: with more rows under this one, with none, and beside a single
// column, whose songs are `pitch` apart.
const STRANDS = { first: 84, step: 68, most: 3, alone: 5, beside: 2, pitch: 116 };

/**
 * What joins a song of the walk to the one before it, as a bacon graph has it (Justin, #connectome, 31 Dec 2026, 20:57Z:
 * "I think that it needs to feel more 'baconey' and work more like a bacon graph"): whoever was followed, their own
 * circle on the path; where nobody is on both, the two who have played together, and what they played on between them,
 * its line their tie; and everyone else on both songs, each their own circle on a strand from the one song to the other.
 * They were tags with a name on them.
 */
function walkBetween( sc, { st, a, p, W, j, via, word, turn, snaking, S, under, others, n, lifted, fore, tag, now } ) {
	const k = 'wv' + st.i, base = { step: st.i, ahead: fore, o: tag.o, delay: tag.delay, ...( tag.rise ? { rise: tag.rise } : {} ) };
	const picker = ( key, id, at, more ) => sc.nodes.set( key, Object.assign( { id, stands: 'picker', is: 'p' + id, kind: 'named', x: Math.round( at.x ), y: Math.round( at.y ),
		lit: first( id ) === walkChasing, followed: st.via === id, past: !now }, base, more ) );
	// where the path is, so far from the one song to the other: straight along a row or down the column, or out round a turn
	const on = ( t ) => ( turn ? { x: a.x + ( p.x - a.x ) * t + 3 * t * ( 1 - t ) * a.dir * WALK.bend, y: a.y + ( p.y - a.y ) * t * t * ( 3 - 2 * t ) } :
		{ x: a.x + ( p.x - a.x ) * t, y: a.y + ( p.y - a.y ) * t } );
	const side = turn ? ( a.dir > 0 ? 'left' : 'right' ) : ( snaking ? null : 'right' );   // beside their circle where the path goes down, over it along a row
	// Going down, clear of what hangs under the song before (its name, or the ensemble of where you are), and on a turn
	// over the strands of the row it comes to: at a height, and wherever the path is at that height.
	const top = a.y + ( under ? under + 16 : ( turn ? 78 : 54 ) );
	const down = ( t ) => {
		const at = on( t ), y = !side ? at.y : ( turn && lifted ? top : Math.max( at.y, top ) );
		let lo = 0, hi = 1;
		for ( let k = 0; side && k < 14; k++ ) {
			const m = ( lo + hi ) / 2;
			if ( on( m ).y < y ) {
				lo = m;
			} else {
				hi = m;
			}
		}
		return side ? on( lo ) : at;
	};
	const room = side ? ( turn ? Math.min( 190, W * 0.42 ) : W - p.x - 40 ) : Math.max( 60, S * ( j ? 0.36 : 0.62 ) );
	const named = ( id ) => Object.assign( { label: cut( first( id ), FONT.named, room ) }, side ? { side } : { below: false } );
	if ( j ) {
		const from = down( side ? 0.3 : 0.28 ), to = down( side ? 0.7 : 0.72 );
		to.y = side ? Math.max( to.y, from.y + 44 ) : to.y;
		picker( k, j.by, from, Object.assign( named( j.by ), { join: j } ) );
		picker( k + 'b', j.to, to, Object.assign( named( j.to ), { join: j } ) );
		sc.lines.set( 'wt' + st.i, { a: k, b: k + 'b', u: j.by, v: j.to, tie: j.tie, stands: 'tie', w: lineWidth( j.tie ) + 1.5, o: tag.o, delay: tag.delay, ...( tag.rise ? { rise: tag.rise } : {} ) } );
		const e = K.asRecord( G, j.tie.ev[ 0 ] ), bead = { x: Math.round( ( from.x + to.x ) / 2 ), y: Math.round( ( from.y + to.y ) / 2 ) };
		sc.nodes.set( 'wj' + st.i, Object.assign( { piece: K.pieceFor( G, e ), e, u: j.by, v: j.to, stands: 'piece', is: 'wj' + st.i, kind: 'dot', who: [ j.by, j.to ], r: 5 }, bead, base, { step: undefined } ) );
		const label = cut( [ word, K.naming( G, e ).short ].filter( Boolean ).join( ' · ' ), FONT.road, side ? room : S - 2 * WALK.R - 24 ), w = wide( label, FONT.road );
		sc.pills.set( 'wj' + st.i + 'n', Object.assign( {}, tag, { tag: undefined, stands: 'roadname', label, w, anchor: side === 'left' ? 'end' : ( side ? 'start' : 'middle' ),
			x: side ? bead.x + ( side === 'left' ? -14 : 14 ) : bead.x, y: side ? bead.y + 4 : bead.y - 52 } ) );
	} else {
		const more = others.length - n;                              // (said here where they have no strands of their own to be said over)
		picker( k, via, down( 0.5 ), Object.assign( named( via ), { inst: word || '', both: more > 0 && ( turn || !snaking ) ? others.slice( n ) : null } ) );
	}
	const mid = on( 0.5 );
	others.slice( 0, n ).forEach( ( id, q ) => {
		const far = snaking ? STRANDS.first + STRANDS.step * q + ( j ? 26 : 0 ) : 40 + 36 * q, bow = snaking ? { x: 0, y: -2 * far } : { x: -2 * far, y: 0 };
		const key = 'wp' + st.i + '.' + id;
		picker( key, id, { x: mid.x + bow.x / 2, y: mid.y + bow.y / 2 }, Object.assign( snaking ? named( id ) : { bare: true }, { followed: false, delay: base.delay + 40 + q * 30 } ) );
		// on the one and on the other: the braid any song has to whoever is on it (ON_IT), out to them and on
		[ [ 'w' + ( st.i - 1 ), key ], [ key, 'w' + st.i ] ].forEach( ( [ from, to ], half ) => sc.lines.set( key + '~' + half, { a: from, b: to, u: -1, v: id, tie: ON_IT_TIE, stands: 'tie',
			hue: ON_IT, role: 'spoke', c: id, id, step: st.i, followed: false, w: lineWidth( ON_IT_TIE ), o: 0.9 * tag.o, bow: { x: bow.x / 4, y: bow.y / 4 }, delay: base.delay + 30 + q * 30,
			...( tag.rise ? { rise: tag.rise } : {} ) } ) );
	} );
	if ( snaking && !turn && others.length > n ) {
		sc.pills.set( k + 'n', Object.assign( {}, tag, { tag: undefined, stands: 'roadname', label: '+' + ( others.length - n ) + ' more on both', anchor: 'middle', w: 80,
			x: Math.round( mid.x ), y: Math.round( mid.y - STRANDS.first - STRANDS.step * ( n - 1 ) - 44 ) } ) );
	}
}

function walkScene() {
	const sc = newScene();
	const hops = ( walkHops || storedWalk() ).filter( ( hp ) => hp && hp.cid );
	// A quest's or a chase's next song is not ahead until the song on now is ending, or has changed (riseNow): then it
	// comes up, its line first (Justin, #connectome, 28 Dec 2026, 00:44Z). A playlist's is ahead all along.
	// (a song gone to stands ahead until the walk has written it; then it is where you are, and its own next song waits)
	const going = walkGoing && !( hops.length && hops[ hops.length - 1 ].cid === walkGoing.to.cid ) ? walkGoing : null;
	const rise = going ? riseNow() : ( walkGoing ? null : riseNow() );
	const aheadAll = going ? [ going.to ] : walkAhead, aheadNow = aheadAll.filter( ( a ) => !a.own || rise );
	// The walk and what is queued after it, as one line of songs, so a song queued that the walk has heard is "again"
	const all = joined( hops.concat( aheadNow ) ), rising = !!rise && !rise.done;
	const steps = all.slice( 0, hops.length );
	const sum = K.walkSum( steps );
	// Where the walk stands (magent, 16 Nov: `at` rides the walk word beside `night`): the step you are on, not
	// the newest one — a walk can stand on a song it has heard before. Where the player doesn't say, the newest
	// step is where you stand, as it has always been drawn.
	const standing = walkAt !== null ? Math.max( 0, Math.min( walkAt, steps.length - 1 ) ) : steps.length - 1;
	// Behind you, where you are, and ahead (Justin, #connectome, 17 Dec 2026, 00:19Z: "The past is behind you, make it
	// super clear where you are, and then ahead, where you're going, including of course where warps have happened and
	// will happen based on current queue"). Ahead, at the walk's end, is the player's queue, each song with who it
	// follows and why. Standing back in the walk, it is the walk's own songs after you: the rabbithole plays on through
	// itself (Rabbithole's queueTheWalk), and what else is queued waits behind them, so it is not drawn there.
	const queued = standing === steps.length - 1 ? all.slice( hops.length ) : [];
	const line = steps.concat( queued );
	const nextUp = line[ standing + 1 ];
	// Laid out with room for a next song not up yet, so that nothing on the graph moves when it comes; and between two
	// songs, everyone on both (K.stepShared): the picker followed on the path itself, the others each on a strand of
	// their own over it, as a bacon graph has the ways between any two (STRANDS).
	const laid = MINI ? line : steps.concat( standing === steps.length - 1 ? joined( hops.concat( aheadAll ) ).slice( hops.length ) : [] );
	const viaOf = ( st ) => ( st.join && st.join.by !== undefined ? st.join.by : st.via );
	const shared = MINI ? [] : K.stepShared( G, laid, stepPiece ).map( ( ids, i ) => ids.filter( ( id ) => id !== viaOf( laid[ i ] ) ) );
	const R = WALK.R;
	// Where every song goes, in a frame W wide (H tall, for the dock).
	const place = ( W, H ) => {
		// the dock: where you stand and one or two before it; one, in a narrow sidebar
		const few = W < 330 ? 2 : 3;
		// with room for three, and a song ahead: the one before, where you are, and the one up next
		// in a narrow one too while the next song is coming up: where you are, and where you are going
		const on = nextUp && ( few > 2 || ( nextUp.own && rise ) ) ? 1 : 0;
		const shown = MINI ? line.slice( Math.max( 0, standing + 1 + on - few ), standing + 1 + on ) : line;
		// two names between songs (K.stepJoins) want more of the row than one does
		const pairs = !MINI && laid.some( ( st ) => st.join && st.join.to !== undefined ), roomy = W >= 700 ? ( pairs ? 300 : 230 ) : ( pairs ? 200 : 180 );
		let lay = MINI ? K.snake( { W, n: shown.length, room: 70, side: R + 4, top: shown.length > 2 ? 64 : Math.max( 34, Math.round( ( H - 80 ) / 2 ) + R ),
			pitch: 0, most: Math.max( 1, shown.length ) } ) :
			K.snake( { W, n: laid.length, room: roomy, side: WALK.side, top: WALK.top, pitch: WALK.pitch, most: Math.max( 2, laid.length ) } );
		if ( lay.cols < 2 && !MINI ) {                               // no room for two to a row: one column, names beside
			lay = K.snake( { W, n: laid.length, room: W, side: Math.min( 120, Math.max( 96, W * 0.16 ) ), top: 34, pitch: STRANDS.pitch } );
			let more = 0;                                                // two who join a pair of songs stand one over the other
			lay.at.forEach( ( q, i ) => {
				more += laid[ i ].join && laid[ i ].join.to !== undefined ? 62 : 0;
				q.y += more;
			} );
		} else if ( !MINI && laid.length === 1 ) {                   // one song: in the middle
			Object.assign( lay.at[ 0 ], { x: W / 2, anchor: 'middle' } );
		}
		// how many strands each pair of songs has over it, and how much higher that makes its row
		const strands = laid.map( ( st, i ) => ( !i || MINI || lay.at[ i ].row !== lay.at[ i - 1 ].row && lay.cols > 1 ? 0 :
			Math.min( shared[ i ].length, lay.cols < 2 ? STRANDS.beside : ( lay.rows > 1 ? STRANDS.most : STRANDS.alone ) ) ) );
		if ( !MINI && lay.cols > 1 ) {
			let more = 0;
			for ( let r = 0; r < lay.rows; r++ ) {
				const k = Math.max( 0, ...strands.filter( ( n, i ) => lay.at[ i ].row === r ) );
				more += k ? Math.max( 0, STRANDS.first + STRANDS.step * ( k - 1 ) + 56 - WALK.top ) : 0;
				lay.at.forEach( ( q ) => {
					q.y += q.row === r ? more : 0;
				} );
			}
		}
		// a long walk scrolls: the frame is as tall as the walk, and the stage scrolls it; the ensemble of the
		// song on now hangs under the last circle, and wants its room
		// The ensemble hangs under where you are, a row of pills or more; what comes after it in the walk, ahead of you
		// now, moves down to make it room (17 Dec 2026: the way down to the queue's next row ran through it).
		const pathX = MINI || lay.cols > 1 || !lay.at.length ? 0 : lay.at[ 0 ].x + 30;   // the column's path goes on down past them
		const bandRows = MINI ? 0 : ensembleOf( steps[ standing ], W, pathX ).rows.length;
		const under = bandRows ? FACES.at + FACES.row * ( bandRows - 1 ) + FACES.foot : 0;
		const drop = bandRows && lay.at[ standing ] ? under - ( lay.cols > 1 ? 58 : 40 ) : 0;
		if ( drop ) {
			lay.at.forEach( ( q ) => {
				if ( q.row > lay.at[ standing ].row ) {
					q.y += drop;
				}
			} );
		}
		const need = !lay.rows ? 60 : Math.max( lay.at[ lay.at.length - 1 ].y + 72, bandRows && lay.at[ standing ] ? lay.at[ standing ].y + under : 0 ) + ( !MINI && steps.length ? 48 : 0 );
		const has = stage.clientHeight - ( $( 'say' ).offsetHeight || 0 ) - ( parseFloat( getComputedStyle( svg ).marginBottom ) || 0 );
		svg.style.height = MINI ? '' : Math.max( need, has ) + 'px'; // the foot kept clear of the key (#stage.walking #g)
		if ( !MINI && lay.cols > 1 && has > need ) {                 // a walk shorter than the frame stands in the middle of it
			lay.at.forEach( ( q ) => {
				q.y += Math.round( ( has - need ) * 0.42 );
			} );
		}
		return { shown, lay, W, pathX, under, strands };
	};
	if ( MINI ) {
		// The dock's few steps fill the dock's frame, and are measured so (#stage.walking #g in body.mini): the height the
		// drawer set stood after it shut, the drawing took its height from its own last viewBox, and the dock's view ran
		// taller than its frame and scrolled (Justin, #connectome, 17 Dec 2026, 04:18Z: "the small view then scrolls out
		// of control ... I see the scrollbar get smaller and smaller").
		svg.style.height = '';
	}
	let { W, H } = frame( true ), fit = place( W, H );
	( { W, H } = frame( true ) );                                    // the height as set; and the width, should a scroll bar have come or gone
	if ( W !== fit.W ) {
		fit = place( W, H );
		( { W, H } = frame( true ) );
	}
	const { shown, lay, pathX, under, strands } = fit, snaking = lay.cols > 1;
	// The roads not taken, over the song you are on: the ones still there to take. Over every song they stood in the way
	// of who is on two of them (31 Dec 2026).
	const want = MINI || !snaking ? 0 : ( W >= 700 ? 3 : 2 );
	const roads = want ? K.walkRoads( G, steps, ( i ) => ( i === standing ? want : 0 ) ) : [];
	// How wide a step's name may run: in the snake, to just short of halfway to the next song; in the dock's middle,
	// over its circle, nearly to the songs either side; in a single column, to the frame's edge.
	const room = ( p, up ) => !snaking ? Math.max( 60, W - p.x - R - 22 ) :
		( up ? 2 * lay.S - 14 : ( p.anchor === 'middle' ? lay.S - 14 : lay.S / 2 + R - 7 ) );
	shown.forEach( ( st, i ) => {
		const p = lay.at[ i ];
		const up = MINI && snaking && lay.cols === 3 && p.col === 1;   // the dock's middle song is named over it: the room is there
		const now = st.i === standing;                             // the stand: where you are, not the newest step
		const fore = st.i > standing;                              // ahead of you: up next, and after it
		const q = st.i >= steps.length;                            // queued, not yet heard in this walk
		const piece = MINI ? st.piece : stepPiece( st );           // a tape's song is its night's, where the graph has it
		const whose = piece !== undefined ? ( piece === st.piece ? K.called( G, M( piece ) ).sub : K.called( G, M( piece ) ).long ) : '';
		const fresh = !MINI && st.at !== null && ( !i || dayOf( st.at ) !== dayOf( shown[ i - 1 ].at ) );   // each day says itself once
		const here = walkWhose ? walkWhose.here : 'you are here';
		const note = [ now ? ( walkNow.playing ? '▶ ' + here : here + ', paused' ) :
			( st.i === standing + 1 ? 'up next' : '' ), !now && st.again ? 'again' : '',    // and no "then" on each after it
		                                                                // (Justin, #connectome, 17 Dec 2026, 04:09Z: "unnecessary")
		fresh ? dayOf( st.at ) : '' ].filter( Boolean ).join( ' · ' );
		const most = room( p, up );
		const common = { step: st.i, cid: st.cid, side: snaking ? null : 'right', anchor: snaking ? ( up ? 'middle' : p.anchor ) : null, up,
			label: cut( K.tapeTitle( st.song ) || st.song, FONT.piece, most ), sub: whose ? cut( whose, FONT.sub, most ) : '', note, now, ahead: fore, queued: q,
			here: now ? ( walkNow.playing ? 2 : 1 ) : 0, lit: now, x: p.x, y: p.y, kind: 'named', o: fore ? 0.78 : 1, delay: 40 + i * 20,
			...( fore && st.own && rising ? { rise: { from: 0.72, len: 0.28 } } : {} ) };
		if ( piece !== undefined && M( piece ) ) {
			sc.nodes.set( 'w' + st.i, Object.assign( { piece, stands: 'piece', is: 'w' + st.i }, common ) );
		} else {
			sc.nodes.set( 'w' + st.i, Object.assign( { stands: 'loose', is: 'w' + st.i }, common ) );
		}
		if ( i ) {                                                   // the way from the one before: the picker followed, said on it
			const prev = shown[ i - 1 ], a = lay.at[ i - 1 ];
			const turn = snaking && a.row !== p.row;                 // from a row's end down to the next: round the outside
			// A warp is no connection: nothing playable joins the two, the reader sent the rabbit across (Justin, #connectome,
			// 7 Dec 2026, 22:01Z: "just warp to them and note that on the rabbithole"). Its line is dashed and faint, and
			// says so first: "warped to Sharon Gilchrist" (15 Dec 2026, 23:12Z: "Can I see what it looks like?").
			// So does one the walk says followed somebody who is not on the song before, and nobody there has played with
			// anybody here (K.stepJoins).
			const j = st.join, two = !!j && j.to !== undefined, none = !!j && j.by === undefined;
			const warp = st.why === 'warp' || ( none && !!st.viaName );
			const via = j && !none ? j.by : ( none && !warp ? null : st.via );
			const name = via !== null ? first( via ) : st.viaName;
			// ahead of you, the way is dashed: where you're going, not where you've been; a warp to come, dotted, as one gone
			sc.lines.set( 'wl' + st.i, { a: 'w' + prev.i, b: 'w' + st.i, stands: 'thread', who: two ? [ j.by, j.to ] : ( via !== null ? [ via ] : [] ),
				w: name && !warp ? ( fore ? 2 : 2.6 ) : 1.4, o: name && !warp ? ( fore ? 0.8 : 0.95 ) : 0.5, quiet: !name || warp, warp,
				ahead: fore, behind: !fore, emph: now, delay: 60 + i * 20, step: st.i, id: via, ...( two ? { join: j } : {} ), followed: st.via !== null && st.via === via,
				...( fore && st.own && rising ? { rise: { from: 0, len: 0.72 } } : {} ),
				label: name, bend: turn ? { x: a.dir * WALK.bend, y: 0 } : null } );
			const word = warp ? whyWord( 'warp' ) : ( BACK[ st.why ] && whyWord( st.why ) && !oneWhole( st.why, prev, st ) ? BACK[ st.why ] : whyWord( st.why ) );
			// what every tag on the way there has in common
			const tag = { tag: true, y: Math.round( p.y ), extra: '', ahead: fore, o: fore ? 0.9 : 1, delay: 80 + i * 20,
				...( fore && st.own && rising ? { rise: { from: 0.3, len: 0.3 } } : {} ) };
			const person = ( id, more ) => Object.assign( { id, who: [ id ], stands: 'picker', step: st.i, is: 'p' + id, lit: first( id ) === walkChasing,
				followed: st.via === id }, tag, more );
			// By two who have played together: one on the song before, one on this, and where they did between them (Justin,
			// #connectome, 30 Dec 2026, 05:12Z: "I expected the graph to show the shortest/highest-priority path"). Where a
			// row has the room; else the two on one tag.
			const between = lay.S - 2 * R - 16;
			if ( !MINI && via !== null && !warp ) {
				walkBetween( sc, { st, a, p, W, j: two ? j : null, via, word, turn, snaking, S: lay.S, under: a.row === lay.at[ standing ].row ? under : 0,
					others: shared[ i ], n: strands[ i ], lifted: !!strands[ i + 1 ], fore, tag, now } );
			} else if ( two && snaking && !turn && !MINI && between >= 190 ) {
				const gap = 24, most = between - gap;
				const natural = [ j.by, j.to ].map( ( id ) => 28 + wide( first( id ), FONT.tag ) );
				const [ wa, wb ] = natural[ 0 ] + natural[ 1 ] <= most ? natural :
					( natural[ 0 ] <= most / 2 ? [ natural[ 0 ], most - natural[ 0 ] ] : ( natural[ 1 ] <= most / 2 ? [ most - natural[ 1 ], natural[ 1 ] ] : [ most / 2, most / 2 ] ) );
				const x0 = ( a.x + p.x ) / 2 - p.dir * ( wa + gap + wb ) / 2, bead = x0 + p.dir * ( wa + gap / 2 );
				[ [ j.by, wa, x0 + p.dir * wa / 2 ], [ j.to, wb, x0 + p.dir * ( wa + gap + wb / 2 ) ] ].forEach( ( [ id, w, x ], k ) => {
					sc.pills.set( 'wv' + st.i + ( k ? 'b' : '' ), person( id, { x: Math.round( x ), w, label: cut( first( id ), FONT.tag, w - 28 ), join: j } ) );
				} );
				const e = K.asRecord( G, j.tie.ev[ 0 ] ), shown2 = [ word, K.naming( G, e ).short ].filter( Boolean ).join( ' · ' );
				sc.nodes.set( 'wj' + st.i, { piece: K.pieceFor( G, e ), e, u: j.by, v: j.to, stands: 'piece', is: 'wj' + st.i, kind: 'dot', who: [ j.by, j.to ], r: 5, x: bead, y: p.y,
					o: tag.o, delay: tag.delay, ...( tag.rise ? { rise: tag.rise } : {} ) } );
				// the row's own width is its limit, not a name's (cut), less the roads by the songs at its ends;
				// and as near over the bead as that leaves it
				const taken = ( stp ) => {
					const rs = roads[ stp.i ] || [];                          // their beads by any song; their names by the one you're on
					return !rs.length ? R + 8 : WALK.reach + ( stp.i !== standing ? 8 : 17 + Math.max( ...rs.map( ( r ) => wide( cut( first( r.by ), FONT.road, 110 ), FONT.road ) ) ) );
				};
				const [ west, east ] = p.dir > 0 ? [ prev, st ] : [ st, prev ], lo = Math.min( a.x, p.x ) + taken( west ), hi = Math.max( a.x, p.x ) - taken( east );
				let said = shown2;
				for ( let n = said.length - 1; wide( said, FONT.road ) > hi - lo && n > 4; n-- ) {
					said = K.clip( shown2, n );
				}
				const w = wide( said, FONT.road );
				sc.pills.set( 'wj' + st.i + 'n', Object.assign( {}, tag, { tag: undefined, stands: 'roadname', label: said, anchor: 'middle', w,
					x: Math.round( Math.max( lo + w / 2, Math.min( hi - w / 2, bead ) ) ), y: Math.round( p.y - pillHalf( {} ) - 8 ) } ) );
			} else if ( name || word ) {
				const roomy = ( turn ? ( two || word === WORDS.after ? 230 : 170 ) : ( snaking ? lay.S - 2 * R + ( two ? -22 : 6 ) : Math.max( 60, W - p.x - 60 ) ) ) - 28;
				const both = two ? name + ' → ' + first( j.to ) : '';      // and where the two won't go whole, by their surnames
				const said = two ? ( wide( both, FONT.tag ) <= roomy ? both : surname( name ) + ' → ' + surname( first( j.to ) ) ) : ( name ? ( warp && word ? word + ' ' + name : name + ( word ? ' · ' + word : '' ) ) : word );
				const label = two && wide( said, FONT.tag ) <= roomy ? said : cut( said, FONT.tag, roomy );
				const w = 28 + wide( label, FONT.tag );
				// on a turn, where it bows out furthest, kept in the frame; in a row, halfway; in a column, between the two
				const at = turn ? { x: Math.min( Math.max( a.x + a.dir * 0.75 * WALK.bend, w / 2 + 4 ), W - w / 2 - 4 ), y: ( a.y + p.y ) / 2 } :
					( snaking ? { x: ( a.x + p.x ) / 2, y: p.y } : { x: Math.max( p.x, w / 2 + 4 ), y: ( a.y + p.y ) / 2 } );
				if ( under && a.row === lay.at[ standing ].row && ( turn || !snaking ) ) {   // down from where you are's row: under its ensemble
					at.y = Math.max( at.y, a.y + under + 14 );
				}
				const seat = { x: Math.round( at.x ), y: Math.round( at.y ), w, label };
				// a word with no one behind it (queued next, next on the record): the word alone, on the line
				sc.pills.set( 'wv' + st.i, via !== null ? person( via, Object.assign( seat, two ? { join: j, who: [ j.by, j.to ], both: true, lit: tag.lit || [ j.by, j.to ].some( ( id ) => first( id ) === walkChasing ) } : {} ) ) :
					Object.assign( { id: null, who: [], stands: name ? 'picker' : 'roadname', step: name ? st.i : undefined, is: undefined, lit: !!name && name === walkChasing }, tag, seat ) );
			}
		}
		// The roads it didn't take, fanned over it. The song on now's are a little plainer and named, being the ones
		// still there to take.
		const rs = want && !q ? roads[ st.i ] || [] : [];
		const fan = rs.length === 3 ? [ -120, -90, -60 ] : ( rs.length === 2 ? [ -108, -72 ] : [ -90 ] );   // straight up, between the strands
		rs.forEach( ( r, k ) => {
			const ang = fan[ k ] * Math.PI / 180, key = 'r' + st.i + '.' + r.id;
			sc.nodes.set( key, { piece: r.id, stands: 'piece', is: 'm' + r.id, kind: 'dot', road: st.i, by: r.by, who: r.via, now,
				r: Math.max( coarse ? 4.6 : 3.6, Math.min( 6.5, 2.8 + 1.1 * r.via.length ) ),
				x: p.x + WALK.reach * Math.cos( ang ), y: p.y + WALK.reach * Math.sin( ang ), o: now ? 1 : 0.8, delay: 300 + i * 12 } );
			sc.lines.set( key + '~', { a: 'w' + st.i, b: key, stands: 'thread', role: 'road', who: r.via, w: 1.2, o: now ? 0.6 : 0.4, quiet: true,
				delay: 280 + i * 12 } );
			const bx = p.x + WALK.reach * Math.cos( ang ), by = p.y + WALK.reach * Math.sin( ang ), c = Math.cos( ang );
			const side = c < -0.3 ? 'end' : ( c > 0.3 ? 'start' : 'middle' ), gap2 = 11;
			const label = cut( first( r.by ), FONT.road, 110 );
			sc.pills.set( key + 'n', { stands: 'roadname', label, anchor: side, shy: true, owners: [ 'w' + st.i, key ], w: wide( label, FONT.road ),
				x: Math.round( side === 'middle' ? bx : bx + ( side === 'end' ? -gap2 : gap2 ) ), y: Math.round( side === 'middle' ? by - 11 : by + 4 ),
				o: 0, delay: 320 + i * 12 } );
		} );
		// The ensemble of the song on now, under it (Justin, #rabbithole, 15 Nov 2026, item 5): who is on it, each
		// with what they played, and the way on — to their constellation, and, where a road not taken runs by them,
		// the play they lead to. Their own circles, braided to the song, as round any song in the middle (31 Dec 2026). The chased picker, if they are here, glows with them.
		if ( now && !MINI ) {
			const { band, labels, ws, rows } = ensembleOf( st, W, pathX );
			const rs = roads[ st.i ] || [];
			// row by row, each under the song as near as the frame lets it, none over another (a song at a row's end
			// pushed its first pills onto the next: Justin Holmes and Kyle Tuttle under Harry Clark, 17 Dec 2026)
			const xs = [], ys = [];
			rows.forEach( ( row, rk ) => {
				const total = row.reduce( ( a, k ) => a + ws[ k ], 0 );
				let bx0 = Math.max( 4 + pathX, Math.min( p.x - total / 2, W - 4 - total ) );
				row.forEach( ( k ) => {
					xs[ k ] = bx0 + ws[ k ] / 2;
					ys[ k ] = p.y + FACES.at + FACES.row * rk;       // under its name, its line, and "you are here", clear of the ring
					bx0 += ws[ k ];
				} );
			} );
			band.forEach( ( b, k ) => {
				const id = b[ 0 ], key = 'wb' + st.i + '.' + id;
				const r = rs.find( ( q ) => q.by === id );
				let next = null;
				if ( r && HOST ) {                                   // a road the walk can still take: it plays, by this picker
					const pc = M( r.id );
					const play = pc.kind !== 'record' ? K.playOf( G, G.music[ pc.m ], pc.song ) : '';
					const cid = play ? new URL( play, location.href ).searchParams.get( 'track' ) : '';
					if ( cid ) {
						next = { cid, song: pc.song, via: { name: first( id ), instrument: b[ 2 ] || b[ 1 ] || null } };
					}
				}
				sc.nodes.set( key, { id, who: [ id ], song: st.song, cutOf: { role: b[ 1 ] || '', icon: b[ 2 ] || '' }, stands: 'picker', is: 'p' + id, kind: 'named', below: true,
					x: Math.round( xs[ k ] ), y: ys[ k ], label: labels[ k ], inst: cut( b[ 2 ] || b[ 1 ] || '', FONT.inst, ws[ k ] - 6 ), lit: first( id ) === walkChasing, o: 1, delay: 140 + k * 24, next } );
				if ( pathX && !rows[ 0 ].includes( k ) ) {                // in a column they would all run down one another: the first row's
					return;
				}
				sc.lines.set( key + '~', { a: 'w' + st.i, b: key, u: -1, v: id, tie: ON_IT_TIE, stands: 'tie', hue: ON_IT, role: 'spoke', c: id, w: lineWidth( ON_IT_TIE ), o: 0.9, delay: 130 + k * 24 } );
			} );
		}
	} );
	if ( walkGlint && performance.now() - walkGlint.t < 1500 ) { // the walk moved: the lines it took run a bead of
		                                                     // light, the way it went, and the step arrived at glows
		                                                     // (Justin, item 7). Once: the marks go with this draw only.
		const lo = Math.min( walkGlint.from, walkGlint.to ), hi = Math.max( walkGlint.from, walkGlint.to );
		for ( let k = lo + 1; k <= hi; k++ ) {
			const l = sc.lines.get( 'wl' + k );
			if ( l ) {
				l.glint = { back: walkGlint.back, order: k - lo - 1 };
			}
		}
		const arrived = sc.nodes.get( 'w' + walkGlint.to );
		if ( arrived ) {
			arrived.glintTo = true;
		}
	}
	walkGlint = null;
	if ( !MINI && walkFoot ) {
		requestAnimationFrame( () => {
			// the headline stays over the walk as it scrolls (#stage.walking #say): a step brought into sight comes
			// to stand under it, not behind it
			stage.style.scrollPaddingTop = getComputedStyle( $( 'say' ) ).position === 'sticky' ? $( 'say' ).offsetHeight + 'px' : '';
			// where you are, two fifths of the way down the frame: how you came to it over it, who is on it and what is ahead under
			const here = sc.nodes.get( 'w' + standing );
			if ( here ) {
				stage.scrollTop = Math.max( 0, here.y + svg.getBoundingClientRect().top - stage.getBoundingClientRect().top + stage.scrollTop - stage.clientHeight * 0.4 );
			}
		} );
	}
	sc.head = [ walkWhose ? walkWhose.title : 'Your rabbithole', steps.length && !walkWhose ? h( 'button', { type: 'button', class: 'turn',
		title: 'Forget this walk and start a new one from the song on now', onclick: () => {
			if ( HOST ) {
				tell( { clear: true } );
			} else {
				window.localStorage.removeItem( 'rabbithole-walk' );
				walkHops = [];
				show( true, true );
			}
		} }, 'start a new one' ) : null ];
	sc.sub = steps.length ?
		[ h( 'b', null, K.plural( sum.songs, 'song' ) ), sum.since ? ' since ' + dayOf( sum.since ) : '',
			sum.followed ? [ '; to ', h( 'b', null, String( sum.followed ) ), ' of them by way of someone on the one before' ] : '',
			queued.length ? [ '; ', h( 'b', null, String( queued.length ) ), ' queued ahead' + ( walkWhose ? '' : ' of you' ),
				queued.some( ( st ) => st.why === 'warp' ) ? ' (' + K.plural( queued.filter( ( st ) => st.why === 'warp' ).length, 'warp' ) + ')' : '' ] : '',
			'. ' + ( fingers ? 'Tap' : 'Click' ) + ' a song or a picker to go to it: the music plays on. ' + ( fingers ? 'Hold' : 'Right click' ) + ' a song to play it.' ].flat() :
		[ walkWhose ? 'Reading the way they came…' : 'Nothing yet. Play a song in Rabbithole, then follow someone on it to the next.' ];
	return sc;
}

/** A day, as the walk heads each of its days. */
function dayOf( t ) {
	return typeof t === 'number' ? new Date( t ).toLocaleDateString( undefined, { day: 'numeric', month: 'short' } ) : '';
}

/**
 * A song of the path through a graph (pathOver): pressed, the graph goes to it, as it goes to anything pressed. Until 29
 * Dec 2026 it was taken for a pill on a line between two pickers, which it is not, and a press on it did nothing but
 * throw an error (Justin, #connectome, 04:03Z: "I can't click the previous or next tracks in the bacon graph").
 */
function aPathSong( d ) {
	const song = G.songcast && G.songcast[ d.cid ], pc = d.piece !== undefined ? M( d.piece ) : null, m = pc ? G.music[ pc.m ] : null;
	const w = { kind: ( d.sub || d.note || 'a song of your rabbithole' ).split( ' · ' )[ 0 ], title: d.label,
		lines: [ pc ? K.called( G, pc ).long : '' ].filter( ( l ) => l && l !== d.label ).concat( d.says || [] ), acts: [] };
	if ( song || pc ) {
		w.hint = 'click: go to it';
		w.acts.push( goAct( 'Go to ' + d.label, song ? { s: song.song, cut: d.cid } : { m: d.piece } ) );
	}
	const play = act( d.path === 'ahead' ? 'Play it now' : 'Play it again', () => tell( { play: d.cid } ) );
	w.acts.push( play );
	if ( w.acts[ 0 ] === play ) {                                    // nothing here has it: it plays, being all it can do
		w.hint = 'click: ' + play.label.toLowerCase();
	}
	if ( m && m.page ) {
		w.acts.push( link( m.kind === 'show' ? "The show's page" : "The record's page", wikiUrl( m.page ), 'page' ) );
	}
	return w;
}

/**
 * The rabbithole's path, between two of its songs: pressed, the whole of it, as a graph (Justin, #connectome, 31 Dec 2026,
 * 20:57Z: "if I click the red path behind me... it feels like it's supposed to do... something. Show the path of the
 * rabbithole as a bacon graph?").
 */
function aPath( how ) {
	const { hops, ahead } = pathWalk();
	return { kind: 'your rabbithole', title: how === 'ahead' ? 'Where it goes next' : 'The way you came', hint: 'click: the whole of your rabbithole',
		lines: [ K.plural( hops.length, 'song' ) + ( ahead.length ? ', ' + ahead.length + ' ahead' : '' ) ], acts: [ goAct( 'Your rabbithole', { walk: true } ) ] };
}

/** A step of the walk: play it again; turn it inside out; its page. Every step is a song already in the walk,
 *  so the play says where it sits (the contract of 15 Nov 2026: the graph sends { play, step }; the player
 *  marks that hop back and keeps its mode and picker — going back in the rabbithole, not starting a new one,
 *  Justin, #rabbithole, item 10). */
function aStep( d ) {
	if ( MINI ) {
		return { kind: 'your rabbithole', title: d.label, lines: [ d.sub, d.note ].filter( Boolean ), hint: 'click: open your rabbithole',
			acts: [ act( 'Open your rabbithole', () => tell( { open: true } ) ) ] };
	}
	const to = '/rabbithole/?track=' + encodeURIComponent( d.cid );
	// Its record on the wiki, or its show's; a tape with no page of its own, where it is kept (Justin, #connectome,
	// 17 Dec 2026, 04:18Z: "Is there a place from the view where it links to its record on the wiki?")
	const pc = d.piece !== undefined ? M( d.piece ) : null, m = pc ? G.music[ pc.m ] : null;
	const itsRecord = !m ? null : m.page ? link( m.kind === 'show' ? "The show's page" : "The record's page", wikiUrl( m.page ), 'page' ) :
		m.source ? link( checkAt( pc.m ), m.source, 'source' ) : null;
	if ( d.queued ) {                                            // ahead of you, not yet heard: it plays when its turn comes
		const q = { kind: d.note && /^up next/.test( d.note ) ? 'up next' : 'queued', title: d.label, lines: [ d.sub ].filter( Boolean ),
			hint: 'queued: it plays when its turn comes' + ( fingers ? '' : ' · right click: its link and its pages' ), acts: [] };
		if ( d.piece !== undefined ) {
			q.acts.push( goAct( "Who's on it, and where they lead", { m: d.piece } ) );
		}
		if ( G.songs[ d.label ] ) {
			q.acts.push( link( "The song's page", pageUrl( 'Song:' + d.label ), 'page' ) );
		}
		if ( itsRecord ) {
			q.acts.push( itsRecord );
		}
		return q;
	}
	// It goes to the song, as any song of any graph does, and the music plays on. A press played it again, over the song
	// that was on (Justin, #connectome, 31 Dec 2026, 20:57Z: "I feel a UI nervousness about clicking a song - I don't
	// want it to stop the song I'm hearing, but I think that's what it does, right?"). Playing it is asked for by name:
	// now, next or a chase, where a song is on; or back to that place in the rabbithole, to go on from there.
	const w = { kind: walkWhose ? 'a song they heard' : 'a song you heard', title: d.label, lines: [ d.sub, d.note ].filter( Boolean ), acts: [] };
	const song = G.songcast && G.songcast[ d.cid ];
	if ( song || d.piece !== undefined ) {
		w.acts.push( goAct( 'Go to ' + d.label, song ? { s: song.song, cut: d.cid } : { m: d.piece } ) );
	}
	if ( !HOST ) {
		w.acts.push( link( 'Play it in Rabbithole', HOME + to, 'play' ) );
	} else if ( !d.now ) {
		w.acts.push( act( walkWhose ? 'Play it here' : 'Play it again', () => tell( { play: d.cid } ) ) );
		if ( !walkWhose ) {
			w.acts.push( act( 'Back to it now, and on from there', () => tell( { play: d.cid, step: d.step } ) ) );
		}
	}
	w.hint = !w.acts.length ? '' : w.acts[ 0 ].to ? 'click: go to it' + ( fingers ? '' : ' · right click: play it, its link and its pages' ) : 'click: ' + w.acts[ 0 ].label.toLowerCase();
	if ( G.songs[ d.label ] || G.songs[ walkSong( d ) ] ) {
		w.acts.push( link( "The song's page", pageUrl( 'Song:' + walkSong( d ) ), 'page' ) );
	}
	if ( itsRecord ) {
		w.acts.push( itsRecord );
	}
	return w;
}

function walkSong( d ) {
	const st = K.walkSteps( G, walkHops || storedWalk() )[ d.step ];
	return st ? st.song : d.label;
}

/** The one followed from a step to the next: to them, here. */
function aVia( d ) {
	if ( MINI ) {
		return { kind: 'your rabbithole', title: d.label, lines: [ 'followed to the next song' ], hint: 'click: open your rabbithole',
			acts: [ act( 'Open your rabbithole', () => tell( { open: true } ) ) ] };
	}
	if ( d.id === null || d.id < 0 ) {
		return { kind: 'a picker', title: d.label, lines: [ 'followed to the next song', 'not in the connectome yet' ], hint: '', acts: [] };
	}
	if ( d.join ) {                                                  // nobody is on both songs: two who have played together
		const steps = K.walkSteps( G, ( walkHops || storedWalk() ).concat( walkAhead ) ), song = ( i ) => ( steps[ i ] ? K.tapeTitle( steps[ i ].song ) || steps[ i ].song : 'the next song' );
		const { by, to } = d.join, both = goAct( first( by ) + ' and ' + first( to ), { a: by, b: to } ), acts = [ by, to ].map( ( id ) => goAct( 'Go to ' + first( id ), { a: id } ) );
		const one = d.stands === 'picker' && !d.both;
		return { kind: 'how the two songs join', title: one ? first( d.id ) : first( by ) + ' and ' + first( to ), lines: joinSays( d.join, song( d.step - 1 ), song( d.step ) ),
			hint: one ? 'click: who they played with' : 'click: the two of them', acts: one ? [ acts[ d.id === by ? 0 : 1 ], both, pageAct( d.id ) ] : [ both, ...acts ] };
	}
	if ( d.followed === false ) {                                    // asked for next, or lined up: nobody was followed, and here is who is on both
		return { kind: 'on both songs', title: first( d.id ), lines: [ 'on this song and the one before it' + instOf( d.id ) ], hint: 'click: who they played with',
			acts: [ goAct( 'Go to ' + first( d.id ), { a: d.id } ), pageAct( d.id ) ] };
	}
	return { kind: walkWhose ? 'a picker they followed' : 'a picker you followed', title: first( d.id ),
		lines: [ 'followed to the next song' + instOf( d.id ), d.both ? 'on both too: ' + listNames( d.both ) : '' ].filter( Boolean ), hint: 'click: who they played with',
		acts: [ goAct( 'Go to ' + first( d.id ), { a: d.id } ), pageAct( d.id ) ] };
}

/**
 * A road the walk didn't take: where it goes, from which song and by whom, and the ways on. A click goes to it, as
 * any bead in the graph does; from the song on now, a road that plays in Rabbithole can be taken, following its
 * picker there, and the walk says so on the line to it.
 */
function aRoad( d ) {
	const pc = M( d.piece ), m = G.music[ pc.m ], c = K.called( G, pc );
	const from = K.walkSteps( G, walkHops || storedWalk() )[ d.road ];
	const play = pc.kind !== 'record' ? K.playOf( G, m, pc.song ) : '';
	const cid = play ? new URL( play, location.href ).searchParams.get( 'track' ) : '';
	const on = cid && G.songcast[ cid ] ? G.songcast[ cid ].pickers.find( ( x ) => x[ 0 ] === d.by ) : null;
	const via = { name: P( d.by ).name, instrument: on ? on[ 2 ] || on[ 1 ] || null : null };
	const take = d.now && cid && HOST ? { cid, via } : null;       // from the song on now: the road is still there to take
	const w = { kind: 'a road not taken · ' + ( pc.kind === 'show' ? 'a show' : ( pc.kind === 'track' ? 'a track' : 'a record' ) ),
		title: c.name + ( pc.kind === 'show' && c.sub ? ' · ' + c.sub : '' ),
		lines: [ pc.kind === 'track' ? 'on ' + c.long : ( pc.kind === 'show' ? c.long : c.sub ),
			'from ' + ( from ? K.clip( from.song, 30 ) : 'a song heard' ) + ', by way of ' + listNames( d.who ) ],
		hint: 'click: go to it', acts: [ Object.assign( act( 'Go to ' + K.clip( c.name, 30 ), () => {
			road = take;
			go( { m: d.piece, hand: d.who } );
		} ), { to: { m: d.piece } } ) ] };
	if ( take ) {
		w.acts.push( act( 'Follow ' + first( d.by ) + ' to it', () => tell( { play: cid, via } ) ) );
	}
	w.acts.push( ...waysOut( pc ).filter( ( x ) => !( take && x.kind === 'play' ) ), goAct( 'Go to ' + first( d.by ), { a: d.by } ) );
	return w;
}

/**
 * Where Rabbithole's traverse asks the graph to go (Justin, #connectome, 18 Nov 2026: "I'd like for the walk to happen
 * within the bacon graph of the song by default"): an address, ?cut= for the song on now, ?p=…&playing= for whoever is
 * taking it on that song. There, as a move rather than a step in the browser's history, so the player's back button
 * stays the player's; or, naming nothing the graph holds, word back, and the player shows the song's page instead.
 * Before the graph is read, the last ask waits for it.
 */
let hostTo = null;
let booted = false;                      // the graph's first view is shown: a go() after it is someone moving it
let hostFresh = false;
/** When the reader last moved a graph the music was steering, till the shell says it has heard (steering), or 1.5 s. */
let movedOff = 0;
function goFromHost( to, fresh ) {
	if ( typeof to !== 'string' ) {
		return;
	}
	if ( movedOff && performance.now() < movedOff + 1500 ) {
		return;                          // said before the shell heard the reader had moved: it took them straight back (29 Dec 2026)
	}
	if ( walkGoing && performance.now() < walkGoing.t0 + walkGoing.total ) {
		heldGo = { to, fresh };                                      // the way ahead is drawing: the move waits for it (riseDone)
		return;
	}
	if ( walkGoing ) {                                               // drawn, and here is the move it stood waiting for
		clearTimeout( goingTimer );
		walkGoing = null;
	}
	if ( !G ) {
		hostTo = to;
		hostFresh = !!fresh;
		return;
	}
	hostTo = null;
	const v = parse( new URLSearchParams( to.replace( /^\?/, '' ) ) );
	if ( !v ) {
		tell( { missing: to } );
		return;
	}
	if ( !same( v, view ) || !$( 'oracle' ).hidden ) {
		freshStep = !!fresh;             // opened as a step of the shell's own: the view before keeps its number, and its drawing
		go( v, true );
	}
}

/**
 * The shell's word that the reader went Back or Forward to a step of the graph's: this page's address becomes that
 * step's, and the step comes back as the browser's own popstate would bring it, as it was drawn where this page
 * drew it.
 */
function stepFromShell( d ) {
	if ( !SHELL || typeof d.to !== 'string' || !G ) {
		return;
	}
	const u = new URL( d.to, location.origin );
	if ( u.origin !== location.origin || !/^\/bacon(\/|$)/.test( u.pathname ) ) {
		return;
	}
	u.searchParams.set( 'host', HOST );
	u.searchParams.set( 'shell', '1' );
	history.replaceState( typeof d.n === 'number' && d.n > 0 ? { bacon: d.n, session: d.s } : null, '', u.pathname + u.search );
	comeTo( history.state );
}

/** The quick way ahead is drawn: the move the shell asked for meanwhile is made; with none asked yet, it stands a
 *  while for one (the player is still loading the song), and then the graph says where things stand. */
function riseDone() {
	if ( heldGo ) {
		goingOver();
	} else {
		goingTimer = setTimeout( goingOver, 2200 );
	}
}
function goingOver() {
	walkGoing = null;
	const go = heldGo;
	heldGo = null;
	if ( go ) {
		goFromHost( go.to, go.fresh );
	} else if ( G && view ) {
		show( true, true );
	}
}

// What Rabbithole says: the walk, the song on now, whether it plays, and whether the drawer is open; or, from its
// traverse, where the graph in its pane should go.
/*
 * The ensemble list's lights, on the graph too (Justin, #connectome, 20 Nov 2026, 14:16Z: "The effects in the
 * ensemble chart are looking great. I want to also see them in some form in the bacon graph. If a picker is
 * visible and they get a flourish, show the flourish in the graph as well as the ensemble list. Same for solos,
 * etc. Let's make the effects give the sense of a match between the ensemble list and the bacon graph").
 * Rabbithole says what its list shows ({ rabbithole: 'fx', playing, band: [ { name, title, scene, singing,
 * enter, light: { kind, color, level, pulse } } ] }), each time it changes; whoever of that band is in sight here
 * wears a ring round their mark for it: steady and green while they take the lead, dashed for a pickup, and the
 * list's own colour and beat for a flourish, a spotlight or the whole band's flash. Paused with the song.
 */
let FX = null;
/*
 * Two flashes on a picker's mark, each once (Justin, #connectome, 23 Nov 2026, 18:30Z): pink on everybody of a song's
 * band when the song starts, traverse or not ("If you're looking at a bacon graph when a song starts, let's always
 * give a nice pink flash to everybody in the ensemble of that song"), and orange on one who comes in ("whenever
 * someone goes from 'out' to 'in'"). A mark drawn a moment later, when the graph has moved to the song, still gets
 * the song's flash: it holds for START_MS, and a mark (an element) has each flash once.
 */
const START_MS = 2500, ENTER_MS = 1500;
const flashes = { start: { at: -Infinity, ids: new Set(), on: new WeakSet() }, enter: new Map(), track: null };
let fxWas = new Map();                                              // what the band was at the last word: id -> { scene, enter }
function flash( el, kind ) {
	const main = el.querySelector( 'image.face, circle.dot, circle.ring' );
	const r = main ? ( parseFloat( main.getAttribute( 'r' ) ) || parseFloat( main.getAttribute( 'width' ) ) / 2 || 8 ) : 8;
	const ring = s( 'circle', { class: 'fxs fxs-' + kind, r: r + ( r < 7 ? 4 : 6 ) } );
	ring.addEventListener( 'animationend', () => ring.remove() );
	setTimeout( () => ring.remove(), 3000 );                            // a hidden frame runs no animation to its end
	el.insertBefore( ring, el.firstChild );
}

/**
 * What the band says a picker plays now, on the line under their name; where the band says nothing, what the view
 * drew. A name over its mark moves up a line to make room, one beside it half a line (instLine).
 */
function sayInst( el, d, inst ) {
	const text = el.querySelector( ':scope > a:not( .way ) > text' );
	if ( text ) {
		instLine( text, inst || d.inst || '' );
	}
}

/** The band of the song on now in Rabbithole, as its list says it: the graph's id of each -> what the list says of them. */
function bandNow() {
	const band = new Map();
	for ( const b of G && FX && Array.isArray( FX.band ) ? FX.band : [] ) {
		const byTitle = b.title ? K.find( G, b.title ) : null;
		const id = byTitle !== null ? byTitle : K.find( G, b.name );         // a chart's "Justin Holmes" is the page's, and the graph's, "Justin Myles Holmes"
		if ( id !== null ) {
			band.set( id, b );
		}
	}
	return band;
}

function fxApply() {
	if ( !G ) {
		return;
	}
	// A picture says nothing of the song on now: no instrument under a name, no light round a mark (Justin, #connectome,
	// 22 Dec 2026, 04:45Z, of options → picture: "it still shows the instrument for some pickers, if rabbithole is
	// open. We don't want that"). What the view itself writes under a name stays, and the song's come back after it.
	const band = PIC ? new Map() : bandNow();
	if ( PIC ) {
		svg.querySelectorAll( 'circle.fxs' ).forEach( ( ring ) => ring.remove() );   // a flash under way
	}
	cardInst();
	svg.classList.toggle( 'fx-paused', !FX || !FX.playing );
	const now = performance.now();
	for ( const [ , it ] of live.node ) {
		const d = it.d, el = it.el;
		const b = !it.dead && d.stands === 'picker' && !d.past ? band.get( d.id ) : null;   // (past: between two songs of the walk that are both behind)
		const light = b && b.light ? b.light : null;
		if ( !it.dead && d.stands === 'picker' && d.kind !== 'dot' ) {
			// in brackets, what they have in hand on the song on now, as the list has it (Justin, 23 Nov 2026: "A song
			// is currently playing in rabbithole for which we have ensemble metadata (and in this case, it makes sense
			// to also change instruments consistent with the rabbithole display)")
			sayInst( el, d, b && b.instrument ? String( b.instrument ) : '' );
			if ( b && now - flashes.start.at < START_MS && flashes.start.ids.has( d.id ) && !flashes.start.on.has( el ) ) {
				flashes.start.on.add( el );
				flash( el, 'start' );
			}
			const came = b ? flashes.enter.get( d.id ) : undefined;
			if ( came !== undefined && now - came < ENTER_MS ) {
				flashes.enter.delete( d.id );
				flash( el, 'enter' );
			}
		}
		const on = {
			'fx-lead': !!b && b.scene === 'lead', 'fx-pickup': !!b && b.scene === 'pickup', 'fx-enter': !!b && !!b.enter,
			'fx-flourish': !!light && light.kind === 'flourish', 'fx-glow': !!light && light.kind === 'spotlight', 'fx-band': !!light && light.kind === 'bandFlash',
		};
		const any = Object.values( on ).some( Boolean );
		let ring = el.querySelector( 'circle.fxr' );
		if ( !any ) {
			if ( ring ) {
				ring.remove();
				el.classList.remove( 'fx', ...Object.keys( on ) );
			}
			continue;
		}
		if ( !ring ) {
			const main = el.querySelector( 'image.face, circle.dot, circle.ring' );
			const r = main ? ( parseFloat( main.getAttribute( 'r' ) ) || parseFloat( main.getAttribute( 'width' ) ) / 2 || 8 ) : 8;
			ring = s( 'circle', { class: 'fxr', r: r + ( r < 7 ? 4 : 6 ) } );
			el.insertBefore( ring, el.firstChild );
		}
		el.classList.add( 'fx' );
		for ( const [ name, yes ] of Object.entries( on ) ) {
			el.classList.toggle( name, yes );
		}
		if ( light ) {
			ring.style.setProperty( '--fx-color', String( light.color || '' ).replace( /[^\w\s(),.%#-]/g, '' ) );
			ring.style.setProperty( '--fx-level', String( Math.max( 0.35, Math.min( 1.3, Number( light.level ) || 0.7 ) ) ) );
			ring.style.setProperty( '--fx-pulse', Math.max( 0.5, Math.min( 6, Number( light.pulse ) || 1.2 ) ) + 's' );
		}
	}
}

/**
 * What changed in the band since its last word: a song begun (a track not flashed yet, playing), or somebody coming
 * in (the list's `enter`, or a scene of 'out' that is no longer). Each is flashed by fxApply on the marks in sight.
 */
function fxHeard( fx ) {
	const band = Array.isArray( fx.band ) ? fx.band : [];
	const idOf = ( b ) => {
		const byTitle = b.title ? K.find( G, b.title ) : null;
		return byTitle !== null ? byTitle : K.find( G, b.name );
	};
	const now = performance.now(), is = new Map();
	for ( const b of band ) {
		const id = G ? idOf( b ) : null;
		if ( id !== null ) {
			is.set( id, { scene: b.scene || null, enter: !!b.enter } );
		}
	}
	// the song: its track, as Rabbithole says it; from a Rabbithole that doesn't say, who is in its band
	const track = fx.track || ( band.length ? 'band:' + band.map( ( b ) => b.name ).sort().join( '|' ) : null );
	if ( fx.playing && track && track !== flashes.track && is.size ) {
		flashes.track = track;
		flashes.start = { at: now, ids: new Set( is.keys() ), on: new WeakSet() };
	}
	if ( track === flashes.track && !( now - flashes.start.at < START_MS ) ) {
		// coming in, once the song is under way: at its start everybody is coming in, and the pink says so
		for ( const [ id, b ] of is ) {
			const was = fxWas.get( id );
			if ( was && ( ( b.enter && !was.enter ) || ( was.scene === 'out' && b.scene !== 'out' ) ) ) {
				flashes.enter.set( id, now );
			}
		}
	}
	fxWas = is;
}

window.addEventListener( 'message', ( ev ) => {
	if ( !HOST || ev.origin !== location.origin || ev.source !== window.parent || !ev.data ) {
		return;
	}
	if ( ev.data.rabbithole === 'go' ) {
		goFromHost( ev.data.to, ev.data.fresh );
		return;
	}
	if ( ev.data.rabbithole === 'step' ) {
		stepFromShell( ev.data );
		return;
	}
	if ( ev.data.rabbithole === 'fx' ) {
		FX = ev.data;                                                // what the ensemble list is showing now
		fxHeard( FX );
		fxApply();
		return;
	}
	if ( ev.data.rabbithole === 'heard' ) {                      // what the others who are listening are hearing (hearSay)
		const now = Array.isArray( ev.data.now ) ? ev.data.now.slice( 0, 40 ) : [], same = JSON.stringify( now ) === JSON.stringify( HEARD );
		HEARD = now;
		if ( !same && G && view && scene ) {
			hearSay();
			if ( heldAs && heldAs.kind === 'mates' ) {               // somebody come or gone while the sheet says who
				if ( sheetStays() ) {
					sheetAgain();
				} else {
					closeSheet();
				}
			}
		}
		return;
	}
	if ( ev.data.rabbithole === 'found' ) {                      // what the front page's boxes asked it to look for
		soughtHeard( ev.data );
		return;
	}
	if ( ev.data.rabbithole === 'bar' ) {                        // the shell's bar, pressed: the link, or the FAQ
		barAct( ev.data.act );
		return;
	}
	if ( ev.data.rabbithole !== 'walk' ) {
		return;
	}
	const d = ev.data;
	if ( road && Array.isArray( d.hops ) && ( !walkHops || d.hops.length !== walkHops.length ) ) {
		road = null;
	}
	if ( WHOSE && d.whose && typeof d.whose.title === 'string' && typeof d.whose.here === 'string' ) {
		walkWhose = { title: d.whose.title, here: d.whose.here };
	}
	const wasAhead = walkAhead;
	walkHops = Array.isArray( d.hops ) ? d.hops : walkHops;
	// what is queued after the song on now, in the order it plays (Rabbithole's aheadOf); a player that says nothing of
	// it has nothing ahead
	const gotAhead = Array.isArray( d.ahead ) ? d.ahead.filter( ( a ) => a && typeof a.cid === 'string' && a.cid ) : [];
	if ( !gotAhead.length && walkAhead.length && d.now && d.now === walkNow.cid ) {
		// The queue empties a moment before the next song stands (the player takes it off the queue, then loads it): what
		// was ahead is kept through that moment, so the way to it does not blink out as the song changes. A queue emptied
		// for good (the listener's own doing) is gone when the moment is.
		if ( !aheadGone ) {
			aheadGone = setTimeout( () => {
				aheadGone = 0;
				walkAhead = [];
				if ( G && view ) {
					show( true, true );
				}
			}, 3000 );
		}
	} else {
		clearTimeout( aheadGone );
		aheadGone = 0;
		walkAhead = gotAhead;
	}
	walkChasing = d.chasing || null;
	walkChaseMode = d.chaseMode || null;
	cardRabbitSay();                                                 // the card's rabbit says where the rabbit is now
	if ( d.steering === true ) {
		movedOff = 0;                                                // it has heard: what it says from here on is said knowing
	}
	if ( SHELL && typeof d.steering === 'boolean' && d.steering !== steering ) {
		steering = d.steering;                                       // the reader steers, or the music does: the bar and the way come, or neither
		if ( steering ) {
			wheelTaken();
		}
		document.body.classList.toggle( 'steering', steering );
	document.body.classList.toggle( 'shell', !!SHELL );
		if ( G && view ) {
			pathSay();
		}
	}
	if ( typeof d.night === 'boolean' ) {                        // night as the player has it (Justin, #rabbithole, 15 Nov 2026,
		                                                     // item 5: the drawer "in dark mode even if the page is light"):
		                                                     // in the frame the player says, not this page's own reading
		document.documentElement.classList.toggle( 'pp-dark', d.night );
		document.documentElement.classList.toggle( 'pp-light', !d.night );
	}
	const wasPlaying = walkNow.playing, wasRate = rateSig(), hadDials = !!scene && scene.pills.has( 'rate' );
	const rt = d.rate && typeof d.rate.track === 'string' && d.rate.track ? d.rate : null, grade = ( n ) => ( Number.isInteger( n ) && n >= 1 && n <= 5 ? n : 0 );
	let rateTo = null;
	try {
		rateTo = rt && typeof rt.href === 'string' && new URL( rt.href, location.href ).origin === location.origin ? rt.href : null;
	} catch ( err ) {
		rateTo = null;
	}
	shellSignsIn = d.signin === true;
	walkRate = rt ? { track: rt.track, sound: grade( rt.sound ), awesome: grade( rt.awesome ), end: [ 'signin', 'retry', 'mine' ].includes( rt.end ) ? rt.end : null, href: rateTo,
		sign: [ 'saving', 'saved' ].includes( rt.sign ) ? rt.sign : null, whole: rt.whole === true } : null;
	const wasAt = walkAt, wasCid = walkNow.cid, wasSong = nowOfNight( view && view.m !== undefined ? view.m : null );
	walkNow = { cid: d.now || null, playing: !!d.playing, song: typeof d.nowSong === 'string' && d.nowSong ? d.nowSong : null,
		night: typeof d.nowNight === 'string' && d.nowNight ? d.nowNight : null };
	playSay();
	walkAt = typeof d.at === 'number' ? d.at : null;
	{
		// The way ahead: how much of the song is left, where the player says (its last leadMs); and a song that changed.
		leadMs = typeof d.leadOf === 'number' && d.leadOf >= 1 && d.leadOf <= 600 ? d.leadOf * 1000 : 10000;   // a player from before 29 Dec 2026 doesn't say: its ten seconds
		const t = performance.now(), left = typeof d.lead === 'number' && d.lead >= 0 && d.lead * 1000 <= leadMs ? d.lead * 1000 : null;
		if ( wasCid && d.now && wasCid !== d.now ) {
			const to = wasAhead.find( ( a ) => a.cid === d.now ) || null;
			const up = !!walkLead && ( walkLead.held !== null ? walkLead.held : t - walkLead.t0 ) >= walkLead.total - 500;
			walkCame = to;
			walkLead = null;
			if ( to && to.own && !up && !still && G && view ) {
				walkGoing = { from: wasCid, to, t0: t, total: QUICK_MS };
				clearTimeout( goingTimer );
				goingTimer = setTimeout( riseDone, QUICK_MS + 20 );
			}
		} else if ( left === null ) {
			walkLead = null;
		} else {
			const t0 = t - ( leadMs - left );
			if ( !walkLead || Math.abs( t0 - walkLead.t0 ) > 900 ) {
				walkLead = { t0, total: Math.min( leadMs, RISE_MS ), held: null };
			}
			walkLead.held = d.playing ? null : leadMs - left;
		}
		const last = walkHops && walkHops.length ? walkHops[ walkHops.length - 1 ] : null;
		if ( walkCame && ( ( last && last.cid === walkCame.cid ) || walkCame.cid !== walkNow.cid ) ) {
			walkCame = null;                                         // the walk has it now, or it was never come to
		}
	}
	if ( G && ( wasCid || wasAt !== null ) ) {                   // the walk moved on its own (Justin, item 7: webamp's back
		                                                     // and forth "need to trigger an animation in the 'Your
		                                                     // Rabbithole' bacon graph area"): the line it took shows
		                                                     // it. The stand (`at`) says where; by cid when the player
		                                                     // is one that doesn't send it yet.
		const steps = K.walkSteps( G, walkHops || [] );
		let from = null, to = null;
		if ( typeof wasAt === 'number' && typeof walkAt === 'number' && wasAt !== walkAt ) {
			from = wasAt;
			to = walkAt;
		} else if ( walkAt === null && wasCid && d.now && wasCid !== d.now ) {
			from = steps.findIndex( ( st ) => st.cid === wasCid );
			to = steps.findIndex( ( st ) => st.cid === d.now );
		}
		if ( from !== null && to !== null && from >= 0 && to >= 0 && from !== to ) {
			walkGlint = { from, to, back: to < from, t: performance.now() };
		}
	}
	const mini = d.mode === 'mini';
	if ( mini !== MINI ) {
		MINI = mini;
		document.body.classList.toggle( 'mini', MINI );
		walkFoot = true;
		if ( G && !( view && view.walk ) ) {
			trail.length = 0;
			go( { walk: true } );                                    // the drawer shut: back to the walk
			return;
		}
	}
	if ( G && view && view.walk ) {
		show( true, true );
	} else if ( G && view && view.m !== undefined && showView( view ) &&
		( wasSong !== nowOfNight( view.m ) || ( wasCid !== walkNow.cid ) || wasPlaying !== walkNow.playing ) ) {
		show( true, true );                                          // the song over the show: another, or none, or paused
	} else if ( G && view && !view.walk && ( hadDials !== !!dialsOf( view ) || ( hadDials && wasRate !== rateSig() ) ) ) {
		show( true, true );                                          // the dials under the song: lit otherwise, or come, or gone
	} else if ( G && view && !view.walk && pathDrawn !== pathSig() ) {
		show( true, true );                                          // the rabbithole's path through this view: another step, or the way ahead coming up
	}
} );

document.body.classList.toggle( 'mini', MINI );
if ( HOST ) {
	document.body.classList.add( 'in-rabbithole' );
	document.body.classList.toggle( 'steering', steering );
	document.body.classList.toggle( 'shell', !!SHELL );
	document.body.classList.toggle( 'barless', !!BARLESS );
	// Ways out, inside the player: a song plays there, and a page opens in its pane, not over the player.
	document.addEventListener( 'click', ( ev ) => {
		const a = ev.target.closest && ev.target.closest( 'a[href]' );
		if ( !a || a.id === 'faqlink' || a.classList.contains( 'way' ) || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey ) {
			return;                                                  // the FAQ opens over the graph here too (openFaq); a mark is the graph's to answer (asWay)
		}
		const u = new URL( a.getAttribute( 'href' ), location.href );
		// the wiki's own links, whether this page is served from the wiki (all one origin) or from a preview of it
		if ( u.origin !== location.origin && !( HOME && u.origin === new URL( HOME ).origin ) ) {
			return;
		}
		if ( u.pathname.indexOf( '/rabbithole/' ) === 0 && ( u.searchParams.get( 'rabbit' ) || u.searchParams.get( 'record' ) || u.searchParams.get( 'whole' ) ) ) {
			// A play button where the graph is about one thing (pickerPlay, wholePlay): a picker's music now, the rabbit
			// on them; a show or a record whole, from the top
			ev.preventDefault();
			ev.stopPropagation();
			tell( playSaid( u.searchParams ) );
		} else if ( u.pathname.indexOf( '/rabbithole/' ) === 0 && u.searchParams.get( 'track' ) ) {
			ev.preventDefault();
			ev.stopPropagation();
			const cid = u.searchParams.get( 'track' );
			// a tape named whole (K.tapePlay): the song of it asked for, which Rabbithole finds on the tape
			const song = u.searchParams.get( 'song' ) ? { song: u.searchParams.get( 'song' ) } : null;
			if ( road && road.cid === cid ) {
				tell( { play: cid, via: road.via } );
			} else if ( view && view.walk === undefined && view.b === undefined && view.a !== undefined && view.a >= 0 && view.a < G.people.length ) {
				// In one picker's constellation, a play is that picker followed: they led you here (the
				// ensemble of the song on now, Justin, #rabbithole, 15 Nov 2026, item 5), and the walk
				// says so on the hop. Two pickers in view is the two-picker view; its roads say who.
				const on = G.songcast[ cid ] && G.songcast[ cid ].pickers.find( ( x ) => x[ 0 ] === view.a );
				tell( Object.assign( { play: cid, via: { name: first( view.a ), instrument: on ? ( on[ 2 ] || on[ 1 ] || null ) : null } }, song ) );
			} else {
				tell( Object.assign( { play: cid }, song ) );
			}
		} else if ( u.pathname.indexOf( '/wiki/' ) === 0 || ( u.pathname.indexOf( '/index.php' ) === 0 && u.searchParams.get( 'title' ) ) ) {
			const title = ( u.pathname.indexOf( '/wiki/' ) === 0 ? decodeURIComponent( u.pathname.slice( 6 ) ) : u.searchParams.get( 'title' ) ).replace( /_/g, ' ' );
			const does = K.paneTakes( title, u.searchParams );
			if ( does === 'signin' && shellSignsIn ) {
				// The wiki's sign-in, where the player has one of its own to put over the graph (Justin, #connectome,
				// 27 Dec 2026, 20:22Z: "a sign-in modal pop up right over the graph"): asked of it, and nobody leaves
				// the song. `why`: what waits on it -- the dials' "sign in", or the ⭐'s.
				ev.preventDefault();
				ev.stopPropagation();
				tell( { signin: true, why: a.classList.contains( 'rate-end' ) ? 'ratings' : 'keep' } );
			} else if ( does === 'page' ) {
				ev.preventDefault();
				ev.stopPropagation();
				tell( { page: title } );
			} else if ( does === 'wiki' || !a.getAttribute( 'target' ) ) {
				// A page the pane cannot hold (a Special page, a form, an edit, a search): the wiki's own, in a tab of
				// its own, so what plays goes on playing. Told as a page it ended in "Could not load
				// Special:UserLogin" (the same day), and in this frame or over the player it would end the song. The
				// sign-in under a player that has none of its own goes where its link says: it comes back to the song.
				a.setAttribute( 'target', '_blank' );
				a.setAttribute( 'rel', 'noopener' );
			}
		}
	}, true );
}
stage.addEventListener( 'scroll', () => {
	if ( view && view.walk ) {
		walkFoot = stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 30;
	}
} );

function addPiece( sc, id, at, kind, more ) {
	sc.nodes.set( 'q' + id, Object.assign( { piece: id, stands: 'piece', is: 'm' + id, x: at.x, y: at.y, kind, below: !!at.below, o: 1 }, more ) );
}

/** A piece's name and the line under it, kept in the frame; and where it plays, when it does. */
function pieceLabel( id, pos, W, own ) {
	const pc = M( id ), c = K.called( G, pc );
	const play = pc.kind !== 'record' ? K.playOf( G, G.music[ pc.m ], pc.song ) : '';
	// the one in the middle is written bigger (the stylesheet's .pk.subject), and is measured as written
	const name = nameAt( K.clip( c.name, 24 ), pos, W - ( play ? 40 : 0 ), own ? FONT.own : FONT.piece );
	// A song in the middle says whose it is in brackets, on its second line: its record's artist, or the act whose show
	// it was (K.songOf; Justin, #connectome, 20 Dec 2026, 05:28Z: "the musician whose record it's from, or, if a show,
	// the project whose show it is, in parentheses on a second line"). Where no source says whose, the record, as before.
	const of = own && pc.kind === 'track' ? ( K.songOf( G, G.music[ pc.m ] ) || c.sub ) : '';
	const sub = of ? nameAt( '(' + K.clip( of, 30 ) + ')', pos, W, FONT.sub ) : ( c.sub ? nameAt( K.clip( c.sub, 24 ), pos, W, FONT.sub ) : null );
	return { label: name.label, dx: name.dx, sub: sub ? sub.label : '', sdx: sub ? sub.dx : 0, play };
}

/*
 * A show in the middle (Justin, #connectome, 26 Nov 2026, 01:46Z and 02:15Z): the show, and beside it whoever it is
 * billed to, each act its own mark, the main act the biggest ("the three central nodes: the show itself and the two
 * bands, with the main act more prominent. Maybe four actually if we include the venue"); the venue under it; the
 * show's picture where it has one (its card, out from the start). Round them only who was on its stage, each on a
 * spoke from their act, with what they played where the source says; and lines between those of them who have
 * played together anywhere else ("Let's still show links _between the people in the ensemble_ ... Just no two-hop
 * edges"). An act led by a picker is that picker's own mark (Kyle Tuttle at Dee's); one with no leader (BKH & JC,
 * Yonder Mountain String Band) is a mark of its own, with its name.
 *
 * And a record in the middle, the same way (Justin, #connectome, 28 Dec 2026, 21:06Z: "so shows now have their
 * ensembles braided as first-degree connections. How about records? Consider this graph; it's pretty
 * counter-intuitive"). Until then it was drawn inside out: other nights stood round it, and those on it were words on
 * the lines between. Whose record it is stands on the line under its name, so it has no act's mark: each of them is on
 * a braid from the record itself. Whom a source puts on it is all that says; that two of them were on one track of it
 * is a tie's to say, and those stand between them (K.among). A track of a record is drawn so too, with those a source
 * puts on it; what they play is said of the record, not of its tracks, so there it isn't written.
 */
const SHOW_RING = 16;            // pickers round a show, named; past that, beads
const RECORD_RING_NARROW = 8;   // the same round a record on a phone: at ten, one graph in eight had a name on a name
const SHOW_LEAST = 10;          // lines a show's graph draws at the least, filled out with its pickers' own other music (K.fillFor)
/**
 * The song on now, by its name, where it is a song of this night: of the show's own tape, or of another taper's of
 * the same night (the player says which night the graph has its tape in); '' otherwise, or in no show. Its name is the
 * player's, else the walk's for that track (a player from before it said one).
 */
function nowOfNight( mi ) {
	const cid = walkNow.cid;
	const pc = mi !== null && mi !== undefined && G ? M( mi ) : null;
	if ( !cid || !pc || !/^archive\.org\/[^/]+\//.test( cid ) ) {
		return '';
	}
	const key = G.music[ pc.m ].key;
	if ( key !== 'lma:' + cid.split( '/' )[ 1 ] && walkNow.night !== key ) {
		return '';
	}
	const hop = ( walkHops || [] ).filter( ( h ) => h && h.cid === cid ).pop();
	return K.tapeTitle( walkNow.song || ( hop && hop.song ) || '' );
}

function showScene( v ) {
	const { W, H } = frame();
	const sc = newScene();
	const me = M( v.m ), nm = K.called( G, me ), m = G.music[ me.m ];
	// who is on it by its band's page alone (K.PRESUMED): their instrument says so, and their spoke is dash and dot
	const presumed = K.presumedOn( G, me.m );
	const roles = new Map( ( m.cast || [] ).map( ( c ) => [ c[ 0 ], presumed && presumed.who.has( c[ 0 ] )
		? 'presumed: ' + String( c[ 1 ] || '' ).split( ';' ).map( ( r ) => r.trim() ).filter( Boolean ).join( ', ' ) : c[ 1 ] || '' ] ) );
	const rec = me.kind !== 'show', track = me.kind === 'track';     // a record, or a track of one
	let cast = me.cast.filter( ( id ) => id >= 0 && id < G.people.length );
	if ( rec && cast.length > RECORD_RING_NARROW ) {                 // more than have a seat: whose record it is first, then those on the most music here
		const whose = String( m.artist || '' ).toLowerCase(), its = ( id ) => ( P( id ).name.toLowerCase() === whose ? 1 : 0 );
		cast = cast.slice().sort( ( x, y ) => ( its( y ) - its( x ) ) || ( G.on[ y ].length - G.on[ x ].length ) || ( x - y ) );
	}
	const onStage = new Set( cast );
	const acts = K.actsOf( G, me.m ).map( ( a ) => Object.assign( {}, a, { members: a.members.filter( ( id ) => onStage.has( id ) ) } ) )
		.filter( ( a ) => a.members.length );
	// a merged night's other tape may put somebody on stage in no act: they join the main act
	const banded = new Set( acts.flatMap( ( a ) => a.members ) );
	if ( acts.length ) {
		acts[ 0 ].members = acts[ 0 ].members.concat( cast.filter( ( id ) => !banded.has( id ) ) );
	}
	const leaders = new Set( acts.map( ( a ) => a.lead ).filter( ( id ) => id !== null && onStage.has( id ) ) );
	const actOf = new Map();                                      // a picker -> the index of their act
	acts.forEach( ( a, i ) => a.members.forEach( ( id ) => actOf.has( id ) || actOf.set( id, i ) ) );
	const ring = cast.filter( ( id ) => !leaders.has( id ) );
	const carded = cardOn( v );
	const shown = Math.min( ring.length, rec && W < 520 ? RECORD_RING_NARROW : SHOW_RING );
	// Who holds its set stones: a seat each in the ring, after everybody on stage has one (K.holdersOf)
	const holders = MINI ? [] : K.holdersOf( G, v.m ).slice( 0, HOLDERS_MOST );
	const lay = ringFor( { W, H, named: shown + holders.length + ( carded && shown + holders.length > 1 ? 1 : 0 ), dots: Math.max( 0, ring.length - shown ) }, carded );
	const C = lay.C;
	// The middle's own room: the acts beside the show and the venue under it, each with its name, clear of one another;
	// the ring is then set out past them, as far as the frame allows
	const narrowFrame = W < 520;
	const dx = narrowFrame ? Math.max( 78, Math.min( 105, W * 0.24 ) ) : Math.max( 110, Math.min( 150, W * 0.12 ) );
	const dy = narrowFrame ? 92 : Math.max( 96, Math.min( 120, H * 0.15 ) );
	// One act: it stands right under the show, the show's poster bigger over it, the venue under the act (Justin,
	// #connectome, 27 Nov 2026, 05:59Z: "if there's only one main act, it looks weird to have it off to the left. It
	// seems like it needs to be stacked right under the show, maybe with the show poster")
	const stack = acts.length === 1;
	const posterR = ( stack || rec ) && m.art ? ( narrowFrame ? 36 : 42 ) : 30;
	// the dials under the song on now: where the act would be nearer than their own height under them (a low frame, a
	// show with a poster), it and the venue stand that much lower
	const dialRoom = stack && dialsOf( v ) ? Math.max( 0, Math.round( posterR + 17 + down( 17 ) + tx( 6 ) + 32 - ( dy * 1.12 - 24 ) ) ) : 0;
	const S = stack ? { x: C.x, y: Math.round( C.y - dy * 0.62 ) } : C;              // the show's own place
	// the venue's name as it is written under its mark, measured: at 4.3px a letter it came out a quarter short, and
	// the ring's names ran into it (Justin, #connectome, 28 Nov 2026, 00:51Z: "Dee's and Geoff are kinda smushed together")
	const venueClip = narrowFrame ? 16 : 30, venueHalf = m.venue ? wide( K.clip( m.venue, venueClip ), FONT.named ) / 2 + 8 : 0;
	const rxMin = stack ? Math.max( narrowFrame ? 110 : 150, venueHalf + ( narrowFrame ? 34 : 80 ) ) : rec ? ( narrowFrame ? 110 : 190 ) : dx + ( narrowFrame ? 64 : 120 );
	const ryMin = stack ? Math.round( dy * 1.5 ) + dialRoom + ( narrowFrame ? 62 : 70 ) : rec ? posterR + ( narrowFrame ? 96 : 110 ) : dy + ( narrowFrame ? 70 : 64 );
	for ( const p of lay.named.concat( lay.dots ) ) {
		const vx = p.x - C.x, vy = p.y - C.y, e = Math.hypot( vx / rxMin, vy / ryMin );
		if ( e > 0 && e < 1 ) {
			p.x = Math.round( Math.max( 50, Math.min( W - 50, C.x + vx / e ) ) );
			p.y = Math.round( Math.max( 40, Math.min( H - 40, C.y + vy / e ) ) );
		}
	}
	const rx = Math.max( rxMin, ...lay.named.map( ( p ) => Math.abs( p.x - C.x ) ) );
	const ry = Math.max( ryMin, ...lay.named.map( ( p ) => Math.abs( p.y - C.y ) ) );
	const actAt = stack ? [ { x: C.x, y: Math.round( C.y + dy * 0.5 ) + dialRoom } ] : [ { x: C.x - dx, y: C.y - dy * 0.12 }, { x: C.x + dx, y: C.y - dy * 0.12 },
		{ x: C.x - dx * 0.62, y: C.y - dy * 0.95 }, { x: C.x + dx * 0.62, y: C.y - dy * 0.95 } ];
	const venueAt = stack ? { x: C.x, y: Math.round( C.y + dy * 1.5 ) + dialRoom } : { x: C.x, y: C.y + dy };
	// The show
	const named = K.naming( G, { m: me.m, how: K.STAGE, songs: [] } ), night = K.night( m.date );
	// its own name, else "Live at" where it was, else "Live"; the night under that. A year alone names nothing (Justin,
	// #connectome, 27 Nov 2026, 06:09Z: "what are the nodes that say only "2026"?  That's not a good name."), and the
	// venue's name alone on the show and on the venue said nothing of which was which (07:01Z: "'Bayboro Brewing'
	// appearing twice ... it's not obvious from looking"): the show says it was live there, and the venue's own mark
	// then says it is the venue, its name being on the show already
	// And who it was (Justin, 27 Nov 2026, 23:20Z: "Instead of just "live at..." - let's say "<band name/picker name> live
	// at..."", and "Instead of "the venue", name the venue"): the main act, as the show bills it, before the place; and
	// the venue's mark has the venue's own name again. The two can't be taken for each other now: one is a sentence.
	const atVenue = !named.named && !!m.venue;
	const whose = ( acts[ 0 ] && acts[ 0 ].title ) || m.artist || '';
	const called = rec ? nm.name : named.named ? named.who : ( whose ? whose + ' live' : 'Live' ) + ( atVenue ? ' at ' + m.venue : ( night ? ' · ' + night : '' ) );
	const its = track && !MINI ? K.playOf( G, m, me.song ) : '';      // a track: its own play
	const whole = MINI ? null : track ? ( its ? { to: its, say: '' } : null ) : wholePlay( me.m );   // the whole night, from the top, by its name
	// The song on now, where it is one of this night's, has the place under the tape, and the show's own name goes over
	// it (Justin, #connectome, 25 Dec 2026, 23:57Z: "the name of the song is tough to see. Let's move the song below the
	// tape, and the show above it"). It had been over the tape since 17 Dec ("it's not immediately obvious what track is
	// playing"), with the strands between those either side running through it: now they keep off it, as off any name.
	const onNow = MINI ? '' : nowOfNight( v.m );
	const over = !!onNow && acts.length < 2;                          // two acts stand either side of the show, their names where its own would go
	const watch = MINI || whole ? '' : videoOf( m ), chip = !!( whole || watch );   // or, with no tape to play, a video of it
	const label = K.clip( called, narrowFrame ? ( chip ? 28 : 34 ) : 56 ), when = named.named || atVenue ? K.clip( night, 28 ) : '';
	const taped = tapedUnder( me, when, Math.min( Math.max( wide( label, FONT.own ), narrowFrame ? 215 : 420 ), 2 * Math.min( S.x, W - S.x ) - 16 ) );
	addPiece( sc, v.m, S, 'subject', { below: !over, big: posterR, label, taped: !!taped,
		sub: rec ? K.clip( track && K.songOf( G, m ) ? '(' + K.songOf( G, m ) + ')' : nm.sub, narrowFrame ? 34 : 56 ) : [ when, taped ].filter( Boolean ).join( ' \u00b7 ' ), dx: chip ? -20 : 0, sdx: 0, delay: 0, play: whole ? whole.to : '', playSay: whole ? whole.say : '', watch } );
	// Nobody sits in the row of the show's name closer than its ends: the name is as long as who played and where
	// ("Kyle Tuttle live at Dee's Country Cocktail Lounge"), and a seat the ring gave beside the poster was inside it.
	// Out past the end on their side; where the frame has no room there, up over the row or down under it. The same
	// for the row of the venue's name (and its town's). K.clearRow.
	const own0 = sc.nodes.get( 'q' + v.m );
	const seatsOf = lay.named.concat( lay.dots );
	// where the show's name is written, and the song's (drawPiece's and the pill's own sums)
	const nameRow = over ? { y1: S.y - posterR - ( own0.sub ? 7 + tx( 14 ) : 8 ) - tx( 17 ), y2: S.y - posterR - 2 } :
		{ y1: S.y + posterR + 2, y2: S.y + posterR + tx( own0.sub ? 44 : 28 ) };
	let songRow = null;
	if ( onNow ) {
		const label = ( walkNow.playing ? '▶ ' : '' ) + K.clip( onNow, narrowFrame ? 30 : 48 );
		const w = wide( label, FONT.own ), y = over ? S.y + posterR + 17 + down( 17 ) : S.y - posterR - 26;
		sc.pills.set( 'nowsong', { stands: 'nowsong', label, w, x: S.x, y, lit: walkNow.playing, o: 1, delay: 20 } );
		songRow = { half: w / 2, y1: y - tx( 17 ), y2: y + tx( 6 ) };
		// and what the listener makes of it, right under it. Not where two acts stand either side of the show: their
		// names are where the dials would go, and the player keeps its own dials then
		if ( over && dialsOf( v ) ) {
			const dl = addDials( sc, S.x, y + tx( 6 ) + 13, Math.min( S.x, W - S.x ) );
			songRow = { half: Math.max( songRow.half, dl.half ), y1: songRow.y1, y2: dl.y2 };
		}
		K.clearRow( seatsOf, { x: S.x, half: songRow.half, y1: songRow.y1, y2: songRow.y2 }, 26, { W, H } );
	}
	K.clearRow( seatsOf, { x: S.x, half: Math.max( wide( own0.label || '', FONT.own ) / 2 + ( chip ? 20 : 0 ), wide( own0.sub || '', FONT.sub ) / 2 ), y1: nameRow.y1, y2: nameRow.y2 },
		38, { W, H } );                                               // a mark hard by its first letter reads as the name's bullet
	if ( m.venue ) {
		K.clearRow( seatsOf, { x: venueAt.x, half: venueHalf - 8, y1: venueAt.y + 18, y2: venueAt.y + 18 + tx( m.city ? 34 : 19 ) }, 26, { W, H } );
	}
	// The acts: a leader's own mark, or the act's
	const actKey = [];
	acts.slice( 0, actAt.length ).forEach( ( a, i ) => {
		const at = actAt[ i ];
		if ( a.lead !== null && onStage.has( a.lead ) ) {
			actKey[ i ] = 'p' + a.lead;
			const rest = K.actRest( a.title, first( a.lead ) );
			// under their name, the rest of the act's name ("and the Immutable String Band"), else what they played
			const plays = String( roles.get( a.lead ) || '' ).split( ';' ).map( ( r ) => r.trim() ).filter( Boolean ).join( ', ' );
			// named over the mark, where under it is the show's own name's row; under it, where it stands under the show
			addNode( sc, a.lead, at, a.main ? 'subject' : 'named', { below: stack, act: a.title, lead: true,
				inst: K.clip( rest || plays, 34 ), label: K.clip( first( a.lead ), NAME_MOST ), delay: 60 } );
		} else {
			actKey[ i ] = 'act' + i;
			sc.nodes.set( 'act' + i, { stands: 'act', is: 'act' + i, x: at.x, y: at.y, kind: a.main ? 'subject' : 'named', o: 1, delay: 60, above: !stack,
				title: a.title || 'the band', members: a.members, main: a.main, page: G.wikipages[ a.title ] || '' } );
		}
		sc.lines.set( 'sa' + i, { a: 'q' + v.m, b: actKey[ i ], u: -1, v: -1, tie: { played: true, tier: m.tier, w: 1, show: true }, stands: 'tie', hue: RAIL,
			w: a.main ? 3.2 : 2.2, o: 0.95, role: 'spoke', quiet: true, delay: 80 } );
	} );
	// The venue, where the source says one
	if ( m.venue ) {
		sc.nodes.set( 'venue', { stands: 'venue', is: 'venue', x: venueAt.x, y: venueAt.y, kind: 'named', o: 1, delay: 90,
			title: m.venue, city: m.city || '', page: G.wikipages[ m.venue ] || '', clip: venueClip, lit: !!v.venue } );
		sc.lines.set( 'sv', { a: stack ? actKey[ 0 ] : 'q' + v.m, b: 'venue', u: -1, v: -1, tie: { played: true, tier: m.tier, w: 0.5, show: true }, stands: 'tie', hue: RAIL,
			w: 1.4, o: 0.8, role: 'spoke', quiet: true, delay: 90 } );
	}
	// Who else was on stage, round them, each as near their act's side as the ring allows
	const pan = slide( 'm' + v.m, S );
	const toward = ( id ) => {
		const i = actOf.get( id ), at = i !== undefined && i < actAt.length ? actAt[ i ] : C;
		const ax = at.x - C.x, ay = at.y - C.y, len = Math.hypot( ax, ay ) || 1;
		return i === undefined || stack ? wanted( 'm' + v.m + '·' + id, pan ) : { x: C.x + ( ax / len ) * rx, y: C.y + ( ay / len ) * ry };
	};
	const mine = ring.slice( 0, Math.min( shown, lay.named.length ) );   // the stage first; its holders have the seats left (below)
	// What a line between two of the stage keeps off (K.clearSteps): the show and its name, the venue and its, the
	// acts, and those of the stage it doesn't end at; a strand with no clear way is left out
	// A record may have a dozen and more on it who have made a dozen others together: a strand for each was a thicket
	// (Bluegrass Bouquet, with 16 round it), so there each two have fewer, the freest of what they share (K.strandsEach)
	const ends = rec ? K.among( G, mine, false ).map( ( t ) => K.elsewhere( G, t.tie, v.m ).length ) : [];
	const most = K.strandsEach( ends, narrowFrame ? 5 : 9, narrowFrame ? 40 : 90 ), gap = narrowFrame ? 4.5 : 6;
	const halfOf = ( text, px ) => Math.max( 34, String( text || '' ).length * px / 2 + 6 );   // a name's half width, roughly, px a letter
	const own = sc.nodes.get( 'q' + v.m ), ownW = Math.max( 34, wide( own.label || '', FONT.own ) / 2 + 6 + ( chip ? 20 : 0 ), wide( own.sub || '', FONT.sub ) / 2 + 6 );   // each mark's circle, and its name under it (as written), a box each
	const ownR = posterR + 4;
	const marks = [ { k: 'q' + v.m, x1: S.x - ownR, x2: S.x + ownR, y1: S.y - ownR, y2: S.y + ownR },
		{ k: 'q' + v.m, x1: S.x - ownW, x2: S.x + ownW, y1: nameRow.y1 - ( over ? 0 : 4 ), y2: nameRow.y2 } ];   // as tall as it is written
	if ( songRow ) {
		marks.push( { k: 'q' + v.m, x1: S.x - songRow.half - 6, x2: S.x + songRow.half + 6, y1: songRow.y1, y2: songRow.y2 } );
	}
	if ( sc.nodes.has( 'venue' ) ) {
		marks.push( { k: 'venue', x1: venueAt.x - 20, x2: venueAt.x + 20, y1: venueAt.y - 20, y2: venueAt.y + 20 },
			{ k: 'venue', x1: venueAt.x - venueHalf, x2: venueAt.x + venueHalf, y1: venueAt.y + 18, y2: venueAt.y + tx( m.city ? 50 : 36 ) } );   // its town under it
	}
	actKey.forEach( ( key, i ) => {
		const at = actAt[ i ], nd = sc.nodes.get( key ), name = nd.label || nd.title || '';
		marks.push( { k: key, x1: at.x - Math.max( 30, halfOf( name, 10 ) ), x2: at.x + Math.max( 30, halfOf( name, 10 ) ), y1: at.y - ( stack ? 30 : 52 ), y2: at.y + ( stack ? 52 : 30 ) } );
	} );
	const middle = marks.slice();                                    // the show, its acts and its venue, and their names: what a name round the ring keeps clear of
	// A leader's spoke, round the show's name where the straight way runs through it: a step or more to either side
	// where that clears it, else, from the act under the show to one sitting up past its name, swung out round the
	// end of the name on their side. { bow, clear }: clear false, it runs straight, through what's in its way.
	const showName = marks[ 1 ];
	// with a song under the tape: round the end of that, of the show's name over it, or of the two together
	const rows = songRow ? [ marks[ 2 ], showName, { x1: Math.min( marks[ 2 ].x1, showName.x1 ), x2: Math.max( marks[ 2 ].x2, showName.x2 ),
		y1: Math.min( marks[ 2 ].y1, showName.y1 ), y2: Math.max( marks[ 2 ].y2, showName.y2 ) } ] : [ showName ];
	const spokeBow = ( pa, pb, boxes ) => {
		const k = K.clearSteps( pa, pb, STRAIGHT, 1, 2 * gap, boxes, { W, H } )[ 0 ];
		if ( k !== null ) {
			return { bow: k ? K.strandBow( pa, pb, STRAIGHT, k, 2 * gap ) : STRAIGHT, clear: true };
		}
		const [ act, them ] = pa.y > pb.y ? [ pa, pb ] : [ pb, pa ];
		for ( const row of stack ? rows : [] ) {
			if ( act.y <= row.y2 || them.y >= row.y2 ) {
				continue;
			}
			const round = K.roundEnd( act, them, row, S.x );
			const j = K.clearSteps( pa, pb, round, 1, 2 * gap, boxes, { W, H } )[ 0 ];
			if ( j !== null ) {
				return { bow: j ? K.strandBow( pa, pb, round, j, 2 * gap ) : round, clear: true };
			}
		}
		return { bow: STRAIGHT, clear: false };
	};
	const seatMark = ( p, k ) => ( { k, x1: p.x - 13, x2: p.x + 13, y1: p.y - 13, y2: p.y + 13 } );
	// Laid out again, everybody has the seat they had: which seats show the most of what they share (below) is asked once,
	// when the view is come to, and again only in a frame of another shape, not at every step of the wheel.
	const settledIn = !!homes && scene && scene.stacked === stack && [ 0, 1 ].every( ( k ) => {
		const now = [ svg.clientWidth, svg.clientHeight ][ k ] / Math.max( 1, scene.client[ k ] );
		return now > 0.6 && now < 1.7;
	} ) && mine.every( ( id ) => homes.has( 'p' + id ) );
	let seats = settledIn ? seatHome( sc, lay, lay.named, mine.map( ( id ) => 'p' + id ) ).seats : K.seat( lay.named, mine.map( toward ) );
	// One act, under the show: no side of theirs says who sits where, so they sit where the most of what they share
	// can be drawn (K.seatsFor). Up past the show's name, a strand from the act under it has no way round it: Dom sat
	// there at Dee's, and of the seven things he and Kyle share besides that night not one was drawn (Justin,
	// #connectome, 27 Nov 2026, 08:24Z: "Why do Kyle and Dom appear to have so few connections?")
	if ( !settledIn && ( stack || rec ) && mine.length > 1 ) {
		const lead = stack && actKey[ 0 ] === 'p' + acts[ 0 ].lead ? acts[ 0 ].lead : null;
		const who = lead === null ? mine : mine.concat( [ lead ] );
		const placeOf = ( s ) => ( s < 0 ? actAt[ 0 ] : lay.named[ s ] ), keyOf = ( s ) => ( s < 0 ? actKey[ 0 ] : 's' + s );
		const all = marks.concat( lay.named.map( ( p, s ) => seatMark( p, 's' + s ) ) );
		const known = new Map();
		const clear = ( ks ) => ks.filter( ( k ) => k !== null ).length;
		const room = ( s, t ) => {
			const key = Math.min( s, t ) + ',' + Math.max( s, t );
			if ( !known.has( key ) ) {
				const pa = placeOf( s ), pb = placeOf( t ), boxes = all.filter( ( b ) => b.k !== keyOf( s ) && b.k !== keyOf( t ) );
				if ( s < 0 || t < 0 ) {                                // the act's spoke, round the show's name where it can, and beside it
					const sb = spokeBow( pa, pb, boxes );
					known.set( key, ( sb.clear ? 1 : 0 ) + clear( K.clearSteps( pa, pb, sb.bow, most, gap, boxes, { taken: true, W, H } ) ) );
				} else {
					known.set( key, clear( K.clearLane( pa, pb, K.arc( lay, pa, pb ), most, gap, boxes, { W, H } ).steps ) );
				}
			}
			return known.get( key );
		};
		const want = ( i, j ) => {
			const tie = G.adj[ who[ i ] ].get( who[ j ] ), n = tie && tie.played ? K.elsewhere( G, tie, v.m, most ).length : 0;
			return n && ( who[ i ] === lead || who[ j ] === lead ) ? n + 1 : n;   // a leader's spoke says the first of them
		};
		seats = K.seatsFor( seats, lead === null ? [] : [ -1 ], want, room );
	}
	sc.stacked = stack;
	sc.oval = { C: { x: C.x, y: C.y }, rx, ry };
	if ( !settledIn ) {
		mine.forEach( ( id, i ) => {
			const p = lay.named[ seats[ i ] ];
			sc.homes.set( 'p' + id, { x: ( p.x - lay.C.x ) / lay.rx, y: ( p.y - lay.C.y ) / lay.ry } );
		} );
	}
	const seatOf = new Map( mine.map( ( id, i ) => [ id, lay.named[ seats[ i ] ] ] ) );
	for ( const [ id, p ] of seatOf ) {
		marks.push( seatMark( p, 'p' + id ) );
	}
	// Who holds its set stones, each a mark of their own in a seat the stage left, the highest first (Justin,
	// #connectome, 16 Dec 2026, 23:30Z: "I wanted their holders to be nodes on the graph, but they still look
	// "off-to-the-side" - I can't, for example, click one and get an infobox about it"). A dotted line in the stone's
	// own colour goes to the show; none goes to anybody on stage (10 Dec 2026, 23:53Z: a holder and a picker both stand
	// on the show's graph, with no line between them). Where every holder has a mark, the show's own gems give way.
	// A holder who is on its stage already has a mark: their stone's gem goes on it (badged), not a second mark of them.
	const pickerOf = ( hd ) => G.byName.get( hd.name.toLowerCase() );
	const marked = new Set( [ ...mine, ...leaders ] );
	const badged = holders.filter( ( hd ) => marked.has( pickerOf( hd ) ) );
	const free = lay.named.filter( ( p ) => ![ ...seatOf.values() ].includes( p ) ).sort( ( p, q ) => p.y - q.y );
	const heldHere = holders.filter( ( hd ) => !badged.includes( hd ) ).slice( 0, free.length );
	heldHere.forEach( ( hd, i ) => {
		const at = free[ i ], key = 'h' + i, nm = nameAt( hd.name, at, W, FONT.named );
		const id = pickerOf( hd );
		sc.nodes.set( key, Object.assign( { stands: 'holder', is: key, x: at.x, y: at.y, kind: 'named', below: !!at.below, o: 1, delay: 200,
			holder: hd.holder, name: hd.name, stones: hd.stones, picker: id === undefined ? null : id, lit: v.hold === hd.holder }, nm ) );
		sc.lines.set( 's' + key, { a: 'q' + v.m, b: key, u: -1, v: -1, stands: 'holding', hd: sc.nodes.get( key ), tie: { played: false, tier: 0, w: 0.2 },
			colour: K.nes( hd.stones[ 0 ].color[ 0 ] ), w: 1.8, o: 0.9, role: 'spoke', quiet: true, delay: 200 } );
		marks.push( seatMark( at, key ) );
	} );
	if ( heldHere.length + badged.length && heldHere.length + badged.length === K.holdersOf( G, v.m ).length ) {
		sc.nodes.get( 'q' + v.m ).gemsOff = true;
	}
	for ( const id of mine ) {
		const i = actOf.get( id ), from = i !== undefined && actKey[ i ] ? actKey[ i ] : 'q' + v.m;
		const sure = !( presumed && presumed.who.has( id ) );
		sc.lines.set( 'sp' + id, { a: from, b: 'p' + id, u: -1, v: id, tie: { played: sure, presumed: sure ? 0 : 1, tier: m.tier, w: 0.35, show: !rec }, stands: 'tie', hue: sure ? ON_IT : 'pd', kin: K.shade( m, rec ? K.TRACK : K.STAGE ), board: K.boardNight( G, M( v.m ) ),
			w: lineWidth( { w: 0.35 } ), o: 0.9, role: 'spoke', c: id, quiet: true, delay: 120 } );
		addNode( sc, id, seatOf.get( id ), 'named', Object.assign( { delay: 180, act: i !== undefined ? acts[ i ].title : '' },
			playsAs( first( id ), rec ? ( track ? '' : K.playedOn( roles.get( id ) ) ) : roles.get( id ) || '', seatOf.get( id ), W, FONT.named ) ) );
	}
	if ( rec && !track ) {                                           // a record says more of what each plays than a tape does: as much of it as runs into nobody else's name
		const written = ( id ) => {
			const d = sc.nodes.get( 'p' + id ), deep = tx( 18 ) + ( d.inst ? tx( INST_LH ) : 0 );
			return nameBox( d, d.dx || 0, Math.max( wide( d.label || '', FONT.named ), d.inst ? wide( d.inst, FONT.inst ) : 0 ) / 2 + 3, d.below ? 14 : -14 - deep, d.below ? 14 + deep : -14 );
		};
		for ( const id of mine ) {
			for ( const role of [ K.playedOn( roles.get( id ) ).split( ';' )[ 0 ], '' ] ) {
				const b = written( id );
				if ( !mine.some( ( o ) => { const c = o === id ? null : written( o ); return !!c && b.x1 < c.x2 && b.x2 > c.x1 && b.y1 < c.y2 && b.y2 > c.y1; } ) ) {
					break;
				}
				Object.assign( sc.nodes.get( 'p' + id ), playsAs( first( id ), role, seatOf.get( id ), W, FONT.named ) );
			}
		}
	}
	for ( const id of mine ) {                                        // and their names, over or under them: no strand runs through one
		const d = sc.nodes.get( 'p' + id ), half = Math.max( wide( d.label || '', FONT.named ), d.inst ? wide( d.inst, FONT.inst ) : 0 ) / 2 + 3;
		const deep = tx( 18 ) + ( d.inst ? tx( INST_LH ) : 0 );
		// A name that would be written into one of the middle's (the venue's, the show's, an act's) is set out past its
		// end, on the picker's own side, as far as the frame lets it
		const boxAt = ( dx, below = d.below ) => nameBox( d, dx, half, below ? 14 : -14 - deep, below ? 14 + deep : -14 );
		const into = ( b ) => middle.filter( ( o ) => b.x1 < o.x2 + 10 && b.x2 > o.x1 - 10 && b.y1 < o.y2 + 3 && b.y2 > o.y1 - 3 );
		const past = ( hit ) => {                                     // out past the end of what it is in, on the picker's own side, inside the frame
			const want = d.x >= C.x ? Math.max( ...hit.map( ( o ) => o.x2 ) ) + 10 + half - d.x : Math.min( ...hit.map( ( o ) => o.x1 ) ) - 10 - half - d.x;
			return Math.round( Math.max( 4 + half - d.x, Math.min( W - 4 - half - d.x, want ) ) );
		};
		let left = into( boxAt( d.dx || 0 ) ).length;
		if ( left ) {
			// then on the mark's other side (over it, where it was under), where the frame has the room; the first
			// that is in nothing, else the one in the least
			const flipped = boxAt( d.dx || 0, !d.below ), room = flipped.y1 >= 2 && flipped.y2 <= H - 2;
			const tries = [ { below: d.below, dx: past( into( boxAt( d.dx || 0 ) ) ) } ].concat( !room ? [] : [ { below: !d.below, dx: d.dx || 0 } ],
				room && into( flipped ).length ? [ { below: !d.below, dx: past( into( flipped ) ) } ] : [] );
			for ( const t of tries ) {
				const n = into( boxAt( t.dx, t.below ) ).length;
				if ( n < left ) {
					left = n;
					d.dx = t.dx;
					d.below = t.below;
					if ( !n ) {
						break;
					}
				}
			}
		}
		marks.push( Object.assign( { k: 'p' + id }, boxAt( d.dx || 0 ) ) );
	}
	const spots = rec ? K.clearOf( lay.dots, marks, 9 ) : lay.dots;  // a record's others: no bead under a name
	ring.slice( mine.length ).forEach( ( id, k ) => {
		if ( spots[ k ] ) {
			addNode( sc, id, spots[ k ], 'dot', { r: 4, delay: 300 } );
		}
	} );
	// Lines between those of the show who have played together anywhere else: never anyone who wasn't on its stage.
	// Each thing two of them share besides this night is a strand of its own, a rainbow between them (Justin,
	// #connectome, 27 Nov 2026, 02:13Z: "still looks very bare ... Rainbow graphs between the existing pickers might
	// help?"): the freest where one line alone would lie, the rest beside it by turns (K.elsewhere, K.besides). A
	// spoke from a leader has the straight way (it says they are in the act): what the two share lies beside it.
	const drawn = new Set( [ ...mine, ...leaders ] );
	const posOf = ( id ) => seatOf.get( id ) || ( sc.nodes.get( 'p' + id ) ) || C;
	const keepOff = ( ...ends ) => marks.filter( ( b ) => !ends.includes( b.k ) );
	for ( const t of K.among( G, [ ...drawn ], false ) ) {
		const also = K.elsewhere( G, t.tie, v.m, most );
		if ( !also.length ) {
			continue;                                                 // this show is all they share
		}
		const pa = posOf( t.u ), pb = posOf( t.v ), boxes = keepOff( 'p' + t.u, 'p' + t.v );
		const spoke = ( x, y ) => leaders.has( x ) && actKey[ actOf.get( y ) ] === 'p' + x;
		let base = STRAIGHT, taken = false;
		if ( spoke( t.u, t.v ) || spoke( t.v, t.u ) ) {
			const who = leaders.has( t.u ) ? t.v : t.u, sp = sc.lines.get( 'sp' + who );
			if ( sp ) {
				// the spoke from their leader: the braid still, being in their act; pressed, it answers for all the two share, each
				// thing of which lies beside it in its own colour. It bends round the show's name where the straight way
				// runs through it
				base = spokeBow( pa, pb, boxes ).bow;
				Object.assign( sp, { tie: t.tie, quiet: false, u: t.u, v: t.v, role: 'shared', bow: base } );
				taken = true;
			}
		} else if ( seatOf.has( t.u ) && seatOf.has( t.v ) ) {
			base = K.arc( lay, pa, pb );
		}
		// where the way they'd bow has no room for them all, a lane further round what stands between them (K.clearLane)
		const lane = taken ? { base, steps: K.clearSteps( pa, pb, base, also.length, gap, boxes, { taken, W, H } ) } :
			K.clearLane( pa, pb, base, also.length, gap, boxes, { W, H } );
		lane.steps.forEach( ( k, i ) => {
			if ( k === null ) {
				return;
			}
			const x = also[ i ];
			sc.lines.set( 'ss' + lineKey( t.u, t.v ) + '.' + x.piece, { a: 'p' + t.u, b: 'p' + t.v, u: t.u, v: t.v, tie: t.tie, e: K.asRecord( G, x.e ), piece: x.piece,
				stands: 'piece', strand: true, role: 'shared', fine: true, w: strandWidth( x.e ), o: 0.85, bow: K.strandBow( pa, pb, lane.base, k, gap ),
				delay: 300 + i * 18 } );
		} );
	}
	// A stage that shares little besides this night: filled out to SHOW_LEAST lines with its pickers' own other shows
	// and records (K.fillFor), each a bead past its picker, away from the middle, where it lies clear (its tip and its
	// sheet say what it is);
	// never anyone who wasn't on the stage (Justin, #connectome, 27 Nov 2026, 02:13Z and 05:15Z)
	const said = [ ...sc.lines.values() ].filter( ( l ) => !l.quiet ).length;
	if ( said < SHOW_LEAST ) {
		const strung = new Set( [ ...sc.lines.values() ].filter( ( l ) => l.strand ).map( ( l ) => l.piece ) );
		const fill = K.fillFor( G, [ ...leaders, ...mine ], v.m, strung, SHOW_LEAST - said, narrowFrame ? 2 : 4 );
		const over = ( p, q ) => p.x1 < q.x2 && p.x2 > q.x1 && p.y1 < q.y2 && p.y2 > q.y1;
		const room = marks.slice();
		for ( const [ id, p ] of seatOf ) {                           // the ring's names, under their circles
			const half = wide( K.clip( first( id ), NAME_MOST ), FONT.named ) / 2 + 4;
			room.push( { x1: p.x - half, x2: p.x + half, y1: p.y + 8, y2: p.y + 42 } );
		}
		if ( carded ) {
			room.push( cardRoom( W ).box );
		}
		const many = new Map(), nth = new Map();
		fill.forEach( ( f ) => many.set( f.id, ( many.get( f.id ) || 0 ) + 1 ) );
		fill.forEach( ( f, i ) => {
			const p = posOf( f.id ), j = nth.get( f.id ) || 0, n = many.get( f.id );
			// out from the middle, past its picker; the act under the show has its own to either side, not down the column
			const column = stack && actKey[ 0 ] === 'p' + f.id, side = column ? Math.ceil( ( j % 2 ? n - 1 : n ) / 2 ) : n;
			const out = column ? ( j % 2 ? 0 : Math.PI ) : Math.atan2( p.y - C.y, p.x - C.x ), k = column ? Math.floor( j / 2 ) : j;
			nth.set( f.id, j + 1 );
			const R = narrowFrame ? 52 : 70;
			for ( const r of [ R, R + 34, R - 18 ] ) {
				for ( const s of [ 0, 1, -1, 2, -2, 3, -3 ] ) {
					const a = out + ( k - ( side - 1 ) / 2 ) * 0.42 + s * 0.26;
					const at = { x: Math.round( p.x + Math.cos( a ) * r ), y: Math.round( p.y + Math.sin( a ) * r ), below: true };
					const box = { x1: at.x - 10, x2: at.x + 10, y1: at.y - 10, y2: at.y + 10 };   // a bead: its tip says what and when
					if ( box.x1 < 4 || box.x2 > W - 4 || box.y1 < 4 || box.y2 > H - 4 || room.some( ( b ) => over( box, b ) ) ) {
						continue;
					}
					room.push( box );
					addPiece( sc, f.piece, at, 'dot', { r: narrowFrame ? 5 : 5.5, who: [ f.id ], delay: 380 + i * 30 } );
					sc.lines.set( 'sf' + f.id + '.' + f.piece, { a: 'p' + f.id, b: 'q' + f.piece, u: f.id, v: -1, stands: 'tie', role: 'spoke', quiet: true, fine: true,
						tie: { played: true, tier: G.music[ M( f.piece ).m ].tier, w: 0.3, show: M( f.piece ).kind === 'show' }, w: 1.1, o: 0.65, delay: 360 + i * 30 } );
					return;
				}
			}
		} );
	}
	sc.web = false;
	sc.head = [ h( 'span', { class: 'kind' }, glyphBox( nm.glyph ) ), nm.name + ( nm.sub ? ' · ' + nm.sub : '' ) ];
	if ( rec ) {
		sc.head.push( playButton( m, me.song ) );
		sc.sub = [ ( track ? 'A track on ' + nm.on : 'A record' + ( nm.sub ? ' · ' + nm.sub : '' ) ) + ' · ', h( 'b', null, K.plural( cast.length, 'picker' ) ), ' on it',
			ring.length > mine.length ? ` (${ mine.length } of them named)` : '', ', and what else they have played together' ];
		return sc;
	}
	const billed = acts.length ? acts.map( ( a ) => a.title || ( a.lead !== null ? first( a.lead ) : '' ) ).filter( Boolean ) : [];
	sc.sub = [ 'A show · ', h( 'b', null, K.plural( cast.length, 'picker' ) ), ' on its stage',
		billed.length ? [ ' · ', billed.join( ', then ' ) ] : '', ring.length > mine.length ? ` (${ mine.length } of them named)` : '',
		// who is there by the band's page alone, said where the count is (K.PRESUMED)
		presumed ? ` · ${ presumed.who.size } presumed, from ${ presumed.band }'s page: ${ K.presumedWhy( G, me.m, cast ) }` : '' ].flat();
	for ( const hd of badged ) {                                      // on stage, and holding one of its stones: the gem on their own mark
		const d = sc.nodes.get( 'p' + pickerOf( hd ) );
		if ( d ) {
			d.stone = hd;
			d.lit = d.lit || v.hold === hd.holder;
		}
	}
	return sc;
}

function pieceScene( v ) {
	if ( showView( v ) || recordView( v ) ) {
		return showScene( v );
	}
	const { W, H } = frame();
	const sc = newScene();
	const me = M( v.m ), nm = K.called( G, me );
	const L = K.leads( G, v.m, W > 700 && H > 520 ? 6 : ( W > 460 ? 5 : 4 ), v.hand || [], v.keep || [] );
	const carded = cardOn( v );
	const lay = ringFor( { W, H, named: L.named.length + ( carded ? 1 : 0 ), dots: L.rest.length }, carded );   // a show's card: its corner's place left empty
	if ( carded && lay.named.length ) {
		// and the ring set down clear below the card, as a picker's is (egoScene), so far as the frame has room under it:
		// a name and the line under it are written over a seat
		const corner = cardRoom( W ).box, top = Math.min( ...lay.named.map( ( p ) => p.y ) ), foot = Math.max( ...lay.named.map( ( p ) => p.y ) );
		const lower = Math.round( Math.max( 0, Math.min( corner.y2 + 24 + tx( 30 ) - top, H - 44 - tx( 30 ) - foot ) ) );
		if ( lower > 0 ) {
			[ lay.C, ...lay.named, ...lay.dots ].forEach( ( p ) => {
				p.y += lower;
			} );
			lay.dots = lay.dots.filter( ( p ) => p.y < H - 10 );
		}
	}
	const n = lay.named.length;
	const pan = slide( 'm' + v.m, lay.C );
	const { seats } = seatHome( sc, lay, lay.named, L.named.slice( 0, n ).map( ( x ) => 'm' + x.id ), ( is ) => wanted( is, pan ) );
	// Each piece's name and the line under it, as they will be written, so no bead is set down under them.
	const names = L.named.slice( 0, n ).map( ( x, i ) => pieceLabel( x.id, lay.named[ seats[ i ] ], W ) );
	const written = names.map( ( nm, i ) => {
		const pos = lay.named[ seats[ i ] ], half = wide( nm.label, FONT.piece ) / 2, under = nm.sub ? wide( nm.sub, FONT.sub ) / 2 : 0;
		const x1 = Math.min( nm.dx - half, nm.sdx - under ), x2 = Math.max( nm.dx + half + ( nm.play ? 40 : 0 ), nm.sdx + under );
		return nameBox( pos, ( x1 + x2 ) / 2, ( x2 - x1 ) / 2, pos.below ? 19 : -19 - tx( nm.sub ? 30 : 17 ), pos.below ? 19 + tx( nm.sub ? 31 : 17 ) : -19 );
	} );
	const spots = K.clearOf( lay.dots, written, 10 );
	const all = L.named.concat( L.rest ).slice( 0, n + spots.length );
	const { seats: beads } = seatHome( sc, lay, spots, all.slice( n ).map( ( x ) => 'm' + x.id ), ( is ) => wanted( is, pan ) );
	const own = pieceLabel( v.m, { x: lay.C.x, y: lay.C.y }, W, true );
	// A record or a show in the middle: the whole of it, from the top, by its name (wholePlay); a track, its own play
	const whole = MINI || me.kind === 'track' ? null : wholePlay( me.m );
	if ( whole ) {
		Object.assign( own, pieceLabel( v.m, { x: lay.C.x, y: lay.C.y }, W - 40, true ), { play: whole.to, playSay: whole.say } );
	}
	const watch = MINI || whole || own.play ? '' : videoOf( G.music[ me.m ] );   // or a video of it, where that is what there is
	if ( watch ) {
		Object.assign( own, pieceLabel( v.m, { x: lay.C.x, y: lay.C.y }, W - 40, true ), { watch } );
	}
	addPiece( sc, v.m, lay.C, 'subject', Object.assign( { below: true }, own ) );
	// The middle's name and the line under it (whose a cut is, its record's artist: Justin, #connectome, 15 Nov
	// 2026), as drawPiece sets them: no tag goes on them.
	const ownHalf = Math.max( wide( own.label, FONT.own ), own.sub ? wide( own.sub, FONT.sub ) : 0 ) / 2 + ( own.play || own.watch ? 40 : 0 ) + 8;
	const middle = { x1: lay.C.x - ownHalf, y1: lay.C.y + 26, x2: lay.C.x + ownHalf, y2: lay.C.y + 26 + tx( own.sub ? 38 : 24 ) };
	const tags = [];                                                 // the tags set down so far: none goes on a name, or on another
	all.forEach( ( x, i ) => {
		const named = i < n;
		const pos = named ? lay.named[ seats[ i ] ] : spots[ beads[ i - n ] ];
		const by = named && ( v.keep || [] ).includes( x.id );
		addPiece( sc, x.id, pos, named ? 'named' : 'dot', Object.assign( { who: x.via, r: Math.max( coarse ? 4.6 : 3.4, Math.min( 7, 2.6 + 1.1 * x.via.length ) ),
			delay: named ? 80 + i * 40 : 300 }, named ? names[ i ] : null ) );
		sc.lines.set( threadKey( v.m, x.id ), { a: 'q' + v.m, b: 'q' + x.id, px: v.m, py: x.id, who: x.via, stands: 'thread',
			w: Math.min( 5.5, 1.5 + 0.8 * x.via.length ), o: named ? ( by ? 1 : 0.9 ) : 0, quiet: !named, emph: by, delay: named ? 120 + i * 40 : 300 } );
		if ( named ) {
			// The picker, named on their line where the line has room clear of both circles. A phone's short lines
			// have none: there the tag sits against the piece, on the side the line comes in by.
			const extra = x.via.length > 1 ? ' +' + ( x.via.length - 1 ) : '', ew = wide( extra, FONT.sub );
			const full = 28 + wide( K.clip( first( x.via[ 0 ] ), NAME_MOST ), FONT.tag ) + ew;
			const most = Math.min( tx( 176 ), W * 0.42 );
			let at = K.tagAt( lay.C, pos, 24, 15, most, 23, [ middle ].concat( written, tags ), Math.min( full, most ) );
			if ( at.room < Math.min( full, most ) ) {
				// against the piece, on the side its name isn't; where that is on the middle's name or another's, out
				// beyond its own name; nowhere clear, where it was first put
				const x = pos.x + K.nudge( pos.x, Math.min( full, most ) / 2, 4, W - 4 ), half = Math.min( full, most ) / 2;
				const taken = [ middle ].concat( written, tags );
				const on = ( y ) => y < 14 || y > H - 14 || taken.some( ( o ) => x + half > o.x1 && x - half < o.x2 && y + 12 > o.y1 && y - 12 < o.y2 );
				const mine = written[ i ], y = pos.y + ( pos.below ? -32 : 32 );
				const past = pos.below ? mine.y2 + 15 : mine.y1 - 15;
				at = { x, y: !on( y ) ? y : ( !on( past ) ? past : y ), room: most };
			}
			const label = cut( first( x.via[ 0 ] ), FONT.tag, at.room - 28 - ew );
			const tagHalf = ( 28 + wide( label, FONT.tag ) + ew ) / 2;
			tags.push( { x1: at.x - tagHalf, y1: at.y - 12, x2: at.x + tagHalf, y2: at.y + 12 } );
			sc.pills.set( 'w' + threadKey( v.m, x.id ), { id: x.via[ 0 ], who: x.via, stands: 'picker', is: 'p' + x.via[ 0 ], tag: true, px: v.m, py: x.id,
				x: Math.round( at.x ), y: Math.round( at.y ), w: 28 + wide( label, FONT.tag ) + ew, label, extra, o: 1, delay: 160 + i * 40 } );
		}
	} );
	// The same web, of pieces: which of those round the middle have pickers on both.
	const kept = v.keep || [];
	const round = all.slice( 0, n ).map( ( x, i ) => ( { id: x.id, at: lay.named[ seats[ i ] ] } ) );
	round.forEach( ( x, i ) => round.slice( i + 1 ).forEach( ( y ) => {
		const who = K.between( G, x.id, y.id );
		if ( who.length ) {
			const bow = K.arc( lay, x.at, y.at );
			sc.lines.set( threadKey( x.id, y.id ), { a: 'q' + x.id, b: 'q' + y.id, px: x.id, py: y.id, who, stands: 'thread', role: 'web', quiet: true,
				w: Math.min( 5.5, 1.5 + 0.8 * who.length ), o: lay.web ? webShade( bow, kept.includes( x.id ) && kept.includes( y.id ) ) : 0, bow, delay: 300 } );
		}
	} ) );
	sc.web = lay.web;
	sc.leads = L;
	sc.tagged = [ ...new Set( L.named.flatMap( ( x ) => x.via ) ) ];
	const era = K.isEra( G.music[ me.m ] ), band = era ? K.bandPage( G, G.music[ me.m ].artist ) : null;
	const kind = me.kind === 'track' ? 'A track on ' + nm.on : era ? [ 'A lineup of ', band ? h( 'a', { href: '?' + new URLSearchParams( { band: band.name } ),
		onclick: ( ev ) => inApp( ev, () => go( { pg: band.name, band: true } ) ) }, band.name ) : G.music[ me.m ].artist, ', by its page: who you\'d expect, not who played' ] :
		( me.kind === 'show' ? 'A show' : 'A record' ) + ( nm.sub ? ' · ' + nm.sub : '' );
	sc.head = [ h( 'span', { class: 'kind' }, glyphBox( nm.glyph ) ), nm.name + ( me.kind === 'show' && nm.sub ? ' · ' + nm.sub : '' ), playButton( G.music[ me.m ], me.song ) ];
	sc.sub = [ ...[].concat( kind ), ' · ', h( 'b', null, K.plural( L.cast.length, era ? 'member' : 'picker' ) ), L.named.length ?
		' on it: each line is one of them, and where else they lead' : ' on it, and none of them on anything else the sources here know' ];
	return sc;
}

/* ------------------------------------------------------------------------------------------------------------
 * A band at an end of a way, whole (Justin, #connectome, 20 Dec 2026, 23:36Z: "rather than choosing a specific picker
 * _from_ the band, I'd rather see the whole band. So, the band's node as a sort of nucleas, with the members forking off
 * of it. If the band has itself has a connection (ie, via a show or record) show that boldest. And if they only
 * connections are through pickers, show all the pickers who have a connection. If it's just one connection, show it as
 * a fork. If the only connection is through the band and not the pickers, still show the pickers as spokes off the
 * band, wherever it appears"). The ways are K.bandWays'. Across the frame (top to bottom, upright) the band stands at
 * its end, its members on plain ink spokes: those with a way of their own as far along as their way is long, the rest
 * round the band on its outer side. The band's own way leaves the band itself, boldest, its first hop said by its own
 * show or record. Each picker stands once, at as many hops from the other end as they are, on the lane of the first
 * way to come by them, so ways that meet run on together and fork where they part. The other end is a picker, or a
 * band drawn the same way round. A band typed second is drawn on the right, as it was asked.
 * --------------------------------------------------------------------------------------------------------- */
function bandWayScene( v ) {
	// top to bottom where the reader asked for it (UP), or where the frame is a phone's, too narrow for a way across
	const { W, H } = frame(), sc = newScene(), up = ( UP && !MINI ) || ( W < 560 && H > W );
	const flip = !v.bands[ 0 ];                                      // the band on the right, as it was asked
	const bx = K.bandPage( G, flip ? v.bands[ 1 ] : v.bands[ 0 ] );
	const by = !flip && v.bands[ 1 ] ? K.bandPage( G, v.bands[ 1 ] ) : null;
	const tip = flip ? v.a : v.b;                                     // the other end, where it is a picker
	const end = by ? { band: by } : { id: tip }, r0 = K.bandWays( G, bx, end );
	const across = up ? W : H, along = up ? H : W;
	// (wd: how many times a screen's size the words are, in a picture or with the wheel out, as uprightWayAt has it:
	// the room between lanes, and what a name or a pill is cut to, grows with them)
	const wd = Math.max( 1, T / TEXT );
	// the room between two lanes: across, a name under each circle; upright, a name's width beside the next
	const gap = up ? Math.max( 56, Math.min( 110 * wd, ( across - 40 ) / Math.max( 1, r0.ways.length ) ) ) :
		Math.max( 52, Math.min( 92 * wd, ( across - 80 ) / Math.max( 3, r0.ways.length + 1 ) ) );
	const room = Math.max( 1, Math.floor( ( across - ( up ? 40 : 60 ) ) / gap ) );   // lanes the frame has room for
	// "↻ others" (Justin, #connectome, 21 Dec 2026, 15:09Z: "'others' doesn't seem to change the mainline connections,
	// only the rainbow hops"): where there are more ways than lanes, the rest come round a laneful a turn, the band's
	// own staying; then each way down by other pickers, as near (K.bandWays' turns); then, the ways all come round,
	// the next of those tied to both ends of each hop. Each count is the same whichever turn of the ways it is.
	const fixed = r0.ways[ 0 ] && r0.ways[ 0 ].from === 'band' ? 1 : 0, lanes = Math.max( 1, room - fixed ), rest0 = r0.ways.length - fixed;
	const wayTurns = rest0 > lanes ? Math.ceil( rest0 / lanes ) : 1, turns = wayTurns * r0.turns;
	const r = K.bandWays( G, bx, end, 9, Math.floor( turnNow / wayTurns ) % r0.turns ), rest = r.ways.slice( fixed );
	const ways = r.ways.slice( 0, fixed ).concat( fromSkip( rest, ( turnNow % wayTurns ) * lanes ).slice( 0, lanes ) ), unsaid = r.ways.length - ways.length;
	const laneOf = new Map();
	ways.forEach( ( w, i ) => {
		const lane = i % 2 ? -Math.ceil( i / 2 ) : i / 2;
		w.path.forEach( ( id ) => laneOf.has( id ) || laneOf.set( id, lane ) );
		w.lane = laneOf.get( w.path[ 0 ] );
	} );
	const mine = new Set( r.members ), theirs = by ? new Set( K.bandMembers( G, by ).map( ( mb ) => mb.id ) ) : new Set();
	const reached = new Set( ways.flatMap( ( w ) => w.path ) );
	const hopsOf = ( id ) => r.hops.get( id );
	const far = Math.max( 1, ...ways.map( ( w ) => ( w.from === 'band' ? hopsOf( w.path[ 0 ] ) + 1 : hopsOf( w.from ) + 1 ) ) );
	const fanX = r.members.filter( ( id ) => !reached.has( id ) ), fanY = by ? [ ...theirs ].filter( ( id ) => !reached.has( id ) ) : [];
	// how far in from its edge a band stands: its name under it whole, and its fan of members round its outer side with
	// their names beside them (upright, the fan is over it and the names under each)
	const fanR = ( n ) => ( n ? ( up ? Math.max( 64, Math.min( 96, n * 15 ) ) : Math.max( 84, Math.min( 150, n * 22 ) ) ) : 0 );
	// (upright: a band at the bottom has its name under it, and its fan either side of that)
	// (and a band upright at the bottom has its name under its fan: nucleus, nameY. Room for that, and no more: a hop
	// made shorter for it had no room for what it says)
	const inset = ( bd, fan, bottom ) => ( up ? ( fan.length ? ( bottom ? Math.max( fanR( fan.length ) + 76, fanR( fan.length ) + 22 + tx( 18 ) + down( 17 ) ) :
		fanR( fan.length ) + 28 ) : 40 + ( bottom ? 36 : 0 ) ) :
		Math.max( 76, wide( K.clip( bd.name, 30 ), FONT.subject ) / 2 + 12,
			fan.length ? fanR( fan.length ) + Math.min( 124, Math.max( ...fan.map( ( id ) => wide( cut( first( id ), FONT.named, 120 ), FONT.named ) ) ) + 18 ) : 0 ) );
	const tipIn = up ? ( flip ? 34 : 60 ) : Math.min( 150, wide( K.clip( first( tip ), NAME_MOST ), FONT.subject ) / 2 + 30 );
	const outX = inset( bx, fanX, flip ), outY = by ? inset( by, fanY, !flip ) : tipIn;
	const lo = by ? -1 : 0;                                          // the other end's band, a hop past its members
	// a band's own hop is longer than a picker's, so what it stands on can be said on it
	const ownX = r.ways.some( ( w ) => w.from === 'band' ) ? 1.7 : 1;
	const ownY = by && ways.some( ( w ) => !theirs.has( w.path[ w.path.length - 1 ] ) ) ? 1.7 : 1;
	const span = ( k ) => {                                          // how far along from the band, in hops, its own longer
		let s = 0;
		for ( let j = far; j > k; j-- ) {
			s += j === far ? ownX : ( j === 0 && by ? ownY : 1 );
		}
		return s;
	};
	// along the frame: the band at its end (the left, or the top), the other end at the far one; flipped, the other way round
	const pos = ( k, lane ) => {
		const [ s, e ] = up ? [ 20 + ( flip ? outY : outX ), along - 16 - ( flip ? outX : outY ) ] : [ flip ? outY : outX, along - ( flip ? outX : outY ) ];
		const f = span( k ) / span( lo ), a = Math.round( flip ? e - f * ( e - s ) : s + f * ( e - s ) ), c = Math.round( across / 2 + lane * gap );
		return up ? { x: c, y: a } : { x: a, y: c };
	};
	// the frame's own edges, and the stage's buttons over it: no pill is said across them
	const taken = [ { x1: -9999, x2: 4, y1: -9999, y2: 9999 }, { x1: W - 4, x2: 9999, y1: -9999, y2: 9999 }, { x1: -9999, x2: 9999, y1: -9999, y2: 4 },
		{ x1: -9999, x2: 9999, y1: H - 4, y2: 9999 }, ...buttonsOver() ];
	const keep = ( p, R, label, font ) => {
		const w = label ? wide( label, font ) / 2 + 3 : 0;
		taken.push( { x1: p.x - R - 4, x2: p.x + R + 4, y1: p.y - R - 4, y2: p.y + R + 4 } );
		if ( label ) {
			taken.push( { x1: p.x - w, x2: p.x + w, y1: p.y + R + 2, y2: p.y + R + 6 + tx( 18 ) } );
		}
	};
	// the bands, each with its members round it on spokes: those on no way round its outer side
	const nucleus = ( key, bd, at, fan, outward ) => {
		const n = fan.length, R = fanR( n );
		// round the band, on the side away from the way, each name further out still: beside it; upright, over it, or
		// under it with the names out to the sides
		const degs = fan.map( ( id, i ) => ( !up ? ( n === 1 ? 0 : -72 + ( 144 * i ) / ( n - 1 ) ) : ( outward < 0 ? ( n === 1 ? -90 : -168 + ( 156 * i ) / ( n - 1 ) ) :
			( n === 1 ? 40 : ( i < n / 2 ? 168 - ( 58 * i ) / Math.max( 1, Math.ceil( n / 2 ) - 1 ) : 12 + ( 58 * ( n - 1 - i ) ) / Math.max( 1, Math.floor( n / 2 ) - 1 ) ) ) ) ) );
		// Upright at the bottom, its name goes under the fan: under the band, it stood among its members' names
		// (Justin, #connectome, 21 Dec 2026, 15:09Z: "putting the band on the bottom causes a bit of a cluster of
		// overlaid names"). nameY: its baseline, under the band; the drawing's own where it isn't set.
		const deep = up && outward > 0 && n ? Math.max( ...degs.map( ( deg ) => Math.sin( ( deg * Math.PI ) / 180 ) * R ) ) : 0;
		const nameY = deep ? Math.round( Math.max( 46, deep + 22 + tx( 12 ) ) + down( 17 ) ) : undefined;
		sc.nodes.set( key, Object.assign( { stands: 'band', is: key, x: at.x, y: at.y, kind: 'band', o: 1, title: bd.name, span: '', count: K.bandMembers( G, bd ).length,
			eras: bd.eras.length }, nameY !== undefined ? { nameY } : null ) );
		taken.push( { x1: at.x - 34, x2: at.x + 34, y1: at.y - 34, y2: at.y + 34 } );
		const tw = wide( K.clip( bd.name, 30 ), FONT.subject ) / 2 + 4, ny = nameY !== undefined ? nameY - down( 17 ) - 16 : 30;
		taken.push( { x1: at.x - tw, x2: at.x + tw, y1: at.y + ny, y2: at.y + ny + 4 + tx( 19 ) } );
		fan.forEach( ( id, i ) => {
			const deg = degs[ i ], rad = ( deg * Math.PI ) / 180;
			const dx = up ? Math.cos( rad ) * R : outward * Math.cos( rad ) * R, dy = Math.sin( rad ) * R;
			const p = { x: Math.round( at.x + dx ), y: Math.round( at.y + dy ) };
			const side = up ? ( dx < -R * 0.25 ? 'left' : ( dx > R * 0.25 ? 'right' : null ) ) : ( outward < 0 ? 'left' : 'right' );
			// (a name beside its circle is cut to the room left to the frame's edge: whole, it ran off the frame)
			const label = cut( first( id ), FONT.named, up ? Math.max( 60, ( side === 'left' ? p.x : W - p.x ) - 24 ) :
				Math.max( 48, Math.min( 120, ( side === 'left' ? p.x : W - p.x ) - R_OF( id ) - 22 ) ) );
			addNode( sc, id, p, 'named', Object.assign( { label, delay: 160 }, side ? { side } : { below: false } ) );
			const w = wide( label, FONT.named ), r0 = R_OF( id );
			taken.push( { x1: p.x - r0 - 4, x2: p.x + r0 + 4, y1: p.y - r0 - 4, y2: p.y + r0 + 4 },
				side === 'left' ? { x1: p.x - r0 - 14 - w, x2: p.x - r0, y1: p.y - 10, y2: p.y + 10 } : side === 'right' ? { x1: p.x + r0, x2: p.x + r0 + 14 + w, y1: p.y - 10, y2: p.y + 10 } :
					{ x1: p.x - w / 2, x2: p.x + w / 2, y1: p.y - r0 - 6 - tx( 18 ), y2: p.y - r0 } );
		} );
		return fan;
	};
	const spoke = ( key, id, bd, prefix ) => sc.lines.set( prefix + id, { a: key, b: 'p' + id, u: -1, v: id, tie: { played: false, tier: 0, w: 0.5, eras: [ bd.name ] },
		stands: 'tie', hue: 'mb', w: lineWidth( { w: 0.5 } ), o: 0.95, role: 'spoke', c: id, delay: 120 } );
	const X = pos( far, 0 );
	nucleus( 'band', bx, X, fanX, flip ? 1 : -1 ).forEach( ( id ) => spoke( 'band', id, bx, 'sp' ) );
	const Y = by ? pos( -1, 0 ) : null;
	if ( by ) {
		nucleus( 'band2', by, Y, fanY, flip ? -1 : 1 ).forEach( ( id ) => spoke( 'band2', id, by, 'sq' ) );
	}
	// everyone on a way, once: at their hops, on their lane, each named under their circle as wide as the room to the
	// next picker at their height and to the frame's edge allow. The room was a lane's width whatever stood beside it, so
	// on a way alone down a picture's middle, its words twice a screen's, every name was cut to four letters and a "…"
	// (Justin, #connectome, 21 Dec 2026, 04:25Z: "All the middle words - pickers and shows - are heavily truncated, even
	// though there's plenty of room. How come?").
	const at = new Map();
	for ( const id of reached ) {
		at.set( id, pos( hopsOf( id ), laneOf.get( id ) ) );
	}
	const nameRoom = ( id ) => {
		const p = at.get( id );
		let room = 2 * Math.min( p.x, W - p.x ) - 24;
		for ( const [ o, q ] of at ) {
			if ( o !== id && Math.abs( q.y - p.y ) < 2 * tx( 22 ) ) {
				room = Math.min( room, Math.abs( q.x - p.x ) * 0.95 );
			}
		}
		// (across, a name keeps under the pills either side of it, as it did: a lane's height twice, at the most)
		return Math.max( 48, Math.min( up ? 230 * wd : Math.min( 150 * wd, gap * 2 ), room ) );
	};
	for ( const id of reached ) {
		const p = at.get( id ), end = !by && id === tip;
		const label = end ? K.clip( first( id ), NAME_MOST ) : cut( first( id ), FONT.named, nameRoom( id ) );
		addNode( sc, id, p, end ? 'subject' : 'named', Object.assign( { label, below: true, delay: end ? 0 : 200 }, end ? { rabbit: true } : null ) );
		keep( p, end ? 22 : R_OF( id ), label, end ? FONT.subject : FONT.named );
	}
	// the lines: spokes to members on a way; the band's own way boldest; every hop as its tie
	const ownTie = ( bd, own, c ) => {
		// the tie of the one of the band who is on its own music with c most, kept to that music alone
		const set = new Set( own ), best = K.bandMembers( G, bd ).map( ( mb ) => mb.id ).map( ( id ) => ( { id, t: G.adj[ id ] && G.adj[ id ].get( c ) } ) )
			.filter( ( x ) => x.t && x.t.ev.some( ( e ) => set.has( e.m ) ) ).sort( ( p, q ) => q.t.ev.filter( ( e ) => set.has( e.m ) ).length - p.t.ev.filter( ( e ) => set.has( e.m ) ).length )[ 0 ];
		if ( !best ) {
			return null;
		}
		// the band itself was there, billed: whoever of it its page only presumes on it, the band played it, and c with it
		const ev = best.t.ev.filter( ( e ) => set.has( e.m ) ).map( ( e ) => Object.assign( {}, e, { how: Math.max( e.how, G.music[ e.m ].kind === 'show' ? K.STAGE : K.RECORD ) } ) );
		return { u: best.id, tie: K.summarize( best.id, c, ev, G.music ) };
	};
	const said = [];                                                 // the hops to say, the boldest first
	const twos = [];                                                 // the hops between two pickers, in the order drawn: each one's rainbow
	const yOwn = by ? K.bandOwn( G, by ) : [];
	ways.forEach( ( w, i ) => {
		const p = w.path;
		if ( w.from === 'band' ) {
			const o = ownTie( bx, r.own, p[ 0 ] ), tie = o ? o.tie : { played: true, tier: 1, w: 1, ev: [] };
			sc.lines.set( 'own' + p[ 0 ], { a: 'band', b: 'p' + p[ 0 ], u: o ? o.u : -1, v: p[ 0 ], tie, stands: 'tie', w: lineWidth( tie ) + 2.5, o: 1, delay: 140 } );
			if ( o ) {
				said.push( { A: X, B: at.get( p[ 0 ] ), u: o.u, v: p[ 0 ], tie: o.tie, first: true } );
			}
		} else if ( !sc.lines.has( 'sp' + w.from ) ) {
			spoke( 'band', w.from, bx, 'sp' );
		}
		p.slice( 1 ).forEach( ( id, k ) => {
			const u = p[ k ], key = lineKey( u, id ), tie = G.adj[ u ].get( id );
			if ( !sc.lines.has( key ) ) {
				addLine( sc, u, id, tie, { delay: 220 + 40 * i } );
				said.push( { A: at.get( u ), B: at.get( id ), u, v: id, tie, first: i === 0 } );
				twos.push( { u, v: id } );
			}
		} );
		const last = p[ p.length - 1 ];
		if ( by && !sc.lines.has( 'sq' + last ) && !sc.lines.has( 'own2' + last ) ) {
			if ( theirs.has( last ) ) {
				spoke( 'band2', last, by, 'sq' );
			} else {
				const o = ownTie( by, yOwn, last ), tie = o ? o.tie : { played: true, tier: 1, w: 1, ev: [] };
				sc.lines.set( 'own2' + last, { a: 'band2', b: 'p' + last, u: o ? o.u : -1, v: last, tie, stands: 'tie', w: lineWidth( tie ) + 2.5, o: 1, delay: 140 } );
				if ( o ) {
					said.push( { A: Y, B: at.get( last ), u: o.u, v: last, tie: o.tie, first: true } );
				}
			}
		}
	} );
	// what each hop is, said on it where there's room: the band's own and the first way's first. Down the frame, a lane's
	// width and a half (as wide as its words are big), and no nearer the next lane's line than that, so each hop's
	// rainbows still have their room beside it
	const laneXs = [ ...new Set( [ ...at.values() ].map( ( q ) => q.x ) ) ];
	said.sort( ( p, q ) => ( q.first ? 1 : 0 ) - ( p.first ? 1 : 0 ) ).forEach( ( s, i ) => {
		const len = Math.hypot( s.B.x - s.A.x, s.B.y - s.A.y );
		const next = Math.min( Infinity, ...laneXs.filter( ( x ) => Math.abs( x - s.A.x ) >= 4 ).map( ( x ) => Math.abs( x - s.A.x ) ) );
		const roomy = up && Math.abs( s.B.x - s.A.x ) < 4 ? Math.min( W - 24, 2 * Math.min( s.A.x, W - s.A.x ) - 24, gap * 1.6, next * 1.6 ) : len - 40;
		if ( roomy > 40 ) {
			sayHop( sc, { A: s.A, B: s.B, taken }, 0, 0, 1, s.u, s.v, s.tie, roomy, { delay: 260 + 30 * i, o: s.first ? 1 : 0.9 } );
		}
	} );
	// and over each two hops of a way, those tied to both their ends: a way by another picker between, leaping the one
	// drawn there (Justin, #connectome, 21 Dec 2026, 04:25Z, of Uncle John's Band to Jerry Garcia: "I'm a little
	// surprised there aren't any two-hops on the left side, for example from Cory to The Dawg"). Asked after the hops'
	// own, so each goes to the side those leave it, and no one who has a place over a hop is drawn again.
	const leaps = [], leapt = new Set();
	ways.forEach( ( w ) => w.path.slice( 2 ).forEach( ( id, k ) => {
		const u = w.path[ k ], key = lineKey( u, id );
		if ( !leapt.has( key ) ) {
			leapt.add( key );
			leaps.push( { u, v: id } );
		}
	} ) );
	// each hop's rainbow, as a far pair's way has them; another turn begins each further into its list
	const inSight = new Set( [ ...r.members, ...theirs, ...reached ] ), drawn = runsOf( sc, at );
	const lens = ( scene, into, skips ) => bandLenses( scene, twos.concat( leaps ), at, into, drawn, W, H, inSight, skips );
	const got = HOPS && W >= 560 && twos.length ? lens( sc, taken, turnSkips( ( skips ) => lens( newScene(), taken.slice(), skips ).per, Math.floor( turnNow / turns ) ) ) : { round: 0, per: [] };
	const bandLink = ( bd ) => h( 'a', { class: 'who', href: linkTo( { pg: bd.name, band: true } ), title: 'Go to ' + bd.name,
		onclick: ( ev ) => inApp( ev, () => go( { pg: bd.name, band: true } ) ) }, bd.name );
	const ends = [ bandLink( bx ), by ? bandLink( by ) : nameLink( tip ) ];
	sc.upright = up;
	sc.head = ( flip ? [ ends[ 1 ], ' and ', ends[ 0 ] ] : [ ends[ 0 ], ' and ', ends[ 1 ] ] ).concat(
		othersButton( v.a, v.b, undefined, got.per, turns, 0, ( turn ) => ( { a: v.a, b: v.b, bands: v.bands, turn } ) ) || [] );
	const own = ways.find( ( w ) => w.from === 'band' ), theirOwn = ways.filter( ( w ) => w.from !== 'band' ).length;
	const putOf = ( list ) => list.reduce( ( n, x ) => n + ( x.put || 0 ), 0 );
	const hopPut = putOf( got.per.slice( 0, twos.length ) ), leapPut = putOf( got.per.slice( twos.length ) );
	const ownEv = own ? sc.lines.get( 'own' + own.path[ 0 ] ).tie.ev[ 0 ] : null, ownSays = ownEv ? G.music[ ownEv.m ].kind : '';
	sc.sub = [ h( 'b', null, K.plural( r.members.length, 'member' ) ), ' by its page' + ( by ? ' (' + bx.name + ')' : '' ),
		...( own ? [ ' · ', h( 'b', null, 'the band’s own ' + ( ownSays === 'show' ? 'show' : 'music' ) + ' with ' + first( own.path[ 0 ] ) ), ', boldest' ] : [] ),
		' · ', theirOwn ? K.plural( theirOwn, 'member' ) + ' with a way of their own' : 'no member with a way of their own',
		...( unsaid > 0 ? [ ` · ${ unsaid } more not drawn, for room` ] : [] ),
		...( hopPut ? [ ' · over its hops, ', h( 'b', null, K.plural( hopPut, 'picker' ) ), ' tied to both ends of one' ] : [] ),
		...( leapPut ? [ hopPut ? ', ' : ' · ', h( 'b', null, K.plural( leapPut, 'picker' ) ), ' to both ends of two' ] : [] ) ];
	return sc;
}

/**
 * A scene's lines as straight runs from end to end, [ p, q, u, v ]; a bowed one (a rainbow's leg) as two runs through
 * its bow. `role`: only the lines of that role. An end that is not one of the scene's nodes stands where `at` says
 * (picker -> where they stand).
 */
function runsOf( sc, at, role ) {
	const out = [], where = ( key, id ) => sc.nodes.get( key ) || at.get( id );
	for ( const ln of sc.lines.values() ) {
		const p = where( ln.a, ln.u ), q = where( ln.b, ln.v );
		if ( p && q && ( !role || ln.role === role ) ) {
			if ( ln.bow ) {
				const m = { x: ( p.x + q.x ) / 2 + ln.bow.x, y: ( p.y + q.y ) / 2 + ln.bow.y };
				out.push( [ p, m, ln.u, ln.v ], [ m, q, ln.u, ln.v ] );
			} else {
				out.push( [ p, q, ln.u, ln.v ] );
			}
		}
	}
	return out;
}

/**
 * The rainbows of a band's way (bandWayScene): for each hop between two pickers, those tied to both its ends, as a far
 * pair's lit way has them (hopLenses; Justin, #connectome, 21 Dec 2026, 02:01Z: "when looking at a connection from a
 * band to a picker, 'a rainbow over each hop' doesn't seem to work"). A band's ways fork and meet, so no hop has a side
 * of the frame to itself: each rainbow goes on the side of its hop with the more room, as far off it as is clear of
 * every line, circle, name and pill drawn already (`taken`, and the scene's lines), the first ways' hops first. A hop
 * more down the frame than across it has its names beside the beads (sideLens). hops: [{ u, v }]; at: picker -> where
 * they stand; drawn: the way's own lines (runsOf); inSight: who is drawn, and so in no rainbow; skips: how far into each
 * hop's list this turn begins. Returns { round, per }, as hopLenses does. (The turns before this one are drawn out of
 * sight, each on a scene of its own: so the way's lines come as `drawn`, and only the rainbows' legs from `sc`.)
 */
function bandLenses( sc, hops, at, taken, drawn, W, H, inSight, skips = [] ) {
	const big = roomy( W, H ), most = Math.round( 10 * big ), used = new Set(), per = [];
	let runs = drawn;
	const near = ( pt, [ p, q ] ) => {
		const dx = q.x - p.x, dy = q.y - p.y, l2 = dx * dx + dy * dy || 1, s = Math.max( 0, Math.min( 1, ( ( pt.x - p.x ) * dx + ( pt.y - p.y ) * dy ) / l2 ) );
		return Math.hypot( pt.x - p.x - s * dx, pt.y - p.y - s * dy );
	};
	// where off the hop from A to B, on the left of that way, a rainbow may stand: from its first arc (`h0`) out to
	// `room`, clear of the frame's edges, of what is set down, and of every line but the hop's own. Over a hop across the
	// frame the first arc is a row off it (hopLens); beside a hop down it, the first clear of what the hop says on it,
	// which is as wide as a pill (sideLens). { h0, room }; room 0 for none.
	const clearTo = ( A, B, u, v, upTo, steep ) => {
		const ok = ( pt ) => pt.x > 8 && pt.x < W - 8 && pt.y > 8 && pt.y < H - 8 &&
			!taken.some( ( b ) => pt.x > b.x1 - 4 && pt.x < b.x2 + 4 && pt.y > b.y1 - 4 && pt.y < b.y2 + 4 ) &&
			!runs.some( ( rn ) => !( ( rn[ 2 ] === u && rn[ 3 ] === v ) || ( rn[ 2 ] === v && rn[ 3 ] === u ) ) && near( pt, rn ) < 9 );
		const clear = ( hh ) => [ 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8 ].every( ( t ) => ok( K.onArc( A, B, hh, t ) ) );
		let h0 = 30;
		while ( steep && h0 <= upTo && !clear( h0 ) ) {
			h0 += 8;
		}
		let best = 0;
		for ( let room = h0; room <= upTo; room += 8 ) {
			if ( ![ h0, ( h0 + room ) / 2, room ].every( clear ) ) {
				break;
			}
			best = room;
		}
		return { h0, room: best };
	};
	hops.forEach( ( hp, k ) => {
		const P = at.get( hp.u ), Q = at.get( hp.v ), len = P && Q ? Math.hypot( Q.x - P.x, Q.y - P.y ) : 0;
		// (a hop down the frame has its names beside it, not over it: a shorter one has room for a bead or two)
		const list = len >= ( P && Q && Math.abs( Q.x - P.x ) / len < 0.64 ? 80 : 150 ) ? K.mutuals( G, hp.u, hp.v ).filter( ( m ) => !inSight.has( m.id ) && !used.has( m.id ) ) : [];
		if ( !list.length ) {
			per.push( { put: 0, of: list.length } );
			return;
		}
		runs = drawn.concat( runsOf( sc, at, 'leg' ) );               // and the rainbows' legs set down already
		const steep = Math.abs( Q.x - P.x ) / len < 0.64, upTo = 250 * big;
		// the side with the more room: the left of the way from u to v, or of the way back
		const sides = [ { A: P, B: Q, u: hp.u, v: hp.v }, { A: Q, B: P, u: hp.v, v: hp.u } ].map( ( s ) => Object.assign( s, clearTo( s.A, s.B, hp.u, hp.v, upTo, steep ) ) );
		const s = sides[ 1 ].room - sides[ 1 ].h0 > sides[ 0 ].room - sides[ 0 ].h0 ? sides[ 1 ] : sides[ 0 ];
		if ( s.room < 30 ) {
			per.push( { put: 0, of: list.length } );
			return;
		}
		// (each tie the right way round: to the hop's end the rainbow is read from, and to the other)
		const mine = K.mutuals( G, s.u, s.v ).filter( ( m ) => list.some( ( x ) => x.id === m.id ) );
		if ( steep ) {
			per.push( { put: sideLens( sc, s.A, s.B, s.u, s.v, mine, s.h0 - 18, s.room + 110, most, used, 420 + k * 40, taken, skips[ k ] || 0, crewsOf( [ s.u, s.v ], [ mine ], used )[ 0 ] ), of: list.length } );
		} else {
			const n = { x: ( s.B.y - s.A.y ) / len, y: -( s.B.x - s.A.x ) / len };      // which way off the hop the rainbow stands
			const lay = { A: s.A, B: s.B, strands: [ { h: 0, marks: [] } ], taken, used, rooms: [ s.room ], under: n.y > 0.3 };
			per.push( ...hopLenses( sc, lay, [ s.u, s.v ], [ mine ], W, H, 0, 0, [ skips[ k ] || 0 ] ).per.map( ( x ) => Object.assign( x, { of: list.length } ) ) );
		}
	} );
	return { round: used.size, per };
}

/* ------------------------------------------------------------------------------------------------------------
 * Two pieces of music, and what is between them (Justin, #connectome, 11 Dec 2026, 00:24Z: "if I click a line between
 * two records, I'd like to get a relationship graph of those records, rather than just getting centered on the picker
 * who was selected to represent that connection"). A line between two pieces stands for the pickers on both, and a
 * click on it went to the first of them (K.between's order), whom the reader had not asked for. Now it opens the two:
 * { m, mb }, at ?m=<key>&m2=<key> (s and s2: the song, where one is a track).
 *
 * Inside out, as a piece's own graph is: the music is the marks and the pickers are the lines. The two stand at the
 * ends. Each picker on both is a line of their own from the one to the other, with their name on it; where there
 * are more than the frame has rows for, the rest are thin lines, and each still says who. Then the ways across by a
 * third piece (K.thirds): a record or a show with a picker of the one and a picker of the other on it, on an arc of
 * its own, each leg named for who is on both of its ends where a name finds room. "↻ others" brings round the next
 * of those, as it does between two pickers. Left to right the arcs all stand over the straight line, since the two
 * are named under their marks and an arc under the line would run through the names; top to bottom they stand either
 * side, the first of the two named over its mark and the second under.
 *
 * A line here between the two is a picker, and goes to them as it always did. Any other line between two pieces, here
 * or round a piece in the middle, opens its own two (aPickerBetween); the name on a line is still that picker.
 * --------------------------------------------------------------------------------------------------------- */
const TWO_MOST = 10;             // third pieces drawn in one turn, at the most
function twoScene( v ) {
	const { W, H } = frame(), sc = newScene();
	const up = UP && !MINI, x = v.m, y = v.mb;
	const both = K.between( G, x, y ), all = K.thirds( G, x, y );
	const markOf = ( id, end ) => ( sleeveOn( G.music[ M( id ).m ] ) ? ( end ? 32 : 19 ) : ( end ? 24 : 15 ) );   // as drawPiece draws them
	const under = ( R, sub, end ) => R + 17 + down( end ? 17 : 13 ) + ( sub ? tx( 14 ) : 0 ) + 8;                // how far a name under a mark reaches
	const Rx = markOf( x, true ), Ry = markOf( y, true );
	const foot = coarse || W < 560 ? 62 : 32;                        // the key's button and the code, in the frame's lower corners: a finger's are bigger
	let A, B;
	if ( up ) {
		A = { x: Math.round( W / 2 ), y: Rx + 20 + tx( 30 ), below: false };
		B = { x: Math.round( W / 2 ), y: H - under( Ry, true, true ) - foot, below: true };
	} else {
		const inset = Math.round( Math.max( 62, Math.min( W * 0.14, 170 ) ) );
		const cy = Math.round( Math.max( H / 2, H - under( Math.max( Rx, Ry ), true, true ) - foot ) );   // low in the frame, the arcs over it
		A = { x: inset, y: cy, below: true };
		B = { x: W - inset, y: cy, below: true };
	}
	const span = Math.hypot( B.x - A.x, B.y - A.y );
	const taken = [];                                                // what is set down: no name on a line goes on any of it
	const free = ( box ) => box.x1 >= 2 && box.x2 <= W - 2 && !taken.some( ( q ) => box.x1 < q.x2 && box.x2 > q.x1 && box.y1 < q.y2 && box.y2 > q.y1 );

	// The two ends, each named in its own half of the frame (left to right), or over and under (top to bottom).
	const endOf = ( id, at, lo, hi, R ) => {
		const pc = M( id ), c = K.called( G, pc ), play = pc.kind !== 'record' ? K.playOf( G, G.music[ pc.m ], pc.song ) : '';
		const name = fitName( K.clip( c.name, 24 ), at.x, lo, hi - ( play ? 40 : 0 ), FONT.own );
		const sub = c.sub ? fitName( K.clip( c.sub, 24 ), at.x, lo, hi, FONT.sub ) : null;
		// its mark, and its name: nothing on a line is set down on either
		const nw = wide( name.label, FONT.own ) / 2, sw = sub ? wide( sub.label, FONT.sub ) / 2 : 0;
		const x1 = Math.min( at.x + name.dx - nw, sub ? at.x + sub.dx - sw : Infinity ) - 4, x2 = Math.max( at.x + name.dx + nw + ( play ? 42 : 0 ), sub ? at.x + sub.dx + sw : -Infinity ) + 4;
		taken.push( { x1: at.x - R - 8, x2: at.x + R + 8, y1: at.y - R - 8, y2: at.y + R + 8 },
			at.below ? { x1, x2, y1: at.y + R + 4, y2: at.y + under( R, !!sub, true ) } : { x1, x2, y1: at.y - R - 12 - tx( 30 ), y2: at.y - R - 2 } );
		addPiece( sc, id, at, 'subject', { below: at.below, who: both, label: name.label, dx: name.dx, sub: sub ? sub.label : '', sdx: sub ? sub.dx : 0, play } );
	};
	endOf( x, A, 6, up ? W - 6 : W / 2 - 8, Rx );
	endOf( y, B, up ? 6 : W / 2 + 8, W - 6, Ry );

	// Where each strand stands: the first on the straight line, the rest outward from it, over it only (left to right)
	// or to the side less taken (top to bottom). `over` and `under`: how far what is on the strand reaches from its arc
	// at the middle, away from the line and toward it. null: no room.
	const room = up ? [ W / 2 - 6, W / 2 - 6 ] : [ A.y - 12, 0 ];
	const seatIn = ( edge, over, toward ) => {
		if ( edge.first ) {
			edge.first = false;
			edge[ 0 ] = over;
			edge[ 1 ] = up ? toward : 0;
			return over <= room[ 0 ] ? 0 : null;
		}
		for ( const side of ( up ? ( edge[ 0 ] <= edge[ 1 ] ? [ 0, 1 ] : [ 1, 0 ] ) : [ 0 ] ) ) {
			if ( edge[ side ] + toward + over <= room[ side ] ) {
				const at = edge[ side ] + toward;
				edge[ side ] = at + over;
				return side ? -at : at;
			}
		}
		return null;
	};
	const edge = Object.assign( [ 0, 0 ], { first: true } );
	const mid = ( hh, t ) => K.onArc( A, B, hh, t === undefined ? 0.5 : t );
	const tagOf = ( who, most ) => {
		const extra = who.length > 1 ? ' +' + ( who.length - 1 ) : '', ew = wide( extra, FONT.sub );
		const label = cut( first( who[ 0 ] ), FONT.tag, most - 28 - ew );
		return { label, extra, w: 28 + wide( label, FONT.tag ) + ew };
	};
	const putTag = ( key, who, px, py, at, tg, delay ) => {
		const box = { x1: at.x - tg.w / 2 - 3, y1: at.y - 13, x2: at.x + tg.w / 2 + 3, y2: at.y + 13 };
		if ( !free( box ) ) {
			return false;
		}
		taken.push( box );
		sc.pills.set( 'w' + key, { id: who[ 0 ], who, stands: 'picker', is: 'p' + who[ 0 ], tag: true, px, py, x: Math.round( at.x ), y: Math.round( at.y ),
			w: tg.w, label: tg.label, extra: tg.extra, o: 1, delay } );
		return true;
	};

	// What a third piece takes: its mark and its name under it.
	const zName = ( id ) => {
		const pc = M( id ), c = K.called( G, pc ), play = pc.kind !== 'record' ? K.playOf( G, G.music[ pc.m ], pc.song ) : '';
		const most = up ? ( W < 560 ? 96 : 150 ) : Math.min( 220, span - 40 );
		const label = cut( K.clip( c.name, 24 ), FONT.piece, most - ( play ? 40 : 0 ) ), sub = c.sub ? cut( K.clip( c.sub, 24 ), FONT.sub, most ) : '';
		const R = markOf( id, false ), lw = wide( label, FONT.piece ), sw = sub ? wide( sub, FONT.sub ) : 0, wideAs = Math.max( lw + ( play ? 80 : 0 ), sw );
		return { label, dx: 0, sub, sdx: 0, play, R, lw, sw, wideAs, over: up ? Math.max( R + 10, wideAs / 2 ) + 7 : R + 18, toward: up ? Math.max( R + 10, wideAs / 2 ) + 7 : under( R, !!sub, false ) };
	};
	const zReach = all.length ? zName( all[ 0 ].id ) : null;
	const keepFor = zReach ? Math.min( 2, all.length ) * ( zReach.over + zReach.toward ) : 0;   // room left for two ways across, where there are any, once two pickers are named

	// Each picker on both: a line of their own, named; past the room for names, thin.
	const tagMost = Math.max( 64, Math.min( tx( 176 ), up ? W * 0.42 : span - Rx - Ry - 40 ) );
	let named = 0, thin = 0;
	both.forEach( ( p, i ) => {
		const tg = tagOf( [ p ], tagMost ), half = up ? tg.w / 2 + 6 : ROW();
		const roomy = named < 2 || edge[ 0 ] + ( up ? edge[ 1 ] : 0 ) + 2 * half + keepFor <= room[ 0 ] + room[ 1 ];
		let hh = thin === 0 && roomy ? seatIn( edge, half, half ) : null;
		const key = threadKey( x, y ) + '.' + p;
		if ( hh !== null ) {
			named++;
			putTag( key, [ p ], x, y, mid( hh ), tg, 140 + i * 30 );
		} else if ( thin < 12 && ( hh = seatIn( edge, 3.5, 3.5 ) ) !== null ) {
			thin++;
		} else {
			return;
		}
		sc.lines.set( key, { a: 'q' + x, b: 'q' + y, px: x, py: y, who: [ p ], stands: 'thread', w: thin ? 1.3 : 2.3, o: thin ? 0.6 : 0.95,
			bow: K.arcBow( A, B, hh, 0, 1 ), delay: 100 + i * 30 } );
	} );

	// The ways across by a third piece: as many as there is room for, this turn's first.
	const fit = ( list ) => {
		const e = Object.assign( edge.slice(), { first: edge.first } ), out = [];
		for ( const z of list.slice( 0, TWO_MOST ) ) {
			const nm = zName( z.id ), hh = seatIn( e, nm.over, nm.toward );
			if ( hh === null ) {
				break;
			}
			out.push( { z, nm, hh } );
		}
		// with room to spare, they stand further apart, each a little more than the one before it, up to 36 between two
		for ( const side of [ 1, -1 ] ) {
			const mine = out.filter( ( w ) => ( w.hh < 0 ? -1 : 1 ) === side ), spare = room[ side > 0 ? 0 : 1 ] - e[ side > 0 ? 0 : 1 ];
			const gap = mine.length ? Math.max( 0, Math.min( 36, spare / mine.length ) ) : 0;
			mine.forEach( ( w, k ) => {
				w.hh += side * Math.round( gap * ( k + 1 ) );
			} );
		}
		return out;
	};
	let skip = 0;
	for ( let i = 0; i < Math.min( turnNow, 60 ) && all.length; i++ ) {      // the turns before this one, laid out to see how many each held
		const put = fit( all.slice( skip ).concat( all.slice( 0, skip ) ) ).length;
		skip = put && skip + put < all.length ? skip + put : 0;
	}
	const ways = fit( all.slice( skip ).concat( all.slice( 0, skip ) ) );
	ways.forEach( ( { z, nm, hh }, i ) => {
		const at = mid( hh );
		const half = Math.max( nm.lw, nm.sw ) / 2 + 4;                // its mark, and its name under it: a leg's name keeps off both
		taken.push( { x1: at.x - nm.R - 8, x2: at.x + nm.R + 8, y1: at.y - nm.R - 10, y2: at.y + nm.R + 8 },
			{ x1: at.x - half, x2: at.x + Math.max( half, nm.lw / 2 + ( nm.play ? 42 : 0 ) ), y1: at.y + nm.R + 4, y2: at.y + under( nm.R, !!nm.sub, false ) - 4 } );
		addPiece( sc, z.id, { x: at.x, y: at.y, below: true }, 'named', { who: z.a.concat( z.b ), label: nm.label, dx: 0, sub: nm.sub, sdx: 0, play: nm.play, delay: 160 + i * 40 } );
	} );
	ways.forEach( ( { z, hh }, i ) => {
		[ [ x, z.a, 0, 0.5 ], [ y, z.b, 0.5, 1 ] ].forEach( ( [ end, who, t1, t2 ] ) => {
			const key = threadKey( end, z.id );
			sc.lines.set( key, { a: 'q' + ( t1 ? z.id : end ), b: 'q' + ( t1 ? end : z.id ), px: end, py: z.id, who, stands: 'thread',
				w: Math.min( 5.5, 1.5 + 0.8 * who.length ), o: 0.9, bow: K.arcBow( A, B, hh, t1, t2 ), delay: 200 + i * 40 } );
			// who is on both ends of the leg, named on it where a name is clear of everything set down: as much of the name as goes
			const tries = [ tagMost, 120, 86 ].filter( ( most ) => most <= tagMost ).flatMap( ( most ) => [ 0.5, 0.4, 0.6, 0.32 ].map( ( f ) => [ most, f ] ) );
			// (a name cut to a few letters says less than the line does when asked: none is written)
			tries.some( ( [ most, f ] ) => {
				const tg = tagOf( who, most ), dots = tg.label.indexOf( '…' );
				return ( dots < 0 || dots >= 9 ) && putTag( key, who, end, z.id, mid( hh, t1 ? 1 - f * 0.5 : f * 0.5 ), tg, 240 + i * 40 );
			} );
		} );
	} );

	const more = all.length - ways.length, turn = turnNow;
	const others = ( more > 0 && ways.length ) || turn ? h( 'button', { type: 'button', class: 'turn',
		title: more > 0 ? `Other ways across: ${ more } more than are drawn here` : 'Back round to the first of them',
		onclick: () => go( { m: x, mb: y, turn: turn + 1 } ) }, '↻ others' ) : null;
	const nameOf = ( id ) => h( 'a', { class: 'who', href: linkTo( { m: id } ), title: 'Go to ' + label( { m: id } ),
		onclick: ( ev ) => inApp( ev, () => go( { m: id, hand: both } ) ) }, label( { m: id } ) );
	sc.upright = up;
	sc.tagged = both;
	sc.two = { both, named, thin, ways: ways.length, of: all.length };
	sc.head = [ nameOf( x ), ' and ', nameOf( y ), others ];
	sc.sub = both.length ? [ h( 'b', null, K.plural( both.length, 'picker' ) ), ' on both: each line between the two is one of them' ] :
		[ 'Nobody is on both, so far as the sources here say' ];
	if ( all.length ) {
		sc.sub.push( ' · ', h( 'b', null, K.plural( all.length, 'way' ) + ' across' ), ' by another record or show' + ( ways.length < all.length ? `, ${ ways.length } of them drawn` : '' ) );
	}
	return sc;
}

/* ------------------------------------------------------------------------------------------------------------
 * A song: its cut's cast round it, each with what the cut's credits gave them, and the web among them of
 * everywhere else (Justin, #rabbithole, 15 Nov 2026, 00:23Z: the song-centred card; K.songcast has the cast).
 * --------------------------------------------------------------------------------------------------------- */

/**
 * A page's own bacon graph (Justin, #connectome, 17 Nov 2026, 19:39Z, and at 20:50Z, of the page's card: "It feels
 * like I'm supposed to be able to click"): the page in the middle, the pickers it links round it (graph.json's
 * pages, from the page's own links), the web of who of them played together, and a step out from each to who else
 * they've played with. Being on the page together joins them here and only here (19:42Z): the spokes say nothing,
 * and from any of them the reader goes on by real connections, bringing nothing of the page along (carry).
 */
function pageScene( v ) {
	const { W, H } = frame();
	const sc = newScene();
	const ids = ( G.pages[ v.pg ] || [] ).filter( ( id ) => id >= 0 && id < G.people.length );
	const onPage = new Set( ids );
	const chosen = new Map();
	for ( const id of ids ) {
		for ( const [ o, tie ] of ( G.adj[ id ] || [] ) ) {
			if ( !tie.played || onPage.has( o ) ) {
				continue;
			}
			const was = chosen.get( o );
			if ( !was || tie.ev.length > was.tie.ev.length || ( tie.ev.length === was.tie.ev.length && tie.w > was.tie.w ) ) {
				chosen.set( o, { id: o, tie, by: id } );
			}
		}
	}
	const outer = [ ...chosen.values() ].sort( ( x, y ) => ( y.tie.ev.length - x.tie.ev.length ) || ( y.tie.w - x.tie.w ) )
		.slice( 0, W > 700 && H > 560 ? 20 : ( W > 460 || H > 500 ? 12 : 8 ) );
	const lay = K.ego( { W, H, named: Math.min( ids.length, 12 ), dots: outer.length } );
	const n = lay.named.length, mine = ids.slice( 0, n );
	const { seats } = seatHome( sc, lay, lay.named, mine.map( ( id ) => 'p' + id ), ( is ) => was.get( is ) || null );
	const seatOf = new Map( mine.map( ( id, i ) => [ id, lay.named[ seats[ i ] ] ] ) );
	for ( const id of mine ) {						// a spoke to each: on the page together, which says nothing more
		sc.lines.set( 'sp' + id, { a: 'page', b: 'p' + id, u: -1, v: id, tie: { played: false, tier: 0, w: 0.2 },
			stands: 'tie', w: lineWidth( { w: 0.2 } ), o: 0.5, role: 'spoke', c: id, quiet: true, fine: true, delay: 120 } );
	}
	const web = K.among( G, mine, false ).map( ( t ) => Object.assign( t, { bow: K.arc( lay, seatOf.get( t.u ), seatOf.get( t.v ) ) } ) );
	for ( const t of web ) {
		sc.lines.set( lineKey( t.u, t.v ), { a: 'p' + t.u, b: 'p' + t.v, u: t.u, v: t.v, tie: t.tie, stands: 'tie', role: 'web', quiet: true,
			w: lineWidth( t.tie ), o: lay.web ? webShade( t.bow, false ) : 0, bow: t.bow, delay: 300 } );
	}
	sc.nodes.set( 'page', { stands: 'page', is: 'page', x: lay.C.x, y: lay.C.y, kind: 'page', o: 1, title: v.pg, count: ids.length } );
	mine.forEach( ( id ) => {
		addNode( sc, id, seatOf.get( id ), 'named', Object.assign( { delay: 180 }, nameAt( first( id ), seatOf.get( id ), W, FONT.named ) ) );
	} );
	if ( outer.length ) {
		const seated = outer.slice( 0, lay.dots.length );
		const taken = mine.map( ( id ) => {
			const pos = seatOf.get( id ), nm = nameAt( first( id ), pos, W, FONT.named );
			return { x: pos.x + nm.dx, y: pos.y + ( pos.below ? 24 : -32 ), w: wide( nm.label, FONT.named ) / 2 + 3 };
		} );
		const clash = ( b, d ) => Math.abs( b.x - d.x ) < b.w + d.w && Math.abs( b.y - d.y ) < tx( 22 );
		// each one a step out sits, as near as there's room, by the one on the page whose company they are (beyond)
		const { at: oplaces, seats: oseats } = seatHome( sc, lay, lay.dots, seated.map( ( c ) => 'p' + c.id ), beyond( lay, seated, seatOf ), lay.free, true );
		seated.forEach( ( c, i ) => {
			const at = oplaces[ oseats[ i ] ];
			if ( !at ) {
				return;                                              // this frame hasn't got their place (seatHome)
			}
			const nm = nameAt( first( c.id ), at, W, FONT.far );
			const box = { x: at.x + nm.dx, y: at.y + ( at.below ? 24 : -14 ), w: wide( nm.label, FONT.far ) / 2 + 2 };
			const hit = taken.some( ( b ) => clash( b, box ) );
			if ( !hit ) {
				taken.push( box );
			}
			addNode( sc, c.id, at, hit ? 'dot' : 'far', Object.assign( { r: 4, by: c.by, tie: c.tie, delay: 360 }, hit ? {} : nm ) );
			addLine( sc, c.by, c.id, c.tie, { o: 0.4, quiet: true, fine: true, role: 'far', c: c.id, delay: 360 } );
		} );
		sc.far = seated.map( ( c, i ) => ( { id: c.id, at: oplaces[ oseats[ i ] ], tie: c.tie, by: c.by } ) ).filter( ( c ) => !!c.at );
	}
	sc.web = lay.web;
	sc.head = [ h( 'b', null, v.pg ), ' ', h( 'a', { class: 'page', href: pageUrl( v.pg ), target: '_top' }, 'page ↗' ) ];
	sc.sub = [ h( 'b', null, K.plural( ids.length, 'picker' ) ), ' this page links; a line between two: they played together. ',
		'Being on the page together counts here, and nowhere else.' ];
	return sc;
}

/**
 * A band in the middle of its own graph (Justin, #connectome, 17 Dec 2026, 17:39Z: "It'd be nice to just be able to
 * have a band at the center of a graph"), one lineup of it round it (K.isEra): the newest, or the one asked for
 * (&lineup=, K.lineupOf), or everyone its page names. Its members round it on one oval, evenly, each on a plain ink
 * spoke, which is being in it; between two of them, the web of what they played together, by its kind; and straight out
 * from each, those they have played with who are not of it, so each member's own company stands round them (Justin,
 * 19:33Z: "the nodes need to be the members. And the spokes can just be ink (representing membership). Some spokes
 * can also be shows, that's fine, but there needs to be a clear, regular shape of members that is most prominent, with
 * their second-hops surrounding them"). The lineups were marks of their own between the band and its members, and a
 * lineup's own graph was a piece's; the headline names each lineup now, and a lineup's address is its band's.
 */
function bandScene( v ) {
	const { W, H } = frame();
	const sc = newScene();
	const band = K.bandPage( G, v.pg );
	const eras = ( band ? band.eras : [] ).filter( ( e ) => !!G.music[ e ] );
	const all = band ? K.bandMembers( G, band ).filter( ( x ) => x.id >= 0 && x.id < G.people.length ) : [];
	// the lineup in sight: the one asked for, else the newest; -1 everyone; undefined where the page has no lineup, and then everyone too
	const era = v.era === -1 || eras.includes( v.era ) ? v.era : ( band ? newestEra( band ) : undefined );
	const members = era !== undefined && era >= 0 ? all.filter( ( x ) => x.eras.includes( era ) ) : all;
	const span = era !== undefined && era >= 0 ? K.lineupSpan( G, band, era ) : ( era === -1 && eras.length > 1 ? 'all its lineups' : '' );
	const mine = members.slice( 0, 12 ).map( ( x ) => x.id );
	const plays = new Map( all.map( ( x ) => [ x.id, x.plays ] ) );
	// a step out from each: who they have played with that is not of this lineup, each under the one of it they played with most
	const on = K.beyond( G, null, mine, 3 );
	const small = !( W > 460 || H > 500 );
	// every place a bead might go (where there's no room a step further): each takes the one nearest straight out from their own
	const ring = ( turn ) => K.ego( { W, H, named: mine.length, dots: 99, far: true, turn } );
	const heldTurn = homes && homes.has( 'turn' ) ? homes.get( 'turn' ) : null;      // laid out again: the ring stays as it was turned
	let lay = ring( heldTurn || 0 );
	sc.homes.set( 'turn', heldTurn || 0 );
	const C = lay.C, pan = slide( 'band', C );
	const hear = MINI || PIC ? null : hearSays( band.name );       // what of theirs there is to hear: a button under the name (hearButton)
	// what the middle says, under it: the band's name, the lineup's span under that, and the button
	const half = Math.max( wide( K.clip( band.name, 30 ), FONT.subject ), span ? wide( span, FONT.inst ) : 0, hear ? hearWide( hear ) : 0 ) / 2 + 4;
	const midBox = { x1: C.x - half, y1: C.y + 26, x2: C.x + half, y2: C.y + 30 + tx( 19 ) + ( span ? tx( INST_LH ) : 0 ) + ( hear ? HEAR.gap + tx( HEAR.high + HEAR.under ) : 0 ) };
	const moved = new Map();                                         // seats moved off the button, and by how much: what is further out goes with them
	if ( hear ) {
		// nobody sat on the button, in a small frame: the ring goes round by as little as clears it, or clears it best
		const hw = Math.max( 16, ...mine.map( ( id ) => wide( first( id ), FONT.named ) / 2 ) ), said = 18 + tx( 18 + INST_LH );
		const up = ( p ) => ( p.below ? 19 : said ), down = ( p ) => ( p.below ? said : 19 );
		const over = ( p ) => Math.max( 0, Math.min( p.x + hw, midBox.x2 ) - Math.max( p.x - hw, midBox.x1 ) ) * Math.max( 0, Math.min( p.y + down( p ), midBox.y2 ) - Math.max( p.y - up( p ), midBox.y1 ) );
		const under = ( l ) => l.named.reduce( ( sum, p ) => sum + over( p ), 0 );
		let least = under( lay );
		for ( let d = 5; heldTurn === null && least > 0 && d <= 180 / mine.length; d += 5 ) {
			for ( const turn of [ d, -d ] ) {
				const l = ring( turn ), n = under( l );
				if ( n < least ) {
					least = n;
					lay = l;
					sc.homes.set( 'turn', turn );
				}
			}
		}
		// and whoever is still on it moves off it, down or to their own side, the shorter of what the frame has room for
		lay.named.filter( over ).forEach( ( p ) => {
			const side = p.x < C.x ? -1 : 1, x = side < 0 ? midBox.x1 - hw : midBox.x2 + hw, y = midBox.y2 + up( p );
			const ways = [ { dx: 0, dy: y - p.y, ok: y + down( p ) <= H - 4 }, { dx: x - p.x, dy: 0, ok: x - hw >= 4 && x + hw <= W - 4 } ].filter( ( w ) => w.ok );
			const by = ways.sort( ( a, b ) => Math.abs( a.dx + a.dy ) - Math.abs( b.dx + b.dy ) )[ 0 ];
			if ( by ) {
				moved.set( p.seat, by );
				p.x = Math.round( p.x + by.dx );
				p.y = Math.round( p.y + by.dy );
			}
		} );
	}
	if ( !lay.far && mine.length > 1 ) {
		// a frame too small for K.ego's step further (a phone's): the same, nearer in, as far out as the frame allows
		const f = Math.min( 1.75, ( W / 2 - 24 ) / lay.rx, ( H / 2 - 24 ) / lay.ry );
		const at = ( deg, k ) => ( { x: Math.round( C.x + lay.rx * k * Math.cos( deg * Math.PI / 180 ) ), y: Math.round( C.y + lay.ry * k * Math.sin( deg * Math.PI / 180 ) ) } );
		lay.far = f >= 1.3 ? lay.named.map( ( p ) => {
			const fan = Math.min( 15, 360 / p.of / 3.2 );
			return { main: at( p.angle, f ), sides: [ at( p.angle - fan, f * 0.92 ), at( p.angle + fan, f * 0.92 ) ] };
		} ) : null;
	}
	if ( lay.far && moved.size ) {
		const off = ( q, by ) => ( { x: Math.max( 12, Math.min( W - 12, q.x + by.dx ) ), y: Math.max( 12, Math.min( H - 12, q.y + by.dy ) ) } );
		lay.far = lay.far.map( ( f, i ) => ( moved.has( i ) ? { main: off( f.main, moved.get( i ) ), sides: f.sides.map( ( q ) => off( q, moved.get( i ) ) ) } : f ) );
	}
	const { seats } = seatHome( sc, lay, lay.named, mine.map( ( id ) => 'p' + id ), ( is ) => wanted( is, pan ) );
	const seatOf = new Map( mine.map( ( id, i ) => [ id, lay.named[ seats[ i ] ] ] ) );
	const said = era !== undefined && era >= 0 ? G.music[ era ].title : band.name;
	sc.nodes.set( 'band', { stands: 'band', is: 'band', x: C.x, y: C.y, kind: 'band', o: 1, title: band.name, span, count: members.length, eras: eras.length, hear } );
	for ( const id of mine ) {                                       // being in it: a spoke, plain ink (K.tieShade's dash and dot says the same where it is a tie)
		sc.lines.set( 'sp' + id, { a: 'band', b: 'p' + id, u: -1, v: id, tie: { played: false, tier: 0, w: 0.5, eras: [ said ] }, stands: 'tie', hue: 'mb',
			w: lineWidth( { w: 0.5 } ), o: 0.95, role: 'spoke', c: id, delay: 120 } );
	}
	const web = K.among( G, mine, false ).filter( ( t ) => t.tie.played ).map( ( t ) => Object.assign( t, { bow: K.arc( lay, seatOf.get( t.u ), seatOf.get( t.v ) ) } ) );
	for ( const t of web ) {
		sc.lines.set( lineKey( t.u, t.v ), { a: 'p' + t.u, b: 'p' + t.v, u: t.u, v: t.v, tie: t.tie, stands: 'tie', role: 'web', quiet: true,
			w: lineWidth( t.tie ), o: lay.web ? webShade( t.bow, false ) : 0, bow: t.bow, delay: 300 } );
	}
	const out = lay.far ? further( v, lay, mine.map( ( id ) => ( { id } ) ), seats, seatOf, web, W, H, { on, mid: midBox, inst: mine.map( ( id ) => plays.get( id ) ) } ) : null;
	mine.forEach( ( id, i ) => {
		const pos = seatOf.get( id );
		addNode( sc, id, pos, 'named', Object.assign( { delay: 180 }, out ? out.names[ i ] : playsAs( first( id ), plays.get( id ), pos, W, FONT.named ) ) );
	} );
	let fars = out ? out.fars : [];
	if ( !out ) {
		// no room for a step further: as many as there are places, round the outside, each as near straight out from their own as is free
		const turns = [];
		for ( let r = 0; r < 3; r++ ) {
			on.forEach( ( l ) => l[ r ] && turns.push( l[ r ] ) );
		}
		const near = turns.slice( 0, Math.min( lay.dots.length, small ? 8 : 12 ) );
		const spots = K.seat( lay.dots, near.map( ( f ) => {
			const p = seatOf.get( f.by );
			return { x: C.x + ( p.x - C.x ) * 1.5, y: C.y + ( p.y - C.y ) * 1.5 };
		} ) );
		fars = near.map( ( f, i ) => Object.assign( { at: lay.dots[ spots[ i ] ], named: false }, f ) ).filter( ( f ) => !!f.at );
	}
	for ( const f of fars ) {
		addNode( sc, f.id, f.at, f.named ? 'far' : 'dot', Object.assign( { r: 3.8, by: f.by, tie: f.tie, delay: 360 }, f.name ) );
		addLine( sc, f.by, f.id, f.tie, { o: f.named ? 0.78 : 0.45, role: 'far', c: f.id, delay: 360 } );
	}
	{                                                                // the beads named too, small, where there's room, on any screen (as egoScene's)
		let pts = [], boxes = [ { x1: C.x - 30, y1: C.y - 30, x2: C.x + 30, y2: C.y + 30 }, midBox ];
		if ( out ) {
			( { pts, boxes } = out );
			boxes = boxes.slice();
		} else {
			mine.forEach( ( id ) => {
				const pos = seatOf.get( id ), d = sc.nodes.get( 'p' + id ), hw = Math.max( wide( d.label || '', FONT.named ), d.inst ? wide( d.inst, FONT.inst ) : 0 ) / 2;
				pts.push( ...K.along( C, pos ) );
				boxes.push( { x1: pos.x - 15, y1: pos.y - 15, x2: pos.x + 15, y2: pos.y + 15 },
					nameBox( pos, d.dx || 0, hw, pos.below ? 18 : -18 - tx( 18 ) - ( d.inst ? tx( INST_LH ) : 0 ), pos.below ? 18 + tx( 18 ) + ( d.inst ? tx( INST_LH ) : 0 ) : -18 ) );
			} );
			web.forEach( ( t ) => pts.push( ...K.along( seatOf.get( t.u ), seatOf.get( t.v ), t.bow ) ) );
			fars.forEach( ( f ) => pts.push( ...K.along( seatOf.get( f.by ), f.at ) ) );
		}
		nameBeads( sc, C, pts, boxes, W, H, false );
	}
	sc.web = lay.web;
	sc.deep = !!out;
	sc.far = fars.map( ( f ) => ( { id: f.id, at: f.at, tie: f.tie, by: f.by } ) );
	// each lineup by its span, a way to it; the one in sight in bold
	const ways = eras.length > 1 ? eras.map( ( e ) => ( { e, say: K.lineupSpan( G, band, e ) } ) ).concat( [ { e: -1, say: 'all' } ] ) : [];
	const lineups = ways.length ? [ ' · lineups: ', ...ways.flatMap( ( w, i ) => [ i ? ' · ' : '', w.e === era ? h( 'b', null, w.say ) :
		h( 'a', { href: linkTo( Object.assign( { pg: band.name, band: true }, w.e === newestEra( band ) ? null : { era: w.e } ) ),
			onclick: ( ev ) => inApp( ev, () => go( Object.assign( { pg: band.name, band: true }, w.e === newestEra( band ) ? null : { era: w.e } ) ) ) }, w.say ) ] ) ] : [];
	sc.head = [ h( 'b', null, band.name ), span ? ' (' + span + ')' : '', ' ', h( 'a', { class: 'page', href: pageUrl( band.name ), target: '_top' }, 'page ↗' ) ];
	sc.sub = [ h( 'b', null, K.plural( members.length, 'member' ) ), ', by the band\'s page', mine.length < members.length ? ' (' + mine.length + ' shown)' : '', ...lineups,
		'. Round each, who else they have played with; a line between two members: they played together.' ];
	return sc;
}

function songScene( v ) {
	const scd = G.songcast[ v.cut ], { W, H } = frame();
	const sc = newScene();
	const ids = scd.pickers.map( ( p ) => p[ 0 ] ).filter( ( id ) => id >= 0 && id < G.people.length );
	const rolesOf = new Map( scd.pickers.map( ( p ) => [ p[ 0 ], { role: p[ 1 ] || '', icon: p[ 2 ] || '' } ] ) );
	const cuts = ( scd.on || [] ).map( ( m ) => G.music[ m ] ).filter( Boolean );
	const tier = cuts.length ? Math.max( ...cuts.map( ( c ) => c.tier ) ) : 0;
	// The constellation around the cut (Justin, #connectome, 15 Nov 2026, 04:53Z): a step out from each of
	// the cast to who else they've played with — the song's ecosystem, not just its ensemble. Each picker
	// lends their loudest few; the strongest of those stand named, the rest as beads.
	const inCut = new Set( ids );
	const chosen = new Map();
	for ( const id of ids ) {
		for ( const [ o, tie ] of ( G.adj[ id ] || [] ) ) {
			if ( !tie.played || inCut.has( o ) ) {
				continue;
			}
			const was = chosen.get( o );
			if ( !was || tie.ev.length > was.tie.ev.length || ( tie.ev.length === was.tie.ev.length && tie.w > was.tie.w ) ) {
				chosen.set( o, { id: o, tie, by: id } );
			}
		}
	}
	const outer = [ ...chosen.values() ].sort( ( x, y ) => ( y.tie.ev.length - x.tie.ev.length ) || ( y.tie.w - x.tie.w ) )
		.slice( 0, W > 700 && H > 560 ? 20 : ( W > 460 || H > 500 ? 12 : 8 ) );
	// the song's card out: everyone on it keeps a seat, round a ring with one more place, the upper right one left empty
	const lay = ringFor( { W, H, named: Math.min( ids.length, 12 ) + ( cardOn( v ) && ids.length > 1 ? 1 : 0 ), dots: outer.length }, cardOn( v ) );
	const n = lay.named.length, mine = ids.slice( 0, n );
	// each keeps the place they had, from one song to the next too (seatHome)
	const hadAt = ( is ) => was.get( is ) || null;
	const { seats } = seatHome( sc, lay, lay.named, mine.map( ( id ) => 'p' + id ), hadAt );
	const seatOf = new Map( mine.map( ( id, i ) => [ id, lay.named[ seats[ i ] ] ] ) );
	for ( const id of mine ) {						// a spoke to each of the cast: they are on it (ON_IT), which is not a tie between two
		sc.lines.set( 'sp' + id, { a: 'song', b: 'p' + id, u: -1, v: id, tie: { played: true, tier, w: 0.35 },
			stands: 'tie', hue: ON_IT, kin: cuts[ 0 ] ? K.shade( cuts[ 0 ], K.TRACK ) : '', w: lineWidth( { w: 0.35 } ), o: 0.95, role: 'spoke', c: id, quiet: true, delay: 120 } );
	}
	// The web: who of the cast have played together. What brought them here is the ring itself, so a line
	// stands only where they share something else as well.
	const web = K.among( G, mine, false )
		.filter( ( t ) => t.tie.ev.some( ( e ) => !cuts.some( ( c ) => c.id === e.m ) ) )
		.map( ( t ) => Object.assign( t, { bow: K.arc( lay, seatOf.get( t.u ), seatOf.get( t.v ) ) } ) );
	for ( const t of web ) {
		sc.lines.set( lineKey( t.u, t.v ), { a: 'p' + t.u, b: 'p' + t.v, u: t.u, v: t.v, tie: t.tie, stands: 'tie', role: 'web', quiet: true,
			w: lineWidth( t.tie ), o: lay.web ? webShade( t.bow, false ) : 0, bow: t.bow, delay: 300 } );
	}
	// Whose it is goes under its name, in brackets (Justin, #connectome, 20 Dec 2026, 05:28Z: "the musician whose record
	// it's from, or, if a show, the project whose show it is, in parentheses on a second line"): K.songOf.
	sc.nodes.set( 'song', { stands: 'song', is: 'song', x: lay.C.x, y: lay.C.y, kind: 'song', o: 1, title: scd.song, tier,
		cuts: [ cuts[ 0 ] ].filter( Boolean ), cut: v.cut, of: K.songOf( G, cuts[ 0 ] ) } );
	if ( dialsOf( v ) ) {                                            // on now: what the listener makes of it, under its name and whose it is
		addDials( sc, lay.C.x, lay.C.y + 46 + down( 17 ) + ( K.songOf( G, cuts[ 0 ] ) ? tx( INST_LH + 3 ) : 0 ) + 20, Math.min( lay.C.x, W - lay.C.x ) );
	}
	// Each of the cast with what they play on it, in brackets (Justin, #connectome, 23 Nov 2026, 18:30Z: "show
	// instruments in parenthesis along with pickers ... You're centered on a song for which we have ensemble
	// metadata"): all the cut's page gives them where that fits, the first where only that does, else the name alone.
	const castName = ( id ) => playsAs( first( id ), ( rolesOf.get( id ) || { role: '' } ).role, seatOf.get( id ), W, FONT.named );
	mine.forEach( ( id ) => {
		addNode( sc, id, seatOf.get( id ), 'named', Object.assign( { cutOf: rolesOf.get( id ) || { role: '', icon: '' }, song: scd.song, delay: 180 }, castName( id ) ) );
	} );
	if ( outer.length ) {
		const seated = outer.slice( 0, lay.dots.length );
		// The far names go only where no name sits: the ecosystem reads by shape first, and the sweep keeps
		// the rule that no two names touch. A far node without room is a bead; the sheet still says who.
		// a name, and the line under it of what they play, each a box a far name must keep clear of
		const taken = mine.flatMap( ( id ) => {
			const pos = seatOf.get( id ), nm = castName( id ), y = pos.y + ( pos.below ? 24 : -32 - ( nm.inst ? tx( INST_LH ) : 0 ) );
			return [ { x: pos.x + nm.dx, y, w: wide( nm.label, FONT.named ) / 2 + 3 } ].concat( nm.inst ?
				[ { x: pos.x + nm.dx, y: y + tx( INST_LH ), w: wide( nm.inst, FONT.inst ) / 2 + 3 } ] : [] );
		} );
		const clash = ( b, d ) => Math.abs( b.x - d.x ) < b.w + d.w && Math.abs( b.y - d.y ) < tx( 22 );
		const { at: oplaces, seats: oseats } = seatHome( sc, lay, lay.dots, seated.map( ( c ) => 'p' + c.id ), beyond( lay, seated, seatOf ), lay.free, true );
		seated.forEach( ( c, i ) => {
			const at = oplaces[ oseats[ i ] ];
			if ( !at ) {
				return;                                              // this frame hasn't got their place (seatHome)
			}
			const nm = nameAt( first( c.id ), at, W, FONT.far );
			const box = { x: at.x + nm.dx, y: at.y + ( at.below ? 24 : -14 ), w: wide( nm.label, FONT.far ) / 2 + 2 };
			const hit = taken.some( ( b ) => clash( b, box ) );
			if ( !hit ) {
				taken.push( box );
			}
			addNode( sc, c.id, at, hit ? 'dot' : 'far', Object.assign( { r: 4, by: c.by, tie: c.tie, delay: 360 }, hit ? {} : nm ) );
			addLine( sc, c.by, c.id, c.tie, { o: 0.4, quiet: true, fine: true, role: 'far', c: c.id, delay: 360 } );
		} );
		sc.far = seated.map( ( c, i ) => ( { id: c.id, at: oplaces[ oseats[ i ] ], tie: c.tie, by: c.by } ) ).filter( ( c ) => !!c.at );
	}
	sc.web = lay.web;
	sc.head = [ h( 'b', null, scd.song ), h( 'a', { class: 'play', href: HOME + '/rabbithole/?track=' + encodeURIComponent( v.cut ),
		target: '_top', title: 'Play ' + scd.song + ' in Rabbithole', 'aria-label': 'Play ' + scd.song + ' in Rabbithole' }, playMark() ) ];
	sc.sub = [ 'On ', h( 'b', null, cuts[ 0 ] ? cuts[ 0 ].title : 'no cut the sources name' ), cuts[ 0 ] ? K.byArtist( cuts[ 0 ] ) : '',
		scd.number ? ', track ' + scd.number : '', scd.recorded ? ', recorded ' + scd.recorded : '', ' · ',
		h( 'b', null, K.plural( ids.length, 'picker' ) ), ' the page puts on this cut' ];
	return sc;
}

/* ------------------------------------------------------------------------------------------------------------
 * The scene, on the page: made once, then moved
 * --------------------------------------------------------------------------------------------------------- */

const layers = {};
// 'under' and 'over': those hearing what a mark is, going round behind it and in front (hearing); 'run': the rabbits on
// the rabbithole's path, over every line, and in behind every name and mark they come by (rabbitsOut)
[ 'faint', 'lines', 'dots', 'under', 'run', 'pills', 'nodes', 'over' ].forEach( ( n ) => {
	layers[ n ] = s( 'g', { class: 'L-' + n } );
	svg.appendChild( layers[ n ] );
} );
const live = { node: new Map(), line: new Map(), pill: new Map() };
let raf = 0;

function rabbit( scale ) {
	return s( 'g', { class: 'rab', transform: `scale(${ scale }) translate(1 2)` },
		s( 'ellipse', { cx: -5, cy: -12, rx: 2.2, ry: 6.5, transform: 'rotate(-8 -5 -12)' } ),
		s( 'ellipse', { cx: -1, cy: -11, rx: 2.2, ry: 6.5, transform: 'rotate(22 -1 -11)' } ),
		s( 'ellipse', { cx: 3, cy: 5, rx: 9, ry: 6.5 } ), s( 'circle', { cx: 7, cy: 5, r: 6 } ),
		s( 'circle', { cx: -6, cy: -2, r: 5.2 } ), s( 'circle', { cx: 13, cy: 2, r: 2.6 } ),
		s( 'ellipse', { cx: -2, cy: 11, rx: 4.5, ry: 1.8 } ), s( 'circle', { class: 'eye', cx: -7.6, cy: -3, r: 1 } ) );
}

/*
 * A play button where a graph is about one thing (Justin, #connectome, 15 Dec 2026, 23:12Z: "From ... the page on Sharon
 * Gilchrist: I see a bunch of green lines! Great! That's music I can listen to! On rabbithole! OK, but there's no play
 * button. Let's add one", and "If I click on the show, I go to its bacon graph! ... But again, no play button. Needs
 * one."): by a picker's name in the middle, their music, the rabbit sent to them; by a show's or a record's, the whole
 * of it from the top, each song after the first joined to the one before by the night or the record, whoever is on it
 * ("full records that are anthologies and might not have a common picker from one track to the next").
 */
/** Where a picker's music plays: Rabbithole with the rabbit on them, which plays their studio work first and then their
 *  green tapes (Rabbithole's stores/picker.js, nextFor). '' where nothing of theirs plays there. */
function pickerPlay( id ) {
	const has = ( G.on[ id ] || [] ).some( ( pc ) => {
		const p = G.pieces[ pc ], m = G.music[ p.m ];
		return ( !!K.tapeOf( m ) && m.tier >= K.PERMANENT ) || ( p.kind === 'track' && !!K.playOf( G, m, p.song ) );
	} );
	return has ? '/rabbithole/?rabbit=' + encodeURIComponent( P( id ).name ) : '';
}

/** A show's tape or a record played whole: { to, way, why, say }, `to` the address, `way` the word Rabbithole is told
 *  (its walk.js drawerDoes); null where it doesn't play whole. A record's are the tracks of ours on it, in running order. */
function wholePlay( mi ) {
	const m = G.music[ mi ], item = K.tapeOf( m );
	if ( item ) {
		const side = m.kind === 'record';      // a 78's side (tapeOf): one song; Rabbithole plays an item whole alike
		return { to: '/rabbithole/?record=' + encodeURIComponent( 'archive.org/' + item ), way: [ { play: 'archive.org/' + item, whole: true } ],
			why: 'show', say: side ? 'Play this 78 side in Rabbithole' : 'Play this show from the top in Rabbithole' };
	}
	if ( !m || m.kind !== 'record' ) {
		return null;
	}
	const tracks = K.tracksOf( G, mi );
	return tracks.length ? { to: '/rabbithole/?tracks=' + tracks.map( ( [ cid ] ) => cid ).join( '|' ) + '&whole=record',
		way: tracks.map( ( [ cid, c ] ) => ( { play: cid, song: c.song } ) ), why: 'record', say: 'Play this record in Rabbithole' } : null;
}

/**
 * What there is to hear of a band, by its page's name: { band, shows, records }, G.music ids, the newest first; null
 * where there is nothing. Its nights with a tape (K.bandHeard), and its records with a track of ours to play, each
 * played whole from the top (wholePlay).
 */
const bandHears = new Map();
let bandHearsOf = null;
function bandHear( name ) {
	if ( bandHearsOf !== G ) {
		bandHearsOf = G;                                             // another graph (the box for Defective Releases): counted again
		bandHears.clear();
	}
	if ( !bandHears.has( name ) ) {
		const band = K.bandPage( G, name );
		const shows = band ? K.bandHeard( G, band ) : [];
		const records = band ? K.bandOwn( G, band ).filter( ( m ) => G.music[ m ].kind === 'record' && !!wholePlay( m ) ) : [];
		bandHears.set( name, shows.length || records.length ? { band, shows, records } : null );
	}
	return bandHears.get( name );
}

/**
 * The middle of a band's graph, where there is music of theirs to hear: a button under the name, bigger than any other
 * on the graph, that plays the newest of it, and under that how much there is, the way to all of it (bandCard).
 *
 * Justin, #connectome, 23 Dec 2026, 05:14Z: "If you're on the vector of a band, and they have playable shows, that
 * needs to be really obvious. Somehow we need to give that concept center stage. (And make way, because we're gonna
 * also have a "explore the music of" page, with direct-to-copyleft studio records)". The records have their place
 * already: with any to play, they come first.
 */
const HEAR = { gap: 13, high: 36, under: 24, get font() { return `700 ${ tx( 17 ) }px ${ HEAR.ui }`; }, get small() { return `600 ${ tx( 14 ) }px ${ HEAR.ui }`; },
	ui: getComputedStyle( document.documentElement ).getPropertyValue( '--ui' ).trim() || 'sans-serif' };
function hearSays( name ) {
	const x = bandHear( name );
	if ( !x ) {
		return null;
	}
	const m = x.records.length ? x.records[ 0 ] : x.shows[ 0 ], whole = wholePlay( m );
	const called = G.whole[ m ] === undefined ? '' : K.called( G, M( G.whole[ m ] ) ).long;
	return { to: whole.to, say: 'Play ' + ( x.records.length ? 'their record ' : 'their newest show ' ) + 'from the top: ' + ( called || G.music[ m ].title ),
		label: x.records.length ? 'Hear their music' : 'Hear them live',
		all: [ x.records.length ? K.plural( x.records.length, 'record' ) : '', x.shows.length ? K.plural( x.shows.length, 'show' ) : '' ].filter( Boolean ).join( ', ' ) + ' to hear' };
}
/** How wide the button is, or the words under it, in the drawing's units. */
const hearWide = ( hear ) => Math.max( wide( hear.label, HEAR.font ) + tx( 62 ), wide( hear.all, HEAR.small ) );
function hearButton( hear, top ) {
	const w = wide( hear.label, HEAR.font ) + tx( 62 ), h1 = tx( HEAR.high ), r = rabbit( 0.4 ), k = T * 0.62;
	r.setAttribute( 'transform', `translate(${ ( -w / 2 + tx( 21 ) ).toFixed( 1 ) } ${ ( h1 / 2 + 1 ).toFixed( 1 ) }) scale(${ k.toFixed( 3 ) })` );
	const tri = -w / 2 + tx( 36 ), mid = h1 / 2;
	return s( 'g', { class: 'hear', transform: `translate(0 ${ top.toFixed( 1 ) })` },
		s( 'a', { class: 'play hear-play', href: HOME + hear.to, target: '_top', 'aria-label': hear.say }, s( 'title', null, hear.say ),
			s( 'rect', { x: ( -w / 2 ).toFixed( 1 ), y: 0, width: w.toFixed( 1 ), height: h1.toFixed( 1 ), rx: ( h1 / 2 ).toFixed( 1 ) } ), r,
			s( 'path', { class: 'tri', d: `M${ tri.toFixed( 1 ) } ${ ( mid - tx( 7 ) ).toFixed( 1 ) }v${ tx( 14 ).toFixed( 1 ) }l${ tx( 11.5 ).toFixed( 1 ) } ${ ( -tx( 7 ) ).toFixed( 1 ) }z` } ),
			s( 'text', { class: 'hear-say', x: ( tri + tx( 17 ) ).toFixed( 1 ), y: ( mid + tx( 6 ) ).toFixed( 1 ) }, hear.label ) ),
		s( 'a', { class: 'hear-all', href: linkTo( Object.assign( {}, view, { card: true } ) ), role: 'button', 'aria-label': hear.all + ': the list of them' },
			s( 'text', { y: ( h1 + tx( 18 ) ).toFixed( 1 ), 'text-anchor': 'middle' }, hear.all ) ) );
}

/**
 * What a view plays from its middle, as the address its own chip would go to: a track's graph, that track; a record's
 * or a show's, the whole of it from the top. '' for any other view (a picker's, a way, two pieces, a rabbithole), and
 * for a record or a show with nothing of it to play.
 */
function middlePlay( v ) {
	if ( !v || v.mb !== undefined || v.walk || v.b !== undefined ) {
		return '';
	}
	if ( v.cut && v.a === undefined ) {
		return v.cut.indexOf( '|' ) < 0 ? '/rabbithole/?track=' + encodeURIComponent( v.cut ) : '';   // a cut with no track is keyed by its record and song
	}
	const pc = v.m !== undefined ? G.pieces[ v.m ] : null;
	if ( !pc ) {
		return '';
	}
	return pc.kind === 'track' ? K.playOf( G, G.music[ pc.m ], pc.song ) : ( ( wholePlay( pc.m ) || {} ).to || '' );
}

/**
 * A graph come to by a link that asks for it starts playing (Justin, #connectome, 23 Dec 2026, 01:05Z: "I think we need
 * an autoplay for bacon graphs, wherein a link to a particular track plays that track (obvioulsy) and a link to a record
 * or show starts it from the top"; and 13:49Z, not always: whoever copies the link says, linkStarts below). The shell
 * says when a visit is one (autoplay=1 in this frame's address, from the link's play=1); this page says what its middle plays, as the chip there would, marked `auto` so the shell plays it without
 * a question, and only while nothing stands.
 */
let arrived = false;                 // said once: a kept graph is opened again by Back
function tellArrival( v ) {
	const to = ARRIVING && !arrived ? middlePlay( v ) : '';
	arrived = true;
	const said = to ? playSaid( new URL( to, location.href ).searchParams ) : null;
	if ( said ) {
		tell( Object.assign( { auto: true }, said ) );
	}
}

// A browser lets no sound out of a page nobody has pressed, and a press here is one the shell doesn't see: said to it,
// so a song that came with the link starts at the first press.
if ( SHELL ) {
	[ 'pointerup', 'keydown' ].forEach( ( kind ) => window.addEventListener( kind, () => tell( { pressed: true } ), true ) );
}

/** What a play address asks of Rabbithole, in the words the shell hears (its walk.js drawerDoes). */
function playSaid( q ) {
	if ( q.get( 'rabbit' ) ) {
		return { rabbit: q.get( 'rabbit' ), now: true };
	}
	if ( q.get( 'record' ) ) {
		return { way: [ { play: q.get( 'record' ), whole: true } ], why: 'show' };
	}
	if ( q.get( 'whole' ) ) {
		// a record: its tracks by name, and what it is called, for the list the shell opens of it, each with now, next and
		// chase (Justin, #connectome, 29 Dec 2026, 03:59Z: "it makes more sense to show the track list with now/next/chase,
		// like we do for a show")
		const cids = String( q.get( 'tracks' ) || '' ).split( '|' ).filter( Boolean ), of = ( cid ) => ( G.songcast || {} )[ cid ] || {};
		const on = ( of( cids[ 0 ] ).on || [] ).find( ( mi ) => cids.every( ( cid ) => ( of( cid ).on || [] ).includes( mi ) ) && ( wholePlay( mi ) || { way: [] } ).way.length === cids.length );
		const m = on === undefined ? null : G.music[ on ];
		return { way: cids.map( ( cid ) => Object.assign( { play: cid }, of( cid ).song ? { song: of( cid ).song } : null ) ), why: 'record',
			title: m ? [ m.artist, m.title || m.key ].filter( Boolean ).join( ' – ' ) : null };
	}
	// a tape named whole (K.tapePlay): the song of it asked for, which Rabbithole finds on the tape
	return q.get( 'track' ) ? Object.assign( { play: q.get( 'track' ) }, q.get( 'song' ) ? { song: q.get( 'song' ) } : null ) : null;
}

/** The way into Rabbithole, on the graph: a green chip with the rabbit and a play mark, its left end at x. `said`: what it
 *  says it does, where that is more than one song (wholePlay, pickerPlay). */
function playChip( x, y, to, song, said ) {
	const say = said || 'Play ' + ( song || 'a song of this show' ) + ' in Rabbithole', r = rabbit( 0.4 );   // a tape named whole: one of its songs
	r.setAttribute( 'transform', `translate(${ ( x + 10.5 ).toFixed( 1 ) } ${ y + 0.5 }) scale(0.4)` );
	return s( 'a', { class: 'play', href: HOME + to, target: '_top', 'aria-label': say }, s( 'title', null, say ),
		s( 'rect', { x: x.toFixed( 1 ), y: y - 9, width: 33, height: 18, rx: 9 } ), r,
		s( 'path', { class: 'tri', d: `M${ ( x + 21.5 ).toFixed( 1 ) } ${ y - 4.5 }v9l7.5 -4.5z` } ) );
}

/*
 * Videos (Justin, #connectome, 24 Nov 2026, 03:04Z: "Connections between pickers can have copyleft videos, shown in frame,
 * ready-to-play"; 19:27Z: a video is a source like a recording, evidence that a thing happened or the thing itself). A
 * video Release that names who is in it is a night of its own in the connectome, `video:<cid>` (connectome_store.py);
 * its pill has a ▶, and the ▶ opens the video's own Release page over the graph, its player and all, the graph
 * staying where it is under it. One player, the wiki's: its formats, its warnings, its subtitles.
 *
 * A video that says which show it is of is no night of its own: it hangs on that show (K.videosOf; magent,
 * #interfaces.other-web, 25 Dec 2026, 21:28Z), whose ▶ opens the first; where it has several, the next is a press away
 * in the player's top line, round to the first again.
 */
function videoOf( m ) {
	return ( K.videosOf( m )[ 0 ] || { cid: '' } ).cid;
}
/** What the first of them is called: by its own title, else as the piece is. */
const watchName = ( m, name ) => ( K.videosOf( m )[ 0 ] || {} ).title || name;
/** A piece's videos as lines of its menu: "Watch it" for one with no title of its own. `name`: what the piece is called. */
function watchActs( m, name ) {
	return K.videosOf( m ).map( ( v ) => act( v.title ? 'Watch ' + K.clip( v.title, 40 ) + ( v.by ? ', filmed by ' + K.clip( v.by, 24 ) : '' ) : 'Watch it',
		() => watchOpen( v.cid, v.title || name ) ) );
}
function watchChip( x, y, cid, name ) {
	const say = 'Watch ' + name;
	return s( 'a', { class: 'watch', href: HOME + '/wiki/Release:' + cid, target: '_top', 'aria-label': say, 'data-cid': cid, 'data-say': name },
		s( 'title', null, say ), s( 'rect', { x: x.toFixed( 1 ), y: y - 9, width: 33, height: 18, rx: 9 } ),
		s( 'path', { class: 'tri', d: `M${ ( x + 12.5 ).toFixed( 1 ) } ${ y - 5.5 }v11l9.5 -5.5z` } ) );
}
function watchOpen( cid, name ) {
	const el = $( 'watch' ), page = HOME + '/wiki/Release:' + cid;
	const all = K.videosOf( G.music.find( ( m ) => K.videosOf( m ).some( ( v ) => v.cid === cid ) ) ), at = all.findIndex( ( v ) => v.cid === cid );
	const next = all[ ( at + 1 ) % all.length ], by = ( all[ at ] || {} ).by;
	el.replaceChildren(
		h( 'div', { class: 'watch-top' }, h( 'b', null, ( name || 'A video' ) + ( by ? ' · filmed by ' + by : '' ) ),
			...( all.length > 1 ? [ h( 'button', { type: 'button', class: 'next', title: 'The next video of this show' + ( next.title ? ': ' + next.title : '' ),
				onclick: () => watchOpen( next.cid, next.title || name ) }, ( at + 1 ) + ' of ' + all.length + ' · next ›' ) ] : [] ),
			h( 'a', { href: page, target: '_blank', rel: 'noopener', title: 'Its page on PickiPedia, in a new tab' }, 'its page ↗' ),
			h( 'button', { type: 'button', class: 'x', 'aria-label': 'Back to the graph', title: 'Back to the graph', onclick: watchClose }, '×' ) ),
		h( 'iframe', { src: page, title: name || 'A video', allow: 'autoplay; fullscreen; picture-in-picture', allowfullscreen: '',
			onload: ( ev ) => watchBare( ev.target ) } ) );
	el.hidden = false;
	el.querySelector( 'button.x' ).focus( { preventScroll: true } );
}
/**
 * The page in the frame with the wiki's furniture put away: the player, its speeds and captions, and nothing round them.
 * The page is this site's own, so the frame can be told; where it can't (another origin), it shows as it is.
 */
const WATCH_BARE = `#column-one, #p-cactions, #p-personal, #footer, #siteSub, #contentSub, #jump-to-nav, #firstHeading, #catlinks,
	.mw-indicators, .printfooter, #mw-content-text > :not( .release-info ), .release-info > :not( .hls-video-player ):not( .pp-video-speed ):not( .pp-captions ),
	.release-info table { display: none !important; }
	#globalWrapper, #column-content, #content { margin: 0 !important; padding: 0 !important; border: 0 !important; background: transparent !important; }
	#content { padding: 8px !important; } body { background: transparent !important; }
	.hls-video-player, .hls-video-player video { width: 100% !important; max-width: none !important; }
	.hls-video-player video { height: calc( 100vh - 64px ) !important; object-fit: contain; background: #000; }`;
function watchBare( frame ) {
	try {
		const doc = frame.contentDocument;
		if ( doc && doc.head && !doc.getElementById( 'bacon-bare' ) ) {
			const st = doc.createElement( 'style' );
			st.id = 'bacon-bare';
			st.textContent = WATCH_BARE;
			doc.head.appendChild( st );
		}
	} catch ( e ) {
		// another origin: the page as it is
	}
}
function watchClose() {
	const el = $( 'watch' );
	if ( !el.hidden ) {
		el.hidden = true;
		el.replaceChildren();                                        // the frame goes, and its sound with it
	}
}

const noCover = new Set();                                         // pictures that wouldn't load: not asked for again

/**
 * A show's band with no one leader (a mark of heads), or the place it was (a roof): its name under it, the way to its
 * page where the wiki has one. The main act's mark is the bigger.
 */
function drawShowMark( g, d ) {
	const band = d.stands === 'act', R = band ? ( d.main ? 24 : 17 ) : 16;
	g.textContent = '';
	g.setAttribute( 'class', 'pk mark ' + d.stands + ( d.main ? ' main' : '' ) + ( d.page ? '' : ' nopage' ) + ( d.lit ? ' lit' : '' ) );
	g.setAttribute( 'aria-label', d.title + ( band ? ', the band' : ', where it was' ) );
	layers.nodes.appendChild( g );
	g.appendChild( s( 'circle', { class: 'halo', r: R + 8 } ) );
	g.appendChild( s( 'circle', { class: 'ring', r: R } ) );
	const k = R / 17;
	g.appendChild( band ?
		s( 'g', { class: 'heads', transform: `scale(${ k.toFixed( 2 ) })` },
			s( 'circle', { cx: -6.5, cy: -3, r: 3.2 } ), s( 'circle', { cx: 6.5, cy: -3, r: 3.2 } ), s( 'circle', { cx: 0, cy: -5.5, r: 3.6 } ),
			s( 'path', { d: 'M-12 8c0-5 3-7 5.5-7s5.5 2 5.5 7M1 8c0-5 3-7 5.5-7s5.5 2 5.5 7M-6 8c0-6 3-8.5 6-8.5s6 2.5 6 8.5z' } ) ) :
		s( 'path', { class: 'roof', transform: `scale(${ k.toFixed( 2 ) })`, d: 'M-9 1L0-8l9 9M-6.5-1.5V8h13v-9.5M-2 8V3h4v5' } ) );
	const y = d.above ? -R - 9 : R + 17 + down( band && d.main ? 17 : 13 );
	const words = s( 'text', { x: 0, y, 'text-anchor': 'middle' }, K.clip( d.say || d.title, d.clip || 30 ) );    // say: what it's called here; clip: shorter on a phone (showScene)
	if ( !band && d.city ) {
		words.appendChild( s( 'tspan', { class: 'inst', x: 0, dy: tx( 15 ) }, K.clip( d.city, d.clip || 30 ) ) );
	}
	// the band's name is the way to its page; the venue's opens its card, where its page is (venueCard)
	g.appendChild( band && d.page ? s( 'a', { href: wikiUrl( d.page ), target: '_top', 'aria-label': d.title + ': its page on PickiPedia' }, words ) : words );
}


/** A stone as a gem, in its three colours, outside in, as arthel draws it: `k` times the size of the small ones. */
function gemOf( st, k ) {
	const gem = s( 'g', { class: 'gem', transform: `scale(${ k })` } );
	[ 7, 4.6, 2.3 ].forEach( ( r, j ) => gem.appendChild( s( 'path', { d: `M0 ${ -r }L${ r } 0L0 ${ r }L${ -r } 0Z`,
		style: 'fill:' + K.nes( st.color[ j ] ), class: j ? 'in' : 'cut' } ) ) );
	return gem;
}

/**
 * Who holds a show's set stones: their stone's gem, big, and their name under it or over it, as a picker's is;
 * how many of the show's stones they hold, where more than one. Its click is their card (holderCard).
 */
function drawHolder( g, d ) {
	const R = 16;
	g.textContent = '';
	g.setAttribute( 'class', 'pk mark holder' + ( d.picker === null ? ' nopage' : '' ) + ( d.lit ? ' lit' : '' ) );
	g.setAttribute( 'aria-label', d.name + ', who holds ' + ( d.stones.length > 1 ? d.stones.length + ' of its set stones' : 'one of its set stones' ) );
	layers.nodes.appendChild( g );
	g.appendChild( s( 'circle', { class: 'halo', r: R + 8 } ) );
	g.appendChild( gemOf( d.stones[ 0 ], 2.3 ) );
	if ( d.stones.length > 1 ) {
		g.appendChild( s( 'text', { class: 'n', x: R + 3, y: -R + 6 }, '×' + d.stones.length ) );
	}
	const y = d.below ? R + 17 + down( 13 ) : -R - 8;
	g.appendChild( s( 'a', { href: linkTo( Object.assign( {}, view, { hold: d.holder, card: true } ) ), 'aria-label': d.name + ': the set stones they hold' },
		s( 'text', { x: d.dx || 0, y, 'text-anchor': 'middle' }, d.label ) ) );
}

/**
 * A record's own art inside its ring, where its Record page names one (Justin, #connectome, 15 Nov 2026: "where
 * there is an image, let's use that"), and a show's poster (22 Nov 2026); the ring stays over it, so the colour still says how free it is. Returns
 * false where there is none; a picture that won't load gives way, and `again` draws the mark without it.
 */
function cover( g, file, R, again ) {
	if ( !file || noCover.has( file ) ) {
		return false;
	}
	const r = R - 2;
	// A show's poster from a tape is a small picture's own address (archive.org's IIIF); anything else is a wiki file.
	const src = /^https:\/\//.test( file ) ? file : FACE + encodeURIComponent( file.replace( / /g, '_' ) ) + '&width=120';
	const img = s( 'image', { class: 'face', href: src, x: -r, y: -r,
		width: 2 * r, height: 2 * r, preserveAspectRatio: 'xMidYMid slice', 'clip-path': `circle(${ r }px at ${ r }px ${ r }px)`, 'aria-hidden': 'true' } );
	img.addEventListener( 'error', () => {
		noCover.add( file );
		again();
	} );
	g.appendChild( img );
	g.appendChild( s( 'circle', { class: 'ring rim', r: R } ) );
	return true;
}

/**
 * A record's sleeve, the whole of it in its own shape, its longer side `side` (Justin, #connectome, 29 Nov 2026,
 * 20:35Z: "let's not make crop them into circles; I think it's a bad look to represent them as anything other than
 * their original shape"). Centred on the mark's own middle, or with its left edge at `left`; a frame round it is as
 * free as the piece, as a ring is. Returns its size, or null for a piece with no sleeve; a picture that won't load
 * gives way, and `again` draws the mark without it.
 */
const PILL_SLEEVE = 34;                                                      // on a line, beside what the line says: a pill is 24 tall
const sleeveOn = ( m ) => ( m && m.sleeve && m.art && !noCover.has( m.art ) ? m.sleeve : null );
function sleeveMark( g, m, side, again, left ) {
	const sl = sleeveOn( m );
	if ( !sl ) {
		return null;
	}
	const b = K.sleeveBox( sl, side ), x = left === undefined ? -b.w / 2 : left;
	const img = s( 'image', { class: 'sleeve', href: m.art, x: x.toFixed( 1 ), y: ( -b.h / 2 ).toFixed( 1 ), width: b.w, height: b.h,
		preserveAspectRatio: 'xMidYMid meet', 'aria-hidden': 'true' } );
	img.addEventListener( 'error', () => {
		noCover.add( m.art );
		again();
	} );
	g.appendChild( img );
	// the frame stands clear of the picture: nothing is drawn over a sleeve
	g.appendChild( s( 'rect', { class: 'ring rim frame', x: ( x - 2.5 ).toFixed( 1 ), y: ( -b.h / 2 - 2.5 ).toFixed( 1 ), width: b.w + 5, height: b.h + 5 } ) );
	return b;
}

/**
 * A show's set stones, as a cluster of gems centred on x, y: each a diamond in its stone's three colours, outside
 * in, as arthel draws them. Three at most, then "+n". Each says what it is to a pointer resting on it; the show's
 * note and sheet say the rest. Nothing for a piece with none. GEM times the size they were (Justin, #connectome,
 * 22 Nov 2026, 20:12Z: "the set stones need to be much, much larger"): a gem 14px across is 34.
 */
const GEM = 2.4;
const HOLDERS_MOST = 6;                                                     // the most holders a show's graph seats; the rest are on its card
const PILL_GEM = 0.6;                                                         // inside a pill: 20px tall, in a pill of 24
const gemsIn = ( n ) => gemsWide( n ) * GEM * PILL_GEM;                       // the room a pill's stones take
const gemsWide = ( n ) => ( Math.min( 3, n ) * 13 + 1 + ( n > 3 ? 18 : 0 ) );     // the cluster's width at size 1
function gems( piece, x, y, size = 1 ) {
	const all = K.stonesOf( G, piece );
	if ( !all.length ) {
		return null;
	}
	const read = G.stonesRead && G.stonesRead.block ? ` Read at Arbitrum block ${ G.stonesRead.block.toLocaleString( 'en-US' ) }.` : '';
	const k = size * GEM, left = x - gemsWide( all.length ) * k / 2;
	const g = s( 'g', { class: 'gems', transform: `translate(${ left.toFixed( 1 ) } ${ y.toFixed( 1 ) }) scale(${ k.toFixed( 2 ) })`,
		'aria-label': K.plural( all.length, 'set stone' ) } );
	all.slice( 0, 3 ).forEach( ( st, i ) => {
		const at = 7 + i * 13, gem = s( 'g', { class: 'gem', transform: `translate(${ at } 0)` },
			s( 'title', null, `Set stone #${ st.token }: ${ K.stoneSays( st ) }.${ read }` ) );
		[ 7, 4.6, 2.3 ].forEach( ( r, j ) => gem.appendChild( s( 'path', { d: `M0 ${ -r }L${ r } 0L0 ${ r }L${ -r } 0Z`,
			style: 'fill:' + K.nes( st.color[ j ] ), class: j ? 'in' : 'cut' } ) ) );
		g.appendChild( gem );
	} );
	if ( all.length > 3 ) {
		g.appendChild( s( 'text', { class: 'n', x: 41, y: tx( 3.5 ) }, '+' + ( all.length - 3 ) ) );
	}
	return g;
}

/**
 * A cut's chartifacts, as a mark on its circle's upper left (Justin, #connectome, 22 Nov 2026, 20:12Z, of "a small
 * mark on the song's own circle wherever `Chartifact of cut` names that cut": "that seems like a reasonable starting
 * place"): a leaf of staff paper with how many. It says each pass to a pointer resting on it, and goes to the song
 * page's Chartifacts. Nothing for a cut with none.
 */
function chartMark( cut, song ) {
	const charts = cut && G.songcast[ cut ] && G.songcast[ cut ].charts;
	if ( !charts || !charts.length ) {
		return null;
	}
	const says = charts.map( ( [ section, kind, picker, inst ] ) => [ section, kind ].filter( Boolean ).join( ', ' ) + ': ' + picker + ( inst ? ' (' + inst + ')' : '' ) );
	const mark = s( 'g', { class: 'charts', transform: 'translate(-36 -30) scale(1.2)' },
		s( 'title', null, K.plural( charts.length, 'chartifact' ) + ' of this cut:\n' + says.join( '\n' ) ),
		s( 'rect', { class: 'leaf', x: -10, y: -12, width: 20, height: 24, rx: 2 } ),
		s( 'path', { class: 'staff', d: 'M-6 -6h12M-6 -3h12M-6 0h12M-6 3h12M-6 6h12' } ),
		s( 'circle', { class: 'count-bg', cx: 9, cy: 10, r: 7.5 } ),
		s( 'text', { class: 'count', x: 9, y: 13, 'text-anchor': 'middle' }, String( charts.length ) ) );
	return G.songs[ song ] ? s( 'a', { href: pageUrl( 'Song:' + song ) + '#Chartifacts', target: '_top', 'aria-label': K.plural( charts.length, 'chartifact' ) + ' of ' + song }, mark ) : mark;
}

/** Where you are in your rabbithole: a ring round the song on now, in the colour of playing, that breathes while it
 *  plays (Justin, #connectome, 17 Dec 2026, 00:19Z: "make it super clear where you are"). */
function hereRing( g, d, R ) {
	if ( d.here ) {
		g.appendChild( s( 'circle', { class: 'here' + ( d.here > 1 ? ' on' : '' ), r: R + 9 } ) );
	}
}

/**
 * Is a line's green the soundboard's (K.boardNight)? A strand is one show, and goes by that show's tape; a whole tie by
 * the best of its nights (K.boardTie); a spoke of a show, which is no tie, says for itself (`board`).
 */
function boardLine( d ) {
	if ( d.board !== undefined || d.stands === 'thread' || !d.tie ) {
		return !!d.board;
	}
	if ( d.hue ) {
		return false;
	}
	return d.strand ? K.shade( G.music[ d.e.m ], d.e.how ) === 'ps' && K.offBoard( G.music[ d.e.m ] ) : K.boardTie( d.tie, G.music );
}

/** A circle that is a piece of music: a ring as free as the piece is, and inside it what kind of piece. */
function drawPiece( g, d ) {
	const pc = M( d.piece ), c = K.called( G, pc );
	g.textContent = '';
	g.setAttribute( 'class', 'pk mu ' + d.kind + ' t' + G.music[ pc.m ].tier + ( pc.kind === 'show' ? ' sh' : '' ) + ( K.boardNight( G, pc ) ? ' sb' : '' ) + ( d.lit ? ' lit' : '' ) );
	g.setAttribute( 'aria-label', [ c.name, c.sub ].filter( Boolean ).join( ', ' ) );
	( d.kind === 'dot' ? layers.dots : layers.nodes ).appendChild( g );
	if ( d.kind === 'dot' ) {
		g.appendChild( s( 'circle', { class: 'halo', r: coarse ? 15 : Math.max( 12, d.r + 7 ) } ) );
		g.appendChild( s( 'circle', { class: 'bead', r: d.r } ) );
		const bg = gems( d.piece, 0, -d.r - 14, 0.6 );                // over the bead
		if ( bg ) {
			g.appendChild( bg );
		}
		return;
	}
	// A record with a sleeve is its sleeve, whole and in its own shape, a little bigger than a ring, since a ring's
	// corners are cut off and a sleeve's are not; half its longer side stands where a ring's radius does.
	const sl = sleeveOn( G.music[ pc.m ] );
	const R = d.big ? ( d.big > 1 ? d.big : 30 ) : ( sl ? ( d.kind === 'subject' ? 32 : 19 ) : ( d.kind === 'subject' ? 24 : 15 ) );     // big: a number is the radius (a show's poster)
	const gl = glyph( c.glyph );
	gl.setAttribute( 'transform', `scale(${ d.kind === 'subject' ? 1.9 : 1.25 })` );
	if ( sl ) {
		g.classList.add( 'sleeved' );
		hereRing( g, d, R * 1.42 );                                  // round its corners
		g.appendChild( s( 'rect', { class: 'halo', x: -R - 8, y: -R - 8, width: 2 * R + 16, height: 2 * R + 16 } ) );
		sleeveMark( g, G.music[ pc.m ], 2 * R, () => draw.node( g, d ) );
	} else {
		hereRing( g, d, R );
		g.appendChild( s( 'circle', { class: 'halo', r: R + 8 } ) );
		g.appendChild( s( 'circle', { class: 'ring', r: R } ) );
		if ( !cover( g, G.music[ pc.m ].art, R, () => draw.node( g, d ) ) ) {
			g.appendChild( gl );
		}
	}
	const cg = d.gemsOff ? null : gems( d.piece, R * 0.75, -R - 6, d.kind === 'subject' ? 1 : 0.75 );   // on the circle's upper right; in its own graph, its holders have them
	if ( cg ) {
		g.appendChild( cg );
	}
	if ( d.bare ) {                                              // the headline names this one
		return;
	}
	if ( d.step !== undefined ) {                                // a step of a walk: named as the walk's layout hangs it
		stepLabel( g, d, R, c.name );
		return;
	}
	const y = d.below ? R + 17 + down( d.kind === 'subject' ? 17 : 13 ) : ( d.sub ? -R - 7 - tx( 14 ) : -R - 8 );
	const said = s( 'text', { x: d.dx || 0, y, 'text-anchor': 'middle' }, d.label );
	const name = s( 'a', { href: linkTo( { m: d.piece } ), 'aria-label': 'Go to ' + c.name }, said );
	const under = d.sub ? s( 'text', { class: 'sub', x: d.sdx || 0, y: y + tx( 14 ), 'text-anchor': 'middle' }, d.sub ) : null;
	if ( under && !d.taped ) {
		name.appendChild( under );
	}
	g.appendChild( name );
	if ( under && d.taped ) {                                    // how its night was taped is on it: a way to all its taper wrote (pieceZoom)
		g.appendChild( s( 'a', { class: 'taped', href: linkTo( { m: d.piece, card: true } ), 'aria-label': d.sub.replace( / \u203a$/, '' ) + ': all its taper wrote' }, under ) );
	}
	if ( d.play ) {
		g.appendChild( playChip( ( d.dx || 0 ) + drawnWide( said, d.label, d.kind === 'subject' ? FONT.own : FONT.piece ) / 2 + 5, y - tx( 4.5 ), d.play, pc.song, d.playSay ) );
	} else if ( d.watch ) {                                      // no tape of it, and a video: watched here, over the graph
		g.appendChild( watchChip( ( d.dx || 0 ) + drawnWide( said, d.label, d.kind === 'subject' ? FONT.own : FONT.piece ) / 2 + 5, y - tx( 4.5 ), d.watch, watchName( G.music[ pc.m ], c.name ) ) );
	}
}

/** A picker on a line between two pieces: a tag with their name, and how many more are on both. */
function drawTag( g, d ) {
	const p = d.id !== null && d.id >= 0 ? P( d.id ) : { name: d.label, page: '' };
	g.textContent = '';
	g.setAttribute( 'class', 'pill tag' + ( d.lit ? ' lit' : '' ) + ( p.page ? '' : ' nopage' ) );
	g.setAttribute( 'aria-label', p.name + ( d.id !== null && d.id >= 0 ? instOf( d.id ) : '' ) + ( d.who.length > 1 ? ' and ' + K.plural( d.who.length - 1, 'other' ) : '' ) );
	layers.pills.appendChild( g );
	if ( coarse ) {
		g.appendChild( s( 'rect', { class: 'reach', x: -d.w / 2 - 4, y: -21, width: d.w + 8, height: 42 } ) );
	}
	g.appendChild( s( 'rect', { x: -d.w / 2, y: -11.5, width: d.w, height: 23, rx: 5 } ) );
	g.appendChild( s( 'circle', { class: 'dot' + ( p.page ? '' : ' hollow' ), cx: -d.w / 2 + 11, cy: 0, r: 3.6 } ) );
	const t = s( 'text', { x: -d.w / 2 + 20, y: tx( 4.3 ) }, d.label );
	if ( d.extra ) {
		t.appendChild( s( 'tspan', { class: 'n' }, d.extra ) );
	}
	g.appendChild( d.id !== null && d.id >= 0 ? s( 'a', { href: linkTo( { a: d.id } ), 'aria-label': 'Go to ' + p.name }, t ) : t );
}

const draw = {
	node( g, d ) {
		if ( d.stands === 'piece' ) {
			drawPiece( g, d );
			return;
		}
		if ( d.stands === 'loose' ) {                                // a song of the walk the graph has no cut for: its name, and nothing vouched for
			g.textContent = '';
			g.setAttribute( 'class', 'pk mu named t0' + ( d.lit ? ' lit' : '' ) );
			g.setAttribute( 'aria-label', d.label + ', a song' );
			layers.nodes.appendChild( g );
			hereRing( g, d, 15 );
			g.appendChild( s( 'circle', { class: 'halo', r: 23 } ) );
			g.appendChild( s( 'circle', { class: 'ring', r: 15 } ) );
			const gl = glyph( 'track' );
			gl.setAttribute( 'transform', 'scale(1.25)' );
			g.appendChild( gl );
			stepLabel( g, d, 15, d.label );
			return;
		}
		if ( d.stands === 'act' || d.stands === 'venue' ) {          // a show's band with no one leader, or where it was (showScene)
			drawShowMark( g, d );
			return;
		}
		if ( d.stands === 'holder' ) {                               // who holds a show's set stone (showScene)
			drawHolder( g, d );
			return;
		}
		if ( d.stands === 'page' ) {                                 // a page's own graph: the page in the middle, its name a way to it
			g.textContent = '';
			g.setAttribute( 'class', 'pk page' );
			g.setAttribute( 'aria-label', d.title + ', a page' );
			layers.nodes.appendChild( g );
			g.appendChild( s( 'circle', { class: 'halo', r: 32 } ) );
			g.appendChild( s( 'circle', { class: 'ring', r: 24 } ) );
			g.appendChild( s( 'g', { class: 'sheet', transform: 'scale(1.2)' },
				s( 'path', { class: 'leaf', d: 'M-7 -11 h9 l5 5 v17 h-14 z' } ),
				s( 'path', { class: 'writ', d: 'M2 -11 v5 h5 M-4 -1 h8 M-4 3 h8 M-4 7 h5' } ) ) );
			g.appendChild( s( 'a', { href: pageUrl( d.title ), target: '_top', 'aria-label': 'The page: ' + d.title },
				s( 'text', { y: 46 + down( 17 ), 'text-anchor': 'middle' }, K.clip( d.title, 30 ) ) ) );
			return;
		}
		if ( d.stands === 'band' ) {                                 // a band in the middle of its own graph (bandScene)
			g.textContent = '';
			g.setAttribute( 'class', 'pk page band' );
			g.setAttribute( 'aria-label', d.title + ', a band' + ( d.span ? ', ' + d.span : '' ) );
			layers.nodes.appendChild( g );
			g.appendChild( s( 'circle', { class: 'halo', r: 32 } ) );
			g.appendChild( s( 'circle', { class: 'ring', r: 24 } ) );
			g.appendChild( s( 'g', { class: 'sheet', transform: 'scale(2.2)' }, glyph( 'era' ) ) );
			const ny = d.nameY !== undefined ? d.nameY : 46 + down( 17 );   // under its fan, where that is under it (bandWayScene)
			g.appendChild( s( 'a', { href: pageUrl( d.title ), target: '_top', 'aria-label': 'The band\'s page: ' + d.title },
				s( 'text', { y: ny, 'text-anchor': 'middle' }, K.clip( d.title, 30 ) ) ) );
			if ( d.span ) {                                          // which of its lineups is round it
				g.appendChild( s( 'text', { class: 'span', y: ny + tx( INST_LH + 2 ), 'text-anchor': 'middle' }, d.span ) );
			}
			if ( d.hear ) {
				g.appendChild( hearButton( d.hear, ny + ( d.span ? tx( INST_LH + 2 ) : 0 ) + HEAR.gap ) );
			}
			return;
		}
		if ( d.stands === 'song' ) {
			g.textContent = '';
			g.setAttribute( 'class', 'pk song t' + ( d.tier || 0 ) );
			g.setAttribute( 'aria-label', d.title + ', a song' + ( d.of ? ' of ' + d.of : '' ) );
			layers.nodes.appendChild( g );
			g.appendChild( s( 'circle', { class: 'halo', r: 32 } ) );
			g.appendChild( s( 'circle', { class: 'ring', r: 24 } ) );
			if ( !cover( g, d.cuts && d.cuts[ 0 ] ? d.cuts[ 0 ].art : '', 24, () => draw.node( g, d ) ) ) {
				const gl = glyph( 'track' );
				gl.setAttribute( 'transform', 'scale(1.9)' );
				g.appendChild( gl );
			}
			const to = d.cut ? '/rabbithole/?track=' + encodeURIComponent( d.cut ) : '';
			// Named, as every middle is (Justin, #connectome, 15 Nov 2026), over whatever of the web runs under the name.
			g.appendChild( s( 'a', { href: G.songs[ d.title ] ? pageUrl( 'Song:' + d.title ) : linkTo( { s: d.title, cut: d.cut } ),
				'aria-label': 'About ' + d.title }, s( 'text', { x: d.dx || 0, y: d.above ? -40 : 46 + down( 17 ), 'text-anchor': 'middle' }, d.label || K.clip( d.title, 30 ) ) ) );
			if ( d.of && !d.above ) {                                // whose it is, on a line of its own under the name (songScene)
				g.appendChild( s( 'text', { class: 'of', x: d.dx || 0, y: 46 + down( 17 ) + tx( INST_LH + 3 ), 'text-anchor': 'middle' }, '(' + K.clip( d.of, 40 ) + ')' ) );
			}
			if ( to ) {
				g.appendChild( playChip( 28, 0, to, d.title ) );
			}
			const ch = chartMark( d.cut, d.title );
			if ( ch ) {
				g.appendChild( ch );
			}
			return;
		}
		const p = P( d.id );
		// On a song's ring the instrument is the cut's own (magent, #connectome, 15 Nov 2026: Skyler Golden
		// played bass on August, however his page says guitar); the icon tries it and falls back to a dot.
		const onCut = d.song !== undefined && d.cutOf;
		const inst = onCut ? ( d.cutOf.icon || '' ) : p.inst;
		g.textContent = '';
		g.setAttribute( 'class', 'pk ' + d.kind + ( p.page ? '' : ' nopage' ) + ( d.lit ? ' lit' : '' ) );
		g.setAttribute( 'aria-label', p.name + ( onCut && d.cutOf.role ? ' · ' + d.cutOf.role : instOf( d.id ) ) );
		( d.kind === 'dot' ? layers.dots : layers.nodes ).appendChild( g );
		if ( d.kind === 'dot' ) {
			// a bead on a strand of the rainbow has others close over and under it: its ground is kept to itself
			g.appendChild( s( 'circle', { class: 'halo', r: d.tight ? d.r + 3 : ( coarse ? 15 : Math.max( 12, d.r + 7 ) ) } ) );
			g.appendChild( s( 'circle', { class: 'dot' + ( p.page ? '' : ' hollow' ), r: d.r } ) );
			if ( d.label && d.at ) {                                 // a bead's own name, small (nameBeads)
				g.appendChild( s( 'text', { class: 'bead-name', x: d.at.x, y: d.at.y, 'text-anchor': d.at.anchor }, d.label ) );
			}
			return;
		}
		// Their own picture, where their page gives one, in place of the rabbit or the instrument (Justin,
		// #connectome, 15 Nov 2026); the note still says what they play. A picture that won't load gives way
		// to what would have been there.
		const face = d.kind !== 'far' && p.img ? p.img : '';
		const marked = d.kind !== 'far' && ( d.rabbit || inst || face );	// a ring with something in it, or a plain dot
		const R = d.kind === 'subject' ? ( face ? 26 : ( marked ? 22 : 13 ) ) : ( d.kind === 'far' ? 5.5 : ( face ? 16 : ( marked ? 14 : 9 ) ) );
		g.appendChild( s( 'circle', { class: 'halo', r: R + 8 } ) );
		if ( face ) {
			const img = s( 'image', { class: 'face', href: FACE + encodeURIComponent( face.replace( / /g, '_' ) ) + '&width=120', x: -R, y: -R, width: 2 * R, height: 2 * R,
				preserveAspectRatio: 'xMidYMid slice', 'clip-path': `circle(${ R }px at ${ R }px ${ R }px)`, 'aria-hidden': 'true' } );
			img.addEventListener( 'error', () => {
				p.img = '';
				draw.node( g, d );
			} );
			g.appendChild( s( 'circle', { class: 'ring', r: R } ) );
			g.appendChild( img );
			g.appendChild( s( 'circle', { class: 'ring rim', r: R } ) );
		} else if ( d.rabbit ) {
			g.appendChild( s( 'circle', { class: 'ring', r: R } ) );
			g.appendChild( rabbit( 0.95 ) );
		} else if ( inst ) {
			const size = R * 1.42;
			const img = s( 'image', { href: ICON + encodeURIComponent( inst.replace( / /g, '_' ) ) + '.png&width=120', x: -size / 2, y: -size / 2,
				width: size, height: size, 'aria-hidden': 'true' } );
			img.addEventListener( 'error', () => {
				img.replaceWith( s( 'circle', { class: 'dot', r: 4 } ) );
			} );
			g.appendChild( s( 'circle', { class: 'ring', r: R } ) );
			g.appendChild( img );
		} else {
			g.appendChild( s( 'circle', { class: 'dot big' + ( p.page ? '' : ' hollow' ), r: R } ) );
		}
		if ( d.stone ) {                                             // on a show's stage, and holding one of its set stones (showScene): its gem, the way to their card
			g.appendChild( s( 'a', { class: 'hold-stone', href: linkTo( Object.assign( {}, view, { hold: d.stone.holder, card: true } ) ), 'data-hold': d.stone.holder,
				'aria-label': p.name + ': the set stones they hold' },
			s( 'g', { transform: `translate(${ ( R + 11 ).toFixed( 1 ) } ${ ( -R * 0.25 ).toFixed( 1 ) })` }, gemOf( d.stone.stones[ 0 ], 1.6 ) ) ) );   // beside the mark, clear of its name
		}
		if ( d.bare ) {                                              // the headline names this one
			return;
		}
		const big = d.kind === 'subject';
		const label = d.label || K.clip( p.name, NAME_MOST );
		const at = d.at ? { x: d.at.x, y: d.at.y, 'text-anchor': d.at.anchor } :   // where the scene found it room (K.beside)
			d.side === 'left' ? { x: -R - 12, y: tx( 6 ), 'text-anchor': 'end' } :
				d.side === 'right' ? { x: R + 12, y: tx( 6 ), 'text-anchor': 'start' } :
					// the middle's name tucked in tight, its top just over the circle's rim, clear of the pills on the
					// lines out of it (Justin, #connectome, 15 Nov 2026)
					{ x: d.dx || 0, y: d.below ? R + ( big ? 10 + down( 17 ) : 18 + down( 14 ) ) : -R - 8, 'text-anchor': 'middle' };
		const text = s( 'text', at, label );
		// what they play, on a line under the name: the song on now may change it (fxApply). A name over its mark goes up a
		// line for it, one beside its mark half a line, one under it stays.
		if ( d.label2 ) {                                            // the rest of a name one line won't hold (twoLines)
			const lh = NAME_LH[ big ? 'subject' : 'named' ];
			text.appendChild( s( 'tspan', { class: 'l2', x: at.x, dy: tx( lh ) }, d.label2 ) );
			text.dataset.rise = d.at ? 0 : ( d.side ? ( d.grows === 'up' ? lh : ( d.grows === 'down' ? 0 : lh / 2 ) ) : ( d.below ? 0 : lh ) );
		}
		text.dataset.y = at.y;
		text.dataset.up = d.at || d.below ? 0 : ( d.side ? INST_LH / 2 : INST_LH );
		instLine( text, d.inst || '' );
		g.appendChild( s( 'a', { href: linkTo( { a: d.id } ), 'aria-label': 'Go to ' + p.name }, text ) );
		if ( d.play && big && !d.at && !d.side ) {                   // their music, by their name (pickerPlay)
			g.appendChild( playChip( ( d.dx || 0 ) + drawnWide( text, label, FONT.subject ) / 2 + 6, at.y - tx( 5.5 ), d.play, '', d.playSay ) );
		}
	},
	line( g, d ) {
		if ( d.stands === 'holding' ) {                              // a show to who holds one of its stones: dotted, the stone's colour, no tie
			g.textContent = '';
			g.setAttribute( 'class', 'ln holding quiet' + ( d.o ? '' : ' unseen' ) );
			layers.faint.appendChild( g );
			g.appendChild( s( 'path', { class: 'hold', style: 'stroke:' + d.colour } ) );
			g.appendChild( s( 'path', { class: 'hit' } ) );
			return;
		}
		if ( d.stands === 'thread' && d.role === 'path' ) {          // the rabbithole's path through this graph: a band under the lines (pathOver)
			g.textContent = '';
			g.setAttribute( 'class', 'ln path ' + d.path + ( d.warp ? ' warp' : '' ) + ' quiet' );
			layers.faint.insertBefore( g, layers.faint.firstChild );
			g.append( ...( d.path === 'behind' && !d.warp ? dug() : [] ) );
			g.appendChild( s( 'path', { class: 'band' } ) );         // (rabbits run along it, the way the music goes: rabbitsOut)
			g.appendChild( s( 'path', { class: 'hit' } ) );
			return;
		}
		if ( d.role === 'ground' ) {                                 // the ground of a fork that is a band: under every line (K.forkGround)
			g.textContent = '';
			g.setAttribute( 'class', 'ln ground quiet' );
			layers.faint.insertBefore( g, layers.faint.firstChild );
			g.appendChild( s( 'path', { class: 'lawn' } ) );
			return;
		}
		if ( d.stands === 'thread' ) {                               // pickers, between two pieces: ink, thicker the more of them
			g.textContent = '';
			g.setAttribute( 'class', 'ln th ' + ( d.role === 'web' || d.role === 'road' ? d.role + ' ' : '' ) + ( d.warp ? 'warp ' : '' ) + ( d.quiet ? 'quiet' : '' ) + ( d.o ? '' : ' unseen' ) );
			( d.quiet ? layers.faint : layers.lines ).appendChild( g );
			g.append( ...( d.behind && !d.warp ? dug() : [] ) );
			g.appendChild( s( 'path', { class: 'core th' + ( d.emph ? ' on' : '' ),
				'stroke-width': ( d.role === 'web' ? Math.max( 1, d.w * 0.28 ) : d.w + ( d.emph ? 1 : 0 ) ).toFixed( 1 ) } ) );
			g.appendChild( s( 'path', { class: 'hit' } ) );
			return;
		}
		// A strand between two pickers is one thing they share, and is marked as that thing is; any other line, as all of it.
		// and coloured by what kind of thing that is (K.shade): a Permanent track gold, a Permanent show green, a Full
		// track blue, a Full show ink, the rest dotted; each kind a little lighter than the one before it, so what comes
		// first is still what is seen first. Gold is a step further ahead of the rest than it was (Justin, 28 Nov 2026,
		// 00:52Z: "make the gold lines a little bolder"): a quarter heavier, thick and thin
		// hue: a line that is no tie, given its own (who is on the song or show, or in the band, in the middle: a braid in ink, ON_IT)
		const hue = d.hue || ( d.strand ? K.shade( G.music[ d.e.m ], d.e.how ) : K.tieShade( d.tie, G.music ) );
		const gold = hue === 'pt' || hue === 'ps';                   // a Permanent Release: lit, it glows
		const board = boardLine( d );                                // a show off the soundboard: its green a little yellower (.sb)
		// 'pr', 'fr': a record shared and no more, in the record's colour and dashed (connectome.css), as light as the lightest
		const cls = hue === 't0' ? 't0' : 't1 ' + hue;
		const heft = { pt: 0.78, ps: 0.54, ft: 0.47, fs: 0.42, pr: 0.42, fr: 0.42, pd: 0.42, t0: 0.42, mb: 0.6, rl: 0.6 }[ hue ];
		g.textContent = '';
		const far = d.role === 'far', fine = d.role === 'web' || far || d.fine;
		g.setAttribute( 'class', 'ln ' + ( fine ? 'fine ' : '' ) + ( d.role === 'web' ? 'web ' : '' ) + ( far ? 'far ' : '' ) + ( d.strand ? 'strand ' : '' ) + ( d.quiet ? 'quiet' : '' ) + ( d.o ? '' : ' unseen' ) + ( lensed( d ) ? ' inl' : '' ) + ( board ? ' sb' : '' ) );
		( d.quiet ? layers.faint : layers.lines ).appendChild( g );
		if ( hue === RAIL ) {                                        // the show, whose it was and where: two rules side by side, of a piece (RAIL)
			g.appendChild( s( 'path', { class: 'core t1 rl tw', style: '--w:' + ( d.w > 2.5 ? 4.6 : 3.8 ) } ) );
			g.appendChild( s( 'path', { class: 'core rl in tw', style: '--w:' + ( d.w > 2.5 ? 2.2 : 1.8 ) } ) );
		} else if ( hue === ON_IT && !d.pts ) {                      // on it, or in it: two strands of ink, braided (plait; put() gives each its shape)
			const k = d.w > 2.5 && !fine ? 1.3 : 1, st = { style: '--w:' + ( fine ? 0.7 : k > 1 ? 1.1 : 0.9 ) };
			for ( const side of [ 1, -1 ] ) {
				const strand = s( 'path', Object.assign( { class: 'core t1 mb tw' + ( d.kin && d.kin !== 't0' ? ' k-' + d.kin : '' ) }, st ) );
				strand.plait = { side, k };
				g.appendChild( strand );
			}
		} else if ( fine ) {                                         // the web, the ways on, the rest of the company: the same marks, half as heavy
			// each kind a little lighter than the one before it, the thinnest of them too: a blue line is never the lesser of
			// an ink one. The stylesheet draws every .core 2px wide whatever is asked here; a Full line's width is handed
			// to it as --w (.core.tw), so the order holds among the lines that have a colour
			const lean = { pt: 1.9, ps: 1.3, ft: 1.15, fs: 1, pr: 1, fr: 1, pd: 1, mb: 1.2 }[ hue ];
			const fw = ( cls === 't0' ? 1.3 : lean * Math.max( far ? 1.5 : 1.1, d.w * ( far ? 0.42 : 0.32 ) ) ).toFixed( 1 );
			g.appendChild( s( 'path', Object.assign( { class: gold ? 'thread ' + hue : 'core ' + cls + ( cls === 't0' ? '' : ' tw' ), 'stroke-width': fw },
				gold || cls === 't0' ? {} : { style: '--w:' + fw } ) ) );
		} else if ( gold && d.emph ) {                               // the one that's lit: its colour, with ink down the middle
			g.appendChild( s( 'path', { class: 'glow ' + hue, 'stroke-width': ( d.w + 7 ).toFixed( 1 ) } ) );
			g.appendChild( s( 'path', { class: 'core t2', 'stroke-width': Math.max( 1.8, d.w * 0.42 ).toFixed( 1 ) } ) );
		} else if ( gold ) {                                         // a gold thread, or a green one
			g.appendChild( s( 'path', { class: 'thread ' + hue, 'stroke-width': Math.max( hue === 'pt' ? 2.8 : 2, d.w * heft ).toFixed( 1 ) } ) );
		} else {
			const cw = ( cls === 't0' ? 1.6 : Math.max( hue === 'ft' ? 1.7 : 1.4, d.w * ( d.emph ? 0.6 : heft ) ) ).toFixed( 1 );
			g.appendChild( s( 'path', Object.assign( { class: 'core ' + cls + ( cls === 't0' ? '' : ' tw' ), 'stroke-width': cw }, cls === 't0' ? {} : { style: '--w:' + cw } ) ) );
		}
		g.appendChild( s( 'path', { class: 'hit' } ) );
	},
	pill( g, d ) {
		if ( d.tag ) {
			drawTag( g, d );
			return;
		}
		if ( d.stands === 'rate' ) {                                 // the listener's dials, under the song on now (addDials)
			drawDials( g, d );
			return;
		}
		if ( d.stands === 'nowsong' ) {                              // the song on now, under its show's tape (showScene)
			g.textContent = '';
			g.setAttribute( 'class', 'pill nowsong' + ( d.lit ? ' lit' : '' ) );
			g.setAttribute( 'aria-label', 'On now: ' + d.label.replace( /^▶ /, '' ) );
			layers.pills.appendChild( g );
			g.appendChild( s( 'text', { x: 0, y: 0, 'text-anchor': 'middle' }, d.label ) );
			return;
		}
		if ( d.stands === 'forkband' ) {                             // a fork that is a band: its name, by the band's own mark (bandOver)
			g.textContent = '';
			g.setAttribute( 'class', 'pill forkband' + ( d.small ? ' small' : '' ) );
			g.setAttribute( 'aria-label', d.band + ', a band' );
			layers.pills.appendChild( g );
			// (small: in a hop's rainbow, where the names are smaller and the next one is a row away: crewSaid)
			const up = d.label2 ? tx( ( d.small ? CREW_LH : BAND_LH ) / 2 ) : 0;               // two lines: the first moves up by half of one, the second goes under
			const foot = tx( d.small ? 4.6 : 6 ), left = -d.w / 2 + ( d.small ? CREW_MARK : BAND_MARK );
			const [ y0, high ] = d.small ? ( coarse ? [ -14, 28 ] : [ -tx( 9 ), tx( 18 ) ] ) : ( coarse ? [ -24, 38 ] : [ -tx( 12 ), tx( 21 ) ] );
			g.appendChild( s( 'rect', { class: 'reach', x: -d.w / 2 - 4, y: y0 - up, width: d.w + 8, height: high + 2 * up } ) );
			const mark = glyph( 'era' );
			mark.setAttribute( 'transform', `translate(${ -d.w / 2 + ( d.small ? 7 : 9 ) } ${ -up }) scale(${ d.small ? 0.95 : 1.15 })` );
			g.appendChild( mark );
			g.appendChild( s( 'text', { x: left, y: foot - up }, d.label ) );
			if ( d.label2 ) {
				g.appendChild( s( 'text', { x: left, y: foot + up }, d.label2 ) );
			}
			return;
		}
		if ( d.stands === 'roadname' ) {                             // who a road not taken goes by, at its bead
			g.textContent = '';
			g.setAttribute( 'class', 'pill rn' + ( d.shy ? ' shy' : '' ) );
			layers.pills.appendChild( g );
			g.appendChild( s( 'text', { x: 0, y: 0, 'text-anchor': d.anchor }, d.label ) );
			return;
		}
		if ( d.stands === 'day' ) {                                  // a day of the walk, heading its songs
			g.textContent = '';
			g.setAttribute( 'class', 'day' );
			layers.pills.appendChild( g );
			g.appendChild( s( 'text', { x: 0, y: 0 }, d.label ) );
			return;
		}
		g.textContent = '';
		g.setAttribute( 'class', 'pill ' + ( d.more ? 'more' : 't' + d.tier ) + ( d.piece !== undefined && M( d.piece ) && M( d.piece ).kind === 'show' ? ' sh' : '' )
			+ ( d.piece !== undefined && K.boardNight( G, M( d.piece ) ) ? ' sb' : '' ) + ( d.lit ? ' lit' : '' ) + ( d.shy ? ' shy' : '' ) + ( d.piece !== undefined && M( d.piece ) && K.inLens( G.music[ M( d.piece ).m ] ) ? ' inl' : '' ) );
		layers.pills.appendChild( g );
		const half = pillHalf( d ), up = d.byline ? 0.4 * half : 0;  // two lines: its name moves up, whose it is goes under
		if ( d.byline ) {
			g.classList.add( 'two' );
		}
		if ( coarse ) {                                              // more to land on than can be seen
			g.appendChild( s( 'rect', { class: 'reach', x: -d.w / 2 - 4, y: -half - 9, width: d.w + 8, height: 2 * half + 18 } ) );
		}
		g.appendChild( s( 'rect', { x: -d.w / 2, y: -half, width: d.w, height: 2 * half, rx: Math.min( half, 14 ) } ) );
		if ( d.more ) {
			g.appendChild( s( 'text', { x: 0, y: tx( 4.3 ), 'text-anchor': 'middle' }, d.label ) );
			return;
		}
		// its record's sleeve on the line, whole, at the head of what the line says; else the mark of what kind of piece it is
		const sleeve = d.piece !== undefined && M( d.piece ) ? sleeveMark( g, G.music[ M( d.piece ).m ], PILL_SLEEVE, () => draw.pill( g, d ), -d.w / 2 ) : null;
		if ( sleeve ) {
			g.classList.add( 'sleeved' );
		} else {
			const gl = glyph( d.glyph );
			gl.setAttribute( 'transform', `translate(${ -d.w / 2 + 14 } 0)` );
			g.appendChild( gl );
		}
		// "8 tracks" ("(8)" in a tight spot): the ones of a record these two are on together; "+n", the others beside a song
		// of it. A mark of its own: its click lists them under it (openDrop).
		const plus = spreads( d ) ? /^(.*\S)\s(\+\d+|· \d+ tracks|\(\d+\))$/.exec( d.label ) : null;
		const t = s( 'text', { x: -d.w / 2 + ( sleeve ? sleeve.w + 6 : 25 ), y: tx( 4.3 ) - up }, plus ? plus[ 1 ] + ' ' : d.label );
		if ( plus ) {
			const n = s( 'tspan', { class: 'plus' }, plus[ 2 ] );
			n.appendChild( s( 'title', null, `All ${ d.e.songs.length } tracks ${ first( d.u ) } and ${ first( d.v ) } share on it` ) );
			t.appendChild( n );
		}
		g.appendChild( t );
		if ( d.byline ) {
			g.appendChild( s( 'text', { class: d.wrap ? 'by wrap' : 'by', x: -d.w / 2 + ( sleeve ? sleeve.w + 6 : 25 ), y: tx( 4 ) + 0.45 * half }, d.byline ) );
		}
		if ( d.play ) {                                              // a track that plays: the rabbit takes you there
			g.appendChild( playChip( d.w / 2 - 37, 0, d.play, d.song, d.glyph === 'record' ? 'Play this record in Rabbithole' : undefined ) );
		} else if ( d.watch ) {                                      // a video of it: watched here, over the graph
			g.appendChild( watchChip( d.w / 2 - 37, 0, d.watch, watchName( G.music[ d.e.m ], K.called( G, M( K.pieceFor( G, d.e ) ) ).name ) ) );
		}
		// inside the pill, at its right end, as tall as it is (pillsFor gave them the room)
		const n = d.piece !== undefined ? K.stonesOf( G, d.piece ).length : 0;
		const pg = n ? gems( d.piece, d.w / 2 - 6 - gemsIn( n ) / 2, 0, PILL_GEM ) : null;
		if ( pg ) {
			g.appendChild( pg );
		}
		// A Defective Release's pill says so, where pillsFor gave the word its room (a pill sized any other way keeps to its name).
		const said = ( sleeve ? sleeve.w + 6 : 25 ) + Math.max( wide( d.label, FONT.pill ), d.byline ? wide( d.byline, FONT.sub ) : 0 );
		if ( d.piece !== undefined && M( d.piece ) && K.defective( G.music[ M( d.piece ).m ] ) && said + flawWide() <= d.w + 1 ) {
			g.classList.add( 'df' );
			const fl = s( 'text', { class: 'flaw', x: d.w / 2 - 10, y: tx( 4 ), 'text-anchor': 'end' }, FLAW );
			fl.appendChild( s( 'title', null, 'A Defective Release: a record a source lists that nothing here plays, with no DRM-free release of its artist\'s known. Drawn as a last resort' ) );
			g.appendChild( fl );
		}
	}
};

/*
 * A pill's "+n", opened: the tracks two pickers share on that record, listed right under it, the graph staying where
 * it is (Justin, #connectome, 23 Nov 2026, 18:30Z: "The behavior of "+<n>" in song pills is counter-intuitive - I think
 * it makes more sense for the graph to stay put and just drop down the list of items right there. If there are more
 * than a certain number ... then have a "more..." which will go to the rainbow chart (ie, the current behavior)").
 * Each track goes to it, as its pill would; as many as the room under the pill holds, eight at most, and past that
 * "more…" to the rainbow. Escape, a click outside it, or the graph moving puts it away.
 */
const DROP_MOST = 8, DROP_ROW = 34;
function openDrop( d, pill ) {
	const el = $( 'drop' ), stage = $( 'stage' ).getBoundingClientRect(), at = pill.getBoundingClientRect();
	const below = stage.bottom - at.bottom - 12, above = at.top - stage.top - 12, down = below >= Math.min( above, 4 * DROP_ROW ) || below >= above;
	const fits = Math.max( 3, Math.floor( ( ( down ? below : above ) - 16 ) / DROP_ROW ) );
	const songs = d.e.songs, most = Math.min( DROP_MOST, fits );
	const shown = songs.length > most ? songs.slice( 0, most - 1 ) : songs;
	const m = G.music[ d.e.m ];
	const row = ( song ) => {
		const piece = K.pieceFor( G, Object.assign( {}, d.e, { songs: [ song, ...songs.filter( ( x ) => x !== song ) ], rec: false } ) );
		const by = K.authorsOf( G, song ), who = by === null ? '' : ( by === K.TRAD ? 'trad.' : by.join( ' & ' ) );
		const b = h( 'button', { type: 'button', role: 'menuitem', class: 'drop-song', title: 'Go to ' + song,
			onclick: () => {
				closeDrop();
				go( { m: piece, hand: [ d.u, d.v ] } );
			} }, h( 'span', { class: 'drop-name' }, song ), who ? h( 'i', { class: 'drop-by' }, who ) : null );
		const to = K.playOf( G, m, song );
		return h( 'li', { role: 'none' }, b, to ? h( 'a', { class: 'drop-play', href: HOME + to, target: '_top', title: 'Play ' + song + ' in Rabbithole',
			'aria-label': 'Play ' + song + ' in Rabbithole' }, '▶' ) : null );
	};
	const items = shown.map( row );
	if ( shown.length < songs.length ) {
		items.push( h( 'li', { role: 'none' }, h( 'button', { type: 'button', role: 'menuitem', class: 'drop-more',
			title: `All ${ songs.length } tracks ${ first( d.u ) } and ${ first( d.v ) } share on it, spread out between them`,
			onclick: () => {
				closeDrop();
				spreadOut( d );
			} }, `more… (all ${ songs.length })` ) ) );
	}
	el.replaceChildren( h( 'p', { class: 'drop-head' }, K.plural( songs.length, 'track' ) + ' on ' + K.clip( m.title || m.key, 40 ) ), h( 'ul', null, ...items ) );
	el.hidden = false;
	const w = el.offsetWidth, x = Math.max( 4, Math.min( stage.width - w - 4, at.left + at.width / 2 - stage.left - w / 2 ) );
	el.style.left = x + 'px';
	el.style.top = down ? ( at.bottom - stage.top + 6 ) + 'px' : '';
	el.style.bottom = down ? '' : ( stage.bottom - at.top + 6 ) + 'px';
	const go1 = el.querySelector( 'button' );
	if ( go1 && !fingers ) {
		go1.focus( { preventScroll: true } );
	}
}
function closeDrop() {
	const el = $( 'drop' );
	if ( !el.hidden ) {
		el.hidden = true;
		el.replaceChildren();
	}
}

/** Does this pill's "+n" lead anywhere: several tracks of one record, between two pickers who are both known, not already spread out. */
function spreads( d ) {
	return !!d.e && d.e.how === K.TRACK && d.e.songs && d.e.songs.length > 1 && d.u >= 0 && d.v >= 0 && !!G.adj[ d.u ] && G.adj[ d.u ].has( d.v ) &&
		!( view.b !== undefined && view.rec === d.e.m && lineKey( view.a, view.b ) === lineKey( d.u, d.v ) );
}
const spreadOut = ( d ) => go( { a: d.u, b: d.v, rec: d.e.m } );

/** The way into Rabbithole, small: a rabbit and a play mark. */
function playMark() {
	const r = rabbit( 0.4 );
	r.setAttribute( 'transform', 'translate(9 9.5) scale(0.4)' );
	return s( 'svg', { class: 'pm', width: 30, height: 18, viewBox: '0 0 30 18', 'aria-hidden': 'true' }, r, s( 'path', { class: 'tri', d: 'M19.5 4.5v9l7.5 -4.5z' } ) );
}

/**
 * No way to play what is playing (Justin, #connectome, 21 Nov 2026, 01:56Z: "when a new track stars playing, it
 * goes to the center of the bacon chart, but its play button is still there, which is weird because... it's
 * already playing"). Every play button here is a link to Rabbithole with the track in its address; the player says
 * which track is on and whether it plays (walkNow). The ones for that track are put away while it plays, and are
 * back when it is paused or another is on. Looked at whenever a view is drawn and whenever the player speaks.
 */
function playSay() {
	const on = walkNow.playing ? walkNow.cid : null;
	for ( const a of document.querySelectorAll( 'a.play' ) ) {
		const href = a.getAttribute( 'href' ) || '', at = href.indexOf( '?' );
		const cid = at < 0 ? null : new URLSearchParams( href.slice( at ) ).get( 'track' );
		a.classList.toggle( 'on-now', !!on && !!cid && ( cid === on || on.indexOf( cid + '/' ) === 0 ) );   // a tape named whole: any song of it
	}
}

/** Whether a line between two pickers stands for what the lens on takes in (K.LENSES): a strand, its one piece; a tie, anything they played on. */
function lensed( d ) {
	return !!K.lens() && ( d.strand ? K.inLens( G.music[ d.e.m ] ) : !!( d.tie && d.tie.lenses && d.tie.lenses.includes( K.lens() ) ) );
}

/** Beside a track's name, wherever it's written: the button that plays it in Rabbithole, when it plays there. */
function playButton( m, song ) {
	const to = K.playOf( G, m, song );
	return to ? h( 'a', { class: 'play', href: HOME + to, target: '_top', title: 'Play ' + song + ' in Rabbithole',
		'aria-label': 'Play ' + song + ' in Rabbithole' }, playMark() ) : null;
}

const sig = {
	node: ( d ) => [ d.stands, d.kind, d.lit, d.below, d.rabbit, d.side, d.anchor, d.up, d.bare, d.kind === 'dot' ? d.r.toFixed( 1 ) + ( d.tight ? 't' : '' ) : '', d.label, d.label2, d.grows, d.dx, d.sub, d.sdx, d.play, d.watch, d.note,
		d.at ? d.at.x + ' ' + d.at.y + d.at.anchor : '', d.title, d.cut, d.above, d.clip, d.say, d.of,   // a song's: which, and its name over or under it
		!!d.ahead, d.here || 0,                                      // a walk's: ahead of you, or where you are
		d.path || '', riseSig( d ),                                  // a path's: which side, and coming up by which clock
		// A piece, a song or a page sets its name down by how big words are (T: drawPiece's down() and tx()), so it is
		// drawn afresh when that changes. It was not: in a picture, whose words are bigger, a name that came out the
		// same letters stayed where a screen's had it, on its mark and under the line below it (seen 11 Dec 2026, a
		// record's own graph saved from production: "Old & In The Way" over its own second line). Nor was the picker
		// in the middle, whose play chip stands by the end of their name: words a step bigger (the wheel out a step, a
		// wider frame), and the name grew under the chip (Justin, #connectome, 18 Dec 2026, 00:39Z: "the green rabbit
		// player buttons sometimes overlaps the name of the central node - only the central node - when it's playable").
		d.stands === 'picker' && d.kind !== 'subject' ? '' : T ].join( '|' ),
	line: ( d ) => ( d.stands === 'thread' ? [ 'th', d.w.toFixed( 1 ), d.quiet, d.emph, d.role, !d.o, !!d.warp, !!d.ahead, !!d.behind, d.path || '', riseSig( d ) ] :
		[ d.hue || ( d.strand ? 's' + d.e.m : K.tieShade( d.tie, G.music ) ), d.tie.tier, d.w.toFixed( 1 ), d.quiet, d.emph, d.role, !!d.fine, lensed( d ), !d.o, d.kin || '', boardLine( d ) ] ).join( '|' ),
	pill: ( d ) => [ d.stands, d.tag, d.label, d.label2, d.byline, !!d.wrap, d.extra, d.tier, d.glyph, d.w.toFixed( 0 ), d.play, !!d.shy, d.anchor, !!d.lit, K.lens(),
		!!d.ahead, riseSig( d ) ].join( '|' )
};

/**
 * The walk moving, said on the line it took: a bead of light runs it, the way it went (Justin, #rabbithole,
 * 15 Nov 2026, item 7: webamp's back and forth "need to trigger an animation in the 'Your Rabbithole' bacon
 * graph area, show advancing through a picker or going back to the previous track"). One draw carries the
 * ask; a redraw takes the bead with it, and the run stops on its own.
 */
function spark( it, glint ) {
	const dot = s( 'circle', { class: 'spark', r: 3.2, opacity: 0 } );
	it.el.appendChild( dot );
	const t0 = performance.now() + ( glint.order || 0 ) * 430, ms = 620;
	const tick = ( t ) => {
		if ( ! dot.isConnected ) {
			return;                                                  // redrawn: the line it rode on is gone
		}
		const path = it.el.querySelector( '.core' );
		const u = ( t - t0 ) / ms;
		if ( ! path || u < 0 ) {
			requestAnimationFrame( tick );
			return;
		}
		if ( u >= 1 ) {
			dot.remove();
			return;
		}
		const e = u * u * ( 3 - 2 * u );
		const at = path.getPointAtLength( ( glint.back ? 1 - e : e ) * path.getTotalLength() );
		dot.setAttribute( 'cx', at.x.toFixed( 1 ) );
		dot.setAttribute( 'cy', at.y.toFixed( 1 ) );
		dot.setAttribute( 'opacity', ( Math.sin( Math.PI * u ) * 0.95 ).toFixed( 2 ) );
		requestAnimationFrame( tick );
	};
	requestAnimationFrame( tick );
}

/** The step arrived at glows once: here you are. */
function pulse( g ) {
	const ring = s( 'circle', { class: 'spark-ring', r: 4 } );
	g.appendChild( ring );
	const t0 = performance.now(), ms = 750;
	const tick = ( t ) => {
		if ( ! ring.isConnected ) {
			return;
		}
		const u = ( t - t0 ) / ms;
		if ( u >= 1 ) {
			ring.remove();
			return;
		}
		ring.setAttribute( 'r', ( 4 + 22 * u ).toFixed( 1 ) );
		ring.setAttribute( 'opacity', ( 0.9 * ( 1 - u ) ).toFixed( 2 ) );
		requestAnimationFrame( tick );
	};
	requestAnimationFrame( tick );
}

function sync( kind, next, now ) {
	const have = live[ kind ];
	for ( const [ key, d ] of next ) {
		let it = have.get( key );
		const fresh = !it;
		if ( fresh ) {
			// What was in sight in another shape starts from where that was: a pill that is a circle now grows from the pill.
			const born = kind !== 'line' && d.is ? was.get( d.is ) : null;
			it = { el: s( 'g', { 'data-k': key, 'data-kind': kind, tabindex: kind === 'line' ? null : 0, role: kind === 'line' ? null : 'button' } ),
				x: born ? born.x : d.x, y: born ? born.y : d.y, o: 0, born: !!born };
			have.set( key, it );
		}
		const sg = sig[ kind ]( d );
		if ( it.sig !== sg ) {
			draw[ kind ]( it.el, d );
			if ( d.ahead ) {                                         // a walk's song, line or word ahead of where you are
				it.el.classList.add( 'ahead' );
			}
			if ( d.behind ) {                                        // a walk's line behind you
				it.el.classList.add( 'behind' );
			}
			if ( d.path && kind !== 'line' ) {                       // a song of the path through a graph: behind, or ahead
				it.el.classList.add( 'onpath', d.path );
			}
			if ( d.rise ) {                                          // the way ahead, coming up as the song ends
				riseOn( it.el, d, kind );
			}
			it.sig = sg;
			it.wd = null;                                                // drawn afresh: its paths have no shape yet (put's tick)
		}
		Object.assign( it, { d, fx: it.x, fy: it.y, fo: it.o, fq: it.q || null, tx: d.x, ty: d.y, to: d.o === undefined ? 1 : d.o, t0: now,
			delay: fresh && !it.born ? ( d.delay || 0 ) * WAIT : 0, dead: false } );
		if ( kind === 'line' && d.glint ) {
			spark( it, d.glint );
		} else if ( kind === 'node' && d.glintTo ) {
			pulse( it.el );
		}
	}
	for ( const [ key, it ] of have ) {
		if ( !next.has( key ) && !it.dead ) {
			Object.assign( it, { fx: it.x, fy: it.y, fo: it.o, fq: it.q || null, tx: it.x, ty: it.y, to: 0, t0: now, delay: 0, dead: true } );
		}
	}
}

/**
 * Where a line's curve is drawn toward, from the middle of the straight line between its ends: nowhere for a
 * straight one; for a stretch of a strand between two pickers, as far as K.arcBow said; for the web, as K.arc did.
 */
function pull( d, a, b ) {
	return d.bow || STRAIGHT;
}

/**
 * A line as it is now, e of the way through a change of view. Its ends are wherever the things at them are; its
 * bow goes from what it was (fq) to what the view asks, so a line that was straight and is a curve now bends as
 * its ends slide, and doesn't jump.
 */
function pathOf( it, e ) {
	const d = it.d, a = live.node.get( d.a ), b = live.node.get( d.b );
	if ( d.pts ) {
		// A stretch of a trunk, or a branch of one (pairScene): its own run of points. An end that is a picker
		// (pin) goes where they are while they slide, and the run leans after it.
		const n = d.pts.length - 1, p0 = d.pts[ 0 ], p1 = d.pts[ n ];
		const da = d.pin[ 0 ] && a ? { x: a.x - p0.x, y: a.y - p0.y } : STRAIGHT, db = d.pin[ 1 ] && b ? { x: b.x - p1.x, y: b.y - p1.y } : STRAIGHT;
		it.q = STRAIGHT;
		return 'M' + d.pts.map( ( p, i ) => ( p.x + da.x * ( 1 - i / n ) + db.x * ( i / n ) ).toFixed( 1 ) + ' ' + ( p.y + da.y * ( 1 - i / n ) + db.y * ( i / n ) ).toFixed( 1 ) ).join( 'L' );
	}
	if ( !a || !b ) {
		return null;
	}
	const A = `M${ a.x.toFixed( 1 ) } ${ a.y.toFixed( 1 ) }`, B = `${ b.x.toFixed( 1 ) } ${ b.y.toFixed( 1 ) }`;
	if ( d.bend ) {                                              // a walk's turn from one row to the next: out and round, both ends level
		it.q = STRAIGHT;
		return `${ A }C${ ( a.x + d.bend.x ).toFixed( 1 ) } ${ a.y.toFixed( 1 ) } ${ ( b.x + d.bend.x ).toFixed( 1 ) } ${ b.y.toFixed( 1 ) } ${ B }`;
	}
	const to = pull( d, a, b ), from = it.fq || to;
	const q = it.q = { x: from.x + ( to.x - from.x ) * e, y: from.y + ( to.y - from.y ) * e };
	return Math.abs( q.x ) + Math.abs( q.y ) < 0.05 ? A + 'L' + B :
		`${ A }Q${ ( ( a.x + b.x ) / 2 + q.x ).toFixed( 1 ) } ${ ( ( a.y + b.y ) / 2 + q.y ).toFixed( 1 ) } ${ B }`;
}

/**
 * How long a view takes to slide into place, and how much of each mark's own wait it keeps. It was 420 ms with the
 * waits whole, which had the last bead arrive 720 ms after a click (Justin, #connectome, 20 Nov 2026: "clicking
 * around the graph feels clunky"): now the last is in by 450 ms, and there are fewer frames to draw.
 */
const SLIDE = 300, WAIT = 0.5;

function put( next, quick ) {
	const D = quick || still ? 0 : SLIDE;
	const now = performance.now();
	sync( 'node', next.nodes, now );
	sync( 'pill', next.pills, now );
	sync( 'line', next.lines, now );
	if ( pathKey() !== running.key ) {                               // another path: its rabbits come out once it is in place
		rabbitsIn();
	}
	cancelAnimationFrame( raf );
	const tick = ( t ) => {
		let busy = false;
		for ( const kind of [ 'node', 'pill', 'line' ] ) {
			for ( const [ key, it ] of live[ kind ] ) {
				const span = it.dead ? D * 0.5 : D;
				const u = span ? Math.min( 1, Math.max( 0, ( t - it.t0 - it.delay ) / span ) ) : 1;
				const e = u * u * ( 3 - 2 * u );
				it.x = it.fx + ( it.tx - it.fx ) * e;
				it.y = it.fy + ( it.ty - it.fy ) * e;
				it.o = it.fo + ( it.to - it.fo ) * e;
				if ( u < 1 ) {
					busy = true;
				} else if ( it.dead ) {
					it.el.remove();
					live[ kind ].delete( key );
					continue;
				}
				// Only what changed is written (wo, wt, wd: as last written). Most of a view is not moving while it
				// changes: what leaves fades where it stands, what arrives fades in where it will be, and only what
				// stays slides. Writing every mark's place and every line's shape on every frame had the browser lay
				// out and paint the whole drawing each frame: a click took a second of a laptop's main thread, in
				// frames of 70 ms (Justin, #connectome, 20 Nov 2026: "clicking around the graph feels clunky").
				const o = it.o.toFixed( 3 );
				if ( it.wo !== o ) {
					it.el.setAttribute( 'opacity', it.wo = o );
				}
				if ( kind === 'line' ) {
					const p = pathOf( it, e );
					if ( p && it.wd !== p ) {
						it.wd = p;
						const a = live.node.get( it.d.a ), b = live.node.get( it.d.b );
						for ( const c of it.el.getElementsByTagName( 'path' ) ) {
							c.setAttribute( 'd', c.plait && a && b ? plait( a, b, it.q, c.plait.side, c.plait.k ) : p );
						}
						if ( ( it.d.path || it.d.behind ) && a && b ) {          // which way is out of the tunnel, for its clods and pebbles (dug)
							const long = Math.hypot( b.x - a.x, b.y - a.y ) || 1;
							it.el.style.setProperty( '--nx', ( ( a.y - b.y ) / long ).toFixed( 3 ) );
							it.el.style.setProperty( '--ny', ( ( b.x - a.x ) / long ).toFixed( 3 ) );
						}
					}
				} else {
					const at = `translate(${ it.x.toFixed( 1 ) } ${ it.y.toFixed( 1 ) })`;
					if ( it.wt !== at ) {
						it.el.setAttribute( 'transform', it.wt = at );
					}
				}
			}
		}
		if ( busy ) {
			raf = requestAnimationFrame( tick );
		} else {
			svg.classList.remove( 'sliding' );
			rabbitsOut();
		}
	};
	svg.classList.toggle( 'sliding', !!D );                          // no easing of a line's shade by the stylesheet while this sets it frame by frame
	if ( D ) {
		raf = requestAnimationFrame( tick );
	} else {
		tick( now + 1e6 );
	}
}

/* ------------------------------------------------------------------------------------------------------------
 * The rabbits on the path
 *
 * Justin, #connectome, 30 Dec 2026, 17:50Z: "the path of the rabbithole, especially the 'before' part but also the
 * 'after', needs to be more distinct ... And let's show little rabbits running along the path. Not over-the-top though."
 *
 * They run the way the music goes: along what is behind, from song to song, into the song on now; and out of it along
 * what is ahead. One to a stretch, a second or a third where the path is long, and none past the few songs nearest to
 * where you are, so a long walk is no stampede. They go in behind every mark and name they come by. They run while the
 * music does and stop where they are when it is paused. Where the way ahead is coming up (riseOn), the rabbit is at the
 * end of the line, drawing it. Over a warp, which nothing joins, one fades out and comes in again on the other side.
 * Whoever asked for no motion has one sit on each side.
 * --------------------------------------------------------------------------------------------------------- */
const RUN = { speed: 52, hop: 21, apart: 460, most: 3, long: 1400, rest: 110 };   // pixels a second; to a hop; from one rabbit to the next; the most on a side; how far from the middle; and between one gone in and the next one out
const running = { key: '', sides: [], raf: 0, clock: 0, at: 0 };

/** The lines of the path in sight, by side, each side in the order the music takes them. */
function pathSides() {
	const by = { behind: [], ahead: [] };
	for ( const [ key, it ] of live.line ) {
		if ( !it.dead && it.d.stands === 'thread' && ( it.d.role === 'path' || /^wl\d+$/.test( key ) ) ) {
			by[ it.d.path || ( it.d.ahead ? 'ahead' : 'behind' ) ].push( { key, it, a: it.d.a, b: it.d.b } );
		}
	}
	return Object.entries( by ).map( ( [ side, lines ] ) => {
		const run = [];
		let on = lines.find( ( l ) => !lines.some( ( m ) => m.b === l.a ) );
		while ( on && !run.includes( on ) ) {
			run.push( on );
			on = lines.find( ( l ) => l.a === on.b );
		}
		return { side, run };
	} ).filter( ( s ) => s.run.length );
}
const pathKey = () => pathSides().map( ( s ) => s.side + s.run.map( ( l ) => l.key + ( l.it.d.rise ? '^' : '' ) ).join( ' ' ) ).join( '|' );

/**
 * The way behind is a tunnel dug through dirt (Justin, #connectome, 31 Dec 2026, 21:50Z: "is it possible, instead of red,
 * for the path behind us to look like a tunnel of dirt? I don't want it to look too overdone, but it might be more fun
 * than red, and also more intuitive vis a vis the name of the app?"). The dirt, the clods along its two edges, and the
 * pebbles in it: strokes of the same line under the band, which is the hollow the rabbits run in. All dashes, so it goes
 * where the line goes, and costs what a line does.
 */
const dug = () => [ 'dirt', 'clod a', 'clod b', 'grit a', 'grit b' ].map( ( c ) => s( 'path', { class: c } ) );

/** A rabbit at a run, facing the way it goes, its feet at nought: stretched out over the ground, or its legs under it. */
function runner( side ) {
	const oval = ( cx, cy, rx, ry, turn ) => ( { tag: 'ellipse', at: { cx, cy, rx, ry, ...( turn ? { transform: `rotate(${ turn } ${ cx } ${ cy })` } : {} ) } } );
	const body = [ oval( 0.5, -6.2, 7, 3.4, -6 ), oval( -4, -5.8, 4, 3.5 ), oval( 7.8, -9, 3, 2.4, 12 ), oval( 3.4, -12.2, 4.3, 1.25, 24 ), oval( 4.8, -13.4, 4.3, 1.25, 42 ), oval( -8.2, -7.6, 1.7, 1.6 ) ];
	const legs = { out: 'M4.6 -4.4L10.6 -1.6M3.4 -4L8.6 -0.4M-5 -4L-11.4 -1.2M-4 -3.4L-9.4 0', under: 'M4.4 -4.4L2.2 -0.2M3 -4L0 0M-5 -4L-1.4 -0.2M-5.6 -4L-3.6 0' };
	const g = s( 'g', { class: 'runner ' + side, 'aria-hidden': 'true' } );
	for ( const part of [ 'edge', 'fur' ] ) {                        // its outline, whole, and itself on that
		g.appendChild( s( 'g', { class: part }, ...Object.entries( legs ).map( ( [ pose, d ] ) => s( 'path', { class: pose, d } ) ), ...body.map( ( o ) => s( o.tag, o.at ) ) ) );
	}
	g.appendChild( s( 'circle', { class: 'eye', cx: 8.8, cy: -9.4, r: 0.75 } ) );
	return g;
}

function rabbitsIn() {
	cancelAnimationFrame( running.raf );
	layers.run.replaceChildren();
	running.sides = [];
	running.key = '';
}

/** The rabbits of the path as it stands now: called when a view has come to rest. The same path moved keeps its rabbits. */
function rabbitsOut() {
	const sides = PIC ? [] : pathSides(), key = pathKey();
	if ( key !== running.key || !sides.length ) {
		rabbitsIn();
	}
	const had = running.sides;
	running.key = key;
	running.sides = sides.map( ( { side, run } ) => {
		// where the run goes, a point every few pixels: from the middle back, or out from it, as far as they run
		const legs = [], rises = run.some( ( l ) => l.it.d.rise );
		let left = RUN.long;
		for ( const l of side === 'behind' ? run.slice().reverse() : run ) {
			const path = l.it.el.querySelector( '.band, .core' ), long = path && path.getAttribute( 'd' ) ? path.getTotalLength() : 0;
			if ( !long || left <= 0 ) {
				break;
			}
			left -= long;
			const n = Math.max( 1, Math.round( long / 7 ) );
			legs[ side === 'behind' ? 'unshift' : 'push' ]( { long, pts: Array.from( { length: n + 1 }, ( x, i ) => path.getPointAtLength( long * i / n ) ), warp: !!l.it.d.warp, rise: l.it.d.rise || null } );
		}
		const long = legs.reduce( ( sum, l ) => sum + l.long, 0 ), was2 = had.find( ( h ) => h.side === side );
		const n = rises || still || MINI ? 1 : Math.max( 1, Math.min( RUN.most, Math.round( long / RUN.apart ) ) );
		const els = was2 ? was2.els : [];
		while ( els.length > n ) {
			els.pop().remove();
		}
		while ( els.length < n ) {
			els.push( layers.run.appendChild( runner( side ) ) );
		}
		return { side, legs, long, els, rises };
	} ).filter( ( s ) => s.long > 0 );
	cancelAnimationFrame( running.raf );
	if ( running.sides.length ) {
		running.at = 0;
		rabbitsRun( performance.now(), true );
	}
}

/** Where a run is, so far along it: the point, which way it goes there, and how plain a rabbit is on it. */
function runAt( side, along ) {
	let left = along;
	for ( const l of side.legs ) {
		if ( left <= l.long || l === side.legs[ side.legs.length - 1 ] ) {
			const u = Math.max( 0, Math.min( 1, left / l.long ) ), k = u * ( l.pts.length - 1 ), i = Math.min( l.pts.length - 2, Math.floor( k ) ), a = l.pts[ i ], b = l.pts[ i + 1 ];
			return { x: a.x + ( b.x - a.x ) * ( k - i ), y: a.y + ( b.y - a.y ) * ( k - i ), turn: Math.atan2( b.y - a.y, b.x - a.x ) * 180 / Math.PI,
				o: l.warp ? Math.abs( 2 * u - 1 ) ** 1.5 : 1 };
		}
		left -= l.long;
	}
	return null;
}

function rabbitsRun( t, now ) {
	if ( !still ) {
		running.raf = requestAnimationFrame( rabbitsRun );
	}
	if ( !now && t - running.at < 30 ) {                             // thirty frames a second is a run
		return;
	}
	running.clock += running.at && walkNow.playing ? Math.min( 100, t - running.at ) : 0;
	running.at = t;
	const size = tx( 0.95 );
	for ( const side of running.sides ) {
		const c = side.rises ? riseNow() : null, e = c ? Math.min( 1, ( c.held !== null ? c.held : performance.now() - c.t0 ) / c.total ) : 1;
		side.els.forEach( ( el, i ) => {
			const round = side.long + RUN.rest;
			// (a way ahead coming up: at the end of what is drawn of it, and gone in when it is all there)
			const along = side.rises ? side.legs.reduce( ( sum, l ) => sum + l.long * ( l.rise ? Math.max( 0, Math.min( 1, ( e - l.rise.from ) / l.rise.len ) ) : 1 ), 0 ) :
				still ? side.long / 2 : ( running.clock / 1000 * RUN.speed + ( i + 0.35 ) * round / side.els.length ) % round;
			const p = along < side.long && !( side.rises && !c ) ? runAt( side, along ) : null;
			if ( !p ) {
				el.setAttribute( 'opacity', 0 );
				return;
			}
			const back = Math.abs( p.turn ) > 90, step = ( along / RUN.hop ) % 1, up = still ? 0 : 3.6 * Math.sin( Math.PI * step );
			el.setAttribute( 'opacity', p.o.toFixed( 2 ) );
			el.classList.toggle( 'off', !still && step > 0.12 && step < 0.72 );
			el.setAttribute( 'transform', `translate(${ p.x.toFixed( 1 ) } ${ p.y.toFixed( 1 ) }) rotate(${ ( back ? p.turn - 180 : p.turn ).toFixed( 1 ) }) scale(${ ( back ? -size : size ).toFixed( 2 ) } ${ size.toFixed( 2 ) }) translate(0 ${ ( 1.5 - up ).toFixed( 1 ) })` );
		} );
	}
}

/* ------------------------------------------------------------------------------------------------------------
 * Who else is hearing it
 *
 * Justin, #connectome, 29 Dec 2026, 03:59Z: "I want the animation to feel like orbiting - if you get to a node that is a
 * song that someone else is hearing, I want there to be an orbiting sensation with their name if available. And if it's
 * a line, I want it to feel like the energy is going up and down the line, again with their name(s). But not in a way
 * that confuses what the name means. Also, if the line or node is a record or show, and the song they're hearing is
 * within that record or show, I also want to do the orbiting thing, and allow the user to drill down."
 *
 * The shell says who is hearing what (Rabbithole's here.js; never the reader themselves). A name here is a listener's
 * and not a picker's, so it is written as no picker's is: on an ink tag, behind a pair of headphones, always moving,
 * never by a mark. Round a mark it goes on an orbit, in front over the top and behind along the bottom, where the
 * mark's own name is. Along a line it rides, under what the line says, and light runs up and down the line; a line
 * with no room to ride has its tag stand by its pill. On a record or a show a tag says the song too.
 *
 * A press on a tag shows the dig they are in: Rabbithole opens it, the way it came and where it is going, with a way to
 * dig along (Justin, 31 Dec 2026, 20:11Z: "if I click on an orbiting name, it seems to start an entirely new rabbithole
 * there, rather than showing me the rabbithole of the dig-in-progress"). The way down to the song is on the mark's note.
 *
 * Whoever the reader is digging with has no tag (the same: "the orbiting username for the Dig Together interface is too
 * intense, especially on mobile - it distracts from everything else.  It needs to just be like a little orbiting
 * particle, and you can click on it to see who's listening there"): one mote for all of them, close round the mark, or
 * round what the line says, or along a line that says nothing, with no light on it; and a press says who they are.
 * --------------------------------------------------------------------------------------------------------- */
let HEARD = [];                         // what the others are hearing, as the shell last said it
const hearing = { marks: [], raf: 0, paused: null, held: 0, turn: 1 };
const TURN_MS = 15000, RIDE_MS = 13000, SURGE_MS = 2900;

/** The night a tape's song is of, where the graph holds it: as the shell says it, whichever tape of it they are on, else by the tape's own name. */
function nightOfTape( r ) {
	const at = r.night ? nightByKey( r.night ) : undefined;
	return at === undefined ? pathPiece( { cid: r.cid } ) : at;
}

/** Where a tag leads: the song's own graph, or its track's, or the night's it is of. */
function heardTo( h ) {
	if ( h.cut ) {
		return { s: G.songcast[ h.cid ].song, cut: h.cid };
	}
	const track = h.piece !== undefined ? K.trackOn( G, G.pieces[ h.piece ].m, h.song ) : undefined;
	return { m: track !== undefined ? track : h.piece };
}
const heardRow = ( cid ) => K.heardRows( G, HEARD.filter( ( r ) => r.cid === cid ), nightOfTape )[ 0 ] || null;

/** Those hearing what a mark of this scene stands for: [{ h, on }], the song itself before a record or a show that has it. */
function hearers( d, rows ) {
	const said = d.stands === 'song' ? { cut: d.cut } : d.stands === 'loose' ? { cut: d.cid } : d.stands === 'piece' && !d.more ? ( d.e ? { e: d.e } : { piece: d.piece } ) : null;
	return said ? rows.map( ( h ) => ( { h, on: K.heardOn( G, h, said ) } ) ).filter( ( x ) => x.on ).sort( ( x, y ) => y.on - x.on ) : [];
}

/** The headphones before a listener's name, about a middle. */
const phones = () => s( 'g', { class: 'hp' }, s( 'path', { d: 'M-4.6 1.6v-1.8a4.6 4.6 0 0 1 9.2 0v1.8' } ),
	s( 'rect', { x: -5.7, y: 0.6, width: 2.9, height: 4.6, rx: 1.2 } ), s( 'rect', { x: 2.8, y: 0.6, width: 2.9, height: 4.6, rx: 1.2 } ) );
const heardFont = () => `600 ${ tx( 11.5 ).toFixed( 2 ) }px ${ HEAR.ui }`;
/** A listener's tag, about its own middle: a way to the song they are on. */
function heardTag( t ) {
	const font = heardFont(), label = cut( t.say, font, tx( 190 ) ), w = wide( label, font ) + tx( 27 ), high = tx( 17 ), h = heardRow( t.cid );
	const say = ( h ? K.heardSays( Object.assign( {}, h, { who: t.who, n: t.n } ) ) : t.say ) + ( t.digs.length ? ': see their ' + ( t.digs.length > 1 ? 'digs' : 'rabbithole' ) : '' ), mark = phones();
	mark.setAttribute( 'transform', `translate(${ ( -w / 2 + tx( 11 ) ).toFixed( 1 ) } -0.5) scale(${ ( tx( 1 ) * 0.95 ).toFixed( 3 ) })` );
	const a = s( 'a', { class: 'hd-tag', href: h ? linkTo( heardTo( h ) ) : null, 'aria-label': say, 'data-cid': t.cid, 'data-digs': t.digs.join( ' ' ) || null }, s( 'title', null, say ),
		...( coarse ? [ s( 'rect', { class: 'reach', x: -w / 2 - 6, y: -20, width: w + 12, height: 40 } ) ] : [] ),
		s( 'rect', { class: 'plate', x: ( -w / 2 ).toFixed( 1 ), y: ( -high / 2 ).toFixed( 1 ), width: w.toFixed( 1 ), height: high.toFixed( 1 ), rx: ( high / 2 ).toFixed( 1 ) } ),
		mark, s( 'text', { x: ( -w / 2 + tx( 20 ) ).toFixed( 1 ), y: tx( 4 ).toFixed( 1 ) }, label ) );
	return { el: a, w, h: high, t };
}
const MATES = { along: 'Digging along', together: 'Digging together' };
/** Those the reader is digging with (K.heardMates), all of them one mote: a press says who (matesSheet). */
function heardMote( t ) {
	const say = MATES[ t.yours ] + ': ' + t.title + ', ' + t.line, r = tx( 4 );
	return { el: s( 'a', { class: 'hd-tag mates', href: linkTo( heardTo( heardRow( t.cid ) ) ), 'aria-label': say, 'data-cid': t.cid }, s( 'title', null, say ),
		s( 'circle', { class: 'reach', r: coarse ? 17 : 11 } ), s( 'circle', { class: 'mote', r: r.toFixed( 1 ) } ) ), w: 2 * r, h: 2 * r, t };
}
/** Them as they are now, whatever they are hearing that the graph has; null for nobody. */
const matesNow = () => ( G ? K.heardMates( K.heardRows( G, HEARD, nightOfTape ).map( ( h ) => ( { h } ) ) ) : null );

/** How far a circle of a scene reaches from its middle. */
function reachOf( it ) {
	const r = [ ...it.el.querySelectorAll( 'circle.ring, circle.here' ) ].map( ( c ) => +c.getAttribute( 'r' ) || 0 ), im = it.el.querySelector( ':scope > .way > image, :scope > .way > .sleeve image' );
	return Math.max( 14, ...r, im ? Math.max( +im.getAttribute( 'width' ) || 0, +im.getAttribute( 'height' ) || 0 ) / 2 : 0 );
}

/** Whose marks the others' songs are on now, drawn; called when a view is drawn and when the shell says who is hearing what. */
function hearSay() {
	const on = document.activeElement, held = on && on.matches( '.hd-tag:focus-visible' ) ? on : null;
	cancelAnimationFrame( hearing.raf );
	hearing.marks = [];
	hearing.paused = null;
	layers.under.replaceChildren();
	layers.over.replaceChildren();
	const rows = G && view && scene && !PIC && !MINI ? K.heardRows( G, HEARD, nightOfTape ) : [];
	if ( rows.length ) {
		const done = new Set();                                      // the songs a circle of this view is already going round for
		for ( const it of live.node.values() ) {
			if ( it.dead || it.d.kind === 'dot' ) {
				continue;
			}
			const found = hearers( it.d, rows ).filter( ( x ) => !done.has( x.h.cid ) );
			if ( found.length ) {
				found.forEach( ( x ) => done.add( x.h.cid ) );
				const tags = K.heardTags( found, coarse ? 3 : 4 ), mates = K.heardMates( found );
				if ( tags.length ) {
					orbit( it, tags );
				}
				if ( mates ) {
					orbit( it, [ mates ], true );
				}
			}
		}
		// The lines, where no circle here is it: those that say so, a strand by its own piece, any other by its pill.
		const said = [ ...live.pill ].filter( ( [ , p ] ) => !p.dead && !p.d.shy && p.d.stands === 'piece' && !p.d.more && p.d.e );
		const lines = [];
		for ( const [ key, it ] of live.line ) {
			const d = it.d;
			if ( it.dead || !d.o || !( d.u >= 0 ) || !( d.v >= 0 ) ) {
				continue;
			}
			// (a strand 's<key>' has its pill at 'm<key>', a tie '<u-v>' at 'm<u-v>.<piece>', a trunk 'tka3' at 'mtka<piece>')
			const [ , pill ] = said.find( ( [ k, p ] ) => ( !d.strand ? k.indexOf( 'm' + key + '.' ) === 0 : d.role === 'trunk' ? k === 'm' + key.slice( 0, 3 ) + d.e.m : k === 'm' + key.slice( 1 ) ) &&
				( !d.strand || p.d.e.m === d.e.m ) ) || [];
			const found = hearers( d.strand ? d : ( d.stands === 'tie' && pill ? pill.d : {} ), rows ).filter( ( x ) => !done.has( x.h.cid ) );
			if ( found.length ) {
				lines.push( { it, pill, found, first: d.role === 'direct' ? 0 : pill ? 1 : 2 } );
			}
		}
		// light on up to three lines of a song, its names on the first of them: between the two themselves before a fork's
		const named = new Set(), lit = new Map();
		lines.sort( ( p, q ) => p.first - q.first );
		// the reader's own dig, once: round what a line says, the first that has it, or any pill; along a line, where none says it
		const ours = lines.filter( ( x ) => K.heardMates( x.found ) ), fit = ours.find( ( x ) => x.pill ), has = ( p ) => K.heardMates( hearers( p.d, rows ).filter( ( x ) => !done.has( x.h.cid ) ) );
		const round = fit ? fit.pill : said.map( ( [ , p ] ) => p ).find( has );
		if ( round ) {
			orbit( round, [ has( round ) ], true );
		} else if ( ours.length ) {
			surge( ours[ 0 ].it, null, [ K.heardMates( ours[ 0 ].found ) ], true );
		}
		for ( const x of lines ) {
			const at = x.found.filter( ( f ) => f.h.digs.some( ( d ) => !d.yours ) && ( lit.get( f.h.cid ) || 0 ) < 3 );
			if ( !at.length ) {
				continue;
			}
			at.forEach( ( f ) => lit.set( f.h.cid, ( lit.get( f.h.cid ) || 0 ) + 1 ) );
			const fresh = at.filter( ( f ) => !named.has( f.h.cid ) );
			fresh.forEach( ( f ) => named.add( f.h.cid ) );
			surge( x.it, x.pill, K.heardTags( fresh, 2 ) );
		}
	}
	stage.classList.toggle( 'heard', hearing.marks.some( ( m ) => !m.mates ) );
	stage.classList.toggle( 'mates', hearing.marks.some( ( m ) => m.mates ) );
	if ( hearing.marks.length ) {
		hearTick( performance.now() );
	}
	const again = held && [ ...svg.querySelectorAll( '.hd-tag' ) ].find( ( t ) => t.dataset.cid === held.dataset.cid && t.matches( '.mates' ) === held.matches( '.mates' ) );
	if ( again ) {                                                   // the one the keyboard was on, drawn anew
		again.focus( { preventScroll: true } );
	}
}

/** How far out a play chip beside a mark comes, 0 for none: a mote goes round it, since a press there is meant for the chip. */
function chipBeside( it, R ) {
	return Math.max( 0, ...[ ...it.el.querySelectorAll( 'a.play:not( .on-now ) rect, a.watch rect' ) ].filter( ( c ) => Math.abs( +c.getAttribute( 'y' ) + 9 ) < R ).map( ( c ) => +c.getAttribute( 'x' ) + 33 ) );
}

/** Tags going round a circle; mates: the one mote, close in, with no way drawn for it, round a circle or a line's pill. */
function orbit( it, tags, mates = false ) {
	const pill = live.pill.get( it.el.dataset.k ) === it, R = pill ? pillHalf( it.d ) : reachOf( it ), made = tags.map( mates ? heardMote : heardTag ), widest = Math.max( ...made.map( ( t ) => t.w ) );
	const m = { it, kind: 'orbit', mates, flat: pill, tags: made, ring: [] }, chip = mates && !pill ? chipBeside( it, R ) : 0;
	Object.assign( m, mates ? { rx: Math.max( ( pill ? it.d.w / 2 : R ) + tx( 13 ), chip && chip + tx( 20 ) ), ry: R + tx( chip ? 16 : 9 ) } : { rx: R + 12 + widest / 2, ry: R + 21 } );
	for ( const [ where, half ] of mates ? [] : [ [ 'under', 0 ], [ 'over', 1 ] ] ) {     // the way it goes, faint: behind the mark, and in front
		const pts = Array.from( { length: 33 }, ( x, i ) => orbitPlace( m, ( half ? -0.25 : 0.25 ) + 0.5 * i / 32, true ) );
		const path = s( 'path', { class: 'hd-way', d: 'M' + pts.map( ( p ) => p.x.toFixed( 1 ) + ' ' + p.y.toFixed( 1 ) ).join( 'L' ) } );
		layers[ where ].appendChild( path );
		m.ring.push( path );
	}
	made.forEach( ( t, i ) => {
		t.at = i / made.length;
		t.dots = ( mates ? [ 1.9, 1.2 ] : [ 2.8, 2.1, 1.4 ] ).map( ( r ) => s( 'circle', { class: 'hd-dot', r } ) );
		layers.over.append( ...t.dots, t.el );
	} );
	hearing.marks.push( m );
}
/** Where a tag of an orbit is, about its mark. even: by the shape alone, for drawing the way itself. */
function orbitPlace( m, p, even ) {
	if ( !even ) {
		return K.orbitAt( p, m.rx, m.ry );
	}
	const a = 2 * Math.PI * p, x = m.rx * Math.sin( a ), y = -m.ry * Math.cos( a ), lean = -0.09;
	return { x: x * Math.cos( lean ) - y * Math.sin( lean ), y: x * Math.sin( lean ) + y * Math.cos( lean ) };
}

/** A line's tags set to ride it, spread along it. */
function hearRide( m ) {
	m.tags.forEach( ( t, i ) => {
		t.at = i / Math.max( 1, m.tags.length );
		layers.under.appendChild( t.el );
	} );
}

/** Light up and down a line, and its tags riding it; mates: only the one mote, and no light. */
function surge( it, pill, tags, mates = false ) {
	const main = it.el.querySelector( '.thread, .core' ), lit = it.el.querySelector( '.glow' ) || main;
	if ( !main ) {
		return;
	}
	const colour = getComputedStyle( lit ).stroke, m = { it, kind: 'surge', mates, pill, main, said: tags, tags: tags.map( mates ? heardMote : heardTag ), beams: [] };
	for ( const k of mates ? [] : [ 0, 1 ] ) {                                    // one going up as the other comes down
		for ( const [ part, w ] of [ [ 1, 7 ], [ 0.66, 11 ], [ 0.34, 15 ], [ 0.5, 0 ] ] ) {      // a glow that thins to its ends, and the light in it
			const beam = s( 'path', w ? { class: 'hd-glow', 'stroke-width': w, style: 'stroke:' + colour } : { class: 'hd-beam' } );
			layers.under.appendChild( beam );
			m.beams.push( { el: beam, k, part } );
		}
	}
	hearRide( m );
	m.wide = Math.max( 0, ...m.tags.map( ( x ) => x.w ) );
	hearing.marks.push( m );
}

/** Whether a box is clear of the scene's circles, their names as near as can be reckoned, and its pills but `not`. */
function hearClear( box, not ) {
	for ( const p of live.pill.values() ) {
		if ( p !== not && !p.dead && !p.d.shy && Math.abs( p.tx - box.x ) < ( p.d.w || 40 ) / 2 + box.w / 2 && Math.abs( p.ty - box.y ) < pillHalf( p.d ) + box.h / 2 ) {
			return false;
		}
	}
	for ( const n of live.node.values() ) {
		if ( n.dead ) {
			continue;
		}
		const d = n.d, x = n.tx, y = n.ty, R = d.kind === 'dot' ? 6 : reachOf( n ) + 3, name = d.kind === 'dot' || d.bare ? 0 : wide( d.label || d.title || '', d.kind === 'subject' ? FONT.subject : FONT.named ) / 2 + 3;
		const over = d.kind !== 'subject' && !d.below && !d.at && !d.side && d.stands === 'picker', mid = over ? y - R - tx( 11 ) : y + R + tx( 13 );
		if ( ( Math.abs( x - box.x ) < R + box.w / 2 && Math.abs( y - box.y ) < R + box.h / 2 ) ||
			( name && !d.at && !d.side && Math.abs( x + ( d.dx || 0 ) - box.x ) < name + box.w / 2 && Math.abs( mid - box.y ) < tx( 11 ) + box.h / 2 ) ) {
			return false;
		}
	}
	return true;
}

function hearTick( t ) {
	const moving = !still;
	for ( const m of hearing.marks ) {
		if ( m.it.dead || !m.it.el.isConnected ) {
			continue;
		}
		if ( m.kind === 'orbit' ) {
			m.ring.forEach( ( r ) => r.setAttribute( 'transform', `translate(${ m.it.x.toFixed( 1 ) } ${ m.it.y.toFixed( 1 ) })` ) );
			m.tags.forEach( ( tag ) => {
				const p = moving ? ( hearing.paused === tag ? hearing.held : t ) / TURN_MS + tag.at : tag.at, a = orbitPlace( m, p );
				const near = 0.34 + 0.66 * Math.min( 1, a.front * 1.5 ), k = 0.84 + 0.16 * a.front, up = m.flat || a.front > 0.42;
				tag.el.setAttribute( 'transform', `translate(${ ( m.it.x + a.x ).toFixed( 1 ) } ${ ( m.it.y + a.y ).toFixed( 1 ) }) scale(${ k.toFixed( 3 ) })` );
				tag.el.setAttribute( 'opacity', near.toFixed( 2 ) );
				if ( tag.up !== up ) {                               // in front over the top, behind along the bottom; clear of a pill all the way, and never under what it answers to
					tag.up = up;
					layers[ up ? 'over' : 'under' ].append( ...tag.dots, tag.el );
				}
				tag.dots.forEach( ( dot, i ) => {                         // what it leaves behind it
					const b = orbitPlace( m, p - ( m.mates ? 0.032 : 0.055 + tag.w / 3400 ) - 0.022 * i );
					dot.setAttribute( 'cx', ( m.it.x + b.x ).toFixed( 1 ) );
					dot.setAttribute( 'cy', ( m.it.y + b.y ).toFixed( 1 ) );
					dot.setAttribute( 'opacity', moving ? ( near * ( 0.75 - 0.2 * i ) ).toFixed( 2 ) : 0 );
				} );
			} );
			continue;
		}
		const d = m.main.getAttribute( 'd' );
		if ( !d ) {
			continue;
		}
		if ( m.d !== d ) {
			m.d = d;
			m.beams.forEach( ( b ) => b.el.setAttribute( 'd', d ) );
			m.len = m.main.getTotalLength();
			// the run of the line a tag may ride: clear of the circles at its ends, and as much of it past the pill as shows it
			const w = m.wide, pw = m.pill ? m.pill.d.w : 0;
			m.from = 34 + w / 2;
			m.ride = m.len - 2 * m.from > 0.9 * w + pw * 0.5;
			if ( m.ride && m.stand ) {                                   // a line drawn out while the graph moves: room now for each to ride
				m.tags.forEach( ( tag ) => tag.el.remove() );
				m.tags = m.said.map( m.mates ? heardMote : heardTag );
				hearRide( m );
			}
			m.stand = null;
			if ( !m.ride && m.tags.length ) {                            // no room to ride: beside the pill, or in the middle of a line that has none
				const mid = m.main.getPointAtLength( m.len / 2 ), c = m.pill ? { x: m.pill.tx, y: m.pill.ty } : mid;
				const tags = m.said, place = ( tag ) => {
					const off = ( m.pill ? pillHalf( m.pill.d ) : 0 ) + tag.h / 2 + 3, beside = ( pw + tag.w ) / 2 + 4, high = m.tags.length * ( tag.h + 2 );
					return [ [ 0, off ], [ 0, -off ], [ pw / 3, off ], [ -pw / 3, off ], [ pw / 3, -off ], [ -pw / 3, -off ], [ beside, 0 ], [ -beside, 0 ] ].map( ( [ x, y ] ) => ( { x: c.x + x, y: c.y + y } ) )
						.find( ( q ) => hearClear( { x: q.x, y: q.y, w: tag.w, h: high }, m.pill ) );
				};
				const first = tags[ 0 ], all = tags.reduce( ( n, x ) => n + x.n, 0 ), one = tags.every( ( x ) => x.cid === first.cid );
				const who = one ? tags.flatMap( ( x ) => x.who ) : first.who;
				const as = ( say ) => {                                    // one tag for all of them: a second below it would lie on another line
					if ( m.tags.length === 1 && m.tags[ 0 ].t.say === say ) {
						return;
					}
					m.tags.forEach( ( tag ) => tag.el.remove() );
					m.tags = [ Object.assign( heardTag( Object.assign( {}, first, { say, who, n: one ? all : first.n, digs: [ ...new Set( tags.flatMap( ( x ) => x.digs ) ) ] } ) ), { at: 0 } ) ];
				};
				if ( !m.mates ) {
					as( tags.length === 1 ? first.say : one && who.length ? who[ 0 ] + ' +' + ( all - 1 ) : String( all ) );
				}
				m.stand = place( m.tags[ 0 ] );
				if ( !m.stand ) {                                         // nowhere for a name: the headphones and how many, their names in its note
					if ( !m.mates ) {
						as( String( all ) );
					}
					m.stand = place( m.tags[ 0 ] ) || { x: c.x + pw / 2, y: c.y - ( m.pill ? pillHalf( m.pill.d ) : 0 ) };
				}
			}
		}
		const span = Math.min( 90, m.len * 0.3 );
		m.beams.forEach( ( b ) => {
			const u = moving ? ( 1 + Math.sin( 2 * Math.PI * ( t / SURGE_MS + b.k / 2 ) ) ) / 2 : 0.5, long = span * b.part, at = u * m.len - long / 2;
			b.el.setAttribute( 'stroke-dasharray', `${ long.toFixed( 1 ) } ${ ( m.len + 2 * span ).toFixed( 1 ) }` );
			b.el.setAttribute( 'stroke-dashoffset', ( -at ).toFixed( 1 ) );
			b.el.setAttribute( 'opacity', m.it.o.toFixed( 2 ) );
		} );
		m.tags.forEach( ( tag, i ) => {
			let at;
			if ( m.ride ) {
				const u = moving ? ( 1 - Math.cos( 2 * Math.PI * ( ( hearing.paused === tag ? hearing.held : t ) / RIDE_MS + tag.at ) ) ) / 2 : ( i ? 1 : 0 );
				at = m.main.getPointAtLength( m.from + u * ( m.len - 2 * m.from ) );
			} else {
				at = { x: m.stand.x, y: m.stand.y + ( i ? ( m.pill && m.stand.y < m.pill.y ? -1 : 1 ) * i * ( tag.h + 2 ) : 0 ) };
				if ( !tag.up ) {
					tag.up = true;
					layers.over.appendChild( tag.el );
				}
			}
			tag.el.setAttribute( 'transform', `translate(${ at.x.toFixed( 1 ) } ${ at.y.toFixed( 1 ) })` );
			tag.el.setAttribute( 'opacity', m.it.o.toFixed( 2 ) );
		} );
	}
	if ( moving || svg.classList.contains( 'sliding' ) ) {           // (one who asked for no motion has them set down where the marks come to rest)
		hearing.raf = requestAnimationFrame( hearTick );
	}
}
// A tag under a pointer stands still to be read, and to be pressed; let go, it goes on from where it stood. So does one
// come to by the keyboard: one going round changes layers as it goes, and an element moved in the page loses its focus.
const holdTag = ( e ) => {
	const at = e.type !== 'focusout' && e.target.closest ? e.target.closest( '.hd-tag' ) : null, on = document.activeElement;
	const a = at || ( e.type !== 'focusout' && on && on.matches( '.hd-tag:focus-visible' ) ? on : null );
	const m = a && hearing.marks.find( ( x ) => x.tags.some( ( t ) => t.el === a ) );
	const tag = m ? m.tags.find( ( t ) => t.el === a ) : null;
	if ( tag === hearing.paused ) {
		return;
	}
	if ( hearing.paused ) {
		hearing.paused.at -= ( performance.now() - hearing.held ) / hearing.turn;
	}
	Object.assign( hearing, { paused: tag, held: performance.now(), turn: m && m.kind === 'surge' ? RIDE_MS : TURN_MS } );
};
[ 'pointerover', 'focusin', 'focusout' ].forEach( ( on ) => svg.addEventListener( on, holdTag ) );

/** What a mark's note says of those hearing it, and the way down to each song; nothing where nobody is. */
function hearNote( w, d ) {
	const found = w && HEARD.length ? hearers( d, K.heardRows( G, HEARD, nightOfTape ) ).slice( 0, 3 ) : [];
	if ( !found.length ) {
		return w;
	}
	return Object.assign( {}, w, { lines: ( w.lines || [] ).concat( found.map( ( x ) => '🎧 ' + K.heardSays( x.h ) ) ),
		acts: ( w.acts || [] ).concat( found.filter( ( x ) => !( view.cut === x.h.cid ) ).map( ( x ) => goAct( x.h.song + ', being heard now', heardTo( x.h ) ) ) ) } );
}

/* ------------------------------------------------------------------------------------------------------------
 * Ways out: a picker's name and page, a piece's pages and sources. There was a list beside the graph that said the
 * view over again with these in it; it is gone (Justin, #connectome, 21 Nov 2026, 01:56Z: "The "middle" drawer
 * (with <picker>'s page and "has played with") now seems superfluous. Nix it. We can add that information later
 * on the wiki page."), and the graph has its room.
 * --------------------------------------------------------------------------------------------------------- */

/** A source, said in a note or on a sheet: by name, its site, and the day the build read it. */
function sourceSays( id ) {
	const s = K.sourceOf( G, id, HOME );
	return s.name + ( s.host ? ' (' + s.host + ')' : '' ) + ( s.fetched ? ', fetched ' + s.fetched : '' );
}

/** The way out to a source, as a sheet's button says it. */
function checkAt( id ) {
	const s = K.sourceOf( G, id, HOME );
	return 'Check it at ' + s.name + ( s.host ? ' (' + s.host + ')' : '' ) + ' ↗';
}

/**
 * The way out to where a record's licence is stated, for the music that has one stated ([] for the rest): the page
 * that says it, which is the record's own on Bandcamp. Gold is a claim, and this is where a reader checks it.
 */
function licenceOut( id ) {
	const l = G.music[ id ].licence, at = onBandcamp( G.music[ id ] );
	return ( at ? [ link( SUPPORT + ' ↗', at, 'source' ) ] : [] ).concat(
		l && l.at ? [ link( 'Its licence, ' + K.licenceName( l.url ) + ', as ' + K.sourceName( l.at ) + ' states it ↗', l.at, 'source' ) ] : [] );
}

/** A picker's name, off the graph: it goes to them, here. Asked for in a new tab, it opens the graph on them. */
function nameLink( id ) {
	const p = P( id );
	return h( 'a', { class: 'who' + ( p.page ? '' : ' new' ), href: linkTo( { a: id } ), title: 'Go to ' + p.name + ( p.page ? '' : ' (no page yet)' ),
		onclick: ( ev ) => inApp( ev, () => go( { a: id } ) ) }, p.name );
}

/** A way out to a wiki page, said as one: an arrow beside a name. */
function outMark( href, say, words ) {
	return h( 'a', { class: 'out', href, target: '_top', title: say, 'aria-label': say }, words || '↗' );
}

/** The way out to a picker's page: an arrow beside their name in a list; in words (say) beside the headline. */
function pageMark( id, say ) {
	const p = P( id );
	if ( !p.page && !say ) {
		return null;
	}
	return outMark( pageUrl( p.name ), p.page ? p.name + "'s page" : 'Start ' + p.name + "'s page", say ? ( p.page ? 'page ↗' : 'no page yet: start it ↗' ) : '' );
}

/** The ways out from a piece: Rabbithole where it plays, its pages on the wiki, and every source that says it. */
function waysOut( pc ) {
	const m = G.music[ pc.m ], out = [];
	const play = pc.kind !== 'record' ? K.playOf( G, m, pc.song ) : '';
	if ( play ) {
		out.push( link( 'Play ' + pc.song, HOME + play, 'play' ) );
	}
	if ( pc.kind === 'track' && G.songs[ pc.song ] ) {
		out.push( link( "The song's page", wikiUrl( G.songs[ pc.song ] ), 'page' ) );
	}
	if ( m.page ) {
		out.push( link( m.kind === 'show' ? "The show's page" : "The record's page", wikiUrl( m.page ), 'page' ) );
	}
	for ( const t of [ pc.m ].concat( pc.also || [] ) ) {
		if ( G.music[ t ].source ) {
			out.push( link( checkAt( t ), G.music[ t ].source, 'source' ) );
		}
		out.push( ...licenceOut( t ) );
	}
	return out;
}

/* ------------------------------------------------------------------------------------------------------------
 * The challenge (Justin, #connectome, 17 Nov 2026, 17:40Z): /bacon/challenge/<name> drops the reader at a random
 * picker three or four hops out, and they find their way to <name>, picker by picker. Each step to another picker
 * is a jump. There: a little confetti, then the way they took, drawn as a chain (the flowchart's shape, pickers
 * for steps), with its songs to play in Rabbithole and a box for a connection the graph doesn't know.
 * --------------------------------------------------------------------------------------------------------- */

/** A challenge to find `to`, starting at `from` when it is given and leads there, else where challengeStart says. */
function challenge( to, from ) {
	const d = from !== undefined && from !== to ? K.playedDistances( G, from )[ to ] : -1;
	const start = d > 0 ? { from, par: d } : K.challengeStart( G, to );
	document.body.classList.add( 'challenge' );
	if ( !start ) {
		GAME = null;
		lost = `Nobody the sources here know leads to ${ first( to ) } yet, so there's no way to find them. Here they are.`;
		go( { a: to } );
		gameSay();
		return;
	}
	GAME = { to, from: start.from, par: start.par, jumps: 0, path: [ start.from ], done: false, won: false };
	trail.length = 0;
	go( { a: start.from } );
	gameSay();
}

/** A challenge to find `to` from a track, a show or a band (the Oracle's: K.oracleItems): through it, whoever on it the
 *  reader picks is where they start. It opens as its own view, its pickers round it (oracleView). */
function challengeDoor( to, it ) {
	document.body.classList.add( 'challenge' );
	GAME = { to, door: { piece: it.piece, band: it.kind === 'band', view: oracleView( it ), name: oracleSays( it ).name }, from: undefined, par: undefined,
		jumps: 0, path: [], done: false, won: false };
	trail.length = 0;
	go( GAME.door.view );
	gameSay();
}

/** Whether a view is the track, the show or the band a challenge came in by. */
function atDoor( v ) {
	const d = GAME && GAME.door;
	return !!d && v.a === undefined && ( d.band ? !!v.band && v.pg === d.view.pg : d.view.cut !== undefined ? v.cut === d.view.cut : v.m === d.piece );
}

/**
 * After each step: a new picker in the middle is a jump, and the goal is the end of it. The jumps are the chain the
 * reader is on, from the start to here: back to a picker on it, and the chain unwinds to there, as the way at the
 * foot of the graph does (Justin, #connectome, 19 Nov 2026, 03:46Z). Six or fewer to the goal wins.
 */
function gameStep() {
	if ( GAME.done ) {
		return;
	}
	if ( atDoor( view ) ) {
		GAME.path.length = 0;                                        // back at the track they came in by: no one picked yet
		GAME.jumps = 0;
		gameSay();
		return;
	}
	if ( view.a === undefined || view.b !== undefined || view.m !== undefined || view.way || view.walk ) {
		return;
	}
	const at = GAME.path.lastIndexOf( view.a );
	if ( at >= 0 ) {
		GAME.path.length = at + 1;                                   // back to where they'd been: the chain unwinds to there
	} else if ( !GAME.path.length ) {
		GAME.path.push( view.a );                                    // through the track: whoever they picked on it is the start
		GAME.from = view.a;
		const d = K.playedDistances( G, view.a )[ GAME.to ];
		GAME.par = d >= 0 ? d : undefined;
	} else {
		const last = GAME.path[ GAME.path.length - 1 ];
		const tie = G.adj[ last ].get( view.a );
		if ( !( tie && tie.played ) ) {                              // a step further out: two jumps, by way of the one between
			const mid = K.bridgeOf( G, last, view.a, view.keep || [] );
			if ( mid !== undefined ) {
				GAME.path.push( mid );
			}
		}
		GAME.path.push( view.a );
	}
	GAME.jumps = Math.max( 0, GAME.path.length - 1 );
	if ( view.a === GAME.to ) {
		GAME.done = true;
		GAME.won = GAME.jumps <= SIX;
		if ( GAME.won ) {
			confetti();
		}
		setTimeout( () => {                                         // a moment to see who they found, then the way there
			if ( GAME && GAME.done && view.a === GAME.to ) {
				go( { way: true } );
			}
		}, still ? 300 : 1400 );
	}
	gameSay();
}

/** Where a note from the box says the visitor was: the challenge and where it started. */
function gameFrom() {
	return GAME ? `the challenge to find ${ first( GAME.to ) }, from ${ GAME.from !== undefined ? first( GAME.from ) : GAME.door.name }` : '';
}

/** The game's bar: whom to find, the jumps, and, at the end, the ways on. */
function gameSay() {
	const bar = $( 'game' );
	bar.hidden = !document.body.classList.contains( 'challenge' );
	if ( bar.hidden ) {
		return;
	}
	if ( document.activeElement !== $( 'goal' ) && GAME ) {
		$( 'goal' ).value = first( GAME.to );
	}
	if ( !GAME ) {
		$( 'jumps' ).replaceChildren();
		$( 'after' ).replaceChildren();
		return;
	}
	const par = GAME.par !== undefined ? ` It can be done in ${ GAME.par }.` : '';
	$( 'jumps' ).replaceChildren( ...( !GAME.path.length ? [ h( 'b', null, `Pick anyone ${ GAME.door.band ? 'in' : 'on' } ${ GAME.door.name } to start` ), ', then six jumps or less' ] :
		GAME.done ? ( GAME.won ?
		[ h( 'b', null, `Found in ${ K.plural( GAME.jumps, 'jump' ) }: you win!` ), GAME.par !== undefined && GAME.jumps <= GAME.par ? ' The fewest there are! 🎯' : par ] :
		[ h( 'b', null, `Found, in ${ GAME.jumps } jumps: more than six.` ), ' Grab a banjo. 🪕' ] ) :
		GAME.jumps > SIX ? [ h( 'b', null, `${ GAME.jumps } jumps: past six.` ), " Back up, or it's the banjo. 🪕" ] :
		[ h( 'b', null, `${ GAME.jumps } of ${ SIX } jumps` ), ` · from ${ first( GAME.from ) }` + ( GAME.par !== undefined ? `, it can be done in ${ GAME.par }` : '' ) ] ) );
	const after = [];
	if ( GAME.done ) {
		after.push( h( 'button', { type: 'button', onclick: () => go( { way: true } ) }, 'Your way' ),
			h( 'button', { type: 'button', onclick: () => go( { a: GAME.from, b: GAME.to } ) }, 'The shortest' ) );
		const plays = K.wayPlays( G, K.wayOf( G, GAME.path ).steps );
		if ( plays.length ) {
			after.push( h( 'a', { class: 'play-way', href: HOME + plays[ 0 ].to, target: '_top', title: 'Play ' + plays[ 0 ].song + ' in Rabbithole' },
				playMark(), ' Play it in Rabbithole' ) );
		}
	}
	$( 'after' ).replaceChildren( ...after );
	const restart = $( 'restart' );
	restart.textContent = GAME.done ? 'New game' : 'New start';
	restart.title = GAME.done ? 'Someone new to find, from somewhere new' : 'Start again from somewhere else';
	restart.classList.toggle( 'again', GAME.done );
	pathSay();
}

/** A little confetti, once, over the graph; none for a reader who has asked for less motion. */
function confetti() {
	if ( still ) {
		return;
	}
	const box = $( 'confetti' );
	const hues = [ '#1976d2', '#c2185b', '#e65100', '#7b1fa2', '#00838f' ];   // not gold: gold means a Permanent Release
	box.replaceChildren( ...Array.from( { length: 34 }, ( _, i ) => h( 'i', { style: `left:${ ( 4 + Math.random() * 92 ).toFixed( 1 ) }%;` +
		`background:${ hues[ i % hues.length ] };animation-delay:${ ( Math.random() * 0.35 ).toFixed( 2 ) }s;` +
		`--dx:${ Math.round( ( Math.random() * 2 - 1 ) * 70 ) }px;--r:${ Math.round( Math.random() * 720 - 360 ) }deg` } ) ) );
	box.hidden = false;
	setTimeout( () => {
		box.hidden = true;
		box.replaceChildren();
	}, 2300 );
}

/** The way taken, as a chain from where they started to whom they found: each step's line says what joins the two. */
function wayScene() {
	const { W, H } = frame();
	const sc = newScene();
	const { way, steps } = K.wayOf( G, GAME.path );
	const a = way[ 0 ], b = way[ way.length - 1 ];
	const L = Math.max( 1, steps.length );
	const en = endNames( a, b, W );
	const lay = K.ladder( { W, H, hops: L, chains: 1, la: en.la, lb: en.lb } );
	if ( lay.upright ) {
		addNode( sc, a, lay.A, 'subject', { rabbit: true, side: 'right', label: cut( first( a ), FONT.subject, W - lay.A.x - 42 ) } );
		addNode( sc, b, lay.B, 'subject', { side: 'right', label: cut( first( b ), FONT.subject, W - lay.B.x - 42 ) } );
	} else {
		addEnds( sc, a, b, lay, en, W );
	}
	const room = ( lay.B.x - lay.A.x ) / L - 10;
	way.slice( 1, -1 ).forEach( ( id, i ) => {
		const level = i + 1;
		const at = lay.at( 0, level );
		addNode( sc, id, lay.upright ? at : Object.assign( at, { below: level % 2 === 0 } ), 'named', lay.upright ?
			{ lit: true, side: 'right', label: cut( first( id ), FONT.named, W - at.x - 30 ), delay: 120 + level * 90 } :
			Object.assign( { lit: true, delay: 120 + level * 90 }, fitName( first( id ), at.x, Math.max( 4, at.x - room / 2 ), Math.min( W - 4, at.x + room / 2 ), FONT.named ) ) );
	} );
	steps.forEach( ( st, i ) => {
		if ( !st.tie ) {
			return;                                                  // typed in: no line to draw
		}
		const pu = sc.nodes.get( 'p' + st.u ), pv = sc.nodes.get( 'p' + st.v );
		addLine( sc, st.u, st.v, st.tie, { emph: true, role: 'hop', c: i === 0 ? st.v : st.u, delay: 160 + i * 90 } );
		const span = lay.upright ? Math.min( 230, W - 2 * Math.abs( W / 2 - pu.x ) - 16 ) : Math.abs( pv.x - pu.x ) - 44;
		placePills( sc, st.u, st.v, st.tie, ( pu.x + pv.x ) / 2 - span / 2, ( pu.x + pv.x ) / 2 + span / 2, ( pu.y + pv.y ) / 2, 1, 1, 200 + i * 90 );
	} );
	sc.chain = way;
	sc.head = [ 'Your way to ', nameLink( GAME.to ), ' ', h( 'button', { type: 'button', class: 'turn again', title: 'Someone new to find, from somewhere new', onclick: newGame }, 'New game' ) ];
	sc.sub = [ h( 'b', null, K.plural( GAME.jumps, 'jump' ) ), ` from ${ first( GAME.from ) }` + ( GAME.par !== undefined ? `; the fewest it can be done in is ${ K.plural( GAME.par, 'hop' ) }` : '' ) ];
	return sc;
}

/**
 * "Know a connection? Tell us." (Justin, 17:40Z; re's spec, Cryptograss:Bacon graphs/Discovery, "The box"): plain
 * text, up to 2,000 characters, to Cryptograss talk:Connection inbox, written there by a system account so a
 * signed-out visitor's address is never published. The wiki keeps it as text: nothing in it is run or followed.
 */
function tellBox( about, from ) {
	const what = h( 'input', { type: 'text', maxlength: 200, value: about, 'aria-label': 'Who or what the connection is about' } );
	const note = h( 'textarea', { maxlength: 2000, rows: 4, placeholder: 'Who played with whom, and where: a record, a show, a night you were there. A way to reach you, if you want an answer.' } );
	const said = h( 'p', { class: 'sub', role: 'status' } );
	const send = h( 'button', { type: 'button', onclick: async () => {
		const text = note.value.trim(), who = what.value.trim();
		if ( !text ) {
			said.textContent = 'Write the connection first.';
			return;
		}
		if ( !who ) {
			// re's module (pickipedia:re/connection-note) takes no note without it.
			said.textContent = 'Say who or what it’s about.';
			return;
		}
		send.disabled = true;
		said.textContent = 'Sending…';
		try {
			const t = await wiki( { action: 'query', meta: 'tokens' } );
			// The caps are the module's own: about and from 200, the note 2,000.
			const r = await wiki( { action: 'connectionnote', about: who.slice( 0, 200 ), from: from.slice( 0, 200 ),
				note: text.slice( 0, 2000 ), token: t.query.tokens.csrftoken }, true );
			if ( r.connectionnote && r.connectionnote.result === 'Success' ) {
				note.value = '';
				said.replaceChildren( 'Thank you: it’s in the ', h( 'a', { href: HOME + '/wiki/Cryptograss_talk:Connection_inbox', target: '_top' }, 'inbox' ),
					'. If it turns into a walk, the link goes there too.' );
				return;
			}
			throw new Error( r.error ? r.error.info || r.error.code : 'no answer' );
		} catch ( err ) {
			said.replaceChildren( 'It didn’t go through (' + err.message + '). You can write it on the ',
				h( 'a', { href: HOME + '/wiki/Cryptograss_talk:Connection_inbox', target: '_top' }, 'inbox page' ), ' itself.' );
		} finally {
			send.disabled = false;
		}
	} }, 'Send' );
	return h( 'details', { class: 'tell' }, h( 'summary', null, 'Know a connection we don’t? Tell us' ),
		h( 'p', { class: 'sub' }, 'Plain text, read by a person. It’s public on the wiki, so leave contact info only if you want it seen.' ),
		what, note, h( 'div', { class: 'acts' }, send ), said );
}

/**
 * "? I know of a missing connection", in sight the whole of a challenge (Justin, #connectome, 29 Nov 2026, 19:25Z: "At
 * all times in challenge mode, I'd like to have a small, subtle-but-still-visible '? I know of a missing connection'
 * that will modally pull up the same box as is on the FAQ page"): in the game's bar, and under the rules on the
 * Oracle's challenge, where the bar isn't. The FAQ's own box (tellBox), open, over whatever is up, the Oracle's front
 * page too; about whom the challenge is to find, and saying where it was sent from. Its ×, a press outside it, or
 * Escape puts it away, and the button it came from has the focus back.
 */
let tellFrom = null;
function tellOpen( from ) {
	const el = $( 'tellbox' ), to = GAME ? GAME.to : ORACLE.goal;
	tellFrom = from || document.activeElement;
	const box = tellBox( to !== null && to !== undefined ? first( to ) : '', GAME ? gameFrom() : ( to !== null && to !== undefined ?
		`the challenge to find ${ first( to ) }, before it began` : 'the challenge' ) );
	box.open = true;
	el.replaceChildren( h( 'div', { class: 'tell-panel' }, box,
		h( 'button', { type: 'button', class: 'x', 'aria-label': 'Close', title: 'Close', onclick: tellClose }, '\u00d7' ) ) );
	el.onclick = ( ev ) => {
		if ( ev.target === el ) {
			tellClose();                                             // a press outside the box
		}
	};
	el.hidden = false;
	box.querySelector( 'textarea' ).focus( { preventScroll: true } );
}

function tellClose() {
	const el = $( 'tellbox' );
	if ( el.hidden ) {
		return;
	}
	el.hidden = true;
	el.replaceChildren();
	if ( tellFrom && tellFrom.focus && document.contains( tellFrom ) ) {
		tellFrom.focus();
	}
	tellFrom = null;
}
document.querySelectorAll( '.tellnow' ).forEach( ( b ) => b.addEventListener( 'click', ( e ) => tellOpen( e.currentTarget ) ) );

/* ------------------------------------------------------------------------------------------------------------
 * Going places
 * --------------------------------------------------------------------------------------------------------- */

function label( v ) {
	if ( v.way ) {
		return 'Your way to ' + first( GAME.to );
	}
	if ( v.walk ) {
		return walkWhose ? walkWhose.title : 'Your rabbithole';
	}
	if ( v.x ) {
		return v.x.map( xName ).join( ' + ' );
	}
	if ( v.pg !== undefined ) {
		const bd = v.band && v.era !== undefined ? K.bandPage( G, v.pg ) : null;
		return bd ? v.pg + ' (' + ( v.era === -1 ? 'all' : K.lineupSpan( G, bd, v.era ) ) + ')' : v.pg;
	}
	if ( v.cut !== undefined && G.songcast[ v.cut ] ) {
		const c = G.songcast[ v.cut ];
		return c.song + ( c.on && c.on.length ? ' · ' + G.music[ c.on[ 0 ] ].title : '' );
	}
	if ( v.s !== undefined ) {
		return v.s;
	}
	if ( twoView( v ) ) {
		return K.called( G, M( v.m ) ).name + ' ⟷ ' + K.called( G, M( v.mb ) ).name;      // their names alone: a show's band and night are in its own graph
	}
	if ( v.m !== undefined ) {
		const c = K.called( G, M( v.m ) );
		return c.name + ( c.glyph === 'show' && c.sub ? ' · ' + c.sub : '' );
	}
	return v.b === undefined ? first( v.a ) : first( v.a ) + ' ⟷ ' + first( v.b );
}

const same = ( v, w ) => !!v && !!w && v.a === w.a && v.b === w.b && v.rec === w.rec && cardOn( v ) === cardOn( w ) && v.m === w.m && v.mb === w.mb && v.s === w.s && v.cut === w.cut && v.pg === w.pg && !!v.band === !!w.band && v.era === w.era &&
	v.playing === w.playing && xKey( v ) === xKey( w );

/** Where each thing in sight is now, by what it stands for: a picker ('p' and their number) or a piece ('m' and its). */
function whereabouts() {
	const at = new Map();
	for ( const kind of [ 'node', 'pill' ] ) {
		for ( const [ , it ] of live[ kind ] ) {
			if ( !it.dead && it.d.is && !at.has( it.d.is ) ) {
				at.set( it.d.is, { x: it.x, y: it.y } );
			}
		}
	}
	return at;
}

/** Where each thing in a scene comes to rest, by what it stands for. */
function settled( sc ) {
	const at = new Map();
	for ( const part of [ sc.nodes, sc.pills ] ) {
		for ( const d of part.values() ) {
			if ( d.is && !at.has( d.is ) ) {
				at.set( d.is, { x: d.x, y: d.y } );
			}
		}
	}
	return at;
}

let turned = 0;                  // when the view last changed
let lost = '';                   // an address that named nothing the graph knows: said under the headline until the reader moves on

/**
 * The same, where there is no headline to say it under. In Rabbithole's shell the graph has none (body.shell #say),
 * so a link to something the graph doesn't hold drew someone else and said nothing: a show page's "This show on a
 * bacon graph", pressed before a build had read the page, looked like a link to a picker picked at random (Justin,
 * #connectome, 6 Dec 2026, 03:26Z: "doesn't work; it seems to redirect to a random picker"). There it is said in
 * #astray, a strip over the graph, until the reader moves on. Set before a view is laid out: the strip takes the
 * graph's room, and a layout made for the frame without it is made twice.
 */
function astraySay() {
	const on = SHELL && !MINI && !!lost && trail.length < 2;
	$( 'astray' ).hidden = !on;
	$( 'astray' ).textContent = on ? lost : '';
}

/** What the wiki answers, for a question put to its API; null where it can't be asked. */
function askWiki( q ) {
	return fetch( HOME + '/api.php?' + new URLSearchParams( Object.assign( { action: 'query', format: 'json', formatversion: 2 }, q, HOME ? { origin: '*' } : {} ) ) )
		.then( ( r ) => ( r.ok ? r.json() : null ) ).then( ( d ) => ( d && d.query ) || null ).catch( () => null );
}

/** The wiki's pages that link a tape on archive.org, once asked: item -> their titles. Asked again at each load. */
const tapePages = new Map();
/**
 * "I was there", on a show's graph: the way to its page, or to the form that makes it one, with everything the graph
 * knows of the night filled in (K.thereAt). In a tab of its own, so what plays goes on playing. The tape's page is asked
 * of the wiki itself, not of the build, so a page made a minute ago is found.
 */
function thereSay() {
	const el = $( 'there' );
	if ( !el ) {
		return;
	}
	const pc = SHELL && !MINI && pieceView( view ) ? M( view.m ) : null, m = pc && pc.kind === 'show' ? G.music[ pc.m ] : null;
	const at = m ? K.thereAt( m, tapePages.get( K.tapeOf( m ) ) ) : null;
	el.hidden = !at;
	if ( !at ) {
		return;
	}
	const out = { target: '_blank', rel: 'noopener' };
	el.replaceChildren( h( 'a', Object.assign( { href: HOME + at.write, title: at.page ? 'Say what you remember, on the show\'s page' : 'Make this show a page, and say what you remember' }, out ), '✎ I was there' ),
		...( at.page ? [ h( 'a', Object.assign( { class: 'page', href: pageUrl( at.page ), title: at.page }, out ), 'its page ↗' ) ] : [] ) );
	if ( at.tape && !tapePages.has( at.tape ) ) {
		tapePages.set( at.tape, [] );
		askWiki( { list: 'exturlusage', euquery: 'archive.org/details/' + at.tape, eunamespace: 0, eulimit: 50 } ).then( ( q ) => {
			if ( !q ) {
				tapePages.delete( at.tape );                         // no answer: asked again when the show next comes round
				return;
			}
			tapePages.set( at.tape, [ ...new Set( ( q.exturlusage || [] ).map( ( x ) => x.title ) ) ] );
			if ( tapePages.get( at.tape ).length ) {
				thereSay();
			}
		} );
	}
}

/**
 * The view for a show page the graph has no node of: its tape's, where the page links one the graph has read. A page
 * made from a tape names nobody on stage, the tape does, so its own "This show on a bacon graph" (Template:Show) named
 * something the graph would never hold. null where there is none, or the wiki doesn't answer in four seconds.
 */
async function byItsTape( asked ) {
	const title = /^wiki:(Show:.*)$/i.exec( asked || '' );
	if ( !title ) {
		return null;
	}
	const q = await Promise.race( [ askWiki( { prop: 'extlinks', titles: title[ 1 ], ellimit: 100 } ), new Promise( ( r ) => setTimeout( r, 4000, null ) ) ] );
	for ( const l of ( q && q.pages && q.pages[ 0 ] && q.pages[ 0 ].extlinks ) || [] ) {
		const item = /^(?:https?:)?\/\/archive\.org\/details\/([^/?#]+)/.exec( l.url || '' ), v = item && parse( new URLSearchParams( { m: 'lma:' + item[ 1 ] } ) );
		const at = v && pieceView( v ) ? K.thereAt( G.music[ M( v.m ).m ], [ title[ 1 ].replace( /_/g, ' ' ) ] ) : null;
		if ( at && at.page ) {
			return v;
		}
	}
	return null;
}

/** Show the view. again: the same view, laid out afresh because the frame changed; everyone keeps the seat they had. */
/**
 * A headline's buttons, where the graph has no headline. In Rabbithole it has none (body.shell #say: Justin, 21 Nov
 * 2026, "let's nix it"), and what the headline let a reader do went out of sight with it: another turn of a picker's
 * company ("↻ others"). Justin, #connectome, 4 Dec 2026, 06:30Z: "what happened to the 'others' button with the
 * refresh-like icon?" There it stands in the graph's bottom row, after the key's button and the options'. A
 * challenge's "New game" (.again) stays where it was: the challenge has its own bar, with its own way to start again.
 */
function headButtons() {
	if ( !SHELL ) {
		return;
	}
	const buttons = [ ...$( 'say' ).querySelectorAll( 'h1 button.turn:not( .again )' ) ];
	$( 'more' ).replaceChildren( ...buttons );
	$( 'more' ).hidden = !buttons.length;
}

/** The frame a view is drawn for: its size, and what else sets the drawing's scale. A view is put back as drawn only into the same frame. */
function fitNow() {
	return [ svg.clientWidth, svg.clientHeight, zoomed(), closer, MINI, coarse, UP, LONGER, HOPS, PIC ? 'picture' : '', rateSig() ].join( ' ' );
}

function show( quick, again ) {
	astraySay();
	thereSay();
	K.lens( view.lens || null );                                     // the view's own lens: a step back is as it was
	lensBox();
	const kept = asDrawn;
	asDrawn = null;
	// A view brought back, into another frame than it was drawn for (the window resized since, the player docked):
	// laid out afresh, with everything wanting the place it had.
	was = kept ? settled( kept.scene ) : again && scene ? settled( scene ) : whereabouts();
	homes = kept ? kept.scene.homes : again && scene ? scene.homes : null;
	if ( !again ) {
		turned = performance.now();
	}
	// the key's own words for a graph inside out (the music the circles, the pickers the lines). A show or a record in the
	// middle has its pickers round it, on braids, and is read by the other half of the key
	stage.classList.toggle( 'dual', ( view.m !== undefined && !showView( view ) && !recordView( view ) ) || !!view.walk );
	stage.classList.toggle( 'walking', !!view.walk );
	document.querySelector( 'main' ).classList.toggle( 'walking', !!view.walk );
	if ( kept ) {
		// What stands round the graph first (its headline, the way come), since those set the frame it is measured by.
		$( 'say' ).firstElementChild.replaceChildren( ...kept.scene.head.filter( Boolean ) );
		$( 'say' ).lastElementChild.replaceChildren( ...kept.scene.sub );
		$( 'back' ).hidden = trail.length < 2;
		pathSay();
	}
	// A picker's card as a column takes its width off the drawing before the drawing is measured (colOf).
	const col = colOf( view );
	stage.classList.toggle( 'card-col', !!col );
	stage.style.setProperty( '--card-col', col + 'px' );
	if ( kept && kept.fit === fitNow() && !view.walk && !view.way ) {
		scene = kept.scene;                                          // as it was drawn: nothing laid out again
		S = kept.S;
		words( kept.T );
		svg.setAttribute( 'viewBox', kept.box );
	} else {
		turnNow = ( view.b !== undefined || view.x || twoView( view ) ) && !view.way && !view.walk ? ( view.turn || 0 ) : 0;   // a relationship's turn, or several ways' (othersButton)
		scene = view.way ? wayScene() : view.walk ? walkScene( view ) : view.x ? complexScene( view ) : view.pg !== undefined ? ( view.band ? bandScene( view ) : pageScene( view ) ) : view.cut !== undefined ? songScene( view ) : twoView( view ) ? twoScene( view ) : view.m !== undefined ? pieceScene( view ) : ( view.b === undefined ? egoScene( view ) : view.bands ? bandWayScene( view ) : ( UP && !MINI ? uprightPair( view.a, view.b, view.rec ) : pairScene( view.a, view.b, view.rec ) ) );
		turnNow = 0;
		if ( cardOn( view ) && !col && !bandView( view ) ) {
			clearCard( scene, frame().W );                           // nothing small left under the card's corner
		}
	}
	if ( !view.walk && !view.way ) {
		drawn.set( view, { scene, fit: fitNow(), box: svg.getAttribute( 'viewBox' ), S, T, sel: Object.assign( {}, sel ) } );
	}
	stage.classList.toggle( 'carded', cardOn( view ) );
	turnBox();
	stage.classList.toggle( 'webbed', !!scene.web );
	stage.classList.toggle( 'banded', !!scene.banded );
	stage.classList.toggle( 'deep', !!scene.deep );
	$( 'say' ).firstElementChild.replaceChildren( ...scene.head.filter( Boolean ) );
	$( 'say' ).lastElementChild.replaceChildren( ...( lost && trail.length < 2 ? [ lost ] : scene.sub ) );
	headButtons();
	pathOver( scene, view );                                         // the rabbithole's path through it, where it is on it
	pathDrawn = pathSig();
	stage.classList.toggle( 'pathed', !!scene.pathed );
	put( scene, quick );
	hearSay();                                                       // whoever else is hearing what is drawn here
	const dials = scene.pills.has( 'rate' ) && walkRate ? walkRate.track : null;
	if ( dials !== toldDials ) {                                     // the player's own dials give way while these are in sight (Rabbithole's RateSong)
		toldDials = dials;
		tell( { dials } );
	}
	// with a lens on and something it takes in drawn, the rest steps back; with nothing of it in sight, nothing does
	stage.classList.toggle( 'lensed', !!K.lens() && !!svg.querySelector( '.inl' ) );
	keptSay();
	cardSay();
	fxApply();
	qrSay();
	qrRoom( quick );
	playSay();
	$( 'back' ).hidden = trail.length < 2;
	if ( !kept ) {
		pathSay();
	}
	document.title = K.pageTitle( { challenge: !!GAME, a: view.way || view.walk || view.a === undefined || view.a === null ? '' : ( view.bands && view.bands[ 0 ] ) || first( view.a ),
		b: view.way || view.walk || view.b === undefined ? '' : ( view.bands && view.bands[ 1 ] ) || first( view.b ), of: label( view ) } );
	const stays = !!again && sheetStays();
	if ( !stays ) {
		closeSheet();
	}
	closeDrop();
	hush();
	if ( stays ) {
		sheetAgain();
	}
}

/**
 * What stays in sight on the way from this view to the next: the connections the reader came by (Justin,
 * #connectome, 13 Nov 2026). Going to a picker, the pickers this view was about; going to a piece, the pickers
 * of the line it was on, and the other pieces named in sight; from one piece to the next, the one left behind.
 */
function carry( v ) {
	if ( view && v.m !== undefined && v.m === view.m && v.mb === undefined && ( ( ( v.hold || view.hold ) && v.hold !== view.hold ) || !!v.venue !== !!view.venue ) ) {
		return v;                                                    // the same show, with a holder's card or its venue's out or put away (holderCard, venueCard)
	}
	if ( view && cardable( v ) && cardable( view ) && v.a === view.a && v.cut === view.cut && v.m === view.m && v.playing === view.playing &&
		cardOn( v ) !== cardOn( view ) ) {
		return v;                                                    // the same view with its card out, or put away: the way in as it was
	}
	if ( !view || !scene || v.walk || v.way || v.x || v.pg !== undefined || v.b !== undefined || v.cut !== undefined || v.s !== undefined ||
		v.playing !== undefined || v.mb !== undefined ) {
		return v;                                                    // two pickers, a cut, a page or a solo: a view of its own, nothing brought along
	}
	if ( view.pg !== undefined ) {
		return v;                                                    // out of a page's graph: being on it together is no connection
	}
	// Out of a cut's graph (Justin, #connectome, 15 Nov 2026, 04:53Z): the way back is the cut itself — the
	// record's artist first, then the song's writer where they're on it, then the rest of the cut's ensemble
	// (K.homeward; 07:29Z); the line says the song, and plays it where the cut states a track.
	if ( v.a !== undefined && view.cut !== undefined && G.songcast && G.songcast[ view.cut ] ) {
		const entry = G.songcast[ view.cut ];
		const keep = K.homeward( entry, v.a ).slice( 0, 3 );
		const rec = ( entry.on || [] )[ 0 ];
		const track = rec !== undefined ? K.trackOn( G, rec, entry.song ) : undefined;
		return { a: v.a, keep, by: track !== undefined ? track : rec, via: view.cut };
	}
	if ( v.turn !== undefined && v.a === view.a && view.b === undefined && view.m === undefined ) {
		return { a: v.a, turn: v.turn, keep: view.keep, by: view.by, via: view.via };   // another turn: the same way in
	}
	// (a band's end of a way stands for the whole band, not the one of it the view keeps: only a picker's end comes along)
	const here = view.m !== undefined ? ( scene.tagged || [] ) : [ view.a, view.b ].filter( ( x, k ) => x !== undefined && !( view.bands && view.bands[ k ] ) );
	if ( v.m === undefined ) {
		const keep = [ ...new Set( ( v.keep || [] ).concat( here ) ) ].filter( ( x ) => x !== v.a ).slice( 0, 3 );
		return { a: v.a, keep, by: view.m };
	}
	const pills = [ ...scene.pills.values() ].filter( ( p ) => p.stands === 'piece' && !p.more && !p.shy && p.piece !== v.m ).map( ( p ) => p.piece );
	return { m: v.m, hand: v.hand || here, keep: view.m !== undefined ? [ view.m ] : [ ...new Set( pills ) ].slice( 0, 2 ) };
}

/** The bar's address follows the view. Each step forward is one of the browser's too, so its Back comes back —
 *  the graph on a wiki page and the walk in Rabbithole's drawer alike (Justin, #rabbithole, 15 Nov 2026,
 *  item 4: after exploring from "your rabbithole", the back button "needs to take you back to your
 *  rabbithole graph"). A step back is the browser's as well: popstate, below, shows it. */
function stamp( step ) {
	// Out of a kept graph, at /bacon/<id>, the address is the page's own again: a bare ?p= would stay under the id.
	const at = KEPT ? '/bacon/' + KEPT.id : ( keptAt() ? '/bacon' : '' ) + address( view );
	if ( step || freshStep || !stepAt ) {
		stepAt = ++stepSeq;
	}
	freshStep = false;
	steps.set( stepAt, { view, trail: trail.slice(), g: G } );
	if ( steps.size > 240 ) {
		steps.delete( steps.keys().next().value );                   // the oldest: Back to it lays it out afresh
	}
	// In the shell the step is the shell's to put in the browser's history: one history, the pane's pages and the
	// graph's steps in the order they were taken. This page's own address follows, for its links and its QR.
	history[ step && !SHELL ? 'pushState' : 'replaceState' ]( { bacon: stepAt, session: SESSION }, '', at );
	tellAt( step );
}

/** A view brought back, to be shown as it was drawn; its selection with it. */
function bringBack( v ) {
	view = v;
	asDrawn = drawn.get( v ) || null;
	sel = Object.assign( { picker: null }, asDrawn ? asDrawn.sel : null );
}

function go( v, quiet, asWas ) {
	oracleDone();
	v = asBand( v ) || v;                    // a lineup's own graph is its band's, that lineup round it
	const left = !!KEPT && !!view;
	if ( left ) {
		v = leaveKept( v );                  // a click that goes further goes into today's graph
		asWas = false;
	}
	if ( !v.walk && !v.way && v.pg === undefined && v.m === undefined && v.s === undefined && v.b === v.a ) {
		v = { a: v.a };
	}
	if ( v.mb !== undefined && ( v.mb === v.m || !M( v.mb ) ) ) {
		v = { m: v.m };                      // a piece and itself: the piece
	}
	// A last resort (K.lastResort): a view the part shown first has nothing for is drawn from all of it, and the next
	// one that isn't, from the part again. What a piece is numbered changes with what is in the graph, so the view
	// crosses over by its address, which names things; the way come was through a graph that is not this one.
	let crossed = false;
	if ( WHOLE && RESORT && !KEPT && !GAME ) {
		const need = ASKED || resortOf( v );
		if ( need !== ALL ) {
			const at = address( v );
			raise( need );
			v = parse( new URLSearchParams( at ) ) || { a: K.landing( G ) };
			crossed = trail.length > 0;      // a step on, though the way come is let go: Back still comes back from it
			trail.length = 0;
			asWas = false;
			lost = need ? resortSay( v ) : '';
		} else if ( need && !ASKED && !trail.length && !lost ) {
			lost = resortSay( v );           // come to by its address
		}
	}
	if ( asWas ) {
		bringBack( v );                      // a step of the way come back to, by the strip: as it was drawn
	} else {
		view = carry( v );
		sel = { picker: null };
	}
	if ( view.lens === undefined ) {
		view.lens = v.lens !== undefined ? v.lens : K.lens();      // a lens stays on from view to view, till it's turned off
	}
	trail.push( view );
	if ( trail.length > 60 ) {
		trail.shift();
	}
	show();
	stamp( !quiet && ( trail.length > 1 || left || fromOracle || crossed ) );
	fromOracle = false;
	if ( booted && !quiet ) {
		// The reader moved the graph, not Rabbithole's traverse: the player turns traverse off, and back on if
		// this is the song on now (Justin, #connectome, 18 Nov 2026).
		movedOff = SHELL && !steering && !( view.cut && view.cut === walkNow.cid ) ? performance.now() : 0;
		tell( { moved: true, cut: view.cut || null } );
	}
	// The page stays where the reader has it (Justin, #connectome, 15 Nov 2026: not to the top on every click).
	if ( GAME ) {
		gameStep();
	}
}

function choose( picked ) {
	Object.assign( sel, picked );
	show();
}

function back() {
	if ( trail.length < 2 ) {
		return;
	}
	history.back();                          // the browser's step, wherever the graph lives: popstate, below, shows it.
	                                         // One history, one way back — the ← here and the browser's Back agree.
}

/* ------------------------------------------------------------------------------------------------------------
 * The Oracle of Bluegrass Bacon: what /bacon opens on (Justin, #connectome, 19 Nov 2026, 07:10Z). A rocker of two,
 * challenge (the six degrees of bluegrass bacon) and explore (find music and connections and pickers). In a
 * challenge, whom to find, filled in from the address when it names someone, and "random" for someone else. Under
 * it, four mini constellations at random, one track, one picker, one show and one band (K.oraclePick; Justin, 30 Dec
 * 2026, 03:24Z: "on the front page of bacon: one track, one picker, one show, one band"); a click on one begins there.
 * --------------------------------------------------------------------------------------------------------- */

const ORACLE = { mode: 'explore', goal: null };

/*
 * What losing costs, from the wiki (Justin, #connectome, 21 Nov 2026, 01:56Z: "Let's make the text "Fail, and
 * you'll have to play the banjo. In an otherwise decent and upstanding band." part of a series of wiki-defined
 * phrases so that other can add to them, much like the slogans on the front page of magenta"). As Magenta:Slogans
 * is read: the page PickiPedia:Bacon taunts, one to a line that starts with *. Asked for once, as this page opens,
 * so it is in by the time the graph is; no page, an empty one, no answer in three seconds: the line it always was.
 * A taunt is words: quotes and links written wiki-fashion are read as their words, and it is set down as text.
 */
const TAUNT = "Fail, and you'll have to play the banjo. In an otherwise decent and upstanding band. Forever.";
const TAUNTS_PAGE = 'PickiPedia:Bacon_taunts';
let taunts = [];
function tauntsFrom( text ) {
	return String( text || '' ).split( '\n' ).filter( ( l ) => /^\*[^*]/.test( l ) )
		.map( ( l ) => l.slice( 1 ).replace( /\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1' ).replace( /'{2,}/g, '' ).replace( /<[^>]*>/g, '' ).replace( /\s+/g, ' ' ).trim() )
		.filter( ( l ) => l.length > 0 && l.length <= 240 ).slice( 0, 300 );
}
( function () {
	const stop = typeof AbortController === 'function' ? new AbortController() : null;
	const t = setTimeout( () => stop && stop.abort(), 3000 );
	fetch( HOME + '/index.php?title=' + TAUNTS_PAGE + '&action=raw&maxage=300&smaxage=300', stop ? { signal: stop.signal } : {} )
		.then( ( r ) => ( r.ok ? r.text() : '' ) ).then( ( text ) => {
			taunts = tauntsFrom( text );
		} ).catch( () => {} ).then( () => clearTimeout( t ) );
}() );
function taunt() {
	return taunts.length ? taunts[ Math.floor( Math.random() * taunts.length ) ] : TAUNT;
}
let fromOracle = false;          // the first step out of the Oracle is one of the browser's too, so its Back comes back here

/** Open the Oracle: mode 'explore' or 'challenge'; goal, whom to find (someone at random when not given). */
function oracleSay( mode, goal, note, again ) {
	const box = $( 'oracle' );
	ORACLE.mode = mode;
	ORACLE.goal = mode !== 'challenge' ? null : ( goal !== undefined && goal !== null ? goal : K.oracleGoal( G ) );
	GAME = null;
	document.body.classList.toggle( 'challenge', mode === 'challenge' );
	document.body.classList.add( 'intro' );
	box.querySelectorAll( 'input[name="oracle-mode"]' ).forEach( ( r ) => {
		r.checked = r.value === mode;
	} );
	box.querySelector( '.ask' ).hidden = mode !== 'challenge';
	const more = mode === 'explore' && $( 'triples' ).dataset.open === '1';
	box.querySelector( '.find' ).hidden = mode !== 'explore' || more;
	$( 'triples' ).hidden = !more;
	box.querySelector( '.complex-row' ).hidden = mode !== 'explore';
	if ( !again ) {
		$( 'pa' ).value = $( 'pb' ).value = '';
	}
	if ( mode !== 'challenge' || !again || !ORACLE.taunt ) {
		ORACLE.taunt = taunt();                                      // one for this asking; come back to by Back, the one it had
	}
	box.querySelector( '.note' ).textContent = note || '';
	oracleGoalSay();
	oracleMinis( again );
	box.hidden = false;
	gameSay();
	pathSay();
	document.title = K.pageTitle( { oracle: true, challenge: mode === 'challenge' } );
	history.replaceState( null, '', ( mode === 'challenge' && ORACLE.goal !== null ? challengeAddress( ORACLE.goal ) : '/bacon' ) + hosted() );
	stepAt = 0;                                                  // the Oracle is no step of the graph's: the next view takes a number of its own
	tellAt( false );
}

/** What an address this page writes for itself carries in Rabbithole, so a reload of the frame comes back hosted. */
function hosted() {
	return HOST ? '?host=' + HOST + ( SHELL ? '&shell=1' + ( BARLESS ? '&bar=1' : '' ) + ( steering ? '&steer=1' : '' ) : '' ) : '';
}

function oracleDone() {
	if ( $( 'oracle' ).hidden ) {
		return;
	}
	$( 'oracle' ).hidden = true;
	document.body.classList.remove( 'intro' );
}

/** Whom to find, in the box, and the rule, with their name a link to their page. */
function oracleGoalSay() {
	const box = $( 'oracle' );
	const rules = box.querySelector( '.rules' );
	if ( ORACLE.goal === null ) {
		box.querySelector( '#oracle-goal' ).value = '';
		rules.textContent = ORACLE.mode === 'challenge' ? 'Nobody here can be found from anywhere yet.' : '';
		return;
	}
	const to = P( ORACLE.goal );
	if ( document.activeElement !== box.querySelector( '#oracle-goal' ) ) {
		box.querySelector( '#oracle-goal' ).value = to.name;
	}
	const who = to.page ? h( 'a', { href: pageUrl( to.name ), target: '_top', title: to.name + "'s page on PickiPedia" }, to.name ) : h( 'b', null, to.name );
	rules.replaceChildren( 'Find ', who, ' in six jumps or less and you win. ' + ( ORACLE.taunt || TAUNT ) );
}

/** The four to start from, drawn small. */
function oracleMinis( again ) {
	const box = $( 'oracle' );
	// Come back to by the browser's Back, the Oracle offers the four it offered (the same mode and goal): "back to the
	// previous state entirely" (Justin, #connectome, 19 Nov 2026).
	const key = ORACLE.mode + ' ' + ORACLE.goal;
	const picked = again && ORACLE.offered && ORACLE.offered.key === key && ORACLE.offered.g === G ? ORACLE.offered.picked :
		K.oraclePick( G, ORACLE.mode === 'challenge' ? ORACLE.goal : undefined );
	ORACLE.offered = { key, picked, g: G };
	box.querySelector( '.pick' ).textContent = !picked.length ? 'Nowhere here leads to them yet. Try someone else.' :
		( ORACLE.mode === 'challenge' ? 'Pick where to start:' : 'Or start with one of these:' );   // under the two boxes, in explore
	box.querySelector( '.minis' ).replaceChildren( ...picked.map( miniEl ) );
}

/** The view one of the Oracle's places opens (K.oracleItems): a picker's, a track's (its song's own, where it has one),
 *  a show's, a band's. */
function oracleView( it ) {
	return it.kind === 'picker' ? { a: it.id } : it.kind === 'band' ? { pg: it.name, band: true } :
		it.kind === 'track' ? K.trackView( G, it.piece ) : { m: it.piece };
}

/** What one of the Oracle's places is called, and the line under that: { name, sub }. */
function oracleSays( it ) {
	if ( it.kind === 'picker' ) {
		const n = K.company( G, it.id ).length;
		return { name: first( it.id ), sub: ( P( it.id ).inst || 'a picker' ) + ( n ? ', with ' + K.plural( n, 'picker' ) : '' ) };
	}
	if ( it.kind === 'band' ) {
		return { name: it.name, sub: 'a band, with ' + K.plural( K.oracleCast( G, it ).length, 'member' ) };
	}
	const c = K.called( G, M( it.piece ) ), m = G.music[ M( it.piece ).m ];
	// A show leads with who played it, as its own graph does (Justin, #connectome, 31 Dec 2026, 17:38Z: "display the band /
	// picker name more prominently, like we do for the node name (ie, "{band/picker} live at {whatever}")")
	return it.kind === 'track' ? { name: c.name, sub: 'a track on ' + c.on } :
		{ name: K.liveAt( G, m, ( place ) => K.clip( place, 44 ) ), whole: K.liveAt( G, m ), sub: 'a show' + ( m.date ? ', ' + K.night( m.date ).replace( / /g, '\u00a0' ) : '' ) };
}

/** One mini constellation, as the graph draws it: a track or a show and who's on it, a band and who's in it, or a
 *  picker and who they've played with most. */
function miniEl( it ) {
	const W = 200, H = 150, C = { x: 100, y: 70 };
	const svg = s( 'svg', { class: 'mini-g', viewBox: `0 0 ${ W } ${ H }`, 'aria-hidden': 'true' } );
	const m = it.piece !== undefined ? G.music[ M( it.piece ).m ] : null, big = it.kind === 'picker' ? K.company( G, it.id ) : null;
	const around = ( big ? big.map( ( c ) => c.id ) : K.oracleCast( G, it ) ).slice( 0, 6 );
	const pts = around.map( ( id, i ) => {
		const a = -Math.PI / 2 + ( i + 0.5 ) * 2 * Math.PI / around.length;
		return { id, x: C.x + 62 * Math.cos( a ), y: C.y + 46 * Math.sin( a ), up: Math.sin( a ) < -0.3 };
	} );
	pts.forEach( ( p, i ) => {
		if ( !big ) {                                                // on it, or in it: the braid (ON_IT), with a hint of what it is
			const kin = m ? K.shade( m, it.kind === 'show' ? K.STAGE : K.TRACK ) : '';
			for ( const side of [ 1, -1 ] ) {
				svg.appendChild( s( 'path', { class: 'core t1 mb tw' + ( kin && kin !== 't0' ? ' k-' + kin : '' ), style: '--w:0.9', fill: 'none', d: plait( C, p, STRAIGHT, side ) } ) );
			}
			return;
		}
		// what two pickers share, in its own colour: gold is a Permanent track and nothing else
		const hue = K.tieShade( big[ i ].tie, G.music ), at = { x1: C.x, y1: C.y, x2: p.x, y2: p.y };
		if ( hue === 'pt' || hue === 'ps' ) {
			svg.appendChild( s( 'line', Object.assign( { class: 'glow ' + hue, 'stroke-width': 5 }, at ) ) );
			svg.appendChild( s( 'line', Object.assign( { class: 'core t2', 'stroke-width': 1.4 }, at ) ) );
		} else {
			svg.appendChild( s( 'line', Object.assign( { class: 'core ' + ( hue === 't0' ? 't0' : 't1 ' + hue + ' tw' ), style: '--w:1.6' }, at ) ) );
		}
	} );
	const face = ( g, file, r ) => {
		if ( !file ) {
			return false;
		}
		const img = s( 'image', { class: 'face', href: FACE + encodeURIComponent( file.replace( / /g, '_' ) ) + '&width=90', x: -r, y: -r, width: 2 * r, height: 2 * r,
			preserveAspectRatio: 'xMidYMid slice', 'clip-path': `circle(${ r }px at ${ r }px ${ r }px)` } );
		img.addEventListener( 'error', () => img.remove() );
		g.appendChild( img );
		g.appendChild( s( 'circle', { class: 'ring rim', r } ) );
		return true;
	};
	for ( const p of pts ) {
		const g = s( 'g', { class: 'pk named', transform: `translate(${ p.x },${ p.y })` } );
		g.appendChild( s( 'circle', { class: 'ring', r: 8.5, 'stroke-width': 1.5 } ) );
		face( g, P( p.id ).img, 8.5 );
		// Each name over or under its own picker, inside the card, so no name runs into the next card's.
		g.appendChild( s( 'text', { class: 'mini-name', x: 0, y: p.up ? -12.5 : 19.5, 'text-anchor': 'middle' }, K.clip( first( p.id ), 13 ) ) );
		svg.appendChild( g );
	}
	const mid = s( 'g', { class: m ? 'pk mu subject t' + m.tier + ( it.kind === 'show' ? ' sh' : '' ) + ( it.kind === 'show' && K.boardNight( G, M( it.piece ) ) ? ' sb' : '' ) :
		it.kind === 'band' ? 'pk page band' : 'pk subject', transform: `translate(${ C.x },${ C.y })` } );
	mid.appendChild( s( 'circle', { class: 'ring', r: 20 } ) );
	const mark = ( kind, scale ) => {
		const gl = glyph( kind );
		gl.setAttribute( 'transform', `scale(${ scale })` );
		mid.appendChild( gl );
	};
	if ( it.kind === 'band' ) {
		mark( 'era', 1.8 );
	} else if ( m ) {
		if ( !cover( mid, m.art, 20, () => {} ) ) {
			mark( it.kind, 1.5 );
		}
	} else if ( !face( mid, P( it.id ).img, 20 ) ) {
		mid.appendChild( rabbit( 0.8 ) );
	}
	svg.appendChild( mid );
	const { name, whole, sub } = oracleSays( it );
	return h( 'button', { type: 'button', class: 'mini ' + it.kind, title: ( ORACLE.mode === 'challenge' ? 'Start the challenge from ' : 'Start at ' ) + ( whole || name ),
		onclick: () => oracleBegin( it ) }, svg, h( 'b', null, name ), h( 'span', null, sub ) );
}

/** Begin where the reader picked: in a challenge, the game from there; else the graph there. */
function oracleBegin( it ) {
	const goal = ORACLE.mode === 'challenge' ? ORACLE.goal : null;
	fromOracle = true;
	if ( goal !== null ) {
		if ( it.kind === 'picker' ) {
			challenge( goal, it.id );
		} else {
			challengeDoor( goal, it );
		}
		return;
	}
	document.body.classList.remove( 'challenge' );
	trail.length = 0;
	go( oracleView( it ) );
}

$( 'oracle' ).querySelectorAll( 'input[name="oracle-mode"]' ).forEach( ( r ) => r.addEventListener( 'change', () => {
	if ( G && r.checked ) {
		oracleSay( r.value, r.value === 'challenge' ? ORACLE.goal || undefined : undefined );
	}
} ) );
$( 'oracle' ).querySelector( '.random' ).addEventListener( 'click', () => {
	if ( !G ) {
		return;
	}
	let to = K.oracleGoal( G );
	for ( let i = 0; i < 6 && to === ORACLE.goal; i++ ) {
		to = K.oracleGoal( G );                                      // someone other than who it was
	}
	oracleSay( 'challenge', to );
} );
$( 'oracle-goal' ).addEventListener( 'change', () => {
	const to = G ? K.find( G, $( 'oracle-goal' ).value ) : null;
	if ( to === null ) {
		$( 'oracle' ).querySelector( '.note' ).textContent = `The connectome doesn't know “${ $( 'oracle-goal' ).value.trim() }” yet.`;
		return;
	}
	if ( to !== ORACLE.goal ) {
		oracleSay( 'challenge', to );
	}
} );

/* ------------------------------------------------------------------------------------------------------------
 * The way you came, at the foot of the graph (Justin, #connectome, 19 Nov 2026, 03:46Z: "at the bottom, let's keep
 * a flow-chart style graph going of where you've jumped, so that when you go back it kinda unwinds ... In fact -
 * let's do that everywhere, even outside challenge mode!"). Each place is a step, joined to the one before by an
 * arrow, the newest at the right; a step back takes the last ones off, the last first; a click on one goes back
 * there. In a challenge the steps are the chain of jumps the reader is on, each arrow numbered, and the goal waits
 * at the end. Not in Rabbithole's frames, where the player moves the graph.
 * --------------------------------------------------------------------------------------------------------- */

const drawnPath = [];            // the steps drawn, in order: { key, li }

/** A view as a step on the way: its key (one place twice in a row is one step), what it's called, the way back. */
function stepOf( v ) {
	if ( v.x ) {
		return { key: 'x' + xKey( v ), kind: 'pair', label: label( v ), to: { a: v.a, x: v.x } };
	}
	if ( v.pg !== undefined ) {
		return v.band ? { key: 'B' + v.pg + '|' + ( v.era === undefined ? '' : v.era ), kind: 'page', label: label( v ), to: Object.assign( { pg: v.pg, band: true }, v.era !== undefined ? { era: v.era } : null ) } :
			{ key: 'g' + v.pg, kind: 'page', label: v.pg, to: { pg: v.pg } };
	}
	if ( v.cut !== undefined || v.s !== undefined ) {
		return { key: 'c' + ( v.cut !== undefined ? v.cut : v.s ), kind: 'music', label: label( v ), to: v.cut !== undefined ? { cut: v.cut, s: v.s } : { s: v.s } };
	}
	if ( twoView( v ) ) {
		return { key: 'm' + v.m + '-' + v.mb, kind: 'pair', label: label( v ), to: { m: v.m, mb: v.mb } };
	}
	if ( v.m !== undefined ) {
		return { key: 'm' + v.m, kind: 'music', label: label( v ), to: { m: v.m } };
	}
	if ( v.b !== undefined ) {
		return { key: 'p' + v.a + '-' + v.b, kind: 'pair', label: first( v.a ) + ' ⟷ ' + first( v.b ), to: { a: v.a, b: v.b } };
	}
	return { key: 'p' + v.a, kind: 'picker', id: v.a, label: first( v.a ), to: { a: v.a } };
}

/** The steps to draw: the challenge's chain, or the places the reader has been, each with where it is in the trail. */
function pathSteps() {
	if ( GAME ) {
		const door = GAME.door ? [ { key: 'door' + ( GAME.door.band ? GAME.door.name : GAME.door.piece ), kind: 'music', label: GAME.door.name, to: GAME.door.view, door: true } ] : [];
		return door.concat( GAME.path.map( ( id, j ) => ( { key: 'j' + j + '.' + id, kind: 'picker', id, label: first( id ), to: { a: id }, jump: j } ) ) );
	}
	const out = [];
	trail.forEach( ( v, ti ) => {
		if ( v.walk || v.way || v.playing !== undefined || ( v.a === undefined && v.m === undefined && v.cut === undefined && v.s === undefined && v.pg === undefined ) ) {
			return;
		}
		const st = Object.assign( stepOf( v ), { ti } );
		if ( out.length && out[ out.length - 1 ].key === st.key ) {
			out[ out.length - 1 ] = st;                              // another turn of the same place: still one step
		} else {
			out.push( st );
		}
	} );
	return out;
}

/*
 * "Play this rabbithole" (Justin, #rabbithole, 1 Dec 2026: "you can follow a rabbit hole, especially on mobile ...
 * you just click, click, click ... and then after your third click, let's have the bottom say, 'Play this rabbit
 * hole', with an icon"). The way come, as songs: between each picker stood at and the next, the first thing the two
 * share that plays (K.stepPlay), reached through the one left behind; a piece of music stood at, itself where it
 * plays. Each once, in the order walked.
 */
const WAY_FROM = 3;              // how many places make a way worth playing: the third click

function wayToPlay( steps ) {
	const out = Object.assign( [], { broken: [] } ), have = new Set();
	let last = null;                                              // the picker last stood at
	const via = ( id ) => ( id === null ? null : { name: first( id ), instrument: P( id ).inst || null } );
	const add = ( to, song, by ) => {
		if ( to && !have.has( to ) ) {
			have.add( to );
			const q = new URLSearchParams( to.slice( to.indexOf( '?' ) ) );
			out.push( { to, play: q.get( 'track' ), song: q.get( 'song' ) || song || null, via: via( by ) } );
		}
	};
	const between = ( u, v ) => {
		const tie = u !== null && u !== v && G.adj[ u ] ? G.adj[ u ].get( v ) : null;
		const p = tie ? K.stepPlay( G, tie, have ) : null;
		if ( p ) {
			add( p.to, p.song, u );
		} else if ( tie && !K.stepPlay( G, tie ) ) {
			// a line followed that nothing plays on, and why: a Permanent Release, say, which only wants putting up
			out.broken.push( { label: first( u ) + ' → ' + first( v ), why: K.silence( tie.ev.map( ( e ) => G.music[ e.m ] ) ) } );
		}
	};
	for ( const st of steps ) {
		if ( st.kind === 'picker' ) {
			between( last, st.id );
			last = st.id;
		} else if ( st.kind === 'pair' && ( st.to.x || st.to.mb !== undefined ) ) {
			last = null;                                             // several ways at once, or two pieces: no one picker to go on from
		} else if ( st.kind === 'pair' ) {
			between( last, st.to.a );
			between( st.to.a, st.to.b );
			last = st.to.b;
		} else if ( st.kind === 'music' && st.to.cut !== undefined ) {
			add( /^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{50,})$/.test( st.to.cut ) ? '/rabbithole/?track=' + encodeURIComponent( st.to.cut ) : '', st.to.s, last );
		} else if ( st.kind === 'music' && st.to.m !== undefined && M( st.to.m ) ) {
			const to = K.playOf( G, G.music[ M( st.to.m ).m ], M( st.to.m ).song );
			add( to, M( st.to.m ).song, last );
			if ( !to ) {
				out.broken.push( { label: st.label, why: K.silence( [ G.music[ M( st.to.m ).m ] ] ) } );   // a record or a show stood at that doesn't play
			}
		}
	}
	return out;
}

/**
 * The reader takes the wheel from the music: the way come starts here. The places the music took the graph to are
 * the songs it played, and "Play this rabbithole" over them offered to play again what had just been played (Justin,
 * #connectome, 16 Dec 2026, 04:10Z: "if I'm in bacon traverse mode, and I go away and do things in other tabs for a
 * while, and come back, I see the 'Play this rabbithole' button. But that's weird... because I just _did_ play the
 * rabbithole that it's talking about digging"). So the trail keeps only where the graph stands; the way, and its
 * bar, are the places the reader goes from here.
 */
function wheelTaken() {
	trail.splice( 0, Math.max( 0, trail.length - 1 ) );
}

/** The bar under the way come: there from the third place on, while something along the way plays. */
function wayPlaySay( steps ) {
	const bar = $( 'wayplay' );
	if ( !bar ) {
		return;
	}
	const plays = steps.length >= WAY_FROM ? wayToPlay( steps ) : Object.assign( [], { broken: [] } );
	// A way that went by a line nothing plays on is not a way to play: the bar is gone, and a word in its place
	// says which step, with the page that says why (Justin, #connectome, 3 Dec 2026, 04:20Z).
	// A Permanent Release is never called Defective (Justin, #connectome, 4 Dec 2026, 07:06Z, of a way through The
	// Place to Which I'll Return, Someday, on Vowel Sounds: "it's saying that [it] is a defective release. But it's
	// not - it's straight-to-copyleft!"). It was called one because every step that doesn't play was. A step on
	// something whose licence lets anyone host it says that instead: it doesn't play yet, for want of a recording
	// put on PickiPedia, and the word leads to what a Permanent Release is. A Full Release, a show with no tape and a
	// band's lineup aren't Defective either, and each says what it is (K.silence).
	if ( plays.broken.length ) {
		const one = plays.broken[ 0 ], rest = plays.broken.length > 1 ? ', and ' + K.plural( plays.broken.length - 1, 'more step' ) : '';
		const [ said, page ] = SILENCE[ one.why ] || SILENCE.defective, why = one.label + rest + ': ' + said;
		bar.hidden = false;
		bar.replaceChildren( h( 'p', { class: 'off' }, one.why === 'permanent' ? 'This rabbithole doesn’t play yet ' : 'This rabbithole doesn’t play ',
			h( 'a', { href: page, target: '_blank', rel: 'noopener', title: why, 'aria-label': why }, '?' ) ) );
		return;
	}
	bar.hidden = !plays.length;
	if ( !plays.length ) {
		bar.replaceChildren();
		return;
	}
	const count = K.plural( plays.length, 'song' ), say = 'Play this rabbithole: ' + count + ', in the order you came';
	const inside = [ playMark(), h( 'b', null, 'Play this rabbithole' ), h( 'span', { class: 'n' }, count ) ];
	// In Rabbithole, the way is handed over whole; anywhere else the link opens Rabbithole on its first song.
	bar.replaceChildren( HOST ?
		h( 'button', { type: 'button', title: say, onclick: () => tell( { way: plays.map( ( p ) => ( { play: p.play, song: p.song, via: p.via } ) ) } ) }, ...inside ) :
		h( 'a', { href: HOME + plays[ 0 ].to, target: '_top', title: say }, ...inside ) );
}

/** Back to a step: the chain unwinds to it, or the trail does, as the crumbs did. */
function pathBack( st ) {
	if ( GAME && st.door ) {
		if ( !atDoor( view ) ) {
			go( st.to );                                             // back to the track they came in by
		}
		return;
	}
	if ( GAME ) {
		if ( st.id !== view.a || view.b !== undefined || view.m !== undefined ) {
			go( { a: st.id } );
		}
		return;
	}
	if ( st.ti >= trail.length - 1 ) {
		return;
	}
	const old = trail[ st.ti ];
	trail.splice( st.ti );                                       // it, and all since, come off; go() puts it back on
	go( old, false, true );                                      // as it was when they were there
}

function stepEl( st, i ) {
	const p = st.kind === 'picker' ? P( st.id ) : null;
	const face = p && p.img ? h( 'img', { class: 'face', src: FACE + encodeURIComponent( p.img.replace( / /g, '_' ) ) + '&width=60', alt: '' } ) : null;
	if ( face ) {
		face.addEventListener( 'error', () => face.replaceWith( h( 'span', { class: 'mark picker', 'aria-hidden': 'true' } ) ) );
	}
	const n = GAME ? st.jump : undefined;                           // a jump's number; none into the track's first picker
	const hop = i > 0 ? h( 'span', { class: 'hop' + ( n > SIX ? ' over' : '' ), 'aria-hidden': 'true' }, n > 0 ? h( 'i', null, String( n ) ) : null ) : null;
	return h( 'li', { class: 'step ' + st.kind }, hop,
		h( 'button', { type: 'button', title: 'Back to ' + st.label, onclick: () => pathBack( st ) },
			face || h( 'span', { class: 'mark ' + st.kind, 'aria-hidden': 'true' } ), h( 'span', { class: 'nm' }, st.label ),
			st.to && st.to.m !== undefined && st.to.mb === undefined ? gemsInline( st.to.m ) : null ) );
}

/** A show's gems in a line of text (the path's steps): the same marks, in an svg of their own; null for none. */
function gemsInline( piece ) {
	const all = K.stonesOf( G, piece ).length, k = 0.5 * GEM, w = gemsWide( all ) * k + 1, h = 15 * k;
	const g = all ? gems( piece, w / 2, 0, 0.5 ) : null;
	if ( !g ) {
		return null;
	}
	return s( 'svg', { class: 'gems-inline', width: w.toFixed( 1 ), height: h.toFixed( 1 ), viewBox: `0 ${ ( -h / 2 ).toFixed( 1 ) } ${ w.toFixed( 1 ) } ${ h.toFixed( 1 ) }` }, g );
}

function pathSay() {
	const nav = $( 'path' ), ol = nav.firstElementChild;
	const steps = !view || !G || ( HOST && !steering ) || view.way || view.walk ? [] : pathSteps();
	let keep = 0;
	while ( keep < steps.length && keep < drawnPath.length && steps[ keep ].key === drawnPath[ keep ].key ) {
		keep++;
	}
	// What's gone comes off the end, the last first: the way unwinds.
	drawnPath.splice( keep ).reverse().forEach( ( x, i ) => {
		x.li.classList.add( 'going' );
		x.li.style.transitionDelay = ( still ? 0 : i * 60 ) + 'ms';
		setTimeout( () => x.li.remove(), still ? 0 : 330 + i * 60 );
	} );
	const fresh = steps.slice( keep ).map( ( st, i ) => ( { key: st.key, li: stepEl( st, keep + i ) } ) );
	let at = keep ? drawnPath[ keep - 1 ].li : null;
	fresh.forEach( ( x, i ) => {
		x.li.classList.add( 'coming' );
		x.li.style.transitionDelay = ( still ? 0 : i * 60 ) + 'ms';
		if ( at ) {
			at.after( x.li );
		} else {
			ol.prepend( x.li );
		}
		at = x.li;
	} );
	drawnPath.push( ...fresh );
	drawnPath.forEach( ( x, i ) => x.li.classList.toggle( 'here', i === drawnPath.length - 1 ) );
	// In a challenge, whom they're finding, at the end of the way, as far off as they still are.
	const ghost = ol.querySelector( ':scope > li.goal' );
	if ( ghost ) {
		ghost.remove();
	}
	if ( GAME && !GAME.done && drawnPath.length ) {
		ol.append( h( 'li', { class: 'goal' }, h( 'span', { class: 'hop far', 'aria-hidden': 'true' } ),
			h( 'span', { class: 'target' }, '🎯 ', first( GAME.to ) ) ) );
	}
	nav.hidden = steps.length < ( GAME ? 1 : 2 );                 // outside a challenge, one place is no way yet
	$( 'pathx' ).hidden = !!GAME;                                // a challenge's chain is the game's own: it has its restart
	wayPlaySay( GAME ? [] : steps );
	const bar = $( 'wayplay' );
	stage.style.setProperty( '--path', ( ( nav.hidden ? 0 : nav.offsetHeight ) + ( bar && !bar.hidden ? bar.offsetHeight : 0 ) ) + 'px' );   // the QR code sits above it too
	if ( fresh.length ) {
		void ol.offsetWidth;                                     // laid out closed, so they open
		fresh.forEach( ( x ) => x.li.classList.remove( 'coming' ) );
	}
	if ( !nav.hidden ) {                                         // the newest in sight, once the new ones have opened
		nav.scrollTo( { left: nav.scrollWidth, behavior: still ? 'auto' : 'smooth' } );
		// at a frame, where the page is laid out anyway: from a timer it had the page laid out again in mid-slide
		setTimeout( () => requestAnimationFrame( () => nav.scrollTo( { left: 1e6, behavior: still ? 'auto' : 'smooth' } ) ), still ? 0 : 380 );
	}
}

/* ------------------------------------------------------------------------------------------------------------
 * A bacon graph kept as shared (Justin, #connectome, 16 Nov 2026): "a permalink that I can copy and paste to
 * someone and share that exact thing so they can explore all the same nodes, all the same connections". 🔗
 * keeps the view on the wiki as a page, Bacon:<id> (K.keep: the part of graph.json it stands on), and copies
 * /bacon/<id>. Opened, it is drawn from what was kept, by the same scenes; today's graph says what has changed
 * since, and a click that goes further goes into today's graph.
 * --------------------------------------------------------------------------------------------------------- */

/** The kept graph this address names, or ''. */
function keptAt() {
	const m = /^\/bacon\/([0-9a-z]{11})\/?$/.exec( location.pathname );
	return m && K.KEPT_ID.test( m[ 1 ] ) ? m[ 1 ] : '';
}

/** Everything drawn goes, at once: the next view is of another graph, whose numbers are not this one's. */
function forget() {
	for ( const kind of Object.keys( live ) ) {
		for ( const it of live[ kind ].values() ) {
			it.el.remove();
		}
		live[ kind ].clear();
	}
	was = new Map();
	scene = null;
	view = null;
	trail.length = 0;
}

/** The view to keep, as its page will hold it: who's in sight, the view's address, and the graph under them. */
function keptDoc( kind ) {
	const nodes = [ ...scene.nodes.values() ], tags = [ ...scene.pills.values() ].filter( ( p ) => p.stands === 'picker' );
	const pickers = [ ...new Set( nodes.filter( ( n ) => n.stands === 'picker' ).map( ( n ) => n.id )
		.concat( tags.flatMap( ( p ) => [ p.id, ...( p.who || [] ) ] ) ).filter( ( id ) => typeof id === 'number' ) ) ];
	const musics = [];
	const piece = ( id ) => {
		if ( id !== undefined && id !== null && M( id ) ) {
			musics.push( M( id ).m, ...( M( id ).also || [] ) );
		}
	};
	nodes.filter( ( n ) => n.stands === 'piece' ).forEach( ( n ) => piece( n.piece ) );
	[ view.m, view.by ].forEach( piece );
	[ view.cut, view.via ].forEach( ( cid ) => cid && G.songcast && G.songcast[ cid ] && musics.push( ...( G.songcast[ cid ].on || [] ) ) );
	const q = new URLSearchParams( rawAddress( view ).slice( 1 ) );
	q.delete( 'turn' );                          // the kept graph holds only who was in sight: its first turn is them
	// Whose every tie is kept: a constellation's middle, since who of their company is drawn is chosen from all of
	// it; a record's or a show's own pickers, since what else of theirs is drawn is chosen from all they're on.
	const hubs = kind === 'c' ? [ view.a ] : ( view.m !== undefined && M( view.m ) ? M( view.m ).cast : [] );
	return { bacon: 1, kind, view: '?' + q, built: RAW.built || '', on: pickers.map( first ), graph: K.keep( RAW, pickers, musics, hubs, [ ...scene.pills.values() ].filter( ( p ) => p.stands === 'forkband' ).map( ( p ) => p.band ) ) };
}

/** The kept graph's page: who's in it, as links (so each picker's page knows), and what was kept, unseen. */
function keptPage( id, doc, text ) {
	const named = doc.on.map( ( n ) => '* ' + ( /^[^#<>[\]{}|]+$/.test( n ) ? '[[:' + n + ']]' : n.replace( /[#<>[\]{}|]/g, '' ) ) );
	return `{{Bacon graph|kind=${ doc.kind }|id=${ id }|built=${ doc.built }|view=${ doc.view }}}\n${ named.join( '\n' ) }\n` +
		`<pre class="bacon-graph-data" style="display:none">${ text }</pre>\n`;
}

async function wiki( params, post ) {
	const q = new URLSearchParams( Object.assign( { format: 'json', formatversion: 2 }, params ) );
	const r = await fetch( '/api.php' + ( post ? '' : '?' + q ), post ? { method: 'POST', body: q, credentials: 'same-origin' } :
		{ credentials: 'same-origin', cache: 'no-store' } );
	if ( !r.ok ) {
		throw new Error( 'the wiki answered ' + r.status );
	}
	return r.json();
}

/** Keep the view in sight, and its link: { url, how }, how being 'kept', 'again' (a kept graph's own) or 'today' (not signed in). */
async function share() {
	if ( KEPT ) {
		return { url: location.origin + '/bacon/' + KEPT.id, how: 'again' };
	}
	const kind = K.kindOf( view );
	const doc = keptDoc( kind ), text = K.keptText( doc ), id = await K.keptId( kind, text );
	const who = await wiki( { action: 'query', meta: 'userinfo|tokens', type: 'csrf' } );
	if ( who.query.userinfo.anon ) {
		return { url: location.origin + '/bacon' + K.shortLink( doc.view ), how: 'today' };
	}
	const r = await wiki( { action: 'edit', title: 'Bacon:' + id, text: keptPage( id, doc, text ), summary: 'A bacon graph, kept as shared',
		createonly: 1, assert: 'user', token: who.query.tokens.csrftoken }, true );
	if ( !( r.edit && r.edit.result === 'Success' ) && !( r.error && r.error.code === 'articleexists' ) ) {
		throw new Error( r.error ? r.error.info || r.error.code : 'the wiki kept nothing' );
	}
	return { url: location.origin + '/bacon/' + id, how: 'kept' };
}

const SHARED = {
	kept: [ 'Kept as it is now, and the link copied.', 'Kept as it is now. Its link:' ],
	again: [ 'Copied: the link to this graph as it was kept.', 'The link to this graph as it was kept:' ],
	today: [ 'Copied a link to this view as it stands today. Sign in to the wiki to keep it as it is now.',
		'Sign in to the wiki to keep this graph as it is now. A link to it as it stands today:' ]
};

/**
 * What a link to the view in sight can start when it is opened, for whoever copies it to choose from: [ { say, track } ],
 * the middle's own music first (middlePlay; no track named: the graph finds it), then the song on now, where that is
 * another. A link starts nothing unless one is chosen.
 */
function linkStarts() {
	const out = [], to = middlePlay( view ), on = walkNow.cid || '';
	const own = to && new URL( to, location.href ).searchParams.get( 'track' );
	if ( to ) {
		const pc = view.m !== undefined ? G.pieces[ view.m ] : null, m = pc && pc.kind !== 'track' ? G.music[ pc.m ] : null;
		out.push( { say: !m ? 'Plays this track' : m.kind === 'show' ? 'Plays the show from the top' : 'Plays the record from the top', track: '' } );
	}
	if ( on && on !== own ) {
		const name = nowOfNight( view.m !== undefined ? view.m : null ) || walkNow.song || '';
		out.push( { say: name ? 'Plays “' + K.clip( name, 40 ) + '”' : 'Plays the song that’s on', track: on } );
	}
	return out;
}

/** The choice in the note that says the link: quiet, unless one of linkStarts is picked. `pick` is told which. */
function startsPick( starts, pick ) {
	const one = ( say, st ) => h( 'label', null, h( 'input', { type: 'radio', name: 'link-starts', checked: !st, onchange: () => pick( st ) } ), ' ' + say );
	return h( 'fieldset', { class: 'link-starts' }, h( 'legend', null, 'When it’s opened' ), one( 'Quiet', null ), starts.map( ( st ) => one( st.say, st ) ) );
}

/** 🔗: the link goes to the clipboard as the click asked (a promise of it, which Safari needs), and is shown, to copy by hand. */
function onShare() {
	const btn = $( 'share' ), box = $( 'shared' );
	btn.disabled = true;
	const starts = linkStarts();                                      // of the view the link is to, as it was pressed
	const job = share();
	let copied = null;
	if ( window.ClipboardItem && navigator.clipboard && navigator.clipboard.write ) {
		copied = navigator.clipboard.write( [ new ClipboardItem( { 'text/plain': job.then( ( r ) => new Blob( [ r.url ], { type: 'text/plain' } ) ) } ) ] );
	} else if ( navigator.clipboard && navigator.clipboard.writeText ) {
		copied = job.then( ( r ) => navigator.clipboard.writeText( r.url ) );
	}
	Promise.allSettled( [ job, copied ] ).then( ( [ done, clip ] ) => {
		btn.disabled = false;
		if ( done.status === 'rejected' ) {
			console.error( done.reason );
			box.replaceChildren( h( 'span', null, "Couldn't keep this graph: " + ( ( done.reason && done.reason.message ) || done.reason ) + '.' ) );
		} else {
			const ok = !!copied && clip.status === 'fulfilled', { url, how } = done.value;
			const said = h( 'span', null, SHARED[ how ][ ok ? 0 : 1 ] );
			const link = h( 'input', { readonly: true, value: url, 'aria-label': 'The link', onfocus: ( e ) => e.target.select() } );
			// Picked, the link is another, and is copied again there and then.
			const pick = ( st ) => {
				link.value = K.playLink( url, !!st, st ? st.track : '' );
				const now = link.value, again = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText( now ) : Promise.reject( new Error( 'no clipboard' ) );
				again.then( () => true, () => false ).then( ( did ) => {
					if ( link.value === now ) {
						said.textContent = ( did ? 'Copied: a link that ' : 'The link that ' ) + ( st ? st.say.replace( /^P/, 'p' ) : 'opens quiet' ) + ( did ? '.' : ':' );
					}
				} );
				sharedSay( box );
			};
			box.replaceChildren( h( 'span', null, said ), link, starts.length ? startsPick( starts, pick ) : '' );
		}
		sharedSay( box );
	} );
}

/**
 * ⭐ keep (Skyler, #general, 18 Dec 2026): this graph onto your shelf on PickiPedia, and into the Trophy case if you
 * post it. It is kept as 🔗 keeps it (share: Bacon:<id>), then one {{Trophy}} line naming /bacon/<id> goes onto
 * User:<you>/Rabbitholes/shelf, and onto Trophy case/shelf; each shelf's front page is made the first time. All of
 * it as you, signed in: nobody's bot keeps it for you (connectome-core.js: graphTrophyLine).
 */
async function keepGraph( { title, note, post } ) {
	const who = await wiki( { action: 'query', meta: 'userinfo|tokens', type: 'csrf' } );
	if ( who.query.userinfo.anon ) {
		return { how: 'login' };
	}
	const user = who.query.userinfo.name, token = who.query.tokens.csrftoken;
	const kept = await share();
	const link = new URL( kept.url ).pathname.replace( /\/$/, '' );
	const kind = K.kindOf( view );
	const line = K.graphTrophyLine( { by: user, link, title, note, saved: new Date().toISOString().slice( 0, 10 ),
		from: kind === 'r' || kind === 'c' ? first( view.a ) : '', to: kind === 'r' ? first( view.b ) : '' } );
	const edit = ( fields ) => wiki( Object.assign( { action: 'edit', assert: 'user', token }, fields ), true );
	const face = ( page ) => edit( { title: page, text: K.shelfFace( page ), createonly: 1, summary: 'A shelf for kept rabbitholes and graphs, from the bacon graph' } )
		.catch( () => null );
	const mine = K.shelfOf( user );
	const put = await edit( { title: mine + '/shelf', appendtext: '\n' + line, summary: 'Kept a bacon graph' } );
	if ( !( put.edit && put.edit.result === 'Success' ) ) {
		throw new Error( put.error ? put.error.info || put.error.code : 'the wiki kept nothing' );
	}
	await face( mine );
	let posted = false;
	if ( post ) {
		const shared = await edit( { title: K.TROPHY_CASE + '/shelf', appendtext: '\n' + line, summary: 'Posted a kept bacon graph to the Trophy case' } );
		posted = !!( shared.edit && shared.edit.result === 'Success' );
		if ( posted ) {
			await face( K.TROPHY_CASE );
		}
	}
	return { how: 'kept', user, posted };
}

const wikiHref = ( title ) => '/wiki/' + encodeURIComponent( title.replace( / /g, '_' ) ).replace( /%2F/g, '/' ).replace( /%3A/g, ':' );

/** ⭐: the box, to name it and keep it. */
function onKeep() {
	const box = $( 'keepbox' );
	if ( !box.hidden ) {
		box.hidden = true;
		return;
	}
	// The heading's words, without its buttons (↻ others).
	const head = document.querySelector( '#say h1' );
	const said = head ? [ ...head.childNodes ].filter( ( n ) => !( n.nodeType === 1 && n.matches( 'button, a.turn, .turn' ) ) )
		.map( ( n ) => n.textContent ).join( '' ) : '';
	const title = h( 'input', { maxlength: 80, placeholder: K.trophyClean( said, 80 ) } );
	const note = h( 'input', { maxlength: 280, placeholder: 'optional' } );
	const post = h( 'input', { type: 'checkbox' } );
	post.checked = true;
	const go = h( 'button', { type: 'submit' }, 'Keep it' );
	const err = h( 'div', { class: 'keep-err', role: 'status' } );
	const form = h( 'form', { onsubmit: async ( e ) => {
		e.preventDefault();
		go.disabled = true;
		go.textContent = 'Keeping…';
		err.textContent = '';
		try {
			const r = await keepGraph( { title: title.value || title.placeholder, note: note.value, post: post.checked } );
			if ( r.how === 'login' ) {
				box.replaceChildren( h( 'a', { href: '/index.php?title=Special:UserLogin', target: '_blank', rel: 'noopener' }, 'Sign in to PickiPedia' ),
					' to keep it, then ⭐ again.' );
				return;
			}
			box.replaceChildren( h( 'b', null, 'Kept.' ), ' On ', h( 'a', { href: wikiHref( K.shelfOf( r.user ) ), target: '_blank', rel: 'noopener' }, 'your shelf' ),
				r.posted ? [ ' and in the ', h( 'a', { href: wikiHref( K.TROPHY_CASE ), target: '_blank', rel: 'noopener' }, 'Trophy case' ) ] : '', '.' );
		} catch ( e2 ) {
			console.error( e2 );
			err.textContent = "PickiPedia didn't keep it: " + ( ( e2 && e2.message ) || e2 ) + '.';
			go.disabled = false;
			go.textContent = 'Keep it';
		}
	} },
	h( 'label', null, 'Call it', title ),
	h( 'label', null, 'A line of your own', note ),
	h( 'label', { class: 'keep-post' }, post, ' Post to Trophy Case' ),
	h( 'div', { class: 'keep-act' }, h( 'button', { type: 'button', onclick: () => ( box.hidden = true ) }, 'Not now' ), go ),
	err );
	box.replaceChildren( h( 'div', { class: 'keep-top' }, '⭐ Keep this graph' ), form );
	box.hidden = false;
	title.focus();
}

/**
 * The note that says the link, shown for a quarter of a minute: just above the QR code's corner, where the 🔗 is
 * (Justin, #rabbithole, 15 Dec 2026, 20:07Z: "Move the link to the QR code area - to the left at first, and then
 * in the QR code area if you click."), whether the code is small or opened. Where no code is in sight (the Oracle's
 * front page), it keeps the place the stylesheet gives it, under where the bar is.
 */
function sharedSay( box ) {
	const corner = $( 'qrbox' ).getBoundingClientRect();
	box.classList.toggle( 'by-qr', corner.width > 0 );
	box.style.right = box.style.bottom = '';
	box.hidden = false;
	if ( corner.width > 0 ) {
		// Above the corner, and never out of the top of the window: an opened code on a short screen leaves less than the note's height over it.
		box.style.right = Math.max( 4, innerWidth - corner.right ) + 'px';
		box.style.bottom = Math.max( 4, Math.min( innerHeight - corner.top + 6, innerHeight - box.offsetHeight - 4 ) ) + 'px';
	}
	const away = () => {
		clearTimeout( onShare.t );
		onShare.t = setTimeout( () => {
			box.hidden = true;
		}, 15000 );
	};
	box.onpointerenter = () => clearTimeout( onShare.t );            // somebody is choosing: it waits for them
	box.onpointerleave = away;
	away();
}

/**
 * The shell's bar, pressed (BARLESS): its FAQ does what FAQ does here, and the answers come up over the graph. The
 * bar had a link button too until 15 Dec 2026, when the 🔗 came to stand beside the QR code in every graph (Justin,
 * #rabbithole, 20:07Z: "Move the link to the QR code area"); a shell from before then, still in a reader's browser,
 * asks `share` as it did, and gets what it got: what 🔗 does here, or with no graph to keep (the Oracle) the link
 * to the front page, or to the challenge.
 */
function barAct( act ) {
	if ( act === 'faq' ) {
		if ( $( 'faq' ).hidden ) {
			openFaq();
		} else {
			closeFaq();
		}
	} else if ( act === 'share' ) {
		if ( G && view && $( 'oracle' ).hidden && K.kindOf( view ) ) {
			onShare();
			return;
		}
		const box = $( 'shared' ), url = location.origin + ( ORACLE.mode === 'challenge' && ORACLE.goal !== null ? challengeAddress( ORACLE.goal ) : '/bacon' );
		const copied = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText( url ) : Promise.reject( new Error( 'no clipboard' ) );
		copied.then( () => true, () => false ).then( ( ok ) => {
			box.replaceChildren( h( 'span', null, ok ? 'Copied: the link to this page.' : 'The link to this page:' ),
				h( 'input', { readonly: true, value: url, 'aria-label': 'The link', onfocus: ( e ) => e.target.select() } ) );
			sharedSay( box );
		} );
	}
}

/** Out of a kept graph, into today's: the view asked for, said as an address in the kept graph, read in today's. */
function leaveKept( v ) {
	const there = new URLSearchParams( rawAddress( carry( v ) ).slice( 1 ) );
	G = KEPT.live;
	KEPT = null;
	forget();
	return parse( there ) || { a: K.landing( G ) };
}

/** A kept graph, opened: drawn from what was kept, with today's graph kept aside to say what has changed since. */
async function openKept( id ) {
	const live = KEPT ? KEPT.live : G;
	let doc = null, edited = false;
	try {
		const r = await fetch( '/index.php?' + new URLSearchParams( { title: 'Bacon:' + id, action: 'raw' } ), { cache: 'no-cache' } );
		const m = r.ok ? /<pre class="bacon-graph-data"[^>]*>([\s\S]*?)<\/pre>/.exec( await r.text() ) : null;
		if ( m ) {
			doc = JSON.parse( m[ 1 ].trim() );
			edited = await K.keptId( id[ 0 ], m[ 1 ].trim() ) !== id;
		}
	} catch ( err ) {
		console.error( err );
	}
	G = live;
	KEPT = null;
	forget();
	if ( !doc || !doc.graph ) {
		const start = K.landing( G );
		lost = `No bacon graph is kept as “${ id }”. Here is ${ first( start ) } instead.`;
		history.replaceState( null, '', '/bacon' + hosted() );
		go( { a: start } );
		return;
	}
	const kept = K.build( doc.graph );
	KEPT = { id, doc, kept, live, since: K.since( kept, live, doc.on || [] ), edited };
	G = kept;
	view = parse( new URLSearchParams( doc.view ) ) || { a: 0 };
	trail.push( view );
	sel = { picker: null };
	lost = '';
	show();
	history.replaceState( null, '', '/bacon/' + id + hosted() );
	stepAt = 0;
	tellAt( false );
	tellArrival( view );
}

/**
 * The QR code in the graph's corner (Justin, #connectome, 16 Nov 2026: "always a QR code visible. So if I'm showing someone
 * one, they can take a QR code of it with their phone and pick up right where I left off"): this view's own
 * address, or a kept graph's, as a reader would open it, not as Rabbithole frames it. Not for the walk, which
 * lives in the browser it was walked in.
 */
let qrFor = '';
/** The view in sight as a reader would open it: what its QR code says, on the screen and on a picture. */
function viewUrl() {
	const here = /^\/bacon(\/|$)/.test( location.pathname ) ? '/bacon' : location.pathname.replace( /[^/]*$/, '' );
	return location.origin + ( KEPT ? '/bacon/' + KEPT.id : here + K.shortLink( rawAddress( view ) ) );   // a cut said short: this is the link to hand on
}
function qrSay() {
	const box = $( 'qr' );
	box.hidden = MINI || !view || !!view.walk || !!view.way;            // the way found is a moment, not a place to pick up
	if ( box.hidden ) {
		$( 'qrbox' ).classList.remove( 'big' );                        // no code to have opened: the corner is the 🔗's alone, if it is anyone's
		return;
	}
	const url = viewUrl();
	if ( url === qrFor ) {
		return;
	}
	qrFor = url;
	const p = K.qrPath( K.qrCode( url, 'L' ) );
	const pic = box.querySelector( 'svg' );
	pic.setAttribute( 'viewBox', `0 0 ${ p.side } ${ p.side }` );
	pic.firstElementChild.setAttribute( 'd', p.d );
	box.setAttribute( 'aria-label', 'A QR code of this view, ' + url + ': scan it to pick up here on a phone' );
}

/**
 * What a picker's page says they do: the first lines of the box {{MusicianInfo}} draws there (its list,
 * ul.thinkingentity-verbs), in the wiki's own words and with its links, each to about 200 characters (DOES_LONG;
 * the longest of the cast's was 194 when this was written). Asked of the wiki once a picker, by the
 * explorer itself, so the card is the same in Rabbithole and out of it. A page with no such list, or no answer:
 * no lines. Each line is its parts in order: a string, or { t, href } for a link to a page that exists. Every line
 * is kept whole: the card takes the first DOES, cut, and the closer look (zoomOpen) all of them.
 */
const DOES = 3, DOES_LONG = 200;
const doesOf = new Map();
/** A line's parts, ended at about `most` characters: on a word, with an ellipsis, a link kept whole or left out. */
function clipLine( line, most ) {
	const out = [];
	let n = 0;
	for ( const x of line ) {
		const t = typeof x === 'string' ? x : x.t;
		if ( n + t.length <= most ) {
			out.push( x );
			n += t.length;
			continue;
		}
		if ( typeof x === 'string' ) {
			const cut = t.slice( 0, Math.max( 0, most - n ) ), at = cut.lastIndexOf( ' ' );
			const kept = ( at > 0 ? cut.slice( 0, at ) : ( n ? '' : cut ) ).replace( /[\s,;:.\u2014-]+$/, '' );
			if ( kept ) {
				out.push( kept );
			}
		}
		const last = out.length - 1;
		if ( last >= 0 && typeof out[ last ] === 'string' ) {
			out[ last ] = out[ last ].replace( /[\s,;:.\u2014-]+$/, '' ) + '…';
		} else {
			out.push( '…' );
		}
		return out;
	}
	return out;
}
function doesFrom( html ) {
	const list = html ? new DOMParser().parseFromString( html, 'text/html' ).querySelector( 'ul.thinkingentity-verbs' ) : null;
	const parts = ( node, out ) => {
		for ( const c of node.childNodes ) {
			if ( c.nodeType === 3 ) {
				out.push( c.nodeValue );
			} else if ( c.nodeType === 1 && c.tagName === 'A' && !c.classList.contains( 'new' ) && /^\/wiki\//.test( c.getAttribute( 'href' ) || '' ) ) {
				out.push( { t: c.textContent, href: c.getAttribute( 'href' ) } );
			} else if ( c.nodeType === 1 ) {
				parts( c, out );                                         // bold, italics, a link to no page yet: their words
			}
		}
		return out;
	};
	return list ? [ ...list.children ].filter( ( li ) => li.tagName === 'LI' ).map( ( li ) => parts( li, [] ) )
		.filter( ( line ) => line.some( ( x ) => ( typeof x === 'string' ? x : x.t ).trim() ) ) : [];
}
function cardDoes( name ) {
	if ( !doesOf.has( name ) ) {
		const q = new URLSearchParams( { action: 'parse', page: name, prop: 'text', redirects: 1, disableeditsection: 1, disablelimitreport: 1,
			format: 'json', formatversion: 2, maxage: 600, smaxage: 600 } );
		if ( HOME ) {
			q.set( 'origin', '*' );                                  // a preview of the wiki's files asks the wiki from outside
		}
		doesOf.set( name, fetch( HOME + '/api.php?' + q ).then( ( r ) => ( r.ok ? r.json() : Promise.reject( new Error( String( r.status ) ) ) ) )
			.then( ( d ) => doesFrom( d && d.parse && d.parse.text ) )
			.catch( () => {
				doesOf.delete( name );                               // no answer this time: asked again when they next come round
				return [];
			} ) );
	}
	return doesOf.get( name );
}

/**
 * The lines under the name share out what room the card has: a line each first, the last ones left out where even
 * that won't go; then any line that is cut gets another, in order, while there is room (to fourteen: a line of
 * 200 characters in the narrowest card that has the room). Nothing is cut mid-line.
 */
function cardFit( el ) {
	const ul = el.querySelector( '.card-does' ), lis = ul ? [ ...ul.children ] : [];
	if ( !lis.length ) {
		return;
	}
	lis.forEach( ( li ) => {
		li.hidden = false;
		li.style.setProperty( '--n', 1 );
	} );
	const lh = parseFloat( getComputedStyle( lis[ 0 ] ).lineHeight ), gap = parseFloat( getComputedStyle( ul ).rowGap ) || 0, room = ul.clientHeight + 0.5;
	const n = Math.max( 0, Math.min( lis.length, Math.floor( ( room + gap ) / ( lh + gap ) ) ) );
	lis.forEach( ( li, i ) => {
		li.hidden = i >= n;
	} );
	let spare = n ? Math.floor( ( room - n * lh - ( n - 1 ) * gap ) / lh ) : 0;
	for ( let lines = 2; spare > 0 && lines <= 14; lines++ ) {
		for ( const li of lis.slice( 0, n ) ) {
			if ( spare > 0 && li.scrollHeight > li.clientHeight + 1 ) {
				li.style.setProperty( '--n', lines );
				spare--;
			}
		}
	}
}

/**
 * The card of the one in the middle, in the graph's upper right corner, where the ring has left a place empty
 * (Justin, #connectome, 20 Nov 2026, 14:16Z). A picker's: their picture, their name as the way to their page, and
 * the first three things their page's {{MusicianInfo}} says they do (19:41Z: "it doesn't need to show instrument
 * or 'Has played...' details"). No page, or a page that says none: the picture and the name. A song's: its name
 * and what the headline's second line says. It is the soloist's card in Rabbithole, where the music's own view has
 * no headline and Rabbithole no band under the graph.
 *
 * In a frame 520px wide or more (K.CARD_COL) a picker's card is no longer in the corner: it is a column down the drawing's right
 * side, with much more in it, and the graph has all the room beside it (colOf, columnCard; Justin, 8 Dec 2026).
 */
let cardFor = null;              // whose lines the card is waiting on
let colFor = null;               // the column as it stands: { G, id, lens, up, does, said } (cardSay)
const faceOf = ( p, wide ) => FACE + encodeURIComponent( p.img.replace( / /g, '_' ) ) + '&width=' + wide;
const lineParts = ( line ) => line.map( ( x ) => ( typeof x === 'string' ? x : h( 'a', { href: HOME + x.href, target: '_top' }, x.t ) ) );

/** Who a picker has played with most, weighed by all of graph.json, whatever part of it is drawn; a kept graph by its own. */
const mostWith = ( id ) => K.playedMost( G, id, KEPT ? null : WHOLE );

/**
 * The mark by a "Played most with", and what it says: how the list is weighed (Justin, #connectome, 23 Dec 2026, 16:58Z:
 * "add a tooltip also explaining the weight"). A tooltip over it; and a press, which is all a finger has, writes the
 * same under the list. Each name's own tooltip has its sum (K.weightSaid).
 */
function mostWhy() {
	const say = h( 'span', { class: 'most-says' }, K.PLAYED_SAYS );
	say.hidden = true;
	const b = h( 'button', { type: 'button', class: 'most-why', title: K.PLAYED_SAYS, 'aria-label': 'How this list is weighed', 'aria-expanded': 'false', onclick: () => {
		say.hidden = !say.hidden;
		b.setAttribute( 'aria-expanded', String( !say.hidden ) );
	} }, '?' );
	return [ b, say ];
}

/**
 * The card, closer: the picture big; the name, to their page; what they play; every line their page's box says, whole;
 * and who in the connectome they have played with most, each a way to them. Over the drawing, which stays as it is.
 */
let zoomFor = null;
function zoomOpen( id ) {
	const el = $( 'zoom' ), p = P( id );
	zoomFor = id;
	const does = h( 'ul', { class: 'zoom-does' } );
	const co = mostWith( id ), most = co.slice( 0, 6 ), [ whyMost, why ] = mostWhy();
	const withThem = most.length ? h( 'p', { class: 'zoom-page' }, 'Played most with ', ...most.flatMap( ( c, i ) => [
		i ? ( i === most.length - 1 ? ' and ' : ', ' ) : '',
		h( 'a', { href: '#', title: K.weightSaid( c.w ), onclick: ( ev ) => {
			ev.preventDefault();
			zoomClose();
			go( { a: c.id } );
		} }, P( c.id ).name ) ] ), co.length > most.length ? ' (of ' + K.plural( co.length, 'picker' ) + ')' : '', '. ', whyMost, why ) : null;
	const box = h( 'div', { class: 'zoom-box' + ( p.img ? '' : ' nopic' ) }, ...[
		p.img ? h( 'img', { src: faceOf( p, 640 ), alt: p.name } ) : null,
		h( p.page ? 'a' : 'b', p.page ? { class: 'zoom-name', href: pageUrl( p.name ), target: '_top', title: p.name + "'s page on PickiPedia" } : { class: 'zoom-name' }, p.name ),
		p.inst ? h( 'p', { class: 'zoom-inst' }, p.inst ) : null,
		does,
		withThem,
		h( 'button', { type: 'button', class: 'x', 'aria-label': 'Close', title: 'Close', onclick: zoomClose }, '\u00d7' ) ].filter( Boolean ) );
	el.replaceChildren( box );
	el.onclick = ( ev ) => {
		if ( ev.target === el ) {
			zoomClose();                                             // a press outside the box
		}
	};
	el.hidden = false;
	box.querySelector( '.x' ).focus( { preventScroll: true } );
	if ( p.page ) {
		cardDoes( p.name ).then( ( lines ) => {
			if ( zoomFor === id && does.isConnected ) {
				does.replaceChildren( ...lines.map( ( line ) => h( 'li', null, ...lineParts( line ) ) ) );
			}
		} );
	}
}
/** Where a show's poster comes from: a small picture's own address (archive.org's IIIF), or a wiki file. */
const posterOf = ( art, wide ) => ( /^https:\/\//.test( art ) ? art.replace( /!240,240/, '!' + wide + ',' + wide ) :
	FACE + encodeURIComponent( art.replace( / /g, '_' ) ) + '&width=' + wide );

/**
 * The card of a piece of music in the middle: its poster or its cover, its name, and what K.showSays says of a show or
 * K.pieceSays of a record or a track; the picture opens the closer look (pieceZoom). The name goes to the piece's page,
 * or to its source, whose site it says beside it (Justin, #connectome, 29 Nov 2026, 19:25Z: "in cases where these are
 * external links (eg, to archive.org), let's add the domain in parenthesis to the right of the top link (ie, 'The
 * Wigwam Resort (archive.org)')"); and its last line says where all that came from, and when (sourceLine).
 */
/**
 * The card of who holds one of a show's set stones, the show still in the middle (Justin, #connectome, 16 Dec 2026,
 * 23:30Z: "I can't, for example, click one and get an infobox about it"): who they are first, and the way to their own
 * graph where they pick too; their address, the way to what they hold on Arbitrum; each stone of the show they hold,
 * when it was minted first (29 Nov 2026, 19:25Z: "the most important thing to show is the bearer, and second-most are
 * the details of when it was minted"); the other shows they hold stones of, each the way to it; where all this was
 * read. Its × puts it away and leaves the show's own graph as it was.
 */
function holderCard( el ) {
	const pc = M( view.m ), hd = K.holdersOf( G, view.m ).find( ( x ) => x.holder === view.hold );
	if ( !hd ) {
		pieceCard( el );
		return;
	}
	const id = G.byName.get( hd.name.toLowerCase() ), contract = G.stonesRead && G.stonesRead.contract;
	const arb = /^0x[0-9a-f]{40}$/.test( hd.holder ) ? ( contract ? `https://arbiscan.io/token/${ contract }?a=${ hd.holder }` : 'https://arbiscan.io/address/' + hd.holder ) : '';
	el.classList.add( 'nopic' );
	const gem = s( 'svg', { class: 'card-gem', width: 34, height: 34, viewBox: '-17 -17 34 34', 'aria-hidden': 'true' }, gemOf( hd.stones[ 0 ], 2.2 ) );
	const name = id !== undefined ? Object.assign( nameLink( id ), { className: 'card-name who' } ) : h( 'b', { class: 'card-name' }, hd.name );
	const show = K.called( G, pc ).name;
	const toPiece = ( x ) => h( 'a', { href: linkTo( { m: x.id } ), onclick: ( ev ) => inApp( ev, () => go( { m: x.id } ) ) }, K.called( G, x ).name );
	// each stone in short lines, none cut: its number and when it was minted; its set, favourite and price; its message
	const here = hd.stones.flatMap( ( st ) => {
		const p = K.stoneParts( st );
		const minted = !p.minted ? null : ( st.minted.tx ? h( 'a', { href: 'https://arbiscan.io/tx/' + st.minted.tx, target: '_blank', rel: 'noopener',
			title: `Arbitrum block ${ Number( st.minted.arb ).toLocaleString( 'en-US' ) }` }, p.minted ) : p.minted );
		const rest = p.rest.filter( ( x ) => !/^“/.test( x ) ), said = p.rest.find( ( x ) => /^“/.test( x ) );
		return [ h( 'li', null, '◆ set stone #' + st.token + ' of ', toPiece( pc ), ...( minted ? [ ', ', minted ] : [] ) ),
			...( rest.length ? [ h( 'li', null, rest.join( ' · ' ) ) ] : [] ), ...( said ? [ h( 'li', null, said ) ] : [] ) ];
	} );
	// the other nights they hold stones of, each once: a tape folded into its night is that night (K.pieces' whole)
	const others = [ ...new Set( K.heldBy( G, hd.holder ).map( ( x ) => ( G.whole ? G.whole[ x.m ] : x.m ) ) ) ]
		.filter( ( pid ) => pid !== pc.id && G.pieces[ pid ] ).map( ( pid ) => G.pieces[ pid ] );
	const does = h( 'ul', { class: 'card-does' },
		...here,
		...( others.length ? [ h( 'li', null, 'also holds stones of ', ...others.slice( 0, 4 ).flatMap( ( x, i ) => ( i ? [ ', ', toPiece( x ) ] : [ toPiece( x ) ] ) ),
			others.length > 4 ? ' and ' + ( others.length - 4 ) + ' more' : '' ) ] : [] ) );
	// their address under their name, the way to what they hold on Arbitrum: who they are, before what they hold
	const tight = el.classList.contains( 'compact' ) || el.classList.contains( 'small' );   // a phone's card: what they hold, before where
	const addr = tight ? null : arb && hd.name !== K.shortAddress( hd.holder ) ? h( 'span', { class: 'card-addr' }, h( 'a', { href: arb, target: '_blank', rel: 'noopener', title: hd.holder },
		K.shortAddress( hd.holder ) ), ' (arbiscan.io)' ) : ( arb ? h( 'span', { class: 'card-addr' }, h( 'a', { href: arb, target: '_blank', rel: 'noopener', title: hd.holder },
		'on arbiscan.io' ) ) : null );
	const read = G.stonesRead && G.stonesRead.block ? ' · read at Arbitrum block ' + Number( G.stonesRead.block ).toLocaleString( 'en-US' ) : '';
	const src = h( 'p', { class: 'card-src' }, 'Source: ', contract ? h( 'a', { href: 'https://arbiscan.io/token/' + contract, target: '_blank', rel: 'noopener', title: contract },
		"arthel's set stone contract" ) : "arthel's set stone contract", ' (arbiscan.io)', read );
	const x = h( 'div', { class: 'card-acts' }, h( 'button', { type: 'button', class: 'card-x', title: 'Back to the show', 'aria-label': 'Back to ' + show,
		onclick: () => go( Object.assign( {}, view, { hold: undefined, card: undefined } ) ) }, '\u00d7' ) );
	el.replaceChildren( h( 'div', { class: 'card-holder' }, gem, h( 'span', { class: 'card-who' }, name, addr ) ), does, src, x );
	requestAnimationFrame( () => cardFit( el ) );
}

/**
 * The card of where a show was, the show still in the middle (Justin, #connectome, 26 Dec 2026, 18:04Z: "Clicking the
 * venue needs to at least bring up a card for it - I guess including other shows that have happened there? - and ideally
 * a link to its page, though I know we don't have a lot of venue pages"). Its name, the way to its page where the wiki
 * has one, and its town; the other nights the graph holds there (K.showsAt), the newest first, each the way to it;
 * where the wiki has no page for it, the way to look for one. Its last line is the show's own source: that is what says
 * where it was. Its × puts it away and leaves the show's graph as it was.
 */
function venueCard( el ) {
	const pc = M( view.m ), m = G.music[ pc.m ], page = G.wikipages[ m.venue ] || '';
	if ( !m.venue ) {
		pieceCard( el );
		return;
	}
	el.classList.add( 'nopic' );
	const show = K.called( G, pc ).name;
	const roof = s( 'svg', { class: 'card-roof', width: 34, height: 34, viewBox: '-17 -17 34 34', 'aria-hidden': 'true' },
		s( 'circle', { r: 15.5 } ), s( 'path', { d: 'M-9 1L0-8l9 9M-6.5-1.5V8h13v-9.5M-2 8V3h4v5' } ) );
	const name = page ? h( 'a', { class: 'card-name', href: wikiUrl( page ), target: '_top', title: m.venue + ': its page on PickiPedia' }, m.venue ) :
		h( 'b', { class: 'card-name' }, m.venue );
	const others = K.showsAt( G, pc.m );
	const toPiece = ( x ) => {
		const mm = G.music[ x.m ];
		return h( 'a', { href: linkTo( { m: x.id } ), title: K.called( G, x ).name, onclick: ( ev ) => inApp( ev, () => go( { m: x.id } ) ) },
			[ mm.artist || K.called( G, x ).name, K.night( mm.date ) ].filter( Boolean ).join( ', ' ) );
	};
	const most = 12;
	const does = h( 'ul', { class: 'card-does' },
		h( 'li', null, 'where ' + ( m.artist || show ) + ' played' + ( K.night( m.date ) ? ', ' + K.night( m.date ) : '' ) ),
		others.length ? h( 'li', null, K.plural( others.length, 'other show' ) + ' here: ', ...others.slice( 0, most ).flatMap( ( x, i ) => ( i ? [ ' · ', toPiece( x ) ] : [ toPiece( x ) ] ) ),
			others.length > most ? ' · and ' + ( others.length - most ) + ' more' : '' ) : h( 'li', null, 'no other show here that bacon graphs hold' ),
		page ? h( 'li', null, h( 'a', { href: wikiUrl( page ), target: '_top' }, 'Its page on PickiPedia ↗' ) ) :
			h( 'li', null, 'No page on PickiPedia that the graph knows. ', h( 'a', { href: HOME + '/index.php?' + new URLSearchParams( { title: 'Special:Search', search: m.venue } ), target: '_top' }, 'Look for it ↗' ) ) );
	const x = h( 'div', { class: 'card-acts' }, h( 'button', { type: 'button', class: 'card-x', title: 'Back to the show', 'aria-label': 'Back to ' + show,
		onclick: () => go( Object.assign( {}, view, { venue: undefined, card: undefined } ) ) }, '\u00d7' ) );
	el.replaceChildren( ...[ h( 'div', { class: 'card-holder card-venue' }, roof, h( 'span', { class: 'card-who' }, name, m.city ? h( 'span', { class: 'card-addr' }, m.city ) : null ) ),
		does, sourceLine( pc.id ), x ].filter( Boolean ) );
	requestAnimationFrame( () => cardFit( el ) );
}

function pieceCard( el ) {
	const pc = M( view.m ), m = G.music[ pc.m ], c = K.called( G, pc );
	const pic = m.art ? h( 'img', { src: posterOf( m.art, 240 ), alt: '' } ) : null;
	const back = backOf( m );
	// a sleeve whole and in its own shape, as big as the card has height for (sleeveFit); the back beside it where
	// there is one (Justin, #connectome, 30 Nov 2026: "do we have the backs? ... Let's get those and show both on cards")
	const face = pic ? h( 'button', { type: 'button', class: 'card-face' + ( m.sleeve ? ' sleeve' : '' ) + ( back ? ' with-back' : '' ),
		title: 'A closer look at ' + c.name, 'aria-label': 'A closer look at ' + c.name, onclick: () => pieceZoom( pc.id ) },
		pic, ...( back ? [ h( 'img', { src: back, alt: '' } ) ] : [] ) ) : null;
	if ( pic ) {
		pic.addEventListener( 'error', () => {
			face.remove();
			el.classList.add( 'nopic' );
			cardFit( el );
		} );
	}
	el.classList.toggle( 'nopic', !face );
	const lines = pc.kind === 'show' ? K.showSays( G, pc, false ) : K.pieceSays( G, pc );
	const does = h( 'ul', { class: 'card-does' }, ...lines.map( ( line ) => h( 'li', null, ...saidEls( line ) ) ) );
	el.replaceChildren( ...[ face, pieceName( pc, 'card-name' ), does, sourceLine( pc.id ) ].filter( Boolean ), cardActs( null ) );
	requestAnimationFrame( () => {
		sleeveFit( el );
		cardFit( el );
	} );
	if ( pc.kind === 'show' ) {                                    // its tape's own words, when they come (tapeSaid)
		tapeSaid( pc, does, () => cardFit( el ) );
	}
}

/**
 * Where the record's back cover is, our copy of the Cover Art release's (tools/folkways.py keeps it as
 * <id>.back.jpg): an address, or null where the record has no back. Only a record whose art is our own copy of a
 * picture has one — a wiki file's cover has none.
 */
const backOf = ( m ) => ( m.sleeve && m.sleeve.back && /^https:\/\//.test( m.art ) ? m.art.replace( /\.jpg$/, '.back.jpg' ) : null );

/**
 * How big a sleeve is in its card: bigger than on a line (Justin, #connectome, 29 Nov 2026, 20:35Z: "have a bigger
 * version in the card"), as tall as the card has room for over its last line, 132px at most; the closer look and
 * Folkways' own notes have it bigger still.
 */
function sleeveFit( el ) {
	const face = el.querySelector( '.card-face.sleeve' ), src = el.querySelector( '.card-src' );
	if ( !face ) {
		return;
	}
	const cs = getComputedStyle( el ), gap = parseFloat( cs.rowGap ) || 0;
	const room = el.clientHeight - parseFloat( cs.paddingTop ) - parseFloat( cs.paddingBottom ) - ( src ? src.offsetHeight + gap : 0 );
	el.style.setProperty( '--sleeve', Math.max( 40, Math.min( 132, Math.floor( room ), Math.floor( el.clientWidth * 0.4 ) ) ) + 'px' );
}

/**
 * Where a sleeve's own keeper shows it whole: Folkways' liner notes for the record, the sleeve at full size in them
 * (Justin, #connectome, 29 Nov 2026, 20:35Z: "a link to the folkways page to show their info (and the full-size
 * images)"); where the picture came from the Cover Art Archive instead, its release's page there, front and back
 * whole. The album's page on folkways.si.edu goes by its title and no reader of ours can find it (tools/
 * folkways.py), so this is the notes. null for a piece with no sleeve, or one neither place says where.
 */
function sleeveLink( m, says ) {
	if ( m.sleeve && m.sleeve.notes ) {
		return h( 'a', { class: 'sleeve-notes', href: m.sleeve.notes, target: '_blank', rel: 'noopener',
			title: "Folkways' own liner notes for it, a PDF: " + m.sleeve.notes }, says );
	}
	if ( m.sleeve && m.sleeve.art === 'caa' && m.sleeve.mbid ) {
		return h( 'a', { class: 'sleeve-notes', href: 'https://coverartarchive.org/release/' + m.sleeve.mbid,
			target: '_blank', rel: 'noopener', title: 'The Cover Art Archive release: ' + m.sleeve.mbid }, says );
	}
	return null;
}

/** A piece's name, as the way to its page where it has one, else to its source, with the source's site beside it. */
function pieceName( pc, cls ) {
	const m = G.music[ pc.m ], c = K.called( G, pc );
	const href = pc.kind === 'track' && G.songs[ pc.song ] ? wikiUrl( G.songs[ pc.song ] ) : ( m.page ? wikiUrl( m.page ) : m.source );
	if ( !href ) {
		return h( 'b', { class: cls }, c.name );
	}
	const host = K.hostOf( href, HOME );
	return h( 'a', Object.assign( { class: cls, href, title: host ? c.name + ' at ' + host : c.name + "'s page on PickiPedia" }, outward( host ) ),
		c.name, host ? h( 'span', { class: 'host' }, ' (' + host + ')' ) : null );
}

/*
 * How a tape was made, in its taper's own words (Justin, #connectome, 27 Dec 2026, 19:37Z: "so many tapes have
 * provenance data; let's show that in the card"). tapes.json, beside graph.json (tools/connectome_graph.py, tapes):
 * tape key -> [source, lineage, taper, transferer], as archive.org's form has them. It is asked for once, the first
 * time a show's card or closer look wants it, and by nobody who opens no show: graph.json carries only the one letter
 * the colour goes by (K.TAPED).
 */
let TAPES = null, tapesHere = null;                                 // tapesHere: the words themselves, once they have come
function tapesSaid() {
	TAPES = TAPES || fetch( new URL( 'tapes.json', import.meta.url ) ).then( ( r ) => ( r.ok ? r.json() : {} ) ).catch( () => ( {} ) )
		.then( ( all ) => ( tapesHere = all ) );
	return TAPES;
}
/**
 * How a night was taped, on the graph itself: the fullest way of saying it (K.tapedOnGraph) that goes on one line with
 * the night, no wider than the show's name over it or 420px (215 on a phone, where the seats beside it have nowhere to
 * move to), whichever is more, nor than the frame. The taper's name comes with tapes.json: a show drawn before it has
 * the kind alone, and is drawn again when it lands. Pressed, it opens all its taper wrote (pieceZoom).
 */
function tapedUnder( pc, night, most ) {
	if ( MINI || pc.kind !== 'show' ) {
		return '';
	}
	if ( !tapesHere ) {
		tapesSaid().then( () => {
			if ( G && view && view.m === pc.id && showView( view ) && !PIC && !MINI ) {
				show( true, true );
			}
		} );
	}
	return K.tapedOnGraph( G, pc, tapesHere ).map( ( say ) => say + ' \u203a' )
		.find( ( say ) => wide( [ night, say ].filter( Boolean ).join( ' \u00b7 ' ), FONT.sub ) <= most ) || '';
}
/** And in a show's note, wherever it is on a graph, and its sheet under a finger: its tape's source and taper. */
function tapeNote( pc ) {
	if ( pc.kind !== 'show' ) {
		return '';
	}
	tapesSaid();                                                   // the first note asked of a show has the kind, and those after it the words
	const kind = K.tapedSays( G, pc ), best = K.tapesBest( G, pc ).find( ( m ) => tapeLines( ( tapesHere || {} )[ G.music[ m ].key ] ).length );
	if ( best === undefined ) {
		return kind;
	}
	const [ source, , taper ] = tapesHere[ G.music[ best ].key ], by = K.taperName( taper );
	const words = [ source ? K.clip( source, 90 ) : '', by ? 'taper ' + by : '' ].filter( Boolean ).join( ' \u00b7 ' );
	return !words ? kind : kind && G.music[ best ].taped ? kind + ': ' + words : 'taped with: ' + words;
}
const TAPE_WORDS = [ 'Taped with', 'Lineage', 'Taper', 'Transfer' ];

/** What one tape's taper wrote, as [what, words] pairs: only what was filled in. */
function tapeLines( said ) {
	return TAPE_WORDS.map( ( what, i ) => [ what, String( ( said || [] )[ i ] || '' ) ] ).filter( ( [ , words ] ) => words );
}

/**
 * A show card's line of its tape, with the taper's own words on it: what the best of the night's tapes was taped with,
 * and by whom ("taped off the soundboard: SBD > HD-P2 · taper Jon Koch"). It is the line the card has already where
 * the graph says how the tape was made (K.tapedSays), now saying more, so the card is no taller for it; else a line of
 * its own, above who was on stage. All four of its words are in its title, and a press on it opens the closer look,
 * which has every tape of the night's (tapeZoom): a tape with no picture had no way there.
 */
async function tapeSaid( pc, does, then ) {
	const all = await tapesSaid();
	const best = K.tapesBest( G, pc ).find( ( m ) => tapeLines( all[ G.music[ m ].key ] ).length );
	if ( best === undefined || !does.isConnected ) {
		return;
	}
	const said = all[ G.music[ best ].key ], [ source, , taper ] = said, kind = K.tapedSays( G, pc );
	const words = [ source, taper ? 'taper ' + taper : '' ].filter( Boolean ).join( ' · ' ) || tapeLines( said ).map( ( [ what, w ] ) => what + ': ' + w ).join( ' · ' );
	// the kind's line is the best tape's only where that tape says its kind: else the words go on a line of their own
	const mine = kind && G.music[ best ].taped ? [ ...does.children ].find( ( li ) => li.textContent === kind ) : null;
	const li = mine || h( 'li', null );
	li.textContent = mine ? kind + ': ' + words : 'Taped with: ' + words;
	li.className = 'tape-said';
	li.title = tapeLines( said ).map( ( [ what, w ] ) => what + ': ' + w ).join( '\n' ) + '\nPress for every tape of the night';
	li.tabIndex = 0;
	li.setAttribute( 'role', 'button' );
	li.onclick = () => pieceZoom( pc.id );
	li.onkeydown = ( ev ) => {
		if ( ev.key === 'Enter' || ev.key === ' ' ) {
			ev.preventDefault();
			pieceZoom( pc.id );
		}
	};
	if ( !mine ) {
		does.insertBefore( li, [ ...does.children ].find( ( x ) => / on stage, of those /.test( x.textContent ) ) || null );
	}
	then();
}

/** The closer look's: every tape of the night that says how it was made, the best first, each by its own name where there are several, line by line. */
async function tapeZoom( pc, into ) {
	const all = await tapesSaid();
	const tapes = K.tapesBest( G, pc ).filter( ( m ) => tapeLines( all[ G.music[ m ].key ] ).length );
	if ( !tapes.length || !into || !into.isConnected ) {
		return;
	}
	into.replaceChildren( ...tapes.flatMap( ( m ) => [
		...( tapes.length > 1 ? [ h( 'li', { class: 'tape-of' }, [ G.music[ m ].key.replace( /^lma:/, '' ), K.TAPED[ G.music[ m ].taped ] ].filter( Boolean ).join( ', taped ' ) ) ] : [] ),
		...tapeLines( all[ G.music[ m ].key ] ).map( ( [ what, words ] ) => h( 'li', null, h( 'b', null, what + ': ' ), words ) ) ] ) );
	into.hidden = false;
}

/** Where a link opens: another site's in a tab of its own, so the graph (and what plays) stays; the wiki's over it, as before. */
const outward = ( host ) => ( host ? { target: '_blank', rel: 'noopener' } : { target: '_top' } );

/**
 * A card's last line: where what it says came from, and when the build read it (Justin, #connectome, 29 Nov 2026,
 * 19:25Z: "the bottom line of the card, in slightly brighter letters, needs to clarify what source was used and when it
 * was fetched"). The first source, as the way to it, its site where it isn't the wiki, the day; and how many more say
 * it too, each of them in the closer look. null for a piece no source is written down for.
 */
function sourceLine( piece ) {
	const all = K.sourcesOf( G, piece, HOME );
	if ( !all.length ) {
		return null;
	}
	const s = all[ 0 ], pc = M( piece ), notes = pc ? sleeveLink( G.music[ pc.m ], "Folkways' liner notes" ) : null;
	const stated = pc ? licenceAt( G.music[ pc.m ] ) : null;          // the line above names the licence; this is where it's stated
	const support = pc ? supportAt( G.music[ pc.m ] ) : null;
	return h( 'p', { class: 'card-src' }, 'Source: ', sourceLink( s ), s.fetched ? ' · fetched ' + s.fetched : '',
		all.length > 1 ? ` · and ${ all.length - 1 } more` : '', ...( notes ? [ ' · the sleeve, full size: ', notes ] : [] ),
		// the line has two rows and no more: where the page that states the licence is the record's own on Bandcamp, the
		// way to it is said as what a reader can do there
		...( support ? [ ' · ', support ] : ( stated ? [ ' · its licence, as stated at ', stated ] : [] ) ) );
}

/**
 * The page that states a record's licence, as a way to it: its own page on Bandcamp. null for music no source states
 * a licence for. Gold by a licence is a claim, and this is where a reader checks it (Justin, #connectome, 2 Dec 2026).
 */
function licenceAt( m ) {
	const l = m && m.licence;
	if ( !l || !l.at ) {
		return null;
	}
	return h( 'span', { class: 'src' }, h( 'a', { href: l.at, title: l.at, target: '_blank', rel: 'noopener' }, K.sourceName( l.at ) ) );
}

/**
 * "Support this artist on Bandcamp", for a record whose licence its own Bandcamp page states (Justin, #connectome,
 * 4 Dec 2026, 07:26Z: "In the card in bacon graphs, show these CC bandcamp records as 'Support this artist on
 * bandcamp'"): the way to that page, where the record is given away or sold. A licence that lets anyone copy a
 * record is no reason not to pay for it. null for music whose licence is stated somewhere else, or nowhere.
 */
const SUPPORT = 'Support this artist on Bandcamp';
const onBandcamp = ( m ) => ( m && m.licence && m.licence.at && K.sourceName( m.licence.at ) === 'Bandcamp' ? m.licence.at : null );
function supportAt( m ) {
	const at = onBandcamp( m );
	return at ? h( 'span', { class: 'src support' }, h( 'a', { href: at, title: at, target: '_blank', rel: 'noopener' }, SUPPORT ) ) : null;
}

function sourceLink( s ) {
	return h( 'span', { class: 'src' }, h( 'a', Object.assign( { href: s.url, title: s.url }, outward( s.host ) ), s.name ), s.host ? ' (' + s.host + ')' : '' );
}

/**
 * A line of what a card says, as its parts: words, or a set stone with who bears it as the way to them (to the graph of
 * a picker the graph knows, else to what they hold of the contract's) and its mint as the way to the transaction.
 */
function saidEls( line ) {
	if ( typeof line === 'string' ) {
		return [ line ];
	}
	if ( line.on !== undefined ) {                                   // a track's record: its name goes to the record's own graph
		const rec = M( line.on ), n = rec ? rec.cast.length : 0;
		return rec ? [ 'a track on ', h( 'a', { class: 'to-record', href: linkTo( { m: line.on } ),
			title: `The bacon graph of ${ line.title }: ${ K.plural( n, 'picker' ) } on it, of those the sources name`,
			onclick: ( ev ) => inApp( ev, () => {
				zoomClose();
				go( { m: line.on } );
			} ) }, line.title ), line.whose ] : [ K.saidText( line ) ];
	}
	const st = line.stone, p = K.stoneParts( st ), contract = G.stonesRead && G.stonesRead.contract;
	const id = st.bearer ? G.byName.get( st.bearer.toLowerCase() ) : undefined;
	const by = id !== undefined ? nameLink( id ) : h( 'a', { href: contract ? `https://arbiscan.io/token/${ contract }?a=${ st.holder }` :
		'https://arbiscan.io/address/' + st.holder, target: '_blank', rel: 'noopener', title: st.holder }, p.by );
	const minted = !p.minted ? null : ( st.minted.tx ? h( 'a', { href: 'https://arbiscan.io/tx/' + st.minted.tx, target: '_blank', rel: 'noopener',
		title: `Arbitrum block ${ Number( st.minted.arb ).toLocaleString( 'en-US' ) }` }, p.minted ) : p.minted );
	return [ '◆ held by ', by, ...( minted ? [ ' · ', minted ] : [] ), ...( p.rest.length ? [ ' · ' + p.rest.join( ' · ' ) ] : [] ) ];
}

/** A piece, closer: its picture big, everything its card says with every stone, every source and when each was read, and who played, each a way to them. */
function pieceZoom( id ) {
	const el = $( 'zoom' ), pc = M( id ), m = G.music[ pc.m ], c = K.called( G, pc );
	zoomFor = 'm' + id;
	const roles = new Map( ( m.cast || [] ).map( ( [ p, role ] ) => [ p, role ] ) );
	const who = pc.cast.filter( ( p ) => P( p ) ).map( ( p ) => [ p, roles.get( p ) || '' ] );
	const sources = K.sourcesOf( G, id, HOME );
	const lines = pc.kind === 'show' ? K.showSays( G, pc, true ) : K.pieceSays( G, pc );
	const back = backOf( m );
	const pics = back ? h( 'div', { class: 'zoom-pics' },
		h( 'img', { src: posterOf( m.art, 800 ), alt: c.name, class: m.sleeve ? 'sleeve' : '' } ),
		h( 'img', { src: back, alt: c.name + ', the back', class: m.sleeve ? 'sleeve' : '' } ) )
		: ( m.art ? h( 'img', { src: posterOf( m.art, 800 ), alt: c.name, class: m.sleeve ? 'sleeve' : '' } ) : null );
	const artSays = m.sleeve && m.sleeve.art === 'caa' && m.sleeve.mbid
		? [ h( 'li', null, 'The pictures are from the ', h( 'a', { href: 'https://coverartarchive.org/release/' + m.sleeve.mbid, target: '_blank', rel: 'noopener' },
			'Cover Art Archive' ), ', whole: ' ) ] : [];
	const box = h( 'div', { class: 'zoom-box' + ( m.art ? '' : ' nopic' ) }, ...[
		pics,
		pieceName( pc, 'zoom-name' ),
		h( 'ul', { class: 'zoom-does' }, ...lines.map( ( line ) => h( 'li', null, ...saidEls( line ) ) ),
			...artSays,
			...( sleeveLink( m, '' ) ? [ h( 'li', null, m.sleeve.art === 'caa' ? '' : 'The sleeve is Folkways\u2019, shown small here. Full size, with what Folkways says of the record: ',
				sleeveLink( m, m.sleeve.art === 'caa' ? 'Cover Art Archive (coverartarchive.org)' : "Folkways' liner notes (PDF)" ),
				' (' + K.hostOf( m.sleeve.notes || 'https://coverartarchive.org/release/' + m.sleeve.mbid, HOME ) + ')' ) ] : [] ) ),
		h( 'div', { class: 'zoom-page' }, who.length ? h( 'p', null, pc.kind === 'show' ? 'On stage: ' : 'On it: ', ...who.flatMap( ( [ p, role ], i ) => [ i ? ', ' : '',
			h( 'a', { href: '#', onclick: ( ev ) => {
				ev.preventDefault();
				zoomClose();
				go( { a: p } );
			} }, P( p ).name ), role ? ' (' + role + ')' : '' ] ), '.' ) : null,
		sources.length ? h( 'ul', { class: 'zoom-src' }, ...sources.map( ( s ) => h( 'li', null, 'Source: ', sourceLink( s ), s.fetched ? ' · fetched ' + s.fetched : '' ) ),
			...( m.licence && m.licence.at ? [ h( 'li', null, 'Licence: ', h( 'a', { href: m.licence.url, title: m.licence.url, target: '_blank', rel: 'noopener' }, K.licenceName( m.licence.url ) ),
				', as stated at ', licenceAt( m ), ' (' + K.hostOf( m.licence.at, HOME ) + ')' ) ] : [] ),
			...( supportAt( m ) ? [ h( 'li', null, supportAt( m ) ) ] : [] ) ) : null,
		pc.kind === 'show' ? h( 'ul', { class: 'zoom-src zoom-tape', hidden: '' } ) : null ),
		h( 'button', { type: 'button', class: 'x', 'aria-label': 'Close', title: 'Close', onclick: zoomClose }, '\u00d7' ) ].filter( Boolean ) );
	el.replaceChildren( box );
	if ( pc.kind === 'show' ) {
		tapeZoom( pc, box.querySelector( '.zoom-tape' ) );
	}
	el.onclick = ( ev ) => {
		if ( ev.target === el ) {
			zoomClose();
		}
	};
	el.hidden = false;
	box.querySelector( '.x' ).focus( { preventScroll: true } );
}

function zoomClose() {
	const el = $( 'zoom' );
	if ( el.hidden ) {
		return;
	}
	el.hidden = true;
	el.replaceChildren();
	zoomFor = null;
}

/**
 * The rabbit in the upper right of a picker's card, inside Rabbithole (Justin, #connectome, 7 Dec 2026, 22:01Z: "in
 * the upper-right of a picker's card on the bacon graphs, let's have a rabbit that you can click to move the rabbit
 * to that picker"). It has the rabbit's two states, as the ensemble's cards have them: the white rabbit on green
 * where the reader put the rabbit on this picker ('set'), and a press lets it go automatic; an outline anywhere
 * else, green where the automatic rabbit is on them for now ('auto'), and a press puts the rabbit on them. What
 * plays, and whether anything connects the song on now to them or the rabbit warps, is the player's to work out
 * (rabbithole: stores/picker.js chase).
 */
let cardRabbitOf = null;
function rabbitOn( p ) {
	const on = !!walkChasing && ( walkChasing === p.name || p.short.indexOf( walkChasing ) !== -1 );
	return on ? ( walkChaseMode === 'chase' ? 'set' : 'auto' ) : '';
}
function cardRabbitSay() {
	const b = document.querySelector( '#card .card-rabbit' ), p = cardRabbitOf;
	if ( !b || !p ) {
		return;
	}
	const st = rabbitOn( p );
	b.classList.toggle( 'set', st === 'set' );
	b.classList.toggle( 'auto', st === 'auto' );
	b.setAttribute( 'aria-pressed', st === 'set' ? 'true' : 'false' );
	const say = st === 'set' ? `The rabbit is on ${ p.name }, where you put it: it stays until they have nothing left to play. Press to let it go where the music leads.`
		: st === 'auto' ? `The rabbit is on ${ p.name } for now, and goes where the music leads. Press to keep it on them.`
			: `Send the rabbit to ${ p.name }: their songs play next.`;
	b.title = say;
	b.setAttribute( 'aria-label', say );
}
function cardRabbit( p ) {
	if ( !HOST ) {
		return null;                                                 // no player to send a rabbit through
	}
	cardRabbitOf = p;
	return h( 'button', { type: 'button', class: 'card-rabbit',
		onclick: () => tell( rabbitOn( p ) === 'set' ? { rabbit: p.name, auto: true } : { rabbit: p.name } ) },
	s( 'svg', { viewBox: '-14 -20 34 37', 'aria-hidden': 'true' }, rabbit( 1 ) ) );
}

/**
 * The card's own corner: an x that puts the card away, as a click on the one in the middle does (cardTurn), and under
 * it the rabbit where there is one (Justin, #connectome, 15 Dec 2026, 21:08Z: "The top-right of the graph, where the
 * rabbit outline is now, needs to be an 'x' - that's what people expect, and what they'll click when they want it
 * out of the way. With the 'x' there, move the rabbit just below the 'x'"). In a column they keep to its top as it
 * scrolls.
 */
function cardActs( rab ) {
	return h( 'div', { class: 'card-acts' }, h( 'button', { type: 'button', class: 'card-x', title: 'Put the card away', 'aria-label': 'Put the card away',
		onclick: cardTurn }, '\u00d7' ), ...( rab ? [ rab ] : [] ) );
}

/**
 * What a picker plays on the track on now, where they are on it: what Rabbithole's list says they have in hand
 * (bandNow), else, in the soloist's own view, what the cut's page says they play; else nothing.
 */
function instNow( id ) {
	const b = bandNow().get( id );
	if ( b && b.instrument ) {
		return String( b.instrument );
	}
	const cut = view && view.playing !== undefined && G.songcast ? G.songcast[ view.playing ] : null;
	const mine = cut ? cut.pickers.find( ( x ) => x[ 0 ] === id ) : null;
	return mine ? mine[ 1 ] || '' : '';
}
/** The column's instrument line, as the song on now goes (fxApply). */
function cardInst() {
	const el = document.querySelector( '#card.column .col-inst' );
	if ( !el || !colFor || colFor.id === undefined ) {
		return;
	}
	const now = instNow( colFor.id );
	if ( el.textContent !== now ) {
		el.textContent = now;
	}
	el.hidden = !now;
}

function cardSay() {
	const el = $( 'card' ), on = !!view && cardOn( view );
	el.hidden = !on;
	cardFor = null;
	cardRabbitOf = null;                                             // a picker's card puts its rabbit back (cardRabbit)
	el.classList.remove( 'has-rabbit' );
	if ( !on ) {
		return;
	}
	const col = colOf( view );
	const { cw, ch, side, tower, compact, small } = col ? { cw: col - 12, ch: 0 } : cardRoom( frame().W );
	// A column that is this picker's already stays as the reader has it (below).
	const same = !!col && el.classList.contains( 'column' ) && !!colFor && colFor.G === G && colFor.id === view.a && colFor.lens === ( view.lens || '' ) && colFor.up === UP && colFor.does.isConnected;
	el.style.width = cw + 'px';
	el.style.height = col ? '' : ch + 'px';
	const hears = bandView( view );
	el.classList.toggle( 'column', !!col || !!hears );
	el.classList.toggle( 'band', !!hears );
	el.classList.toggle( 'foot', !!hears && !col );
	// The graph's own corner: under the headline where there is one, else right under the bar (Justin, #connectome,
	// 21 Nov 2026, 23:27Z: "It can also move all the way up so it's just underneath the top bar").
	const head = $( 'say' ).offsetHeight || 0;
	el.style.top = ( head ? head + 8 : 4 ) + 'px';
	el.style.maxHeight = col ? Math.max( 200, stage.clientHeight - ( head ? head + 8 : 4 ) - 6 ) + 'px' : '';
	el.classList.toggle( 'side', !!side );
	el.classList.toggle( 'tower', !!tower );
	el.classList.toggle( 'compact', !!compact );
	el.classList.toggle( 'small', !!small );
	if ( hears ) {
		if ( !col ) {
			el.style.width = el.style.height = el.style.top = '';        // up from the foot: the stylesheet's
		}
		bandCard( el, hears, col );
		return;
	}
	if ( view.cut !== undefined && view.playing === undefined ) {
		const more = scene.sub.map( ( x ) => ( typeof x === 'string' ? x : x.cloneNode( true ) ) );
		el.classList.add( 'nopic' );
		// its second line, in italics, who wrote it (Justin, #connectome, 23 Nov 2026, 18:30Z: "say 'by <author(s)>' or
		// 'traditional'"), where its page says; a song whose page says neither has no line for it
		const song = G.songcast[ view.cut ].song, by = K.bySays( G, song );
		const rest = h( 'span', { class: 'card-more' }, ...more );
		// and where the cut's people come from: its song's page, as the wiki said at the build (sourceLine)
		const page = G.songs[ song ];
		const src = page ? h( 'p', { class: 'card-src' }, 'Source: ', h( 'span', { class: 'src' }, h( 'a', { href: wikiUrl( page ), target: '_top',
			title: "The song's page on PickiPedia" }, decodeURIComponent( page.replace( /^\/wiki\//, '' ) ).replace( /_/g, ' ' ) ) ),
			G.built ? ' · fetched ' + K.when( G.built ) : '' ) : null;
		el.replaceChildren( ...[ h( 'b', { class: 'card-name' }, song ), by ? h( 'i', { class: 'card-by' }, by ) : null, rest, src, cardActs( null ) ].filter( Boolean ) );
		// as many whole lines of the rest as the card has room for under them, none cut through
		rest.style.setProperty( '-webkit-line-clamp', '2' );
		const lh = parseFloat( getComputedStyle( rest ).lineHeight ) || 17;
		const lines = Math.max( 1, Math.floor( ( rest.clientHeight + 0.5 ) / lh ) );
		rest.style.setProperty( '-webkit-line-clamp', String( lines ) );
		rest.style.setProperty( 'line-clamp', String( lines ) );
		rest.style.maxHeight = lines * lh + 'px';
		return;
	}
	if ( pieceView( view ) ) {
		if ( view.venue ) {
			venueCard( el );
		} else if ( view.hold ) {
			holderCard( el );
		} else {
			pieceCard( el );
		}
		return;
	}
	const p = P( view.a ), id = view.a;
	// The column, still this picker's, of the same graph: left as it is, with the lists the reader opened and as far
	// down as they read. show() comes here at every turn of the wheel over the drawing and every change of the
	// window's size, and a column made again each time shut its lists and went back to its top (magent, #connectome,
	// 8 Dec 2026, 14:23Z: "When the card is still the same picker's, leave the column as it is"). Its width and its
	// height, set above, follow the frame as before.
	if ( same ) {
		// Their page's lines, where the column hasn't them yet: asked for again, as a column made again asked. An
		// answer that came while the card was away was let go, and one that failed is forgotten by cardDoes, so a
		// kept column waited for ever on either (magent, #connectome, 8 Dec 2026, 14:36Z). An answer on its way or
		// already had is cardDoes's own to hand back: the wiki is not asked twice.
		if ( p.page && !colFor.said ) {
			cardLines( el, p, colFor.does, col );
		}
		if ( el.querySelector( '.card-rabbit' ) ) {
			cardRabbitOf = p;
			el.classList.add( 'has-rabbit' );
			cardRabbitSay();
		}
		cardInst();                                                  // the song may have moved on while it stood
		return;
	}
	colFor = null;
	const pic = p.img ? h( 'img', { src: faceOf( p, 180 ), alt: '' } ) : null;
	// The picture opens the card closer (Justin, #connectome, 22 Nov 2026, 00:55Z: "let the user click it to get a
	// photo in a modal box of some kind, with the picker info extended - essentially zooming in on the card and
	// giving more").
	const face = pic ? h( 'button', { type: 'button', class: 'card-face', title: 'A closer look at ' + p.name, 'aria-label': 'A closer look at ' + p.name,
		onclick: () => zoomOpen( id ) }, pic ) : null;
	if ( face ) {                                                    // a picture that won't come: the name has its room
		pic.addEventListener( 'error', () => {
			face.remove();
			el.classList.add( 'nopic' );
			cardFit( el );
		} );
	}
	el.classList.toggle( 'nopic', !face );
	const does = h( 'ul', { class: 'card-does' } );
	const rab = cardRabbit( p );
	el.classList.toggle( 'has-rabbit', !!rab );
	const name = h( 'a', { class: 'card-name' + ( p.page ? '' : ' new' ), href: pageUrl( p.name ), target: '_top', title: p.page ? p.name + "'s page on PickiPedia" : 'Start ' + p.name + "'s page" }, p.name );
	if ( col ) {
		el.replaceChildren( cardActs( rab ), ...columnCard( p, id, face, name, does ) );
		el.scrollTop = 0;
		colFor = { G, id, lens: view.lens || '', up: UP, does, said: false };   // what its words and its links were made of
	} else {
		el.replaceChildren( ...[ face, name, does ].filter( Boolean ), cardActs( rab ) );
	}
	cardRabbitSay();
	if ( p.page ) {
		cardLines( el, p, does, col );
	}
}
/** The lines a picker's page says of them, into their card once the wiki answers, if the card is still theirs. */
function cardLines( el, p, does, col ) {
	const who = cardFor = p.name;
	cardDoes( p.name ).then( ( lines ) => {
		if ( cardFor !== who || !does.isConnected ) {
			return;                                                  // the card is someone else's by now
		}
		if ( col ) {
			if ( !colFor || colFor.does !== does || colFor.said ) {
				return;                                              // said already, by an answer asked for at an earlier redraw
			}
			colFor.said = lines.length > 0;
			// the column has the room: every line their page's box says, whole
			does.replaceChildren( ...lines.map( ( line ) => h( 'li', null, ...lineParts( line ) ) ) );
			does.parentNode.hidden = !lines.length;
			return;
		}
		does.replaceChildren( ...lines.slice( 0, DOES ).map( ( line ) => h( 'li', null, ...lineParts( clipLine( line, DOES_LONG ) ) ) ) );
		cardFit( el );
	} );
}

const COL_FEW = 5;
/** An href and a click to a view, for a link in a card's column. */
const colTo = ( v ) => ( { href: linkTo( v ), onclick: ( ev ) => {
	if ( ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey ) {
		return;
	}
	ev.preventDefault();
	go( v );
} } );
/** A section of it, headed. */
const colSec = ( title, ...kids ) => h( 'section', { class: 'col-sec' }, h( 'h3', null, ...[].concat( title ) ), ...kids );
/** A list, `few` of it in sight and the rest behind a button. */
const colList = ( items, row, few = COL_FEW ) => {
	const ul = h( 'ul', { class: 'col-list' }, ...items.map( ( it, i ) => {
		const li = row( it );
		li.hidden = i >= few;
		return li;
	} ) );
	if ( items.length <= few ) {
		return [ ul ];
	}
	// The button goes once pressed, and what had it goes on from the first row it opened: left on nothing, the
	// next Tab began at the top of the page again (magent, #connectome, 8 Dec 2026, 14:23Z).
	const more = h( 'button', { type: 'button', class: 'col-more', onclick: () => {
		[ ...ul.children ].forEach( ( li ) => {
			li.hidden = false;
		} );
		const next = ul.children[ few ], link = next.querySelector( 'a' );
		if ( !link ) {
			next.tabIndex = -1;                                  // a row with no graph of its own: the row itself
		}
		more.remove();
		( link || next ).focus();
	} }, '+ ' + ( items.length - few ) + ' more' );
	return [ ul, more ];
};
/** A record or a show as a row of one: its picture, its name, whose and when. In a band's card (`band`) with its own way
 *  to hear it, whole, and whose only where that isn't the band. */
const colPiece = ( m, band ) => {
	const id2 = G.whole[ m.id ], pc = id2 === undefined ? null : M( id2 ), said = pc ? K.called( G, pc ) : { name: m.title || m.key, sub: '' };
	const pic = m.art ? h( 'img', { class: m.sleeve ? 'sleeve' : '', src: posterOf( m.art, 96 ), alt: '', loading: 'lazy' } ) : h( 'span', { class: 'col-nopic', 'aria-hidden': 'true' }, m.kind === 'show' ? '\u25ce' : '\u25cf' );
	// under its name: whose it is, where that is not its name already, and when
	const whose = ( m.artist || '' ).trim(), sub = [ whose && whose !== said.name && !( band && K.bandPage( G, whose ) === band ) ? whose : '', K.night( m.date ) ].filter( Boolean ).join( ' \u00b7 ' );
	const words = [ pc ? h( 'a', Object.assign( { title: said.long || said.name }, colTo( { m: id2 } ) ), said.name ) : h( 'b', null, said.name ),
		sub ? h( 'span', { class: 'col-sub' }, sub ) : null ].filter( Boolean );
	const whole = band ? wholePlay( m.id ) : null, name = said.long || said.name;
	return h( 'li', { class: K.tapeOf( m ) ? 'tape' : '' }, ...[ whole ? h( 'a', { class: 'play col-play', href: HOME + whole.to, target: '_top', title: whole.say, 'aria-label': whole.say + ': ' + name },
		s( 'svg', { viewBox: '0 0 14 14', width: 14, height: 14, 'aria-hidden': 'true' }, s( 'path', { class: 'tri', d: 'M3.5 1.5v11l8.5 -5.5z' } ) ) ) : null,
	pic, h( 'span', { class: 'col-words' }, ...words ) ].filter( Boolean ) );
};

/**
 * A band's card (bandHear): everything of theirs there is to hear, each with its own play button, records first and
 * then shows, the newest at the top. A column beside the graph where there is room, out from the start; on a phone it
 * comes up from the foot of the graph when asked for.
 */
const BAND_FEW = 12;
function bandCard( el, x, col ) {
	const key = [ x.band.name, !!col ].join( '\n' );
	if ( colFor && colFor.G === G && colFor.band === key && colFor.does.isConnected ) {
		return;                                                      // still this band's: left as the reader has it, as a picker's is
	}
	const row = ( id ) => colPiece( G.music[ id ], x.band );
	const name = h( 'a', { class: 'card-name', href: pageUrl( x.band.name ), target: '_top', title: "The band's page on PickiPedia" }, x.band.name );
	const does = h( 'div', { class: 'col-head' }, h( 'div', { class: 'col-who' }, name ) );
	el.classList.add( 'nopic' );
	el.replaceChildren( ...[ cardActs( null ), does,
		x.records.length ? colSec( 'Records to hear (' + x.records.length + ')', ...colList( x.records, row, BAND_FEW ) ) : null,
		x.shows.length ? colSec( 'Shows to hear (' + x.shows.length + ')', ...colList( x.shows, row, BAND_FEW ) ) : null ].filter( Boolean ) );
	el.scrollTop = 0;
	colFor = { G, band: key, does };
}

/**
 * What a picker's card says as a column (colOf; Justin, #connectome, 8 Dec 2026, 08:32Z: "we need to see more - much
 * more - in the musician card"): the picture, the name, what they play, and how much the sources here have of them;
 * every line their page's box says; what they are credited as; who they have played with most, each a way to them;
 * and their records and their shows, the newest first, each a way to its own graph, where its source is. A list
 * longer than COL_FEW says how many more there are, and a press brings them out. Nothing here is written by hand:
 * the page's own words, and counts of what the sources say (K.career).
 */
function columnCard( p, id, face, name, does ) {
	const c = K.career( G, id ), co = mostWith( id ), [ whyMost, why ] = mostWhy();
	const to = colTo, sec = colSec, list = colList, piece = ( m ) => colPiece( m );
	const years = c.years ? ( c.years[ 0 ] === c.years[ 1 ] ? String( c.years[ 0 ] ) : c.years[ 0 ] + '\u2013' + c.years[ 1 ] ) : '';
	const sums = [ co.length ? K.plural( co.length, 'picker' ) : '', c.records.length ? K.plural( c.records.length, 'record' ) : '',
		c.shows.length ? K.plural( c.shows.length, 'show' ) : '' ].filter( Boolean );
	// Their page's lines right under the head, with no heading of their own (Justin, #connectome, 15 Dec 2026, 21:08Z:
	// "No need for 'their page says', just get the infobox summaries higher"), and what they are connected to under
	// those ("Move '<n> pickers, <m> records' below the summaries, and head it with 'connected to'").
	const doesSec = h( 'section', { class: 'col-sec col-says' }, does );
	doesSec.hidden = true;                                           // until the page has answered with something
	// Beside the picture, in the middle of its height: the name, and what they play on the track on now where they
	// are on it ("either their name, or if they are showing an instrument (because they're on the current track),
	// then name and instrument"; cardInst keeps it to the song as it goes).
	const inst = h( 'p', { class: 'col-inst' } );
	const now = instNow( id );
	inst.textContent = now;
	inst.hidden = !now;
	return [
		h( 'div', { class: 'col-head' }, ...[ face, h( 'div', { class: 'col-who' }, name, inst ) ].filter( Boolean ) ),
		doesSec,
		sums.length ? sec( 'Connected to', h( 'p', { class: 'col-sums' }, sums.join( ' \u00b7 ' ), ...( years ? [ ', ', h( 'span', { class: 'col-years' }, years ) ] : [] ) ) ) : null,
		c.roles.length ? sec( 'Credited as', h( 'p', { class: 'col-roles' }, ...c.roles.slice( 0, 8 ).flatMap( ( [ role, n ], i ) => [ i ? ' \u00b7 ' : '',
			h( 'span', { title: 'on ' + K.plural( n, 'record or show', 'records and shows' ) }, role, ' ', h( 'i', null, String( n ) ) ) ] ) ) ) : null,
		co.length ? sec( [ 'Played most with ', whyMost ], h( 'p', { class: 'col-with' }, ...co.slice( 0, 8 ).flatMap( ( x, i ) => [ i ? ', ' : '',
			h( 'a', Object.assign( { title: K.weightSaid( x.w ) }, to( { a: x.id } ) ), P( x.id ).name ) ] ),
		co.length > 8 ? ' and ' + ( co.length - 8 ) + ' more' : '' ), why ) : null,
		c.records.length ? sec( 'Records (' + c.records.length + ')', ...list( c.records, piece ) ) : null,
		c.shows.length ? sec( 'Shows (' + c.shows.length + ')' + ( c.tapes ? ' \u00b7 ' + K.plural( c.tapes, 'tape' ) + ' to hear' : '' ), ...list( c.shows, piece ) ) : null
	].filter( Boolean );
}

/**
 * The code in the corner, out of the way of the drawing: its own size where nothing of the graph comes to stand
 * under it, a small mark of itself where a name or a mark does. Looked at once the view has slid into place.
 */
let qrLook = 0;
function qrRoom( quick ) {
	clearTimeout( qrLook );
	const look = () => {
		const box = $( 'qrbox' );                                      // the code and the 🔗 beside it: one corner, out of the way together
		if ( ( $( 'qr' ).hidden && $( 'share' ).hidden ) || box.classList.contains( 'big' ) ) {
			return;
		}
		box.classList.remove( 'tight' );
		const r = box.getBoundingClientRect();
		// Only the marks that have come to stand near its corner are asked where they are, by where the view put
		// them: asking every word and circle of the drawing cost a laptop some 50 ms, a second after every click.
		const m = svg.getScreenCTM(), near = [];
		for ( const kind of m ? [ 'node', 'pill' ] : [] ) {
			for ( const [ , it ] of live[ kind ] ) {
				if ( !it.dead && it.to > 0.05 && m.a * it.tx + m.e > r.left - 280 && m.d * it.ty + m.f > r.top - 70 ) {
					near.push( it.el );
				}
			}
		}
		box.classList.toggle( 'tight', near.some( ( g ) => [ ...g.querySelectorAll( 'text, circle, image, rect:not( .reach )' ) ].some( ( el ) => {
			const b = el.getBoundingClientRect();
			return b.width > 0 && b.right > r.left - 4 && b.left < r.right + 4 && b.bottom > r.top - 4 && b.top < r.bottom + 4;
		} ) ) );
	};
	if ( quick ) {
		look();
	}
	qrLook = setTimeout( look, SLIDE + 380 );                        // once the view has slid into place
}

/** What a kept graph says of itself, above it, and its lines marked where a source has gone since. */
function keptSay() {
	const box = $( 'kept' );
	box.hidden = !KEPT;
	$( 'share' ).hidden = MINI || !K.kindOf( view );
	$( 'keepg' ).hidden = $( 'share' ).hidden;
	for ( const it of live.line.values() ) {                         // between two pickers: a show's lines run to its acts too
		const d = it.d, st = KEPT && d && d.stands === 'tie' && P( d.u ) && P( d.v ) ? KEPT.since.state.get( K.pairName( first( d.u ), first( d.v ) ) ) : '';
		it.el.classList.toggle( 'kept-changed', st === 'changed' );
		it.el.classList.toggle( 'kept-gone', st === 'gone' );
	}
	if ( !KEPT ) {
		return;
	}
	const { since: n, doc } = KEPT;
	const lines = [];
	if ( n.changed || n.gone ) {
		lines.push( [ n.changed && K.plural( n.changed, 'line has', 'lines have' ) + ' lost a source since (dashed)',
			n.gone && K.plural( n.gone, 'line has', 'lines have' ) + ' lost every source (dotted)' ].filter( Boolean ).join( ', and ' ) + '.' );
	} else {
		lines.push( 'Every line in it still stands.' );
	}
	if ( n.grown ) {
		lines.push( K.plural( n.grown, 'new tie', 'new ties' ) + ' among these pickers since.' );
	}
	if ( KEPT.edited ) {
		lines.push( 'Its page has been edited since it was kept.' );
	}
	const today = new URLSearchParams( doc.view.slice( 1 ) );
	if ( HOST ) {
		today.set( 'host', HOST );                   // inside Rabbithole, the graph stays Rabbithole's
	}
	box.replaceChildren( h( 'b', null, `A ${ K.KINDS[ KEPT.id[ 0 ] ] }, kept as shared` ), doc.built ? ` from the graph of ${ doc.built }. ` : '. ',
		lines.join( ' ' ) + ' ', h( 'a', { href: '/bacon?' + today }, 'See it as it is today →' ) );
}

window.addEventListener( 'popstate', () => comeTo( history.state ) );

/** Back or Forward brought the reader here: the browser's own popstate, or in the shell its word (stepFromShell). */
function comeTo( state ) {
	if ( keptAt() ) {                           // back to a kept graph
		if ( G && ( !KEPT || KEPT.id !== keptAt() ) ) {
			openKept( keptAt() );
		}
		return;
	}
	if ( KEPT ) {                               // forward again, out of one
		G = KEPT.live;
		KEPT = null;
		forget();
	}
	// Back or forward onto an address that says what is shown, or onto a view that is a last resort (K.lastResort),
	// and it isn't what is: the graph as the address has it.
	let crossed = false;
	if ( WHOLE && RESORT ) {
		const q = new URLSearchParams( location.search ), asked = allAsked( q );
		if ( asked !== null ) {
			ASKED = asked;
		}
		const need = ASKED || resortAt( q );
		if ( need !== ALL ) {
			raise( need );
			trail.length = 0;
			lost = '';
			crossed = true;
		} else {
			modeSay();
		}
	}
	// A step this page drew, back or forward: the view as it was drawn, and the way to it as it was then.
	const step = G && state && state.session === SESSION ? steps.get( state.bacon ) : null;
	const v = step && step.g === G ? step.view : G && parse( new URLSearchParams( location.search ) );
	if ( !v ) {
		const goal = G ? K.challengeOf( location.pathname, location.search ) : null;
		if ( goal !== null ) {                                       // back to the Oracle, in a challenge
			const to = goal ? K.find( G, goal ) : null;
			oracleSay( 'challenge', to !== null ? to : undefined, '', true );
		} else if ( G && /^\/bacon\/?$/.test( location.pathname ) && !shellAddress().includes( '?' ) ) {
			oracleSay( 'explore', undefined, '', true );             // back to the Oracle
		}
		return;
	}
	oracleDone();
	if ( crossed && ALL && !ASKED ) {
		lost = resortSay( v );                                       // back onto a last resort: it says so again
	}
	if ( step && step.g === G ) {
		stepAt = state.bacon;
		trail.length = 0;
		trail.push( ...step.trail );
		bringBack( v );
	} else if ( trail.length > 1 && same( v, trail[ trail.length - 2 ] ) ) {   // a step back: as it was shown before
		trail.pop();
		bringBack( trail[ trail.length - 1 ] );
	} else {
		view = carry( v );
		if ( view.lens === undefined ) {
			view.lens = v.lens !== undefined ? v.lens : null;
		}
		trail.push( view );
		sel = { picker: null };
	}
	show();
	if ( GAME ) {
		gameStep();                                                  // back in a challenge: the chain unwinds with it
	}
}

/* ------------------------------------------------------------------------------------------------------------
 * The pointer, and the keys
 * --------------------------------------------------------------------------------------------------------- */

let tipBy = null;                // where the pointer was when it came over a mark
function say( at, ...parts ) {
	tip.replaceChildren( ...parts.filter( Boolean ) );
	tip.hidden = false;
	// a line is long and its box is wide: its note goes by the pointer that found it
	const box = stage.getBoundingClientRect(), r = tipBy && at.dataset && at.dataset.kind === 'line' ?
		{ left: tipBy.x - 2, right: tipBy.x + 2, top: tipBy.y - 4, bottom: tipBy.y + 12, width: 4 } : at.getBoundingClientRect();
	const w = tip.offsetWidth, ht = tip.offsetHeight;
	const x = Math.max( 6, Math.min( box.width - w - 6, r.left + r.width / 2 - box.left - w / 2 ) );
	let y = r.top - box.top - ht - 8;
	if ( y < 6 ) {
		y = r.bottom - box.top + 8;
	}
	tip.style.left = x + 'px';
	tip.style.top = y + 'px';
}

function hush() {
	tip.hidden = true;
	svg.querySelectorAll( '.hot, .held' ).forEach( ( e ) => e.classList.remove( 'hot', 'held' ) );
}

/** Light a picker and the lines that reach them. */
function warm( key, on ) {
	const it = live.node.get( key );
	if ( !it ) {
		return;
	}
	it.el.classList.toggle( 'hot', on );
	for ( const [ , ln ] of live.line ) {
		if ( !ln.dead && ( ln.d.a === key || ln.d.b === key ) && ( ln.d.role !== 'direct' ) ) {
			ln.el.classList.toggle( 'hot', on );
		}
	}
	for ( const [ , pl ] of live.pill ) {                           // and what the line to them is, where it isn't said already
		if ( !pl.dead && pl.d.shy && ( pl.d.owner === key || ( pl.d.owners && pl.d.owners.includes( key ) ) ) ) {
			pl.el.classList.toggle( 'hot', on );
		}
	}
}

/** Where the web's lines lead from one of those round the middle: other( line ) says the far end, for a line that has this one at an end. */
function webFrom( other ) {
	return [ ...scene.lines.values() ].filter( ( l ) => l.role === 'web' ).map( other ).filter( ( x ) => x !== undefined );
}

/** Who one of the company leads on to, of those in sight a step further out. */
function onward( id ) {
	return ( scene.far || [] ).filter( ( f ) => f.by === id ).map( ( f ) => f.id );
}

/** What the first thing a tie stands on is called, a record by itself (K.asRecord). */
const leads = ( t ) => K.naming( G, K.asRecord( G, t.ev[ 0 ] ) );

function tieLines( u, v ) {
	const t = G.adj[ u ].get( v );
	if ( !t ) {
		return [];
	}
	const top = t.ev[ 0 ] ? leads( t ) : null;
	return [ `with ${ first( u ) }: ${ K.times( t ) }` + ( top && t.ev.length === 1 ? ` (${ K.clip( top.short, 40 ) })` : '' ) ];
}

/* ------------------------------------------------------------------------------------------------------------
 * What a mark stands for: a picker, a piece of music, or a tie (connectome-core.js's notes say why it is
 * asked this way). Each answer has the same parts:
 *
 *   kind    a word or two for what it is
 *   title   its name
 *   lines   what the sources say of it, here
 *   hint    what a click does, for the note beside a pointer
 *   acts    the ways on from it, the first being what a click does: { label, run } goes further into the
 *           graph; { label, href, kind: 'page' | 'play' | 'source' } leaves for a page, Rabbithole or a source
 * --------------------------------------------------------------------------------------------------------- */

const act = ( label, run ) => ( { label, run, kind: 'in' } );
/** An act that goes to a view, and says which (`to`): what a link to the mark it is on leads to (wayOf). */
const goAct = ( label, to ) => ( { label, run: () => go( to ), to, kind: 'in' } );
const link = ( label, href, kind ) => ( { label, href, kind } );
const pageAct = ( id ) => link( P( id ).page ? first( id ) + "'s page" : 'Start ' + first( id ) + "'s page", pageUrl( first( id ) ), 'page' );

/**
 * Where a link to a mark leads: a song heard, or on the path, to the song, playing (what somebody sends a friend);
 * anything else, to what a click on it opens. The one in the middle, which goes nowhere, is a link to itself. '' for a
 * mark that is no place.
 */
function wayOf( d ) {
	if ( MINI || !d ) {
		return '';
	}
	if ( d.cid && ( d.path || d.step !== undefined || d.queued ) ) {
		return songLink( d.cid );
	}
	const w = whatOf( d ), to = w && w.acts && w.acts[ 0 ];
	if ( to && ( to.href || to.to ) ) {
		return to.href || linkTo( to.to );
	}
	if ( d.stands === 'song' && d.cut !== undefined ) {
		return songLink( d.cut );
	}
	return d.stands === 'piece' && d.piece !== undefined ? linkTo( { m: d.piece } ) : d.stands === 'picker' && d.id >= 0 ? linkTo( { a: d.id } ) : '';
}

/*
 * A mark is a link: what it is made of stands in an <a>, so the browser's own menu copies its link or opens it in a tab
 * of its own, and a middle click or ctrl and a click does too, as on any page. A plain click is the graph's, as it was.
 * Where it leads is asked when a pointer comes to it (wayOn), not for the hundreds a view draws. The name beside a mark
 * was a link already, and stays one of its own.
 */
function asWay( g, kind ) {
	if ( PIC || /\b(rate|day|rn|nowsong)\b/.test( g.getAttribute( 'class' ) || '' ) ) {
		return;
	}
	const mine = kind === 'line' ? [ ...g.children ].filter( ( c ) => c.classList.contains( 'hit' ) ) :
		[ ...g.children ].filter( ( c ) => c.nodeName !== 'a' && !c.querySelector( 'a' ) );
	if ( mine.length ) {
		const a = s( 'a', { class: 'way', tabindex: -1 } );
		g.insertBefore( a, mine[ 0 ] );
		a.append( ...mine );
	}
}
for ( const kind of [ 'node', 'pill', 'line' ] ) {
	const plain = draw[ kind ];
	draw[ kind ] = ( g, d ) => {
		plain( g, d );
		asWay( g, kind );
	};
}

/** A pointer has come to a mark: its links say where they lead now. */
function wayOn( g ) {
	const it = live[ g.dataset.kind ].get( g.dataset.k ), ways = [ ...g.children ].filter( ( c ) => c.classList.contains( 'way' ) );
	const to = ways.length && it && !it.dead ? wayOf( it.d ) : '';
	for ( const a of ways ) {
		if ( to ) {
			a.setAttribute( 'href', to );
		} else {
			a.removeAttribute( 'href' );
		}
	}
}

/** A picker a step further out: nobody the one in the middle has a tie to, but one of their company has played with them. */
function aFar( d ) {
	const id = d.id, name = first( id ), by = d.by;
	// A song's own graph has a song in its middle and nobody: there the far one is a step out from one of the
	// song's pickers, and that is all there is to say. (It read view.a all the same, and threw: no note at a
	// hover, and a click that did nothing. Found 20 Nov 2026 on Darol Anger at Paint Exchange.)
	const mid = view.a !== undefined && G.adj[ view.a ] ? view.a : undefined;
	const also = mid === undefined ? 0 : K.company( G, id ).filter( ( c ) => c.id !== by && G.adj[ mid ].has( c.id ) ).length;
	return { kind: 'a picker' + instOf( id ) + ( mid === undefined ? ' · a step out' : ' · two hops out' ), title: name, tipTitle: name + instOf( id ),
		lines: [ mid === undefined ? `has played with ${ first( by ) }, who is on this` : `two hops from ${ first( mid ) }, by way of ${ first( by ) }` + ( also ? ` and ${ K.plural( also, 'other' ) }` : '' ), ...tieLines( by, id ) ],
		hint: 'click: go to ' + name,
		acts: [ goAct( 'Go to ' + name, { a: id, keep: [ by ] } ),
			...( mid === undefined ? [] : [ goAct( `${ first( mid ) } & ${ name }: the ways between`, { a: mid, b: id } ) ] ), pageAct( id ) ] };
}

function aSong( d ) {
	const w = { kind: 'a song', title: d.title, tipTitle: d.title + ', a song', lines: [], hint: 'click a picker round it: go to them', acts: [] };
	if ( d.cuts && d.cuts.length ) {
		w.lines.push( 'on ' + d.cuts.map( ( c ) => K.recordBy( c ) ).join( ', ' ) + ( d.cuts[ 0 ].date ? ', ' + d.cuts[ 0 ].date : '' ) );
	} else {
		w.lines.push( 'no cut the sources name' );
	}
	if ( G.plays[ d.title ] ) {
		w.lines.push( 'it plays in Rabbithole: the ▶ beside its name' );
	}
	if ( view.cut !== undefined && view.playing === undefined ) {       // the song in its own middle: its card, out and away
		w.hint = cardOn( view ) ? 'click: put its card away' : 'click: its card · click a picker round it: go to them';
		w.acts.push( act( cardOn( view ) ? 'Put its card away' : 'Its card', cardTurn ) );
	} else if ( d.cut !== undefined && G.songcast[ d.cut ] ) {            // the song on now, beside who's taking it: its own graph
		w.hint = 'click: go to ' + d.title;
		w.acts.push( goAct( 'Go to ' + d.title, { s: d.title, cut: d.cut } ) );
	}
	return w;
}

/** A picker on a page's own graph: who of the page's own they played with; one a step out, whose company they're in. */
function aPickerOfPage( d ) {
	if ( view.band && d.by === undefined ) {
		return aMemberOfBand( d );
	}
	const id = d.id, name = first( id );
	const w = { kind: 'a picker' + instOf( id ), title: name, tipTitle: name + instOf( id ), lines: [], hint: 'click: go to ' + name,
		acts: [ goAct( 'Go to ' + name, { a: id } ), pageAct( id ) ] };
	if ( d.by !== undefined && d.tie ) {
		w.kind += ' · a step out';
		w.lines.push( K.together( d.tie ) + ' with ' + first( d.by ) );
	} else {
		const here = ( G.pages[ view.pg ] || [] ).filter( ( o ) => o !== id && G.adj[ id ].has( o ) && G.adj[ id ].get( o ).played );
		w.lines.push( here.length ? 'played with ' + listNames( here ) + ', of those on the page' : 'played with none of the others on the page' );
	}
	return w;
}

/** The page in the middle of its own graph: what's round it, and the way to it. */
function aPage( d ) {
	return { kind: 'a page', title: d.title, tipTitle: d.title + ', a page',
		lines: [ K.plural( d.count, 'picker' ) + ' it links, round it', 'being on it together counts here, and nowhere else' ],
		hint: 'click a picker round it: go to them', acts: [ link( 'Open the page ↗', pageUrl( d.title ), 'page' ) ] };
}

/** A band in the middle of its own graph (bandScene): who is round it, and the way to its page. */
function aBand( d ) {
	// its other lineups, each a way to it: the shell keeps the headline, which names them too, out of sight
	const bd = K.bandPage( G, d.title ), eras = bd ? bd.eras.filter( ( e ) => !!G.music[ e ] ) : [];
	const now = view.era === undefined ? newestEra( bd ) : view.era;
	const to = ( e ) => Object.assign( { pg: bd.name, band: true }, e === newestEra( bd ) ? null : { era: e } );
	// a click steps on through them, in time, then everyone, then the first again: the band's story, a lineup a click
	const ring = eras.length > 1 ? eras.concat( [ -1 ] ) : [], at = ring.indexOf( now );
	const others = ring.length ? ring.slice( at + 1 ).concat( ring.slice( 0, at ) ) : [];
	const say = ( e ) => ( e === -1 ? 'everyone, all its lineups' : 'lineup ' + K.lineupSpan( G, bd, e ) );
	return { kind: 'a band', title: d.title + ( d.span ? ' (' + d.span + ')' : '' ), tipTitle: d.title + ', a band',
		lines: [ K.plural( d.count, 'member' ) + ( d.span ? ' in this lineup' : '' ) + ', by its page' + ( d.eras > 1 ? '; ' + K.plural( d.eras, 'lineup' ) + ' in all' : '' ),
			'a lineup is who you\'d expect to see then, not who played' ],
		hint: others.length ? 'click: ' + say( others[ 0 ] ) : 'click a member: go to them',
		acts: others.map( ( e ) => goAct( say( e ).replace( /^./, ( c ) => c.toUpperCase() ), to( e ) ) )
			.concat( [ link( 'Open the band\'s page ↗', pageUrl( d.title ), 'page' ) ] ) };
}

/** A band that a fork between two pickers is (pairScene, K.forkBand): who of it is here, by whose word, and the way to it. */
function aForkBand( d ) {
	const pc = K.pieceFor( G, { m: d.m, how: K.STAGE, songs: [] } );
	return { kind: 'a band', title: d.band, tipTitle: d.band + ', a band',
		lines: [ listNames( d.ids ) + ': in the band, by its page', 'together on ' + K.called( G, M( pc ) ).name + ( K.when( G.music[ d.m ].date ) ? ', ' + K.when( G.music[ d.m ].date ) : '' ) ],
		hint: 'click: ' + d.band + ' in the middle',
		acts: [ goAct( d.band + ' in the middle', { pg: d.band, band: true } ), link( 'Open the band\'s page ↗', pageUrl( d.band ), 'page' ) ] };
}

/** A member round their band (bandScene): what the page says they play, the lineups they were in, and whom of the band they played with. */
function aMemberOfBand( d ) {
	const id = d.id, name = first( id ), band = K.bandPage( G, view.pg );
	const all = band ? K.bandMembers( G, band ) : [], x = all.find( ( y ) => y.id === id );
	const w = { kind: 'a member' + instOf( id ), title: name, tipTitle: name + instOf( id ), lines: [], hint: 'click: go to ' + name,
		acts: [ goAct( 'Go to ' + name, { a: id } ), pageAct( id ) ] };
	if ( x && x.eras.length ) {
		w.lines.push( 'in ' + x.eras.map( ( e ) => G.music[ e ].title ).join( ', ' ) + ', by the band\'s page' );
	}
	const here = all.map( ( y ) => y.id ).filter( ( o ) => o !== id && G.adj[ id ].has( o ) && G.adj[ id ].get( o ).played );
	w.lines.push( here.length ? 'played with ' + listNames( here ) + ', of the band' : 'played with none of the band, as far as the sources say' );
	return w;
}

/** A picker on a song's ring: what this cut's credits gave them, and where else they lead. */
function aPickerOfSong( d ) {
	const id = d.id, name = first( id ), role = d.cutOf ? d.cutOf.role : '';
	const w = { kind: 'a picker' + instOf( id ), title: name, tipTitle: name + instOf( id ), lines: [],
		hint: 'click: go to ' + name, acts: [ goAct( 'Go to ' + name, { a: id } ) ] };
	if ( d.next ) {                                              // a road the walk can take from the song on now
		w.acts.push( act( 'Follow ' + name + ' to ' + K.clip( d.next.song, 28 ), () => tell( { play: d.next.cid, via: d.next.via } ) ) );
	}
	w.lines.push( role ? 'on this cut: ' + role : 'on this cut, and no instrument the sources name' );
	const web = webFrom( ( l ) => ( l.u === id ? l.v : ( l.v === id ? l.u : undefined ) ) );
	if ( web.length ) {
		w.lines.push( `and with ${ K.plural( web.length, 'other' ) } here: ${ listNames( web ) }` );
	}
	w.lines.push( K.plural( K.company( G, id ).length, 'picker' ) + ' played with, everywhere the sources know' );
	w.acts.push( pageAct( id ) );
	return w;
}

function aPicker( d ) {
	if ( view.pg !== undefined ) {
		return aPickerOfPage( d );
	}
	if ( d.song !== undefined ) {
		return aPickerOfSong( d );
	}
	if ( d.by !== undefined ) {
		return aFar( d );
	}
	const id = d.id, name = first( id );
	const w = { kind: 'a picker' + instOf( id ), title: name, tipTitle: name + instOf( id ), lines: [], hint: 'click: go to ' + name, acts: [] };
	const goTo = goAct( 'Go to ' + name, { a: id } );
	if ( view.x ) {                                                  // on one of several ways: each picker is a way on
		if ( d.span ) {
			w.lines.push( ...tieLines( d.span[ 0 ], id ), ...tieLines( d.span[ 1 ], id ) );
			w.acts.push( goTo, goAct( `${ first( d.span[ 0 ] ) } & ${ first( d.span[ 1 ] ) }: their whole rainbow`, { a: d.span[ 0 ], b: d.span[ 1 ] } ) );
		} else {
			w.lines.push( K.plural( K.company( G, id ).length, 'picker' ) + ' played with' );
			w.acts.push( goTo );
		}
		w.acts.push( pageAct( id ) );
		return w;
	}
	if ( view.b === undefined ) {
		if ( id === view.a ) {
			w.lines.push( P( id ).page ? '' : 'no page yet' );
			w.hint = cardOn( view ) ? 'click: put their card away' : 'click: their card · click anyone around them: go to them';
			w.acts.push( act( cardOn( view ) ? 'Put their card away' : name + "'s card", cardTurn ) );
		} else if ( !d.tie ) {                                       // a step on the way a challenge was found by: no one in the middle to share with
			w.lines.push( P( id ).page ? '' : 'no page yet' );
			w.acts.push( goTo );
		} else {
			const top = leads( d.tie );
			const web = webFrom( ( l ) => ( l.u === id ? l.v : ( l.v === id ? l.u : undefined ) ) );
			w.lines.push( K.together( d.tie ), K.clip( top.short, 44 ) + ( d.tie.ev.length > 1 ? `, and ${ d.tie.ev.length - 1 } more` : '' ),
				web.length ? `and with ${ K.plural( web.length, 'other' ) } here: ${ listNames( web ) }` : '',
				onward( id ).length ? 'and on to ' + listNames( onward( id ) ) : '' );
			w.acts.push( goTo, goAct( `${ name } & ${ first( view.a ) }: what they share`, { a: view.a, b: id } ) );
		}
	} else if ( id === view.a || id === view.b ) {
		w.lines.push( K.plural( K.company( G, id ).length, 'picker' ) + ' played with' );
		w.acts.push( goTo );
	} else if ( d.span ) {                                           // round a hop of the way across: tied to both its ends
		w.lines.push( ...tieLines( d.span[ 0 ], id ), ...tieLines( d.span[ 1 ], id ) );
		w.acts.push( goTo, goAct( `${ first( d.span[ 0 ] ) } & ${ first( d.span[ 1 ] ) }: their whole rainbow`, { a: d.span[ 0 ], b: d.span[ 1 ] } ) );
	} else if ( scene.upright && !scene.chain ) {                    // top to bottom, two with a tie or those tied to both: a way on to each
		w.lines.push( ...tieLines( view.a, id ), ...tieLines( view.b, id ) );
		w.acts.push( goTo, goAct( `${ name } & ${ first( view.a ) }: what they share`, { a: view.a, b: id } ),
			goAct( `${ name } & ${ first( view.b ) }: what they share`, { a: id, b: view.b } ) );
	} else {
		const on = sel.picker === id;
		w.lines.push( ...tieLines( view.a, id ), ...tieLines( view.b, id ) );
		w.acts.push( goTo, act( scene.chain ? 'Light this way across' : ( on ? 'Let go of ' + name : 'Light the way through ' + name ),
			() => choose( { picker: on ? null : id } ) ) );
	}
	w.acts.push( pageAct( id ) );
	return w;
}

/** One who was on the stage of the show in the middle, or is on the record there: whose act they were in, what they played, who else here they've played with. */
function aShowPicker( d ) {
	const id = d.id, name = first( id ), plays = d.inst && !d.lead ? ' · ' + d.inst : instOf( id );
	const also = [ ...new Set( [ ...scene.lines.values() ].filter( ( l ) => l.role === 'shared' && ( l.u === id || l.v === id ) ).map( ( l ) => ( l.u === id ? l.v : l.u ) ) ) ];
	const w = { kind: ( d.lead ? 'whose show it was · ' : recordView( view ) ? 'on ' + recordSays() + ' · ' : 'on its stage · ' ) + 'a picker' + plays, title: name, tipTitle: name + plays,
		lines: [ d.act ? ( d.lead ? d.act : 'with ' + d.act ) : '', also.length ? 'has played elsewhere with ' + listNames( also ) + ', here too' : '' ],
		hint: 'click: go to ' + name, acts: [ goAct( 'Go to ' + name, { a: id } ) ] };
	w.acts.push( pageAct( id ) );
	return w;
}

/** A line between two of a show's stage: everything else they share; it opens the two of them. */
function aShowTie( d ) {
	const t = d.tie, top = leads( t );
	return { kind: 'two pickers of ' + ( recordView( view ) ? recordSays() : 'this show' ), title: `${ first( d.u ) } & ${ first( d.v ) }`,
		lines: [ K.together( t ), K.clip( top.short, 44 ) + ( t.ev.length > 1 ? `, and ${ t.ev.length - 1 } more` : '' ) ], hint: 'click: open these two',
		acts: [ goAct( 'Open these two', { a: d.u, b: d.v } ) ] };
}

/** A strand between two of a show's stage: one thing they share besides it. It goes there; the two of them are the next way on. */
function aShowStrand( d ) {
	const w = aPiece( d );
	w.kind += ` · ${ first( d.u ) } & ${ first( d.v ) } both on it`;
	w.acts.splice( 1, 0, goAct( 'Open these two', { a: d.u, b: d.v } ) );
	return w;
}

/** A show's band with no one leader, or where it was: its name, and its page where the wiki has one. */
function aShowMark( d ) {
	const band = d.stands === 'act';
	const w = { kind: band ? ( d.main ? 'the main act' : 'an act' ) : 'where it was', title: d.title,
		lines: band ? [ K.plural( d.members.length, 'picker' ) + ': ' + listNames( d.members.slice( 0, 8 ) ) + ( d.members.length > 8 ? ', …' : '' ) ] : [ d.city || '' ],
		hint: d.page ? 'click: its page on PickiPedia' : '', acts: [] };
	const own = band ? K.bandPage( G, d.title ) : null;          // a band with a verified page: itself in the middle (bandScene)
	if ( own && ( own.eras.length || own.stints.length ) ) {
		w.hint = 'click: ' + own.name + ' in the middle';
		w.acts.push( goAct( own.name + ' in the middle', { pg: own.name, band: true } ) );
	}
	if ( !band ) {                                                  // where it was: its card, the show still in the middle (venueCard)
		const more = K.showsAt( G, M( view.m ).m ).length;
		w.lines = [ d.city || '', more ? K.plural( more, 'other show' ) + ' here, that bacon graphs hold' : '' ];
		w.hint = 'click: its card';
		w.acts.push( goAct( 'Its card', Object.assign( {}, view, { venue: true, hold: undefined, card: true } ) ) );
	}
	if ( d.page ) {
		w.acts.push( link( 'Its page on PickiPedia ↗', wikiUrl( d.page ), 'page' ) );
	}
	return w;
}

/** Who holds a show's set stones: what each of theirs says, and their card at a click; their own graph, where they pick too. */
function aHolder( d ) {
	const w = { kind: 'holds ' + ( d.stones.length > 1 ? d.stones.length + ' of its set stones' : 'one of its set stones' ), title: d.name,
		lines: d.stones.slice( 0, 3 ).map( ( st ) => { const p = K.stoneParts( st ); return [ '◆ #' + st.token, p.minted, ...p.rest ].filter( Boolean ).join( ' · ' ); } ),
		hint: 'click: their set stones', acts: [ goAct( 'Their set stones', Object.assign( {}, view, { hold: d.holder, card: true } ) ) ] };
	if ( d.picker !== null ) {
		w.acts.push( goAct( 'Go to ' + d.name, { a: d.picker } ) );
	}
	return w;
}

/** A picker who is a line: on a tag, or the line itself, between the piece in the middle and another. */
function aPickerBetween( d ) {
	const id = d.who[ 0 ], name = first( id );
	const w = { kind: ( d.who.length > 1 ? K.plural( d.who.length, 'picker' ) + ' on both · ' : '' ) + 'a picker' + instOf( id ), title: name, tipTitle: name + instOf( id ),
		lines: [ 'on both ' + K.called( G, M( d.px ) ).name + ' and ' + K.called( G, M( d.py ) ).name, d.who.length > 1 ? 'as ' + ( d.who.length > 2 ? 'are ' : 'is ' ) + listNames( d.who.slice( 1 ) ) : '' ],
		hint: 'click: go to ' + name, choice: d.who.length > 1,
		acts: d.who.slice( 0, 4 ).map( ( p ) => goAct( 'Go to ' + first( p ), { a: p, keep: d.who } ) ) };
	w.acts.push( pageAct( id ) );
	// A line between two pieces opens the two (Justin, #connectome, 11 Dec 2026, 00:24Z: "a relationship graph of those
	// records, rather than just getting centered on the picker who was selected to represent that connection"). So
	// does a name on a line that stands for several ("Peter Rowan +1"): one of them was chosen to be written there,
	// and the two's own graph has a line for each. A name that stands for one picker is that picker, and goes to
	// them, with the two as its next way on (blu's reading: he spoke of one "selected", which is the several).
	// Between the two of a graph of two (twoScene), a line is one picker of the graph already open: it goes to them.
	const own = twoView( view ) && ( ( d.px === view.m && d.py === view.mb ) || ( d.px === view.mb && d.py === view.m ) );
	if ( !own && M( d.px ) && M( d.py ) ) {
		const open = goAct( 'Open these two', { m: d.px, mb: d.py } );
		if ( d.tag && d.who.length === 1 ) {
			w.acts.splice( 1, 0, open );
		} else {
			const kinds = [ M( d.px ).kind, M( d.py ).kind ].map( ( k ) => ( k === 'show' ? 'show' : k === 'track' ? 'track' : 'record' ) );
			w.kind = kinds[ 0 ] === kinds[ 1 ] ? 'two ' + kinds[ 0 ] + 's' : 'a ' + kinds[ 0 ] + ' and a ' + kinds[ 1 ];
			w.title = w.tipTitle = K.clip( K.called( G, M( d.px ) ).name, 30 ) + ' & ' + K.clip( K.called( G, M( d.py ) ).name, 30 );
			w.lines = [ listNames( d.who ) + ( d.who.length > 1 ? ' are on both' : instOf( id ) + ' is on both' ) ];
			w.hint = 'click: open these two';
			w.choice = false;
			w.acts.unshift( open );
		}
	}
	return w;
}

function theRest( d ) {
	return { kind: 'more of the same', title: d.label, lines: [ 'everything they share is in the list' ], hint: '', acts: [ act( 'See the list', () => {
		choose( { picker: d.u === view.a && d.v === view.b ? null : sel.picker } );
		const top = $( 'together' );
		if ( top ) {
			top.scrollIntoView( { block: 'start' } );
		}
	} ) ] };
}

/** A piece of music on a line between two pickers. Its click turns the graph inside out, with the piece in the middle. */
/** A show's set stones, in a line for its note and sheet: '' for none. */
function stonesLine( piece ) {
	const all = K.stonesOf( G, piece );
	return all.length ? '◆ ' + K.plural( all.length, 'set stone' ) + ': ' + all.slice( 0, 3 ).map( K.stoneSays ).join( '; ' ) +
		( all.length > 3 ? '; and ' + ( all.length - 3 ) + ' more' : '' ) : '';
}

function aPiece( d ) {
	const pc = M( d.piece ), m = G.music[ d.e.m ], n = K.naming( G, d.e );
	const w = { kind: m.kind === 'show' ? 'a show' : K.isEra( m ) ? 'a lineup, by the band\'s page' : ( n.glyph === 'track' ? ( d.e.songs.length > 1 ? 'tracks on a record' : 'a track' ) : 'a record' ),
		title: n.short, lines: [ n.long !== n.short ? n.long : '', d.e.songs.length > 1 ? d.e.songs.slice( 0, 6 ).join( ', ' ) + ( d.e.songs.length > 6 ? ', …' : '' ) : ( n.rec ? 'on ' + d.e.songs[ 0 ] + ' together' : '' ),
			stonesLine( d.piece ), tapeNote( pc ), K.tierSays( m ) + ' · ' + sourceSays( d.e.m ) ], hint: "click: go to it · who's on it, and where they lead",
		acts: [ goAct( 'Go to ' + K.clip( K.called( G, pc ).name, 30 ), { m: d.piece, hand: [ d.u, d.v ] } ) ] };
	if ( spreads( d ) ) {
		w.hint = `click: go to it · click ${ n.rec ? 'the ' + d.e.songs.length + ' tracks: the list of them' : '+' + ( d.e.songs.length - 1 ) + ': the list of all ' + d.e.songs.length + ' tracks' }`;
		w.acts.push( act( `All ${ d.e.songs.length } tracks ${ first( d.u ) } & ${ first( d.v ) } share on it`, () => spreadOut( d ) ) );
	}
	w.acts.push( ...watchActs( m, K.called( G, pc ).name ) );         // a video of it: watched here
	for ( const song of d.e.songs.slice( 0, 3 ) ) {
		const to = K.playOf( G, m, song );
		if ( to ) {
			w.acts.push( link( 'Play ' + song, HOME + to, 'play' ) );
		}
	}
	if ( m.page ) {
		w.acts.push( link( m.kind === 'show' ? "The show's page" : "The record's page", wikiUrl( m.page ), 'page' ) );
	}
	if ( m.source ) {
		w.acts.push( link( checkAt( d.e.m ), m.source, 'source' ) );
	}
	w.acts.push( ...licenceOut( d.e.m ) );
	return w;
}

/** A piece of music that is a circle: the one in the middle, or one its pickers lead to. */
function aPieceAmong( d ) {
	const pc = M( d.piece ), m = G.music[ pc.m ], c = K.called( G, pc );
	const w = { kind: pc.kind === 'show' ? 'a show' : ( pc.kind === 'track' ? 'a track' : K.isEra( G.music[ pc.m ] ) ? 'a lineup, by the band\'s page' : 'a record' ), title: c.name + ( pc.kind === 'show' && c.sub ? ' · ' + c.sub : '' ),
		lines: [ pc.kind === 'track' ? 'on ' + c.long : ( pc.kind === 'show' ? c.long : c.sub ) ], hint: 'click: go to it', acts: [] };
	if ( twoView( view ) && ( d.piece === view.m || d.piece === view.mb ) ) {   // one of the two of a graph of two: its own graph
		w.lines.push( K.plural( pc.cast.length, 'picker' ) + ' on it, of those the sources here name' );
		w.acts.push( goAct( 'Go to ' + K.clip( c.name, 30 ), { m: d.piece, hand: d.who || [] } ) );
	} else if ( d.piece === view.m ) {
		w.lines.push( K.plural( pc.cast.length, 'picker' ) + ' on it, of those the sources here name' );
		w.hint = 'click a picker on a line: go to them';
		if ( cardable( view ) ) {                                     // the piece in the middle: its card, out and away
			w.hint = ( cardOn( view ) ? 'click: put its card away' : 'click: its card' ) + ' · click a picker on a line: go to them';
			w.acts.push( act( cardOn( view ) ? 'Put its card away' : 'Its card', cardTurn ) );
		}
	} else {
		const web = webFrom( ( l ) => ( l.px === d.piece ? l.py : ( l.py === d.piece ? l.px : undefined ) ) );
		w.lines.push( 'by way of ' + listNames( d.who ), web.length ? `shares pickers with ${ K.plural( web.length, 'other' ) } here` : '' );
		w.acts.push( goAct( 'Go to ' + K.clip( c.name, 30 ), { m: d.piece, hand: d.who } ) );
	}
	w.lines.push( stonesLine( d.piece ), tapeNote( pc ), K.tierSays( m ) + ' · ' + sourceSays( pc.m ) );
	w.acts.push( ...watchActs( m, c.name ) );                         // a video of it: watched here
	w.acts.push( ...waysOut( pc ) );
	return w;
}

/** A line a step out from the middle: how the far one is reached, and the way to see them and the middle together. */
function aFarLine( d ) {
	const t = d.tie, top = leads( t );
	return { kind: 'two hops', title: `${ first( view.a ) } ⟷ ${ first( d.c ) }`,
		lines: [ `by way of ${ first( d.u ) }: ${ K.together( t ) }`, K.clip( top.short, 44 ) ], hint: 'click: open these two',
		acts: [ goAct( 'Open these two', { a: view.a, b: d.c } ) ] };
}

/**
 * The records a tie holds several tracks of, as ways to each spread out between the two: what the "+n" on its
 * pill does, for a line whose pills aren't drawn (a phone's ring draws none; seen on the live site, 20 Nov 2026).
 */
function spreadActs( t, a, b ) {
	return t.ev.filter( ( e ) => e.how === K.TRACK && e.songs && e.songs.length > 1 ).slice( 0, 3 )
		.map( ( e ) => goAct( `All ${ e.songs.length } tracks on ${ K.clip( G.music[ e.m ].title || G.music[ e.m ].key, 26 ) }`, { a, b, rec: e.m } ) );
}

/** Who says a tie's music happened: its sources by name, three at the most ("as Discogs and archive.org have it"). */
function saidBy( t ) {
	const names = [ ...new Set( t.ev.map( ( e ) => G.music[ e.m ] ).filter( ( m ) => m && m.source ).map( ( m ) => K.sourceName( m.source, m ) ).filter( Boolean ) ) ];
	return names.length ? 'as ' + names.slice( 0, 3 ).join( ', ' ) + ( names.length > 3 ? ` and ${ names.length - 3 } more` : '' ) + ( names.length > 1 ? ' have it' : ' has it' ) : '';
}

function aTie( d ) {
	const t = d.tie, top = leads( t );
	const w = { kind: 'two pickers', title: `${ first( d.u ) } & ${ first( d.v ) }`,
		lines: [ K.together( t ), K.clip( top.short, 44 ) + ( t.ev.length > 1 ? `, and ${ t.ev.length - 1 } more` : '' ), saidBy( t ) ], hint: '', acts: [] };
	const mid = !view.x && view.b === undefined && view.a !== undefined && ( d.u === view.a || d.v === view.a );
	if ( mid ) {                                                     // a line out of the one in the middle
		const other = d.u === view.a ? d.v : d.u;
		w.hint = 'click: open these two';
		w.acts.push( goAct( 'Open these two', { a: view.a, b: other } ), ...spreadActs( t, view.a, other ) );
	} else if ( view.x || view.b === undefined ) {                   // between two of those in sight: their own rainbow
		w.hint = 'click: open these two';
		w.acts.push( goAct( 'Open these two', { a: d.u, b: d.v } ), ...spreadActs( t, d.u, d.v ) );
	} else if ( d.role === 'direct' ) {
		w.acts.push( act( 'Everything they share', () => {
			choose( { picker: null } );
			if ( narrow() && $( 'together' ) ) {
				$( 'together' ).scrollIntoView( { block: 'start' } );
			}
		} ) );
	} else {
		// Justin, #connectome, 21 Nov 2026, 01:56Z: "In a rainbow chart, if I click on a linking line, it ought to
		// bring me directly to the full rainbow for those two, instead of changing who is in the middle of the
		// existing rainbow graph. And of course, 'back' needs to take me back to the previous rainbow." Lighting
		// the way was the click until then; it is the sheet's second button now, and a held finger's.
		w.hint = 'click: open these two';
		w.acts.push( goAct( 'Open these two', { a: d.u, b: d.v } ) );
		if ( d.c !== undefined && !d.quiet ) {
			w.acts.push( act( 'Light this way across', () => choose( { picker: d.c } ) ) );
		}
	}
	return w;
}

/**
 * Every line answers (Justin, #connectome, 3 Dec 2026, 04:20Z: "I'm still seeing occasional dashed lines that don't
 * seem hoverable. I want _every_ connection to be hoverable and clickable so that the user can clearly see how and
 * why we've determined a connection"). Until then the thin ones said nothing: the web between those round the
 * middle, the legs of a bead, the spokes of a show, a song or a page. A line between two pickers says what the two
 * share and who says so, and opens the two; a line that only joins a thing to what it is part of (a picker to the
 * song they are on, an act to its show) answers as what stands at its far end does, with why it is drawn first.
 */
function aSame( d ) {
	const name = first( d.same );
	return { kind: 'the same picker', title: name, lines: [ 'on both of these ways' ], hint: 'click: go to ' + name,
		acts: [ goAct( 'Go to ' + name, { a: d.same } ), pageAct( d.same ) ] };
}
function aSpoke( d ) {
	const end = scene.nodes.get( d.b ) || scene.nodes.get( d.a ), w = end ? whatOf( end ) : null;
	if ( !w ) {
		return null;
	}
	const why = d.role === 'road' ? '' : end.stands === 'piece' || end.stands === 'loose' ? ( d.u >= 0 ? first( d.u ) + ' is on this' : '' ) :
		d.a === 'song' ? 'on this song' : d.a === 'page' ? 'named on this page' :
			recordView( view ) ? 'on ' + recordSays() : showView( view ) ? ( end.stands === 'act' ? 'on the bill that night' : end.stands === 'venue' ? 'where it was' : 'on stage that night' ) : '';
	return Object.assign( {}, w, { lines: [ why, ...w.lines ] } );
}
/**
 * Several ties run as one line: a trunk's stretch at the end where nothing joins all of its pickers to that end
 * (pairScene; Justin, #connectome, 18 Dec 2026, 23:25Z: "for forks like this, how can one tell what the connection
 * is which is being depicted?"). It is no connection of its own, and says so: who the ties are with, and the first
 * thing each stands on. A click opens the end and the first of them; the rest are ways on, as with several pickers
 * on one line (aPickerBetween).
 */
function aBundle( d ) {
	const end = first( d.u ), n = d.bundle.length;
	const of = ( x ) => first( x.id ) + ( x.tie.ev.length ? ': ' + K.clip( leads( x.tie ).short, 40 ) + ( x.tie.ev.length > 1 ? `, and ${ x.tie.ev.length - 1 } more` : '' ) : '' );
	return { kind: K.plural( n, 'line' ) + ' run as one', title: `${ end } and ${ K.plural( n, 'picker' ) }`,
		lines: [ 'no one show or record joins them all', ...d.bundle.map( of ) ],
		hint: `click: open ${ end } & ${ first( d.bundle[ 0 ].id ) }`, choice: n > 1,
		acts: d.bundle.map( ( x ) => goAct( `${ end } & ${ first( x.id ) }`, { a: d.u, b: x.id } ) ) };
}
function aLine( d ) {
	if ( d.bundle ) {
		return aBundle( d );
	}
	// a step further out from the one in the middle; round a song or a page nobody is in the middle, and it is the two's own tie
	if ( d.role === 'far' && view.a !== undefined && !view.x && view.m === undefined && view.cut === undefined && view.pg === undefined ) {
		return aFarLine( d );
	}
	return d.tie && d.tie.ev && d.tie.ev.length && d.u >= 0 && d.v >= 0 ? aTie( d ) : aSpoke( d );
}

function what( g ) {
	const kind = g.dataset.kind, it = live[ kind ].get( g.dataset.k );
	return !it || it.dead ? null : hearNote( whatOf( it.d ), it.d );
}
function whatOf( d ) {
	const out = view.m !== undefined;                                // out: the graph is inside out
	if ( d.path && d.cid ) {                                         // a song of the rabbithole's path, whatever is in the middle
		return aPathSong( d );
	}
	if ( d.role === 'path' || d.onPath ) {                           // the path itself, between two of them, or along the spoke of whoever it goes by
		return aPath( d.path || d.onPath );
	}
	if ( d.same !== undefined ) {
		return aSame( d );
	}
	if ( ( showView( view ) || recordView( view ) ) && !d.step ) {      // a show or a record in the middle: its own marks (showScene)
		if ( d.stands === 'picker' && !d.tag ) {
			const w = aShowPicker( d );
			if ( d.stone && w ) {                                      // and holds one of its set stones
				w.lines = [ ...w.lines, ...d.stone.stones.slice( 0, 2 ).map( ( st ) => '◆ holds set stone #' + st.token + ' · ' + K.mintSays( st ) ) ];
				w.acts.push( goAct( 'Their set stones', Object.assign( {}, view, { hold: d.stone.holder, card: true } ) ) );
			}
			return w;
		}
		if ( d.stands === 'act' || d.stands === 'venue' ) {
			return aShowMark( d );
		}
		if ( d.stands === 'holder' || d.stands === 'holding' ) {
			return aHolder( d.stands === 'holding' ? d.hd : d );
		}
		if ( d.stands === 'tie' ) {
			return d.quiet ? aLine( d ) : aShowTie( d );
		}
		if ( d.stands === 'piece' && d.strand ) {
			return aShowStrand( d );
		}
	}
	switch ( d.stands ) {
		case 'picker':
			return d.step !== undefined ? aVia( d ) : ( out ? aPickerBetween( d ) : aPicker( d ) );
		case 'piece':
		case 'loose':
			return d.road !== undefined ? aRoad( d ) : d.step !== undefined ? aStep( d ) : ( d.more ? theRest( d ) : ( out ? aPieceAmong( d ) : aPiece( d ) ) );
		case 'song':
			return aSong( d );
		case 'page':
			return aPage( d );
		case 'band':
			return aBand( d );
		case 'forkband':
			return aForkBand( d );
		case 'thread':
			return d.step !== undefined ? aVia( d ) : ( d.px !== undefined && d.py !== undefined ? aPickerBetween( d ) : aSpoke( d ) );
		case 'day':
		case 'roadname':
			return null;
		default:
			return d.step !== undefined && d.role === 'spoke' ? aVia( d ) : aLine( d );
	}
}

function hover( g ) {
	const w = what( g );
	if ( !w ) {
		return;
	}
	if ( g.dataset.kind === 'node' ) {
		warm( g.dataset.k, true );
	} else {
		g.classList.add( 'hot' );
	}
	if ( view.walk ) {                                               // your rabbithole: a song heard says its own note, as it did
		say( g, h( 'b', null, w.tipTitle || w.title ), ...w.lines.filter( Boolean ).map( ( l ) => h( 'div', null, l ) ),
			w.hint ? h( 'span', { class: 'do' }, w.hint ) : null );
		return;
	}
	if ( g.dataset.kind === 'line' ) {                               // a connection: what it stands on, and who says so
		say( g, h( 'b', null, w.title ), ...w.lines.filter( Boolean ).map( ( l ) => h( 'div', null, l ) ), w.hint ? h( 'span', { class: 'do' }, w.hint ) : null );
		return;
	}
	const t = tipFor( g );
	if ( t ) {
		say( g, t.when ? h( 'div', { class: 'when' }, t.when ) : null, t.who ? h( 'div', null, t.who ) : null );
	}
}

/**
 * What a pointer resting on a mark is told (Justin, #connectome, 20 Nov 2026, 19:41Z: "The tooltip on hover is
 * _way_ too much. It's very distracting. I don't think a tooltip is really required for pickers at all, and for
 * shows/songs, make it very terse, just showing the date and ensemble"). A picker, wherever they stand: nothing.
 * A line between two pickers: nothing. A show, a record, a track or a song: when it was, and who is on it of
 * those the sources here name, six at most and then how many more. null: no note. The lines and names a pointer
 * lights are lit as before, and the sheet a held finger opens says all it did.
 */
const TIP_NAMES = 6;
function tipFor( g ) {
	const it = live[ g.dataset.kind ].get( g.dataset.k ), d = it && !it.dead ? it.d : null;
	let when = '', where = '', cast = [];
	if ( !d ) {
		return null;
	}
	if ( d.stands === 'song' ) {
		const entry = d.cut !== undefined && G.songcast ? G.songcast[ d.cut ] : null;
		when = ( entry && entry.recorded ) || ( d.cuts && d.cuts[ 0 ] ? K.when( d.cuts[ 0 ].date ) : '' );
		cast = entry ? entry.pickers.map( ( x ) => x[ 0 ] ).filter( ( id ) => id >= 0 && P( id ) ) : [];
	} else if ( ( d.stands === 'piece' || d.stands === 'loose' ) && !d.more && d.piece !== undefined && M( d.piece ) ) {
		const pc = M( d.piece ), m = G.music[ pc.m ];
		when = K.when( m.date );
		// a show that says where it was: whose it was, at what or where, and the town, before its night (Justin,
		// #connectome, 21 Nov 2026); its label may be cut to a few letters of this
		if ( m.kind === 'show' && ( m.name || m.venue || m.city ) ) {
			const n = K.naming( G, { m: pc.m, how: K.STAGE, songs: [] } );
			where = [ n.band && n.who !== n.band ? n.band + ' at ' + n.who : n.who, n.place ].filter( Boolean ).join( ', ' );
		}
		cast = pc.cast || [];
	} else {
		return null;
	}
	const who = cast.slice( 0, TIP_NAMES ).map( first ).join( ', ' ) + ( cast.length > TIP_NAMES ? ` and ${ cast.length - TIP_NAMES } more` : '' );
	return when || who || where ? { when: [ where, when ].filter( Boolean ).join( ' · ' ), who } : null;
}

function click( g ) {
	const w = what( g ), go1 = w && w.acts[ 0 ];
	if ( go1 && go1.run ) {
		go1.run();
	}
}

/* ------------------------------------------------------------------------------------------------------------
 * A finger. It can't hover. Its tap does what a click does: it goes. Holding a mark still (HOLD ms) opens a
 * sheet saying what's under the finger, with the other ways on from it as buttons and × (or a touch on the open
 * graph) to go back to exploring. (Justin, #connectome, 20 Nov 2026, 02:08Z: "on mobile, it might work better
 * if clicking once navigates, and click-and-hold brings up the infobox (then we don't need the 'Go to <picker>'
 * button)". Until then the first touch asked and the second went.) What a tap does has no button on the sheet;
 * its last line says it. A mark with nowhere to go (the one in the middle) opens its sheet at a tap, so no touch
 * does nothing. A finger is blunt, too: the picker nearest the touch is the one meant, not whichever bead's
 * halo happens to lie on top.
 * --------------------------------------------------------------------------------------------------------- */

const HOLD = 400;                // ms a finger stays put before it's asking, not going: Android's own long press
let press = null;                // a finger down on a mark and not yet moved: { id, x, y, g, timer }
let heldNow = false;             // this touch opened the sheet: the click a browser may send as it lifts isn't a tap

function unpress() {
	if ( press ) {
		clearTimeout( press.timer );
		press = null;
	}
}

/** The finger stayed: say what it's on. Whichever comes first asks for it, the timer or the browser's long press. */
function holdOpen() {
	const g = press && press.g;
	unpress();
	if ( !g || !g.isConnected || !what( g ) ) {
		return;
	}
	heldNow = true;
	openSheet( g );
	if ( navigator.vibrate ) {
		navigator.vibrate( 8 );                                      // where a phone can: felt, as its own long press is
	}
}

/** A link, copied: the button says so, and stays; where the browser won't, the link stands in its place, to copy by hand. */
function copyButton( url ) {
	const b = h( 'button', { type: 'button', class: 'in copy', onclick: () => {
		const did = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText( url ) : Promise.reject( new Error( 'no clipboard' ) );
		did.then( () => {
			b.textContent = 'Copied';
			b.classList.add( 'did' );
		}, () => {
			const say = h( 'input', { class: 'copy', readonly: true, value: url, 'aria-label': 'The link', onfocus: ( e ) => e.target.select() } );
			b.replaceWith( say );
			say.focus();
		} );
	} }, 'Copy its link' );
	return b;
}

function openSheet( g, tapped ) {
	const w = what( g );
	if ( !w ) {
		return;
	}
	closeSheet();
	held = g.dataset.k;
	heldAs = { kind: g.dataset.kind, is: markIs( g ), says: sheetSays( w ), tapped: !!tapped };
	sheetLight();
	// A tap does the first: no button for it where the hint says so. Several of a kind (the pickers on one line)
	// are a choice, and stay.
	const go1 = w.acts[ 0 ], taps = !!( go1 && go1.run ), said = taps && !!w.hint && !w.choice;
	const acts = w.acts.filter( ( a ) => !( said && a === go1 ) );
	const it = live[ g.dataset.kind ].get( held ), way = it && !it.dead ? wayOf( it.d ) : '';
	if ( way ) {                                                     // what a mouse has in its own menu (asWay), for a finger too
		acts.push( { copy: new URL( way, location.href ).href } );
	}
	// (a mouse's sheet is a right click's: it says what a click does, and not what a right click does)
	const foot = w.hint && ( taps || !/^click:/.test( w.hint ) ) ? ( fingers ? w.hint.replace( /^click/, 'tap' ) : w.hint.replace( / · right click:.*$/, '' ) ) : '';
	// Opened by a tap, there being nowhere to go: the one place the graph says a hold asks about anything.
	const more = tapped && fingers ? 'hold a finger on anything: what it is' : '';
	sheet.replaceChildren( ...[
		h( 'button', { type: 'button', class: 'x', 'aria-label': 'Back to the graph', onclick: closeSheet }, '×' ),
		h( 'div', { class: 'k' }, w.kind ),
		h( 'b', null, w.title ),
		...w.lines.filter( Boolean ).map( ( l ) => h( 'div', { class: 'l' }, l ) ),
		acts.length ? h( 'div', { class: 'acts' }, acts.map( ( a ) => a.copy ? copyButton( a.copy ) : a.href ?
			h( 'a', { class: a.kind, href: a.href, target: a.kind === 'source' ? '_blank' : '_top', rel: a.kind === 'source' ? 'noopener' : null },
				a.kind === 'play' ? playMark() : null, a.label ) :
			h( 'button', { type: 'button', class: a === go1 ? 'in first' : 'in', onclick: () => {
				closeSheet();
				a.run();
			} }, a.label ) ) ) : null,
		foot ? h( 'div', { class: 'again' }, foot ) : null,
		more ? h( 'div', { class: 'again' }, more ) : null ].filter( Boolean ) );
	sheetPlace( g );
}

/** Who the reader is digging with, on the sheet: their mote was pressed (heardMote). */
function matesSheet( g ) {
	const t = matesNow();
	held = 'mates';
	heldAs = { kind: 'mates' };
	sheet.replaceChildren(
		h( 'button', { type: 'button', class: 'x', 'aria-label': 'Back to the graph', onclick: closeSheet }, '×' ),
		h( 'div', { class: 'k' }, MATES[ t.yours ] ), h( 'b', null, t.title ), h( 'div', { class: 'l' }, t.line ) );
	if ( g ) {
		sheetPlace( g );
	}
}

/** The sheet, filled, brought up out of the way of what it is about. */
function sheetPlace( g ) {
	const at = g.getBoundingClientRect(), box = stage.getBoundingClientRect();
	// On the other half of the frame, and no taller than the room there, or
	// its mark would have nothing left to tap (seen at phone size, 15 Nov 2026: a tall sheet lay on its own mark).
	const up = at.top + at.height / 2 > box.top + box.height / 2;
	sheet.classList.toggle( 'up', up );
	sheet.style.maxHeight = '';
	sheet.hidden = false;
	const space = ( up ? at.top - box.top : box.bottom - at.bottom ) - 18;
	if ( sheet.offsetHeight > space ) {
		sheet.style.maxHeight = Math.max( 110, space ) + 'px';
	}
}

/** Which mark this is, whatever place it has: where its link goes, or its name where it has none. */
function markIs( g ) {
	const it = live[ g.dataset.kind ].get( g.dataset.k ), w = it && !it.dead ? what( g ) : null;
	return w ? wayOf( it.d ) || w.title : null;
}

/** The held mark, lit: a picker with the lines that reach them, anything else by itself. */
function sheetLight() {
	const it = live[ heldAs.kind ].get( held );
	it.el.classList.add( 'held' );
	if ( heldAs.kind === 'node' ) {
		warm( held, true );
	} else {
		it.el.classList.add( 'hot' );
	}
}

/**
 * A graph draws itself again when the player says something new: the next song on, its queue found, a pause. A sheet
 * open over it was put away each time, and the reader still reading it, or on the way to "Copy its link" (seen on the
 * live site, 29 Dec 2026, a second or two into a song). It stays while the mark it is about is still there; a view the
 * reader went to themselves has none of the last one's.
 */
function sheetStays() {
	if ( heldAs && heldAs.kind === 'mates' ) {
		return !!matesNow();
	}
	const it = held === null ? null : live[ heldAs.kind ].get( held );
	return !!it && !it.dead && markIs( it.el ) === heldAs.is;
}

/** What a sheet about it says, to tell when that has changed ("you are here", once the song is over). */
function sheetSays( w ) {
	return JSON.stringify( [ w.kind, w.title, w.lines, w.hint, w.acts.map( ( a ) => a.label ) ] );
}

/** The graph drawn again under an open sheet: its mark lit again, and what it says put right where that has changed. */
function sheetAgain() {
	if ( heldAs.kind === 'mates' ) {                                 // it goes on under them: where the sheet is, it stays
		matesSheet( null );
		return;
	}
	const g = live[ heldAs.kind ].get( held ).el;
	if ( sheetSays( what( g ) ) === heldAs.says ) {
		sheetLight();
		return;
	}
	const top = sheet.scrollTop;
	openSheet( g, heldAs.tapped );
	sheet.scrollTop = top;
}

function closeSheet() {
	if ( held !== null ) {
		held = null;
		heldAs = null;
		sheet.hidden = true;
		hush();
	}
}

/** The mark a pointer is on; for a finger, the picker nearest it within reach, before any line or bead under it. */
function pick( e ) {
	const g = e.target.closest( '[data-k]' );
	if ( !fingers || ( g && g.dataset.kind === 'pill' ) ) {
		return g;
	}
	const at = new DOMPoint( e.clientX, e.clientY ).matrixTransform( svg.getScreenCTM().inverse() );
	const x = at.x, y = at.y;                                       // in the drawing's own units
	let best = null, reach = 30;
	for ( const [ , it ] of live.node ) {
		const dist = it.dead || it.o < 0.05 ? Infinity : Math.hypot( it.x - x, it.y - y );
		if ( dist < reach ) {
			reach = dist;
			best = it.el;
		}
	}
	return best || g;
}

document.addEventListener( 'pointerdown', ( e ) => {
	fingers = e.pointerType === 'touch' || e.pointerType === 'pen';
}, true );

svg.addEventListener( 'pointerdown', ( e ) => {
	unpress();                                                       // a second finger is a pinch, not a hold
	heldNow = false;
	if ( !fingers || !e.isPrimary ) {
		return;
	}
	const g = pick( e );
	if ( g ) {
		press = { id: e.pointerId, x: e.clientX, y: e.clientY, g, timer: setTimeout( holdOpen, HOLD ) };
	}
} );
document.addEventListener( 'pointermove', ( e ) => {
	if ( press && e.pointerId === press.id && Math.hypot( e.clientX - press.x, e.clientY - press.y ) > 10 ) {
		unpress();                                                   // it moved: a scroll or a slip
	}
}, true );
[ 'pointerup', 'pointercancel' ].forEach( ( on ) => document.addEventListener( on, unpress, true ) );
// A phone's own long press: its menu for a link (a name here is one) would cover the sheet. A mouse keeps its menu.
svg.addEventListener( 'contextmenu', ( e ) => {
	if ( fingers ) {
		e.preventDefault();
		holdOpen();
		return;
	}
	// A mouse has the browser's own menu, on every mark: its link to copy, or to open in a tab (asWay). A step of your
	// rabbithole has its sheet too, in the corner: a click plays it again, so its pages (the song's, its record's) were a
	// finger's alone (Justin, #connectome, 17 Dec 2026, 04:18Z: "Is there a place from the view where it links to its
	// record on the wiki?"). It came up in place of the menu until he missed the menu (29 Dec 2026, 04:37Z).
	const g = view && view.walk && !MINI ? pick( e ) : null;
	if ( g && g.dataset.k && /^w\d+$/.test( g.dataset.k ) ) {
		openSheet( g, true );
	}
} );
svg.addEventListener( 'dragstart', ( e ) => {
	if ( fingers ) {
		e.preventDefault();                                          // nor does a held name get dragged off
	}
} );

let wheeled = 0, wheelSum = 0;
svg.addEventListener( 'wheel', ( e ) => {
	if ( MINI || !view || view.walk ) {
		return;                                                      // the walk scrolls, and the dock is too small to go closer
	}
	e.preventDefault();
	wheelSum += e.deltaMode === 1 ? e.deltaY * 16 : ( e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY );
	if ( Math.abs( wheelSum ) < 40 ) {
		return;                                                      // a notch is 100 (Chrome) or 3 lines (Firefox); a trackpad nudges
	}
	const to = Math.max( 1 - FARTHER.length, Math.min( CLOSER.length - 1, closer + ( wheelSum < 0 ? 1 : -1 ) ) );
	wheelSum = 0;
	if ( to !== closer ) {
		closer = to;
		cancelAnimationFrame( wheeled );
		wheeled = requestAnimationFrame( () => show( true, true ) );
	}
}, { passive: false } );
svg.addEventListener( 'pointerover', ( e ) => {
	if ( e.pointerType && e.pointerType !== 'mouse' ) {
		return;                                                      // a finger doesn't hover: holding still opens the sheet
	}
	const g = e.target.closest( '[data-k]' );
	hush();
	if ( g ) {
		wayOn( g );
		tipBy = { x: e.clientX, y: e.clientY };
		hover( g );
		tipBy = null;
	}
} );
svg.addEventListener( 'pointerleave', () => {
	if ( held === null ) {
		hush();
	}
} );
svg.addEventListener( 'focusin', ( e ) => {
	if ( fingers ) {
		return;                                                      // a touch gives the mark the focus too: the sheet answers it
	}
	const g = e.target.closest( '[data-k]' );
	hush();
	if ( g ) {
		hover( g );
	}
} );
svg.addEventListener( 'focusout', () => {
	if ( held === null ) {
		hush();
	}
} );
/**
 * The "+n" a click means. Under a pointer, the mark itself. Under a finger it is 14px by 12, so a tap beside it, on
 * its end of its pill, means it too (seen at 390x844 on the live site, 20 Nov 2026).
 */
function plusAt( e ) {
	const on = e.target.closest( 'tspan.plus' );
	if ( on || !fingers ) {
		return on;
	}
	const pill = e.target.closest( 'g.pill' ), n = pill && pill.querySelector( 'tspan.plus' );
	if ( !n ) {
		return null;
	}
	const b = n.getBoundingClientRect();
	return e.clientX > b.left - 12 && e.clientX < b.right + 12 ? n : null;
}

svg.addEventListener( 'click', ( e ) => {
	const a = e.target.closest( 'a' );
	const pip = e.target.closest( '.rate-pip, .rate-retry' );
	if ( pip ) {                                                     // a dial under the song on now: the player is told (dialPress)
		e.preventDefault();
		closeSheet();
		dialPress( pip );
		return;
	}
	if ( a && a.classList.contains( 'rate-end' ) ) {
		return;                                                      // the way to the listener's own ratings, or to signing in: a link, followed
	}
	if ( a && a.classList.contains( 'hold-stone' ) && !( e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ) ) {
		e.preventDefault();                                          // a stone's gem on its holder's mark: their card, the show where it is
		closeSheet();
		hush();
		go( Object.assign( {}, view, { hold: a.dataset.hold, card: true } ) );
		return;
	}
	if ( a && a.classList.contains( 'hear-all' ) && !( e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ) ) {
		e.preventDefault();                                          // how much of a band there is to hear, under their button: the list, out and away
		closeSheet();
		hush();
		cardTurn();
		return;
	}
	if ( a && a.classList.contains( 'taped' ) && !( e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ) ) {
		e.preventDefault();                                          // how the night was taped, under its name: every tape of it, and all their tapers wrote
		closeSheet();
		hush();
		pieceZoom( view.m );
		return;
	}
	if ( a && a.classList.contains( 'watch' ) && !( e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ) ) {
		e.preventDefault();                                          // a video's ▶: it plays here, the graph under it
		closeSheet();
		hush();
		watchOpen( a.dataset.cid, a.dataset.say );
		return;
	}
	if ( a && a.classList.contains( 'hd-tag' ) && !( e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ) ) {
		e.preventDefault();                                          // others listening: who they are, where the reader is with them; else their dig
		closeSheet();
		hush();
		if ( a.classList.contains( 'mates' ) ) {
			matesSheet( a );
			return;
		}
		const digs = a.dataset.digs ? a.dataset.digs.split( ' ' ) : [];
		if ( digs.length ) {
			tell( digs.length === 1 ? { look: digs[ 0 ] } : { digs: true } );
			return;
		}
		const h = heardRow( a.dataset.cid ), to = h && heardTo( h );      // a player that says nothing of digs: down to the song
		if ( to && ( to.cut !== undefined ? view.cut === to.cut : view.m === to.m && view.mb === undefined ) ) {
			if ( h.cid !== walkNow.cid ) {                               // as far down as the graph goes: hear it too, now, next or by a chase
				tell( Object.assign( { play: h.cid }, h.named ? { song: h.song } : {} ) );
			}
		} else if ( to ) {
			go( to );
		}
		return;
	}
	if ( a && ( a.classList.contains( 'play' ) || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ) ) {
		return;                                                      // the way into Rabbithole, or a new tab asked for: the browser goes
	}
	if ( a ) {
		e.preventDefault();                                          // a name goes where its mark goes: to them, here
	}
	const plus = plusAt( e ), pg = plus && plus.closest( 'g[data-kind]' ), pit = pg && live[ pg.dataset.kind ].get( pg.dataset.k );
	if ( pit && !pit.dead && spreads( pit.d ) ) {                    // a pill's "+n": the tracks, listed under it, the graph where it is
		closeSheet();
		hush();
		openDrop( pit.d, pg );
		return;
	}
	if ( !$( 'drop' ).hidden ) {                                     // a click anywhere else puts the list away, and does nothing more
		closeDrop();
		return;
	}
	const g = pick( e );
	if ( fingers ) {
		if ( svg.contains( document.activeElement ) ) {
			document.activeElement.blur();                           // a touch isn't the keyboard: no ring left round the mark
		}
		if ( heldNow ) {                                             // the finger that held, lifting
			heldNow = false;
			return;
		}
		const w = g && what( g );
		if ( w && w.acts[ 0 ] && w.acts[ 0 ].run ) {                 // a tap goes
			closeSheet();
			w.acts[ 0 ].run();
		} else if ( w && g.dataset.k !== held ) {                    // nowhere to go from it: say what it is
			openSheet( g, true );
		} else if ( held !== null ) {
			closeSheet();
		} else if ( sel.picker !== null ) {
			choose( { picker: null } );
		}
		return;
	}
	if ( g ) {
		click( g );
	} else if ( sel.picker !== null ) {
		choose( { picker: null } );
	}
} );
svg.addEventListener( 'keydown', ( e ) => {
	const pip = e.target.closest && e.target.closest( '.rate-pip, .rate-retry' );
	if ( pip && ( e.key === 'Enter' || e.key === ' ' ) ) {
		e.preventDefault();
		dialPress( pip );
		return;
	}
	const g = e.target.closest && e.target.closest( '[data-k]' );
	if ( g && ( e.key === 'Enter' || e.key === ' ' ) && !e.target.closest( 'a' ) ) {
		e.preventDefault();
		click( g );
	}
} );

document.addEventListener( 'keydown', ( e ) => {
	if ( e.key !== 'Escape' ) {
		return;
	}
	if ( !$( 'tellbox' ).hidden ) {
		tellClose();
	} else if ( !$( 'watch' ).hidden ) {
		watchClose();
	} else if ( !$( 'drop' ).hidden ) {
		closeDrop();
	} else if ( !$( 'zoom' ).hidden ) {
		zoomClose();
	} else if ( !$( 'faq' ).hidden ) {
		closeFaq();
	} else if ( held !== null ) {
		closeSheet();
	} else if ( sel.picker !== null ) {
		choose( { picker: null } );
	} else if ( window.parent !== window ) {
		window.parent.postMessage( { connectome: 'close' }, location.origin );
	}
} );

/*
 * The FAQ (Justin, #connectome, 18 Nov 2026, 17:39Z: "a FAQ for TOoBB, on a wiki page, that will be available in the
 * styling of the graph, and linked from it"). The words are the wiki page's, Cryptograss:Bacon graphs/FAQ, asked for
 * each time it opens, so an edit there shows here at once; only the look is this page's. The bar's FAQ is a real link
 * to that page (a new tab, or no script, gets the page itself); a plain click opens it over the graph instead, and
 * ?faq in the address opens it from the start. What the wiki marks as not yet checked by a person stays marked.
 */
const FAQ_PAGE = 'Cryptograss:Bacon_graphs/FAQ';
let faqFrom = null;

/** The wiki's HTML for the page, made inert here: no script, style, frame or form, no on* or javascript:, and each
 *  link told where to open (the graph's own in this frame, the wiki's over it, anywhere else in a new tab). */
function faqBody( html ) {
	const doc = new DOMParser().parseFromString( html, 'text/html' );
	doc.querySelectorAll( 'script, style, link, meta, iframe, object, embed, form, input, button, textarea, select, .toc, #toc, .mw-editsection' )
		.forEach( ( e ) => e.remove() );
	doc.querySelectorAll( '*' ).forEach( ( e ) => {
		[ ...e.attributes ].forEach( ( at ) => {
			if ( /^on/i.test( at.name ) || ( /href|src|action/i.test( at.name ) && /^\s*(javascript|data|vbscript):/i.test( at.value ) ) ) {
				e.removeAttribute( at.name );
			}
		} );
	} );
	doc.querySelectorAll( 'a[href]' ).forEach( ( a ) => {
		const href = a.getAttribute( 'href' );
		if ( href.charAt( 0 ) === '#' ) {
			return;
		}
		const u = new URL( href, location.href );
		if ( u.origin !== location.origin ) {
			a.target = '_blank';
			a.rel = 'noopener';
		} else {
			a.target = /^\/bacon(\/|$)/.test( u.pathname ) ? '_self' : '_top';
		}
	} );
	return [ ...doc.body.childNodes ];
}

function openFaq( from ) {
	const box = $( 'faq' ), body = box.querySelector( '.faq-body' );
	faqFrom = from || document.activeElement;
	box.hidden = false;
	box.scrollTop = 0;
	$( 'faqlink' ).setAttribute( 'aria-expanded', 'true' );
	body.replaceChildren( h( 'p', { class: 'faq-note' }, 'Asking the wiki…' ) );
	// What the list beside the graph held and nothing else did: the way to tell us of a connection, and the store.
	const on = G && view && !view.walk && !view.way && view.pg === undefined && view.m === undefined && view.cut === undefined && view.a !== undefined && $( 'oracle' ).hidden;
	box.querySelector( '.faq-tell' ).replaceChildren( ...( G ? [
		tellBox( GAME ? first( GAME.to ) : ( on ? first( view.a ) : '' ), GAME ? gameFrom() : ( on ? 'the bacon graph of ' + first( view.a ) : 'the bacon graph' ) ),
		h( 'p', { class: 'foot' }, `${ G.people.length } pickers, ${ G.music.length } records and shows that join them. Built ${ K.when( G.built ) }. `,
			h( 'a', { href: HOME + '/assets/connectome/connectome.sqlite', download: '' }, 'The whole store (SQLite)' ) ) ] : [] ) );
	box.querySelector( '.x' ).focus();
	wiki( { action: 'parse', page: FAQ_PAGE, prop: 'text', disableeditsection: 1, disablelimitreport: 1, disabletoc: 1 } ).then( ( r ) => {
		if ( !r.parse || !r.parse.text ) {
			throw new Error( r.error ? r.error.info : 'no page' );
		}
		body.replaceChildren( ...faqBody( r.parse.text ) );
		if ( body.querySelector( '.bot-proposal' ) ) {
			body.prepend( h( 'p', { class: 'faq-note' }, 'What\'s marked unverified was written by an emergent and hasn\'t been checked by a person yet.' ) );
		}
	} ).catch( () => {
		body.replaceChildren( h( 'p', {}, "The answers didn't come. ", h( 'a', { href: '/wiki/' + FAQ_PAGE, target: '_top' }, 'Read them on PickiPedia ↗' ) ) );
	} );
}

function closeFaq() {
	$( 'faq' ).hidden = true;
	$( 'faqlink' ).setAttribute( 'aria-expanded', 'false' );
	if ( faqFrom && faqFrom.focus && document.contains( faqFrom ) ) {
		faqFrom.focus();
	}
}

$( 'faqlink' ).addEventListener( 'click', ( e ) => {
	if ( e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ) {
		return;
	}
	e.preventDefault();
	if ( $( 'faq' ).hidden ) {
		openFaq( e.currentTarget );
	} else {
		closeFaq();
	}
} );
$( 'faq' ).querySelector( '.x' ).addEventListener( 'click', closeFaq );
if ( new URLSearchParams( location.search ).has( 'faq' ) ) {
	openFaq();
}

$( 'back' ).addEventListener( 'click', back );
// The way come, let go (Justin, #connectome, 20 Nov 2026, 19:41Z: "The path at the bottom is feeling a little
// unwieldy. It needs like an 'x' to start over"). The view in sight stays as it is drawn, and is where the way
// starts now; this step of the history remembers the shorter way, and Back still goes back to the ones before.
$( 'pathx' ).firstElementChild.addEventListener( 'click', () => {
	if ( GAME || !view || trail.length < 2 ) {
		return;
	}
	trail.splice( 0, trail.length - 1 );
	$( 'back' ).hidden = true;
	pathSay();
	stamp( false );
} );
$( 'share' ).addEventListener( 'click', onShare );
$( 'keepg' ).addEventListener( 'click', onKeep );
$( 'qr' ).addEventListener( 'click', () => {
	$( 'qrbox' ).classList.toggle( 'big' );
	$( 'shared' ).hidden = true;                                     // the note stood by the corner as it was
	qrRoom( true );
} );
// The key: open while its button is pressed in (a finger, a keyboard), and for a mouse while it is on it.
// Escape, or a press anywhere else, closes it.
function keyed( on ) {
	stage.classList.toggle( 'keyed', on );
	$( 'key' ).setAttribute( 'aria-expanded', String( on ) );
}
// A mouse on the button or on the key (never a finger, whose hover sticks): by the script, since a browser's own
// word on whether it can hover is not to be had everywhere (headless Firefox says it can't).
let peekOff = 0;
for ( const el of [ $( 'key' ), $( 'legend' ) ] ) {
	el.addEventListener( 'pointerenter', ( e ) => {
		if ( e.pointerType === 'mouse' ) {
			clearTimeout( peekOff );
			stage.classList.add( 'peek' );
		}
	} );
	el.addEventListener( 'pointerleave', () => {
		clearTimeout( peekOff );
		peekOff = setTimeout( () => stage.classList.remove( 'peek' ), 140 );      // time to cross from the button to the key
	} );
}
$( 'key' ).addEventListener( 'click', ( e ) => {
	e.stopPropagation();
	optsOpen( false );
	keyed( !stage.classList.contains( 'keyed' ) );
} );
document.addEventListener( 'click', ( e ) => {
	if ( stage.classList.contains( 'keyed' ) && !e.target.closest( '#legend' ) ) {
		keyed( false );
	}
} );
document.addEventListener( 'keydown', ( e ) => {
	if ( e.key === 'Escape' && stage.classList.contains( 'keyed' ) ) {
		keyed( false );
	}
} );

/*
 * What is shown: what plays here, cryptograss's own shows, and every Permanent and Full Release (K.shownPart); the
 * Defective Releases only as a last resort (K.lastResort: for a picker, or between two, with nothing better; or one
 * asked for by itself), unless the reader ticks "Show Defective Releases", and then all of it. (Justin, #rabbithole,
 * 1 Dec 2026, had what doesn't play out "unless someone clicks"; #connectome, 3 Dec 2026, 04:20Z, had the box "on by
 * default"; 19 Dec 2026, 23:25Z: a release from before the DRM period "we still call ... DRM-free", and "totally
 * defective releases - make sense to show only as a last resort, and to clearly mark as defective"; 20 Dec, 01:19Z:
 * "Agreed on the box state.") ASKED is the reader's word, and the box says it; ALL is what is drawn from, which for
 * a last resort is all of it though nobody asked: go() and comeTo() settle it view by view. A browser remembers
 * the box once it has been touched. The graph is built again from what was read, and the reader stays where they
 * are, drawn with the lines that are now there.
 *
 * And the address says it (4 Dec 2026, 02:54Z: "Let's have 'Show defective releases' as part of the URL"): an
 * address made with the box unticked ends &defective=0, as one drawn top to bottom ends &up=1, and opens that way
 * whatever the browser remembers; &defective=1 asks for all of it; one that says neither goes by the browser's
 * memory, and with none of that, the Defective as a last resort. What an address asks for is not written into that
 * memory: a link followed doesn't change what the reader chose for themselves.
 */
const ALL_KEY = 'bacon-show-all';
const DEFECTIVE_PAGE = '/wiki/PickiPedia:Defective_Releases';      // what a Defective Release is, and why it doesn't play
const PERMANENT_PAGE = '/wiki/PickiPedia:Release_Types#Permanent_Releases';   // what a Permanent Release is: one anyone may host
const FULL_PAGE = '/wiki/PickiPedia:Release_Types#Full_Releases';   // what a Full Release is: one that came out free of DRM
const PLAYS_PAGE = DEFECTIVE_PAGE + '#What_plays';                 // what plays here, and what doesn't
/** Why a way doesn't play, for each word of K.silence: what the note says of the step, and the page that says more. */
const SILENCE = {
	permanent: [ 'a Permanent Release, free for anyone to host, with no recording on PickiPedia yet. Click for what a Permanent Release is', PERMANENT_PAGE ],
	full: [ 'a Full Release, which came out free of DRM, but nothing here plays it. Click for what a Full Release is', FULL_PAGE ],
	show: [ 'a show, with no tape of it here. Click for what plays', PLAYS_PAGE ],
	lineup: [ 'a lineup, by the band\'s page, with nothing to play. Click for what plays', PLAYS_PAGE ],
	defective: [ 'a Defective Release, which nobody can press play on here. Click for why', DEFECTIVE_PAGE ]
};
function allKept() {
	try {
		return window.localStorage.getItem( ALL_KEY ) === '1';      // only a reader who ticked the box: as it comes, the Defective are a last resort
	} catch ( e ) {
		return false;
	}
}
/** What an address says of it: true (&defective=1), false (&defective=0), or null where it says neither. */
function allAsked( q ) {
	const said = q.get( 'defective' );
	return said === '0' ? false : ( said === '1' ? true : null );
}
function raise( all ) {
	ALL = !!all;
	RAW = ALL ? WHOLE : PART;
	G = K.build( RAW );
	SHORT = new Map( G.people.filter( ( p ) => p.short.length ).map( ( p ) => [ p.name, p.short.slice().sort( ( x, y ) => wide( y, FONT.named ) - wide( x, FONT.named ) ) ] ) );
	offered = K.catalogue( G );
	finder = new Map( offered.map( ( x ) => [ x.label.toLowerCase(), x ] ) );
	plainly = K.foldedNames( offered.map( ( x ) => [ x.label, x ] ) );
	// A name with accents is offered under its plain spelling too, as the option's label: Chromium and Firefox both
	// offer it for "bela", and fill in its own spelling (Firefox shows the plain one in the list; Chromium both).
	// Thousands of them, and nobody is typing yet: they go in once the graph is drawn.
	const mine = offered;
	setTimeout( () => mine === offered && $( 'names' ).replaceChildren( ...mine.filter( ( x ) => !x.quiet ).map( ( x ) => {
		const o = document.createElement( 'option' ), plain = K.plain( x.label );
		o.value = x.label;
		if ( plain !== x.label ) {
			o.label = plain;
		}
		return o;
	} ) ), 400 );
	modeSay();
	lensBox();
}
/**
 * The key says the day the DRM period begins as graph.json gives it (`epoch`: the day PickiPedia:FLAC epoch defines,
 * which the build told the records apart by), and nothing of a period while it gives none. No day is written in
 * this page or this script (Justin, #connectome, 20 Dec 2026, 02:24Z: "the date defined there, rather than
 * hard-coded"): each .by-epoch says its data-some with the day in it, or its data-none.
 */
function epochSay( day ) {
	const said = /^\d{4}-\d{2}-\d{2}$/.test( String( day || '' ) ) ? K.when( day ) : '';
	document.querySelectorAll( '.by-epoch' ).forEach( ( el ) => {
		el.textContent = said ? ( el.dataset.some || '' ).replace( '{day}', said ) : ( el.dataset.none || '' );
	} );
	document.querySelectorAll( '.epoch-why' ).forEach( ( el ) => {
		el.hidden = !said;
	} );
}
/** The box says what the reader asked for; the page, what is drawn: all of it, and whether only as a last resort. */
function modeSay() {
	document.body.classList.toggle( 'all', ALL );
	document.body.classList.toggle( 'resort', ALL && !ASKED );
	const box = $( 'allbox' ) && $( 'allbox' ).querySelector( 'input' );
	if ( box ) {
		box.checked = ASKED;
	}
}
/** Is this view a last resort (K.lastResort): its picker, or its two, or the record or show it is of. Not a walk, nor a way kept whole. */
function resortOf( v ) {
	if ( !RESORT || !v || v.walk || v.way ) {
		return false;
	}
	return K.lastResort( RESORT, [ v.a, v.b ], v.m !== undefined && M( v.m ) ? M( v.m ).m : undefined );
}
/** The same of an address, before any graph is raised for it: its pickers by name, its record or show by its key. */
function resortAt( q ) {
	if ( !RESORT || !WHOLE || q.get( 'walk' ) || q.get( 'way' ) ) {
		return false;
	}
	const who = [ 'p', 'a', 'b', 'from', 'to' ].map( ( k ) => q.get( k ) ).filter( Boolean )
		.map( ( name ) => ( WHOLE.people || [] ).findIndex( ( p ) => p[ 0 ].toLowerCase() === name.toLowerCase() ) );
	const key = q.get( 'm' ), m = key ? ( WHOLE.music || [] ).findIndex( ( row ) => row[ 0 ] === key ) : -1;
	return K.lastResort( RESORT, who, m >= 0 ? m : undefined );
}
/** What a last resort says of itself, over the graph, until the reader moves on (as `lost` is said). */
function resortSay( v ) {
	const name = ( id ) => ( G.people[ id ] ? G.people[ id ].name : '' );
	if ( v.m !== undefined && M( v.m ) ) {
		return K.defective( G.music[ M( v.m ).m ] ) ? 'A Defective Release: nothing of it plays here. Shown as a last resort.' :
			'Nothing of this plays here. Shown as a last resort.';
	}
	if ( v.a !== undefined && v.b !== undefined && v.b !== v.a ) {
		return `Only Defective Releases join ${ name( v.a ) } and ${ name( v.b ) }. Shown as a last resort.`;
	}
	return v.a !== undefined ? `${ name( v.a ) } is here by Defective Releases alone: nothing to play. Shown as a last resort.` : '';
}
/** The box, ticked or unticked, or an address that says so: the graph as that has it, and the reader where `at` names, as near as that graph can. */
function raiseTo( all, at ) {
	raise( all );
	if ( at !== null ) {
		const v = parse( new URLSearchParams( at ) );
		trail.length = 0;                                            // the way come was through a graph that is not this one
		go( v || { a: K.landing( G ) } );
	}
}
if ( $( 'allbox' ) ) {
	$( 'allbox' ).querySelector( 'input' ).addEventListener( 'change', ( e ) => {
		if ( !WHOLE ) {
			return;
		}
		try {
			window.localStorage.setItem( ALL_KEY, e.target.checked ? '1' : '0' );
		} catch ( err ) {
			// a browser that keeps nothing still shows it, for this visit
		}
		// what a piece is numbered changes with what is in the graph: a place is kept by its address, which names things
		const at = view && !KEPT && !GAME ? address( view ) : null;
		const resort = at !== null && resortOf( view );              // unticked on a last resort: all of it stays, for this view
		ASKED = e.target.checked;
		lost = '';                                                   // what a last resort said of itself: said again, or not, by go()
		raiseTo( ASKED || resort, at );
	} );
}

/*
 * The options' menu (Justin, #connectome, 4 Dec 2026, 02:54Z: "let's start to tuck them into a menu somewhere,
 * including the three that we have"): the three boxes, behind the "options" button beside the key's. optsSay: an
 * option that does nothing where the reader is stays in its place, greyed, and its title says why; the button's
 * edge is dark while anything is set other than as it comes.
 */
/*
 * The graph as a picture (Justin, #connectome, 4 Dec 2026, 08:19Z: "I wonder if there's a better way to get nice
 * images from these instead of taking screenshots? I'd like to be able to automatically get an instagram-sized image
 * with a ton of detail, without having to continually prod the graph by zooming and othering"; and 08:39Z, of the
 * first one, a single button that saved 2160 by 2700 laid out 1800 across: "it probably needs to be its own menu,
 * and allow the user to select a zoom level and do 'others' if desired. The pictures it produces - at least by
 * default - has text that is too small. And the default size, while amazing and probably useful for many things, is
 * too big (in terms of detail) for insta. Also, other standard sizes are a good idea").
 *
 * "picture…", among the options, opens the picture's own panel (#picbox): the picture as it will be saved, and under
 * it its size (PIC_SIZES: the standard ones), how much it takes in (PIC_DETAIL), "↻ others" and "save". The view the
 * reader is on is laid out again in the picture's own frame and drawn into a PNG twice the size's pixels each way
 * (Instagram scales it down itself), on the page's own paper, with the graph's address under it; and the screen's
 * view comes back as it was.
 *
 * How much it takes in is how many of the frame's own units go across 1080 pixels of picture: the fewer, the bigger
 * everything is drawn and the less there is room for. The words are PIC_WORDS times their size on a screen whatever
 * the step, so a small name is set at 31 pixels in a 1080-wide picture at the first step, 25 at the second (where it
 * starts: about what a phone showing Instagram keeps readable), and 11 at the last, which is the first picture's.
 * Where a way between pickers runs top to bottom they are PIC_TALL times that again: 39, 31 and 14 (Justin,
 * #connectome, 4 Dec 2026, 18:30Z: "for picture mode, I think we can still make the text about 25% bigger per zoom
 * level"). That drawing stacks its names up a hop (uprightWay's bunches), so it holds as many pickers with the
 * bigger words as it held with the smaller, or more: measured on Earl Scruggs to Skyler Golden and on Sam Bush and
 * David Grisman, at every size and step, with no name or pill on another. A way drawn left to right and one
 * picker's own graph keep PIC_WORDS: with words a quarter bigger they named a tenth to a fifth fewer and set
 * names on names (their rows are not stacked so), so they wait for their own layout to be gone through.
 * A way between pickers runs down a picture taller than it is wide and across one wider than it is tall, whichever
 * way the screen has it; a square keeps the screen's.
 *
 * The drawing is the graph's own SVG with each mark's colours and sizes written into it (a picture made from an SVG
 * reads no stylesheet), and each face or sleeve fetched and written in, or left out where its site won't hand it to
 * a page (a picture made from an SVG fetches nothing).
 *
 * What a picture carries besides the graph (Justin, #connectome, 4 Dec 2026, 08:40Z: "let's include the QR code of
 * the graph state from which the picture was made, on the picture, in the corner"; "make the QR code an option in
 * the picture dialogue, defaulting to true. Also, defaulting to true, a very regal 'The Oracle of Bluegrass Bacon'
 * across the top (currently with a beta 2 badge)"). Two boxes in the panel, both ticked to begin with (picAsk).
 * The name stands in a band of its own over the graph (PIC_HEAD), which is laid out in what is left. The code says
 * the picture's own state, not the screen's: its turn of others and the way it runs (viewUrl while the picture's
 * frame is on), and the same address is written under the picture. It goes in the first corner of the drawing
 * where nothing is drawn (picFree: low right, low left, top right, top left), over the foot's band when low; where
 * all four are taken, the graph is laid out again a band shorter and the code stands under its right end. It is
 * black on a white plate whatever the paper, a whole number of pixels to a module (PIC_QR: about 150 of a
 * 1080-wide picture's pixels across, quiet zone PIC_QUIET modules: the plate's own white, with the paper beyond).
 *
 * And a key, when asked (Justin, #connectome, 13 Dec 2026, 01:51Z: "I'd love to have the option of having a key on the
 * pictures as exported - extremely brief"): a box in the panel, not ticked to begin with. It says only what this
 * picture draws, a few words a kind (PIC_KEY_LINES, PIC_KEY_RINGS), each beside a stroke taken from a line or ring of
 * that kind in the picture itself, so day and night and the stylesheet's colours come along. It stands in a band
 * of its own over the address (PIC_KEY_ROW a row, rows as its words need), the graph laid out in what is left, and
 * keeps clear of a code in a low corner as the address does.
 *
 * Its words are for a stranger (Justin, #connectome, 13 Dec 2026, 06:28Z: "Presume that a) people haven't seen these
 * before, b) aren't familiar with our ecosystem, c) are looking at a place where they can't click (ie, social media).
 * 'permanent show' is perhaps confusing"), and few (06:41Z: "Don't overcomplicate. Just 'shows', 'tracks'. And I
 * guess it can say, 'copyleft sources have priority.'"). So one word a kind of thing, beside every colour that kind is
 * drawn in here, and his one line on what the colours are for at the end.
 */
const PIC_SIZES = [
	{ key: 'portrait', name: 'Instagram portrait', w: 1080, h: 1350, px: 2, up: true },
	{ key: 'square', name: 'Square', w: 1080, h: 1080, px: 2 },
	{ key: 'story', name: 'Story', w: 1080, h: 1920, px: 2, up: true },
	{ key: 'wide', name: 'Wide', w: 1920, h: 1080, px: 2, up: false },
	{ key: 'poster', name: 'Poster', w: 2160, h: 2700, px: 1, far: true, up: true },
	{ key: 'poster-wide', name: 'Poster, wide', w: 2700, h: 2160, px: 1, far: true, up: false }
];
const PIC_DETAIL = [ 640, 800, 1000, 1300, 1800 ], PIC_FAR = [ 600, 900, 1000, 1100, 1200 ], PIC_WORDS = 1.7, PIC_TALL = 1.25, PIC_FOOT = 32, PIC_HEAD = 88, PIC_QR = 150, PIC_QUIET = 3;
const PIC_KEY_ROW = 60, PIC_KEY_PAD = 14, PIC_KEY_SW = 56, PIC_KEY_MARKS = 10, PIC_KEY_GAP = 50, PIC_KEY_FONT = 36;
// The key's kinds, each a word and the marks it stands beside, in the order the graph puts them first: a line's hue
// (draw.line, K.shade: gold and blue a track, green and ink a show, dashed a record, dotted not known to be free), and
// inside out a piece's ring (drawPiece: its tier, and whether it is a show), then the line between two pieces
const PIC_KEY_LINES = [ [ 'tracks', [ 'pt', 'ft' ] ], [ 'shows', [ 'ps', 'fs' ] ], [ 'records', [ 'pr', 'fr' ] ], [ 'by a band\'s page', [ 'pd' ] ], [ 'on it, or in it', [ ON_IT ] ], [ 'others', [ 't0' ] ] ];
const PIC_KEY_RINGS = [ [ 'records', [ 't2', 't1', 't0' ] ], [ 'shows', [ 't2 sh', 't1 sh', 't0 sh' ] ] ];
const PIC_KEY_BETWEEN = 'shared musicians', PIC_KEY_NOTE = 'copyleft sources have priority';
/*
 * The Oracle's name as it stands across the top of a picture: Cinzel Decorative Bold (Natanael Gama; SIL Open Font
 * Licence), set once and kept as its outline, so a picture needs no font fetched and reads the same in every
 * browser. Its units are the font's: 1000 to the em, the baseline at 0, y down; w, the line's width; cap, a
 * capital's height. Made by shaping the line with HarfBuzz and writing each glyph's outline where it fell.
 */
const ORACLE_MARK = { w: 19497, cap: 700, d: 'M-25 -467Q-74 -514 -74 -568Q-74 -610 -47 -641Q4 -701 96 -701H567Q611 -702 644 -708Q677 -715 686 -719V-545H676V-557Q676 -602 649 -630Q622 -658 576 -659H441V-72Q443 -36 474 -18Q488 -10 505 -10H518V0H214V-10H227Q253 -10 272 -28Q290 -46 291 -71V-659H96Q55 -659 24 -644Q-39 -614 -39 -550Q-39 -512 -15 -472ZM1257 -10Q1283 -10 1297 -23Q1320 -46 1321 -72V-327H997V-73Q997 -47 1016 -28Q1035 -10 1061 -10H1073L1074 0H770V-10H783Q809 -10 828 -28Q846 -47 847 -73V-628Q846 -654 828 -672Q809 -690 783 -690H770V-700H1074L1073 -690H1061Q1035 -690 1016 -672Q997 -654 997 -628V-370H1321V-628Q1320 -654 1302 -672Q1283 -690 1257 -690H1244V-700H1548V-690H1535Q1509 -690 1490 -672Q1471 -653 1471 -627V-73Q1471 -47 1490 -28Q1509 -10 1535 -10H1548V0H1244V-10ZM1290 -10Q1316 -10 1334 -28Q1353 -47 1354 -73V-630Q1351 -665 1321 -682Q1306 -690 1290 -690H1277V-700H1660Q1691 -700 1728 -706Q1765 -712 1780 -718V-543H1770V-555Q1770 -600 1744 -628Q1717 -655 1672 -657H1504V-366H1636Q1673 -367 1697 -392Q1721 -416 1721 -452V-461H1731V-230H1721V-238Q1721 -288 1681 -312Q1661 -323 1637 -324H1504V-43H1635Q1708 -43 1758 -85Q1807 -127 1831 -204H1841L1795 0H1277V-10ZM2508 -447Q2490 -485 2490 -520Q2490 -554 2499 -584Q2508 -613 2529 -642Q2550 -670 2588 -689Q2640 -716 2713 -716Q2809 -716 2895 -667Q3008 -603 3052 -490Q3077 -428 3077 -357Q3077 -190 2956 -88Q2836 14 2642 14Q2449 14 2328 -88Q2206 -190 2206 -356Q2206 -480 2276 -572Q2347 -663 2467 -696L2473 -687Q2422 -644 2396 -561Q2370 -478 2370 -382Q2370 -220 2445 -124Q2520 -28 2642 -28Q2763 -28 2838 -118Q2912 -209 2912 -358Q2912 -448 2884 -520Q2857 -593 2805 -632Q2753 -672 2689 -672Q2618 -672 2574 -635Q2512 -582 2512 -500Q2512 -474 2519 -447ZM3446 -656H3403Q3401 -656 3400 -656V-73Q3401 -36 3432 -18Q3447 -10 3464 -10H3477V0H3173V-10H3186Q3222 -10 3241 -41Q3249 -55 3250 -72V-627Q3249 -653 3230 -672Q3212 -690 3186 -690H3173V-700H3516Q3613 -700 3680 -658Q3714 -637 3734 -600Q3754 -562 3754 -514Q3754 -467 3738 -427Q3721 -387 3682 -357Q3644 -327 3590 -321Q3648 -302 3692 -233Q3800 -60 3852 -27Q3878 -11 3917 -10V0H3819Q3734 0 3677 -24Q3620 -47 3584 -104Q3566 -133 3538 -192Q3510 -250 3501 -275Q3474 -335 3433 -342V-352H3464Q3509 -352 3544 -379Q3578 -406 3590 -467Q3594 -488 3594 -500Q3594 -582 3561 -618Q3528 -655 3476 -656Q3466 -656 3446 -656ZM4630 -10H4639V0H4320V-10H4329Q4351 -10 4362 -24Q4372 -37 4372 -49Q4372 -61 4367 -73L4318 -196H4084L4032 -73Q4027 -60 4027 -48Q4027 -37 4038 -24Q4048 -10 4071 -10H4079V0H3865V-10H3874Q3897 -10 3920 -24Q3943 -38 3958 -66L4189 -589Q4236 -688 4239 -720H4248L4545 -68Q4560 -39 4583 -24Q4606 -10 4630 -10ZM4101 -238H4301L4204 -484ZM5059 -714Q5204 -714 5308 -660L5310 -488H5302Q5251 -672 5069 -672Q4951 -672 4882 -586Q4814 -501 4814 -353Q4814 -205 4880 -118Q4945 -31 5057 -28Q5173 -28 5234 -86Q5296 -146 5320 -292H5328L5338 -120Q5257 14 5064 14Q4871 13 4761 -84Q4651 -181 4651 -350Q4651 -519 4760 -616Q4869 -714 5059 -714ZM5468 -10Q5494 -10 5512 -28Q5531 -47 5532 -73V-627Q5531 -653 5512 -672Q5494 -690 5468 -690H5455V-700H5759L5758 -690H5746Q5720 -690 5701 -672Q5682 -653 5682 -627V-43H5813Q5886 -43 5936 -85Q5985 -127 6009 -204H6019L5973 0H5455V-10ZM6108 -10Q6134 -10 6152 -28Q6171 -47 6172 -73V-630Q6169 -665 6139 -682Q6124 -690 6108 -690H6095V-700H6478Q6509 -700 6546 -706Q6583 -712 6598 -718V-543H6588V-555Q6588 -600 6562 -628Q6535 -655 6490 -657H6322V-366H6454Q6491 -367 6515 -392Q6539 -416 6539 -452V-461H6549V-230H6539V-238Q6539 -288 6499 -312Q6479 -323 6455 -324H6322V-43H6453Q6526 -43 6576 -85Q6625 -127 6649 -204H6659L6613 0H6095V-10ZM7434 -714Q7619 -714 7728 -616Q7837 -518 7837 -350Q7837 -182 7728 -84Q7619 14 7434 14Q7249 14 7140 -84Q7031 -182 7031 -350Q7031 -461 7080 -544Q7130 -626 7221 -670Q7312 -714 7434 -714ZM7673 -350Q7673 -448 7644 -521Q7615 -594 7561 -633Q7507 -672 7434 -672Q7324 -672 7260 -586Q7195 -499 7195 -350Q7195 -201 7260 -114Q7324 -28 7434 -28Q7544 -28 7608 -114Q7673 -201 7673 -350ZM8152 -657V-366H8284Q8321 -367 8345 -391Q8369 -415 8369 -452V-461H8379V-230H8369V-238Q8369 -275 8346 -299Q8322 -323 8285 -324H8152V-73Q8152 -36 8184 -18Q8199 -10 8216 -10H8228L8229 0H7925V-10H7938Q7964 -10 7982 -28Q8001 -47 8002 -73V-630Q8000 -655 7982 -672Q7963 -690 7938 -690H7925V-700H8308Q8357 -700 8389 -708Q8421 -715 8428 -718V-549H8418V-559Q8418 -603 8392 -630Q8367 -656 8323 -657ZM9354 -528Q9354 -481 9330 -444Q9307 -407 9270 -393Q9386 -387 9439 -302Q9466 -259 9466 -196Q9466 -133 9418 -81Q9369 -29 9294 -7Q9219 15 9136 15Q8929 15 8840 -95Q8783 -165 8783 -284Q8783 -304 8785 -324L8795 -325Q8802 -153 8918 -79V-628Q8917 -665 8885 -682Q8871 -690 8854 -690H8841V-700H9095Q9206 -700 9280 -656Q9354 -611 9354 -528ZM9096 -32Q9189 -32 9242 -81Q9294 -130 9294 -210Q9294 -260 9276 -294Q9257 -329 9227 -346Q9172 -379 9102 -379V-388Q9134 -388 9156 -411Q9194 -451 9194 -520Q9194 -589 9164 -622Q9133 -655 9068 -657V-33Q9082 -32 9096 -32ZM9560 -10Q9586 -10 9604 -28Q9623 -47 9624 -73V-627Q9623 -653 9604 -672Q9586 -690 9560 -690H9547V-700H9851L9850 -690H9838Q9812 -690 9793 -672Q9774 -653 9774 -627V-43H9905Q9978 -43 10028 -85Q10077 -127 10101 -204H10111L10065 0H9547V-10ZM10935 -690H10918Q10897 -690 10882 -676Q10866 -663 10866 -643V-253Q10866 -130 10789 -58Q10712 14 10578 14Q10420 14 10336 -56Q10252 -127 10252 -252V-640Q10252 -662 10236 -676Q10221 -690 10199 -690H10183V-700H10471V-690H10455Q10433 -690 10418 -676Q10403 -663 10402 -642V-260Q10402 -154 10454 -92Q10506 -30 10597 -30Q10688 -30 10741 -88Q10794 -147 10795 -247V-642Q10795 -663 10780 -676Q10764 -690 10742 -690H10726V-700H10935ZM11042 -10Q11068 -10 11086 -28Q11105 -47 11106 -73V-630Q11103 -665 11073 -682Q11058 -690 11042 -690H11029V-700H11412Q11443 -700 11480 -706Q11517 -712 11532 -718V-543H11522V-555Q11522 -600 11496 -628Q11469 -655 11424 -657H11256V-366H11388Q11425 -367 11449 -392Q11473 -416 11473 -452V-461H11483V-230H11473V-238Q11473 -288 11433 -312Q11413 -323 11389 -324H11256V-43H11387Q11460 -43 11510 -85Q11559 -127 11583 -204H11593L11547 0H11029V-10ZM12459 -325H12444Q12420 -325 12407 -314Q12394 -302 12394 -280V-115Q12355 -64 12265 -25Q12175 14 12063 14Q11892 14 11788 -84Q11685 -183 11685 -350Q11685 -518 11788 -616Q11892 -714 12069 -714Q12149 -714 12224 -698Q12299 -683 12345 -660L12347 -488H12338Q12312 -585 12249 -628Q12186 -672 12099 -672Q11978 -672 11913 -586Q11848 -499 11848 -348Q11848 -198 11908 -113Q11967 -28 12076 -28Q12155 -28 12208 -73Q12234 -96 12246 -127V-280Q12246 -302 12232 -314Q12219 -325 12194 -325H12178V-335H12459ZM12799 -656H12756Q12754 -656 12753 -656V-73Q12754 -36 12785 -18Q12800 -10 12817 -10H12830V0H12526V-10H12539Q12575 -10 12594 -41Q12602 -55 12603 -72V-627Q12602 -653 12584 -672Q12565 -690 12539 -690H12526V-700H12869Q12966 -700 13033 -658Q13067 -637 13087 -600Q13107 -562 13107 -514Q13107 -467 13090 -427Q13074 -387 13036 -357Q12997 -327 12943 -321Q13001 -302 13045 -233Q13153 -60 13205 -27Q13231 -11 13270 -10V0H13172Q13087 0 13030 -24Q12973 -47 12937 -104Q12919 -133 12891 -192Q12863 -250 12854 -275Q12827 -335 12786 -342V-352H12817Q12862 -352 12896 -379Q12931 -406 12943 -467Q12947 -488 12947 -500Q12947 -582 12914 -618Q12881 -655 12829 -656Q12819 -656 12799 -656ZM13983 -10H13992V0H13673V-10H13682Q13704 -10 13714 -24Q13725 -37 13725 -49Q13725 -61 13720 -73L13671 -196H13437L13385 -73Q13380 -60 13380 -48Q13380 -37 13390 -24Q13401 -10 13424 -10H13432V0H13218V-10H13227Q13250 -10 13273 -24Q13296 -38 13311 -66L13542 -589Q13589 -688 13592 -720H13601L13898 -68Q13913 -39 13936 -24Q13959 -10 13983 -10ZM13454 -238H13654L13557 -484ZM14041 -93Q14041 -165 14072 -216H14081Q14080 -208 14080 -200Q14080 -131 14130 -80Q14179 -28 14265 -28Q14332 -28 14370 -60Q14407 -92 14407 -141Q14407 -200 14327 -244L14153 -359Q14101 -389 14078 -432Q14056 -474 14056 -518Q14056 -612 14116 -663Q14175 -714 14268 -714Q14323 -714 14404 -704H14467L14454 -557H14444Q14444 -609 14406 -640Q14367 -672 14303 -672Q14225 -672 14190 -624Q14172 -601 14172 -572Q14172 -524 14242 -483L14433 -359Q14523 -307 14523 -206Q14523 -99 14450 -42Q14378 14 14258 14Q14190 14 14132 -2Q14075 -19 14048 -47Q14041 -66 14041 -93ZM14649 -93Q14649 -165 14680 -216H14689Q14688 -208 14688 -200Q14688 -131 14738 -80Q14787 -28 14873 -28Q14940 -28 14978 -60Q15015 -92 15015 -141Q15015 -200 14935 -244L14761 -359Q14709 -389 14686 -432Q14664 -474 14664 -518Q14664 -612 14724 -663Q14783 -714 14876 -714Q14931 -714 15012 -704H15075L15062 -557H15052Q15052 -609 15014 -640Q14975 -672 14911 -672Q14833 -672 14798 -624Q14780 -601 14780 -572Q14780 -524 14850 -483L15041 -359Q15131 -307 15131 -206Q15131 -99 15058 -42Q14986 14 14866 14Q14798 14 14740 -2Q14683 -19 14656 -47Q14649 -66 14649 -93ZM16053 -528Q16053 -481 16030 -444Q16006 -407 15969 -393Q16085 -387 16138 -302Q16165 -259 16165 -196Q16165 -133 16116 -81Q16068 -29 15993 -7Q15918 15 15835 15Q15628 15 15539 -95Q15482 -165 15482 -284Q15482 -304 15484 -324L15494 -325Q15501 -153 15617 -79V-628Q15616 -665 15584 -682Q15570 -690 15553 -690H15540V-700H15794Q15905 -700 15979 -656Q16053 -611 16053 -528ZM15795 -32Q15888 -32 15940 -81Q15993 -130 15993 -210Q15993 -260 15974 -294Q15956 -329 15926 -346Q15871 -379 15801 -379V-388Q15833 -388 15855 -411Q15893 -451 15893 -520Q15893 -589 15862 -622Q15832 -655 15767 -657V-33Q15781 -32 15795 -32ZM16946 -10H16955V0H16636V-10H16645Q16667 -10 16678 -24Q16688 -37 16688 -49Q16688 -61 16683 -73L16634 -196H16400L16348 -73Q16343 -60 16343 -48Q16343 -37 16354 -24Q16364 -10 16387 -10H16395V0H16181V-10H16190Q16213 -10 16236 -24Q16259 -38 16274 -66L16505 -589Q16552 -688 16555 -720H16564L16861 -68Q16876 -39 16899 -24Q16922 -10 16946 -10ZM16417 -238H16617L16520 -484ZM17375 -714Q17520 -714 17624 -660L17626 -488H17618Q17567 -672 17385 -672Q17267 -672 17198 -586Q17130 -501 17130 -353Q17130 -205 17196 -118Q17261 -31 17373 -28Q17489 -28 17550 -86Q17612 -146 17636 -292H17644L17654 -120Q17573 14 17380 14Q17187 13 17077 -84Q16967 -181 16967 -350Q16967 -519 17076 -616Q17185 -714 17375 -714ZM18172 -714Q18357 -714 18466 -616Q18575 -518 18575 -350Q18575 -182 18466 -84Q18357 14 18172 14Q17987 14 17878 -84Q17769 -182 17769 -350Q17769 -461 17818 -544Q17868 -626 17959 -670Q18050 -714 18172 -714ZM18411 -350Q18411 -448 18382 -521Q18353 -594 18299 -633Q18245 -672 18172 -672Q18062 -672 17998 -586Q17933 -499 17933 -350Q17933 -201 17998 -114Q18062 -28 18172 -28Q18282 -28 18346 -114Q18411 -201 18411 -350ZM19449 -690Q19424 -690 19406 -672Q19388 -655 19387 -630V-114Q19387 -47 19396 -1L19399 14H19390L18885 -467V-70Q18885 -45 18903 -28Q18921 -10 18946 -10H18965V0H18662V-10H18680Q18706 -10 18724 -28Q18742 -45 18742 -71V-590Q18742 -656 18733 -700L18731 -715H18740L19245 -234V-629Q19244 -655 19226 -672Q19208 -690 19183 -690H19165V-700H19468V-690Z' };
/**
 * The frame and the pixels of a picture of this size at this step of detail; has: { title, qr, key }, what it carries.
 * kb: the key's band, one row to begin with; pictureBlob makes it what the key turns out to need.
 */
function pictureFrame( size, detail, has ) {
	const z = PIC_SIZES.find( ( x ) => x.key === size ) || PIC_SIZES[ 0 ], steps = z.far ? PIC_FAR : PIC_DETAIL, across = steps[ Math.max( 0, Math.min( steps.length - 1, detail ) ) ];
	const W = Math.round( across * z.w / 1080 ), wide = z.px * z.w, high = z.px * z.h, foot = 2 * PIC_FOOT, head = has && has.title ? 2 * PIC_HEAD : 0;
	const kb = has && has.key ? PIC_KEY_ROW + PIC_KEY_PAD : 0;
	return { W, H: Math.round( W * ( high - foot - head - kb ) / wide ), T: PIC_WORDS, wide, high, foot, head, kb, show: z.w,
		title: !!( has && has.title ), qr: !!( has && has.qr ), key: !!( has && has.key ), up: z.up };
}
const PIC_STYLES = [ 'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity',
	'display', 'visibility', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline', 'letter-spacing', 'paint-order' ];
async function svgPicture( pic ) {
	const copy = svg.cloneNode( true ), from = svg.querySelectorAll( '*' ), to = copy.querySelectorAll( '*' );
	from.forEach( ( el, i ) => {
		const cs = getComputedStyle( el );
		to[ i ].setAttribute( 'style', PIC_STYLES.map( ( p ) => `${ p }:${ cs.getPropertyValue( p ) }` ).join( ';' ) );
		if ( el.matches( '.clod, .grit' ) ) {                        // a little to one side of their line, by the stylesheet (dug)
			to[ i ].style.transform = cs.transform;
		}
		to[ i ].removeAttribute( 'class' );
	} );
	await Promise.all( [ ...copy.querySelectorAll( 'image' ) ].map( async ( im ) => {
		const src = im.getAttribute( 'href' ) || im.getAttributeNS( 'http://www.w3.org/1999/xlink', 'href' );
		try {
			const blob = await ( await fetch( src, { mode: 'cors', credentials: 'omit' } ) ).blob();
			const data = await new Promise( ( done, fail ) => {
				const fr = new FileReader();
				fr.onload = () => done( fr.result );
				fr.onerror = fail;
				fr.readAsDataURL( blob );
			} );
			im.removeAttributeNS( 'http://www.w3.org/1999/xlink', 'href' );
			im.setAttribute( 'href', data );
		} catch ( e ) {
			im.remove();                                             // its site won't hand it to a page: the mark without its picture
		}
	} ) );
	copy.setAttribute( 'xmlns', 'http://www.w3.org/2000/svg' );
	copy.setAttribute( 'width', pic.W );
	copy.setAttribute( 'height', pic.H );
	copy.setAttribute( 'viewBox', `0 0 ${ pic.W } ${ pic.H }` );
	copy.removeAttribute( 'class' );
	copy.removeAttribute( 'style' );
	return new XMLSerializer().serializeToString( copy );
}
/**
 * Whether nothing drawn stands in each of these boxes of the frame ({ x, y, w, h } in its units): a corner the
 * picture's QR code can have. A line counts where it runs, not by the box round it, which a long arc makes most of
 * the frame; whatever is filled counts by its box.
 */
function picFree( boxes ) {
	const m = svg.getScreenCTM();
	if ( !m ) {
		return boxes.map( () => false );
	}
	const on = boxes.map( ( b ) => {
		const p = new DOMPoint( b.x, b.y ).matrixTransform( m ), q = new DOMPoint( b.x + b.w, b.y + b.h ).matrixTransform( m );
		return { l: p.x, t: p.y, r: q.x, b: q.y };
	} );
	const unseen = picUnseen();
	const shows = ( c, o ) => !!c && c !== 'none' && !/rgba\([^)]*,\s*0\)|transparent/.test( c ) && Number( o ) > 0.02;
	const hit = boxes.map( () => false );
	for ( const el of svg.querySelectorAll( 'text, circle, ellipse, image, rect, path, line, polyline, polygon' ) ) {
		if ( el.classList.contains( 'reach' ) ) {
			continue;                                                // a touch's box, not a mark
		}
		const r = el.getBoundingClientRect();
		const at = on.map( ( s, i ) => !hit[ i ] && ( r.width > 0 || r.height > 0 ) && r.right > s.l && r.left < s.r && r.bottom > s.t && r.top < s.b );
		if ( !at.some( Boolean ) || unseen( el ) ) {
			continue;
		}
		const cs = getComputedStyle( el ), tag = el.tagName.toLowerCase(), filled = tag === 'image' || shows( cs.fill, cs.fillOpacity );
		const stroked = shows( cs.stroke, cs.strokeOpacity ) && parseFloat( cs.strokeWidth ) > 0;
		if ( !filled && !stroked ) {
			continue;
		}
		let pts = null;
		if ( !filled && /^(path|line|polyline)$/.test( tag ) && el.getTotalLength && el.getScreenCTM() ) {
			const em = el.getScreenCTM(), len = el.getTotalLength(), n = Math.min( 600, Math.max( 2, Math.ceil( len / 10 ) ) );
			pts = [];
			for ( let i = 0; i <= n; i++ ) {
				pts.push( el.getPointAtLength( len * i / n ).matrixTransform( em ) );
			}
		}
		const half = pts ? parseFloat( cs.strokeWidth ) * m.a / 2 : 0;
		at.forEach( ( near, i ) => {
			const s = on[ i ];
			if ( near && ( !pts || pts.some( ( p ) => p.x > s.l - half && p.x < s.r + half && p.y > s.t - half && p.y < s.b + half ) ) ) {
				hit[ i ] = true;
			}
		} );
	}
	return hit.map( ( x ) => !x );
}
/** A test of whether a mark of the graph is out of sight: itself or what holds it hidden or all but clear (the svg's own fade while a picture is made aside). */
function picUnseen() {
	const gone = new WeakMap();
	const unseen = ( el ) => {
		if ( !el || el === svg ) {
			return false;
		}
		if ( !gone.has( el ) ) {
			const cs = getComputedStyle( el );
			gone.set( el, cs.display === 'none' || cs.visibility === 'hidden' || Number( cs.opacity ) < 0.05 || unseen( el.parentElement ) );
		}
		return gone.get( el );
	};
	return unseen;
}
/**
 * What the picture's key says: for each kind of thing the graph now draws in sight, its word and a mark for each
 * colour it is drawn in here, in the key's order; then PIC_KEY_NOTE. An entry is { say, marks }, a mark { ring,
 * stroke, width, dash, cap, fill } taken from the first line or ring of that colour (width and dash in the frame's
 * units); the note is { say, note }.
 */
function picKeyFound() {
	const unseen = picUnseen(), lines = new Map(), rings = new Map();
	for ( const el of svg.querySelectorAll( '.ln path:not(.hit)' ) ) {
		const c = el.classList, hue = c.contains( 'th' ) ? 'th' : [ 'pt', 'ps', 'ft', 'fs', 'pr', 'fr', 'pd', ON_IT, 't0' ].find( ( x ) => c.contains( x ) );
		// a lit gold line is its glow and an ink core: the glow says its kind. A glow is only taken where nothing plainer is
		if ( hue && ( !lines.has( hue ) || lines.get( hue ).classList.contains( 'glow' ) ) && !unseen( el ) && el.getTotalLength && el.getTotalLength() > 0 ) {
			lines.set( hue, el );
		}
	}
	for ( const el of svg.querySelectorAll( '.mu circle.ring:not(.rim):not(.frame)' ) ) {
		const g = el.closest( '.mu' ), t = [ 't2', 't1', 't0' ].find( ( x ) => g.classList.contains( x ) );
		const k = t + ( g.classList.contains( 'sh' ) ? ' sh' : '' );
		if ( t && !rings.has( k ) && !unseen( el ) ) {
			rings.set( k, el );
		}
	}
	const mark = ( el, ring ) => {
		const cs = getComputedStyle( el ), dash = cs.strokeDasharray && cs.strokeDasharray !== 'none' ? cs.strokeDasharray.split( /[\s,]+/ ).map( parseFloat ).filter( ( x ) => x >= 0 ) : [];
		return { ring, plait: !ring && el.classList.contains( ON_IT ), stroke: cs.stroke, width: parseFloat( cs.strokeWidth ) || 2, dash, cap: cs.strokeLinecap, fill: ring ? cs.fill : 'none' };
	};
	const kinds = ( list, found, ring ) => list.map( ( [ say, of ] ) => ( { say, marks: of.filter( ( x ) => found.has( x ) ).map( ( x ) => mark( found.get( x ), ring ) ) } ) )
		.filter( ( e ) => e.marks.length );
	const out = [ ...kinds( PIC_KEY_LINES, lines, false ), ...kinds( PIC_KEY_RINGS, rings, true ),
		...( lines.has( 'th' ) ? [ { say: PIC_KEY_BETWEEN, marks: [ mark( lines.get( 'th' ), false ) ] } ] : [] ) ];
	return out.length ? [ ...out, { say: PIC_KEY_NOTE, note: true } ] : [];
}
const PIC_KEY_ITALIC = () => 'italic ' + PIC_KEY_FONT + 'px Georgia, serif';
/** How wide an entry of the key is drawn (canvas pixels): its marks side by side, then its word; the note, italic, alone. */
function picKeyWide( cx, k ) {
	const font = cx.font;
	cx.font = k.note ? PIC_KEY_ITALIC() : font;
	const w = ( k.marks ? k.marks.length * PIC_KEY_SW + ( k.marks.length - 1 ) * PIC_KEY_MARKS + 14 : 0 ) + cx.measureText( k.say ).width;
	cx.font = font;
	return w;
}
/** The key's entries laid in rows no wider than room (canvas pixels), each { k, w }: the font must be set on cx. */
function picKeyRows( cx, keys, room ) {
	const rows = [];
	let x = 0;
	for ( const k of keys ) {
		const w = picKeyWide( cx, k );
		if ( !rows.length || ( rows[ rows.length - 1 ].length && x + PIC_KEY_GAP + w > room ) ) {
			rows.push( [] );
			x = -PIC_KEY_GAP;
		}
		rows[ rows.length - 1 ].push( { k, w } );
		x += PIC_KEY_GAP + w;
	}
	return rows;
}
/** The key, drawn in the band from top, its rows centred between left and right; u: canvas pixels to the frame's one. */
function pictureKey( cx, rows, top, left, right, u, ink ) {
	cx.save();
	cx.textBaseline = 'middle';
	cx.textAlign = 'left';
	rows.forEach( ( row, i ) => {
		const all = row.reduce( ( n, e ) => n + e.w, 0 ) + PIC_KEY_GAP * ( row.length - 1 ), y = top + PIC_KEY_PAD / 2 + ( i + 0.5 ) * PIC_KEY_ROW;
		let x = left + Math.max( 0, ( right - left - all ) / 2 );
		for ( const { k, w } of row ) {
			let at = x;
			for ( const m of k.marks || [] ) {
				cx.strokeStyle = m.stroke;
				cx.lineWidth = Math.max( 3, Math.min( 9, m.width * u ) );
				cx.setLineDash( m.dash.map( ( d ) => d * u ) );
				cx.lineCap = m.cap || 'round';
				cx.beginPath();
				if ( m.ring ) {
					cx.fillStyle = m.fill;
					cx.arc( at + PIC_KEY_SW / 2, y, 17, 0, 2 * Math.PI );
					if ( m.fill && m.fill !== 'none' ) {
						cx.fill();
					}
				} else if ( m.plait ) {
					cx.stroke( new Path2D( [ 1, -1 ].map( ( side ) => plait( { x: at + 4, y }, { x: at + PIC_KEY_SW - 4, y }, STRAIGHT, side, 1.6 ) ).join( '' ) ) );
				} else {
					cx.moveTo( at + 4, y );
					cx.lineTo( at + PIC_KEY_SW - 4, y );
				}
				cx.stroke();
				cx.setLineDash( [] );
				at += PIC_KEY_SW + PIC_KEY_MARKS;
			}
			cx.font = k.note ? PIC_KEY_ITALIC() : PIC_KEY_FONT + 'px Georgia, serif';
			cx.fillStyle = ink;
			cx.globalAlpha = k.note ? 0.7 : 0.85;
			cx.fillText( k.say, k.marks ? at - PIC_KEY_MARKS + 14 : x, y + 1 );
			cx.globalAlpha = 1;
			x += w + PIC_KEY_GAP;
		}
	} );
	cx.restore();
}
/** A box with round corners, as a canvas's path (roundRect itself is newer than some browsers still in use). */
function roundBox( cx, x, y, w, h, r ) {
	cx.beginPath();
	cx.moveTo( x + r, y );
	cx.arcTo( x + w, y, x + w, y + h, r );
	cx.arcTo( x + w, y + h, x, y + h, r );
	cx.arcTo( x, y + h, x, y, r );
	cx.arcTo( x, y, x + w, y, r );
	cx.closePath();
}
/** The Oracle's name across the top of a picture, "beta 3" after it as wherever it stands, and a rule under both. */
function pictureTitle( cx, pic, ink, soft, edge ) {
	const across = 0.74 * Math.min( pic.wide, 2160 ), k = across / ORACLE_MARK.w, cap = ORACLE_MARK.cap * k, label = 'BETA 3';
	cx.save();
	cx.font = '600 24px system-ui, -apple-system, "Segoe UI", sans-serif';
	if ( 'letterSpacing' in cx ) {
		cx.letterSpacing = '2px';
	}
	const bw = cx.measureText( label ).width + 30, bh = 40, gap = 26;
	const x0 = ( pic.wide - across - gap - bw ) / 2, base = 46 + cap, ry = base + 34, mid = pic.wide / 2, out = Math.min( 80, x0 );
	cx.strokeStyle = edge;
	cx.lineWidth = 2;
	roundBox( cx, x0 + across + gap, base - cap / 2 - bh / 2, bw, bh, bh / 2 );
	cx.stroke();
	cx.fillStyle = soft;
	cx.textAlign = 'center';
	cx.textBaseline = 'middle';
	cx.fillText( label, x0 + across + gap + bw / 2 + 1, base - cap / 2 + 1 );
	cx.fillStyle = ink;
	cx.globalAlpha = 0.55;
	cx.fillRect( out, ry, mid - out - 24, 3 );                       // a thick rule over a thin one, a lozenge where they part
	cx.fillRect( mid + 24, ry, mid - out - 24, 3 );
	cx.fillRect( out, ry + 8, mid - out - 24, 1 );
	cx.fillRect( mid + 24, ry + 8, mid - out - 24, 1 );
	cx.beginPath();
	cx.moveTo( mid, ry - 6 );
	cx.lineTo( mid + 14, ry + 4.5 );
	cx.lineTo( mid, ry + 15 );
	cx.lineTo( mid - 14, ry + 4.5 );
	cx.closePath();
	cx.fill();
	cx.globalAlpha = 1;
	cx.translate( x0, base );
	cx.scale( k, k );
	cx.fill( new Path2D( ORACLE_MARK.d ) );
	cx.restore();
}
/** The view as a PNG, in the frame `pic` (pictureFrame); turn: press the picture's own "↻ others" first. Returns { blob, more }: more, whether there are others to turn to. */
async function pictureBlob( pic, turn ) {
	if ( PIC || !view || view.walk || MINI ) {
		return null;
	}
	const paper = [ document.body, document.documentElement ].map( ( el ) => getComputedStyle( el ).backgroundColor )
		.find( ( c ) => c && !/rgba\(.*, 0\)|transparent/.test( c ) ) || '#fdfcf8';
	const ink = getComputedStyle( document.body ).color, wasUp = UP, others = () => document.querySelector( '#say h1 button.turn:not(.again), #more button.turn:not(.again)' );
	const wait = ( ms ) => new Promise( ( done ) => setTimeout( done, ms ) );
	PIC = pic;
	svg.style.opacity = '0';
	let blob = null, more = false, at = '', keys = [];               // at: where the code went, keys: what the key said, for whoever checks
	try {
		if ( turnable( view ) && pic.up !== undefined ) {
			UP = pic.up;                                             // down a tall picture, across a wide one
		}
		show( true, true );
		await wait( 900 );
		if ( turn && others() ) {
			others().click();                                        // the next of them, as this frame holds them
			await wait( 1700 );
		}
		more = !!others();
		// The QR code of the picture's own state (its turn of others, the way it runs): in the first corner where
		// nothing is drawn; and where every corner is taken, the graph is laid out again a band shorter, the
		// code under its right end.
		let code = null, mod = 0, side = 0, spot = null, band = 0, kb = pic.kb, keyRows = [];
		at = '';
		const edge = 28, said = viewUrl(), measure = document.createElement( 'canvas' ).getContext( '2d' );
		if ( pic.qr ) {
			code = K.qrCode( said, 'L' );
			mod = Math.max( 3, Math.floor( 2 * PIC_QR / ( code.size + 2 * PIC_QUIET ) ) );
			side = mod * ( code.size + 2 * PIC_QUIET );
		}
		// The key: what this picture draws, in as many rows as its words need beside a code that may stand low; the
		// graph laid out again where that is not the one row it was given (or none, where it draws nothing to key).
		const keyRoom = pic.wide - 80 - ( code ? side + 24 : 0 ), keyLay = () => {
			keys = picKeyFound();
			measure.font = PIC_KEY_FONT + 'px Georgia, serif';
			keyRows = picKeyRows( measure, keys, keyRoom );
		};
		if ( pic.key ) {
			keyLay();
			const want = keys.length ? keyRows.length * PIC_KEY_ROW + PIC_KEY_PAD : 0;
			if ( want !== kb ) {
				kb = want;
				PIC = Object.assign( {}, pic, { H: Math.round( pic.W * ( pic.high - pic.foot - pic.head - kb ) / pic.wide ) } );
				show( true, true );
				await wait( 900 );
				more = !!others();
				keyLay();
			}
		}
		if ( code ) {
			const low = pic.high - edge - side, top = pic.head + 12, far = pic.wide - edge - side, u = pic.W / pic.wide, pad = 10;
			const corners = [ { x: far, y: low, low: true }, { x: edge, y: low, low: true }, { x: far, y: top }, { x: edge, y: top } ];
			const free = picFree( corners.map( ( c ) => ( { x: ( c.x - pad ) * u, y: ( c.y - pad - pic.head ) * u, w: ( side + 2 * pad ) * u, h: ( side + 2 * pad ) * u } ) ) );
			spot = corners.find( ( c, i ) => free[ i ] ) || null;
			at = spot ? [ 'low right', 'low left', 'top right', 'top left' ][ corners.indexOf( spot ) ] : 'band';
			if ( !spot ) {
				band = Math.max( 0, side + edge - pic.foot - kb + 16 );
				PIC = Object.assign( {}, pic, { H: Math.round( PIC.H - band * u ) } );
				show( true, true );
				await wait( 900 );
				more = !!others();
				spot = corners[ 0 ];
				if ( pic.key ) {
					keyLay();
				}
			}
		}
		const text = await svgPicture( PIC ), img = new Image();
		const url = URL.createObjectURL( new Blob( [ text ], { type: 'image/svg+xml' } ) );
		await new Promise( ( done, fail ) => {
			img.onload = done;
			img.onerror = fail;
			img.src = url;
		} );
		const cv = document.createElement( 'canvas' ), cx = cv.getContext( '2d' );
		cv.width = pic.wide;
		cv.height = pic.high;
		cx.fillStyle = paper;
		cx.fillRect( 0, 0, cv.width, cv.height );
		cx.drawImage( img, 0, pic.head, cv.width, cv.height - pic.head - pic.foot - kb - band );
		URL.revokeObjectURL( url );
		if ( pic.title ) {
			const probe = h( 'i', { style: 'color: var( --ink2 ); border: 0 solid var( --axis )' } );
			document.body.appendChild( probe );
			const cs = getComputedStyle( probe ), soft = cs.color, line = cs.borderTopColor;
			probe.remove();
			pictureTitle( cx, pic, ink, soft, line );
		}
		if ( code ) {
			cx.fillStyle = '#fff';                                   // dark on light whatever the paper: what a phone's camera reads
			roundBox( cx, spot.x, spot.y, side, side, 2 * mod );
			cx.fill();
			cx.fillStyle = '#000';
			code.rows.forEach( ( row, y ) => row.forEach( ( on, x ) => {
				if ( on ) {
					cx.fillRect( spot.x + ( x + PIC_QUIET ) * mod, spot.y + ( y + PIC_QUIET ) * mod, mod, mod );
				}
			} ) );
		}
		// Under it: the Oracle's name where it isn't across the top, and the address, clear of a code in a low corner.
		const left = ( code && spot.low && spot.x < cv.width / 2 ? spot.x + side + 24 : 40 ), right = ( code && spot.low && spot.x > cv.width / 2 ? spot.x - 24 : cv.width - 40 );
		if ( keyRows.length && kb ) {
			pictureKey( cx, keyRows, cv.height - pic.foot - kb, left, right, pic.wide / pic.W, ink );
		}
		cx.fillStyle = ink;
		cx.globalAlpha = 0.7;
		cx.font = '30px Georgia, serif';
		cx.textBaseline = 'middle';
		if ( !pic.title ) {
			cx.fillText( 'The Oracle of Bluegrass Bacon', left, cv.height - pic.foot / 2 - 4 );
		}
		cx.textAlign = 'right';
		cx.fillText( said.replace( /^https?:\/\//, '' ), right, cv.height - pic.foot / 2 - 4, right - left - ( pic.title ? 0 : 480 ) );
		blob = await new Promise( ( done ) => cv.toBlob( done, 'image/png' ) );
	} finally {
		PIC = null;
		UP = wasUp;
		show( true, true );
		svg.style.opacity = '';
	}
	return { blob, more, at, key: keys.map( ( k ) => k.say ) };
}

/*
 * The picture's panel. picAsk: the size and step asked for, kept from one opening to the next; it starts at
 * Instagram's portrait for a way between pickers and a square for a graph drawn round its middle. One picture is
 * drawn at a time: a control pressed while one is being drawn asks for another when it is done.
 */
const picAsk = { size: null, detail: 1, title: true, qr: true, key: false };
let picGot = null, picBusy = false, picAgain = false;
function picClose() {
	const el = $( 'picbox' );
	if ( el && !el.hidden ) {
		el.hidden = true;
		el.replaceChildren();
		if ( picGot ) {
			URL.revokeObjectURL( picGot.url );
			picGot = null;
		}
	}
}
async function picDraw( turn ) {
	const el = $( 'picbox' );
	if ( picBusy ) {
		picAgain = true;
		return;
	}
	picBusy = true;
	el.classList.add( 'busy' );
	try {
		const pic = pictureFrame( picAsk.size, picAsk.detail, picAsk ), got = await pictureBlob( pic, turn );
		if ( got && got.blob && !el.hidden ) {
			if ( picGot ) {
				URL.revokeObjectURL( picGot.url );
			}
			picGot = { blob: got.blob, url: URL.createObjectURL( got.blob ), name: pictureName( view ) };
			const img = el.querySelector( 'img.pic' );
			img.src = picGot.url;
			img.hidden = false;
			el.querySelector( '.pic-view' ).style.setProperty( '--full', pic.show + 'px' );
			el.querySelector( '.pic-px' ).textContent = `${ pic.wide } × ${ pic.high } pixels`;
			el.dataset.code = got.at;
			el.dataset.key = got.key.join( ' | ' );
			el.querySelector( '.pic-turn' ).disabled = !got.more;
			el.querySelector( '.pic-save' ).disabled = false;
		}
	} catch ( e ) {
		console.error( 'picture', e );
	} finally {
		picBusy = false;
		el.classList.remove( 'busy' );
		if ( picAgain && !el.hidden ) {
			picAgain = false;
			picDraw();
		}
	}
}
function picOpen() {
	const el = $( 'picbox' );
	if ( !el || !view || view.walk || MINI ) {
		return;
	}
	optsOpen( false );
	picAsk.size = picAsk.size || ( turnable( view ) ? 'portrait' : 'square' );
	const sizes = h( 'div', { class: 'pic-sizes', role: 'group', 'aria-label': 'Size' }, ...PIC_SIZES.map( ( z ) => h( 'button', { type: 'button',
		'aria-pressed': String( z.key === picAsk.size ), title: `${ z.px * z.w } × ${ z.px * z.h } pixels` + ( z.far ? ', with room for more pickers' : '' ), onclick: ( ev ) => {
			picAsk.size = z.key;
			sizes.querySelectorAll( 'button' ).forEach( ( b ) => b.setAttribute( 'aria-pressed', String( b === ev.currentTarget ) ) );
			picDraw();
		} }, z.name, h( 'small', null, ` ${ z.w }×${ z.h }` ) ) ) );
	const range = h( 'input', { type: 'range', min: '0', max: String( PIC_DETAIL.length - 1 ), step: '1', value: String( picAsk.detail ), 'aria-label': 'How much the picture takes in' } );
	range.addEventListener( 'change', () => {
		picAsk.detail = Number( range.value );
		picDraw();
	} );
	const tick = ( key, says, title ) => {
		const box = h( 'input', { type: 'checkbox' } );
		box.checked = picAsk[ key ];
		box.addEventListener( 'change', () => {
			picAsk[ key ] = box.checked;
			picDraw();
		} );
		return h( 'label', { title }, box, says );
	};
	// The picture as it will be saved, as big as the panel has room for; a press on it shows it at its full size, the
	// place pressed kept under the finger, and another press fits it again.
	const shown = h( 'img', { class: 'pic', alt: 'The picture as it will be saved', title: 'Press to see it at its full size', hidden: '' } );
	const look = h( 'div', { class: 'pic-view' }, shown, h( 'span', { class: 'pic-wait' }, 'drawing…' ) );
	shown.addEventListener( 'click', ( ev ) => {
		const r = shown.getBoundingClientRect(), v = look.getBoundingClientRect(), fx = ( ev.clientX - r.left ) / Math.max( 1, r.width ), fy = ( ev.clientY - r.top ) / Math.max( 1, r.height );
		const big = look.classList.toggle( 'zoom' );
		shown.title = big ? 'Press to fit it in the panel' : 'Press to see it at its full size';
		if ( big ) {
			const now = shown.getBoundingClientRect();
			look.scrollLeft = fx * now.width - ( ev.clientX - v.left );
			look.scrollTop = fy * now.height - ( ev.clientY - v.top );
		}
	} );
	const box = h( 'div', { class: 'pic-box' },
		look,
		h( 'div', { class: 'pic-side' },
		h( 'b', { class: 'pic-name' }, 'A picture of this graph' ),
		sizes,
		h( 'label', { class: 'pic-detail' }, h( 'span', null, 'bigger words' ), range, h( 'span', null, 'more pickers' ) ),
		h( 'div', { class: 'pic-has' },
			tick( 'title', 'the Oracle\u2019s name across the top', 'The Oracle of Bluegrass Bacon, across the top of the picture' ),
			tick( 'qr', 'QR code', 'A QR code of this graph as the picture shows it, in a corner where nothing is drawn: scan it to open the graph' ),
			tick( 'key', 'key', 'A few words on what each kind of line or ring in the picture means, along its foot' ) ),
		h( 'div', { class: 'pic-do' },
			h( 'button', { type: 'button', class: 'turn pic-turn', disabled: '', title: 'The next of those who had no room in this picture', onclick: () => picDraw( true ) }, '↻ others' ),
			h( 'span', { class: 'pic-px' }, '' ),
			h( 'button', { type: 'button', class: 'pic-save', disabled: '', onclick: () => {
				if ( picGot ) {
					const a = h( 'a', { href: picGot.url, download: picGot.name } );
					document.body.appendChild( a );
					a.click();
					a.remove();
				}
			} }, 'save' ) ) ),
		h( 'button', { type: 'button', class: 'x', 'aria-label': 'Close', title: 'Close', onclick: picClose }, '\u00d7' ) );
	el.replaceChildren( box );
	el.onclick = ( ev ) => {
		if ( ev.target === el ) {
			picClose();                                              // a press outside the box
		}
	};
	el.hidden = false;
	box.querySelector( '.x' ).focus( { preventScroll: true } );
	picDraw();
}
/** A picture's file name, from who the view is of. */
function pictureName( v ) {
	const who = [ v.a, v.b ].filter( ( id ) => id !== undefined && id !== null && G.people[ id ] ).map( ( id ) => G.people[ id ].name );
	return 'bacon-' + ( who.join( '-and-' ) || 'graph' ).toLowerCase().replace( /[^a-z0-9]+/g, '-' ).replace( /^-|-$/g, '' ) + '.png';
}
if ( $( 'shot' ) ) {
	$( 'shot' ).addEventListener( 'click', picOpen );
	document.addEventListener( 'keydown', ( e ) => {
		if ( e.key === 'Escape' && $( 'picbox' ) && !$( 'picbox' ).hidden ) {
			picClose();
		}
	} );
}

function optsOpen( on ) {
	if ( $( 'opts' ) ) {
		$( 'opts' ).hidden = !on;
		$( 'optbtn' ).setAttribute( 'aria-expanded', String( on ) );
	}
}
function optsSay() {
	if ( !$( 'opts' ) ) {
		return;
	}
	const off = ( el, is, why ) => {
		el.classList.toggle( 'off', is );
		el.querySelector( 'input, select' ).disabled = is;
		if ( !el.dataset.title ) {
			el.dataset.title = el.title;
		}
		el.title = is ? why : el.dataset.title;
	};
	off( $( 'lens' ), false, '' );      // its pressed records are Full Releases, in sight either way (19 Dec 2026)
	off( $( 'turn' ), !turnable( view ), 'For a graph of two pickers, or of a more complex relationship' );
	if ( $( 'longer' ) ) {
		off( $( 'longer' ), !pairView( view ), 'For a graph of two pickers' );
	}
	if ( $( 'hops' ) ) {
		off( $( 'hops' ), !( pairView( view ) || ( view && view.x ) ), 'For a graph of two pickers, or of a more complex relationship' );
	}
	$( 'optbtn' ).classList.toggle( 'set', ASKED || !!K.lens() || ( UP && turnable( view ) ) || ( pairView( view ) && LONGER !== null ) ||
		( ( pairView( view ) || ( view && view.x ) ) && !HOPS ) );
}
if ( $( 'optbtn' ) ) {
	$( 'optbtn' ).addEventListener( 'click', ( e ) => {
		e.stopPropagation();
		keyed( false );
		optsOpen( $( 'opts' ).hidden );
	} );
	document.addEventListener( 'click', ( e ) => {
		if ( !$( 'opts' ).hidden && !e.target.closest( '#opts' ) ) {
			optsOpen( false );
		}
	} );
	document.addEventListener( 'keydown', ( e ) => {
		if ( e.key === 'Escape' && !$( 'opts' ).hidden ) {
			optsOpen( false );
			$( 'optbtn' ).focus();
		}
	} );
}

// "top to bottom": only where the view is a relationship; turning it lays the view out again where the reader is.
function turnBox() {
	const box = $( 'turn' );
	if ( box ) {
		box.querySelector( 'input' ).checked = UP;
	}
	knobBoxes();
	optsSay();
}
if ( $( 'turn' ) ) {
	$( 'turn' ).querySelector( 'input' ).addEventListener( 'change', ( e ) => {
		UP = e.target.checked;
		try {
			window.localStorage.setItem( UP_KEY, UP ? '1' : '0' );
		} catch ( err ) {
			// a browser that keeps nothing still turns it, for this visit
		}
		if ( view && turnable( view ) ) {
			sel = { picker: null };
			show( false, true );
			stamp( false );                                          // the same step, its address saying how it is drawn now
		}
		optsSay();
	} );
}

// The density knob: a picker's view laid out again, with as many named round it as it now asks.
if ( $( 'dense' ) ) {
	const range = $( 'dense' ).querySelector( 'input' );
	range.value = String( NAMED_DENSITY );
	range.addEventListener( 'input', ( e ) => {
		NAMED_DENSITY = Number( e.target.value );
		try {
			window.localStorage.setItem( DENSE_KEY, String( NAMED_DENSITY ) );
		} catch ( err ) {
			// a browser that keeps nothing still draws it so, for this visit
		}
		if ( view ) {
			sel = { picker: null };
			show( false, true );
		}
	} );
}

// The two knobs of what is between two pickers (LONGER, HOPS): each lays the view out again where the reader is, and
// the same step's address says how it is drawn now, as with top to bottom.
function knobBoxes() {
	const pick = $( 'longer' ) && $( 'longer' ).querySelector( 'select' ), box = $( 'hops' ) && $( 'hops' ).querySelector( 'input' );
	if ( pick ) {
		pick.value = LONGER === null ? '' : String( LONGER );
	}
	if ( box ) {
		box.checked = HOPS;
	}
}
function knobTurned( key, value ) {
	try {
		window.localStorage.setItem( key, value );
	} catch ( err ) {
		// a browser that keeps nothing still draws it so, for this visit
	}
	if ( view && turnable( view ) ) {
		sel = { picker: null };
		show( false, true );
		stamp( false );
	}
	optsSay();
}
if ( $( 'longer' ) ) {
	$( 'longer' ).querySelector( 'select' ).addEventListener( 'change', ( e ) => {
		LONGER = /^[012]$/.test( e.target.value ) ? Number( e.target.value ) : null;
		knobTurned( LONGER_KEY, LONGER === null ? 'as it comes' : String( LONGER ) );
	} );
}
if ( $( 'hops' ) ) {
	$( 'hops' ).querySelector( 'input' ).addEventListener( 'change', ( e ) => {
		HOPS = e.target.checked;
		knobTurned( HOPS_KEY, HOPS ? '1' : '0' );
	} );
}

// The lens box (K.LENSES): a step of its own, so Back turns it off again, and the address says it.
function lensBox() {
	const box = $( 'lens' ) && $( 'lens' ).querySelector( 'input' );
	if ( box ) {
		box.checked = K.lens() === 'fw';
	}
	optsSay();
}
if ( $( 'lens' ) ) {
	$( 'lens' ).querySelector( 'input' ).addEventListener( 'change', ( e ) => {
		if ( !view ) {
			return;
		}
		const on = e.target.checked ? 'fw' : null;
		K.lens( on );
		go( Object.assign( {}, view, { lens: on } ) );
	} );
}

let offered = [];                // everything the boxes can find, as K.catalogue lists it
let finder = new Map();          // everything the boxes can find, by its name in small letters (K.catalogue)
let plainly = new Map();         // the same, by its name without accents too (K.foldedNames): "Bela Fleck" is Béla Fleck

/** What a name typed in a box is, from K.catalogue: as spelled, in any case; else as typed without accents. */
function lookup( text ) {
	const t = String( text || '' ).trim();
	return finder.get( t.toLowerCase() ) || plainly.get( K.folded( t ) ) || null;
}

/** What a box holds: a picker, a song's cut, a show, a record, a track; or nothing the graph knows. */
function found( box ) {
	const text = $( box ).value.trim(), mine = PICKED.get( box );
	if ( mine && mine.text === text ) {
		return mine.view || mine;                                    // picked from the list under the box: that one, whatever else has its name
	}
	const hit = lookup( text );
	return hit ? hit.view : null;
}

/*
 * What is typed in the two boxes, looked for as Rabbithole's own search box looks for it (Justin, #connectome, 28 Dec
 * 2026, 12:57Z: "'sam bush telluride' still not working for me"): the bar's search answers by the whole of a thing, its
 * name, its day, its place and who is on it, and these two knew a thing by its whole name alone. There is one way of
 * finding, the shell's: a box says what was typed ({ connectome: true, seek, id }), the shell answers with what its
 * own box would ({ rabbithole: 'found' }; Rabbithole's wiki/search.js answerGraph), and it is listed under the box.
 * Until a shell has answered, and where there is none (the graph alone), the browser's own list stands (#names).
 *
 * One listed is picked by a press, or by the arrows and Enter; it fills the box, and "go" goes. Words nobody picked
 * from go to the first thing listed, as Enter in the bar does; but where nothing has every word, the list is what
 * is closest, and one of those is for the reader to pick.
 */
const PICKED = new Map();        // by box: what was picked from its list, { text, view } or { text, tell }
const SOUGHT = { heard: false, deaf: false, id: 0, waits: new Map(), box: null, rows: [], at: -1, el: null };

function seekShell( text ) {
	return new Promise( ( done ) => {
		if ( !SHELL ) {
			done( null );
			return;
		}
		const id = ++SOUGHT.id;
		tell( { seek: text, id } );
		if ( SOUGHT.deaf ) {
			done( null );
			return;
		}
		SOUGHT.waits.set( id, done );
		setTimeout( () => {
			if ( SOUGHT.waits.delete( id ) ) {
				SOUGHT.deaf = !SOUGHT.heard;                         // a shell from before it could: not waited for again, unless it does answer
				done( null );
			}
		}, SOUGHT.heard ? 8000 : 4000 );
	} );
}
function soughtHeard( d ) {
	if ( !SOUGHT.heard ) {
		SOUGHT.heard = true;
		SOUGHT.deaf = false;
		[ 'pa', 'pb' ].forEach( ( id ) => $( id ).removeAttribute( 'list' ) );
	}
	const done = SOUGHT.waits.get( d.id );
	if ( done && SOUGHT.waits.delete( d.id ) ) {
		done( d );
	}
}
/** What an answer comes to here: each row that opens a graph or plays, the bands and the stones' holders after the pickers. */
function soughtRows( got, text, box ) {
	const rows = ( Array.isArray( got.rows ) ? got.rows : [] ).map( ( r ) => {
		const to = K.soughtView( G, r );
		return to && { kind: r.kind, text: r.title, miss: r.miss || [], ...to,
			line: [ r.by, r.date, r.place, r.with && 'with ' + r.with.join( ', ' ), to.tell && 'plays, no graph' ].filter( Boolean ).join( ' · ' ) };
	} ).filter( Boolean );
	const also = K.offeredBesides( G, offered, text ).map( ( x ) => ( { kind: x.view.band ? 'band' : 'holder', text: x.label.replace( / · band$/, '' ), miss: [],
		view: x.view, line: x.view.band ? '' : 'holds a set stone' } ) );
	const after = got.closest ? 0 : rows.filter( ( r ) => r.kind === 'picker' ).length;
	// the second box is the far end of a path: a picker, or a band
	return [ ...rows.slice( 0, after ), ...also, ...rows.slice( after ) ].filter( ( r ) => box !== 'pb' || endOf( r.view ) );
}
function soughtShut() {
	SOUGHT.rows = [];
	SOUGHT.at = -1;
	if ( SOUGHT.el ) {
		SOUGHT.el.hidden = true;
	}
	if ( SOUGHT.box ) {
		$( SOUGHT.box ).setAttribute( 'aria-expanded', 'false' );
		$( SOUGHT.box ).removeAttribute( 'aria-activedescendant' );
	}
	SOUGHT.box = null;
}
function soughtMark( at ) {
	SOUGHT.at = at;
	[ ...SOUGHT.el.querySelectorAll( '[role="option"]' ) ].forEach( ( el, i ) => {
		el.setAttribute( 'aria-selected', String( i === at ) );
		if ( i === at ) {
			el.scrollIntoView( { block: 'nearest' } );
		}
	} );
	if ( at >= 0 ) {
		$( SOUGHT.box ).setAttribute( 'aria-activedescendant', 'sought-' + at );
	} else {
		$( SOUGHT.box ).removeAttribute( 'aria-activedescendant' );
	}
}
function soughtPick( box, row ) {
	$( box ).value = row.text;
	PICKED.set( box, row.view ? { text: row.text, view: row.view } : { text: row.text, tell: row.tell } );
	$( 'oracle' ).querySelector( '.note' ).textContent = '';
	soughtShut();
}
function soughtShow( box, got, text ) {
	const form = $( 'oracle' ).querySelector( '.find' ), input = $( box ), rows = soughtRows( got, text, box );
	if ( !SOUGHT.el ) {
		SOUGHT.el = h( 'div', { id: 'sought', role: 'listbox', 'aria-label': 'What answers to that', hidden: '',
			// a press on one of them leaves the box its focus, so the list is not put away under the press
			onmousedown: ( e ) => e.target.closest( '[role="option"]' ) && e.preventDefault() } );
		form.append( SOUGHT.el );
	}
	if ( SOUGHT.box && SOUGHT.box !== box ) {
		soughtShut();
	}
	Object.assign( SOUGHT, { box, rows, at: -1 } );
	const read = ( got.read || [] ).map( ( [ typedWord, known ] ) => `“${ typedWord }” read as “${ known }”` ).join( ', ' );
	SOUGHT.el.replaceChildren(
		...[ read, got.closest && rows.length ? 'Nothing has every word. The closest:' : '', rows.length ? '' : 'Nothing by that name in the bacon graphs.' ]
			.filter( Boolean ).map( ( t ) => h( 'p', null, t ) ),
		...rows.map( ( r, i ) => h( 'div', { id: 'sought-' + i, role: 'option', 'aria-selected': 'false', onclick: () => {
			soughtPick( box, r );
			input.focus();
			soughtShut();
		} }, h( 'span', { class: 'kind' }, r.kind ), h( 'span', { class: 'what' }, h( 'b', null, r.text ), r.line && h( 'span', null, r.line ),
			r.miss.length ? h( 'span', { class: 'miss' }, 'without ' + r.miss.join( ', ' ) ) : null ) ) ) );
	SOUGHT.el.scrollTop = 0;
	SOUGHT.el.hidden = false;
	// under its box, as wide as it needs, and no further right than the two boxes go
	SOUGHT.el.style.top = input.offsetTop + input.offsetHeight + 4 + 'px';
	SOUGHT.el.style.left = Math.max( 0, Math.min( input.offsetLeft, form.clientWidth - SOUGHT.el.offsetWidth ) ) + 'px';
	input.setAttribute( 'aria-expanded', 'true' );
	return rows;
}
async function soughtTyped( box ) {
	const text = $( box ).value.trim();
	const got = await seekShell( text );
	if ( !got || $( box ).value.trim() !== text || document.activeElement !== $( box ) || ( PICKED.get( box ) || {} ).text === text ) {
		return;                                                      // more was typed since, or the reader is elsewhere: this answer is of nothing now
	}
	if ( text && G ) {
		soughtShow( box, got, text );
	} else {
		soughtShut();
	}
}
if ( SHELL ) {
	[ 'pa', 'pb' ].forEach( ( id ) => {
		const input = $( id );
		input.setAttribute( 'role', 'combobox' );
		input.setAttribute( 'aria-autocomplete', 'list' );
		input.setAttribute( 'aria-controls', 'sought' );
		input.setAttribute( 'aria-expanded', 'false' );
		input.addEventListener( 'focus', () => !SOUGHT.heard && seekShell( '' ) );   // the shell reads its songs before the first word, not on it
		input.addEventListener( 'input', () => {
			PICKED.delete( id );
			$( 'oracle' ).querySelector( '.note' ).textContent = '';
			soughtTyped( id );
		} );
		input.addEventListener( 'blur', () => SOUGHT.box === id && soughtShut() );
		input.addEventListener( 'keydown', ( e ) => {
			if ( SOUGHT.box !== id || e.isComposing ) {
				return;
			}
			const most = SOUGHT.rows.length;
			if ( ( e.key === 'ArrowDown' || e.key === 'ArrowUp' ) && most ) {
				e.preventDefault();
				// past either end is the box itself, with nothing marked
				soughtMark( ( SOUGHT.at + 1 + ( e.key === 'ArrowDown' ? 1 : most ) ) % ( most + 1 ) - 1 );
			} else if ( e.key === 'Enter' && SOUGHT.at >= 0 ) {
				e.preventDefault();
				soughtPick( id, SOUGHT.rows[ SOUGHT.at ] );
			} else if ( e.key === 'Escape' ) {
				e.preventDefault();
				e.stopPropagation();                                 // the list is what it puts away, not what is under it
				soughtShut();
			}
		} );
	} );
}
/**
 * Before "go": a box holding words that are no thing's whole name takes the first thing they find, as Enter in the bar
 * does. False where the reader has still to pick: nothing has every word, and the closest are listed.
 */
async function soughtSettle( note ) {
	for ( const box of [ 'pa', 'pb' ] ) {
		const text = $( box ).value.trim();
		if ( !text || found( box ) ) {
			continue;
		}
		const got = await seekShell( text );
		if ( $( box ).value.trim() !== text ) {
			return false;
		}
		const rows = got ? soughtRows( got, text, box ) : [];
		if ( rows.length && got.closest ) {
			$( box ).focus();
			soughtShow( box, got, text );
			note.textContent = `Nothing has every word of “${ text.slice( 0, 80 ) }”. Pick the one you meant.`;
			return false;
		}
		if ( rows.length ) {
			soughtPick( box, rows[ 0 ] );
		}
	}
	return true;
}

/**
 * Who one end of a way stands for (bandWay): a picker, themselves; a band, everyone its page names, and its
 * name. null for anything else: a song, a show, a record, the holder of a set stone who picks nowhere.
 */
function endOf( hit ) {
	if ( hit && hit.a !== undefined && hit.b === undefined && hit.pg === undefined ) {
		return { ids: [ hit.a ], band: '' };
	}
	const bd = hit && hit.band && hit.pg !== undefined ? K.bandPage( G, hit.pg ) : null;
	return bd ? { ids: K.bandMembers( G, bd ).map( ( mb ) => mb.id ), band: bd.name } : null;
}
/** A band's end by a name an address gives: its page's name, or one it is billed as (K.bandPage). */
function bandEnd( name ) {
	return name ? endOf( { pg: ( K.bandPage( G, name ) || {} ).name, band: true } ) : null;
}
/**
 * The way between two ends, a band at one of them or both (Justin, #connectome, 20 Dec 2026, 23:20Z: "I'd also like to
 * be able to connect a group vector, such as a band, to another node"): the band whole (K.bandWays, bandWayScene). null
 * where neither the band nor any of its members has a way to the other end.
 */
function bandWay( ex, ey ) {
	const x = ex.band ? ex : ey, y = ex.band ? ey : ex, bd = K.bandPage( G, x.band );
	const got = K.bandWays( G, bd, y.band ? { band: K.bandPage( G, y.band ) } : { id: y.ids[ 0 ] } );
	if ( !got.ways.length ) {
		return null;
	}
	// a band's end, for the view's own sake, by one of its members who is not the other end (the address names the band)
	const one = ( e, not ) => ( e.band ? e.ids.find( ( id ) => id !== not ) : e.ids[ 0 ] );
	const a = one( ex, ey.band ? -1 : ey.ids[ 0 ] ), b = one( ey, a );
	return a !== undefined && b !== undefined ? { a, b, bands: [ ex.band, ey.band ] } : null;
}

/**
 * The two boxes, on the front page (Justin, #connectome, 21 Nov 2026, 01:56Z: "Let's get rid of the two text inputs
 * to find pickers at the top. Instead, under "explore", above the four pickers, let's have those boxes, but change
 * their default help text to "start with" and "find a path to (optional)""). They are filled in and then sent
 * (Enter, or "go"): a box that went as soon as it was filled would leave before the second, which is optional, could
 * be. A song, a show or a record has the view to itself; two pickers are shown together; one picker alone.
 */
async function typed( ev ) {
	ev.preventDefault();
	const note = $( 'oracle' ).querySelector( '.note' );
	if ( !G || !await soughtSettle( note ) ) {
		return;
	}
	soughtShut();
	const said = [ 'pa', 'pb' ].map( ( id ) => $( id ).value.trim() );
	const x = found( 'pa' ), y = found( 'pb' ), lost = said.find( ( t, i ) => t && !( i ? y : x ) );
	if ( lost !== undefined ) {
		note.textContent = `The connectome doesn't know “${ lost.slice( 0, 80 ) }” yet.`;
		return;
	}
	if ( !x && !y ) {
		note.textContent = 'Name a picker, a song, a show or a record to start with.';
		return;
	}
	const plays = [ x, y ].find( ( v ) => v && v.tell );
	if ( plays ) {                                                   // a tape with one picker named: no graph to open, and it plays
		note.textContent = `“${ plays.text.slice( 0, 80 ) }” names one picker, so it has no graph. Playing it.`;
		tell( plays.tell );
		return;
	}
	const one = x || y, other = x && y && y !== x ? y : null;
	let next = one.a === undefined ? one : ( other && other.a !== undefined && other.a !== one.a ? { a: one.a, b: other.a } : { a: one.a } );
	const ex = endOf( x ), ey = endOf( y );
	if ( ex && ey && ( ex.band || ey.band ) && ex.band !== ey.band ) {
		next = bandWay( ex, ey );
		if ( !next ) {
			note.textContent = `The connectome knows no way from ${ ex.band || first( ex.ids[ 0 ] ) } to ${ ey.band || first( ey.ids[ 0 ] ) } yet.`;
			return;
		}
	}
	note.textContent = '';
	fromOracle = true;
	document.body.classList.remove( 'challenge' );
	trail.length = 0;
	go( next );
}
$( 'oracle' ).querySelector( '.find' ).addEventListener( 'submit', typed );

/*
 * "or examine a more complex relationship" (Justin, #connectome, 3 Dec 2026, 04:20Z), right under the two boxes: any
 * number of relationships, each three boxes: a start, who the way goes by, and an end, which is optional as the
 * second box above is. Sent together, they are one view (complexScene). One relationship with nobody in its
 * middle is what the two boxes give, and goes where they go.
 */
function tripleRow( vals ) {
	const list = $( 'triples' ).querySelector( 'ol' );
	const box = ( says, hint, val ) => h( 'label', null, h( 'span', { class: 'vh' }, says ),
		h( 'input', { list: 'names', autocomplete: 'off', spellcheck: 'false', placeholder: hint, value: val || '', onfocus: ( e ) => e.target.select() } ) );
	const li = h( 'li', null, box( 'A picker to start with', 'start with', vals && vals[ 0 ] ), box( 'A picker the way goes by', 'by way of', vals && vals[ 1 ] ),
		box( 'Another picker, to find a path to (optional)', 'find a path to (optional)', vals && vals[ 2 ] ),
		// every row has its ×, so the rows line up; the only row's is not shown (connectome.css)
		h( 'button', { type: 'button', class: 'x', title: 'Take this relationship away', 'aria-label': 'Take this relationship away', onclick: () => li.remove() }, '×' ) );
	list.append( li );
	return li;
}
function complexTurn() {
	const form = $( 'triples' ), find = $( 'oracle' ).querySelector( '.find' ), button = $( 'oracle' ).querySelector( '.complex' );
	const open = form.dataset.open !== '1';
	form.dataset.open = open ? '1' : '0';
	form.hidden = !open;
	find.hidden = open;
	button.setAttribute( 'aria-expanded', String( open ) );
	button.textContent = open ? 'or just name one or two' : 'or examine a more complex relationship';
	$( 'oracle' ).querySelector( '.note' ).textContent = '';
	if ( open ) {
		if ( !form.querySelector( 'li' ) ) {
			tripleRow( [ $( 'pa' ).value, '', $( 'pb' ).value ] );   // what the two boxes held comes along
		}
		const empty = [ ...form.querySelectorAll( 'input' ) ].find( ( i ) => !i.value );
		( empty || form.querySelector( 'input' ) ).focus();
	}
}
function typedMore( ev ) {
	ev.preventDefault();
	const note = $( 'oracle' ).querySelector( '.note' ), x = [];
	if ( !G ) {
		return;
	}
	for ( const li of $( 'triples' ).querySelectorAll( 'li' ) ) {
		const said = [ ...li.querySelectorAll( 'input' ) ].map( ( i ) => i.value.trim() );
		if ( !said.some( Boolean ) ) {
			continue;                                                // a row left empty asks nothing
		}
		const got = said.map( ( t ) => ( t ? lookup( t ) : null ) );
		const lost = said.find( ( t, i ) => t && !got[ i ] ), other = said.find( ( t, i ) => t && got[ i ] && got[ i ].view.a === undefined );
		if ( lost !== undefined || other !== undefined ) {
			note.textContent = lost !== undefined ? `The connectome doesn't know “${ lost.slice( 0, 80 ) }” yet.` :
				`“${ other.slice( 0, 80 ) }” isn't a picker: a more complex relationship is between pickers.`;
			return;
		}
		const ids = got.map( ( hit ) => ( hit ? hit.view.a : null ) );
		// a row with no start starts with whoever it does name
		const t = xTidy( ids[ 0 ] !== null ? ids : ( ids[ 1 ] !== null ? [ ids[ 1 ], null, ids[ 2 ] ] : [ ids[ 2 ], null, null ] ) );
		const way = K.byWay( G, t[ 0 ], t[ 1 ], t[ 2 ] );
		if ( !way.chain ) {
			note.textContent = `The connectome knows no way from ${ first( way.lost[ 0 ] ) } to ${ first( way.lost[ 1 ] ) } yet.`;
			return;
		}
		x.push( t );
	}
	if ( !x.length ) {
		note.textContent = 'Name a picker to start with.';
		return;
	}
	note.textContent = '';
	fromOracle = true;
	document.body.classList.remove( 'challenge' );
	trail.length = 0;
	const [ a, via, b ] = x[ 0 ];
	go( x.length > 1 || via !== null ? { a, x } : ( b !== null ? { a, b } : { a } ) );
}
$( 'triples' ).addEventListener( 'submit', typedMore );
$( 'triples' ).querySelector( '.another' ).addEventListener( 'click', () => tripleRow().querySelector( 'input' ).focus() );
$( 'oracle' ).querySelector( '.complex' ).addEventListener( 'click', complexTurn );
[ 'pa', 'pb' ].forEach( ( id ) => $( id ).addEventListener( 'focus', ( e ) => e.target.select() ) );

/** A challenge's own address: /bacon/challenge/<name>, an underscore for a space. */
function challengeAddress( to ) {
	return '/bacon/challenge/' + encodeURIComponent( first( to ) ).replace( /%20/g, '_' );
}

// Another name in the box: that one's challenge, at its own address.
$( 'goal' ).addEventListener( 'change', () => {
	const to = G ? K.find( G, $( 'goal' ).value ) : null;
	if ( to === null || ( GAME && to === GAME.to ) ) {
		return;
	}
	oracleSay( 'challenge', to );
} );
$( 'restart' ).addEventListener( 'click', () => {
	if ( G && GAME ) {
		if ( GAME.done ) {
			newGame();
		} else {
			oracleSay( 'challenge', GAME.to );                       // the same one to find, from somewhere new: pick where
		}
	}
} );

/**
 * A new game: someone new to find, from somewhere new, on its landing (Justin, #connectome, 19 Nov 2026, 05:44Z:
 * "When you get to the end, it needs to be easy to start a new game with a new goal and new starting place").
 */
function newGame() {
	let to = K.oracleGoal( G );
	for ( let i = 0; i < 6 && GAME && to === GAME.to; i++ ) {
		to = K.oracleGoal( G );                                      // someone other than the one just found, when there is
	}
	if ( to === null ) {
		return;
	}
	oracleSay( 'challenge', to );
}

let sized = 0;
new ResizeObserver( () => {
	cancelAnimationFrame( sized );
	sized = requestAnimationFrame( () => {
		// Out of sight (a frame put away behind a page has no size), or the same frame the view in sight was drawn
		// for: nothing to lay out. Laid out for no room at all, the drawing was lost by the time it was seen again.
		const d = view && drawn.get( view );
		if ( !svg.clientWidth || !svg.clientHeight || ( d && d.scene === scene && d.fit === fitNow() ) ) {
			return;
		}
		if ( G && view ) {
			// A new view's own headline can wrap and so resize the frame a moment after it is shown: that mustn't
			// cut its slide short. Any other resize is a window being dragged, and nothing swims after it.
			show( performance.now() - turned > 700, true );
		}
	} );
} ).observe( svg );

/* ------------------------------------------------------------------------------------------------------------ */

// While the graph's data is on its way, the walk still says itself out of the browser's own store (Justin,
// #rabbithole, 15 Nov 2026, item 5: the dock "seems to be blank"): the songs it holds, named, the one followed
// named between. Gone once the graph is read — the drawn walk takes over.
if ( new URLSearchParams( location.search ).has( 'walk' ) ) {
	const all = storedWalk();
	const hops = all.slice( -4 );
	const boot = h( 'div', { class: 'walk-boot', id: 'walk-boot' } );
	if ( all.length > hops.length ) {
		boot.appendChild( h( 'span', { class: 'arrow' }, '…' ) );
	}
	hops.forEach( ( hop, i ) => {
		if ( i ) {
			boot.appendChild( h( 'span', { class: 'arrow' }, hop.via && hop.via.name ? hop.via.name + ' →' : '→' ) );
		}
		boot.appendChild( h( 'b', null, hop.song || hop.cid.slice( 0, 8 ) ) );
	} );
	stage.insertBefore( boot, stage.firstChild );
}

/*
 * Names in one piece wherever words are written over the graph (K.keepNames; Justin, #connectome, 29 Nov 2026): every
 * picker's name the graph knows, each band's, each act a show is billed to, each record's artist. Whatever writes words
 * into the page, they are kept so as they land: a watcher on the page's text, so no place that writes a name is missed.
 * Not in the drawing (it cuts its own names to fit, and never wraps them), not in a box being typed in, and not in a
 * heading that is a name alone (a card's, the closer look's, the front page's four), which breaks where it must, at a
 * space, not mid-word.
 */
const NAMELESS = 'svg, textarea, input, select, script, style, .card-name, .zoom-name, .mini b';
let namesOf = null, namesBy = null;
function namesNow() {
	if ( namesOf !== G ) {
		namesOf = G;
		namesBy = G ? K.nameIndex( [ ...G.people.map( ( p ) => p.name ), ...G.bandNames, ...G.music.map( ( m ) => m.artist ),
			...[ ...G.acts.values() ].flatMap( ( acts ) => acts.map( ( a ) => a.title ) ) ] ) : null;
	}
	return namesBy;
}
function keepNamesIn( node ) {
	const index = namesNow();
	if ( !index ) {
		return;
	}
	const fix = ( t ) => {
		if ( t.parentElement && !t.parentElement.closest( NAMELESS ) ) {
			const v = K.keepNames( t.nodeValue, index );
			if ( v !== t.nodeValue ) {
				t.nodeValue = v;
			}
		}
	};
	if ( node.nodeType === 3 ) {
		fix( node );
	} else if ( node.nodeType === 1 && !node.closest( NAMELESS ) ) {
		const walk = document.createTreeWalker( node, NodeFilter.SHOW_TEXT );
		for ( let t = walk.nextNode(); t; t = walk.nextNode() ) {
			fix( t );
		}
	}
}
new MutationObserver( ( records ) => {
	for ( const r of records ) {
		if ( r.type === 'characterData' ) {
			keepNamesIn( r.target );
		} else {
			r.addedNodes.forEach( keepNamesIn );
		}
	}
} ).observe( document.body, { childList: true, characterData: true, subtree: true } );

// graph-packed.json is beside this script, wherever the page is: /bacon, or the old address. It is graph.json in fewer words
// (K.unpack); a build that couldn't write it leaves graph.json alone there. index.html asks for it before this script has come.
// How it is coming is said once it has taken over a second, and index.html's own word on the script stands down.
document.documentElement.dataset.script = 'here';
const askedAt = Date.now();
const sayIn = ( { bytes, again } ) => {
	const wait = $( 'wait' );
	if ( wait && again ) {
		wait.textContent = 'Loading the connectome… nothing has come for a while, so it is being asked for again.';
	} else if ( wait && Date.now() - askedAt > 1200 ) {
		wait.textContent = `Loading the connectome… ${ ( bytes / 1e6 ).toFixed( 1 ) } MB in`;
	}
};
K.patientJson( new URL( 'graph-packed.json', import.meta.url ), { say: sayIn } ).catch( ( err ) => {
	if ( err.message !== '404' ) {
		throw err;
	}
	return K.patientJson( new URL( 'graph.json', import.meta.url ), { say: sayIn } );
} ).then( async ( read ) => {
	const g = K.unpack( read );
	WHOLE = g;
	const q0 = new URLSearchParams( location.search );
	PART = K.shownPart( g );
	RESORT = K.resortInfo( g, PART );
	epochSay( g.epoch );
	// The address's own word on it first (&defective=0, &defective=1), then what the browser remembers. All of it too
	// for a kept graph, and for a view that is a last resort (K.lastResort), whatever was asked.
	ASKED = allAsked( q0 ) === null ? ( allKept() || q0.get( 'all' ) === '1' ) : allAsked( q0 );
	raise( ASKED || !!keptAt() || resortAt( q0 ) );
	keepNamesIn( document.body );                                    // what was written before the names were known
	$( 'wait' ).remove();
	const bootPills = $( 'walk-boot' );
	if ( bootPills ) {
		bootPills.remove();
	}
	if ( keptAt() ) {
		openKept( keptAt() );
		return;
	}
	const goal = K.challengeOf( location.pathname, location.search );
	if ( goal !== null ) {
		// No one named (/bacon/challenge): someone at random, and the address names them, so a reload or a link keeps them.
		const to = goal === '' ? K.oracleGoal( G ) : K.find( G, goal );
		if ( to !== null ) {
			const here = K.find( G, new URLSearchParams( location.search ).get( 'p' ) );     // a reload mid-game starts from there
			if ( here !== null ) {
				challenge( to, here );
			} else {
				oracleSay( 'challenge', to );
			}
			booted = true;
			return;
		}
		lost = goal ? `The connectome doesn't know “${ goal }” yet, so there's no one to find. Here is someone it knows.` :
			'Nobody here can be found from anywhere yet. Here is someone the connectome knows.';
	}
	const q = new URLSearchParams( location.search );
	const asked = q.get( 'm' ) || q.get( 'a' ) || q.get( 'from' ) || q.get( 'p' );
	const v = parse( q ) || await byItsTape( q.get( 'm' ) );
	if ( v ) {
		go( v );
		tellArrival( v );
	} else if ( !asked && ( !HOST || SHELL ) && !MINI && !q.get( 'cut' ) && !q.get( 'playing' ) && !lost ) {
		oracleSay( 'explore' );                                      // nothing asked for: the Oracle
	} else {
		if ( q.get( 'cut' ) || q.get( 'playing' ) ) {
			tell( { missing: location.search } );                    // Rabbithole's traverse asked for a song the graph doesn't hold
		}
		const start = K.landing( G );
		lost = asked ? K.astray( asked, first( start ) ) : '';
		go( { a: start } );
	}
	booted = true;
	if ( hostTo !== null ) {
		goFromHost( hostTo, hostFresh );
	}
} ).catch( ( err ) => {
	// #wait is gone once the graph is read: an error after that still has to be said somewhere, and seen in the console.
	const where = $( 'wait' ) || stage.appendChild( h( 'div', { id: 'wait' } ) );
	where.textContent = "The connectome couldn't be loaded (" + err.message + '). Try again in a moment.';
	console.error( err );
} );
