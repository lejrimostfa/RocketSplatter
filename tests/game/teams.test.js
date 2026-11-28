import { describe, it, expect } from 'vitest';
import { PAINTS, PAINT, paintFor } from '../../src/game/teams.js';

describe( 'paint colours', () => {

	it( 'gives each team several colours, none shared', () => {

		expect( PAINTS.home.length ).toBeGreaterThan( 2 );
		expect( PAINTS.away.length ).toBeGreaterThan( 2 );
		for ( const c of PAINTS.home ) expect( PAINTS.away ).not.toContain( c );
		expect( PAINT.home ).toBe( PAINTS.home[ 0 ] );

	} );

	it( 'keeps the green side cool and the red side warm', () => {

		const red = ( c ) => c >> 16 & 255, green = ( c ) => c >> 8 & 255, blue = ( c ) => c & 255;
		for ( const c of PAINTS.away ) expect( red( c ) ).toBeGreaterThan( Math.max( green( c ), blue( c ) ) );
		for ( const c of PAINTS.home ) expect( Math.max( green( c ), blue( c ) ) ).toBeGreaterThan( red( c ) );

	} );

	it( 'draws every colour of the family, the same way each time', () => {

		for ( const team of [ 'home', 'away' ] ) {

			const seen = new Set();
			for ( let n = 0; n < 200; n ++ ) { const c = paintFor( team, n ); expect( PAINTS[ team ] ).toContain( c ); expect( paintFor( team, n ) ).toBe( c ); seen.add( c ); }
			expect( seen.size ).toBe( PAINTS[ team ].length );

		}

	} );

	it( 'does not fire long runs of one colour', () => {

		let run = 1, longest = 1;
		for ( let n = 1; n < 400; n ++ ) { run = paintFor( 'home', n ) === paintFor( 'home', n - 1 ) ? run + 1 : 1; longest = Math.max( longest, run ); }
		expect( longest ).toBeLessThan( 6 );

	} );

} );
