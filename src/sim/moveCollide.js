// The body against the static colliders and the heightfield.
// The body is a row of vertical circles of radius p.radius in XZ, spanning
// [feet + stepClear, feet + height]. The row runs along the line the hips
// face, from mem.back behind the axis to mem.front ahead of it (the mover
// eases both toward p.reach of the posture): the arms of a standing body,
// the knees of a crouch, the length of a prone one. A lean adds one circle
// beside the front of the row, for the head and the hand. Push out is done in small
// chunks, so a sprint never tunnels. It fills state.contact and emits
// `playerContact` (throttled) while the wanted velocity presses into a
// collider. Only world.colliders and world.groundAt are used.

const EPS = 1e-9;
const Q = { nx: 0, nz: 0, dist: 0, px: 0, pz: 0 }, QK = { nx: 0, nz: 0, dist: 0, px: 0, pz: 0 };
// Centres of the footprint's circles, as offsets from the feet.
const OX = [ 0, 0, 0, 0, 0, 0, 0 ], OZ = [ 0, 0, 0, 0, 0, 0, 0 ];

/** Fills OX, OZ for the body as it is now. Returns the number of circles. */
function layout( ctx ) {

	const { state: s, mem, p } = ctx;
	const front = mem.front || 0, back = mem.back || 0, len = front + back;
	const side = s.mode === 'ground' ? ( s.lean || 0 ) * ( p.leanReach || 0 ) : 0;
	OX[ 0 ] = OZ[ 0 ] = 0;
	if ( len < 1e-3 && Math.abs( side ) < 1e-3 ) return 1;
	const yaw = s.bodyYaw ?? s.yaw, fx = - Math.sin( yaw ), fz = - Math.cos( yaw );
	// Neighbours overlap by most of a radius, so the row has no waist to catch on.
	const n = len < 1e-3 ? 0 : Math.min( OX.length - 2, Math.ceil( len / ( p.radius * 1.2 ) ) );
	for ( let i = 0; i <= n && n > 0; i ++ ) { const o = - back + len * i / n; OX[ i ] = fx * o; OZ[ i ] = fz * o; }
	if ( Math.abs( side ) < 1e-3 ) return n + 1;
	// The leaning head and hand: beside the front of the row. Right is (-fz, fx).
	OX[ n + 1 ] = fx * front - fz * side; OZ[ n + 1 ] = fz * front + fx * side;
	return n + 2;

}

/** The footprint circle nearest to collider c, written into Q. */
function nearest( c, s, count ) {

	footprint( c, s.pos.x + OX[ 0 ], s.pos.z + OZ[ 0 ], Q );
	for ( let k = 1; k < count; k ++ ) if ( footprint( c, s.pos.x + OX[ k ], s.pos.z + OZ[ k ], QK ).dist < Q.dist ) Object.assign( Q, QK );
	return Q;

}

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

/** True when the collider overlaps the capsule height band at feet y. */
export function overlapsBand( c, y, height, p ) {

	const cyl = c.type === 'cyl';
	const b = cyl ? c.center.y : c.center.y - c.half.y;
	const t = cyl ? c.center.y + c.height : c.center.y + c.half.y;
	return y + p.stepClear < t && y + height > b;

}

function pressureOf( wish, q, p ) {

	const into = - ( wish.x * q.nx + wish.z * q.nz );
	return Math.max( 0, Math.min( 1, into / p.pressureSpeed ) );

}

function pushOut( ctx, height, wish ) {

	const { state: s, world, p, mem } = ctx;
	const count = layout( ctx ), span = p.radius + Math.max( mem.front || 0, mem.back || 0 ) + ( p.leanReach || 0 );
	let impact = 0;
	for ( let pass = 0; pass < 4; pass ++ ) {

		let moved = false;
		for ( const c of world.colliders ) {

			if ( ! overlapsBand( c, s.pos.y, height, p ) ) continue;
			const dx = s.pos.x - c.center.x, dz = s.pos.z - c.center.z;
			const far = span + ( c.type === 'cyl' ? c.radius : Math.hypot( c.half.x, c.half.z ) );
			if ( dx * dx + dz * dz > far * far ) continue;
			// Every circle is part of one rigid body: a push on one moves them all.
			for ( let k = 0; k < count; k ++ ) {

				const q = footprint( c, s.pos.x + OX[ k ], s.pos.z + OZ[ k ] );
				const target = p.radius - ( c.soft ? p.softSink * pressureOf( wish, q, p ) : 0 );
				if ( q.dist >= target - 1e-7 ) continue;
				const push = target - q.dist;
				s.pos.x += q.nx * push; s.pos.z += q.nz * push;
				const vn = s.vel.x * q.nx + s.vel.z * q.nz;
				if ( vn < 0 ) {

					s.vel.x -= q.nx * vn; s.vel.z -= q.nz * vn;
					impact = Math.max( impact, - vn );

				}

				moved = true;

			}

		}

		if ( ! moved ) break;

	}

	return impact;

}

/** Clears state.contact. */
export function clearContact( s ) {

	s.contact.colliderId = null;
	s.contact.pressure = 0;

}

function probeContact( ctx, height, wish, h ) {

	const { state: s, world, p, mem } = ctx;
	const count = layout( ctx );
	let best = null, bestP = - 1;
	for ( const c of world.colliders ) {

		if ( ! overlapsBand( c, s.pos.y, height, p ) ) continue;
		const q = nearest( c, s, count );
		if ( q.dist > p.radius + p.contactSkin ) continue;
		const pr = pressureOf( wish, q, p );
		if ( pr > bestP ) {

			bestP = pr; best = c;
			const ct = s.contact, [ b, t ] = spanOf( c );
			ct.colliderId = c.id; ct.pressure = pr;
			ct.point.x = q.px; ct.point.z = q.pz;
			ct.point.y = Math.max( b, Math.min( t, s.pos.y + Math.min( 1, height * 0.5 ) ) );
			ct.normal.x = q.nx; ct.normal.y = 0; ct.normal.z = q.nz;

		}

	}

	if ( ! best ) clearContact( s );
	mem.contactTimer -= h;
	if ( best && bestP > 0 && mem.contactTimer <= 0 ) {

		mem.contactTimer = p.contactInterval;
		const ct = s.contact;
		ctx.emit( 'playerContact', { playerId: ctx.id, colliderId: ct.colliderId, point: { ...ct.point }, normal: { ...ct.normal }, pressure: ct.pressure } );

	}

}

/**
 * Moves the feet by vel * h in XZ, in chunks, pushing out of colliders and
 * clipping the velocity. `wish` is the wanted velocity used for pressure.
 * Returns the largest normal speed removed by an obstacle.
 */
export function moveAndCollide( ctx, h, height, wish ) {

	const s = ctx.state;
	const len = Math.hypot( s.vel.x, s.vel.z ) * h;
	const n = Math.max( 1, Math.ceil( len / ctx.p.maxChunk ) );
	let impact = pushOut( ctx, height, wish );
	for ( let i = 0; i < n; i ++ ) {

		s.pos.x += s.vel.x * h / n;
		s.pos.z += s.vel.z * h / n;
		impact = Math.max( impact, pushOut( ctx, height, wish ) );

	}

	probeContact( ctx, height, wish, h );
	return impact;

}

/**
 * Keeps the feet on the heightfield, or applies gravity in the air.
 * Returns 'ground', 'left' (the ground dropped away), 'air' or 'landed'.
 * On 'landed', mem.lastFall holds the fall height.
 */
export function followGround( ctx, h ) {

	const { state: s, world, p, mem } = ctx;
	const g = world.groundAt( s.pos.x, s.pos.z );
	if ( s.mode === 'air' ) {

		s.vel.y -= p.gravity * h;
		s.pos.y += s.vel.y * h;
		if ( s.pos.y > g.y ) {

			mem.airPeak = Math.max( mem.airPeak, s.pos.y );
			return 'air';

		}

		mem.lastFall = mem.airPeak - g.y;
		s.pos.y = g.y; s.vel.y = 0; s.grounded = true;
		return 'landed';

	}

	const snap = p.snapDown + Math.hypot( s.vel.x, s.vel.z ) * h * p.snapSlope;
	if ( s.pos.y - g.y <= snap ) {

		s.pos.y = g.y; s.vel.y = 0; s.grounded = true;
		return 'ground';

	}

	s.grounded = false; s.vel.y = 0; mem.airPeak = s.pos.y;
	return 'left';

}
