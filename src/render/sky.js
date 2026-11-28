// Daylight: an analytic sky as a TSL node, the same sky as environment
// light (PMREM), and one sun with a shadow map.
// The sky is a plain gradient with a sun glow, not a scattering model: it
// only has to light the scene like an ordinary day and stay cheap.
// usePhoto() swaps it for a photographed sky (photoSky.js): the picture
// and its light replace the gradient, the sun takes the height it has in
// the picture, and the picture turns so the two suns agree.
// Event bus: none. set() and usePhoto() are called by the page.

import * as THREE from 'three/webgpu';
import { Fn, uniform, vec3, float, mix, max, pow, smoothstep, positionWorldDirection, dot, exp } from 'three/tsl';

export function createDaylight( { renderer, scene, shadowSize = 2048, shadowRange = 9 } ) {

	const u = {
		sunDir: uniform( new THREE.Vector3( 0.4, 0.8, 0.3 ).normalize() ),
		overcast: uniform( 0 ),
		night: uniform( 0 ),
	};

	const sky = Fn( ( [ dir ] ) => {

		const d = dir.normalize();
		const up = max( d.y, 0 );
		const sunUp = smoothstep( - 0.1, 0.35, u.sunDir.y );
		// Clear sky: deep blue overhead, pale at the horizon, warm when the sun is low.
		const zenith = mix( vec3( 0.10, 0.16, 0.34 ), vec3( 0.16, 0.34, 0.78 ), sunUp );
		const horizon = mix( vec3( 0.95, 0.52, 0.28 ), vec3( 0.66, 0.78, 0.92 ), sunUp );
		let c = mix( horizon, zenith, pow( up, 0.45 ) );
		// Glow around the sun, then the disc.
		const mu = max( dot( d, u.sunDir ), 0 );
		c = c.add( vec3( 1.0, 0.82, 0.6 ).mul( pow( mu, 24 ).mul( 0.6 ).add( pow( mu, 900 ).mul( 28 ) ) ).mul( sunUp.mul( 0.8 ).add( 0.2 ) ) );
		// Overcast: a bright flat grey lid, a little darker overhead.
		const grey = mix( vec3( 0.78, 0.8, 0.82 ), vec3( 0.52, 0.55, 0.6 ), pow( up, 0.6 ) ).mul( sunUp.mul( 0.7 ).add( 0.3 ) );
		c = mix( c, grey, u.overcast );
		// Ground below the horizon: dull earth, so the bounce light is not blue.
		const ground = vec3( 0.16, 0.14, 0.11 ).mul( sunUp.mul( 0.8 ).add( 0.2 ) );
		c = mix( ground, c, smoothstep( - 0.06, 0.02, d.y ) );
		return c.mul( mix( float( 1 ), float( 0.015 ), u.night ) );

	} );

	scene.background = null;
	scene.backgroundNode = sky( positionWorldDirection );

	const skyScene = new THREE.Scene();
	skyScene.backgroundNode = sky( positionWorldDirection );
	const pmrem = new THREE.PMREMGenerator( renderer );
	let envTarget = null;

	const sun = new THREE.DirectionalLight( 0xfff1dc, 3.2 );
	sun.castShadow = true;
	sun.shadow.mapSize.set( shadowSize, shadowSize );
	const sc = sun.shadow.camera;
	sc.left = - shadowRange; sc.right = shadowRange; sc.top = shadowRange; sc.bottom = - shadowRange;
	sc.near = 1; sc.far = 80;
	sun.shadow.bias = - 0.0004;
	sun.shadow.normalBias = 0.02;
	scene.add( sun, sun.target );

	const state = { elevation: 48, azimuth: 35, overcast: 0, night: 0, focus: new THREE.Vector3() };
	let photo = null;

	function refreshEnvironment() {

		const next = pmrem.fromScene( skyScene );
		scene.environment = next.texture;
		envTarget?.dispose();
		envTarget = next;

	}

	function apply() {

		// A photographed sky fixes the height of the sun. Its azimuth stays free.
		if ( photo ) { state.elevation = photo.meta.sunElevation; state.overcast = 0; state.night = 0; photo.setAzimuth( state.azimuth ); }
		const el = THREE.MathUtils.degToRad( state.elevation ), az = THREE.MathUtils.degToRad( state.azimuth );
		const dir = new THREE.Vector3( Math.cos( el ) * Math.sin( az ), Math.sin( el ), Math.cos( el ) * Math.cos( az ) );
		u.sunDir.value.copy( dir );
		u.overcast.value = state.overcast;
		u.night.value = state.night;
		sun.position.copy( state.focus ).addScaledVector( dir, 40 );
		sun.target.position.copy( state.focus );
		const low = THREE.MathUtils.smoothstep( state.elevation, - 2, 25 );
		sun.intensity = 3.4 * low * ( 1 - 0.93 * state.overcast ) * ( 1 - state.night );
		sun.color.setRGB( 1, 0.86 + 0.1 * low, 0.66 + 0.26 * low );
		scene.environmentIntensity = ( 0.55 + 0.5 * state.overcast ) * ( 0.25 + 0.75 * low );
		refreshEnvironment();

	}

	apply();

	return {
		sun, state, uniforms: u, sky,
		get photo() { return photo; },
		set( partial ) { Object.assign( state, partial ); apply(); },
		// p: from loadPhotoSky(). null goes back to the analytic sky.
		usePhoto( p ) {

			photo = p;
			scene.backgroundNode = p ? p.skyNode( positionWorldDirection ) : sky( positionWorldDirection );
			skyScene.backgroundNode = p ? p.envNode( positionWorldDirection ) : sky( positionWorldDirection );
			apply();

		},
		// Keeps the shadow box centred on the action without redoing the sky.
		follow( point ) {

			state.focus.copy( point );
			sun.position.copy( point ).addScaledVector( u.sunDir.value, 40 );
			sun.target.position.copy( point );

		},
	};

}
