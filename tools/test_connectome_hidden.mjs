/*
 * Hidden means hidden, in the big graph's stylesheet (assets/connectome/connectome.css).
 *
 *     node --test tools/test_connectome_hidden.mjs
 *
 * Justin, #connectome, 16 Dec 2026, 04:00Z: "the 'x' on the picker box is, at times, broken. When I click it, the
 * graph moves as if the box had disappeared, but it doesn't." The × set the card hidden, and the graph took its room
 * back; but the card was a column, and `#card.column { display: block }` outranks `#card[hidden]`, so it stood there
 * all the same. Any rule like it -- an id and a class, showing the thing -- needs its own [hidden] rule.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const CSS = readFileSync( new URL( '../assets/connectome/connectome.css', import.meta.url ), 'utf8' )
	.replace( /\/\*[\s\S]*?\*\//g, '' );
const RULES = [ ...CSS.matchAll( /([^{}]+)\{([^{}]*)\}/g ) ].map( ( [ , sel, body ] ) => ( { sels: sel.split( ',' ).map( ( s ) => s.trim() ), body } ) );

test( 'an id with a class that shows a thing has a [hidden] rule of its own, so hiding it still hides it', () => {
	const hides = new Set( RULES.filter( ( r ) => /display:\s*none/.test( r.body ) )
		.flatMap( ( r ) => r.sels.filter( ( s ) => s.endsWith( '[hidden]' ) ).map( ( s ) => s.slice( 0, -'[hidden]'.length ) ) ) );
	const shows = RULES.filter( ( r ) => /(?:^|;)\s*display:\s*(?!none)[a-z-]+/.test( r.body ) )
		.flatMap( ( r ) => r.sels.filter( ( s ) => /^#[\w-]+(\.[\w-]+)+$/.test( s ) ) );
	assert.ok( shows.includes( '#card.column' ), 'the column still says how it shows; this test reads the rule it was written for' );
	assert.deepEqual( shows.filter( ( s ) => ! hides.has( s ) ), [] );
} );
