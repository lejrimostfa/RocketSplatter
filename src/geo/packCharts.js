// Unique UVs for paint on a mesh whose own UVs repeat. The infinitex
// building (thermes/building.js) maps each patch in metres from its own
// corner, so every patch starts at 0, 0 and they all overlap. Paint needs
// one place per point of the surface.
//
// The patches are found again as connected pieces of the index (merge()
// does not weld them), each keeps its metres, and they are packed on
// shelves into one rectangle. The result is a second UV set, `uvPaint`,
// in 0..1 of that rectangle. Texel size is the same everywhere.
//
// packCharts( geometry, { pad } ) -> { metres: [ width, height ], charts }
// Pure geometry work, no bus.

import * as THREE from 'three/webgpu';

function find( parent, i ) {

	while ( parent[ i ] !== i ) { parent[ i ] = parent[ parent[ i ] ]; i = parent[ i ]; }
	return i;

}

/**
 * Adds the attribute `uvPaint` to `geometry`.
 * @param {THREE.BufferGeometry} geometry indexed, with `uv` in metres
 * @param {{ pad?: number }} [o] metres left between pieces (a few texels)
 */
export function packCharts( geometry, { pad = 0.1 } = {} ) {

	const uv = geometry.attributes.uv, n = uv.count, index = geometry.index.array;
	const parent = new Int32Array( n );
	for ( let i = 0; i < n; i ++ ) parent[ i ] = i;
	for ( let t = 0; t < index.length; t += 3 ) {

		const a = find( parent, index[ t ] );
		for ( const k of [ index[ t + 1 ], index[ t + 2 ] ] ) { const b = find( parent, k ); if ( a !== b ) parent[ b ] = a; }

	}

	// One chart per piece: its extent in metres.
	const charts = new Map(), of = new Int32Array( n );
	for ( let i = 0; i < n; i ++ ) {

		const r = find( parent, i );
		let c = charts.get( r );
		if ( ! c ) charts.set( r, c = { u0: Infinity, v0: Infinity, u1: - Infinity, v1: - Infinity, x: 0, y: 0 } );
		const u = uv.getX( i ), v = uv.getY( i );
		c.u0 = Math.min( c.u0, u ); c.u1 = Math.max( c.u1, u ); c.v0 = Math.min( c.v0, v ); c.v1 = Math.max( c.v1, v );
		of[ i ] = r;

	}

	// Shelves: tallest first, rows as wide as the widest piece or the square root of the area.
	const list = [ ...charts.values() ];
	let area = 0, widest = 0;
	for ( const c of list ) { c.w = c.u1 - c.u0 + pad; c.h = c.v1 - c.v0 + pad; area += c.w * c.h; widest = Math.max( widest, c.w ); }
	list.sort( ( a, b ) => b.h - a.h );
	const W = Math.max( widest, Math.sqrt( area ) * 1.15 );
	let x = 0, y = 0, row = 0;
	for ( const c of list ) {

		if ( x + c.w > W ) { x = 0; y += row; row = 0; }
		c.x = x + pad / 2; c.y = y + pad / 2;
		x += c.w; row = Math.max( row, c.h );

	}

	const H = y + row;
	const out = new Float32Array( n * 2 );
	for ( let i = 0; i < n; i ++ ) {

		const c = charts.get( of[ i ] );
		out[ i * 2 ] = ( c.x + uv.getX( i ) - c.u0 ) / W;
		out[ i * 2 + 1 ] = ( c.y + uv.getY( i ) - c.v0 ) / H;

	}

	geometry.setAttribute( 'uvPaint', new THREE.Float32BufferAttribute( out, 2 ) );
	return { metres: [ W, H ], charts: list.length };

}
