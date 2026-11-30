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
// Event bus: none.

import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mulberry32 } from '../sim/rng.js';
import { FIELD } from './field.js';
import { SHADOW_LAYER } from '../render/layers.js';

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

export async function createFirs( { url = `${ import.meta.env.BASE_URL }trees/firs.glb`, ...layout } = {} ) {

	const gltf = await new GLTFLoader().loadAsync( url );
	const spots = placeFirs( layout );
	const group = new THREE.Group();
	group.name = 'firs';
	const fixed = new Set();
	const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3( 0, 1, 0 );
	let triangles = 0;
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
				if ( mat.transparent || mat.alphaTest > 0 ) Object.assign( mat, { transparent: false, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, depthWrite: true } );
				mat.envMapIntensity = 1;

			}

			const instances = ( list ) => {

				const inst = new THREE.InstancedMesh( part.geometry, mat, list.length );
				list.forEach( ( t, i ) => inst.setMatrixAt( i, m.compose( p.set( t.x, - 0.15, t.z ), q.setFromAxisAngle( up, t.yaw ), s.setScalar( t.scale ) ) ) );
				inst.instanceMatrix.needsUpdate = true;
				inst.computeBoundingSphere();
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
