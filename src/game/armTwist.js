// Two rules that keep a forearm and a wrist anatomical. Pure maths.
//   elbowToward  An elbow placed by the IK alone ignores where the hand
//                points. The wrist can then bend 90 degrees or more. This
//                gives the pole that puts the elbow where the forearm lines
//                up with the hand, as far as the arm's reach allows.
//   bestElbow    The same, and the palm too. The IK leaves a circle of
//                possible elbows. This one keeps the wrist straight and the
//                hand's roll within what a forearm can turn, near the elbow
//                of the frame before. Placing the elbow by direction only
//                can leave the hand half a turn from the elbow's plane.
//   shareTwist   A real forearm turns the hand by rolling along its length
//                (pronation). The wrist itself barely twists. The skin has
//                one forearm bone, so the roll is split: part on the forearm
//                bone, the rest at the wrist. With all of it at the wrist,
//                the skin wrings there like a sweet wrapper.
//   hingeFrames  The elbow is a hinge: the upper arm and the forearm turn
//                about one shared axis. Each bone's roll comes from that
//                axis, not from the pole. A pole nearly along a bone gives
//                a roll that flips by half a turn from one frame to the next.
// Event bus: none. mannequin.js calls them while it solves the arms.

import { Vector3, Quaternion } from 'three/webgpu';
import { aimQuaternion, perpendicular } from './mannequinIK.js';

const _m = new Vector3(), _h = new Vector3(), _q = new Quaternion(), _v = new Vector3();
const _u = new Vector3(), _f = new Vector3(), _su = new Vector3(), _sf = new Vector3(), _n = new Vector3();

/**
 * Rotations of the two arm bones from shoulder a, elbow b, wrist c. Both
 * bones have rest axis `axis` and rest side `side` (the side the elbow
 * points to). The upper arm's side points from the shoulder to wrist line
 * to the elbow. The forearm's side is that side turned about the hinge.
 * `fallback`: the bend side when the arm is straight. Writes q1, q2.
 */
export function hingeFrames( a, b, c, axis, side, fallback, q1, q2 ) {

	_u.subVectors( b, a ).normalize();
	_f.subVectors( c, b ).normalize();
	// From the middle of a to c, toward b: the way the elbow points.
	_m.addVectors( a, c ).multiplyScalar( 0.5 );
	_h.subVectors( b, _m );
	if ( _h.lengthSq() < 1e-8 ) _h.copy( fallback );
	perpendicular( _u, _h, _su );
	_n.crossVectors( _u, _su ); // the hinge axis
	_sf.crossVectors( _n, _f ); // the same side, turned with the forearm
	if ( _sf.lengthSq() < 1e-10 ) _sf.copy( _su );
	aimQuaternion( axis, side, _u, _su, q1 );
	aimQuaternion( axis, side, _f, _sf, q2 );

}

/**
 * Unwraps `angle` to the turn nearest `previous`, so a roll that passes
 * half a turn keeps going instead of jumping to the other side.
 */
export function nearestTurn( angle, previous ) {

	return previous + Math.atan2( Math.sin( angle - previous ), Math.cos( angle - previous ) );

}

export const ELBOW_SEARCH = {
	samples: 48, // elbows tried around the circle, the first time
	window: 1.2, // radians either side of the elbow before, after that: it moves, it does not jump
	steps: 24, // elbows tried in that window
	bend: 3, // weight of the wrist's bend beyond freeBend, per radian squared
	freeBend: 0.5, // radians of bend that cost nothing: a wrist bends 70 degrees at most
	twist: 1, // weight of the hand's roll on the forearm
	freeTwist: 0.8, // radians of roll that cost nothing: what a forearm turns easily
	maxBend: 1.2, // radians: past this the bend costs `wall` times more (70 degrees)
	maxTwist: 1.75, // radians of roll, wrist and forearm together: half of it at the wrist (50 degrees)
	wall: 30,
	move: 40, // weight of the elbow's move from the frame before, per metre squared
	lift: 0, // weight of an elbow raised above `sag` (its height on the circle, -1 down, 1 up)
	sag: - 0.3,
	// avoid( elbow ): how deep that elbow (body frame) stands in cover, metres,
	// or null. Each metre costs `avoidW` per metre squared.
	avoid: null,
	avoidW: 2000,
};

const _e = new Vector3(), _c = new Vector3(), _d = new Vector3(), _e1 = new Vector3(), _e2 = new Vector3(), _hd = new Vector3(), _qa = new Quaternion(), _qb = new Quaternion();

/**
 * Elbow on the reach circle of shoulder s and wrist w (arm lengths L1, L2)
 * that suits the hand rotation qHand best. axis, side: the bones' rest axis
 * and rest side. prev: the elbow chosen the frame before, or null: with it
 * the search stays within P.window of it on the circle. prevTwist: the
 * hand's roll on the forearm the frame before, to read the roll on the same
 * turn. Writes
 * the elbow into out and returns out. Returns null when the wrist is out of
 * reach or on the shoulder: the caller keeps its own pole.
 */
export function bestElbow( s, w, L1, L2, qHand, axis, side, prev, out, prevTwist = null, P = ELBOW_SEARCH ) {

	_d.subVectors( w, s );
	const dist = _d.length();
	if ( dist < 1e-4 || dist >= L1 + L2 || dist <= Math.abs( L1 - L2 ) ) return null;
	_d.divideScalar( dist );
	const a = ( L1 * L1 - L2 * L2 + dist * dist ) / ( 2 * dist ), h = Math.sqrt( Math.max( 0, L1 * L1 - a * a ) );
	_c.copy( s ).addScaledVector( _d, a );
	perpendicular( _d, _e1.set( 0, 0, 1 ), _e1 );
	_e2.crossVectors( _d, _e1 );
	_hd.copy( axis ).applyQuaternion( qHand );
	// Around the whole circle the first time, then near the elbow before.
	let best = Infinity, from = 0, span = 2 * Math.PI * ( 1 - 1 / P.samples ), n = P.samples;
	if ( prev ) {

		_e.subVectors( prev, _c );
		from = Math.atan2( _e.dot( _e2 ), _e.dot( _e1 ) ) - P.window; span = 2 * P.window; n = P.steps + 1;

	}

	for ( let i = 0; i < n; i ++ ) {

		const th = from + span * i / ( n - 1 );
		_e.copy( _c ).addScaledVector( _e1, h * Math.cos( th ) ).addScaledVector( _e2, h * Math.sin( th ) );
		hingeFrames( s, _e, w, axis, side, _e1, _qa, _qb );
		_f.subVectors( w, _e ).normalize();
		const b = Math.acos( Math.max( - 1, Math.min( 1, _f.dot( _hd ) ) ) );
		let t = twistAbout( _qb, qHand, axis );
		if ( prevTwist !== null ) t = nearestTurn( t, prevTwist ); // the same turn as before, not the other way round
		t = Math.abs( t );
		const cost = P.bend * Math.max( 0, b - P.freeBend ) ** 2 + P.wall * Math.max( 0, b - P.maxBend ) ** 2
			+ P.twist * Math.max( 0, t - P.freeTwist ) ** 2 + P.wall * Math.max( 0, t - P.maxTwist ) ** 2
			+ ( prev ? P.move * _e.distanceToSquared( prev ) : 0 )
			+ ( P.lift ? P.lift * Math.max( 0, ( _e.y - _c.y ) / h - P.sag ) ** 2 : 0 )
			+ ( P.avoid ? P.avoidW * P.avoid( _e ) ** 2 : 0 );
		if ( cost < best ) { best = cost; out.copy( _e ); }

	}

	return out;

}

/**
 * Pole (body frame) that bends the arm toward the elbow lining the forearm
 * up with the hand. handDir: unit, wrist to knuckles. Returns out.
 */
export function elbowToward( shoulder, wrist, handDir, forearmLength, out ) {

	// Where the elbow would sit with a straight wrist.
	_h.copy( wrist ).addScaledVector( handDir, - forearmLength );
	_m.addVectors( shoulder, wrist ).multiplyScalar( 0.5 );
	return out.subVectors( _h, _m );

}

/**
 * Twist of `qChild` relative to `qParent` about `axis` (a unit vector in the
 * parent's rest frame), radians in [-PI, PI].
 */
export function twistAbout( qParent, qChild, axis ) {

	_q.copy( qParent ).invert().multiply( qChild );
	const along = _v.set( _q.x, _q.y, _q.z ).dot( axis );
	let a = 2 * Math.atan2( along, _q.w );
	if ( a > Math.PI ) a -= 2 * Math.PI;
	if ( a < - Math.PI ) a += 2 * Math.PI;
	return a;

}

/**
 * Rolls the forearm `qFore` about its own rest axis by `share` of the twist
 * the hand `qHand` has relative to it. The hand's rotation is unchanged, so
 * the wrist keeps only the rest of the twist. `previous`: the twist of the
 * frame before, to keep it continuous. Returns the twist before the share.
 */
export function shareTwist( qFore, qHand, axis, share, previous = null ) {

	let twist = twistAbout( qFore, qHand, axis );
	// Continuous from the frame before, but never past one turn either way.
	if ( previous !== null && Math.abs( nearestTurn( twist, previous ) ) <= Math.PI * 1.25 ) twist = nearestTurn( twist, previous );
	qFore.multiply( _q.setFromAxisAngle( axis, twist * share ) );
	return twist;

}
