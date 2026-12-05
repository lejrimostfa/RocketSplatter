// Vault over a low vaultable barrier. The check runs when `input.vault` is
// pressed, and by itself while the body sprints into the barrier (`auto`,
// with a shorter reach); a failed condition refuses silently. With the key
// there is no minimum speed: walking or standing against the barrier, the
// vault goes where the view looks. The vault is a scripted arc that keeps
// the horizontal momentum. Emits `vaultStarted`, `vaultEnded` and a 'land' footstep.
// The climb onto a walkable top (moveClimb.js) rides the same arc and events,
// with kind 'climb'. The landing is the support beyond (world-support.js).

import { spanOf, capsuleBlocked, nearestAhead } from './moveShape.js';
import { supportAt } from './world-support.js';
import { headroomOver } from './moveSupport.js';
import { land } from './moveGait.js';

const v3 = ( p ) => ( { x: p.x, y: p.y, z: p.z } );

/** Shortest time of a vault over a top `rise` metres above the feet, seconds. */
export const vaultTime = ( p, rise ) => ( p.vaultMinTime ?? 0 ) + ( p.vaultTimePerRise ?? 0 ) * Math.max( 0, rise );

/** Arc shape: flat topped bump, 0 at both ends, 1 in the middle. */
export const bump = ( t ) => Math.sqrt( Math.max( 0, Math.sin( Math.PI * t ) ) );

/**
 * Starts a vault when every condition holds. Returns true on success.
 * auto: no key was pressed, the body is running into the barrier.
 */
export function tryVault( ctx, auto = false ) {

	const { state: s, p, world } = ctx;
	if ( s.mode !== 'ground' || ! s.grounded || s.posture === 'prone' ) return false;
	const sp = Math.hypot( s.vel.x, s.vel.z );
	// Running: along the travel. Slow, or pressed on the face: along the view.
	const run = sp >= p.vaultMinSpeed;
	if ( ( auto && ! run ) || headroomOver( ctx ) < p.headroom.stand ) return false;
	const dx = run ? s.vel.x / sp : - Math.sin( s.yaw ), dz = run ? s.vel.z / sp : - Math.cos( s.yaw );
	const hit = nearestAhead( ctx, dx, dz );
	if ( ! hit || ! hit.c.vaultable || hit.tIn < 0 ) return false;
	if ( hit.tIn - p.radius > ( auto ? p.vaultAutoReach : p.vaultReach ) ) return false;
	const top = spanOf( hit.c )[ 1 ];
	const rise = top - s.pos.y;
	// A low ring a walker cannot step onto (the temple's pool curb) sets its own lower bound: vaultMin.
	// A taller block may allow more (vaultTop: a car's roof).
	if ( rise < ( hit.c.vaultMin ?? p.vaultMinHeight ) || rise > ( hit.c.vaultTop ?? p.vaultMaxHeight ) ) return false;

	const dist = Math.max( hit.tOut, 0 ) + p.radius + p.vaultLandMargin;
	const tx = s.pos.x + dx * dist, tz = s.pos.z + dz * dist;
	const g = supportAt( world, tx, tz, top );
	if ( g.y < s.pos.y - p.vaultMaxDrop || g.y > top ) return false;
	const to = { x: tx, y: g.y, z: tz };
	if ( capsuleBlocked( world, to, p.height.stand, p, p.headroom.stand ) ) return false;

	// Arc height so the feet clear the top at the near and far faces.
	let lift = 0;
	for ( const t of [ hit.tIn, hit.tOut ] ) {

		const f = Math.min( 0.95, Math.max( 0.05, t / dist ) );
		const base = s.pos.y + ( g.y - s.pos.y ) * f;
		lift = Math.max( lift, ( top + p.vaultClear - base ) / bump( f ) );

	}

	const dur = Math.max( dist / Math.max( sp, p.vaultArcSpeed ), vaultTime( p, rise ) );
	return startArc( ctx, hit, to, { kind: 'vault', dx, dz, top, rise, lift, dur, speed: sp } );

}

/**
 * Puts the mover on the arc from its feet to `to` over collider hit.c.
 * `arc` holds kind, dx, dz, top, rise, lift, dur, speed and, for a climb, exit
 * and duck (the top has room for a crouch only: the arc is ridden crouched).
 */
export function startArc( ctx, hit, to, arc ) {

	const { state: s, mem } = ctx;
	const { dx, dz, top } = arc;
	const handAt = Math.max( 0, Math.min( hit.tIn + 0.1, ( hit.tIn + hit.tOut ) / 2 ) );
	const v = s.vault;
	v.active = true; v.t = 0; v.colliderId = hit.c.id; v.top = top; v.kind = arc.kind;
	v.from = v3( s.pos ); v.to = to;
	v.handPoint = { x: s.pos.x + dx * handAt, y: top, z: s.pos.z + dz * handAt };
	mem.vault = { dur: arc.dur, speed: arc.speed, dx, dz, lift: arc.lift, exit: arc.exit };
	s.mode = 'vault';
	s.grounded = false; s.support = null;
	ctx.setPosture( arc.duck ? 'crouch' : 'stand' );
	ctx.emit( 'vaultStarted', { playerId: ctx.id, colliderId: hit.c.id, from: v3( v.from ), to: v3( to ), height: arc.rise, kind: arc.kind } );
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
	if ( m.exit === undefined ) {

		s.vel.x = m.dx * m.speed * p.vaultExit;
		s.vel.z = m.dz * m.speed * p.vaultExit;

	} else {

		s.vel.x = m.dx * m.exit; s.vel.z = m.dz * m.exit;

	}

	s.vel.y = 0;
	s.mode = 'ground';
	s.grounded = true;
	v.active = false;
	ctx.emit( 'vaultEnded', { playerId: ctx.id, colliderId: v.colliderId, kind: v.kind } );
	land( ctx, Math.max( 0, m.lift * 0.5 ) );

}
