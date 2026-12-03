// The level registry (src/levels/registry.js): every level plays on a site
// that field.js knows, and every runtime loads with its hooks.
import { describe, it, expect, afterAll } from 'vitest';
import { LEVELS, MODES, levelFor } from '../../src/levels/registry.js';
import { useSite, buildColliders } from '../../src/game/field.js';
import { stepsFor } from '../../src/game/bootProgress.js';

const HOOKS = [ 'life', 'ground', 'picture', 'props', 'spawns', 'players', 'bots', 'spawn', 'bodies', 'ball', 'edges', 'move', 'holdFire', 'newRound', 'beforeFrame', 'update', 'lateUpdate', 'view', 'paused', 'warm' ];

describe( 'level registry', () => {

	afterAll( () => useSite( 'field' ) );

	it( 'keeps the title order of the four first modes', () => {

		expect( MODES.slice( 0, 4 ) ).toEqual( [ 'match', 'range', 'village', 'temple' ] );
		expect( new Set( MODES ).size ).toBe( MODES.length );

	} );

	it( 'fills defaults and falls back to the match', () => {

		expect( levelFor( 'nowhere' ).id ).toBe( 'match' );
		const r = levelFor( 'range' );
		expect( r.stature ).toBe( 'adult' );
		expect( r.keys ).toEqual( [] );
		expect( levelFor( 'village' ).stature ).toBe( 'child' );

	} );

	it( 'plays every level on a site field.js knows, with cover', () => {

		for ( const l of LEVELS ) {

			expect( useSite( l.site ), l.id ).toBe( l.site );
			expect( buildColliders( l.layout ?? l.site ).length, l.id ).toBeGreaterThan( 0 );

		}

	} );

	it( 'gives the loading screen each level\'s steps', () => {

		for ( const l of LEVELS ) expect( stepsFor( l.id ) ).toContain( levelFor( l.id ).building );
		expect( stepsFor( 'temple' ) ).toContain( 'Lighting the temple' );

	} );

	it( 'loads every runtime, whose hooks are all known ones', async () => {

		for ( const l of LEVELS.filter( ( e ) => e.runtime ) ) {

			const hooks = ( await l.runtime() ).createRuntime( { level: levelFor( l.id ) } );
			for ( const k of Object.keys( hooks ) ) expect( HOOKS, `${ l.id }.${ k }` ).toContain( k );

		}

	}, 30000 );

} );
