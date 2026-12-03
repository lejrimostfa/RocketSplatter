// The other people of the street (ai/folk.js): a routine they keep, a call
// when a witness sees the child, nothing while busy or with no eyes.
import { describe, it, expect } from 'vitest';
import { createFolk } from '../../src/ai/folk.js';
import { createWorld } from '../../src/sim/world.js';

const flat = createWorld( { groundAt: () => ( { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'grass' } ), colliders: [] } );
const child = ( x, z, posture = 'stand' ) => ( { id: 'kid', pos: { x, y: 0, z }, vel: { x: 0, y: 0, z: 0 }, eyeHeight: 1.28, posture, hidden: null, speed: 0 } );
const CALL = { loudness: 25, every: 10, clip: 'Call', time: 2 };
const LINES = { call: [ 'Mayor! Over here!' ] };
const run = ( f, frame, s ) => { const out = []; for ( let i = 0; i < s * 60; i ++ ) out.push( f.think( 1 / 60, frame ) ); return out; };

describe( 'folk', () => {

	it( 'walks its round, stop to stop, and comes back to the first', () => {

		const f = createFolk( { id: 'jogger', world: flat, route: [ { x: 0, z: 0, wait: 0 }, { x: 0, z: - 6, wait: 0 } ], speed: 3, gait: 'Run' } );
		// He gets up to his pace over the first steps: no full speed on the first frame.
		const first = run( f, {}, 0.1 );
		expect( first.at( - 1 ).speed ).toBeLessThan( 0.5 );
		const outs = run( f, {}, 1.6 );
		expect( f.state.pos.z ).toBeLessThan( - 2.5 );
		expect( outs.at( - 1 ).clip ).toBe( 'Run' );
		expect( outs.at( - 1 ).speed ).toBeCloseTo( 3, 1 );
		// And he slows into the stop.
		const slow = run( f, {}, 0.8 ).filter( ( o ) => o.clip === 'Run' );
		expect( slow.some( ( o ) => o.speed > 0.2 && o.speed < 2 ) ).toBe( true );
		run( f, {}, 3 );
		expect( Math.abs( f.state.pos.z ) ).toBeLessThan( 6 );
		expect( f.state.i ).toBeGreaterThanOrEqual( 0 );

	} );

	it( 'calls out when it sees the child: a loud sound at the child and a line', () => {

		const f = createFolk( { id: 'neighbour', world: flat, route: [ { x: 0, z: 0, face: 0 } ], sight: {}, call: CALL, lines: LINES } );
		const outs = run( f, { child: child( 0, - 4 ) }, 4 );
		const sounds = outs.flatMap( ( o ) => o.sounds ), events = outs.flatMap( ( o ) => o.events );
		expect( sounds.length ).toBe( 1 );
		expect( sounds[ 0 ] ).toMatchObject( { kind: 'call', loudness: 25 } );
		expect( sounds[ 0 ].point.z ).toBeCloseTo( - 4 );
		expect( events.some( ( e ) => e.type === 'called' ) ).toBe( true );
		expect( events.some( ( e ) => e.type === 'said' && e.line === 'Mayor! Over here!' ) ).toBe( true );
		expect( outs.some( ( o ) => o.clip === 'Call' ) ).toBe( true );

	} );

	it( 'calls again only after its pause', () => {

		const f = createFolk( { id: 'oldman', world: flat, route: [ { x: 0, z: 0, face: 0 } ], sight: {}, call: CALL } );
		const outs = run( f, { child: child( 0, - 3 ) }, 9 );
		expect( outs.flatMap( ( o ) => o.sounds ).length ).toBe( 1 );
		const later = run( f, { child: child( 0, - 3 ) }, 6 );
		expect( later.flatMap( ( o ) => o.sounds ).length ).toBe( 1 );

	} );

	it( 'sees nothing behind it, nor while busy with its hands', () => {

		const behind = createFolk( { id: 'a', world: flat, route: [ { x: 0, z: 0, face: 0 } ], sight: {}, call: CALL } );
		expect( run( behind, { child: child( 0, 4 ) }, 5 ).flatMap( ( o ) => o.sounds ) ).toHaveLength( 0 );
		// Busy 6 s, looking 3 s: the child is gone before she looks up.
		const busy = createFolk( { id: 'b', world: flat, route: [ { x: 0, z: 0, face: 0 } ], busy: { clip: 'Garden', on: 6, off: 3 }, sight: {}, call: CALL } );
		const outs = run( busy, { child: child( 0, - 4 ) }, 5.5 );
		expect( outs.flatMap( ( o ) => o.sounds ) ).toHaveLength( 0 );
		expect( outs.at( - 1 ).clip ).toBe( 'Garden' );
		// Then she looks up and sees it.
		expect( run( busy, { child: child( 0, - 4 ) }, 3 ).flatMap( ( o ) => o.sounds ) ).toHaveLength( 1 );

	} );

	it( 'sees a prone child only close', () => {

		const f = createFolk( { id: 'c', world: flat, route: [ { x: 0, z: 0, face: 0 } ], sight: {}, call: CALL } );
		expect( run( f, { child: child( 0, - 5, 'prone' ) }, 6 ).flatMap( ( o ) => o.sounds ) ).toHaveLength( 0 );

	} );

	it( 'has no eyes when it has no sight', () => {

		const f = createFolk( { id: 'kid', world: flat, route: [ { x: 0, z: 0, face: 0 } ], idle: 'Kick' } );
		const outs = run( f, { child: child( 0, - 2 ) }, 3 );
		expect( outs.flatMap( ( o ) => o.sounds ) ).toHaveLength( 0 );
		expect( outs.at( - 1 ).clip ).toBe( 'Kick' );

	} );

} );
