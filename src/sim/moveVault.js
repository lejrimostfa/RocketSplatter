// Speed vault over a low vaultable barrier. The check runs when
// `input.vault` is pressed; a failed condition refuses silently. The vault is
// a scripted arc along the travel direction that keeps the horizontal
// momentum. Emits `vaultStarted`, `vaultEnded` and a 'land' footstep.

import { footprint, overlapsBand, spanOf } from './moveCollide.js';
import { land } from './moveGait.js';

const v3 = ( p ) => ( { x: p.x, y: p.y, z: p.z } );
const EPS = 1e-9;

/**
 * 2D ray from (ox,oz) along unit (dx,dz) against a footprint.
 * Returns [tIn, tOut] or null.
 */
function rayFootprint( c, ox, oz, dx, dz ) {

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

/** True when a capsule at pos overlaps any collider (with a 1 mm tolerance). */
function capsuleBlocked( world, pos, height, p ) {

	for ( const c of world.colliders ) {

		if ( ! overlapsBand( c, pos.y, height, p ) ) continue;
		if ( footprint( c, pos.x, pos.z ).dist < p.radius - 1e-3 ) return true;

	}

	return false;

}

/** Nearest collider hit by the travel ray within the body band. */
function nearestAhead( ctx, dx, dz ) {

	const { state: s, world, p } = ctx;
	let best = null;
	for ( const c of world.colliders ) {

		if ( ! overlapsBand( c, s.pos.y, p.height.stand, p ) ) continue;
		const hit = rayFootprint( c, s.pos.x, s.pos.z, dx, dz );
		if ( ! hit ) continue;
		if ( ! best || hit[ 0 ] < best.tIn ) best = { c, tIn: hit[ 0 ], tOut: hit[ 1 ] };

	}

	return best;

}

/** Arc shape: flat topped bump, 0 at both ends, 1 in the middle. */
const bump = ( t ) => Math.sqrt( Math.max( 0, Math.sin( Math.PI * t ) ) );

/** Starts a vault when every condition holds. Returns true on success. */
export function tryVault( ctx ) {

	const { state: s, p, mem, world } = ctx;
	if ( s.mode !== 'ground' || ! s.grounded || s.posture === 'prone' ) return false;
	const sp = Math.hypot( s.vel.x, s.vel.z );
	if ( sp < p.vaultMinSpeed ) return false;
	const dx = s.vel.x / sp, dz = s.vel.z / sp;
	const hit = nearestAhead( ctx, dx, dz );
	if ( ! hit || ! hit.c.vaultable ) return false;
	if ( hit.tIn - p.radius > p.vaultReach ) return false;
	const top = spanOf( hit.c )[ 1 ];
	const rise = top - s.pos.y;
	if ( rise < p.vaultMinHeight || rise > p.vaultMaxHeight ) return false;

	const dist = Math.max( hit.tOut, 0 ) + p.radius + p.vaultLandMargin;
	const tx = s.pos.x + dx * dist, tz = s.pos.z + dz * dist;
	const g = world.groundAt( tx, tz );
	if ( g.y < s.pos.y - p.vaultMaxDrop || g.y > top ) return false;
	const to = { x: tx, y: g.y, z: tz };
	if ( capsuleBlocked( world, to, p.height.stand, p ) ) return false;

	// Arc height so the feet clear the top at the near and far faces.
	let lift = 0;
	for ( const t of [ hit.tIn, hit.tOut ] ) {

		const f = Math.min( 0.95, Math.max( 0.05, t / dist ) );
		const base = s.pos.y + ( g.y - s.pos.y ) * f;
		lift = Math.max( lift, ( top + p.vaultClear - base ) / bump( f ) );

	}

	const handAt = Math.max( 0, Math.min( hit.tIn + 0.1, ( hit.tIn + hit.tOut ) / 2 ) );
	const v = s.vault;
	v.active = true; v.t = 0; v.colliderId = hit.c.id; v.top = top;
	v.from = v3( s.pos ); v.to = to;
	v.handPoint = { x: s.pos.x + dx * handAt, y: top, z: s.pos.z + dz * handAt };
	mem.vault = { dur: dist / Math.max( sp, p.vaultArcSpeed ), speed: sp, dx, dz, lift };
	s.mode = 'vault';
	s.grounded = false;
	ctx.setPosture( 'stand' );
	ctx.emit( 'vaultStarted', { playerId: ctx.id, colliderId: hit.c.id, from: v3( v.from ), to: v3( to ), height: rise } );
	return true;

}

/** One substep along the arc. Lands at vaultExit of the entry speed. */
export function updateVault( ctx, h ) {

	const { state: s, p, mem } = ctx;
	const v = s.vault, m = mem.vault;
	const t = Math.min( 1, v.t + h / m.dur );
	const y0 = s.pos.y;
	s.pos.x = v.from.x + ( v.to.x - v.from.x ) * t;
	s.pos.z = v.from.z + ( v.to.z - v.from.z ) * t;
	s.pos.y = v.from.y + ( v.to.y - v.from.y ) * t + m.lift * bump( t );
	const hs = Math.hypot( v.to.x - v.from.x, v.to.z - v.from.z ) / m.dur;
	s.vel.x = m.dx * hs; s.vel.z = m.dz * hs; s.vel.y = ( s.pos.y - y0 ) / h;
	v.t = t;
	if ( t < 1 ) return;

	s.pos.y = v.to.y;
	s.vel.x = m.dx * m.speed * p.vaultExit;
	s.vel.z = m.dz * m.speed * p.vaultExit;
	s.vel.y = 0;
	s.mode = 'ground';
	s.grounded = true;
	v.active = false;
	ctx.emit( 'vaultEnded', { playerId: ctx.id, colliderId: v.colliderId } );
	land( ctx, Math.max( 0, m.lift * 0.5 ) );

}
