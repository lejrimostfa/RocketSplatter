// Grass blades over the field, outside the muddy lane.
// One merged mesh, three triangles a blade. Every blade is built in the
// vertex stage from its root, so it can read the ground mark layer there:
// pressed ground (a sole, a slide) lays the blade down, and paint that
// broke on the ground tints it. Wind is a slow gust field plus a flutter.
// Not Infinitex: a blade is geometry, its matter is two colours. With
// `photo` the two colours follow the photographed ground under the blade,
// so the grass has the patches of a real one.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { Fn, attribute, texture, uniform, vec3, float, mix, sin, cos, clamp, smoothstep, varying, positionLocal, transformNormalToView } from 'three/tsl';
import { FIELD, groundHeight, laneAmount, fieldUV } from './field.js';
import { mulberry } from '../paint/stamp.js';
import { GROUND_SIZE as PHOTO_SIZE } from '../render/groundPhoto.js';

export function createGrass( { scene, layer, colliders, count = 110000, photo = null, contact = null } ) {

	const rnd = mulberry( 77 );
	const { halfX: X, halfZ: Z } = FIELD;
	const pos = new Float32Array( count * 5 * 3 ), blade = new Float32Array( count * 5 * 4 ), guv = new Float32Array( count * 5 * 2 ), idx = new Uint32Array( count * 9 );
	const blocked = ( x, z ) => colliders.some( ( c ) => c.kind !== 'net' && Math.hypot( x - c.center.x, z - c.center.z ) < ( c.radius ?? Math.max( c.half.x, c.half.z ) * 0.9 ) );
	let n = 0, guard = 0;
	while ( n < count && guard ++ < count * 6 ) {

		const x = ( rnd() * 2 - 1 ) * X, z = ( rnd() * 2 - 1 ) * Z;
		// Thinner toward the lane, none in it, none under cover.
		if ( rnd() < laneAmount( x, z ) * 1.6 || blocked( x, z ) ) continue;
		const y = groundHeight( x, z ), h = 0.07 + 0.2 * rnd() * rnd() + 0.04 * rnd(), ang = rnd() * Math.PI * 2, w = 0.011 + 0.012 * rnd();
		const [ gu, gv ] = fieldUV( x, z );
		// Five vertices: two at the root, two at mid height, the tip.
		const t = [ 0, 0, 0.5, 0.5, 1 ], side = [ - 1, 1, - 0.7, 0.7, 0 ];
		for ( let k = 0; k < 5; k ++ ) {

			const v = n * 5 + k;
			pos.set( [ x, y, z ], v * 3 );
			blade.set( [ side[ k ] * w, t[ k ], h, ang ], v * 4 );
			guv.set( [ gu, gv ], v * 2 );

		}

		const b = n * 5;
		idx.set( [ b, b + 1, b + 3, b, b + 3, b + 2, b + 2, b + 3, b + 4 ], n * 9 );
		n ++;

	}

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute( 'position', new THREE.BufferAttribute( pos, 3 ) );
	geometry.setAttribute( 'blade', new THREE.BufferAttribute( blade, 4 ) );
	geometry.setAttribute( 'guv', new THREE.BufferAttribute( guv, 2 ) );
	geometry.setIndex( new THREE.BufferAttribute( idx, 1 ) );
	geometry.setDrawRange( 0, n * 9 );
	geometry.boundingSphere = new THREE.Sphere( new THREE.Vector3(), Math.hypot( X, Z ) + 1 );

	const u = { time: uniform( 0 ), wind: uniform( new THREE.Vector2( 0.7, 0.3 ) ), gust: uniform( 1 ) };
	const material = new THREE.MeshStandardNodeMaterial( { side: THREE.DoubleSide, roughness: 0.8 } );
	const vTint = varying( vec3( 0 ), 'vTint' ), vT = varying( float( 0 ), 'vT' ), vPaint = varying( float( 0 ), 'vPaint' ), vFlat = varying( float( 0 ), 'vFlat' );
	const vPatch = varying( vec3( 1 ), 'vPatch' ), vShade = varying( float( 1 ), 'vShade' );

	material.positionNode = Fn( () => {

		const b = attribute( 'blade', 'vec4' ), g = attribute( 'guv', 'vec2' );
		const st = texture( layer.state.texture, g ).level( 0 );
		// Pressed or muddied ground lays the blade down, along its own facing.
		const flat = clamp( st.b.mul( 4 ).add( st.g.mul( 1.5 ) ), 0, 1 );
		const t = b.y, ang = b.w;
		const dir = vec3( cos( ang ), 0, sin( ang ) ), sideDir = vec3( sin( ang ).negate(), 0, cos( ang ) );
		const root = positionLocal;
		// Wind: a gust that travels across the field and a quick flutter.
		const gust = sin( root.x.mul( 0.35 ).add( root.z.mul( 0.22 ) ).add( u.time.mul( 0.9 ) ) ).mul( 0.5 ).add( 0.5 );
		const flutter = sin( u.time.mul( 5.3 ).add( root.x.mul( 3.1 ) ).add( root.z.mul( 2.3 ) ) );
		const bend = gust.mul( 0.5 ).add( flutter.mul( 0.08 ) ).mul( u.gust ).mul( t.mul( t ) ).mul( b.z );
		const lie = flat.mul( 0.9 );
		const up = float( 1 ).sub( lie ).mul( b.z ).mul( t );
		vT.assign( t );
		vFlat.assign( flat );
		vPaint.assign( smoothstep( 0.4, 0.6, st.a ) );
		vTint.assign( texture( layer.color.texture, g ).level( 0 ).rgb );
		// The ground's colour around its mean, read coarse: one tone per tuft.
		if ( contact ) vShade.assign( texture( contact, g ).level( 0 ).r );
		if ( photo ) vPatch.assign( texture( photo.color, root.xz.div( PHOTO_SIZE ) ).level( 5 ).rgb.div( vec3( ...photo.mean ) ) );
		return root.add( sideDir.mul( b.x ) ).add( vec3( 0, 1, 0 ).mul( up ) )
			.add( dir.mul( lie.mul( b.z ).mul( t ).mul( 0.9 ) ) )
			.add( vec3( u.wind.x, 0, u.wind.y ).mul( bend ) );

	} )();
	const young = vec3( 0.085, 0.17, 0.03 ), old = vec3( 0.17, 0.19, 0.055 ), rootCol = vec3( 0.025, 0.04, 0.012 );
	const hueMix = sin( attribute( 'blade', 'vec4' ).w.mul( 7.0 ) ).mul( 0.5 ).add( 0.5 );
	let col = mix( rootCol, mix( young, old, hueMix ), vT.mul( 0.85 ).add( 0.15 ) );
	if ( photo ) col = col.mul( mix( vec3( 1 ), vPatch, 0.55 ) );
	if ( contact ) col = col.mul( vShade );
	col = mix( col, col.mul( 0.5 ).add( vec3( 0.05, 0.035, 0.02 ) ), vFlat.mul( 0.7 ) );
	material.colorNode = mix( col, vTint, vPaint.mul( 0.85 ) );
	// Lit as a soft carpet: mostly the ground's normal, so thin blades do not sparkle.
	material.normalNode = transformNormalToView( vec3( 0, 1, 0 ) );

	const mesh = new THREE.Mesh( geometry, material );
	mesh.receiveShadow = true;
	mesh.frustumCulled = false;
	mesh.name = 'grass';
	scene.add( mesh );
	return { mesh, uniforms: u, blades: n, update( t ) { u.time.value = t; } };

}
