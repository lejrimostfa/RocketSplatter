import { describe, it, expect } from 'vitest';
import { FIELD, useSite, siteName, groundAt, groundHeight, groundSurface, laneAmount, buildColliders, SPAWNS } from '../../src/game/field.js';
import { VILLAGE_LAYOUT, VILLAGE_SPAWN, DITCH, ROAD, PAVEMENT, buildVillageColliders, groundHeight as streetHeight } from '../../src/game/village.js';
import { MOVEMENT_DEFAULTS } from '../../src/sim/movementParams.js';

const top = ( c ) => c.center.y + c.half.y, bottom = ( c ) => c.center.y - c.half.y;
const byId = Object.fromEntries( buildVillageColliders().map( ( c ) => [ c.id, c ] ) );

describe( 'the village street as data', () => {

	it( 'is a road, a kerb, lawns and a ditch', () => {

		expect( streetHeight( ROAD.x, 0 ) ).toBeCloseTo( 0, 3 );
		expect( streetHeight( ( PAVEMENT.from + PAVEMENT.to ) / 2, 0 ) ).toBeCloseTo( PAVEMENT.rise, 2 );
		expect( streetHeight( DITCH.x, 0 ) ).toBeLessThan( - DITCH.depth + 0.1 );
		// The kerb is a step a walker takes without a key.
		expect( PAVEMENT.rise ).toBeLessThan( 0.3 );

	} );

	it( 'keeps everything inside the walls, and the spawn in the clear', () => {

		for ( const c of Object.values( byId ) ) {

			if ( c.kind === 'stoneWall' ) continue;
			expect( Math.abs( c.center.x ) + c.half.x, c.id ).toBeLessThan( FIELD.halfX );
			expect( Math.abs( c.center.z ) + c.half.z, c.id ).toBeLessThan( FIELD.halfZ );
			const dx = Math.abs( VILLAGE_SPAWN.x - c.center.x ) - c.half.x, dz = Math.abs( VILLAGE_SPAWN.z - c.center.z ) - c.half.z;
			expect( Math.max( dx, dz ), c.id ).toBeGreaterThan( 0.6 );

		}

		expect( new Set( VILLAGE_LAYOUT.map( ( o ) => o.id ) ).size ).toBe( VILLAGE_LAYOUT.length );

	} );

	it( 'has an upper route: ground to bin to garage roof, crate to shed', () => {

		const P = MOVEMENT_DEFAULTS, climb = P.climbMax ?? 1.35;
		const ground = ( c ) => streetHeight( c.center.x - c.half.x - 0.4, c.center.z );
		expect( top( byId.bin ) - ground( byId.bin ) ).toBeLessThanOrEqual( climb );
		expect( top( byId.garage ) - top( byId.bin ) ).toBeLessThanOrEqual( climb );
		expect( top( byId.garage ) - ground( byId.garage ) ).toBeGreaterThan( climb ); // not from the ground
		expect( top( byId.crate ) - streetHeight( - 5.8, 9.2 ) ).toBeLessThanOrEqual( climb );
		expect( top( byId.shed ) - top( byId.crate ) ).toBeLessThanOrEqual( climb );
		// The bin touches the garage: no gap to cross between the two tops.
		expect( byId.garage.center.x - byId.garage.half.x - ( byId.bin.center.x + byId.bin.half.x ) ).toBeLessThan( 0.15 );
		for ( const id of [ 'bin', 'garage', 'crate', 'shed', 'car', 'carCabin', 'slab', 'culvert' ] ) expect( byId[ id ].walkable, id ).toBe( true );
		for ( const id of [ 'house', 'neighbour', 'endNorth' ] ) expect( byId[ id ].walkable, id ).toBe( false );

	} );

	it( 'has a lower route: crouched under the drive, prone under the culvert', () => {

		const H = MOVEMENT_DEFAULTS.height, floor = streetHeight( DITCH.x, 0 );
		const room = ( c ) => bottom( c ) - floor;
		expect( room( byId.slab ) ).toBeGreaterThan( H.crouch );
		expect( room( byId.slab ) ).toBeLessThan( H.stand );
		expect( room( byId.culvert ) ).toBeGreaterThan( H.prone );
		expect( room( byId.culvert ) ).toBeLessThan( H.crouch );
		// Both sit level with the street, so the drive is walked over.
		expect( top( byId.slab ) ).toBeCloseTo( 0, 2 );
		expect( byId.slab.half.x ).toBeGreaterThan( DITCH.floor + DITCH.bank );

	} );

	it( 'puts the car on the road by the kerb, its cabin on its body', () => {

		expect( byId.car.center.x + byId.car.half.x ).toBeLessThan( PAVEMENT.from );
		expect( byId.car.center.x - byId.car.half.x ).toBeGreaterThan( ROAD.x - ROAD.half );
		expect( bottom( byId.carCabin ) ).toBeCloseTo( top( byId.car ), 6 );
		expect( bottom( byId.car ) ).toBeGreaterThan( 0.1 );

	} );

} );

describe( 'field.js serves the active site', () => {

	it( 'is the paintball field by default, the street after useSite, and back', () => {

		expect( siteName() ).toBe( 'field' );
		const before = groundHeight( 2, 3 ), lane = laneAmount( - 1, 0 ), spawn = { ...SPAWNS.home[ 0 ] };
		expect( SPAWNS.away.length ).toBe( 2 );
		expect( buildColliders( 'match' ).some( ( c ) => c.kind === 'net' ) ).toBe( true );

		useSite( 'village' );
		expect( siteName() ).toBe( 'village' );
		expect( groundHeight( DITCH.x, 0 ) ).toBeLessThan( - 1.2 );
		expect( groundSurface( ROAD.x, 0 ) ).toBe( 'concrete' );
		expect( groundSurface( DITCH.x, 0 ) ).toBe( 'mud' );
		expect( groundSurface( 5, 5 ) ).toBe( 'grass' );
		expect( laneAmount( ROAD.x, 0 ) ).toBe( 1 ); // no grass on the road
		expect( laneAmount( 5, 5 ) ).toBe( 0 );
		expect( groundAt( ROAD.x, 0 ) ).toMatchObject( { surface: 'concrete' } );
		expect( SPAWNS.home[ 0 ] ).toEqual( VILLAGE_SPAWN );
		expect( SPAWNS.away.length ).toBe( 0 );
		const street = buildColliders( 'village' );
		expect( street.some( ( c ) => c.kind === 'net' ) ).toBe( false );
		expect( street.map( ( c ) => c.id ) ).toContain( 'garage' );

		useSite( 'match' );
		expect( siteName() ).toBe( 'field' );
		expect( groundHeight( 2, 3 ) ).toBe( before );
		expect( laneAmount( - 1, 0 ) ).toBe( lane );
		expect( SPAWNS.home[ 0 ] ).toEqual( spawn );
		expect( SPAWNS.away.length ).toBe( 2 );

	} );

} );
