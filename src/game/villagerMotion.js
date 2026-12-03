// How a clip-driven body (villager.js) carries itself between its clips.
//   The turn  the brain turns the gaze at a constant rate. The body follows
//             it on a damped spring, so it starts and ends a turn slowly.
//             The head and the spine take the gap: he looks first, then the
//             body comes round. While it turns on the spot the Walk clip is
//             mixed in, so the feet step.
//   The pace  Idle, Walk and Run are mixed by speed with weights that move
//             smoothly: no cut at a threshold, and a start or a stop passes
//             through a short, slow walk.
// Event bus: none. villager.js calls turn() before the mixer and look() after it.

import * as THREE from 'three/webgpu';
import { damp, follow, smooth, clamp } from './mannequinIK.js';

const wrap = ( a ) => Math.atan2( Math.sin( a ), Math.cos( a ) );
const UP = new THREE.Vector3( 0, 1, 0 );
const _pq = new THREE.Quaternion(), _q = new THREE.Quaternion(), _t = new THREE.Quaternion();

export const CARRIAGE = {
	turnTime: 0.14, // s, damp time of the body behind the gaze
	lookMax: 1.1, // rad the head and spine may turn away from the body
	share: [ 0.4, 0.25, 0.15, 0.1, 0.1 ], // of the gap: head, neck, then down the spine
	stepFrom: 0.5, stepFull: 2.4, stepWeight: 0.6, // rad/s of turn at which the feet start to step, and step fully
	fade: 0.1, // s, time constant of the clip weights
};

/**
 * The body yaw behind a gaze, and the head that leads it.
 * @param {THREE.Object3D} model  the skinned body; its chain Head .. Hips is found by name
 */
export function createCarriage( model, params = {} ) {

	const P = { ...CARRIAGE, ...params };
	// The chain from the head down: each bone takes its share of the gap.
	const chain = [];
	for ( let b = model.getObjectByName( 'Head' ); b && b.isBone && chain.length < P.share.length; b = b.parent ) { if ( /hips/i.test( b.name ) ) break; chain.push( { bone: b, left: new THREE.Quaternion(), base: new THREE.Quaternion(), on: false } ); }
	const s = { x: 0, v: 0 };
	let gaze = 0, first = true, rate = 0;

	return {
		/** The body yaw for a gaze `yaw`. Call once per frame. */
		turn( dt, yaw ) {

			if ( first ) { gaze = s.x = yaw; s.v = 0; first = false; }
			gaze += wrap( yaw - gaze );
			const was = s.x;
			damp( s, gaze, P.turnTime, dt );
			// A gaze that runs away drags the body: the neck has its limit.
			if ( Math.abs( gaze - s.x ) > P.lookMax ) s.x = gaze - Math.sign( gaze - s.x ) * P.lookMax;
			if ( dt > 0 ) rate += ( ( s.x - was ) / dt - rate ) * follow( 0.08, dt );
			return s.x;

		},
		/** How fast the body turns, rad/s. */
		get rate() { return rate; },
		/** 0..1: how much the feet should step for this turn. */
		get step() { return smooth( P.stepFrom, P.stepFull, Math.abs( rate ) ) * P.stepWeight; },
		/** After the mixer: the head and spine turn toward the gaze. `amount` 0..1 fades it (a body busy with its hands). */
		look( amount = 1 ) {

			const gap = clamp( gaze - s.x, - P.lookMax, P.lookMax ) * amount;
			for ( let i = chain.length - 1; i >= 0; i -- ) {

				const c = chain[ i ], b = c.bone;
				// A bone no clip writes keeps what was left on it: start again from its own pose.
				if ( c.on && b.quaternion.equals( c.left ) ) b.quaternion.copy( c.base ); else c.base.copy( b.quaternion );
				b.parent.updateWorldMatrix( true, false );
				b.parent.getWorldQuaternion( _pq );
				// A turn about the world's up, written in the parent's frame.
				_q.setFromAxisAngle( UP, gap * P.share[ i ] );
				_t.copy( _pq ).invert().multiply( _q ).multiply( _pq );
				b.quaternion.premultiply( _t );
				c.left.copy( b.quaternion ); c.on = true;

			}

		},
		reset() { first = true; rate = 0; },
	};

}

/**
 * Weights of Idle, Walk and Run for a speed and a turn, that move smoothly.
 * @param {{ walk:number, run:number }} pace  m/s the clips are made for
 * @param {number} runFrom  m/s above which he runs
 */
export function createPaceMix( pace, runFrom, fade = CARRIAGE.fade ) {

	const w = { idle: 1, walk: 0, run: 0, walkScale: 1, runScale: 1 };
	return {
		w,
		update( dt, speed, step = 0 ) {

			const move = smooth( 0.08, 0.45, speed ), run = smooth( runFrom - 0.4, runFrom + 0.4, speed );
			const walk = Math.max( move * ( 1 - run ), step * ( 1 - move ) ), k = follow( fade, dt );
			w.walk += ( walk - w.walk ) * k;
			w.run += ( move * run - w.run ) * k;
			w.idle = clamp( 1 - w.walk - w.run, 0, 1 );
			// The clip keeps pace with the ground. Turning on the spot, the steps are short and unhurried.
			w.walkScale = speed > 0.3 ? clamp( speed / pace.walk, 0.55, 1.6 ) : 0.8;
			w.runScale = clamp( speed / pace.run, 0.75, 1.9 );
			return w;

		},
	};

}
