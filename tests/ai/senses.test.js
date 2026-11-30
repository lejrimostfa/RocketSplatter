import { describe, it, expect } from 'vitest';
import { createBot } from '../../src/ai/bot.js';
import { updateMemory } from '../../src/ai/perception.js';
import { BOT_DEFAULTS, makeRng } from '../../src/ai/botParams.js';
import { box, createMockWorld, enemy, makeSelf } from './mockWorld.js';

const DEG = Math.PI / 180;
const P = BOT_DEFAULTS;
const eye = { x: 0, y: 1.6, z: 0 };

/** Enemy at `angDeg` to the left of straight ahead (-z), 20 m away. */
function atAngle( angDeg, dist = 20 ) {

	const a = angDeg * DEG;
	return enemy( 'e1', - Math.sin( a ) * dist, - Math.cos( a ) * dist );

}

function sense( world, enemies, { look = { yaw: 0, pitch: 0 }, memory = new Map(), sounds = [], t = 0, seed = 1 } = {} ) {

	const out = updateMemory( memory, { world, selfId: 'b1', eye, enemies, sounds, t, params: P, rng: makeRng( seed ), look } );
	return { ...out, memory };

}

describe( 'field of view', () => {

	it( 'does not see an enemy behind, sees one in front', () => {

		const world = createMockWorld();
		const front = atAngle( 0 );
		world.setPlayer( 'e1', front.pos );
		expect( sense( world, [ front ] ).target ).toBeTruthy();
		const back = enemy( 'e1', 0, 20 );
		world.setPlayer( 'e1', back.pos );
		expect( sense( world, [ back ] ).target ).toBe( null );

	} );

	it( 'a bot facing away does not see, then turns round and does', () => {

		const world = createMockWorld();
		const e = enemy( 'e1', 0, - 20 );
		world.setPlayer( 'e1', e.pos );
		const bot = createBot( { id: 'b1', team: 'red', world, rng: makeRng( 3 ) } );
		const self = makeSelf( 0, 0, { yaw: Math.PI } );
		const out = bot.think( 0.02, self, { t: 0, enemies: [ e ], allies: [] } );
		expect( out.debug.visible ).toBe( false );
		bot.state.yaw = 0;
		expect( bot.think( 0.02, self, { t: 0.02, enemies: [ e ], allies: [] } ).debug.visible ).toBe( true );

	} );

	it( 'reacts later at the edge of the cone', () => {

		const world = createMockWorld();
		const delay = ( ang ) => {

			let sum = 0;
			for ( let seed = 1; seed <= 8; seed ++ ) {

				const e = atAngle( ang );
				world.setPlayer( 'e1', e.pos );
				const r = sense( world, [ e ], { seed } ).target;
				expect( r ).toBeTruthy();
				sum += r.reactAt;

			}

			return sum / 8;

		};

		const centre = delay( 10 ), edge = delay( 58 );
		expect( edge ).toBeGreaterThan( centre * 1.7 );
		expect( edge ).toBeLessThan( centre * 2.1 );
		const e = atAngle( 65 );
		world.setPlayer( 'e1', e.pos );
		expect( sense( world, [ e ] ).target ).toBe( null );

	} );

	it( 'keeps a tracked target beyond the cone, but not a new one', () => {

		const world = createMockWorld();
		const mem = new Map();
		const a = atAngle( 20 );
		world.setPlayer( 'e1', a.pos );
		expect( sense( world, [ a ], { memory: mem } ).target ).toBeTruthy();
		const b = atAngle( 70 );
		world.setPlayer( 'e1', b.pos );
		expect( sense( world, [ b ], { memory: mem, t: 0.02 } ).target ).toBeTruthy();
		const c = atAngle( 80 );
		world.setPlayer( 'e1', c.pos );
		expect( sense( world, [ c ], { memory: mem, t: 0.04 } ).target ).toBe( null );

	} );

} );

describe( 'hearing', () => {

	const shot = ( x, z ) => ( { type: 'shot', sourceId: 'e1', pos: { x, y: 1.4, z } } );
	const step = ( x, z, speed, kind = 'walk' ) => ( { type: 'step', sourceId: 'e1', pos: { x, y: 0, z }, speed, kind } );
	const behind = enemy( 'e1', 0, 30 );
	const setup = ( cols = [] ) => { const w = createMockWorld( cols ); w.setPlayer( 'e1', behind.pos ); return w; };

	it( 'a shot heard behind gives a known position with error, never a target', () => {

		const r = sense( setup(), [ behind ], { sounds: [ shot( 0, 30 ) ], t: 4 } );
		expect( r.target ).toBe( null );
		expect( r.known ).toBeTruthy();
		expect( r.known.heard ).toBe( true );
		expect( r.known.visible ).toBe( false );
		expect( r.known.seenT ).toBe( 4 );
		const off = Math.hypot( r.known.pos.x - behind.pos.x, r.known.pos.z - behind.pos.z );
		expect( off ).toBeGreaterThan( 0 );
		expect( off ).toBeLessThan( 6 * r.known.err );
		expect( r.known.err ).toBeGreaterThan( P.hearErrBase );

	} );

	it( 'a shot beyond 45 m is not heard', () => {

		const far = enemy( 'e1', 0, 50 );
		const w = createMockWorld();
		w.setPlayer( 'e1', far.pos );
		expect( sense( w, [ far ], { sounds: [ shot( 0, 50 ) ] } ).known ).toBe( null );

	} );

	it( 'a walk is not heard, a sprint is', () => {

		const walk = sense( setup(), [ behind ], { sounds: [ step( 0, 30, 2.4 ) ] } );
		expect( walk.known ).toBe( null );
		const near = enemy( 'e1', 0, 10 );
		const w = createMockWorld();
		w.setPlayer( 'e1', near.pos );
		expect( sense( w, [ near ], { sounds: [ step( 0, 10, 2.4 ) ] } ).known ).toBe( null );
		expect( sense( w, [ near ], { sounds: [ step( 0, 10, 3.8 ) ] } ).known ).toBeTruthy();
		expect( sense( w, [ near ], { sounds: [ step( 0, 10, 6, 'sprint' ) ] } ).known ).toBeTruthy();
		expect( sense( w, [ near ], { sounds: [ step( 0, 10, 6, 'crawl' ) ] } ).known ).toBe( null );
		const far = enemy( 'e1', 0, 20 );
		w.setPlayer( 'e1', far.pos );
		expect( sense( w, [ far ], { sounds: [ step( 0, 20, 6, 'sprint' ) ] } ).known ).toBe( null );

	} );

	it( 'a wall halves the range', () => {

		const wall = box( 'wall', 0, 2, 5, 6, 2, 0.3 );
		for ( const [ z, cols, heard ] of [ [ 30, [], true ], [ 30, [ wall ], false ], [ 20, [ wall ], true ] ] ) {

			const e = enemy( 'e1', 0, z );
			const w = createMockWorld( cols );
			w.setPlayer( 'e1', e.pos );
			const r = sense( w, [ e ], { sounds: [ shot( 0, z ) ] } );
			expect( !! r.known ).toBe( heard );

		}

		// A step at 10 m: open 15 m range hears it, wall makes it 7.5 m.
		const e = enemy( 'e1', 0, 10 );
		const w = createMockWorld( [ wall ] );
		w.setPlayer( 'e1', e.pos );
		expect( sense( w, [ e ], { sounds: [ step( 0, 10, 6, 'sprint' ) ] } ).known ).toBe( null );

	} );

	it( 'a bot turns toward a shot behind it, and still cannot fire', () => {

		const world = setup();
		const bot = createBot( { id: 'b1', team: 'red', world, rng: makeRng( 7 ) } );
		const self = makeSelf( 0, 0, { yaw: 0 } );
		const frames = [];
		for ( let i = 0; i < 12; i ++ ) {

			const out = bot.think( 0.02, self, { t: i * 0.02, enemies: [ behind ], allies: [], sounds: i === 0 ? [ shot( 0, 30 ) ] : [] } );
			frames.push( out );
			self.yaw = out.input.yaw;

		}

		// 0.24 s at 240 deg/s: about 58 degrees round, the enemy still out of the cone.
		expect( frames.every( ( f ) => f.debug.visible === false && f.fire === null ) ).toBe( true );
		expect( frames[ 11 ].debug.knownPos ).toBeTruthy();
		expect( Math.abs( bot.state.yaw ) ).toBeGreaterThan( 30 * DEG );

	} );

} );
