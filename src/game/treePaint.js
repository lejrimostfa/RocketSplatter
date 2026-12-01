// Paint on the trunks of the firs. A fir is an instance of a shared scanned
// tree, so its bark texture is the same for all of them: a mark there would
// show on every tree. Instead each trunk gets a sleeve that hugs its bark
// (trunks.js trunkAt) and shows paint only: where nothing was stamped, it is
// cut away by an alpha test. All the sleeves are one mesh with one paint
// layer, each with its own island of the atlas, so a splat on one tree
// never reaches another (the stamp measures in 3D, stamp.js). main.js
// builds two: the firs nearest the nets, which take most of the balls and
// are seen closest, get a texel of 6 mm; the others one of 11 mm.
// sleeveGeometry() is pure on the arrays. Event bus: none. main.js maps the
// colliders of every tree to the one Paintable, and marks.js stamps it on
// paintballImpact like any cover.

import * as THREE from 'three/webgpu';
import { uv, vec2, vec3 } from 'three/tsl';
import { applyPaint } from '../paint/applyPaint.js';
import { Paintable } from '../paint/paintable.js';
import { trunkAt } from './trunks.js';

// Up the trunk's own axis at scale 1, metres: from above the roots to the
// lower crown. A ball higher up hits the trunk among the needles: no paint.
export const SLEEVE = { from: 0.4, to: 7, rings: 18, sides: 14, out: 1.06, gap: 0.05, atlas: [ 2048, 1024 ] };

/**
 * One sleeve per fir, as an indexed geometry with positions in the world.
 * Returns { geometry: { position, normal, uv, index }, metres: [ w, h ], texelM }.
 */
export function sleeveGeometry( spots, o = SLEEVE ) {

	const P = { ...SLEEVE, ...o }, at = { x: 0, y: 0, z: 0, r: 0 };
	const span = P.to - P.from;
	// The atlas cell: the widest base and the tallest sleeve, plus a gap.
	let cw = 0, ch = 0;
	for ( const t of spots ) { cw = Math.max( cw, 2 * Math.PI * trunkAt( t, P.from ).r * P.out ); ch = Math.max( ch, span * t.scale ); }
	cw += P.gap; ch += P.gap;
	// As many rows as keep a texel smallest on the atlas's size.
	let best = null;
	for ( let rows = 1; rows <= spots.length; rows ++ ) {

		const cols = Math.ceil( spots.length / rows ), texelM = Math.max( cols * cw / P.atlas[ 0 ], rows * ch / P.atlas[ 1 ] );
		if ( ! best || texelM < best.texelM ) best = { rows, cols, texelM };

	}

	const W = best.texelM * P.atlas[ 0 ], H = best.texelM * P.atlas[ 1 ];
	const pos = [], nor = [], tex = [], index = [];
	spots.forEach( ( t, i ) => {

		const u0 = ( i % best.cols ) * cw, v0 = Math.floor( i / best.cols ) * ch, first = pos.length / 3;
		for ( let j = 0; j <= P.rings; j ++ ) {

			const y = P.from + span * j / P.rings;
			trunkAt( t, y, at );
			const r = at.r * P.out, around = 2 * Math.PI * trunkAt( t, P.from ).r * P.out;
			for ( let k = 0; k <= P.sides; k ++ ) {

				const a = 2 * Math.PI * k / P.sides, cx = Math.cos( a ), sz = Math.sin( a );
				pos.push( at.x + r * cx, at.y, at.z + r * sz );
				nor.push( cx, 0, sz );
				tex.push( ( u0 + around * k / P.sides ) / W, ( v0 + t.scale * ( y - P.from ) ) / H );

			}

		}

		const row = P.sides + 1;
		for ( let j = 0; j < P.rings; j ++ ) for ( let k = 0; k < P.sides; k ++ ) {

			const a = first + j * row + k, b = a + 1, c = a + row, d = c + 1;
			// Outward faces: counter-clockwise seen from outside.
			index.push( a, c, b, b, c, d );

		}

	} );
	return { geometry: { position: pos, normal: nor, uv: tex, index }, metres: [ W, H ], texelM: best.texelM };

}

/** Builds the sleeves into the scene. Returns { mesh, layer, paintable }. */
export function createTreePaint( { scene, painter, spots, name = 'trees', atlas = SLEEVE.atlas } ) {

	const S = sleeveGeometry( spots, { atlas } );
	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute( 'position', new THREE.Float32BufferAttribute( S.geometry.position, 3 ) );
	geometry.setAttribute( 'normal', new THREE.Float32BufferAttribute( S.geometry.normal, 3 ) );
	geometry.setAttribute( 'uv', new THREE.Float32BufferAttribute( S.geometry.uv, 2 ) );
	geometry.setIndex( S.geometry.index );
	geometry.computeBoundingSphere();
	const layer = painter.createLayer( { name, geometry, width: atlas[ 0 ], height: atlas[ 1 ], texelM: S.texelM } );
	// Dark bark under the paint: a dye on bark is darker than the pigment.
	const material = new THREE.MeshStandardNodeMaterial( { roughness: 0.9 } );
	material.colorNode = vec3( 0.12, 0.09, 0.065 );
	const coords = uv().mul( vec2( S.metres[ 0 ], S.metres[ 1 ] ) );
	const { coverage } = applyPaint( { material }, layer, { coords, profile: 'bark' } );
	material.opacityNode = coverage;
	material.alphaTest = 0.5;
	const mesh = new THREE.Mesh( geometry, material );
	mesh.name = `${ name }Paint`;
	mesh.receiveShadow = true;
	scene.add( mesh );
	mesh.updateMatrixWorld( true );
	const paintable = new Paintable( { name, mesh, layer, painter, surface: 'bark' } );
	return { mesh, layer, paintable, dispose() { geometry.dispose(); material.dispose(); } };

}
