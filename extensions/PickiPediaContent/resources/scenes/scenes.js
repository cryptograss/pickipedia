/**
 * The scene nearest you, at the top of the Main Page ({{#invoke:Scene|nearest}}, lua/pickipedia/scene.lua).
 *
 * The page arrives with every scene in it. This picks the one to show: the one picked last time, or else the
 * nearest by the time zone. "near me" asks the browser where it is, which asks the reader; nothing asks
 * unless it is pressed. A browser that was told yes for good is asked again on the next visit, without a
 * word, so the scene follows a reader who travels. The place itself is not kept and is sent nowhere: what
 * is kept, in this browser, is the scene's name and whether it was picked by name or by place.
 */
const nearest = require( './nearest.js' );
const KEY = 'pp-scene';
const MOST = 4; // names in the row; the rest are behind "Scenes"

function kept() {
	try {
		return JSON.parse( localStorage.getItem( KEY ) ) || {};
	} catch ( e ) {
		return {};
	}
}

function keep( choice ) {
	try {
		localStorage.setItem( KEY, JSON.stringify( choice ) );
	} catch ( e ) {
		// No storage: it is picked again next time.
	}
}

function start( box ) {
	const panels = Array.from( box.querySelectorAll( '.pp-scene-near-one' ) );
	const bar = box.querySelector( '.pp-scene-near-bar' );
	if ( !panels.length || !bar || box.classList.contains( 'pp-scene-near--set' ) ) {
		return;
	}
	const scenes = panels.map( ( panel ) => ( {
		name: panel.dataset.scene, lat: Number( panel.dataset.lat ), lon: Number( panel.dataset.lon )
	} ) );

	const how = document.createElement( 'span' );
	how.className = 'pp-scene-near-how';
	how.setAttribute( 'role', 'status' );
	bar.appendChild( how );
	const say = ( text, title ) => {
		how.textContent = text;
		how.title = title || '';
	};

	const show = ( name ) => {
		panels.forEach( ( panel ) => {
			panel.classList.toggle( 'pp-scene-near-one--on', panel.dataset.scene === name );
		} );
		bar.querySelectorAll( 'button[data-scene]' ).forEach( ( button ) => {
			button.setAttribute( 'aria-pressed', String( button.dataset.scene === name ) );
		} );
	};

	const pick = ( label, act ) => {
		const button = document.createElement( 'button' );
		button.type = 'button';
		button.className = 'pp-scene-near-pick';
		button.textContent = label;
		button.addEventListener( 'click', act );
		bar.appendChild( button );
		return button;
	};

	const locate = ( quietly ) => {
		if ( !quietly ) {
			say( mw.msg( 'pickipediacontent-scenes-looking' ) );
		}
		navigator.geolocation.getCurrentPosition( ( position ) => {
			const first = nearest.byDistance( scenes, {
				lat: position.coords.latitude, lon: position.coords.longitude
			} )[ 0 ];
			// Picked by name while the browser was looking: that stands.
			if ( quietly && kept().by === 'name' ) {
				return;
			}
			keep( { by: 'place', name: first.name } );
			show( first.name );
			say( mw.msg( 'pickipediacontent-scenes-miles', Math.round( first.miles ).toLocaleString() ) );
		}, () => {
			if ( !quietly ) {
				say( mw.msg( 'pickipediacontent-scenes-no-place' ) );
			}
		}, { enableHighAccuracy: false, timeout: 15000, maximumAge: 3600000 } );
	};

	const guess = nearest.byDistance( scenes, nearest.placeOfClock( new Date().getFullYear() ) );
	const choice = kept();
	const known = scenes.some( ( scene ) => scene.name === choice.name );
	const row = guess.slice( 0, MOST );
	if ( known && !row.some( ( scene ) => scene.name === choice.name ) ) {
		row[ row.length - 1 ] = scenes.find( ( scene ) => scene.name === choice.name );
	}
	row.forEach( ( scene ) => {
		pick( scene.name, () => {
			keep( { by: 'name', name: scene.name } );
			show( scene.name );
			say( '' );
		} ).dataset.scene = scene.name;
	} );
	if ( navigator.geolocation && window.isSecureContext ) {
		pick( '⌖ ' + mw.msg( 'pickipediacontent-scenes-near' ), () => locate( false ) )
			.title = mw.msg( 'pickipediacontent-scenes-near-title' );
		if ( !( known && choice.by === 'name' ) && navigator.permissions && navigator.permissions.query ) {
			navigator.permissions.query( { name: 'geolocation' } ).then( ( permission ) => {
				if ( permission.state === 'granted' ) {
					locate( true );
				}
			}, () => {} );
		}
	}

	show( known ? choice.name : guess[ 0 ].name );
	if ( !known ) {
		say( mw.msg( 'pickipediacontent-scenes-clock' ), mw.msg( 'pickipediacontent-scenes-clock-title' ) );
	}
	box.classList.add( 'pp-scene-near--set' );
}

mw.hook( 'wikipage.content' ).add( ( $content ) => {
	$content.find( '.pp-scene-near' ).each( ( i, box ) => start( box ) );
} );
