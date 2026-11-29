// Evidence is not a culprit: paint on the car makes him angry with no idea
// who or where, a trail of prints is followed in order, a single print is not,
// soap makes him curious, and a mark is seen only in view.
import { describe, it, expect } from 'vitest';
import { box, createMockWorld } from './mockWorld.js';
import { adult, run, standAt, kid, allEvents, hd } from './adultWorld.js';

const print = ( id, x, z, t ) => ( { id, kind: 'footprint', point: { x, y: 0, z }, t, colliderId: 'ground' } );

describe( 'evidence is not a culprit', () => {

	it( 'paint on the car raises alert and never sets a target on the child', () => {

		const car = box( 'car', 0, 0.85, - 5, 0.9, 0.35, 2.2, { surface: 'plastic' } );
		// The child hides behind a wall far behind him.
		const wall = box( 'wall', 8, 1.2, 9, 3, 1.2, 0.15 );
		const world = createMockWorld( [ car, wall ] );
		const child = kid( 8, 11 );
		const paint = { id: 'p1', kind: 'paint', point: { x: 0.2, y: 0.9, z: - 2.8 }, t: 0, colliderId: 'car' };
		const a = adult( world );
		const self = standAt( 0, 0 );
		const frames = [];
		run( a, self, () => ( { child, evidence: [ paint ] } ), 40, { until: ( out, b ) => { frames.push( { target: b.state.target && { ...b.state.target } } ); return false; } } );
		const b = adult( world );
		const ev = allEvents( run( b, standAt( 0, 0 ), () => ( { child, evidence: [ paint ] } ), 1 ) );
		expect( ev.find( ( e ) => e.type === 'sawEvidence' ) ).toMatchObject( { kind: 'paint', evidenceId: 'p1' } );
		expect( ev.some( ( e ) => e.type === 'said' && e.situation === 'paint' ) ).toBe( true );
		expect( b.state.alert ).toBeGreaterThan( 0.45 );
		expect( a.state.knows.paint ).toBe( true );
		expect( a.state.alert ).toBeGreaterThan( 0.3 ); // it fades slowly
		expect( a.state.knows.lastSeen ).toBeNull();
		for ( const f of frames ) if ( f.target ) expect( hd( f.target, child.pos ) ).toBeGreaterThan( 3 );
		// He went to look at the car, then searched round it, and came back.
		expect( frames.some( ( f ) => f.target && hd( f.target, paint.point ) < 0.1 ) ).toBe( true );

	} );

	it( 'paint makes his walk faster and his search longer', () => {

		const world = createMockWorld( [ box( 'car', 0, 0.85, - 5, 0.9, 0.35, 2.2 ) ] );
		const a = adult( world, { route: [ { x: 0, z: 3, wait: 1000 } ] } );
		const calm = run( a, standAt( 0, 3 ), null, 0.5, { move: false } );
		const paint = { id: 'p1', kind: 'paint', point: { x: 0.2, y: 0.9, z: - 2.8 }, colliderId: 'car' };
		const self = standAt( 0, 0 );
		let searchFrom = null;
		const angry = run( a, self, () => ( { evidence: [ paint ] } ), 20, { t0: 1, until: ( out, b, t ) => {

			if ( b.state.mode === 'search' && searchFrom === null ) searchFrom = t;
			return searchFrom !== null;

		} } );
		const walking = angry.filter( ( f ) => f.mode === 'investigate' && Math.hypot( f.input.moveX, f.input.moveZ ) > 0.1 );
		expect( calm.every( ( f ) => f.input.moveX === 0 && f.input.moveZ === 0 ) ).toBe( true );
		expect( walking.length ).toBeGreaterThan( 5 );
		expect( Math.max( ...walking.map( ( f ) => Math.hypot( f.input.moveX, f.input.moveZ ) ) ) ).toBeGreaterThan( a.params.walkStick + 0.04 );
		// The search after the car lasts longer than a calm one.
		expect( a.state.search.until - searchFrom ).toBeGreaterThan( a.params.searchTime * 1.4 );
		expect( a.state.search.spots[ 0 ].point ).toEqual( paint.point );

	} );

	it( 'follows a trail of three prints from the oldest to the newest, then looks round', () => {

		const prints = [ print( 'f2', 0, - 4.6, 2 ), print( 'f1', - 1.5, - 4, 1 ), print( 'f3', 1.5, - 4, 3 ) ];
		const a = adult( createMockWorld() );
		const self = standAt( 0, 0 );
		const frames = run( a, self, () => ( { evidence: prints } ), 25 );
		const ev = allEvents( frames );
		expect( ev.filter( ( e ) => e.type === 'sawEvidence' ).map( ( e ) => e.evidenceId ).sort() ).toEqual( [ 'f1', 'f2', 'f3' ] );
		expect( ev.some( ( e ) => e.type === 'said' && e.situation === 'prints' ) ).toBe( true );
		const closest = ( p ) => frames.reduce( ( b, f ) => ( hd( f.pos, p.point ) < b.d ? { d: hd( f.pos, p.point ), t: f.t } : b ), { d: Infinity, t: 0 } );
		const [ c1, c2, c3 ] = [ prints[ 1 ], prints[ 0 ], prints[ 2 ] ].map( closest );
		for ( const c of [ c1, c2, c3 ] ) expect( c.d ).toBeLessThan( 0.6 );
		expect( c1.t ).toBeLessThan( c2.t );
		expect( c2.t ).toBeLessThan( c3.t );
		// He looks round at the last print, then goes back.
		expect( frames.at( - 1 ).mode ).toBe( 'routine' );

	} );

	it( 'never follows a single print, only looks at it', () => {

		const a = adult( createMockWorld() );
		const self = standAt( 0, 0 );
		const frames = run( a, self, () => ( { evidence: [ print( 'f1', 1, - 5, 1 ) ] } ), 8 );
		expect( allEvents( frames ).some( ( e ) => e.type === 'sawEvidence' ) ).toBe( true );
		expect( frames.some( ( f ) => f.mode === 'curious' ) ).toBe( true );
		expect( frames.some( ( f ) => f.mode === 'investigate' ) ).toBe( false );
		expect( Math.max( ...frames.map( ( f ) => hd( f.pos, { x: 0, z: 0 } ) ) ) ).toBeLessThan( 0.05 );

	} );

	it( 'is curious about soap, and blind to marks behind him or behind a wall', () => {

		const wet = { id: 'w1', kind: 'wet', point: { x: 0, y: 0, z: - 4 }, t: 0 };
		const a = adult( createMockWorld() );
		const frames = run( a, standAt( 0, 0 ), () => ( { evidence: [ wet ] } ), 1, { move: false } );
		expect( frames.some( ( f ) => f.mode === 'curious' ) ).toBe( true );
		expect( allEvents( frames ).some( ( e ) => e.type === 'said' && e.situation === 'wet' ) ).toBe( true );

		const behind = { id: 'p1', kind: 'paint', point: { x: 0, y: 0.5, z: 5 }, t: 0, colliderId: 'car' };
		const hidden = { id: 'p2', kind: 'paint', point: { x: 0, y: 0.5, z: - 6 }, t: 0, colliderId: 'car' };
		const b = adult( createMockWorld( [ box( 'wall', 0, 1.2, - 3, 2, 1.2, 0.15 ) ] ) );
		const f2 = run( b, standAt( 0, 0 ), () => ( { evidence: [ behind, hidden ] } ), 2, { move: false } );
		expect( allEvents( f2 ).some( ( e ) => e.type === 'sawEvidence' ) ).toBe( false );
		expect( b.state.alert ).toBe( 0 );

	} );

} );
