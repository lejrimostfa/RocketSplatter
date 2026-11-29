// Pose intents of the mannequin. Each family (stand, crouch, prone, slide,
// knee slide, vault, air) writes a flat spec: pelvis place and angles, spine
// angles, foot targets and knee poles, arm poles and a few weights. Family
// weights follow the mover state over about 0.2 s and the specs are blended
// linearly. mannequin.js turns the blended spec into bones (FK, IK, marker).
// Body space: origin at the feet, -Z forward, +X right. Lean forward is a
// negative X angle, a roll that tips the top to the right is negative Z.
// Event bus: none. Reads the MoverState only.

import { Vector3, Quaternion } from 'three/webgpu';
import { REST, LEN } from './mannequinGeometry.js';
import { clamp, lerp, smooth, follow, eulerQuat } from './mannequinIK.js';

const PI = Math.PI;
const KEYS = [ 'pelvis', 'pelvisRot', 'belly', 'chest', 'chestShift', 'head', 'footL', 'footR', 'poleL', 'poleR', 'footRotL', 'footRotR', 'armPoleL', 'armPoleR', 'misc', 'extra', 'eye' ];
/**
 * Offsets into a spec. misc = [ carry, plant, chestKnob ], extra = [ blade,
 * markerRoll, feetFollow ], eye = [ offset of the eye target, 0, 0 ].
 */
export const O = Object.fromEntries( KEYS.map( ( k, i ) => [ k, i * 3 ] ) );
export const SPEC_SIZE = KEYS.length * 3;
export const FAMILIES = [ 'stand', 'crouch', 'prone', 'slide', 'knee', 'vault', 'air' ];
const BLEND_TAU = 0.07;
// Crouch: pelvis set back (m), forward pitch of the hips and of each spine
// segment (rad). Sitting back with a fairly upright trunk puts the eye
// between the feet and the knees ahead of it, so a player looking down
// sees them. A trunk pitched 0.95 rad put the eye 45 cm ahead of the
// pelvis and ahead of the knees: off balance, and no body in view.
export const CROUCH = { back: 0.2, hip: 0.2, spine: 0.15 };
const _q = new Quaternion(), _v = new Vector3();

const put = ( s, k, x, y, z ) => { s[ O[ k ] ] = x; s[ O[ k ] + 1 ] = y; s[ O[ k ] + 2 ] = z; };
const sideKey = ( k, side ) => k + ( side < 0 ? 'L' : 'R' );

/** Which family the state asks for. */
export function familyOf( st, alive ) {

	if ( st.mode === 'vault' ) return 'vault';
	if ( st.mode === 'air' ) return 'air';
	if ( alive && st.mode === 'slide' ) return 'slide';
	if ( alive && st.mode === 'kneeSlide' ) return 'knee';
	if ( ! alive ) return 'stand';
	return st.posture === 'prone' ? 'prone' : st.posture === 'crouch' ? 'crouch' : 'stand';

}

/** Hip joint of one side for a pelvis placed at (pos, euler rot). */
function hipAt( s, side, out ) {

	const o = O.pelvisRot, h = REST[ sideKey( 'thigh', side ) ];
	eulerQuat( s[ o ], s[ o + 1 ], s[ o + 2 ], _q );
	out.copy( h ).sub( REST.pelvis ).applyQuaternion( _q );
	return out.add( _v.set( s[ O.pelvis ], s[ O.pelvis + 1 ], s[ O.pelvis + 2 ] ) );

}

/**
 * A kneeling leg: knee on the ground at height ky along the horizontal
 * (dx, dz), shin along (sx, sz) on the ground. Writes the foot target and a
 * pole that makes the IK land the knee there.
 */
function kneel( s, side, dx, dz, sx, sz, ky ) {

	const h = hipAt( s, side, new Vector3() ), dy = h.y - ky;
	const f = Math.sqrt( Math.max( 0, LEN.thigh * LEN.thigh - dy * dy ) ) / Math.hypot( dx, dz );
	const k = new Vector3( h.x + dx * f, ky, h.z + dz * f ), l = LEN.shin / Math.hypot( sx, sz );
	const a = new Vector3( k.x + sx * l, ky, k.z + sz * l );
	const pole = k.clone().sub( h.clone().add( a ).multiplyScalar( 0.5 ) );
	put( s, sideKey( 'foot', side ), a.x, a.y, a.z );
	put( s, sideKey( 'pole', side ), pole.x, pole.y, pole.z );

}

function common( s, x ) {

	s.fill( 0 );
	for ( const side of [ - 1, 1 ] ) {

		put( s, sideKey( 'pole', side ), side * 0.1, 0, - 1 );
		put( s, sideKey( 'armPole', side ), side * 0.6, - 1, 0.2 );

	}

	put( s, 'chestShift', x.contact.x, 0, x.contact.z );
	s[ O.chest + 2 ] = x.contact.roll;

}

/**
 * Stand and crouch (c = 1) locomotion. Footfalls come at multiples of PI of
 * state.stride: R at 0, L at PI. A foot is planted for `duty` of its cycle
 * and sweeps back by the distance the body travels meanwhile, landing near
 * the hip and pushing off behind with the heel up. It swings forward in an
 * arc that grows with speed.
 */
function gait( s, x, c ) {

	common( s, x );
	const { amp, phase: ph, speed, run, p } = x;
	const duty = lerp( 0.55, 0.32, run ), step = p.stepBase + p.stepPerSpeed * speed;
	const travel = Math.min( 2 * duty * step, 0.88 + 0.25 * c ) * amp;
	const lift = Math.min( 0.3, 0.05 + 0.045 * speed ) * ( 1 - 0.5 * c ) * amp;
	for ( const side of [ - 1, 1 ] ) {

		const u = ( ( ( ph - ( side < 0 ? PI : 0 ) ) / ( 2 * PI ) ) % 1 + 1 ) % 1;
		let off, y, pitch;
		if ( u < duty ) {

			const q = u / duty, heel = smooth( 0.55, 1, q ) * amp;
			off = 0.38 - q; y = 0.085 + 0.08 * heel; pitch = - 0.5 * heel;

		} else {

			const q = ( u - duty ) / ( 1 - duty );
			off = smooth( 0, 1, q ) - 0.62;
			y = 0.085 + ( 0.08 * ( 1 - smooth( 0, 0.4, q ) ) + Math.sin( PI * q ) * lift / Math.max( amp, 1e-3 ) ) * amp;
			pitch = lerp( - 0.5, 0.15, smooth( 0, 1, q ) ) * amp;

		}

		put( s, sideKey( 'foot', side ), side * ( p.footOffset + 0.05 * c ) + x.dirX * off * travel, y, ( side < 0 ? - 0.12 : 0.08 ) * c - x.dirZ * off * travel );
		put( s, sideKey( 'footRot', side ), pitch, 0, 0 );

	}

	// The eye dips a little at each footfall (the pelvis follows), within 2.2 cm.
	s[ O.eye ] = - ( 0.008 + 0.014 * run ) * amp * ( 1 + Math.cos( 2 * ph ) ) / 2;
	const fwd = clamp( 0.035 * speed + 0.03 * x.az, - 0.15, 0.4 ), roll = clamp( - 0.025 * x.ax, - 0.15, 0.15 );
	put( s, 'pelvis', x.lean * 0.08, 0.99 - 0.45 * c, CROUCH.back * c );
	put( s, 'pelvisRot', - 0.1 * fwd - CROUCH.hip * c, 0.12 * Math.sin( ph ) * amp * run, roll * 0.5 );
	put( s, 'belly', - 0.45 * fwd - CROUCH.spine * c, 0, roll * 0.5 - 0.15 * x.lean );
	s[ O.chest ] = - 0.45 * fwd - CROUCH.spine * c;
	s[ O.chest + 2 ] += - 0.2 * x.lean;
	s[ O.extra ] = - 0.4 * ( 1 - x.carry );
	put( s, 'head', 0, 0, 0.2 * x.lean );
	s[ O.misc ] = x.carry;

}

/** Airborne: knees drawn up a little, feet hang from the pelvis. */
function air( s, x ) {

	gait( s, { ...x, amp: 0, speed: 0, run: 0 }, 0 );
	for ( const side of [ - 1, 1 ] ) put( s, sideKey( 'foot', side ), side * 0.12, 0.3 + ( side < 0 ? 0.08 : 0 ), - 0.08 );
	s[ O.extra + 2 ] = 1;

}

/** Flat on the belly, propped on the elbows. Crawl alternates knees and elbows. */
function prone( s, x ) {

	common( s, x );
	const sn = Math.sin( x.phase ) * x.amp;
	put( s, 'pelvis', 0, 0.14, 0 );
	put( s, 'pelvisRot', - PI / 2, 0.08 * sn, 0 );
	put( s, 'belly', 0.15, 0.05 * sn, 0 );
	s[ O.chest ] = 0.3;
	s[ O.chest + 1 ] = 0.08 * sn;
	for ( const side of [ - 1, 1 ] ) {

		const draw = Math.max( 0, side < 0 ? sn : - sn );
		put( s, sideKey( 'foot', side ), side * ( 0.13 + 0.22 * draw ), 0.1, 0.905 - 0.4 * draw );
		put( s, sideKey( 'pole', side ), side * draw * 2, - 1 + 0.8 * draw, 0 );
		put( s, sideKey( 'footRot', side ), - 2.8, 0, side * 0.3 * draw );
		put( s, sideKey( 'armPole', side ), side * 0.7, - 1, ( side < 0 ? 0.4 : - 0.4 ) * sn );

	}

	s[ O.misc + 2 ] = 1;
	// The marker rolls from one elbow to the other with the crawl, so the
	// arms are seen to work. A roll about the bore does not move the aim.
	put( s, 'extra', - 0.35, - 0.5 + 0.3 * sn, 0 );

}

/** Hip slide: left leg straight ahead, right leg folded under it, torso back. */
function slide( s, x ) {

	common( s, x );
	put( s, 'pelvis', 0, 0.16, 0.05 );
	put( s, 'pelvisRot', 1.0, 0, - 0.2 );
	put( s, 'belly', - 0.1, 0, 0.1 );
	s[ O.chest ] = - 0.1;
	const h = hipAt( s, - 1, new Vector3() );
	put( s, 'footL', h.x - 0.02, 0.09, h.z - ( LEN.thigh + LEN.shin ) * 0.96 );
	put( s, 'poleL', 0, 1, - 0.2 );
	put( s, 'footRotL', 1.2, 0, 0 );
	kneel( s, 1, 0.55, - 0.83, - 0.9, 0.43, 0.07 );
	put( s, 'footRotR', - 0.3, 1.2, 0 );
	s[ O.misc + 2 ] = 1;
	s[ O.extra ] = - 0.3;

}

/** Knee slide: both knees on the ground, shins back, torso upright. */
function knee( s, x ) {

	common( s, x );
	put( s, 'pelvis', 0, 0.24, 0.02 );
	put( s, 'pelvisRot', - 0.15, 0, 0 );
	put( s, 'belly', 0.08, 0, 0 );
	s[ O.chest ] = 0.05;
	for ( const side of [ - 1, 1 ] ) {

		kneel( s, side, side * 0.15, - 1, side * 0.03, 1, 0.075 );
		put( s, sideKey( 'footRot', side ), - 2.6, 0, 0 );

	}

	s[ O.extra ] = - 0.4;

}

/**
 * Speed vault along vault.t: the left hand plants, the hips turn and both
 * legs tuck up to the right, then reach down to land. The feet hang from
 * the pelvis (mannequin.js moves the eye target onto the body's own arc).
 */
function vault( s, x ) {

	common( s, x );
	const t = x.vaultT, tuck = smooth( 0.08, 0.35, t ) * ( 1 - smooth( 0.65, 0.92, t ) );
	const plant = x.plantPoint ? smooth( 0, 0.12, t ) * ( 1 - smooth( 0.55, 0.72, t ) ) : 0;
	// While the hand bears the weight the body lies on its side over it: the
	// trunk tips toward the planted left hand and the legs reach out to the
	// right, long and near level, the lower one a little bent.
	const side = tuck * ( x.plantPoint ? 1 : 0.4 );
	put( s, 'pelvis', 0.18 * side, 0.99, 0 );
	put( s, 'pelvisRot', - 0.15 * tuck, - 0.35 * tuck, 0.8 * side );
	put( s, 'belly', - 0.15 * tuck, 0.15 * tuck, 0.25 * side );
	put( s, 'chest', - 0.2 * tuck, 0.2 * tuck, 0.3 * side );
	put( s, 'footL', lerp( - 0.11, 0.85, tuck ), lerp( 0.085, 0.62, tuck ), lerp( 0, 0.12, tuck ) );
	put( s, 'footR', lerp( 0.11, 1.0, tuck ), lerp( 0.085, 0.82, tuck ), lerp( 0, - 0.08, tuck ) );
	for ( const k of [ - 1, 1 ] ) {

		put( s, sideKey( 'pole', k ), lerp( k * 0.1, 0.1, tuck ), 0.3 * tuck, - 1 );
		put( s, sideKey( 'footRot', k ), - 0.1 * tuck, - 0.4 * tuck, 1.2 * side );

	}

	put( s, 'misc', 1, plant, 0 );
	put( s, 'extra', 0, 0, 1 );

}

/**
 * The mover lifts the feet over the barrier and keeps the standing eye, so
 * its eye passes about 1.7 m above the barrier top: no hand could plant.
 * The body follows its own arc instead, from the ground eye height to a
 * crest 0.85 m above the barrier top. Returns the offset from st.eyeHeight.
 */
export function vaultEye( st, p ) {

	const v = st.vault, e = st.eyeHeight ?? p.eye.stand, t = clamp( v.t ?? 0, 0, 1 );
	if ( ! v.from || ! v.to ) return 0;
	const ground = v.from.y + ( v.to.y - v.from.y ) * t, mid = ( v.from.y + v.to.y ) / 2;
	const rise = clamp( ( v.top ?? mid ) + 0.85 - ( mid + e ), - 0.15, 0.5 );
	return ground + rise * Math.sin( PI * t ) - st.pos.y;

}

const BUILD = { stand: ( s, x ) => gait( s, x, 0 ), crouch: ( s, x ) => gait( s, x, 1 ), prone, slide, knee, vault, air };

/** Per mannequin blend state: family weights, one spec per family, the blended spec. */
export function createPoser( params ) {

	const w = Object.fromEntries( FAMILIES.map( ( f ) => [ f, 0 ] ) );
	const specs = Object.fromEntries( FAMILIES.map( ( f ) => [ f, new Float32Array( SPEC_SIZE ) ] ) );
	const out = new Float32Array( SPEC_SIZE );
	const blend = { dead: 0, travel: 0, first: true };
	return {
		weights: w, blend, out,
		/** x: per frame context built by mannequin.js. Returns the blended spec. */
		update( st, dt, x ) {

			const target = familyOf( st, x.alive ), k = blend.first ? 1 : follow( BLEND_TAU, dt );
			blend.first = false;
			let sum = 0;
			for ( const f of FAMILIES ) {

				w[ f ] += ( ( f === target ? 1 : 0 ) - w[ f ] ) * k;
				sum += w[ f ];

			}

			out.fill( 0 );
			x.p = params;
			for ( const f of FAMILIES ) {

				if ( w[ f ] < 1e-3 ) continue;
				BUILD[ f ]( specs[ f ], x );
				const a = w[ f ] / sum, s = specs[ f ];
				for ( let i = 0; i < SPEC_SIZE; i ++ ) out[ i ] += a * s[ i ];

			}

			return out;

		},
	};

}
