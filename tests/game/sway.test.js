// The sway curve of trees and ferns (src/game/sway.js).
import { describe, it, expect } from 'vitest';
import { swayCurve, SWAY } from '../../src/game/sway.js';

describe( 'sway curve', () => {

	it( 'is 0 at the foot and 1 at the top', () => {

		expect( swayCurve( 0 ) ).toBe( 0 );
		expect( swayCurve( 1 ) ).toBe( 1 );

	} );

	it( 'grows with height and stays in range', () => {

		expect( swayCurve( 0.25 ) ).toBeLessThan( swayCurve( 0.5 ) );
		expect( swayCurve( 0.5 ) ).toBeLessThan( swayCurve( 0.9 ) );
		expect( swayCurve( - 1 ) ).toBe( 0 );
		expect( swayCurve( 3 ) ).toBe( 1 );

	} );

	it( 'keeps it a breeze: under half a metre at the top of a fir, a few cm for the rest', () => {

		expect( SWAY.fir.lean ).toBeLessThanOrEqual( 0.5 );
		for ( const s of Object.values( SWAY ) ) {

			expect( s.flutter ).toBeLessThanOrEqual( 0.08 );
			if ( s !== SWAY.fir ) expect( s.lean ).toBeLessThanOrEqual( 0.12 );

		}

	} );

} );
