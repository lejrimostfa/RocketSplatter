// The load fraction behind the loading tank (src/game/bootProgress.js).
import { describe, it, expect } from 'vitest';
import { createLoadProgress, stepsFor, stepKey } from '../../src/game/bootProgress.js';

const W = { a: 1000, b: 3000 };

describe( 'load progress', () => {

	it( 'weighs each step by its expected time and never goes back', () => {

		const p = createLoadProgress( { steps: [ 'a', 'b' ], weights: W, now: 0 } );
		expect( p.fraction( 0 ) ).toBe( 0 );
		expect( p.fraction( 500 ) ).toBeCloseTo( 0.9 * 500 / 4000 );
		p.enter( 'b', 600 ); // a was quicker than expected: it counts whole
		expect( p.fraction( 600 ) ).toBeCloseTo( 0.25 );
		const late = p.fraction( 60000 ); // b runs far longer than expected
		expect( late ).toBeLessThan( 1 );
		expect( late ).toBeGreaterThan( 0.9 );
		expect( p.fraction( 600 ) ).toBe( late ); // never back
		p.enter( null, 61000 );
		expect( p.fraction( 61000 ) ).toBe( 1 );

	} );

	it( 'the wait on the title weighs nothing, a detail in brackets is ignored', () => {

		const p = createLoadProgress( { steps: [ 'a', 'b' ], weights: W, now: 0 } );
		p.enter( 'After the choice', 1000 );
		const f = p.fraction( 1000 );
		expect( p.fraction( 90000 ) ).toBe( f );
		p.enter( 'b (WebGPU)', 90000 );
		expect( p.fraction( 90000 + 1500 ) ).toBeCloseTo( 0.25 + 0.75 * 0.45 );
		expect( stepKey( 'Compiling shaders (WebGPU)' ) ).toBe( 'Compiling shaders' );

	} );

	it( 'every mode has its building step, the temple its lighting', () => {

		expect( stepsFor( 'village' ) ).toContain( 'Building the street' );
		expect( stepsFor( 'temple' ) ).toContain( 'Lighting the temple' );
		expect( stepsFor( 'match' ) ).not.toContain( 'Lighting the temple' );

	} );

} );
