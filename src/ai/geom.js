// Ground plane geometry of colliders for the bots: footprint tests, the
// distance from a collider centre to its surface along a direction, heights,
// and a feeler that finds the first collider ahead. Pure functions on the
// World collider list (src/sim/contracts.js). No bus.

/** Box axes on the ground plane for a yaw about Y. */
export function boxAxes( yaw ) {

	const c = Math.cos( yaw || 0 ), s = Math.sin( yaw || 0 );
	return { ax: { x: c, z: - s }, az: { x: s, z: c } };

}

/** True when (x, z) lies inside the footprint grown by `pad`. */
export function footprintContains( col, x, z, pad = 0 ) {

	const dx = x - col.center.x, dz = z - col.center.z;
	if ( col.type === 'cyl' ) return dx * dx + dz * dz <= ( col.radius + pad ) ** 2;
	const { ax, az } = boxAxes( col.yaw );
	const lx = dx * ax.x + dz * ax.z;
	const lz = dx * az.x + dz * az.z;
	return Math.abs( lx ) <= col.half.x + pad && Math.abs( lz ) <= col.half.z + pad;

}

/** Distance from the centre to the footprint edge along unit (nx, nz). */
export function exitDistance( col, nx, nz ) {

	if ( col.type === 'cyl' ) return col.radius;
	const { ax, az } = boxAxes( col.yaw );
	const px = Math.abs( nx * ax.x + nz * ax.z );
	const pz = Math.abs( nx * az.x + nz * az.z );
	const tx = px > 1e-6 ? col.half.x / px : Infinity;
	const tz = pz > 1e-6 ? col.half.z / pz : Infinity;
	return Math.min( tx, tz );

}

export function bottomY( col ) {

	return col.type === 'cyl' ? col.center.y : col.center.y - col.half.y;

}

export function topY( col ) {

	return col.type === 'cyl' ? col.center.y + col.height : col.center.y + col.half.y;

}

/**
 * First collider whose footprint (grown by `pad`) a path from `pos` along the
 * unit ground direction `dir` enters within `dist`. Returns
 * { collider, along } or null. `skip` is an optional filter.
 * `heights` { stepUp, head }: when given, a collider over the head (its
 * underside above pos.y + head: a ceiling, a deck), one under the feet, or a
 * walkable top within a step of the feet (a stair's step) is no blocker.
 */
export function firstBlocker( colliders, pos, dir, dist, pad, skip, heights ) {

	const step = 0.2;
	const level = heights && Number.isFinite( pos.y ) ? ( c ) => bottomY( c ) <= pos.y + heights.head && topY( c ) > pos.y + 0.05 && ! ( c.walkable && topY( c ) <= pos.y + heights.stepUp + 1e-6 ) : null;
	if ( level ) colliders = colliders.filter( level );
	// A collider the bot already touches does not block moving away from it.
	const touching = new Set( colliders.filter( ( c ) => footprintContains( c, pos.x, pos.z, pad ) ) );
	for ( let d = step; d <= dist + 1e-6; d += step ) {

		const x = pos.x + dir.x * d, z = pos.z + dir.z * d;
		for ( const c of colliders ) {

			if ( touching.has( c ) || ( skip && skip( c ) ) ) continue;
			if ( footprintContains( c, x, z, pad ) ) return { collider: c, along: d };

		}

	}

	return null;

}

export function hdist( a, b ) {

	return Math.hypot( a.x - b.x, a.z - b.z );

}
