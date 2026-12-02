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
const shelves = colliders.filter( ( c ) => c.block === 'shelf' );
const make = ( o = {} ) => createProducts( { colliders, rng: mulberry32( 17 ), ...o } );
const fall = ( products, seconds, rng = mulberry32( 2 ) ) => { const spills = []; for ( let t = 0; t < seconds; t += 1 / 60 ) spills.push( ...products.step( 1 / 60, rng ) ); return spills; };

describe( 'products', () => {

	it( 'fills both long faces of every shelf, within the shelf and its height', () => {

		const { packs } = make();
		expect( packs.length ).toBeGreaterThan( 3000 );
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

} );
