/**
 * A show page's lineup, as text: what reporting a show writes, and nothing the connectome can't read.
 *
 * Justin, #connectome, 2 Dec 2026: "make that box, and a solid show form generally - make the experience of
 * reporting a show more seamless". The Station Inn night (27 Nov) took three steps a name: he said who was up,
 * an emergent wrote it, and he verified what he had said himself. Written here, by the person in the room, in
 * their own name, a name is one step and there is nothing to verify.
 *
 * The connectome reads a show page's lineup two ways (tools/connectome_store.py, show_page): {{Ensemble}} blocks,
 * one an act, the main one first, as Template:Show asks for them; and an "== Ensemble ==" section, each line
 * "* [[Name]]: instruments", where a sub-heading ("=== Sit-ins ===") is an act of its own on the night's stage. A
 * page that has blocks is written in blocks, and any other in the section: the form its people already chose.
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

/** The section of a show's page where people who were there say what they remember. */
var REFLECTIONS = 'Reflections';
var REFLECTIONS_HEADING = /^==\s*Reflections\s*==\s*$/i;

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
		// And the capitals a thumb leaves off inside a name, when the graph's names aren't there to say: McCoury,
		// O'Brien.
		name = name.replace( /(^|[\s'\u2019-])(\S)/g, function ( all, before, letter ) {
			return before + letter.toUpperCase();
		} ).replace( /\bMc([a-z])/g, function ( all, letter ) {
			return 'Mc' + letter.toUpperCase();
		} );
	}
	return name.charAt( 0 ).toUpperCase() + name.slice( 1 );
}

/**
 * A name as typed with what they play stuck on: "Allen Cooke: dobro", "Laura Ray (banjo)". Left on, it would be a
 * page title of its own ([[Allen Cooke: dobro]]), and "Make a page" would make that page.
 *
 * @param {string} text
 * @return {{name: string, instruments: string[]}}
 */
function splitName( text ) {
	var typed = String( text || '' );
	var m = typed.match( /^([^:(]*?)\s*(?::\s*([\s\S]*)|\(\s*([^)]*)\)\s*)$/ );
	if ( !m || !m[ 1 ].replace( /[[\]\s]/g, '' ) ) {
		return { name: typed, instruments: [] };
	}
	return { name: m[ 1 ], instruments: cleanInstruments( m[ 2 ] || m[ 3 ] || '' ) };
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

/**
 * A name with its case, accents and punctuation off, to find it however it was typed: "bela fleck" is "Béla Fleck",
 * and "erinn peet lukes" is "Erinn Peet-Lukes".
 */
function nameKey( name ) {
	return String( name || '' ).normalize( 'NFD' ).replace( /[\u0300-\u036f]/g, '' ).replace( /[_\-\u2010-\u2015]/g, ' ' )
		.replace( /[.'\u2019]/g, '' ).replace( /\s+/g, ' ' ).trim().toLowerCase();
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

/** Two titles for one act: as typed, or as a heading draws them. */
function sameTitle( a, b ) {
	return nameKey( a ) === nameKey( b );
}

/**
 * Where a page's claims wait for a person, as [from, to) offsets: each <proposed> block and each
 * {{Bot_proposes|...}} call, as the store's verified_text() finds them.
 *
 * @param {string} text
 * @return {Array<number[]>}
 */
function waitingSpans( text ) {
	var spans = [], m;
	var tag = /<proposed\b[^>]*>[\s\S]*?<\/proposed\s*>/gi;
	while ( ( m = tag.exec( text ) ) ) {
		spans.push( [ m.index, m.index + m[ 0 ].length ] );
	}
	var call = /\{\{\s*Bot[ _]proposes\s*\|/gi;
	while ( ( m = call.exec( text ) ) ) {
		var depth = 1, j = m.index + m[ 0 ].length;
		while ( j < text.length && depth ) {
			if ( text.substr( j, 2 ) === '{{' ) {
				depth++;
				j += 2;
			} else if ( text.substr( j, 2 ) === '}}' ) {
				depth--;
				j += 2;
			} else {
				j++;
			}
		}
		spans.push( [ m.index, j ] );
	}
	return spans;
}

/** A plain entry in a block, "Name" or "Name: instruments", with nothing in it a rewrite could lose. */
var PLAIN_ENTRY = /^\s*[^[\]{}<>=:|]+(?::[^[\]{}<>=:|]*)?\s*$/;

/**
 * The page's {{Ensemble}} blocks, found as the store finds them (its own pattern), with where each entry sits.
 * A block with nobody in it is not an act to the store, and has no members here.
 *
 * @param {string} text
 * @return {Array<Object>} [{ start, end, title, proposed, members: [{ name, instruments, simple, proposed, start,
 *   end, raw }] }]; start and end are offsets in text, an entry's without its "|"
 */
function readBlocks( text ) {
	text = String( text || '' );
	var waiting = waitingSpans( text );
	var within = function ( at ) {
		return waiting.some( function ( span ) {
			return at >= span[ 0 ] && at < span[ 1 ];
		} );
	};
	var blocks = [], m;
	var find = /\{\{\s*Ensemble\s*((?:\|[^{}]*)*)\}\}/g;
	while ( ( m = find.exec( text ) ) ) {
		var block = { start: m.index, end: m.index + m[ 0 ].length, title: '', proposed: within( m.index ), members: [] };
		// The entries run up to the closing braces.
		var at = block.end - 2 - m[ 1 ].length;
		m[ 1 ].split( '|' ).forEach( function ( raw, n ) {
			var from = at + ( n ? 1 : 0 );
			at = from + raw.length;
			if ( !n ) {
				return;
			}
			var plain = raw.replace( /\[\[([^\]|]*)(?:\|[^\]]*)?\]\]/g, '$1' ).trim();
			var eq = plain.indexOf( '=' );
			if ( eq !== -1 ) {
				if ( plain.slice( 0, eq ).trim().toLowerCase() === 'title' ) {
					block.title = plain.slice( eq + 1 ).trim();
				}
				return;
			}
			var colon = plain.indexOf( ':' );
			var name = ( colon === -1 ? plain : plain.slice( 0, colon ) ).trim();
			if ( !name || /[{}<>=]/.test( name ) ) {
				return;
			}
			block.members.push( {
				name: name,
				instruments: colon === -1 ? [] : cleanInstruments( plain.slice( colon + 1 ) ),
				simple: PLAIN_ENTRY.test( raw ) && !block.proposed && !within( from ),
				proposed: block.proposed || within( from ),
				start: from,
				end: from + raw.length,
				raw: raw
			} );
		} );
		blocks.push( block );
	}
	return blocks;
}

/** One entry of a block, in the shape of the entry it goes beside: "Name: instruments", its line to itself. */
function entryFor( name, instruments, like ) {
	var lead = like ? like.raw.match( /^\s*/ )[ 0 ] : '';
	var trail = like ? like.raw.match( /\s*$/ )[ 0 ] : '';
	return lead + name + ( instruments.length ? ': ' + instruments.join( ', ' ) : '' ) + trail;
}

/**
 * The page's acts, as the store reads them, and which of them a picker can be with.
 *
 * - places: every act, the blocks first (one per {{Ensemble}} block with anyone in it), then the section's own
 *   list and its sub-headings' lists.
 * - bands: the acts a picker can be with, in the store's order, one per title: the blocks that aren't the
 *   sit-ins'; the section's own list, on a page with no such block, unless it is empty and the band has a
 *   sub-heading of its own ("=== Test Band ==="); and the section's other sub-headings that aren't the sit-ins'.
 *   The first is the main act. A bill of two acts is two (Bayboro Brewing: BKH & JC, then Light the Wire).
 *
 * @param {string} text
 * @return {{lines: string[], section: Object|null, blocks: Object[], places: Object[], bands: Object[]}}
 */
function stageOf( text ) {
	var lines = text.split( /\r?\n/ );
	var section = readSection( lines );
	var blocks = readBlocks( text );
	// A line anywhere inside a claim is the claim's, as the store's verified_text() has it: a {{Bot_proposes}} over
	// several lines too, not only the line that opens it.
	var spans = waitingSpans( text );
	var ends = lineEnds( text );
	( section && spans.length ? section.acts : [] ).forEach( function ( sectionAct ) {
		sectionAct.items.forEach( function ( item ) {
			var from = item.line ? ends[ item.line - 1 ] + ( text.charAt( ends[ item.line - 1 ] ) === '\r' ? 2 : 1 ) : 0;
			if ( spans.some( function ( span ) {
				return from < span[ 1 ] && ends[ item.line ] > span[ 0 ];
			} ) ) {
				item.proposed = true;
				item.simple = false;
			}
		} );
	} );
	var places = [];
	blocks.forEach( function ( block, b ) {
		if ( block.members.length ) {
			places.push( { title: block.title, sitIn: isSitInAct( block.title ), block: b, proposed: block.proposed,
				members: block.members } );
		}
	} );
	( section ? section.acts : [] ).forEach( function ( sectionAct, s ) {
		places.push( { title: sectionAct.title, sitIn: s > 0 && isSitInAct( sectionAct.title ), block: -1,
			section: sectionAct, own: s === 0, members: sectionAct.items } );
	} );
	var inBlocks = places.filter( function ( place ) {
		return place.block >= 0 && !place.sitIn;
	} );
	var underHeadings = places.filter( function ( place ) {
		return place.section && !place.own && !place.sitIn && place.members.length;
	} );
	var own = places.filter( function ( place ) {
		return place.own;
	} )[ 0 ];
	var bands = inBlocks.concat( !inBlocks.length && own && ( own.members.length || !underHeadings.length ) ?
		[ own ] : [], underHeadings );
	return {
		lines: lines,
		section: section,
		blocks: blocks,
		places: places,
		bands: bands.filter( function ( band, i ) {
			return !bands.slice( 0, i ).some( function ( before ) {
				return sameTitle( before.title, band.title );
			} );
		} )
	};
}

/**
 * The acts a picker can be with on this page, by their titles, as stageOf() finds them.
 *
 * @param {string} text
 * @return {string[]} [''] for a page with one band, or none named yet
 */
function bandsOf( text ) {
	var titles = stageOf( String( text || '' ) ).bands.map( function ( band ) {
		return band.title;
	} );
	return titles.length ? titles : [ '' ];
}

/** Where each line of a text ends, as an offset: line i is lines[ i ] of text.split( /\r?\n/ ). */
function lineEnds( text ) {
	var ends = [], m;
	var breaks = /\r?\n/g;
	while ( ( m = breaks.exec( text ) ) ) {
		ends.push( m.index );
	}
	ends.push( text.length );
	return ends;
}

/**
 * A line to put something after that isn't inside a claim waiting on a person (a <proposed> block, a
 * {{Bot_proposes}} call): the claim's own last line, when it is. Inside one, a person's line would be taken for the
 * emergent's, and go if the claim were turned down.
 *
 * @param {string} text
 * @param {number} after A line's index
 * @return {number}
 */
function outsideClaims( text, after ) {
	var ends = lineEnds( text );
	var spans = waitingSpans( text );
	var moved = true;
	while ( moved ) {
		moved = false;
		for ( var s = 0; s < spans.length; s++ ) {
			if ( ends[ after ] > spans[ s ][ 0 ] && ends[ after ] < spans[ s ][ 1 ] ) {
				while ( after < ends.length - 1 && ends[ after ] < spans[ s ][ 1 ] ) {
					after++;
				}
				moved = true;
			}
		}
	}
	return after;
}

/** An offset that isn't inside a claim waiting on a person: the end of the claim, when it is. */
function offsetOutsideClaims( text, at ) {
	waitingSpans( text ).forEach( function ( span ) {
		if ( at > span[ 0 ] && at < span[ 1 ] ) {
			at = span[ 1 ];
		}
	} );
	return at;
}

/**
 * A block of its own for one picker, at an offset: {{Ensemble|Name: instruments|title=...}}, a line apiece.
 *
 * @return {{text: string, block: number}} block: which of readBlocks()'s it is
 */
function newBlock( text, at, blocks, entry, title, eol ) {
	var made = [ '{{Ensemble', '|' + entry ].concat( title ? [ '|title=' + title ] : [], [ '}}' ] ).join( eol );
	return {
		text: text.slice( 0, at ) + eol + eol + made + text.slice( at ),
		block: blocks.filter( function ( block ) {
			return block.start < at;
		} ).length
	};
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
 * Put one picker on a show page's stage, in their act. This is the whole of what the box writes.
 *
 * - Not there yet: at the end of their act. On a page with {{Ensemble}} blocks that is an entry in the act's
 *   block, and a sit-in with no sit-ins' block yet gets one, after the last block. On any other page it is a line
 *   in the "== Ensemble ==" section: a sit-in with no "Sit-ins" act yet gets one, at the end of the section, and a
 *   page with no section gets one, before its categories.
 * - Never inside a claim still waiting on a person (a <proposed> block, a {{Bot_proposes}} call): after it, so
 *   turning the claim down doesn't take the person's line with it. An act whose block is all claim gets a block of
 *   the same title beside it.
 * - Already in that act: the new instruments join theirs (a doubler, told one at a time). Nothing new: nothing
 *   changes.
 * - In another act, or on a line still waiting to be verified: nothing changes, and the outcome says why,
 *   because moving a picker or vouching for an emergent's line is a person's edit by hand, not a guess.
 *
 * @param {string} text The page's wikitext
 * @param {string} name As typed: what they play may be on it ("Allen Cooke: dobro")
 * @param {string[]} instruments
 * @param {boolean|string} act true: sitting in. Otherwise the act they're with, by its title as bandsOf() gives
 *   it; '' or false for the first. A title the page no longer has is the first act too.
 * @return {{text: string, outcome: string, act: string, sitIn: boolean, block: number, name: string,
 *   instruments: string[]}} outcome: 'added', 'joined' (instruments added to their line), 'already', 'elsewhere',
 *   'proposed', 'noname'. act: the title of the act it's about ('' for the section's own list); block: which of
 *   readBlocks()'s that act is, in what's returned, or -1 for the section; made: that block is new.
 */
function addToLineup( text, name, instruments, act ) {
	var typed = splitName( name );
	name = cleanName( typed.name );
	instruments = cleanInstruments( [].concat( instruments || [], typed.instruments ) );
	text = String( text );
	var sitIn = act === true || ( typeof act === 'string' && act.trim() !== '' && isSitInAct( act ) );
	var asked = !sitIn && typeof act === 'string' ? act.trim() : '';
	var result = function ( outcome, newText, where, plays ) {
		return { text: newText, outcome: outcome, act: where.title, sitIn: where.sitIn, block: where.block,
			made: !!where.made, name: name, instruments: plays || instruments };
	};
	if ( !name ) {
		return result( 'noname', text, { title: sitIn ? SIT_INS : asked, sitIn: sitIn, block: -1 } );
	}
	var eol = /\r\n/.test( text ) ? '\r\n' : '\n';
	var stage = stageOf( text );
	var lines = stage.lines, section = stage.section, blocks = stage.blocks, places = stage.places;
	// Of several places for one act, one that isn't all claim.
	var settled = function ( list ) {
		return list.filter( function ( place ) {
			return !place.proposed;
		} )[ 0 ] || list[ 0 ] || null;
	};
	// A band by its title, in the form the page has it in: a block, or the section.
	var byTitle = function ( title ) {
		var band = stage.bands.filter( function ( one ) {
			return sameTitle( one.title, title );
		} )[ 0 ];
		return band ? settled( places.filter( function ( place ) {
			return !place.sitIn && sameTitle( place.title, title ) && ( place.block >= 0 ) === ( band.block >= 0 );
		} ) ) : null;
	};
	var target = sitIn ? settled( places.filter( function ( place ) {
		return place.sitIn;
	} ) ) : ( asked && byTitle( asked ) ) || ( stage.bands.length ? byTitle( stage.bands[ 0 ].title ) : null );

	// Who is on the page already, in which act.
	for ( var p = 0; p < places.length; p++ ) {
		var place = places[ p ];
		for ( var i = 0; i < place.members.length; i++ ) {
			var item = place.members[ i ];
			if ( !sameName( item.name, name ) ) {
				continue;
			}
			if ( item.proposed ) {
				return result( 'proposed', text, place );
			}
			if ( sitIn ? !place.sitIn : place !== target && !( target && sameTitle( place.title, target.title ) &&
				place.block >= 0 && target.block >= 0 ) ) {
				return result( 'elsewhere', text, place );
			}
			var fresh = instruments.filter( function ( one ) {
				return !item.instruments.some( function ( had ) {
					return had.toLowerCase() === one.toLowerCase();
				} );
			} );
			// Nothing new, or a line with more on it than a name and its instruments: rewriting it could lose what's
			// there.
			if ( !fresh.length || !item.simple ) {
				return result( 'already', text, place, item.instruments );
			}
			var plays = item.instruments.concat( fresh );
			if ( place.block >= 0 ) {
				return result( 'joined', text.slice( 0, item.start ) +
					entryFor( item.raw.split( ':' )[ 0 ].trim(), plays, item ) + text.slice( item.end ), place, plays );
			}
			lines[ item.line ] = '* ' + item.link + ': ' + plays.join( ', ' );
			return result( 'joined', lines.join( eol ), place, plays );
		}
	}

	var made;
	if ( target && target.block >= 0 ) {
		if ( target.proposed ) {
			made = newBlock( text, offsetOutsideClaims( text, blocks[ target.block ].end ), blocks,
				entryFor( name, instruments ), target.title, eol );
			return result( 'added', made.text, { title: target.title, sitIn: target.sitIn, block: made.block, made: true } );
		}
		var last = target.members[ target.members.length - 1 ];
		return result( 'added', text.slice( 0, last.end ) + '|' + entryFor( name, instruments, last ) +
			text.slice( last.end ), target );
	}
	var line = lineFor( name, instruments );
	if ( target ) {
		var after = outsideClaims( text, target.members.length ?
			target.members[ target.members.length - 1 ].line : target.section.heading );
		lines.splice( after + 1, 0, line );
		return result( 'added', lines.join( eol ), target );
	}
	if ( sitIn && stage.bands.some( function ( band ) {
		return band.block >= 0;
	} ) ) {
		// A page in blocks, and nobody sitting in yet: a block of their own, after the last.
		made = newBlock( text, offsetOutsideClaims( text, blocks[ blocks.length - 1 ].end ), blocks,
			entryFor( name, instruments ), SIT_INS, eol );
		return result( 'added', made.text, { title: SIT_INS, sitIn: true, block: made.block, made: true } );
	}
	if ( section ) {
		// A sit-in, and no Sit-ins act yet: one, at the end of the section's own text.
		var end = outsideClaims( text, lastContentLine( lines, section.heading, section.end ) );
		lines.splice( end + 1, 0, '', '=== ' + SIT_INS + ' ===', line );
		return result( 'added', lines.join( eol ), { title: SIT_INS, sitIn: true, block: -1 } );
	}
	var at = newSectionAt( lines );
	var before = lines.slice( 0, at );
	var rest = lines.slice( at );
	while ( rest.length && !rest[ 0 ].trim() ) {
		rest.shift();
	}
	var added = before.length ? [ '', '== Ensemble ==' ] : [ '== Ensemble ==' ];
	if ( sitIn ) {
		added.push( '=== ' + SIT_INS + ' ===' );
	}
	added.push( line );
	if ( rest.length ) {
		added.push( '' );
	}
	return result( 'added', before.concat( added, rest ).join( eol ),
		{ title: sitIn ? SIT_INS : '', sitIn: sitIn, block: -1 } );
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
 * What somebody remembers of a night, as it goes into the page: their words, less what would break the page they go
 * into. A line written as a heading would end the section the next person's go in, so it is a bold line; a comment
 * opened and not closed would hide the rest of the page.
 *
 * @param {string} words
 * @return {string} '' when nothing is left
 */
function reflectionText( words ) {
	return String( words || '' ).replace( /\r\n?/g, '\n' ).replace( /<!--/g, '&lt;!--' ).split( '\n' ).map( function ( line ) {
		var heading = line.match( /^\s*(=+)\s*(.*?)\s*=+\s*$/ );
		return heading ? ( heading[ 2 ] ? "'''" + heading[ 2 ] + "'''" : '' ) : line.replace( /\s+$/, '' );
	} ).join( '\n' ).replace( /\n{3,}/g, '\n\n' ).trim();
}

/** Those words and who wrote them, on a line of its own: the wiki turns the tildes into their name and the time. */
function reflectionLines( words ) {
	return reflectionText( words ).split( '\n' ).concat( [ '', '\u2014 ~~~~' ] );
}

/**
 * Put what somebody remembers of a night on its page (Justin, #connectome, 23 Dec 2026: "There's no obvious way to
 * make a page for it and/or place to put reflections"): at the end of its "== Reflections ==" section, after whoever
 * wrote there before, or in a new one at the page's foot, before its categories. Never inside a claim waiting on a
 * person, for the reason addToLineup() gives.
 *
 * @param {string} text The page's wikitext
 * @param {string} words
 * @return {string} the page as it was, when there is nothing to put
 */
function addReflection( text, words ) {
	text = String( text || '' );
	if ( !reflectionText( words ) ) {
		return text;
	}
	var eol = /\r\n/.test( text ) ? '\r\n' : '\n';
	var lines = text.split( /\r?\n/ );
	var heading = -1, end = lines.length;
	for ( var i = 0; i < lines.length; i++ ) {
		var line = lines[ i ].trim();
		if ( heading === -1 ) {
			heading = REFLECTIONS_HEADING.test( line ) ? i : -1;
		} else if ( SECTION_END.test( line ) ) {
			end = i;
			break;
		}
	}
	var after = heading === -1 ? newSectionAt( lines ) - 1 : lastContentLine( lines, heading, end );
	var at = after < 0 ? 0 : outsideClaims( text, after ) + 1;
	var rest = lines.slice( at );
	while ( rest.length && !rest[ 0 ].trim() ) {
		rest.shift();
	}
	return lines.slice( 0, at ).concat( heading === -1 ? [ '', '== ' + REFLECTIONS + ' ==' ] : [ '' ], reflectionLines( words ),
		rest.length ? [ '' ] : [], rest ).join( eol ) + ( rest.length ? '' : eol );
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
 * @param {string} [show.tape] The night's tape on archive.org, by its item's name there. The bacon graph finds the
 *   page by this link (connectome.js, thereSay)
 * @param {boolean} [show.guessed] Only the day was known, the tape's, and the time is the form's own 8 PM
 * @param {string} [show.reflection] What the reporter remembers of it
 * @return {string}
 */
function showPage( show ) {
	var artists = paramValue( show.artists );
	var venue = paramValue( show.venue );
	var user = paramValue( show.user );
	var source = 'Reported by [[User:' + user + '|' + user + ']]' + ( show.room ? ', from the room' : '' ) +
		( show.guessed ? '; the day is the tape\'s, and the block is estimated for 8 PM that night' :
			show.estimated ? '; the block is estimated from the time given' : '' );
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
	if ( show.tape ) {
		out.push( '', 'There is a tape of it: [https://archive.org/details/' + show.tape + ' ' + show.tape + '].' );
	}
	var band = [], sitIns = [];
	( show.lineup || [] ).forEach( function ( who ) {
		var typed = splitName( who.name );
		var name = cleanName( typed.name );
		if ( name ) {
			( who.sitIn ? sitIns : band ).push( lineFor( name,
				cleanInstruments( [].concat( who.instruments || [], typed.instruments ) ) ) );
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
	if ( reflectionText( show.reflection ) ) {
		out = out.concat( [ '', '== ' + REFLECTIONS + ' ==' ], reflectionLines( show.reflection ) );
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
	splitName: splitName,
	cleanInstruments: cleanInstruments,
	sameName: sameName,
	sameTitle: sameTitle,
	nameKey: nameKey,
	knownNames: knownNames,
	spelledAs: spelledAs,
	namesLike: namesLike,
	lineFor: lineFor,
	readSection: readSection,
	readBlocks: readBlocks,
	stageOf: stageOf,
	bandsOf: bandsOf,
	addToLineup: addToLineup,
	showParams: showParams,
	showTitle: showTitle,
	blockAt: blockAt,
	longDate: longDate,
	REFLECTIONS: REFLECTIONS,
	addReflection: addReflection,
	showPage: showPage,
	pickerPage: pickerPage
};
