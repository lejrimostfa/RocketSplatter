// The staff of a living level (src/levels/staff.js) in the supermarket, on
// the real world, nav and movers, with bodies that only stand for the
// mannequin: a shooter gets caught and sent to the cell, a quiet player is
// left alone, a chased player is told who chases him, a ball on a staff
// member sets him on its shooter.
import { describe, it, expect, afterAll, vi } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createWorld } from '../../src/sim/world.js';
import { createMover } from '../../src/sim/movement.js';
import { createRules } from '../../src/sim/rules.js';
import { mulberry32 } from '../../src/sim/rng.js';
import { useSite, buildColliders, groundAt, siteNav, siteZones } from '../../src/game/field.js';
import { createStaff } from '../../src/levels/staff.js';

// These tests play seconds of the level on its real nav: slow on a busy machine.
vi.setConfig( { testTimeout: 30000 } );

useSite( 'supermarket' );
const colliders = buildColliders( 'supermarket' );
const STILL = { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };

function setup( params = {}, pickCrew = ( z ) => z.filter( ( c ) => c.id === 'security' ) ) {

	const bus = createBus(), world = createWorld( { groundAt, colliders } );
	world.nav = siteNav( world );
	const rules = createRules( { bus, config: { scoring: 'points', roundTime: 300 } } );
	const body = ( id, spawn ) => {

		const mover = createMover( { id, bus, world, start: { pos: { x: spawn.x, y: 0, z: spawn.z }, yaw: spawn.yaw ?? 0 } } );
		return {
			id, name: id, mover, alive: true, aim: { yaw: 0, pitch: 0 }, eye: { x: 0, y: 0, z: 0 },
			mannequin: { marker: null, root: null, pose() {}, eyeWorld() {}, hitCapsules: () => [] },
			respawn() { mover.teleport( { x: spawn.x, y: 0, z: spawn.z }, spawn.yaw ?? 0 ); },
		};

	};

	// Two combatants in the front aisle, both in the security guard's way.
	const shooter = body( 'shooter', { x: - 6, z: 10 } ), quiet = body( 'quiet', { x: 6, z: 10 } );
	const players = [ shooter, quiet ];
	for ( const p of players ) rules.addPlayer( { id: p.id, team: p.id } );
	const crew = pickCrew( siteZones().staff );
	const staff = createStaff( { bus, world, rules, players, crew, rng: mulberry32( 3 ), params, makeBody: ( o ) => body( o.id, o.spawn ) } );
	rules.startRound(); rules.update( 5 );
	const log = [];
	for ( const n of [ 'playerJailed', 'staffNoticed' ] ) bus.on( n, ( e ) => log.push( { n, ...e } ) );
	const fire = ( p ) => bus.emit( 'shotFired', { projId: Math.random(), shooterId: p.id, origin: { ...p.mover.state.pos, y: 1.4 }, velocity: { x: 0, y: 0, z: - 80 }, color: 0, t: rules.time } );
	const step = ( seconds, every = null ) => {

		const dt = 1 / 30;
		for ( let t = 0; t < seconds; t += dt ) {

			every?.( t );
			for ( const p of players ) p.mover.step( dt, STILL );
			staff.update( dt, true );
			rules.update( dt );

		}

	};

	return { bus, rules, staff, shooter, quiet, log, fire, step };

}

describe( 'staff', () => {

	afterAll( () => useSite( 'field' ) );

	it( 'catches a player who keeps firing in his sight, and sends him to the cell; the quiet one stays free', () => {

		const { rules, shooter, quiet, log, fire, step } = setup();
		let fired = 0;
		step( 25, ( t ) => { if ( t > fired && ! rules.isJailed( shooter.id ) ) { fire( shooter ); fired = t + 0.5; } } );
		const jailed = log.filter( ( e ) => e.n === 'playerJailed' );
		expect( jailed.length ).toBeGreaterThanOrEqual( 1 );
		expect( jailed[ 0 ] ).toMatchObject( { playerId: 'shooter', byId: 'security' } );
		expect( log.some( ( e ) => e.n === 'staffNoticed' && e.type === 'sawChild' && e.targetId === 'shooter' ) ).toBe( true );
		expect( jailed.some( ( e ) => e.playerId === quiet.id ) ).toBe( false );

	} );

	it( 'a worker does not send to the cell: he shouts, shoves the shooter off and calls the guard', () => {

		// The clerk starts two metres from the shooter; the guard stands at the back of the shop.
		const guard = ( z ) => ( { ...z.find( ( c ) => c.id === 'security' ), spawn: { x: 14, z: - 15, yaw: 0 }, route: [ { x: 14, z: - 15, wait: 60, face: 0 } ] } ); // at the back, out of sight: he only hears of it
		const { rules, staff, shooter, log, fire, step } = setup( {}, ( z ) => [ { ...z.find( ( c ) => c.id === 'clerk' ), spawn: { x: - 6, z: 12, yaw: 0 } }, guard( z ) ] );
		const clerk = staff.members.find( ( m ) => m.id === 'clerk' );
		expect( clerk.jails ).toBe( false );
		let fired = 0, pushed = 0;
		step( 12, ( t ) => { if ( t > fired && ! rules.isJailed( shooter.id ) ) { fire( shooter ); fired = t + 0.5; } pushed = Math.max( pushed, Math.hypot( shooter.mover.state.vel.x, shooter.mover.state.vel.z ) ); } );
		const scolded = log.filter( ( e ) => e.type === 'scolded' );
		expect( scolded.length ).toBeGreaterThanOrEqual( 1 );
		expect( scolded[ 0 ] ).toMatchObject( { staffId: 'clerk', targetId: 'shooter' } );
		expect( pushed ).toBeGreaterThan( 3 );
		expect( log.some( ( e ) => e.type === 'called' && e.staffId === 'security' && e.byId === 'clerk' && e.targetId === 'shooter' ) ).toBe( true );
		expect( log.some( ( e ) => e.n === 'playerJailed' && e.byId === 'clerk' ) ).toBe( false );

	} );

	it( 'tells a chased player who is after him, and only him', () => {

		const { staff, shooter, quiet, fire, step } = setup();
		let chased = null;
		step( 20, ( t ) => { fire( shooter ); chased ??= staff.threatFor( shooter.id, shooter.mover.state.pos ); } );
		expect( chased ).not.toBeNull();
		expect( staff.threatFor( quiet.id, quiet.mover.state.pos ) ).toBeNull();

	} );

	it( 'leaves alone a player who never fired, even right beside him', () => {

		const { staff, rules, quiet, step } = setup();
		const g = staff.members[ 0 ].player.mover.state.pos;
		quiet.mover.teleport( { x: g.x + 1.2, y: 0, z: g.z }, 0 );
		step( 6 );
		expect( rules.isJailed( quiet.id ) ).toBe( false );
		expect( staff.members[ 0 ].target ).toBeNull();

	} );

	it( 'cannot see or catch a wanted player who lies in a crawl bay, even standing at its mouth', () => {

		const { staff, rules, shooter, fire } = setup();
		const bay = colliders.find( ( c ) => c.block === 'shelfTop' && ! c.bay.full ), guard = staff.members[ 0 ];
		const PRONE = { ...STILL, prone: true };
		shooter.mover.teleport( { x: bay.center.x, y: 0, z: bay.center.z }, 0 );
		for ( let t = 0; t < 2; t += 1 / 30 ) shooter.mover.step( 1 / 30, PRONE );
		expect( shooter.mover.state.posture ).toBe( 'prone' );
		// The guard stands in the aisle, 0.6 m from the bay's east mouth, facing it. The player just fired.
		guard.player.mover.teleport( { x: bay.center.x + bay.half.x + 0.6, y: 0, z: bay.center.z }, Math.PI / 2 );
		guard.brain.state.yaw = Math.PI / 2;
		fire( shooter );
		let saw = false;
		for ( let t = 0; t < 6; t += 1 / 30 ) {

			shooter.mover.step( 1 / 30, PRONE );
			staff.update( 1 / 30, true );
			rules.update( 1 / 30 );
			saw ||= guard.brain.state.mode === 'alert';

		}

		expect( saw ).toBe( false );
		expect( rules.isJailed( shooter.id ) ).toBe( false );

	} );

	it( 'is a target: a ball stops him for 3 s, scores nothing, and he catches nobody meanwhile', () => {

		const { bus, rules, staff, shooter, quiet, log, step } = setup();
		const m = staff.members[ 0 ], hits = [];
		bus.on( 'staffHit', ( e ) => hits.push( e ) );
		const ball = () => bus.emit( 'paintballImpact', { projId: Math.random(), shooterId: shooter.id, playerId: m.id, outcome: 'break', point: { x: 0, y: 1, z: 10 }, bodyPart: 'torso', t: 0 } );
		step( 0.1 ); // the round is live for the staff
		// The shooter stands on him: without the hit he would be caught at once.
		const g = m.player.mover.state.pos;
		shooter.mover.teleport( { x: g.x, y: 0, z: g.z - 0.8 }, 0 );
		ball(); ball(); // the second ball lands on a man already stopped
		expect( hits ).toHaveLength( 1 );
		expect( hits[ 0 ] ).toMatchObject( { staffId: 'security', shooterId: 'shooter', seconds: 3, points: 0 } );
		expect( rules.scores().shooter ).toBe( 0 );
		const at = { x: g.x, z: g.z };
		step( 2.8 );
		expect( rules.isJailed( shooter.id ) ).toBe( false );
		expect( Math.hypot( g.x - at.x, g.z - at.z ) ).toBeLessThan( 0.05 );
		expect( staff.threatFor( shooter.id, shooter.mover.state.pos ) ).toBeNull();
		// Back on his feet he goes for the shooter, who has stepped 5 m away. A second hit stops him again.
		shooter.mover.teleport( { x: g.x + 5, y: 0, z: g.z }, 0 );
		step( 0.4 );
		expect( m.stunned ).toBe( 0 );
		expect( m.target ).toBe( shooter );
		ball();
		expect( hits[ 1 ] ).toMatchObject( { points: 0 } );
		expect( rules.scores().shooter ).toBe( 0 );
		expect( rules.scores()[ quiet.id ] ).toBe( 0 );
		step( 12 );
		expect( log.some( ( e ) => e.n === 'playerJailed' && e.playerId === 'shooter' ) ).toBe( true );

	} );

	it( 'is no target where the level says so (stunTime 0: the training course)', () => {

		const { bus, rules, staff, shooter, step } = setup( { stunTime: 0 } );
		const m = staff.members[ 0 ], hits = [];
		bus.on( 'staffHit', ( e ) => hits.push( e ) );
		step( 0.1 );
		bus.emit( 'paintballImpact', { projId: 1, shooterId: shooter.id, playerId: m.id, outcome: 'break', point: { x: 0, y: 1, z: 10 }, bodyPart: 'torso', t: 0 } );
		expect( hits ).toHaveLength( 0 );
		expect( m.stunned ).toBe( 0 );
		expect( rules.scores().shooter ).toBe( 0 );

	} );

	it( 'is posed with empty hands', () => {

		const { staff, step } = setup();
		const seen = [];
		staff.members[ 0 ].player.mannequin.pose = ( st, dt, o ) => seen.push( o.unarmed );
		step( 0.1 );
		expect( seen.length ).toBeGreaterThan( 0 );
		expect( seen.every( Boolean ) ).toBe( true );

	} );

	it( 'turns on whoever hits him with a ball', () => {

		const { bus, staff, quiet } = setup();
		const m = staff.members[ 0 ];
		bus.emit( 'paintballImpact', { projId: 1, shooterId: quiet.id, playerId: m.id, outcome: 'break', point: { x: 0, y: 1, z: 10 }, bodyPart: 'torso', t: 0 } );
		expect( m.target ).toBe( quiet );
		expect( m.brain.state.notice ).toBe( 1 );

	} );

	it( 'forgets a shooter he has not seen for 20 s: he gives up, and the 3 m rule no longer holds', () => {

		const { staff, shooter, fire, step, rules } = setup();
		const m = staff.members[ 0 ], g = m.player.mover.state.pos;
		step( 0.1 );
		// One shot in the guard's sight, then the shooter is out of it, behind the shop's back wall.
		shooter.mover.teleport( { x: g.x, y: 0, z: g.z - 6 }, 0 );
		fire( shooter ); step( 0.5 );
		expect( m.target ).toBe( shooter );
		shooter.mover.teleport( { x: - 17.1, y: 0, z: - 30 }, 0 );
		step( 21 );
		expect( m.target ).toBeNull();
		// He walks by the guard: he is not caught.
		shooter.mover.teleport( { x: m.player.mover.state.pos.x + 1.5, y: 0, z: m.player.mover.state.pos.z }, 0 );
		step( 3 );
		expect( rules.isJailed( shooter.id ) ).toBe( false );
		// He fires again: wanted again.
		fire( shooter ); step( 3 );
		expect( rules.isJailed( shooter.id ) ).toBe( true );

	} );

} );
