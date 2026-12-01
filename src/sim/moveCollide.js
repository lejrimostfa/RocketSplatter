// The body against the static colliders and the heightfield.
// The body is a row of vertical circles of radius p.radius in XZ, spanning
// [feet + stepClear, feet + height]. The row runs along the line the hips
// face, from mem.back behind the axis to mem.front ahead of it (the mover
// eases both toward p.reach of the posture): the arms of a standing body,
// the knees of a crouch, the length of a prone one. A lean adds one circle
// beside the front of the row, for the head and the hand. Push out is done in small
// chunks, so a sprint never tunnels. It fills state.contact and emits
// `playerContact` (throttled) while the wanted velocity presses into a
// collider. Only world.colliders and world.groundAt are used.
// The geometry lives in moveShape.js and ground following in moveSupport.js.
// Both are re-exported here for the modules and tests that import them.

import { footprint, spanOf, overlapsBand } from './moveShape.js';

export { footprint, spanOf, overlapsBand } from './moveShape.js';
export { followGround } from './moveSupport.js';

const Q = { nx: 0, nz: 0, dist: 0, px: 0, pz: 0 }, QK = { nx: 0, nz: 0, dist: 0, px: 0, pz: 0 };
// Centres of the footprint's circles, as offsets from the feet.
const OX = [ 0, 0, 0, 0, 0, 0, 0 ], OZ = [ 0, 0, 0, 0, 0, 0, 0 ];

/** Fills OX, OZ for the body as it is now. Returns the number of circles. */
function layout( ctx ) {

	const { state: s, mem, p } = ctx;
	const front = mem.front || 0, back = mem.back || 0, len = front + back;
	const side = s.mode === 'ground' ? ( s.lean || 0 ) * ( p.leanReach || 0 ) : 0;
	OX[ 0 ] = OZ[ 0 ] = 0;
	if ( len < 1e-3 && Math.abs( side ) < 1e-3 ) return 1;
	const yaw = s.bodyYaw ?? s.yaw, fx = - Math.sin( yaw ), fz = - Math.cos( yaw );
	// Neighbours overlap by most of a radius, so the row has no waist to catch on.
	const n = len < 1e-3 ? 0 : Math.min( OX.length - 2, Math.ceil( len / ( p.radius * 1.2 ) ) );
	for ( let i = 0; i <= n && n > 0; i ++ ) { const o = - back + len * i / n; OX[ i ] = fx * o; OZ[ i ] = fz * o; }
	if ( Math.abs( side ) < 1e-3 ) return n + 1;
	// The leaning head and hand: beside the front of the row. Right is (-fz, fx).
	OX[ n + 1 ] = fx * front - fz * side; OZ[ n + 1 ] = fz * front + fx * side;
	return n + 2;

}

/** The footprint circle nearest to collider c, written into Q. */
function nearest( c, s, count ) {

	footprint( c, s.pos.x + OX[ 0 ], s.pos.z + OZ[ 0 ], Q );
	for ( let k = 1; k < count; k ++ ) if ( footprint( c, s.pos.x + OX[ k ], s.pos.z + OZ[ k ], QK ).dist < Q.dist ) Object.assign( Q, QK );
	return Q;

}

function pressureOf( wish, q, p ) {

	const into = - ( wish.x * q.nx + wish.z * q.nz );
	return Math.max( 0, Math.min( 1, into / p.pressureSpeed ) );

}

function pushOut( ctx, height, wish, room ) {

	const { state: s, world, p, mem } = ctx;
	const count = layout( ctx ), span = p.radius + Math.max( mem.front || 0, mem.back || 0 ) + ( p.leanReach || 0 );
	let impact = 0;
	for ( let pass = 0; pass < 4; pass ++ ) {

		let moved = false;
		for ( const c of world.colliders ) {

			if ( ! overlapsBand( c, s.pos.y, height, p, room ) ) continue;
			const dx = s.pos.x - c.center.x, dz = s.pos.z - c.center.z;
			const far = span + ( c.type === 'cyl' ? c.radius : Math.hypot( c.half.x, c.half.z ) );
			if ( dx * dx + dz * dz > far * far ) continue;
			// Every circle is part of one rigid body: a push on one moves them all.
			for ( let k = 0; k < count; k ++ ) {

				const q = footprint( c, s.pos.x + OX[ k ], s.pos.z + OZ[ k ] );
				const target = p.radius - ( c.soft ? p.softSink * pressureOf( wish, q, p ) : 0 );
				if ( q.dist >= target - 1e-7 ) continue;
				const push = target - q.dist;
				s.pos.x += q.nx * push; s.pos.z += q.nz * push;
				const vn = s.vel.x * q.nx + s.vel.z * q.nz;
				if ( vn < 0 ) {

					s.vel.x -= q.nx * vn; s.vel.z -= q.nz * vn;
					impact = Math.max( impact, - vn );

				}

				moved = true;

			}

		}

		if ( ! moved ) break;

	}

	return impact;

}

/**
 * True when the body's axis went through a collider on its way from (x0, z0)
 * to where it is now, in the band of feet at y0. The push out sends a circle
 * that went past the middle of a thin wall out of its far face, and the body
 * with it: a long prone body swinging round in a pipe, or beside a garden
 * wall, landed on the other side. The mover then takes the step back
 * (movement.js).
 */
export function axisCrossed( ctx, x0, y0, z0, height, room ) {

	const { state: s, world, p } = ctx;
	const dx = s.pos.x - x0, dz = s.pos.z - z0, n = Math.ceil( Math.hypot( dx, dz ) / 0.04 );
	if ( n === 0 ) return false;
	for ( const c of world.colliders ) {

		// Already inside at the start (a teleport): the push out may take it out.
		if ( c.passable || c.ladder || ! overlapsBand( c, y0, height, p, room ) || footprint( c, x0, z0, QK ).dist < 0 ) continue;
		for ( let i = 1; i <= n; i ++ ) if ( footprint( c, x0 + dx * i / n, z0 + dz * i / n, QK ).dist < 0 ) return true;

	}

	return false;

}

/** Clears state.contact. */
export function clearContact( s ) {

	s.contact.colliderId = null;
	s.contact.pressure = 0;

}

function probeContact( ctx, height, wish, h, room ) {

	const { state: s, world, p, mem } = ctx;
	const count = layout( ctx );
	let best = null, bestP = - 1;
	for ( const c of world.colliders ) {

		if ( ! overlapsBand( c, s.pos.y, height, p, room ) ) continue;
		const q = nearest( c, s, count );
		if ( q.dist > p.radius + p.contactSkin ) continue;
		const pr = pressureOf( wish, q, p );
		if ( pr > bestP ) {

			bestP = pr; best = c;
			const ct = s.contact, [ b, t ] = spanOf( c );
			ct.colliderId = c.id; ct.pressure = pr;
			ct.point.x = q.px; ct.point.z = q.pz;
			ct.point.y = Math.max( b, Math.min( t, s.pos.y + Math.min( 1, height * 0.5 ) ) );
			ct.normal.x = q.nx; ct.normal.y = 0; ct.normal.z = q.nz;

		}

	}

	if ( ! best ) clearContact( s );
	mem.contactTimer -= h;
	if ( best && bestP > 0 && mem.contactTimer <= 0 ) {

		mem.contactTimer = p.contactInterval;
		const ct = s.contact;
		ctx.emit( 'playerContact', { playerId: ctx.id, colliderId: ct.colliderId, point: { ...ct.point }, normal: { ...ct.normal }, pressure: ct.pressure } );

	}

}

/**
 * Moves the feet by vel * h in XZ, in chunks, pushing out of colliders and
 * clipping the velocity. `wish` is the wanted velocity used for pressure.
 * `room` is the height the body needs under a walkable layer (p.headroom).
 * Returns the largest normal speed removed by an obstacle.
 */
export function moveAndCollide( ctx, h, height, wish, room = height ) {

	const s = ctx.state;
	const len = Math.hypot( s.vel.x, s.vel.z ) * h;
	const n = Math.max( 1, Math.ceil( len / ctx.p.maxChunk ) );
	let impact = pushOut( ctx, height, wish, room );
	for ( let i = 0; i < n; i ++ ) {

		s.pos.x += s.vel.x * h / n;
		s.pos.z += s.vel.z * h / n;
		impact = Math.max( impact, pushOut( ctx, height, wish, room ) );

	}

	probeContact( ctx, height, wish, h, room );
	return impact;

}
