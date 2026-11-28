// One substep of the hopper simulation, and the list of touching pairs it
// works on. hopperSim.js owns the balls and decides when to step. This file
// moves them: gravity and the felt motion of the shell, then the contacts,
// then the speeds from the moves.
// The pair list holds the close pairs from the grid, lower ball first,
// sorted from the bottom of the heap up. So one sweep props the heap.
// `st` is shared with hopperSim.js: n (balls), np (pairs), listDirty, the
// up direction wanted (eux, euy, euz) and the one the list was built for
// (rux, ruy, ruz).
// No three.js. Event bus: none.

const BUCKETS = 64; // height classes of the bottom up pair order
// tanh by a Pade fraction: close enough, and cheaper.
const softTanh = ( t ) => ( t >= 3 ? 1 : t <= - 3 ? - 1 : t * ( 27 + t * t ) / ( 27 + 9 * t * t ) );

/**
 * @param {object} o  P: params (read live). F: the frame (hopperFrame.js).
 *   st, stats: shared state. near: the grid of close pairs. wall, sweep:
 *   the contacts (hopperGrid.js). x, xp, v, vo, xb, wc, wn: the balls' arrays.
 */
export function createHopperStep( { P, F, st, stats, near, wall, sweep, capacity: N, radius, skin, R, x, xp, v, vo, xb, wc, wn } ) {

	const D = 2 * radius, key = new Float64Array( N );
	const maxPairs = N * 16, ta = new Int32Array( maxPairs ), tb = new Int32Array( maxPairs ), tk = new Uint8Array( maxPairs ), cnt = new Int32Array( BUCKETS + 1 );
	const pr = new Int32Array( maxPairs * 2 ), pw = new Float32Array( maxPairs );

	// Pair list: close pairs from the grid, lower ball first, sorted by the
	// height of the lower ball, with the upper ball's share of the push.
	function rebuild() {

		const n = st.n, ux = st.eux, uy = st.euy, uz = st.euz, bs = BUCKETS / ( 2 * R );
		st.rux = ux; st.ruy = uy; st.ruz = uz;
		for ( let i = 0; i < n; i ++ ) key[ i ] = x[ i * 3 ] * ux + x[ i * 3 + 1 ] * uy + x[ i * 3 + 2 ] * uz;
		near.build( x, n );
		const np = st.np = near.pairs( n, D + skin, ta, tb, maxPairs );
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
		st.listDirty = false;

	}

	// One substep: gravity and the felt motion of the shell, the contacts,
	// then the speeds from the moves. Returns the largest speed squared.
	function substep( h ) {

		const n = st.n, k = P.inertia, damp = 1 / ( 1 + P.damping * h ), vmax = P.maxSpeed, mu = P.friction, mw = P.wallFriction, e = P.restitution;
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
			if ( bx * bx + by * by + bz * bz > lim ) st.listDirty = true;

		}

		if ( st.listDirty ) rebuild();
		for ( let it = 0; it < P.iterations; it ++ ) {

			for ( let i = 0; i < n; i ++ ) wall( i, mw );
			sweep( pr, pw, st.np, mu, P.hitSpeed * h );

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

	return { rebuild, substep, pr, pw };

}
