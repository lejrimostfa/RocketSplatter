import { describe, it, expect } from 'vitest';
import { aimSigma, dirOf, fallbackSolveAim, turnToward, wrapAngle, yawPitchOf } from '../../src/ai/aiming.js';
import { BOT_DEFAULTS } from '../../src/ai/botParams.js';
import { chooseCover, coverSpots } from '../../src/ai/cover.js';
import { box, createMockWorld } from './mockWorld.js';

const G = 9.81;

/** Integrates a ball in vacuum and returns its closest approach to a moving target. */
function closestApproach( origin, dir, speed, target, vel = { x: 0, y: 0, z: 0 } ) {

	let best = Infinity;
	const dt = 1 / 2000;
	const p = { ...origin }, v = { x: dir.x * speed, y: dir.y * speed, z: dir.z * speed };
	for ( let t = 0; t < 1.5; t += dt ) {

		const tx = target.x + vel.x * t, ty = target.y + vel.y * t, tz = target.z + vel.z * t;
		best = Math.min( best, Math.hypot( p.x - tx, p.y - ty, p.z - tz ) );
		v.y -= G * dt;
		p.x += v.x * dt;
		p.y += v.y * dt;
		p.z += v.z * dt;

	}

	return best;

}

describe( 'aiming', () => {

	it( 'yaw and pitch follow the project convention', () => {

		expect( yawPitchOf( { x: 0, y: 0, z: - 1 } ).yaw ).toBeCloseTo( 0 );
		expect( yawPitchOf( { x: - 1, y: 0, z: 0 } ).yaw ).toBeCloseTo( Math.PI / 2 ); // positive yaw turns left
		expect( yawPitchOf( { x: 0, y: 1, z: - 1 } ).pitch ).toBeCloseTo( Math.PI / 4 );
		const d = dirOf( 0.7, 0.2 );
		const back = yawPitchOf( d );
		expect( back.yaw ).toBeCloseTo( 0.7 );
		expect( back.pitch ).toBeCloseTo( 0.2 );

	} );

	it( 'turns the short way and caps the step', () => {

		expect( turnToward( 0, 0.1, 0.5 ) ).toBeCloseTo( 0.1 );
		expect( turnToward( 0, 2, 0.5 ) ).toBeCloseTo( 0.5 );
		expect( turnToward( 3, - 3, 0.5 ) ).toBeCloseTo( 3 + ( 2 * Math.PI - 6 ) );
		expect( Math.abs( wrapAngle( 3 * Math.PI ) ) ).toBeCloseTo( Math.PI );
		expect( wrapAngle( 0.25 + 4 * Math.PI ) ).toBeCloseTo( 0.25 );

	} );

	it( 'aim error shrinks with time on target and grows with speed', () => {

		const a = aimSigma( BOT_DEFAULTS, 0, 0 ), b = aimSigma( BOT_DEFAULTS, 3, 0 ), c = aimSigma( BOT_DEFAULTS, 0, 5 );
		expect( a ).toBeCloseTo( 1.3 * Math.PI / 180 );
		expect( b ).toBeLessThan( a );
		expect( c ).toBeGreaterThan( a );

	} );

	it( 'fallback aim hits a static target at 20 m within 0.4 m in vacuum', () => {

		const origin = { x: 0, y: 1.5, z: 0 }, target = { x: 0, y: 1.3, z: - 20 };
		const sol = fallbackSolveAim( { origin, target, targetVel: { x: 0, y: 0, z: 0 } } );
		expect( sol ).toBeTruthy();
		expect( sol.dir.y ).toBeGreaterThan( 0 ); // it lifts the barrel against gravity
		expect( closestApproach( origin, sol.dir, 85, target ) ).toBeLessThan( 0.4 );
		expect( sol.flightTime ).toBeCloseTo( 20 / 85, 1 );

	} );

	it( 'fallback aim leads a moving target', () => {

		const origin = { x: 0, y: 1.5, z: 0 }, target = { x: 0, y: 1.3, z: - 30 }, vel = { x: 4, y: 0, z: 0 };
		const sol = fallbackSolveAim( { origin, target, targetVel: vel } );
		expect( sol.dir.x ).toBeGreaterThan( 0 );
		expect( closestApproach( origin, sol.dir, 85, target, vel ) ).toBeLessThan( 0.4 );

	} );

	it( 'returns null out of range', () => {

		expect( fallbackSolveAim( { origin: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: - 2000 } } ) ).toBeNull();

	} );

} );

describe( 'cover', () => {

	it( 'puts a spot behind each collider, away from the threat, at edge plus margin', () => {

		const world = createMockWorld( [
			box( 'b', 0, 0.8, - 4, 1, 0.8, 0.3 ),
			{ id: 'c', type: 'cyl', center: { x: 6, y: 0, z: - 4 }, radius: 0.5, height: 1.5, surface: 'plastic' },
		] );
		const spots = coverSpots( world, { x: 0, y: 0, z: - 20 }, 0.55 );
		const b = spots.find( ( s ) => s.colliderId === 'b' );
		expect( b.x ).toBeCloseTo( 0 );
		expect( b.z ).toBeCloseTo( - 4 + 0.3 + 0.55 );
		expect( b.height ).toBeCloseTo( 1.6 );
		const c = spots.find( ( s ) => s.colliderId === 'c' );
		const dc = Math.hypot( c.x - 6, c.z + 4 );
		expect( dc ).toBeCloseTo( 1.05 );

	} );

	it( 'prefers a spot that blocks the line over a nearer one that does not', () => {

		const world = createMockWorld( [
			box( 'tall', 0, 0.8, - 4, 1.5, 0.8, 0.3 ),
			box( 'low', 5, 0.25, 1, 0.5, 0.25, 0.5 ),
		] );
		const best = chooseCover( { world, selfPos: { x: 4, y: 0, z: 2 }, threat: { x: 0, y: 0, z: - 20 }, params: BOT_DEFAULTS } );
		expect( best.colliderId ).toBe( 'tall' );
		expect( best.blocks ).toBe( true );

	} );

} );
