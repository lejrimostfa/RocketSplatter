// Segment tests against one shape: rotated box, vertical cylinder, capsule.
// Each returns the entry parameter t in [0, 1] along a + d t, or Infinity.
// A start inside the shape is not a hit. On a hit the outward normal is left
// in a scratch vector; world.js keeps it with castNormal.save().
// Helper of world.js, no bus traffic.

const N = { x: 0, y: 0, z: 0 };
const S = { x: 0, y: 0, z: 0 };

export const castNormal = {
	/** The scratch normal, for a collider that casts itself (world.js flightCast). */
	scratch: N,
	save() {

		S.x = N.x; S.y = N.y; S.z = N.z;

	},
	saved() {

		return { x: S.x, y: S.y, z: S.z };

	},
};

const O = [ 0, 0, 0 ], L = [ 0, 0, 0 ], H = [ 0, 0, 0 ];

/** Box rotated about Y by `yaw`: slab test in its local frame. */
export function castBox( c, a, d ) {

	const yaw = c.yaw || 0, cs = Math.cos( yaw ), sn = Math.sin( yaw );
	const px = a.x - c.center.x, pz = a.z - c.center.z;
	O[ 0 ] = px * cs - pz * sn; O[ 1 ] = a.y - c.center.y; O[ 2 ] = px * sn + pz * cs;
	L[ 0 ] = d.x * cs - d.z * sn; L[ 1 ] = d.y; L[ 2 ] = d.x * sn + d.z * cs;
	H[ 0 ] = c.half.x; H[ 1 ] = c.half.y; H[ 2 ] = c.half.z;
	let tMin = - Infinity, tMax = Infinity, axis = - 1, sign = 0;
	for ( let i = 0; i < 3; i ++ ) {

		const o = O[ i ], v = L[ i ], h = H[ i ];
		if ( Math.abs( v ) < 1e-12 ) {

			if ( o < - h || o > h ) return Infinity;
			continue;

		}

		const t1 = ( - h - o ) / v, t2 = ( h - o ) / v;
		const tNear = Math.min( t1, t2 ), tFar = Math.max( t1, t2 );
		if ( tNear > tMin ) {

			tMin = tNear; axis = i; sign = v > 0 ? - 1 : 1;

		}

		if ( tFar < tMax ) tMax = tFar;
		if ( tMin > tMax ) return Infinity;

	}

	if ( axis < 0 || tMin < 0 || tMin > 1 ) return Infinity;
	const lx = axis === 0 ? sign : 0, lz = axis === 2 ? sign : 0;
	N.x = lx * cs + lz * sn; N.y = axis === 1 ? sign : 0; N.z = - lx * sn + lz * cs;
	return tMin;

}

/** Vertical cylinder, `center` at the base: side, top cap, bottom cap. */
export function castCyl( c, a, d ) {

	const ox = a.x - c.center.x, oy = a.y - c.center.y, oz = a.z - c.center.z;
	const r = c.radius, h = c.height;
	let best = Infinity;
	const A = d.x * d.x + d.z * d.z;
	const C = ox * ox + oz * oz - r * r;
	if ( C > 0 && A > 1e-14 ) {

		const B = ox * d.x + oz * d.z;
		const disc = B * B - A * C;
		if ( disc >= 0 ) {

			const t = ( - B - Math.sqrt( disc ) ) / A;
			const y = oy + d.y * t;
			if ( t >= 0 && t <= 1 && y >= 0 && y <= h ) {

				best = t;
				N.x = ( ox + d.x * t ) / r; N.y = 0; N.z = ( oz + d.z * t ) / r;

			}

		}

	}

	// Caps: top when coming down from above, bottom when rising from below.
	let capY = NaN, ny = 0;
	if ( d.y < 0 && oy > h ) { capY = h; ny = 1; }
	else if ( d.y > 0 && oy < 0 ) { capY = 0; ny = - 1; }
	if ( ny !== 0 ) {

		const t = ( capY - oy ) / d.y;
		if ( t >= 0 && t <= 1 && t < best ) {

			const x = ox + d.x * t, z = oz + d.z * t;
			if ( x * x + z * z <= r * r ) {

				best = t; N.x = 0; N.y = ny; N.z = 0;

			}

		}

	}

	return best;

}

// Entry of a + d t into the sphere (p, r), or Infinity.
function sphere( p, r, a, d, dd ) {

	const ox = a.x - p.x, oy = a.y - p.y, oz = a.z - p.z;
	const b = ox * d.x + oy * d.y + oz * d.z;
	const c = ox * ox + oy * oy + oz * oz - r * r;
	const disc = b * b - dd * c;
	if ( disc < 0 ) return Infinity;
	const t = ( - b - Math.sqrt( disc ) ) / dd;
	return t >= 0 && t <= 1 ? t : Infinity;

}

/** Capsule (a, b, r): the cylinder body plus the two end spheres. */
export function castCapsule( k, a, d, dd ) {

	const pa = k.a, pb = k.b, r = k.r;
	const bx = pb.x - pa.x, by = pb.y - pa.y, bz = pb.z - pa.z;
	const ox = a.x - pa.x, oy = a.y - pa.y, oz = a.z - pa.z;
	const baba = bx * bx + by * by + bz * bz;
	const bard = bx * d.x + by * d.y + bz * d.z;
	const baoa = bx * ox + by * oy + bz * oz;
	let best = Infinity;
	const A = baba * dd - bard * bard;
	if ( A > 1e-14 ) {

		const B = baba * ( ox * d.x + oy * d.y + oz * d.z ) - baoa * bard;
		const C = baba * ( ox * ox + oy * oy + oz * oz ) - baoa * baoa - r * r * baba;
		const disc = B * B - A * C;
		if ( disc >= 0 ) {

			const t = ( - B - Math.sqrt( disc ) ) / A;
			const y = baoa + t * bard;
			if ( t >= 0 && t <= 1 && y > 0 && y < baba ) best = t;

		}

	}

	best = Math.min( best, sphere( pa, r, a, d, dd ), sphere( pb, r, a, d, dd ) );
	if ( best === Infinity ) return best;

	// Normal: from the closest point of the axis to the hit point.
	const hx = ox + d.x * best, hy = oy + d.y * best, hz = oz + d.z * best;
	const u = baba > 0 ? Math.max( 0, Math.min( 1, ( hx * bx + hy * by + hz * bz ) / baba ) ) : 0;
	const nx = hx - bx * u, ny = hy - by * u, nz = hz - bz * u;
	const nl = Math.hypot( nx, ny, nz ) || 1;
	N.x = nx / nl; N.y = ny / nl; N.z = nz / nl;
	return best;

}
