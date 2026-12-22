// Geometry of a ladder: a thin box flagged `ladder`, standing against a wall.
// ladderFrame() finds its width axis, its thin axis and its open side: the
// side no blocking collider touches. ladderTop() finds the walkable top it
// leads to, behind its head, and the point where the feet step onto it.
// Ladders are static: a frame is computed once per collider object.
// Helper of moveLadder.js. Pure functions, no bus traffic.

import { supportAt } from './world-support.js';
import { footprint, spanOf, capsuleBlocked } from './moveShape.js';

const FRAMES = new WeakMap();
const Q = { nx: 0, nz: 0, dist: 0, px: 0, pz: 0 };

/** True when a blocking collider touches the point just beyond the face on side (dx, dz). */
function wallOn( world, c, dx, dz, reach, bottom, top ) {

	const x = c.center.x + dx * reach, z = c.center.z + dz * reach;
	for ( const o of world.colliders ) {

		if ( o === c || o.ladder || o.passable ) continue;
		const [ b, t ] = spanOf( o );
		if ( b >= top || t <= bottom + 0.3 ) continue;
		if ( footprint( o, x, z, Q ).dist < 0.1 ) return true;

	}

	return false;

}

/** Highest walkable top within p.ladderBehind behind the head of frame f (open side n). */
function topBehind( world, f, nx, nz, p ) {

	let best = null;
	const n = Math.max( 1, Math.round( p.ladderBehind / 0.1 ) );
	for ( let k = 1; k <= n; k ++ ) {

		const d = f.thin + p.ladderBehind * k / n;
		const g = supportAt( world, f.x - nx * d, f.z - nz * d, f.top + p.stepUp );
		if ( g.colliderId === null || g.y < f.bottom + 1 ) continue;
		if ( ! best || g.y > best.y ) best = { y: g.y, colliderId: g.colliderId, depth: d };

	}

	return best;

}

/**
 * The frame of ladder collider c (a box). (ax, az) runs across its width,
 * (nx, nz) points out of its open side, `yaw` faces the ladder from there.
 */
export function ladderFrame( world, c, p ) {

	let f = FRAMES.get( c );
	if ( f ) return f;
	const cos = Math.cos( c.yaw || 0 ), sin = Math.sin( c.yaw || 0 );
	// Local +X is world (cos, -sin), local +Z is world (sin, cos). The thin axis is the normal.
	const wide = c.half.z <= c.half.x;
	const [ bottom, top ] = spanOf( c );
	f = {
		c, x: c.center.x, z: c.center.z, bottom, top,
		ax: wide ? cos : sin, az: wide ? - sin : cos,
		nx: wide ? sin : cos, nz: wide ? cos : - sin,
		half: wide ? c.half.x : c.half.z, thin: wide ? c.half.z : c.half.x,
	};
	// The wall is behind. With no wall on either side, the top support is behind.
	const reach = f.thin + 0.1;
	const front = wallOn( world, c, f.nx, f.nz, reach, bottom, top ), back = wallOn( world, c, - f.nx, - f.nz, reach, bottom, top );
	let flip = front && ! back;
	if ( front === back ) flip = ! topBehind( world, f, f.nx, f.nz, p ) && !! topBehind( world, f, - f.nx, - f.nz, p );
	if ( flip ) { f.nx = - f.nx; f.nz = - f.nz; }
	f.yaw = Math.atan2( f.nx, f.nz );
	FRAMES.set( c, f );
	return f;

}

/**
 * The walkable top the ladder leads to, or null: { y, colliderId, to }.
 * `to` is where the feet end after stepping off: on that top, behind the
 * ladder, with room to stand. No such point: null, the climb stops below the head.
 */
export function ladderTop( world, f, p ) {

	const at = f.c.ladderTo;
	if ( at ) { // a duct: the collider says where the climb ends (moveLadder.js)

		const { colliderId } = supportAt( world, at.x, at.z, at.y + p.stepUp );
		return { y: at.y, colliderId, to: { x: at.x, y: at.y, z: at.z }, hold: at.hold, posture: at.posture, time: at.time };

	}

	const best = topBehind( world, f, f.nx, f.nz, p );
	if ( ! best ) return null;
	// Deep enough for the body first, else where the top was found.
	for ( const d of [ f.thin + p.radius + 0.05, f.thin + p.radius + 0.2, best.depth ] ) {

		const to = { x: f.x - f.nx * d, y: best.y, z: f.z - f.nz * d };
		if ( supportAt( world, to.x, to.z, best.y + p.stepUp ).colliderId !== best.colliderId ) continue;
		if ( capsuleBlocked( world, to, p.height.stand, p, p.headroom.stand ) ) continue;
		return { y: best.y, colliderId: best.colliderId, to };

	}

	return null;

}

/** Feet relative to frame f: `along` the width from the centre, `out` of the open side from the centre plane. */
export function ladderOffset( f, x, z ) {

	const dx = x - f.x, dz = z - f.z;
	return { along: dx * f.ax + dz * f.az, out: dx * f.nx + dz * f.nz };

}
