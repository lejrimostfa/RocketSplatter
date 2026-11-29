import { describe, it, expect } from 'vitest';
import { createTitleConfirm, createTitleKey, CONFIRM } from '../../src/game/titleKey.js';

describe( 'back to the title screen', () => {

	it( 'asks on the first press and leaves on a second one in time', () => {

		const c = createTitleConfirm();
		expect( c.press( 10 ) ).toBe( 'ask' );
		expect( c.press( 10 + CONFIRM - 0.1 ) ).toBe( 'leave' );

	} );

	it( 'asks again when the second press comes too late', () => {

		const c = createTitleConfirm();
		c.press( 10 );
		expect( c.press( 10 + CONFIRM + 0.5 ) ).toBe( 'ask' );
		expect( c.expired( 10 + CONFIRM + 0.5 + CONFIRM + 0.1 ) ).toBe( true );

	} );

	it( 'reacts to the letter M only, not while typing in a field', () => {

		let fn = null;
		const target = { addEventListener: ( t, f ) => { fn = f; }, removeEventListener: () => { fn = null; } }, notes = [];
		let left = 0;
		const k = createTitleKey( { notice: ( t ) => notes.push( t ), leave: () => left ++, target } );
		const key = ( key, extra = {} ) => fn( { key, repeat: false, target: { tagName: 'CANVAS' }, ...extra } );
		key( 'n' );
		key( 'm', { target: { tagName: 'INPUT' } } );
		expect( notes.length ).toBe( 0 );
		key( 'M' );
		expect( notes[ 0 ] ).toMatch( /M again/ );
		key( 'm', { repeat: true } );
		expect( left ).toBe( 0 );
		key( 'm' );
		expect( left ).toBe( 1 );
		k.dispose();

	} );

} );
