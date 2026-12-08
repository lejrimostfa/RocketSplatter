// The bodycam view: over a vault, looking down, behind the chest on a fast turn, and the zoom on the sight.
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

describe( 'bodycam at a run', () => {

	// The view over 3 s at a fixed speed, the stride turning as the feet do
	// (a step every 1.8 m at a sprint), with the sprint footfalls on a real bus.
	function sweep( speed, kind ) {

		const camera = new THREE.PerspectiveCamera( 72, 4 / 3, 0.03, 500 );
		const handlers = [], bus = { on: ( t, f ) => { if ( t === 'footstep' ) handlers.push( f ); return () => {}; } };
		const cam = createBodycam( { camera, bus, playerId: 'you', world: { colliders: [] } } );
		const e = new THREE.Euler( 0, 0, 0, 'YXZ' ), roll = [], ys = [];
		let stride = 0;
		for ( let i = 0; i < 180; i ++ ) {

			const before = stride;
			stride = ( stride + speed / 60 / 1.8 * Math.PI ) % ( 2 * Math.PI );
			if ( Math.floor( before / Math.PI ) !== Math.floor( stride / Math.PI ) || stride < before ) handlers.forEach( ( f ) => f( { playerId: 'you', kind, foot: stride < Math.PI ? 'R' : 'L' } ) );
			const state = { pos: { x: 0, y: 0, z: 0 }, eyeHeight: 1.68, lean: 0, speed, posture: 'stand', mode: 'ground', exertion: 0.2, stride, accel: { x: 0, z: 0 } };
			cam.update( 1 / 60, state, 0, 0, null );
			roll.push( e.setFromQuaternion( camera.quaternion, 'YXZ' ).z ); ys.push( camera.position.y );

		}

		const pp = ( v ) => Math.max( ...v ) - Math.min( ...v );
		return { roll: pp( roll ), bob: pp( ys ) };

	}

	it( 'shakes like a camera on a running head at a sprint, and stays calm at a walk', () => {

		const sprint = sweep( 6.5, 'sprint' ), walk = sweep( 2.4, 'walk' );
		// Bodycam footage of a sprint: the horizon rocks a few degrees, the head bobs 5 to 8 cm.
		expect( sprint.roll * 180 / Math.PI ).toBeGreaterThan( 3 );
		expect( sprint.roll * 180 / Math.PI ).toBeLessThan( 9 );
		expect( sprint.bob ).toBeGreaterThan( 0.05 );
		expect( sprint.bob ).toBeLessThan( 0.08 );
		// A walk swings the head too (the user found the view too steady, 2026-12-08), less than a sprint.
		expect( walk.roll * 180 / Math.PI ).toBeLessThan( 3 );
		expect( walk.bob ).toBeLessThan( 0.01 );

	} );

} );

describe( 'bodycam standing still', () => {

	// Yaw over 60 s standing still, in degrees: its standard deviation (long, so the noise averages out).
	function still( settings, posture = 'stand' ) {

		const camera = new THREE.PerspectiveCamera( 72, 4 / 3, 0.03, 500 );
		const cam = createBodycam( { camera, bus: { on: () => () => {} }, playerId: 'you', world: { colliders: [] }, settings } );
		const e = new THREE.Euler( 0, 0, 0, 'YXZ' ), ys = [];
		for ( let i = 0; i < 3600; i ++ ) {

			cam.update( 1 / 60, { pos: { x: 0, y: 0, z: 0 }, eyeHeight: 1.68, lean: 0, speed: 0, posture, mode: 'ground', exertion: 0, stride: 0, accel: { x: 0, z: 0 } }, 0, 0, null );
			ys.push( e.setFromQuaternion( camera.quaternion, 'YXZ' ).y * 180 / Math.PI );

		}

		const m = ys.reduce( ( a, b ) => a + b ) / ys.length;
		return Math.sqrt( ys.reduce( ( a, b ) => a + ( b - m ) ** 2, 0 ) / ys.length );

	}

	it( 'drifts a little as the body keeps its balance, less crouched, and not at all with handheld 0', () => {

		const stand = still( {} ), crouch = still( {}, 'crouch' );
		expect( stand ).toBeGreaterThan( 0.2 );
		expect( stand ).toBeLessThan( 1 );
		expect( crouch ).toBeLessThan( stand );
		expect( still( { handheld: 0 } ) ).toBeLessThan( 0.01 );

	} );

} );

describe( 'bodycam looking down', () => {

	it( 'keeps the lens on the posed eye when the head leans 22 cm ahead, not inside the head', () => {

		// Looking 72 degrees down, the posed eye is 22 cm ahead of the body axis and 8 cm low.
		const camera = new THREE.PerspectiveCamera( 72, 4 / 3, 0.03, 500 );
		const cam = createBodycam( { camera, bus: { on: () => () => {} }, playerId: 'you', world: { colliders: [] } } );
		const state = { pos: { x: 0, y: 0, z: 0 }, eyeHeight: 1.68, lean: 0, speed: 0, posture: 'stand', mode: 'ground', exertion: 0, stride: 0, accel: { x: 0, z: 0 } };
		const eye = new THREE.Vector3( 0, 1.6, - 0.22 );
		for ( let i = 0; i < 60; i ++ ) cam.update( 1 / 60, state, 0, - 1.25, eye );
		expect( camera.position.distanceTo( eye ) ).toBeLessThan( 0.01 );

	} );

} );

describe( 'bodycam behind the chest', () => {

	const still = { pos: { x: 0, y: 0, z: 0 }, eyeHeight: 1.68, lean: 0, speed: 0, posture: 'stand', mode: 'ground', exertion: 0, stride: 0, accel: { x: 0, z: 0 } };
	const yawOf = ( camera ) => new THREE.Euler().setFromQuaternion( camera.quaternion, 'YXZ' ).y;

	it( 'turns after a fast turn of the head, at most torsoMax behind, and comes to the aim', () => {

		const { camera, cam } = rig();
		cam.update( 1 / 60, still, 0, 0, null );
		cam.update( 1 / 60, still, - 1.5, - 0.5, null ); // a flick of 86 degrees right and 29 down
		expect( yawOf( camera ) ).toBeCloseTo( - 1.5 + cam.settings.torsoMax, 6 );
		expect( pitchOf( camera ) ).toBeGreaterThan( - 0.5 );
		for ( let i = 0; i < 60; i ++ ) cam.update( 1 / 60, still, - 1.5, - 0.5, null );
		expect( yawOf( camera ) ).toBeCloseTo( - 1.5, 2 );
		expect( pitchOf( camera ) ).toBeCloseTo( - 0.5, 2 );
		// Without it the view is on the aim at once.
		const b = rig();
		b.cam.settings.torso = 0;
		b.cam.update( 1 / 60, still, 0, 0, null ); b.cam.update( 1 / 60, still, - 1.5, - 0.5, null );
		expect( yawOf( b.camera ) ).toBeCloseTo( - 1.5, 6 );

	} );

	it( 'narrows the field of view by aimZoom on the sight, and keeps it with aimZoom 1', () => {

		const { camera, cam } = rig();
		for ( let i = 0; i < 60; i ++ ) { cam.markerState( 1 / 60, still, 0, 0, true ); cam.update( 1 / 60, still, 0, 0, null ); }
		expect( cam.sight ).toBeGreaterThan( 0.99 );
		expect( camera.fov ).toBeCloseTo( cam.settings.fov / cam.settings.aimZoom, 2 );
		expect( cam.settings.aimZoom ).toBe( 1.5 );
		cam.settings.aimZoom = 1;
		cam.update( 1 / 60, still, 0, 0, null );
		expect( camera.fov ).toBeCloseTo( cam.settings.fov, 6 );

	} );

} );

describe( 'bodycam under a raised block', () => {

	// A truck's box, 1 m off the ground (src/levels/supermarket/site.js), 8 m long along x.
	const truck = { id: 'truck', type: 'box', center: { x: 0, y: 2.2, z: 0 }, half: { x: 4, y: 1.2, z: 1.25 }, yaw: 0, surface: 'plastic', walkable: true };
	function at( x, z, posture, eyeHeight ) {

		const camera = new THREE.PerspectiveCamera( 72, 4 / 3, 0.03, 500 );
		const cam = createBodycam( { camera, bus: { on: () => () => {} }, playerId: 'you', world: { colliders: [ truck ] }, settings: { intensity: 0 } } );
		cam.update( 1 / 60, { pos: { x, y: 0, z }, eyeHeight, lean: 0, speed: 0, posture, mode: 'ground', exertion: 0, stride: 0, accel: { x: 0, z: 0 } }, 0, 0, null );
		return camera.position;

	}

	it( 'stays with a crouched body under it, under its floor, and keeps a standing one off its flank', () => {

		const under = at( 1.5, 0.3, 'crouch', 1.05 );
		expect( under.x ).toBeCloseTo( 1.5, 6 );
		expect( under.z ).toBeCloseTo( 0.3, 6 );
		expect( under.y ).toBeLessThan( 1 );
		const beside = at( 1.5, 1.3, 'stand', 1.68 );
		expect( beside.z ).toBeGreaterThan( 1.25 + 0.15 );
		expect( beside.y ).toBeCloseTo( 1.68, 6 );

	} );

} );
