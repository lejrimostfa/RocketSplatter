import { describe, it, expect } from 'vitest';
import { createAutoWipe, AUTO_WIPE } from '../../src/game/autoWipe.js';

const STILL = { speed: 0, firing: false, busy: false, alive: true };
const run = ( w, seconds, s = STILL, dt = 1 / 60 ) => { const at = []; let t = 0; for ( let i = 0; i < Math.round( seconds / dt ); i ++ ) { t += dt; if ( w.update( dt, s ) ) at.push( +t.toFixed( 2 ) ); } return at; };

describe( 'the visor wipes itself', () => {

	it( 'after 5 s standing still, then every 6 s while still', () => {

		const at = run( createAutoWipe(), 18 );
		expect( at.length ).toBe( 3 );
		expect( at[ 0 ] ).toBeCloseTo( AUTO_WIPE.still, 1 );
		expect( at[ 1 ] - at[ 0 ] ).toBeCloseTo( AUTO_WIPE.again, 1 );

	} );

	it( 'never while moving, firing, loading or out', () => {

		for ( const s of [ { ...STILL, speed: 1.2 }, { ...STILL, firing: true }, { ...STILL, busy: true }, { ...STILL, alive: false } ] ) expect( run( createAutoWipe(), 12, s ) ).toEqual( [] );

	} );

	it( 'counts again from zero after a move', () => {

		const w = createAutoWipe();
		run( w, 4 );
		run( w, 0.1, { ...STILL, speed: 2 } );
		const at = run( w, 6 );
		expect( at.length ).toBe( 1 );
		expect( at[ 0 ] ).toBeCloseTo( AUTO_WIPE.still, 1 );

	} );

} );
