// He cannot follow everywhere: the real mover on a street with a 1.4 m
// trench never takes his feet below -0.6 m, a child down there is watched
// from the bank, and on the real village street a nav graph takes him from
// the garden to the street through the gate without touching the wall.
import { describe, it, expect } from 'vitest';
import { createWorld } from '../../src/sim/world.js';
import { footprintContains } from '../../src/ai/geom.js';
import { createNav } from '../../src/ai/adultNav.js';
import { ADULT_DEFAULTS } from '../../src/ai/adult.js';
import * as village from '../../src/game/village.js';
import { adult, run, kid, allEvents, hd, villageWorld, realMover } from './adultWorld.js';

const UP = { x: 0, y: 1, z: 0 };
// A trench along Z: 1.4 m deep from x 3.3 to 4.7, banks 0.3 m wide.
const trenchY = ( x ) => {

	const d = Math.abs( x - 4 );
	return d <= 0.7 ? - 1.4 : d >= 1.0 ? 0 : - 1.4 * ( 1.0 - d ) / 0.3;

};

const trenchWorld = () => createWorld( { groundAt: ( x ) => ( { y: trenchY( x ), normal: UP, surface: 'grass' } ), colliders: [] } );

describe( 'he never enters the ditch', () => {

	it( 'keeps his feet above -0.6 m with a route across a trench', () => {

		const world = trenchWorld();
		const mover = realMover( world, 0, 0, - Math.PI / 2 );
		const a = adult( world, { route: [ { x: 0, z: 0, wait: 0.5 }, { x: 8, z: 0, wait: 0.5 }, { x: 8, z: - 3, wait: 0.5 } ] } );
		const frames = run( a, null, null, 40, { mover, dt: 1 / 60 } );
		expect( Math.min( ...frames.map( ( f ) => f.pos.y ) ) ).toBeGreaterThan( - 0.6 );
		expect( Math.max( ...frames.map( ( f ) => f.pos.x ) ) ).toBeGreaterThan( 2 ); // he did walk toward it

	} );

	it( 'watches a child in the trench from the bank, even running at it', () => {

		const world = trenchWorld();
		const mover = realMover( world, 0, 0, - Math.PI / 2 );
		const a = adult( world );
		const child = kid( 4, - 1, { pos: { x: 4, y: - 1.4, z: - 1 } } );
		const frames = run( a, null, () => ( { child } ), 20, { mover, dt: 1 / 60 } );
		expect( frames.some( ( f ) => f.mode === 'chase' && f.input.sprint ) ).toBe( true );
		expect( Math.min( ...frames.map( ( f ) => f.pos.y ) ) ).toBeGreaterThan( - 0.6 );
		expect( allEvents( frames ).some( ( e ) => e.type === 'caught' ) ).toBe( false );
		// He waits close by, at the edge, looking at the child.
		const end = frames.at( - 1 );
		expect( end.mode ).toBe( 'chase' );
		expect( hd( end.pos, child.pos ) ).toBeLessThan( 3 );
		expect( Math.hypot( end.input.moveX, end.input.moveZ ) ).toBe( 0 );
		expect( allEvents( frames ).some( ( e ) => e.type === 'said' && e.situation === 'watch' ) ).toBe( true );

	} );

	it( 'sorts the village colliders: walls block, the pipe covers and the slab are ground', () => {

		const nav = createNav( { world: villageWorld(), nav: null, P: ADULT_DEFAULTS } );
		const ids = new Set( nav.obstacles.map( ( c ) => c.id ) );
		for ( const id of [ 'wallNorth', 'wallSouth', 'house', 'car', 'hedgeGate', 'ladderGarage', 'bin' ] ) expect( ids.has( id ), id ).toBe( true );
		for ( const id of [ 'pipeRoad', 'pipeWalk', 'slab', 'culvert' ] ) expect( ids.has( id ), id ).toBe( false );
		expect( nav.obstacles.every( ( c ) => ! c.vaultable ) ).toBe( true );
		expect( nav.isLow( - 4.7, 3 ) ).toBe( true ); // the ditch, between the slab and the culvert
		expect( nav.isLow( - 4.7, - 1 ) ).toBe( false ); // the slab of the drive over it
		expect( nav.isLow( 3.9, 10.5 ) ).toBe( true ); // the pit of the pipe
		expect( nav.isLow( - 1, 10.5 ) ).toBe( false ); // the road over the pipe

	} );

} );

describe( 'through the gate', () => {

	// The doorstep pocket between the wall, the two hedges and the house opens on the gate.
	const NAV = {
		nodes: [
			{ id: 'door', x: 3.64, z: 1.0 }, { id: 'gateIn', x: 3.64, z: 2.25 }, { id: 'gateOut', x: 2.3, z: 2.25 },
			{ id: 'street', x: 0.5, z: 2.25 }, { id: 'south', x: 0.5, z: 6 }, { id: 'north', x: - 0.8, z: - 8 },
		],
		links: [ [ 'door', 'gateIn' ], [ 'gateIn', 'gateOut' ], [ 'gateOut', 'street' ], [ 'street', 'south' ], [ 'street', 'north' ] ],
	};

	it( 'walks from the doorstep to the street and back without touching the wall', () => {

		const world = villageWorld();
		const walls = world.colliders.filter( ( c ) => c.id === 'wallNorth' || c.id === 'wallSouth' );
		const mover = realMover( world, 3.64, 1.0, 0 );
		const route = [ { x: 3.64, z: 1.0, wait: 1 }, { x: 0.5, z: 6, wait: 1 } ];
		const a = adult( world, { route, nav: NAV } );
		const touched = new Set();
		let clearance = Infinity, reached = 0, back = 0;
		run( a, null, null, 30, { mover, dt: 1 / 60, until: ( out, b, t ) => {

			const s = mover.state;
			if ( s.contact.colliderId ) touched.add( s.contact.colliderId );
			for ( const w of walls ) {

				// Distance from the body axis to the wall footprint.
				let d = 0;
				while ( d < 1 && ! footprintContains( w, s.pos.x, s.pos.z, d ) ) d += 0.01;
				clearance = Math.min( clearance, d );

			}

			if ( ! reached && hd( s.pos, route[ 1 ] ) < 0.5 ) reached = t;
			if ( reached && ! back && hd( s.pos, route[ 0 ] ) < 0.5 ) back = t;
			return false;

		} } );
		expect( reached ).toBeGreaterThan( 0 );
		expect( back ).toBeGreaterThan( reached );
		expect( touched.has( 'wallNorth' ) || touched.has( 'wallSouth' ) ).toBe( false );
		expect( clearance ).toBeGreaterThan( mover.params.radius + 0.02 );
		expect( Math.min( mover.state.pos.y ) ).toBeGreaterThan( - 0.6 );

	} );

	// The graph and the route the game gives him, when village.js has them.
	it.skipIf( ! village.VILLAGE_NAV || ! village.MAYOR )( 'walks the MAYOR route over VILLAGE_NAV: every stop, in order, never in a hedge or the ditch', () => {

		const { VILLAGE_NAV, MAYOR } = village;
		const world = villageWorld();
		const mover = realMover( world, MAYOR.spawn.x, MAYOR.spawn.z, MAYOR.spawn.yaw );
		const a = adult( world, { route: MAYOR.route, nav: VILLAGE_NAV } );
		const arrivals = [];
		let hidden = null, low = Infinity, other = 'ground';
		run( a, null, null, 120, { mover, dt: 1 / 60, until: ( out, b ) => {

			const s = mover.state;
			hidden = hidden || s.hidden;
			low = Math.min( low, s.pos.y );
			if ( s.mode !== 'ground' ) other = s.mode;
			const i = b.state.routeIndex;
			if ( b.state.waitUntil != null && arrivals.at( - 1 ) !== i ) arrivals.push( i );
			return false;

		} } );
		const n = MAYOR.route.length;
		expect( arrivals.length ).toBeGreaterThanOrEqual( 2 * n );
		arrivals.forEach( ( i, k ) => expect( i ).toBe( k % n ) );
		expect( hidden ).toBeNull();
		expect( other ).toBe( 'ground' );
		expect( low ).toBeGreaterThan( - 0.6 );

	} );

} );
