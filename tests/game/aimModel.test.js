// The bore's error: posture, motion, breath and inertia must each matter,
// in the right direction. Numbers are compared, not pinned.
import { describe, it, expect } from 'vitest';
import { createAimModel, turnBody, BODY_TURN } from '../../src/game/aimModel.js';
import { mulberry32 } from '../../src/sim/rng.js';

const state = ( o = {} ) => ( { mode: 'ground', posture: 'stand', speed: 0, exertion: 0, lean: 0, stride: 0, stepImpulse: 0, contact: { pressure: 0 }, ...o } );

// Root mean square of the bore error over ten seconds.
function rms( s, { sight = 0, seed = 3, moving = false } = {} ) {

	const aim = createAimModel( { rng: mulberry32( seed ) } );
	let sum = 0, n = 0;
	for ( let t = 0; t < 10; t += 1 / 60 ) {

		if ( moving ) s.stride = t * s.speed * 3.5;
		const o = aim.update( 1 / 60, s, 0, 0, sight );
		if ( t > 1 ) { sum += o.error * o.error; n ++; }

	}

	return Math.sqrt( sum / n );

}

describe( 'aim model', () => {

	it( 'is steadier prone than crouched than standing', () => {

		const prone = rms( state( { posture: 'prone' } ) ), crouch = rms( state( { posture: 'crouch' } ) ), stand = rms( state() );
		expect( prone ).toBeLessThan( crouch ); expect( crouch ).toBeLessThan( stand );
		expect( stand / prone ).toBeGreaterThan( 2.5 );

	} );

	it( 'is worse moving, and worse still running', () => {

		const still = rms( state() ), walk = rms( state( { speed: 2.4 } ), { moving: true } ), jog = rms( state( { speed: 3.8 } ), { moving: true } );
		expect( walk ).toBeGreaterThan( still * 2 ); expect( jog ).toBeGreaterThan( walk );

	} );

	it( 'is worse out of breath', () => {

		// Out of breath the bore wanders 8 times as far as at rest (it was 5 times before 2026-12-08).
		expect( rms( state( { exertion: 1 } ) ) ).toBeGreaterThan( rms( state() ) * 6 );
		expect( rms( state( { exertion: 0.5 } ) ) ).toBeGreaterThan( rms( state() ) * 3 );

	} );

	it( 'is better on the sight, better braced on cover, a little worse leaning', () => {

		const base = rms( state() );
		expect( rms( state(), { sight: 1 } ) ).toBeLessThan( base * 0.7 );
		expect( rms( state( { contact: { pressure: 0.6 } } ) ) ).toBeLessThan( base * 0.7 );
		expect( rms( state( { lean: 1 } ) ) ).toBeGreaterThan( base * 1.15 );

	} );

	it( 'is at its worst in a slide and in the air', () => {

		const stand = rms( state() );
		expect( rms( state( { mode: 'slide' } ) ) ).toBeGreaterThan( stand * 1.5 );
		expect( rms( state( { mode: 'air' } ) ) ).toBeGreaterThan( stand * 2 );

	} );

	it( 'tires on the sight after a few seconds, and recovers when lowered', () => {

		const aim = createAimModel( { rng: mulberry32( 1 ) } ), s = state();
		for ( let t = 0; t < 4; t += 1 / 60 ) aim.update( 1 / 60, s, 0, 0, 1 );
		expect( aim.out.fatigue ).toBe( 0 );
		for ( let t = 0; t < 14; t += 1 / 60 ) aim.update( 1 / 60, s, 0, 0, 1 );
		expect( aim.out.fatigue ).toBeGreaterThan( 0.9 );
		for ( let t = 0; t < 8; t += 1 / 60 ) aim.update( 1 / 60, s, 0, 0, 0 );
		expect( aim.out.fatigue ).toBe( 0 );

	} );

	it( 'trails a turn of the view, more at the hip than on the sight, then settles', () => {

		const trail = ( sight ) => {

			const aim = createAimModel( { rng: () => 0.5, params: { tremor: 0, breath: 0, breathExertion: 0 } } ), s = state();
			let yaw = 0, worst = 0;
			aim.update( 1 / 120, s, 0, 0, sight );
			for ( let t = 0; t < 0.4; t += 1 / 120 ) { yaw += 3 / 120; worst = Math.min( worst, aim.update( 1 / 120, s, yaw, 0, sight ).swayX ); }
			let over = 0;
			for ( let t = 0; t < 1.5; t += 1 / 120 ) over = Math.max( over, aim.update( 1 / 120, s, yaw, 0, sight ).swayX );
			return { worst, over, end: Math.abs( aim.out.swayX ) };

		};
		const hip = trail( 0 ), sight = trail( 1 );
		expect( hip.worst ).toBeLessThan( - 0.08 ); // the marker is behind a turn to the left
		expect( Math.abs( sight.worst ) ).toBeLessThan( Math.abs( hip.worst ) * 0.6 );
		expect( hip.over ).toBeGreaterThan( 0.002 ); // it swings past when the turn stops
		expect( hip.over ).toBeLessThan( Math.abs( hip.worst ) );
		expect( hip.end ).toBeLessThan( 0.002 ); expect( sight.end ).toBeLessThan( 0.002 );

	} );

	it( 'takes a knock from recoil and comes back', () => {

		const aim = createAimModel( { rng: () => 0.5, params: { tremor: 0, breath: 0, breathExertion: 0 } } ), s = state();
		aim.update( 1 / 60, s, 0, 0, 1 );
		aim.kick( 0, 0.34 );
		let peak = 0;
		for ( let t = 0; t < 0.2; t += 1 / 120 ) peak = Math.max( peak, aim.update( 1 / 120, s, 0, 0, 1 ).swayY );
		expect( peak ).toBeGreaterThan( 0.004 ); expect( peak ).toBeLessThan( 0.03 );
		for ( let t = 0; t < 1; t += 1 / 120 ) aim.update( 1 / 120, s, 0, 0, 1 );
		expect( Math.abs( aim.out.swayY ) ).toBeLessThan( 0.001 );

	} );

	it( 'is the same for the same seed', () => {

		expect( rms( state( { exertion: 0.4 } ), { seed: 9 } ) ).toBe( rms( state( { exertion: 0.4 } ), { seed: 9 } ) );

	} );

} );

describe( 'turnBody', () => {

	const spin = ( posture, mode = 'ground' ) => {

		// The view is thrown half a turn at once; how long until the hips are within 0.3 rad.
		let body = 0, aim = Math.PI * 0.95, t = 0;
		const s = state( { posture, mode } );
		while ( t < 10 ) { const r = turnBody( 1 / 60, s, body, aim ); body = r.bodyYaw; aim = Math.max( aim, r.aimYaw ); if ( Math.abs( r.twist ) < 0.3 && r.aimYaw > 2.9 ) break; aim = Math.PI * 0.95; t += 1 / 60; }
		return t;

	};

	it( 'holds the view within the twist the posture allows', () => {

		for ( const posture of [ 'stand', 'crouch', 'prone' ] ) {

			const r = turnBody( 1 / 60, state( { posture } ), 0, 3 );
			expect( Math.abs( r.aimYaw - r.bodyYaw ) ).toBeLessThanOrEqual( BODY_TURN[ posture ].twist + 1e-9 );

		}

	} );

	it( 'turns a prone body much slower than a standing one', () => {

		const stand = spin( 'stand' ), crouch = spin( 'crouch' ), prone = spin( 'prone' );
		expect( stand ).toBeLessThan( crouch ); expect( crouch ).toBeLessThan( prone );
		expect( prone ).toBeGreaterThan( stand * 2.5 );

	} );

	it( 'leaves small looks to the neck: the feet stay', () => {

		const r = turnBody( 1 / 60, state(), 0, 0.2 );
		expect( r.bodyYaw ).toBe( 0 ); expect( r.aimYaw ).toBe( 0.2 );

	} );

	it( 'does not turn the hips during a hip slide', () => {

		const r = turnBody( 1 / 60, state( { mode: 'slide' } ), 0, 1 );
		expect( r.bodyYaw ).toBe( 0 );

	} );

} );
