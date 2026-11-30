import { describe, it, expect } from 'vitest';
import * as THREE from 'three/webgpu';
import { packCharts } from '../../src/geo/packCharts.js';

// Two patches whose own UVs (metres from their corner) overlap, as merge() leaves them.
function patches( sizes ) {

	const pos = [], uv = [], index = [];
	for ( const [ w, h ] of sizes ) {

		const b = pos.length / 3;
		pos.push( 0, 0, b, w, 0, b, 0, h, b, w, h, b );
		uv.push( 0, 0, w, 0, 0, h, w, h );
		index.push( b, b + 1, b + 3, b, b + 3, b + 2 );

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( index );
	return g;

}

describe( 'packCharts', () => {

	it( 'gives each patch its own rectangle inside 0..1, at one scale', () => {

		const g = patches( [ [ 10, 2 ], [ 3, 3 ], [ 1, 0.5 ] ] );
		const { metres, charts } = packCharts( g, { pad: 0.1 } );
		expect( charts ).toBe( 3 );
		const P = g.attributes.uvPaint, rects = [];
		for ( let c = 0; c < 3; c ++ ) {

			const xs = [ 0, 1, 2, 3 ].map( ( k ) => P.getX( c * 4 + k ) ), ys = [ 0, 1, 2, 3 ].map( ( k ) => P.getY( c * 4 + k ) );
			for ( const v of [ ...xs, ...ys ] ) { expect( v ).toBeGreaterThanOrEqual( 0 ); expect( v ).toBeLessThanOrEqual( 1 ); }
			rects.push( [ Math.min( ...xs ), Math.min( ...ys ), Math.max( ...xs ), Math.max( ...ys ) ] );

		}

		// Same metres per unit on both axes as the source.
		expect( ( rects[ 0 ][ 2 ] - rects[ 0 ][ 0 ] ) * metres[ 0 ] ).toBeCloseTo( 10, 5 );
		expect( ( rects[ 1 ][ 3 ] - rects[ 1 ][ 1 ] ) * metres[ 1 ] ).toBeCloseTo( 3, 5 );
		// No two rectangles overlap.
		for ( let i = 0; i < 3; i ++ ) for ( let j = i + 1; j < 3; j ++ ) {

			const a = rects[ i ], b = rects[ j ];
			expect( a[ 2 ] <= b[ 0 ] || b[ 2 ] <= a[ 0 ] || a[ 3 ] <= b[ 1 ] || b[ 3 ] <= a[ 1 ] ).toBe( true );

		}

	} );

} );
