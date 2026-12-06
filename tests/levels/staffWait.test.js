// The staff at the ways out of the supermarket's air duct (src/levels/staffWait.js, site zones.hides),
// on the real world, nav and movers: those who are after a player gone into the duct each walk to a
// way out and wait there, they catch him when he drops in front of them, and they give up after a while.
import { describe, it, expect, afterAll, vi } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createWorld } from '../../src/sim/world.js';
import { createMover } from '../../src/sim/movement.js';
import { createRules } from '../../src/sim/rules.js';
import { mulberry32 } from '../../src/sim/rng.js';
import { useSite, buildColliders, groundAt, siteNav, siteZones } from '../../src/game/field.js';
import { createStaff } from '../../src/levels/staff.js';
import { createWaits } from '../../src/levels/staffWait.js';

vi.setConfig( { testTimeout: 60000 } );

useSite( 'supermarket' );
const colliders = buildColliders( 'supermarket' ), zones = siteZones(), duct = zones.hides[ 0 ];
const STILL = { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };
const flat = ( a, b ) => Math.hypot( a.x - b.x, a.z - b.z );
const LADDER_W = duct.exits[ 0 ], GRILLE_1 = duct.exits[ 1 ];

function setup( params = {} ) {

	const bus = createBus(), world = createWorld( { groundAt, colliders } );
	world.nav = siteNav( world );
	const rules = createRules( { bus, config: { scoring: 'points', roundTime: 300 } } );
	const body = ( id, spawn ) => {

		const mover = createMover( { id, bus, world, start: { pos: { x: spawn.x, y: 0, z: spawn.z }, yaw: spawn.yaw ?? 0 } } );
		return { id, name: id, mover, alive: true, aim: { yaw: 0, pitch: 0 }, eye: { x: 0, y: 0, z: 0 }, mannequin: { marker: null, root: null, pose() {}, eyeWorld() {}, hitCapsules: () => [] }, respawn() { mover.teleport( { x: spawn.x, y: 0, z: spawn.z }, spawn.yaw ?? 0 ); } };

	};
	const shooter = body( 'shooter', { x: - 6, z: 10 } ), players = [ shooter ];
	rules.addPlayer( { id: 'shooter', team: 'shooter' } );
	const crew = zones.staff.filter( ( c ) => c.id !== 'clerk' ); // the security guard and the floor manager
	const staff = createStaff( { bus, world, rules, players, crew, rng: mulberry32( 3 ), makeBody: ( o ) => body( o.id, o.spawn ), hides: zones.hides, params } );
	rules.startRound(); rules.update( 5 );
	const log = [];
	for ( const n of [ 'playerJailed', 'staffNoticed' ] ) bus.on( n, ( e ) => log.push( { n, ...e } ) );
	const fire = () => bus.emit( 'shotFired', { projId: Math.random(), shooterId: 'shooter', origin: { ...shooter.mover.state.pos, y: 1.4 }, velocity: { x: 0, y: 0, z: - 80 }, color: 0, t: rules.time } );
	const step = ( seconds, input = STILL ) => { for ( let t = 0; t < seconds; t += 1 / 30 ) { shooter.mover.step( 1 / 30, input ); staff.update( 1 / 30, true ); rules.update( 1 / 30 ); } };
	// Both are after the shooter, as after an alarm they answered and a sight of him.
	const chase = () => { for ( const m of staff.members ) { m.target = shooter; Object.assign( m.brain.state, { mode: 'alert', notice: 1, lastSeen: { ...shooter.mover.state.pos }, unseenSince: 0 } ); } fire(); };
	const intoDuct = () => shooter.mover.teleport( { x: - 19, y: 2.2, z: - 1.7 }, - Math.PI / 2 ); // the west landing
	return { bus, rules, staff, shooter, log, fire, step, chase, intoDuct };

}

describe( 'staff at the ways out of the duct', () => {

	afterAll( () => useSite( 'field' ) );

	it( 'the site names the duct, with a way out at each ladder and under each grille, all on the nav', () => {

		const world = createWorld( { groundAt, colliders } ), nav = siteNav( world );
		expect( duct.exits ).toHaveLength( 5 );
		for ( const e of duct.exits ) expect( nav.graph.nodes.some( ( n ) => flat( n, e ) < 2.5 && nav.walkable( n, e ) ), `${ e.x } ${ e.z }` ).toBe( true );
		// The landing and the inside of the duct are in it; the shop floor under it and the ladder's foot are not.
		const waits = createWaits( { hides: zones.hides } ), at = ( x, y, z ) => { const p = { id: 'p', alive: true, mover: { state: { pos: { x, y, z } } } }; waits.update( 0, [], [ p ] ); return waits.hideOf( 'p' )?.id ?? null; };
		expect( at( - 19, 2.2, - 1.7 ) ).toBe( 'duct' );
		expect( at( 0, 2.2, - 1.7 ) ).toBe( 'duct' );
		expect( at( 0, 0, - 1.7 ) ).toBeNull();
		expect( at( - 19, 0, 1.1 ) ).toBeNull();

	} );

	it( 'each one after him takes a way out, nearest first from where he went in, walks there and waits', () => {

		const { staff, rules, shooter, log, step, chase, intoDuct } = setup();
		const [ guard, manager ] = staff.members;
		step( 0.1 ); chase(); intoDuct(); step( 0.2 );
		const exits = staff.members.map( ( m ) => m.wait?.exit );
		expect( exits ).toContain( LADDER_W );
		expect( exits ).toContain( GRILLE_1 );
		expect( log.filter( ( e ) => e.n === 'staffNoticed' && e.type === 'waiting' && e.targetId === 'shooter' ) ).toHaveLength( 2 );
		// He lies in the duct for 15 s, under the 20 s they remember him. They reach their places and stay; nobody is caught through the duct's floor.
		step( 15, { ...STILL, prone: true } );
		for ( const m of [ guard, manager ] ) {

			expect( m.wait, m.id ).not.toBeNull();
			expect( flat( m.player.mover.state.pos, m.wait.exit ), m.id ).toBeLessThan( 1.6 );
			expect( m.brain.state.mode, m.id ).toBe( 'search' );

		}

		expect( rules.isJailed( shooter.id ) ).toBe( false );

	} );

	it( 'catches him when he drops from the grille where one waits', () => {

		const { staff, rules, shooter, step, chase, intoDuct, log } = setup();
		step( 0.1 ); chase(); intoDuct();
		step( 18, { ...STILL, prone: true } ); // they walk there from their rounds, inside the 20 s they remember him
		const under = staff.members.find( ( m ) => m.wait?.exit === GRILLE_1 );
		expect( under ).toBeTruthy();
		shooter.mover.teleport( { x: GRILLE_1.x, y: 0, z: GRILLE_1.z }, 0 ); // through the first grille, to the aisle's floor
		step( 0.1 );
		expect( staff.members.every( ( m ) => m.wait === null ) ).toBe( true );
		step( 6 );
		// A guard sends him to the cell; the manager, who does not, shouts at him and calls the guard (staff.js caught).
		if ( under.jails ) expect( rules.isJailed( shooter.id ) ).toBe( true );
		else expect( log.some( ( e ) => e.type === 'scolded' && e.staffId === under.id && e.targetId === shooter.id ) ).toBe( true );

	} );

	it( 'gives up after waitMax and goes back to his round, without coming back while the player stays in', () => {

		const { staff, rules, shooter, step, chase, intoDuct } = setup( { waitMax: 12 } );
		step( 0.1 ); chase(); intoDuct();
		step( 11, { ...STILL, prone: true } );
		expect( staff.members.every( ( m ) => m.wait ) ).toBe( true );
		step( 14, { ...STILL, prone: true } );
		expect( staff.members.every( ( m ) => m.wait === null ) ).toBe( true );
		expect( staff.members.map( ( m ) => m.brain.state.mode ) ).toEqual( [ 'patrol', 'patrol' ] );
		expect( rules.isJailed( shooter.id ) ).toBe( false );

	} );

	it( 'does not move one who is not after him, or a level without hides', () => {

		const { staff, step, intoDuct } = setup();
		step( 0.1 ); intoDuct(); step( 2 );
		expect( staff.members.every( ( m ) => m.wait === null && m.brain.state.mode === 'patrol' ) ).toBe( true );
		const waits = createWaits( {} );
		const m = { target: { id: 'p' }, brain: { state: { mode: 'alert' } }, wait: null };
		waits.update( 1, [ m ], [ { id: 'p', alive: true, mover: { state: { pos: { x: 0, y: 2.2, z: - 1.7 } } } } ] );
		expect( m.wait ).toBeNull();

	} );

	it( 'waits at a mouth of a crawl bay he saw him go into, and only while he lies in it', () => {

		const world = createWorld( { groundAt, colliders } ), nav = siteNav( world );
		const bays = zones.hides.filter( ( h ) => h.prone );
		expect( bays.length ).toBeGreaterThanOrEqual( 14 );
		for ( const b of bays ) for ( const e of b.exits ) expect( nav.standable( e.x, e.z ), `${ b.id } ${ e.x } ${ e.z }` ).toBe( true );
		const { staff, rules, shooter, step, chase } = setup();
		const bay = bays[ 3 ], mid = { x: ( bay.box.x0 + bay.box.x1 ) / 2, z: ( bay.box.z0 + bay.box.z1 ) / 2 };
		step( 0.1 ); chase();
		shooter.mover.teleport( { x: mid.x, y: 0, z: mid.z }, 0 );
		step( 1, { ...STILL, prone: true } );
		expect( shooter.mover.state.posture ).toBe( 'prone' );
		const waiting = staff.members.filter( ( m ) => m.wait );
		expect( waiting.length ).toBeGreaterThanOrEqual( 1 );
		for ( const m of waiting ) expect( bay.exits ).toContain( m.wait.exit );
		step( 16, { ...STILL, prone: true } ); // the guard walks over from the front of the shop
		for ( const m of waiting ) expect( flat( m.player.mover.state.pos, m.wait.exit ), m.id ).toBeLessThan( 2.5 ); // he stands at the nav's node nearest the mouth, in the aisle
		expect( rules.isJailed( shooter.id ) ).toBe( false );

	} );

} );
