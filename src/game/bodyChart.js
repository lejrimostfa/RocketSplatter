// A flat drawing of a body for the elements HUD: one figure, arms out and
// legs apart, as in Leonardo's drawing of a man in a circle and a square.
// Pure maths: no DOM, no three.js. It gives the outline of each part and
// turns the painted cells of a body (bodyChanged.parts, see core/bus.js)
// into four-cornered patches, all in a 0..1 box. y goes down.
// One view only: a cell on the back lands where the same cell on the front
// would. We look at the body: his left arm is on the right of the picture.
// Event bus: none.

// A part is a band from a to b (along 0 to 1), half as wide as wa at a and wb at b.
// `hangs`: along runs away from the trunk (arms, legs). `round`: the end at b is rounded.
// `line: false`: the part is painted but has no outline of its own (it lies on another).
export const FIGURE = {
	head: { a: [ 0.5, 0.2 ], b: [ 0.5, 0.07 ], wa: 0.062, wb: 0.062, oval: true },
	mask: { a: [ 0.5, 0.165 ], b: [ 0.5, 0.11 ], wa: 0.04, wb: 0.04, line: false },
	neck: { a: [ 0.5, 0.25 ], b: [ 0.5, 0.19 ], wa: 0.026, wb: 0.026, cells: false },
	torso: { a: [ 0.5, 0.56 ], b: [ 0.5, 0.235 ], wa: 0.07, wb: 0.095 },
	pack: { a: [ 0.5, 0.42 ], b: [ 0.5, 0.29 ], wa: 0.06, wb: 0.06, line: false },
	armL: { a: [ 0.575, 0.27 ], b: [ 0.92, 0.27 ], wa: 0.032, wb: 0.022, hangs: true, round: true },
	armR: { a: [ 0.425, 0.27 ], b: [ 0.08, 0.27 ], wa: 0.032, wb: 0.022, hangs: true, round: true },
	legL: { a: [ 0.54, 0.53 ], b: [ 0.655, 0.93 ], wa: 0.045, wb: 0.028, hangs: true, round: true },
	legR: { a: [ 0.46, 0.53 ], b: [ 0.345, 0.93 ], wa: 0.045, wb: 0.028, hangs: true, round: true },
};

/** The circle and the square round the figure, in the 0..1 box. */
export const FRAME = { circle: { x: 0.5, y: 0.5, r: 0.47 }, square: { x: 0.05, y: 0.05, w: 0.9, h: 0.91 } };

// The frame of a part: its start, its direction, its length, and the side
// the body's left is on (sin( around ) = +1).
function frameOf( p ) {

	const dx = p.b[ 0 ] - p.a[ 0 ], dy = p.b[ 1 ] - p.a[ 1 ], len = Math.hypot( dx, dy ), ux = dx / len, uy = dy / len;
	const s = p.hangs ? 1 : - 1;
	return { ux, uy, len, nx: s * uy, ny: - s * ux };

}

// The point at `along` the part and `across` it, across in half-widths (-1 to 1).
function at( p, f, along, across ) {

	const w = ( p.wa + ( p.wb - p.wa ) * along ) * across;
	return [ p.a[ 0 ] + f.ux * f.len * along + f.nx * w, p.a[ 1 ] + f.uy * f.len * along + f.ny * w ];

}

/** The outline of each part, as closed polygons [ { part, points: [ [ x, y ], ... ] } ]. Their union is the body. */
export function chartOutline() {

	const out = [];
	for ( const part in FIGURE ) {

		const p = FIGURE[ part ];
		if ( p.line === false ) continue;
		const f = frameOf( p ), points = [];
		if ( p.oval ) {

			const cx = ( p.a[ 0 ] + p.b[ 0 ] ) / 2, cy = ( p.a[ 1 ] + p.b[ 1 ] ) / 2;
			for ( let i = 0; i < 24; i ++ ) { const t = i / 24 * 2 * Math.PI; points.push( [ cx + Math.cos( t ) * p.wa, cy + Math.sin( t ) * f.len / 2 ] ); }

		} else {

			points.push( at( p, f, 0, - 1 ), at( p, f, 1, - 1 ) );
			// A hand or a foot: half a circle round the end.
			if ( p.round ) for ( let i = 1; i < 8; i ++ ) { const t = i / 8 * Math.PI; points.push( [ p.b[ 0 ] + ( - f.nx * Math.cos( t ) + f.ux * Math.sin( t ) ) * p.wb, p.b[ 1 ] + ( - f.ny * Math.cos( t ) + f.uy * Math.sin( t ) ) * p.wb ] ); }
			points.push( at( p, f, 1, 1 ), at( p, f, 0, 1 ) );

		}

		// Every outline turns the same way, so that filling them all at once fills their union.
		let area = 0;
		for ( let i = 0, j = points.length - 1; i < points.length; j = i ++ ) area += points[ j ][ 0 ] * points[ i ][ 1 ] - points[ i ][ 0 ] * points[ j ][ 1 ];
		if ( area < 0 ) points.reverse();
		out.push( { part, points } );

	}

	return out;

}

/** The painted cells, as [ { part, points: four corners, color } ] in the 0..1 box. */
export function chartCells( parts ) {

	const out = [];
	for ( const part in parts ) {

		const p = FIGURE[ part ], cells = parts[ part ];
		if ( ! p || ! cells || p.cells === false ) continue;
		const f = frameOf( p ), { nU, nV, colors } = cells;
		for ( let v = 0; v < nV; v ++ ) {

			const t0 = v / nV, t1 = ( v + 1 ) / nV;
			for ( let u = 0; u < nU; u ++ ) {

				const color = colors[ v * nU + u ];
				if ( ! color ) continue;
				const around = ( u + 0.5 ) / nU * 2 * Math.PI - Math.PI;
				// Across: sin( around ) is +1 at the body's left. Front and back fold onto the same picture.
				const c = Math.sin( around );
				// A cell on the side of the body is seen thin, but never thinner than a third.
				const half = Math.max( Math.PI / nU * Math.abs( Math.cos( around ) ), 1 / nU / 3 );
				const s0 = Math.max( - 1, c - half ), s1 = Math.min( 1, c + half );
				out.push( { part, color, points: [ at( p, f, t0, s0 ), at( p, f, t1, s0 ), at( p, f, t1, s1 ), at( p, f, t0, s1 ) ] } );

			}

		}

	}

	return out;

}
