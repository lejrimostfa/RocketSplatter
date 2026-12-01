// The village ditch: covered for most of its length, open in three stretches
// with a site ladder at one end (village.js DITCH_OPENINGS). A child climbs
// out of the ditch on every ladder, and passes crouched under the covers.
import { describe, it, expect } from 'vitest';
import { buildVillageColliders, groundHeight, groundSurface, DITCH, DITCH_OPENINGS, DITCH_LADDER } from '../../src/game/village.js';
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

	it( 'has a ladder at one end of every opening, against the cover, above the street', () => {

		for ( const o of DITCH_OPENINGS ) {

			const L = colliders.find( ( c ) => c.id === `ladderDitch${ o.id }` );
			expect( L.ladder ).toBe( true );
			expect( L.center.y - L.half.y ).toBeCloseTo( - DITCH.depth, 2 );
			expect( L.center.y + L.half.y ).toBeCloseTo( DITCH_LADDER.above, 2 );
			expect( Math.abs( L.center.z - o.top ) ).toBeLessThan( DITCH_LADDER.thick );
			expect( covered( o.top + ( o.top === o.z[ 0 ] ? - 0.2 : 0.2 ) ), o.id ).toBe( true );

		}

	} );

	it( 'lets a child climb every ladder and step off onto the cover', () => {

		for ( const o of DITCH_OPENINGS ) {

			// From the floor of the opening, 1 m from the ladder, walking at it.
			const dir = o.top === o.z[ 0 ] ? - 1 : 1, yaw = dir > 0 ? Math.PI : 0;
			const m = child( DITCH.x + DITCH_LADDER.off, o.top - dir, yaw );
			expect( m.state.pos.y ).toBeLessThan( - DITCH.depth + 0.1 );
			let held = false;
			for ( let i = 0; i < 6 * 60 && ! ( m.state.mode === 'ground' && m.state.pos.y > - 0.05 ); i ++ ) {

				m.step( 1 / 60, input( { yaw, moveZ: 1 } ) );
				held ||= m.state.mode === 'ladder';

			}

			expect( held, o.id ).toBe( true );
			expect( m.state.mode, o.id ).toBe( 'ground' );
			expect( m.state.pos.y, o.id ).toBeCloseTo( 0, 1 );
			expect( covered( m.state.pos.z ), o.id ).toBe( true );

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
