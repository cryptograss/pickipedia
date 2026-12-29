// Which scene is nearest (resources/scenes/nearest.js), with no page and no browser.
// Run from anywhere:  node extensions/PickiPediaContent/tests/check-scenes.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync( new URL( '../resources/scenes/nearest.js', import.meta.url ), 'utf8' );
const module = { exports: {} };
new Function( 'module', source )( module );
const { miles, byDistance, placeOfClock, placeOfConnection } = module.exports;

const scenes = [ { name: 'Asheville', lat: 35.570972, lon: -82.552725 }, { name: 'Nashville', lat: 36.1718, lon: -86.785002 },
	{ name: 'St. Pete', lat: 27.762727, lon: -82.644131 } ];
const first = ( place ) => byDistance( scenes, place )[ 0 ].name;

assert.ok( Math.abs( miles( scenes[ 0 ], scenes[ 1 ] ) - 240 ) < 5, 'Asheville to Nashville is about 240 miles' );
assert.equal( miles( scenes[ 0 ], scenes[ 0 ] ), 0 );
assert.equal( first( { lat: 27.95, lon: -82.46 } ), 'St. Pete', 'from Tampa' );
assert.equal( first( { lat: 33.75, lon: -84.39 } ), 'Asheville', 'from Atlanta' );
assert.equal( first( { lat: 35.15, lon: -90.05 } ), 'Nashville', 'from Memphis' );
assert.ok( miles( { lat: 52, lon: 179.9 }, { lat: 52, lon: -179.9 } ) < 10, 'across the date line is near' );
assert.equal( scenes[ 0 ].miles, undefined, 'the list handed in is left as it was' );

// A zone as Date gives it: minutes west of UTC in January and in July.
const zone = ( january, july ) => placeOfClock( 2026, ( y, month ) => month === 0 ? january : july );
assert.equal( zone( 300, 240 ).lon, -75, 'Eastern, summer time or not' );
assert.equal( first( zone( 300, 240 ) ), 'Asheville' );
assert.equal( first( zone( 360, 300 ) ), 'Nashville', 'Central' );
assert.equal( first( zone( 480, 420 ) ), 'Nashville', 'Pacific' );
assert.equal( first( zone( 0, -60 ) ), 'Asheville', 'London' );
assert.equal( zone( -660, -600 ).lon, 150, 'Sydney, whose winter is July' );
assert.ok( Number.isFinite( placeOfClock( 2026 ).lon ), 'and this machine\'s own clock' );

// The connection's town, taken unless the clock says it can't be.
const eastern = zone( 300, 240 );
const stPete = { place: 'St. Petersburg, Florida', lat: 27.77, lon: -82.68 };
assert.equal( first( placeOfConnection( stPete, eastern ) ), 'St. Pete', 'Justin, in St. Pete, was shown Asheville' );
assert.equal( placeOfConnection( { place: 'Amsterdam, The Netherlands', lat: 52.37, lon: 4.88 }, eastern ), null, 'a VPN' );
assert.equal( placeOfConnection( { place: 'Suva, Fiji', lat: -18.1, lon: 178.4 }, { lat: 38, lon: -180 } ).lat, -18.1, 'across the date line' );
for ( const nothing of [ {}, null, undefined, { place: 'x' }, { place: 'x', lat: '1', lon: '2' } ] ) {
	assert.equal( placeOfConnection( nothing, eastern ), null );
}
console.log( 'check-scenes: ok' );
