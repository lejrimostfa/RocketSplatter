// The CPU side of a stamp: frames, sizes and reach. The GPU side is checked
// in the browser by the proof page (attachment test).
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { splatSpec, dotSpec, MAX_DROPS } from '../../src/paint/stamp.js';
import { atlasSize } from '../../src/geo/atlasBox.js';

const head = { point: new THREE.Vector3(), normal: new THREE.Vector3( 0, 0, 1 ), color: new THREE.Color( 1, 0, 0 ) };

describe( 'splatSpec', () => {

	it( 'builds an orthonormal frame on the surface', () => {

		const s = splatSpec( { ...head, dir: new THREE.Vector3( 0.6, 0.1, - 1 ), seed: 4 } );
		expect( s.e.dot( s.n ) ).toBeCloseTo( 0, 6 );
		expect( s.f.dot( s.n ) ).toBeCloseTo( 0, 6 );
		expect( s.e.dot( s.f ) ).toBeCloseTo( 0, 6 );
		expect( s.e.length() ).toBeCloseTo( 1, 6 );
		expect( s.e.x ).toBeGreaterThan( 0 ); // thrown along the travel direction

	} );

	it( 'is the same for the same seed and differs for another', () => {

		const a = splatSpec( { ...head, dir: new THREE.Vector3( 0, 0, - 1 ), seed: 9 } ), b = splatSpec( { ...head, dir: new THREE.Vector3( 0, 0, - 1 ), seed: 9 } ), c = splatSpec( { ...head, dir: new THREE.Vector3( 0, 0, - 1 ), seed: 10 } );
		expect( a.radius ).toBe( b.radius );
		expect( a.drops ).toEqual( b.drops );
		expect( a.radius ).not.toBe( c.radius );

	} );

	it( 'stretches a grazing hit and not a head-on one', () => {

		const on = splatSpec( { ...head, dir: new THREE.Vector3( 0, 0, - 1 ), seed: 2 } ), graze = splatSpec( { ...head, dir: new THREE.Vector3( 1, 0, - 0.2 ), seed: 2 } );
		expect( on.stretch ).toBeCloseTo( 1, 5 );
		expect( graze.stretch ).toBeGreaterThan( 1.8 );

	} );

	it( 'is larger and more scattered when faster, smaller on absorbent cloth', () => {

		const dir = new THREE.Vector3( 0, 0, - 1 );
		const slow = splatSpec( { ...head, dir, speed: 25, seed: 3 } ), fast = splatSpec( { ...head, dir, speed: 88, seed: 3 } );
		const cloth = splatSpec( { ...head, dir, speed: 88, seed: 3, profile: { absorb: 0.95 } } );
		const count = ( s ) => s.drops.filter( ( d ) => d[ 2 ] > 0 ).length;
		expect( fast.radius ).toBeGreaterThan( slow.radius );
		expect( count( fast ) ).toBeGreaterThan( count( slow ) );
		expect( cloth.radius ).toBeLessThan( fast.radius );
		expect( fast.drops.length ).toBe( MAX_DROPS );

	} );

	it( 'reaches every droplet it throws', () => {

		for ( let seed = 1; seed < 40; seed ++ ) {

			const s = splatSpec( { ...head, dir: new THREE.Vector3( Math.sin( seed ), 0.2, - 0.5 ), speed: 90, seed } );
			for ( const d of s.drops ) expect( Math.hypot( d[ 0 ], d[ 1 ] ) + d[ 2 ] ).toBeLessThanOrEqual( s.reach + 1e-9 );
			expect( s.reach ).toBeLessThan( 1.1 ); // a fast grazing hit throws far, but not across the field

		}

	} );

} );

describe( 'dotSpec', () => {

	it( 'carries mud or pressure without paint when no colour is given', () => {

		const d = dotSpec( { point: new THREE.Vector3(), normal: new THREE.Vector3( 0, 1, 0 ), radius: 0.05, mud: 0.6, press: 0.4, along: new THREE.Vector3( 0, 0, - 1 ), stretch: 2.6 } );
		expect( d.paint ).toBe( 0 );
		expect( d.mud ).toBe( 0.6 );
		expect( d.press ).toBe( 0.4 );
		expect( d.e.z ).toBeCloseTo( - 1, 6 );
		expect( d.reach ).toBeGreaterThan( 0.05 * 2.6 );

	} );

} );

describe( 'atlasBox', () => {

	it( 'sizes a layer near the wanted texel', () => {

		const s = atlasSize( [ 2.5, 1.25 ], 0.0025 );
		expect( s.width ).toBe( 1024 ); expect( s.height ).toBe( 512 );
		expect( s.texelM ).toBeLessThan( 0.003 );

	} );

} );
