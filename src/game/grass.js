// Grass blades over the field, outside the muddy lane.
// One merged mesh, three triangles a blade. Every blade is built in the
// vertex stage from its root, so it can read the ground mark layer there:
// pressed ground (a sole, a slide) lays the blade down, and paint that
// broke on the ground tints it. Wind is a slow gust field plus a flutter.
// Blades grow in tufts, like a real lawn: a tuft has its own height and
// tone, and its blades curve outward from its centre, more at its edge.
// Not Infinitex: a blade is geometry, its matter is two colours. With
// `photo` the two colours follow the photographed ground under the blade,
// so the grass has the patches of a real one.
// Each blade is lit as a blade (grassLight.js): its normal follows its
// face and curve, rounded across its width, and leans toward the sky so
// thin blades do not sparkle. The lower blade is shaded by the tuft, and a
// blade lit from behind glows through.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { Fn, attribute, texture, uniform, vec3, float, mix, sin, cos, clamp, smoothstep, varying, positionLocal, transformNormalToView, positionViewDirection, select } from 'three/tsl';
import { FIELD, groundHeight, laneAmount, fieldUV } from './field.js';
import { mulberry } from '../paint/stamp.js';
import { GROUND_SIZE as PHOTO_SIZE } from '../render/groundPhoto.js';
import { GrassMaterial } from './grassLight.js';

export const GRASS = {
	tuft: [ 5, 18 ], // blades in a tuft
	tuftRadius: [ 0.06, 0.22 ], // m
	single: 0.45, // share of blades that grow alone between the tufts
	tuftHeight: [ 0.55, 1.45 ], // the tuft's height against the blade's own
	lean: [ 0.12, 0.6 ], // tip forward over height, at the centre and at the edge of a tuft
	round: 0.55, // how much the normal turns across the width of a blade
	sky: 0.4, // how much the normal leans to the sky (0: the blade's own, 1: the ground's)
	dry: 0.07, // share of blades gone straw
};

export function createGrass( { scene, layer, colliders, count = 160000, photo = null, contact = null, wind = null } ) {

	const rnd = mulberry( 77 ), G = GRASS, range = ( [ a, b ] ) => a + ( b - a ) * rnd();
	const { halfX: X, halfZ: Z } = FIELD;
	const pos = new Float32Array( count * 5 * 3 ), blade = new Float32Array( count * 5 * 4 ), tuft = new Float32Array( count * 5 * 3 ), guv = new Float32Array( count * 5 * 2 ), idx = new Uint32Array( count * 9 );
	const blocked = ( x, z ) => colliders.some( ( c ) => c.kind !== 'net' && Math.hypot( x - c.center.x, z - c.center.z ) < ( c.radius ?? Math.max( c.half.x, c.half.z ) * 0.9 ) );
	// Five vertices: two at the root, two at mid height, the tip.
	const T = [ 0, 0, 0.5, 0.5, 1 ], SIDE = [ - 1, 1, - 0.7, 0.7, 0 ];
	let n = 0, guard = 0;
	while ( n < count && guard ++ < count * 6 ) {

		// A tuft: its centre, its size, its height and its tone.
		const cx = ( rnd() * 2 - 1 ) * X, cz = ( rnd() * 2 - 1 ) * Z;
		// Some blades grow alone, so the ground between the tufts is not bare.
		const alone = rnd() < G.single / ( G.single + ( 1 - G.single ) / ( 0.5 * ( G.tuft[ 0 ] + G.tuft[ 1 ] ) ) );
		const blades = alone ? 1 : Math.round( range( G.tuft ) ), radius = alone ? 1e-3 : range( G.tuftRadius ), tall = alone ? range( [ 0.7, 1.1 ] ) : range( G.tuftHeight ), tone = rnd();
		for ( let i = 0; i < blades && n < count; i ++ ) {

			const r = radius * Math.sqrt( rnd() ), a = rnd() * Math.PI * 2;
			const x = cx + r * Math.cos( a ), z = cz + r * Math.sin( a );
			if ( Math.abs( x ) > X || Math.abs( z ) > Z ) continue;
			// Thinner toward the lane, none in it, none under cover.
			if ( rnd() < laneAmount( x, z ) * 1.6 || blocked( x, z ) ) continue;
			const y = groundHeight( x, z ), w = 0.011 + 0.012 * rnd();
			const h = Math.min( 0.42, ( 0.07 + 0.2 * rnd() * rnd() + 0.04 * rnd() ) * tall );
			// The blade faces out of the tuft and curves that way, more at the edge.
			const ang = a + ( rnd() - 0.5 ) * 1.2, edge = r / radius;
			const lean = G.lean[ 0 ] + ( G.lean[ 1 ] - G.lean[ 0 ] ) * ( alone ? rnd() * 0.6 : edge * ( 0.6 + 0.4 * rnd() ) );
			const hue = rnd() < G.dry ? 2 : Math.min( 1, Math.max( 0, tone + ( rnd() - 0.5 ) * 0.35 ) );
			const [ gu, gv ] = fieldUV( x, z );
			for ( let k = 0; k < 5; k ++ ) {

				const v = n * 5 + k;
				pos.set( [ x, y, z ], v * 3 );
				blade.set( [ SIDE[ k ] * w, T[ k ], h, ang ], v * 4 );
				tuft.set( [ lean, hue, SIDE[ k ] ], v * 3 );
				guv.set( [ gu, gv ], v * 2 );

			}

			const b = n * 5;
			idx.set( [ b, b + 1, b + 3, b, b + 3, b + 2, b + 2, b + 3, b + 4 ], n * 9 );
			n ++;

		}

	}

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute( 'position', new THREE.BufferAttribute( pos, 3 ) );
	geometry.setAttribute( 'blade', new THREE.BufferAttribute( blade, 4 ) );
	geometry.setAttribute( 'tuft', new THREE.BufferAttribute( tuft, 3 ) );
	geometry.setAttribute( 'guv', new THREE.BufferAttribute( guv, 2 ) );
	geometry.setIndex( new THREE.BufferAttribute( idx, 1 ) );
	geometry.setDrawRange( 0, n * 9 );
	geometry.boundingSphere = new THREE.Sphere( new THREE.Vector3(), Math.hypot( X, Z ) + 1 );

	const u = { time: uniform( 0 ), wind: uniform( new THREE.Vector2( 0.7, 0.3 ) ), gust: uniform( 1 ) };
	const vTint = varying( vec3( 0 ), 'vTint' ), vT = varying( float( 0 ), 'vT' ), vPaint = varying( float( 0 ), 'vPaint' ), vFlat = varying( float( 0 ), 'vFlat' );
	const vPatch = varying( vec3( 1 ), 'vPatch' ), vShade = varying( float( 1 ), 'vShade' ), vNormal = varying( vec3( 0, 1, 0 ), 'vNormal' );
	const material = new GrassMaterial( vT, {}, { side: THREE.DoubleSide, roughness: 0.75 } );

	material.positionNode = Fn( () => {

		const b = attribute( 'blade', 'vec4' ), g = attribute( 'guv', 'vec2' ), tf = attribute( 'tuft', 'vec3' );
		const st = texture( layer.state.texture, g ).level( 0 );
		// Pressed or muddied ground lays the blade down, along its own facing.
		const flat = clamp( st.b.mul( 4 ).add( st.g.mul( 1.5 ) ), 0, 1 );
		const t = b.y, ang = b.w;
		const dir = vec3( cos( ang ), 0, sin( ang ) ), sideDir = vec3( sin( ang ).negate(), 0, cos( ang ) );
		const root = positionLocal;
		// Wind: the gust that travels across the ground (render/wind.js), and a quick flutter.
		const time = wind ? wind.uniforms.time : u.time;
		const gust = wind ? wind.gust( root.xz ).mul( wind.uniforms.strength ).mul( 1.3 ) : sin( root.x.mul( 0.35 ).add( root.z.mul( 0.22 ) ).add( u.time.mul( 0.9 ) ) ).mul( 0.5 ).add( 0.5 );
		const flutter = sin( time.mul( 5.3 ).add( root.x.mul( 3.1 ) ).add( root.z.mul( 2.3 ) ).add( b.w ) ).mul( gust.mul( 0.7 ).add( 0.3 ) );
		const bend = gust.mul( 0.5 ).add( flutter.mul( 0.08 ) ).mul( u.gust ).mul( t.mul( t ) ).mul( b.z );
		const lie = flat.mul( 0.9 );
		// The blade's own curve: its tip falls forward, along its face.
		const lean = tf.x.mul( float( 1 ).sub( lie ) );
		const up = float( 1 ).sub( lie ).mul( b.z ).mul( t ).mul( float( 1 ).sub( lean.mul( t ).mul( 0.35 ) ) );
		const curl = lean.mul( b.z ).mul( t ).mul( t );
		// Its normal: the face, tilted back by the curve, turned across the
		// width (a rounded blade), leaned to the sky. Laid down, the ground's.
		const face = dir.sub( vec3( 0, 1, 0 ).mul( lean.mul( t ).mul( 2 ) ) ).normalize().add( sideDir.mul( tf.z.mul( GRASS.round ) ) ).normalize();
		vNormal.assign( mix( face, vec3( 0, 1, 0 ), clamp( flat.add( GRASS.sky ), 0, 1 ) ) );
		vT.assign( t );
		vFlat.assign( flat );
		vPaint.assign( smoothstep( 0.4, 0.6, st.a ) );
		vTint.assign( texture( layer.color.texture, g ).level( 0 ).rgb );
		// The ground's colour around its mean, read coarse: one tone per tuft.
		if ( contact ) vShade.assign( texture( contact, g ).level( 0 ).r );
		if ( photo ) vPatch.assign( texture( photo.color, root.xz.div( PHOTO_SIZE ) ).level( 5 ).rgb.div( vec3( ...photo.mean ) ) );
		return root.add( sideDir.mul( b.x ) ).add( vec3( 0, 1, 0 ).mul( up ) )
			.add( dir.mul( lie.mul( b.z ).mul( t ).mul( 0.9 ).add( curl ) ) )
			.add( ( wind ? vec3( wind.uniforms.dir.x, 0, wind.uniforms.dir.y ) : vec3( u.wind.x, 0, u.wind.y ) ).mul( bend ) );

	} )();
	const young = vec3( 0.085, 0.17, 0.03 ), old = vec3( 0.17, 0.19, 0.055 ), straw = vec3( 0.26, 0.22, 0.1 ), rootCol = vec3( 0.04, 0.06, 0.018 );
	const hue = attribute( 'tuft', 'vec3' ).y;
	const tone = select( hue.greaterThan( 1.5 ), straw, mix( young, old, hue ) );
	let col = mix( rootCol, tone, vT.mul( 0.8 ).add( 0.2 ) );
	if ( photo ) col = col.mul( mix( vec3( 1 ), vPatch, 0.55 ) );
	if ( contact ) col = col.mul( vShade );
	col = mix( col, col.mul( 0.5 ).add( vec3( 0.05, 0.035, 0.02 ) ), vFlat.mul( 0.7 ) );
	material.colorNode = mix( col, vTint, vPaint.mul( 0.85 ) );
	// The blade's normal, turned to face the eye (both faces are drawn).
	material.normalNode = Fn( () => {

		const nv = transformNormalToView( vNormal.normalize() );
		return select( nv.dot( positionViewDirection ).lessThan( 0 ), nv.negate(), nv );

	} )();
	// The sky barely reaches the foot of a tuft.
	material.aoNode = mix( float( 0.35 ), float( 1 ), vT );

	const mesh = new THREE.Mesh( geometry, material );
	mesh.receiveShadow = true;
	mesh.frustumCulled = false;
	mesh.name = 'grass';
	scene.add( mesh );
	return { mesh, uniforms: u, blades: n, update( t ) { u.time.value = t; } };

}
