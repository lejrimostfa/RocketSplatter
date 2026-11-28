// Pure math helpers for the mannequin pose solver: two bone IK, a quaternion
// that turns a bone's rest frame onto a wanted direction, and small scalar
// tools. No scene objects and no bus traffic.

import { Vector3, Quaternion, Matrix4, Euler } from 'three/webgpu';

const _d = new Vector3(), _b = new Vector3(), _s = new Vector3(), _c = new Vector3();
const _m1 = new Matrix4(), _m2 = new Matrix4(), _e = new Euler();
const AXES = [ new Vector3( 1, 0, 0 ), new Vector3( 0, 1, 0 ), new Vector3( 0, 0, 1 ) ];

export const clamp = ( x, a, b ) => Math.min( b, Math.max( a, x ) );
export const lerp = ( a, b, t ) => a + ( b - a ) * t;
export const smooth = ( a, b, x ) => {

	const t = clamp( ( x - a ) / ( b - a ), 0, 1 );
	return t * t * ( 3 - 2 * t );

};

/** Angle wrapped into [-PI, PI). */
export const wrapAngle = ( a ) => a - 2 * Math.PI * Math.floor( ( a + Math.PI ) / ( 2 * Math.PI ) );

/** Share of the gap closed in dt by an exponential filter of time constant tau. */
export const follow = ( tau, dt ) => 1 - Math.exp( - Math.max( 0, dt ) / tau );

/**
 * `out` = unit part of `hint` perpendicular to unit `dir`. Falls back to any
 * perpendicular when the hint is parallel to the direction.
 */
export function perpendicular( dir, hint, out ) {

	out.copy( hint ).addScaledVector( dir, - hint.dot( dir ) );
	if ( out.lengthSq() > 1e-10 ) return out.normalize();
	let best = AXES[ 0 ];
	for ( const a of AXES ) if ( Math.abs( a.dot( dir ) ) < Math.abs( best.dot( dir ) ) ) best = a;
	return out.crossVectors( dir, best ).normalize();

}

/**
 * Mid joint (elbow or knee) of a two bone chain from `root` toward `target`.
 * The reach is clamped between |len1 - len2| and len1 + len2, so the bones
 * never stretch. The chain bends toward the `pole` direction.
 * outEnd, when given, receives the end point actually reached.
 * Returns true when the target was within reach.
 */
export function solveTwoBone( root, target, len1, len2, pole, outMid, outEnd ) {

	_d.subVectors( target, root );
	let dist = _d.length();
	if ( dist < 1e-6 ) _d.set( 0, - 1, 0 );
	else _d.divideScalar( dist );
	const max = ( len1 + len2 ) * 0.9999, min = Math.abs( len1 - len2 ) + 1e-4;
	const reached = dist <= max + 1e-6 && dist >= min - 1e-6;
	dist = clamp( dist, min, max );
	perpendicular( _d, pole, _b );
	const a = ( len1 * len1 - len2 * len2 + dist * dist ) / ( 2 * dist );
	const h = Math.sqrt( Math.max( 0, len1 * len1 - a * a ) );
	outMid.copy( root ).addScaledVector( _d, a ).addScaledVector( _b, h );
	if ( outEnd ) outEnd.copy( root ).addScaledVector( _d, dist );
	return reached;

}

function basis( axis, side, m ) {

	_s.copy( axis ).normalize();
	perpendicular( _s, side, _b );
	_c.crossVectors( _s, _b );
	return m.makeBasis( _s, _b, _c );

}

/**
 * Rotation that takes a bone's rest axis onto `dir` and its rest side vector
 * as close as possible to `side`. Inputs need not be unit or orthogonal.
 */
export function aimQuaternion( restAxis, restSide, dir, side, out = new Quaternion() ) {

	basis( restAxis, restSide, _m1 ).transpose();
	basis( dir, side, _m2 ).multiply( _m1 );
	return out.setFromRotationMatrix( _m2 );

}

/** Bone quaternion that aims bone frame (restAxis, restSide) from `from` to `to`. */
export function aimBone( restAxis, restSide, from, to, side, out = new Quaternion() ) {

	return aimQuaternion( restAxis, restSide, _d.subVectors( to, from ), side, out );

}

/** Quaternion from Euler angles in YXZ order: yaw, then pitch, then roll. */
export function eulerQuat( x, y, z, out = new Quaternion() ) {

	return out.setFromEuler( _e.set( x, y, z, 'YXZ' ) );

}
