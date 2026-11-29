// The paintballs in the hopper as a small particle simulation, in the
// shell frame. Gravity and the motion of the shell between two frames push
// them about: a start, a stop, a turn or a tilt throws the heap against the
// wall, and it comes to rest again. A shot takes the ball at the neck. A
// reload pours balls in at the inlet. Position based dynamics with
// substeps. Contacts are solved from the bottom of the heap up. A still
// heap falls asleep, so it is exactly still on screen.
// No three.js, no DOM, seeded: the same calls give the same heap.
// Its parts: hopperParams.js (the numbers), hopperFrame.js (what the balls
// feel of the moving shell), hopperStep.js (one substep and the pair list),
// hopperGrid.js (neighbours, contacts, shading), hopperSettle.js (the heap
// it starts with).
// Event bus: none. The marker's hopper (hopper.js) calls step(), take() and pour().

import { mulberry32 } from '../sim/rng.js';
import { createHopperGrid, createHopperContacts, shadeHeap } from './hopperGrid.js';
import { HOPPER_SIM_DEFAULTS } from './hopperParams.js';
import { createHopperFrame } from './hopperFrame.js';
import { createHopperStep } from './hopperStep.js';
import { settledHeap, INNER } from './hopperSettle.js';

export { HOPPER_SIM_DEFAULTS };

export function createHopperSim( { half, radius, capacity, count = capacity, neck, inlet, seed = 1, params = {} } ) {

	const P = { ...HOPPER_SIM_DEFAULTS, ...params };
	const N = capacity, D = 2 * radius, reach = radius * 3.4, skin = P.skin * radius, R = Math.max( half.x, half.y, half.z ) + radius;
	// Shared with hopperStep.js: balls, pairs, and the up direction of the pair order.
	const st = { n: 0, np: 0, listDirty: true, eux: 0, euy: 1, euz: 0, rux: 0, ruy: 1, ruz: 0 };
	const x = new Float64Array( N * 3 ), xp = new Float64Array( N * 3 ), v = new Float64Array( N * 3 ), vo = new Float64Array( N * 3 );
	const xb = new Float64Array( N * 3 ), wn = new Float64Array( N * 3 ), wc = new Uint8Array( N ), acc = new Float64Array( N * 4 );
	const maxFar = N * 40, fa = new Int32Array( maxFar ), fb = new Int32Array( maxFar );
	const ids = new Uint16Array( N ), positions = new Float32Array( N * 3 ), occlusion = new Float32Array( N * 4 ), stats = { agitation: 0, knock: 0 };
	const near = createHopperGrid( { half, pad: radius, cell: D + skin, capacity: N } ), far = createHopperGrid( { half, pad: radius, cell: reach, capacity: N } );
	const { wall, sweep } = createHopperContacts( { half, radius, x, xp, wc, wn } ), F = createHopperFrame( P );
	const { rebuild, substep, pr, pw } = createHopperStep( { P, F, st, stats, near, wall, sweep, capacity: N, radius, skin, R, x, xp, v, vo, xb, wc, wn } );
	let n = 0, nextId = N, lastTaken = - 1, lastPoured = - 1, asleep = false, quiet = 0, occDirty = true, rng = mulberry32( seed );
	let sgx = 0, sgy = - 1, sgz = 0, oux = 0, ouy = 1, ouz = 0;

	// Falls asleep. A few even sweeps without speed first clear what overlap
	// is left, also where the heap is pressed against the top of the shell.
	function sleep( relax ) {

		if ( relax && st.listDirty && n > 0 ) rebuild();
		for ( let o = 0; o < n * 3; o ++ ) xp[ o ] = x[ o ];
		for ( let it = 0; relax && it < P.sleepSweeps; it ++ ) {

			sweep( pr, pw, st.np, 0, 0 );
			for ( let i = 0; i < n; i ++ ) wall( i, 0 );

		}

		asleep = true; quiet = 0; v.fill( 0 );
		sgx = F.gx; sgy = F.gy; sgz = F.gz;

	}

	function wake() { asleep = false; quiet = 0; occDirty = true; }

	function setCount( m ) { n = st.n = m; st.listDirty = true; occDirty = true; }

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
		/** Identity of the ball the last take() removed, and of the one the last pour() added. */
		get lastTaken() { return lastTaken; }, get lastPoured() { return lastPoured; },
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
				st.eux = ex / el; st.euy = ey / el; st.euz = ez / el;
				if ( st.eux * st.rux + st.euy * st.ruy + st.euz * st.ruz < 0.995 ) st.listDirty = true;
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
			lastTaken = ids[ best ];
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

			ids[ n ] = lastPoured = nextId; nextId = ( nextId + 1 ) & 0xffff;
			setCount( n + 1 ); wake(); publish();
			return true;

		},
		reset( m = N ) {

			m = Math.max( 0, Math.min( N, Math.floor( m ) ) );
			const full = m > 0 ? settledHeap( createHopperSim, { half, radius, capacity: N, neck, inlet, seed }, P ) : null;
			for ( let o = 0; o < m * 3; o ++ ) x[ o ] = full[ o ];
			for ( let i = 0; i < m; i ++ ) ids[ i ] = i;
			nextId = N;
			v.fill( 0 ); setCount( m ); F.teleport(); F.level();
			rng = mulberry32( seed ); stats.agitation = 0; stats.knock = 0;
			st.eux = 0; st.euy = 1; st.euz = 0;
			sleep( false ); publish();

		},
		teleport() { F.teleport(); },
		[ INNER ]: { x, P, setCount, wake },
	};
	sim.reset( count );
	return sim;

}
