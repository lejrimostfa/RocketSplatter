// Ground locomotion, postures, slopes, landing, lean, exertion, determinism.
import { describe, it, expect } from 'vitest';
import { SURFACES } from '../../src/core/surfaces.js';
import { setup, run, input, SPRINT, JOG, WALK, IDLE } from './movementWorld.js';

const dt = 1 / 120;

function stopDistance( surface, inp, step = dt ) {

	const { mover } = setup( { surface } );
	run( mover, 4, inp, step );
	const z0 = mover.state.pos.z;
	run( mover, 6, IDLE, step, ( s ) => s.speed < 1e-3 );
	return z0 - mover.state.pos.z;

}

function reversalTime( inp ) {

	const { mover } = setup( { surface: 'concrete' } );
	run( mover, 4, inp );
	const back = input( { moveZ: - 1 } );
	return run( mover, 5, back, dt, ( s ) => s.vel.z >= 1 ) * dt;

}

describe( 'ground locomotion', () => {

	it( 'reaches sprint speed and no more', () => {

		const { mover } = setup();
		let max = 0, reached = - 1;
		run( mover, 5, SPRINT, dt, ( s ) => {

			max = Math.max( max, s.speed );
			if ( reached < 0 && s.speed > mover.params.sprint - 0.01 ) reached = s.speed;
			return false;

		} );
		expect( reached ).toBeGreaterThan( 0 );
		expect( max ).toBeLessThanOrEqual( mover.params.sprint + 1e-9 );

	} );

	it( 'jogs by default and walks on a half stick', () => {

		const a = setup().mover, b = setup().mover;
		run( a, 3, JOG );
		run( b, 3, WALK );
		expect( a.state.speed ).toBeCloseTo( a.params.jog, 5 );
		expect( b.state.speed ).toBeCloseTo( b.params.walk, 5 );

	} );

	it( 'sprint is forward only, backward and strafe are slower', () => {

		const back = setup().mover, side = setup().mover, fwd = setup().mover;
		run( back, 3, input( { moveZ: - 1, sprint: true } ) );
		run( side, 3, input( { moveX: 1, sprint: true } ) );
		run( fwd, 3, JOG );
		expect( back.state.speed ).toBeLessThan( side.state.speed );
		expect( side.state.speed ).toBeLessThan( fwd.state.speed );
		expect( back.state.speed ).toBeLessThan( back.params.jog );

	} );

	it( 'takes more than a second to reach sprint speed', () => {

		const { mover } = setup( { surface: 'concrete' } );
		const n = run( mover, 5, SPRINT, dt, ( s ) => s.speed >= mover.params.sprint - 1e-6 );
		expect( n * dt ).toBeGreaterThan( 1 );

	} );

	it( 'braking distance is longer on mud than on concrete', () => {

		const order = [ 'concrete', 'mud' ].sort( ( a, b ) => SURFACES[ b ].grip - SURFACES[ a ].grip );
		const dHigh = stopDistance( order[ 0 ], SPRINT ), dLow = stopDistance( order[ 1 ], SPRINT );
		expect( dLow ).toBeGreaterThan( dHigh * 1.3 );
		expect( stopDistance( 'mud', JOG ) ).toBeGreaterThan( stopDistance( 'concrete', JOG ) );

	} );

	it( 'a full reversal takes many frames, longer at sprint than at walk', () => {

		const walk = reversalTime( WALK ), sprint = reversalTime( SPRINT );
		expect( walk ).toBeGreaterThan( 10 * dt );
		expect( sprint ).toBeGreaterThan( walk * 1.3 );

	} );

	it( 'turns at a bounded rate that shrinks with speed', () => {

		function headingChange( inp ) {

			const { mover } = setup();
			run( mover, 4, inp );
			const turned = { ...inp, yaw: Math.PI / 2 };
			mover.step( 0.1, turned );
			return Math.abs( Math.atan2( - mover.state.vel.x, - mover.state.vel.z ) );

		}

		const slow = headingChange( WALK ), fast = headingChange( SPRINT );
		expect( slow ).toBeLessThan( Math.PI / 2 );
		expect( fast ).toBeLessThan( slow );

	} );

	it( 'is stable across frame rates', () => {

		const a = stopDistance( 'grass', SPRINT, 1 / 240 ), b = stopDistance( 'grass', SPRINT, 1 / 30 );
		expect( Math.abs( a - b ) / a ).toBeLessThan( 0.05 );

	} );

	it( 'sprinting raises exertion, which trims the sprint a little, rest lowers it', () => {

		const { mover } = setup();
		run( mover, 14, SPRINT );
		const s = mover.state;
		expect( s.exertion ).toBeGreaterThan( 0.8 );
		expect( s.speed ).toBeLessThan( mover.params.sprint );
		expect( s.speed ).toBeGreaterThan( mover.params.sprint * 0.85 );
		const tired = s.exertion;
		run( mover, 3, IDLE );
		expect( s.exertion ).toBeLessThan( tired );

	} );

} );

describe( 'ground following', () => {

	it( 'is slower uphill and a little faster downhill', () => {

		const up = setup( { height: ( x, z ) => - 0.2 * z } ).mover;
		const down = setup( { height: ( x, z ) => 0.2 * z } ).mover;
		run( up, 4, JOG );
		run( down, 4, JOG );
		expect( up.state.speed ).toBeLessThan( up.params.jog * 0.95 );
		expect( down.state.speed ).toBeGreaterThan( down.params.jog );
		expect( down.state.speed ).toBeLessThanOrEqual( down.params.jog * down.params.downhillMax + 1e-9 );
		expect( up.state.pos.y ).toBeCloseTo( - 0.2 * up.state.pos.z, 6 );

	} );

	it( 'falls off a ledge and lands with a land footstep only over 0.3 m', () => {

		const high = setup( { height: ( x, z ) => ( z < - 3 ? - 1 : 0 ) } );
		run( high.mover, 3, JOG );
		const lands = high.rec.of( 'footstep' ).filter( ( e ) => e.kind === 'land' );
		expect( lands.length ).toBe( 1 );
		expect( high.mover.state.pos.y ).toBe( - 1 );
		expect( high.mover.state.grounded ).toBe( true );

		const low = setup( { height: ( x, z ) => ( z < - 3 ? - 0.2 : 0 ) } );
		run( low.mover, 3, JOG );
		expect( low.rec.of( 'footstep' ).filter( ( e ) => e.kind === 'land' ).length ).toBe( 0 );

	} );

} );

describe( 'postures and lean', () => {

	it( 'emits postureChanged and smooths the eye height', () => {

		const { mover, rec } = setup();
		const eye = mover.params.eye;
		expect( mover.state.eyeHeight ).toBe( eye.stand );
		run( mover, 1, input( { crouch: true } ) );
		expect( mover.state.posture ).toBe( 'crouch' );
		expect( mover.state.eyeHeight ).toBeCloseTo( eye.crouch, 2 );
		run( mover, 1, input( { prone: true } ) );
		expect( mover.state.eyeHeight ).toBeCloseTo( eye.prone, 2 );
		mover.step( 1 / 60, IDLE );
		expect( mover.state.eyeHeight ).toBeLessThan( eye.crouch );
		run( mover, 1, IDLE );
		expect( mover.state.eyeHeight ).toBeCloseTo( eye.stand, 2 );
		expect( rec.of( 'postureChanged' ).map( ( e ) => e.posture ) ).toEqual( [ 'crouch', 'prone', 'stand' ] );

	} );

	it( 'crouch and prone are slower', () => {

		const c = setup().mover, p = setup().mover;
		run( c, 3, input( { moveZ: 1, crouch: true, sprint: true } ) );
		run( p, 3, input( { moveZ: 1, prone: true } ) );
		expect( c.state.speed ).toBeCloseTo( c.params.crouch, 5 );
		expect( p.state.speed ).toBeCloseTo( p.params.crawl, 5 );

	} );

	it( 'leans toward the input but not while sprinting', () => {

		const { mover } = setup();
		run( mover, 1, input( { lean: 1 } ) );
		expect( mover.state.lean ).toBeGreaterThan( 0.99 );
		run( mover, 3, { ...SPRINT, lean: 1 } );
		expect( Math.abs( mover.state.lean ) ).toBeLessThan( 0.01 );

	} );

	it( 'fills a body frame acceleration for camera lag', () => {

		const { mover } = setup();
		run( mover, 0.3, JOG );
		expect( mover.state.accel.z ).toBeGreaterThan( 1 );
		expect( Math.abs( mover.state.accel.x ) ).toBeLessThan( 1e-6 );

	} );

} );

describe( 'determinism', () => {

	it( 'two runs with the same inputs give identical states and events', () => {

		const box = { id: 'b', type: 'box', center: { x: 0.4, y: 0.45, z: - 14 }, half: { x: 2, y: 0.45, z: 0.2 }, yaw: 0.2, surface: 'vinyl', vaultable: true };
		const cyl = { id: 'c', type: 'cyl', center: { x: - 1, y: 0, z: - 8 }, radius: 0.5, height: 2, surface: 'plywood' };
		const script = ( i ) => input( {
			moveZ: 1, moveX: Math.sin( i * 0.01 ) * 0.4, sprint: i > 30, yaw: Math.sin( i * 0.003 ) * 0.3,
			slide: i === 200, vault: i % 7 === 0, lean: i % 50 < 25 ? 1 : 0, crouch: i > 500 && i < 600,
		} );
		const runOnce = () => {

			const t = setup( { colliders: [ box, cyl ], surface: ( x, z ) => ( z < - 6 ? 'mud' : 'grass' ) } );
			run( t.mover, 8, script, 1 / 60 );
			return JSON.stringify( [ t.mover.state, t.rec.log ] );

		};

		expect( runOnce() ).toBe( runOnce() );

	} );

} );
