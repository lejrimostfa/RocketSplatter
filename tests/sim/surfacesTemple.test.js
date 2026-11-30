// The temple's two surfaces (core/surfaces.js): stone breaks a ball as
// concrete does or sooner, water never breaks one and stops it dead.
// Every surface keys a voice the audio has.
import { describe, it, expect } from 'vitest';
import { SURFACES } from '../../src/core/surfaces.js';
import { resolveImpact } from '../../src/sim/impact.js';
import { SOUND_KEYS, soundKeyOf } from '../../src/audio/mixCore.js';
import { createBallistics } from '../../src/sim/ballistics.js';
import { createWorld } from '../../src/sim/world.js';

const DOWN = { x: 0, y: 1, z: 0 };

describe( 'stone and water', () => {

	it( 'gives every surface a sound key the audio knows', () => {

		for ( const [ name, s ] of Object.entries( SURFACES ) ) expect( SOUND_KEYS, name ).toContain( s.sound );
		expect( soundKeyOf( 'stone' ) ).toBe( 'concrete' );
		expect( soundKeyOf( 'water' ) ).toBe( 'mud' );
		// Every field the other surfaces have.
		const keys = Object.keys( SURFACES.concrete ).sort();
		for ( const name of [ 'stone', 'water' ] ) for ( const k of keys ) expect( SURFACES[ name ][ k ], `${name}.${k}` ).toBeDefined();

	} );

	it( 'breaks a ball on stone at least as easily as on concrete', () => {

		expect( SURFACES.stone.breakSpeed ).toBeLessThanOrEqual( SURFACES.concrete.breakSpeed );
		const r = resolveImpact( { velocity: { x: 0, y: - 60, z: 20 }, normal: DOWN, surface: 'stone', rng: () => 0.5 } );
		expect( r.outcome ).toBe( 'break' );

	} );

	it( 'never breaks a ball in water, and stops it there', () => {

		const r = resolveImpact( { velocity: { x: 0, y: - 90, z: 30 }, normal: DOWN, surface: 'water', rng: () => 0.999 } );
		expect( r.outcome ).toBe( 'bounce' );
		expect( r.probability ).toBe( 0 );
		expect( Math.hypot( r.bounceVelocity.x, r.bounceVelocity.y, r.bounceVelocity.z ) ).toBe( 0 );
		// Other surfaces keep the default share of the tangential speed.
		const c = resolveImpact( { velocity: { x: 0, y: - 1, z: 10 }, normal: DOWN, surface: 'concrete', rng: () => 0.999 } );
		expect( c.bounceVelocity.z ).toBeCloseTo( 7, 9 );

	} );

	it( 'ends a ball that lands in a pool: one impact, then it is gone', () => {

		const world = createWorld( { groundAt: () => ( { y: - 1.2, normal: DOWN, surface: 'water' } ) } );
		const events = [];
		const bus = { emit: ( type, p ) => events.push( { type, ...p } ) };
		const b = createBallistics( { bus, world } );
		b.fire( { shooterId: 'p1', origin: { x: 0, y: 1, z: 0 }, dir: { x: 0, y: - 0.5, z: - 1 }, color: '#f00' } );
		for ( let i = 0; i < 120; i ++ ) b.step( 1 / 60 );
		const impacts = events.filter( ( e ) => e.type === 'paintballImpact' );
		expect( impacts ).toHaveLength( 1 );
		expect( impacts[ 0 ] ).toMatchObject( { surface: 'water', outcome: 'bounce' } );
		expect( events.find( ( e ) => e.type === 'paintballExpired' ) ).toMatchObject( { reason: 'ground' } );

	} );

} );
