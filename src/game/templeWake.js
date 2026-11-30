// Rings on the temple's water where a body wades: the pool round the
// fountain and the gallery's basin (infinitex thermes/roomparts.js and
// gallery/world.js build them; their surface is shaded through its normal).
// Each step in the water drops a ring source at the foot. The ring spreads
// at WAVE.speed, its crests fade with age and distance. The slope of all
// live rings is added to the water's own normal, so the reflections wobble
// round the walker.
//
// Fixed pool of SOURCES rings, as uniforms: no allocation per step.
//
// createTempleWake( { bus, materials } ) -> { update( dt ) }
// Event bus: listens to footstep (surface 'water') and slideStarted.
// main.js calls update( dt ) once a frame.

import * as THREE from 'three/webgpu';
import { Fn, Loop, cameraViewMatrix, cos, exp, positionWorld, smoothstep, uniformArray, uniform, vec2, vec3 } from 'three/tsl';

const SOURCES = 12;
const WAVE = { speed: 0.9, k: 14, life: 3.2, amp: 0.16, width: 0.6 }; // m/s, rad/m, s, slope, m behind the front

export function createTempleWake( { bus, materials } ) {

	// x, z, birth time, strength. A dead source has strength 0.
	const rings = Array.from( { length: SOURCES }, () => new THREE.Vector4( 0, 0, - 100, 0 ) );
	const ringsU = uniformArray( rings, 'vec4' ), now = uniform( 0 );
	let next = 0, clock = 0;

	const slope = Fn( () => {

		const sum = vec2( 0 ).toVar();
		Loop( SOURCES, ( { i } ) => {

			const r = ringsU.element( i ), d = positionWorld.xz.sub( r.xy ), dist = d.length().max( 0.02 );
			const age = now.sub( r.z ), front = age.mul( WAVE.speed );
			// Crests inside the front, damped with age and with the distance travelled.
			const behind = front.sub( dist );
			const shape = smoothstep( 0, 0.08, behind ).mul( exp( behind.div( WAVE.width ).negate().max( - 8 ) ) );
			const wave = cos( behind.mul( WAVE.k ) ).mul( shape ).mul( exp( age.div( WAVE.life ).negate() ) ).div( dist.mul( 2 ).add( 1 ) );
			sum.addAssign( d.div( dist ).mul( wave ).mul( r.w ) );

		} );
		return sum.mul( WAVE.amp );

	} )();

	// Added to the water's own normal, turned to view space as theirs is.
	for ( const m of materials ) {

		if ( ! m ) continue;
		const own = m.normalNode ?? vec3( 0, 1, 0 ).transformDirection( cameraViewMatrix );
		m.normalNode = own.add( vec3( slope.x.negate(), 0, slope.y.negate() ).transformDirection( cameraViewMatrix ) ).normalize();
		m.needsUpdate = true;

	}

	function drop( point, strength ) {

		rings[ next ].set( point.x, point.z, clock, strength );
		next = ( next + 1 ) % SOURCES;

	}

	bus.on( 'footstep', ( e ) => { if ( e.surface === 'water' ) drop( e.point, Math.min( 1, 0.4 + ( e.speed ?? 1 ) / 5 ) ); } );
	bus.on( 'slideStarted', ( e ) => { if ( e.surface === 'water' ) drop( e.point, 1 ); } );

	function update( dt ) {

		clock += dt;
		now.value = clock;

	}

	return { update };

}
