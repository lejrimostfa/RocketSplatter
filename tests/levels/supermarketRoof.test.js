// The supermarket's roof route (src/levels/supermarket/site.js, kit.js duct vents, levels/skylights.js):
// a ladder from the yard to the roof, a hatch and a shaft down into the air duct, skylight panes that
// break under a ball or a landing body, and vents in the duct's floor that a ball and an eye pass through.
import { describe, it, expect, afterAll, vi } from 'vitest';
import { useSite, buildColliders, groundAt, siteNav } from '../../src/game/field.js';
import { createWorld } from '../../src/sim/world.js';
import { ROOF_WAY } from '../../src/levels/supermarket/site.js';
import { createBus } from '../../src/core/bus.js';
import { createMover } from '../../src/sim/movement.js';
import { createSkylights } from '../../src/levels/skylights.js';
import { mulberry32 } from '../../src/sim/rng.js';

vi.setConfig( { testTimeout: 30000 } );

useSite( 'supermarket' );
const colliders = buildColliders( 'supermarket' );
const world = createWorld( { groundAt, colliders } );
const byId = Object.fromEntries( colliders.map( ( c ) => [ c.id, c ] ) );
const STILL = { moveX: 0, moveZ: 0, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };
const body = ( id, pos, yaw, bus = createBus() ) => {

	const mover = createMover( { id, bus, world, start: { pos, yaw } } );
	const go = ( input, seconds ) => { for ( let t = 0; t < seconds; t += 1 / 60 ) mover.step( 1 / 60, { ...STILL, yaw: mover.state.yaw, ...input } ); };
	return { mover, s: mover.state, go };

};
const BALL = 0.0087;

describe( 'supermarket roof', () => {

	afterAll( () => useSite( 'field' ) );

	it( 'has a ladder from the yard to the roof, and the roof holds a body', () => {

		const L = byId.roofLadder;
		expect( L.ladder ).toBe( true );
		expect( L.center.z + L.half.z ).toBeLessThan( - 22 ); // outside the back wall, in the yard
		const b = body( 'climber', { x: L.center.x, y: 0, z: L.center.z - 1.2 }, Math.PI );
		b.go( { moveZ: 1, yaw: Math.PI, pitch: 0.2 }, 4 );
		expect( b.s.pos.y, 'over the coping' ).toBeGreaterThan( 4.39 );
		b.go( { moveZ: 1, yaw: Math.PI }, 2 );
		expect( b.s.pos.y, 'on the roof' ).toBeCloseTo( ROOF_WAY.top, 2 );
		expect( b.s.pos.z ).toBeGreaterThan( - 21 );

	} );

	it( 'keeps the roof out of the bots\' nav: a march from no height stays on the floor', () => {

		const nav = siteNav( world );
		// The two windows: no way on foot, as before the roof could be walked on.
		expect( nav.walkable( { x: - 17.2, z: 5.1 }, { x: - 14.8, z: 5.1 } ) ).toBe( false );
		expect( nav.walkable( { x: 14.8, z: - 3.4 }, { x: 17.2, z: - 3.4 } ) ).toBe( false );

	} );

	it( 'goes down the hatch: off the roof onto the shaft\'s ladder, down to its grille, and crawls into the duct', () => {

		const h = ROOF_WAY.hatch;
		const b = body( 'hatch', { x: h.x, y: ROOF_WAY.top, z: h.z - 1.4 }, Math.PI );
		b.go( { moveZ: 1, yaw: Math.PI, pitch: - 0.5 }, 0.8 );
		expect( b.s.mode, 'on the ladder' ).toBe( 'ladder' );
		b.go( { moveZ: 1, yaw: Math.PI, pitch: - 0.5 }, 4 );
		expect( b.s.mode ).toBe( 'ground' );
		expect( b.s.pos.y, 'on the shaft\'s grille' ).toBeCloseTo( 2.2, 2 );
		expect( byId[ b.s.support ]?.block ).toBe( 'ductVent' );
		// Crouched there, and up again: the shaft has room for both.
		b.go( { crouch: true }, 0.6 );
		expect( b.s.posture ).toBe( 'crouch' );
		// Lie down and crawl east, over the next vent, and on: the vents hold a body.
		b.go( { prone: true, yaw: - Math.PI / 2 }, 1.2 );
		for ( let k = 0; k < 120 && b.s.pos.x < 4.8; k ++ ) b.go( { prone: true, yaw: - Math.PI / 2, moveZ: 1 }, 0.1 );
		expect( b.s.posture ).toBe( 'prone' );
		expect( b.s.pos.y ).toBeCloseTo( 2.2, 2 );
		expect( b.s.pos.x, 'past the vent at 3.95' ).toBeGreaterThan( 4.6 );
		expect( byId[ b.s.support ]?.block ).toBe( 'ductFloor' );

	} );

	it( 'climbs back up the shaft from the duct onto the roof', () => {

		const h = ROOF_WAY.hatch;
		const b = body( 'up', { x: h.x, y: 2.2, z: h.z + 0.25 }, 0 );
		b.go( { moveZ: 1, yaw: 0, pitch: 0.3 }, 5 );
		expect( b.s.pos.y ).toBeGreaterThan( ROOF_WAY.top - 0.01 );

	} );

	it( 'lets a ball and an eye through a vent, between its bars, and stops a ball on a bar', () => {

		const v = colliders.find( ( c ) => c.block === 'ductVent' && Math.abs( c.center.x - ROOF_WAY.vents[ 0 ] ) < 0.01 );
		expect( v.walkable ).toBe( true );
		const top = v.center.y + v.half.y;
		// Down at 46 degrees along the duct, as a prone body aims: in a gap between two bars, and on a bar.
		const shot = ( z ) => world.segmentCast( { x: v.center.x - 0.25, y: top + 0.25, z }, { x: v.center.x + 0.75, y: top - 0.75, z }, { radius: BALL } );
		const gap = ROOF_WAY.ventPitch / 2;
		expect( shot( v.center.z + gap )?.colliderId ?? 'none' ).not.toBe( v.id );
		expect( shot( v.center.z )?.colliderId ).toBe( v.id );
		// An eye: straight through.
		expect( world.segmentCast( { x: v.center.x, y: top + 0.3, z: v.center.z }, { x: v.center.x, y: top - 0.8, z: v.center.z } ) ).toBeNull();
		// The plain duct floor still stops both.
		const floor = { x: v.center.x - 1.2, z: v.center.z };
		expect( world.segmentCast( { ...floor, y: top + 0.3 }, { ...floor, y: top - 0.5 }, { radius: BALL } )?.colliderId ).toMatch( /^ductf/ );

	} );

	it( 'breaks a pane under a ball: the hole drops a body into the aisle, a new round mends it', () => {

		const bus = createBus(), log = [];
		bus.on( 'glassBroken', ( e ) => log.push( e ) );
		const sky = createSkylights( { scene: { add() {} }, colliders, rng: mulberry32( 3 ) } );
		sky.wire( { bus, world } );
		const pane = sky.panes.find( ( c ) => Math.abs( c.center.z - 9 ) < 1 );
		// An eye sees the sky through it, a ball does not pass.
		const under = { x: pane.center.x, y: 1.6, z: pane.center.z };
		expect( world.segmentCast( under, { ...under, y: 30 } ) ).toBeNull();
		expect( world.segmentCast( under, { ...under, y: 30 }, { radius: BALL } )?.colliderId ).toBe( pane.id );
		// A body stands on it, walked onto from the roof.
		const b = body( 'walker', { x: pane.center.x + 1.3, y: ROOF_WAY.top, z: pane.center.z }, Math.PI / 2, bus );
		b.go( { moveZ: 1, yaw: Math.PI / 2 }, 0.45 );
		b.go( {}, 0.5 );
		expect( b.s.support ).toBe( pane.id );
		expect( sky.isBroken( pane.id ) ).toBe( false );
		// A ball breaks it.
		bus.emit( 'paintballImpact', { colliderId: pane.id, point: { x: pane.center.x, y: 4.38, z: pane.center.z }, velocity: { x: 0, y: 70, z: 0 }, outcome: 'break' } );
		expect( sky.isBroken( pane.id ) ).toBe( true );
		expect( log ).toHaveLength( 1 );
		expect( log[ 0 ].fall ).toBeGreaterThan( 0.8 );
		b.go( {}, 2 );
		expect( b.s.pos.y, 'fell into the aisle' ).toBeLessThan( 0.01 );
		for ( let t = 0; t < 2; t += 1 / 60 ) sky.update( 1 / 60 );
		sky.reset();
		expect( sky.isBroken( pane.id ) ).toBe( false );
		expect( world.segmentCast( under, { ...under, y: 30 }, { radius: BALL } )?.colliderId ).toBe( pane.id );

	} );

	it( 'breaks a pane under a body that jumps onto it', () => {

		const bus = createBus();
		const sky = createSkylights( { scene: { add() {} }, colliders, rng: mulberry32( 4 ) } );
		sky.wire( { bus, world } );
		const pane = sky.panes.find( ( c ) => Math.abs( c.center.z + 15 ) < 1 );
		const b = body( 'jumper', { x: pane.center.x + 1.4, y: ROOF_WAY.top, z: pane.center.z }, Math.PI / 2, bus );
		b.go( { moveZ: 1, yaw: Math.PI / 2 }, 0.3 );
		b.go( { moveZ: 1, yaw: Math.PI / 2, vault: true, jump: true }, 0.1 );
		b.go( { moveZ: 1, yaw: Math.PI / 2 }, 0.6 );
		expect( sky.isBroken( pane.id ) ).toBe( true );
		b.go( {}, 2 );
		expect( b.s.pos.y ).toBeLessThan( 0.01 );
		sky.reset();

	} );

} );
