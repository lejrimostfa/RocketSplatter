import { describe, it, expect } from 'vitest';
import { createBot } from '../../src/ai/bot.js';
import { BOT_CLASSIC, BOT_DEFAULTS, botParams, makeRng } from '../../src/ai/botParams.js';
import { TEMPERAMENTS, applyTemperament, temperamentFor } from '../../src/ai/temperament.js';
import { chooseDodge, fleeReason, headcount } from '../../src/ai/botEvade.js';
import { chooseHide, hideSpots, stepHide } from '../../src/ai/hideUnder.js';
import { chooseCover } from '../../src/ai/cover.js';
import { box, createMockWorld, enemy, makeSelf, stepMover } from './mockWorld.js';

const always = () => 0; // an rng that always says yes
const never = () => 0.999;

/** A parked car: 1.8 by 4.2, 0.95 high, 0.5 off the ground, as levels/kit.js. */
const car = ( id, x, z ) => box( id, x, 0.5 + 0.475, z, 0.9, 0.475, 2.1, { lift: 0.5 } );

/** The test mover, with postures: prone crawls at 0.8 m/s. */
function step( self, input, dt ) {

	stepMover( self, input.prone ? { ...input, sprint: false, crouch: false } : input, dt );
	if ( input.prone ) {

		const k = 0.8 / 3;
		self.pos = { x: self.pos.x - self.vel.x * dt * ( 1 - k ), y: 0, z: self.pos.z - self.vel.z * dt * ( 1 - k ) };
		self.vel = { x: self.vel.x * k, y: 0, z: self.vel.z * k };

	}

	self.posture = input.prone ? 'prone' : input.crouch ? 'crouch' : 'stand';
	self.eyeHeight = input.prone ? 0.32 : self.eyeHeight;

}

function run( bot, self, perceive, seconds, { dt = 0.02, t0 = 0, move = true } = {} ) {

	const frames = [];
	for ( let i = 0; i < Math.round( seconds / dt ); i ++ ) {

		const t = t0 + i * dt;
		const out = bot.think( dt, self, { t, enemies: [], allies: [], nearMisses: 0, ...perceive( t, i ) } );
		frames.push( { t, pos: { ...self.pos }, ...out } );
		if ( move ) step( self, out.input, dt );

	}

	return frames;

}

describe( 'temperaments', () => {

	it( 'a match of four bots gets four different temperaments', () => {

		const names = [ 0, 1, 2, 3 ].map( temperamentFor );
		expect( new Set( names ).size ).toBe( 4 );
		expect( temperamentFor( 4 ) ).toBe( temperamentFor( 0 ) );

	} );

	it( 'sets the choices and scales the timings over the skill', () => {

		const skill = { ...BOT_DEFAULTS, holdMin: 1.2, holdMax: 3 };
		const c = applyTemperament( skill, 'cautious' );
		expect( c.holdMin ).toBeCloseTo( 1.2 * TEMPERAMENTS.cautious.scale.holdMin );
		expect( c.ambush ).toBe( TEMPERAMENTS.cautious.set.ambush );
		expect( Number.isInteger( c.burstMax ) ).toBe( true );
		const coward = applyTemperament( skill, 'coward' ), bold = applyTemperament( skill, 'bold' );
		expect( coward.fleeOutnumbered ).toBeLessThan( bold.fleeOutnumbered );
		expect( coward.hideUnderChance ).toBeGreaterThan( bold.hideUnderChance );
		expect( bold.aggression ).toBeGreaterThan( coward.aggression );
		// No temperament, or an unknown one: the params as they are.
		expect( applyTemperament( skill, undefined ) ).toEqual( skill );
		expect( applyTemperament( skill, 'nope' ) ).toEqual( skill );

	} );

	it( 'createBot applies it and tells it', () => {

		const bot = createBot( { id: 'b', team: 'r', world: createMockWorld(), temperament: 'coward' } );
		expect( bot.temperament ).toBe( 'coward' );
		expect( bot.params.fleeOnHit ).toBe( TEMPERAMENTS.coward.set.fleeOnHit );

	} );

} );

describe( 'when to fall back', () => {

	const P = botParams( { fleeOutnumbered: 1 } );
	const seen = ( id, x, z, t ) => [ id, { id, pos: { x, y: 0, z }, sightT: t, seenT: t } ];

	it( 'counts enemies seen lately and near, and allies near', () => {

		const memory = new Map( [ seen( 'a', 0, - 10, 9 ), seen( 'b', 3, - 12, 9.5 ), seen( 'old', 0, - 5, 1 ), seen( 'far', 0, - 80, 9 ) ] );
		const allies = [ { pos: { x: 2, y: 0, z: 0 } }, { pos: { x: 40, y: 0, z: 0 } }, { pos: { x: 1, y: 0, z: 0 }, alive: false } ];
		expect( headcount( { P, memory, allies, self: makeSelf( 0, 0 ), t: 10 } ) ).toEqual( { enemies: 2, friends: 2 } );

	} );

	it( 'flees when outnumbered, not in an even fight', () => {

		const memory = new Map( [ seen( 'a', 0, - 10, 10 ), seen( 'b', 3, - 12, 10 ) ] );
		const self = makeSelf( 0, 0 );
		expect( fleeReason( { P, memory, allies: [], self, t: 10, rng: never } ) ).toBe( 'outnumbered' );
		expect( fleeReason( { P, memory, allies: [ { pos: { x: 1, y: 0, z: 0 } } ], self, t: 10, rng: never } ) ).toBe( '' );

	} );

	it( 'flees when hit, by chance, and when short of paint', () => {

		const memory = new Map( [ seen( 'a', 0, - 10, 10 ) ] );
		const self = makeSelf( 0, 0 ), Q = botParams( { fleeOnHit: 0.5, fleeAmmo: 0.2 } );
		expect( fleeReason( { P: Q, memory, self, t: 10, hit: true, rng: always } ) ).toBe( 'hit' );
		expect( fleeReason( { P: Q, memory, self, t: 10, hit: true, rng: never } ) ).toBe( '' );
		const ammo = ( hopper ) => ( { hopper, capacity: 200, spare: 280 } );
		expect( fleeReason( { P: Q, memory, self, t: 10, ammo: ammo( 30 ), rng: never } ) ).toBe( 'ammo' );
		expect( fleeReason( { P: Q, memory, self, t: 10, ammo: ammo( 150 ), rng: never } ) ).toBe( '' );
		// Short of paint with nobody about: no reason to run. A hit from nowhere still is one.
		expect( fleeReason( { P: Q, memory: new Map(), self, t: 10, ammo: ammo( 0 ), rng: always } ) ).toBe( '' );
		expect( fleeReason( { P: Q, memory: new Map(), self, t: 10, hit: true, rng: always } ) ).toBe( 'hit' );

	} );

	it( 'the classic bots never flee', () => {

		const memory = new Map( [ seen( 'a', 0, - 10, 10 ), seen( 'b', 1, - 10, 10 ), seen( 'c', 2, - 10, 10 ) ] );
		const C = botParams( BOT_CLASSIC );
		expect( fleeReason( { P: C, memory, self: makeSelf( 0, 0 ), t: 10, hit: true, ammo: { hopper: 0, capacity: 200, spare: 0 }, rng: always } ) ).toBe( '' );

	} );

	it( 'a fallback spot is farther from the threat than the bot', () => {

		const world = createMockWorld( [ box( 'near', 0, 1, - 4, 1.5, 1, 0.3 ), box( 'back', 0, 1, 6, 1.5, 1, 0.3 ) ] );
		const threat = { x: 0, y: 0, z: - 20 };
		const s = chooseCover( { world, selfPos: { x: 0, y: 0, z: 0 }, threat, params: BOT_DEFAULTS, mode: 'retreat' } );
		expect( s.colliderId ).toBe( 'back' );
		expect( s.z ).toBeGreaterThan( 6 );
		expect( s.blocks ).toBe( true );

	} );

} );

describe( 'dodging a ball', () => {

	const P = botParams( { dodgeChance: 1, dodgeStrafe: 1, dodgeSlide: 0, dodgeProne: 0 } );

	it( 'strafes square to the ball\'s flight', () => {

		const d = chooseDodge( { P, self: makeSelf( 0, 0 ), passDir: { x: 0, y: 0, z: 1 }, colliders: [], rng: makeRng( 3 ), t: 5 } );
		expect( d.kind ).toBe( 'strafe' );
		expect( Math.abs( d.dir.x ) ).toBeCloseTo( 1 );
		expect( d.until ).toBeGreaterThanOrEqual( 5 + P.dodgeMin );
		expect( d.until ).toBeLessThanOrEqual( 5 + P.dodgeMax );

	} );

	it( 'steps away from a wall on one side, drops flat when walled in on both', () => {

		const wallE = box( 'e', 0.8, 1, 0, 0.2, 1, 2 ), wallW = box( 'w', - 0.8, 1, 0, 0.2, 1, 2 );
		for ( const seed of [ 1, 2, 3, 4 ] ) {

			const d = chooseDodge( { P, self: makeSelf( 0, 0 ), passDir: { x: 0, y: 0, z: 1 }, colliders: [ wallE ], rng: makeRng( seed ), t: 0 } );
			expect( d.dir.x ).toBeLessThan( - 0.9 );

		}

		const d = chooseDodge( { P, self: makeSelf( 0, 0 ), passDir: { x: 0, y: 0, z: 1 }, colliders: [ wallE, wallW ], rng: makeRng( 1 ), t: 0 } );
		expect( d.kind ).toBe( 'prone' );

	} );

	it( 'slides only when already running fast', () => {

		const S = botParams( { dodgeChance: 1, dodgeStrafe: 0, dodgeSlide: 1, dodgeProne: 0 } );
		const slow = chooseDodge( { P: S, self: makeSelf( 0, 0 ), passDir: { x: 1, y: 0, z: 0 }, colliders: [], rng: makeRng( 2 ), t: 0 } );
		expect( slow.kind ).toBe( 'strafe' );
		const fast = chooseDodge( { P: S, self: makeSelf( 0, 0, { vel: { x: 0, y: 0, z: - 6 }, speed: 6 } ), passDir: { x: 1, y: 0, z: 0 }, colliders: [], rng: makeRng( 2 ), t: 0 } );
		expect( fast.kind ).toBe( 'slide' );
		expect( fast.dir.z ).toBeCloseTo( - 1 );

	} );

	it( 'takes the ball without a dodge at chance 0', () => {

		expect( chooseDodge( { P: botParams( BOT_CLASSIC ), self: makeSelf( 0, 0 ), passDir: { x: 1, y: 0, z: 0 }, colliders: [], rng: always, t: 0 } ) ).toBe( null );

	} );

	it( 'a bot shot at side-steps, then takes up the fight', () => {

		const world = createMockWorld();
		world.setPlayer( 'e1', { x: 0, y: 0, z: - 20 } );
		const bot = createBot( { id: 'b1', team: 'r', world, rng: makeRng( 7 ), params: { dodgeChance: 1, dodgeStrafe: 1, dodgeSlide: 0, dodgeProne: 0, fleeOutnumbered: Infinity } } );
		const self = makeSelf( 0, 0 );
		const frames = run( bot, self, ( t, i ) => ( { enemies: [ enemy( 'e1', 0, - 20 ) ], nearMisses: i === 50 ? 1 : 0, passDir: { x: 0, y: 0, z: 1 } } ), 3 );
		const during = frames.filter( ( f ) => f.debug.mode === 'dodge' );
		expect( during.length ).toBeGreaterThan( 10 );
		expect( Math.abs( frames[ 75 ].pos.x - frames[ 50 ].pos.x ) ).toBeGreaterThan( 0.6 );
		expect( frames[ frames.length - 1 ].debug.mode ).not.toBe( 'dodge' );

	} );

} );

describe( 'hiding under a car', () => {

	it( 'only blocks with room for a prone body under them', () => {

		const world = createMockWorld( [ car( 'car', 0, 0 ), box( 'crate', 5, 0.5, 0, 1, 0.5, 1 ), box( 'deck', 10, 3, 0, 2, 0.1, 2, { lift: 2.9 } ) ] );
		expect( hideSpots( world ).map( ( c ) => c.id ) ).toEqual( [ 'car' ] );

	} );

	it( 'crawls in across the short side, from the side away from the threat', () => {

		const world = createMockWorld( [ car( 'car', 0, 0 ) ] );
		const h = chooseHide( { world, selfPos: { x: 3, y: 0, z: 1 }, threat: { x: - 20, y: 0, z: 0 }, range: 14 } );
		expect( h.colliderId ).toBe( 'car' );
		expect( h.mouth.x ).toBeCloseTo( 0.9 + 0.8 );
		expect( h.mouth.z ).toBeCloseTo( 0 );
		// Too far, or the threat beside it: none.
		expect( chooseHide( { world, selfPos: { x: 30, y: 0, z: 0 }, threat: { x: - 20, y: 0, z: 0 }, range: 14 } ) ).toBe( null );
		expect( chooseHide( { world, selfPos: { x: 3, y: 0, z: 0 }, threat: { x: - 2, y: 0, z: 1 }, range: 14 } ) ).toBe( null );

	} );

	it( 'goes through its phases: walk, crawl in, lie, crawl out', () => {

		const P = botParams( { hideMin: 2, hideMax: 2 } );
		const h = { colliderId: 'car', mouth: { x: 1.7, z: 0 }, inside: { x: 0, y: 1, z: 0 }, phase: 'go', until: 20 };
		const self = makeSelf( 5, 0 );
		const o = { h, self, P, enemyNear: false, rng: always };
		expect( stepHide( { ...o, t: 0 } ).walk ).toEqual( h.mouth );
		self.pos = { x: 1.7, y: 0, z: 0 };
		expect( stepHide( { ...o, t: 1 } ).link.act ).toBe( 'prone' );
		self.pos = { x: 0.1, y: 0, z: 0 }; self.posture = 'prone';
		expect( stepHide( { ...o, t: 2 } ).lie ).toBe( true );
		expect( stepHide( { ...o, t: 3 } ).lie ).toBe( true );
		// An enemy comes near: out at once, the crawl already under way.
		const out = stepHide( { ...o, t: 3.1, enemyNear: true } );
		expect( out.link.x ).toBeCloseTo( 1.7 );
		expect( out.link.run.go ).toBe( true );
		self.pos = { x: 1.6, y: 0, z: 0 };
		expect( stepHide( { ...o, t: 4 } ).done ).toBe( true );

	} );

	it( 'a coward that is hit crawls under the car near it and lies there', () => {

		const world = createMockWorld( [ car( 'car', 3, 0 ) ] );
		world.setPlayer( 'e1', { x: - 20, y: 0, z: 0 } );
		const bot = createBot( { id: 'b1', team: 'r', world, rng: makeRng( 5 ), temperament: 'coward', params: { hideUnderChance: 1, fleeOnHit: 1, dodgeChance: 0 } } );
		const self = makeSelf( 0, 0, { yaw: Math.PI / 2 } );
		const frames = run( bot, self, ( t, i ) => ( { enemies: [ enemy( 'e1', - 20, 0 ) ], hits: i === 40 ? 1 : 0 } ), 14 );
		const hid = frames.find( ( f ) => f.debug.hide === 'lie' );
		expect( hid ).toBeTruthy();
		expect( hid.input.prone ).toBe( true );
		expect( Math.abs( hid.pos.x - 3 ) ).toBeLessThan( 0.5 );
		expect( bot.state.fleeWhy ).toBe( 'hit' );

	} );

} );

describe( 'outnumbered and ambush, in a match', () => {

	it( 'a coward outnumbered runs to cover farther back', () => {

		const world = createMockWorld( [ box( 'back', 0, 1, 8, 1.5, 1, 0.3 ) ] );
		world.setPlayer( 'e1', { x: - 1, y: 0, z: - 18 } );
		world.setPlayer( 'e2', { x: 1, y: 0, z: - 18 } );
		const bot = createBot( { id: 'b1', team: 'r', world, rng: makeRng( 2 ), temperament: 'coward', params: { hideUnderChance: 0, dodgeChance: 0 } } );
		const self = makeSelf( 0, 0 );
		const frames = run( bot, self, () => ( { enemies: [ enemy( 'e1', - 1, - 18 ), enemy( 'e2', 1, - 18 ) ] } ), 5 );
		expect( frames.some( ( f ) => f.debug.mode === 'flee' ) ).toBe( true );
		expect( bot.state.fleeWhy ).toBe( 'outnumbered' );
		expect( self.pos.z ).toBeGreaterThan( 7 );

	} );

	it( 'the same bot with an ally near stays', () => {

		const world = createMockWorld( [ box( 'back', 0, 1, 8, 1.5, 1, 0.3 ) ] );
		world.setPlayer( 'e1', { x: - 1, y: 0, z: - 18 } );
		world.setPlayer( 'e2', { x: 1, y: 0, z: - 18 } );
		const bot = createBot( { id: 'b1', team: 'r', world, rng: makeRng( 2 ), temperament: 'coward', params: { hideUnderChance: 0, dodgeChance: 0 } } );
		const frames = run( bot, makeSelf( 0, 0 ), () => ( { enemies: [ enemy( 'e1', - 1, - 18 ), enemy( 'e2', 1, - 18 ) ], allies: [ { id: 'a', pos: { x: 2, y: 0, z: 0 } } ] } ), 3 );
		expect( frames.some( ( f ) => f.debug.mode === 'flee' ) ).toBe( false );

	} );

	it( 'an ambush peeks long with the marker up before the enemy shows', () => {

		// Tall cover between the bot and where the enemy was last seen.
		const world = createMockWorld( [ box( 'wall', 0, 1, - 1, 1.2, 1, 0.2 ) ] );
		const bot = createBot( { id: 'b1', team: 'r', world, rng: makeRng( 4 ), temperament: 'cautious', params: { ambush: 1, aggression: 0, fleeOutnumbered: Infinity } } );
		const self = makeSelf( 0, 0 );
		// Seen once past the wall's end, then gone.
		world.setPlayer( 'e1', { x: - 12, y: 0, z: - 8 } );
		run( bot, self, () => ( { enemies: [ enemy( 'e1', - 12, - 8 ) ] } ), 0.3 );
		world.players.delete( 'e1' );
		const frames = run( bot, self, () => ( { enemies: [] } ), 8, { t0: 0.3 } );
		const amb = frames.filter( ( f ) => f.debug.ambush );
		expect( amb.length ).toBeGreaterThan( 50 );
		expect( amb.every( ( f ) => f.debug.mode === 'peek' ) ).toBe( true );
		expect( amb.some( ( f ) => f.sight && ! f.debug.visible ) ).toBe( true );

	} );

} );

describe( 'reload in cover', () => {

	it( 'asks for a reload in a hold, nobody in sight, the hopper low', () => {

		const world = createMockWorld();
		const bot = createBot( { id: 'b1', team: 'r', world, rng: makeRng( 1 ) } );
		const frames = run( bot, makeSelf( 0, 0 ), () => ( { ammo: { hopper: 20, capacity: 200, spare: 280, reloading: false } } ), 4, { move: false } );
		expect( frames.some( ( f ) => f.debug.mode === 'hold' && f.reload ) ).toBe( true );
		expect( frames.every( ( f ) => ! f.reload || f.debug.mode === 'hold' ) ).toBe( true );
		const full = run( createBot( { id: 'b2', team: 'r', world, rng: makeRng( 1 ) } ), makeSelf( 0, 0 ), () => ( { ammo: { hopper: 190, capacity: 200, spare: 280, reloading: false } } ), 4, { move: false } );
		expect( full.some( ( f ) => f.reload ) ).toBe( false );

	} );

} );
