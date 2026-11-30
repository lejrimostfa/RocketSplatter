// Break or bounce model for a paintball hitting a surface. A tunable
// logistic, not a fracture simulation. Pure function: ballistics.js calls it
// and puts the result in the paintballImpact event. No bus traffic here.

import { surfaceOf } from '../core/surfaces.js';

export const IMPACT_DEFAULTS = {
	bounceWeakening: 0.25, // each earlier bounce lowers the break speed by this share
	tangentKeep: 0.7, // share of the tangential speed a bouncing ball keeps
	spreadScale: 1, // multiplies the surface breakSpread (logistic scale, m/s)
};

/**
 * @param {{ velocity: import('./contracts.js').V3, normal: import('./contracts.js').V3,
 *   surface: string|object, bounces?: number, rng?: () => number, params?: object }} input
 *   normal: unit, facing against the travel. surface: a SURFACES key or entry.
 * @returns {{ outcome: 'break'|'bounce', probability: number, speed: number,
 *   normalSpeed: number, angle: number, bounceVelocity: import('./contracts.js').V3 }}
 */
export function resolveImpact( { velocity: v, normal: n, surface, bounces = 0, rng = Math.random, params } ) {

	const p = params ? { ...IMPACT_DEFAULTS, ...params } : IMPACT_DEFAULTS;
	const s = typeof surface === 'string' || surface == null ? surfaceOf( surface ) : surface;

	const speed = Math.hypot( v.x, v.y, v.z );
	const vn = v.x * n.x + v.y * n.y + v.z * n.z; // negative when moving into the surface
	const normalSpeed = Math.abs( vn );
	const angle = speed > 0 ? Math.asin( Math.min( 1, normalSpeed / speed ) ) : 0;

	// A weakened shell breaks at a lower normal speed.
	const threshold = s.breakSpeed * Math.pow( 1 - p.bounceWeakening, bounces );
	const width = Math.max( 1e-6, s.breakSpread * p.spreadScale );
	const probability = 1 / ( 1 + Math.exp( - ( normalSpeed - threshold ) / width ) );
	const outcome = rng() < probability ? 'break' : 'bounce';

	// Reflect: restitution on the normal part, tangentKeep on the rest.
	const tx = v.x - vn * n.x, ty = v.y - vn * n.y, tz = v.z - vn * n.z;
	// A surface may keep its own share of the tangential speed: water keeps none, the ball sinks.
	const e = s.restitution, k = s.tangentKeep ?? p.tangentKeep;
	const bounceVelocity = {
		x: tx * k - vn * n.x * e,
		y: ty * k - vn * n.y * e,
		z: tz * k - vn * n.z * e,
	};

	return { outcome, probability, speed, normalSpeed, angle, bounceVelocity };

}
