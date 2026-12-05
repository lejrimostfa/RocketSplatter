// The points mode of the rules (src/sim/rulesPoints.js through rules.js):
// a hit scores and the victim comes back; the cell stops a player scoring
// and being scored on; the match ends on time with the best score.
import { describe, it, expect } from 'vitest';
import { createRules } from '../../src/sim/rules.js';
import { createBus } from '../../src/core/bus.js';
import { POINTS_DEFAULTS, createPoints } from '../../src/sim/rulesPoints.js';

let nextProj = 1;
const EVENTS = [ 'hitAdjudicated', 'playerEliminated', 'roundEnded', 'scoreUpdated', 'playerRespawned', 'playerJailed', 'playerReleased', 'cellClock', 'respawnClock', 'matchClock' ];

function setup( config = {} ) {

	const bus = createBus(), log = [];
	for ( const type of EVENTS ) bus.on( type, ( e ) => log.push( { type, ...e } ) );
	const rules = createRules( { bus, config: { scoring: 'points', roundTime: 60, ...config } } );
	// Free for all: every player is his own team.
	for ( const id of [ 'you', 'bot1', 'bot2' ] ) rules.addPlayer( { id, team: id } );
	const hit = ( shooterId, playerId ) => {

		const projId = nextProj ++;
		bus.emit( 'shotFired', { projId, shooterId, origin: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: - 85 }, color: 'red', t: rules.time } );
		bus.emit( 'paintballImpact', { projId, shooterId, playerId, bodyPart: 'torso', outcome: 'break', colliderId: null, surface: 'fabric', t: rules.time } );
		return log.filter( ( e ) => e.type === 'hitAdjudicated' ).at( - 1 );

	};

	rules.startRound(); rules.update( rules.config.countdown + 0.01 );
	const of = ( type ) => log.filter( ( e ) => e.type === type );
	return { bus, log, rules, hit, of };

}

describe( 'points mode', () => {

	it( 'scores a valid hit, keeps the round live, brings the victim back after the delay', () => {

		const { rules, hit, of } = setup();
		expect( hit( 'you', 'bot1' ).valid ).toBe( true );
		expect( rules.scores() ).toEqual( { you: 1, bot1: 0, bot2: 0 } );
		expect( of( 'scoreUpdated' ).at( - 1 ) ).toMatchObject( { playerId: 'you', score: 1 } );
		expect( rules.state ).toBe( 'live' );
		expect( rules.isAlive( 'bot1' ) ).toBe( false );
		// Out: a second ball on him counts for nothing.
		expect( hit( 'bot2', 'bot1' ).reason ).toBe( 'victimOut' );
		rules.update( POINTS_DEFAULTS.respawnDelay - 0.1 );
		expect( rules.isAlive( 'bot1' ) ).toBe( false );
		expect( of( 'respawnClock' ).map( ( e ) => e.left ) ).toContain( 1 );
		rules.update( 0.2 );
		expect( rules.isAlive( 'bot1' ) ).toBe( true );
		expect( of( 'playerRespawned' ) ).toHaveLength( 1 );
		expect( hit( 'bot2', 'bot1' ).valid ).toBe( true );
		expect( rules.scores() ).toEqual( { you: 1, bot1: 0, bot2: 1 } );

	} );

	it( 'keeps a jailed player from scoring and from being scored on, then lets him out', () => {

		const { rules, hit, of } = setup();
		expect( rules.jail( 'you', 5, 'clerk1' ) ).toBe( true );
		expect( rules.jail( 'you', 5 ) ).toBe( false ); // there already
		expect( of( 'playerJailed' ) ).toEqual( [ expect.objectContaining( { playerId: 'you', byId: 'clerk1', seconds: 5 } ) ] );
		expect( hit( 'you', 'bot1' ).reason ).toBe( 'shooterJailed' );
		expect( hit( 'bot1', 'you' ).reason ).toBe( 'victimJailed' );
		expect( rules.scores().you ).toBe( 0 );
		rules.update( 4.9 );
		expect( rules.isJailed( 'you' ) ).toBe( true );
		expect( of( 'cellClock' ).map( ( e ) => e.left ) ).toEqual( expect.arrayContaining( [ 1 ] ) );
		rules.update( 0.2 );
		expect( rules.isJailed( 'you' ) ).toBe( false );
		expect( of( 'playerReleased' ) ).toHaveLength( 1 );
		expect( hit( 'you', 'bot1' ).valid ).toBe( true );

	} );

	it( 'does not jail a player who is out, nor outside a live round', () => {

		const { rules, hit } = setup();
		hit( 'you', 'bot1' );
		expect( rules.jail( 'bot1', 5 ) ).toBe( false );
		rules.reset();
		expect( rules.jail( 'bot2', 5 ) ).toBe( false );

	} );

	it( 'ends on time with the best score, or a draw on a tie, and resets the scores', () => {

		const { rules, hit, of } = setup();
		hit( 'bot2', 'you' );
		rules.update( 5 );
		hit( 'bot2', 'bot1' );
		rules.update( 60 );
		expect( rules.state ).toBe( 'ended' );
		expect( of( 'roundEnded' ).at( - 1 ) ).toMatchObject( { winner: 'bot2', reason: 'time' } );
		expect( of( 'matchClock' ).at( 0 ).left ).toBe( 60 );
		rules.startRound();
		expect( rules.scores() ).toEqual( { you: 0, bot1: 0, bot2: 0 } );
		rules.update( rules.config.countdown + 0.01 );
		rules.update( 61 );
		expect( of( 'roundEnded' ).at( - 1 ).winner ).toBe( 'draw' );

	} );

	it( 'leaves the elimination mode as it was: no cell there', () => {

		const bus = createBus(), rules = createRules( { bus } );
		rules.addPlayer( { id: 'a', team: 'red' } );
		rules.startRound(); rules.update( 5 );
		expect( rules.jail( 'a', 5 ) ).toBe( false );
		expect( rules.isJailed( 'a' ) ).toBe( false );
		expect( rules.scores() ).toEqual( {} );

	} );

	it( 'names a winner whose best score is below zero', () => {

		const players = new Map( [ 'you', 'bot1', 'bot2' ].map( ( id ) => [ id, { id, alive: true } ] ) );
		const pts = createPoints( { bus: { emit() {} }, cfg: {}, players } );
		pts.penalty( 'you', 1 ); pts.penalty( 'bot1', 2 ); pts.penalty( 'bot2', 3 );
		expect( pts.winner() ).toBe( 'you' );
		pts.penalty( 'bot1', - 1 );
		expect( pts.winner() ).toBe( 'draw' );

	} );

} );
