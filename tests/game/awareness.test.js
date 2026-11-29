import { describe, it, expect } from 'vitest';
import { awarenessOf } from '../../src/game/awareness.js';

describe( 'awarenessOf', () => {

	it( 'is unaware on his round with little noticed', () => {

		expect( awarenessOf( { mode: 'routine', notice: 0 } ) ).toBe( 'unaware' );
		expect( awarenessOf( { mode: 'return', notice: 0.2 } ) ).toBe( 'unaware' );

	} );

	it( 'is suspicious when he looks, investigates, searches or starts to notice', () => {

		for ( const mode of [ 'curious', 'investigate', 'search' ] ) expect( awarenessOf( { mode, notice: 0 } ) ).toBe( 'suspicious' );
		expect( awarenessOf( { mode: 'routine', notice: 0.5 }, 0.35 ) ).toBe( 'suspicious' );

	} );

	it( 'has seen the child in a chase or a scold', () => {

		expect( awarenessOf( { mode: 'chase', notice: 1 } ) ).toBe( 'seen' );
		expect( awarenessOf( { mode: 'scold', notice: 0 } ) ).toBe( 'seen' );

	} );

} );
