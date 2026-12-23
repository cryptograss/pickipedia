// What reporting a show writes into a page (extensions/PickiPediaContent/resources/showReport/lineup.js), and
// that the connectome reads it back as meant: each check that writes a lineup also reads it with the store's own
// rules (tools/connectome_store.py, show_page), restated in readBack() below.
//
//   node --test tools/test_show_report.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire( import.meta.url );
const L = require( '../extensions/PickiPediaContent/resources/showReport/lineup.js' );

// The Station Inn, 27 Nov 2026, as it was on the wiki the morning after: an unverified note, the band, and
// sit-ins, two of them still waiting on a person.
const WARBLERS = `{{Show
|status=proposed
|artists=The Tennessee Warblers
|venue=The Station Inn
|blockheight=26510890
|date=Friday, November 27, 2026
|source=[https://stationinn.com/event/the-tennessee-warblers-25/ The Station Inn's listing] (9:00 pm, $25)
}}

[[The Tennessee Warblers]] played [[The Station Inn]] in Nashville on the night of Friday, November 27, 2026.

== Ensemble ==
{{Bot_proposes|The three below are the band as its own site lists it.|by=Blu}}
* [[John Beck]]: vocals, fiddle, mandolin
* [[Adam Dalton]]: vocals, guitar
* [[Luke Sands]]: upright bass

===Sit-ins===
* [[Allen Cooke]]: dobro
* {{Bot_proposes|[[Laura Ray]]: banjo|by=Blu}}
* [[David Newbould]]: Vocals and slide guitar

[[Category:Shows]]`;

// Dee's, 23 Nov: the band only, no instruments.
const DEES = `{{Show
|artists=Kyle Tuttle
|venue=Dee's Country Cocktail Lounge
|blockheight=26482267
|date=Monday, November 23, 2026
}}

Four pickers played Dee's.

== Ensemble ==
* [[Kyle Tuttle]]
* [[Geoff Saunders]]
* [[Dominick Leslie]]
* [[Sam Leslie]]

[[Category:Shows]]`;

/** The store's reading of a show page's "== Ensemble ==" section: {act title: {name: instruments string}}. */
function readBack( text ) {
	const sec = text.match( /^==\s*Ensemble\s*==\s*$([\s\S]*?)(?=^==?(?!=)|(?![\s\S]))/m );
	const acts = { '': {} };
	let into = acts[ '' ];
	for ( const raw of ( sec ? sec[ 1 ].split( '\n' ) : [] ) ) {
		const line = raw.trim();
		const sub = line.match( /^===+\s*(.*?)\s*=+\s*$/ );
		if ( sub ) {
			into = acts[ sub[ 1 ] ] = {};
			continue;
		}
		const link = line.match( /^\*\s*\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]\s*(?:[(:–-]\s*([^)\n]*))?/ );
		if ( link ) {
			into[ link[ 1 ].trim() ] = ( link[ 2 ] || '' ).trim();
		}
	}
	return acts;
}

test( 'a band member goes at the end of the band, where the store reads them', () => {
	const r = L.addToLineup( WARBLERS, 'Cody Kilby', [ 'guitar' ], false );
	assert.equal( r.outcome, 'added' );
	assert.match( r.text, /\* \[\[Luke Sands\]\]: upright bass\n\* \[\[Cody Kilby\]\]: guitar\n\n===Sit-ins===/ );
	assert.equal( readBack( r.text )[ '' ][ 'Cody Kilby' ], 'guitar' );
	assert.equal( readBack( r.text ).Sitins, undefined );
} );

test( 'a sit-in goes at the end of the sit-ins, past a line still waiting on a person', () => {
	const r = L.addToLineup( WARBLERS, 'Erinn Peet-Lukes', [ 'vocals' ], true );
	assert.equal( r.outcome, 'added' );
	assert.equal( r.act, 'Sit-ins' );
	assert.match( r.text, /Vocals and slide guitar\n\* \[\[Erinn Peet-Lukes\]\]: vocals\n\n\[\[Category:Shows\]\]/ );
	assert.equal( readBack( r.text )[ 'Sit-ins' ][ 'Erinn Peet-Lukes' ], 'vocals' );
} );

test( 'only the one line changes', () => {
	const r = L.addToLineup( WARBLERS, 'Cody Kilby', [ 'guitar' ], false );
	const before = WARBLERS.split( '\n' ), after = r.text.split( '\n' );
	assert.equal( after.length, before.length + 1 );
	assert.deepEqual( after.filter( ( l ) => l !== '* [[Cody Kilby]]: guitar' ), before );
} );

test( 'the first sit-in of the night makes the act, after the band and before the categories', () => {
	const r = L.addToLineup( DEES, 'Geoff Saunders', [], false );
	assert.equal( r.outcome, 'already' );
	const s = L.addToLineup( DEES, 'Billy Strings', [ 'guitar', 'vocals' ], true );
	assert.equal( s.outcome, 'added' );
	assert.match( s.text, /\* \[\[Sam Leslie\]\]\n\n=== Sit-ins ===\n\* \[\[Billy Strings\]\]: guitar, vocals\n\n\[\[Category:Shows\]\]$/ );
	assert.deepEqual( readBack( s.text )[ 'Sit-ins' ], { 'Billy Strings': 'guitar, vocals' } );
	assert.equal( Object.keys( readBack( s.text )[ '' ] ).length, 4 );
} );

test( 'told again with another instrument, a doubler keeps one line', () => {
	const r = L.addToLineup( DEES, 'Dominick Leslie', [ 'mandolin' ], false );
	assert.equal( r.outcome, 'joined' );
	assert.match( r.text, /^\* \[\[Dominick Leslie\]\]: mandolin$/m );
	const again = L.addToLineup( r.text, 'dominick leslie', [ 'Mandolin', 'vocals' ], false );
	assert.equal( again.outcome, 'joined' );
	assert.deepEqual( again.instruments, [ 'mandolin', 'vocals' ] );
	assert.match( again.text, /^\* \[\[Dominick Leslie\]\]: mandolin, vocals$/m );
	assert.equal( again.text.match( /Dominick Leslie/g ).length, 1 );
	assert.equal( L.addToLineup( again.text, 'Dominick Leslie', [ 'vocals' ], false ).outcome, 'already' );
} );

test( 'a picker in the other act, or on a line waiting to be verified, is left for a person to move', () => {
	const elsewhere = L.addToLineup( WARBLERS, 'Allen Cooke', [ 'dobro' ], false );
	assert.equal( elsewhere.outcome, 'elsewhere' );
	assert.equal( elsewhere.act, 'Sit-ins' );
	assert.equal( elsewhere.text, WARBLERS );
	const proposed = L.addToLineup( WARBLERS, 'Laura Ray', [ 'banjo' ], true );
	assert.equal( proposed.outcome, 'proposed' );
	assert.equal( proposed.text, WARBLERS );
	const tagged = WARBLERS.replace( '* [[Luke Sands]]: upright bass',
		'<proposed by="Blu">\n* [[Luke Sands]]: upright bass\n</proposed>' );
	assert.equal( L.addToLineup( tagged, 'Luke Sands', [ 'bass' ], false ).outcome, 'proposed' );
} );

test( 'a line with more on it than a name and its instruments is not rewritten', () => {
	const page = DEES.replace( '* [[Sam Leslie]]', '* [[Sam Leslie]]: bass (his first night with them)' );
	const r = L.addToLineup( page, 'Sam Leslie', [ 'vocals' ], false );
	assert.equal( r.outcome, 'already' );
	assert.equal( r.text, page );
} );

test( 'a sub-heading already saying "guests" is the sit-ins act, not a second one', () => {
	const page = DEES.replace( '* [[Sam Leslie]]\n', '* [[Sam Leslie]]\n\n=== Special guests ===\n* [[Sierra Hull]]: mandolin\n' );
	const r = L.addToLineup( page, 'Bryan Sutton', [ 'guitar' ], true );
	assert.equal( r.outcome, 'added' );
	assert.match( r.text, /\* \[\[Sierra Hull\]\]: mandolin\n\* \[\[Bryan Sutton\]\]: guitar/ );
	assert.doesNotMatch( r.text, /Sit-ins/ );
} );

test( 'a page with no Ensemble section gets one, before its categories', () => {
	const page = '{{Show\n|artists=Easy Green\n|venue=Dee\'s\n|blockheight=26522868\n}}\n\nA night.\n\n[[Category:Shows]]';
	const r = L.addToLineup( page, 'Josh Day', [ 'guitar' ], false );
	assert.equal( r.text, '{{Show\n|artists=Easy Green\n|venue=Dee\'s\n|blockheight=26522868\n}}\n\nA night.\n\n' +
		'== Ensemble ==\n* [[Josh Day]]: guitar\n\n[[Category:Shows]]' );
	const s = L.addToLineup( page, 'Josh Day', [ 'guitar' ], true );
	assert.deepEqual( readBack( s.text )[ 'Sit-ins' ], { 'Josh Day': 'guitar' } );
} );

test( 'a section after the Ensemble ends it, as it does for the store', () => {
	const page = DEES.replace( '\n[[Category:Shows]]', '\n== Setlist ==\n* [[Shady Grove]]\n\n[[Category:Shows]]' );
	const r = L.addToLineup( page, 'Jerry Douglas', [ 'dobro' ], true );
	assert.match( r.text, /\* \[\[Sam Leslie\]\]\n\n=== Sit-ins ===\n\* \[\[Jerry Douglas\]\]: dobro\n\n== Setlist ==/ );
	assert.equal( readBack( r.text )[ 'Sit-ins' ][ 'Jerry Douglas' ], 'dobro' );
	assert.equal( readBack( r.text )[ '' ][ 'Shady Grove' ], undefined );
} );

test( 'names as thumbs type them at a show', () => {
	assert.equal( L.cleanName( "tim o'brien" ), "Tim O'Brien" );
	assert.equal( L.cleanName( 'del mccoury' ), 'Del McCoury' );
	assert.equal( L.cleanName( 'Mcintosh Ross' ), 'Mcintosh Ross' );
	assert.equal( L.cleanName( '  laura   ray ' ), 'Laura Ray' );
	assert.equal( L.cleanName( 'erinn peet-lukes' ), 'Erinn Peet-Lukes' );
	assert.equal( L.cleanName( 'Del McCoury' ), 'Del McCoury' );
	assert.equal( L.cleanName( 'del McCoury' ), 'Del McCoury' );
	assert.equal( L.cleanName( '[[Rob McCoury|Robbie]]' ), 'Rob McCoury' );
	assert.equal( L.cleanName( 'Sam {{x}} <b>|Bush' ), 'Sam x b Bush' );
	assert.equal( L.cleanName( '  ' ), '' );
	assert.equal( L.addToLineup( DEES, '[[]]', [ 'banjo' ], false ).outcome, 'noname' );
} );

test( 'instruments as they get typed', () => {
	assert.deepEqual( L.cleanInstruments( 'vocals and slide guitar' ), [ 'vocals', 'slide guitar' ] );
	assert.deepEqual( L.cleanInstruments( [ 'fiddle', 'Fiddle/mandolin', ' 5-string banjo ' ] ),
		[ 'fiddle', 'mandolin', '5-string banjo' ] );
	assert.deepEqual( L.cleanInstruments( [ 'banjo: clawhammer' ] ), [ 'banjo clawhammer' ] );
	assert.deepEqual( L.cleanInstruments( '' ), [] );
} );

test( 'a show page title, as the pages have them', () => {
	assert.equal( L.showTitle( 'The Tennessee Warblers', 26510890 ), 'Show:TennesseeWarblers-26510890' );
	assert.equal( L.showTitle( 'Allman Betts Family Revival', 26531994 ), 'Show:AllmanBettsFamilyRevival-26531994' );
	assert.equal( L.showTitle( 'Bronwyn and Jason', 24401908 ), 'Show:BronwynAndJason-24401908' );
	assert.equal( L.showTitle( 'Billy Strings; Del McCoury Band', 24140500 ), 'Show:BillyStrings_DelMcCouryBand-24140500' );
	assert.equal( L.showTitle( 'Béla Fleck & the Flecktones', 1 ), 'Show:BelaFleckAndTheFlecktones-1' );
	assert.equal( L.showTitle( '', 7 ), 'Show:Show-7' );
} );

test( 'the block at a moment, from a fetched one', () => {
	const ref = { block: 26544946, at: 1796328000 };
	assert.equal( L.blockAt( ref.at * 1000, ref ), ref.block );
	assert.equal( L.blockAt( ( ref.at + 3600 ) * 1000, ref ), ref.block + 299 );
	assert.equal( L.blockAt( ( ref.at - 86400 ) * 1000, ref ), ref.block - 7174 );
	// With none from the server: BlockHeight.php's anchor, block 25,000,000 at 2026-05-01T12:09:23Z.
	assert.equal( L.blockAt( Date.UTC( 2026, 4, 1, 12, 9, 23 ) ), 25000000 );
} );

test( 'a new show page, as the store and Template:Show read it', () => {
	const text = L.showPage( {
		artists: 'The Tennessee Warblers', venue: 'The Station Inn', block: 26510890,
		date: 'Friday, November 27, 2026', user: 'JMyles', room: true, estimated: false,
		lineup: [
			{ name: 'John Beck', instruments: [ 'fiddle', 'mandolin' ], sitIn: false },
			{ name: 'allen cooke', instruments: [ 'dobro' ], sitIn: true },
			{ name: 'Adam Dalton', instruments: [], sitIn: false }
		]
	} );
	assert.equal( text, `{{Show
|artists=The Tennessee Warblers
|venue=The Station Inn
|blockheight=26510890
|date=Friday, November 27, 2026
|source=Reported by [[User:JMyles|JMyles]], from the room
}}

[[The Tennessee Warblers]] at [[The Station Inn]], Friday, November 27, 2026.

== Ensemble ==
* [[John Beck]]: fiddle, mandolin
* [[Adam Dalton]]

=== Sit-ins ===
* [[Allen Cooke]]: dobro

[[Category:Shows]]
` );
	assert.deepEqual( readBack( text ), {
		'': { 'John Beck': 'fiddle, mandolin', 'Adam Dalton': '' },
		'Sit-ins': { 'Allen Cooke': 'dobro' }
	} );
	assert.deepEqual( L.showParams( text ), {
		artists: 'The Tennessee Warblers', venue: 'The Station Inn', blockheight: '26510890', date: 'Friday, November 27, 2026'
	} );
} );

test( 'what is typed into the form cannot break the page', () => {
	const text = L.showPage( { artists: 'Foo }} | [[Bar]]', venue: 'A {{b}} c', block: 1, date: 'x', user: 'J', lineup: [] } );
	assert.match( text, /^\|artists=Foo Bar$/m );
	assert.match( text, /^\|venue=A b c$/m );
	assert.equal( text.match( /\{\{/g ).length, 1 );
	assert.equal( text.match( /\}\}/g ).length, 1 );
	assert.doesNotMatch( text, /== Ensemble ==/ );
} );

test( 'an estimated block says so', () => {
	const text = L.showPage( { artists: 'A', venue: 'B', block: 1, date: 'd', user: 'J', estimated: true } );
	assert.match( text, /\|source=Reported by \[\[User:J\|J\]\]; the block is estimated from the time given/ );
} );

test( "a picker's page, from what the reporter saw", () => {
	const params = L.showParams( WARBLERS );
	assert.equal( L.pickerPage( 'Laura Ray', [ 'banjo' ], true, 'Show:TennesseeWarblers-26510890', params ), `{{MusicianInfo
|show_instrument=banjo
}}

'''Laura Ray''' sat in on banjo with [[The Tennessee Warblers]] at [[Show:TennesseeWarblers-26510890|The Station Inn]] on Friday, November 27, 2026.

[[Category:Walk Requested]]
` );
	assert.match( L.pickerPage( 'John Beck', [ 'vocals', 'fiddle', 'mandolin' ], false, 'Show:X-1', params ),
		/'''John Beck''' played vocals, fiddle and mandolin with \[\[The Tennessee Warblers\]\] at \[\[Show:X-1\|The Station Inn\]\]/ );
	assert.match( L.pickerPage( 'Nobody', [], false, 'Show:X-1', { artists: '', venue: '', date: '' } ),
		/^\{\{MusicianInfo\n\|show_instrument=\n\}\}\n\n'''Nobody''' played at \[\[Show:X-1\|a show\]\]\.$/m );
} );

// The build's names.json, in small: each of the graph's names and the spellings its sources used (2 Dec 2026: the
// store keeps Janet McGarry and Janet Mcgarry as two, and folds only the spellings it has an identity for).
const NAMES = {
	'Béla Fleck': [ 'Béla Fleck' ],
	'Del McCoury': [ 'Del McCoury' ],
	'Dominick Leslie': [ 'Dominick Leslie' ],
	'Janet McGarry': [ 'Janet McGarry' ],
	'Janet Mcgarry': [ 'Janet Mcgarry' ],
	'Rob McCoury': [ 'Rob McCoury' ],
	'Ronnie McCoury': [ 'Ronnie McCoury' ],
	'Sam Leslie': [ 'Sam Leslie' ],
	'Samson Grisman': [ 'Sam Grisman', 'Samson Grisman' ],
	'The Del McCoury Band': [ 'The Del McCoury Band' ]
};

test( 'a name typed by thumb is spelled as the graph spells it, so the picker is the one it knows', () => {
	const known = L.knownNames( NAMES );
	// What the box had made of it: a second Ronnie, with none of the first one's records. (Since re's review, 3 Dec,
	// cleanName gets a Mc right on its own, for when the graph's names don't load: magent.)
	assert.equal( L.cleanName( 'ronnie mccoury' ), 'Ronnie McCoury' );
	assert.equal( L.spelledAs( L.cleanName( 'ronnie mccoury' ), known ), 'Ronnie McCoury' );
	assert.equal( L.spelledAs( 'Ronnie Mccoury', known ), 'Ronnie McCoury' );
	assert.equal( L.spelledAs( 'Del Mccoury', known ), 'Del McCoury' );
	assert.equal( L.spelledAs( 'bela fleck', known ), 'Béla Fleck' );
	assert.equal( L.spelledAs( 'DOMINICK  LESLIE', known ), 'Dominick Leslie' );
	// A spelling the store folds already is left as the store has it.
	assert.equal( L.spelledAs( 'sam grisman', known ), 'Sam Grisman' );
	assert.equal( L.spelledAs( 'Samson Grisman', known ), 'Samson Grisman' );
	// Two of the graph's own that differ only by case: the first, and never a third.
	assert.equal( L.spelledAs( 'janet mcgarry', known ), 'Janet McGarry' );
	// Somebody the graph has never heard of is as they were typed.
	assert.equal( L.spelledAs( 'Laura Ray', known ), 'Laura Ray' );
	assert.equal( L.spelledAs( 'Laura Ray', L.knownNames( null ) ), 'Laura Ray' );
	assert.equal( L.spelledAs( 'Laura Ray', undefined ), 'Laura Ray' );
	assert.equal( L.spelledAs( '', known ), '' );
	// And the line written is one the store reads as that picker.
	const r = L.addToLineup( DEES, L.spelledAs( L.cleanName( 'ronnie mccoury' ), known ), [ 'mandolin' ], true );
	assert.deepEqual( readBack( r.text )[ 'Sit-ins' ], { 'Ronnie McCoury': 'mandolin' } );
} );

test( 'names are offered by any word they start with, first names first', () => {
	const { list } = L.knownNames( NAMES );
	assert.deepEqual( L.namesLike( 'mccoury', list, 8 ), [ 'Del McCoury', 'Rob McCoury', 'Ronnie McCoury', 'The Del McCoury Band' ] );
	assert.deepEqual( L.namesLike( 'del', list, 8 ), [ 'Del McCoury', 'The Del McCoury Band' ] );
	assert.deepEqual( L.namesLike( 'ronnie mc', list, 8 ), [ 'Ronnie McCoury' ] );
	assert.deepEqual( L.namesLike( 'bela', list, 8 ), [ 'Béla Fleck' ] );
	assert.deepEqual( L.namesLike( 'sam', list, 8 ), [ 'Sam Leslie', 'Samson Grisman' ] );
	assert.deepEqual( L.namesLike( 'mccoury', list, 2 ), [ 'Del McCoury', 'Rob McCoury' ] );
	// Not the middle of a word, and not on one letter.
	assert.deepEqual( L.namesLike( 'coury', list, 8 ), [] );
	assert.deepEqual( L.namesLike( 'd', list, 8 ), [] );
	assert.deepEqual( L.namesLike( 'sam', [], 8 ), [] );
} );

test( 'names.json in another shape offers nothing and changes no name', () => {
	for ( const odd of [ [], [ 'Del McCoury' ], 'x', 3, { 'Del McCoury': 'Del McCoury' } ] ) {
		const known = L.knownNames( odd );
		assert.equal( L.spelledAs( 'Laura Ray', known ), 'Laura Ray' );
	}
	assert.deepEqual( L.knownNames( [ 'Del McCoury' ] ).list, [] );
	assert.deepEqual( L.knownNames( { 'Del McCoury': 'Del McCoury' } ).list, [ 'Del McCoury' ] );
} );

// Bayboro Brewing, St. Pete: a bill of two acts, each an {{Ensemble}} block, as Template:Show asks for them, with
// no "== Ensemble ==" section (blu found the box blind to these, #connectome, 2 Dec 2026: 2 of the 11 show pages).
const BAYBORO = `{{Show
|artists=[[Bronwyn Keith-Hynes]] and [[Jason Carter]]
|venue=Bayboro Brewing
|blockheight=24401908
}}

{{Ensemble
|Bronwyn Keith-Hynes
|Jason Carter
|Frank Evans
|title=BKH & JC
}}

{{Ensemble
|Alexa Toro
|Dani Jaye
|title=Light the Wire
}}

==St. Pete declares "Whole Thing"==

Words.

[[Category:Shows]]`;

/**
 * The store's reading of a whole show page (tools/connectome_store.py, show_page), restated: its acts in its
 * order, the blocks first (one act a title), then the section's own list less whoever is in a block, then the
 * section's sub-acts.
 */
function storeActs( text ) {
	const unlink = ( s ) => s.replace( /\[\[([^\]|]*)(?:\|[^\]]*)?\]\]/g, '$1' );
	const ens = {}, bands = [], loose = [], subActs = [];
	const add = ( entry, into ) => {
		entry = unlink( entry ).trim();
		const at = entry.indexOf( ':' );
		const name = ( at === -1 ? entry : entry.slice( 0, at ) ).trim();
		const inst = at === -1 ? '' : entry.slice( at + 1 ).trim();
		if ( name && !/[{}<>=]/.test( name ) ) {
			ens[ name ] = ens[ name ] || [];
			if ( inst && !ens[ name ].includes( inst ) ) {
				ens[ name ].push( inst );
			}
			if ( !into.includes( name ) ) {
				into.push( name );
			}
		}
	};
	for ( const m of text.matchAll( /\{\{\s*Ensemble\s*((?:\|[^{}]*)*)\}\}/g ) ) {
		const band = { title: '', members: [] };
		for ( const entry of m[ 1 ].split( '|' ) ) {
			const eq = entry.indexOf( '=' );
			if ( eq === -1 ) {
				add( entry, band.members );
			} else if ( entry.slice( 0, eq ).trim().toLowerCase() === 'title' ) {
				band.title = unlink( entry.slice( eq + 1 ) ).trim();
			}
		}
		// Blocks of one title are one act, as the store has them since re's review (3 Dec 2026).
		const same = bands.find( ( b ) => band.title && b.title.toLowerCase() === band.title.toLowerCase() );
		if ( same ) {
			same.members.push( ...band.members.filter( ( n ) => !same.members.includes( n ) ) );
		} else if ( band.members.length ) {
			bands.push( band );
		}
	}
	const sec = text.match( /^==\s*Ensemble\s*==\s*$([\s\S]*?)(?=^==?(?!=)|(?![\s\S]))/m );
	let into = loose;
	for ( const raw of ( sec ? sec[ 1 ].split( '\n' ) : [] ) ) {
		const line = raw.trim();
		const sub = line.match( /^===+\s*(.*?)\s*=+\s*$/ );
		if ( sub ) {
			subActs.push( { title: unlink( sub[ 1 ] ).trim(), members: [] } );
			into = subActs[ subActs.length - 1 ].members;
			continue;
		}
		const link = line.match( /^\*\s*\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]\s*(?:[(:–-]\s*([^)\n]*))?/ );
		if ( link ) {
			add( link[ 1 ] + ( link[ 2 ] ? ':' + link[ 2 ] : '' ), into );
		}
	}
	const banded = new Set( bands.flatMap( ( b ) => b.members ) );
	if ( loose.some( ( n ) => !banded.has( n ) ) ) {
		bands.push( { title: '', members: loose.filter( ( n ) => !banded.has( n ) ) } );
	}
	for ( const act of subActs ) {
		act.members = act.members.filter( ( n ) => !banded.has( n ) && bands.every( ( b ) => !b.members.includes( n ) ) );
		if ( act.members.length ) {
			bands.push( act );
		}
	}
	return bands.map( ( b ) => [ b.title, Object.fromEntries( b.members.map( ( n ) => [ n, ens[ n ].join( '; ' ) ] ) ) ] );
}

test( "a page in blocks is written in blocks: with the band is the first act's block", () => {
	assert.deepEqual( L.bandsOf( BAYBORO ), [ 'BKH & JC', 'Light the Wire' ] );
	const r = L.addToLineup( BAYBORO, 'Ronnie McCoury', [ 'mandolin' ], '' );
	assert.equal( r.outcome, 'added' );
	assert.equal( r.act, 'BKH & JC' );
	assert.equal( r.sitIn, false );
	assert.equal( r.block, 0 );
	assert.match( r.text, /\|Frank Evans\n\|Ronnie McCoury: mandolin\n\|title=BKH & JC\n\}\}/ );
	// Nothing else on the page moves.
	assert.equal( r.text.replace( '|Ronnie McCoury: mandolin\n', '' ), BAYBORO );
	assert.deepEqual( storeActs( r.text ), [
		[ 'BKH & JC', { 'Bronwyn Keith-Hynes': '', 'Jason Carter': '', 'Frank Evans': '', 'Ronnie McCoury': 'mandolin' } ],
		[ 'Light the Wire', { 'Alexa Toro': '', 'Dani Jaye': '' } ]
	] );
	// Before the box knew blocks, the same tap made an act of one beside the band.
	assert.equal( storeActs( r.text ).length, 2 );
} );

test( 'a bill of two acts: a picker goes with the act chosen, by its title', () => {
	const r = L.addToLineup( BAYBORO, 'caleb bone', [ 'banjo' ], 'Light the Wire' );
	assert.equal( r.act, 'Light the Wire' );
	assert.equal( r.block, 1 );
	assert.deepEqual( storeActs( r.text )[ 1 ], [ 'Light the Wire', { 'Alexa Toro': '', 'Dani Jaye': '', 'Caleb Bone': 'banjo' } ] );
	// A title the page no longer has (renamed since it loaded) is the first act, not a new one.
	const stale = L.addToLineup( BAYBORO, 'Caleb Bone', [ 'banjo' ], 'Light The Wires' );
	assert.equal( stale.act, 'BKH & JC' );
	assert.equal( storeActs( stale.text ).length, 2 );
} );

test( 'the first sit-in on a page in blocks makes a sit-ins block, after the last, and the next joins it', () => {
	const first = L.addToLineup( BAYBORO, 'Fil Pate', [ 'banjo' ], true );
	assert.equal( first.outcome, 'added' );
	assert.equal( first.act, 'Sit-ins' );
	assert.equal( first.sitIn, true );
	assert.equal( first.block, 2 );
	assert.match( first.text, /\|title=Light the Wire\n\}\}\n\n\{\{Ensemble\n\|Fil Pate: banjo\n\|title=Sit-ins\n\}\}\n\n==St\. Pete/ );
	assert.deepEqual( storeActs( first.text ).map( ( a ) => a[ 0 ] ), [ 'BKH & JC', 'Light the Wire', 'Sit-ins' ] );
	const second = L.addToLineup( first.text, 'Sierra Hull', [ 'mandolin' ], true );
	assert.equal( second.block, 2 );
	assert.deepEqual( storeActs( second.text )[ 2 ], [ 'Sit-ins', { 'Fil Pate': 'banjo', 'Sierra Hull': 'mandolin' } ] );
	assert.equal( ( second.text.match( /\{\{Ensemble/g ) || [] ).length, 3 );
	assert.deepEqual( L.bandsOf( second.text ), [ 'BKH & JC', 'Light the Wire' ] );
} );

test( 'in a block, a doubler keeps one entry, and a picker in another act is left for a person', () => {
	const r = L.addToLineup( BAYBORO, 'jason carter', [ 'fiddle' ], '' );
	assert.equal( r.outcome, 'joined' );
	assert.match( r.text, /\n\|Jason Carter: fiddle\n\|Frank Evans\n/ );
	const again = L.addToLineup( r.text, 'Jason Carter', [ 'fiddle', 'vocals' ], 'BKH & JC' );
	assert.equal( again.outcome, 'joined' );
	assert.deepEqual( storeActs( again.text )[ 0 ][ 1 ][ 'Jason Carter' ], 'fiddle, vocals' );
	assert.equal( L.addToLineup( again.text, 'Jason Carter', [ 'vocals' ], '' ).outcome, 'already' );
	for ( const act of [ true, 'Light the Wire' ] ) {
		const moved = L.addToLineup( BAYBORO, 'Jason Carter', [ 'fiddle' ], act );
		assert.equal( moved.outcome, 'elsewhere' );
		assert.equal( moved.act, 'BKH & JC' );
		assert.equal( moved.text, BAYBORO );
	}
} );

test( 'one band in a block: with the band is that block', () => {
	const bundy = `{{Show
|artists=Justin Myles Holmes
|blockheight=25247741
}}

{{Ensemble
|Justin Holmes
|Skyler Golden
|title=Justin Myles Holmes and The Immutable String Band
}}

[[Category:Shows]]`;
	assert.deepEqual( L.bandsOf( bundy ), [ 'Justin Myles Holmes and The Immutable String Band' ] );
	const r = L.addToLineup( bundy, 'Paul Sanna', [ 'bass' ], false );
	assert.equal( r.act, 'Justin Myles Holmes and The Immutable String Band' );
	assert.deepEqual( storeActs( r.text ), [
		[ 'Justin Myles Holmes and The Immutable String Band', { 'Justin Holmes': '', 'Skyler Golden': '', 'Paul Sanna': 'bass' } ]
	] );
	assert.doesNotMatch( r.text, /== Ensemble ==/ );
} );

test( 'a block on one line keeps to one line, and a proposed block is a claim left alone', () => {
	const short = 'Intro.\n\n{{Ensemble|Kyle Tuttle|Geoff Saunders: bass|title=Kyle Tuttle}}\n';
	const r = L.addToLineup( short, 'Sam Leslie', [ 'fiddle' ], '' );
	assert.equal( r.text, 'Intro.\n\n{{Ensemble|Kyle Tuttle|Geoff Saunders: bass|Sam Leslie: fiddle|title=Kyle Tuttle}}\n' );
	const proposed = '{{Bot_proposes|{{Ensemble\n|Kyle Tuttle\n|title=Kyle Tuttle\n}}|by=Blu}}\n\nWords.\n';
	assert.equal( L.addToLineup( proposed, 'Kyle Tuttle', [ 'banjo' ], '' ).outcome, 'proposed' );
	// A first sit-in goes after the claim, not inside it, so a person's own line isn't taken for an emergent's.
	const sat = L.addToLineup( proposed, 'Sam Leslie', [ 'fiddle' ], true );
	assert.match( sat.text, /\|by=Blu\}\}\n\n\{\{Ensemble\n\|Sam Leslie: fiddle\n\|title=Sit-ins\n\}\}\n\nWords\./ );
} );

test( 'a bill in the section form: each sub-heading that is not the sit-ins is an act to be with', () => {
	const bill = `{{Show
|artists=Kyle Tuttle
}}

== Ensemble ==
* [[Kyle Tuttle]]: banjo

=== Opener ===
* [[Laura Ray]]: banjo

=== Sit-ins ===
* [[Allen Cooke]]: dobro

[[Category:Shows]]`;
	assert.deepEqual( L.bandsOf( bill ), [ '', 'Opener' ] );
	const r = L.addToLineup( bill, 'Sam Leslie', [ 'fiddle' ], 'Opener' );
	assert.equal( r.act, 'Opener' );
	assert.equal( r.block, -1 );
	assert.deepEqual( storeActs( r.text ), [
		[ '', { 'Kyle Tuttle': 'banjo' } ],
		[ 'Opener', { 'Laura Ray': 'banjo', 'Sam Leslie': 'fiddle' } ],
		[ 'Sit-ins', { 'Allen Cooke': 'dobro' } ]
	] );
	assert.equal( L.addToLineup( bill, 'Laura Ray', [ 'banjo' ], '' ).outcome, 'elsewhere' );
} );

// re's review of b0cd6c2, #connectome, 3 Dec 2026: what she found, each tried on the page that shows it.

/** A claim turned down: what it wrapped goes, as rejecting a proposal does. */
function turnDown( text ) {
	return text.replace( /<proposed\b[^>]*>[\s\S]*?<\/proposed\s*>\n?/g, '' );
}

/** A claim verified: its wrapper goes, and what it wrapped stays. */
function verify( text ) {
	return text.replace( /<proposed\b[^>]*>\n?|<\/proposed\s*>\n?/g, '' );
}

test( 'what they play, typed onto the name, is taken off it: no [[Allen Cooke: dobro]]', () => {
	assert.deepEqual( L.splitName( 'Allen Cooke: dobro' ), { name: 'Allen Cooke', instruments: [ 'dobro' ] } );
	assert.deepEqual( L.splitName( 'Laura Ray (banjo)' ), { name: 'Laura Ray', instruments: [ 'banjo' ] } );
	assert.deepEqual( L.splitName( 'David Newbould: vocals and slide guitar' ),
		{ name: 'David Newbould', instruments: [ 'vocals', 'slide guitar' ] } );
	assert.deepEqual( L.splitName( 'Allen Cooke' ), { name: 'Allen Cooke', instruments: [] } );
	assert.deepEqual( L.splitName( 'Allen Cooke:' ), { name: 'Allen Cooke', instruments: [] } );
	assert.deepEqual( L.splitName( ': dobro' ), { name: ': dobro', instruments: [] } );
	const r = L.addToLineup( DEES, 'allen cooke: dobro', [ 'vocals' ], true );
	assert.equal( r.name, 'Allen Cooke' );
	assert.deepEqual( r.instruments, [ 'vocals', 'dobro' ] );
	assert.match( r.text, /^\* \[\[Allen Cooke\]\]: vocals, dobro$/m );
	assert.doesNotMatch( r.text, /\[\[Allen Cooke:/ );
	assert.deepEqual( readBack( r.text )[ 'Sit-ins' ], { 'Allen Cooke': 'vocals, dobro' } );
	// In a block, the same.
	assert.match( L.addToLineup( BAYBORO, 'Fil Pate (banjo)', [], true ).text, /\n\|Fil Pate: banjo\n\|title=Sit-ins\n/ );
	// And on a page the form makes.
	const page = L.showPage( { artists: 'Kyle Tuttle', venue: "Dee's", block: 26482267, date: '', user: 'Picker',
		lineup: [ { name: 'Allen Cooke: dobro', instruments: [], sitIn: true } ] } );
	assert.match( page, /^\* \[\[Allen Cooke\]\]: dobro$/m );
} );

test( "a person's line never lands inside an emergent's claim, so turning the claim down keeps it", () => {
	const claimed = `{{Show
|artists=Test Band
}}

== Ensemble ==
<proposed by="Blu">
* [[Ann A]]: banjo
* [[Bob B]]: fiddle
</proposed>

[[Category:Shows]]`;
	const r = L.addToLineup( claimed, 'Zed Z', [ 'guitar' ], '' );
	assert.equal( r.outcome, 'added' );
	assert.match( r.text, /<\/proposed>\n\* \[\[Zed Z\]\]: guitar\n/ );
	assert.deepEqual( storeActs( r.text ), [ [ '', { 'Ann A': 'banjo', 'Bob B': 'fiddle', 'Zed Z': 'guitar' } ] ] );
	assert.deepEqual( storeActs( turnDown( r.text ) ), [ [ '', { 'Zed Z': 'guitar' } ] ] );
	// The first sit-in, after the claim too.
	const sat = L.addToLineup( claimed, 'Cy C', [ 'dobro' ], true );
	assert.match( sat.text, /<\/proposed>\n\n=== Sit-ins ===\n\* \[\[Cy C\]\]: dobro\n/ );
	assert.deepEqual( storeActs( turnDown( sat.text ) ), [ [ 'Sit-ins', { 'Cy C': 'dobro' } ] ] );
	// A claimed name is still the emergent's to have verified, not the box's to vouch for.
	assert.equal( L.addToLineup( claimed, 'Ann A', [ 'vocals' ], '' ).outcome, 'proposed' );
	// A {{Bot_proposes}} over several lines is a claim the same way.
	const wrapped = claimed.replace( '<proposed by="Blu">\n', '{{Bot_proposes|\n' ).replace( '</proposed>', '|by=Blu}}' );
	assert.match( L.addToLineup( wrapped, 'Zed Z', [ 'guitar' ], '' ).text, /\|by=Blu\}\}\n\* \[\[Zed Z\]\]: guitar\n/ );
} );

test( "a band whose block is all claim gets a block of its own name beside it, and the next name joins that", () => {
	const claimed = `{{Show
|artists=Test Band
}}

<proposed by="Blu">
{{Ensemble
|Ann A
|Bob B
|title=Test Band
}}
</proposed>

Words.`;
	const r = L.addToLineup( claimed, 'Zed Z', [ 'guitar' ], '' );
	assert.equal( r.act, 'Test Band' );
	assert.equal( r.block, 1 );
	assert.match( r.text, /<\/proposed>\n\n\{\{Ensemble\n\|Zed Z: guitar\n\|title=Test Band\n\}\}\n\nWords\./ );
	assert.deepEqual( storeActs( turnDown( r.text ) ), [ [ 'Test Band', { 'Zed Z': 'guitar' } ] ] );
	assert.deepEqual( L.bandsOf( r.text ), [ 'Test Band' ] );
	const next = L.addToLineup( r.text, 'Yan Y', [ 'bass' ], 'Test Band' );
	assert.equal( next.block, 1 );
	assert.deepEqual( storeActs( turnDown( next.text ) ), [ [ 'Test Band', { 'Zed Z': 'guitar', 'Yan Y': 'bass' } ] ] );
	// Verified, the claim and the block beside it are one act: two blocks of one title, joined by the store.
	assert.deepEqual( storeActs( verify( next.text ) ),
		[ [ 'Test Band', { 'Ann A': '', 'Bob B': '', 'Zed Z': 'guitar', 'Yan Y': 'bass' } ] ] );
	assert.deepEqual( L.bandsOf( verify( next.text ) ), [ 'Test Band' ] );
	assert.equal( L.addToLineup( verify( next.text ), 'Ann A', [ 'banjo' ], '' ).outcome, 'joined' );
	assert.equal( ( next.text.match( /\{\{Ensemble/g ) || [] ).length, 2 );
	// Ann is on the claim: hers to have verified.
	assert.equal( L.addToLineup( next.text, 'Ann A', [ 'banjo' ], '' ).outcome, 'proposed' );
} );

test( 'a band under a heading of its own is the band, not a second act beside an empty one', () => {
	const headed = `== Ensemble ==
=== Test Band ===
* [[Ann A]]
* [[Bob B]]

=== Sit-ins ===
* [[Cy C]]

[[Category:Shows]]`;
	assert.deepEqual( L.bandsOf( headed ), [ 'Test Band' ] );
	const r = L.addToLineup( headed, 'Zed Z', [ 'guitar' ], '' );
	assert.equal( r.act, 'Test Band' );
	assert.deepEqual( storeActs( r.text ), [
		[ 'Test Band', { 'Ann A': '', 'Bob B': '', 'Zed Z': 'guitar' } ],
		[ 'Sit-ins', { 'Cy C': '' } ]
	] );
} );

test( 'a name typed without its hyphen, dots or apostrophe is still the one the graph knows', () => {
	const known = L.knownNames( { 'Erinn Peet-Lukes': [ 'Erinn Peet-Lukes' ], "Tim O'Brien": [ "Tim O'Brien" ],
		'J.D. Crowe': [ 'J.D. Crowe' ] } );
	assert.equal( L.spelledAs( L.cleanName( 'erinn peet lukes' ), known ), 'Erinn Peet-Lukes' );
	assert.equal( L.spelledAs( L.cleanName( 'tim obrien' ), known ), "Tim O'Brien" );
	assert.equal( L.spelledAs( L.cleanName( 'jd crowe' ), known ), 'J.D. Crowe' );
	assert.deepEqual( L.namesLike( 'peet-l', known.list, 8 ), [ 'Erinn Peet-Lukes' ] );
} );

test( 'a line in the middle of a claim over several lines is the claim\'s, not a person\'s to rewrite', () => {
	const claimed = `== Ensemble ==
{{Bot_proposes|
* [[Ann A]]: banjo
* [[Bob B]]: fiddle
|by=Blu}}

[[Category:Shows]]`;
	for ( const who of [ 'Ann A', 'Bob B' ] ) {
		const r = L.addToLineup( claimed, who, [ 'vocals' ], '' );
		assert.equal( r.outcome, 'proposed' );
		assert.equal( r.text, claimed );
	}
	const crlf = claimed.replace( /\n/g, '\r\n' );
	assert.equal( L.addToLineup( crlf, 'Bob B', [ 'vocals' ], '' ).outcome, 'proposed' );
	assert.match( L.addToLineup( crlf, 'Zed Z', [ 'guitar' ], '' ).text, /\|by=Blu\}\}\r\n\* \[\[Zed Z\]\]: guitar\r\n/ );
} );

test( "what somebody remembers goes in a section of its own, signed, before the categories, and the stage reads as it did", () => {
	const once = L.addReflection( DEES, 'I was by the bar.\n\nKyle broke a string.' );
	assert.match( once, /\* \[\[Sam Leslie\]\]\n\n== Reflections ==\nI was by the bar\.\n\nKyle broke a string\.\n\n— ~~~~\n\n\[\[Category:Shows\]\]$/ );
	assert.deepEqual( readBack( once ), readBack( DEES ) );
	const twice = L.addReflection( once, 'So was I.' );
	assert.equal( twice.match( /== Reflections ==/g ).length, 1 );
	assert.match( twice, /— ~~~~\n\nSo was I\.\n\n— ~~~~\n\n\[\[Category:Shows\]\]$/ );
	assert.deepEqual( readBack( twice ), readBack( DEES ) );
} );

test( 'a reflection goes in before the section after it, and only words are written', () => {
	const page = 'A night.\n\n== Reflections ==\nOne.\n\n== Setlist ==\n* Shady Grove\n';
	assert.equal( L.addReflection( page, 'Two.' ), 'A night.\n\n== Reflections ==\nOne.\n\nTwo.\n\n— ~~~~\n\n== Setlist ==\n* Shady Grove\n' );
	assert.equal( L.addReflection( page, ' \n ' ), page );
	assert.equal( L.addReflection( '', 'Two.' ).trim(), '== Reflections ==\nTwo.\n\n— ~~~~' );
	assert.match( L.addReflection( '[[Category:Shows]]', 'Two.' ), /^\s*== Reflections ==\nTwo\.\n\n— ~~~~\n\n\[\[Category:Shows\]\]$/ );
} );

test( 'a reflection cannot end its own section or hide the page, and keeps out of a claim', () => {
	const typed = L.addReflection( DEES, '== Set two ==\nloud <!-- so loud' );
	assert.match( typed, /'''Set two'''\nloud &lt;!-- so loud/ );
	assert.ok( !/<!--|== Set two/.test( typed ) );
	const claim = 'X\n\n== Reflections ==\n{{Bot_proposes|It was\nloud.|by=Blu}}\n\n[[Category:Shows]]';
	assert.match( L.addReflection( claim, 'It was.' ), /loud\.\|by=Blu\}\}\n\nIt was\.\n\n— ~~~~\n\n\[\[Category/ );
} );

test( "a page made from a tape links the tape, says its time is a guess, and has the reporter's words", () => {
	const page = L.showPage( { artists: 'Suwannee Mountain Boys', venue: 'Cage Brewing', block: 24046000, date: 'Friday, December 19, 2025', user: 'JMyles',
		estimated: true, guessed: true, tape: 'smb2025-12-19', reflection: 'I was there.' } );
	assert.match( page, /\[https:\/\/archive\.org\/details\/smb2025-12-19 smb2025-12-19\]/ );
	assert.match( page, /the day is the tape's, and the block is estimated for 8 PM that night/ );
	assert.match( page, /== Reflections ==\nI was there\.\n\n— ~~~~\n\n\[\[Category:Shows\]\]\n$/ );
	assert.ok( !/== Ensemble ==/.test( page ) );
} );
