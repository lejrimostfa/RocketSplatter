import { describe, it, expect } from 'vitest';
import * as THREE from 'three/webgpu';
import { reloadTargets, createReloadAnim } from '../../src/game/reloadAnim.js';
import { RELOAD_PHASES, AMMO_DEFAULTS } from '../../src/game/ammo.js';
import { createHopperModel, createPodModel, podStack, SHELL, HOPPER, POD, BALL } from '../../src/game/hopperModel.js';
import { createMarkerModel } from '../../src/game/markerModel.js';
import { createMannequin } from '../../src/game/mannequin.js';

const state = () => ( { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, speed: 0, mode: 'ground', posture: 'stand', eyeHeight: 1.62, stride: 0, lean: 0, yaw: 0, pitch: 0 } );

describe( 'reload gestures', () => {

	it( 'each phase starts where the one before ended', () => {

		const keys = [ 'reach', 'at', 'tilt', 'lid' ];
		for ( let i = 1; i < RELOAD_PHASES.length; i ++ ) {

			const end = reloadTargets( RELOAD_PHASES[ i - 1 ], 1 ), start = reloadTargets( RELOAD_PHASES[ i ], 0 );
			// The pour tips the pod the rest of the way: the only step, and the hand follows it smoothly.
			for ( const k of keys ) if ( ! ( RELOAD_PHASES[ i ] === 'pour' && k === 'tilt' ) ) expect( start[ k ], `${ RELOAD_PHASES[ i ] } ${ k }` ).toBeCloseTo( end[ k ], 6 );

		}

		expect( reloadTargets( null, 0 ) ).toMatchObject( { reach: 0, lid: 0, pod: false } );
		expect( reloadTargets( 'back', 1 ).reach ).toBeCloseTo( 0, 6 );

	} );

	it( 'plays a full reload: pack, lid, pour, lid, drop, back to the marker', () => {

		const a = createReloadAnim(), dt = 1 / 60, seen = { lidOpenWhilePouring: true, drops: 0, podAtPack: false, maxJump: 0 };
		const times = { fetch: AMMO_DEFAULTS.fetch, open: AMMO_DEFAULTS.open, pour: 140 / AMMO_DEFAULTS.pourRate, close: AMMO_DEFAULTS.close, back: AMMO_DEFAULTS.back };
		let last = { ...a.out };
		for ( const phase of RELOAD_PHASES ) {

			a.setPhase( phase, times[ phase ] );
			for ( let t = 0; t < times[ phase ] - 1e-9; t += dt ) {

				const o = a.update( dt );
				for ( const k of [ 'reach', 'at', 'tilt', 'lid' ] ) seen.maxJump = Math.max( seen.maxJump, Math.abs( o[ k ] - last[ k ] ) );
				if ( phase === 'pour' && t > 0.15 && ( o.lid < 0.95 || o.tilt < 0.9 || ! o.pod ) ) seen.lidOpenWhilePouring = false;
				if ( phase === 'fetch' && o.pod && o.at < 0.1 && o.reach > 0.9 ) seen.podAtPack = true;
				if ( o.drop ) seen.drops ++;
				last = { ...o };

			}

		}

		a.end();
		for ( let i = 0; i < 30; i ++ ) a.update( dt );
		expect( seen.lidOpenWhilePouring ).toBe( true );
		expect( seen.podAtPack ).toBe( true );
		expect( seen.drops ).toBe( 1 );
		expect( seen.maxJump ).toBeLessThan( 0.5 );
		expect( a.out.reach ).toBeLessThan( 0.01 );
		expect( a.out.lid ).toBeLessThan( 0.01 );
		expect( a.out.pod ).toBe( false );

	} );

	it( 'cut short in the pour: the hand comes straight back, the lid shuts, nothing is dropped', () => {

		const a = createReloadAnim(), dt = 1 / 60;
		for ( const [ phase, time ] of [ [ 'fetch', 0.8 ], [ 'open', 0.2 ], [ 'pour', 0.5 ] ] ) { a.setPhase( phase, phase === 'pour' ? 1.5 : time ); for ( let t = 0; t < time; t += dt ) a.update( dt ); }
		expect( a.out.tilt ).toBeGreaterThan( 0.9 );
		a.end();
		let drops = 0;
		for ( let i = 0; i < 40; i ++ ) if ( a.update( dt ).drop ) drops ++;
		expect( drops ).toBe( 0 );
		expect( a.out ).toMatchObject( { pod: false } );
		expect( a.out.reach ).toBeLessThan( 0.01 );
		expect( a.out.lid ).toBeLessThan( 0.01 );

	} );

} );

describe( 'hopper and pod models', () => {

	it( 'gives the simulation an inlet and a neck inside the shell', () => {

		const inside = ( p ) => ( p.x / SHELL.half.x ) ** 2 + ( p.y / SHELL.half.y ) ** 2 + ( p.z / SHELL.half.z ) ** 2;
		expect( inside( SHELL.inlet ) ).toBeLessThan( 0.85 );
		expect( inside( SHELL.neck ) ).toBeCloseTo( 1, 6 );
		// The lid on the left flank, still facing up enough for balls to fall in.
		expect( SHELL.lidNormal.x ).toBeLessThan( - 0.5 );
		expect( SHELL.lidNormal.y ).toBeGreaterThan( 0.2 );
		expect( SHELL.lidNormal.z ).toBeGreaterThan( 0 ); // toward the player
		// 200 balls take under 60 % of the room their centres and radius span.
		const room = 4 / 3 * Math.PI * ( SHELL.half.x + BALL ) * ( SHELL.half.y + BALL ) * ( SHELL.half.z + BALL );
		expect( 200 * 4 / 3 * Math.PI * BALL ** 3 / room ).toBeLessThan( 0.6 );

	} );

	it( 'draws the balls it is given, and no more', () => {

		const h = createHopperModel( { capacity: 200 } );
		expect( h.balls.count ).toBe( 0 );
		const pos = new Float32Array( 600 ).fill( 0.01 ), occ = new Float32Array( 800 ).fill( 0.5 );
		h.writeBalls( pos, occ, 3 );
		expect( h.balls.count ).toBe( 3 );
		expect( Array.from( h.balls.instanceMatrix.array.slice( 28, 32 ) ) ).toEqual( [ pos[ 3 ], pos[ 4 ], pos[ 5 ], 1 ] );
		expect( h.group.position.y ).toBe( HOPPER.y );

	} );

	it( 'stacks 140 balls in the pod without overlap, nearest the mouth first', () => {

		const pts = podStack();
		expect( pts.length ).toBe( POD.balls );
		let min = Infinity;
		for ( let i = 0; i < pts.length; i ++ ) {

			const p = pts[ i ];
			expect( Math.hypot( p[ 0 ], p[ 2 ] ) ).toBeLessThanOrEqual( POD.radius - BALL - 0.0019 );
			expect( Math.abs( p[ 1 ] ) ).toBeLessThanOrEqual( POD.length / 2 - BALL );
			if ( i ) expect( p[ 1 ] ).toBeLessThanOrEqual( pts[ i - 1 ][ 1 ] + 1e-9 );
			for ( let j = 0; j < i; j ++ ) min = Math.min( min, Math.hypot( p[ 0 ] - pts[ j ][ 0 ], p[ 1 ] - pts[ j ][ 1 ], p[ 2 ] - pts[ j ][ 2 ] ) );

		}

		expect( min ).toBeGreaterThan( 2 * BALL * 0.999 );
		const pod = createPodModel();
		pod.setCount( 37 );
		expect( pod.balls.count ).toBe( 37 );
		expect( pod.object.visible ).toBe( false );

	} );

} );

describe( 'the body loads a pod', () => {

	const m = createMannequin( { markerModel: createMarkerModel() } ), marker = { pull: 0, lower: 0, swayX: 0, swayY: 0, recoil: 0, sight: 0.35, load: 1 };
	const pose = ( reload ) => { for ( let i = 0; i < 3; i ++ ) m.pose( state(), 1, { aimYaw: 0, aimPitch: 0, marker, reload, firstPerson: true } ); }; // the player's own body: it does not breathe between two poses
	const world = ( o ) => o.getWorldPosition( new THREE.Vector3() );

	it( 'carries the pod in the left hand', () => {

		expect( m.markerModel.pod.object.parent ).toBe( m.bones.handL );

	} );

	it( 'moves only the left arm', () => {

		pose( null );
		const before = { handR: world( m.bones.handR ), handL: world( m.bones.handL ), muzzle: world( m.markerModel.muzzle ) };
		pose( { reach: 0, at: 0, tilt: 0 } );
		expect( world( m.bones.handL ).distanceTo( before.handL ) ).toBeLessThan( 1e-6 );
		pose( { reach: 1, at: 0, tilt: 0 } );
		expect( world( m.bones.handR ).distanceTo( before.handR ) ).toBeLessThan( 1e-6 );
		expect( world( m.markerModel.muzzle ).distanceTo( before.muzzle ) ).toBeLessThan( 1e-6 );
		// At the pack: behind the body, on the left, at the belt.
		const hand = world( m.bones.handL );
		expect( hand.z ).toBeGreaterThan( 0.05 );
		expect( hand.x ).toBeLessThan( - 0.1 );
		expect( hand.y ).toBeGreaterThan( 0.9 );
		expect( hand.y ).toBeLessThan( 1.3 );

	} );

	it( 'tips the mouth of the pod into the opening of the hopper', () => {

		const mouthOf = () => m.markerModel.pod.object.localToWorld( new THREE.Vector3( 0, POD.length / 2, 0 ) );
		const opening = () => m.markerModel.hopperModel.group.localToWorld( SHELL.lidPoint.clone() );
		const down = () => new THREE.Vector3( 0, 1, 0 ).transformDirection( m.markerModel.pod.object.matrixWorld ).y;
		pose( { reach: 1, at: 1, tilt: 0 } );
		expect( down() ).toBeGreaterThan( 0.3 ); // mouth up: nothing falls out
		expect( mouthOf().distanceTo( opening() ) ).toBeGreaterThan( 0.06 );
		pose( { reach: 1, at: 1, tilt: 1 } );
		expect( mouthOf().distanceTo( opening() ) ).toBeLessThan( 0.045 );
		expect( down() ).toBeLessThan( - 0.3 ); // mouth down: the balls run

	} );

} );
