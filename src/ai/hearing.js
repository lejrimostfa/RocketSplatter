// What a bot hears. A sound is { type: 'shot' | 'step', sourceId, pos, speed,
// kind }. A shot carries 45 m, a running footstep 15 m, a walk nothing. A solid
// collider between the two halves the range. A heard enemy is never seen: it
// becomes a memory record with `heard: true`, a position off by a few metres
// (more with distance) and a time. perception.js only makes a `target` from
// sight, so a sound never gives the bot a firing solution.
// Pure apart from the cast. No bus: soundLog.js collects the events.

/** Footstep kinds that make a noise worth hearing. Crouch, crawl, land and ladder do not. */
const NOISY_KINDS = new Set( [ 'walk', 'sprint' ] );

/** Range at which this sound is heard in the open, 0 when it is too quiet. */
export function hearRange( s, params ) {

	if ( s.type === 'shot' ) return params.hearShotRange;
	if ( s.type === 'step' && NOISY_KINDS.has( s.kind ) && ( s.speed || 0 ) >= params.hearStepSpeed ) return params.hearStepRange;
	return 0;

}

function gauss( rng ) {

	return Math.sqrt( - 2 * Math.log( Math.max( 1e-9, rng() ) ) ) * Math.cos( 2 * Math.PI * rng() );

}

/**
 * Folds the sounds of this frame into `memory`. Returns the number heard.
 * @param {Map<string,any>} memory
 */
export function hearSounds( memory, { world, selfId, eye, sounds, enemies, t, params, rng } ) {

	let heard = 0;
	if ( ! sounds || ! sounds.length ) return 0;
	const alive = new Map();
	for ( const e of enemies || [] ) if ( e && e.pos && e.alive !== false ) alive.set( e.id, e );
	for ( const s of sounds ) {

		const e = alive.get( s.sourceId );
		if ( ! e || ! s.pos ) continue;
		let range = hearRange( s, params );
		if ( range <= 0 ) continue;
		const d = Math.hypot( s.pos.x - eye.x, s.pos.y - eye.y, s.pos.z - eye.z );
		if ( d > range ) continue;
		if ( d > range * params.hearWallMul ) {

			// Beyond the halved range: only an open line carries it.
			const to = { x: s.pos.x, y: s.pos.y + 1, z: s.pos.z };
			const hit = world.segmentCast( eye, to, { ignorePlayerId: selfId } );
			if ( hit && ! hit.playerId ) continue;

		}

		const rec = memory.get( e.id );
		if ( rec && rec.visible ) continue; // seen right now: sight is better than sound
		heard ++;
		if ( rec && rec.heard && t - rec.heardT < params.hearHoldTime ) {

			rec.seenT = t; // the same guess holds for a moment: no jitter on a burst
			rec.heardT = t;
			continue;

		}

		const sigma = params.hearErrBase + params.hearErrPerM * d;
		const eh = e.eyeHeight || params.standEyeHeight;
		const pos = { x: e.pos.x + gauss( rng ) * sigma, y: e.pos.y, z: e.pos.z + gauss( rng ) * sigma };
		const r = rec || { id: e.id, firstSeenT: t, reactAt: Infinity, sightT: - Infinity };
		r.pos = pos;
		r.vel = { x: 0, y: 0, z: 0 };
		r.eyeHeight = eh;
		r.aimPoint = { x: pos.x, y: pos.y + eh * params.chestFrac, z: pos.z };
		r.seenT = t;
		r.heardT = t;
		r.heard = true;
		r.err = sigma;
		r.visible = false;
		memory.set( e.id, r );

	}

	return heard;

}
