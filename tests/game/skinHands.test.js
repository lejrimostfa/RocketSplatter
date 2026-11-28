import { describe, it, expect } from 'vitest';
import { handFrame, curlHand, CURL_DEFAULTS } from '../../src/game/skinHands.js';

// A flat left hand hanging down from a wrist at (0.3, 1, 0): 18 cm long along -Y,
// 8 cm wide along Z (thumb forward), 2 cm thick along X. The spine is at x = 0, so the palm faces -X.
const joints = [ { name: 'Hips', pos: [ 0, 1, 0 ] }, { name: 'LeftForeArm', pos: [ 0.3, 1.25, 0 ] }, { name: 'LeftHand', pos: [ 0.3, 1, 0 ] } ];
function hand() {

	const positions = [], normals = [], skinIndex = [], skinWeight = [];
	for ( let i = 0; i <= 18; i ++ ) for ( let k = - 4; k <= 4; k ++ ) for ( const x of [ - 0.01, 0.01 ] ) {

		positions.push( 0.3 + x, 1 - i * 0.01, k * 0.01 ); normals.push( Math.sign( x ), 0, 0 );
		skinIndex.push( 2, 0, 0, 0 ); skinWeight.push( 1, 0, 0, 0 );

	}

	// A thumb: a few points forward of the palm, near the wrist.
	for ( let i = 2; i <= 6; i ++ ) { positions.push( 0.3, 1 - i * 0.01, 0.06 ); normals.push( 0, 0, 1 ); skinIndex.push( 2, 0, 0, 0 ); skinWeight.push( 1, 0, 0, 0 ); }
	return { positions: Float32Array.from( positions ), normals: Float32Array.from( normals ), skinIndex, skinWeight, joints };

}

describe( 'handFrame', () => {

	const f = handFrame( hand(), 'Left' );

	it( 'finds the fingers, the palm side and the thumb side', () => {

		expect( f.d[ 1 ] ).toBeCloseTo( - 1, 6 );
		// Out of the palm: toward the spine.
		expect( f.n[ 0 ] ).toBeCloseTo( - 1, 3 );
		// Across the palm: toward the thumb, which is forward on a left hand whose palm faces the body.
		expect( f.e[ 2 ] ).toBeCloseTo( 1, 3 );
		expect( f.length ).toBeCloseTo( 0.18, 6 );
		expect( f.joint ).toBe( 2 );

	} );

	it( 'returns null for a rig without that hand', () => {

		expect( handFrame( { ...hand(), skinIndex: new Array( 4000 ).fill( 0 ) }, 'Left' ) ).toBe( null );

	} );

} );

describe( 'curlHand', () => {

	const m = hand(), before = Float32Array.from( m.positions ), f = handFrame( m, 'Left' );
	const moved = curlHand( m, f );
	const at = ( i, k, x ) => ( ( i * 9 + ( k + 4 ) ) * 2 + ( x > 0 ? 1 : 0 ) ) * 3;

	it( 'leaves the palm where it was and moves the fingers', () => {

		for ( let i = 0; i <= 9; i ++ ) for ( let c = 0; c < 3; c ++ ) expect( m.positions[ at( i, 0, - 1 ) + c ] ).toBe( before[ at( i, 0, - 1 ) + c ] );
		expect( moved ).toBeGreaterThan( 100 );
		expect( m.positions[ at( 18, 0, - 1 ) + 1 ] ).not.toBe( before[ at( 18, 0, - 1 ) + 1 ] );

	} );

	it( 'closes the fingertips toward the palm side, back up toward the wrist', () => {

		const tip = at( 18, 0, - 1 );
		// Toward the spine (the palm faces -X), by several centimetres.
		expect( m.positions[ tip ] ).toBeLessThan( 0.3 - 0.03 );
		// The tips were 18 cm below the wrist. Closed, they are back near the knuckle line, 9 cm below it.
		expect( m.positions[ tip + 1 ] ).toBeGreaterThan( 1 - 0.13 );

	} );

	it( 'keeps the width of the hand and the length of a finger', () => {

		expect( m.positions[ at( 18, 3, - 1 ) + 2 ] ).toBeCloseTo( 0.03, 6 );
		// Length along the palm-side surface, from the knuckle line to the tip.
		let len = 0;
		for ( let i = 10; i <= 18; i ++ ) { const a = at( i - 1, 0, - 1 ), b = at( i, 0, - 1 ); len += Math.hypot( m.positions[ b ] - m.positions[ a ], m.positions[ b + 1 ] - m.positions[ a + 1 ], m.positions[ b + 2 ] - m.positions[ a + 2 ] ); }
		// The palm side is the inside of the bend: a little shorter than the 9 cm it was, never longer.
		expect( len ).toBeLessThan( 0.09 );
		expect( len ).toBeGreaterThan( 0.05 );

	} );

	it( 'turns the normals with the fingers', () => {

		const tip = at( 18, 0, 1 ); // back of the hand: its normal pointed +X
		const n = [ m.normals[ tip ], m.normals[ tip + 1 ], m.normals[ tip + 2 ] ];
		expect( Math.hypot( ...n ) ).toBeCloseTo( 1, 6 );
		// Turned by the full angle about the axis across the palm.
		expect( n[ 0 ] ).toBeCloseTo( Math.cos( CURL_DEFAULTS.angle * ( 0.09 - CURL_DEFAULTS.ease / 2 ) / 0.09 ), 3 );

	} );

	it( 'does nothing with a zero angle', () => {

		const z = hand(), b = Float32Array.from( z.positions );
		expect( curlHand( z, handFrame( z, 'Left' ), { angle: 0 } ) ).toBe( 0 );
		expect( [ ...z.positions ] ).toEqual( [ ...b ] );

	} );

} );
