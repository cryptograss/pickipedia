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

test( 'a show keeps an empty place where its picture was, so what comes after it is where the reader looks', () => {
	assert.equal( TITLES[ 'wiki:Show:KyleTuttle-26482267' ][ 3 ], '' );
	assert.equal( TITLES[ 'wiki:Show:KyleTuttle-26482267' ].length, 7 );
	assert.deepEqual( TITLES[ 'arthel:4masks' ], [ 'record', '4masks', '4masks' ] );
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

test( 'a night that answers to its show page\'s key too is named the same by either', () => {
	// graph.json's aka (connectome_store.one_night): the page and arthel's file are one night, by arthel's key
	const music = MUSIC.concat( [ [ 'arthel:show:0-25254342', 'show', 'Justin Holmes', 'block 25254342', 'Justin Holmes at The Bundy Museum', 2, 'gh/0-25254342.yaml',
		'/wiki/Show%3AJustinHolmes-25254342', '', [ 'Justin Holmes at The Bundy Museum', 'The Bundy Museum', '' ] ] ] );
	const titles = cardTitles( { ...GRAPH, music, cast: music.map( () => [] ), aka: { 'wiki:Show:JustinHolmes-25254342': 4, 'wiki:Show:Lost-1': 99, 'lma:sgp': 0 } } );
	assert.ok( titles[ 'arthel:show:0-25254342' ] );
	assert.deepEqual( titles[ 'wiki:Show:JustinHolmes-25254342' ], titles[ 'arthel:show:0-25254342' ] );
	assert.equal( titles[ 'wiki:Show:Lost-1' ], undefined );                       // a place the graph has no music at
	assert.deepEqual( titles[ 'lma:sgp' ], TITLES[ 'lma:sgp' ] );                   // a key the graph holds is its own piece's
	assert.deepEqual( cardTitles( GRAPH ), TITLES );                               // and a graph that says no such thing reads as it did
} );

test( 'a studio cut has a row by its track as a link says it, the first 12 letters of its cid: the song, and whose', () => {
	// Justin, #connectome, 29 Dec 2026, 04:15Z: "it'll be very helpful for the social card to say what song is about to play"
	const cid = 'QmaLmZVsT3FBxyzxyzxyz', lone = 'QmNogiUdf4xRxyzxyzxyz';
	const music = MUSIC.concat( [ [ 'release:' + lone, 'track', '', '2024', 'Reuben\'s Train', 2, '', '' ] ] );
	const t = cardTitles( { ...GRAPH, music, cast: music.map( () => [] ), songcast: {
		[ cid ]: { song: 'Vowel Sounds', on: [ 0 ], number: 1, recorded: '', artist: JUSTIN, writers: [], pickers: [] },
		'arthel:4masks|Lost': { song: 'Lost', on: [ 0 ], number: 2, recorded: '', artist: null, writers: [], pickers: [] }   // no cid: nothing a link plays
	} } );
	assert.deepEqual( t[ 't:QmaLmZVsT3FB' ], [ 'song', 'Vowel Sounds', 'Justin' ] );
	assert.deepEqual( t[ 't:QmNogiUdf4xR' ], [ 'song', 'Reuben\'s Train', '' ] );
	assert.deepEqual( Object.keys( t ).filter( ( k ) => k.startsWith( 't:' ) ).length, 2 );
} );
