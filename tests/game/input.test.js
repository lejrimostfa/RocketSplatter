// The switches behind crouch, prone and the sight (src/game/input.js).
import { describe, it, expect } from 'vitest';
import { elementEdge, createToggles, PRONE_HOLD, SLIDE_LATCH } from '../../src/game/input.js';

// Holds the crouch key for `seconds`, then lets go.
const hold = ( t, seconds, dt = 1 / 60 ) => { for ( let s = 0; s < seconds; s += dt ) t.crouchKey( true, dt ); };
const tap = ( t ) => { hold( t, 0.1 ); t.crouchKey( false, 1 / 60 ); };

describe( 'createToggles', () => {

	it( 'holds the sight until the same press comes again', () => {

		const t = createToggles();
		t.press( 'aim' );
		expect( t.state.aim ).toBe( true );
		t.press( 'aim' );
		expect( t.state.aim ).toBe( false );

	} );

	it( 'crouches on a press, stays crouched, stands on the next press', () => {

		const t = createToggles();
		t.crouchKey( true, 0 );
		expect( t.state.crouch ).toBe( true );
		t.crouchKey( false, 1 / 60 );
		expect( t.state ).toEqual( { aim: false, crouch: true, prone: false } );
		tap( t );
		expect( t.state ).toEqual( { aim: false, crouch: false, prone: false } );

	} );

	it( 'lies down when the key is held, from standing or from a crouch', () => {

		const t = createToggles();
		hold( t, PRONE_HOLD - 0.1 );
		expect( t.state ).toEqual( { aim: false, crouch: true, prone: false } );
		hold( t, 0.2 ); t.crouchKey( false, 1 / 60 );
		expect( t.state ).toEqual( { aim: false, crouch: false, prone: true } );

		const u = createToggles();
		tap( u ); hold( u, PRONE_HOLD + 0.1 ); u.crouchKey( false, 1 / 60 );
		expect( u.state.prone ).toBe( true );

	} );

	it( 'goes one step up on each short press: prone, crouch, standing', () => {

		const t = createToggles();
		hold( t, PRONE_HOLD + 0.1 ); t.crouchKey( false, 1 / 60 );
		tap( t );
		expect( t.state ).toEqual( { aim: false, crouch: true, prone: false } );
		tap( t );
		expect( t.state ).toEqual( { aim: false, crouch: false, prone: false } );

	} );

	it( 'clears everything on a run', () => {

		const t = createToggles();
		t.press( 'aim' ); hold( t, PRONE_HOLD + 0.1 ); t.crouchKey( false, 1 / 60 ); t.run();
		expect( t.state ).toEqual( { aim: false, crouch: false, prone: false } );

	} );

	it( 'a slide crouches, holds against the sprint for a while, and its press is not a crouch press', () => {

		const t = createToggles();
		t.slide();
		expect( t.state.crouch ).toBe( true );
		// The key is still down, the sprint key too: nothing changes.
		hold( t, 0.3 ); t.run();
		expect( t.state.crouch ).toBe( true );
		t.crouchKey( false, 1 / 60 );
		expect( t.state ).toEqual( { aim: false, crouch: true, prone: false } );
		// After the latch, the sprint stands the player up.
		for ( let s = 0; s < SLIDE_LATCH; s += 1 / 60 ) t.crouchKey( false, 1 / 60 );
		t.run();
		expect( t.state.crouch ).toBe( false );

	} );

} );

describe( 'sprint and the sight', () => {

	it( 'a sprint takes the marker off the sight', () => {

		const t = createToggles();
		t.press( 'aim' );
		t.run();
		expect( t.state.aim ).toBe( false );

	} );

	it( 'a sprint during a slide still lowers the marker, but keeps the crouch', () => {

		const t = createToggles();
		t.slide();
		t.press( 'aim' );
		t.run();
		expect( t.state.aim ).toBe( false );
		expect( t.state.crouch ).toBe( true );

	} );

	it( 'a sprint after the slide stands the player up and clears the sight', () => {

		const t = createToggles();
		t.slide();
		t.crouchKey( false, SLIDE_LATCH + 0.1 );
		t.press( 'aim' );
		t.run();
		expect( t.state ).toEqual( { aim: false, crouch: false, prone: false } );

	} );

} );

describe( 'elementEdge', () => {

	const keys = ( ...codes ) => ( ...want ) => want.some( ( c ) => codes.includes( c ) );

	it( 'gives 1, 2 or 3 for the digit keys and the numpad', () => {

		expect( elementEdge( keys( 'Digit1' ) ) ).toBe( 1 );
		expect( elementEdge( keys( 'Digit2' ) ) ).toBe( 2 );
		expect( elementEdge( keys( 'Numpad3' ) ) ).toBe( 3 );

	} );

	it( 'gives 0 when no element key is pressed', () => {

		expect( elementEdge( keys() ) ).toBe( 0 );
		expect( elementEdge( keys( 'KeyB', 'Digit5' ) ) ).toBe( 0 );
		expect( elementEdge( keys( 'Digit4' ) ) ).toBe( 4 );

	} );

} );
