// The adult's hearing: a loud close impact is walked to, a faint far one
// only turns his head, a wall halves the reach, and the heard point is off
// by an error that grows with the distance.
import { describe, it, expect } from 'vitest';
import { box, createMockWorld } from './mockWorld.js';
import { adult, run, standAt, allEvents, hd } from './adultWorld.js';
import { wrapAngle } from '../../src/ai/aiming.js';

const once = ( at, sound ) => ( t ) => ( { sounds: Math.abs( t - at ) < 1e-9 ? [ sound ] : [] } );

describe( 'hearing is approximate', () => {

	it( 'walks to within 2 m of a loud impact 6 m away and looks round there', () => {

		const point = { x: 6, y: 0.3, z: 0 };
		const a = adult( createMockWorld() );
		const self = standAt( 0, 0 );
		const frames = run( a, self, once( 0.5, { kind: 'impact', point, loudness: 20 } ), 20 );
		const ev = allEvents( frames );
		expect( ev.find( ( e ) => e.type === 'heard' ) ).toMatchObject( { kind: 'impact' } );
		expect( ev.find( ( e ) => e.type === 'modeChanged' ) ).toMatchObject( { mode: 'investigate', from: 'routine' } );
		expect( Math.min( ...frames.map( ( f ) => hd( f.pos, point ) ) ) ).toBeLessThan( 2 );
		// Then back to his route.
		expect( frames.at( - 1 ).mode ).toBe( 'routine' );
		expect( hd( self.pos, { x: 0, z: 0 } ) ).toBeLessThan( 0.5 );

	} );

	it( 'only turns toward a faint far sound', () => {

		const point = { x: 10, y: 0.3, z: 0 };
		const a = adult( createMockWorld() );
		const self = standAt( 0, 0 );
		const frames = run( a, self, once( 0.5, { kind: 'impact', point, loudness: 12 } ), 6 );
		expect( frames.some( ( f ) => f.mode === 'curious' ) ).toBe( true );
		expect( frames.some( ( f ) => f.mode === 'investigate' ) ).toBe( false );
		expect( Math.max( ...frames.map( ( f ) => hd( f.pos, { x: 0, z: 0 } ) ) ) ).toBeLessThan( 0.05 );
		// Toward +X is yaw -PI/2.
		expect( frames.some( ( f ) => Math.abs( wrapAngle( f.input.yaw + Math.PI / 2 ) ) < 0.35 ) ).toBe( true );
		expect( frames.at( - 1 ).mode ).toBe( 'routine' );

	} );

	it( 'hears half as far through a wall', () => {

		const heard = ( walls, x ) => {

			const a = adult( createMockWorld( walls ) );
			const frames = run( a, standAt( 0, 0 ), once( 0.1, { kind: 'impact', point: { x, y: 0.5, z: 0 }, loudness: 10 } ), 0.5, { move: false } );
			return allEvents( frames ).some( ( e ) => e.type === 'heard' );

		};

		const wall = [ box( 'wall', 2, 1.2, 0, 0.15, 1.2, 3 ) ];
		const hedge = [ box( 'hedge', 2, 0.8, 0, 0.5, 0.8, 3, { passable: true } ) ];
		expect( heard( [], 7 ) ).toBe( true );
		expect( heard( wall, 7 ) ).toBe( false );
		expect( heard( wall, 4.5 ) ).toBe( true );
		expect( heard( [], 11 ) ).toBe( false );
		// A hedge is no wall for sound.
		expect( heard( hedge, 7 ) ).toBe( true );

	} );

	it( 'puts a far sound farther from where it was than a near one', () => {

		const error = ( x, seed ) => {

			const point = { x, y: 0.3, z: - 2 };
			const a = adult( createMockWorld(), { seed } );
			const frames = run( a, standAt( 0, 0 ), once( 0, { kind: 'impact', point, loudness: 60 } ), 0.05, { move: false } );
			const h = allEvents( frames ).find( ( e ) => e.type === 'heard' );
			return hd( h.point, point );

		};

		let near = 0, far = 0;
		for ( let seed = 1; seed <= 40; seed ++ ) {

			near += error( 1, seed ) / 40;
			far += error( 18, seed ) / 40;

		}

		expect( near ).toBeGreaterThan( 0 );
		expect( far ).toBeGreaterThan( 3 * near );
		// The same seed hears the same point.
		expect( error( 18, 7 ) ).toBe( error( 18, 7 ) );

	} );

} );
