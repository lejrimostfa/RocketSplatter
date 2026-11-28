import { describe, it, expect } from 'vitest';
import { resolveImpact, IMPACT_DEFAULTS } from '../../src/sim/impact.js';
import { SURFACES } from '../../src/core/surfaces.js';
import { mulberry32 } from '../../src/sim/rng.js';

const up = { x: 0, y: 1, z: 0 };
// Velocity of a ball arriving on a floor at `speed`, `angle` radians above the surface.
const arriving = ( speed, angle ) => ( { x: speed * Math.cos( angle ), y: - speed * Math.sin( angle ), z: 0 } );

function breakRate( speed, angle, surface, bounces = 0, n = 2000 ) {

	const rng = mulberry32( 7 );
	let k = 0;
	for ( let i = 0; i < n; i ++ ) if ( resolveImpact( { velocity: arriving( speed, angle ), normal: up, surface, bounces, rng } ).outcome === 'break' ) k ++;
	return k / n;

}

describe( 'resolveImpact', () => {

	it( 'a head on fast ball nearly always breaks on plywood', () => {

		expect( breakRate( 85, Math.PI / 2, 'plywood' ) ).toBeGreaterThan( 0.99 );

	} );

	it( 'a grazing or slow ball mostly bounces', () => {

		expect( breakRate( 85, 0.1, 'plywood' ) ).toBeLessThan( 0.2 );
		expect( breakRate( 12, Math.PI / 2, 'plywood' ) ).toBeLessThan( 0.2 );

	} );

	it( 'vinyl breaks less than plywood at the same speed', () => {

		for ( const speed of [ 25, 40, 55 ] ) {

			expect( breakRate( speed, Math.PI / 2, 'vinyl' ) ).toBeLessThan( breakRate( speed, Math.PI / 2, 'plywood' ) );

		}

	} );

	it( 'the probability is the logistic of the normal speed', () => {

		const s = SURFACES.plywood;
		const r = resolveImpact( { velocity: { x: 0, y: - s.breakSpeed, z: 0 }, normal: up, surface: 'plywood', rng: () => 0.5 } );
		expect( r.probability ).toBeCloseTo( 0.5, 9 );
		expect( r.normalSpeed ).toBeCloseTo( s.breakSpeed, 9 );
		expect( r.angle ).toBeCloseTo( Math.PI / 2, 9 );

	} );

	it( 'earlier bounces weaken the shell', () => {

		const p0 = resolveImpact( { velocity: arriving( 30, 0.6 ), normal: up, surface: 'vinyl', bounces: 0 } ).probability;
		const p2 = resolveImpact( { velocity: arriving( 30, 0.6 ), normal: up, surface: 'vinyl', bounces: 2 } ).probability;
		expect( p2 ).toBeGreaterThan( p0 );
		// The default lowers the threshold by 25 % per bounce.
		const thr = SURFACES.vinyl.breakSpeed * ( 1 - IMPACT_DEFAULTS.bounceWeakening );
		const half = resolveImpact( { velocity: { x: 0, y: - thr, z: 0 }, normal: up, surface: 'vinyl', bounces: 1 } ).probability;
		expect( half ).toBeCloseTo( 0.5, 9 );

	} );

	it( 'reports the angle and reflects with restitution and tangent keep', () => {

		const v = arriving( 40, Math.PI / 6 );
		const r = resolveImpact( { velocity: v, normal: up, surface: 'vinyl', rng: () => 0.999999 } );
		expect( r.outcome ).toBe( 'bounce' );
		expect( r.angle ).toBeCloseTo( Math.PI / 6, 9 );
		expect( r.speed ).toBeCloseTo( 40, 9 );
		expect( r.bounceVelocity.y ).toBeCloseTo( - v.y * SURFACES.vinyl.restitution, 9 );
		expect( r.bounceVelocity.x ).toBeCloseTo( v.x * IMPACT_DEFAULTS.tangentKeep, 9 );
		const r2 = resolveImpact( { velocity: v, normal: up, surface: 'vinyl', params: { tangentKeep: 1 } } );
		expect( r2.bounceVelocity.x ).toBeCloseTo( v.x, 9 );

	} );

} );
