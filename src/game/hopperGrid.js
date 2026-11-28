// Spatial helpers of the hopper simulation. A uniform grid over the box
// around the shell, filled by a counting sort into typed arrays, lists the
// close pairs of balls. The contact sweeps push balls out of each other and
// back inside the shell wall. The shading term says, for each ball, which
// side faces the open and how buried it is.
// No three.js, no allocation after creation.
// Event bus: none. hopperSim.js calls it.

/**
 * @param {{ half: { x: number, y: number, z: number }, pad: number, cell: number, span?: number, capacity: number }} o
 *   half: half sizes of the box the centres stay in, pad: margin around it,
 *   cell: cell size (m), span: how many cells a pair may be apart (1 or 2).
 */
export function createHopperGrid( { half, pad, cell, span = 1, capacity } ) {

	// `span` empty cells of margin all round: a neighbour is never out of range.
	const ox = half.x + pad, oy = half.y + pad, oz = half.z + pad, inv = 1 / cell, g = span;
	const nx = Math.max( 1, Math.ceil( 2 * ox / cell ) ), ny = Math.max( 1, Math.ceil( 2 * oy / cell ) ), nz = Math.max( 1, Math.ceil( 2 * oz / cell ) );
	const sx = nx + 2 * g, sy = ny + 2 * g, cells = sx * sy * ( nz + 2 * g );
	const start = new Int32Array( cells + 1 ), cursor = new Int32Array( cells ), items = new Int32Array( capacity ), cellOf = new Int32Array( capacity );
	const xs = new Float64Array( capacity * 3 ); // positions in cell order: the search reads them in a run
	// The rows of cells ahead of a cell (each pair of cells is seen once), as
	// offsets of the row centre. A row is 2 * span + 1 cells in a run.
	const rows = [];
	for ( let dz = 0; dz <= g; dz ++ ) for ( let dy = - g; dy <= g; dy ++ ) if ( dz > 0 || dy > 0 ) rows.push( ( dz * sy + dy ) * sx );
	const row = Int32Array.from( rows ), nr = row.length;
	const clamp = ( v, m ) => ( v < 0 ? g : v >= m ? m - 1 + g : v + g );

	/** Sorts the live balls [ 0, n ) of x (xyz triples) into their cells. */
	function build( x, n ) {

		start.fill( 0 );
		for ( let i = 0; i < n; i ++ ) {

			const ix = clamp( Math.floor( ( x[ i * 3 ] + ox ) * inv ), nx ), iy = clamp( Math.floor( ( x[ i * 3 + 1 ] + oy ) * inv ), ny );
			const c = ( clamp( Math.floor( ( x[ i * 3 + 2 ] + oz ) * inv ), nz ) * sy + iy ) * sx + ix;
			cellOf[ i ] = c; start[ c + 1 ] ++;

		}

		for ( let c = 0; c < cells; c ++ ) {

			start[ c + 1 ] += start[ c ];
			cursor[ c ] = start[ c ];

		}

		for ( let i = 0; i < n; i ++ ) {

			const p = cursor[ cellOf[ i ] ] ++;
			items[ p ] = i; xs[ p * 3 ] = x[ i * 3 ]; xs[ p * 3 + 1 ] = x[ i * 3 + 1 ]; xs[ p * 3 + 2 ] = x[ i * 3 + 2 ];

		}

	}

	/**
	 * Every pair of the n balls of the last build closer than `cutoff` (at most `span`
	 * cells), once each, written to a[ k ], b[ k ]. Returns the number of pairs.
	 */
	function pairs( n, cutoff, a, b, max ) {

		const c2 = cutoff * cutoff;
		let m = 0;
		for ( let p = 0; p < n; p ++ ) {

			const c = cellOf[ items[ p ] ], xi = xs[ p * 3 ], yi = xs[ p * 3 + 1 ], zi = xs[ p * 3 + 2 ];
			for ( let r = - 1; r < nr; r ++ ) {

				const d = r < 0 ? c : c + row[ r ];
				for ( let q = r < 0 ? p + 1 : start[ d - g ], e = start[ d + g + 1 ]; q < e; q ++ ) {

					const dx = xs[ q * 3 ] - xi, dy = xs[ q * 3 + 1 ] - yi, dz = xs[ q * 3 + 2 ] - zi;
					if ( dx * dx + dy * dy + dz * dz < c2 && m < max ) { a[ m ] = items[ p ]; b[ m ] = items[ q ]; m ++; }

				}

			}

		}

		return m;

	}

	return { build, pairs };

}

/**
 * Shading of each ball, as the old static heap computed it: xyz points away
 * from the neighbours within `reach`, plus 0.35 of the local up (ux, uy, uz).
 * w = how buried, 0..1. a, b, m: the pairs within reach. acc: 4 per ball.
 */
export function shadeHeap( x, n, a, b, m, ux, uy, uz, reach, acc, out ) {

	for ( let i = 0; i < n; i ++ ) { acc[ i * 4 ] = 0.35 * ux; acc[ i * 4 + 1 ] = 0.35 * uy; acc[ i * 4 + 2 ] = 0.35 * uz; acc[ i * 4 + 3 ] = 0; }
	for ( let k = 0; k < m; k ++ ) {

		const i = a[ k ] * 3, j = b[ k ] * 3, dx = x[ i ] - x[ j ], dy = x[ i + 1 ] - x[ j + 1 ], dz = x[ i + 2 ] - x[ j + 2 ];
		const d = Math.sqrt( dx * dx + dy * dy + dz * dz );
		if ( d === 0 || d > reach ) continue;
		const w = ( 1 - d / reach ) / d, I = a[ k ] * 4, J = b[ k ] * 4;
		acc[ I ] += dx * w; acc[ I + 1 ] += dy * w; acc[ I + 2 ] += dz * w; acc[ I + 3 ] += w * d;
		acc[ J ] -= dx * w; acc[ J + 1 ] -= dy * w; acc[ J + 2 ] -= dz * w; acc[ J + 3 ] += w * d;

	}

	for ( let i = 0; i < n * 4; i += 4 ) {

		const l = Math.sqrt( acc[ i ] * acc[ i ] + acc[ i + 1 ] * acc[ i + 1 ] + acc[ i + 2 ] * acc[ i + 2 ] ) || 1;
		out[ i ] = acc[ i ] / l; out[ i + 1 ] = acc[ i + 1 ] / l; out[ i + 2 ] = acc[ i + 2 ] / l; out[ i + 3 ] = Math.min( 1, acc[ i + 3 ] / 3.2 );

	}

}

/**
 * Contacts on the shared state: x positions, xp positions at the start of
 * the substep, wc / wn the wall contact flag and normal of each ball.
 */
export function createHopperContacts( { half, radius, x, xp, wc, wn } ) {

	const ia2 = 1 / ( half.x * half.x ), ib2 = 1 / ( half.y * half.y ), ic2 = 1 / ( half.z * half.z ), D = 2 * radius, D2 = D * D;

	// Wall: one Newton step along the gradient ( x/a², y/b², z/c² ), then a
	// radial clamp for what is left. A radial push alone is not normal to
	// the wall: it does work, and a heap would creep for ever.
	// With friction, the slide along the wall this substep is held back.
	function wall( i, mu ) {

		const o = i * 3, X = x[ o ], Y = x[ o + 1 ], Z = x[ o + 2 ], s = X * X * ia2 + Y * Y * ib2 + Z * Z * ic2;
		if ( s <= 1 ) return;
		let nx = X * ia2, ny = Y * ib2, nz = Z * ic2;
		const g = Math.sqrt( nx * nx + ny * ny + nz * nz ), q = Math.sqrt( s ), pen = ( q - 1 ) * q / g;
		nx /= g; ny /= g; nz /= g;
		let px = X - nx * pen, py = Y - ny * pen, pz = Z - nz * pen;
		if ( mu > 0 ) {

			const dx = px - xp[ o ], dy = py - xp[ o + 1 ], dz = pz - xp[ o + 2 ], dn = dx * nx + dy * ny + dz * nz;
			const tx = dx - dn * nx, ty = dy - dn * ny, tz = dz - dn * nz, t = Math.sqrt( tx * tx + ty * ty + tz * tz );
			const c = t <= mu * pen ? 1 : mu * pen / t;
			px -= tx * c; py -= ty * c; pz -= tz * c;

		}

		const r = px * px * ia2 + py * py * ib2 + pz * pz * ic2, f = r > 1 ? 1 / Math.sqrt( r ) : 1;
		x[ o ] = px * f; x[ o + 1 ] = py * f; x[ o + 2 ] = pz * f;
		wc[ i ] = 1; wn[ o ] = nx; wn[ o + 1 ] = ny; wn[ o + 2 ] = nz;

	}

	// Ball on ball, pair list pr (lower ball first). pw: the upper ball's
	// share of a resting push (mass scaling, it props the heap). A hit
	// faster than `fast` (m per substep) is pushed evenly, as the momentum
	// wants. fast = 0: every push is even. With mu > 0 the slide of one ball on the other this substep is
	// held back (Coulomb friction).
	function sweep( pr, pw, np, mu, fast ) {

		const f2 = fast > 0 ? 1 / fast : 0;
		for ( let m = 0; m < np; m ++ ) {

			const a = pr[ m * 2 ] * 3, b = pr[ m * 2 + 1 ] * 3;
			let dx = x[ a ] - x[ b ], dy = x[ a + 1 ] - x[ b + 1 ], dz = x[ a + 2 ] - x[ b + 2 ];
			const q = dx * dx + dy * dy + dz * dz;
			if ( q >= D2 ) continue;
			let d = Math.sqrt( q );
			if ( d < 1e-9 ) { dx = 0; dy = - 1; dz = 0; d = 1; }
			const pen = D - d, nx = dx / d, ny = dy / d, nz = dz / d;
			// Relative move this substep: its normal part says how hard the hit
			// is, its tangential part is the slide (the push does not change it).
			const rx = x[ a ] - xp[ a ] - x[ b ] + xp[ b ], ry = x[ a + 1 ] - xp[ a + 1 ] - x[ b + 1 ] + xp[ b + 1 ], rz = x[ a + 2 ] - xp[ a + 2 ] - x[ b + 2 ] + xp[ b + 2 ];
			const rn = rx * nx + ry * ny + rz * nz, hit = f2 === 0 ? 1 : - rn * f2 - 1;
			const wb = hit <= 0 ? pw[ m ] : hit >= 1 ? 0.5 : pw[ m ] + ( 0.5 - pw[ m ] ) * hit, ca = pen * ( 1 - wb ), cb = pen * wb;
			x[ a ] += nx * ca; x[ a + 1 ] += ny * ca; x[ a + 2 ] += nz * ca;
			x[ b ] -= nx * cb; x[ b + 1 ] -= ny * cb; x[ b + 2 ] -= nz * cb;
			if ( mu === 0 ) continue;
			const tx = rx - rn * nx, ty = ry - rn * ny, tz = rz - rn * nz, t2 = tx * tx + ty * ty + tz * tz, lim = mu * pen;
			if ( t2 === 0 ) continue;
			const f = t2 <= lim * lim ? 1 : lim / Math.sqrt( t2 ), fa = f * ( 1 - wb ), fb = f * wb;
			x[ a ] -= tx * fa; x[ a + 1 ] -= ty * fa; x[ a + 2 ] -= tz * fa;
			x[ b ] += tx * fb; x[ b + 1 ] += ty * fb; x[ b + 2 ] += tz * fb;

		}

	}

	return { wall, sweep };

}
