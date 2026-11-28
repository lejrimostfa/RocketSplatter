import { describe, it, expect } from 'vitest';
import { ballHalfAngle, ballWidthScale, pixelsPerRadian, BASE, KNEE_ANGLE, MIN_PIXELS } from '../../src/game/ballSize.js';

const r = 0.0085, ppr = pixelsPerRadian( 72, 1080 );
const pixels = ( d ) => 2 * ballHalfAngle( d, r, ppr ) * ppr;

describe( 'drawn size of a ball in flight', () => {

	it( 'follows true perspective up close', () => {

		expect( ballWidthScale( 1, r, ppr ) ).toBeCloseTo( BASE, 6 );
		expect( ballHalfAngle( 1, r, ppr ) ).toBeCloseTo( BASE * r, 6 );

	} );

	it( 'has no jump at the knee', () => {

		const knee = BASE * r / KNEE_ANGLE;
		expect( ballHalfAngle( knee * 0.999, r, ppr ) ).toBeCloseTo( ballHalfAngle( knee * 1.001, r, ppr ), 4 );

	} );

	it( 'gets smaller on screen as it flies away, until the floor', () => {

		const sizes = [ 2, 4, 6, 8, 12, 16 ].map( pixels );
		for ( let i = 1; i < sizes.length; i ++ ) expect( sizes[ i ], `step ${ i }` ).toBeLessThan( sizes[ i - 1 ] * 0.95 );
		expect( pixels( 12 ) / pixels( 3.2 ) ).toBeLessThan( 0.6 );

	} );

	it( 'never goes below the pixel floor', () => {

		for ( const d of [ 20, 40, 80, 150 ] ) expect( pixels( d ) ).toBeGreaterThanOrEqual( MIN_PIXELS - 1e-9 );
		expect( pixels( 150 ) ).toBeCloseTo( MIN_PIXELS, 6 );

	} );

	it( 'is never drawn thinner than the real ball', () => {

		for ( const d of [ 0.2, 1, 5, 30, 100 ] ) expect( ballWidthScale( d, r, ppr ) ).toBeGreaterThanOrEqual( 1 );

	} );

	it( 'keeps the floor in pixels when the view zooms or shrinks', () => {

		const zoom = pixelsPerRadian( 48, 1080 ), small = pixelsPerRadian( 72, 480 );
		expect( 2 * ballHalfAngle( 150, r, zoom ) * zoom ).toBeCloseTo( MIN_PIXELS, 6 );
		expect( 2 * ballHalfAngle( 150, r, small ) * small ).toBeCloseTo( MIN_PIXELS, 6 );

	} );

} );
