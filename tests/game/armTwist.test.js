import { describe, it, expect } from 'vitest';
import { Vector3, Quaternion } from 'three/webgpu';
import { elbowToward, twistAbout, shareTwist } from '../../src/game/armTwist.js';
import { solveTwoBone } from '../../src/game/mannequinIK.js';

const D = new Vector3( 0, - 1, 0 );
const q = ( axis, a ) => new Quaternion().setFromAxisAngle( axis, a );

describe( 'twist of the hand on the forearm', () => {

	it( 'reads a pure roll about the forearm', () => {

		expect( twistAbout( new Quaternion(), q( D, 1.2 ), D ) ).toBeCloseTo( 1.2, 6 );
		expect( twistAbout( new Quaternion(), q( D, - 2.5 ), D ) ).toBeCloseTo( - 2.5, 6 );

	} );

	it( 'ignores a bend of the wrist', () => {

		expect( twistAbout( new Quaternion(), q( new Vector3( 1, 0, 0 ), 0.9 ), D ) ).toBeCloseTo( 0, 6 );

	} );

	it( 'moves the given share to the forearm and keeps the hand', () => {

		const fore = q( new Vector3( 0, 0, 1 ), 0.4 ), hand = fore.clone().multiply( q( D, 1.6 ) ).multiply( q( new Vector3( 1, 0, 0 ), 0.3 ) );
		const handBefore = hand.clone(), axisWorld = D.clone().applyQuaternion( fore );
		expect( shareTwist( fore, hand, D, 0.5 ) ).toBeCloseTo( 1.6, 6 );
		expect( twistAbout( fore, hand, D ) ).toBeCloseTo( 0.8, 6 );
		expect( hand.angleTo( handBefore ) ).toBeCloseTo( 0, 9 );
		// The forearm still points the same way: only its roll changed.
		expect( D.clone().applyQuaternion( fore ).distanceTo( axisWorld ) ).toBeCloseTo( 0, 9 );

	} );

} );

describe( 'elbow placed for a straight wrist', () => {

	const shoulder = new Vector3( 0, 1.44, 0 ), L1 = 0.24, L2 = 0.25;
	const bendAt = ( wrist, handDir, pole ) => {

		const e = new Vector3();
		solveTwoBone( shoulder, wrist, L1, L2, pole, e, new Vector3() );
		return new Vector3().subVectors( wrist, e ).normalize().angleTo( handDir );

	};

	it( 'lines the forearm up with the hand when the reach allows', () => {

		// A hand held up in front, knuckles to the right.
		const handDir = new Vector3( 1, 0.2, - 0.3 ).normalize(), elbow = new Vector3( - 0.15, 1.25, - 0.18 );
		const wrist = elbow.clone().addScaledVector( handDir, L2 );
		// Only valid if the shoulder can reach that elbow: put it at L1.
		const s = elbow.clone().add( new Vector3( 0, 1, 0.2 ).normalize().multiplyScalar( L1 ) );
		const e = new Vector3();
		solveTwoBone( s, wrist, L1, L2, elbowToward( s, wrist, handDir, L2, new Vector3() ), e, new Vector3() );
		expect( e.distanceTo( elbow ) ).toBeLessThan( 1e-4 );

	} );

	it( 'bends the wrist less than a fixed pole does', () => {

		const cases = [
			[ new Vector3( - 0.05, 1.55, - 0.35 ), new Vector3( 0.6, 0.7, - 0.2 ).normalize() ],
			[ new Vector3( 0.1, 1.3, - 0.4 ), new Vector3( 1, 0, 0 ) ],
			[ new Vector3( - 0.2, 1.0, - 0.2 ), new Vector3( 0, - 0.3, - 1 ).normalize() ],
		];
		for ( const [ wrist, handDir ] of cases ) {

			const fixed = bendAt( wrist, handDir, new Vector3( 0, 0, 1 ) );
			const toward = bendAt( wrist, handDir, elbowToward( shoulder, wrist, handDir, L2, new Vector3() ) );
			expect( toward ).toBeLessThanOrEqual( fixed + 1e-9 );

		}

	} );

} );

describe( 'rolls from the elbow hinge', () => {

	it( 'gives the two bones the same hinge, with no roll between them', async () => {

		const { hingeFrames } = await import( '../../src/game/armTwist.js' );
		const back = new Vector3( 0, 0, 1 ), q1 = new Quaternion(), q2 = new Quaternion();
		const s = new Vector3( 0, 1.44, 0 );
		for ( const [ e, w ] of [ [ new Vector3( - 0.05, 1.3, 0.15 ), new Vector3( - 0.1, 1.5, - 0.05 ) ], [ new Vector3( 0.2, 1.4, 0.05 ), new Vector3( 0.1, 1.2, - 0.15 ) ] ] ) {

			hingeFrames( s, e, w, D, back, back, q1, q2 );
			// Bones aimed along their segments.
			expect( D.clone().applyQuaternion( q1 ).distanceTo( e.clone().sub( s ).normalize() ) ).toBeLessThan( 1e-6 );
			expect( D.clone().applyQuaternion( q2 ).distanceTo( w.clone().sub( e ).normalize() ) ).toBeLessThan( 1e-6 );
			// One hinge axis for both.
			const h1 = new Vector3().crossVectors( D, back ).applyQuaternion( q1 ), h2 = new Vector3().crossVectors( D, back ).applyQuaternion( q2 );
			expect( h1.distanceTo( h2 ) ).toBeLessThan( 1e-6 );
			expect( Math.abs( twistAbout( q1, q2, D ) ) ).toBeLessThan( Math.PI / 2 );

		}

	} );

} );

describe( 'elbow chosen for the hand', () => {

	it( 'keeps the wrist straight and untwisted when the arm allows it, and moves little from frame to frame', async () => {

		const { bestElbow, hingeFrames, ELBOW_SEARCH } = await import( '../../src/game/armTwist.js' );
		const back = new Vector3( 0, 0, 1 ), s = new Vector3( 0, 1.44, 0 ), L1 = 0.24, L2 = 0.25;
		// A real arm pose: its forearm frame is the hand rotation, so a perfect answer exists.
		const e0 = new Vector3( - 0.12, 1.3, - 0.12 ).sub( s ).setLength( L1 ).add( s ), w = e0.clone().add( new Vector3( 0.15, 0.1, - 0.15 ).setLength( L2 ) );
		const q1 = new Quaternion(), qHand = new Quaternion();
		hingeFrames( s, e0, w, D, back, back, q1, qHand );
		const out = new Vector3();
		expect( bestElbow( s, w, L1, L2, qHand, D, back, null, out ) ).toBe( out );
		// Within the free margins: wrist bend and roll a forearm makes easily.
		const qa = new Quaternion(), qf = new Quaternion();
		hingeFrames( s, out, w, D, back, back, qa, qf );
		const step = 2 * Math.PI / ELBOW_SEARCH.samples;
		expect( D.clone().applyQuaternion( qf ).angleTo( D.clone().applyQuaternion( qHand ) ) ).toBeLessThan( ELBOW_SEARCH.freeBend + step );
		expect( Math.abs( twistAbout( qf, qHand, D ) ) ).toBeLessThan( ELBOW_SEARCH.freeTwist + step );
		// Out of reach: the caller keeps its own pole.
		expect( bestElbow( s, s.clone().add( new Vector3( 0, 0, - 0.6 ) ), L1, L2, qHand, D, back, null, out ) ).toBe( null );
		// From a far elbow, one step stays within the window.
		const far = e0.clone().sub( w ).multiplyScalar( - 1 ).add( e0 );
		const before = far.clone();
		bestElbow( s, w, L1, L2, qHand, D, back, before, out );
		expect( out.distanceTo( before ) ).toBeLessThan( 0.4 );

	} );

} );

describe( 'elbow that hangs', () => {

	it( 'a lift weight lowers the elbow chosen', async () => {

		const { bestElbow, ELBOW_SEARCH } = await import( '../../src/game/armTwist.js' );
		const back = new Vector3( 0, 0, 1 ), s = new Vector3( 0, 1.44, 0 ), w = new Vector3( 0.1, 1.5, - 0.35 );
		// A hand whose straight wrist wants the elbow up and out.
		const qHand = new Quaternion().setFromUnitVectors( D, new Vector3( 0.3, - 0.2, - 1 ).normalize() );
		const free = bestElbow( s, w, 0.24, 0.25, qHand, D, back, null, new Vector3() );
		const hung = bestElbow( s, w, 0.24, 0.25, qHand, D, back, null, new Vector3(), null, { ...ELBOW_SEARCH, lift: 6 } );
		expect( hung.y ).toBeLessThan( free.y - 0.01 );

	} );

} );
