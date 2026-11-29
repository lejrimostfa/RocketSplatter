import { describe, it, expect } from 'vitest';
import { PAINTS, paintFor } from '../../src/game/teams.js';

describe( 'paint colours', () => {

	it( 'has many colours, all different', () => {

		expect( PAINTS.length ).toBeGreaterThanOrEqual( 8 );
		expect( new Set( PAINTS ).size ).toBe( PAINTS.length );

	} );

	it( 'draws every colour, the same way each time', () => {

		const seen = new Set();
		for ( let n = 0; n < 400; n ++ ) { const c = paintFor( n ); expect( PAINTS ).toContain( c ); expect( paintFor( n ) ).toBe( c ); seen.add( c ); }
		expect( seen.size ).toBe( PAINTS.length );

	} );

	it( 'does not fire long runs of one colour', () => {

		let run = 1, longest = 1;
		for ( let n = 1; n < 400; n ++ ) { run = paintFor( n ) === paintFor( n - 1 ) ? run + 1 : 1; longest = Math.max( longest, run ); }
		expect( longest ).toBeLessThan( 5 );

	} );

} );
