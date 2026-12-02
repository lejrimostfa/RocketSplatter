// The goods on the supermarket's shelves (src/levels/products.js): they fill
// the shelves inside their faces, a ball knocks off the packs near it on its
// own side, they fall, bounce and lie flat on the floor, and a new round
// puts them back.
import { describe, it, expect } from 'vitest';
import { mulberry32 } from '../../src/sim/rng.js';
import { useSite, buildColliders } from '../../src/game/field.js';
import { createProducts } from '../../src/levels/products.js';

useSite( 'supermarket' );
const colliders = buildColliders( 'supermarket' );
useSite( 'field' );
// The long pieces of the runs of shelves (a run is two shelves and the top of a crawl bay).
const shelves = colliders.filter( ( c ) => c.block === 'shelf' && c.half.z > 2 );
const bays = colliders.filter( ( c ) => c.block === 'shelfTop' );
const make = ( o = {} ) => createProducts( { colliders, rng: mulberry32( 17 ), ...o } );
const fall = ( products, seconds, rng = mulberry32( 2 ) ) => { const spills = []; for ( let t = 0; t < seconds; t += 1 / 60 ) spills.push( ...products.step( 1 / 60, rng ) ); return spills; };

describe( 'products', () => {

	it( 'fills both long faces of every shelf, within the shelf and its height', () => {

		const { packs } = make();
		expect( packs.length ).toBeGreaterThan( 3000 );
		// Nothing stands in an empty crawl bay; in a full one, packs stand on the floor in both mouths.
		for ( const c of bays ) {

			const low = packs.filter( ( p ) => p.shelf === c.id && p.y < 0.54 );
			if ( ! c.bay.full ) { expect( low, c.id ).toHaveLength( 0 ); continue; }
			expect( low.length, c.id ).toBeGreaterThanOrEqual( 8 );
			expect( low.every( ( p ) => p.bay && Math.abs( p.y - p.size[ 1 ] / 2 ) < 1e-9 && p.y + p.size[ 1 ] / 2 < 0.54 ) ).toBe( true );

		}
		for ( const c of shelves ) {

			const mine = packs.filter( ( p ) => p.shelf === c.id );
			expect( new Set( mine.map( ( p ) => p.side ) ).size ).toBe( 2 );
			for ( const p of mine ) {

				expect( Math.abs( p.z - c.center.z ) + p.size[ 2 ] / 2 ).toBeLessThan( c.half.z );
				expect( p.y + p.size[ 1 ] / 2 ).toBeLessThan( c.center.y + c.half.y );
				// Its front stands 1 cm proud of the face, its back inside the shelf.
				const out = Math.abs( p.x - c.center.x ) + p.size[ 0 ] / 2 - c.half.x;
				expect( out ).toBeCloseTo( 0.01, 3 );

			}

		}

	} );

	it( 'knocks off a few packs near the ball, on its side only, and lays them flat on the floor', () => {

		const products = make(), c = shelves[ 3 ];
		const point = { x: c.center.x + c.half.x, y: 1.0, z: c.center.z + 1 };
		const fell = products.burst( c.id, point, mulberry32( 5 ) );
		expect( fell.length ).toBeGreaterThanOrEqual( 2 );
		expect( fell.length ).toBeLessThan( 12 );
		expect( fell.every( ( p ) => p.side === 1 ) ).toBe( true );
		expect( products.burst( 'wallN', point, mulberry32( 5 ) ) ).toEqual( [] );
		const spills = fall( products, 4 );
		expect( products.loose ).toBe( 0 );
		for ( const p of fell ) {

			expect( p.state ).toBe( 'rest' );
			expect( p.y ).toBeCloseTo( ( p.rx ? p.size[ 2 ] : p.size[ 1 ] ) / 2, 6 );
			// Out of the east face, into the aisle.
			expect( p.x ).toBeGreaterThan( c.center.x + c.half.x - 0.05 );

		}

		expect( spills.length ).toBeLessThanOrEqual( fell.length );

	} );

	it( 'keeps at most maxLoose packs moving, and puts every pack back for a new round', () => {

		const products = make( { params: { maxLoose: 5 } } ), c = shelves[ 0 ], rng = mulberry32( 8 );
		for ( let z = - 3; z <= 3; z += 0.5 ) products.burst( c.id, { x: c.center.x - c.half.x, y: 0.8, z: c.center.z + z }, rng );
		expect( products.loose ).toBeLessThanOrEqual( 5 );
		expect( products.packs.filter( ( p ) => p.state === 'rest' ).length ).toBeGreaterThan( 0 );
		products.reset();
		expect( products.loose ).toBe( 0 );
		expect( products.packs.every( ( p ) => p.state === 'shelf' ) ).toBe( true );
		expect( products.packs.every( ( p ) => p.x === p.home.x && p.y === p.home.y && p.z === p.home.z ) ).toBe( true );

	} );

	it( 'lets a crawling body push the goods of a full bay along its way, and only those', () => {

		const products = make(), c = bays.find( ( b ) => b.bay.full ), rng = mulberry32( 3 );
		const mouth = { x: c.center.x - c.half.x, z: c.center.z }, east = { x: 1, z: 0 };
		const pushed = products.shove( mouth, east, rng );
		expect( pushed.length ).toBeGreaterThanOrEqual( 3 );
		expect( pushed.every( ( p ) => p.bay && p.side === - 1 && p.vx > 0 ) ).toBe( true );
		// Beside a plain shelf nothing moves.
		expect( products.shove( { x: shelves[ 0 ].center.x - shelves[ 0 ].half.x, z: shelves[ 0 ].center.z }, east, rng ) ).toEqual( [] );
		fall( products, 3 );
		expect( pushed.every( ( p ) => p.state === 'rest' ) ).toBe( true );

	} );

} );
