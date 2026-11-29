import { describe, it, expect } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createPrank, PRANK_DEFAULTS } from '../../src/game/prank.js';

function setup( params ) {

	const bus = createBus(), log = [];
	for ( const t of [ 'prankStarted', 'prankClock', 'targetMarked', 'ballChanged', 'childCaught', 'prankEnded' ] ) bus.on( t, ( e ) => log.push( { type: t, ...e } ) );
	const prank = createPrank( { bus, childId: 'you', params } );
	const hit = ( colliderId, point, o = {} ) => bus.emit( 'paintballImpact', { shooterId: 'you', colliderId, point, surface: 'plastic', outcome: 'break', kind: 'paint', playerId: null, ...o } );
	const step = ( point, surface = 'concrete', kind = 'walk' ) => bus.emit( 'footstep', { playerId: 'you', point, surface, kind } );
	return { bus, prank, log, hit, step, of: ( type ) => log.filter( ( e ) => e.type === type ) };

}

const far = { x: 5, z: 0 }, at = ( x, z, y = 0 ) => ( { x, y, z } );

describe( 'an outing', () => {

	it( 'starts with five minutes and ticks once a second', () => {

		const s = setup();
		expect( s.prank.state.phase ).toBe( 'idle' );
		s.prank.start();
		expect( s.of( 'prankStarted' )[ 0 ] ).toMatchObject( { time: 300, target: 'car' } );
		for ( let i = 0; i < 150; i ++ ) s.prank.update( 1 / 60, far );
		expect( s.of( 'prankClock' ).map( ( e ) => e.left ) ).toEqual( [ 300, 299, 298 ] );

	} );

	it( 'is won by paint on the car, then home. Not by going home clean', () => {

		const s = setup();
		s.prank.start();
		s.prank.update( 1, PRANK_DEFAULTS.home );
		expect( s.prank.state.phase ).toBe( 'out' );
		s.hit( 'gardenWall', at( 3, - 2, 1 ) );
		expect( s.of( 'targetMarked' ).length ).toBe( 0 );
		s.hit( 'car', at( 0.4, - 4, 0.9 ) );
		s.hit( 'carCabin', at( 0.4, - 3.5, 1.5 ) );
		expect( s.of( 'targetMarked' ) ).toEqual( [ { type: 'targetMarked', colliderId: 'car', marks: 1 } ] );
		s.prank.update( 1, far );
		expect( s.prank.state.phase ).toBe( 'out' );
		s.prank.update( 1, { x: PRANK_DEFAULTS.home.x + 0.5, z: PRANK_DEFAULTS.home.z } );
		expect( s.prank.state.phase ).toBe( 'won' );
		expect( s.of( 'prankEnded' )[ 0 ] ).toMatchObject( { result: 'home', seen: false, caught: 0 } );
		expect( s.of( 'prankEnded' )[ 0 ].left ).toBeCloseTo( 297, 6 );

	} );

	it( 'is lost when the clock runs out', () => {

		const s = setup( { time: 3 } );
		s.prank.start();
		for ( let i = 0; i < 200; i ++ ) s.prank.update( 1 / 60, far );
		expect( s.of( 'prankEnded' ) ).toEqual( [ { type: 'prankEnded', result: 'timeout', seen: false, caught: 0, left: 0 } ] );
		expect( s.prank.state.phase ).toBe( 'lost' );

	} );

	it( 'being carried home with a painted car is not a win: the child must go out and come back', () => {

		const s = setup();
		s.prank.start();
		s.prank.update( 0.1, far );
		s.hit( 'car', at( 0.4, - 4, 0.9 ) );
		s.prank.caught();
		s.prank.update( 0.1, PRANK_DEFAULTS.home );
		expect( s.prank.state.phase ).toBe( 'out' );
		s.prank.update( 0.1, far );
		s.prank.update( 0.1, PRANK_DEFAULTS.home );
		expect( s.prank.state.phase ).toBe( 'won' );
		expect( s.of( 'prankEnded' )[ 0 ] ).toMatchObject( { result: 'home', seen: true, caught: 1 } );

	} );

	it( 'being caught costs time and is remembered, and the outing goes on', () => {

		const s = setup();
		s.prank.start();
		s.prank.seen();
		s.prank.caught();
		expect( s.of( 'childCaught' )[ 0 ] ).toMatchObject( { count: 1, lost: PRANK_DEFAULTS.caughtCost } );
		expect( s.prank.state ).toMatchObject( { phase: 'out', seen: true, caught: 1, left: 300 - PRANK_DEFAULTS.caughtCost } );

	} );

} );

describe( 'what the street knows', () => {

	it( 'hands each sound over once, with how far it carries', () => {

		const s = setup();
		s.prank.start();
		s.bus.emit( 'shotFired', { shooterId: 'you', origin: at( 1, 2, 1.2 ) } );
		s.hit( 'car', at( 0, - 4, 1 ) );
		s.hit( null, at( 5, 5, 0 ), { colliderId: 'ground', surface: 'grass' } );
		s.step( at( 0, 0 ), 'concrete', 'sprint' );
		s.step( at( 0, 0 ), 'concrete', 'crawl' );
		s.bus.emit( 'shotFired', { shooterId: 'someone', origin: at( 0, 0 ) } );
		const f = s.prank.frame();
		expect( f.sounds.map( ( x ) => [ x.kind, x.loudness ] ) ).toEqual( [ [ 'shot', 12 ], [ 'impact', 8 ], [ 'impact', 5 ], [ 'sprint', 4 ] ] ); // a crawl is silent
		expect( s.prank.frame().sounds ).toEqual( [] );

	} );

	it( 'keeps paint marks as evidence with their place, and forgets the oldest', () => {

		const s = setup( { evidenceMax: 3 } );
		s.prank.start();
		for ( let i = 0; i < 5; i ++ ) s.hit( 'gardenWall', at( i, 0, 1 ) );
		expect( s.prank.evidence.map( ( e ) => e.point.x ) ).toEqual( [ 2, 3, 4 ] );
		expect( s.prank.evidence[ 0 ] ).toMatchObject( { kind: 'paint', colliderId: 'gardenWall' } );
		// A ball that hits a person leaves nothing on the street.
		s.hit( null, at( 9, 9 ), { playerId: 'mayor' } );
		expect( s.prank.evidence.length ).toBe( 3 );

	} );

	it( 'leaves muddy footprints after the ditch, fewer at each step', () => {

		const s = setup();
		s.prank.start();
		s.step( at( 0, 0 ) );
		expect( s.prank.evidence.length ).toBe( 0 ); // clean soles
		s.step( at( - 4.7, 0, - 1.4 ), 'mud' );
		for ( let i = 1; i <= 12; i ++ ) s.step( at( - 3 + i * 0.5, 0 ) );
		const prints = s.prank.evidence.filter( ( e ) => e.kind === 'footprint' );
		expect( prints.length ).toBeGreaterThanOrEqual( 5 );
		expect( prints.length ).toBeLessThan( 12 );
		for ( let i = 1; i < prints.length; i ++ ) expect( prints[ i ].t ).toBeGreaterThanOrEqual( prints[ i - 1 ].t );

	} );

	it( 'soap takes marks off, leaves a wet patch, and can undo the target', () => {

		const s = setup();
		s.prank.start();
		s.hit( 'car', at( 0.4, - 4, 0.9 ) );
		s.hit( 'gardenWall', at( 3, 0, 1 ) );
		s.hit( 'car', at( 0.5, - 4.1, 0.9 ), { kind: 'soap' } );
		expect( s.prank.evidence.map( ( e ) => e.kind ) ).toEqual( [ 'paint', 'wet' ] );
		expect( s.prank.evidence[ 0 ].colliderId ).toBe( 'gardenWall' );
		expect( s.of( 'targetMarked' ).map( ( e ) => e.marks ) ).toEqual( [ 1, 0 ] );
		s.prank.update( 1, PRANK_DEFAULTS.home );
		expect( s.prank.state.phase ).toBe( 'out' ); // a clean car is no prank

	} );

	it( 'soap on the ground is slippery for a while', () => {

		const s = setup();
		s.prank.start();
		s.hit( null, at( 2, 2 ), { colliderId: 'ground', surface: 'concrete', kind: 'soap' } );
		expect( s.prank.slickAt( 2.4, 2.3 ) ).toBe( true );
		expect( s.prank.slickAt( 4, 2 ) ).toBe( false );
		s.prank.update( PRANK_DEFAULTS.slickTime + 1, far );
		expect( s.prank.slickAt( 2, 2 ) ).toBe( false );

	} );

	it( 'swaps between paint and soap, and says so', () => {

		const s = setup();
		expect( s.prank.swapBall() ).toBe( 'soap' );
		expect( s.prank.swapBall() ).toBe( 'paint' );
		expect( s.of( 'ballChanged' ).map( ( e ) => e.kind ) ).toEqual( [ 'soap', 'paint' ] );

	} );

	it( 'hears and records nothing before the outing starts or after it ends', () => {

		const s = setup( { time: 1 } );
		s.hit( 'car', at( 0, - 4, 1 ) );
		expect( s.prank.evidence.length ).toBe( 0 );
		s.prank.start();
		s.prank.update( 2, far );
		s.hit( 'car', at( 0, - 4, 1 ) );
		expect( s.prank.evidence.length ).toBe( 0 );
		expect( s.prank.frame().sounds ).toEqual( [] );

	} );

} );
