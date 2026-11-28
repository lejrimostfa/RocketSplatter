import { describe, it, expect } from 'vitest';
import { createWorld } from '../../src/sim/world.js';

const flat = ( x, z ) => ( { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'grass' } );
const v = ( x, y, z ) => ( { x, y, z } );

describe( 'segmentCast', () => {

	it( 'hits an axis aligned box on its near face', () => {

		const w = createWorld( { groundAt: flat, colliders: [ { id: 'b1', type: 'box', center: v( 0, 1, - 10 ), half: v( 1, 1, 0.5 ), yaw: 0, surface: 'plywood' } ] } );
		const h = w.segmentCast( v( 0, 1, 0 ), v( 0, 1, - 20 ) );
		expect( h.colliderId ).toBe( 'b1' );
		expect( h.point.z ).toBeCloseTo( - 9.5, 6 );
		expect( h.normal ).toEqual( { x: 0, y: 0, z: 1 } );
		expect( h.surface ).toBe( 'plywood' );
		expect( h.t ).toBeCloseTo( 9.5 / 20, 6 );

	} );

	it( 'hits a box rotated about Y with a rotated normal', () => {

		const yaw = Math.PI / 4;
		const w = createWorld( { groundAt: flat, colliders: [ { id: 'r', type: 'box', center: v( 0, 1, - 10 ), half: v( 1, 1, 1 ), yaw, surface: 'vinyl' } ] } );
		const h = w.segmentCast( v( 0, 1, 0 ), v( 0, 1, - 20 ) );
		// A cube turned 45 degrees shows its corner: the edge sits sqrt(2) in front.
		expect( h.point.z ).toBeCloseTo( - 10 + Math.SQRT2, 6 );
		// Outside the unrotated box but inside the turned corner: a hit.
		expect( w.segmentCast( v( 1.2, 1, 0 ), v( 1.2, 1, - 20 ) )?.colliderId ).toBe( 'r' );
		expect( w.segmentCast( v( 1.45, 1, 0 ), v( 1.45, 1, - 20 ) ) ).toBe( null );
		const side = w.segmentCast( v( 0.5, 1, 0 ), v( 0.5, 1, - 20 ) );
		expect( side.normal.x ).toBeCloseTo( Math.SQRT1_2, 6 );
		expect( side.normal.z ).toBeCloseTo( Math.SQRT1_2, 6 );

	} );

	it( 'hits a cylinder on its side and on its top cap', () => {

		const w = createWorld( { groundAt: flat, colliders: [ { id: 'c', type: 'cyl', center: v( 0, 0, - 5 ), radius: 0.5, height: 2, surface: 'vinyl' } ] } );
		const s = w.segmentCast( v( 0, 1, 0 ), v( 0, 1, - 10 ) );
		expect( s.colliderId ).toBe( 'c' );
		expect( s.point.z ).toBeCloseTo( - 4.5, 6 );
		expect( s.normal.z ).toBeCloseTo( 1, 6 );
		const top = w.segmentCast( v( 0.2, 5, - 5 ), v( 0.2, 1, - 5 ) );
		expect( top.point.y ).toBeCloseTo( 2, 6 );
		expect( top.normal ).toEqual( { x: 0, y: 1, z: 0 } );
		const over = w.segmentCast( v( 0, 2.1, 0 ), v( 0, 2.1, - 10 ) );
		expect( over ).toBe( null );

	} );

	it( 'hits a player capsule and reports the body part', () => {

		const w = createWorld( { groundAt: flat } );
		w.setPlayerShape( 'p1', [ { part: 'torso', a: v( 0, 1, - 5 ), b: v( 0, 1.5, - 5 ), r: 0.2, surface: 'fabric' } ] );
		const h = w.segmentCast( v( 0, 1.2, 0 ), v( 0, 1.2, - 10 ) );
		expect( h.playerId ).toBe( 'p1' );
		expect( h.bodyPart ).toBe( 'torso' );
		expect( h.colliderId ).toBe( null );
		expect( h.point.z ).toBeCloseTo( - 4.8, 6 );
		const cap = w.segmentCast( v( 0, 3, - 5 ), v( 0, 0.5, - 5 ) );
		expect( cap.point.y ).toBeCloseTo( 1.7, 6 ); // top sphere of the capsule
		expect( cap.normal.y ).toBeCloseTo( 1, 6 );
		w.setPlayerShape( 'p1', null );
		expect( w.segmentCast( v( 0, 1.2, 0 ), v( 0, 1.2, - 10 ) ) ).toBe( null );

	} );

	it( 'respects ignorePlayerId', () => {

		const w = createWorld( { groundAt: flat } );
		w.setPlayerShape( 'me', [ { part: 'marker', a: v( 0, 1.2, - 0.3 ), b: v( 0, 1.2, - 0.6 ), r: 0.05, surface: 'plastic' } ] );
		w.setPlayerShape( 'you', [ { part: 'torso', a: v( 0, 1, - 8 ), b: v( 0, 1.5, - 8 ), r: 0.2, surface: 'fabric' } ] );
		const a = v( 0, 1.2, 0 ), b = v( 0, 1.2, - 10 );
		expect( w.segmentCast( a, b ).playerId ).toBe( 'me' );
		expect( w.segmentCast( a, b, { ignorePlayerId: 'me' } ).playerId ).toBe( 'you' );

	} );

	it( 'hits sloped ground with its normal', () => {

		// Plane rising along -Z: y = -0.2 z, slope normal (0, 1, 0.2) normalised.
		const n = { x: 0, y: 1 / Math.hypot( 1, 0.2 ), z: 0.2 / Math.hypot( 1, 0.2 ) };
		const slope = ( x, z ) => ( { y: - 0.2 * z, normal: n, surface: 'soil' } );
		const w = createWorld( { groundAt: slope } );
		const h = w.segmentCast( v( 0, 1, 0 ), v( 0, 1, - 60 ) );
		expect( h.colliderId ).toBe( 'ground' );
		expect( h.surface ).toBe( 'soil' );
		expect( h.point.z ).toBeCloseTo( - 5, 4 );
		expect( h.point.y ).toBeCloseTo( 1, 4 );
		expect( h.normal.y ).toBeGreaterThan( 0.9 );
		expect( h.normal.z ).toBeGreaterThan( 0 ); // faces back along the travel
		// A short paintball step that crosses the ground.
		const s = w.segmentCast( v( 0, 1.1, - 5 ), v( 0, 0.9, - 5.3 ) );
		expect( s.colliderId ).toBe( 'ground' );

	} );

	it( 'returns the nearest of several hits', () => {

		const w = createWorld( {
			groundAt: flat,
			colliders: [
				{ id: 'far', type: 'box', center: v( 0, 1, - 20 ), half: v( 1, 1, 1 ), yaw: 0, surface: 'plywood' },
				{ id: 'near', type: 'cyl', center: v( 0, 0, - 12 ), radius: 0.4, height: 2, surface: 'vinyl' },
			],
		} );
		w.setPlayerShape( 'p', [ { part: 'torso', a: v( 0, 1, - 15 ), b: v( 0, 1.5, - 15 ), r: 0.2, surface: 'fabric' } ] );
		expect( w.segmentCast( v( 0, 1, 0 ), v( 0, 1, - 30 ) ).colliderId ).toBe( 'near' );
		// Aimed at the ground before any cover: the ground wins.
		expect( w.segmentCast( v( 0, 1, 0 ), v( 0, - 1, - 10 ) ).colliderId ).toBe( 'ground' );

	} );

	it( 'ignores a start inside a shape and a zero length segment', () => {

		const w = createWorld( { groundAt: flat, colliders: [ { id: 'b', type: 'box', center: v( 0, 1, 0 ), half: v( 1, 1, 1 ), yaw: 0, surface: 'plywood' } ] } );
		expect( w.segmentCast( v( 0, 1, 0 ), v( 0, 1, - 0.5 ) ) ).toBe( null );
		expect( w.segmentCast( v( 0, 1, 5 ), v( 0, 1, 5 ) ) ).toBe( null );

	} );

} );

describe( 'segmentCast with a radius', () => {

	// Two panels 4 cm thick with a gap between them, across the path.
	const slit = ( gap ) => createWorld( { groundAt: flat, colliders: [
		{ id: 'L', type: 'box', center: v( - 0.5 - gap / 2, 1, - 5 ), half: v( 0.5, 1, 0.02 ), yaw: 0, surface: 'plywood' },
		{ id: 'R', type: 'box', center: v( 0.5 + gap / 2, 1, - 5 ), half: v( 0.5, 1, 0.02 ), yaw: 0, surface: 'plywood' },
	] } );
	const R = 0.01727 / 2;

	it( 'a point passes a 1 cm gap, a ball does not', () => {

		const w = slit( 0.01 );
		expect( w.segmentCast( v( 0, 1, 0 ), v( 0, 1, - 10 ) ) ).toBe( null );
		const h = w.segmentCast( v( 0, 1, 0 ), v( 0, 1, - 10 ), { radius: R } );
		expect( h ).not.toBe( null );
		// The ball touches the near face of a panel, a radius before its centre gets there.
		expect( h.point.z ).toBeCloseTo( - 4.98, 6 );
		expect( h.t ).toBeCloseTo( ( 4.98 - R ) / 10, 6 );

	} );

	it( 'a ball passes a gap wider than itself and clips the edge when off centre', () => {

		const w = slit( 0.03 );
		expect( w.segmentCast( v( 0, 1, 0 ), v( 0, 1, - 10 ), { radius: R } ) ).toBe( null );
		expect( w.segmentCast( v( 0.01, 1, 0 ), v( 0.01, 1, - 10 ), { radius: R } )?.colliderId ).toBe( 'R' );
		expect( w.segmentCast( v( 0.01, 1, 0 ), v( 0.01, 1, - 10 ) ) ).toBe( null );

	} );

	it( 'touches the ground, a cylinder and a capsule a radius early', () => {

		const w = createWorld( { groundAt: flat, colliders: [ { id: 'c', type: 'cyl', center: v( 0, 0, - 5 ), radius: 0.5, height: 2, surface: 'vinyl' } ] } );
		const g = w.segmentCast( v( 3, 1, 0 ), v( 3, - 1, 0 ), { radius: 0.1 } );
		expect( g.t ).toBeCloseTo( 0.45, 4 );
		expect( g.point.y ).toBeCloseTo( 0, 4 );
		const c = w.segmentCast( v( 0, 1, 0 ), v( 0, 1, - 10 ), { radius: 0.1 } );
		expect( c.t ).toBeCloseTo( 0.44, 6 );
		expect( c.point.z ).toBeCloseTo( - 4.5, 6 );
		// Passing 5 cm beside the cylinder: a point misses, the ball grazes it.
		expect( w.segmentCast( v( 0.55, 1, 0 ), v( 0.55, 1, - 10 ) ) ).toBe( null );
		expect( w.segmentCast( v( 0.55, 1, 0 ), v( 0.55, 1, - 10 ), { radius: 0.1 } )?.colliderId ).toBe( 'c' );
		w.setPlayerShape( 'p', [ { part: 'torso', a: v( 5, 0.5, - 5 ), b: v( 5, 1.5, - 5 ), r: 0.2, surface: 'fabric' } ] );
		expect( w.segmentCast( v( 5.25, 1, 0 ), v( 5.25, 1, - 10 ) ) ).toBe( null );
		expect( w.segmentCast( v( 5.25, 1, 0 ), v( 5.25, 1, - 10 ), { radius: 0.1 } )?.playerId ).toBe( 'p' );

	} );

} );
