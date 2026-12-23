// Ladders: taking hold at the foot and at the top, climbing, the footsteps,
// stepping off at the top, letting go, a ladder with no top, and the
// garage ladder of the village street.
import { describe, it, expect } from 'vitest';
import { setup, run, input, IDLE } from './movementWorld.js';
import { boxAt } from './layersWorld.js';
import { ladderAt } from './abilitiesWorld.js';
import { buildVillageColliders, groundHeight, groundSurface } from '../../src/game/village.js';

const dt = 1 / 120;
const UP = input( { moveZ: 1 } );
const BACK = input( { moveZ: - 1 } );
// A garage 2.3 m high, its face at z = 0, a ladder 2.6 m high in front of it.
const garage = boxAt( 'garage', { z: - 2.5, hz: 2.5, height: 2.3, hx: 2, surface: 'concrete' } );
const ladder = ladderAt( 'lad', { x: 0.5, z: 0.05 } );
const street = () => setup( { colliders: [ garage, ladder ] }, { x: 0.5, z: 3 } );
const events = ( t ) => t.rec.log.filter( ( e ) => e.type.startsWith( 'ladder' ) ).map( ( e ) => [ e.type, e.colliderId, e.top ] );

describe( 'taking hold at the foot', () => {

	it( 'walks into the ladder, takes hold, climbs at ladderSpeed on its line, steps onto the roof', () => {

		const t = street(), s = t.mover.state, p = t.mover.params;
		run( t.mover, 3, UP, dt, ( st ) => st.mode === 'ladder' );
		expect( [ s.mode, s.ladder, s.posture, s.grounded ] ).toEqual( [ 'ladder', 'lad', 'stand', false ] );
		expect( events( t ) ).toEqual( [ [ 'ladderGrabbed', 'lad', undefined ] ] );
		run( t.mover, 0.5, UP );
		// The feet on the line in front of the open face, the body facing the ladder.
		expect( s.pos.x ).toBeCloseTo( 0.5, 3 );
		expect( s.pos.z ).toBeCloseTo( 0.05 + 0.04 + p.ladderGap, 3 );
		expect( s.bodyYaw ).toBeCloseTo( 0, 9 );
		const y0 = s.pos.y;
		run( t.mover, 0.5, UP );
		expect( s.pos.y - y0 ).toBeCloseTo( p.ladderSpeed * 0.5, 6 );
		run( t.mover, 3, UP, dt, ( st ) => st.mode === 'ground' );
		expect( [ s.mode, s.support, s.pos.y, s.ladder ] ).toEqual( [ 'ground', 'garage', 2.3, null ] );
		expect( s.pos.z ).toBeLessThan( - p.radius );
		expect( events( t ).at( - 1 ) ).toEqual( [ 'ladderLeft', 'lad', true ] );
		const rungs = t.rec.of( 'footstep' ).filter( ( e ) => e.kind === 'ladder' );
		expect( rungs.length ).toBe( Math.floor( 2.3 / p.ladderStep ) );
		expect( rungs[ 0 ] ).toMatchObject( { surface: 'plywood', point: { x: 0.5, z: 0.05 } } );
		expect( rungs.map( ( e ) => e.foot ) ).toContain( 'L' );

	} );

	it( 'stays put with no input, goes down with backward held, and stands at the foot', () => {

		const t = street(), s = t.mover.state;
		run( t.mover, 3, UP, dt, ( st ) => st.mode === 'ladder' );
		run( t.mover, 1, UP );
		const y = s.pos.y;
		run( t.mover, 1, IDLE );
		expect( s.pos.y ).toBe( y );
		run( t.mover, 3, BACK, dt, ( st ) => st.mode !== 'ladder' );
		expect( [ s.mode, s.pos.y, s.grounded ] ).toEqual( [ 'ground', 0, true ] );
		expect( events( t ).at( - 1 ) ).toEqual( [ 'ladderLeft', 'lad', false ] );
		// Backward held walks away from the wall: no new hold.
		run( t.mover, 1, BACK );
		expect( s.mode ).toBe( 'ground' );
		expect( s.pos.z ).toBeGreaterThan( 0.6 );

	} );

	it( 'needs forward into the ladder from its open side, within its width', () => {

		// Beside it, walking past along X.
		const past = setup( { colliders: [ garage, ladder ] }, { x: - 2, z: 0.4 } );
		past.mover.teleport( { x: - 2, z: 0.4 }, - Math.PI / 2 );
		run( past.mover, 2, input( { moveZ: 1, yaw: - Math.PI / 2 } ) );
		expect( past.mover.state.pos.x ).toBeGreaterThan( 2 );
		expect( events( past ) ).toEqual( [] );
		// Facing the wall a metre to the side of the ladder.
		const aside = setup( { colliders: [ garage, ladder ] }, { x: 1.4, z: 3 } );
		run( aside.mover, 3, UP );
		expect( events( aside ) ).toEqual( [] );
		// Crouched: no hold.
		const low = street();
		run( low.mover, 3, input( { moveZ: 1, crouch: true } ) );
		expect( events( low ) ).toEqual( [] );

	} );

	it( 'never blocks a body and is no floor', () => {

		const free = ladderAt( 'free', { z: - 2 } );
		const t = setup( { colliders: [ free ] }, { x: 3, z: - 2 } );
		t.mover.teleport( { x: 3, z: - 2 }, Math.PI / 2 );
		run( t.mover, 3, input( { moveZ: 1, yaw: Math.PI / 2 } ) );
		expect( t.mover.state.pos.x ).toBeLessThan( - 2 );
		t.mover.teleport( { x: 0, z: - 2 } );
		expect( t.mover.state.pos.y ).toBe( 0 );
		expect( t.rec.of( 'playerContact' ).length ).toBe( 0 );

	} );

} );

describe( 'letting go and the top', () => {

	it( 'the vault key, the jump key or crouch lets go: the body falls and lands', () => {

		for ( const key of [ { vault: true }, { vault: true, jump: true }, { crouch: true } ] ) {

			const t = street(), s = t.mover.state;
			run( t.mover, 3, UP, dt, ( st ) => st.mode === 'ladder' );
			run( t.mover, 1, UP );
			const y = s.pos.y;
			t.mover.step( dt, { ...IDLE, ...key } );
			expect( [ s.mode, s.ladder, s.jumped ] ).toEqual( [ 'air', null, false ] );
			expect( s.vel.z ).toBeGreaterThan( 0 );
			expect( events( t ).at( - 1 ) ).toEqual( [ 'ladderLeft', 'lad', false ] );
			run( t.mover, 2, IDLE, dt, ( st ) => st.mode === 'ground' );
			expect( s.pos.y ).toBe( 0 );
			expect( t.rec.of( 'footstep' ).filter( ( e ) => e.kind === 'land' ).length ).toBe( y > t.mover.params.landMin ? 1 : 0 );

		}

	} );

	it( 'from the roof: walking off the edge over the ladder takes hold, forward then goes down', () => {

		const t = street(), s = t.mover.state;
		t.mover.teleport( { x: 0.5, y: 2.3, z: - 1 }, Math.PI );
		const away = input( { moveZ: 1, yaw: Math.PI } );
		run( t.mover, 2, away, dt, ( st ) => st.mode === 'ladder' );
		expect( [ s.mode, s.ladder, s.pos.y ] ).toEqual( [ 'ladder', 'lad', 2.3 ] );
		run( t.mover, 0.5, away );
		expect( s.pos.y ).toBeCloseTo( 2.3 - 0.5 * t.mover.params.ladderSpeed, 6 );
		run( t.mover, 3, away, dt, ( st ) => st.mode !== 'ladder' );
		expect( [ s.mode, s.pos.y ] ).toEqual( [ 'ground', 0 ] );
		expect( events( t ) ).toEqual( [ [ 'ladderGrabbed', 'lad', undefined ], [ 'ladderLeft', 'lad', false ] ] );

	} );

	it( 'facing the wall, forward goes down when the view is pitched down, up otherwise', () => {

		const t = street(), s = t.mover.state;
		run( t.mover, 3, UP, dt, ( st ) => st.mode === 'ladder' );
		run( t.mover, 1, UP );
		const y = s.pos.y;
		run( t.mover, 0.25, input( { moveZ: 1, pitch: - 0.9 } ) );
		expect( s.pos.y ).toBeCloseTo( y - 0.25 * t.mover.params.ladderSpeed, 6 );
		run( t.mover, 0.25, input( { moveZ: 1, pitch: 0.3 } ) );
		expect( s.pos.y ).toBeCloseTo( y, 6 );

	} );

	it( 'walking off the edge beside the ladder falls', () => {

		const t = street();
		t.mover.teleport( { x: 1.3, y: 2.3, z: - 1 }, Math.PI );
		run( t.mover, 2, input( { moveZ: 1, yaw: Math.PI } ), dt, ( st ) => st.mode === 'air' );
		expect( [ t.mover.state.mode, events( t ) ] ).toEqual( [ 'air', [] ] );

	} );

	it( 'with no walkable top behind it, the climb stops ladderHands below the head', () => {

		const plain = boxAt( 'plain', { z: - 2.5, hz: 2.5, height: 3, hx: 2, walkable: false } );
		const t = setup( { colliders: [ plain, ladder ] }, { x: 0.5, z: 3 } );
		run( t.mover, 8, UP );
		const p = t.mover.params;
		expect( [ t.mover.state.mode, t.mover.state.pos.y ] ).toEqual( [ 'ladder', 2.6 - p.ladderHands ] );
		expect( events( t ) ).toEqual( [ [ 'ladderGrabbed', 'lad', undefined ] ] );

	} );

} );

describe( 'the village street', () => {

	it( 'climbs the garage ladder onto the garage roof', () => {

		const colliders = buildVillageColliders();
		const lad = colliders.find( ( c ) => c.id === 'ladderGarage' ), roof = colliders.find( ( c ) => c.id === 'garage' );
		const t = setup( { colliders, height: groundHeight, surface: groundSurface } );
		t.mover.teleport( { x: lad.center.x, z: lad.center.z + 2 }, 0 );
		run( t.mover, 8, UP, dt, ( st ) => st.support === 'garage' );
		expect( events( t ) ).toEqual( [ [ 'ladderGrabbed', 'ladderGarage', undefined ], [ 'ladderLeft', 'ladderGarage', true ] ] );
		expect( t.mover.state.pos.y ).toBeCloseTo( roof.center.y + roof.half.y, 9 );
		run( t.mover, 0.5, IDLE );
		expect( t.mover.state.support ).toBe( 'garage' );

	} );

} );

describe( 'a ladder into a low duct (ladderTo)', () => {

	// A duct 0.64 m high over a room 2.5 m high; its hole is in front of the ladder, the body lies down past it.
	const floor = boxAt( 'duct', { z: - 2, hz: 1.7, height: 2.7, hx: 0.4 } );
	const roof = { id: 'roof', type: 'box', walkable: true, surface: 'metal', center: { x: 0, y: 3.36, z: 0 }, half: { x: 0.4, y: 0.02, z: 3 } };
	const lad = { ...ladderAt( 'duct_lad', { x: 0, z: - 0.2 } ), ladderTo: { x: 0, y: 2.7, z: - 1, hold: 1.5, posture: 'prone', time: 0.9 } };

	it( 'climbs with the head under the roof, lies down on the far side, and comes back down the same way', () => {

		const t = setup( { colliders: [ floor, roof, lad ] }, { x: 0, z: 1.5 } ), s = t.mover.state;
		t.mover.teleport( { x: 0, y: 0, z: 1.5 }, 0 );
		let eye = 0;
		const seen = ( until ) => ( st ) => { eye = Math.max( eye, st.pos.y + st.eyeHeight ); return until( st ); };
		run( t.mover, 6, UP, dt, seen( ( st ) => st.mode === 'ground' && st.pos.y > 2 ) );
		expect( [ s.mode, s.posture, s.support, s.pos.y, s.pos.z ] ).toEqual( [ 'ground', 'prone', 'duct', 2.7, - 1 ] );
		run( t.mover, 4, input( { moveZ: - 1, prone: true } ), dt, seen( ( st ) => st.mode === 'ladder' ) );
		expect( s.mode ).toBe( 'ladder' );
		run( t.mover, 6, input( { moveZ: - 1 } ), dt, seen( ( st ) => st.mode === 'ground' ) );
		expect( [ s.mode, s.posture, s.pos.y ] ).toEqual( [ 'ground', 'stand', 0 ] );
		expect( eye ).toBeLessThan( 3.34 );

	} );

	it( 'ends where the box of the same id says once a panel at its head opens', () => {

		// Shut: the same ladder ends under the roof. Open: another box of its id leads into the duct.
		const shut = { ...lad, ladderTo: undefined }, world = { colliders: [ floor, roof, shut ] };
		const t = setup( world, { x: 0, z: 1.5 } ), s = t.mover.state, boxes = t.mover.world?.colliders ?? world.colliders;
		t.mover.teleport( { x: 0, y: 0, z: 1.5 }, 0 );
		run( t.mover, 6, UP, dt );
		expect( [ s.mode, s.ladder ] ).toEqual( [ 'ladder', 'duct_lad' ] );
		boxes[ boxes.indexOf( shut ) ] = lad;
		run( t.mover, 6, UP, dt, ( st ) => st.mode === 'ground' );
		expect( [ s.mode, s.posture, s.support, s.pos.z ] ).toEqual( [ 'ground', 'prone', 'duct', - 1 ] );

	} );

} );
