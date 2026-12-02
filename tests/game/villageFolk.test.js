// The other people of the village street (villageFolk.js) in the real street:
// where they stand, the old man's bench, and a witness's call that brings
// the mayor over.
import { describe, it, expect } from 'vitest';
import { buildVillageColliders, groundHeight, groundSurface, BENCH, OLDMAN_POST, MAYOR, VILLAGE_NAV } from '../../src/game/village.js';
import { createFolkBrains, FOLK } from '../../src/game/villageFolk.js';
import { createWarden } from '../../src/ai/warden.js';
import { createWorld } from '../../src/sim/world.js';

const colliders = buildVillageColliders();
const world = createWorld( { groundAt: ( x, z ) => ( { y: groundHeight( x, z ), normal: { x: 0, y: 1, z: 0 }, surface: groundSurface( x, z ) } ), colliders } );
const child = ( x, z ) => ( { id: 'kid', pos: { x, y: groundHeight( x, z ), z }, vel: { x: 0, y: 0, z: 0 }, eyeHeight: 1.28, posture: 'stand', hidden: null, speed: 0 } );
const byId = ( brains, id ) => brains.find( ( b ) => b.id === id );

describe( 'the village folk', () => {

	it( 'walk their rounds on the street level: never down in the ditch, never in a wall', () => {

		const brains = createFolkBrains( { world } );
		const solid = colliders.filter( ( c ) => ! c.walkable && ! c.passable && ! c.ladder );
		// 80 s at 10 Hz: each round at least once, the postman's (about 70 s) included.
		for ( let i = 0; i < 80 * 10; i ++ ) for ( const b of brains ) {

			const { pos } = b.think( 1 / 10, {} );
			expect( pos.y, b.id ).toBeGreaterThan( - 0.1 );
			for ( const c of solid ) {

				const inside = Math.abs( pos.x - c.center.x ) < c.half.x && Math.abs( pos.z - c.center.z ) < c.half.z && pos.y < c.center.y + c.half.y;
				expect( inside, `${ b.id } in ${ c.id }` ).toBe( false );

			}

		}

	}, 20000 );

	it( 'keeps the dog in the mayor\'s garden, behind his wall', () => {

		const dog = byId( createFolkBrains( { world } ), 'dog' );
		for ( let i = 0; i < 60 * 30; i ++ ) {

			const { pos } = dog.think( 1 / 30, {} );
			expect( pos.x ).toBeGreaterThan( 3.3 );

		}

	} );

	it( 'seats the old man on the bench: a collider under him, at seat height', () => {

		const bench = colliders.find( ( c ) => c.id === 'bench' );
		expect( bench.center.x ).toBeCloseTo( BENCH.x );
		expect( bench.center.y + bench.half.y - groundHeight( BENCH.x, BENCH.z ) ).toBeCloseTo( BENCH.h, 1 );
		expect( FOLK.oldman.route[ 0 ] ).toMatchObject( OLDMAN_POST );
		// His hips sit 0.31 m behind his post (west, he faces east): over the seat.
		expect( Math.abs( OLDMAN_POST.x - 0.31 - BENCH.x ) ).toBeLessThan( BENCH.w / 2 );

	} );

	it( 'has the lady in green phone the mayor from her first stop when the child is on the road', () => {

		const lady = byId( createFolkBrains( { world } ), 'socialite' );
		const kid = child( - 0.6, - 8.5 );
		let call = null;
		// She walks to (2.6, -7.0) in about 5 s, then stands 8 s facing the road.
		for ( let i = 0; i < 14 * 30 && ! call; i ++ ) {

			const o = lady.think( 1 / 30, { child: i > 7 * 30 ? kid : null } );
			call = o.sounds[ 0 ] ?? null;
			if ( call ) expect( o.clip ).toBe( 'Phone' );

		}

		expect( call ).not.toBe( null );
		expect( lady.state.pos.z ).toBeCloseTo( - 7.0, 1 );

	} );

	it( 'brings the mayor over when the neighbour sees the child at his car', () => {

		const brains = createFolkBrains( { world } );
		const mayor = createWarden( { id: 'mayor', world, route: MAYOR.route, params: MAYOR.params, nav: VILLAGE_NAV } );
		const self = { pos: { x: MAYOR.spawn.x, y: 0.12, z: MAYOR.spawn.z }, vel: { x: 0, y: 0, z: 0 }, yaw: MAYOR.spawn.yaw, eyeHeight: 1.68 };
		// The child by the car, on the road side: the mayor at his door does not see it.
		const kid = child( - 1.2, - 4.5 );
		let heard = null;
		for ( let i = 0; i < 12 * 30 && ! heard; i ++ ) {

			const sounds = brains.flatMap( ( b ) => b.think( 1 / 30, { child: kid } ).sounds );
			const o = mayor.think( 1 / 30, self, { t: i / 30, sounds, evidence: [], child: null } );
			heard = o.events.find( ( e ) => e.type === 'heard' && e.kind === 'call' ) ?? null;

		}

		expect( heard ).not.toBe( null );
		expect( Math.hypot( heard.point.x - kid.pos.x, heard.point.z - kid.pos.z ) ).toBeLessThan( 2.5 );
		expect( mayor.state.mode ).toBe( 'suspicious' );

	} );

} );
