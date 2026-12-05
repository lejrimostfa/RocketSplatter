// A parked car (src/levels/kit.js car) is vaulted over, across or along, though its roof is
// above a walker's vault: the block's vaultTop lets the vault (src/sim/moveVault.js) take it.
import { describe, it, expect } from 'vitest';
import { createWorld } from '../../src/sim/world.js';
import { createMover } from '../../src/sim/movement.js';
import { createBus } from '../../src/core/bus.js';
import { car, blockCollider, BLOCKS } from '../../src/levels/kit.js';

const flat = () => ( { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'concrete' } );
const pieces = car( 'car', 0, 0 ).map( ( o ) => o.kind === 'car' ? blockCollider( o ) : { id: o.id, kind: 'wheel', type: 'box', center: { x: o.x, y: 0.25, z: o.z }, half: { x: o.w / 2, y: 0.25, z: o.d / 2 }, yaw: 0, surface: 'rubber' } );

// A body `from` m off the car's centre, running at it along x (across) or z (along), the vault key held.
function runAt( axis, from ) {

	const world = createWorld( { groundAt: flat, colliders: pieces } );
	const start = axis === 'x' ? { x: - from, y: 0, z: 0 } : { x: 0, y: 0, z: - from };
	const yaw = axis === 'x' ? - Math.PI / 2 : Math.PI; // facing +x, or +z
	const m = createMover( { id: 'me', bus: createBus(), world, start: { pos: start, yaw } } );
	let vaulted = false;
	for ( let i = 0; i < 240; i ++ ) {

		m.step( 1 / 60, { moveX: 0, moveZ: 1, yaw, pitch: 0, sprint: true, crouch: false, prone: false, lean: 0, slide: false, vault: true, jump: false } );
		vaulted ||= m.state.mode === 'vault';

	}

	return { vaulted, pos: m.state.pos };

}

describe( 'a parked car', () => {

	it( 'is a vaultable block whose roof is above the walker\'s vault', () => {

		const body = pieces.find( ( c ) => c.id === 'car' );
		expect( body ).toMatchObject( { vaultable: true, vaultTop: BLOCKS.car.vaultTop } );
		expect( body.center.y + body.half.y ).toBeGreaterThan( 1.25 );
		expect( body.center.y + body.half.y ).toBeLessThanOrEqual( body.vaultTop );

	} );

	it( 'is vaulted across and along, and the body lands on the far side', () => {

		const across = runAt( 'x', 3 ), along = runAt( 'z', 4.5 );
		expect( across.vaulted ).toBe( true );
		expect( across.pos.x ).toBeGreaterThan( 0.9 );
		expect( along.vaulted ).toBe( true );
		expect( along.pos.z ).toBeGreaterThan( 2.1 );

	} );

} );
