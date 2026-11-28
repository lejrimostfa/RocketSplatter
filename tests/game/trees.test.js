import { describe, it, expect } from 'vitest';
import { placeFirs, FIRS } from '../../src/game/trees.js';
import { FIELD } from '../../src/game/field.js';

describe( 'firs around the field', () => {

	const spots = placeFirs();

	it( 'plants every tree asked for, the same way each time', () => {

		expect( spots.length ).toBe( FIRS.count );
		expect( placeFirs() ).toEqual( spots );
		expect( placeFirs( { seed: 7 } ) ).not.toEqual( spots );

	} );

	it( 'keeps trunks beyond the nets, far enough that branches do not reach through', () => {

		for ( const t of spots ) {

			const beyond = Math.max( Math.abs( t.x ) - FIELD.halfX, Math.abs( t.z ) - FIELD.halfZ );
			expect( beyond ).toBeGreaterThanOrEqual( FIRS.margin * 0.8 );

		}

	} );

	it( 'never plants two trunks on top of each other', () => {

		for ( let i = 0; i < spots.length; i ++ ) for ( let j = i + 1; j < spots.length; j ++ ) expect( Math.hypot( spots[ i ].x - spots[ j ].x, spots[ i ].z - spots[ j ].z ) ).toBeGreaterThanOrEqual( FIRS.spacing );

	} );

	it( 'gives the detailed model to the trees nearest the field, and only to them', () => {

		const near = spots.filter( ( t ) => t.near ), far = spots.filter( ( t ) => ! t.near );
		expect( near.length ).toBe( FIRS.near );
		expect( Math.max( ...near.map( ( t ) => t.edge ) ) ).toBeLessThanOrEqual( Math.min( ...far.map( ( t ) => t.edge ) ) );

	} );

	it( 'uses the three trees, at sizes inside the range', () => {

		expect( new Set( spots.map( ( t ) => t.kind ) ).size ).toBe( 3 );
		for ( const t of spots ) { expect( t.scale ).toBeGreaterThanOrEqual( FIRS.scale[ 0 ] ); expect( t.scale ).toBeLessThanOrEqual( FIRS.scale[ 1 ] ); }

	} );

} );
