// Jump distances: gaps between two platforms at walk, jog and sprint, the
// street's ditch at a sprint, and a landing on a wall top from a roof.
// Measured on the mover: flat ground, take-off to landing at the same level,
// walk 1.38 m, jog 1.96 m, sprint 2.31 m.
import { describe, it, expect } from 'vitest';
import { setup, input, JOG, SPRINT, WALK } from './movementWorld.js';
import { boxAt } from './layersWorld.js';
import { jumpBefore } from './abilitiesWorld.js';
import { groundHeight, groundSurface, DITCH } from '../../src/game/village.js';

const lands = ( t ) => t.rec.of( 'footstep' ).filter( ( e ) => e.kind === 'land' );

describe( 'gaps', () => {

	it( 'flies further the faster it runs: under 4.2 m at a sprint on flat ground', () => {

		const far = [];
		for ( const inp of [ WALK, JOG, SPRINT ] ) {

			// The same rise at any speed: the flight lasts the same, so the reach is speed times that.
			const r = jumpBefore( setup( {}, { x: 0, z: 10 } ), inp ), d = r.from.z - r.land.z;
			expect( d / r.start.speed ).toBeCloseTo( 2 * Math.sqrt( 2 * 0.4 / 9.81 ), 1 );
			far.push( d );

		}

		expect( far[ 0 ] ).toBeLessThan( far[ 1 ] );
		expect( far[ 1 ] ).toBeLessThan( far[ 2 ] );
		expect( far[ 2 ] ).toBeGreaterThan( 3.3 );
		expect( far[ 2 ] ).toBeLessThan( 4.2 );

	} );

	// Two platforms 1.4 m high with `gap` between them along -Z, from z = 0.
	const platforms = ( gap ) => [ boxAt( 'near', { z: 7, hz: 7, height: 1.4, hx: 3 } ), boxAt( 'far', { z: - gap - 6, hz: 6, height: 1.4, hx: 3 } ) ];
	const across = ( gap, inp, lead = 0 ) => jumpBefore( setup( { colliders: platforms( gap ) }, { x: 0, y: 1.4, z: 10 } ), inp, { lead } );

	it( 'a sprint clears 1.7 m and 2.5 m, even pressed half a metre early, and not 4.5 m', () => {

		for ( const gap of [ 1.7, 2.5 ] ) for ( const lead of [ 0, 0.5 ] ) {

			const r = across( gap, SPRINT, lead );
			expect( r.start.speed ).toBeGreaterThan( 6.4 );
			expect( [ r.land.y, r.land.support ] ).toEqual( [ 1.4, 'far' ] );

		}

		const r = across( 4.5, SPRINT );
		expect( r.start.speed ).toBeGreaterThan( 6.4 );
		expect( [ r.land.y, r.land.support ] ).toEqual( [ 0, null ] );

	} );

	it( 'a jog clears 1.7 m and a walk does not', () => {

		expect( across( 1.7, JOG ).land.support ).toBe( 'far' );
		expect( across( 1.7, WALK ).land.support ).toBe( null );

	} );

	it( "a sprint clears the street's ditch, 1.7 m between the banks, westward", () => {

		const east = DITCH.x + DITCH.floor + DITCH.bank, west = DITCH.x - DITCH.floor - DITCH.bank;
		expect( east - west ).toBeCloseTo( 1.7, 9 );
		const west2 = input( { moveZ: 1, sprint: true, yaw: Math.PI / 2 } );
		for ( const lead of [ 0, 0.5 ] ) {

			const t = setup( { height: groundHeight, surface: groundSurface } );
			t.mover.teleport( { x: 8, z: 0 }, Math.PI / 2 );
			const r = jumpBefore( t, west2, { axis: 'x', edge: east, lead } );
			expect( r.start ).not.toBe( null );
			expect( r.land.x ).toBeLessThan( west );
			expect( r.land.y ).toBeCloseTo( groundHeight( r.land.x, r.land.z ), 9 );
			expect( r.land.y ).toBeGreaterThan( groundHeight( west, 0 ) - 0.01 );

		}

	} );

	it( 'from a roof 2.4 m up, a crouched jump lands on a wall top 1.2 m up, 1.5 m away', () => {

		const roof = boxAt( 'roof', { z: 3, hz: 3, height: 2.4, hx: 3, surface: 'concrete' } );
		const wall = boxAt( 'wall', { z: - 1.625, hz: 0.125, height: 1.2, hx: 3, surface: 'plywood' } );
		const t = setup( { colliders: [ roof, wall ] }, { x: 0, y: 2.4, z: 5.5 } );
		const r = jumpBefore( t, input( { moveZ: 1, crouch: true } ) );
		expect( r.start ).not.toBe( null );
		expect( [ r.land.y, r.land.support ] ).toEqual( [ 1.2, 'wall' ] );
		expect( lands( t ).map( ( e ) => e.surface ) ).toEqual( [ 'plywood' ] );

	} );

} );
