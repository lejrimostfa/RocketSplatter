// The body drawing of the elements HUD (src/game/bodyChart.js).
import { describe, it, expect } from 'vitest';
import { CHART, chartRects, chartOutline } from '../../src/game/bodyChart.js';

const NU = 16, NV = 8;
// One painted cell of a part, at the angle `around` and the height `along`.
function cell( part, around, along, color = 0xff0000 ) {

	const colors = new Uint32Array( NU * NV );
	const u = Math.floor( ( around + Math.PI ) / ( 2 * Math.PI ) * NU ), v = Math.floor( along * NV );
	colors[ v * NU + u ] = color;
	return { [ part ]: { nU: NU, nV: NV, colors } };

}
const inside = ( r, b ) => r.x >= b.x - 1e-9 && r.y >= b.y - 1e-9 && r.x + r.w <= b.x + b.w + 1e-9 && r.y + r.h <= b.y + b.h + 1e-9;
const mid = ( r ) => r.x + r.w / 2;

describe( 'chartRects', () => {

	it( 'puts a front cell of the torso in the front torso rectangle only', () => {

		const parts = cell( 'torso', 0.05, 0.5 );
		const f = chartRects( parts, 'front' );
		expect( f ).toHaveLength( 1 );
		expect( inside( f[ 0 ], CHART.front.torso ) ).toBe( true );
		expect( f[ 0 ].color ).toBe( 0xff0000 );
		expect( chartRects( parts, 'back' ) ).toHaveLength( 0 );

	} );

	it( 'puts a back cell of the torso in the back view only', () => {

		const parts = cell( 'torso', Math.PI - 0.1, 0.5 );
		expect( chartRects( parts, 'front' ) ).toHaveLength( 0 );
		const b = chartRects( parts, 'back' );
		expect( b ).toHaveLength( 1 );
		expect( inside( b[ 0 ], CHART.back.torso ) ).toBe( true );

	} );

	it( 'mirrors left and right between the views', () => {

		const left = cell( 'torso', Math.PI / 4, 0.5 );
		const fl = chartRects( left, 'front' )[ 0 ];
		expect( mid( fl ) ).toBeGreaterThan( 0.5 );
		// The same side of the body, seen from behind, is on the left of the picture.
		const bl = chartRects( cell( 'torso', 3 * Math.PI / 4, 0.5 ), 'back' )[ 0 ];
		expect( mid( bl ) ).toBeLessThan( 0.5 );
		const fr = chartRects( cell( 'torso', - Math.PI / 4, 0.5 ), 'front' )[ 0 ];
		expect( mid( fr ) ).toBeLessThan( 0.5 );
		expect( CHART.front.armL.x ).toBeGreaterThan( 0.5 );
		expect( CHART.back.armL.x ).toBeLessThan( 0.5 );

	} );

	it( 'draws a leg cell with along near 1 near the bottom of the leg', () => {

		const r = chartRects( cell( 'legL', 0, 0.95 ), 'front' )[ 0 ], leg = CHART.front.legL;
		expect( r.y + r.h / 2 ).toBeGreaterThan( leg.y + leg.h * 0.85 );
		const top = chartRects( cell( 'legL', 0, 0.05 ), 'front' )[ 0 ];
		expect( top.y ).toBeLessThan( leg.y + leg.h * 0.15 );

	} );

	it( 'draws a head cell near the chin at the bottom of the head', () => {

		const r = chartRects( cell( 'head', 0, 0.05 ), 'front' )[ 0 ], head = CHART.front.head;
		expect( r.y + r.h / 2 ).toBeGreaterThan( head.y + head.h * 0.7 );

	} );

	it( 'shows the mask only in front and the pack only in back', () => {

		expect( chartRects( cell( 'mask', 0, 0.5 ), 'front' ) ).toHaveLength( 1 );
		expect( chartRects( cell( 'mask', Math.PI - 0.1, 0.5 ), 'back' ) ).toHaveLength( 0 );
		expect( chartRects( cell( 'pack', Math.PI - 0.1, 0.5 ), 'back' ) ).toHaveLength( 1 );
		expect( chartRects( cell( 'pack', 0, 0.5 ), 'front' ) ).toHaveLength( 0 );
		expect( CHART.front.pack ).toBeUndefined();
		expect( CHART.back.mask ).toBeUndefined();

	} );

} );

describe( 'chartOutline', () => {

	it( 'keeps every rectangle inside 0..1', () => {

		for ( const view of [ 'front', 'back' ] ) {

			const o = chartOutline( view );
			expect( o.length ).toBeGreaterThanOrEqual( 7 );
			for ( const r of o ) expect( inside( r, { x: 0, y: 0, w: 1, h: 1 } ) ).toBe( true );

		}

	} );

	it( 'lists the mask in front and the pack in back', () => {

		expect( chartOutline( 'front' ).map( ( r ) => r.part ) ).toContain( 'mask' );
		expect( chartOutline( 'back' ).map( ( r ) => r.part ) ).toContain( 'pack' );
		expect( chartOutline( 'front' ).map( ( r ) => r.part ) ).not.toContain( 'pack' );

	} );

} );
