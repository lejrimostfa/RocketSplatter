// What a bot knows about its enemies. Line of sight is cast by the bot itself
// with world.segmentCast, to the chest and then to the head. An unseen enemy
// is never tracked: the bot keeps only the last seen position and time.
// Pure apart from the cast. No bus.

import { hearSounds } from './hearing.js';

/**
 * Memory record of one enemy:
 *   { id, pos, vel, eyeHeight, aimPoint, seenT, sightT, firstSeenT, reactAt, visible, heard? }
 * seenT is the last time anything was known (sight or sound), sightT the last sight.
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

/** Unit vector of a look direction (aim yaw and pitch, as the mover reads them). */
function lookVector( look ) {

	const cp = Math.cos( look.pitch || 0 );
	return { x: - Math.sin( look.yaw ) * cp, y: Math.sin( look.pitch || 0 ), z: - Math.cos( look.yaw ) * cp };

}

/**
 * Reaction time factor at `ang` degrees off the centre of the view: 1 in the
 * centre, rising to fovSlowMul at the edge of the cone.
 */
export function edgeSlowdown( ang, params ) {

	const half = params.fovDeg / 2;
	if ( ang <= params.fovFullDeg ) return 1;
	const k = Math.min( 1, ( ang - params.fovFullDeg ) / Math.max( 1e-6, half - params.fovFullDeg ) );
	return 1 + ( params.fovSlowMul - 1 ) * k;

}

/**
 * Updates `memory` (a Map) from one perception frame.
 * Returns { target, known }: the closest visible enemy, and the most
 * recently seen remembered one (visible or not).
 */
export function updateMemory( memory, { world, selfId, eye, enemies, t, params, rng, look, sounds } ) {

	const lv = look && Number.isFinite( look.yaw ) && params.fovDeg > 0 && params.fovDeg < 360 ? lookVector( look ) : null;
	let target = null, targetDist = Infinity;
	for ( const e of enemies || [] ) {

		if ( ! e || ! e.pos ) continue;
		if ( e.alive === false ) {

			memory.delete( e.id ); // eliminations are announced by the referee
			continue;

		}

		const rec = memory.get( e.id );
		const d = Math.hypot( e.pos.x - eye.x, e.pos.y - eye.y, e.pos.z - eye.z );
		// Inside the cone, or a little beyond it for an enemy already tracked.
		let ang = 0;
		if ( lv && d > 1e-6 ) {

			const dot = ( ( e.pos.x - eye.x ) * lv.x + ( e.pos.y + 1 - eye.y ) * lv.y + ( e.pos.z - eye.z ) * lv.z ) / Math.hypot( e.pos.x - eye.x, e.pos.y + 1 - eye.y, e.pos.z - eye.z );
			ang = Math.acos( Math.max( - 1, Math.min( 1, dot ) ) ) * 180 / Math.PI;

		}

		const limit = rec && rec.visible ? params.fovKeepDeg : params.fovDeg / 2;
		const p = d <= params.sightRange && ang <= limit ? visiblePoint( world, selfId, eye, e, params ) : null;
		if ( ! p ) {

			if ( rec ) rec.visible = false;
			continue;

		}

		const fresh = ! rec || ( ! rec.visible && t - ( rec.sightT ?? rec.seenT ) > params.reacquireGap );
		const r = rec || { id: e.id };
		if ( fresh ) {

			r.firstSeenT = t;
			r.reactAt = t + ( params.reactionMin + ( params.reactionMax - params.reactionMin ) * rng() ) * edgeSlowdown( ang, params );

		}

		r.pos = { x: e.pos.x, y: e.pos.y, z: e.pos.z };
		r.vel = e.vel ? { x: e.vel.x, y: e.vel.y, z: e.vel.z } : { x: 0, y: 0, z: 0 };
		r.eyeHeight = e.eyeHeight || params.standEyeHeight;
		r.aimPoint = p;
		r.seenT = t;
		r.sightT = t;
		r.heard = false;
		r.visible = true;
		memory.set( e.id, r );
		if ( d < targetDist ) {

			target = r;
			targetDist = d;

		}

	}

	hearSounds( memory, { world, selfId, eye, sounds, enemies, t, params, rng } );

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
