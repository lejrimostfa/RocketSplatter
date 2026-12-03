// Tactical (hip) slide and knee slide. The body keeps its momentum and loses
// it to the kinetic friction of the surface under it, read every substep,
// plus the slope. Emits `slideStarted`, one `slideMoved` per furrow segment
// and `slideEnded` on the bus. Uses moveCollide for obstacles and
// moveSupport for the ground, which may be a walkable top.
// A slide that meets a block or a layer hung lower than it is (a shelf's
// open bay, a car, a low bar) goes flat: the body lies back to the height of a prone
// one, passes under what a crawl passes under, and ends lying down if it
// stops there. state.slide.flat says so.

import { surfaceOf } from '../core/surfaces.js';
import { moveAndCollide } from './moveCollide.js';
import { followGround, underFeet, hungOver, headroomOver } from './moveSupport.js';

const v3 = ( p ) => ( { x: p.x, y: p.y, z: p.z } );

/**
 * Starts a slide when `input.slide` is pressed and every condition holds.
 * Refused silently otherwise. Returns true when a slide started.
 */
export function trySlide( ctx ) {

	const { state: s, p, mem } = ctx;
	if ( s.mode !== 'ground' || ! s.grounded || s.posture !== 'stand' ) return false;
	if ( s.slide.cooldown > 0 || mem.runTime < p.slideRunBefore ) return false;
	const sp = Math.hypot( s.vel.x, s.vel.z );
	let kind = null;
	if ( sp >= p.slideHipMin ) kind = 'tactical';
	else if ( sp >= p.slideKneeMin ) kind = 'knee';
	if ( ! kind ) return false;

	const sl = s.slide;
	sl.active = true; sl.kind = kind; sl.distance = 0; sl.flat = false;
	sl.dir.x = s.vel.x / sp; sl.dir.z = s.vel.z / sp;
	s.mode = kind === 'tactical' ? 'slide' : 'kneeSlide';
	mem.runTime = 0;
	mem.segFrom = v3( s.pos );
	mem.segLen = 0;
	ctx.setPosture( 'crouch' );
	const surface = underFeet( ctx ).surface;
	ctx.emit( 'slideStarted', { playerId: ctx.id, kind, point: v3( s.pos ), dir: { x: sl.dir.x, y: 0, z: sl.dir.z }, speed: sp, surface } );
	return true;

}

function emitSegment( ctx, sp, surface ) {

	const { state: s, mem } = ctx;
	const to = v3( s.pos );
	ctx.emit( 'slideMoved', { playerId: ctx.id, kind: s.slide.kind, from: mem.segFrom, to, speed: sp, surface } );
	mem.segFrom = to;
	mem.segLen = 0;

}

/** Ends the slide. `toAir` when the ground dropped away under it. */
export function endSlide( ctx, input, toAir ) {

	const { state: s, p, mem } = ctx;
	const sl = s.slide;
	const surface = underFeet( ctx ).surface;
	if ( mem.segLen > 0.01 ) emitSegment( ctx, Math.hypot( s.vel.x, s.vel.z ), surface );
	ctx.emit( 'slideEnded', { playerId: ctx.id, kind: sl.kind, point: v3( s.pos ), distance: sl.distance, surface } );
	sl.active = false;
	sl.cooldown = p.slideCooldown;
	s.mode = toAir ? 'air' : 'ground';
	mem.recover = p.slideRecover;
	// Stopped under something too low to crouch under: the body lies down.
	ctx.setPosture( input.prone || ( ! toAir && ( hungOver( ctx ) < p.height.crouch || headroomOver( ctx ) < p.headroom.crouch ) ) ? 'prone' : 'crouch' );
	sl.flat = false;

}

/** Rotates (x,z) toward (tx,tz) by at most maxAng radians. */
function turnToward( v, tx, tz, maxAng ) {

	const cross = v.x * tz - v.z * tx, dot = v.x * tx + v.z * tz;
	const ang = Math.max( - maxAng, Math.min( maxAng, Math.atan2( cross, dot ) ) );
	const c = Math.cos( ang ), sn = Math.sin( ang );
	const x = v.x * c - v.z * sn, z = v.x * sn + v.z * c;
	v.x = x; v.z = z;

}

/** One substep of a slide: friction, slope, weak steering, collision. */
export function updateSlide( ctx, input, h, wishDir ) {

	const { state: s, p, mem } = ctx;
	const knee = s.mode === 'kneeSlide';
	const g = underFeet( ctx );
	const n = g.normal;
	const mu = surfaceOf( g.surface ).slideMu * p.slideMuScale * ( knee ? p.slideKneeDrag : 1 );

	// Slope: gravity plus the ground reaction, horizontal part.
	const slope = p.gravity * n.y;
	s.vel.x += slope * n.x * h;
	s.vel.z += slope * n.z * h;
	let sp = Math.hypot( s.vel.x, s.vel.z );
	const next = Math.max( 0, sp - mu * p.gravity * n.y * h );
	if ( sp > 1e-9 ) {

		s.vel.x *= next / sp; s.vel.z *= next / sp;

	}

	sp = next;
	if ( wishDir && sp > 1e-6 ) turnToward( s.vel, wishDir.x, wishDir.z, p.slideSteer * h );

	const x0 = s.pos.x, z0 = s.pos.z;
	const wish = { x: s.vel.x, y: 0, z: s.vel.z };
	const shape = knee ? 'kneeSlide' : 'slide';
	// Flat under a block or a layer hung lower than the slide, over the body or a step ahead of it.
	const ahead = p.radius + 0.25, ax = s.pos.x + s.slide.dir.x * ahead, az = s.pos.z + s.slide.dir.z * ahead;
	const low = Math.min( hungOver( ctx ), hungOver( ctx, ax, az ), headroomOver( ctx ), headroomOver( ctx, ax, az ) );
	s.slide.flat = low < p.height[ shape ] && low >= p.height.prone;
	const impact = s.slide.flat ? moveAndCollide( ctx, h, p.height.prone, wish, p.headroom.prone ) : moveAndCollide( ctx, h, p.height[ shape ], wish, p.headroom[ shape ] );
	const ground = followGround( ctx, h );
	const d = Math.hypot( s.pos.x - x0, s.pos.z - z0 );
	s.slide.distance += d;
	mem.segLen += d;
	sp = Math.hypot( s.vel.x, s.vel.z );
	if ( sp > 1e-6 ) {

		s.slide.dir.x = s.vel.x / sp; s.slide.dir.z = s.vel.z / sp;

	}

	if ( mem.segLen >= p.slideSegment ) emitSegment( ctx, sp, g.surface );
	if ( ground === 'left' ) endSlide( ctx, input, true );
	else if ( sp < p.slideEnd || impact > p.slideHitEnd ) endSlide( ctx, input, false );

}
