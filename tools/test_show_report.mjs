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
	// What the box had made of it: a second Ronnie, with none of the first one's records.
	assert.equal( L.cleanName( 'ronnie mccoury' ), 'Ronnie Mccoury' );
	assert.equal( L.spelledAs( L.cleanName( 'ronnie mccoury' ), known ), 'Ronnie McCoury' );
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
