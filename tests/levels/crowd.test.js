// The civilians' crowd (src/levels/crowd.js) on the supermarket's nav graph:
// they wander without ever standing in a block, panic at a shot and spread
// it, run out or hide, and come back once it is quiet.
import { describe, it, expect, afterAll, vi } from 'vitest';
import { createWorld } from '../../src/sim/world.js';
import { mulberry32 } from '../../src/sim/rng.js';
import { useSite, buildColliders, groundAt, siteNav, siteZones } from '../../src/game/field.js';
import { createCrowd } from '../../src/levels/crowd.js';
import { BUILDING } from '../../src/levels/supermarket/site.js';

// These tests play seconds of the level on its real nav: slow on a busy machine.
vi.setConfig( { testTimeout: 30000 } );

useSite( 'supermarket' );
const colliders = buildColliders( 'supermarket' );
const world = createWorld( { groundAt, colliders } );
const nav = siteNav( world );
const make = ( seed = 5 ) => createCrowd( { graph: nav.graph, colliders, exits: siteZones().crowd.exits, count: 30, rng: mulberry32( seed ), standable: nav.standable, walkable: nav.walkable, floor: ( x, z ) => groundAt( x, z ).y } );
const run = ( crowd, seconds, players = [] ) => { for ( let t = 0; t < seconds; t += 1 / 30 ) crowd.update( 1 / 30, players ); };
const states = ( crowd ) => crowd.agents.reduce( ( m, a ) => ( { ...m, [ a.state ]: ( m[ a.state ] ?? 0 ) + 1 } ), {} );

describe( 'crowd', () => {

	afterAll( () => useSite( 'field' ) );

	it( 'has exits and hiding places on the graph', () => {

		const crowd = make();
		expect( crowd.doors.length ).toBe( siteZones().crowd.exits.length );
		// A runner is taken off in an alley beside the building, not at a door in full view through the glass front.
		for ( const d of crowd.doors ) { expect( Math.abs( d.x ) ).toBeGreaterThan( BUILDING.halfX + 1 ); expect( Math.abs( d.z ) ).toBeLessThan( BUILDING.halfZ - 2 ); }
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

		// The case seen in play: a shopper going out by the entrance, on the link from ( -0.1, 20.4 ) to
		// ( -1.8, 23.8 ), was pushed west by the others. The straight way to his node then crossed the glass.
		const crowd = createCrowd( { graph: nav.graph, colliders, exits: siteZones().crowd.exits, count: 1, rng: mulberry32( 3 ), standable: nav.standable, walkable: nav.walkable, floor: ( x, z ) => groundAt( x, z ).y } );
		const at = ( x, z ) => nav.graph.nodes.reduce( ( m, n ) => ( Math.hypot( n.x - x, n.z - z ) < Math.hypot( m.x - x, m.z - z ) ? n : m ) );
		const from = at( - 0.1, 20.4 ), to = at( - 1.8, 23.8 ), [ a ] = crowd.agents;
		expect( nav.graph.links.some( ( [ p, q ] ) => ( p === from.id && q === to.id ) || ( q === from.id && p === to.id ) ) ).toBe( true );
		Object.assign( a, { x: - 1.76, z: 20.94, node: from.id, to: to.id, prev: null, wait: 0, off: true } );
		expect( nav.walkable( { x: a.x, y: 0, z: a.z }, { ...to, y: 0 } ) ).toBe( false );
		for ( let t = 0; t < 8; t += 1 / 30 ) {

			crowd.update( 1 / 30 );
			expect( nav.standable( a.x, a.z ), `${ a.x } ${ a.z }` ).toBe( true );

		}

	} );

	it( 'panics at a shot, spreads it, runs out or hides, then comes back when it is quiet', () => {

		const crowd = make( 9 );
		run( crowd, 2 );
		crowd.hear( 'shot', { x: 0, z: 0 } );
		const first = crowd.frightened;
		expect( first ).toBeGreaterThan( 5 );
		run( crowd, 16 ); // the way out ends in an alley past the building's corner: some 25 m beyond the door
		const s = states( crowd );
		expect( crowd.frightened ).toBeGreaterThan( first ); // the fear spread
		expect( s.out ?? 0 ).toBeGreaterThan( 3 );
		expect( crowd.agents.filter( ( a ) => a.state === 'hide' && a.crouch > 0.9 ).length ).toBeGreaterThan( 2 );
		for ( const a of crowd.agents ) if ( a.state !== 'out' ) expect( nav.standable( a.x, a.z ), a.id ).toBe( true );
		run( crowd, crowd.params.calmAfter + crowd.params.backIn[ 1 ] + 2 );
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
