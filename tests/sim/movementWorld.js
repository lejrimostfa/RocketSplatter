// Test helpers for the mover: a hand built world, a recording bus and input.
// Not a test file (no .test.js suffix), the movement tests import it.

import { createBus } from '../../src/core/bus.js';
import { createMover } from '../../src/sim/movement.js';

const UP = { x: 0, y: 1, z: 0 };

/**
 * A world with a flat (or custom) ground and a list of colliders.
 * @param {{ surface?: string|((x:number,z:number)=>string), height?: (x:number,z:number)=>number, colliders?: any[] }} o
 */
export function makeWorld( o = {} ) {

	const surf = typeof o.surface === 'function' ? o.surface : () => o.surface ?? 'concrete';
	const height = o.height ?? ( () => 0 );
	return {
		colliders: o.colliders ?? [],
		groundAt( x, z ) {

			const e = 0.01, y = height( x, z );
			if ( ! o.height ) return { y, normal: UP, surface: surf( x, z ) };
			const dx = ( height( x + e, z ) - height( x - e, z ) ) / ( 2 * e );
			const dz = ( height( x, z + e ) - height( x, z - e ) ) / ( 2 * e );
			const l = Math.hypot( dx, 1, dz );
			return { y, normal: { x: - dx / l, y: 1 / l, z: - dz / l }, surface: surf( x, z ) };

		},
		segmentCast: () => null,
		setPlayerShape() {},
	};

}

/** Bus that records every movement event in order. */
export function recordingBus() {

	const bus = createBus();
	const log = [];
	for ( const t of [ 'footstep', 'slideStarted', 'slideMoved', 'slideEnded', 'vaultStarted', 'vaultEnded', 'playerContact', 'postureChanged',
		'jumpStarted', 'ladderGrabbed', 'ladderLeft', 'hiddenChanged', 'rustle' ] ) {

		bus.on( t, ( e ) => log.push( { type: t, ...e } ) );

	}

	return { bus, log, of: ( t ) => log.filter( ( e ) => e.type === t ) };

}

export function input( o = {} ) {

	return { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false, ...o };

}

/** A mover at `pos` looking along -Z, on a recording bus. */
export function setup( worldOpts = {}, pos = { x: 0, z: 0 }, params ) {

	const world = makeWorld( worldOpts );
	const rec = recordingBus();
	const mover = createMover( { id: 'p1', bus: rec.bus, world, params, start: { pos, yaw: 0 } } );
	return { world, rec, mover };

}

/** Steps `mover` for `seconds` at `dt` with a fixed input. Returns the step count. */
export function run( mover, seconds, inp, dt = 1 / 120, until ) {

	const n = Math.round( seconds / dt );
	for ( let i = 0; i < n; i ++ ) {

		mover.step( dt, typeof inp === 'function' ? inp( i ) : inp );
		if ( until && until( mover.state ) ) return i + 1;

	}

	return n;

}

export const SPRINT = input( { moveZ: 1, sprint: true } );
export const JOG = input( { moveZ: 1 } );
export const WALK = input( { moveZ: 0.5 } );
export const IDLE = input();
