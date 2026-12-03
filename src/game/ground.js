// The ground of the outdoor field and its persistent state.
//
// One mesh, dense in the muddy lane (5 cm) and coarse elsewhere (20 cm).
// Matter: Infinitex trampled soil in the lane (MUD), laid over a cheap soil with
// Infinitex's own mask and base options (the grass zone is mostly hidden
// by blades, a full procedural matter there would be paid for nothing).
// With `photo` (render/groundPhoto.js) that soil is a photographed grass
// with dead leaves, so the gaps between blades show a real ground.
//
// Persistent state: one PaintLayer seen from above, 1.8 cm per texel on the field.
//   coverage, pigment  paint that broke on the ground
//   g  mud carried by soles onto cleaner ground
//   b  how deep the ground was pressed: footprints, slide furrows
// Pressed ground really moves down where the mesh is dense (the lane), so
// a furrow has a silhouette; elsewhere it is a darker, bent patch.
// Event bus: none. game/marks.js stamps the layer.

import * as THREE from 'three/webgpu';
import { uv, vec2, vec3, float, positionWorld, positionLocal, normalView, tangentView, bitangentView, texture, mix, smoothstep, sin, abs } from 'three/tsl';
import { createMaterial } from 'infinitex';
import { valueNoise } from 'infinitex/src/core/hash.js';
import { surfaceGradient, perturbNormal } from 'infinitex/src/core/lod.js';
import { FIELD, groundHeight } from './field.js';
import { applyPaint } from '../paint/applyPaint.js';

export const PRESS_DEPTH = 0.07; // metres at press = 1

// The lane and its puddles as shader masks, shared with outerGround.js so
// the lane runs on past the nets. p: world xz.
export const laneMask = ( p ) => smoothstep( 2.0, 1.25, abs( p.x.sub( sin( p.y.mul( 0.22 ) ).mul( 1.1 ).sub( 1.0 ) ) ).add( valueNoise( p.mul( 1.7 ) ).sub( 0.5 ).mul( 0.7 ) ) );
// A sunny day after a dry spell: a few small puddles left in the deepest
// ruts, not a sheet of water. They covered a third of the lane, at a
// roughness of 0.03, and mirrored the sky into a blue slab (lookdev round-04).
export const puddleMask = ( lane, p ) => lane.mul( smoothstep( 0.8, 0.86, valueNoise( p.mul( 0.9 ).add( 3.7 ) ) ) );
// The wet ring round a puddle: soil darkened by water it soaked up.
export const soakMask = ( lane, p ) => lane.mul( smoothstep( 0.7, 0.82, valueNoise( p.mul( 0.9 ).add( 3.7 ) ) ) );
// Standing water: darker, glossy, flat, under a muddy film that breaks the mirror.
export function wetPuddles( m, puddle, soak = puddle ) {

	m.colorNode = mix( m.colorNode, m.colorNode.mul( 0.55 ), soak );
	m.roughnessNode = mix( m.roughnessNode, m.roughnessNode.mul( 0.6 ), soak );
	m.colorNode = mix( m.colorNode, m.colorNode.mul( 0.45 ), puddle );
	m.roughnessNode = mix( m.roughnessNode, float( 0.12 ), puddle );
	m.normalNode = mix( m.normalNode, normalView, puddle ).normalize();

}

// The lane: soil trampled by boots, dry in the sun. Packed crumbs and
// clods, a few stones and root fibres, low relief. It was Infinitex's
// drying mud flat, which cracks into 3 to 10 cm polygons: the critic read
// it as cracked tiles (lookdev round-04).
export const MUD = { family: 'ground', mode: 'soil', intent: 'trampled dry soil of a paintball lane, packed by boots', grain_mm: 9, size_variation: 0.7, color: '#7d6649', color2: '#5e4b36', color3: '#2b2119', relief: 0.45, stones: 0.35, roots: 0.25, specks: 0.45, roughness: 0.9, wetness: 0.05, seed: 4 };

// site: another dress for another place (villageProps.js villageGround):
// { matter, mask( p ), dense: [ x0, x1 ], finish( material, p ), profile }.
export function createGround( { scene, painter, photo = null, contact = null, site = null, ripples = null } ) {

	const { halfX: X, halfZ: Z } = FIELD;
	const xs = [];
	const [ d0, d1 ] = site?.dense ?? [ - 4.2, 2.2 ];
	for ( let x = - X; x < X - 1e-6; ) { xs.push( x ); x += ( x >= d0 && x < d1 ) ? 0.05 : 0.2; }
	xs.push( X );
	const rows = Math.round( 2 * Z / 0.07 );
	const pos = [], nor = [], uvs = [], idx = [];
	for ( let j = 0; j <= rows; j ++ ) {

		const z = - Z + ( j / rows ) * 2 * Z;
		for ( const x of xs ) {

			const e = 0.05;
			const dx = ( groundHeight( x + e, z ) - groundHeight( x - e, z ) ) / ( 2 * e ), dz = ( groundHeight( x, z + e ) - groundHeight( x, z - e ) ) / ( 2 * e );
			const l = Math.hypot( dx, 1, dz );
			pos.push( x, groundHeight( x, z ), z );
			nor.push( - dx / l, 1 / l, - dz / l );
			uvs.push( ( x + X ) / ( 2 * X ), ( z + Z ) / ( 2 * Z ) );

		}

	}

	const n = xs.length;
	for ( let j = 0; j < rows; j ++ ) for ( let i = 0; i < n - 1; i ++ ) {

		const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
		idx.push( a, c, d, a, d, b );

	}

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	geometry.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	geometry.setAttribute( 'uv', new THREE.Float32BufferAttribute( uvs, 2 ) );
	geometry.setIndex( idx );
	geometry.computeTangents();

	// The stamp sees the ground as a flat sheet: marks are placed by x and z.
	const flat = new THREE.BufferGeometry();
	flat.setAttribute( 'position', new THREE.Float32BufferAttribute( [ - X, 0, - Z, X, 0, - Z, - X, 0, Z, X, 0, Z ], 3 ) );
	flat.setAttribute( 'normal', new THREE.Float32BufferAttribute( [ 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0 ], 3 ) );
	flat.setAttribute( 'uv', new THREE.Float32BufferAttribute( [ 0, 0, 1, 0, 0, 1, 1, 1 ], 2 ) );
	flat.setIndex( [ 0, 2, 3, 0, 3, 1 ] );
	// About two million texels, shared between the axes by the ground's shape, so a texel is square on the
	// ground: 1024 x 2048 for the field (18 x 28 m), 8192 x 256 for a long lane (the training course, 380 x 10 m).
	// With 1024 x 2048 on that lane a texel was 37 cm long and 5 mm wide, and a splash came out stretched along it.
	const width = Math.min( 8192, Math.max( 256, 2 ** Math.round( Math.log2( Math.sqrt( 2 ** 21 * X / Z ) ) ) ) ), height = 2 ** 21 / width;
	const layer = painter.createLayer( { name: 'ground', geometry: flat, width, height, texelM: Math.max( 2 * X / width, 2 * Z / height ), bandTexels: 2 } );

	const p = positionWorld.xz;
	const lane = site ? site.mask( p ) : laneMask( p );
	const bare = mix( vec3( 0.105, 0.078, 0.048 ), vec3( 0.13, 0.15, 0.06 ), valueNoise( p.mul( 1.3 ) ) ).mul( valueNoise( p.mul( 19 ) ).mul( 0.5 ).add( 0.75 ) );
	// Under the blades: the photo, darker than in the open, in slow patches.
	const leaf = photo?.sample( p );
	const soil = leaf ? leaf.tinted( 0.105, 0.125, 0.05 ).mul( leaf.occlusion.mul( 0.5 ).add( 0.5 ) ).mul( valueNoise( p.mul( 0.21 ) ).mul( 0.35 ).add( 0.8 ) ) : bare;
	const ix = createMaterial( site?.matter ?? MUD, { coords: p, mask: lane, base: { color: soil, normal: normalView, roughness: float( 0.95 ), metalness: float( 0 ) } } );
	const m = ix.material;

	// Puddles: standing water in the low spots of the lane.
	const puddle = site ? float( 0 ) : puddleMask( lane, p );
	site?.finish?.( m, p );
	wetPuddles( m, puddle, site ? float( 0 ) : soakMask( lane, p ) );
	if ( ripples && ! site ) m.normalNode = ripples.apply( m.normalNode, puddle ); // rings and wind ripples, only where puddle

	// Pressed ground: darker and wetter, bent, and really lower in the lane.
	const press = texture( layer.state.texture, uv() ).b;
	m.colorNode = m.colorNode.mul( mix( float( 1 ), float( 0.6 ), press ) );
	m.roughnessNode = mix( m.roughnessNode, m.roughnessNode.mul( 0.55 ), press.mul( lane ) );
	m.normalNode = perturbNormal( m.normalNode, surfaceGradient( press.mul( - PRESS_DEPTH ), p ), tangentView, bitangentView );
	m.positionNode = positionLocal.sub( vec3( 0, texture( layer.state.texture, uv() ).level( 0 ).b.mul( PRESS_DEPTH ), 0 ) );

	// Darker right around the foot of cover (wear.js contactTexture).
	if ( contact ) m.colorNode = m.colorNode.mul( texture( contact, uv() ).r );

	applyPaint( ix, layer, { coords: p, profile: site?.profile ?? 'mud', mud: true, mudColor: '#3d2e1e' } );

	const mesh = new THREE.Mesh( geometry, m );
	mesh.receiveShadow = true;
	mesh.name = 'ground';
	scene.add( mesh );
	return { mesh, layer, geometry };

}
