// The ball reservoirs of the elements mode: spawn, take, reach, respawn, draw.
import { describe, it, expect } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createReservoirs, RESERVOIR_DEFAULTS } from '../../src/sim/reservoirs.js';
import { mulberry32 } from '../../src/sim/rng.js';

const TYPES = [ 'reservoirSpawned', 'reservoirTaken' ];

function setup( { spots = [ { x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 } ], seed = 1, params } = {} ) {

	const bus = createBus(), log = [];
	for ( const type of TYPES ) bus.on( type, ( e ) => log.push( { type, ...e } ) );
	const r = createReservoirs( { bus, spots, rng: mulberry32( seed ), params } );
	const of = ( type ) => log.filter( ( e ) => e.type === type );
	const body = ( id, x, z, o = {} ) => ( { id, pos: { x, y: 0, z }, alive: true, ...o } );
	return { bus, r, of, body, log };

}

describe( 'start', () => {

	it( 'fills every spot, with an event each', () => {

		const { r, of } = setup();
		expect( r.list() ).toHaveLength( 2 );
		expect( r.at( 0 ) ).not.toBe( null );
		expect( r.at( 1 ) ).not.toBe( null );
		expect( r.at( 0 ).balls ).toBe( RESERVOIR_DEFAULTS.balls[ r.at( 0 ).kind ] );
		expect( of( 'reservoirSpawned' ) ).toHaveLength( 2 );

	} );

	it( 'spawn events carry spot, kind, balls, pos and t', () => {

		const { r, of } = setup();
		expect( of( 'reservoirSpawned' )[ 1 ] ).toEqual( {
			type: 'reservoirSpawned', spotId: 1, kind: r.at( 1 ).kind, balls: r.at( 1 ).balls, pos: { x: 10, y: 0, z: 0 }, t: 0,
		} );

	} );

} );

describe( 'take', () => {

	it( 'within the radius only', () => {

		const { r, of, body } = setup();
		r.update( 1, [ body( 'a', 0.95, 0 ) ] );
		expect( of( 'reservoirTaken' ) ).toHaveLength( 0 );
		r.update( 2, [ body( 'a', 0.85, 0 ) ] );
		expect( of( 'reservoirTaken' ) ).toHaveLength( 1 );
		expect( r.at( 0 ) ).toBe( null );

	} );

	it( 'the event says who, what and where', () => {

		const { r, of, body } = setup();
		const { kind, balls } = r.at( 0 );
		r.update( 3, [ body( 'a', 0, 0 ) ] );
		expect( of( 'reservoirTaken' )[ 0 ] ).toEqual( {
			type: 'reservoirTaken', spotId: 0, playerId: 'a', kind, balls, pos: { x: 0, y: 0, z: 0 }, t: 3,
		} );

	} );

	it( 'the height of the feet must be within reach', () => {

		const { r, of } = setup();
		r.update( 1, [ { id: 'a', pos: { x: 0, y: 2, z: 0 }, alive: true } ] );
		expect( of( 'reservoirTaken' ) ).toHaveLength( 0 );
		r.update( 2, [ { id: 'a', pos: { x: 0, y: - 1.2, z: 0 }, alive: true } ] );
		expect( of( 'reservoirTaken' ) ).toHaveLength( 1 );

	} );

	it( 'a dead body takes nothing', () => {

		const { r, of, body } = setup();
		r.update( 1, [ body( 'a', 0, 0, { alive: false } ) ] );
		expect( of( 'reservoirTaken' ) ).toHaveLength( 0 );
		expect( r.at( 0 ) ).not.toBe( null );

	} );

	it( 'the nearest body takes it, one body only', () => {

		const { r, of, body } = setup();
		r.update( 1, [ body( 'far', 0.6, 0 ), body( 'near', 0.2, 0 ) ] );
		const e = of( 'reservoirTaken' );
		expect( e ).toHaveLength( 1 );
		expect( e[ 0 ].playerId ).toBe( 'near' );

	} );

	it( 'a tie goes to the first in the array', () => {

		const { r, of, body } = setup();
		r.update( 1, [ body( 'first', 0.5, 0 ), body( 'second', - 0.5, 0 ) ] );
		expect( of( 'reservoirTaken' )[ 0 ].playerId ).toBe( 'first' );

	} );

	it( 'a dead body nearer does not block a live one', () => {

		const { r, of, body } = setup();
		r.update( 1, [ body( 'dead', 0, 0, { alive: false } ), body( 'live', 0.5, 0 ) ] );
		expect( of( 'reservoirTaken' )[ 0 ].playerId ).toBe( 'live' );

	} );

	it( 'a body can take several spots in one update', () => {

		const { r, of, body } = setup( { spots: [ { x: 0, y: 0, z: 0 }, { x: 0.5, y: 0, z: 0 } ] } );
		r.update( 1, [ body( 'a', 0.25, 0 ) ] );
		expect( of( 'reservoirTaken' ).map( ( e ) => e.spotId ) ).toEqual( [ 0, 1 ] );
		expect( r.list() ).toHaveLength( 0 );

	} );

	it( 'an empty spot gives nothing', () => {

		const { r, of, body } = setup();
		r.update( 1, [ body( 'a', 0, 0 ) ] );
		r.update( 2, [ body( 'a', 0, 0 ) ] );
		expect( of( 'reservoirTaken' ) ).toHaveLength( 1 );

	} );

} );

describe( 'respawn', () => {

	it( 'only after the delay, with an event', () => {

		const { r, of, body } = setup();
		r.update( 10, [ body( 'a', 0, 0 ) ] );
		expect( r.at( 0 ) ).toBe( null );
		r.update( 24.9, [] );
		expect( r.at( 0 ) ).toBe( null );
		expect( of( 'reservoirSpawned' ) ).toHaveLength( 2 );
		r.update( 25, [] );
		expect( r.at( 0 ) ).not.toBe( null );
		const e = of( 'reservoirSpawned' );
		expect( e ).toHaveLength( 3 );
		expect( e[ 2 ] ).toMatchObject( { spotId: 0, t: 25 } );

	} );

	it( 'a body standing there takes the new one at once', () => {

		const { r, of, body } = setup( { params: { respawn: 5 } } );
		const a = body( 'a', 0, 0 );
		r.update( 1, [ a ] );
		r.update( 6, [ a ] );
		expect( of( 'reservoirTaken' ) ).toHaveLength( 2 );
		expect( of( 'reservoirTaken' )[ 1 ].t ).toBe( 6 );

	} );

	it( 'uses params.respawn', () => {

		const { r, body } = setup( { params: { respawn: 2 } } );
		r.update( 1, [ body( 'a', 0, 0 ) ] );
		r.update( 3, [] );
		expect( r.at( 0 ) ).not.toBe( null );

	} );

} );

describe( 'draw', () => {

	it( 'paint is the most common and every kind appears', () => {

		const spots = Array.from( { length: 2000 }, ( _, i ) => ( { x: i, y: 0, z: 0 } ) );
		const { r } = setup( { spots, seed: 7 } );
		const n = {};
		for ( const s of r.list() ) n[ s.kind ] = ( n[ s.kind ] ?? 0 ) + 1;
		for ( const k of Object.keys( RESERVOIR_DEFAULTS.weights ) ) expect( n[ k ] ).toBeGreaterThan( 0 );
		for ( const k of [ 'frost', 'magma', 'bounce', 'gravity' ] ) expect( n.paint ).toBeGreaterThan( n[ k ] );
		expect( n.paint / 2000 ).toBeGreaterThan( 0.5 );
		expect( n.paint / 2000 ).toBeLessThan( 0.7 );

	} );

	it( 'the balls follow the kind', () => {

		const spots = Array.from( { length: 200 }, ( _, i ) => ( { x: i, y: 0, z: 0 } ) );
		const { r } = setup( { spots } );
		for ( const s of r.list() ) expect( s.balls ).toBe( RESERVOIR_DEFAULTS.balls[ s.kind ] );

	} );

	it( 'the same seed and events give the same game', () => {

		const run = ( seed ) => {

			const spots = Array.from( { length: 8 }, ( _, i ) => ( { x: i * 3, y: 0, z: 0 } ) );
			const { r, log, body } = setup( { spots, seed, params: { respawn: 4 } } );
			for ( let t = 1; t <= 40; t ++ ) r.update( t, [ body( 'a', ( t % 8 ) * 3, 0 ) ] );
			return JSON.stringify( log );

		};
		expect( run( 5 ) ).toBe( run( 5 ) );
		expect( run( 5 ) ).not.toBe( run( 6 ) );

	} );

} );

describe( 'nearest', () => {

	it( 'is the full spot nearest in flat distance', () => {

		const { r } = setup( { spots: [ { x: 0, y: 0, z: 0 }, { x: 10, y: 5, z: 0 } ] } );
		expect( r.nearest( { x: 8, y: 0, z: 0 } ) ).toMatchObject( { spotId: 1, pos: { x: 10, y: 5, z: 0 }, kind: r.at( 1 ).kind, balls: r.at( 1 ).balls } );
		expect( r.nearest( { x: 1, y: 9, z: 0 } ).spotId ).toBe( 0 );

	} );

	it( 'skips empty spots, and is null when none is full', () => {

		const { r, body } = setup();
		r.update( 1, [ body( 'a', 0, 0 ) ] );
		expect( r.nearest( { x: 0, y: 0, z: 0 } ).spotId ).toBe( 1 );
		r.update( 2, [ body( 'b', 10, 0 ) ] );
		expect( r.nearest( { x: 0, y: 0, z: 0 } ) ).toBe( null );

	} );

} );

describe( 'reset and list', () => {

	it( 'list holds the full spots only', () => {

		const { r, body } = setup();
		r.update( 1, [ body( 'a', 10, 0 ) ] );
		expect( r.list().map( ( s ) => s.spotId ) ).toEqual( [ 0 ] );

	} );

	it( 'reset fills every spot again, with events at t', () => {

		const { r, of, body } = setup();
		r.update( 1, [ body( 'a', 0, 0 ), body( 'b', 10, 0 ) ] );
		expect( r.list() ).toHaveLength( 0 );
		r.reset( 50 );
		expect( r.list() ).toHaveLength( 2 );
		const e = of( 'reservoirSpawned' );
		expect( e ).toHaveLength( 4 );
		expect( e[ 2 ].t ).toBe( 50 );

	} );

	it( 'dispose does not throw', () => {

		const { r } = setup();
		expect( () => r.dispose() ).not.toThrow();

	} );

} );

describe( 'dropped reservoirs', () => {

	const drops = ( h ) => { h.bus.on( 'reservoirGone', ( e ) => h.log.push( { type: 'reservoirGone', ...e } ) ); return h; };

	it( 'lies where it was let go, with an event that says dropped', () => {

		const { r, of } = drops( setup() );
		const id = r.drop( { x: 5, y: 2, z: 5 }, { kind: 'frost', balls: 4 }, 3 );
		expect( typeof id ).toBe( 'string' );
		expect( of( 'reservoirSpawned' ).at( - 1 ) ).toEqual( { type: 'reservoirSpawned', spotId: id, kind: 'frost', balls: 4, pos: { x: 5, y: 2, z: 5 }, t: 3, dropped: true } );
		expect( r.list().find( ( q ) => q.spotId === id ) ).toMatchObject( { kind: 'frost', balls: 4, dropped: true } );

	} );

	it( 'drops nothing for an empty reservoir', () => {

		const { r, of } = drops( setup() );
		expect( r.drop( { x: 5, y: 0, z: 5 }, { kind: 'paint', balls: 0 }, 1 ) ).toBe( null );
		expect( of( 'reservoirSpawned' ) ).toHaveLength( 2 );

	} );

	it( 'is taken once by a live body in reach, and never comes back', () => {

		const { r, of, body } = drops( setup() );
		const id = r.drop( { x: 5, y: 0, z: 5 }, { kind: 'magma', balls: 2 }, 1 );
		r.update( 2, [ body( 'dead', 5, 5, { alive: false } ), body( 'high', 5, 5, { pos: { x: 5, y: 3, z: 5 } } ) ] );
		expect( of( 'reservoirTaken' ) ).toHaveLength( 0 );
		r.update( 3, [ body( 'a', 5.2, 5 ) ] );
		expect( of( 'reservoirTaken' ) ).toEqual( [ { type: 'reservoirTaken', spotId: id, playerId: 'a', kind: 'magma', balls: 2, pos: { x: 5, y: 0, z: 5 }, t: 3, dropped: true } ] );
		r.update( 100, [ body( 'a', 5.2, 5 ) ] );
		expect( of( 'reservoirTaken' ) ).toHaveLength( 1 );
		expect( r.list().some( ( q ) => q.spotId === id ) ).toBe( false );

	} );

	it( 'goes when its time is up, with an event', () => {

		const { r, of } = drops( setup() );
		const id = r.drop( { x: 5, y: 0, z: 5 }, { kind: 'paint', balls: 9 }, 10 );
		r.update( 10 + RESERVOIR_DEFAULTS.dropLife - 0.1, [] );
		expect( of( 'reservoirGone' ) ).toHaveLength( 0 );
		r.update( 10 + RESERVOIR_DEFAULTS.dropLife, [] );
		expect( of( 'reservoirGone' ) ).toEqual( [ { type: 'reservoirGone', spotId: id, t: 10 + RESERVOIR_DEFAULTS.dropLife } ] );

	} );

	it( 'keeps no more than dropMax, the oldest goes first', () => {

		const { r, of } = drops( setup( { params: { dropMax: 2 } } ) );
		const a = r.drop( { x: 5, y: 0, z: 5 }, { kind: 'paint', balls: 1 }, 1 );
		r.drop( { x: 6, y: 0, z: 5 }, { kind: 'paint', balls: 1 }, 1 );
		r.drop( { x: 7, y: 0, z: 5 }, { kind: 'paint', balls: 1 }, 1 );
		expect( of( 'reservoirGone' ).map( ( e ) => e.spotId ) ).toEqual( [ a ] );
		expect( r.list().filter( ( q ) => q.dropped ) ).toHaveLength( 2 );

	} );

	it( 'counts for nearest, and a reset clears them', () => {

		const { r, of } = drops( setup() );
		const id = r.drop( { x: 5, y: 0, z: 0.5 }, { kind: 'bounce', balls: 3 }, 1 );
		expect( r.nearest( { x: 5, y: 0, z: 0 } ).spotId ).toBe( id );
		r.reset( 4 );
		expect( of( 'reservoirGone' ).map( ( e ) => e.spotId ) ).toEqual( [ id ] );
		expect( r.list().some( ( q ) => q.dropped ) ).toBe( false );

	} );

} );
