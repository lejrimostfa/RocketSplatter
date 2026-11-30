// Shoulders of a generated body: the upper arm's weight on the back goes to the trunk.
import { describe, it, expect } from 'vitest';
import { softenShoulders } from '../../src/game/skinShoulders.js';

const joints = [ { name: 'Hips', pos: [ 0, 1, 0 ] }, { name: 'Spine', pos: [ 0, 1.3, 0 ] }, { name: 'LeftShoulder', pos: [ 0, 1.35, 0 ] }, { name: 'LeftArm', pos: [ 0.15, 1.35, 0 ] } ];

describe( 'softenShoulders', () => {

	it( 'keeps the deltoid, gives the back to the trunk, and keeps every vertex at weight 1', () => {

		// x: outside the joint, just inside, far inside (on the shoulder blade).
		const xs = [ 0.18, 0.12, 0.04 ], positions = xs.flatMap( ( x ) => [ x, 1.35, 0.05 ] );
		const skinIndex = new Uint16Array( [ 3, 2, 0, 0, 3, 2, 0, 0, 3, 1, 0, 0 ] ), skinWeight = new Float32Array( [ 0.8, 0.2, 0, 0, 0.6, 0.4, 0, 0, 0.3, 0.7, 0, 0 ] );
		softenShoulders( { positions, skinIndex, skinWeight, joints } );
		expect( skinWeight[ 0 ] ).toBeCloseTo( 0.8, 6 );
		expect( skinWeight[ 4 ] ).toBeLessThan( 0.6 ); expect( skinWeight[ 4 ] ).toBeGreaterThan( 0.3 );
		expect( skinWeight[ 8 ] ).toBeCloseTo( 0, 6 );
		for ( let v = 0; v < 3; v ++ ) expect( skinWeight[ v * 4 ] + skinWeight[ v * 4 + 1 ] + skinWeight[ v * 4 + 2 ] + skinWeight[ v * 4 + 3 ] ).toBeCloseTo( 1, 6 );

	} );

	it( 'hands a vertex with no trunk joint to the clavicle when most of it should go', () => {

		const skinIndex = new Uint16Array( [ 3, 0, 0, 0 ] ), skinWeight = new Float32Array( [ 1, 0, 0, 0 ] );
		softenShoulders( { positions: [ 0.03, 1.35, 0.05 ], skinIndex, skinWeight, joints } );
		expect( skinIndex[ 0 ] ).toBe( 2 );
		expect( skinWeight[ 0 ] ).toBe( 1 );

	} );

} );
