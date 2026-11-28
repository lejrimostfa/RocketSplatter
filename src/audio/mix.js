// Pure mix decisions of the tactical audio. No Web Audio here, so node tests
// cover every rule. index.js receives a bus event, calls voiceFor(), and
// hands the descriptor to engine.js, which builds the graph.
//
// A descriptor says which recipes to play (layers), how loud, how late (sound
// travels at 343 m/s), how dull (air absorption, occlusion), whether it is
// spatialized and with what priority it holds a pooled voice.

import { SURFACES } from '../core/surfaces.js';

export const SPEED_OF_SOUND = 343;
export const MAX_VOICES = 24;
export const MIN_GAIN = 0.003; // quieter voices are culled
export const OPEN_CUTOFF = 20000;

/** Higher holds a voice longer. Order from the brief. */
export const PRIORITY = {
	ownMarker: 100, ui: 95, nearMiss: 90, closeImpact: 80, otherMarker: 70,
	ownMove: 55, farImpact: 50, slide: 45, vault: 42, footstep: 30, gear: 25,
};

export const SOUND_KEYS = [ 'grass', 'mud', 'dirt', 'turf', 'concrete', 'plywood', 'bunker', 'fabric', 'plastic', 'net' ];

/** Surface name (SURFACES key) or sound key to a sound key. Unknown gives 'dirt'. */
export function soundKeyOf( surface ) {

	if ( SURFACES[ surface ] ) return SURFACES[ surface ].sound;
	return SOUND_KEYS.includes( surface ) ? surface : 'dirt';

}

const clamp = ( x, a, b ) => Math.min( b, Math.max( a, x ) );
const len = ( v ) => Math.hypot( v.x, v.y, v.z );
const sub = ( a, b ) => ( { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z } );

/** Inverse distance law (Web Audio 'inverse' model). 1 at `ref`, falls with `rolloff`. */
export function distanceGain( d, ref = 1, rolloff = 1 ) {

	return ref / ( ref + rolloff * ( Math.max( d, ref ) - ref ) );

}

export function propagationDelay( d ) {

	return Math.max( 0, d ) / SPEED_OF_SOUND;

}

/** Air absorption as a low-pass cutoff: far sounds lose their highs. */
export function airCutoff( d ) {

	return clamp( OPEN_CUTOFF / ( 1 + Math.max( 0, d ) / 18 ), 1800, OPEN_CUTOFF );

}

/** Occlusion 0..1 to a gain factor and a cutoff ceiling. */
export function occlusionMix( o ) {

	const k = clamp( Number.isFinite( o ) ? o : 0, 0, 1 );
	return { gain: 1 - 0.6 * k, cutoff: OPEN_CUTOFF * Math.pow( 450 / OPEN_CUTOFF, k ) };

}

export function environmentMix( env ) {

	return env === 'indoor'
		? { reverb: 0.55, echo: 0, echoDelay: 0, bed: 'hum', rt60: 1.4 }
		: { reverb: 0.04, echo: 0.22, echoDelay: 0.24, bed: 'wind', rt60: 0 };

}

/** Breath cycle from exertion 0..1: period, phase lengths, loudness, mask filter. */
export function breathParams( x ) {

	const e = clamp( Number.isFinite( x ) ? x : 0, 0, 1 );
	const period = 5 - 3.4 * e; // 12 to 37 breaths a minute
	return {
		period,
		inhale: period * ( 0.38 + 0.06 * e ),
		exhale: period * ( 0.45 + 0.05 * e ),
		gain: 0.012 + 0.2 * e * e,
		cutoff: 1300 + 1500 * e, // inside a mask: muffled, brighter when panting
		voiced: 0.15 * e, // low rasp when out of breath
	};

}

/** Left -1 .. right 1 of a point seen from the listener. */
export function panOf( listener, pos ) {

	const f = listener.forward, u = listener.up;
	const r = { x: f.y * u.z - f.z * u.y, y: f.z * u.x - f.x * u.z, z: f.x * u.y - f.y * u.x };
	const d = sub( pos, listener.pos );
	const l = len( d ) || 1;
	const rl = len( r ) || 1;
	return clamp( ( d.x * r.x + d.y * r.y + d.z * r.z ) / ( l * rl ), - 1, 1 );

}

/**
 * Common part of a spatial descriptor: distance, delay, air and occlusion.
 * `ref` and `rolloff` shape the distance law of this kind of sound.
 */
function placed( ctx, pos, base, ref, rolloff, sends ) {

	const d = len( sub( pos, ctx.listener.pos ) );
	let occ = 0;
	if ( typeof ctx.occlusion === 'function' ) {

		try {

			occ = clamp( Number( ctx.occlusion( pos ) ) || 0, 0, 1 );

		} catch ( e ) {

			occ = 0;

		}

	}

	const om = occlusionMix( occ );
	const env = environmentMix( ctx.environment );
	const far = Math.min( 1, d / 30 );
	return {
		pos: { x: pos.x, y: pos.y, z: pos.z }, distance: d, occlusion: occ, spatial: true,
		gain: base * distanceGain( d, ref, rolloff ) * om.gain,
		delay: propagationDelay( d ),
		lowpass: Math.min( airCutoff( d ), om.cutoff ),
		reverbSend: env.reverb * ( sends.reverb ?? 0.4 ) * ( 0.5 + 0.5 * far ),
		echoSend: env.echo * ( sends.echo ?? 0 ) * ( 0.4 + 0.6 * far ),
	};

}

/** Non spatial descriptor part: the listener's own sounds and the referee. */
function own( ctx, base, lowpass, reverb = 0.15 ) {

	const env = environmentMix( ctx.environment );
	return { pos: null, distance: 0, occlusion: 0, spatial: false, gain: base, delay: 0, lowpass, reverbSend: env.reverb * reverb, echoSend: 0 };

}

const layer = ( recipe, gain = 1, params = {} ) => ( { recipe, gain, params } );

function finish( event, priority, layers, part, extra = {} ) {

	if ( ! part.gain || part.gain < MIN_GAIN ) return null;
	return { event, recipe: layers[ 0 ].recipe, layers, priority, ...part, ...extra };

}

import { impactVoice, footstepVoice, slideVoice, vaultVoice } from './mixMove.js';

/**
 * Decides the voice for one bus event. Returns a descriptor or null (nothing to play).
 * @param {string} type  bus event name
 * @param {any} p        its payload
 * @param {{ localPlayerId:string, listener:{pos:any,forward:any,up:any},
 *   environment:'outdoor'|'indoor', occlusion?:(pos:any)=>number,
 *   colliderSurface?:(id:string)=>string|undefined }} ctx
 */
export function voiceFor( type, p, ctx ) {

	if ( ! p && type !== 'roundStarted' ) return null;
	const mine = ( id ) => id != null && id === ctx.localPlayerId;
	const tools = { placed, own, layer, finish, mine };
	switch ( type ) {

		case 'shotFired': {

			if ( mine( p.shooterId ) ) return finish( type, PRIORITY.ownMarker, [ layer( 'marker', 1, { own: true } ) ], own( ctx, 0.9, OPEN_CUTOFF, 0.25 ) );
			if ( ! p.origin ) return null;
			const part = placed( ctx, p.origin, 0.95, 2.5, 0.55, { reverb: 0.6, echo: 1 } );
			return finish( type, PRIORITY.otherMarker, [ layer( 'marker', 1, { own: false, distance: part.distance } ) ], part );

		}

		case 'paintballPassed': {

			if ( ! mine( p.listenerId ) || ! p.point ) return null;
			const d = Number.isFinite( p.distance ) ? p.distance : len( sub( p.point, ctx.listener.pos ) );
			const g = 0.75 * clamp( 0.6 / ( d + 0.25 ), 0.08, 1 ) * clamp( ( p.speed || 80 ) / 80, 0.5, 1.2 );
			const part = { ...own( ctx, g, OPEN_CUTOFF, 0 ), pos: { ...p.point }, spatial: true, distance: d };
			return finish( type, PRIORITY.nearMiss, [ layer( 'whizz', 1, { speed: p.speed || 80, distance: d } ) ], part, { pan: panOf( ctx.listener, p.point ) } );

		}

		case 'paintballImpact': return impactVoice( type, p, ctx, tools );
		case 'footstep': return footstepVoice( type, p, ctx, tools );
		case 'slideStarted':
		case 'slideMoved':
		case 'slideEnded': return slideVoice( type, p, ctx, tools );
		case 'vaultStarted': return vaultVoice( type, p, ctx, tools );

		case 'postureChanged': {

			const lay = [ layer( 'gear', 1, { posture: p.posture } ) ];
			if ( mine( p.playerId ) ) return finish( type, PRIORITY.ownMove, lay, own( ctx, 0.18, 6000, 0.1 ) );
			return p.point ? finish( type, PRIORITY.gear, lay, placed( ctx, p.point, 0.16, 1, 1.2, { reverb: 0.2 } ) ) : null;

		}

		case 'markerEvent': {

			if ( ! mine( p.playerId ) ) return null;
			const recipe = p.kind === 'dryFire' ? 'dryFire' : 'rattle';
			return finish( type, PRIORITY.ownMove, [ layer( recipe, 1, { long: p.kind === 'reload' } ) ], own( ctx, 0.3, 9000, 0.1 ) );

		}

		case 'playerEliminated':
			return finish( type, PRIORITY.ui, [ layer( 'whistle', 1, { mine: mine( p.playerId ) } ) ], own( ctx, 0.35, OPEN_CUTOFF, 0.5 ) );
		case 'roundStarting': {

			const count = clamp( Math.round( Number( p.countdown ) || 3 ), 1, 10 );
			return finish( type, PRIORITY.ui, [ layer( 'beeps', 1, { count } ) ], own( ctx, 0.3, OPEN_CUTOFF, 0.3 ), { key: 'countdown' } );

		}

		case 'roundStarted':
			return finish( type, PRIORITY.ui, [ layer( 'horn', 1 ) ], own( ctx, 0.4, OPEN_CUTOFF, 0.6 ), { key: 'countdown' } );
		case 'roundEnded':
			return finish( type, PRIORITY.ui, [ layer( 'whistle', 1, { long: true } ) ], own( ctx, 0.35, OPEN_CUTOFF, 0.5 ) );

	}

	return null;

}

/**
 * Voice pool decision. `active` are the playing voices ({ priority, start }).
 * Returns { accept, evict } where evict is the voice to stop, or null.
 * The lowest priority voice goes first, the oldest among equals. A newcomer
 * that ranks below every playing voice is dropped.
 */
export function allocate( active, incoming, limit = MAX_VOICES ) {

	if ( active.length < limit ) return { accept: true, evict: null };
	let low = null;
	for ( const v of active ) {

		if ( ! low || v.priority < low.priority || ( v.priority === low.priority && v.start < low.start ) ) low = v;

	}

	if ( low && low.priority <= incoming.priority ) return { accept: true, evict: low };
	return { accept: false, evict: null };

}
