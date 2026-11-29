// Ladders: state.mode 'ladder', state.ladder the collider id.
// Taking hold at the foot: on the ground, not prone, no crouch held, forward
// held, the travel within 45 degrees of straight into the ladder, the feet
// within its width, at most p.ladderReach beyond the body radius in front of
// its open face, and at most p.ladderFoot above its bottom.
// Taking hold at the top: walking off the edge of a top with the feet
// within the ladder's width, at most p.ladderBehind behind its head or a
// radius in front of it, facing any way. The feet keep their height.
// On the ladder the feet ease onto a line p.ladderGap out from the open face
// and the body faces the ladder. Forward goes toward where the view points:
// up when the view faces the wall and is pitched above -p.ladderLookDown,
// down otherwise. Backward goes the other way. No input: the body stays put.
// Up, the feet stop at the top support behind the head (ladderTop), then
// step onto it in p.ladderStepTime. With no top they stop p.ladderHands below
// the head. Down, they step off onto the ground at the foot. The vault or
// jump key, crouch or prone lets go: the air mode, pushed off the wall.
// Emits `ladderGrabbed`, `ladderLeft { top }` and a 'ladder' footstep
// every p.ladderStep climbed, with the ladder's surface.

import { supportAt } from './world-support.js';
import { clearContact } from './moveCollide.js';
import { ladderFrame, ladderTop, ladderOffset } from './moveLadderFrame.js';

const FACING = Math.SQRT1_2; // cos 45 degrees

function grab( ctx, f ) {

	const { state: s, mem, world, p } = ctx;
	s.mode = 'ladder'; s.ladder = f.c.id;
	s.grounded = false; s.support = null; s.jumped = false;
	s.vel.x = s.vel.y = s.vel.z = 0;
	mem.ladder = { f, top: ladderTop( world, f, p ), climbed: 0, off: null };
	ctx.setPosture( 'stand' );
	clearContact( s );
	ctx.emit( 'ladderGrabbed', { playerId: ctx.id, colliderId: f.c.id } );
	return true;

}

/** The frame of collider c when it is a ladder within a metre of the body, else null. */
function near( ctx, c ) {

	if ( ! c.ladder || c.type !== 'box' ) return null;
	const { state: s, world, p } = ctx;
	const dx = s.pos.x - c.center.x, dz = s.pos.z - c.center.z, r = Math.max( c.half.x, c.half.z ) + p.radius + 1;
	return dx * dx + dz * dz <= r * r ? ladderFrame( world, c, p ) : null;

}

/** Takes hold of a ladder at its foot. wishOf( input ) gives the unit travel wanted, or null. */
export function tryLadder( ctx, input, wishOf ) {

	const { state: s, p, mem } = ctx;
	if ( ( input.moveZ || 0 ) < 0.3 || input.crouch || input.prone ) return false;
	if ( s.mode !== 'ground' || s.posture === 'prone' || mem.clock < mem.ladderAt ) return false;
	const wish = wishOf( input );
	if ( ! wish ) return false;
	for ( const c of ctx.world.colliders ) {

		const f = near( ctx, c );
		if ( ! f ) continue;
		const o = ladderOffset( f, s.pos.x, s.pos.z );
		if ( Math.abs( o.along ) > f.half || o.out < 0 || o.out > f.thin + p.radius + p.ladderReach ) continue;
		if ( - ( wish.x * f.nx + wish.z * f.nz ) < FACING ) continue;
		if ( Math.abs( s.pos.y - f.bottom ) > p.ladderFoot || f.top < s.pos.y + 1 ) continue;
		return grab( ctx, f );

	}

	return false;

}

/** Takes hold of a ladder when the feet leave a top at its head. */
export function grabFromTop( ctx ) {

	const { state: s, p, mem } = ctx;
	if ( s.posture === 'prone' || mem.clock < mem.ladderAt ) return false;
	for ( const c of ctx.world.colliders ) {

		const f = near( ctx, c );
		if ( ! f ) continue;
		const o = ladderOffset( f, s.pos.x, s.pos.z );
		if ( Math.abs( o.along ) > f.half || o.out < - f.thin - p.ladderBehind || o.out > f.thin + p.radius ) continue;
		if ( f.top < s.pos.y - p.stepUp || f.bottom > s.pos.y - 1 ) continue;
		return grab( ctx, f );

	}

	return false;

}

function leave( ctx, top ) {

	const { state: s, p, mem } = ctx;
	const id = s.ladder;
	s.ladder = null; mem.ladder = null;
	mem.ladderAt = mem.clock + p.ladderRegrab;
	ctx.emit( 'ladderLeft', { playerId: ctx.id, colliderId: id, top } );

}

/** Lets go: the air mode, pushed a little off the wall. */
export function letGo( ctx ) {

	const { state: s, p, mem } = ctx;
	const f = mem.ladder.f;
	s.mode = 'air';
	s.vel.x = f.nx * p.ladderPushOff; s.vel.z = f.nz * p.ladderPushOff; s.vel.y = 0;
	mem.airPeak = s.pos.y;
	leave( ctx, false );

}

function rungs( ctx, f, dist ) {

	const { state: s, p, mem } = ctx;
	const L = mem.ladder;
	L.climbed += dist;
	while ( L.climbed >= p.ladderStep ) {

		L.climbed -= p.ladderStep;
		mem.foot = mem.foot === 'L' ? 'R' : 'L';
		s.stepImpulse = Math.max( s.stepImpulse, 0.25 );
		ctx.emit( 'footstep', { playerId: ctx.id, foot: mem.foot, point: { x: f.x, y: s.pos.y, z: f.z }, yaw: f.yaw, surface: f.c.surface, speed: p.ladderSpeed, kind: 'ladder' } );

	}

}

/** The step from the head of the ladder onto its top. */
function stepOff( ctx, h ) {

	const { state: s, p, mem } = ctx;
	const L = mem.ladder, o = L.off, to = L.top.to;
	const x0 = s.pos.x, y0 = s.pos.y, z0 = s.pos.z;
	o.t = Math.min( 1, o.t + h / p.ladderStepTime );
	s.pos.x = o.from.x + ( to.x - o.from.x ) * o.t;
	s.pos.y = o.from.y + ( to.y - o.from.y ) * o.t;
	s.pos.z = o.from.z + ( to.z - o.from.z ) * o.t;
	s.vel.x = ( s.pos.x - x0 ) / h; s.vel.y = ( s.pos.y - y0 ) / h; s.vel.z = ( s.pos.z - z0 ) / h;
	if ( o.t < 1 ) return;
	s.pos.y = to.y; s.vel.x = s.vel.y = s.vel.z = 0;
	s.mode = 'ground'; s.grounded = true; s.support = L.top.colliderId;
	leave( ctx, true );

}

/** One substep on the ladder. */
export function updateLadder( ctx, input, h ) {

	const { state: s, p, mem, world } = ctx;
	const L = mem.ladder, f = L.f;
	s.bodyYaw = f.yaw;
	clearContact( s );
	if ( L.off ) return stepOff( ctx, h );
	if ( input.vault || input.jump || input.crouch || input.prone ) return letGo( ctx );

	const k = 1 - Math.exp( - 30 * h ), reach = f.thin + p.ladderGap;
	s.pos.x += ( f.x + f.nx * reach - s.pos.x ) * k;
	s.pos.z += ( f.z + f.nz * reach - s.pos.z ) * k;
	const mz = input.moveZ || 0;
	let dir = 0;
	if ( Math.abs( mz ) > 0.3 ) {

		// The view's forward is (-sin yaw, -cos yaw). The wall is along -n.
		const facing = Math.sin( s.yaw ) * f.nx + Math.cos( s.yaw ) * f.nz > 0;
		dir = Math.sign( mz ) * ( facing && ( s.pitch || 0 ) > - p.ladderLookDown ? 1 : - 1 );

	}

	const y0 = s.pos.y, ceiling = L.top ? L.top.y : f.top - p.ladderHands;
	const y = Math.min( y0 + dir * p.ladderSpeed * h, Math.max( y0, ceiling ) );
	s.pos.y = y;
	s.vel.x = s.vel.z = 0; s.vel.y = ( y - y0 ) / h;
	rungs( ctx, f, Math.abs( y - y0 ) );
	if ( dir > 0 && L.top && y >= L.top.y ) {

		L.off = { from: { x: s.pos.x, y, z: s.pos.z }, t: 0 };
		return;

	}

	if ( dir >= 0 ) return;
	const g = supportAt( world, s.pos.x, s.pos.z, y0 + p.stepUp );
	if ( y > g.y ) return;
	s.pos.y = g.y; s.vel.y = 0;
	s.mode = 'ground'; s.grounded = true; s.support = g.colliderId;
	leave( ctx, false );

}
