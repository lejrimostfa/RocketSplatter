import { describe, it, expect } from 'vitest';
import { osdLines, createElapsed, scoreRows, hitParts } from '../../src/game/camOsdText.js';
import { chartCells } from '../../src/game/bodyChart.js';

describe( 'camera data on the picture', () => {

	it( 'writes REC, the unit, the date and the clock, as the trailer does', () => {

		const l = osdLines( new Date( 2026, 11, 2, 9, 42, 7, 100 ), { height: 1080 } );
		expect( l.first ).toBe( 'REC   RS-CAM 04   2026-12-02  09:42:07' );
		expect( l.cam ).toBe( 'BODY CAM 1080P   GPS 47.21N 6.02E' );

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

		expect( osdLines( new Date(), { height: 1440 } ).cam.startsWith( 'BODY CAM 1440P' ) ).toBe( true );

	} );

	it( 'gives the time played, then the time left and the frames a second when they are known', () => {

		expect( osdLines( new Date(), { elapsed: 151.9 } ).data ).toBe( 'T+02:31' );
		expect( osdLines( new Date(), { elapsed: 151.9, left: 149, fps: 59.6 } ).data ).toBe( 'T+02:31   LEFT 2:29   60 FPS' );

	} );

} );

describe( 'time played in a round', () => {

	it( 'is zero before the round starts and counts from the start', () => {

		const e = createElapsed();
		expect( e.seconds( 5000 ) ).toBe( 0 );
		e.start( 1000 );
		expect( e.seconds( 4000 ) ).toBe( 3 );

	} );

	it( 'does not count the pauses', () => {

		const e = createElapsed();
		e.start( 0 ); e.pause( 2000 );
		expect( e.seconds( 9000 ) ).toBe( 2 );
		e.resume( 10000 );
		expect( e.seconds( 11000 ) ).toBe( 3 );

	} );

	it( 'stops when the round ends and goes back to zero at the reset', () => {

		const e = createElapsed();
		e.start( 0 ); e.stop( 4000 );
		expect( e.seconds( 60000 ) ).toBe( 4 );
		e.reset();
		expect( e.seconds( 60000 ) ).toBe( 0 );

	} );

} );

describe( 'scores and the part hit', () => {

	it( 'lists the scores best first and marks the local player', () => {

		const rows = scoreRows( { you: 2, a: 5, b: 0 }, ( id ) => id.toUpperCase(), [ 'you' ] );
		expect( rows.map( ( r ) => r.label + r.n ) ).toEqual( [ 'A5', 'YOU2', 'B0' ] );
		expect( rows.map( ( r ) => r.local ) ).toEqual( [ false, true, false ] );

	} );

	it( 'paints the whole part that was hit on the body chart', () => {

		const cells = chartCells( hitParts( 'armL' ) );
		expect( cells.length ).toBe( 1 );
		expect( cells[ 0 ].part ).toBe( 'armL' );
		// Across the whole width of the arm.
		const ys = cells[ 0 ].points.map( ( p ) => p[ 1 ] );
		expect( Math.max( ...ys ) - Math.min( ...ys ) ).toBeGreaterThan( 0.04 );
		expect( chartCells( hitParts( 'marker' ) ).length ).toBe( 0 );

	} );

} );
