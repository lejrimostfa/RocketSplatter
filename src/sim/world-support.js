// What holds a thing up at a point: the heightfield, or the flat top of a
// walkable collider (box with yaw: its rotated rectangle, cylinder: its disc).
// supportAt() picks the highest top at or below a height, so a point under a
// slab gets the floor and a point above it gets the slab.
// Helper of world.js (world.supportAt) and of the mover. No bus traffic.

import { footprint } from './moveShape.js';

const UP = Object.freeze( { x: 0, y: 1, z: 0 } );
const Q = { nx: 0, nz: 0, dist: 0, px: 0, pz: 0 };
// A top is centre plus half extent, so 1.1 + 0.1 comes out above 1.2. Asking at 1.2 must still find it.
const TOL = 1e-6;

/**
 * The highest support at (x, z) at or below height y. Pass Infinity for the top one.
 * The heightfield always counts, even above y: it is the floor of last resort.
 * A top on the edge of its footprint counts as under the point, a top within
 * a micrometre above y counts as at y.
 * @param {{ colliders: import('./contracts.js').Collider[], groundAt: (x:number,z:number)=>import('./contracts.js').GroundSample }} world
 * @returns {import('./contracts.js').SupportSample}
 */
export function supportAt( world, x, z, y ) {

	const g = world.groundAt( x, z );
	let best = null, top = g.y;
	for ( const c of world.colliders ) {

		if ( ! c.walkable || c.passable || c.ladder ) continue;
		const t = c.type === 'cyl' ? c.center.y + c.height : c.center.y + c.half.y;
		if ( ! ( t <= y + TOL ) || t <= top ) continue;
		if ( footprint( c, x, z, Q ).dist > 0 ) continue;
		best = c; top = t;

	}

	if ( ! best ) return { y: g.y, normal: g.normal, surface: g.surface, colliderId: null };
	return { y: top, normal: UP, surface: best.surface, colliderId: best.id };

}
