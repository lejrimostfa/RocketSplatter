// The small things on the floor of the wood, beyond the nets: ferns, dead
// branches, a few fallen logs. Scanned (Poly Haven fern_02,
// dry_branches_medium_01, dead_tree_trunk, CC0), exported by
// tools/exportUnderstory.py into one file, drawn as instances.
// They stand outside the field only: nothing here collides or takes paint.
// A piece in the painted shade of a far tree (outerGround.js) is darkened
// the same way, through its instance colour.
// Wind: given the shared wind (render/wind.js), ferns and branches lean and
// flutter a little (game/sway.js). Logs stay still.
// placeUnderstory() is pure and tested.
// Event bus: none. The wind is read each frame from its uniforms.

import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mulberry32 } from '../sim/rng.js';
import { FIELD } from './field.js';
import { SWAY, applySway } from './sway.js';
import { outside, outerHeight, outerLane, treeShade } from './outerGround.js';

export const UNDERSTORY = {
	fern: { count: 170, kinds: [ 'fern_a', 'fern_b', 'fern_c', 'fern_d' ], scale: [ 0.7, 1.35 ], from: 0.7, depth: 20 },
	branch: { count: 46, kinds: [ 'branch_a', 'branch_b', 'branch_c' ], scale: [ 1, 1.9 ], from: 0.7, depth: 18 },
	log: { count: 5, kinds: [ 'log' ], scale: [ 1.3, 2.1 ], from: 3.5, depth: 12 },
};

// Returns [ { kind, x, z, yaw, scale } ]. Ferns gather near trunks.
export function placeUnderstory( { seed = 53, spots = [], field = FIELD, sets = UNDERSTORY } = {} ) {

	const rnd = mulberry32( seed ), out = [];
	for ( const set of Object.values( sets ) ) {

		for ( let n = 0, tries = 0; n < set.count && tries < set.count * 40; tries ++ ) {

			let x, z;
			if ( set === sets.fern && spots.length && rnd() < 0.6 ) {

				// A tuft at the foot of a tree.
				const t = spots[ Math.floor( rnd() * spots.length ) ], a = rnd() * Math.PI * 2, r = 0.5 + rnd() * 2.2;
				x = t.x + Math.cos( a ) * r; z = t.z + Math.sin( a ) * r;

			} else {

				const a = rnd() * Math.PI * 2, r = set.from + rnd() * set.depth;
				x = Math.cos( a ) * ( field.halfX + r ); z = Math.sin( a ) * ( field.halfZ + r );

			}

			// Nothing grows or lies on the trodden lane past the nets.
			if ( outside( x, z, field ) < set.from || outerLane( x, z ) > 0.25 ) continue;
			out.push( { kind: set.kinds[ Math.floor( rnd() * set.kinds.length ) ], x, z, yaw: rnd() * Math.PI * 2, scale: set.scale[ 0 ] + rnd() * ( set.scale[ 1 ] - set.scale[ 0 ] ) } );
			n ++;

		}

	}

	return out;

}

export async function createUnderstory( { url = `${ import.meta.env.BASE_URL }forest/understory.glb`, spots = [], sun = { x: 0, y: 1, z: 0 }, wind = null, ...layout } = {} ) {

	const gltf = await new GLTFLoader().loadAsync( url );
	const pieces = placeUnderstory( { spots, ...layout } );
	const group = new THREE.Group();
	group.name = 'understory';
	const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3( 0, 1, 0 ), tint = new THREE.Color();
	let triangles = 0;
	for ( const kind of new Set( pieces.map( ( t ) => t.kind ) ) ) {

		const node = gltf.scene.getObjectByName( kind ), here = pieces.filter( ( t ) => t.kind === kind );
		node?.traverse( ( part ) => {

			if ( ! part.isMesh ) return;
			const mat = part.material;
			// Fronds are cut out of cards. Wood is solid.
			if ( mat.transparent || mat.alphaTest > 0 ) Object.assign( mat, { transparent: false, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, depthWrite: true } );
			const inst = new THREE.InstancedMesh( part.geometry, mat, here.length );
			here.forEach( ( t, i ) => {

				inst.setMatrixAt( i, m.compose( p.set( t.x, outerHeight( t.x, t.z ) - 0.02, t.z ), q.setFromAxisAngle( up, t.yaw ), s.setScalar( t.scale ) ) );
				inst.setColorAt( i, tint.setScalar( 1 - 0.8 * treeShade( t.x, t.z, spots, sun ) ) );

			} );
			inst.instanceMatrix.needsUpdate = true;
			inst.instanceColor.needsUpdate = true;
			inst.computeBoundingSphere();
			inst.receiveShadow = true;
			inst.castShadow = kind === 'log';
			inst.name = kind;
			triangles += ( part.geometry.index ? part.geometry.index.count : part.geometry.attributes.position.count ) / 3 * here.length;
			group.add( inst );

		} );

	}

	return { group, pieces, triangles, dispose() { group.traverse( ( o ) => o.isMesh && o.geometry.dispose() ); group.removeFromParent(); } };

}
