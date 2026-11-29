// Helpers of the adult tests (the sentry automaton, ai/warden.js): a child record as the game sends it, a run
// loop that feeds frames to think() and moves the body (the kinematic mover
// of mockWorld.js, or the real mover), and the real village street.
// Not a test file: the adult tests import it.

import { createWarden } from '../../src/ai/warden.js';
import { makeRng } from '../../src/ai/botParams.js';
import { createWorld } from '../../src/sim/world.js';
import { createMover } from '../../src/sim/movement.js';
import { buildVillageColliders, groundHeight, groundSurface } from '../../src/game/village.js';
import { makeSelf, stepMover } from './mockWorld.js';

export const DT = 0.05;

export function kid( x, z, extra = {} ) {

	return { id: 'kid', pos: { x, y: 0, z }, vel: { x: 0, y: 0, z: 0 }, eyeHeight: 1.0, posture: 'stand', hidden: null, speed: 0, ...extra };

}

export function adult( world, o = {} ) {

	return createWarden( { id: 'mayor', world, route: o.route || [ { x: 0, z: 0, wait: 1000 } ], rng: makeRng( o.seed ?? 1 ), params: o.params, nav: o.nav } );

}

/**
 * Runs `seconds` of think(). frameOf( t, i, self ) gives the frame without t.
 * move: true for the kinematic mover, a real mover to step it, false to stand.
 * Returns the frames: { t, input, events, mode, pos }.
 */
export function run( a, self, frameOf, seconds, o = {} ) {

	const dt = o.dt ?? DT, t0 = o.t0 ?? 0, frames = [];
	const n = Math.round( seconds / dt );
	for ( let i = 0; i < n; i ++ ) {

		const t = t0 + i * dt;
		const s = o.mover ? o.mover.state : self;
		const out = a.think( dt, s, { t, child: null, sounds: [], evidence: [], ...( frameOf ? frameOf( t, i, s ) : {} ) } );
		if ( o.mover ) o.mover.step( dt, out.input );
		else if ( o.move !== false ) stepMover( self, out.input, dt );
		frames.push( { t, input: out.input, events: out.events, mode: a.state.mode, pos: { ...s.pos } } );
		if ( o.until && o.until( out, a, t ) ) break;

	}

	return frames;

}

export const allEvents = ( frames ) => frames.flatMap( ( f ) => f.events.map( ( e ) => ( { t: f.t, ...e } ) ) );
export const firstEvent = ( frames, type ) => allEvents( frames ).find( ( e ) => e.type === type );
export const hd = ( a, b ) => Math.hypot( a.x - b.x, a.z - b.z );

/** A standing body facing yaw at (x, z). */
export const standAt = ( x, z, yaw = 0 ) => makeSelf( x, z, { yaw } );

const E = 0.05;
export function villageGroundAt( x, z ) {

	const y = groundHeight( x, z );
	const dx = ( groundHeight( x + E, z ) - groundHeight( x - E, z ) ) / ( 2 * E );
	const dz = ( groundHeight( x, z + E ) - groundHeight( x, z - E ) ) / ( 2 * E );
	const l = Math.hypot( dx, 1, dz );
	return { y, normal: { x: - dx / l, y: 1 / l, z: - dz / l }, surface: groundSurface( x, z ) };

}

export function villageWorld() {

	return createWorld( { groundAt: villageGroundAt, colliders: buildVillageColliders() } );

}

/** A real mover in `world`, standing at (x, z). */
export function realMover( world, x, z, yaw = 0 ) {

	return createMover( { id: 'mayor', world, start: { pos: { x, z }, yaw } } );

}
