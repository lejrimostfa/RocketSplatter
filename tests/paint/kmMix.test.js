import { describe, it, expect } from 'vitest';
import { kmMixRGB } from '../../src/paint/stamp.js';

describe( 'paints mixed as pigments', () => {

	it( 'yellow on blue gives green, not grey', () => {

		const [ r, g, b ] = kmMixRGB( [ 0.95, 0.8, 0.08 ], [ 0.12, 0.35, 0.85 ], 0.5 );
		expect( g ).toBeGreaterThan( r );
		expect( g ).toBeGreaterThan( b );

	} );

	it( 'red on blue gives a purple, darker than both', () => {

		const red = [ 0.85, 0.12, 0.1 ], blue = [ 0.12, 0.25, 0.85 ];
		const m = kmMixRGB( red, blue, 0.5 );
		expect( m[ 0 ] ).toBeGreaterThan( m[ 1 ] );
		expect( m[ 2 ] ).toBeGreaterThan( m[ 1 ] );
		const lum = ( c ) => 0.2126 * c[ 0 ] + 0.7152 * c[ 1 ] + 0.0722 * c[ 2 ];
		expect( lum( m ) ).toBeLessThan( Math.max( lum( red ), lum( blue ) ) );

	} );

	it( 'leaves a colour mixed with itself as it is, and the ends untouched', () => {

		const c = [ 0.6, 0.3, 0.2 ];
		kmMixRGB( c, c, 0.5 ).forEach( ( x, i ) => expect( x ).toBeCloseTo( c[ i ], 5 ) );
		kmMixRGB( c, [ 0.1, 0.8, 0.4 ], 0 ).forEach( ( x, i ) => expect( x ).toBeCloseTo( c[ i ], 5 ) );

	} );

} );
