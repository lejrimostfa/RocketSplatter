// How bodies move: the damped spring, the feet that step when the hips turn,
// the hips of a bot that trail its aim, and the eye of a body seen from
// outside, which eases where the player's own follows the mover.

import { describe, it, expect } from 'vitest';
import { damp } from '../../src/game/mannequinIK.js';
import { createFootPlanter, FEET } from '../../src/game/mannequinFeet.js';
import { trailHips, BODY_TURN } from '../../src/game/aimModel.js';
import { createMannequin } from '../../src/game/mannequin.js';
import * as THREE from 'three';
import { setup, input, run } from '../sim/movementWorld.js';

const DT = 1 / 60;
const standing = ( o = {} ) => ( { mode: 'ground', posture: 'stand', pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, speed: 0, yaw: 0, eyeHeight: 1.68, stride: 0, lean: 0, ...o } );

describe( 'damp', () => {

	it( 'starts slowly, never overshoots and settles in about three times its time', () => {

		const s = { x: 0, v: 0 };
		let max = 0, first = 0, at90 = 0;
		for ( let i = 0; i < 120; i ++ ) {

			const was = s.x;
			damp( s, 1, 0.1, DT );
			if ( i === 0 ) first = s.x;
			expect( s.x ).toBeGreaterThanOrEqual( was - 1e-9 );
			max = Math.max( max, s.x );
			if ( ! at90 && s.x > 0.9 ) at90 = ( i + 1 ) * DT;

		}

		expect( first ).toBeLessThan( 0.06 ); // an exponential filter of the same speed would be at 0.15
		expect( max ).toBeLessThanOrEqual( 1 + 1e-6 );
		expect( at90 ).toBeGreaterThan( 0.12 );
		expect( at90 ).toBeLessThan( 0.3 );
		expect( Math.abs( s.x - 1 ) ).toBeLessThan( 1e-3 );

	} );

} );

describe( 'feet that stay where they stand', () => {

	const home = { L: [ - 0.11, 0 ], R: [ 0.11, 0 ] };
	const o = ( yaw, x = 0 ) => ( { pos: { x, z: 0 }, yaw, scale: 1, home, hold: true } );

	it( 'keeps both feet on the ground through a small turn', () => {

		const f = createFootPlanter();
		f.update( DT, o( 0 ) );
		let lift = 0;
		for ( let i = 1; i <= 30; i ++ ) { const r = f.update( DT, o( 0.15 * i / 30 ) ); lift = Math.max( lift, r.L.y, r.R.y ); }
		expect( lift ).toBe( 0 );
		// The feet did not turn with the hips.
		expect( f.out.L.yaw ).toBeCloseTo( - 0.15, 5 );
		expect( f.out.R.yaw ).toBeCloseTo( - 0.15, 5 );

	} );

	it( 'steps round a half turn, one foot at a time, and ends under the hips', () => {

		const f = createFootPlanter();
		f.update( DT, o( 0 ) );
		let steps = 0, both = 0, was = 0, worst = 0;
		for ( let i = 1; i <= 150; i ++ ) {

			const yaw = Math.min( Math.PI, 4.19 * i * DT ), r = f.update( DT, o( yaw ) );
			const inAir = ( r.L.y > 0 ? 1 : 0 ) + ( r.R.y > 0 ? 1 : 0 );
			if ( inAir === 2 ) both ++;
			if ( inAir && ! was ) steps ++;
			was = inAir;
			worst = Math.max( worst, Math.abs( r.L.yaw ), Math.abs( r.R.yaw ) );
			expect( Math.max( r.L.y, r.R.y ) ).toBeLessThanOrEqual( FEET.lift + 1e-9 );

		}

		expect( both ).toBe( 0 );
		expect( steps ).toBeGreaterThanOrEqual( 3 );
		expect( steps ).toBeLessThanOrEqual( 10 );
		expect( worst ).toBeLessThan( 1.5 ); // no foot is ever left a quarter turn behind
		for ( const k of [ 'L', 'R' ] ) {

			expect( Math.abs( f.out[ k ].yaw ) ).toBeLessThan( FEET.turned );
			expect( Math.hypot( f.out[ k ].x, f.out[ k ].z ) ).toBeLessThan( FEET.far );

		}

	} );

	it( 'steps after a body that shifts sideways, and follows at once when not held', () => {

		const f = createFootPlanter();
		f.update( DT, o( 0 ) );
		let stepped = false;
		for ( let i = 1; i <= 60; i ++ ) { const r = f.update( DT, o( 0, 0.4 * i / 60 ) ); stepped ||= r.L.y > 0 || r.R.y > 0; }
		expect( stepped ).toBe( true );
		const r = f.update( DT, { ...o( 1, 3 ), hold: false } );
		for ( const k of [ 'L', 'R' ] ) for ( const a of [ 'x', 'y', 'z', 'yaw' ] ) expect( Math.abs( r[ k ][ a ] ) ).toBeLessThan( 1e-9 );

	} );

} );

describe( 'a crawl', () => {

	it( 'never throws a knee from one side to the other between two frames', () => {

		const t = setup( {} ), m = createMannequin(), last = {}, v = new THREE.Vector3();
		let i = 0, jump = 0;
		run( t.mover, 6, ( k ) => input( { moveZ: k > 120 ? 1 : 0, prone: true } ), DT, ( s ) => {

			m.pose( s, DT, { aimYaw: s.yaw } );
			for ( const b of [ 'shinL', 'shinR' ] ) {

				m.bones[ b ].getWorldPosition( v ).sub( s.pos );
				if ( last[ b ] && i > 150 ) jump = Math.max( jump, v.distanceTo( last[ b ] ) );
				( last[ b ] ??= new THREE.Vector3() ).copy( v );

			}

			i ++;
			return false;

		} );
		// 31 cm in one frame before: the knee of the leg at rest had no side of its own.
		expect( jump ).toBeLessThan( 0.07 );

	} );

} );

describe( 'the hips of a bot', () => {

	it( 'trail the aim, stay within the twist a body can make, and end facing it', () => {

		const s = standing();
		let body = 0, aim = 0, lag = 0;
		for ( let i = 0; i < 240; i ++ ) {

			aim = Math.min( Math.PI, aim + 4.19 * DT );
			body = trailHips( DT, s, body, aim );
			lag = Math.max( lag, aim - body );
			expect( aim - body ).toBeLessThanOrEqual( BODY_TURN.stand.twist + 1e-6 );

		}

		expect( lag ).toBeGreaterThan( 0.25 ); // the chest and head lead
		expect( Math.abs( aim - body ) ).toBeLessThan( 0.3 ); // within the comfortable twist
		expect( trailHips( DT, s, undefined, 1.2 ) ).toBe( 1.2 );

	} );

} );

describe( 'a body seen from outside', () => {

	it( 'eases its eye down to a crouch, where the player\'s own eye is the mover\'s', () => {

		const seen = createMannequin(), own = createMannequin();
		const eyeOf = ( m ) => m.eyeWorld().y;
		for ( let i = 0; i < 30; i ++ ) { seen.pose( standing(), DT, {} ); own.pose( standing(), DT, { firstPerson: true } ); }
		const low = standing( { posture: 'crouch', eyeHeight: 1.05 } );
		seen.pose( low, DT, {} ); own.pose( low, DT, { firstPerson: true } );
		expect( Math.abs( eyeOf( own ) - 1.05 ) ).toBeLessThan( 0.03 );
		expect( eyeOf( seen ) ).toBeGreaterThan( 1.5 );
		for ( let i = 0; i < 60; i ++ ) seen.pose( low, DT, {} );
		expect( Math.abs( eyeOf( seen ) - 1.05 ) ).toBeLessThan( 0.03 );

	} );

	it( 'breathes while it stands, and the player\'s own body does not move', () => {

		const seen = createMannequin(), own = createMannequin();
		const chest = ( m ) => m.bones.chest.getWorldQuaternion( m.bones.chest.quaternion.clone() );
		for ( let i = 0; i < 30; i ++ ) { seen.pose( standing(), DT, {} ); own.pose( standing(), DT, { firstPerson: true } ); }
		const a = chest( seen ), b = chest( own );
		for ( let i = 0; i < 60; i ++ ) { seen.pose( standing(), DT, {} ); own.pose( standing(), DT, { firstPerson: true } ); }
		expect( chest( seen ).angleTo( a ) ).toBeGreaterThan( 0.001 );
		expect( chest( own ).angleTo( b ) ).toBeLessThan( 1e-6 );

	} );

	it( 'brings the marker from the sprint carry to the shoulder slowly at first', () => {

		const m = createMannequin(), run = standing( { speed: 6.6, vel: { x: 0, y: 0, z: - 6.6 } } );
		const dir = () => m.muzzleWorld( undefined, m.bones.chest.position.clone() ) && m.marker.getWorldDirection( m.bones.chest.position.clone() );
		for ( let i = 0; i < 90; i ++ ) m.pose( run, DT, {} );
		const carried = dir();
		m.pose( standing(), DT, {} );
		const one = dir().angleTo( carried );
		for ( let i = 0; i < 90; i ++ ) m.pose( standing(), DT, {} );
		const all = dir().angleTo( carried );
		expect( all ).toBeGreaterThan( 0.5 );
		expect( one ).toBeLessThan( all * 0.05 ); // the first frame does a twentieth of the way at most

	} );

} );
