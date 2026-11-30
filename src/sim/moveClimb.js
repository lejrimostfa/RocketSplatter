// Climb onto a walkable top with the vault key, or by itself while the body
// sprints into it (`auto`, with a shorter reach). It runs before the speed
// vault: when the obstacle ahead is walkable, its top within p.climbMax of
// the feet and there is room to stand on it, the mover rides the vault arc
// to a point just past the edge, on the top. A vaultable walkable obstacle
// shallower than p.climbDepth along the approach is left to the vault, which
// crosses it. A climb is a vault with kind 'climb': same state.vault, same
// `vaultStarted` and `vaultEnded` events, so the body and the camera follow.
// No minimum speed: below the vault speed the climb goes where the view looks.
// Where only a crouch fits on the top, the body lands crouched.

import { spanOf, capsuleBlocked, nearestAhead } from './moveShape.js';
import { supportAt } from './world-support.js';
import { headroomOver } from './moveSupport.js';
import { bump, startArc } from './moveVault.js';

/** Starts a climb when every condition holds. Returns true on success. */
export function tryClimb( ctx, auto = false ) {

	const { state: s, p, world } = ctx;
	if ( s.mode !== 'ground' || ! s.grounded || s.posture === 'prone' ) return false;
	const sp = Math.hypot( s.vel.x, s.vel.z );
	// Running: along the travel. Slow, or pressed on the face: along the view.
	const run = sp >= p.vaultMinSpeed;
	if ( auto && ! run ) return false;
	const dx = run ? s.vel.x / sp : - Math.sin( s.yaw ), dz = run ? s.vel.z / sp : - Math.cos( s.yaw );
	const hit = nearestAhead( ctx, dx, dz );
	if ( ! hit || ! hit.c.walkable || hit.tIn < 0 || hit.tIn - p.radius > ( auto ? p.vaultAutoReach : p.vaultReach ) ) return false;
	// The band only holds tops above feet + stepUp, so the rise is at least that.
	const top = spanOf( hit.c )[ 1 ], rise = top - s.pos.y, depth = hit.tOut - hit.tIn;
	if ( rise > p.climbMax || ( hit.c.vaultable && depth < p.climbDepth ) ) return false;
	if ( headroomOver( ctx ) < p.headroom.stand ) return false;

	const dist = hit.tIn + Math.min( p.climbIn, depth / 2 );
	const to = { x: s.pos.x + dx * dist, y: top, z: s.pos.z + dz * dist };
	// The top must be what holds the feet there, with room to stand above it. A neighbour
	// whose top is level with it counts: a ring or a row of boxes is one top.
	const held = supportAt( world, to.x, to.z, top + p.stepUp );
	if ( held.colliderId !== hit.c.id && ( held.colliderId === null || Math.abs( held.y - top ) > 1e-6 ) ) return false;
	// No room to stand there but room to crouch (a top under a slab, the temple's fountain under its bowl):
	// the climb lands crouched, and the posture stays down while the slab is over the head (moveSupport.js fitPosture).
	let duck = false;
	if ( capsuleBlocked( world, to, p.height.stand, p, p.headroom.stand ) ) {

		if ( capsuleBlocked( world, to, p.height.crouch, p, p.headroom.crouch ) ) return false;
		duck = true;

	}

	// Arc height so the feet clear the near edge. The climb lasts at least rise / climbSpeed.
	const f = Math.min( 0.95, Math.max( 0.05, hit.tIn / dist ) );
	const lift = Math.max( 0, ( top + p.vaultClear - ( s.pos.y + rise * f ) ) / bump( f ) );
	const dur = Math.max( dist / Math.max( sp, p.vaultArcSpeed ), rise / p.climbSpeed );
	const exit = Math.min( sp * p.vaultExit, p.climbExit );
	return startArc( ctx, hit, to, { kind: 'climb', dx, dz, top, rise, lift, dur, speed: sp, exit, duck } );

}
