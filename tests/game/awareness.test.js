import { describe, it, expect } from 'vitest';
import { awarenessOf } from '../../src/game/awareness.js';

describe( 'awarenessOf', () => {

	it( 'is unaware on his round with little noticed', () => {

		expect( awarenessOf( { mode: 'patrol', notice: 0 } ) ).toBe( 'unaware' );
		expect( awarenessOf( { mode: 'patrol', notice: 0.2 }, 0.25 ) ).toBe( 'unaware' );

	} );

	it( 'is suspicious when he stares, checks, searches or starts to notice', () => {

		for ( const mode of [ 'suspicious', 'check', 'search' ] ) expect( awarenessOf( { mode, notice: 0 } ) ).toBe( 'suspicious' );
		expect( awarenessOf( { mode: 'patrol', notice: 0.5 }, 0.25 ) ).toBe( 'suspicious' );

	} );

	it( 'has seen the child on alert or in a scold', () => {

		expect( awarenessOf( { mode: 'alert', notice: 1 } ) ).toBe( 'seen' );
		expect( awarenessOf( { mode: 'scold', notice: 0 } ) ).toBe( 'seen' );

	} );

} );
