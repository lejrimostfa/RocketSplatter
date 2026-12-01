// The captured mouse (src/game/input.js): a refusal after a capture never
// frees the mouse for the rest of the game. A tester lost the game to a
// free cursor that ran onto the other screen after one Escape.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createInput } from '../../src/game/input.js';

/** A page without the DOM: a window, a document and a canvas that may or may not be captured. */
function page( { allows } ) {

	const win = new EventTarget(), doc = new EventTarget(), canvas = new EventTarget();
	doc.pointerLockElement = null;
	let tooSoon = false;
	const change = ( el ) => { doc.pointerLockElement = el; doc.dispatchEvent( new Event( 'pointerlockchange' ) ); };
	canvas.getBoundingClientRect = () => ( { left: 0, top: 0, width: 100, height: 100 } );
	canvas.requestPointerLock = () => {

		if ( ! allows || tooSoon ) { doc.dispatchEvent( new Event( 'pointerlockerror' ) ); return Promise.reject( new Error( 'refused' ) ); }
		change( canvas );
		return Promise.resolve();

	};
	vi.stubGlobal( 'addEventListener', win.addEventListener.bind( win ) );
	vi.stubGlobal( 'removeEventListener', win.removeEventListener.bind( win ) );
	vi.stubGlobal( 'document', doc );
	const click = () => { const e = new Event( 'mousedown' ); e.button = 0; canvas.dispatchEvent( e ); };
	return { canvas, click, escape() { tooSoon = true; change( null ); }, later() { tooSoon = false; } };

}

afterEach( () => vi.unstubAllGlobals() );

describe( 'mouse capture', () => {

	it( 'a click too soon after Escape never frees the mouse', () => {

		const p = page( { allows: true } ), free = [];
		const input = createInput( { element: p.canvas, onFreeMouse: ( on ) => free.push( on ) } );
		p.click();
		expect( input.state.locked ).toBe( true );
		p.escape();
		p.click(); // refused: too soon
		expect( input.state.free ).toBe( false );
		expect( free ).toEqual( [] );
		p.later();
		p.click();
		expect( input.state.locked ).toBe( true );
		input.dispose();

	} );

	it( 'a window that refuses plays free, and leaves free play once it captures', () => {

		const p = page( { allows: false } ), free = [];
		const input = createInput( { element: p.canvas, onFreeMouse: ( on ) => free.push( on ) } );
		p.click();
		expect( input.state.free ).toBe( true );
		p.canvas.requestPointerLock = () => { document.pointerLockElement = p.canvas; document.dispatchEvent( new Event( 'pointerlockchange' ) ); };
		p.click();
		expect( input.state.locked ).toBe( true );
		expect( input.state.free ).toBe( false );
		expect( free ).toEqual( [ true, false ] );
		input.dispose();

	} );

} );
