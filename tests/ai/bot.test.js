import { describe, it, expect } from 'vitest';
import { createBot } from '../../src/ai/bot.js';
import { makeRng, BOT_DEFAULTS } from '../../src/ai/botParams.js';
import { spotBlocks } from '../../src/ai/cover.js';
import { box, createMockWorld, enemy, makeSelf, stepMover, worldMove } from './mockWorld.js';

const DEG = Math.PI / 180;

/** Runs a bot for `seconds` with a fixed perception. Returns the frames. */
function run( bot, self, perceive, seconds, dt = 0.02, t0 = 0, move = false ) {

	const frames = [];
	const n = Math.round( seconds / dt );
	for ( let i = 0; i < n; i ++ ) {

		const t = t0 + i * dt;
		const out = bot.think( dt, self, { t, enemies: [], allies: [], nearMisses: 0, ...perceive( t, i ) } );
		frames.push( { t, ...out } );
		if ( move ) stepMover( self, out.input, dt );

	}

	return frames;

}

describe( 'bot perception and fire', () => {

	it( 'never fires without line of sight', () => {

		const world = createMockWorld( [ box( 'wall', 0, 1, - 5, 3, 1, 0.3 ) ] );
		world.setPlayer( 'e1', { x: 0, y: 0, z: - 15 } );
		const bot = createBot( { id: 'b1', team: 'red', world, rng: makeRng( 1 ) } );
		const frames = run( bot, makeSelf( 0, 0 ), () => ( { enemies: [ enemy( 'e1', 0, - 15 ) ] } ), 4 );
		expect( frames.every( ( f ) => f.fire === null ) ).toBe( true );
		expect( frames.every( ( f ) => f.debug.visible === false ) ).toBe( true );

	} );

	it( 'fires after the reaction time once it sees an enemy', () => {

		for ( const seed of [ 1, 2, 3, 4, 5 ] ) {

			const world = createMockWorld();
			world.setPlayer( 'e1', { x: 0, y: 0, z: - 20 } );
			const bot = createBot( { id: 'b1', team: 'red', world, rng: makeRng( seed ) } );
			const frames = run( bot, makeSelf( 0, 0 ), () => ( { enemies: [ enemy( 'e1', 0, - 20 ) ] } ), 2 );
			const first = frames.find( ( f ) => f.fire );
			expect( first ).toBeTruthy();
			expect( first.t ).toBeGreaterThanOrEqual( BOT_DEFAULTS.reactionMin );
			expect( first.t ).toBeLessThanOrEqual( BOT_DEFAULTS.reactionMax + 0.1 );
			// The shot goes toward the enemy.
			expect( first.fire.dir.z ).toBeLessThan( - 0.99 );

		}

	} );

	it( 'respects the rate of fire cap', () => {

		const world = createMockWorld();
		world.setPlayer( 'e1', { x: 0, y: 0, z: - 20 } );
		const bot = createBot( { id: 'b1', team: 'red', world, rng: makeRng( 7 ) } );
		const frames = run( bot, makeSelf( 0, 0 ), () => ( { enemies: [ enemy( 'e1', 0, - 20 ) ] } ), 6, 0.01 );
		const shots = frames.filter( ( f ) => f.fire ).map( ( f ) => f.t );
		expect( shots.length ).toBeGreaterThan( 5 );
		for ( let i = 1; i < shots.length; i ++ ) expect( shots[ i ] - shots[ i - 1 ] ).toBeGreaterThanOrEqual( 1 / 5.5 - 1e-6 );
		expect( shots.length ).toBeLessThanOrEqual( Math.ceil( 6 * 5.5 ) );

	} );

	it( 'limits the aim turn rate', () => {

		const world = createMockWorld();
		world.setPlayer( 'e1', { x: 0, y: 0, z: 20 } );
		const bot = createBot( { id: 'b1', team: 'red', world, rng: makeRng( 3 ) } );
		const self = makeSelf( 0, 0 );
		const per = { t: 0, enemies: [ enemy( 'e1', 0, 20 ) ], allies: [], nearMisses: 0 };
		// The enemy is behind: out of the cone, the bot first hears a shot.
		const out = bot.think( 0.1, self, { ...per, sounds: [ { type: 'shot', sourceId: 'e1', pos: { x: 0, y: 1.4, z: 20 } } ] } );
		expect( Math.abs( out.input.yaw ) ).toBeLessThanOrEqual( 24 * DEG + 1e-9 );
		expect( out.fire ).toBeNull();
		let yaw = out.input.yaw, fired = false;
		for ( let i = 1; i <= 20; i ++ ) {

			const o = bot.think( 0.1, self, { ...per, t: i * 0.1 } );
			expect( Math.abs( o.input.yaw - yaw ) ).toBeLessThanOrEqual( 24 * DEG + 1e-9 );
			yaw = o.input.yaw;
			if ( o.fire ) fired = true;

		}

		expect( Math.abs( Math.abs( yaw ) - Math.PI ) ).toBeLessThan( 0.05 );
		expect( fired ).toBe( true );

	} );

	it( 'holds fire when an ally stands on the line', () => {

		const world = createMockWorld();
		world.setPlayer( 'e1', { x: 0, y: 0, z: - 20 } );
		const bot = createBot( { id: 'b1', team: 'red', world, rng: makeRng( 2 ) } );
		const frames = run( bot, makeSelf( 0, 0 ), () => ( {
			enemies: [ enemy( 'e1', 0, - 20 ) ],
			allies: [ { id: 'a1', pos: { x: 0.3, y: 0, z: - 10 }, alive: true } ],
		} ), 3 );
		expect( frames.some( ( f ) => f.fire ) ).toBe( false );
		expect( frames.some( ( f ) => f.debug.why === 'ally' ) ).toBe( true );

	} );

	it( 'remembers only the last seen position of a hidden enemy', () => {

		const world = createMockWorld( [ box( 'wall', 0, 1, - 5, 3, 1, 0.3 ) ] );
		const bot = createBot( { id: 'b1', team: 'red', world, rng: makeRng( 4 ) } );
		const self = makeSelf( 0, 0 );
		world.setPlayer( 'e1', { x: 8, y: 0, z: - 10 } );
		bot.think( 0.05, self, { t: 0, enemies: [ enemy( 'e1', 8, - 10 ) ], allies: [], nearMisses: 0 } );
		// The enemy moves behind the wall.
		world.setPlayer( 'e1', { x: 0, y: 0, z: - 12 } );
		const out = bot.think( 0.05, self, { t: 0.05, enemies: [ enemy( 'e1', 0, - 12 ) ], allies: [], nearMisses: 0 } );
		expect( out.debug.visible ).toBe( false );
		expect( out.debug.knownPos ).toEqual( { x: 8, y: 0, z: - 10 } );

	} );

	it( 'comes up on the sight only once turned toward the target, and not at a jog', () => {

		const world = createMockWorld();
		world.setPlayer( 'e1', { x: 0, y: 0, z: 20 } );
		const bot = createBot( { id: 'b1', team: 'red', world, rng: makeRng( 3 ) } );
		const self = makeSelf( 0, 0 );
		const per = ( t ) => ( { t, enemies: [ enemy( 'e1', 0, 20 ) ], allies: [], nearMisses: 0 } );
		// Behind it: the bot does not see it, but hears a shot, then turns 180
		// degrees at 240 degrees per second and sees it.
		const frames = [];
		const shot = { type: 'shot', sourceId: 'e1', pos: { x: 0, y: 1.4, z: 20 } };
		for ( let i = 0; i < 60; i ++ ) frames.push( bot.think( 0.02, self, { ...per( i * 0.02 ), sounds: i === 0 ? [ shot ] : [] } ) );
		const first = frames.findIndex( ( f ) => f.sight );
		expect( first ).toBeGreaterThan( 0 );
		const off = Math.abs( Math.abs( frames[ first ].input.yaw ) - Math.PI ) / DEG;
		expect( off ).toBeLessThan( BOT_DEFAULTS.sightStartDeg );
		expect( frames.slice( 0, first ).some( ( f ) => Math.abs( Math.abs( f.input.yaw ) - Math.PI ) / DEG > 90 ) ).toBe( true );
		// It stays up, and drops at a jog.
		expect( frames.slice( first ).every( ( f ) => f.sight ) ).toBe( true );
		self.speed = 3.8;
		expect( bot.think( 0.02, self, per( 1.2 ) ).sight ).toBe( false );
		self.speed = 2.8; // under the keep limit, over the start limit: stays down
		expect( bot.think( 0.02, self, per( 1.22 ) ).sight ).toBe( false );
		self.speed = 1;
		expect( bot.think( 0.02, self, per( 1.24 ) ).sight ).toBe( true );

	} );

} );

describe( 'bot tactics', () => {

	const field = () => {

		const world = createMockWorld( [
			box( 'tall', 0, 0.8, - 4, 1.5, 0.8, 0.3 ), // 1.6 m wall: blocks a crouched eye
			box( 'low', 5, 0.25, 1, 0.5, 0.25, 0.5 ), // 0.5 m block: does not
		] );
		world.setPlayer( 'e1', { x: 0, y: 0, z: - 20 } );
		return world;

	};

	it( 'chooses a cover spot that blocks the threat and runs to it', () => {

		const world = field();
		const bot = createBot( { id: 'b1', team: 'red', world, rng: makeRng( 9 ) } );
		const self = makeSelf( 4, 2 );
		const out = bot.think( 0.02, self, { t: 0, enemies: [ enemy( 'e1', 0, - 20 ) ], allies: [], nearMisses: 0 } );
		const spot = bot.state.spot;
		expect( spot ).toBeTruthy();
		expect( spot.colliderId ).toBe( 'tall' );
		expect( spotBlocks( world, spot, { x: 0, y: 1.28, z: - 20 }, 1.0, 'b1' ) ).toBe( true );
		expect( out.debug.mode ).toBe( 'advance' );

		// Let it run with a simple mover. It sprints, does not fire while sprinting, and arrives.
		const frames = run( bot, self, ( t ) => ( { enemies: [ enemy( 'e1', 0, - 20 ) ] } ), 3, 0.02, 0.02, true );
		const toSpot = { x: spot.x - 4, z: spot.z - 2 };
		const m = worldMove( frames[ 0 ].input );
		expect( m.x * toSpot.x + m.z * toSpot.z ).toBeGreaterThan( 0 );
		expect( frames.slice( 0, 10 ).every( ( f ) => f.input.sprint && ! f.fire ) ).toBe( true );
		expect( Math.hypot( self.pos.x - spot.x, self.pos.z - spot.z ) ).toBeLessThan( 0.6 );
		expect( frames.some( ( f ) => f.debug.mode === 'hold' && f.input.crouch ) ).toBe( true );

	} );

	it( 'ducks when suppressed by near misses', () => {

		const world = createMockWorld();
		world.setPlayer( 'e1', { x: 0, y: 0, z: - 20 } );
		const bot = createBot( { id: 'b1', team: 'red', world, rng: makeRng( 5 ) } );
		const self = makeSelf( 0, 0 );
		run( bot, self, () => ( { enemies: [ enemy( 'e1', 0, - 20 ) ] } ), 1 );
		const frames = run( bot, self, ( t, i ) => ( { enemies: [ enemy( 'e1', 0, - 20 ) ], nearMisses: i === 0 ? 3 : 0 } ), 0.8, 0.02, 1 );
		expect( frames.every( ( f ) => f.debug.mode === 'suppressed' ) ).toBe( true );
		expect( frames.every( ( f ) => f.input.crouch && f.fire === null ) ).toBe( true );
		// It comes back up and fires again later.
		const later = run( bot, self, () => ( { enemies: [ enemy( 'e1', 0, - 20 ) ] } ), 4, 0.02, 1.8 );
		expect( later.some( ( f ) => f.fire ) ).toBe( true );

	} );

	it( 'an eliminated bot is inert', () => {

		const world = createMockWorld();
		world.setPlayer( 'e1', { x: 0, y: 0, z: - 20 } );
		const bot = createBot( { id: 'b1', team: 'red', world, rng: makeRng( 6 ) } );
		const dead = makeSelf( 0, 0, { alive: false } );
		const a = run( bot, dead, () => ( { enemies: [ enemy( 'e1', 0, - 20 ) ] } ), 2 );
		const b = run( bot, makeSelf( 0, 0 ), () => ( { enemies: [ enemy( 'e1', 0, - 20 ) ], selfAlive: false } ), 2, 0.02, 2 );
		for ( const f of [ ...a, ...b ] ) {

			expect( f.fire ).toBeNull();
			expect( f.input.moveX ).toBe( 0 );
			expect( f.input.moveZ ).toBe( 0 );
			expect( f.input.sprint || f.input.slide || f.input.vault || f.input.crouch ).toBe( false );
			expect( f.debug.mode ).toBe( 'dead' );

		}

	} );

	it( 'is deterministic with a seeded rng', () => {

		const once = ( seed ) => {

			const world = field();
			const bot = createBot( { id: 'b1', team: 'red', world, rng: makeRng( seed ) } );
			const self = makeSelf( 4, 2 );
			const frames = run( bot, self, ( t ) => ( {
				enemies: [ enemy( 'e1', 0, - 20 ) ], nearMisses: Math.abs( t - 2 ) < 1e-9 ? 2 : 0,
			} ), 8, 0.02, 0, true );
			return JSON.stringify( frames.map( ( f ) => [ f.input, f.fire, f.debug.mode ] ) );

		};

		expect( once( 11 ) ).toBe( once( 11 ) );
		expect( once( 11 ) ).not.toBe( once( 12 ) );

	} );

} );
