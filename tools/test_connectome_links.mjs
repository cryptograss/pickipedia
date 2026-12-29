/*
 * What a bacon graph's marks lead to, as links: read from its script (assets/connectome/connectome.js).
 *
 *     node --test tools/test_connectome_links.mjs
 *
 * Justin, #connectome, 29 Dec 2026, 04:37Z: "from the rabbithole view, it's frustrating that I can't right-click on
 * anything to copy its link or open it in a new tab." The links there were said who hosts the frame ("host=rabbithole"),
 * so one opened in a tab of its own was the graph with no player round it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const JS = readFileSync( new URL( '../assets/connectome/connectome.js', import.meta.url ), 'utf8' );
const CSS = readFileSync( new URL( '../assets/connectome/connectome.css', import.meta.url ), 'utf8' );
const fn = ( name ) => new RegExp( 'function ' + name + '\\([\\s\\S]*?\\n}\\n' ).exec( JS )[ 0 ];

test( 'no link says who hosts the frame', () => {
	assert.ok( ( JS.match( /href: linkTo\(/g ) || [] ).length > 10, 'the links are written by linkTo' );
	assert.deepEqual( JS.match( /\bhref: *(?:raw)?[aA]ddress\([^\n]*/g ) || [], [] );
	assert.ok( !/HOST|SHELL/.test( fn( 'linkTo' ).replace( /\/\*[\s\S]*?\*\//g, '' ) ) );
} );

test( 'a song of the walk is linked to Rabbithole playing it, short', () => {
	assert.ok( /const songLink = \( cid \) => HOME \+ '\/rabbithole\/\?track=' \+ encodeURIComponent\( K\.shortCid\( cid \) \)/.test( JS ) );
	assert.ok( /return songLink\( d\.cid \);/.test( fn( 'wayOf' ) ) );
} );

test( 'every mark that is drawn is one, and a tab key does not stop at each', () => {
	const wrapped = /for \( const kind of \[ ([^\]]*) \] \)[^\n]*\n(?:[^\n]*\n){0,6}?\t\tasWay\( g, kind \);/.exec( JS ) || /\[ ([^\]]*) \]\.forEach\( \( kind \)[^\n]*\n(?:[^\n]*\n){0,6}?\t\tasWay\( g, kind \);/.exec( JS );
	assert.ok( wrapped, 'the drawing of each kind is followed by its link' );
	assert.deepEqual( wrapped[ 1 ].match( /\w+/g ).sort(), [ 'line', 'node', 'pill' ] );
	assert.ok( /tabindex: -1/.test( fn( 'asWay' ) ) );
	assert.ok( /\.way\b/.test( CSS ) );
} );

test( 'a mouse\'s right click is the browser\'s own menu', () => {
	const menus = JS.match( /addEventListener\( 'contextmenu',[\s\S]*?\n(?:\t)*} \);/g ) || [];
	assert.ok( menus.length );
	assert.ok( menus.some( ( m ) => /mouse/.test( m ) ), 'the pointer is asked about' );
} );

test( 'what a mark is made of keeps its look inside its link', () => {
	// The shapes stand in an <a class="way"> on the page, and by themselves in a picture (asWay): a rule for one as the
	// mark's own child is a rule for it there too. (The path's cyan and pink, and its dashes, went when the link came.)
	const rules = CSS.replace( /\/\*[\s\S]*?\*\//g, '' ).match( /[^{}]+(?=\{)/g ).map( ( r ) => r.split( /,(?![^(]*\))/ ).map( ( x ) => x.trim() ) );
	const alone = rules.flatMap( ( r ) => r.filter( ( x ) => /^\.(pk|pill)[^ ]* > (circle|rect|image|path|g|text|\.halo)\b/.test( x ) )
		.filter( ( x ) => !r.includes( x.replace( ' > ', ' > .way > ' ) ) ) );
	assert.deepEqual( alone, [] );
	assert.ok( rules.some( ( r ) => r.includes( '.pk.onpath > .way > .halo' ) ) );
} );

test( 'a link keeps the lens that is on, as a click does', () => {
	assert.ok( /v\.lens === undefined \? Object\.assign\( \{\}, v, \{ lens: K\.lens\(\) \} \) : v/.test( fn( 'linkTo' ) ) );
	assert.ok( /view\.lens = v\.lens !== undefined \? v\.lens : K\.lens\(\);/.test( JS ) );
} );
