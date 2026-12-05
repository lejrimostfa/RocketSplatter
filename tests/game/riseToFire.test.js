import { describe, it, expect } from 'vitest';
import { createWorld } from '../../src/sim/world.js';
import { createMover } from '../../src/sim/movement.js';
import { createBus } from '../../src/core/bus.js';
import { chooseLift, createRiser, gunSide, RISE } from '../../src/game/riseToFire.js';
import { chooseLeanReach } from '../../src/game/leanReach.js';

const flat = () => ( { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'grass' } );
// A box ahead of a body at the origin that looks down -Z: its near face 0.3 m off, `h` m tall.
const crate = ( h ) => ( { id: 'crate', type: 'box', center: { x: 0, y: h / 2, z: - 0.6 }, half: { x: 0.8, y: h / 2, z: 0.3 }, yaw: 0, surface: 'plywood' } );
const MP = { eye: { crouch: 1.05 }, crouchLift: 0.35 };
const crouched = { pos: { x: 0, y: 0, z: 0 }, posture: 'crouch', mode: 'ground' };

describe( 'chooseLift', () => {

	it( 'is 0 in the open, and null for a body standing', () => {

		const world = createWorld( { groundAt: flat } );
		expect( chooseLift( world, crouched, 'me', 0, 0, MP ) ).toBe( 0 );
		expect( chooseLift( world, { ...crouched, posture: 'stand' }, 'me', 0, 0, MP ) ).toBe( null );

	} );

	it( 'lifts a crouched body just enough for its bore to clear a till, more for a sill', () => {

		const till = chooseLift( createWorld( { groundAt: flat, colliders: [ crate( 0.9 ) ] } ), crouched, 'me', 0, 0, MP );
		const sill = chooseLift( createWorld( { groundAt: flat, colliders: [ crate( 1.0 ) ] } ), crouched, 'me', 0, 0, MP );
		// The bore is 0.12 under the eye and kept 0.06 off cover: 1.05 - 0.12 - 0.06 = 0.87 is under a 0.90 top.
		expect( till ).toBeGreaterThan( 0 );
		expect( 1.05 + till - RISE.eyeDrop - RISE.radius ).toBeGreaterThan( 0.9 );
		expect( sill ).toBeGreaterThan( till );
		expect( 1.05 + sill - RISE.eyeDrop - RISE.radius ).toBeGreaterThan( 1.0 );

	} );

	it( 'gives null behind cover too tall for a kneeling shooter', () => {

		expect( chooseLift( createWorld( { groundAt: flat, colliders: [ crate( 1.6 ) ] } ), crouched, 'me', 0, 0, MP ) ).toBe( null );

	} );

} );

describe( 'createRiser', () => {

	const world = createWorld( { groundAt: flat, colliders: [ crate( 1.0 ) ] } );

	it( 'rises for the sight or the trigger, and stays up a moment after the trigger', () => {

		const r = createRiser();
		expect( r.lift( 1 / 60, world, crouched, 'me', 0, 0, MP, false, false ) ).toBe( 0 );
		expect( r.lift( 1 / 60, world, crouched, 'me', 0, 0, MP, true, false ) ).toBeGreaterThan( 0 );
		expect( r.lift( 1 / 60, world, crouched, 'me', 0, 0, MP, false, true ) ).toBeGreaterThan( 0 );
		let up = 0;
		for ( let t = 0; t < 1.5; t += 1 / 60 ) if ( r.lift( 1 / 60, world, crouched, 'me', 0, 0, MP, false, false ) > 0 ) up += 1 / 60;
		expect( up ).toBeCloseTo( RISE.hold, 1 );

	} );

	it( 'holds a shot while the body comes up, never longer than `wait`', () => {

		const r = createRiser();
		r.lift( 1 / 60, world, crouched, 'me', 0, 0, MP, false, true );
		const low = { eyeHeight: 1.05 };
		let held = 0;
		while ( ! r.mayFire( 1 / 60, true, low, MP ) ) held += 1 / 60;
		expect( held ).toBeGreaterThan( 0 );
		expect( held ).toBeLessThanOrEqual( RISE.wait + 1e-9 );
		// Nothing cuts the barrel, but the body is not up yet, or the marker still points down: it waits.
		expect( r.mayFire( 1 / 60, false, low, MP ) ).toBe( false );
		expect( r.mayFire( 1 / 60, false, { eyeHeight: 1.5 }, MP, 0.8 ) ).toBe( false );
		expect( r.mayFire( 1 / 60, false, { eyeHeight: 1.5 }, MP, 0 ) ).toBe( true );

	} );

} );

describe( 'a lean clears the marker', () => {

	// A pillar 0.6 m wide, 1.2 m ahead. The body leans left round it; its marker hangs 0.1 m right of its eye.
	const pillar = { id: 'pillar', type: 'box', center: { x: 0, y: 1.5, z: - 1.5 }, half: { x: 0.3, y: 1.5, z: 0.3 }, yaw: 0, surface: 'concrete' };
	const world = createWorld( { groundAt: flat, colliders: [ pillar ] } );
	const st = { pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, eyeHeight: 1.68, leanOff: { x: 0, z: 0 } };

	it( 'gunSide is positive for a marker right of the eye', () => {

		expect( gunSide( { x: 0, y: 1.6, z: 0 }, { x: 0.1, y: 1.5, z: - 0.8 }, 0 ) ).toBeCloseTo( 0.1, 5 );
		expect( gunSide( { x: 0, y: 1.6, z: 0 }, { x: - 0.1, y: 1.5, z: 0.8 }, Math.PI ) ).toBeCloseTo( 0.1, 5 );

	} );

	it( 'steps farther to the left when the bore must pass the edge too', () => {

		const eyeOnly = chooseLeanReach( world, st, - 1, 'me' );
		const withGun = chooseLeanReach( world, st, - 1, 'me', 6, { gun: 0.1 } );
		expect( eyeOnly ).toBe( 0.4 );
		expect( withGun ).toBe( 0.5 );
		// To the right the marker leads: the same step as the eye.
		expect( chooseLeanReach( world, st, 1, 'me', 6, { gun: 0.1 } ) ).toBe( chooseLeanReach( world, st, 1, 'me' ) );

	} );

} );

describe( 'the mover rises on input.eyeLift', () => {

	const still = ( o ) => ( { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, crouch: true, prone: false, lean: 0, slide: false, vault: false, ...o } );
	const run = ( input ) => {

		const m = createMover( { id: 'me', bus: createBus(), world: createWorld( { groundAt: flat } ), params: {}, start: { pos: { x: 0, y: 0, z: 0 }, yaw: 0 } } );
		for ( let i = 0; i < 120; i ++ ) m.step( 1 / 60, input );
		return m;

	};

	it( 'crouched, the eye goes up by the lift, at most crouchLift', () => {

		const m = run( still( { eyeLift: 0.2 } ) );
		expect( m.state.posture ).toBe( 'crouch' );
		expect( m.state.eyeHeight ).toBeCloseTo( m.params.eye.crouch + 0.2, 2 );
		expect( run( still( { eyeLift: 2 } ) ).state.eyeHeight ).toBeCloseTo( m.params.eye.crouch + m.params.crouchLift, 2 );

	} );

	it( 'standing, the lift does nothing', () => {

		const m = run( still( { crouch: false, eyeLift: 0.3 } ) );
		expect( m.state.eyeHeight ).toBeCloseTo( m.params.eye.stand, 2 );

	} );

} );
