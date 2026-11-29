// A villager as a stealth game sentry: a predictable automaton, five states,
// no memory, no guessing. Modelled on the guards of SpyKid (SpyArena,
// docs/GARDES.md) and Metal Gear Solid.
//
//   patrol      walks his fixed round (stops, waits, facings).
//   suspicious  "?": the gauge passed suspectAt, or he heard a noise. He
//               stops, turns to the point and stands for ponderTime. The
//               gauge full: alert. A noise, or a gauge still up: check.
//               Otherwise he shrugs and goes back to his round.
//   check       walks to the exact point, looks left, right and ahead
//               (lookEach seconds each), then goes back to his round.
//   alert       "!": the gauge is full. He jogs after the child, slower than
//               a child's sprint, and catches within catchRange. Out of sight
//               for loseTime: search.
//   search      walks to the last point he saw the child, looks round in the
//               same fixed sweep for searchTime, then back to his round.
//   (scold      a caught child: he stands over it, then goes back.)
// He sees with a cone (sightRange, fovDeg), shorter for a crouched or
// prone child, and never through a hedge. Seen, the gauge fills faster when
// close and central, and drains when not. He hears shots, impacts and steps
// at their loudness (prank.js), a wall halves it. He sees paint on his car.
// He knows nothing else: no footprint trails, no random search spots.
// think( dt, self, frame ) -> { input, events }: input for the mover, events for splat.js.
// Event bus: none. splat.js forwards the events (sawChild, lostChild,
// gaveUp, caught, heard, sawEvidence, modeChanged, said).

import { ADULT_DEFAULTS } from './adultParams.js';
import { hashId, makeRng } from './botParams.js';
import { DEG, turnToward, yawPitchOf } from './aiming.js';
import { toBodyFrame } from './botMove.js';
import { createSenses } from './adultSenses.js';
import { createNav } from './adultNav.js';
import { createSteer } from './adultSteer.js';
import { createLines } from './adultLines.js';
import { hdist } from './geom.js';

export const WARDEN_DEFAULTS = Object.freeze( {
	...ADULT_DEFAULTS,
	sightRange: 8, fovDeg: 74, crouchSightMul: 0.65, proneSightMul: 0.4, hedgeSeeRange: 1.0, allRoundRange: 0.8,
	paintSeeRange: 8,
	suspectAt: 0.25, calmAt: 0.08, // gauge: "?" from, back to the round under
	gaugeNear: 0.35, gaugePerM: 0.18, // s to fill = gaugeNear + gaugePerM * metres (SpyKid)
	gaugeDecay: 0.35, // per second out of view
	periphFull: 0.45, periphEdge: 0.35, // full gain within this share of the half cone, this gain at its edge
	searchGain: 2, // gauge gain while searching
	ponderTime: 2, lookEach: 1, lookDeg: 60, loseTime: 1.5, searchTime: 8, scoldTime: 3, afterCatchGrace: 3,
	walkStick: 0.3, checkStick: 0.36, jogStick: 0.6,
	// Clearance from walls. At a walk, 0.35 made the gate too tight for the planner: he slid into its corner.
	bodyRadius: 0.3,
} );

const pt = ( p ) => ( { x: p.x, y: Number.isFinite( p.y ) ? p.y : 0, z: p.z } );

export function createWarden( { id, world, route, params = {}, rng, nav = null } ) {

	const P = { ...WARDEN_DEFAULTS, ...( params || {} ) };
	const random = typeof rng === 'function' ? rng : makeRng( hashId( id ) );
	const stops = ( route || [] ).filter( ( r ) => r && Number.isFinite( r.x ) && Number.isFinite( r.z ) );
	const state = { mode: 'patrol', since: 0, notice: 0, alert: 0, routeIndex: 0, waitUntil: null, point: null, heard: false,
		lastSeen: null, unseenSince: 0, look: null, lookBase: 0, yaw: 0, pitch: 0, graceUntil: - Infinity, init: false, childSeen: false };
	const events = [], halfFov = P.fovDeg * DEG / 2;
	const emit = ( type, data = {} ) => events.push( { type, ...data } );
	const lines = createLines( { rng: random, P } );
	const say = ( s, t ) => { const e = lines.say( s, t ); if ( e ) events.push( e ); };
	const navApi = createNav( { world, nav, P } );
	const senses = createSenses( { id, world, P, rng: random } );
	const steer = createSteer( { nav: navApi, P, rng: random } );
	let lastT = 0;

	function setMode( mode, t ) {

		if ( state.mode === mode ) return;
		emit( 'modeChanged', { mode, from: state.mode } );
		state.mode = mode; state.since = t; state.look = null;

	}

	const suspect = ( point, t, heard ) => { state.point = pt( point ); state.heard = heard; setMode( 'suspicious', t ); };
	const back = ( t ) => { state.notice = Math.min( state.notice, P.calmAt ); state.waitUntil = null; setMode( 'patrol', t ); };

	/** The gauge: fills in view (SpyKid gain), drains out of it. Returns the view or null. */
	function gauge( eye, child, dt, t ) {

		const view = t < state.graceUntil ? null : senses.inView( eye, state.yaw, child );
		if ( ! view ) { state.notice = Math.max( 0, state.notice - P.gaugeDecay * dt ); return null; }
		const edge = view.dh <= P.allRoundRange ? 0 : Math.max( 0, view.ang / halfFov - P.periphFull ) / ( 1 - P.periphFull );
		const periph = 1 - ( 1 - P.periphEdge ) * Math.min( 1, edge );
		const gain = periph / ( P.gaugeNear + P.gaugePerM * view.d ) * ( state.mode === 'search' || state.mode === 'alert' ? P.searchGain : 1 );
		state.notice = Math.min( 1, state.notice + gain * dt );
		return view;

	}

	/** Look round in place: left, right, ahead, lookEach each, for `total` seconds. Returns true when done. */
	function lookRound( t, total ) {

		if ( ! state.look ) { state.look = { t0: t, want: state.yaw }; state.lookBase = state.yaw; }
		const yaws = [ P.lookDeg * DEG, - P.lookDeg * DEG, 0 ], k = Math.floor( ( t - state.look.t0 ) / P.lookEach );
		state.look.want = state.lookBase + yaws[ k % yaws.length ];
		return t - state.look.t0 >= total;

	}

	function think( dt, self, frame ) {

		events.length = 0;
		const f = frame || {};
		dt = Math.min( 0.25, Math.max( 0, dt || 0 ) );
		const t = Number.isFinite( f.t ) ? f.t : lastT + dt;
		lastT = t;
		if ( ! self || ! self.pos ) return { input: idle(), events: [] };
		if ( ! state.init ) { state.init = true; state.yaw = Number.isFinite( self.yaw ) ? self.yaw : 0; state.since = t; if ( ! stops.length ) stops.push( { x: self.pos.x, z: self.pos.z, wait: 5, face: state.yaw } ); }
		const kept = lines.flush( t );
		if ( kept ) events.push( kept );
		const eyeH = Number.isFinite( self.eyeHeight ) ? self.eyeHeight : P.eyeHeight;
		const eye = { x: self.pos.x, y: self.pos.y + eyeH, z: self.pos.z };
		const child = f.child || null, m = state.mode;

		// Perceive.
		const view = m === 'scold' ? null : gauge( eye, child, dt, t );
		const seen = !! view && state.notice >= 1;
		if ( seen ) { state.lastSeen = pt( child.pos ); state.unseenSince = t; if ( ! state.childSeen ) emit( 'sawChild', { point: pt( child.pos ) } ); }
		else if ( state.childSeen ) emit( 'lostChild', {} );
		state.childSeen = seen;
		const heard = m === 'scold' || m === 'alert' ? [] : senses.hear( eye, f.sounds );
		for ( const h of heard ) emit( 'heard', { kind: h.kind, point: pt( h.point ) } );
		const loudest = heard.reduce( ( a, h ) => ( ! a || h.margin > a.margin ? h : a ), null );
		const paint = m === 'patrol' || m === 'suspicious' ? senses.look( eye, state.yaw, ( f.evidence || [] ).filter( ( e ) => e.kind === 'paint' && P.carIds.includes( e.colliderId ) ) ) : [];
		for ( const e of paint ) emit( 'sawEvidence', { kind: e.kind, id: e.id, point: pt( e.point ), onCar: true } );

		// Transitions, in order of urgency.
		if ( seen && m !== 'alert' && m !== 'scold' ) { setMode( 'alert', t ); state.alert = 1; say( 'saw', t ); }
		else if ( m === 'alert' && ! seen && t - state.unseenSince >= P.loseTime ) { setMode( 'search', t ); state.point = state.lastSeen; say( 'lost', t ); }
		else if ( ( m === 'patrol' || m === 'check' ) && paint.length ) { suspect( paint[ 0 ].point, t, true ); say( 'paint', t ); }
		else if ( ( m === 'patrol' || m === 'check' || m === 'search' ) && loudest ) { suspect( loudest.point, t, true ); say( 'heard', t ); }
		else if ( m === 'patrol' && view && state.notice >= P.suspectAt ) suspect( child.pos, t, false );

		// Act.
		let goal = null, pace = 'walk', stick = P.walkStick, want = null;
		const s = state;
		if ( s.mode === 'patrol' ) {

			const r = stops[ s.routeIndex ];
			if ( s.waitUntil == null && hdist( self.pos, r ) > P.arriveRadius ) goal = r;
			else {

				if ( s.waitUntil == null ) s.waitUntil = t + ( r.wait || 0 );
				if ( Number.isFinite( r.face ) ) want = r.face;
				if ( t >= s.waitUntil ) { s.routeIndex = ( s.routeIndex + 1 ) % stops.length; s.waitUntil = null; }

			}

		} else if ( s.mode === 'suspicious' ) {

			if ( view ) s.point = pt( child.pos );
			want = yawPitchOf( { x: s.point.x - eye.x, y: 0, z: s.point.z - eye.z } ).yaw;
			if ( t - s.since >= P.ponderTime ) {

				if ( s.heard || s.notice >= P.suspectAt ) setMode( 'check', t ); else { say( 'gaveUp', t ); back( t ); }

			}

		} else if ( s.mode === 'check' || s.mode === 'search' ) {

			const arrived = hdist( self.pos, s.point ) <= P.arriveRadius + 0.3;
			if ( ! arrived && ! s.look ) { goal = s.point; stick = s.mode === 'search' ? P.checkStick : P.walkStick; }
			else {

				// The search clock starts on arrival, as in SpyKid.
				const done = lookRound( t, s.mode === 'search' ? P.searchTime : 3 * P.lookEach );
				want = s.look.want;
				if ( done ) { emit( 'gaveUp', {} ); say( 'gaveUp', t ); back( t ); }

			}

		} else if ( s.mode === 'alert' ) {

			goal = s.lastSeen; pace = 'jog';
			if ( seen && hdist( self.pos, child.pos ) <= P.catchRange && Math.abs( child.pos.y - self.pos.y ) <= P.catchHeight ) {

				emit( 'caught', { childId: child.id ?? null } );
				say( 'caught', t );
				s.notice = 0; s.graceUntil = t + P.scoldTime + P.afterCatchGrace;
				setMode( 'scold', t );

			}

		} else if ( s.mode === 'scold' && t - s.since >= P.scoldTime ) back( t );

		const mv = steer.step( self, goal, pace, stick, t );
		if ( mv.stuck && ( s.mode === 'check' || s.mode === 'search' ) ) s.point = pt( self.pos ); // cannot reach it: looks from here
		else if ( mv.stuck && s.mode === 'patrol' ) { s.routeIndex = ( s.routeIndex + 1 ) % stops.length; s.waitUntil = null; }
		const moving = mv.dir && mv.scale > 0.05;
		if ( moving ) want = yawPitchOf( { x: mv.dir.x, y: 0, z: mv.dir.z } ).yaw;
		if ( Number.isFinite( want ) ) s.yaw = turnToward( s.yaw, want, P.turnRateDeg * DEG * dt );
		s.pitch = 0;
		const body = toBodyFrame( mv.dir, s.yaw, mv.scale );
		return { input: { ...idle(), moveX: body.moveX, moveZ: body.moveZ }, events: events.slice() };

	}

	const idle = () => ( { moveX: 0, moveZ: 0, yaw: state.yaw, pitch: state.pitch, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false, jump: false, autoVault: false } );
	const reset = () => { Object.assign( state, { mode: 'patrol', notice: 0, alert: 0, routeIndex: 0, waitUntil: null, point: null, lastSeen: null, look: null, graceUntil: - Infinity, init: false, childSeen: false } ); };

	return { id, state, params: P, think, reset };

}
