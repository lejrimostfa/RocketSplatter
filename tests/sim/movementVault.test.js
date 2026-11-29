// Speed vault: success over a low barrier, silent refusals.
import { describe, it, expect } from 'vitest';
import { setup, run, input, JOG, SPRINT, WALK } from './movementWorld.js';

const dt = 1 / 120;
const box = ( o = {} ) => ( { id: 'v', type: 'box', center: { x: 0, y: 0.45, z: - 6 }, half: { x: 2, y: 0.45, z: 0.2 }, yaw: 0, surface: 'vinyl', vaultable: true, ...o } );

function attempt( colliders, inp = JOG, seconds = 4 ) {

	const t = setup( { colliders } );
	let entry = 0;
	run( t.mover, seconds, () => ( { ...inp, vault: true } ), dt, ( s ) => {

		if ( s.mode !== 'vault' && ! t.rec.of( 'vaultStarted' ).length ) entry = s.speed;
		return t.rec.of( 'vaultEnded' ).length > 0;

	} );
	return { ...t, entry };

}

describe( 'speed vault', () => {

	it( 'crosses a 0.9 m high, 0.4 m deep box and keeps most of its speed', () => {

		for ( const inp of [ JOG, SPRINT ] ) {

			const t = attempt( [ box() ], inp );
			const s = t.mover.state, p = t.mover.params;
			const start = t.rec.of( 'vaultStarted' )[ 0 ];
			expect( start ).toMatchObject( { playerId: 'p1', colliderId: 'v' } );
			expect( start.height ).toBeCloseTo( 0.9, 6 );
			expect( t.rec.of( 'vaultEnded' ).length ).toBe( 1 );
			expect( s.pos.z ).toBeLessThan( - 6.2 - p.radius );
			expect( s.mode ).toBe( 'ground' );
			expect( s.pos.y ).toBe( 0 );
			expect( s.speed ).toBeCloseTo( t.entry * p.vaultExit, 1 );
			expect( s.speed ).toBeGreaterThan( t.entry * 0.8 );
			const lands = t.rec.of( 'footstep' ).filter( ( e ) => e.kind === 'land' );
			expect( lands.length ).toBe( 1 );

		}

	} );

	it( 'follows an arc above the top with the hand on the obstacle', () => {

		const t = setup( { colliders: [ box() ] } );
		let peak = 0, checked = false;
		run( t.mover, 4, () => ( { ...JOG, vault: true } ), dt, ( s ) => {

			if ( s.mode === 'vault' ) {

				peak = Math.max( peak, s.pos.y );
				expect( s.lean ).toBeCloseTo( 0, 6 );
				if ( ! checked ) {

					checked = true;
					expect( s.vault.top ).toBeCloseTo( 0.9, 6 );
					expect( s.vault.handPoint.y ).toBeCloseTo( 0.9, 6 );
					expect( s.vault.handPoint.z ).toBeLessThan( - 5.8 );
					expect( s.vault.handPoint.z ).toBeGreaterThan( - 6.2 );

				}

			}

			return t.rec.of( 'vaultEnded' ).length > 0;

		} );
		expect( checked ).toBe( true );
		expect( peak ).toBeGreaterThan( 0.9 );
		expect( peak ).toBeLessThan( 1.6 );

	} );

	it( 'is refused when the far side is blocked', () => {

		const behind = { id: 'b', type: 'box', center: { x: 0, y: 1, z: - 6.8 }, half: { x: 2, y: 1, z: 0.2 }, yaw: 0, surface: 'plywood' };
		const t = attempt( [ box(), behind ] );
		expect( t.rec.of( 'vaultStarted' ).length ).toBe( 0 );
		expect( t.mover.state.pos.z ).toBeGreaterThan( - 5.8 + t.mover.params.radius - 1e-6 );

	} );

	it( 'is refused when the landing drops more than 1 m', () => {

		const t = setup( { colliders: [ box() ], height: ( x, z ) => ( z < - 6.1 ? - 1.5 : 0 ) } );
		run( t.mover, 4, { ...JOG, vault: true } );
		expect( t.rec.of( 'vaultStarted' ).length ).toBe( 0 );

	} );

	it( 'is refused at 1.6 m high or when not vaultable', () => {

		const tall = attempt( [ box( { center: { x: 0, y: 0.8, z: - 6 }, half: { x: 2, y: 0.8, z: 0.2 } } ) ] );
		expect( tall.rec.of( 'vaultStarted' ).length ).toBe( 0 );
		const plain = attempt( [ box( { vaultable: false } ) ] );
		expect( plain.rec.of( 'vaultStarted' ).length ).toBe( 0 );

	} );

	it( 'with the key, crosses at a walk and from a stand against the barrier', () => {

		const slow = attempt( [ box() ], WALK, 8 );
		expect( slow.rec.of( 'vaultEnded' ).length ).toBe( 1 );
		expect( slow.mover.state.pos.z ).toBeLessThan( - 6.2 );

		// Walk in, stop on the face, then press the key without moving.
		const t = setup( { colliders: [ box() ] } );
		run( t.mover, 6, WALK );
		run( t.mover, 1, input() );
		expect( t.mover.state.speed ).toBeLessThan( 0.05 );
		t.mover.step( dt, input( { vault: true } ) );
		expect( t.mover.state.mode ).toBe( 'vault' );
		run( t.mover, 2, input() );
		expect( t.mover.state.pos.z ).toBeLessThan( - 6.2 );
		expect( t.mover.state.mode ).toBe( 'ground' );

	} );

	it( 'a sprint vaults by itself when the input asks for it, a jog does not', () => {

		const auto = setup( { colliders: [ box() ] } );
		run( auto.mover, 4, { ...SPRINT, autoVault: true } );
		expect( auto.rec.of( 'vaultStarted' ).length ).toBe( 1 );
		expect( auto.mover.state.pos.z ).toBeLessThan( - 6.2 );

		// In the open, the same input never leaves the ground.
		const open = setup( {} );
		const flew = run( open.mover, 2, { ...SPRINT, autoVault: true, jump: true }, dt, ( s ) => s.mode !== 'ground' );
		expect( flew ).toBe( 240 );

		const plain = setup( { colliders: [ box() ] } );
		run( plain.mover, 4, SPRINT );
		expect( plain.rec.of( 'vaultStarted' ).length ).toBe( 0 );

		const jog = setup( { colliders: [ box() ] } );
		run( jog.mover, 4, { ...JOG, autoVault: true } );
		expect( jog.rec.of( 'vaultStarted' ).length ).toBe( 0 );
		expect( jog.mover.state.pos.z ).toBeGreaterThan( - 5.8 );

	} );

	it( 'is refused when the obstacle is out of reach', () => {

		const t = setup( { colliders: [ box() ] } );
		run( t.mover, 0.8, JOG );
		t.mover.step( dt, { ...JOG, vault: true } );
		expect( t.rec.of( 'vaultStarted' ).length ).toBe( 0 );

	} );

	it( 'works on a cylinder drum', () => {

		const drum = { id: 'd', type: 'cyl', center: { x: 0, y: 0, z: - 6 }, radius: 0.3, height: 0.8, surface: 'plastic', vaultable: true };
		const t = attempt( [ drum ] );
		expect( t.rec.of( 'vaultEnded' ).length ).toBe( 1 );
		expect( t.mover.state.pos.z ).toBeLessThan( - 6.3 - t.mover.params.radius );

	} );

	it( 'jumps 0.4 m with the key when nothing is ahead, and only if asked', () => {

		const t = setup( {} );
		run( t.mover, 1, JOG );
		t.mover.step( dt, { ...JOG, vault: true, jump: true } );
		expect( t.mover.state.mode ).toBe( 'air' );
		let peak = 0;
		run( t.mover, 2, JOG, dt, ( s ) => { peak = Math.max( peak, s.pos.y ); return false; } );
		expect( peak ).toBeGreaterThan( 0.36 );
		expect( peak ).toBeLessThan( 0.42 );
		expect( t.mover.state.mode ).toBe( 'ground' );
		expect( t.rec.of( 'footstep' ).filter( ( e ) => e.kind === 'land' ).length ).toBe( 1 );

		const no = setup( {} );
		run( no.mover, 1, JOG );
		no.mover.step( dt, { ...JOG, vault: true } );
		expect( no.mover.state.mode ).toBe( 'ground' );

	} );

} );

describe( 'vault timing', () => {

	it( 'takes at least the minimum time, longer over a higher top, even at a sprint', async () => {

		const { vaultTime } = await import( '../../src/sim/moveVault.js' );
		const { MOVEMENT_DEFAULTS: P } = await import( '../../src/sim/movementParams.js' );
		expect( vaultTime( P, 0.5 ) ).toBeCloseTo( 0.55, 6 );
		expect( vaultTime( P, 1 ) ).toBeCloseTo( 0.65, 6 );
		expect( vaultTime( P, 1 ) ).toBeGreaterThan( vaultTime( P, 0.5 ) );
		// The old arc alone at a sprint, about 1.35 m at 6.5 m/s, is far shorter.
		expect( 1.35 / 6.5 ).toBeLessThan( vaultTime( P, 0.5 ) / 2 );

	} );

} );
