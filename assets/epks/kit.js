/* A press kit's loader (kit.html): the wiki page User:<who>/EPKs/<which>, read once, then its style.

   The page, parsed by the wiki, is the kit's words; its <epk> block (PickiPediaContent's src/Epk.php) comes
   back as a box carrying the settings as JSON in data-epk. What's handed to the style, as window.EPK:

     page      the page's title, and edit, a link to edit it
     settings  the <epk> block's settings
     intro     what's above the first heading, as nodes
     sections  [ { heading, id, nodes } ], one a == heading ==, in the page's order

   and then styles/<style>/epk.css and epk.js are loaded, and the style does the rest. */
( function () {
	'use strict';

	const parts = location.pathname.split( '/' ).filter( Boolean );   // [ 'epks', who, which ]
	const who = decodeURIComponent( parts[ 1 ] || '' ).replace( /_/g, ' ' );
	const which = decodeURIComponent( parts[ 2 ] || '' ).replace( /_/g, ' ' );
	const title = 'User:' + who + '/EPKs/' + which;

	function trouble( words ) {
		const p = document.createElement( 'p' );
		p.className = 'kit-trouble';
		p.append( words + ' ' );
		const a = document.createElement( 'a' );
		a.href = '/wiki/' + encodeURIComponent( title.replace( / /g, '_' ) ).replace( /%2F/g, '/' ).replace( /%3A/g, ':' );
		a.textContent = title;
		p.append( a );
		document.body.append( p );
	}

	function load( tag, props ) {
		return new Promise( ( resolve, reject ) => {
			const node = Object.assign( document.createElement( tag ), props );
			node.onload = resolve;
			node.onerror = reject;
			document.head.append( node );
		} );
	}

	/** The parsed page, cut at its == headings ==. */
	function cut( html ) {
		const box = document.createElement( 'div' );
		box.innerHTML = html;
		const root = box.querySelector( '.mw-parser-output' ) || box;
		const intro = [];
		const sections = [];
		let into = intro;
		Array.from( root.childNodes ).forEach( ( node ) => {
			if ( node.nodeType === Node.COMMENT_NODE ) {
				return;
			}
			const h2 = node.nodeType === Node.ELEMENT_NODE && ( node.matches( 'h2' ) ? node : node.matches( '.mw-heading2' ) ? node.querySelector( 'h2' ) : null );
			if ( h2 ) {
				const heading = h2.textContent.trim();
				into = [];
				const named = h2.id || ( h2.querySelector( '[id]' ) || {} ).id;
				sections.push( { heading, id: named || heading.toLowerCase().replace( /[^a-z0-9]+/g, '-' ), nodes: into } );
				return;
			}
			into.push( node );
		} );
		const trim = ( list ) => {
			while ( list.length && list[ 0 ].nodeType === Node.TEXT_NODE && ! list[ 0 ].textContent.trim() ) {
				list.shift();
			}
		};
		trim( intro );
		sections.forEach( ( s ) => trim( s.nodes ) );
		return { intro, sections };
	}

	async function go() {
		if ( ! who || ! which ) {
			trouble( 'A press kit is at /epks/<who>/<which>, from the wiki page' );
			return;
		}
		const ask = new URLSearchParams( { action: 'parse', page: title, prop: 'text|revid', disableeditsection: '1',
			disabletoc: '1', redirects: '1', format: 'json', formatversion: '2' } );
		let reply;
		try {
			reply = await ( await fetch( '/api.php?' + ask ) ).json();
		} catch ( e ) {
			trouble( 'The wiki didn\'t answer just now. The kit is the page' );
			return;
		}
		if ( ! reply.parse ) {
			trouble( 'There\'s no press kit here yet. Write one at' );
			return;
		}
		const holder = document.createElement( 'div' );
		holder.innerHTML = reply.parse.text;
		const box = holder.querySelector( '.pp-epk-settings[data-epk]' );
		let settings = {};
		try {
			settings = box ? JSON.parse( box.dataset.epk ) : {};
		} catch ( e ) {}
		if ( box ) {
			box.remove();
		}
		const style = /^[a-z0-9-]+$/.test( settings.style || '' ) ? settings.style : '2027-tour';
		const { intro, sections } = cut( holder.innerHTML );
		window.EPK = {
			page: { title, who, which, revid: reply.parse.revid, edit: '/index.php?title=' + encodeURIComponent( title ) + '&action=edit',
				view: '/wiki/' + encodeURIComponent( title.replace( / /g, '_' ) ).replace( /%2F/g, '/' ).replace( /%3A/g, ':' ) },
			settings, intro, sections,
		};
		const at = '/assets/epks/styles/' + style + '/';
		try {
			await load( 'link', { rel: 'stylesheet', href: at + 'epk.css' } );
			document.body.classList.remove( 'kit-waiting' );
			await load( 'script', { src: at + 'epk.js' } );
		} catch ( e ) {
			trouble( 'There\'s no style called "' + style + '". Pick another at' );
		}
	}
	go();
}() );
