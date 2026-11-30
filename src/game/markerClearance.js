// Keeps the marker out of cover, and stops a ball from starting behind it.
// Three rules, shared by the local player and the bots.
//
//   tuck        Before the pose. The marker is drawn back, then lowered,
//               by how far it would stand in cover if held out. The test
//               runs from the body to the stock to the muzzle, along the
//               marker itself, so a marker leaned past the edge of a panel
//               is free while the body is still behind it. A second line
//               under the eye says whether the marker can come up on the
//               sight.
//   reachTest   During the pose. How deep an elbow would stand in cover,
//               so the arm picks an elbow out of it (armTwist.js).
//   barrelHit   At the shot. If cover stands between the body and the
//               muzzle, the ball breaks there, on the shooter's side.
//
// All read the simulation's own shapes (world.segmentCast), so what stops
// the marker is what stops a ball. Other players are not cover.
// Event bus: none. bodycam.js and main.js call it every frame.

import * as THREE from 'three/webgpu';

export const CLEARANCE = {
	margin: 0.06, // m kept between the muzzle and cover
	radius: 0.03, // m, half the thickness of the marker
	pullMax: 0.34, // m the arms can draw the marker back
	lowerMax: 1.45, // rad the muzzle can drop toward the ground
	sightPull: 0.12, // m of draw that still allows the sight
	sightReach: 0.75, // m from the eye to the muzzle on the sight
	eyeDrop: 0.12, // m from the line of sight down to the bore
	elbowRadius: 0.05, // m, half the thickness of a sleeved elbow
	pullRate: 10, lowerRate: 7, // 1/s
};

const fwd = new THREE.Vector3(), up = new THREE.Vector3(), right = new THREE.Vector3();
const U = new THREE.Vector3(), S = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
const opts = { ignorePlayerId: undefined, radius: 0 };

// How much of the path a -> b -> c lies past the first cover it meets, in
// metres. 0 when it is clear. c is optional.
function overshoot( world, id, radius, a, b, c ) {

	opts.ignorePlayerId = id; opts.radius = radius;
	const tail = c ? b.distanceTo( c ) : 0;
	let h = world.segmentCast( a, b, opts );
	if ( h && ! h.playerId ) return ( 1 - h.t ) * a.distanceTo( b ) + tail;
	h = c ? world.segmentCast( b, c, opts ) : null;
	return h && ! h.playerId ? ( 1 - h.t ) * tail : 0;

}

/**
 * @param {{ world: object, id: string, length: number, stock?: number, params?: object }} o
 *   length: grip to muzzle, the arm of the lowering rotation. stock: grip
 *   to the end of the stock, on the other side of that pivot.
 */
export function createTuck( { world, id, length, stock = 0.35, params = {} } ) {

	const P = { ...CLEARANCE, ...params };
	const out = { pull: 0, lower: 0, need: 0, canSight: true };

	/**
	 * s: { pos, aimYaw, aimPitch, eye, butt, muzzle, pull, lower }. eye,
	 * butt and muzzle are world points of the last pose; pull and lower are
	 * the offsets that pose was given. Returns the shared `out`: the offsets
	 * for the next pose.
	 */
	function update( dt, s ) {

		const cy = Math.cos( s.aimYaw ), sy = Math.sin( s.aimYaw ), cp = Math.cos( s.aimPitch ), sp = Math.sin( s.aimPitch );
		fwd.set( - sy * cp, sp, - cy * cp ); right.set( cy, 0, - sy ); up.crossVectors( right, fwd );
		// Where the muzzle and the stock would be with nothing drawn back or
		// lowered. The lowering turns the marker about the grip.
		const c = Math.cos( s.lower ), sn = Math.sin( s.lower );
		U.copy( s.muzzle ).addScaledVector( fwd, s.pull + length * ( 1 - c ) ).addScaledVector( up, length * sn );
		S.copy( s.butt ).addScaledVector( fwd, s.pull - stock * ( 1 - c ) ).addScaledVector( up, - stock * sn );
		// Body axis to stock to a little past the muzzle: the marker held out.
		A.set( s.pos.x, S.y, s.pos.z ); B.subVectors( U, S ).normalize().multiplyScalar( P.margin ).add( U );
		const need = overshoot( world, id, P.radius, A, S, B );
		// The line under the eye, for the marker on the sight. It starts on
		// the body axis too: a crouched head can reach past a thin panel.
		S.copy( s.eye ); S.y -= P.eyeDrop; A.set( s.pos.x, S.y, s.pos.z ); B.copy( S ).addScaledVector( fwd, P.sightReach + P.margin );
		out.canSight = overshoot( world, id, P.radius, A, S, B ) <= P.sightPull;
		// Draw back first. What the arms cannot take, the muzzle drops.
		const pull = Math.min( need, P.pullMax ), rest = need - pull;
		const lower = rest > 0.005 ? Math.min( P.lowerMax, Math.acos( Math.max( - 1, 1 - rest / length ) ) ) : 0;
		out.need = need;
		out.pull += ( pull - out.pull ) * Math.min( 1, dt * P.pullRate );
		out.lower += ( lower - out.lower ) * Math.min( 1, dt * P.lowerRate );
		return out;

	}

	return { params: P, update, out, reset() { out.pull = out.lower = out.need = 0; out.canSight = true; } };

}

/**
 * How deep a point held out from the body (an elbow) stands in cover, in
 * metres, along the level line from the body axis to it. 0 when clear.
 * The elbow search (armTwist.js) adds it to the cost of each elbow it tries,
 * so an arm over a low panel bends round it instead of through it.
 * Returns test( pos, point ) => depth, pos: the body's feet, point: world.
 * test.near( pos ) says whether any cover stands within an arm of pos: the
 * pose skips the casts when none does, which is most of the time.
 */
export function createReachTest( world, id, radius = CLEARANCE.elbowRadius, reach = 0.8 ) {

	const a = new THREE.Vector3();
	const test = ( pos, point ) => overshoot( world, id, radius, a.set( pos.x, point.y, pos.z ), point );
	test.near = ( pos ) => {

		for ( const c of world.colliders || [] ) {

			const px = pos.x - c.center.x, pz = pos.z - c.center.z;
			let d;
			if ( c.type === 'box' ) {

				// In the box's frame (world-shapes.js castBox), then the gap to its sides.
				const cs = Math.cos( c.yaw || 0 ), sn = Math.sin( c.yaw || 0 );
				d = Math.hypot( Math.max( 0, Math.abs( px * cs - pz * sn ) - c.half.x ), Math.max( 0, Math.abs( px * sn + pz * cs ) - c.half.z ) );

			} else d = Math.hypot( px, pz ) - ( c.radius ?? 0 );
			if ( d < reach + radius ) return true;

		}

		return false;

	};

	return test;

}

/**
 * Cover between the body and the muzzle: the nearest hit along
 * axis -> butt -> muzzle, or null. axis is a point on the body's vertical
 * axis, which the mover keeps out of cover, so a marker pushed through a
 * thin panel is caught on the first leg.
 * Returns { point, normal, dir, colliderId }: dir is the leg that was cut.
 */
const CUT = { point: new THREE.Vector3(), normal: new THREE.Vector3(), dir: new THREE.Vector3(), colliderId: null };
export function barrelHit( world, id, axis, butt, muzzle, out = CUT ) {

	opts.ignorePlayerId = id; opts.radius = 0;
	let a = axis, b = butt, h = world.segmentCast( a, b, opts );
	if ( ! h || h.playerId ) { a = butt; b = muzzle; h = world.segmentCast( a, b, opts ); }
	if ( ! h || h.playerId ) return null;
	out.point.set( h.point.x, h.point.y, h.point.z ); out.normal.set( h.normal.x, h.normal.y, h.normal.z );
	out.dir.subVectors( b, a ).normalize(); out.colliderId = h.colliderId;
	return out;

}
