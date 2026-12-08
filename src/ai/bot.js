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
// A temperament (temperament.js) makes it bold, steady, cautious or a coward.
// It falls back, dodges and hides under a car (botEvade.js, botEscapes.js,
// hideUnder.js) from what its perception says: near misses (passDir, the
// last ball's flight), hits, its paint (ammo).

import { BOT_DEFAULTS, hashId, makeRng } from './botParams.js';
import { DEG, aimError, fallbackSolveAim, turnToward, yawPitchOf } from './aiming.js';
import { updateMemory } from './perception.js';
import { planMove, toBodyFrame } from './botMove.js';
import { createModeMachine } from './botModes.js';
import { decideFire } from './botFire.js';
import { initialThreat } from './botTactics.js';
import { followLink } from './botRoutes.js';
import { applyTemperament } from './temperament.js';
import { chooseDodge, dodgeMove, fleeReason } from './botEvade.js';
import { stepHide } from './hideUnder.js';

const hdist = ( a, b ) => Math.hypot( a.x - b.x, a.z - b.z );
const sub = ( a, b ) => ( { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z } );

/**
 * @param {{ id:string, team:string, world:any, params?:object, rng?:()=>number, temperament?:string,
 *   solveAim?:(q:{origin:any,target:any,targetVel:any})=>({dir:any,flightTime:number}|null) }} o
 */
export function createBot( { id, team, world, params, rng, solveAim, temperament } ) {

	const P = applyTemperament( { ...BOT_DEFAULTS, ...( params || {} ) }, temperament );
	const random = typeof rng === 'function' ? rng : makeRng( hashId( id ) );
	const solve = typeof solveAim === 'function' ? solveAim
		: ( q ) => fallbackSolveAim( { ...q, speed: P.muzzleSpeed, gravity: P.gravity } );
	const memory = new Map();
	const state = {
		mode: 'advance', until: 0, spot: null, yaw: 0, pitch: 0, init: false,
		lastFireT: - Infinity, burstLeft: 0, onTarget: 0, targetId: null, pressure: 0,
		sight: false, emptyPeeks: 0, peekSide: 0, legSlide: false, slideUsed: false, vaultReadyAt: 0,
		steerSide: 0, steerUntil: 0, assumed: null, repickAt: 0, sneak: false, memory,
		fleeReadyAt: 0, fleeWhy: '', dodgeReadyAt: 0, dodge: null, hide: null, ambushing: false,
	};
	const ESCAPING = new Set( [ 'flee', 'hide', 'dodge' ] );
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
			state.fleeReadyAt = 0; state.dodgeReadyAt = 0; state.hide = null; state.dodge = null;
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

		// Ways out: fall back when outnumbered, hit or short of paint; dodge a ball that passed close.
		if ( state.mode !== 'flee' && state.mode !== 'hide' && t >= state.fleeReadyAt ) {

			const why = fleeReason( { P, memory, allies: per.allies, self, t, hit: ( per.hits || 0 ) > 0, ammo: per.ammo, rng: random } );
			if ( why ) modes.flee( t, self, why );

		}

		if ( ( per.nearMisses || 0 ) > 0 && state.mode !== 'dodge' && state.mode !== 'hide' && t >= state.dodgeReadyAt ) {

			const d = chooseDodge( { P, self, threat: modes.threat(), passDir: per.passDir, colliders: world.colliders, rng: random, t } );
			if ( d ) modes.dodge( t, d );

		}

		state.pressure = state.pressure * Math.exp( - dt / P.suppressDecay ) + ( per.nearMisses || 0 );
		if ( state.pressure >= P.suppressThreshold && state.mode !== 'suppressed' && ! ESCAPING.has( state.mode ) ) {

			modes.setMode( 'suppressed', t + P.suppressMin + ( P.suppressMax - P.suppressMin ) * random() );

		}

		modes.update( t, self );
		const { target, known } = modes.k;
		const m = state.mode;

		// Under a car: walk to its side, crawl in, lie, crawl out (hideUnder.js).
		let hide = null;
		if ( m === 'hide' ) {

			const enemyNear = !! known && hdist( known.pos, self.pos ) < P.hideLeaveNear;
			hide = stepHide( { h: state.hide, self, t, P, enemyNear, rng: random } );
			if ( hide.done ) { modes.endHide( t ); hide = null; }

		}

		const aim = hide ? hide.walk || null : modes.goal( self );
		// A crawl begun is finished, goal or not: the nav is asked either way where it has hidden routes.
		const routed = ! hide || hide.walk;
		const to = routed && world.nav && ( aim || world.nav.hidden ) ? world.nav.route( self.pos, aim, id, state ) : aim;
		// On a hidden route, or crawling under a car: its own keys, the view along it.
		const link = hide && hide.link ? followLink( self, hide.link ) : to && to.act ? followLink( self, to ) : null;
		const dodge = state.mode === 'dodge' ? dodgeMove( state.dodge ) : null;
		const move = link || dodge || planMove( {
			s: state, self, goal: to, sprintWanted: m === 'advance' || m === 'flee' || m === 'hide', colliders: world.colliders || [],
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
		const flat = ( !! link && link.prone ) || !! ( hide && hide.lie ) || !! ( dodge && dodge.prone );
		const input = {
			moveX: body.moveX, moveZ: body.moveZ, yaw: state.yaw, pitch: state.pitch,
			sprint: move.sprint && ! move.slide, crouch: ! link && ! flat && ( m === 'hold' || m === 'suppressed' ), prone: flat,
			lean: m === 'peek' ? state.peekSide : 0, leanReach: P.leanStep, slide: move.slide, vault: move.vault,
		};

		const f = decideFire( { P, state, target, desired, input, self, eye, t, dt, allies: per.allies, id, rng: random } );
		// On the sight only once turned toward the target and at a walk at
		// most, as a player shoulders: not while still swinging round or jogging.
		// In an ambush it is up before the enemy shows, on where it is expected.
		const err = aimError( state.yaw, state.pitch, desired.yaw, desired.pitch ) / DEG, speed = self.speed || 0;
		state.sight = ( !! target || ( state.ambushing && ! link ) ) && ! input.sprint && ! input.slide && ! input.vault && ( state.sight
			? err < P.sightKeepDeg && speed < P.sightKeepSpeed
			: err < P.sightStartDeg && speed < P.sightStartSpeed );
		// A reload in cover, nobody in sight, before the hopper runs dry.
		const a = per.ammo;
		const reload = !! a && ! target && ! a.reloading && a.spare > 0 && a.hopper < a.capacity * P.reloadAt && ( m === 'hold' || ( m === 'hide' && !! hide && !! hide.lie ) );
		const debug = {
			mode: state.mode, targetId: target ? target.id : null, visible: !! target,
			knownPos: known ? { ...known.pos } : null, spot: state.spot, sigmaDeg: f.sigma / DEG, why: f.why,
			temperament: temperament || 'steady', fleeWhy: state.fleeWhy, dodge: state.dodge ? state.dodge.kind : null,
			hide: state.hide ? state.hide.phase : null, ambush: state.ambushing,
		};
		return { input, fire: f.fire, sight: state.sight, reload, debug };

	}

	return { id, team, temperament: temperament || 'steady', params: P, state, think };

}
