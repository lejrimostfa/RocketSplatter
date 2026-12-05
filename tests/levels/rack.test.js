// The supermarket's shelves as open racks (src/levels/rack.js, products.js): an eye and a body meet
// the shelf's box, a ball meets its boards and the packs that stand, passes where there is none, and
// a pack struck from the front can cross the shelf and fall in the next aisle.
import { describe, it, expect } from 'vitest';
import { mulberry32 } from '../../src/sim/rng.js';
import { createWorld } from '../../src/sim/world.js';
import { useSite, buildColliders, groundAt } from '../../src/game/field.js';
import { createProducts, PRODUCTS_DEFAULTS as G } from '../../src/levels/products.js';
import { rackParts } from '../../src/levels/rack.js';
import { BLOCKS } from '../../src/levels/kit.js';

useSite( 'supermarket' );
const colliders = buildColliders( 'supermarket' );
useSite( 'field' );
const BALL = { radius: 0.0087 };
const setup = () => { const world = createWorld( { groundAt, colliders } ), products = createProducts( { colliders, rng: mulberry32( 17 ) } ); return { world, products, c: colliders.filter( ( k ) => k.block === 'shelf' && k.half.z > 2 )[ 2 ] }; };
// Across the shelf, east to west, level, at height y and at z.
const across = ( c, y, z ) => [ { x: c.center.x + 1.6, y, z }, { x: c.center.x - 1.6, y, z } ];

describe( 'shelves as open racks', () => {

	it( 'is drawn with no box and takes no paint: a base, boards, a top and four posts', () => {

		for ( const k of [ 'shelf', 'shelfTop' ] ) expect( BLOCKS[ k ] ).toMatchObject( { bare: true, paint: false, goods: true } );
		const { c } = setup(), parts = rackParts( c, G );
		expect( parts ).toHaveLength( 1 + G.rows + 1 + 4 );
		// Every part is inside the shelf's box.
		for ( const [ x0, y0, z0, x1, y1, z1 ] of parts ) { expect( x0 ).toBeGreaterThanOrEqual( - c.half.x - 1e-9 ); expect( x1 ).toBeLessThanOrEqual( c.half.x + 1e-9 ); expect( y0 ).toBeGreaterThanOrEqual( 0 ); expect( y1 ).toBeLessThanOrEqual( 2 * c.half.y + 1e-9 ); expect( z0 ).toBeGreaterThanOrEqual( - c.half.z - 1e-9 ); expect( z1 ).toBeLessThanOrEqual( c.half.z + 1e-9 ); }
		// The top of a crawl bay hangs: no base, and only the boards above its underside.
		const top = colliders.find( ( k ) => k.block === 'shelfTop' );
		expect( rackParts( top, G ).every( ( b ) => b[ 1 ] >= 0 ) ).toBe( true );
		expect( rackParts( top, G ).length ).toBeLessThan( parts.length );

	} );

	it( 'still stops an eye and a body at its box', () => {

		const { world, c } = setup(), [ a, b ] = across( c, 1.2, c.center.z + 0.5 );
		const seen = world.segmentCast( a, b );
		expect( seen.colliderId ).toBe( c.id );
		expect( seen.point.x ).toBeCloseTo( c.center.x + c.half.x, 3 );

	} );

	it( 'stops a ball on a pack that stands, on a board, on a post, and lets it by where the row is empty', () => {

		const { world, products, c } = setup();
		const east = products.packs.filter( ( p ) => p.shelf === c.id && p.side === 1 && p.row === 2 ), p = east[ Math.floor( east.length / 2 ) ];
		const west = products.packs.filter( ( q ) => q.shelf === c.id && q.side === - 1 && q.row === 2 && Math.abs( q.lz - p.lz ) < ( q.size[ 2 ] + p.size[ 2 ] ) / 2 );
		expect( west.length ).toBeGreaterThanOrEqual( 1 );
		const line = across( c, p.y, p.z );
		// The pack's front, 1 cm proud of the shelf's face.
		let hit = world.segmentCast( ...line, BALL );
		expect( hit.colliderId ).toBe( c.id );
		expect( hit.point.x ).toBeCloseTo( p.x + p.size[ 0 ] / 2, 2 );
		expect( hit.normal.x ).toBeCloseTo( 1, 6 );
		// That pack gone: the ball crosses the shelf and meets the back of the pack that faced it.
		p.state = 'loose';
		hit = world.segmentCast( ...line, BALL );
		expect( hit.colliderId ).toBe( c.id );
		expect( hit.point.x ).toBeLessThan( c.center.x - 0.2 );
		expect( west.some( ( q ) => Math.abs( hit.point.x - ( q.x + q.size[ 0 ] / 2 ) ) < 0.02 ) ).toBe( true );
		// Those gone too: it flies out by the far side, into the next aisle.
		for ( const q of west ) q.state = 'loose';
		hit = world.segmentCast( ...line, BALL );
		expect( hit === null || hit.colliderId !== c.id ).toBe( true );
		// A board, whatever stands on it: the ball level with the third board breaks on its edge.
		const board = G.kick + 2 * G.pitch + G.board / 2;
		hit = world.segmentCast( ...across( c, board, p.z ), BALL );
		expect( hit.colliderId ).toBe( c.id );
		expect( hit.point.x ).toBeCloseTo( c.center.x + c.half.x, 2 );
		// A corner post.
		hit = world.segmentCast( ...across( c, 1.0, c.center.z + c.half.z - 0.02 ), BALL );
		expect( hit.colliderId ).toBe( c.id );
		// An eye is still stopped at the box, even through the emptied row.
		expect( world.segmentCast( ...line ).point.x ).toBeCloseTo( c.center.x + c.half.x, 3 );

	} );

	it( 'sends packs struck from the front across the shelf into the next aisle, the facing pack first', () => {

		const { products, c } = setup(), rng = mulberry32( 6 );
		const point = { x: c.center.x + c.half.x, y: 1.2, z: c.center.z + 0.4 }, west = { x: - 70, y: 0, z: 0 };
		const fell = products.burst( c.id, point, rng, 0xff0000, west );
		const through = fell.filter( ( p ) => p.side === 1 && p.sliding ), pushedOut = fell.filter( ( p ) => p.side === - 1 );
		expect( through.length ).toBeGreaterThanOrEqual( 1 );
		expect( pushedOut.length ).toBeGreaterThanOrEqual( 1 );
		// While it crosses, it stays at its board's height.
		const y0 = through[ 0 ].y;
		for ( let t = 0; t < 0.15; t += 1 / 60 ) products.step( 1 / 60, rng );
		expect( through[ 0 ].y ).toBeCloseTo( y0, 6 );
		for ( let t = 0; t < 5; t += 1 / 60 ) products.step( 1 / 60, rng );
		expect( products.loose ).toBe( 0 );
		// All of those lie in the west aisle; the ones not sent through lie in the east one.
		for ( const p of [ ...through, ...pushedOut ] ) expect( p.x, `pack ${ p.id }` ).toBeLessThan( c.center.x - c.half.x );
		for ( const p of fell.filter( ( q ) => q.side === 1 && ! through.includes( q ) ) ) expect( p.x ).toBeGreaterThan( c.center.x + c.half.x - 0.05 );
		expect( fell.every( ( p ) => p.state === 'rest' && ! p.sliding ) ).toBe( true );
		// A ball that came through and struck the far packs from behind sends them out of their own face.
		const back = products.burst( c.id, { x: c.center.x - c.half.x + 0.2, y: 0.8, z: c.center.z - 1 }, rng, 0xff0000, west );
		expect( back.length ).toBeGreaterThanOrEqual( 1 );
		expect( back.every( ( p ) => p.side === - 1 && ! p.sliding && p.vx < 0 ) ).toBe( true );
		// A new round: all back, none sliding.
		products.reset();
		expect( products.packs.every( ( p ) => p.state === 'shelf' && ! p.sliding ) ).toBe( true );

	} );

} );
