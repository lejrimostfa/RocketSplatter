import { describe, it, expect } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createAmmo, AMMO_DEFAULTS } from '../../src/game/ammo.js';

function setup( params ) {

	const bus = createBus(), log = [];
	for ( const t of [ 'ammoChanged', 'reloadStarted', 'reloadEnded', 'markerEvent' ] ) bus.on( t, ( e ) => log.push( { type: t, ...e } ) );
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
		expect( s.of( 'ammoChanged' ).pop() ).toMatchObject( { playerId: 'you', hopper: 199, capacity: 200, spare: 420, pods: 3 } );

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

	it( 'pours one pod in the reload time, and holds fire meanwhile', () => {

		const s = setup();
		for ( let i = 0; i < 180; i ++ ) s.ammo.spend();
		expect( s.ammo.startReload() ).toBe( true );
		expect( s.of( 'reloadStarted' )[ 0 ] ).toMatchObject( { playerId: 'you', duration: AMMO_DEFAULTS.reloadTime } );
		expect( s.of( 'markerEvent' ).some( ( e ) => e.kind === 'reload' ) ).toBe( true );
		expect( s.ammo.canFire() ).toBe( false );
		expect( s.ammo.startReload() ).toBe( false );
		s.run( AMMO_DEFAULTS.reloadTime - 0.2 );
		expect( s.ammo.state.hopper ).toBe( 20 );
		expect( s.ammo.state.progress ).toBeGreaterThan( 0.9 );
		s.run( 0.3 );
		expect( s.ammo.state.hopper ).toBe( 160 );
		expect( s.ammo.state.spare ).toBe( 280 );
		expect( s.ammo.pods ).toBe( 2 );
		expect( s.ammo.canFire() ).toBe( true );
		expect( s.of( 'reloadEnded' ).pop() ).toMatchObject( { done: true } );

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

	it( 'a reload cut short pours nothing', () => {

		const s = setup();
		for ( let i = 0; i < 100; i ++ ) s.ammo.spend();
		s.ammo.startReload(); s.run( 1 );
		expect( s.ammo.cancel() ).toBe( true );
		expect( s.ammo.state.hopper ).toBe( 100 );
		expect( s.ammo.state.spare ).toBe( 420 );
		expect( s.ammo.canFire() ).toBe( true );
		expect( s.of( 'reloadEnded' ).pop() ).toMatchObject( { done: false } );
		expect( s.ammo.cancel() ).toBe( false );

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

	} );

} );
