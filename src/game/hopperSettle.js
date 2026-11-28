// The heap a hopper starts with: 200 balls already at rest. Settling takes
// a few tens of milliseconds, so it is done once and kept. Every sim with
// the same shell, seed and parameters starts from that same heap.
// No three.js. Event bus: none. hopperSim.js calls settledHeap from reset().

import { mulberry32 } from '../sim/rng.js';

/** Key of a sim's inner handles (its positions, its params), for this file only. */
export const INNER = Symbol( 'hopperSimInner' );
const settledCache = new Map(); // one settled full heap per shell, seed and parameter set

/**
 * A full heap settled for gravity along -Y, sorted from the bottom up, so
 * reset( n ) keeps the n lowest balls. Made once per shell, seed and
 * parameter set: a seeded cloud falls in without friction (a dense heap),
 * then rests with the real parameters.
 * createSim: createHopperSim, passed in so the two files do not import each other.
 */
export function settledHeap( createSim, cfg, P ) {

	const id = JSON.stringify( [ cfg.half, cfg.radius, cfg.capacity, cfg.seed, P ] );
	if ( settledCache.has( id ) ) return settledCache.get( id );
	const S = { ...P, iterations: 6, damping: 12, friction: 0, sleepTime: Infinity, inertia: 0 };
	const sim = createSim( { ...cfg, count: 0, params: S } ), { x, setCount, wake } = sim[ INNER ];
	const rnd = mulberry32( cfg.seed * 7919 + 13 ), h = cfg.half, N = cfg.capacity;
	for ( let i = 0; i < N; i ++ ) {

		let a, b, c;
		do { a = rnd() * 2 - 1; b = rnd() * 2 - 1; c = rnd() * 2 - 1; } while ( a * a + b * b + c * c > 1 );
		x[ i * 3 ] = a * h.x; x[ i * 3 + 1 ] = b * h.y; x[ i * 3 + 2 ] = c * h.z;

	}

	setCount( N ); wake();
	const pose = { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } };
	for ( let s = 0; s < 50; s ++ ) sim.step( 1 / 60, pose );
	Object.assign( sim[ INNER ].P, P, { sleepTime: Infinity, inertia: 0 } );
	for ( let s = 0; s < 15; s ++ ) sim.step( 1 / 60, pose );
	const idx = Array.from( { length: N }, ( _, i ) => i ).sort( ( a, b ) => x[ a * 3 + 1 ] - x[ b * 3 + 1 ] ), out = new Float64Array( N * 3 );
	idx.forEach( ( i, k ) => out.set( x.subarray( i * 3, i * 3 + 3 ), k * 3 ) );
	settledCache.set( id, out );
	return out;

}
