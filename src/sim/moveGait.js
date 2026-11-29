// Gait: which pace the body wants (walk, jog, sprint, crouch, crawl), how the
// velocity gets there under the grip limit, the exertion that sprinting
// costs, and the stride phase that places footfalls.
// Emits `footstep` on the bus at each half cycle and on hard landings, and
// spikes state.stepImpulse for the camera bob. A footstep lands on the
// support under the foot (world-support.js), so on a top it has its surface.

import { supportAt } from './world-support.js';

/** Exertion above the trim start shaves a little off the sprint. */
function sprintSpeed( s, p ) {

	const over = Math.max( 0, ( s.exertion - p.exertTrimStart ) / ( 1 - p.exertTrimStart ) );
	return p.sprint * ( 1 - p.exertTrimMax * over );

}

/**
 * Target ground speed from the held input, posture and exertion.
 * @returns {{ speed:number, sprinting:boolean }}
 */
export function gaitTarget( ctx, input ) {

	const { state: s, p, mem } = ctx;
	let mx = input.moveX || 0, mz = input.moveZ || 0;
	const mag = Math.min( 1, Math.hypot( mx, mz ) );
	if ( mag < 0.05 ) return { speed: 0, sprinting: false };
	const len = Math.hypot( mx, mz );
	mx /= len; mz /= len;
	const fw = Math.max( 0, mz ), bw = Math.max( 0, - mz ), sw = Math.abs( mx );
	const dirMul = ( fw + bw * p.backMul + sw * p.strafeMul ) / ( fw + bw + sw );
	if ( s.posture === 'prone' ) return { speed: p.crawl * mag * dirMul, sprinting: false };
	if ( s.posture === 'crouch' || mem.recover > 0 ) return { speed: p.crouch * mag * dirMul, sprinting: false };
	if ( input.sprint && ( input.moveZ || 0 ) > p.sprintMinMoveZ ) return { speed: sprintSpeed( s, p ) * dirMul, sprinting: true };
	const pace = mag <= p.walkInput
		? p.walk * mag / p.walkInput
		: p.walk + ( p.jog - p.walk ) * ( mag - p.walkInput ) / ( 1 - p.walkInput );
	return { speed: pace * dirMul, sprinting: false };

}

/**
 * Turns and scales the horizontal velocity toward `vd`, limited by grip.
 * Turning rate shrinks with speed (cornering grip), a big remaining angle
 * brakes first, so a reversal needs a stop.
 */
export function steer( v, vd, grip, p, h ) {

	const aMax = grip * p.gravity;
	const s = Math.hypot( v.x, v.z ), sd = Math.hypot( vd.x, vd.z );
	const accel = aMax * p.accelFactor * ( 1 - p.accelFalloff * Math.min( 1, s / p.sprint ) );
	const brake = aMax * p.brakeFactor;
	if ( s < p.lowSpeed ) {

		const ex = vd.x - v.x, ez = vd.z - v.z, e = Math.hypot( ex, ez );
		const lim = ( sd > s ? accel : brake ) * h;
		const k = e > lim ? lim / e : 1;
		v.x += ex * k; v.z += ez * k;
		return;

	}

	let dx = v.x / s, dz = v.z / s, target = 0;
	if ( sd > 1e-6 ) {

		const tx = vd.x / sd, tz = vd.z / sd;
		const ang = Math.atan2( dx * tz - dz * tx, dx * tx + dz * tz );
		const wMax = Math.min( p.turnRateMax, p.turnGrip * aMax / s ) * h;
		const rot = Math.max( - wMax, Math.min( wMax, ang ) );
		const c = Math.cos( rot ), sn = Math.sin( rot );
		[ dx, dz ] = [ dx * c - dz * sn, dx * sn + dz * c ];
		target = sd * Math.pow( Math.max( 0, Math.cos( ang - rot ) ), p.turnBrakePow );

	}

	const ns = s < target ? Math.min( target, s + accel * h ) : Math.max( target, s - brake * h );
	v.x = dx * ns; v.z = dz * ns;

}

/** Speed factor of a slope along the unit direction (wx, wz). */
export function slopeMul( n, wx, wz, p ) {

	const grade = - ( n.x * wx + n.z * wz ) / Math.max( 0.2, n.y );
	return grade > 0 ? Math.max( p.uphillMin, 1 - p.uphillK * grade ) : Math.min( p.downhillMax, 1 - p.downhillK * grade );

}

/** Sprinting raises exertion, rest lowers it. */
export function updateExertion( s, p, h, sprinting ) {

	let d;
	if ( sprinting ) d = p.exertRise;
	else if ( s.speed <= p.walk + 0.2 ) d = - p.exertRest;
	else d = - p.exertJog;
	s.exertion = Math.max( 0, Math.min( 1, s.exertion + d * h ) );

}

function footKind( s, p ) {

	if ( s.posture === 'prone' ) return 'crawl';
	if ( s.posture === 'crouch' ) return 'crouch';
	return s.speed >= p.sprintKindSpeed ? 'sprint' : 'walk';

}

function emitStep( ctx, foot, kind, strength ) {

	const { state: s, p, world } = ctx;
	const vx = s.vel.x, vz = s.vel.z, sp = Math.hypot( vx, vz );
	const yaw = sp > 1e-3 ? Math.atan2( - vx, - vz ) : s.yaw;
	// Right of travel is (cos yaw, 0, -sin yaw).
	const side = kind === 'land' ? 0 : ( foot === 'L' ? - p.footOffset : p.footOffset );
	const x = s.pos.x + Math.cos( yaw ) * side, z = s.pos.z - Math.sin( yaw ) * side;
	const g = supportAt( world, x, z, s.pos.y + p.stepUp );
	s.stepImpulse = Math.max( s.stepImpulse, Math.min( 1, strength ) );
	ctx.emit( 'footstep', { playerId: ctx.id, foot, point: { x, y: g.y, z }, yaw, surface: g.surface, speed: sp, kind } );

}

/** Step length (one footfall to the next) grows with speed. */
export function stepLength( speed, p ) {

	return p.stepBase + p.stepPerSpeed * speed;

}

/**
 * Advances the stride by the distance travelled on the ground and emits a
 * footstep at each multiple of PI. state.stride stays in [0, 2 PI).
 */
export function advanceStride( ctx, dist ) {

	const { state: s, p, mem } = ctx;
	if ( dist <= 1e-6 ) return;
	const before = s.stride;
	const after = before + Math.PI * dist / stepLength( s.speed, p );
	const k0 = Math.floor( before / Math.PI ), k1 = Math.floor( after / Math.PI );
	const kind = footKind( s, p );
	const strength = kind === 'crawl' ? 0.15 : 0.3 + 0.7 * Math.min( 1, s.speed / p.sprint );
	for ( let k = k0 + 1; k <= k1; k ++ ) {

		mem.foot = k % 2 === 1 ? 'L' : 'R';
		emitStep( ctx, mem.foot, kind, strength );

	}

	s.stride = after % ( 2 * Math.PI );

}

/** A hard landing: one 'land' footstep, impulse from the fall height. */
export function land( ctx, fall ) {

	const { mem } = ctx;
	mem.foot = mem.foot === 'L' ? 'R' : 'L';
	emitStep( ctx, mem.foot, 'land', 0.4 + fall );

}

/** Exponential decay of the camera bob impulse. */
export function decayImpulse( s, p, h ) {

	s.stepImpulse *= Math.exp( - p.impulseDecay * h );

}
