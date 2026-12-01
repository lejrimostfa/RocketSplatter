// A tiny camera-facing dot, drawn by the GPU from a world position node.
// Used by the motes, the gnats and the flies (airMotes.js, insects.js).
// The dot never gets smaller than `minPx` pixels on screen. Under that the
// temporal anti-aliasing would lose it. So it keeps its size and loses
// strength instead (`coverage`), and it fades with the distance.
// The normal target takes no blending: a quad would stamp its own normal
// over the ground (a dark box in the occlusion), and a zero normal gives
// NaN. So it writes the ground's normal, straight up: under a dot or a
// wisp the occlusion sees the ground it already saw. That MRT node only
// applies in a pass that has an MRT (AirMaterial): three.js r187 would use
// it alone in a plain render target, find none of its names there, and
// build an empty WGSL output struct.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { float, vec4, fract, sin, varying, positionLocal, cameraProjectionMatrix, cameraViewMatrix, cameraPosition, screenSize, mrt, output, max, clamp, smoothstep, length } from 'three/tsl';

/** A basic material whose MRT node is used only by a pass that has an MRT. */
export class AirMaterial extends THREE.MeshBasicNodeMaterial {

	setup( builder ) {

		const own = this.mrtNode;
		if ( builder.renderer.getMRT() === null ) this.mrtNode = null;
		try { return super.setup( builder ); } finally { this.mrtNode = own; }

	}

}

/** A cheap hash of a float node, 0 to 1. */
export const h1 = ( n ) => fract( sin( n.mul( 127.1 ) ).mul( 43758.5453 ) );

/**
 * `centre` (vec3 node, world), `diameter` (float node, metres) and `alpha`
 * (float node) are read in the vertex stage. Returns { material, uv, alpha },
 * `uv` runs -1 to 1 over the dot, `alpha` already holds the fades. The caller
 * sets `material.colorNode`.
 */
export function spriteMaterial( { centre, diameter, alpha, minPx = 1.6, fade = [ 7, 13 ], floorCover = 0.3, blending = THREE.NormalBlending } ) {

	const clip = cameraProjectionMatrix.mul( cameraViewMatrix.mul( vec4( centre, 1 ) ) );
	const pxPerMetre = cameraProjectionMatrix.element( 1 ).y.mul( screenSize.y ).mul( 0.5 ).div( max( clip.w, 0.05 ) );
	const truePx = diameter.mul( pxPerMetre );
	const px = max( truePx, minPx );
	const corner = positionLocal.xy;
	const offset = corner.mul( px ).div( screenSize ).mul( clip.w );
	const dist = length( centre.sub( cameraPosition ) );
	const cover = clamp( truePx.div( minPx ), floorCover, 1 );
	const strength = varying( alpha.mul( cover ).mul( float( 1 ).sub( smoothstep( fade[ 0 ], fade[ 1 ], dist ) ) ) );

	const material = new AirMaterial( { transparent: true, depthWrite: false, depthTest: true, blending } );
	material.vertexNode = vec4( clip.xy.add( offset ), clip.z, clip.w );
	material.mrtNode = mrt( { output, normal: cameraViewMatrix.mul( vec4( 0, 1, 0, 0 ) ).xyz } );
	return { material, uv: varying( corner ), alpha: strength };

}

/** A quad of -1..1 drawn `count` times. The instance matrix is not used. */
export function spriteMesh( material, count, geometry = new THREE.PlaneGeometry( 2, 2 ) ) {

	const mesh = new THREE.InstancedMesh( geometry, material, count );
	mesh.frustumCulled = false;
	mesh.castShadow = false;
	mesh.receiveShadow = false;
	const m = new THREE.Matrix4();
	for ( let i = 0; i < count; i ++ ) mesh.setMatrixAt( i, m );
	return mesh;

}
