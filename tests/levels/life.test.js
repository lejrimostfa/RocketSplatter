// What lives in the supermarket (src/levels/life.js): a ball that breaks on
// a shopper costs its shooter a point and sets every staff member on him;
// the shoppers are in the world as capsules a ball can hit.
import { describe, it, expect, afterAll, vi } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createWorld } from '../../src/sim/world.js';
import { createMover } from '../../src/sim/movement.js';
import { createRules } from '../../src/sim/rules.js';
import { mulberry32 } from '../../src/sim/rng.js';
import { useSite, buildColliders, groundAt, siteNav, siteZones } from '../../src/game/field.js';
import { createLife } from '../../src/levels/life.js';

// These tests play seconds of the level on its real nav: slow on a busy machine.
vi.setConfig( { testTimeout: 30000 } );

useSite( 'supermarket' );

function setup() {

	const bus = createBus(), world = createWorld( { groundAt, colliders: buildColliders( 'supermarket' ) } );
	world.nav = siteNav( world );
	const rules = createRules( { bus, config: { scoring: 'points', roundTime: 300 } } );
	const body = ( id, s ) => {

		const mover = createMover( { id, bus, world, start: { pos: { x: s.x, y: 0, z: s.z }, yaw: s.yaw ?? 0 } } );
		return { id, name: id, mover, alive: true, aim: { yaw: 0, pitch: 0 }, eye: {}, mannequin: { marker: null, root: null, pose() {}, eyeWorld() {}, hitCapsules: () => [] }, respawn() {} };

	};

	const you = body( 'you', { x: 0, z: 19 } );
	rules.addPlayer( { id: 'you', team: 'you' } );
	const life = createLife( { bus, world, rules, players: [ you ], zones: siteZones(), scene: null, rng: mulberry32( 4 ), makeBody: ( o ) => body( o.id, o.spawn ) } );
	rules.startRound(); rules.update( 5 );
	life.update( 1 / 30, true );
	return { bus, world, rules, life, you };

}

describe( 'life in the supermarket', () => {

	afterAll( () => useSite( 'field' ) );

	it( 'puts its staff and its shoppers in the world', () => {

		const { world, life } = setup();
		expect( life.staff.members ).toHaveLength( 3 );
		expect( life.crowd.agents ).toHaveLength( siteZones().crowd.count );
		// A ball flying at a shopper's chest breaks on him.
		const a = life.crowd.agents[ 0 ];
		const hit = world.segmentCast( { x: a.x, y: 1.1, z: a.z + 0.6 }, { x: a.x, y: 1.1, z: a.z - 0.6 } );
		expect( hit?.playerId ).toBe( a.id );

	} );

	it( 'takes a point off for a shopper hit, and sets every staff member on the shooter', () => {

		const { bus, rules, life, you } = setup();
		const log = [];
		bus.on( 'civilianHit', ( e ) => log.push( e ) );
		const a = life.crowd.agents[ 2 ];
		bus.emit( 'paintballImpact', { projId: 1, shooterId: 'you', playerId: a.id, outcome: 'break', point: { x: a.x, y: 1, z: a.z }, color: 0x00ff00, bodyPart: 'torso', t: 0 } );
		expect( log ).toEqual( [ expect.objectContaining( { civilianId: a.id, shooterId: 'you' } ) ] );
		expect( rules.scores().you ).toBe( - 1 );
		for ( const m of life.staff.members ) { expect( m.target ).toBe( you ); expect( m.brain.state.mode ).toBe( 'search' ); }
		expect( a.paint ).toBe( 0x00ff00 );
		// A bounce is no hit.
		bus.emit( 'paintballImpact', { projId: 2, shooterId: 'you', playerId: life.crowd.agents[ 5 ].id, outcome: 'bounce', point: { x: 0, y: 1, z: 0 }, t: 0 } );
		expect( rules.scores().you ).toBe( - 1 );

	} );

} );
