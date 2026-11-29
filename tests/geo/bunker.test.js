import { describe, it, expect } from 'vitest';
import { Vector3 } from 'three/webgpu';
import { createDeformer } from '../../src/geo/bunker.js';

const H = 1.45, DT = 1 / 60;
const top = new Vector3( 0, H, 0 );
// Lean of the top of the can, metres, from the same formula the shader runs.
const leanOf = ( d ) => { const p = d.deformPoint( top ); return Math.hypot( p.x, p.z ); };
const hit = ( d, strength = 75 / 70 ) => d.poke( new Vector3( 0.55, 0.9, 0 ), new Vector3( - 1, 0, 0 ), strength );

describe( 'inflatable bunker hit by a ball', () => {

	it( 'leans its top a visible 7 to 15 cm, away from the shooter', () => {

		const d = createDeformer( { height: H } );
		hit( d );
		let peak = 0, side = 0;
		for ( let i = 0; i < 60; i ++ ) { d.update( DT ); const l = leanOf( d ); if ( l > peak ) { peak = l; side = d.deformPoint( top ).x; } }
		expect( peak ).toBeGreaterThan( 0.07 );
		expect( peak ).toBeLessThan( 0.15 );
		expect( side ).toBeLessThan( 0 ); // pushed the way the ball flew

	} );

	it( 'rings a few times at an inflatable\'s pace, then settles in about a second', () => {

		const d = createDeformer( { height: H } );
		hit( d );
		let crossings = 0, last = 0;
		for ( let i = 0; i < 120; i ++ ) {

			d.update( DT );
			const x = d.sway.x;
			if ( i > 0 && Math.sign( x ) !== Math.sign( last ) && last !== 0 ) crossings ++;
			last = x;

		}

		// 1.4 to 1.8 Hz: 5 to 7 sign changes in 2 s.
		expect( crossings ).toBeGreaterThanOrEqual( 5 );
		expect( crossings ).toBeLessThanOrEqual( 7 );
		for ( let i = 0; i < 60; i ++ ) d.update( DT );
		expect( leanOf( d ) ).toBeLessThan( 0.01 );

	} );

	it( 'never leans past its cap under a burst of fire', () => {

		const d = createDeformer( { height: H } );
		let peak = 0;
		for ( let i = 0; i < 90; i ++ ) { if ( i % 4 === 0 ) hit( d, 1.4 ); d.update( DT ); peak = Math.max( peak, Math.hypot( d.sway.x, d.sway.z ) ); }
		expect( peak ).toBeLessThanOrEqual( d.MAX_SWAY + 1e-9 );

	} );

	it( 'dents where the ball hit, and the dent springs back', () => {

		const d = createDeformer( { height: H } );
		hit( d );
		let deepest = 0;
		for ( let i = 0; i < 10; i ++ ) { d.update( DT ); deepest = Math.max( deepest, ...d.dents.map( ( x ) => Math.abs( x.depth ) ) ); }
		expect( deepest ).toBeGreaterThan( 0.04 );
		for ( let i = 0; i < 60; i ++ ) d.update( DT );
		expect( Math.max( ...d.dents.map( ( x ) => Math.abs( x.depth ) ) ) ).toBeLessThan( 0.002 );

	} );

} );
