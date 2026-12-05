// What the camera's data says (camOsd.js draws it). Pure: no DOM, no bus, so it is tested without a page.

const UNIT = 'RS-CAM 04', GPS = 'GPS 47.21N 6.02E';
const two = ( n ) => String( n ).padStart( 2, '0' );
const mmss = ( s ) => `${ two( Math.floor( s / 60 ) ) }:${ two( Math.floor( s % 60 ) ) }`;

// The lines at a given moment. now: a Date. height: the picture's height in pixels.
// elapsed: seconds of play in this round. left: seconds left on the match clock, or null.
// fps: frames a second, or null before the first measure. The dot is lit half of each second.
export function osdLines( now, { height = 1080, recording = true, elapsed = 0, left = null, fps = null } = {} ) {

	const date = `${ now.getFullYear() }-${ two( now.getMonth() + 1 ) }-${ two( now.getDate() ) }`;
	const clock = `${ two( now.getHours() ) }:${ two( now.getMinutes() ) }:${ two( now.getSeconds() ) }`;
	const data = [ `T+${ mmss( elapsed ) }` ];
	if ( left != null ) data.push( `LEFT ${ Math.floor( left / 60 ) }:${ two( Math.floor( left % 60 ) ) }` );
	if ( fps != null ) data.push( `${ Math.round( fps ) } FPS` );
	return {
		dot: recording ? now.getMilliseconds() < 500 : true,
		first: `${ recording ? 'REC' : 'STBY' }   ${ UNIT }   ${ date }  ${ clock }`,
		data: data.join( '   ' ),
		cam: `BODY CAM ${ Math.round( height ) }P   ${ GPS }`,
	};

}

// The time played in a round, in seconds. It stops while the game is paused and when the round ends.
// Every call takes the clock in ms (performance.now() in the game).
export function createElapsed() {

	let from = null, held = 0, pausedAt = null, endAt = null;
	return {
		start( ms ) { from = ms; held = 0; endAt = null; if ( pausedAt != null ) pausedAt = ms; },
		stop( ms ) { if ( from != null && endAt == null ) endAt = pausedAt ?? ms; },
		reset() { from = null; held = 0; endAt = null; },
		pause( ms ) { if ( pausedAt == null ) pausedAt = ms; },
		resume( ms ) { if ( pausedAt == null ) return; if ( from != null && endAt == null ) held += ms - Math.max( pausedAt, from ); pausedAt = null; },
		seconds( ms ) { return from == null ? 0 : Math.max( 0, ( ( endAt ?? pausedAt ?? ms ) - from - held ) / 1000 ); },
	};

}

// The scores, best first: [ { label, n, local } ]. scores: { id: points }. mine: the ids that are the local player's.
export function scoreRows( scores, name = ( id ) => id, mine = [] ) {

	return Object.entries( scores ?? {} ).sort( ( a, b ) => b[ 1 ] - a[ 1 ] ).map( ( [ id, n ] ) => ( { label: name( id ), n, local: mine.includes( id ) } ) );

}

// One body part painted whole, in the shape bodyChanged gives (core/bus.js), for the modes
// where a single hit counts: game/bodyChart.js then draws the part that was hit.
export function hitParts( bodyPart, color = 0xe61e1e ) {

	return bodyPart ? { [ bodyPart ]: { nU: 1, nV: 1, colors: [ color ] } } : {};

}
