import { describe, it, expect } from 'vitest';
import { createVisorWater, VISOR_WATER, fogAt, mulberry32 } from '../../src/game/visorWater.js';

const SPRINT = { exertion: 1, speed: 6 }, REST = { exertion: 0, speed: 0 };
const run = ( w, seconds, mover, dt = 1 / 60 ) => { for ( let t = 0; t < seconds; t += dt ) w.update( dt, typeof mover === 'function' ? mover( t ) : mover ); return w.state; };
// Exertion as the movement model gives it: up 0.08 a second in a sprint, down 0.15 at rest.
const sprintThenRest = ( w, sprint, rest ) => { let ex = 0; run( w, sprint, () => ( ex = Math.min( 1, ex + 0.08 / 60 ), { exertion: ex, speed: 6 } ) ); run( w, rest, () => ( ex = Math.max( 0, ex - 0.15 / 60 ), { exertion: ex, speed: 0 } ) ); };
const clearShare = ( w ) => w.state.clear.reduce( ( a, c ) => a + ( c > 0.5 ? 1 : 0 ), 0 ) / w.state.clear.length;

describe( 'fog on the visor', () => {

	it( 'is thicker at the sides and the bottom than in the middle', () => {

		expect( fogAt( 0.6, 0.5, 0.45 ) ).toBe( 0 );
		expect( fogAt( 0.6, 0.06, 0.5 ) ).toBeGreaterThan( 0.5 );
		expect( fogAt( 0.6, 0.5, 0.95 ) ).toBeGreaterThan( fogAt( 0.6, 0.5, 0.05 ) );

	} );

	it( 'builds in a sprint, more the longer it lasts, and never past its cap', () => {

		const w = createVisorWater();
		let ex = 0;
		const at = [];
		for ( let s = 0; s < 4; s ++ ) { run( w, 5, () => ( ex = Math.min( 1, ex + 0.08 / 60 ), { exertion: ex, speed: 6 } ) ); at.push( w.state.base ); }
		for ( let i = 1; i < at.length; i ++ ) expect( at[ i ] ).toBeGreaterThan( at[ i - 1 ] );
		expect( at[ 3 ] ).toBeGreaterThan( 0.6 );
		run( w, 30, SPRINT );
		expect( w.state.base ).toBeLessThanOrEqual( VISOR_WATER.fogMax + 1e-9 );

	} );

	it( 'puffs up with each breath out, more out of breath', () => {

		const w = createVisorWater();
		run( w, 20, SPRINT );
		let lo = 1, hi = 0;
		for ( let i = 0; i < 120; i ++ ) { w.update( 1 / 60, SPRINT ); lo = Math.min( lo, w.state.fog ); hi = Math.max( hi, w.state.fog ); }
		expect( hi - lo ).toBeGreaterThan( 0.05 );

	} );

	it( 'clears slowly at rest: still there 10 s after, mostly gone after 40 s', () => {

		const w = createVisorWater();
		run( w, 20, SPRINT );
		const top = w.state.base;
		run( w, 10, REST );
		expect( w.state.base ).toBeGreaterThan( top * 0.4 );
		run( w, 30, REST );
		expect( w.state.base ).toBeLessThan( top * 0.1 );

	} );

	it( 'does not form while resting', () => {

		const w = createVisorWater();
		run( w, 30, REST );
		expect( w.state.fog ).toBe( 0 );
		expect( w.state.drops.length ).toBe( 0 );

	} );

} );

describe( 'drops on the visor', () => {

	it( 'condense where the fog is thick, not in the clear middle', () => {

		const w = createVisorWater();
		run( w, 25, SPRINT );
		const d = w.state.drops;
		expect( d.length ).toBeGreaterThan( 10 );
		expect( d.length ).toBeLessThanOrEqual( VISOR_WATER.maxDrops );
		const middle = d.filter( ( p ) => Math.abs( p.x - 0.5 ) < 0.12 && Math.abs( p.y - 0.4 ) < 0.12 ).length;
		expect( middle / d.length ).toBeLessThan( 0.05 );

	} );

	it( 'grow, and the heavy ones run down and clear a trail', () => {

		const w = createVisorWater();
		const ys = new Map();
		let ran = 0;
		for ( let t = 0; t < 40; t += 1 / 60 ) {

			w.update( 1 / 60, SPRINT );
			for ( const d of w.state.drops ) { if ( ys.has( d ) && d.y > ys.get( d ) + 1e-4 ) ran ++; ys.set( d, d.y ); }

		}

		expect( Math.max( ...w.state.drops.map( ( d ) => d.r ) ) ).toBeGreaterThan( VISOR_WATER.r0 + VISOR_WATER.r0Spread );
		expect( ran ).toBeGreaterThan( 0 );
		expect( clearShare( w ) ).toBeGreaterThan( 0.005 );

	} );

	it( 'merge when they touch, keeping their volume', () => {

		const w = createVisorWater( VISOR_WATER, mulberry32( 1 ) );
		w.state.drops.push( { x: 0.2, y: 0.5, r: 0.008, vy: 0, wander: 0, since: 0 }, { x: 0.2 + 0.006 / w.state.aspect, y: 0.505, r: 0.006, vy: 0, wander: 0, since: 0 } );
		w.update( 1 / 60, REST );
		expect( w.state.drops.length ).toBe( 1 );
		expect( w.state.drops[ 0 ].r ).toBeCloseTo( Math.cbrt( 0.008 ** 3 + 0.006 ** 3 ), 4 );
		expect( w.state.drops[ 0 ].x ).toBeGreaterThan( 0.2 );
		expect( w.state.drops[ 0 ].x ).toBeLessThan( 0.2 + 0.003 / w.state.aspect );

	} );

	it( 'a drop that runs leaves beads behind and loses their water', () => {

		const w = createVisorWater();
		w.state.drops.push( { x: 0.15, y: 0.3, r: 0.025, vy: 0, wander: 0, since: 0 } );
		run( w, 0.6, REST );
		const big = w.state.drops.reduce( ( a, d ) => ( d.r > a.r ? d : a ) );
		expect( big.y ).toBeGreaterThan( 0.4 );
		expect( big.r ).toBeLessThan( 0.025 );
		expect( w.state.drops.length ).toBeGreaterThan( 1 );
		expect( w.clearAt( 0.15, 0.35 ) ).toBeGreaterThan( 0.5 );

	} );

	it( 'the fog grows back over a trail, faster out of breath', () => {

		const a = createVisorWater(), b = createVisorWater();
		for ( const w of [ a, b ] ) w.stamp( 0.2, 0.5, 0.05 );
		run( a, 2, REST ); run( b, 2, { exertion: 1, speed: 0 } );
		expect( a.clearAt( 0.2, 0.5 ) ).toBeGreaterThan( b.clearAt( 0.2, 0.5 ) );
		run( b, 6, { exertion: 1, speed: 0 } );
		expect( b.clearAt( 0.2, 0.5 ) ).toBe( 0 );

	} );

	it( 'the wipe pushes the drops off and clears the fog under the glove', () => {

		const w = createVisorWater();
		run( w, 25, SPRINT );
		const n = w.state.drops.length;
		for ( let x = 0; x <= 1; x += 0.02 ) w.wipe( x, 0.5 );
		expect( w.state.drops.length ).toBeLessThan( n * 0.6 );
		expect( w.state.drops.filter( ( d ) => Math.abs( d.y - 0.5 ) < 0.12 ).length ).toBe( 0 );
		expect( w.clearAt( 0.1, 0.5 ) ).toBe( 1 );

	} );

	it( 'dry up long after the breath is calm', () => {

		const w = createVisorWater();
		sprintThenRest( w, 20, 1 );
		expect( w.state.drops.length ).toBeGreaterThan( 10 );
		sprintThenRest( w, 0, 40 );
		expect( w.state.drops.length ).toBeGreaterThan( 0 );
		sprintThenRest( w, 0, 60 );
		expect( w.state.drops.length ).toBe( 0 );

	} );

	it( 'a round reset dries the visor', () => {

		const w = createVisorWater();
		sprintThenRest( w, 20, 2 );
		w.reset();
		expect( w.state.drops.length ).toBe( 0 );
		expect( w.state.fog ).toBe( 0 );
		expect( clearShare( w ) ).toBe( 0 );

	} );

} );
