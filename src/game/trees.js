// The woodland around the field: real firs, scanned (Poly Haven
// fir_tree_01, CC0), exported by tools/exportTrees.py into one file.
//   near   the trees closest to the nets: 30 to 70 thousand triangles each
//   far    the others: the same trees decimated to about a quarter
// Three trees, each drawn as instances, turned and scaled so the wood does
// not repeat. Needles are alpha tested cards, both sides.
// Shadows: the trees on screen cast none. Every tree casts the shadow of its
// far version instead, drawn only by the sun's shadow cameras (SHADOW_LAYER).
// The sun's cascades (render/sky.js) draw them up to three times a frame.
// placeFirs() is pure, so the layout can be tested without a renderer.
// Wind: given the shared wind (render/wind.js), every version, shadow casters
// included, leans downwind and flutters at the tips (game/sway.js). All use
// the same formula, so a tree does not jump when it changes version.
// Event bus: none. The wind is read each frame from its uniforms.

import * as THREE from 'three/webgpu';
import { abs, cameraPosition, dot, float, max, normalViewGeometry, normalWorld, positionWorld, pow, texture, uniform } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mulberry32 } from '../sim/rng.js';
import { FIELD } from './field.js';
import { SHADOW_LAYER } from '../render/layers.js';
import { SWAY, applySway } from './sway.js';

export const FIRS = { count: 56, near: 14, margin: 3.4, depth: 17, spacing: 2.6, scale: [ 0.58, 0.86 ] };

// Where the trees stand: a ring beyond the nets, denser close to them.
// Returns [ { x, z, yaw, scale, kind: 0..2, near } ], the nearest first.
export function placeFirs( { seed = 31, field = FIELD, ...o } = {} ) {

	const P = { ...FIRS, ...o }, rnd = mulberry32( seed ), out = [];
	const edge = ( x, z ) => Math.max( Math.abs( x ) - field.halfX, Math.abs( z ) - field.halfZ );
	for ( let tries = 0; out.length < P.count && tries < P.count * 60; tries ++ ) {

		const a = rnd() * Math.PI * 2, r = P.margin + rnd() * rnd() * P.depth;
		const x = Math.cos( a ) * ( field.halfX + r ), z = Math.sin( a ) * ( field.halfZ + r );
		const t = { x, z, yaw: rnd() * Math.PI * 2, scale: P.scale[ 0 ] + rnd() * ( P.scale[ 1 ] - P.scale[ 0 ] ), kind: Math.floor( rnd() * 3 ), near: false, edge: edge( x, z ) };
		// Branches must not reach through the net, and trunks must not merge.
		if ( t.edge < P.margin * 0.8 || out.some( ( q ) => Math.hypot( q.x - x, q.z - z ) < P.spacing ) ) continue;
		out.push( t );

	}

	out.sort( ( p, q ) => p.edge - q.edge );
	out.forEach( ( t, i ) => { t.near = i < P.near; } );
	return out;

}

// Light on the needles. A crown is thousands of small cards facing every
// way, so their own normals light it like noise: half of them face away
// from the sun and stay dark on the sunlit side. Seen from a few metres a
// fir is lit as one volume, a cone. So each card's normal leans toward
// the cone's: out from the trunk and a little up (`crown`, the share).
// Back faces keep the same normal, so a card lit on one side is lit on both.
// Needles are thin: a part of the sunlight goes through them. A leaf passes
// on about as much as it reflects, so `through` scales the albedo (1: the
// same). It shows
// when looking toward the sun, most at the rim of the crown, where light
// crosses one layer of needles instead of the whole tree.
export const FIR_LIGHT = { crown: 0.75, coneUp: 0.5, through: 1, lobe: 3 };

/**
 * Bends the normals of needle cards toward the crown's cone, in place.
 * The trunk stands on the geometry's vertical axis through its bounding box
 * centre. Pure on the attribute arrays.
 */
export function crownNormals( geometry, { crown = FIR_LIGHT.crown, coneUp = FIR_LIGHT.coneUp } = {} ) {

	geometry.computeBoundingBox();
	const c = geometry.boundingBox.getCenter( new THREE.Vector3() );
	const pos = geometry.attributes.position, nor = geometry.attributes.normal;
	const n = new THREE.Vector3(), o = new THREE.Vector3();
	for ( let i = 0; i < pos.count; i ++ ) {

		const dx = pos.getX( i ) - c.x, dz = pos.getZ( i ) - c.z, r = Math.hypot( dx, dz );
		o.set( dx, coneUp * r, dz );
		if ( o.lengthSq() < 1e-12 ) o.set( 0, 1, 0 );
		o.normalize();
		n.fromBufferAttribute( nor, i );
		// A card facing in counts as facing out: both its sides are the same card.
		if ( n.dot( o ) < 0 ) n.negate();
		n.multiplyScalar( 1 - crown ).addScaledVector( o, crown ).normalize();
		nor.setXYZ( i, n.x, n.y, n.z );

	}

	nor.needsUpdate = true;
	return geometry;

}

// Sunlight passed through the needles toward the eye, as emitted light.
// `sun` is the DirectionalLight. No shadow test: the rim weight stands in
// for how much of the crown the light must cross.
function throughLight( map, sun, { through, lobe } ) {

	const radiance = uniform( new THREE.Color() ).onRenderUpdate( () => radiance.value.copy( sun.color ).multiplyScalar( sun.intensity ) );
	const toSun = uniform( new THREE.Vector3() ).onRenderUpdate( () => toSun.value.subVectors( sun.position, sun.target.position ).normalize() );
	const look = positionWorld.sub( cameraPosition ).normalize();
	const forward = pow( max( dot( look, toSun ), 0 ), lobe );
	const rim = float( 1 ).sub( abs( dot( normalWorld, look.negate() ) ) );
	return texture( map ).rgb.mul( radiance ).mul( forward.mul( rim.mul( 0.6 ).add( 0.4 ) ).mul( through ) );

}

export async function createFirs( { url = `${ import.meta.env.BASE_URL }trees/firs.glb`, light = FIR_LIGHT, sun = null, wind = null, ...layout } = {} ) {

	const gltf = await new GLTFLoader().loadAsync( url );
	const spots = placeFirs( layout );
	const group = new THREE.Group();
	group.name = 'firs';
	const fixed = new Set();
	const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3( 0, 1, 0 );
	let triangles = 0;
	// One height for all versions and kinds, so the sway matches between them.
	let height = 1;
	gltf.scene.traverse( ( o ) => { if ( o.isMesh ) { o.geometry.computeBoundingBox(); height = Math.max( height, o.geometry.boundingBox.max.y ); } } );
	for ( const letter of [ 'a', 'b', 'c' ] ) for ( const lod of [ 'near', 'far' ] ) {

		const here = spots.filter( ( t ) => 'abc'[ t.kind ] === letter && t.near === ( lod === 'near' ) );
		const node = gltf.scene.getObjectByName( `fir_${ letter }_${ lod }` );
		if ( ! node || here.length === 0 ) continue;
		node.traverse( ( part ) => {

			if ( ! part.isMesh ) return;
			const mat = part.material;
			if ( ! fixed.has( mat ) ) {

				fixed.add( mat );
				// Needles and dead twigs are cut out of cards. Bark is solid.
				if ( mat.transparent || mat.alphaTest > 0 ) {

					Object.assign( mat, { transparent: false, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, depthWrite: true } );
					// The crown's normal on both sides of a card (FIR_LIGHT).
					if ( light.crown > 0 ) mat.normalNode = normalViewGeometry;
					if ( sun && light.through > 0 && mat.map ) mat.emissiveNode = throughLight( mat.map, sun, light );

				}

				mat.envMapIntensity = 1;

			}

			if ( light.crown > 0 && mat.normalNode && ! part.geometry.userData.crown ) { crownNormals( part.geometry, light ); part.geometry.userData.crown = true; }

			const instances = ( list ) => {

				const inst = new THREE.InstancedMesh( part.geometry, mat, list.length );
				list.forEach( ( t, i ) => inst.setMatrixAt( i, m.compose( p.set( t.x, - 0.15, t.z ), q.setFromAxisAngle( up, t.yaw ), s.setScalar( t.scale ) ) ) );
				inst.instanceMatrix.needsUpdate = true;
				inst.computeBoundingSphere();
				if ( wind ) applySway( inst, wind, height, SWAY.fir );
				group.add( inst );
				return inst;

			};

			const inst = instances( here );
			inst.castShadow = false;
			inst.receiveShadow = true;
			inst.name = `${ node.name }:${ mat.name }`;
			triangles += ( part.geometry.index ? part.geometry.index.count : part.geometry.attributes.position.count ) / 3 * here.length;
			// The shadow of every tree of this letter, near ones included, from the far version.
			if ( lod === 'far' ) {

				const caster = instances( spots.filter( ( t ) => 'abc'[ t.kind ] === letter ) );
				caster.castShadow = true;
				caster.layers.set( SHADOW_LAYER );
				caster.name = `${ node.name }:${ mat.name }:shadow`;

			}

		} );

	}

	return { group, spots, triangles, dispose() { group.traverse( ( o ) => o.isMesh && o.geometry.dispose() ); } };

}
