// The reservoir spots of the elements mode (src/game/templeSpots.js): a body can stand on each.
import { describe, it, expect } from 'vitest';
import { TEMPLE_SPOTS } from '../../src/game/templeSpots.js';
import { buildTempleColliders, groundAt, TEMPLE_SPAWNS } from '../../src/game/temple.js';
import { createWorld } from '../../src/sim/world.js';
import { createMover } from '../../src/sim/movement.js';
import { createBus } from '../../src/core/bus.js';

const world = createWorld( { groundAt, colliders: buildTempleColliders() } );
const IDLE = { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };

describe( 'the reservoir spots of the temple', () => {

	it( 'has a dozen or so, apart from each other', () => {

		expect( TEMPLE_SPOTS.length ).toBeGreaterThanOrEqual( 10 );
		for ( let i = 0; i < TEMPLE_SPOTS.length; i ++ ) for ( let j = i + 1; j < TEMPLE_SPOTS.length; j ++ ) expect( Math.hypot( TEMPLE_SPOTS[ i ].x - TEMPLE_SPOTS[ j ].x, TEMPLE_SPOTS[ i ].z - TEMPLE_SPOTS[ j ].z ) ).toBeGreaterThan( 4 );

	} );

	it( 'lets a body stand on each, where it was put', () => {

		TEMPLE_SPOTS.forEach( ( at, i ) => {

			const mover = createMover( { id: 'p', bus: createBus(), world, start: { pos: { ...at }, yaw: 0 } } );
			mover.teleport( { ...at }, 0 );
			for ( let k = 0; k < 120; k ++ ) mover.step( 1 / 120, IDLE );
			const s = mover.state.pos;
			expect( Math.hypot( s.x - at.x, s.z - at.z ), 'spot ' + i ).toBeLessThan( 0.15 );
			expect( Math.abs( s.y - at.y ), 'spot ' + i ).toBeLessThan( 0.25 );

		} );

	} );

	it( 'has one above the floor, and none on a spawn', () => {

		expect( TEMPLE_SPOTS.some( ( p ) => p.y > 3 ) ).toBe( true );
		for ( const sp of [ ...TEMPLE_SPAWNS.home, ...TEMPLE_SPAWNS.away ] ) for ( const p of TEMPLE_SPOTS ) expect( Math.hypot( p.x - sp.x, p.z - sp.z ) ).toBeGreaterThan( 2 );

	} );

} );
