// Dust motes and pollen floating in the air around the player.
// A few thousand dots in a box that follows the camera. Each dot has a fixed
// place in the box. Its place moves with the wind (one drift for all, kept
// on the CPU) and a slow wobble, and the box repeats around the camera, so
// the dots never run out and nothing is moved per dot on the CPU.
// A mote is almost invisible. It lights up when it is between the eye and
// the sun (the air scatters the light forward), and it twinkles as it turns.
// Drawn additive, no depth write. No shadow test: it would cost more than
// the dots are worth.
// Event bus: none. airLife.js calls update( dt, windVelocity ) each frame.

import * as THREE from 'three/webgpu';
import { float, vec3, vec4, uniform, instanceIndex, floor, sin, pow, max, dot, normalize, smoothstep, cameraPosition, mix, length } from 'three/tsl';
import { spriteMaterial, spriteMesh, h1 } from './airSprite.js';
import { wrapAround } from './airMath.js';

export const MOTES = {
	count: 5000,
	box: [ 28, 7, 28 ], // m, wide, high, deep (the height starts at the ground)
	size: [ 0.015, 0.04 ], // m across
	minPx: 1.7, // never smaller on screen
	fade: [ 7, 13 ], // m, full strength to gone
	drift: 0.5, // share of the wind speed the motes follow
	wobble: 0.22, // m, the slow drifting about
	rise: 0.025, // m/s, up
	base: 0.18, // strength away from the sun
	glow: 1.6, // extra strength looking into the sun
	tint: [ 1.0, 0.93, 0.78 ],
};

export function createMotes( { wind, sunDir, params = {} } ) {

	const P = { ...MOTES, ...params }, [ BX, BY, BZ ] = P.box;
	const drift = uniform( new THREE.Vector3() );
	const t = wind.uniforms.time;

	const i = float( instanceIndex );
	const s = vec3( h1( i ), h1( i.add( 17.3 ) ), h1( i.add( 41.7 ) ) );
	const wob = vec3(
		sin( t.mul( s.x.mul( 0.8 ).add( 0.5 ) ).add( s.y.mul( 40 ) ) ),
		sin( t.mul( s.y.mul( 0.9 ).add( 0.5 ) ).add( s.z.mul( 50 ) ) ).mul( 0.6 ),
		sin( t.mul( s.z.mul( 0.7 ).add( 0.5 ) ).add( s.x.mul( 60 ) ) ),
	).mul( P.wobble );
	const q = s.mul( vec3( BX, BY, BZ ) ).add( drift ).add( wob );
	// Repeat the box around the camera in x and z, and from the ground up in y.
	const wrap = ( v, c, size ) => { const r = v.sub( c ).add( size * 0.5 ); return r.sub( floor( r.div( size ) ).mul( size ) ).add( c ).sub( size * 0.5 ); };
	const world = vec3( wrap( q.x, cameraPosition.x, BX ), q.y.sub( floor( q.y.div( BY ) ).mul( BY ) ), wrap( q.z, cameraPosition.z, BZ ) );

	// Strength: forward scattering toward the sun, and a twinkle.
	const mu = max( dot( normalize( world.sub( cameraPosition ) ), sunDir ), 0 );
	const sunUp = smoothstep( - 0.02, 0.25, sunDir.y );
	const twinkle = sin( t.mul( s.x.mul( 3 ).add( 1.5 ) ).add( s.y.mul( 50 ) ) ).mul( 0.5 ).add( 0.5 );
	const alpha = float( P.base ).add( pow( mu, 5 ).mul( P.glow ) ).mul( mix( 0.35, 1, twinkle.mul( twinkle ) ) ).mul( sunUp );

	const { material, uv, alpha: a } = spriteMaterial( { centre: world, diameter: mix( float( P.size[ 0 ] ), float( P.size[ 1 ] ), s.z.mul( s.z ) ), alpha, minPx: P.minPx, fade: P.fade, blending: THREE.AdditiveBlending } );
	const disc = float( 1 ).sub( smoothstep( 0.2, 1, length( uv ) ) );
	material.colorNode = vec4( vec3( ...P.tint ), disc.mul( a ) );

	const mesh = spriteMesh( material, P.count );
	mesh.name = 'airMotes';
	mesh.renderOrder = 3;

	return {
		mesh,
		/** `v` is the wind velocity { x, z } m/s at the player. */
		update( dt, v ) {

			const d = drift.value;
			d.x = wrapAround( d.x + v.x * P.drift * dt, 0, BX );
			d.z = wrapAround( d.z + v.z * P.drift * dt, 0, BZ );
			d.y = wrapAround( d.y + P.rise * dt, 0, BY );

		},
		dispose() { mesh.geometry.dispose(); material.dispose(); mesh.dispose?.(); },
	};

}
