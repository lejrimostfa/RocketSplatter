// The crawl routes of the village with a child's body: the pipe under the
// road and the culvert in the ditch. A prone body stays inside them whatever
// way it pushes, a crouched one cannot get in, and the HUD says to lie down
// in front of them (vaultHint.js crawlAhead).
import { describe, it, expect } from 'vitest';
import { buildVillageColliders, groundHeight, groundSurface, PIPE, PIPE_MOUTH, DITCH, CRAWL_ROOM } from '../../src/game/village.js';
import { moverParams, CHILD } from '../../src/game/players.js';
import { createWorld } from '../../src/sim/world.js';
import { createMover } from '../../src/sim/movement.js';
import { createBus } from '../../src/core/bus.js';
import { crawlAhead } from '../../src/game/vaultHint.js';

const world = createWorld( { groundAt: ( x, z ) => ( { y: groundHeight( x, z ), normal: { x: 0, y: 1, z: 0 }, surface: groundSurface( x, z ) } ), colliders: buildVillageColliders() } );
// The child's full params, as the mover merges them.
const params = createMover( { id: 'p', bus: createBus(), world, params: moverParams( CHILD ) } ).params;
const input = ( o = {} ) => ( { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false, ...o } );

function mover( x, z, yaw, posture ) {

	const m = createMover( { id: 'kid', bus: createBus(), world, params: moverParams( CHILD ), start: { pos: { x, y: groundHeight( x, z ), z }, yaw } } );
	for ( let i = 0; i < 90; i ++ ) m.step( 1 / 60, input( { yaw, [ posture ]: true } ) );
	return m;

}

const drive = ( m, seconds, o ) => { for ( let i = 0; i < seconds * 60; i ++ ) m.step( 1 / 60, input( o ) ); return m.state; };

describe( 'crawling in the village', () => {

	it( 'keeps a prone child inside the pipe when it pushes sideways', () => {

		for ( const moveX of [ 1, - 1 ] ) {

			// Facing east along the pipe: moveX pushes into its walls.
			const m = mover( - 1, PIPE.z, - Math.PI / 2, 'prone' );
			expect( m.state.pos.y ).toBeCloseTo( - PIPE.depth, 2 );
			const s = drive( m, 3, { yaw: - Math.PI / 2, prone: true, moveX } );
			expect( s.pos.y ).toBeLessThan( - PIPE.depth + 0.05 );
			expect( Math.abs( s.pos.z - PIPE.z ) + params.radius ).toBeLessThan( PIPE.half + 0.01 );

		}

	} );

	it( 'lets a prone child crawl the whole pipe, from the ditch to the pit', () => {

		const m = mover( - 1, PIPE.z, - Math.PI / 2, 'prone' );
		const east = drive( m, 8, { yaw: - Math.PI / 2, prone: true, moveZ: 1 } );
		expect( east.pos.x ).toBeGreaterThan( PIPE.pit.x - PIPE.pit.half );
		const west = drive( m, 16, { yaw: Math.PI / 2, prone: true, moveZ: 1 } );
		expect( west.pos.x ).toBeLessThan( DITCH.x + DITCH.floor );

	} );

	it( 'lets a prone child crawl in flat from the floor of the ditch and out into the pit', () => {

		// The pipe's floor is level with the ditch and the pit: no step at either end.
		for ( const x of [ DITCH.x, PIPE_MOUTH, 0, PIPE.to, PIPE.pit.x ] ) expect( groundHeight( x, PIPE.z ) ).toBeCloseTo( - DITCH.depth, 1 );
		const m = mover( DITCH.x, PIPE.z, - Math.PI / 2, 'prone' );
		let low = Infinity, high = - Infinity;
		for ( let i = 0; i < 16 * 60 && m.state.pos.x < PIPE.pit.x; i ++ ) {

			m.step( 1 / 60, input( { yaw: - Math.PI / 2, prone: true, moveZ: 1 } ) );
			low = Math.min( low, m.state.pos.y ); high = Math.max( high, m.state.pos.y );

		}

		expect( m.state.pos.x ).toBeGreaterThan( PIPE.pit.x - 0.05 );
		expect( high - low ).toBeLessThan( 0.08 );

	} );

	it( 'keeps a prone child inside the pipe when it swings round to face a wall', () => {

		for ( const yaw of [ 0, Math.PI ] ) {

			const m = mover( - 1, PIPE.z, - Math.PI / 2, 'prone' );
			const s = drive( m, 2, { yaw, prone: true, moveZ: 1 } );
			expect( s.pos.y ).toBeLessThan( - PIPE.depth + 0.05 );
			expect( Math.abs( s.pos.z - PIPE.z ) ).toBeLessThan( PIPE.half );

		}

	} );

	it( 'never puts a prone child through a garden wall when it turns beside it', () => {

		// Lying along the south garden wall, 0.4 m west of it, then the hips swing east and west.
		const wall = world.colliders.find( ( c ) => c.id === 'wallSouth' );
		for ( const yaw of [ - Math.PI / 2, Math.PI / 2, - Math.PI / 4 ] ) {

			const x = wall.center.x - wall.half.x - 0.4;
			const m = mover( x, wall.center.z, 0, 'prone' );
			const s = drive( m, 2, { yaw, prone: true } );
			expect( s.pos.x ).toBeLessThan( wall.center.x - wall.half.x );

		}

	} );

	it( 'keeps a prone child under the culvert when it pushes up a bank', () => {

		for ( const moveX of [ 1, - 1 ] ) {

			const m = mover( DITCH.x, 6.5, 0, 'prone' );
			const s = drive( m, 3, { prone: true, moveX } );
			// Up the bank only until the back meets the slab, never out through its side.
			expect( s.pos.y + params.headroom.prone ).toBeLessThan( - DITCH.depth + CRAWL_ROOM + 0.02 );
			expect( Math.abs( s.pos.x - DITCH.x ) ).toBeLessThan( 1 );

		}

	} );

	it( 'stops a crouched child at the mouth of the culvert', () => {

		const m = mover( DITCH.x, 3.4, Math.PI, 'crouch' );
		const s = drive( m, 3, { yaw: Math.PI, crouch: true, moveZ: 1 } );
		expect( s.posture ).toBe( 'crouch' );
		expect( s.pos.z ).toBeLessThan( 4.5 - params.radius + 0.05 );

	} );

	it( 'tells a standing or crouched child to lie down at the culvert and the pipe, not on the road above', () => {

		const at = ( x, z, yaw, posture ) => crawlAhead( world, { mode: 'ground', posture, yaw, pos: { x, y: groundHeight( x, z ), z } }, params )?.id ?? null;
		expect( at( DITCH.x, 3.6, Math.PI, 'stand' ) ).toBe( 'culvert' );
		expect( at( DITCH.x, 3.6, Math.PI, 'crouch' ) ).toBe( 'culvert' );
		expect( at( DITCH.x, 3.6, Math.PI, 'prone' ) ).toBeNull();
		expect( at( DITCH.x + 0.1, PIPE.z, - Math.PI / 2, 'stand' ) ).toBe( 'pipeRoad' );
		// Walking the road over the pipe, or toward the drive's slab, a crouch passes: no hint.
		expect( at( - 1, PIPE.z + 1.5, 0, 'stand' ) ).toBeNull();
		expect( at( DITCH.x, 1.5, 0, 'stand' ) ).toBeNull();

	} );

} );
