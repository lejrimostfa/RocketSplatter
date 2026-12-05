import { describe, it, expect } from 'vitest';
import { osdLines } from '../../src/game/camOsd.js';

describe( 'camera data on the picture', () => {

	it( 'writes REC, the unit, the date and the clock, as the trailer does', () => {

		const l = osdLines( new Date( 2026, 11, 2, 9, 42, 7, 100 ), { height: 1080 } );
		expect( l.first ).toBe( 'REC   RS-CAM 04   2026-12-02  09:42:07' );
		expect( l.second ).toBe( 'BODY CAM 1080P   GPS 47.21N 6.02E' );

	} );

	it( 'blinks the dot: lit the first half of each second', () => {

		expect( osdLines( new Date( 2026, 0, 1, 0, 0, 0, 499 ) ).dot ).toBe( true );
		expect( osdLines( new Date( 2026, 0, 1, 0, 0, 0, 500 ) ).dot ).toBe( false );

	} );

	it( 'says STBY with a steady dot when the game is paused', () => {

		const l = osdLines( new Date( 2026, 0, 1, 0, 0, 0, 700 ), { recording: false } );
		expect( l.first.startsWith( 'STBY ' ) ).toBe( true );
		expect( l.dot ).toBe( true );

	} );

	it( 'follows the height of the picture', () => {

		expect( osdLines( new Date(), { height: 1440 } ).second.startsWith( 'BODY CAM 1440P' ) ).toBe( true );

	} );

} );
