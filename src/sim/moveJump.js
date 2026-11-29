// Jump on the vault key when there is nothing to climb or to vault. The
// feet leave the ground with the speed that reaches p.jumpHeight, and the
// body keeps its horizontal momentum. The air and the landing are the
// mover's usual ones (moveSupport.js followGround, moveGait.js land).
// Emits `playerJumped` on the bus.

import { headroomOver } from './moveSupport.js';

/** Starts a jump when every condition holds. Returns true on success. */
export function tryJump( ctx ) {

	const { state: s, p, mem } = ctx;
	if ( ! ( p.jumpHeight > 0 ) || s.mode !== 'ground' || ! s.grounded || s.posture === 'prone' ) return false;
	if ( headroomOver( ctx ) < p.headroom.stand + p.jumpHeight ) return false;
	s.vel.y = Math.sqrt( 2 * p.gravity * p.jumpHeight );
	s.mode = 'air'; s.grounded = false; s.support = null;
	mem.airPeak = s.pos.y;
	ctx.emit( 'playerJumped', { playerId: ctx.id, point: { x: s.pos.x, y: s.pos.y, z: s.pos.z }, speed: Math.hypot( s.vel.x, s.vel.z ) } );
	return true;

}
