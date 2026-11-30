// The bodycam view over a vault: down to the planted hand, back up to land.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { createBodycam } from '../../src/game/bodycam.js';

function rig() {

	const camera = new THREE.PerspectiveCamera( 72, 4 / 3, 0.03, 500 );
	const bus = { on: () => () => {} };
	const cam = createBodycam( { camera, bus, playerId: 'you', world: { colliders: [] }, settings: { intensity: 0 } } );
	return { camera, cam };

}

// A speed vault over a wall 0.9 m high, 0.6 m ahead, the hand planted on its top.
function vaultState( t ) {

	return {
		pos: { x: 0, y: 0, z: 0 }, eyeHeight: 1.68, lean: 0, speed: 4, posture: 'stand', exertion: 0, stride: 0, accel: { x: 0, z: 0 },
		mode: 'vault', vault: { active: true, kind: 'vault', t, handPoint: { x: 0, y: 0.9, z: - 0.6 } },
	};

}

const pitchOf = ( camera ) => new THREE.Euler().setFromQuaternion( camera.quaternion, 'YXZ' ).x;

describe( 'bodycam over a vault', () => {

	it( 'looks down at the planted hand, then back to the aim for the landing', () => {

		const { camera, cam } = rig();
		cam.update( 1 / 60, vaultState( 0.3 ), 0, 0, null );
		// The hand is 0.78 m under the eye and 0.6 m ahead: about 52 degrees down.
		expect( pitchOf( camera ) ).toBeCloseTo( Math.atan2( - 0.78, 0.6 ), 1 );
		cam.update( 1 / 60, vaultState( 0.9 ), 0, 0, null );
		expect( Math.abs( pitchOf( camera ) ) ).toBeLessThan( 0.01 );

	} );

	it( 'leaves the view alone off a vault and over a climb', () => {

		const { camera, cam } = rig();
		cam.update( 1 / 60, { ...vaultState( 0.3 ), mode: 'ground' }, 0, - 0.2, null );
		expect( pitchOf( camera ) ).toBeCloseTo( - 0.2, 3 );
		const climb = vaultState( 0.3 );
		climb.vault.kind = 'climb';
		cam.update( 1 / 60, climb, 0, - 0.2, null );
		expect( pitchOf( camera ) ).toBeCloseTo( - 0.2, 3 );

	} );

} );
