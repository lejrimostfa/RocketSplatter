// What an adult perceives, from his eyes and ears only.
// Sight: a child counts as in view within range (shorter when crouched or
// prone), inside the field of view or the all round range, and with a clear
// segmentCast from his eyes to its chest or head. A hedge blocks the cast,
// and a child inside one is seen only within hedgeSeeRange. Being in view
// fills `notice`, faster when close and central. Only a full notice is a
// sighting. Out of view, notice drains and nothing is tracked.
// Hearing: a sound reaches `loudness` metres, divided by wallDivide when a
// solid collider stands between the source and his ears. The heard point
// is off by a seeded error that grows with the distance.
// Evidence: a mark is seen within its range, in view and in line of sight,
// once: the seen ids are remembered.
// Event bus: none. warden.js calls these each think().

import { DEG, gaussian } from './aiming.js';

const d3 = ( a, b ) => Math.hypot( a.x - b.x, a.y - b.y, a.z - b.z );

export function createSenses( { id, world, P, rng } ) {

	const solid = new Map( ( world.colliders || [] ).map( ( c ) => [ c.id, ! c.passable ] ) );
	const halfFov = P.fovDeg * DEG / 2;
	const seenIds = new Set();
	let cursor = 0;

	/** Horizontal angle between the facing yaw and a point, and the horizontal distance. */
	const bearing = ( eye, yaw, p ) => {

		const dx = p.x - eye.x, dz = p.z - eye.z, dh = Math.hypot( dx, dz );
		if ( dh < 1e-6 ) return { dh, ang: 0 };
		const c = ( - Math.sin( yaw ) * dx - Math.cos( yaw ) * dz ) / dh;
		return { dh, ang: Math.acos( Math.max( - 1, Math.min( 1, c ) ) ) };

	};

	/** The child if in view now: { d, dh, ang, range, point }, else null. */
	function inView( eye, yaw, c ) {

		if ( ! c || ! c.pos ) return null;
		const eh = Number.isFinite( c.eyeHeight ) ? c.eyeHeight : P.childEyeHeight;
		const chest = { x: c.pos.x, y: c.pos.y + eh * P.chestFrac, z: c.pos.z };
		const mul = c.posture === 'prone' ? P.proneSightMul : c.posture === 'crouch' ? P.crouchSightMul : 1;
		const range = P.sightRange * mul, d = d3( eye, chest );
		if ( d > range ) return null;
		const { dh, ang } = bearing( eye, yaw, c.pos );
		if ( c.hidden && dh > P.hedgeSeeRange ) return null;
		if ( dh > P.allRoundRange && ang > halfFov ) return null;
		for ( const p of [ chest, { x: c.pos.x, y: c.pos.y + eh - 0.05, z: c.pos.z } ] ) {

			const hit = world.segmentCast( eye, p, { ignorePlayerId: id } );
			if ( ! hit || ( c.id != null && hit.playerId === c.id ) || ( c.hidden && hit.colliderId === c.hidden ) ) return { d, dh, ang, range, point: p };

		}

		return null;

	}

	/**
	 * Fills or drains notice. Returns { view, seen, glimpse }.
	 * @param {{ notice:number }} s  state of the adult, notice is updated in place
	 */
	function sight( s, eye, yaw, child, dt, hunting, blind ) {

		const view = blind ? null : inView( eye, yaw, child );
		if ( ! view ) {

			s.notice = Math.max( 0, s.notice - P.noticeDecay * dt );
			return { view: null, seen: false, glimpse: false };

		}

		let T = P.noticeNear + ( P.noticeFar - P.noticeNear ) * Math.min( 1, view.d / view.range );
		if ( view.dh > P.allRoundRange ) T *= 1 + P.peripheralSlow * view.ang / halfFov;
		const speed = Number.isFinite( child.speed ) ? child.speed : Math.hypot( child.vel?.x || 0, child.vel?.z || 0 );
		const rate = ( 1 + P.alertNotice * s.alert ) * ( 1 + P.movingNoticeBoost * Math.min( 1, speed / 3 ) ) * ( hunting ? P.huntNoticeMul : 1 ) / T;
		s.notice = Math.min( 1, s.notice + rate * dt );
		return { view, seen: s.notice >= 1, glimpse: s.notice >= P.glimpse };

	}

	/** Sounds he hears this frame: [ { kind, point, d, margin } ], the point with its error. */
	function hear( ears, sounds ) {

		const out = [];
		for ( const snd of sounds || [] ) {

			if ( ! snd || ! snd.point || ! ( snd.loudness > 0 ) || snd.by === id ) continue;
			const d = d3( ears, snd.point );
			let reach = snd.loudness;
			if ( d > reach ) continue;
			if ( d > 0.3 ) {

				// Start just off the source, so a hit on the surface it came from is not a wall.
				const k = 0.15 / d, from = { x: snd.point.x + ( ears.x - snd.point.x ) * k, y: snd.point.y + ( ears.y - snd.point.y ) * k + 0.05, z: snd.point.z + ( ears.z - snd.point.z ) * k };
				const hit = world.segmentCast( from, ears, { ignorePlayerId: id } );
				if ( hit && hit.colliderId && hit.colliderId !== 'ground' && solid.get( hit.colliderId ) !== false ) reach /= P.wallDivide;

			}

			if ( d > reach ) continue;
			const sigma = P.hearErrBase + P.hearErrPerM * d;
			const point = { x: snd.point.x + gaussian( rng ) * sigma, y: snd.point.y, z: snd.point.z + gaussian( rng ) * sigma };
			out.push( { kind: snd.kind, point, d, margin: reach / Math.max( d, 0.5 ) } );

		}

		return out;

	}

	const rangeOf = ( kind ) => ( kind === 'paint' ? P.paintSeeRange : kind === 'wet' ? P.wetSeeRange : P.printSeeRange );

	/** Marks seen for the first time this frame, at most evidenceCasts casts. */
	function look( eye, yaw, evidence ) {

		const out = [], list = evidence || [], n = list.length;
		let casts = 0, j = 0;
		const start = n ? cursor % n : 0;
		for ( ; j < n && casts < P.evidenceCasts; j ++ ) {

			const ev = list[ ( start + j ) % n ];
			if ( ! ev || ! ev.point || seenIds.has( ev.id ) || ev.by === id ) continue;
			if ( d3( eye, ev.point ) > rangeOf( ev.kind ) ) continue;
			const { dh, ang } = bearing( eye, yaw, ev.point );
			if ( dh > P.allRoundRange && ang > halfFov ) continue;
			casts ++;
			const hit = world.segmentCast( eye, { x: ev.point.x, y: ev.point.y + 0.05, z: ev.point.z }, { ignorePlayerId: id } );
			if ( hit && d3( hit.point, ev.point ) > P.evidenceTol ) continue;
			seenIds.add( ev.id );
			out.push( ev );

		}

		cursor = start + j; // the next frame starts where this one stopped
		return out;

	}

	return { sight, hear, look, inView, seenIds };

}
