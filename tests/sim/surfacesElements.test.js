// The three ground surfaces of the elements mode, and that ice is the slipperiest.
import { describe, it, expect } from 'vitest';
import { SURFACES } from '../../src/core/surfaces.js';
import { ELEMENTS } from '../../src/sim/elements.js';

describe( 'element surfaces', () => {

	it( 'exist for every element ground name', () => {

		for ( const el of Object.values( ELEMENTS ) ) if ( el.ground ) expect( SURFACES[ el.ground ] ).toBeDefined(); // gravity leaves the floor as it is
		for ( const n of [ 'ice', 'magma', 'bouncePad' ] ) expect( SURFACES[ n ] ).toBeDefined();

	} );

	it( 'ice has the lowest grip and sliding friction of the table', () => {

		for ( const [ name, s ] of Object.entries( SURFACES ) ) {

			if ( name === 'ice' ) continue;
			expect( SURFACES.ice.grip ).toBeLessThan( s.grip );
			expect( SURFACES.ice.slideMu ).toBeLessThan( s.slideMu );

		}

	} );

} );
