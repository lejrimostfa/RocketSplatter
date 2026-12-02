// The supermarket blockout (src/levels/supermarket/site.js, kit.js,
// navGrid.js): its blocks stand inside the walls without overlapping, the
// spawns are free, and the bots' grid reaches every aisle.
import { describe, it, expect, afterAll } from 'vitest';
import { useSite, buildColliders, groundAt, SPAWNS, siteNav, FIELD } from '../../src/game/field.js';
import { createWorld } from '../../src/sim/world.js';
import { LAYOUT, BOUNDS, ZONES } from '../../src/levels/supermarket/site.js';
import { BLOCKS } from '../../src/levels/kit.js';
import { createBus } from '../../src/core/bus.js';
import { createMover } from '../../src/sim/movement.js';

useSite( 'supermarket' );
const colliders = buildColliders( 'supermarket' );
const world = createWorld( { groundAt, colliders } );
const nav = siteNav( world );
world.nav = nav;

describe( 'supermarket', () => {

	afterAll( () => useSite( 'field' ) );

	it( 'takes its own bounds and spawns', () => {

		expect( FIELD ).toEqual( BOUNDS );
		expect( SPAWNS.home ).toHaveLength( 1 );
		expect( SPAWNS.away.length ).toBeGreaterThanOrEqual( 2 );

	} );

	it( 'gives one collider per block, of a known kind, inside the bounds', () => {

		expect( colliders ).toHaveLength( LAYOUT.length );
		for ( const c of colliders ) {

			expect( BLOCKS[ c.block ], c.id ).toBeTruthy();
			expect( Math.abs( c.center.x ) + c.half.x, c.id ).toBeLessThanOrEqual( BOUNDS.halfX + 1e-6 );
			expect( Math.abs( c.center.z ) + c.half.z, c.id ).toBeLessThanOrEqual( BOUNDS.halfZ + 1e-6 );

		}

	} );

	it( 'lets nothing but walls touch: the furniture stands apart', () => {

		// The three pieces of a run of shelves touch each other: a run counts as one.
		const run = ( c ) => ( c.block === 'shelf' || c.block === 'shelfTop' ? c.id.slice( 0, - 1 ) : c.id );
		const free = colliders.filter( ( c ) => ! [ 'wall', 'glassFront', 'roof' ].includes( c.block ) && c.yaw === 0 );
		for ( const a of free ) for ( const b of free ) {

			if ( run( a ) === run( b ) ) continue;
			const gap = Math.max( Math.abs( a.center.x - b.center.x ) - a.half.x - b.half.x, Math.abs( a.center.z - b.center.z ) - a.half.z - b.half.z );
			expect( gap, `${ a.id } ${ b.id }` ).toBeGreaterThan( 0.9 );

		}

	} );

	it( 'puts every spawn on free floor', () => {

		for ( const s of [ ...SPAWNS.home, ...SPAWNS.away ] ) expect( nav.standable( s.x, s.z ), `${ s.x } ${ s.z }` ).toBe( true );

	} );

	it( 'has grid nodes in every aisle, and a route from the entrance to the back of each', () => {

		const xs = new Set( nav.nodes.map( ( n ) => n.x.toFixed( 2 ) ) );
		const runs = colliders.filter( ( c ) => c.block === 'shelfTop' && c.center.z < 0 ).sort( ( a, b ) => a.center.x - b.center.x );
		for ( let i = 0; i < runs.length - 1; i ++ ) {

			const mid = ( runs[ i ].center.x + runs[ i + 1 ].center.x ) / 2;
			expect( xs.has( mid.toFixed( 2 ) ), `aisle at x ${ mid }` ).toBe( true );
			// Walk the route by its waypoints from the entrance to the middle of the north run of this aisle.
			const goal = { x: mid, z: - 8 };
			let at = { x: SPAWNS.home[ 0 ].x, z: SPAWNS.home[ 0 ].z }, hops = 0;
			while ( hops < 60 ) {

				const t = nav.route( at, goal, `t${ i }` );
				if ( ! t.waypoint ) { expect( nav.walkable( at, t ) ).toBe( true ); break; }
				at = { x: t.x, z: t.z };
				hops ++;

			}

			expect( hops, `aisle ${ i }` ).toBeLessThan( 60 );

		}

	} );

	it( 'shuts the cell: its places stand free, nobody walks in or out, its door is on the shop floor', () => {

		const { inside, exit } = ZONES.cell;
		expect( nav.standable( exit.x, exit.z ) ).toBe( true );
		for ( const s of inside ) {

			expect( nav.standable( s.x, s.z ), `${ s.x } ${ s.z }` ).toBe( true );
			expect( nav.walkable( s, exit ) ).toBe( false );
			expect( nav.walkable( exit, s ) ).toBe( false );
			for ( const o of inside ) if ( o !== s ) expect( Math.hypot( o.x - s.x, o.z - s.z ) ).toBeGreaterThan( 1 );

		}

		for ( const sp of [ ...SPAWNS.home, ...SPAWNS.away ] ) expect( Math.hypot( sp.x - exit.x, sp.z - exit.z ) ).toBeGreaterThan( 2 );

	} );

	it( 'has a crawl bay in every run of shelves: a prone body crosses it, a crouched one and the bots do not', () => {

		const bays = colliders.filter( ( c ) => c.block === 'shelfTop' );
		expect( bays ).toHaveLength( 14 );
		expect( bays.filter( ( c ) => c.bay.full ).length ).toBe( 7 );
		const bus = createBus();
		for ( const c of bays.slice( 0, 4 ) ) {

			const west = { x: c.center.x - 1.6, z: c.center.z }, east = { x: c.center.x + 1.6, z: c.center.z };
			// The bots' and the staff's routes do not go through.
			expect( nav.walkable( west, east ), c.id ).toBe( false );
			const cross = ( posture ) => {

				const mover = createMover( { id: `m${ c.id }${ posture }`, bus, world, start: { pos: { x: west.x, y: 0, z: west.z }, yaw: - Math.PI / 2 } } );
				const input = { moveX: 0, moveZ: 1, yaw: - Math.PI / 2, pitch: 0, sprint: false, crouch: posture === 'crouch', prone: posture === 'prone', lean: 0, slide: false, vault: false };
				for ( let t = 0; t < 12; t += 1 / 60 ) mover.step( 1 / 60, input );
				return mover.state;

			};
			const prone = cross( 'prone' );
			expect( prone.posture, c.id ).toBe( 'prone' );
			expect( prone.pos.x, `${ c.id } prone` ).toBeGreaterThan( c.center.x + 0.6 );
			expect( cross( 'crouch' ).pos.x, `${ c.id } crouched` ).toBeLessThan( c.center.x - 0.6 );

		}

	} );

	it( 'is roofed, with skylights, and the roof is no cover for the bots', () => {

		const roof = colliders.filter( ( c ) => c.block === 'roof' );
		expect( roof ).toHaveLength( 4 );
		for ( const c of roof ) { expect( c.cover ).toBe( false ); expect( c.center.y - c.half.y ).toBeCloseTo( 3.5, 6 ); }
		// The sky shows straight up from a skylit aisle, not from the next one.
		const up = ( x ) => world.segmentCast( { x, y: 1.6, z: 10 }, { x, y: 30, z: 10 } );
		expect( up( - 6.9 ) ).toBeNull();
		expect( up( - 10.3 )?.colliderId ).toMatch( /^roof/ );

	} );

} );
