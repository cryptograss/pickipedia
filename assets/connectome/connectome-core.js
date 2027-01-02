/*
 * The connectome's big graph: what it knows and what it decides. Nothing in here touches the page, so
 * tools/test_connectome_core.mjs can run all of it; connectome.js draws what this says.
 *
 * Justin, #connectome, 13 Nov 2026: at first only the routes between the two pickers that were clicked, one
 * hop and two; a few names in any view and the rest faded behind them; Permanent Releases loudest, Full
 * Releases shown, anything else counted but not named up front; every click fast. So nothing here simulates
 * anything: a view is a handful of pickers chosen by how much they've played together, set down at places
 * worked out from the size of the frame.
 *
 * graph.json is tools/connectome_graph.py's; its notes say what each field means.
 *
 * Marks and what they stand for. A view draws marks: dots, pills, lines. A reader asks about what a mark
 * stands for, whatever its shape, and that is one of three things: a picker, a piece of music (a track, a
 * record, a show), or a tie (all that two pickers share). In this graph and on the cards a dot is a picker,
 * a pill is music and a line is a tie. In Rabbithole's "Your rabbithole" it is the other way about: a dot is
 * a track and a line is the picker followed from one track to the next. So nothing here, and nothing in
 * connectome.js's what(), is decided by a mark's shape: each is asked what it stands for, and the answer has
 * the same parts for all three (what it is, what the sources say, the ways further in, where to find out
 * more), which a pointer gets as a note and a finger as a sheet (Justin, #connectome, 13 Nov 2026).
 *
 * Inside out. A click on a picker goes to that picker, here, and a click on a piece of music turns the graph
 * inside out: the music becomes the circles and the pickers the lines between them (Justin, #connectome,
 * 13 Nov 2026, 23:05Z). So the same store is read both ways: adj is who a picker has played with, by the
 * music they share; pieces and on are what a piece of music leads to, by the pickers on both.
 *
 * The web. Round one picker, their company is a star, and a star says one picker and their contacts. Where
 * there's room, the lines among the company are drawn too, thin and behind: who of them have played with each
 * other. Each is the far leg of a two-hop way round, and together they say that this is a community (Justin,
 * #connectome, 14 Nov 2026, 00:59Z). Inside out it is the same web, of pieces: which of them share pickers.
 *
 * A step further. With more room still, each of the company has their own way on drawn straight out from them,
 * directly away from the picker in the middle: who they have played with that the one in the middle has not,
 * a couple each, one of them named (Justin, #connectome, 14 Nov 2026, 02:18Z). Then the rest of the company are
 * small dots on thin lines from the middle, as on the cards, so every dot in sight says how it is reached: a line
 * from the middle is one hop, a line from one of the company is two.
 */

export const TRACK = 3, STAGE = 2, RECORD = 1;     // how two pickers are on one record or show
// and one of them on a show by its band's page alone: billed to the band, the tape naming nobody in it, its members as
// the page has them that night (graph.json `presumed`; Justin, #connectome, 17 Dec 2026, 04:52Z: "let's do the
// 'presumed lineup' thing for now - it's better than listing nothing. Just make sure it's clearly marked")
export const PRESUMED = 0;
export const PERMANENT = 2, FULL = 1, UNKNOWN = 0;  // PickiPedia:Release_Types
const BOOST = [ 0.35, 0.7, 1 ];                     // how much music counts toward closeness, by how free it is
const LOOSE = 0.1;                                  // a same-record tie, beside a played-with one

export const TIER_NAME = [ 'not known to be DRM-free', 'Full Release', 'Permanent Release' ];
export const DEFECTIVE_NAME = 'Defective Release';    // a record of neither kind (defective()): PickiPedia:Defective_Releases

/**
 * A Creative Commons licence by the name people know it by, from its own address: "CC BY-NC-ND 4.0" for
 * https://creativecommons.org/licenses/by-nc-nd/4.0/, "CC0 1.0" for the public-domain dedication. An address that
 * is neither is "Creative Commons", and nothing more is made of it.
 */
export function licenceName( url ) {
	const m = /creativecommons\.org\/(licenses|publicdomain)\/([a-z-]+)\/([0-9.]+)/i.exec( String( url || '' ) );
	if ( !m ) {
		return 'Creative Commons';
	}
	if ( m[ 1 ].toLowerCase() === 'publicdomain' ) {
		return ( m[ 2 ].toLowerCase() === 'zero' ? 'CC0 ' : 'Public Domain Mark ' ) + m[ 3 ];
	}
	return 'CC ' + m[ 2 ].toUpperCase() + ' ' + m[ 3 ];
}

/**
 * How free a record or a show is, as its note says it: its kind of release, and the licence where a source states
 * one ("Permanent Release, CC BY-NC-ND 4.0"). The licence is in the graph only for what a source states one for
 * (tools/connectome_graph.py licences): a record's own Bandcamp page (Justin, #connectome, 2 Dec 2026, 00:11Z).
 */
/**
 * What graph.json says of one record's or show's licence: { url, at }, the licence's own address and the page that
 * states it, or null. Both end up links, and a Release's are typed by a person: the licence counts only at Creative
 * Commons' own address, and the page only where it is a web address (the build checks the same: licence_of).
 */
function licenceFrom( g, id ) {
	const said = g.licences && g.licences[ id ];
	if ( !said || !/^https?:\/\/creativecommons\.org\/(?:licenses|publicdomain)\//i.test( String( said[ 0 ] || '' ) ) ) {
		return null;
	}
	return { url: said[ 0 ], at: /^https?:\/\/[^\s<>"']+$/i.test( String( said[ 1 ] || '' ) ) ? said[ 1 ] : '' };
}

export function tierSays( m ) {
	return ( defective( m ) ? DEFECTIVE_NAME : TIER_NAME[ m.tier ] ) + ( m.licence ? ', ' + licenceName( m.licence.url ) : '' );
}

/* ------------------------------------------------------------------------------------------------------------
 * The graph, indexed
 * --------------------------------------------------------------------------------------------------------- */

/**
 * A record's sleeve, as graph.json's `sleeves` says it (tools/folkways.py): [w, h, notes, backW, backH, art, mbid],
 * the picture's own size, where Folkways' liner notes for it are ('' for none), the back's own size (0 where the
 * Cover Art release has none), where the picture came from ("folkways" or "caa"), and the MusicBrainz release the
 * Cover Art one is. Null for a piece with no sleeve. A sleeve is drawn in its own shape, never cut to a circle
 * (Justin, #connectome, 29 Nov 2026, 20:35Z: "I think it's a bad look to represent them as anything other than
 * their original shape").
 */
export function sleeveOf( g, id, art ) {
	const s = art && g.sleeves ? g.sleeves[ id ] : null;
	return s && s[ 0 ] > 0 && s[ 1 ] > 0 ? { w: s[ 0 ], h: s[ 1 ], notes: /^https:\/\//.test( s[ 2 ] || '' ) ? s[ 2 ] : '',
		back: s[ 3 ] > 0 && s[ 4 ] > 0 ? { w: s[ 3 ], h: s[ 4 ] } : null,
		art: s[ 5 ] || 'folkways', mbid: s[ 6 ] || '' } : null;
}

/** How big a sleeve is drawn where its longer side is given `side`: the whole of it, in its own shape. */
export function sleeveBox( sleeve, side ) {
	const k = side / Math.max( sleeve.w, sleeve.h );
	return { w: Math.round( sleeve.w * k * 10 ) / 10, h: Math.round( sleeve.h * k * 10 ) / 10 };
}

/* ------------------------------------------------------------------------------------------------------------
 * What plays, and what is shown before anyone asks for more (Justin, #rabbithole, 1 Dec 2026: "by default now, let's
 * have it so that we only have things that can be played. So we need to start to make that distinction ... public
 * domain tracks, obviously stuff from Delivery Kid ... and then archive.org"; of the dashed lines: "I'm inclined to just
 * exclude them entirely from the graph unless someone clicks").
 * --------------------------------------------------------------------------------------------------------- */

/**
 * The tape on archive.org a show was read from, by its item's name there ("lma:<item>", whether the Live Music
 * Archive's or another of archive.org's collections), or the side of a 78 a record is ("78:<item>", the Great 78
 * Project's: it plays as a tape does); '' for anything else.
 */
export function tapeOf( m ) {
	const at = m && m.kind === 'show' ? /^lma:(.+)$/.exec( m.key || '' ) : m && m.kind === 'record' ? /^78:(.+)$/.exec( m.key || '' ) : null;
	return at ? at[ 1 ] : '';
}

/**
 * The day a show page's name puts it on: by the block it ends in (Show:BillyStrings-26596517), or the day itself, for a
 * night before the chain (Show:TexLoganHouse-1965-06-17), in milliseconds; null where neither is there to read. Blocks
 * are reckoned from one whose time is known, and only from the Merge on, where they come evenly.
 */
export function showPageTime( title ) {
	const day = /-(\d{4}-\d\d-\d\d)$/.exec( title ), block = /-(\d{8,})$/.exec( title );
	return day ? Date.parse( day[ 1 ] ) : block && +block[ 1 ] >= 15537394 ? ( 1777637363 + ( +block[ 1 ] - 25000000 ) * 12.044 ) * 1000 : null;
}

/**
 * Where somebody who was at a show can say so (Justin, #connectome, 23 Dec 2026, hearing one he had been at: "There's no
 * obvious way to make a page for it and/or place to put reflections"): { page, write, tape }. A show the graph read from
 * its own page on the wiki has the page, as has one of ours that is a Show: page too (showPage), and `write` opens the
 * place on it. A tape has the form that makes the page,
 * filled in with who, where, which day and which tape, until `pages`, the wiki's pages that link the tape, has the page
 * of its night. (A page may name another night's tape too: only one within two days of this one is its page.) null for
 * a show that is neither: ours are written up on justinholmes.com.
 */
export function thereAt( m, pages = [] ) {
	const own = m && m.kind === 'show' ? /^wiki:(Show:.*)$/.exec( m.key || '' ) || ( m.showPage ? [ '', m.showPage ] : null ) : null;
	const tape = own ? '' : m && m.kind === 'show' ? tapeOf( m ) : '';
	if ( !own && !tape ) {
		return null;
	}
	const night = Date.parse( m.date );
	const page = own ? own[ 1 ] : pages.find( ( t ) => /^Show:\s*\S/.test( t ) &&
		( showPageTime( t ) === null || !( Math.abs( showPageTime( t ) - night ) > 2 * 864e5 ) ) ) || '';
	const day = /^\d{4}-\d\d-\d\d$/.test( m.date ) ? m.date : '';
	const q = new URLSearchParams( page ? { title: page, showreport: 'remember' } :
		Object.assign( { title: 'Special:ReportShow', artists: m.artist || '', venue: m.venue || '' }, day ? { day } : {}, { tape } ) );
	return { page, tape, write: '/index.php?' + q };
}

/**
 * Where a tape plays in Rabbithole, as a path on the wiki: the tape named whole, archive.org/<item>, and the song
 * of it asked for where there is one, as the source wrote it. Rabbithole settles on the file (its wiki/archive.js): the
 * song named where the tape has it, else one of its songs. '' for what is no tape.
 */
export function tapePlay( m, song ) {
	const item = tapeOf( m );
	return item ? '/rabbithole/?track=' + encodeURIComponent( 'archive.org/' + item ) + ( song ? '&song=' + encodeURIComponent( song ) : '' ) : '';
}

/**
 * The videos of a piece of music, each { cid, title, by }: a video Release that is a night of its own is its own
 * (`video:<cid>`); a show has those that say they are of it (graph.json's `videos`; tools/connectome_store.py
 * hang_videos). An address is made of the cid, so nothing but letters and numbers is one.
 */
export function videosOf( m ) {
	const own = /^video:([A-Za-z0-9]+)$/.exec( ( m && m.key ) || '' );
	return own ? [ { cid: own[ 1 ], title: '', by: '' } ] : ( ( m && m.videos ) || [] );
}
function videosFrom( g, id ) {
	return ( ( g.videos && g.videos[ id ] ) || [] ).filter( ( v ) => /^[A-Za-z0-9]+$/.test( v[ 0 ] ) )
		.map( ( [ cid, title, by ] ) => ( { cid, title: title || '', by: by || '' } ) );
}

/**
 * Is there something of this to play, or to watch, here: a record or a track of cryptograss's own (arthel's, or a
 * Release off the wiki), a video Release or a show with one, a tape on archive.org. Not a show of ours with no recording up, and nothing
 * a source only lists: a CD on Discogs is a fact about who played with whom, and no music anyone can press play on.
 */
export function plays( m ) {
	const key = ( m && m.key ) || '';
	return /^(release|video):/.test( key ) || ( /^arthel:/.test( key ) && m.kind !== 'show' ) || !!tapeOf( m ) || videosOf( m ).length > 0;
}

/**
 * Is this in the graph before a reader asks for all of it, which is to say, is it no Defective Release: what plays;
 * cryptograss's own shows, which are ours to say happened whether or not a recording of the night is up yet; a
 * Permanent Release, whose licence lets anyone host it, played here yet or not (Justin, #connectome, 4 Dec 2026,
 * 07:06Z, of a track of Vowel Sounds called a Defective Release: "it's not - it's straight-to-copyleft!"); and a
 * Full Release, whether or not anything here plays it: a pressing from before the DRM period, a record its artist
 * put straight on the internet with no DRM (Justin, 19 Dec 2026, 23:25Z: "we still call these DRM-free"; 20 Dec,
 * 01:19Z, to the box hiding the Defective alone: "Agreed on the box state"). What is left out is what the build
 * could call neither (tools/connectome_graph.py tier 0): a pressing of the DRM period with no first-party DRM-free
 * release, a record nothing is known of, a show with no tape.
 */
export function shownFirst( m ) {
	return plays( m ) || /^arthel:/.test( ( m && m.key ) || '' ) || ( !!m && m.tier >= FULL ) || isEra( m );
}

/**
 * Is this record a Defective Release: one a source lists that is neither a Permanent nor a Full Release, and that
 * nothing here plays. Its line is dotted and its pill says so (Justin, 19 Dec 2026, 23:25Z: "totally defective
 * releases - make sense to show only as a last resort, and to clearly mark as defective"). A show with no tape is
 * left out of the graph the same way, and is called no release at all.
 */
export function defective( m ) {
	return !!m && m.kind === 'record' && !( m.tier >= FULL ) && !plays( m ) && !/^arthel:/.test( m.key || '' );
}

/**
 * Why a step of a way doesn't play, of the records and shows it stands on, once none of them does: the best that can
 * be said of any. 'permanent', a Permanent Release nobody has put up yet; 'full', a Full Release nothing here plays;
 * 'show', a show nobody has a tape of; 'defective', a Defective Release; 'lineup', a band's own page and nothing
 * more; '' for no music at all. A Full Release is never called Defective (Justin, #connectome, 19 Dec 2026, 23:25Z:
 * "we still call these DRM-free"; re caught the way's note still saying so, 22 Dec).
 */
export function silence( ms ) {
	const of = ( m ) => ( m.tier >= PERMANENT ? 'permanent' : m.kind === 'show' ? 'show' : isEra( m ) ? 'lineup' :
		defective( m ) ? 'defective' : 'full' );
	const said = new Set( ms.filter( Boolean ).map( of ) );
	return [ 'permanent', 'full', 'show', 'defective', 'lineup' ].find( ( w ) => said.has( w ) ) || '';
}

/**
 * A band's era: one of its lineups as its verified page gives them (tools/connectome_card.py eras; Justin,
 * #connectome, 17 Dec 2026, 17:39Z: "snapshots/eras with discrete membership (including 'current'), which can then
 * serve as very simple vectors"). Its members are one step apart through it, below everything they played (how 0).
 * It is a roster, never evidence of who played, and nothing plays.
 */
export function isEra( m ) {
	return !!m && m.kind === 'era';
}

/**
 * A band with a verified page, by its page's name or a name it is billed as, letters folded (folded): its G.bands
 * entry, or null. "water tower", "Water Tower" and "Water tower" are one band.
 */
export function bandPage( G, name ) {
	const want = folded( name ), slug = bandSlug( name );
	return want ? ( G.bands || [] ).find( ( b ) => [ b.name, ...( b.billed || [] ) ].some( ( n ) => folded( n ) === want || ( !!slug && bandSlug( n ) === slug ) ) ) || null : null;
}

/**
 * A band as an address names it (Justin, #connectome, 17 Dec 2026, 19:33Z, of /bacon?m=era%3AWater+tower%7C: "The URL
 * can use some improvement - this is a URL that bands are likely to share"): its letters folded, each run of anything
 * else one hyphen. "The Travelin' McCourys" is the-travelin-mccourys, and bandPage finds it by that. Pure.
 */
export function bandSlug( name ) {
	return folded( name ).replace( /[^a-z0-9]+/g, '-' ).replace( /^-+|-+$/g, '' );
}

/** A lineup's span, its title without its band: "2015–2025", "current", "until 2014". */
export function lineupSpan( G, band, e ) {
	const t = String( ( G.music[ e ] && G.music[ e ].title ) || '' );
	return t.replace( band.name, '' ).trim().replace( /^\((.*)\)$/, '$1' ) || t;
}

/**
 * Which of a band's lineups an address names: by its span as bandSlug says it ("2015-2025", "until-2014", "current"),
 * or by the year it starts ("2015"); "all", everyone its page names (-1). undefined where it names none of them: the
 * newest is the one to show.
 */
export function lineupOf( G, band, said ) {
	const want = bandSlug( said || '' );
	if ( !want ) {
		return undefined;
	}
	if ( want === 'all' ) {
		return -1;
	}
	const eras = ( band.eras || [] ).filter( ( e ) => !!G.music[ e ] );
	const bySpan = eras.find( ( e ) => bandSlug( lineupSpan( G, band, e ) ) === want );
	return bySpan !== undefined ? bySpan : eras.find( ( e ) => /^\d{4}$/.test( want ) && String( G.music[ e ].date || '' ).slice( 0, 4 ) === want );
}

/** A lineup as an address says it: nothing for the newest, which a bare ?band= shows; "all" for everyone (-1). */
export function lineupSaid( G, band, e ) {
	const eras = ( band.eras || [] ).filter( ( x ) => !!G.music[ x ] );
	if ( e === undefined || e === null || ( eras.length && e === eras[ eras.length - 1 ] ) ) {
		return '';
	}
	return e === -1 ? 'all' : bandSlug( lineupSpan( G, band, e ) );
}

/**
 * Who a band's page has in it, each once, in its page's order: { id, plays, eras: [music, ...] }, the eras they are in
 * oldest first. A member of no era (one the cut of a short era left out) is listed with none.
 */
export function bandMembers( G, band ) {
	const out = new Map();
	for ( const [ id, plays ] of band.stints || [] ) {
		if ( id >= 0 && !out.has( id ) ) {
			out.set( id, { id, plays: plays || '', eras: [] } );
		}
	}
	for ( const e of band.eras || [] ) {
		for ( const [ id ] of ( G.music[ e ] && G.music[ e ].cast ) || [] ) {
			if ( out.has( id ) ) {
				out.get( id ).eras.push( e );
			}
		}
	}
	return [ ...out.values() ];
}

/**
 * A band's own music: the shows and records billed to it, their artist its page's name or one it is billed as, and
 * those the build presumed its lineup on (presumed: a billed night whose tape names none of it); never one a source
 * only names it on (a tape that played the song "Uncle John's Band" names that band on it). No lineup. Pure.
 */
export function bandOwn( G, band ) {
	const names = new Set( [ band.name, ...( band.billed || [] ) ].map( folded ) ), pr = G.presumed || {};
	return G.music.filter( ( m ) => !isEra( m ) && ( names.has( folded( m.artist ) ) || ( pr[ m.id ] && pr[ m.id ][ 0 ] === band.name ) ) ).map( ( m ) => m.id );
}

/**
 * The ways between two ends with a band at one of them, the band whole (Justin, #connectome, 20 Dec 2026, 23:36Z:
 * "rather than choosing a specific picker _from_ the band, I'd rather see the whole band. So, the band's node as a sort
 * of nucleas, with the members forking off of it. If the band has itself has a connection (ie, via a show or record)
 * show that boldest. And if they only connections are through pickers, show all the pickers who have a connection. If
 * it's just one connection, show it as a fork. If the only connection is through the band and not the pickers, still
 * show the pickers as spokes off the band").
 *
 * x: the band, its G.bands entry; y: the other end, { id } a picker or { band } another band. Hops count from y: from its
 * picker, or from its members and whoever is on its own music (bandOwn) with them. The band's own way leaves it by its
 * own music, to whoever is on that and not of it; each member's way is their own, never by the band's own music or a
 * lineup of it, which are the band's, and never through another member. A way goes down a hop at a time: the way
 * whose quietest hop is loudest, as routes chooses (loudness: what plays, then what is Permanent, before what is only
 * listed); of two as loud, to someone on a way already drawn (so ways that can meet do, and fork); then the first by
 * number. At most `most` hops.
 *
 * `turn`: another turn of the ways themselves (Justin, #connectome, 21 Dec 2026, 15:09Z: "'others' doesn't seem to
 * change the mainline connections, only the rainbow hops...? I can think of a couple of alternative mainline
 * connections"). Each turn's ways are as near and as long as the first's, but go down by the most pickers who have
 * stood on no way in a turn before it, the loudest of those; the band's own way may leave by another of those on its
 * own music, as near. When no way is left with someone new on it, the turn after is the first again. Turn 0 is as it
 * always was. `turns`: how many turns there are.
 *
 * Returns { own, members, ways, hops, turns }: own, the band's own music; members, its members in its page's order;
 * ways, [{ from: 'band' | member, path: [picker, ...] }], the band's own first where it has one, then its members' by
 * how near, then how loud, then its page's order; hops: picker -> hops from y, for those on a way. Pure; each graph's
 * turns are worked out once for a band and an end (BAND_TURNS).
 */
const BAND_TURNS = new WeakMap();
export function bandWays( G, x, y, most = 9, turn = 0 ) {
	const memo = BAND_TURNS.get( G ) || new Map(), key = x.name + '\u0000' + ( y.band ? 'band:' + y.band.name : 'id:' + y.id ) + '\u0000' + most;
	BAND_TURNS.set( G, memo );
	if ( !memo.has( key ) ) {
		memo.set( key, bandTurns( G, x, y, most ) );
	}
	const t = memo.get( key ), r = t.sets[ ( ( turn % t.sets.length ) + t.sets.length ) % t.sets.length ];
	return { own: t.own, members: t.members, ways: r.ways, hops: r.hops, turns: t.sets.length };
}
const BAND_TURNS_MOST = 30;      // turns of a band's ways, at the most
function bandTurns( G, x, y, most ) {
	const members = bandMembers( G, x ).map( ( mb ) => mb.id ).filter( ( id ) => !!G.adj[ id ] );
	const mine = new Set( members ), own = bandOwn( G, x ), ownSet = new Set( own );
	const theirs = ( e ) => ownSet.has( e.m ) || ( isEra( G.music[ e.m ] ) && x.eras.includes( e.m ) );
	const onOwn = ( ids ) => [ ...new Set( ids.flatMap( ( m ) => G.music[ m ].cast.map( ( c ) => c[ 0 ] ) ) ) ];
	// where hops are counted from: y's picker; or y's members, and whoever is on y's own music with them
	const from = y.band ? [ ...bandMembers( G, y.band ).map( ( mb ) => mb.id ), ...onOwn( bandOwn( G, y.band ) ) ] : [ y.id ];
	const d = new Int32Array( G.people.length ).fill( -1 );
	let front = [ ...new Set( from ) ].filter( ( id ) => !!G.adj[ id ] );     // (one of the band among them: their way is no hops)
	front.forEach( ( id ) => {
		d[ id ] = 0;
	} );
	// (one of the band reached by a tie only its own music or a lineup of it makes is not reached by their own way)
	const ownWay = ( u, v ) => !mine.has( v ) || G.adj[ u ].get( v ).ev.some( ( e ) => !theirs( e ) );
	for ( let k = 1; front.length && k <= most; k++ ) {
		const next = [];
		for ( const u of front ) {
			if ( mine.has( u ) ) {
				continue;                                            // a way ends at the band's own: it never passes through them
			}
			for ( const v of G.adj[ u ].keys() ) {
				if ( d[ v ] < 0 && ownWay( u, v ) ) {
					d[ v ] = k;
					next.push( v );
				}
			}
		}
		front = next;
	}
	const step = ( u, v, tie ) => d[ v ] === d[ u ] - 1 && !mine.has( v ) && ( !mine.has( u ) || tie.ev.some( ( e ) => !theirs( e ) ) );
	const levels = [];
	d.forEach( ( k, id ) => {
		if ( k >= 0 ) {
			( levels[ k ] = levels[ k ] || [] ).push( id );
		}
	} );
	// (fresh: a picker on a way who is of neither end and stood on no way in a turn before)
	const isFresh = ( v, stale ) => !!stale && d[ v ] > 0 && !mine.has( v ) && !stale.has( v );
	// level by level, the best way down from each picker: f, how many fresh pickers are on it below them; s, how loud its
	// quietest hop is (as routes chooses: widest-path). The fresher first, then the louder; with no `stale`, the louder
	const bestDown = ( stale ) => {
		const f = new Int32Array( G.people.length ).fill( -1 ), w = new Float64Array( G.people.length ).fill( -1 );
		levels.forEach( ( level, k ) => level.forEach( ( u ) => {
			if ( !k ) {
				f[ u ] = 0;
				w[ u ] = Infinity;
				return;
			}
			for ( const [ v, tie ] of G.adj[ u ] ) {
				if ( step( u, v, tie ) && w[ v ] >= 0 ) {
					const fv = f[ v ] + ( isFresh( v, stale ) ? 1 : 0 ), wv = Math.min( loudness( tie ), w[ v ] );
					if ( fv > f[ u ] || ( fv === f[ u ] && wv > w[ u ] ) ) {
						f[ u ] = fv;
						w[ u ] = wv;
					}
				}
			}
		} ) );
		return { f, w };
	};
	const ahead = ( p, q ) => {                                       // is the score p ahead of q, its parts in order
		for ( let i = 0; i < p.length; i++ ) {
			if ( p[ i ] !== q[ i ] ) {
				return p[ i ] > q[ i ];
			}
		}
		return false;
	};
	const first = bestDown( null );
	const order = members.filter( ( id ) => d[ id ] >= 0 ).sort( ( p, q ) => ( d[ p ] - d[ q ] ) || ( first.w[ q ] - first.w[ p ] ) || ( members.indexOf( p ) - members.indexOf( q ) ) );
	const them = onOwn( own ).filter( ( id ) => !mine.has( id ) && d[ id ] >= 0 ).sort( ( p, q ) => ( d[ p ] - d[ q ] ) || ( p - q ) );
	// one turn's ways, by the pickers not in `stale` where it can (none: the first turn)
	const turnOf = ( stale ) => {
		const b = stale ? bestDown( stale ) : first, used = new Set();
		const down = ( start ) => {
			const path = [ start ];
			for ( let u = start; d[ u ] > 0; ) {
				let best = null;
				for ( const [ v, tie ] of G.adj[ u ] ) {
					if ( !step( u, v, tie ) || b.w[ v ] < 0 ) {
						continue;
					}
					const s = [ b.f[ v ] + ( isFresh( v, stale ) ? 1 : 0 ), Math.min( loudness( tie ), b.w[ v ] ), used.has( v ) ? 1 : 0, -v ];
					if ( !best || ahead( s, best.s ) ) {
						best = { v, s };
					}
				}
				if ( !best ) {
					return null;
				}
				path.push( best.v );
				u = best.v;
			}
			path.forEach( ( v ) => used.add( v ) );
			return path;
		};
		const ways = [];
		// the band's own way first: by its own music, to whoever on it is not of it and is nearest (on a later turn,
		// whoever as near has the freshest way down)
		if ( them.length ) {
			const near = them.filter( ( id ) => d[ id ] === d[ them[ 0 ] ] );
			const start = !stale ? them[ 0 ] : near.reduce( ( p, q ) => ( ahead( [ b.f[ q ] + ( isFresh( q, stale ) ? 1 : 0 ), b.w[ q ], -q ],
				[ b.f[ p ] + ( isFresh( p, stale ) ? 1 : 0 ), b.w[ p ], -p ] ) ? q : p ) );
			const path = down( start );
			if ( path ) {
				ways.push( { from: 'band', path } );
			}
		}
		order.forEach( ( id ) => {
			const path = down( id );
			if ( path ) {
				ways.push( { from: id, path } );
			}
		} );
		const on = [ ...new Set( ways.flatMap( ( w ) => w.path ) ) ];
		return { ways, on, fresh: on.filter( ( v ) => isFresh( v, stale ) ).length,
			hops: new Map( ways.flatMap( ( w ) => w.path.map( ( id ) => [ id, d[ id ] ] ) ) ) };
	};
	const sets = [ turnOf( null ) ], stale = new Set( sets[ 0 ].on );
	while ( sets.length < BAND_TURNS_MOST && sets[ 0 ].ways.length ) {
		const next = turnOf( stale );
		if ( !next.fresh ) {
			break;                                                   // nobody left who has not stood on a way
		}
		sets.push( next );
		next.on.forEach( ( v ) => stale.add( v ) );
	}
	return { own, members, sets };
}

/**
 * graph.json with only what is shown first (shownFirst) left in it: every tie's entries on anything else are gone, a
 * tie left with none is gone, and nobody is on what went. Each list keeps its length and its order, so a number means
 * what it meant. `away`: the pickers this leaves with no tie at all, who had one: they are not offered by name
 * (catalogue), and an address that names one asks for the whole graph.
 */
export function shownPart( g ) {
	const stays = g.music.map( ( row, id ) => shownFirst( { key: row[ 0 ], kind: row[ 1 ], tier: row[ 5 ], videos: videosFrom( g, id ) } ) );
	const ties = g[ PACKED ] ? tiesOf( g, { stays } ) :
		g.ties.map( ( [ a, b, evs ] ) => [ a, b, evs.filter( ( e ) => stays[ e[ 0 ] ] ) ] ).filter( ( t ) => t[ 2 ].length );
	const tied = new Set(), was = new Set();
	ties.forEach( ( [ a, b ] ) => tied.add( a ).add( b ) );
	eachEntry( g, ( a, b ) => was.add( a ).add( b ) );
	// all but g's own ties, which are not to be asked for here (unpack)
	return Object.assign( Object.fromEntries( Object.keys( g ).filter( ( k ) => k !== 'ties' ).map( ( k ) => [ k, g[ k ] ] ) ), { ties, cast: ( g.cast || [] ).map( ( c, id ) => ( stays[ id ] ? c : [] ) ),
		away: [ ...was ].filter( ( id ) => !tied.has( id ) ).sort( ( x, y ) => x - y ) } );
}

/**
 * What the part shown first can't show, for telling when a view is a last resort (lastResort): from graph.json as
 * read, { away, part, whole, gone }. away: the pickers with nothing but Defective Releases to their name
 * (shownPart's). part and whole: beside each picker, a number shared by everyone a way of lines joins them to, in
 * the part shown first and in all of it; -1 for a picker with no line there. gone: the records and shows left out.
 * part0: shownPart( g ), where the caller has it already.
 */
export function resortInfo( g, part0 = null ) {
	const part = part0 || shownPart( g ), n = ( g.people || [] ).length;
	const joined = ( of ) => {
		const up = Array.from( { length: n }, ( _, i ) => i ), tied = new Array( n ).fill( false );
		const top = ( i ) => {
			while ( up[ i ] !== i ) {
				up[ i ] = up[ up[ i ] ];
				i = up[ i ];
			}
			return i;
		};
		eachEntry( of, ( a, b ) => {
			tied[ a ] = tied[ b ] = true;
			up[ top( a ) ] = top( b );
		} );
		return up.map( ( _, i ) => ( tied[ i ] ? top( i ) : -1 ) );
	};
	const gone = new Set();
	( g.music || [] ).forEach( ( row, id ) => shownFirst( { key: row[ 0 ], kind: row[ 1 ], tier: row[ 5 ], videos: videosFrom( g, id ) } ) || gone.add( id ) );
	return { away: new Set( part.away ), part: joined( part ), whole: joined( g ), gone };
}

/**
 * Is a view a last resort: one that the part shown first has nothing for, and all of it has. (Justin, #connectome,
 * 19 Dec 2026, 23:25Z, of the totally Defective Releases: they "make sense to show only as a last resort"; 20 Dec,
 * 01:19Z, to "a level 4 line is drawn only for a picker, or between two pickers, with nothing better to show":
 * "I agree with what you wrote on the page".) So: a picker in it whom only Defective Releases join to anybody; two
 * pickers no way joins in the part shown first, whom a way does join in all of it; a record or a show that is left
 * out of that part. For such a view the whole graph is drawn, and for the next one that isn't, the part again.
 *
 * info: resortInfo's; pickers: the view's, the one in the middle or the two at its ends; m: the record or show it
 * is of, as graph.json numbers it, or undefined.
 */
export function lastResort( info, pickers, m ) {
	const who = ( pickers || [] ).filter( ( id ) => Number.isInteger( id ) && id >= 0 );
	if ( who.some( ( id ) => info.away.has( id ) ) ) {
		return true;
	}
	if ( who.length > 1 && info.part[ who[ 0 ] ] !== info.part[ who[ 1 ] ] && info.whole[ who[ 0 ] ] === info.whole[ who[ 1 ] ] ) {   // (two with no line anywhere are alike in the part too)
		return true;
	}
	return Number.isInteger( m ) && info.gone.has( m );
}

/** Where a graph read from graph-packed.json keeps its ties until they are asked for (unpack). */
const PACKED = Symbol( 'packed' );

/**
 * Every entry of every tie, told to say( a, b, entry ), whichever file the graph was read from: from graph.json tie by
 * tie, from graph-packed.json piece by piece. With `stays`, only what is on a piece it has true for; with `of`, a
 * picker's number, only pieces that picker is on (so more than their own ties).
 */
function eachEntry( g, say, { stays = null, of = -1 } = {} ) {
	const packed = g[ PACKED ];
	if ( !packed ) {
		( g.ties || [] ).forEach( ( [ a, b, evs ] ) => evs.forEach( ( e ) => ( !stays || stays[ e[ 0 ] ] ) && say( a, b, e ) ) );
		return;
	}
	packed.on.forEach( ( said, m ) => {
		const cast = g.cast[ m ];
		if ( !said || ( stays && !stays[ m ] ) || ( of >= 0 && !cast.some( ( c ) => c[ 0 ] === of ) ) ) {
			return;
		}
		const { entries, runs } = said;
		let k = 0, left = runs[ 1 ], e = entries[ runs[ 0 ] - 1 ];
		for ( let i = 0; i < cast.length; i++ ) {
			for ( let j = i + 1; j < cast.length; j++ ) {
				if ( !left ) {
					k += 2;
					left = runs[ k + 1 ];
					e = entries[ runs[ k ] - 1 ];                    // 0, a pair it doesn't tie, is no entry
				}
				left--;
				if ( e ) {
					say( cast[ i ][ 0 ], cast[ j ][ 0 ], e );
				}
			}
		}
	} );
	packed.rest.forEach( ( [ a, b, evs ] ) => evs.forEach( ( e ) => ( !stays || stays[ e[ 0 ] ] ) && say( a, b, e ) ) );
}

/** The ties, as graph.json has them: in its order, and each one's entries in theirs. `which`: eachEntry's. */
function tiesOf( g, which ) {
	const many = g.people.length, ties = new Map();
	eachEntry( g, ( a, b, e ) => {
		const key = a * many + b, tie = ties.get( key );
		if ( tie ) {
			tie[ 2 ].push( e );
		} else {
			ties.set( key, [ a, b, [ e ] ] );
		}
	}, which );
	const out = Array.from( Float64Array.from( ties.keys() ).sort(), ( key ) => ties.get( key ) );
	for ( const tie of out ) {
		if ( tie[ 2 ].length > 1 ) {
			tie[ 2 ].sort( ( x, y ) => ( y[ 1 ] - x[ 1 ] ) || ( y[ 2 ] - x[ 2 ] ) || ( x[ 0 ] - y[ 0 ] ) );
		}
	}
	return out;
}

/**
 * graph.json out of graph-packed.json, a third of its size on the wire (tools/connectome_pack.py says how it is written,
 * and why). A graph.json comes back as it is. Its `ties` are put together when first asked for, all of them, and most
 * readers never ask: a page opens on the part shown first (shownPart), which is a third of them, and only the box that
 * shows Defective Releases, or a view that is a last resort, wants the rest. What the pairs of one record share word
 * for word is one array here, so nobody is to write in a tie's entry.
 *
 * @param {Object} g Either file, as read.
 * @return {Object} A graph.json.
 */
export function unpack( g ) {
	if ( !g || !g.on ) {
		return g;
	}
	const { on, titles, rest = [], packed, ...out } = g;
	Object.defineProperty( out, PACKED, { value: { rest, on: on.map( ( said, m ) => {
		if ( !said ) {
			return null;
		}
		const [ values, runs ] = said.length === 2 ? said : [ said, [ 1, Infinity ] ];
		return { runs, entries: values.map( ( [ how, w, ...songs ] ) => [ m, how, w, songs.map( ( s ) => titles[ s ] ) ] ) };
	} ) } } );
	const is = { enumerable: true, configurable: true };
	return Object.defineProperty( out, 'ties', { ...is, get() {
		const ties = tiesOf( out );
		Object.defineProperty( out, 'ties', { ...is, writable: true, value: ties } );
		return ties;
	} } );
}

export function build( g ) {
	// short: what to call them where the whole name won't go, as their page says (MusicianInfo's short_names), longest first
	const people = g.people.map( ( [ name, page, inst, img, short ], id ) => ( { id, name, page: !!page, inst: inst || '', img: img || '',
		short: Array.isArray( short ) ? short.map( String ).filter( Boolean ) : [] } ) );
	// A show's tenth item, where it has one: its own name, its venue and its town (tools/connectome_graph.py show_place).
	const music = g.music.map( ( [ key, kind, artist, date, title, tier, source, page, art, place ], id ) =>
		( { id, key, kind, artist, date, title, tier, source, page: page || '', art: art || '', cast: ( g.cast && g.cast[ id ] ) || [],
			sleeve: sleeveOf( g, id, art ),                                // a record drawn with its own sleeve: its shape, and Folkways' notes
			stones: ( ( g.stones && g.stones[ id ] ) || [] ).length,       // how many set stones were bought at it (byProminence, loudness)
			fetched: ( g.fetched && g.fetched[ id ] ) || '',               // when its source was read (tools/connectome_graph.py fetched)
			videos: videosFrom( g, id ),                                   // what there is to watch of a show (videosOf)
			taped: ( g.taped && g.taped[ id ] ) || '',                     // how a tape was made, where its taper says: b, x, a or m (TAPED)
			// the Creative Commons licence a source states for it, and the page that states it; null where none does
			licence: licenceFrom( g, id ),
			night: ( g.nights && g.nights[ id ] ) || null,               // when a show was, for its card (showWhen; tools/show_nights.py)
			name: ( place && place[ 0 ] ) || '', venue: ( place && place[ 1 ] ) || '', city: ( place && place[ 2 ] ) || '' } ) );
	// The other key a piece answers to -> music (tools/connectome_graph.py aka): its Show: page's, for a night that is a
	// page and one of arthel's files at once and goes by the file's key. Such a night knows its page (showPage; thereAt).
	const aka = new Map( Object.entries( g.aka || {} ).filter( ( [ , id ] ) => Number.isInteger( id ) && id >= 0 && id < music.length ) );
	for ( const [ alias, id ] of aka ) {
		if ( /^wiki:Show:/.test( alias ) && !music[ id ].showPage ) {
			music[ id ].showPage = alias.slice( 5 );
		}
	}
	const adj = people.map( () => new Map() );
	for ( const [ a, b, evs ] of g.ties ) {
		const tie = summarize( a, b, evs.map( ( [ m, how, w, songs ] ) => ( { m, how, w, songs: songs || [] } ) ), music );
		adj[ a ].set( b, tie );
		adj[ b ].set( a, tie );
	}
	const byName = new Map( people.map( ( p ) => [ p.name.toLowerCase(), p.id ] ) );
	const byFolded = foldedNames( people.map( ( p ) => [ p.name, p.id ] ) );
	return Object.assign( { people, music, adj, byName, byFolded, featured: g.featured || [], month: g.month || '', songs: g.songs || {},
		away: new Set( g.away || [] ),                                 // who has no tie left where only part is shown (shownPart)
		songcast: g.songcast || {}, plays: g.plays || {}, built: g.built || '',
		pages: g.pages || {}, stones: stonesFrom( g ), stonesRead: g.stones_read || null, authors: g.authors || {},
		acts: actsFrom( g ), wikipages: g.wikipages || {},
		aka,
		presumed: g.presumed || {},                                    // music -> [band, [picker, ...]]: who is there by the band's page alone
		bandNames: ( g.bands || [] ).flatMap( ( b ) => [ b[ 0 ], ...( b[ 4 ] || [] ) ] ).filter( Boolean ),   // each band's page, and what else it's billed as
		// each band with a verified page: its stints ([picker, plays, from, until]) and its eras (music, oldest first)
		bands: ( g.bands || [] ).map( ( b ) => ( { name: b[ 0 ], kind: b[ 1 ] || '', leader: b[ 2 ], billed: b[ 4 ] || [], stints: b[ 5 ] || [],
			on: b[ 6 ] || [], eras: b[ 7 ] || [] } ) ) },
	makers( g, music, byName ), pieces( g, people, music ) );   // pages: a page's own graph's pickers, and no tie
}

/**
 * A name in one piece (Justin, #connectome, 29 Nov 2026, 19:25Z: "Let's make the spaces in the names of pickers and bands
 * non-breaking; there are several places where they awkwardly break across a line, including right on /bacon/"): in
 * `text`, each name `names` holds (as lists of their words, by their first word; nameIndex) has no-break spaces in it.
 * A name longer than NAME_RUN letters may still break, before its "and" or "&" and between runs of up to NAME_RUN
 * letters, so that a band's long name doesn't push out of a narrow card ("Justin Holmes" / "and the Immutable String
 * Band"). A name's last word may carry the punctuation after it; its first, an opening quote or bracket.
 */
export const NAME_RUN = 30;
export function nameIndex( names ) {
	const byFirst = new Map();
	for ( const name of new Set( names ) ) {
		const words = String( name || '' ).trim().split( / +/ );
		if ( words.length > 1 ) {
			if ( !byFirst.has( words[ 0 ] ) ) {
				byFirst.set( words[ 0 ], [] );
			}
			byFirst.get( words[ 0 ] ).push( words );
		}
	}
	for ( const list of byFirst.values() ) {
		list.sort( ( a, b ) => b.length - a.length );                 // the longest that fits first: "Justin Myles Holmes" over "Justin Myles"
	}
	return byFirst;
}

/** Where a name of these words may break: after word j, for each space in it. */
export function nameBreaks( words ) {
	const may = words.slice( 1 ).map( () => false );
	if ( words.join( ' ' ).length <= NAME_RUN ) {
		return may;
	}
	let run = words[ 0 ].length;
	for ( let j = 1; j < words.length; j++ ) {
		if ( /^(?:&|and)$/i.test( words[ j ] ) || run + 1 + words[ j ].length > NAME_RUN ) {
			may[ j - 1 ] = true;
			run = words[ j ].length;
		} else {
			run += 1 + words[ j ].length;
		}
	}
	return may;
}

export function keepNames( text, index ) {
	if ( !text || text.indexOf( ' ' ) < 0 || !index || !index.size ) {
		return text;
	}
	const toks = [ ...text.matchAll( /\S+/g ) ].map( ( m ) => [ m.index, m.index + m[ 0 ].length, m[ 0 ] ] );
	let out = null;
	for ( let i = 0; i < toks.length; i++ ) {
		const first = toks[ i ][ 2 ].replace( /^[(\[“"‘']+/, '' ), list = index.get( first ) || index.get( first.replace( /[)\]”"’'.,;:!?…]+$/, '' ) );
		if ( !list ) {
			continue;
		}
		for ( const words of list ) {
			const k = words.length;
			let ok = i + k <= toks.length;
			for ( let j = 0; ok && j < k; j++ ) {
				const t = j === 0 ? first : toks[ i + j ][ 2 ];
				ok = j < k - 1 ? t === words[ j ] && toks[ i + j + 1 ][ 0 ] - toks[ i + j ][ 1 ] === 1 && text[ toks[ i + j ][ 1 ] ] === ' ' :
					t === words[ j ] || ( t.startsWith( words[ j ] ) && /^[)\]”"’'.,;:!?…]+$/.test( t.slice( words[ j ].length ) ) );
			}
			if ( !ok ) {
				continue;
			}
			out = out || text.split( '' );
			nameBreaks( words ).forEach( ( may, j ) => {
				if ( !may ) {
					out[ toks[ i + j ][ 1 ] ] = '\u00a0';
				}
			} );
			i += k - 1;
			break;
		}
	}
	return out ? out.join( '' ) : text;
}

/**
 * Who each show is billed to (graph.json acts; tools/connectome_graph.py acts_of): music id -> [{ title, members, lead,
 * main }], the main act first. `lead`: the picker the act's name names (Kyle Tuttle is Kyle Tuttle's act; "Justin Holmes
 * and the Immutable String Band" is Justin Myles Holmes's), or null (BKH & JC, Yonder Mountain String Band).
 */
function actsFrom( g ) {
	return new Map( Object.entries( g.acts || {} ).map( ( [ k, acts ] ) => [ Number( k ), acts.map( ( [ title, members, lead ], i ) =>
		( { title: String( title || '' ), members: members.slice(), lead: lead >= 0 ? lead : null, main: i === 0 } ) ) ] ) );
}

/** A show's acts, the main one first; [] for a show billed to nobody, or no show. */
export function actsOf( G, m ) {
	return ( G.acts && G.acts.get( m ) ) || [];
}

/**
 * An act's name past its leader's, for the line under their name: "Justin Holmes and the Immutable String Band", led by
 * Justin Myles Holmes, says "and the Immutable String Band"; an act that is its leader's own name says ''.
 */
export function actRest( title, leader ) {
	const t = String( title || '' ).trim(), lead = bandShort( t );
	if ( !t || t.toLowerCase() === String( leader || '' ).toLowerCase() || lead === t ) {
		return '';
	}
	return t.slice( lead.length ).trim();
}

/**
 * The set stones beside each show (tools/set_stones.py): music id -> [{ token, set, color, message, favorite,
 * paid, holder, bearer, minted }]. A stone ties nobody to anybody; it is shown wherever its show is (Justin,
 * #connectome, 21 Nov 2026, 19:41Z: "display them anywhere a show is displayed, including connecting lines").
 * bearer: the holder by name, where the build found one; minted: { arb, eth, at, tx }, the Arbitrum block, the
 * Ethereum block under it, the unix time and the transaction, or null where the build didn't find it (a graph read
 * before it looked has neither).
 */
function stonesFrom( g ) {
	const out = {};
	for ( const [ m, list ] of Object.entries( g.stones || {} ) ) {
		out[ m ] = list.map( ( [ token, set, color, message, favorite, paid, holder, bearer, minted, ens ] ) =>
			( { token, set, color: color || [], message: message || '', favorite: favorite || '', paid: paid || '', holder: holder || '',
				bearer: bearer || '', minted: Array.isArray( minted ) && minted.length >= 3 ?
					{ arb: minted[ 0 ], eth: minted[ 1 ] || 0, at: minted[ 2 ], tx: minted[ 3 ] || '' } : null, ens: ens || '' } ) );
	}
	return out;
}

/** arthel's NES palette, in its order (src/build_logic/graphics/palettes.js): a stone's three colours index it. */
export const NES = [ '#7C7C7C', '#0000FC', '#0000BC', '#4428BC', '#940084', '#A80020', '#A81000', '#881400', '#503000',
	'#007800', '#006800', '#005800', '#004058', '#000000', '#BCBCBC', '#0078F8', '#0058F8', '#6844FC', '#D800CC', '#E40058',
	'#F83800', '#E45C10', '#AC7C00', '#00B800', '#00A800', '#00A844', '#008888', '#F8F8F8', '#3CBCFC', '#6888FC', '#9878F8',
	'#F878F8', '#F85898', '#F87858', '#FCA044', '#F8B800', '#B8F818', '#58D854', '#58F898', '#00E8D8', '#787878', '#FCFCFC',
	'#A4E4FC', '#B8B8F8', '#D8B8F8', '#F8B8F8', '#F8A4C0', '#F0D0B0', '#FCE0A8', '#F8D878', '#D8F878', '#B8F8B8', '#B8F8D8',
	'#00FCFC', '#F8D8F8' ];

/** A stone's colour by its index; grey for one the palette hasn't got. */
export function nes( i ) {
	return NES[ i ] || NES[ 0 ];
}

/** The stones of a piece: a show's, and those of the other tapes of its night. A record or a track has none. */
export function stonesOf( G, piece ) {
	const pc = G.pieces && G.pieces[ piece ];
	if ( !pc || pc.kind !== 'show' || !G.stones ) {
		return [];
	}
	return [ pc.m, ...( pc.also || [] ) ].flatMap( ( m ) => G.stones[ m ] || [] );
}

/** An address, short, as a wallet writes it: its first six and its last four. Anything else as it is. */
export function shortAddress( a ) {
	const s = String( a || '' );
	return /^0x[0-9a-f]{40}$/i.test( s ) ? s.slice( 0, 6 ) + '…' + s.slice( -4 ) : s;
}

/** Who bears a stone: their name, where the build found one (set_stones.py bearers); else their address, short. */
export function bearerOf( st ) {
	return st.bearer || shortAddress( st.holder );
}

/** A unix time's day, as `when` says a date: "20 Oct 2024". */
export function dayOf( t ) {
	const d = new Date( Number( t ) * 1000 );
	return isNaN( d ) ? '' : when( d.toISOString().slice( 0, 10 ) );
}

/** When a stone was minted: the day, and the Ethereum block it was minted under (the project keeps time in those). */
export function mintSays( st ) {
	return st.minted ? 'minted ' + dayOf( st.minted.at ) + ( st.minted.eth ? ', block\u00a0' + Number( st.minted.eth ).toLocaleString( 'en-US' ) : '' ) : '';
}

/**
 * What one stone says, in a line: who bears it, first, and when it was minted, second (Justin, #connectome, 29 Nov
 * 2026, 19:25Z: "When showing set-stones, the most important thing to show is the bearer, and second-most are the
 * details of when it was minted, etc"); then its set, its favourite, its message, what was paid.
 */
export function stoneSays( st ) {
	const p = stoneParts( st );
	return [ 'held by ' + p.by, p.minted, ...p.rest ].filter( Boolean ).join( ' · ' );
}

/** stoneSays in its parts, for a card that makes the bearer and the mint ways to them: by, minted, and the rest in order. */
export function stoneParts( st ) {
	return { by: bearerOf( st ), minted: mintSays( st ), rest: [ 'set ' + ( st.set + 1 ), st.favorite ? 'favourite: ' + st.favorite : '',
		st.message ? '“' + st.message + '”' : '', st.paid ? st.paid + ' ETH' : '' ].filter( Boolean ) };
}

/** A name as it is told from another: its letters and digits, small; a venue's without a leading "The" or what follows its first comma. */
const lettersOf = ( text ) => String( text || '' ).toLowerCase().replace( /[^a-z0-9]+/g, '' );
const venueKey = ( name ) => lettersOf( String( name || '' ).split( ',' )[ 0 ].trim().replace( /^the\s+/i, '' ) );
/**
 * A town as its source writes it, in the parts that say where: each part between commas, without the last where there
 * are two or more (the state, the country) and without any of three letters or fewer ("TN", "USA"). "Nelson Ledges
 * Quarry Park, Garrettsville, OH" is the park and the town; "North Plains OR" is itself.
 */
function townParts( town ) {
	const parts = String( town || '' ).split( ',' ).map( lettersOf ).filter( Boolean );
	return ( parts.length > 1 ? parts.slice( 0, -1 ) : parts ).filter( ( x ) => x.length > 3 );
}
const sameTown = ( a, b ) => a.some( ( x ) => b.some( ( y ) => x.includes( y ) || y.includes( x ) ) );

/**
 * The other nights at the place a show was (Justin, #connectome, 26 Dec 2026, 18:04Z, of a venue's card: "including
 * other shows that have happened there?"): the shows whose source names the same venue, the newest first, a night once
 * however many tapes of it. The same venue is the same name (venueKey: tapers write "The Station Inn" and "Station
 * Inn", "Capitol Theatre" and "Capitol Theatre, Port Chester, NY") in the same town. Tapers spell a town many ways
 * ("Garrettsville, OH", "Nelson Ledges Quarry Park, Garrettsville, OH", "Nelson Ledges, OH"), so two are the same town
 * where a part of one is in a part of the other, and so are any two that a third joins; two that nothing joins are two
 * places (City Winery in Boston and in Nashville), and a show whose source names no town is counted only where the
 * name is of one place. Left out rather than guessed. Pure.
 */
export function showsAt( G, m ) {
	const here = G.music[ m ];
	if ( !here || here.kind !== 'show' || !here.venue ) {
		return [];
	}
	const want = venueKey( here.venue ), rows = G.music.filter( ( x ) => x.kind === 'show' && x.venue && venueKey( x.venue ) === want );
	// the towns that are one town: each row with a town starts as its own, and two that agree are joined
	const towns = rows.map( ( x ) => townParts( x.city ) ), group = rows.map( ( x, i ) => i );
	const top = ( i ) => ( group[ i ] === i ? i : ( group[ i ] = top( group[ i ] ) ) );
	rows.forEach( ( x, i ) => rows.forEach( ( y, j ) => {
		if ( j > i && towns[ i ].length && towns[ j ].length && sameTown( towns[ i ], towns[ j ] ) ) {
			group[ top( j ) ] = top( i );
		}
	} ) );
	const placed = rows.map( ( x, i ) => i ).filter( ( i ) => towns[ i ].length ), places = new Set( placed.map( top ) );
	const at = rows.indexOf( here ), mine = towns[ at ].length ? top( at ) : null;
	const same = ( i ) => ( places.size < 2 ? true : mine !== null && towns[ i ].length > 0 && top( i ) === mine );
	const night = ( id ) => ( G.whole && G.whole[ id ] !== undefined ? G.whole[ id ] : id );
	const seen = new Set( [ night( m ) ] ), out = [];
	rows.forEach( ( x, i ) => {
		if ( same( i ) && !seen.has( night( x.id ) ) && G.pieces[ night( x.id ) ] ) {
			seen.add( night( x.id ) );
			out.push( G.pieces[ night( x.id ) ] );
		}
	} );
	return out.sort( ( a, b ) => String( G.music[ b.m ].date || '' ).localeCompare( String( G.music[ a.m ].date || '' ) ) );
}

/**
 * Who holds a show's set stones, each once, as marks on its own graph: [{ holder, name, stones }], holder the address
 * in small letters (or the stone's own number, where the build had no address), name as bearerOf says, stones in the
 * order stonesOf gives them. Justin, #connectome, 16 Dec 2026, 23:30Z: "I wanted their holders to be nodes on the
 * graph ... I can't, for example, click one and get an infobox about it"; and the rule he took on 10 Dec, 23:53Z:
 * holders of one show's stones are joined by holding it, and a holder and a picker both stand on the show's own
 * graph, with no line between them. A stone still gives no tie and no Bacon number. Pure.
 */
export function holdersOf( G, piece ) {
	const out = new Map();
	for ( const st of stonesOf( G, piece ) ) {
		const key = String( st.holder || '' ).toLowerCase() || 'stone ' + st.token;
		if ( !out.has( key ) ) {
			out.set( key, { holder: key, name: bearerOf( st ), stones: [] } );
		}
		out.get( key ).stones.push( st );
	}
	return [ ...out.values() ];
}

/**
 * Everyone who holds a set stone, each once, and where the boxes up top take them (Justin, #connectome, 20 Dec 2026,
 * 19:54Z: "I'd like for the search boxes on the front page to also capture ENS names and addresses of merch
 * holders"; the set stones are the merch the graph carries). [{ holder, name, ens, view }]: holder, the address in
 * small letters; name, as bearerOf says; ens, the ENS name the build found them by (set_stones.py named), '' where it
 * found none; view, their own graph where their name is a picker's, else the show of their newest stone with their
 * card open (holderCard). A stone with no address, or whose show the graph hasn't got, takes nobody anywhere. Pure.
 */
export function stoneHolders( G ) {
	const out = new Map();
	for ( const [ m, list ] of Object.entries( G.stones || {} ) ) {
		for ( const st of list ) {
			const key = String( st.holder || '' ).toLowerCase(), at = st.minted ? Number( st.minted.at ) || 0 : 0;
			if ( !/^0x[0-9a-f]{40}$/.test( key ) ) {
				continue;
			}
			const was = out.get( key ) || { holder: key, ens: '', at: -1, token: -1 };
			was.ens = was.ens || String( st.ens || '' ).toLowerCase();
			if ( at > was.at || ( at === was.at && st.token > was.token ) ) {
				Object.assign( was, { name: bearerOf( st ), m: Number( m ), at, token: st.token } );   // their newest stone
			}
			out.set( key, was );
		}
	}
	return [ ...out.values() ].map( ( x ) => {
		const id = G.byName.get( String( x.name ).toLowerCase() ), piece = G.whole && G.whole[ x.m ] !== undefined ? G.whole[ x.m ] : x.m;
		const view = id !== undefined ? { a: id } : ( G.pieces[ piece ] ? { m: piece, hold: x.holder, card: true } : null );
		return { holder: x.holder, name: x.name, ens: x.ens, view };
	} ).filter( ( x ) => x.view );
}

/** Every stone one holder holds, at every show the graph has: [{ m, stone }], m the music's number. Pure. */
export function heldBy( G, holder ) {
	const want = String( holder || '' ).toLowerCase();
	return Object.entries( G.stones || {} ).flatMap( ( [ m, list ] ) => list
		.filter( ( st ) => want && String( st.holder || '' ).toLowerCase() === want )
		.map( ( stone ) => ( { m: Number( m ), stone } ) ) );
}

/**
 * Whose each record is, and who wrote each song (Justin, #connectome, 15 Nov 2026, 07:29Z: at the other end of a
 * song's line, its recording artist first, then its writer). made, for each record: the pickers who made it,
 * graph.json's own list (each picker its artist credit names, as the wiki knows them) or, from a file without
 * one, each name in the credit that is a picker's here; and a cut's {{Record|artist=}}. wrote: a record and a
 * song (songKey) -> whoever the Song page says wrote it, of those on the cut.
 */
function makers( g, music, byName ) {
	const made = music.map( ( m, i ) => ( m.kind === 'show' ? [] : ( g.made ? ( g.made[ i ] || [] ).slice() : credited( m.artist, byName ) ) ) );
	const wrote = new Map();
	for ( const c of Object.values( g.songcast || {} ) ) {
		for ( const m of c.on || [] ) {
			if ( made[ m ] && typeof c.artist === 'number' && c.artist >= 0 && !made[ m ].includes( c.artist ) ) {
				made[ m ].push( c.artist );
			}
			const k = m + '\n' + songKey( c.song );
			wrote.set( k, [ ...new Set( ( wrote.get( k ) || [] ).concat( ( c.writers || [] ).filter( ( w ) => w >= 0 ) ) ) ] );
		}
	}
	return { made, wrote };
}

/** Where an artist credit names several: "Jerry Garcia, David Grisman", "Johnny Campbell & The Bluegrass Drifters"; not "Emory Gordy, Jr.". As connectome_graph.py's. */
const CREDIT_SPLIT = /\s*(?:,(?!\s*(?:jr|sr)\b)|&|\/|\band\b)\s*/i;

/** The pickers an artist credit names, as connectome_graph.py's credited(): the whole credit, then each name in it, that is a picker's. */
function credited( artist, byName ) {
	const s = String( artist || '' ).trim();
	const ids = ( s ? [ s, ...s.split( CREDIT_SPLIT ) ] : [] ).map( ( x ) => byName.get( x.trim().toLowerCase() ) ).filter( ( x ) => x !== undefined );
	return [ ...new Set( ids ) ];
}

/**
 * The pieces: what a circle is when the graph is turned inside out. A show; a record; and, where the sources
 * say who is on which track of a record, each such track. A record or a show is its own number in music; the
 * tracks come after. A picker's pieces (on) are the shows they're on, the tracks they're on, and a record whole
 * only where no source says which of its tracks they're on.
 *
 * One night is one piece, however many tapers taped it: two tapes of the same band on the same date are folded
 * into the first (whole says which piece a record or a show is; also, the other tapes of a night).
 */
function pieces( g, people, music ) {
	const all = music.map( ( m ) => ( { id: m.id, kind: m.kind === 'show' ? 'show' : 'record', m: m.id, song: '', also: [],
		cast: new Set( m.cast.map( ( c ) => c[ 0 ] ) ) } ) );
	const whole = music.map( ( m ) => m.id ), nights = new Map();
	for ( const m of music ) {
		const night = m.kind === 'show' && m.artist && m.date ? m.artist + '\n' + m.date : '';
		if ( night && nights.has( night ) ) {
			whole[ m.id ] = nights.get( night );
			all[ whole[ m.id ] ].also.push( m.id );
			all[ m.id ].cast.forEach( ( who ) => all[ whole[ m.id ] ].cast.add( who ) );
			all[ m.id ].cast = new Set();
		} else if ( night ) {
			nights.set( night, m.id );
		}
	}
	const trackOf = new Map();
	for ( const [ a, b, evs ] of g.ties ) {
		for ( const [ m, how, , songs ] of evs ) {
			all[ whole[ m ] ].cast.add( a ).add( b );
			if ( how !== TRACK || music[ m ].kind === 'show' ) {
				continue;                                      // a show is one piece, whoever sat in on which song
			}
			for ( const song of songs || [] ) {
				const key = m + '\n' + song;
				if ( !trackOf.has( key ) ) {
					trackOf.set( key, all.length );
					all.push( { id: all.length, kind: 'track', m, song, cast: new Set() } );
				}
				all[ trackOf.get( key ) ].cast.add( a ).add( b );
			}
		}
	}
	const on = people.map( () => [] );
	const tracked = new Set();
	for ( const p of all ) {
		p.cast = [ ...p.cast ].sort( ( x, y ) => x - y );
		if ( p.kind === 'track' ) {
			for ( const who of p.cast ) {
				on[ who ].push( p.id );
				tracked.add( who + ':' + p.m );
			}
		}
	}
	for ( const p of all ) {
		if ( p.kind !== 'track' ) {
			for ( const who of p.cast ) {
				if ( !tracked.has( who + ':' + p.m ) ) {
					on[ who ].push( p.id );
				}
			}
		}
	}
	return { pieces: all, trackOf, whole, on };
}

/**
 * Roughly when, for putting the newest first and for nothing else: sources write dates their own ways (a day,
 * a year, "3 April, 2024", and cryptograss's shows by Ethereum block). Never shown; -Infinity when it can't tell.
 */
export function roughly( date ) {
	const s = String( date || '' ).trim();
	let m = /^block (\d+)$/.exec( s );
	if ( m ) {
		const n = +m[ 1 ];                               // 12 seconds a block since the merge; about 13.3 before it
		return n >= 15537394 ? 1663224179 + ( n - 15537394 ) * 12 : 1438269973 + n * 13.3;
	}
	// a year alone from its first day, and so what Discogs doesn't know and writes as 00: "2024-05-00", "2024-00-00"
	const t = Date.parse( /^\d{4}$/.test( s ) ? s + '-01-01' : s.replace( /^(\d{4}-\d{2})-00$/, '$1-01' ).replace( /^(\d{4})-00-01$/, '$1-01-01' ) );
	if ( !isNaN( t ) ) {
		return t / 1000;
	}
	m = /\b(1[89]|20)\d\d\b/.exec( s );
	return m ? Date.parse( m[ 0 ] + '-01-01' ) / 1000 : -Infinity;
}

/**
 * Which kind of connection comes first, wherever it is decided what to show (Justin, #connectome, 15 Nov 2026):
 * first the studio tracks that are Permanent Releases (Creative Commons, deadhead-compatible); then the shows
 * that are; then the studio tracks that are Full Releases (DRM-free); then the other shows. After those, what he
 * didn't name: a studio track not known to be DRM-free, and last a record two only share, never a track of it.
 *
 * Among the Full studio tracks, one that plays here comes before one a source only lists (Justin, #connectome, 19 Dec
 * 2026, 23:25Z, of what is left where nothing is copyleft: first the releases "which have a Great78 release. These
 * are still listenable", then those with "a physical release - we still call these DRM-free, and also releases
 * which are direct-to-DRM-free but which we don't have a way to play yet (eg, bandcamp)"; "these are also in order of
 * priority"). So a side of a 78 off archive.org, or a track of ours with no licence stated, stands a half step over
 * a CD on Discogs: over every other show still, and under every Permanent thing.
 *
 * m: a record or a show; how: TRACK, STAGE or RECORD. The higher, the sooner.
 */
export function standing( m, how ) {
	if ( how < STAGE ) {
		return 0;
	}
	const show = m.kind === 'show';
	if ( m.tier === PERMANENT ) {
		return show ? 4 : 5;
	}
	return show ? 2 : ( m.tier === FULL ? ( plays( m ) ? 3.5 : 3 ) : 1 );
}

/**
 * What colour a connection is drawn in (Justin, #connectome, 27 Nov 2026, 23:20Z: "let's add more colors to
 * differentiate the various types of connection. Make sure that the prominence still holds according to priority").
 * One for each of the four kinds he ranked, in his order, each drawn a little lighter than the one before:
 *
 *   'pt'  a Permanent studio track    gold
 *   'ps'  a Permanent show            green (ember until 28 Nov 2026, 00:52Z: "let's use green instead of ember")
 *   'ft'  a Full studio track         blue
 *   'fs'  a Full show                 ink
 *   't0'  the rest: a track or a show not known to be free, or a record two are only both on: dotted, as before
 *
 * Gold still means Permanent and nothing else; green is the Permanent Release that is a night and not a cut.
 *
 * And two for a tie that is a record and no more (tieShade), since Justin, #connectome, 2 Dec 2026, 20:52Z: "it's
 * mostly OK to show a connection between pickers across a record, even if we don't know whether they appeared
 * together on any given track. We just need to make sure that we are transparent about that, and of course we'll
 * want it to be a lower priority than confirmed track co-apperaance":
 *
 *   'pr'  on a Permanent record together, no source saying on which track    gold, dashed
 *   'fr'  on a Full record together, the same                               blue, dashed
 *
 * Dashed is the transparency: the record's colour says how free it is, and the dashes that nobody has said the two
 * are on one track of it. Such a tie comes after every tie of playing together, whatever its colour (loudness).
 */
export function shade( m, how ) {
	if ( how === PRESUMED ) {
		return 'pd';                                               // presumed: never gold, never green (PRESUMED)
	}
	if ( how < STAGE || m.tier < FULL ) {
		return 't0';
	}
	const show = m.kind === 'show';
	return m.tier === PERMANENT ? ( show ? 'ps' : 'pt' ) : ( show ? 'fs' : 'ft' );
}

/**
 * How a tape was made, in words, by graph.json's `taped` (tools/connectome_graph.py, tapes): what its taper wrote as its
 * `source` says the sound came off the soundboard, off a matrix of the board and microphones, off the air, or through
 * microphones. A tape whose source says none of them, or says nothing, has no letter and no word.
 */
export const TAPED = { b: 'off the soundboard', x: 'as a matrix of board and room', a: 'off the air', m: 'with microphones' };

/** Is this a show whose own tape came off the soundboard, by its taper's word? */
export function offBoard( m ) {
	return !!m && m.kind === 'show' && m.taped === 'b';
}

/**
 * Is a night drawn the soundboard's green (Justin, #connectome, 27 Dec 2026, 19:37Z: "If a show is from a soundboard,
 * I even think it makes sense for to be a subtly different color, maybe more yellowish green?"): a Permanent show,
 * one of whose tapes came off the board. A night is drawn by its best tape (11 Dec 2026), and so by its board tape
 * where it has one beside a taper's from the room. Only green is made yellower: a Full show stays ink.
 */
export function boardNight( G, piece ) {
	if ( !piece || piece.kind !== 'show' || !G.music[ piece.m ] || G.music[ piece.m ].tier !== PERMANENT ) {
		return false;
	}
	return [ piece.m, ...( piece.also || [] ) ].some( ( m ) => offBoard( G.music[ m ] ) );
}

/**
 * Is a whole tie's green the soundboard's: it is green (tieShade), and one of the Permanent shows the two share is off
 * the board. As a night is drawn by its best tape, a tie is by the best of its nights.
 */
export function boardTie( tie, music ) {
	return tieShade( tie, music ) === 'ps' &&
		( tie.ev || [] ).some( ( e ) => e.how >= STAGE && shade( music[ e.m ], e.how ) === 'ps' && offBoard( music[ e.m ] ) );
}

/**
 * A night's tapes, the best first: off the board, a matrix, off the air, microphones, then the ones that don't say; as
 * they stand in the graph within each. What a night is drawn by, and whose words its card leads with.
 */
export function tapesBest( G, piece ) {
	const rank = ( m ) => ( ( Object.keys( TAPED ).indexOf( G.music[ m ] && G.music[ m ].taped ) + 1 ) || 9 );
	return [ piece.m, ...( piece.also || [] ) ].filter( ( m ) => G.music[ m ] ).map( ( m, i ) => [ rank( m ), i, m ] )
		.sort( ( a, b ) => a[ 0 ] - b[ 0 ] || a[ 1 ] - b[ 1 ] ).map( ( x ) => x[ 2 ] );
}

/**
 * How a night was taped, for its card: "taped off the soundboard"; a night of several tapes by its best, and how many
 * there are ("3 tapes, one off the soundboard"). '' where no tape of it says.
 */
export function tapedSays( G, piece ) {
	const tapes = tapesBest( G, piece ), way = tapes.length ? TAPED[ G.music[ tapes[ 0 ] ].taped ] : '';
	return !way ? '' : tapes.length > 1 ? tapes.length + ' tapes, one ' + way : 'taped ' + way;
}

/** A taper by name, as a tape's form has them: no way to write to them, and '' where the form says nobody. */
export function taperName( words ) {
	const mail = /\S+(?:@|\(at\)|\[at\]|_a_t_|AT)\S+(?:\.|dot|DOT)\w{2,}\S*/;
	const s = String( words || '' ).replace( /[<({[][^>)}\]]*[>)}\]]/g, ( x ) => ( mail.test( x ) ? '' : x ) ).replace( mail, '' ).replace( / at \S+dot\S+/i, '' )
		.replace( /\s+/g, ' ' ).replace( /^[\s,;:/-]+|[\s,;:/-]+$/g, '' );
	return / > /.test( s ) || /^(?:unknown|none|n\/?a|anonymous|[?.\s]*)$/i.test( s ) ? '' : s;   // " > ": the gear, in the wrong box
}

/**
 * How a night was taped and by whom, for the line under its name on the graph, the fullest first and each shorter than
 * the last, for the drawing to take what it has room for: "taped with microphones by Craig Taraszki", "taped with
 * microphones", "mics". By its best tape (tapesBest), whose taper it names and nobody else's. all: tapes.json, or null
 * before it comes. [] where no tape of the night says.
 *
 * It was in the show's card alone, which most shows open only at a press on the tape (Justin, #connectome, 28 Dec
 * 2026, 21:24Z: "I'm still not seeing provenance data").
 */
const TAPED_GRAPH = { b: [ 'taped off the soundboard', 'soundboard' ], x: [ 'a matrix tape', 'matrix' ], a: [ 'taped off the air', 'off the air' ], m: [ 'taped with microphones', 'mics' ] };
export function tapedOnGraph( G, piece, all ) {
	const said = ( m ) => ( all && all[ G.music[ m ].key ] ) || [];
	const tapes = tapesBest( G, piece ), best = tapes.find( ( m ) => G.music[ m ].taped || said( m ).some( Boolean ) );
	if ( best === undefined ) {
		return [];
	}
	const [ full, short ] = TAPED_GRAPH[ G.music[ best ].taped ] || [ '', '' ], by = taperName( said( best )[ 2 ] );
	return [ by ? ( full || 'taped' ) + ' by ' + by : '', full, short, full ? '' : 'how it was taped' ].filter( Boolean );
}

/**
 * A whole tie's colour: that of whatever the two share that comes first (a Permanent track, a Permanent show, a Full
 * track, a Full show). A line made for a view with
 * nothing behind it but a tier (a spoke of a show, of a song) says with `show` which it is; one that says nothing is
 * drawn as a track was.
 */
export function tieShade( tie, music ) {
	if ( !tie ) {
		return 't0';
	}
	if ( !tie.played && ( tie.presumed || ( tie.eras || [] ).length ) && !tie.looseRecords ) {   // a band's page and no more: dash and dot, in ink
		return 'pd';
	}
	if ( !tie.played ) {                                           // a record shared and no more: its colour, dashed
		return tie.tier === PERMANENT ? 'pr' : tie.tier === FULL ? 'fr' : 't0';
	}
	const of = ( tie.ev || [] ).filter( ( e ) => e.how >= STAGE ).map( ( e ) => shade( music[ e.m ], e.how ) );
	if ( of.length ) {
		return [ 'pt', 'ps', 'ft', 'fs', 't0' ].find( ( x ) => of.includes( x ) );        // the order they come first in
	}
	return tie.tier === PERMANENT ? ( tie.show ? 'ps' : 'pt' ) : tie.tier === FULL ? ( tie.show ? 'fs' : 'ft' ) : 't0';
}

/**
 * The colour of several ties run as one line: a trunk's stretch at the end where no one show or record joins all of
 * its pickers to that end, so that it says nothing (pairScene). It is the colour of the tie among them that comes
 * last, so the line claims no more than every one of them has. Until 18 Dec 2026 such a line was handed to tieShade
 * with a tier and nothing in it, and was "drawn as a track was": gold from Billy Strings to three pickers he has
 * shared stages with and no studio track, whose own lines on from the fork are green (Justin, #connectome,
 * 23:25Z: "why is the leftmost part of it orange?").
 */
export function bundleShade( ties, music ) {
	const of = ties.map( ( t ) => tieShade( t, music ) );
	return [ 't0', 'pd', 'fr', 'pr', 'fs', 'ft', 'ps', 'pt' ].find( ( x ) => of.includes( x ) ) || 't0';
}

/**
 * Seats kept out of a name's row (Justin, #connectome, 28 Nov 2026, 00:51Z: "Dee's and Geoff are kinda smushed
 * together"): a point standing in the row a name is written on, nearer the name's middle than its end and `off`
 * more, is moved out past that end on its own side; where the frame has no room there, up over the row or down
 * under it, whichever it was nearer. Moves the points given, and returns how many it moved.
 *
 * row: { x, half, y1, y2 }, the name's middle, half its width as written, and the row's top and bottom.
 */
export function clearRow( points, row, off, frame ) {
	let moved = 0;
	for ( const p of points ) {
		if ( p.y > row.y1 - 16 && p.y < row.y2 + 16 && Math.abs( p.x - row.x ) < row.half + off ) {
			const x = row.x + ( p.x >= row.x ? 1 : -1 ) * ( row.half + off );
			if ( x >= 50 && x <= frame.W - 50 ) {
				p.x = Math.round( x );
			} else {
				p.y = Math.round( p.y < ( row.y1 + row.y2 ) / 2 ? Math.max( 40, row.y1 - 18 ) : Math.min( frame.H - 40, row.y2 + 18 ) );
			}
			moved++;
		}
	}
	return moved;
}

/** A piece's standing: a track's or a show's own; a record whole, where no source says who is on which track, after them all. */
export function pieceStanding( G, piece ) {
	const m = G.music[ piece.m ];
	return piece.kind === 'record' ? 0.2 * m.tier : standing( m, piece.kind === 'show' ? STAGE : TRACK );
}

/*
 * Set stones break ties (Justin, #connectome, 22 Nov 2026, 20:12Z: "Set Stones need to be a tie-break in
 * Cryptograss:Bacon graphs/Priority"): of two things at the same step of the order, the one more set stones were
 * bought at comes first; of two ties at the same step, the one whose shows carry more stones. Then as before.
 */
function byProminence( music ) {
	return ( x, y ) => ( standing( music[ y.m ], y.how ) - standing( music[ x.m ], x.how ) ) ||
		( ( music[ y.m ].stones || 0 ) - ( music[ x.m ].stones || 0 ) ) ||
		( music[ y.m ].tier - music[ x.m ].tier ) ||
		( roughly( music[ y.m ].date ) - roughly( music[ x.m ].date ) || 0 ) ||
		( x.m - y.m );
}

/*
 * A lens the reader can turn on (Justin, #connectome, 29 Nov 2026, 23:28Z: "Let's have a checkbox, \"emphasize
 * folkways\" (we'll eventually want to do this for dead-lineage as well)"). With one on, a tie two pickers have by
 * playing on something the lens takes in comes before every tie that hasn't: in which ways across are drawn, who is
 * named, and what a line says. The order of the rest is the one it always is. A lens is a test on a piece's key, so
 * another is one line here.
 */
export const LENSES = {
	fw: { label: 'emphasize Folkways', takes: ( key ) => String( key || '' ).indexOf( 'folkways:' ) === 0 }
};
let LENS = null;

/** Turn a lens on (its name in LENSES) or off (anything else); returns the one on, or null. */
export function lens( name ) {
	if ( name !== undefined ) {
		LENS = Object.prototype.hasOwnProperty.call( LENSES, name ) ? name : null;
	}
	return LENS;
}

/** Whether a tie is one the lens on takes in: something the two played on together. */
export function inTie( tie ) {
	return !!LENS && !!tie && !!tie.lenses && tie.lenses.includes( LENS );
}

/** Whether the lens on takes in this piece of music (a G.music entry); false with none on. */
export function inLens( m ) {
	return !!LENS && !!m && LENSES[ LENS ].takes( m.key );
}

/** Everything two pickers share, added up. */
export function summarize( a, b, ev, music ) {
	ev.sort( byProminence( music ) );
	const t = { a, b, ev, w: 0, loose: 0, eff: 0, times: 0, shows: 0, records: 0, tracks: 0, looseRecords: 0, presumed: 0, eras: [], tier: UNKNOWN,
		rank: 0, played: false, stones: 0 };
	let bestLoose = UNKNOWN;
	for ( const e of ev ) {
		const m = music[ e.m ];
		if ( e.how >= STAGE ) {
			t.w += e.w;
			t.eff += e.w * BOOST[ m.tier ];
			t.times++;
			if ( m.kind === 'show' ) {
				t.shows++;
			} else {
				t.records++;
				t.tracks += e.songs.length;
			}
			t.tier = Math.max( t.tier, m.tier );
			t.rank = Math.max( t.rank, standing( m, e.how ) );
			t.stones += m.stones || 0;
		} else {
			t.loose += e.w;
			t.eff += LOOSE * e.w * BOOST[ m.tier ];
			if ( e.how === PRESUMED && isEra( m ) ) {
				t.eras.push( m.title || m.key );                  // in one lineup of a band, by its page (isEra)
			} else if ( e.how === PRESUMED ) {
				t.presumed++;                                      // a show, presumed (PRESUMED): no record shared
			} else {
				t.looseRecords++;
			}
			bestLoose = Math.max( bestLoose, m.tier );
		}
	}
	t.played = t.times > 0;
	if ( !t.played ) {
		t.tier = bestLoose;
	}
	// the lenses that take in something they played on together (see LENSES)
	t.lenses = Object.keys( LENSES ).filter( ( k ) => ev.some( ( e ) => e.how >= STAGE && LENSES[ k ].takes( music[ e.m ].key ) ) );
	return t;
}

/**
 * How loud a tie is, wherever it's decided who gets named. Playing together comes before only sharing a record;
 * then the best standing of anything the two share (see standing: a Permanent studio track, a Permanent show, a
 * Full studio track, another show, in that order: Justin, #connectome, 15 Nov 2026), however much there is of
 * the rest; then the set stones bought where they played together (the tie-break, byProminence); then how much
 * of it, by eff. Two who only share a record: the freest such record first. With a lens on (see LENSES), a tie it
 * takes in comes before all of that.
 */
export function loudness( tie ) {
	return ( inTie( tie ) ? 1e9 : 0 ) + tie.rank * 1e6 + ( tie.played ? 0 : tie.tier * 1e5 ) + Math.min( tie.stones || 0, 9 ) * 1e4 + Math.min( tie.eff, 9e3 );
}

/**
 * A name without its accents, as somebody types it who hasn't them on their keyboard: "Béla Fleck" is "Bela Fleck"
 * (Justin, #connectome, 16 Dec 2026, 23:12Z: "can we have plain characters also match for characters with
 * diacritics?"). Its case stays. Rabbithole's search box compares names so (its wiki/search.js words()). Pure.
 */
export function plain( name ) {
	return String( name || '' ).normalize( 'NFD' ).replace( /[\u0300-\u036f]/g, '' ).normalize( 'NFC' );
}

/** A name as a box compares it: without accents, case or the spaces around it. Pure. */
export function folded( name ) {
	return plain( name ).trim().toLowerCase();
}

/**
 * Names by folded(), each to what it names; null where two of them fold alike ("Ondra Kozák" and "Ondra Kozak"
 * are two pickers in the graph), so that a name typed plain finds nobody rather than the wrong one. Pure.
 *
 * @param {Array<[string, *]>} named [name, what it names] pairs.
 * @return {Map<string, *>}
 */
export function foldedNames( named ) {
	const out = new Map();
	for ( const [ name, what ] of named ) {
		const key = folded( name );
		out.set( key, out.has( key ) && out.get( key ) !== what ? null : what );
	}
	return out;
}

/** A picker by name: as the graph spells it, in any case; else as typed without accents, where that is one picker. */
export function find( G, name ) {
	const id = G.byName.get( String( name || '' ).trim().toLowerCase() );
	if ( id !== undefined ) {
		return id;
	}
	const plainly = G.byFolded ? G.byFolded.get( folded( name ) ) : undefined;
	return plainly === undefined || plainly === null ? null : plainly;
}

/** The pickers someone has played with (or, with loose, also shared a record with), the loudest first. */
export function company( G, id, loose = false ) {
	const out = [];
	for ( const [ o, tie ] of G.adj[ id ] ) {
		if ( tie.played || loose ) {
			out.push( { id: o, tie } );
		}
	}
	return out.sort( ( x, y ) => ( loudness( y.tie ) - loudness( x.tie ) ) || ( y.tie.w - x.tie.w ) ||
		G.people[ x.id ].name.localeCompare( G.people[ y.id ].name ) );
}

/**
 * What playing together weighs in a picker's "Played most with" (playedMost): Justin's own rule, off the list of the
 * Immutable String Band (arthel, src/build_logic/primary_builder.js: "Since studio versions happen more rarely but are
 * heard many times, we weigh them much more strongly"), taken for this one by Justin, #connectome, 23 Dec 2026, 16:58Z.
 * A show 1 and a studio track 3; half again for who has done both; a quarter more for who has done more than five of
 * each. A track that isn't copyleft is half of one that is: "to give priority to public domain among them, since
 * they're easier for us to play" (15:59Z).
 */
export const PLAYED = { show: 1, free: 3, other: 1.5, both: 1.5, many: 1.25, past: 5 };

/**
 * What a tie weighs so: a night once, however many tapes there are of it; each track, on each record it's on. Nothing
 * for a record two only share, or a night one is presumed at. { shows, free, other, sum, both, many, weight }. Pure.
 */
export function playedWeight( G, tie ) {
	const nights = new Set();
	let free = 0, other = 0;
	for ( const e of tie.ev ) {
		const m = G.music[ e.m ];
		if ( e.how < STAGE ) {
			continue;
		}
		if ( m.kind === 'show' ) {
			nights.add( G.whole[ e.m ] === undefined ? 'm' + e.m : G.whole[ e.m ] );
		} else if ( m.tier === PERMANENT ) {
			free += e.songs.length || 1;
		} else {
			other += e.songs.length || 1;
		}
	}
	const shows = nights.size, tracks = free + other;
	const sum = shows * PLAYED.show + free * PLAYED.free + other * PLAYED.other;
	const both = shows > 0 && tracks > 0, many = shows > PLAYED.past && tracks > PLAYED.past;
	return { shows, free, other, sum, both, many, weight: sum * ( both ? PLAYED.both : 1 ) * ( many ? PLAYED.many : 1 ) };
}

/**
 * Who a picker has played with most: company(), by how much of it there is (playedWeight) and not by how free the best
 * of it is. Only for the lists that say "Played most with"; who the graph names and seats, and the ways across, go by
 * company() as before. What a lens takes in still comes first; of equals, company()'s order. [{ id, tie, w }]
 *
 * raw: graph.json as read, all of it, where G is only the part shown first (shownPart). The pickers are G's, and what
 * they have done together is weighed whole: East Nash Grass's CDs are Defective Releases, and with only their shows
 * counted Maddie Denton came seventh on Cory Walker's list. A piece's number is the same in both.
 */
export function playedMost( G, id, raw = null ) {
	const all = new Map();
	for ( const [ a, b, evs ] of !raw ? [] : raw[ PACKED ] ? tiesOf( raw, { of: id } ) : raw.ties ) {
		if ( a === id || b === id ) {
			all.set( a === id ? b : a, { ev: evs.map( ( [ m, how, , songs ] ) => ( { m, how, songs: songs || [] } ) ) } );
		}
	}
	return company( G, id ).map( ( c ) => Object.assign( { w: playedWeight( G, all.get( c.id ) || c.tie ) }, c ) )
		.sort( ( x, y ) => ( inTie( y.tie ) - inTie( x.tie ) ) || ( y.w.weight - x.w.weight ) );
}

/** A number as a person writes it, to the half and the quarter: 1.5 is "1½". A weight is said whole (weightSaid). */
const halves = ( n ) => {
	const whole = Math.floor( n ), part = { 0.25: '\u00bc', 0.5: '\u00bd', 0.75: '\u00be' }[ n - whole ];
	return part ? ( whole || '' ) + part : String( n );
};

/** One of them, in words, for a name's tooltip: what the two have done together, and the sum it makes. */
export function weightSaid( w ) {
	const has = [ w.shows ? plural( w.shows, 'show' ) : '', w.free ? plural( w.free, 'copyleft studio track' ) : '',
		w.other ? plural( w.other, w.free ? 'other studio track' : 'studio track' ) : '' ].filter( Boolean );
	const sum = [ w.shows ? String( w.shows ) : '', w.free ? w.free + ' \u00d7 ' + halves( PLAYED.free ) : '',
		w.other ? w.other + ' \u00d7 ' + halves( PLAYED.other ) : '' ].filter( Boolean );
	const times = [ w.both ? '\u00d7 ' + halves( PLAYED.both ) + ' for both shows and tracks' : '',
		w.many ? '\u00d7 ' + halves( PLAYED.many ) + ' for more than five of each' : '' ].filter( Boolean );
	return ( has.length > 1 ? has.slice( 0, -1 ).join( ', ' ) + ' and ' : '' ) + has[ has.length - 1 ] + ' together.\nWeight ' +
		( Number.isInteger( w.weight ) ? '' : 'about ' ) + Math.round( w.weight ) + ': ' +
		( times.length && sum.length > 1 ? '(' + sum.join( ' + ' ) + ')' : sum.join( ' + ' ) ) + ( times.length ? ' ' + times.join( ', ' ) : '' ) + '.';
}

/** And the rule itself, for the list's own tooltip. */
export const PLAYED_SAYS = 'In order of weight: a show counts ' + halves( PLAYED.show ) + ', a copyleft studio track ' + halves( PLAYED.free ) +
	', any other studio track ' + halves( PLAYED.other ) + '. Those with both shows and tracks get \u00d7 ' + halves( PLAYED.both ) +
	', and with more than five of each, \u00d7 ' + halves( PLAYED.many ) + ' more. Defective Releases count too, drawn or not.';

/** How many a picker has played with, at least, for the graph to open on them (see landable). */
export const LANDING_COMPANY = 6;

/**
 * Who the graph may open on when the address names nothing (Justin, #connectome, 18 Nov 2026: "as much as I love
 * Jason, let's not always start with him. Just pick a random person with: Six or more direct connections; At least
 * one permanent release studio appearance"): whoever has played with six or more and is on a track, or on a record
 * where no source says which track, that's a Permanent Release. A show doesn't count, however free.
 */
export function landable( G ) {
	const out = [];
	G.people.forEach( ( p, i ) => {
		const studio = G.on[ i ].some( ( pc ) => G.pieces[ pc ].kind !== 'show' && G.music[ G.pieces[ pc ].m ].tier === PERMANENT );
		if ( studio && company( G, i ).length >= LANDING_COMPANY ) {
			out.push( i );
		}
	} );
	return out;
}

/**
 * What to say of an address that named nothing the graph knows, with `name` drawn in its place. A wiki page's own
 * key (m=wiki:Show:…, as Template:Show's link writes it) names a page, and a show page is new to the graph more often
 * than it is wrong: the store reads one at the next build after a person has verified who was on its stage.
 */
export function astray( asked, name ) {
	const show = /^wiki:Show:/i.test( asked ) ? asked.slice( 5 ).replace( /_/g, ' ' ) : '';
	return show ? `The graph hasn't read the show page “${ show }” yet. It reads one at the next build after a person has verified who was on stage: a few minutes. Here is ${ name } instead.` :
		`The connectome doesn't know “${ asked }” yet. Here is ${ name } instead.`;
}

/**
 * Where the graph opens when the address names nothing: one of landable()'s, picked at random each time. Where there
 * is nobody such (a small kept graph), whoever with a page has played with the most, as it was until 18 Nov 2026.
 * The featured pickers are set aside (Justin, #connectome, 15 Nov 2026). rand: Math.random, but for the tests.
 */
export function landing( G, rand = Math.random ) {
	const pool = landable( G );
	if ( pool.length ) {
		return pool[ Math.min( pool.length - 1, Math.floor( rand() * pool.length ) ) ];
	}
	let best = 0, most = -1;
	G.people.forEach( ( p, i ) => {
		const n = p.page ? company( G, i ).length : -1;
		if ( n > most ) {
			best = i;
			most = n;
		}
	} );
	return best;
}

/**
 * A picker's company in the order a view names them, a few to a record or a show (Justin, #connectome, 15 Nov 2026:
 * "Priority list as described above, but only at most two 1-hop connections from any given record or show, unless
 * there are no other connecting objects available"). Down the company by what comes first (standing()), each goes by
 * the best thing they share with the middle that hasn't already brought in `cap` others; one whose every shared
 * record and show is full waits, and those waiting come after everyone else, in their own order, so they're named
 * only when nobody else is left to name. The first `fixed` (those the reader came by) stay first, as they are, and
 * count toward the cap. Each is returned with `by`: the entry they're named by (none, for those who waited).
 *
 * Who comes in by a song (Justin, #connectome, 15 Nov 2026, 07:29Z: "When examining who to show at the other end of
 * a link, in the case of a Song, prioritize in this order: 1. the recording artist who made it, 2. the song writer if
 * they're on the track, 3. another person from the ensemble if 1 and 2 already exist in the constellation"): of
 * those who'd come in by one record as near the front as each other, its artist first, then the song's writer, so
 * the first of a record's places is never given to a sideman while the one who made it waits.
 */
export function fewPer( G, comp, cap = 2, fixed = 0 ) {
	const used = new Map(), out = [];
	const take = ( c, e ) => {
		if ( e ) {
			used.set( e.m, ( used.get( e.m ) || 0 ) + 1 );
		}
		out.push( Object.assign( {}, c, { by: e } ) );
	};
	const best = ( c ) => {                                       // the first by standing of what they share that has room
		let at = null, high = -1, mine = 3;                          // of equals, one whose song it is (claim())
		for ( const e of c.tie.ev ) {
			const s = ( used.get( e.m ) || 0 ) < cap ? standing( G.music[ e.m ], e.how ) : -1;
			const k = s >= 0 ? claim( G, c.id, e ) : 3;
			if ( s > high || ( s === high && k < mine ) ) {
				at = e;
				high = s;
				mine = k;
			}
		}
		return { at, high, mine };
	};
	comp.slice( 0, fixed ).forEach( ( c ) => take( c, c.tie.ev.reduce( ( x, e ) => ( standing( G.music[ e.m ], e.how ) >
		standing( G.music[ x.m ], x.how ) ? e : x ), c.tie.ev[ 0 ] ) ) );
	const left = comp.slice( fixed );
	for ( ;; ) {
		let pick = -1, by = null, high = -1, mine = 3;
		left.forEach( ( c, i ) => {
			const b = best( c );
			// of equals, the song's recording artist, then its writer (Justin, 07:29Z); then the first in the company's own order
			if ( b.high > high || ( b.high === high && b.high >= 0 && b.mine < mine ) ) {
				pick = i;
				by = b.at;
				high = b.high;
				mine = b.mine;
			}
		} );
		if ( pick < 0 ) {
			break;
		}
		take( left.splice( pick, 1 )[ 0 ], by );
	}
	return out.concat( left.map( ( c ) => Object.assign( {}, c, { by: undefined } ) ) );
}

/**
 * Another turn of a picker's company (Justin, #connectome, 15 Nov 2026: "a button to cycle connections"): those
 * the reader came by stay first (`kept` of them), and the rest come round `per` at a time, so turn 1 names the
 * next `per` of them, and so on round to the start. Returns the ring in its new order.
 */
export function turned( ring, kept, per, turn ) {
	const rest = ring.slice( kept );
	if ( !turn || per <= 0 || rest.length <= per ) {
		return ring;
	}
	const k = ( turn * per ) % rest.length;
	return ring.slice( 0, kept ).concat( rest.slice( k ), rest.slice( 0, k ) );
}

/**
 * Who both have played with, other than each other: the two-hop routes between them. A route is as free as its
 * less free leg, and as strong as its weaker one. Those who played with both come first, and one who only shares
 * a record with either comes after; then the freest routes, so one that's Permanent on both legs is never passed
 * over for one with a CD in it; then the strongest; and of two as strong, the one closer on its other leg.
 */
export function mutuals( G, a, b ) {
	const out = [];
	const [ small, big ] = G.adj[ a ].size <= G.adj[ b ].size ? [ a, b ] : [ b, a ];
	for ( const [ c, t1 ] of G.adj[ small ] ) {
		if ( c === a || c === b ) {
			continue;
		}
		const t2 = G.adj[ big ].get( c );
		if ( !t2 ) {
			continue;
		}
		const [ ta, tb ] = small === a ? [ t1, t2 ] : [ t2, t1 ];
		out.push( { id: c, ta, tb, played: ta.played && tb.played, legs: ( ta.played ? 1 : 0 ) + ( tb.played ? 1 : 0 ),
			eff: Math.min( ta.eff, tb.eff ), both: ta.eff + tb.eff, w: Math.min( ta.w || LOOSE * ta.loose, tb.w || LOOSE * tb.loose ),
			tier: Math.min( ta.tier, tb.tier ), rank: Math.min( ta.rank, tb.rank ) } );
	}
	return out.sort( ( x, y ) => ( y.legs - x.legs ) || ( y.rank - x.rank ) || ( y.tier - x.tier ) || ( y.eff - x.eff ) || ( y.both - x.both ) ||
		( y.w - x.w ) || G.people[ x.id ].name.localeCompare( G.people[ y.id ].name ) );
}

/**
 * Those of the mutuals who share one show or record with an end, in groups: a way across drawn once for all of
 * them, not once each (Justin, #connectome, 21 Nov 2026, 01:56Z: "Make this a single line emerging from one side,
 * then have a pill for the show, and then have it branch into the three (or more) common pickers that the two ends
 * of the rainbow share, and then back into one line (with another fully shared pill, if one is available)
 * connecting all the way to the other picker").
 *
 * mutuals: as mutuals() gives them ({ id, ta, tb }), loudest first. The biggest group goes first: of every show or
 * record that `min` or more of them share with one end, the one the most share, and of two as many the one that
 * comes first (standing(): a Permanent track, a Permanent show, ...); then the same among those left. A group is
 * at most `most` strong, its loudest; the rest of its company are left, and are not gathered again under that
 * piece. Each piece is said once: one a group goes by, or says at its far end, is no other group's.
 *
 * crews: the bands among them (hopBands), each to be a group of its own before the rest are gathered, by a show or a
 * record billed to that band (Justin, #connectome, 29 Dec 2026, 20:53Z, of Jason Carter to Ronnie McCoury: "they were
 * in Travelin' McCourys and Del McCoury band together for years, and everybody else in that band ... is already on
 * this chart. Not seeing the band name(s) is a bit odd"): the biggest group took Del McCoury with two of the
 * Travelin' McCourys, and so was neither band. ends: the two all this is between.
 *
 * Returns { groups: [ { side: 'a' | 'b' (the end its piece is shared with), m (the piece, in G.music), say (what
 * to call it, as an entry of a tie: the record, with its one song where all of them share just the one), members: [mutual],
 * far: null | { m, say } (another piece every one of them shares with the other end), same (all of them share
 * the group's own piece with the other end too: one stage, or one record, with both) } ], left: [mutual] }.
 */
export function trunks( G, mutuals, { min = 2, most = 6, not = [], crews = [], ends = [] } = {} ) {
	const said = new Set( not ), done = new Set();              // pieces said; and ( side, piece ) once gathered
	const sayOf = ( m, evs ) => {
		const tracks = evs.every( ( e ) => e.how === TRACK && e.songs.length );
		const common = tracks ? evs[ 0 ].songs.filter( ( song ) => evs.every( ( e ) => e.songs.includes( song ) ) ) : [];
		const how = Math.min( ...evs.map( ( e ) => e.how ) );
		return common.length === 1 ? asRecord( G, { m, how: TRACK, songs: common } ) : { m, how: how >= STAGE ? STAGE : RECORD, songs: [] };
	};
	const first = ( x, y ) => ( y.n - x.n ) || ( y.rank - x.rank ) || ( G.music[ y.m ].tier - G.music[ x.m ].tier ) || ( x.side < y.side ? -1 : x.side > y.side ? 1 : 0 ) || ( x.m - y.m );
	const groups = [];
	let left = mutuals.slice();
	const gather = ( list, crew ) => {                           // the biggest group of a list, taken out of those left; false for none
		const by = new Map();
		for ( const x of list ) {
			for ( const [ side, t ] of [ [ 'a', x.ta ], [ 'b', x.tb ] ] ) {
				for ( const e of t.ev ) {
					const key = side + e.m;
					if ( said.has( e.m ) || done.has( key ) || ( crew && billedBand( G, e.m ) !== crew.band ) ) {
						continue;
					}
					if ( !by.has( key ) ) {
						by.set( key, { side, m: e.m, members: [], evs: [] } );
					}
					const c = by.get( key );
					if ( c.members[ c.members.length - 1 ] !== x ) {         // a tie may hold a record twice over (a track, and the record whole)
						c.members.push( x );
						c.evs.push( e );
					}
				}
			}
		}
		const cands = [ ...by.values() ].filter( ( c ) => c.members.length >= min ).map( ( c ) => Object.assign( c, { n: Math.min( most, c.members.length ),
			rank: standing( G.music[ c.m ], Math.min( ...c.evs.map( ( e ) => e.how ) ) ) } ) ).sort( first )
			.filter( ( c ) => !crew || forkBand( G, { m: c.m, far: null }, c.members.slice( 0, most ).map( ( x ) => x.id ), ends ) );
		if ( !cands.length ) {
			return false;
		}
		const c = cands[ 0 ], members = c.members.slice( 0, most ), evs = c.evs.slice( 0, most );
		done.add( c.side + c.m );
		said.add( c.m );
		// the other end: what every one of them shares with it
		const other = ( x ) => ( c.side === 'a' ? x.tb : x.ta );
		const all = other( members[ 0 ] ).ev.map( ( e ) => e.m ).filter( ( m, i, l ) => l.indexOf( m ) === i )
			.filter( ( m ) => members.every( ( x ) => other( x ).ev.some( ( e ) => e.m === m ) ) );
		const evOf = ( m ) => members.map( ( x ) => other( x ).ev.find( ( e ) => e.m === m ) );
		const theirs = ( m ) => !!crew && crews.some( ( o ) => o !== crew && billedBand( G, m ) === o.band );      // another band's night is its own fork's to say
		const far = all.filter( ( m ) => !said.has( m ) && !theirs( m ) ).map( ( m ) => ( { m, evs: evOf( m ) } ) )
			.map( ( o ) => Object.assign( o, { rank: standing( G.music[ o.m ], Math.min( ...o.evs.map( ( e ) => e.how ) ) ) } ) )
			.sort( ( x, y ) => ( y.rank - x.rank ) || ( G.music[ y.m ].tier - G.music[ x.m ].tier ) || ( x.m - y.m ) )[ 0 ] || null;
		if ( far ) {
			said.add( far.m );
		}
		groups.push( { side: c.side, m: c.m, say: sayOf( c.m, evs ), members, far: far ? { m: far.m, say: sayOf( far.m, far.evs ) } : null, same: all.includes( c.m ) } );
		const gone = new Set( members );
		left = left.filter( ( x ) => !gone.has( x ) );
		return true;
	};
	for ( const crew of crews ) {
		gather( left.filter( ( x ) => crew.members.some( ( y ) => y.id === x.id ) ), crew );
	}
	while ( gather( left ) ) {
		// the next biggest
	}
	return { groups, left };
}

/**
 * The band a fork is, or null (Justin, #connectome, 28 Dec 2026, 11:52Z, of the fork from Cory Walker to Jarrod Walker
 * through the four others of one night: "that's Suwanne Mountain Boys, which is one of the true ballers of the St Pete
 * scene. That needs to be shown in this graph (when a fork is a band)").
 *
 * group: one of trunks(); ids: the pickers of it that are drawn; ends: the two it runs between. The fork is a band
 * where the show or record it goes by, or the one at its far end, is billed to a band with a verified page (bandPage),
 * that page names every picker of the fork as a member, and they are the band and not a part of it: with whichever of
 * the ends are members too, three or more, and more than half of its members named there.
 *
 * The page is asked, and nothing else will do: a tape names a band's guests sooner than its members. Of eleven
 * Greensky Bluegrass nights here (28 Dec 2026), Sam Bush is on nine, more than anyone in the band; a Kitchen Dwellers
 * night can name four pickers and not one Kitchen Dweller. A fork of guests would have been called the band.
 *
 * Returns { band (its G.bands entry), m (the show or record billed to it), ids (its members here, the ends too),
 * of (how many of its members are named on that) }. Pure.
 */
export function forkBand( G, group, ids, ends ) {
	for ( const m of [ group.m ].concat( group.far ? [ group.far.m ] : [] ) ) {
		const piece = G.music[ m ], on = new Set( ( ( piece && piece.cast ) || [] ).map( ( c ) => c[ 0 ] ) );
		for ( const name of !piece || isEra( piece ) ? [] : [ piece.artist, ...actsOf( G, m ).map( ( a ) => a.title ) ] ) {
			const band = bandPage( G, name ), roster = band ? bandMembers( G, band ).map( ( x ) => x.id ) : [];
			const here = ids.concat( ends ).filter( ( id ) => roster.includes( id ) && on.has( id ) ), of = roster.filter( ( id ) => on.has( id ) ).length;
			if ( ids.length && ids.every( ( id ) => here.includes( id ) ) && here.length >= 3 && 2 * here.length > of ) {
				return { band, m, ids: here, of };
			}
		}
	}
	return null;
}

/**
 * The bands among those tied to both ends of a hop (Justin, #connectome, 28 Dec 2026, 21:14Z, of Shay Morgan to
 * Christian Ward: "why doesn't it appear in rainbow hops? Consider this graph - it has all of The Travelin' McCourys
 * together, and it stems from one of their shows, but it doesn't show the band fork").
 *
 * list: the hop's mutuals( G, u, v ), in any order. A band is here by forkBand's own rule and no looser one: those of
 * `list` who were on one show or record of the band's with one end of the hop, by whichever piece the most of them
 * were. The band the most of whom are here comes first, the ends among them; of two as many, the one whose piece comes
 * first (standing()). Nobody is counted in two. lend: bands that share their pickers would so leave the second with too
 * few to stand (The Del McCoury Band has all of The Travelin' McCourys but their guitarist), and it has one of them from
 * the first, where the first still stands without (lendTo): for whoever has room for both (pairScene).
 *
 * Returns [{ band, m, ids, of (as forkBand has them), members (theirs in `list`, in its order) }]. Pure.
 */
export function hopBands( G, u, v, list, { lend = false } = {} ) {
	const by = new Map();                                        // a piece billed to a band with a page: who of the list were on it with an end
	for ( const x of ( G.bands || [] ).length ? list : [] ) {
		for ( const t of [ x.ta, x.tb ] ) {
			for ( const e of t.ev ) {
				if ( !by.has( e.m ) ) {
					by.set( e.m, new Set() );
				}
				by.get( e.m ).add( x );
			}
		}
	}
	const billed = [ ...by ].filter( ( [ m, on ] ) => on.size > 1 && billedBand( G, m ) );
	const out = [], taken = new Set();
	for ( ;; ) {
		let best = null;
		for ( const [ m, on ] of billed ) {
			const roster = new Set( bandMembers( G, billedBand( G, m ) ).map( ( x ) => x.id ) );
			const members = list.filter( ( x ) => on.has( x ) && roster.has( x.id ) && !taken.has( x.id ) );
			if ( members.length < 2 || ( best && members.length < best.members.length - 2 ) ) {
				continue;
			}
			const got = forkBand( G, { m, far: null }, members.map( ( x ) => x.id ), [ u, v ] );
			const rank = got && !out.some( ( o ) => o.band === got.band ) ? standing( G.music[ m ], STAGE ) : 0;
			if ( rank && ( !best || got.ids.length > best.ids.length || ( got.ids.length === best.ids.length && rank > best.rank ) ) ) {
				best = Object.assign( got, { members, rank } );
			}
		}
		if ( !best ) {
			break;
		}
		best.members.forEach( ( x ) => taken.add( x.id ) );
		out.push( best );
	}
	for ( let more = lend && out.length ? lendTo( G, u, v, list, billed, out, taken ) : null; more; more = lendTo( G, u, v, list, billed, out, taken ) ) {
		out.push( more );
	}
	return out;
}

/**
 * One more band for hopBands, with one picker lent by a band already in `out`, or null: somebody of its own that no
 * other band has, one who is in both, and forkBand's rule kept by the two of them. The lender gives them up here.
 */
function lendTo( G, u, v, list, billed, out, taken ) {
	const stands = ( m, members ) => ( members.length > 1 ? forkBand( G, { m, far: null }, members.map( ( x ) => x.id ), [ u, v ] ) : null );
	let best = null;
	for ( const [ m, on ] of billed ) {
		const band = billedBand( G, m );
		if ( out.some( ( o ) => o.band === band ) ) {
			continue;
		}
		const roster = new Set( bandMembers( G, band ).map( ( x ) => x.id ) ), here = list.filter( ( x ) => on.has( x ) && roster.has( x.id ) );
		const own = here.filter( ( x ) => !taken.has( x.id ) );
		for ( const x of own.length ? here.filter( ( y ) => taken.has( y.id ) ) : [] ) {
			const from = out.find( ( o ) => o.members.includes( x ) ), left = from.members.filter( ( y ) => y !== x ), kept = stands( from.m, left );
			const members = here.filter( ( y ) => y === x || own.includes( y ) ), got = kept && stands( m, members ), rank = got ? standing( G.music[ m ], STAGE ) : 0;
			if ( rank && ( !best || got.ids.length > best.got.ids.length || ( got.ids.length === best.got.ids.length && rank > best.rank ) ) ) {
				best = { got, members, rank, from, left, kept };
			}
		}
	}
	if ( !best ) {
		return null;
	}
	Object.assign( best.from, best.kept, { members: best.left } );
	best.members.forEach( ( x ) => taken.add( x.id ) );
	return Object.assign( best.got, { members: best.members, rank: best.rank } );
}

/** The band with a verified page that a show or a record is billed to (bandPage), or one of its acts is; null for none. Asked once of each piece. */
const BILLED = new WeakMap();
function billedBand( G, m ) {
	if ( !BILLED.has( G ) ) {
		BILLED.set( G, new Map() );
	}
	const known = BILLED.get( G );
	if ( !known.has( m ) ) {
		const piece = G.music[ m ];
		known.set( m, !piece || isEra( piece ) ? null : [ piece.artist, ...actsOf( G, m ).map( ( a ) => a.title ) ].map( ( name ) => bandPage( G, name ) ).find( Boolean ) || null );
	}
	return known.get( m );
}

/**
 * The web among some pickers: every tie between two of them who have played together (or, with loose, who share
 * a record), each once, in the order the pickers were given. Round one picker these are the far legs of the
 * two-hop ways from them to their own company: who of the company have played with each other.
 */
export function among( G, ids, loose = false ) {
	const out = [];
	for ( let i = 0; i < ids.length; i++ ) {
		for ( let j = i + 1; j < ids.length; j++ ) {
			const tie = ids[ i ] === ids[ j ] ? null : G.adj[ ids[ i ] ].get( ids[ j ] );
			if ( tie && ( tie.played || loose ) ) {
				out.push( { u: ids[ i ], v: ids[ j ], tie } );
			}
		}
	}
	return out;
}

/**
 * The rainbow between two of a show's stage (Justin, #connectome, 27 Nov 2026, 02:13Z: the show "still looks very
 * bare ... some kind of minimum number of shown connections. Rainbow graphs between the existing pickers might
 * help?"): each thing the two share besides that show, a strand each. A record is one thing however many of its
 * tracks they share, and two tapes of one night are one; of its evidence, the freest. Freest first (standing),
 * then newest, then as the store has them; `most` at most. [{ piece, e, at (its standing) }]
 */
export function elsewhere( G, tie, show, most = Infinity ) {
	const own = G.pieces[ show ].m, best = new Map();
	for ( const e of tie.ev ) {
		const piece = G.whole[ e.m ] !== undefined ? G.whole[ e.m ] : pieceFor( G, e );
		if ( e.m === own || piece === show ) {
			continue;
		}
		const was = best.get( piece );
		if ( !was || standing( G.music[ e.m ], e.how ) > standing( G.music[ was.m ], was.how ) ) {
			best.set( piece, e );
		}
	}
	return [ ...best ].map( ( [ piece, e ] ) => ( { piece, e, at: standing( G.music[ e.m ], e.how ), year: +yearOf( G.music[ e.m ].date ) || 0 } ) )
		.sort( ( x, y ) => ( y.at - x.at ) || ( y.year - x.year ) || ( x.piece - y.piece ) )
		.slice( 0, most ).map( ( { piece, e, at } ) => ( { piece, e, at } ) );
}

/**
 * What a record's source says someone plays on it, for the line under their name: its roles without what stands in
 * brackets in them, each once. Discogs writes the very instrument there ("Guitar [1934 Martin D-28]"), or how it calls
 * the part ("Harmony Vocals [High Harmony Vocals]"); the record's own card gives the words whole.
 */
export function playedOn( roles ) {
	const out = [];
	for ( const r of String( roles || '' ).replace( /\s*\[[^\]]*\]/g, '' ).split( ';' ) ) {
		const said = r.trim();
		if ( said && !out.some( ( x ) => x.toLowerCase() === said.toLowerCase() ) ) {
			out.push( said );
		}
	}
	return out.join( '; ' );
}

/**
 * How many strands two pickers may have between them, at most, so that all of them together stay near `all`: `most`
 * where that is few enough, else fewer, and never under one. counts: how many each two would have.
 */
export function strandsEach( counts, most, all ) {
	for ( let n = most; n > 1; n-- ) {
		if ( counts.reduce( ( sum, c ) => sum + Math.min( c, n ), 0 ) <= all ) {
			return n;
		}
	}
	return 1;
}

/** Where each of n strands lies, in steps out from where one line alone would: 0, then 1, -1, 2, -2, ... ; taken: 0 is drawn already. */
export function besides( n, taken = false ) {
	const out = [];
	for ( let i = taken ? 1 : 0; out.length < n; i++ ) {
		out.push( i === 0 ? 0 : ( i % 2 ? ( i + 1 ) / 2 : -i / 2 ) );
	}
	return out;
}

/**
 * The bow of a strand k steps of `gap` from a line from A to B that bows `base` (a line's bow: how far its curve
 * is pulled from the middle of the straight line; its middle stands half that out), square to the straight line;
 * k > 0 on the side `base` bows to.
 */
export function strandBow( A, B, base, k, gap ) {
	const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot( dx, dy ) || 1;
	const flip = ( -dy * base.x + dx * base.y ) < 0 ? -1 : 1, nx = flip * -dy / len, ny = flip * dx / len;
	return { x: base.x + nx * k * 2 * gap, y: base.y + ny * k * 2 * gap };
}

/** Points along the curve from A to B that bows `bow` (a quadratic: its control point the straight line's middle plus bow), its ends left off. */
export function curvePoints( A, B, bow, n = 24, end = 0.1 ) {
	const cx = ( A.x + B.x ) / 2 + bow.x, cy = ( A.y + B.y ) / 2 + bow.y, pts = [];
	for ( let i = 0; i <= n; i++ ) {
		const t = end + ( 1 - 2 * end ) * i / n, u = 1 - t;
		pts.push( { x: u * u * A.x + 2 * u * t * cx + t * t * B.x, y: u * u * A.y + 2 * u * t * cy + t * t * B.y } );
	}
	return pts;
}

/**
 * Where n strands of a rainbow lie clear of what else is drawn: of the steps out from `base` (besides(), `far` each
 * way at most), those whose curve crosses none of `boxes` ({ x1, y1, x2, y2 }) and keeps inside a frame W by H, in
 * turn. A strand with no clear step left is left out (null). taken: step 0 is drawn already.
 */
export function clearSteps( A, B, base, n, gap, boxes, { taken = false, far = 6, W = Infinity, H = Infinity } = {} ) {
	const free = ( k ) => curvePoints( A, B, strandBow( A, B, base, k, gap ) ).every( ( p ) => p.x >= 2 && p.y >= 2 && p.x <= W - 2 && p.y <= H - 2 &&
		!boxes.some( ( b ) => p.x > b.x1 && p.x < b.x2 && p.y > b.y1 && p.y < b.y2 ) );
	const steps = besides( taken ? 2 * far : 2 * far + 1, taken ).filter( free );
	return Array.from( { length: n }, ( _, i ) => ( i < steps.length ? steps[ i ] : null ) );
}

/**
 * A lane for n strands between A and B where the way `base` bows has room for fewer: that way lifted to one side of
 * the straight line or the other, a little further each time, until a lane holds them all; else the one that held
 * the most, the nearest first (between two of a show's stage, the show and its act and its venue standing between
 * them: Justin, #connectome, 27 Nov 2026, 08:24Z). Returns { base, steps }, steps as clearSteps gives them.
 */
export function clearLane( A, B, base, n, gap, boxes, opts = {} ) {
	const count = ( steps ) => steps.filter( ( k ) => k !== null ).length;
	let best = { base, steps: clearSteps( A, B, base, n, gap, boxes, opts ) };
	const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot( dx, dy ) || 1;
	for ( let d = 40; count( best.steps ) < n && d <= ( opts.reach || 640 ); d += 40 ) {
		for ( const side of [ 1, -1 ] ) {
			const lifted = { x: base.x - side * d * dy / len, y: base.y + side * d * dx / len };
			const steps = clearSteps( A, B, lifted, n, gap, boxes, opts );
			if ( count( steps ) > count( best.steps ) ) {
				best = { base: lifted, steps };
			}
		}
	}
	return best;
}

/**
 * The bow of a line from A, under a box, to B, up past it, swung out round the end of the box on B's side of `mid`
 * (an x), its middle `pad` past the box's lower corner: from the act under a show to one of its stage sitting up
 * past the show's name, where no step to either side gets by it (Justin, #connectome, 27 Nov 2026, 08:24Z, at
 * Dee's: "Why do Kyle and Dom appear to have so few connections?").
 */
export function roundEnd( A, B, box, mid, pad = 14 ) {
	const px = B.x >= mid ? box.x2 + pad : box.x1 - pad, py = box.y2 + 4;
	return { x: 2 * px - A.x - B.x, y: 2 * py - A.y - B.y };              // a quadratic's middle is half way to its control point
}

/**
 * Who of a show's stage sits where round it, so that the most of what they share can be drawn (Justin,
 * #connectome, 27 Nov 2026, 08:24Z, at Dee's: "Why do Kyle and Dom appear to have so few connections?" They share
 * seven things besides that night, and not one was drawn: Dom sat up past the show's name, and no strand from
 * Kyle, under it, could get round it). The seats come as given (start: a seat each), then two trade places while
 * that lets more be drawn in all, the first such trade first, until none does; so where they were given to sit
 * (as the picture slides) holds wherever it costs nothing. Those after start's own are fixed at their seats
 * (fixed: an act's own mark). want( i, j ): how many lines the i-th and the j-th would have between them, in
 * that order (start's, then fixed's); room( s, t ): how many could lie clear between seats s and t.
 */
export function seatsFor( start, fixed, want, room ) {
	const at = start.concat( fixed ), n = start.length;
	const wants = at.map( ( _, i ) => at.map( ( __, j ) => ( i < j ? want( i, j ) : 0 ) ) );
	const drawn = () => {
		let sum = 0;
		for ( let i = 0; i < at.length; i++ ) {
			for ( let j = i + 1; j < at.length; j++ ) {
				sum += wants[ i ][ j ] > 0 ? Math.min( wants[ i ][ j ], room( at[ i ], at[ j ] ) ) : 0;
			}
		}
		return sum;
	};
	let best = drawn();
	for ( let better = true, pass = 0; better && pass < 20; pass++ ) {
		better = false;
		for ( let i = 0; i < n; i++ ) {
			for ( let j = i + 1; j < n; j++ ) {
				[ at[ i ], at[ j ] ] = [ at[ j ], at[ i ] ];
				const now = drawn();
				if ( now > best ) {
					best = now;
					better = true;
				} else {
					[ at[ i ], at[ j ] ] = [ at[ j ], at[ i ] ];
				}
			}
		}
	}
	return at.slice( 0, n );
}

/**
 * A show whose stage shares little besides that night, filled out by `need` more (Justin, #connectome, 27 Nov 2026,
 * 02:13Z: "some kind of minimum number of shown connections"; 05:15Z, to blu's pick: "I... guess? Can I see a
 * preview?"): its pickers' own other shows and records, those no one else of the stage is on (what two of them
 * share is the rainbow's), and never anyone who wasn't on it. By turns from picker to picker in the order given,
 * each one's freest first, then newest; `per` each at most. A record once, however many of its tracks they're on.
 * shown: pieces drawn already. [{ id, piece }]
 */
export function fillFor( G, stage, show, shown, need, per = 4 ) {
	const onStage = new Set( stage ), taken = new Set( shown ), out = [];
	taken.add( show );
	const queues = stage.map( ( id ) => {
		const best = new Map();                                       // a record or a night as a whole, at its best for them
		for ( const p of G.on[ id ] || [] ) {
			const m = G.music[ G.pieces[ p ].m ], whole = G.whole[ G.pieces[ p ].m ] !== undefined ? G.whole[ G.pieces[ p ].m ] : p;
			if ( whole === show || G.pieces[ whole ].cast.some( ( q ) => q !== id && onStage.has( q ) ) ) {
				continue;
			}
			const at = standing( m, m.kind === 'show' ? STAGE : TRACK );
			if ( !best.has( whole ) || at > best.get( whole ).at ) {
				best.set( whole, { p: whole, at, year: +yearOf( m.date ) || 0 } );
			}
		}
		return [ ...best.values() ].sort( ( x, y ) => ( y.at - x.at ) || ( y.year - x.year ) || ( x.p - y.p ) ).map( ( x ) => x.p );
	} );
	for ( let round = 0; round < per && out.length < need; round++ ) {
		stage.forEach( ( id, i ) => {
			while ( out.length < need && queues[ i ].length ) {
				const p = queues[ i ].shift();
				if ( !taken.has( p ) ) {
					taken.add( p );
					out.push( { id, piece: p } );
					return;
				}
			}
		} );
	}
	return out;
}

/**
 * The pickers on both of two pieces: what a line between them stands for, inside out. Those on the most pieces
 * first (they lead the furthest), then by name.
 */
export function between( G, x, y ) {
	const there = new Set( G.pieces[ y ].cast );
	return G.pieces[ x ].cast.filter( ( p ) => there.has( p ) ).sort( ( p, q ) => ( G.on[ q ].length - G.on[ p ].length ) ||
		G.people[ p ].name.localeCompare( G.people[ q ].name ) );
}

/**
 * The ways across between two pieces by a third (Justin, #connectome, 11 Dec 2026, 00:24Z: "if I click a line between
 * two records, I'd like to get a relationship graph of those records"): every other piece that has on it a picker of
 * the one and a picker of the other, neither of them on both. Those on both are the two's own lines (between), and
 * say nothing new here: a third piece is a way from the one to the other by two pickers who met somewhere else.
 *
 * In the order a piece's leads are named (leads): the freest first; then the one the fewest of the two's pickers
 * are on, since a band's next record shares everyone and says the least; then the newest. Those reached by a set of
 * pickers no earlier one was reached by come before every repeat of a set. As with leads, a record's own tracks are
 * not somewhere it leads.
 *
 * Returns [{ id, a, b }]: a, the first piece's pickers on the third; b, the second's.
 */
export function thirds( G, x, y ) {
	const X = G.pieces[ x ], Y = G.pieces[ y ];
	const both = new Set( between( G, x, y ) );
	const order = ( p, q ) => ( G.on[ q ].length - G.on[ p ].length ) || G.people[ p ].name.localeCompare( G.people[ q ].name );
	const own = ( z ) => z === x || z === y || ( X.kind !== 'track' && G.pieces[ z ].m === X.m ) || ( Y.kind !== 'track' && G.pieces[ z ].m === Y.m );
	// where each one's pickers lead, as leads has it (G.on: a picker's own pieces), so the way is the same from either end
	const reach = ( P ) => {
		const to = new Map();
		for ( const p of P.cast.filter( ( q ) => !both.has( q ) ).sort( order ) ) {
			for ( const z of G.on[ p ] ) {
				if ( !own( z ) ) {
					to.set( z, ( to.get( z ) || [] ).concat( p ) );
				}
			}
		}
		return to;
	};
	const fromX = reach( X ), fromY = reach( Y ), via = new Map();
	for ( const [ z, a ] of fromX ) {
		if ( fromY.has( z ) ) {
			via.set( z, { id: z, a, b: fromY.get( z ) } );
		}
	}
	const tier = ( z ) => pieceStanding( G, G.pieces[ z.id ] ), day = ( z ) => roughly( G.music[ G.pieces[ z.id ].m ].date );
	const all = [ ...via.values() ].sort( ( p, q ) => ( tier( q ) - tier( p ) ) ||
		( ( p.a.length + p.b.length ) - ( q.a.length + q.b.length ) ) || ( day( q ) - day( p ) || 0 ) || ( p.id - q.id ) );
	const said = new Set(), fresh = [], again = [];
	for ( const z of all ) {
		const key = z.a.join() + '|' + z.b.join();
		( said.has( key ) ? again : fresh ).push( z );
		said.add( key );
	}
	return fresh.concat( again );
}

/**
 * A step further out from a picker: for each of those round them (ring, in order), up to `per` pickers that one
 * has played with and the picker in the middle has no tie to at all, not even a shared record. Each is two hops
 * from the middle, and is given once, under the one of the ring they have played with the most loudly (see
 * loudness); a ring picker left short takes, of those nobody has yet, the ones they have played with.
 *
 * `prefer` are the pickers the reader came by. One of them who is two hops out now comes first, and under the
 * ring picker the reader came by too, where they have played together: the way walked stays the way drawn.
 *
 * A line out to one of them says a song only where they may stand at its end (mayEnd: its artist or its writer, or
 * else someone of its ensemble with its artist and writer in view; Justin, #connectome, 15 Nov 2026, 07:29Z). One
 * whose every line out would say a song that isn't theirs, with its artist out of sight, isn't named; unless the
 * reader came that way.
 *
 * Returns, for each of the ring in turn, [{ id, tie, by, say }]: tie, theirs with the ring picker `by`; say, what
 * the line says ({ piece, e }, as lineSays()).
 */
export function beyond( G, id, ring, per = 2, prefer = [] ) {
	// id null: no picker in the middle, a band's lineup round nothing but itself (bandScene): a step out from them is anyone not of it
	const near = new Set( id === null ? ring : [ id, ...G.adj[ id ].keys() ] );
	const seen = new Set( id === null ? ring : [ id, ...ring ] );
	const first = new Map( prefer.map( ( p, i ) => [ p, i ] ) );
	const rank = ( o ) => ( first.has( o ) ? first.get( o ) : Infinity );
	const best = new Map();                              // each one two hops out: the way in
	ring.forEach( ( s, i ) => {
		for ( const [ o, tie ] of G.adj[ s ] ) {
			if ( !tie.played || near.has( o ) ) {
				continue;
			}
			const say = lineSays( G, tie, o, seen ), walked = first.has( o ) && first.has( s ) ? 1 : 0, was = best.get( o );
			if ( !say && !walked ) {
				continue;
			}
			if ( !was || walked > was.walked || ( walked === was.walked && loudness( tie ) > loudness( was.tie ) ) ) {
				best.set( o, { id: o, tie, by: s, i, walked, say } );
			}
		}
	} );
	const order = ( x, y ) => ( rank( x.id ) - rank( y.id ) || 0 ) || ( loudness( y.tie ) - loudness( x.tie ) ) || ( y.tie.w - x.tie.w ) ||
		G.people[ x.id ].name.localeCompare( G.people[ y.id ].name );
	const out = ring.map( () => [] ), shown = new Set();
	if ( id === null ) {
		// Round a band's lineup, each goes by whichever of those they played with has the fewest yet, the loudest of
		// those first: one who played with the whole band stands by one of them, and each member has company of their own.
		const ways = new Map();
		ring.forEach( ( s, i ) => {
			for ( const [ o, tie ] of G.adj[ s ] ) {
				const say = tie.played && !near.has( o ) ? lineSays( G, tie, o, seen ) : undefined;
				if ( say ) {
					( ways.get( o ) || ways.set( o, [] ).get( o ) ).push( { id: o, tie, by: s, i, say } );
				}
			}
		} );
		const each = [ ...ways.values() ].map( ( l ) => l.sort( order ) ).sort( ( x, y ) => order( x[ 0 ], y[ 0 ] ) );
		for ( const l of each ) {
			const f = l.filter( ( w ) => out[ w.i ].length < per ).sort( ( x, y ) => out[ x.i ].length - out[ y.i ].length )[ 0 ];
			if ( f ) {
				out[ f.i ].push( { id: f.id, tie: f.tie, by: f.by, say: f.say } );
			}
		}
		return out;
	}
	for ( const f of [ ...best.values() ].sort( order ) ) {
		if ( out[ f.i ].length < per ) {
			out[ f.i ].push( { id: f.id, tie: f.tie, by: f.by, say: f.say } );
			shown.add( f.id );
		}
	}
	ring.forEach( ( s, i ) => {                           // left short: any they have played with whom nobody has yet
		if ( out[ i ].length >= per ) {
			return;
		}
		const spare = [];
		for ( const [ o, tie ] of G.adj[ s ] ) {
			const say = tie.played && !near.has( o ) && !shown.has( o ) ? lineSays( G, tie, o, seen ) : undefined;
			if ( say ) {
				spare.push( { id: o, tie, by: s, say } );
			}
		}
		for ( const f of spare.sort( order ).slice( 0, per - out[ i ].length ) ) {
			out[ i ].push( f );
			shown.add( f.id );
		}
	} );
	return out;
}

/** Hops from one picker to every other; -1 where there's no way. A same-record tie counts as a hop. */
export function distances( G, src ) {
	const dist = new Int32Array( G.people.length ).fill( -1 );
	let frontier = [ src ];
	dist[ src ] = 0;
	while ( frontier.length ) {
		const next = [];
		for ( const u of frontier ) {
			for ( const v of G.adj[ u ].keys() ) {
				if ( dist[ v ] < 0 ) {
					dist[ v ] = dist[ u ] + 1;
					next.push( v );
				}
			}
		}
		frontier = next;
	}
	return dist;
}

/**
 * The shortest routes between two pickers who are three or more hops apart: up to `want` chains, each the
 * loudest left (a chain is as loud as its quietest hop: see loudness), and the other pickers who sit on a
 * shortest route.
 *
 * `turn`: another turn of the ways (Justin, #connectome, 4 Dec 2026, 07:48Z: "'others' only cycles the rainbows
 * across records ... and doesn't cycle the hops that live on the bottom / left. But I'd really like to cycle
 * those"). The first way stays, turn after turn: it is the loudest, and the line the rest stand round. The others
 * come round: each turn's are the ways by the most pickers who have stood on no way in a turn before it, the
 * loudest of those, sharing no picker with each other or with the first. When no such way is left with someone
 * new on it, whoever has still stood on none is reached only by a way through one of the first way's own pickers:
 * the turns after that let the first way go, and the way with the most new pickers takes its place. When nobody
 * is left at all, the turn after is the first again. Turn 0 is as it always was. `turns`: how many turns there are.
 * Returns { hops, chains: [[a, .., b]], others: [[ids at hop 1], .., [ids at hop L-1]], turns }, or null with no way.
 *
 * `more`: ways longer than the shortest as well (Justin, #connectome, 18 Dec 2026, 17:59Z: "If two pickers have a
 * single one-hop, I don't want to only see that (at least not most of the time), I also want to see the 2-hops and
 * 3-hops ... The different lengths of hops on the left and right side of the pasted graph are part of what make it
 * interesting - showing the shorter vs longer relations"). { longer: 1 or 2, how many hops longer than the shortest
 * a way may be; sure: they have places whatever the shortest ways number, one way of each length before a second of
 * any; few (3): without `sure`, they come only where the shortest ways that share no picker are fewer than this;
 * most (4): the most of them in a turn }. A longer way is stretch()'s: it shares no picker with a way already
 * chosen, and has no shortcut inside it. They follow the shortest in `chains`, the shorter first, and come round
 * with the turns as the others do (up to four turns of their own). With no `more`, all is as it was. `longer` in
 * what is returned: how many of the chains are longer than the shortest.
 */
export function routes( G, a, b, want = 3, turn = 0, more = null ) {
	const da = distances( G, a );
	const L = da[ b ];
	if ( L < 0 ) {
		return null;
	}
	const db = distances( G, b );
	const on = [];                                      // on[i]: who sits i hops from a on some shortest route
	for ( let i = 0; i <= L; i++ ) {
		on.push( [] );
	}
	for ( let v = 0; v < G.people.length; v++ ) {
		if ( da[ v ] >= 0 && db[ v ] >= 0 && da[ v ] + db[ v ] === L ) {
			on[ da[ v ] ].push( v );
		}
	}
	// The loudest chain through pickers not yet used: widest-path, level by level.
	// (with a lens on, the chain with more hops it takes in first, then the loudest: see LENSES; and on a turn after
	// the first, before either, the chain with more pickers on it who are not in `stale`)
	const loudest = ( used, stale ) => {
		const best = new Map( [ [ a, { s: Infinity, n: 0, f: 0, prev: null } ] ] );
		for ( let i = 1; i <= L; i++ ) {
			for ( const v of on[ i ] ) {
				if ( used.has( v ) ) {
					continue;
				}
				const fresh = stale && i < L && !stale.has( v ) ? 1 : 0;
				let pick = null;
				for ( const u of on[ i - 1 ] ) {
					const from = best.get( u );
					const tie = G.adj[ u ].get( v );
					if ( !from || !tie ) {
						continue;
					}
					const s = Math.min( from.s, loudness( tie ) ), n = from.n + ( inTie( tie ) ? 1 : 0 ), f = from.f + fresh;
					if ( !pick || f > pick.f || ( f === pick.f && ( n > pick.n || ( n === pick.n && s > pick.s ) ) ) ) {
						pick = { s, n, f, prev: u };
					}
				}
				if ( pick ) {
					best.set( v, pick );
				}
			}
		}
		if ( !best.has( b ) ) {
			return null;
		}
		const chain = [];
		for ( let v = b; v !== null; v = best.get( v ).prev ) {
			chain.unshift( v );
		}
		return { chain, fresh: best.get( b ).f };
	};
	// one turn's ways: `kept` (the first way, on a turn after the first) and the loudest left, one after another
	const ways = ( kept, stale, most ) => {
		const set = kept.slice(), used = new Set( kept.flatMap( ( c ) => c.slice( 1, -1 ) ) );
		let fresh = 0;
		while ( set.length < most ) {
			const got = loudest( used, stale );
			if ( !got ) {
				break;
			}
			fresh += got.fresh;
			set.push( got.chain );
			got.chain.slice( 1, -1 ).forEach( ( v ) => used.add( v ) );
			if ( L === 1 ) {
				break;
			}
		}
		return { set, used, fresh };
	};
	const setsFor = ( most ) => {
		const sets = [ ways( [], null, most ) ];
		if ( L > 1 && sets[ 0 ].set.length ) {
			const stale = new Set( sets[ 0 ].used );
			for ( const kept of [ [ sets[ 0 ].set[ 0 ] ], [] ] ) {     // round the first way; then whoever only a way through one of its pickers reaches
				while ( sets.length < 60 ) {
					const next = ways( kept, stale, most );
					if ( !next.fresh ) {
						break;                                  // nobody left who has not stood on a way
					}
					sets.push( next );
					next.used.forEach( ( v ) => stale.add( v ) );
				}
			}
		}
		return sets;
	};
	const pick = ( list, t ) => list[ ( ( t % list.length ) + list.length ) % list.length ];
	const longer = more && more.longer > 0 && L > 1 ? Math.min( 2, Math.round( more.longer ) ) : 0;
	const lengths = [];
	for ( let n = L + 1; n <= L + longer && n <= STRETCH_MOST; n++ ) {
		lengths.push( n );
	}
	// The longer ways of each turn: a way of each length in turn, while the turn's shortest ways leave places. A turn
	// after the first is by pickers who have stood on no longer way yet, and with none left there are no more turns.
	const farFor = ( sets ) => {
		const out = [], stale = new Set(), most = Math.min( want, more.most || 4 );
		for ( let t = 0; t < 4; t++ ) {
			const sh = pick( sets, t ), used = new Set( sh.used ), chains = [], room = Math.min( most, want - sh.set.length );
			let fresh = 0;
			for ( let found = true; found && chains.length < room; ) {
				found = false;
				for ( const n of lengths ) {
					const got = chains.length < room ? stretch( G, a, b, n, used, t ? stale : null, db ) : null;
					if ( got ) {
						chains.push( got.chain );
						got.chain.slice( 1, -1 ).forEach( ( v ) => used.add( v ) );
						fresh += got.fresh;
						found = true;
					}
				}
			}
			if ( t && !fresh ) {
				break;
			}
			out.push( chains );
			chains.forEach( ( c ) => c.slice( 1, -1 ).forEach( ( v ) => stale.add( v ) ) );
		}
		return out.length ? out : [ [] ];
	};
	const made = () => {
		let sets = setsFor( want ), far = [ [] ];
		if ( lengths.length && more.sure ) {
			const kept = Math.max( 1, want - lengths.length );         // the shortest ways' places, with one left for each longer length
			sets = setsFor( kept );
			far = farFor( sets );
			if ( far[ 0 ].length < want - kept ) {                      // a place no longer way took goes back to the shortest
				sets = setsFor( Math.max( 1, want - far[ 0 ].length ) );
				far = far[ 0 ].length ? farFor( sets ) : [ [] ];
			}
		} else if ( lengths.length && sets[ 0 ].set.length < Math.min( want, more.few || 3 ) ) {
			far = farFor( sets );
		}
		return { sets, far };
	};
	// (the longer ways are searched through the whole graph: found once for a pair, and kept while the graph is this one)
	const { sets, far } = lengths.length ? memo( G, [ 'routes', a, b, want, longer, !!more.sure, more.few || 3, more.most || 4, LENS ].join( '|' ), made ) : made();
	const sh = pick( sets, turn ), used = new Set( sh.used );
	// a longer way found beside another turn's shortest ways may pass a picker of this turn's: it stands down
	const lg = pick( far, turn ).filter( ( c ) => !c.slice( 1, -1 ).some( ( v ) => sh.used.has( v ) ) ).slice( 0, Math.max( 0, want - sh.set.length ) )
		.sort( ( x, y ) => x.length - y.length );
	lg.forEach( ( c ) => c.slice( 1, -1 ).forEach( ( v ) => used.add( v ) ) );
	const others = on.slice( 1, L ).map( ( level ) => level.filter( ( v ) => !used.has( v ) ) );
	return { hops: L, chains: sh.set.concat( lg ), others, turns: Math.max( sets.length, far.length ), longer: lg.length };
}

/** A longer way is of this many hops at most: past that the search is slow, and the picture says little. */
const STRETCH_MOST = 6;

/** What was found once for a graph, kept by a key while that graph is the one in hand. */
const MEMO = new WeakMap();
function memo( G, key, make ) {
	let kept = MEMO.get( G );
	if ( !kept ) {
		kept = new Map();
		MEMO.set( G, kept );
	}
	if ( !kept.has( key ) ) {
		if ( kept.size > 400 ) {
			kept.clear();
		}
		kept.set( key, make() );
	}
	return kept.get( key );
}

/**
 * A way from a to b of exactly n hops, longer than their shortest (routes, stretches): by pickers who are not in
 * `used`, each hop two who have played together (a record shared and no track named is no hop of a longer way), and
 * with no shortcut inside it: nobody on it has any tie to anyone on it but the one before them and the one after.
 * So it is a way of its own length and not a shorter one with a detour: a picker tied to both ends is on none, and
 * neither is anyone a hop from the wrong end. (The two ends may share something themselves: then this is a way round
 * what they share.) Of those, the loudest found (a way is as loud as its quietest hop; with a lens on, the way with
 * more hops it takes in first; with `stale`, before either, the way with more pickers who are not in it). Found
 * layer by layer, each picker keeping the best way to them so far: it finds a loud way, and may miss the loudest.
 * db: distances( G, b ). Returns { chain: [a, .., b], fresh }, or null with no such way.
 */
function stretch( G, a, b, n, used, stale, db ) {
	let layer = new Map( [ [ a, { s: Infinity, sum: 0, n: 0, f: 0, path: [ a ] } ] ] );
	for ( let i = 1; i <= n && layer.size; i++ ) {
		const next = new Map(), last = i === n;
		for ( const [ u, from ] of layer ) {
			for ( const [ v, tie ] of G.adj[ u ] ) {
				if ( !tie.played || ( last ? v !== b : ( v === b || used.has( v ) || db[ v ] < 1 || db[ v ] > n - i || ( i < n - 1 && G.adj[ b ].has( v ) ) ) ) ) {
					continue;
				}
				if ( from.path.some( ( p, k ) => k < i - 1 && ( p === v || ( G.adj[ p ].has( v ) && !( k === 0 && last ) ) ) ) ) {
					continue;                                   // a shortcut, or a picker passed already
				}
				const l = loudness( tie ), got = { s: Math.min( from.s, l ), sum: from.sum + l, n: from.n + ( inTie( tie ) ? 1 : 0 ), f: from.f + ( stale && !last && !stale.has( v ) ? 1 : 0 ) };
				const had = next.get( v );
				if ( !had || got.f > had.f || ( got.f === had.f && ( got.n > had.n || ( got.n === had.n && ( got.s > had.s || ( got.s === had.s && got.sum > had.sum ) ) ) ) ) ) {
					got.path = from.path.concat( v );
					next.set( v, got );
				}
			}
		}
		layer = next;
	}
	const end = layer.get( b );
	return end && end.path.length === n + 1 ? { chain: end.path, fresh: stale ? end.f : n - 1 } : null;
}

/**
 * Ways across of exactly n hops (stretch), no picker on two of them and none of `skip` on any: up to `want`, the
 * loudest found first. For two pickers a hop or two apart, whose ways by one picker and by two are found otherwise
 * (mutuals, ways): the ways by three, and the ways by two where they stand beside a pair's own line. `turn`: the next
 * `want` of them, and round to the first again. Returns [[a, .., b]], with `turns` on it.
 */
export function stretches( G, a, b, n, want = 2, skip = [], turn = 0 ) {
	if ( want < 1 || n < 2 || n > STRETCH_MOST ) {
		return Object.defineProperty( [], 'turns', { value: 1 } );
	}
	const found = memo( G, [ 'stretches', a, b, n, want, LENS, skip.join( '.' ) ].join( '|' ), () => {
		const db = distances( G, b ), used = new Set( skip ), out = [];
		while ( out.length < want * 4 ) {
			const got = stretch( G, a, b, n, used, null, db );
			if ( !got ) {
				break;
			}
			out.push( got.chain );
			got.chain.slice( 1, -1 ).forEach( ( v ) => used.add( v ) );
		}
		return out;
	} );
	const turns = Math.max( 1, Math.ceil( found.length / want ) ), at = ( ( turn % turns ) + turns ) % turns;
	return Object.defineProperty( found.slice( at * want, at * want + want ), 'turns', { value: turns } );
}

/**
 * A way from a to b by way of a third picker (Justin, #connectome, 3 Dec 2026, 04:20Z: "the middle field acting as a
 * 'by way of' field"): the first way from a to `via` (routes, so by priority), then the first from there on to b.
 * `via` and b are each optional: with neither, a alone; with one, the first way to it. Where the two legs would pass
 * the same picker, the next ways of each are tried; where every pair does (via is up a road the way must come back
 * down), the way turns at that picker, and `spur` is the road from there up to via: [turning picker, .., via].
 * Returns { chain, spur, via }; { chain: null, lost: [u, v] } where the graph has no way between u and v; null with
 * no a.
 */
export function byWay( G, a, via, b ) {
	const known = ( id ) => Number.isInteger( id ) && id >= 0 && !!G.adj[ id ];
	if ( !known( a ) ) {
		return null;
	}
	b = known( b ) && b !== a ? b : null;
	via = known( via ) && via !== a && via !== b ? via : null;
	if ( via === null && b === null ) {
		return { chain: [ a ], spur: [], via: null };
	}
	if ( via === null || b === null ) {
		const to = via === null ? b : via, r = routes( G, a, to, 1 );
		return r ? { chain: r.chains[ 0 ], spur: [], via } : { chain: null, lost: [ a, to ] };
	}
	const r1 = routes( G, a, via, 4 ), r2 = routes( G, via, b, 4 );
	if ( !r1 || !r2 ) {
		return { chain: null, lost: r1 ? [ via, b ] : [ a, via ] };
	}
	for ( let sum = 0; sum <= r1.chains.length + r2.chains.length - 2; sum++ ) {
		for ( let i = 0; i <= sum; i++ ) {
			const c1 = r1.chains[ i ], c2 = r2.chains[ sum - i ];
			if ( c1 && c2 && !c1.some( ( x ) => x !== via && c2.includes( x ) ) ) {
				return { chain: c1.concat( c2.slice( 1 ) ), spur: [], via };
			}
		}
	}
	// Both are shortest ways, so whoever is on both is as far from via on each: all of the spur is off the way on.
	const c1 = r1.chains[ 0 ], c2 = r2.chains[ 0 ], i = c1.findIndex( ( x ) => c2.includes( x ) ), j = c2.indexOf( c1[ i ] );
	return { chain: c1.slice( 0, i + 1 ).concat( c2.slice( j + 1 ) ), spur: c1.slice( i ), via };
}

/**
 * The one picker every one of several ways passes, to stand once in the middle of them all (Justin, #connectome,
 * 8 Dec 2026, 22:55Z, of three relationships each by way of Lindsay Lou: "we see three different nodes for Lindsay.
 * Is there a way for the chart to detect this and put her at the center of all three?"). `rows`: byWay's answers.
 * Of those on every way, the one most of the ways name as their middle; of two named as often, or none named, the
 * first on the first way. Null with fewer than two ways, with a way of one picker alone, with a way whose middle
 * is up a road off it (spur), or with nobody on them all.
 */
export function hubOf( rows ) {
	if ( rows.length < 2 || rows.some( ( r ) => !r.chain || r.chain.length < 2 || ( r.spur && r.spur.length ) ) ) {
		return null;
	}
	const named = ( id ) => rows.filter( ( r ) => r.via === id ).length;
	const all = rows[ 0 ].chain.filter( ( id ) => rows.every( ( r ) => r.chain.includes( id ) ) );
	return all.length ? all.reduce( ( best, id ) => ( named( id ) > named( best ) ? id : best ) ) : null;
}

/**
 * Ways across by two pickers: a, x, y, b, where a has played with x, x with y and y with b, and neither x nor y is
 * one of `skip` (those who have a tie to both ends are drawn as ways by one picker). Up to `want` of them, the
 * loudest first (a way is as loud as its quietest hop: see loudness), and no picker on two of them: each is its
 * own arc of the rainbow between the two (Justin, #connectome, 19 Nov 2026: "a multi-hop rainbow for their two hops").
 * `turn`: another turn of them, as routes has: each turn's are the ways with the most pickers who have stood on none
 * in a turn before it, the loudest of those; with nobody new left, the first again.
 * Returns [[a, x, y, b]], with `turns` on it: how many turns there are.
 */
export function ways( G, a, b, want = 4, skip = [], turn = 0 ) {
	const out = new Set( [ a, b, ...skip ] );
	const found = [];
	for ( const [ x, t1 ] of G.adj[ a ] ) {
		if ( !t1.played || out.has( x ) ) {
			continue;
		}
		const l1 = loudness( t1 );
		for ( const [ y, t2 ] of G.adj[ x ] ) {
			const t3 = t2.played && !out.has( y ) ? G.adj[ b ].get( y ) : null;
			if ( t3 && t3.played ) {
				found.push( { x, y, s: Math.min( l1, loudness( t2 ), loudness( t3 ) ), sum: l1 + loudness( t2 ) + loudness( t3 ),
					n: [ t1, t2, t3 ].filter( inTie ).length } );
			}
		}
	}
	found.sort( ( p, q ) => ( q.n - p.n ) || ( q.s - p.s ) || ( q.sum - p.sum ) || G.people[ p.x ].name.localeCompare( G.people[ q.x ].name ) ||
		G.people[ p.y ].name.localeCompare( G.people[ q.y ].name ) );
	const stale = new Set(), sets = [];
	while ( sets.length < 60 ) {
		const chains = [], used = new Set(), fresh = ( f ) => ( stale.has( f.x ) ? 0 : 1 ) + ( stale.has( f.y ) ? 0 : 1 );
		// (a sort keeps the order of those as fresh as each other: the loudest first)
		for ( const f of ( sets.length ? found.slice().sort( ( p, q ) => fresh( q ) - fresh( p ) ) : found ) ) {
			if ( chains.length >= want ) {
				break;
			}
			if ( !used.has( f.x ) && !used.has( f.y ) ) {
				chains.push( [ a, f.x, f.y, b ] );
				used.add( f.x ).add( f.y );
			}
		}
		if ( sets.length && ( !chains.length || chains[ 0 ].slice( 1, -1 ).every( ( v ) => stale.has( v ) ) ) ) {
			break;                                          // nobody left who has not stood on a way
		}
		sets.push( chains );
		used.forEach( ( v ) => stale.add( v ) );
		if ( !chains.length ) {
			break;
		}
	}
	const out2 = sets[ ( ( turn % sets.length ) + sets.length ) % sets.length ];
	return Object.defineProperty( out2, 'turns', { value: sets.length } );      // beside the list, not one of it
}

/** The Bacon number: hops from one picker to another, or -1. */
export function hops( G, a, b ) {
	return distances( G, a )[ b ];
}

/* ------------------------------------------------------------------------------------------------------------
 * The challenge (Justin, #connectome, 17 Nov 2026, 17:40Z): /bacon/challenge/Vickie_Vaughn puts the reader at a
 * random picker some hops from Vickie, and they find their way to her, picker by picker, the jumps counted.
 * --------------------------------------------------------------------------------------------------------- */

/** Whom an address asks the reader to find: /bacon/challenge/<name>, an underscore for a space, or
 *  ?challenge=<name>. '' when it asks for a challenge and names no one (/bacon/challenge: challengeGoal finds
 *  someone); null when it asks for no challenge. */
export function challengeOf( pathname, search ) {
	const m = /\/bacon\/challenge(?:\/([^/?#]*))?\/?$/.exec( pathname || '' );
	let raw = m ? m[ 1 ] || '' : new URLSearchParams( search || '' ).get( 'challenge' );
	if ( raw === null ) {
		return null;
	}
	if ( m ) {
		try {
			raw = decodeURIComponent( raw );
		} catch ( e ) {}                                             // a stray % in the address: read as written
	}
	return raw.replace( /_/g, ' ' ).replace( /\s+/g, ' ' ).trim();
}

/**
 * Whom to find when the challenge's address names no one (Justin, #connectome, 19 Nov 2026, 03:19Z: "target the
 * URL first, or a random person if nobody in the URL"): someone at random from landable()'s, the pickers the graph
 * may open on, for whom there's somewhere `band` jumps out to start (as challengeStart starts); failing them, anyone
 * with a page; failing them, anyone at all; and failing a start that far out, anyone a start leads to at all. null
 * when nobody can be found from anywhere. rand: Math.random, but for the tests.
 */
export function challengeGoal( G, rand = Math.random, band = [ 3, 4 ] ) {
	const pools = [ landable( G ), G.people.filter( ( p ) => p.page ).map( ( p ) => p.id ), G.people.map( ( p ) => p.id ) ];
	for ( const [ lo, hi ] of [ band, [ 1, Infinity ] ] ) {
		for ( const pool of pools ) {
			const left = pool.slice();
			while ( left.length ) {
				const to = left.splice( Math.min( left.length - 1, Math.floor( rand() * left.length ) ), 1 )[ 0 ];
				if ( playedDistances( G, to ).some( ( x ) => x >= lo && x <= hi ) ) {
					return to;
				}
			}
		}
	}
	return null;
}

/**
 * Where a challenge starts: a picker `band` jumps (playedDistances) from the goal (3 or 4: far enough to need finding, near enough to
 * find), else as far as anyone is, at least one hop. Of those, the ones with a page, when there are three or more,
 * so a reader lands somewhere with a face and not always the same one; chosen with rand (Math.random's shape). { from, par } (par: the fewest jumps there), or
 * null when nobody the sources know leads to the goal.
 */
export function challengeStart( G, to, rand = Math.random, band = [ 3, 4 ] ) {
	const d = playedDistances( G, to );
	const at = ( lo, hi ) => {
		const all = G.people.filter( ( p ) => d[ p.id ] >= lo && d[ p.id ] <= hi );
		const paged = all.filter( ( p ) => p.page );
		return ( paged.length >= 3 ? paged : all ).map( ( p ) => p.id );      // a choice among faces, or among everyone
	};
	let pool = at( band[ 0 ], band[ 1 ] );
	if ( !pool.length ) {
		let most = 0;
		for ( const x of d ) {
			most = Math.max( most, x );
		}
		pool = most >= 1 ? at( most, most ) : [];
	}
	if ( !pool.length ) {
		return null;
	}
	const from = pool[ Math.min( pool.length - 1, Math.floor( rand() * pool.length ) ) ];
	return { from, par: d[ from ] };
}

/** The kinds of place the Oracle offers to start from, in the order it offers them: one of each (oraclePick). */
export const ORACLE_KINDS = [ 'track', 'picker', 'show', 'band' ];
/** The fewest pickers a show or a band has on it to be offered: fewer is a line, not a constellation. */
const ORACLE_CAST = 3;
/**
 * What a picker or a band leads on to, at least, to be offered: so many pickers (`least`), so many jumps out (`out`).
 * A picker, ten they have played with (Justin, #connectome, 31 Dec 2026, 17:38Z: "it's a little bit disorienting to click
 * on a picker with so few connections that you can't see the obvious direction to a more dense part of the graph"). A
 * band, twelve two jumps from its members (18:11Z: "Maybe instead the rule needs to be 12 or more 2-hops?"; it had been
 * seven outside it at one jump): a band whose members have played with few, but with somebody who has played with many,
 * is on the way there, and one whose members have only played with one another leads nowhere.
 */
export const ORACLE_LEAST = { picker: { out: 1, least: 10 }, band: { out: 2, least: 12 } };

/**
 * Who is on one of the Oracle's places: a track's pickers or a show's; a band's newest lineup, the one its graph opens
 * on (bandScene), or everyone its page names where the page has no lineup; a picker, themselves.
 */
export function oracleCast( G, it ) {
	if ( it.kind === 'picker' ) {
		return [ it.id ];
	}
	if ( it.kind !== 'band' ) {
		return G.pieces[ it.piece ].cast;
	}
	const band = bandPage( G, it.name );
	const all = bandMembers( G, band ), eras = ( band.eras || [] ).filter( ( e ) => !!G.music[ e ] );
	return ( eras.length ? all.filter( ( mb ) => mb.eras.includes( eras[ eras.length - 1 ] ) ) : all ).map( ( mb ) => mb.id );
}

/** Whom an Oracle place leads on to: the pickers who are `out` jumps, and no fewer, from those on it (oracleCast), by who
 *  has played with whom. */
export function oracleBeyond( G, it, out = 1 ) {
	let edge = oracleCast( G, it );
	const seen = new Set( edge );
	for ( let i = 0; i < out; i++ ) {
		const next = [];
		for ( const id of edge ) {
			for ( const [ o, tie ] of G.adj[ id ] ) {
				if ( tie.played && !seen.has( o ) ) {
					seen.add( o );
					next.push( o );
				}
			}
		}
		edge = next;
	}
	return edge;
}

/**
 * Where the Oracle offers to start (Justin, #connectome, 19 Nov 2026, 07:10Z: "four mini constellations ... randomly
 * chosen, but each either itself a permanent-release studio track or a picker with a 1-degree connection to one"; and
 * 30 Dec 2026, 03:24Z: "one track * one picker * one show * one band"):
 * every track of a Permanent Release that isn't a show; every picker on one of them; every Permanent show with a tape
 * to play; every band with a verified page. A show or a band has three pickers or more, and a picker or a band leads on
 * to as many others as ORACLE_LEAST asks (oracleBeyond).
 * Returns [{ kind: 'track' | 'show', piece } | { kind: 'picker', id } | { kind: 'band', name }].
 */
export function oracleItems( G ) {
	const tracks = G.pieces.filter( ( p ) => p.kind === 'track' && G.music[ p.m ].kind !== 'show' && G.music[ p.m ].tier === PERMANENT );
	const far = ( it ) => oracleBeyond( G, it, ORACLE_LEAST[ it.kind ].out ).length >= ORACLE_LEAST[ it.kind ].least;
	const pickers = [ ...new Set( tracks.flatMap( ( t ) => t.cast ) ) ].sort( ( x, y ) => x - y ).map( ( id ) => ( { kind: 'picker', id } ) ).filter( far );
	const shows = G.pieces.filter( ( p ) => p.kind === 'show' && p.cast.length >= ORACLE_CAST && G.music[ p.m ].tier === PERMANENT && !!tapeOf( G.music[ p.m ] ) );
	const bands = ( G.bands || [] ).map( ( b ) => ( { kind: 'band', name: b.name } ) ).filter( ( it ) => oracleCast( G, it ).length >= ORACLE_CAST && far( it ) );
	return tracks.map( ( t ) => ( { kind: 'track', piece: t.id } ) ).concat( pickers,
		shows.map( ( p ) => ( { kind: 'show', piece: p.id } ) ), bands );
}

/**
 * n of oracleItems() at random (rand: Math.random's shape): one of each kind, in ORACLE_KINDS' order, and where a kind
 * has none, others in its place at the end. Of the shows, one night of each act stands for it, so an act nobody has
 * taped but once is offered as often as one with ninety tapes. With a goal (a challenge), none that is the goal or has
 * them on it, nor any the goal can't be reached from; of the rest, those three to six jumps from the goal first (a
 * track, a show or a band: from the nearest picker on it), then the nearer and the farther, and last any with somebody
 * on it who leads nowhere (a band's member no source has played with anyone), since the reader may pick them to start
 * from. So it can come back with fewer than n.
 */
export function oraclePick( G, goal, rand = Math.random, n = 4 ) {
	const d = goal === undefined || goal === null ? null : playedDistances( G, goal );
	const nights = ( list ) => {                                     // of each act, whichever of its nights comes first
		const seen = new Set();
		return list.filter( ( it ) => {
			const act = it.kind === 'show' ? folded( G.music[ G.pieces[ it.piece ].m ].artist ) : '';
			return !act || ( !seen.has( act ) && !!seen.add( act ) );
		} );
	};
	// shuffled, a night kept of each act, and shuffled again: an act with many nights is early in the first
	const shuffled = ( list ) => shuffle( nights( shuffle( list, rand ) ), rand );
	const items = oracleItems( G );
	const stuck = ( it ) => oracleCast( G, it ).some( ( id ) => d[ id ] < 0 );
	const order = d ? [ ( x ) => x >= 3 && x <= 6, ( x ) => x >= 1 && x < 3, ( x ) => x > 6 && x < Infinity ]
		.flatMap( ( fits ) => shuffled( items.filter( ( it ) => fits( itemJumps( G, d, it ) ) && !stuck( it ) ) ) )
		.concat( shuffled( items.filter( ( it ) => stuck( it ) && itemJumps( G, d, it ) > 0 && itemJumps( G, d, it ) < Infinity ) ) ) : shuffled( items );
	const each = ORACLE_KINDS.map( ( kind ) => order.find( ( it ) => it.kind === kind ) ).filter( Boolean );
	return each.concat( order.filter( ( it ) => !each.includes( it ) ) ).slice( 0, n );
}

/** How many jumps an Oracle item is from the goal, given playedDistances from it (d): by the nearest picker on it;
 *  0 where it is the goal or has them on it; -1 or Infinity where nothing leads there. */
function itemJumps( G, d, it ) {
	if ( it.kind === 'picker' ) {
		return d[ it.id ];
	}
	const ds = oracleCast( G, it ).map( ( id ) => d[ id ] );
	return ds.some( ( x ) => x === 0 ) ? 0 : Math.min( ...ds.filter( ( x ) => x > 0 ).concat( [ Infinity ] ) );
}

function shuffle( list, rand ) {
	const out = list.slice();
	for ( let i = out.length - 1; i > 0; i-- ) {
		const j = Math.min( i, Math.floor( rand() * ( i + 1 ) ) );
		[ out[ i ], out[ j ] ] = [ out[ j ], out[ i ] ];
	}
	return out;
}

/**
 * Whom the Oracle sets to find when nobody is named: someone four of its tracks and their pickers are three to six
 * jumps from, and a show, and a band, so the game from any of the four it offers is worth playing (its tracks and
 * pickers are all near one another, and challengeGoal's pick is often a jump or two from them). Of landable()'s at
 * random, then anyone with a page; `tries` of each at most; failing that, whoever had the most; failing all,
 * challengeGoal's.
 */
export function oracleGoal( G, rand = Math.random, tries = 80 ) {
	const items = oracleItems( G ), wide = [ 'show', 'band' ].filter( ( kind ) => items.some( ( it ) => it.kind === kind ) );
	let best = null, most = 0;
	for ( const pool of [ landable( G ), G.people.filter( ( p ) => p.page ).map( ( p ) => p.id ) ] ) {
		for ( const to of shuffle( pool, rand ).slice( 0, tries ) ) {
			const d = playedDistances( G, to );
			const far = items.filter( ( it ) => {
				const x = itemJumps( G, d, it );
				return x >= 3 && x <= 6;
			} );
			const n = Math.min( 4, far.filter( ( it ) => !wide.includes( it.kind ) ).length ) + wide.filter( ( kind ) => far.some( ( it ) => it.kind === kind ) ).length;
			if ( n === 4 + wide.length ) {
				return to;
			}
			if ( n > most ) {
				best = to;
				most = n;
			}
		}
	}
	return best !== null ? best : challengeGoal( G, rand );
}

/** Where a track is drawn: its song's own view where a page charts a cut of it (the pickers round the song), else
 *  the track as a piece. */
export function trackView( G, piece ) {
	const pc = G.pieces[ piece ];
	const cuts = Object.entries( G.songcast || {} ).filter( ( [ , c ] ) => c.song === pc.song );
	const cut = cuts.find( ( [ , c ] ) => ( c.on || [] ).includes( pc.m ) ) || cuts[ 0 ];
	return cut ? { s: cut[ 1 ].song, cut: cut[ 0 ] } : { m: piece };
}

/** Hops along lines of playing together only (tie.played): a challenge's jumps are the ones the list and the ring
 *  offer, and two who only share a record are no step there. */
export function playedDistances( G, src ) {
	const dist = new Int32Array( G.people.length ).fill( -1 );
	let frontier = [ src ];
	dist[ src ] = 0;
	while ( frontier.length ) {
		const next = [];
		for ( const u of frontier ) {
			for ( const [ v, tie ] of G.adj[ u ] ) {
				if ( tie.played && dist[ v ] < 0 ) {
					dist[ v ] = dist[ u ] + 1;
					next.push( v );
				}
			}
		}
		frontier = next;
	}
	return dist;
}

/**
 * The way a reader went, as a chain: each picker they stood at, in order, with a loop cut out wherever they came
 * back to someone (all between comes off). steps: each step's two pickers and the tie between them, null where
 * they never shared anything (a step taken by typing a name, not along a line).
 */
export function wayOf( G, path ) {
	const way = [];
	for ( const id of path ) {
		const at = way.indexOf( id );
		if ( at >= 0 ) {
			way.length = at + 1;
		} else {
			way.push( id );
		}
	}
	return { way, steps: way.slice( 1 ).map( ( v, i ) => ( { u: way[ i ], v, tie: G.adj[ way[ i ] ].get( v ) || null } ) ) };
}

/** Who stands between two pickers a step apart, having played with both: one of `prefer` if any is, else the
 *  first; undefined when nobody does. A click on someone a step further out is two jumps, by way of this one. */
export function bridgeOf( G, u, v, prefer = [] ) {
	const both = [];
	for ( const [ m, t ] of G.adj[ u ] ) {
		const back = G.adj[ m ].get( v );
		if ( t.played && back && back.played && m !== v ) {
			both.push( m );
		}
	}
	return both.find( ( m ) => prefer.includes( m ) ) ?? both[ 0 ];
}

/** The songs along a way that play in Rabbithole, in the order walked, each once: [{ m, song, to }], to being
 *  playOf's address. */
export function wayPlays( G, steps ) {
	const out = [], seen = new Set();
	for ( const st of steps ) {
		for ( const e of st.tie ? st.tie.ev : [] ) {
			for ( const song of e.songs ) {
				const to = playOf( G, G.music[ e.m ], song );
				if ( to && !seen.has( song ) ) {
					seen.add( song );
					out.push( { m: e.m, song, to } );
				}
			}
		}
	}
	return out;
}

/**
 * What plays between two pickers a step apart, for "Play this rabbithole" (Justin, #rabbithole, 1 Dec 2026): of what
 * they share, in the order their line says it, the first that plays in Rabbithole and is not in `skip` (playOf's
 * addresses, the ones a way has already) -- a track of our own, or a tape, by the song the source names between them
 * where it names one. { m, song, to }, or null where nothing they share plays.
 */
export function stepPlay( G, tie, skip = new Set() ) {
	for ( const e of tie ? tie.ev : [] ) {
		for ( const song of ( e.songs.length ? e.songs : [ '' ] ) ) {
			const to = playOf( G, G.music[ e.m ], song );
			if ( to && !skip.has( to ) ) {
				return { m: e.m, song, to };
			}
		}
	}
	return null;
}

/* ------------------------------------------------------------------------------------------------------------
 * Saying it
 * --------------------------------------------------------------------------------------------------------- */

const MONTHS = [ 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec' ];

/** A date as the source wrote it, made easier to read where its shape is certain. */
export function when( date ) {
	const s = String( date || '' ).trim();
	let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec( s );
	if ( m && +m[ 2 ] >= 1 && +m[ 2 ] <= 12 ) {
		// Discogs writes a month with no day as day 00 ("2024-05-00"): "May 2024", not "0 May 2024"
		return ( +m[ 3 ] ? `${ +m[ 3 ] } ` : '' ) + `${ MONTHS[ +m[ 2 ] - 1 ] } ${ m[ 1 ] }`;
	}
	if ( m && m[ 2 ] === '00' && m[ 3 ] === '00' ) {
		return m[ 1 ];                                               // and a year alone as 2024-00-00
	}
	m = /^block (\d+)$/.exec( s );
	if ( m ) {
		return 'block ' + m[ 1 ].replace( /\B(?=(\d{3})+(?!\d))/g, ',' );
	}
	return s;
}

/**
 * A night, said shorter and shorter: "16 Jul 2026", "Jul 2026", "2026". A label that leads with where a show was
 * gives the place its letters and takes as much of the night as fits beside it; the whole night is in the note. A
 * date that is not a day of the calendar (a block height) has only the one way to say it.
 */
/**
 * The year a night was, where a show's date says it: its own, or the year an Ethereum block height falls in (arthel
 * dates its shows by block). After the merge a block is every twelve seconds from 15,537,394 (15 Sep 2022,
 * 06:42:42Z); before it, the average from the genesis block, which is near enough for a year.
 * Justin, #connectome, 22 Nov 2026, 21:55Z: "let's not say "block <n>" - in most cases, the year is enough!"
 * And a day written in words, its year last ("3 April, 2024", as arthel dates 4masks; "April 3rd, 2024";
 * "Apr 2024"): read as no year, 4masks stood as undated on the cards of the twelve on it (magent, #connectome,
 * 8 Dec 2026, 14:23Z). Anything else ("196x") says no year here.
 */
const SPELLED = /^(?:\d{1,2}(?:st|nd|rd|th)?\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]{0,6}\.?(?:\s+\d{1,2}(?:st|nd|rd|th)?)?,?\s+(\d{4})$/i;
export function yearOf( date ) {
	const s = String( date || '' ).trim();
	const y = /^(\d{4})(?:-|$)/.exec( s ) || SPELLED.exec( s );
	if ( y ) {
		return y[ 1 ];
	}
	const b = /^block (\d+)$/.exec( s );
	if ( !b ) {
		return '';
	}
	const n = +b[ 1 ], MERGE = 15537394, AT = 1663224162, GENESIS = 1438269973;
	const t = n >= MERGE ? AT + ( n - MERGE ) * 12 : GENESIS + n * ( AT - GENESIS ) / MERGE;
	return String( new Date( t * 1000 ).getUTCFullYear() );
}

/**
 * A show's night as a line says it: the day, where its date is a day of the calendar; the year, where arthel dates
 * it by block (yearOf), in a heading as in a pill (magent, #merch, 23 Nov 2026: "The biggest type on the page still
 * says block"). `full` says the block after the year, for the record: a show's card and its closer look do.
 */
export function night( date, full ) {
	const day = when( date ), year = /^block /.test( day ) ? yearOf( date ) : '';
	return year ? ( full ? year + ' · ' + day : year ) : day;
}

const WEEKDAYS = [ 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat' ];

/** A day of the calendar in words, its weekday first: "Sun 20 Dec 2026". '' for a day the calendar hasn't got. */
function dayWords( y, mo, d ) {
	const t = new Date( Date.UTC( y, mo - 1, d ) );
	return t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? `${ WEEKDAYS[ t.getUTCDay() ] } ${ d } ${ MONTHS[ mo - 1 ] } ${ y }` : '';
}

/** A time of day in words, as a show's page writes it: "4:20 PM". */
const clockWords = ( h, mi ) => `${ h % 12 || 12 }:${ String( mi ).padStart( 2, '0' ) } ${ h < 12 ? 'AM' : 'PM' }`;

/**
 * A moment, unix seconds, on a clock: { y, mo, d, h, mi, zone: the clock's short name }. zone: an IANA zone, or
 * undefined for the reader's own. null where the browser doesn't know the zone.
 */
function onClock( at, zone ) {
	try {
		const parts = new Intl.DateTimeFormat( 'en-US', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric',
			hour: 'numeric', minute: 'numeric', hourCycle: 'h23', timeZoneName: 'short' } ).formatToParts( new Date( at * 1000 ) );
		const p = Object.fromEntries( parts.map( ( x ) => [ x.type, x.value ] ) );
		return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, zone: p.timeZoneName || '' };
	} catch ( e ) {
		return null;
	}
}

/**
 * When a show was, as its card says it (Justin, #connectome, 21 Dec 2026, 03:07Z: "let's have a date (and if known, a
 * time) in the cards for shows"): its day, and its time where a source says it, on the show's own clock: "Sun 20 Dec
 * 2026, 4:20 PM". m: a show, as G.music has it; its night is graph.json's (tools/show_nights.py), [at, zone, day,
 * clock, how, ahead]:
 *   - its page writes the day ('page'): that day, and the time where the page writes one;
 *   - its block is its moment ('block'): the block's day and time on the show's clock (arthel's zone), or, where no
 *     source names the show's clock, on the reader's, named ("9:17 PM EST"): a block's time is the world's, and by
 *     it a show at 9 PM in Nashville is the next day;
 *   - its block marks only its day ('day', a video's): that day, by the world's clock, with no time;
 *   - a block yet to come, reckoned at twelve seconds a block, says "about".
 * A tape's night is a day already ("2024-07-16"), said with its weekday. '' for a show none of these dates.
 */
export function showWhen( m ) {
	const e = m && m.night;
	if ( e && e[ 4 ] === 'page' ) {
		const d = /^(\d{4})-(\d\d)-(\d\d)$/.exec( e[ 2 ] || '' ), c = /^(\d\d):(\d\d)$/.exec( e[ 3 ] || '' );
		const day = d ? dayWords( +d[ 1 ], +d[ 2 ], +d[ 3 ] ) : '';
		return day && c ? day + ', ' + clockWords( +c[ 1 ], +c[ 2 ] ) : day;
	}
	if ( e && e[ 0 ] ) {
		const zone = e[ 4 ] === 'day' ? e[ 1 ] || 'UTC' : e[ 1 ] || undefined;
		const own = zone !== undefined && onClock( e[ 0 ], zone ), t = own || onClock( e[ 0 ] );   // a zone the browser lacks: the reader's
		const day = t ? dayWords( t.y, t.mo, t.d ) : '';
		if ( day ) {
			return ( e[ 5 ] ? 'about ' : '' ) + day + ( e[ 4 ] === 'day' ? '' : ', ' + clockWords( t.h, t.mi ) + ( own ? '' : ' ' + t.zone ) );
		}
	}
	const s = /^(\d{4})-(\d{2})-(\d{2})$/.exec( String( ( m && m.date ) || '' ).trim() );
	return s ? dayWords( +s[ 1 ], +s[ 2 ], +s[ 3 ] ) : '';
}

/**
 * What a show's card and its closer look say, line by line: whose, where, when, its set stones, how many on stage.
 * The stones come before the count, which the ring says too: a card has room for only so many lines, and it cut a
 * show's second stone off while the graph drew both gems beside it (magent, #merch, 23 Nov 2026). The card says two
 * lines of stones at most, the second "and n more" where there are more than two; `all`, the closer look, every one.
 */
export function showSays( G, piece, all ) {
	const m = G.music[ piece.m ], n = naming( G, { m: piece.m, how: STAGE, songs: [] } );
	const stones = stonesOf( G, piece.id ), said = all || stones.length <= 2 ? stones : stones.slice( 0, 1 );
	const presumed = presumedOn( G, piece.m );
	const day = showWhen( m ), block = /^block /.test( when( m.date ) ) ? when( m.date ) : '';
	return [ n.band && n.band !== n.who ? n.band : '', n.place, day ? [ day, block ].filter( Boolean ).join( ' · ' ) : night( m.date, true ),
		...said.map( ( st ) => ( { stone: st } ) ),
		said.length < stones.length ? '◆ and ' + ( stones.length - said.length ) + ' more' : '',
		tapedSays( G, piece ),
		plural( piece.cast.length, 'picker' ) + ' on stage, of those the sources name',
		presumed ? plural( presumed.who.size, 'of them', 'of them' ) + ' presumed: billed to ' + presumed.band +
			', ' + presumedWhy( G, piece.m, piece.cast ) + ', so its members are as ' + presumed.band + '\'s page has them' : '' ].filter( Boolean );
}

/**
 * Who is on a show by its band's page alone (PRESUMED): { band, who: Set of pickers }, or null, by the piece's own tape.
 */
export function presumedOn( G, m ) {
	const said = G.presumed && G.presumed[ m ];
	return said ? { band: said[ 0 ], who: new Set( said[ 1 ] ) } : null;
}

/**
 * Why a show's band is presumed, in words: its tape names nobody in the band; or nobody but the one it goes by. A
 * band that goes by its leader's name is named on every tape of its own ("Billy Strings" is the man, and the band
 * he fronts: Justin, #connectome, 18 Dec 2026, 21:24Z), so he is on the stage by the tape and the rest by the band's
 * page (tools/connectome_card.py, presume), and "names nobody in it" was said of a tape that names him.
 * cast: the pickers on the show's stage. '' for a show nobody is presumed on.
 */
export function presumedWhy( G, m, cast ) {
	const presumed = presumedOn( G, m );
	if ( !presumed ) {
		return '';
	}
	const band = ( G.bands || [] ).find( ( b ) => b.name === presumed.band );
	const its = new Set( band ? [ band.leader, ...band.stints.map( ( s ) => s[ 0 ] ) ] : [] );
	const named = [ ...( cast || [] ) ].filter( ( id ) => its.has( id ) && !presumed.who.has( id ) && G.people[ id ] )
		.map( ( id ) => G.people[ id ].name );
	const but = named.length > 1 ? named.slice( 0, -1 ).join( ', ' ) + ' and ' + named[ named.length - 1 ] : named[ 0 ];
	return 'the tape names nobody in it' + ( named.length ? ' but ' + but : '' );
}

/**
 * What a record's or a track's card says, line by line, as a show's says showSays: what it is and whose, when and how
 * free, and how many of the pickers here are on it. (Justin, #connectome, 29 Nov 2026, 19:25Z, of a record: "one can
 * hover to get some metadata, but clicking doesn't give a card".)
 */
export function pieceSays( G, piece ) {
	const m = G.music[ piece.m ], whose = /^various( artists)?$/i.test( String( m.artist || '' ).trim() ) ? ' of various artists' : byArtist( m );
	// A track's first line names its record, and is a way to it (Justin, #connectome, 6 Dec 2026, 22:59Z: "on cards for
	// track names, it says 'a track on <record>' - let's make that a link to the bacon graph for that record"):
	// { on, title, whose }, on the record's own piece (G.whole). saidText says it as words; the card draws the link.
	if ( isEra( m ) ) {
		return [ 'a lineup of ' + m.artist + ', as its page has it', plural( piece.cast.length, 'member' ),
			'who you\'d expect to see then: no source says they played together' ];
	}
	return [ piece.kind === 'track' ? { on: G.whole[ piece.m ], title: m.title || m.key, whose } : 'a record' + whose,
		[ when( m.date ), m.tier ? tierSays( m ) : '' ].filter( Boolean ).join( ' · ' ),
		plural( piece.cast.length, 'picker' ) + ' on it, of those the sources name' ].filter( Boolean );
}

/**
 * A line of showSays or pieceSays as words: a stone ({ stone }) is its own line (stoneSays), behind a ◆, and a track's
 * record ({ on, title, whose }) is "a track on <title> by <artist>"; the card draws each with its links.
 */
export function saidText( line ) {
	return typeof line === 'string' ? line : ( line.stone ? '◆ ' + stoneSays( line.stone ) : 'a track on ' + line.title + line.whose );
}

/**
 * Where a piece's sources are (Justin, #connectome, 29 Nov 2026, 19:25Z: "We need to make it _much_ easier to drill
 * down to the source of any given connection"): each record or tape that says it, the one in the middle's first, as
 * { m, name, url, host, fetched }. name is the source by its own name; host, its site, where that isn't this wiki
 * (home); fetched, the day the build read it ('' where the graph doesn't say).
 */
export function sourcesOf( G, piece, home ) {
	const pc = G.pieces && G.pieces[ piece ];
	if ( !pc ) {
		return [];
	}
	return [ pc.m, ...( pc.also || [] ) ].filter( ( m ) => G.music[ m ] && G.music[ m ].source ).map( ( m ) => sourceOf( G, m, home ) );
}

/** One record's or tape's source, as sourcesOf says each. */
export function sourceOf( G, id, home ) {
	const m = G.music[ id ], name = sourceName( m.source, m ), host = hostOf( m.source, home );
	return { m: id, name, url: m.source, host: host && host !== name ? host : '',
		fetched: /^\d{4}-\d{2}-\d{2}/.test( m.fetched || '' ) ? when( m.fetched.slice( 0, 10 ) ) : '' };
}

/** A source by its own name, from its address: what a reader knows it as. A tape outside etree is archive.org's, not the Live Music Archive's. */
export function sourceName( url, m ) {
	const u = String( url || '' );
	if ( /archive\.org/.test( u ) ) {
		if ( m && /^78:/.test( m.key || '' ) ) {
			return 'the Great 78 Project';
		}
		return m && m.tier !== PERMANENT && /^lma:/.test( m.key || '' ) ? 'archive.org' : 'the Live Music Archive';
	}
	if ( /discogs\.com/.test( u ) ) {
		return 'Discogs';
	}
	if ( /musicbrainz\.org/.test( u ) ) {
		return 'MusicBrainz';
	}
	if ( /^https:\/\/[a-z0-9-]+\.bandcamp\.com\//.test( u ) ) {
		return 'Bandcamp';
	}
	if ( /github\.com\/cryptograss\/arthel/.test( u ) ) {
		return "cryptograss's own notes";
	}
	if ( /^https:\/\/(?:www\.)?si\.edu\/object\//.test( u ) ) {
		return "the Smithsonian's Folklife catalog";                  // tools/folkways.py's records (blu, 29 Nov 2026)
	}
	if ( /^https:\/\/pickipedia\.xyz\/|^\/wiki\//.test( u ) ) {
		return 'its page on PickiPedia';
	}
	return 'the source';
}

/** A link's site, "archive.org" for https://archive.org/details/…, without its www.; '' for this wiki's own (home) and for no address. */
export function hostOf( url, home ) {
	let u;
	try {
		u = new URL( String( url || '' ), 'https://pickipedia.xyz' );
	} catch ( e ) {
		return '';
	}
	const own = [ 'pickipedia.xyz' ].concat( home ? [ new URL( home, 'https://pickipedia.xyz' ).hostname ] : [] );
	const host = u.hostname.replace( /^www\./, '' );
	return !/^https?:$/.test( u.protocol ) || own.includes( u.hostname ) || own.includes( host ) || !/^(?:https?:)?\/\//.test( String( url ) ) ? '' : host;
}

/**
 * A band as a show's pill names it: its leader, where the name is "<leader> and the <band>" (Justin, #connectome,
 * 22 Nov 2026, 21:55Z: "The band name is crucial ... mine can just be "Justin Holmes" instead of "Justin Holmes and
 * The Immutable String Band", in order to fit better"). Any other band as it is.
 */
export function bandShort( band ) {
	const b = String( band || '' ).trim();
	return b.replace( /\s+(?:and|&)\s+(?:the|his|her|their)\s.*$/i, '' ).trim() || b;
}

export function nights( date ) {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec( String( date || '' ).trim() );
	const whole = when( date );
	return m && +m[ 2 ] >= 1 && +m[ 2 ] <= 12 ? [ whole, `${ MONTHS[ +m[ 2 ] - 1 ] } ${ m[ 1 ] }`, m[ 1 ] ] : ( whole ? [ whole ] : [] );
}

export function plural( n, one, many ) {
	return `${ n } ${ n === 1 ? one : ( many || one + 's' ) }`;
}

/** "3 shows and 2 records together", "3 tracks on 2 records together", "on 1 record apart: ...". */
export function together( tie ) {
	if ( !tie ) {
		return '';
	}
	if ( !tie.played ) {
		return [ tie.looseRecords ? 'on ' + plural( tie.looseRecords, 'record' ) + ' together, tracks unknown' : '',
			tie.presumed ? 'presumed on ' + plural( tie.presumed, 'show' ) + ' together: billed to a band, its lineup from the band\'s page' : '',
			( tie.eras || [] ).length ? 'in ' + tie.eras.join( ' and ' ) + ' together, by the band\'s page' : '' ]
			.filter( Boolean ).join( '; ' );
	}
	const parts = [];
	if ( tie.shows ) {
		parts.push( plural( tie.shows, 'show' ) );
	}
	if ( tie.records ) {
		parts.push( ( tie.tracks > tie.records ? plural( tie.tracks, 'track' ) + ' on ' : '' ) + plural( tie.records, 'record' ) );
	}
	return parts.join( ' and ' ) + ' together';
}

/** The same, short: "3 shows", "2 records", "same record". */
export function times( tie ) {
	if ( !tie ) {
		return '';
	}
	if ( !tie.played ) {
		return tie.looseRecords ? 'same record' : tie.presumed ? 'presumed' : ( tie.eras || [] ).length ? 'bandmates' : 'presumed';
	}
	const parts = [];
	if ( tie.shows ) {
		parts.push( plural( tie.shows, 'show' ) );
	}
	if ( tie.records ) {
		parts.push( plural( tie.records, 'record' ) );
	}
	return parts.join( ', ' );
}

/**
 * An entry of a tie as a line between two pickers says it: by its record, not by a song of it. Justin, #connectome,
 * 29 Dec 2026, 03:59Z: "I still think it makes more sense to show records and show as line connections more than
 * individual songs/tracks - especially when it's a rainbow relation"; and 19 Dec, 22:04Z, of a fork: "in the same way
 * it's more coherent for people to see show names instead of songs names from shows, this is also true of records".
 * What comes back stands for the record (naming, pieceFor), and has the songs of it the two are on together, a press
 * away. An entry that is one song on purpose keeps being it: a track of a record spread out between two (`one`), and
 * one asked for by its song (`asSong`: a fork's tine, a song of a record another line in sight has said).
 */
export function asRecord( G, e ) {
	return e && e.how === TRACK && !e.rec && !e.asSong && e.one === undefined && ( e.songs || [] ).length && G.music[ e.m ].kind !== 'show' ?
		Object.assign( {}, e, { rec: true } ) : e;
}

/** What to call one record or show two pickers share: its short name, a briefer one for a tight spot, and the whole of it. */
export function naming( G, e ) {
	const m = G.music[ e.m ];
	if ( e.rec && m.kind !== 'show' ) {
		// the record, and how many tracks of it they are on together, where that is more than one: whole at the end of
		// it, however much of the title is cut, and shorter in a tight spot (`few`)
		const n = e.songs.length, song = m.title || m.key, plus = n > 1 ? ` · ${ n } tracks` : '';
		return { glyph: 'record', short: song + plus, brief: song + plus, song, plus, few: n > 1 ? ` (${ n })` : '', by: '', sur: '', rec: true,
			long: [ m.artist, m.title ].filter( Boolean ).join( ' – ' ) + ( m.date ? ` (${ when( m.date ) })` : '' ), songs: e.songs };
	}
	if ( m.kind === 'show' ) {
		// A show is known by the band and the night, where its source names the band: a taper's tape, and
		// cryptograss's own shows (Justin, #connectome, 15 Nov 2026: by the band, not the show's title).
		// Any other goes by its own name.
		const tape = !!m.artist;
		const band = m.artist || '';
		// And by where it was, where its source says (Justin, #connectome, 21 Nov 2026: "if the name of the show
		// (festival or if the show itself has a name), city and venue are available, display them in various
		// relevant places. These are better at evoking memories and observations than just the dates."). A label
		// leads with the show's own name, else its venue, else its band; the band, the town and the night are in
		// `sub` and `long`, which go wherever there is room for a line.
		// Its own name: what the build says is one, or, with no band said, its title, as before.
		const own = ( m.name && m.name !== band ? m.name : '' ) || ( tape ? '' : m.title || '' );
		const who = own || m.venue || band;
		const day = when( m.date );
		// the town once: a taper's venue often has it already ("Ryman Auditorium, Nashville, TN")
		const town = ( m.city || '' ).split( ',' )[ 0 ].trim().toLowerCase();
		const city = town && ( m.venue || '' ).toLowerCase().includes( town ) ? '' : m.city;
		const place = [ m.venue !== who ? m.venue : '', city ].filter( Boolean ).join( ', ' );
		// A show says its night wherever it is named, so it is never taken for a band or a picker (Justin,
		// #connectome, 15 Nov 2026); `day` is kept apart, so a tight spot cuts the name and keeps the night. One
		// with a name of its own gives up the night first (`named`): no other show has that name.
		// The pill's words: the band, short, where it isn't the name already; the name; the year (Justin, 22 Nov
		// 2026, 21:55Z). The rest of the night, block and all, is in `long`.
		const crew = bandShort( band ), y = yearOf( m.date ), year = y && !who.includes( y ) ? y : '';   // "Festival MY 2023" says its own year
		const dated = [ crew && crew !== who && band !== who ? crew : '', who === band ? crew : who, year ].filter( Boolean ).join( ' · ' );
		// `long`, the line under its name: the rest of it. A tape's is archive.org's own sentence ("X Live at Y on
		// Z"), with the town; any other's is its band, where the name is not the band's, where it was, and its night.
		// A show whose source says nothing of where it was keeps the line it had: its title, or its night.
		const sentence = !own && / live at /i.test( m.title || '' );
		const placeless = !m.name && !m.venue && !m.city;
		return { glyph: 'show', short: dated, brief: dated, who, day, year, band, crew: crew !== who && band !== who ? crew : '', place, named: !!own,
			placed: !own && !!m.venue, days: nights( m.date ),
			long: placeless ? ( tape ? ( m.title && m.title !== who ? m.title : who ) : day ) :
				( sentence ? [ m.title, city ] : [ who !== band ? band : '', place, day ] ).filter( Boolean ).join( ' · ' ),
			songs: e.songs };
	}
	const record = [ m.artist, m.title ].filter( Boolean ).join( ' – ' ) + ( m.date ? ` (${ when( m.date ) })` : '' );
	if ( e.how === TRACK && e.songs.length ) {
		// A song's pill says who wrote it, where its page says, between its name and its "+n" (Justin, #connectome, 23
		// Nov 2026, 18:30Z: "Let's show the authors' name in song pills in most situations"); `brief` is the song and
		// its "+n" alone, for a pill with no room for them.
		const more = e.songs.length - 1, plus = more ? ` +${ more }` : '', by = authorsOf( G, e.songs[ 0 ] );
		const who = by === null ? '' : ( by === TRAD ? 'trad.' : by.join( ' & ' ) );
		// and, where the whole name won't go, the surname: "August · Holmes +7"
		const sur = by === null ? '' : ( by === TRAD ? 'trad.' : by.map( ( n ) => n.trim().split( /\s+/ ).pop() ).join( ' & ' ) );
		return { glyph: 'track', short: e.songs[ 0 ] + ( who ? ' · ' + who : '' ) + plus, brief: e.songs[ 0 ] + plus, song: e.songs[ 0 ], plus, by: who, sur,
			long: record, songs: e.songs };
	}
	if ( isEra( m ) ) {
		return { glyph: 'era', short: m.title || m.key, brief: m.title || m.key, long: ( m.title || m.key ) + ', a lineup by the band\'s page', songs: [] };
	}
	return { glyph: 'record', short: m.title || m.key, brief: m.title || m.key, long: record, songs: e.songs };
}

/** What the wiki says of a song that the tradition carries (graph.json `authors`). */
export const TRAD = 'traditional';

/**
 * Who wrote a song, as its Song page says (graph.json `authors`, tools/connectome_card.py song_authors): their names
 * as written, TRAD where the page says it is traditional, or null where the page says neither or there is no page.
 * The graph's own spelling first, then any spelling that agrees (songKey).
 */
export function authorsOf( G, song ) {
	const all = ( G && G.authors ) || {};
	let said = Object.prototype.hasOwnProperty.call( all, song ) ? all[ song ] : undefined;
	if ( said === undefined && song ) {
		const k = songKey( song ), other = Object.keys( all ).find( ( s ) => songKey( s ) === k );
		said = other === undefined ? undefined : all[ other ];
	}
	if ( said === TRAD ) {
		return TRAD;
	}
	return Array.isArray( said ) && said.length ? said.map( String ) : null;
}

/** A song's line under its name on a card (Justin, 23 Nov 2026, 18:30Z): "by <author(s)>", or "traditional"; '' where nobody says. */
export function bySays( G, song ) {
	const by = authorsOf( G, song );
	return by === null ? '' : ( by === TRAD ? 'traditional' : 'by ' + ( by.length > 2 ? by.slice( 0, -1 ).join( ', ' ) + ' & ' + by[ by.length - 1 ] : by.join( ' & ' ) ) );
}

/**
 * Where a song on a record plays in Rabbithole, as a path on the wiki; '' when it doesn't. A record cryptograss cut
 * itself has its tracks there, by the track its Song page names: the same song on a taper's tape is another recording,
 * and plays from the tape (tapePlay), with or without a song named.
 */
export function playOf( G, m, song ) {
	if ( tapeOf( m ) ) {
		return tapePlay( m, song );
	}
	const cid = m && m.kind === 'record' && m.key.indexOf( 'arthel:' ) === 0 ? cutHere( G, m.id, song ) : '';
	return cid ? '/rabbithole/?track=' + encodeURIComponent( cid ) : '';
}

/**
 * A record of ours, its tracks that play, in its order: [ [ cid, cut ] ]. Each is this record's own cut of the song: by
 * the song's one cid in G.plays, Vowel Sounds went without its Barlow's Jig, which 4masks has a cut of too.
 */
export function tracksOf( G, mi ) {
	const m = G.music[ mi ];
	return Object.entries( G.songcast || {} ).filter( ( [ cid, c ] ) => ( c.on || [] ).includes( mi ) && playOf( G, m, c.song ) === '/rabbithole/?track=' + encodeURIComponent( cid ) )
		.sort( ( x, y ) => ( parseInt( x[ 1 ].number, 10 ) || 999 ) - ( parseInt( y[ 1 ].number, 10 ) || 999 ) );
}

/**
 * The track of a song on this record (m, as graph.json numbers it), out of the cuts its Song page states (songcast):
 * a song cut on two records plays the one asked from (Justin, #connectome, 21 Dec 2026, 01:59Z: Barlow's Jig pressed
 * on Vowel Sounds played the 4masks cut, the page's first). A cut on this record with no track of its own plays
 * nothing, rather than another record's; with no cut stated here, the track the Song page names (G.plays), unless
 * that is another record's cut. '' for none.
 */
function cutHere( G, m, song ) {
	const k = songKey( song );
	const cuts = Object.entries( G.songcast || {} ).filter( ( [ , c ] ) => songKey( c.song ) === k );
	const here = cuts.find( ( [ , c ] ) => ( c.on || [] ).includes( m ) );
	if ( here ) {
		return here[ 0 ].indexOf( '|' ) < 0 ? here[ 0 ] : '';      // a cut with no track is keyed by its record and song
	}
	const cid = G.plays[ song ];
	return cid && !cuts.some( ( [ key ] ) => key === cid ) ? cid : '';
}

/* ------------------------------------------------------------------------------------------------------------
 * Inside out: the music as the circles, the pickers as the lines
 * --------------------------------------------------------------------------------------------------------- */

/**
 * What a line between two pickers says, of what they share that no other line in sight has said (`heard`, the
 * pieces said so far): Justin, #connectome, 15 Nov 2026, "try not to use the same connecting show/song more than
 * once". Their entries in the order they come (see standing), the ones named up front where there are any; and once
 * every show and record of theirs is said, each song they share in turn (sayings).
 * Returns { piece, e }, e with the song to say first; undefined when everything has been said.
 */
export function unsaid( G, tie, heard ) {
	for ( const say of sayings( G, tie ) ) {
		if ( !heard.has( say.piece ) ) {
			return say;
		}
	}
	return undefined;
}

/**
 * Everything a line between two pickers may say, in the order it's said: what they share that is named up front (on
 * one stage or one track, a Full or Permanent Release; where there's nothing such, the first thing; with a lens on,
 * what it takes in before them), the entry `first` first: each show and each record (asRecord), and only after all of
 * those each song of theirs on its own, for a line whose records are said on others already. Yields { piece, e }, e
 * with that song first.
 */
export function* sayings( G, tie, first = null ) {
	const ev = tie.ev.filter( ( e ) => e.how >= STAGE && G.music[ e.m ].tier >= FULL );
	let pool = ev.length ? ev : tie.ev.slice( 0, 1 );
	const lensed = LENS ? tie.ev.filter( ( e ) => e.how >= STAGE && inLens( G.music[ e.m ] ) ) : [];
	if ( lensed.length ) {                                         // with a lens on, what it takes in is said first
		pool = lensed.concat( pool.filter( ( e ) => !lensed.includes( e ) ) );
	}
	const said = first && pool.includes( first ) ? [ first ].concat( pool.filter( ( x ) => x !== first ) ) : pool;
	for ( const e of said ) {
		const one = asRecord( G, e );
		yield { piece: pieceFor( G, one ), e: one };
	}
	for ( const e of said ) {
		for ( const song of asRecord( G, e ).rec ? e.songs : [] ) {
			const one = Object.assign( {}, e, { songs: [ song, ...e.songs.filter( ( x ) => x !== song ) ], asSong: true } );
			yield { piece: pieceFor( G, one ), e: one };
		}
	}
}

/**
 * Whose a song is, of those on the track: its recording artists (made) and whoever its Song page says wrote it
 * (wrote). null for a piece that is no one song: a show, a record whole.
 */
export function whose( G, piece ) {
	const pc = G.pieces[ piece ];
	if ( !pc || pc.kind !== 'track' ) {
		return null;
	}
	const on = ( x ) => pc.cast.includes( x );
	return { artists: ( ( G.made || [] )[ pc.m ] || [] ).filter( on ),
		writers: ( ( G.wrote && G.wrote.get( pc.m + '\n' + songKey( pc.song ) ) ) || [] ).filter( on ) };
}

/**
 * May a line that says this piece end at `end`, with `seen` in view (a Set of the pickers named there, the middle
 * among them)? At the other end of a song's line (Justin, #connectome, 15 Nov 2026, 07:29Z): 1 the recording artist
 * who made it; 2 the writer, if they're on the track; 3 another of the ensemble, if 1 and 2 are in the view already.
 * So a song may end at its artist or its writer, and at anyone else only where an artist of it and a writer of it
 * (of those on the track: one who isn't can't stand at the end of its line) are in sight. A show, or a record whole,
 * may end anywhere.
 */
export function mayEnd( G, piece, end, seen ) {
	const o = whose( G, piece );
	if ( !o || o.artists.includes( end ) || o.writers.includes( end ) ) {
		return true;
	}
	const there = ( xs ) => !xs.length || xs.some( ( x ) => seen.has( x ) );
	return there( o.artists ) && there( o.writers );
}

/**
 * How near the front of a song's line someone stands, by one entry of their tie (07:29Z): 0, the recording artist of
 * its record; 1, the writer of one of its songs; 2, anyone else, and anyone at a show.
 */
export function claim( G, who, e ) {
	if ( !e || e.how !== TRACK || !e.songs || !e.songs.length || !G.made ) {
		return 2;
	}
	if ( ( G.made[ e.m ] || [] ).includes( who ) ) {
		return 0;
	}
	return e.songs.some( ( s ) => ( ( G.wrote && G.wrote.get( e.m + '\n' + songKey( s ) ) ) || [] ).includes( who ) ) ? 1 : 2;
}

/** What a line ending at `end` says of a tie, with `seen` in view: the first of its sayings() that may end there (mayEnd); undefined when none may. */
export function lineSays( G, tie, end, seen, first = null ) {
	for ( const say of sayings( G, tie, first ) ) {
		if ( maySay( G, say, end, seen ) ) {
			return say;
		}
	}
	return undefined;
}

/** May a line that says this end at `end`: as its piece may (mayEnd), and a record where any song of it the two are on together may. */
export function maySay( G, say, end, seen ) {
	return say.e.rec ? say.e.songs.some( ( song ) => {
		const t = trackOn( G, say.e.m, song );
		return t === undefined || mayEnd( G, t, end, seen );
	} ) : mayEnd( G, say.piece, end, seen );
}

/* ------------------------------------------------------------------------------------------------------------
 * Your rabbithole: the songs a listener has heard in Rabbithole, and who they followed from each to the next
 * --------------------------------------------------------------------------------------------------------- */

/**
 * The picker a walk's step was made by, as the graph knows them: by name; else, of those on the cut, the one whose
 * first and last names are these (a cut's page may write "Justin Holmes" for Justin Myles Holmes). null where
 * nobody here answers to it.
 */
function walker( G, name, cut ) {
	const id = find( G, name );
	if ( id !== null || !name ) {
		return id;
	}
	const words = String( name ).toLowerCase().split( /\s+/ ).filter( Boolean );
	const on = cut ? cut.pickers.map( ( p ) => p[ 0 ] ).filter( ( x ) => x >= 0 ) : [];
	const like = on.filter( ( x ) => {
		const w = G.people[ x ].name.toLowerCase().split( /\s+/ );
		return words.length > 1 && w[ 0 ] === words[ 0 ] && w[ w.length - 1 ] === words[ words.length - 1 ];
	} );
	return like.length === 1 ? like[ 0 ] : null;
}

/**
 * A walk as the graph knows it (Justin, #connectome, 15 Nov 2026: Rabbithole's "Your rabbithole" drawn as the
 * explorer draws). hops: Rabbithole's walk, oldest first: { cid, song, via: { name, instrument } | null, at }.
 * Each step: the cut the cid plays (songcast) and the piece it is in the graph (the track where the cut's record
 * has one, else the record), the song's name, who the listener followed to it (`via`, an id or null; `viaName`,
 * as the walk wrote it), when, and `again`, how many times the same song was on before in this walk.
 */
export function walkSteps( G, hops ) {
	const seen = new Map();
	return ( hops || [] ).filter( ( h ) => h && h.cid ).map( ( h, i ) => {
		const cut = G.songcast[ h.cid ] || null;
		const rec = cut && cut.on && cut.on.length ? cut.on[ 0 ] : undefined;
		const track = rec !== undefined ? trackOn( G, rec, cut.song ) ?? trackLike( G, rec, cut.song ) : undefined;
		const piece = track !== undefined ? track : ( rec !== undefined ? G.whole[ rec ] : undefined );
		const song = cut ? cut.song : String( h.song || '' ).replace( /^Song:/, '' ) || h.cid.slice( 0, 10 );
		const key = songKey( song );
		const again = seen.get( key ) || 0;
		seen.set( key, again + 1 );
		const viaName = h.via && h.via.name ? h.via.name : null;
		return { i, cid: h.cid, cut, piece, song, rec, via: viaName ? walker( G, viaName, cut ) : null, viaName,
			instrument: h.via && h.via.instrument ? h.via.instrument : '', why: h.why || null,
			at: typeof h.at === 'number' ? h.at : null, again,
			// queued by the rabbithole itself, a quest's or a chase's next song: not a playlist's (pathThrough)
			...( h.own === true ? { own: true } : {} ) };
	} );
}

/**
 * A song of a tape by its name, as a reader wants it said: without the track's number in front ("06 Althea"), the
 * taper's marks for who sits in on it ("#@China-Cat Sunflower", the notes keying each mark to a
 * guest), or the segue after it ("I Know You Rider >", "Scarlet Begonias ->"). '' for nothing.
 */
export function tapeTitle( name ) {
	return String( name || '' ).trim()
		// a number only where it can't be the song's own ("500 Miles", "16 Tons", "7 Bridges Road"): zero-padded,
		// or set off by a stop, a bracket or a dash ("06 ", "14. ", "3) ", "12 - "), or a disc and track ("d1t02")
		.replace( /^(?:d\d+t\d+[\s._-]*|0\d(?:[\s._-]+|(?=[*#@^+%$!&~]))|\d{1,3}(?:[.)]|\s+-)\s*)/i, '' )
		.replace( /^[*#@^+%$!&~]+\s*/, '' )
		.replace( /\s*-*>+\s*$/, '' )
		.trim();
}

/**
 * A song's name as two spellings of it agree: "Barlow's Jig" and "Barlows Jig", "Gm☕" and "Gm" (a Song page and a
 * record's track list don't always spell a song alike).
 */
export function songKey( name ) {
	return String( name || '' ).toLowerCase().normalize( 'NFKD' ).replace( /[\p{M}'’]/gu, '' ).replace( /[^\p{L}\p{N}]+/gu, ' ' ).trim();
}

/** A record's track whose song is spelled another way: the one track there whose name agrees with this one, if one does. */
function trackLike( G, m, song ) {
	const k = songKey( song ), like = G.pieces.map( ( pc, x ) => x ).filter( ( x ) => G.pieces[ x ].kind === 'track' && G.pieces[ x ].m === m &&
		songKey( G.pieces[ x ].song ) === k );
	return like.length === 1 ? like[ 0 ] : undefined;
}

/* ------------------------------------------------------------------------------------------------------------
 * Who else is listening: a song somebody is hearing, where a graph has it
 * --------------------------------------------------------------------------------------------------------- */

/**
 * The songs others are hearing, as Rabbithole says them ({ cid, song, n, who: [name], digs }), found in the graph: each with
 * its song's name, `cut` (the graph has the cut itself), `piece` (the track or the night it is, where the graph holds
 * one) and `music` (the records and the shows it is on, in G.music). One the graph has nowhere is left out.
 * `nightOf( row )`: the night a song of a tape is of, as a piece.
 * `digs`: who of them is in which dig, [{ id, n, who, yours }], `yours` ('along' or 'together') on the one the reader is
 * in; a player from before 31 Dec 2026 doesn't say, and its are all in one with no id.
 */
export function heardRows( G, rows, nightOf = () => undefined ) {
	const names = ( who, n ) => ( Array.isArray( who ) ? who : [] ).filter( ( w ) => typeof w === 'string' && w.trim() ).map( ( w ) => w.trim() ).slice( 0, n );
	return ( Array.isArray( rows ) ? rows : [] ).filter( ( r ) => r && typeof r.cid === 'string' && r.cid && r.n > 0 ).map( ( r ) => {
		const step = walkSteps( G, [ { cid: r.cid, song: r.song } ] )[ 0 ], piece = step.piece !== undefined ? step.piece : nightOf( r );
		const music = new Set( ( step.cut && step.cut.on ) || [] ), n = Math.floor( r.n ), who = names( r.who, n );
		if ( piece !== undefined ) {
			music.add( G.pieces[ piece ].m );
		}
		const digs = ( Array.isArray( r.digs ) ? r.digs : [] ).filter( ( d ) => d && typeof d.id === 'string' && d.id && d.n > 0 )
			.map( ( d ) => ( { id: d.id, n: Math.floor( d.n ), who: names( d.who, Math.floor( d.n ) ), yours: d.yours === 'along' || d.yours === 'together' ? d.yours : null } ) );
		return { cid: r.cid, song: tapeTitle( step.song ), named: !!( step.cut || r.song ), n, cut: !!step.cut, piece, music: [ ...music ], who,
			digs: digs.length ? digs : [ { id: null, n, who, yours: null } ] };
	} ).filter( ( r ) => r.cut || r.piece !== undefined );
}

/**
 * Is what a mark stands for the song somebody is hearing (2), or a record or a show that has it (1)? 0 for neither.
 * A mark: `cut`, a song's cid; or a piece, by itself (`piece`) or as a line says it (`e`, an entry of a tie: a record
 * by itself is the whole of it, a song of one is that song).
 */
export function heardOn( G, h, d ) {
	if ( d.cut !== undefined ) {
		return d.cut === h.cid ? 2 : 0;
	}
	const one = d.e && d.e.how === TRACK && !d.e.rec && ( d.e.songs || [] ).length ? d.e.songs[ 0 ] : null;
	const pc = d.e ? { m: d.e.m, kind: one ? 'track' : '', song: one } : G.pieces[ d.piece ];
	if ( !pc || !h.music.includes( pc.m ) ) {
		return 0;
	}
	return pc.kind !== 'track' ? 1 : ( songKey( pc.song ) === songKey( h.song ) ? 2 : 0 );
}

/**
 * What goes round a mark, or along it, for those hearing it in digs the reader is not in: one tag for each of the first
 * three named, and one for the rest; round a record or a show, one for each song of it being heard, by the song. Each
 * { cid, say, who, n, song, digs }, `say` what it reads: a name is never alone where it is a song of the thing and not
 * the thing itself, and never without the headphones the graph draws before it, so nobody is taken for a picker on it.
 * `digs`: the ids of the digs they are in, one for a press to show; none from a player that doesn't say. At most `most`
 * of them.
 */
export function heardTags( found, most = 4 ) {
	const people = ( n ) => ( n === 1 ? 'somebody' : n + ' people' ), out = [];
	for ( const { h, on } of found ) {
		const digs = h.digs.filter( ( d ) => !d.yours ), n = digs.reduce( ( sum, d ) => sum + d.n, 0 );
		const who = digs.flatMap( ( d ) => d.who.map( ( name ) => ( { name, id: d.id } ) ) ), ids = ( list ) => [ ...new Set( list ) ].filter( Boolean );
		if ( !n ) {
			continue;
		}
		if ( on === 1 ) {
			const by = who.length ? who[ 0 ].name + ( n > 1 ? ' +' + ( n - 1 ) : '' ) : people( n );
			out.push( { cid: h.cid, say: by + ( h.named ? ' · ' + clip( h.song, 24 ) : '' ), who: who.map( ( w ) => w.name ), n, song: h.song, digs: ids( digs.map( ( d ) => d.id ) ) } );
			continue;
		}
		const named = who.slice( 0, 3 ), left = n - named.length;
		named.forEach( ( w ) => out.push( { cid: h.cid, say: w.name, who: [ w.name ], n: 1, song: h.song, digs: ids( [ w.id ] ) } ) );
		if ( left ) {
			out.push( { cid: h.cid, say: named.length ? '+' + left : people( left ), who: [], n: left, song: h.song,
				digs: ids( digs.filter( ( d ) => d.n > named.filter( ( w ) => w.id === d.id ).length ).map( ( d ) => d.id ) ) } );
		}
	}
	return out.slice( 0, most );
}

/**
 * Those the reader is digging with, where what they hear is one of these: { cid, yours, who, n, song, named, title, line },
 * or null. No tag of theirs goes round (Justin, #connectome, 31 Dec 2026, 20:11Z: "It needs to just be like a little
 * orbiting particle, and you can click on it to see who's listening there"): `title` is who, and `line` what of.
 */
export function heardMates( found ) {
	for ( const { h } of found ) {
		const d = h.digs.find( ( x ) => x.yours );
		if ( d ) {
			const left = d.n - d.who.length, others = left ? [ left + ( d.who.length ? ' other' : ' other listener' ) + ( left === 1 ? '' : 's' ) ] : [], all = d.who.concat( others );
			return { cid: h.cid, yours: d.yours, who: d.who, n: d.n, song: h.song, named: h.named, title: all.length > 1 ? all.slice( 0, -1 ).join( ', ' ) + ' and ' + all[ all.length - 1 ] : all[ 0 ],
				line: 'hearing ' + ( h.named ? h.song : 'a song of this' ) + ' right now' };
		}
	}
	return null;
}

/** Who is hearing a song, in a sentence: "Skyler Golden and 2 others are hearing August". */
export function heardSays( h ) {
	const named = h.who.slice( 0, 3 ), left = h.n - named.length;
	const all = named.concat( left ? [ named.length ? left + ( left === 1 ? ' other' : ' others' ) : ( left === 1 ? 'Somebody' : left + ' people' ) ] : [] );
	return ( all.length > 1 ? all.slice( 0, -1 ).join( ', ' ) + ' and ' + all[ all.length - 1 ] : all[ 0 ] ) + ( h.n > 1 ? ' are' : ' is' ) + ' hearing ' + ( h.named ? h.song : 'a song of this' ) + ' right now';
}

/**
 * Where something going round is, `p` of the way through a turn (0 to 1): { x, y, front }, from the middle of an orbit
 * `rx` by `ry`, leaned a little. Seen from under: it passes in front over the top, unhurried, and behind along the
 * bottom, quicker, where a mark's own name is and nothing may cover it. front: 1 at the top, 0 at the bottom.
 */
export function orbitAt( p, rx, ry ) {
	const t = 2 * Math.PI * ( p - Math.floor( p ) ), a = t - 0.55 * Math.sin( t ), x = rx * Math.sin( a ), y = -ry * Math.cos( a ), lean = -0.09;
	return { x: x * Math.cos( lean ) - y * Math.sin( lean ), y: x * Math.sin( lean ) + y * Math.cos( lean ), front: ( 1 + Math.cos( a ) ) / 2 };
}

/** What a walk comes to: how many songs, how many of them reached by following someone, and since when. A warp is
 *  the rabbit sent where nothing connects (walkScene): nobody on the song before led there. Nor did somebody who is not
 *  on it (stepJoins), where the steps say how they join. */
export function walkSum( steps ) {
	const at = steps.map( ( s ) => s.at ).filter( ( t ) => t !== null );
	return { songs: steps.length, followed: steps.filter( ( s ) => s.why !== 'warp' && ( s.join ? s.join.by !== undefined && s.join.to === undefined : !!s.viaName ) ).length,
		since: at.length ? Math.min( ...at ) : null };
}

/**
 * How each step of a walk joins the one before it, as `join` on the step (Justin, #connectome, 30 Dec 2026, 05:12Z, of a
 * song asked for next: "based on this graph, you'd think I'm on the song "Roll Another Fatty", but I'm not. I expected the
 * graph to show the shortest/highest-priority path from there to August (which I imagine is Sierra Hull to one of the
 * people on August with whom she has played?)"). The walk says whom a listener followed, or that they asked for the song
 * next; whoever's graph they pressed play on was written down as followed, on the song before or not.
 *
 * - { by }: somebody on both songs: the one followed, where they are; else, of those on both, the one on the least music
 *   here, who says the most about the two.
 * - { by, to, tie }: nobody is on both. `by`, on the song before, has played with `to`, on this one: the one followed
 *   where they are either, else the pair whose best music together comes first (loudness).
 * - {}: nobody on both, and no two of them have played together that the sources here know.
 * - null: nothing to hold the walk's word against, or nothing to hold it to: nobody is known on one of the two; the one
 *   followed isn't known here; or it is said to be a warp, or the next of a record or a night, which need nobody.
 *
 * A quest's and a trail's picker were found on both songs as they were played, by what the player knows of who is on
 * them, and are taken at their word.
 *
 * pieceOf( step ): the piece of music a step is in, for who is on it, where the walk has no cut of it (a tape's night).
 */
export function stepJoins( G, steps, pieceOf = ( st ) => st.piece ) {
	const on = ( st ) => onStep( G, st, pieceOf );
	return steps.map( ( st, i ) => Object.assign( {}, st, { join: i ? joinOf( G, on( steps[ i - 1 ] ), on( st ), st ) : null } ) );
}

/** Who is on a step of a walk: its cut's own pickers, or everyone of the piece of music it is in. */
function onStep( G, st, pieceOf ) {
	if ( st.cut ) {
		return castOf( G, st );
	}
	const pc = pieceOf( st );
	return pc !== undefined && G.pieces[ pc ] ? G.pieces[ pc ].cast : [];
}

/**
 * Everyone on a step's song who is on the one before it too, for each step of a walk (the first has none): ids, whoever
 * is on the most of the walk first, then whoever is on the least music here. "Your rabbithole" draws a strand between
 * the two songs for each (Justin, #connectome, 31 Dec 2026, 20:57Z: "it needs to feel more 'baconey' and work more like
 * a bacon graph"). pieceOf: as stepJoins has it.
 */
export function stepShared( G, steps, pieceOf = ( st ) => st.piece ) {
	const casts = steps.map( ( st ) => new Set( onStep( G, st, pieceOf ) ) ), carried = new Map();
	casts.forEach( ( cast ) => cast.forEach( ( id ) => carried.set( id, ( carried.get( id ) || 0 ) + 1 ) ) );
	return casts.map( ( cast, i ) => ( i ? [ ...cast ].filter( ( id ) => casts[ i - 1 ].has( id ) ).sort( ( a, b ) => ( carried.get( b ) - carried.get( a ) ) ||
		( G.on[ a ].length - G.on[ b ].length ) || G.people[ a ].name.localeCompare( G.people[ b ].name ) ) : [] ) );
}

const JOINED_OTHERWISE = [ 'warp', 'record', 'show' ], TAKEN_AT_WORD = [ 'quest', 'trail' ];
function joinOf( G, A, B, st ) {
	const said = st.via !== null && st.via !== undefined ? st.via : null;
	if ( JOINED_OTHERWISE.includes( st.why ) || ( st.viaName && said === null ) || !A.length || !B.length ) {
		return null;
	}
	if ( said !== null && ( TAKEN_AT_WORD.includes( st.why ) || ( A.includes( said ) && B.includes( said ) ) ) ) {
		return { by: said };
	}
	const both = A.filter( ( p ) => B.includes( p ) );
	if ( both.length ) {
		return { by: both.sort( ( x, y ) => ( G.on[ x ].length - G.on[ y ].length ) || ( x - y ) )[ 0 ] };
	}
	let best = null;
	for ( const by of A ) {
		for ( const to of B ) {
			const tie = G.adj[ by ].get( to );
			if ( tie && tie.played ) {
				const loud = loudness( tie ) + ( by === said || to === said ? 1e10 : 0 );
				if ( !best || loud > best.loud ) {
					best = { by, to, tie, loud };
				}
			}
		}
	}
	return best ? { by: best.by, to: best.to, tie: best.tie } : {};
}

/**
 * The rabbithole's path through whatever is in the middle of a graph: the song it came from and the song it goes to
 * (Justin, #connectome, 28 Dec 2026, 00:44Z: "We need to show the path of the current rabbithole, so we need a color for
 * 'behind' and a color for 'ahead' (where we're playing through a playlist)").
 *
 * steps: walkSteps of the walk and then what is queued after it; n: how many of them are the walk's; at: where the
 * walk stands; is( step ): whether a step is the music in the middle. The middle may be several steps on end (the
 * songs of one night, played through): the path is into the first of them and out of the last. Where the walk has
 * been through the middle more than once, it is the time it stands there, else the last time.
 *
 * { lo, hi, behind, into, ahead, walked, queued }: the step before (null: the walk began here) and `into`, the
 * middle's first step, which says who was followed in and why; the step after (null: nothing yet), `walked` where
 * the walk has been there already (the reader is looking at a song behind them), `queued` where it is the player's
 * queue and not the walk's own. Null where the middle is no step of the walk.
 */
export function pathThrough( steps, n, at, is ) {
	const list = steps || [], end = Math.min( n, list.length );
	const stand = Math.max( -1, Math.min( at, end - 1 ) );
	let i = -1;
	if ( stand >= 0 && is( list[ stand ] ) ) {
		i = stand;
	} else {
		for ( let k = end - 1; k >= 0 && i < 0; k-- ) {
			if ( is( list[ k ] ) ) {
				i = k;
			}
		}
	}
	if ( i < 0 ) {
		return null;
	}
	let lo = i, hi = i;
	while ( lo > 0 && is( list[ lo - 1 ] ) ) {
		lo--;
	}
	while ( hi < end - 1 && is( list[ hi + 1 ] ) ) {
		hi++;
	}
	// what is queued is ahead of the walk's end only: standing back, the walk's own songs come first
	const after = hi + 1 < end ? list[ hi + 1 ] : ( stand === end - 1 ? list.slice( end ).find( ( st ) => !is( st ) ) || null : null );
	return { lo, hi, behind: lo > 0 ? list[ lo - 1 ] : null, into: list[ lo ], ahead: after, walked: !!after && after.i <= stand,
		queued: !!after && after.i >= end };
}

/**
 * Where a walk's songs sit, as a snake (Justin, #connectome, 15 Nov 2026: "go left to right, and then down a row
 * and right-to-left, and keep going thusly"): as many to a row as the frame has room for, every other row running
 * back, so the line from the end of one row to the start of the next turns at the frame's edge.
 * W: the frame's width; n: how many songs; room: the least a song needs across; side: from the frame's edge to the
 * first and last place in a row (a turn goes round out there); top: the first row; pitch: from a row to the next;
 * most: the most to a row.
 * Each place: x and y, its row, its column (0 at the left), which way its row runs (1 to the right, -1 back), and
 * how its name hangs under it, so that no name runs out over a turn: from its left edge at the left end, from its
 * right edge at the right end, else from its middle.
 */
export function snake( { W, n, room, side, top, pitch, most = Infinity } ) {
	const inner = Math.max( 0, W - 2 * side );
	const cols = Math.max( 1, Math.min( most, Math.floor( inner / room ) + 1 ) );
	const S = cols > 1 ? inner / ( cols - 1 ) : 0;
	const at = [];
	for ( let i = 0; i < n; i++ ) {
		const row = Math.floor( i / cols ), dir = row % 2 ? -1 : 1, c = i % cols;
		const col = dir > 0 ? c : cols - 1 - c;
		at.push( { x: side + col * S, y: top + row * pitch, row, col, dir,
			anchor: cols < 2 ? 'middle' : ( col === 0 ? 'start' : ( col === cols - 1 ? 'end' : 'middle' ) ) } );
	}
	return { cols, S, rows: n ? Math.floor( ( n - 1 ) / cols ) + 1 : 0, at };
}

/**
 * The roads a walk didn't take (Justin, #connectome, 15 Nov 2026: "constellation-ish in the sense of showing other
 * unused but potential connections and allowing the user to explore those"): from each song, where its pickers lead
 * that the walk hasn't been. Each picker's road is the one place that comes first by Justin's order (standing():
 * Creative Commons studio tracks, Creative Commons shows, DRM-free studio tracks, other shows), then the one fewest
 * others of the song's pickers are on, so the road is that picker's own; then the newest. The pickers who have
 * carried the walk least come first: those are the connections it hasn't used. Never the one followed on from the
 * song (their road is the line to the next), one road to a picker, and a place is a road once in the whole walk,
 * from the newest song that has it: the song on now chooses first. A song is the same place under any record, and
 * a song the walk has heard is no road.
 * The pickers are the cut's own, as its page names them: the graph may know a cut only as its record, and everyone
 * on a record isn't on every song of it.
 * want: how many from step i, a number or a function of i. Returns, for each step, [{ id: the piece, by: the picker
 * it goes by, via: every picker of the song's on it, `by` first }].
 */
export function walkRoads( G, steps, want = 3 ) {
	const many = typeof want === 'function' ? want : () => want;
	const place = ( x ) => {
		const pc = G.pieces[ x ];
		return pc.kind === 'track' ? 'song:' + songKey( pc.song ) : 'piece:' + x;
	};
	const avoid = new Set();
	const carried = new Map();                                      // a picker: how many of the walk's songs they're on
	for ( const st of steps ) {
		avoid.add( 'song:' + songKey( st.song ) );
		if ( st.piece !== undefined ) {
			avoid.add( 'piece:' + st.piece );
			if ( st.rec !== undefined ) {
				avoid.add( 'piece:' + G.whole[ st.rec ] );              // being on a record the walk has been on is no road
			}
		}
		for ( const p of new Set( castOf( G, st ) ) ) {
			carried.set( p, ( carried.get( p ) || 0 ) + 1 );
		}
	}
	const all = steps.map( () => [] );
	for ( let i = steps.length - 1; i >= 0; i-- ) {
		const st = steps[ i ], n = many( i );
		if ( st.piece === undefined || !( n > 0 ) ) {
			continue;
		}
		const next = steps[ i + 1 ], out = next && next.via !== null ? next.via : -1;
		const cast = [ ...new Set( castOf( G, st ) ) ];
		const via = new Map();
		for ( const p of cast ) {
			for ( const x of G.on[ p ] ) {
				if ( !avoid.has( place( x ) ) ) {
					via.set( x, ( via.get( x ) || [] ).concat( [ p ] ) );
				}
			}
		}
		const tier = ( x ) => pieceStanding( G, G.pieces[ x ] ), day = ( x ) => roughly( G.music[ G.pieces[ x ].m ].date );
		const order = ( x, y ) => ( tier( y ) - tier( x ) ) || ( via.get( x ).length - via.get( y ).length ) || ( day( y ) - day( x ) || 0 ) || ( x - y );
		const who = cast.filter( ( p ) => p !== out ).sort( ( a, b ) => ( carried.get( a ) - carried.get( b ) ) ||
			( G.on[ b ].length - G.on[ a ].length ) || G.people[ a ].name.localeCompare( G.people[ b ].name ) );
		for ( const p of who ) {
			if ( all[ i ].length >= n ) {
				break;
			}
			const best = [ ...via.keys() ].filter( ( x ) => !avoid.has( place( x ) ) && via.get( x ).includes( p ) ).sort( order )[ 0 ];
			if ( best !== undefined ) {
				avoid.add( place( best ) );
				all[ i ].push( { id: best, by: p, via: [ p ].concat( via.get( best ).filter( ( q ) => q !== p ) ) } );
			}
		}
	}
	return all;
}

/** Who is on one step of a walk: the cut's own pickers where the walk has the cut, else whoever the graph has on its piece. */
function castOf( G, st ) {
	if ( st.cut ) {
		return st.cut.pickers.map( ( p ) => p[ 0 ] ).filter( ( p ) => p >= 0 && G.on[ p ] );
	}
	return st.piece !== undefined ? G.pieces[ st.piece ].cast : [];
}

/** The piece one entry of a tie stands for: the track, where the sources name one (the first of several); else the record or the show, as where a line says it so (asRecord). */
export function pieceFor( G, e ) {
	const t = !e.rec && e.how === TRACK && e.songs.length ? trackOn( G, e.m, e.songs[ 0 ] ) : undefined;
	return t === undefined ? G.whole[ e.m ] : t;
}

/** A record's track by its song, as a piece; undefined where no source says who's on it. */
export function trackOn( G, m, song ) {
	return G.trackOf.get( m + '\n' + song );
}

/**
 * A piece by what an address calls it: its record's or show's key, and for a track the song. null when there's none.
 * A night that is a Show: page and one of arthel's files at once goes by the file's key and answers to the page's
 * too (G.aka), so a link Template:Show wrote before the two were one still opens the night.
 */
export function findPiece( G, key, song ) {
	let m = G.music.findIndex( ( x ) => x.key === key );
	if ( m < 0 && G.aka && G.aka.has( key ) ) {
		m = G.aka.get( key );
	}
	if ( m < 0 ) {
		return null;
	}
	const t = song ? trackOn( G, m, song ) : undefined;
	return t === undefined ? G.whole[ m ] : t;
}

/** What to call a piece: its name, a line to go under it, and the whole of it. */
export function called( G, piece ) {
	const m = G.music[ piece.m ];
	const n = naming( G, { m: piece.m, how: piece.kind === 'show' ? STAGE : RECORD, songs: [] } );
	if ( piece.kind === 'track' ) {
		// A cut says whose it is, under its name; the record it's on is in its long name and the headline
		// (Justin, #connectome, 15 Nov 2026). No artist said: the record. `on`, the record it's on, says whose
		// that is too (recordBy).
		return { glyph: 'track', name: piece.song, sub: m.artist || m.title || m.key, on: recordBy( m ), long: n.long };
	}
	if ( piece.kind === 'show' ) {
		// A band and a night of theirs often have one name. A show always says it is one (Justin, #connectome, 15 Nov 2026).
		// and whose it was and where, under its name, where the name is not the band's own
		return { glyph: 'show', name: n.who, sub: [ 'live', n.who !== n.band ? n.band : '', n.place, night( m.date ) ].filter( Boolean ).join( ' · ' ), long: n.long };
	}
	if ( isEra( m ) ) {
		return { glyph: 'era', name: m.title || m.key, sub: 'a lineup of ' + m.artist + ', by its page', long: n.long };
	}
	return { glyph: 'record', name: n.brief, sub: [ m.artist, when( m.date ) ].filter( Boolean ).join( ' · ' ), long: n.long };
}

/**
 * A show as one sentence: whoever it is billed to first, and where ("Kyle Tuttle live at Dee's Country Cocktail
 * Lounge"), as its own graph names it. A show with a name of its own is live at that; one whose source says nothing of
 * where it was is only live. at: the place in other words (cut short, where there's no room for it).
 */
export function liveAt( G, m, cut = ( place ) => place ) {
	const n = naming( G, { m: m.id, how: STAGE, songs: [] } ), whose = ( actsOf( G, m.id )[ 0 ] || {} ).title || m.artist || '';
	const place = n.named ? n.who : m.venue || '';
	return ( whose ? whose + ' live' : 'Live' ) + ( place ? ' at ' + cut( place ) : '' );
}

/**
 * Whose a record is, as a line says it after the record's title: " by " and its artist credit, as its source
 * gives it. Nothing where no artist is credited, or for "Various", Discogs' word for a compilation: no one's.
 */
export function byArtist( m ) {
	const a = String( m.artist || '' ).trim();
	return a && !/^various( artists)?$/i.test( a ) ? ' by ' + a : '';
}

/**
 * What a view is called where its name stands alone: the browser's tab, and the card a shared link shows (Justin,
 * #connectome, 20 Nov 2026, his titles word for word: bare /bacon "The Oracle of Bluegrass Bacon", a challenge "The
 * Six Degrees of Bluegrass Bacon", two pickers "Bluegrass Bacon from <a> to <b>"). Any other view is "Bluegrass
 * Bacon: " and what it is of, which is mine. A crawler runs no script, so the card's title is written by the web
 * server from the address alone (rabbithole: public/bacon.html): his three are the same there, and the others as
 * near as an address tells (a song's name without its record).
 *
 * @param {{oracle?: boolean, challenge?: boolean, a?: string, b?: string, of?: string}} v
 */
export function pageTitle( v ) {
	if ( v.challenge ) {
		return 'The Six Degrees of Bluegrass Bacon';
	}
	if ( v.oracle ) {
		return 'The Oracle of Bluegrass Bacon';
	}
	if ( v.a && v.b ) {
		return 'Bluegrass Bacon from ' + v.a + ' to ' + v.b;
	}
	return v.of ? 'Bluegrass Bacon: ' + v.of : 'The Oracle of Bluegrass Bacon';
}

/**
 * Whose a song is, to go under its name where the song stands in the middle (Justin, #connectome, 20 Dec 2026,
 * 05:28Z: "when the center node is a song ... let's show the musician whose record it's from, or, if a show, the
 * project whose show it is, in parentheses on a second line"). m: the record or the show the song is off. The
 * artist a record is credited to; for a show, the act it is billed to (actsOf), else the show's own artist. ''
 * where no source says, and for "Various", Discogs' word for a compilation: no one's.
 */
export function songOf( G, m ) {
	if ( !m ) {
		return '';
	}
	const act = m.kind === 'show' ? ( actsOf( G, m.id )[ 0 ] || {} ).title : '';
	const whose = String( act || m.artist || '' ).trim();
	return /^various( artists)?$/i.test( whose ) ? '' : whose;
}

/**
 * A record as a line names it: its title and whose it is. "It says 'a track on Vowel Sounds' - it needs to say
 * the artist's name as well" (Justin, #connectome, 19 Nov 2026): a track on Vowel Sounds by Justin Myles Holmes.
 */
export function recordBy( m ) {
	return ( m.title || m.key ) + byArtist( m );
}

/**
 * Everything the boxes up top can find (Justin, #connectome, 15 Nov 2026: not only pickers): every picker by
 * name; every cut of a song the pages state; and every show, record and track that has pickers on it. A name
 * here says what kind of thing it is unless it is a picker, since a band, its record and a night of theirs can
 * all be called the same. A track with a cut of its own is found as the cut. The first to take a name keeps it;
 * a show dated by block that finds its name taken says its block as well. Whoever holds a set stone is found by the
 * address that holds it and by their ENS name (stoneHolders): a picker's own graph, or the show their stone is of,
 * with their card; by their name too where the wiki names them and no picker has it.
 * A band with a verified page is found as itself, "<name> · band", and by its page's name and the names it is billed
 * as alone, quietly (offered in no list: typed, they find it); its lineups are found as the band, never as records.
 * Returns [{ label, view, quiet }]: view, what go() takes ({ a }, { s, cut }, { m }, { m, hold, card } or { pg, band }); quiet,
 * found when typed, and offered in no list.
 */
export function catalogue( G ) {
	const out = [], taken = new Set();
	const put = ( label, view, quiet ) => {
		if ( !label || taken.has( label.toLowerCase() ) ) {
			return false;
		}
		taken.add( label.toLowerCase() );
		out.push( quiet ? { label, view, quiet: true } : { label, view } );
		return true;
	};
	// everyone, someone with nothing in sight among them: picked, they are drawn as a last resort (lastResort; Justin,
	// #connectome, 19 Dec 2026, 23:08Z, of Earl Scruggs with the Defective Releases hidden: "the only Earl I'm seeing is Earl Walker")
	G.people.forEach( ( p ) => put( p.name, { a: p.id } ) );
	for ( const x of stoneHolders( G ) ) {
		[ x.ens, x.holder, x.name === shortAddress( x.holder ) ? '' : x.name ].forEach( ( label ) => put( label, x.view ) );
	}
	for ( const bd of ( G.bands || [] ).filter( ( b ) => ( b.eras || [] ).length || ( b.stints || [] ).length ) ) {
		const view = { pg: bd.name, band: true };
		put( bd.name + ' · band', view );
		[ bd.name, ...( bd.billed || [] ) ].forEach( ( n ) => put( n, view, true ) );
	}
	const cut = new Set();
	for ( const [ key, c ] of Object.entries( G.songcast || {} ) ) {
		const on = c.on && c.on.length ? recordBy( G.music[ c.on[ 0 ] ] ) : '';
		cut.add( c.song );
		put( c.song + ' · song' + ( on ? ' on ' + on : '' ), { s: c.song, cut: key } );
	}
	for ( const pc of G.pieces ) {
		const c = called( G, pc );
		if ( !pc.cast.length || ( pc.kind === 'track' && cut.has( pc.song ) ) || isEra( G.music[ pc.m ] ) ) {
			continue;                                        // folded into another tape of its night; or found as its cut; or a lineup, found as its band
		}
		if ( pc.kind === 'show' ) {
			// A show dated by block is said by its year (night). Two of one name in one year would be one name here,
			// and the second never found: it says its block too.
			const label = [ c.name, c.sub ].filter( Boolean ).join( ' · ' ), day = when( G.music[ pc.m ].date );
			if ( !put( label, { m: pc.id } ) && /^block /.test( day ) ) {
				put( label + ' · ' + day, { m: pc.id } );
			}
			continue;
		}
		put( pc.kind === 'track' ? c.name + ' · track on ' + c.on : c.name + ' · record' + ( c.sub ? ', ' + c.sub : '' ), { m: pc.id } );
	}
	return out;
}

/**
 * What the front page does with something Rabbithole's search found (its wiki/search.js seek, asked by the boxes): the
 * graph it opens, { view } as go() takes it: a picker's, a cut's, a show's or a record's own, and for a song of a tape
 * the night it was played. { tell }, the word that plays it, for a tape this graph draws no night of: it names one
 * picker, and one picker makes no line. null for what is neither: a record out of sight (shownPart). Pure.
 *
 * @param {Object} G
 * @param {Object} row One of seek's: { kind, title, key, play, song, tape }.
 * @return {?{view: (Object|undefined), tell: (Object|undefined)}}
 */
export function soughtView( G, row ) {
	if ( row.kind === 'picker' ) {
		const id = find( G, row.title );
		return id === null ? null : { view: { a: id } };
	}
	const cut = row.kind === 'song' && !row.song ? ( G.songcast || {} )[ row.play ] : null;
	if ( cut ) {
		return { view: { s: cut.song, cut: row.play } };
	}
	const tape = row.tape || ( row.song ? row.play : '' ) || '', item = /^archive\.org\/([^/]+)$/.exec( tape );
	const m = row.key || item ? findPiece( G, row.key || 'lma:' + item[ 1 ] ) : null;
	if ( m !== null ) {
		return { view: { m } };
	}
	if ( !item ) {
		return null;
	}
	return { tell: row.kind === 'song' ? { play: tape, song: row.song } : { way: [ { play: tape, whole: true } ], why: 'show' } };
}

/**
 * Of what the boxes offer (catalogue), what Rabbithole's search has no word of, and a box still finds by a piece of
 * its name: a band with a page, and whoever holds a set stone, by their ENS name or address. `most` at the most. Pure.
 */
export function offeredBesides( G, offered, text, most = 5 ) {
	const t = folded( text );
	if ( t.length < 2 ) {
		return [];
	}
	return offered.filter( ( x ) => !x.quiet && ( x.view.band || x.view.hold !== undefined ||
		( x.view.a !== undefined && x.label !== G.people[ x.view.a ].name ) ) && folded( x.label ).includes( t ) ).slice( 0, most );
}

/**
 * Where a piece's pickers lead: the other pieces they're on. Inside out, a line is the pickers two pieces share,
 * and the nearest piece is the least worth naming: the same band the next night shares everyone and says
 * nothing. What's named is the different ways on, so each named piece is reached by a different set of this
 * one's pickers. Each picker in turn (those in `hand` first: the ones the reader came by) takes the loudest
 * piece they lead to that says something new: the freest first, as everywhere; then the one the fewest others
 * here are on; then the newest. Once round, for those no line has named yet; then round again until `want` are
 * named or nothing new is left. `keep` are pieces that stay whatever their rank: where the reader came from.
 *
 * A record's own tracks aren't somewhere it leads; another track of the same record is somewhere a track leads.
 *
 * Returns { cast, named: [{ id, via }], rest: [{ id, via }] }: cast, this piece's pickers in the order they were
 * asked; via, the pickers on both, the one who chose it first.
 */
export function leads( G, id, want = 6, hand = [], keep = [] ) {
	const me = G.pieces[ id ];
	const first = new Map( hand.map( ( p, i ) => [ p, i ] ) );
	const cast = me.cast.slice().sort( ( x, y ) => ( first.has( y ) - first.has( x ) ) || ( first.get( x ) - first.get( y ) || 0 ) ||
		( G.on[ y ].length - G.on[ x ].length ) || G.people[ x ].name.localeCompare( G.people[ y ].name ) );
	const via = new Map();
	for ( const p of cast ) {
		for ( const x of G.on[ p ] ) {
			if ( x === id || ( me.kind !== 'track' && G.pieces[ x ].m === me.m ) ) {
				continue;
			}
			if ( !via.has( x ) ) {
				via.set( x, [] );
			}
			via.get( x ).push( p );
		}
	}
	const tier = ( x ) => pieceStanding( G, G.pieces[ x ] ), day = ( x ) => roughly( G.music[ G.pieces[ x ].m ].date );
	const newest = ( x, y ) => ( day( y ) - day( x ) || 0 ) || ( x - y );
	const ways = new Map( cast.map( ( p ) => [ p, [] ] ) );
	for ( const [ x, ps ] of via ) {
		ps.forEach( ( p ) => ways.get( p ).push( x ) );
	}
	for ( const list of ways.values() ) {
		list.sort( ( x, y ) => ( tier( y ) - tier( x ) ) || ( via.get( x ).length - via.get( y ).length ) || newest( x, y ) );
	}
	const named = [], taken = new Set(), said = new Set(), covered = new Set();
	const take = ( x, p ) => {
		const ps = via.get( x );
		named.push( { id: x, via: p === undefined ? ps.slice() : [ p, ...ps.filter( ( q ) => q !== p ) ] } );
		taken.add( x );
		said.add( ps.join() );
		ps.forEach( ( q ) => covered.add( q ) );
	};
	for ( const x of keep ) {
		if ( via.has( x ) && !taken.has( x ) ) {
			take( x, hand.find( ( p ) => via.get( x ).includes( p ) ) );
		}
	}
	for ( let round = 0; named.length < want; round++ ) {
		let any = false;
		for ( const p of cast ) {
			if ( named.length >= want ) {
				break;
			}
			if ( round === 0 && covered.has( p ) ) {
				continue;
			}
			const x = ways.get( p ).find( ( y ) => !taken.has( y ) && !said.has( via.get( y ).join() ) );
			if ( x !== undefined ) {
				take( x, p );
				any = true;
			}
		}
		if ( !any && round > 0 ) {
			break;
		}
	}
	const rest = [ ...via.keys() ].filter( ( x ) => !taken.has( x ) )
		.sort( ( x, y ) => ( tier( y ) - tier( x ) ) || ( via.get( y ).length - via.get( x ).length ) || newest( x, y ) )
		.map( ( x ) => ( { id: x, via: via.get( x ) } ) );
	return { cast, named, rest };
}

/**
 * Who stands at the other end of the way home from a cut, in order (Justin, #connectome, 15 Nov 2026, 07:29Z):
 * the recording artist who made it; then whoever the song page says wrote it, where they are on the track; then
 * the others of the cut's ensemble, as the page lists them. Whoever is already the middle of the view (`a`)
 * stands there already, so the next one does: from the artist's own view, the writer, or else the ensemble.
 *
 * entry: a songcast entry ({ artist, writers, pickers }). Returns picker ids, each once.
 */
export function homeward( entry, a ) {
	const out = [];
	const add = ( x ) => {
		if ( x != null && x >= 0 && x !== a && !out.includes( x ) ) {
			out.push( x );
		}
	};
	add( entry.artist );
	( entry.writers || [] ).forEach( add );
	( entry.pickers || [] ).forEach( ( p ) => add( p[ 0 ] ) );
	return out;
}

/**
 * A picker's company with those the reader came by first, whatever their rank: the connections that were in
 * sight stay in sight (Justin, #connectome, 13 Nov 2026). One of them who only shares a record with this picker
 * stays too. comp is company()'s; returns the same shape.
 */
export function keeping( G, id, comp, keep = [] ) {
	const first = [];
	for ( const k of keep ) {
		const tie = G.adj[ id ].get( k );
		if ( tie && k !== id && !first.some( ( c ) => c.id === k ) ) {
			first.push( comp.find( ( c ) => c.id === k ) || { id: k, tie } );
		}
	}
	return first.concat( comp.filter( ( c ) => !first.some( ( f ) => f.id === c.id ) ) );
}

/**
 * The rest of a cut's band, for the view of one of them taking a solo: every other picker the song's page puts
 * on the cut and the graph knows, in the page's order, each once.
 */
export function bandOf( G, cut, soloist ) {
	const out = [];
	for ( const p of ( cut && cut.pickers ) || [] ) {
		const id = p[ 0 ];
		if ( Number.isInteger( id ) && id >= 0 && id < G.people.length && id !== soloist && !out.includes( id ) ) {
			out.push( id );
		}
	}
	return out;
}

/**
 * How many places the ring has while a song plays (Justin, #connectome, 20 Nov 2026, 19:41Z: "keep the ensemble
 * visible the whole time"): a place for each of the band, one for the song, and with the card out one left empty
 * for it; never fewer than the frame names anyway (`usual`), and never more than the frame holds. It is the same
 * for every one of the band taking a solo, whoever else they have played with, so the ring is the same ring from
 * one solo to the next and everyone keeps their seat. A frame too small for the whole band names as many as it
 * holds; the rest are beads.
 *
 * band: how many others are on the cut. carded: the middle's card is out. W, H: the frame, in the drawing's
 * measure. Returns the places asked of ego(): the song's and the card's among them.
 */
export function bandSeats( band, usual, carded, W, H ) {
	const extra = 1 + ( carded ? 1 : 0 );
	const holds = W >= 520 && H >= 600 ? 10 : ( ( W >= 520 && H >= 440 ) || ( W >= 440 && H >= 640 ) ? 8 : ( W >= 340 && H >= 400 ? 6 : 4 ) );
	return Math.min( Math.max( band + extra, usual ), Math.max( holds, usual ) );
}

/**
 * Who sits where when the view changes. wants[i] is where the i-th would be had the whole picture only slid
 * (null for one who wasn't in it). Each of those takes the free place nearest that, the first in line choosing
 * first; the newcomers fill what's left, in order. Returns each one's place, as a number in places (-1 past
 * the last place).
 */
export function seat( places, wants ) {
	const free = places.map( ( _, i ) => i );
	const out = wants.map( () => -1 );
	const far = ( p, w ) => ( p.x - w.x ) * ( p.x - w.x ) + ( p.y - w.y ) * ( p.y - w.y );
	wants.forEach( ( w, i ) => {
		if ( !w || !free.length ) {
			return;
		}
		let best = 0;
		for ( let k = 1; k < free.length; k++ ) {
			if ( far( places[ free[ k ] ], w ) < far( places[ free[ best ] ], w ) ) {
				best = k;
			}
		}
		out[ i ] = free.splice( best, 1 )[ 0 ];
	} );
	return out.map( ( at ) => ( at < 0 && free.length ? free.shift() : at ) );
}

/**
 * Rows to columns, one each, at the least cost all told (the Hungarian way of it): costs[ row ][ column ], no more rows
 * than columns. Returns each row's column. Forty rows over sixty columns is some hundred thousand steps.
 */
export function assign( costs ) {
	const n = costs.length, m = n ? costs[ 0 ].length : 0;
	const u = new Float64Array( n + 1 ), v = new Float64Array( m + 1 ), p = new Int32Array( m + 1 ), way = new Int32Array( m + 1 );
	for ( let i = 1; i <= n; i++ ) {
		p[ 0 ] = i;
		let j0 = 0;
		const least = new Float64Array( m + 1 ).fill( Infinity ), used = new Uint8Array( m + 1 );
		do {
			used[ j0 ] = 1;
			const i0 = p[ j0 ];
			let step = Infinity, j1 = 0;
			for ( let j = 1; j <= m; j++ ) {
				if ( used[ j ] ) {
					continue;
				}
				const c = costs[ i0 - 1 ][ j - 1 ], cur = ( Number.isFinite( c ) ? c : 1e12 ) - u[ i0 ] - v[ j ];   // no number: as dear as can be, and never no end to it
				if ( cur < least[ j ] ) {
					least[ j ] = cur;
					way[ j ] = j0;
				}
				if ( least[ j ] < step ) {
					step = least[ j ];
					j1 = j;
				}
			}
			for ( let j = 0; j <= m; j++ ) {
				if ( used[ j ] ) {
					u[ p[ j ] ] += step;
					v[ j ] -= step;
				} else {
					least[ j ] -= step;
				}
			}
			j0 = j1;
		} while ( p[ j0 ] );
		do {
			const j1 = way[ j0 ];
			p[ j0 ] = p[ j1 ];
			j0 = j1;
		} while ( j0 );
	}
	const out = new Array( n ).fill( -1 );
	for ( let j = 1; j <= m; j++ ) {
		if ( p[ j ] ) {
			out[ p[ j ] - 1 ] = j - 1;
		}
	}
	return out;
}

/** seatStill's: how near its own place still counts as it; how far from it one may be sat at all while others can be
 *  left out; and how many of them may be left out, as a share. In the oval's own measure, its half width being 1. */
const STILL = { near: 0.4, far: 0.8, out: 0.1 };

/**
 * seat, for a view laid out again where it stood, when some of it may be left out and none of it is to jump (Justin,
 * #connectome, 29 Dec 2026, 04:07Z). Each takes a place by their own, first in line first: a free one, or one whose
 * sitter has another by theirs to go to. Whoever is left has a long way to go, and is left out, seat -1, but only so many:
 * past a tenth of those there's room for, the ones with the shortest way to go take what places are left, however far
 * (all of them left out, a window made shorter emptied its graph: 2 beads round Sam Bush, of 12). Nobody new to the view
 * is seated here (a want of null: -1). places and wants as unit( p ) in connectome.js has them. Pure.
 */
export function seatStill( places, wants, { near, far, out } = STILL ) {
	const seats = wants.map( () => -1 ), has = new Map();                // has: who is in each place, by the place
	const off = wants.map( ( w ) => ( w ? places.map( ( p ) => Math.hypot( p.x - w.x, p.y - w.y ) ) : [] ) );
	const by = off.map( ( d ) => d.map( ( _, k ) => k ).sort( ( p, q ) => d[ p ] - d[ q ] ) );
	const sit = ( i, most, asked ) => by[ i ].some( ( k ) => {
		if ( !( off[ i ][ k ] < most ) || asked.has( k ) ) {
			return false;
		}
		asked.add( k );
		if ( has.has( k ) && !sit( has.get( k ), near, asked ) ) {
			return false;
		}
		has.set( k, i );
		seats[ i ] = k;
		return true;
	} );
	for ( const most of [ near, far ] ) {
		wants.forEach( ( w, i ) => w && seats[ i ] < 0 && sit( i, most, new Set() ) );
	}
	const enough = Math.ceil( Math.min( wants.filter( Boolean ).length, places.length ) * ( 1 - out ) );
	while ( has.size < enough ) {
		let who = -1, at = -1, least = Infinity;
		wants.forEach( ( w, i ) => {
			const k = w && seats[ i ] < 0 ? by[ i ].find( ( x ) => !has.has( x ) ) : undefined;
			if ( k !== undefined && off[ i ][ k ] < least ) {
				least = off[ i ][ k ];
				who = i;
				at = k;
			}
		} );
		if ( who < 0 ) {
			break;
		}
		has.set( at, who );
		seats[ who ] = at;
	}
	return seats;
}

/**
 * seat, for a view laid out again where it stood (a frame of another size): those who were in it are seated so that,
 * all together, they move the least (each way's length to the fourth: one long way costs more than several short), rather than the first in line taking the nearest place and the last whatever
 * is left, which sent a picker across the ring (17 Dec 2026: 95 degrees, as a frame lost two places). Exact: up to 12
 * places by every way of seating them, over which places are taken; with more, by assign. With more who want one than
 * there are places, it is seat. The newcomers fill what's left, in order. Returns each one's place, as seat does.
 */
export function seatClose( places, wants ) {
	const who = wants.map( ( w, i ) => ( w ? i : -1 ) ).filter( ( i ) => i >= 0 );
	const m = places.length;
	if ( who.length > m ) {
		return seat( places, wants );
	}
	// a long way for one costs more than a short way for several: the square of the square
	const far = ( p, w ) => ( ( p.x - w.x ) * ( p.x - w.x ) + ( p.y - w.y ) * ( p.y - w.y ) ) ** 2;
	if ( m > 12 ) {
		const out = wants.map( () => -1 );
		assign( who.map( ( i ) => places.map( ( p ) => far( p, wants[ i ] ) ) ) ).forEach( ( k, j ) => {
			out[ who[ j ] ] = k;
		} );
		const taken = new Set( out ), free = places.map( ( _, i ) => i ).filter( ( i ) => !taken.has( i ) );
		return out.map( ( at ) => ( at < 0 && free.length ? free.shift() : at ) );
	}
	const size = 1 << m, cost = new Float64Array( size ).fill( Infinity ), from = new Int32Array( size ).fill( -1 );
	const count = ( mask ) => {
		let c = 0;
		for ( let x = mask; x; x &= x - 1 ) {
			c++;
		}
		return c;
	};
	cost[ 0 ] = 0;
	let best = who.length ? -1 : 0;
	for ( let mask = 0; mask < size; mask++ ) {
		if ( cost[ mask ] === Infinity ) {
			continue;
		}
		const j = count( mask );
		if ( j === who.length ) {
			if ( best < 0 || cost[ mask ] < cost[ best ] ) {
				best = mask;
			}
			continue;
		}
		for ( let k = 0; k < m; k++ ) {
			if ( !( mask & ( 1 << k ) ) ) {
				const next = mask | ( 1 << k ), c = cost[ mask ] + far( places[ k ], wants[ who[ j ] ] );
				if ( c < cost[ next ] ) {
					cost[ next ] = c;
					from[ next ] = k;
				}
			}
		}
	}
	const out = wants.map( () => -1 );
	for ( let mask = best, j = who.length - 1; mask > 0; j-- ) {
		const k = from[ mask ];
		out[ who[ j ] ] = k;
		mask &= ~( 1 << k );
	}
	const free = places.map( ( _, i ) => i ).filter( ( i ) => !out.includes( i ) );
	return out.map( ( at ) => ( at < 0 && free.length ? free.shift() : at ) );
}

/** How far, all told, those who want a place move when seatClose seats them, as seatClose counts it: each way's length to the fourth, summed. */
export function seatCost( places, wants ) {
	const at = seatClose( places, wants );
	return wants.reduce( ( sum, w, i ) => ( w && at[ i ] >= 0 ? sum + ( ( places[ at[ i ] ].x - w.x ) ** 2 + ( places[ at[ i ] ].y - w.y ) ** 2 ) ** 2 : sum ), 0 );
}

/**
 * Where a name tag sits on the line from one circle (a, of radius ra) to another, and how wide it may be there
 * without lying over either: as near the middle of the line as leaves it the most room. A line that runs up
 * and down has room for any name; a short one that runs across may have none, and the caller puts the tag
 * elsewhere. Returns { x, y, room }.
 */
export function tagAt( a, b, ra, rb, most = 150, high = 23, avoid = [], want = 0 ) {
	let best = null;
	for ( const f of [ 0.5, 0.55, 0.45, 0.6, 0.4, 0.65, 0.35, 0.7 ] ) {
		const x = a.x + ( b.x - a.x ) * f, y = a.y + ( b.y - a.y ) * f;
		const clear = ( c, r ) => ( Math.abs( y - c.y ) >= r + high / 2 + 2 ? Infinity : Math.abs( x - c.x ) - r - 3 );
		let room = Math.max( 0, Math.min( most, 2 * Math.min( clear( a, ra ), clear( b, rb ) ) ) );
		// nor on a name: a tag `want` wide here (or as wide as there is room) over one of `avoid` has no room at all
		const half = Math.min( room, want || room ) / 2;
		if ( avoid.some( ( o ) => x + half > o.x1 && x - half < o.x2 && y + high / 2 > o.y1 && y - high / 2 < o.y2 ) ) {
			room = 0;
		}
		if ( !best || room > best.room + 0.5 ) {
			best = { x, y, room };
		}
	}
	return best;
}

/**
 * How far to move something `half` wide either side of x so it stays between lo and hi: 0 when it fits where
 * it is, and to the middle of the room when the room is too small for it.
 */
export function nudge( x, half, lo, hi ) {
	if ( 2 * half >= hi - lo ) {
		return ( lo + hi ) / 2 - x;
	}
	return Math.max( lo + half, Math.min( hi - half, x ) ) - x;
}

export function clip( s, n ) {
	s = String( s );
	return s.length <= n ? s : s.slice( 0, Math.max( 1, n - 1 ) ).trimEnd() + '…';
}

/* ------------------------------------------------------------------------------------------------------------
 * Where things go. All in the frame's own pixels; nothing moves once it's placed.
 * --------------------------------------------------------------------------------------------------------- */

/**
 * Where two pickers stand with what lies between them: a on the left, b on the right, on the frame's middle line.
 * la, lb: half the width of each end's name, or all of it where it's written beside its picker, so neither runs
 * off the frame.
 */
function ends( W, H, la, lb ) {
	const cy = Math.round( H / 2 );
	const inset = Math.max( 76, Math.min( W * 0.13, 170 ) );
	return { A: { x: Math.round( Math.max( inset, ( la || 0 ) + 12 ) ), y: cy },
		B: { x: Math.round( W - Math.max( inset, ( lb || 0 ) + 12 ) ), y: cy }, cy };
}

/**
 * Chains of three hops or more: a on the left, b on the right, each chain a row, the strongest in the middle.
 * levels is how many hops; chains how many rows. Returns { A, B, at( chain, level ) -> {x, y} }.
 *
 * In a narrow upright frame (a phone) a hop across is too short to say anything in, so the ladder stands up
 * (upright: true): a at the top, b at the bottom, the first chain straight down between them with room beside
 * it for names, and the others in columns to its left.
 */
export function ladder( { W, H, hops: L, chains, la, lb } ) {
	if ( W < 560 && H > W ) {
		const x0 = Math.round( Math.min( W / 2, Math.max( 150, W * 0.42 ) ) ), top = 52, bottom = H - 52;
		const colX = ( c ) => Math.round( Math.max( 22, x0 - c * Math.min( 64, ( x0 - 22 ) / Math.max( 1, chains - 1 ) ) ) );
		return { upright: true, A: { x: x0, y: top }, B: { x: x0, y: bottom },
			at: ( c, level ) => ( { x: colX( c ), y: Math.round( top + ( bottom - top ) * level / L ) } ) };
	}
	const { A, B, cy } = ends( W, H, la, lb );
	const step = Math.max( 70, Math.min( 120, ( H - 120 ) / Math.max( 1, chains ) ) );
	const rowY = ( c ) => Math.round( cy + ( c === 0 ? 0 : ( c % 2 ? -1 : 1 ) * Math.ceil( c / 2 ) * step ) );
	return { A, B, at: ( c, level ) => ( { x: Math.round( A.x + ( B.x - A.x ) * level / L ), y: rowY( c ) } ) };
}

/* ------------------------------------------------------------------------------------------------------------
 * The rainbow between two pickers (Justin, #connectome, 19 Nov 2026: "Showing a single path is boring. Give me a
 * full rainbow for their directs, and also a multi-hop rainbow for their two hops; fill the screen with the
 * richness of the ecosystem connecting them").
 *
 * Every way from one to the other is a strand: an arc from a to b that stands some height over the straight line
 * between them at its middle, or under it. Two such arcs meet only at their ends, so no strand crosses another,
 * however many there are. What a strand goes by (a piece of music the two share, a picker who has played with
 * both, two pickers in a chain) sits on it; the strands are stacked outward from the straight line, over and
 * under by turns, until the frame is full.
 * --------------------------------------------------------------------------------------------------------- */

/** The point t of the way along the arc from A to B that stands h over the straight line at its middle (h < 0: under). */
export function onArc( A, B, h, t ) {
	const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot( dx, dy ) || 1, k = 4 * h * t * ( 1 - t );
	return { x: A.x + dx * t + ( dy / len ) * k, y: A.y + dy * t - ( dx / len ) * k };
}

/** How high, at its middle, the arc from A to B through a point (x, y) stands: anything under a higher one is clear of it. Infinity hard by an end. */
export function arcThrough( A, B, x, y ) {
	const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot( dx, dy ) || 1;
	const t = ( ( x - A.x ) * dx + ( y - A.y ) * dy ) / ( len * len ), off = ( ( x - A.x ) * dy - ( y - A.y ) * dx ) / len;
	return t < 0.04 || t > 0.96 ? Infinity : off / ( 4 * t * ( 1 - t ) );
}

/** That arc's stretch from t1 to t2, as a line's bow: how far its curve is pulled from the middle of the straight line between its ends. */
export function arcBow( A, B, h, t1, t2 ) {
	const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot( dx, dy ) || 1, k = 2 * h * ( t2 - t1 ) * ( t2 - t1 );
	return { x: ( dy / len ) * k, y: -( dx / len ) * k };
}

/**
 * A hop's own rainbow, on a way across by several hops (Justin, #connectome, 29 Nov 2026, 20:57Z: "let's show a
 * better rainbow between intermediate pickers ... Can we display a version of their rainbow there?"): where each of
 * `n` pickers tied to both ends of the hop sits. The hop runs from A to B, two neighbours on the way; each such
 * picker is on an arc of their own through both, so no two cross, the first nearest the hop's own line. All of them
 * stand over the line: the way's pickers are named under it, and an arc under it would run through their names.
 * On a way drawn top to bottom the same arcs stand to its right, and a name is beside its bead, not over it: the
 * rows are then a name's width apart (FIRST, LEAST, MOST: the first row's distance from the line, and the least and
 * the most between rows).
 * `room`: how far from the line the outermost may stand at the hop's middle; `most`: how many at most. Rows are
 * 26px apart at the least, which is a bead with its small name over it, and 30 at the most; the first is 30 from the
 * line, clear of what the hop says on it. Returns [{ h, t, row, x, y }], as many as there is room for: h, the arc's
 * height at its middle; t, how far along it the picker sits: the middle, the arc's crown, where the room between
 * one arc and the next is widest, so each name stands over its own picker, one over another up the rainbow.
 */
export function hopLens( A, B, n, room, most = 10, FIRST = 30, LEAST = 26, MOST = 30 ) {
	if ( !( n > 0 ) || room < FIRST ) {
		return [];
	}
	const rows = Math.max( 1, Math.min( most, n, Math.floor( ( room - FIRST ) / LEAST ) + 1 ) );
	const step = rows > 1 ? Math.max( LEAST, Math.min( MOST, ( room - FIRST ) / ( rows - 1 ) ) ) : 0;
	const out = [];
	for ( let row = 0; row < rows; row++ ) {
		const h = FIRST + row * step, t = 0.5;
		out.push( Object.assign( { h, t, row }, onArc( A, B, h, t ) ) );
	}
	return out;
}

/**
 * That rainbow with a band's name in it (hopBands): the band's own are next to each other in it, the name is written
 * past the outermost of them, where a picker's own name is, and the next picker out stands clear of it.
 *
 * n: how many pickers. heads: the names, [{ from, to (the first and the last of the rainbow's pickers who are that
 * band's), w, tall (how wide and how high the name is written) }], from the line outward. past: how far from its own
 * bead a picker's name ends. first, least, most: hopLens' FIRST, LEAST and MOST.
 *
 * Returns { spots (as hopLens gives them), heads: [{ x, y (the middle of the name), foot, top (the arcs that its ground
 * lies between) and most (how far off the hop it goes: K.hopGround) }] }, or null where `room` won't hold them all, or the hop is too short for a name so
 * wide to lie between two arcs. The rainbow stands over the line where the way from A to B has its left upward, and
 * hangs under it where not: either way a name is level, on the side of its bead away from the line. Pure.
 */
export function hopStack( A, B, n, room, heads, { first = 30, least = 26, most = 30, past = 21 } = {} ) {
	const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot( dx, dy ) || 1, out = { x: dy / len, y: -dx / len };
	const M = { x: ( A.x + B.x ) / 2, y: ( A.y + B.y ) / 2 }, way = out.y > 0 ? 1 : -1;
	const set = ( step ) => {
		const spots = [], put = [];
		let h = first, over = 0, reach = 0;
		for ( let row = 0; row < n; row++ ) {
			if ( row ) {
				h = over ? Math.max( h + step, over + 4 ) : h + step;
			}
			spots.push( Object.assign( { h, t: 0.5, row }, onArc( A, B, h, 0.5 ) ) );
			reach = h;
			over = 0;
			const i = heads.findIndex( ( x ) => x.to === row );
			if ( i >= 0 && spots[ heads[ i ].from ] ) {
				const hd = heads[ i ], y = spots[ row ].y + way * ( past + hd.tall / 2 ), x = M.x + out.x * ( y - M.y ) / ( out.y || way );
				over = 8 + 1.04 * Math.max( ...[ -1, 1 ].flatMap( ( sx ) => [ -1, 1 ].map( ( sy ) => arcThrough( A, B, x + sx * hd.w / 2, y + sy * hd.tall / 2 ) ) ) );
				put[ i ] = { x, y, foot: spots[ hd.from ].h - 8, top: over, most: 12 + 1.06 * ( ( x - M.x ) * out.x + ( y - M.y ) * out.y + Math.abs( out.x ) * hd.w / 2 + Math.abs( out.y ) * hd.tall / 2 ) };
				reach = over - 17;                               // nobody's name stands past it: it may go as far out as a last picker's name does
			}
		}
		return { spots, heads: put, reach };
	};
	for ( let step = most; step >= least - 1e-9; step -= Math.max( 0.5, ( most - least ) / 8 ) ) {
		const got = set( step );
		if ( got.reach <= room ) {
			return { spots: got.spots, heads: got.heads };
		}
	}
	return null;
}

/**
 * The ground of a band in a hop's rainbow, as the points round it: between two arcs, `foot` and `top` (hopStack), from
 * the one end of the hop to the other where both are in the band. An end who isn't in it (a, b) is left outside: the
 * ground begins a little way off them, round, from the arc halfway between its two. most: how far off the straight line
 * between the ends it goes at all: past that, the arc is levelled off (a hop down the frame, whose arcs run far out past
 * the names). Pure.
 */
export function hopGround( A, B, foot, top, { a = false, b = false, off = 0.12, round = 0.2, most = Infinity } = {} ) {
	const mid = ( foot + top ) / 2, t1 = a ? 0 : off, t2 = b ? 1 : 1 - off, n = 48;
	const edge = ( h ) => Array.from( { length: n + 1 }, ( x, i ) => {
		const t = t1 + ( t2 - t1 ) * i / n, near = Math.min( a ? 1 : ( t - t1 ) / round, b ? 1 : ( t2 - t ) / round, 1 );
		const hh = mid + ( h - mid ) * Math.sqrt( Math.max( 0, 1 - ( 1 - near ) * ( 1 - near ) ) );      // round at an end that stops short
		const f = 4 * t * ( 1 - t ), far = hh * f;
		return onArc( A, B, h === top && far > 0 && most < Infinity ? hh / Math.pow( 1 + Math.pow( far / most, 12 ), 1 / 12 ) : hh, t );
	} );
	return edge( top ).concat( edge( foot ).reverse() );
}

/**
 * A run of points from the arc that stands h1 over the straight line, at t1 along, to the arc that stands h2, at t2:
 * a branch leaving a trunk, or coming back to one. It changes arcs over the stretch [ from, to ] of its own length
 * and keeps to its arc for the rest, so it never leaves the room between the two arcs: no strand outside them is
 * crossed, and of two branches off one trunk neither crosses the other.
 */
export function run( A, B, h1, h2, t1, t2, from = 0, to = 1, n = 16 ) {
	const pts = [];
	for ( let i = 0; i <= n; i++ ) {
		const u = i / n, v = Math.max( 0, Math.min( 1, ( u - from ) / ( ( to - from ) || 1 ) ) ), e = v * v * ( 3 - 2 * v );
		pts.push( onArc( A, B, h1 + ( h2 - h1 ) * e, t1 + ( t2 - t1 ) * u ) );
	}
	return pts;
}

const hits = ( p, q ) => p.x1 < q.x2 && p.x2 > q.x1 && p.y1 < q.y2 && p.y2 > q.y1;
const ALONG = [ 0.5, 0.36, 0.64, 0.25, 0.75, 0.43, 0.57, 0.3, 0.7, 0.2, 0.8 ];   // where along its strand a mark may sit, the middle first

const END = 30, GAP = 8, STUB = 34, LAP = 6, FAN = 44;     // a trunk: clear of an end's circle; its length with nothing said on it; how far a fork hides under its pill; the least a branch runs
/** How far apart a trunk's branches may stand, of the room the frame has to spare: less than plain strands (`fill`), so a group stays one thing. */
const TOGETHER = 1.35;

/**
 * Where a trunk forks and where it joins again, between two ends as rainbow() sets them: wa, wb are how wide the
 * pills on it are at a's end and at b's (0: nothing said there, and the trunk is a stub). Returns null where the
 * frame is too narrow for a branch each way, else { tF, tJ (how far along the fork and the join are), tM (the
 * pickers between them), fan (how long a branch runs, to its picker's circle), pa, pb (where each pill's middle
 * is, along; null with none) }. ina, inb: how far in from each end the trunk's room begins, where a name under the
 * end reaches further in than the end's own circle.
 */
const slot = ( m ) => 2 * m.r + ( m.w ? 26 : 8 );          // a picker of a trunk: their circle, and their name under it

/**
 * Half the room a trunk takes at the rainbow's middle, for its pickers ({ r, w }) one over another where fork() (at)
 * puts them; head: the height of what is written over the first of them (a fork that is a band: its name), 0 for none.
 */
export function trunkHalf( marks, at, head = 0 ) {
	return marks.reduce( ( sum, m ) => sum + slot( m ), head ) / ( 2 * 4 * at.tM * ( 1 - at.tM ) ) + 4;
}

/**
 * The ground of a fork that is a band (forkBand), as the points round it: from where the trunk forks, out over what
 * is written over the first picker (top) and under the last one's name (foot), and in again where it joins. Where an
 * end of the way is in the band too (a, b), it runs along the trunk to them. A and B, the two ends; h, the trunk's
 * arc; at, rainbow()'s group: { tF, tM, tJ }; turn, the share of a branch in which it leaves the trunk (run()). It is
 * made of arcs through both ends, as the branches are, so it crosses no strand but those inside it. Pure.
 */
export function forkGround( A, B, h, at, top, foot, { a = false, b = false, turn = 0.4, pad = 12 } = {} ) {
	const c = 4 * at.tM * ( 1 - at.tM );
	const edge = ( out, y ) => {
		const mid = ( A.y - y ) / c, h1 = h + ( a ? out : 0 ), h2 = h + ( b ? out : 0 );
		return [ ...( a ? run( A, B, h1, h1, 0, at.tF, 0, 1, 8 ) : [] ), ...run( A, B, h1, mid, at.tF, at.tM, 0, turn, 24 ),
			...run( A, B, mid, h2, at.tM, at.tJ, 1 - turn, 1, 24 ), ...( b ? run( A, B, h2, h2, at.tJ, 1, 0, 1, 8 ) : [] ) ];
	};
	return edge( pad, top ).concat( edge( -pad, foot ).reverse() );
}

export function fork( W, H, la, lb, wa, wb, ina = END, inb = END ) {
	const { A, B } = ends( W, H, la, lb ), span = B.x - A.x;
	const x0 = A.x + Math.max( END, ina ) + GAP, x1 = B.x - Math.max( END, inb ) - GAP;
	const fa = x0 + ( wa ? wa - LAP : STUB ), fb = x1 - ( wb ? wb - LAP : STUB );
	if ( fb - fa < 2 * FAN + 32 ) {
		return null;
	}
	const at = ( x ) => ( x - A.x ) / span;
	return { tF: at( fa ), tJ: at( fb ), tM: at( ( fa + fb ) / 2 ), fan: ( fb - fa ) / 2 - 16,
		pa: wa ? at( x0 + wa / 2 ) : null, pb: wb ? at( x1 - wb / 2 ) : null };
}

/**
 * Where the strands go, and where on each its marks sit.
 *
 * opts: W, H; la, lb (as ends()); names, how the ends are named ({ a: { w, side, r }, b: { w, side, r } }: side 'left'
 * or 'right' of the picker, or null for under it; r, the picker's circle), so nothing is set down on them; top, bottom, the room to leave at
 * the frame's edges; strands, from the straight line outward, each
 *   { half, marks: [{ r, w, pill, small, under }], at }
 * half: the room the strand wants on either side of itself at its middle. A mark is a circle of radius r with a
 * name w wide beside it (w 0: no name; small: a bead's small name; under: the name goes under the circle, not
 * beside it), or a pill w wide (pill: true) centred on the strand. The first strand is the straight line itself; it
 * may ask for more room over itself than under (`over`, in place of `half` on that side: the rainbows of its hops).
 * fill: with room to spare, how many times further apart the strands may stand to fill the frame.
 *
 * Returns { A, B, taken (every box set down), strands: [ null | { h, side, marks: [{ t, x, y, named, at: 'right' | 'left' | 'under' | null }] } ] }: null
 * for a strand the frame had no room for. A strand may be a trunk in place of marks: `group`, { marks: [{ r, w }]
 * (the pickers it branches into, the first uppermost, each named under their circle), wa, wb (fork()), head (a line
 * written over the first of them: { h, how high, and w, how wide }, or none) }. It takes
 * the room its pickers need one over another, and comes back as { h, side, group: { tF, tJ, tM, pa, pb (each
 * pill's place: { t, x, y }, or null), head (the middle of what is written over them: { x, y }, or null), top, foot
 * (where all that ends, up and down), rows: [{ t, x, y, h (the arc through both ends that this picker is on),
 * named, at: 'under' }] } }. A name that would lie on another mark or run off the frame is tried
 * further along the strand and on the mark's other side; with nowhere clear, the mark is set down without it
 * (named: false). Of several marks on one strand, each one's name is tried first on the side away from the others,
 * so the stretch of the strand between them is left in sight.
 */
export function rainbow( { W, H, la, lb, names = {}, strands: asked, top = 18, bottom = 18, fill = 1 } ) {
	const { A, B, cy } = ends( W, H, la, lb );
	const room = [ cy - top, H - bottom - cy ];              // over the straight line, and under it
	// With fewer strands than the frame has room for, they stand further apart, up to `fill` times, and fill it:
	// as far as the fuller side of the straight line allows.
	const need = [ 0, 0 ];
	asked = asked.map( ( st ) => {
		if ( !st.group ) {
			return st;
		}
		const at = fork( W, H, la, lb, st.group.wa, st.group.wb );
		const c = at ? 4 * at.tM * ( 1 - at.tM ) : 1;             // how high an arc stands where the pickers are, of its height at its middle
		return Object.assign( {}, st, { marks: [], forked: at, c, half: at ? trunkHalf( st.group.marks, at, st.group.head ? st.group.head.h : 0 ) : 0 } );
	} );
	asked.forEach( ( st, i ) => {
		if ( i === 0 ) {
			need[ 0 ] = st.over || st.half;
			need[ 1 ] = st.half;
		} else {
			need[ need[ 0 ] <= need[ 1 ] ? 0 : 1 ] += 2 * st.half;
		}
	} );
	const wide = Math.max( 1, Math.min( fill, room[ 0 ] / Math.max( 1, need[ 0 ] ), room[ 1 ] / Math.max( 1, need[ 1 ] ) ) );
	const strands = asked.map( ( st ) => Object.assign( {}, st, { half: st.half * ( st.group ? Math.min( wide, TOGETHER ) : wide ), by: st.group ? Math.min( wide, TOGETHER ) : wide },
		st.over ? { over: st.over * wide } : null ) );
	const edge = [ 0, 0 ];                                   // how far out each side is taken
	const taken = [];
	for ( const [ P, nm ] of [ [ A, names.a ], [ B, names.b ] ] ) {
		taken.push( { x1: P.x - 32, y1: P.y - 32, x2: P.x + 32, y2: P.y + 32 } );
		if ( nm && nm.side ) {
			taken.push( nm.side === 'left' ? { x1: P.x - 40 - nm.w, y1: P.y - 12, x2: P.x - 32, y2: P.y + 12 } :
				{ x1: P.x + 32, y1: P.y - 12, x2: P.x + 40 + nm.w, y2: P.y + 12 } );
		} else if ( nm ) {
			const r = nm.r || 22;                               // the name is tucked up to the circle's rim (draw.node)
			taken.push( { x1: P.x - nm.w / 2 - 8, y1: Math.min( P.y + 32, P.y + r - 3 ), x2: P.x + nm.w / 2 + 8, y2: P.y + r + 18 } );
		}
	}
	let first = true;
	const out = strands.map( ( st, i ) => {
		let side = edge[ 0 ] <= edge[ 1 ] ? 0 : 1, h;
		if ( st.group && !st.forked ) {
			return null;
		}
		if ( first ) {
			h = 0;
		} else {
			if ( edge[ side ] + 2 * st.half > room[ side ] + 0.5 ) {
				side = 1 - side;
			}
			if ( edge[ side ] + 2 * st.half > room[ side ] + 0.5 ) {
				return null;
			}
			h = edge[ side ] + st.half;
		}
		const sign = side === 0 ? 1 : -1, n = st.marks.length;
		const boxOf = ( m, p, at ) => {
			if ( m.pill ) {
				return [ { x1: p.x - m.w / 2 - 3, y1: p.y - 14, x2: p.x + m.w / 2 + 3, y2: p.y + 14 } ];
			}
			const pad = m.small ? 3.5 : 2, b = [ { x1: p.x - m.r - pad, y1: p.y - m.r - pad, x2: p.x + m.r + pad, y2: p.y + m.r + pad } ];
			if ( at === 'under' ) {
				b.push( { x1: p.x - m.w / 2, y1: p.y + m.r + 4, x2: p.x + m.w / 2, y2: p.y + m.r + 22 } );
			} else if ( at ) {
				const x1 = at === 'right' ? p.x + m.r + 5 : p.x - m.r - 5 - m.w, tall = m.small ? 8 : 9;
				b.push( { x1, y1: p.y - tall, x2: x1 + m.w, y2: p.y + tall } );
			}
			return b;
		};
		const clear = ( bs ) => bs.every( ( b ) => b.x1 >= 3 && b.x2 <= W - 3 && !taken.some( ( q ) => hits( b, q ) ) );
		if ( st.group ) {
			// A trunk: its pickers one over another where it is widest open, each on the arc through both ends
			// that passes their place, so a branch to them (run()) keeps between the trunk's arc and theirs.
			const g = st.group, pillBox = ( t, w ) => boxOf( { pill: true, w }, onArc( A, B, sign * h, t ), null );
			const hit = ( t, w ) => t !== null && !clear( pillBox( t, w ) );
			let at = st.forked;
			if ( hit( at.pa, g.wa ) || hit( at.pb, g.wb ) ) {
				// What it says would lie on a name under an end, which reaches further in than the end's circle:
				// the trunk's room begins past the name. With no room then, the strand is left out.
				const past = ( nm ) => ( nm && !nm.side ? nm.w / 2 + 8 : END );
				at = fork( W, H, la, lb, g.wa, g.wb, hit( at.pa, g.wa ) ? past( names.a ) : END, hit( at.pb, g.wb ) ? past( names.b ) : END );
				if ( !at || hit( at.pa, g.wa ) || hit( at.pb, g.wb ) ) {
					return null;
				}
			}
			const pill = ( t, w ) => {
				if ( t === null ) {
					return null;
				}
				const p = onArc( A, B, sign * h, t );
				taken.push( ...pillBox( t, w ) );
				return { t, x: p.x, y: p.y };
			};
			const pa = pill( at.pa, g.wa ), pb = pill( at.pb, g.wb );
			const c = 4 * at.tM * ( 1 - at.tM ), yc = A.y - sign * h * c;
			const tall = g.marks.reduce( ( sum, m ) => sum + slot( m ), g.head ? g.head.h : 0 ) * st.by, x = A.x + ( B.x - A.x ) * at.tM;
			let y = yc - tall / 2, head = null;
			if ( g.head ) {                                          // hard by the first of them, whatever room is to spare going over it
				y += g.head.h * st.by;
				head = { x, y: y - g.head.h / 2 };
				taken.push( { x1: x - g.head.w / 2 - 3, y1: y - g.head.h, x2: x + g.head.w / 2 + 3, y2: y } );
			}
			const top = head ? y - g.head.h : y;
			const rows = g.marks.map( ( m ) => {
				const p = { x, y: y + ( m.r + 4 ) * st.by };
				y += slot( m ) * st.by;
				const named = !!m.w && clear( boxOf( m, p, 'under' ) );
				taken.push( ...boxOf( m, p, named ? 'under' : null ) );
				return { t: at.tM, x: p.x, y: p.y, h: ( A.y - p.y ) / c, named, at: named ? 'under' : null };
			} );
			const out = { h: sign * h, side, marks: [], group: { tF: at.tF, tJ: at.tJ, tM: at.tM, fan: at.fan, pa, pb, head, top, foot: Math.max( ...rows.map( ( r, k ) => r.y + g.marks[ k ].r + ( r.named ? 22 : 4 ) ) ), rows } };
			if ( first ) {
				edge[ 0 ] = edge[ 1 ] = st.half;
				first = false;
			} else {
				edge[ side ] = h + st.half;
			}
			return out;
		}
		// One mark: anywhere along, each strand starting somewhere else, so the marks fill the frame and don't
		// stand in a column. More: spread evenly, and all slid together a little either way. `at`: where the
		// strand's marks belong (a picker's place in a chain), and a little either way of that.
		const lead = n === 1 && st.marks[ 0 ].pill ? ALONG : [ 0, 1, 2 ].map( ( k ) => ALONG[ ( i + k ) % 3 ] ).concat( ALONG.slice( 3 ) );
		const tries = st.at ? [ 0, -0.04, 0.04, -0.08, 0.08 ].map( ( s ) => st.at.map( ( t ) => t + s ) ) :
			n === 1 ? lead.map( ( t ) => [ t ] ) :
				[ 0, -0.25, 0.25, -0.45, 0.45 ].map( ( s ) => st.marks.map( ( m, k ) => ( k + 1 + s ) / ( n + 1 ) ) );
		let best = null;
		for ( const ts of tries ) {
			const got = st.marks.map( ( m, k ) => {
				const p = onArc( A, B, sign * h, ts[ k ] );
				for ( const at of ( m.pill || !m.w ? [ null ] : m.under ? [ 'under' ] : ( ( n > 1 ? ts[ k ] < 0.5 : ts[ k ] > 0.6 ) ? [ 'left', 'right' ] : [ 'right', 'left' ] ) ) ) {
					if ( clear( boxOf( m, p, at ) ) ) {
						return { t: ts[ k ], x: p.x, y: p.y, named: !!at || !!m.pill, at, ok: true };
					}
				}
				return { t: ts[ k ], x: p.x, y: p.y, named: false, at: null, ok: !m.pill && clear( boxOf( m, p, null ) ) };
			} );
			const score = got.reduce( ( sum, g, k ) => sum + ( g.named || !st.marks[ k ].w ? 2 : 0 ) + ( g.ok ? 1 : 0 ), 0 );
			if ( !best || score > best.score ) {
				best = { got, score };
			}
			if ( score === 3 * n ) {
				break;
			}
		}
		best.got.forEach( ( g, k ) => taken.push( ...boxOf( st.marks[ k ], g, g.at ) ) );
		if ( first ) {
			edge[ 0 ] = st.over || st.half;
			edge[ 1 ] = st.half;
			first = false;
		} else {
			edge[ side ] = h + st.half;
		}
		return { h: sign * h, side, marks: best.got };
	} );
	return { A, B, cy, taken, strands: out };
}

const LEAN = 56;                                    // about half a name's width: how far a name at the side leans out
const DEEP = 1.75;                                  // the outer oval, for those a step further out: this many times the inner

/**
 * The places that are clear of some boxes ({x1, y1, x2, y2}) by `pad` all round. ego() keeps its beads clear of
 * where a name of the usual length would be; what draws the names knows how long each one is, and asks this for
 * the places that are clear of them as written.
 */
export function clearOf( places, boxes, pad = 0 ) {
	return places.filter( ( p ) => !boxes.some( ( b ) => p.x > b.x1 - pad && p.x < b.x2 + pad && p.y > b.y1 - pad && p.y < b.y2 + pad ) );
}

/** The places at least `far` from every one of some points (see along(): the points of the lines drawn). */
export function away( places, pts, far ) {
	return places.filter( ( p ) => !pts.some( ( q ) => Math.abs( q.x - p.x ) < far && Math.abs( q.y - p.y ) < far &&
		Math.hypot( q.x - p.x, q.y - p.y ) < far ) );
}

/** n of a list, taken evenly through it: all of it when it has no more than n. */
export function spread( list, n ) {
	const take = Math.max( 0, Math.min( n, list.length ) );
	return Array.from( { length: take }, ( _, i ) => list[ Math.floor( i * list.length / take ) ] );
}

/**
 * Points along a line from p to q, about `step` pixels apart, both ends among them: straight, or bowed as far
 * as `bow` says (what arc() returns: how far the curve's control point is from the middle of the straight line).
 */
export function along( p, q, bow, step = 5 ) {
	const cx = ( p.x + q.x ) / 2 + ( bow ? bow.x : 0 ), cy = ( p.y + q.y ) / 2 + ( bow ? bow.y : 0 );
	const n = Math.max( 1, Math.ceil( ( Math.hypot( cx - p.x, cy - p.y ) + Math.hypot( q.x - cx, q.y - cy ) ) / step ) ), out = [];
	for ( let i = 0; i <= n; i++ ) {
		const t = i / n, u = 1 - t;
		out.push( { x: u * u * p.x + 2 * u * t * cx + t * t * q.x, y: u * u * p.y + 2 * u * t * cy + t * t * q.y } );
	}
	return out;
}

/**
 * Where a name goes beside its circle so that no line runs through it. Places all round the circle are tried,
 * every thirty degrees, hard by it and then a little and a little more away: beside it, over and under it, and
 * at each corner between. A place is out when the name would lie on a box already taken (`boxes`: the other
 * names, the other circles) or leave the frame. Of the rest, the one with the most room between it and the lines
 * wins; once that room is `enough`, the one furthest `out` (the way away from the middle) does, and the nearer
 * the circle the better, so names sit alike where they can and no further off than they must.
 *
 * at: the circle's middle; r: its radius; w, h: the name's width and height; pts: points along every line drawn
 * (see along()); frame: { W, H }; out: { x, y }, a direction.
 * Returns { x, y, anchor, box, room }: x, y, where the text starts, from the circle's middle; anchor, which end
 * of the text that is (start, middle, end); box, where the name is, in the frame. null when no place is free.
 */
export function beside( at, r, w, h, pts, boxes, frame, out = { x: 0, y: -1 }, enough = 12 ) {
	const base = h * 0.78, len = Math.hypot( out.x, out.y ) || 1;
	const near = pts.filter( ( q ) => Math.abs( q.x - at.x ) < w + r + 60 && Math.abs( q.y - at.y ) < h + r + 60 );   // only what comes near can matter
	let best = null;
	for ( const gap of [ 7, 17, 29 ] ) {
		for ( let deg = 0; deg < 360; deg += 30 ) {
			const R = r + gap, cx = Math.cos( deg * Math.PI / 180 ), sy = Math.sin( deg * Math.PI / 180 );
			const anchor = cx > 0.3 ? 'start' : ( cx < -0.3 ? 'end' : 'middle' );
			const dx = R * cx - ( anchor === 'start' ? 0 : ( anchor === 'end' ? w : w / 2 ) );
			const dy = R * sy - ( sy < -0.3 ? h : ( sy > 0.3 ? 0 : h / 2 ) );
			const box = { x1: at.x + dx, y1: at.y + dy, x2: at.x + dx + w, y2: at.y + dy + h };
			// A box round this circle itself is not in the way: every place here is set clear of the circle already.
			if ( box.x1 < 4 || box.y1 < 2 || box.x2 > frame.W - 4 || box.y2 > frame.H - 2 ||
				boxes.some( ( b ) => !( at.x > b.x1 && at.x < b.x2 && at.y > b.y1 && at.y < b.y2 ) &&
					box.x1 < b.x2 + 3 && b.x1 < box.x2 + 3 && box.y1 < b.y2 + 3 && b.y1 < box.y2 + 3 ) ) {
				continue;
			}
			let room = Infinity;
			for ( const q of near ) {
				const ex = Math.max( box.x1 - q.x, 0, q.x - box.x2 ), ey = Math.max( box.y1 - q.y, 0, q.y - box.y2 );
				if ( ex < room && ey < room ) {
					room = Math.min( room, Math.hypot( ex, ey ) );
				}
			}
			const mx = dx + w / 2, my = dy + h / 2;
			// How far out it is counts only as it gets clear of the lines: never a reason to lie on one.
			const value = Math.min( room, enough ) * ( 1 + 0.2 * ( mx * out.x + my * out.y ) / ( ( Math.hypot( mx, my ) || 1 ) * len ) ) - 0.03 * gap;
			if ( !best || value > best.value + 1e-9 ) {
				best = { x: Math.round( R * cx ), y: Math.round( dy + base ), anchor, box, room, value };
			}
		}
	}
	return best;
}

/**
 * The frame in which a picker's view shows all it can: eight named (connectome.js egoScene: H > 560 and W > 700)
 * and the step further out (ego: W >= 736 and H >= 488). A change to either changes this.
 */
export const ROOMY = { W: 737, H: 561 };

/**
 * The zoom a bacon graph is drawn as, zoomed in to zoom (1 at 100%): four tenths of the way there. Justin, #connectome,
 * 17 Nov 2026: "At 150-160% zoom, I want to see more like what we currently see at 100-120. At 180, I'd still like to
 * see more like what we currently have around 130-160." And 18 Nov: "I just want to see slightly more detail at
 * slightly higher zoom levels". So 150% is drawn as 120%, 180% as 132%, 200% as 140%, 300% as 180%: each step in
 * draws it bigger and shows less, as the plain zoom did, but less so. Never less than 100%, never more than the zoom.
 */
export const ZOOM_COUNTS = 0.4;
export function drawnAs( zoom ) {
	return 1 + ZOOM_COUNTS * ( Math.max( 1, zoom ) - 1 );
}

/**
 * How many times smaller to draw a bacon graph than its frame's own pixels. The page zoomed in: as many as make its
 * zoom look like drawnAs() of it, and no more than lays the frame out as ROOMY, where everything is in sight already.
 * closer: the graph's own zoom, the wheel's, on top of the page's: drawn that much bigger again, as drawnAs() counts
 * it, and laid out in that much less, so it shows less; under 1 then. W and H are the frame's pixels; zoom is the
 * page's (1 at 100%).
 */
export function shrink( W, H, zoom, closer = 1 ) {
	const need = Math.ceil( Math.max( ROOMY.W / W, ROOMY.H / H ) * 100 ) / 100;   // up: the frame laid out is ROOMY at least
	const z = Math.max( 1, zoom );
	const s = Math.max( 1, Math.min( need, Math.floor( z / drawnAs( z ) * 100 ) / 100 ) );
	return closer > 1 ? Math.round( s * drawnAs( z ) / drawnAs( z * closer ) * 100 ) / 100 : s;
}

/**
 * Firefox's zoom, from its pixel ratio r. Firefox gives the window's size zoomed with the page, so the pixel ratio is
 * all a page has, and that's the zoom times the screen's own ratio: a page can't tell the two apart. The screen's is
 * taken as 2 where r is 2 or more and 1 below it, but never as more than the least ratio this browser has shown the
 * bacon graphs (least, kept between visits; never taken under 1): a plain screen at 200% read as 100% (Justin, 18 Nov
 * 2026), and now reads 200% once it has been here at anything less. Returns the zoom, and the least ratio to keep.
 */
export function foxZoom( r, least ) {
	const low = Math.max( 1, Math.min( r, least > 0 ? least : r ) );
	return { zoom: r / Math.min( r >= 2 ? 2 : 1, low ), least: low };
}

/**
 * A picker's card as a column down the drawing's right side, with the graph beside it: how wide, in a frame `wide`
 * by `tall`; 0 where the frame hasn't the room, and the card keeps to the corner (gapFor).
 *
 * Justin, #connectome, 8 Dec 2026, 08:32Z: "Still feel like we need to see more - much more - in the musician card.
 * But at the same time, even though it's still tiny and sparse on detail, the bacon graph doesn't come up beside
 * it". In the corner the card was 430 by 180 at the most, and the whole ring was set down under it, so the band of
 * the frame beside the card stood empty. A column has the frame's height for what there is to say of a picker
 * (career), and the graph has everything beside it, top to bottom, with every place of its ring.
 *
 * From CARD_COL.from wide (Rabbithole's pane on a 1366px laptop is 895, and keeps 607 for the graph): three tenths of
 * the frame, 280 to 400px. It was 820, and below that the card sat in the corner, over the drawing's upper right
 * (Justin, #connectome, 15 Dec 2026, 21:08Z: "With the card open, it's very easy for it to cover the graph ... I'd
 * really like the graph to somewhat prefer not appearing under the card; if the card is present, then let's increase
 * the information density on the left side of the pane"). From 680 (the pane on a 1280px laptop is 809) the graph
 * keeps 400px or more beside the column, as much as a phone gives it.
 *
 * And from 520 by 340: under 680 the corner's card was the one with a line of each of the page's lines, "...is the
 * current touring…" (Justin, #connectome, 16 Dec 2026, 02:13Z: "Somehow the card reverted to a very primitive form,
 * with extremely truncated summaries. I hated this version. How did it come back?"; his frame was some 540 by 380,
 * by the size his card was drawn at). There the column narrows to 240 (CARD_COL.thin), so the graph keeps 400 beside
 * it down to a 640 frame, and 280 at the least; a column lower than 480 scrolls, as a long one always has. Under
 * that, a phone held upright, the corner as before.
 */
export const CARD_COL = { from: 520, tall: 340, part: 0.3, least: 280, thin: 240, most: 400, graph: 400 };
export function cardColumn( wide, tall ) {
	if ( wide < CARD_COL.from || tall < CARD_COL.tall ) {
		return 0;
	}
	const least = Math.max( CARD_COL.thin, Math.min( CARD_COL.least, wide - CARD_COL.graph ) );
	return Math.round( Math.max( least, Math.min( CARD_COL.most, wide * CARD_COL.part ) ) );
}

/**
 * What the sources here have of one picker, for their card: every record and every show they are on, the newest
 * first (a piece with no date last); how many of those shows are tapes to hear; what they are credited as, the most
 * often first, as the sources word it (lower case, a bracketed aside left off: "Mandolin [Octave Mandolin]" is
 * mandolin; "guest" and the like, which say nothing of what was played, left out); and the first and the last year
 * any of it is dated. Nothing here is more than a count of what a
 * source says: each piece is its own way to its source.
 *
 * Returns { records, shows, tapes, roles: [ [ role, pieces ] ], years: [ first, last ] | null }.
 */
const NO_ROLE = new Set( [ 'featuring', 'guest', 'musician', 'performer', 'additional', 'other' ] );   // a credit's words that say nothing of what was played
export function career( G, id ) {
	const records = [], shows = [], roles = new Map(), years = [];
	for ( const m of G.music ) {
		const mine = m.cast.filter( ( c ) => c[ 0 ] === id );
		if ( !mine.length ) {
			continue;
		}
		( m.kind === 'show' ? shows : records ).push( m );
		const y = yearOf( m.date );
		if ( y ) {
			years.push( +y );
		}
		const said = new Set();
		for ( const c of mine ) {
			for ( const r of String( c[ 1 ] || '' ).replace( /\[[^\]]*\]/g, '' ).split( /[;,]/ ) ) {
				const role = r.replace( /\s+/g, ' ' ).trim().toLowerCase();
				if ( role && !NO_ROLE.has( role ) ) {
					said.add( role );
				}
			}
		}
		for ( const role of said ) {
			roles.set( role, ( roles.get( role ) || 0 ) + 1 );
		}
	}
	// by the day, however its source wrote it (roughly): read as text, every show dated by block stood before every
	// show of its year dated by day, and a day in words after them all
	const newest = ( x, y ) => ( roughly( y.date ) - roughly( x.date ) || 0 ) || ( x.id - y.id );
	records.sort( newest );
	shows.sort( newest );
	return { records, shows, tapes: shows.filter( ( m ) => !!tapeOf( m ) ).length,
		roles: [ ...roles ].sort( ( x, y ) => ( y[ 1 ] - x[ 1 ] ) || x[ 0 ].localeCompare( y[ 0 ] ) ),
		years: years.length ? [ Math.min( ...years ), Math.max( ...years ) ] : null };
}

/**
 * A band's own nights there is a tape of to hear, as G.music ids, the newest first, each night once by the tape it is
 * drawn by (G.whole). Its own by bandOwn. A tape is played whole by Rabbithole whatever plays it (tapeOf). Pure.
 */
export function bandHeard( G, band ) {
	const nights = new Set( bandOwn( G, band ).map( ( id ) => ( G.whole[ id ] === undefined ? id : G.pieces[ G.whole[ id ] ].m ) ) );
	return [ ...nights ].map( ( id ) => G.music[ id ] ).filter( ( m ) => m.kind === 'show' && !!tapeOf( m ) )
		.sort( ( x, y ) => ( roughly( y.date ) - roughly( x.date ) || 0 ) || ( x.id - y.id ) ).map( ( m ) => m.id );
}

/**
 * A ring of n places with one of them left empty at the upper right, for the card of the one in the middle
 * (Justin, #connectome, 20 Nov 2026, 14:16Z: "form the graph with only five spokes instead of six ... And show it
 * in the upper-right corner, where we have no sixth spoke"). Returns { turn, gap }: how far round to turn ego()'s
 * ring so a place stands at the upper right (45 degrees up), and which place that is, to be left out. The turn
 * is at most half a step. Where it would stand anyone straight over or under the middle (within 8 degrees; a
 * ring of eight), the ring isn't turned, and the place nearest the upper right is the one left out. Two places
 * or fewer: turned clear of the corner, nobody left out (gap -1).
 *
 * over: a place straight over the middle is no bar to the turn (the song's seat while it plays).
 */
export function gapFor( n, over = false ) {
	if ( n < 3 ) {
		return { turn: n === 2 ? 90 : 0, gap: -1 };
	}
	const step = 360 / n, base = -90 + step / 4;
	const j = Math.round( ( -45 - base ) / step );
	const gap = ( ( j % n ) + n ) % n;
	const turn = -45 - ( base + step * j );
	// over: the place straight over the middle may be taken (a song's, while it plays: its name is over it, and
	// no name of the middle's is there to run through); straight under never, where the middle's own name is.
	const upright = Array.from( { length: n }, ( _, i ) => base + step * i + turn )
		.some( ( d, i ) => i !== gap && Math.abs( ( ( d % 180 ) + 180 ) % 180 - 90 ) < 8 && !( over && Math.sin( d * Math.PI / 180 ) < 0 ) );
	return { turn: upright ? 0 : turn, gap };
}

/**
 * One picker and their company: the picker in the middle, the closest around them on an oval that starts a
 * quarter step past noon (nobody sits at twelve or at six, as on the cards), and the rest in two wider ovals.
 * Returns { C, rx, ry, web, far, named: [{x, y, below, angle, seat, of, lean}], dots: [{x, y}] }: seat, which
 * place round the oval; of, how many places there are.
 *
 * web: the oval is big enough for the lines among those on it to be in sight (see arc). Those lines leave a
 * picker along the oval and inward, so a name centred over or under a picker at the side would have them run
 * through it. With the web in sight a name leans outward instead: lean (-1 at the far left, 1 at the far
 * right, 0 at the top and the bottom) is how far, as a share of half the name's own width.
 *
 * far: asked for (far: true), and given when the frame has room for it, a second oval DEEP times the first,
 * for those a step further out: for each place round the first, { main, sides: [ before, after ] }. main is
 * straight on from the middle through that place, so the way out to it is one straight line; the sides are a
 * little nearer in and a few degrees round to either side, for a second. The first oval is smaller for it,
 * never too small for its web. Then nothing here says where a name goes (lean is 0): there are lines out as well
 * as in, and beside() finds each name its place; and dots are every place a bead might go, on one oval between
 * the two, for the caller to take those that are clear of the names and the lines once they are known.
 */
export function ego( { W, H, named, dots, far = false, turn = 0 } ) {
	const C = { x: Math.round( W / 2 ), y: Math.round( H / 2 ) };
	const n = Math.max( 0, named );
	// a step further shows in a frame a little smaller than it first did (Justin, #connectome, 15 Nov 2026):
	// from about 740 by 490, where it was 855 by 580; the web inside it with it
	const deep = !!far && n > 1 && ( W / 2 - 130 ) / DEEP >= 136 && ( H / 2 - 62 ) / DEEP >= 104;
	const ry = deep ? Math.min( ( H / 2 - 62 ) / DEEP, 230 ) : Math.max( 84, Math.min( H * 0.29, 230 ) );
	const rx = deep ? Math.min( ( W / 2 - 130 ) / DEEP, ry * 1.9 ) : Math.max( 110, Math.min( W * 0.3, ry * 1.9 ) );
	const out = { C, named: [], dots: [], free: [], rx, ry, web: n > 1 && ( deep || ( rx >= 170 && ry >= 130 ) ), far: deep ? [] : null };
	const on = ( deg, f ) => ( { x: Math.round( C.x + rx * f * Math.cos( deg * Math.PI / 180 ) ), y: Math.round( C.y + ry * f * Math.sin( deg * Math.PI / 180 ) ) } );
	for ( let i = 0; i < n; i++ ) {
		const deg = -90 + 360 / n / 4 + ( 360 / n ) * i + turn;         // turn: the whole ring round by so many degrees (gapFor)
		const rad = deg * Math.PI / 180;
		const y = C.y + ry * Math.sin( rad );
		out.named.push( { x: Math.round( C.x + rx * Math.cos( rad ) ), y: Math.round( y ), below: y > C.y + 1, angle: deg, seat: i, of: n,
			lean: out.web && !deep ? Math.cos( rad ) : 0 } );
		if ( deep ) {
			const fan = Math.min( 15, 360 / n / 3.2 );
			out.far.push( { main: on( deg, DEEP ), sides: [ on( deg - fan, DEEP * 0.9 ), on( deg + fan, DEEP * 0.9 ) ] } );
		}
	}
	// The rest sit on two wider ovals, clear of the names above and below each named picker, spread evenly
	// round the first before the second takes any.
	const per = deep ? n * 6 : ( n * 3 || 12 );
	let left = Math.max( 0, dots );
	( deep ? [ [ 1.36, 1.36 ] ] : [ [ 1.36, 1.42 ], [ 1.58, 1.68 ] ] ).filter( ( [ , fy ] ) => ry * fy < H / 2 - 10 ).forEach( ( [ fx, fy ], ring ) => {
		const free = [];
		for ( let i = 0; i < per; i++ ) {
			const rad = ( -90 + ( 360 / per ) * ( i + ( ring ? 1 : 0.5 ) ) ) * Math.PI / 180;
			const x = C.x + Math.min( rx * fx, W / 2 - 16 ) * Math.cos( rad ), y = C.y + ry * fy * Math.sin( rad );
			const crowded = !deep && out.named.some( ( p ) => Math.abs( x - p.x - p.lean * LEAN ) < 74 &&
				( p.below ? ( y > p.y && y < p.y + 64 ) : ( y < p.y && y > p.y - 64 ) ) );
			if ( !crowded ) {
				free.push( { x: Math.round( x ), y: Math.round( y ) } );
			}
		}
		out.free.push( ...free );                                    // every place there is, taken or not: the same ones round the oval at any size
		const take = deep ? free.length : Math.min( left, free.length );
		for ( let i = 0; i < take; i++ ) {
			out.dots.push( free[ Math.floor( i * free.length / take ) ] );
		}
		left -= take;
	} );
	return out;
}

/**
 * How the line between two of those seated round the middle bows: the web among a picker's company, or among
 * the pieces round a piece. Every line bows away from the middle, as the ways round do between two pickers, so
 * none of them is taken for a line to the one in the middle and none runs through them:
 *
 *   between neighbours, it follows the oval they sit on: the rim;
 *   between two further apart, it is lifted part of the way from the straight line toward the rim, and never
 *   comes nearer the middle than `clear`;
 *   between two straight across from each other, it goes round the middle, by one side from one seat and by
 *   the other from the next, so they don't all crowd one half.
 *
 * lay is ego()'s; pa and pb two of its named places. Returns how far the curve's control point is from the
 * middle of the straight line between them, { x, y }; and apart, how many seats apart the two are, the short
 * way round (1 for neighbours). The curve never leaves the oval, so it keeps clear of the beads outside it,
 * and of the names, which lean outward (see ego).
 */
export function arc( lay, pa, pb, { clear = 46, lift = 0.38 } = {} ) {
	const TAU = 2 * Math.PI, rad = ( deg ) => deg * Math.PI / 180;
	const [ p, q ] = pa.seat <= pb.seat ? [ pa, pb ] : [ pb, pa ];
	let gap = ( ( rad( q.angle ) - rad( p.angle ) ) % TAU + TAU ) % TAU;     // from p on round to q
	let mid = rad( p.angle ) + gap / 2;
	const across = Math.abs( gap - Math.PI ) < 1e-6;
	if ( across ) {
		mid = rad( p.angle ) + ( p.seat % 2 ? -1 : 1 ) * Math.PI / 2;
	} else if ( gap > Math.PI ) {                                        // the shorter way round is the other way
		gap = TAU - gap;
		mid += Math.PI;
	}
	const ux = lay.rx * Math.cos( mid ), uy = lay.ry * Math.sin( mid );      // the rim, out along the middle of the gap
	const chord = across ? 0 : Math.cos( gap / 2 );                      // the straight line's middle, as a share of that
	const neighbours = gap <= TAU / Math.max( 4, p.of ) + 1e-6;
	const peak = neighbours ? 1 : Math.min( 1, Math.max( chord + lift * ( 1 - chord ), clear / Math.hypot( ux, uy ) ) );
	return { x: 2 * ( peak - chord ) * ux, y: 2 * ( peak - chord ) * uy, apart: Math.min( q.seat - p.seat, p.of - ( q.seat - p.seat ) ) };
}

/* ------------------------------------------------------------------------------------------------------------
 * A bacon graph kept as it was shared (Justin, #connectome, 16 Nov 2026: a permalink to "that exact bacon
 * graph", which a source growing or being corrected later doesn't change; an old one that's no longer so says
 * so). It is kept on the wiki as a page, Bacon:<id>, and opened at /bacon/<id>.
 * --------------------------------------------------------------------------------------------------------- */

/** The kinds, by the first letter of a kept graph's ID: a constellation, a relationship, a lineup, a flowchart. */
export const KINDS = { c: 'constellation', r: 'relationship', m: 'lineup', f: 'flowchart' };

/** A kept graph's ID: its kind's letter, then ten of Crockford's base-32 (no i, l, o or u: it reads aloud). */
export const KEPT_ID = /^[cfmr][0-9a-hjkmnp-tv-z]{10}$/;
const B32 = '0123456789abcdefghjkmnpqrstvwxyz';

/** The kind of view this is, as a kept graph's letter; null for a view that can't be kept yet (the walk). */
export function kindOf( v ) {
	if ( !v || v.walk || v.x || v.mb !== undefined ) {   // several ways at once (x), and two pieces (mb), are not kept yet: their address is their link
		return null;
	}
	if ( v.m !== undefined || v.s !== undefined || v.cut !== undefined ) {
		return 'm';
	}
	if ( v.a === undefined ) {
		return null;
	}
	return v.b === undefined ? 'c' : 'r';
}

/**
 * The part of graph.json a view stands on, as a graph.json of its own: the pickers in sight and every tie among
 * them, with all each tie says; every tie of a hub (the one in a constellation's middle: who of their company is
 * drawn, and who is further out, is chosen from all of it); the music those ties name, and the music in sight;
 * and what that music says of its people where they're kept (its makers and its cuts' writers, by name). Numbered
 * afresh, in graph.json's own order, so the same view always comes out the same, and build() reads it as it
 * reads the whole: a view drawn from it is drawn by the same scenes, from what it stood on.
 *
 * @param {Object} g graph.json, as read.
 * @param {number[]} pickers Who's in sight, by their numbers in g.
 * @param {number[]} musics The music in sight (a lineup's record or show, a cut's record), by their numbers in g.
 * @param {number[]} hubs Those whose every tie is kept.
 * @param {string[]} bands The bands drawn as such in the view (forkBand), by their pages' names.
 * @return {Object} A graph.json.
 */
export function keep( g, pickers, musics = [], hubs = [], bands = [] ) {
	const sight = new Set( pickers ), hub = new Set( hubs );
	const ties = g.ties.filter( ( [ a, b ] ) => ( sight.has( a ) && sight.has( b ) ) || hub.has( a ) || hub.has( b ) );
	const mus = new Set( musics.filter( ( m ) => g.music[ m ] ) );
	for ( const [ , , evs ] of ties ) {
		evs.forEach( ( e ) => mus.add( e[ 0 ] ) );
	}
	const cuts = Object.entries( g.songcast || {} ).filter( ( [ , c ] ) => ( c.on || [] ).some( ( m ) => mus.has( m ) ) );
	const who = new Set( sight );
	ties.forEach( ( [ a, b ] ) => who.add( a ).add( b ) );
	for ( const m of mus ) {
		( ( g.made && g.made[ m ] ) || [] ).forEach( ( p ) => who.add( p ) );
	}
	for ( const [ , c ] of cuts ) {
		[ c.artist, ...( c.writers || [] ) ].filter( ( p ) => typeof p === 'number' && p >= 0 ).forEach( ( p ) => who.add( p ) );
	}
	const pids = [ ...who ].filter( ( p ) => g.people[ p ] ).sort( ( x, y ) => x - y ), mids = [ ...mus ].sort( ( x, y ) => x - y );
	const pn = new Map( pids.map( ( p, i ) => [ p, i ] ) ), mn = new Map( mids.map( ( m, i ) => [ m, i ] ) );
	const P = ( p ) => ( typeof p === 'number' && pn.has( p ) ? pn.get( p ) : -1 );
	const songsIn = new Set( cuts.map( ( [ , c ] ) => c.song ) );
	ties.forEach( ( [ , , evs ] ) => evs.forEach( ( e ) => ( e[ 3 ] || [] ).forEach( ( s ) => songsIn.add( s ) ) ) );
	const cids = new Set( cuts.map( ( [ cid ] ) => cid ) );
	const pick = ( o, ok ) => Object.fromEntries( Object.entries( o || {} ).filter( ok ) );
	return {
		v: g.v, built: g.built || '', month: g.month || null, featured: [],
		people: pids.map( ( p ) => g.people[ p ] ),
		music: mids.map( ( m ) => g.music[ m ] ),
		made: mids.map( ( m ) => ( ( g.made && g.made[ m ] ) || [] ).map( P ).filter( ( p ) => p >= 0 ) ),
		cast: mids.map( ( m ) => ( ( g.cast && g.cast[ m ] ) || [] ).filter( ( c ) => pn.has( c[ 0 ] ) ).map( ( c ) => [ P( c[ 0 ] ), ...c.slice( 1 ) ] ) ),
		ties: ties.map( ( [ a, b, evs ] ) => [ P( a ), P( b ), evs.map( ( e ) => [ mn.get( e[ 0 ] ), ...e.slice( 1 ) ] ) ] ),
		songs: pick( g.songs, ( [ s ] ) => songsIn.has( s ) ),
		songcast: Object.fromEntries( cuts.map( ( [ cid, c ] ) => [ cid, Object.assign( {}, c, {
			on: ( c.on || [] ).filter( ( m ) => mn.has( m ) ).map( ( m ) => mn.get( m ) ),
			artist: P( c.artist ),
			writers: ( c.writers || [] ).map( P ),
			pickers: ( c.pickers || [] ).filter( ( p ) => pn.has( p[ 0 ] ) ).map( ( p ) => [ P( p[ 0 ] ), ...p.slice( 1 ) ] )
		} ) ] ) ),
		plays: pick( g.plays, ( [ , cid ] ) => cids.has( cid ) ),
		// a kept show keeps its set stones, as read then; a graph with none is kept as it always was, so its ID stands
		...stonesKept( g, mn ),
		...videosKept( g, mn ),                                         // and what there is to watch of it, the same way
		...bandsKept( g, bands, mn, pn )                                // and a fork that is a band, whose it is
	};
}

/** The bands a view draws as such, with those of their members it keeps, and what the music kept is billed as; nothing where it draws none. */
function bandsKept( g, names, mn, pn ) {
	const rows = ( g.bands || [] ).filter( ( b ) => names.includes( b[ 0 ] ) );
	if ( !rows.length ) {
		return {};
	}
	const mine = ( id ) => pn.has( id ), to = ( id ) => pn.get( id );
	return {
		bands: rows.map( ( [ name, kind, leader, offshoot, billed, stints ] ) => [ name, kind, mine( leader ) ? to( leader ) : -1, offshoot, billed || [],
			( stints || [] ).filter( ( st ) => mine( st[ 0 ] ) ).map( ( [ id, ...said ] ) => [ to( id ), ...said ] ), [], [] ] ),
		acts: Object.fromEntries( Object.entries( g.acts || {} ).filter( ( [ m ] ) => mn.has( +m ) ).map( ( [ m, list ] ) => [ mn.get( +m ),
			list.map( ( [ title, members, lead ] ) => [ title, ( members || [] ).filter( mine ).map( to ), mine( lead ) ? to( lead ) : -1 ] ) ] ) )
	};
}

function videosKept( g, mn ) {
	const kept = Object.entries( g.videos || {} ).filter( ( [ m ] ) => mn.has( +m ) ).map( ( [ m, list ] ) => [ mn.get( +m ), list ] );
	return kept.length ? { videos: Object.fromEntries( kept ) } : {};
}

function stonesKept( g, mn ) {
	const kept = Object.entries( g.stones || {} ).filter( ( [ m ] ) => mn.has( +m ) ).map( ( [ m, list ] ) => [ mn.get( +m ), list ] );
	return kept.length ? { stones: Object.fromEntries( kept ), stones_read: g.stones_read || null } : {};
}

/**
 * A kept graph as the text its ID is made from and its page holds: JSON in plain ASCII (the wiki would
 * otherwise normalize a name's accents, and the ID would no longer match), with no "<" to end its <pre>.
 */
export function keptText( doc ) {
	return JSON.stringify( doc ).replace( /[<\u007f-\uffff]/g, ( c ) => '\\u' + c.charCodeAt( 0 ).toString( 16 ).padStart( 4, '0' ) );
}

/** A kept graph's ID: its kind's letter and the first fifty bits of its text's SHA-256, so the same graph kept twice is one page. */
export async function keptId( kind, text ) {
	const d = new Uint8Array( await crypto.subtle.digest( 'SHA-256', new TextEncoder().encode( text ) ) );
	let id = kind, n = 0, bits = 0;
	for ( const byte of d ) {
		n = ( ( n << 8 ) | byte ) & 0xffff;
		bits += 8;
		while ( bits >= 5 && id.length < 11 ) {
			bits -= 5;
			id += B32[ ( n >> bits ) & 31 ];
		}
		if ( id.length === 11 ) {
			break;
		}
	}
	return id;
}

/** Two pickers' names, as one key: the same whichever is first. */
export function pairName( x, y ) {
	return x < y ? x + '\n' + y : y + '\n' + x;
}

/**
 * What has become of a kept graph's ties since (Justin, 16 Nov 2026: "if you pull up an old one that's no longer
 * valid, that needs to be indicated"). For each tie among those in sight, by the two pickers' names: 'same' while
 * every record and show it named (by its key) still ties those two today, more or not; 'changed' when some no
 * longer does; 'gone' when none does, or the two aren't tied at all now. And how many ties among them are new.
 *
 * @param {Object} kept The kept graph, built.
 * @param {Object} now Today's graph, built.
 * @param {string[]} sight The names that were in sight.
 * @return {{ state: Map<string, string>, changed: number, gone: number, grown: number }}
 */
export function since( kept, now, sight ) {
	const state = new Map();
	let changed = 0, gone = 0, grown = 0;
	const id = ( G, name ) => G.byName.get( String( name ).toLowerCase() );
	const names = [ ...new Set( sight ) ];
	for ( let i = 0; i < names.length; i++ ) {
		for ( let j = i + 1; j < names.length; j++ ) {
			const ka = id( kept, names[ i ] ), kb = id( kept, names[ j ] ), na = id( now, names[ i ] ), nb = id( now, names[ j ] );
			const was = ka !== undefined && kb !== undefined ? kept.adj[ ka ].get( kb ) : null;
			const is = na !== undefined && nb !== undefined ? now.adj[ na ].get( nb ) : null;
			if ( !was ) {
				grown += is ? 1 : 0;
				continue;
			}
			const have = new Set( is ? is.ev.map( ( e ) => now.music[ e.m ].key ) : [] );
			const keys = [ ...new Set( was.ev.map( ( e ) => kept.music[ e.m ].key ) ) ];
			const still = keys.filter( ( k ) => have.has( k ) ).length;
			const s = still === keys.length ? 'same' : ( still ? 'changed' : 'gone' );
			changed += s === 'changed' ? 1 : 0;
			gone += s === 'gone' ? 1 : 0;
			state.set( pairName( names[ i ], names[ j ] ), s );
		}
	}
	return { state, changed, gone, grown };
}

/* ------------------------------------------------------------------------------------------------------------
 * A QR code of where the reader is (Justin, #connectome, 16 Nov 2026: "always a QR code visible. So if I'm
 * showing someone one, they can take a QR code of it with their phone and pick up right where I left off").
 * The standard's byte mode, levels L and M, versions 1 to 40, written here as the rest of the graph is: no
 * library. After Project Nayuki's QR Code generator (MIT), which explains every step.
 * --------------------------------------------------------------------------------------------------------- */

const QR_ECC = { L: [ -1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30 ],
	M: [ -1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28 ] };
const QR_BLOCKS = { L: [ -1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25 ],
	M: [ -1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49 ] };
const QR_FORMAT = { L: 1, M: 0 };

function qrRawModules( ver ) {
	let n = ( 16 * ver + 128 ) * ver + 64;
	if ( ver >= 2 ) {
		const align = Math.floor( ver / 7 ) + 2;
		n -= ( 25 * align - 10 ) * align - 55;
		if ( ver >= 7 ) {
			n -= 36;
		}
	}
	return n;
}

const qrDataBytes = ( ver, ecl ) => Math.floor( qrRawModules( ver ) / 8 ) - QR_ECC[ ecl ][ ver ] * QR_BLOCKS[ ecl ][ ver ];

function gfMul( x, y ) {                                 // in GF(2^8), modulo x^8 + x^4 + x^3 + x^2 + 1
	let z = 0;
	for ( let i = 7; i >= 0; i-- ) {
		z = ( z << 1 ) ^ ( ( z >>> 7 ) * 0x11d );
		z ^= ( ( y >>> i ) & 1 ) * x;
	}
	return z & 0xff;
}

function rsDivisor( degree ) {
	const out = new Array( degree ).fill( 0 );
	out[ degree - 1 ] = 1;
	let root = 1;
	for ( let i = 0; i < degree; i++ ) {
		for ( let j = 0; j < degree; j++ ) {
			out[ j ] = gfMul( out[ j ], root );
			if ( j + 1 < degree ) {
				out[ j ] ^= out[ j + 1 ];
			}
		}
		root = gfMul( root, 0x02 );
	}
	return out;
}

function rsRemainder( data, divisor ) {
	const out = new Array( divisor.length ).fill( 0 );
	for ( const b of data ) {
		const factor = b ^ out.shift();
		out.push( 0 );
		divisor.forEach( ( c, i ) => {
			out[ i ] ^= gfMul( c, factor );
		} );
	}
	return out;
}

/**
 * A QR code for some text, as rows of 1 (dark) and 0. The smallest version that holds it; the mask with the
 * lowest penalty unless one is asked for.
 *
 * @param {string} text
 * @param {string} ecl 'L' or 'M'.
 * @param {number} mask 0 to 7, or -1 to choose.
 * @return {{ version: number, mask: number, size: number, rows: number[][] }}
 */
export function qrCode( text, ecl = 'L', mask = -1 ) {
	const bytes = [ ...new TextEncoder().encode( text ) ];
	let ver = 1;
	for ( ; ver <= 40; ver++ ) {
		if ( 4 + ( ver <= 9 ? 8 : 16 ) + 8 * bytes.length <= qrDataBytes( ver, ecl ) * 8 ) {
			break;
		}
	}
	if ( ver > 40 ) {
		throw new RangeError( 'too long for a QR code' );
	}
	const cap = qrDataBytes( ver, ecl ) * 8, bits = [];
	const put = ( v, n ) => {
		for ( let i = n - 1; i >= 0; i-- ) {
			bits.push( ( v >>> i ) & 1 );
		}
	};
	put( 4, 4 );
	put( bytes.length, ver <= 9 ? 8 : 16 );
	bytes.forEach( ( b ) => put( b, 8 ) );
	put( 0, Math.min( 4, cap - bits.length ) );
	put( 0, ( 8 - bits.length % 8 ) % 8 );
	for ( let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11 ) {
		put( pad, 8 );
	}
	const data = [];
	for ( let i = 0; i < bits.length; i += 8 ) {
		data.push( bits.slice( i, i + 8 ).reduce( ( a, b ) => ( a << 1 ) | b, 0 ) );
	}
	// The error correction, block by block, then the blocks interleaved.
	const nb = QR_BLOCKS[ ecl ][ ver ], eccLen = QR_ECC[ ecl ][ ver ], raw = Math.floor( qrRawModules( ver ) / 8 );
	const shorts = nb - raw % nb, shortLen = Math.floor( raw / nb ), div = rsDivisor( eccLen ), blocks = [];
	for ( let i = 0, k = 0; i < nb; i++ ) {
		const dat = data.slice( k, k + shortLen - eccLen + ( i < shorts ? 0 : 1 ) );
		k += dat.length;
		const ecc = rsRemainder( dat, div );
		if ( i < shorts ) {
			dat.push( 0 );
		}
		blocks.push( dat.concat( ecc ) );
	}
	const words = [];
	for ( let i = 0; i < blocks[ 0 ].length; i++ ) {
		blocks.forEach( ( b, j ) => {
			if ( i !== shortLen - eccLen || j >= shorts ) {
				words.push( b[ i ] );
			}
		} );
	}
	// The patterns every code has, then the data, then the mask.
	const size = ver * 4 + 17;
	const dark = Array.from( { length: size }, () => new Array( size ).fill( 0 ) );
	const fixed = Array.from( { length: size }, () => new Array( size ).fill( false ) );
	const set = ( x, y, on ) => {
		dark[ y ][ x ] = on ? 1 : 0;
		fixed[ y ][ x ] = true;
	};
	for ( let i = 0; i < size; i++ ) {
		set( 6, i, i % 2 === 0 );
		set( i, 6, i % 2 === 0 );
	}
	for ( const [ cx, cy ] of [ [ 3, 3 ], [ size - 4, 3 ], [ 3, size - 4 ] ] ) {
		for ( let dy = -4; dy <= 4; dy++ ) {
			for ( let dx = -4; dx <= 4; dx++ ) {
				const d = Math.max( Math.abs( dx ), Math.abs( dy ) ), x = cx + dx, y = cy + dy;
				if ( x >= 0 && x < size && y >= 0 && y < size ) {
					set( x, y, d !== 2 && d !== 4 );
				}
			}
		}
	}
	const align = [];
	if ( ver > 1 ) {
		const n = Math.floor( ver / 7 ) + 2, step = ver === 32 ? 26 : Math.ceil( ( ver * 4 + 4 ) / ( n * 2 - 2 ) ) * 2;
		align.push( 6 );
		for ( let pos = size - 7; align.length < n; pos -= step ) {
			align.splice( 1, 0, pos );
		}
	}
	align.forEach( ( ay, i ) => align.forEach( ( ax, j ) => {
		if ( ( i === 0 && j === 0 ) || ( i === 0 && j === align.length - 1 ) || ( i === align.length - 1 && j === 0 ) ) {
			return;
		}
		for ( let dy = -2; dy <= 2; dy++ ) {
			for ( let dx = -2; dx <= 2; dx++ ) {
				set( ax + dx, ay + dy, Math.max( Math.abs( dx ), Math.abs( dy ) ) !== 1 );
			}
		}
	} ) );
	const format = ( m ) => {
		const d = ( QR_FORMAT[ ecl ] << 3 ) | m;
		let rem = d;
		for ( let i = 0; i < 10; i++ ) {
			rem = ( rem << 1 ) ^ ( ( rem >>> 9 ) * 0x537 );
		}
		const b = ( ( d << 10 ) | rem ) ^ 0x5412, bit = ( i ) => ( ( b >>> i ) & 1 ) === 1;
		for ( let i = 0; i <= 5; i++ ) {
			set( 8, i, bit( i ) );
		}
		set( 8, 7, bit( 6 ) );
		set( 8, 8, bit( 7 ) );
		set( 7, 8, bit( 8 ) );
		for ( let i = 9; i < 15; i++ ) {
			set( 14 - i, 8, bit( i ) );
		}
		for ( let i = 0; i < 8; i++ ) {
			set( size - 1 - i, 8, bit( i ) );
		}
		for ( let i = 8; i < 15; i++ ) {
			set( 8, size - 15 + i, bit( i ) );
		}
		set( 8, size - 8, true );
	};
	format( 0 );
	if ( ver >= 7 ) {
		let rem = ver;
		for ( let i = 0; i < 12; i++ ) {
			rem = ( rem << 1 ) ^ ( ( rem >>> 11 ) * 0x1f25 );
		}
		const b = ( ver << 12 ) | rem;
		for ( let i = 0; i < 18; i++ ) {
			const on = ( ( b >>> i ) & 1 ) === 1, a = size - 11 + i % 3, c = Math.floor( i / 3 );
			set( a, c, on );
			set( c, a, on );
		}
	}
	let i = 0;
	for ( let right = size - 1; right >= 1; right -= 2 ) {
		if ( right === 6 ) {
			right = 5;
		}
		for ( let v = 0; v < size; v++ ) {
			for ( let j = 0; j < 2; j++ ) {
				const x = right - j, up = ( ( right + 1 ) & 2 ) === 0, y = up ? size - 1 - v : v;
				if ( !fixed[ y ][ x ] && i < words.length * 8 ) {
					dark[ y ][ x ] = ( words[ i >>> 3 ] >>> ( 7 - ( i & 7 ) ) ) & 1;
					i++;
				}
			}
		}
	}
	const MASKS = [ ( x, y ) => ( x + y ) % 2 === 0, ( x, y ) => y % 2 === 0, ( x ) => x % 3 === 0, ( x, y ) => ( x + y ) % 3 === 0,
		( x, y ) => ( Math.floor( x / 3 ) + Math.floor( y / 2 ) ) % 2 === 0, ( x, y ) => x * y % 2 + x * y % 3 === 0,
		( x, y ) => ( x * y % 2 + x * y % 3 ) % 2 === 0, ( x, y ) => ( ( x + y ) % 2 + x * y % 3 ) % 2 === 0 ];
	const flip = ( m ) => {
		for ( let y = 0; y < size; y++ ) {
			for ( let x = 0; x < size; x++ ) {
				if ( !fixed[ y ][ x ] && MASKS[ m ]( x, y ) ) {
					dark[ y ][ x ] ^= 1;
				}
			}
		}
	};
	let best = mask;
	if ( best < 0 ) {
		let least = Infinity;
		for ( let m = 0; m < 8; m++ ) {
			flip( m );
			format( m );
			const p = qrPenalty( dark );
			if ( p < least ) {
				least = p;
				best = m;
			}
			flip( m );
		}
	}
	flip( best );
	format( best );
	return { version: ver, mask: best, size, rows: dark };
}

/** The standard's penalty for a masked code: runs of five or more, 2x2 blocks, finder-like patterns, and imbalance. */
function qrPenalty( rows ) {
	const size = rows.length;
	let p = 0, darkCount = 0;
	const lines = [];
	for ( let y = 0; y < size; y++ ) {
		lines.push( rows[ y ].join( '' ) );
		lines.push( rows.map( ( r ) => r[ y ] ).join( '' ) );
		darkCount += rows[ y ].reduce( ( a, b ) => a + b, 0 );
	}
	for ( const line of lines ) {
		for ( const run of line.match( /0{5,}|1{5,}/g ) || [] ) {
			p += run.length - 2;
		}
		const padded = '0000' + line + '0000';
		for ( let i = 0; ( i = padded.indexOf( '1011101', i ) ) !== -1; i++ ) {
			if ( padded.slice( i - 4, i ) === '0000' || padded.slice( i + 7, i + 11 ) === '0000' ) {
				p += 40;
			}
		}
	}
	for ( let y = 0; y + 1 < size; y++ ) {
		for ( let x = 0; x + 1 < size; x++ ) {
			const c = rows[ y ][ x ];
			if ( c === rows[ y ][ x + 1 ] && c === rows[ y + 1 ][ x ] && c === rows[ y + 1 ][ x + 1 ] ) {
				p += 3;
			}
		}
	}
	const total = size * size;
	p += Math.floor( Math.abs( darkCount * 20 - total * 10 ) / total ) * 10;
	return p;
}

/*
 * A cut's CID, said short in a link (Justin, #rabbithole, 15 Dec 2026, 22:29Z: "urls by default are outrageously
 * long, including two full UUIDs"; 22:51Z: "sounds good to take truncated UUIDs for uris. And we need a way to
 * harvest them for sharing too"). A link the graph hands out (its QR code, its 🔗) says a cut by its first 12
 * characters, as git takes the beginning of a hash: 16 of a bafy… one, whose first seven every one of them shares.
 * Read, a beginning is the one cut the graph holds that begins so. Rabbithole says the same in its own address
 * (rabbithole, src/cid.js). Inside the graph, and in what it tells the shell, a cut is its whole CID.
 */
const CID_WHOLE = /^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{50,})$/, CID_START = /^(Qm[1-9A-HJ-NP-Za-km-z]{6,43}|baf[a-z2-7]{9,})$/;

/** A CID as a link says it; anything else as it is. */
export function shortCid( cid ) {
	return CID_WHOLE.test( cid || '' ) ? cid.slice( 0, cid[ 0 ] === 'Q' ? 12 : 16 ) : cid;
}

/**
 * The cut a link names, out of those the graph holds (songcast's keys): itself where the graph holds it, else the
 * one that begins so. As said, where none does or two do (git refuses a short hash two commits share), or where it
 * is no beginning of a CID at all: the graph then holds no such cut, as it always could.
 */
export function cutFrom( songcast, said ) {
	if ( !said || !songcast || songcast[ said ] || !CID_START.test( said ) ) {
		return said;
	}
	const found = Object.keys( songcast ).filter( ( cid ) => cid.startsWith( said ) );
	return found.length === 1 ? found[ 0 ] : said;
}

/** A link to a view with its cut said short: the query of a view's address (rawAddress), or a whole URL. */
export function shortLink( link ) {
	const at = link.indexOf( '?' );
	if ( at < 0 ) {
		return link;
	}
	const q = new URLSearchParams( link.slice( at + 1 ) );
	for ( const key of [ 'cut', 'playing' ] ) {
		if ( q.get( key ) ) {
			q.set( key, shortCid( q.get( key ) ) );
		}
	}
	return link.slice( 0, at + 1 ) + q;
}

/**
 * A graph's link, by what it does when somebody opens it (Justin, #connectome, 23 Dec 2026, 13:49Z: "I don't think it
 * makes sense to _always_ autoplay a link to a track; it needs to be an option when copying the link or something"):
 * as it is, and quiet; with `play=1`, it starts what its middle plays; with a track too, it starts that one.
 */
export function playLink( url, starts, track = '' ) {
	if ( !starts ) {
		return url;
	}
	const to = new URL( url );
	if ( track ) {
		to.searchParams.set( 'track', shortCid( track ) );
	}
	to.searchParams.set( 'play', '1' );
	return to.href;
}

/** A QR code as one SVG path, a module a unit, inside a quiet zone of four. */
export function qrPath( code ) {
	let d = '';
	code.rows.forEach( ( row, y ) => row.forEach( ( on, x ) => {
		if ( on ) {
			d += `M${ x + 4 } ${ y + 4 }h1v1h-1z`;
		}
	} ) );
	return { d, side: code.size + 8 };
}

/* ------------------------------------------------------------------------------------------------------------
 * ⭐ keep a graph (Skyler, #general, 18 Dec 2026: a "trophy page" for rabbitholes and bacon graphs, "displayed
 * in a nice way that would make users proud to 'post'", with "a public spot"). The graph is kept as 🔗 keeps it
 * (Bacon:<id>), and one {{Trophy}} line naming it goes onto the person's shelf, User:<them>/Rabbitholes/shelf,
 * and onto Trophy case/shelf if they post it. Module:Trophy (lua/pickipedia/trophy.lua) draws the cards. Rabbithole's
 * ⭐ writes the same lines for a rabbithole (rabbithole's src/trophy.js).
 * --------------------------------------------------------------------------------------------------------- */

export const TROPHY_CASE = 'Trophy case';

/**
 * What a link to the wiki, pressed in a graph inside the player, comes to: 'page', one the player's pane can hold (an
 * article, by its name alone); 'signin', the wiki's sign-in page under any of its names; or 'wiki', one only the wiki
 * itself can show -- a Special page, or a page asked for with more than its name (an edit, a form filled in, a
 * search), which the pane would open bare or not at all.
 *
 * @param {string} title The page's name, spaces for underscores.
 * @param {URLSearchParams} [query] The link's query.
 */
export function paneTakes( title, query ) {
	const name = String( title || '' ).trim();
	if ( /^special:(userlogin|login|log in)(\/|$)/i.test( name ) ) {
		return 'signin';
	}
	if ( !name || /^special:/i.test( name ) ) {
		return 'wiki';
	}
	return [ ...( query ? query.keys() : [] ) ].some( ( k ) => k !== 'title' ) ? 'wiki' : 'page';
}

/** Whose shelf: the page in front, whose lines are on its /shelf. */
export function shelfOf( user ) {
	return 'User:' + user + '/Rabbitholes';
}

/** What's in front of a shelf: the module's board and cards, read from the shelf's lines. */
export function shelfFace( shelf ) {
	return '{{Trophy case|from=' + shelf + '/shelf}}\n';
}

/** A value as a card can hold it: one line, none of |, braces, brackets or angle brackets (each would end the
 * card early, or be read as markup), at most `most` long. */
export function trophyClean( value, most = 80 ) {
	const s = String( value === null || value === undefined ? '' : value ).replace( /[|{}[\]<>]/g, ' ' ).replace( /\s+/g, ' ' ).trim();
	return s.length > most ? s.slice( 0, most - 1 ).trimEnd() + '…' : s;
}

/** The {{Trophy}} line for a kept graph: its link (/bacon/<id>), and the one or two pickers it is about. */
export function graphTrophyLine( { by, link, title = '', note = '', from = '', to = '', saved = '' } ) {
	const parts = [ 'kind=graph' ];
	const add = ( name, value, most ) => {
		const v = trophyClean( value, most );
		if ( v ) {
			parts.push( name + '=' + v );
		}
	};
	add( 'title', title );
	add( 'by', by );
	if ( /^\d{4}-\d\d-\d\d$/.test( saved ) ) {
		parts.push( 'saved=' + saved );
	}
	add( 'from', from );
	add( 'to', to );
	add( 'note', note, 280 );
	if ( /^\/bacon\/[0-9a-z]+$/.test( link ) ) {
		parts.push( 'link=' + link );
	}
	return '{{Trophy|' + parts.join( '|' ) + '}}';
}

/**
 * A JSON file read as it comes, for a line that is slow or has gone quiet (Justin, #connectome, 28 Dec 2026: the page
 * "freezes at 'loading the connectome'"). Each piece that lands is told to say( { bytes } ). When nothing has landed
 * for `quiet` milliseconds the file is asked for once more beside the first asking, and say( { again } ) hears it; the
 * first to finish is the answer and the others are let go, so a slow line never does worse than with one asking. The
 * later askings go round the browser's cache, where a second one can be held behind the first.
 *
 * @param {string|URL} url
 * @param {Object} [o]
 * @param {Function} [o.get] fetch's shape.
 * @param {number} [o.quiet] Milliseconds of nothing before it is asked for again.
 * @param {number} [o.most] Askings at most.
 * @param {Function} [o.say]
 * @return {Promise<Object>}
 */
export function patientJson( url, { get = fetch, quiet = 8000, most = 3, say = () => {} } = {} ) {
	return new Promise( ( done, fail ) => {
		const asked = [];
		let timer = null, settled = false, failed = 0, best = 0;
		const settle = ( how, what, by ) => {
			if ( settled ) {
				return;
			}
			settled = true;
			clearTimeout( timer );
			asked.forEach( ( a ) => a !== by && a.abort() );
			how( what );
		};
		const listen = () => {
			clearTimeout( timer );
			if ( !settled && asked.length < most ) {
				timer = setTimeout( () => {
					say( { again: asked.length } );
					ask();
				}, quiet );
			}
		};
		const ask = async () => {
			const stop = new AbortController();
			const first = !asked.length;
			asked.push( stop );
			listen();
			try {
				const r = await get( url, first ? { signal: stop.signal } : { signal: stop.signal, cache: 'no-store' } );
				if ( !r.ok ) {
					throw new Error( r.status );
				}
				if ( !r.body || !r.body.getReader ) {
					settle( done, await r.json(), stop );
					return;
				}
				const reader = r.body.getReader(), read = new TextDecoder(), parts = [];
				let bytes = 0;
				for ( let got = await reader.read(); !got.done; got = await reader.read() ) {
					bytes += got.value.length;
					parts.push( read.decode( got.value, { stream: true } ) );
					if ( !settled ) {
						listen();
						if ( bytes > best ) {                    // of the askings, the furthest along: the number never goes back
							best = bytes;
							say( { bytes } );
						}
					}
				}
				parts.push( read.decode() );
				settle( done, JSON.parse( parts.join( '' ) ), stop );
			} catch ( err ) {
				// One asking failing is the answer only when none is still out.
				if ( ++failed === asked.length ) {
					settle( fail, err, stop );
				}
			}
		};
		ask();
	} );
}

/**
 * The songs played before the one a path comes from, the latest first: the trail behind it (Justin, #connectome, 29 Dec
 * 2026, 04:07Z: "let's show more than just the most recent track played - show as many as we have room for!"). steps:
 * walkSteps of the walk; lo: the first step of the middle (pathThrough); is( step ): whether a step is the middle's own
 * music; idOf( step ): what place a step is, two songs of one night being one. A place already on the trail, or the
 * middle come round again, is passed over: it has its mark. { step, back }: back counts from the middle, 1 the song
 * right before it, by the places drawn.
 */
export function trailOf( steps, lo, is, idOf, most = 12 ) {
	const out = [], seen = new Set();
	for ( let k = lo - 1; k >= 0 && out.length < most; k-- ) {
		const st = steps[ k ], id = idOf( st );
		if ( !is( st ) && !seen.has( id ) ) {
			seen.add( id );
			out.push( { step: st, back: out.length + 1 } );
		}
	}
	return out;
}
