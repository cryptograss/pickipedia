/*
 * Tests for tools/card_titles.mjs: the names a shared bacon link's card says.
 *
 *     node --test tools/test_card_titles.mjs
 *
 * The graph here is shaped like graph.json (tools/connectome_graph.py): three pickers, a record, a show and
 * a night with two tapes.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { cardTitles } from './card_titles.mjs';

const NAMES = [ 'Kyle', 'Justin', 'Molly' ];
const [ KYLE, JUSTIN, MOLLY ] = NAMES.map( ( _, i ) => i );
const MUSIC = [
	[ 'arthel:4masks', 'record', 'Justin Myles Holmes', '3 April, 2024', '4masks', 2, 'gh/silver-44.yaml', '/wiki/4masks' ],
	[ 'wiki:Show:KyleTuttle-26482267', 'show', 'Kyle Tuttle', '2026-07-04', 'Kyle Tuttle at Dee\'s', 2, 'https://pickipedia.xyz/', '', '', [ 'Dee\'s Country Cocktail Lounge', '', 'Nashville, Tennessee' ] ],
	[ 'lma:sgp', 'show', 'Sam Grisman Project', '2025-07-05', 'SGP Live at Grassfire on 2025-07-05', 2, 'https://archive.org/details/sgp', '' ],
	[ 'discogs:9', 'record', 'Nobody', '2025', 'Nobody Plays On This', 1, 'https://www.discogs.com/release/9', '' ]
];
const GRAPH = {
	v: 1, built: '2026-11-27', month: '2026-11', featured: [ JUSTIN ],
	people: NAMES.map( ( n, i ) => [ n, i < 2 ? 1 : 0, '' ] ),
	music: MUSIC,
	cast: MUSIC.map( () => [] ),
	ties: [
		[ KYLE, JUSTIN, [ [ 0, 3, 0.5, [ 'Silver 44' ] ], [ 1, 2, 1, [] ] ] ],
		[ KYLE, MOLLY, [ [ 2, 2, 0.5, [] ] ] ]
	],
	songs: {}, plays: {}
};

const TITLES = cardTitles( GRAPH );

test( 'a show is named as the graph\'s own page names it: whose it was and where, under its name', () => {
	assert.deepEqual( TITLES[ 'wiki:Show:KyleTuttle-26482267' ],
		[ 'show', 'Dee\'s Country Cocktail Lounge · live · Kyle Tuttle · Nashville, Tennessee · 4 Jul 2026',
			'Dee\'s Country Cocktail Lounge', '', 1, 'Kyle Tuttle', 'Dee\'s Country Cocktail Lounge, Nashville, Tennessee 4 Jul 2026' ] );
	assert.deepEqual( TITLES[ 'lma:sgp' ], [ 'show', 'Sam Grisman Project · live · 5 Jul 2025', 'Sam Grisman Project', '', 2, 'Sam Grisman Project', '5 Jul 2025' ] );
} );

test( 'a record is its own name, with no line under it', () => {
	assert.deepEqual( TITLES[ 'arthel:4masks' ], [ 'record', '4masks', '4masks' ] );
} );

test( 'every key graph.json holds is named, whoever is on it', () => {
	assert.deepEqual( Object.keys( TITLES ).sort(), [ 'arthel:4masks', 'discogs:9', 'lma:sgp', 'wiki:Show:KyleTuttle-26482267' ] );
	for ( const [ kind, name, alone ] of Object.values( TITLES ) ) {
		assert.ok( [ 'show', 'record', 'track' ].includes( kind ), kind );
		assert.ok( name && name === name.trim(), name );
		assert.ok( alone && name.startsWith( alone ), alone );
	}
} );

test( 'a piece with a picture of its card names it, whatever kind it is; the rest name none', () => {
	const pictured = cardTitles( GRAPH, { 'wiki:Show:KyleTuttle-26482267': 'd5a016f31fdb6cbc471ef2364ec3e8a5.png', 'arthel:4masks': 'aa.png', 'wiki:Show:Elsewhere': 'x.png' } );
	assert.equal( pictured[ 'wiki:Show:KyleTuttle-26482267' ][ 3 ], 'cards/d5a016f31fdb6cbc471ef2364ec3e8a5.png' );
	assert.deepEqual( pictured[ 'arthel:4masks' ], [ 'record', '4masks', '4masks', 'cards/aa.png' ] );
	assert.equal( pictured[ 'lma:sgp' ][ 3 ], '' );
	assert.equal( pictured[ 'wiki:Show:Elsewhere' ], undefined );         // a picture of nothing the graph holds
	assert.equal( TITLES[ 'wiki:Show:KyleTuttle-26482267' ][ 3 ], '' );   // and none without pictures.json
} );

test( 'a picker, a song and a page are there only for their picture, by the key their link makes', () => {
	const t = cardTitles( GRAPH, { 'p:Kyle Tuttle': 'k.png', 's:Shady Grove': 's.png', 'page:69th Annual Grammy Awards': 'g.png', 'q:nothing': 'n.png' } );
	assert.deepEqual( t[ 'p:Kyle Tuttle' ], [ 'picker', 'Kyle Tuttle', 'Kyle Tuttle', 'cards/k.png' ] );
	assert.deepEqual( t[ 's:Shady Grove' ], [ 'song', 'Shady Grove', 'Shady Grove', 'cards/s.png' ] );
	assert.deepEqual( t[ 'page:69th Annual Grammy Awards' ], [ 'page', '69th Annual Grammy Awards', '69th Annual Grammy Awards', 'cards/g.png' ] );
	assert.equal( t[ 'q:nothing' ], undefined );
	assert.equal( Object.keys( t ).length, Object.keys( TITLES ).length + 3 );
} );

test( 'what it writes is a map a web server can read: one JSON object, keys as graph.json has them', () => {
	const back = JSON.parse( JSON.stringify( TITLES ) );
	assert.deepEqual( back, TITLES );
	assert.equal( back[ 'arthel:4masks' ][ 1 ], '4masks' );
} );

test( 'two tapes of one night have one number, and say where it was alike; another night has its own', () => {
	const row = ( key, venue, day ) => [ key, 'show', 'The Travelin\' McCourys', day, 'A tape', 2, 'https://archive.org/details/' + key, '', '', [ '', venue, '' ] ];
	const music = [ row( 'lma:a', 'Sandy Point Park', '2025-09-21' ), row( 'lma:b', 'Baygrass; Sandy Point (Annapolis)', '2025-09-21' ), row( 'lma:c', 'Sandy Point Park', '2025-09-20' ) ];
	const t = cardTitles( { ...GRAPH, music, cast: music.map( () => [] ), ties: [ [ KYLE, JUSTIN, music.map( ( _, i ) => [ i, 2, 1, [] ] ) ] ] } );
	assert.equal( t[ 'lma:a' ][ 4 ], t[ 'lma:b' ][ 4 ] );
	assert.notEqual( t[ 'lma:a' ][ 4 ], t[ 'lma:c' ][ 4 ] );
	assert.equal( t[ 'lma:a' ][ 6 ], t[ 'lma:b' ][ 6 ] );
	assert.match( t[ 'lma:a' ][ 6 ], / 21 Sep 2025$/ );
} );
