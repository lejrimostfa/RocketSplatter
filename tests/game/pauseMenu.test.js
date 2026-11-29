import { describe, it, expect } from 'vitest';
import { createPauseState } from '../../src/game/pauseMenu.js';

describe( 'pause', () => {

	it( 'does nothing before the game has started', () => {

		const p = createPauseState();
		expect( p.escape() ).toBe( false );
		expect( p.paused ).toBe( false );

	} );

	it( 'pauses on Escape and shows the menu', () => {

		const p = createPauseState();
		p.enable();
		expect( p.escape() ).toBe( true );
		expect( p.paused && p.menu ).toBe( true );
		expect( p.escape() ).toBe( false ); // already paused

	} );

	it( 'stays paused after Resume until the mouse is back, then runs', () => {

		const p = createPauseState();
		p.enable(); p.escape();
		expect( p.captured() ).toBe( false ); // the menu is still up
		p.resume();
		expect( p.paused ).toBe( true );
		expect( p.menu ).toBe( false );
		expect( p.captured() ).toBe( true );
		expect( p.paused ).toBe( false );

	} );

} );
