// Gnats and lone flies, drawn as dark dots.
// A swarm is a centre, a radius and up to 40 dots. Each dot darts: it holds,
// then jumps to a new place in the swarm with a quick ease, at its own
// rhythm, and it shakes a little all the time. The wind pushes the whole
// swarm a bit. All of this is in the shader, from the time. Swarm centres
// are found once by placeSwarms (airMath.js), so no CPU work per frame.
// Lone flies come from a small CPU pool (airPools.js): its buffer is
// copied to the GPU each frame (3 dots).
// Both are dark, not glowing, and seen only within about 8 m.
// Event bus: none. airLife.js calls update( dt, windVelocity ) each frame.

import * as THREE from 'three/webgpu';
import { float, vec3, vec4, uniform, attribute, floor, fract, sin, mix, smoothstep, length } from 'three/tsl';
import { spriteMaterial, spriteMesh, h1 } from './airSprite.js';

export const INSECTS = {
	perSwarm: 40, // dots reserved for a swarm, the swarm uses 15 to 40 of them
	size: 0.012, // m
	minPx: 3.2,
	fade: [ 5.5, 8 ], // m
	flyFade: [ 6, 9 ],
	dart: [ 1.2, 3.2 ], // jumps a second, per dot
	lean: 0.45, // m, the most the wind leans a swarm
	dark: [ 0.01, 0.01, 0.008 ],
	opacity: 0.95,
};

const kHash = ( k, seed, a ) => h1( k.mul( 1.37 ).add( seed.mul( a ) ).add( a ) );

export function createInsects( { wind, swarms, flies, params = {} } ) {

	const P = { ...INSECTS, ...params }, per = P.perSwarm, n = swarms.length * per;
	const t = wind.uniforms.time, push = uniform( new THREE.Vector2() );
	const geo = new THREE.PlaneGeometry( 2, 2 );

	// Per dot: its swarm (x, y, z, radius) and itself (seed, active, rate, size).
	const sw = new Float32Array( n * 4 ), dt4 = new Float32Array( n * 4 );
	swarms.forEach( ( s, si ) => {

		for ( let j = 0; j < per; j ++ ) {

			const o = ( si * per + j ) * 4;
			sw[ o ] = s.x; sw[ o + 1 ] = s.y; sw[ o + 2 ] = s.z; sw[ o + 3 ] = s.radius;
			dt4[ o ] = Math.random() * 90 + si * 3.7; // the seed only needs to be unlike
			dt4[ o + 1 ] = j < s.count ? 1 : 0;
			dt4[ o + 2 ] = P.dart[ 0 ] + ( P.dart[ 1 ] - P.dart[ 0 ] ) * Math.random();
			dt4[ o + 3 ] = P.size * ( 0.8 + 0.5 * Math.random() );

		}

	} );
	geo.setAttribute( 'aSwarm', new THREE.InstancedBufferAttribute( sw, 4 ) );
	geo.setAttribute( 'aDot', new THREE.InstancedBufferAttribute( dt4, 4 ) );
	const aS = attribute( 'aSwarm', 'vec4' ), aD = attribute( 'aDot', 'vec4' );
	const seed = aD.x, rate = aD.z;

	const tt = t.mul( rate ).add( seed ), k = floor( tt ), e = smoothstep( 0, 0.4, fract( tt ) );
	const target = ( kk ) => { const w = kk.sub( floor( kk.div( 512 ) ).mul( 512 ) ); return vec3( kHash( w, seed, 3 ), kHash( w, seed, 5 ).mul( 0.8 ).add( 0.1 ), kHash( w, seed, 7 ) ).mul( 2 ).sub( 1 ).mul( vec3( 1, 0.6, 1 ) ); };
	const rel = mix( target( k ), target( k.add( 1 ) ), e ).mul( aS.w ).mul( 0.85 );
	const shake = vec3( sin( t.mul( 23 ).add( seed.mul( 61 ) ) ), sin( t.mul( 29 ).add( seed.mul( 73 ) ) ), sin( t.mul( 31 ).add( seed.mul( 83 ) ) ) ).mul( 0.025 );
	const lean = vec3( push.x, 0, push.y );
	const centre = vec3( aS.x, aS.y, aS.z ).add( lean ).add( rel ).add( shake );

	const gnat = spriteMaterial( { centre, diameter: aD.w, alpha: aD.y.mul( P.opacity ), minPx: P.minPx, fade: P.fade, floorCover: 0.75 } );
	gnat.material.colorNode = vec4( vec3( ...P.dark ), float( 1 ).sub( smoothstep( 0.75, 1, length( gnat.uv ) ) ).mul( gnat.alpha ) );
	const gnats = spriteMesh( gnat.material, n, geo );
	gnats.name = 'airGnats';
	gnats.renderOrder = 4;

	// Lone flies: one dynamic attribute, x y z and alpha.
	const fgeo = new THREE.PlaneGeometry( 2, 2 );
	const fattr = new THREE.InstancedBufferAttribute( new Float32Array( flies.data.length ), 4 );
	fattr.setUsage( THREE.DynamicDrawUsage );
	fgeo.setAttribute( 'aFly', fattr );
	const aF = attribute( 'aFly', 'vec4' );
	const fly = spriteMaterial( { centre: aF.xyz, diameter: float( P.size * 1.5 ), alpha: aF.w.mul( P.opacity ), minPx: P.minPx + 0.4, fade: P.flyFade, floorCover: 0.8 } );
	fly.material.colorNode = vec4( vec3( ...P.dark ), float( 1 ).sub( smoothstep( 0.75, 1, length( fly.uv ) ) ).mul( fly.alpha ) );
	const flyMesh = spriteMesh( fly.material, flies.count, fgeo );
	flyMesh.name = 'airFlies';
	flyMesh.renderOrder = 4;

	return {
		meshes: [ gnats, flyMesh ],
		/** `v` is the wind velocity { x, z } at the player. */
		update( v ) {

			// A swarm leans with the wind, never far: a short push, in metres.
			const s = Math.min( 1, Math.hypot( v.x, v.z ) / 3 ) * P.lean;
			const l = Math.hypot( v.x, v.z ) || 1;
			push.value.set( v.x / l * s, v.z / l * s );
			fattr.array.set( flies.data );
			fattr.needsUpdate = true;

		},
		dispose() { geo.dispose(); fgeo.dispose(); gnat.material.dispose(); fly.material.dispose(); },
	};

}
