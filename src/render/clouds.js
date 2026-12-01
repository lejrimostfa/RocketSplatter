// Clouds that move: their shadows sweep over the ground, and the clouds
// of the photographed sky drift.
//   shadows  the sun's light is cut where a cloud stands between it and
//            the lit point. Clouds are a noise field on a plane `height`
//            metres up, drifting downwind at `speed`. Each lit point looks
//            up toward the sun to that plane. A cloud shadow is about 60
//            to 150 m across, so one crosses the field now and then.
//   sky      the photo sky (photoSky.js) slides a little with the same
//            drift. It is a flow: two copies of the sky, each shifted a
//            little more over a cycle, cross-faded, so the shift never
//            grows. The sun and the horizon do not move.
// Event bus: none. main.js calls update( dt ) once a frame.

import * as THREE from 'three/webgpu';
import { Fn, uniform, float, vec2, positionWorld, smoothstep, mix } from 'three/tsl';
import { valueNoise } from 'infinitex/src/core/hash.js';

export const CLOUDS = {
	height: 900, // m, the cloud plane
	scale: 1 / 110, // noise cells per metre on that plane
	cover: 0.38, // share of the sky with a cloud in it
	edge: 0.12, // softness of a cloud's border, in noise units
	shade: 0.72, // share of the sun a cloud takes away
	speed: 9, // m/s, the drift on the cloud plane
	skyDrift: 0.035, // rad, the largest shift of the sky picture in a flow cycle
	skyCycle: 45, // s, one flow cycle
};

/**
 * @param {object} o
 * @param {object} o.daylight  render/sky.js
 * @param {object} o.wind      render/wind.js: the clouds drift with its heading
 */
export function createClouds( { daylight, wind, params = {} } ) {

	const P = { ...CLOUDS, ...params };
	const sun = daylight.sun, sunDir = daylight.uniforms.sunDir;
	const u = { sun: uniform( sun.color.clone().multiplyScalar( sun.intensity ) ), offset: uniform( new THREE.Vector2() ), on: uniform( 1 ) };

	/** 0 under clear sky, 1 under the thick of a cloud, at a world point. */
	const cloudAt = Fn( ( [ p ] ) => {

		// Up toward the sun, to the cloud plane.
		const up = float( P.height ).sub( p.y ).div( sunDir.y.max( 0.08 ) );
		const q = p.xz.add( sunDir.xz.mul( up ) ).add( u.offset ).mul( P.scale );
		const n = valueNoise( q ).mul( 0.65 ).add( valueNoise( q.mul( 2.7 ).add( vec2( 5.2, 1.3 ) ) ).mul( 0.35 ) );
		return smoothstep( float( 1 - P.cover - P.edge ), float( 1 - P.cover + P.edge ), n );

	} );

	// The sun's colour, cut by the cloud over the lit point (every lit
	// material reads it: three.js AnalyticLightNode takes light.colorNode).
	sun.colorNode = u.sun.mul( mix( float( 1 ), float( 1 - P.shade ), cloudAt( positionWorld ).mul( u.on ) ) );

	const photo = () => daylight.photo;
	return {
		params: P,
		uniforms: u,
		cloudAt,
		update( dt ) {

			// The light's own colour times its intensity: what three.js would use.
			u.sun.value.copy( sun.color ).multiplyScalar( sun.intensity );
			const d = wind.uniforms.dir.value;
			u.offset.value.x -= d.x * P.speed * dt; u.offset.value.y -= d.y * P.speed * dt;
			photo()?.setDrift?.( wind.time, P.skyDrift, P.skyCycle, Math.atan2( d.y, d.x ), sunDir.value );

		},
	};

}
