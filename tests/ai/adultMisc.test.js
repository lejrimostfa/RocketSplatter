// A minute of mixed stimuli on the real village street with the real mover:
// he never crouches, goes prone, slides, vaults, jumps or climbs, never goes
// into the ditch, says at most one line per lineGap, is deterministic with
// the seed, and think() costs under 0.1 ms on average.
import { describe, it, expect } from 'vitest';
import { makeRng } from '../../src/ai/botParams.js';
import { createAdult } from '../../src/ai/adult.js';
import { wrapAngle } from '../../src/ai/aiming.js';
import { villageWorld, realMover, kid } from './adultWorld.js';

const SPOTS = [ [ - 1, 8 ], [ 0.5, 2 ], [ - 2, - 6 ], [ - 4.7, 3 ], [ 2.2, - 10 ], [ - 6.5, - 10 ], [ 3.7, 1.5 ], [ - 6.2, 1.6 ], [ 1.5, - 4 ] ];
const NAV = {
	nodes: [
		{ id: 'door', x: 3.64, z: 1.0 }, { id: 'gateIn', x: 3.64, z: 2.25 }, { id: 'gateOut', x: 2.3, z: 2.25 },
		{ id: 'street', x: 0.5, z: 2.25 }, { id: 'south', x: 0.5, z: 8 }, { id: 'north', x: - 0.8, z: - 9, exit: true },
		{ id: 'carEnd', x: 1.8, z: - 7, hide: true }, { id: 'slab', x: - 3.2, z: - 1, exit: true }, { id: 'hedgeN', x: - 5, z: 1.6, hide: true },
	],
	links: [ [ 'door', 'gateIn' ], [ 'gateIn', 'gateOut' ], [ 'gateOut', 'street' ], [ 'street', 'south' ], [ 'street', 'north' ],
		[ 'street', 'carEnd' ], [ 'street', 'slab' ], [ 'slab', 'hedgeN' ] ],
};

/** 60 s of a wandering child, noises and marks. Returns what came out and the time spent in think(). */
function minute( seed, { timed = false, seconds = 60 } = {} ) {

	const world = villageWorld();
	const mover = realMover( world, 0.8, 1.0, 0 );
	const a = createAdult( { id: 'mayor', world, nav: NAV, rng: makeRng( seed ),
		route: [ { x: 0.8, z: 1.0, wait: 2 }, { x: 0.5, z: 8, wait: 3, face: Math.PI }, { x: - 0.8, z: - 9, wait: 2 } ] } );
	const r = makeRng( 99 ), dt = 1 / 60, n = Math.round( seconds / dt );
	const child = kid( - 1, 12 );
	let goal = SPOTS[ 0 ], spent = 0;
	const out = [], evidence = [];
	for ( let i = 0; i < n; i ++ ) {

		const t = i * dt;
		// The child walks between spots, sometimes crouched, hidden in the hedge near it.
		const dx = goal[ 0 ] - child.pos.x, dz = goal[ 1 ] - child.pos.z, d = Math.hypot( dx, dz );
		if ( d < 0.2 ) goal = SPOTS[ Math.floor( r() * SPOTS.length ) ];
		else { child.pos.x += dx / d * 2.5 * dt; child.pos.z += dz / d * 2.5 * dt; }
		child.posture = Math.floor( t / 7 ) % 3 === 1 ? 'crouch' : 'stand';
		child.hidden = Math.hypot( child.pos.x + 6.2, child.pos.z - 1.6 ) < 0.5 ? 'hedgeNeighbour' : null;
		const sounds = i % 70 === 0 ? [ { kind: r() < 0.5 ? 'impact' : 'footstep', point: { x: child.pos.x + r() - 0.5, y: 0.2, z: child.pos.z }, loudness: 4 + 20 * r() } ] : [];
		if ( i === 600 ) evidence.push( { id: 'p1', kind: 'paint', point: { x: 0.45, y: 0.9, z: - 1.78 }, t, colliderId: 'car' } );
		if ( i % 300 === 0 ) evidence.push( { id: 'f' + i, kind: 'footprint', point: { x: child.pos.x, y: 0, z: child.pos.z }, t, colliderId: 'ground' } );
		if ( i === 1800 ) evidence.push( { id: 'w1', kind: 'wet', point: { x: 2, y: 0.12, z: 4 }, t } );
		const frame = { t, child: t > 3 ? { ...child, pos: { ...child.pos } } : null, sounds, evidence };
		const t0 = timed ? performance.now() : 0;
		const o = a.think( dt, mover.state, frame );
		if ( timed ) spent += performance.now() - t0;
		mover.step( dt, o.input );
		out.push( { t, input: o.input, events: o.events, mode: a.state.mode, y: mover.state.pos.y, mmode: mover.state.mode } );

	}

	return { out, spent, n, a };

}

describe( 'a minute of mixed stimuli', () => {

	it( 'never crouches, goes prone, slides, vaults, jumps or climbs, never enters the ditch', () => {

		const { out } = minute( 3 );
		for ( const f of out ) {

			const i = f.input;
			expect( i.crouch || i.prone || i.slide || i.vault || i.jump || i.autoVault, `t ${ f.t }` ).toBe( false );
			expect( i.lean ).toBe( 0 );
			expect( [ 'ground' ] ).toContain( f.mmode );
			expect( f.y ).toBeGreaterThan( - 0.6 );

		}

		// The head turns no faster than turnRateDeg.
		const cap = 220 * Math.PI / 180 / 60 + 1e-9;
		for ( let k = 1; k < out.length; k ++ ) expect( Math.abs( wrapAngle( out[ k ].input.yaw - out[ k - 1 ].input.yaw ) ) ).toBeLessThanOrEqual( cap );
		// The minute was not a quiet one.
		const types = new Set( out.flatMap( ( f ) => f.events.map( ( e ) => e.type ) ) );
		for ( const t of [ 'heard', 'sawEvidence', 'sawChild', 'modeChanged', 'said' ] ) expect( types.has( t ), t ).toBe( true );
		const modes = new Set( out.map( ( f ) => f.mode ) );
		expect( modes.size ).toBeGreaterThanOrEqual( 4 );
		// At most one line per lineGap.
		const lines = out.filter( ( f ) => f.events.some( ( e ) => e.type === 'said' ) ).map( ( f ) => f.t );
		for ( let k = 1; k < lines.length; k ++ ) expect( lines[ k ] - lines[ k - 1 ] ).toBeGreaterThanOrEqual( 2.5 - 1e-9 );
		expect( out.every( ( f ) => f.events.filter( ( e ) => e.type === 'said' ).length <= 1 ) ).toBe( true );

	} );

	it( 'gives the same outputs for the same seed and calls, others for another seed', () => {

		const key = ( seed ) => JSON.stringify( minute( seed, { seconds: 30 } ).out.map( ( f ) => [ f.input, f.events ] ) );
		expect( key( 5 ) ).toBe( key( 5 ) );
		expect( key( 5 ) ).not.toBe( key( 6 ) );

	} );

	it( 'costs under 0.1 ms per think() on average', () => {

		minute( 7, { seconds: 10 } ); // warm up
		const { spent, n } = minute( 7, { timed: true } );
		const ms = spent / n;
		console.log( `adult think(): ${ ( ms * 1000 ).toFixed( 1 ) } us on average over ${ n } frames` );
		expect( ms ).toBeLessThan( 0.1 );

	} );

} );
