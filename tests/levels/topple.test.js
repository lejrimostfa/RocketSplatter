// Shelves pushed over (src/levels/topple.js), on the supermarket's real colliders and world: a run
// comes to rest askew on the next one of its row, and the aisle under it is crawled; the last of a row
// falls flat, the world has a low slab where it lies and nothing where it stood; a run raised is back as it was.
import { describe, it, expect, afterAll } from 'vitest';
import { mulberry32 } from '../../src/sim/rng.js';
import { createWorld } from '../../src/sim/world.js';
import { createMover } from '../../src/sim/movement.js';
import { useSite, buildColliders, groundAt } from '../../src/game/field.js';
import { createProducts } from '../../src/levels/products.js';
import { createTopples, TOPPLE_DEFAULTS as T } from '../../src/levels/topple.js';

const setup = () => {

	useSite( 'supermarket' ); // the ground is the current site's: it stays the shop's floor for these tests
	const colliders = buildColliders( 'supermarket' );
	const world = createWorld( { groundAt, colliders } ), products = createProducts( { colliders, rng: mulberry32( 17 ) } ), topples = createTopples( { colliders } );
	const run = ( seconds, log = [] ) => { for ( let t = 0; t < seconds; t += 1 / 60 ) log.push( ...topples.update( 1 / 60 ) ); return log; };
	return { colliders, world, products, topples, run };

};
const BALL = { radius: 0.0087 };

describe( 'shelves pushed over', () => {

	afterAll( () => useSite( 'field' ) );

	it( 'groups the shelves in 16 runs of three pieces, in two rows of eight', () => {

		const { topples } = setup();
		expect( topples.runs ).toHaveLength( 16 );
		expect( topples.runs.every( ( r ) => r.pieces.length === 3 && r.height === 2.2 && r.halfX === 0.45 && r.halfZ === 4 ) ).toBe( true );
		expect( new Set( topples.runs.map( ( r ) => r.row ) ).size ).toBe( 2 );
		expect( topples.of( 'shelfN3t' ).id ).toBe( 'shelfN3' );
		expect( topples.of( 'wallN' ) ).toBeNull();

	} );

	it( 'rests askew on the next run of its row, which stands, and knocks nothing over', () => {

		const { topples, run } = setup();
		expect( topples.push( 'shelfN2', 1, 'you' ) ).toBe( true );
		expect( topples.push( 'shelfN2', 1, 'you' ) ).toBe( false ); // already going
		const log = run( 3 );
		expect( log.map( ( e ) => [ e.type, e.run.id ] ) ).toEqual( [ [ 'toppled', 'shelfN2' ], [ 'landed', 'shelfN2' ] ] );
		const r = topples.get( 'shelfN2' ), n = topples.get( 'shelfN3' );
		expect( r ).toMatchObject( { state: 'down', on: 'shelfN3' } );
		expect( n.state ).toBe( 'up' );
		// An aisle is 2 m and a run 2.2 m high: it rests 65 degrees from upright, its top against the next run's face.
		const aisle = n.x - r.x - r.halfX - n.halfX;
		expect( aisle ).toBeCloseTo( 2, 6 );
		expect( r.angle ).toBeCloseTo( Math.asin( aisle / r.height ), 6 );
		// The room under it is never enough to crouch (0.95 m), and enough to crawl along the face it rests on.
		const k = topples.shape( r );
		expect( k.contact ).toBeCloseTo( aisle, 6 );
		expect( r.height * Math.cos( r.angle ) ).toBeLessThan( 0.95 );
		expect( k.contact - k.crawl ).toBeGreaterThan( 0.6 );
		// A run something rests on is not pushed back into it.
		expect( topples.push( 'shelfN3', - 1 ) ).toBe( false );

	} );

	it( 'is crawled under, not crouched under, and stops a ball in its way', () => {

		const { topples, world, run } = setup(), r = topples.get( 'shelfN2' );
		topples.push( 'shelfN2', 1 ); run( 3 );
		const k = topples.shape( r ), x = k.foot + ( k.crawl + k.contact ) / 2, z0 = r.z - r.halfZ - 1.5;
		const go = ( stance ) => {

			const mover = createMover( { id: stance, world } ), s = mover.state;
			mover.teleport( { x, y: 0, z: z0 }, Math.PI );
			const input = { moveX: 0, moveZ: 1, yaw: Math.PI, pitch: 0, sprint: false, crouch: stance === 'crouch', prone: stance === 'prone', lean: 0, slide: false, vault: false };
			for ( let t = 0; t < 1.5; t += 1 / 60 ) mover.step( 1 / 60, { ...input, moveZ: 0 } ); // down first, out in the open
			for ( let t = 0; t < 30 && s.pos.z < r.z + r.halfZ + 0.5; t += 1 / 60 ) mover.step( 1 / 60, input );
			return s.pos.z;

		};
		expect( go( 'prone' ) ).toBeGreaterThan( r.z + r.halfZ );
		expect( go( 'crouch' ) ).toBeLessThan( r.z - r.halfZ );
		// Across the aisle at a crouched eye's height, a ball breaks on it.
		const hit = world.segmentCast( { x: r.x - 1.5, y: 1.1, z: r.z }, { x: r.x + 4, y: 1.1, z: r.z }, BALL );
		expect( hit.colliderId ).toMatch( /^shelfN2/ );
		expect( topples.blocked( x, r.z ) ).toBe( true );

	} );

	it( 'goes on to the floor when the run it rests on goes over', () => {

		const { topples, run } = setup();
		topples.push( 'shelfN2', 1 ); run( 3 );
		expect( topples.push( 'shelfN3', 1 ) ).toBe( true ); // the way it leans
		run( 3 );
		expect( topples.get( 'shelfN3' ) ).toMatchObject( { state: 'down', on: 'shelfN4' } );
		expect( topples.get( 'shelfN2' ) ).toMatchObject( { state: 'down', on: null } );
		expect( topples.get( 'shelfN2' ).angle ).toBeCloseTo( Math.PI / 2, 6 );

	} );

	it( 'takes its angle from upright to its rest, slowly then fast', () => {

		const { topples } = setup(), r = topples.get( 'shelfS1' );
		topples.push( 'shelfS1', - 1 );
		const at = [];
		for ( let t = 0; t < T.fallTime + 0.1; t += 1 / 60 ) { topples.update( 1 / 60 ); at.push( r.angle ); }
		expect( at[ 0 ] ).toBeLessThan( 0.01 );
		expect( at.at( - 1 ) ).toBeCloseTo( Math.asin( 2 / 2.2 ), 6 );
		for ( let i = 1; i < at.length; i ++ ) expect( at[ i ] ).toBeGreaterThanOrEqual( at[ i - 1 ] );
		expect( at[ Math.floor( at.length / 3 ) ] ).toBeLessThan( Math.PI / 8 ); // a third of the time, a small part of the way

	} );

	it( 'leaves a low slab in the aisle and nothing where it stood, for a ball, a body and an eye', () => {

		const { topples, world, run } = setup(), r = topples.get( 'shelfN7' ); // the last of its row: nothing to rest on, it falls flat
		const through = [ { x: r.x - 1.5, y: 1.6, z: r.z + 1 }, { x: r.x + 5, y: 1.6, z: r.z + 1 } ];
		expect( world.segmentCast( ...through ).colliderId ).toMatch( /^shelfN7/ );
		topples.push( 'shelfN7', 1 );
		const log = run( 2 );
		expect( log.map( ( e ) => e.type ) ).toEqual( [ 'toppled', 'landed' ] );
		// At eye height nothing is in the way any more, for an eye or a ball.
		expect( world.segmentCast( ...through ) ).toBeNull();
		expect( world.segmentCast( ...through, BALL ) ).toBeNull();
		// It lies east of where it stood: its height (2.2 m) out from its east face, its depth (0.9 m) high.
		const k = topples.zone( r );
		expect( k.x0 ).toBeCloseTo( r.x + r.halfX, 6 ); expect( k.x1 ).toBeCloseTo( r.x + r.halfX + 2.2, 6 ); expect( k.top ).toBeCloseTo( 2 * r.halfX, 6 ); expect( k.top ).toBeCloseTo( 0.9, 6 );
		const low = world.segmentCast( { x: r.x - 1.5, y: 0.45, z: r.z }, { x: r.x + 5, y: 0.45, z: r.z }, BALL );
		expect( low.colliderId ).toBe( 'shelfN7a' );
		expect( low.point.x ).toBeCloseTo( k.x0, 2 );
		expect( world.supportAt( r.x + 1.7, r.z, 3 ) ).toMatchObject( { y: 0.9, colliderId: 'shelfN7a' } );
		expect( world.supportAt( r.x, r.z, 3 ).y ).toBe( 0 ); // where it stood: the bare floor
		// A body walks across where it stood, and is stopped by the slab.
		const mover = createMover( { id: 'w', world } ), s = mover.state;
		mover.teleport( { x: r.x - 2, y: 0, z: r.z + 2 }, - Math.PI / 2 );
		for ( let t = 0; t < 3; t += 1 / 60 ) mover.step( 1 / 60, { moveX: 0, moveZ: 0.5, yaw: - Math.PI / 2, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false } );
		expect( s.pos.x ).toBeGreaterThan( r.x - r.halfX ); expect( s.pos.x ).toBeLessThan( k.x0 ); // inside where it stood, short of where it lies
		expect( topples.blocked( r.x + 1.7, r.z ) ).toBe( true );
		expect( topples.blocked( r.x - 1.7, r.z ) ).toBe( false );

	} );

	it( 'stands up again as it was: the pieces, the crawl bay and the rack a ball flies through', () => {

		const { topples, world, colliders, run } = setup(), r = topples.get( 'shelfN7' );
		const before = JSON.stringify( r.pieces.map( ( c ) => [ c.center, c.half, c.size, c.walkable, c.vaultable, c.lift ] ) ), cast = r.pieces.map( ( c ) => c.flightCast );
		expect( cast.every( ( f ) => typeof f === 'function' ) ).toBe( true );
		topples.push( 'shelfN7', 1 ); run( 2 );
		expect( r.pieces.every( ( c ) => c.flightCast === undefined ) ).toBe( true );
		expect( topples.raise( 'shelfN6' ) ).toBe( false ); // it stands
		expect( topples.raise( 'shelfN7' ) ).toBe( true );
		expect( JSON.stringify( r.pieces.map( ( c ) => [ c.center, c.half, c.size, c.walkable, c.vaultable, c.lift ] ) ) ).toBe( before ); // back at once
		expect( r.pieces.map( ( c ) => c.flightCast ) ).toEqual( cast );
		const log = run( 2 );
		expect( log.map( ( e ) => e.type ) ).toEqual( [ 'raised' ] );
		expect( r ).toMatchObject( { state: 'up', angle: 0, dir: 0 } );
		expect( world.segmentCast( { x: r.x - 1.5, y: 1.6, z: r.z + 1 }, { x: r.x + 5, y: 1.6, z: r.z + 1 } ).colliderId ).toMatch( /^shelfN7/ );
		expect( topples.blocked( r.x + 1.7, r.z ) ).toBe( false );
		expect( colliders.find( ( c ) => c.id === 'shelfN7t' ).bay ).toBeTruthy();
		// A new round stands everything up.
		topples.push( 'shelfS0', 1 ); run( 9 ); topples.reset();
		expect( topples.runs.every( ( k ) => k.state === 'up' && k.pieces.every( ( c ) => c.center.y > 0 ) ) ).toBe( true );

	} );

} );
