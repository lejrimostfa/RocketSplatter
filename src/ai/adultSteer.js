// One frame of walking toward a goal. The path comes from adultNav.js and is
// planned again when the goal moves. Each waypoint is steered to with
// botMove.planMove over the obstacles of adultNav (never vaultable, so the
// vault key stays up). Then a guard looks ahead, as far as he needs to stop,
// and turns him away from low ground, so he never steps into the ditch.
// A goal he makes no progress toward for stuckTime is reported as stuck.
// Event bus: none. warden.js calls step() once per think().

import { planMove } from './botMove.js';
import { firstBlocker, hdist } from './geom.js';

const rotate = ( d, a ) => ( { x: d.x * Math.cos( a ) + d.z * Math.sin( a ), z: - d.x * Math.sin( a ) + d.z * Math.cos( a ) } );
const TURNS = [ 0.4, - 0.4, 0.8, - 0.8, 1.2, - 1.2, 1.6, - 1.6, 2.0, - 2.0 ];

export function createSteer( { nav, P, rng } ) {

	const s = { path: [], k: 0, goal: null, planAt: - Infinity, skipAt: 0, best: Infinity, bestAt: 0,
		bot: { steerSide: 0, steerUntil: 0, vaultReadyAt: Infinity, legSlide: false, slideUsed: true } };

	const lowAhead = ( pos, d, look ) => {

		for ( let a = 0.15; a <= look + 1e-6; a += 0.15 ) if ( nav.isLow( pos.x + d.x * a, pos.z + d.z * a ) ) return true;
		return false;

	};

	function replan( self, goal, t ) {

		s.path = nav.path( self.pos, goal );
		s.k = 0;
		s.goal = { x: goal.x, z: goal.z };
		s.planAt = t;
		s.best = Infinity;
		s.bestAt = t;

	}

	/**
	 * @param {any} self MoverState
	 * @param {{x:number,z:number}|null} goal
	 * @param {'walk'|'jog'|'sprint'} pace
	 * @param {number} stick walk stick for 'walk'
	 * @returns {{ dir:{x:number,z:number}|null, scale:number, sprint:boolean, arrived:boolean, stuck:boolean, dist:number }}
	 */
	function step( self, goal, pace, stick, t ) {

		const out = { dir: null, scale: 0, sprint: false, arrived: false, stuck: false, dist: 0 };
		if ( ! goal ) {

			s.goal = null;
			return out;

		}

		const pos = self.pos;
		// A new goal resets the progress watch. A goal that moves (a chase) is
		// planned again at most every replanTime, its end point follows at once.
		const shift = s.goal ? hdist( goal, s.goal ) : Infinity;
		if ( shift > 3 || ( shift > 0.75 && t - s.planAt >= P.replanTime ) ) replan( self, goal, t );
		else if ( shift > 1e-6 ) s.path[ s.path.length - 1 ] = { x: goal.x, z: goal.z };

		const dist = hdist( pos, goal );
		out.dist = dist;
		if ( dist <= P.arriveRadius ) {

			out.arrived = true;
			s.best = dist; s.bestAt = t;
			return out;

		}

		// A waypoint is passed early only when the next one is in clear line, so
		// he never cuts the end of a wall at a gate.
		while ( s.k < s.path.length - 1 ) {

			const dk = hdist( pos, s.path[ s.k ] );
			if ( dk < P.arriveRadius * 0.7 || ( dk < P.waypointRadius && nav.clear( pos, s.path[ s.k + 1 ] ) ) ) s.k ++;
			else break;

		}

		if ( s.k < s.path.length - 1 && t >= s.skipAt ) {

			s.skipAt = t + 0.4;
			if ( nav.clear( pos, s.path[ s.k + 1 ] ) ) s.k ++;

		}

		// Progress is the length left along the path: a detour through a gate
		// first leads away from the goal, and that is no lack of progress.
		let left = hdist( pos, s.path[ s.k ] );
		for ( let i = s.k; i < s.path.length - 1; i ++ ) left += hdist( s.path[ i ], s.path[ i + 1 ] );
		if ( left < s.best - P.stuckGain ) { s.best = left; s.bestAt = t; }
		if ( t - s.bestAt > P.stuckTime ) { out.stuck = true; s.bestAt = t; s.best = left; }

		const wp = s.path[ s.k ];
		const sprintWanted = pace === 'sprint';
		const m = planMove( { s: s.bot, self, goal: wp, sprintWanted, colliders: nav.obstacles, params: P, t, rng } );
		let d = m.dir;
		if ( ! d ) return out;

		// The ditch guard: far enough to brake from the present speed. When the
		// body already drifts toward low ground, the wish is dropped: he brakes.
		const v = self.vel || { x: 0, z: 0 }, speed = Math.hypot( v.x, v.z );
		const stopD = speed * speed / ( 2 * P.brakeDecel );
		const look = 0.6 + stopD;
		const lowHere = nav.isLow( pos.x, pos.z );
		if ( ! lowHere && speed > 0.2 && lowAhead( pos, { x: v.x / speed, z: v.z / speed }, 0.3 + stopD ) ) return out;
		if ( ! lowHere && lowAhead( pos, d, look ) ) {

			let alt = null;
			for ( const a of TURNS ) {

				const c = rotate( d, a );
				if ( ! lowAhead( pos, c, look ) && ! firstBlocker( nav.obstacles, pos, c, 0.8, P.bodyRadius ) ) { alt = c; break; }

			}

			if ( ! alt ) return out;
			d = alt;

		}

		out.dir = d;
		out.sprint = m.sprint && sprintWanted;
		const near = Math.min( 1, hdist( pos, wp ) / 1.0 );
		out.scale = out.sprint ? 1 : ( pace === 'walk' ? stick : P.jogStick ) * Math.max( near, s.k < s.path.length - 1 ? 1 : 0 );
		return out;

	}

	return { step, state: s };

}
