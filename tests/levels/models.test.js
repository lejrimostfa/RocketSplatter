// The supermarket's outdoor models (src/levels/models.js, public/props/*.glb, built by
// assets/generated/supermarket_yard/build/build.py): each file has what the game reads, and each
// model stays close to the block that stands for it, so a ball that breaks on the block leaves its
// splat on the model.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { useSite, buildColliders } from '../../src/game/field.js';
import { modelPlace, modelOf } from '../../src/levels/models.js';

useSite( 'supermarket' );
const colliders = buildColliders( 'supermarket' );
useSite( 'field' );

// The JSON chunk of a GLB: its first mesh's attributes and the bounds of its positions.
function glb( name ) {

	const b = readFileSync( new URL( `../../public/props/${ name }.glb`, import.meta.url ) ), j = JSON.parse( b.subarray( 20, 20 + b.readUInt32LE( 12 ) ).toString() );
	const prims = j.meshes[ 0 ].primitives, a = prims[ 0 ].attributes, pos = j.accessors[ a.POSITION ];
	return { prims: prims.length, attributes: Object.keys( a ), indexed: prims[ 0 ].indices !== undefined, min: pos.min, max: pos.max, bytes: b.length };

}

describe( 'outdoor models', () => {

	it( 'each file is one indexed mesh with positions, normals, a paint atlas and vertex colours, and is small', () => {

		for ( const n of [ 'car', 'truck', 'container', 'facade', 'fence' ] ) {

			const g = glb( n );
			expect( g.prims, n ).toBe( 1 );
			expect( g.indexed, n ).toBe( true );
			for ( const k of [ 'POSITION', 'NORMAL', 'TEXCOORD_0', 'COLOR_0' ] ) expect( g.attributes, n ).toContain( k );
			expect( g.bytes, n ).toBeLessThan( 250000 );

		}

	} );

	it( 'a model stands in its block: within 0.6 m of the box on every side, and never under it', () => {

		for ( const kind of [ 'car', 'truck', 'container' ] ) {

			const g = glb( kind ), blocks = colliders.filter( ( c ) => c.block === kind );
			expect( blocks.length, kind ).toBeGreaterThanOrEqual( 1 );
			const c = blocks[ 0 ], at = modelPlace( c ), under = c.center.y - c.half.y - at.y, top = under + 2 * c.half.y;
			expect( at.y, kind ).toBeCloseTo( 0, 6 ); // on the ground, whatever the block's lift
			// Across and along: the marks' cast reaches 0.6 m from the block's face (paint/paintable.js castWorld).
			expect( g.max[ 0 ] - c.half.x, kind ).toBeLessThan( 0.6 ); expect( - g.min[ 0 ] - c.half.x, kind ).toBeLessThan( 0.6 );
			expect( g.max[ 2 ] - c.half.z, kind ).toBeLessThan( 0.6 ); expect( - g.min[ 2 ] - c.half.z, kind ).toBeLessThan( 0.6 );
			expect( g.max[ 0 ], kind ).toBeGreaterThan( c.half.x - 0.3 ); expect( g.max[ 2 ], kind ).toBeGreaterThan( c.half.z - 0.3 );
			// Up: its top at the block's, its underside no lower than 6 cm under the block's (a body passes under at the block's height).
			expect( Math.abs( g.max[ 1 ] - top ), kind ).toBeLessThan( 0.1 );
			expect( g.min[ 1 ], kind ).toBeGreaterThanOrEqual( under - 0.06 );

		}

	} );

	it( 'draws a car, the truck and a container as their model, and never a wall of the fence as the lot\'s posts', () => {

		const models = { car: 'CAR', truck: 'TRUCK', container: 'CONTAINER', facade: 'FACADE', fence: 'POSTS' }, statics = [ 'facade', 'fence' ];
		const drawn = colliders.filter( ( c ) => modelOf( c, models, statics ) ), kinds = new Set( drawn.map( ( c ) => c.block ) );
		expect( [ ...kinds ].sort() ).toEqual( [ 'car', 'container', 'truck' ] );
		expect( drawn.filter( ( c ) => c.block === 'car' ).length ).toBe( colliders.filter( ( c ) => c.block === 'car' ).length );
		// The four walls of the fence are blocks of kind `fence`: they keep their own box.
		const walls = colliders.filter( ( c ) => c.block === 'fence' );
		expect( walls ).toHaveLength( 4 );
		for ( const c of walls ) expect( modelOf( c, models, statics ), c.id ).toBeNull();
		// A model that did not load leaves its blocks to be drawn as boxes.
		expect( modelOf( colliders.find( ( c ) => c.block === 'car' ), { truck: 'TRUCK' }, statics ) ).toBeNull();

	} );

	it( 'the facade and the fence fit the building and the lot of the site', () => {

		const f = glb( 'facade' ), walls = colliders.filter( ( c ) => c.block === 'wall' || c.block === 'glassFront' || c.block === 'lintel' );
		const far = Math.max( ...walls.map( ( c ) => Math.abs( c.center.x ) + c.half.x ) );
		expect( f.max[ 0 ] ).toBeGreaterThan( 20 ); expect( f.max[ 0 ] ).toBeLessThan( 20.4 );
		expect( far ).toBeGreaterThanOrEqual( 20 - 1e-6 );
		const fence = colliders.filter( ( c ) => c.block === 'fence' ), lot = Math.max( ...fence.map( ( c ) => Math.abs( c.center.x ) + c.half.x ) ), n = glb( 'fence' );
		expect( Math.abs( n.max[ 0 ] - lot ) ).toBeLessThan( 0.3 );
		expect( n.max[ 1 ] ).toBeLessThan( 2.8 );

	} );

} );
