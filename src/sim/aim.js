// Aim solver on the real drag model. It leads a moving target and finds the
// launch pitch by a shooting method: simulate, read the vertical miss at the
// target's range, bisect the pitch, then correct the yaw for wind drift and
// iterate the flight time. Bots and the calibration HUD call it.
// Pure function, no bus traffic.

import { PAINTBALL_DEFAULTS, integrateStep } from './flight.js';

const P = { x: 0, y: 0, z: 0 };
const V = { x: 0, y: 0, z: 0 };
const X = { x: 0, y: 0, z: 0, t: 0 };

const MAX_PITCH = 1.2; // rad, highest launch tried
const PITCH_STEP = 0.05; // rad, scan step used to bracket the low arc

// Fly until the ball crosses the vertical plane at horizontal distance
// `reach` along (hx, hz). Leaves the crossing in X. False if it never gets there.
function cross( params, o, dir, hx, hz, reach ) {

	const sp = params.muzzleSpeed, dt = params.substep;
	P.x = o.x; P.y = o.y; P.z = o.z;
	V.x = dir.x * sp; V.y = dir.y * sp; V.z = dir.z * sp;
	let t = 0, s0 = 0, x0 = o.x, y0 = o.y, z0 = o.z;
	while ( t < params.maxLife ) {

		integrateStep( P, V, params, dt );
		t += dt;
		const s = ( P.x - o.x ) * hx + ( P.z - o.z ) * hz;
		if ( s >= reach ) {

			const u = ( reach - s0 ) / ( s - s0 );
			X.x = x0 + ( P.x - x0 ) * u; X.y = y0 + ( P.y - y0 ) * u; X.z = z0 + ( P.z - z0 ) * u;
			X.t = t - dt + dt * u;
			return true;

		}

		if ( V.x * hx + V.z * hz <= 0 || P.y < o.y - 1000 ) return false;
		s0 = s; x0 = P.x; y0 = P.y; z0 = P.z;

	}

	return false;

}

function setDir( out, pitch, yaw, hx, hz ) {

	const c = Math.cos( yaw ), s = Math.sin( yaw ), cp = Math.cos( pitch );
	out.x = ( hx * c - hz * s ) * cp;
	out.y = Math.sin( pitch );
	out.z = ( hx * s + hz * c ) * cp;
	return out;

}

/**
 * @param {{ origin: import('./contracts.js').V3, target: import('./contracts.js').V3,
 *   targetVel?: import('./contracts.js').V3, params?: typeof PAINTBALL_DEFAULTS, iterations?: number }} opts
 * @returns {{ dir: import('./contracts.js').V3, flightTime: number } | null} null when out of range
 */
export function solveAim( { origin, target, targetVel, params = PAINTBALL_DEFAULTS, iterations = 10 } ) {

	const tv = targetVel ?? { x: 0, y: 0, z: 0 };
	const dir = { x: 0, y: 0, z: - 1 };
	let T = Math.hypot( target.x - origin.x, target.y - origin.y, target.z - origin.z ) / params.muzzleSpeed;
	let yaw = 0;

	for ( let it = 0; it < iterations; it ++ ) {

		const ax = target.x + tv.x * T, ay = target.y + tv.y * T, az = target.z + tv.z * T;
		let hx = ax - origin.x, hz = az - origin.z;
		const reach = Math.hypot( hx, hz );
		if ( reach < 1e-3 ) {

			// Straight up or down: no range to solve.
			const dy = ay - origin.y;
			dir.x = 0; dir.y = Math.sign( dy ) || 1; dir.z = 0;
			return { dir, flightTime: Math.abs( dy ) / params.muzzleSpeed };

		}

		hx /= reach; hz /= reach;
		const miss = ( pitch ) => ( cross( params, origin, setDir( dir, pitch, yaw, hx, hz ), hx, hz, reach ) ? X.y - ay : - Infinity );

		// Bracket the low arc: lo misses low, hi is the first pitch that does not.
		const p0 = Math.atan2( ay - origin.y, reach );
		let lo = p0 - 0.02;
		while ( miss( lo ) >= 0 ) {

			lo -= 0.1;
			if ( lo < - MAX_PITCH ) return null;

		}

		let hi = Math.max( lo + 1e-3, p0 );
		while ( miss( hi ) < 0 ) {

			lo = hi; hi += PITCH_STEP;
			if ( hi > MAX_PITCH ) return null;

		}

		for ( let k = 0; k < 40 && hi - lo > 1e-9; k ++ ) {

			const mid = ( lo + hi ) / 2;
			if ( miss( mid ) < 0 ) lo = mid; else hi = mid;

		}

		const pitch = ( lo + hi ) / 2;
		if ( ! cross( params, origin, setDir( dir, pitch, yaw, hx, hz ), hx, hz, reach ) ) return null;

		// Sideways drift (wind): turn the launch against it.
		const lateral = ( X.x - ax ) * - hz + ( X.z - az ) * hx;
		yaw -= lateral / reach;
		const done = Math.abs( X.t - T ) < 1e-5 && Math.abs( lateral ) < 1e-3;
		T = X.t;
		if ( done ) break;

	}

	return { dir: { x: dir.x, y: dir.y, z: dir.z }, flightTime: T };

}
