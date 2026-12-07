// Transparent things that write colour only.
//
// The scene pass writes more than colour (MRT): view normals for the
// occlusion, motion for the anti-aliasing and the blur. A transparent quad
// (a halo, a letter, a decal, a beam) wrote its own normal and motion over
// its whole surface, clear parts included. The occlusion then read a surface
// that is not there against the depth behind it, and drew a dark square.
//
// three r187 blends each MRT target by the pass's blend mode, never by the
// material's (WebGPUPipelineUtils reads renderObject.context.mrt). So:
//   blendByMaterial( passMrt )  a pass's normal and motion targets take each
//                               material's own blending. An opaque material
//                               has none: it writes them as before.
//   colourOnly( material )      in a pass with an MRT, the material writes 0
//                               with alpha 0 to every target but the colour.
//                               Blended over what is there, that keeps it.
// Event bus: none. scenePass.js and templePost.js call blendByMaterial once.

import * as THREE from 'three/webgpu';
import { mrt, vec4 } from 'three/tsl';

const BY_MATERIAL = new THREE.BlendMode( THREE.MaterialBlending );
const AUX = [ 'normal', 'velocity', 'diffuse' ];

/** The pass's normal, motion and diffuse targets blend as each material says. */
export function blendByMaterial( passMrt ) {

	for ( const name of AUX ) if ( passMrt?.has( name ) ) passMrt.setBlendMode( name, BY_MATERIAL );
	return passMrt;

}

/** The material leaves every target but the colour as it found it. Returns the material. */
export function colourOnly( material ) {

	const setup = material.setup;
	material.setup = function ( builder ) {

		const pass = builder.renderer.getMRT(), own = this.mrtNode;
		// Without an MRT the node must not be used: three r187 would build an empty output struct.
		if ( pass === null ) this.mrtNode = null;
		else {

			const keep = {};
			for ( const name in pass.outputNodes ) if ( name !== 'output' ) keep[ name ] = vec4( 0 );
			this.mrtNode = Object.keys( keep ).length ? mrt( keep ) : null;

		}

		try { return setup.call( this, builder ); } finally { this.mrtNode = own; }

	};
	return material;

}
