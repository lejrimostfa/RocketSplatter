// Vertical layers: standing on walkable tops, steps, edges, the surface felt,
// and the old kind of world left exactly as it was. Climbs and passing
// under a layer are in movementLayersClimb.test.js, world.supportAt in worldSupport.test.js.
import { describe, it, expect } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createMover } from '../../src/sim/movement.js';
import { footprint } from '../../src/sim/moveShape.js';
import { setup, run, input, JOG, SPRINT, WALK, IDLE } from './movementWorld.js';
import { runScenario } from './layersScenario.js';
import { REFERENCE } from './layersReference.js';
import { boxAt } from './layersWorld.js';

const lands = ( rec ) => rec.of( 'footstep' ).filter( ( e ) => e.kind === 'land' );

/** Runs until the mover first leaves the ground. Returns the feet there, or null. */
function firstAir( mover, seconds, inp ) {

	let at = null;
	run( mover, seconds, inp, 1 / 120, ( s ) => {

		if ( s.mode === 'air' && ! at ) at = { ...s.pos };
		return s.grounded && at !== null;

	} );
	return at;

}

describe( 'standing on a walkable top', () => {

	it( 'keeps the feet at the top when standing still, and a teleport lands on it', () => {

		const t = setup( { colliders: [ boxAt( 'bin' ) ], surface: 'grass' }, { x: 0, y: 1, z: 0 } );
		run( t.mover, 2, IDLE );
		const s = t.mover.state;
		expect( s.pos.y ).toBe( 1 );
		expect( [ s.mode, s.grounded, s.support, s.surface ] ).toEqual( [ 'ground', true, 'bin', 'plywood' ] );
		t.mover.teleport( { x: 0.5, z: 0.2 } );
		expect( [ s.pos.y, s.support ] ).toEqual( [ 1, 'bin' ] );
		t.mover.teleport( { x: 3, z: 0 } );
		expect( [ s.pos.y, s.support, s.surface ] ).toEqual( [ 0, null, 'grass' ] );

	} );

	it( 'walking off the edge falls and lands on the ground with a land footstep', () => {

		const t = setup( { colliders: [ boxAt( 'bin', { hz: 2 } ) ], surface: 'grass' }, { x: 0, y: 1, z: 1.5 } );
		const left = firstAir( t.mover, 4, JOG );
		expect( left.z ).toBeLessThan( - 2 );
		expect( left.z ).toBeGreaterThan( - 2.05 );
		const s = t.mover.state;
		expect( [ s.pos.y, s.grounded, s.support, s.surface ] ).toEqual( [ 0, true, null, 'grass' ] );
		expect( lands( t.rec ).length ).toBe( 1 );
		expect( lands( t.rec )[ 0 ] ).toMatchObject( { surface: 'grass', point: { y: 0 } } );
		// Footsteps on the top are on its surface, at its height.
		const steps = t.rec.of( 'footstep' ), before = steps.slice( 0, steps.indexOf( lands( t.rec )[ 0 ] ) );
		expect( before.length ).toBeGreaterThan( 1 );
		for ( const e of before ) expect( [ e.surface, e.point.y ] ).toEqual( [ 'plywood', 1 ] );

	} );

	it( 'grip and slide friction come from the top under the feet', () => {

		const deck = ( surface ) => setup( { colliders: [ boxAt( 'deck', { height: 0.2, hx: 3, hz: 30, surface } ) ], surface: 'concrete' }, { x: 0, y: 0.2, z: 25 } );
		const stop = ( surface ) => {

			const { mover } = deck( surface );
			run( mover, 3, SPRINT );
			const z0 = mover.state.pos.z;
			run( mover, 6, IDLE, 1 / 120, ( s ) => s.speed < 1e-3 );
			expect( mover.state.support ).toBe( 'deck' );
			return z0 - mover.state.pos.z;

		};
		expect( stop( 'mud' ) ).toBeGreaterThan( stop( 'concrete' ) * 1.3 );

		const slide = ( surface ) => {

			const t = deck( surface );
			run( t.mover, 2, SPRINT );
			run( t.mover, 3, ( i ) => ( { ...SPRINT, slide: i === 0 } ), 1 / 120, () => t.rec.of( 'slideEnded' ).length > 0 );
			expect( t.rec.of( 'slideStarted' )[ 0 ].surface ).toBe( surface );
			return t.rec.of( 'slideEnded' )[ 0 ].distance;

		};
		expect( slide( 'vinyl' ) ).toBeGreaterThan( slide( 'concrete' ) * 1.3 );

	} );

} );

describe( 'steps', () => {

	const kerb = ( height, o ) => boxAt( 'kerb', { z: - 3, height, hx: 3, hz: 0.5, ...o } );

	it( 'walks up and down a 0.25 m kerb, a 0.5 m one blocks', () => {

		const low = setup( { colliders: [ kerb( 0.25 ) ] } );
		let top = 0, air = false;
		run( low.mover, 3, JOG, 1 / 120, ( s ) => { top = Math.max( top, s.pos.y ); air ||= s.mode === 'air'; return false; } );
		expect( top ).toBe( 0.25 );
		expect( air ).toBe( false );
		expect( low.mover.state.pos.z ).toBeLessThan( - 5 );
		expect( low.mover.state.pos.y ).toBe( 0 );
		expect( lands( low.rec ).length ).toBe( 0 );

		const high = setup( { colliders: [ kerb( 0.5 ) ] } );
		run( high.mover, 3, JOG );
		const p = high.mover.params;
		expect( high.mover.state.pos.z ).toBeCloseTo( - 2.5 + p.radius + p.reach.stand[ 0 ], 5 );
		expect( high.mover.state.pos.y ).toBe( 0 );

	} );

	it( 'a plain 0.25 m box is still a wall', () => {

		const { mover } = setup( { colliders: [ kerb( 0.25, { walkable: false } ) ] } );
		run( mover, 3, JOG );
		expect( mover.state.pos.z ).toBeGreaterThan( - 2.5 );

	} );

} );

describe( 'rotated box and cylinder tops', () => {

	const yaw = 0.6, rot = boxAt( 'rot', { z: - 3, hx: 1, hz: 0.3, yaw } );

	it( 'stands on a box with yaw 0.6 and falls off its rotated edges', () => {

		const still = setup( { colliders: [ rot ] }, { x: 0, y: 1, z: - 3 } );
		run( still.mover, 1, IDLE );
		expect( [ still.mover.state.pos.y, still.mover.state.support ] ).toEqual( [ 1, 'rot' ] );

		// Along -Z the short side is crossed after min(hx / sin, hz / cos).
		const across = Math.min( 1 / Math.sin( yaw ), 0.3 / Math.cos( yaw ) );
		const a = setup( { colliders: [ rot ] }, { x: 0, y: 1, z: - 3 } );
		expect( - 3 - firstAir( a.mover, 3, WALK ).z ).toBeCloseTo( across, 1 );
		// Along the long axis (local +X is world (cos, -sin)) it is hx.
		const b = setup( { colliders: [ rot ] }, { x: 0, y: 1, z: - 3 } );
		b.mover.teleport( { x: 0, y: 1, z: - 3 }, yaw - Math.PI / 2 );
		const at = firstAir( b.mover, 3, input( { moveZ: 0.5, yaw: yaw - Math.PI / 2 } ) );
		expect( Math.hypot( at.x, at.z + 3 ) ).toBeCloseTo( 1, 1 );
		expect( at.x / Math.hypot( at.x, at.z + 3 ) ).toBeCloseTo( Math.cos( yaw ), 3 );

	} );

	it( 'is a wall from the ground along its rotated face', () => {

		const { mover } = setup( { colliders: [ rot ] } );
		let worst = Infinity;
		run( mover, 3, SPRINT, 1 / 30, ( s ) => { worst = Math.min( worst, footprint( rot, s.pos.x, s.pos.z ).dist ); return false; } );
		expect( worst ).toBeGreaterThan( mover.params.radius - 1e-4 );
		expect( mover.state.pos.y ).toBe( 0 );

	} );

	it( 'stands on a walkable cylinder disc and walks off it', () => {

		const drum = { id: 'drum', type: 'cyl', center: { x: 0, y: 0, z: - 3 }, radius: 0.6, height: 1, surface: 'plastic', walkable: true };
		const t = setup( { colliders: [ drum ], surface: 'grass' }, { x: 0.3, y: 1, z: - 3 } );
		run( t.mover, 1, IDLE );
		expect( [ t.mover.state.pos.y, t.mover.state.support, t.mover.state.surface ] ).toEqual( [ 1, 'drum', 'plastic' ] );
		t.mover.teleport( { x: 0, y: 1, z: - 3 } );
		const at = firstAir( t.mover, 3, WALK );
		expect( at.z ).toBeCloseTo( - 3.6, 1 );
		expect( [ t.mover.state.pos.y, t.mover.state.surface, lands( t.rec ).length ] ).toEqual( [ 0, 'grass', 1 ] );

	} );

} );

describe( 'old kind of world', () => {

	it( 'gives the same numbers as the mover before layers, over two scripted 5 s runs', () => {

		for ( const [ name, dt ] of [ [ 'run', 1 / 60 ], [ 'weave', 1 / 30 ] ] ) {

			// The reference predates the minimum vault time (movementParams.js): replay it with the old timing.
			const oldTiming = ( o ) => createMover( { ...o, params: { ...o.params, vaultMinTime: 0, vaultTimePerRise: 0 } } );
			const r = runScenario( { createMover: oldTiming, createBus }, name, dt );
			expect( r.samples ).toEqual( REFERENCE[ name ].samples );
			expect( r.end ).toEqual( REFERENCE[ name ].end );
			expect( r.counts ).toEqual( REFERENCE[ name ].counts );

		}

	} );

} );
