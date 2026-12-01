// The plain parts of the living air: the box that follows the camera, the
// swarm placement, the wisps and the lone flies (src/game/airMath.js, airPools.js).
import { describe, it, expect } from 'vitest';
import { wrapAround, normaliseArea, placeSwarms, seeded } from '../../src/game/airMath.js';
import { createWispPool, createFlyPool } from '../../src/game/airPools.js';

describe( 'mote box', () => {

	it( 'keeps any value inside the box around the camera', () => {

		for ( const v of [ - 1000.3, - 14, 0, 13.9, 14, 99.7, 1e5 ] ) {

			const w = wrapAround( v, 5, 28 );
			expect( w ).toBeGreaterThanOrEqual( 5 - 14 );
			expect( w ).toBeLessThan( 5 + 14 );

		}

	} );

	it( 'moves by whole boxes only, so a mote keeps its place in the pattern', () => {

		const w = wrapAround( 47.25, 0, 28 );
		expect( ( 47.25 - w ) / 28 ).toBeCloseTo( Math.round( ( 47.25 - w ) / 28 ) );
		expect( wrapAround( 3, 0, 28 ) ).toBe( 3 );

	} );

} );

describe( 'swarm placement', () => {

	const area = { halfX: 9, halfZ: 14 };

	it( 'puts every swarm inside the area, with the count asked for', () => {

		const sw = placeSwarms( { rnd: seeded( 1 ), area, count: 7 } );
		expect( sw ).toHaveLength( 7 );
		const a = normaliseArea( area );
		for ( const s of sw ) {

			expect( s.x ).toBeGreaterThan( a.minX );
			expect( s.x ).toBeLessThan( a.maxX );
			expect( s.z ).toBeGreaterThan( a.minZ );
			expect( s.z ).toBeLessThan( a.maxZ );
			expect( s.count ).toBeGreaterThanOrEqual( 15 );
			expect( s.count ).toBeLessThanOrEqual( 40 );

		}

	} );

	it( 'is the same for the same seed, and keeps swarms apart', () => {

		const a = placeSwarms( { rnd: seeded( 5 ), area, count: 6 } ), b = placeSwarms( { rnd: seeded( 5 ), area, count: 6 } );
		expect( a ).toEqual( b );
		for ( let i = 0; i < a.length; i ++ ) for ( let j = i + 1; j < a.length; j ++ ) expect( Math.hypot( a[ i ].x - a[ j ].x, a[ i ].z - a[ j ].z ) ).toBeGreaterThan( 2 );

	} );

	it( 'avoids a forbidden zone and starts near the hinted spots', () => {

		const spots = [ { x: 6, z: 10 }, { x: - 6, z: - 10 } ];
		const sw = placeSwarms( { rnd: seeded( 9 ), area, count: 6, spots, avoid: ( x ) => Math.abs( x ) < 2 } );
		for ( const s of sw ) expect( Math.abs( s.x ) ).toBeGreaterThanOrEqual( 2 );
		expect( Math.hypot( sw[ 0 ].x - 6, sw[ 0 ].z - 10 ) ).toBeLessThan( 3 );
		expect( Math.hypot( sw[ 1 ].x + 6, sw[ 1 ].z + 10 ) ).toBeLessThan( 3 );

	} );

} );

describe( 'dust wisps', () => {

	const make = ( extra = {} ) => {

		let gust = 1;
		const pool = createWispPool( {
			count: 4, rnd: seeded( 3 ), ground: () => 0.1,
			pick: ( o ) => { o.x = 1; o.z = 2; return true; },
			velocityAt: ( x, z, o ) => { o.x = 2; o.z = 0; },
			gustAt: () => gust, ...extra,
		} );
		return { pool, setGust: ( g ) => { gust = g; } };

	};

	it( 'rise, drift downwind, and stay between 0 and 0.4 m high', () => {

		const { pool } = make();
		for ( let s = 0; s < 400; s ++ ) {

			pool.update( 0.05 );
			for ( let i = 0; i < 4; i ++ ) {

				const y = pool.data[ i * 4 + 1 ], a = pool.data[ i * 4 + 3 ];
				expect( a ).toBeGreaterThanOrEqual( 0 );
				expect( a ).toBeLessThanOrEqual( 1 );
				if ( a > 0 ) { expect( y ).toBeGreaterThan( 0 ); expect( y - 0.1 ).toBeLessThan( 0.4 ); }

			}

		}

		const x0 = pool.data[ 0 ];
		pool.update( 0.5 );
		expect( pool.data[ 0 ] ).toBeGreaterThan( x0 - 1e-6 ); // along +x, or reborn at x 1

	} );

	it( 'are born again when they die, and a gust makes them stronger', () => {

		const calm = make(), blow = make();
		calm.setGust( 0 ); blow.setGust( 1 );
		const first = calm.pool.born;
		for ( let s = 0; s < 600; s ++ ) { calm.pool.update( 0.05 ); blow.pool.update( 0.05 ); }
		expect( calm.pool.born ).toBeGreaterThan( first );
		const peak = ( p ) => Math.max( ...Array.from( { length: 4 }, ( _, i ) => p.data[ i * 4 + 3 ] ) );
		let pc = 0, pb = 0;
		for ( let s = 0; s < 400; s ++ ) { calm.pool.update( 0.05 ); blow.pool.update( 0.05 ); pc = Math.max( pc, peak( calm.pool ) ); pb = Math.max( pb, peak( blow.pool ) ); }
		expect( pb ).toBeGreaterThan( pc );

	} );

	it( 'wait when no birth point is found', () => {

		const { pool } = make( { pick: () => false } );
		pool.update( 1 );
		for ( let i = 0; i < 4; i ++ ) expect( pool.data[ i * 4 + 3 ] ).toBe( 0 );

	} );

} );

describe( 'lone flies', () => {

	it( 'cross near the camera, then vanish and rest', () => {

		const f = createFlyPool( { count: 3, rnd: seeded( 11 ), ground: () => 0 } );
		let seen = 0, closest = 1e9, maxAlpha = 0;
		for ( let s = 0; s < 4000; s ++ ) {

			f.update( 0.05, 10, - 4 );
			for ( let i = 0; i < 3; i ++ ) {

				const a = f.data[ i * 4 + 3 ];
				if ( a > 0 ) { seen ++; maxAlpha = Math.max( maxAlpha, a ); closest = Math.min( closest, Math.hypot( f.data[ i * 4 ] - 10, f.data[ i * 4 + 2 ] + 4 ) ); expect( f.data[ i * 4 + 1 ] ).toBeGreaterThan( 0.3 ); }

			}

		}

		expect( seen ).toBeGreaterThan( 0 );
		expect( seen ).toBeLessThan( 4000 * 3 * 0.8 ); // they rest a good part of the time
		expect( closest ).toBeLessThan( 4.5 );
		expect( maxAlpha ).toBeLessThanOrEqual( 1 );

	} );

} );
