// Weightless: state.mode 'float'. Off until a game calls mover.float( true ) (movement.js), so nothing
// changes for a game that never does. There is no gravity and the body keeps its momentum.
// The move keys push along the view (yaw and pitch) only while a surface is within p.floatReach of the
// body: a hand or a foot pushes off it. In open air they do almost nothing (p.floatAir).
// A hit bounces softly (p.floatBounce of the normal speed comes back). A hard hit also loses part of
// the rest (p.floatGlide), so the body rolls off a padded wall slower than it came.
// The floor is the support under the feet. The ceiling is world.ceilingAt( x, z ) when the world has
// one, or the underside of a walkable layer over the body.
// Crouch curls the body: the capsule is the crouch's and the head stays where it was, so the feet come
// up. Lying down means nothing here, so prone curls too. A body that rises needs the room between the
// floor and the ceiling: one weightless in a crawl duct stays prone.
// float( false ) hands the body to the air mode as it is: it falls and lands (moveJump.js).
// state.float: { near, pushing, hit }: the distance to the nearest surface, true while a push-off acts,
// the normal speed of the last hit.
// Emits floatHit { playerId, speed, point, normal } when a hit takes more than p.floatHitMin of normal speed.

import { moveAndCollide, clearContact } from './moveCollide.js';
import { underFeet, headroomOver } from './moveSupport.js';
import { footprint, spanOf } from './moveShape.js';

const STILL = Object.freeze( { x: 0, y: 0, z: 0 } );
const ORDER = [ 'prone', 'crouch', 'stand' ];
const Q = { nx: 0, nz: 0, dist: 0, px: 0, pz: 0 };
const W = { x: 0, y: 0, z: 0 };
const curl = ( p ) => p.height.stand - p.height.crouch;

/** The eye above the feet while weightless: curled, the head has not moved, the feet came up. */
export function floatEye( ctx ) {

	const { state: s, p } = ctx;
	return s.posture === 'crouch' ? p.eye.stand - curl( p ) : p.eye[ s.posture ];

}

/** Starts or ends the float. kick: a velocity added as it starts. False during a vault or inverted. */
export function setFloat( ctx, on, kick ) {

	const { state: s, mem } = ctx;
	if ( on === ( s.mode === 'float' ) ) { mem.float = on; return true; }
	if ( s.mode === 'vault' || s.inverted ) return false;
	mem.float = on;
	if ( ! on ) {

		s.mode = 'air'; s.jumped = false; mem.airPeak = s.pos.y;
		return true;

	}

	s.mode = 'float'; s.grounded = false; s.support = null; s.jumped = false;
	s.ladder = null; mem.ladder = null; s.slide.active = false;
	s.vel.x += kick?.x || 0; s.vel.y += kick?.y || 0; s.vel.z += kick?.z || 0;
	clearContact( s );
	return true;

}

function ceilingOver( ctx ) {

	const { state: s, world } = ctx;
	const top = world.ceilingAt ? world.ceilingAt( s.pos.x, s.pos.z ) : Infinity;
	return Math.min( top, s.pos.y + headroomOver( ctx ) );

}

/** Curling and uncurling move the feet, not the head. */
function fitPosture( ctx, input, floor, ceil ) {

	const { state: s, p } = ctx;
	const ci = ORDER.indexOf( s.posture );
	let k = ORDER.indexOf( input.prone || input.crouch ? 'crouch' : 'stand' );
	while ( k > ci && ceil - floor < p.height[ ORDER[ k ] ] ) k --;
	const to = ORDER[ k ];
	if ( to === s.posture ) return;
	const d = s.posture === 'stand' && to === 'crouch' ? curl( p ) : s.posture === 'crouch' && to === 'stand' ? - curl( p ) : 0;
	s.pos.y += d; s.eyeHeight -= d;
	// Uncurled against the floor, the legs push the body up: the eye follows over eyeRate.
	if ( s.pos.y < floor ) { s.eyeHeight -= floor - s.pos.y; s.pos.y = floor; }
	ctx.setPosture( to );

}

/** Distance from the body (its capsule) to the nearest surface: floor, ceiling or collider. */
function nearest( ctx, height, floor, ceil ) {

	const { state: s, world, p } = ctx;
	let d = Math.max( 0, Math.min( s.pos.y - floor, ceil - s.pos.y - height ) );
	for ( const c of world.colliders ) {

		if ( c.passable ) continue;
		const [ b, t ] = spanOf( c ), gy = Math.max( 0, b - s.pos.y - height, s.pos.y - t );
		if ( gy >= d ) continue;
		const gx = Math.max( 0, footprint( c, s.pos.x, s.pos.z, Q ).dist - p.radius );
		d = Math.min( d, Math.hypot( gx, gy ) );

	}

	return d;

}

/** The wanted direction in 3D: the view's forward (with its pitch) and right. Null without a key. */
function wish( s, input ) {

	const mx = input.moveX || 0, mz = input.moveZ || 0;
	if ( Math.hypot( mx, mz ) < 0.05 ) return null;
	const sy = Math.sin( s.yaw ), cy = Math.cos( s.yaw ), sp = Math.sin( s.pitch || 0 ), cp = Math.cos( s.pitch || 0 );
	W.x = mx * cy - mz * sy * cp; W.y = mz * sp; W.z = - mx * sy - mz * cy * cp;
	const l = Math.hypot( W.x, W.y, W.z );
	W.x /= l; W.y /= l; W.z /= l;
	return W;

}

/** dv: the normal speed a surface took off (it points out of the surface). Gives some back, damps the rest. */
function hit( ctx, dx, dy, dz ) {

	const { state: s, p } = ctx, n = Math.hypot( dx, dy, dz );
	if ( n < 1e-5 ) return;
	const glide = 1 - ( 1 - p.floatGlide ) * Math.min( 1, n / p.floatHard );
	s.vel.x = s.vel.x * glide + dx * p.floatBounce;
	s.vel.y = s.vel.y * glide + dy * p.floatBounce;
	s.vel.z = s.vel.z * glide + dz * p.floatBounce;
	s.float.hit = n;
	if ( n > p.floatHitMin ) ctx.emit( 'floatHit', { playerId: ctx.id, speed: n, point: { x: s.pos.x, y: s.pos.y, z: s.pos.z }, normal: { x: dx / n, y: dy / n, z: dz / n } } );

}

/** One substep of the float mode. */
export function floatStep( ctx, input, h ) {

	const { state: s, p } = ctx;
	fitPosture( ctx, input, underFeet( ctx ).y, ceilingOver( ctx ) );
	const height = p.height[ s.posture ], f = s.float;
	f.near = nearest( ctx, height, underFeet( ctx ).y, ceilingOver( ctx ) );
	f.pushing = false;
	const w = wish( s, input );
	if ( w ) {

		f.pushing = f.near <= p.floatReach;
		const acc = f.pushing ? p.floatPush : p.floatAir, cap = f.pushing ? p.floatPushMax : p.floatAirMax;
		const along = s.vel.x * w.x + s.vel.y * w.y + s.vel.z * w.z, dv = Math.min( acc * h, cap - along );
		if ( dv > 0 ) { s.vel.x += w.x * dv; s.vel.y += w.y * dv; s.vel.z += w.z * dv; }

	}

	const k = Math.exp( - p.floatDrag * h );
	s.vel.x *= k; s.vel.y *= k; s.vel.z *= k;
	// The walls, through the mover's own push out, which takes the normal speed off: a bounce gives some back.
	const vx = s.vel.x, vz = s.vel.z;
	moveAndCollide( ctx, h, height, STILL, height );
	hit( ctx, s.vel.x - vx, 0, s.vel.z - vz );
	// The floor and the ceiling.
	s.pos.y += s.vel.y * h;
	const floor = underFeet( ctx ).y, ceil = ceilingOver( ctx );
	if ( s.pos.y < floor ) {

		s.pos.y = floor;
		if ( s.vel.y < 0 ) { const v = s.vel.y; s.vel.y = 0; hit( ctx, 0, - v, 0 ); }

	} else if ( s.pos.y + height > ceil ) {

		s.pos.y = Math.max( floor, ceil - height );
		if ( s.vel.y > 0 ) { const v = s.vel.y; s.vel.y = 0; hit( ctx, 0, - v, 0 ); }

	}

}
