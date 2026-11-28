// A box whose six faces each own a rectangle of the UV square, all at the
// same scale. BoxGeometry maps every face to the full square, so paint on
// one face would show on all six. Here one metre is the same number of
// texels everywhere, which Infinitex also needs (coords = uv * metres).
// Returns { geometry, metres: [ width, height ] of the UV square }.

import * as THREE from 'three/webgpu';

export function createAtlasBox( w, h, d, { pad = 0.02, segments = 1 } = {} ) {

	// Shelf layout: the two large faces side by side, the four edges above.
	const faces = [
		{ n: [ 0, 0, 1 ], u: [ 1, 0, 0 ], v: [ 0, 1, 0 ], su: w, sv: h },
		{ n: [ 0, 0, - 1 ], u: [ - 1, 0, 0 ], v: [ 0, 1, 0 ], su: w, sv: h },
		{ n: [ 1, 0, 0 ], u: [ 0, 0, - 1 ], v: [ 0, 1, 0 ], su: d, sv: h },
		{ n: [ - 1, 0, 0 ], u: [ 0, 0, 1 ], v: [ 0, 1, 0 ], su: d, sv: h },
		{ n: [ 0, 1, 0 ], u: [ 1, 0, 0 ], v: [ 0, 0, - 1 ], su: w, sv: d },
		{ n: [ 0, - 1, 0 ], u: [ 1, 0, 0 ], v: [ 0, 0, 1 ], su: w, sv: d },
	];
	const rowA = [ faces[ 0 ], faces[ 1 ], faces[ 2 ], faces[ 3 ] ], rowB = [ faces[ 4 ], faces[ 5 ] ];
	let x = pad;
	for ( const f of rowA ) { f.x = x; f.y = pad; x += f.su + pad; }
	const widthA = x;
	x = pad;
	for ( const f of rowB ) { f.x = x; f.y = pad * 2 + h; x += f.su + pad; }
	const W = Math.max( widthA, x ), H = pad * 3 + h + d;

	const pos = [], nor = [], uvs = [], idx = [];
	const half = [ w / 2, h / 2, d / 2 ];
	for ( const f of faces ) {

		const s = segments, start = pos.length / 3;
		for ( let j = 0; j <= s; j ++ ) for ( let i = 0; i <= s; i ++ ) {

			const a = i / s - 0.5, b = j / s - 0.5;
			for ( let k = 0; k < 3; k ++ ) pos.push( f.n[ k ] * half[ k ] + f.u[ k ] * a * f.su + f.v[ k ] * b * f.sv );
			nor.push( ...f.n );
			uvs.push( ( f.x + ( a + 0.5 ) * f.su ) / W, ( f.y + ( b + 0.5 ) * f.sv ) / H );

		}

		for ( let j = 0; j < s; j ++ ) for ( let i = 0; i < s; i ++ ) {

			const p0 = start + j * ( s + 1 ) + i, p1 = p0 + 1, p2 = p0 + s + 1, p3 = p2 + 1;
			idx.push( p0, p1, p3, p0, p3, p2 );

		}

	}

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	geometry.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	geometry.setAttribute( 'uv', new THREE.Float32BufferAttribute( uvs, 2 ) );
	geometry.setIndex( idx );
	geometry.computeTangents();
	geometry.computeBoundingSphere();
	return { geometry, metres: [ W, H ] };

}

// Texture size for a UV square of `metres`, aiming at `texelM` per texel,
// rounded to powers of two and capped.
export function atlasSize( metres, texelM, cap = 2048 ) {

	const pow2 = ( v ) => Math.min( cap, Math.max( 64, 2 ** Math.round( Math.log2( v ) ) ) );
	const width = pow2( metres[ 0 ] / texelM ), height = pow2( metres[ 1 ] / texelM );
	return { width, height, texelM: Math.max( metres[ 0 ] / width, metres[ 1 ] / height ) };

}
