// The lean is a sidestep of the body: toward the lean side, stopped by cover,
// back on release, and it rides on top of walking.
import { describe, it, expect } from 'vitest';
import { setup, run, input } from './movementWorld.js';

// Yaw 0 looks along -Z, so the right side is +X.
const side = ( m ) => m.state.pos.x;
const LEAN = input( { lean: 1 } );

describe( 'lean sidestep', () => {

	it( 'steps 0.3 to 0.5 m to the lean side when there is room', () => {

		const { mover } = setup();
		run( mover, 1.5, LEAN );
		expect( side( mover ) ).toBeGreaterThanOrEqual( 0.3 );
		expect( side( mover ) ).toBeLessThanOrEqual( 0.5 );
		expect( Math.abs( mover.state.pos.z ) ).toBeLessThan( 0.01 );

	} );

	it( 'follows leanReach and the other side', () => {

		const a = setup(), b = setup();
		run( a.mover, 1.5, input( { lean: - 1, leanReach: 0.3 } ) );
		run( b.mover, 1.5, input( { lean: 1, leanReach: 0.5 } ) );
		expect( a.mover.state.pos.x ).toBeCloseTo( - 0.3, 1 );
		expect( b.mover.state.pos.x ).toBeCloseTo( 0.5, 1 );

	} );

	it( 'steps less against a wall, and nothing when pressed on it', () => {

		const wall = ( x ) => ( { id: 'w', type: 'box', center: { x, y: 1, z: 0 }, half: { x: 0.05, y: 1, z: 3 }, yaw: 0, surface: 'plywood' } );
		const near = setup( { colliders: [ wall( 0.5 ) ] } ), flush = setup( { colliders: [ wall( 0.36 ) ] }, { x: 0, z: 0 } );
		run( near.mover, 1.5, LEAN );
		run( flush.mover, 1.5, LEAN );
		expect( side( near.mover ) ).toBeGreaterThan( 0.02 );
		expect( side( near.mover ) ).toBeLessThan( 0.3 );
		expect( side( flush.mover ) ).toBeLessThan( 0.02 );
		// And the body never ends inside the wall.
		expect( side( near.mover ) ).toBeLessThanOrEqual( 0.5 - 0.05 - 0.3 + 0.01 );

	} );

	it( 'returns on release', () => {

		const { mover } = setup();
		run( mover, 1.5, LEAN );
		run( mover, 1.5, input() );
		expect( Math.abs( mover.state.pos.x ) ).toBeLessThan( 0.01 );
		expect( Math.abs( mover.state.leanOff.x ) ).toBeLessThan( 0.003 );

	} );

	it( 'returns to the start even after the view turned', () => {

		const { mover } = setup();
		run( mover, 1.5, LEAN );
		run( mover, 1.5, input( { yaw: 1.2 } ) );
		expect( Math.hypot( mover.state.pos.x, mover.state.pos.z ) ).toBeLessThan( 0.01 );

	} );

	it( 'keeps the offset while walking and does not drift', () => {

		const { mover } = setup();
		run( mover, 1.5, LEAN );
		const o = { ...mover.state.leanOff };
		const x0 = mover.state.pos.x;
		run( mover, 3, input( { lean: 1, moveZ: 1 } ) );
		expect( mover.state.pos.z ).toBeLessThan( - 3 );
		expect( mover.state.pos.x - x0 ).toBeCloseTo( 0, 2 );
		expect( mover.state.leanOff.x ).toBeCloseTo( o.x, 2 );
		run( mover, 1.5, input( { moveZ: 1 } ) );
		expect( Math.abs( mover.state.pos.x ) ).toBeLessThan( 0.01 );

	} );

} );
