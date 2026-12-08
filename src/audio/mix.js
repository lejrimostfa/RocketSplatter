// Pure mix decisions of the tactical audio. No Web Audio here, so node tests
// cover every rule. index.js receives a bus event, calls voiceFor(), and
// hands the descriptor to engine.js, which builds the graph.
//
// A descriptor says which recipes to play (layers), how loud, how late (sound
// travels at 343 m/s), how dull (air absorption, occlusion), whether it is
// spatialized and with what priority it holds a pooled voice.

import { MAX_VOICES, OPEN_CUTOFF, PRIORITY, clamp, finish, isMine, layer, len, own, panOf, placed, sub } from './mixCore.js';
import { footstepVoice, impactVoice, slideVoice, vaultVoice, coverVoice, goodsVoice, screamVoice, shelfVoice, glassVoice } from './mixMove.js';
import { flyBy, whizzDuration, whizzTimbre } from './mixWhizz.js';

export * from './mixCore.js';

/**
 * Decides the voice for one bus event. Returns a descriptor or null (nothing to play).
 * @param {string} type  bus event name
 * @param {any} p        its payload
 * @param {{ localPlayerId:string, listener:{pos:any,forward:any,up:any},
 *   environment:'outdoor'|'indoor', occlusion?:(pos:any)=>number,
 *   colliderSurface?:(id:string)=>string|undefined, playerPos?:(id:string)=>any }} ctx
 */
export function voiceFor( type, p, ctx ) {

	if ( ! p && type !== 'roundStarted' ) return null;
	const mine = ( id ) => isMine( ctx, id );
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
			// The sound runs along the ball's line, front to back on the side it passed (mixWhizz.js).
			const path = flyBy( p.point, p.dir, d, p.speed || 80 );
			const part = { ...own( ctx, g, OPEN_CUTOFF, 0 ), pos: path ? { ...path.from } : { ...p.point }, spatial: true, distance: d };
			const params = { speed: p.speed || 80, distance: d, dur: whizzDuration( d, p.speed || 80 ), timbre: Number.isFinite( p.seed ) ? whizzTimbre( p.seed ) : null };
			return finish( type, PRIORITY.nearMiss, [ layer( 'whizz', 1, params ) ], part, { pan: panOf( ctx.listener, p.point ), path } );

		}

		case 'paintballImpact': return impactVoice( type, p, ctx );
		case 'footstep': return footstepVoice( type, p, ctx );
		case 'slideStarted':
		case 'slideMoved':
		case 'slideEnded': return slideVoice( type, p, ctx );
		case 'vaultStarted': return vaultVoice( type, p, ctx );
		case 'coverTouched': return coverVoice( type, p, ctx );
		case 'goodsFell': return goodsVoice( type, p, ctx );
		case 'glassBroken': return glassVoice( type, p, ctx );
		case 'shelfToppled':
		case 'shelfLanded': return shelfVoice( type, p, ctx );
		case 'civilianScreamed': return screamVoice( type, p, ctx );

		case 'postureChanged': {

			const lay = [ layer( 'gear', 1, { posture: p.posture } ) ];
			if ( mine( p.playerId ) ) return finish( type, PRIORITY.ownMove, lay, own( ctx, 0.18, 6000, 0.1 ) );
			const at = p.point || ( typeof ctx.playerPos === 'function' ? ctx.playerPos( p.playerId ) : null );
			return at ? finish( type, PRIORITY.gear, lay, placed( ctx, { x: at.x, y: at.y + 1, z: at.z }, 0.16, 1, 1.2, { reverb: 0.2 } ) ) : null;

		}

		case 'markerEvent': {

			if ( ! mine( p.playerId ) ) return null;
			// The lid of the hopper snaps like the dry click, softer. A knock of the
			// heap on the shell (hopper.js) is a short rattle, soft when it is light.
			const click = p.kind === 'dryFire' || p.kind === 'lid';
			return finish( type, PRIORITY.ownMove, [ layer( click ? 'dryFire' : 'rattle', p.kind === 'lid' ? 0.6 : 1, { long: p.kind === 'reload', soft: !! p.soft } ) ], own( ctx, 0.3, 9000, 0.1 ) );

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
