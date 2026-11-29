// The brain of an adult villager of SPLAT! (the mayor). Each frame think()
// turns his MoverState and what reached his eyes and ears into a MoveInput
// and a list of events. He acts on what he perceives only: the frame holds
// the true child, every sound and every mark, and the senses decide what
// of it he gets. The game feeds the input to the same mover a human uses.
// He walks, jogs and sprints: crouch, prone, slide, vault and jump stay off.
//
// Modules: adultParams.js (every number), adultSenses.js (sight, hearing,
// marks), adultReact.js (what a stimulus does), adultModes.js (the moods),
// adultPlan.js (what a mood wants this frame),
// adultNav.js (where he may walk, paths, viewpoints), adultSteer.js (one
// frame of walking), adultLines.js (what he says).
// Event bus: none. The game calls think() and forwards the returned events.

import { ADULT_DEFAULTS } from './adultParams.js';
import { hashId, makeRng } from './botParams.js';
import { DEG, turnToward, yawPitchOf } from './aiming.js';
import { toBodyFrame } from './botMove.js';
import { createSenses } from './adultSenses.js';
import { createNav } from './adultNav.js';
import { createSteer } from './adultSteer.js';
import { createLines } from './adultLines.js';
import { createModes } from './adultModes.js';
import { planFrame } from './adultPlan.js';
import { createReact } from './adultReact.js';

export { ADULT_DEFAULTS };

// Lines that wait for the gap instead of being dropped.
const KEEP = new Set( [ 'caught', 'paint' ] );

/**
 * @param {{ id:string, world:any, route?:{x:number,z:number,wait?:number,face?:number}[],
 *   params?:object, rng?:()=>number, nav?:{nodes:{id:string,x:number,z:number,hide?:boolean,exit?:boolean}[],links:string[][]}|null }} o
 */
export function createAdult( { id, world, route, params = {}, rng, nav = null } ) {

	const P = { ...ADULT_DEFAULTS, ...( params || {} ) };
	const random = typeof rng === 'function' ? rng : makeRng( hashId( id ) );
	const stops = ( route || [] ).filter( ( r ) => r && Number.isFinite( r.x ) && Number.isFinite( r.z ) );
	const state = {
		mode: 'routine', since: 0, alert: 0, notice: 0, target: null,
		knows: { childSeen: false, lastSeen: null, heard: null, paint: false, paintPoint: null, prints: [], marks: 0 },
		routeIndex: 0, waitUntil: null, phase: 'go', phaseUntil: 0, then: null, trail: null, search: null,
		curious: null, prevMode: null, glance: null, hint: null, approach: null, scoldUntil: 0, graceUntil: - Infinity,
		followed: new Set(), yaw: 0, pitch: 0, lookBase: 0, sweepT0: 0, sweeping: false, init: false,
	};
	const events = [];
	const lines = createLines( { rng: random, P } );
	const navApi = createNav( { world, nav, P } );
	const k = {
		P, id, state, nav: navApi, route: stops, eyeH: P.eyeHeight, self: null,
		emit: ( type, data ) => events.push( { type, ...data } ),
		say: ( situation, t ) => { const e = lines.say( situation, t, KEEP.has( situation ) ); if ( e ) events.push( e ); },
	};
	const senses = createSenses( { id, world, P, rng: random } );
	const modes = createModes( k );
	const react = createReact( k, modes );
	const steer = createSteer( { nav: navApi, P, rng: random } );
	let lastT = 0;

	const input = ( body, sprint ) => ( {
		moveX: body.moveX, moveZ: body.moveZ, yaw: state.yaw, pitch: state.pitch, sprint,
		crouch: false, prone: false, lean: 0, slide: false, vault: false, jump: false, autoVault: false,
	} );

	function think( dt, self, frame ) {

		events.length = 0;
		const f = frame || {};
		dt = Math.min( 0.25, Math.max( 0, dt || 0 ) );
		const t = Number.isFinite( f.t ) ? f.t : lastT + dt;
		lastT = t;
		if ( ! self || ! self.pos ) return { input: input( { moveX: 0, moveZ: 0 }, false ), events: [] };
		if ( ! state.init ) {

			state.init = true;
			state.yaw = Number.isFinite( self.yaw ) ? self.yaw : 0;
			state.since = t;
			if ( ! stops.length ) stops.push( { x: self.pos.x, z: self.pos.z, wait: 5, face: state.yaw } );

		}

		const kept = lines.flush( t );
		if ( kept ) events.push( kept );
		k.self = self;
		k.eyeH = Number.isFinite( self.eyeHeight ) ? self.eyeHeight : P.eyeHeight;
		state.alert = Math.max( 0, state.alert - P.alertDecay * dt );
		const eye = { x: self.pos.x, y: self.pos.y + k.eyeH, z: self.pos.z };

		// Perceive, then react, then plan.
		const hunting = state.mode === 'chase' || state.mode === 'search';
		const child = f.child || null;
		const seen = senses.sight( state, eye, state.yaw, child, dt, hunting, t < state.graceUntil );
		react.sight( t, self, seen, child );
		if ( state.mode !== 'scold' ) {

			react.sounds( t, senses.hear( eye, f.sounds ) );
			react.evidence( t, senses.look( eye, state.yaw, f.evidence ) );

		}

		const plan = planFrame( k, modes, t, self, seen, child );
		const stick = Math.min( 1, P.walkStick + P.alertWalk * state.alert );
		const mv = steer.step( self, plan.goal, plan.pace, stick, t );
		if ( mv.stuck ) modes.stuck( t );

		// Where he looks: the walk when moving, else what the mode asks.
		const moving = mv.dir && mv.scale > 0.05;
		let want = null;
		if ( state.glance && t >= state.glance.until ) state.glance = null;
		if ( moving && state.glance && ! mv.sprint ) want = yawPitchOf( sub( state.glance.point, eye ) );
		else if ( moving ) want = { yaw: yawPitchOf( { x: mv.dir.x, y: 0, z: mv.dir.z } ).yaw, pitch: 0 };
		else if ( plan.look && plan.look.point ) want = yawPitchOf( sub( plan.look.point, eye ) );
		else if ( plan.look && Number.isFinite( plan.look.yaw ) ) want = { yaw: plan.look.yaw, pitch: 0 };
		else if ( state.glance ) want = yawPitchOf( sub( state.glance.point, eye ) );
		const sweep = ! moving && plan.look && plan.look.sweep;
		if ( sweep && ! state.sweeping ) { state.lookBase = state.yaw; state.sweepT0 = t; }
		state.sweeping = !! sweep;
		if ( sweep ) want = { yaw: state.lookBase + Math.sin( ( t - state.sweepT0 ) * P.lookSweepRate ) * P.lookSweepDeg * DEG, pitch: 0 };

		const maxStep = P.turnRateDeg * DEG * dt;
		if ( want ) {

			state.yaw = turnToward( state.yaw, want.yaw, maxStep );
			state.pitch = turnToward( state.pitch, Math.max( - 0.6, Math.min( 0.4, want.pitch ) ), maxStep );

		}

		const body = toBodyFrame( mv.dir, state.yaw, mv.scale );
		return { input: input( body, !! mv.sprint && body.moveZ > 0.5 ), events: events.slice() };

	}

	return { id, state, params: P, think };

}

function sub( a, b ) {

	return { x: a.x - b.x, y: ( Number.isFinite( a.y ) ? a.y : b.y ) - b.y, z: a.z - b.z };

}
