// Flight model of a paintball: quadratic drag relative to the wind plus
// gravity, integrated with RK2 (midpoint). Pure functions, no bus traffic.
// ballistics.js steps live balls with it, aim.js and calibration plots
// simulate whole trajectories.

export const PAINTBALL_DEFAULTS = {
	diameter: 0.01727, // m, .68 calibre
	mass: 0.0032, // kg
	cd: 0.47, // drag coefficient of a sphere
	airDensity: 1.204, // kg/m3 at 20 C
	gravity: 9.81, // m/s2
	muzzleSpeed: 85.3, // m/s, 280 fps
	speedSigma: 1.2, // m/s, shot to shot
	dispersionSigma: 0.0035, // rad, per axis
	wind: { x: 0, y: 0, z: 0 }, // m/s
	maxLife: 8, // s, long enough for a vertical shot to come back down (7.6 s)
	maxBounces: 2,
	substep: 1 / 240, // s
	nearMissRadius: 2.0, // m
	maxProjectiles: 128,
};

/** Drag factor k (1/m): drag acceleration is k |v| v. */
export function dragK( params ) {

	const r = params.diameter / 2;
	return 0.5 * params.airDensity * params.cd * Math.PI * r * r / params.mass;

}

/**
 * Acceleration of a ball moving at `vel`. Writes and returns `out`.
 * @param {import('./contracts.js').V3} vel
 * @param {typeof PAINTBALL_DEFAULTS} params
 * @param {import('./contracts.js').V3} [out]
 */
export function dragAccel( vel, params, out = { x: 0, y: 0, z: 0 } ) {

	const w = params.wind;
	const rx = vel.x - ( w ? w.x : 0 ), ry = vel.y - ( w ? w.y : 0 ), rz = vel.z - ( w ? w.z : 0 );
	const f = - dragK( params ) * Math.hypot( rx, ry, rz );
	out.x = f * rx; out.y = f * ry - params.gravity; out.z = f * rz;
	return out;

}

const A1 = { x: 0, y: 0, z: 0 };
const A2 = { x: 0, y: 0, z: 0 };
const VM = { x: 0, y: 0, z: 0 };

/** One RK2 midpoint step, in place. Exact for a constant acceleration. */
export function integrateStep( pos, vel, params, dt ) {

	dragAccel( vel, params, A1 );
	const h = dt / 2;
	VM.x = vel.x + A1.x * h; VM.y = vel.y + A1.y * h; VM.z = vel.z + A1.z * h;
	dragAccel( VM, params, A2 );
	pos.x += VM.x * dt; pos.y += VM.y * dt; pos.z += VM.z * dt;
	vel.x += A2.x * dt; vel.y += A2.y * dt; vel.z += A2.z * dt;

}

/**
 * Whole trajectory, for calibration plots and tests. Stops at tMax or when
 * the ball crosses groundY; the last sample is then on groundY.
 * @returns {{ t: number, pos: import('./contracts.js').V3, vel: import('./contracts.js').V3 }[]}
 */
export function simulateTrajectory( params, origin, velocity, { dt = params.substep, tMax = params.maxLife, groundY = - Infinity } = {} ) {

	const pos = { ...origin }, vel = { ...velocity };
	const out = [ { t: 0, pos: { ...pos }, vel: { ...vel } } ];
	let t = 0;
	while ( t < tMax - 1e-12 ) {

		const py = pos.y;
		integrateStep( pos, vel, params, dt );
		t += dt;
		if ( pos.y <= groundY && py > groundY ) {

			const prev = out[ out.length - 1 ];
			const u = ( py - groundY ) / ( py - pos.y );
			const lerp = ( a, b ) => a + ( b - a ) * u;
			out.push( {
				t: lerp( prev.t, t ),
				pos: { x: lerp( prev.pos.x, pos.x ), y: groundY, z: lerp( prev.pos.z, pos.z ) },
				vel: { x: lerp( prev.vel.x, vel.x ), y: lerp( prev.vel.y, vel.y ), z: lerp( prev.vel.z, vel.z ) },
			} );
			break;

		}

		out.push( { t, pos: { ...pos }, vel: { ...vel } } );

	}

	return out;

}
