// The supermarket blockout (src/levels/supermarket/site.js, kit.js,
// navGrid.js): its blocks stand inside the walls without overlapping, the
// spawns are free, and the bots' grid reaches every aisle.
import { describe, it, expect, afterAll, vi } from 'vitest';
import { useSite, buildColliders, groundAt, SPAWNS, siteNav, FIELD } from '../../src/game/field.js';
import { createWorld } from '../../src/sim/world.js';
import { LAYOUT, BOUNDS, ZONES, outdoors } from '../../src/levels/supermarket/site.js';
import { BLOCKS } from '../../src/levels/kit.js';
import { createBus } from '../../src/core/bus.js';
import { createMover } from '../../src/sim/movement.js';

// These tests play seconds of the level on its real nav: slow on a busy machine.
vi.setConfig( { testTimeout: 30000 } );

useSite( 'supermarket' );
const colliders = buildColliders( 'supermarket' );
const world = createWorld( { groundAt, colliders } );
const nav = siteNav( world );
world.nav = nav;

describe( 'supermarket', () => {

	afterAll( () => useSite( 'field' ) );

	it( 'takes its own bounds and spawns', () => {

		expect( FIELD ).toEqual( BOUNDS );
		expect( SPAWNS.home ).toHaveLength( 1 );
		expect( SPAWNS.away.length ).toBeGreaterThanOrEqual( 2 );

	} );

	it( 'gives one collider per block, of a known kind, inside the bounds', () => {

		expect( colliders ).toHaveLength( LAYOUT.length );
		for ( const c of colliders ) {

			expect( BLOCKS[ c.block ], c.id ).toBeTruthy();
			expect( Math.abs( c.center.x ) + c.half.x, c.id ).toBeLessThanOrEqual( BOUNDS.halfX + 1e-6 );
			expect( Math.abs( c.center.z ) + c.half.z, c.id ).toBeLessThanOrEqual( BOUNDS.halfZ + 1e-6 );

		}

	} );

	it( 'lets nothing but walls touch: the furniture stands apart', () => {

		// The three pieces of a run of shelves touch each other: a run counts as one.
		const run = ( c ) => ( c.block === 'shelf' || c.block === 'shelfTop' ? c.id.slice( 0, - 1 ) : c.id );
		const free = colliders.filter( ( c ) => ! [ 'wall', 'glassFront', 'roof', 'lintel', 'sill', 'partition', 'fence', 'wheel', 'ductFloor', 'ductSide', 'ductTop', 'ductVent', 'ladder', 'skylight', 'plate' ].includes( c.block ) && c.yaw === 0 );
		for ( const a of free ) for ( const b of free ) {

			if ( run( a ) === run( b ) ) continue;
			const gap = Math.max( Math.abs( a.center.x - b.center.x ) - a.half.x - b.half.x, Math.abs( a.center.z - b.center.z ) - a.half.z - b.half.z );
			expect( gap, `${ a.id } ${ b.id }` ).toBeGreaterThan( 0.9 );

		}

	} );

	it( 'puts every spawn on free floor', () => {

		for ( const s of [ ...SPAWNS.home, ...SPAWNS.away ] ) expect( nav.standable( s.x, s.z ), `${ s.x } ${ s.z }` ).toBe( true );

	} );

	it( 'has grid nodes in every aisle, and a route from the entrance to the back of each', () => {

		const xs = new Set( nav.nodes.map( ( n ) => n.x.toFixed( 2 ) ) );
		const runs = colliders.filter( ( c ) => c.block === 'shelfTop' && c.center.z < 0 ).sort( ( a, b ) => a.center.x - b.center.x );
		for ( let i = 0; i < runs.length - 1; i ++ ) {

			const mid = ( runs[ i ].center.x + runs[ i + 1 ].center.x ) / 2;
			expect( xs.has( mid.toFixed( 2 ) ), `aisle at x ${ mid }` ).toBe( true );
			// Walk the route by its waypoints from the entrance to the middle of the north run of this aisle.
			const goal = { x: mid, z: - 8 };
			let at = { x: SPAWNS.home[ 0 ].x, z: SPAWNS.home[ 0 ].z }, hops = 0;
			while ( hops < 60 ) {

				const t = nav.route( at, goal, `t${ i }` );
				if ( ! t.waypoint ) { expect( nav.walkable( at, t ) ).toBe( true ); break; }
				at = { x: t.x, y: t.y, z: t.z }; // with its height: a node under the duct is on the floor
				hops ++;

			}

			expect( hops, `aisle ${ i }` ).toBeLessThan( 60 );

		}

	} );

	it( 'shuts the cell: its places stand free, nobody walks in or out, its door is on the shop floor', () => {

		const { inside, exit } = ZONES.cell;
		expect( nav.standable( exit.x, exit.z ) ).toBe( true );
		for ( const s of inside ) {

			expect( nav.standable( s.x, s.z ), `${ s.x } ${ s.z }` ).toBe( true );
			expect( nav.walkable( s, exit ) ).toBe( false );
			expect( nav.walkable( exit, s ) ).toBe( false );
			for ( const o of inside ) if ( o !== s ) expect( Math.hypot( o.x - s.x, o.z - s.z ) ).toBeGreaterThan( 1 );

		}

		for ( const sp of [ ...SPAWNS.home, ...SPAWNS.away ] ) expect( Math.hypot( sp.x - exit.x, sp.z - exit.z ) ).toBeGreaterThan( 2 );
		// Every way out is free floor outside the cell, and they are far apart: a rival cannot watch two.
		const { exits } = ZONES.cell;
		expect( exits.length ).toBeGreaterThanOrEqual( 3 );
		for ( const e of exits ) {

			expect( nav.standable( e.x, e.z ), `${ e.x } ${ e.z }` ).toBe( true );
			for ( const s of inside ) expect( nav.walkable( s, e ) ).toBe( false );
			for ( const o of exits ) if ( o !== e ) expect( Math.hypot( o.x - e.x, o.z - e.z ) ).toBeGreaterThan( 5 );

		}

	} );

	it( 'has a crawl bay in every run of shelves: a prone body crosses it, a crouched one and the bots do not', () => {

		const bays = colliders.filter( ( c ) => c.block === 'shelfTop' );
		expect( bays ).toHaveLength( 16 );
		expect( bays.filter( ( c ) => c.bay.full ).length ).toBe( 8 ); // one in two
		const bus = createBus();
		for ( const c of bays.slice( 0, 4 ) ) {

			const west = { x: c.center.x - 1.4, z: c.center.z }, east = { x: c.center.x + 1.4, z: c.center.z }; // the middles of the aisles either side
			// The bots' and the staff's routes do not go through.
			expect( nav.walkable( west, east ), c.id ).toBe( false );
			const cross = ( posture ) => {

				const mover = createMover( { id: `m${ c.id }${ posture }`, bus, world, start: { pos: { x: west.x, y: 0, z: west.z }, yaw: - Math.PI / 2 } } );
				const input = { moveX: 0, moveZ: 1, yaw: - Math.PI / 2, pitch: 0, sprint: false, crouch: posture === 'crouch', prone: posture === 'prone', lean: 0, slide: false, vault: false };
				for ( let t = 0; t < 12; t += 1 / 60 ) mover.step( 1 / 60, input );
				return mover.state;

			};
			const prone = cross( 'prone' );
			expect( prone.posture, c.id ).toBe( 'prone' );
			expect( prone.pos.x, `${ c.id } prone` ).toBeGreaterThan( c.center.x + 0.6 );
			expect( cross( 'crouch' ).pos.x, `${ c.id } crouched` ).toBeLessThan( c.center.x - 0.6 );

		}

	} );

	it( 'is roofed, with skylights, and the roof is no cover for the bots', () => {

		// Four slabs, the one over the duct's shaft cut in four round the hatch.
		const roof = colliders.filter( ( c ) => c.block === 'roof' );
		expect( roof ).toHaveLength( 7 );
		for ( const c of roof ) { expect( c.cover ).toBe( false ); expect( c.center.y - c.half.y ).toBeCloseTo( 4.2, 6 ); }
		// The sky shows straight up from a skylit aisle, through its glass, not from the next one.
		const up = ( x ) => world.segmentCast( { x, y: 1.6, z: 10 }, { x, y: 30, z: 10 } );
		expect( up( - 6.9 ) ).toBeNull();
		expect( up( - 10.3 )?.colliderId ).toMatch( /^roof/ );

	} );

	it( 'has two ways round the shop: doors a body walks through, windows it vaults', () => {

		const bus = createBus();
		// West corridor and east rooms: reachable on foot from the shop, and the rooms from one another.
		for ( const [ a, b ] of [ [ { x: - 15.4, z: 10.2 }, { x: - 17.1, z: 10.2 } ], [ { x: - 15.4, z: - 1.7 }, { x: - 17.1, z: - 1.7 } ], [ { x: 15.2, z: 3.4 }, { x: 16.9, z: 3.4 } ], [ { x: 16.9, z: 5.1 }, { x: 16.9, z: 6.8 } ], [ { x: 16.9, z: - 5.1 }, { x: 16.9, z: - 6.8 } ] ] ) expect( nav.walkable( { ...a, y: 0 }, { ...b, y: 0 } ), JSON.stringify( a ) ).toBe( true );
		// A route for the bots from the corridor's south end to its north end, and round by the east rooms.
		for ( const [ from, to ] of [ [ { x: - 17.9, z: 18 }, { x: - 17.9, z: - 18 } ], [ { x: 17, z: 18 }, { x: 17, z: - 18 } ] ] ) {

			let at = from, hops = 0;
			while ( hops < 80 ) { const t = nav.route( at, to, `r${ from.x }` ); if ( ! t.waypoint ) break; at = { x: t.x, z: t.z }; hops ++; }
			expect( hops ).toBeLessThan( 80 );
			expect( nav.walkable( at, to ) ).toBe( true );
			// And it stayed behind the wall: the route never came back into the shop.
			expect( Math.abs( at.x ) ).toBeGreaterThan( 16 );

		}

		// The windows: no way on foot, a vault takes a body over the sill.
		for ( const [ x, z, dir ] of [ [ - 16, 5.1, - 1 ], [ 16, - 3.4, 1 ] ] ) {

			const from = { x: x - dir * 1.2, z }, to = { x: x + dir * 1.2, z };
			expect( nav.walkable( from, to ) ).toBe( false );
			const yaw = dir > 0 ? - Math.PI / 2 : Math.PI / 2;
			const mover = createMover( { id: `v${ x }`, bus, world, start: { pos: { x: from.x, y: 0, z }, yaw } } );
			for ( let t = 0; t < 6; t += 1 / 60 ) mover.step( 1 / 60, { moveX: 0, moveZ: 1, yaw, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: t < 3 && mover.state.mode !== 'vault', autoVault: true } );
			expect( ( mover.state.pos.x - x ) * dir, `window at ${ x }` ).toBeGreaterThan( 0.5 );

		}

	} );

	it( 'has an outside: a car park, a yard and two alleys, with routes right round the building', () => {

		expect( colliders.filter( ( c ) => c.block === 'car' ).length ).toBeGreaterThan( 18 );
		const walk = ( from, to, key ) => {

			let at = from, hops = 0;
			const seen = [];
			while ( hops < 120 ) { const t = nav.route( at, to, key ); if ( ! t.waypoint ) break; at = { x: t.x, z: t.z }; seen.push( at ); hops ++; }
			return { ok: hops < 120 && nav.walkable( at, to ), seen };

		};
		const park = { x: 1.6, z: 30.6 }, yard = { x: - 1.8, z: - 25.5 }, shop = { x: - 0.1, z: 17 };
		// Out by the entrance, and out to the yard.
		expect( walk( shop, park, 'a' ).ok ).toBe( true );
		expect( walk( shop, yard, 'b' ).ok ).toBe( true );
		// From the car park to the yard by an alley, never coming inside.
		for ( const [ side, via ] of [ [ 'west', { x: - 22.2, z: 0 } ], [ 'east', { x: 22, z: 0 } ] ] ) {

			const a = walk( park, via, side + '1' ), b = walk( via, yard, side + '2' );
			expect( a.ok && b.ok, side ).toBe( true );
			expect( [ ...a.seen, ...b.seen ].every( ( p ) => outdoors( p.x, p.z ) ), side ).toBe( true );

		}

	} );

	it( 'lets a prone body pass under a parked car, and no other', () => {

		const bus = createBus(), c = colliders.find( ( k ) => k.block === 'car' );
		expect( nav.walkable( { x: c.center.x - 1.6, z: c.center.z }, { x: c.center.x + 1.6, z: c.center.z } ) ).toBe( false );
		const cross = ( posture ) => {

			const mover = createMover( { id: `c${ posture }`, bus, world, start: { pos: { x: c.center.x - 1.7, y: 0, z: c.center.z }, yaw: - Math.PI / 2 } } );
			for ( let t = 0; t < 12; t += 1 / 60 ) mover.step( 1 / 60, { moveX: 0, moveZ: 1, yaw: - Math.PI / 2, pitch: 0, sprint: false, crouch: posture === 'crouch', prone: posture === 'prone', lean: 0, slide: false, vault: false } );
			return mover.state.pos.x;

		};
		expect( cross( 'prone' ) ).toBeGreaterThan( c.center.x + 1.2 );
		expect( cross( 'crouch' ) ).toBeLessThan( c.center.x - 0.8 );

	} );

	it( 'has an air duct: up a ladder, crawl across the shop, drop through a grille', () => {

		const bus = createBus();
		const ladder = colliders.find( ( c ) => c.id === 'landWladder' ), floor = colliders.find( ( c ) => c.id === 'landWfloor' );
		expect( ladder.ladder ).toBe( true );
		const top = floor.center.y + floor.half.y;
		expect( top ).toBeCloseTo( 2.2, 6 );
		// Climb: walk north into the ladder from the corridor, and keep going.
		const mover = createMover( { id: 'climber', bus, world, start: { pos: { x: ladder.center.x, y: 0, z: ladder.center.z + 1 }, yaw: 0 } } );
		const go = ( input, seconds ) => { for ( let t = 0; t < seconds; t += 1 / 60 ) mover.step( 1 / 60, { moveX: 0, moveZ: 1, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false, ...input } ); };
		go( { yaw: 0 }, 2.6 );
		expect( mover.state.pos.y, 'on the landing' ).toBeCloseTo( top, 1 );
		// Lie down and crawl east into the duct, to the first grille over the first aisle.
		go( { yaw: - Math.PI / 2, prone: true, moveZ: 0 }, 1.5 );
		go( { yaw: - Math.PI / 2, prone: true }, 6 );
		expect( mover.state.posture ).toBe( 'prone' );
		expect( mover.state.pos.x, 'through the wall, over the shop' ).toBeGreaterThan( - 15 );
		for ( let k = 0; k < 140 && mover.state.pos.y > 0.1; k ++ ) go( { yaw: - Math.PI / 2, prone: true }, 0.1 );
		// It fell through the grille to the floor of the first aisle.
		expect( mover.state.pos.y ).toBeLessThan( 0.1 );
		expect( Math.abs( mover.state.pos.x - ( - 10.3 ) ) ).toBeLessThan( 1.5 );
		// The floor under the duct stays open to walk.
		expect( nav.walkable( { x: - 10.3, y: 0, z: - 3.4 }, { x: - 10.3, y: 0, z: - 1.0 } ) ).toBe( true );

	} );

} );
