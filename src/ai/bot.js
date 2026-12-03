// A bot opponent. Each frame think() turns its own MoverState and a perception
// frame into a MoveInput and an optional wish to fire. The game feeds the
// input to the same mover a human uses and the fire wish to the same marker,
// which then emits shotFired on the bus. The bot itself never touches the bus.
//
// Modules: perception.js (line of sight, memory), botModes.js (state machine),
// cover.js (spots), botMove.js (steering, slide, vault), botFire.js (fire
// limits), aiming.js (turn cap, aim error, fallback ballistic solver).
// world.nav (waypoints.js), when the site has one, turns a goal behind a wall
// into the next waypoint on the way to it. Where the level has hidden routes
// (hiddenRoutes.js), a bot that sneaks takes them: botRoutes.js gives the keys.

import { BOT_DEFAULTS, hashId, makeRng } from './botParams.js';
import { DEG, aimError, fallbackSolveAim, turnToward, yawPitchOf } from './aiming.js';
import { updateMemory } from './perception.js';
import { planMove, toBodyFrame } from './botMove.js';
import { createModeMachine } from './botModes.js';
import { decideFire } from './botFire.js';
import { initialThreat } from './botTactics.js';
import { followLink } from './botRoutes.js';

const sub = ( a, b ) => ( { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z } );

/**
 * @param {{ id:string, team:string, world:any, params?:object, rng?:()=>number,
 *   solveAim?:(q:{origin:any,target:any,targetVel:any})=>({dir:any,flightTime:number}|null) }} o
 */
export function createBot( { id, team, world, params, rng, solveAim } ) {

	const P = { ...BOT_DEFAULTS, ...( params || {} ) };
	const random = typeof rng === 'function' ? rng : makeRng( hashId( id ) );
	const solve = typeof solveAim === 'function' ? solveAim
		: ( q ) => fallbackSolveAim( { ...q, speed: P.muzzleSpeed, gravity: P.gravity } );
	const memory = new Map();
	const state = {
		mode: 'advance', until: 0, spot: null, yaw: 0, pitch: 0, init: false,
		lastFireT: - Infinity, burstLeft: 0, onTarget: 0, targetId: null, pressure: 0,
		sight: false, emptyPeeks: 0, peekSide: 0, legSlide: false, slideUsed: false, vaultReadyAt: 0,
		steerSide: 0, steerUntil: 0, assumed: null, repickAt: 0, sneak: false, memory,
	};
	const modes = createModeMachine( { P, world, id, state, memory, random } );

	const neutral = () => ( {
		moveX: 0, moveZ: 0, yaw: state.yaw, pitch: state.pitch, sprint: false,
		crouch: false, prone: false, lean: 0, slide: false, vault: false,
	} );

	function think( dt, self, perception ) {

		const per = perception || {};
		const t = Number.isFinite( per.t ) ? per.t : 0;
		dt = Math.min( 0.25, Math.max( 0, dt || 0 ) );
		if ( ! self || ! self.pos || self.alive === false || per.selfAlive === false ) {

			state.mode = 'dead';
			state.init = false; // a respawned bot starts a fresh round
			state.sight = false;
			return { input: neutral(), fire: null, debug: { mode: 'dead' } };

		}

		if ( ! state.init ) {

			state.init = true;
			state.yaw = self.yaw || 0;
			state.pitch = self.pitch || 0;
			state.assumed = initialThreat( world, self );
			state.spot = null;
			state.lastFireT = - Infinity;
			memory.clear();
			modes.setMode( 'advance', t + 8 );

		}

		// Eye: the body already stepped aside (state.pos), the head leans a little further.
		const eyeH = self.eyeHeight || P.standEyeHeight;
		const lean = ( self.lean || 0 ) * P.leanEyeShift;
		const sy = Number.isFinite( self.yaw ) ? self.yaw : state.yaw;
		const eye = { x: self.pos.x + Math.cos( sy ) * lean, y: self.pos.y + eyeH, z: self.pos.z - Math.sin( sy ) * lean };

		// The eye sees a cone around where the bot looks (its commanded aim).
		const look = { yaw: state.yaw, pitch: state.pitch };
		const seen = updateMemory( memory, { world, selfId: id, eye, enemies: per.enemies, sounds: per.sounds, t, params: P, rng: random, look } );
		modes.k.target = seen.target;
		modes.k.known = seen.known;

		state.pressure = state.pressure * Math.exp( - dt / P.suppressDecay ) + ( per.nearMisses || 0 );
		if ( state.pressure >= P.suppressThreshold && state.mode !== 'suppressed' ) {

			modes.setMode( 'suppressed', t + P.suppressMin + ( P.suppressMax - P.suppressMin ) * random() );

		}

		modes.update( t, self );
		const { target, known } = modes.k;
		const m = state.mode;

		const aim = modes.goal( self );
		// A crawl begun is finished, goal or not: the nav is asked either way where it has hidden routes.
		const to = world.nav && ( aim || world.nav.hidden ) ? world.nav.route( self.pos, aim, id, state ) : aim;
		// On a hidden route: its own keys, the view along it.
		const link = to && to.act ? followLink( self, to ) : null;
		const move = link || planMove( {
			s: state, self, goal: to, sprintWanted: m === 'advance', colliders: world.colliders || [],
			params: P, t, rng: random, spotColliderId: state.spot ? state.spot.colliderId : null,
		} );

		// Aim at the target, else along the run, else at the threat.
		let desired;
		if ( link ) {

			desired = link;

		} else if ( target ) {

			const sol = solve( { origin: eye, target: target.aimPoint, targetVel: target.vel } );
			desired = yawPitchOf( sol && sol.dir ? sol.dir : sub( target.aimPoint, eye ) );

		} else if ( move.sprint && move.dir ) {

			desired = { yaw: yawPitchOf( { x: move.dir.x, y: 0, z: move.dir.z } ).yaw, pitch: 0 };

		} else {

			desired = yawPitchOf( sub( modes.threatPoint(), eye ) );

		}

		const maxStep = P.turnRateDeg * DEG * dt;
		state.yaw = turnToward( state.yaw, desired.yaw, maxStep );
		state.pitch = turnToward( state.pitch, desired.pitch, maxStep );

		const body = toBodyFrame( move.dir, state.yaw, move.scale );
		const input = {
			moveX: body.moveX, moveZ: body.moveZ, yaw: state.yaw, pitch: state.pitch,
			sprint: move.sprint && ! move.slide, crouch: ! link && ( m === 'hold' || m === 'suppressed' ), prone: !! link && link.prone,
			lean: m === 'peek' ? state.peekSide : 0, leanReach: P.leanStep, slide: move.slide, vault: move.vault,
		};

		const f = decideFire( { P, state, target, desired, input, self, eye, t, dt, allies: per.allies, id, rng: random } );
		// On the sight only once turned toward the target and at a walk at
		// most, as a player shoulders: not while still swinging round or jogging.
		const err = target ? aimError( state.yaw, state.pitch, desired.yaw, desired.pitch ) / DEG : Infinity, speed = self.speed || 0;
		state.sight = !! target && ! input.sprint && ! input.slide && ! input.vault && ( state.sight
			? err < P.sightKeepDeg && speed < P.sightKeepSpeed
			: err < P.sightStartDeg && speed < P.sightStartSpeed );
		const debug = {
			mode: state.mode, targetId: target ? target.id : null, visible: !! target,
			knownPos: known ? { ...known.pos } : null, spot: state.spot, sigmaDeg: f.sigma / DEG, why: f.why,
		};
		return { input, fire: f.fire, sight: state.sight, debug };

	}

	return { id, team, params: P, state, think };

}
