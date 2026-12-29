/*
 * What a shared bacon link's card is called, for every piece of music the graph knows:
 *
 *     node tools/card_titles.mjs <graph.json> <card-titles.json>
 *
 * A link to one piece (/bacon?m=<its key>) is read by Telegram, Signal, Mastodon and the rest before any
 * script runs, so the web server writes that card's head (rabbithole: public/bacon.html, a Caddy template).
 * The server has only the address, and a key — wiki:Show:KyleTuttle-26482267 — is no title. This map is the
 * answer: every key, with what the graph's own page calls that piece once it runs
 * (assets/connectome/connectome.js, label()), so one piece of code decides what a show is called and the
 * card and the tab say the same words.
 *
 *     { "<music key>": [ "<show|record|track>", "<its name, as the page's tab says it>", "<its name alone>",
 *                        "", <night>, "<whose>", "<where and when>" ] }
 *
 * A show has four more: an empty place (its picture's, from the days a build drew one of every card) and then, for a
 * link to one song of it (Justin, #connectome, 23 Dec 2026, 23:20Z: "The Travelin' McCourys (Live) - Loser ... - Sandy
 * Point Park ~ Annapolis Baygrass 21 Sep 2025"), a number every tape of the same night has alike, so the server can tell
 * a song off one tape is of the show the link names by another; whose night it was; and where and when. The songs'
 * names are in card-songs.json (song_index.py --files).
 *
 * A studio cut has a row by its track, the first 12 letters of its cid (16 of a bafy…), as a link's ?track= has it (Justin,
 * #connectome, 29 Dec 2026, 04:15Z: "it'll be very helpful for the social card to say what song is about to play"):
 *
 *     { "t:<12 letters>": [ "song", "<its name>", "<whose, or nothing>" ] }
 *
 * The picture a link carries is not here: it is drawn when the link is shared (assets/connectome/picture.php).
 *
 * Built at deploy from graph.json, beside it (Jenkinsfile, the Connectome stage). The repo's own copy is
 * empty: a build that doesn't get this far leaves a map that parses and says nothing, and such a link gets
 * the Oracle's card, as it did before any of this.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import * as K from '../assets/connectome/connectome-core.js';

/**
 * @param {Object} g graph.json, as read.
 * @return {Object} Every music key the graph holds, in its order: [ kind, name, the name alone ], and a show's four more.
 */
export function cardTitles( g ) {
	const G = K.build( g ), out = {};
	for ( const m of G.music ) {
		const id = K.findPiece( G, m.key, null );
		if ( id === null ) {
			continue;                                        // no piece of this key, which build() gives every one of them
		}
		const piece = G.pieces[ id ], c = K.called( G, piece );
		// As label() does for { m }: a show says whose it was and where, under its name, on one line. Its
		// own name comes too, for a line of words to be written round ("Who played at <name>").
		out[ m.key ] = [ piece.kind, c.name + ( c.glyph === 'show' && c.sub ? ' · ' + c.sub : '' ), c.name ];
		if ( piece.kind === 'show' ) {
			const n = K.naming( G, { m: m.id, how: K.STAGE, songs: [] } ), own = K.naming( G, { m: piece.m, how: K.STAGE, songs: [] } );
			out[ m.key ].push( '', G.whole[ m.id ], own.band || n.band || '',
				[ [ own.who !== own.band ? own.who : '', own.place ].filter( Boolean ).join( ', ' ), K.night( G.music[ piece.m ].date ) ].filter( Boolean ).join( ' ' ) );
		}
	}
	// A night's other key (its Show: page's, where it goes by arthel's: graph.json's aka) is called what the night is.
	for ( const [ alias, id ] of G.aka ) {
		if ( !( alias in out ) && out[ G.music[ id ].key ] ) {
			out[ alias ] = out[ G.music[ id ].key ];
		}
	}
	// Each track by the start of its cid: a cut a Song page states (songcast), and one out by itself (release:<cid>).
	const cuts = Object.entries( g.songcast || {} ).map( ( [ cid, cut ] ) => [ cid, cut.song, G.people[ cut.artist ] ? G.people[ cut.artist ].name : '' ] );
	for ( const m of G.music ) {
		if ( m.key.startsWith( 'release:' ) ) {
			cuts.push( [ m.key.slice( 8 ), out[ m.key ] ? out[ m.key ][ 2 ] : '', m.artist || '' ] );
		}
	}
	for ( const [ cid, song, whose ] of cuts ) {
		const at = 't:' + cid.slice( 0, cid.startsWith( 'b' ) ? 16 : 12 );      // as an address says it (rabbithole: src/cid.js)
		if ( song && /^\w{12,}$/.test( cid ) && !( at in out ) ) {
			out[ at ] = [ 'song', song, whose ];
		}
	}
	return out;
}

if ( process.argv[ 1 ] && /(^|\/)card_titles\.mjs$/.test( process.argv[ 1 ] ) ) {
	const [ , , from, to ] = process.argv;
	if ( !from || !to ) {
		console.error( 'usage: node tools/card_titles.mjs <graph.json> <card-titles.json>' );
		process.exit( 2 );
	}
	const titles = cardTitles( JSON.parse( readFileSync( from, 'utf8' ) ) );
	writeFileSync( to, JSON.stringify( titles ) + '\n' );
	console.log( `Card titles: ${ Object.keys( titles ).length } links named, in ${ to }` );
}
