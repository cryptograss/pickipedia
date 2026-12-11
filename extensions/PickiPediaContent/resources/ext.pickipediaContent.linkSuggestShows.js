/**
 * Shows, offered by who played or where, as you type a [[link]] (Justin, #interfaces, 3 Dec 2026: "I'd like,
 * for example, to be able to autocomplete shows by typing either the band name or the venue").
 *
 * The editor's [[ menu is LinkSuggest's, which asks the wiki for titles that begin with what's typed. A show's
 * title is Show:<Band>-<block>, so "[[Station Inn" or "[[Billy Str" never finds one. This adds, under
 * LinkSuggest's own titles, the shows whose artist, venue or title has every word typed (each as the start of
 * a word, accents ignored), newest first: "Show:BillyStrings-24140272 · Billy Strings at The Station Inn".
 * Picked, it goes in as LinkSuggest's do: [[Show:BillyStrings-24140272]].
 *
 * What a show is comes from the pages themselves: Template:Show sets Artist, Venue and Blockheight, asked of
 * Semantic MediaWiki once per edit page. LinkSuggest is left as it is but for one method, wrapped on its
 * prototype, so it holds whether LinkSuggest made its menu before this ran or after. Our own first step:
 * whatever else should be found by more than its title's start goes here too.
 */
( function () {
	'use strict';

	var MAX_SHOWS = 6;
	var proto = $.mw && $.mw.linksuggest && $.mw.linksuggest.prototype;
	var shows = null;

	if ( !proto || proto.ppShows ) {
		return;
	}

	function words( text ) {
		return String( text || '' ).toLowerCase().normalize( 'NFD' ).replace( /[̀-ͯ]/g, '' )
			.split( /[^a-z0-9]+/ ).filter( Boolean );
	}

	function texts( values ) {
		return ( values || [] ).map( function ( v ) {
			return typeof v === 'object' && v !== null ? ( v.fulltext || '' ) : String( v );
		} ).filter( Boolean );
	}

	// Every show, once: [{ title, about, words, block }].
	function allShows() {
		if ( !shows ) {
			shows = new mw.Api().get( {
				action: 'ask',
				query: '[[Venue::+]]|?Artist|?Venue|?Blockheight|limit=500',
				formatversion: 2
			} ).then( function ( data ) {
				var results = ( data && data.query && data.query.results ) || {};
				return Object.keys( results ).filter( function ( title ) {
					return /^Show:/.test( title );
				} ).map( function ( title ) {
					var out = results[ title ].printouts || {},
						artists = texts( out.Artist ),
						venue = texts( out.Venue )[ 0 ] || '',
						block = parseInt( texts( out.Blockheight )[ 0 ], 10 ) || 0,
						about = artists.join( ', ' ) + ( venue ? ( artists.length ? ' at ' : '' ) + venue : '' );
					return {
						title: title,
						about: about,
						words: words( title.replace( /^Show:/, '' ).replace( /([a-z])([A-Z])/g, '$1 $2' ) + ' ' + about ),
						block: block
					};
				} );
			}, function () {
				shows = null; // asked again next time
				return [];
			} );
		}
		return shows;
	}

	// What's typed after an open [[ on this line, up to the caret: the link being written, or null.
	function linkBeingTyped( widget ) {
		var before = widget._getText().slice( 0, widget._getCaret() ),
			open = before.match( /\[\[([^[\]|#{}\n]*)$/ );
		if ( !open || open[ 1 ].charAt( 0 ) === ':' ) {
			return null;
		}
		return open[ 1 ].trim();
	}

	function matching( list, typed, already ) {
		var wanted = words( typed );
		if ( !wanted.length ) {
			return [];
		}
		return list.filter( function ( show ) {
			return !already[ '[[' + show.title + ']]' ] && wanted.every( function ( w ) {
				return show.words.some( function ( has ) {
					return has.indexOf( w ) === 0;
				} );
			} );
		} ).sort( function ( a, b ) {
			return b.block - a.block;
		} ).slice( 0, MAX_SHOWS ).map( function ( show ) {
			return { label: show.title + ( show.about ? ' · ' + show.about : '' ), value: '[[' + show.title + ']]' };
		} );
	}

	var titlesOnly = proto._responseWrapper;
	proto.ppShows = true;
	proto._responseWrapper = function ( thisArg, callback, format, stripPrefix ) {
		var typed = format === '[[$1]]' ? linkBeingTyped( thisArg ) : null;
		if ( !typed ) {
			return titlesOnly.call( this, thisArg, callback, format, stripPrefix );
		}
		return titlesOnly.call( this, thisArg, function ( items ) {
			allShows().then( function ( list ) {
				var already = {};
				items.forEach( function ( item ) {
					already[ item.value ] = true;
				} );
				callback( items.concat( matching( list, typed, already ) ) );
			}, function () {
				callback( items );
			} );
		}, format, stripPrefix );
	};
}() );
