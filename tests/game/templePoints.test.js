// The elements mode's points and spawns in the temple (src/game/templePoints.js).
import { describe, it, expect } from 'vitest';
import { TEMPLE_POINTS, ELEMENTS_SPAWNS } from '../../src/game/templePoints.js';
import { buildTempleColliders, groundAt, templeZone, pathCost } from '../../src/game/temple.js';
import { createWorld } from '../../src/sim/world.js';
import { createMover } from '../../src/sim/movement.js';
import { createBus } from '../../src/core/bus.js';

const world = createWorld( { groundAt, colliders: buildTempleColliders() } );
const IDLE = { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };
const stands = ( at ) => {

	const start = { x: at.x, y: at.y ?? 0, z: at.z };
	const mover = createMover( { id: 'p', bus: createBus(), world, start: { pos: { ...start }, yaw: 0 } } );
	mover.teleport( { ...start }, 0 );
	for ( let k = 0; k < 120; k ++ ) mover.step( 1 / 120, IDLE );
	const s = mover.state.pos;
	return Math.hypot( s.x - start.x, s.z - start.z ) < 0.15 && Math.abs( s.y - start.y ) < 0.25;

};

describe( 'the points of the elements mode', () => {

	it( 'has five, with a name and a letter each, on a floor a body can stand on', () => {

		expect( TEMPLE_POINTS.map( ( p ) => p.id ) ).toEqual( [ 'A', 'B', 'C', 'D', 'E' ] );
		for ( const p of TEMPLE_POINTS ) { expect( p.name ).toBeTruthy(); expect( stands( p ), p.id ).toBe( true ); }

	} );

	it( 'has one in each hall and three in the corridor', () => {

		expect( TEMPLE_POINTS.map( ( p ) => templeZone( p.x, p.z ) ) ).toEqual( [ 'baths', 'corridor', 'corridor', 'corridor', 'gallery' ] );

	} );

	it( 'is as far from one base as from the other, within a few metres', () => {

		const home = ELEMENTS_SPAWNS.home[ 0 ], away = ELEMENTS_SPAWNS.away[ 0 ], n = TEMPLE_POINTS.length;
		for ( let i = 0; i <= 2; i ++ ) { // each team's own side and the middle

			const a = pathCost( home, TEMPLE_POINTS[ i ] ), b = pathCost( away, TEMPLE_POINTS[ n - 1 - i ] );
			expect( Math.abs( a - b ), TEMPLE_POINTS[ i ].id ).toBeLessThan( 8 );

		}

	} );

} );

describe( 'the spawns of the elements mode', () => {

	it( 'has three a team, apart, where a body can stand, off every point', () => {

		for ( const team of [ 'home', 'away' ] ) {

			const list = ELEMENTS_SPAWNS[ team ];
			expect( list ).toHaveLength( 3 );
			for ( const s of list ) {

				expect( stands( s ), JSON.stringify( s ) ).toBe( true );
				expect( Number.isFinite( s.yaw ) ).toBe( true );
				for ( const p of TEMPLE_POINTS ) expect( Math.hypot( p.x - s.x, p.z - s.z ) ).toBeGreaterThan( 6 );

			}

			for ( let i = 0; i < 3; i ++ ) for ( let j = i + 1; j < 3; j ++ ) expect( Math.hypot( list[ i ].x - list[ j ].x, list[ i ].z - list[ j ].z ) ).toBeGreaterThan( 1.5 );

		}

	} );

	it( 'keeps home in the baths and the rivals in the gallery', () => {

		for ( const s of ELEMENTS_SPAWNS.home ) expect( templeZone( s.x, s.z ) ).toBe( 'baths' );
		for ( const s of ELEMENTS_SPAWNS.away ) expect( templeZone( s.x, s.z ) ).toBe( 'gallery' );

	} );

} );
