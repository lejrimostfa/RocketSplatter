import { describe, it, expect } from 'vitest';
import { createMaskSway, SWAY } from '../../src/game/maskSway.js';
import { inFlatFrame, openingContour, framePositions } from '../../src/game/maskFrame.js';

const still = { x: 0, y: 0, z: 0 };
const run = ( sway, seconds, omega = still, speed = still ) => { for ( let t = 0; t < seconds; t += 1 / 60 ) sway.step( 1 / 60, omega, speed ); return sway.state; };

describe( 'the lag of the mask on the face', () => {

	it( 'does not move while the head is still or turns at a steady rate', () => {

		const s = createMaskSway();
		run( s, 1 );
		expect( s.state ).toEqual( { rx: 0, ry: 0, rz: 0, x: 0, y: 0 } );
		const t = createMaskSway();
		run( t, 0.2, { x: 0, y: 2, z: 0 } ); run( t, 2, { x: 0, y: 2, z: 0 } );
		expect( Math.abs( t.state.ry ) ).toBeLessThan( 1e-4 );

	} );

	it( 'is late when the head starts to turn, the other way, then comes back', () => {

		const s = createMaskSway();
		s.step( 1 / 60, still, still );
		let low = 0;
		for ( let i = 0; i < 12; i ++ ) low = Math.min( low, s.step( 1 / 60, { x: 0, y: 3, z: 0 }, still ).ry );
		expect( low ).toBeLessThan( - 0.002 ); // seen: over a pixel
		expect( low ).toBeGreaterThanOrEqual( - SWAY.maxAngle );
		run( s, 1.2, { x: 0, y: 3, z: 0 } );
		expect( Math.abs( s.state.ry ) ).toBeLessThan( 2e-4 );

	} );

	it( 'slides up to a millimetre and a half when the body lands, never more', () => {

		const s = createMaskSway();
		s.step( 1 / 60, still, { x: 0, y: - 3, z: 0 } );
		let high = 0;
		for ( let i = 0; i < 20; i ++ ) high = Math.max( high, Math.abs( s.step( 1 / 60, still, still ).y ) );
		expect( high ).toBeGreaterThan( 0.0003 );
		expect( high ).toBeLessThanOrEqual( SWAY.maxShift );

	} );

	it( 'stays in its limits through a teleport and a long frame', () => {

		const s = createMaskSway();
		s.step( 1 / 60, still, still );
		s.step( 0.5, { x: 400, y: - 900, z: 50 }, { x: 5000, y: 5000, z: 0 } );
		for ( const a of [ 'rx', 'ry', 'rz' ] ) expect( Math.abs( s.state[ a ] ) ).toBeLessThanOrEqual( SWAY.maxAngle );
		for ( const a of [ 'x', 'y' ] ) expect( Math.abs( s.state[ a ] ) ).toBeLessThanOrEqual( SWAY.maxShift );
		expect( s.step( 0, still, still ) ).toBe( s.state );

	} );

} );

describe( 'the opening of the mask', () => {

	it( 'follows the flat frame: every point sits on its edge', () => {

		// Before the corners are rounded, a point is just inside the picture and a hair further is in the frame.
		for ( const p of openingContour( 144 ) ) { expect( inFlatFrame( p.x * 0.9, p.y * 0.9 ) ).toBe( false ); expect( inFlatFrame( p.x * 1.12, p.y * 1.12 ) ).toBe( true ); }

	} );

	it( 'has the nose bridge at the bottom, in the middle', () => {

		const c = openingContour( 144 ), bottom = c[ 36 ], side = c[ 24 ]; // 90 and 60 degrees, y down
		expect( bottom.y ).toBeLessThan( 0.42 );
		expect( side.y ).toBeGreaterThan( bottom.y );

	} );

	it( 'gives a closed surface that widens toward the eye and stays past the near plane', () => {

		const n = 144, p = framePositions( 0.25, 0.875, 16 / 9, openingContour( n ) ), rows = p.length / 3 / n;
		expect( rows ).toBeGreaterThan( 6 );
		let nearest = - Infinity;
		for ( let i = 2; i < p.length; i += 3 ) nearest = Math.max( nearest, p[ i ] );
		expect( nearest ).toBeLessThan( - 0.03 );
		const r = ( j, i ) => Math.hypot( p[ ( j * n + i ) * 3 ], p[ ( j * n + i ) * 3 + 1 ] );
		for ( const i of [ 0, 36, 72, 108 ] ) expect( r( rows - 1, i ) ).toBeGreaterThan( r( 0, i ) + 0.4 );

	} );

} );
