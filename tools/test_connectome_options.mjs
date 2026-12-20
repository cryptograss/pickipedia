/*
 * The options' controls have the room they need, in the big graph's stylesheet (assets/connectome/connectome.css).
 *
 *     node --test tools/test_connectome_options.mjs
 *
 * Justin, #connectome, 20 Dec 2026, 05:04Z: "the density slider still doesn't seem to do anything; it's stuck at the
 * left boundary." The options' boxes are 14px square by one rule for every input there, and the density knob is an
 * input too: a slider 14px wide, whose thumb had nowhere to go. A range among the options needs a width of its own.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = ( name ) => readFileSync( new URL( '../assets/connectome/' + name, import.meta.url ), 'utf8' );
const CSS = read( 'connectome.css' ).replace( /\/\*[\s\S]*?\*\//g, '' );
const RULES = [ ...CSS.matchAll( /([^{}]+)\{([^{}]*)\}/g ) ].map( ( [ , sel, body ] ) => ( { sels: sel.split( ',' ).map( ( s ) => s.trim().replace( /\s+/g, ' ' ) ), body } ) );
const px = ( body, prop ) => {
	const m = new RegExp( '(?:^|;)\\s*' + prop + ':\\s*(\\d+(?:\\.\\d+)?)px' ).exec( body );
	return m ? Number( m[ 1 ] ) : null;
};

test( 'a slider among the options has room to slide: every rule that sizes the options\' inputs is answered for a range', () => {
	const opts = /<div id="opts"[\s\S]*?<\/div>/.exec( read( 'index.html' ) )[ 0 ];
	assert.ok( /<input[^>]*type="range"/.test( opts ), 'the density knob is a range among the options; this test reads the rule it was written for' );
	const boxes = RULES.filter( ( r ) => r.sels.includes( '#opts input' ) && px( r.body, 'width' ) !== null );
	const ranges = RULES.filter( ( r ) => r.sels.some( ( s ) => /^#opts input\[ ?type="?range"? ?\]$/.test( s ) ) );
	assert.ok( boxes.length >= 1 && boxes.every( ( r ) => px( r.body, 'width' ) <= 24 ), 'the boxes are still sized as boxes' );
	// one for each: the plain rule, and the one for a narrow frame, which comes later and would win over the first's answer
	assert.ok( ranges.length >= boxes.length, `${ boxes.length } rules size the inputs as boxes, ${ ranges.length } give a range its own width` );
	for ( const r of ranges ) {
		assert.ok( /(?:^|;)\s*width:\s*auto/.test( r.body ), 'a range is as wide as its row leaves it: ' + r.body.trim() );
	}
	assert.ok( ranges.some( ( r ) => ( px( r.body, 'min-width' ) || 0 ) >= 80 ), 'and never narrower than a thumb can travel' );
} );

/*
 * Justin, #connectome, 20 Dec 2026, 05:30Z, of the density knob: "Let's have the default be the middle setting. Even
 * for the most sparse settings, let's show the names of the small peripheral dots if there's room. I don't like wasting
 * space and leaving the viewer to wonder what the dots are. When I go to options -=> picture, for some pickers, even
 * the most sparse setting is still too dense."
 */
const JS = read( 'connectome.js' );

test( 'the density knob comes at its middle, and what the stuck knob left behind is not read', () => {
	const knob = /<label id="dense"[\s\S]*?<\/label>/.exec( read( 'index.html' ) )[ 0 ];
	const at = ( name ) => Number( new RegExp( name + '="(\\d+)"' ).exec( knob )[ 1 ] );
	assert.equal( at( 'value' ), ( at( 'min' ) + at( 'max' ) ) / 2, 'the page draws it at the middle' );
	const comes = /let NAMED_DENSITY = [\s\S]*?\? Number\( said \) : (\d+);/.exec( JS );
	assert.equal( Number( comes[ 1 ] ), at( 'value' ), 'and the view takes the middle where nothing is kept' );
	// its first day it was 14px wide and read 0 at any press, and the browser kept the 0 under this name
	const key = /const DENSE_KEY = '([^']+)', DENSE_WAS = '([^']+)'/.exec( JS );
	assert.ok( key && key[ 2 ] === 'bacon-density' && key[ 1 ] !== key[ 2 ], 'what is kept is kept under a name the stuck knob never wrote' );
	assert.ok( /localStorage\.removeItem\( DENSE_WAS \)/.test( JS ), 'and what it wrote is thrown away' );
	assert.ok( !/remembered\( DENSE_WAS \)/.test( JS ) );
} );

test( 'a bead is named wherever there is room for its name: no screen is left out', () => {
	assert.ok( ( JS.match( /nameBeads\( sc/g ) || [] ).length >= 2, 'a picker\'s view and a band\'s both name their beads' );
	assert.ok( !/coarse \|\| narrow\(\)/.test( JS ), 'neither asks whether the screen is a finger\'s or narrow first' );
	const names = /function nameBeads\([\s\S]*?\n}\n/.exec( JS )[ 0 ];
	assert.ok( /buttonsOver\(\)/.test( names ), 'a name keeps out from under the stage\'s buttons' );
	assert.ok( /K\.beside\(/.test( names ), 'and room is what decides' );
} );

test( 'a picture\'s places go by its frame as its own words measure it', () => {
	const ego = /function egoScene\([\s\S]*?\n}\n/.exec( JS )[ 0 ];
	assert.ok( /const wk = PIC \? Math\.max\( 1, T \) : 1, Ww = W \/ wk, Hw = H \/ wk;/.test( ego ) );
	assert.ok( /const usual = Hw > 560 && Ww > 700 \? 8 : \( Ww > 460 \|\| Hw > 500 \? 6 : 4 \);/.test( ego ), 'the places round the middle' );
	assert.ok( /const deepRoom = !PIC \|\| !!K\.ego\( \{ W: Ww, H: Hw,[^}]*far: true \} \)\.far;/.test( ego ) && /far: deepRoom/.test( ego ), 'and whether a step further is drawn' );
	// on a screen the two are the frame's own, so nothing there changes: 640 by 569 under words 1.7 times a screen's is 376 by 335
	const usual = ( W, H, T ) => { const Ww = W / T, Hw = H / T; return Hw > 560 && Ww > 700 ? 8 : ( Ww > 460 || Hw > 500 ? 6 : 4 ); };
	assert.deepEqual( [ usual( 640, 569, 1.7 ), usual( 800, 711, 1.7 ), usual( 1300, 1155, 1.7 ), usual( 800, 711, 1 ) ], [ 4, 6, 8, 8 ] );
} );

test( 'at the knob\'s sparsest a fork says its stem alone', () => {
	const ego = /function egoScene\([\s\S]*?\n}\n/.exec( JS )[ 0 ];
	assert.ok( /if \( NAMED_DENSITY === 0 \) \{\s*return;\s*\}\s*const run = K_branch\(/.test( ego ), 'a tine says nothing more there' );
} );
