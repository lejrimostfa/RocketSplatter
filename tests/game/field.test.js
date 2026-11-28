// The field as data: the simulation and the renderer must agree on it.
import { describe, it, expect } from 'vitest';
import { FIELD, groundAt, groundHeight, groundSurface, laneCentre, buildColliders, SPAWNS, fieldUV } from '../../src/game/field.js';
import { SURFACES } from '../../src/core/surfaces.js';
import { createWorld } from '../../src/sim/world.js';

describe( 'field', () => {

	const colliders = buildColliders();

	it( 'has a muddy lane with wet grass beside it and grass beyond', () => {

		for ( const z of [ - 10, - 3, 0, 5, 11 ] ) {

			expect( groundSurface( laneCentre( z ), z ) ).toBe( 'mud' );
			expect( groundSurface( laneCentre( z ) + 1.75, z ) ).toBe( 'wetGrass' );
			expect( groundSurface( laneCentre( z ) + 4, z ) ).toBe( 'grass' );

		}

	} );

	it( 'uses only surfaces the table knows, and unit normals', () => {

		for ( let x = - FIELD.halfX; x <= FIELD.halfX; x += 1.7 ) for ( let z = - FIELD.halfZ; z <= FIELD.halfZ; z += 1.9 ) {

			const g = groundAt( x, z );
			expect( SURFACES[ g.surface ] ).toBeDefined();
			expect( Math.hypot( g.normal.x, g.normal.y, g.normal.z ) ).toBeCloseTo( 1, 6 );
			expect( g.y ).toBeCloseTo( groundHeight( x, z ), 9 );
			expect( Math.abs( g.y ) ).toBeLessThan( 0.4 );

		}

		for ( const c of colliders ) expect( SURFACES[ c.surface ] ).toBeDefined();

	} );

	it( 'gives the scenario its pieces: a soft bunker in the lane, a vaultable wall, a rigid panel', () => {

		const bunker = colliders.find( ( c ) => c.id === 'bunkerA' ), wall = colliders.find( ( c ) => c.id === 'lowWall' ), panel = colliders.find( ( c ) => c.id === 'barricade' );
		expect( bunker.soft ).toBe( true );
		expect( groundSurface( bunker.center.x, bunker.center.z + 1.2 ) ).toBe( 'mud' );
		expect( wall.vaultable ).toBe( true );
		expect( wall.half.y * 2 ).toBeGreaterThan( 0.45 ); expect( wall.half.y * 2 ).toBeLessThan( 1.25 );
		expect( panel.vaultable ).toBe( false );

	} );

	it( 'keeps spawns clear of cover and inside the nets', () => {

		for ( const s of [ ...SPAWNS.home, ...SPAWNS.away ] ) {

			expect( Math.abs( s.x ) ).toBeLessThan( FIELD.halfX - 0.5 ); expect( Math.abs( s.z ) ).toBeLessThan( FIELD.halfZ - 0.5 );
			for ( const c of colliders ) if ( c.kind !== 'net' ) expect( Math.hypot( s.x - c.center.x, s.z - c.center.z ) ).toBeGreaterThan( 1.5 );

		}

	} );

	it( 'is cast against by the simulation world: cover blocks, open ground does not', () => {

		const world = createWorld( { groundAt, colliders } );
		const b = colliders.find( ( c ) => c.id === 'bunkerA' );
		const hit = world.segmentCast( { x: b.center.x, y: 0.8, z: b.center.z + 5 }, { x: b.center.x, y: 0.8, z: b.center.z - 5 } );
		expect( hit.colliderId ).toBe( 'bunkerA' );
		expect( hit.surface ).toBe( 'vinyl' );
		const down = world.segmentCast( { x: 6, y: 2, z: 3 }, { x: 6, y: - 1, z: 3 } );
		expect( down.colliderId ).toBe( 'ground' );
		expect( down.point.y ).toBeCloseTo( groundHeight( 6, 3 ), 2 );

	} );

	it( 'maps the field to the unit square of the ground layer', () => {

		expect( fieldUV( - FIELD.halfX, - FIELD.halfZ ) ).toEqual( [ 0, 0 ] );
		expect( fieldUV( FIELD.halfX, FIELD.halfZ ) ).toEqual( [ 1, 1 ] );

	} );

} );
