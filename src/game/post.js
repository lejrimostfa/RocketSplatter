// What the camera and the mask do to the picture, in one pass after the
// scene. Each term can be switched off in `settings`, so its effect and its
// cost can be checked on its own.
//   lens      a restrained wide angle: slight barrel distortion, colour
//             fringes only toward the corners, natural vignette
//   exposure  metered from the frame (64 taps, read back every few frames)
//             and adapted over time, faster toward bright than toward dark
//   flare     a glow and a streak around the sun, only while the sun is on
//             screen and nothing stands in front of it
//   visor     scratches, dust and smudges that light up toward the sun;
//             fog that grows with exertion in still air and clears with
//             moving air; paint that hides what is behind it and bleeds
//             its colour into the glare; the mask's frame at the edges
//   sensor    a little luminance noise, more in the dark
// Not done: motion blur, compression artifacts, a LUT (the grade is the
// AgX curve alone), rain on the visor.
// Event bus: none. main.js sets the uniforms every frame.

import * as THREE from 'three/webgpu';
import { pass, screenUV, uniform, texture, vec2, vec3, vec4, float, mix, smoothstep, dot, max, abs, length, exp, clamp, fract, sin, atan } from 'three/tsl';
import { valueNoise } from 'infinitex/src/core/hash.js';

export const POST_DEFAULTS = { distortion: 0.11, fringe: 0.6, vignette: 0.32, grain: 0.5, visor: true, flare: true, autoExposure: true, exposureKey: 0.13 };

export function createPost( { renderer, scene, camera, visorLayer, settings = {} } ) {

	const S = { ...POST_DEFAULTS, ...settings };
	const u = {
		exposure: uniform( 1 ), distortion: uniform( S.distortion ), fringe: uniform( S.fringe ), vignette: uniform( S.vignette ), grain: uniform( S.grain ),
		visor: uniform( 1 ), fog: uniform( 0 ), sunUV: uniform( new THREE.Vector2( 0.5, - 1 ) ), sunVis: uniform( 0 ), flare: uniform( 1 ),
		aspect: uniform( 1.6 ), time: uniform( 0 ), wet: uniform( 1 ), dirt: uniform( 0.55 ),
	};

	const pipeline = new THREE.RenderPipeline( renderer );
	const scenePass = pass( scene, camera );
	const sceneTex = scenePass.getTextureNode( 'output' );

	// Barrel distortion about the centre, scaled so the corners stay inside.
	const c = screenUV.sub( 0.5 );
	const r2 = dot( c.mul( vec2( u.aspect, 1 ) ), c.mul( vec2( u.aspect, 1 ) ) );
	const warp = ( k ) => c.mul( float( 1 ).add( k.mul( r2 ) ) ).div( float( 1 ).add( k.mul( 0.9 ) ) ).add( 0.5 );
	const uvd = warp( u.distortion );
	const split = u.fringe.mul( 0.006 );
	let col = vec3( sceneTex.sample( warp( u.distortion.add( split ) ) ).r, sceneTex.sample( uvd ).g, sceneTex.sample( warp( u.distortion.sub( split ) ) ).b );

	// Light that reaches the visor from the sun's side.
	const toSun = screenUV.sub( u.sunUV ).mul( vec2( u.aspect, 1 ) );
	const glare = exp( dot( toSun, toSun ).mul( - 5 ) ).mul( u.sunVis );
	const flare = exp( dot( toSun, toSun ).mul( - 60 ) ).mul( 0.9 ).add( exp( abs( toSun.y ).mul( - 90 ) ).mul( exp( abs( toSun.x ).mul( - 2.2 ) ) ).mul( 0.16 ) );
	col = col.add( vec3( 1.0, 0.86, 0.66 ).mul( flare ).mul( u.sunVis ).mul( u.flare ).mul( 1.2 ) );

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
	const frame = clamp( brow.add( sides ).add( nose ).add( chin ), 0, 1 ).mul( u.visor );
	col = mix( col, vec3( 0.012, 0.012, 0.014 ), frame );

	// Lens falloff, exposure, then sensor noise scaled by the signal.
	col = col.mul( float( 1 ).sub( u.vignette.mul( r2 ).mul( 1.6 ) ) ).mul( u.exposure );
	const n = fract( sin( dot( screenUV.add( fract( u.time ) ), vec2( 12.9898, 78.233 ) ) ).mul( 43758.5453 ) ).sub( 0.5 );
	col = col.add( n.mul( u.grain ).mul( 0.035 ).mul( lumOf( col ).sqrt().add( 0.03 ) ) );
	pipeline.outputNode = vec4( max( col, vec3( 0 ) ), 1 );

	// Meter: the mean log luminance of 64 points, in one pixel. The points
	// cover the lower two thirds of the frame: a camera on a mask is set for
	// the field, and a bright sky must not sink the players into black.
	const meterTarget = new THREE.RenderTarget( 1, 1, { type: THREE.FloatType, depthBuffer: false } );
	const meterMat = new THREE.NodeMaterial();
	let sum = float( 0 );
	for ( let j = 0; j < 8; j ++ ) for ( let i = 0; i < 8; i ++ ) sum = sum.add( lumOf( sceneTex.sample( vec2( ( i + 0.5 ) / 8 * 0.8 + 0.1, ( j + 0.5 ) / 8 * 0.62 + 0.33 ) ).rgb ).max( 1e-4 ).log() );
	meterMat.fragmentNode = vec4( sum.div( 64 ), 0, 0, 1 );
	const meter = new THREE.QuadMesh( meterMat );
	let frameNo = 0, reading = false, measured = 0.18, exposure = 1;

	function render( dt ) {

		u.aspect.value = camera.aspect;
		u.time.value += dt;
		for ( const k of [ 'distortion', 'fringe', 'vignette', 'grain' ] ) u[ k ].value = S[ k ];
		u.visor.value = S.visor ? 1 : 0;
		u.flare.value = S.flare ? 1 : 0;
		pipeline.render();
		if ( S.autoExposure && ++ frameNo % 6 === 0 && ! reading ) {

			const prev = renderer.getRenderTarget();
			renderer.setRenderTarget( meterTarget );
			meter.render( renderer );
			renderer.setRenderTarget( prev );
			reading = true;
			renderer.readRenderTargetPixelsAsync( meterTarget, 0, 0, 1, 1 ).then( ( px ) => { if ( Number.isFinite( px[ 0 ] ) ) measured = Math.exp( px[ 0 ] ); } ).finally( () => { reading = false; } );

		}

		// Adapt: the eye of a camera closes fast and opens slowly.
		const want = S.autoExposure ? THREE.MathUtils.clamp( S.exposureKey / measured, 0.6, 2.2 ) : 1;
		exposure += ( want - exposure ) * Math.min( 1, dt * ( want < exposure ? 2.6 : 0.9 ) );
		u.exposure.value = exposure;

	}

	return { pipeline, uniforms: u, settings: S, render, get exposure() { return exposure; }, get measured() { return measured; } };

}
