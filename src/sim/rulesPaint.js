// The paint damage of the rules (rules.js, config damage: 'paint'), for the
// elements mode. A valid hit does not put a player out: it paints his body
// (bodyPaint.js), and he is out when the painted share reaches the
// threshold. The ball's element (elements.js) also puts him under a status:
//   frost   frozen for a moment, then slowed. A hit on a frozen or slowed
//           body shatters the ice: it counts double. No second freeze while
//           the first lasts, nor just after it.
//   magma   burning: the stain grows for a few seconds. On ice it only thaws.
//   bounce  thrown along the ball's way, further when frozen.
//   gravity his gravity is inverted for a while: he falls to the ceiling.
//           A second gravity ball turns him back at once. It is not a
//           status: a body can be frozen or burn on the ceiling.
// One status at a time. Frost puts a fire out, magma thaws ice.
// Standing in magma paints the legs from the feet up (groundBurn, from
// groundEffects.js). A step in water washes the shins and puts a fire out.
// rules.js stays the authority: it calls hit() from its own judge and
// update() with its own clock, and `out` is its own elimination.
// Deterministic for a given event stream.
// Bus: listens to groundBurn, footstep, playerRespawned. Emits bodyChanged,
// statusChanged, playerPushed, gravityChanged (payloads in core/bus.js).

import { createBodyPaint, partAlong } from './bodyPaint.js';
import { ELEMENTS } from './elements.js';

export const PAINT_DEFAULTS = {
	threshold: 0.2, // share of the body painted that puts a player out
	splatRadius: 0.2, // m, what one ball paints on a body (about 6 % of it)
	minGain: 0.02, // the least a hit is worth, even on paint already there
	maskGain: 0.12, // a hit on the mask
	freeze: 2, slow: 3, frostImmunity: 2, // s frozen, then slowed, then safe from a new freeze
	burn: 5, burnTick: 1, burnRate: 0.01, burnGrow: 0.03, // s on fire, s between ticks, share and metres of stain per tick
	push: 6.5, pushUp: 4, frozenPush: 1.8, // m/s a bounce ball gives along its way and up, times this on ice
	scaldRise: 0.04, // standing in magma: m of leg painted per second, about 2 % of the body
	washHeight: 0.45, // m of leg a step in water washes
	flip: 6, // s a gravity ball inverts a body's gravity
};

/**
 * @param {{ bus: { on: Function, emit: Function }, cfg: object, players: Map<string, any>,
 *   out: ( victim: object, byId: string|null, bodyPart: string|null ) => void }} o
 *   players: the rules' own records. out: the rules' elimination.
 */
export function createPaint( { bus, cfg, players, out } ) {

	const P = { ...PAINT_DEFAULTS, ...cfg };
	const bodies = new Map(); // id -> { paint, status, until, then, safeAt, spot, tickAt, by, scald }
	let now = 0;

	const body = ( id ) => {

		if ( ! bodies.has( id ) ) bodies.set( id, { paint: createBodyPaint(), status: null, until: 0, safeAt: 0, spot: null, tickAt: 0, by: null, scald: 0, flipUntil: 0 } );
		return bodies.get( id );

	};

	const changed = ( id, b ) => bus.emit( 'bodyChanged', { playerId: id, fraction: b.paint.fraction, threshold: P.threshold, parts: b.paint.parts } );
	const setStatus = ( id, b, status, seconds = 0 ) => {

		if ( b.status === status && ! status ) return;
		b.status = status; b.until = now + seconds;
		bus.emit( 'statusChanged', { playerId: id, status, seconds, t: now } );

	};

	const setFlip = ( id, b, seconds ) => {

		if ( ! ( seconds > 0 ) && ! ( b.flipUntil > 0 ) ) return;
		b.flipUntil = seconds > 0 ? now + seconds : 0;
		bus.emit( 'gravityChanged', { playerId: id, inverted: seconds > 0, seconds: Math.max( 0, seconds ), t: now } );

	};

	// Out when the threshold is reached. Returns true then.
	function check( id, b, bodyPart = null ) {

		const pl = players.get( id );
		if ( ! pl || ! pl.alive || b.paint.fraction < P.threshold - 1e-9 ) return false;
		setStatus( id, b, null ); setFlip( id, b, 0 );
		out( pl, b.by, bodyPart );
		return true;

	}

	function onBurn( e ) {

		const pl = players.get( e.playerId );
		if ( ! pl || ! pl.alive ) return;
		const b = body( e.playerId );
		b.scald += e.seconds * P.scaldRise;
		if ( ! ( b.paint.scald( b.scald, ELEMENTS.magma.color ) > 0 ) ) return;
		changed( e.playerId, b );
		check( e.playerId, b, 'legL' );

	}

	function onStep( e ) {

		if ( e.surface !== 'water' || ! bodies.has( e.playerId ) ) return;
		const b = body( e.playerId );
		b.scald = 0;
		if ( b.status === 'burning' ) setStatus( e.playerId, b, null );
		if ( b.paint.washLegs( P.washHeight ) > 0 ) changed( e.playerId, b );

	}

	function clear( id ) {

		const b = bodies.get( id );
		if ( ! b ) return;
		b.paint.reset(); b.scald = 0; b.by = null; b.safeAt = 0; b.spot = null;
		setStatus( id, b, null ); setFlip( id, b, 0 );
		changed( id, b );

	}

	const offs = [ bus.on( 'groundBurn', onBurn ), bus.on( 'footstep', onStep ), bus.on( 'playerRespawned', ( e ) => clear( e.playerId ) ) ];

	return {

		params: P,
		/** 'frozen' | 'slowed' | 'burning' | null. */
		status: ( id ) => bodies.get( id )?.status ?? null,
		/** 0 to 1 of the body painted. */
		fraction: ( id ) => bodies.get( id )?.paint.fraction ?? 0,
		/** True while a gravity ball keeps this body's gravity inverted. */
		flipped: ( id ) => ( bodies.get( id )?.flipUntil ?? 0 ) > 0,

		/** A valid hit (rules.js judged it). e: the paintballImpact. */
		hit( victim, e ) {

			const id = victim.id, b = body( id ), el = ELEMENTS[ e.kind ] ? e.kind : null;
			const iced = b.status === 'frozen' || b.status === 'slowed';
			const along = partAlong( e.segment, e.along ?? 0.5 ), around = e.around ?? 0;
			b.by = e.shooterId ?? null;
			let gain = b.paint.paint( e.bodyPart, along, around, P.splatRadius, e.color ?? 0xffffff );
			const least = e.bodyPart === 'mask' ? P.maskGain : P.minGain;
			if ( gain < least ) { b.paint.add( least - gain ); gain = least; }
			if ( iced ) b.paint.add( gain ); // the ice shatters: double

			if ( el === 'frost' ) {

				if ( b.status === 'burning' ) setStatus( id, b, null );
				else if ( ! iced && now >= b.safeAt ) { setStatus( id, b, 'frozen', P.freeze ); b.safeAt = now + P.freeze + P.slow + P.frostImmunity; }

			} else if ( el === 'magma' ) {

				if ( iced ) setStatus( id, b, null );
				else { setStatus( id, b, 'burning', P.burn ); b.spot = { part: e.bodyPart, along, around, r: P.splatRadius }; b.tickAt = now + P.burnTick; }

			} else if ( el === 'gravity' ) setFlip( id, b, b.flipUntil > 0 ? 0 : P.flip );
			else if ( el === 'bounce' && e.velocity ) {

				const v = e.velocity, l = Math.hypot( v.x, v.z ) || 1, k = P.push * ( b.status === 'frozen' ? P.frozenPush : 1 );
				bus.emit( 'playerPushed', { playerId: id, velocity: { x: v.x / l * k, y: P.pushUp, z: v.z / l * k }, byId: b.by, t: now } );

			}

			changed( id, b );
			check( id, b, e.bodyPart );

		},

		update( t ) {

			now = t;
			for ( const [ id, b ] of bodies ) {

				if ( b.flipUntil > 0 && t >= b.flipUntil ) setFlip( id, b, 0 );
				if ( ! b.status ) continue;
				if ( b.status === 'burning' && t >= b.tickAt && t < b.until + 1e-9 ) {

					b.tickAt += P.burnTick; b.spot.r += P.burnGrow;
					const gain = b.paint.paint( b.spot.part, b.spot.along, b.spot.around, b.spot.r, ELEMENTS.magma.color );
					b.paint.add( Math.max( 0, P.burnRate - gain ) );
					changed( id, b );
					if ( check( id, b, b.spot.part ) ) continue;

				}

				if ( t < b.until ) continue;
				if ( b.status === 'frozen' ) setStatus( id, b, 'slowed', P.slow );
				else setStatus( id, b, null );

			}

		},

		reset() { now = 0; for ( const id of bodies.keys() ) clear( id ); },
		dispose() { for ( const off of offs ) off(); },

	};

}
