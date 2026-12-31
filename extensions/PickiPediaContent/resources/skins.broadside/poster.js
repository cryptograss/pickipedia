/**
 * A poster's two buttons (src/Posts/Post.php poster(), poster.css).
 *
 *   - its words, copied as they were written;
 *   - its pictures: one for each paragraph, 1080 by 1350, the tallest post
 *     Instagram shows, to be swiped through. Drawn here, in the reader's own
 *     browser, from the words on the page. A phone hands them straight to
 *     its share sheet, and so to Instagram; elsewhere they are saved.
 *
 * Justin, #interfaces, 28 Dec 2026.
 */
( function () {
	'use strict';

	var poster = document.querySelector( '.bs-poster' );
	if ( !poster ) {
		return;
	}
	var copyButton = poster.querySelector( '.bs-poster-copy' );
	var slidesButton = poster.querySelector( '.bs-poster-slides' );

	var msg = function ( key, n ) {
		return mw.message( 'pickipediacontent-posts-' + key, n ).text();
	};

	/** The post's paragraphs, as written: the page's own dash-holding spaces are spaces again. */
	var paragraphs = function () {
		return Array.from( poster.querySelectorAll( '.bs-band' ), function ( p ) {
			return p.textContent.replace( /\s+/g, ' ' ).trim();
		} );
	};

	// ---- The words ----

	/** A button says what came of pressing it, then says what it's for again. */
	var says = function ( button, words ) {
		var was = button.dataset.was || ( button.dataset.was = button.textContent );
		button.textContent = words;
		clearTimeout( Number( button.dataset.timer ) );
		button.dataset.timer = setTimeout( function () { button.textContent = was; }, 2500 );
	};

	copyButton.addEventListener( 'click', function () {
		Promise.resolve().then( function () {
			return navigator.clipboard.writeText( paragraphs().join( '\n\n' ) );
		} ).then( function () {
			says( copyButton, msg( 'copied' ) );
		}, function () {
			says( copyButton, msg( 'copy-failed' ) );
		} );
	} );

	// ---- The pictures ----

	var W = 1080, H = 1350, X = 58, TOP = 54, FOOT = 126;
	var BIGGEST = 130, SMALLEST = 20, LINE = 1.1;
	// poster.css's bands, by day: a picture has no night.
	var BANDS = [ [ '#9a3b1b', '#ffeccb' ], [ '#f1bf4b', '#2b1a10' ], [ '#1f4a3d', '#f6ead0' ] ];
	var FACE = '"Caprasimo", "Cooper Black", Georgia, serif';
	var SITE = new URL( document.baseURI ).hostname;  // not location's: a preview's frame has none
	var SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

	/** What a line can be broken between: words, and the parts of one like "ideas/sounds"; `gap` before it or not. */
	var pieces = function ( text ) {
		var out = [];
		text.replace( / - /g, '\u00a0- ' ).split( ' ' ).forEach( function ( word ) {
			( word.match( /[^/]*\/+|[^/]+/g ) || [] ).forEach( function ( part, i ) {
				out.push( { text: part, gap: i === 0 } );
			} );
		} );
		return out;
	};

	/** The lines a text takes in `width`, or null if a piece of it is wider than that. */
	var linesIn = function ( ctx, parts, width ) {
		var lines = [], line = '';
		for ( var i = 0; i < parts.length; i++ ) {
			var longer = line === '' ? parts[ i ].text : line + ( parts[ i ].gap ? ' ' : '' ) + parts[ i ].text;
			if ( ctx.measureText( longer ).width <= width ) {
				line = longer;
				continue;
			}
			if ( line === '' || ctx.measureText( parts[ i ].text ).width > width ) {
				return null;
			}
			lines.push( line );
			line = parts[ i ].text;
		}
		return lines.concat( line );
	};

	/**
	 * The same text in the same number of lines, broken where they come out nearest one length, so no line is
	 * left with a word to itself: of every way to break it, the one with the least left over, squared.
	 */
	var evened = function ( ctx, parts, width, count ) {
		// best[ k ][ j ]: the first j pieces in k lines, as [ what's left over, where the last line begins ].
		var best = [ [ [ 0, 0 ] ] ];
		for ( var k = 1; k <= count; k++ ) {
			best[ k ] = [];
			for ( var i = 0; i < parts.length; i++ ) {
				if ( !best[ k - 1 ][ i ] ) {
					continue;
				}
				var line = '';
				for ( var j = i; j < parts.length; j++ ) {
					line += ( j > i && parts[ j ].gap ? ' ' : '' ) + parts[ j ].text;
					var over = width - ctx.measureText( line ).width;
					if ( over < 0 ) {
						break;
					}
					var cost = best[ k - 1 ][ i ][ 0 ] + over * over;
					if ( !best[ k ][ j + 1 ] || cost < best[ k ][ j + 1 ][ 0 ] ) {
						best[ k ][ j + 1 ] = [ cost, i, line ];
					}
				}
			}
		}
		var lines = [];
		for ( var at = parts.length, n = count; n > 0; n-- ) {
			if ( !best[ n ][ at ] ) {
				return null;
			}
			lines.unshift( best[ n ][ at ][ 2 ] );
			at = best[ n ][ at ][ 1 ];
		}
		return lines;
	};

	/** Whether a word stands alone on the first line or the last. */
	var alone = function ( lines ) {
		return lines.length > 1 && [ lines[ 0 ], lines[ lines.length - 1 ] ].some( function ( line ) {
			return line.indexOf( ' ' ) < 0;
		} );
	};

	/**
	 * The largest type a paragraph fits a picture in, and its lines; or a little smaller, down to seven eighths
	 * of that, where it keeps a word from standing alone at the start or the end.
	 */
	var set = function ( ctx, text ) {
		var parts = pieces( text ), width = W - 2 * X, height = H - FOOT - 2 * TOP, largest = null;
		for ( var size = BIGGEST; size >= SMALLEST; size -= 2 ) {
			if ( largest && size < largest.size * 0.875 ) {
				break;
			}
			ctx.font = size + 'px ' + FACE;
			var lines = linesIn( ctx, parts, width );
			if ( !lines && size === SMALLEST ) {
				// One unbroken word as long as an address: cut wherever it has to be.
				parts = Array.from( text, function ( c ) { return { text: c, gap: false }; } );
				lines = linesIn( ctx, parts, width );
			}
			if ( !lines || ( lines.length * size * LINE > height && size > SMALLEST ) ) {
				continue;
			}
			var found = { size: size, lines: evened( ctx, parts, width, lines.length ) || lines };
			if ( !alone( found.lines ) ) {
				return found;
			}
			largest = largest || found;
		}
		return largest;
	};

	/** The writer's face, if it can be drawn: one from another site can't be read back out of a canvas. */
	var face = function () {
		var img = poster.querySelector( '.bs-face img' );
		if ( !img ) {
			return Promise.resolve( null );
		}
		var own = new Image();
		own.crossOrigin = 'anonymous';
		own.src = img.currentSrc || img.src;
		return own.decode().then( function () { return own; }, function () { return null; } );
	};

	var draw = function ( text, i, count, img ) {
		var canvas = document.createElement( 'canvas' );
		canvas.width = W;
		canvas.height = H;
		var ctx = canvas.getContext( '2d' );
		var band = BANDS[ i % BANDS.length ];
		ctx.fillStyle = band[ 0 ];
		ctx.fillRect( 0, 0, W, H - FOOT );
		ctx.fillStyle = '#2b1a10';
		ctx.fillRect( 0, H - FOOT, W, FOOT );

		var type = set( ctx, text );
		var step = type.size * LINE;
		ctx.font = type.size + 'px ' + FACE;
		ctx.fillStyle = band[ 1 ];
		ctx.textBaseline = 'middle';
		var y = ( H - FOOT - step * type.lines.length ) / 2 + step / 2;
		type.lines.forEach( function ( line, n ) {
			ctx.fillText( line, X, y + n * step );
		} );

		// Who said it, and that there is more.
		var mid = H - FOOT / 2, x = X;
		if ( img ) {
			var side = Math.min( img.naturalWidth, img.naturalHeight );
			ctx.save();
			ctx.beginPath();
			ctx.arc( X + 36, mid, 36, 0, 2 * Math.PI );
			ctx.clip();
			// As .bs-face has it: the middle across, and nearer the top than the foot.
			ctx.drawImage( img, ( img.naturalWidth - side ) / 2, ( img.naturalHeight - side ) * 0.22, side, side, X, mid - 36, 72, 72 );
			ctx.restore();
			x += 92;
		}
		ctx.fillStyle = '#f6ead0';
		var place = '';
		if ( count > 1 ) {
			place = position( i + 1, count ) + ( i + 1 < count ? ' →' : '' );
			ctx.font = '400 34px ' + SANS;
			ctx.textAlign = 'right';
			ctx.fillText( place, W - X, mid );
			ctx.textAlign = 'left';
		}
		var room = W - X - ( place ? ctx.measureText( place ).width + 30 : 0 );
		var name = poster.querySelector( '.bs-author' ).textContent.trim();
		ctx.font = '600 34px ' + SANS;
		var wide = ctx.measureText( name ).width;
		ctx.fillText( name, x, mid, room - x );
		ctx.font = '400 34px ' + SANS;
		if ( x + wide + 20 + ctx.measureText( SITE ).width <= room ) {
			ctx.fillStyle = '#cdbda2';
			ctx.fillText( SITE, x + wide + 20, mid );
		}
		return new Promise( function ( done, failed ) {
			canvas.toBlob( function ( blob ) {
				if ( blob ) {
					done( blob );
				} else {
					failed( new Error( 'no picture' ) );
				}
			}, 'image/png' );
		} );
	};
	var position = function ( i, count ) {
		return mw.message( 'pickipediacontent-posts-position', i, count ).text();
	};

	/** The post's pictures, as files named for it. */
	var files = function () {
		var texts = paragraphs();
		var title = document.getElementById( 'firstHeading' ).textContent;
		var name = title.normalize( 'NFKD' ).replace( /[^\p{L}\p{N}]+/gu, '-' ).replace( /^-|-$/g, '' ).toLowerCase().slice( 0, 60 ) || 'poster';
		return Promise.all( [ document.fonts.load( '100px "Caprasimo"', texts.join( ' ' ) ).catch( function () {} ), face() ] )
			.then( function ( got ) {
				return Promise.all( texts.map( function ( text, i ) {
					return draw( text, i, texts.length, got[ 1 ] );
				} ) );
			} )
			.then( function ( blobs ) {
				return blobs.map( function ( blob, i ) {
					return new File( [ blob ], name + ( blobs.length > 1 ? '-' + ( i + 1 ) : '' ) + '.png', { type: 'image/png' } );
				} );
			} );
	};

	var el = function ( tag, cls, text ) {
		var node = document.createElement( tag );
		node.className = cls;
		if ( text ) {
			node.textContent = text;
		}
		return node;
	};
	var button = function ( cls, text, does ) {
		var b = el( 'button', 'bs-btn' + cls, text );
		b.type = 'button';
		b.addEventListener( 'click', does );
		return b;
	};

	/** The pictures, to look at first. Made before they're asked for, so a share is the press itself, as browsers require. */
	var show = function ( made ) {
		var box = el( 'dialog', 'bs-slides' );
		var heading = el( 'h2', '', msg( 'slides-title', made.length ) );
		heading.id = 'bs-slides-h';
		box.setAttribute( 'aria-labelledby', heading.id );
		var row = el( 'ul', 'bs-slides-row' );
		var texts = paragraphs();
		var urls = made.map( function ( file, i ) {
			var url = URL.createObjectURL( file );
			var item = el( 'li', '' );
			var img = el( 'img', '' );
			img.width = W;
			img.height = H;
			img.alt = texts[ i ];
			img.src = url;
			item.appendChild( img );
			if ( made.length > 1 ) {
				var save = el( 'a', '', msg( 'slides-save-one' ) );
				save.href = url;
				save.download = file.name;
				item.appendChild( save );
			}
			row.appendChild( item );
			return url;
		} );
		var saveAll = function () {
			// One after another: a browser given several at once keeps the last of them.
			urls.forEach( function ( url, i ) {
				setTimeout( function () {
					var a = el( 'a', '' );
					a.href = url;
					a.download = made[ i ].name;
					a.click();
				}, i * 300 );
			} );
		};
		var acts = el( 'div', 'bs-slides-do' );
		var canShare = !!navigator.canShare && navigator.canShare( { files: made } );
		acts.appendChild( button( '', msg( 'slides-close' ), function () { box.close(); } ) );
		acts.appendChild( button( canShare ? '' : ' is-first', msg( 'slides-save', made.length ), saveAll ) );
		if ( canShare ) {
			acts.appendChild( button( ' is-first', msg( 'slides-share' ), function () {
				navigator.share( { files: made } ).catch( function ( e ) {
					if ( e.name !== 'AbortError' ) {
						saveAll();
					}
				} );
			} ) );
		}
		box.append( heading, row, acts );
		box.addEventListener( 'click', function ( e ) {
			if ( e.target === box ) {
				box.close();
			}
		} );
		box.addEventListener( 'close', function () {
			box.remove();
			// A download still being written keeps its address a while.
			setTimeout( function () { urls.forEach( function ( url ) { URL.revokeObjectURL( url ); } ); }, 60000 );
		} );
		document.body.appendChild( box );
		box.showModal();
	};

	slidesButton.addEventListener( 'click', function () {
		slidesButton.disabled = true;
		files().then( show ).catch( function () {
			says( slidesButton, msg( 'slides-failed' ) );
		} ).then( function () {
			slidesButton.disabled = false;
		} );
	} );
}() );
