// The adult's route, and his sight of the child: delay, field of view, walls,
// hedges, postures, and no tracking once the line of sight breaks.
import { describe, it, expect } from 'vitest';
import { box, createMockWorld } from './mockWorld.js';
import { adult, run, kid, firstEvent, standAt, hd } from './adultWorld.js';

describe( 'the route', () => {

	it( 'walks the loop in order and waits at each stop', () => {

		const route = [ { x: 0, z: 0, wait: 1 }, { x: 4, z: 0, wait: 2 }, { x: 4, z: - 4, wait: 0.5, face: 1 } ];
		const a = adult( createMockWorld(), { route } );
		const self = standAt( 0, 0 );
		const frames = run( a, self, null, 30 );
		// Stays: runs of frames within 0.3 m of a stop with no move input.
		const stays = [];
		for ( const f of frames ) {

			const i = route.findIndex( ( r ) => hd( r, f.pos ) < 0.5 );
			const still = Math.hypot( f.input.moveX, f.input.moveZ ) < 1e-9;
			const last = stays[ stays.length - 1 ];
			if ( i >= 0 && still ) {

				if ( last && last.i === i && f.t - last.end < 0.11 ) last.end = f.t; else stays.push( { i, start: f.t, end: f.t } );

			}

		}

		const order = stays.filter( ( s ) => s.end - s.start > 0.2 ).map( ( s ) => s.i );
		expect( order.slice( 0, 7 ) ).toEqual( [ 0, 1, 2, 0, 1, 2, 0 ] );
		const long = ( i ) => stays.filter( ( s ) => s.i === i && s.end - s.start > 0.2 )[ 1 ];
		expect( long( 1 ).end - long( 1 ).start ).toBeCloseTo( 2, 0 );
		expect( long( 0 ).end - long( 0 ).start ).toBeCloseTo( 1, 0 );
		expect( frames.every( ( f ) => f.mode === 'routine' ) ).toBe( true );
		// At the stop with a facing, he turns to it.
		const at2 = frames.filter( ( f ) => hd( f.pos, route[ 2 ] ) < 0.5 && Math.hypot( f.input.moveX, f.input.moveZ ) < 1e-9 );
		expect( at2.some( ( f ) => Math.abs( f.input.yaw - 1 ) < 0.02 ) ).toBe( true );

	} );

} );

describe( 'sight is honest', () => {

	const sawAt = ( world, child, seconds = 6, params ) => {

		const a = adult( world, { params } );
		const frames = run( a, standAt( 0, 0 ), () => ( { child } ), seconds, { move: false } );
		const e = firstEvent( frames, 'sawChild' );
		return e ? e.t : null;

	};

	it( 'notices a child in the open in front after a delay, shorter when closer', () => {

		const near = sawAt( createMockWorld(), kid( 0, - 3 ) );
		const mid = sawAt( createMockWorld(), kid( 0, - 10 ) );
		const far = sawAt( createMockWorld(), kid( 0, - 18 ) );
		expect( near ).toBeGreaterThan( 0.2 );
		expect( near ).toBeLessThan( mid );
		expect( mid ).toBeLessThan( far );
		expect( far ).toBeLessThan( 4 );
		// Out of range: never.
		expect( sawAt( createMockWorld(), kid( 0, - 24 ) ) ).toBeNull();

	} );

	it( 'never sees a child behind him beyond the all round range, but feels one right behind', () => {

		expect( sawAt( createMockWorld(), kid( 0, 4 ) ) ).toBeNull();
		expect( sawAt( createMockWorld(), kid( 3, 3 ) ) ).toBeNull();
		expect( sawAt( createMockWorld(), kid( 0, 1.2 ) ) ).not.toBeNull();

	} );

	it( 'never sees through a wall or into a hedge from 3 m', () => {

		const wall = box( 'wall', 0, 1, - 3, 2, 1, 0.1 );
		expect( sawAt( createMockWorld( [ wall ] ), kid( 0, - 6 ) ) ).toBeNull();
		const hedge = box( 'hedge', 0, 0.8, - 3, 0.6, 0.8, 0.6, { passable: true } );
		expect( sawAt( createMockWorld( [ hedge ] ), kid( 0, - 3, { hidden: 'hedge' } ) ) ).toBeNull();
		// A hedge between them hides a child that is not inside it.
		expect( sawAt( createMockWorld( [ hedge ] ), kid( 0, - 5 ) ) ).toBeNull();
		// Right next to the hedge he sees the child inside.
		const close = box( 'hedge', 0, 0.8, - 1.0, 0.6, 0.8, 0.6, { passable: true } );
		expect( sawAt( createMockWorld( [ close ] ), kid( 0, - 1.0, { hidden: 'hedge' } ) ) ).not.toBeNull();

	} );

	it( 'sees a crouched or prone child less far', () => {

		expect( sawAt( createMockWorld(), kid( 0, - 16 ), 8 ) ).not.toBeNull();
		expect( sawAt( createMockWorld(), kid( 0, - 16, { posture: 'crouch', eyeHeight: 0.8 } ), 8 ) ).toBeNull();
		expect( sawAt( createMockWorld(), kid( 0, - 9, { posture: 'prone', eyeHeight: 0.3 } ), 8 ) ).toBeNull();
		expect( sawAt( createMockWorld(), kid( 0, - 6, { posture: 'prone', eyeHeight: 0.3 } ), 8 ) ).not.toBeNull();

	} );

	it( 'keeps only the last seen point once the line of sight breaks', () => {

		const world = createMockWorld( [ box( 'wall', 5, 1, - 10, 2, 1, 0.1 ) ] );
		const a = adult( world );
		const self = standAt( 0, 0 );
		let hidden = false;
		const frames = run( a, self, () => ( { child: hidden ? kid( 5, - 14, { vel: { x: 0, y: 0, z: - 2 } } ) : kid( 2, - 9, { vel: { x: 1, y: 0, z: - 1 } } ) } ), 4, {
			move: false, until: ( out ) => { if ( out.events.some( ( e ) => e.type === 'sawChild' ) ) hidden = true; return false; },
		} );
		expect( firstEvent( frames, 'sawChild' ) ).toBeTruthy();
		expect( a.state.knows.childSeen ).toBe( false );
		expect( a.state.knows.lastSeen.point ).toEqual( { x: 2, y: 0, z: - 9 } );
		expect( a.state.knows.lastSeen.vel ).toEqual( { x: 1, y: 0, z: - 1 } );
		// He heads for the last seen point, never the true one.
		expect( a.state.target ).toEqual( { x: 2, y: 0, z: - 9 } );
		expect( frames.every( ( f ) => f.mode !== 'scold' ) ).toBe( true );

	} );

} );
