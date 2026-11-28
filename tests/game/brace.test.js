import { describe, it, expect } from 'vitest';
import { updateBrace, createBrace } from '../../src/game/brace.js';

const st = ( o = {} ) => ( { mode: 'ground', speed: 0, contact: { colliderId: null, pressure: 0 }, ...o } );
const run = ( b, s, seconds ) => { let r, hits = 0; for ( let t = 0; t < seconds; t += 1 / 60 ) { r = updateBrace( 1 / 60, b, s ); if ( r.touched ) hits ++; } return { ...r, hits }; };

describe( 'brace', () => {

	it( 'starts when the body pushes into cover, with one thud', () => {

		const b = createBrace();
		expect( run( b, st(), 0.5 ).value ).toBe( 0 );
		const r = run( b, st( { speed: 2, contact: { colliderId: 'wall', pressure: 0.6 } } ), 0.6 );
		expect( r.value ).toBeGreaterThan( 0.9 ); expect( r.hits ).toBe( 1 );

	} );

	it( 'holds after the key is released while resting on the same cover', () => {

		const b = createBrace();
		run( b, st( { contact: { colliderId: 'wall', pressure: 0.6 } } ), 0.6 );
		const r = run( b, st( { contact: { colliderId: 'wall', pressure: 0 } } ), 5 );
		expect( r.value ).toBeGreaterThan( 0.9 ); expect( r.hits ).toBe( 0 );

	} );

	it( 'ends when the player walks off or loses contact', () => {

		const b = createBrace();
		run( b, st( { contact: { colliderId: 'wall', pressure: 0.6 } } ), 0.6 );
		expect( run( b, st( { speed: 2, contact: { colliderId: 'wall', pressure: 0 } } ), 1 ).value ).toBeLessThan( 0.05 );
		run( b, st( { contact: { colliderId: 'wall', pressure: 0.6 } } ), 0.6 );
		expect( run( b, st(), 1 ).value ).toBeLessThan( 0.05 );

	} );

	it( 'does not start by standing beside cover without pushing', () => {

		expect( run( createBrace(), st( { contact: { colliderId: 'wall', pressure: 0 } } ), 2 ).value ).toBe( 0 );

	} );

	it( 'thuds again only after leaving and coming back, harder when faster', () => {

		const b = createBrace();
		const slow = st( { speed: 0.5, contact: { colliderId: 'wall', pressure: 0.6 } } ), fast = st( { speed: 5, contact: { colliderId: 'wall', pressure: 0.6 } } );
		b.lastSpeed = 0.5;
		const a = updateBrace( 1 / 60, b, slow );
		run( b, slow, 1 );
		run( b, st(), 1 );
		b.lastSpeed = 5;
		const c = updateBrace( 1 / 60, b, fast );
		expect( a.touched ).toBe( true ); expect( c.touched ).toBe( true );
		expect( c.strength ).toBeGreaterThan( a.strength );

	} );

	it( 'is not braced in the air or in a slide', () => {

		expect( run( createBrace(), st( { mode: 'slide', contact: { colliderId: 'wall', pressure: 0.8 } } ), 1 ).value ).toBe( 0 );

	} );

} );
