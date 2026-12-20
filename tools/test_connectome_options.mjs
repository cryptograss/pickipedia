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
