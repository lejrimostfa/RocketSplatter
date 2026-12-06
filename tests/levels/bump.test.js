// Bodies bump (src/levels/bump.js): two movers in the same place are pushed apart, a shopper in the
// way stops a body, one who runs shoves it, and bodies that are not on the same floor or not in the round are left alone.
// Then the crowd's own habits that go with it (src/levels/crowd.js): each shopper calms down on his
// own, and a queue in a doorway does not go round and round.
import { describe, it, expect, afterAll } from 'vitest';
import { createWorld } from '../../src/sim/world.js';
import { mulberry32 } from '../../src/sim/rng.js';
import { useSite, buildColliders, groundAt, siteNav, siteZones } from '../../src/game/field.js';
import { createCrowd, CROWD_DEFAULTS as C } from '../../src/levels/crowd.js';
import { bump, BUMP_DEFAULTS as B } from '../../src/levels/bump.js';

const body = ( id, x, z, o = {} ) => ( { id, on: true, ...o, state: { pos: { x, y: o.y ?? 0, z }, vel: { x: o.vx ?? 0, y: 0, z: 0 }, mode: o.mode ?? 'ground' } } );
const gapOf = ( a, b ) => Math.hypot( a.state.pos.x - b.state.pos.x, a.state.pos.z - b.state.pos.z );

describe( 'bodies bump', () => {

	it( 'pushes two bodies that overlap apart, half each, a little a frame, until they stand a body apart', () => {

		const a = body( 'a', 0, 0 ), b = body( 'b', 0.2, 0 );
		bump( [ a, b ] );
		expect( gapOf( a, b ) ).toBeGreaterThan( 0.2 );
		expect( gapOf( a, b ) ).toBeLessThanOrEqual( 0.2 + 2 * B.most + 1e-9 );
		expect( a.state.pos.x ).toBeCloseTo( - ( b.state.pos.x - 0.2 ), 9 ); // half each
		for ( let i = 0; i < 30; i ++ ) bump( [ a, b ] );
		expect( gapOf( a, b ) ).toBeCloseTo( B.gap, 3 );
		// Two put on the very same spot come apart too.
		const c = body( 'c', 3, 3 ), d = body( 'd', 3, 3 );
		for ( let i = 0; i < 30; i ++ ) bump( [ c, d ] );
		expect( gapOf( c, d ) ).toBeCloseTo( B.gap, 3 );

	} );

	it( 'leaves alone bodies apart, on another floor, on a ladder, or out of the round', () => {

		const still = ( list ) => { const was = JSON.stringify( list.map( ( m ) => m.state.pos ) ); bump( list ); return JSON.stringify( list.map( ( m ) => m.state.pos ) ) === was; };
		expect( still( [ body( 'a', 0, 0 ), body( 'b', 0.7, 0 ) ] ) ).toBe( true );
		expect( still( [ body( 'a', 0, 0 ), body( 'b', 0.1, 0, { y: 2.2 } ) ] ) ).toBe( true ); // in the duct above
		expect( still( [ body( 'a', 0, 0 ), body( 'b', 0.1, 0, { mode: 'ladder' } ) ] ) ).toBe( true );
		expect( still( [ body( 'a', 0, 0 ), body( 'b', 0.1, 0, { on: false } ) ] ) ).toBe( true ); // dead, or in the cell

	} );

	it( 'stops a body at a shopper in its way, without moving the shopper, and tells of a hard meeting', () => {

		const a = body( 'a', 0, 0, { vx: 4 } ), shopper = { id: 's', x: 0.3, z: 0, state: 'wander' };
		const met = bump( [ a ], [ shopper ] );
		// Solid: put back out of him at once, and its way into him stops.
		expect( Math.hypot( a.state.pos.x - 0.3, a.state.pos.z ) ).toBeCloseTo( B.withCivilian, 9 );
		expect( a.state.vel.x ).toBeCloseTo( 0, 9 );
		expect( shopper ).toMatchObject( { x: 0.3, z: 0 } );
		expect( met ).toEqual( [ expect.objectContaining( { a: 'a', b: 's' } ) ] );
		expect( met[ 0 ].speed ).toBeCloseTo( 4, 6 );
		// A walk into him is no hard meeting.
		expect( bump( [ body( 'b', 0, 0, { vx: 1.2 } ) ], [ shopper ] ) ).toEqual( [] );
		// Running into him again and again never gets a body through.
		const c = body( 'c', - 1, 0 );
		for ( let i = 0; i < 120; i ++ ) { c.state.pos.x += 5 / 60; bump( [ c ], [ shopper ] ); }
		expect( c.state.pos.x ).toBeLessThan( 0.3 );
		// Two rivals who run into each other meet hard.
		expect( bump( [ body( 'd', 0, 0, { vx: 3 } ), body( 'e', 0.4, 0, { vx: - 3 } ) ] )[ 0 ] ).toMatchObject( { a: 'd', b: 'e', speed: 6 } );

	} );

	it( 'is shoved off by a shopper who runs into it, once a moment, not by one who walks', () => {

		const a = body( 'a', 0, 0 ), runner = { id: 'r', x: 0.4, z: 0, vx: - 4, vz: 0, state: 'flee' };
		const met = bump( [ a ], [ runner ], B, 10 );
		expect( a.state.vel.x ).toBeCloseTo( - B.shove, 9 );
		expect( met[ 0 ] ).toMatchObject( { a: 'r', b: 'a', shove: true } );
		// The same two a moment later: no second shove yet.
		a.state.vel.x = 0; a.state.pos.x = 0;
		bump( [ a ], [ runner ], B, 10 + B.shoveEvery / 2 );
		expect( a.state.vel.x ).toBeCloseTo( 0, 9 );
		a.state.pos.x = 0;
		bump( [ a ], [ runner ], B, 10 + B.shoveEvery + 0.01 );
		expect( a.state.vel.x ).toBeLessThan( 0 );
		// One who walks into it, or runs away from it, shoves nobody.
		const b = body( 'b', 0, 0 );
		bump( [ b ], [ { id: 'w', x: 0.4, z: 0, vx: - 1.2, vz: 0 } ], B, 10 );
		bump( [ b ], [ { id: 'o', x: 0.4, z: 0, vx: 4, vz: 0 } ], B, 10 );
		expect( b.state.vel.x ).toBeCloseTo( 0, 9 );

	} );

} );

describe( 'the crowd, each on his own', () => {

	afterAll( () => useSite( 'field' ) );
	useSite( 'supermarket' );
	const colliders = buildColliders( 'supermarket' ), world = createWorld( { groundAt, colliders } ), nav = siteNav( world ), zone = siteZones().crowd;
	const make = ( seed = 91 ) => createCrowd( { graph: nav.graph, colliders, count: zone.count, rng: mulberry32( seed ), standable: nav.standable, walkable: nav.walkable, floor: ( x, z ) => world.groundAt( x, z ).y, prefix: 'shopper' } );
	const run = ( crowd, seconds, each = null ) => { for ( let t = 0; t < seconds; t += 1 / 30 ) { each?.( t ); crowd.update( 1 / 30, [] ); } };

	it( 'calms down while a fight goes on at the other end of the shop', () => {

		const crowd = make(), far = { x: - 22, y: 1, z: - 36 }; // the yard's corner, north west
		crowd.hear( 'shot', { x: - 8, y: 1, z: 12 } ); // one shot by the tills, south west
		run( crowd, 3 );
		const scared = crowd.agents.filter( ( a ) => a.state !== 'wander' );
		expect( scared.length ).toBeGreaterThan( 5 );
		// Then shots every second in the yard, out of their earshot, for 40 s.
		run( crowd, C.calmAfter + 20, ( t ) => { if ( Math.round( t * 30 ) % 30 === 0 ) crowd.hear( 'shot', far ); } );
		const near = scared.filter( ( a ) => Math.hypot( a.x - far.x, a.z - far.z ) > C.hearShot + 4 );
		expect( near.length ).toBeGreaterThan( 3 );
		for ( const a of near ) expect( a.state, a.id ).toBe( 'wander' );
		expect( near.filter( ( a ) => a.state === 'wander' ).length ).toBeGreaterThan( near.length / 2 );

	} );

	it( 'stays afraid while the noise is in his own earshot', () => {

		const crowd = make(), at = { x: 0, y: 1, z: 0 };
		run( crowd, C.calmAfter + 10, ( t ) => { if ( Math.round( t * 30 ) % 30 === 0 ) crowd.hear( 'shot', at ); } );
		const close = crowd.agents.filter( ( a ) => Math.hypot( a.x, a.z ) < C.hearShot - 2 );
		expect( close.every( ( a ) => a.state !== 'wander' ) ).toBe( true );
		// Quiet at last: twenty seconds later every one walks again.
		run( crowd, C.calmAfter + 2 );
		expect( crowd.agents.every( ( a ) => a.state === 'wander' ) ).toBe( true );

	} );

	it( 'hides nobody in a doorway, and those who hide at one place stand still there', () => {

		const crowd = make(), byId = new Map( nav.graph.nodes.map( ( n ) => [ n.id, n ] ) );
		// No hiding place is a door of the nav, or a node with a block close on both sides.
		expect( crowd.hides.length ).toBeGreaterThan( 20 );
		expect( crowd.hides.some( ( n ) => n.portal ) ).toBe( false );
		// A shot in the middle of the shop, then one every 2 s: the ones who hide are at their places after 12 s.
		const at = { x: 0, y: 1, z: 0 };
		run( crowd, 12, ( t ) => { if ( Math.round( t * 30 ) % 60 === 0 ) crowd.hear( 'shot', at ); } );
		// Those who hear the shots that go on (within hearShot): one hidden farther off calms down 20 s after his own fright and may walk again.
		const hidden = crowd.agents.filter( ( a ) => a.state === 'hide' && a.to === a.node && Math.hypot( a.x - at.x, a.z - at.z ) < C.hearShot );
		expect( hidden.length ).toBeGreaterThanOrEqual( 3 );
		// From then on each of them stays within a step of where he is: before, five at the entrance walked
		// 10 to 13 m in 15 s inside a square metre, round each other.
		const from = hidden.map( ( a ) => ( { x: a.x, z: a.z } ) ), path = hidden.map( () => 0 ), last = hidden.map( ( a ) => ( { x: a.x, z: a.z } ) );
		run( crowd, 15, ( t ) => { if ( Math.round( t * 30 ) % 60 === 0 ) crowd.hear( 'shot', at ); hidden.forEach( ( a, i ) => { path[ i ] += Math.hypot( a.x - last[ i ].x, a.z - last[ i ].z ); last[ i ] = { x: a.x, z: a.z }; } ); } );
		hidden.forEach( ( a, i ) => { if ( a.state !== 'hide' ) return; expect( path[ i ], `${ a.id } walked` ).toBeLessThan( 2.5 ); expect( Math.hypot( a.x - from[ i ].x, a.z - from[ i ].z ), `${ a.id } moved` ).toBeLessThan( 1.2 ); expect( Math.hypot( a.x - byId.get( a.node ).x, a.z - byId.get( a.node ).z ) ).toBeLessThanOrEqual( 1.2 ); } );

	} );



} );
