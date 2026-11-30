// The generated gear: a paintball marker and a glove, Meshy meshes from
// OpenAI concepts (assets/generated/marker, assets/generated/glove), put
// in the game's frames by tools/exportGear.py.
//   marker  in the marker frame of markerModel.js (barrel along -Z, up +Y,
//           origin on top of the trigger grip). markerModel.useMarkerMesh().
//   glove   a left glove closed in a fist, the wrist at the origin, in
//           metres. GLOVE_AXES gives its axes in its own frame: wrist to
//           fist, and out of the palm. mannequin.js turns them onto the
//           hand bone and mirrors it for the right hand.
// Loaded once, shared by every player (clones share geometry and
// materials). Event bus: none.

import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Read from the glove's vertices in Blender (wrist to the centre of the
// fist), and from its renders (the knuckle guards face Blender -Y, so the
// palm faces +Y). In glTF axes: Blender (x, y, z) is (x, z, -y).
export const GLOVE_AXES = { d: new THREE.Vector3( 0.256, 1.543, 0.365 ).normalize(), palm: new THREE.Vector3( 0, 0, - 1 ) };

export async function loadGear( base = `${ import.meta.env.BASE_URL }gear/` ) {

	const loader = new GLTFLoader();
	const [ marker, glove ] = await Promise.all( [ loader.loadAsync( base + 'marker.glb' ), loader.loadAsync( base + 'glove.glb' ) ] );
	for ( const g of [ marker, glove ] ) g.scene.traverse( ( o ) => { if ( o.isMesh && o.material.map ) o.material.map.anisotropy = 4; } );
	return { marker: marker.scene, glove: { object: glove.scene, d: GLOVE_AXES.d.clone(), palm: GLOVE_AXES.palm.clone() } };

}
