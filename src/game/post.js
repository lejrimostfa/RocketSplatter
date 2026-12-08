// What the camera and the mask do to the picture, in one pass after the
// scene. Each term can be switched off in `settings`, so its effect and its
// cost can be checked on its own.
//   lens      a wide action camera (lens.js): barrel distortion, colour
//             fringes and softness toward the edge, depth of field focused
//             where the view points, dark corners past the image circle,
//             natural vignette. `lens` 0..1 goes from wide to fisheye.
//   veil      light too bright for the sensor hazes the glass, more on
//             the side it comes from. Metered with the exposure, no pass.
//   exposure  metered from the frame (64 taps, read back every few frames)
//             and adapted over time, faster toward bright than toward dark
//   flare     a glow and a streak around the sun, only while the sun is on
//             screen and nothing stands in front of it
//   visor     scratches, dust and smudges that light up toward the sun;
//             fog that grows with exertion in still air and clears with
//             moving air; paint that hides what is behind it and bleeds
//             its colour into the glare; the mask's frame at the edges
//             (flat here, or the 3D one of maskFrame.js in the scene)
//   strain    out of breath the eye fails before the camera: a blur that
//             grows toward the edges, and the edges darken and lose colour
//             (tunnel vision). From exertion 0.35, full at 1, slow to come
//             and slower to go (STRAIN). `strain` scales it, 0 is off.
//   sensor    (sensor.js) sharpening and colour at a lower resolution
//             after the lens; a little luminance noise, more in the dark;
//             then highlights that clip, lifted blacks, washed colour
// Not done: motion blur, compression blocks, a LUT, rain on the visor.
// Event bus: none. main.js sets sunUV, sunVis and fog every frame, in scene
// coordinates, and calls focusAt() with the distance the view points at,
// and setExertion() with the local player's exertion.

import * as THREE from 'three/webgpu';
import { createScenePass } from '../render/scenePass.js';
import { sunShafts } from '../render/sunShafts.js';
import { screenUV, uniform, texture, vec2, vec3, vec4, float, mix, smoothstep, dot, max, abs, length, exp, clamp, fract, sin, atan, perspectiveDepthToViewZ } from 'three/tsl';
import { valueNoise } from 'infinitex/src/core/hash.js';
import { LENS_DEFAULT, FOCUS_RANGE, lensPreset, lensColour, unwarp } from './lens.js';
import { sensorDetail, sensorCurveNode, SENSOR } from './sensor.js';

// lens: wide (0) to fisheye (1). distortion follows it unless set by hand.
// dof, veil, sharpen, chroma and sensor are strengths: 0 is off, 1 is the
// calibrated look.
export const POST_DEFAULTS = {
	lens: LENS_DEFAULT, distortion: lensPreset( LENS_DEFAULT ).distortion, fringe: 1, vignette: 0.32, grain: 0.5,
	dof: 1, veil: 1, sharpen: 1, chroma: 1, sensor: 1, saturation: SENSOR.saturation,
	visor: true, flatFrame: true, flare: true, shafts: 1, autoExposure: true, exposureKey: 0.13, strain: 1,
};
// Exhaustion (the user, 2026-12-08: a long run should blur the view and darken its edges).
// from, full: exertion where it starts and where it is whole. rise, fall: per second.
// blur, edgeBlur: disc radius in frame heights, all over and added at the edge. dark, grey: at the edge.
// The blur stays under the depth of field's limit (DOF.max): the lens gather has 12 taps, and a wider disc splits into copies.
const STRAIN = { from: 0.35, full: 1, rise: 0.25, fall: 0.12, blur: 0.0012, edgeBlur: 0.0055, dark: 0.97, grey: 0.5 };
// Disc radius per dioptre out of focus, and its limit, in frame heights.
const DOF = { perDioptre: 0.0032, max: 0.0065 };

export function createPost( { renderer, scene, camera, visorLayer, settings = {} } ) {

	const S = { ...POST_DEFAULTS, ...settings };
	if ( settings.lens !== undefined && settings.distortion === undefined ) S.distortion = lensPreset( S.lens ).distortion;
	const u = {
		exposure: uniform( 1 ), distortion: uniform( S.distortion ), fringe: uniform( S.fringe ), vignette: uniform( S.vignette ), grain: uniform( S.grain ),
		visor: uniform( 1 ), flatFrame: uniform( 1 ), fog: uniform( 0 ), sunUV: uniform( new THREE.Vector2( 0.5, - 1 ) ), sunVis: uniform( 0 ), flare: uniform( 1 ),
		aspect: uniform( 1.6 ), time: uniform( 0 ), shafts: uniform( 1 ), sunAhead: uniform( 0 ), wet: uniform( 1 ), dirt: uniform( 0.55 ),
		// Lens and sensor. sunScreen is sunUV seen through the distortion.
		rim: uniform( 0.9 ), edgeBlur: uniform( 0 ), strain: uniform( 0 ), strainBlur: uniform( new THREE.Vector2() ), smear: uniform( 0 ), dof: uniform( 0 ), dofMax: uniform( 0 ), focus: uniform( 12 ),
		px: uniform( 1 / 900 ), pxUV: uniform( new THREE.Vector2( 1 / 1600, 1 / 900 ) ), near: uniform( camera.near ), far: uniform( camera.far ),
		sunScreen: uniform( new THREE.Vector2( 0.5, - 1 ) ), veil: uniform( 0 ), veilAt: uniform( new THREE.Vector2( 0.5, 0.2 ) ), sharpen: uniform( 0 ), chroma: uniform( 0 ), sensor: uniform( 1 ), saturation: uniform( SENSOR.saturation ),
	};

	const pipeline = new THREE.RenderPipeline( renderer );
	// The scene with its ambient occlusion and anti-aliasing (render/scenePass.js).
	const light = createScenePass( { scene, camera, options: settings.scenePass } );
	const { sceneTex, depthTex } = light;

	// The lens: distortion, fringes, edge softness and depth of field.
	const c = screenUV.sub( 0.5 );
	const lens = lensColour( { sceneTex, depthTex, toViewZ: ( d ) => perspectiveDepthToViewZ( d, u.near, u.far ), uv: screenUV, u } );
	const { uvd, r2 } = lens;
	let col = sensorDetail( { col: lens.col, centre: lens.centre, around: lens.around, sharpness: lens.sharpness, u } );

	// Light that reaches the visor from the sun's side.
	const toSun = screenUV.sub( u.sunScreen ).mul( vec2( u.aspect, 1 ) );
	const glare = exp( dot( toSun, toSun ).mul( - 5 ) ).mul( u.sunVis );
	const flare = exp( dot( toSun, toSun ).mul( - 60 ) ).mul( 0.9 ).add( exp( abs( toSun.y ).mul( - 90 ) ).mul( exp( abs( toSun.x ).mul( - 2.2 ) ) ).mul( 0.16 ) );
	col = col.add( vec3( 1.0, 0.86, 0.66 ).mul( flare ).mul( u.sunVis ).mul( u.flare ).mul( 1.2 ) );
	// Shafts of sunlight through what stands against the sky (render/sunShafts.js).
	const isSky = ( p ) => smoothstep( u.far.mul( 0.9 ), u.far.mul( 0.98 ), perspectiveDepthToViewZ( depthTex.sample( p ).r, u.near, u.far ).negate() );
	col = col.add( sunShafts( { sceneTex, uv: uvd, isSky, sunAt: u.sunUV, amount: u.sunAhead.mul( u.shafts ), aspect: u.aspect } ) );

	// Visor.
	const v = screenUV;
	const q = v.mul( vec2( u.aspect, 1 ) );
	// Fog: from the bottom and the sides inward, in soft patches.
	const edge = max( abs( c.x ).mul( 1.7 ), c.y.mul( 1.5 ).add( 0.35 ) ).add( valueNoise( q.mul( 3.1 ) ).mul( 0.35 ) );
	const fogged = smoothstep( float( 1.25 ).sub( u.fog.mul( 1.5 ) ), float( 1.5 ).sub( u.fog.mul( 1.2 ) ), edge ).mul( u.visor );
	const off = fogged.mul( 0.012 );
	const blur = sceneTex.sample( uvd.add( vec2( off, 0 ) ) ).rgb.add( sceneTex.sample( uvd.sub( vec2( off, 0 ) ) ).rgb )
		.add( sceneTex.sample( uvd.add( vec2( 0, off.mul( u.aspect ) ) ) ).rgb ).add( sceneTex.sample( uvd.sub( vec2( 0, off.mul( u.aspect ) ) ) ).rgb ).mul( 0.25 );
	const lumOf = ( x ) => dot( x, vec3( 0.2126, 0.7152, 0.0722 ) );
	col = mix( col, mix( blur, vec3( lumOf( blur ) ).mul( 0.7 ).add( 0.1 ), 0.55 ), fogged );
	// Scratches (thin arcs around the light), dust specks, a wiped smudge.
	const ang = atan( toSun.y, toSun.x );
	const scratch = smoothstep( 0.86, 1.0, valueNoise( vec2( length( toSun ).mul( 190 ), ang.mul( 3 ) ) ) ).mul( smoothstep( 0.55, 0.7, valueNoise( q.mul( 2.3 ).add( 9.1 ) ) ) );
	const dust = smoothstep( 0.93, 1.0, valueNoise( q.mul( 150 ) ) ).mul( valueNoise( q.mul( 4 ) ) );
	const smudge = smoothstep( 0.5, 0.9, valueNoise( vec2( q.x.mul( 2.2 ).add( q.y.mul( 5 ) ), q.y.mul( 1.1 ) ) ) ).mul( 0.5 );
	col = col.add( vec3( 1.0, 0.92, 0.8 ).mul( glare ).mul( scratch.mul( 1.6 ).add( dust.mul( 1.2 ) ).add( smudge.mul( 0.5 ) ) ).mul( u.dirt ).mul( u.visor ) );
	col = col.add( vec3( lumOf( col ) ).mul( 0.03 ).mul( smudge ).mul( u.dirt ).mul( u.visor ) );
	// Paint on the visor: out of focus, so its edge is soft.
	if ( visorLayer ) {

		const a = texture( visorLayer.state.texture, v ).a;
		const cov = smoothstep( 0.3, 0.62, a.add( valueNoise( q.mul( 26 ) ).sub( 0.5 ).mul( 0.12 ) ) ).mul( u.visor );
		const pigment = texture( visorLayer.color.texture, v ).rgb;
		const lit = lumOf( blur ).mul( 1.3 ).add( 0.25 ).add( glare.mul( 2 ) );
		col = mix( col, pigment.mul( lit ).mul( 0.5 ), cov.mul( 0.96 ) );
		// Thin paint around the blob scatters its colour into the view.
		const haze = smoothstep( 0.02, 0.4, texture( visorLayer.state.texture, v ).bias( 3 ).a ).mul( cov.oneMinus() ).mul( u.visor );
		col = mix( col, col.add( pigment.mul( lit ).mul( 0.25 ) ), haze.mul( 0.6 ) );

	}

	// The mask's frame: brow, sides, and the nose bridge at the bottom.
	const brow = smoothstep( 0.4, 0.52, c.y.negate().add( abs( c.x ).mul( abs( c.x ) ).mul( 0.25 ) ) );
	const sides = smoothstep( 0.455, 0.52, abs( c.x ).add( c.y.mul( c.y ).mul( 0.1 ) ) );
	const nose = smoothstep( 1.0, 0.7, length( vec2( c.x.mul( 3.6 ), c.y.sub( 0.56 ).mul( 5.2 ) ) ) );
	const chin = smoothstep( 0.45, 0.53, c.y );
	// Off while the frame is drawn in 3D in the scene (maskFrame.js sets settings.flatFrame).
	const frame = clamp( brow.add( sides ).add( nose ).add( chin ), 0, 1 ).mul( u.visor ).mul( u.flatFrame );
	col = mix( col, vec3( 0.012, 0.012, 0.014 ), frame );

	// Strain: the edges darken and lose colour, inward as it grows.
	// Measured on the screen, not the scene: 1 at the middle of each edge, 2 in the corners.
	const tunnel = smoothstep( float( 1.0 ).sub( u.strain.mul( 0.85 ) ), 1.45, dot( c, c ).mul( 4 ).add( valueNoise( q.mul( 1.7 ).add( u.time.mul( 0.15 ) ) ).mul( 0.2 ) ) ).mul( u.strain );
	col = mix( col, vec3( lumOf( col ) ), tunnel.mul( STRAIN.grey ) ).mul( float( 1 ).sub( tunnel.mul( STRAIN.dark ) ) );

	// Lens falloff, exposure, then sensor noise scaled by the signal.
	col = col.mul( float( 1 ).sub( u.vignette.mul( r2 ).mul( 1.6 ) ).max( 0 ) ).mul( u.exposure );
	// Veil: a haze over the whole glass, denser toward where the light is.
	const toLight = screenUV.sub( u.veilAt ).mul( vec2( u.aspect, 1 ) );
	col = col.add( vec3( 0.9, 0.95, 1.0 ).mul( u.veil ).mul( exp( dot( toLight, toLight ).mul( - 2.2 ) ).mul( 0.75 ).add( 0.25 ) ).mul( lens.inside ) );
	const n = fract( sin( dot( screenUV.add( fract( u.time ) ), vec2( 12.9898, 78.233 ) ) ).mul( 43758.5453 ) ).sub( 0.5 );
	col = col.add( n.mul( u.grain ).mul( 0.035 ).mul( lumOf( col ).sqrt().add( 0.03 ) ) );
	// The tone curve is applied here, so the sensor's limits can follow it.
	pipeline.outputNode = sensorCurveNode( { col: max( col, vec3( 0 ) ), u, toneMapping: renderer.toneMapping, colorSpace: renderer.outputColorSpace } );
	pipeline.outputColorTransform = false;

	// Meter: the mean log luminance of 64 points, in one pixel. The points
	// cover the lower two thirds of the frame: a camera on a mask is set for
	// the field, and a bright sky must not sink the players into black.
	const meterTarget = new THREE.RenderTarget( 1, 1, { type: THREE.FloatType, depthBuffer: false } );
	const meterMat = new THREE.NodeMaterial();
	let sum = float( 0 );
	for ( let j = 0; j < 8; j ++ ) for ( let i = 0; i < 8; i ++ ) sum = sum.add( lumOf( sceneTex.sample( vec2( ( i + 0.5 ) / 8 * 0.8 + 0.1, ( j + 0.5 ) / 8 * 0.62 + 0.33 ) ).rgb ).max( 1e-4 ).log() );
	// Same pixel: how much light is past what the sensor holds, over the
	// whole frame, and where it is (its position times its amount).
	let over = vec3( 0 );
	for ( let j = 0; j < 4; j ++ ) for ( let i = 0; i < 6; i ++ ) {

		const at = vec2( ( i + 0.5 ) / 6, ( j + 0.5 ) / 4 );
		const w = clamp( lumOf( sceneTex.sample( at ).rgb ).mul( u.exposure ).sub( 0.35 ), 0, 3 );
		over = over.add( vec3( w, at.mul( w ) ) );

	}

	meterMat.fragmentNode = vec4( sum.div( 64 ), over.div( 24 ) );
	const meter = new THREE.QuadMesh( meterMat );
	let strain = 0, exertion = 0;
	let frameNo = 0, reading = false, measured = 0.18, exposure = 1, focusWant = 12, tooBright = 0;
	const brightAt = new THREE.Vector2( 0.5, 0.2 );
	const size = new THREE.Vector2(), spot = { x: 0, y: 0 };

	// Where a point of the scene (uv from camera.project) lands on screen.
	const toScreen = ( x, y, out = { x: 0, y: 0 } ) => unwarp( S.distortion, u.rim.value, camera.aspect, x, y, out );

	function render( dt ) {

		u.aspect.value = camera.aspect;
		u.time.value += dt;
		for ( const k of [ 'distortion', 'vignette', 'grain', 'saturation' ] ) u[ k ].value = S[ k ];
		const L = lensPreset( S.lens );
		u.rim.value = L.rim; u.smear.value = L.smear; u.edgeBlur.value = L.edgeBlur; u.fringe.value = S.fringe * L.fringe;
		u.dof.value = DOF.perDioptre * S.dof; u.dofMax.value = DOF.max * Math.min( 1.5, S.dof );
		// The haze follows the metered light, a little behind it.
		const ease = Math.min( 1, dt * 3 );
		u.veil.value += ( 0.03 * S.veil * Math.min( 1, tooBright * 4 ) - u.veil.value ) * ease;
		toScreen( brightAt.x, brightAt.y, spot );
		u.veilAt.value.x += ( spot.x - u.veilAt.value.x ) * ease; u.veilAt.value.y += ( spot.y - u.veilAt.value.y ) * ease;
		u.sharpen.value = 0.55 * S.sharpen; u.chroma.value = 0.6 * Math.min( 1.6, S.chroma ); u.sensor.value = S.sensor;
		u.near.value = camera.near; u.far.value = camera.far;
		const sw = S.strain * THREE.MathUtils.smoothstep( exertion, STRAIN.from, STRAIN.full );
		strain += Math.max( - STRAIN.fall * dt, Math.min( STRAIN.rise * dt, sw - strain ) );
		u.strain.value = strain; u.strainBlur.value.set( STRAIN.blur * strain, STRAIN.edgeBlur * strain );
		renderer.getDrawingBufferSize( size );
		u.px.value = 1 / Math.max( 2, size.y ); u.pxUV.value.set( 1 / Math.max( 2, size.x ), 1 / Math.max( 2, size.y ) );
		// The focus is pulled in dioptres: fast across the far range, slower up close.
		u.focus.value = 1 / ( 1 / u.focus.value + ( 1 / focusWant - 1 / u.focus.value ) * Math.min( 1, dt * 6 ) );
		toScreen( u.sunUV.value.x, u.sunUV.value.y, spot );
		u.sunScreen.value.set( spot.x, spot.y );
		u.visor.value = S.visor ? 1 : 0;
		u.flatFrame.value = S.flatFrame ? 1 : 0;
		u.flare.value = S.flare ? 1 : 0;
		u.shafts.value = S.shafts;
		pipeline.render();
		if ( S.autoExposure && ++ frameNo % 6 === 0 && ! reading ) {

			const prev = renderer.getRenderTarget();
			renderer.setRenderTarget( meterTarget );
			meter.render( renderer );
			renderer.setRenderTarget( prev );
			reading = true;
			renderer.readRenderTargetPixelsAsync( meterTarget, 0, 0, 1, 1 ).then( ( px ) => {

				if ( ! Number.isFinite( px[ 0 ] ) ) return;
				measured = Math.exp( px[ 0 ] );
				tooBright = px[ 1 ];
				if ( tooBright > 1e-4 ) brightAt.set( px[ 2 ] / tooBright, px[ 3 ] / tooBright );

			} ).finally( () => { reading = false; } );

		}

		// Adapt: the eye of a camera closes fast and opens slowly.
		const want = S.autoExposure ? THREE.MathUtils.clamp( S.exposureKey / measured, 0.6, 3.6 ) : 1;
		exposure += ( want - exposure ) * Math.min( 1, dt * ( want < exposure ? 2.6 : 0.9 ) );
		u.exposure.value = exposure;

	}

	return {
		pipeline, uniforms: u, settings: S, render, toScreen, light,
		// The lens in one number. Returns the preset, for the field of view.
		setLens( lens ) { S.lens = lens; const L = lensPreset( lens ); S.distortion = L.distortion; return L; },
		// Distance in metres the view points at. The lens settles on it.
		// The local player's exertion, 0..1 (sim state). Drives the strain.
		setExertion( e ) { exertion = e; },
		get strain() { return strain; },
		focusAt( d ) { focusWant = Math.min( FOCUS_RANGE[ 1 ], Math.max( FOCUS_RANGE[ 0 ], d ) ); },
		get exposure() { return exposure; }, get measured() { return measured; }, get focus() { return u.focus.value; },
	};

}
