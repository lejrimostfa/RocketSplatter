import { describe, it, expect } from 'vitest';
import { fxValues, joltOf, mosaicSupported } from '../../src/game/camFx.js';

describe( 'the interface through the camera screen', () => {

	it( 'is off at zero and grows with the amount, up to 1.5', () => {

		expect( fxValues( 0 ).on ).toBe( false );
		const one = fxValues( 1 ), most = fxValues( 1.5 );
		expect( one.on ).toBe( true );
		expect( most.edge ).toBeGreaterThan( one.edge );
		expect( fxValues( 9 ) ).toEqual( most );

	} );

	it( 'splits colours more at the edges than in the middle, and stays under 2 px', () => {

		const v = fxValues( 1 );
		expect( v.edge ).toBeGreaterThan( v.centre );
		expect( fxValues( 1.5 ).edge ).toBeLessThan( 2 );

	} );

	it( 'keeps the sharp text above the mosaic', () => {

		expect( fxValues( 1 ).mix ).toBeLessThan( 0.5 );
		expect( fxValues( 1.5 ).mix ).toBeLessThanOrEqual( 0.6 );

	} );

	it( 'jumps to either side, never a jump too small to see, for a moment only', () => {

		expect( joltOf( 0, 0, 5 ) ).toEqual( { x: - 5, ms: 70 } );
		expect( joltOf( 1, 1, 5 ) ).toEqual( { x: 5, ms: 180 } );
		expect( Math.abs( joltOf( 0.5, 0.5, 5 ).x ) ).toBe( 2 );

	} );

	it( 'keeps the mosaic for Chromium: Safari drops the text under an SVG filter', () => {

		expect( mosaicSupported( { userAgentData: { brands: [ { brand: 'Chromium' } ] } } ) ).toBe( true );
		expect( mosaicSupported( { userAgent: 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Chrome/140.0 Safari/537.36' } ) ).toBe( true );
		expect( mosaicSupported( { userAgent: 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15' } ) ).toBe( false );
		expect( mosaicSupported( undefined ) ).toBe( false );

	} );

} );
