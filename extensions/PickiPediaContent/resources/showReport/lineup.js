/**
 * A show page's lineup, as text: what reporting a show writes, and nothing the connectome can't read.
 *
 * Justin, #connectome, 2 Dec 2026: "make that box, and a solid show form generally - make the experience of
 * reporting a show more seamless". The Station Inn night (27 Nov) took three steps a name: he said who was up,
 * an emergent wrote it, and he verified what he had said himself. Written here, by the person in the room, in
 * their own name, a name is one step and there is nothing to verify.
 *
 * The connectome reads a show page's lineup from its "== Ensemble ==" section (tools/connectome_store.py,
 * show_page): each line "* [[Name]]: instruments", and a sub-heading inside the section ("=== Sit-ins ===") is
 * an act of its own on the night's stage. So that is all this writes.
 *
 * No mw and no page in here: the same file runs in the browser, required by onStage.js and reportShow.js, and
 * under node, for tools/test_show_report.mjs.
 */
'use strict';

/** BlockHeight.php's measured average, not the 12 s slot time. */
var SECONDS_PER_BLOCK = 12.044;

/** BlockHeight.php's anchor: block 25,000,000 at 2026-05-01T12:09:23Z. Used only with no block from the server. */
var ANCHOR = { block: 25000000, at: 1777637363 };

/** What a sit-in's act is called, as Justin wrote it at the Station Inn. */
var SIT_INS = 'Sit-ins';

/** A sub-heading that already says "sat in", in other words: its act is the sit-ins' act, not a second one. */
var SIT_IN_TITLE = /^(sit[- ]?ins?|sitting in|sat in|guests?|special guests?)$/i;

function isSitInAct( title ) {
	return SIT_IN_TITLE.test( String( title || '' ).trim() );
}

/** What the box offers with one tap. Anything else is typed: "upright bass", "5-string banjo". */
var COMMON_INSTRUMENTS = [ 'fiddle', 'mandolin', 'banjo', 'guitar', 'bass', 'dobro', 'vocals' ];

var ENSEMBLE_HEADING = /^==\s*Ensemble\s*==\s*$/;
// The store's section ends at "the next heading of its own level or above" (^==?(?!=)).
var SECTION_END = /^==?(?!=)/;
var SUB_HEADING = /^(===+)\s*(.*?)\s*\1\s*$/;
var CATEGORY_LINE = /^\s*\[\[\s*Category\s*:/i;

/**
 * A name as a page title would be: no link brackets, nothing a title or the store can't hold, one space at a time.
 * Typed all in lower case ("laura ray", thumbs at a show), each word gets its capital; typed with any capital
 * in it, it is left as it was, so "Erinn Peet-Lukes" and "Del McCoury" stay as their owners spell them.
 *
 * @param {string} text
 * @return {string} '' when nothing is left
 */
function cleanName( text ) {
	var name = String( text || '' )
		.replace( /\[\[([^\]|]*)(?:\|[^\]]*)?\]\]/g, '$1' )
		.replace( /[[\]{}|<>#=_]/g, ' ' )
		.replace( /\s+/g, ' ' )
		.trim();
	if ( name && name === name.toLowerCase() ) {
		name = name.replace( /(^|[\s-])(\S)/g, function ( all, before, letter ) {
			return before + letter.toUpperCase();
		} );
	}
	return name.charAt( 0 ).toUpperCase() + name.slice( 1 );
}

/**
 * Instruments, as one list: split where they were typed together ("vocals and slide guitar", "fiddle/mandolin"),
 * each kept in its own words, the same one twice kept once.
 *
 * @param {string|string[]} given
 * @return {string[]}
 */
function cleanInstruments( given ) {
	var parts = [];
	( Array.isArray( given ) ? given : [ given ] ).forEach( function ( one ) {
		String( one || '' ).split( /\s*(?:,|;|\/|&|\+|\band\b)\s*/i ).forEach( function ( part ) {
			var word = part.replace( /[[\]{}|<>=:]/g, ' ' ).replace( /\s+/g, ' ' ).trim();
			if ( word ) {
				parts.push( word );
			}
		} );
	} );
	var seen = {};
	return parts.filter( function ( word ) {
		var key = word.toLowerCase();
		if ( seen[ key ] ) {
			return false;
		}
		seen[ key ] = true;
		return true;
	} );
}

/** Two names for the same page: the wiki's first letter is either case, and an underscore is a space. */
function sameName( a, b ) {
	var norm = function ( s ) {
		s = String( s || '' ).replace( /_/g, ' ' ).replace( /\s+/g, ' ' ).trim();
		return s.charAt( 0 ).toUpperCase() + s.slice( 1 );
	};
	return norm( a ) === norm( b );
}

/** A name with its case and accents off, to find it however it was typed: "bela fleck" is "Béla Fleck". */
function nameKey( name ) {
	return String( name || '' ).normalize( 'NFD' ).replace( /[̀-ͯ]/g, '' ).replace( /_/g, ' ' )
		.replace( /\s+/g, ' ' ).trim().toLowerCase();
}

/**
 * The connectome's pickers, findable however they are typed. The store keeps a picker by the letters of their
 * name: "Ronnie Mccoury" on a show page is a second picker beside its Ronnie McCoury, with none of the records.
 * Most of its pickers have no page on the wiki to be offered from, so the box offers these too, and spells a
 * name it finds here the way the graph already does.
 *
 * @param {Object} names The build's names.json: { name: [the spellings the sources used] }
 * @return {{spelled: Object, list: string[]}} spelled: { key: a spelling the store knows }; list: the names
 */
function knownNames( names ) {
	var spelled = {}, list = [];
	var keep = function ( spelling ) {
		var key = nameKey( spelling );
		if ( key && !Object.prototype.hasOwnProperty.call( spelled, key ) ) {
			spelled[ key ] = spelling;
		}
	};
	if ( names && typeof names === 'object' && !Array.isArray( names ) ) {
		// Every name before any other spelling of one, so a name is never hidden behind somebody else's.
		Object.keys( names ).forEach( function ( name ) {
			keep( name );
			list.push( name );
		} );
		Object.keys( names ).forEach( function ( name ) {
			( Array.isArray( names[ name ] ) ? names[ name ] : [] ).forEach( keep );
		} );
	}
	return { spelled: spelled, list: list };
}

/**
 * A name as the connectome spells it, when it has it but for case or accents; as it was given, when it doesn't.
 *
 * @param {string} name
 * @param {{spelled: Object}} known knownNames()'s
 * @return {string}
 */
function spelledAs( name, known ) {
	var key = nameKey( name );
	var spelled = ( known && known.spelled ) || {};
	return key && Object.prototype.hasOwnProperty.call( spelled, key ) ? spelled[ key ] : name;
}

/**
 * The names to offer for what is typed so far: those that start with it, then those with a later word that
 * does ("mccoury" finds Del, Rob and Ronnie), each lot in the alphabet's order.
 *
 * @param {string} typed
 * @param {string[]} list
 * @param {number} most
 * @return {string[]}
 */
function namesLike( typed, list, most ) {
	var key = nameKey( typed );
	if ( key.length < 2 ) {
		return [];
	}
	var starts = [], within = [];
	( list || [] ).forEach( function ( name ) {
		var at = ( ' ' + nameKey( name ) ).indexOf( ' ' + key );
		if ( at === 0 ) {
			starts.push( name );
		} else if ( at > 0 ) {
			within.push( name );
		}
	} );
	return starts.sort().concat( within.sort() ).slice( 0, most );
}

/**
 * One line of the lineup.
 *
 * @param {string} name
 * @param {string[]} instruments
 * @return {string} "* [[Allen Cooke]]: dobro"
 */
function lineFor( name, instruments ) {
	return '* [[' + name + ']]' + ( instruments && instruments.length ? ': ' + instruments.join( ', ' ) : '' );
}

/**
 * Where the "== Ensemble ==" section is and what is in it: its acts, each with its heading's line and its list's
 * lines. Line numbers index the page's lines.
 *
 * @param {string[]} lines
 * @return {Object|null} { heading, end, acts: [{ title, heading, items: [{ line, name, instruments, proposed,
 *   simple }]}] }; the first act is the band's own (title ''), headed by the section's heading
 */
function readSection( lines ) {
	var heading = -1;
	for ( var i = 0; i < lines.length; i++ ) {
		if ( ENSEMBLE_HEADING.test( lines[ i ].trim() ) ) {
			heading = i;
			break;
		}
	}
	if ( heading === -1 ) {
		return null;
	}
	var end = lines.length;
	for ( var j = heading + 1; j < lines.length; j++ ) {
		if ( SECTION_END.test( lines[ j ].trim() ) && !SUB_HEADING.test( lines[ j ].trim() ) ) {
			end = j;
			break;
		}
	}
	var acts = [ { title: '', heading: heading, items: [] } ];
	var inProposed = false;
	for ( var k = heading + 1; k < end; k++ ) {
		var text = lines[ k ].trim();
		var sub = text.match( SUB_HEADING );
		if ( sub && sub[ 1 ].length >= 3 ) {
			acts.push( { title: cleanName( sub[ 2 ] ), heading: k, items: [] } );
			continue;
		}
		// A whole <proposed> block is waiting for a person, whatever its lines say.
		var opens = /<proposed\b/i.test( text );
		var closes = /<\/proposed\s*>/i.test( text );
		var waiting = inProposed || opens;
		if ( opens && !closes ) {
			inProposed = true;
		} else if ( closes ) {
			inProposed = false;
		}
		if ( !/^\*/.test( text ) || /^\*\*/.test( text ) ) {
			continue;
		}
		var link = text.match( /\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]/ );
		if ( !link ) {
			continue;
		}
		var simple = text.match( /^\*\s*(\[\[[^\]]+\]\])\s*(?:(?::|–|-)\s*([^()\n]*?)|\(([^()\n]*)\))?\s*$/ );
		acts[ acts.length - 1 ].items.push( {
			line: k,
			name: link[ 1 ].trim(),
			link: simple ? simple[ 1 ] : '',
			instruments: simple ? cleanInstruments( simple[ 2 ] || simple[ 3 ] || '' ) : [],
			proposed: waiting || /\{\{\s*Bot[ _]proposes\s*\|/i.test( text ),
			simple: !!simple && !waiting && !/Bot[ _]proposes/i.test( text )
		} );
	}
	return { heading: heading, end: end, acts: acts };
}

/** The last line of a section worth putting something after: not a blank, not a category at the page's foot. */
function lastContentLine( lines, from, end ) {
	for ( var i = end - 1; i > from; i-- ) {
		if ( lines[ i ].trim() && !CATEGORY_LINE.test( lines[ i ] ) ) {
			return i;
		}
	}
	return from;
}

/** Where a new section goes on a page that has none: before the categories at its foot, or at its end. */
function newSectionAt( lines ) {
	var at = lines.length;
	while ( at > 0 && ( !lines[ at - 1 ].trim() || CATEGORY_LINE.test( lines[ at - 1 ] ) ) ) {
		at--;
	}
	return at;
}

/**
 * Put one picker on a show page's stage, as its own line in its act. This is the whole of what the box writes.
 *
 * - Not there yet: a line, at the end of its act's list. A sit-in with no "Sit-ins" act yet gets one, at the end
 *   of the section; a page with no "== Ensemble ==" section gets one, before its categories.
 * - Already in that act: the new instruments join theirs on the same line (a doubler, told one at a time).
 *   Nothing new: nothing changes.
 * - In the other act, or on a line still waiting to be verified: nothing changes, and the outcome says why,
 *   because moving a picker or vouching for an emergent's line is a person's edit by hand, not a guess.
 *
 * @param {string} text The page's wikitext
 * @param {string} name
 * @param {string[]} instruments
 * @param {boolean} sitIn
 * @return {{text: string, outcome: string, act: string, name: string, instruments: string[]}}
 *   outcome: 'added', 'joined' (instruments added to their line), 'already', 'elsewhere', 'proposed', 'noname'
 */
function addToLineup( text, name, instruments, sitIn ) {
	name = cleanName( name );
	instruments = cleanInstruments( instruments );
	var wanted = sitIn ? SIT_INS : '';
	var result = function ( outcome, newText, act, plays ) {
		return { text: newText, outcome: outcome, act: act, name: name, instruments: plays || instruments };
	};
	if ( !name ) {
		return result( 'noname', text, wanted );
	}
	var eol = /\r\n/.test( text ) ? '\r\n' : '\n';
	var lines = String( text ).split( /\r?\n/ );
	var section = readSection( lines );

	if ( !section ) {
		var at = newSectionAt( lines );
		var before = lines.slice( 0, at );
		var rest = lines.slice( at );
		while ( rest.length && !rest[ 0 ].trim() ) {
			rest.shift();
		}
		var block = before.length ? [ '', '== Ensemble ==' ] : [ '== Ensemble ==' ];
		if ( sitIn ) {
			block.push( '=== ' + SIT_INS + ' ===' );
		}
		block.push( lineFor( name, instruments ) );
		if ( rest.length ) {
			block.push( '' );
		}
		return result( 'added', before.concat( block, rest ).join( eol ), wanted );
	}

	// Who is on the page already, in which act.
	for ( var a = 0; a < section.acts.length; a++ ) {
		var act = section.acts[ a ];
		for ( var i = 0; i < act.items.length; i++ ) {
			var item = act.items[ i ];
			if ( !sameName( item.name, name ) ) {
				continue;
			}
			if ( item.proposed ) {
				return result( 'proposed', text, act.title );
			}
			var here = sitIn ? isSitInAct( act.title ) : act.title === '';
			if ( !here ) {
				return result( 'elsewhere', text, act.title );
			}
			var fresh = instruments.filter( function ( one ) {
				return !item.instruments.some( function ( had ) {
					return had.toLowerCase() === one.toLowerCase();
				} );
			} );
			if ( !fresh.length ) {
				return result( 'already', text, act.title, item.instruments );
			}
			if ( !item.simple ) {
				// A line with more on it than a name and its instruments: rewriting it could lose what's there.
				return result( 'already', text, act.title, item.instruments );
			}
			var plays = item.instruments.concat( fresh );
			lines[ item.line ] = '* ' + item.link + ': ' + plays.join( ', ' );
			return result( 'joined', lines.join( eol ), act.title, plays );
		}
	}

	var target = null;
	for ( var t = 0; t < section.acts.length; t++ ) {
		if ( sitIn ? isSitInAct( section.acts[ t ].title ) : section.acts[ t ].title === '' ) {
			target = section.acts[ t ];
			break;
		}
	}
	var line = lineFor( name, instruments );
	if ( target ) {
		var after = target.items.length ? target.items[ target.items.length - 1 ].line : target.heading;
		lines.splice( after + 1, 0, line );
		return result( 'added', lines.join( eol ), target.title );
	}
	// A sit-in, and no Sit-ins act yet: one, at the end of the section's own text.
	var last = lastContentLine( lines, section.heading, section.end );
	lines.splice( last + 1, 0, '', '=== ' + SIT_INS + ' ===', line );
	return result( 'added', lines.join( eol ), SIT_INS );
}

/**
 * The {{Show}} call's values, as the store reads them: who, where, which block, which day.
 *
 * @param {string} text
 * @return {{artists: string, venue: string, blockheight: string, date: string}}
 */
function showParams( text ) {
	var m = String( text || '' ).match( /\{\{\s*Show\s*\|([\s\S]*?)\}\}/ );
	var out = { artists: '', venue: '', blockheight: '', date: '' };
	( m ? m[ 1 ].split( '|' ) : [] ).forEach( function ( part ) {
		var eq = part.indexOf( '=' );
		if ( eq > 0 ) {
			var key = part.slice( 0, eq ).trim().toLowerCase();
			if ( Object.prototype.hasOwnProperty.call( out, key ) ) {
				out[ key ] = part.slice( eq + 1 ).replace( /\[\[([^\]|]*)(?:\|[^\]]*)?\]\]/g, '$1' ).trim();
			}
		}
	} );
	return out;
}

/** One artist's part of a show page's title: "The Tennessee Warblers" is TennesseeWarblers, as the pages have it. */
function titlePart( artist ) {
	var words = String( artist || '' )
		.replace( /^\s*the\s+/i, '' )
		.normalize( 'NFD' ).replace( /[̀-ͯ]/g, '' )
		.replace( /&/g, ' and ' )
		.split( /[^A-Za-z0-9]+/ )
		.filter( Boolean );
	return words.map( function ( w ) {
		return w.charAt( 0 ).toUpperCase() + w.slice( 1 );
	} ).join( '' ).slice( 0, 80 );
}

/**
 * A show page's title, as Template:Show names them: Show:ArtistName-blockheight, two acts with an underscore
 * between (Show:BillyStrings_DelMcCouryBand-24140500).
 *
 * @param {string} artists One, or several with ";" between
 * @param {number} block
 * @return {string}
 */
function showTitle( artists, block ) {
	var parts = String( artists || '' ).split( ';' ).map( titlePart ).filter( Boolean );
	return 'Show:' + ( parts.length ? parts.join( '_' ) : 'Show' ) + '-' + Math.round( block );
}

/**
 * The block at a moment, from a block whose moment is known: the server's, fetched from the chain (BlockHeight.php),
 * or the anchor when there is none. Exact for "now"; an estimate for another time, as the page then says.
 *
 * @param {number} ms The moment, as Date gives it
 * @param {{block: number, at: number}} [ref] A block and its unix time
 * @return {number}
 */
function blockAt( ms, ref ) {
	ref = ref && ref.block ? ref : ANCHOR;
	return ref.block + Math.round( ( ms / 1000 - ref.at ) / SECONDS_PER_BLOCK );
}

/** A day as the show pages write it: "Friday, November 27, 2026". */
function longDate( date ) {
	return date.toLocaleDateString( 'en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' } );
}

/** A value for a template parameter: nothing that ends the call or starts a link. */
function paramValue( text ) {
	return String( text || '' ).replace( /\[\[([^\]|]*)(?:\|[^\]]*)?\]\]/g, '$1' ).replace( /[|{}[\]]/g, ' ' )
		.replace( /\s+/g, ' ' ).trim();
}

/**
 * A new show page, from the form.
 *
 * @param {Object} show
 * @param {string} show.artists
 * @param {string} show.venue
 * @param {number} show.block
 * @param {string} show.date "Friday, November 27, 2026"
 * @param {string} show.user Who reports it (their user name)
 * @param {boolean} show.room Reported from the room, as it happens
 * @param {boolean} show.estimated The block was worked out from a time, not fetched
 * @param {Array<{name: string, instruments: string[], sitIn: boolean}>} [show.lineup]
 * @return {string}
 */
function showPage( show ) {
	var artists = paramValue( show.artists );
	var venue = paramValue( show.venue );
	var user = paramValue( show.user );
	var source = 'Reported by [[User:' + user + '|' + user + ']]' + ( show.room ? ', from the room' : '' ) +
		( show.estimated ? '; the block is estimated from the time given' : '' );
	var out = [
		'{{Show',
		'|artists=' + artists,
		'|venue=' + venue,
		'|blockheight=' + Math.round( show.block ),
		'|date=' + paramValue( show.date ),
		'|source=' + source,
		'}}',
		'',
		artists.split( ';' ).map( function ( a ) {
			return '[[' + a.trim() + ']]';
		} ).join( ' and ' ) + ' at ' + ( venue ? '[[' + venue + ']]' : 'a venue not yet named' ) +
			( show.date ? ', ' + paramValue( show.date ) : '' ) + '.'
	];
	var band = [], sitIns = [];
	( show.lineup || [] ).forEach( function ( who ) {
		var name = cleanName( who.name );
		if ( name ) {
			( who.sitIn ? sitIns : band ).push( lineFor( name, cleanInstruments( who.instruments ) ) );
		}
	} );
	if ( band.length || sitIns.length ) {
		out.push( '', '== Ensemble ==' );
		out = out.concat( band );
		if ( sitIns.length ) {
			out.push( '', '=== ' + SIT_INS + ' ===' );
			out = out.concat( sitIns );
		}
	}
	out.push( '', '[[Category:Shows]]' );
	return out.join( '\n' ) + '\n';
}

/**
 * A page for a picker the show page names and the wiki doesn't have yet: what the reporter saw, and a walk asked for
 * (Justin, 28 Nov: "let's make pages for each of these pickers and add them to Walk Requested").
 *
 * @param {string} name
 * @param {string[]} instruments
 * @param {boolean} sitIn
 * @param {string} show The show page's title
 * @param {{artists: string, venue: string, date: string}} params Its {{Show}} values
 * @return {string}
 */
function pickerPage( name, instruments, sitIn, show, params ) {
	var plays = instruments.length ? instruments.join( ', ' ).replace( /, ([^,]*)$/, ' and $1' ) : '';
	var artists = paramValue( params.artists );
	var venue = paramValue( params.venue );
	var what = ( sitIn ? 'sat in' + ( plays ? ' on ' + plays : '' ) : 'played' + ( plays ? ' ' + plays : '' ) ) +
		( artists ? ' with [[' + artists.split( ';' )[ 0 ].trim() + ']]' : '' ) +
		' at [[' + show + '|' + ( venue || 'a show' ) + ']]' +
		( params.date ? ' on ' + paramValue( params.date ) : '' );
	// {{MusicianInfo}} is what files a page under Musicians, which is where the box looks for names.
	return [
		'{{MusicianInfo',
		'|show_instrument=' + ( instruments.length ? paramValue( instruments[ 0 ] ) : '' ),
		'}}',
		'',
		"'''" + paramValue( name ) + "''' " + what + '.',
		'',
		'[[Category:Walk Requested]]'
	].join( '\n' ) + '\n';
}

module.exports = {
	SECONDS_PER_BLOCK: SECONDS_PER_BLOCK,
	SIT_INS: SIT_INS,
	isSitInAct: isSitInAct,
	COMMON_INSTRUMENTS: COMMON_INSTRUMENTS,
	cleanName: cleanName,
	cleanInstruments: cleanInstruments,
	sameName: sameName,
	nameKey: nameKey,
	knownNames: knownNames,
	spelledAs: spelledAs,
	namesLike: namesLike,
	lineFor: lineFor,
	readSection: readSection,
	addToLineup: addToLineup,
	showParams: showParams,
	showTitle: showTitle,
	blockAt: blockAt,
	longDate: longDate,
	showPage: showPage,
	pickerPage: pickerPage
};
