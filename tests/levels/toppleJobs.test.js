// A shelf pushed over in the supermarket, end to end (src/levels/toppleWire.js, toppleJobs.js), on the
// real world, nav, staff and crowd: the goods are thrown, the run rests on the next one, the shoppers
// keep out of the aisles, the staff walk over, stand each run up and put every pack back.
import { describe, it, expect, afterAll, vi } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createWorld } from '../../src/sim/world.js';
import { createMover } from '../../src/sim/movement.js';
import { createRules } from '../../src/sim/rules.js';
import { mulberry32 } from '../../src/sim/rng.js';
import { useSite, buildColliders, groundAt, siteNav, siteZones } from '../../src/game/field.js';
import { createLife } from '../../src/levels/life.js';
import { createProducts } from '../../src/levels/products.js';
import { createToppleWire } from '../../src/levels/toppleWire.js';

vi.setConfig( { testTimeout: 120000 } );
const STILL = { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };

function setup( { you = { x: 0, z: 19 }, jobs = {} } = {} ) {

	useSite( 'supermarket' );
	const colliders = buildColliders( 'supermarket' ), bus = createBus(), world = createWorld( { groundAt, colliders } );
	world.nav = siteNav( world );
	const rules = createRules( { bus, config: { scoring: 'points', roundTime: 900 } } ), rng = mulberry32( 9 );
	const body = ( id, s, local = false ) => { const mover = createMover( { id, bus, world, start: { pos: { x: s.x, y: 0, z: s.z }, yaw: s.yaw ?? 0 } } ); return { id, name: id, local, side: id, mover, alive: true, aim: { yaw: 0, pitch: 0 }, eye: {}, mannequin: { marker: null, root: null, pose() {}, eyeWorld() {}, hitCapsules: () => [] }, respawn() {} }; };
	const me = body( 'you', you, true ), rival = body( 'bot1', { x: 0, z: 30 } ), players = [ me, rival ];
	for ( const p of players ) rules.addPlayer( { id: p.id, team: p.id } );
	const products = createProducts( { colliders, rng: mulberry32( 17 ) } );
	const life = createLife( { bus, world, rules, players, zones: siteZones(), scene: null, rng: mulberry32( 4 ), makeBody: ( o ) => body( o.id, o.spawn ) } );
	const wire = createToppleWire( { bus, colliders, products, bodies: players, rng, params: { jobs } } );
	wire.life( life );
	rules.startRound(); rules.update( 5 );
	const log = [];
	for ( const n of [ 'shelfToppled', 'shelfLanded', 'shelfRaised', 'shelfRestocked', 'playerJailed' ] ) bus.on( n, ( e ) => log.push( { n, ...e } ) );
	let input = STILL;
	const step = ( seconds, each = null ) => { for ( let t = 0; t < seconds; t += 1 / 30 ) { each?.( t ); me.mover.step( 1 / 30, input ); rival.mover.step( 1 / 30, STILL ); wire.update( 1 / 30, true ); life.update( 1 / 30, true ); products.step( 1 / 30, rng ); rules.update( 1 / 30 ); } };
	return { bus, world, colliders, rules, products, life, wire, me, rival, log, step, keys: ( k ) => { input = { ...STILL, ...k }; } };

}

describe( 'a shelf pushed over in the supermarket', () => {

	afterAll( () => useSite( 'field' ) );

	it( 'goes over when the player runs into it, and not when he walks up and touches it', () => {

		const r0 = setup().wire.topples.get( 'shelfS3' );
		// A run at it: the aisle is 2.2 m wide, so he comes down it at a slant, sprinting, and meets its west face.
		const a = setup(), slant = - Math.PI / 2 - 1.05; // east and south
		a.me.mover.teleport( { x: r0.x - 2.4, y: 0, z: r0.z - 3.4 }, slant );
		a.keys( { yaw: slant, moveZ: 1, sprint: true } );
		a.step( 3 );
		const first = a.log.find( ( e ) => e.n === 'shelfToppled' );
		expect( first ).toMatchObject( { runId: 'shelfS3', byId: 'you', dir: 1, knockedBy: null } );
		// A walk up to it and a touch: nothing. Leaning on it for a second and a half: over.
		const b = setup();
		b.me.mover.teleport( { x: r0.x - 1.4, y: 0, z: r0.z }, - Math.PI / 2 );
		b.keys( { yaw: - Math.PI / 2, moveZ: 0.45 } );
		b.step( 1.0 );
		expect( b.log.filter( ( e ) => e.n === 'shelfToppled' ) ).toHaveLength( 0 );
		b.step( 1.6 );
		expect( b.log.find( ( e ) => e.n === 'shelfToppled' ) ).toMatchObject( { runId: 'shelfS3', byId: 'you', dir: 1 } );

	} );

	it( 'throws its goods the way it falls, rests on the next run, wakes the staff and empties the aisles of shoppers', () => {

		const { wire, products, life, log, step } = setup(), r = wire.topples.get( 'shelfN4' );
		const had = r.pieces.flatMap( ( c ) => products.of( c.id ) ).length;
		expect( had ).toBeGreaterThan( 250 );
		wire.topples.push( 'shelfN4', 1, 'you' );
		step( 6 );
		expect( log.filter( ( e ) => e.n === 'shelfToppled' ).map( ( e ) => e.runId ) ).toEqual( [ 'shelfN4' ] );
		expect( log.filter( ( e ) => e.n === 'shelfLanded' ) ).toHaveLength( 1 );
		const off = r.pieces.flatMap( ( c ) => products.of( c.id ) );
		expect( off.every( ( p ) => p.state !== 'shelf' ) ).toBe( true );
		// Thrown east, the way it fell, the high ones farthest: most lie east of where the run stood, none west of it.
		expect( off.filter( ( p ) => p.x > r.x ).length / off.length ).toBeGreaterThan( 0.7 );
		expect( off.every( ( p ) => p.x > r.x - 0.7 ) ).toBe( true );
		expect( Math.max( ...off.map( ( p ) => p.x ) ) ).toBeGreaterThan( r.x + 1.5 );
		// The staff heard it: none is on a quiet round. The pusher is wanted.
		expect( life.staff.members.some( ( m ) => m.brain.state.mode !== 'patrol' || m.job ) ).toBe( true );
		// No shopper stands where a run lies, and none is walking to a node there.
		step( 4 );
		for ( const a of life.crowd.agents ) expect( wire.topples.blocked( a.x, a.z ), a.id ).toBe( false );

	} );

	it( 'is stood up by a staff member from the cross aisle, then restocked pack by pack until none is missing', () => {

		const { wire, products, life, log, step, me } = setup( { jobs: { restockEvery: 0.05 } } ), r = wire.topples.get( 'shelfN6' );
		me.mover.teleport( { x: 0, y: 0, z: 35 }, 0 ); // out on the car park: nobody to chase
		wire.topples.push( 'shelfN6', 1, null );
		step( 3 );
		expect( r.state ).toBe( 'down' );
		expect( wire.jobs.jobs.has( 'shelfN6' ) ).toBe( true );
		const missing = () => r.pieces.flatMap( ( c ) => products.of( c.id ) ).filter( ( p ) => p.state !== 'shelf' ).length, at0 = missing();
		// Somebody takes the job, walks to an end of the run and lifts it.
		let raisedAt = null, t = 0, worker = null, seenBusy = false, counts = [];
		step( 110, () => { t += 1 / 30; worker ??= life.staff.members.find( ( m ) => m.job ); seenBusy ||= life.staff.members.some( ( m ) => m.busy ); if ( raisedAt === null && r.state === 'up' ) raisedAt = t; if ( Math.round( t * 30 ) % 30 === 0 ) counts.push( missing() ); } );
		expect( worker ).toBeTruthy();
		expect( seenBusy ).toBe( true );
		expect( raisedAt ).not.toBeNull();
		expect( log.some( ( e ) => e.n === 'shelfRaised' && e.runId === 'shelfN6' ) ).toBe( true );
		// The packs come back one after the other, never more than a few a second, and in the end all of them.
		const drops = counts.slice( 1 ).map( ( c, i ) => counts[ i ] - c );
		expect( Math.max( ...drops ) ).toBeLessThanOrEqual( 2 * 20 + 2 ); // two pairs of hands, a pack each every 0.05 s here
		expect( drops.filter( ( d ) => d > 0 ).length ).toBeGreaterThan( 3 );
		expect( at0 ).toBeGreaterThan( 250 );
		expect( missing() ).toBe( 0 );
		expect( log.some( ( e ) => e.n === 'shelfRestocked' && e.runId === 'shelfN6' ) ).toBe( true );
		expect( wire.jobs.jobs.size ).toBe( 0 );
		expect( life.staff.members.every( ( m ) => ! m.job && ! m.busy ) ).toBe( true );
		expect( products.loose ).toBe( 0 );

	} );

	it( 'is pushed by a bot that stands at it when a rival is in the aisle behind, and not when the aisle is empty', () => {

		const { wire, me, rival, log, step } = setup(), r = wire.topples.get( 'shelfS2' );
		// The bot at the run's west face, the player far away: nothing in 20 s.
		rival.mover.teleport( { x: r.x - r.halfX - 0.5, y: 0, z: r.z + 1 }, - Math.PI / 2 );
		me.mover.teleport( { x: 0, y: 0, z: 35 }, 0 );
		step( 20 );
		expect( log.filter( ( e ) => e.n === 'shelfToppled' ) ).toHaveLength( 0 );
		// The player steps into the aisle east of it: the bot sends the run over onto him, within a few tries.
		me.mover.teleport( { x: r.x + r.halfX + 1.1, y: 0, z: r.z - 1 }, 0 );
		let under = null; // where he is a moment after it lands: later the staff stand the run up and he gets up
		step( 30, () => { if ( under === null && log.some( ( e ) => e.n === 'shelfLanded' && e.runId === 'shelfS2' ) ) under = { x: me.mover.state.pos.x, y: me.mover.state.pos.y, posture: me.mover.state.posture }; } );
		expect( log.find( ( e ) => e.n === 'shelfToppled' ) ).toMatchObject( { runId: 'shelfS2', byId: 'bot1', dir: 1 } );
		// He was where it fell: it rests on the next run over him, and he lies on the floor in the room along that run's face.
		const landed = log.find( ( e ) => e.n === 'shelfLanded' && e.runId === 'shelfS2' ), k = wire.topples.shape( r );
		expect( landed.under ).toContain( 'you' );
		expect( under.y ).toBeCloseTo( 0, 2 );
		expect( under.posture ).toBe( 'prone' );
		expect( ( under.x - k.foot ) * k.dir ).toBeGreaterThan( k.crawl );
		expect( ( under.x - k.foot ) * k.dir ).toBeLessThan( k.contact );

	} );

	it( 'puts back what balls knocked off a run that stands, even while a fight goes on at the other end of the shop', () => {

		const { wire, products, life, bus, log, step, me } = setup( { jobs: { restockEvery: 0.05 } } ), r = wire.topples.get( 'shelfS1' ), rng = mulberry32( 2 );
		me.mover.teleport( { x: 20, y: 0, z: - 33 }, 0 ); // the yard, 40 m from that shelf
		// Three balls knock packs off its east face.
		for ( const dz of [ - 2, 0, 2 ] ) products.burst( r.pieces[ 0 ].id, { x: r.x + r.halfX, y: 1.0, z: r.pieces[ 0 ].center.z + dz * 0.5 }, rng, 0xff0000, { x: - 70, y: 0, z: 0 } );
		const missing = () => r.pieces.flatMap( ( c ) => products.of( c.id ) ).filter( ( p ) => p.state !== 'shelf' ).length, at0 = missing();
		expect( at0 ).toBeGreaterThan( 4 );
		// Shots every second in the yard, the whole time: the staff are never on a quiet round.
		let worker = null;
		step( 90, ( t ) => { if ( Math.round( t * 30 ) % 30 === 0 ) bus.emit( 'shotFired', { projId: t, shooterId: 'bot1', origin: { x: 20, y: 1.4, z: - 30 }, velocity: { x: 0, y: 0, z: - 80 }, color: 0, t } ); worker ??= life.staff.members.find( ( m ) => m.job?.run === 'shelfS1' && m.busy ); } );
		expect( worker ).toBeTruthy();
		expect( r.state ).toBe( 'up' ); // it never fell: there was nothing to lift
		expect( missing() ).toBe( 0 );
		expect( log.some( ( e ) => e.n === 'shelfRestocked' && e.runId === 'shelfS1' ) ).toBe( true );
		expect( log.some( ( e ) => e.n === 'shelfRaised' ) ).toBe( false );

	} );

	it( 'leaves the job when a shooter shows up, and a new round stands everything up', () => {

		const { wire, life, step, me, bus, rules } = setup(), r = wire.topples.get( 'shelfN6' );
		me.mover.teleport( { x: 0, y: 0, z: 35 }, 0 );
		wire.topples.push( 'shelfN6', 1, null );
		let worker = null;
		step( 40, () => { worker ??= life.staff.members.find( ( m ) => m.busy ); } );
		expect( worker ).toBeTruthy();
		// The player fires three metres in front of him.
		const w = worker.player.mover.state.pos, yaw = worker.busy?.yaw ?? worker.brain.state.yaw;
		me.mover.teleport( { x: w.x - Math.sin( yaw ) * 3, y: 0, z: w.z - Math.cos( yaw ) * 3 }, 0 );
		let left = false;
		step( 6, ( t ) => { if ( Math.round( t * 30 ) % 15 === 0 ) bus.emit( 'shotFired', { projId: t, shooterId: 'you', origin: { ...me.mover.state.pos, y: 1.4 }, velocity: { x: 0, y: 0, z: - 80 }, color: 0, t } ); left ||= ! worker.busy && [ 'suspicious', 'alert', 'scold' ].includes( worker.brain.state.mode ); } );
		expect( left ).toBe( true );
		wire.reset();
		expect( wire.topples.runs.every( ( k ) => k.state === 'up' ) ).toBe( true );
		expect( wire.jobs.jobs.size ).toBe( 0 );
		expect( life.staff.members.every( ( m ) => ! m.job && ! m.busy ) ).toBe( true );
		void rules; void r;

	} );

} );
