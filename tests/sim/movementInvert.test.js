// Gravity inverted (movement.js invert, mirrorWorld.js): a body falls to the ceiling, walks on it, and comes back down.
import { describe, it, expect } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createWorld } from '../../src/sim/world.js';
import { createMirrorWorld, mirrorCollider } from '../../src/sim/mirrorWorld.js';
import { createMover } from '../../src/sim/movement.js';

const UP = { x: 0, y: 1, z: 0 };
function setup( colliders = [] ) {

	const bus = createBus(), log = [];
	bus.on( 'footstep', ( e ) => log.push( e ) );
	const world = createWorld( { groundAt: () => ( { y: 0, normal: UP, surface: 'stone' } ), colliders } );
	const mirror = createMirrorWorld( world, () => 8 );
	const mover = createMover( { id: 'p', bus, world, start: { pos: { x: 0, y: 0, z: 0 }, yaw: 0 } } ); // y 0: on the floor, even under a slab
	const run = ( s, input = {} ) => { for ( let t = 0; t < s; t += 1 / 60 ) mover.step( 1 / 60, { yaw: 0, ...input } ); };
	return { mover, mirror, run, log, world };

}

describe( 'gravity inverted', () => {

	it( 'falls to the ceiling and stands on it, the eye under the feet', () => {

		const { mover, mirror, run } = setup();
		expect( mover.invert( true, mirror ) ).toBe( true );
		run( 0.3 );
		expect( mover.state.pos.y ).toBeGreaterThan( 1.8 );
		expect( mover.state.mode ).toBe( 'air' );
		run( 2.5 );
		expect( mover.state.pos.y ).toBeCloseTo( 8, 3 );
		expect( mover.state.mode ).toBe( 'ground' );
		expect( mover.state.eyeHeight ).toBeLessThan( - 1.4 );

	} );

	it( 'walks on the ceiling, its steps marked inverted and at the ceiling', () => {

		const { mover, mirror, run, log } = setup();
		mover.invert( true, mirror );
		run( 2.5 );
		log.length = 0;
		run( 2, { moveZ: 1 } );
		expect( mover.state.pos.z ).toBeLessThan( - 2 );
		expect( mover.state.pos.y ).toBeCloseTo( 8, 3 );
		const steps = log.filter( ( e ) => e.kind !== 'land' );
		expect( steps.length ).toBeGreaterThan( 2 );
		expect( steps.every( ( e ) => e.inverted && Math.abs( e.point.y - 8 ) < 1e-3 ) ).toBe( true );

	} );

	it( 'comes back down to the floor', () => {

		const { mover, mirror, run } = setup();
		mover.invert( true, mirror );
		run( 2.5 );
		mover.invert( false );
		run( 2.5 );
		expect( mover.state.pos.y ).toBeCloseTo( 0, 3 );
		expect( mover.state.eyeHeight ).toBeGreaterThan( 1.4 );
		expect( mover.state.inverted ).toBe( false );

	} );

	it( 'lands on the underside of a slab, and a wall that reaches the ceiling stops it up there', () => {

		const slab = { id: 'slab', type: 'box', center: { x: 0, y: 4, z: 0 }, half: { x: 3, y: 0.1, z: 3 }, yaw: 0, surface: 'stone', walkable: true };
		const wall = { id: 'wall', type: 'box', center: { x: 0, y: 5, z: - 5 }, half: { x: 6, y: 5, z: 0.2 }, yaw: 0, surface: 'stone' };
		const { mover, mirror, run } = setup( [ slab, wall ] );
		expect( mirrorCollider( slab ).center.y ).toBe( - 4 );
		mover.invert( true, mirror );
		run( 2 );
		expect( mover.state.pos.y ).toBeCloseTo( 3.9, 2 );
		// Off the slab's edge it falls on to the ceiling, then the wall holds it.
		run( 6, { moveZ: 1 } );
		expect( mover.state.pos.y ).toBeCloseTo( 8, 2 );
		expect( mover.state.pos.z ).toBeGreaterThan( - 4.8 );

	} );

	it( 'a teleport puts the body back the right way up', () => {

		const { mover, mirror, run } = setup();
		mover.invert( true, mirror );
		run( 2.5 );
		mover.teleport( { x: 3, y: 0, z: 3 }, 0 );
		expect( mover.state.inverted ).toBe( false );
		run( 0.5 );
		expect( mover.state.pos.y ).toBeCloseTo( 0, 3 );

	} );

} );
