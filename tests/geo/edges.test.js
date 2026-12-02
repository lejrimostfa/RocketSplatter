// Infinitex's edge rule (~/infinitex/docs/edges.md) on every box that wears
// an Infinitex matter: no bare corner, the matter's coordinates (uv1) run on
// over the top edges, in metres; and the paint atlas (uv) stays one
// rectangle per face, at one scale, so a splat never shows on two faces.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three/webgpu';
import { checkSeams } from 'infinitex/src/tools/seamCheck.js';
import { createRoundedAtlasBox } from '../../src/geo/roundedAtlasBox.js';
import { createBunkerGeometry } from '../../src/geo/bunker.js';
import { buildColliders } from '../../src/game/field.js';
import { ROUND } from '../../src/game/props.js';
import { KINDS } from '../../src/game/villageProps.js';
import { createMarkerModel } from '../../src/game/markerModel.js';
import { BLOCKS } from '../../src/levels/kit.js';

const radius = ( kind ) => ROUND[ kind ] ?? KINDS[ kind ]?.round;
// A block of a living level (levels/kit.js) keeps its kit kind as `block`.
const radiusOf = ( c ) => ( c.kind === 'block' ? BLOCKS[ c.block ]?.round : radius( c.kind ) );
const seams = ( g, name = 'uv1', scale = [ 1, 1 ] ) => {

	const a = g.attributes, uv = a[ name ].array.map( ( v, i ) => v * scale[ i % 2 ] );
	return checkSeams( { position: a.position.array, uv, index: g.index?.array } );

};

const boxes = [];
for ( const mode of [ 'match', 'range', 'village', 'supermarket' ] ) for ( const c of buildColliders( mode ) ) {

	const r = radiusOf( c );
	const key = `${ c.block ?? c.kind } ${ c.size?.join( 'x' ) }`;
	if ( r && ! boxes.some( ( b ) => b.key === key ) ) boxes.push( { key, size: c.size, r } );

}

describe( 'edges of the Infinitex boxes', () => {

	it( 'finds the boxes of the four maps', () => expect( boxes.length ).toBeGreaterThan( 20 ) );

	it.each( boxes.map( ( b ) => [ b.key, b ] ) )( '%s: no bare corner, no long seam on top, nothing smeared', ( _, b ) => {

		const { geometry } = createRoundedAtlasBox( ...b.size, { radius: b.r } );
		const s = seams( geometry );
		expect( s.hard ).toBe( 0 );
		// A rounded corner keeps a cut about its radius where three faces meet.
		expect( s.longestUp ).toBeLessThan( Math.max( 0.03, b.r ) );
		expect( s.stretched / s.area ).toBeLessThan( 0.01 );

	} );

	it( 'keeps the matter in metres and the paint atlas at one scale, over the rounds too', () => {

		// The car: the largest radius. The eight corner patches, where three
		// faces meet on a ball of that radius, are left out: no flat map
		// keeps a ball's scale, and each is a few centimetres wide.
		const [ w, h, d, r ] = [ 1.85, 0.7, 4.4, 0.07 ];
		const { geometry, metres } = createRoundedAtlasBox( w, h, d, { radius: r } );
		const half = [ w / 2 - r, h / 2 - r, d / 2 - r ];
		const corner = ( v ) => v.toArray().every( ( c, k ) => Math.abs( c ) > half[ k ] + 1e-6 );
		const P = geometry.attributes.position, A = geometry.attributes.uv, M = geometry.attributes.uv1;
		const p = new THREE.Vector3(), q = new THREE.Vector3();
		let worstA = 0, worstM = 0;
		for ( let t = 0; t < P.count; t += 3 ) for ( let k = 0; k < 3; k ++ ) {

			const i = t + k, j = t + ( k + 1 ) % 3;
			const d3 = p.fromBufferAttribute( P, i ).distanceTo( q.fromBufferAttribute( P, j ) );
			if ( d3 < 1e-6 || corner( p ) || corner( q ) ) continue;
			const dA = Math.hypot( ( A.getX( i ) - A.getX( j ) ) * metres[ 0 ], ( A.getY( i ) - A.getY( j ) ) * metres[ 1 ] );
			const dM = Math.hypot( M.getX( i ) - M.getX( j ), M.getY( i ) - M.getY( j ) );
			worstA = Math.max( worstA, Math.abs( dA / d3 - 1 ) );
			worstM = Math.max( worstM, Math.abs( dM / d3 - 1 ) );

		}

		// A chord over a round is a little shorter than its arc.
		expect( worstA ).toBeLessThan( 0.05 );
		expect( worstM ).toBeLessThan( 0.05 );

	} );

	it( 'gives each face of the paint atlas its own rectangle', () => {

		const { geometry } = createRoundedAtlasBox( 1.2, 0.9, 0.3, { radius: 0.015 } );
		const A = geometry.attributes.uv, N = geometry.attributes.normal;
		// Triangles grouped by their rectangle: the face their mean normal points to.
		const rects = new Map();
		for ( let t = 0; t < A.count; t += 3 ) {

			const n = [ 0, 1, 2 ].map( ( k ) => N.getX( t ) * ( k === 0 ) + N.getY( t ) * ( k === 1 ) + N.getZ( t ) * ( k === 2 ) );
			for ( let i = t + 1; i < t + 3; i ++ ) { n[ 0 ] += N.getX( i ); n[ 1 ] += N.getY( i ); n[ 2 ] += N.getZ( i ); }
			const ax = n.map( Math.abs ), k = ax.indexOf( Math.max( ...ax ) ), id = k * 2 + ( n[ k ] > 0 );
			const r = rects.get( id ) ?? [ 1, 0, 1, 0 ];
			for ( let i = t; i < t + 3; i ++ ) {

				const u = A.getX( i ), v = A.getY( i );
				expect( u ).toBeGreaterThan( 0 ); expect( u ).toBeLessThan( 1 ); expect( v ).toBeGreaterThan( 0 ); expect( v ).toBeLessThan( 1 );
				r[ 0 ] = Math.min( r[ 0 ], u ); r[ 1 ] = Math.max( r[ 1 ], u ); r[ 2 ] = Math.min( r[ 2 ], v ); r[ 3 ] = Math.max( r[ 3 ], v );

			}

			rects.set( id, r );

		}

		const all = [ ...rects.values() ];
		expect( all.length ).toBe( 6 );
		for ( let a = 0; a < 6; a ++ ) for ( let b = a + 1; b < 6; b ++ ) {

			const [ A0, B0 ] = [ all[ a ], all[ b ] ];
			expect( A0[ 1 ] <= B0[ 0 ] || B0[ 1 ] <= A0[ 0 ] || A0[ 3 ] <= B0[ 2 ] || B0[ 3 ] <= A0[ 2 ] ).toBe( true );

		}

	} );

	it( 'the marker\'s parts: boxes rounded, every uv in metres, nothing smeared', () => {

		const { object } = createMarkerModel();
		const parts = [];
		for ( const o of object.children ) if ( o.isMesh ) parts.push( o.geometry );
		expect( parts.length ).toBe( 13 );
		for ( const g of parts ) {

			expect( g.type ).not.toBe( 'BoxGeometry' );
			const s = seams( g, 'uv' );
			if ( g.type === 'RoundedBoxGeometry' ) expect( s.hard ).toBe( 0 );
			// A cylinder's caps meet its side at a right angle: a machined edge.
			expect( s.stretched / s.area ).toBeLessThan( 0.01 );

		}

	} );

	it( 'the inflatable bunker has no bare corner either', () => {

		const { geometry, metres } = createBunkerGeometry();
		expect( seams( geometry, 'uv', metres ).hard ).toBe( 0 );

	} );

} );
