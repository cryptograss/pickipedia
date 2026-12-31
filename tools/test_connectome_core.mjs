/*
 * Tests for assets/connectome/connectome-core.js: what the big graph decides, with no page under it.
 *
 *     node --test tools/test_connectome_core.mjs
 *
 * The graph here is shaped like graph.json (tools/connectome_graph.py): eight pickers, a handful of tapes and
 * records, and a choir.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../assets/connectome/connectome-core.js';

const NAMES = [ 'Kyle', 'Justin', 'Molly', 'Vickie', 'Sam', 'Far', 'Lone', 'Choir' ];
const [ KYLE, JUSTIN, MOLLY, VICKIE, SAM, FAR, LONE, CHOIR ] = NAMES.map( ( _, i ) => i );
const MUSIC = [
	[ 'arthel:4masks', 'record', '', '', '4masks', 2, 'gh/silver-44.yaml', '/wiki/4masks' ],
	[ 'lma:sgp', 'show', 'Sam Grisman Project', '2025-07-05', 'SGP Live at Grassfire on 2025-07-05', 2, 'https://archive.org/details/sgp', '' ],
	[ 'discogs:7', 'record', 'Alison Brown', '2025', 'Safe, Sensible And Sane', 1, 'https://www.discogs.com/release/7', '' ],
	[ 'discogs:8', 'record', 'X', '2024', 'Streamed', 0, 'https://www.discogs.com/release/8', '' ],
	[ 'lma:old', 'show', 'Sam Bush Band', '2019-06-12', 'Sam Bush Band Live', 2, 'https://archive.org/details/old', '' ],
	[ 'arthel:show:0-1', 'show', '', 'block 11908068', 'Hello Decentralization', 2, 'gh/show.yaml', '' ]
];
const GRAPH = {
	v: 1, built: '2026-11-13', month: '2026-11', featured: [ JUSTIN ],
	people: NAMES.map( ( n, i ) => [ n, i < 3 ? 1 : 0, i === KYLE ? 'banjo' : '' ] ),
	music: MUSIC,
	cast: MUSIC.map( () => [] ),
	ties: [
		[ KYLE, JUSTIN, [ [ 0, 3, 0.5, [ 'Silver 44', 'Victory' ] ], [ 5, 2, 1, [] ] ] ],
		[ KYLE, MOLLY, [ [ 1, 2, 0.5, [] ], [ 4, 2, 0.25, [] ] ] ],
		[ JUSTIN, MOLLY, [ [ 2, 3, 1, [ 'A Duet' ] ] ] ],          // a Full Release
		[ KYLE, SAM, [ [ 4, 2, 0.25, [] ] ] ],
		[ JUSTIN, SAM, [ [ 3, 3, 1, [ 'Unknown' ] ] ] ],          // not known to be DRM-free
		[ KYLE, CHOIR, [ [ 2, 1, 0.01, [] ] ] ],                  // the same record, never the same track
		[ JUSTIN, CHOIR, [ [ 2, 1, 0.01, [] ] ] ],
		[ MOLLY, VICKIE, [ [ 2, 3, 1, [ 'Girl, Have Money When You\'re Old' ] ] ] ],
		[ VICKIE, FAR, [ [ 3, 1, 0.5, [] ] ] ]
	],
	songs: { 'Silver 44': '/wiki/Song:Silver_44' },
	plays: { 'Silver 44': 'QmSilver44/x y', 'A Duet': 'QmSomeoneElses' }
};
const G = K.build( GRAPH );
const tie = ( a, b ) => G.adj[ a ].get( b );

test( 'a tie adds up what two pickers share, shows and records apart', () => {
	const t = tie( KYLE, JUSTIN );
	assert.equal( t.played, true );
	assert.deepEqual( [ t.times, t.shows, t.records, t.tracks, t.tier ], [ 2, 1, 1, 2, K.PERMANENT ] );
	assert.equal( t.w, 1.5 );
	assert.equal( K.together( t ), '1 show and 2 tracks on 1 record together' );
	assert.equal( K.together( tie( JUSTIN, MOLLY ) ), '1 record together' );
	assert.equal( K.times( t ), '1 show, 1 record' );
} );

test( 'a picker\'s short names are what the graph gives them, and none where it gives none (Justin, 4 Dec 2026)', () => {
	const g = K.build( { people: [ [ 'Justin Myles Holmes', 1, 'guitar', '', [ 'Justin Holmes', 'JM Holmes', 'JMH' ] ], [ 'B', 1, '', 'B.jpg' ], [ 'C', 0, '' ] ], music: [], ties: [] } );
	assert.deepEqual( g.people[ 0 ].short, [ 'Justin Holmes', 'JM Holmes', 'JMH' ] );
	assert.equal( g.people[ 0 ].img, '' );
	assert.deepEqual( g.people[ 1 ].short, [] );
	assert.equal( g.people[ 1 ].img, 'B.jpg' );
	assert.deepEqual( g.people[ 2 ].short, [] );
} );

test( 'a sleeve keeps its own shape, and says where Folkways\' notes are (Justin, 29 Nov 2026)', () => {
	const ours = 'https://pickipedia.xyz/assets/connectome/covers/siris_arc_353148.jpg';
	const g = { sleeves: { 3: [ 270, 238, 'https://folkways-media.si.edu/docs/folkways/artwork/SFW40127.pdf' ], 4: [ 270, 270, '' ],
		5: [ 0, 0, '' ], 6: [ 270, 270, 'javascript:alert(1)' ],
		7: [ 270, 238, '', 270, 270, 'caa', '9cdd3833-eed7-44e1-bde0-571f1563b2df' ] } };
	assert.deepEqual( K.sleeveOf( g, 3, ours ), { w: 270, h: 238, notes: 'https://folkways-media.si.edu/docs/folkways/artwork/SFW40127.pdf', back: null, art: 'folkways', mbid: '' } );
	assert.deepEqual( K.sleeveOf( g, 4, ours ), { w: 270, h: 270, notes: '', back: null, art: 'folkways', mbid: '' } );
	assert.deepEqual( K.sleeveOf( g, 7, ours ), { w: 270, h: 238, notes: '', back: { w: 270, h: 270 }, art: 'caa', mbid: '9cdd3833-eed7-44e1-bde0-571f1563b2df' } );
	assert.equal( K.sleeveOf( g, 5, ours ), null );                           // a picture that doesn't say its size
	assert.equal( K.sleeveOf( g, 6, ours ).notes, '' );                       // only an https address is a link
	assert.equal( K.sleeveOf( g, 3, '' ), null );                             // no art drawn: no sleeve
	assert.equal( K.sleeveOf( g, 8, ours ), null );
	assert.equal( K.sleeveOf( {}, 3, ours ), null );                          // a graph built before sleeves
	// the whole of it in a square of 34: the longer side fills it, the other keeps the shape
	assert.deepEqual( K.sleeveBox( { w: 270, h: 238 }, 34 ), { w: 34, h: 30 } );
	assert.deepEqual( K.sleeveBox( { w: 200, h: 400 }, 64 ), { w: 32, h: 64 } );
	assert.deepEqual( K.sleeveBox( { w: 400, h: 400 }, 38 ), { w: 38, h: 38 } );
} );

test( 'a challenge names its goal by the address, an underscore for a space', () => {
	assert.equal( K.challengeOf( '/bacon/challenge/Vickie_Vaughn', '' ), 'Vickie Vaughn' );
	assert.equal( K.challengeOf( '/bacon/challenge/Bronwyn%20Keith-Hynes/', '' ), 'Bronwyn Keith-Hynes' );
	assert.equal( K.challengeOf( '/bacon', '?challenge=Kyle+Tuttle' ), 'Kyle Tuttle' );
	assert.equal( K.challengeOf( '/bacon/challenge/100%_Bad', '' ), '100% Bad' );
	assert.equal( K.challengeOf( '/bacon', '?p=Kyle' ), null );
	assert.equal( K.challengeOf( '/bacon/challengers', '' ), null );
	assert.equal( K.challengeOf( '/bacon/challenge/a/b', '' ), null );
} );

test( 'a challenge that names no one asks for someone at random (Justin, 19 Nov 2026)', () => {
	assert.equal( K.challengeOf( '/bacon/challenge', '' ), '' );
	assert.equal( K.challengeOf( '/bacon/challenge/', '?p=Kyle' ), '' );
	assert.equal( K.challengeOf( '/bacon/challenge/_', '' ), '' );
	assert.equal( K.challengeOf( '/bacon', '?challenge' ), '' );
	assert.equal( K.challengeOf( '/bacon', '?challenge=' ), '' );
} );

test( 'someone at random to find: one a start three or four jumps out leads to, else one anything leads to', () => {
	// Nobody here is landable, and of the three with pages (Kyle, Justin, Molly) none has anyone three out: then
	// anyone, and only Vickie and Sam are three apart, by playing together.
	assert.equal( K.challengeGoal( G, () => 0 ), VICKIE );
	assert.equal( K.challengeGoal( G, () => 0.99 ), SAM );
	// No start that far out for anyone: then anyone a start leads to at all, a page first (Kyle, at 0).
	assert.equal( K.challengeGoal( G, () => 0, [ 5, 6 ] ), KYLE );
	// Whoever it picks, a challenge can start there.
	for ( const r of [ 0, 0.3, 0.6, 0.99 ] ) {
		assert.notEqual( K.challengeStart( G, K.challengeGoal( G, () => r ), () => r ), null );
	}
	// Nobody plays with anybody: nobody to find.
	assert.equal( K.challengeGoal( K.build( Object.assign( {}, GRAPH, { ties: [] } ) ), () => 0 ), null );
} );

/** The graph `raw` with n more pickers in it, who have each played with everyone of `whom`, at a show with no tape, and
 *  with nobody else: company enough for the Oracle to offer them (K.ORACLE_LEAST), and no way to anywhere new. */
function crowd( raw, whom, n ) {
	const p0 = raw.people.length, m = raw.music.length, more = Array.from( { length: n }, ( _, i ) => p0 + i );
	return Object.assign( {}, raw, { people: raw.people.concat( more.map( ( id ) => [ 'Extra ' + id, 0, '' ] ) ),
		music: raw.music.concat( [ [ 'wiki:Show:Crowd' + m, 'show', 'Crowd ' + m, '2020-01-01', 'Crowd', 2, '', '' ] ] ), cast: raw.cast.concat( [ [] ] ),
		ties: raw.ties.concat( whom.flatMap( ( a ) => more.map( ( b ) => [ a, b, [ [ m, 2, 0.5, [] ] ] ] ) ) ) } );
}

test( 'the Oracle starts from a Permanent studio track, or a picker on one (Justin, 19 Nov 2026)', () => {
	const G = K.build( crowd( GRAPH, [ KYLE, JUSTIN ], 9 ) );
	const items = K.oracleItems( G );
	const tracks = items.filter( ( it ) => it.kind === 'track' ).map( ( it ) => G.pieces[ it.piece ] );
	// 4masks is Permanent: its two tracks, Silver 44 and Victory, both Kyle and Justin's. A Duet is on a Full Release.
	assert.deepEqual( tracks.map( ( t ) => t.song ).sort(), [ 'Silver 44', 'Victory' ] );
	assert.deepEqual( items.filter( ( it ) => it.kind === 'picker' ).map( ( it ) => it.id ), [ KYLE, JUSTIN ] );
	// No goal: all four, a track and a picker among them.
	const four = K.oraclePick( G, undefined, () => 0.5 );
	assert.equal( four.length, 4 );
	assert.ok( four.some( ( it ) => it.kind === 'track' ) && four.some( ( it ) => it.kind === 'picker' ) );
	// Finding Vickie: everyone here is two jumps from her, so all four.
	assert.equal( K.oraclePick( G, VICKIE, () => 0 ).length, 4 );
	// Finding Kyle: not Kyle, not a track with Kyle on it; Justin, one jump away, is all that's left.
	assert.deepEqual( K.oraclePick( G, KYLE, () => 0 ), [ { kind: 'picker', id: JUSTIN } ] );
	// Finding someone nobody here leads to: nowhere to start.
	assert.deepEqual( K.oraclePick( G, LONE, () => 0 ), [] );
} );

// Eight pickers in three camps; two acts, one with three nights, and a band of three. Two nights that join the camps
// have two pickers each, and the last has three and no tape.
const FOUR_RAW = ( () => {
	const on = ( ...ids ) => ids.map( ( id ) => [ id, '' ] );
	const pairs = ( m, how, w, songs, ids ) => ids.flatMap( ( a, i ) => ids.slice( i + 1 ).map( ( b ) => [ a, b, [ [ m, how, w, songs ] ] ] ) );
	const ties = [ ...pairs( 0, 3, 1, [ 'A Tune' ], [ 0, 1 ] ), ...pairs( 1, 2, 0.5, [], [ 2, 3, 4 ] ), ...pairs( 4, 2, 0.5, [], [ 5, 6, 7 ] ),
		[ 1, 2, [ [ 5, 2, 0.5, [] ] ] ], [ 4, 5, [ [ 6, 2, 0.5, [] ] ] ] ];
	const show = ( key, act, m ) => [ key, 'show', act, '2025-0' + m + '-01', act + ' Live', 2, 'https://archive.org/details/x', '' ];
	const raw = { people: 'ABCDEFGH'.split( '' ).map( ( n ) => [ n, 1, '' ] ),
		music: [ [ 'arthel:r', 'record', 'A', '', 'R', 2, 'gh/r.yaml', '' ], show( 'lma:x1', 'Xs', 1 ), show( 'lma:x2', 'Xs', 2 ), show( 'lma:x3', 'Xs', 3 ), show( 'lma:y1', 'Ys', 4 ),
			show( 'lma:z1', 'Zs', 5 ), show( 'lma:z2', 'Zs', 6 ), show( 'wiki:Show:W', 'Ws', 7 ) ],
		cast: [ on( 0, 1 ), on( 2, 3, 4 ), on( 2, 3, 4 ), on( 2, 3, 4 ), on( 5, 6, 7 ), on( 1, 2 ), on( 4, 5 ), on( 0, 1, 2 ) ], ties,
		bands: [ [ 'The Ys', '', -1, '', [ 'Ys' ], [ 5, 6, 7 ].map( ( id ) => [ id, '', '', '' ] ), [ 4 ], [] ], [ 'Two of Them', '', -1, '', [], [ 0, 1 ].map( ( id ) => [ id, '', '', '' ] ), [], [] ] ] };
	return crowd( crowd( raw, [ 0, 1 ], 10 ), [ 4 ], 12 );
} )();
const FOUR = K.build( FOUR_RAW );

test( 'the Oracle offers one track, one picker, one show and one band, in that order (Justin, 30 Dec 2026)', () => {
	const items = K.oracleItems( FOUR ), of = ( kind ) => items.filter( ( it ) => it.kind === kind );
	const key = ( it ) => FOUR.music[ FOUR.pieces[ it.piece ].m ].key;
	assert.deepEqual( of( 'show' ).map( key ).sort(), [ 'lma:x1', 'lma:x2', 'lma:x3', 'lma:y1' ], 'three pickers or more, and a tape to play' );
	assert.deepEqual( of( 'band' ), [ { kind: 'band', name: 'The Ys' } ], 'a band of two is no constellation' );
	assert.deepEqual( K.oracleCast( FOUR, of( 'band' )[ 0 ] ), [ 5, 6, 7 ] );
	let xs = 0;
	for ( let i = 0; i < 400; i++ ) {
		const four = K.oraclePick( FOUR );
		assert.deepEqual( four.map( ( it ) => it.kind ), K.ORACLE_KINDS );
		xs += /^lma:x/.test( key( four[ 2 ] ) ) ? 1 : 0;
	}
	assert.ok( xs > 140 && xs < 260, `three nights of one act and one of another: each act as often as the other (${ xs } of 400)` );
} );

test( 'in a challenge none of the Oracle\'s four has the goal on it, and another stands in for a kind with none', () => {
	// H is of the Ys: not their band, nor their night; an Xs' night, and others in the band's place at the end
	for ( let i = 0; i < 40; i++ ) {
		const four = K.oraclePick( FOUR, 7 );
		assert.deepEqual( four.slice( 0, 3 ).map( ( it ) => it.kind ), [ 'track', 'picker', 'show' ] );
		assert.equal( four.length, 4 );
		assert.ok( four.every( ( it ) => !K.oracleCast( FOUR, it ).includes( 7 ) ) );
	}
	// a band with a member nobody has a way from comes after one without, and stands where it is the only one
	const lost = K.build( crowd( { people: 'ABCDEFG'.split( '' ).map( ( n ) => [ n, 1, '' ] ), music: [ [ 'lma:x', 'show', 'Xs', '2025-01-01', 'X', 2, '', '' ] ], cast: [ [ 0, 1, 2, 3, 4 ].map( ( id ) => [ id, '' ] ) ],
		ties: [ 0, 1, 2, 3, 4 ].flatMap( ( a ) => [ 0, 1, 2, 3, 4 ].filter( ( b ) => b > a ).map( ( b ) => [ a, b, [ [ 0, 2, 0.5, [] ] ] ] ) ),
		bands: [ [ 'Stuck', '', -1, '', [], [ 1, 2, 5 ].map( ( id ) => [ id, '', '', '' ] ), [], [] ], [ 'Whole', '', -1, '', [], [ 1, 2, 3 ].map( ( id ) => [ id, '', '', '' ] ), [], [] ] ] }, [ 4 ], 12 ) );
	for ( let i = 0; i < 20; i++ ) {
		assert.equal( K.oraclePick( lost, 0 )[ 0 ].name, 'Whole' );
		assert.equal( K.oraclePick( lost, 3 )[ 0 ].name, 'Stuck' );
	}
} );

test( 'the Oracle offers a picker with ten others to go on to, and a band with twelve pickers two jumps out (Justin, 31 Dec 2026)', () => {
	const offered = ( raw, kind ) => K.oracleItems( K.build( raw ) ).filter( ( it ) => it.kind === kind ).map( ( it ) => it.name || it.id );
	// Kyle has played with Justin, Molly and Sam, and shares a record with the Choir, which is no connection; Justin the same but for Kyle
	assert.deepEqual( offered( crowd( GRAPH, [ KYLE, JUSTIN ], 6 ), 'picker' ), [], 'nine is too few' );
	assert.deepEqual( offered( crowd( GRAPH, [ JUSTIN ], 7 ), 'picker' ), [ JUSTIN ], 'ten is enough' );
	// A, B and C are a band. A and B have both played with D, and D with n more: D is one jump out, and those n are two, each once
	const all = 'ABCD'.split( '' ).map( ( x ) => [ x, 1, '' ] ), us = { kind: 'band', name: 'Us' };
	const near = { people: all, music: [ [ 'wiki:Show:D', 'show', 'D', '2020-01-01', 'D', 2, '', '' ] ], cast: [ [] ], ties: [ 0, 1 ].map( ( a ) => [ a, 3, [ [ 0, 2, 0.5, [] ] ] ] ),
		bands: [ [ 'Us', '', -1, '', [], [ 0, 1, 2 ].map( ( id ) => [ id, '', '', '' ] ), [], [] ] ] };
	const band = ( n ) => crowd( near, [ 3 ], n );
	assert.deepEqual( offered( band( 11 ), 'band' ), [], 'eleven is too few' );
	assert.deepEqual( offered( band( 12 ), 'band' ), [ 'Us' ], 'twelve is enough' );
	assert.deepEqual( K.oracleBeyond( K.build( band( 12 ) ), us ), [ 3 ] );
	assert.equal( K.oracleBeyond( K.build( band( 12 ) ), us, 2 ).length, 12 );
	// everyone the members have played with is one jump out, however many: they lead nowhere further
	assert.deepEqual( offered( crowd( near, [ 0, 1 ], 20 ), 'band' ), [] );
} );

test( 'a show is said as a sentence, whoever played it first (Justin, 31 Dec 2026)', () => {
	const show = ( artist, title, name, venue, acts ) => {
		const g = K.build( { people: [ [ 'A', 1, '' ] ], music: [ [ 'lma:x', 'show', artist, '2025-01-01', title, 2, '', '' ] ], cast: [ [] ], ties: [], ...( acts ? { acts: { 0: acts } } : {} ) } );
		Object.assign( g.music[ 0 ], { name, venue } );
		return ( cut ) => K.liveAt( g, g.music[ 0 ], cut );
	};
	assert.equal( show( 'The Ys', 'x', '', 'Station Inn' )(), 'The Ys live at Station Inn' );
	assert.equal( show( 'The Ys', 'x', 'Grassfire', 'A Quarry' )(), 'The Ys live at Grassfire' );
	assert.equal( show( 'The Ys', 'x', '', '' )(), 'The Ys live' );
	assert.equal( show( '', 'Hello Decentralization', '', '' )(), 'Live at Hello Decentralization' );
	assert.equal( show( 'The Ys', 'x', '', 'Station Inn', [ [ 'Main Act', [ 0 ], 0 ], [ 'The Ys', [], -1 ] ] )(), 'Main Act live at Station Inn' );
	assert.equal( show( 'The Ys', 'x', '', 'Station Inn' )( ( place ) => K.clip( place, 8 ) ), 'The Ys live at Station…' );
} );

test( 'the Oracle sets someone to find four of its places are three to six jumps from; failing that, challengeGoal\'s', () => {
	// Here everyone is a jump or two from Kyle and Justin, so nobody is that far: challengeGoal's pick, Vickie.
	assert.equal( K.oracleGoal( G, () => 0 ), VICKIE );
} );

test( 'a track opens as its song\'s view where a page charts a cut of it, else as itself', () => {
	const silver = G.pieces.find( ( p ) => p.kind === 'track' && p.song === 'Silver 44' ).id;
	assert.deepEqual( K.trackView( G, silver ), { m: silver } );
	const G2 = K.build( Object.assign( {}, GRAPH, { songcast: { QmS44: { song: 'Silver 44', on: [ 0 ], pickers: [ [ KYLE, 'banjo', 'banjo' ] ] } } } ) );
	assert.deepEqual( K.trackView( G2, silver ), { s: 'Silver 44', cut: 'QmS44' } );
} );

test( 'a challenge starts three or four jumps out, at a picker with a page where there is one', () => {
	// Vickie, by playing together: Molly 1, Kyle and Justin 2 (pages), Sam 3 (no page); Far and Choir only share records
	assert.deepEqual( K.challengeStart( G, VICKIE, () => 0 ), { from: SAM, par: 3 } );
	// three with pages in reach (Molly, Kyle, Justin): one of them, never Sam
	assert.deepEqual( K.challengeStart( G, VICKIE, () => 0.99, [ 1, 3 ] ), { from: MOLLY, par: 1 } );
	// two with pages are too few to choose among: everyone in reach, Sam too
	assert.deepEqual( K.challengeStart( G, VICKIE, () => 0, [ 2, 3 ] ), { from: KYLE, par: 2 } );
	assert.deepEqual( K.challengeStart( G, VICKIE, () => 0.99, [ 2, 3 ] ), { from: SAM, par: 3 } );
	// Molly: nobody three out, so the farthest there is: Sam, at 2
	assert.deepEqual( K.challengeStart( G, MOLLY, () => 0 ), { from: SAM, par: 2 } );
	assert.equal( K.challengeStart( G, LONE, () => 0 ), null );     // nobody leads to someone alone
	assert.equal( K.challengeStart( G, FAR, () => 0 ), null );      // nor to one who only shares a record
	// Choir only shares a record with Kyle and Justin: the record is a hop, but no jump
	assert.equal( K.hops( G, KYLE, CHOIR ), 1 );
	assert.equal( K.playedDistances( G, KYLE )[ CHOIR ], -1 );
} );

test( 'the way taken loses its loops, and says its songs that play', () => {
	const { way, steps } = K.wayOf( G, [ SAM, KYLE, MOLLY, KYLE, JUSTIN, MOLLY, VICKIE ] );
	assert.deepEqual( way, [ SAM, KYLE, JUSTIN, MOLLY, VICKIE ] );
	assert.deepEqual( steps.map( ( st ) => [ st.u, st.v, !!st.tie ] ), [ [ SAM, KYLE, true ], [ KYLE, JUSTIN, true ], [ JUSTIN, MOLLY, true ], [ MOLLY, VICKIE, true ] ] );
	assert.equal( K.wayOf( G, [ KYLE, LONE ] ).steps[ 0 ].tie, null );      // a name typed in: no line to it
	// a step further out is two jumps, by way of someone who played with both
	assert.equal( K.bridgeOf( G, SAM, MOLLY ), KYLE );
	assert.equal( K.bridgeOf( G, SAM, MOLLY, [ JUSTIN ] ), JUSTIN );
	assert.equal( K.bridgeOf( G, SAM, VICKIE ), undefined );
	// Silver 44 plays (an arthel record); A Duet has a cid but sits on a Discogs record, so it doesn't
	assert.deepEqual( K.wayPlays( G, steps ).map( ( x ) => x.song ), [ 'Silver 44' ] );
	assert.equal( K.wayPlays( G, steps )[ 0 ].to, '/rabbithole/?track=' + encodeURIComponent( 'QmSilver44/x y' ) );
} );

test( 'the same record without the same track is a tie, but not playing together', () => {
	const t = tie( KYLE, CHOIR );
	assert.equal( t.played, false );
	assert.equal( t.times, 0 );
	assert.equal( K.times( t ), 'same record' );
	assert.equal( K.together( t ), 'on 1 record together, tracks unknown' );      // said plainly, wherever the tie is worded
} );

test( 'a tie lists Permanent Releases first, then the newest', () => {
	assert.deepEqual( tie( KYLE, MOLLY ).ev.map( ( e ) => G.music[ e.m ].key ), [ 'lma:sgp', 'lma:old' ] );
	const mixed = K.summarize( 0, 1, [ { m: 2, how: 3, w: 1, songs: [] }, { m: 4, how: 2, w: 1, songs: [] }, { m: 3, how: 1, w: 1, songs: [] } ], G.music );
	assert.deepEqual( mixed.ev.map( ( e ) => G.music[ e.m ].tier ), [ 2, 1, 0 ] );
} );

test( 'the newest comes first, whichever way its source wrote the date', () => {
	const order = [ '2019-06-12', 'block 11908068', '3 April, 2024', '2025', 'block 23000000', '', 'sometime' ]
		.sort( ( x, y ) => K.roughly( y ) - K.roughly( x ) || 0 );
	assert.deepEqual( order.slice( 0, 5 ), [ 'block 23000000', '2025', '3 April, 2024', 'block 11908068', '2019-06-12' ] );
	assert.equal( K.roughly( '' ), -Infinity );
	// what Discogs doesn't know, it writes as 00: a month from its first day, a year from its first
	assert.ok( K.roughly( '2024-05-00' ) > K.roughly( '3 April, 2024' ) && K.roughly( '2024-05-00' ) < K.roughly( '2024-05-02' ) );
	assert.equal( K.roughly( '2024-00-00' ), K.roughly( '2024' ) );
} );

test( 'every tier counts toward how close two are; a Permanent Release counts for more toward who is named', () => {
	const full = tie( JUSTIN, MOLLY ), unknown = tie( JUSTIN, SAM );
	assert.equal( full.w, unknown.w );                              // as close as each other
	assert.ok( full.eff > unknown.eff );                            // but the Full Release is named before the unknown
	assert.ok( tie( KYLE, JUSTIN ).eff > full.eff );
} );

test( "a picker's company is who they played with, the closest first", () => {
	assert.deepEqual( K.company( G, KYLE ).map( ( c ) => NAMES[ c.id ] ), [ 'Justin', 'Molly', 'Sam' ] );
	assert.deepEqual( K.company( G, KYLE, true ).map( ( c ) => NAMES[ c.id ] ), [ 'Justin', 'Molly', 'Sam', 'Choir' ] );
	assert.deepEqual( K.company( G, LONE ), [] );
} );

test( 'who both have played with: those who played with both first, a route as strong as its weaker leg', () => {
	const m = K.mutuals( G, KYLE, JUSTIN );
	assert.deepEqual( m.map( ( x ) => NAMES[ x.id ] ), [ 'Molly', 'Sam', 'Choir' ] );
	assert.deepEqual( m.map( ( x ) => x.played ), [ true, true, false ] );
	assert.equal( m[ 0 ].w, 0.75 );                                 // Kyle–Molly 0.75, Molly–Justin 1: the weaker
	assert.equal( m[ 0 ].tier, K.FULL );                            // a route is as free as its least free leg
	assert.equal( m[ 0 ].ta, tie( KYLE, MOLLY ) );
	assert.equal( m[ 0 ].tb, tie( JUSTIN, MOLLY ) );
	assert.deepEqual( K.mutuals( G, JUSTIN, KYLE ).map( ( x ) => NAMES[ x.id ] ), [ 'Molly', 'Sam', 'Choir' ] );
	assert.equal( K.mutuals( G, JUSTIN, KYLE )[ 0 ].ta, tie( JUSTIN, MOLLY ) );
} );

// "Played most with" (Justin, #connectome, 23 Dec 2026): by how much of it there is, by the rule of the band's own list.
test( 'who a picker has played with most is by weight, a night once, and the graph\'s own order stays', () => {
	const shows = [ 1, 2, 3, 4, 5, 6, 7 ].map( ( d ) => [ 'lma:s' + d, 'show', 'Band', '2025-01-0' + d, 'Night ' + d, 2, '', '' ] );
	const g = K.build( {
		people: [ 'Cory', 'Maddie', 'Guest', 'Pal', 'Pressed', 'Shared' ].map( ( n ) => [ n, 0, '' ] ),
		music: [ ...shows, [ 'arthel:r', 'record', 'X', '2024', 'Free', 2, '', '' ], [ 'discogs:1', 'record', 'Y', '2024', 'Sold', 1, '', '' ] ],
		ties: [
			[ 0, 1, [ ...shows.map( ( x, i ) => [ i, 2, 0.2, [] ] ), [ 8, 3, 1, [ 'a', 'b', 'c', 'd', 'e', 'f' ] ] ] ],
			[ 0, 2, [ [ 7, 3, 1, [ 'a' ] ] ] ],
			[ 0, 3, [ [ 0, 2, 0.2, [] ], [ 7, 3, 1, [ 'a', 'b' ] ] ] ],
			[ 0, 4, [ [ 8, 3, 1, [ 'a', 'b' ] ] ] ],
			[ 0, 5, [ [ 8, 1, 1, [] ] ] ]
		]
	} );
	const said = ( l ) => l.map( ( c ) => g.people[ c.id ].name );
	assert.deepEqual( said( K.company( g, 0 ) ).slice( -2 ), [ 'Maddie', 'Pressed' ] );   // the freest first: one free track over seven nights
	const most = K.playedMost( g, 0 );
	assert.deepEqual( said( most ), [ 'Maddie', 'Pal', 'Guest', 'Pressed' ] );             // of two 3s, company()'s order
	assert.deepEqual( most.map( ( c ) => c.w.weight ), [ ( 7 + 6 * 1.5 ) * 1.5 * 1.25, ( 1 + 2 * 3 ) * 1.5, 3, 3 ] );
	assert.equal( K.weightSaid( most[ 0 ].w ), '7 shows and 6 studio tracks together.\nWeight 30: (7 + 6 \u00d7 1\u00bd) \u00d7 1\u00bd for both shows and tracks, \u00d7 1\u00bc for more than five of each.' );
	assert.equal( K.weightSaid( most[ 1 ].w ), '1 show and 2 copyleft studio tracks together.\nWeight about 11: (1 + 2 \u00d7 3) \u00d7 1\u00bd for both shows and tracks.' );
	assert.equal( K.weightSaid( most[ 2 ].w ), '1 copyleft studio track together.\nWeight 3: 1 \u00d7 3.' );
	// five of each is not more than five; and two tapes of one night weigh as one
	assert.equal( K.playedWeight( { music: g.music, whole: { 0: 9, 1: 9 } }, { ev: g.adj[ 0 ].get( 1 ).ev } ).shows, 6 );
	assert.equal( K.playedWeight( g, { ev: g.adj[ 0 ].get( 1 ).ev.filter( ( e ) => ![ 5, 6 ].includes( e.m ) ) } ).many, false );
	// drawn from the part shown first, still weighed by all of it
	const rows = { people: [ 'Cory', 'Maddie' ].map( ( n ) => [ n, 0, '' ] ), music: [ shows[ 0 ], [ 'discogs:2', 'record', 'ENG', '2025', 'A CD', 0, '', '' ] ],
		ties: [ [ 0, 1, [ [ 0, 2, 0.2, [] ], [ 1, 3, 1, [ 'a', 'b' ] ] ] ] ] };
	const part = K.build( K.shownPart( rows ) );
	assert.equal( K.playedMost( part, 1 )[ 0 ].w.weight, 1 );
	assert.equal( K.playedMost( part, 1, rows )[ 0 ].w.weight, ( 1 + 2 * 1.5 ) * 1.5 );
	assert.match( K.PLAYED_SAYS, /a show counts 1, a copyleft studio track 3, any other studio track 1\u00bd\./ );
} );

// Two ends, and between them: Abe, who sat in once with each, on tape; Zeke, on tape with both and close to one;
// Pressed, on tape with one and on four tracks of a CD with the other. Then two ways across three hops.
const FREE = K.build( {
	people: [ 'A', 'B', 'Abe', 'Zeke', 'Pressed', 'S', 'T', 'M1', 'N1', 'M2', 'N2' ].map( ( n ) => [ n, 0, '' ] ),
	music: [ [ 'lma:1', 'show', 'Band', '2025-01-01', 'A tape', 2, '', '' ], [ 'discogs:1', 'record', 'X', '2024', 'A CD', 1, '', '' ] ],
	ties: [
		[ 0, 2, [ [ 0, 2, 0.2, [] ] ] ], [ 1, 2, [ [ 0, 2, 0.2, [] ] ] ],
		[ 0, 3, [ [ 0, 2, 1, [] ] ] ], [ 1, 3, [ [ 0, 2, 0.2, [] ] ] ],
		[ 0, 4, [ [ 0, 2, 1, [] ] ] ], [ 1, 4, [ [ 1, 3, 4, [ 'a', 'b', 'c', 'd' ] ] ] ],
		[ 5, 7, [ [ 0, 2, 0.2, [] ] ] ], [ 7, 8, [ [ 0, 2, 0.2, [] ] ] ], [ 8, 6, [ [ 0, 2, 0.2, [] ] ] ],
		[ 5, 9, [ [ 0, 2, 1, [] ] ] ], [ 9, 10, [ [ 1, 3, 4, [ 'a', 'b', 'c', 'd' ] ] ] ], [ 10, 6, [ [ 0, 2, 1, [] ] ] ]
	]
} );
const free = ( list ) => list.map( ( x ) => FREE.people[ x.id === undefined ? x : x.id ].name );

test( 'a route Permanent on both legs is named before one with a less free leg, however much that one played', () => {
	const m = K.mutuals( FREE, 0, 1 );
	assert.ok( m[ 2 ].eff > m[ 0 ].eff, 'the CD route is the stronger, and still comes last' );
	assert.deepEqual( m.map( ( x ) => x.tier ), [ K.PERMANENT, K.PERMANENT, K.FULL ] );
	assert.deepEqual( free( m ), [ 'Zeke', 'Abe', 'Pressed' ] );    // and of two as strong, the one closer on its other leg
	assert.deepEqual( free( K.mutuals( FREE, 1, 0 ) ), [ 'Zeke', 'Abe', 'Pressed' ] );
} );

test( "in a picker's company, anyone on a Permanent Release with them comes before anyone who isn't", () => {
	assert.deepEqual( free( K.company( FREE, 1 ) ), [ 'Abe', 'Zeke', 'Pressed' ] );
	assert.ok( K.loudness( FREE.adj[ 1 ].get( 2 ) ) > K.loudness( FREE.adj[ 1 ].get( 4 ) ) );
	assert.ok( K.loudness( tie( KYLE, SAM ) ) > K.loudness( tie( KYLE, CHOIR ) ), 'playing together before sharing a record' );
} );

test( 'across three hops, a chain of Permanent Releases comes before a stronger one with a CD in it', () => {
	const r = K.routes( FREE, 5, 6 );
	assert.equal( r.hops, 3 );
	assert.deepEqual( r.chains.map( free ), [ [ 'S', 'M1', 'N1', 'T' ], [ 'S', 'M2', 'N2', 'T' ] ] );
} );

// A night nobody can keep a tape of (the build gives its tape the Full tier: connectome_graph.tier, a stream-only
// soundboard with no other tape of its night) is lower in priority too, and by the tier alone (Justin, by voice in
// #ramp, 11 Dec 2026, 20:27Z: "we are gonna show a downgraded line there, and we're gonna lower the priority of that
// connection"): it is one of the "other shows", after a Full studio track.
test( 'a way over a night nobody can keep comes after one over a night that can be kept, and after a Full studio track', () => {
	const g = K.build( {
		people: [ 'A', 'B', 'Kept', 'Board', 'Pressed' ].map( ( n ) => [ n, 0, '' ] ),
		music: [ [ 'lma:kept', 'show', 'Band', '1971-07-02', 'A night with a tape to keep', 2, '', '' ],
			[ 'lma:board', 'show', 'Band', '1971-08-06', 'A night only streamed', 1, '', '' ],
			[ 'discogs:1', 'record', 'X', '1971', 'A CD', 1, '', '' ] ],
		ties: [
			[ 0, 2, [ [ 0, 2, 0.2, [] ] ] ], [ 1, 2, [ [ 0, 2, 0.2, [] ] ] ],
			[ 0, 3, [ [ 1, 2, 1, [] ] ] ], [ 1, 3, [ [ 1, 2, 1, [] ] ] ],             // a duo each time: the closest there is
			[ 0, 4, [ [ 2, 3, 0.5, [ 'a' ] ] ] ], [ 1, 4, [ [ 2, 3, 0.5, [ 'a' ] ] ] ]
		]
	} );
	const named = ( list ) => list.map( ( x ) => g.people[ x.id === undefined ? x : x.id ].name );
	assert.deepEqual( named( K.mutuals( g, 0, 1 ) ), [ 'Kept', 'Pressed', 'Board' ] );
	assert.deepEqual( K.routes( g, 0, 1 ).chains.map( named ), [ [ 'A', 'Kept', 'B' ], [ 'A', 'Pressed', 'B' ], [ 'A', 'Board', 'B' ] ] );
	assert.deepEqual( named( K.company( g, 0 ) ), [ 'Kept', 'Pressed', 'Board' ] );
	assert.equal( K.tieShade( g.adj[ 0 ].get( 3 ), g.music ), 'fs' );            // and its line is the Full show's, ink
	assert.equal( K.tieShade( g.adj[ 0 ].get( 2 ), g.music ), 'ps' );
} );

// Presumed lineups (Justin, #connectome, 17 Dec 2026, 04:52Z: "let's do the 'presumed lineup' thing for now - it's
// better than listing nothing. Just make sure it's clearly marked where appropriate"): a show billed to a band whose
// tape names nobody in it, its members as the band's page has them, how 0 (tools/connectome_card.py presume).
test( 'a presumed tie is drawn dash and dot in ink, comes after every way of playing together, and says it is presumed', () => {
	const g = K.build( {
		people: [ 'Billy Strings', 'Brian Oberlin', 'Eric Langejans', 'Alex Hargreaves' ].map( ( n ) => [ n, 1, '' ] ),
		music: [ [ 'lma:fcb2026-08-28', 'show', 'Full Cord Bluegrass', '2026-08-28', 'Ionia', 2, '', '' ],
			[ 'lma:other', 'show', 'Billy Strings', '2025-01-01', 'Another night', 2, '', '' ] ],
		cast: [ [ [ 0, 'guitar' ], [ 1, 'mandolin, vocals' ], [ 2, 'guitar, vocals' ], [ 3, 'fiddle' ] ], [ [ 0, 'guitar' ], [ 3, 'fiddle' ] ] ],
		presumed: { 0: [ 'Full Cord', [ 1, 2 ] ] },
		ties: [
			[ 0, 1, [ [ 0, 0, 0.33, [] ] ] ],                              // Billy and Brian: presumed at Ionia, and no more
			[ 0, 3, [ [ 1, 2, 1, [] ], [ 0, 2, 0.33, [] ] ] ],               // Billy and Alex: the sources' word, twice
			[ 1, 2, [ [ 0, 0, 0.33, [] ] ] ]
		]
	} );
	const presumed = g.adj[ 0 ].get( 1 ), played = g.adj[ 0 ].get( 3 );
	assert.equal( K.tieShade( presumed, g.music ), 'pd' );                 // never gold, never green
	assert.equal( K.tieShade( played, g.music ), 'ps' );
	assert.equal( K.shade( g.music[ 0 ], K.PRESUMED ), 'pd' );
	assert.equal( presumed.played, false );
	assert.equal( presumed.presumed, 1 );
	assert.equal( presumed.looseRecords, 0 );
	assert.equal( K.together( presumed ), 'presumed on 1 show together: billed to a band, its lineup from the band\'s page' );
	assert.equal( K.times( presumed ), 'presumed' );
	assert.ok( K.loudness( played ) > K.loudness( presumed ) );
	// the show's card says who of it is presumed, and why
	const ionia = g.pieces.find( ( p ) => p.kind === 'show' && p.m === 0 );
	assert.deepEqual( K.presumedOn( g, 0 ), { band: 'Full Cord', who: new Set( [ 1, 2 ] ) } );
	assert.equal( K.presumedOn( g, 1 ), null );
	assert.ok( K.showSays( g, ionia ).includes( '2 of them presumed: billed to Full Cord, the tape names nobody in it, so its members are as Full Cord\'s page has them' ) );
	assert.ok( !K.showSays( g, g.pieces.find( ( p ) => p.kind === 'show' && p.m === 1 ) ).some( ( l ) => /presumed/.test( l ) ) );
	assert.equal( K.presumedWhy( g, 0, [ 0, 1, 2, 3 ] ), 'the tape names nobody in it' );
	assert.equal( K.presumedWhy( g, 1, [ 0, 3 ] ), '' );
} );

// A band that goes by its leader's name (Justin, #connectome, 18 Dec 2026, 21:24Z): its tape names him, as every tape of
// the band does, and the rest are there by the band's page. "The tape names nobody in it" was said of such a night.
test( 'a night of a band that goes by its leader\'s name says the tape names nobody in it but him', () => {
	const g = K.build( {
		people: [ 'Billy Strings', 'Billy Failing', 'Royal Masat', 'Sierra Hull' ].map( ( n ) => [ n, 1, '' ] ),
		music: [ [ 'lma:billystrings2025-05-15', 'show', 'Billy Strings', '2025-05-15', 'Chula Vista', 2, '', '' ] ],
		cast: [ [ [ 0, '' ], [ 1, 'banjo, vocals' ], [ 2, 'bass, vocals' ], [ 3, 'mandolin' ] ] ],
		presumed: { 0: [ 'Billy Strings (band)', [ 1, 2 ] ] },
		bands: [ [ 'Billy Strings (band)', 'regular', 0, '', [ 'Billy Strings' ],
			[ [ 0, 'guitar, vocals', '', '' ], [ 1, 'banjo, vocals', '2016-10-16', '' ], [ 2, 'bass, vocals', '2017-05-25', '' ] ], [ 0 ], [] ] ],
		ties: [ [ 0, 3, [ [ 0, 2, 0.25, [] ] ] ], [ 0, 1, [ [ 0, 0, 0.25, [] ] ] ], [ 0, 2, [ [ 0, 0, 0.25, [] ] ] ],
			[ 1, 2, [ [ 0, 0, 0.25, [] ] ] ], [ 1, 3, [ [ 0, 0, 0.25, [] ] ] ], [ 2, 3, [ [ 0, 0, 0.25, [] ] ] ] ]
	} );
	// the guest is nobody of the band, and the two presumed are not named: only the one the band goes by
	assert.equal( K.presumedWhy( g, 0, [ 0, 1, 2, 3 ] ), 'the tape names nobody in it but Billy Strings' );
	const night = g.pieces.find( ( p ) => p.kind === 'show' && p.m === 0 );
	assert.ok( K.showSays( g, night ).includes( '2 of them presumed: billed to Billy Strings (band), the tape names nobody in it but Billy Strings, so its members are as Billy Strings (band)\'s page has them' ) );
	// a band with no leader on the stage and no stint named reads as it did
	assert.equal( K.presumedWhy( g, 0, [ 1, 2, 3 ] ), 'the tape names nobody in it' );
	assert.equal( K.presumedWhy( g, 0, null ), 'the tape names nobody in it' );
} );

test( 'a hop drawn top to bottom has its rainbow to its right, the rows a name apart (Justin, 3 Dec 2026)', () => {
	const A = { x: 200, y: 100 }, B = { x: 200, y: 500 };
	const spots = K.hopLens( A, B, 9, 400, 12, 30, 108, 122 );
	assert.equal( spots.length, 4, 'as many as 400px takes at 108 apart, the first 30 out' );
	assert.deepEqual( spots.map( ( p ) => Math.round( p.y ) ), [ 300, 300, 300, 300 ], 'each at the hop\'s middle' );
	assert.ok( spots.every( ( p ) => p.x > A.x ), 'all to the right of the line' );
	assert.equal( Math.round( spots[ 0 ].x - A.x ), 30 );
	spots.slice( 1 ).forEach( ( p, i ) => assert.ok( p.x - spots[ i ].x >= 108 && p.x - spots[ i ].x <= 122, 'a name\'s width between rows' ) );
	assert.ok( spots[ 3 ].x - A.x <= 400, 'none past the room' );
	// its legs follow its arc: from the top end out to the bead, and back in to the bottom end
	const bow = K.arcBow( A, B, spots[ 1 ].h, 0, spots[ 1 ].t );
	assert.ok( bow.x > 0 && Math.abs( bow.y ) < 1e-9 );
	// asked as it always was, it is as it always was
	assert.deepEqual( K.hopLens( { x: 0, y: 0 }, { x: 300, y: 0 }, 3, 200 ), K.hopLens( { x: 0, y: 0 }, { x: 300, y: 0 }, 3, 200, 10, 30, 26, 30 ) );
	assert.deepEqual( K.hopLens( A, B, 0, 400, 12, 30, 108, 122 ), [] );
	assert.deepEqual( K.hopLens( A, B, 5, 20, 12, 30, 108, 122 ), [] );
} );

test( 'by way of a third picker: the first way to them, then the first way on', () => {
	// S(5) - M1(7) - N1(8) - T(6), and S - M2(9) - N2(10) - T
	assert.deepEqual( K.byWay( FREE, 5, 8, 6 ), { chain: [ 5, 7, 8, 6 ], spur: [], via: 8 } );
	assert.deepEqual( K.byWay( FREE, 5, 10, 6 ).chain, [ 5, 9, 10, 6 ] );
	assert.deepEqual( K.byWay( FREE, 6, 9, 5 ).chain, [ 6, 10, 9, 5 ] );
	// nobody in the middle: the first way across, as two names give it
	assert.deepEqual( K.byWay( FREE, 5, null, 6 ).chain, K.routes( FREE, 5, 6 ).chains[ 0 ] );
	assert.deepEqual( K.byWay( FREE, 5, undefined, 6 ).via, null );
	// no end: as far as the one in the middle
	assert.deepEqual( K.byWay( FREE, 5, 8, null ), { chain: [ 5, 7, 8 ], spur: [], via: 8 } );
	// one picker alone; and a middle or an end that is the start says nothing
	assert.deepEqual( K.byWay( FREE, 5, null, null ), { chain: [ 5 ], spur: [], via: null } );
	assert.deepEqual( K.byWay( FREE, 5, 5, 5 ).chain, [ 5 ] );
	assert.deepEqual( K.byWay( FREE, 5, 6, 6 ).chain, K.routes( FREE, 5, 6 ).chains[ 0 ] );
	assert.equal( K.byWay( FREE, null, 8, 6 ), null );
	assert.equal( K.byWay( FREE, 999, 8, 6 ), null );
} );

test( 'hubOf: the one picker every way passes, the one most of them name as their middle', () => {
	const way = ( chain, via = null, spur = [] ) => ( { chain, spur, via } );
	assert.equal( K.hubOf( [ way( [ 1, 5, 2 ], 5 ), way( [ 3, 5, 4 ], 5 ), way( [ 6, 5, 7, 8, 9 ], 5 ) ] ), 5 );   // three by way of one
	assert.equal( K.hubOf( [ way( [ 1, 5, 2 ], 5 ) ] ), null );                                 // one way: nothing to join
	assert.equal( K.hubOf( [ way( [ 1, 5, 2 ], 5 ), way( [ 3, 6, 4 ], 6 ) ] ), null );             // nobody on both
	assert.equal( K.hubOf( [ way( [ 1, 5, 7, 2 ], 7 ), way( [ 3, 5, 7, 4 ], 7 ) ] ), 7 );          // two on both: the one named
	assert.equal( K.hubOf( [ way( [ 1, 5, 7, 2 ] ), way( [ 3, 7, 5, 4 ] ) ] ), 5 );                // neither named: the first on the first way
	assert.equal( K.hubOf( [ way( [ 1, 2 ] ), way( [ 1, 3 ] ) ] ), 1 );                          // an end of both
	assert.equal( K.hubOf( [ way( [ 1, 5, 2 ], 5 ), way( [ 5 ] ) ] ), null );                    // one of them alone
	assert.equal( K.hubOf( [ way( [ 1, 5, 2 ], 9, [ 5, 9 ] ), way( [ 3, 5, 4 ], 5 ) ] ), null );   // a middle up a road off its way
} );

test( 'by way of a picker up a road of their own: the way turns where it would come back, and the road is a spur', () => {
	// from S to M1 by way of M2: M2 is reached from S, and the way on to M1 comes back through S
	const w = K.byWay( FREE, 5, 9, 7 );
	assert.deepEqual( w.chain, [ 5, 7 ] );
	assert.deepEqual( w.spur, [ 5, 9 ] );
	assert.equal( new Set( w.chain.concat( w.spur.slice( 1 ) ) ).size, 3, 'nobody is set down twice' );
	// a way that never doubles back has no spur, and nobody twice
	const clean = K.byWay( FREE, 7, 5, 10 );
	assert.deepEqual( clean.chain, [ 7, 5, 9, 10 ] );
	assert.deepEqual( clean.spur, [] );
} );

test( 'by way of someone the graph has no way to: which two it cannot join', () => {
	assert.equal( K.kindOf( { a: KYLE, x: [ [ KYLE, null, FAR ] ] } ), null, 'several ways at once are not kept as a graph yet' );
	assert.deepEqual( K.byWay( G, KYLE, LONE, FAR ), { chain: null, lost: [ KYLE, LONE ] } );
	assert.deepEqual( K.byWay( G, KYLE, FAR, LONE ), { chain: null, lost: [ FAR, LONE ] } );
	assert.deepEqual( K.byWay( G, KYLE, null, LONE ), { chain: null, lost: [ KYLE, LONE ] } );
} );

test( 'hops: a same-record tie is a hop; with no way, -1', () => {
	assert.equal( K.hops( G, KYLE, JUSTIN ), 1 );
	assert.equal( K.hops( G, KYLE, VICKIE ), 2 );
	assert.equal( K.hops( G, KYLE, FAR ), 3 );
	assert.equal( K.hops( G, KYLE, LONE ), -1 );
	assert.equal( K.routes( G, KYLE, LONE ), null );
} );

test( 'routes across three hops are chains from one end to the other, the strongest first', () => {
	const r = K.routes( G, KYLE, FAR );
	assert.equal( r.hops, 3 );
	assert.deepEqual( r.chains.map( ( c ) => c.map( ( id ) => NAMES[ id ] ) ), [ [ 'Kyle', 'Molly', 'Vickie', 'Far' ] ] );
	for ( const chain of r.chains ) {
		for ( let i = 0; i < chain.length - 1; i++ ) {
			assert.ok( tie( chain[ i ], chain[ i + 1 ] ), 'each hop is a tie' );
		}
	}
} );

// Another turn of the ways (Justin, #connectome, 4 Dec 2026, 07:48Z: "'others' ... doesn't cycle the hops that live on
// the bottom / left. But I'd really like to cycle those"). A to B, three hops: X1-Y1 the loudest, X2 by Y2 or Y3, and
// X3 only by Y1, who is on the first way.
test( 'another turn of the ways across: the first stays while the rest come round, then whoever it shut out takes the line', () => {
	const names = [ 'A', 'X1', 'X2', 'X3', 'Y1', 'Y2', 'Y3', 'B' ], m = [ 'lma:t', 'show', 'Band', '2020-01-01', 'A tape', 2, 'https://archive.org/details/t', '' ];
	const t = ( u, v, w ) => [ u, v, [ [ 0, 2, w, [] ] ] ];
	const g = K.build( { v: 1, built: '2026-12-04', month: '2026-12', featured: [], people: names.map( ( n ) => [ n, 0, '' ] ), music: [ m ], cast: [ [] ],
		ties: [ t( 0, 1, 9 ), t( 0, 2, 9 ), t( 0, 3, 9 ), t( 1, 4, 5 ), t( 2, 5, 3 ), t( 2, 6, 2 ), t( 3, 4, 2 ), t( 4, 7, 9 ), t( 5, 7, 9 ), t( 6, 7, 9 ) ], songs: {}, plays: {} } );
	const says = ( turn, want = 3 ) => K.routes( g, 0, 7, want, turn ).chains.map( ( c ) => c.slice( 1, -1 ).map( ( id ) => names[ id ] ).join( '>' ) );
	const r = K.routes( g, 0, 7 );
	assert.equal( r.turns, 3 );
	assert.deepEqual( says( 0 ), [ 'X1>Y1', 'X2>Y2' ], 'turn 0 is as it always was' );
	assert.deepEqual( r.others, [ [ 3 ], [ 6 ] ] );
	assert.deepEqual( says( 1 ), [ 'X1>Y1', 'X2>Y3' ], 'the first way stays; the next has someone new on it' );
	assert.deepEqual( K.routes( g, 0, 7, 3, 1 ).others, [ [ 3 ], [ 5 ] ], 'and whoever stepped off a way is a bead' );
	assert.deepEqual( says( 2 ), [ 'X3>Y1', 'X2>Y2' ], 'X3 is reached only through Y1: the first way gives up the line' );
	assert.deepEqual( says( 3 ), says( 0 ), 'and round to the first again' );
	// a column that draws one way: each turn is the next way down the line
	assert.deepEqual( [ 0, 1, 2, 3 ].map( ( i ) => says( i, 1 )[ 0 ] ), [ 'X1>Y1', 'X2>Y2', 'X3>Y1', 'X2>Y3' ] );
	assert.equal( K.routes( g, 0, 7, 1 ).turns, 4 );
	assert.equal( K.routes( g, 0, 1 ).turns, 1, 'one hop apart: nothing to turn' );
} );

// Ways longer than the shortest (Justin, #connectome, 18 Dec 2026, 17:59Z: "If two pickers have a single one-hop, I
// don't want to only see that (at least not most of the time), I also want to see the 2-hops and 3-hops"). A to B by
// M alone; by X and Y; by E and G; by P, Q and R; and by E, F and G, which is the way by E and G with a detour.
test( 'longer ways across: where the shortest are few, or asked for outright; none with a shortcut inside it', () => {
	const names = [ 'A', 'M', 'B', 'X', 'Y', 'P', 'Q', 'R', 'E', 'F', 'G', 'M2', 'M3' ], m = [ 'lma:t', 'show', 'Band', '2020-01-01', 'A tape', 2, 'https://archive.org/details/t', '' ];
	const t = ( u, v, w ) => [ u, v, [ [ 0, 2, w, [] ] ] ];
	const ties = [ t( 0, 1, 9 ), t( 1, 2, 9 ), t( 0, 3, 5 ), t( 3, 4, 5 ), t( 4, 2, 5 ), t( 0, 5, 3 ), t( 5, 6, 3 ), t( 6, 7, 3 ), t( 7, 2, 3 ),
		t( 0, 8, 2 ), t( 8, 9, 2 ), t( 9, 10, 2 ), t( 10, 2, 2 ), t( 8, 10, 2 ) ];
	const build = ( more ) => K.build( { v: 1, built: '2026-12-18', month: '2026-12', featured: [], people: names.map( ( n ) => [ n, 0, '' ] ), music: [ m ], cast: [ [] ],
		ties: ties.concat( more ), songs: {}, plays: {} } );
	const one = build( [] ), three = build( [ t( 0, 11, 8 ), t( 11, 2, 8 ), t( 0, 12, 7 ), t( 12, 2, 7 ) ] );
	const says = ( r ) => r.chains.map( ( c ) => c.slice( 1, -1 ).map( ( id ) => names[ id ] ).join( '>' ) );
	assert.deepEqual( says( K.routes( one, 0, 2 ) ), [ 'M' ], 'with nothing asked, as it always was' );
	const r = K.routes( one, 0, 2, 3, 0, { longer: 2 } );
	assert.deepEqual( says( r ), [ 'M', 'X>Y', 'P>Q>R' ], 'one shortest way: a way of each longer length beside it, the loudest of each' );
	assert.equal( r.hops, 2 );
	assert.equal( r.longer, 2 );
	assert.deepEqual( says( K.routes( one, 0, 2, 4, 0, { longer: 2 } ) ), [ 'M', 'X>Y', 'E>G', 'P>Q>R' ], 'a second of a length after one of each, and the shorter first' );
	assert.deepEqual( says( K.routes( one, 0, 2, 3, 0, { longer: 1 } ) ), [ 'M', 'X>Y', 'E>G' ] );
	assert.ok( !says( K.routes( one, 0, 2, 9, 0, { longer: 2 } ) ).includes( 'E>F>G' ), 'E, F and G is E and G with a detour: E has played with G' );
	// three shortest ways: not few
	assert.deepEqual( says( K.routes( three, 0, 2, 3, 0, { longer: 2 } ) ), [ 'M', 'M2', 'M3' ], 'as it comes, the longer stand only where the shortest are few' );
	const sure = K.routes( three, 0, 2, 3, 0, { longer: 2, sure: true } );
	assert.deepEqual( says( sure ), [ 'M', 'X>Y', 'P>Q>R' ], 'asked for outright, each longer length has a place' );
	assert.deepEqual( sure.others, [ [ 11, 12 ] ], 'and the shortest ways that gave theirs up are beads' );
	assert.deepEqual( says( K.routes( three, 0, 2, 3, 0, { longer: 1, sure: true } ) ), [ 'M', 'M2', 'X>Y' ] );
	// they come round with the turns
	const turn = ( i ) => says( K.routes( one, 0, 2, 2, i, { longer: 1 } ) );
	assert.deepEqual( [ turn( 0 ), turn( 1 ), turn( 2 ) ], [ [ 'M', 'X>Y' ], [ 'M', 'E>G' ], [ 'M', 'X>Y' ] ] );
	assert.equal( K.routes( one, 0, 2, 2, 0, { longer: 1 } ).turns, 2 );
	// the ways of one length alone, for two a hop or two apart
	const ways = ( g, n, want, skip, i ) => K.stretches( g, 0, 2, n, want, skip, i ).map( ( c ) => c.slice( 1, -1 ).map( ( id ) => names[ id ] ).join( '>' ) );
	assert.deepEqual( ways( one, 3, 2 ), [ 'X>Y', 'E>G' ] );
	assert.deepEqual( ways( one, 4, 2 ), [ 'P>Q>R' ] );
	assert.deepEqual( ways( one, 3, 2, [ 3 ] ), [ 'E>G' ], 'nobody of `skip` is on one' );
	assert.deepEqual( [ ways( one, 3, 1, [], 0 ), ways( one, 3, 1, [], 1 ), ways( one, 3, 1, [], 2 ) ], [ [ 'X>Y' ], [ 'E>G' ], [ 'X>Y' ] ] );
	assert.equal( K.stretches( one, 0, 2, 3, 1 ).turns, 2 );
	assert.deepEqual( ways( three, 3, 2 ), [ 'X>Y', 'E>G' ], 'one tied to both ends is on no longer way' );
	assert.deepEqual( ways( build( [ t( 0, 2, 9 ) ] ), 3, 1 ), [ 'X>Y' ], 'two with something of their own together have ways round it' );
	assert.deepEqual( ways( one, 9, 2 ), [], 'no way that long is looked for' );
} );

test( 'names are found whatever their case, and not found when they are not there', () => {
	assert.equal( K.find( G, ' kyle ' ), KYLE );
	assert.equal( K.find( G, 'Nobody' ), null );
	assert.equal( K.find( G, null ), null );
} );

test( 'a name typed without its accents finds the picker who has them, unless two fold alike', () => {
	// Justin, #connectome, 16 Dec 2026, 23:12Z: "can we have plain characters also match for characters with
	// diacritics? ie, 'Bela Fleck' matches Béla Fleck?"
	const g = K.build( { people: [ [ 'Béla Fleck', 1, 'banjo' ], [ 'Stéphane Grappelli', 1, 'fiddle' ], [ 'Ondra Kozák', 1, '' ],
		[ 'Ondra Kozak', 1, '' ], [ 'Tony Rice', 1, 'guitar' ] ], music: [], ties: [] } );
	assert.equal( K.find( g, 'Bela Fleck' ), 0 );
	assert.equal( K.find( g, ' bela fleck ' ), 0 );
	assert.equal( K.find( g, 'BÉLA FLECK' ), 0, 'and with its accents, in any case, as before' );
	assert.equal( K.find( g, 'stephane grappelli' ), 1 );
	assert.equal( K.find( g, 'Ondra Kozák' ), 2, 'as spelled, each is found' );
	assert.equal( K.find( g, 'ondra kozak' ), 3 );
	assert.equal( K.find( g, 'Ondra Kózak' ), null, 'spelled as neither, two fold alike: nobody, rather than the wrong one' );
	assert.equal( K.find( g, 'Bela Flec' ), null );
	assert.equal( K.plain( 'Béla Fleck' ), 'Bela Fleck' );
	assert.equal( K.plain( 'Siobhán Skates' ), 'Siobhan Skates' );
	assert.equal( K.plain( 'Tony Rice' ), 'Tony Rice' );
	assert.equal( K.folded( '  Jirka Hoření ' ), 'jirka horeni' );
	assert.deepEqual( [ ...K.foldedNames( [ [ 'Ondra Kozák', 'a' ], [ 'Ondra Kozak', 'b' ], [ 'Béla Fleck', 'c' ], [ 'béla fleck', 'c' ] ] ) ],
		[ [ 'ondra kozak', null ], [ 'bela fleck', 'c' ] ] );
} );

test( 'a date is read only where its shape is certain', () => {
	assert.equal( K.when( '2025-07-05' ), '5 Jul 2025' );
	assert.equal( K.when( 'block 11908068' ), 'block 11,908,068' );
	assert.equal( K.when( '3 April, 2024' ), '3 April, 2024' );
	assert.equal( K.when( '2025' ), '2025' );
	assert.equal( K.when( '2025-13-40' ), '2025-13-40' );
	assert.equal( K.when( '2024-05-00' ), 'May 2024' );             // Discogs: a month, no day
	assert.equal( K.when( '2024-00-00' ), '2024' );                 // and a year alone
	assert.equal( K.when( '' ), '' );
} );

test( 'music is named by what a reader would call it', () => {
	const [ record, show ] = tie( KYLE, JUSTIN ).ev;               // a Permanent studio track comes before a Permanent show
	assert.deepEqual( K.naming( G, record ), { glyph: 'track', short: 'Silver 44 +1', brief: 'Silver 44 +1', song: 'Silver 44', plus: ' +1', by: '', sur: '',
		long: '4masks', songs: [ 'Silver 44', 'Victory' ] } );
	assert.equal( K.naming( G, show ).short, 'Hello Decentralization · 2021' );     // its title, and its year (a block of March 2021)
	const tape = K.naming( G, tie( KYLE, MOLLY ).ev[ 0 ] );
	// a show says its night wherever it's named, so it is never taken for a band (Justin, #connectome, 15 Nov 2026)
	assert.deepEqual( [ tape.glyph, tape.short, tape.brief, tape.who, tape.day ],
		[ 'show', 'Sam Grisman Project · 2025', 'Sam Grisman Project · 2025', 'Sam Grisman Project', '5 Jul 2025' ] );
	assert.equal( K.naming( G, tie( KYLE, CHOIR ).ev[ 0 ] ).glyph, 'record' );
	assert.equal( K.naming( G, tie( KYLE, CHOIR ).ev[ 0 ] ).long, 'Alison Brown – Safe, Sensible And Sane (2025)' );
	assert.equal( K.clip( 'Leftover Salmon', 9 ), 'Leftover…' );
	assert.equal( K.clip( 'Short', 9 ), 'Short' );
} );

/* ---- where things go ---- */

const inside = ( p, W, H, pad = 8 ) => p.x >= pad && p.x <= W - pad && p.y >= pad && p.y <= H - pad;

test( "the ends move in to leave room for their names", () => {
	const plain = K.rainbow( { W: 1020, H: 660, strands: [] } );
	const roomy = K.rainbow( { W: 1020, H: 660, strands: [], la: 200, lb: 60 } );
	assert.ok( roomy.A.x > plain.A.x && roomy.A.x >= 200 );
	assert.equal( roomy.B.x, plain.B.x );
	assert.equal( plain.A.y, 330 );
	assert.equal( plain.B.y, 330 );
} );
test( 'one picker and their company: nobody at noon or at six, everyone in the frame', () => {
	for ( const [ W, H, n ] of [ [ 1020, 660, 8 ], [ 700, 520, 6 ], [ 390, 330, 4 ] ] ) {
		const lay = K.ego( { W, H, named: n, dots: 60 } );
		assert.equal( lay.named.length, n );
		assert.ok( lay.named.every( ( p ) => inside( p, W, H ) ), `${ W }x${ H }` );
		assert.ok( lay.named.every( ( p ) => Math.abs( p.x - lay.C.x ) > 8 ), 'nobody straight above or below' );
		assert.ok( lay.dots.every( ( p ) => inside( p, W, H ) ) );
		assert.ok( lay.dots.every( ( p ) => lay.named.every( ( q ) => Math.hypot( p.x - q.x, p.y - q.y ) > 24 ) ), 'no dot on a name\'s picker' );
	}
	const few = K.ego( { W: 1020, H: 660, named: 8, dots: 5 } );
	assert.equal( few.dots.length, 5 );
	const xs = few.dots.map( ( p ) => p.x );
	assert.ok( Math.max( ...xs ) - Math.min( ...xs ) > 300, 'a few dots are spread round, not bunched' );
} );

test( 'a hop has a rainbow of its own: those tied to both its ends, each on an arc over it (Justin, 29 Nov 2026)', () => {
	const A = { x: 400, y: 300 }, B = { x: 660, y: 300 };
	const three = K.hopLens( A, B, 3, 200 );
	assert.deepEqual( three.map( ( p ) => [ p.row, p.h, p.t, p.x, p.y ] ), [ [ 0, 30, 0.5, 530, 270 ], [ 1, 60, 0.5, 530, 240 ], [ 2, 90, 0.5, 530, 210 ] ] );   // 30 apart with room to spare, all over the line
	const many = K.hopLens( A, B, 40, 200 );
	assert.equal( many.length, 7 );                                           // 26px a row at the least: (200 - 30) / 26, and the first
	assert.ok( many.every( ( p, i ) => !i || Math.abs( many[ i - 1 ].y - p.y - ( 170 / 6 ) ) < 1e-9 ) );      // spread over the room there is
	assert.ok( many.every( ( p ) => p.h <= 200 && p.y < A.y ) );
	assert.equal( K.hopLens( A, B, 40, 400 ).length, 10 );                    // ten at most
	assert.equal( K.hopLens( A, B, 40, 400, 4 ).length, 4 );
	assert.equal( K.hopLens( A, B, 5, 40 ).length, 1 );                       // room for the first row only
	assert.deepEqual( K.hopLens( A, B, 5, 29 ), [] );                         // no room clear of what the hop says
	assert.deepEqual( K.hopLens( A, B, 0, 200 ), [] );
} );

test( 'the straight line may take more room over itself than under: the other strands stand clear of it on that side', () => {
	const strand = () => ( { half: 16, marks: [ { r: 9, w: 60 } ] } );
	const ask = ( first ) => K.rainbow( { W: 1100, H: 700, la: 80, lb: 80, fill: 1, strands: [ first, strand(), strand() ] } ).strands.map( ( st ) => st.h );
	assert.deepEqual( ask( { half: 34, marks: [] } ), [ 0, 50, -50 ] );
	assert.deepEqual( ask( { half: 34, over: 150, marks: [] } ), [ 0, -50, -82 ] );      // both go under, where there is less taken
	const up = K.rainbow( { W: 1100, H: 700, la: 80, lb: 80, fill: 1, strands: [ { half: 34, over: 150, marks: [] }, ...Array.from( { length: 12 }, strand ) ] } ).strands.filter( Boolean ).map( ( st ) => st.h );
	assert.ok( up.filter( ( h ) => h > 0 ).every( ( h ) => h >= 150 + 16 ) );          // none inside the room asked for over the line
	assert.ok( up.some( ( h ) => h > 0 ) );
} );

test( 'chains of three hops: each chain a row, the first along the middle', () => {
	const lay = K.ladder( { W: 1020, H: 660, hops: 3, chains: 3 } );
	assert.equal( lay.at( 0, 1 ).y, lay.A.y );
	assert.ok( lay.at( 1, 1 ).y < lay.A.y && lay.at( 2, 1 ).y > lay.A.y );
	assert.ok( lay.A.x < lay.at( 0, 1 ).x && lay.at( 0, 1 ).x < lay.at( 0, 2 ).x && lay.at( 0, 2 ).x < lay.B.x );
	assert.deepEqual( lay.at( 0, 3 ), lay.B );
} );

test( 'ways across by two pickers: every hop played, no picker on two ways, none of those asked to be left out', () => {
	const G = K.build( GRAPH );
	const got = K.ways( G, SAM, VICKIE );                         // Sam, Kyle or Justin, Molly, Vickie: Molly is on both, so one way
	assert.equal( got.length, 1 );
	assert.equal( got[ 0 ][ 0 ], SAM );
	assert.ok( [ KYLE, JUSTIN ].includes( got[ 0 ][ 1 ] ) );
	assert.deepEqual( got[ 0 ].slice( 2 ), [ MOLLY, VICKIE ] );
	assert.deepEqual( K.ways( G, SAM, VICKIE, 4, [ MOLLY ] ), [] );
	assert.deepEqual( K.ways( G, SAM, FAR ), [] );                // Vickie and Far only share a record: not a hop of a way
	assert.deepEqual( K.ways( G, SAM, VICKIE, 0 ), [] );
	// another turn (Justin, 4 Dec 2026): Sam's other way to Molly comes round, then the first again
	assert.equal( got.turns, 2 );
	const next = K.ways( G, SAM, VICKIE, 4, [], 1 );
	assert.deepEqual( [ got[ 0 ][ 1 ], next[ 0 ][ 1 ] ].sort(), [ KYLE, JUSTIN ].sort() );
	assert.deepEqual( K.ways( G, SAM, VICKIE, 4, [], 2 ), got );
	assert.equal( K.ways( G, SAM, FAR ).turns, 1 );
} );

test( 'an arc between two pickers: it starts at one, ends at the other, and stands as high as asked at its middle', () => {
	const A = { x: 100, y: 300 }, B = { x: 900, y: 300 };
	assert.deepEqual( K.onArc( A, B, 120, 0 ), A );
	assert.deepEqual( K.onArc( A, B, 120, 1 ), B );
	assert.deepEqual( K.onArc( A, B, 120, 0.5 ), { x: 500, y: 180 } );
	assert.deepEqual( K.onArc( A, B, -80, 0.5 ), { x: 500, y: 380 } );
	// A stretch of it, drawn as a line bowed from the middle of its ends, lies on the arc.
	for ( const [ t1, t2 ] of [ [ 0, 1 ], [ 0.2, 0.7 ], [ 0.5, 1 ] ] ) {
		const p = K.onArc( A, B, 120, t1 ), q = K.onArc( A, B, 120, t2 ), bow = K.arcBow( A, B, 120, t1, t2 );
		const c = { x: ( p.x + q.x ) / 2 + bow.x, y: ( p.y + q.y ) / 2 + bow.y }, on = K.onArc( A, B, 120, ( t1 + t2 ) / 2 );
		assert.ok( Math.abs( ( p.x + 2 * c.x + q.x ) / 4 - on.x ) < 1e-9 && Math.abs( ( p.y + 2 * c.y + q.y ) / 4 - on.y ) < 1e-9 );
	}
	// Standing up (a phone's ladder), it bows to the side.
	assert.deepEqual( K.onArc( { x: 200, y: 50 }, { x: 200, y: 450 }, 60, 0.5 ), { x: 260, y: 250 } );
} );

test( 'the rainbow between two pickers: the first strand straight, the rest over and under by turns, nothing on anything', () => {
	const name = { r: 14, w: 110 }, bead = { r: 5, w: 70, small: true };
	const strands = [ { half: 15, marks: [ { pill: true, w: 150 } ] }, { half: 3, marks: [] }, { half: 3, marks: [] } ]
		.concat( Array.from( { length: 10 }, () => ( { half: 15, marks: [ name ] } ) ), Array.from( { length: 8 }, () => ( { half: 6.5, marks: [ bead ] } ) ),
			[ { half: 15, marks: [ name, name ] } ] );
	const lay = K.rainbow( { W: 1100, H: 700, la: 80, lb: 80, strands, names: { a: { w: 120, side: 'left' }, b: { w: 120, side: 'right' } } } );
	assert.equal( lay.strands.length, strands.length );
	assert.ok( lay.strands.every( Boolean ) );
	assert.equal( lay.strands[ 0 ].h, 0 );
	assert.deepEqual( lay.strands[ 0 ].marks.map( ( m ) => m.t ), [ 0.5 ] );
	const hs = lay.strands.map( ( st ) => st.h );
	assert.equal( new Set( hs ).size, hs.length );                 // no two at one height: no two cross
	assert.ok( hs.some( ( h ) => h > 0 ) && hs.some( ( h ) => h < 0 ) );
	assert.ok( Math.abs( hs.filter( ( h ) => h > 0 ).length - hs.filter( ( h ) => h < 0 ).length ) <= 2 );
	assert.ok( hs.every( ( h ) => Math.abs( h ) <= 350 - 18 ) );
	for ( const st of lay.strands ) {
		for ( const m of st.marks ) {
			assert.ok( m.x > 0 && m.x < 1100 && m.y > 0 && m.y < 700 );
			assert.deepEqual( { x: m.x, y: m.y }, K.onArc( lay.A, lay.B, st.h, m.t ) );
		}
	}
	const named = lay.strands.flatMap( ( st ) => st.marks ).filter( ( m ) => m.named ).length;
	assert.ok( named >= 16, 'most have their names: ' + named );
	const two = lay.strands[ lay.strands.length - 1 ].marks;      // two on one strand: in order, each name on the side away from the other
	assert.ok( two[ 0 ].t < two[ 1 ].t );
	assert.deepEqual( two.map( ( m ) => m.at ), [ 'left', 'right' ] );
	for ( let i = 0; i < lay.taken.length; i++ ) {                // every box set down is clear of every other
		for ( let j = i + 1; j < lay.taken.length; j++ ) {
			const p = lay.taken[ i ], q = lay.taken[ j ];
			assert.ok( !( p.x1 < q.x2 && p.x2 > q.x1 && p.y1 < q.y2 && p.y2 > q.y1 ), `boxes ${ i } and ${ j }` );
		}
	}
} );

test( 'a rainbow with more strands than the frame holds leaves the outermost out; with few, they spread to fill it', () => {
	const many = Array.from( { length: 40 }, () => ( { half: 15, marks: [ { r: 9, w: 90 } ] } ) );
	const full = K.rainbow( { W: 900, H: 500, strands: many } );
	const drawn = full.strands.filter( Boolean );
	assert.ok( drawn.length < 40 && drawn.length >= 14 );
	assert.ok( full.strands.slice( drawn.length ).every( ( st ) => st === null ) );
	assert.ok( drawn.every( ( st ) => Math.abs( st.h ) + 15 <= 250 - 18 + 0.5 ) );
	const few = Array.from( { length: 5 }, () => ( { half: 15, marks: [ { r: 9, w: 90 } ] } ) );
	const tight = K.rainbow( { W: 900, H: 500, strands: few } ), spread = K.rainbow( { W: 900, H: 500, strands: few, fill: 3 } );
	assert.deepEqual( tight.strands.map( ( st ) => st.h ), [ 0, 30, -30, 60, -60 ] );
	assert.ok( spread.strands.every( Boolean ) );
	assert.equal( spread.strands[ 1 ].h, 90 );                    // three times as far apart, and no further
	assert.ok( Math.max( ...K.rainbow( { W: 900, H: 300, strands: few, fill: 3 } ).strands.map( ( st ) => Math.abs( st.h ) ) ) <= 150 - 18 );
	// A picker in a chain keeps to their own hop, where the frame says where that is.
	const at = K.rainbow( { W: 900, H: 500, strands: [ { half: 15, marks: [ { r: 9, w: 0 }, { r: 9, w: 0 } ], at: [ 1 / 3, 2 / 3 ] } ] } ).strands[ 0 ].marks;
	assert.deepEqual( at.map( ( m ) => m.t ), [ 1 / 3, 2 / 3 ] );
} );

test( "a track plays in Rabbithole only from a record cryptograss cut itself", () => {
	const G = K.build( GRAPH );
	assert.equal( K.playOf( G, G.music[ 0 ], 'Silver 44' ), '/rabbithole/?track=QmSilver44%2Fx%20y' );   // the CID, safe in an address
	assert.equal( K.playOf( G, G.music[ 0 ], 'Victory' ), '' );                // its song page names no track
	assert.equal( K.playOf( G, G.music[ 2 ], 'A Duet' ), '' );                 // another label's record: not the same recording
	assert.equal( K.playOf( G, G.music[ 5 ], 'Silver 44' ), '' );              // cryptograss's own show: a tape, not the cut
	// a taper's tape plays from the tape: another recording than the cut, named whole, with the song asked for
	assert.equal( K.playOf( G, G.music[ 1 ], 'Silver 44' ), '/rabbithole/?track=archive.org%2Fsgp&song=Silver%2044' );
	const bare = K.build( Object.assign( {}, GRAPH, { plays: undefined } ) );  // a graph.json from before there were any
	assert.equal( K.playOf( bare, bare.music[ 0 ], 'Silver 44' ), '' );
} );

test( "a song cut on two of our records plays the cut on the record it's pressed on, not the page's first", () => {
	const music = MUSIC.concat( [ [ 'arthel:vowel sounds', 'record', '', '', 'Vowel Sounds', 2, 'gh/barlows.yaml', '/wiki/Vowel_Sounds' ] ] );
	const VS = music.length - 1;
	const graph = ( songcast ) => K.build( Object.assign( {}, GRAPH, { music, cast: music.map( () => [] ), songcast,
		plays: { 'Barlows Jig': 'QmFourMasks' } } ) );                         // the graph's name for it; the page's first cut
	const fourMasks = { song: "Barlow's Jig", on: [ 0 ] };
	let G = graph( { QmFourMasks: fourMasks, QmVowel: { song: "Barlow's Jig", on: [ VS ] } } );
	assert.equal( K.playOf( G, G.music[ VS ], 'Barlows Jig' ), '/rabbithole/?track=QmVowel' );       // Justin's press, 21 Dec
	assert.equal( K.playOf( G, G.music[ 0 ], 'Barlows Jig' ), '/rabbithole/?track=QmFourMasks' );
	// its cut here has no track yet: nothing plays, rather than the other record's
	G = graph( { QmFourMasks: fourMasks, "arthel:vowel sounds|Barlow's Jig": { song: "Barlow's Jig", on: [ VS ] } } );
	assert.equal( K.playOf( G, G.music[ VS ], 'Barlows Jig' ), '' );
	assert.equal( K.playOf( G, G.music[ 0 ], 'Barlows Jig' ), '/rabbithole/?track=QmFourMasks' );
	// no cut stated here, and the track the page names is another record's: nothing either
	G = graph( { QmFourMasks: fourMasks } );
	assert.equal( K.playOf( G, G.music[ VS ], 'Barlows Jig' ), '' );
} );

test( 'a name is moved only as far as keeps it in its room', () => {
	assert.equal( K.nudge( 100, 40, 6, 384 ), 0 );                             // it fits where it is
	assert.equal( K.nudge( 30, 40, 6, 384 ), 16 );                             // off the left edge: in by what it lacks
	assert.equal( K.nudge( 370, 40, 6, 384 ), -26 );                           // off the right
	assert.equal( K.nudge( 76, 85, 6, 175 ), 14.5 );                           // an end's long name, kept to its own half
	assert.equal( K.nudge( 76, 120, 6, 175 ), 14.5 );                          // wider than its room: the middle of the room
} );

test( 'in a narrow upright frame the ladder stands up: a at the top, b at the bottom, the other chains beside', () => {
	const lay = K.ladder( { W: 390, H: 540, hops: 3, chains: 3, la: 40, lb: 40 } );
	assert.equal( lay.upright, true );
	assert.ok( lay.A.x === lay.B.x && lay.A.y < 80 && lay.B.y > 460 );
	const lit = [ 1, 2 ].map( ( level ) => lay.at( 0, level ) );
	assert.ok( lit.every( ( p ) => p.x === lay.A.x ) );                         // the first chain: straight down between them
	assert.ok( lay.A.y < lit[ 0 ].y && lit[ 0 ].y < lit[ 1 ].y && lit[ 1 ].y < lay.B.y );
	assert.ok( Math.abs( ( lit[ 1 ].y - lit[ 0 ].y ) - ( lit[ 0 ].y - lay.A.y ) ) <= 1 );   // a hop a rung, evenly (to the pixel)
	assert.ok( 390 - lay.A.x >= 190 );                                          // room beside it for a name
	for ( const c of [ 1, 2 ] ) {
		const p = lay.at( c, 1 );
		assert.ok( p.x < lay.at( c - 1, 1 ).x && p.x >= 22 && p.y === lit[ 0 ].y, `chain ${ c } at ${ p.x }` );
	}
	assert.equal( K.ladder( { W: 844, H: 390, hops: 3, chains: 2, la: 40, lb: 40 } ).upright, undefined );   // a phone on its side
	assert.equal( K.ladder( { W: 1100, H: 700, hops: 3, chains: 3, la: 40, lb: 40 } ).upright, undefined );
} );

/* ---- inside out: the music as the circles, the pickers as the lines ---- */

const SILVER = K.findPiece( G, 'arthel:4masks', 'Silver 44' ), VICTORY = K.findPiece( G, 'arthel:4masks', 'Victory' );
const called = ( id ) => K.called( G, G.pieces[ id ] ).name;

test( 'a piece is a show, a record, or a track where the sources say who is on it', () => {
	assert.equal( G.pieces.length, MUSIC.length + 5 );
	assert.deepEqual( G.pieces.slice( 0, MUSIC.length ).map( ( p ) => p.kind ), [ 'record', 'show', 'record', 'record', 'show', 'show' ] );
	assert.deepEqual( [ G.pieces[ SILVER ].kind, G.pieces[ SILVER ].song, G.pieces[ SILVER ].cast ], [ 'track', 'Silver 44', [ KYLE, JUSTIN ] ] );
	const [ record, show ] = tie( KYLE, JUSTIN ).ev;
	assert.equal( K.pieceFor( G, record ), SILVER );                 // the first track named, of the two they share
	assert.equal( K.pieceFor( G, show ), 5 );
	assert.equal( K.pieceFor( G, tie( KYLE, CHOIR ).ev[ 0 ] ), 2 );  // no source says which track: the record whole
} );

test( "a picker's pieces: the tracks they're on, and a record whole only where no source says which track", () => {
	assert.deepEqual( G.on[ KYLE ].slice().sort( ( x, y ) => x - y ), [ 1, 2, 4, 5, SILVER, VICTORY ] );   // 4masks by its tracks; Alison Brown's record whole
	assert.ok( !G.on[ JUSTIN ].includes( 0 ) && !G.on[ JUSTIN ].includes( 2 ) );
	assert.deepEqual( G.on[ LONE ], [] );
} );

test( 'a piece is found by its key, and a track by its song; a song nobody is named on finds the record', () => {
	assert.equal( K.findPiece( G, 'arthel:4masks' ), 0 );
	assert.equal( G.pieces[ K.findPiece( G, 'arthel:4masks', 'Victory' ) ].song, 'Victory' );
	assert.equal( K.findPiece( G, 'arthel:4masks', 'Not On It' ), 0 );
	assert.equal( K.findPiece( G, 'nope' ), null );
} );

test( 'a night that goes by arthel\'s key answers to its show page\'s key too', () => {
	// graph.json's aka (tools/connectome_store.py one_night): Template:Show's link says ?m=wiki:Show:…
	const g = K.build( { ...GRAPH, aka: { 'wiki:Show:HelloDecentralization-1': 5, 'wiki:Show:Lost-1': 99, 'wiki:Show:Odd-1': 'x', 'wiki:Show:Under-1': -1 } } );
	assert.equal( K.findPiece( g, 'wiki:Show:HelloDecentralization-1' ), K.findPiece( g, 'arthel:show:0-1' ) );
	assert.equal( g.pieces[ K.findPiece( g, 'wiki:Show:HelloDecentralization-1' ) ].m, 5 );
	assert.deepEqual( [ ...g.aka.keys() ], [ 'wiki:Show:HelloDecentralization-1' ] );   // a place the graph has no music at is dropped
	assert.equal( K.findPiece( g, 'wiki:Show:Lost-1' ), null );
	assert.equal( K.findPiece( g, 'wiki:Show:Odd-1' ), null );
	assert.equal( K.findPiece( G, 'wiki:Show:HelloDecentralization-1' ), null );      // a graph that says no such thing
	assert.equal( G.aka.size, 0 );
	// such a night keeps "I was there": the way to its own page, which the night under the page's key had
	assert.equal( g.music[ 5 ].showPage, 'Show:HelloDecentralization-1' );
	const at = K.thereAt( g.music[ 5 ] );
	assert.equal( at.page, 'Show:HelloDecentralization-1' );
	assert.deepEqual( Object.fromEntries( new URLSearchParams( at.write.split( '?' )[ 1 ] ) ), { title: 'Show:HelloDecentralization-1', showreport: 'remember' } );
	assert.equal( K.thereAt( G.music[ 5 ] ), null );                                 // one of ours with no page: justinholmes.com's, as before
} );

test( 'a piece is called what a reader would call it', () => {
	// no artist said for the record: the record under the cut's name
	assert.deepEqual( K.called( G, G.pieces[ SILVER ] ), { glyph: 'track', name: 'Silver 44', sub: '4masks', on: '4masks', long: '4masks' } );
	assert.deepEqual( [ K.called( G, G.pieces[ 1 ] ).name, K.called( G, G.pieces[ 1 ] ).sub ], [ 'Sam Grisman Project', 'live · 5 Jul 2025' ] );    // a show always says it is one
	assert.deepEqual( [ K.called( G, G.pieces[ 5 ] ).name, K.called( G, G.pieces[ 5 ] ).sub ], [ 'Hello Decentralization', 'live · 2021' ] );   // a block is said as its year
	assert.deepEqual( [ K.called( G, G.pieces[ 2 ] ).name, K.called( G, G.pieces[ 2 ] ).sub ], [ 'Safe, Sensible And Sane', 'Alison Brown · 2025' ] );
} );

test( 'where a piece leads: each named piece by a different set of its pickers, the freest first', () => {
	const L = K.leads( G, SILVER );
	assert.deepEqual( L.cast, [ KYLE, JUSTIN ] );                    // whoever is on the most comes first
	// A Permanent studio track first: the other one of the same record, which both are on. Then Kyle alone, to the
	// newest tape; then Justin alone, to a Full Release. Their show together says nothing the track hasn't.
	assert.deepEqual( L.named.map( ( n ) => [ called( n.id ), n.via ] ),
		[ [ 'Victory', [ KYLE, JUSTIN ] ], [ 'Sam Grisman Project', [ KYLE ] ], [ 'A Duet', [ JUSTIN ] ] ] );
	const sets = L.named.map( ( n ) => n.via.slice().sort().join() );
	assert.equal( new Set( sets ).size, sets.length );
	// The rest are counted behind them: their show together, an older tape, a stream's track, a record whole.
	assert.deepEqual( L.rest.map( ( r ) => called( r.id ) ), [ 'Hello Decentralization', 'Sam Bush Band', 'Unknown', 'Safe, Sensible And Sane' ] );
	assert.deepEqual( L.rest[ 0 ].via, [ KYLE, JUSTIN ] );
} );

test( 'the pickers the reader came by are asked first, and the piece they came from stays', () => {
	const L = K.leads( G, SILVER, 6, [ JUSTIN ] );
	assert.deepEqual( L.cast, [ JUSTIN, KYLE ] );
	assert.equal( L.named[ 0 ].via[ 0 ], JUSTIN );
	const kept = K.leads( G, SILVER, 6, [ JUSTIN ], [ VICTORY ] );
	assert.deepEqual( [ kept.named[ 0 ].id, kept.named[ 0 ].via ], [ VICTORY, [ JUSTIN, KYLE ] ] );
	assert.equal( K.leads( G, SILVER, 2 ).named.length, 2 );
} );

test( "a record's own tracks aren't somewhere it leads; another track of the same record is where a track leads", () => {
	const whole = K.leads( G, 0 );
	assert.ok( !whole.named.concat( whole.rest ).some( ( x ) => G.pieces[ x.id ].m === 0 ) );
	assert.ok( K.leads( G, SILVER ).named.concat( K.leads( G, SILVER ).rest ).some( ( x ) => x.id === VICTORY ) );
	assert.deepEqual( K.leads( G, K.findPiece( G, 'arthel:show:0-1' ) ).cast, [ KYLE, JUSTIN ] );
} );

test( 'one night is one piece, however many tapers taped it; a show with a name is called by it', () => {
	const g = K.build( { people: [ [ 'A', 1, '' ], [ 'B', 1, '' ], [ 'C', 0, '' ] ], music: [
		[ 'lma:band2025-06-14.akg', 'show', 'The Band', '2025-06-14', 'The Band Live at The Hall on 2025-06-14', 2, 'https://archive.org/details/akg', '' ],
		[ 'lma:band2025-06-14.mv88', 'show', 'The Band', '2025-06-14', 'The Band Live at The Hall on 2025-06-14', 2, 'https://archive.org/details/mv88', '' ],
		[ 'arthel:show:0-9', 'show', '', 'block 15735471', 'devcon VI night 1', 2, 'gh/show.yaml', '' ] ],
	cast: [ [ [ 0, 'guitar' ], [ 1, '' ] ], [ [ 1, 'banjo' ], [ 2, '' ] ], [ [ 0, '' ], [ 2, '' ] ] ],
	ties: [ [ 0, 1, [ [ 0, 2, 1, [] ] ] ], [ 1, 2, [ [ 1, 2, 1, [] ] ] ], [ 0, 2, [ [ 2, 2, 1, [] ] ] ] ] } );
	assert.deepEqual( g.whole, [ 0, 0, 2 ] );
	assert.deepEqual( [ g.pieces[ 0 ].cast, g.pieces[ 0 ].also, g.pieces[ 1 ].cast ], [ [ 0, 1, 2 ], [ 1 ], [] ] );
	assert.equal( K.pieceFor( g, g.adj[ 1 ].get( 2 ).ev[ 0 ] ), 0 );
	assert.equal( K.findPiece( g, 'lma:band2025-06-14.mv88' ), 0 );
	assert.deepEqual( K.leads( g, 0 ).named.map( ( n ) => n.id ), [ 2 ] );    // the other tape of the night isn't somewhere else
	const own = K.naming( g, g.adj[ 0 ].get( 2 ).ev[ 0 ] );
	assert.deepEqual( [ own.short, own.brief, own.long ], [ 'devcon VI night 1 · 2022', 'devcon VI night 1 · 2022', 'block 15,735,471' ] );   // no band said; its year, the block in its line
} );

test( "a show's stage: each thing two of it share besides that night is a strand, freest first, a record once", () => {
	// Justin, #connectome, 27 Nov 2026, 02:13Z: Kyle's show "still looks very bare ... Rainbow graphs between the existing pickers might help?"
	const g = K.build( { people: [ [ 'A', 1, '' ], [ 'B', 1, '' ] ], music: [
		[ 'lma:a2026-11-23', 'show', 'A', '2026-11-23', 'A Live at Dees on 2026-11-23', 2, 'https://archive.org/details/x', '' ],   // the show in the middle
		[ 'lma:a2026-11-23.b', 'show', 'A', '2026-11-23', 'A Live at Dees on 2026-11-23', 2, 'https://archive.org/details/y', '' ], // its other tape
		[ 'discogs:1', 'record', 'A', '2024-05-00', 'Labor', 1, 'https://www.discogs.com/release/1', '' ],                         // two of its tracks
		[ 'lma:a2021-05-29', 'show', 'A', '2021-05-29', 'A Live at the Farm', 2, 'https://archive.org/details/z', '' ],
		[ 'lma:a2025-07-05', 'show', 'A', '2025-07-05', 'A Live at Grassfire', 2, 'https://archive.org/details/w', '' ] ],
	cast: [ [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ], [], [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ] ],
	ties: [ [ 0, 1, [ [ 0, 2, 1, [] ], [ 1, 2, 1, [] ], [ 2, 3, 1, [ 'One', 'Two' ] ], [ 3, 2, 1, [] ], [ 4, 2, 1, [] ] ] ] ] } );
	const show = K.findPiece( g, 'lma:a2026-11-23' ), tie = g.adj[ 0 ].get( 1 );
	const keys = ( xs ) => xs.map( ( x ) => g.music[ x.e.m ].key );
	assert.deepEqual( keys( K.elsewhere( g, tie, show ) ), [ 'lma:a2025-07-05', 'lma:a2021-05-29', 'discogs:1' ] );   // shows (CC) newest first, then the record
	assert.deepEqual( keys( K.elsewhere( g, tie, show, 2 ) ), [ 'lma:a2025-07-05', 'lma:a2021-05-29' ] );
	assert.deepEqual( K.elsewhere( g, { ev: tie.ev.slice( 0, 2 ) }, show ), [] );                                      // this night alone, on two tapes: nothing else
	// where the strands lie: one line's place first, then out from it by turns; a leader's spoke is the first already
	assert.deepEqual( K.besides( 5 ), [ 0, 1, -1, 2, -2 ] );
	assert.deepEqual( K.besides( 3, true ), [ 1, -1, 2 ] );
	assert.deepEqual( K.besides( 0 ), [] );
	const A = { x: 0, y: 0 }, B = { x: 100, y: 0 };
	assert.deepEqual( K.strandBow( A, B, { x: 0, y: -20 }, 1, 6 ), { x: 0, y: -32 } );   // out on the side the first bows to: its middle 6 further
	assert.deepEqual( K.strandBow( A, B, { x: 0, y: -20 }, -1, 6 ), { x: 0, y: -8 } );
	assert.deepEqual( K.strandBow( A, B, { x: 0, y: 0 }, 2, 6 ), { x: 0, y: 24 } );
} );

test( "a show's stage sits where the most of what they share can be drawn; where it costs nothing, as it was given", () => {
	// Justin, #connectome, 27 Nov 2026, 08:24Z, at Dee's: "Why do Kyle and Dom appear to have so few connections?" Seat 0 is up
	// past the show's name: from the act's own place (-1) nothing gets round it. Dom (0) shares 7 with Kyle (3), Sam (2) 4,
	// Geoff (1) 2; Dom and Sam 8 between them, by the rim from seat 0 or 1 to seat 2, and only 3 across the foot from 1 to 2.
	const room = ( s, t ) => {
		const [ a, b ] = [ Math.min( s, t ), Math.max( s, t ) ];
		return { '-1,0': 0, '-1,1': 9, '-1,2': 9, '0,1': 9, '0,2': 9, '1,2': 3 }[ a + ',' + b ];
	};
	const shares = { '0,3': 8, '1,3': 3, '2,3': 5, '0,2': 8, '0,1': 2 };   // with the act, its spoke as well
	const want = ( i, j ) => shares[ i + ',' + j ] || 0;
	// as given, Dom up past the name: 0 + 3 + 5 + 8 + 2 = 18 drawn of 26; Dom by the act and Sam up there: 8 + 3 + 0 + 8 + 2 = 21
	assert.deepEqual( K.seatsFor( [ 0, 1, 2 ], [ -1 ], want, room ), [ 2, 1, 0 ] );
	// nothing to gain: the seats as they were given
	assert.deepEqual( K.seatsFor( [ 0, 1, 2 ], [ -1 ], () => 0, room ), [ 0, 1, 2 ] );
	assert.deepEqual( K.seatsFor( [ 2, 0, 1 ], [], ( i, j ) => ( i === 0 && j === 1 ? 1 : 0 ), () => 9 ), [ 2, 0, 1 ] );
	// no act among them: only what they share with one another
	assert.deepEqual( K.seatsFor( [ 1, 2, 0 ], [], ( i, j ) => ( i === 0 && j === 1 ? 8 : 0 ), room ), [ 0, 2, 1 ] );
	// from the act under the show's name to one up past it: no step either side gets by; swung round the name's end, it does
	const name = { x1: 309, x2: 691, y1: 269, y2: 313 }, act = { x: 500, y: 357 }, off = ( pts ) => pts.every( ( p ) => !( p.x > name.x1 && p.x < name.x2 && p.y > name.y1 && p.y < name.y2 ) );
	for ( const up of [ { x: 670, y: 113 }, { x: 330, y: 120 } ] ) {                                                       // up and right, up and left
		assert.deepEqual( K.clearSteps( act, up, { x: 0, y: 0 }, 1, 12, [ name ] ), [ null ] );
		const bow = K.roundEnd( act, up, name, 500 ), pts = K.curvePoints( act, up, bow, 48, 0 );
		assert.ok( off( pts ), JSON.stringify( up ) );
		assert.ok( pts.some( ( p ) => ( up.x > 500 ? p.x > name.x2 : p.x < name.x1 ) && p.y > name.y1 && p.y < name.y2 ) );   // by the end on their side
		assert.notDeepEqual( K.clearSteps( act, up, bow, 1, 12, [ name ] ), [ null ] );
	}
	// two across a show's column (the show, its act, its venue, 300 tall): no step of the way they'd bow gets by it; a lane round it holds all nine
	const column = { x1: 470, x2: 530, y1: 150, y2: 450 }, left = { x: 200, y: 330 }, right = { x: 800, y: 270 }, opts = { W: 1000, H: 700 };
	assert.equal( K.clearSteps( left, right, { x: 0, y: 0 }, 9, 6, [ column ], opts ).filter( ( k ) => k !== null ).length, 0 );
	const lane = K.clearLane( left, right, { x: 0, y: 0 }, 9, 6, [ column ], opts );
	assert.equal( lane.steps.filter( ( k ) => k !== null ).length, 9 );
	for ( const k of lane.steps ) {
		const pts = K.curvePoints( left, right, K.strandBow( left, right, lane.base, k, 6 ) );
		assert.ok( pts.every( ( p ) => !( p.x > column.x1 && p.x < column.x2 && p.y > column.y1 && p.y < column.y2 ) && p.y >= 2 && p.y <= 698 ) );
	}
	assert.ok( Math.hypot( lane.base.x, lane.base.y ) <= 640 );
	// more than any lane holds: the nearest of those that held the most
	const full = K.clearLane( left, right, { x: 0, y: 0 }, 40, 6, [ column ], opts );
	assert.equal( full.steps.filter( ( k ) => k !== null ).length, 13 );
	assert.equal( Math.round( Math.hypot( full.base.x, full.base.y ) ), 400 );
	// where the way they'd bow has room, it is that way
	assert.deepEqual( K.clearLane( left, right, { x: 0, y: -400 }, 3, 6, [ column ], opts ).base, { x: 0, y: -400 } );
} );

test( "a show whose stage shares little is filled out with its pickers' own other music, never other people", () => {
	// Justin, #connectome, 27 Nov 2026, 02:13Z ("some kind of minimum number of shown connections") and 05:15Z
	const g = K.build( { people: [ [ 'A', 1, '' ], [ 'B', 1, '' ], [ 'C', 1, '' ] ], music: [
		[ 'lma:a2026-11-23', 'show', 'A', '2026-11-23', 'A Live at Dees on 2026-11-23', 2, 'https://archive.org/details/x', '' ],   // the show: A and B
		[ 'lma:a2021-05-29', 'show', 'A', '2021-05-29', 'A Live at the Farm', 2, 'https://archive.org/details/z', '' ],              // A alone
		[ 'lma:a2025-07-05', 'show', 'A', '2025-07-05', 'A Live at Grassfire', 2, 'https://archive.org/details/w', '' ],             // A alone, newer
		[ 'discogs:1', 'record', 'A', '2024-05-00', 'Labor', 1, 'https://www.discogs.com/release/1', '' ],                         // A and C, two tracks
		[ 'discogs:2', 'record', 'B', '2023', 'Shared', 1, 'https://www.discogs.com/release/2', '' ],                              // A and B: the rainbow's
		[ 'lma:b2020-01-01', 'show', 'B', '2020-01-01', 'B Live', 0, 'https://archive.org/details/v', '' ] ],                      // B alone
	cast: [ [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ] ], [ [ 0, '' ] ], [], [], [ [ 1, '' ] ] ],
	ties: [ [ 0, 1, [ [ 0, 2, 1, [] ], [ 4, 3, 1, [ 'S' ] ] ] ], [ 0, 2, [ [ 3, 3, 1, [ 'One', 'Two' ] ] ] ] ] } );
	const show = K.findPiece( g, 'lma:a2026-11-23' ), key = ( f ) => g.people[ f.id ].name + ' ' + g.music[ g.pieces[ f.piece ].m ].key;
	// by turns, A then B; each one's freest first, then newest; what A and B share is left to the rainbow
	assert.deepEqual( K.fillFor( g, [ 0, 1 ], show, new Set(), 10 ).map( key ),
		[ 'A lma:a2025-07-05', 'B lma:b2020-01-01', 'A lma:a2021-05-29', 'A discogs:1' ] );
	assert.deepEqual( K.fillFor( g, [ 0, 1 ], show, new Set(), 2 ).map( key ), [ 'A lma:a2025-07-05', 'B lma:b2020-01-01' ] );
	assert.deepEqual( K.fillFor( g, [ 0, 1 ], show, new Set(), 10, 1 ).map( key ), [ 'A lma:a2025-07-05', 'B lma:b2020-01-01' ] );   // one each
	const drawn = new Set( [ K.findPiece( g, 'lma:a2025-07-05' ) ] );
	assert.deepEqual( K.fillFor( g, [ 0, 1 ], show, drawn, 1 ).map( key ), [ 'A lma:a2021-05-29' ] );                                     // what's drawn already isn't again
} );

test( 'a show leads with its own name, else its venue, else its band; the rest is the line under it', () => {
	// Justin, #connectome, 21 Nov 2026: "if the name of the show (festival or if the show itself has a name), city and
	// venue are available, display them in various relevant places. These are better at evoking memories and
	// observations than just the dates."
	const g = K.build( { people: [ [ 'A', 1, '' ], [ 'B', 1, '' ] ], music: [
		[ 'arthel:show:0-11908068', 'show', 'The String Band', 'block 11908068', 'Hello Decentralization', 2, 'gh/a.yaml', '', '', [ 'Hello Decentralization', 'chiva lounge', 'Barcelona, Catalonia' ] ],
		[ 'lma:eng2026-07-16', 'show', 'East Nash Grass', '2026-07-16', 'East Nash Grass Live at Grey Fox Bluegrass Festival on 2026-07-16', 2, 'https://archive.org/details/eng', '', '', [ '', 'Grey Fox Bluegrass Festival', 'Oak Hill, NY' ] ],
		[ 'lma:eng2026-07-17', 'show', 'East Nash Grass', '2026-07-17', 'East Nash Grass Live at somewhere on 2026-07-17', 2, 'https://archive.org/details/eng2', '', '', [ '', '', 'Nashville, TN' ] ],
		[ 'lma:eng2026-07-18', 'show', 'East Nash Grass', '2026-07-18', 'East Nash Grass Live on 2026-07-18', 2, 'https://archive.org/details/eng3', '' ] ],
	cast: [ [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ] ],
	ties: [ [ 0, 1, [ [ 0, 2, 1, [] ], [ 1, 2, 1, [] ], [ 2, 2, 1, [] ], [ 3, 2, 1, [] ] ] ] ] } );
	const say = ( m ) => K.naming( g, g.adj[ 0 ].get( 1 ).ev.find( ( e ) => e.m === m ) );
	const named = say( 0 ), venue = say( 1 ), town = say( 2 ), plain = say( 3 );
	assert.deepEqual( [ named.who, named.named, named.short ], [ 'Hello Decentralization', true, 'The String Band · Hello Decentralization · 2021' ] );
	assert.equal( named.long, 'The String Band · chiva lounge, Barcelona, Catalonia · block 11,908,068' );
	assert.deepEqual( [ venue.who, venue.named, venue.short ], [ 'Grey Fox Bluegrass Festival', false, 'East Nash Grass · Grey Fox Bluegrass Festival · 2026' ] );
	assert.equal( venue.long, 'East Nash Grass Live at Grey Fox Bluegrass Festival on 2026-07-16 · Oak Hill, NY' );   // the tape's own sentence, and the town
	g.music[ 1 ].venue = 'Grey Fox Bluegrass Festival, Oak Hill, NY';       // a taper's venue with the town in it: the town is said once
	assert.equal( say( 1 ).place, '' );
	g.music[ 1 ].venue = 'Grey Fox Bluegrass Festival';
	assert.deepEqual( [ venue.placed, venue.days, named.placed, named.days, plain.placed ], [ true, [ '16 Jul 2026', 'Jul 2026', '2026' ], false, [ 'block 11,908,068' ], false ] );
	assert.deepEqual( [ town.who, town.short, town.place ], [ 'East Nash Grass', 'East Nash Grass · 2026', 'Nashville, TN' ] );   // a town alone doesn't lead
	assert.deepEqual( [ plain.who, plain.short, plain.long ], [ 'East Nash Grass', 'East Nash Grass · 2026', 'East Nash Grass Live on 2026-07-18' ] );   // nothing said of where: as before
	assert.deepEqual( [ g.music[ 0 ].name, g.music[ 0 ].venue, g.music[ 0 ].city, g.music[ 3 ].venue ], [ 'Hello Decentralization', 'chiva lounge', 'Barcelona, Catalonia', '' ] );
	const c = K.called( g, g.pieces[ K.pieceFor( g, g.adj[ 0 ].get( 1 ).ev.find( ( e ) => e.m === 0 ) ) ] );
	assert.deepEqual( [ c.name, c.sub ], [ 'Hello Decentralization', 'live · The String Band · chiva lounge, Barcelona, Catalonia · 2021' ] );
} );

test( 'a line says a song or a show no other line here has said; with none left, nothing', () => {
	// Justin, #connectome, 15 Nov 2026: not the same song on every line, and not the first by the alphabet
	const t = tie( KYLE, JUSTIN );                                    // Silver 44 and Victory on 4masks, and a show
	const heard = new Set(), next = () => {
		const say = K.unsaid( G, t, heard );
		heard.add( say.piece );
		return say;
	};
	const record = next();                                           // the record itself, with the two songs of it they are on
	assert.deepEqual( [ G.pieces[ record.piece ].kind, K.naming( G, record.e ).short, record.e.songs ], [ 'record', '4masks · 2 tracks', [ 'Silver 44', 'Victory' ] ] );
	assert.equal( G.music[ next().e.m ].kind, 'show' );                 // then the show they played
	const song = next();                                              // and with both said on other lines, a song of the record
	assert.deepEqual( [ G.pieces[ song.piece ].kind, song.e.songs ], [ 'track', [ 'Silver 44', 'Victory' ] ] );
	assert.deepEqual( next().e.songs, [ 'Victory', 'Silver 44' ] );
	assert.equal( K.unsaid( G, t, heard ), undefined );                 // nothing left unsaid: no label
} );

test( 'a line between two pickers says a record by itself, with how many tracks of it they are on; a song only where it is asked for', () => {
	// Justin, #connectome, 29 Dec 2026, 03:59Z: "it makes more sense to show records and show as line connections more
	// than individual songs/tracks - especially when it's a rainbow relation"
	const g = K.build( { people: [ [ 'A', 1 ], [ 'B', 1 ] ], music: [ [ 'arthel:v', 'record', 'Justin', '2025', 'Vowel Sounds', 2, '', '' ], [ 'lma:s', 'show', 'Band', '2025-01-01', 'S', 2, '', '' ] ],
		cast: [ [], [] ], ties: [ [ 0, 1, [ [ 0, 3, 3, [ 'August', 'Hell', 'Jig' ] ], [ 1, 2, 1, [] ] ] ] ] } );
	const [ e, night ] = [ 0, 1 ].map( ( m ) => g.adj[ 0 ].get( 1 ).ev.find( ( x ) => x.m === m ) ), r = K.asRecord( g, e );
	const n = K.naming( g, r );
	assert.deepEqual( [ n.glyph, n.short, n.song + n.few, n.long, n.songs ], [ 'record', 'Vowel Sounds · 3 tracks', 'Vowel Sounds (3)', 'Justin – Vowel Sounds (2025)', [ 'August', 'Hell', 'Jig' ] ] );
	assert.equal( K.pieceFor( g, r ), g.whole[ 0 ] );
	assert.equal( K.naming( g, K.asRecord( g, Object.assign( {}, e, { songs: [ 'Hell' ] } ) ) ).short, 'Vowel Sounds' );    // one track: its name alone
	// a show is as it was; and a song that is asked for keeps being it: spread out between the two (one), or a tine (asSong)
	assert.equal( K.asRecord( g, night ), night );
	for ( const asked of [ { one: 'Hell', songs: [ 'Hell' ] }, { asSong: true } ] ) {
		const x = Object.assign( {}, e, asked );
		assert.equal( K.asRecord( g, x ), x );
		assert.equal( K.naming( g, x ).glyph, 'track' );
	}
} );

test( 'a record played whole is every track of it that plays, each its own cut of the song', () => {
	// Vowel Sounds went from the top without its Barlow's Jig, and 4masks without Masks, whose players no source names
	const cut = ( song, on, number ) => ( { song, on: [ on ], number, artist: 0, writers: [], pickers: [] } );
	const g = K.build( { people: [ [ 'A', 1 ], [ 'B', 1 ] ], music: [ [ 'arthel:four', 'record', 'A', '2024', 'Four', 2, '', '' ], [ 'arthel:v', 'record', 'A', '2025', 'V', 2, '', '' ] ],
		cast: [ [], [] ], ties: [ [ 0, 1, [ [ 0, 3, 1, [ 'Jig' ] ], [ 1, 3, 2, [ 'Jig', 'Lost' ] ] ] ] ], plays: { Jig: 'QmFour', Lost: 'QmLost' },
		songcast: { QmJigV: cut( 'Jig', 1, '10' ), QmLost: cut( 'Lost', 1, '2' ), 'arthel:v|Silent': cut( 'Silent', 1, '3' ), QmFour: cut( 'Jig', 0, '6' ), QmMasks: cut( 'Masks', 0, '9' ) } } );
	assert.deepEqual( K.tracksOf( g, 1 ).map( ( [ cid ] ) => cid ), [ 'QmLost', 'QmJigV' ] );      // in the record's order, and not the one with no track
	assert.deepEqual( K.tracksOf( g, 0 ).map( ( [ cid ] ) => cid ), [ 'QmFour', 'QmMasks' ] );
} );

/* ---- whose a song is: at the other end of its line, its recording artist, then its writer, then the rest ---- */

// Justin, #connectome, 15 Nov 2026, 07:29Z: "When examining who to show at the other end of a link, in the case of a
// Song, prioritize in this order: 1. the recording artist who made it, 2. the song writer if they're on the track,
// 3. another person from the ensemble if 1 and 2 already exist in the constellation in the current view." And 20:15Z:
// "someone has a permanent release on the periphery of their constellation, but the edge node is not the recording
// artist or author of that song, nor displayed elsewhere."
// M in the middle. Her record R is Artist's, and Artist wrote One on it; Harry and Gaven are on One too, and both have
// played with her more than Artist has. Writer wrote Two, cut on Band X's record Q (no picker is Band X). Cory is on
// a show with her. Far is on One with Harry only (no tie to M); Taper on the show with Harry.
const OWN = [ 'M', 'Harry', 'Gaven', 'Artist', 'Cory', 'Writer', 'Far', 'Taper' ];
const [ OM, OH, OG, OA, OC, OW, OF, OT ] = OWN.map( ( _, i ) => i );
const OWNED = {
	people: OWN.map( ( n ) => [ n, 1, '' ] ),
	music: [ [ 'arthel:r', 'record', 'Artist', '2024', 'R', 2, '', '' ], [ 'lma:s', 'show', 'Band', '2025-01-01', 'S', 2, '', '' ],
		[ 'discogs:q', 'record', 'Band X', '2023', 'Q', 1, '', '' ] ],
	cast: [ [], [], [] ],
	ties: [
		[ OM, OH, [ [ 0, 3, 3, [ 'One' ] ] ] ], [ OM, OG, [ [ 0, 3, 2, [ 'One' ] ] ] ], [ OM, OA, [ [ 0, 3, 1, [ 'One' ] ] ] ],
		[ OM, OC, [ [ 1, 2, 1, [] ] ] ], [ OH, OG, [ [ 0, 3, 1, [ 'One', 'Three' ] ] ] ], [ OH, OA, [ [ 0, 3, 1, [ 'One' ] ] ] ],
		[ OG, OA, [ [ 0, 3, 1, [ 'One' ] ] ] ], [ OH, OF, [ [ 0, 3, 5, [ 'One' ] ] ] ], [ OH, OT, [ [ 1, 2, 1, [] ] ] ],
		[ OM, OW, [ [ 2, 3, 0.2, [ 'Two' ] ] ] ]
	],
	songcast: { QmOne: { song: 'One', on: [ 0 ], artist: OA, writers: [ OA ], pickers: [ [ OM ], [ OH ], [ OG ], [ OA ], [ OF ] ] },
		QmTwo: { song: 'Two', on: [ 2 ], artist: null, writers: [ OW ], pickers: [ [ OM ], [ OW ] ] } }
};
const OG_ = K.build( OWNED );

test( 'whose a record is: the pickers its credit names, or graph.json\'s own list; and who the page says wrote each song', () => {
	assert.deepEqual( OG_.made, [ [ OA ], [], [] ] );                        // a show is nobody's; Band X is no picker here
	assert.deepEqual( OG_.wrote.get( '0\none' ), [ OA ] );
	assert.deepEqual( OG_.wrote.get( '2\ntwo' ), [ OW ] );                  // keyed by songKey
	// the build's own list, by the wiki's names, wins over the credit as written ("Bronwyn Keith-Hynes", page Bronwyn)
	assert.deepEqual( K.build( Object.assign( {}, OWNED, { made: [ [ OH ], [], [ OC ] ] } ) ).made, [ [ OH, OA ], [], [ OC ] ] );
	// a credit naming several names each; a "Jr." stays with its name
	const g = K.build( { people: [ [ 'Jerry Garcia', 1 ], [ 'David Grisman', 1 ], [ 'Emory Gordy, Jr.', 1 ], [ 'Johnny Campbell', 1 ] ],
		music: [ [ 'd:1', 'record', 'Jerry Garcia, David Grisman', '', '', 1 ], [ 'd:2', 'record', 'David Grisman, Emory Gordy, Jr.', '', '', 1 ],
			[ 'd:3', 'record', 'Johnny Campbell & The Bluegrass Drifters', '', '', 1 ], [ 'd:4', 'record', 'Old & In The Way', '', '', 1 ] ],
		cast: [], ties: [] } );
	assert.deepEqual( g.made, [ [ 0, 1 ], [ 1, 2 ], [ 3 ], [] ] );
} );

test( 'a song may end at its artist or its writer, and at another of its ensemble only with them in sight', () => {
	const one = K.trackOn( OG_, 0, 'One' ), two = K.trackOn( OG_, 2, 'Two' ), show = OG_.whole[ 1 ];
	assert.deepEqual( K.whose( OG_, one ), { artists: [ OA ], writers: [ OA ] } );
	assert.deepEqual( K.whose( OG_, two ), { artists: [], writers: [ OW ] } );
	assert.equal( K.whose( OG_, show ), null );
	assert.equal( K.mayEnd( OG_, one, OA, new Set( [ OM ] ) ), true );       // 1, the artist
	assert.equal( K.mayEnd( OG_, one, OH, new Set( [ OM, OG ] ) ), false );  // a sideman, the artist out of sight
	assert.equal( K.mayEnd( OG_, one, OH, new Set( [ OM, OA ] ) ), true );   // 3, the artist in sight
	assert.equal( K.mayEnd( OG_, two, OW, new Set() ), true );               // 2, the writer
	assert.equal( K.mayEnd( OG_, two, OM, new Set( [ OH ] ) ), false );
	assert.equal( K.mayEnd( OG_, show, OC, new Set() ), true );              // a show ends anywhere
	// Three, on Artist's record without Artist: whoever is on it may stand at its end
	assert.deepEqual( K.whose( OG_, K.trackOn( OG_, 0, 'Three' ) ), { artists: [], writers: [] } );
	assert.equal( K.mayEnd( OG_, K.trackOn( OG_, 0, 'Three' ), OG, new Set( [ OH ] ) ), true );
	assert.deepEqual( [ OA, OH ].map( ( x ) => K.claim( OG_, x, OG_.adj[ OM ].get( x ).ev[ 0 ] ) ), [ 0, 2 ] );
	assert.equal( K.claim( OG_, OW, OG_.adj[ OM ].get( OW ).ev[ 0 ] ), 1 );
	assert.equal( K.claim( OG_, OC, OG_.adj[ OM ].get( OC ).ev[ 0 ] ), 2 );
	// what a line says: the first thing it may, ending there
	assert.equal( K.lineSays( OG_, OG_.adj[ OM ].get( OH ), OH, new Set( [ OM ] ) ), undefined );
	assert.equal( K.lineSays( OG_, OG_.adj[ OM ].get( OH ), OH, new Set( [ OM, OA ] ) ).piece, OG_.whole[ 0 ] );    // its record, where a song of it may
} );

test( 'of those who come in by one record, its artist first, then its writer: no sideman takes its first place while they wait', () => {
	const ring = ( g ) => K.fewPer( g, K.company( g, OM ) ).map( ( c ) => OWN[ c.id ] ).join( ' ' );
	assert.equal( K.company( OG_, OM ).map( ( c ) => OWN[ c.id ] ).join( ' ' ), 'Harry Gaven Artist Cory Writer' );   // the loudest first
	assert.equal( ring( OG_ ), 'Artist Harry Cory Writer Gaven' );
	// with nobody's record said to be theirs, the company's own order, as before
	assert.equal( ring( K.build( Object.assign( {}, OWNED, { made: [ [], [], [] ], songcast: {} } ) ) ), 'Harry Gaven Cory Writer Artist' );
	// the writer before a sideman, where no artist of it is on it
	const wrote = K.build( Object.assign( {}, OWNED, { ties: [ [ OM, OH, [ [ 2, 3, 3, [ 'Two' ] ] ] ], [ OM, OW, [ [ 2, 3, 0.2, [ 'Two' ] ] ] ],
		[ OM, OG, [ [ 2, 3, 2, [ 'Two' ] ] ] ] ] } ) );
	assert.equal( K.fewPer( wrote, K.company( wrote, OM ) ).map( ( c ) => OWN[ c.id ] ).join( ' ' ), 'Writer Harry Gaven' );
} );

test( 'a step further says a song only where it may end: with its artist out of sight, a sideman of it is not named', () => {
	// Harry in the ring alone: Far is on One with him, and One is Artist's, out of sight; Taper is on a show with him
	assert.deepEqual( ids( K.beyond( OG_, OM, [ OH ] ) ), [ [ OT ] ] );
	assert.equal( K.beyond( OG_, OM, [ OH ] )[ 0 ][ 0 ].say.piece, OG_.whole[ 1 ] );
	// Artist in the ring too: Far may stand at One's end, and is the louder
	const both = K.beyond( OG_, OM, [ OH, OA ] );
	assert.deepEqual( ids( both ), [ [ OF, OT ], [] ] );
	assert.equal( both[ 0 ][ 0 ].say.piece, OG_.whole[ 0 ] );                 // said by its record
	// the way the reader came stays, whatever it says
	assert.deepEqual( ids( K.beyond( OG_, OM, [ OH ], 2, [ OH, OF ] ) ), [ [ OF, OT ] ] );
} );

test( 'a show whose source names the band goes by the band; a cut says whose it is', () => {
	// Justin, #connectome, 15 Nov 2026: arthel's shows by the band, not the show's title; a cut's second line its artist
	const g = K.build( { people: [ [ 'A', 1, '' ], [ 'B', 1, '' ] ], music: [
		[ 'arthel:show:0-9', 'show', 'Justin Holmes and the Immutable String Band', 'block 15735471', 'devcon VI night 1', 2, 'gh/show.yaml', '' ],
		[ 'arthel:4masks', 'record', 'Justin Myles Holmes', '2025', '4masks', 2, 'gh/x.yaml', '/wiki/4masks', 'Four-masks.png' ] ],
	cast: [ [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ] ],
	ties: [ [ 0, 1, [ [ 0, 2, 1, [] ], [ 1, 3, 1, [ 'Victory' ] ] ] ] ] } );
	const show = K.naming( g, { m: 0, how: K.STAGE, songs: [] } );
	assert.deepEqual( [ show.short, show.brief, show.long ], [ 'Justin Holmes · 2022', 'Justin Holmes · 2022', 'devcon VI night 1' ] );
	const cut = K.called( g, g.pieces[ K.trackOn( g, 1, 'Victory' ) ] );
	assert.deepEqual( [ cut.name, cut.sub, cut.on ], [ 'Victory', 'Justin Myles Holmes', '4masks by Justin Myles Holmes' ] );   // the record, and whose
	assert.equal( g.music[ 1 ].art, 'Four-masks.png' );
	assert.equal( g.music[ 0 ].art, '' );
	assert.ok( K.catalogue( g ).some( ( x ) => x.label === 'Victory · track on 4masks by Justin Myles Holmes' ) );
} );

test( 'a view\'s title says which game it is: the Oracle, the Six Degrees, or the bacon between two pickers', () => {
	// Justin, #connectome, 20 Nov 2026: "the title needs to reflect whether it's a challenge or not"
	assert.equal( K.pageTitle( { oracle: true } ), 'The Oracle of Bluegrass Bacon' );
	assert.equal( K.pageTitle( { oracle: true, challenge: true } ), 'The Six Degrees of Bluegrass Bacon' );
	assert.equal( K.pageTitle( { challenge: true, of: 'Cory Walker' } ), 'The Six Degrees of Bluegrass Bacon' );   // a game on: the game, wherever it has got to
	assert.equal( K.pageTitle( { a: 'Maddie Denton', b: 'Kyle Tuttle', of: 'Maddie Denton ⟷ Kyle Tuttle' } ), 'Bluegrass Bacon from Maddie Denton to Kyle Tuttle' );
	assert.equal( K.pageTitle( { a: 'Maddie Denton', of: 'Maddie Denton' } ), 'Bluegrass Bacon: Maddie Denton' );
	assert.equal( K.pageTitle( { of: 'August · 4masks' } ), 'Bluegrass Bacon: August · 4masks' );
	assert.equal( K.pageTitle( {} ), 'The Oracle of Bluegrass Bacon' );
} );

test( 'a record a line names says whose it is: not "Various", nor anyone where no artist is credited', () => {
	// Justin, #connectome, 19 Nov 2026: "it says 'a track on Vowel Sounds' - it needs to say the artist's name as well"
	assert.equal( K.recordBy( { key: 'arthel:vowel sounds', artist: 'Justin Myles Holmes', title: 'Vowel Sounds' } ), 'Vowel Sounds by Justin Myles Holmes' );
	assert.equal( K.recordBy( { key: 'discogs:1', artist: 'Various', title: 'Bluegrass Classics' } ), 'Bluegrass Classics' );
	assert.equal( K.recordBy( { key: 'discogs:2', artist: ' various artists ', title: 'Pickin\' Time' } ), 'Pickin\' Time' );
	assert.equal( K.recordBy( { key: 'discogs:3', artist: '', title: 'Untitled' } ), 'Untitled' );
	assert.equal( K.recordBy( { key: 'discogs:4', artist: 'Tony Rice', title: '' } ), 'discogs:4 by Tony Rice' );
	assert.equal( K.byArtist( { artist: 'Old & In The Way', title: 'Old & In The Way' } ), ' by Old & In The Way' );   // self-titled: still whose
} );

test( 'a tag on a line keeps off a name it is told of', () => {
	const a = { x: 400, y: 300 }, b = { x: 400, y: 440 };            // straight down, past the middle's own name
	const name = { x1: 330, y1: 326, x2: 470, y2: 360 };
	const free = K.tagAt( a, b, 24, 15, 150 );
	assert.equal( free.y, 370 );                                      // told of nothing: halfway, its top on the name
	const kept = K.tagAt( a, b, 24, 15, 150, 23, [ name ], 120 );
	assert.ok( kept.room > 0 && kept.y - 11.5 >= name.y2 );          // further out, clear of it
	assert.deepEqual( K.tagAt( a, b, 24, 15, 150, 23, [], 120 ), free );   // nothing to keep off: as before
	assert.equal( K.tagAt( a, { x: 400, y: 380 }, 24, 15, 150, 23, [ name ], 120 ).room, 0 );   // nowhere clear: no room
} );

test( 'a zoomed-in page is drawn as a page four tenths as zoomed in (Justin, 17 and 18 Nov 2026)', () => {
	// 150-160% drawn as 100-120%, 180% as 130-160%; and each step in still draws bigger and shows less
	assert.deepEqual( [ 1, 1.5, 1.6, 1.8, 2, 3 ].map( ( z ) => +K.drawnAs( z ).toFixed( 3 ) ), [ 1, 1.2, 1.24, 1.32, 1.4, 1.8 ] );
	assert.equal( K.drawnAs( 0.8 ), 1 );                                // zoomed out: as at 100%
	for ( let z = 1; z < 5; z += 0.01 ) {
		assert.ok( K.drawnAs( z + 0.01 ) > K.drawnAs( z ) );          // further in always draws bigger
		assert.ok( K.drawnAs( z ) >= 1 && K.drawnAs( z ) <= z );      // never smaller than 100%, never bigger than the zoom
	}
	assert.equal( K.shrink( 1160, 728, 1 ), 1 );                       // 100%: as it was
	assert.equal( K.shrink( 600, 400, 1 ), 1 );                        // a small window at 100%: nothing drawn smaller than at 100%
	assert.equal( K.shrink( 1023, 625, 1.1 ), 1 );                     // room enough already
	assert.equal( K.shrink( 656, 391, 1.5 ), 1.25 );                   // 150% on a laptop: drawn as 120%
	assert.equal( K.shrink( 1000, 700, 1.5 ), 1 );                     // a frame roomy already isn't drawn smaller for nothing
	assert.equal( K.shrink( 800, 500, 1.5 ), 1.13 );                   // nor smaller than lays it out roomy
	assert.equal( K.shrink( 488, 252, 1.8 ), 1.36 );                   // 180%: drawn as 132%
	assert.equal( K.shrink( 400, 250, 2 ), 1.42 );                     // 200%: as 140%
	assert.equal( K.shrink( 330, 200, 3 ), 1.66 );                     // 300%: as 180%
} );

test( 'the wheel draws the graph bigger a step at a time, on top of the page\'s zoom, and lays it out in less', () => {
	assert.equal( K.shrink( 1160, 728, 1, 1 ), K.shrink( 1160, 728, 1 ) );   // not closer: as the page's zoom has it
	assert.equal( K.shrink( 1160, 728, 1, 2 ), 0.71 );                 // twice as close: drawn 1.4 times bigger
	assert.equal( K.shrink( 656, 391, 1.5, 2 ), 0.83 );                // at 150%, twice as close: 1.25, times 1.2 (150%) over 1.8 (300%)
	let was = Infinity;
	for ( const c of [ 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3 ] ) {
		const s = K.shrink( 900, 520, 1.25, c );
		assert.ok( s < was );                                         // each step closer draws it bigger
		was = s;
	}
} );

test( "Firefox's zoom: its pixel ratio over the screen's, the screen's never more than the least ratio seen here", () => {
	assert.deepEqual( K.foxZoom( 1, 0 ), { zoom: 1, least: 1 } );                 // a plain screen at 100%, first visit
	assert.deepEqual( K.foxZoom( 1.5, 0 ), { zoom: 1.5, least: 1.5 } );           // a plain screen at 150%
	assert.deepEqual( K.foxZoom( 2, 0 ), { zoom: 1, least: 2 } );                 // first seen at 2: taken as a fine screen at 100%
	assert.deepEqual( K.foxZoom( 3, 2 ), { zoom: 1.5, least: 2 } );               // a fine screen at 150%
	assert.deepEqual( K.foxZoom( 2, 1 ), { zoom: 2, least: 1 } );                 // a plain screen at 200%, once seen at 100% (Justin, 18 Nov 2026)
	assert.deepEqual( K.foxZoom( 3, 1.5 ), { zoom: 2, least: 1.5 } );             // a screen at 1.5, at 200%
	assert.deepEqual( K.foxZoom( 2, 1.25 ), { zoom: 1.6, least: 1.25 } );         // a screen at 1.25, at 160%
	assert.deepEqual( K.foxZoom( 1, 0.8 ), { zoom: 1, least: 1 } );               // zoomed out once: never taken under 1
	assert.deepEqual( K.foxZoom( 1.2, 1 ), { zoom: 1.2, least: 1 } );
} );

test( "a page's own graph: the big graph knows its pickers, and no tie between them (Justin, 17 Nov 2026)", () => {
	const g = { people: [ [ 'A', 1 ], [ 'B', 1 ], [ 'C', 0 ] ], music: [ [ 'lma:x', 'show', '', '2026-01-01', 'X', 1, 'lma' ] ],
		ties: [ [ 0, 1, [ [ 0, 2, 1 ] ] ] ], pages: { 'Some Awards': [ 2, 0, 1 ] } };
	const G = K.build( g );
	assert.deepEqual( G.pages[ 'Some Awards' ], [ 2, 0, 1 ] );
	assert.equal( G.adj[ 2 ].size, 0 );                                // on the page with A and B, and tied to nobody
	assert.deepEqual( K.build( { people: [], music: [], ties: [] } ).pages, {} );
} );

test( 'another turn of the company: the next ones round, those the reader came by staying', () => {
	const ring = [ 'k', 'a', 'b', 'c', 'd', 'e' ].map( ( id ) => ( { id } ) );
	const ids = ( r ) => r.map( ( c ) => c.id ).join( '' );
	assert.equal( ids( K.turned( ring, 1, 2, 0 ) ), 'kabcde' );
	assert.equal( ids( K.turned( ring, 1, 2, 1 ) ), 'kcdeab' );         // the next two named; the first two after the rest
	assert.equal( ids( K.turned( ring, 1, 2, 2 ) ), 'keabcd' );
	assert.equal( ids( K.turned( ring, 1, 2, 5 ) ), 'kabcde' );         // round to the start
	assert.equal( ids( K.turned( ring, 0, 6, 1 ) ), 'kabcde' );         // all of them in sight already: no turn
} );

test( 'a rabbithole walk, as the graph knows it: each cut, who was followed to it, and what came round again', () => {
	// Justin, #connectome, 15 Nov 2026: Rabbithole's "Your rabbithole" drawn with the explorer's marks
	const g = K.build( { people: [ [ 'Justin Myles Holmes', 1, 'guitar' ], [ 'Kyle Tuttle', 1, 'banjo' ] ], music: [
		[ 'arthel:4masks', 'record', 'Justin Myles Holmes', '2025', '4masks', 2, 'gh/x.yaml', '/wiki/4masks', 'Four-masks.png' ] ],
	cast: [ [ [ 0, 'guitar' ], [ 1, 'banjo' ] ] ],
	ties: [ [ 0, 1, [ [ 0, 3, 1, [ 'August', 'Victory' ] ] ] ] ],
	songcast: { QmAug: { song: 'August', on: [ 0 ], artist: 0, pickers: [ [ 0, 'guitar', 'guitar' ], [ 1, 'banjo', 'banjo' ] ] },
		QmVic: { song: 'Victory', on: [ 0 ], artist: 0, pickers: [ [ 0, 'guitar', 'guitar' ], [ 1, 'banjo', 'banjo' ] ] } } } );
	const steps = K.walkSteps( g, [
		{ cid: 'QmAug', song: 'August', via: null, at: 1000 },
		{ cid: 'QmVic', song: 'Victory', via: { name: 'Justin Holmes', instrument: 'guitar' }, at: 2000 },   // the page's own spelling
		{ cid: 'QmNotKnown', song: 'Song:Cork Board', via: { name: 'Nobody Here' }, at: 3000 },
		{ cid: 'QmAug', song: 'August', via: { name: 'Kyle Tuttle' }, at: 4000 },
		{ song: 'no cid' } ] );
	assert.deepEqual( steps.map( ( s ) => [ s.song, s.via, s.again ] ),
		[ [ 'August', null, 0 ], [ 'Victory', 0, 0 ], [ 'Cork Board', null, 0 ], [ 'August', 1, 1 ] ] );
	assert.equal( steps[ 0 ].piece, K.trackOn( g, 0, 'August' ) );          // the track, where the record has one
	assert.equal( steps[ 2 ].piece, undefined );                              // a cut the graph doesn't know: its name, as the walk wrote it
	assert.equal( steps[ 2 ].viaName, 'Nobody Here' );
	assert.deepEqual( K.walkSum( steps ), { songs: 4, followed: 3, since: 1000 } );
	// a warp is the rabbit sent where nothing connects (Justin, #connectome, 7 Dec 2026): nobody on the song before led there
	assert.equal( K.walkSum( K.walkSteps( g, [ { cid: 'QmAug', at: 1 }, { cid: 'QmVic', via: { name: 'Kyle Tuttle' }, why: 'warp', at: 2 } ] ) ).followed, 0 );
	// the rabbithole's path through the middle of a graph (K.pathThrough): the song behind, the song ahead
	{
		const st = K.walkSteps( g, [ { cid: 'QmAug', at: 1 }, { cid: 'QmVic', via: { name: 'Kyle Tuttle' }, why: 'quest', at: 2 }, { cid: 'QmAug', why: 'next', own: true } ] );
		assert.equal( st[ 2 ].own, true );
		assert.equal( st[ 1 ].own, undefined );
		const mid = ( cid ) => ( s ) => s.cid === cid;
		// standing on the last song of two, one queued: behind is the first, ahead the queued one
		let p = K.pathThrough( st, 2, 1, mid( 'QmVic' ) );
		assert.deepEqual( [ p.behind.cid, p.into.viaName, p.ahead.cid, p.walked, p.queued ], [ 'QmAug', 'Kyle Tuttle', 'QmAug', false, true ] );
		// looking at the first song from the second: nothing behind it, and what is "ahead" of it was walked
		p = K.pathThrough( st, 2, 1, mid( 'QmAug' ) );
		assert.deepEqual( [ p.behind, p.ahead.cid, p.walked, p.queued ], [ null, 'QmVic', true, false ] );
		// standing back on the first: the walk's own next song is ahead, not the queue
		p = K.pathThrough( st, 2, 0, mid( 'QmAug' ) );
		assert.deepEqual( [ p.ahead.cid, p.walked, p.queued ], [ 'QmVic', false, false ] );
		// a middle of several steps on end (a night played through): into the first, out of the last
		const night = [ { i: 0, cid: 'a' }, { i: 1, cid: 'n1' }, { i: 2, cid: 'n2' }, { i: 3, cid: 'n3' }, { i: 4, cid: 'z' } ];
		p = K.pathThrough( night, 3, 2, ( s ) => s.cid[ 0 ] === 'n' );
		assert.deepEqual( [ p.lo, p.hi, p.behind.cid, p.ahead.cid, p.queued ], [ 1, 2, 'a', 'z', true ] );   // n3 is queued, and of the night: past it
		assert.equal( K.pathThrough( st, 2, 1, () => false ), null );
		assert.equal( K.pathThrough( [], 0, -1, () => true ), null );
	}
	assert.deepEqual( K.walkSteps( g, null ), [] );
	// a Song page and a record's track list may spell a song two ways: the same track either way
	assert.deepEqual( [ 'Barlow\'s Jig', 'Barlows Jig', 'Gm☕', 'GM', 'Señor', 'Senor' ].map( K.songKey ), [ 'barlows jig', 'barlows jig', 'gm', 'gm', 'senor', 'senor' ] );
	const g2 = K.build( { people: [ [ 'Justin Myles Holmes', 1, 'guitar' ], [ 'Kyle Tuttle', 1, 'banjo' ] ], music: [
		[ 'arthel:vs', 'record', 'Justin Myles Holmes', '2025', 'Vowel Sounds', 2, 'gh/x.yaml', '' ] ], cast: [ [] ],
	ties: [ [ 0, 1, [ [ 0, 3, 1, [ 'Gm', 'Lost' ] ] ] ] ],
	songcast: { QmGm: { song: 'Gm☕', on: [ 0 ], artist: 0, pickers: [ [ 0, 'guitar', 'guitar' ] ] } } } );
	assert.equal( K.walkSteps( g2, [ { cid: 'QmGm' } ] )[ 0 ].piece, K.trackOn( g2, 0, 'Gm' ) );
} );

test( 'with no address, the graph opens at random on one who has played with six or more and is on a Permanent studio track', () => {
	// Justin, #connectome, 18 Nov 2026: "Six or more direct connections; At least one permanent release studio appearance"
	const people = [], ties = [];
	const add = ( name ) => people.push( [ name, 1, '' ] ) - 1;
	const subject = ( name, m, how, many ) => {
		const id = add( name );
		for ( let k = 0; k < many; k++ ) {
			ties.push( [ id, add( name + k ), [ [ m, how, 1, how === K.TRACK ? [ 'T' ] : [] ] ] ] );
		}
		return id;
	};
	const LEAD = subject( 'Lead', 0, K.TRACK, 6 );        // six, on a Permanent record's track
	const MORE = subject( 'More', 0, K.TRACK, 7 );
	subject( 'Stage', 1, K.STAGE, 9 );                     // a Permanent show only: no studio appearance
	subject( 'Fuller', 2, K.TRACK, 9 );                    // a studio track, but a Full Release
	subject( 'Five', 0, K.TRACK, 5 );                      // five aren't six
	const SLEEVE = subject( 'Sleeve', 1, K.STAGE, 6 );     // on the Permanent record, no source saying which track
	ties.push( [ SLEEVE, add( 'Credit' ), [ [ 0, K.RECORD, 0.01, [] ] ] ] );
	const g = K.build( { people, cast: [ [], [], [] ], ties,
		music: [ [ 'arthel:p', 'record', 'Lead', '2024', 'P', K.PERMANENT, '', '' ], [ 'lma:s', 'show', 'Band', '2025-01-01', 'S', K.PERMANENT, '', '' ],
			[ 'discogs:f', 'record', 'Band', '2023', 'F', K.FULL, '', '' ] ] } );
	assert.deepEqual( K.landable( g ), [ LEAD, MORE, SLEEVE ] );
	assert.equal( K.landing( g, () => 0 ), LEAD );
	assert.equal( K.landing( g, () => 0.5 ), MORE );
	assert.equal( K.landing( g, () => 0.999 ), SLEEVE );
	assert.equal( K.landing( g, () => 1 ), SLEEVE );       // never past the end
	const seen = new Set( Array.from( { length: 300 }, () => K.landing( g ) ) );
	assert.deepEqual( [ ...seen ].sort( ( x, y ) => x - y ), [ LEAD, MORE, SLEEVE ] );
} );

test( 'with nobody such, the graph opens on whoever with a page has played with the most, featured or not', () => {
	// the featured pickers are set aside (Justin, #connectome, 15 Nov 2026)
	assert.deepEqual( K.landable( G ), [] );
	const most = G.people.map( ( p, i ) => ( p.page ? K.company( G, i ).length : -1 ) );
	assert.equal( K.landing( G ), most.indexOf( Math.max( ...most ) ) );
	assert.equal( G.people[ K.landing( G ) ].page, true );
	assert.equal( K.landing( K.build( Object.assign( {}, GRAPH, { featured: [ VICKIE ] } ) ) ), K.landing( G ) );
	// the most played-with of all has no page: the graph opens on the most played-with of those who have one
	const hub = K.build( { people: [ [ 'Hub', 0, '' ], [ 'Paged', 1, '' ], [ 'X', 0, '' ], [ 'Y', 0, '' ] ],
		music: [ [ 'lma:t', 'show', 'Band', '2025-01-01', 'Live', 2, 'https://archive.org/details/t', '' ] ], cast: [ [] ],
		ties: [ [ 0, 1, [ [ 0, 2, 1, [] ] ] ], [ 0, 2, [ [ 0, 2, 1, [] ] ] ], [ 0, 3, [ [ 0, 2, 1, [] ] ] ] ] } );
	assert.equal( K.landing( hub ), 1 );
} );

test( 'a picker\'s company is named a few to a record or show, the rest waiting till nobody else is left', () => {
	// Justin, #connectome, 15 Nov 2026: "Priority list as described above, but only at most two 1-hop connections from
	// any given record or show, unless there are no other connecting objects available"
	const g = { music: [ { kind: 'record', tier: K.PERMANENT }, { kind: 'show', tier: K.PERMANENT }, { kind: 'show', tier: K.PERMANENT },
		{ kind: 'record', tier: K.FULL } ] };
	const REC = 0, S1 = 1, S2 = 2, FULLREC = 3;
	const c = ( id, ...ev ) => ( { id, tie: { ev: ev.map( ( [ m, how ] ) => ( { m, how } ) ) } } );
	// the company in priority order, as company() gives it: six from one Permanent record first, then shows
	const comp = [ c( 'a', [ REC, K.TRACK ] ), c( 'b', [ REC, K.TRACK ] ), c( 'c', [ REC, K.TRACK ] ),
		c( 'd', [ REC, K.TRACK ], [ FULLREC, K.TRACK ] ), c( 'e', [ REC, K.TRACK ], [ S2, K.STAGE ] ), c( 'f', [ REC, K.TRACK ] ),
		c( 'g', [ S1, K.STAGE ] ), c( 'h', [ S1, K.STAGE ] ), c( 'i', [ S1, K.STAGE ] ) ];
	const ids = ( r ) => r.map( ( x ) => x.id ).join( '' );
	const r = K.fewPer( g, comp );
	// two by the record; then by Justin's order: e by a Permanent show it shares too, g and h by theirs; d by a Full
	// record; and the waiting after them: c, f and i, whose every shared thing has two named by it already
	assert.equal( ids( r ), 'abeghdcfi' );
	assert.deepEqual( r.map( ( x ) => x.by ? x.by.m : null ), [ REC, REC, S2, S1, S1, FULLREC, null, null, null ] );
	assert.equal( ids( K.fewPer( g, comp, 3 ) ), 'abceghidf' );                 // three to a thing
	// one who shares a Full record and, listed after it, a Permanent show: named by the show, with the shows
	const j = K.fewPer( g, comp.concat( [ c( 'j', [ FULLREC, K.TRACK ], [ S2, K.STAGE ] ) ] ) );
	assert.equal( ids( j ), 'abeghjdcfi' );
	assert.equal( j[ 5 ].by.m, S2 );
	// those the reader came by stay first, and count: two who came by the record leave it no room
	assert.equal( ids( K.fewPer( g, [ comp[ 5 ], comp[ 2 ] ].concat( comp.filter( ( x ) => x.id !== 'f' && x.id !== 'c' ) ), 2, 2 ) ), 'fceghdabi' );
	// nobody else to name: the waiting are named after all
	assert.equal( ids( K.fewPer( g, comp.slice( 0, 4 ) ) ), 'abdc' );
	assert.deepEqual( K.fewPer( g, [] ), [] );
} );

test( 'a walk runs as a snake: left to right, down a row, right to left; the names hang inward at the ends', () => {
	// Justin, #connectome, 15 Nov 2026: "left to right, and then down a row and right-to-left, and keep going thusly"
	const lay = K.snake( { W: 900, n: 9, room: 200, side: 78, top: 92, pitch: 186 } );
	assert.equal( lay.cols, 4 );
	assert.equal( lay.rows, 3 );
	assert.equal( lay.S, 248 );
	assert.deepEqual( lay.at.map( ( p ) => [ p.x, p.y, p.dir ] ), [
		[ 78, 92, 1 ], [ 326, 92, 1 ], [ 574, 92, 1 ], [ 822, 92, 1 ],
		[ 822, 278, -1 ], [ 574, 278, -1 ], [ 326, 278, -1 ], [ 78, 278, -1 ],
		[ 78, 464, 1 ] ] );
	// a row ends where the next begins, one row down: the line between them turns at the frame's edge
	for ( let i = 1; i < lay.at.length; i++ ) {
		const a = lay.at[ i - 1 ], b = lay.at[ i ];
		assert.ok( a.row === b.row ? a.y === b.y && Math.abs( a.x - b.x ) === lay.S : a.x === b.x && b.row === a.row + 1 );
	}
	assert.deepEqual( lay.at.slice( 0, 4 ).map( ( p ) => p.anchor ), [ 'start', 'middle', 'middle', 'end' ] );
	assert.deepEqual( lay.at.slice( 4, 8 ).map( ( p ) => p.anchor ), [ 'end', 'middle', 'middle', 'start' ] );
	assert.equal( K.snake( { W: 300, n: 3, room: 70, side: 19, top: 50, pitch: 0, most: 3 } ).cols, 3 );   // the dock: three at most
	const one = K.snake( { W: 200, n: 2, room: 150, side: 78, top: 92, pitch: 186 } );   // no room for two: a column
	assert.deepEqual( [ one.cols, one.at[ 1 ].x, one.at[ 1 ].y, one.at[ 1 ].anchor ], [ 1, 78, 278, 'middle' ] );
	assert.deepEqual( K.snake( { W: 900, n: 0, room: 200, side: 78, top: 92, pitch: 186 } ).rows, 0 );
} );

test( 'the roads a walk did not take: where its songs\' pickers lead, a picker to each, each place once, nowhere it has been', () => {
	// Justin, #connectome, 15 Nov 2026: "showing other unused but potential connections and allowing the user to explore those"
	const g = K.build( { people: [ [ 'Justin', 1, 'guitar' ], [ 'Kyle', 1, 'banjo' ], [ 'Molly', 1, 'guitar' ], [ 'Sam', 0, 'mandolin' ] ], music: [
		[ 'arthel:4masks', 'record', 'Justin', '2025', '4masks', 2, 'gh/x.yaml', '/wiki/4masks' ],
		[ 'lma:kt', 'show', 'Kyle and Molly', '2024-05-01', 'Live', 2, 'https://archive.org/details/kt', '' ],
		[ 'discogs:9', 'record', 'Sam', '2020', 'Sam Plays', 1, 'https://www.discogs.com/release/9', '' ],
		[ 'arthel:single', 'record', 'Justin', '2026', 'Victory (single)', 2, 'gh/y.yaml', '' ] ],
	cast: [ [], [], [], [] ],
	ties: [ [ 0, 1, [ [ 0, 3, 1, [ 'August', 'Victory', 'Silver 44' ] ], [ 3, 3, 1, [ 'Victory' ] ] ] ], [ 1, 2, [ [ 1, 2, 1, [] ] ] ],
		[ 0, 3, [ [ 2, 3, 1, [] ] ] ], [ 0, 2, [ [ 0, 3, 1, [ 'A Duet' ] ] ] ] ],
	songcast: Object.assign( Object.fromEntries( [ 'August', 'Victory', 'Silver 44' ].map( ( s ) => [ 'Qm' + s, { song: s, on: [ 0 ], artist: 0,
		pickers: [ [ 0, 'guitar', 'guitar' ], [ 1, 'banjo', 'banjo' ] ] } ] ) ),
	{ QmLost: { song: 'Lost', on: [ 0 ], artist: 0, pickers: [ [ 0, 'guitar', 'guitar' ] ] } } ) } );
	const steps = K.walkSteps( g, [ { cid: 'QmAugust', via: null, at: 1 }, { cid: 'QmVictory', via: { name: 'Kyle' }, at: 2 } ] );
	const name = ( x ) => K.called( g, g.pieces[ x.id ] ).name;
	const all = K.walkRoads( g, steps, 3 );
	const said = all.flat().map( name );
	assert.equal( new Set( said ).size, said.length );                         // each place once in the whole walk
	assert.ok( !said.some( ( n ) => n === 'August' || n === 'Victory' ) );      // nowhere it has been: Victory on the single neither
	all.forEach( ( rs, i ) => {
		assert.equal( new Set( rs.map( ( r ) => r.by ) ).size, rs.length );     // a picker to each road
		assert.ok( rs.every( ( r ) => r.via[ 0 ] === r.by && g.pieces[ r.id ].cast.includes( r.by ) && castOf( steps[ i ] ).includes( r.by ) ) );
	} );
	function castOf( st ) {
		return st.cut.pickers.map( ( p ) => p[ 0 ] );
	}
	// The song on now chooses first, by Justin's order: for Justin, a Creative Commons studio track, and of those his
	// own (A Duet, with Molly) before one Kyle is on too; for Kyle, the studio track (Silver 44) before his show. From
	// August, Kyle was followed on to Victory: that road is the walk's own line; Silver 44 is said already, so
	// Justin's road from August is what's left of his.
	assert.deepEqual( all.map( ( rs ) => rs.map( ( r ) => [ name( r ), r.by ] ) ), [
		[ [ 'Sam Plays', 0 ] ],
		[ [ 'A Duet', 0 ], [ 'Silver 44', 1 ] ] ] );
	assert.deepEqual( K.walkRoads( g, steps, ( i ) => ( i ? 1 : 0 ) ).map( ( rs ) => rs.length ), [ 0, 1 ] );
	// Justin has carried this walk through every song, Kyle through two of three: Kyle's is the connection less used
	const three = K.walkSteps( g, [ { cid: 'QmAugust' }, { cid: 'QmVictory' }, { cid: 'QmLost' } ] );
	assert.deepEqual( K.walkRoads( g, three, ( i ) => ( i === 1 ? 1 : 0 ) )[ 1 ].map( ( r ) => r.by ), [ 1 ] );
	assert.deepEqual( K.walkRoads( g, K.walkSteps( g, [ { cid: 'QmNobody', song: 'Nobody' } ] ), 3 ), [ [] ] );   // a song the graph doesn't know leads nowhere here
	// A cut the graph knows only as its record: its own pickers, as its page names them, not everyone on the record
	const lost = K.walkSteps( g, [ { cid: 'QmLost', via: null, at: 1 } ] );
	assert.equal( lost[ 0 ].piece, g.whole[ 0 ] );
	assert.ok( g.pieces[ g.whole[ 0 ] ].cast.includes( 2 ) );                  // Molly is on the record
	assert.deepEqual( K.walkRoads( g, lost, 3 )[ 0 ].map( ( r ) => r.by ), [ 0 ] );   // and on no road from Lost, which is Justin's alone
} );

test( 'those the reader came by stay in the company, first, whatever their rank; a stranger does not join it', () => {
	const comp = K.company( G, KYLE );
	const ring = K.keeping( G, KYLE, comp, [ CHOIR, JUSTIN, LONE, KYLE ] );
	assert.deepEqual( ring.slice( 0, 2 ).map( ( c ) => c.id ), [ CHOIR, JUSTIN ] );   // Choir only shares a record with Kyle, and stays
	assert.equal( ring.length, comp.length + 1 );
	assert.equal( new Set( ring.map( ( c ) => c.id ) ).size, ring.length );
	assert.deepEqual( K.keeping( G, KYLE, comp ), comp );
} );

test( 'when the view changes, whoever was in sight takes the free place nearest where they would have slid to', () => {
	const places = [ { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 } ];
	assert.deepEqual( K.seat( places, [ null, { x: 19, y: 0 }, { x: 1, y: 1 } ] ), [ 1, 2, 0 ] );
	assert.deepEqual( K.seat( places, [ { x: 9, y: 0 }, { x: 9, y: 0 } ] ), [ 1, 0 ] );          // the first in line chooses first
	assert.deepEqual( K.seat( places.slice( 0, 1 ), [ null, { x: 0, y: 0 } ] ), [ -1, 0 ] );       // no place left: -1
	assert.deepEqual( K.seat( places, [ null, null, null ] ), [ 0, 1, 2 ] );
} );

test( 'a name tag sits on its line where there is room clear of both circles', () => {
	assert.deepEqual( K.tagAt( { x: 0, y: 0 }, { x: 300, y: 0 }, 24, 15 ), { x: 150, y: 0, room: 150 } );   // a long line: the middle, and all the room
	assert.deepEqual( K.tagAt( { x: 0, y: 0 }, { x: 0, y: 120 }, 24, 15 ), { x: 0, y: 60, room: 150 } );     // up and down: clear above and below
	const short = K.tagAt( { x: 0, y: 0 }, { x: 100, y: 0 }, 24, 15 );                                      // short, across: hardly any
	assert.ok( short.room < 60 && short.x > 50 );                                                           // and what there is, nearer the smaller circle
	assert.equal( K.tagAt( { x: 0, y: 0 }, { x: 30, y: 0 }, 24, 15 ).room, 0 );
} );

/* ---- the web: the lines among those round the middle ---- */

test( 'the web among some pickers is every tie between two of them who have played together, each once', () => {
	const web = K.among( G, [ JUSTIN, MOLLY, SAM, CHOIR, LONE ] );
	assert.deepEqual( web.map( ( t ) => [ t.u, t.v ] ), [ [ JUSTIN, MOLLY ], [ JUSTIN, SAM ] ] );
	assert.equal( web[ 0 ].tie, tie( JUSTIN, MOLLY ) );
	assert.deepEqual( K.among( G, [ MOLLY, SAM ] ), [] );                // both played with Kyle, never with each other
	assert.deepEqual( K.among( G, [ JUSTIN, JUSTIN ] ), [] );
	// A shared record without a shared track is no line, unless that's all there is to show.
	assert.deepEqual( K.among( G, [ JUSTIN, CHOIR, KYLE ] ).map( ( t ) => [ t.u, t.v ] ), [ [ JUSTIN, KYLE ] ] );
	assert.deepEqual( K.among( G, [ JUSTIN, CHOIR, KYLE ], true ).map( ( t ) => [ t.u, t.v ] ), [ [ JUSTIN, CHOIR ], [ JUSTIN, KYLE ], [ CHOIR, KYLE ] ] );
} );

test( 'between two pieces: the pickers on both, those on the most pieces first', () => {
	const sgp = K.findPiece( G, 'lma:sgp' ), old = K.findPiece( G, 'lma:old' ), duet = K.findPiece( G, 'discogs:7', 'A Duet' );
	assert.deepEqual( K.between( G, sgp, old ).map( ( p ) => NAMES[ p ] ), [ 'Kyle', 'Molly' ] );
	assert.deepEqual( K.between( G, old, sgp ).map( ( p ) => NAMES[ p ] ), [ 'Kyle', 'Molly' ] );
	assert.deepEqual( K.between( G, SILVER, VICTORY ).map( ( p ) => NAMES[ p ] ), [ 'Kyle', 'Justin' ] );
	assert.deepEqual( K.between( G, SILVER, duet ).map( ( p ) => NAMES[ p ] ), [ 'Justin' ] );
	assert.deepEqual( K.between( G, SILVER, old ).map( ( p ) => NAMES[ p ] ), [ 'Kyle' ] );
	assert.deepEqual( K.between( G, duet, old ).map( ( p ) => NAMES[ p ] ), [ 'Molly' ] );
} );
test( 'the ways across between two pieces by a third: a picker of each on it, neither on both (Justin, 11 Dec 2026)', () => {
	const sgp = K.findPiece( G, 'lma:sgp' ), old = K.findPiece( G, 'lma:old' ), duet = K.findPiece( G, 'discogs:7', 'A Duet' );
	const unknown = K.findPiece( G, 'discogs:8', 'Unknown' ), girl = K.findPiece( G, 'discogs:7', 'Girl, Have Money When You\'re Old' );
	const hello = K.findPiece( G, 'arthel:show:0-1' ), safe = K.findPiece( G, 'discogs:7' );
	const said = ( x, y ) => K.thirds( G, x, y ).map( ( z ) => [ z.id, z.a.map( ( p ) => NAMES[ p ] ).join(), z.b.map( ( p ) => NAMES[ p ] ).join() ] );
	// Kyle and Molly were at Grassfire, Justin and Sam are on Unknown, and nobody is on both. The freest way first: a
	// Permanent track, a Permanent show, then a Full track; and a way by the same two pickers as one already said
	// (Victory and the show, by Kyle and Justin as Silver 44 is) comes after every way by other pickers.
	assert.deepEqual( said( sgp, unknown ), [ [ SILVER, 'Kyle', 'Justin' ], [ old, 'Kyle,Molly', 'Sam' ], [ duet, 'Molly', 'Justin' ],
		[ VICTORY, 'Kyle', 'Justin' ], [ hello, 'Kyle', 'Justin' ] ] );
	// the same ways from the other end, each one's pickers the other way round
	assert.deepEqual( said( unknown, sgp ), said( sgp, unknown ).map( ( [ z, a, b ] ) => [ z, b, a ] ) );
	// Those on both are the two's own lines, and no way across: two tracks with one cast have none.
	assert.deepEqual( K.between( G, SILVER, VICTORY ).length, 2 );
	assert.deepEqual( said( SILVER, VICTORY ), [] );
	assert.deepEqual( said( old, sgp ), [] );                          // Sam alone is not on both, and nobody of the other is left to meet him
	// A record's own tracks are not a way from it: from the whole of Safe, Sensible And Sane, neither A Duet nor Girl.
	assert.ok( said( safe, old ).every( ( [ z ] ) => z !== duet && z !== girl ) );
	assert.ok( said( SILVER, girl ).some( ( [ z, a, b ] ) => z === duet && a === 'Justin' && b === 'Molly' ) );
	// two pieces, and what is between them, are not kept as a page yet: their address is their link
	assert.equal( K.kindOf( { m: SILVER, mb: VICTORY } ), null );
	assert.equal( K.kindOf( { m: SILVER } ), 'm' );
} );


/** Points along the curve from pa to pb whose control point is `off` from the middle of the straight line. */
function along( pa, pb, off, steps = 48 ) {
	const qx = ( pa.x + pb.x ) / 2 + off.x, qy = ( pa.y + pb.y ) / 2 + off.y, out = [];
	for ( let i = 0; i <= steps; i++ ) {
		const t = i / steps;
		out.push( { t, x: ( 1 - t ) * ( 1 - t ) * pa.x + 2 * t * ( 1 - t ) * qx + t * t * pb.x, y: ( 1 - t ) * ( 1 - t ) * pa.y + 2 * t * ( 1 - t ) * qy + t * t * pb.y } );
	}
	return out;
}
const FRAMES = [ [ 945, 600 ], [ 1500, 900 ], [ 700, 480 ], [ 620, 760 ], [ 844, 520 ] ];

/* A graph that stands still while it is zoomed, and the songs come from (Justin, #connectome, 29 Dec 2026, 04:07Z). */

test( 'assign gives each row a column of its own at the least cost all told, and ends whatever it is handed', () => {
	assert.deepEqual( K.assign( [ [ 1, 2 ], [ 1, 100 ] ] ), [ 1, 0 ] );             // not the first in line's own best
	assert.deepEqual( K.assign( [ [ 5, 1, 9 ] ] ), [ 1 ] );
	assert.deepEqual( K.assign( [] ), [] );
	assert.deepEqual( K.assign( [ [ NaN, 1 ], [ Infinity, 2 ] ] ).slice().sort(), [ 0, 1 ] );
	// against every way of it, on small tables off a fixed run of numbers
	let seed = 7;
	const next = () => ( seed = ( seed * 48271 ) % 2147483647 ) % 100;
	const ways = ( n, m, taken = [] ) => ( taken.length === n ? [ taken ] : [ ...Array( m ).keys() ].filter( ( j ) => !taken.includes( j ) ).flatMap( ( j ) => ways( n, m, taken.concat( j ) ) ) );
	for ( let k = 0; k < 40; k++ ) {
		const n = 1 + k % 5, m = n + k % 3, costs = Array.from( { length: n }, () => Array.from( { length: m }, next ) );
		const sum = ( w ) => w.reduce( ( t, j, i ) => t + costs[ i ][ j ], 0 );
		assert.equal( sum( K.assign( costs ) ), Math.min( ...ways( n, m ).map( sum ) ) );
	}
} );

test( 'a ring of more than twelve goes back to where it stood, all together', () => {
	const ring = ( n, r ) => Array.from( { length: n }, ( _, i ) => ( { x: r * Math.cos( i / n * 2 * Math.PI ), y: r * Math.sin( i / n * 2 * Math.PI ) } ) );
	const was = ring( 23, 300 ), now = ring( 23, 280 );
	assert.deepEqual( K.seatClose( now, was ), was.map( ( _, i ) => i ) );
	// asked for in another order, each still has their own; one new takes what is left
	const order = was.map( ( _, i ) => ( i * 7 ) % 23 ), wants = order.map( ( i ) => was[ i ] );
	wants[ 4 ] = null;
	const got = K.seatClose( now, wants );
	assert.deepEqual( got, order );
	assert.equal( new Set( got ).size, 23 );
} );

test( 'the bead places of a picker\'s graph are the same ones round the oval at any size of it', () => {
	const at = ( W, H, dots ) => {
		const L = K.ego( { W, H, named: 9, dots } );
		return L.free.map( ( p ) => Math.round( Math.atan2( ( p.y - L.C.y ) / L.ry, ( p.x - L.C.x ) / L.rx ) * 180 / Math.PI ) );
	};
	const big = at( 1480, 800, 30 ), small = at( 1380, 746, 30 );
	assert.ok( big.length >= 30 );
	assert.deepEqual( at( 1480, 800, 5 ), big );                                    // and however many of them are taken
	const near = small.filter( ( a ) => big.some( ( b ) => Math.min( Math.abs( a - b ), 360 - Math.abs( a - b ) ) <= 1 ) );
	assert.ok( near.length >= 0.9 * small.length, `${ near.length } of ${ small.length }` );
} );

test( 'the trail is the songs before the path\'s, the latest first, a place once, and the middle never on its own trail', () => {
	const steps = [ 'a', 'b', 'mid', 'c', 'b', 'd', 'mid' ].map( ( cid ) => ( { cid } ) );
	const trail = ( lo, most ) => K.trailOf( steps, lo, ( st ) => st.cid === 'mid', ( st ) => st.cid, most ).map( ( t ) => t.back + t.step.cid );
	assert.deepEqual( trail( 6 ), [ '1d', '2b', '3c', '4a' ] );
	assert.deepEqual( trail( 6, 2 ), [ '1d', '2b' ] );
	assert.deepEqual( trail( 0 ), [] );
} );

test( 'the web bows away from the middle: neighbours along the rim, nothing through the middle, nothing over a seat', () => {
	for ( const [ W, H ] of FRAMES ) {
		for ( let n = 2; n <= 8; n++ ) {
			const lay = K.ego( { W, H, named: n, dots: 0 } );
			const share = ( p ) => Math.hypot( ( p.x - lay.C.x ) / lay.rx, ( p.y - lay.C.y ) / lay.ry );   // 1 on the oval
			for ( let i = 0; i < n; i++ ) {
				for ( let j = i + 1; j < n; j++ ) {
					const pa = lay.named[ i ], pb = lay.named[ j ], off = K.arc( lay, pa, pb ), say = `${ W }x${ H }, ${ i } to ${ j } of ${ n }`;
					assert.deepEqual( K.arc( lay, pb, pa ), off, 'the same line either way: ' + say );
					const pts = along( pa, pb, off );
					const mid = pts[ ( pts.length - 1 ) / 2 ], step = Math.min( j - i, n - ( j - i ) );
					// a place is set down on a whole pixel, so the oval is known to within one
					assert.ok( pts.every( ( p ) => share( p ) <= 1 + 1.5 / lay.ry ), 'inside the oval: ' + say );
					assert.ok( pts.every( ( p ) => Math.hypot( p.x - lay.C.x, p.y - lay.C.y ) >= 45 ), 'clear of the middle: ' + say );
					if ( step === 1 && n >= 4 ) {
						assert.ok( Math.abs( share( mid ) - 1 ) < 1.5 / lay.ry, 'neighbours: along the rim: ' + say );
					} else {
						// further apart: lifted off the straight line, toward the rim but short of it
						const flat = Math.hypot( ( pa.x + pb.x ) / 2 - lay.C.x, ( pa.y + pb.y ) / 2 - lay.C.y );
						assert.ok( Math.hypot( mid.x - lay.C.x, mid.y - lay.C.y ) > flat + 8, 'lifted: ' + say );
						assert.ok( share( mid ) < 0.9, 'short of the rim: ' + say );
					}
					lay.named.forEach( ( seat, k ) => {
						if ( k !== i && k !== j ) {
							assert.ok( pts.every( ( p ) => Math.hypot( p.x - seat.x, p.y - seat.y ) >= 24 ), `clear of seat ${ k }: ` + say );
						}
					} );
				}
			}
		}
	}
} );

test( 'lines straight across go round the middle by either side in turn', () => {
	const lay = K.ego( { W: 945, H: 600, named: 8, dots: 0 } );
	const side = ( i ) => {
		const off = K.arc( lay, lay.named[ i ], lay.named[ i + 4 ] );
		const ax = lay.named[ i + 4 ].x - lay.named[ i ].x, ay = lay.named[ i + 4 ].y - lay.named[ i ].y;
		return Math.sign( ax * off.y - ay * off.x );                     // which side of the line the bow is on
	};
	assert.deepEqual( [ 0, 1, 2, 3 ].map( side ), [ side( 0 ), -side( 0 ), side( 0 ), -side( 0 ) ] );
	assert.notEqual( side( 0 ), 0 );
} );

test( 'with room for the web, a name leans outward from the oval; without, it stays centred and nothing changes', () => {
	const big = K.ego( { W: 945, H: 600, named: 8, dots: 30 } ), small = K.ego( { W: 390, H: 550, named: 6, dots: 12 } );
	assert.equal( big.web, true );
	assert.equal( small.web, false );
	assert.ok( small.named.every( ( p ) => p.lean === 0 ) );
	assert.equal( K.ego( { W: 945, H: 600, named: 1, dots: 0 } ).web, false );             // one picker round the middle: no web to draw
	for ( const p of big.named ) {
		assert.equal( Math.sign( Math.round( p.lean * 100 ) ), Math.sign( Math.round( ( p.x - big.C.x ) / 3 ) ), 'outward: ' + p.seat );
		assert.ok( Math.abs( p.lean ) <= 1 );
	}
	const side = big.named.reduce( ( a, b ) => ( Math.abs( b.lean ) > Math.abs( a.lean ) ? b : a ) );
	const top = big.named.reduce( ( a, b ) => ( Math.abs( b.lean ) < Math.abs( a.lean ) ? b : a ) );
	assert.ok( Math.abs( side.lean ) > 0.95 && Math.abs( side.y - big.C.y ) < big.ry * 0.25 );      // at the side: nearly its whole half-width
	assert.ok( Math.abs( top.lean ) < 0.25 && Math.abs( top.y - big.C.y ) > big.ry * 0.9 );           // at the top or the bottom: hardly at all
	// The beads keep clear of where a leaning name is: about 112 wide and 22 high, its middle 56 out from the picker,
	// over or under them. (Six round the middle at this size is where a bead sat under a name before they did.)
	for ( const lay of [ big, K.ego( { W: 945, H: 600, named: 6, dots: 30 } ), K.ego( { W: 1100, H: 560, named: 6, dots: 30 } ) ] ) {
		for ( const p of lay.named ) {
			for ( const d of lay.dots ) {
				assert.ok( !( Math.abs( d.x - ( p.x + p.lean * 56 ) ) < 62 && Math.abs( d.y - ( p.y + ( p.below ? 26 : -22 ) ) ) < 16 ),
					`a bead under the name at seat ${ p.seat } of ${ p.of }` );
			}
		}
		assert.ok( lay.dots.length >= 12, 'and there are still beads: ' + lay.dots.length );
	}
} );

test( 'a line of the web says how far apart round the oval its ends sit, the short way', () => {
	const lay = K.ego( { W: 945, H: 600, named: 8, dots: 0 } );
	assert.deepEqual( [ 1, 2, 3, 4, 5, 6, 7 ].map( ( j ) => K.arc( lay, lay.named[ 0 ], lay.named[ j ] ).apart ), [ 1, 2, 3, 4, 3, 2, 1 ] );
	assert.equal( K.arc( lay, lay.named[ 6 ], lay.named[ 1 ] ).apart, 3 );
} );

test( 'the places clear of some boxes: none inside one, nor within the pad of its edge', () => {
	const places = [ { x: 0, y: 0 }, { x: 50, y: 10 }, { x: 108, y: 10 }, { x: 112, y: 10 }, { x: 50, y: 31 }, { x: 50, y: 29 } ];
	const box = { x1: 10, y1: 0, x2: 100, y2: 20 };
	assert.deepEqual( K.clearOf( places, [ box ] ).map( ( p ) => p.x + ',' + p.y ), [ '0,0', '108,10', '112,10', '50,31', '50,29' ] );
	assert.deepEqual( K.clearOf( places, [ box ], 10 ).map( ( p ) => p.x + ',' + p.y ), [ '0,0', '112,10', '50,31' ] );
	assert.deepEqual( K.clearOf( places, [] ), places );
	assert.deepEqual( K.clearOf( places, [ box, { x1: -5, y1: -5, x2: 5, y2: 5 } ] ).length, 4 );
} );

/* ---- a step further: who the company leads on to, and where it all goes ---- */

// C in the middle; A and B are C's company; X, Y, Z are A's, each less loudly than the last; Z is B's too, less loudly still.
const STEP = K.build( { v: 1, people: [ 'C', 'A', 'B', 'X', 'Y', 'Z' ].map( ( n ) => [ n, 1, '' ] ),
	music: [ [ 'lma:one', 'show', 'Band', '2025-01-01', 'One', 2, '', '' ] ], cast: [ [] ],
	ties: [ [ 0, 1, [ [ 0, 2, 1, [] ] ] ], [ 0, 2, [ [ 0, 2, 1, [] ] ] ], [ 1, 3, [ [ 0, 2, 3, [] ] ] ], [ 1, 4, [ [ 0, 2, 2, [] ] ] ],
		[ 1, 5, [ [ 0, 2, 1, [] ] ] ], [ 2, 5, [ [ 0, 2, 0.5, [] ] ] ] ] } );
const ids = ( far ) => far.map( ( list ) => list.map( ( f ) => f.id ) );

test( 'a step further: who the company have played with that the one in the middle has no tie to at all', () => {
	// Kyle's company: Justin, Molly, Sam. Only Molly leads anywhere new: Vickie. Choir shares a record with Kyle, so is not new.
	const far = K.beyond( G, KYLE, [ JUSTIN, MOLLY, SAM ] );
	assert.deepEqual( ids( far ), [ [], [ VICKIE ], [] ] );
	assert.equal( far[ 1 ][ 0 ].by, MOLLY );
	assert.equal( far[ 1 ][ 0 ].tie, tie( MOLLY, VICKIE ) );
	// Vickie shares a record with Far, never a track: no way on by that, and Far is not new to her either.
	assert.deepEqual( ids( K.beyond( G, VICKIE, [ MOLLY ] ) ), [ [ KYLE, JUSTIN ] ] );      // the taped shows before the CD
	assert.deepEqual( ids( K.beyond( G, VICKIE, [ MOLLY ], 1 ) ), [ [ KYLE ] ] );
	assert.deepEqual( ids( K.beyond( G, MOLLY, [ VICKIE ] ) ), [ [] ] );
	assert.deepEqual( K.beyond( G, LONE, [] ), [] );
} );

test( 'each a step further is given once, under the one they have played with the most loudly; one left short takes who is left', () => {
	// Molly is new to Sam, and both Kyle and Justin have played with her: Kyle on tape, Justin on a CD.
	assert.deepEqual( ids( K.beyond( G, SAM, [ KYLE, JUSTIN ] ) ), [ [ MOLLY ], [] ] );
	assert.deepEqual( ids( K.beyond( G, SAM, [ JUSTIN, KYLE ] ) ), [ [], [ MOLLY ] ] );
	// A has three and room for two; Z, the least of them, is B's too, and B has room.
	assert.deepEqual( ids( K.beyond( STEP, 0, [ 1, 2 ] ) ), [ [ 3, 4 ], [ 5 ] ] );
	assert.equal( K.beyond( STEP, 0, [ 1, 2 ] )[ 1 ][ 0 ].by, 2 );
	assert.deepEqual( ids( K.beyond( STEP, 0, [ 1, 2 ], 3 ) ), [ [ 3, 4, 5 ], [] ] );          // with room, Z is under A: the louder way in
	assert.deepEqual( ids( K.beyond( STEP, 0, [ 1, 2 ], 1 ) ), [ [ 3 ], [ 5 ] ] );
	const all = K.beyond( STEP, 0, [ 1, 2 ] ).flat().map( ( f ) => f.id );
	assert.equal( new Set( all ).size, all.length );
} );

test( 'one the reader came by, a step further out now, comes first, and under the one they came by where those two have played', () => {
	assert.deepEqual( ids( K.beyond( G, VICKIE, [ MOLLY ], 2, [ JUSTIN ] ) ), [ [ JUSTIN, KYLE ] ] );
	assert.deepEqual( ids( K.beyond( G, VICKIE, [ MOLLY ], 1, [ MOLLY, JUSTIN ] ) ), [ [ JUSTIN ] ] );
	// Came to Sam from Molly by Justin: Molly hangs from Justin, though she has played more loudly with Kyle.
	assert.deepEqual( ids( K.beyond( G, SAM, [ KYLE, JUSTIN ], 2, [ JUSTIN, MOLLY ] ) ), [ [], [ MOLLY ] ] );
	assert.deepEqual( ids( K.beyond( G, SAM, [ KYLE, JUSTIN ], 2, [ MOLLY ] ) ), [ [ MOLLY ], [] ] );   // Justin wasn't on the way: the loudest, as ever
	assert.deepEqual( ids( K.beyond( STEP, 0, [ 1, 2 ], 2, [ 5 ] ) ), [ [ 5, 3 ], [] ] );
} );

test( 'with room for it, a second oval for those a step further: each straight on from the middle through one of the company', () => {
	const lay = K.ego( { W: 950, H: 648, named: 8, dots: 12, far: true } ), plain = K.ego( { W: 950, H: 648, named: 8, dots: 12 } );
	assert.equal( plain.far, null );
	assert.equal( lay.far.length, 8 );
	assert.equal( lay.web, true );
	assert.ok( lay.rx < plain.rx && lay.ry < plain.ry && lay.rx >= 170 && lay.ry >= 130 );      // the first oval gives way, but keeps room for its web
	// a little closer in than it first came (Justin, #connectome, 15 Nov 2026): at 750 by 500 too, web and all
	const near = K.ego( { W: 750, H: 500, named: 8, dots: 12, far: true } );
	assert.ok( near.far && near.far.length === 8 && near.web );
	const from = ( p ) => ( { x: p.x - lay.C.x, y: p.y - lay.C.y } ), cross = ( a, b ) => a.x * b.y - a.y * b.x, long = ( a ) => Math.hypot( a.x, a.y );
	lay.named.forEach( ( seat, i ) => {
		const s = from( seat ), m = from( lay.far[ i ].main ), [ before, after ] = lay.far[ i ].sides.map( from );
		assert.ok( Math.abs( cross( s, m ) ) / ( long( s ) * long( m ) ) < 0.012, 'one straight line, middle to seat to the one beyond: ' + i );
		assert.ok( Math.abs( long( m ) / long( s ) - 1.75 ) < 0.03, 'and that much further out: ' + i );
		assert.ok( cross( m, before ) < 0 && cross( m, after ) > 0, 'a second to either side: ' + i );
		assert.ok( long( before ) < long( m ) && long( after ) < long( m ) && long( before ) > long( s ) * 1.4, 'a little nearer in: ' + i );
		assert.equal( seat.lean, 0 );
		for ( const p of [ lay.far[ i ].main, ...lay.far[ i ].sides ] ) {
			assert.ok( p.x >= 120 && p.x <= 950 - 120 && p.y >= 50 && p.y <= 648 - 50, 'with room outside it for a name: ' + i );
		}
	} );
	// Every place a bead might go, on one oval between the two; the caller takes those clear of the names and the lines.
	assert.equal( lay.dots.length, 48 );
	assert.ok( lay.dots.every( ( p ) => Math.abs( Math.hypot( ( p.x - lay.C.x ) / lay.rx, ( p.y - lay.C.y ) / lay.ry ) - 1.36 ) < 0.02 ) );
	// Without the room, asking changes nothing.
	for ( const [ W, H, n ] of [ [ 694, 597, 6 ], [ 390, 550, 6 ], [ 950, 470, 6 ], [ 720, 648, 8 ] ] ) {
		assert.deepEqual( K.ego( { W, H, named: n, dots: 9, far: true } ), K.ego( { W, H, named: n, dots: 9 } ), `${ W }x${ H }` );
	}
	assert.equal( K.ego( { W: 950, H: 648, named: 1, dots: 0, far: true } ).far, null );          // one in the company: nothing to set out
	assert.equal( K.ego( { W: 1350, H: 898, named: 8, dots: 0, far: true } ).far.length, 8 );
} );

test( 'points along a line: both ends, no further apart than asked, and along the bow when it has one', () => {
	const p = { x: 10, y: 20 }, q = { x: 110, y: 20 }, far = ( a, b ) => Math.hypot( a.x - b.x, a.y - b.y );
	const flat = K.along( p, q );
	assert.deepEqual( [ flat[ 0 ], flat[ flat.length - 1 ] ], [ p, q ] );
	assert.ok( flat.every( ( a ) => Math.abs( a.y - 20 ) < 1e-9 && a.x >= 10 && a.x <= 110 ) );
	assert.ok( flat.slice( 1 ).every( ( a, i ) => far( a, flat[ i ] ) <= 5 + 1e-9 ) );
	assert.ok( K.along( p, q, null, 20 ).length < flat.length );
	const bowed = K.along( p, q, { x: 0, y: -60 } );
	assert.deepEqual( [ bowed[ 0 ], bowed[ bowed.length - 1 ] ], [ p, q ] );
	assert.ok( bowed.slice( 1 ).every( ( a, i ) => far( a, bowed[ i ] ) <= 5 + 1e-9 ) );
	assert.ok( bowed.some( ( a ) => far( a, { x: 60, y: -10 } ) < 2.6 ) );                         // the top of the bow: half as far as its control point
	assert.ok( bowed.every( ( a ) => a.y <= 20 + 1e-9 && a.y >= -10 - 1e-9 ) );
} );

test( 'places away from the lines, and a few taken evenly', () => {
	const pts = K.along( { x: 0, y: 0 }, { x: 100, y: 0 } );
	const places = [ { x: 50, y: 5 }, { x: 50, y: 11 }, { x: 50, y: 12 }, { x: 108, y: 0 }, { x: 113, y: 0 }, { x: 50, y: -30 } ];
	assert.deepEqual( K.away( places, pts, 12 ).map( ( p ) => p.x + ',' + p.y ), [ '50,12', '113,0', '50,-30' ] );
	assert.deepEqual( K.away( places, [], 12 ), places );
	const ten = [ 0, 1, 2, 3, 4, 5, 6, 7, 8, 9 ];
	assert.deepEqual( K.spread( ten, 5 ), [ 0, 2, 4, 6, 8 ] );
	assert.deepEqual( K.spread( ten, 3 ), [ 0, 3, 6 ] );
	assert.deepEqual( K.spread( ten, 20 ), ten );
	assert.deepEqual( K.spread( ten, 0 ), [] );
	assert.deepEqual( K.spread( [], 4 ), [] );
} );

const inBox = ( b, pts ) => pts.filter( ( q ) => q.x >= b.x1 && q.x <= b.x2 && q.y >= b.y1 && q.y <= b.y2 ).length;
const discBox = ( p, r ) => ( { x1: p.x - r, y1: p.y - r, x2: p.x + r, y2: p.y + r } );

test( 'round a full ring, with the web and every way on drawn, each name finds a place no line runs through', () => {
	for ( const [ W, H ] of [ [ 950, 648 ], [ 1100, 700 ], [ 1350, 898 ], [ 1900, 1000 ] ] ) {
		for ( let n = 2; n <= 8; n++ ) {
			const lay = K.ego( { W, H, named: n, dots: 0, far: true } ), pts = [], boxes = [ discBox( lay.C, 26 ) ];
			lay.named.forEach( ( seat, i ) => {
				pts.push( ...K.along( lay.C, seat ), ...K.along( seat, lay.far[ i ].main ) );
				boxes.push( discBox( seat, 15 ), discBox( lay.far[ i ].main, 8 ) );
				lay.named.slice( i + 1 ).forEach( ( other ) => pts.push( ...K.along( seat, other, K.arc( lay, seat, other ) ) ) );
			} );
			lay.named.forEach( ( seat, i ) => {                       // the company's names, then those of the ones beyond
				const b = K.beside( seat, 14, 118, 16, pts, boxes, { W, H }, { x: seat.x - lay.C.x, y: seat.y - lay.C.y } );
				assert.ok( b && b.room >= 4, `${ W }x${ H }, seat ${ i } of ${ n }: room ${ b && b.room }` );
				assert.equal( inBox( b.box, pts ), 0 );
				boxes.push( b.box );
			} );
			lay.far.forEach( ( f, i ) => {
				const b = K.beside( f.main, 6, 118, 15, pts, boxes, { W, H }, { x: f.main.x - lay.C.x, y: f.main.y - lay.C.y } );
				assert.ok( b && b.room >= 4, `${ W }x${ H }, beyond seat ${ i } of ${ n }: room ${ b && b.room }` );
				boxes.push( b.box );
			} );
			const names = boxes.slice( 1 + 2 * n );
			names.forEach( ( x, i ) => names.slice( i + 1 ).forEach( ( y ) =>
				assert.ok( x.x2 < y.x1 || y.x2 < x.x1 || x.y2 < y.y1 || y.y2 < x.y1, `${ W }x${ H }, ${ n }: two names on each other` ) ) );
		}
	}
} );
const FRAME = { W: 950, H: 648 }, AT = { x: 400, y: 300 };

test( 'a name goes beside its circle where no line runs through it', () => {
	const up = K.along( AT, { x: 410, y: 150 } ), down = K.along( AT, { x: 390, y: 450 } ), across = K.along( AT, { x: 560, y: 300 } );
	// A line straight on up and one back down: over and under are out, and so is leaning over them.
	const a = K.beside( AT, 14, 100, 16, up.concat( down ), [], FRAME, { x: 0, y: -1 } );
	assert.equal( inBox( a.box, up.concat( down ) ), 0 );
	assert.ok( a.room >= 8, 'room: ' + a.room );
	assert.ok( a.box.y2 < AT.y, 'outward of the two sides that are clear: ' + JSON.stringify( a.box ) );
	// (A box round the circle itself, as the caller keeps for every circle, is no bar to a place beside it.)
	const own = { x1: AT.x - 22, y1: AT.y - 22, x2: AT.x + 22, y2: AT.y + 22 };
	assert.deepEqual( K.beside( AT, 14, 100, 16, up.concat( down ), [ own ], FRAME, { x: 0, y: -1 } ), a );
	// A line straight out to the right: not beside it on the right, however far out that is.
	const b = K.beside( AT, 14, 100, 16, across, [], FRAME, { x: 1, y: 0 } );
	assert.equal( inBox( b.box, across ), 0 );
	assert.ok( b.room >= 8 && b.box.x2 > AT.x, JSON.stringify( b ) );
	// Even when the only other place left is the way back in, with a line hard by it: near a line is better than on one.
	const above = { x1: 200, y1: 200, x2: 700, y2: 284 }, below = { x1: 200, y1: 316, x2: 700, y2: 400 };
	const near = K.along( { x: 279, y: 288 }, { x: 379, y: 288 } );
	const c = K.beside( AT, 14, 100, 16, across.concat( near ), [ above, below ], FRAME, { x: 1, y: 0 } );
	assert.equal( c.anchor, 'end' );
	assert.equal( inBox( c.box, across.concat( near ) ), 0 );
	assert.ok( Math.abs( c.room - 4 ) < 0.01 );
	// The text starts where its anchor says, beside the circle and not on it.
	for ( const r of [ a, b ] ) {
		const start = r.anchor === 'start' ? r.box.x1 : ( r.anchor === 'end' ? r.box.x2 : ( r.box.x1 + r.box.x2 ) / 2 );
		assert.ok( Math.abs( AT.x + r.x - start ) <= 0.5 && AT.y + r.y > r.box.y1 && AT.y + r.y < r.box.y2 );
		assert.ok( Math.hypot( Math.max( r.box.x1 - AT.x, 0, AT.x - r.box.x2 ), Math.max( r.box.y1 - AT.y, 0, AT.y - r.box.y2 ) ) >= 14 );
	}
} );

test( 'with nothing in the way a name sits straight out from the middle; a name or a circle already there, or the frame, moves it', () => {
	const none = [];
	const right = K.beside( AT, 14, 100, 16, none, [], FRAME, { x: 1, y: 0 } );
	assert.equal( right.anchor, 'start' );
	assert.deepEqual( [ right.box.x1, right.box.y1, right.box.y2 ], [ AT.x + 21, AT.y - 8, AT.y + 8 ] );   // hard by the circle: no further off than it must be
	// A box round the circle itself, as the caller keeps for every circle, is no bar to the place beside it.
	assert.deepEqual( K.beside( AT, 14, 100, 16, none, [ { x1: AT.x - 19, y1: AT.y - 19, x2: AT.x + 19, y2: AT.y + 19 } ], FRAME, { x: 1, y: 0 } ), right );
	assert.equal( K.beside( AT, 14, 100, 16, none, [], FRAME, { x: -1, y: 0 } ).anchor, 'end' );
	const over = K.beside( AT, 14, 100, 16, none, [], FRAME, { x: 0, y: -1 } ), under = K.beside( AT, 14, 100, 16, none, [], FRAME, { x: 0, y: 1 } );
	assert.ok( over.anchor === 'middle' && over.box.y2 < AT.y - 14 && under.anchor === 'middle' && under.box.y1 > AT.y + 14 );
	// Something already where it would go: somewhere else, and not touching it.
	const taken = { x1: 410, y1: 285, x2: 600, y2: 315 };
	const moved = K.beside( AT, 14, 100, 16, none, [ taken ], FRAME, { x: 1, y: 0 } );
	assert.ok( moved.box.x1 > taken.x2 + 3 || moved.box.x2 < taken.x1 - 3 || moved.box.y1 > taken.y2 + 3 || moved.box.y2 < taken.y1 - 3 );
	// At the frame's edge the name stays inside it.
	const edge = K.beside( { x: 930, y: 300 }, 6, 100, 15, none, [], FRAME, { x: 1, y: 0 } );
	assert.ok( edge.box.x2 <= 946 && edge.box.x1 >= 4 );
	assert.equal( K.beside( { x: 10, y: 10 }, 6, 100, 15, none, [], { W: 60, H: 40 }, { x: 1, y: 0 } ), null );     // nowhere at all
} );

/* ---- what comes first (Justin, #connectome, 15 Nov 2026) ---- */

test( 'what comes first: a Permanent studio track, a Permanent show, a Full studio track, another show; then the rest', () => {
	const rec = ( tier ) => ( { kind: 'record', tier } ), show = ( tier ) => ( { kind: 'show', tier } );
	const order = [ [ rec( 2 ), K.TRACK ], [ show( 2 ), K.STAGE ], [ rec( 1 ), K.TRACK ], [ show( 1 ), K.STAGE ], [ rec( 0 ), K.TRACK ], [ rec( 2 ), K.RECORD ] ];
	const ranks = order.map( ( [ m, how ] ) => K.standing( m, how ) );
	assert.deepEqual( ranks.slice().sort( ( x, y ) => y - x ), ranks );
	assert.equal( new Set( ranks ).size, ranks.length );
	assert.equal( K.standing( show( 0 ), K.STAGE ), K.standing( show( 1 ), K.STAGE ) );         // "other shows": one kind
	assert.equal( K.standing( show( 2 ), K.TRACK ), K.standing( show( 2 ), K.STAGE ) );         // a show is a show, whoever sat in on which song
	// A tie stands as high as the best thing in it, and that comes before how much there is of anything lesser.
	const music = [ rec( 2 ), show( 2 ), rec( 1 ), show( 0 ) ].map( ( m, id ) => Object.assign( m, { id, date: '', key: 'k' + id } ) );
	const tieOf = ( ...ev ) => K.summarize( 0, 1, ev.map( ( [ m, how, w ] ) => ( { m, how, w, songs: how === K.TRACK ? [ 'A Song' ] : [] } ) ), music );
	const oneTrack = tieOf( [ 0, K.TRACK, 0.5 ] ), manyShows = tieOf( [ 1, K.STAGE, 40 ] ), fullTrack = tieOf( [ 2, K.TRACK, 30 ] ), otherShow = tieOf( [ 3, K.STAGE, 90 ] );
	assert.deepEqual( [ oneTrack.rank, manyShows.rank, fullTrack.rank, otherShow.rank ], [ 5, 4, 3, 2 ] );
	assert.equal( tieOf( [ 3, K.STAGE, 1 ], [ 0, K.TRACK, 1 ], [ 2, K.TRACK, 1 ] ).rank, 5 );        // the best of what's in it, wherever it comes
	assert.ok( K.loudness( oneTrack ) > K.loudness( manyShows ) && K.loudness( manyShows ) > K.loudness( fullTrack ) && K.loudness( fullTrack ) > K.loudness( otherShow ) );
	assert.ok( K.loudness( otherShow ) > K.loudness( tieOf( [ 0, K.RECORD, 99 ] ) ) );             // only a record shared: after all who played together
	assert.ok( K.loudness( tieOf( [ 1, K.STAGE, 3 ] ) ) > K.loudness( tieOf( [ 1, K.STAGE, 2 ] ) ) );   // alike in standing: the more, the louder
	assert.ok( K.loudness( tieOf( [ 0, K.RECORD, 1 ] ) ) > K.loudness( tieOf( [ 2, K.RECORD, 50 ] ) ) );  // only sharing a record: the freest record first
	// And within a tie, its music is listed in that order.
	assert.deepEqual( tieOf( [ 3, K.STAGE, 1 ], [ 2, K.TRACK, 1 ], [ 1, K.STAGE, 1 ], [ 0, K.TRACK, 1 ] ).ev.map( ( e ) => e.m ), [ 0, 1, 2, 3 ] );
} );

test( 'whose a song in the middle is: its record\'s artist, or the act whose show it was', () => {
	// Justin, #connectome, 20 Dec 2026, 05:28Z: "let's show the musician whose record it's from, or, if a show, the project
	// whose show it is, in parentheses on a second line"
	const g = K.build( { people: [ [ 'A' ], [ 'B' ] ], cast: [ [], [], [], [], [] ], ties: [ [ 0, 1, [ [ 1, 2, 1, [] ] ] ] ],
		music: [ [ 'arthel:vowel sounds', 'record', 'Justin Holmes and the Immutable String Band', '2024', 'Vowel Sounds', 2, '' ],
			[ 'lma:bs2025', 'show', 'Billy Strings', '2025-07-04', 'Billy Strings Live at Red Rocks', 2, '' ],
			[ 'wiki:Show:Two bands', 'show', '', '2025-06-14', 'A Night', 0, '' ],
			[ 'discogs:9', 'record', 'Various', '1999', 'A Compilation', 1, '' ], [ 'discogs:10', 'record', '', '1999', 'Nobody Said', 1, '' ] ],
		acts: { 1: [ [ 'Billy Strings (band)', [ 0, 1 ], 0 ] ], 2: [ [ 'The Main Act', [ 0 ], -1 ], [ 'The Opener', [ 1 ], -1 ] ] } } );
	assert.equal( K.songOf( g, g.music[ 0 ] ), 'Justin Holmes and the Immutable String Band' );
	assert.equal( K.songOf( g, g.music[ 1 ] ), 'Billy Strings (band)' );                     // the act it is billed to, as the graph has it
	assert.equal( K.songOf( g, g.music[ 2 ] ), 'The Main Act' );
	assert.equal( K.songOf( g, Object.assign( {}, g.music[ 1 ], { id: 99 } ) ), 'Billy Strings' );   // no act known: the show's own artist
	assert.equal( K.songOf( g, g.music[ 3 ] ), '' );                                         // Various is no one
	assert.equal( K.songOf( g, g.music[ 4 ] ), '' );
	assert.equal( K.songOf( g, null ), '' );
} );

test( 'what comes first among Full studio tracks: one that plays here, then one a source only lists', () => {
	// Justin, #connectome, 19 Dec 2026, 23:25Z: a release with a Great 78 side is "still listenable", and comes before
	// one with "a physical release" or one "we don't have a way to play yet (eg, bandcamp)".
	const side = { kind: 'record', tier: 1, key: '78:78_gone-home_lester-flatt-earl-scruggs', date: '', id: 0 };
	const ours = { kind: 'record', tier: 1, key: 'release:QmNogiUdf4xR98WZ3beGCUHJJ9RK9gkd91dsBKereUNVBd', date: '', id: 1 };
	const cd = { kind: 'record', tier: 1, key: 'discogs:1182568', date: '1983', id: 2 };
	const tape = { kind: 'show', tier: 1, key: 'lma:slocanramblers-2025-06-22', date: '', id: 3 };
	const gold = { kind: 'record', tier: 2, key: '78:a-side-in-the-public-domain', date: '1925', id: 4 };
	const unknown = { kind: 'record', tier: 0, key: 'folkways:siris_arc_340363', date: '', id: 5 };
	assert.ok( K.standing( side, K.TRACK ) > K.standing( cd, K.TRACK ) );
	assert.equal( K.standing( side, K.TRACK ), K.standing( ours, K.TRACK ) );
	assert.ok( K.standing( cd, K.TRACK ) > K.standing( tape, K.STAGE ) );                       // the order of 15 Nov holds below it
	assert.ok( K.standing( gold, K.TRACK ) > K.standing( { kind: 'show', tier: 2, key: 'lma:x' }, K.STAGE ) && K.standing( { kind: 'show', tier: 2, key: 'lma:x' }, K.STAGE ) > K.standing( side, K.TRACK ) );
	assert.equal( K.standing( unknown, K.TRACK ), 1 );                                         // what is known of no release gains nothing by this
	assert.equal( K.standing( side, K.RECORD ), 0 );                                           // a record only shared is still last
	// A tie is as loud as the best thing in it: one side that plays outdoes any number of CDs, and no number of stones on them undoes that.
	const music = [ side, ours, cd, tape, gold, unknown ];
	const tieOf = ( ...ev ) => K.summarize( 0, 1, ev.map( ( [ m, w ] ) => ( { m, how: music[ m ].kind === 'show' ? K.STAGE : K.TRACK, w, songs: [ 'A Song' ] } ) ), music );
	const plays = tieOf( [ 0, 0.2 ] ), listed = Object.assign( tieOf( [ 2, 60 ] ), { stones: 9 } );
	assert.ok( K.loudness( plays ) > K.loudness( listed ) );
	assert.ok( K.loudness( tieOf( [ 3, 1 ] ) ) < K.loudness( tieOf( [ 2, 0.1 ] ) ) );
	assert.deepEqual( tieOf( [ 2, 1 ], [ 0, 1 ], [ 4, 1 ] ).ev.map( ( e ) => e.m ), [ 4, 0, 2 ] );  // and within a tie they are listed so
} );

test( 'nobody sits in the row of a name closer than its ends', () => {
	const row = { x: 500, half: 200, y1: 300, y2: 340 }, frame = { W: 1000, H: 700 };
	const seats = [ { x: 330, y: 320 }, { x: 690, y: 310 }, { x: 500, y: 200 }, { x: 760, y: 320 }, { x: 320, y: 352 } ];
	assert.equal( K.clearRow( seats, row, 30, frame ), 3 );
	assert.deepEqual( seats.slice( 0, 2 ), [ { x: 270, y: 320 }, { x: 730, y: 310 } ] );            // out past the end on their own side
	assert.deepEqual( seats.slice( 2, 4 ), [ { x: 500, y: 200 }, { x: 760, y: 320 } ] );            // over the row, and past its end already: as they were
	assert.deepEqual( seats[ 4 ], { x: 270, y: 352 } );                                             // a mark just under the row is in it too
	// a frame too narrow to stand past the end: up over the row or down under it, whichever was nearer
	const tight = [ { x: 150, y: 305 }, { x: 420, y: 338 } ];
	K.clearRow( tight, { x: 250, half: 190, y1: 300, y2: 340 }, 30, { W: 500, H: 700 } );
	assert.deepEqual( tight, [ { x: 150, y: 282 }, { x: 420, y: 358 } ] );
} );

test( 'each kind of connection has its colour, and a tie wears that of the freest thing in it, a cut before a night', () => {
	const rec = ( tier ) => ( { kind: 'record', tier } ), show = ( tier ) => ( { kind: 'show', tier } );
	// Justin's four, in his order (27 Nov 2026: "more colors to differentiate the various types of connection"), then the rest
	assert.deepEqual( [ [ rec( 2 ), K.TRACK ], [ show( 2 ), K.STAGE ], [ rec( 1 ), K.TRACK ], [ show( 1 ), K.STAGE ] ].map( ( [ m, how ] ) => K.shade( m, how ) ),
		[ 'pt', 'ps', 'ft', 'fs' ] );
	assert.deepEqual( [ K.shade( show( 0 ), K.STAGE ), K.shade( rec( 0 ), K.TRACK ), K.shade( rec( 2 ), K.RECORD ) ], [ 't0', 't0', 't0' ] );
	assert.equal( K.shade( show( 2 ), K.TRACK ), 'ps' );                                    // a sit-in on a tape is a show's
	const music = [ rec( 2 ), show( 2 ), rec( 1 ), show( 0 ), show( 1 ) ].map( ( m, id ) => Object.assign( m, { id, date: '', key: 'k' + id } ) );
	const tieOf = ( ...ev ) => K.summarize( 0, 1, ev.map( ( [ m, how, w ] ) => ( { m, how, w, songs: how === K.TRACK ? [ 'A Song' ] : [] } ) ), music );
	assert.equal( K.tieShade( tieOf( [ 1, K.STAGE, 40 ], [ 0, K.TRACK, 1 ] ), music ), 'pt' );      // one Permanent cut among many nights: gold
	assert.equal( K.tieShade( tieOf( [ 1, K.STAGE, 1 ], [ 2, K.TRACK, 9 ] ), music ), 'ps' );       // a Permanent night over any Full cut
	assert.equal( K.tieShade( tieOf( [ 3, K.STAGE, 9 ], [ 4, K.STAGE, 1 ] ), music ), 'fs' );       // the Full night, not the one nothing vouches for
	assert.equal( K.tieShade( tieOf( [ 3, K.STAGE, 9 ] ), music ), 't0' );
	// only a record shared: the record's colour, dashed, and never the colour of playing together (Justin, 2 Dec 2026)
	assert.equal( K.tieShade( tieOf( [ 0, K.RECORD, 9 ] ), music ), 'pr' );
	assert.equal( K.tieShade( tieOf( [ 2, K.RECORD, 9 ] ), music ), 'fr' );
	assert.equal( K.tieShade( tieOf( [ 0, K.RECORD, 9 ], [ 4, K.STAGE, 1 ] ), music ), 'fs' );      // one night played together outranks any record shared
	assert.equal( K.tieShade( tieOf( [ 0, K.RECORD, 9 ], [ 3, K.STAGE, 1 ] ), music ), 't0' );      // even a night nothing vouches for
	// and wherever it is decided who is named, playing together comes before a record shared, however free the record
	assert.ok( K.loudness( tieOf( [ 3, K.STAGE, 1 ] ) ) > K.loudness( tieOf( [ 0, K.RECORD, 9 ] ) ) );
	assert.ok( K.loudness( tieOf( [ 0, K.RECORD, 1 ] ) ) > K.loudness( tieOf( [ 2, K.RECORD, 9 ] ) ) );      // of two records shared, the freer
	// a line a view makes with only a tier behind it says whether it is a show's; unsaid, it is drawn as a cut was
	assert.deepEqual( [ { played: true, tier: 2, show: true }, { played: true, tier: 2 }, { played: true, tier: 1, show: true }, { played: true, tier: 1 },
		{ played: true, tier: 0, show: true }, { played: false, tier: 2 } ].map( ( t ) => K.tieShade( t, music ) ), [ 'ps', 'pt', 'fs', 'ft', 't0', 'pr' ] );
	assert.deepEqual( [ { played: false, tier: 1 }, { played: false, tier: 0 }, { played: false }, null ].map( ( t ) => K.tieShade( t, music ) ), [ 'fr', 't0', 't0', 't0' ] );
} );

test( 'several ties run as one line are drawn as the least of them: a trunk that says nothing claims no more than each branch has', () => {
	const rec = ( tier ) => ( { kind: 'record', tier } ), show = ( tier ) => ( { kind: 'show', tier } );
	const music = [ rec( 2 ), show( 2 ), rec( 1 ), show( 0 ), show( 1 ) ].map( ( m, id ) => Object.assign( m, { id, date: '', key: 'k' + id } ) );
	const tieOf = ( ...ev ) => K.summarize( 0, 1, ev.map( ( [ m, how, w ] ) => ( { m, how, w, songs: how === K.TRACK ? [ 'A Song' ] : [] } ) ), music );
	const cut = tieOf( [ 0, K.TRACK, 1 ] ), night = tieOf( [ 1, K.STAGE, 3 ] ), fullCut = tieOf( [ 2, K.TRACK, 1 ] ), fullNight = tieOf( [ 4, K.STAGE, 1 ] );
	// Justin, 18 Dec 2026: Billy Strings to three he has shared stages with, and no cut. It was gold, whatever they were
	assert.equal( K.bundleShade( [ night, night, night ], music ), 'ps' );
	assert.equal( K.tieShade( { ev: [], played: true, tier: 2 }, music ), 'pt' );           // what the same stretch was handed to before: "as a track was"
	assert.equal( K.bundleShade( [ cut, cut ], music ), 'pt' );                             // gold where every one of them is
	// one of each: each step down the order takes the line with it
	assert.equal( K.bundleShade( [ cut, night ], music ), 'ps' );
	assert.equal( K.bundleShade( [ night, cut, fullCut ], music ), 'ft' );
	assert.equal( K.bundleShade( [ fullNight, cut, night, fullCut ], music ), 'fs' );
	assert.equal( K.bundleShade( [ cut, tieOf( [ 0, K.RECORD, 9 ] ) ], music ), 'pr' );     // a record shared and no more comes after any playing together
	assert.equal( K.bundleShade( [ tieOf( [ 0, K.RECORD, 9 ] ), tieOf( [ 2, K.RECORD, 9 ] ) ], music ), 'fr' );
	assert.equal( K.bundleShade( [ cut, tieOf( [ 3, K.STAGE, 9 ] ) ], music ), 't0' );      // and one nothing vouches for, after all
	assert.equal( K.bundleShade( [ cut ], music ), K.tieShade( cut, music ) );              // one tie alone: its own
	assert.equal( K.bundleShade( [], music ), 't0' );
} );

test( 'a piece stands as its kind does; a record whole, where no source says who is on which track, after them', () => {
	assert.equal( K.pieceStanding( G, G.pieces[ SILVER ] ), 5 );
	assert.equal( K.pieceStanding( G, G.pieces[ 1 ] ), 4 );                                       // a taper's tape
	assert.equal( K.pieceStanding( G, G.pieces[ K.findPiece( G, 'discogs:7', 'A Duet' ) ] ), 3 ); // a track on a Full Release
	assert.ok( K.pieceStanding( G, G.pieces[ 0 ] ) < 1 && K.pieceStanding( G, G.pieces[ 0 ] ) > K.pieceStanding( G, G.pieces[ 3 ] ) );
} );

test( 'the boxes find anything: a picker by name; a cut, a show, a record or a track by a name that says which it is', () => {
	const all = K.catalogue( G ), by = new Map( all.map( ( x ) => [ x.label, x.view ] ) );
	assert.equal( new Set( all.map( ( x ) => x.label.toLowerCase() ) ).size, all.length );
	NAMES.forEach( ( n, id ) => assert.deepEqual( by.get( n ), { a: id } ) );
	assert.deepEqual( by.get( 'Sam Grisman Project · live · 5 Jul 2025' ), { m: 1 } );             // never taken for the band of that name
	assert.deepEqual( by.get( 'Hello Decentralization · live · 2021' ), { m: 5 } );                // a block is said as its year
	assert.deepEqual( by.get( 'Safe, Sensible And Sane · record, Alison Brown · 2025' ), { m: 2 } );
	assert.deepEqual( by.get( 'Silver 44 · track on 4masks' ), { m: SILVER } );
	assert.ok( all.every( ( x ) => x.view.a !== undefined || / · (song|live|record|track)/.test( x.label ) ) );
	// A song the pages state a cut of is found as that cut, and not again as a track.
	const cuts = K.catalogue( K.build( Object.assign( {}, GRAPH, { songcast: { QmCut: { song: 'Silver 44', on: [ 0 ] } } } ) ) );
	assert.deepEqual( cuts.find( ( x ) => x.label === 'Silver 44 · song on 4masks' ).view, { s: 'Silver 44', cut: 'QmCut' } );
	assert.ok( !cuts.some( ( x ) => x.label === 'Silver 44 · track on 4masks' ) && cuts.some( ( x ) => x.label === 'Victory · track on 4masks' ) );
	// Two nights of one name in one year, dated by block: both are found, the second by its block as well.
	const TWICE = K.build( { v: 1, people: [ [ 'A', 1, '' ], [ 'B', 1, '' ] ], cast: [ [], [] ], ties: [ [ 0, 1, [ [ 0, 2, 1, [] ], [ 1, 2, 1, [] ] ] ] ],
		music: [ [ 'arthel:show:0-20550008', 'show', 'Band', 'block 20550008', 'The Room', 2, '', '' ], [ 'arthel:show:0-20557208', 'show', 'Band', 'block 20557208', 'The Room', 2, '', '' ] ] } );
	assert.deepEqual( K.catalogue( TWICE ).filter( ( x ) => x.view.m !== undefined ).map( ( x ) => x.label ),
		[ 'Band · live · 2024', 'Band · live · 2024 · block 20,557,208' ] );
	// Two tapes of one night are one piece, found once.
	const NIGHT = K.build( { v: 1, people: [ [ 'A', 1, '' ], [ 'B', 1, '' ] ], cast: [ [], [] ], ties: [ [ 0, 1, [ [ 0, 2, 1, [] ], [ 1, 2, 1, [] ] ] ] ],
		music: [ [ 'lma:t1', 'show', 'Band', '2025-06-14', 'Band Live', 2, '', '' ], [ 'lma:t2', 'show', 'Band', '2025-06-14', 'Band Live (another taper)', 2, '', '' ] ] } );
	assert.deepEqual( K.catalogue( NIGHT ).map( ( x ) => x.label ), [ 'A', 'B', 'Band · live · 14 Jun 2025' ] );
	// A record nobody here is on has nothing to show, and isn't offered; two pressings of one record are offered once.
	const SHELF = K.build( { v: 1, people: [ [ 'A', 1, '' ], [ 'B', 1, '' ] ], cast: [ [], [], [] ],
		ties: [ [ 0, 1, [ [ 0, 1, 1, [] ], [ 1, 1, 1, [] ] ] ] ],
		music: [ [ 'discogs:1', 'record', 'Someone', '2026', 'A Single', 1, '', '' ], [ 'discogs:2', 'record', 'Someone', '2026', 'A Single', 1, '', '' ],
			[ 'arthel:empty', 'record', '', '', 'Nobody On It', 2, '', '' ] ] } );
	assert.deepEqual( K.catalogue( SHELF ).map( ( x ) => [ x.label, x.view ] ), [ [ 'A', { a: 0 } ], [ 'B', { a: 1 } ], [ 'A Single · record, Someone · 2026', { m: 0 } ] ] );
} );

test( 'between two pickers, a way round by studio tracks comes before one by shows as free, however many the shows', () => {
	const WAYS = K.build( { v: 1, people: [ 'A', 'B', 'X', 'Y' ].map( ( n ) => [ n, 1, '' ] ), cast: [ [], [] ],
		music: [ [ 'arthel:rec', 'record', '', '', 'A Record', 2, '', '' ], [ 'lma:show', 'show', 'Band', '2025-01-01', 'A Show', 2, '', '' ] ],
		ties: [ [ 0, 2, [ [ 1, 2, 9, [] ] ] ], [ 1, 2, [ [ 1, 2, 9, [] ] ] ], [ 0, 3, [ [ 0, 3, 1, [ 'A Song' ] ] ] ], [ 1, 3, [ [ 0, 3, 1, [ 'A Song' ] ] ] ] ] } );
	const ways = K.mutuals( WAYS, 0, 1 );
	assert.deepEqual( ways.map( ( m ) => [ WAYS.people[ m.id ].name, m.rank, m.tier ] ), [ [ 'Y', 5, 2 ], [ 'X', 4, 2 ] ] );
} );

test( 'the way home from a cut ends at its artist, then its writer on the track, then the ensemble', () => {
	// Justin, #connectome, 15 Nov 2026, 07:29Z
	const cut = { artist: JUSTIN, writers: [ MOLLY ], pickers: [ [ KYLE, 'banjo' ], [ MOLLY, 'guitar' ], [ JUSTIN, 'guitar' ], [ -1, 'x' ] ] };
	assert.deepEqual( K.homeward( cut, KYLE ), [ JUSTIN, MOLLY ] );          // from anyone else's view: the artist
	assert.deepEqual( K.homeward( cut, JUSTIN ), [ MOLLY, KYLE ] );          // from the artist's own: the writer
	assert.deepEqual( K.homeward( { ...cut, writers: [ JUSTIN ] }, JUSTIN ), [ KYLE, MOLLY ] );   // both are the middle: the ensemble
	assert.deepEqual( K.homeward( { artist: null, writers: [], pickers: [ [ SAM, 'bass' ] ] }, KYLE ), [ SAM ] );
	assert.deepEqual( K.homeward( { artist: VICKIE, pickers: [] }, KYLE ), [ VICKIE ] );         // an older graph.json: no writers
} );

/* A bacon graph kept as shared (Justin, #connectome, 16 Nov 2026). */

const SHARED = Object.assign( {}, GRAPH, {
	made: MUSIC.map( ( _, i ) => ( i === 0 ? [ JUSTIN ] : [] ) ),
	cast: MUSIC.map( ( _, i ) => ( i === 0 ? [ [ KYLE, 'banjo' ], [ JUSTIN, 'guitar' ], [ LONE, 'bass' ] ] : [] ) ),
	songcast: { QmSilver44: { song: 'Silver 44', on: [ 0 ], artist: JUSTIN, writers: [ VICKIE ], pickers: [ [ KYLE, 'banjo' ], [ LONE, 'bass' ] ] } },
	songs: { 'Silver 44': '/wiki/Song:Silver_44', 'Elsewhere': '/wiki/Song:Elsewhere' },
	plays: { 'Silver 44': 'QmSilver44', 'A Duet': 'QmSomeoneElses' }
} );
const nameOf = ( g, i ) => g.people[ i ][ 0 ];

test( 'a view is kept by its kind: a constellation, a relationship, a lineup; not the walk, yet', () => {
	assert.equal( K.kindOf( { a: KYLE } ), 'c' );
	assert.equal( K.kindOf( { a: KYLE, keep: [ JUSTIN ], by: 2 } ), 'c' );
	assert.equal( K.kindOf( { a: KYLE, b: JUSTIN } ), 'r' );
	assert.equal( K.kindOf( { m: 3 } ), 'm' );
	assert.equal( K.kindOf( { s: 'Silver 44', cut: 'QmSilver44' } ), 'm' );
	assert.equal( K.kindOf( { walk: true } ), null );
	assert.equal( K.kindOf( null ), null );
} );

test( 'a kept graph holds the ties among those in sight, all they say, and no tie to anyone else', () => {
	const k = K.keep( SHARED, [ MOLLY, KYLE, JUSTIN ] );
	const names = k.people.map( ( p ) => p[ 0 ] );
	// In sight, and named for the record they share: its maker and its cut's writer. Not its bassist, out of sight.
	assert.deepEqual( names, [ 'Kyle', 'Justin', 'Molly', 'Vickie' ] );
	assert.deepEqual( k.ties.map( ( [ a, b, evs ] ) => [ names[ a ], names[ b ], evs.map( ( e ) => k.music[ e[ 0 ] ][ 0 ] ) ] ), [
		[ 'Kyle', 'Justin', [ 'arthel:4masks', 'arthel:show:0-1' ] ],
		[ 'Kyle', 'Molly', [ 'lma:sgp', 'lma:old' ] ],
		[ 'Justin', 'Molly', [ 'discogs:7' ] ]
	] );
	assert.ok( !k.music.some( ( m ) => m[ 0 ] === 'discogs:8' ) );                // only Justin and Sam's: Sam is out of sight
	assert.deepEqual( k.made[ 0 ].map( ( p ) => names[ p ] ), [ 'Justin' ] );
	assert.deepEqual( k.cast[ 0 ].map( ( c ) => [ names[ c[ 0 ] ], c[ 1 ] ] ), [ [ 'Kyle', 'banjo' ], [ 'Justin', 'guitar' ] ] );
	assert.deepEqual( k.songcast.QmSilver44.pickers.map( ( p ) => names[ p[ 0 ] ] ), [ 'Kyle' ] );
	assert.deepEqual( Object.keys( k.songcast ), [ 'QmSilver44' ] );
	const cut = k.songcast.QmSilver44;
	assert.deepEqual( [ names[ cut.artist ], cut.writers.map( ( w ) => names[ w ] ), cut.on ], [ 'Justin', [ 'Vickie' ], [ 0 ] ] );
	assert.deepEqual( k.songs, { 'Silver 44': '/wiki/Song:Silver_44' } );
	assert.deepEqual( k.plays, { 'Silver 44': 'QmSilver44' } );
	assert.equal( k.built, GRAPH.built );
} );

test( 'a hub keeps every tie it has: who of a middle\'s company is drawn is chosen from all of it', () => {
	const k = K.keep( SHARED, [ KYLE, JUSTIN ], [], [ KYLE ] );
	const names = k.people.map( ( p ) => p[ 0 ] );
	const pairs = k.ties.map( ( [ a, b ] ) => names[ a ] + '-' + names[ b ] );
	assert.deepEqual( pairs, [ 'Kyle-Justin', 'Kyle-Molly', 'Kyle-Sam', 'Kyle-Choir' ] );   // not Justin-Sam: Sam came by Kyle
	const kept = K.build( k ), kyle = kept.byName.get( 'kyle' );
	assert.deepEqual( K.company( kept, kyle ).map( ( c ) => c.id ).sort(), K.company( G, KYLE ).map( ( c ) => kept.byName.get( NAMES[ c.id ].toLowerCase() ) ).sort() );
} );

test( 'a kept graph draws as the whole does, from only what was in sight', () => {
	const kept = K.build( K.keep( SHARED, [ KYLE, JUSTIN, MOLLY ] ) );
	const kyle = kept.byName.get( 'kyle' ), justin = kept.byName.get( 'justin' );
	assert.deepEqual( K.company( kept, kyle ).map( ( c ) => kept.people[ c.id ].name ).sort(), [ 'Justin', 'Molly' ] );
	const was = tie( KYLE, JUSTIN ), is = kept.adj[ kyle ].get( justin );
	assert.deepEqual( [ is.times, is.shows, is.records, is.tracks, is.tier, is.w ], [ was.times, was.shows, was.records, was.tracks, was.tier, was.w ] );
	assert.equal( kept.people[ kept.byName.get( 'vickie' ) ].name, 'Vickie' );
	assert.equal( kept.adj[ kept.byName.get( 'vickie' ) ].size, 0 );           // a writer by name, with none of her ties
} );

test( 'the same view kept twice is the same graph, whatever order its pickers came in', () => {
	const one = K.keptText( K.keep( SHARED, [ KYLE, JUSTIN, MOLLY ] ) ), two = K.keptText( K.keep( SHARED, [ MOLLY, JUSTIN, KYLE, KYLE ] ) );
	assert.equal( one, two );
	assert.notEqual( one, K.keptText( K.keep( SHARED, [ KYLE, JUSTIN ] ) ) );
} );

test( 'a kept graph\'s text is plain ASCII with no "<", and reads back as it was', () => {
	const doc = { on: [ 'Béla Fleck', 'Ólafur', '<b>Bold</b>', 'Emoji 🎻' ] };
	const text = K.keptText( doc );
	assert.match( text, /^[\x20-\x7e]*$/ );
	assert.ok( !text.includes( '<' ) );
	assert.deepEqual( JSON.parse( text ), doc );
} );

test( 'a kept graph\'s ID is its kind and fifty bits of its SHA-256, in letters that read aloud', async () => {
	assert.equal( await K.keptId( 'c', 'abc' ), 'cq9w1dfwf07' );               // worked out in Python, apart from this code
	assert.equal( await K.keptId( 'c', '{"bacon":1}' ), 'cdwv0g0t5w5' );
	const id = await K.keptId( 'r', K.keptText( K.keep( SHARED, [ KYLE, JUSTIN ] ) ) );
	assert.match( id, K.KEPT_ID );
	assert.equal( id[ 0 ], 'r' );
	assert.ok( !K.KEPT_ID.test( 'cq9w1dfwf0i' ) && !K.KEPT_ID.test( 'xq9w1dfwf07' ) && !K.KEPT_ID.test( 'cq9w1dfwf0' ) );
} );

test( 'opened later, a kept graph says which of its ties have lost a source, lost them all, or are new', () => {
	const sight = [ KYLE, JUSTIN, MOLLY, VICKIE ];
	const kept = K.build( K.keep( SHARED, sight ) );
	// Since then: Kyle and Molly's 2019 tape was found to be someone else; Justin and Molly's record too;
	// and Justin and Vickie turned up together on a record.
	const later = Object.assign( {}, SHARED, { ties: SHARED.ties
		.map( ( [ a, b, evs ] ) => [ a, b, a === KYLE && b === MOLLY ? evs.filter( ( e ) => e[ 0 ] !== 4 ) : evs ] )
		.filter( ( [ a, b ] ) => !( a === JUSTIN && b === MOLLY ) )
		.concat( [ [ JUSTIN, VICKIE, [ [ 3, 3, 1, [ 'New' ] ] ] ] ] ) } );
	const s = K.since( kept, K.build( later ), sight.map( ( i ) => nameOf( SHARED, i ) ) );
	assert.equal( s.state.get( K.pairName( 'Kyle', 'Justin' ) ), 'same' );
	assert.equal( s.state.get( K.pairName( 'Molly', 'Kyle' ) ), 'changed' );
	assert.equal( s.state.get( K.pairName( 'Justin', 'Molly' ) ), 'gone' );
	assert.equal( s.state.get( K.pairName( 'Molly', 'Vickie' ) ), 'same' );
	assert.deepEqual( [ s.changed, s.gone, s.grown ], [ 1, 1, 1 ] );
	assert.equal( K.since( kept, K.build( SHARED ), sight.map( ( i ) => nameOf( SHARED, i ) ) ).gone, 0 );
} );

/* A QR code of where the reader is (Justin, #connectome, 16 Nov 2026). */

import { createHash } from 'node:crypto';
const qrPrint = ( q ) => createHash( 'sha256' ).update( q.rows.map( ( r ) => r.join( '' ) ).join( '\n' ) ).digest( 'hex' ).slice( 0, 16 );

test( 'a QR code is the smallest version that holds the text', () => {
	assert.equal( K.qrCode( 'x'.repeat( 17 ), 'L' ).version, 1 );           // version 1 at L holds 17 bytes
	assert.equal( K.qrCode( 'x'.repeat( 18 ), 'L' ).version, 2 );
	assert.equal( K.qrCode( 'x'.repeat( 14 ), 'M' ).version, 1 );
	assert.equal( K.qrCode( 'x'.repeat( 15 ), 'M' ).version, 2 );
	const q = K.qrCode( 'https://pickipedia.xyz' );
	assert.deepEqual( [ q.version, q.size, q.rows.length, q.rows[ 0 ].length ], [ 2, 25, 25, 25 ] );
	assert.throws( () => K.qrCode( 'x'.repeat( 3000 ) ), RangeError );
} );

test( 'a QR code says its level and mask where a reader looks for them', () => {
	for ( const ecl of [ 'L', 'M' ] ) {
		for ( let mask = 0; mask < 8; mask++ ) {
			const { rows } = K.qrCode( 'https://pickipedia.xyz/bacon/cepkp1cxqmc', ecl, mask );
			const at = [ [ 8, 0 ], [ 8, 1 ], [ 8, 2 ], [ 8, 3 ], [ 8, 4 ], [ 8, 5 ], [ 8, 7 ], [ 8, 8 ], [ 7, 8 ], [ 5, 8 ], [ 4, 8 ], [ 3, 8 ], [ 2, 8 ], [ 1, 8 ], [ 0, 8 ] ];
			const bits = at.reduce( ( b, [ x, y ], i ) => b | ( rows[ y ][ x ] << i ), 0 ) ^ 0x5412;
			let rem = bits;
			for ( let i = 14; i >= 10; i-- ) {
				if ( ( rem >>> i ) & 1 ) {
					rem ^= 0x537 << ( i - 10 );
				}
			}
			assert.equal( rem, 0, 'the format bits are a BCH code word' );
			assert.deepEqual( [ bits >>> 13, ( bits >>> 10 ) & 7 ], [ ecl === 'L' ? 1 : 0, mask ] );
		}
	}
} );

test( 'QR codes a reader read back whole stay as they were', () => {
	// Each was drawn, then read by zxing-cpp to the same text (16 Nov 2026): versions 2, 3, 6 and 18.
	assert.equal( qrPrint( K.qrCode( 'https://pickipedia.xyz', 'L' ) ), '459755bfb71f347f' );
	assert.equal( qrPrint( K.qrCode( 'https://pickipedia.xyz/bacon/cepkp1cxqmc', 'L' ) ), 'd5c686acf8af945b' );
	assert.equal( qrPrint( K.qrCode( 'https://pickipedia.xyz/bacon?p=Justin+Myles+Holmes&keep=Kyle+Tuttle%2CBronwyn&by=lma%3AEastNashGrass2024-06-30&on=Big+Sandy', 'L' ) ), '8db2a4bc92538d11' );
	assert.equal( qrPrint( K.qrCode( 'https://pickipedia.xyz/bacon?' + 'p=Vickie+Vaughn&'.repeat( 30 ), 'M' ) ), '2c1cfb3f5af21c41' );
} );

test( 'a QR code is drawn as one path, a unit a module, inside a quiet zone of four', () => {
	const q = K.qrCode( 'https://pickipedia.xyz' ), p = K.qrPath( q );
	assert.equal( p.side, 33 );
	assert.equal( ( p.d.match( /M/g ) || [] ).length, q.rows.flat().filter( Boolean ).length );
	assert.ok( p.d.startsWith( 'M4 4h1v1h-1z' ) );                         // the finder's corner
} );

test( 'a ring with its card out leaves the upper right place empty, and stands nobody straight over or under the middle (Justin, 20 Nov 2026)', () => {
	for ( let n = 3; n <= 12; n++ ) {
		const { turn, gap } = K.gapFor( n );
		const lay = K.ego( { W: 900, H: 700, named: n, dots: 0, turn } );
		assert.equal( lay.named.length, n );
		const left = lay.named[ gap ];
		// the place left out is the one nearest 45 degrees up and to the right, and is in that quarter
		const off = ( p ) => Math.abs( ( ( p.angle + 45 ) % 360 + 540 ) % 360 - 180 );
		assert.ok( lay.named.every( ( p ) => off( left ) <= off( p ) + 1e-9 ), `n=${ n }: nearest the corner` );
		assert.ok( left.x > lay.C.x && left.y < lay.C.y, `n=${ n }: up and to the right` );
		assert.ok( Math.abs( turn ) <= 180 / n + 1e-9, `n=${ n }: at most half a step round` );
		for ( const [ i, p ] of lay.named.entries() ) {
			if ( i !== gap ) {
				assert.ok( Math.abs( ( ( p.angle % 180 ) + 180 ) % 180 - 90 ) >= 8 - 1e-9 || turn === 0, `n=${ n }: place ${ i } stands clear of twelve and six` );
			}
		}
	}
	assert.equal( Math.abs( K.gapFor( 6 ).turn ), 30 );                  // six: turned half a step so one is at the corner, and five stay
	assert.equal( K.gapFor( 8 ).turn, 0 );                               // eight: a turn would stand two upright
	assert.deepEqual( K.gapFor( 2 ), { turn: 90, gap: -1 } );            // two: turned clear of the corner, both stay
	assert.deepEqual( K.gapFor( 1 ), { turn: 0, gap: -1 } );
	assert.deepEqual( K.ego( { W: 900, H: 700, named: 6, dots: 0 } ).named.map( ( p ) => p.angle ), [ -75, -15, 45, 105, 165, 225 ] );   // not asked to turn: as it was
} );

test( 'while a song plays: the rest of the band, the ring that seats them, and a place over the middle', () => {
	const G = { people: [ {}, {}, {}, {} ] };
	const cut = { pickers: [ [ 2, 'banjo' ], [ 0, 'guitar' ], [ -1, 'fiddle' ], [ 3, 'bass' ], [ 0, 'vocals' ], [ 9, 'drums' ] ] };
	assert.deepEqual( K.bandOf( G, cut, 0 ), [ 2, 3 ] );               // the soloist left out; one the graph doesn't know, and one past its end, too
	assert.deepEqual( K.bandOf( G, cut, 2 ), [ 0, 3 ] );               // each once, in the page's order
	assert.deepEqual( K.bandOf( G, null, 0 ), [] );
	// five others, the song and the card's corner: seven places in the pane at 1366x768 (557x734), whoever takes the solo
	assert.equal( K.bandSeats( 5, 6, true, 557, 734 ), 7 );
	assert.equal( K.bandSeats( 5, 6, false, 557, 734 ), 6 );
	assert.equal( K.bandSeats( 7, 6, true, 557, 734 ), 9 );            // a band of eight
	assert.equal( K.bandSeats( 7, 6, true, 567, 573 ), 8 );            // a shorter frame holds eight places: one of the seven is a bead
	assert.equal( K.bandSeats( 5, 4, true, 390, 460 ), 6 );            // a phone: six places, four of the five named
	assert.equal( K.bandSeats( 1, 8, true, 1111, 1046 ), 8 );          // a duo: never fewer than the frame names anyway
	// seven places: turned so one is at the corner, though that stands one nearly straight over the middle; never under it
	assert.equal( K.gapFor( 7 ).turn, 0 );
	assert.ok( Math.abs( K.gapFor( 7, true ).turn + 19.29 ) < 0.01 );
	assert.equal( K.gapFor( 8, true ).turn, 0 );                        // eight: the turn would stand one straight under
} );

/* A trunk (Justin, #connectome, 21 Nov 2026, 01:56Z): those between two pickers who share one show with an end are one line from that end. */
const TRUNKS = K.build( {
	v: 1, built: '2026-11-21', month: '2026-11', featured: [],
	people: [ 'Honza', 'Jakub', 'Jirka', 'Petr', 'Jarda', 'Sky', 'Solo' ].map( ( n ) => [ n, 0, '' ] ),
	music: [
		[ 'show:one', 'show', '', 'block 17350845', 'The First Night', 2, 'gh/1.yaml', '' ],
		[ 'show:two', 'show', '', 'block 17451407', 'The Second Night', 2, 'gh/2.yaml', '' ],
		[ 'show:three', 'show', '', 'block 22504683', 'A Later Night', 2, 'gh/3.yaml', '' ],
		[ 'discogs:9', 'record', 'Some Band', '2020', 'A Record', 1, 'https://www.discogs.com/release/9', '' ]
	],
	cast: [ [], [], [], [] ],
	ties: [
		[ 0, 1, [ [ 0, 2, 1, [] ], [ 1, 2, 1, [] ], [ 2, 2, 1, [] ] ] ],
		[ 0, 2, [ [ 0, 2, 1, [] ], [ 1, 2, 1, [] ] ] ], [ 1, 2, [ [ 0, 2, 1, [] ], [ 1, 2, 1, [] ] ] ],
		[ 0, 3, [ [ 0, 2, 1, [] ], [ 1, 2, 1, [] ] ] ], [ 1, 3, [ [ 0, 2, 1, [] ], [ 1, 2, 1, [] ] ] ],
		[ 0, 4, [ [ 0, 2, 1, [] ] ] ], [ 1, 4, [ [ 0, 2, 1, [] ], [ 1, 2, 1, [] ] ] ],
		[ 0, 5, [ [ 2, 2, 1, [] ] ] ], [ 1, 5, [ [ 2, 2, 1, [] ], [ 3, 3, 1, [ 'A Song' ] ] ] ],
		[ 0, 6, [ [ 3, 3, 1, [ 'A Song' ] ] ] ], [ 1, 6, [ [ 3, 3, 1, [ 'Another' ] ] ] ]
	],
	songs: {}, plays: {}
} );

test( 'those who share one show with an end are one group: the most first, each piece said once, the far end saying another they all share', () => {
	const who = ( g ) => g.members.map( ( x ) => TRUNKS.people[ x.id ].name ).sort();
	const { groups, left } = K.trunks( TRUNKS, K.mutuals( TRUNKS, 0, 1 ) );
	assert.equal( groups.length, 2 );
	assert.deepEqual( who( groups[ 0 ] ), [ 'Jarda', 'Jirka', 'Petr' ] );
	assert.equal( groups[ 0 ].side, 'a' );
	assert.equal( groups[ 0 ].m, 0 );                               // the first night: all three were on it with Honza
	assert.deepEqual( groups[ 0 ].say, { m: 0, how: K.STAGE, songs: [] } );
	assert.equal( groups[ 0 ].far.m, 1 );                           // and with Jakub the second night as well: another piece, not the same one twice
	assert.equal( groups[ 0 ].same, true );
	// the other two are on one record with Jakub, on different songs of it: a group from his end, which says the record
	assert.deepEqual( who( groups[ 1 ] ), [ 'Sky', 'Solo' ] );
	assert.equal( groups[ 1 ].side, 'b' );
	assert.deepEqual( groups[ 1 ].say, { m: 3, how: K.STAGE, songs: [] } );
	assert.equal( groups[ 1 ].far, null );                          // with Honza they share nothing in common: a later night one, the record the other
	assert.equal( groups[ 1 ].same, false );
	assert.equal( left.length, 0 );
	// a group is no bigger than asked, its loudest; the ones cut are not gathered again under the same piece
	const two = K.trunks( TRUNKS, K.mutuals( TRUNKS, 0, 1 ), { most: 2 } );
	assert.equal( two.groups[ 0 ].members.length, 2 );
	assert.ok( two.groups.every( ( g, i ) => two.groups.every( ( o, j ) => i === j || ( g.m !== o.m && ( !o.far || g.m !== o.far.m ) ) ) ) );
	// a piece already said elsewhere is no trunk's
	assert.ok( K.trunks( TRUNKS, K.mutuals( TRUNKS, 0, 1 ), { not: [ 0 ] } ).groups.every( ( g ) => g.m !== 0 && ( !g.far || g.far.m !== 0 ) ) );
	// with nobody sharing a piece, no groups, and everyone left
	assert.equal( K.trunks( TRUNKS, K.mutuals( TRUNKS, 0, 1 ), { min: 9 } ).groups.length, 0 );
	assert.equal( K.trunks( TRUNKS, K.mutuals( TRUNKS, 0, 1 ), { min: 9 } ).left.length, 5 );
} );

test( 'a trunk says the record, with the one song all of its pickers share with the end, where there is one', () => {
	const m = ( id, a, b ) => ( { id, ta: { ev: a }, tb: { ev: b } } );
	const one = K.trunks( TRUNKS, [ m( 2, [ { m: 3, how: 3, songs: [ 'A Song', 'B' ] } ], [ { m: 0, how: 2, songs: [] } ] ), m( 3, [ { m: 3, how: 3, songs: [ 'A Song' ] } ], [ { m: 1, how: 2, songs: [] } ] ) ] );
	assert.deepEqual( one.groups[ 0 ].say, { m: 3, how: K.TRACK, songs: [ 'A Song' ], rec: true } );
	assert.equal( one.groups[ 0 ].far, null );                      // nothing all of them share with the other end
	assert.equal( one.groups[ 0 ].same, false );
	const none = K.trunks( TRUNKS, [ m( 2, [ { m: 3, how: 3, songs: [ 'A Song' ] } ], [] ), m( 3, [ { m: 3, how: 1, songs: [] } ], [] ) ] );
	assert.deepEqual( none.groups[ 0 ].say, { m: 3, how: K.RECORD, songs: [] } );   // one of them only on the record: the record, and not as played
} );

/* A fork that is a band (Justin, #connectome, 28 Dec 2026, 11:52Z): four of one night, between two more of the same band. */
const FORKBAND = ( bands, over = {} ) => {
	const night = [ 0, 1, 2, 3, 4, 5 ], ties = [];
	for ( let i = 0; i < 6; i++ ) {
		for ( let j = i + 1; j < 6; j++ ) {
			ties.push( [ i, j, [ [ 0, 2, 1, [] ] ] ] );
		}
	}
	return K.build( Object.assign( {
		v: 1, built: '2026-12-28', month: '2026-12', featured: [],
		people: [ 'End One', 'End Two', 'Fiddle', 'Bass', 'Guitar', 'Brother', 'Guest' ].map( ( n ) => [ n, 0, '' ] ),
		music: [ [ 'lma:night', 'show', 'The Mountain Boys', '2025-12-19', 'The Mountain Boys Live', 2, 'https://archive.org/details/night', '' ],
			[ 'lma:other', 'show', 'Somebody Else', '2025-01-01', 'Another Night', 2, 'https://archive.org/details/other', '' ] ],
		cast: [ night.map( ( p ) => [ p, '' ] ), [ 2, 3, 6 ].map( ( p ) => [ p, '' ] ) ], ties, songs: {}, plays: {}, bands,
		acts: { 0: [ [ 'The Mountain Boys', night, -1 ] ], 1: [ [ 'Somebody Else', [ 6 ], -1 ] ] }
	}, over ) );
};
const ROSTER = ( ids ) => [ [ 'The Mountain Boys', '', -1, '', [ 'Mountain Boys' ], ids.map( ( id ) => [ id, 'banjo', '', '' ] ), [ 0 ], [] ] ];
const forked = ( G, m = 0, far = null ) => ( { m, far: far === null ? null : { m: far } } );

test( 'a fork is a band where the band\'s own page names every picker of it, on a night billed to it', () => {
	const all = FORKBAND( ROSTER( [ 0, 1, 2, 3, 4, 5 ] ) );
	const got = K.forkBand( all, forked( all ), [ 2, 3, 4, 5 ], [ 0, 1 ] );
	assert.equal( got.band.name, 'The Mountain Boys' );
	assert.equal( got.m, 0 );
	assert.deepEqual( got.ids, [ 2, 3, 4, 5, 0, 1 ] );                // the two ends are in it as well
	assert.equal( got.of, 6 );
	// the trunk as trunks() has it says so too, and a fork that was cut to three of the four is the band still
	const { groups } = K.trunks( all, K.mutuals( all, 0, 1 ) );
	assert.equal( groups.length, 1 );
	assert.equal( K.forkBand( all, groups[ 0 ], groups[ 0 ].members.map( ( x ) => x.id ), [ 0, 1 ] ).band.name, 'The Mountain Boys' );
	assert.ok( K.forkBand( all, forked( all ), [ 2, 3, 4 ], [ 0, 1 ] ) );
	// the piece at the far end is asked too
	assert.equal( K.forkBand( all, forked( all, 1, 0 ), [ 2, 3, 4, 5 ], [ 0, 1 ] ).m, 0 );
	assert.equal( K.forkBand( all, forked( all, 1 ), [ 2, 3, 4, 5 ], [ 0, 1 ] ), null );
	// a record billed another way the page gives is the band's
	const billed = FORKBAND( ROSTER( [ 0, 1, 2, 3, 4, 5 ] ), { acts: {}, music: [ [ 'lma:night', 'show', 'MOUNTAIN BOYS', '2025-12-19', 'x', 2, 'https://archive.org/details/night', '' ] ], cast: [ [ 0, 1, 2, 3, 4, 5 ].map( ( p ) => [ p, '' ] ) ] } );
	assert.equal( K.forkBand( billed, forked( billed ), [ 2, 3, 4, 5 ], [ 0, 1 ] ).band.name, 'The Mountain Boys' );
} );

test( 'a fork of guests is no band, nor a part of one, nor a band whose page nobody has verified', () => {
	const none = FORKBAND( [] ), five = FORKBAND( ROSTER( [ 0, 1, 2, 3, 4 ] ) ), all = FORKBAND( ROSTER( [ 0, 1, 2, 3, 4, 5 ] ) );
	assert.equal( K.forkBand( none, forked( none ), [ 2, 3, 4, 5 ], [ 0, 1 ] ), null );      // no page: the tape's billing alone is not asked
	assert.equal( K.forkBand( five, forked( five ), [ 2, 3, 4, 5 ], [ 0, 1 ] ), null );      // one of the fork is a guest that night
	assert.ok( K.forkBand( five, forked( five ), [ 2, 3, 4 ], [ 0, 1 ] ) );                  // and the rest without them are the band
	assert.equal( K.forkBand( all, forked( all ), [ 2, 3 ], [ 6, 6 ] ), null );              // two of six
	assert.equal( K.forkBand( all, forked( all ), [ 2, 3, 4 ], [ 6, 6 ] ), null );           // half of it is not most of it
	assert.ok( K.forkBand( all, forked( all ), [ 2, 3, 4 ], [ 0, 6 ] ) );                    // four of six, one of them an end
	assert.equal( K.forkBand( all, forked( all ), [], [ 0, 1 ] ), null );
	const duo = FORKBAND( ROSTER( [ 2, 3 ] ) );
	assert.equal( K.forkBand( duo, forked( duo ), [ 2, 3 ], [ 0, 1 ] ), null );              // two is no fork's band: three or more
} );

test( 'a band\'s name over its fork: room of its own over the first picker, and the ground goes round the lot', () => {
	const marks = [ { r: 16, w: 120 }, { r: 9, w: 90 }, { r: 9, w: 100 } ], frame = { W: 1200, H: 700, la: 110, lb: 110, fill: 3 };
	const lay = ( head, first ) => K.rainbow( Object.assign( { strands: [ { half: 15, marks: [ { pill: true, w: 220 } ] } ].concat( first ? [ { half: 15, marks: [ { r: 9, w: 100 } ] } ] : [], [ { half: 0, marks: [], group: { marks, wa: 157, wb: 0, head } } ] ) }, frame ) );
	const at = K.fork( 1200, 700, 110, 110, 157, 0 );
	assert.ok( Math.abs( K.trunkHalf( marks, at, 30 ) - K.trunkHalf( marks, at ) - 15 / ( 4 * at.tM * ( 1 - at.tM ) ) ) < 1e-9 );
	for ( const first of [ false, true ] ) {                             // over the straight line, and under it
		const L = lay( { h: 30, w: 260 }, first ), st = L.strands[ L.strands.length - 1 ], g = st.group, top = g.rows[ 0 ].y - marks[ 0 ].r;
		assert.equal( st.side, first ? 1 : 0 );
		assert.ok( g.head.y + 15 <= top + 0.01 && g.head.y + 15 > top - 12, 'hard by the first of them, and clear of their circle' );
		assert.ok( Math.abs( g.head.x - g.rows[ 0 ].x ) < 0.01 );
		assert.ok( L.taken.some( ( b ) => b.x2 - b.x1 === 266 && Math.abs( ( b.y1 + b.y2 ) / 2 - g.head.y ) < 0.01 ), 'nothing else is set down on it' );
		assert.equal( g.top, g.head.y - 15 );
		// it has its own height of the room, not its pickers' or the next strand's: the lot stands even about the trunk
		const c = 4 * g.tM * ( 1 - g.tM ), tall = 2 * c * ( K.trunkHalf( marks, at, 30 ) - 4 );
		assert.ok( g.top >= L.A.y - st.h * c - 1.35 * tall / 2 - 0.01 );
		assert.equal( g.foot, g.rows[ 2 ].y + 9 + 22 );
		// the ground: round every picker's row, from end to end where an end is in the band, from the fork where not
		const inside = ( pts, p ) => pts.reduce( ( on, q, i ) => { const o = pts[ ( i || pts.length ) - 1 ]; return ( q.y > p.y ) !== ( o.y > p.y ) && p.x < ( o.x - q.x ) * ( p.y - q.y ) / ( o.y - q.y ) + q.x ? !on : on; }, false );
		const both = K.forkGround( L.A, L.B, st.h, g, g.top, g.foot, { a: true, b: true } ), alone = K.forkGround( L.A, L.B, st.h, g, g.top, g.foot );
		for ( const pts of [ both, alone ] ) {
			g.rows.forEach( ( r, k ) => assert.ok( inside( pts, { x: r.x, y: r.y - marks[ k ].r } ) && inside( pts, { x: r.x, y: r.y + marks[ k ].r } ) ) );
			assert.ok( inside( pts, g.head ) );
			// a branch never leaves it
			g.rows.forEach( ( r ) => K.run( L.A, L.B, st.h, r.h, g.tF, g.tM, 0, 0.4, 20 ).slice( 1 ).forEach( ( p ) => assert.ok( inside( pts, p ) ) ) );
		}
		assert.ok( Math.hypot( both[ 0 ].x - L.A.x, both[ 0 ].y - L.A.y ) < 0.01 && both.some( ( p ) => Math.hypot( p.x - L.B.x, p.y - L.B.y ) < 0.01 ) );
		assert.ok( Math.min( ...alone.map( ( p ) => p.x ) ) > L.A.x + 150 && Math.max( ...alone.map( ( p ) => p.x ) ) < L.B.x - 30 );
	}
	const bare = lay( null, false ).strands[ 1 ].group;
	assert.equal( bare.head, null );                                    // a fork that is no band is set as it was
	assert.ok( bare.top < bare.rows[ 0 ].y - 16 );
} );

test( 'the bands among those tied to both ends of a hop: by a fork\'s rule, the most of whom are here first', () => {
	// Justin, #connectome, 28 Dec 2026, 21:14Z, of Shay Morgan to Christian Ward: "why doesn't it appear in rainbow hops?"
	const all = FORKBAND( ROSTER( [ 0, 1, 2, 3, 4, 5 ] ) ), list = K.mutuals( all, 0, 1 );
	const [ got, ...more ] = K.hopBands( all, 0, 1, list );
	assert.equal( more.length, 0 );
	assert.equal( got.band.name, 'The Mountain Boys' );
	assert.equal( got.m, 0 );
	assert.deepEqual( got.members, list );                             // the list's own entries, in its order
	assert.deepEqual( [ ...got.ids ].sort(), [ 0, 1, 2, 3, 4, 5 ] );
	// one end a guest that night: the band is there all the same, without them
	const guest = FORKBAND( ROSTER( [ 1, 2, 3, 4, 5 ] ) );
	assert.deepEqual( [ ...K.hopBands( guest, 0, 1, K.mutuals( guest, 0, 1 ) )[ 0 ].ids ].sort(), [ 1, 2, 3, 4, 5 ] );
	// a guest among those between is none of theirs
	const four = FORKBAND( ROSTER( [ 0, 1, 2, 3 ] ) );
	assert.deepEqual( K.hopBands( four, 0, 1, K.mutuals( four, 0, 1 ) )[ 0 ].members.map( ( x ) => x.id ).sort(), [ 2, 3 ] );
	// too few of it left in the list, no page, nobody: none
	assert.deepEqual( K.hopBands( all, 0, 1, list.slice( 0, 1 ) ), [] );
	const none = FORKBAND( [] );
	assert.deepEqual( K.hopBands( none, 0, 1, K.mutuals( none, 0, 1 ) ), [] );
	assert.deepEqual( K.hopBands( all, 0, 1, [] ), [] );
	// two bands on one hop, and nobody in two: P3 is on both pages, and is lent by the band more of whom are here to the
	// one that is no band of three without them
	const night = [ 0, 1, 2, 3, 4, 5, 6, 7 ], ties = night.flatMap( ( i ) => night.filter( ( j ) => j > i ).map( ( j ) => [ i, j, [ [ 0, 2, 1, [] ], [ 1, 2, 1, [] ] ] ] ) );
	const two = K.build( { v: 1, built: '', month: '', featured: [], people: night.map( ( i ) => [ 'P' + i, 0, '' ] ), ties, songs: {}, plays: {}, cast: [ night.map( ( p ) => [ p, '' ] ), night.map( ( p ) => [ p, '' ] ) ],
		music: [ [ 'lma:a', 'show', 'Band A', '2025-01-01', 'A', 2, '', '' ], [ 'lma:b', 'show', 'Band B', '2025-02-01', 'B', 2, '', '' ] ],
		bands: [ [ 'Band A', '', -1, '', [], [ 2, 3, 4 ].map( ( p ) => [ p, '', '', '' ] ), [], [] ], [ 'Band B', '', -1, '', [], [ 3, 5, 6, 7 ].map( ( p ) => [ p, '', '', '' ] ), [], [] ] ] } );
	assert.deepEqual( K.hopBands( two, 0, 1, K.mutuals( two, 0, 1 ), { lend: true } ).map( ( x ) => [ x.band.name, x.members.map( ( m ) => m.id ).sort() ] ), [ [ 'Band B', [ 5, 6, 7 ] ], [ 'Band A', [ 2, 3, 4 ] ] ] );
	assert.deepEqual( K.hopBands( two, 0, 1, K.mutuals( two, 0, 1 ) ).map( ( x ) => [ x.band.name, x.members.length ] ), [ [ 'Band B', 4 ] ] );      // and not unless it is asked
	// (Justin, #connectome, 29 Dec 2026, 20:53Z, of Jason Carter to Ronnie McCoury: the Del McCoury Band and the Travelin'
	// McCourys.) Not lent where the first is no band without them, nor to a band with nobody of its own here
	const lend = ( A, B ) => { const g = K.build( { v: 1, built: '', month: '', featured: [], people: night.map( ( i ) => [ 'P' + i, 0, '' ] ), ties, songs: {}, plays: {}, cast: [ night.map( ( p ) => [ p, '' ] ), night.map( ( p ) => [ p, '' ] ) ],
		music: [ [ 'lma:a', 'show', 'Band A', '2025-01-01', 'A', 2, '', '' ], [ 'lma:b', 'show', 'Band B', '2025-02-01', 'B', 2, '', '' ] ],
		bands: [ [ 'Band A', '', -1, '', [], A.map( ( p ) => [ p, '', '', '' ] ), [], [] ], [ 'Band B', '', -1, '', [], B.map( ( p ) => [ p, '', '', '' ] ), [], [] ] ] } );
		return [ K.hopBands( g, 0, 1, K.mutuals( g, 0, 1 ), { lend: true } ).map( ( x ) => [ x.band.name, x.members.map( ( m ) => m.id ).sort() ] ), g ]; };
	assert.deepEqual( lend( [ 2, 3, 4 ], [ 3, 5, 6 ] )[ 0 ].length, 1 );
	assert.deepEqual( lend( [ 3, 5, 6 ], [ 3, 5, 6, 7 ] )[ 0 ], [ [ 'Band B', [ 3, 5, 6, 7 ] ] ] );
	const [ shared, g ] = lend( [ 0, 1, 2, 3, 4 ], [ 0, 1, 2, 3, 5 ] );      // both ends in both, two of three shared: each band has its own and one of them
	assert.deepEqual( shared.map( ( [ , ids ] ) => ids.length ), [ 2, 2 ] );
	// and a pair's forks are those bands, before the biggest group takes some of each and is neither
	const near = K.mutuals( g, 0, 1 ), forks = ( more ) => K.trunks( g, near, more ).groups.map( ( x ) => ( K.forkBand( g, x, x.members.map( ( m ) => m.id ), [ 0, 1 ] ) || { band: { name: '' } } ).band.name );
	assert.deepEqual( forks( {} ).filter( Boolean ), [] );
	assert.deepEqual( forks( { crews: K.hopBands( g, 0, 1, near, { lend: true } ), ends: [ 0, 1 ] } ).slice( 0, 2 ).sort(), [ 'Band A', 'Band B' ] );
	const three = K.build( Object.assign( {}, { v: 1, built: '', month: '', featured: [], people: night.map( ( i ) => [ 'P' + i, 0, '' ] ), ties, songs: {}, plays: {}, cast: [ night.map( ( p ) => [ p, '' ] ), night.map( ( p ) => [ p, '' ] ) ],
		music: [ [ 'lma:a', 'show', 'Band A', '2025-01-01', 'A', 2, '', '' ], [ 'lma:b', 'show', 'Band B', '2025-02-01', 'B', 2, '', '' ] ],
		bands: [ [ 'Band A', '', -1, '', [], [ 0, 2, 4 ].map( ( p ) => [ p, '', '', '' ] ), [], [] ], [ 'Band B', '', -1, '', [], [ 3, 5, 6, 7 ].map( ( p ) => [ p, '', '', '' ] ), [], [] ] ] } ) );
	assert.deepEqual( K.hopBands( three, 0, 1, K.mutuals( three, 0, 1 ) ).map( ( x ) => x.band.name ), [ 'Band B', 'Band A' ] );
} );

test( 'a band\'s name in a hop\'s rainbow: past its own pickers, under the next one\'s arc, and the ground holds them and no one else', () => {
	const inside = ( pts, p ) => pts.reduce( ( on, q, i ) => { const o = pts[ ( i || pts.length ) - 1 ]; return ( q.y > p.y ) !== ( o.y > p.y ) && p.x < ( o.x - q.x ) * ( p.y - q.y ) / ( o.y - q.y ) + q.x ? !on : on; }, false );
	const head = { from: 0, to: 3, w: 190, tall: 19 };
	// over a level hop, over one that leans, and hanging under one (read from its other end)
	for ( const [ A, B ] of [ [ { x: 100, y: 500 }, { x: 550, y: 500 } ], [ { x: 100, y: 500 }, { x: 520, y: 380 } ], [ { x: 550, y: 100 }, { x: 100, y: 100 } ] ] ) {
		const up = B.x > A.x ? -1 : 1, got = K.hopStack( A, B, 6, 300, [ head ] ), [ at ] = got.heads;
		assert.equal( got.spots.length, 6 );
		assert.ok( ( at.y - got.spots[ 3 ].y ) * up >= 18 + 9.5, 'past the last of its own, and their name' );
		const corners = [ -1, 1 ].flatMap( ( sx ) => [ -1, 1 ].map( ( sy ) => ( { x: at.x + sx * head.w / 2, y: at.y + sy * head.tall / 2 } ) ) );
		corners.forEach( ( q ) => assert.ok( K.arcThrough( A, B, q.x, q.y ) < got.spots[ 4 ].h, 'the next picker\'s arc is clear of it' ) );
		for ( const ends of [ {}, { a: true }, { a: true, b: true } ] ) {
			const pts = K.hopGround( A, B, at.foot, at.top, Object.assign( { most: at.most }, ends ) );
			got.spots.forEach( ( p, i ) => assert.equal( inside( pts, p ), i < 4 ) );
			corners.forEach( ( q ) => assert.ok( inside( pts, q ) ) );
			assert.equal( Math.hypot( pts[ 0 ].x - A.x, pts[ 0 ].y - A.y ) < 0.01, !!ends.a );      // as far as an end who is in it, and short of one who isn't
			assert.equal( pts.some( ( p ) => Math.hypot( p.x - B.x, p.y - B.y ) < 0.01 ), !!ends.b );
		}
	}
	const A = { x: 100, y: 500 }, B = { x: 550, y: 500 };
	// two bands, one over the other; and with no name, the rainbow is the one it always was
	const two = K.hopStack( A, B, 5, 400, [ { from: 0, to: 1, w: 120, tall: 19 }, { from: 2, to: 4, w: 120, tall: 19 } ] );
	assert.ok( two.heads[ 1 ].foot > two.heads[ 0 ].top - 6 && two.spots[ 2 ].h > two.heads[ 0 ].top );
	assert.deepEqual( K.hopStack( A, B, 3, 200, [] ).spots, K.hopLens( A, B, 3, 200 ) );
	// no room, or a hop too short for the name: null, and the caller draws it as it was
	assert.equal( K.hopStack( A, B, 4, 120, [ head ] ), null );
	assert.equal( K.hopStack( A, { x: 280, y: 500 }, 4, 300, [ head ] ), null );
	// what goes on an arc is on that arc
	const p = K.onArc( A, B, 77, 0.3 );
	assert.ok( Math.abs( K.arcThrough( A, B, p.x, p.y ) - 77 ) < 1e-9 );
	assert.equal( K.arcThrough( A, B, 90, 480 ), Infinity );
} );

test( 'a kept graph keeps the band its fork was, and one that drew none is kept as it always was', () => {
	const night = [ 0, 1, 2, 3, 4, 5 ], raw = { v: 1, built: '', month: null, featured: [], people: [ 'Nobody Here', 'End One', 'End Two', 'Fiddle', 'Bass', 'Guitar', 'Brother' ].map( ( n ) => [ n, 0, '' ] ),
		music: [ [ 'lma:none', 'show', 'x', '2025', 'x', 2, '', '' ], [ 'lma:night', 'show', '', '2025-12-19', 'x', 2, 'https://archive.org/details/night', '' ] ], cast: [ [], night.map( ( p ) => [ p + 1, '' ] ) ],
		ties: night.flatMap( ( i ) => night.filter( ( j ) => j > i ).map( ( j ) => [ i + 1, j + 1, [ [ 1, 2, 1, [] ] ] ] ) ), songs: {}, plays: {},
		bands: [ [ 'Another Band', '', -1, '', [], [ [ 0, '', '', '' ] ], [], [] ], [ 'The Mountain Boys', 'regular', 0, '', [], [ ...night.map( ( p ) => [ p + 1, 'banjo', '2020', '' ] ), [ 0, 'fiddle', '', '2019' ] ], [ 1 ], [ 0 ] ] ],
		acts: { 0: [ [ 'x', [ 0 ], 0 ] ], 1: [ [ 'The Mountain Boys', [ 1, 2, 3, 4, 5, 6 ], 0 ] ] } };
	const was = K.keep( raw, [ 1, 2, 3, 4, 5, 6 ] ), now = K.keep( raw, [ 1, 2, 3, 4, 5, 6 ], [], [], [ 'The Mountain Boys' ] );
	assert.ok( !( 'bands' in was ) && !( 'acts' in was ) );
	assert.deepEqual( now.bands, [ [ 'The Mountain Boys', 'regular', -1, '', [], night.map( ( p ) => [ p, 'banjo', '2020', '' ] ), [], [] ] ] );   // the member not in sight is not in it
	assert.deepEqual( now.acts, { 0: [ [ 'The Mountain Boys', night, -1 ] ] } );
	const G = K.build( JSON.parse( K.keptText( now ) ) );
	assert.equal( K.forkBand( G, { m: 0, far: null }, [ 2, 3, 4, 5 ], [ 0, 1 ] ).band.name, 'The Mountain Boys' );
	assert.equal( K.keptText( K.keep( raw, [ 1, 2, 3, 4, 5, 6 ], [], [], [] ) ), K.keptText( was ) );
} );

test( 'a trunk in the rainbow: its pickers one over another, clear of each other; a branch keeps between the trunk and its picker', () => {
	const marks = [ { r: 16, w: 120 }, { r: 9, w: 90 }, { r: 9, w: 100 }, { r: 14, w: 110 } ];
	const lay = K.rainbow( { W: 1014, H: 668, la: 110, lb: 110, fill: 3, names: { a: { w: 110, side: 'left', r: 22 }, b: { w: 110, side: 'right', r: 22 } },
		strands: [ { half: 15, marks: [ { pill: true, w: 220 } ] }, { half: 15, marks: [ { pill: true, w: 220 } ] }, { half: 0, marks: [], group: { marks, wa: 157, wb: 157 } },
			{ half: 15, marks: [ { r: 9, w: 100 } ] }, { half: 15, marks: [ { r: 9, w: 100 } ] } ] } );
	const st = lay.strands[ 2 ], g = st.group;
	assert.equal( g.rows.length, 4 );
	assert.ok( g.rows.every( ( r ) => r.named && r.at === 'under' && Math.abs( r.x - g.rows[ 0 ].x ) < 0.01 ) );      // one column, each named under their circle
	g.rows.slice( 1 ).forEach( ( r, k ) => assert.ok( r.y - g.rows[ k ].y >= marks[ k ].r + 22 + marks[ k + 1 ].r, 'a name is clear of the circle under it' ) );
	assert.ok( g.tF < g.tM && g.tM < g.tJ && g.pa.t < g.tF && g.pb.t > g.tJ );
	// every picker of the trunk is within the room the trunk was given: no other strand's arc passes through them
	const others = lay.strands.filter( ( s, i ) => i !== 2 && s ).map( ( s ) => s.h );
	const lo = Math.min( ...g.rows.map( ( r ) => r.h ) ), hi = Math.max( ...g.rows.map( ( r ) => r.h ) );
	assert.ok( others.every( ( h ) => h < lo - 5 || h > hi + 5 ), 'no strand between the trunk\'s own arcs' );
	// a branch: from the trunk's arc at the fork to its picker, never outside the two arcs
	const leg = K.run( lay.A, lay.B, st.h, g.rows[ 0 ].h, g.tF, g.tM, 0, 0.4, 30 );
	assert.ok( Math.hypot( leg[ 30 ].x - g.rows[ 0 ].x, leg[ 30 ].y - g.rows[ 0 ].y ) < 0.01 );
	const fork = K.onArc( lay.A, lay.B, st.h, g.tF );
	assert.ok( Math.hypot( leg[ 0 ].x - fork.x, leg[ 0 ].y - fork.y ) < 0.01 );
	leg.forEach( ( p, i ) => {
		const t = g.tF + ( g.tM - g.tF ) * i / 30, y1 = K.onArc( lay.A, lay.B, st.h, t ).y, y2 = K.onArc( lay.A, lay.B, g.rows[ 0 ].h, t ).y;
		assert.ok( p.y >= Math.min( y1, y2 ) - 0.01 && p.y <= Math.max( y1, y2 ) + 0.01 );
	} );
	assert.ok( leg.slice( 13 ).every( ( p, i ) => Math.abs( p.y - K.onArc( lay.A, lay.B, g.rows[ 0 ].h, g.tF + ( g.tM - g.tF ) * ( i + 13 ) / 30 ).y ) < 0.01 ), 'level with its picker for the rest' );
	// too narrow a frame for a branch each way: no fork, and the strand is left out
	assert.equal( K.fork( 400, 600, 0, 0, 157, 157 ), null );
	assert.equal( K.rainbow( { W: 400, H: 600, strands: [ { half: 15, marks: [] }, { half: 0, marks: [], group: { marks, wa: 157, wb: 157 } } ] } ).strands[ 1 ], null );
	// nothing said at one end: a stub, and the pickers stand nearer that end
	const stub = K.fork( 1014, 668, 110, 110, 157, 0 );
	assert.equal( stub.pb, null );
	assert.ok( stub.tM > K.fork( 1014, 668, 110, 110, 157, 157 ).tM );
} );

test( 'the other shows at the place a show was: the same name, in the same town', () => {
	// Justin, #connectome, 26 Dec 2026, 18:04Z, of a venue's card: "including other shows that have happened there?"
	const row = ( key, band, date, venue, city ) => [ key, 'show', band, date, '', 2, '', '', '', [ '', venue, city ] ];
	const g = {
		people: [ [ 'A', 1, '' ] ],
		music: [ row( 'lma:a', 'Band', '2026-07-03', 'Grassfire Festival', 'Garrettsville, OH' ),
			row( 'lma:b', 'Other', '2025-07-04', 'Grassfire Festival', 'Nelson Ledges Quarry Park, Garrettsville, OH' ),
			row( 'lma:c', 'Third', '2024-07-05', 'The Grassfire Festival', 'Nelson Ledges, OH' ),
			row( 'lma:a2', 'Band', '2026-07-03', 'Grassfire Festival', 'Garrettsville, OH' ),
			row( 'lma:d', 'Band', '2026-01-01', 'City Winery', 'Boston, MA' ),
			row( 'lma:e', 'Band', '2026-02-01', 'City Winery', 'Nashville, TN' ),
			row( 'lma:f', 'Band', '2026-03-01', 'City Winery', '' ),
			row( 'lma:g', 'Other', '2026-04-01', 'City Winery, Boston', 'Boston' ),
			row( 'lma:h', 'Band', '2026-05-01', 'Station Inn', '' ),
			row( 'lma:i', 'Other', '2026-06-01', 'The Station Inn', 'Nashville, Tn' ),
			[ 'rec', 'record', 'Band', '2024', 'Rec' ] ],
		cast: [ ...Array( 10 ).fill( [ [ 0, '' ] ] ), [] ],
		ties: [],
	};
	const G = K.build( g ), at = ( m ) => K.showsAt( G, m ).map( ( x ) => G.music[ x.m ].key );
	assert.deepEqual( at( 0 ), [ 'lma:b', 'lma:c' ], 'the newest first; not itself, nor the night\'s other tape; a third spelling of the town joined by the one between' );
	assert.deepEqual( at( 2 ), [ 'lma:a', 'lma:b' ], 'a leading The, and a town two others join' );
	assert.deepEqual( at( 3 ), [ 'lma:b', 'lma:c' ], 'a night\'s second tape is that night' );
	assert.deepEqual( at( 4 ), [ 'lma:g' ], 'the same name in another town is another place; what follows the name\'s comma is not its name' );
	assert.deepEqual( at( 5 ), [], 'Nashville\'s has no other' );
	assert.deepEqual( at( 6 ), [], 'no town said, and the name is of two places: none guessed' );
	assert.deepEqual( at( 8 ), [ 'lma:i' ], 'no town said, and the name is of one place' );
	assert.deepEqual( at( 9 ), [ 'lma:h' ] );
	assert.deepEqual( at( 10 ), [], 'a record was nowhere' );
	assert.deepEqual( K.showsAt( G, 99 ), [] );
} );

test( 'who holds a show\'s stones, each once, and every stone one of them holds', () => {
	// Justin, #connectome, 16 Dec 2026, 23:30Z: "I wanted their holders to be nodes on the graph ... I can't, for
	// example, click one and get an infobox about it."
	const g = {
		people: [ [ 'A', 1, '' ], [ 'B', 1, '' ] ],
		music: [ [ 'arthel:show:0-1', 'show', 'Band', 'block 1', 'Night' ], [ 'lma:x', 'show', 'Band', 'block 1', 'Tape' ],
			[ 'arthel:show:0-2', 'show', 'Band', 'block 2', 'Other' ], [ 'arthel:rec', 'record', 'Band', '2024', 'Rec' ] ],
		cast: [ [ [ 0, 'guitar' ] ], [ [ 1, 'bass' ] ], [ [ 0, '' ], [ 1, '' ] ], [] ],
		ties: [ [ 0, 1, [ [ 0, 2, 1, [] ], [ 2, 2, 1, [] ] ] ] ],
		stones: { 0: [ [ 4, 0, [ 23, 10, 34 ], '', 'Fire on the Mountain', '0.1', '0xAA', 'Somebody' ], [ 5, 1, [ 1, 2, 3 ], '', '', '0.1', '0xbb' ] ],
			1: [ [ 9, 1, [ 1, 2, 3 ], '', '', '0.1', '0xaa', 'Somebody' ] ],
			2: [ [ 11, 0, [ 4, 5, 6 ], '', '', '0.2', '0xaa', 'Somebody' ] ] },
	};
	const G = K.build( g );
	const held = K.holdersOf( G, 0 );
	assert.deepEqual( held.map( ( x ) => [ x.holder, x.name, x.stones.map( ( st ) => st.token ) ] ),
		[ [ '0xaa', 'Somebody', [ 4, 9 ] ], [ '0xbb', '0xbb', [ 5 ] ] ], 'one mark each, by address in any case; the night\'s other tape too' );
	assert.deepEqual( K.heldBy( G, '0xAA' ).map( ( x ) => [ x.m, x.stone.token ] ), [ [ 0, 4 ], [ 1, 9 ], [ 2, 11 ] ] );
	assert.deepEqual( K.heldBy( G, '' ), [] );
	assert.deepEqual( K.holdersOf( G, 3 ), [], 'a record has no stones, so nobody holds one' );
	assert.deepEqual( K.holdersOf( K.build( Object.assign( {}, g, { stones: undefined } ) ), 0 ), [] );
} );

test( 'the boxes up top find whoever holds a set stone, by address and by ENS name', () => {
	// Justin, #connectome, 20 Dec 2026, 19:54Z: "I'd like for the search boxes on the front page to also capture ENS
	// names and addresses of merch holders."
	const justin = '0x4f84b3650dbf651732a41647618e7ff94a633f09', griff = '0x839395e20bbb182fa440d08f850e6c7a8f6f0780';
	const nobody = '0x6c9897f062cf821d759767c72d94e18e08320128', named = '0x' + '12'.repeat( 20 );
	const g = {
		people: [ [ 'Justin Myles Holmes', 1, '' ], [ 'B', 1, '' ] ],
		music: [ [ 'arthel:show:0-1', 'show', 'Band', 'block 1', 'Night' ], [ 'lma:x', 'show', 'Band', 'block 1', 'Tape' ],
			[ 'arthel:show:0-2', 'show', 'Band', 'block 2', 'Other' ] ],
		cast: [ [ [ 0, 'guitar' ] ], [ [ 1, 'bass' ] ], [ [ 0, '' ], [ 1, '' ] ] ],
		ties: [ [ 0, 1, [ [ 0, 2, 1, [] ], [ 2, 2, 1, [] ] ] ] ],
		stones: {
			0: [ [ 4, 0, [ 1, 2, 3 ], '', '', '0.1', justin.toUpperCase().replace( '0X', '0x' ), 'Justin Myles Holmes', [ 1, 1, 100, '0xt' ], 'JustinHolmes.eth' ] ],
			1: [ [ 9, 1, [ 1, 2, 3 ], '', '', '0.1', griff, 'griff.eth', [ 1, 1, 100, '0xt' ], 'griff.eth' ] ],
			2: [ [ 11, 0, [ 4, 5, 6 ], '', '', '0.1', griff, 'griff.eth', [ 2, 2, 200, '0xu' ], 'griff.eth' ], [ 12, 0, [ 4, 5, 6 ], '', '', '0.1', nobody, '', [] ],
				[ 13, 0, [ 4, 5, 6 ], '', '', '0.1', named, 'Somebody', [], '' ], [ 14, 0, [ 4, 5, 6 ], '', '', '0.1', '', '', [] ] ] }
	};
	const G = K.build( g ), by = new Map( K.catalogue( G ).map( ( x ) => [ x.label, x.view ] ) );
	// a holder who picks is their own graph, by the wiki's ENS name for them and by the address, in any case
	assert.deepEqual( by.get( 'justinholmes.eth' ), { a: 0 } );
	assert.deepEqual( by.get( justin ), { a: 0 } );
	// one who doesn't is the show of their newest stone, their card open; the tape folded into its night is the night
	assert.deepEqual( by.get( 'griff.eth' ), { m: 2, hold: griff, card: true } );
	assert.deepEqual( by.get( griff ), { m: 2, hold: griff, card: true } );
	assert.deepEqual( K.stoneHolders( G ).find( ( x ) => x.holder === griff ).ens, 'griff.eth' );
	// nobody's name but an address: by the address alone; a name the wiki gives, by that too; a stone with no address, nowhere
	assert.deepEqual( by.get( nobody ), { m: 2, hold: nobody, card: true } );
	assert.equal( by.has( '0x6c98…0128' ), false );
	assert.deepEqual( by.get( 'Somebody' ), { m: 2, hold: named, card: true } );
	assert.equal( K.stoneHolders( G ).length, 4 );
	// a picker keeps their own name: a holder the wiki names the same is found by it as the picker
	assert.deepEqual( by.get( 'Justin Myles Holmes' ), { a: 0 } );
	// a graph with no stones, and one read before the build carried ENS names, find holders as before or not at all
	assert.deepEqual( K.stoneHolders( K.build( Object.assign( {}, g, { stones: undefined } ) ) ), [] );
	const old = K.build( Object.assign( {}, g, { stones: { 1: [ [ 9, 1, [ 1, 2, 3 ], '', '', '0.1', griff, 'griff.eth', [ 1, 1, 100, '0xt' ] ] ] } } ) );
	assert.deepEqual( new Map( K.catalogue( old ).map( ( x ) => [ x.label, x.view ] ) ).get( 'griff.eth' ), { m: 0, hold: griff, card: true } );
} );

test( 'a show carries its set stones, and the other tapes of its night theirs; a record none', () => {
	const g = {
		people: [ [ 'A', 1, '' ], [ 'B', 1, '' ] ],
		music: [ [ 'arthel:show:0-1', 'show', 'Band', 'block 1', 'Night' ], [ 'lma:x', 'show', 'Band', 'block 1', 'Tape' ],
			[ 'arthel:rec', 'record', 'Band', '2024', 'Rec' ] ],
		cast: [ [ [ 0, 'guitar' ] ], [ [ 1, 'bass' ] ], [] ],
		ties: [ [ 0, 1, [ [ 0, 2, 1, [] ], [ 2, 1, 1, [] ] ] ] ],
		stones: { 0: [ [ 4, 0, [ 23, 10, 34 ], 'Loved dancing with Z to this diddy.', 'From Bill to Brewster', '0.1', '0xa' ] ],
			1: [ [ 9, 1, [ 1, 2, 3 ], '', '', '0.1', '0xb' ] ] },
		stones_read: { chain: 'arbitrum', block: 526324550, total: 2 }
	};
	const G = K.build( g );
	assert.deepEqual( K.stonesOf( G, 0 ).map( ( st ) => st.token ), [ 4, 9 ] );
	assert.deepEqual( K.stonesOf( G, 2 ), [] );
	// Read before the build looked for bearers and mints: the holder's address, short, says who holds it.
	assert.equal( K.stoneSays( K.stonesOf( G, 0 )[ 0 ] ), 'held by 0xa · set 1 · favourite: From Bill to Brewster · “Loved dancing with Z to this diddy.” · 0.1 ETH' );
	// A show's card says both its stones before it counts the pickers (a card cuts its last lines off first), and
	// the year before the block.
	const says = K.showSays( G, G.pieces[ 0 ], false ).map( K.saidText );
	assert.deepEqual( says.slice( -4 ), [ '2015 · block 1', '◆ ' + K.stoneSays( K.stonesOf( G, 0 )[ 0 ] ), '◆ held by 0xb · set 2 · 0.1 ETH', '2 pickers on stage, of those the sources name' ] );
	assert.deepEqual( K.showSays( G, G.pieces[ 0 ], false ).filter( ( l ) => typeof l !== 'string' ).map( ( l ) => l.stone.token ), [ 4, 9 ] );  // a stone, to be drawn with its links
	assert.deepEqual( K.showSays( G, G.pieces[ 0 ], true ).map( K.saidText ), says );  // two stones: the closer look says no more
	// More than two: one stone and how many more on the card, two lines as before; every one in the closer look.
	const many = K.build( Object.assign( {}, g, { stones: { 0: [ g.stones[ 0 ][ 0 ], [ 5, 1, [ 1, 2, 3 ], '', '', '0.2', '0xc' ], [ 6, 0, [ 1, 2, 3 ], '', '', '0.3', '0xd' ] ], 1: g.stones[ 1 ] } } ) );
	const few = K.showSays( many, many.pieces[ 0 ], false ).map( K.saidText ), every = K.showSays( many, many.pieces[ 0 ], true ).map( K.saidText );
	assert.deepEqual( few.filter( ( l ) => l[ 0 ] === '◆' ), [ '◆ ' + K.stoneSays( K.stonesOf( many, 0 )[ 0 ] ), '◆ and 3 more' ] );
	assert.equal( every.filter( ( l ) => l[ 0 ] === '◆' ).length, 4 );
	assert.equal( few[ few.length - 1 ], every[ every.length - 1 ] );
	// No stones: whose, where and when, and the count.
	assert.ok( K.showSays( K.build( Object.assign( {}, g, { stones: undefined } ) ), G.pieces[ 0 ], false ).every( ( l ) => typeof l === 'string' && l[ 0 ] !== '◆' ) );
	assert.equal( K.nes( 23 ), '#00B800' );
	assert.equal( G.stonesRead.block, 526324550 );
	assert.deepEqual( K.stonesOf( K.build( Object.assign( {}, g, { stones: undefined } ) ), 0 ), [] );
} );

test( 'a stone says who bears it first, and when it was minted second', () => {
	const g = {
		people: [ [ 'A', 1, '' ], [ 'Skyler Golden', 1, '' ] ],
		music: [ [ 'arthel:show:0-1', 'show', 'Band', 'block 1', 'Night' ] ], cast: [ [ [ 0, 'guitar' ], [ 1, 'bass' ] ] ], ties: [ [ 0, 1, [ [ 0, 2, 1, [] ] ] ] ],
		stones: { 0: [
			[ 1, 0, [ 1, 2, 3 ], '', "The Goy's Teeth", '0.1', '0x5da9e9c29365959f1de138ba62c19274f7eccf4f', 'Skyler Golden',
				[ 265929956, 21009790, 1729463526, '0x532e' ] ],
			[ 3, 0, [ 1, 2, 3 ], 'Ensemble: Bass', 'Red Haired Boy', '0.1', '0x6c9897f062cf821d759767c72d94e18e08320128', '', [] ] ] }
	};
	const [ named, bare ] = K.stonesOf( K.build( g ), 0 );
	assert.deepEqual( named.minted, { arb: 265929956, eth: 21009790, at: 1729463526, tx: '0x532e' } );
	assert.equal( K.stoneSays( named ), "held by Skyler Golden · minted 20 Oct 2024, block\u00a021,009,790 · set 1 · favourite: The Goy's Teeth · 0.1 ETH" );
	// nobody named, no mint found: the address, short, and the rest
	assert.equal( bare.minted, null );
	assert.equal( K.stoneSays( bare ), 'held by 0x6c98…0128 · set 1 · favourite: Red Haired Boy · “Ensemble: Bass” · 0.1 ETH' );
	assert.equal( K.shortAddress( 'not an address' ), 'not an address' );
} );

test( 'a piece says where its sources are, by name, their site where it isn’t this wiki, and when each was fetched', () => {
	const g = {
		people: [ [ 'A', 1, '' ], [ 'B', 1, '' ] ],
		music: [ [ 'arthel:show:0-1', 'show', 'Band', 'block 1', 'Night', 2, 'https://github.com/cryptograss/arthel/blob/main/src/data/shows/0-1.yaml' ],
			[ 'lma:tape', 'show', 'Band', 'block 1', 'Tape', 2, 'https://archive.org/details/tape' ],
			[ 'lma:other', 'show', 'Band', '2026-07-16', 'Other', 1, 'https://archive.org/details/other' ],
			[ 'discogs:7', 'record', 'Band', '2012', 'Life Goes On', 1, 'https://www.discogs.com/release/7' ],
			[ 'wiki:Show: X-1', 'show', 'Band', '2026-11-27', 'X', 1, 'https://pickipedia.xyz/wiki/Show:_X-1' ] ],
		cast: [ [ [ 0, '' ] ], [ [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ] ],
		ties: [ [ 0, 1, [ [ 0, 2, 1, [] ], [ 2, 2, 1, [] ], [ 3, 1, 1, [] ], [ 4, 2, 1, [] ] ] ] ],
		fetched: [ '2026-11-29T07:00:00Z', '2026-11-13T02:13:20Z', '', '2026-11-02T10:00:00Z', '2026-11-29T07:00:00Z' ]
	};
	const G = K.build( g );
	const of = ( m ) => K.sourcesOf( G, Object.values( G.pieces ).find( ( pc ) => pc.m === m && pc.kind !== 'track' ).id );
	assert.deepEqual( of( 3 ), [ { m: 3, name: 'Discogs', url: 'https://www.discogs.com/release/7', host: 'discogs.com', fetched: '2 Nov 2026' } ] );
	// a tape outside etree is archive.org's, said once; one the graph doesn't say when of, no day
	assert.deepEqual( of( 2 ).map( ( s ) => [ s.name, s.host, s.fetched ] ), [ [ 'archive.org', '', '' ] ] );
	// this wiki's own page: no site beside it
	assert.deepEqual( of( 4 ).map( ( s ) => [ s.name, s.host, s.fetched ] ), [ [ 'its page on PickiPedia', '', '29 Nov 2026' ] ] );
	assert.equal( K.hostOf( '/wiki/Show:_X-1' ), '' );
	assert.equal( K.sourceName( 'https://www.si.edu/object/siris_arc_324623' ), "the Smithsonian's Folklife catalog" );
	assert.equal( K.hostOf( 'https://www.discogs.com/release/7' ), 'discogs.com' );
	assert.equal( K.hostOf( 'https://connectome0.hunter.pickipedia.xyz/x', 'https://connectome0.hunter.pickipedia.xyz' ), '' );
	// a night's tapes: the one in the middle first, then each other tape of it
	const night = Object.values( G.pieces ).find( ( pc ) => pc.m === 0 );
	assert.deepEqual( K.sourcesOf( G, night.id ).map( ( s ) => [ s.name, s.host, s.fetched ] ).slice( 0, 1 ),
		[ [ "cryptograss's own notes", 'github.com', '29 Nov 2026' ] ] );
	assert.equal( K.build( Object.assign( {}, g, { fetched: undefined } ) ).music[ 3 ].fetched, '' );
} );

test( 'a name keeps its spaces from breaking; a long one may break before its "and", and in runs', () => {
	const index = K.nameIndex( [ 'Justin Myles Holmes', 'Justin Myles', 'Allen Cooke', 'Justin Holmes and the Immutable String Band', 'Bronwyn',
		'Michael Cleveland & Flamekeeper' ] );
	const nb = ( t ) => t.replace( /\u00a0/g, '~' );
	assert.equal( nb( K.keepNames( 'a track on 4masks by Justin Myles Holmes', index ) ), 'a track on 4masks by Justin~Myles~Holmes' );
	// its punctuation after it, an opening bracket before it; the longest name that fits; a one-word name is no matter
	assert.equal( nb( K.keepNames( 'Find Allen Cooke, (Justin Myles Holmes) and Bronwyn here.', index ) ), 'Find Allen~Cooke, (Justin~Myles~Holmes) and Bronwyn here.' );
	assert.equal( nb( K.keepNames( 'Justin Myles Holmesian', index ) ), 'Justin~Myles Holmesian' );
	// a name over two spaces, or over a line's end, isn't the name
	assert.equal( K.keepNames( 'Allen  Cooke', index ), 'Allen  Cooke' );
	// a long band: before its "and" or "&", and nowhere else
	assert.equal( nb( K.keepNames( 'Justin Holmes and the Immutable String Band at MOOS', index ) ), 'Justin~Holmes and~the~Immutable~String~Band at MOOS' );
	assert.equal( nb( K.keepNames( 'Michael Cleveland & Flamekeeper', index ) ), 'Michael~Cleveland &~Flamekeeper' );
	assert.equal( K.keepNames( 'nobody here', index ), 'nobody here' );
	assert.deepEqual( K.nameBreaks( 'The Centerville Alternative Strings'.split( ' ' ) ), [ false, false, true ] );
} );

test( 'a kept graph keeps its shows’ set stones, renumbered; one with none is kept as before', () => {
	const g = {
		v: 1, people: [ [ 'A', 1, '' ], [ 'B', 1, '' ], [ 'C', 1, '' ] ],
		music: [ [ 'arthel:rec', 'record', 'X', '2024', 'Rec' ], [ 'arthel:show:0-1', 'show', 'Band', 'block 1', 'Night' ] ],
		cast: [ [], [] ], ties: [ [ 0, 1, [ [ 0, 1, 1, [] ] ] ], [ 1, 2, [ [ 1, 2, 1, [] ] ] ] ],
		stones: { 1: [ [ 4, 0, [ 1, 2, 3 ], '', '', '0.1', '0xa' ] ] }, stones_read: { block: 7 }
	};
	const kept = K.keep( g, [ 1, 2 ] );
	assert.deepEqual( kept.stones, { 0: [ [ 4, 0, [ 1, 2, 3 ], '', '', '0.1', '0xa' ] ] } );
	assert.deepEqual( kept.stones_read, { block: 7 } );
	assert.deepEqual( K.stonesOf( K.build( kept ), 0 ).map( ( st ) => st.token ), [ 4 ] );
	assert.equal( 'stones' in K.keep( g, [ 0, 1 ].filter( ( p ) => p === 0 ) ), false );
} );

test( 'set stones break a tie at one step of the order: the show they were bought at, and the picker who played it, first', () => {
	// A played one show with B and one with C, alike in every way but that set stones were bought at C's.
	const g = {
		people: [ [ 'A', 1, '' ], [ 'B', 1, '' ], [ 'C', 1, '' ], [ 'D', 1, '' ] ],
		music: [ [ 'lma:one', 'show', 'Band', '2024-01-01', 'One', 1 ], [ 'lma:two', 'show', 'Band', '2024-01-01', 'Two', 1 ],
			[ 'arthel:rec', 'record', 'Band', '2024', 'Rec', 2 ] ],
		ties: [ [ 0, 1, [ [ 0, 2, 1, [] ] ] ], [ 0, 2, [ [ 1, 2, 1, [] ] ] ], [ 0, 3, [ [ 0, 2, 1, [] ], [ 1, 2, 1, [] ] ] ] ],
		stones: { 1: [ [ 4, 0, [ 23, 10, 34 ], '', 'Song', '0.1', '0xa' ] ] }
	};
	const G = K.build( g );
	assert.deepEqual( K.company( G, 0 ).filter( ( c ) => c.id !== 3 ).map( ( c ) => P( G, c.id ) ), [ 'C', 'B' ] );
	assert.equal( G.adj[ 0 ].get( 3 ).ev[ 0 ].m, 1 );                // of two shows alike, the stoned one is said first
	// No stones: the order is the one it was (by name, the last tie-break).
	const none = K.build( Object.assign( {}, g, { stones: undefined } ) );
	assert.deepEqual( K.company( none, 0 ).filter( ( c ) => c.id !== 3 ).map( ( c ) => P( none, c.id ) ), [ 'B', 'C' ] );
	// A step above outranks any number of stones: B on a Permanent studio track with A comes before C's stoned show.
	const perm = K.build( Object.assign( {}, g, { ties: [ [ 0, 1, [ [ 0, 2, 1, [] ], [ 2, 3, 1, [ 'Song' ] ] ] ], g.ties[ 1 ] ] } ) );
	assert.deepEqual( K.company( perm, 0 ).map( ( c ) => P( perm, c.id ) ), [ 'B', 'C' ] );
} );

function P( G, id ) {
	return G.people[ id ].name;
}

test( 'a show\'s pill says the year, never the block, and its band by its leader', () => {
	assert.equal( K.yearOf( 'block 20550008' ), '2024' );             // MOOS Space, August 2024
	assert.equal( K.yearOf( 'block 23955770' ), '2025' );             // Pearl, November 2025
	assert.equal( K.yearOf( 'block 12000000' ), '2021' );             // before the merge: near enough for a year
	assert.equal( K.yearOf( '2012-12-31' ), '2012' );
	assert.equal( K.yearOf( '' ), '' );
	assert.equal( K.yearOf( '3 April, 2024' ), '2024' );              // 4masks, as arthel dates it
	assert.equal( K.yearOf( 'April 3rd, 2024' ), '2024' );
	assert.equal( K.yearOf( 'Sept. 2019' ), '2019' );
	assert.equal( K.yearOf( '196x' ), '' );                           // a Folkways sleeve's decade: no year
	assert.equal( K.yearOf( 'around 2024' ), '' );                    // nor a year in a sentence
	// and so does its heading; its card says the block too, after the year, for the record
	assert.equal( K.night( 'block 20550008' ), '2024' );
	assert.equal( K.night( 'block 20550008', true ), '2024 · block 20,550,008' );
	assert.equal( K.night( '2025-07-05' ), '5 Jul 2025' );           // a day of the calendar is said as it was
	assert.equal( K.night( '2025-07-05', true ), '5 Jul 2025' );
	assert.equal( K.night( '1973' ), '1973' );
	assert.equal( K.night( '' ), '' );
	assert.equal( K.bandShort( 'Justin Holmes and the Immutable String Band' ), 'Justin Holmes' );
	assert.equal( K.bandShort( 'Bill Monroe & His Blue Grass Boys' ), 'Bill Monroe' );
	assert.equal( K.bandShort( 'The Travelin\' McCourys' ), 'The Travelin\' McCourys' );
} );

test( "a song says who wrote it, where its page says: on its pill, and under its name on a card", () => {
	const G = { authors: { August: [ 'Justin Holmes' ], "Reuben's Train": 'traditional', Both: [ 'A', 'B', 'C' ] } };
	assert.deepEqual( K.authorsOf( G, 'August' ), [ 'Justin Holmes' ] );
	assert.equal( K.authorsOf( G, 'Reubens Train' ), K.TRAD );                       // a spelling that agrees
	assert.equal( K.authorsOf( G, 'Victory' ), null );                               // nobody guessed
	assert.equal( K.authorsOf( {}, 'August' ), null );
	assert.equal( K.bySays( G, 'August' ), 'by Justin Holmes' );
	assert.equal( K.bySays( G, "Reuben's Train" ), 'traditional' );
	assert.equal( K.bySays( G, 'Both' ), 'by A, B & C' );
	assert.equal( K.bySays( G, 'Victory' ), '' );
	const g = K.build( { people: [ [ 'Kyle', 1, '' ], [ 'Maddie', 1, '' ] ], music: [ [ 'arthel:4masks', 'record', '', '', '4masks', 2, '', '', '' ] ],
		made: [ [] ], cast: [ [] ], ties: [ [ 0, 1, [ [ 0, 3, 1, [ 'August', 'Victory' ] ] ] ] ], authors: G.authors } );
	const n = K.naming( g, { m: 0, how: K.TRACK, songs: [ 'August', 'Victory' ] } );
	assert.equal( n.short, 'August · Justin Holmes +1' );
	assert.equal( n.brief, 'August +1' );
	assert.equal( K.naming( g, { m: 0, how: K.TRACK, songs: [ "Reuben's Train" ] } ).short, "Reuben's Train · trad." );
	assert.equal( K.naming( g, { m: 0, how: K.TRACK, songs: [ 'Victory' ] } ).short, 'Victory' );
} );

test( "a show's acts: the main one first, each with its pickers and its leader where its name names one", () => {
	const G = K.build( { people: [ [ 'Kyle Tuttle', 1, '' ], [ 'Sam Leslie', 1, '' ], [ 'Alexa Toro', 1, '' ] ],
		music: [ [ 'wiki:Show:K', 'show', 'Kyle Tuttle', 'block 26482267', 'Show:K', 0, '', '', '' ] ], made: [ [] ], cast: [ [ [ 0, '' ], [ 1, 'bass' ] ] ],
		ties: [ [ 0, 1, [ [ 0, 2, 1, [] ] ] ] ], acts: { 0: [ [ 'Kyle Tuttle', [ 0, 1 ], 0 ], [ 'Light the Wire', [ 2 ], -1 ] ] },
		wikipages: { "Dee's Country Cocktail Lounge": "/wiki/Dee%27s_Country_Cocktail_Lounge" } } );
	assert.deepEqual( K.actsOf( G, 0 ), [ { title: 'Kyle Tuttle', members: [ 0, 1 ], lead: 0, main: true },
		{ title: 'Light the Wire', members: [ 2 ], lead: null, main: false } ] );
	assert.deepEqual( K.actsOf( G, 5 ), [] );
	assert.equal( G.wikipages[ "Dee's Country Cocktail Lounge" ], '/wiki/Dee%27s_Country_Cocktail_Lounge' );
	assert.equal( K.actRest( 'Justin Holmes and the Immutable String Band', 'Justin Myles Holmes' ), 'and the Immutable String Band' );
	assert.equal( K.actRest( 'Kyle Tuttle', 'Kyle Tuttle' ), '' );
	assert.equal( K.actRest( 'BKH & JC', '' ), '' );
} );

// The lens (Justin, #connectome, 29 Nov 2026, 23:28Z: "emphasize folkways"): two ways across of the same length, one
// over a Folkways record. Without the lens the louder (a Permanent tape) is drawn; with it, the Folkways one.
test( 'a lens puts the way over what it takes in first, and says it first', () => {
	const names = [ 'A', 'Tape', 'Asch', 'B' ];
	const music = [
		[ 'lma:t', 'show', 'Band', '2020-01-01', 'A tape', 2, 'https://archive.org/details/t', '' ],
		[ 'folkways:siris_arc_1', 'record', 'Folkways', '1964', 'An Asch master', 0, 'https://www.si.edu/object/siris_arc_1', '' ],
		[ 'discogs:9', 'record', 'X', '2001', 'Also on it', 1, 'https://www.discogs.com/release/9', '' ]
	];
	const g = K.build( { v: 1, built: '2026-11-29', month: '2026-11', featured: [], people: names.map( ( n ) => [ n, 0, '' ] ),
		music, cast: music.map( () => [] ),
		ties: [ [ 0, 1, [ [ 0, 2, 1, [] ] ] ], [ 1, 3, [ [ 0, 2, 1, [] ] ] ],
			[ 0, 2, [ [ 2, 3, 1, [ 'Song' ] ], [ 1, 3, 1, [ 'Old Song' ] ] ] ], [ 2, 3, [ [ 1, 3, 1, [ 'Old Song' ] ] ] ] ],
		songs: {}, plays: {} } );
	try {
		assert.equal( K.lens( 'nope' ), null );
		assert.deepEqual( K.routes( g, 0, 3, 1 ).chains[ 0 ], [ 0, 1, 3 ] );
		assert.equal( K.lens( 'fw' ), 'fw' );
		assert.deepEqual( K.routes( g, 0, 3, 1 ).chains[ 0 ], [ 0, 2, 3 ] );
		assert.ok( K.inTie( g.adj[ 0 ].get( 2 ) ) && !K.inTie( g.adj[ 0 ].get( 1 ) ) );
		const say = K.sayings( g, g.adj[ 0 ].get( 2 ) ).next().value;
		assert.equal( g.music[ say.e.m ].key, 'folkways:siris_arc_1' );   // said before the Full record they share
	} finally {
		K.lens( null );
	}
	assert.equal( g.music[ K.sayings( g, g.adj[ 0 ].get( 2 ) ).next().value.e.m ].key, 'discogs:9' );
} );

/* What plays, what is shown first, and a way played (Justin, #rabbithole, 1 Dec 2026: "by default now, let's have it so
 * that we only have things that can be played"; "after your third click, let's have the bottom say, 'Play this rabbit
 * hole'"). */

test( 'a tape on archive.org plays in Rabbithole, whole or by the song a source names on it', () => {
	assert.equal( K.tapeOf( G.music[ 1 ] ), 'sgp' );
	assert.equal( K.tapeOf( G.music[ 0 ] ), '' );                               // a record
	assert.equal( K.tapeOf( G.music[ 5 ] ), '' );                               // a show of ours: no tape of it on archive.org
	assert.equal( K.tapeOf( { key: 'lma:SGP2025-05-18.flac16-schoepsmk41', kind: 'show' } ), 'SGP2025-05-18.flac16-schoepsmk41' );
	// a 78's side is a record that plays from its archive.org item as a tape does (Justin, #connectome, 17 Dec 2026)
	const side = { key: '78:78_the-dying-cowboys-prayer_the-hill-billies-hill-billies_gbia7034061a', kind: 'record', tier: 1 };
	assert.equal( K.tapeOf( side ), '78_the-dying-cowboys-prayer_the-hill-billies-hill-billies_gbia7034061a' );
	assert.equal( K.tapeOf( { key: '78:x', kind: 'show' } ), '' );
	assert.equal( K.tapeOf( { key: 'lma:x', kind: 'record' } ), '' );
	assert.ok( K.plays( side ) );
	assert.equal( K.tapePlay( side, "The dying Cowboy's prayer" ), '/rabbithole/?track=' + encodeURIComponent( 'archive.org/' + side.key.slice( 3 ) )
		+ '&song=' + encodeURIComponent( "The dying Cowboy's prayer" ) );
	assert.equal( K.sourceName( 'https://archive.org/details/' + side.key.slice( 3 ), side ), 'the Great 78 Project' );
	assert.equal( K.tapePlay( G.music[ 1 ], '' ), '/rabbithole/?track=archive.org%2Fsgp' );
	assert.equal( K.tapePlay( G.music[ 1 ], '06. *^When I Was A Cowboy' ), '/rabbithole/?track=archive.org%2Fsgp&song=06.%20*%5EWhen%20I%20Was%20A%20Cowboy' );
	assert.equal( K.tapePlay( G.music[ 2 ], 'A Duet' ), '' );
	assert.equal( K.playOf( G, G.music[ 4 ] ), '/rabbithole/?track=archive.org%2Fold' );   // with no song named: one of its songs
} );

test( 'a show has the videos that say they are of it, and is there to watch, and is shown first, for having one', () => {
	const g = { music: [ [ 'wiki:Show:Dees-1', 'show', 'A Band', '', 'Show:Dees-1', 0, '' ], [ 'wiki:Show:Dees-2', 'show', 'A Band', '', 'Show:Dees-2', 0, '' ],
		[ 'video:QmAlone', 'show', '', '', 'Alone', 1, '' ] ],
	people: [ [ 'One' ], [ 'Two' ] ], cast: [ [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ], [] ], ties: [ [ 0, 1, [ [ 0, 2, 0.1, [] ], [ 1, 2, 0.1, [] ] ] ] ],
	videos: { 0: [ [ 'QmA', 'Night one', 'Sam Sample' ], [ 'QmB', '', '' ], [ '../evil', 'no address', '' ] ] } };
	const V = K.build( g );
	assert.deepEqual( V.music.map( ( m ) => K.videosOf( m ).map( ( v ) => v.cid ) ), [ [ 'QmA', 'QmB' ], [], [ 'QmAlone' ] ] );
	assert.deepEqual( K.videosOf( V.music[ 0 ] )[ 0 ], { cid: 'QmA', title: 'Night one', by: 'Sam Sample' } );
	assert.deepEqual( K.videosOf( null ), [] );
	assert.deepEqual( V.music.map( K.plays ), [ true, false, true ] );
	assert.deepEqual( K.shownPart( g ).ties, [ [ 0, 1, [ [ 0, 2, 0.1, [] ] ] ] ] );
	assert.equal( K.resortInfo( g ).gone.has( 0 ), false );
	assert.equal( K.resortInfo( g ).gone.has( 1 ), true );
} );

test( 'what plays is ours and the tapes; what is shown first is that, our own shows and every Full Release', () => {
	assert.deepEqual( G.music.map( K.plays ), [ true, true, false, false, true, false ] );
	assert.deepEqual( G.music.map( K.shownFirst ), [ true, true, true, false, true, true ] );
	assert.equal( K.plays( { key: 'release:QmNogi', kind: 'record' } ), true );      // a Release off the wiki
	assert.equal( K.plays( { key: 'video:QmRpq', kind: 'show' } ), true );           // watched here
	assert.equal( K.plays( { key: 'folkways:siris_arc_1', kind: 'record' } ), false );
	assert.equal( K.plays( { key: 'wiki:Show:Dees', kind: 'show' } ), false );
	assert.equal( K.plays( null ), false );
	// A Permanent Release is no Defective one, played here yet or not (Justin, #connectome, 4 Dec 2026, 07:06Z), and
	// neither is a Full Release nobody hosts (19 Dec 2026, 23:25Z: "we still call these DRM-free"): a Creative Commons
	// record a source lists is shown first, and so is a pressing from before the DRM period; the box hides the rest.
	assert.equal( K.shownFirst( { key: 'discogs:29959405', kind: 'record', tier: K.PERMANENT } ), true );
	assert.equal( K.plays( { key: 'discogs:29959405', kind: 'record', tier: K.PERMANENT } ), false );
	assert.equal( K.shownFirst( { key: 'discogs:1182568', kind: 'record', tier: K.FULL } ), true );
	assert.equal( K.shownFirst( { key: 'discogs:7', kind: 'record', tier: K.UNKNOWN } ), false );
	assert.equal( K.shownFirst( { key: 'wiki:Show:Dees', kind: 'show', tier: K.UNKNOWN } ), false );
	assert.equal( K.shownFirst( null ), false );
	const cc = { music: [ [ 'discogs:1', 'record', 'A Band', '2024', 'Sideways', 2, '' ], [ 'discogs:2', 'record', 'A Band', '1996', 'Pressed', 1, '' ],
		[ 'discogs:3', 'record', 'A Band', '2012', 'Sold', 0, '' ] ],
		people: [ [ 'One' ], [ 'Two' ] ], cast: [ [], [], [] ], ties: [ [ 0, 1, [ [ 0, 1, 0.1, [] ], [ 1, 1, 0.1, [] ], [ 2, 1, 0.1, [] ] ] ] ] };
	assert.deepEqual( K.shownPart( cc ).ties, [ [ 0, 1, [ [ 0, 1, 0.1, [] ], [ 1, 1, 0.1, [] ] ] ] ] );   // the licensed and the pressed stay, the Defective goes
	// What is called a Defective Release: a record of neither kind that nothing here plays; never a show, a tape or a lineup
	assert.equal( K.defective( { key: 'discogs:3', kind: 'record', tier: 0 } ), true );
	assert.equal( K.defective( { key: 'discogs:2', kind: 'record', tier: 1 } ), false );
	assert.equal( K.defective( { key: 'wiki:Show:Dees', kind: 'show', tier: 0 } ), false );
	assert.equal( K.defective( { key: 'era:Band:1', kind: 'era', tier: 0 } ), false );
	assert.equal( K.defective( { key: 'release:QmX', kind: 'record', tier: 0 } ), false );
	assert.equal( K.defective( null ), false );
	// Why a step that doesn't play doesn't: the best that can be said of any of it; a Full Release, a show with no tape
	// and a lineup are never called Defective
	const sold = { key: 'discogs:3', kind: 'record', tier: 0 }, pressed = { key: 'discogs:2', kind: 'record', tier: 1 },
		cc0 = { key: 'discogs:1', kind: 'record', tier: 2 }, untaped = { key: 'wiki:Show:Dees', kind: 'show', tier: 0 }, era = { key: 'era:Band:1', kind: 'era', tier: 0 };
	assert.equal( K.silence( [ sold ] ), 'defective' );
	assert.equal( K.silence( [ sold, pressed ] ), 'full' );
	assert.equal( K.silence( [ pressed, sold, cc0 ] ), 'permanent' );
	assert.equal( K.silence( [ sold, untaped ] ), 'show' );
	assert.equal( K.silence( [ era ] ), 'lineup' );
	assert.equal( K.silence( [ era, sold ] ), 'defective' );
	assert.equal( K.silence( [] ), '' );
	assert.equal( K.tierSays( { key: 'discogs:3', kind: 'record', tier: 0 } ), 'Defective Release' );
	assert.equal( K.tierSays( { key: 'discogs:2', kind: 'record', tier: 1 } ), 'Full Release' );
	assert.equal( K.tierSays( { key: 'wiki:Show:Dees', kind: 'show', tier: 0 } ), 'not known to be DRM-free' );
} );

test( 'the part shown first: nothing a source only lists, nobody left with no line, and every number still means what it meant', () => {
	const part = K.shownPart( GRAPH ), H = K.build( part );
	assert.equal( part.music, GRAPH.music );
	assert.equal( part.people, GRAPH.people );
	assert.deepEqual( part.ties.map( ( [ a, b, evs ] ) => [ a, b, evs.map( ( e ) => e[ 0 ] ) ] ),
		[ [ KYLE, JUSTIN, [ 0, 5 ] ], [ KYLE, MOLLY, [ 1, 4 ] ], [ JUSTIN, MOLLY, [ 2 ] ], [ KYLE, SAM, [ 4 ] ], [ KYLE, CHOIR, [ 2 ] ], [ JUSTIN, CHOIR, [ 2 ] ],
			[ MOLLY, VICKIE, [ 2 ] ] ] );
	// Far is on one record nothing is known of, and nothing else; Lone never had a tie, and is not "away"
	assert.deepEqual( part.away, [ FAR ] );
	assert.deepEqual( [ ...H.away ], [ FAR ] );
	assert.equal( H.adj[ JUSTIN ].has( MOLLY ), true );                         // their one record is a Full Release on Discogs: in sight
	assert.equal( H.adj[ JUSTIN ].has( SAM ), false );                          // and theirs is of neither kind: a last resort
	assert.equal( H.adj[ JUSTIN ].get( KYLE ).ev.length, 2 );
	const offered = K.catalogue( H ).map( ( x ) => x.label );
	assert.equal( offered.includes( 'Far' ), true );                            // offered though nothing of theirs is in sight: picked, a last resort
	assert.equal( offered.includes( 'Lone' ), true );
	assert.equal( offered.includes( 'Kyle' ), true );
	assert.equal( K.catalogue( G ).map( ( x ) => x.label ).includes( 'Vickie' ), true );   // the whole graph offers everyone
	assert.equal( GRAPH.ties.length, 9 );                                       // and what was read is as it was
	assert.equal( G.away.size, 0 );
} );

test( 'a last resort: a picker with nothing but Defective Releases, two no better way joins, a record left out', () => {
	// Justin, #connectome, 19 Dec 2026, 23:25Z: "totally defective releases - make sense to show only as a last resort"
	const info = K.resortInfo( GRAPH );
	assert.deepEqual( [ ...info.away ], [ FAR ] );
	assert.deepEqual( [ ...info.gone ], [ 3 ] );
	assert.equal( info.part[ LONE ], -1 );
	assert.equal( info.whole[ LONE ], -1 );
	assert.equal( info.part[ FAR ], -1 );
	assert.ok( info.whole[ FAR ] >= 0 && info.whole[ FAR ] === info.whole[ KYLE ] );
	assert.equal( info.part[ VICKIE ], info.part[ SAM ] );                      // Vickie - Molly - Kyle - Sam: by a Full Release and two tapes
	assert.equal( K.lastResort( info, [ FAR ] ), true );                        // nothing better to Far's name
	assert.equal( K.lastResort( info, [ VICKIE ] ), false );                    // Vickie has a Full Release with Molly
	assert.equal( K.lastResort( info, [ KYLE ] ), false );
	assert.equal( K.lastResort( info, [ LONE ] ), false );                      // nothing at all: nothing to resort to
	assert.equal( K.lastResort( info, [ JUSTIN, SAM ] ), false );               // their own record is Defective, and a better way joins them
	assert.equal( K.lastResort( info, [ VICKIE, FAR ] ), true );
	assert.equal( K.lastResort( info, [ KYLE, LONE ] ), false );                // no way in all of it either
	assert.equal( K.lastResort( info, [ KYLE ], 3 ), true );                    // the record nothing is known of, asked for by itself
	assert.equal( K.lastResort( info, [], 2 ), false );
	assert.equal( K.lastResort( info, [ undefined, -1 ], undefined ), false );
	// Two islands a Defective Release alone joins: each has its own better lines, and the way between them is the last resort
	const isles = { people: [ [ 'A' ], [ 'B' ], [ 'C' ], [ 'D' ] ], cast: [ [], [], [] ],
		music: [ [ 'lma:one', 'show', 'X', '2024', 'One', 2, '' ], [ 'lma:two', 'show', 'Y', '2024', 'Two', 2, '' ], [ 'discogs:9', 'record', 'Z', '2019', 'A CD', 0, '' ] ],
		ties: [ [ 0, 1, [ [ 0, 2, 1, [] ] ] ], [ 2, 3, [ [ 1, 2, 1, [] ] ] ], [ 1, 2, [ [ 2, 3, 1, [ 'Song' ] ] ] ] ] };
	const two = K.resortInfo( isles );
	assert.equal( two.away.size, 0 );
	assert.equal( K.lastResort( two, [ 0, 3 ] ), true );
	assert.equal( K.lastResort( two, [ 0, 1 ] ), false );
	assert.equal( K.lastResort( two, [ 1 ] ), false );                          // B's own view shows B's tape, and not the CD
} );

test( 'a step of a way plays the first thing its two pickers share that plays, once', () => {
	const cut = K.stepPlay( G, tie( KYLE, JUSTIN ) );
	assert.deepEqual( cut, { m: 0, song: 'Silver 44', to: '/rabbithole/?track=QmSilver44%2Fx%20y' } );   // not Victory, whose page names no track
	assert.equal( K.stepPlay( G, tie( KYLE, JUSTIN ), new Set( [ cut.to ] ) ), null );   // their show has no recording
	const tape = K.stepPlay( G, tie( KYLE, MOLLY ) );
	assert.equal( tape.song, '' );
	assert.ok( [ '/rabbithole/?track=archive.org%2Fsgp', '/rabbithole/?track=archive.org%2Fold' ].includes( tape.to ) );
	const other = K.stepPlay( G, tie( KYLE, MOLLY ), new Set( [ tape.to ] ) );
	assert.ok( other && other.to !== tape.to );                                 // their other night, when the first is in the way already
	assert.equal( K.stepPlay( G, tie( JUSTIN, MOLLY ) ), null );                // a record on Discogs
	assert.equal( K.stepPlay( G, null ), null );
} );

test( 'a record a source states a licence for says which, and where it is stated', () => {
	// Justin, #connectome, 2 Dec 2026, 00:11Z, of reading a record's licence off its own Bandcamp page: "build it"
	const nd = 'https://creativecommons.org/licenses/by-nc-nd/4.0/', page = 'https://thesteelwheels.bandcamp.com/album/sideways';
	const g = {
		people: [ [ 'A', 1, '' ], [ 'B', 1, '' ] ],
		music: [ [ 'discogs:29959405', 'record', 'The Steel Wheels', '2024', 'Sideways', 2, 'https://www.discogs.com/release/29959405' ],
			[ 'discogs:7', 'record', 'Band', '2012', 'Life Goes On', 1, 'https://www.discogs.com/release/7' ] ],
		cast: [ [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ] ],
		ties: [ [ 0, 1, [ [ 0, 3, 1, [ 'Easy On Your Way' ] ], [ 1, 3, 1, [ 'A Song' ] ] ] ] ],
		licences: { 0: [ nd, page ] }
	};
	const G = K.build( g );
	assert.deepEqual( G.music[ 0 ].licence, { url: nd, at: page } );
	assert.equal( G.music[ 1 ].licence, null );
	assert.equal( K.tierSays( G.music[ 0 ] ), 'Permanent Release, CC BY-NC-ND 4.0' );
	assert.equal( K.tierSays( G.music[ 1 ] ), 'Full Release' );                    // nothing stated: nothing more said
	assert.equal( K.sourceName( page ), 'Bandcamp' );
	assert.equal( K.sourceName( 'https://bandcamp.com.example.org/album/x' ), 'the source' );
	assert.equal( K.tieShade( G.adj[ 0 ].get( 1 ), G.music ), 'pt' );              // and its line is gold
	const record = Object.values( G.pieces ).find( ( pc ) => pc.m === 0 && pc.kind === 'record' );
	assert.equal( K.pieceSays( G, record )[ 1 ], '2024 · Permanent Release, CC BY-NC-ND 4.0' );
	// a track's card names its record as a way to the record's own piece, and reads as it read (Justin, 6 Dec 2026, 22:59Z)
	const track = Object.values( G.pieces ).find( ( pc ) => pc.m === 0 && pc.kind === 'track' );
	const first = K.pieceSays( G, track )[ 0 ];
	assert.equal( first.on, record.id );
	assert.equal( K.saidText( first ), 'a track on ' + G.music[ 0 ].title + first.whose );
	assert.equal( typeof K.pieceSays( G, record )[ 0 ], 'string' );                // a record's own first line is words, as before
	// with part of the graph shown, a number still means what it meant
	assert.deepEqual( K.build( K.shownPart( g ) ).music[ 0 ].licence, { url: nd, at: page } );
	assert.equal( K.build( Object.assign( {}, g, { licences: undefined } ) ).music[ 0 ].licence, null );
	// what graph.json says is read, not trusted: both become links
	const typed = ( said ) => K.build( Object.assign( {}, g, { licences: { 0: said } } ) ).music[ 0 ].licence;
	assert.deepEqual( typed( [ nd, 'javascript:alert(1)' ] ), { url: nd, at: '' } );
	assert.deepEqual( typed( [ nd ] ), { url: nd, at: '' } );
	assert.equal( typed( [ 'javascript:alert(1)', page ] ), null );
	assert.equal( typed( [ 'https://creativecommons.org.example/licenses/by/4.0/', page ] ), null );
	// a licence by the name people know it by
	assert.equal( K.licenceName( 'https://creativecommons.org/licenses/by-sa/4.0/' ), 'CC BY-SA 4.0' );
	assert.equal( K.licenceName( 'http://creativecommons.org/licenses/by-nc/3.0/deed.en' ), 'CC BY-NC 3.0' );
	assert.equal( K.licenceName( 'https://creativecommons.org/publicdomain/zero/1.0/' ), 'CC0 1.0' );
	assert.equal( K.licenceName( 'https://creativecommons.org/publicdomain/mark/1.0/' ), 'Public Domain Mark 1.0' );
	assert.equal( K.licenceName( 'https://creativecommons.org/' ), 'Creative Commons' );
	assert.equal( K.licenceName( '' ), 'Creative Commons' );
} );

test( "an address the graph doesn't hold: a show page is said to be unread, anything else unknown", () => {
	// Template:Show's link, pressed before a build had read the page (Justin, #connectome, 6 Dec 2026, 03:26Z)
	const show = K.astray( 'wiki:Show:NeverComeDown-26568323', 'Jay Lapp' );
	assert.match( show, /show page “Show:NeverComeDown-26568323”/ );
	assert.match( show, /next build after a person has verified/ );
	assert.match( show, /Here is Jay Lapp instead\.$/ );
	assert.match( K.astray( 'wiki:show:Some_Band-1', 'Jay Lapp' ), /“show:Some Band-1”/ );
	assert.equal( K.astray( 'Nobody Atall', 'Jay Lapp' ), "The connectome doesn't know “Nobody Atall” yet. Here is Jay Lapp instead." );
	assert.equal( K.astray( 'discogs:1', 'Jay Lapp' ), "The connectome doesn't know “discogs:1” yet. Here is Jay Lapp instead." );
} );

/* ---- a picker's card as a column, and what it says of them (Justin, #connectome, 8 Dec 2026, 08:32Z) ---- */

test( 'cardColumn: a column beside the graph where the frame is wide enough, three tenths of it, 240 to 400', () => {
	assert.equal( K.cardColumn( 895, 734 ), 280 );                       // Rabbithole's pane on a 1366px laptop
	assert.equal( K.cardColumn( 1075, 734 ), 323 );
	assert.equal( K.cardColumn( 1449, 1046 ), 400 );                     // and on a 1920px screen
	assert.equal( K.cardColumn( 809, 766 ), 280 );                       // the pane on a 1280px laptop: a column too (15 Dec 2026)
	assert.equal( K.cardColumn( 680, 734 ), 280 );                       // and down to where the graph keeps 400 beside it
	// narrower, the column narrows, to 240 (16 Dec 2026: the corner's card there was the one Justin hated)
	assert.equal( K.cardColumn( 679, 734 ), 279 );
	assert.equal( K.cardColumn( 640, 734 ), 240 );
	assert.equal( K.cardColumn( 540, 380 ), 240 );                       // his frame of 16 Dec, by his card's size
	assert.equal( K.cardColumn( 520, 340 ), 240 );
	assert.equal( K.cardColumn( 519, 734 ), 0 );                         // narrower still: the corner
	assert.equal( K.cardColumn( 1449, 339 ), 0 );                        // too low for a column
	assert.equal( K.cardColumn( 412, 860 ), 0 );                         // a phone
} );

test( 'career: a picker\'s records and shows newest first, tapes, what they are credited as, and the years', () => {
	const music = [
		[ 'discogs:1', 'record', 'Kyle', '2024-05-00', 'Labor Of Lust', 1, '', '' ],
		[ 'lma:kt2021', 'show', 'Kyle', '2021-05-29', 'Kyle Live at Cherokee Farms', 2, '', '' ],
		[ 'discogs:2', 'record', 'Molly', '2022', 'Crooked Tree', 1, '', '' ],
		[ 'arthel:show:1', 'show', '', 'block 21000000', 'Ours', 2, '', '' ],
		[ 'discogs:3', 'record', 'X', '', 'Undated', 1, '', '' ],
		[ 'discogs:4', 'record', 'Y', '1999', 'Not Theirs', 1, '', '' ]
	];
	const g = { v: 1, people: [ [ 'Kyle', 1, 'banjo' ], [ 'Molly', 1, 'guitar' ] ], music, ties: [],
		cast: [
			[ [ 0, 'Banjo; Vocals' ], [ 1, 'Guitar' ] ],
			[ [ 0, '' ], [ 1, '' ] ],
			[ [ 0, 'Banjo, Guest' ], [ 0, 'Harmony Vocals [Verse 2, 3]' ], [ 1, 'Guitar; Lead Vocals' ] ],
			[ [ 0, 'banjo' ] ],
			[ [ 0, 'Featuring' ] ],
			[ [ 1, 'Guitar' ] ]
		] };
	const G = K.build( g ), c = K.career( G, 0 );
	assert.deepEqual( c.records.map( ( m ) => m.title ), [ 'Labor Of Lust', 'Crooked Tree', 'Undated' ] );
	assert.deepEqual( c.shows.map( ( m ) => m.title ), [ 'Ours', 'Kyle Live at Cherokee Farms' ] );   // block 21,000,000 is in 2024
	assert.equal( c.tapes, 1 );                                          // the archive.org one
	assert.deepEqual( c.roles, [ [ 'banjo', 3 ], [ 'harmony vocals', 1 ], [ 'vocals', 1 ] ] );   // a piece counts a role once; brackets and "guest" say nothing
	assert.deepEqual( c.years, [ 2021, 2024 ] );
	const molly = K.career( G, 1 );
	assert.deepEqual( molly.records.map( ( m ) => m.title ), [ 'Labor Of Lust', 'Crooked Tree', 'Not Theirs' ] );
	assert.deepEqual( molly.years, [ 1999, 2024 ] );
	assert.deepEqual( molly.roles[ 0 ], [ 'guitar', 3 ] );
	assert.deepEqual( K.career( K.build( Object.assign( {}, g, { cast: music.map( () => [] ) } ) ), 0 ), { records: [], shows: [], tapes: 0, roles: [], years: null } );
} );

test( 'career: in order by the day, however the source wrote it: in words, by block, by day', () => {
	const music = [
		[ 'discogs:1', 'record', 'Kyle', '2013', 'Bobcat', 1, '', '' ],
		[ 'arthel:4masks', 'record', 'Justin', '3 April, 2024', '4masks', 2, '', '' ],
		[ 'discogs:2', 'record', 'Kyle', '2024-05-00', 'Labor Of Lust', 1, '', '' ],
		[ 'discogs:3', 'record', 'Kyle', '2024', 'Some Time In 2024', 1, '', '' ],
		[ 'folkways:1', 'record', 'Z', '196x', 'A Sleeve Of The Sixties', 1, '', '' ],
		[ 'lma:a', 'show', 'Kyle', '2024-08-01', 'Before', 2, '', '' ],
		[ 'arthel:show:1', 'show', '', 'block 20550008', 'MOOS Space', 2, '', '' ],            // 11 Aug 2024
		[ 'lma:b', 'show', 'Kyle', '2024-09-01', 'After', 2, '', '' ]
	];
	const G = K.build( { v: 1, people: [ [ 'Kyle', 1, 'banjo' ] ], music, ties: [], cast: music.map( () => [ [ 0, 'banjo' ] ] ) } ), c = K.career( G, 0 );
	assert.deepEqual( c.records.map( ( m ) => m.title ), [ 'Labor Of Lust', '4masks', 'Some Time In 2024', 'Bobcat', 'A Sleeve Of The Sixties' ] );
	assert.deepEqual( c.shows.map( ( m ) => m.title ), [ 'After', 'MOOS Space', 'Before' ] );
	assert.deepEqual( c.years, [ 2013, 2024 ] );
} );

test( 'a link plays only where whoever copied it asked it to (Justin, 23 Dec 2026)', () => {
	const at = 'https://pickipedia.xyz/bacon?m=lma%3Aa2026-07-03', tape = 'archive.org/a2026-07-03/11 Running Down a Dream';
	assert.equal( K.playLink( at, false ), at );
	assert.equal( K.playLink( at, false, tape ), at );
	assert.equal( K.playLink( at, true ), at + '&play=1' );
	const q = new URL( K.playLink( at, true, tape ) ).searchParams;
	assert.deepEqual( [ q.get( 'm' ), q.get( 'track' ), q.get( 'play' ) ], [ 'lma:a2026-07-03', tape, '1' ] );
	assert.equal( K.playLink( 'https://pickipedia.xyz/bacon/reaxkcwcd0n', true, 'QmS3QEZFa1c75BBa9vwNEsXkS6GBmS75Cs6RyDJBXqRx8a' ),
		'https://pickipedia.xyz/bacon/reaxkcwcd0n?track=QmS3QEZFa1c7&play=1' );
} );

test( 'a cut is said short in a link, and read back from its beginning', () => {
	const AUGUST = 'QmS3QEZFa1c75BBa9vwNEsXkS6GBmS75Cs6RyDJBXqRx8a', PAINT = 'QmcBuh5HCvVCCdCz6KqWf891QkXeKc3T7QBaToYE8mSLtS';
	const VIDEO = 'bafybeiavz2kvaf4rfv7q46hxse4fk2tcqpzm4mgr67jbdqa2wpdarcie5y';
	const songcast = { [ AUGUST ]: { song: 'August' }, [ PAINT ]: { song: 'Paint Exchange' } };
	// 12 characters, as git takes the beginning of a hash; 16 of a bafy… one, whose first seven are every one's
	assert.equal( K.shortCid( AUGUST ), 'QmS3QEZFa1c7' );
	assert.equal( K.shortCid( VIDEO ), 'bafybeiavz2kvaf4' );
	assert.equal( K.shortCid( 'QmS3QEZFa1c7' ), 'QmS3QEZFa1c7' );
	assert.equal( K.shortCid( 'lma:sgp' ), 'lma:sgp' );
	// the link the QR code and the 🔗 hand out: the cut short, the rest as it was
	assert.equal( K.shortLink( '?s=August&cut=' + AUGUST ), '?s=August&cut=QmS3QEZFa1c7' );
	assert.equal( K.shortLink( '?p=Cory+Walker&playing=' + AUGUST + '&card=0' ), '?p=Cory+Walker&playing=QmS3QEZFa1c7&card=0' );
	assert.equal( K.shortLink( 'https://pickipedia.xyz/bacon?s=August&cut=' + AUGUST ), 'https://pickipedia.xyz/bacon?s=August&cut=QmS3QEZFa1c7' );
	assert.equal( K.shortLink( '?p=Kyle+Tuttle' ), '?p=Kyle+Tuttle' );
	assert.equal( K.shortLink( '/bacon' ), '/bacon' );
	// read: the whole CID stands, a beginning is the one cut that begins so
	assert.equal( K.cutFrom( songcast, AUGUST ), AUGUST );
	assert.equal( K.cutFrom( songcast, 'QmS3QEZFa1c7' ), AUGUST );
	assert.equal( K.cutFrom( songcast, 'QmcBuh5H' ), PAINT );
	// none begins so, or two do, or it is no beginning of a CID: as said, and the graph holds no such cut
	assert.equal( K.cutFrom( songcast, 'QmZZZZZZZZZZ' ), 'QmZZZZZZZZZZ' );
	assert.equal( K.cutFrom( { QmAbCdEf12aaaa: {}, QmAbCdEf12bbbb: {} }, 'QmAbCdEf12' ), 'QmAbCdEf12' );
	assert.equal( K.cutFrom( songcast, 'Qm' ), 'Qm' );
	assert.equal( K.cutFrom( songcast, null ), null );
	assert.equal( K.cutFrom( null, 'QmS3QEZFa1c7' ), 'QmS3QEZFa1c7' );
} );

test( 'seatStill: laid out again, each keeps their place, and a graph is never emptied', () => {
	const on = ( deg, r = 1 ) => ( { x: r * Math.cos( deg * Math.PI / 180 ), y: r * Math.sin( deg * Math.PI / 180 ) } );
	const ring = ( n ) => Array.from( { length: n }, ( _, i ) => on( 360 * i / n ) );
	const moved = ( places, wants, seats ) => seats.map( ( s, i ) => ( s < 0 ? null : Math.hypot( places[ s ].x - wants[ i ].x, places[ s ].y - wants[ i ].y ) ) );
	// the same places: nobody moves, whatever order they come in, and one new to it waits
	assert.deepEqual( K.seatStill( ring( 6 ), [ on( 120 ), null, on( 0 ), on( 300 ) ] ), [ 2, -1, 0, 5 ] );
	// two who want one place: the second has the next, and where that is taken its sitter makes room, all of them near their own
	const tight = [ 0, 20, 40, 200 ].map( ( d ) => on( d ) ), three = [ on( 2 ), on( 18 ), on( 4 ) ], got = K.seatStill( tight, three );
	assert.equal( new Set( got ).size, 3 );
	assert.ok( moved( tight, three, got ).every( ( d ) => d !== null && d < 0.8 ), String( got ) );
	// thirty with a home, one of them across the ring from every place left: left out, and nobody jumps for it
	const places = [ ...ring( 60 ).slice( 0, 29 ), on( 175 ) ], wants = [ ...ring( 60 ).slice( 0, 29 ), on( 270 ) ], still = K.seatStill( places, wants );
	assert.equal( still[ 29 ], -1 );
	assert.deepEqual( still.slice( 0, 29 ), places.slice( 0, 29 ).map( ( _, i ) => i ) );
	// half of the ring gone, with places for all on the other: nine of ten at least are seated, however far that is
	const half = Array.from( { length: 20 }, ( _, i ) => on( 180 + 9 * i ) ), all = ring( 20 ), seats = K.seatStill( half, all );
	assert.equal( seats.filter( ( s ) => s < 0 ).length, 2 );
	assert.equal( new Set( seats.filter( ( s ) => s >= 0 ) ).size, 18 );
	// fewer places than there are of them, none at all, and nobody
	assert.equal( K.seatStill( ring( 5 ), ring( 20 ) ).filter( ( s ) => s >= 0 ).length, 5 );
	assert.deepEqual( K.seatStill( [], [ on( 0 ) ] ), [ -1 ] );
	assert.deepEqual( K.seatStill( ring( 3 ), [] ), [] );
	assert.deepEqual( K.seatStill( [ { x: NaN, y: NaN } ], [ on( 0 ) ] ), [ -1 ] );
} );

test( 'seatClose: laid out again, everyone together moves the least, none across the ring', () => {
	// Five who stood round a middle, a sixth place over the gap they left (Justin, #connectome, 17 Dec 2026, 01:23Z:
	// "compress but not really move too much"). First in line choosing first (seat), the last had to cross to the
	// gap; seated together, each moves a little and keeps their side.
	const on = ( deg ) => ( { x: Math.round( 100 * Math.cos( deg * Math.PI / 180 ) ), y: Math.round( 100 * Math.sin( deg * Math.PI / 180 ) ) } );
	const places = [ -75, -15, 45, 105, 165, -135 ].map( on );
	const wants = [ -87, -52, 7, 60, 93 ].map( on );
	const greedy = K.seat( places, wants ), close = K.seatClose( places, wants );
	const turn = ( at ) => wants.map( ( w, i ) => Math.abs( Math.atan2( places[ at[ i ] ].y, places[ at[ i ] ].x ) - Math.atan2( w.y, w.x ) ) * 180 / Math.PI )
		.map( ( d ) => ( d > 180 ? 360 - d : d ) );
	assert.ok( Math.max( ...turn( greedy ) ) > 60, 'the greedy seating sends one across: ' + turn( greedy ) );
	assert.ok( Math.max( ...turn( close ) ) < 50, 'seated together, none moves far: ' + turn( close ) );
	assert.equal( new Set( close ).size, close.length );
	// newcomers fill what is left, in order; with more who want places than there are, it is seat
	assert.deepEqual( K.seatClose( [ on( 0 ), on( 90 ), on( 180 ) ], [ null, on( 85 ), null ] ), [ 0, 1, 2 ] );
	assert.deepEqual( K.seatClose( [ on( 0 ) ], [ on( 10 ), on( 170 ) ] ), K.seat( [ on( 0 ) ], [ on( 10 ), on( 170 ) ] ) );
} );

test( 'seatCost: a turn of the places that suits where everyone stood costs less', () => {
	const on = ( deg ) => ( { x: Math.round( 100 * Math.cos( deg * Math.PI / 180 ) ), y: Math.round( 100 * Math.sin( deg * Math.PI / 180 ) ) } );
	const wants = [ -90, 0, 90, 180 ].map( on );
	assert.ok( K.seatCost( [ -90, 0, 90, 180 ].map( on ), wants ) < K.seatCost( [ -45, 45, 135, 225 ].map( on ), wants ) );
	assert.equal( K.seatCost( [ -90, 0, 90, 180 ].map( on ), wants ), 0 );
} );

test( "tapeTitle: a tape's song by its name, without the track's number, the taper's marks or the segue", () => {
	// the song on now over its show (Justin, #connectome, 17 Dec 2026, 01:09Z)
	assert.equal( K.tapeTitle( '#The Music Never Stopped' ), 'The Music Never Stopped' );
	assert.equal( K.tapeTitle( '#@China-Cat Sunflower >' ), 'China-Cat Sunflower' );
	assert.equal( K.tapeTitle( '06 #@Row Jimmy' ), 'Row Jimmy' );
	assert.equal( K.tapeTitle( '14. Ripple' ), 'Ripple' );
	assert.equal( K.tapeTitle( 'd1t02 Althea' ), 'Althea' );
	assert.equal( K.tapeTitle( 'Scarlet Begonias ->' ), 'Scarlet Begonias' );
	// a number that may be the song's own stays: "500 Miles", "16 Tons", and a file's name with one in front
	assert.equal( K.tapeTitle( '500 Miles' ), '500 Miles' );
	assert.equal( K.tapeTitle( '16 Tons' ), '16 Tons' );
	assert.equal( K.tapeTitle( '7 Bridges Road' ), '7 Bridges Road' );
	assert.equal( K.tapeTitle( '14 Terrapin Station' ), '14 Terrapin Station' );
	assert.equal( K.tapeTitle( null ), '' );
} );

test( 'a band\'s eras: vectors below everything played, its own words, and the band found by its names', () => {
	// Justin, #connectome, 17 Dec 2026, 17:39Z: "snapshots/eras with discrete membership (including 'current'), which
	// can then serve as very simple vectors. It'd be nice to just be able to have a band at the center of a graph"
	const G = K.build( {
		people: [ [ 'Ronnie McCoury', 1, 'mandolin' ], [ 'Jason Carter', 1, 'fiddle' ], [ 'Christian Ward', 1, 'fiddle' ] ],
		music: [ [ "era:The Travelin' McCourys|2015-11-10", 'era', "The Travelin' McCourys", '2015-11-10', "The Travelin' McCourys (2015–2025)", 0, '', '', '' ],
			[ "era:The Travelin' McCourys|2025-02-24", 'era', "The Travelin' McCourys", '2025-02-24', "The Travelin' McCourys (2025–now)", 0, '', '', '' ],
			[ 'lma:tmc', 'show', "The Travelin' McCourys", '2016-01-01', 'A night', 2, '', '', '' ] ],
		cast: [ [ [ 0, 'mandolin' ], [ 1, 'fiddle' ] ], [ [ 0, 'mandolin' ], [ 2, 'fiddle' ] ], [ [ 0, '' ], [ 1, '' ] ] ],
		ties: [ [ 0, 1, [ [ 2, 2, 1, [] ], [ 0, 0, 1, [] ] ] ], [ 0, 2, [ [ 1, 0, 1, [] ] ] ] ],
		bands: [ [ "The Travelin' McCourys", '', -1, '', [ 'TMC' ], [ [ 0, 'mandolin', '', '' ], [ 1, 'fiddle', '', '2025-02-10' ], [ 2, 'fiddle', '2025-02-24', '' ] ], [ 2 ], [ 0, 1 ] ] ]
	} );
	assert.ok( K.isEra( G.music[ 0 ] ) && !K.isEra( G.music[ 2 ] ) );
	assert.ok( K.shownFirst( G.music[ 0 ] ) );                                  // a vector before anyone asks for all
	const played = G.adj[ 0 ].get( 1 ), era = G.adj[ 0 ].get( 2 );
	assert.ok( played.played && played.eras.length === 1 );                     // a show first; the era after it
	assert.ok( !era.played && era.presumed === 0 );
	assert.deepEqual( era.eras, [ "The Travelin' McCourys (2025–now)" ] );
	assert.equal( K.tieShade( era, G.music ), 'pd' );                           // by a band's page: dash and dot, in ink
	assert.equal( K.together( era ), "in The Travelin' McCourys (2025–now) together, by the band's page" );
	assert.equal( K.times( era ), 'bandmates' );
	assert.equal( K.called( G, G.pieces[ 0 ] ).glyph, 'era' );
	assert.match( K.pieceSays( G, G.pieces[ 0 ] )[ 0 ], /^a lineup of The Travelin' McCourys/ );
	// the band, by its page's name or one it's billed as, case and accents aside; who it has, and in which eras
	const band = K.bandPage( G, 'the travelin\' mccourys' );
	assert.equal( band, K.bandPage( G, 'tmc' ) );
	assert.equal( K.bandPage( G, 'Della Mae' ), null );
	assert.deepEqual( K.bandMembers( G, band ).map( ( x ) => [ x.id, x.eras ] ), [ [ 0, [ 0, 1 ] ], [ 1, [ 0 ] ], [ 2, [ 1 ] ] ] );
} );

test( 'what there is to hear of a band: its own nights with a tape, each once, the newest first', () => {
	// Justin, #connectome, 23 Dec 2026, 05:14Z: "If you're on the vector of a band, and they have playable shows, that
	// needs to be really obvious."
	const G = K.build( {
		people: [ [ 'Ann', 1, '' ], [ 'Bo', 1, '' ] ],
		music: [ [ 'lma:old', 'show', 'The Xs', '2016-01-01', 'An old night', 2, '', '', '' ],
			[ 'lma:new', 'show', 'Xs', '2020-01-01', 'Xs Live at The Hall on 2020-01-01', 2, '', '', '' ],
			[ 'arthel:show:0-1', 'show', 'The Xs', '2021-01-01', 'No tape of it', 2, '', '', '' ],
			[ 'discogs:1', 'record', 'The Xs', '2022', 'A CD', 0, '', '', '' ],
			[ 'lma:theirs', 'show', 'The Ys', '2023-01-01', 'Another band', 2, '', '', '' ],
			[ 'lma:new.akg', 'show', 'Xs', '2020-01-01', 'Xs Live at The Hall on 2020-01-01', 2, '', '', '' ] ],
		cast: [ [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ] ], [ [ 0, '' ] ], [ [ 0, '' ] ], [ [ 0, '' ], [ 1, '' ] ] ],
		ties: [],
		bands: [ [ 'The Xs', '', -1, '', [ 'Xs' ], [ [ 0, 'guitar', '', '' ], [ 1, 'bass', '', '' ] ], [], [] ],
			[ 'The Zs', '', -1, '', [], [ [ 1, 'bass', '', '' ] ], [], [] ] ]
	} );
	const heard = K.bandHeard( G, K.bandPage( G, 'The Xs' ) ).map( ( id ) => G.music[ id ].key );
	assert.equal( heard.length, 2 );
	assert.match( heard[ 0 ], /^lma:new/ );
	assert.equal( heard[ 1 ], 'lma:old' );
	assert.deepEqual( K.bandHeard( G, K.bandPage( G, 'The Zs' ) ), [] );
} );

test( 'a band at an end of a way, whole: its own way first, then each member\'s own, and the band found by the boxes', () => {
	// Justin, #connectome, 20 Dec 2026, 23:20Z: "I'd also like to be able to connect a group vector, such as a band, to
	// another node"; 23:36Z: "the band's node as a sort of nucleas, with the members forking off of it. If the band has
	// itself has a connection (ie, via a show or record) show that boldest. And if they only connections are through
	// pickers, show all the pickers who have a connection."
	// The Xs: Bo and Ann (Bo first on its page). Their own night has Ann and a sit-in, Sid. Ann played a night of Cy's;
	// Bo is on a CD of Cy's. Cy played with Jerry; so did Sid. Dee and Jerry are The Ys. A song's tape names "The Xs" too.
	const g = {
		people: [ [ 'Ann', 1, '' ], [ 'Bo', 1, '' ], [ 'Cy', 1, '' ], [ 'Jerry', 1, '' ], [ 'Dee', 1, '' ], [ 'Lone', 1, '' ], [ 'Sid', 1, '' ] ],
		music: [ [ 'era:The Xs|', 'era', 'The Xs', '', 'The Xs (current)', 0, '', '', '' ],
			[ 'lma:night', 'show', 'Cy', '2016-01-01', 'A night', 2, '', '', '' ],
			[ 'discogs:1', 'record', 'Cy', '2010', 'A CD', 0, '', '', '' ],
			[ 'lma:two', 'show', 'Jerry', '2017-01-01', 'Another night', 2, '', '', '' ],
			[ 'era:The Ys|', 'era', 'The Ys', '', 'The Ys (current)', 0, '', '', '' ],
			[ 'lma:xs', 'show', 'Xs', '2018-01-01', 'Their own night', 2, '', '', '' ],
			[ 'lma:sid', 'show', 'Sid', '2019-01-01', 'Sid and Jerry', 2, '', '', '' ] ],
		cast: [ [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 2, '' ] ], [ [ 1, '' ], [ 2, '' ] ], [ [ 2, '' ], [ 3, '' ] ], [ [ 3, '' ], [ 4, '' ] ],
			[ [ 0, '' ], [ 6, '' ] ], [ [ 6, '' ], [ 3, '' ] ] ],
		ties: [ [ 0, 1, [ [ 0, 0, 1, [] ] ] ], [ 0, 2, [ [ 1, 2, 1, [] ] ] ], [ 0, 6, [ [ 5, 2, 1, [] ] ] ], [ 1, 2, [ [ 2, 1, 1, [] ] ] ],
			[ 2, 3, [ [ 3, 2, 1, [] ] ] ], [ 3, 4, [ [ 4, 0, 1, [] ] ] ], [ 3, 6, [ [ 6, 2, 1, [] ] ] ] ],
		bands: [ [ 'The Xs', '', -1, '', [ 'Xs' ], [ [ 1, 'bass', '', '' ], [ 0, 'guitar', '', '' ] ], [ 3 ], [ 0 ] ],
			[ 'The Ys', '', -1, '', [], [ [ 3, 'guitar', '', '' ], [ 4, 'banjo', '', '' ] ], [], [ 4 ] ] ]
	};
	const G = K.build( g ), xs = K.bandPage( G, 'The Xs' ), ys = K.bandPage( G, 'The Ys' );
	// its own music is what is billed to it, by a name it goes by; never a tape that only names it, nor a lineup
	assert.deepEqual( K.bandOwn( G, xs ), [ 5 ] );
	// and a night the build presumed its lineup on: billed to it, though its tape names none of it
	const billed = K.build( Object.assign( {}, g, { presumed: { 1: [ 'The Xs', [ 0 ] ] } } ) );
	assert.deepEqual( K.bandOwn( billed, K.bandPage( billed, 'The Xs' ) ), [ 1, 5 ] );
	const to = ( y ) => K.bandWays( G, xs, y );
	const said = ( r ) => r.ways.map( ( w ) => [ w.from, w.path ] );
	// the band's own way first, by its own night to Sid; then each member's own, as near as each other, the louder first:
	// Ann's by Cy's night, then Bo's by Cy's CD, though Bo comes first on the page. Ann's way is never the band's own
	// night, and Bo's never goes by Ann; the two meet at Cy and go on as one
	const toJerry = to( { id: 3 } );
	assert.deepEqual( toJerry.members, [ 1, 0 ] );
	assert.deepEqual( said( toJerry ), [ [ 'band', [ 6, 3 ] ], [ 0, [ 0, 2, 3 ] ], [ 1, [ 1, 2, 3 ] ] ] );
	assert.deepEqual( [ ...toJerry.hops ], [ [ 6, 1 ], [ 3, 0 ], [ 0, 2 ], [ 2, 1 ], [ 1, 2 ] ] );
	// nearer before louder: to Sid, the band's own night is the one hop; Ann and Bo are two and three away
	assert.deepEqual( said( to( { id: 6 } ) ), [ [ 'band', [ 6 ] ], [ 0, [ 0, 2, 3, 6 ] ], [ 1, [ 1, 2, 3, 6 ] ] ] );
	// a member at the other end: no hops, and nobody of the band comes by them
	assert.deepEqual( said( to( { id: 0 } ) ), [ [ 0, [ 0 ] ] ] );
	// band to band: down to their members, or to whoever is on their own music
	assert.deepEqual( said( to( { band: ys } ) ), [ [ 'band', [ 6, 3 ] ], [ 0, [ 0, 2, 3 ] ], [ 1, [ 1, 2, 3 ] ] ] );
	// nobody with a way: none
	assert.deepEqual( to( { id: 5 } ).ways, [] );
	// only the band's own way: still the band, and its members (who have none of their own) listed for their spokes
	const only = K.build( Object.assign( {}, g, { ties: g.ties.filter( ( x ) => !( x[ 0 ] === 0 && x[ 1 ] === 2 ) && !( x[ 0 ] === 1 && x[ 1 ] === 2 ) ) } ) );
	const r = K.bandWays( only, K.bandPage( only, 'The Xs' ), { id: 3 } );
	assert.deepEqual( said( r ), [ [ 'band', [ 6, 3 ] ] ] );
	assert.deepEqual( r.members, [ 1, 0 ] );
	// a louder way before one already drawn: the band's own way goes by Pat on a CD of Pat's with Tom; Mo, of the band,
	// could meet it at Pat, but Quin played with Tom on a stage, and that way is louder
	const z = K.build( {
		people: [ [ 'Tom', 1, '' ], [ 'Pat', 1, '' ], [ 'Quin', 1, '' ], [ 'Cal', 1, '' ], [ 'Mo', 1, '' ] ],
		music: [ [ 'era:Zs|', 'era', 'Zs', '', 'Zs (current)', 0, '', '', '' ], [ 'lma:zs', 'show', 'Zs', '2018-01-01', 'Their night', 2, '', '', '' ],
			[ 'lma:pc', 'show', 'Pat', '2018-02-01', 'Pat and Cal', 2, '', '', '' ], [ 'discogs:pt', 'record', 'Pat', '2010', 'A CD', 0, '', '', '' ],
			[ 'lma:qt', 'show', 'Quin', '2018-03-01', 'Quin and Tom', 2, '', '', '' ], [ 'lma:mp', 'show', 'Mo', '2018-04-01', 'Mo and Pat', 2, '', '', '' ],
			[ 'lma:mq', 'show', 'Mo', '2018-05-01', 'Mo and Quin', 2, '', '', '' ] ],
		cast: [ [ [ 4, '' ] ], [ [ 4, '' ], [ 3, '' ] ], [ [ 1, '' ], [ 3, '' ] ], [ [ 1, '' ], [ 0, '' ] ], [ [ 2, '' ], [ 0, '' ] ], [ [ 4, '' ], [ 1, '' ] ], [ [ 4, '' ], [ 2, '' ] ] ],
		ties: [ [ 3, 4, [ [ 1, 2, 1, [] ] ] ], [ 1, 3, [ [ 2, 2, 1, [] ] ] ], [ 0, 1, [ [ 3, 1, 1, [] ] ] ], [ 0, 2, [ [ 4, 2, 1, [] ] ] ], [ 1, 4, [ [ 5, 2, 1, [] ] ] ], [ 2, 4, [ [ 6, 2, 1, [] ] ] ] ],
		bands: [ [ 'Zs', '', -1, '', [], [ [ 4, 'fiddle', '', '' ] ], [], [ 0 ] ] ]
	} );
	assert.deepEqual( said( K.bandWays( z, K.bandPage( z, 'Zs' ), { id: 0 } ) ), [ [ 'band', [ 3, 1, 0 ] ], [ 4, [ 4, 2, 0 ] ] ] );
	// another turn of the ways (Justin, #connectome, 21 Dec 2026, 15:09Z: "'others' doesn't seem to change the mainline
	// connections"): as near, by the pickers who stood on no way before, the loudest of those; then round to the first.
	// Cal's own way goes by Quin on a CD, quieter than Pat's stage, and Mo's by Rae, where turn 0 met Cal's at Pat
	const w = K.build( {
		people: [ [ 'Tom', 1, '' ], [ 'Pat', 1, '' ], [ 'Quin', 1, '' ], [ 'Cal', 1, '' ], [ 'Mo', 1, '' ], [ 'Rae', 1, '' ] ],
		music: [ [ 'era:Zs|', 'era', 'Zs', '', 'Zs (current)', 0, '', '', '' ], [ 'lma:zs', 'show', 'Zs', '2018-01-01', 'Their night', 2, '', '', '' ],
			[ 'lma:cp', 'show', 'Cal', '2018-02-01', 'Cal and Pat', 2, '', '', '' ], [ 'lma:pt', 'show', 'Pat', '2018-03-01', 'Pat and Tom', 2, '', '', '' ],
			[ 'discogs:cq', 'record', 'Quin', '2010', 'A CD', 0, '', '', '' ], [ 'lma:qt', 'show', 'Quin', '2018-04-01', 'Quin and Tom', 2, '', '', '' ],
			[ 'lma:mp', 'show', 'Mo', '2018-05-01', 'Mo and Pat', 2, '', '', '' ], [ 'lma:mr', 'show', 'Mo', '2018-06-01', 'Mo and Rae', 2, '', '', '' ],
			[ 'lma:rt', 'show', 'Rae', '2018-07-01', 'Rae and Tom', 2, '', '', '' ] ],
		cast: [ [ [ 4, '' ] ], [ [ 4, '' ], [ 3, '' ] ], [ [ 3, '' ], [ 1, '' ] ], [ [ 1, '' ], [ 0, '' ] ], [ [ 3, '' ], [ 2, '' ] ], [ [ 2, '' ], [ 0, '' ] ],
			[ [ 4, '' ], [ 1, '' ] ], [ [ 4, '' ], [ 5, '' ] ], [ [ 5, '' ], [ 0, '' ] ] ],
		ties: [ [ 3, 4, [ [ 1, 2, 1, [] ] ] ], [ 1, 3, [ [ 2, 2, 1, [] ] ] ], [ 0, 1, [ [ 3, 2, 1, [] ] ] ], [ 2, 3, [ [ 4, 1, 1, [] ] ] ], [ 0, 2, [ [ 5, 2, 1, [] ] ] ],
			[ 1, 4, [ [ 6, 2, 1, [] ] ] ], [ 4, 5, [ [ 7, 2, 1, [] ] ] ], [ 0, 5, [ [ 8, 2, 1, [] ] ] ] ],
		bands: [ [ 'Zs', '', -1, '', [], [ [ 4, 'fiddle', '', '' ] ], [], [ 0 ] ] ]
	} );
	const zs = K.bandPage( w, 'Zs' ), turnOf = ( t ) => K.bandWays( w, zs, { id: 0 }, 9, t );
	assert.deepEqual( said( turnOf( 0 ) ), [ [ 'band', [ 3, 1, 0 ] ], [ 4, [ 4, 1, 0 ] ] ] );
	assert.equal( turnOf( 0 ).turns, 2 );
	assert.deepEqual( said( turnOf( 1 ) ), [ [ 'band', [ 3, 2, 0 ] ], [ 4, [ 4, 5, 0 ] ] ] );
	assert.deepEqual( [ ...turnOf( 1 ).hops ], [ [ 3, 2 ], [ 2, 1 ], [ 0, 0 ], [ 4, 2 ], [ 5, 1 ] ] );
	assert.deepEqual( said( turnOf( 2 ) ), said( turnOf( 0 ) ) );
	assert.deepEqual( said( K.bandWays( w, zs, { id: 0 } ) ), said( turnOf( 0 ) ), 'no turn is the first' );
	// a turn looks past the next picker: of two who stood on a way before, the one with someone new past them (Mo by A2,
	// to C), though they are as loud and A1 comes first by number
	const v = K.build( {
		people: [ [ 'Tom', 1, '' ], [ 'A1', 1, '' ], [ 'A2', 1, '' ], [ 'B', 1, '' ], [ 'C', 1, '' ], [ 'Mo', 1, '' ], [ 'Ny', 1, '' ] ],
		music: [ [ 'era:Zs|', 'era', 'Zs', '', 'Zs (current)', 0, '', '', '' ], ...[ [ 'ma1', 'Mo' ], [ 'ma2', 'Mo' ], [ 'na2', 'Ny' ], [ 'a1b', 'A1' ], [ 'a2b', 'A2' ], [ 'bt', 'B' ] ]
			.map( ( [ k, who ], i ) => [ 'lma:' + k, 'show', who, '2018-0' + ( i + 1 ) + '-01', k, 2, '', '', '' ] ),
			[ 'discogs:a2c', 'record', 'A2', '2010', 'A CD', 0, '', '', '' ], [ 'lma:ct', 'show', 'C', '2018-09-01', 'ct', 2, '', '', '' ] ],
		cast: [ [ [ 5, '' ], [ 6, '' ] ], [ [ 5, '' ], [ 1, '' ] ], [ [ 5, '' ], [ 2, '' ] ], [ [ 6, '' ], [ 2, '' ] ], [ [ 1, '' ], [ 3, '' ] ], [ [ 2, '' ], [ 3, '' ] ],
			[ [ 3, '' ], [ 0, '' ] ], [ [ 2, '' ], [ 4, '' ] ], [ [ 4, '' ], [ 0, '' ] ] ],
		ties: [ [ 1, 5, [ [ 1, 2, 1, [] ] ] ], [ 2, 5, [ [ 2, 2, 1, [] ] ] ], [ 2, 6, [ [ 3, 2, 1, [] ] ] ], [ 1, 3, [ [ 4, 2, 1, [] ] ] ], [ 2, 3, [ [ 5, 2, 1, [] ] ] ],
			[ 0, 3, [ [ 6, 2, 1, [] ] ] ], [ 2, 4, [ [ 7, 1, 1, [] ] ] ], [ 0, 4, [ [ 8, 2, 1, [] ] ] ] ],
		bands: [ [ 'Zs', '', -1, '', [], [ [ 5, 'fiddle', '', '' ], [ 6, 'banjo', '', '' ] ], [], [ 0 ] ] ]
	} );
	const vz = K.bandPage( v, 'Zs' );
	assert.deepEqual( said( K.bandWays( v, vz, { id: 0 } ) ), [ [ 5, [ 5, 1, 3, 0 ] ], [ 6, [ 6, 2, 3, 0 ] ] ] );
	assert.deepEqual( said( K.bandWays( v, vz, { id: 0 }, 9, 1 ) ), [ [ 5, [ 5, 2, 4, 0 ] ], [ 6, [ 6, 2, 4, 0 ] ] ] );
	// with nobody new to go by, one turn
	assert.equal( K.bandWays( z, K.bandPage( z, 'Zs' ), { id: 0 } ).turns, 1 );
	// the boxes: the band as itself, offered; by its own name and the names it is billed as, found when typed but not
	// offered; its lineups never found as records
	const all = K.catalogue( G ), by = new Map( all.map( ( x ) => [ x.label, x ] ) );
	assert.deepEqual( by.get( 'The Xs · band' ), { label: 'The Xs · band', view: { pg: 'The Xs', band: true } } );
	assert.deepEqual( by.get( 'The Xs' ), { label: 'The Xs', view: { pg: 'The Xs', band: true }, quiet: true } );
	assert.deepEqual( by.get( 'Xs' ).view, { pg: 'The Xs', band: true } );
	assert.equal( all.some( ( x ) => /^The Xs \(current\)/.test( x.label ) ), false );
	assert.deepEqual( by.get( 'Cy · live · 1 Jan 2016' ).view, { m: 1 }, 'a show is found as ever' );
	// a picker of a band's name keeps it: the band is found as "· band"
	const same = K.catalogue( K.build( Object.assign( {}, g, { people: g.people.map( ( p, i ) => ( i === 5 ? [ 'The Xs', 1, '' ] : p ) ) } ) ) );
	assert.deepEqual( same.find( ( x ) => x.label === 'The Xs' ).view, { a: 5 } );
	assert.deepEqual( same.find( ( x ) => x.label === 'The Xs · band' ).view, { pg: 'The Xs', band: true } );
} );

test( 'a band as an address names it, its lineups by their spans, and who is a step out from a lineup', () => {
	// Justin, #connectome, 17 Dec 2026, 19:33Z, of /bacon?m=era%3AWater+tower%7C: "The URL can use some improvement - this
	// is a URL that bands are likely to share", and "the nodes need to be the members ... with their second-hops surrounding them"
	const G = K.build( {
		people: [ [ 'Ronnie McCoury', 1, '' ], [ 'Jason Carter', 1, '' ], [ 'Christian Ward', 1, '' ], [ 'Del McCoury', 1, '' ], [ 'Sam Bush', 1, '' ], [ 'Béla Fleck', 1, '' ], [ "Tim O'Brien", 1, '' ] ],
		music: [ [ "era:The Travelin' McCourys|", 'era', "The Travelin' McCourys", '', "The Travelin' McCourys (until 2025)", 0, '', '', '' ],
			[ "era:The Travelin' McCourys|2025-02-24", 'era', "The Travelin' McCourys", '2025-02-24', "The Travelin' McCourys (2025–now)", 0, '', '', '' ],
			[ 'lma:a', 'show', 'X', '2016-01-01', 'A night', 2, '', '', '' ], [ 'lma:b', 'show', 'X', '2017-01-01', 'Another', 2, '', '', '' ] ],
		cast: [ [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 2, '' ] ], [ [ 0, '' ], [ 2, '' ], [ 3, '' ], [ 4, '' ] ], [ [ 2, '' ], [ 5, '' ] ], [] ],
		ties: [ [ 0, 1, [ [ 0, 0, 1, [] ] ] ], [ 0, 2, [ [ 2, 2, 1, [] ], [ 1, 0, 1, [] ] ] ], [ 0, 3, [ [ 2, 2, 1, [] ] ] ], [ 0, 4, [ [ 2, 2, 1, [] ] ] ],
			[ 2, 3, [ [ 2, 2, 1, [] ] ] ], [ 2, 4, [ [ 2, 2, 1, [] ] ] ], [ 3, 4, [ [ 2, 2, 1, [] ] ] ], [ 2, 5, [ [ 3, 2, 1, [] ] ] ],
			[ 0, 6, [ [ 2, 2, 1, [] ] ] ], [ 2, 6, [ [ 2, 2, 1, [] ] ] ] ],
		bands: [ [ "The Travelin' McCourys", '', -1, '', [], [ [ 0, 'mandolin', '', '' ], [ 1, 'fiddle', '', '2025-02-10' ], [ 2, 'fiddle', '2025-02-24', '' ] ], [], [ 0, 1 ] ] ]
	} );
	assert.equal( K.bandSlug( "The Travelin' McCourys" ), 'the-travelin-mccourys' );
	assert.equal( K.bandSlug( '  Béla & the Flecktones ' ), 'bela-the-flecktones' );
	const band = K.bandPage( G, 'the-travelin-mccourys' );                       // found by the name as an address says it
	assert.ok( band && band === K.bandPage( G, "The Travelin' McCourys" ) );
	assert.equal( K.bandPage( G, 'travelin-mccourys' ), null );                  // not by part of it
	assert.equal( K.lineupSpan( G, band, 1 ), '2025–now' );
	assert.equal( K.lineupOf( G, band, 'until-2025' ), 0 );                     // by its span
	assert.equal( K.lineupOf( G, band, '2025' ), 1 );                           // by the year it starts
	assert.equal( K.lineupOf( G, band, 'all' ), -1 );
	assert.equal( K.lineupOf( G, band, 'never' ), undefined );
	assert.equal( K.lineupOf( G, band, '' ), undefined );
	assert.equal( K.lineupSaid( G, band, 1 ), '' );                             // the newest is the band's own address
	assert.equal( K.lineupSaid( G, band, undefined ), '' );
	assert.equal( K.lineupSaid( G, band, 0 ), 'until-2025' );
	assert.equal( K.lineupSaid( G, band, -1 ), 'all' );
	// a step out from the 2025 lineup (Ronnie, Christian): who they played with that isn't of it, each once; Béla is
	// Christian's alone, and Del, Sam and Tim, who played with both, each go to whoever has the fewest yet
	const out = K.beyond( G, null, [ 0, 2 ], 3 );
	const ids = out.map( ( l ) => l.map( ( f ) => f.id ) );
	assert.deepEqual( ids, [ [ 3, 4 ], [ 5, 6 ] ] );
	assert.ok( !ids.flat().includes( 1 ) );                                     // Jason, a lineup and no show with them: nobody's
	assert.deepEqual( K.beyond( G, null, [ 0, 2 ], 1 ).map( ( l ) => l.map( ( f ) => f.id ) ), [ [ 3 ], [ 5 ] ] );   // one each
	assert.ok( out.flat().every( ( f ) => f.tie.played && ( f.by === 0 || f.by === 2 ) ) );
} );

test( '⭐ keep: a kept graph as a {{Trophy}} line on a shelf', () => {
	assert.equal( K.graphTrophyLine( { by: 'SkymanJenkins', link: '/bacon/c4f9qk2mzx7', title: 'Me to Monroe', from: 'Skyler Golden',
		to: 'Bill Monroe', saved: '2026-12-18' } ),
	'{{Trophy|kind=graph|title=Me to Monroe|by=SkymanJenkins|saved=2026-12-18|from=Skyler Golden|to=Bill Monroe|link=/bacon/c4f9qk2mzx7}}' );
	// nothing that would end the card early, or be read as markup; a link that isn't a kept graph's isn't written
	const line = K.graphTrophyLine( { by: 'x', link: 'https://elsewhere.example/', note: 'a }} b | [[c]] <d>' } );
	assert.equal( line, '{{Trophy|kind=graph|by=x|note=a b c d}}' );
	assert.equal( K.trophyClean( 'x'.repeat( 99 ), 10 ).length, 10 );
	assert.equal( K.shelfOf( 'JMyles' ), 'User:JMyles/Rabbitholes' );
	assert.equal( K.shelfFace( K.shelfOf( 'JMyles' ) ), '{{Trophy case|from=User:JMyles/Rabbitholes/shelf}}\n' );
} );

test( 'a wiki link pressed in a graph inside the player: a page for the pane, the sign-in, or the wiki\'s own', () => {
	const q = ( s ) => new URLSearchParams( s );
	assert.equal( K.paneTakes( 'Tony Rice' ), 'page' );
	assert.equal( K.paneTakes( 'Show:KyleTuttle-26482267', q( 'title=Show:KyleTuttle-26482267' ) ), 'page' );
	assert.equal( K.paneTakes( 'User:JMyles/Ratings', q( '' ) ), 'page' );
	// the sign-in page, by its names, with or without where it returns to
	assert.equal( K.paneTakes( 'Special:UserLogin', q( 'title=Special:UserLogin&returnto=Special:Rabbithole&returntoquery=track%3Dx' ) ), 'signin' );
	assert.equal( K.paneTakes( 'special:userlogin' ), 'signin' );
	assert.equal( K.paneTakes( 'Special:Userlogin/signup' ), 'signin' );
	assert.equal( K.paneTakes( 'Special:Log in' ), 'signin' );
	assert.equal( K.paneTakes( 'Special:UserLoginHelp' ), 'wiki' );      // some other page that only starts the same
	// what the pane cannot hold: Special pages, and a page asked for with more than its name
	assert.equal( K.paneTakes( 'Special:ReportShow', q( 'title=Special:ReportShow&artists=Suwannee+Mountain+Boys' ) ), 'wiki' );
	assert.equal( K.paneTakes( 'Special:Search', q( 'title=Special:Search&search=Cage+Brewing' ) ), 'wiki' );
	assert.equal( K.paneTakes( 'Show:X-1', q( 'title=Show:X-1&showreport=remember' ) ), 'wiki' );
	assert.equal( K.paneTakes( 'Tony Rice', q( 'title=Tony_Rice&action=edit' ) ), 'wiki' );
	assert.equal( K.paneTakes( '' ), 'wiki' );
	assert.equal( K.paneTakes( null ), 'wiki' );
} );

test( 'a show card says the day and, where a source says it, the time, on the show\'s own clock', () => {
	const g = {
		people: [ [ 'A', 1, '' ], [ 'B', 1, '' ] ],
		music: [ [ 'arthel:show:0-20150677', 'show', 'Band', 'block 20150677', 'A night' ],
			[ 'lma:x2024-07-16', 'show', 'Band', '2024-07-16', 'Tape' ],
			[ 'wiki:Show:KyleTuttle-26482267', 'show', 'Kyle Tuttle', 'block 26482267', 'Show:KyleTuttle-26482267' ],
			[ 'wiki:Show:AllmanBettsFamilyRevival-26531994', 'show', 'ABFR', 'block 26531994', 'Show:ABFR' ],
			[ 'wiki:Show: BronwynAndJason-24401908', 'show', 'B and J', 'block 24401908', 'Show: B and J' ],
			[ 'video:Qm1', 'show', '', 'block 20415961', 'Red Haired Boy' ],
			[ 'arthel:show:0-26700000', 'show', 'Band', 'block 26700000', 'To come' ],
			[ 'arthel:show:0-1', 'show', 'Band', 'block 1', 'Unread' ],
			[ 'arthel:show:0-2', 'show', 'Band', 'block 22394175', 'A zone no browser knows' ] ],
		cast: [ [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ],
			[ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ] ] ],
		ties: [ [ 0, 1, [ 0, 1, 2, 3, 4, 5, 6, 7, 8 ].map( ( m ) => [ m, 2, 1, [] ] ) ] ],
		nights: {
			0: [ 1719100811, 'America/New_York', '', '', 'block', 0 ],
			2: [ 1795490243, '', '2026-11-23', '', 'page', 0 ],
			3: [ 1796088671, '', '2026-11-30', '19:30', 'page', 0 ],
			4: [ 1770430655, '', '', '', 'block', 0 ],
			5: [ 1722301139, '', '', '', 'day', 0 ],
			6: [ 1798110000, 'Europe/Berlin', '', '', 'block', 1 ],
			8: [ 1746165251, 'Mars/Olympus_Mons', '', '', 'block', 0 ] }
	};
	const G = K.build( g ), at = ( i ) => K.showWhen( G.music[ i ] );
	assert.equal( at( 0 ), 'Sat 22 Jun 2024, 8:00 PM' );              // arthel's block, on its show's clock (New York)
	assert.equal( at( 1 ), 'Tue 16 Jul 2024' );                       // a tape's day, with its weekday
	assert.equal( at( 2 ), 'Mon 23 Nov 2026' );                       // the page's day, not the block's (a Tuesday by UTC)
	assert.equal( at( 3 ), 'Mon 30 Nov 2026, 7:30 PM' );              // and its time, as it writes them
	assert.equal( at( 5 ), 'Tue 30 Jul 2024' );                       // a video: its day only
	assert.equal( at( 6 ), 'about Thu 24 Dec 2026, 12:00 PM' );       // yet to come, reckoned
	assert.equal( at( 7 ), '' );                                      // nothing read: the year, as before
	// no clock named: the reader's own, said by name (this runs with TZ=UTC unless told otherwise)
	const there = Intl.DateTimeFormat().resolvedOptions().timeZone;
	assert.match( at( 4 ), there === 'UTC' ? /^Sat 7 Feb 2026, 2:17 AM UTC$/ : / [A-Z+\-0-9]+$/ );
	assert.match( at( 8 ), /, \d{1,2}:\d\d [AP]M [A-Z+\-0-9]+$/ );   // a zone the browser lacks: the reader's, named
	// the card's line: the day, then the block for the record; the year and block where nothing else says
	const line = ( i ) => K.showSays( G, G.pieces.find( ( p ) => p.kind === 'show' && p.m === i ), false ).find( ( l ) => /\d{4}/.test( l ) && !/picker/.test( l ) );
	assert.equal( line( 0 ), 'Sat 22 Jun 2024, 8:00 PM · block 20,150,677' );
	assert.equal( line( 1 ), 'Tue 16 Jul 2024' );
	assert.equal( line( 3 ), 'Mon 30 Nov 2026, 7:30 PM · block 26,531,994' );
	assert.equal( line( 7 ), '2015 · block 1' );
	assert.equal( K.showWhen( null ), '' );
	assert.equal( K.showWhen( { date: '2024-02-30' } ), '' );            // a day the calendar hasn't got
} );

test( 'who was at a show has somewhere to say so: the form filled in from its tape, or its page once it has one', () => {
	const m = { kind: 'show', key: 'lma:smb2025-12-19', artist: 'Suwannee Mountain Boys', venue: 'Cage Brewing', date: '2025-12-19' };
	const q = ( at ) => Object.fromEntries( new URL( at.write, 'https://pickipedia.xyz' ).searchParams );
	assert.deepEqual( q( K.thereAt( m ) ), { title: 'Special:ReportShow', artists: 'Suwannee Mountain Boys', venue: 'Cage Brewing', day: '2025-12-19', tape: 'smb2025-12-19' } );
	const own = 'Show:SuwanneeMountainBoys-24048300', other = 'Show:BillyStrings-26596517';
	assert.ok( Math.abs( K.showPageTime( own ) - Date.parse( '2025-12-20T01:00Z' ) ) < 864e5 );
	assert.equal( K.thereAt( m, [ 'Suwannee Mountain Boys', other ] ).page, '' );            // a picker's page, another night's
	assert.deepEqual( q( K.thereAt( m, [ other, own ] ) ), { title: own, showreport: 'remember' } );
	assert.equal( K.thereAt( { kind: 'show', key: 'wiki:Show:KyleTuttle-26482267', date: 'block 26482267' } ).page, 'Show:KyleTuttle-26482267' );
	assert.equal( K.thereAt( { kind: 'show', key: 'arthel:x', date: 'block 1' } ), null );   // ours: justinholmes.com's
	assert.equal( K.thereAt( { kind: 'record', key: '78:x', date: '1949' } ), null );
	assert.equal( q( K.thereAt( { ...m, date: '2025' } ) ).day, undefined );
	assert.equal( K.showPageTime( 'Show:TexLoganHouse-1965-06-17' ), Date.parse( '1965-06-17' ) );
	assert.equal( K.showPageTime( 'Show:X-7624763' ), null );
} );

test( 'a show off the soundboard: its own tape, a night by any of its tapes, a tie by the best of its nights; only where it is green', () => {
	// Justin, #connectome, 27 Dec 2026, 19:37Z: "If a show is from a soundboard, I even think it makes sense for to be a subtly different color"
	const g = { music: [
		[ 'lma:board', 'show', 'A Band', '2024-01-01', 'A', 2, 'https://archive.org/details/board' ],   // 0 Permanent, off the board
		[ 'lma:room', 'show', 'A Band', '2024-01-02', 'B', 2, '' ],                                    // 1 Permanent, microphones
		[ 'lma:room2', 'show', 'B Band', '2024-02-01', 'C', 2, '' ],                                   // 2 a night taped twice: from the room
		[ 'lma:board2', 'show', 'B Band', '2024-02-01', 'D', 2, '' ],                                  // 3 and off the board
		[ 'lma:stream', 'show', 'C Band', '2024-03-01', 'E', 1, '' ],                                  // 4 a Full show off the board
		[ 'mb:rec', 'record', 'A Band', '2020', 'R', 2, '' ],                                          // 5 a record is no tape
		[ 'lma:unsaid', 'show', 'D Band', '2024-04-01', 'F', 2, '' ] ],                                // 6 a tape that doesn't say
	people: [ [ 'One' ], [ 'Two' ], [ 'Three' ] ],
	cast: [ [ [ 0, '' ], [ 1, '' ] ], [ [ 0, '' ], [ 1, '' ], [ 2, '' ] ], [ [ 0, '' ] ], [ [ 0, '' ] ], [ [ 1, '' ], [ 2, '' ] ], [], [ [ 0, '' ] ] ],
	ties: [ [ 0, 1, [ [ 0, 2, 0.1, [] ], [ 1, 2, 0.1, [] ] ] ], [ 0, 2, [ [ 1, 2, 0.1, [] ] ] ], [ 1, 2, [ [ 4, 2, 0.1, [] ] ] ] ],
	taped: { 0: 'b', 1: 'm', 2: 'm', 3: 'b', 4: 'b', 5: 'b' } };
	const V = K.build( g ), night = ( m ) => V.pieces.find( ( p ) => p.kind === 'show' && p.m === m );
	assert.deepEqual( V.music.map( ( m ) => m.taped ), [ 'b', 'm', 'm', 'b', 'b', 'b', '' ] );
	assert.deepEqual( V.music.map( K.offBoard ), [ true, false, false, true, true, false, false ] );
	assert.deepEqual( [ 0, 1, 2, 4, 6 ].map( ( m ) => K.boardNight( V, night( m ) ) ), [ true, false, true, false, false ] );   // 2 by its other tape; 4 is ink, and stays ink
	assert.equal( K.boardNight( V, V.pieces.find( ( p ) => p.m === 5 ) ), false );
	assert.equal( K.boardNight( V, null ), false );
	assert.equal( K.boardTie( V.adj[ 0 ].get( 1 ), V.music ), true );            // two nights, one off the board
	assert.equal( K.boardTie( V.adj[ 0 ].get( 2 ), V.music ), false );           // one night, from the room
	assert.equal( K.boardTie( V.adj[ 1 ].get( 2 ), V.music ), false );           // off the board, and Full: not green at all
	// a tie that is gold by a track stays gold, whatever board tape the two also share
	const golden = { played: true, tier: 2, ev: [ { m: 5, how: K.TRACK, w: 1, songs: [ 'S' ] }, { m: 0, how: K.STAGE, w: 0.1, songs: [] } ] };
	assert.equal( K.tieShade( golden, V.music ), 'pt' );
	assert.equal( K.boardTie( golden, V.music ), false );
	assert.equal( K.tapedSays( V, night( 0 ) ), 'taped off the soundboard' );
	assert.equal( K.tapedSays( V, night( 2 ) ), '2 tapes, one off the soundboard' );   // a night of several, by its best
	assert.deepEqual( K.tapesBest( V, night( 2 ) ), [ 3, 2 ] );                  // the board's tape first, though the room's is the night's own
	assert.deepEqual( K.tapesBest( V, night( 6 ) ), [ 6 ] );
	assert.equal( K.tapedSays( V, night( 6 ) ), '' );
	// and under its name on the graph, with whose tape it is: the fullest first, for the drawing to take what fits
	const said = { [ V.music[ 2 ].key ]: [ 'Schoeps', '', 'Room Taper', '' ], [ V.music[ 3 ].key ]: [ 'SBD', '', 'Board Taper <board@tapers.example.com>', '' ],
		[ V.music[ 6 ].key ]: [ '', '', 'Some Body', '' ] };
	assert.deepEqual( K.tapedOnGraph( V, night( 2 ), said ), [ 'taped off the soundboard by Board Taper', 'taped off the soundboard', 'soundboard' ] );
	assert.deepEqual( K.tapedOnGraph( V, night( 0 ), null ), [ 'taped off the soundboard', 'soundboard' ] );   // before tapes.json comes
	assert.deepEqual( K.tapedOnGraph( V, night( 6 ), said ), [ 'taped by Some Body', 'how it was taped' ] );
	assert.deepEqual( K.tapedOnGraph( V, night( 6 ), null ), [] );
	assert.deepEqual( [ 'corey (coreyATexampleDOTcom)', 'Joe - joe@example.com', 'Unknown', 'MicroSD > PC > Flac24', 'joel at example dot org', 'joel at exampledotorg', 'Top Hat Crew ( Big Jerry )' ].map( K.taperName ),
		[ 'corey', 'Joe', '', '', 'joel at example dot org', 'joel', 'Top Hat Crew ( Big Jerry )' ] );
	assert.ok( K.showSays( V, night( 0 ), false ).includes( 'taped off the soundboard' ) );
	assert.ok( !K.showSays( V, night( 6 ), false ).some( ( line ) => /taped/.test( String( line ) ) ) );
	assert.equal( K.build( Object.assign( {}, g, { taped: undefined } ) ).music[ 0 ].taped, '' );   // a graph built before tapes said
} );

test( 'what Rabbithole\'s search finds opens a graph here, or plays where there is none', () => {
	// Justin, #connectome, 28 Dec 2026, 12:57Z: "'sam bush telluride' still not working for me", of boxes that knew whole names only
	const G = K.build( { ...GRAPH, songcast: { QmVic: { song: 'Victory', on: [ 0 ], pickers: [ [ KYLE, 'banjo', '' ], [ JUSTIN, 'guitar', '' ] ] } } } );
	assert.deepEqual( K.soughtView( G, { kind: 'picker', title: 'Molly' } ), { view: { a: MOLLY } } );
	assert.equal( K.soughtView( G, { kind: 'picker', title: 'Nobody' } ), null );
	const night = K.findPiece( G, 'lma:old' );
	assert.deepEqual( K.soughtView( G, { kind: 'show', title: 'Sam Bush Band Live', key: 'lma:old', tape: 'archive.org/old' } ), { view: { m: night } } );
	assert.deepEqual( K.soughtView( G, { kind: 'song', title: 'Ridin', song: 'Ridin', play: 'archive.org/old' } ), { view: { m: night } }, 'a song of a tape is its night' );
	assert.deepEqual( K.soughtView( G, { kind: 'song', title: 'Victory', song: null, play: 'QmVic' } ), { view: { s: 'Victory', cut: 'QmVic' } } );
	assert.deepEqual( K.soughtView( G, { kind: 'show', title: 'One picker', key: null, tape: 'archive.org/lone1976' } ),
		{ tell: { way: [ { play: 'archive.org/lone1976', whole: true } ], why: 'show' } }, 'a tape with no graph plays' );
	assert.deepEqual( K.soughtView( G, { kind: 'song', title: 'Dusty', song: 'Dusty', play: 'archive.org/lone1976' } ), { tell: { play: 'archive.org/lone1976', song: 'Dusty' } } );
	assert.equal( K.soughtView( G, { kind: 'record', title: 'Out of sight', key: 'discogs:404' } ), null );
} );

test( 'the boxes still find a band and a stone\'s holder by a piece of the name, which Rabbithole\'s search has no word of', () => {
	const G = K.build( GRAPH );
	const offered = [ { label: 'Kyle', view: { a: KYLE } }, { label: 'kyle.eth', view: { a: KYLE } }, { label: 'griff.eth', view: { m: 1, hold: '0x1' } },
		{ label: 'The Kyles · band', view: { pg: 'The Kyles', band: true } }, { label: 'The Kyles', view: { pg: 'The Kyles', band: true }, quiet: true },
		{ label: 'Kyle Live · live', view: { m: 2 } } ];
	assert.deepEqual( K.offeredBesides( G, offered, 'KYLE' ).map( ( x ) => x.label ), [ 'kyle.eth', 'The Kyles · band' ] );
	assert.deepEqual( K.offeredBesides( G, offered, 'griff' ).map( ( x ) => x.label ), [ 'griff.eth' ] );
	assert.deepEqual( K.offeredBesides( G, offered, 'k' ), [] );
	assert.equal( K.offeredBesides( G, offered, 'ky', 1 ).length, 1 );
} );

test( 'the graph\'s file on a poor line: told as it comes, asked for again when nothing does, and the first to finish is the answer', async () => {
	const text = JSON.stringify( { people: [ 'Béla Fleck' ] } ), all = new TextEncoder().encode( text );
	const body = ( pieces, gap, end = true ) => new ReadableStream( { async start( c ) {
		for ( const p of pieces ) {
			await new Promise( ( r ) => setTimeout( r, gap ) );
			c.enqueue( p );
		}
		if ( end ) {
			c.close();
		}
	} } );
	const answer = ( b ) => ( { ok: true, body: b } );
	// A piece may end inside a letter: é is two bytes.
	const cut = all.findIndex( ( b ) => b > 127 ) + 1, halves = [ all.slice( 0, cut ), all.slice( cut ) ];
	let said = [], asks = [];
	const say = ( s ) => said.push( s );
	// Slow and steady is asked for once, however long the whole takes. Its gaps are a third of the quiet it is let: at
	// 35 ms against 60 a busy machine's own lateness was taken for a line gone quiet, about once in twenty runs.
	assert.deepEqual( await K.patientJson( 'g', { quiet: 300, say, get: ( u, o ) => { asks.push( o ); return Promise.resolve( answer( body( [ ...halves, new Uint8Array( 0 ), new Uint8Array( 0 ) ], 100 ) ) ); } } ), JSON.parse( text ) );
	assert.equal( asks.length, 1 );
	assert.equal( said.some( ( s ) => s.again ), false );
	assert.equal( said.at( -1 ).bytes, all.length );
	// Stopped half way: asked for again, round the cache, and the one that stopped is let go.
	said = [];
	asks = [];
	assert.deepEqual( await K.patientJson( 'g', { quiet: 30, say, get: ( u, o ) => { asks.push( o ); return Promise.resolve( answer( asks.length === 1 ? body( halves.slice( 0, 1 ), 1, false ) : body( halves, 1 ) ) ); } } ), JSON.parse( text ) );
	assert.equal( asks.length, 2 );
	assert.equal( asks[ 1 ].cache, 'no-store' );
	assert.equal( asks[ 0 ].signal.aborted, true );
	assert.equal( said.filter( ( s ) => s.again ).length, 1 );
	// The first can still win: a second asking takes nothing from it.
	asks = [];
	assert.deepEqual( await K.patientJson( 'g', { quiet: 20, get: ( u, o ) => { asks.push( o ); return asks.length === 1 ? new Promise( ( r ) => setTimeout( r, 50, answer( body( [ all ], 1 ) ) ) ) : new Promise( () => {} ); } } ), JSON.parse( text ) );
	assert.equal( asks.length > 1, true );
	// A refusal is said at once, and so is a file that isn't JSON.
	await assert.rejects( K.patientJson( 'g', { get: () => Promise.resolve( { ok: false, status: 404 } ) } ), /404/ );
	await assert.rejects( K.patientJson( 'g', { get: () => Promise.resolve( answer( body( [ all.slice( 0, 5 ) ], 1 ) ) ) } ), SyntaxError );
} );

test( 'a record\'s graph: what each plays without the brackets, and fewer strands each where a dozen have made a dozen others', () => {
	// as Discogs has The David Grisman Quintet (1977), and Bluegrass Bouquet
	assert.equal( K.playedOn( 'Violin [1856 Guisepe Marconcine "Ferrara"]; Mandolin' ), 'Violin; Mandolin' );
	assert.equal( K.playedOn( 'Vocals [Verse 1]; Vocals [Verse 3]; vocals' ), 'Vocals' );
	assert.equal( K.playedOn( '' ), '' );
	assert.equal( K.playedOn( undefined ), '' );
	assert.equal( K.strandsEach( [], 9, 90 ), 9 );                    // nothing to count (a show): as many as ever
	assert.equal( K.strandsEach( Array( 10 ).fill( 9 ), 9, 90 ), 9 );
	assert.equal( K.strandsEach( Array( 40 ).fill( 9 ), 9, 90 ), 2 );
	assert.equal( K.strandsEach( Array( 120 ).fill( 9 ), 9, 90 ), 1 );   // one at the least, over the number or not
} );

/*
 * Who else is hearing it (Justin, #connectome, 29 Dec 2026, 03:59Z): "if you get to a node that is a song that someone
 * else is hearing, I want there to be an orbiting sensation with their name if available ... if the line or node is a
 * record or show, and the song they're hearing is within that record or show, I also want to do the orbiting thing, and
 * allow the user to drill down."
 */
const HG = K.build( { people: [ [ 'A', 1 ], [ 'B', 1 ] ], music: [ [ 'arthel:v', 'record', 'Justin', '2025', 'Vowel Sounds', 2, '', '' ], [ 'lma:s', 'show', 'Band', '2025-01-01', 'S', 2, '', '' ],
	[ 'arthel:m', 'record', 'Justin', '2024', '4masks', 2, '', '' ] ], cast: [ [], [], [] ],
	ties: [ [ 0, 1, [ [ 0, 3, 3, [ 'Hell', 'Jig' ] ], [ 1, 2, 1, [] ], [ 2, 3, 1, [ 'Jig' ] ] ] ] ],
	songcast: { QmHell: { song: 'Hell', on: [ 0 ], pickers: [ [ 0, '', '' ], [ 1, '', '' ] ] }, QmJig: { song: 'Jig', on: [ 0 ], pickers: [] }, QmOwn: { song: 'Alone', on: [], pickers: [] } } } );
const heard = ( rows ) => K.heardRows( HG, rows, ( r ) => ( r.night === 'lma:s' ? HG.whole[ 1 ] : undefined ) );

test( 'a song somebody is hearing is found in the graph: the cut, its record, or the night of its tape; one it has nowhere is left out', () => {
	const rows = heard( [ { cid: 'QmHell', song: 'BUY', n: 2, who: [ 'Skyler Golden', '', 7 ] }, { cid: 'archive.org/s/t1', song: '01. Southbound', night: 'lma:s', n: 1, who: [] },
		{ cid: 'archive.org/s/t2', song: null, night: 'lma:s', n: 1 }, { cid: 'QmOwn', n: 1 }, { cid: 'QmNobody', song: 'BUY', n: 3 }, { cid: 'QmJig', n: 0 }, null, 'x' ] );
	assert.deepEqual( rows.map( ( r ) => [ r.song, r.named, r.music, r.who, r.n ] ), [ [ 'Hell', true, [ 0 ], [ 'Skyler Golden' ], 2 ], [ 'Southbound', true, [ 1 ], [], 1 ],
		[ rows[ 2 ].song, false, [ 1 ], [], 1 ], [ 'Alone', true, [], [], 1 ] ] );
	assert.deepEqual( heard( null ), [] );
} );

test( 'a mark is the song they are on, or a record or a show that has it, or neither', () => {
	const [ hell, night ] = heard( [ { cid: 'QmHell', n: 1 }, { cid: 'archive.org/s/t1', song: 'Southbound', night: 'lma:s', n: 1 } ] ), ev = HG.adj[ 0 ].get( 1 ).ev;
	const on = ( h, d ) => K.heardOn( HG, h, d ), e = ( m ) => ev.find( ( x ) => x.m === m );
	assert.deepEqual( [ { cut: 'QmHell' }, { cut: 'QmJig' }, { piece: HG.whole[ 0 ] }, { piece: K.trackOn( HG, 0, 'Hell' ) }, { piece: K.trackOn( HG, 0, 'Jig' ) }, { piece: HG.whole[ 2 ] }, { piece: HG.whole[ 1 ] } ]
		.map( ( d ) => on( hell, d ) ), [ 2, 0, 1, 2, 0, 0, 0 ] );
	assert.deepEqual( [ { e: K.asRecord( HG, e( 0 ) ) }, { e: Object.assign( {}, e( 0 ), { one: 'Hell', songs: [ 'Hell' ] } ) }, { e: Object.assign( {}, e( 0 ), { one: 'Jig', songs: [ 'Jig' ] } ) }, { e: e( 1 ) }, { e: K.asRecord( HG, e( 2 ) ) } ]
		.map( ( d ) => on( hell, d ) ), [ 1, 2, 0, 0, 0 ] );      // a line by the record, by the song, by another song of it, by a show, by another record
	assert.deepEqual( [ on( night, { piece: HG.whole[ 1 ] } ), on( night, { e: e( 1 ) } ), on( night, { piece: HG.whole[ 0 ] } ) ], [ 1, 1, 0 ] );
} );

test( 'a tag is a name for the song itself, and a name and the song for a record or a show; the rest are counted', () => {
	const [ h, night ] = heard( [ { cid: 'QmHell', n: 5, who: [ 'Skyler Golden', 'Fibonacci', 'Rowan', 'Jake' ] }, { cid: 'archive.org/s/t2', night: 'lma:s', n: 1 } ] );
	const say = ( found, most ) => K.heardTags( found, most ).map( ( t ) => t.say ), unnamed = ( n ) => heard( [ { cid: 'QmHell', n } ] )[ 0 ];
	assert.deepEqual( say( [ { h, on: 2 } ] ), [ 'Skyler Golden', 'Fibonacci', 'Rowan', '+2' ] );
	assert.deepEqual( say( [ { h: unnamed( 3 ), on: 2 } ] ), [ '3 people' ] );
	assert.deepEqual( say( [ { h, on: 1 }, { h: unnamed( 1 ), on: 1 }, { h: night, on: 1 } ] ), [ 'Skyler Golden +4 · Hell', 'somebody · Hell', 'somebody' ] );
	assert.equal( say( Array( 9 ).fill( { h, on: 1 } ), 4 ).length, 4 );
	assert.equal( K.heardSays( h ), 'Skyler Golden, Fibonacci, Rowan and 2 others are hearing Hell right now' );
	assert.equal( K.heardSays( night ), 'Somebody is hearing a song of this right now' );
} );

// Justin, #connectome, 31 Dec 2026, 20:11Z: "It needs to just be like a little orbiting particle, and you can click on it to
// see who's listening there. If you _aren't_ digging together ... I think it's great the way it is, so you know you can join."
test( 'whoever the reader is digging with has no tag, and says who they are; a tag of anybody else says which dig a press shows', () => {
	const dig = ( id, n, who = [], yours ) => ( { id, n, who, yours } ), row = ( digs ) => heard( [ { cid: 'QmHell', n: digs.reduce( ( n, d ) => n + d.n, 0 ), who: digs.flatMap( ( d ) => d.who ), digs } ] )[ 0 ];
	const tags = ( digs, on = 2 ) => K.heardTags( [ { h: row( digs ), on } ] ).map( ( t ) => [ t.say, t.digs ] ), mates = ( digs ) => K.heardMates( [ { h: row( digs ), on: 2 } ] );
	const mine = dig( 'dmine000', 3, [ 'Skyler Golden', 'Rowan' ], 'together' ), theirs = dig( 'aother00', 2, [ 'Fibonacci' ] );
	assert.deepEqual( tags( [ mine ] ), [] );
	assert.deepEqual( tags( [ mine, theirs ] ), [ [ 'Fibonacci', [ 'aother00' ] ], [ '+1', [ 'aother00' ] ] ] );
	assert.deepEqual( tags( [ mine, theirs ], 1 ), [ [ 'Fibonacci +1 · Hell', [ 'aother00' ] ] ] );
	assert.deepEqual( tags( [ theirs, dig( 'aalone00', 1 ), dig( 'anamed00', 1, [ 'Jake' ] ) ] ), [ [ 'Fibonacci', [ 'aother00' ] ], [ 'Jake', [ 'anamed00' ] ], [ '+2', [ 'aother00', 'aalone00' ] ] ] );
	assert.deepEqual( [ mates( [ theirs, mine ] ).title, mates( [ mine ] ).yours, mates( [ mine ] ).line ], [ 'Skyler Golden, Rowan and 1 other', 'together', 'hearing Hell right now' ] );
	assert.deepEqual( [ dig( 'd', 1, [ 'Sky' ], 'along' ), dig( 'd', 1, [], 'along' ), dig( 'd', 2, [], 'along' ) ].map( ( d ) => mates( [ d ] ).title ), [ 'Sky', '1 other listener', '2 other listeners' ] );
	assert.equal( mates( [ theirs ] ), null );
	// a player from before this says nothing of digs: everybody by a tag, as they were, and none to show
	const [ old ] = heard( [ { cid: 'QmHell', n: 2, who: [ 'Fibonacci' ] } ] );
	assert.deepEqual( [ K.heardTags( [ { h: old, on: 2 } ] ).map( ( t ) => [ t.say, t.digs ] ), K.heardMates( [ { h: old } ] ) ], [ [ [ 'Fibonacci', [] ], [ '+1', [] ] ], null ] );
} );

test( 'what goes round goes in front over the top, unhurried, and behind along the bottom, and comes back to where it was', () => {
	const at = ( p ) => K.orbitAt( p, 100, 40 );
	assert.ok( at( 0 ).y < -39 && at( 0 ).front === 1 && at( 0.5 ).y > 39 && at( 0.5 ).front < 1e-9 );
	assert.ok( Math.hypot( at( 1.25 ).x - at( 0.25 ).x, at( 1.25 ).y - at( 0.25 ).y ) < 1e-9 && Math.hypot( at( -0.75 ).x - at( 0.25 ).x, at( -0.75 ).y - at( 0.25 ).y ) < 1e-9 );
	const front = Array.from( { length: 1000 }, ( x, i ) => at( i / 1000 ) ).filter( ( q ) => q.front > 0.5 ).length;
	assert.ok( front > 600, 'in front for ' + front / 10 + '% of the way round' );
} );

test( 'how each song of a walk joins the one before it: by somebody on both, by two who have played together, or by nobody (Justin, 30 Dec 2026)', () => {
	// "you'd think I'm on the song "Roll Another Fatty", but I'm not. I expected the graph to show the shortest/highest-priority path from there to August"
	const JMH = 0, KT = 1, BUSY = 2, HC = 3, MC = 4, LONE = 5, SH = 6;
	const cut = ( song, ...ids ) => ( { song, on: [], artist: ids[ 0 ], pickers: ids.map( ( i ) => [ i, 'x', 'x' ] ) } );
	const g = K.build( { people: [ 'Justin Myles Holmes', 'Kyle Tuttle', 'Busy', 'Harry Clark', 'Michael Cleveland', 'Alone', 'Sierra Hull' ].map( ( n ) => [ n, 1, '' ] ),
		music: [ [ 'lma:a', 'show', 'A', '2025-01-01', 'A', 2, 'x' ], [ 'lma:b', 'show', 'B', '2025-01-02', 'B', 2, 'x' ], [ 'discogs:9', 'record', 'C', '2024', 'C', 0, 'x' ], [ 'lma:d', 'show', 'D', '2025-01-03', 'D', 2, 'x' ] ],
		cast: [ [], [], [], [] ],
		ties: [ [ KT, SH, [ [ 0, 2, 1, [] ], [ 1, 2, 1, [] ] ] ], [ SH, HC, [ [ 2, 3, 1, [ 'S' ] ] ] ], [ KT, MC, [ [ 1, 2, 1, [] ] ] ],
			[ SH, BUSY, [ [ 0, 2, 1, [] ], [ 1, 2, 1, [] ], [ 2, 1, 0.1, [] ] ] ], [ JMH, LONE, [ [ 2, 1, 0.1, [] ] ] ], [ BUSY, LONE, [ [ 3, 2, 1, [] ] ] ] ],
		songcast: { august: cut( 'August', JMH, KT, HC ), fatty: cut( 'Roll Another Fatty', SH, BUSY ), regret: cut( 'Love and Regret', SH, BUSY ),
			grapes: cut( '16 Grapes on the Vine', MC ), lone: cut( 'Lone', LONE ), empty: cut( 'Empty' ) } } );
	const join = ( from, to, via, why ) => K.stepJoins( g, K.walkSteps( g, [ { cid: from }, { cid: to, via: via && { name: via }, why } ] ) )[ 1 ].join;
	const plain = ( j ) => j && ( j.tie ? [ j.by, j.to ] : j.by === undefined ? 'nobody' : j.by );
	assert.equal( K.stepJoins( g, K.walkSteps( g, [ { cid: 'fatty' } ] ) )[ 0 ].join, null );                  // the first song joins nothing
	// his own walk: written down as followed, and he is on August alone. Sierra Hull has played with Kyle Tuttle the most
	assert.deepEqual( plain( join( 'fatty', 'august', 'Justin Myles Holmes' ) ), [ SH, KT ] );
	assert.deepEqual( plain( join( 'fatty', 'august', '', 'next' ) ), [ SH, KT ] );
	assert.equal( join( 'fatty', 'august', '', 'next' ).tie, g.adj[ SH ].get( KT ) );
	assert.deepEqual( plain( join( 'fatty', 'august', 'Harry Clark' ) ), [ SH, HC ] );                          // whom the listener followed, where they join
	assert.deepEqual( plain( join( 'august', 'grapes', 'Michael Cleveland', 'chase' ) ), [ KT, MC ] );
	// somebody on both: the one followed; else the one who has the least music here
	assert.equal( plain( join( 'fatty', 'regret', 'Busy' ) ), BUSY );
	assert.equal( plain( join( 'fatty', 'regret', '', 'next' ) ), SH );
	// a record shared and never a track is not playing together: nobody joins them
	assert.equal( plain( join( 'august', 'lone', 'Alone', 'chase' ) ), 'nobody' );
	// nothing to hold the walk's word to, or against
	for ( const why of [ 'warp', 'record', 'show' ] ) {
		assert.equal( join( 'fatty', 'august', 'Kyle Tuttle', why ), null );
	}
	assert.equal( join( 'fatty', 'august', 'Not Known Here' ), null );
	assert.equal( join( 'fatty', 'empty', 'Sierra Hull' ), null );
	assert.equal( join( 'nowhere', 'august', 'Sierra Hull' ), null );
	assert.equal( plain( join( 'fatty', 'august', 'Sierra Hull', 'quest' ) ), SH );                            // found as it was played, by what the player knows
	// a tape's night says who is on it, where there is no cut
	const tape = K.stepJoins( g, K.walkSteps( g, [ { cid: 'fatty' }, { cid: 'archive.org/z/1' } ] ), ( st ) => ( st.cid === 'archive.org/z/1' ? g.whole[ 0 ] : undefined ) )[ 1 ].join;
	assert.deepEqual( tape, { by: SH } );
	// and the walk's count: followed is somebody on both songs, not a pair who join them, nor nobody
	const all = K.stepJoins( g, K.walkSteps( g, [ { cid: 'regret', at: 5 }, { cid: 'fatty', via: { name: 'Sierra Hull' }, at: 6 }, { cid: 'august', via: { name: 'Justin Myles Holmes' }, at: 7 }, { cid: 'lone', via: { name: 'Alone' }, at: 8 } ] ) );
	assert.deepEqual( K.walkSum( all ), { songs: 4, followed: 1, since: 5 } );
} );

test( 'everyone on a song of a walk who is on the one before it: whoever is on the most of the walk first (Justin, 31 Dec 2026)', () => {
	// "I think that it needs to feel more 'baconey' and work more like a bacon graph": a strand for each of them
	const cut = ( song, ...ids ) => ( { song, on: [], artist: ids[ 0 ], pickers: ids.map( ( i ) => [ i, 'x', 'x' ] ) } );
	const g = K.build( { people: [ 'Zed', 'Amy', 'Bea', 'Cal' ].map( ( n ) => [ n, 1, '' ] ), music: [ [ 'lma:a', 'show', 'A', '2025-01-01', 'A', 2, 'x' ] ], cast: [ [] ], ties: [ [ 1, 3, [ [ 0, 2, 1, [] ] ] ] ],
		songcast: { one: cut( 'One', 0, 1, 2 ), two: cut( 'Two', 2, 1, 0 ), three: cut( 'Three', 0, 2 ) } } );
	const steps = ( ...cids ) => K.walkSteps( g, cids.map( ( cid ) => ( { cid } ) ) );
	// Bea and Zed are on all three, Amy on two; of the two, who is first by name
	assert.deepEqual( K.stepShared( g, steps( 'one', 'two', 'three' ) ), [ [], [ 2, 0, 1 ], [ 2, 0 ] ] );
	// a tape's song, by its night; and a song nobody is known on
	assert.deepEqual( K.stepShared( g, steps( 'one', 'tape', 'nobody' ), ( st ) => ( st.cid === 'tape' ? g.whole[ 0 ] : undefined ) ), [ [], [ 1 ], [] ] );
	assert.deepEqual( K.stepShared( g, [] ), [] );
} );
