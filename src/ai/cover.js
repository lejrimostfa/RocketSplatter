// Cover for the bots. Spots are derived from world.colliders: one spot behind
// each collider relative to the threat, at the collider edge plus a margin,
// and two more along the far face of long walls. A spot is good when it
// blocks the line to the last known enemy and is nearer the bot than the
// enemy. A collider with `cover: false` (a wall of the building, a ceiling)
// gives no spot. With world.nav (waypoints.js) a spot must be standable, and
// distances are its walking cost. Pure functions plus world.segmentCast. No bus.

import { boxAxes, bottomY, exitDistance, firstBlocker, hdist, topY } from './geom.js';

const groundY = ( world, x, z, fallback ) => {

	try {

		const g = world && world.groundAt ? world.groundAt( x, z ) : null;
		return g && Number.isFinite( g.y ) ? g.y : fallback;

	} catch ( e ) {

		return fallback;

	}

};

/**
 * Cover spots behind every collider, seen from `threat` (a V3).
 * Each spot: { x, y, z, colliderId, height } (y = ground, height = cover top above it).
 */
export function coverSpots( world, threat, margin ) {

	const spots = [];
	const nav = world && world.nav;
	for ( const c of world.colliders || [] ) {

		if ( c.cover === false ) continue;
		let nx = c.center.x - threat.x, nz = c.center.z - threat.z;
		const l = Math.hypot( nx, nz );
		if ( l < 1e-6 ) continue;
		nx /= l; nz /= l;
		const base = bottomY( c );
		const push = ( x, z ) => {

			if ( nav && ! nav.standable( x, z ) ) return;
			const y = groundY( world, x, z, base );
			spots.push( { x, y, z, colliderId: c.id, height: topY( c ) - y } );

		};

		const r = exitDistance( c, nx, nz ) + margin;
		push( c.center.x + nx * r, c.center.z + nz * r );

		if ( c.type === 'box' ) {

			// Long wall: two extra spots near the ends of its far face.
			const { ax, az } = boxAxes( c.yaw );
			const longX = c.half.x >= c.half.z;
			const along = longX ? ax : az, across = longX ? az : ax;
			const hl = longX ? c.half.x : c.half.z, hs = longX ? c.half.z : c.half.x;
			if ( hl > 1.5 ) {

				const side = Math.sign( across.x * nx + across.z * nz ) || 1;
				for ( const k of [ - 1, 1 ] ) {

					const off = ( hl - 0.6 ) * k, out = ( hs + margin ) * side;
					push( c.center.x + along.x * off + across.x * out, c.center.z + along.z * off + across.z * out );

				}

			}

		}

	}

	return spots;

}

/** True when a crouched eye at the spot cannot see `threatPoint`. */
export function spotBlocks( world, spot, threatPoint, eyeHeight, ignorePlayerId ) {

	const eye = { x: spot.x, y: spot.y + eyeHeight, z: spot.z };
	const hit = world.segmentCast( eye, threatPoint, { ignorePlayerId } );
	return !! hit && ! hit.playerId;

}

/**
 * Best cover spot, or null.
 *   mode 'nearest'  closest good spot
 *   mode 'advance'  a good spot at least params.advanceMinGain nearer the threat
 *   mode 'retreat'  a good spot at least params.fleeMinGain farther from the threat (botEvade.js)
 * @param {{ world:any, selfPos:any, threat:any, threatPoint?:any, params:any,
 *   ignorePlayerId?:string, mode?:'nearest'|'advance'|'retreat', excludeId?:string }} o
 */
export function chooseCover( o ) {

	const { world, selfPos, threat, params } = o;
	const mode = o.mode || 'nearest';
	const threatPoint = o.threatPoint || { x: threat.x, y: threat.y + 1.25, z: threat.z };
	const dist = world.nav ? world.nav.cost : hdist;
	const selfToThreat = dist( selfPos, threat );
	let best = null;
	for ( const s of coverSpots( world, threat, params.coverMargin ) ) {

		if ( o.excludeId && s.colliderId === o.excludeId ) continue;
		const dSelf = dist( s, selfPos ), dEnemy = dist( s, threat );
		if ( dEnemy < 3 ) continue;
		const gain = selfToThreat - dEnemy;
		if ( mode === 'advance' && gain < params.advanceMinGain ) continue;
		if ( mode === 'retreat' && - gain < params.fleeMinGain ) continue;
		const blocks = spotBlocks( world, s, threatPoint, params.crouchEyeHeight, o.ignorePlayerId );
		let score = dSelf;
		if ( ! blocks ) score += 100;
		if ( dSelf > dEnemy ) score += 30;
		if ( mode === 'advance' ) score -= 0.3 * gain;
		// Reaching the spot means walking around its own collider: a detour in the open.
		const col = ( world.colliders || [] ).find( ( c ) => c.id === s.colliderId );
		const straight = hdist( s, selfPos );
		if ( col && straight > 0.5 ) {

			const dir = { x: ( s.x - selfPos.x ) / straight, z: ( s.z - selfPos.z ) / straight };
			if ( firstBlocker( [ col ], selfPos, dir, straight, 0.2 ) ) score += 8;

		}

		if ( ! best || score < best.score ) best = { ...s, blocks, score };

	}

	return best;

}
