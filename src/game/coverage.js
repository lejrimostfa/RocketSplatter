// How much of a target's surface is painted, from 0 to 1. The target is a
// set of boxes (the mayor's car: its body and its cabin). Their faces are
// cut in square cells: every face but the bottom, and no cell inside
// another box of the set (the body's roof under the cabin). A splat paints
// every cell within its radius, a soapy ball cleans them. The share of
// painted cells is the coverage.
// This counts the logic, not the picture: marks.js draws the splats, and a
// splat drawn there is about the size counted here.
// No three.js: plain numbers, unit tested. Event bus: none (prank.js asks it).

export const COVERAGE_DEFAULTS = {
	cell: 0.1, // m, the side of a cell
	splat: 0.2, // m, the radius a splat paints (marks.js: a 14 to 20 cm core, drawn 1.8 x 1.3 larger on a cover)
};

/** Box colliders (sim/contracts.js, yaw 0) -> centres of their surface cells. */
export function surfaceCells( boxes, cell = COVERAGE_DEFAULTS.cell ) {

	const cells = [];
	const inside = ( p, self ) => boxes.some( ( b ) => b !== self && Math.abs( p.x - b.center.x ) < b.half.x + 1e-3 && Math.abs( p.y - b.center.y ) < b.half.y + 1e-3 && Math.abs( p.z - b.center.z ) < b.half.z + 1e-3 );
	for ( const b of boxes ) {

		const c = b.center, h = b.half;
		// Each face: the fixed axis and its side, the two axes it spans.
		const faces = [ [ 'y', 1, 'x', 'z' ], [ 'x', 1, 'y', 'z' ], [ 'x', - 1, 'y', 'z' ], [ 'z', 1, 'x', 'y' ], [ 'z', - 1, 'x', 'y' ] ];
		for ( const [ fix, side, u, v ] of faces ) {

			const nu = Math.max( 1, Math.round( 2 * h[ u ] / cell ) ), nv = Math.max( 1, Math.round( 2 * h[ v ] / cell ) );
			for ( let i = 0; i < nu; i ++ ) for ( let j = 0; j < nv; j ++ ) {

				const p = { x: 0, y: 0, z: 0 };
				p[ fix ] = c[ fix ] + side * h[ fix ];
				p[ u ] = c[ u ] - h[ u ] + ( i + 0.5 ) * 2 * h[ u ] / nu;
				p[ v ] = c[ v ] - h[ v ] + ( j + 0.5 ) * 2 * h[ v ] / nv;
				if ( ! inside( p, b ) ) cells.push( p );

			}

		}

	}

	return cells;

}

/**
 * @param {object} o
 * @param {object[]} o.boxes  the target's box colliders
 * @param {object} [o.params]
 */
export function createCoverage( { boxes, params = {} } ) {

	const P = { ...COVERAGE_DEFAULTS, ...params };
	const cells = surfaceCells( boxes, P.cell ), painted = new Uint8Array( cells.length );
	let count = 0;
	const set = ( point, r, value ) => {

		const r2 = r * r;
		for ( let i = 0; i < cells.length; i ++ ) {

			const c = cells[ i ];
			if ( painted[ i ] === value || ( c.x - point.x ) ** 2 + ( c.y - point.y ) ** 2 + ( c.z - point.z ) ** 2 > r2 ) continue;
			painted[ i ] = value; count += value ? 1 : - 1;

		}

	};

	return {
		params: P,
		cells: cells.length,
		/** A splat at this point. */
		paint( point, r = P.splat ) { set( point, r, 1 ); },
		/** A soapy ball at this point. */
		wash( point, r ) { set( point, r, 0 ); },
		/** 0 to 1 of the surface. */
		get fraction() { return cells.length ? count / cells.length : 0; },
		reset() { painted.fill( 0 ); count = 0; },
	};

}
