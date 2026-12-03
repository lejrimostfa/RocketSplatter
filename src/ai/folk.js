// The other people of the street: they live their own routine and never
// chase. Some only fill the street (a jogger, a boy with a ball). Some are
// witnesses (a neighbour gardening, an old man on a bench, the postman, the
// mayor's dog): when one of them sees the child, it calls out. The call is a
// loud sound at the child's place, so the mayor and the cop hear it with
// their own ears (ai/adultSenses.js) and walk over to check.
//
//   route     stops in order, looped: { x, z, wait, face, clip }. One stop: a post.
//   busy      { clip, on, off }: at a stop, on seconds busy (head down, blind),
//             then off seconds looking up. The rhythm is fixed, so a child learns it.
//   sight     params over ADULT_DEFAULTS (sightRange, fovDeg...), or null: no eyes.
//   call      { loudness, every, clip, time }: the call, its reach in metres, the
//             shortest time between two calls, and how long the call pose lasts.
//
// The body is moved by hand along the route: no mover, no physics. Each stop
// is a place it can stand. A folk never leaves its round.
// think( dt, frame ) -> { pos, yaw, clip, speed, events, sounds }
// Event bus: none. splat.js forwards the events (said, called) and adds the
// sounds to what the adults hear this frame.

import { ADULT_DEFAULTS } from './adultParams.js';
import { createSenses } from './adultSenses.js';
import { createLines } from './adultLines.js';
import { hashId, makeRng } from './botParams.js';

export const FOLK_DEFAULTS = Object.freeze( {
	...ADULT_DEFAULTS,
	sightRange: 7, fovDeg: 110, allRoundRange: 0.8,
	noticeNear: 0.6, noticeFar: 3.0, // slower to notice than the mayor: they are not looking for anyone
	turnRate: 3, // rad/s
	accel: 2.2, // m/s2: he gets up to his pace and slows into a stop
	lineGap: 4,
} );

const wrap = ( a ) => Math.atan2( Math.sin( a ), Math.cos( a ) );
// yaw 0 faces -Z (north), as the movers do.
const yawTo = ( from, to ) => Math.atan2( - ( to.x - from.x ), - ( to.z - from.z ) );

/**
 * @param {object} o
 * @param {string} o.id
 * @param {object} o.world      for the sight casts (segmentCast) and the ground (groundAt)
 * @param {Array<{x:number,z:number,wait?:number,face?:number,clip?:string}>} o.route
 * @param {number} [o.speed]    m/s between stops
 * @param {string} [o.gait]     clip while moving
 * @param {string} [o.idle]     clip while standing
 * @param {{clip:string,on:number,off:number}} [o.busy]
 * @param {object|null} [o.sight]
 * @param {{loudness:number,every:number,clip:string,time:number}} [o.call]
 * @param {Record<string,string[]>} [o.lines]  { call: [...] }
 * @param {number} [o.eyeHeight]
 */
export function createFolk( { id, world, route, speed = 1.3, gait = 'Walk', idle = 'Idle', busy = null, sight = null,
	call = null, lines = null, eyeHeight = 1.6, rng } ) {

	const P = { ...FOLK_DEFAULTS, ...( sight || {} ) };
	const random = typeof rng === 'function' ? rng : makeRng( hashId( id ) );
	const senses = sight ? createSenses( { id, world, P, rng: random } ) : null;
	const talk = lines ? createLines( { rng: random, P, lines } ) : null;
	const stops = route.map( ( s ) => ( { wait: 0, ...s } ) );
	const s = {};

	function reset() {

		const a = stops[ 0 ];
		Object.assign( s, { t: 0, i: 0, pos: { x: a.x, y: ground( a.x, a.z ), z: a.z }, yaw: a.face ?? 0, waited: 0, v: 0,
			moving: false, notice: 0, alert: 0, calledAt: - Infinity, callUntil: - Infinity, callYaw: 0 } );

	}

	// world.groundAt may be a stand height (village: the drive's slab over the ditch).
	const ground = ( x, z ) => world.groundAt ? world.groundAt( x, z ).y : 0;
	const turn = ( want, dt ) => { const d = wrap( want - s.yaw ); s.yaw = wrap( s.yaw + Math.sign( d ) * Math.min( Math.abs( d ), P.turnRate * dt ) ); };
	/** Busy (head down, blind) at this moment of the stop? */
	const busyNow = () => !! busy && ! s.moving && ( s.waited % ( busy.on + busy.off ) ) < busy.on;

	reset();

	function think( dt, frame = {} ) {

		s.t += dt;
		const events = [], sounds = [];
		const calling = s.t < s.callUntil;
		let clip = idle, moved = 0;

		if ( calling ) {

			turn( s.callYaw, dt );
			clip = call.clip;

		} else {

			const stop = stops[ s.i ];
			if ( ! s.moving ) {

				s.waited += dt;
				if ( stop.face != null ) turn( stop.face, dt );
				clip = busyNow() ? busy.clip : ( stop.clip ?? idle );
				if ( stops.length > 1 && s.waited >= stop.wait ) { s.moving = true; s.i = ( s.i + 1 ) % stops.length; }

			}

			if ( s.moving ) {

				const to = stops[ s.i ], dx = to.x - s.pos.x, dz = to.z - s.pos.z, d = Math.hypot( dx, dz );
				// Up to his pace over the first steps, and down again so that he stops at the stop.
				s.v = Math.min( speed, s.v + P.accel * dt, Math.sqrt( 2 * P.accel * d ) + 0.15 );
				const step = Math.min( d, s.v * dt );
				if ( d > 1e-6 ) { s.pos.x += dx / d * step; s.pos.z += dz / d * step; turn( yawTo( s.pos, to ), dt ); }
				moved = step;
				clip = gait;
				if ( d - step < 0.02 ) { s.moving = false; s.waited = 0; s.v = 0; }

			}

			s.pos.y = ground( s.pos.x, s.pos.z );

		}

		// Eyes: a busy folk sees nothing. A sighting is a call, then a pause.
		if ( senses && frame.child ) {

			const eye = { x: s.pos.x, y: s.pos.y + eyeHeight, z: s.pos.z };
			const blind = busyNow() || calling || s.t - s.calledAt < call.every;
			const { seen } = senses.sight( s, eye, s.yaw, frame.child, dt, false, blind );
			if ( seen ) {

				const c = frame.child.pos;
				s.calledAt = s.t; s.callUntil = s.t + call.time; s.callYaw = yawTo( s.pos, c ); s.notice = 0;
				sounds.push( { kind: 'call', point: { x: c.x, y: c.y, z: c.z }, loudness: call.loudness } );
				events.push( { type: 'called', point: { x: c.x, y: c.y, z: c.z } } );
				const e = talk?.say( 'call', s.t );
				if ( e ) events.push( e );

			}

		} else if ( senses ) s.notice = Math.max( 0, s.notice - P.noticeDecay * dt );

		return { pos: s.pos, yaw: s.yaw, clip, speed: dt > 0 ? moved / dt : 0, events, sounds };

	}

	return { id, think, reset, state: s, params: P };

}
