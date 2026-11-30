// The temple walked by the real mover (sim/movement.js) and by a real bot
// (ai/bot.js with ai/waypoints.js): into and out of the pool, up the ramp,
// stopped at its top, and a rival that leaves the gallery for the corridor.
import { describe, it, expect } from 'vitest';
import { buildTempleColliders, createTempleNav, groundAt, templeZone, alongCorridor, fromGallery, TEMPLE_SPAWNS, POOL_LEDGE, RAMP, ROOM } from '../../src/game/temple.js';
import { createWorld } from '../../src/sim/world.js';
import { createMover } from '../../src/sim/movement.js';
import { createBot } from '../../src/ai/bot.js';
import { createBus } from '../../src/core/bus.js';

const dt = 1 / 120;
const world = createWorld( { groundAt, colliders: buildTempleColliders() } );
const IDLE = { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };

function body( pos, yaw ) {

	const bus = createBus(), log = [];
	for ( const t of [ 'vaultStarted', 'vaultEnded' ] ) bus.on( t, ( e ) => log.push( { type: t, ...e } ) );
	const mover = createMover( { id: 'p1', bus, world, start: { pos, yaw } } );
	mover.teleport( pos, yaw );
	return { mover, log, s: mover.state };

}

function run( mover, seconds, inp, until ) {

	for ( let i = 0, n = Math.round( seconds / dt ); i < n; i ++ ) {

		mover.step( dt, typeof inp === 'function' ? inp( i ) : inp );
		if ( until && until( mover.state ) ) return true;

	}

	return false;

}

const vaultOnce = ( b, yaw ) => run( b.mover, 3, ( i ) => ( { ...IDLE, yaw, vault: i < 2 } ), ( s ) => b.log.some( ( e ) => e.type === 'vaultEnded' ) && s.mode === 'ground' );

describe( 'the pool, walked', () => {

	it( 'vaults over the curb onto the ledge, then out again', () => {

		// On the hall floor facing the pool's middle (yaw 0 looks along -Z).
		const b = body( { x: 0, y: 0, z: 10.3 }, 0 );
		expect( vaultOnce( b, 0 ) ).toBe( true );
		expect( b.log[ 0 ] ).toMatchObject( { type: 'vaultStarted', kind: 'vault' } );
		expect( b.s.pos.y ).toBeCloseTo( POOL_LEDGE.top, 6 );
		expect( b.s.pos.z ).toBeLessThan( 9 );
		// Turned round on the ledge: over the curb and back on the hall floor.
		b.log.length = 0;
		run( b.mover, 0.5, { ...IDLE, yaw: Math.PI } );
		expect( vaultOnce( b, Math.PI ) ).toBe( true );
		expect( b.s.pos.y ).toBeCloseTo( 0, 6 );
		expect( b.s.pos.z ).toBeGreaterThan( 9.5 );

	} );

	it( 'climbs from the pool\'s floor onto the ledge', () => {

		const b = body( { x: 0, y: - 1.2, z: 7.6 }, Math.PI );
		expect( b.s.pos.y ).toBeCloseTo( - 1.2, 6 );
		// Pressed against the ledge, the vault key climbs it.
		run( b.mover, 0.6, { ...IDLE, yaw: Math.PI, moveZ: 0.5 } );
		expect( vaultOnce( b, Math.PI ) ).toBe( true );
		expect( b.log[ 0 ] ).toMatchObject( { type: 'vaultStarted', kind: 'climb' } );
		expect( b.s.pos.y ).toBeCloseTo( POOL_LEDGE.top, 6 );

	} );

	it( 'climbs from the pool\'s floor onto the fountain\'s plinth, crouched under the bowl', () => {

		// In the pool, 2 m south of the fountain, facing it (yaw 0 looks along -Z).
		const b = body( { x: 0, y: - 1.2, z: 2 }, 0 );
		run( b.mover, 0.6, { ...IDLE, moveZ: 0.5 } );
		expect( vaultOnce( b, 0 ) ).toBe( true );
		expect( b.log[ 0 ] ).toMatchObject( { type: 'vaultStarted', kind: 'climb' } );
		expect( b.s.pos.y ).toBeCloseTo( - 1.2 + 1.32, 6 );
		// Standing up is wanted, but the bowl holds the body down.
		run( b.mover, 0.5, IDLE );
		expect( b.s.posture ).toBe( 'crouch' );
		expect( b.s.postureBlocked ).toBe( 'stand' );

	} );

	it( 'stops a walker at the curb: it is no step', () => {

		const b = body( { x: 0, y: 0, z: 11 }, 0 );
		run( b.mover, 2, { ...IDLE, moveZ: 1 } );
		expect( b.s.pos.y ).toBe( 0 );
		expect( b.s.pos.z ).toBeGreaterThan( 9.5 );

	} );

} );

describe( 'the ramp, walked', () => {

	it( 'takes a walker up the first flight to the first landing', () => {

		const foot = fromGallery( RAMP.east, 12.2 );
		const b = body( { ...foot, y: 0 }, 0 );
		const up = run( b.mover, 12, { ...IDLE, moveZ: 1 }, ( s ) => s.pos.z < fromGallery( 0, - 11 ).z );
		expect( up ).toBe( true );
		expect( b.s.pos.y ).toBeCloseTo( RAMP.y1, 6 );

	} );

	it( 'keeps a walker on the top landing: the spiral is closed', () => {

		const l3 = fromGallery( 12.0, - 11.4 );
		const b = body( { ...l3, y: ROOM.H }, Math.PI / 2 );
		expect( b.s.pos.y ).toBeCloseTo( ROOM.H, 6 );
		run( b.mover, 3, { ...IDLE, yaw: Math.PI / 2, moveZ: 1 } ); // west
		expect( b.s.pos.y ).toBeCloseTo( ROOM.H, 6 );
		expect( b.s.pos.x ).toBeGreaterThan( fromGallery( RAMP.east - RAMP.width / 2, 0 ).x );
		run( b.mover, 3, { ...IDLE, yaw: 0, moveZ: 1 } ); // north
		expect( b.s.pos.y ).toBeCloseTo( ROOM.H, 6 );

	} );

} );

describe( 'a rival in the temple', () => {

	it( 'leaves the gallery through its door and comes down the corridor', () => {

		world.nav = createTempleNav( world );
		const spawn = TEMPLE_SPAWNS.away[ 0 ];
		const mover = createMover( { id: 'bot1', bus: createBus(), world, start: { pos: { x: spawn.x, y: 0, z: spawn.z }, yaw: spawn.yaw } } );
		mover.teleport( { x: spawn.x, z: spawn.z }, spawn.yaw );
		const bot = createBot( { id: 'bot1', team: 'away', world } );
		const step = 1 / 60, zones = new Set();
		let deepest = - Infinity;
		for ( let i = 0; i < 60 * 45; i ++ ) {

			const out = bot.think( step, mover.state, { t: i * step, enemies: [], allies: [], nearMisses: 0 } );
			mover.step( step, out.input );
			const p = mover.state.pos;
			zones.add( templeZone( p.x, p.z ) );
			const s = alongCorridor( p.x, p.z );
			if ( s !== null ) deepest = Math.max( deepest, - s );

		}

		delete world.nav;
		// It went through the stub into the U, towards the baths.
		expect( zones.has( 'corridor' ) ).toBe( true );
		expect( deepest ).toBeGreaterThan( - 60 );

	} );

} );
