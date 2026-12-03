// Pure math for the mannequin: two bone IK with a floor, a quaternion that
// turns a bone's rest frame onto a wanted direction, closest points on the
// rounded tubes the body is made of, a secant root finder and small scalar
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
 * A critically damped spring: s = { x, v } moves toward `target` and settles
 * in about 3 * time seconds with no overshoot. It starts and ends slowly,
 * where an exponential filter starts at full speed. Returns s.x.
 */
export function damp( s, target, time, dt ) {

	if ( dt <= 0 ) return s.x;
	const w = 2 / Math.max( 1e-4, time ), k = w * dt, e = 1 / ( 1 + k + 0.48 * k * k + 0.235 * k * k * k );
	const d = s.x - target, t = ( s.v + w * d ) * dt;
	s.v = ( s.v - w * t ) * e;
	s.x = target + ( d + t ) * e;
	return s.x;

}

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

/**
 * Keeps a solved mid joint at or above `floorY`: turns it around the root to
 * end axis by the smallest angle that lifts it there. Lengths are unchanged.
 * Returns true when the joint moved.
 */
export function floorMid( root, end, mid, floorY ) {

	if ( mid.y >= floorY ) return false;
	_d.subVectors( end, root );
	const len = _d.length();
	if ( len < 1e-6 ) return false;
	_d.divideScalar( len );
	_c.copy( root ).addScaledVector( _d, _s.subVectors( mid, root ).dot( _d ) );
	_b.subVectors( mid, _c );
	const h = _b.length();
	if ( h < 1e-6 ) return false;
	_b.divideScalar( h );
	_s.crossVectors( _d, _b );
	const R = Math.hypot( _b.y, _s.y ), phi = Math.atan2( _s.y, _b.y );
	if ( R < 1e-6 ) return false;
	const c = ( floorY - _c.y ) / ( h * R );
	const off = c >= 1 ? 0 : Math.acos( Math.max( - 1, c ) );
	const a1 = wrapAngle( phi + off ), a2 = wrapAngle( phi - off ), th = Math.abs( a1 ) < Math.abs( a2 ) ? a1 : a2;
	mid.copy( _c ).addScaledVector( _b, h * Math.cos( th ) ).addScaledVector( _s, h * Math.sin( th ) );
	return true;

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

// Tube shape queries. A tube runs from p0 to p1 with a rounded rectangle
// section (hx along `side`, hz along axis x side, corner rc), scaled from k0
// to k1, and rounded caps of radius e0 and e1 beyond the ends.

/** Core half sizes and corner radius of the section at scale k, inset by d. */
export function roundRect( s, k, d ) {

	const r = Math.max( 0, k * s.rc - d );
	return [ Math.max( 0, k * s.hx - d - r ), Math.max( 0, k * s.hz - d - r ), r ];

}

/** Axis A, section axes S and D, straight length L of a tube. */
export function tubeFrame( s ) {

	const A = new Vector3().subVectors( s.p1, s.p0 ), L = A.length();
	A.divideScalar( L );
	const S = s.side.clone().addScaledVector( A, - s.side.dot( A ) ).normalize();
	return { A, S, D: new Vector3().crossVectors( A, S ), L };

}

/** Closest boundary point of a 2D rounded rectangle [cx, cz, r] to (x, z): [bx, bz, nx, nz]. */
function closest2D( [ cx, cz, r ], x, z ) {

	const qx = clamp( x, - cx, cx ), qz = clamp( z, - cz, cz ), dx = x - qx, dz = z - qz, l = Math.hypot( dx, dz );
	if ( l > 1e-9 ) return [ qx + r * dx / l, qz + r * dz / l, dx / l, dz / l ];
	const sx = x < 0 ? - 1 : 1, sz = z < 0 ? - 1 : 1;
	return cx - Math.abs( x ) < cz - Math.abs( z ) ? [ sx * ( cx + r ), z, sx, 0 ] : [ x, sz * ( cz + r ), 0, sz ];

}

/**
 * Closest point of a tube surface to q (same space as the tube). Writes the
 * point and the outward normal, returns the distance.
 */
export function closestOnTube( s, f, q, outP, outN ) {

	_d.subVectors( q, s.p0 );
	const a = _d.dot( f.A ), x = _d.dot( f.S ), z = _d.dot( f.D );
	if ( a >= 0 && a <= f.L ) {

		const c = closest2D( roundRect( s, lerp( s.k0, s.k1, a / f.L ), 0 ), x, z );
		outP.copy( s.p0 ).addScaledVector( f.A, a ).addScaledVector( f.S, c[ 0 ] ).addScaledVector( f.D, c[ 1 ] );
		outN.copy( f.S ).multiplyScalar( c[ 2 ] ).addScaledVector( f.D, c[ 3 ] );
		return outP.distanceTo( q );

	}

	// Caps: the inset end section grown by the cap radius.
	const end = a > f.L, k = end ? s.k1 : s.k0, e = Math.min( end ? s.e1 : s.e0, k * Math.min( s.hx, s.hz ) );
	const rr = roundRect( s, k, e ), out = Math.hypot( Math.max( 0, Math.abs( x ) - rr[ 0 ] ), Math.max( 0, Math.abs( z ) - rr[ 1 ] ) ) > rr[ 2 ];
	const c = out ? closest2D( rr, x, z ) : [ x, z ];
	outP.copy( s.p0 ).addScaledVector( f.A, end ? f.L : 0 ).addScaledVector( f.S, c[ 0 ] ).addScaledVector( f.D, c[ 1 ] );
	outN.subVectors( q, outP );
	if ( outN.lengthSq() < 1e-12 ) outN.copy( f.A ).multiplyScalar( end ? 1 : - 1 );
	outN.normalize();
	outP.addScaledVector( outN, e );
	return outP.distanceTo( q );

}

/**
 * Secant search of f(u) = 0 from u = 0, with u <= uMax and at most 6 calls.
 * Returns the best { u, e = f(u) } seen.
 */
export function secant( f, uMax = Infinity ) {

	let u0 = 0, e0 = f( 0 ), best = 0, bestE = e0, u1 = clamp( - e0, - 1, uMax );
	for ( let i = 0; i < 5 && Math.abs( bestE ) > 0.002; i ++ ) {

		const e1 = f( u1 ), de = e1 - e0, un = Math.abs( de ) > 1e-7 ? u1 - e1 * ( u1 - u0 ) / de : u1 - e1;
		if ( Math.abs( e1 ) < Math.abs( bestE ) ) { best = u1; bestE = e1; }
		u0 = u1; e0 = e1; u1 = clamp( un, - 1, uMax );

	}

	return { u: best, e: bestE };

}

/** Quaternion from Euler angles in YXZ order: yaw, then pitch, then roll. */
export function eulerQuat( x, y, z, out = new Quaternion() ) {

	return out.setFromEuler( _e.set( x, y, z, 'YXZ' ) );

}
