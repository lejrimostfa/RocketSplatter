// Paintball ruleset: the single authority for hits and eliminations.
// It reads only bus events, so the same event stream always gives the same
// result (a multiplayer host can run it alone).
// Bus: listens to shotFired and paintballImpact. Emits hitAdjudicated,
// playerEliminated, roundStarting, roundStarted, roundEnded, roundReset.
// scoring 'elimination' (the default): one hit and out until the round ends.
// scoring 'points': a hit scores, the victim comes back, and a cell
// (rulesPoints.js, which emits its own events).
// damage 'paint' (the elements mode): a valid hit paints the body, and a
// player is out when a share of it is covered (rulesPaint.js).

import { createPoints } from './rulesPoints.js';
import { createPaint } from './rulesPaint.js';

export const RULES_DEFAULTS = {
	scoring: 'elimination', // or 'points' (rulesPoints.js)
	damage: 'hit', // or 'paint' (rulesPaint.js): out when a share of the body is painted
	countdown: 3, // s before the round goes live
	roundTime: 180, // s of live play
	friendlyFire: false,
	maskHitEliminates: true,
	markerHitCounts: true,
	packHitCounts: true,
	inFlightCounts: true, // a ball fired before its shooter was hit still counts
	shotMemory: 1024, // shots remembered for the shooterOut check
};

/**
 * @param {{ bus: { on: Function, emit: Function }, config?: Partial<typeof RULES_DEFAULTS> }} opts
 */
export function createRules( { bus, config = {} } ) {

	const cfg = { ...RULES_DEFAULTS, ...config };
	/** @type {Map<string, { id: string, team: string, alive: boolean, eliminatedAt: number|null, byId: string|null }>} */
	const players = new Map();
	const shots = new Map(); // projId -> { t, shooterAlive }
	let eliminations = [];
	let state = 'idle', time = 0, countdownLeft = 0, winner = null, endReason = null;
	const points = cfg.scoring === 'points' ? createPoints( { bus, cfg, players } ) : null;
	const paint = cfg.damage === 'paint' ? createPaint( { bus, cfg: cfg.paint, players, out: ( victim, byId, bodyPart ) => out( victim, byId, bodyPart ) } ) : null;

	function revive() {

		for ( const pl of players.values() ) {

			pl.alive = true; pl.eliminatedAt = null; pl.byId = null;

		}

		shots.clear(); eliminations = []; winner = null; endReason = null;
		points?.reset();
		paint?.reset();

	}

	function aliveByTeam() {

		const teams = new Map();
		for ( const pl of players.values() ) teams.set( pl.team, ( teams.get( pl.team ) ?? 0 ) + ( pl.alive ? 1 : 0 ) );
		return teams;

	}

	function end( win, reason ) {

		state = 'ended'; winner = win; endReason = reason;
		bus.emit( 'roundEnded', { winner: win, reason, t: time } );

	}

	// One team left standing, or nobody: the round is over.
	function checkElimination() {

		if ( state !== 'live' ) return;
		const standing = [ ...aliveByTeam() ].filter( ( [ , n ] ) => n > 0 );
		if ( standing.length === 0 ) end( 'draw', 'elimination' );
		else if ( standing.length === 1 ) end( standing[ 0 ][ 0 ], 'elimination' );

	}

	function endByTime() {

		if ( cfg.winner ) return end( cfg.winner(), 'time' ); // a level's own count (the elements mode: territory)
		if ( points ) return end( points.winner(), 'time' );
		let best = - 1, win = 'draw';
		for ( const [ team, n ] of aliveByTeam() ) {

			if ( n > best ) { best = n; win = team; } else if ( n === best ) win = 'draw';

		}

		end( win, 'time' );

	}

	function onShot( e ) {

		const shooter = players.get( e.shooterId );
		shots.set( e.projId, { t: e.t, shooterAlive: shooter ? shooter.alive : true } );
		if ( shots.size > cfg.shotMemory ) shots.delete( shots.keys().next().value );

	}

	function judge( e, victim, shooter ) {

		if ( state !== 'live' ) return 'roundNotLive';
		if ( ! victim || ! victim.alive ) return 'victimOut';
		const cell = points?.judge( victim, shooter );
		if ( cell ) return cell;
		if ( e.outcome !== 'break' ) return 'bounce';
		if ( e.shooterId === e.playerId ) return 'self';
		if ( shooter && shooter.team === victim.team && ! cfg.friendlyFire ) return 'friendly';
		if ( shooter && ! shooter.alive ) {

			const shot = shots.get( e.projId );
			if ( ! shot || ! shot.shooterAlive || ! cfg.inFlightCounts ) return 'shooterOut';

		}

		if ( e.bodyPart === 'marker' && ! cfg.markerHitCounts ) return 'markerExempt';
		if ( e.bodyPart === 'mask' && ! cfg.maskHitEliminates ) return 'maskExempt';
		if ( e.bodyPart === 'pack' && ! cfg.packHitCounts ) return 'packExempt';
		return 'valid';

	}

	function onImpact( e ) {

		if ( e.playerId == null ) return;
		const victim = players.get( e.playerId );
		const reason = judge( e, victim, players.get( e.shooterId ) );
		const valid = reason === 'valid';
		bus.emit( 'hitAdjudicated', {
			projId: e.projId, shooterId: e.shooterId, victimId: e.playerId, bodyPart: e.bodyPart, valid, reason, t: e.t,
		} );
		if ( ! valid ) return;
		if ( paint ) paint.hit( victim, e ); // out only once enough of the body is painted
		else out( victim, e.shooterId, e.bodyPart, e.t );

	}

	function out( victim, byId, bodyPart, t = time ) {

		if ( state !== 'live' || ! victim.alive ) return;
		victim.alive = false; victim.eliminatedAt = t; victim.byId = byId;
		eliminations.push( { playerId: victim.id, byId, bodyPart, t } );
		bus.emit( 'playerEliminated', { playerId: victim.id, byId, bodyPart, t } );
		if ( points ) points.scored( victim, byId, time );
		else checkElimination();

	}

	const offs = [ bus.on( 'shotFired', onShot ), bus.on( 'paintballImpact', onImpact ) ];

	const api = {
		config: cfg,
		players,
		get state() { return state; },
		get time() { return time; },
		get countdownLeft() { return countdownLeft; },

		addPlayer( { id, team } ) {

			players.set( id, { id, team, alive: state !== 'live', eliminatedAt: null, byId: null } );

		},
		removePlayer( id ) {

			players.delete( id );
			checkElimination();

		},
		isAlive( id ) {

			return players.get( id )?.alive ?? false;

		},
		// Points mode: the cell. Elsewhere nobody is ever in it.
		isJailed: ( id ) => points?.isJailed( id ) ?? false,
		jail: ( id, seconds, byId ) => ( state === 'live' ? points?.jail( id, time, seconds, byId ) ?? false : false ),
		scores: () => points?.scores() ?? {},
		// Paint damage: the status a player is under ('frozen', 'slowed', 'burning' or null) and the painted share of his body.
		status: ( id ) => paint?.status( id ) ?? null,
		bodyFraction: ( id ) => paint?.fraction( id ) ?? 0,
		flipped: ( id ) => paint?.flipped( id ) ?? false,
		penalize: ( id, n = 1 ) => { if ( state === 'live' ) points?.penalty( id, n ); },
		// Points outside a hit on a player (a ball on a staff member: levels/staff.js).
		award: ( id, n = 1 ) => { if ( state === 'live' ) points?.penalty( id, - n ); },
		startRound() {

			revive();
			time = 0; countdownLeft = cfg.countdown; state = 'countdown';
			bus.emit( 'roundStarting', { countdown: cfg.countdown } );
			if ( countdownLeft <= 0 ) api.update( 0 );

		},
		reset() {

			revive();
			state = 'idle'; time = 0; countdownLeft = 0;
			bus.emit( 'roundReset', {} );

		},
		update( dt ) {

			if ( state === 'countdown' ) {

				countdownLeft -= dt;
				if ( countdownLeft > 0 ) return;
				state = 'live'; time = 0; countdownLeft = 0;
				bus.emit( 'roundStarted', { t: 0 } );
				points?.update( 0, cfg.roundTime ); // the match clock from its first second

			} else if ( state === 'live' ) {

				time += dt;
				paint?.update( time );
				points?.update( time, cfg.roundTime );
				if ( time >= cfg.roundTime ) { time = cfg.roundTime; endByTime(); }

			}

		},
		summary() {

			const teams = {};
			for ( const pl of players.values() ) {

				const s = teams[ pl.team ] ??= { alive: 0, total: 0 };
				s.total ++; if ( pl.alive ) s.alive ++;

			}

			return { state, time, winner, reason: endReason, teams, eliminations: eliminations.slice(), scores: api.scores() };

		},
		dispose() {

			for ( const off of offs ) off();
			paint?.dispose();

		},
	};

	return api;

}
