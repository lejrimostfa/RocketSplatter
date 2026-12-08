// Water on the inside of the visor, as plain state: no GPU here, unit tested.
//   fog      warm breath condenses on the cold plastic. It follows the exertion,
//            a few seconds late on the way up and slowly on the way down. Each
//            breath out puffs it up a little, each breath in lets it back.
//   drops    where the fog is thick (edges, bottom), it gathers into drops.
//            They grow while the fog lasts, merge when they touch (volume kept),
//            and past a size they run down, faster the bigger they are, wander
//            a little sideways, and leave a few beads behind
//   trails   a running drop clears the fog behind it. The fog grows back over
//            the trail, faster when the breath is hard. A grid of clearance.
//   wipe     the glove pushes the drops off and clears the fog under it
// Coordinates: screen uv, x to the right, y down, 0..1. Radii in screen heights.
// visorWaterView.js draws it, post.js shows it. Event bus: none, visor.js owns it.

import { inFlatFrame } from './maskFrame.js';

export const VISOR_WATER = {
	fogMax: 0.78, fogUp: 0.25, fogDown: 0.07, // the cap, then rates per second toward the target
	fogPerExertion: 1.1, airClears: 0.08, // target = exertion x this, less the air of the run
	puff: 0.1, // fog of one breath out at full exertion
	maxDrops: 48, condense: 7, condenseFrom: 0.25, // drops a second at full fog, from this fog
	r0: 0.003, r0Spread: 0.004, grow: 0.0016, // a new drop's radius, its growth per second in full fog
	dry: 0.0003, // radius lost per second once the fog is gone
	rRun: 0.014, rMax: 0.03, runSpeed: 0.45, // runs past rRun, at runSpeed screens a second at rMax
	bead: 0.05, beadShare: 0.25, // a running drop leaves a bead every this distance, of this share of its radius
	grid: [ 192, 108 ], regrow: [ 0.04, 0.15 ], // trail clearance per second, rested and out of breath
};

// Fog density where the shader draws it, without its noise: thick at the sides and the bottom.
export function fogAt( fog, x, y ) {

	const cx = x - 0.5, cy = y - 0.5;
	const edge = Math.max( Math.abs( cx ) * 1.7, cy * 1.5 + 0.35 );
	const lo = 1.25 - fog * 1.5, hi = 1.5 - fog * 1.2;
	const t = Math.min( 1, Math.max( 0, ( edge - lo ) / ( hi - lo ) ) );
	return t * t * ( 3 - 2 * t );

}

// A small seeded generator, so tests and captures repeat.
export function mulberry32( seed ) {

	let a = seed >>> 0;
	return () => { a = ( a + 0x6D2B79F5 ) >>> 0; let t = a; t = Math.imul( t ^ ( t >>> 15 ), t | 1 ); t ^= t + Math.imul( t ^ ( t >>> 7 ), t | 61 ); return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296; };

}

export function createVisorWater( P = VISOR_WATER, random = mulberry32( 7 ) ) {

	const [ GW, GH ] = P.grid;
	const clear = new Float32Array( GW * GH ); // 0: fog as drawn, 1: wiped clean
	const drops = []; // { x, y, r, vy, wander, since }
	const state = { fog: 0, base: 0, breath: 0, drops, clear, aspect: 16 / 9, dirty: true };
	let spawn = 0;

	const cell = ( x, y ) => Math.min( GW - 1, Math.max( 0, Math.floor( x * GW ) ) ) + Math.min( GH - 1, Math.max( 0, Math.floor( y * GH ) ) ) * GW;
	const clearAt = ( x, y ) => clear[ cell( x, y ) ];
	const inside = ( x, y ) => ! inFlatFrame( x - 0.5, y - 0.5 );

	// Clears a disc of the grid: radius in screen heights.
	function stamp( x, y, r, amount = 1 ) {

		const rx = r / state.aspect;
		for ( let j = Math.floor( ( y - r ) * GH ); j <= Math.ceil( ( y + r ) * GH ); j ++ ) for ( let i = Math.floor( ( x - rx ) * GW ); i <= Math.ceil( ( x + rx ) * GW ); i ++ ) {

			if ( i < 0 || j < 0 || i >= GW || j >= GH ) continue;
			const dx = ( ( i + 0.5 ) / GW - x ) * state.aspect, dy = ( j + 0.5 ) / GH - y;
			if ( dx * dx + dy * dy > r * r ) continue;
			const k = i + j * GW;
			clear[ k ] = Math.max( clear[ k ], amount );

		}

		state.dirty = true;

	}

	function add( x, y, r, since = 0 ) { if ( drops.length < P.maxDrops ) drops.push( { x, y, r, vy: 0, wander: 0, since } ); }

	function condense( dt ) {

		if ( state.base < P.condenseFrom ) { spawn = 0; return; }
		spawn += P.condense * ( state.base - P.condenseFrom ) / ( P.fogMax - P.condenseFrom ) * dt;
		while ( spawn >= 1 ) {

			spawn -= 1;
			// Where the fog is: tries spread over the opening, kept in proportion to the fog there.
			for ( let tries = 0; tries < 8; tries ++ ) {

				const x = 0.06 + random() * 0.88, y = 0.06 + random() * 0.88;
				if ( ! inside( x, y ) ) continue;
				if ( random() > fogAt( state.base, x, y ) * ( 1 - clearAt( x, y ) ) ) continue;
				add( x, y, P.r0 + random() * P.r0Spread );
				break;

			}

		}

	}

	// Two drops that touch become one, where the bigger one was, with both volumes.
	function merge() {

		for ( let i = 0; i < drops.length; i ++ ) for ( let j = i + 1; j < drops.length; j ++ ) {

			const a = drops[ i ], b = drops[ j ];
			const dx = ( a.x - b.x ) * state.aspect, dy = a.y - b.y, rr = a.r + b.r;
			if ( dx * dx + dy * dy > rr * rr * 0.8 ) continue;
			const va = a.r ** 3, vb = b.r ** 3, big = va >= vb ? a : b;
			a.x = big.x + ( ( va >= vb ? b.x : a.x ) - big.x ) * Math.min( va, vb ) / ( va + vb );
			a.y = Math.max( a.y, b.y ); a.vy = Math.max( a.vy, b.vy ); a.since = Math.max( a.since, b.since );
			a.r = Math.cbrt( va + vb );
			drops.splice( j, 1 ); j = i;

		}

	}

	return {
		state, P,
		/** mover: { exertion, speed }. aspect: the picture's width over its height. */
		update( dt, mover, aspect = state.aspect ) {

			state.aspect = aspect;
			const ex = mover.exertion ?? 0;
			// The fog follows the breath: up in seconds, down slowly.
			const want = Math.min( P.fogMax, Math.max( 0, ex * P.fogPerExertion - P.airClears * Math.min( 1, ( mover.speed ?? 0 ) / 6 ) ) );
			state.base += ( want - state.base ) * Math.min( 1, dt * ( want > state.base ? P.fogUp : P.fogDown ) );
			state.breath += dt * ( 0.24 + 0.75 * ex ) * Math.PI * 2;
			const out = Math.max( 0, Math.sin( state.breath ) );
			state.fog = Math.min( 1, state.base + P.puff * ex * out * out );

			condense( dt );
			for ( let i = drops.length - 1; i >= 0; i -- ) {

				const d = drops[ i ];
				// Fed by the fog around it.
				d.r = Math.min( P.rMax, d.r + P.grow * fogAt( state.base, d.x, d.y ) * ( 1 - clearAt( d.x, d.y ) ) * dt );
				// Dried by the air once the breath is calm.
				if ( state.base < P.condenseFrom ) d.r -= P.dry * ( 1 - state.base / P.condenseFrom ) * dt;
				if ( d.r < P.r0 * 0.5 ) { drops.splice( i, 1 ); continue; }
				if ( d.r > P.rRun ) {

					// Heavy enough to run: faster the heavier, sideways at random.
					const want = P.runSpeed * Math.min( 1, ( d.r - P.rRun ) / ( P.rMax - P.rRun ) + 0.15 );
					d.vy += ( want - d.vy ) * Math.min( 1, dt * 4 );
					d.wander += ( ( random() - 0.5 ) * 0.6 - d.wander ) * Math.min( 1, dt * 3 );
					const y0 = d.y;
					d.y += d.vy * dt; d.x += d.wander * d.vy * dt / state.aspect;
					d.since += d.y - y0;
					stamp( d.x, d.y - d.r * 0.5, d.r * 0.8 );
					if ( d.since > P.bead ) {

						// A bead stays behind, taken from the drop.
						d.since = 0;
						const rb = d.r * P.beadShare;
						d.r = Math.cbrt( Math.max( 0, d.r ** 3 - rb ** 3 ) );
						add( d.x, d.y - d.r * 1.6, rb, - 1 );

					}

				} else d.vy = Math.max( 0, d.vy - dt * 2 );
				if ( d.y - d.r > 1 || ! inside( d.x, Math.min( 0.99, d.y ) ) && d.y > 0.7 ) drops.splice( i, 1 );

			}

			merge();
			// The breath fogs the trails over again.
			const back = ( P.regrow[ 0 ] + ( P.regrow[ 1 ] - P.regrow[ 0 ] ) * ex ) * dt;
			let any = false;
			for ( let k = 0; k < clear.length; k ++ ) if ( clear[ k ] > 0 ) { clear[ k ] = Math.max( 0, clear[ k ] - back ); any = true; }
			if ( any ) state.dirty = true;

		},
		// The glove: a band centred on x, y (screen uv), half widths hx and hy, its edges soft
		// and wavy as the paint's wipe in visor.js draws them.
		wipe( x, y, hx = 0.11, hy = 0.27 ) {

			const soft = ( e, edge, w ) => { const t = Math.min( 1, Math.max( 0, ( edge - e ) / w ) ); return t * t * ( 3 - 2 * t ); };
			const under = ( px, py ) => soft( Math.abs( px - x ), hx, 0.05 ) * soft( Math.abs( py - y + Math.sin( px * 5 ) * 0.05 ), hy, 0.07 );
			for ( let i = drops.length - 1; i >= 0; i -- ) if ( under( drops[ i ].x, drops[ i ].y ) > 0.5 ) drops.splice( i, 1 );
			for ( let j = Math.max( 0, Math.floor( ( y - hy - 0.06 ) * GH ) ); j < Math.min( GH, Math.ceil( ( y + hy + 0.06 ) * GH ) ); j ++ )
				for ( let i = Math.max( 0, Math.floor( ( x - hx ) * GW ) ); i < Math.min( GW, Math.ceil( ( x + hx ) * GW ) ); i ++ ) {

					const k = i + j * GW;
					clear[ k ] = Math.max( clear[ k ], under( ( i + 0.5 ) / GW, ( j + 0.5 ) / GH ) );

				}

			state.dirty = true;

		},
		reset() { drops.length = 0; clear.fill( 0 ); state.fog = state.base = 0; spawn = 0; state.dirty = true; },
		stamp, clearAt,
	};

}
