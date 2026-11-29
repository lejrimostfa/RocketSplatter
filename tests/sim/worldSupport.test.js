// world.supportAt: the heightfield or the walkable top under a point, by height.
import { describe, it, expect } from 'vitest';
import { createWorld } from '../../src/sim/world.js';
import { supportAt } from '../../src/sim/world-support.js';
import { makeWorld } from './movementWorld.js';
import { boxAt } from './layersWorld.js';

describe( 'world.supportAt', () => {

	const slab = boxAt( 'slab', { bottom: 1, height: 0.2, surface: 'concrete' } );
	const shelf = boxAt( 'shelf', { bottom: 2, height: 0.1, hx: 0.5, hz: 0.5, surface: 'plywood' } );
	const plain = boxAt( 'plain', { x: 0, height: 3, hx: 0.2, hz: 0.2, walkable: false } );
	const world = createWorld( { groundAt: () => ( { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'grass' } ), colliders: [ slab, shelf, plain ] } );

	it( 'picks the layer at or below y: the floor under a slab, the slab above it', () => {

		expect( world.supportAt( 0.8, 0, 0.5 ) ).toEqual( { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'grass', colliderId: null } );
		const on = world.supportAt( 0.8, 0, 1.2 );
		expect( [ on.surface, on.colliderId ] ).toEqual( [ 'concrete', 'slab' ] );
		expect( on.y ).toBeCloseTo( 1.2, 9 );
		expect( world.supportAt( 0.8, 0, 1.5 ).colliderId ).toBe( 'slab' );
		expect( world.supportAt( 0.8, 0 ).colliderId ).toBe( 'slab' );
		expect( world.supportAt( 0, 0, Infinity ).colliderId ).toBe( 'shelf' );
		expect( world.supportAt( 0, 0, Infinity ).y ).toBeCloseTo( 2.1, 9 );
		expect( world.supportAt( 0, 0, 1.9 ).colliderId ).toBe( 'slab' );
		expect( world.supportAt( 0.8, 0 ).normal ).toEqual( { x: 0, y: 1, z: 0 } );
		expect( world.supportAt( 1.2, 0, Infinity ).colliderId ).toBe( null );

	} );

	it( 'follows the rotated rectangle, and the heightfield is the last floor', () => {

		const r = boxAt( 'r', { hx: 1, hz: 0.2, yaw: 0.6 } );
		const w = makeWorld( { colliders: [ r ], height: () => 0.5 } );
		// Local (0.9, 0) is world (0.9 cos, -0.9 sin): inside. Local (0, 0.5) is outside.
		expect( supportAt( w, 0.9 * Math.cos( 0.6 ), - 0.9 * Math.sin( 0.6 ), Infinity ).colliderId ).toBe( 'r' );
		expect( supportAt( w, 0.5 * Math.sin( 0.6 ), 0.5 * Math.cos( 0.6 ), Infinity ).colliderId ).toBe( null );
		expect( supportAt( w, 0, 0, 0.2 ).y ).toBe( 0.5 );

	} );

} );
