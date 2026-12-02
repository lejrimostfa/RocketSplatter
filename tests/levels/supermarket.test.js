// The supermarket blockout (src/levels/supermarket/site.js, kit.js,
// navGrid.js): its blocks stand inside the walls without overlapping, the
// spawns are free, and the bots' grid reaches every aisle.
import { describe, it, expect, afterAll } from 'vitest';
import { useSite, buildColliders, groundAt, SPAWNS, siteNav, FIELD } from '../../src/game/field.js';
import { createWorld } from '../../src/sim/world.js';
import { LAYOUT, BOUNDS, ZONES } from '../../src/levels/supermarket/site.js';
import { BLOCKS } from '../../src/levels/kit.js';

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

		const free = colliders.filter( ( c ) => c.block !== 'wall' && c.block !== 'glassFront' && c.yaw === 0 );
		for ( const a of free ) for ( const b of free ) {

			if ( a === b ) continue;
			const gap = Math.max( Math.abs( a.center.x - b.center.x ) - a.half.x - b.half.x, Math.abs( a.center.z - b.center.z ) - a.half.z - b.half.z );
			expect( gap, `${ a.id } ${ b.id }` ).toBeGreaterThan( 0.9 );

		}

	} );

	it( 'puts every spawn on free floor', () => {

		for ( const s of [ ...SPAWNS.home, ...SPAWNS.away ] ) expect( nav.standable( s.x, s.z ), `${ s.x } ${ s.z }` ).toBe( true );

	} );

	it( 'has grid nodes in every aisle, and a route from the entrance to the back of each', () => {

		const xs = new Set( nav.nodes.map( ( n ) => n.x.toFixed( 2 ) ) );
		const runs = colliders.filter( ( c ) => c.block === 'shelf' && c.center.z < 0 ).sort( ( a, b ) => a.center.x - b.center.x );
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

} );
