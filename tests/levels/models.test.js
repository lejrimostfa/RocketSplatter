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

// The triangles of a GLB's first mesh, read from its binary chunk: [ [ ax, ay, az ], [ b... ], [ c... ] ].
function triangles( name ) {

	const b = readFileSync( new URL( `../../public/props/${ name }.glb`, import.meta.url ) ), jl = b.readUInt32LE( 12 ), j = JSON.parse( b.subarray( 20, 20 + jl ).toString() ), bin = b.subarray( 20 + jl + 8 );
	const view = ( acc ) => { const a = j.accessors[ acc ], v = j.bufferViews[ a.bufferView ]; return { a, at: ( v.byteOffset ?? 0 ) + ( a.byteOffset ?? 0 ) }; };
	const prim = j.meshes[ 0 ].primitives[ 0 ], P = view( prim.attributes.POSITION ), I = view( prim.indices ), out = [];
	const pos = ( i ) => [ 0, 1, 2 ].map( ( k ) => bin.readFloatLE( P.at + ( i * 3 + k ) * 4 ) ), idx = ( i ) => ( I.a.componentType === 5125 ? bin.readUInt32LE( I.at + i * 4 ) : bin.readUInt16LE( I.at + i * 2 ) );
	for ( let i = 0; i < I.a.count; i += 3 ) out.push( [ pos( idx( i ) ), pos( idx( i + 1 ) ), pos( idx( i + 2 ) ) ] );
	return out;

}

// The first surface a ray from far outside meets, along -dir toward the model: its normal must look back at the eye.
// Three.js draws one side of a face: a face wound the wrong way is a hole.
function seenFrom( tris, from, dir ) {

	let best = null;
	for ( const [ a, b, c ] of tris ) {

		const e1 = [ 0, 1, 2 ].map( ( k ) => b[ k ] - a[ k ] ), e2 = [ 0, 1, 2 ].map( ( k ) => c[ k ] - a[ k ] );
		const h = [ dir[ 1 ] * e2[ 2 ] - dir[ 2 ] * e2[ 1 ], dir[ 2 ] * e2[ 0 ] - dir[ 0 ] * e2[ 2 ], dir[ 0 ] * e2[ 1 ] - dir[ 1 ] * e2[ 0 ] ], det = e1[ 0 ] * h[ 0 ] + e1[ 1 ] * h[ 1 ] + e1[ 2 ] * h[ 2 ];
		if ( Math.abs( det ) < 1e-10 ) continue;
		const s = [ 0, 1, 2 ].map( ( k ) => from[ k ] - a[ k ] ), u = ( s[ 0 ] * h[ 0 ] + s[ 1 ] * h[ 1 ] + s[ 2 ] * h[ 2 ] ) / det;
		if ( u < 0 || u > 1 ) continue;
		const q = [ s[ 1 ] * e1[ 2 ] - s[ 2 ] * e1[ 1 ], s[ 2 ] * e1[ 0 ] - s[ 0 ] * e1[ 2 ], s[ 0 ] * e1[ 1 ] - s[ 1 ] * e1[ 0 ] ], v = ( dir[ 0 ] * q[ 0 ] + dir[ 1 ] * q[ 1 ] + dir[ 2 ] * q[ 2 ] ) / det;
		if ( v < 0 || u + v > 1 ) continue;
		const t = ( e2[ 0 ] * q[ 0 ] + e2[ 1 ] * q[ 1 ] + e2[ 2 ] * q[ 2 ] ) / det;
		if ( t > 1e-6 && ( ! best || t < best.t ) ) best = { t, facing: det }; // det > 0: the face looks back along the ray
	}

	return best;

}

describe( 'outdoor models', () => {

	it( 'have no hole: from above, from each side and from each end, the first face met looks at the eye', () => {

		for ( const name of [ 'car', 'truck', 'container' ] ) {

			const tris = triangles( name ), g = glb( name ), holes = [];
			const cx = ( g.min[ 0 ] + g.max[ 0 ] ) / 2, cz = ( g.min[ 2 ] + g.max[ 2 ] ) / 2;
			// A grid of rays down from above, and across from the four sides, a little inside the bounds.
			for ( let u = 0.06; u < 1; u += 0.04 ) for ( let v = 0.1; v < 1; v += 0.1 ) {

				const x = g.min[ 0 ] + ( g.max[ 0 ] - g.min[ 0 ] ) * v, z = g.min[ 2 ] + ( g.max[ 2 ] - g.min[ 2 ] ) * u, y = g.min[ 1 ] + ( g.max[ 1 ] - g.min[ 1 ] ) * v;
				for ( const [ label, from, dir ] of [ [ `top ${ x.toFixed( 2 ) },${ z.toFixed( 2 ) }`, [ x, 20, z ], [ 0, - 1, 0 ] ], [ `east ${ y.toFixed( 2 ) },${ z.toFixed( 2 ) }`, [ 20, y, z ], [ - 1, 0, 0 ] ], [ `west ${ y.toFixed( 2 ) },${ z.toFixed( 2 ) }`, [ - 20, y, z ], [ 1, 0, 0 ] ],
					[ `front ${ x.toFixed( 2 ) },${ y.toFixed( 2 ) }`, [ x, y, 20 ], [ 0, 0, - 1 ] ], [ `back ${ x.toFixed( 2 ) },${ y.toFixed( 2 ) }`, [ x, y, - 20 ], [ 0, 0, 1 ] ] ] ) {

					const h = seenFrom( tris, from, dir );
					if ( h && h.facing <= 0 ) holes.push( label );

				}

			}

			void cx; void cz;
			expect( holes, `${ name }: ${ holes.slice( 0, 6 ).join( ' | ' ) }` ).toEqual( [] );

		}

	} );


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
