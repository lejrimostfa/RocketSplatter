import { describe, it, expect } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createAmmo, AMMO_DEFAULTS, RELOAD_PHASES, reloadTime } from '../../src/game/ammo.js';

function setup( params ) {

	const bus = createBus(), log = [];
	for ( const t of [ 'ammoChanged', 'reloadStarted', 'reloadPhase', 'reloadEnded', 'markerEvent' ] ) bus.on( t, ( e ) => log.push( { type: t, ...e } ) );
	const ammo = createAmmo( { bus, playerId: 'you', params } );
	const run = ( seconds ) => { for ( let i = 0; i < Math.round( seconds * 60 ); i ++ ) ammo.update( 1 / 60 ); };
	return { ammo, log, run, of: ( type ) => log.filter( ( e ) => e.type === type ) };

}

describe( 'ammo', () => {

	it( 'starts with a full hopper and three pods', () => {

		const { ammo } = setup();
		expect( ammo.state.hopper ).toBe( 200 );
		expect( ammo.state.spare ).toBe( 420 );
		expect( ammo.pods ).toBe( 3 );
		expect( ammo.canFire() ).toBe( true );

	} );

	it( 'takes one ball per shot and says so', () => {

		const s = setup();
		expect( s.ammo.spend() ).toBe( true );
		expect( s.ammo.state.hopper ).toBe( 199 );
		expect( s.of( 'ammoChanged' ).pop() ).toMatchObject( { playerId: 'you', hopper: 199, capacity: 200, spare: 420, pods: 3, cause: 'shot' } );

	} );

	it( 'only clicks when the hopper is empty, and not on every frame', () => {

		const s = setup( { hopper: 2 } );
		s.ammo.spend(); s.ammo.spend();
		expect( s.ammo.canFire() ).toBe( false );
		expect( s.ammo.spend() ).toBe( false );
		expect( s.ammo.dry() ).toBe( true );
		expect( s.ammo.dry() ).toBe( false );
		s.run( 0.1 );
		expect( s.ammo.dry() ).toBe( false );
		s.run( 0.25 );
		expect( s.ammo.dry() ).toBe( true );
		expect( s.of( 'markerEvent' ).filter( ( e ) => e.kind === 'dryFire' ).length ).toBe( 2 );

	} );

	it( 'does not click while there are balls', () => {

		expect( setup().ammo.dry() ).toBe( false );

	} );

	it( 'a full pod takes 3.2 s, in five phases, and holds fire meanwhile', () => {

		const s = setup();
		for ( let i = 0; i < 180; i ++ ) s.ammo.spend();
		expect( reloadTime() ).toBeCloseTo( 3.2, 1 );
		expect( s.ammo.startReload() ).toBe( true );
		expect( s.of( 'reloadStarted' )[ 0 ] ).toMatchObject( { playerId: 'you', balls: 140 } );
		expect( s.of( 'reloadStarted' )[ 0 ].duration ).toBeCloseTo( reloadTime( 140 ), 6 );
		expect( s.ammo.canFire() ).toBe( false );
		expect( s.ammo.startReload() ).toBe( false );
		// Nothing is in the hopper before the lid is open.
		s.run( AMMO_DEFAULTS.fetch + AMMO_DEFAULTS.open - 0.05 );
		expect( s.ammo.state.hopper ).toBe( 20 );
		s.run( reloadTime() - AMMO_DEFAULTS.fetch - AMMO_DEFAULTS.open - 0.1 );
		expect( s.ammo.state.hopper ).toBe( 160 );
		expect( s.ammo.state.reloading ).toBe( true );
		expect( s.ammo.state.progress ).toBeGreaterThan( 0.9 );
		s.run( 0.3 );
		expect( s.ammo.state.hopper ).toBe( 160 );
		expect( s.ammo.state.spare ).toBe( 280 );
		expect( s.ammo.pods ).toBe( 2 );
		expect( s.ammo.canFire() ).toBe( true );
		expect( s.of( 'reloadEnded' ).pop() ).toMatchObject( { done: true } );
		expect( s.of( 'reloadPhase' ).map( ( e ) => e.phase ) ).toEqual( RELOAD_PHASES );
		expect( s.of( 'reloadPhase' ).reduce( ( a, e ) => a + e.duration, 0 ) ).toBeCloseTo( reloadTime( 140 ), 6 );

	} );

	it( 'pours ball by ball: the count rises through the pour, one event per ball', () => {

		const s = setup();
		for ( let i = 0; i < 200; i ++ ) s.ammo.spend();
		s.ammo.startReload();
		s.run( AMMO_DEFAULTS.fetch + AMMO_DEFAULTS.open );
		const seen = [];
		for ( let i = 0; i < 8; i ++ ) { s.run( 0.2 ); seen.push( s.ammo.state.hopper ); }
		for ( let i = 1; i < seen.length; i ++ ) expect( seen[ i ] ).toBeGreaterThanOrEqual( seen[ i - 1 ] );
		expect( seen[ 0 ] ).toBeGreaterThan( 10 );
		expect( seen[ 0 ] ).toBeLessThan( 30 );
		expect( seen[ 3 ] ).toBeGreaterThan( 60 );
		expect( seen[ 3 ] ).toBeLessThan( 85 );
		expect( seen[ 7 ] ).toBe( 140 );
		const pours = s.of( 'ammoChanged' ).filter( ( e ) => e.cause === 'pour' );
		expect( pours.length ).toBe( 140 );
		expect( pours.map( ( e ) => e.hopper ) ).toEqual( Array.from( { length: 140 }, ( _, i ) => i + 1 ) );
		// The balls knock while they run, and the lid clicks twice.
		s.run( 1 );
		expect( s.of( 'markerEvent' ).filter( ( e ) => e.kind === 'reload' ).length ).toBeGreaterThanOrEqual( 4 );
		expect( s.of( 'markerEvent' ).filter( ( e ) => e.kind === 'lid' ).length ).toBe( 2 );

	} );

	it( 'a short pour makes a short reload', () => {

		const s = setup();
		for ( let i = 0; i < 9; i ++ ) s.ammo.spend();
		s.ammo.startReload();
		expect( s.of( 'reloadStarted' )[ 0 ] ).toMatchObject( { balls: 9 } );
		s.run( reloadTime( 9 ) + 0.05 );
		expect( s.ammo.state ).toMatchObject( { hopper: 200, spare: 411, reloading: false } );

	} );

	it( 'one long step pours the same as many short ones', () => {

		const s = setup();
		for ( let i = 0; i < 200; i ++ ) s.ammo.spend();
		s.ammo.startReload();
		s.ammo.update( 10 );
		expect( s.ammo.state ).toMatchObject( { hopper: 140, spare: 280, reloading: false } );
		expect( s.of( 'reloadPhase' ).map( ( e ) => e.phase ) ).toEqual( RELOAD_PHASES );

	} );

	it( 'pours only what fits and keeps the rest', () => {

		const s = setup();
		for ( let i = 0; i < 50; i ++ ) s.ammo.spend();
		s.ammo.startReload(); s.run( 4 );
		expect( s.ammo.state.hopper ).toBe( 200 );
		expect( s.ammo.state.spare ).toBe( 370 );
		expect( s.ammo.pods ).toBe( 3 );

	} );

	it( 'refuses a reload with a full hopper or no spare', () => {

		const s = setup();
		expect( s.ammo.startReload() ).toBe( false );
		const e = setup( { pods: 0 } );
		e.ammo.spend();
		expect( e.ammo.startReload() ).toBe( false );

	} );

	it( 'a reload cut short before the pour pours nothing', () => {

		const s = setup();
		for ( let i = 0; i < 100; i ++ ) s.ammo.spend();
		s.ammo.startReload(); s.run( 0.7 );
		expect( s.ammo.cancel() ).toBe( true );
		expect( s.ammo.state.hopper ).toBe( 100 );
		expect( s.ammo.state.spare ).toBe( 420 );
		expect( s.ammo.canFire() ).toBe( true );
		expect( s.of( 'reloadEnded' ).pop() ).toMatchObject( { done: false } );
		expect( s.ammo.cancel() ).toBe( false );

	} );

	it( 'a reload cut short in the pour keeps the balls already in', () => {

		const s = setup();
		for ( let i = 0; i < 200; i ++ ) s.ammo.spend();
		s.ammo.startReload(); s.run( AMMO_DEFAULTS.fetch + AMMO_DEFAULTS.open + 0.5 );
		s.ammo.cancel();
		const got = s.ammo.state.hopper;
		expect( got ).toBeGreaterThan( 35 );
		expect( got ).toBeLessThan( 55 );
		expect( s.ammo.state.spare ).toBe( 420 - got );
		expect( s.ammo.pods ).toBe( 3 );
		s.run( 3 );
		expect( s.ammo.state.hopper ).toBe( got );
		expect( s.ammo.canFire() ).toBe( true );

	} );

	it( 'runs dry for good once the pods are gone', () => {

		const s = setup( { hopper: 10, pod: 10, pods: 1 } );
		for ( let i = 0; i < 10; i ++ ) s.ammo.spend();
		s.ammo.startReload(); s.run( 4 );
		expect( s.ammo.state.hopper ).toBe( 10 );
		for ( let i = 0; i < 10; i ++ ) s.ammo.spend();
		expect( s.ammo.startReload() ).toBe( false );
		expect( s.ammo.canFire() ).toBe( false );

	} );

	it( 'an endless supply never runs out of pods', () => {

		const s = setup( { pods: Infinity } );
		for ( let i = 0; i < 200; i ++ ) s.ammo.spend();
		s.ammo.startReload(); s.run( 4 );
		expect( s.ammo.state.hopper ).toBe( 140 );
		expect( s.ammo.state.spare ).toBe( Infinity );
		expect( s.ammo.pods ).toBe( Infinity );

	} );

	it( 'refills for a new round', () => {

		const s = setup();
		for ( let i = 0; i < 200; i ++ ) s.ammo.spend();
		s.ammo.startReload(); s.run( 1 );
		s.ammo.refill();
		expect( s.ammo.state ).toMatchObject( { hopper: 200, spare: 420, reloading: false } );
		expect( s.of( 'reloadEnded' ).pop() ).toMatchObject( { done: false } );
		expect( s.of( 'ammoChanged' ).pop() ).toMatchObject( { hopper: 200, cause: 'refill' } );

	} );

} );
