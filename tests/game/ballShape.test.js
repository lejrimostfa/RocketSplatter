import { describe, it, expect } from 'vitest';
import { SHAPE, wobble, across, bounceKick, splatAlong, shapeBasis } from '../../src/game/ballShape.js';

const apply = ( m, a ) => ( { x: m[ 0 ] * a.x + m[ 3 ] * a.y + m[ 6 ] * a.z, y: m[ 1 ] * a.x + m[ 4 ] * a.y + m[ 7 ] * a.z, z: m[ 2 ] * a.x + m[ 5 ] * a.y + m[ 8 ] * a.z } );
const len = ( a ) => Math.hypot( a.x, a.y, a.z );
const X = { x: 1, y: 0, z: 0 }, Y = { x: 0, y: 1, z: 0 }, Z = { x: 0, y: 0, z: 1 };

describe( 'ringing of the shell', () => {

	it( 'starts at the kick and dies out', () => {

		expect( wobble( 0, 0.3 ) ).toBeCloseTo( 1.3, 6 );
		expect( wobble( 0, - 0.5 ) ).toBeCloseTo( 0.5, 6 );
		expect( Math.abs( wobble( 1.5, 0.3 ) - 1 ) ).toBeLessThan( 0.001 );
		expect( wobble( - 0.1, 0.3 ) ).toBe( 1 );

	} );

	it( 'swings to the other side within one period', () => {

		let low = 2;
		for ( let t = 0; t < 1 / SHAPE.wobbleHz; t += 0.001 ) low = Math.min( low, wobble( t, 0.3 ) );
		expect( low ).toBeLessThan( 0.95 );
		expect( low ).toBeGreaterThan( 0.7 );

	} );

	it( 'never turns the ball inside out', () => {

		for ( let t = 0; t < 1; t += 0.002 ) expect( wobble( t, bounceKick( 500 ) ) ).toBeGreaterThan( 0.4 );

	} );

	it( 'keeps the volume', () => {

		for ( const a of [ 0.5, 0.8, 1, 1.3 ] ) expect( a * across( a ) ** 2 ).toBeCloseTo( 1, 6 );
		expect( across( 0.01 ) ).toBe( SHAPE.maxAcross );

	} );

} );

describe( 'kick of a bounce', () => {

	it( 'flattens more for a harder hit, up to a limit', () => {

		expect( bounceKick( 0 ) ).toBeCloseTo( 0, 12 );
		expect( bounceKick( 10 ) ).toBeLessThan( 0 );
		expect( bounceKick( 20 ) ).toBeLessThan( bounceKick( 10 ) );
		expect( bounceKick( 400 ) ).toBeCloseTo( - SHAPE.bounceSquash, 6 );

	} );

} );

describe( 'a ball that breaks', () => {

	it( 'goes from round to flat, never back', () => {

		expect( splatAlong( 0 ) ).toBeCloseTo( 1, 6 );
		expect( splatAlong( SHAPE.splatTime ) ).toBeCloseTo( SHAPE.splatFlat, 6 );
		expect( splatAlong( 1 ) ).toBeCloseTo( SHAPE.splatFlat, 6 );
		let last = 1;
		for ( let t = 0; t <= SHAPE.splatTime; t += 0.002 ) { const a = splatAlong( t ); expect( a ).toBeLessThanOrEqual( last + 1e-12 ); last = a; }

	} );

	it( 'is half flat after a third of the time', () => {

		expect( splatAlong( SHAPE.splatTime / 3 ) ).toBeLessThan( 1 - ( 1 - SHAPE.splatFlat ) * 0.5 );

	} );

} );

describe( 'matrix of the drawn ball', () => {

	const m = new Array( 9 );

	it( 'is a plain scale for a ball at rest', () => {

		shapeBasis( m, Z, 1, Z, 1, 1, 3 );
		for ( const a of [ X, Y, Z ] ) expect( len( apply( m, a ) ) ).toBeCloseTo( 3, 6 );

	} );

	it( 'stretches along the travel when the kick is along it', () => {

		shapeBasis( m, Z, 10, Z, 1.3, across( 1.3 ), 2 );
		expect( apply( m, Z ).z ).toBeCloseTo( 2 * 10 * 1.3, 6 );
		expect( apply( m, X ).x ).toBeCloseTo( 2 * across( 1.3 ), 6 );
		expect( apply( m, Y ).y ).toBeCloseTo( 2 * across( 1.3 ), 6 );

	} );

	it( 'flattens along a normal across the travel', () => {

		shapeBasis( m, Z, 4, Y, 0.5, across( 0.5 ), 2 );
		const y = apply( m, Y ), z = apply( m, Z ), x = apply( m, X );
		expect( y.y ).toBeCloseTo( 2 * 0.5, 6 );
		expect( Math.abs( y.x ) + Math.abs( y.z ) ).toBeCloseTo( 0, 6 );
		expect( z.z ).toBeCloseTo( 2 * 4 * across( 0.5 ), 6 );
		expect( x.x ).toBeCloseTo( 2 * across( 0.5 ), 6 );

	} );

	it( 'has no streak without a speed', () => {

		shapeBasis( m, { x: 0, y: 0, z: 0 }, 1, Y, 0.5, across( 0.5 ), 1 );
		expect( apply( m, Y ).y ).toBeCloseTo( 0.5, 6 );
		expect( apply( m, X ).x ).toBeCloseTo( across( 0.5 ), 6 );

	} );

} );
