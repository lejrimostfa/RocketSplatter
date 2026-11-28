import { describe, it, expect } from 'vitest';
import { PAINTBALL_DEFAULTS, createBallistics, dragAccel, simulateTrajectory } from '../../src/sim/ballistics.js';
import { createWorld } from '../../src/sim/world.js';
import { createBus } from '../../src/core/bus.js';
import { mulberry32 } from '../../src/sim/rng.js';

const v = ( x, y, z ) => ( { x, y, z } );
const flat = () => ( { y: 0, normal: v( 0, 1, 0 ), surface: 'grass' } );
const last = ( a ) => a[ a.length - 1 ];
const P = PAINTBALL_DEFAULTS;

function recorder( bus ) {

	const log = [];
	for ( const type of [ 'shotFired', 'paintballImpact', 'paintballExpired', 'paintballPassed' ] ) bus.on( type, ( e ) => log.push( { type, ...e } ) );
	return log;

}

describe( 'flight model', () => {

	it( 'with zero drag it matches the analytic parabola', () => {

		const p = { ...P, cd: 0 };
		const v0 = v( 30, 20, - 5 );
		const tr = simulateTrajectory( p, v( 0, 1, 0 ), v0, { tMax: 3 } );
		for ( const s of tr ) {

			expect( s.pos.x ).toBeCloseTo( v0.x * s.t, 9 );
			expect( s.pos.y ).toBeCloseTo( 1 + v0.y * s.t - 0.5 * p.gravity * s.t * s.t, 9 );
			expect( s.pos.z ).toBeCloseTo( v0.z * s.t, 9 );

		}

	} );

	it( 'drag slows the ball and shortens the range', () => {

		const v0 = v( 0, 10, - 60 );
		const drag = simulateTrajectory( P, v( 0, 1.5, 0 ), v0, { groundY: 0 } );
		const vac = simulateTrajectory( { ...P, cd: 0 }, v( 0, 1.5, 0 ), v0, { groundY: 0 } );
		const sp = ( s ) => Math.hypot( s.vel.x, s.vel.y, s.vel.z );
		for ( let i = 1; i < 40; i ++ ) expect( Math.hypot( drag[ i ].vel.x, drag[ i ].vel.z ) ).toBeLessThan( Math.hypot( drag[ i - 1 ].vel.x, drag[ i - 1 ].vel.z ) );
		expect( sp( drag[ 60 ] ) ).toBeLessThan( sp( drag[ 0 ] ) );
		expect( - last( drag ).pos.z ).toBeLessThan( - last( vac ).pos.z );

	} );

	it( 'a level shot from 1.5 m at 85 m/s lands between 25 and 60 m', () => {

		const tr = simulateTrajectory( P, v( 0, 1.5, 0 ), v( 0, 0, - 85 ), { groundY: 0 } );
		const range = - last( tr ).pos.z;
		console.log( `level shot range: ${ range.toFixed( 2 ) } m, flight ${ last( tr ).t.toFixed( 3 ) } s, impact speed ${ Math.hypot( last( tr ).vel.x, last( tr ).vel.y, last( tr ).vel.z ).toFixed( 1 ) } m/s` );
		expect( last( tr ).pos.y ).toBe( 0 );
		expect( range ).toBeGreaterThan( 25 );
		expect( range ).toBeLessThan( 60 );

	} );

	it( 'wind pushes the ball sideways, with the wind', () => {

		const p = { ...P, wind: v( 4, 0, 0 ) };
		const tr = simulateTrajectory( p, v( 0, 1.5, 0 ), v( 0, 0, - 85 ), { groundY: 0 } );
		expect( last( tr ).pos.x ).toBeGreaterThan( 0.3 );
		const a = dragAccel( v( 0, 0, 0 ), p );
		expect( a.x ).toBeGreaterThan( 0 ); // a still ball is blown along
		expect( a.y ).toBeCloseTo( - p.gravity, 9 );

	} );

} );

describe( 'createBallistics', () => {

	function scene( opts = {} ) {

		const bus = createBus();
		const log = recorder( bus );
		const world = createWorld( { groundAt: flat, colliders: opts.colliders ?? [] } );
		const b = createBallistics( { bus, world, rng: mulberry32( opts.seed ?? 1 ), params: opts.params } );
		return { bus, log, world, b };

	}

	it( 'a fixed seed gives identical shots and trajectories', () => {

		const run = () => {

			const { b } = scene( { seed: 42 } );
			const out = [];
			for ( let i = 0; i < 5; i ++ ) b.fire( { shooterId: 'a', origin: v( 0, 1.5, 0 ), dir: v( 0, 0.05, - 1 ), color: 'red' } );
			for ( let k = 0; k < 30; k ++ ) {

				b.step( 1 / 60, k / 60 );
				out.push( b.projectiles.filter( ( q ) => q.alive ).map( ( q ) => [ q.pos.x, q.pos.y, q.pos.z, q.seed ] ) );

			}

			return out;

		};

		const a = run(), c = run();
		expect( a ).toEqual( c );
		// The spread is real: two balls of one burst do not fly the same line.
		expect( a[ 10 ][ 0 ][ 0 ] ).not.toBe( a[ 10 ][ 1 ][ 0 ] );

	} );

	it( 'emits shotFired then a full paintballImpact on cover', () => {

		const box = { id: 'wall', type: 'box', center: v( 0, 1.5, - 15 ), half: v( 2, 1.5, 0.1 ), yaw: 0, surface: 'plywood' };
		const { log, b } = scene( { colliders: [ box ] } );
		const id = b.fire( { shooterId: 'a', origin: v( 0, 1.5, 0 ), dir: v( 0, 0, - 1 ), color: 'blue' } );
		for ( let k = 0; k < 60; k ++ ) b.step( 1 / 60, 10 + k / 60 );
		expect( log[ 0 ].type ).toBe( 'shotFired' );
		expect( log[ 0 ].projId ).toBe( id );
		const hit = log.find( ( e ) => e.type === 'paintballImpact' );
		for ( const key of [ 'projId', 'shooterId', 'point', 'normal', 'velocity', 'speed', 'angle', 'surface', 'colliderId', 'playerId', 'bodyPart', 'outcome', 'color', 'seed', 't' ] ) expect( hit ).toHaveProperty( key );
		expect( hit.colliderId ).toBe( 'wall' );
		expect( hit.point.z ).toBeCloseTo( - 14.9, 3 );
		expect( hit.normal.z ).toBeCloseTo( 1, 9 );
		expect( hit.outcome ).toBe( 'break' ); // 70 m/s head on into plywood
		expect( Number.isInteger( hit.seed ) ).toBe( true );
		expect( hit.t ).toBeGreaterThanOrEqual( 10 );
		expect( b.projectiles.some( ( q ) => q.alive ) ).toBe( false );

	} );

	it( 'bounces keep the ball flying until maxBounces, then it expires', () => {

		// A ball dropped on a surface that never breaks: it bounces then rests.
		const { log, b } = scene( { params: { speedSigma: 0, dispersionSigma: 0, impact: { spreadScale: 1e-6 } } } );
		b.params.muzzleSpeed = 10;
		b.fire( { shooterId: 'a', origin: v( 0, 1, 0 ), dir: v( 0, - 1, - 1 ), color: 'red' } );
		for ( let k = 0; k < 300; k ++ ) b.step( 1 / 60, k / 60 );
		const hits = log.filter( ( e ) => e.type === 'paintballImpact' );
		expect( hits.length ).toBe( P.maxBounces + 1 );
		expect( hits.every( ( e ) => e.outcome === 'bounce' && e.colliderId === 'ground' ) ).toBe( true );
		expect( log.filter( ( e ) => e.type === 'paintballExpired' ) ).toEqual( [ expect.objectContaining( { reason: 'ground' } ) ] );

	} );

	it( 'ignores the shooter for the first 0.05 s, then hits players', () => {

		const { log, b, world } = scene( { params: { dispersionSigma: 0 } } );
		world.setPlayerShape( 'a', [ { part: 'marker', a: v( 0, 1.5, - 0.2 ), b: v( 0, 1.5, - 0.6 ), r: 0.05, surface: 'plastic' } ] );
		world.setPlayerShape( 'b', [ { part: 'torso', a: v( 0, 1.2, - 10 ), b: v( 0, 1.7, - 10 ), r: 0.2, surface: 'fabric' } ] );
		b.fire( { shooterId: 'a', origin: v( 0, 1.5, 0 ), dir: v( 0, 0.02, - 1 ), color: 'red' } );
		for ( let k = 0; k < 30; k ++ ) b.step( 1 / 60, k / 60 );
		const hits = log.filter( ( e ) => e.type === 'paintballImpact' );
		expect( hits[ 0 ].playerId ).toBe( 'b' );
		expect( hits[ 0 ].bodyPart ).toBe( 'torso' );

	} );

	it( 'reports a near miss once per listener, never to the shooter', () => {

		const { log, b } = scene( { params: { dispersionSigma: 0, speedSigma: 0 } } );
		b.setListener( 'a', v( 0, 1.5, 0 ) );
		b.setListener( 'near', v( 1, 1.5, - 20 ) );
		b.setListener( 'far', v( 5, 1.5, - 20 ) );
		b.fire( { shooterId: 'a', origin: v( 0, 1.5, 0 ), dir: v( 0, 0.03, - 1 ), color: 'red' } );
		for ( let k = 0; k < 60; k ++ ) b.step( 1 / 60, k / 60 );
		const passed = log.filter( ( e ) => e.type === 'paintballPassed' );
		expect( passed.length ).toBe( 1 );
		expect( passed[ 0 ].listenerId ).toBe( 'near' );
		expect( passed[ 0 ].distance ).toBeGreaterThan( 0.9 );
		expect( passed[ 0 ].distance ).toBeLessThan( P.nearMissRadius );
		expect( passed[ 0 ].point.z ).toBeCloseTo( - 20, 0 );

	} );

	it( 'expires on maxLife and honours live params', () => {

		const { log, b } = scene( { params: { dispersionSigma: 0 } } );
		b.params.gravity = 0;
		b.params.maxLife = 0.5;
		b.fire( { shooterId: 'a', origin: v( 0, 1.5, 0 ), dir: v( 0, 0, - 1 ), color: 'red' } );
		b.step( 0.25, 0 );
		expect( b.projectiles.find( ( q ) => q.alive ).pos.y ).toBeCloseTo( 1.5, 9 ); // no gravity
		b.step( 0.3, 0.25 );
		expect( log.filter( ( e ) => e.type === 'paintballExpired' ) ).toEqual( [ expect.objectContaining( { reason: 'time' } ) ] );

	} );

	it( 'keeps prev one substep behind pos, recycles the oldest ball when full', () => {

		const { log, b } = scene( { params: { maxProjectiles: 2 } } );
		b.fire( { shooterId: 'a', origin: v( 0, 1.5, 0 ), dir: v( 0, 0.1, - 1 ), color: 'red' } );
		b.step( 1 / 60, 0 );
		const q = b.projectiles.find( ( x ) => x.alive );
		const gap = Math.hypot( q.pos.x - q.prev.x, q.pos.y - q.prev.y, q.pos.z - q.prev.z );
		expect( gap ).toBeCloseTo( Math.hypot( q.vel.x, q.vel.y, q.vel.z ) * P.substep, 1 );
		b.fire( { shooterId: 'a', origin: v( 0, 1.5, 0 ), dir: v( 0, 0.1, - 1 ), color: 'red' } );
		b.fire( { shooterId: 'a', origin: v( 0, 1.5, 0 ), dir: v( 0, 0.1, - 1 ), color: 'red' } );
		expect( b.projectiles.filter( ( x ) => x.alive ).length ).toBe( 2 );
		expect( log.filter( ( e ) => e.type === 'paintballExpired' ).length ).toBe( 1 );
		b.clear();
		expect( b.projectiles.some( ( x ) => x.alive ) ).toBe( false );

	} );

} );

describe( 'the ball has a size', () => {

	const panels = ( gap ) => [
		{ id: 'L', type: 'box', center: v( - 0.5 - gap / 2, 1, - 3 ), half: v( 0.5, 1, 0.02 ), yaw: 0, surface: 'plywood' },
		{ id: 'R', type: 'box', center: v( 0.5 + gap / 2, 1, - 3 ), half: v( 0.5, 1, 0.02 ), yaw: 0, surface: 'plywood' },
	];
	const shoot = ( gap ) => {

		const bus = createBus(), log = recorder( bus );
		const b = createBallistics( { bus, world: createWorld( { groundAt: flat, colliders: panels( gap ) } ), params: { dispersionSigma: 0, speedSigma: 0 }, rng: mulberry32( 3 ) } );
		b.fire( { shooterId: 'a', origin: v( 0, 1, 0 ), dir: v( 0, 0, - 1 ), color: 1, t: 0 } );
		for ( let i = 0; i < 30; i ++ ) b.step( 1 / 120, i / 120 );
		return log.find( ( e ) => e.type === 'paintballImpact' );

	};

	it( 'breaks on the panels of a slit narrower than its diameter', () => {

		const hit = shoot( 0.012 );
		expect( [ 'L', 'R' ] ).toContain( hit.colliderId );
		expect( hit.point.z ).toBeCloseTo( - 2.98, 3 );

	} );

	it( 'flies through a slit wider than its diameter', () => {

		const hit = shoot( 0.03 );
		expect( hit === undefined || hit.colliderId === 'ground' ).toBe( true );

	} );

} );
