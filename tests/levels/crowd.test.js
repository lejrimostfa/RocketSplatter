// The civilians' crowd (src/levels/crowd.js) on the supermarket's nav graph:
// they wander without ever standing in a block, panic at a shot and spread
// it, take refuge nearby or hide, and walk again once it is quiet. Nobody leaves the level.
import { describe, it, expect, afterAll, vi } from 'vitest';
import { createWorld } from '../../src/sim/world.js';
import { mulberry32 } from '../../src/sim/rng.js';
import { useSite, buildColliders, groundAt, siteNav, siteZones } from '../../src/game/field.js';
import { createCrowd } from '../../src/levels/crowd.js';

// These tests play seconds of the level on its real nav: slow on a busy machine.
vi.setConfig( { testTimeout: 30000 } );

useSite( 'supermarket' );
const colliders = buildColliders( 'supermarket' );
const world = createWorld( { groundAt, colliders } );
const nav = siteNav( world );
const make = ( seed = 5 ) => createCrowd( { graph: nav.graph, colliders, count: siteZones().crowd.count, rng: mulberry32( seed ), standable: nav.standable, walkable: nav.walkable, floor: ( x, z ) => groundAt( x, z ).y } );
const run = ( crowd, seconds, players = [] ) => { for ( let t = 0; t < seconds; t += 1 / 30 ) crowd.update( 1 / 30, players ); };
const states = ( crowd ) => crowd.agents.reduce( ( m, a ) => ( { ...m, [ a.state ]: ( m[ a.state ] ?? 0 ) + 1 } ), {} );

describe( 'crowd', () => {

	afterAll( () => useSite( 'field' ) );

	it( 'has hiding places on the graph', () => {

		const crowd = make();
		expect( crowd.hides.length ).toBeGreaterThan( 20 );

	} );

	it( 'wanders calmly, spread out, and never stands inside a block', () => {

		const crowd = make();
		const start = crowd.agents.map( ( a ) => ( { x: a.x, z: a.z } ) );
		run( crowd, 20 );
		expect( states( crowd ) ).toEqual( { wander: 30 } );
		const moved = crowd.agents.filter( ( a, i ) => Math.hypot( a.x - start[ i ].x, a.z - start[ i ].z ) > 2 ).length;
		expect( moved ).toBeGreaterThan( 20 );
		for ( const a of crowd.agents ) expect( nav.standable( a.x, a.z ), `${ a.id } ${ a.x } ${ a.z }` ).toBe( true );

	} );

	it( 'pushed off his link, walks back to a node and not through the glass front', () => {

		// The case seen in play: a shopper going out by the entrance, on a link through the door from inside to
		// the car park, was pushed sideways by the others. The straight way to his node then crossed the glass.
		// Here the link from ( -0.4, 20.4 ) to ( 1.05, 23.8 ), and a push east.
		const crowd = createCrowd( { graph: nav.graph, colliders, count: 1, rng: mulberry32( 3 ), standable: nav.standable, walkable: nav.walkable, floor: ( x, z ) => groundAt( x, z ).y } );
		const at = ( x, z ) => nav.graph.nodes.reduce( ( m, n ) => ( Math.hypot( n.x - x, n.z - z ) < Math.hypot( m.x - x, m.z - z ) ? n : m ) );
		const from = at( - 0.4, 20.4 ), to = at( 1.05, 23.8 ), [ a ] = crowd.agents;
		expect( nav.graph.links.some( ( [ p, q ] ) => ( p === from.id && q === to.id ) || ( q === from.id && p === to.id ) ) ).toBe( true );
		Object.assign( a, { x: 1.5, z: 20.94, node: from.id, to: to.id, prev: null, wait: 0, off: true } );
		expect( nav.walkable( { x: a.x, y: 0, z: a.z }, { ...to, y: 0 } ) ).toBe( false );
		for ( let t = 0; t < 8; t += 1 / 30 ) {

			crowd.update( 1 / 30 );
			expect( nav.standable( a.x, a.z ), `${ a.x } ${ a.z }` ).toBe( true );

		}

	} );

	it( 'panics at a shot, spreads it, takes refuge nearby or hides, never leaves, then walks again when it is quiet', () => {

		const crowd = make( 9 ), shot = { x: 0, z: 0 }, P = crowd.params;
		run( crowd, 2 );
		crowd.hear( 'shot', shot );
		const first = crowd.frightened;
		expect( first ).toBeGreaterThan( 5 );
		// The runners of the shot itself: where they stood, and the refuge each one chose.
		const runners = crowd.agents.filter( ( a ) => a.state === 'flee' ).map( ( a ) => ( { a, from: { x: a.x, z: a.z }, refuge: nav.graph.nodes.find( ( n ) => n.id === a.refuge ) } ) );
		expect( runners.length ).toBeGreaterThan( 3 );
		for ( const { a, from, refuge } of runners ) {

			// Not too far, and never nearer the noise.
			expect( Math.hypot( refuge.x - from.x, refuge.z - from.z ), a.id ).toBeLessThanOrEqual( P.refugeReach );
			expect( Math.hypot( refuge.x - shot.x, refuge.z - shot.z ), a.id ).toBeGreaterThan( Math.hypot( from.x - shot.x, from.z - shot.z ) );

		}

		// Not all to the same place.
		expect( new Set( runners.map( ( r ) => r.refuge.id ) ).size ).toBeGreaterThan( runners.length / 2 );
		run( crowd, 12 );
		expect( crowd.frightened ).toBeGreaterThan( first ); // the fear spread
		expect( Object.keys( states( crowd ) ).every( ( k ) => [ 'wander', 'flee', 'hide' ].includes( k ) ) ).toBe( true );
		// The runners got there and crouch: in sight, where they stand.
		const there = runners.filter( ( { a, refuge } ) => a.state === 'hide' && a.crouch > 0.9 && Math.hypot( a.x - refuge.x, a.z - refuge.z ) < P.stand + 0.1 );
		expect( there.length ).toBeGreaterThan( runners.length * 0.7 );
		for ( const a of crowd.agents ) expect( nav.standable( a.x, a.z ), a.id ).toBe( true );
		run( crowd, P.calmAfter + 2 );
		expect( states( crowd ) ).toEqual( { wander: 30 } );

	} );

	it( 'takes a hit: the civilian panics and wears the colour', () => {

		const crowd = make();
		const a = crowd.agents[ 3 ];
		crowd.hit( a.id, 0xff0000, { x: a.x + 5, z: a.z } );
		expect( a.hits ).toBe( 1 );
		expect( a.paint ).toBe( 0xff0000 );
		expect( [ 'flee', 'hide' ] ).toContain( a.state );

	} );

} );
