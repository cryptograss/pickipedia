/**
 * The scene nearest you, at the top of the Main Page ({{#invoke:Scene|nearest}}, lua/pickipedia/scene.lua).
 *
 * The page arrives with every scene in it. This picks the one to show: the one picked last time, or else the
 * nearest by the town the reader's connection comes out in, which the wiki's own server looks up from the
 * address it was asked from and writes nowhere (/where: maybelle-config, roles/ip-places); until that answers,
 * and where it can't, the nearest by the time zone. "near me" asks the browser where it is, which asks the reader; nothing asks
 * unless it is pressed. A browser that was told yes for good is asked again on the next visit, without a
 * word, so the scene follows a reader who travels. What the browser says is not kept and is sent nowhere: what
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

	const clock = nearest.placeOfClock( new Date().getFullYear() );
	let choice = kept();
	let known = scenes.some( ( scene ) => scene.name === choice.name );
	// Goes up when the reader presses something or the browser says where it is: an answer to what was asked
	// before that comes too late, and is dropped.
	let turn = 0;

	// The names to pick from: the nearest few, and the one kept.
	const names = document.createElement( 'span' );
	names.className = 'pp-scene-near-names';
	bar.appendChild( names );
	const row = ( near ) => {
		const few = near.slice( 0, MOST );
		if ( known && !few.some( ( scene ) => scene.name === choice.name ) ) {
			few[ few.length - 1 ] = scenes.find( ( scene ) => scene.name === choice.name );
		}
		names.textContent = '';
		few.forEach( ( scene ) => {
			const button = pick( scene.name, () => {
				turn++;
				keep( { by: 'name', name: scene.name } );
				show( scene.name );
				say( '' );
			} );
			button.dataset.scene = scene.name;
			names.appendChild( button );
		} );
	};

	// The scene nearest the town the connection comes out in, after `first`, words of what came before.
	// Where there's no telling, what is showing stands, and so does what was said.
	const byConnection = ( first ) => {
		const asked = turn;
		fetch( '/where', { credentials: 'omit' } )
			.then( ( answer ) => answer.ok ? answer.json() : {} )
			.then( ( said ) => {
				const place = nearest.placeOfConnection( said, clock );
				if ( !place || turn !== asked ) {
					return;
				}
				// Only a press of "near me" gets here with a scene kept: nearest is what was asked for, so it goes.
				if ( known ) {
					keep( {} );
					choice = {};
					known = false;
				}
				const near = nearest.byDistance( scenes, place );
				row( near );
				show( near[ 0 ].name );
				say( first + mw.msg( 'pickipediacontent-scenes-connection', place.place ) + ' · ',
					mw.msg( 'pickipediacontent-scenes-connection-title' ) );
				// Their license asks for the link wherever what they say is shown.
				const credit = document.createElement( 'a' );
				credit.href = 'https://db-ip.com';
				credit.textContent = 'DB-IP';
				credit.title = 'IP Geolocation by DB-IP';
				how.appendChild( credit );
			} )
			.catch( () => {} );
	};

	const locate = ( quietly ) => {
		if ( !quietly ) {
			turn++;
			say( mw.msg( 'pickipediacontent-scenes-looking' ) );
		}
		const asked = turn;
		navigator.geolocation.getCurrentPosition( ( position ) => {
			// Something was pressed while the browser was looking: that stands.
			if ( turn !== asked ) {
				return;
			}
			turn++;
			const first = nearest.byDistance( scenes, {
				lat: position.coords.latitude, lon: position.coords.longitude
			} )[ 0 ];
			keep( { by: 'place', name: first.name } );
			show( first.name );
			say( mw.msg( 'pickipediacontent-scenes-miles', Math.round( first.miles ).toLocaleString() ) );
		}, ( why ) => {
			if ( quietly || turn !== asked ) {
				return;
			}
			// Refused (1), or no way to know (2, 3: a desktop browser with no location service of its own).
			const no = why.code === 1 ? mw.msg( 'pickipediacontent-scenes-refused' ) :
				mw.msg( 'pickipediacontent-scenes-no-place' );
			say( no );
			byConnection( no + ' · ' );
		}, { enableHighAccuracy: false, timeout: 15000, maximumAge: 3600000 } );
	};

	const guess = nearest.byDistance( scenes, clock );
	row( guess );
	if ( navigator.geolocation && window.isSecureContext ) {
		pick( '⌖ ' + mw.msg( 'pickipediacontent-scenes-near' ), () => locate( false ) )
			.title = mw.msg( 'pickipediacontent-scenes-near-title' );
		if ( !( known && choice.by === 'name' ) && navigator.permissions && navigator.permissions.query ) {
			navigator.permissions.query( { name: 'geolocation' } ).then( ( permission ) => {
				if ( permission.state === 'granted' && turn === 0 ) {
					locate( true );
				}
			}, () => {} );
		}
	}

	show( known ? choice.name : guess[ 0 ].name );
	if ( !known ) {
		say( mw.msg( 'pickipediacontent-scenes-clock' ), mw.msg( 'pickipediacontent-scenes-clock-title' ) );
		byConnection( '' );
	}
	box.classList.add( 'pp-scene-near--set' );
}

mw.hook( 'wikipage.content' ).add( ( $content ) => {
	$content.find( '.pp-scene-near' ).each( ( i, box ) => start( box ) );
} );
