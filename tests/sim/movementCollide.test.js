// Capsule against boxes, rotated boxes and cylinders, and soft contact.
import { describe, it, expect } from 'vitest';
import { footprint, overlapsBand } from '../../src/sim/moveCollide.js';
import { setup, run, input, SPRINT, JOG } from './movementWorld.js';

function deepest( mover, world ) {

	let worst = Infinity;
	const s = mover.state, p = mover.params;
	for ( const c of world.colliders ) {

		if ( ! overlapsBand( c, s.pos.y, p.height[ s.posture ], p ) ) continue;
		worst = Math.min( worst, footprint( c, s.pos.x, s.pos.z ).dist - p.radius );

	}

	return worst;

}

function neverInside( colliders, script, seconds = 4 ) {

	const { mover, world } = setup( { colliders } );
	let worst = Infinity;
	run( mover, seconds, script, 1 / 30, () => {

		worst = Math.min( worst, deepest( mover, world ) );
		return false;

	} );
	return { worst, mover };

}

const wall = { id: 'w', type: 'box', center: { x: 0, y: 1, z: - 8 }, half: { x: 3, y: 1, z: 0.05 }, yaw: 0, surface: 'plywood' };
const rotated = { id: 'r', type: 'box', center: { x: 0.3, y: 1, z: - 8 }, half: { x: 1.5, y: 1, z: 0.1 }, yaw: 0.7, surface: 'plywood' };
const pole = { id: 'p', type: 'cyl', center: { x: 0.15, y: 0, z: - 8 }, radius: 0.12, height: 3, surface: 'plywood' };

describe( 'collision', () => {

	it( 'never ends inside a thin box at sprint speed with dt 1/30', () => {

		const { worst, mover } = neverInside( [ wall ], SPRINT );
		expect( worst ).toBeGreaterThan( - 1e-4 );
		expect( mover.state.pos.z ).toBeGreaterThan( - 8 );

	} );

	it( 'slides along a rotated box and never enters it', () => {

		const { worst, mover } = neverInside( [ rotated ], SPRINT );
		expect( worst ).toBeGreaterThan( - 1e-4 );
		// Slid along the face: moved sideways, kept some speed.
		expect( Math.abs( mover.state.pos.x ) ).toBeGreaterThan( 1 );

	} );

	it( 'never enters a cylinder, even weaving at sprint speed', () => {

		const weave = ( i ) => input( { moveZ: 1, sprint: true, yaw: Math.sin( i * 0.3 ) * 0.6 } );
		expect( neverInside( [ pole ], SPRINT ).worst ).toBeGreaterThan( - 1e-4 );
		expect( neverInside( [ pole, rotated ], weave, 6 ).worst ).toBeGreaterThan( - 1e-4 );

	} );

	it( 'ignores a collider that is fully below the feet band', () => {

		const curb = { id: 'k', type: 'box', center: { x: 0, y: 0.01, z: - 3 }, half: { x: 2, y: 0.01, z: 0.2 }, yaw: 0, surface: 'concrete' };
		const { mover } = setup( { colliders: [ curb ] } );
		run( mover, 3, JOG );
		expect( mover.state.pos.z ).toBeLessThan( - 5 );

	} );

} );

describe( 'contact', () => {

	const bunker = { id: 'soft', type: 'box', center: { x: 0, y: 0.8, z: - 3 }, half: { x: 1, y: 0.8, z: 0.5 }, yaw: 0, surface: 'vinyl', soft: true };
	const face = - 2.5;

	it( 'soft collider sinks a little and gives pressure while pushing, 0 after stepping back', () => {

		const { mover, rec } = setup( { colliders: [ bunker ] } );
		run( mover, 2, JOG );
		const s = mover.state, p = mover.params;
		expect( s.contact.colliderId ).toBe( 'soft' );
		expect( s.contact.pressure ).toBeGreaterThan( 0.5 );
		expect( s.contact.normal.z ).toBeCloseTo( 1, 6 );
		// The standing body ends at its arms, a reach ahead of the axis.
		const body = p.radius + p.reach.stand[ 0 ], gap = s.pos.z - face;
		expect( gap ).toBeLessThan( body - 0.03 );
		expect( gap ).toBeGreaterThanOrEqual( body - p.softSink - 1e-6 );

		const events = rec.of( 'playerContact' );
		expect( events.length ).toBeGreaterThan( 10 );
		expect( events.length ).toBeLessThanOrEqual( 2 * 20 + 2 );
		expect( events[ 0 ] ).toMatchObject( { playerId: 'p1', colliderId: 'soft' } );

		run( mover, 1, input( { moveZ: - 1 } ) );
		expect( s.contact.pressure ).toBe( 0 );
		expect( s.pos.z - face ).toBeGreaterThan( body );

	} );

	it( 'rigid collider gives pressure without sinking', () => {

		const hard = { ...bunker, id: 'hard', soft: false };
		const { mover } = setup( { colliders: [ hard ] } );
		run( mover, 2, JOG );
		expect( mover.state.contact.pressure ).toBeGreaterThan( 0.5 );
		expect( mover.state.pos.z - face ).toBeCloseTo( mover.params.radius + mover.params.reach.stand[ 0 ], 5 );

	} );

	it( 'throttles playerContact to about 20 per second', () => {

		const { mover, rec } = setup( { colliders: [ bunker ] } );
		run( mover, 1, JOG );
		const before = rec.of( 'playerContact' ).length;
		run( mover, 2, JOG, 1 / 240 );
		const n = rec.of( 'playerContact' ).length - before;
		expect( n ).toBeGreaterThanOrEqual( 36 );
		expect( n ).toBeLessThanOrEqual( 42 );

	} );

} );

// The footprint follows the posture: a crouch puts the knees ahead of the
// axis, a prone body is long. A thin panel must stay in front of all of it.
describe( 'footprint by posture', () => {

	// A panel 4 cm thick, its near face at z = -1.98.
	const panel = { id: 'w', type: 'box', center: { x: 0, y: 1, z: - 2 }, half: { x: 3, y: 1, z: 0.02 }, yaw: 0, surface: 'plywood' };
	const walkIn = ( o, seconds = 4 ) => {

		const { mover, rec } = setup( { colliders: [ panel ] } );
		run( mover, seconds, input( { moveZ: 1, ...o } ) );
		return { gap: mover.state.pos.z + 1.98, mover, rec };

	};

	it( 'standing, it stops an arm back, and a radius back when it backs in', () => {

		expect( walkIn( {} ).gap ).toBeCloseTo( 0.46, 3 );
		const { mover } = setup( { colliders: [ panel ] }, { x: 0, z: - 3 } );
		run( mover, 4, input( { moveZ: - 1 } ) );
		expect( - 2.02 - mover.state.pos.z ).toBeCloseTo( 0.3, 3 );

	} );

	it( 'leaning, the side of the lean stops a hand further from a wall', () => {

		// A wall on the right, its face at x = 1. The body faces -z and strafes into it.
		const wall = { id: 's', type: 'box', center: { x: 1.02, y: 1, z: 0 }, half: { x: 0.02, y: 1, z: 3 }, yaw: 0, surface: 'plywood' };
		const strafe = ( lean ) => { const { mover } = setup( { colliders: [ wall ] } ); run( mover, 4, input( { moveX: 1, lean } ) ); return 1 - mover.state.pos.x; };
		expect( strafe( 0 ) ).toBeCloseTo( 0.3, 3 );
		expect( strafe( 1 ) ).toBeCloseTo( 0.4, 2 );
		expect( strafe( - 1 ) ).toBeCloseTo( 0.3, 3 );

	} );

	it( 'crouched, it stops a knee further back, and the contact is still felt', () => {

		const { gap, mover } = walkIn( { crouch: true } );
		expect( gap ).toBeCloseTo( 0.48, 2 );
		expect( mover.state.contact.colliderId ).toBe( 'w' );
		expect( mover.state.contact.pressure ).toBeGreaterThan( 0.2 );
		expect( mover.state.contact.point.z ).toBeCloseTo( - 1.98, 6 );

	} );

	it( 'prone, it stops a head and the elbows back', () => {

		expect( walkIn( { prone: true }, 8 ).gap ).toBeCloseTo( 0.72, 2 );

	} );

	it( 'crouching next to the panel eases the body back instead of snapping it', () => {

		const { mover } = setup( { colliders: [ panel ] }, { x: 0, z: - 1.68 } );
		mover.step( 1 / 60, input( { crouch: true } ) );
		expect( mover.state.pos.z + 1.98 ).toBeLessThan( 0.33 );
		run( mover, 1.5, input( { crouch: true } ) );
		expect( mover.state.pos.z + 1.98 ).toBeCloseTo( 0.48, 2 );

	} );

	it( 'follows the hips, not the view, when the input gives them', () => {

		// Hips square to the panel, view turned a quarter to the left: the knees still lead.
		expect( walkIn( { crouch: true, moveZ: 0, moveX: 1, yaw: Math.PI / 2, bodyYaw: 0 } ).gap ).toBeCloseTo( 0.48, 2 );
		// Hips turned along the panel: the body is side on and gets as close as when standing.
		expect( walkIn( { crouch: true, moveZ: 0, moveX: 1, yaw: Math.PI / 2 } ).gap ).toBeCloseTo( 0.3, 2 );

	} );

	it( 'a prone body turning beside the panel is pushed clear of it', () => {

		// Lying along the panel, 0.4 m from it, then the hips turn to face it.
		const { mover } = setup( { colliders: [ panel ] }, { x: 0, z: - 1.58 } );
		run( mover, 1.5, input( { prone: true, yaw: Math.PI / 2 } ) );
		expect( mover.state.pos.z + 1.98 ).toBeCloseTo( 0.4, 2 );
		run( mover, 2, input( { prone: true, yaw: 0 } ) );
		expect( mover.state.pos.z + 1.98 ).toBeGreaterThan( 0.71 );

	} );

} );
