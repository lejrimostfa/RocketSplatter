// The mannequin's arms (game/mannequin.js solve): the marker held in both hands, a pod loaded
// from the pack, or two empty hands that hang and swing with the walk.
//   arm( k, target, free, search )  one arm to its wrist target: shoulder, elbow, forearm roll
//   holdMarker( spec, ctx, aimPitch, yawRel, twist, dead )  the marker from the aim, both hands on it
//   hang( ctx )  no marker (opts.unarmed: levels/staff.js): each arm hangs from its shoulder
//   avoid( test, st, yaw )  cover the elbow search keeps out of (markerClearance.js), or null
//   commit()  keeps this frame's elbows and wrist twists for the next frame
// It writes the arm bones into the solver's P and Q, and shares its scratch vectors.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { REST, LEN, ARMS, EYE } from './mannequinGeometry.js';
import { aimQuaternion } from './mannequinIK.js';
import { O } from './mannequinPose.js';
import { bestElbow, shareTwist, hingeFrames, ELBOW_SEARCH } from './armTwist.js';

// Share of the hand's roll the forearm bone takes (armTwist.js). The wrist keeps the rest.
const FOREARM_ROLL = 0.5;
// Each hand on its grip also picks its elbow, but a raised elbow costs:
// the arm hangs unless the wrist needs it up. On the left LIFT fades out
// while the hand loads a pod, which keeps the loading arm as measured.
const LIFT = 6, GRIP_ELBOW = { ...ELBOW_SEARCH }, RIGHT_ELBOW = { ...ELBOW_SEARCH, lift: LIFT };
const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const BACK = V( 0, 0, 1 ), Y_AXIS = V( 0, 1, 0 );
const ARM_LENS = [ LEN.upperArm, LEN.lowerArm ];
const EYE_LOCAL = EYE.clone().sub( REST.head ), _eyeBody = new THREE.Vector3();

/**
 * @param {object} o
 * @param {object} o.P  bone positions in body space, by name; o.Q their rotations (the solver's, written here)
 * @param {object} o.t  the solver's scratch { q, v, v2 }; o.tmp its scratch { w, pole, p, hd, straight }
 * @param {object} o.hold  the marker hold (markerModel.js createMarkerHold); o.M the marker's { pos, q }
 * @param {object} o.ho  the hold's state (offsets, unarmed), filled here for hold.place
 * @param {boolean} o.hideHead  first person: the hold's sight sits lower
 * @param {( k: string, out ) => THREE.Vector3} o.vec  a vector of the current pose spec
 * @param {Function} o.chain  the solver's two bone chain (IK, floor, rotations)
 */
export function createArmSolver( { P, Q, t, tmp, hold, M, ho, hideHead, vec, chain } ) {

	// Loading a pod: where the left hand finds one on the pack (pack frame),
	// and how far it swings out around the flank on the way to the hopper.
	const POD_AT = V( - 0.2, 0.02, 0.08 ), SWING = V( - 0.12, 0, - 0.05 ), ld = { pour: V(), pack: V(), q: new THREE.Quaternion() };

	// A hand that cannot reach its target brings its shoulder toward it first,
	// as the shoulder blade does, by up to REACH_MORE. Then the two bone IK.
	// The arms are the generated body's, 8 cm shorter than the grips were
	// laid out for: holding at 40 degrees up or down, sighting or leaning,
	// the left shoulder comes 5 to 9 cm forward.
	// The hand's rotation Q[ 'hand' + k ] is set before. `free` 0..1 moves the
	// elbow toward where the forearm lines up with the hand (armTwist.js):
	// used while the left hand loads a pod, far from its grip. Then the
	// forearm takes its share of the hand's roll.
	// The memories of the frame before (elbow chosen, twist of the wrist). The
	// eye fit solves several times a frame: each pass reads `was`, writes
	// `now`, and pose() commits once the frame is solved.
	// The elbow search reads cover through this: body frame to world, then the test.
	const avoidCtx = { test: null, st: null, yaw: 0 }, avoidPt = V();
	const avoidElbow = ( e ) => avoidCtx.test( avoidCtx.st.pos, avoidPt.copy( e ).applyAxisAngle( Y_AXIS, avoidCtx.yaw ).add( avoidCtx.st.pos ) );
	const REACH_MORE = 0.1, mem2 = Object.fromEntries( [ 'L', 'R' ].map( ( k ) => [ k, { was: V(), now: V(), on: false, next: false, twist: null, twistNow: null } ] ) );
	const commit = () => { for ( const m of Object.values( mem2 ) ) { m.was.copy( m.now ); m.on = m.next; m.twist = m.twistNow; } };
	const avoid = ( test, st, yaw ) => {

		Object.assign( avoidCtx, { test, st, yaw } );
		GRIP_ELBOW.avoid = RIGHT_ELBOW.avoid = avoidCtx.test ? avoidElbow : null;

	};
	const arm = ( k, target, free = 0, search = ELBOW_SEARCH ) => {

		const sh = P[ 'upperArm' + k ], short = sh.distanceTo( target ) - ( ARM_LENS[ 0 ] + ARM_LENS[ 1 ] ) * 0.999;
		if ( short > 0 ) sh.add( tmp.p.subVectors( target, sh ).setLength( Math.min( short, REACH_MORE ) ) );
		vec( 'armPole' + k, tmp.pole ).applyQuaternion( Q.chest );
		if ( free > 0 ) {

			const len = tmp.pole.length() || 1, m = mem2[ k ];
			m.next = false;
			if ( bestElbow( sh, target, ARM_LENS[ 0 ], ARM_LENS[ 1 ], Q[ 'hand' + k ], ARMS[ k ].d, BACK, m.on ? m.was : null, tmp.straight, m.twist, search ) ) {

				m.now.copy( tmp.straight ); m.next = true;
				// The pole toward that elbow, from the middle of shoulder and wrist.
				tmp.hd.addVectors( sh, target ).multiplyScalar( 0.5 );
				tmp.pole.multiplyScalar( 1 / len ).lerp( tmp.straight.sub( tmp.hd ).normalize(), free );

			}

		} else mem2[ k ].next = false;

		chain( sh, P[ 'lowerArm' + k ], P[ 'hand' + k ], ARM_LENS, target,
			tmp.pole, 0.05, [ ARMS[ k ].d, ARMS[ k ].d ], BACK, Q[ 'upperArm' + k ], Q[ 'lowerArm' + k ] );
		// Rolls from the elbow's hinge, then the forearm's share of the hand's roll.
		hingeFrames( sh, P[ 'lowerArm' + k ], P[ 'hand' + k ], ARMS[ k ].d, BACK, tmp.pole, Q[ 'upperArm' + k ], Q[ 'lowerArm' + k ] );
		mem2[ k ].twistNow = shareTwist( Q[ 'lowerArm' + k ], Q[ 'hand' + k ], ARMS[ k ].d, FOREARM_ROLL, mem2[ k ].twist );

	};

	/** Marker from the aim, right hand on its grip (the marker follows if out of reach), then the left hand. */
	function holdMarker( spec, ctx, aimPitch, yawRel, twist, dead ) {

		// offsets.rest keeps a prone marker above the gaze (bodycam.js); the head still looks down.
		const plant = spec[ O.misc + 1 ];
		Object.assign( ho, { shoulder: P.upperArmR, chestP: P.chest, chestQ: Q.chest, aimPitch: aimPitch + ( ho.offsets?.rest || 0 ), yawRel, twist, carry: spec[ O.misc ], out: dead, high: hideHead ? 0 : 1, roll: spec[ O.extra + 1 ], eye: _eyeBody.copy( EYE_LOCAL ).applyQuaternion( Q.head ).add( P.head ) } );
		const w = hold.grip( 'R', hold.place( M, ho ), P.upperArmR, tmp.w, Q.handR ) && tmp.w; // Q.handR from M.q only: the shift below does not change it
		arm( 'R', w, 1, RIGHT_ELBOW );
		M.pos.add( t.v.subVectors( P.handR, w ) );
		hold.grip( 'L', M, P.upperArmL, tmp.w, Q.handL );
		if ( plant > 0 ) tmp.w.lerp( hold.plantWrist( ctx.plantPoint, t.v ), plant );
		// Loading (reloadAnim.js): the left hand leaves the marker for the pack
		// (at 0), then holds the pod over the hopper (at 1) and tips it.
		const load = ctx.reload?.reach > 0 ? ctx.reload : null;
		if ( load ) {

			hold.pourGrip( M, load.tilt, ld.pour, ld.q, P.upperArmL );
			ld.pack.copy( POD_AT ).applyQuaternion( Q.pack ).add( P.pack ).lerp( ld.pour, load.at );
			ld.pack.add( t.v.copy( SWING ).applyQuaternion( Q.chest ).multiplyScalar( Math.sin( Math.PI * load.at ) ) );
			tmp.w.lerp( ld.pack, load.reach );

		}

		if ( plant > 0 ) Q.handL.slerp( hold.plantQ, plant );
		if ( load ) Q.handL.slerp( t.q.copy( Q.pack ).slerp( ld.q, load.at ), load.reach );
		GRIP_ELBOW.lift = LIFT * ( 1 - Math.min( 1, ( load?.reach ?? 0 ) * 2.5 ) );
		arm( 'L', tmp.w, 1, GRIP_ELBOW );

	}

	// A body with no marker (opts.unarmed: levels/staff.js): each arm hangs from its shoulder, the palm to
	// the thigh, and swings with the walk, one against the other. ctx.reach (mannequin.js pose, opts.reach)
	// takes a hand from there toward a wrist target and a hand rotation, by its weight.
	function hang( ctx ) {

		for ( const k of [ 'L', 'R' ] ) {

			const s = k === 'L' ? - 1 : 1, swing = Math.sin( ctx.phase + ( s > 0 ? Math.PI : 0 ) ) * 0.2 * ctx.amp;
			t.v2.set( s * 0.06, - 1, - 0.06 - swing ).normalize();
			tmp.w.copy( P[ 'upperArm' + k ] ).addScaledVector( t.v2, ( ARM_LENS[ 0 ] + ARM_LENS[ 1 ] ) * 0.97 );
			aimQuaternion( ARMS[ k ].d, ARMS[ k ].palm, t.v2, t.v.set( - s, 0, 0 ), Q[ 'hand' + k ] );
			const r = ctx.reach?.[ k ];
			if ( r && r.w > 0 ) { tmp.w.lerp( r.at, r.w ); Q[ 'hand' + k ].slerp( r.q, r.w ); }
			arm( k, tmp.w );

		}

	}

	return { arm, holdMarker, hang, avoid, commit };

}
