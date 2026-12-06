// Where a body comes back (src/game/spawnPick.js): never on somebody, at a spawn, in the cell and at
// its door, on the supermarket's own places.
import { describe, it, expect } from 'vitest';
import { mulberry32 } from '../../src/sim/rng.js';
import { pickSpot, roomAt, around, freeExit } from '../../src/game/spawnPick.js';
import { SPAWNS, ZONES } from '../../src/levels/supermarket/site.js';

const spawns = [ ...SPAWNS.home, ...SPAWNS.away ], cell = ZONES.cell;

describe( 'where a body comes back', () => {

	it( 'takes a spawn with room: never the one a body stands on, never one beside a body while another is free', () => {

		const rng = mulberry32( 3 );
		for ( let k = 0; k < 200; k ++ ) {

			// Two or three bodies, each on a spawn or a few metres from one.
			const bodies = Array.from( { length: 2 + k % 2 }, () => { const s = spawns[ Math.floor( rng() * spawns.length ) ]; return { x: s.x + ( rng() - 0.5 ) * 6, z: s.z + ( rng() - 0.5 ) * 6 }; } );
			const s = pickSpot( spawns, bodies, { rng, share: 0.8 } ), best = Math.max( ...spawns.map( ( q ) => roomAt( q, bodies ) ) );
			expect( roomAt( s, bodies ) ).toBeGreaterThanOrEqual( best * 0.8 - 1e-9 );
			expect( roomAt( s, bodies ) ).toBeGreaterThan( 10 ); // the lot is 48 x 76 m with seven spawns: there is always one far off
		}

	} );

	it( 'counts a body that lies where it fell and a staff member: the old rule saw the players who were up only', () => {

		// A rival fell on the spawn that is farthest from the only player up. The old rule sent the next body onto him.
		const up = { x: 0, z: 19.5 }, far = spawns.reduce( ( a, b ) => ( roomAt( b, [ up ] ) > roomAt( a, [ up ] ) ? b : a ) ), fallen = { x: far.x, z: far.z };
		for ( let k = 0; k < 50; k ++ ) expect( pickSpot( spawns, [ up, fallen ], { rng: mulberry32( k ), share: 0.8 } ) ).not.toBe( far );

	} );

	it( 'does not always give the same spawn: with a share, a body comes back at several', () => {

		const bodies = [ { x: 0, z: 0 } ], seen = new Set(), rng = mulberry32( 9 );
		for ( let k = 0; k < 60; k ++ ) seen.add( pickSpot( spawns, bodies, { rng, share: 0.8 } ) );
		expect( seen.size ).toBeGreaterThanOrEqual( 2 );
		// With no share given it is the one with the most room.
		expect( pickSpot( spawns, bodies ) ).toBe( spawns.reduce( ( a, b ) => ( roomAt( b, bodies ) > roomAt( a, bodies ) ? b : a ) ) );
		// With nobody about, any of them.
		expect( spawns ).toContain( pickSpot( spawns, [] ) );

	} );

	it( 'fills the cell one place each, also after somebody has left it', () => {

		// The old count: A and B in, A out, C in: C was put on B. Here each new one takes a free place.
		const inside = [];
		const enter = () => { const s = pickSpot( cell.inside, inside, { rng: mulberry32( 1 ) } ); inside.push( { x: s.x, z: s.z } ); return s; };
		const a = enter(), b = enter();
		expect( b ).not.toBe( a );
		inside.splice( 0, 1 ); // A is let out
		const c = enter();
		expect( roomAt( c, [ { x: b.x, z: b.z } ] ) ).toBeGreaterThan( 1 );
		const d = enter(), e = enter();
		expect( new Set( [ b, c, d, e ] ).size ).toBe( 4 ); // four in, four places

	} );

	it( 'lets two out of the cell on two spots', () => {

		const first = pickSpot( around( cell.exit, { r: 1.1 } ), [], { rng: () => 0 } );
		expect( first ).toMatchObject( { x: cell.exit.x, z: cell.exit.z } );
		const second = pickSpot( around( cell.exit, { r: 1.1 } ), [ first ], { rng: () => 0 } );
		expect( Math.hypot( second.x - first.x, second.z - first.z ) ).toBeGreaterThan( 1 );
		expect( second.yaw ).toBe( cell.exit.yaw ); // he faces the shop, as at the door
		// A place the nav refuses is left out.
		expect( around( cell.exit, { r: 1.1, ok: () => false } ) ).toHaveLength( 1 );

	} );

	it( 'lets a body out of the cell by a way nobody stands at, and not always the same', () => {

		const { exits } = cell, rng = mulberry32( 3 );
		// A rival waits at the door: never out there.
		const camper = [ { x: exits[ 0 ].x + 1, z: exits[ 0 ].z } ];
		const used = new Set();
		for ( let i = 0; i < 40; i ++ ) { const e = freeExit( exits, camper, { rng } ); expect( e ).not.toBe( exits[ 0 ] ); used.add( e ); }
		expect( used.size ).toBe( exits.length - 1 );
		// Somebody at every way out: the one with the most room.
		const all = exits.map( ( e, i ) => ( { x: e.x + ( i === 2 ? 4 : 1 ), z: e.z } ) );
		expect( freeExit( exits, all, { rng } ) ).toBe( exits[ 2 ] );

	} );

} );
