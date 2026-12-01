// Life on the puddles of the muddy lane. A step, a slide or a paintball
// that lands drops a ring source on the ground. The ring spreads, fades
// with age, and its slope is added to the puddle's flat normal. The
// shader shows rings only where the puddle mask is, so no CPU puddle test.
// The wind adds fine, fast ripples that travel along the wind, scaled by
// the wind strength and the gust at that spot. Subtle on purpose.
//
// Fixed pool of RING_POOL rings as uniforms: the oldest is reused.
//
// createPuddleRipples( { bus, wind } ) -> { apply( normal, puddle ), update( dt ), pool }
// Event bus: listens to footstep, slideMoved, paintballImpact. Emits nothing.
// main.js calls update( dt ) once a frame; ground.js calls apply().

import * as THREE from 'three/webgpu';
import { Fn, Loop, cameraViewMatrix, cos, exp, positionWorld, smoothstep, uniformArray, uniform, vec2, vec3, vec4, sin, dot } from 'three/tsl';
import { groundHeight } from './field.js';

export const RING_POOL = 16;
// Kinds of ring: speed m/s, life s. A ring is a travelling crest, k rad/m.
export const RING = {
	step: { speed: 0.55, life: 1.6, strength: 0.7 },
	slide: { speed: 0.6, life: 1.8, strength: 0.9 },
	impact: { speed: 1.1, life: 1.3, strength: 1.6 },
	k: 46, // rad/m, crest spacing about 14 cm
	width: 0.16, // m of crests behind the front
	amp: 0.22, // slope of the crests
	minStrength: 0.02, // under this a ring counts as dead
};
export const WIND_RIPPLE = { k: 38, speed: 2.4, amp: 0.05 }; // rad/m, m/s, slope at full wind
export const MAX_HEIGHT = 0.5; // m above the ground: a hit higher up is on cover
export const SLIDE_STEP = 0.7; // m between rings along a slide segment
export const SLIDE_MAX = 3; // rings per segment

/** Pure ring pool: x, z, birth, strength, speed, life. The oldest slot is reused. */
export function createRingPool( size = RING_POOL ) {

	const rings = Array.from( { length: size }, () => ( { x: 0, z: 0, birth: - 100, strength: 0, speed: 0, life: 1 } ) );
	let next = 0;
	return {
		rings,
		drop( x, z, time, kind ) {

			const r = rings[ next ];
			next = ( next + 1 ) % size;
			r.x = x; r.z = z; r.birth = time; r.strength = kind.strength; r.speed = kind.speed; r.life = kind.life;
			return r;

		},
		/** 1 at birth, 0 at the end of the ring's life. */
		fade( r, time ) { return r.strength > 0 ? Math.max( 0, Math.exp( - ( time - r.birth ) / r.life ) - 0.05 ) : 0; },
		alive( time ) { return rings.filter( ( r ) => this.fade( r, time ) > RING.minStrength ).length; },
	};

}

/** The events that drop rings, as a pure function: ( topic, event, drop ). */
export function ringsForEvent( topic, e, drop ) {

	const near = ( p ) => p && Number.isFinite( p.x ) && Number.isFinite( p.z ) && ( p.y ?? 0 ) - groundHeight( p.x, p.z ) < MAX_HEIGHT;
	if ( topic === 'footstep' ) {

		if ( near( e.point ) ) drop( e.point.x, e.point.z, { ...RING.step, strength: Math.min( 1, 0.4 + ( e.speed ?? 1 ) / 6 ) * RING.step.strength } );

	} else if ( topic === 'slideMoved' ) {

		if ( ! e.from || ! e.to || ! near( e.to ) ) return;
		const len = Math.hypot( e.to.x - e.from.x, e.to.z - e.from.z );
		const n = Math.min( SLIDE_MAX, Math.max( 1, Math.round( len / SLIDE_STEP ) ) );
		for ( let i = 1; i <= n; i ++ ) drop( e.from.x + ( e.to.x - e.from.x ) * i / n, e.from.z + ( e.to.z - e.from.z ) * i / n, RING.slide );

	} else if ( topic === 'paintballImpact' ) {

		if ( near( e.point ) && ( e.normal?.y ?? 1 ) > 0.5 ) drop( e.point.x, e.point.z, RING.impact );

	}

}

export function createPuddleRipples( { bus, wind } ) {

	const pool = createRingPool();
	const ringsA = pool.rings.map( () => new THREE.Vector4( 0, 0, - 100, 0 ) ); // x, z, birth, strength
	const ringsB = pool.rings.map( () => new THREE.Vector4( 1, 1, 0, 0 ) ); // speed, life
	const aU = uniformArray( ringsA, 'vec4' ), bU = uniformArray( ringsB, 'vec4' ), now = uniform( 0 );
	let clock = 0;

	const slope = Fn( () => {

		const sum = vec2( 0 ).toVar();
		Loop( RING_POOL, ( { i } ) => {

			const a = aU.element( i ), b = bU.element( i );
			const d = positionWorld.xz.sub( a.xy ), dist = d.length().max( 0.01 );
			const age = now.sub( a.z ), behind = age.mul( b.x ).sub( dist );
			// The exponent is kept in [ -8, 0 ]: ahead of the front ( behind < 0 ) it would overflow to
			// infinity, and 0 x infinity is NaN, which the anti-aliasing spread as black blocks.
			const shape = smoothstep( 0, 0.04, behind ).mul( exp( behind.div( RING.width ).negate().clamp( - 8, 0 ) ) );
			const wave = cos( behind.mul( RING.k ) ).mul( shape ).mul( exp( age.div( b.y ).negate() ) ).div( dist.mul( 3 ).add( 1 ) );
			sum.addAssign( d.div( dist ).mul( wave ).mul( a.w ) );

		} );
		return sum.mul( RING.amp );

	} )();

	// Wind ripples: two crossing fast waves along the wind, gated by the gust.
	let windSlope = vec2( 0 );
	if ( wind ) {

		const dir = wind.uniforms.dir, xz = positionWorld.xz;
		const along = dot( xz, dir ), across = dot( xz, vec2( dir.y.negate(), dir.x ) );
		const ph1 = along.mul( WIND_RIPPLE.k ).sub( wind.uniforms.time.mul( WIND_RIPPLE.k * WIND_RIPPLE.speed ) );
		const ph2 = along.mul( WIND_RIPPLE.k * 0.7 ).add( across.mul( WIND_RIPPLE.k * 0.45 ) ).sub( wind.uniforms.time.mul( WIND_RIPPLE.k * WIND_RIPPLE.speed * 0.7 ) );
		const amp = wind.uniforms.strength.mul( wind.gust( xz ) ).mul( WIND_RIPPLE.amp );
		windSlope = dir.mul( cos( ph1 ) ).add( vec2( dir.y.negate(), dir.x ).mul( 0.45 ).add( dir.mul( 0.7 ) ).mul( cos( ph2 ) ).mul( 0.6 ) ).mul( amp );

	}

	/** The puddle's normal (view space) with ring and wind slope, only where puddle is. */
	function apply( normal, puddle ) {

		const s = slope.add( windSlope ).mul( puddle );
		// Not transformDirection: it normalizes, and a zero slope (no puddle) would give NaN.
		return normal.add( cameraViewMatrix.mul( vec4( s.x.negate(), 0, s.y.negate(), 0 ) ).xyz ).normalize();

	}

	function drop( x, z, kind ) {

		const r = pool.drop( x, z, clock, kind );
		const i = pool.rings.indexOf( r );
		ringsA[ i ].set( r.x, r.z, r.birth, r.strength );
		ringsB[ i ].set( r.speed, r.life, 0, 0 );

	}

	for ( const topic of [ 'footstep', 'slideMoved', 'paintballImpact' ] ) bus.on( topic, ( e ) => ringsForEvent( topic, e, drop ) );

	function update( dt ) {

		clock += dt;
		now.value = clock;

	}

	return { apply, update, pool };

}
