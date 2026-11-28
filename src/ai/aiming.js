// Aim math of the bots: yaw and pitch from a direction, the turn rate cap,
// the human aim error, the ally check on the line of fire and a fallback
// ballistic solver. Pure functions. No bus: bot.js calls them and returns
// the resulting fire wish to the game.
//
// Convention: yaw 0 looks along -Z, positive yaw turns left, pitch up is
// positive. forward = (-sin(yaw) cos(pitch), sin(pitch), -cos(yaw) cos(pitch)).

export const DEG = Math.PI / 180;

/** @param {{x:number,y:number,z:number}} d */
export function yawPitchOf( d ) {

	return { yaw: Math.atan2( - d.x, - d.z ), pitch: Math.atan2( d.y, Math.hypot( d.x, d.z ) ) };

}

export function dirOf( yaw, pitch ) {

	const c = Math.cos( pitch );
	return { x: - Math.sin( yaw ) * c, y: Math.sin( pitch ), z: - Math.cos( yaw ) * c };

}

/** Wraps an angle to -PI..PI. */
export function wrapAngle( a ) {

	a = ( a + Math.PI ) % ( 2 * Math.PI );
	if ( a < 0 ) a += 2 * Math.PI;
	return a - Math.PI;

}

/** Moves `cur` toward `target` by at most `maxStep` radians, the short way. */
export function turnToward( cur, target, maxStep ) {

	const d = wrapAngle( target - cur );
	if ( Math.abs( d ) <= maxStep ) return cur + d;
	return cur + Math.sign( d ) * maxStep;

}

/** Angle in radians between two aims given as yaw and pitch. */
export function aimError( yawA, pitchA, yawB, pitchB ) {

	const a = dirOf( yawA, pitchA );
	const b = dirOf( yawB, pitchB );
	const dot = Math.min( 1, Math.max( - 1, a.x * b.x + a.y * b.y + a.z * b.z ) );
	return Math.acos( dot );

}

/** Standard normal sample from a 0..1 rng (Box-Muller). */
export function gaussian( rng ) {

	const u = Math.max( 1e-9, 1 - rng() );
	const v = rng();
	return Math.sqrt( - 2 * Math.log( u ) ) * Math.cos( 2 * Math.PI * v );

}

/**
 * Aim error sigma in radians. It shrinks with the time on target and grows
 * with the bot's own speed.
 */
export function aimSigma( params, timeOnTarget, ownSpeed ) {

	const k = Math.exp( - Math.max( 0, timeOnTarget ) / params.aimSettleTime );
	const base = params.aimSigmaFloorDeg + ( params.aimSigmaDeg - params.aimSigmaFloorDeg ) * k;
	return ( base + params.aimSpeedSigmaDeg * Math.max( 0, ownSpeed || 0 ) ) * DEG;

}

/** Direction of an aim with a random error of `sigma` radians per axis. */
export function perturb( yaw, pitch, sigma, rng ) {

	return dirOf( yaw + gaussian( rng ) * sigma, pitch + gaussian( rng ) * sigma );

}

/**
 * True when an ally stands close to the line of fire, in front of the shooter
 * and not far past the target.
 */
export function allyOnLine( origin, dir, range, allies, selfId, params ) {

	for ( const a of allies || [] ) {

		if ( ! a || a.alive === false || a.id === selfId ) continue;
		const px = a.pos.x - origin.x;
		const py = a.pos.y + params.allyChestHeight - origin.y;
		const pz = a.pos.z - origin.z;
		const along = px * dir.x + py * dir.y + pz * dir.z;
		if ( along < 0 || along > range + 2 ) continue;
		const ox = px - dir.x * along, oy = py - dir.y * along, oz = pz - dir.z * along;
		if ( Math.hypot( ox, oy, oz ) < params.allyClearance ) return true;

	}

	return false;

}

/**
 * Fallback aim: vacuum ballistic arc (low solution) with lead on a constant
 * target velocity. Returns { dir, flightTime } or null when out of range.
 */
export function fallbackSolveAim( { origin, target, targetVel, speed = 85, gravity = 9.81 } ) {

	const vel = targetVel || { x: 0, y: 0, z: 0 };
	let flight = Math.hypot( target.x - origin.x, target.y - origin.y, target.z - origin.z ) / speed;
	let dir = null;
	for ( let i = 0; i < 5; i ++ ) {

		const ax = target.x + vel.x * flight - origin.x;
		const ay = target.y + vel.y * flight - origin.y;
		const az = target.z + vel.z * flight - origin.z;
		const dx = Math.hypot( ax, az );
		if ( dx < 1e-6 || gravity <= 0 ) {

			const l = Math.hypot( ax, ay, az ) || 1;
			dir = { x: ax / l, y: ay / l, z: az / l };
			flight = l / speed;
			continue;

		}

		const v2 = speed * speed;
		const disc = v2 * v2 - gravity * ( gravity * dx * dx + 2 * ay * v2 );
		if ( disc < 0 ) return null;
		const theta = Math.atan2( v2 - Math.sqrt( disc ), gravity * dx );
		const c = Math.cos( theta );
		dir = { x: ( ax / dx ) * c, y: Math.sin( theta ), z: ( az / dx ) * c };
		flight = dx / ( speed * c );

	}

	return dir ? { dir, flightTime: flight } : null;

}
