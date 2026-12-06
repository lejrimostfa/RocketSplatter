// Where a body comes back: at a spawn, in the cell, at the cell's door. Pure, no three.js.
// The rule everywhere: never on somebody. A place is judged by its room, the distance to the
// nearest body. pickSpot() takes one of the places with the most room, and by chance among those
// with at least `share` of the best's room, so a body does not always come back at the same spawn,
// where a rival waits for it, and never much nearer to somebody than it could be.
// Before, three things put two bodies on one spot: the cell's places were given by a count that
// went down when somebody left (the next one in got a place still taken), everybody left the cell
// by one point, and a spawn was judged against the players who were up only: not the staff, not
// a body lying where it fell.
// The cell has several ways out (the user, 2026-12-06): a rival who waited at its one door scored on
// everybody let out. freeExit() takes a way out with nobody within `busy` metres, by chance among those,
// else the one with the most room.
// Event bus: none. game/main.js calls it on playerRespawned, playerJailed and playerReleased.

const flat = ( a, b ) => Math.hypot( a.x - b.x, a.z - b.z );

/** The distance from a place to the nearest of `bodies` ({ x, z }), Infinity with none. */
export const roomAt = ( spot, bodies ) => bodies.reduce( ( m, b ) => Math.min( m, flat( spot, b ) ), Infinity );

/**
 * One of `spots` with the most room round it.
 * @param {{x:number,z:number}[]} spots
 * @param {{x:number,z:number}[]} bodies  everybody else, wherever they are
 * @param {{ rng?: () => number, share?: number }} [o]  share: a place with this share of the best's room is as good as it (1: the best only)
 */
export function pickSpot( spots, bodies, { rng = Math.random, share = 1 } = {} ) {

	const rooms = spots.map( ( s ) => roomAt( s, bodies ) ), best = Math.max( ...rooms );
	if ( best === Infinity ) return spots[ Math.floor( rng() * spots.length ) % spots.length ]; // nobody about: any of them
	const good = spots.filter( ( s, i ) => rooms[ i ] >= best * share - 1e-9 );
	return good[ Math.floor( rng() * good.length ) % good.length ];

}

/** Places round a point, itself first: the point, then `n` more on a ring `r` metres out, kept if `ok( x, z )`. */
export function around( at, { r = 1, n = 6, ok = () => true } = {} ) {

	const out = [ at ];
	for ( let k = 0; k < n; k ++ ) { const a = 2 * Math.PI * k / n, x = at.x + Math.sin( a ) * r, z = at.z + Math.cos( a ) * r; if ( ok( x, z ) ) out.push( { ...at, x, z } ); }
	return out;

}

/**
 * A way out of the cell that nobody stands at.
 * @param {{x:number,z:number}[]} exits
 * @param {{x:number,z:number}[]} bodies  everybody else who is out of the cell
 * @param {{ rng?: () => number, busy?: number }} [o]  busy: metres; a body this near makes a way out taken
 */
export function freeExit( exits, bodies, { rng = Math.random, busy = 6 } = {} ) {

	const free = exits.filter( ( e ) => roomAt( e, bodies ) >= busy );
	if ( free.length ) return free[ Math.floor( rng() * free.length ) % free.length ];
	return exits.reduce( ( a, b ) => ( roomAt( b, bodies ) > roomAt( a, bodies ) ? b : a ) );

}
