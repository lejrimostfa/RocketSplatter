// A shelf as an open rack, for what flies: a base, a board under each row, a top, four posts, and the
// packs that still stand on it (levels/products.js). Between them a ball passes: through a row a ball
// has emptied, over the packs of a row, out by the far side.
// Bodies and eyes still meet the shelf's plain box (sim/world.js): nobody walks through a rack, and a
// bot does not see through one. Only a cast with a radius (a ball, sim/ballistics.js) asks the
// collider's `flightCast`, which createRackCast() makes.
// rackParts() gives the same solid parts to levels/dress.js, which draws them: what stops a ball is
// what is seen. createPartsCast() is the same cast over any list of parts (a vent's grille, kit.js).
// No three.js. Event bus: none.

export const RACK = { post: 0.05, top: 0.04 };

/**
 * The solid parts of shelf collider c, as boxes [ x0, y0, z0, x1, y1, z1 ] in its frame:
 * x across, z along, y up from its underside. P: PRODUCTS_DEFAULTS (kick, pitch, rows, board).
 */
export function rackParts( c, P ) {

	const hx = c.half.x, hz = c.half.z, h = c.half.y * 2, lift = c.lift ?? 0, parts = [];
	if ( lift < P.kick ) parts.push( [ - hx, 0, - hz, hx, P.kick - lift, hz ] ); // the base it stands on
	for ( let row = 0; row < P.rows; row ++ ) {

		const y = P.kick + row * P.pitch - lift;
		if ( y > 1e-6 ) parts.push( [ - hx, y, - hz, hx, y + P.board, hz ] ); // the first board rests on the base

	}

	parts.push( [ - hx, h - RACK.top, - hz, hx, h, hz ] );
	for ( const sx of [ - 1, 1 ] ) for ( const sz of [ - 1, 1 ] ) parts.push( [ Math.min( sx * hx, sx * ( hx - RACK.post ) ), 0, Math.min( sz * hz, sz * ( hz - RACK.post ) ), Math.max( sx * hx, sx * ( hx - RACK.post ) ), h, Math.max( sz * hz, sz * ( hz - RACK.post ) ) ] );
	return parts;

}

const O = [ 0, 0, 0 ], V = [ 0, 0, 0 ], HIT = { t: Infinity, axis: 0, sign: 0 };

// Segment O + V t, t in [ 0, 1 ], against one box grown by r. A start inside is no hit. Keeps the nearest in HIT.
function slab( x0, y0, z0, x1, y1, z1, r ) {

	const lo = [ x0 - r, y0 - r, z0 - r ], hi = [ x1 + r, y1 + r, z1 + r ];
	let tMin = - Infinity, tMax = Infinity, axis = - 1, sign = 0;
	for ( let i = 0; i < 3; i ++ ) {

		if ( Math.abs( V[ i ] ) < 1e-12 ) { if ( O[ i ] < lo[ i ] || O[ i ] > hi[ i ] ) return; continue; }
		const t1 = ( lo[ i ] - O[ i ] ) / V[ i ], t2 = ( hi[ i ] - O[ i ] ) / V[ i ], near = Math.min( t1, t2 ), far = Math.max( t1, t2 );
		if ( near > tMin ) { tMin = near; axis = i; sign = V[ i ] > 0 ? - 1 : 1; }
		if ( far < tMax ) tMax = far;
		if ( tMin > tMax ) return;

	}

	if ( axis < 0 || tMin < 0 || tMin > 1 || tMin >= HIT.t ) return;
	HIT.t = tMin; HIT.axis = axis; HIT.sign = sign;

}

// Segment a + d t in world space into the frame of collider c (x across, y up from its underside, z along).
function toFrame( c, a, d, cs, sn ) {

	const px = a.x - c.center.x, pz = a.z - c.center.z;
	O[ 0 ] = px * cs - pz * sn; O[ 1 ] = a.y - ( c.center.y - c.half.y ); O[ 2 ] = px * sn + pz * cs;
	V[ 0 ] = d.x * cs - d.z * sn; V[ 1 ] = d.y; V[ 2 ] = d.x * sn + d.z * cs;
	HIT.t = Infinity;

}

// The nearest hit kept in HIT, as t, with its outward normal in world space written in n.
function hitOut( n, cs, sn ) {

	if ( HIT.t === Infinity ) return Infinity;
	const lx = HIT.axis === 0 ? HIT.sign : 0, lz = HIT.axis === 2 ? HIT.sign : 0;
	n.x = lx * cs + lz * sn; n.y = HIT.axis === 1 ? HIT.sign : 0; n.z = - lx * sn + lz * cs;
	return HIT.t;

}

/** The cast of what flies against the solid `parts` of collider c (boxes in its frame, as rackParts gives them). */
export function createPartsCast( c, parts ) {

	const cs = Math.cos( c.yaw || 0 ), sn = Math.sin( c.yaw || 0 );
	return function flightCast( a, d, r, n ) {

		toFrame( c, a, d, cs, sn );
		for ( const b of parts ) slab( b[ 0 ], b[ 1 ], b[ 2 ], b[ 3 ], b[ 4 ], b[ 5 ], r );
		return hitOut( n, cs, sn );

	};

}

/**
 * The cast of what flies against shelf c: ( a, d, radius, n ) -> t in [ 0, 1 ] or Infinity, the
 * outward normal written in n. packs: the shelf's packs, each with lx, lz (its place in the shelf's
 * frame) and size [ deep, tall, wide ]; only those in state 'shelf' stop a ball.
 */
export function createRackCast( c, packs, P ) {

	const parts = rackParts( c, P ), cs = Math.cos( c.yaw || 0 ), sn = Math.sin( c.yaw || 0 ), under = c.center.y - c.half.y;
	return function flightCast( a, d, r, n ) {

		const px = a.x - c.center.x, pz = a.z - c.center.z;
		O[ 0 ] = px * cs - pz * sn; O[ 1 ] = a.y - under; O[ 2 ] = px * sn + pz * cs;
		V[ 0 ] = d.x * cs - d.z * sn; V[ 1 ] = d.y; V[ 2 ] = d.x * sn + d.z * cs;
		HIT.t = Infinity;
		for ( const b of parts ) slab( b[ 0 ], b[ 1 ], b[ 2 ], b[ 3 ], b[ 4 ], b[ 5 ], r );
		const z0 = Math.min( O[ 2 ], O[ 2 ] + V[ 2 ] ) - r - 0.2, z1 = Math.max( O[ 2 ], O[ 2 ] + V[ 2 ] ) + r + 0.2;
		for ( const p of packs ) {

			if ( p.state !== 'shelf' || p.lz < z0 || p.lz > z1 ) continue;
			const y = p.y - under, hd = p.size[ 0 ] / 2, hh = p.size[ 1 ] / 2, hw = p.size[ 2 ] / 2;
			slab( p.lx - hd, y - hh, p.lz - hw, p.lx + hd, y + hh, p.lz + hw, r );

		}

		if ( HIT.t === Infinity ) return Infinity;
		const lx = HIT.axis === 0 ? HIT.sign : 0, lz = HIT.axis === 2 ? HIT.sign : 0;
		n.x = lx * cs + lz * sn; n.y = HIT.axis === 1 ? HIT.sign : 0; n.z = - lx * sn + lz * cs;
		return HIT.t;

	};

}
