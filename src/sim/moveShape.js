// Geometry of the body against the colliders: distance to a footprint in XZ,
// a ray against a footprint, the vertical band a collider blocks, and the
// first obstacle ahead. Pure functions, no bus traffic. moveCollide.js,
// moveVault.js, moveClimb.js and world-support.js use them.

const EPS = 1e-9;
const Q = { nx: 0, nz: 0, dist: 0, px: 0, pz: 0 };

/**
 * Signed distance in XZ from (x,z) to a collider footprint, written into `out`.
 * (nx,nz) is the unit normal from the collider toward the point, (px,pz)
 * the closest point on the outline. dist < 0 means inside.
 */
export function footprint( c, x, z, out = Q ) {

	if ( c.type === 'cyl' ) {

		const dx = x - c.center.x, dz = z - c.center.z;
		const d = Math.hypot( dx, dz );
		out.nx = d > EPS ? dx / d : 1;
		out.nz = d > EPS ? dz / d : 0;
		out.dist = d - c.radius;
		out.px = c.center.x + out.nx * c.radius;
		out.pz = c.center.z + out.nz * c.radius;
		return out;

	}

	const cos = Math.cos( c.yaw || 0 ), sin = Math.sin( c.yaw || 0 );
	const wx = x - c.center.x, wz = z - c.center.z;
	// World to local is a rotation by -yaw about Y.
	const lx = wx * cos - wz * sin, lz = wx * sin + wz * cos;
	const hx = c.half.x, hz = c.half.z;
	const ox = Math.abs( lx ) - hx, oz = Math.abs( lz ) - hz;
	let nlx, nlz, plx, plz;
	if ( ox > 0 || oz > 0 ) {

		plx = Math.max( - hx, Math.min( hx, lx ) );
		plz = Math.max( - hz, Math.min( hz, lz ) );
		const ex = lx - plx, ez = lz - plz, d = Math.hypot( ex, ez );
		nlx = ex / d; nlz = ez / d; out.dist = d;

	} else if ( ox > oz ) {

		nlx = lx >= 0 ? 1 : - 1; nlz = 0; plx = nlx * hx; plz = lz; out.dist = ox;

	} else {

		nlx = 0; nlz = lz >= 0 ? 1 : - 1; plx = lx; plz = nlz * hz; out.dist = oz;

	}

	out.nx = nlx * cos + nlz * sin;
	out.nz = - nlx * sin + nlz * cos;
	out.px = c.center.x + plx * cos + plz * sin;
	out.pz = c.center.z - plx * sin + plz * cos;
	return out;

}

/** Vertical span [bottom, top] of a collider. */
export function spanOf( c ) {

	return c.type === 'cyl'
		? [ c.center.y, c.center.y + c.height ]
		: [ c.center.y - c.half.y, c.center.y + c.half.y ];

}

/**
 * True when the collider blocks a body whose feet are at y.
 * A plain collider blocks over [y + stepClear, y + height], as it always did.
 * A walkable one is a layer. Its top at or below y + stepUp is a floor, so it
 * does not block. Its underside blocks only below y + room, the height the
 * posture needs under a layer (p.headroom). So a crouch ducks under a slab.
 * A `ladder` or `passable` collider never blocks a body.
 */
export function overlapsBand( c, y, height, p, room = height ) {

	if ( c.ladder || c.passable ) return false;
	const cyl = c.type === 'cyl';
	const b = cyl ? c.center.y : c.center.y - c.half.y;
	const t = cyl ? c.center.y + c.height : c.center.y + c.half.y;
	if ( c.walkable ) return y + p.stepUp < t && y + room > b;
	return y + p.stepClear < t && y + height > b;

}

/**
 * 2D ray from (ox,oz) along unit (dx,dz) against a footprint.
 * Returns [tIn, tOut] or null.
 */
export function rayFootprint( c, ox, oz, dx, dz ) {

	if ( c.type === 'cyl' ) {

		const fx = ox - c.center.x, fz = oz - c.center.z;
		const b = fx * dx + fz * dz, cc = fx * fx + fz * fz - c.radius * c.radius;
		const disc = b * b - cc;
		if ( disc < 0 ) return null;
		const r = Math.sqrt( disc );
		return - b + r < 0 ? null : [ - b - r, - b + r ];

	}

	const cos = Math.cos( c.yaw || 0 ), sin = Math.sin( c.yaw || 0 );
	const wx = ox - c.center.x, wz = oz - c.center.z;
	const o = [ wx * cos - wz * sin, wx * sin + wz * cos ];
	const d = [ dx * cos - dz * sin, dx * sin + dz * cos ];
	const hh = [ c.half.x, c.half.z ];
	let t0 = - Infinity, t1 = Infinity;
	for ( let i = 0; i < 2; i ++ ) {

		if ( Math.abs( d[ i ] ) < EPS ) {

			if ( Math.abs( o[ i ] ) > hh[ i ] ) return null;
			continue;

		}

		let a = ( - hh[ i ] - o[ i ] ) / d[ i ], b = ( hh[ i ] - o[ i ] ) / d[ i ];
		if ( a > b ) [ a, b ] = [ b, a ];
		t0 = Math.max( t0, a ); t1 = Math.min( t1, b );

	}

	return t0 > t1 || t1 < 0 ? null : [ t0, t1 ];

}

/** True when a standing capsule at pos overlaps any collider (1 mm tolerance). */
export function capsuleBlocked( world, pos, height, p, room = height ) {

	for ( const c of world.colliders ) {

		if ( ! overlapsBand( c, pos.y, height, p, room ) ) continue;
		if ( footprint( c, pos.x, pos.z ).dist < p.radius - 1e-3 ) return true;

	}

	return false;

}

/** Nearest collider hit by a ray from the feet within the standing band. */
export function nearestAhead( ctx, dx, dz ) {

	const { state: s, world, p } = ctx;
	let best = null;
	for ( const c of world.colliders ) {

		if ( ! overlapsBand( c, s.pos.y, p.height.stand, p, p.headroom.stand ) ) continue;
		const hit = rayFootprint( c, s.pos.x, s.pos.z, dx, dz );
		if ( ! hit ) continue;
		if ( ! best || hit[ 0 ] < best.tIn ) best = { c, tIn: hit[ 0 ], tOut: hit[ 1 ] };

	}

	return best;

}
