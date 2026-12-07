// The scene pass, and what the screen adds back to it before the lens:
//   ao   ground truth ambient occlusion (GTAO). Corners, the foot of a
//        wall and the space under a car lose the sky's light, so objects
//        sit on the ground instead of floating on it.
//   aa   temporal reprojection anti-aliasing (TRAA). The camera jitters
//        a little each frame and the frames are blended along the motion,
//        so thin grass, nets and edges stop shimmering. It also cleans the
//        noise of the occlusion, which then takes fewer samples.
//   blur motion blur, as a camera shutter open for `shutter` of a frame:
//        what moves across the view smears along its motion. The hands
//        and the marker move with the camera, so they stay sharp.
// One pass writes colour, view normals and motion (MRT). The occlusion
// darkens the colour, then the anti-aliasing resolves it into a texture
// the lens samples at any point (sceneTex).
// URL flags, to compare looks and costs: ?noao, ?notaa, ?noblur.
// Event bus: none. post.js builds it; the settings panel drives the
// occlusion strength and the shutter through `uniforms.ao` and `uniforms.shutter`.

import { pass, mrt, output, normalView, velocity, uniform, mix, vec2, vec4, int, convertToTexture, isBackgroundDepth } from 'three/tsl';
import { motionBlur } from 'three/addons/tsl/display/MotionBlur.js';
import { ao as gtao } from 'three/addons/tsl/display/GTAONode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { blendByMaterial } from './colourOnly.js';

export const SCENE_PASS_DEFAULTS = {
	ao: true, aa: true, blur: true,
	shutter: 0.5, // of a frame: 1/120 s at 60 fps
	blurSamples: 8,
	aoStrength: 1, // 0 is off, 1 is the full occlusion
	aoRadius: 0.8, // metres a surface looks around for what hides the sky
	aoScale: 0.5, // the occlusion is worked out at half resolution
};

export function createScenePass( { scene, camera, options = {} } ) {

	const params = new URLSearchParams( globalThis.location?.search ?? '' );
	const O = { ...SCENE_PASS_DEFAULTS, ...options };
	if ( params.has( 'noao' ) ) O.ao = false;
	if ( params.has( 'notaa' ) ) O.aa = false;
	if ( params.has( 'noblur' ) ) O.blur = false;

	// TRAA needs a pass without MSAA.
	const scenePass = pass( scene, camera, O.aa ? { samples: 0 } : {} );
	const targets = { output };
	if ( O.ao ) targets.normal = normalView;
	if ( O.aa || O.blur ) targets.velocity = velocity;
	// A transparent material may keep the normal and motion under it (render/colourOnly.js).
	scenePass.setMRT( blendByMaterial( mrt( targets ) ) );

	const depthTex = scenePass.getTextureNode( 'depth' );
	// The sky draws no motion into the velocity target: its pixels kept the
	// motion of whatever was there before (the marker rising to the sight),
	// and the blur smeared that ghost over the sky. Motion is zero there.
	// Made a texture once, for the anti-aliasing (it loads texels) and the blur.
	const motionTex = ( O.aa || O.blur ) ? convertToTexture( vec4( isBackgroundDepth( depthTex.r ).select( vec2( 0 ), scenePass.getTextureNode( 'velocity' ).xy ), 0, 1 ) ) : null;
	const uniforms = { ao: uniform( O.ao ? O.aoStrength : 0 ), shutter: uniform( O.blur ? O.shutter : 0 ) };
	let colour = scenePass.getTextureNode( 'output' ), aoNode = null, aaNode = null;

	if ( O.ao ) {

		aoNode = gtao( depthTex, scenePass.getTextureNode( 'normal' ), camera );
		aoNode.resolutionScale = O.aoScale;
		aoNode.radius.value = O.aoRadius;
		// With TRAA the noise of few samples resolves over frames.
		if ( O.aa ) { aoNode.useTemporalFiltering = true; aoNode.samples.value = 8; }
		const occlusion = mix( 1, aoNode.getTextureNode().r, uniforms.ao );
		colour = vec4( colour.rgb.mul( occlusion ), colour.a );

	}

	let sceneTex;
	if ( O.aa ) { aaNode = traa( colour, depthTex, motionTex, camera ); sceneTex = aaNode.getTextureNode(); }
	else sceneTex = O.ao ? convertToTexture( colour ) : colour;
	// Velocity is in NDC (-1..1), the blur steps in uv (0..1): half of it.
	if ( O.blur ) sceneTex = convertToTexture( motionBlur( sceneTex, motionTex.xy.mul( uniforms.shutter.mul( 0.5 ) ), int( O.blurSamples ) ) );

	return { scenePass, sceneTex, depthTex, aoNode, aaNode, uniforms, options: O };

}
