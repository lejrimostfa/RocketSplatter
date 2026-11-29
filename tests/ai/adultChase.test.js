// Chase and catch, losing the child behind a wall, and a bounded search
// over the last seen point and the flagged nav spots only.
import { describe, it, expect } from 'vitest';
import { box, createMockWorld } from './mockWorld.js';
import { adult, run, standAt, kid, allEvents, firstEvent, hd } from './adultWorld.js';

const types = ( frames ) => allEvents( frames ).map( ( e ) => e.type );

describe( 'chase and catch', () => {

	it( 'catches a child standing still in the open, scolds, then returns to the route', () => {

		const a = adult( createMockWorld() );
		const self = standAt( 0, 0 );
		const child = kid( 1, - 7 );
		const frames = run( a, self, () => ( { child } ), 14 );
		const saw = firstEvent( frames, 'sawChild' ), caught = firstEvent( frames, 'caught' );
		expect( saw ).toBeTruthy();
		expect( caught ).toMatchObject( { childId: 'kid' } );
		expect( caught.t ).toBeGreaterThan( saw.t );
		const at = frames.find( ( f ) => f.t === caught.t );
		expect( hd( at.pos, child.pos ) ).toBeLessThanOrEqual( a.params.catchRange );
		// He sprinted during the chase, never crouched.
		expect( frames.some( ( f ) => f.mode === 'chase' && f.input.sprint ) ).toBe( true );
		const modes = allEvents( frames ).filter( ( e ) => e.type === 'modeChanged' ).map( ( e ) => e.mode );
		expect( modes ).toEqual( [ 'curious', 'chase', 'scold', 'return', 'routine' ].filter( ( m ) => modes.includes( m ) ) );
		expect( modes.slice( - 3 ) ).toEqual( [ 'scold', 'return', 'routine' ] );
		const scold = frames.filter( ( f ) => f.mode === 'scold' );
		expect( scold.at( - 1 ).t - scold[ 0 ].t ).toBeCloseTo( a.params.scoldTime, 0 );
		expect( scold.every( ( f ) => f.input.moveX === 0 && f.input.moveZ === 0 ) ).toBe( true );
		// The caught line waits for the gap, it is not lost.
		expect( allEvents( frames ).some( ( e ) => e.type === 'said' && e.situation === 'caught' ) ).toBe( true );

	} );

	it( 'loses a child that vanishes behind a wall: search, gave up, back on the route', () => {

		const world = createMockWorld( [ box( 'wall', 6, 1.2, - 8, 0.15, 1.2, 4 ) ] );
		const a = adult( world );
		const self = standAt( 0, 0 );
		let gone = false;
		const frames = run( a, self, () => ( { child: gone ? kid( 9, - 8 ) : kid( 4, - 8 ) } ), 60, {
			until: ( out ) => { if ( out.events.some( ( e ) => e.type === 'sawChild' ) ) gone = true; return false; },
		} );
		const seq = types( frames ).filter( ( e ) => [ 'sawChild', 'lostChild', 'gaveUp', 'caught' ].includes( e ) );
		expect( seq ).toEqual( [ 'sawChild', 'lostChild', 'gaveUp' ] );
		const lost = firstEvent( frames, 'lostChild' );
		expect( lost.point ).toEqual( { x: 4, y: 0, z: - 8 } );
		expect( lost.t - firstEvent( frames, 'sawChild' ).t ).toBeGreaterThanOrEqual( a.params.loseTime );
		expect( frames.at( - 1 ).mode ).toBe( 'routine' );
		expect( hd( self.pos, { x: 0, z: 0 } ) ).toBeLessThan( 0.5 );
		// Never on the far side of the wall.
		expect( Math.max( ...frames.map( ( f ) => f.pos.x ) ) ).toBeLessThan( 6 );

	} );

} );

describe( 'search is bounded and not omniscient', () => {

	// Last seen at (0, -6). Spots by distance: h1 2 m, h2 4 m, e1 6 m, h4 8.6 m.
	// n1 is closer but not flagged, far is out of the search radius.
	const nav = {
		nodes: [
			{ id: 'n1', x: 1, z: - 6 }, { id: 'h1', x: 2, z: - 6, hide: true }, { id: 'h2', x: - 4, z: - 6, hide: true },
			{ id: 'e1', x: 0, z: - 12, exit: true }, { id: 'h4', x: 7, z: - 11, hide: true }, { id: 'far', x: 0, z: - 30, exit: true },
		],
		links: [ [ 'n1', 'h1' ], [ 'n1', 'h2' ], [ 'n1', 'e1' ], [ 'e1', 'h4' ], [ 'e1', 'far' ] ],
	};

	it( 'visits only the last seen point and the flagged spots nearest it, in distance order', () => {

		const hedge = box( 'hedgeX', 8.6, 0.8, - 12.6, 0.7, 0.8, 0.7, { passable: true } );
		const a = adult( createMockWorld( [ hedge ] ), { nav, params: { searchSpotsAlert: 0 } } );
		const self = standAt( 0, 0 );
		let gone = false;
		const hidden = kid( 8.6, - 12.6, { hidden: 'hedgeX' } );
		const frames = run( a, self, () => ( { child: gone ? hidden : kid( 0, - 6 ) } ), 70, {
			until: ( out ) => { if ( out.events.some( ( e ) => e.type === 'sawChild' ) ) gone = true; return false; },
		} );
		expect( types( frames ) ).toContain( 'lostChild' );
		expect( types( frames ) ).toContain( 'gaveUp' );
		expect( types( frames ) ).not.toContain( 'caught' );
		expect( a.state.search.visited ).toEqual( [ 'last', 'h1', 'h2', 'e1' ] );
		// He stood at each of them in turn.
		const inSearch = frames.filter( ( f ) => f.mode === 'search' );
		for ( const id of [ 'h1', 'h2', 'e1' ] ) {

			const n = nav.nodes.find( ( q ) => q.id === id );
			expect( Math.min( ...inSearch.map( ( f ) => hd( f.pos, n ) ) ), id ).toBeLessThan( 0.6 );

		}

		// Never near the hidden child, and back home.
		expect( Math.min( ...frames.filter( ( f ) => f.t > 3 ).map( ( f ) => hd( f.pos, hidden.pos ) ) ) ).toBeGreaterThan( 2 );
		expect( frames.at( - 1 ).mode ).toBe( 'routine' );

	} );

	it( 'gives up after searchTime, later when alert is high', () => {

		const length = ( alert ) => {

			const a = adult( createMockWorld(), { nav, params: { searchTime: 6, sightAlert: 0, searchSpots: 9, searchSpotsAlert: 0 } } );
			const self = standAt( 0, 0 );
			let gone = false;
			const frames = run( a, self, () => {

				if ( ! gone ) a.state.alert = Math.max( a.state.alert, alert );
				return { child: gone ? null : kid( 0, - 6 ) };

			}, 60, { until: ( out ) => { if ( out.events.some( ( e ) => e.type === 'sawChild' ) ) gone = true; return out.events.some( ( e ) => e.type === 'gaveUp' ); } } );
			return firstEvent( frames, 'gaveUp' ).t - firstEvent( frames, 'lostChild' ).t;

		};

		const calm = length( 0 ), angry = length( 1 );
		expect( calm ).toBeLessThanOrEqual( 6 + 0.1 );
		expect( angry ).toBeGreaterThan( calm + 2 );
		expect( angry ).toBeLessThanOrEqual( 12 + 0.1 );

	} );

} );
