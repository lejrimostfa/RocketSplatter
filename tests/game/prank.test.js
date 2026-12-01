import { describe, it, expect } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createPrank, PRANK_DEFAULTS } from '../../src/game/prank.js';
import { createCoverage } from '../../src/game/coverage.js';
import { buildVillageColliders } from '../../src/game/village.js';

const CARS = buildVillageColliders().filter( ( c ) => c.id === 'car' || c.id === 'carCabin' );
const CAR = { top: CARS[ 0 ].center.y + CARS[ 0 ].half.y };

function setup( params ) {

	const bus = createBus(), log = [];
	for ( const t of [ 'prankStarted', 'prankClock', 'carCovered', 'escapeStarted', 'escapeClock', 'childFound', 'ballChanged', 'childCaught', 'prankEnded' ] ) bus.on( t, ( e ) => log.push( { type: t, ...e } ) );
	const prank = createPrank( { bus, childId: 'you', params, coverage: createCoverage( { boxes: CARS } ) } );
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

	it( 'paint the goal share of the car, then hide a minute: won', () => {

		const s = setup( { coverGoal: 0.1 } );
		s.prank.start();
		s.hit( 'gardenWall', at( 3, - 2, 1 ) );
		expect( s.prank.state.cover ).toBe( 0 );
		// The car's roof, splat after splat, until a tenth of the car is painted.
		for ( let i = 0; s.prank.state.phase === 'out' && i < 80; i ++ ) s.hit( 'car', at( - 0.3 + ( i % 4 ) * 0.4, - 5.9 + Math.floor( i / 4 ) * 0.4, CAR.top ) );
		expect( s.prank.state.phase ).toBe( 'escape' );
		expect( s.prank.state.cover ).toBeGreaterThanOrEqual( 0.1 );
		expect( s.of( 'carCovered' ).length ).toBeGreaterThan( 3 );
		expect( s.of( 'escapeStarted' ) ).toEqual( [ { type: 'escapeStarted', time: 60 } ] );
		// The outing clock has stopped. The minute runs.
		const left = s.prank.state.left;
		for ( let i = 0; i < 59; i ++ ) s.prank.update( 1 );
		expect( s.prank.state.left ).toBe( left );
		expect( s.prank.state.phase ).toBe( 'escape' );
		s.prank.update( 1.1 );
		expect( s.prank.state.phase ).toBe( 'won' );
		expect( s.of( 'prankEnded' )[ 0 ] ).toMatchObject( { result: 'escaped', seen: false, caught: 0 } );

	} );

	it( 'seen or caught while hiding: the minute starts over, no time lost', () => {

		const s = setup( { coverGoal: 0.005 } ); // one splat
		s.prank.start();
		s.hit( 'car', at( 0.45, - 5.5, CAR.top ) );
		expect( s.prank.state.phase ).toBe( 'escape' );
		for ( let i = 0; i < 50; i ++ ) s.prank.update( 1 );
		s.prank.seen( 'cop' );
		expect( s.prank.state.escapeLeft ).toBe( 60 );
		expect( s.of( 'childFound' )[ 0 ] ).toMatchObject( { adultId: 'cop', time: 60 } );
		for ( let i = 0; i < 30; i ++ ) s.prank.update( 1 );
		s.prank.caught( 'mayor' );
		expect( s.prank.state.escapeLeft ).toBe( 60 );
		expect( s.of( 'childCaught' )[ 0 ] ).toMatchObject( { lost: 0 } );
		for ( let i = 0; i < 61; i ++ ) s.prank.update( 1 );
		expect( s.of( 'prankEnded' )[ 0 ] ).toMatchObject( { result: 'escaped', seen: true, caught: 1 } );

	} );

	it( 'is lost when the clock runs out', () => {

		const s = setup( { time: 3 } );
		s.prank.start();
		for ( let i = 0; i < 200; i ++ ) s.prank.update( 1 / 60, far );
		expect( s.of( 'prankEnded' ) ).toEqual( [ { type: 'prankEnded', result: 'timeout', seen: false, caught: 0, left: 0 } ] );
		expect( s.prank.state.phase ).toBe( 'lost' );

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
		expect( f.sounds.map( ( x ) => [ x.kind, x.loudness ] ) ).toEqual( [ [ 'shot', 7 ], [ 'impact', 4 ], [ 'impact', 4 ], [ 'sprint', 4 ] ] ); // a crawl is silent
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

	it( 'soap takes marks off, leaves a wet patch, and cleans the car', () => {

		const s = setup();
		s.prank.start();
		s.hit( 'car', at( 0.45, - 5, CAR.top ) );
		s.hit( 'gardenWall', at( 3, 0, 1 ) );
		const painted = s.prank.state.cover;
		expect( painted ).toBeGreaterThan( 0 );
		s.hit( 'car', at( 0.45, - 5, CAR.top ), { kind: 'soap' } );
		expect( s.prank.evidence.map( ( e ) => e.kind ) ).toEqual( [ 'paint', 'wet' ] );
		expect( s.prank.evidence[ 0 ].colliderId ).toBe( 'gardenWall' );
		expect( s.prank.state.cover ).toBe( 0 );
		expect( s.prank.state.phase ).toBe( 'out' );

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
