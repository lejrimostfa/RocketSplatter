// The generated body: a rigged paintball player from Meshy
// (assets/generated/paintballer), fitted once onto the game's skeleton.
// It replaces the tubes of the mannequin and nothing else: the poser, the
// IK, the marker hold, the hit capsules and the camera stay as they are.
//
// What happens at load:
//   - the GLB is read, with its 24 joints and its three textures;
//   - Meshy modelled the right arm pointing forward and its rig lost that
//     arm, so the left half is kept and copied across the spine
//     (skinFit.js mirrorHalf). The two halves share the colour texture
//     (attribute uvTex) and each has its own texels for paint (uv);
//   - every joint is fitted to the logical bone it stands for (fitSkin);
//   - the surface is indexed for nearest-point queries, which is how a hit
//     on the posed body finds its place on the modelled one.
// One skin is shared by every player: the geometry is read-only.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH } from 'three-mesh-bvh';
import { BONES, EYE } from './mannequinGeometry.js';
import { mirrorHalf, fitSkin, withoutBone, metresPerUV } from './skinFit.js';

const HEAD_JOINTS = [ 'Head', 'head_end', 'headfront' ];

/** @returns {Promise<object>} the skin, for createMannequin( { skin } ) and for the material in players.js */
export async function loadPaintballer( url = '/characters/paintballer.glb' ) {

	const gltf = await new GLTFLoader().loadAsync( url );
	let src = null;
	gltf.scene.updateMatrixWorld( true );
	gltf.scene.traverse( ( o ) => { if ( o.isSkinnedMesh ) src = o; } );
	if ( ! src ) throw new Error( 'No skinned mesh in ' + url );
	const g = src.geometry, sk = src.skeleton, m4 = new THREE.Matrix4(), v = new THREE.Vector3();
	// A joint's rest position in the mesh's own space: the inverse of its inverse bind matrix, as glTF defines it.
	const joints = sk.bones.map( ( b, i ) => ( { name: b.name, parent: b.parent?.isBone ? b.parent.name : null, pos: v.setFromMatrixPosition( m4.copy( sk.boneInverses[ i ] ).invert() ).toArray() } ) );
	const half = mirrorHalf( { positions: g.attributes.position.array, normals: g.attributes.normal.array, uvs: g.attributes.uv.array, index: g.index.array, skinIndex: g.attributes.skinIndex.array, skinWeight: g.attributes.skinWeight.array, joints, keep: 'Left' } );
	const fit = fitSkin( { ...half, bones: BONES.map( ( [ name, , p ] ) => ( { name, rest: p.toArray() } ) ), eye: EYE.toArray() } );

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute( 'position', new THREE.BufferAttribute( fit.positions, 3 ) );
	geometry.setAttribute( 'normal', new THREE.BufferAttribute( fit.normals, 3 ) );
	geometry.setAttribute( 'uv', new THREE.BufferAttribute( half.paintUvs, 2 ) );
	geometry.setAttribute( 'uvTex', new THREE.BufferAttribute( half.uvs, 2 ) );
	geometry.setAttribute( 'skinIndex', new THREE.Uint16BufferAttribute( half.skinIndex, 4 ) );
	geometry.setAttribute( 'skinWeight', new THREE.BufferAttribute( half.skinWeight, 4 ) );
	geometry.setIndex( new THREE.BufferAttribute( half.index, 1 ) );
	geometry.computeTangents();
	geometry.computeBoundingBox(); geometry.computeBoundingSphere();

	const head = HEAD_JOINTS.map( ( n ) => joints.findIndex( ( j ) => j.name === n ) ).filter( ( i ) => i >= 0 );
	// The paint atlas holds the two halves side by side, so a unit of U is twice the metres of a unit of V.
	const metres = metresPerUV( fit.positions, half.uvs, half.index );
	const mat = src.material;
	for ( const t of [ mat.map, mat.normalMap, mat.roughnessMap ] ) if ( t ) t.anisotropy = 4;
	return {
		geometry, fit: fit.fit, limbRatio: fit.limbRatio, scale: fit.scale,
		headlessIndex: withoutBone( half.index, half.skinIndex, half.skinWeight, head ),
		atlasMetres: [ 2 * metres, metres ],
		bvh: new MeshBVH( geometry ),
		textures: { map: mat.map, normalMap: mat.normalMap, roughnessMap: mat.roughnessMap, metalnessMap: mat.metalnessMap },
	};

}
