// A staff member's legs (src/levels/staffRun.js): he runs after a shooter, tires, slows, and runs again
// once his breath is back. Then in the supermarket, on the real nav: a guard who runs covers more
// ground than one who does not, and is out of breath after six seconds.
import { describe, it, expect, afterAll, vi } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createWorld } from '../../src/sim/world.js';
import { createMover } from '../../src/sim/movement.js';
import { createRules } from '../../src/sim/rules.js';
import { mulberry32 } from '../../src/sim/rng.js';
import { useSite, buildColliders, groundAt, siteNav, siteZones } from '../../src/game/field.js';
import { createStaff } from '../../src/levels/staff.js';
import { createRunner, RUN_DEFAULTS as R } from '../../src/levels/staffRun.js';

vi.setConfig( { testTimeout: 60000 } );
const stick = ( i ) => Math.hypot( i.moveX, i.moveZ ), jog = () => ( { moveX: 0, moveZ: 0.6 } );

describe( 'a runner', () => {

	it( 'runs while his breath lasts, then drags until it is back, then runs again', () => {

		const r = createRunner( { rng: () => 0 } ), paces = [];
		r.begin();
		expect( r.keen ).toBe( true );
		let t = 0, input;
		for ( ; t < 40; t += 0.1 ) { input = jog(); const p = r.pace( 0.1, input, true, 10 ); paces.push( [ + t.toFixed( 1 ), p, stick( input ) ] ); }
		const first = paces.findIndex( ( p ) => p[ 1 ] !== 'run' ), again = paces.findIndex( ( p, i ) => i > first && p[ 1 ] === 'run' );
		expect( paces[ 0 ] ).toEqual( [ 0, 'run', R.runStick ] );
		expect( paces[ first ][ 0 ] ).toBeCloseTo( R.runFor, 0 ); // out of breath after runFor
		expect( paces[ first ][ 1 ] ).toBe( 'tired' );
		expect( paces[ first ][ 2 ] ).toBeCloseTo( R.tiredStick, 6 );
		expect( paces[ again ][ 0 ] - paces[ first ][ 0 ] ).toBeCloseTo( R.restFor * R.runAgainAt, 0 ); // rested to runAgainAt
		expect( paces.slice( first, again - 1 ).every( ( p ) => p[ 1 ] === 'tired' ) ).toBe( true ); // the frame his breath is back is plain

	} );

	it( 'does not run when he chose not to, when the goal is near, or when he is after nobody', () => {

		const lazy = createRunner( { rng: () => 0.99 } );
		lazy.begin();
		let i = jog();
		expect( lazy.pace( 0.1, i, true, 10 ) ).toBe( 'plain' );
		expect( stick( i ) ).toBeCloseTo( 0.6, 6 );
		const keen = createRunner( { rng: () => 0 } );
		keen.begin();
		expect( keen.pace( 0.1, jog(), true, 2 ) ).toBe( 'plain' );
		expect( keen.pace( 0.1, jog(), false, 10 ) ).toBe( 'plain' );
		expect( keen.breath ).toBe( 1 );
		// He runs about seven chases in ten.
		const rng = mulberry32( 5 ), some = createRunner( { rng } );
		let n = 0;
		for ( let k = 0; k < 400; k ++ ) { some.begin(); if ( some.keen ) n ++; }
		expect( n / 400 ).toBeGreaterThan( 0.6 );
		expect( n / 400 ).toBeLessThan( 0.8 );

	} );

} );

describe( 'the security guard after a shooter', () => {

	afterAll( () => useSite( 'field' ) );
	useSite( 'supermarket' );
	const colliders = buildColliders( 'supermarket' );
	const STILL = { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };

	// The guard at the west end of the front aisle, the shooter 12 m east of him, in his sight, firing.
	function chase( runChance, seconds ) {

		const bus = createBus(), world = createWorld( { groundAt, colliders } );
		world.nav = siteNav( world );
		const rules = createRules( { bus, config: { scoring: 'points', roundTime: 300 } } );
		const body = ( id, spawn ) => { const mover = createMover( { id, bus, world, start: { pos: { x: spawn.x, y: 0, z: spawn.z }, yaw: spawn.yaw ?? 0 } } ); return { id, name: id, mover, alive: true, aim: { yaw: 0, pitch: 0 }, eye: { x: 0, y: 0, z: 0 }, mannequin: { marker: null, root: null, pose() {}, eyeWorld() {}, hitCapsules: () => [] }, respawn() {} }; };
		const shooter = body( 'shooter', { x: 0, z: 10 } );
		rules.addPlayer( { id: 'shooter', team: 'shooter' } );
		const staff = createStaff( { bus, world, rules, players: [ shooter ], crew: siteZones().staff.filter( ( c ) => c.id === 'security' ), rng: mulberry32( 3 ), makeBody: ( o ) => body( o.id, o.spawn ), params: { stunTime: 0, run: { runChance } } } );
		rules.startRound(); rules.update( 5 );
		const m = staff.members[ 0 ], g = m.player.mover.state, winded = [];
		bus.on( 'staffNoticed', ( e ) => { if ( e.type === 'winded' ) winded.push( t ); } );
		m.player.mover.teleport( { x: - 12, y: 0, z: 10 }, - Math.PI / 2 ); m.brain.state.yaw = - Math.PI / 2;
		let t = 0, from = null, top = 0, last = { x: g.pos.x, z: g.pos.z };
		for ( ; t < seconds; t += 1 / 30 ) {

			// The shooter keeps 12 m ahead, east, and fires: always seen, never caught.
			shooter.mover.teleport( { x: g.pos.x + 12, y: 0, z: 10 }, 0 );
			if ( Math.round( t * 30 ) % 15 === 0 ) bus.emit( 'shotFired', { projId: t, shooterId: 'shooter', origin: { ...shooter.mover.state.pos, y: 1.4 }, velocity: { x: 0, y: 0, z: - 80 }, color: 0, t } );
			shooter.mover.step( 1 / 30, STILL ); staff.update( 1 / 30, true ); rules.update( 1 / 30 );
			if ( m.brain.state.mode === 'alert' ) from ??= { t, x: g.pos.x };
			top = Math.max( top, Math.hypot( g.pos.x - last.x, g.pos.z - last.z ) * 30 );
			last = { x: g.pos.x, z: g.pos.z };

		}

		return { m, from, moved: g.pos.x - ( from?.x ?? g.pos.x ), top, winded, t };

	}

	it( 'runs faster than his jog, and is out of breath about six seconds later', () => {

		const run = chase( 1, 12 ), plain = chase( 0, 12 );
		expect( run.from ).not.toBeNull();
		expect( plain.top ).toBeLessThan( 2.9 ); // the brain's jog: 0.6 of 3.8 m/s, a little more at a peak
		expect( run.top ).toBeGreaterThan( 3.4 ); // the mover's jog at full
		expect( run.winded ).toHaveLength( 1 );
		expect( run.winded[ 0 ] - run.from.t ).toBeGreaterThan( R.runFor - 0.5 );
		expect( run.winded[ 0 ] - run.from.t ).toBeLessThan( R.runFor + 1.5 );
		expect( plain.winded ).toHaveLength( 0 );
		expect( run.m.pace ).toBe( 'tired' );

	} );

} );
