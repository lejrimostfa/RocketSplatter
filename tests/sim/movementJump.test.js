// Jump on input.jump: the arc, the order after climb and vault, refusals and
// the cooldown. Gaps, the street's ditch and a landing on a wall top are in
// movementJumpGaps.test.js. Ladders and hedges are in their own files.
import { describe, it, expect } from 'vitest';
import { setup, run, input, JOG, SPRINT, IDLE } from './movementWorld.js';
import { boxAt } from './layersWorld.js';
import { track } from './abilitiesWorld.js';

const dt = 1 / 120;
const JUMP = { ...IDLE, vault: true, jump: true };
const lands = ( t ) => t.rec.of( 'footstep' ).filter( ( e ) => e.kind === 'land' );

describe( 'the jump', () => {

	it( 'rises jumpHeight from a standstill, lands with a land footstep, and flags state.jumped', () => {

		const t = setup( {}, { x: 0, z: 0 } );
		t.mover.step( dt, JUMP );
		const s = t.mover.state;
		expect( [ s.mode, s.jumped, s.grounded, s.support ] ).toEqual( [ 'air', true, false, null ] );
		expect( t.rec.of( 'jumpStarted' )[ 0 ] ).toMatchObject( { playerId: 'p1', point: { x: 0, y: 0, z: 0 }, speed: 0 } );
		const ys = track( t, 2, IDLE, ( st ) => st.mode === 'ground' );
		expect( Math.max( ...ys ) ).toBeCloseTo( t.mover.params.jumpHeight, 3 );
		expect( ys.length * dt ).toBeCloseTo( 2 * Math.sqrt( 2 * t.mover.params.jumpHeight / 9.81 ), 1 );
		expect( [ s.mode, s.jumped, s.pos.y ] ).toEqual( [ 'ground', false, 0 ] );
		expect( lands( t ).length ).toBe( 1 );

	} );

	it( 'keeps the horizontal velocity and has no air control', () => {

		const t = setup();
		run( t.mover, 2, JOG );
		const v = { ...t.mover.state.vel };
		t.mover.step( dt, { ...JOG, vault: true, jump: true } );
		run( t.mover, 0.2, input( { moveX: 1, moveZ: - 1, yaw: 1 } ) );
		expect( t.mover.state.mode ).toBe( 'air' );
		expect( t.mover.state.vel.x ).toBeCloseTo( v.x, 9 );
		expect( t.mover.state.vel.z ).toBeCloseTo( v.z, 9 );

	} );

	it( 'jumps crouched, not prone, not sliding, not under a low layer', () => {

		const crouched = setup();
		run( crouched.mover, 1, input( { crouch: true } ) );
		crouched.mover.step( dt, input( { crouch: true, vault: true, jump: true } ) );
		expect( [ crouched.mover.state.mode, crouched.mover.state.posture ] ).toEqual( [ 'air', 'crouch' ] );

		const prone = setup();
		run( prone.mover, 1, input( { prone: true } ) );
		prone.mover.step( dt, input( { prone: true, vault: true, jump: true } ) );
		expect( prone.rec.of( 'jumpStarted' ).length ).toBe( 0 );

		const slider = setup();
		run( slider.mover, 2, SPRINT );
		slider.mover.step( dt, { ...SPRINT, slide: true } );
		expect( slider.mover.state.mode ).toBe( 'slide' );
		slider.mover.step( dt, { ...SPRINT, vault: true, jump: true } );
		expect( slider.rec.of( 'jumpStarted' ).length ).toBe( 0 );

		// Crouched under a slab 1.0 m up: 0.05 m of room, no jump.
		const slab = boxAt( 'slab', { bottom: 1, height: 0.2, hx: 3, hz: 3 } );
		const under = setup( { colliders: [ slab ] }, { x: 0, y: 0, z: 0 } );
		run( under.mover, 1, input( { crouch: true } ) );
		under.mover.step( dt, input( { crouch: true, vault: true, jump: true } ) );
		expect( under.rec.of( 'jumpStarted' ).length ).toBe( 0 );

	} );

	it( 'stops the head under a layer: the rise ends below its underside', () => {

		const ceiling = boxAt( 'ceiling', { bottom: 2.1, height: 0.2, hx: 3, hz: 3 } );
		const t = setup( { colliders: [ ceiling ] }, { x: 0, y: 0, z: 0 } );
		t.mover.step( dt, JUMP );
		const ys = track( t, 2, IDLE, ( s ) => s.mode === 'ground' );
		expect( Math.max( ...ys ) ).toBeLessThanOrEqual( 2.1 - t.mover.params.headroom.stand + 1e-9 );
		expect( Math.max( ...ys ) ).toBeGreaterThan( 0.25 );
		expect( t.mover.state.pos.y ).toBe( 0 );

	} );

	it( 'waits jumpCooldown after a landing: holding the key does not bunny hop', () => {

		const t = setup();
		const starts = [], landings = [];
		let was = 'ground', i = 0;
		run( t.mover, 3, JUMP, dt, ( s ) => {

			i ++;
			if ( was === 'ground' && s.mode === 'air' ) starts.push( i * dt );
			if ( was === 'air' && s.mode === 'ground' ) landings.push( i * dt );
			was = s.mode;
			return false;

		} );
		// A jump of 0.4 m lasts 0.57 s, then the cooldown: four in three seconds.
		expect( starts.length ).toBe( 4 );
		expect( t.rec.of( 'jumpStarted' ).length ).toBe( 4 );
		for ( let k = 1; k < starts.length; k ++ ) expect( starts[ k ] - landings[ k - 1 ] ).toBeGreaterThanOrEqual( t.mover.params.jumpCooldown - 1e-9 );

	} );

	it( 'a plain fall off an edge leaves state.jumped false', () => {

		const t = setup( { colliders: [ boxAt( 'bin', { hz: 2 } ) ] }, { x: 0, y: 1, z: 1.5 } );
		let jumped = false;
		run( t.mover, 3, JOG, dt, ( s ) => { jumped ||= s.jumped; return false; } );
		expect( jumped ).toBe( false );
		expect( t.mover.state.pos.y ).toBe( 0 );

	} );

} );

describe( 'the jump key and the vault key', () => {

	it( 'the vault key alone never jumps, so a bot pressing it on open ground stays down', () => {

		const t = setup();
		run( t.mover, 3, ( i ) => ( { ...SPRINT, vault: i % 3 === 0 } ) );
		expect( t.rec.of( 'jumpStarted' ).length ).toBe( 0 );
		expect( t.mover.state.pos.y ).toBe( 0 );

	} );

	it( 'with both keys a climb or a vault comes first, the jump only when neither is possible', () => {

		const both = ( c, inp ) => {

			const t = setup( { colliders: [ c ] } );
			run( t.mover, 4, { ...inp, vault: true, jump: true }, dt, () => t.rec.of( 'vaultStarted' ).length > 0 || t.rec.of( 'jumpStarted' ).length > 0 );
			return [ t.rec.of( 'vaultStarted' )[ 0 ]?.kind ?? null, t.rec.of( 'jumpStarted' ).length ];

		};
		const bin = boxAt( 'bin', { z: - 3, hx: 0.4, hz: 0.35 } );
		const low = { id: 'v', type: 'box', center: { x: 0, y: 0.45, z: - 6 }, half: { x: 2, y: 0.45, z: 0.2 }, yaw: 0, surface: 'vinyl', vaultable: true };
		// Standing still, the first press finds nothing within reach: a jump.
		expect( both( bin, IDLE ) ).toEqual( [ null, 1 ] );
		const reach = setup( { colliders: [ bin ] } );
		run( reach.mover, 2, JOG );
		reach.mover.step( dt, { ...IDLE, vault: true, jump: true } );
		expect( [ reach.rec.of( 'vaultStarted' )[ 0 ]?.kind, reach.rec.of( 'jumpStarted' ).length ] ).toEqual( [ 'climb', 0 ] );
		// Jogging at the low box, both keys pressed once within reach: a vault.
		const fast = setup( { colliders: [ low ] } );
		run( fast.mover, 4, JOG, dt, ( s ) => s.pos.z < - 5.8 + 0.3 + 0.7 );
		fast.mover.step( dt, { ...JOG, vault: true, jump: true } );
		expect( [ fast.rec.of( 'vaultStarted' )[ 0 ]?.kind, fast.rec.of( 'jumpStarted' ).length ] ).toEqual( [ 'vault', 0 ] );

	} );

} );
