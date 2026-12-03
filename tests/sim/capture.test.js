// The capture points of the elements mode: take, hold, contest, score, bonus, reset.
import { describe, it, expect } from 'vitest';
import { createBus } from '../../src/core/bus.js';
import { createCapture, CAPTURE_DEFAULTS } from '../../src/sim/capture.js';

const TYPES = [ 'pointChanged', 'pointCaptured', 'territoryScore' ];
const TEAMS = { r1: 'red', r2: 'red', b1: 'blue', b2: 'blue' };

function setup( { points = [ { id: 'A', name: 'Alpha', x: 0, y: 0, z: 0 } ], params } = {} ) {

	const bus = createBus(), log = [];
	for ( const type of TYPES ) bus.on( type, ( e ) => log.push( { type, ...e } ) );
	const c = createCapture( { bus, points, teamOf: ( id ) => TEAMS[ id ], params } );
	const of = ( type ) => log.filter( ( e ) => e.type === type );
	const body = ( id, x = 0, z = 0, o = {} ) => ( { id, team: TEAMS[ id ], pos: { x, y: 0, z }, alive: true, ...o } );
	// Runs from t0 to t1 in steps of 0.5 s with the same bodies.
	const run = ( t0, t1, bodies ) => { for ( let t = t0; t <= t1 + 1e-9; t += 0.5 ) c.update( t, bodies ); };
	return { bus, c, of, body, run, log };

}

describe( 'taking a point', () => {

	it( 'takes exactly hold seconds', () => {

		const { c, body, run } = setup();
		run( 0, 4.5, [ body( 'r1' ) ] );
		expect( c.owner( 'A' ) ).toBe( null );
		run( 5, 5, [ body( 'r1' ) ] );
		expect( c.owner( 'A' ) ).toBe( 'red' );

	} );

	it( 'more bodies of one team do not go faster', () => {

		const { c, body, run } = setup();
		run( 0, 4.5, [ body( 'r1' ), body( 'r2', 1, 1 ) ] );
		expect( c.owner( 'A' ) ).toBe( null );
		expect( c.list()[ 0 ].progress ).toBeCloseTo( 0.9 );

	} );

	it( 'progress falls when the taker leaves, then the taker is cleared', () => {

		const { c, body, run } = setup();
		run( 0, 2.5, [ body( 'r1' ) ] );
		expect( c.list()[ 0 ].progress ).toBeCloseTo( 0.5 );
		run( 3, 4, [] );
		expect( c.list()[ 0 ].progress ).toBeCloseTo( 0.2 );
		run( 4.5, 5, [] );
		expect( c.list()[ 0 ] ).toMatchObject( { progress: 0, taker: null } );

	} );

	it( 'two teams freeze the progress', () => {

		const { c, body, run } = setup();
		run( 0, 2, [ body( 'r1' ) ] );
		run( 2.5, 6, [ body( 'r1' ), body( 'b1' ) ] );
		expect( c.list()[ 0 ] ).toMatchObject( { progress: 0.4, taker: 'red', contested: true } );
		expect( c.owner( 'A' ) ).toBe( null );

	} );

	it( 'a new taker starts from 0', () => {

		const { c, body, run } = setup();
		run( 0, 3, [ body( 'r1' ) ] );
		c.update( 3.5, [ body( 'b1' ) ] );
		expect( c.list()[ 0 ] ).toMatchObject( { taker: 'blue', progress: 0.1 } );

	} );

	it( 'the owner alone on its point clears a rival progress', () => {

		const { c, body, run } = setup();
		run( 0, 5, [ body( 'r1' ) ] );
		run( 5.5, 7, [ body( 'b1' ) ] );
		expect( c.list()[ 0 ].progress ).toBeGreaterThan( 0 );
		c.update( 7.5, [ body( 'r1' ) ] );
		expect( c.list()[ 0 ] ).toMatchObject( { taker: null, progress: 0, owner: 'red' } );

	} );

	it( 'a rival takes it from the owner and the event says from', () => {

		const { c, of, body, run } = setup();
		run( 0, 5, [ body( 'r1' ) ] );
		run( 5.5, 10.5, [ body( 'b1' ), body( 'b2', 1, 0 ) ] );
		expect( c.owner( 'A' ) ).toBe( 'blue' );
		expect( of( 'pointCaptured' )[ 1 ] ).toEqual( { type: 'pointCaptured', pointId: 'A', team: 'blue', from: 'red', byIds: [ 'b1', 'b2' ], t: 10 } );

	} );

	it( 'a dead body does not count', () => {

		const { c, body, run } = setup();
		run( 0, 6, [ body( 'r1', 0, 0, { alive: false } ) ] );
		expect( c.list()[ 0 ] ).toMatchObject( { owner: null, taker: null } );

	} );

	it( 'a body above the height or beyond the radius does not count', () => {

		const { c, run } = setup();
		const high = { id: 'r1', team: 'red', pos: { x: 0, y: 2.6, z: 0 }, alive: true };
		const far = { id: 'r2', team: 'red', pos: { x: 2.6, y: 0, z: 0 }, alive: true };
		run( 0, 6, [ high, far ] );
		expect( c.owner( 'A' ) ).toBe( null );
		run( 6.5, 12, [ { ...high, pos: { x: 0, y: 2.4, z: 0 } } ] );
		expect( c.owner( 'A' ) ).toBe( 'red' );

	} );

} );

describe( 'score', () => {

	it( 'one point scores perSecond per second', () => {

		const { c, body, run } = setup();
		run( 0, 5, [ body( 'r1' ) ] );
		expect( c.scores() ).toEqual( { red: 0 } );
		run( 5.5, 8, [ body( 'r1' ) ] );
		expect( c.scores() ).toEqual( { red: 3 } );

	} );

	it( 'two points score twice as fast', () => {

		const points = [ { id: 'A', x: 0, y: 0, z: 0 }, { id: 'B', x: 20, y: 0, z: 0 } ];
		const { c, body, run } = setup( { points } );
		run( 0, 5, [ body( 'r1' ), body( 'b1', 20, 0 ) ] );
		run( 5.5, 7, [] );
		expect( c.scores() ).toEqual( { red: 2, blue: 2 } );
		run( 7.5, 8, [] );
		expect( c.held( 'red' ) ).toHaveLength( 1 );
		const one = { points: [ points[ 0 ], { id: 'C', x: 40, y: 0, z: 0 } ] };
		const s2 = setup( one );
		s2.run( 0, 5, [ s2.body( 'r1' ) ] );
		s2.run( 5.5, 5.5, [ s2.body( 'r1', 40, 0 ) ] );
		s2.run( 6, 10.5, [ s2.body( 'r1', 40, 0 ) ] );
		expect( s2.c.held( 'red' ) ).toHaveLength( 2 );

	} );

	it( 'scores() holds whole points', () => {

		const { c, body, run } = setup();
		run( 0, 5, [ body( 'r1' ) ] );
		run( 5.5, 6.5, [ body( 'r1' ) ] );
		expect( c.scores().red ).toBe( 1 );
		expect( Number.isInteger( c.scores().red ) ).toBe( true );

	} );

	it( 'putting a rival out gives the elimination bonus', () => {

		const { c, bus, of } = setup();
		bus.emit( 'playerEliminated', { playerId: 'b1', byId: 'r1', bodyPart: 'torso', t: 3 } );
		expect( c.scores() ).toEqual( { red: CAPTURE_DEFAULTS.elimination, blue: 0 } );
		expect( of( 'territoryScore' ).at( -1 ) ).toMatchObject( { scores: { red: 5, blue: 0 }, t: 3 } );

	} );

	it( 'no bonus for a team kill, a missing byId or an unknown team', () => {

		const { c, bus } = setup();
		bus.emit( 'playerEliminated', { playerId: 'r2', byId: 'r1', bodyPart: 'torso', t: 1 } );
		bus.emit( 'playerEliminated', { playerId: 'b1', bodyPart: 'torso', t: 2 } );
		bus.emit( 'playerEliminated', { playerId: 'b1', byId: 'ghost', bodyPart: 'torso', t: 3 } );
		expect( Object.values( c.scores() ).every( ( v ) => v === 0 ) ).toBe( true );

	} );

} );

describe( 'winner', () => {

	it( 'the team with the most points', () => {

		const { c, bus } = setup();
		bus.emit( 'playerEliminated', { playerId: 'b1', byId: 'r1', t: 1 } );
		expect( c.winner() ).toBe( 'red' );

	} );

	it( 'draw when shared or when nobody scored', () => {

		const { c, bus } = setup();
		expect( c.winner() ).toBe( 'draw' );
		bus.emit( 'playerEliminated', { playerId: 'b1', byId: 'r1', t: 1 } );
		bus.emit( 'playerEliminated', { playerId: 'r1', byId: 'b1', t: 2 } );
		expect( c.winner() ).toBe( 'draw' );

	} );

} );

describe( 'events', () => {

	it( 'pointChanged fires on changes only, not every frame', () => {

		const { of, body, run } = setup();
		run( 0, 3, [ body( 'r1' ) ] );
		expect( of( 'pointChanged' ) ).toHaveLength( 1 );
		expect( of( 'pointChanged' )[ 0 ] ).toEqual( { type: 'pointChanged', pointId: 'A', owner: null, taker: 'red', contested: false, t: 0 } );

	} );

	it( 'pointCaptured and the owner change come together', () => {

		const { of, body, run } = setup();
		run( 0, 5, [ body( 'r1' ) ] );
		expect( of( 'pointCaptured' ) ).toEqual( [ { type: 'pointCaptured', pointId: 'A', team: 'red', from: null, byIds: [ 'r1' ], t: 5 } ] );
		expect( of( 'pointChanged' ).at( -1 ) ).toMatchObject( { owner: 'red', taker: null, t: 5 } );

	} );

	it( 'territoryScore carries scores and held, only when they change', () => {

		const { of, body, run } = setup();
		run( 0, 5, [ body( 'r1' ) ] );
		const n = of( 'territoryScore' ).length;
		expect( of( 'territoryScore' ).at( -1 ) ).toMatchObject( { scores: { red: 0 }, held: { red: 1 } } );
		run( 5.5, 5.5, [ body( 'r1' ) ] );
		expect( of( 'territoryScore' ) ).toHaveLength( n );
		run( 6, 6, [ body( 'r1' ) ] );
		expect( of( 'territoryScore' ).at( -1 ) ).toMatchObject( { scores: { red: 1 }, held: { red: 1 }, t: 6 } );

	} );

} );

describe( 'reset and dispose', () => {

	it( 'reset makes everything neutral and emits', () => {

		const { c, of, body, run } = setup();
		run( 0, 8, [ body( 'r1' ) ] );
		const changes = of( 'pointChanged' ).length, scoreEvents = of( 'territoryScore' ).length;
		c.reset();
		expect( c.owner( 'A' ) ).toBe( null );
		expect( c.scores() ).toEqual( { red: 0 } );
		expect( of( 'pointChanged' ) ).toHaveLength( changes + 1 );
		expect( of( 'territoryScore' ) ).toHaveLength( scoreEvents + 1 );
		c.update( 100, [] );
		expect( c.scores() ).toEqual( { red: 0 } );

	} );

	it( 'dispose stops the elimination bonus', () => {

		const { c, bus } = setup();
		c.dispose();
		bus.emit( 'playerEliminated', { playerId: 'b1', byId: 'r1', t: 1 } );
		expect( c.scores() ).toEqual( {} );

	} );

} );

describe( 'determinism', () => {

	it( 'same inputs twice give the same list and scores', () => {

		const play = () => {

			const { c, body, run } = setup();
			run( 0, 6, [ body( 'r1' ) ] );
			run( 6.5, 12, [ body( 'b1' ), body( 'r2' ) ] );
			run( 12.5, 20, [ body( 'b1' ) ] );
			return JSON.stringify( [ c.list(), c.scores(), c.winner() ] );

		};
		expect( play() ).toBe( play() );

	} );

} );
