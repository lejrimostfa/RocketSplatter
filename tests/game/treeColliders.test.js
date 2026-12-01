// The firs around the field are obstacles: a body stops on a trunk, a ball
// hits it, and the bots neither hide behind them nor read them as the field.
import { describe, it, expect } from 'vitest';
import { treeColliders, TRUNK } from '../../src/game/propColliders.js';
import { placeFirs } from '../../src/game/trees.js';
import { createWorld } from '../../src/sim/world.js';
import { initialThreat } from '../../src/ai/botTactics.js';
import { coverSpots } from '../../src/ai/cover.js';
import { setup, run, SPRINT } from '../sim/movementWorld.js';

const flat = () => ( { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'grass' } );

describe( 'tree trunks', () => {

	const spots = placeFirs(), trees = treeColliders( spots );

	it( 'gives every fir a trunk at its spot, as wide as the scaled bark', () => {

		expect( trees.length ).toBe( spots.length );
		trees.forEach( ( c, i ) => {

			expect( c ).toMatchObject( { type: 'cyl', kind: 'tree', surface: 'bark', cover: false } );
			expect( c.center.x ).toBe( spots[ i ].x );
			expect( c.radius ).toBeGreaterThan( 0.15 );
			expect( c.radius ).toBeLessThan( 0.3 );
			// From under the ground to well into the crown.
			expect( c.center.y ).toBe( TRUNK.base );
			expect( c.center.y + c.height ).toBeGreaterThan( 7 );

		} );

	} );

	it( 'stops a sprinting body at the bark', () => {

		const t = { x: 0, z: - 6, scale: 0.7 }, [ c ] = treeColliders( [ t ] );
		const { mover } = setup( { colliders: [ c ] }, { x: 0, z: 0 } );
		let closest = Infinity;
		run( mover, 3, SPRINT, 1 / 30, () => {

			closest = Math.min( closest, Math.hypot( mover.state.pos.x - t.x, mover.state.pos.z - t.z ) );
			return false;

		} );
		// It ran into the trunk, and no further.
		expect( closest ).toBeLessThan( c.radius + mover.params.radius + 0.2 );
		expect( closest ).toBeGreaterThan( c.radius + mover.params.radius - 0.02 );

	} );

	it( 'stops a ball', () => {

		const [ c ] = treeColliders( [ { x: 0, z: - 6, scale: 0.7 } ] );
		const world = createWorld( { groundAt: flat, colliders: [ c ] } );
		const hit = world.segmentCast( { x: 0, y: 2, z: 0 }, { x: 0, y: 2, z: - 12 } );
		expect( hit?.colliderId ).toBe( c.id );
		expect( hit.point.z ).toBeCloseTo( - 6 + c.radius, 2 );

	} );

	it( 'is no cover and does not move the field\'s centre for the bots', () => {

		const field = [ { id: 'b', type: 'cyl', center: { x: 0, y: 0, z: 0 }, radius: 0.5, height: 1.4, surface: 'vinyl' } ];
		const self = { pos: { x: 0, y: 0, z: 12 }, yaw: 0 };
		const alone = createWorld( { groundAt: flat, colliders: field } );
		const wooded = createWorld( { groundAt: flat, colliders: [ ...field, ...trees ] } );
		expect( initialThreat( wooded, self ) ).toEqual( initialThreat( alone, self ) );
		expect( coverSpots( wooded, { x: 0, y: 1, z: - 12 }, 0.5 ).every( ( s ) => s.colliderId === 'b' ) ).toBe( true );

	} );

} );
