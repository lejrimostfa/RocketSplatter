// Hiding places: a passable collider lets a body in, slows it, hides it
// when it holds the body centre, rustles, and still stops a paintball and
// an eye unless the cast asks to go through. Also the prone crawl under a
// car whose underside is 0.5 m above the road.
import { describe, it, expect } from 'vitest';
import { setup, run, input, JOG, IDLE } from './movementWorld.js';
import { boxAt } from './layersWorld.js';
import { hedgeAt } from './abilitiesWorld.js';
import { createWorld } from '../../src/sim/world.js';

const dt = 1 / 120;
const UP = { x: 0, y: 1, z: 0 };
// A hedge 1.6 m high from z -2 to -4.
const hedge = hedgeAt( 'hedge', { z: - 3, hx: 3, drag: 0.55 } );
const changes = ( t ) => t.rec.of( 'hiddenChanged' ).map( ( e ) => e.colliderId );

describe( 'a passable collider', () => {

	it( 'lets a body through at drag times its speed, and hides it inside', () => {

		const t = setup( { colliders: [ hedge ] } ), s = t.mover.state;
		run( t.mover, 3, JOG, dt, ( st ) => st.pos.z < - 3 );
		expect( s.hidden ).toBe( 'hedge' );
		expect( s.speed ).toBeCloseTo( t.mover.params.jog * 0.55, 1 );
		expect( s.contact.colliderId ).toBe( null );
		run( t.mover, 4, JOG, dt, ( st ) => st.pos.z < - 5 );
		expect( s.pos.z ).toBeLessThan( - 5 );
		expect( s.hidden ).toBe( null );
		expect( changes( t ) ).toEqual( [ 'hedge', null ] );
		expect( t.rec.of( 'hiddenChanged' )[ 0 ].playerId ).toBe( 'p1' );
		expect( t.rec.of( 'playerContact' ).length ).toBe( 0 );

	} );

	it( 'uses passableDrag when the collider gives none, and has no top', () => {

		const plain = hedgeAt( 'plain', { z: - 3, hx: 3 } );
		const t = setup( { colliders: [ plain ] } );
		run( t.mover, 3, JOG, dt, ( st ) => st.pos.z < - 3 );
		expect( t.mover.state.speed ).toBeCloseTo( t.mover.params.jog * t.mover.params.passableDrag, 1 );
		t.mover.teleport( { x: 0, z: - 3 } );
		expect( [ t.mover.state.pos.y, t.mover.state.support ] ).toEqual( [ 0, null ] );

	} );

	it( 'rustles at most every rustleInterval when moving fast enough, never when crawling', () => {

		const t = setup( { colliders: [ hedge ] } );
		const at = [];
		let i = 0;
		t.rec.bus.on( 'rustle', () => at.push( i * dt ) );
		run( t.mover, 3, JOG, dt, ( st ) => { i ++; return st.pos.z < - 4; } );
		const r = t.rec.of( 'rustle' );
		expect( r.length ).toBeGreaterThan( 2 );
		expect( r[ 0 ] ).toMatchObject( { playerId: 'p1', colliderId: 'hedge' } );
		expect( r[ 0 ].speed ).toBeGreaterThan( 0.5 );
		for ( let k = 1; k < at.length; k ++ ) expect( at[ k ] - at[ k - 1 ] ).toBeGreaterThanOrEqual( 0.35 - 1e-9 );

		// A crawl is 0.8 m/s, 0.44 m/s in the hedge: silent, and hidden.
		const c = setup( { colliders: [ hedge ] }, { x: 0, z: - 1.5 } );
		run( c.mover, 1, input( { prone: true } ) );
		run( c.mover, 6, input( { prone: true, moveZ: 1 } ), dt, ( st ) => st.pos.z < - 3 );
		expect( c.mover.state.hidden ).toBe( 'hedge' );
		// One rustle at most, on the way in while the crawl slows down.
		const n = c.rec.of( 'rustle' ).length;
		run( c.mover, 1, input( { prone: true, moveZ: 1 } ) );
		expect( c.rec.of( 'rustle' ).length ).toBe( n );
		expect( n ).toBeLessThanOrEqual( 1 );

	} );

	it( 'in grass 0.6 m high a standing body is not hidden, a prone one is', () => {

		const grass = hedgeAt( 'grass', { height: 0.6, hx: 3, hz: 3 } );
		const t = setup( { colliders: [ grass ] } ), s = t.mover.state;
		run( t.mover, 0.5, IDLE );
		expect( s.hidden ).toBe( null );
		run( t.mover, 1, input( { prone: true } ) );
		expect( s.hidden ).toBe( 'grass' );
		run( t.mover, 1, IDLE );
		expect( s.hidden ).toBe( null );
		expect( changes( t ) ).toEqual( [ 'grass', null ] );

	} );

} );

describe( 'segmentCast and a passable collider', () => {

	const world = () => createWorld( { groundAt: () => ( { y: 0, normal: UP, surface: 'grass' } ), colliders: [ hedge ] } );
	const a = { x: 0, y: 1, z: 0 }, b = { x: 0, y: 1, z: - 6 };

	it( 'hits the hedge by default, goes through with ignorePassable', () => {

		const w = world();
		expect( w.segmentCast( a, b ) ).toMatchObject( { colliderId: 'hedge', surface: 'grass' } );
		expect( w.segmentCast( a, b, { ignorePlayerId: 'p1' } ).colliderId ).toBe( 'hedge' );
		expect( w.segmentCast( a, b, { radius: 0.02 } ).colliderId ).toBe( 'hedge' );
		expect( w.segmentCast( a, b, { ignorePassable: true } ) ).toBe( null );
		// Other options still work with it.
		w.setPlayerShape( 'p2', [ { part: 'torso', a: { x: 0, y: 0.5, z: - 3 }, b: { x: 0, y: 1.5, z: - 3 }, r: 0.2, surface: 'fabric' } ] );
		expect( w.segmentCast( a, b, { ignorePassable: true } ) ).toMatchObject( { playerId: 'p2', bodyPart: 'torso' } );
		expect( w.segmentCast( a, b, { ignorePassable: true, ignorePlayerId: 'p2' } ) ).toBe( null );

	} );

} );

describe( 'under a car', () => {

	// The body of a tall car: its underside 0.5 m above the road, from z -2 to -6.
	const car = boxAt( 'car', { z: - 4, bottom: 0.5, height: 0.7, hx: 0.9, hz: 2, surface: 'plastic' } );

	it( 'a prone body with headroom.prone 0.46 crawls under it, a crouched one does not', () => {

		const params = { headroom: { prone: 0.46 } };
		const prone = setup( { colliders: [ car ] }, { x: 0, y: 0, z: 0 }, params );
		run( prone.mover, 1, input( { prone: true } ) );
		run( prone.mover, 12, input( { prone: true, moveZ: 1 } ), dt, ( s ) => s.pos.z < - 7 );
		expect( prone.mover.state.pos.z ).toBeLessThan( - 7 );
		expect( prone.mover.state.pos.y ).toBe( 0 );

		const crouched = setup( { colliders: [ car ] }, { x: 0, y: 0, z: 0 }, params );
		run( crouched.mover, 4, input( { crouch: true, moveZ: 1 } ) );
		expect( crouched.mover.state.pos.z ).toBeGreaterThan( - 2 );
		expect( crouched.mover.state.contact.colliderId ).toBe( 'car' );

	} );

} );
