import { describe, it, expect } from 'vitest';
import { lensPreset, warp, unwarp, horizontalFov, cocRadius, TAPS, LENS_DEFAULT, FOCUS_RANGE } from '../../src/game/lens.js';
import { sensorCurve, SENSOR } from '../../src/game/sensor.js';

const A = 16 / 9;

describe( 'lens preset', () => {

	it( 'goes from a wide angle to a fisheye, every term growing with it', () => {

		let prev = lensPreset( 0 );
		for ( let s = 0.1; s <= 1.0001; s += 0.1 ) {

			const L = lensPreset( s );
			for ( const k of [ 'fov', 'distortion', 'edgeBlur', 'fringe', 'smear' ] ) expect( L[ k ] ).toBeGreaterThan( prev[ k ] );
			expect( L.rim ).toBeLessThan( prev.rim );
			prev = L;

		}

	} );

	it( 'shows about 105 degrees across when wide, about 128 by default and about 130 at the fisheye end', () => {

		const w = lensPreset( 0.25 ), d = lensPreset( LENS_DEFAULT ), f = lensPreset( 1 );
		const hw = horizontalFov( w.fov, w.distortion, w.rim, A ), hd = horizontalFov( d.fov, d.distortion, d.rim, A ), hf = horizontalFov( f.fov, f.distortion, f.rim, A );
		expect( hw ).toBeGreaterThan( 100 ); expect( hw ).toBeLessThan( 110 );
		expect( hd ).toBeGreaterThan( 125 ); expect( hd ).toBeLessThan( 131 );
		expect( hf ).toBeGreaterThan( 125 ); expect( hf ).toBeLessThan( 140 );

	} );

	it( 'clamps the setting to 0..1', () => {

		expect( lensPreset( - 3 ) ).toEqual( lensPreset( 0 ) );
		expect( lensPreset( 9 ) ).toEqual( lensPreset( 1 ) );

	} );

} );

describe( 'barrel distortion', () => {

	it( 'leaves the centre in place and magnifies around it', () => {

		const c = warp( 0.5, 0.85, A, 0.5, 0.5 );
		expect( c.x ).toBeCloseTo( 0.5, 9 ); expect( c.y ).toBeCloseTo( 0.5, 9 );
		// A screen point near the centre reads the scene closer to the centre.
		expect( warp( 0.5, 0.85, A, 0.55, 0.5 ).x - 0.5 ).toBeLessThan( 0.05 );

	} );

	it( 'unwarp is the inverse of warp over the whole frame, at every strength', () => {

		for ( const s of [ 0, 0.25, 0.6, 1 ] ) {

			const L = lensPreset( s );
			for ( let y = 0.02; y < 1; y += 0.12 ) for ( let x = 0.02; x < 1; x += 0.12 ) {

				const w = warp( L.distortion, L.rim, A, x, y ), b = unwarp( L.distortion, L.rim, A, w.x, w.y );
				expect( b.x ).toBeCloseTo( x, 6 ); expect( b.y ).toBeCloseTo( y, 6 );

			}

		}

	} );

	it( 'puts a point of the scene farther from the centre on screen', () => {

		// The aim dot and the sun are projected in scene space, then pass here.
		const s = unwarp( 0.25, 0.875, A, 0.56, 0.5 );
		expect( s.x - 0.5 ).toBeGreaterThan( 0.06 ); expect( s.y ).toBeCloseTo( 0.5, 9 );

	} );

	it( 'a wide lens keeps the corners in the image circle, the fisheye end pushes them out', () => {

		const d = lensPreset( 0.25 ), f = lensPreset( 1 );
		expect( warp( d.distortion, d.rim, A, 1, 1 ).x ).toBeLessThan( 1.02 );
		expect( warp( f.distortion, f.rim, A, 1, 1 ).x ).toBeGreaterThan( 1.05 );
		// The middle of the left and right edges stays inside at both ends.
		expect( warp( f.distortion, f.rim, A, 1, 0.5 ).x ).toBeLessThanOrEqual( 1 );

	} );

} );

describe( 'depth of field', () => {

	it( 'is sharp at the focus distance and grows with the distance in dioptres', () => {

		expect( cocRadius( 12, 12, 0.0032, 0.0065 ) ).toBe( 0 );
		const near = cocRadius( 1, 12, 0.0032, 0.0065 ), nearer = cocRadius( 0.6, 12, 0.0032, 0.0065 );
		expect( nearer ).toBeGreaterThan( near ); expect( near ).toBeGreaterThan( 0 );

	} );

	it( 'keeps the far field almost sharp when focused far, and is bounded up close', () => {

		// Focused at 12 m, a target at 40 m: under a third of a pixel at 1080 lines.
		expect( cocRadius( 40, 12, 0.0032, 0.0065 ) * 1080 ).toBeLessThan( 0.33 );
		expect( cocRadius( 0.05, 12, 0.0032, 0.0065 ) ).toBe( 0.0065 );

	} );

	it( 'focus range keeps a usable near limit', () => {

		expect( FOCUS_RANGE[ 0 ] ).toBeGreaterThan( 0.5 ); expect( FOCUS_RANGE[ 1 ] ).toBeGreaterThan( FOCUS_RANGE[ 0 ] );

	} );

	it( 'the gather taps cover the disc: areas sum to one, all inside the unit disc', () => {

		expect( TAPS.reduce( ( a, t ) => a + t.area, 0 ) ).toBeCloseTo( 1, 9 );
		for ( const t of TAPS ) { expect( Math.hypot( t.x, t.y ) ).toBeCloseTo( t.u, 9 ); expect( t.u ).toBeLessThan( 1 ); }
		// Each colour is carried by several taps, so fringes do not band.
		for ( let c = 0; c < 3; c ++ ) expect( TAPS.filter( ( t ) => t.tint[ c ] > 0.2 ).length ).toBeGreaterThanOrEqual( 5 );

	} );

} );

describe( 'sensor curve', () => {

	it( 'amount 0 gives the tone curve back', () => {

		for ( const v of [ 0, 0.2, 0.5, 0.8, 1 ] ) expect( sensorCurve( v, 0 ) ).toBeCloseTo( v, 9 );

	} );

	it( 'lifts black, clips highlights early, and never goes down', () => {

		expect( sensorCurve( 0 ) ).toBeCloseTo( SENSOR.lift, 9 );
		expect( sensorCurve( 0.9 ) ).toBeCloseTo( 1, 6 );
		expect( sensorCurve( 0.3 ) ).toBeCloseTo( SENSOR.lift + 0.3 * ( 1 - SENSOR.lift ), 9 ); // below the knee: only the lift
		let prev = - 1;
		for ( let v = 0; v <= 1.0001; v += 0.02 ) { const o = sensorCurve( v ); expect( o ).toBeGreaterThanOrEqual( prev ); expect( o ).toBeLessThanOrEqual( 1 ); prev = o; }

	} );

} );
