// Gait: footstep cadence, alternation, foot placement and surface, impulse.
import { describe, it, expect } from 'vitest';
import { stepLength } from '../../src/sim/moveGait.js';
import { setup, run, input, JOG, SPRINT } from './movementWorld.js';

const dt = 1 / 120;

/** Grass on the left of x = 0, concrete on the right. */
const split = ( x ) => ( x < 0 ? 'grass' : 'concrete' );

function stepsOver( inp, metres ) {

	const t = setup( { surface: split } );
	run( t.mover, 3, inp );
	const z0 = t.mover.state.pos.z, n0 = t.rec.of( 'footstep' ).length;
	run( t.mover, 20, inp, dt, ( s ) => z0 - s.pos.z >= metres );
	return { ...t, steps: t.rec.of( 'footstep' ).slice( n0 ) };

}

describe( 'gait', () => {

	for ( const [ name, inp, kind ] of [ [ 'jog', JOG, 'walk' ], [ 'sprint', SPRINT, 'sprint' ] ] ) {

		it( `footstep count over 20 m at a ${ name } matches the step length`, () => {

			const t = stepsOver( inp, 20 );
			const expected = 20 / stepLength( t.mover.state.speed, t.mover.params );
			expect( Math.abs( t.steps.length - expected ) / expected ).toBeLessThan( 0.2 );
			t.steps.forEach( ( e, i ) => {

				if ( i > 0 ) expect( e.foot ).not.toBe( t.steps[ i - 1 ].foot );
				expect( e.kind ).toBe( kind );
				expect( e.surface ).toBe( e.foot === 'L' ? 'grass' : 'concrete' );
				expect( Math.abs( e.point.x ) ).toBeCloseTo( t.mover.params.footOffset, 6 );
				expect( e.yaw ).toBeCloseTo( 0, 6 );
				expect( e.playerId ).toBe( 'p1' );

			} );

		} );

	}

	it( 'steps are longer when faster', () => {

		const jog = stepsOver( JOG, 20 ).steps.length, sprint = stepsOver( SPRINT, 20 ).steps.length;
		expect( sprint ).toBeLessThan( jog );

	} );

	it( 'crouch and crawl kinds, stride phase in range, impulse spikes then decays', () => {

		const c = setup();
		run( c.mover, 3, input( { moveZ: 1, crouch: true } ) );
		const steps = c.rec.of( 'footstep' );
		expect( steps.length ).toBeGreaterThan( 2 );
		expect( steps.every( ( e ) => e.kind === 'crouch' ) ).toBe( true );
		const s = c.mover.state;
		expect( s.stride ).toBeGreaterThanOrEqual( 0 );
		expect( s.stride ).toBeLessThan( 2 * Math.PI );

		const p = setup();
		run( p.mover, 4, input( { moveZ: 1, prone: true } ) );
		expect( p.rec.of( 'footstep' ).every( ( e ) => e.kind === 'crawl' ) ).toBe( true );

		const j = setup();
		let maxImp = 0;
		run( j.mover, 2, JOG, dt, ( st ) => {

			maxImp = Math.max( maxImp, st.stepImpulse );
			return false;

		} );
		expect( maxImp ).toBeGreaterThan( 0.4 );
		expect( maxImp ).toBeLessThanOrEqual( 1 );
		run( j.mover, 1, input() );
		expect( j.mover.state.stepImpulse ).toBeLessThan( 0.01 );

	} );

	it( 'no footsteps while airborne', () => {

		const t = setup( { height: ( x, z ) => ( z < - 3 ? - 3 : 0 ) } );
		let airSteps = 0;
		t.rec.bus.on( 'footstep', ( e ) => {

			if ( e.kind !== 'land' && t.mover.state.mode === 'air' ) airSteps ++;

		} );
		run( t.mover, 3, JOG );
		expect( airSteps ).toBe( 0 );
		expect( t.rec.of( 'footstep' ).filter( ( e ) => e.kind === 'land' ).length ).toBe( 1 );

	} );

} );
