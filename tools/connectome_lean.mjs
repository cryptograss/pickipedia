/*
 * A script of the bacon graphs' as it is served: its comments and its indents left out, and nothing else.
 *
 *     node tools/connectome_lean.mjs <folder of the build> <script.js> [<script.js> ...]
 *
 * Justin, #connectome, 2 Jan 2027, 01:38Z: "load times are getting long". Half of what the two scripts weigh on the wire
 * was the notes in them (376 KB as served, 194 KB without). The notes stay in the repository, where they are read.
 *
 * Every line keeps its number, so an error in somebody's console says the line it is at here too. The file keeps its
 * source's date, so that one which hasn't changed is the same file to a browser that has it (.htaccess). A script this
 * can't read to its end is left as it was, and says so: bigger, and right.
 */
import { readFileSync, writeFileSync, statSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** Words after which a slash begins a regular expression, where after any other word it divides. */
const BEFORE_A_REGEX = new Set( [ 'return', 'typeof', 'case', 'in', 'of', 'do', 'else', 'void', 'delete', 'throw', 'new', 'instanceof', 'await', 'yield' ] );

/**
 * A script without its comments, its indents and the spaces that end its lines. What is in a string, a template or a
 * regular expression is passed over whole. Throws on a script it loses its place in.
 *
 * @param {string} src
 * @return {string}
 */
export function lean( src ) {
	let out = '', line = '', i = 0, last = '';                     // last: the word or the sign before this, for telling a regex from a division
	const depth = [];                                                // the braces open inside each template's ${ }
	const lost = ( what ) => {
		throw new Error( what + ' at line ' + ( src.slice( 0, i ).match( /\n/g ) || [] ).length );
	};
	const quoted = ( q ) => {
		let j = i + 1;
		while ( src[ j ] !== q ) {
			if ( j >= src.length || src[ j ] === '\n' ) {
				lost( 'a string that does not end' );
			}
			j += src[ j ] === '\\' ? 2 : 1;
		}
		return j + 1;
	};
	const template = ( j ) => {                                    // from inside a template to its end, or to the ${ that leaves it
		for ( ; j < src.length; j++ ) {
			if ( src[ j ] === '\\' ) {
				j++;
			} else if ( src[ j ] === '`' ) {
				return j + 1;
			} else if ( src[ j ] === '$' && src[ j + 1 ] === '{' ) {
				depth.push( 0 );
				return j + 2;
			}
		}
		return lost( 'a template that does not end' );
	};
	const regex = () => {
		let j = i + 1, set = false;
		for ( ; set || src[ j ] !== '/'; j++ ) {
			if ( j >= src.length || src[ j ] === '\n' ) {
				lost( 'a regular expression that does not end' );
			}
			if ( src[ j ] === '\\' ) {
				j++;
			} else if ( src[ j ] === '[' ) {
				set = true;
			} else if ( src[ j ] === ']' ) {
				set = false;
			}
		}
		return j + 1;
	};
	const whole = ( to, as ) => {
		line += src.slice( i, to );
		i = to;
		last = as;
	};
	const part = ( to ) => whole( to, src.slice( to - 2, to ) === '${' ? '{' : 'a' );
	while ( i < src.length ) {
		const c = src[ i ], two = src.slice( i, i + 2 );
		if ( two === '//' ) {
			while ( i < src.length && src[ i ] !== '\n' ) {
				i++;
			}
		} else if ( two === '/*' ) {
			const end = src.indexOf( '*/', i + 2 );
			if ( end < 0 ) {
				lost( 'a comment that does not end' );
			}
			const lines = src.slice( i, end ).split( '\n' ).length - 1;
			if ( lines ) {
				out += line.trimEnd() + '\n'.repeat( lines );
				line = '';
			} else {
				line += ' ';
			}
			i = end + 2;
		} else if ( c === '\n' ) {
			out += line.trimEnd() + '\n';
			line = '';
			i++;
		} else if ( c === ' ' || c === '\t' || c === '\r' ) {
			line += line ? c : '';
			i++;
		} else if ( c === '"' || c === "'" ) {
			whole( quoted( c ), 'a' );
		} else if ( c === '`' ) {
			part( template( i + 1 ) );
		} else if ( c === '}' && depth.length && depth[ depth.length - 1 ] === 0 ) {
			depth.pop();
			part( template( i + 1 ) );
		} else if ( c === '/' && ( BEFORE_A_REGEX.has( last ) || ! /[\w$)\]}]$/.test( last ) ) ) {
			whole( regex(), 'a' );
		} else if ( /[\w$\u0080-\uffff]/.test( c ) ) {
			let j = i;
			while ( j < src.length && /[\w$\u0080-\uffff]/.test( src[ j ] ) ) {
				j++;
			}
			whole( j, last === '.' ? 'a' : src.slice( i, j ) );             // in p.of / 2, `of` is a name
		} else {
			if ( depth.length && ( c === '{' || c === '}' ) ) {
				depth[ depth.length - 1 ] += c === '{' ? 1 : -1;
			}
			whole( i + 1, c );
		}
	}
	if ( depth.length ) {
		lost( 'a template left open' );
	}
	return out + line.trimEnd();
}

/** One served script made lean, in its place, with its source's date. Says what it came to. */
export function leanFile( path ) {
	const src = readFileSync( path, 'utf8' ), was = statSync( path );
	try {
		const thin = lean( src );
		if ( lean( thin ) !== thin || thin.split( '\n' ).length !== src.split( '\n' ).length ) {
			throw new Error( 'it does not come out the same twice' );
		}
		execFileSync( process.execPath, [ '--input-type=module', '--check' ], { input: thin, stdio: [ 'pipe', 'ignore', 'pipe' ] } );
		writeFileSync( path, thin );
		utimesSync( path, was.atime, was.mtime );
		return `${ path }: ${ src.length } letters, ${ thin.length } served`;
	} catch ( e ) {
		return `${ path }: served as it is written (${ e.message.split( '\n' )[ 0 ] })`;
	}
}

if ( process.argv[ 1 ] && import.meta.url === pathToFileURL( process.argv[ 1 ] ).href ) {
	const [ , , folder, ...names ] = process.argv;
	names.forEach( ( name ) => console.log( leanFile( join( folder, name ) ) ) );
}
