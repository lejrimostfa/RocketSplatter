import { describe, it, expect } from 'vitest';
import { solveAim } from '../../src/sim/aim.js';
import { PAINTBALL_DEFAULTS, simulateTrajectory } from '../../src/sim/ballistics.js';

const v = ( x, y, z ) => ( { x, y, z } );
const P = PAINTBALL_DEFAULTS;

// Closest distance between the flying ball and the (moving) target.
function closest( params, origin, sol, target, vel = v( 0, 0, 0 ) ) {

	const sp = params.muzzleSpeed;
	const tr = simulateTrajectory( params, origin, v( sol.dir.x * sp, sol.dir.y * sp, sol.dir.z * sp ), { tMax: sol.flightTime + 0.2, dt: 1 / 2000 } );
	let best = Infinity;
	for ( const s of tr ) {

		const d = Math.hypot( s.pos.x - target.x - vel.x * s.t, s.pos.y - target.y - vel.y * s.t, s.pos.z - target.z - vel.z * s.t );
		best = Math.min( best, d );

	}

	return best;

}

describe( 'solveAim', () => {

	const origin = v( 0, 1.5, 0 );

	it( 'hits a static target at 20 m, aiming above the line of sight', () => {

		const target = v( 3, 1.2, - 20 );
		const sol = solveAim( { origin, target, params: P } );
		expect( sol ).not.toBe( null );
		expect( Math.hypot( sol.dir.x, sol.dir.y, sol.dir.z ) ).toBeCloseTo( 1, 9 );
		expect( sol.dir.y ).toBeGreaterThan( ( target.y - origin.y ) / 20.2 ); // holds over for the drop
		expect( closest( P, origin, sol, target ) ).toBeLessThan( 0.2 );
		expect( sol.flightTime ).toBeGreaterThan( 20 / P.muzzleSpeed ); // drag makes it slower than the muzzle speed

	} );

	it( 'leads a target moving sideways at 4 m/s', () => {

		const target = v( 0, 1.2, - 20 ), vel = v( 4, 0, 0 );
		const sol = solveAim( { origin, target, targetVel: vel, params: P } );
		expect( sol.dir.x ).toBeGreaterThan( 0 );
		expect( closest( P, origin, sol, target, vel ) ).toBeLessThan( 0.2 );
		// Aiming at where it is now would miss.
		const naive = solveAim( { origin, target, params: P } );
		expect( closest( P, origin, naive, target, vel ) ).toBeGreaterThan( 0.5 );

	} );

	it( 'corrects for a cross wind', () => {

		const params = { ...P, wind: v( - 5, 0, 0 ) };
		const target = v( 0, 1.2, - 40 );
		const sol = solveAim( { origin, target, params } );
		expect( sol.dir.x ).toBeGreaterThan( 0 ); // aims into the wind
		expect( closest( params, origin, sol, target ) ).toBeLessThan( 0.2 );

	} );

	it( 'returns null out of range', () => {

		expect( solveAim( { origin, target: v( 0, 1.5, - 400 ), params: P } ) ).toBe( null );

	} );

} );
