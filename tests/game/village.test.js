import { describe, it, expect } from 'vitest';
import { FIELD, useSite, siteName, groundAt, groundHeight, groundSurface, laneAmount, buildColliders, SPAWNS } from '../../src/game/field.js';
import { VILLAGE_LAYOUT, VILLAGE_SPAWN, VILLAGE_NAV, MAYOR, DITCH, ROAD, PAVEMENT, PIPE, buildVillageColliders, groundHeight as streetHeight } from '../../src/game/village.js';
import { moverParams, CHILD } from '../../src/game/players.js';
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
		// The player of the village is a child: plainly prone only, by a margin either way.
		const child = moverParams( CHILD ).headroom;
		expect( room( byId.culvert ) ).toBeGreaterThan( child.prone + 0.1 );
		expect( room( byId.culvert ) ).toBeLessThan( child.crouch - 0.2 );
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

describe( 'routes of the street', () => {

	const street = ( x, z ) => streetHeight( x, z );

	it( 'has a pipe under the road: prone only, from the ditch to a pit', () => {

		const child = moverParams( CHILD ), floor = street( ROAD.x, PIPE.z );
		expect( floor ).toBeCloseTo( - PIPE.depth, 2 );
		expect( street( ROAD.x, PIPE.z + 1.2 ) ).toBeGreaterThan( - 0.05 ); // the road is whole beside it
		expect( street( PIPE.pit.x, PIPE.z ) ).toBeCloseTo( - PIPE.depth, 2 );
		for ( const id of [ 'pipeRoad', 'pipeWalk' ] ) {

			const room = bottom( byId[ id ] ) - floor;
			expect( room, id ).toBeGreaterThan( child.headroom.prone + 0.1 );
			expect( room, id ).toBeLessThan( child.headroom.crouch - 0.15 );
			expect( byId[ id ].walkable ).toBe( true );

		}

		// The covers are level with the ground beside them: a step at most.
		expect( Math.abs( top( byId.pipeRoad ) - street( ROAD.x, PIPE.z + 1.2 ) ) ).toBeLessThan( 0.05 );
		expect( Math.abs( top( byId.pipeWalk ) - street( 2.2, PIPE.z + 1.2 ) ) ).toBeLessThan( 0.05 );

	} );

	it( 'lets a prone child under the mayor\'s car, and nobody crouched', () => {

		const child = moverParams( CHILD ), room = bottom( byId.car ) - street( byId.car.center.x, byId.car.center.z );
		expect( room ).toBeGreaterThan( child.headroom.prone );
		expect( room ).toBeLessThan( child.headroom.crouch );
		expect( room ).toBeGreaterThan( moverParams( 1 ).headroom.prone ); // an adult too

	} );

	it( 'has ladders against the garage and the shed, reaching their roofs', () => {

		for ( const [ ladder, roof ] of [ [ 'ladderGarage', 'garage' ], [ 'ladderShed', 'shed' ] ] ) {

			const L = byId[ ladder ], R = byId[ roof ];
			expect( L.ladder, ladder ).toBe( true );
			expect( L.walkable ).toBe( false );
			expect( top( L ) ).toBeGreaterThan( top( R ) );
			// It leans on a face of the building.
			const gapX = Math.abs( L.center.x - R.center.x ) - R.half.x - L.half.x, gapZ = Math.abs( L.center.z - R.center.z ) - R.half.z - L.half.z;
			expect( Math.max( gapX, gapZ ), ladder ).toBeLessThan( 0.06 );
			expect( Math.max( gapX, gapZ ), ladder ).toBeGreaterThan( - 0.01 );

		}

	} );

	it( 'has hedges to hide in: passable, slower, tall enough for a child', () => {

		const hedges = Object.values( byId ).filter( ( c ) => c.kind === 'hedge' );
		expect( hedges.length ).toBeGreaterThanOrEqual( 3 );
		for ( const h of hedges ) {

			expect( h.passable, h.id ).toBe( true );
			expect( h.walkable ).toBe( false );
			expect( h.drag ).toBeGreaterThan( 0.3 );
			expect( h.drag ).toBeLessThan( 1 );
			expect( 2 * h.half.y ).toBeGreaterThan( moverParams( CHILD ).height.stand );

		}

	} );

	it( 'makes the prankster a child: every height shrinks, the reach does not', () => {

		const adult = moverParams( 1 ), child = moverParams( CHILD );
		expect( child.height.stand ).toBeCloseTo( 1.8 * CHILD, 6 );
		expect( child.eye.stand ).toBeCloseTo( 1.68 * CHILD, 6 );
		expect( child.eye.prone ).toBeCloseTo( adult.eye.prone * CHILD, 6 );
		expect( child.headroom.prone ).toBeCloseTo( adult.headroom.prone * CHILD, 6 );
		expect( child.stepUp ).toBeUndefined(); // left to the mover's defaults
		expect( child.slideMuScale ).toBe( adult.slideMuScale );
		// The child stands under the drive's slab? No: it still has to crouch.
		expect( bottom( byId.slab ) - street( DITCH.x, 0 ) ).toBeLessThan( child.height.stand );

	} );

} );

describe( 'where the mayor can walk', () => {

	// What lies under the street (the slabs, the covers and the walls of the pipe) is not in his way.
	const solid = Object.values( byId ).filter( ( c ) => ! c.ladder && c.kind !== 'slab' && c.kind !== 'roadPatch' && c.kind !== 'pipeWall' );
	const inside = ( x, z, pad ) => solid.find( ( c ) => Math.abs( x - c.center.x ) < c.half.x + pad && Math.abs( z - c.center.z ) < c.half.z + pad );
	const N = Object.fromEntries( VILLAGE_NAV.nodes.map( ( n ) => [ n.id, n ] ) );

	it( 'keeps every node and every link clear of walls, hedges and the car', () => {

		for ( const n of VILLAGE_NAV.nodes ) expect( inside( n.x, n.z, 0.35 )?.id, n.id ).toBeUndefined();
		for ( const [ a, b ] of VILLAGE_NAV.links ) {

			expect( N[ a ] && N[ b ], `${ a } ${ b }` ).toBeTruthy();
			for ( let t = 0; t <= 1; t += 0.02 ) expect( inside( N[ a ].x + ( N[ b ].x - N[ a ].x ) * t, N[ a ].z + ( N[ b ].z - N[ a ].z ) * t, 0.32 )?.id, `${ a } to ${ b }` ).toBeUndefined();

		}

	} );

	it( 'stays at street level: no node in the ditch, and the graph is one piece', () => {

		for ( const n of VILLAGE_NAV.nodes ) expect( streetHeight( n.x, n.z ), n.id ).toBeGreaterThan( - 0.3 );
		const seen = new Set( [ VILLAGE_NAV.nodes[ 0 ].id ] );
		for ( let grew = true; grew; ) { grew = false; for ( const [ a, b ] of VILLAGE_NAV.links ) for ( const [ p, q ] of [ [ a, b ], [ b, a ] ] ) if ( seen.has( p ) && ! seen.has( q ) ) { seen.add( q ); grew = true; } }
		expect( seen.size ).toBe( VILLAGE_NAV.nodes.length );
		expect( VILLAGE_NAV.nodes.filter( ( n ) => n.hide ).length ).toBeGreaterThanOrEqual( 4 );
		expect( VILLAGE_NAV.nodes.filter( ( n ) => n.exit ).length ).toBeGreaterThanOrEqual( 4 );

	} );

	it( 'gives the mayor a round between his door, his car and his garden, on nodes of the graph', () => {

		expect( MAYOR.route.length ).toBeGreaterThanOrEqual( 3 );
		for ( const r of MAYOR.route ) expect( VILLAGE_NAV.nodes.some( ( n ) => Math.hypot( n.x - r.x, n.z - r.z ) < 0.05 ), `${ r.x } ${ r.z }` ).toBe( true );
		expect( inside( MAYOR.spawn.x, MAYOR.spawn.z, 0.35 ) ).toBeUndefined();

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
