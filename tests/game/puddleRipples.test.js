// The pure part of the puddle ripples (src/game/puddleRipples.js).
import { describe, it, expect } from 'vitest';
import { createRingPool, ringsForEvent, RING, RING_POOL, SLIDE_MAX } from '../../src/game/puddleRipples.js';

const collect = ( topic, e ) => {

	const out = [];
	ringsForEvent( topic, e, ( x, z, kind ) => out.push( { x, z, kind } ) );
	return out;

};

describe( 'ring pool', () => {

	it( 'reuses the oldest ring when full', () => {

		const pool = createRingPool( 3 );
		for ( let i = 0; i < 3; i ++ ) pool.drop( i, 0, i, RING.step );
		pool.drop( 9, 0, 3, RING.step );
		expect( pool.rings.map( ( r ) => r.x ) ).toEqual( [ 9, 1, 2 ] );
		pool.drop( 10, 0, 4, RING.step );
		expect( pool.rings.map( ( r ) => r.x ) ).toEqual( [ 9, 10, 2 ] );

	} );

	it( 'fades a ring with age and keeps dead slots silent', () => {

		const pool = createRingPool( 2 );
		const r = pool.drop( 0, 0, 10, RING.step );
		expect( pool.fade( r, 10 ) ).toBeGreaterThan( 0.9 );
		expect( pool.fade( r, 11 ) ).toBeLessThan( pool.fade( r, 10.2 ) );
		expect( pool.fade( r, 40 ) ).toBe( 0 );
		expect( pool.fade( pool.rings[ 1 ], 10 ) ).toBe( 0 );
		expect( pool.alive( 10 ) ).toBe( 1 );
		expect( pool.alive( 40 ) ).toBe( 0 );
		expect( RING_POOL ).toBeGreaterThan( 4 );

	} );

} );

describe( 'events that drop rings', () => {

	it( 'a footstep drops one ring, stronger when faster', () => {

		const slow = collect( 'footstep', { point: { x: 1, y: 0, z: 2 }, speed: 0.5 } );
		const fast = collect( 'footstep', { point: { x: 1, y: 0, z: 2 }, speed: 5 } );
		expect( slow ).toHaveLength( 1 );
		expect( fast[ 0 ].kind.strength ).toBeGreaterThan( slow[ 0 ].kind.strength );
		expect( fast[ 0 ].kind.strength ).toBeLessThanOrEqual( RING.step.strength );

	} );

	it( 'a slide drops a few rings along its segment', () => {

		const rings = collect( 'slideMoved', { from: { x: 0, y: 0, z: 0 }, to: { x: 2, y: 0, z: 0 } } );
		expect( rings.length ).toBeGreaterThan( 1 );
		expect( rings.length ).toBeLessThanOrEqual( SLIDE_MAX );
		expect( rings[ rings.length - 1 ].x ).toBeCloseTo( 2 );
		expect( collect( 'slideMoved', { from: { x: 0, y: 0, z: 0 }, to: { x: 0.1, y: 0, z: 0 } } ) ).toHaveLength( 1 );

	} );

	it( 'a ball on the ground drops a bigger, quicker ring than a step', () => {

		const [ hit ] = collect( 'paintballImpact', { point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 } } );
		expect( hit.kind.speed ).toBeGreaterThan( RING.step.speed );
		expect( hit.kind.strength ).toBeGreaterThan( RING.step.strength );

	} );

	it( 'ignores hits on cover and walls, and bad points', () => {

		expect( collect( 'paintballImpact', { point: { x: 0, y: 2, z: 0 }, normal: { x: 0, y: 1, z: 0 } } ) ).toHaveLength( 0 );
		expect( collect( 'paintballImpact', { point: { x: 0, y: 0, z: 0 }, normal: { x: 1, y: 0, z: 0 } } ) ).toHaveLength( 0 );
		expect( collect( 'footstep', { point: { x: 0, y: 3, z: 0 } } ) ).toHaveLength( 0 );
		expect( collect( 'footstep', {} ) ).toHaveLength( 0 );
		expect( collect( 'jumpStarted', { point: { x: 0, y: 0, z: 0 } } ) ).toHaveLength( 0 );

	} );

} );
