// The goods that lie on the supermarket's floor (src/levels/productsFloor.js): a ball's cast meets
// them in the real world, a ball that breaks on one paints it and knocks it away, a body that
// walks into them kicks them along, and their landings are listed for the sound.
import { describe, it, expect } from 'vitest';
import { mulberry32 } from '../../src/sim/rng.js';
import { createWorld } from '../../src/sim/world.js';
import { useSite, buildColliders, groundAt } from '../../src/game/field.js';
import { createProducts } from '../../src/levels/products.js';
import { createGoodsFloor, GOODS } from '../../src/levels/productsFloor.js';
import { voiceFor } from '../../src/audio/mix.js';

useSite( 'supermarket' );
const colliders = buildColliders( 'supermarket' );
const world = createWorld( { groundAt, colliders } );
useSite( 'field' );
const shelf = colliders.filter( ( c ) => c.block === 'shelf' && c.half.z > 2 )[ 0 ];

// A ball on the shelf's east face: packs fall into the aisle and come to rest.
function spill( color = 0xff2060 ) {

	const products = createProducts( { colliders, rng: mulberry32( 17 ) } ), floor = createGoodsFloor( { products } ), rng = mulberry32( 4 );
	const fell = products.burst( shelf.id, { x: shelf.center.x + shelf.half.x, y: 0.8, z: shelf.center.z + 1 }, rng, color );
	const landings = [];
	const run = ( seconds ) => { for ( let t = 0; t < seconds; t += 1 / 60 ) { products.step( 1 / 60, rng ); landings.push( ...products.landed.map( ( p ) => p.id ) ); } };
	run( 4 );
	return { products, floor, fell, rng, run, landings };

}

describe( 'goods on the floor', () => {

	it( 'lists every pack that struck the floor, for the sound, and the sound has a voice', () => {

		const { fell, landings, products } = spill();
		expect( fell.length ).toBeGreaterThanOrEqual( 3 );
		for ( const p of fell ) expect( landings, `pack ${ p.id }` ).toContain( p.id );
		expect( products.landed ).toHaveLength( 0 ); // nothing moves any more
		const ctx = { localPlayerId: 'you', environment: 'indoor', listener: { pos: { x: 0, y: 1.6, z: 0 }, forward: { x: 0, y: 0, z: - 1 }, up: { x: 0, y: 1, z: 0 } } };
		const near = voiceFor( 'goodsFell', { point: { x: 1, y: 0.1, z: - 2 }, count: 4, speed: 4 }, ctx ), far = voiceFor( 'goodsFell', { point: { x: 1, y: 0.1, z: - 30 }, count: 4, speed: 4 }, ctx );
		expect( near.layers[ 0 ] ).toMatchObject( { recipe: 'clatter' } );
		expect( near.gain ).toBeGreaterThan( far.gain );

	} );

	it( 'takes the paint of the ball that knocked it off its shelf, the nearest most', () => {

		const { fell, products } = spill( 0x20c040 );
		expect( fell.every( ( p ) => p.tint === 0x20c040 && p.paint >= 0.25 && p.paint <= 0.75 ) ).toBe( true );
		expect( new Set( fell.map( ( p ) => p.paint.toFixed( 2 ) ) ).size ).toBeGreaterThan( 1 );
		expect( products.dirty.length ).toBe( fell.length );
		products.reset();
		expect( products.packs.every( ( p ) => p.paint === 0 && ! p.down ) ).toBe( true );
		expect( products.fallen ).toHaveLength( 0 );

	} );

	it( 'is in the way of a ball: the cast of the real world meets a pack, and the ball paints and knocks it', () => {

		const { fell, products, floor, rng, run } = spill();
		const caps = floor.shapes();
		expect( caps ).toHaveLength( fell.length );
		expect( floor.shapes() ).toBe( caps ); // the same list while nothing moves
		// Each capsule lies within its pack, on the floor.
		for ( const k of caps ) {

			const p = products.packs[ k.bone ];
			expect( k.a.y - k.r ).toBeGreaterThanOrEqual( - 1e-6 );
			expect( Math.hypot( ( k.a.x + k.b.x ) / 2 - p.x, ( k.a.z + k.b.z ) / 2 - p.z ) ).toBeLessThan( 1e-6 );
			expect( k.r ).toBeLessThanOrEqual( Math.max( ...p.size ) / 2 );

		}

		// Without the shapes a ball shot down at a pack reaches the floor; with them it stops on the pack.
		const p = fell[ 0 ], from = { x: p.x + 0.9, y: 1.5, z: p.z }, to = { x: p.x - 0.2, y: - 0.3, z: p.z }, ball = { radius: 0.0087 };
		expect( world.segmentCast( from, to, ball ).colliderId ).toBe( 'ground' );
		world.setPlayerShape( GOODS, caps );
		const hit = world.segmentCast( from, to, ball );
		expect( hit ).toMatchObject( { playerId: GOODS, bodyPart: 'pack', surface: 'plastic' } );
		const struck = products.packs[ hit.segment ], at = { x: struck.x, z: struck.z };
		expect( struck.down ).toBe( true );
		expect( floor.hit( hit.segment, 0x3050ff, { x: - 60, y: - 30, z: 0 }, rng ) ).toBe( struck );
		expect( struck ).toMatchObject( { tint: 0x3050ff, paint: 0.85, state: 'loose', down: false } );
		expect( floor.shapes() ).toHaveLength( fell.length - 1 );
		run( 3 );
		// Knocked along the ball's way (west), and at rest again: a shape again.
		expect( struck.state ).toBe( 'rest' );
		expect( struck.x ).toBeLessThan( at.x - 0.1 );
		expect( floor.shapes() ).toHaveLength( fell.length );
		expect( floor.hit( 0, 0x3050ff, { x: 1, y: 0, z: 0 }, rng ) ).toBeNull(); // a pack still on its shelf
		world.setPlayerShape( GOODS, null );

	} );

	it( 'is kicked along by a body that walks into it, and left alone by one that stands or passes beside', () => {

		const { fell, products, floor, rng, run } = spill();
		const p = fell[ 0 ], at = { x: p.x, z: p.z };
		expect( floor.kick( { x: p.x, y: 0, z: p.z }, { x: 0, z: 0 }, rng ) ).toBe( 0 ); // standing on it
		expect( floor.kick( { x: p.x + 5, y: 0, z: p.z + 5 }, { x: 0, z: 1.4 }, rng ) ).toBe( 0 ); // walking elsewhere
		expect( floor.kick( { x: p.x, y: 2.2, z: p.z }, { x: 0, z: 1.4 }, rng ) ).toBe( 0 ); // crawling in the duct above
		expect( floor.kick( { x: p.x, y: 0, z: p.z - 0.1 }, { x: 0, z: 1.4 }, rng ) ).toBeGreaterThanOrEqual( 1 );
		expect( p.state ).toBe( 'loose' );
		run( 3 );
		expect( p.state ).toBe( 'rest' );
		expect( p.z ).toBeGreaterThan( at.z + 0.1 ); // along the body's way (south)
		expect( products.loose ).toBe( 0 );

	} );

	it( 'gives the world only the newest packs when many lie about', () => {

		const { products, rng } = spill();
		const floor = createGoodsFloor( { products, params: { maxShapes: 2 } } );
		for ( let z = - 3; z <= 3; z += 0.5 ) products.burst( shelf.id, { x: shelf.center.x + shelf.half.x, y: 0.8, z: shelf.center.z + z }, rng );
		for ( let t = 0; t < 4; t += 1 / 60 ) products.step( 1 / 60, rng );
		expect( products.fallen.length ).toBeGreaterThan( 2 );
		expect( floor.shapes() ).toHaveLength( 2 );
		expect( floor.shapes()[ 1 ].bone ).toBe( products.fallen.at( - 1 ).id );

	} );

} );
