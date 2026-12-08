// Player mover: ground locomotion with momentum, postures, air, slides,
// vaults, jumps, ladders, hiding places and weightlessness. createMover() returns
// { id, state, params, step, teleport, float, ... }. step() substeps at params.substep
// and mutates `state` in place. All events go out on the bus given at
// creation: footstep, slideStarted, slideMoved, slideEnded, vaultStarted,
// vaultEnded, playerContact, postureChanged, postureBlocked, jumpStarted,
// playerJumped, ladderGrabbed, ladderLeft, hiddenChanged, rustle, floatHit. Walkable
// colliders are layers: the feet stand on the support (state.support), the
// vault key climbs onto a top (moveClimb.js), else vaults, else jumps
// (moveJump.js). A sprint into a barrier vaults by itself. A ladder is
// climbed (moveLadder.js), a passable collider hides (moveHide.js). float( true )
// turns gravity off: the float mode (moveFloat.js), off by default.
// No three.js and no DOM: the renderer reads `state`, the rest listens.

import { surfaceOf } from '../core/surfaces.js';
import { mergeParams } from './movementParams.js';
import { moveAndCollide, clearContact, axisCrossed } from './moveCollide.js';
import { followGround, underFeet, fitPosture, liftsIntoLayer } from './moveSupport.js';
import { supportAt } from './world-support.js';
import { trySlide, updateSlide } from './moveSlide.js';
import { tryVault, updateVault } from './moveVault.js';
import { tryClimb } from './moveClimb.js';
import { gaitTarget, steer, slopeMul, updateExertion, advanceStride, decayImpulse } from './moveGait.js';
import { tryJump, airStep } from './moveJump.js';
import { tryLadder, grabFromTop, updateLadder } from './moveLadder.js';
import { updateHide } from './moveHide.js';
import { floatStep, floatEye, setFloat } from './moveFloat.js';

const ease = ( rate, h ) => 1 - Math.exp( - rate * h );

export function createMover( { id, bus, world, params, start } ) {

	const p = mergeParams( params );
	const state = {
		pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0,
		posture: 'stand', mode: 'ground', lean: 0, leanOff: { x: 0, z: 0 }, eyeHeight: p.eye.stand,
		speed: 0, exertion: 0, stride: 0, surface: 'soil', grounded: true,
		support: null, headroom: Infinity, postureBlocked: null, ladder: null, hidden: null, jumped: false, inverted: false,
		slide: { active: false, kind: null, dir: { x: 0, z: - 1 }, distance: 0, cooldown: 0, flat: false },
		vault: { active: false, kind: null, t: 0, colliderId: null, from: null, to: null, top: 0, handPoint: null },
		contact: { colliderId: null, point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 0 }, pressure: 0 },
		stepImpulse: 0,
		accel: { x: 0, y: 0, z: 0 },
		float: { near: Infinity, pushing: false, hit: 0 }, // read in the float mode (moveFloat.js)
	};
	const mem = { runTime: 0, recover: 0, airPeak: 0, lastFall: 0, contactTimer: 0, foot: 'R', segFrom: null, segLen: 0, vault: null, sprinting: false, front: 0, back: 0,
		clock: 0, jumpAt: 0, ladderAt: 0, ladder: null, drag: 1, rustleAt: 0, float: false };
	const ctx = {
		id, world, p, state, mem,
		// Inverted, the step runs in the mirrored world: what it says of heights is turned back.
		emit( type, payload ) {

			if ( state.inverted && payload ) {

				payload.inverted = true;
				for ( const k of [ 'point', 'from', 'to' ] ) if ( payload[ k ] && Number.isFinite( payload[ k ].y ) ) payload[ k ] = { ...payload[ k ], y: - payload[ k ].y };

			}

			bus?.emit( type, payload );

		},
		setPosture( posture ) {

			if ( state.posture === posture ) return;
			state.posture = posture;
			ctx.emit( 'postureChanged', { playerId: id, posture } );

		},
	};

	function wishDir( input ) {

		const mx = input.moveX || 0, mz = input.moveZ || 0, len = Math.hypot( mx, mz );
		if ( len < 0.05 ) return null;
		const sy = Math.sin( state.yaw ), cy = Math.cos( state.yaw );
		// right = (cos, 0, -sin), forward = (-sin, 0, -cos)
		return { x: ( mx * cy - mz * sy ) / len, z: ( - mx * sy - mz * cy ) / len };

	}

	function groundStep( input, h ) {

		// Under a low layer the posture may not rise (moveSupport.js fitPosture).
		const want = fitPosture( ctx, input.prone ? 'prone' : input.crouch ? 'crouch' : 'stand' );
		if ( mem.recover <= 0 || want !== 'stand' ) ctx.setPosture( want );
		const g = underFeet( ctx );
		const gait = gaitTarget( ctx, input );
		const w = wishDir( input );
		const vd = { x: 0, y: 0, z: 0 };
		if ( w && gait.speed > 0 ) {

			// mem.drag: inside a passable collider the body is slower (moveHide.js).
			const sp = gait.speed * slopeMul( g.normal, w.x, w.z, p ) * mem.drag;
			vd.x = w.x * sp; vd.z = w.z * sp;

		}

		steer( state.vel, vd, surfaceOf( g.surface ).grip, p, h );
		const x0 = state.pos.x, y0 = state.pos.y, z0 = state.pos.z, lx = state.leanOff.x, lz = state.leanOff.z;
		moveAndCollide( ctx, h, p.height[ state.posture ], vd, p.headroom[ state.posture ] );
		leanStep( input, h );
		const left = followGround( ctx, h ) === 'left';
		// Rising ground under a layer is a wall for a body under it (moveSupport.js).
		// And the axis never goes through a wall (moveCollide.js axisCrossed): the
		// step back, and the hips keep their last heading, so the view stops turning.
		const crossed = axisCrossed( ctx, x0, y0, z0, p.height[ state.posture ], p.headroom[ state.posture ] );
		if ( ! left && ( crossed || liftsIntoLayer( ctx, y0 ) ) ) {

			state.pos.x = x0; state.pos.y = y0; state.pos.z = z0; state.vel.x = 0; state.vel.z = 0;
			state.leanOff.x = lx; state.leanOff.z = lz;
			if ( crossed && Number.isFinite( mem.bodyYawWas ) ) state.bodyYaw = mem.bodyYawWas;
			followGround( ctx, h );

		} else if ( left && ! grabFromTop( ctx ) ) state.mode = 'air';
		state.speed = Math.hypot( state.vel.x, state.vel.z );
		if ( state.mode === 'ground' ) advanceStride( ctx, Math.hypot( state.pos.x - x0, state.pos.z - z0 ) );
		mem.sprinting = gait.sprinting && state.speed > p.jog;

	}

	// A held lean is a real sidestep of the body. The wanted offset is the
	// view's right times the eased lean times the reach (input.leanReach, else
	// p.leanStep). The body moves toward it through the colliders, and state.leanOff
	// adds up what it really moved, so a wall that stops it also fixes the offset.
	// Walking never touches leanOff, so the offset does not drift. Releasing the
	// lean walks the same world offset back, even after a turn of the view.
	function leanStep( input, h ) {

		const o = state.leanOff, r = Number.isFinite( input.leanReach ) ? Math.max( 0, input.leanReach ) : p.leanStep;
		const calm = state.mode !== 'ground';
		const sy = Math.sin( state.yaw ), cy = Math.cos( state.yaw ), k = ease( p.leanStepRate, h );
		const tx = calm ? o.x : cy * state.lean * r, tz = calm ? o.z : - sy * state.lean * r;
		const dx = ( tx - o.x ) * k, dz = ( tz - o.z ) * k;
		if ( dx * dx + dz * dz < 1e-10 ) return;
		const x0 = state.pos.x, z0 = state.pos.z;
		state.pos.x += dx; state.pos.z += dz;
		const v = { x: 0, z: 0 }, vx = state.vel.x, vz = state.vel.z;
		moveAndCollide( ctx, h, p.height[ state.posture ], v, p.headroom[ state.posture ] );
		state.vel.x = vx; state.vel.z = vz;
		o.x += state.pos.x - x0; o.z += state.pos.z - z0;
		if ( Math.abs( state.lean ) < 1e-3 && Math.abs( o.x ) + Math.abs( o.z ) < 2e-3 ) { o.x = 0; o.z = 0; }

	}

	// A slide sets its own eye, a prone one's while it is flat under a low block (moveSlide.js). A vault and a ladder stand.
	const eyeTarget = () => ( state.mode === 'float' ? floatEye( ctx ) : state.mode === 'slide' || state.mode === 'kneeSlide' ? p.eye[ state.slide.flat ? 'prone' : state.mode ] : state.mode === 'vault' ? p.eye.stand : p.eye[ state.posture ] );

	function substep( h, input, first ) {

		const s = state;
		if ( Number.isFinite( input.yaw ) ) s.yaw = input.yaw;
		// The hips can trail the view (aimModel.js turnBody). The footprint follows the hips.
		mem.bodyYawWas = s.bodyYaw;
		s.bodyYaw = Number.isFinite( input.bodyYaw ) ? input.bodyYaw : s.yaw;

		const reach = s.mode === 'ground' ? p.reach[ s.posture ] : null, kr = ease( p.reachRate, h );
		mem.front += ( ( reach ? reach[ 0 ] : 0 ) - mem.front ) * kr;
		mem.back += ( ( reach ? reach[ 1 ] : 0 ) - mem.back ) * kr;
		if ( Number.isFinite( input.pitch ) ) s.pitch = input.pitch;
		if ( ! s.slide.active ) s.slide.cooldown = Math.max( 0, s.slide.cooldown - h );
		mem.recover = Math.max( 0, mem.recover - h );
		mem.clock += h;
		const vx = s.vel.x, vz = s.vel.z;
		// The key climbs or vaults what is ahead, else it jumps. A sprint
		// into a barrier does the same by itself when the input asks for it.
		const auto = ! input.vault && !! input.autoVault && !! input.sprint && s.mode === 'ground';
		if ( first && ( input.vault || auto ) && ! tryClimb( ctx, auto ) && ! tryVault( ctx, auto ) && input.vault && input.jump ) tryJump( ctx, h );
		if ( first && input.slide ) trySlide( ctx );
		if ( s.mode === 'ground' ) tryLadder( ctx, input, wishDir );
		mem.sprinting = false;

		if ( s.mode === 'vault' ) {

			clearContact( s );
			updateVault( ctx, h );

		} else if ( s.mode === 'slide' || s.mode === 'kneeSlide' ) updateSlide( ctx, input, h, wishDir( input ) );
		else if ( s.mode === 'air' ) airStep( ctx, h );
		else if ( s.mode === 'float' ) floatStep( ctx, input, h );
		else if ( s.mode === 'ladder' ) updateLadder( ctx, input, h );
		else groundStep( input, h );

		s.speed = Math.hypot( s.vel.x, s.vel.z );
		updateHide( ctx );
		if ( s.mode === 'ground' && s.speed >= p.slideRunSpeed ) mem.runTime += h;
		else if ( s.mode === 'ground' ) mem.runTime = 0;
		updateExertion( s, p, h, mem.sprinting );
		decayImpulse( s, p, h );

		const calm = mem.sprinting || s.mode === 'slide' || s.mode === 'kneeSlide' || s.mode === 'vault' || s.mode === 'ladder' || s.mode === 'float';
		const leanTo = calm ? 0 : Math.max( - 1, Math.min( 1, input.lean || 0 ) );
		s.lean += ( leanTo - s.lean ) * ease( p.leanRate, h );
		// Crouched, the body may rise to fire over low cover (input.eyeLift, game/riseToFire.js), not into a layer above.
		const lift = s.mode === 'ground' && s.posture === 'crouch' ? Math.max( 0, Math.min( p.crouchLift, input.eyeLift || 0, s.headroom - p.eye.crouch - p.headClear ) ) : 0;
		s.eyeHeight += ( eyeTarget() + lift - s.eyeHeight ) * ease( p.eyeRate, h );

		// Body frame acceleration: x to the right, z forward (moveZ sign).
		const ax = ( s.vel.x - vx ) / h, az = ( s.vel.z - vz ) / h;
		const sy = Math.sin( s.yaw ), cy = Math.cos( s.yaw );
		const k = ease( p.accelRate, h );
		s.accel.x += ( ax * cy - az * sy - s.accel.x ) * k;
		s.accel.z += ( - ax * sy - az * cy - s.accel.z ) * k;

	}

	// In and out of the mirrored world: heights and vertical speeds change sign.
	function mirror() {

		state.pos.y = - state.pos.y; state.vel.y = - state.vel.y; state.eyeHeight = - state.eyeHeight; mem.airPeak = - mem.airPeak;

	}

	const mover = {
		id,
		state,
		params: p,
		/** @param {number} dt @param {import('./contracts.js').MoveInput} input */
		step( dt, input ) {

			if ( ! ( dt > 0 ) ) return;
			if ( state.inverted ) mirror(); // into the mirrored world, and back out below
			const n = Math.max( 1, Math.ceil( dt / p.substep - 1e-6 ) );
			const h = dt / n;
			for ( let i = 0; i < n; i ++ ) substep( h, input || {}, i === 0 );
			const g = underFeet( ctx );
			state.surface = g.surface;
			state.support = state.grounded ? g.colliderId : null;
			if ( state.inverted ) mirror();

		},
		/**
		 * Gravity inverted or not. Inverted, the body falls to the ceiling of `mirrorWorld` (mirrorWorld.js)
		 * and stands on it head down: state.pos is then where the feet are, on the ceiling, and
		 * state.eyeHeight is negative, so pos.y + eyeHeight is still the eye. The body turns over
		 * about its middle and falls from there. Not during a vault or on a ladder: returns false.
		 */
		invert( on, mirrorWorld ) {

			if ( on === !! state.inverted ) return true;
			if ( state.mode === 'vault' || state.mode === 'ladder' || ( on && ! mirrorWorld ) ) return false;
			if ( state.posture === 'prone' ) ctx.setPosture( 'crouch' );
			const h = p.height[ state.posture ] ?? p.height.stand;
			state.pos.y += on ? h : - h;
			state.inverted = on; ctx.world = on ? mirrorWorld : world;
			state.eyeHeight = ( on ? - 1 : 1 ) * Math.abs( state.eyeHeight );
			state.vel.y = 0; state.mode = 'air'; state.grounded = false; state.support = null; state.jumped = false;
			state.slide.active = false; state.leanOff.x = state.leanOff.z = 0;
			mem.airPeak = on ? - state.pos.y : state.pos.y;
			clearContact( state );
			return true;

		},
		/** Weightless or not (moveFloat.js). kick: a velocity added as it starts. False during a vault or inverted: ask again. */
		float: ( on, kick ) => setFloat( ctx, !! on, kick ),
		/** Puts the body down flat where it is (a shelf came down over it: levels/toppleWire.js). It rises when there is room and it wants to. */
		lieDown() {

			if ( state.mode === 'vault' || state.mode === 'ladder' ) return false;
			state.slide.active = false;
			ctx.setPosture( 'prone' );
			return true;

		},
		/** A velocity added from outside (a bounce ball, a bounce pad). Upward, it takes the body off the ground. */
		push( v ) {

			if ( state.mode === 'vault' || state.mode === 'ladder' ) return false;
			state.vel.x += v.x || 0; state.vel.z += v.z || 0;
			if ( state.mode === 'float' ) { state.vel.y += v.y || 0; return true; } // weightless, it only drifts
			if ( ! ( v.y > 0 ) ) return true;
			state.vel.y = Math.max( 0, state.vel.y ) + v.y;
			if ( state.inverted ) state.vel.y = - state.vel.y; // real coordinates here: up is away from the floor, toward the ceiling it stands on
			state.slide.active = false;
			if ( state.posture === 'prone' ) ctx.setPosture( 'crouch' );
			state.mode = 'air'; state.grounded = false; state.support = null; state.jumped = true;
			mem.airPeak = state.pos.y;
			return true;

		},
		teleport( pos, yaw = state.yaw ) {

			state.inverted = false; ctx.world = world; state.eyeHeight = Math.abs( state.eyeHeight );
			// Without a height, the top support. With one, the support at or just above it.
			const g = supportAt( world, pos.x, pos.z, Number.isFinite( pos.y ) ? pos.y + p.stepUp : Infinity );
			const y = Number.isFinite( pos.y ) ? pos.y : g.y;
			state.pos.x = pos.x; state.pos.z = pos.z;
			state.pos.y = y <= g.y + p.snapDown ? g.y : y;
			state.grounded = state.pos.y === g.y;
			state.support = state.grounded ? g.colliderId : null;
			state.headroom = Infinity; state.postureBlocked = null;
			state.mode = state.grounded ? 'ground' : 'air';
			mem.airPeak = state.pos.y;
			state.vel.x = state.vel.y = state.vel.z = 0;
			state.leanOff.x = state.leanOff.z = 0; state.lean = 0;
			state.yaw = state.bodyYaw = yaw; state.speed = 0;
			mem.front = mem.back = 0;
			state.slide.active = false; state.vault.active = false;
			state.ladder = null; state.jumped = false; mem.ladder = null;
			state.surface = g.surface;
			clearContact( state );
			if ( mem.float ) { state.mode = 'float'; state.grounded = false; state.support = null; } // still weightless

		},
	};
	mover.teleport( start?.pos ?? { x: 0, z: 0 }, start?.yaw ?? 0 );
	return mover;

}
