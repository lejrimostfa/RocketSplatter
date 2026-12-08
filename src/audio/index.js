// Tactical procedural audio. createAudio() subscribes to the bus events
// below, turns each one into a descriptor with voiceFor() (mix.js, pure) and
// plays it through the Web Audio engine (engine.js). Breathing follows
// setExertion(), the acoustics follow setEnvironment(), the listener follows
// setListener(). Everything is synthesized, no sample files.
//
// Safe in node and before a user gesture: without AudioContext, or before
// resume(), events are counted and ignored, and nothing throws.

import { voiceFor } from './mix.js';
import { createEngine } from './engine.js';

export const AUDIO_EVENTS = [
	'shotFired', 'paintballPassed', 'paintballImpact', 'footstep',
	'slideStarted', 'slideMoved', 'slideEnded', 'vaultStarted', 'coverTouched', 'postureChanged',
	'markerEvent', 'playerEliminated', 'roundStarting', 'roundStarted', 'roundEnded',
	'civilianScreamed', // a civilian cries out (levels/life.js)
	'shelfToppled', 'shelfLanded', // a run of shelves goes over, then strikes the floor (levels/toppleWire.js)
	'goodsFell', // packs of a shelf struck the floor (levels/runtime/supermarket.js)
	'glassBroken', // a pane of a skylight broke (levels/skylights.js)
];

const v3 = ( v, d ) => ( v && Number.isFinite( v.x ) && Number.isFinite( v.y ) && Number.isFinite( v.z ) ? { x: v.x, y: v.y, z: v.z } : d );

/**
 * @param {{ bus:{on:Function}, localPlayerId:string, occlusion?:(pos:any)=>number,
 *   colliderSurface?:(colliderId:string)=>string|undefined,
 *   createContext?:()=>BaseAudioContext }} opts
 */
export function createAudio( { bus, localPlayerId, occlusion, colliderSurface, createContext } = {} ) {

	const listener = { pos: { x: 0, y: 1.6, z: 0 }, forward: { x: 0, y: 0, z: - 1 }, up: { x: 0, y: 1, z: 0 } };
	const settings = { environment: 'outdoor', exertion: 0, volume: 0.8, enabled: true };
	const counts = { events: 0, played: 0, ignored: 0, culled: 0, errors: 0 };
	const surfaces = new Map(); // colliderId -> surface, learned from impacts
	const positions = new Map(); // playerId -> where it was last heard
	let engine = null, disposed = false;

	const ctx = {
		localPlayerId, listener, environment: settings.environment, occlusion,
		colliderSurface: ( id ) => {

			const s = typeof colliderSurface === 'function' ? colliderSurface( id ) : undefined;
			return s || surfaces.get( id );

		},
		playerPos: ( id ) => positions.get( id ),
	};

	function learn( type, p ) {

		if ( ! p ) return;
		if ( type === 'paintballImpact' && p.colliderId && p.colliderId !== 'ground' && p.surface ) surfaces.set( p.colliderId, p.surface );
		const pos = type === 'footstep' ? p.point : type === 'slideMoved' ? p.to : type === 'slideStarted' ? p.point
			: type === 'vaultStarted' ? p.from : type === 'coverTouched' ? p.point : type === 'shotFired' ? p.origin : null;
		const id = type === 'shotFired' ? p.shooterId : p.playerId;
		if ( pos && id != null ) positions.set( id, pos );

	}

	function onEvent( type, p ) {

		counts.events ++;
		try {

			learn( type, p );
			if ( disposed || ! engine || ! settings.enabled || ! engine.running() ) {

				counts.ignored ++;
				return;

			}

			ctx.environment = settings.environment;
			const d = voiceFor( type, p, ctx );
			if ( ! d ) counts.culled ++;
			else if ( engine.play( d ) ) counts.played ++;

		} catch ( e ) {

			counts.errors ++;

		}

	}

	const offs = [];
	if ( bus && typeof bus.on === 'function' ) {

		for ( const type of AUDIO_EVENTS ) {

			const fn = ( p ) => onEvent( type, p );
			const off = bus.on( type, fn );
			offs.push( typeof off === 'function' ? off : () => bus.off && bus.off( type, fn ) );

		}

	}

	function contextFactory() {

		if ( typeof createContext === 'function' ) return createContext;
		const C = globalThis.AudioContext || globalThis.webkitAudioContext;
		if ( ! C ) return null;
		return () => {

			try {

				return new C( { latencyHint: 'interactive' } );

			} catch ( e ) {

				return new C(); // older Safari rejects the options object

			}

		};

	}

	function applySettings() {

		engine.setListener( listener.pos, listener.forward, listener.up );
		engine.setEnvironment( settings.environment );
		engine.setExertion( settings.exertion );
		engine.setMasterVolume( settings.volume );
		engine.setEnabled( settings.enabled );

	}

	const guard = ( fn ) => {

		try {

			if ( engine && ! disposed ) fn( engine );

		} catch ( e ) {

			counts.errors ++;

		}

	};

	return {
		/** Call from a user gesture. Resolves true when the audio runs. */
		resume() {

			if ( disposed ) return Promise.resolve( false );
			if ( ! engine ) {

				const make = contextFactory();
				if ( ! make ) return Promise.resolve( false );
				try {

					engine = createEngine( make() );
					applySettings();

				} catch ( e ) {

					counts.errors ++;
					engine = null;
					return Promise.resolve( false );

				}

			}

			return Promise.resolve( engine.resume() ).then( () => engine.running(), () => false );

		},
		setListener( pos, forward, up ) {

			listener.pos = v3( pos, listener.pos );
			listener.forward = v3( forward, listener.forward );
			listener.up = v3( up, listener.up );
			guard( ( e ) => e.setListener( listener.pos, listener.forward, listener.up ) );

		},
		setExertion( x ) {

			settings.exertion = Math.min( 1, Math.max( 0, Number( x ) || 0 ) );
			guard( ( e ) => e.setExertion( settings.exertion ) );

		},
		setEnvironment( env ) {

			settings.environment = env === 'indoor' ? 'indoor' : 'outdoor';
			guard( ( e ) => e.setEnvironment( settings.environment ) );

		},
		setMasterVolume( v ) {

			settings.volume = Math.min( 1, Math.max( 0, Number( v ) || 0 ) );
			guard( ( e ) => e.setMasterVolume( settings.volume ) );

		},
		setEnabled( on ) {

			settings.enabled = !! on;
			guard( ( e ) => e.setEnabled( settings.enabled ) );

		},
		dispose() {

			if ( disposed ) return;
			guard( ( e ) => e.dispose() );
			disposed = true;
			for ( const off of offs ) off();
			engine = null;

		},
		stats() {

			const es = engine ? engine.stats() : { voices: 0, maxVoices: 24, state: 'none', dropped: 0, evicted: 0 };
			return {
				available: !! contextFactory(), running: !! engine && engine.running(), enabled: settings.enabled,
				environment: settings.environment, exertion: settings.exertion, volume: settings.volume,
				voices: es.voices, maxVoices: es.maxVoices, state: es.state, dropped: es.dropped, evicted: es.evicted,
				...counts,
			};

		},
	};

}
