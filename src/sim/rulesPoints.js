// The points mode of the rules (rules.js, config scoring: 'points'), for
// the living levels: a timed match where a valid hit scores the shooter a
// point and puts the victim out for a few seconds, then back in at a spawn.
// Staff may send a player to the cell: there he cannot be hit, his hits do
// not count, and he comes out when his time is up.
// rules.js stays the authority: it calls these from its own judge, hit and
// update, with its own clock. Deterministic for a given event stream.
// Bus: emits scoreUpdated { playerId, score, scores }, playerRespawned
// { playerId, t }, playerJailed { playerId, byId, seconds, t },
// playerReleased { playerId, t }, and once per whole second while they run:
// respawnClock { playerId, left }, cellClock { playerId, left },
// matchClock { left }.

export const POINTS_DEFAULTS = {
	respawnDelay: 3, // s out after a valid hit
	cellTime: 8, // s in the cell when caught, unless the catch says otherwise
};

/**
 * @param {{ bus: { emit: Function }, cfg: object, players: Map<string, any> }} o
 *   players: the rules' own records ({ id, team, alive }).
 */
export function createPoints( { bus, cfg, players } ) {

	const P = { ...POINTS_DEFAULTS, ...cfg };
	const scores = new Map(), back = new Map(), out = new Map(); // id -> points, id -> respawn time, id -> release time
	const shown = new Map(); // clock key -> whole seconds last emitted
	let lastLeft = null;

	const all = () => Object.fromEntries( [ ...players.keys() ].map( ( id ) => [ id, scores.get( id ) ?? 0 ] ) );
	const tick = ( key, name, payload, left ) => {

		const s = Math.ceil( left );
		if ( shown.get( key ) === s ) return;
		shown.set( key, s );
		bus.emit( name, { ...payload, left: s } );

	};

	return {

		isJailed: ( id ) => out.has( id ),

		/** A reason a hit does not count here, or null. */
		judge( victim, shooter ) {

			if ( out.has( victim.id ) ) return 'victimJailed';
			if ( shooter && out.has( shooter.id ) ) return 'shooterJailed';
			return null;

		},

		/** A valid hit: a point for the shooter, the victim back in after the delay. */
		scored( victim, shooterId, t ) {

			if ( players.has( shooterId ) ) {

				scores.set( shooterId, ( scores.get( shooterId ) ?? 0 ) + 1 );
				bus.emit( 'scoreUpdated', { playerId: shooterId, score: scores.get( shooterId ), scores: all() } );

			}

			back.set( victim.id, t + P.respawnDelay );

		},

		/** A point off (a civilian hit). A score may go below zero. */
		penalty( id, n = 1 ) {

			if ( ! players.has( id ) ) return;
			scores.set( id, ( scores.get( id ) ?? 0 ) - n );
			bus.emit( 'scoreUpdated', { playerId: id, score: scores.get( id ), scores: all() } );

		},

		/** Sends a player to the cell. Out already, or there already: nothing. */
		jail( id, t, seconds = P.cellTime, byId = null ) {

			const pl = players.get( id );
			if ( ! pl || ! pl.alive || out.has( id ) ) return false;
			out.set( id, t + seconds );
			bus.emit( 'playerJailed', { playerId: id, byId, seconds, t } );
			return true;

		},

		update( t, roundTime ) {

			for ( const [ id, at ] of back ) {

				if ( t < at ) { tick( `r${ id }`, 'respawnClock', { playerId: id }, at - t ); continue; }
				back.delete( id ); shown.delete( `r${ id }` );
				const pl = players.get( id );
				if ( pl ) { pl.alive = true; pl.eliminatedAt = null; pl.byId = null; }
				bus.emit( 'playerRespawned', { playerId: id, t } );

			}

			for ( const [ id, at ] of out ) {

				if ( t < at ) { tick( `c${ id }`, 'cellClock', { playerId: id }, at - t ); continue; }
				out.delete( id ); shown.delete( `c${ id }` );
				bus.emit( 'playerReleased', { playerId: id, t } );

			}

			const left = Math.max( 0, roundTime - t );
			if ( Number.isFinite( left ) && Math.ceil( left ) !== lastLeft ) { lastLeft = Math.ceil( left ); bus.emit( 'matchClock', { left: lastLeft } ); }

		},

		/** The player with the most points, or 'draw' when two share the top. */
		winner() {

			let best = - Infinity, win = 'draw'; // scores go below zero (a civilian hit): the best may be negative
			for ( const [ id, s ] of Object.entries( all() ) ) {

				if ( s > best ) { best = s; win = id; } else if ( s === best ) win = 'draw';

			}

			return win;

		},

		scores: all,

		reset() {

			scores.clear(); back.clear(); out.clear(); shown.clear(); lastLeft = null;
			bus.emit( 'scoreUpdated', { playerId: null, score: 0, scores: all() } );

		},

	};

}
