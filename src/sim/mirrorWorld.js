// The world upside down, for a body whose gravity is inverted (the elements
// mode's gravity ball). Every height is negated: the ceiling becomes a floor
// at minus its height, and each collider is turned over, so the underside of
// a slab is a top to stand on. A mover steps in this world with its own y
// negated (movement.js invert), and all its rules hold as they are: it falls
// to the ceiling, walks on it, is stopped by the walls that reach it.
// Ladders and hedges are left out: nothing climbs or hides head down.
// No three.js. Event bus: none.

import { createWorld } from './world.js';

const UP = Object.freeze( { x: 0, y: 1, z: 0 } );

/** One collider turned over. A cylinder's centre is the centre of its base. */
export function mirrorCollider( c ) {

	const y = c.type === 'cyl' ? - ( c.center.y + c.height ) : - c.center.y;
	return { ...c, center: { x: c.center.x, y, z: c.center.z }, vaultable: false };

}

/**
 * @param {{ colliders: object[] }} world  the real world
 * @param {( x: number, z: number ) => number} ceilingAt  height of the ceiling over a point, metres
 * @param {string} [surface]  what the ceiling is made of
 */
export function createMirrorWorld( world, ceilingAt, surface = 'stone' ) {

	const colliders = world.colliders.filter( ( c ) => ! c.ladder && ! c.passable ).map( mirrorCollider );
	return createWorld( { groundAt: ( x, z ) => ( { y: - ceilingAt( x, z ), normal: UP, surface } ), colliders } );

}
