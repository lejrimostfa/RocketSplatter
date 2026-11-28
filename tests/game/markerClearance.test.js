import { describe, it, expect } from 'vitest';
import * as THREE from 'three/webgpu';
import { createWorld } from '../../src/sim/world.js';
import { createTuck, barrelHit, CLEARANCE } from '../../src/game/markerClearance.js';

const flat = () => ( { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'grass' } );
const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
// A thin panel across the view at z, covering x from x0 to x1.
const panel = ( z, x0 = - 2, x1 = 2, id = 'p' ) => ( { id, type: 'box', center: { x: ( x0 + x1 ) / 2, y: 1, z }, half: { x: ( x1 - x0 ) / 2, y: 1, z: 0.02 }, yaw: 0, surface: 'plywood' } );
const L = 0.53, STOCK = 0.35;

// The marker of a body at the origin looking down -Z: the stock at the
// shoulder, the grip ahead of it, and the offsets applied as the pose does.
function hold( pull, lower, x = 0.15, y = 1.4 ) {

	const grip = V( x, y, - 0.2 - STOCK + pull ), c = Math.cos( lower ), s = Math.sin( lower );
	return { butt: V( x, y + STOCK * s, grip.z + STOCK * c ), muzzle: V( x, y - L * s, grip.z - L * c ) };

}

function settle( world, x = 0.15, eye = V( 0, 1.55, - 0.1 ) ) {

	const tuck = createTuck( { world, id: 'me', length: L, stock: STOCK } );
	let pull = 0, lower = 0, h, trace = [];
	for ( let i = 0; i < 180; i ++ ) {

		h = hold( pull, lower, x );
		const T = tuck.update( 1 / 60, { pos: { x: 0, y: 0, z: 0 }, aimYaw: 0, aimPitch: 0, eye, butt: h.butt, muzzle: h.muzzle, pull, lower } );
		pull = T.pull; lower = T.lower; trace.push( pull + lower );

	}

	return { pull, lower, muzzle: hold( pull, lower, x ).muzzle, canSight: tuck.out.canSight, trace };

}

describe( 'tuck', () => {

	it( 'leaves the marker alone in the open', () => {

		const r = settle( createWorld( { groundAt: flat } ) );
		expect( r.pull ).toBeCloseTo( 0, 6 );
		expect( r.lower ).toBeCloseTo( 0, 6 );
		expect( r.canSight ).toBe( true );

	} );

	it( 'draws the marker back from a panel just inside its reach', () => {

		// Held out, the muzzle is at z = -1.08. The panel face is at -0.98.
		const r = settle( createWorld( { groundAt: flat, colliders: [ panel( - 1.0 ) ] } ) );
		expect( r.pull ).toBeGreaterThan( 0.1 );
		expect( r.pull ).toBeLessThan( CLEARANCE.pullMax );
		expect( r.lower ).toBeCloseTo( 0, 3 );
		expect( r.muzzle.z ).toBeGreaterThan( - 0.98 + CLEARANCE.radius );

	} );

	it( 'draws back fully, then lowers, when the panel is close, and settles', () => {

		const r = settle( createWorld( { groundAt: flat, colliders: [ panel( - 0.6 ) ] } ) );
		expect( r.pull ).toBeCloseTo( CLEARANCE.pullMax, 3 );
		expect( r.lower ).toBeGreaterThan( 0.5 );
		expect( r.muzzle.z ).toBeGreaterThan( - 0.58 );
		expect( r.canSight ).toBe( false );
		// No hunting: the last second does not move.
		const tail = r.trace.slice( - 60 );
		expect( Math.max( ...tail ) - Math.min( ...tail ) ).toBeLessThan( 1e-3 );

	} );

	it( 'frees a marker that is past the edge of the panel while the body is behind it', () => {

		// The panel ends at x = 0.05. The marker is at x = 0.15, the body at 0.
		const r = settle( createWorld( { groundAt: flat, colliders: [ panel( - 0.6, - 2, 0.05 ) ] } ), 0.15, V( 0.15, 1.55, - 0.1 ) );
		expect( r.pull ).toBeCloseTo( 0, 6 );
		expect( r.canSight ).toBe( true );
		// The same marker 10 cm further in is caught.
		expect( settle( createWorld( { groundAt: flat, colliders: [ panel( - 0.6, - 2, 0.05 ) ] } ), 0.04 ).pull ).toBeGreaterThan( 0.3 );

	} );

	it( 'lets the marker through a slit it is lined up with', () => {

		const slit = createWorld( { groundAt: flat, colliders: [ panel( - 0.6, - 2, 0.09, 'l' ), panel( - 0.6, 0.21, 2, 'r' ) ] } );
		expect( settle( slit, 0.15, V( 0.15, 1.55, - 0.1 ) ).pull ).toBeCloseTo( 0, 6 );
		expect( settle( slit, 0.3 ).pull ).toBeGreaterThan( 0.3 );

	} );

} );

describe( 'barrelHit', () => {

	const world = createWorld( { groundAt: flat, colliders: [ panel( - 0.6, - 2, 0.05 ) ] } );
	const axis = V( 0, 1.4, 0 );

	it( 'is null when the marker stops short of the panel', () => {

		expect( barrelHit( world, 'me', axis, V( 0, 1.4, - 0.1 ), V( 0, 1.4, - 0.5 ) ) ).toBe( null );

	} );

	it( 'finds the panel a barrel has gone through, on the shooter\'s side', () => {

		const h = barrelHit( world, 'me', axis, V( 0, 1.4, - 0.1 ), V( 0, 1.4, - 0.9 ) );
		expect( h.colliderId ).toBe( 'p' );
		expect( h.point.z ).toBeCloseTo( - 0.58, 6 );
		expect( h.normal.z ).toBeCloseTo( 1, 6 );
		expect( h.dir.z ).toBeCloseTo( - 1, 6 );

	} );

	it( 'finds it when the whole marker is on the far side', () => {

		expect( barrelHit( world, 'me', axis, V( 0, 1.4, - 0.7 ), V( 0, 1.4, - 1.4 ) )?.colliderId ).toBe( 'p' );

	} );

	it( 'is null for a marker held past the edge of the panel', () => {

		expect( barrelHit( world, 'me', axis, V( 0.2, 1.4, - 0.1 ), V( 0.2, 1.4, - 0.9 ) ) ).toBe( null );

	} );

	it( 'does not count another player as cover', () => {

		const w = createWorld( { groundAt: flat } );
		w.setPlayerShape( 'other', [ { part: 'torso', a: { x: 0, y: 1, z: - 0.5 }, b: { x: 0, y: 1.6, z: - 0.5 }, r: 0.2, surface: 'fabric' } ] );
		expect( barrelHit( w, 'me', axis, V( 0, 1.4, - 0.1 ), V( 0, 1.4, - 0.9 ) ) ).toBe( null );

	} );

} );
