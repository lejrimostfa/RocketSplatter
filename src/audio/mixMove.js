// Mix decisions for paintball impacts and body movement: footsteps, slides,
// vaults. Pure, no Web Audio. mix.js routes the bus events paintballImpact,
// footstep, slideStarted, slideMoved, slideEnded, vaultStarted and
// coverTouched here.

import { OPEN_CUTOFF, PRIORITY, clamp, finish, isMine, layer, len, own, placed, soundKeyOf } from './mixCore.js';

const cap = ( s ) => s[ 0 ].toUpperCase() + s.slice( 1 );

/** Recipe name of the impact body for a sound key. */
export const impactRecipe = ( key ) => 'impact' + cap( key );

/** Loudness of each impact body before speed and distance. */
const IMPACT_GAIN = { bunker: 1, plywood: 0.9, concrete: 0.6, plastic: 0.55, visor: 0.6, turf: 0.45, mud: 0.45, dirt: 0.4, grass: 0.35, fabric: 0.4, net: 0.2, body: 0.7 };
/** Surfaces a bouncing ball ricochets off, whining. Off the others it thuds, except a net. */
const HARD = new Set( [ 'bunker', 'plywood', 'concrete', 'plastic', 'visor', 'turf' ] );

/** Loudness factor of an impact speed (m/s). */
export const impactSpeedScale = ( speed ) => clamp( Math.pow( Math.max( 0, speed ) / 80, 1.3 ), 0.1, 1.3 );

export function impactVoice( type, p, ctx ) {

	if ( ! p.point ) return null;
	const surfaceKey = soundKeyOf( p.surface );
	// Another player is hit: through the cloth it is a body, a visor stays a visor.
	const key = p.playerId != null && ! isMine( ctx, p.playerId ) && surfaceKey === 'fabric' ? 'body' : surfaceKey;
	const speed = Number.isFinite( p.speed ) ? p.speed : ( p.velocity ? len( p.velocity ) : 70 );
	const head = Number.isFinite( p.angle ) ? 0.6 + 0.4 * Math.sin( clamp( p.angle, 0, Math.PI / 2 ) ) : 1;
	const g = ( IMPACT_GAIN[ key ] ?? 0.4 ) * impactSpeedScale( speed ) * head;
	const params = { key, speed, angle: p.angle, seed: p.seed };
	const layers = [ layer( impactRecipe( key ), 1, params ) ];
	// What the ball does (voicesSplash.js). A bounce reports the speed into the surface.
	const into = Number.isFinite( p.angle ) ? speed * Math.sin( clamp( p.angle, 0, Math.PI / 2 ) ) : speed;
	if ( p.outcome === 'break' ) layers.push( layer( 'splat', key === 'net' ? 0.35 : 0.85, params ) );
	else if ( HARD.has( key ) ) layers.push( layer( 'ricochet', 0.55, { ...params, speed } ) );
	else if ( key !== 'net' ) layers.push( layer( 'bounceSoft', 0.6, { ...params, speed: into } ) );

	if ( isMine( ctx, p.playerId ) ) {

		// A hit on the listener: right on the body, the loudest impact there is.
		layers.push( layer( 'bodyHit', 0.9, params ) );
		return finish( type, PRIORITY.closeImpact, layers, own( ctx, 0.9 * Math.max( g, 0.5 ), OPEN_CUTOFF, 0.1 ) );

	}

	const part = placed( ctx, p.point, 0.75 * g, 1.5, 1, { reverb: 0.4, echo: 0.3 } );
	return finish( type, part.distance < 10 ? PRIORITY.closeImpact : PRIORITY.farImpact, layers, part );

}

const STEP_GAIN = { walk: 0.22, sprint: 0.36, crouch: 0.1, crawl: 0.08, land: 0.5 };

export function footstepVoice( type, p, ctx ) {

	const key = soundKeyOf( p.surface );
	const kind = STEP_GAIN[ p.kind ] ? p.kind : 'walk';
	const g = STEP_GAIN[ kind ] * clamp( 0.7 + 0.08 * ( p.speed || 0 ), 0.7, 1.3 );
	const layers = [ layer( 'step', 1, { key, kind, foot: p.foot } ) ];
	if ( kind === 'sprint' ) layers.push( layer( 'rattle', 0.3, { soft: true } ) );
	if ( kind === 'land' ) layers.push( layer( 'thump', 0.8, { key } ) );
	if ( isMine( ctx, p.playerId ) ) {

		// Own steps: close and dull, no panning.
		return finish( type, PRIORITY.ownMove, layers, own( ctx, g * 0.75, 2400, 0.05 ) );

	}

	if ( ! p.point ) return null;
	const prio = kind === 'land' ? PRIORITY.vault : PRIORITY.footstep;
	return finish( type, prio, layers, placed( ctx, p.point, g, 1, 1.3, { reverb: 0.25 } ) );

}

/**
 * Slides are one looping voice per player, keyed 'slide:<id>':
 * start opens it, move updates speed and position, end fades it.
 */
export function slideVoice( type, p, ctx ) {

	const key = 'slide:' + p.playerId;
	const sound = soundKeyOf( p.surface );
	if ( type === 'slideEnded' ) {

		return { event: type, recipe: 'scrape', layers: [ layer( 'scrape', 1, { key: sound } ) ], priority: PRIORITY.slide, key, action: 'stop', gain: 0, delay: 0 };

	}

	const speed = Math.max( 0, p.speed || 0 );
	const g = 0.28 * clamp( speed / 6, 0.15, 1.2 );
	const params = { key: sound, speed, kind: p.kind };
	const pos = type === 'slideMoved' ? p.to : p.point;
	const action = type === 'slideStarted' ? 'start' : 'update';
	const extra = { key, action, loop: true };
	const layers = [ layer( 'scrape', 1, params ) ];
	if ( isMine( ctx, p.playerId ) ) return finish( type, PRIORITY.ownMove, layers, own( ctx, g, 5000, 0.05 ), extra );
	if ( ! pos ) return null;
	const part = placed( ctx, pos, g, 1, 1.2, { reverb: 0.25 } );
	// An update must reach the loop even when it gets quiet, to keep it in step.
	if ( action === 'update' ) part.gain = Math.max( part.gain, 0.0031 );
	return finish( type, PRIORITY.slide, layers, part, extra );

}

export function vaultVoice( type, p, ctx ) {

	let surface;
	try {

		surface = typeof ctx.colliderSurface === 'function' ? ctx.colliderSurface( p.colliderId ) : undefined;

	} catch ( e ) {

		surface = undefined;

	}

	const key = soundKeyOf( surface || 'plywood' );
	const layers = [ layer( 'slap', 1, { key } ), layer( 'gear', 0.5, { posture: 'vault' } ) ];
	if ( isMine( ctx, p.playerId ) ) return finish( type, PRIORITY.ownMove, layers, own( ctx, 0.35, 7000, 0.1 ) );
	if ( ! p.from ) return null;
	const pos = { x: p.from.x, y: p.from.y + ( p.height || 1 ) * 0.9, z: p.from.z };
	return finish( type, PRIORITY.vault, layers, placed( ctx, pos, 0.32, 1, 1.2, { reverb: 0.3 } ) );

}

// The body meeting cover: a dull slap of cloth and gear on the surface.
export function coverVoice( type, p, ctx ) {

	const key = soundKeyOf( p.surface || 'plywood' ), k = 0.35 + 0.65 * Math.min( 1, Math.max( 0, p.strength ?? 0.5 ) );
	const layers = [ layer( 'slap', 0.7, { key } ), layer( 'gear', 0.6, { posture: 'crouch' } ) ];
	if ( isMine( ctx, p.playerId ) ) return finish( type, PRIORITY.ownMove, layers, own( ctx, 0.3 * k, 5200, 0.1 ) );
	if ( ! p.point ) return null;
	return finish( type, PRIORITY.vault, layers, placed( ctx, { x: p.point.x, y: p.point.y + 1, z: p.point.z }, 0.26 * k, 1, 1.2, { reverb: 0.3 } ) );

}

// Goods of a shelf striking the floor: a clatter of plastic and card, one knock per pack up to six,
// louder for a hard fall. Heard from where they land.
export function goodsVoice( type, p, ctx ) {

	if ( ! p.point ) return null;
	const count = clamp( Math.round( p.count || 1 ), 1, 6 ), k = clamp( ( p.speed ?? 3 ) / 5, 0.25, 1 );
	return finish( type, PRIORITY.vault, [ layer( 'clatter', 1, { count } ) ], placed( ctx, p.point, 0.34 * k * ( 0.7 + 0.05 * count ), 1.5, 1.1, { reverb: 0.35 } ) );

}

// A civilian cries out: a short cry when a ball breaks on him, a longer scream when he takes fright.
// It carries far and rings in the hall, and holds its voice above the steps and the gear.
export function screamVoice( type, p, ctx ) {

	if ( ! p.point ) return null;
	const hit = p.kind === 'hit';
	return finish( type, PRIORITY.slide + 3, [ layer( 'scream', 1, { pitch: clamp( p.pitch ?? 1, 0.7, 1.5 ), hit } ) ], placed( ctx, p.point, hit ? 0.5 : 0.42, 2.5, 0.9, { reverb: 0.55, echo: 0.4 } ) );

}

// A run of shelves goes over. Toppled: the groan of its frame as it tips, where it stands. Landed: the crash,
// the loudest thing in the shop after a marker, heard from one end to the other and ringing in the hall.
// A run knocked by its neighbour groans more softly: the row goes down as one long noise, not as seven.
export function shelfVoice( type, p, ctx ) {

	if ( ! p.point ) return null;
	if ( type === 'shelfToppled' ) return finish( type, PRIORITY.farImpact, [ layer( 'creak', 1, {} ) ], placed( ctx, p.point, p.knockedBy ? 0.3 : 0.55, 2.5, 0.9, { reverb: 0.4 } ) );
	return finish( type, PRIORITY.closeImpact, [ layer( 'crash', 1, {} ) ], placed( ctx, p.point, 1.0, 4, 0.7, { reverb: 0.7, echo: 0.6 } ) );

}

// A pane of glass breaks (levels/skylights.js): a loud crack that rings in the hall, and the shards that land
// p.fall seconds later (voicesGlass.js). Louder than a shelf's goods, below a shelf's crash.
export function glassVoice( type, p, ctx ) {

	if ( ! p.point ) return null;
	return finish( type, PRIORITY.farImpact, [ layer( 'shatter', 1, { size: p.size ?? 1, fall: p.fall ?? 0 } ) ], placed( ctx, p.point, 0.8, 3, 0.8, { reverb: 0.6, echo: 0.4 } ) );

}
