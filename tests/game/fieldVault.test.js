// Every low cover of the match can be vaulted from both faces, standing
// still, with the vault key: the mover crosses it and the left hand has a
// point on its top. The tall panels and the bunkers stay out of the vault.
import { describe, it, expect } from 'vitest';
import { buildColliders, groundHeight } from '../../src/game/field.js';
import { setup, run, input } from '../sim/movementWorld.js';

const colliders = buildColliders();
const low = colliders.filter( ( c ) => c.vaultable );

describe( 'vaulting the match cover', () => {

	it( 'has six low covers to vault, none over the vault height', () => {

		expect( low.map( ( c ) => c.id ).sort() ).toEqual( [ 'crateA', 'crateB', 'lowWall', 'lowWallB', 'lowWallC', 'lowWallD' ] );
		for ( const c of low ) expect( c.half.y * 2 ).toBeLessThanOrEqual( 1.15 );
		for ( const c of colliders.filter( ( k ) => k.kind === 'panel' || k.kind === 'bunker' ) ) expect( c.vaultable ).toBeFalsy();

	} );

	for ( const c of low ) for ( const side of [ 1, - 1 ] ) it( `crosses ${ c.id } from its ${ side > 0 ? 'front' : 'back' }`, () => {

		// n: the face's outward normal. The mover stands 0.7 m out, facing it.
		const nx = Math.sin( c.yaw ) * side, nz = Math.cos( c.yaw ) * side, out = c.half.z + 0.7;
		const pos = { x: c.center.x + nx * out, z: c.center.z + nz * out };
		const yaw = Math.atan2( nx, nz );
		const t = setup( { colliders, height: groundHeight }, pos );
		t.mover.state.yaw = yaw;
		let hand = null;
		run( t.mover, 3, ( i ) => input( { yaw, vault: i === 5 } ), 1 / 120, ( s ) => {

			if ( s.mode === 'vault' && ! hand ) hand = { ...s.vault.handPoint };
			return t.rec.of( 'vaultEnded' ).length > 0;

		} );
		expect( t.rec.of( 'vaultStarted' ).length ).toBe( 1 );
		const s = t.mover.state, across = ( s.pos.x - c.center.x ) * nx + ( s.pos.z - c.center.z ) * nz;
		expect( across ).toBeLessThan( - c.half.z );
		expect( hand.y ).toBeCloseTo( c.center.y + c.half.y, 2 );

	} );

} );
