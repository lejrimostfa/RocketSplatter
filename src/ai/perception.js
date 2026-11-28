// What a bot knows about its enemies. Line of sight is cast by the bot itself
// with world.segmentCast, to the chest and then to the head. An unseen enemy
// is never tracked: the bot keeps only the last seen position and time.
// Pure apart from the cast. No bus.

/**
 * Memory record of one enemy:
 *   { id, pos, vel, eyeHeight, aimPoint, seenT, firstSeenT, reactAt, visible }
 * @typedef {Object} EnemyMemory
 */

function visiblePoint( world, selfId, eye, e, params ) {

	const eh = e.eyeHeight || params.standEyeHeight;
	const points = [
		{ x: e.pos.x, y: e.pos.y + eh * params.chestFrac, z: e.pos.z },
		{ x: e.pos.x, y: e.pos.y + eh - 0.05, z: e.pos.z },
	];
	for ( const p of points ) {

		const hit = world.segmentCast( eye, p, { ignorePlayerId: selfId } );
		if ( ! hit || hit.playerId === e.id ) return p;

	}

	return null;

}

/**
 * Updates `memory` (a Map) from one perception frame.
 * Returns { target, known }: the closest visible enemy, and the most
 * recently seen remembered one (visible or not).
 */
export function updateMemory( memory, { world, selfId, eye, enemies, t, params, rng } ) {

	let target = null, targetDist = Infinity;
	for ( const e of enemies || [] ) {

		if ( ! e || ! e.pos ) continue;
		if ( e.alive === false ) {

			memory.delete( e.id ); // eliminations are announced by the referee
			continue;

		}

		const rec = memory.get( e.id );
		const d = Math.hypot( e.pos.x - eye.x, e.pos.y - eye.y, e.pos.z - eye.z );
		const p = d <= params.sightRange ? visiblePoint( world, selfId, eye, e, params ) : null;
		if ( ! p ) {

			if ( rec ) rec.visible = false;
			continue;

		}

		const fresh = ! rec || ( ! rec.visible && t - rec.seenT > params.reacquireGap );
		const r = rec || { id: e.id };
		if ( fresh ) {

			r.firstSeenT = t;
			r.reactAt = t + params.reactionMin + ( params.reactionMax - params.reactionMin ) * rng();

		}

		r.pos = { x: e.pos.x, y: e.pos.y, z: e.pos.z };
		r.vel = e.vel ? { x: e.vel.x, y: e.vel.y, z: e.vel.z } : { x: 0, y: 0, z: 0 };
		r.eyeHeight = e.eyeHeight || params.standEyeHeight;
		r.aimPoint = p;
		r.seenT = t;
		r.visible = true;
		memory.set( e.id, r );
		if ( d < targetDist ) {

			target = r;
			targetDist = d;

		}

	}

	let known = null;
	for ( const [ id, r ] of memory ) {

		if ( t - r.seenT > params.memoryTime ) {

			memory.delete( id );
			continue;

		}

		if ( ! known || r.seenT > known.seenT ) known = r;

	}

	return { target, known };

}
