import { describe, it, expect } from 'vitest';
import { createRules, RULES_DEFAULTS } from '../../src/sim/rules.js';
import { createBus } from '../../src/core/bus.js';

let nextProj = 1;

function setup( config ) {

	const bus = createBus();
	const log = [];
	for ( const type of [ 'hitAdjudicated', 'playerEliminated', 'roundStarting', 'roundStarted', 'roundEnded', 'roundReset' ] ) bus.on( type, ( e ) => log.push( { type, ...e } ) );
	const rules = createRules( { bus, config } );
	for ( const [ id, team ] of [ [ 'r1', 'red' ], [ 'r2', 'red' ], [ 'b1', 'blue' ], [ 'b2', 'blue' ] ] ) rules.addPlayer( { id, team } );
	const shot = ( shooterId, t = 1 ) => {

		const projId = nextProj ++;
		bus.emit( 'shotFired', { projId, shooterId, origin: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: - 85 }, color: 'red', t } );
		return projId;

	};

	const impact = ( projId, shooterId, playerId, extra = {} ) => bus.emit( 'paintballImpact', {
		projId, shooterId, playerId, bodyPart: 'torso', outcome: 'break', colliderId: null, surface: 'fabric', t: 1.2, ...extra,
	} );
	const hit = ( shooterId, playerId, extra ) => impact( shot( shooterId ), shooterId, playerId, extra );
	const verdicts = () => log.filter( ( e ) => e.type === 'hitAdjudicated' );
	const live = () => { rules.startRound(); rules.update( rules.config.countdown + 0.01 ); };
	return { bus, log, rules, shot, impact, hit, verdicts, live };

}

describe( 'round flow', () => {

	it( 'counts down, goes live, ends by elimination, resets', () => {

		const { log, rules, hit, live } = setup();
		expect( rules.state ).toBe( 'idle' );
		rules.startRound();
		expect( rules.state ).toBe( 'countdown' );
		expect( log.at( - 1 ) ).toEqual( { type: 'roundStarting', countdown: RULES_DEFAULTS.countdown } );
		rules.update( 1 );
		expect( rules.state ).toBe( 'countdown' );
		rules.update( 2.5 );
		expect( rules.state ).toBe( 'live' );
		expect( log.at( - 1 ).type ).toBe( 'roundStarted' );
		hit( 'r1', 'b1' );
		hit( 'r2', 'b2' );
		expect( rules.state ).toBe( 'ended' );
		expect( log.at( - 1 ) ).toMatchObject( { type: 'roundEnded', winner: 'red', reason: 'elimination' } );
		expect( rules.summary() ).toMatchObject( { winner: 'red', teams: { red: { alive: 2, total: 2 }, blue: { alive: 0, total: 2 } } } );
		expect( rules.summary().eliminations.length ).toBe( 2 );
		rules.reset();
		expect( rules.state ).toBe( 'idle' );
		expect( log.at( - 1 ) ).toEqual( { type: 'roundReset' } );
		expect( rules.isAlive( 'b1' ) ).toBe( true );
		live();
		expect( rules.state ).toBe( 'live' );

	} );

	it( 'ends on time: more players alive wins, equal is a draw', () => {

		const a = setup();
		a.live();
		a.hit( 'b1', 'r1' );
		a.rules.update( RULES_DEFAULTS.roundTime + 1 );
		expect( a.log.at( - 1 ) ).toMatchObject( { type: 'roundEnded', winner: 'blue', reason: 'time' } );
		expect( a.rules.time ).toBe( RULES_DEFAULTS.roundTime );

		const b = setup();
		b.live();
		b.rules.update( RULES_DEFAULTS.roundTime );
		expect( b.log.at( - 1 ) ).toMatchObject( { type: 'roundEnded', winner: 'draw', reason: 'time' } );

	} );

	it( 'a zero countdown goes live at once', () => {

		const { rules } = setup( { countdown: 0 } );
		rules.startRound();
		expect( rules.state ).toBe( 'live' );

	} );

} );

describe( 'hit adjudication', () => {

	it( 'valid: a breaking ball on an opponent eliminates once', () => {

		const { log, rules, hit, verdicts, live } = setup();
		live();
		hit( 'r1', 'b1' );
		expect( verdicts()[ 0 ] ).toMatchObject( { valid: true, reason: 'valid', shooterId: 'r1', victimId: 'b1', bodyPart: 'torso' } );
		expect( rules.isAlive( 'b1' ) ).toBe( false );
		hit( 'r2', 'b1' );
		expect( verdicts()[ 1 ] ).toMatchObject( { valid: false, reason: 'victimOut' } );
		expect( log.filter( ( e ) => e.type === 'playerEliminated' ) ).toEqual( [ { type: 'playerEliminated', playerId: 'b1', byId: 'r1', bodyPart: 'torso', t: 1.2 } ] );

	} );

	it( 'bounce: an unbroken ball does not eliminate', () => {

		const { rules, hit, verdicts, live } = setup();
		live();
		hit( 'r1', 'b1', { outcome: 'bounce' } );
		expect( verdicts()[ 0 ] ).toMatchObject( { valid: false, reason: 'bounce' } );
		expect( rules.isAlive( 'b1' ) ).toBe( true );

	} );

	it( 'a ball that bounced off cover then breaks on a player is valid', () => {

		const { bus, rules, shot, impact, verdicts, live } = setup();
		live();
		const id = shot( 'r1' );
		bus.emit( 'paintballImpact', { projId: id, shooterId: 'r1', playerId: null, colliderId: 'wall', outcome: 'bounce', t: 1.1 } );
		impact( id, 'r1', 'b1' );
		expect( verdicts().length ).toBe( 1 );
		expect( verdicts()[ 0 ].reason ).toBe( 'valid' );
		expect( rules.isAlive( 'b1' ) ).toBe( false );

	} );

	it( 'roundNotLive: no hit counts before or after the round', () => {

		const { rules, hit, verdicts } = setup();
		hit( 'r1', 'b1' );
		rules.startRound();
		hit( 'r1', 'b1' );
		expect( verdicts().map( ( e ) => e.reason ) ).toEqual( [ 'roundNotLive', 'roundNotLive' ] );
		expect( rules.isAlive( 'b1' ) ).toBe( true );

	} );

	it( 'friendly and self, and friendlyFire on', () => {

		const a = setup();
		a.live();
		a.hit( 'r1', 'r2' );
		a.hit( 'r1', 'r1' );
		expect( a.verdicts().map( ( e ) => e.reason ) ).toEqual( [ 'friendly', 'self' ] );
		const b = setup( { friendlyFire: true } );
		b.live();
		b.hit( 'r1', 'r1' );
		b.hit( 'r1', 'r2' );
		expect( b.verdicts().map( ( e ) => e.reason ) ).toEqual( [ 'self', 'valid' ] );

	} );

	it( 'shooterOut: a ball fired after the shooter was out never counts', () => {

		const { shot, impact, hit, verdicts, live } = setup();
		live();
		hit( 'b1', 'r1' ); // r1 is out
		const late = shot( 'r1', 2 );
		impact( late, 'r1', 'b2' );
		expect( verdicts()[ 1 ] ).toMatchObject( { valid: false, reason: 'shooterOut' } );

	} );

	it( 'a ball in flight when its shooter is hit counts if inFlightCounts', () => {

		for ( const inFlightCounts of [ true, false ] ) {

			const { shot, impact, hit, verdicts, live } = setup( { inFlightCounts } );
			live();
			const early = shot( 'r1', 1 ); // leaves the barrel first
			hit( 'b1', 'r1' ); // then r1 is hit
			impact( early, 'r1', 'b2' );
			expect( verdicts()[ 1 ].reason ).toBe( inFlightCounts ? 'valid' : 'shooterOut' );

		}

	} );

	it( 'marker, mask and pack exemptions follow the config', () => {

		const on = setup();
		on.live();
		on.hit( 'r1', 'b1', { bodyPart: 'marker' } );
		on.hit( 'r2', 'b2', { bodyPart: 'mask' } );
		expect( on.verdicts().map( ( e ) => e.reason ) ).toEqual( [ 'valid', 'valid' ] );

		const off = setup( { markerHitCounts: false, maskHitEliminates: false, packHitCounts: false } );
		off.live();
		off.hit( 'r1', 'b1', { bodyPart: 'marker' } );
		off.hit( 'r1', 'b1', { bodyPart: 'mask' } );
		off.hit( 'r1', 'b1', { bodyPart: 'pack' } );
		off.hit( 'r1', 'b1', { bodyPart: 'armL' } );
		expect( off.verdicts().map( ( e ) => e.reason ) ).toEqual( [ 'markerExempt', 'maskExempt', 'packExempt', 'valid' ] );

	} );

	it( 'the same event stream gives the same eliminations', () => {

		const run = () => {

			nextProj = 100;
			const s = setup();
			s.live();
			s.hit( 'r1', 'b1', { outcome: 'bounce' } );
			s.hit( 'b2', 'r1' );
			s.hit( 'r2', 'b2', { bodyPart: 'mask' } );
			s.hit( 'r1', 'b1' );
			return s.log;

		};

		expect( run() ).toEqual( run() );

	} );

	it( 'shot memory is bounded: a forgotten shot from an out shooter does not count', () => {

		const { shot, impact, hit, verdicts, live } = setup( { shotMemory: 2 } );
		live();
		const early = shot( 'r1' );
		shot( 'r1' ); shot( 'r1' ); // pushes `early` out of the memory
		hit( 'b1', 'r1' );
		impact( early, 'r1', 'b2' );
		expect( verdicts()[ 1 ].reason ).toBe( 'shooterOut' );

	} );

} );
