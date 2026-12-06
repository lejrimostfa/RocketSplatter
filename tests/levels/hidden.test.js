// The supermarket's hidden routes for the bots (ai/hiddenRoutes.js, ai/botRoutes.js):
// every route joins the walk graph, a sneaking bot is sent through them, and
// a body driven by followLink() really gets through each kind.
import { describe, it, expect, afterAll, vi } from 'vitest';
import { createWorld } from '../../src/sim/world.js';
import { createMover } from '../../src/sim/movement.js';
import { useSite, buildColliders, groundAt, siteNav } from '../../src/game/field.js';
import { HIDDEN } from '../../src/levels/supermarket/site.js';
import { linkInput } from '../../src/ai/botRoutes.js';

vi.setConfig( { testTimeout: 60000 } );

useSite( 'supermarket' );
const colliders = buildColliders( 'supermarket' );
const world = createWorld( { groundAt, colliders } );
const nav = siteNav( world );

// Walks a body from `start` to `goal` by the nav, as a bot does: a traverse by its keys, else straight to the point given.
let walks = 0;
function walk( start, goal, seconds, sneak = true ) {

	const who = `b${ walks ++ }`; // its own key: a traverse the last walker left held is not his
	const mover = createMover( { id: who, world } );
	mover.teleport( { x: start.x, y: 0, z: start.z }, 0 );
	const acts = [], s = mover.state;
	let last = null;
	for ( let t = 0; t < seconds; t += 1 / 60 ) {

		if ( Math.hypot( s.pos.x - goal.x, s.pos.z - goal.z ) < 0.6 && s.pos.y < 0.3 ) break;
		const to = nav.route( s.pos, goal, who, { sneak } );
		if ( to.act && to !== last ) acts.push( to.act );
		last = to;
		let input;
		if ( to.act ) input = linkInput( s, to );
		else {

			const dx = to.x - s.pos.x, dz = to.z - s.pos.z, yaw = Math.atan2( - dx, - dz );
			input = { moveX: 0, moveZ: 1, yaw, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };

		}

		mover.step( 1 / 60, input );

	}

	return { acts, pos: { ...s.pos }, left: Math.hypot( s.pos.x - goal.x, s.pos.z - goal.z ), posture: s.posture };

}

describe( 'hidden routes', () => {

	afterAll( () => useSite( 'field' ) );

	it( 'has bays, windows, cars and both ends of the duct', () => {

		const count = ( act ) => HIDDEN.filter( ( r ) => r.act === act ).length;
		expect( count( 'vault' ) ).toBe( 4 );
		expect( count( 'ladder' ) ).toBe( 2 );
		expect( count( 'prone' ) ).toBe( 16 + 22 + 2 * 7 ); // bays, cars, and from each ladder: to the first grille, and three stretches past each of the first two
		expect( nav.hidden ).toBe( HIDDEN );

	} );

	it( 'leaves the plain route alone', () => {

		const to = nav.route( { x: - 13.6, y: 0, z: 1.8 }, { x: - 10.3, y: 0, z: 1.8 }, 'plain' );
		expect( to.act ).toBeUndefined();

	} );

	it( 'crawls through a shelf to the next aisle', () => {

		const r = walk( { x: - 13.6, z: 1.8 }, { x: - 10.3, z: 1.8 }, 25 );
		expect( r.acts ).toEqual( [ 'prone' ] );
		expect( r.left ).toBeLessThan( 0.7 );

	} );

	it( 'vaults the corridor\'s window into the shop', () => {

		const r = walk( { x: - 18, z: 5.1 }, { x: - 13.8, z: 5.1 }, 15 );
		expect( r.acts ).toEqual( [ 'vault' ] );
		expect( r.left ).toBeLessThan( 0.7 );

	} );

	it( 'climbs to the duct, crawls and drops into the first aisle', () => {

		const r = walk( { x: - 19, z: 1.5 }, { x: - 10.3, z: - 3.2 }, 40 );
		expect( r.acts ).toEqual( [ 'ladder', 'prone' ] );
		expect( r.left ).toBeLessThan( 0.7 );

	} );

	it( 'crawls past the first grille by its ledge, and drops from the middle one, from either ladder', () => {

		const drops = HIDDEN.filter( ( r ) => r.act === 'prone' && r.oneWay && r.b.y === undefined ).map( ( r ) => r.b ), xs = drops.map( ( d ) => d.x );
		const centre = ( Math.min( ...xs ) + Math.max( ...xs ) ) / 2, mid = drops.reduce( ( a, b ) => ( Math.abs( b.x - centre ) < Math.abs( a.x - centre ) ? b : a ) ); // the middle grille of three
		for ( const start of [ { x: - 19, z: 1.5 }, { x: 16.9, z: 0.2 } ] ) {

			const r = walk( start, { x: mid.x, z: - 3.2 }, 60 );
			expect( r.acts, `${ start.x }` ).toEqual( [ 'ladder', 'prone', 'prone', 'prone' ] );
			expect( r.left, `${ start.x }` ).toBeLessThan( 0.7 );
			expect( Math.abs( r.pos.x - mid.x ), `${ start.x }` ).toBeLessThan( 0.8 ); // it came down in the middle aisle

		}

	} );

	it( 'crosses the whole duct: past the first and the middle grille, down by the far one', () => {

		const far = { west: 10.1, east: - 10.3 }; // the grille over the last aisle on the way
		for ( const [ start, x ] of [ [ { x: - 19, z: 1.5 }, far.west ], [ { x: 16.9, z: 0.2 }, far.east ] ] ) {

			const r = walk( start, { x, z: - 3.2 }, 90 );
			expect( r.acts, `${ start.x }` ).toEqual( [ 'ladder', 'prone', 'prone', 'prone', 'prone', 'prone' ] );
			expect( r.left, `${ start.x }` ).toBeLessThan( 0.7 );
			expect( Math.abs( r.pos.x - x ), `${ start.x }` ).toBeLessThan( 0.8 );

		}

	} );

	it( 'a grille still drops a body that crawls down the middle, and lets by one that hugs the ledge', () => {

		const g = HIDDEN.find( ( r ) => r.act === 'prone' && r.oneWay && r.b.y === undefined ).b.x + 0.15, z0 = - 1.7;
		const crawl = ( dz ) => {

			const mover = createMover( { id: 'c', world } ), s = mover.state;
			mover.teleport( { x: g - 2.5, y: 2.2, z: z0 + dz }, - Math.PI / 2 );
			const input = { moveX: 0, moveZ: 1, yaw: - Math.PI / 2, pitch: 0, sprint: false, crouch: false, prone: true, lean: 0, slide: false, vault: false };
			for ( let t = 0; t < 12 && s.pos.x < g + 2 && s.pos.y > 0.3; t += 1 / 60 ) mover.step( 1 / 60, input );
			return { x: s.pos.x, y: s.pos.y };

		};
		const middle = crawl( 0 ), south = crawl( 0.24 ), ledge = crawl( - 0.24 );
		expect( middle.y ).toBeLessThan( 0.3 );
		expect( south.y ).toBeLessThan( 0.3 ); // the side a ladder brings a body up on
		expect( Math.abs( middle.x - g ) ).toBeLessThan( 0.8 );
		expect( ledge.y ).toBeGreaterThan( 2 );
		expect( ledge.x ).toBeGreaterThanOrEqual( g + 2 );

	} );

	it( 'does the same from the toilets\' ladder, east', () => {

		const r = walk( { x: 16.9, z: 0.2 }, { x: 10.1, z: - 3.2 }, 40 );
		expect( r.acts ).toEqual( [ 'ladder', 'prone' ] );
		expect( r.left ).toBeLessThan( 0.7 );

	} );

	it( 'vaults every window, both ways', () => {

		for ( const w of HIDDEN.filter( ( r ) => r.act === 'vault' ) ) for ( const [ a, b ] of [ [ w.a, w.b ], [ w.b, w.a ] ] ) {

			const r = walk( a, b, 15 );
			expect( r.acts, `${ a.x } ${ a.z }` ).toEqual( [ 'vault' ] );
			expect( r.left, `${ a.x } ${ a.z }` ).toBeLessThan( 0.7 );

		}

	} );

	it( 'crawls through every bay, both ways', () => {

		for ( const w of HIDDEN.filter( ( r ) => r.act === 'prone' && ! r.oneWay && r.a.z < 22 ) ) for ( const [ a, b ] of [ [ w.a, w.b ], [ w.b, w.a ] ] ) {

			const r = walk( a, b, 20 );
			expect( r.acts, `${ a.x } ${ a.z }` ).toEqual( [ 'prone' ] );
			expect( r.left, `${ a.x } ${ a.z }` ).toBeLessThan( 0.7 );

		}

	} );

	it( 'crawls under a car', () => {

		const r = walk( { x: - 15.4, z: 27.2 }, { x: - 12, z: 27.2 }, 25 );
		expect( r.acts ).toEqual( [ 'prone' ] );
		expect( r.left ).toBeLessThan( 0.7 );

	} );

} );
