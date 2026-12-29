/**
 * Which scene is nearest: the arithmetic alone, with no page and no browser (tests/check-scenes.mjs).
 */

/** Miles between two places, each { lat, lon } in degrees, over the round earth. */
function miles( a, b ) {
	const rad = ( d ) => d * Math.PI / 180;
	const h = Math.sin( rad( b.lat - a.lat ) / 2 ) ** 2 +
		Math.cos( rad( a.lat ) ) * Math.cos( rad( b.lat ) ) * Math.sin( rad( b.lon - a.lon ) / 2 ) ** 2;
	return 2 * 3958.8 * Math.asin( Math.min( 1, Math.sqrt( h ) ) );
}

/** The scenes ({ name, lat, lon }), nearest first, each with its miles from a place. */
function byDistance( scenes, place ) {
	return scenes
		.map( ( scene ) => Object.assign( {}, scene, { miles: miles( place, scene ) } ) )
		.sort( ( a, b ) => a.miles - b.miles );
}

/**
 * Roughly where a clock is: a zone's winter hour says its longitude, fifteen degrees to the hour, and the
 * latitude is the middle of the United States', where the scenes are. It puts all of the Eastern zone in
 * Virginia, Florida too, so it is what is shown only until the connection has said, or when it can't.
 *
 * @param {number} year
 * @param {Function} [offset] minutes west of UTC on the first of a month, as Date gives them
 */
function placeOfClock( year, offset ) {
	offset = offset || ( ( y, month ) => new Date( y, month, 1 ).getTimezoneOffset() );
	const winter = Math.max( offset( year, 0 ), offset( year, 6 ) );
	return { lat: 38, lon: winter ? -winter / 4 : 0 };
}

/**
 * The town the reader's connection comes out in, as /where says it ({ place, lat, lon }, or {} when it can't
 * tell), or null when the clock says it can't be: a reader in Florida whose VPN comes out in Amsterdam still
 * keeps Florida's time. A clock's longitude is good to a time zone or so either way.
 */
function placeOfConnection( said, clock ) {
	if ( !said || !said.place || !Number.isFinite( said.lat ) || !Number.isFinite( said.lon ) ) {
		return null;
	}
	const apart = Math.abs( said.lon - clock.lon ) % 360;
	return Math.min( apart, 360 - apart ) <= 25 ? said : null;
}

module.exports = { miles, byDistance, placeOfClock, placeOfConnection };
