// Jump and the air mode. tryJump() runs when the vault key is pressed with
// input.jump and no climb or vault started: on the ground, standing or crouched, with room
// overhead and the cooldown over, it gives the feet a vertical take-off speed
// and hands the body to the air mode. The horizontal velocity is kept and the
// air has no control, so the arc is ballistic. A runner rises less
// (p.jumpRunHeight), so a sprint clears a 1.7 m ditch and not a 3.5 m gap.
// airStep() is the air mode of the mover: falls off edges, jumps, letting go
// of a ladder. A rising head stops under a walkable layer. A landing gives
// the 'land' footstep after any jump, and after a fall above p.landMin.
// Emits `jumpStarted { playerId, point, speed, height }` and `playerJumped`. state.jumped is
// true in the air after a jump, false after a landing or a plain fall.

import { moveAndCollide } from './moveCollide.js';
import { followGround, headroomOver } from './moveSupport.js';
import { land } from './moveGait.js';

const STILL = Object.freeze( { x: 0, y: 0, z: 0 } );

/** Height of the jump for a horizontal speed: jumpHeight at rest, jumpRunHeight at sprint. */
export function jumpRise( p, speed ) {

	return p.jumpHeight + ( p.jumpRunHeight - p.jumpHeight ) * Math.min( 1, speed / p.sprint );

}

/**
 * Starts a jump when every condition holds. Returns true on success.
 * The take-off speed is set for the substep h, so the peak of the stepped
 * arc is the jump height: v0^2 - g h v0 - 2 g H = 0.
 */
export function tryJump( ctx, h ) {

	const { state: s, p, mem } = ctx;
	if ( ! ( p.jumpHeight > 0 ) || s.mode !== 'ground' || ! s.grounded || s.posture === 'prone' || mem.clock < mem.jumpAt ) return false;
	if ( headroomOver( ctx ) < p.headroom[ s.posture ] + p.jumpMinRoom ) return false;
	const speed = Math.hypot( s.vel.x, s.vel.z ), height = Math.max( 0, jumpRise( p, speed ) );
	const gh = p.gravity * h;
	s.vel.y = height > 0 ? ( gh + Math.sqrt( gh * gh + 8 * p.gravity * height ) ) / 2 : 0;
	s.mode = 'air'; s.grounded = false; s.support = null; s.jumped = true;
	mem.airPeak = s.pos.y;
	ctx.emit( 'jumpStarted', { playerId: ctx.id, point: { x: s.pos.x, y: s.pos.y, z: s.pos.z }, speed, height } );
	ctx.emit( 'playerJumped', { playerId: ctx.id, point: { x: s.pos.x, y: s.pos.y, z: s.pos.z }, speed } ); // the same, under its first name
	return true;

}

/** A rising head meets the underside of a walkable layer: the rise stops there. */
function headBump( ctx ) {

	const { state: s, p } = ctx;
	const need = p.headroom[ s.posture ], room = headroomOver( ctx );
	if ( room >= need ) return;
	s.pos.y -= need - room;
	s.vel.y = 0;

}

/** One substep of the air mode. */
export function airStep( ctx, h ) {

	const { state: s, p, mem } = ctx;
	moveAndCollide( ctx, h, p.height[ s.posture ], STILL, p.headroom[ s.posture ] );
	if ( followGround( ctx, h ) !== 'landed' ) {

		if ( s.vel.y > 0 ) headBump( ctx );
		return;

	}

	s.mode = 'ground';
	if ( mem.lastFall > p.landMin || s.jumped ) land( ctx, Math.max( 0, mem.lastFall ) );
	if ( s.jumped ) mem.jumpAt = mem.clock + p.jumpCooldown;
	s.jumped = false;

}
