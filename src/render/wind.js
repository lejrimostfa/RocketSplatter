// The wind: one field every living thing reads, so the grass, the trees,
// the water, the dust and the insects all move with the same gust.
//   direction  turns slowly, a few degrees a minute
//   strength   breathes: calm spells and stronger minutes
//   gust       a band of stronger air that travels downwind across the
//              ground, about 9 m long. Where it passes, everything bends.
// The same formula runs on the GPU (TSL, `gust( xz )`) and on the CPU
// (`gustAt( x, z )`), so a dust puff and the grass under it agree.
// Event bus: none. main.js calls update( dt ) once a frame and hands the
// wind to every module that moves with it.

import * as THREE from 'three/webgpu';
import { Fn, uniform, float, vec2, sin, dot } from 'three/tsl';

export const WIND = {
	heading: 0.4, // rad, where the wind blows to, about the vertical (0: +x)
	wander: 0.25, // rad, how far the heading drifts either way
	strength: 0.7, // 0 still, 1 a fresh breeze
	breathe: 0.35, // share of the strength that comes and goes
	band: 0.7, // rad/m: the gust bands are 2 PI / band apart, about 9 m
	travel: 3.2, // m/s, how fast a gust crosses the ground
};

/** The wind field. `time` is the game clock in seconds. */
export function createWind( { params = {} } = {} ) {

	const P = { ...WIND, ...params };
	const u = {
		time: uniform( 0 ),
		dir: uniform( new THREE.Vector2( Math.cos( P.heading ), Math.sin( P.heading ) ) ),
		strength: uniform( P.strength ),
	};
	let t = 0;

	// Two crossing waves along the wind, one long and one short: the
	// gusts are irregular but never random from one frame to the next.
	const gustCpu = ( x, z, time, dx, dz ) => {

		const along = x * dx + z * dz, across = - x * dz + z * dx;
		const a = Math.sin( along * P.band - time * P.travel * P.band );
		const b = Math.sin( along * P.band * 2.3 + across * 0.31 - time * P.travel * P.band * 2.3 + 1.7 );
		return Math.max( 0, Math.min( 1, 0.5 + 0.35 * a + 0.15 * b ) );

	};

	/** TSL: the gust at a world xz, 0 to 1 (before strength). */
	const gust = Fn( ( [ xz ] ) => {

		const d = u.dir, along = dot( xz, d ), across = dot( xz, vec2( d.y.negate(), d.x ) );
		const a = sin( along.mul( P.band ).sub( u.time.mul( P.travel * P.band ) ) );
		const b = sin( along.mul( P.band * 2.3 ).add( across.mul( 0.31 ) ).sub( u.time.mul( P.travel * P.band * 2.3 ) ).add( 1.7 ) );
		return float( 0.5 ).add( a.mul( 0.35 ) ).add( b.mul( 0.15 ) ).clamp( 0, 1 );

	} );

	return {
		params: P,
		uniforms: u,
		gust,
		/** CPU: the gust at x, z now, 0 to 1 (before strength). */
		gustAt( x, z ) { return gustCpu( x, z, t, u.dir.value.x, u.dir.value.y ); },
		/** CPU: the air's velocity at x, z now, m/s: { x, z }. */
		velocityAt( x, z, out = { x: 0, z: 0 } ) {

			const s = u.strength.value * ( 0.35 + 0.65 * this.gustAt( x, z ) ) * 2.2;
			out.x = u.dir.value.x * s; out.z = u.dir.value.y * s;
			return out;

		},
		get time() { return t; },
		update( dt ) {

			t += dt;
			u.time.value = t;
			const h = P.heading + P.wander * Math.sin( t * 0.013 ) * Math.cos( t * 0.0071 + 1 );
			u.dir.value.set( Math.cos( h ), Math.sin( h ) );
			const breath = 0.5 + 0.5 * Math.sin( t * 0.09 ) * Math.sin( t * 0.037 + 2 );
			u.strength.value = P.strength * ( 1 - P.breathe + P.breathe * 2 * breath );

		},
	};

}
