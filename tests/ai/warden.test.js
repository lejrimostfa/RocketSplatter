// The sentry automaton (src/ai/warden.js): what he sees, what he hears,
// and that every state leads back to his round in a fixed way.
import { describe, it, expect } from 'vitest';
import { createMockWorld, box } from './mockWorld.js';
import { run, kid, firstEvent, allEvents, standAt } from './adultWorld.js';
import { createWarden } from '../../src/ai/warden.js';
import { makeRng } from '../../src/ai/botParams.js';

// He stands at the origin facing north (-Z) for a long time.
const warden = ( world = createMockWorld(), route = [ { x: 0, z: 0, wait: 1000, face: 0 } ] ) => createWarden( { id: 'mayor', world, route, rng: makeRng( 1 ) } );
const modes = ( frames ) => frames.map( ( f ) => f.mode ).filter( ( m, i, a ) => i === 0 || a[ i - 1 ] !== m );

describe( 'sight: a cone of 8 m and 74 degrees', () => {

	it( 'a standing child 6 m ahead: "?" then "!" within about 2 s', () => {

		const a = warden(), self = standAt( 0, 0, 0 );
		const frames = run( a, self, () => ( { child: kid( 0, - 6 ) } ), 4, { move: false } );
		expect( modes( frames ).slice( 0, 3 ) ).toEqual( [ 'patrol', 'suspicious', 'alert' ] );
		const saw = firstEvent( frames, 'sawChild' );
		expect( saw.t ).toBeGreaterThan( 1 );
		expect( saw.t ).toBeLessThan( 2.5 );

	} );

	it( 'never sees a child 10 m ahead, 3 m behind, or 5 m out at 60 degrees', () => {

		for ( const c of [ kid( 0, - 10 ), kid( 0, 3 ), kid( 4.3, - 2.5 ) ] ) {

			const frames = run( warden(), standAt( 0, 0, 0 ), () => ( { child: c } ), 6, { move: false } );
			expect( modes( frames ) ).toEqual( [ 'patrol' ] );

		}

	} );

	it( 'a crouched child at 6 m and a prone one at 4 m are out of his range', () => {

		for ( const c of [ kid( 0, - 6, { posture: 'crouch', eyeHeight: 0.6 } ), kid( 0, - 4, { posture: 'prone', eyeHeight: 0.3 } ) ] ) {

			const frames = run( warden(), standAt( 0, 0, 0 ), () => ( { child: c } ), 6, { move: false } );
			expect( modes( frames ) ).toEqual( [ 'patrol' ] );

		}

	} );

	it( 'a wall between them hides the child', () => {

		const world = createMockWorld( [ box( 'wall', 0, 1, - 3, 3, 2, 0.3 ) ] );
		const frames = run( warden( world ), standAt( 0, 0, 0 ), () => ( { child: kid( 0, - 6 ) } ), 6, { move: false } );
		expect( modes( frames ) ).toEqual( [ 'patrol' ] );

	} );

	it( 'a glimpse that ends drains the gauge: "?", then back to the round', () => {

		const frames = run( warden(), standAt( 0, 0, 0 ), ( t ) => ( { child: t < 0.6 ? kid( 0, - 6 ) : null } ), 8, { move: false } );
		expect( modes( frames ) ).toEqual( [ 'patrol', 'suspicious', 'patrol' ] );

	} );

} );

describe( 'hearing and the fixed check', () => {

	it( 'a shot: he turns, walks to the spot, looks left, right, ahead, and goes back', () => {

		const a = warden(), self = standAt( 0, 0, 0 );
		const frames = run( a, self, ( t ) => ( { sounds: t >= 0.5 && t < 0.55 ? [ { kind: 'shot', point: { x: 4, y: 0, z: 3 }, loudness: 12 } ] : [] } ), 20 );
		expect( modes( frames ) ).toEqual( [ 'patrol', 'suspicious', 'check', 'patrol' ] );
		const far = Math.max( ...frames.map( ( f ) => Math.hypot( f.pos.x - 4, f.pos.z - 3 ) < 1 ? 1 : 0 ) );
		expect( far ).toBe( 1 );
		expect( firstEvent( frames, 'gaveUp' ) ).toBeTruthy();

	} );

	it( 'a sound beyond its loudness is not heard', () => {

		const frames = run( warden(), standAt( 0, 0, 0 ), ( t ) => ( { sounds: t < 0.05 ? [ { kind: 'walk', point: { x: 0, y: 0, z: 5 }, loudness: 2 } ] : [] } ), 4, { move: false } );
		expect( modes( frames ) ).toEqual( [ 'patrol' ] );

	} );

} );

describe( 'alert, search and back', () => {

	it( 'a child seen then gone: chase, search the last seen spot, back to the round', () => {

		const a = warden(), self = standAt( 0, 0, 0 );
		const frames = run( a, self, ( t ) => ( { child: t < 3 ? kid( 0, - 6 ) : null } ), 30 );
		const m = modes( frames );
		expect( m.slice( 0, 3 ) ).toEqual( [ 'patrol', 'suspicious', 'alert' ] );
		expect( m ).toContain( 'search' );
		expect( m.at( - 1 ) ).toBe( 'patrol' );
		expect( allEvents( frames ).filter( ( e ) => e.type === 'caught' ) ).toHaveLength( 0 );

	} );

	it( 'catches a child that stays within reach', () => {

		const frames = run( warden(), standAt( 0, 0, 0 ), () => ( { child: kid( 0, - 3 ) } ), 8 );
		expect( firstEvent( frames, 'caught' ) ).toBeTruthy();

	} );

} );
