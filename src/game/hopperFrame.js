// What the balls of a hopper feel of their shell. The shell rides the
// marker, so its frame is not at rest. From the pose of the shell in two
// frames this gives, in the shell frame: the local gravity, the shell's
// acceleration, its spin and the change of its spin. hopperSim.js turns
// them into forces on the balls.
// A jump of the pose (a respawn) is a teleport: it gives no impulse.
// No three.js. Event bus: none. Made by createHopperSim, one per sim.

/**
 * What the balls feel of the shell, from its pose in two frames: the local
 * gravity, the shell acceleration (rate limited: a hard stop is felt over a
 * few frames, not lost), the spin and its change, all in the shell frame.
 */
export function createHopperFrame( P ) {

	const F = { gx: 0, gy: - P.gravity, gz: 0, ax: 0, ay: 0, az: 0, wx: 0, wy: 0, wz: 0, alx: 0, aly: 0, alz: 0 };
	let has = false, hasVel = false, px = 0, py = 0, pz = 0, qx = 0, qy = 0, qz = 0, qw = 1;
	let vx = 0, vy = 0, vz = 0, tx = 0, ty = 0, tz = 0;
	// World vector into the shell frame: rotate by the inverse of the pose.
	function local( x, y, z ) {

		const ux = - qx, uy = - qy, uz = - qz;
		const cx = 2 * ( uy * z - uz * y ), cy = 2 * ( uz * x - ux * z ), cz = 2 * ( ux * y - uy * x );
		tx = x + qw * cx + uy * cz - uz * cy; ty = y + qw * cy + uz * cx - ux * cz; tz = z + qw * cz + ux * cy - uy * cx;

	}

	const still = () => { F.ax = F.ay = F.az = F.alx = F.aly = F.alz = 0; };
	F.teleport = () => { has = false; hasVel = false; };
	F.level = () => { F.gx = 0; F.gy = - P.gravity; F.gz = 0; F.wx = F.wy = F.wz = 0; still(); };
	F.feel = ( dt, pose ) => {

		const p = pose.position, q = pose.quaternion, ql = 1 / Math.hypot( q.x, q.y, q.z, q.w );
		const nx = q.x * ql, ny = q.y * ql, nz = q.z * ql, nw = q.w * ql;
		// Turn since last frame, in the world: dq = q * conj( q_before ).
		let dw = nw * qw + nx * qx + ny * qy + nz * qz, dx = - nw * qx + nx * qw - ny * qz + nz * qy;
		let dy = - nw * qy + nx * qz + ny * qw - nz * qx, dz = - nw * qz - nx * qy + ny * qx + nz * qw;
		if ( dw < 0 ) { dw = - dw; dx = - dx; dy = - dy; dz = - dz; }
		const sh = Math.sqrt( dx * dx + dy * dy + dz * dz ), ang = 2 * Math.atan2( sh, dw );
		const mx = p.x - px, my = p.y - py, mz = p.z - pz, jump = Math.sqrt( mx * mx + my * my + mz * mz ) > P.jump || ang > P.jumpAngle;
		qx = nx; qy = ny; qz = nz; qw = nw;
		local( 0, - P.gravity, 0 ); F.gx = tx; F.gy = ty; F.gz = tz;
		still();
		if ( ! has || jump ) {

			has = true; hasVel = false; px = p.x; py = p.y; pz = p.z;
			F.wx = F.wy = F.wz = 0;
			return;

		}

		px = p.x; py = p.y; pz = p.z;
		const inv = 1 / dt, sc = sh > 1e-12 ? ang / sh * inv : 2 * inv;
		local( dx * sc, dy * sc, dz * sc );
		let wx = tx, wy = ty, wz = tz;
		const w = Math.sqrt( wx * wx + wy * wy + wz * wz );
		if ( w > P.maxSpin ) { wx *= P.maxSpin / w; wy *= P.maxSpin / w; wz *= P.maxSpin / w; }
		if ( ! hasVel ) {

			hasVel = true; vx = mx * inv; vy = my * inv; vz = mz * inv; F.wx = wx; F.wy = wy; F.wz = wz;
			return;

		}

		// The felt velocity follows the real one at maxAccel at most.
		let ex = mx * inv - vx, ey = my * inv - vy, ez = mz * inv - vz;
		let e = Math.sqrt( ex * ex + ey * ey + ez * ez ), c = e > P.maxAccel * dt ? P.maxAccel * dt / e : 1;
		ex *= c; ey *= c; ez *= c; vx += ex; vy += ey; vz += ez;
		local( ex * inv, ey * inv, ez * inv ); F.ax = tx; F.ay = ty; F.az = tz;
		ex = wx - F.wx; ey = wy - F.wy; ez = wz - F.wz;
		e = Math.sqrt( ex * ex + ey * ey + ez * ez ); c = e > P.maxSpinAccel * dt ? P.maxSpinAccel * dt / e : 1;
		ex *= c; ey *= c; ez *= c;
		F.wx += ex; F.wy += ey; F.wz += ez; F.alx = ex * inv; F.aly = ey * inv; F.alz = ez * inv;

	};

	return F;

}
