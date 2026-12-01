// The village ditch: covered for most of its length, open in three stretches
// with steps up a bank (village.js DITCH_OPENINGS). A standing child walks
// out of the ditch on every flight of steps, and passes crouched under the covers.
import { describe, it, expect } from 'vitest';
import { buildVillageColliders, groundHeight, groundSurface, DITCH, DITCH_OPENINGS, STEP } from '../../src/game/village.js';
import { moverParams, CHILD } from '../../src/game/players.js';
import { createWorld } from '../../src/sim/world.js';
import { createMover } from '../../src/sim/movement.js';
import { createBus } from '../../src/core/bus.js';

const colliders = buildVillageColliders();
const world = createWorld( { groundAt: ( x, z ) => ( { y: groundHeight( x, z ), normal: { x: 0, y: 1, z: 0 }, surface: groundSurface( x, z ) } ), colliders } );
const input = ( o = {} ) => ( { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false, ...o } );
const child = ( x, z, yaw ) => createMover( { id: 'kid', bus: createBus(), world, params: moverParams( CHILD ), start: { pos: { x, y: groundHeight( x, z ), z }, yaw } } );
// Open: no cover of the ditch over (DITCH.x, z).
const covered = ( z ) => colliders.some( ( c ) => c.walkable && c.kind === 'slab' && Math.abs( z - c.center.z ) < c.half.z && Math.abs( DITCH.x - c.center.x ) < c.half.x );

describe( 'the village ditch', () => {

	it( 'is covered for most of its length, and open where the steps are', () => {

		let shut = 0, n = 0;
		for ( let z = - 13.9; z < 13.9; z += 0.1, n ++ ) if ( covered( z ) ) shut ++;
		expect( shut / n ).toBeGreaterThan( 0.6 );
		for ( const o of DITCH_OPENINGS ) expect( covered( ( o.z[ 0 ] + o.z[ 1 ] ) / 2 ), o.id ).toBe( false );

	} );

	it( 'has ten steps up a bank in every opening, the top one level with the street', () => {

		for ( const o of DITCH_OPENINGS ) {

			const flight = colliders.filter( ( c ) => c.id.startsWith( `step${ o.id }` ) ).map( ( c ) => c.center.y + c.half.y ).sort( ( a, b ) => a - b );
			expect( flight.length ).toBe( 10 );
			expect( 2 * STEP.rise ).toBeLessThan( 0.3 ); // the body meets two steps at once
			expect( flight.at( - 1 ) ).toBeCloseTo( 0, 3 );
			for ( let i = 1; i < flight.length; i ++ ) expect( flight[ i ] - flight[ i - 1 ] ).toBeCloseTo( STEP.rise, 3 );

		}

	} );

	it( 'lets a standing child walk up the steps and out of every opening', () => {

		for ( const o of DITCH_OPENINGS ) {

			// From the floor at the low end of the flight, walking toward its top.
			const dir = o.top === o.z[ 0 ] ? - 1 : 1, x = DITCH.x + o.bank * 0.45; // on the floor, in line with the steps
			const z = o.top - dir * ( 10 * STEP.tread + 0.4 ), yaw = dir > 0 ? Math.PI : 0;
			const m = child( x, z, yaw );
			expect( m.state.pos.y ).toBeLessThan( - DITCH.depth + 0.1 );
			let high = - Infinity;
			for ( let i = 0; i < 4 * 60 && high < - 0.01; i ++ ) { m.step( 1 / 60, input( { yaw, moveZ: 1 } ) ); high = Math.max( high, m.state.pos.y ); }
			expect( high, o.id ).toBeGreaterThan( - 0.05 );
			expect( m.state.posture ).not.toBe( 'prone' );

		}

	} );

	it( 'lets a crouched child walk along the ditch under a cover, and never out through it', () => {

		const m = child( DITCH.x, - 8.25, 0 );
		for ( let i = 0; i < 30; i ++ ) m.step( 1 / 60, input( { crouch: true } ) );
		for ( let i = 0; i < 6 * 60; i ++ ) m.step( 1 / 60, input( { crouch: true, moveZ: 1 } ) );
		expect( m.state.pos.z ).toBeLessThan( - 10.5 );
		expect( m.state.pos.y ).toBeLessThan( - DITCH.depth + 0.1 );
		// Pushing up the banks under the cover: the body stays in the ditch.
		for ( const moveX of [ 1, - 1 ] ) {

			for ( let i = 0; i < 3 * 60; i ++ ) m.step( 1 / 60, input( { crouch: true, moveX } ) );
			expect( m.state.pos.y ).toBeLessThan( - 0.3 );
			expect( Math.abs( m.state.pos.x - DITCH.x ) ).toBeLessThan( 1 );

		}

	} );

} );
