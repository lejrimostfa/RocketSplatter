// What says a cover can be vaulted: the HUD hint in reach, and the yellow
// bumpers on exactly the covers the mover vaults.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three/webgpu';
import { groundAt, groundHeight, buildColliders } from '../../src/game/field.js';
import { createWorld } from '../../src/sim/world.js';
import { mergeParams } from '../../src/sim/movementParams.js';
import { vaultAhead, createVaultHint } from '../../src/game/vaultHint.js';
import { trimCover } from '../../src/game/coverTrim.js';
import { createBus } from '../../src/core/bus.js';

const colliders = buildColliders();
const world = createWorld( { groundAt, colliders } );
const byId = new Map( colliders.map( ( c ) => [ c.id, c ] ) );
const p = mergeParams();

// Standing `gap` metres out from a face of c, looking at it.
function facing( c, gap ) {

	const nx = Math.sin( c.yaw ?? 0 ), nz = Math.cos( c.yaw ?? 0 ), out = ( c.half?.z ?? c.radius ) + p.radius + gap;
	const x = c.center.x + nx * out, z = c.center.z + nz * out;
	return { mode: 'ground', posture: 'stand', yaw: Math.atan2( nx, nz ), pos: { x, y: groundHeight( x, z ), z } };

}

describe( 'vault hint', () => {

	it( 'shows in reach of every low cover, and not from 2 m', () => {

		for ( const c of colliders.filter( ( k ) => k.vaultable ) ) {

			expect( vaultAhead( world, byId, facing( c, 0.4 ), p, 'me' )?.id ).toBe( c.id );
			expect( vaultAhead( world, byId, facing( c, 2 ), p, 'me' ) ).toBeNull();

		}

	} );

	it( 'never shows in front of a tall panel or a bunker, or lying down', () => {

		for ( const c of colliders.filter( ( k ) => k.kind === 'panel' || k.kind === 'bunker' ) ) expect( vaultAhead( world, byId, facing( c, 0.3 ), p, 'me' ) ).toBeNull();
		const wall = byId.get( 'lowWall' );
		expect( vaultAhead( world, byId, { ...facing( wall, 0.3 ), posture: 'prone' }, p, 'me' ) ).toBeNull();

	} );

	it( 'tells the bus only when what is ahead changes', () => {

		const bus = createBus(), log = [];
		bus.on( 'vaultHintChanged', ( e ) => log.push( e.colliderId ) );
		const hint = createVaultHint( { bus, world, colliders, playerId: 'me' } );
		const near = facing( byId.get( 'lowWall' ), 0.4 ), far = facing( byId.get( 'lowWall' ), 3 );
		for ( const s of [ far, near, near, near, far, far ] ) hint.update( s, p );
		expect( log ).toEqual( [ 'lowWall', null ] );

	} );

} );

describe( 'cover trims', () => {

	it( 'puts yellow bumpers on the vaultable covers only, battens on crates, a steel frame on panels', () => {

		for ( const c of colliders.filter( ( k ) => k.kind === 'wall' || k.kind === 'panel' ) ) {

			const added = trimCover( new THREE.Mesh(), c );
			expect( added.includes( 'bumper' ) ).toBe( !! c.vaultable );
			expect( added.includes( 'batten' ) ).toBe( c.look === 'crate' );
			expect( added.includes( 'channel' ) ).toBe( c.kind === 'panel' );

		}

	} );

} );
