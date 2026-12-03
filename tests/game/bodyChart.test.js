// The body drawing of the elements HUD (src/game/bodyChart.js).
import { describe, it, expect } from 'vitest';
import { FIGURE, FRAME, chartCells, chartOutline } from '../../src/game/bodyChart.js';

const NU = 16, NV = 8;
// One painted cell of a part, at the angle `around` and the height `along`.
function cell( part, around, along, color = 0xff0000 ) {

	const colors = new Uint32Array( NU * NV );
	const u = Math.floor( ( around + Math.PI ) / ( 2 * Math.PI ) * NU ), v = Math.floor( along * NV );
	colors[ v * NU + u ] = color;
	return { [ part ]: { nU: NU, nV: NV, colors } };

}
const mid = ( c, i ) => c.points.reduce( ( s, p ) => s + p[ i ], 0 ) / c.points.length;
// Even-odd test of a point in a polygon.
function inside( [ x, y ], poly ) {

	let on = false;
	for ( let i = 0, j = poly.length - 1; i < poly.length; j = i ++ ) {

		const [ xi, yi ] = poly[ i ], [ xj, yj ] = poly[ j ];
		if ( ( yi > y ) !== ( yj > y ) && x < ( xj - xi ) * ( y - yi ) / ( yj - yi ) + xi ) on = ! on;

	}

	return on;

}
const outlineOf = ( part ) => chartOutline().find( ( o ) => o.part === part ).points;

describe( 'chartOutline', () => {

	it( 'draws one figure: a head, a neck, a trunk, two arms and two legs', () => {

		expect( chartOutline().map( ( o ) => o.part ).sort() ).toEqual( [ 'armL', 'armR', 'head', 'legL', 'legR', 'neck', 'torso' ] );

	} );

	it( 'turns every outline the same way, so that their union can be filled at once', () => {

		for ( const o of chartOutline() ) {

			let area = 0;
			for ( let i = 0, j = o.points.length - 1; i < o.points.length; j = i ++ ) area += o.points[ j ][ 0 ] * o.points[ i ][ 1 ] - o.points[ i ][ 0 ] * o.points[ j ][ 1 ];
			expect( area ).toBeGreaterThan( 0 );

		}

	} );

	it( 'stays in the 0..1 box and inside the square', () => {

		const q = FRAME.square;
		for ( const o of chartOutline() ) for ( const [ x, y ] of o.points ) {

			expect( x ).toBeGreaterThanOrEqual( q.x ); expect( x ).toBeLessThanOrEqual( q.x + q.w );
			expect( y ).toBeGreaterThanOrEqual( q.y ); expect( y ).toBeLessThanOrEqual( q.y + q.h );

		}

	} );

	it( 'is the same on both sides', () => {

		const xs = ( part ) => outlineOf( part ).map( ( p ) => p[ 0 ] );
		expect( Math.max( ...xs( 'armL' ) ) - 0.5 ).toBeCloseTo( 0.5 - Math.min( ...xs( 'armR' ) ), 6 );
		expect( Math.max( ...xs( 'legL' ) ) - 0.5 ).toBeCloseTo( 0.5 - Math.min( ...xs( 'legR' ) ), 6 );

	} );

	it( 'has the arms out level and the legs apart', () => {

		expect( FIGURE.armL.a[ 1 ] ).toBe( FIGURE.armL.b[ 1 ] );
		expect( FIGURE.armL.b[ 0 ] ).toBeGreaterThan( 0.85 );
		expect( FIGURE.legL.b[ 0 ] ).toBeGreaterThan( FIGURE.legL.a[ 0 ] );

	} );

} );

describe( 'chartCells', () => {

	it( 'puts a cell of the trunk inside the trunk, with its colour', () => {

		const c = chartCells( cell( 'torso', 0.05, 0.5 ) );
		expect( c ).toHaveLength( 1 );
		expect( c[ 0 ].color ).toBe( 0xff0000 );
		expect( inside( [ mid( c[ 0 ], 0 ), mid( c[ 0 ], 1 ) ], outlineOf( 'torso' ) ) ).toBe( true );

	} );

	it( 'shows a cell of the back at the same place as the cell of the front', () => {

		const front = chartCells( cell( 'torso', 0.3125 * Math.PI, 0.5 ) )[ 0 ], back = chartCells( cell( 'torso', 0.6875 * Math.PI, 0.5 ) )[ 0 ]; // two cell centres, mirrored front to back
		expect( mid( back, 0 ) ).toBeCloseTo( mid( front, 0 ), 6 );
		expect( mid( back, 1 ) ).toBeCloseTo( mid( front, 1 ), 6 );

	} );

	it( 'shows the left of the body on the right of the picture', () => {

		expect( mid( chartCells( cell( 'torso', Math.PI / 4, 0.5 ) )[ 0 ], 0 ) ).toBeGreaterThan( 0.5 );
		expect( mid( chartCells( cell( 'torso', - Math.PI / 4, 0.5 ) )[ 0 ], 0 ) ).toBeLessThan( 0.5 );
		expect( mid( chartCells( cell( 'armL', 0, 0.5 ) )[ 0 ], 0 ) ).toBeGreaterThan( 0.5 );
		expect( mid( chartCells( cell( 'legR', 0, 0.5 ) )[ 0 ], 0 ) ).toBeLessThan( 0.5 );

	} );

	it( 'runs the trunk up from the hips and the limbs away from the trunk', () => {

		const y = ( part, along ) => mid( chartCells( cell( part, 0, along ) )[ 0 ], 1 ), x = ( part, along ) => mid( chartCells( cell( part, 0, along ) )[ 0 ], 0 );
		expect( y( 'torso', 0.95 ) ).toBeLessThan( y( 'torso', 0.05 ) );
		expect( y( 'head', 0.95 ) ).toBeLessThan( y( 'head', 0.05 ) );
		expect( y( 'legL', 0.95 ) ).toBeGreaterThan( y( 'legL', 0.05 ) );
		expect( x( 'armL', 0.95 ) ).toBeGreaterThan( x( 'armL', 0.05 ) );
		expect( x( 'armR', 0.95 ) ).toBeLessThan( x( 'armR', 0.05 ) );

	} );

	it( 'keeps the outer side of a raised arm on top', () => {

		// The outer side of the left arm is the body's left: with the arm out, it is the top.
		const top = chartCells( cell( 'armL', Math.PI / 2 - 0.1, 0.5 ) )[ 0 ], under = chartCells( cell( 'armL', - Math.PI / 2 + 0.1, 0.5 ) )[ 0 ];
		expect( mid( top, 1 ) ).toBeLessThan( mid( under, 1 ) );

	} );

	it( 'keeps every cell of a limb inside its outline', () => {

		for ( const part of [ 'torso', 'armL', 'armR', 'legL', 'legR' ] ) {

			const colors = new Uint32Array( NU * NV ).fill( 0x00ff00 );
			const poly = outlineOf( part );
			for ( const c of chartCells( { [ part ]: { nU: NU, nV: NV, colors } } ) ) expect( inside( [ mid( c, 0 ), mid( c, 1 ) ], poly ) ).toBe( true );

		}

	} );

	it( 'paints the mask and the pack though they have no outline, and skips unknown parts', () => {

		expect( chartCells( cell( 'mask', 0, 0.5 ) ) ).toHaveLength( 1 );
		expect( chartCells( cell( 'pack', 0, 0.5 ) ) ).toHaveLength( 1 );
		expect( chartCells( cell( 'tail', 0, 0.5 ) ) ).toHaveLength( 0 );
		expect( chartCells( {} ) ).toHaveLength( 0 );

	} );

} );
