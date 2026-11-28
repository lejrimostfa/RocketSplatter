import { describe, it, expect, afterEach } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { AUDIO_EVENTS, createAudio } from '../../src/audio/index.js';
import { createEngine } from '../../src/audio/engine.js';
import { voiceFor, SOUND_KEYS, MAX_VOICES } from '../../src/audio/mix.js';
import { impulseData } from '../../src/audio/voicesAmbient.js';
import { createMockAudioContext } from './mockAudioContext.js';

const listener = { pos: { x: 0, y: 1.6, z: 0 }, forward: { x: 0, y: 0, z: - 1 }, up: { x: 0, y: 1, z: 0 } };
const mixCtx = { localPlayerId: 'me', listener, environment: 'outdoor' };

/** Emits one of each audible event, with every surface for impacts and steps. */
function emitAll( bus ) {

	bus.emit( 'shotFired', { projId: 1, shooterId: 'me', origin: { x: 0, y: 1.5, z: 0 }, velocity: { x: 0, y: 0, z: - 85 }, color: 'red', t: 0 } );
	bus.emit( 'shotFired', { projId: 2, shooterId: 'b1', origin: { x: 0, y: 1.5, z: - 30 }, velocity: { x: 0, y: 0, z: 85 }, color: 'blue', t: 0 } );
	bus.emit( 'paintballPassed', { projId: 2, listenerId: 'me', distance: 0.3, speed: 80, point: { x: 0.3, y: 1.6, z: 0 } } );
	for ( const s of SOUND_KEYS ) {

		for ( const outcome of [ 'break', 'bounce' ] ) {

			bus.emit( 'paintballImpact', { projId: 3, shooterId: 'b1', point: { x: 1, y: 1, z: - 3 }, normal: { x: 0, y: 0, z: 1 }, velocity: { x: 0, y: 0, z: 80 }, speed: 80, angle: 1, surface: s, colliderId: 'c-' + s, playerId: null, bodyPart: null, outcome, color: 'blue', seed: 1, t: 0 } );

		}

		for ( const kind of [ 'walk', 'sprint', 'crouch', 'crawl', 'land' ] ) {

			bus.emit( 'footstep', { playerId: 'b1', foot: 'L', point: { x: 0, y: 0, z: - 4 }, yaw: 0, surface: s, speed: 3, kind } );
			bus.emit( 'footstep', { playerId: 'me', foot: 'R', point: { x: 0, y: 0, z: 0 }, yaw: 0, surface: s, speed: 3, kind } );

		}

	}

	bus.emit( 'paintballImpact', { projId: 4, shooterId: 'b1', point: { x: 0, y: 1.4, z: 0 }, speed: 80, surface: 'fabric', playerId: 'me', outcome: 'break' } );
	bus.emit( 'slideStarted', { playerId: 'b1', kind: 'knee', point: { x: 0, y: 0, z: - 5 }, dir: { x: 0, y: 0, z: 1 }, speed: 6, surface: 'soil' } );
	bus.emit( 'slideMoved', { playerId: 'b1', kind: 'knee', from: { x: 0, y: 0, z: - 5 }, to: { x: 0, y: 0, z: - 4.7 }, speed: 4, surface: 'soil' } );
	bus.emit( 'slideEnded', { playerId: 'b1', kind: 'knee', point: { x: 0, y: 0, z: - 4.5 }, distance: 0.5, surface: 'soil' } );
	bus.emit( 'vaultStarted', { playerId: 'b1', colliderId: 'c-bunker', from: { x: 0, y: 0, z: - 4 }, to: { x: 0, y: 0, z: - 6 }, height: 1 } );
	bus.emit( 'postureChanged', { playerId: 'b1', posture: 'prone' } );
	bus.emit( 'postureChanged', { playerId: 'me', posture: 'crouch' } );
	for ( const kind of [ 'dryFire', 'reload', 'rattle' ] ) bus.emit( 'markerEvent', { playerId: 'me', kind } );
	bus.emit( 'playerEliminated', { playerId: 'b1', byId: 'me', bodyPart: 'mask', t: 1 } );
	bus.emit( 'roundStarting', { countdown: 3 } );
	bus.emit( 'roundStarted', { t: 0 } );
	bus.emit( 'roundEnded', { winner: 'red', reason: 'flag', t: 90 } );

}

let audios = [];
const make = ( opts ) => {

	const a = createAudio( opts );
	audios.push( a );
	return a;

};

afterEach( () => {

	for ( const a of audios ) a.dispose();
	audios = [];

} );

describe( 'createAudio', () => {

	it( 'does nothing and never throws without AudioContext', async () => {

		expect( globalThis.AudioContext ).toBeUndefined();
		const bus = createBus();
		const audio = make( { bus, localPlayerId: 'me', occlusion: () => 0.5 } );
		expect( () => emitAll( bus ) ).not.toThrow();
		expect( await audio.resume() ).toBe( false );
		expect( () => {

			audio.setListener( { x: 1, y: 2, z: 3 }, { x: 0, y: 0, z: - 1 }, { x: 0, y: 1, z: 0 } );
			audio.setExertion( 0.8 );
			audio.setEnvironment( 'indoor' );
			audio.setMasterVolume( 0.5 );
			audio.setEnabled( false );
			emitAll( bus );

		} ).not.toThrow();
		const s = audio.stats();
		expect( s.available ).toBe( false );
		expect( s.played ).toBe( 0 );
		expect( s.errors ).toBe( 0 );
		expect( s.events ).toBeGreaterThan( 50 );
		expect( s.ignored ).toBe( s.events );
		expect( s.environment ).toBe( 'indoor' );

	} );

	it( 'works without a bus', () => {

		const audio = make( {} );
		expect( audio.stats().played ).toBe( 0 );

	} );

	it( 'ignores events before resume, plays them after', async () => {

		const bus = createBus();
		const audio = make( { bus, localPlayerId: 'me', createContext: () => createMockAudioContext() } );
		emitAll( bus );
		expect( audio.stats().played ).toBe( 0 );
		expect( await audio.resume() ).toBe( true );
		emitAll( bus );
		const s = audio.stats();
		expect( s.errors ).toBe( 0 );
		expect( s.played ).toBeGreaterThan( 20 );
		expect( s.voices ).toBeLessThanOrEqual( MAX_VOICES );

	} );

	it( 'stays silent when disabled and stops listening after dispose', async () => {

		const bus = createBus();
		const audio = make( { bus, localPlayerId: 'me', createContext: () => createMockAudioContext() } );
		await audio.resume();
		audio.setEnabled( false );
		emitAll( bus );
		expect( audio.stats().played ).toBe( 0 );
		audio.dispose();
		const before = audio.stats().events;
		emitAll( bus );
		expect( audio.stats().events ).toBe( before );

	} );

	it( 'subscribes to every audible event name of the bus contract', () => {

		const seen = new Set();
		const bus = { on: ( type ) => {

			seen.add( type );
			return () => {};

		} };
		make( { bus, localPlayerId: 'me' } );
		for ( const t of AUDIO_EVENTS ) expect( seen.has( t ) ).toBe( true );

	} );

} );

describe( 'engine graph on a strict mock', () => {

	it( 'builds every recipe without a Web Audio error', () => {

		const ac = createMockAudioContext();
		const engine = createEngine( ac );
		engine.setEnvironment( 'indoor' );
		engine.setExertion( 1 );
		const bus = createBus();
		const types = [ 'shotFired', 'paintballPassed', 'paintballImpact', 'footstep', 'slideStarted', 'slideMoved', 'slideEnded', 'vaultStarted', 'postureChanged', 'markerEvent', 'playerEliminated', 'roundStarting', 'roundStarted', 'roundEnded' ];
		for ( const t of types ) bus.on( t, ( p ) => engine.play( voiceFor( t, p, mixCtx ) ) );
		expect( () => emitAll( bus ) ).not.toThrow();
		expect( engine.stats().played ).toBeGreaterThan( 50 );
		for ( let i = 0; i < 40; i ++ ) {

			ac.currentTime += 0.1;
			expect( () => engine.tick() ).not.toThrow();

		}

		engine.dispose();

	} );

	it( 'caps the pool at 24 voices and keeps the own marker', () => {

		const ac = createMockAudioContext();
		const engine = createEngine( ac );
		const step = voiceFor( 'footstep', { playerId: 'b1', point: { x: 0, y: 0, z: - 3 }, surface: 'grass', speed: 3, kind: 'walk' }, mixCtx );
		const mine = voiceFor( 'shotFired', { shooterId: 'me', origin: { x: 0, y: 1.5, z: 0 } }, mixCtx );
		for ( let i = 0; i < 40; i ++ ) engine.play( step );
		expect( engine.stats().voices ).toBe( MAX_VOICES );
		expect( engine.play( mine ) ).toBe( true );
		expect( engine.stats().voices ).toBe( MAX_VOICES );
		expect( engine.stats().evicted ).toBeGreaterThan( 0 );
		for ( let i = 0; i < MAX_VOICES; i ++ ) engine.play( mine );
		expect( engine.play( step ) ).toBe( false );
		expect( engine.stats().dropped ).toBeGreaterThan( 0 );
		engine.dispose();

	} );

	it( 'keeps one voice per slide and frees it on slideEnded', () => {

		const ac = createMockAudioContext();
		const engine = createEngine( ac );
		const base = { playerId: 'b1', kind: 'tactical', speed: 5, surface: 'turf' };
		engine.play( voiceFor( 'slideStarted', { ...base, point: { x: 0, y: 0, z: - 3 } }, mixCtx ) );
		for ( let i = 0; i < 10; i ++ ) engine.play( voiceFor( 'slideMoved', { ...base, from: { x: 0, y: 0, z: - 3 }, to: { x: 0, y: 0, z: - 3 + i * 0.1 } }, mixCtx ) );
		expect( engine.stats().voices ).toBe( 1 );
		engine.play( voiceFor( 'slideEnded', { ...base, point: { x: 0, y: 0, z: - 2 }, distance: 1 }, mixCtx ) );
		expect( engine.stats().voices ).toBe( 0 );
		engine.dispose();

	} );

	it( 'frees finished voices on tick', () => {

		const ac = createMockAudioContext();
		const engine = createEngine( ac );
		engine.play( voiceFor( 'shotFired', { shooterId: 'me', origin: { x: 0, y: 1.5, z: 0 } }, mixCtx ) );
		expect( engine.stats().voices ).toBe( 1 );
		ac.currentTime = 2;
		engine.tick();
		expect( engine.stats().voices ).toBe( 0 );
		engine.dispose();

	} );

} );

describe( 'indoor impulse response', () => {

	it( 'decays about 60 dB at RT60 = 1.4 s', () => {

		const sr = 8000, rt = 1.4;
		let seed = 1;
		const rand = () => ( ( seed = ( seed * 16807 ) % 2147483647 ) / 2147483647 );
		const d = impulseData( Math.floor( sr * rt * 1.25 ), sr, rt, rand );
		const rms = ( t0, t1 ) => {

			let s = 0, n = 0;
			for ( let i = Math.floor( t0 * sr ); i < Math.floor( t1 * sr ); i ++ ) {

				s += d[ i ] * d[ i ];
				n ++;

			}

			return Math.sqrt( s / n );

		};

		const drop = 20 * Math.log10( rms( rt - 0.05, rt + 0.05 ) / rms( 0.05, 0.15 ) );
		// The reference window sits 0.1 s in, so the expected drop is 60 * 1.3 / 1.4.
		expect( drop ).toBeLessThan( - 48 );
		expect( drop ).toBeGreaterThan( - 64 );

	} );

} );
