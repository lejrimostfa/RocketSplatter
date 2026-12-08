// Weightless (movement.js float, moveFloat.js): no gravity, push-offs near a surface, soft bounces, a curl, and back down.
import { describe, it, expect } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createWorld } from '../../src/sim/world.js';
import { createMover } from '../../src/sim/movement.js';
import { familyOf } from '../../src/game/mannequinPose.js';

const UP = { x: 0, y: 1, z: 0 };
const wall = ( id, x, z, hx, hz ) => ( { id, type: 'box', yaw: 0, center: { x, y: 1.25, z }, half: { x: hx, y: 1.25, z: hz } } );

function setup( colliders = [], ceiling = 2.5 ) {

	const bus = createBus(), log = [];
	bus.on( 'floatHit', ( e ) => log.push( e ) );
	bus.on( 'footstep', ( e ) => log.push( { footstep: e.kind } ) );
	const world = createWorld( { groundAt: () => ( { y: 0, normal: UP, surface: 'stone' } ), colliders, ceilingAt: () => ceiling } );
	const mover = createMover( { id: 'p', bus, world, start: { pos: { x: 0, z: 0 }, yaw: 0 } } );
	const run = ( s, input = {} ) => { for ( let t = 0; t < s - 1e-9; t += 1 / 60 ) mover.step( 1 / 60, { yaw: 0, pitch: 0, ...input } ); };
	return { mover, run, log, world };

}

describe( 'weightless', () => {

	it( 'is off by default: a body stands and walks', () => {

		const { mover, run } = setup();
		run( 0.5 );
		expect( mover.state.mode ).toBe( 'ground' );
		expect( mover.state.float.near ).toBe( Infinity );

	} );

	it( 'drifts off the deck with a small kick, no gravity, and stops under the ceiling', () => {

		const { mover, run } = setup();
		expect( mover.float( true, { y: 0.12 } ) ).toBe( true );
		run( 2 );
		expect( mover.state.mode ).toBe( 'float' );
		expect( mover.state.pos.y ).toBeGreaterThan( 0.2 );
		const v = mover.state.vel.y;
		expect( v ).toBeGreaterThan( 0.11 ); // no gravity, only the air's drag
		run( 10 );
		expect( mover.state.pos.y + mover.params.height.stand ).toBeLessThanOrEqual( 2.5 + 1e-6 );

	} );

	it( 'keys do almost nothing in open air, and push off near a surface', () => {

		const { mover, run } = setup( [], 20 );
		mover.float( true );
		mover.teleport( { x: 0, y: 5, z: 0 }, 0 );
		expect( mover.state.mode ).toBe( 'float' );
		run( 1, { moveZ: 1 } );
		expect( Math.hypot( mover.state.vel.x, mover.state.vel.z ) ).toBeLessThan( 0.1 );
		mover.teleport( { x: 0, z: 0 }, 0 ); // on the deck, within reach of it
		run( 1, { moveZ: 1 } );
		expect( - mover.state.vel.z ).toBeGreaterThan( 1 );
		expect( mover.state.float.pushing ).toBe( true );

	} );

	it( 'keeps its momentum in open air', () => {

		const { mover, run } = setup( [], 20 );
		mover.float( true );
		mover.teleport( { x: 0, y: 5, z: 0 }, 0 );
		mover.state.vel.z = - 1;
		run( 2 );
		expect( - mover.state.vel.z ).toBeGreaterThan( 0.95 );
		expect( mover.state.pos.z ).toBeLessThan( - 1.9 );

	} );

	it( 'bounces softly off a wall and loses speed', () => {

		const { mover, run, log } = setup( [ wall( 'w', 0, - 2, 2, 0.1 ) ] );
		mover.float( true );
		mover.teleport( { x: 0, y: 0.5, z: 0 }, 0 );
		mover.state.vel.z = - 1.2;
		run( 3 );
		expect( mover.state.vel.z ).toBeGreaterThan( 0.1 ); // came back
		expect( mover.state.vel.z ).toBeLessThan( 0.6 ); // softly
		expect( log.some( ( e ) => e.speed > 1 ) ).toBe( true );

	} );

	it( 'curls with crouch: the head stays, the feet come up, the capsule shrinks', () => {

		const { mover, run } = setup( [], 20 );
		mover.float( true );
		mover.teleport( { x: 0, y: 5, z: 0 }, 0 );
		run( 0.5 );
		const eye = mover.state.pos.y + mover.state.eyeHeight;
		run( 1, { crouch: true } );
		expect( mover.state.posture ).toBe( 'crouch' );
		expect( mover.state.pos.y ).toBeGreaterThan( 5.5 );
		expect( Math.abs( mover.state.pos.y + mover.state.eyeHeight - eye ) ).toBeLessThan( 0.05 );
		expect( familyOf( mover.state, true ) ).toBe( 'float' );
		run( 1 );
		expect( mover.state.posture ).toBe( 'stand' );

	} );

	it( 'falls and lands when gravity comes back', () => {

		const { mover, run, log } = setup();
		mover.float( true, { y: 0.3 } );
		run( 2 );
		expect( mover.state.pos.y ).toBeGreaterThan( 0.4 );
		mover.float( false );
		run( 1.5 );
		expect( mover.state.mode ).toBe( 'ground' );
		expect( mover.state.pos.y ).toBeCloseTo( 0, 4 );
		expect( log.some( ( e ) => e.footstep === 'land' ) ).toBe( true );

	} );

} );
