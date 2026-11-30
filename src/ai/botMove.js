// Movement of a bot toward a goal: steering around colliders, the sprint,
// the slide press when arriving fast near cover, the vault press when a
// vaultable collider is straight ahead, and the conversion of a world
// direction into the body frame of a MoveInput. A goal flagged `waypoint`
// (ai/waypoints.js) is passed through at speed: no slow down, no slide.
// A collider with `botVault: false` is never vaulted. No bus.

import { firstBlocker, hdist } from './geom.js';

/** World ground direction to MoveInput axes for a given yaw. */
export function toBodyFrame( dir, yaw, scale = 1 ) {

	if ( ! dir ) return { moveX: 0, moveZ: 0 };
	const fx = - Math.sin( yaw ), fz = - Math.cos( yaw );
	const rx = Math.cos( yaw ), rz = - Math.sin( yaw );
	return { moveX: ( dir.x * rx + dir.z * rz ) * scale, moveZ: ( dir.x * fx + dir.z * fz ) * scale };

}

const rotate = ( d, a ) => ( { x: d.x * Math.cos( a ) + d.z * Math.sin( a ), z: - d.x * Math.sin( a ) + d.z * Math.cos( a ) } );

const ANGLES = [ 0.35, 0.7, 1.05, 1.4, 1.75, 2.1, 2.6 ];
// Ceilings and decks over the head, and steps under the feet, do not block (geom.js firstBlocker).
const HEIGHTS = { stepUp: 0.3, head: 1.9 };
const vaults = ( c ) => c.vaultable && c.botVault !== false;

/**
 * Turn that frees the path. The first side turns away from the blocker
 * centre, the short way round. The side then sticks for a second, so the bot
 * follows a wall to its end instead of dithering.
 */
function steerAround( colliders, pos, d, look, pad, s, o, blocker ) {

	const skip = ( k ) => vaults( k ) && o.sprintWanted && k.id !== o.spotColliderId;
	const tryside = ( side ) => {

		for ( const a of ANGLES ) {

			const cand = rotate( d, a * side );
			if ( ! firstBlocker( colliders, pos, cand, look, pad, skip, HEIGHTS ) ) return { a, side, cand };

		}

		return null;

	};

	let side = s.steerSide;
	if ( ! side ) {

		const vx = blocker.center.x - pos.x, vz = blocker.center.z - pos.z;
		const p = rotate( d, 0.35 ), m = rotate( d, - 0.35 );
		const dp = p.x * vx + p.z * vz, dm = m.x * vx + m.z * vz;
		side = Math.abs( dp - dm ) < 1e-6 ? ( o.rng() < 0.5 ? 1 : - 1 ) : ( dp < dm ? 1 : - 1 );

	}

	const best = tryside( side ) || tryside( - side );

	if ( ! best ) return null;
	if ( best.side !== s.steerSide ) s.steerUntil = o.t + 1;
	s.steerSide = best.side;
	return best.cand;

}

/**
 * Plans one frame of movement.
 * @param {{ s:any, self:any, goal:any, sprintWanted:boolean, colliders:any[],
 *   params:any, t:number, rng:()=>number, spotColliderId?:string|null }} o
 *   goal.waypoint: a node on the way, not the end of it
 * @returns {{ dir:{x:number,z:number}|null, dist:number, scale:number,
 *   sprint:boolean, slide:boolean, vault:boolean }}
 */
export function planMove( o ) {

	const { s, self, goal, params: P, colliders } = o;
	const out = { dir: null, dist: 0, scale: 0, sprint: false, slide: false, vault: false };
	if ( ! goal ) return out;
	const pos = self.pos;
	const dist = hdist( pos, goal );
	out.dist = dist;
	if ( dist < P.arriveRadius * 0.8 ) return out;

	let d = { x: ( goal.x - pos.x ) / dist, z: ( goal.z - pos.z ) / dist };
	const look = Math.min( dist, 1.6 );
	const pad = P.bodyRadius;
	const via = !! goal.waypoint;
	const sprint = o.sprintWanted && ( dist > P.sprintDistance || via );
	const speed = self.speed || 0;
	const block = firstBlocker( colliders, pos, d, look, pad, null, HEIGHTS );

	if ( block ) {

		const c = block.collider;
		const canVault = vaults( c ) && sprint && c.id !== o.spotColliderId;
		if ( canVault ) {

			if ( speed >= P.vaultMinSpeed && block.along <= P.vaultLookAhead + pad && o.t >= s.vaultReadyAt ) {

				out.vault = true;
				s.vaultReadyAt = o.t + 1.2;

			}

		} else {

			const alt = steerAround( colliders, pos, d, Math.min( dist, 1.0 ), pad, s, o, c );
			if ( alt ) d = alt;

		}

	} else if ( o.t >= s.steerUntil ) {

		s.steerSide = 0;

	}

	out.dir = d;
	out.sprint = sprint;
	out.scale = sprint || via ? 1 : Math.min( 1, dist / 1.0 );

	const grounded = ! self.mode || self.mode === 'ground';
	if ( sprint && ! via && s.legSlide && ! s.slideUsed && grounded && speed >= P.slideMinSpeed &&
		dist <= P.slideDistance && dist > 0.9 ) {

		out.slide = true;
		s.slideUsed = true;

	}

	return out;

}
