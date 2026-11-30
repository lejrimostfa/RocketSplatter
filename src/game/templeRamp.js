// The gallery's ramp as colliders: its three first flights up the east wall
// (room.js RAMP), in steps a walker takes, their balustrades, the columns
// under them, and a barrier at the top landing. Part of templeArch.js, which
// passes its box and cylinder makers `b( id, part, x, z, hx, hz, y0, y1, extra )`
// and `c( id, part, x, z, r, y0, y1 )`, in the gallery's own frame.
//   flight 1   a solid stair against the east wall, from the floor to 4.67 m
//   flight 2   thin decks in the lane beside it, a walker passes under them
//   flight 3   thin decks over flight 1, up to the walls' top (14 m)
// Event bus: none.

import { RAMP, ROOM } from './templeFrame.js';

// The ramp's three first flights up the east wall (room.js RAMP), in steps a walker takes.
export const RAMP_STEPS = 18;
export function ramp( b, c ) {

	const { width: RW, east: E, lane: L, y1: Y1, y2: Y2, end, top: zTop } = RAMP, h = RW / 2, run = 2 * end / RAMP_STEPS, X = ROOM.X;
	const eastX = ( E - h + X ) / 2, eastH = ( X - ( E - h ) ) / 2, rail = ( x0 ) => x0 + 0.11;
	const flights = [
		// name, lane middle, its half width, from z, direction, from y, to y, solid
		[ 'flight1', eastX, eastH, end, - 1, 0, Y1, true ],
		[ 'flight2', L, h, - end, 1, Y1, Y2, false ],
		[ 'flight3', eastX, eastH, end, - 1, Y2, ROOM.H, false ],
	];
	for ( const [ name, x, hx, z0, dir, y0, y1, solid ] of flights ) {

		const rise = ( y1 - y0 ) / RAMP_STEPS, tops = [];
		for ( let k = 1; k <= RAMP_STEPS; k ++ ) {

			const top = y0 + ( k - 0.5 ) * rise, zm = z0 + dir * ( k - 0.5 ) * run;
			tops.push( [ top, zm ] );
			b( `ramp.${name}.${k}`, 'ramp', x, zm, hx, run / 2 + 0.005, solid ? 0 : top - 0.3, top, { walkable: true } );

		}

		// Balustrades in runs of six steps: on the open side, and on both sides of the middle lane.
		const sides = name === 'flight2' ? [ rail( L - h ), L + h - 0.11 ] : [ rail( E - h ) ];
		for ( const rx of sides ) for ( let g = 0; g < RAMP_STEPS; g += 6 ) {

			const a = tops[ g ], z = tops[ g + 5 ];
			b( `ramp.${name}.rail.${rx.toFixed( 2 )}.${g}`, 'rail', rx, ( a[ 1 ] + z[ 1 ] ) / 2, 0.1, ( Math.abs( z[ 1 ] - a[ 1 ] ) + run ) / 2, a[ 0 ] - 0.25, z[ 0 ] + 1.0 );

		}

	}

	// Landings: across both lanes at Y1 (north end) and Y2 (south end), and the top one at 14 m.
	const lx = ( L - h + X ) / 2, lh = ( X - ( L - h ) ) / 2;
	for ( const [ name, y, z0, dir ] of [ [ 'landing1', Y1, - end, - 1 ], [ 'landing2', Y2, end, 1 ] ] ) {

		const zm = z0 + dir * RW / 2;
		b( `ramp.${name}`, 'ramp', lx, zm, lh, RW / 2 + 0.01, y - 0.3, y, { walkable: true } );
		b( `ramp.${name}.railWest`, 'rail', rail( L - h ), zm, 0.1, RW / 2, y - 0.25, y + 1.0 );
		b( `ramp.${name}.railEnd`, 'rail', lx, z0 + dir * ( RW - 0.11 ), lh, 0.1, y - 0.25, y + 1.0 );

	}

	// The slender columns under the middle flight and under the landings' open corners (room.js RAMP_POSTS).
	// They stop under the deck: a step is up to half a rise under the flight's slope.
	const post = ( id, x, z, y ) => c( `ramp.post.${id}`, 'post', x, z, 0.3, 0, y - 0.35 );
	[ 0.12, 0.34, 0.56, 0.78, 0.97 ].forEach( ( u, i ) => post( `flight2.${i}`, L, - end + 2 * end * u, Y1 + ( Y2 - Y1 ) * u ) );
	const px = ( E + L ) / 2 - ( ( E - L ) / 2 + h ) + 0.3;
	for ( const [ name, y, z0, dir ] of [ [ 'landing1', Y1, - end, - 1 ], [ 'landing2', Y2, end, 1 ] ] ) for ( const [ k, off ] of [ [ 'outer', RW - 0.3 ], [ 'inner', 0.2 ] ] ) post( `${name}.${k}`, px, z0 + dir * off, y );

	const zm = ( - end + zTop ) / 2, zl = ( end + zTop ) / 2;
	b( 'ramp.landing3', 'ramp', eastX, zm, eastH, Math.abs( zl ) + 0.01, ROOM.H - 0.3, ROOM.H, { walkable: true } );
	// The spiral up the pyramid stays decor: a barrier closes the top landing on its west and north sides.
	b( 'ramp.landing3.barrierWest', 'rail', E - h - 0.1, ( - end + 0.1 - X ) / 2, 0.1, ( X - end + 0.1 ) / 2, ROOM.H - 0.25, ROOM.H + 2 );
	b( 'ramp.landing3.barrierNorth', 'rail', eastX, zTop + 0.1, eastH, 0.1, ROOM.H - 0.25, ROOM.H + 2 );

}
