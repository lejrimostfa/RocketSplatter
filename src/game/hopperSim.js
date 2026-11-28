// The paintballs in the hopper as a small particle simulation, in the
// shell frame. Gravity and the motion of the shell between two frames push
// them about: a start, a stop, a turn or a tilt throws the heap against the
// wall, and it comes to rest again. A shot takes the ball at the neck. A
// reload pours balls in at the inlet. Position based dynamics with
// substeps. Contacts are solved from the bottom of the heap up. A still
// heap falls asleep, so it is exactly still on screen.
// No three.js, no DOM, seeded: the same calls give the same heap.
// Event bus: none. The marker's hopper view calls step(), take() and pour().

import { mulberry32 } from '../sim/rng.js';
import { createHopperGrid, createHopperContacts, shadeHeap } from './hopperGrid.js';

export const HOPPER_SIM_DEFAULTS = {
	gravity: 9.81, // m/s², along world -Y
	restitution: 0.2, // bounce of a fast hit on the wall. Ball on ball is inelastic.
	bounceMin: 0.15, // m/s, slower wall hits do not bounce
	friction: 0.3, // Coulomb, ball on ball
	wallFriction: 0.3, // Coulomb, ball on wall
	damping: 2, // 1/s, drag on the speed relative to the shell
	restSpeed: 0.03, // m/s, a slower ball also gets restDamping, so a creep stops
	restDamping: 30, // 1/s
	inertia: 1, // 0..1, how much of the shell's own motion the balls feel
	maxAccel: 60, // m/s², cap of the felt shell acceleration. The rest of a hard stop comes in the next frames.
	maxSpin: 40, // rad/s, cap of the felt spin
	maxSpinAccel: 800, // rad/s², cap of its change
	maxSpeed: 3, // m/s, cap of a ball's speed relative to the shell
	substep: 1 / 240, // s, longest substep while dt <= maxSubsteps * substep
	maxSubsteps: 8,
	maxDt: 0.05, // s, a longer frame is simulated as this
	iterations: 2, // contact sweeps per substep
	hitSpeed: 0.2, // m/s, contacts closing slower than this get the stacking share, faster ones an even push
	stack: 4, // mass scaling: the upper ball of a pair takes most of the push, so one sweep props the heap
	skin: 0.4, // radii of margin in the pair list. It is rebuilt when a ball moved half of it.
	jump: 0.5, // m in one step: a teleport, no impulse
	jumpAngle: 1.5, // rad in one step: same
	sleepSpeed: 0.05, // m/s, the heap may sleep when no ball is faster
	sleepRms: 0.008, // m/s, and the rms speed of the balls is under this
	sleepTime: 0.2, // s of quiet before it sleeps
	sleepSweeps: 6, // even sweeps without speed when it falls asleep
	wakeAccel: 1.5, // m/s², a felt acceleration that wakes it
	wakeSpin: 0.5, // rad/s, same for a spin
	wakeTilt: 0.05, // rad, a turn of gravity since it slept that wakes it
	knockMin: 0.05, // m/s, a slower wall hit is no knock
};

const INNER = Symbol( 'hopperSimInner' );
const settledCache = new Map(); // one settled full heap per shell, seed and parameter set
const BUCKETS = 64; // height classes of the bottom up pair order
// tanh by a Pade fraction: close enough, and cheaper.
const softTanh = ( t ) => ( t >= 3 ? 1 : t <= - 3 ? - 1 : t * ( 27 + t * t ) / ( 27 + 9 * t * t ) );

export function createHopperSim( { half, radius, capacity, count = capacity, neck, inlet, seed = 1, params = {} } ) {

	const P = { ...HOPPER_SIM_DEFAULTS, ...params };
	const N = capacity, D = 2 * radius, reach = radius * 3.4, skin = P.skin * radius, R = Math.max( half.x, half.y, half.z ) + radius;
	const x = new Float64Array( N * 3 ), xp = new Float64Array( N * 3 ), v = new Float64Array( N * 3 ), vo = new Float64Array( N * 3 );
	const xb = new Float64Array( N * 3 ), wn = new Float64Array( N * 3 ), wc = new Uint8Array( N ), key = new Float64Array( N ), acc = new Float64Array( N * 4 );
	const maxPairs = N * 16, ta = new Int32Array( maxPairs ), tb = new Int32Array( maxPairs ), tk = new Uint8Array( maxPairs ), cnt = new Int32Array( BUCKETS + 1 );
	const pr = new Int32Array( maxPairs * 2 ), pw = new Float32Array( maxPairs ), maxFar = N * 40, fa = new Int32Array( maxFar ), fb = new Int32Array( maxFar );
	const ids = new Uint16Array( N ), positions = new Float32Array( N * 3 ), occlusion = new Float32Array( N * 4 ), stats = { agitation: 0, knock: 0 };
	const near = createHopperGrid( { half, pad: radius, cell: D + skin, capacity: N } ), far = createHopperGrid( { half, pad: radius, cell: reach, capacity: N } );
	const { wall, sweep } = createHopperContacts( { half, radius, x, xp, wc, wn } ), F = createHopperFrame( P );
	let n = 0, np = 0, nextId = N, listDirty = true, asleep = false, quiet = 0, occDirty = true, rng = mulberry32( seed );
	let sgx = 0, sgy = - 1, sgz = 0, oux = 0, ouy = 1, ouz = 0, eux = 0, euy = 1, euz = 0, rux = 0, ruy = 1, ruz = 0;

	// Pair list: close pairs from the grid, lower ball first, sorted by the
	// height of the lower ball, with the upper ball's share of the push.
	function rebuild() {

		const ux = eux, uy = euy, uz = euz, bs = BUCKETS / ( 2 * R );
		rux = ux; ruy = uy; ruz = uz;
		for ( let i = 0; i < n; i ++ ) key[ i ] = x[ i * 3 ] * ux + x[ i * 3 + 1 ] * uy + x[ i * 3 + 2 ] * uz;
		near.build( x, n );
		np = near.pairs( n, D + skin, ta, tb, maxPairs );
		cnt.fill( 0 );
		for ( let m = 0; m < np; m ++ ) {

			if ( key[ ta[ m ] ] > key[ tb[ m ] ] ) { const s = ta[ m ]; ta[ m ] = tb[ m ]; tb[ m ] = s; }
			const k = Math.min( BUCKETS - 1, Math.max( 0, Math.floor( ( key[ ta[ m ] ] + R ) * bs ) ) );
			tk[ m ] = k; cnt[ k + 1 ] ++;

		}

		for ( let k = 0; k < BUCKETS; k ++ ) cnt[ k + 1 ] += cnt[ k ];
		for ( let m = 0; m < np; m ++ ) {

			const s = cnt[ tk[ m ] ] ++, a = ta[ m ], b = tb[ m ];
			pr[ s * 2 ] = a; pr[ s * 2 + 1 ] = b; pw[ s ] = 0.5 + 0.5 * softTanh( P.stack * ( key[ b ] - key[ a ] ) / D );

		}

		for ( let o = 0; o < n * 3; o ++ ) xb[ o ] = x[ o ];
		listDirty = false;

	}

	// One substep: gravity and the felt motion of the shell, the contacts,
	// then the speeds from the moves. Returns the largest speed squared.
	function substep( h ) {

		const k = P.inertia, damp = 1 / ( 1 + P.damping * h ), vmax = P.maxSpeed, mu = P.friction, mw = P.wallFriction, e = P.restitution;
		const cax = F.gx - k * F.ax, cay = F.gy - k * F.ay, caz = F.gz - k * F.az;
		const wx = F.wx * k, wy = F.wy * k, wz = F.wz * k, alx = F.alx * k, aly = F.aly * k, alz = F.alz * k;
		const spin = wx !== 0 || wy !== 0 || wz !== 0 || alx !== 0 || aly !== 0 || alz !== 0, lim = skin * skin * 0.25;
		for ( let i = 0, o = 0; i < n; i ++, o += 3 ) {

			const px = x[ o ], py = x[ o + 1 ], pz = x[ o + 2 ];
			let vx = v[ o ], vy = v[ o + 1 ], vz = v[ o + 2 ], ax = cax, ay = cay, az = caz;
			vo[ o ] = vx; vo[ o + 1 ] = vy; vo[ o + 2 ] = vz; wc[ i ] = 0;
			if ( spin ) {

				// Euler, centrifugal and Coriolis terms of the turning shell frame.
				const rx = wy * pz - wz * py, ry = wz * px - wx * pz, rz = wx * py - wy * px;
				ax -= ( aly * pz - alz * py ) + ( wy * rz - wz * ry ) + 2 * ( wy * vz - wz * vy );
				ay -= ( alz * px - alx * pz ) + ( wz * rx - wx * rz ) + 2 * ( wz * vx - wx * vz );
				az -= ( alx * py - aly * px ) + ( wx * ry - wy * rx ) + 2 * ( wx * vy - wy * vx );

			}

			vx = ( vx + ax * h ) * damp; vy = ( vy + ay * h ) * damp; vz = ( vz + az * h ) * damp;
			const sp = vx * vx + vy * vy + vz * vz;
			if ( sp > vmax * vmax ) { const c = vmax / Math.sqrt( sp ); vx *= c; vy *= c; vz *= c; }
			xp[ o ] = px; xp[ o + 1 ] = py; xp[ o + 2 ] = pz;
			const qx = px + vx * h, qy = py + vy * h, qz = pz + vz * h, bx = qx - xb[ o ], by = qy - xb[ o + 1 ], bz = qz - xb[ o + 2 ];
			x[ o ] = qx; x[ o + 1 ] = qy; x[ o + 2 ] = qz;
			if ( bx * bx + by * by + bz * bz > lim ) listDirty = true;

		}

		if ( listDirty ) rebuild();
		for ( let it = 0; it < P.iterations; it ++ ) {

			for ( let i = 0; i < n; i ++ ) wall( i, mw );
			sweep( pr, pw, np, mu, P.hitSpeed * h );

		}

		for ( let i = 0; i < n; i ++ ) wall( i, 0 );
		// Speeds from the moves, a small bounce off the wall, the knock.
		const ih = 1 / h, rs2 = P.restSpeed * P.restSpeed, rd = 1 / ( 1 + P.restDamping * h );
		let vm = 0;
		for ( let i = 0, o = 0; i < n; i ++, o += 3 ) {

			let vx = ( x[ o ] - xp[ o ] ) * ih, vy = ( x[ o + 1 ] - xp[ o + 1 ] ) * ih, vz = ( x[ o + 2 ] - xp[ o + 2 ] ) * ih;
			if ( wc[ i ] ) {

				const nx = wn[ o ], ny = wn[ o + 1 ], nz = wn[ o + 2 ], hit = vo[ o ] * nx + vo[ o + 1 ] * ny + vo[ o + 2 ] * nz;
				if ( hit > P.knockMin && hit > stats.knock ) stats.knock = hit;
				const vn = vx * nx + vy * ny + vz * nz, to = - e * hit;
				if ( hit > P.bounceMin && vn > to ) { vx += ( to - vn ) * nx; vy += ( to - vn ) * ny; vz += ( to - vn ) * nz; }

			}

			let s = vx * vx + vy * vy + vz * vz;
			if ( s < rs2 ) { vx *= rd; vy *= rd; vz *= rd; s *= rd * rd; }
			v[ o ] = vx; v[ o + 1 ] = vy; v[ o + 2 ] = vz;
			if ( s > vm ) vm = s;

		}

		return vm;

	}

	// Falls asleep. A few even sweeps without speed first clear what overlap
	// is left, also where the heap is pressed against the top of the shell.
	function sleep( relax ) {

		if ( relax && listDirty && n > 0 ) rebuild();
		for ( let o = 0; o < n * 3; o ++ ) xp[ o ] = x[ o ];
		for ( let it = 0; relax && it < P.sleepSweeps; it ++ ) {

			sweep( pr, pw, np, 0, 0 );
			for ( let i = 0; i < n; i ++ ) wall( i, 0 );

		}

		asleep = true; quiet = 0; v.fill( 0 );
		sgx = F.gx; sgy = F.gy; sgz = F.gz;

	}

	function wake() { asleep = false; quiet = 0; occDirty = true; }

	function setCount( m ) { n = m; listDirty = true; occDirty = true; }

	// Copies the heap out, and refreshes the shading when it moved or turned.
	function publish() {

		for ( let o = 0; o < n * 3; o ++ ) positions[ o ] = x[ o ];
		const g = P.gravity, ux = - F.gx / g, uy = - F.gy / g, uz = - F.gz / g;
		if ( ! occDirty && ux * oux + uy * ouy + uz * ouz > 0.99995 ) return;
		far.build( x, n );
		shadeHeap( x, n, fa, fb, far.pairs( n, reach, fa, fb, maxFar ), ux, uy, uz, reach, acc, occlusion );
		oux = ux; ouy = uy; ouz = uz; occDirty = false;

	}

	const sim = {
		capacity: N,
		get count() { return n; },
		ids, positions, occlusion, stats,
		step( dt, pose ) {

			if ( ! ( dt > 0 ) ) return;
			F.feel( dt, pose );
			const g = P.gravity, k = P.inertia;
			const fl = k * Math.sqrt( F.ax * F.ax + F.ay * F.ay + F.az * F.az ), fw = k * Math.sqrt( F.wx * F.wx + F.wy * F.wy + F.wz * F.wz );
			const tilted = F.gx * sgx + F.gy * sgy + F.gz * sgz < g * g * Math.cos( P.wakeTilt );
			if ( asleep && ( fl > P.wakeAccel || fw > P.wakeSpin || tilted ) ) wake();
			stats.knock = 0; stats.agitation = 0;
			if ( ! asleep && n > 0 ) {

				// Up for the stacking order: against gravity plus the felt push.
				const ex = k * F.ax - F.gx, ey = k * F.ay - F.gy, ez = k * F.az - F.gz, el = Math.sqrt( ex * ex + ey * ey + ez * ez ) || 1;
				eux = ex / el; euy = ey / el; euz = ez / el;
				if ( eux * rux + euy * ruy + euz * ruz < 0.995 ) listDirty = true;
				const t = Math.min( dt, P.maxDt ), m = Math.min( P.maxSubsteps, Math.ceil( t / P.substep - 1e-9 ) ), h = t / m;
				let vm = 0, sum = 0;
				for ( let s = 0; s < m; s ++ ) vm = Math.max( vm, substep( h ) );
				for ( let o = 0; o < n * 3; o ++ ) sum += v[ o ] * v[ o ];
				stats.agitation = Math.sqrt( sum / n );
				quiet = vm < P.sleepSpeed * P.sleepSpeed && stats.agitation < P.sleepRms && fl < P.wakeAccel && fw < P.wakeSpin ? quiet + t : 0;
				if ( quiet >= P.sleepTime ) sleep( true );
				occDirty = true;

			}

			publish();

		},
		take() {

			if ( n === 0 ) return false;
			let best = 0, bd = Infinity;
			for ( let i = 0; i < n; i ++ ) {

				const dx = x[ i * 3 ] - neck.x, dy = x[ i * 3 + 1 ] - neck.y, dz = x[ i * 3 + 2 ] - neck.z, d = dx * dx + dy * dy + dz * dz;
				if ( d < bd ) { bd = d; best = i; }

			}

			for ( let c = 0, l = ( n - 1 ) * 3, o = best * 3; c < 3; c ++ ) { x[ o + c ] = x[ l + c ]; v[ o + c ] = v[ l + c ]; }
			ids[ best ] = ids[ n - 1 ];
			setCount( n - 1 ); wake(); publish();
			return true;

		},
		pour( vel ) {

			if ( n >= N ) return false;
			const o = n * 3, j = radius * 0.8;
			x[ o ] = inlet.x + ( rng() - 0.5 ) * j; x[ o + 1 ] = inlet.y; x[ o + 2 ] = inlet.z + ( rng() - 0.5 ) * j;
			v[ o ] = vel ? vel.x : ( rng() - 0.5 ) * 0.15; v[ o + 1 ] = vel ? vel.y : - 0.6 + ( rng() - 0.5 ) * 0.1; v[ o + 2 ] = vel ? vel.z : ( rng() - 0.5 ) * 0.15;
			// Out of the balls it lands in, without speed: it does not burst the heap.
			for ( let it = 0; it < 8; it ++ ) {

				for ( let i = 0; i < n; i ++ ) {

					const dx = x[ o ] - x[ i * 3 ], dy = x[ o + 1 ] - x[ i * 3 + 1 ], dz = x[ o + 2 ] - x[ i * 3 + 2 ], d = Math.sqrt( dx * dx + dy * dy + dz * dz );
					if ( d >= D || d === 0 ) continue;
					x[ o ] += dx / d * ( D - d ); x[ o + 1 ] += dy / d * ( D - d ); x[ o + 2 ] += dz / d * ( D - d );

				}

				xp[ o ] = x[ o ]; xp[ o + 1 ] = x[ o + 1 ]; xp[ o + 2 ] = x[ o + 2 ];
				wall( n, 0 );

			}

			ids[ n ] = nextId; nextId = ( nextId + 1 ) & 0xffff;
			setCount( n + 1 ); wake(); publish();
			return true;

		},
		reset( m = N ) {

			m = Math.max( 0, Math.min( N, Math.floor( m ) ) );
			const full = m > 0 ? settled( { half, radius, capacity: N, neck, inlet, seed }, P ) : null;
			for ( let o = 0; o < m * 3; o ++ ) x[ o ] = full[ o ];
			for ( let i = 0; i < m; i ++ ) ids[ i ] = i;
			nextId = N;
			v.fill( 0 ); setCount( m ); F.teleport(); F.level();
			rng = mulberry32( seed ); stats.agitation = 0; stats.knock = 0;
			eux = 0; euy = 1; euz = 0;
			sleep( false ); publish();

		},
		teleport() { F.teleport(); },
		[ INNER ]: { x, P, setCount, wake },
	};
	sim.reset( count );
	return sim;

}

/**
 * A full heap settled for gravity along -Y, sorted from the bottom up, so
 * reset( n ) keeps the n lowest balls. Made once per shell, seed and
 * parameter set: a seeded cloud falls in without friction (a dense heap),
 * then rests with the real parameters.
 */
function settled( cfg, P ) {

	const id = JSON.stringify( [ cfg.half, cfg.radius, cfg.capacity, cfg.seed, P ] );
	if ( settledCache.has( id ) ) return settledCache.get( id );
	const S = { ...P, iterations: 6, damping: 12, friction: 0, sleepTime: Infinity, inertia: 0 };
	const sim = createHopperSim( { ...cfg, count: 0, params: S } ), { x, setCount, wake } = sim[ INNER ];
	const rnd = mulberry32( cfg.seed * 7919 + 13 ), h = cfg.half, N = cfg.capacity;
	for ( let i = 0; i < N; i ++ ) {

		let a, b, c;
		do { a = rnd() * 2 - 1; b = rnd() * 2 - 1; c = rnd() * 2 - 1; } while ( a * a + b * b + c * c > 1 );
		x[ i * 3 ] = a * h.x; x[ i * 3 + 1 ] = b * h.y; x[ i * 3 + 2 ] = c * h.z;

	}

	setCount( N ); wake();
	const pose = { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } };
	for ( let s = 0; s < 50; s ++ ) sim.step( 1 / 60, pose );
	Object.assign( sim[ INNER ].P, P, { sleepTime: Infinity, inertia: 0 } );
	for ( let s = 0; s < 15; s ++ ) sim.step( 1 / 60, pose );
	const idx = Array.from( { length: N }, ( _, i ) => i ).sort( ( a, b ) => x[ a * 3 + 1 ] - x[ b * 3 + 1 ] ), out = new Float64Array( N * 3 );
	idx.forEach( ( i, k ) => out.set( x.subarray( i * 3, i * 3 + 3 ), k * 3 ) );
	settledCache.set( id, out );
	return out;

}

/**
 * What the balls feel of the shell, from its pose in two frames: the local
 * gravity, the shell acceleration (rate limited: a hard stop is felt over a
 * few frames, not lost), the spin and its change, all in the shell frame.
 */
function createHopperFrame( P ) {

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
