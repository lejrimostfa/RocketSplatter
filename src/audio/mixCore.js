// Shared mix rules of the tactical audio: the distance law, the propagation
// delay, air absorption, occlusion, environment sends, the breath cycle and
// the helpers that build descriptors. Pure, no Web Audio. mix.js and
// mixMove.js use it to turn bus events into voice descriptors.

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

export const SOUND_KEYS = [ 'grass', 'mud', 'dirt', 'turf', 'concrete', 'plywood', 'bunker', 'fabric', 'plastic', 'net', 'visor' ];

/** Surface name (SURFACES key) or sound key to a sound key. Unknown gives 'dirt'. */
export function soundKeyOf( surface ) {

	if ( SURFACES[ surface ] ) return SURFACES[ surface ].sound;
	return SOUND_KEYS.includes( surface ) ? surface : 'dirt';

}

export const clamp = ( x, a, b ) => Math.min( b, Math.max( a, x ) );
export const len = ( v ) => Math.hypot( v.x, v.y, v.z );
export const sub = ( a, b ) => ( { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z } );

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
export function placed( ctx, pos, base, ref, rolloff, sends ) {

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
export function own( ctx, base, lowpass, reverb = 0.15 ) {

	const env = environmentMix( ctx.environment );
	return { pos: null, distance: 0, occlusion: 0, spatial: false, gain: base, delay: 0, lowpass, reverbSend: env.reverb * reverb, echoSend: 0 };

}

export const layer = ( recipe, gain = 1, params = {} ) => ( { recipe, gain, params } );

export function finish( event, priority, layers, part, extra = {} ) {

	if ( ! part.gain || part.gain < MIN_GAIN ) return null;
	return { event, recipe: layers[ 0 ].recipe, layers, priority, ...part, ...extra };

}

export const isMine = ( ctx, id ) => id != null && id === ctx.localPlayerId;
