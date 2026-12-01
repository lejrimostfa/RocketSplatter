// A tiny camera-facing dot, drawn by the GPU from a world position node.
// Used by the motes, the gnats and the flies (airMotes.js, insects.js).
// The dot never gets smaller than `minPx` pixels on screen. Under that the
// temporal anti-aliasing would lose it. So it keeps its size and loses
// strength instead (`coverage`), and it fades with the distance.
// Under a dot or a wisp, the normal and velocity targets of the scene pass
// keep what was there: their blending takes nothing from the dot (zero for
// the source, one for what is there). Writing any normal of its own, the
// whole quad stamped that normal over the ground and the occlusion drew
// dark boxes (zero gave NaN, black). That MRT node only applies in a pass
// that has an MRT (AirMaterial): three.js r187 would use it alone in a
// plain render target and build an empty WGSL output struct.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { float, vec4, fract, sin, varying, positionLocal, cameraProjectionMatrix, cameraViewMatrix, cameraPosition, screenSize, mrt, max, clamp, smoothstep, length } from 'three/tsl';

/** A basic material whose MRT node is used only by a pass that has an MRT. */
// A target blended this way keeps its content: the dot leaves no trace in it.
const KEEP = new THREE.BlendMode( THREE.CustomBlending );
KEEP.blendSrc = KEEP.blendSrcAlpha = THREE.ZeroFactor;
KEEP.blendDst = KEEP.blendDstAlpha = THREE.OneFactor;
/** An MRT that changes only the colour: merged into the scene pass's own. */
export const colourOnly = () => mrt( {} ).setBlendMode( 'normal', KEEP ).setBlendMode( 'velocity', KEEP );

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
	material.mrtNode = colourOnly();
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
