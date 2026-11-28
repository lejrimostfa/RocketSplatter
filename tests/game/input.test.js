// The switches behind crouch, prone and the sight (src/game/input.js).
import { describe, it, expect } from 'vitest';
import { createToggles } from '../../src/game/input.js';

describe( 'createToggles', () => {

	it( 'holds a switch until the same press comes again', () => {

		const t = createToggles();
		t.press( 'aim' ); t.press( 'crouch' );
		expect( t.state ).toEqual( { aim: true, crouch: true, prone: false } );
		t.press( 'aim' );
		expect( t.state ).toEqual( { aim: false, crouch: true, prone: false } );
		t.press( 'crouch' );
		expect( t.state.crouch ).toBe( false );

	} );

	it( 'lets crouch and prone replace each other', () => {

		const t = createToggles();
		t.press( 'crouch' ); t.press( 'prone' );
		expect( t.state ).toEqual( { aim: false, crouch: false, prone: true } );
		t.press( 'crouch' );
		expect( t.state ).toEqual( { aim: false, crouch: true, prone: false } );

	} );

	it( 'clears everything on a run', () => {

		const t = createToggles();
		t.press( 'aim' ); t.press( 'prone' ); t.run();
		expect( t.state ).toEqual( { aim: false, crouch: false, prone: false } );

	} );

} );
