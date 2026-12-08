import { describe, it, expect } from 'vitest';
import {
	MAX_VOICES, PRIORITY, SOUND_KEYS, SPEED_OF_SOUND, allocate, breathParams, distanceGain,
	environmentMix, occlusionMix, panOf, propagationDelay, soundKeyOf, voiceFor,
} from '../../src/audio/mix.js';
import { RECIPES } from '../../src/audio/voices.js';
import { SURFACES } from '../../src/core/surfaces.js';

const listener = { pos: { x: 0, y: 1.6, z: 0 }, forward: { x: 0, y: 0, z: - 1 }, up: { x: 0, y: 1, z: 0 } };
const ctx = ( extra = {} ) => ( { localPlayerId: 'me', listener, environment: 'outdoor', ...extra } );
const at = ( z, x = 0 ) => ( { x, y: 1.4, z } );

const shot = ( shooterId, origin ) => ( { projId: 1, shooterId, origin, velocity: { x: 0, y: 0, z: 85 }, color: 'red', t: 0 } );
const impact = ( surface, outcome, extra = {} ) => ( {
	projId: 2, shooterId: 'b1', point: at( - 8 ), normal: { x: 0, y: 0, z: 1 }, velocity: { x: 0, y: 0, z: - 80 },
	speed: 80, angle: Math.PI / 2, surface, colliderId: 'c1', playerId: null, bodyPart: null, outcome, color: 'red', seed: 3, t: 0, ...extra,
} );

/** One sample payload per audible bus event. */
const EVENTS = {
	shotFired: shot( 'b1', at( - 20 ) ),
	paintballPassed: { projId: 3, listenerId: 'me', distance: 0.4, speed: 80, point: { x: 0.4, y: 1.6, z: 0 } },
	paintballImpact: impact( 'plywood', 'break' ),
	footstep: { playerId: 'b1', foot: 'L', point: { x: 0, y: 0, z: - 5 }, yaw: 0, surface: 'grass', speed: 3, kind: 'walk' },
	slideStarted: { playerId: 'b1', kind: 'tactical', point: { x: 0, y: 0, z: - 5 }, dir: { x: 0, y: 0, z: 1 }, speed: 6, surface: 'mud' },
	slideMoved: { playerId: 'b1', kind: 'tactical', from: { x: 0, y: 0, z: - 5 }, to: { x: 0, y: 0, z: - 4.8 }, speed: 5, surface: 'mud' },
	slideEnded: { playerId: 'b1', kind: 'tactical', point: { x: 0, y: 0, z: - 4 }, distance: 1, surface: 'mud' },
	vaultStarted: { playerId: 'b1', colliderId: 'c1', from: { x: 0, y: 0, z: - 4 }, to: { x: 0, y: 0, z: - 6 }, height: 1 },
	postureChanged: { playerId: 'me', posture: 'crouch' },
	markerEvent: { playerId: 'me', kind: 'dryFire' },
	playerEliminated: { playerId: 'b1', byId: 'me', bodyPart: 'torso', t: 3 },
	roundStarting: { countdown: 3 },
	roundStarted: { t: 0 },
	roundEnded: { winner: 'red', reason: 'elimination', t: 60 },
	civilianScreamed: { civilianId: 'shopper3', point: { x: 2, y: 1.5, z: - 9 }, kind: 'fright', pitch: 1.1 },
	shelfToppled: { runId: 'shelfS3', byId: 'me', dir: 1, point: { x: 3, y: 1.1, z: 4 }, knockedBy: null },
	shelfLanded: { runId: 'shelfS3', byId: 'me', point: { x: 4.5, y: 0.3, z: 4 }, under: [] },
	goodsFell: { point: { x: 4, y: 0.1, z: - 6 }, count: 4, speed: 3.5 },
	glassBroken: { colliderId: 'sky1_4', point: { x: - 1.85, y: 4.38, z: - 12 }, size: 1, fall: 0.95, byId: 'me' },
};

describe( 'voiceFor descriptors', () => {

	it( 'gives a playable descriptor for every audible event', () => {

		for ( const [ type, p ] of Object.entries( EVENTS ) ) {

			const d = voiceFor( type, p, ctx() );
			expect( d, type ).toBeTruthy();
			expect( d.layers.length, type ).toBeGreaterThan( 0 );
			for ( const l of d.layers ) expect( RECIPES[ l.recipe ], `${ type } ${ l.recipe }` ).toBeTypeOf( 'function' );
			expect( typeof d.priority ).toBe( 'number' );
			if ( d.action !== 'stop' ) {

				expect( d.gain ).toBeGreaterThan( 0 );
				expect( d.delay ).toBeGreaterThanOrEqual( 0 );
				expect( d.lowpass ).toBeGreaterThan( 0 );
				expect( typeof d.spatial ).toBe( 'boolean' );

			}

		}

	} );

	it( 'ignores unknown events and empty payloads', () => {

		expect( voiceFor( 'paintballExpired', { projId: 1, reason: 'range' }, ctx() ) ).toBeNull();
		expect( voiceFor( 'shotFired', null, ctx() ) ).toBeNull();

	} );

	it( 'maps every surface and sound key to an impact recipe and a step', () => {

		const names = [ ...Object.keys( SURFACES ), ...SOUND_KEYS ];
		const bodies = new Set();
		for ( const s of names ) {

			const d = voiceFor( 'paintballImpact', impact( s, 'bounce' ), ctx() );
			expect( RECIPES[ d.recipe ], s ).toBeTypeOf( 'function' );
			expect( d.recipe ).toBe( 'impact' + soundKeyOf( s )[ 0 ].toUpperCase() + soundKeyOf( s ).slice( 1 ) );
			bodies.add( d.recipe );
			const f = voiceFor( 'footstep', { ...EVENTS.footstep, surface: s }, ctx() );
			expect( f.layers[ 0 ].params.key ).toBe( soundKeyOf( s ) );

		}

		expect( bodies.size ).toBe( SOUND_KEYS.length );
		expect( soundKeyOf( 'vinyl' ) ).toBe( 'bunker' );
		expect( soundKeyOf( 'nonsense' ) ).toBe( 'dirt' );

	} );

	it( 'a break has the wet layer, a bounce never does', () => {

		for ( const s of SOUND_KEYS ) {

			const b = voiceFor( 'paintballImpact', impact( s, 'break' ), ctx() );
			const n = voiceFor( 'paintballImpact', impact( s, 'bounce' ), ctx() );
			expect( b.layers.some( ( l ) => l.recipe === 'splat' ), s ).toBe( true );
			expect( n.layers.some( ( l ) => l.recipe === 'splat' ), s ).toBe( false );

		}

		// A bounce ricochets off a hard face, thuds on soft ground, and a net only swishes.
		const kinds = ( s, o = 'bounce' ) => voiceFor( 'paintballImpact', impact( s, o ), ctx() ).layers.map( ( l ) => l.recipe );
		for ( const s of [ 'concrete', 'plywood', 'vinyl', 'plastic', 'visor' ] ) expect( kinds( s ), s ).toContain( 'ricochet' );
		for ( const s of [ 'grass', 'mud', 'soil' ] ) { expect( kinds( s ), s ).toContain( 'bounceSoft' ); expect( kinds( s ), s ).not.toContain( 'ricochet' ); }
		expect( kinds( 'net' ) ).toEqual( [ 'impactNet' ] );
		for ( const s of SOUND_KEYS ) expect( kinds( s, 'break' ), s ).not.toContain( 'ricochet' );

	} );

	it( 'impact loudness scales with speed, and the bunker booms louder than grass', () => {

		const slow = voiceFor( 'paintballImpact', impact( 'plywood', 'bounce', { speed: 30 } ), ctx() );
		const fast = voiceFor( 'paintballImpact', impact( 'plywood', 'bounce', { speed: 90 } ), ctx() );
		expect( fast.gain ).toBeGreaterThan( slow.gain );
		const bunker = voiceFor( 'paintballImpact', impact( 'vinyl', 'bounce' ), ctx() );
		const grass = voiceFor( 'paintballImpact', impact( 'grass', 'bounce' ), ctx() );
		expect( bunker.gain ).toBeGreaterThan( grass.gain );

	} );

	it( 'delays a sound by distance / 343 m/s', () => {

		for ( const z of [ - 5, - 34.3, - 80 ] ) {

			const d = voiceFor( 'shotFired', shot( 'b1', { x: 0, y: 1.6, z } ), ctx() );
			expect( d.delay ).toBeCloseTo( Math.abs( z ) / SPEED_OF_SOUND, 9 );

		}

		expect( propagationDelay( 343 ) ).toBeCloseTo( 1 );

	} );

	it( 'far markers are quieter and duller than near ones', () => {

		const near = voiceFor( 'shotFired', shot( 'b1', at( - 8 ) ), ctx() );
		const far = voiceFor( 'shotFired', shot( 'b1', at( - 60 ) ), ctx() );
		expect( far.gain ).toBeLessThan( near.gain );
		expect( far.lowpass ).toBeLessThan( near.lowpass );
		expect( distanceGain( 10, 1, 1 ) ).toBeCloseTo( 0.1 );

	} );

	it( 'occlusion lowers gain and cutoff', () => {

		const clear = voiceFor( 'shotFired', shot( 'b1', at( - 15 ) ), ctx( { occlusion: () => 0 } ) );
		const half = voiceFor( 'shotFired', shot( 'b1', at( - 15 ) ), ctx( { occlusion: () => 0.5 } ) );
		const hidden = voiceFor( 'shotFired', shot( 'b1', at( - 15 ) ), ctx( { occlusion: () => 1 } ) );
		expect( half.gain ).toBeLessThan( clear.gain );
		expect( hidden.gain ).toBeLessThan( half.gain );
		expect( half.lowpass ).toBeLessThan( clear.lowpass );
		expect( hidden.lowpass ).toBeLessThan( half.lowpass );
		expect( occlusionMix( 1 ).cutoff ).toBeLessThan( 1000 );
		// A throwing callback counts as clear.
		const bad = voiceFor( 'shotFired', shot( 'b1', at( - 15 ) ), ctx( { occlusion: () => {

			throw new Error( 'x' );

		} } ) );
		expect( bad.gain ).toBeCloseTo( clear.gain );

	} );

	it( 'the local marker is loud, dry, immediate and not spatialized', () => {

		const mine = voiceFor( 'shotFired', shot( 'me', at( 0 ) ), ctx() );
		const other = voiceFor( 'shotFired', shot( 'b1', at( - 5 ) ), ctx() );
		expect( mine.spatial ).toBe( false );
		expect( mine.delay ).toBe( 0 );
		expect( mine.echoSend ).toBe( 0 );
		expect( mine.priority ).toBe( PRIORITY.ownMarker );
		expect( mine.gain ).toBeGreaterThan( other.gain );
		expect( other.spatial ).toBe( true );

	} );

	it( 'the marker speaks for its owner only: a click for the lid, a rattle for the balls', () => {

		const of = ( kind, extra = {} ) => voiceFor( 'markerEvent', { playerId: 'me', kind, ...extra }, ctx() ).layers[ 0 ];
		expect( of( 'dryFire' ) ).toMatchObject( { recipe: 'dryFire', gain: 1 } );
		expect( of( 'lid' ).recipe ).toBe( 'dryFire' );
		expect( of( 'lid' ).gain ).toBeLessThan( 1 );
		expect( of( 'reload' ) ).toMatchObject( { recipe: 'rattle', params: { long: true } } );
		expect( of( 'rattle' ) ).toMatchObject( { recipe: 'rattle', params: { long: false, soft: false } } );
		expect( of( 'rattle', { soft: true } ).params.soft ).toBe( true );
		expect( voiceFor( 'markerEvent', { playerId: 'b1', kind: 'rattle' }, ctx() ) ).toBe( null );

	} );

	it( 'own steps are close and duller, others are placed', () => {

		const mine = voiceFor( 'footstep', { ...EVENTS.footstep, playerId: 'me' }, ctx() );
		const other = voiceFor( 'footstep', { ...EVENTS.footstep, point: { x: 0, y: 0, z: - 1 } }, ctx() );
		expect( mine.spatial ).toBe( false );
		expect( mine.lowpass ).toBeLessThan( other.lowpass );
		const sprint = voiceFor( 'footstep', { ...EVENTS.footstep, kind: 'sprint' }, ctx() );
		expect( sprint.layers.map( ( l ) => l.recipe ) ).toContain( 'rattle' );
		expect( voiceFor( 'footstep', { ...EVENTS.footstep, kind: 'land' }, ctx() ).layers.map( ( l ) => l.recipe ) ).toContain( 'thump' );

	} );

	it( 'a near miss plays only for the listener and pans to its side', () => {

		expect( voiceFor( 'paintballPassed', { ...EVENTS.paintballPassed, listenerId: 'b1' }, ctx() ) ).toBeNull();
		const right = voiceFor( 'paintballPassed', EVENTS.paintballPassed, ctx() );
		const left = voiceFor( 'paintballPassed', { ...EVENTS.paintballPassed, point: { x: - 0.4, y: 1.6, z: 0 } }, ctx() );
		expect( right.pan ).toBeGreaterThan( 0.9 );
		expect( left.pan ).toBeLessThan( - 0.9 );
		expect( right.priority ).toBe( PRIORITY.nearMiss );
		expect( panOf( listener, { x: 0, y: 1.6, z: - 5 } ) ).toBeCloseTo( 0 );

	} );

	it( 'slides are one keyed loop: start, update, stop', () => {

		const s = voiceFor( 'slideStarted', EVENTS.slideStarted, ctx() );
		const m = voiceFor( 'slideMoved', EVENTS.slideMoved, ctx() );
		const e = voiceFor( 'slideEnded', EVENTS.slideEnded, ctx() );
		expect( [ s.action, m.action, e.action ] ).toEqual( [ 'start', 'update', 'stop' ] );
		expect( s.key ).toBe( 'slide:b1' );
		expect( m.key ).toBe( s.key );
		expect( e.key ).toBe( s.key );
		expect( s.layers[ 0 ].params.key ).toBe( 'mud' );

	} );

	it( 'a vault slaps the surface of its collider', () => {

		const d = voiceFor( 'vaultStarted', EVENTS.vaultStarted, ctx( { colliderSurface: () => 'vinyl' } ) );
		expect( d.layers[ 0 ] ).toMatchObject( { recipe: 'slap', params: { key: 'bunker' } } );
		expect( voiceFor( 'vaultStarted', EVENTS.vaultStarted, ctx() ).layers[ 0 ].params.key ).toBe( 'plywood' );

	} );

	it( 'indoor sends to the reverb, outdoor to the slap echo', () => {

		const out = voiceFor( 'shotFired', shot( 'b1', at( - 20 ) ), ctx() );
		const ind = voiceFor( 'shotFired', shot( 'b1', at( - 20 ) ), ctx( { environment: 'indoor' } ) );
		expect( ind.reverbSend ).toBeGreaterThan( out.reverbSend );
		expect( out.echoSend ).toBeGreaterThan( 0 );
		expect( ind.echoSend ).toBe( 0 );
		expect( environmentMix( 'indoor' ).rt60 ).toBeCloseTo( 1.4 );

	} );

	it( 'breathing is faint at rest, faster and louder when exerted', () => {

		const rest = breathParams( 0 ), hard = breathParams( 1 );
		expect( rest.gain ).toBeLessThan( 0.02 );
		expect( hard.gain ).toBeGreaterThan( rest.gain * 5 );
		expect( hard.period ).toBeLessThan( rest.period / 2 );
		expect( rest.inhale + rest.exhale ).toBeLessThan( rest.period );
		expect( hard.inhale + hard.exhale ).toBeLessThan( hard.period );

	} );

} );

describe( 'voice pool', () => {

	const fill = ( prio, n ) => Array.from( { length: n }, ( _, i ) => ( { priority: prio, start: i } ) );

	it( 'accepts while there is room', () => {

		expect( allocate( fill( 30, 3 ), { priority: 10 } ) ).toEqual( { accept: true, evict: null } );

	} );

	it( 'evicts the lowest priority voice, the oldest among equals', () => {

		const active = [ ...fill( PRIORITY.footstep, 4 ), ...fill( PRIORITY.ownMarker, MAX_VOICES - 4 ) ];
		const a = allocate( active, { priority: PRIORITY.nearMiss } );
		expect( a.accept ).toBe( true );
		expect( a.evict.priority ).toBe( PRIORITY.footstep );
		expect( a.evict.start ).toBe( 0 );

	} );

	it( 'drops a newcomer that ranks below every playing voice', () => {

		const a = allocate( fill( PRIORITY.ownMarker, MAX_VOICES ), { priority: PRIORITY.footstep } );
		expect( a ).toEqual( { accept: false, evict: null } );

	} );

	it( 'keeps the high priority voices under a flood of footsteps', () => {

		let active = [];
		let t = 0;
		const push = ( priority ) => {

			const a = allocate( active, { priority } );
			if ( ! a.accept ) return;
			if ( a.evict ) active = active.filter( ( v ) => v !== a.evict );
			active.push( { priority, start: t ++ } );

		};

		for ( let i = 0; i < 10; i ++ ) push( PRIORITY.ownMarker );
		for ( let i = 0; i < 5; i ++ ) push( PRIORITY.nearMiss );
		for ( let i = 0; i < 100; i ++ ) push( PRIORITY.footstep );
		expect( active.length ).toBe( MAX_VOICES );
		expect( active.filter( ( v ) => v.priority === PRIORITY.ownMarker ).length ).toBe( 10 );
		expect( active.filter( ( v ) => v.priority === PRIORITY.nearMiss ).length ).toBe( 5 );

	} );

} );

// The body meeting cover (coverTouched): one slap by surface, louder when harder.
import { voiceFor as _voiceFor } from '../../src/audio/mix.js';
import { describe as _describe, it as _it, expect as _expect } from 'vitest';

_describe( 'coverTouched', () => {

	const ctx = { localPlayerId: 'you', listener: { pos: { x: 0, y: 1.6, z: 0 }, forward: { x: 0, y: 0, z: - 1 }, up: { x: 0, y: 1, z: 0 } }, environment: 'outdoor' };
	const ev = ( o ) => ( { playerId: 'you', colliderId: 'bunkerA', point: { x: 0, y: 0, z: - 1 }, surface: 'vinyl', strength: 0.5, ...o } );

	_it( 'is a slap in the surface voice, not spatial for the local player', () => {

		const v = _voiceFor( 'coverTouched', ev(), ctx );
		_expect( v ).toBeTruthy();
		_expect( v.layers.some( ( l ) => l.recipe === 'slap' && l.params.key === 'bunker' ) ).toBe( true );
		_expect( v.spatial ).toBe( false );

	} );

	_it( 'is louder when the body arrives faster, and placed for another player', () => {

		_expect( _voiceFor( 'coverTouched', ev( { strength: 1 } ), ctx ).gain ).toBeGreaterThan( _voiceFor( 'coverTouched', ev( { strength: 0.1 } ), ctx ).gain );
		const other = _voiceFor( 'coverTouched', ev( { playerId: 'bot1', point: { x: 3, y: 0, z: - 6 }, surface: 'plywood' } ), ctx );
		_expect( other.spatial ).toBe( true );
		_expect( other.layers.some( ( l ) => l.params.key === 'plywood' ) ).toBe( true );

	} );

} );

describe( 'paintballs heard up close', () => {

	const passed = ( x, extra = {} ) => voiceFor( 'paintballPassed', { projId: 3, listenerId: 'me', distance: Math.abs( x ), speed: 80, point: { x, y: 1.6, z: 0 }, dir: { x: 0, y: 0, z: 1 }, seed: 11, ...extra }, ctx() );

	it( 'runs the whizz along the ball\'s line, front to back, on the side it passed', () => {

		for ( const x of [ - 0.4, 0.4 ] ) {

			const d = passed( x );
			expect( d.spatial ).toBe( true );
			// Starts ahead (the ball flies toward +z, the listener looks to -z), ends behind.
			expect( d.path.from.z ).toBeLessThan( 0 );
			expect( d.path.to.z ).toBeGreaterThan( 0 );
			expect( d.pos ).toEqual( d.path.from );
			// Always on the side of the closest point.
			for ( const q of [ d.path.from, d.path.to ] ) expect( Math.sign( panOf( listener, q ) ) ).toBe( Math.sign( x ) );
			expect( Math.sign( d.pan ) ).toBe( Math.sign( x ) );

		}

	} );

	it( 'gives every ball its own whistle, the same at every pass', () => {

		const t = ( seed ) => passed( 0.4, { seed } ).layers[ 0 ].params.timbre;
		expect( t( 11 ) ).toEqual( t( 11 ) );
		const tones = new Set();
		for ( let seed = 0; seed < 40; seed ++ ) tones.add( Math.round( t( seed ).tone / 100 ) );
		expect( tones.size ).toBeGreaterThan( 15 );

	} );

	it( 'still plays a near miss without a direction', () => {

		const d = passed( 0.4, { dir: undefined, seed: undefined } );
		expect( d.path ).toBeNull();
		expect( d.layers[ 0 ].params.timbre ).toBeNull();

	} );

	it( 'sounds a hit on another player as a body, on a visor as a visor', () => {

		const hit = ( surface, playerId ) => voiceFor( 'paintballImpact', impact( surface, 'break', { playerId } ), ctx() ).recipe;
		expect( hit( 'fabric', 'b2' ) ).toBe( 'impactBody' );
		expect( hit( 'visor', 'b2' ) ).toBe( 'impactVisor' );
		expect( hit( 'fabric', null ) ).toBe( 'impactFabric' );

	} );

} );

describe( 'a run of shelves that goes over', () => {

	const at = ( z ) => ( { x: 0, y: 0.3, z } );

	it( 'groans as it tips and crashes as it lands, the crash far louder than goods that fall, and heard across the shop', () => {

		const land = ( z ) => voiceFor( 'shelfLanded', { runId: 'r', point: at( z ), under: [] }, ctx() );
		const goods = voiceFor( 'goodsFell', { point: at( - 4 ), count: 6, speed: 7 }, ctx() ), near = land( - 4 ), far = land( - 30 );
		expect( near.layers.map( ( l ) => l.recipe ) ).toEqual( [ 'crash' ] );
		expect( near.gain ).toBeGreaterThan( 2 * goods.gain );
		// 30 m off, at the other end of the shop, it is still as loud as goods falling at 4 m.
		expect( far.gain ).toBeGreaterThan( goods.gain );
		const tip = voiceFor( 'shelfToppled', { runId: 'r', point: at( - 4 ), knockedBy: null }, ctx() ), next = voiceFor( 'shelfToppled', { runId: 's', point: at( - 4 ), knockedBy: 'r' }, ctx() );
		expect( tip.layers.map( ( l ) => l.recipe ) ).toEqual( [ 'creak' ] );
		expect( next.gain ).toBeLessThan( tip.gain ); // the row goes down as one long noise
		expect( near.priority ).toBeGreaterThan( tip.priority );

	} );

	it( 'breaks glass louder than goods that fall and softer than a run that lands, its shards heard as they land', () => {

		const glass = voiceFor( 'glassBroken', { point: at( - 4 ), size: 1, fall: 0.9 }, ctx() );
		const goods = voiceFor( 'goodsFell', { point: at( - 4 ), count: 6, speed: 7 }, ctx() ), land = voiceFor( 'shelfLanded', { runId: 'r', point: at( - 4 ), under: [] }, ctx() );
		expect( glass.layers.map( ( l ) => l.recipe ) ).toEqual( [ 'shatter' ] );
		expect( glass.layers[ 0 ].params.fall ).toBe( 0.9 );
		expect( glass.gain ).toBeGreaterThan( goods.gain );
		expect( glass.gain ).toBeLessThan( land.gain );

	} );

} );
