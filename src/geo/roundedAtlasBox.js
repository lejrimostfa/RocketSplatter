// A box with really rounded edges, carrying two sets of coordinates.
//   uv   the paint atlas: each of the six faces owns a rectangle of the UV
//        square, all at one scale, so a splat on one face never shows on
//        another (the paint layer needs that). A face's rectangle reaches
//        halfway over its rounded edges, measured along the surface.
//   uv1  Infinitex's coordinates, in metres, unfolded over the rounded edges
//        (infinitex/src/tools/unfoldCoords.js): the grain, the bricks or the
//        concrete run on over the top edges instead of restarting there.
//        Seams stay on the vertical corners and the underside.
// Tangents follow uv1, since the relief is drawn in those coordinates.
// Why: a plain box (atlasBox.js) gives each face its own plane. At an edge
// the matter restarts at another phase and its relief turns a quarter, so
// the edge reads as a hard line, and the bare right angle snaps the light.
// See ~/infinitex/docs/edges.md.
// Returns { geometry, metres: [ width, height ] of the atlas square }.
// Event bus: none, geometry only.

import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { unfoldRoundedBox } from 'infinitex/src/tools/unfoldCoords.js';

// The faces in atlasBox.js's order and orientation: normal axis and sign,
// then the in-face u and v as an axis and a sign.
const FACES = [
	{ n: 2, s: 1, u: [ 0, 1 ], v: [ 1, 1 ] },
	{ n: 2, s: - 1, u: [ 0, - 1 ], v: [ 1, 1 ] },
	{ n: 0, s: 1, u: [ 2, - 1 ], v: [ 1, 1 ] },
	{ n: 0, s: - 1, u: [ 2, 1 ], v: [ 1, 1 ] },
	{ n: 1, s: 1, u: [ 0, 1 ], v: [ 2, - 1 ] },
	{ n: 1, s: - 1, u: [ 0, 1 ], v: [ 2, 1 ] },
];

/** radius is held under 0.45 of the thinnest side. segments: steps over a quarter round. */
export function createRoundedAtlasBox( w, h, d, { radius = 0.015, segments = 3, pad = 0.02 } = {} ) {

	const r = Math.min( radius, 0.45 * Math.min( w, h, d ) );
	const geometry = unfoldRoundedBox( new RoundedBoxGeometry( w, h, d, segments, r ), { width: w, height: h, depth: d, radius: r } );
	geometry.clearGroups();
	geometry.setAttribute( 'uv1', geometry.attributes.uv );

	// Surface coordinate along one axis, from the face's middle: the flat
	// part, then the arc over the round (on: the point's height off the face).
	const inner = [ w / 2 - r, h / 2 - r, d / 2 - r ];
	const along = ( c, k, on ) => {

		const ic = inner[ k ], oc = Math.abs( c ) - ic;
		return oc <= 1e-9 ? c : Math.sign( c ) * ( ic + r * Math.atan2( oc, Math.max( 0, on ) ) );

	};

	// Each triangle goes to the face its middle stands furthest out of the
	// inner box on, so a triangle never straddles two rectangles.
	const P = geometry.attributes.position, n = P.count;
	const local = new Float32Array( n * 2 ), faceOf = new Uint8Array( n / 3 );
	const p = [ 0, 0, 0 ], m = [ 0, 0, 0 ];
	const out = ( c, k ) => Math.abs( c ) - inner[ k ];
	for ( let t = 0; t < n; t += 3 ) {

		m.fill( 0 );
		for ( let k = 0; k < 3; k ++ ) { m[ 0 ] += P.getX( t + k ) / 3; m[ 1 ] += P.getY( t + k ) / 3; m[ 2 ] += P.getZ( t + k ) / 3; }
		const o = [ out( m[ 0 ], 0 ), out( m[ 1 ], 1 ), out( m[ 2 ], 2 ) ];
		const a = o[ 1 ] >= Math.max( o[ 0 ], o[ 2 ] ) ? 1 : o[ 2 ] >= o[ 0 ] ? 2 : 0;
		const f = FACES.findIndex( ( F ) => F.n === a && F.s === Math.sign( m[ a ] || 1 ) );
		faceOf[ t / 3 ] = f;
		const F = FACES[ f ];
		for ( let i = t; i < t + 3; i ++ ) {

			p[ 0 ] = P.getX( i ); p[ 1 ] = P.getY( i ); p[ 2 ] = P.getZ( i );
			const on = out( p[ F.n ], F.n );
			local[ 2 * i ] = F.u[ 1 ] * along( p[ F.u[ 0 ] ], F.u[ 0 ], on );
			local[ 2 * i + 1 ] = F.v[ 1 ] * along( p[ F.v[ 0 ] ], F.v[ 0 ], on );

		}

	}

	// Each face's extent, then the shelf layout of atlasBox.js: the four
	// sides in a row, the top and the underside above.
	const box = FACES.map( () => [ Infinity, - Infinity, Infinity, - Infinity ] );
	for ( let i = 0; i < n; i ++ ) {

		const b = box[ faceOf[ ( i / 3 ) | 0 ] ], u = local[ 2 * i ], v = local[ 2 * i + 1 ];
		b[ 0 ] = Math.min( b[ 0 ], u ); b[ 1 ] = Math.max( b[ 1 ], u ); b[ 2 ] = Math.min( b[ 2 ], v ); b[ 3 ] = Math.max( b[ 3 ], v );

	}

	const at = [];
	let x = pad, rowA = 0;
	for ( const f of [ 0, 1, 2, 3 ] ) { at[ f ] = [ x, pad ]; x += box[ f ][ 1 ] - box[ f ][ 0 ] + pad; rowA = Math.max( rowA, box[ f ][ 3 ] - box[ f ][ 2 ] ); }
	const widthA = x;
	x = pad;
	let rowB = 0;
	for ( const f of [ 4, 5 ] ) { at[ f ] = [ x, 2 * pad + rowA ]; x += box[ f ][ 1 ] - box[ f ][ 0 ] + pad; rowB = Math.max( rowB, box[ f ][ 3 ] - box[ f ][ 2 ] ); }
	const W = Math.max( widthA, x ), H = 3 * pad + rowA + rowB;

	const uv = new Float32Array( n * 2 );
	for ( let i = 0; i < n; i ++ ) {

		const f = faceOf[ ( i / 3 ) | 0 ];
		uv[ 2 * i ] = ( at[ f ][ 0 ] + local[ 2 * i ] - box[ f ][ 0 ] ) / W;
		uv[ 2 * i + 1 ] = ( at[ f ][ 1 ] + local[ 2 * i + 1 ] - box[ f ][ 2 ] ) / H;

	}

	// Tangents from the metric coordinates (computeTangents reads `uv`).
	geometry.setIndex( Array.from( { length: n }, ( _, i ) => i ) );
	geometry.setAttribute( 'uv', geometry.attributes.uv1 );
	geometry.computeTangents();
	geometry.setAttribute( 'uv', new THREE.BufferAttribute( uv, 2 ) );
	geometry.computeBoundingSphere();
	return { geometry, metres: [ W, H ] };

}
