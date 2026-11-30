// The bots' waypoint navigation (ai/waypoints.js) on a small hand-made site,
// and the pieces of the bots it touches: the steering's heights
// (geom.js firstBlocker), cover flags (cover.js) and botVault (botMove.js).
import { describe, it, expect } from 'vitest';
import { createWaypointNav } from '../../src/ai/waypoints.js';
import { firstBlocker } from '../../src/ai/geom.js';
import { coverSpots, chooseCover } from '../../src/ai/cover.js';
import { planMove } from '../../src/ai/botMove.js';
import { BOT_DEFAULTS } from '../../src/ai/botParams.js';
import { createWorld } from '../../src/sim/world.js';

const UP = { x: 0, y: 1, z: 0 };
const box = ( id, x, z, hx, hz, y0, y1, extra = {} ) => ( { id, kind: 'arch', type: 'box', center: { x, y: ( y0 + y1 ) / 2, z }, half: { x: hx, y: ( y1 - y0 ) / 2, z: hz }, yaw: 0, surface: 'stone', cover: false, ...extra } );

// Two rooms side by side, a wall at x = 0 with a door at z from 4 to 6. In the
// east room a pit (ground - 1.5) and a stair of three steps up to a deck.
const ground = ( x, z ) => ( { y: x > 6 && x < 8 && z > - 2 && z < 2 ? - 1.5 : 0, normal: UP, surface: 'stone' } );
const colliders = [
	box( 'wallSouth', 0, - 3, 0.2, 7, 0, 4 ), box( 'wallNorth', 0, 8, 0.2, 2, 0, 4 ),
	box( 'step1', 10, 5, 1, 0.5, 0, 0.25, { walkable: true } ), box( 'step2', 10, 6, 1, 0.5, 0, 0.5, { walkable: true } ), box( 'step3', 10, 7, 1, 0.5, 0, 0.75, { walkable: true } ),
	box( 'deck', 10, 9, 1, 1.5, 0.5, 0.75, { walkable: true } ),
	{ id: 'crate', kind: 'wall', type: 'box', center: { x: - 4, y: 0.5, z: 0 }, half: { x: 0.5, y: 0.5, z: 0.5 }, yaw: 0, surface: 'plywood' },
];
const world = createWorld( { groundAt: ground, colliders } );
const nodes = [ { id: 'west', x: - 2, z: 5 }, { id: 'east', x: 2, z: 5 }, { id: 'foot', x: 10, z: 3.5 }, { id: 'deck', x: 10, z: 9, level: 0.75 } ];
const links = [ [ 'west', 'east' ], [ 'east', 'foot' ], [ 'foot', 'deck' ] ];
const nav = createWaypointNav( { world, nodes, links, isWall: ( c ) => c.kind === 'arch', inside: ( x, z ) => Math.abs( x ) < 12 && Math.abs( z ) < 10 } );

describe( 'waypoint navigation', () => {

	it( 'walks straight when no wall is in the way, past cover', () => {

		const goal = { x: - 6, y: 0, z: 0 };
		expect( nav.route( { x: - 2, y: 0, z: 0 }, goal, 'a' ) ).toBe( goal );

	} );

	it( 'goes through the door when the wall is in the way, then on', () => {

		const goal = { x: 4, y: 0, z: - 2 };
		const first = nav.route( { x: - 4, y: 0, z: - 2 }, goal, 'b' );
		expect( first ).toMatchObject( { waypoint: true, node: 'west' } );
		const second = nav.route( { x: - 2, y: 0, z: 4.6 }, goal, 'b' );
		expect( second.node ).toBe( 'east' );
		expect( nav.route( { x: 2, y: 0, z: 5 }, goal, 'b' ) ).toBe( goal );

	} );

	it( 'keeps a route until the caller or its goal moves', () => {

		const goal = { x: 4, y: 0, z: - 2 };
		const a = nav.route( { x: - 4, y: 0, z: - 2 }, goal, 'c' );
		expect( nav.route( { x: - 3.9, y: 0, z: - 2 }, goal, 'c' ) ).toBe( a );
		expect( nav.route( { x: - 3.9, y: 0, z: - 2 }, { x: 4, y: 0, z: 8 }, 'c' ) ).not.toBe( a );

	} );

	it( 'counts a drop deeper than a step as no way, and a stair as one', () => {

		expect( nav.walkable( { x: 4, y: 0, z: 0 }, { x: 10, y: 0, z: 0 } ) ).toBe( false ); // over the pit
		expect( nav.walkable( { x: 10, y: 0, z: 3.5 }, { x: 10, y: 0.75, z: 9 } ) ).toBe( true ); // up the steps
		expect( nav.walkable( { x: 12.5, y: 0, z: 9 }, { x: 10, y: 0.75, z: 9 } ) ).toBe( false ); // onto the deck from its side
		expect( nav.nodes.find( ( n ) => n.id === 'deck' ).y ).toBeCloseTo( 0.75, 9 );

	} );

	it( 'leads to the node nearest a goal it cannot reach', () => {

		const t = nav.route( { x: - 4, y: 0, z: - 2 }, { x: 7, y: - 1.5, z: 0 }, 'd' );
		expect( t.waypoint ).toBe( true );
		expect( nav.route( { x: 2, y: 0, z: 5 }, { x: 7, y: - 1.5, z: 0 }, 'e' ).node ).toBe( 'foot' );

	} );

	it( 'says where a body stands: inside the site, off every collider', () => {

		expect( nav.standable( - 6, 0 ) ).toBe( true );
		expect( nav.standable( - 4, 0 ) ).toBe( false ); // the crate
		expect( nav.standable( 0.3, - 3 ) ).toBe( false ); // the wall
		expect( nav.standable( - 13, 0 ) ).toBe( false ); // outside

	} );

} );

describe( 'the bots with a waypoint navigation', () => {

	it( 'steers past a ceiling and up a step only when told the heights', () => {

		const ceiling = box( 'ceiling', 0, 3, 3, 1, 2.5, 3 ), step = box( 'step', 0, 3, 3, 1, 0, 0.25, { walkable: true } );
		const pos = { x: 0, y: 0, z: 0 }, dir = { x: 0, z: 1 };
		expect( firstBlocker( [ ceiling, step ], pos, dir, 3, 0.35 ) ).not.toBeNull();
		expect( firstBlocker( [ ceiling, step ], pos, dir, 3, 0.35, null, { stepUp: 0.3, head: 1.9 } ) ).toBeNull();
		const low = box( 'low', 0, 3, 3, 1, 0, 0.9 );
		expect( firstBlocker( [ low ], pos, dir, 3, 0.35, null, { stepUp: 0.3, head: 1.9 } ) ).not.toBeNull();

	} );

	it( 'takes no cover behind a collider marked cover: false', () => {

		const w = createWorld( { groundAt: ground, colliders: [ box( 'wall', 0, 0, 1, 0.2, 0, 3 ), box( 'pillar', 3, 0, 0.4, 0.4, 0, 3, { cover: true } ) ] } );
		const ids = coverSpots( w, { x: 0, y: 0, z: - 10 }, 0.55 ).map( ( s ) => s.colliderId );
		expect( ids ).not.toContain( 'wall' );
		expect( ids ).toContain( 'pillar' );

	} );

	it( 'picks cover by walking cost when the site gives one', () => {

		const w = createWorld( { groundAt: ground, colliders: [ box( 'a', - 3, 0, 0.4, 0.4, 0, 1.5, { cover: true } ), box( 'b', 3, 0, 0.4, 0.4, 0, 1.5, { cover: true } ) ] } );
		const self = { x: 0, y: 0, z: 3 }, threat = { x: 0, y: 0, z: - 10 };
		const pick = () => chooseCover( { world: w, selfPos: self, threat, params: BOT_DEFAULTS } ).colliderId;
		w.nav = { standable: () => true, cost: ( p, q ) => Math.hypot( p.x - q.x, p.z - q.z ) + ( ( p.x < 0 ) !== ( q.x < 0 ) && Math.abs( p.x ) > 0.1 && Math.abs( q.x ) > 0.1 ? 50 : 0 ) };
		self.x = 0.5;
		expect( pick() ).toBe( 'b' );
		self.x = - 0.5;
		expect( pick() ).toBe( 'a' );

	} );

	it( 'runs through a waypoint at speed, and never vaults a collider with botVault: false', () => {

		const s = { steerSide: 0, steerUntil: 0, vaultReadyAt: 0, legSlide: true, slideUsed: false };
		const self = { pos: { x: 0, y: 0, z: 0 }, speed: 5, mode: 'ground' };
		const base = { s, self, sprintWanted: true, params: BOT_DEFAULTS, t: 0, rng: () => 0.5 };
		const via = planMove( { ...base, colliders: [], goal: { x: 0, z: - 1.2, waypoint: true } } );
		expect( via.sprint ).toBe( true );
		expect( via.scale ).toBe( 1 );
		expect( via.slide ).toBe( false );
		const curb = box( 'curb', 0, - 1, 3, 0.25, - 1, 0.46, { vaultable: true, botVault: false } );
		const far = { x: 0, z: - 10 };
		expect( planMove( { ...base, colliders: [ curb ], goal: far } ).vault ).toBe( false );
		expect( planMove( { ...base, s: { ...s }, colliders: [ { ...curb, botVault: undefined } ], goal: far } ).vault ).toBe( true );

	} );

} );
