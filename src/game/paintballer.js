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
//   - the joints of the trunk and the legs, which the rig had put on the
//     front of the body, go back to the middle of their limb (centreJoints);
//   - the upper arm's weight on the back goes to the trunk, so the
//     shoulder blade stays put when the arm turns (skinShoulders.js);
//   - the fingers are curled, since the rig has none (skinHands.js);
//   - every joint is fitted to the logical bone it stands for (fitSkin),
//     and each hand is rolled so its palm faces the way the game's does;
//   - the surface is indexed for nearest-point queries, which is how a hit
//     on the posed body finds its place on the modelled one;
//   - options.handCurls (angles in rad, 0 open): the hand at each of those
//     curls too, as morph targets handL_<angle> and handR_<angle>, relative
//     to the curled hand. A game that opens or closes the hands sets their
//     influences (ORBITERR player/body.js). Without it nothing changes.
// One skin is shared by every player: the geometry is read-only.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH } from 'three-mesh-bvh';
import { BONES, EYE, ARMS } from './mannequinGeometry.js';
import { mirrorHalf, fitSkin, centreJoints, withoutBone, metresPerUV } from './skinFit.js';
import { handFrame, curlHand } from './skinHands.js';
import { softenShoulders } from './skinShoulders.js';

const HEAD_JOINTS = [ 'Head', 'head_end', 'headfront' ];

/** @returns {Promise<object>} the skin, for createMannequin( { skin } ) and for the material in players.js */
export async function loadPaintballer( url = `${ import.meta.env.BASE_URL }characters/paintballer.glb`, { handCurls = null } = {} ) {

	const gltf = await new GLTFLoader().loadAsync( url );
	let src = null;
	gltf.scene.updateMatrixWorld( true );
	gltf.scene.traverse( ( o ) => { if ( o.isSkinnedMesh ) src = o; } );
	if ( ! src ) throw new Error( 'No skinned mesh in ' + url );
	const g = src.geometry, sk = src.skeleton, m4 = new THREE.Matrix4(), v = new THREE.Vector3();
	// A joint's rest position in the mesh's own space: the inverse of its inverse bind matrix, as glTF defines it.
	const joints = sk.bones.map( ( b, i ) => ( { name: b.name, parent: b.parent?.isBone ? b.parent.name : null, pos: v.setFromMatrixPosition( m4.copy( sk.boneInverses[ i ] ).invert() ).toArray() } ) );
	const raw = { positions: Float32Array.from( g.attributes.position.array ), normals: Float32Array.from( g.attributes.normal.array ), uvs: g.attributes.uv.array, index: g.index.array, skinIndex: Uint16Array.from( g.attributes.skinIndex.array ), skinWeight: Float32Array.from( g.attributes.skinWeight.array ) };
	// The rig ran the spine along the skin of the chest. The joints of the trunk, the head and the legs go back to the middle of their limb.
	raw.joints = centreJoints( raw, joints );
	// The upper arm's weight on the back and the chest goes to the trunk (skinShoulders.js).
	softenShoulders( raw );
	// The hand is modelled open and the rig has no finger: its fingers are curled here, once (skinHands.js).
	const hand = handFrame( raw, 'Left' );
	const open = handCurls?.length && hand ? { ...raw, positions: Float32Array.from( raw.positions ), normals: Float32Array.from( raw.normals ) } : null;
	if ( hand ) curlHand( raw, hand );
	const half = mirrorHalf( { ...raw, keep: 'Left' } );
	// The other palm is the mirror of this one.
	const palms = hand ? { Left: hand.n, Right: [ - hand.n[ 0 ], hand.n[ 1 ], hand.n[ 2 ] ] } : {};
	const fit = fitSkin( { ...half, bones: BONES.map( ( [ name, , p ] ) => ( { name, rest: p.toArray() } ) ), eye: EYE.toArray(), palms, restPalms: { handL: ARMS.L.palm.toArray(), handR: ARMS.R.palm.toArray() } } );

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute( 'position', new THREE.BufferAttribute( fit.positions, 3 ) );
	geometry.setAttribute( 'normal', new THREE.BufferAttribute( fit.normals, 3 ) );
	geometry.setAttribute( 'uv', new THREE.BufferAttribute( half.paintUvs, 2 ) );
	geometry.setAttribute( 'uvTex', new THREE.BufferAttribute( half.uvs, 2 ) );
	geometry.setAttribute( 'skinIndex', new THREE.Uint16BufferAttribute( half.skinIndex, 4 ) );
	geometry.setAttribute( 'skinWeight', new THREE.BufferAttribute( half.skinWeight, 4 ) );
	geometry.setIndex( new THREE.BufferAttribute( half.index, 1 ) );
	if ( open ) curlTargets( geometry, open, hand, handCurls, half, fit.scale );
	geometry.computeTangents();
	geometry.computeBoundingBox(); geometry.computeBoundingSphere();

	const head = HEAD_JOINTS.map( ( n ) => joints.findIndex( ( j ) => j.name === n ) ).filter( ( i ) => i >= 0 );
	const hands = fit.fit.map( ( j, i ) => j.bone === 'handL' || j.bone === 'handR' ? i : - 1 ).filter( ( i ) => i >= 0 );
	// The paint atlas holds the two halves side by side, so a unit of U is twice the metres of a unit of V.
	const metres = metresPerUV( fit.positions, half.uvs, half.index );
	const mat = src.material;
	for ( const t of [ mat.map, mat.normalMap, mat.roughnessMap ] ) if ( t ) t.anisotropy = 4;
	return {
		geometry, fit: fit.fit, limbRatio: fit.limbRatio, scale: fit.scale,
		headlessIndex: withoutBone( half.index, half.skinIndex, half.skinWeight, head ),
		// Without the hands, for gloves (mannequin.js gloves): the joints fitted to the hand bones.
		handlessIndex: withoutBone( half.index, half.skinIndex, half.skinWeight, hands ),
		headlessHandlessIndex: withoutBone( half.index, half.skinIndex, half.skinWeight, [ ...head, ...hands ] ),
		atlasMetres: [ 2 * metres, metres ],
		bvh: new MeshBVH( geometry ),
		handCurls: open ? handCurls.slice() : null,
		textures: { map: mat.map, normalMap: mat.normalMap, roughnessMap: mat.roughnessMap, metalnessMap: mat.metalnessMap },
	};

}

// The hands at other curls (options.handCurls), as morph targets relative to
// the drawn hand: two per angle, handL_<angle> then handR_<angle>. Each is
// the open hand curled to that angle, halved and mirrored like the body, then
// put in the game's frame (fitSkin: x and z turned, scaled). The fit itself
// does not move: it depends on the joints and the soles only.
function curlTargets( geometry, open, hand, curls, half, scale ) {

	const pos = [], nrm = [], drawn = geometry.attributes.position.array;
	for ( const angle of curls ) {

		const m = { ...open, positions: Float32Array.from( open.positions ), normals: Float32Array.from( open.normals ) };
		curlHand( m, hand, { angle } );
		const h = mirrorHalf( { ...m, keep: 'Left' } );
		if ( h.positions.length !== half.positions.length ) throw new Error( 'handCurls: the halves differ' );
		for ( const side of [ 'L', 'R' ] ) {

			const dp = new Float32Array( h.positions.length ), dn = new Float32Array( h.positions.length );
			for ( let v = 0; v < h.positions.length / 3; v ++ ) {

				if ( ( drawn[ v * 3 ] < 0 ) !== ( side === 'L' ) ) continue; // the game's left is -x
				for ( let c = 0; c < 3; c ++ ) {

					const f = c === 1 ? 1 : - 1, i = v * 3 + c;
					dp[ i ] = f * ( h.positions[ i ] - half.positions[ i ] ) * scale;
					dn[ i ] = f * ( h.normals[ i ] - half.normals[ i ] );

				}

			}

			const a = new THREE.BufferAttribute( dp, 3 ), b = new THREE.BufferAttribute( dn, 3 );
			a.name = b.name = `hand${ side }_${ angle }`;
			pos.push( a ); nrm.push( b );

		}

	}

	geometry.morphAttributes.position = pos;
	geometry.morphAttributes.normal = nrm;
	geometry.morphTargetsRelative = true;

}
