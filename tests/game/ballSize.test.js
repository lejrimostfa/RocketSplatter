import { describe, it, expect } from 'vitest';
import { ballHalfAngle, ballWidthScale, pixelsPerRadian, BASE, TEMPLE, MIN_PIXELS, FAR, NEAR_GAIN } from '../../src/game/ballSize.js';

const r = 0.0085, ppr = pixelsPerRadian( 72, 1350 );
const pixels = ( d, k = ppr ) => 2 * ballHalfAngle( d, r, k ) * k;

describe( 'drawn size of a ball in flight', () => {

	it( 'follows true perspective up close', () => {

		expect( ballWidthScale( 0.5, r, ppr ) ).toBeCloseTo( BASE, 6 );
		expect( ballHalfAngle( 0.5, r, ppr ) ).toBeCloseTo( BASE * r / 0.5, 6 );

	} );

	it( 'falls back to true perspective without a view', () => {

		expect( ballWidthScale( 30, r, 0 ) ).toBeCloseTo( BASE, 6 );

	} );

	it( 'gets smaller on screen as it flies away', () => {

		const sizes = [ 5, 8, 12, 18, 27, 40 ].map( ( d ) => pixels( d ) );
		for ( let i = 1; i < sizes.length; i ++ ) expect( sizes[ i ], `step ${ i }` ).toBeLessThan( sizes[ i - 1 ] * 0.92 );
		expect( pixels( FAR ) / pixels( 5 ) ).toBeCloseTo( 1 / NEAR_GAIN, 6 );

	} );

	it( 'never grows with distance, and has no jump', () => {

		let last = pixels( 0.2 );
		for ( let d = 0.2 * 1.01; d < 120; d *= 1.01 ) {

			const now = pixels( d );
			expect( now, `at ${ d.toFixed( 2 ) } m` ).toBeLessThanOrEqual( last + 1e-9 );
			expect( now / last, `at ${ d.toFixed( 2 ) } m` ).toBeGreaterThan( 0.98 );
			last = now;

		}

	} );

	it( 'never goes below the pixel floor', () => {

		for ( const d of [ 20, 40, 80, 150 ] ) expect( pixels( d ) ).toBeGreaterThanOrEqual( MIN_PIXELS - 1e-9 );
		expect( pixels( 150 ) ).toBeCloseTo( MIN_PIXELS, 6 );

	} );

	it( 'is never drawn thinner than the real ball', () => {

		for ( const d of [ 0.2, 1, 5, 30, 100 ] ) expect( ballWidthScale( d, r, ppr ) ).toBeGreaterThanOrEqual( 1 );

	} );

	it( 'keeps the floor in pixels when the view zooms or shrinks', () => {

		const zoom = pixelsPerRadian( 48, 1350 ), small = pixelsPerRadian( 72, 600 );
		expect( pixels( 150, zoom ) ).toBeCloseTo( MIN_PIXELS, 6 );
		expect( pixels( 150, small ) ).toBeCloseTo( MIN_PIXELS, 6 );

	} );

	it( 'draws far balls smaller with the temple floor, and still shrinks with distance', () => {

		const t = ( d ) => 2 * ballHalfAngle( d, r, ppr, TEMPLE ) * ppr;
		expect( t( 150 ) ).toBeCloseTo( TEMPLE.minPixels, 6 );
		for ( const d of [ 10, 25, 45 ] ) expect( t( d ) ).toBeLessThan( pixels( d ) );
		expect( t( 5 ) ).toBeGreaterThan( t( 40 ) );

	} );

} );
