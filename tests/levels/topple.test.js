// Shelves pushed over (src/levels/topple.js), on the supermarket's real colliders and world: a run
// falls flat into the aisle and knocks the next ones of its row like dominoes, the world has a low
// slab where it lies and nothing where it stood, and a run raised is back as it was.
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

	it( 'groups the shelves in 14 runs of three pieces, in two rows of seven', () => {

		const { topples } = setup();
		expect( topples.runs ).toHaveLength( 14 );
		expect( topples.runs.every( ( r ) => r.pieces.length === 3 && r.height === 2.2 && r.halfX === 0.45 && r.halfZ === 4 ) ).toBe( true );
		expect( new Set( topples.runs.map( ( r ) => r.row ) ).size ).toBe( 2 );
		expect( topples.of( 'shelfN3t' ).id ).toBe( 'shelfN3' );
		expect( topples.of( 'wallN' ) ).toBeNull();

	} );

	it( 'falls flat in fallTime and knocks the rest of its row over, one after the other, not the other row', () => {

		const { topples, run } = setup();
		expect( topples.push( 'shelfN2', 1, 'you' ) ).toBe( true );
		expect( topples.push( 'shelfN2', 1, 'you' ) ).toBe( false ); // already going
		const log = run( 8 );
		const toppled = log.filter( ( e ) => e.type === 'toppled' ).map( ( e ) => e.run.id ), landed = log.filter( ( e ) => e.type === 'landed' ).map( ( e ) => e.run.id );
		expect( toppled ).toEqual( [ 'shelfN2', 'shelfN3', 'shelfN4', 'shelfN5', 'shelfN6' ] );
		expect( landed ).toEqual( toppled );
		expect( log.every( ( e ) => e.by === 'you' ) ).toBe( true );
		expect( log.filter( ( e ) => e.type === 'toppled' ).slice( 1 ).every( ( e ) => e.knockedBy ) ).toBe( true );
		for ( const r of topples.runs ) expect( r.state, r.id ).toBe( toppled.includes( r.id ) ? 'down' : 'up' );
		// Each one is knocked while the one before still falls.
		const t = ( type, id ) => log.findIndex( ( e ) => e.type === type && e.run.id === id );
		expect( t( 'toppled', 'shelfN3' ) ).toBeLessThan( t( 'landed', 'shelfN2' ) );

	} );

	it( 'still reaches the next run: an aisle is 2.5 m wide, a run 2.2 m high, and the reach makes up the rest', () => {

		const { topples } = setup(), [ a, b ] = topples.runs.filter( ( r ) => r.row === 'shelfN' ).sort( ( p, q ) => p.x - q.x );
		const aisle = b.x - a.x - a.halfX - b.halfX;
		expect( aisle ).toBeCloseTo( 2.5, 6 );
		expect( aisle ).toBeLessThanOrEqual( a.height + T.reach );
		expect( aisle - a.height ).toBeLessThan( 0.35 ); // what the fall does not cover, under the 0.35 m of reach
		// A row too far apart does not go like dominoes: with no reach, only the run pushed falls.
		const { topples: far, run } = ( () => { const s = setup(); return s; } )();
		far.params.reach = 0;
		far.push( 'shelfN0', 1 );
		expect( run( 6 ).filter( ( e ) => e.type === 'toppled' ).map( ( e ) => e.run.id ) ).toEqual( [ 'shelfN0' ] );

	} );

	it( 'takes its angle from upright to flat, slowly then fast', () => {

		const { topples } = setup(), r = topples.get( 'shelfS1' );
		topples.push( 'shelfS1', - 1 );
		const at = [];
		for ( let t = 0; t < T.fallTime + 0.1; t += 1 / 60 ) { topples.update( 1 / 60 ); at.push( r.angle ); }
		expect( at[ 0 ] ).toBeLessThan( 0.01 );
		expect( at.at( - 1 ) ).toBeCloseTo( Math.PI / 2, 6 );
		for ( let i = 1; i < at.length; i ++ ) expect( at[ i ] ).toBeGreaterThanOrEqual( at[ i - 1 ] );
		expect( at[ Math.floor( at.length / 2 ) ] ).toBeLessThan( Math.PI / 4 ); // half the time, less than half the way

	} );

	it( 'leaves a low slab in the aisle and nothing where it stood, for a ball, a body and an eye', () => {

		const { topples, world, run } = setup(), r = topples.get( 'shelfN6' ); // the last of its row: it knocks nothing
		const through = [ { x: r.x - 3, y: 1.6, z: r.z + 1 }, { x: r.x + 5, y: 1.6, z: r.z + 1 } ];
		expect( world.segmentCast( ...through ).colliderId ).toMatch( /^shelfN6/ );
		topples.push( 'shelfN6', 1 );
		const log = run( 2 );
		expect( log.map( ( e ) => e.type ) ).toEqual( [ 'toppled', 'landed' ] );
		// At eye height nothing is in the way any more, for an eye or a ball.
		expect( world.segmentCast( ...through ) ).toBeNull();
		expect( world.segmentCast( ...through, BALL ) ).toBeNull();
		// It lies east of where it stood: its height (2.2 m) out from its east face, its depth (0.9 m) high.
		const k = topples.zone( r );
		expect( k.x0 ).toBeCloseTo( r.x + r.halfX, 6 ); expect( k.x1 ).toBeCloseTo( r.x + r.halfX + 2.2, 6 ); expect( k.top ).toBeCloseTo( 2 * r.halfX, 6 ); expect( k.top ).toBeCloseTo( 0.9, 6 );
		const low = world.segmentCast( { x: r.x - 3, y: 0.45, z: r.z }, { x: r.x + 5, y: 0.45, z: r.z }, BALL );
		expect( low.colliderId ).toBe( 'shelfN6a' );
		expect( low.point.x ).toBeCloseTo( k.x0, 2 );
		expect( world.supportAt( r.x + 1.7, r.z, 3 ) ).toMatchObject( { y: 0.9, colliderId: 'shelfN6a' } );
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

		const { topples, world, colliders, run } = setup(), r = topples.get( 'shelfN6' );
		const before = JSON.stringify( r.pieces.map( ( c ) => [ c.center, c.half, c.size, c.walkable, c.vaultable, c.lift ] ) ), cast = r.pieces.map( ( c ) => c.flightCast );
		expect( cast.every( ( f ) => typeof f === 'function' ) ).toBe( true );
		topples.push( 'shelfN6', 1 ); run( 2 );
		expect( r.pieces.every( ( c ) => c.flightCast === undefined ) ).toBe( true );
		expect( topples.raise( 'shelfN5' ) ).toBe( false ); // it stands
		expect( topples.raise( 'shelfN6' ) ).toBe( true );
		expect( JSON.stringify( r.pieces.map( ( c ) => [ c.center, c.half, c.size, c.walkable, c.vaultable, c.lift ] ) ) ).toBe( before ); // back at once
		expect( r.pieces.map( ( c ) => c.flightCast ) ).toEqual( cast );
		const log = run( 2 );
		expect( log.map( ( e ) => e.type ) ).toEqual( [ 'raised' ] );
		expect( r ).toMatchObject( { state: 'up', angle: 0, dir: 0 } );
		expect( world.segmentCast( { x: r.x - 3, y: 1.6, z: r.z + 1 }, { x: r.x + 5, y: 1.6, z: r.z + 1 } ).colliderId ).toMatch( /^shelfN6/ );
		expect( topples.blocked( r.x + 1.7, r.z ) ).toBe( false );
		expect( colliders.find( ( c ) => c.id === 'shelfN6t' ).bay ).toBeTruthy();
		// A new round stands everything up.
		topples.push( 'shelfS0', 1 ); run( 9 ); topples.reset();
		expect( topples.runs.every( ( k ) => k.state === 'up' && k.pieces.every( ( c ) => c.center.y > 0 ) ) ).toBe( true );

	} );

} );
