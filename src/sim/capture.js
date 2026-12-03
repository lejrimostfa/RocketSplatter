// The capture points of the elements mode: two teams fight to hold points of the level.
// A body counts on a point when it is alive, within the radius (flat) and the height.
// One team alone on a point that is not its own takes it after hold seconds. More
// bodies of that team do not go faster. Two teams on it freeze the progress.
// The owner alone on its point clears a rival's progress. An empty point lets
// the progress fall, and a new taker always starts again from 0.
// Each team scores perSecond per point it owns and per second. Putting a rival out
// gives the shooter's team elimination points. A team kill gives nothing.
// Pure simulation: no three.js, no DOM, no clock, no random. The caller gives t.
// Bus: listens to playerEliminated { playerId, byId, bodyPart, t }.
// Emits pointChanged { pointId, owner, taker, contested, t } when one of those changes,
// pointCaptured { pointId, team, from, byIds, t },
// territoryScore { scores, held, t } when a whole score or a held count changes.

export const CAPTURE_DEFAULTS = {
	radius: 2.5, // m, flat distance from the point within which a body counts
	height: 2.5, // m, a body further than this above or below the point does not count
	hold: 5, // s alone on a point to take it
	perSecond: 1, // points a team scores per held point and per second
	elimination: 5, // points for putting a rival out
};

const EPS = 1e-9;

export function createCapture( { bus, points, teamOf = () => undefined, params } ) {

	const P = { ...CAPTURE_DEFAULTS, ...params };
	const fresh = () => ( { owner: null, taker: null, progress: 0, contested: false } );
	const states = points.map( fresh );
	const raw = {}; // team -> float score
	let last = null, lastKey = '';

	const see = ( team ) => { if ( team !== undefined && team !== null && ! ( team in raw ) ) raw[ team ] = 0; };
	const whole = ( v ) => Math.floor( v + EPS );

	function scores() {

		const out = {};
		for ( const k of Object.keys( raw ) ) out[ k ] = whole( raw[ k ] );
		return out;

	}

	function heldCounts() {

		const out = {};
		for ( const k of Object.keys( raw ) ) out[ k ] = 0;
		for ( const s of states ) if ( s.owner !== null ) out[ s.owner ] = ( out[ s.owner ] || 0 ) + 1;
		return out;

	}

	function report( t ) {

		const s = scores(), h = heldCounts(), key = JSON.stringify( [ s, h ] );
		if ( key === lastKey ) return;
		lastKey = key;
		bus.emit( 'territoryScore', { scores: s, held: h, t } );

	}

	const entry = ( p, i ) => ( { id: p.id, name: p.name, pos: { x: p.x, y: p.y, z: p.z }, ...states[ i ] } );
	const changed = ( a, b ) => a.owner !== b.owner || a.taker !== b.taker || a.contested !== b.contested;
	const notify = ( i, t ) => {

		const s = states[ i ];
		bus.emit( 'pointChanged', { pointId: points[ i ].id, owner: s.owner, taker: s.taker, contested: s.contested, t } );

	};

	function step( i, dt, t, bodies ) {

		const p = points[ i ], s = states[ i ], before = { ...s };
		const teams = [], ids = {};
		for ( const b of bodies ) {

			if ( ! b.alive ) continue;
			if ( Math.abs( b.pos.y - p.y ) > P.height ) continue;
			if ( Math.hypot( b.pos.x - p.x, b.pos.z - p.z ) > P.radius ) continue;
			if ( ! ids[ b.team ] ) { ids[ b.team ] = []; teams.push( b.team ); }
			ids[ b.team ].push( b.id );

		}
		s.contested = teams.length >= 2;
		let captured = null;
		if ( s.contested ) {

			// progress does not move
		} else if ( teams.length === 1 && teams[ 0 ] !== s.owner ) {

			if ( s.taker !== teams[ 0 ] ) { s.taker = teams[ 0 ]; s.progress = 0; }
			s.progress += dt / P.hold;
			if ( s.progress >= 1 - EPS ) {

				captured = { pointId: p.id, team: teams[ 0 ], from: s.owner, byIds: ids[ teams[ 0 ] ], t };
				s.owner = teams[ 0 ]; s.taker = null; s.progress = 0;

			}

		} else if ( teams.length === 1 ) {

			s.taker = null; s.progress = 0;

		} else if ( s.taker !== null ) {

			s.progress = Math.max( 0, s.progress - dt / P.hold );
			if ( s.progress <= EPS ) { s.progress = 0; s.taker = null; }

		}
		if ( captured ) bus.emit( 'pointCaptured', captured );
		if ( changed( before, s ) ) notify( i, t );

	}

	let prevT = null;

	function update( t, bodies ) {

		const dt = prevT === null ? 0 : Math.max( 0, t - prevT );
		prevT = t;
		for ( const b of bodies ) see( b.team );
		for ( const s of states ) if ( s.owner !== null ) { see( s.owner ); raw[ s.owner ] += dt * P.perSecond; }
		for ( let i = 0; i < points.length; i ++ ) step( i, dt, t, bodies );
		report( t );

	}

	const off = bus.on( 'playerEliminated', ( e ) => {

		if ( ! e || e.byId === undefined || e.byId === null ) return;
		const a = teamOf( e.byId ), b = teamOf( e.playerId );
		if ( a === undefined || b === undefined ) return;
		see( a ); see( b );
		if ( a === b ) return;
		raw[ a ] += P.elimination;
		report( e.t ?? prevT ?? 0 );

	} );

	function winner() {

		const s = scores(), teams = Object.keys( s );
		if ( ! teams.length ) return 'draw';
		const top = Math.max( ...teams.map( ( k ) => s[ k ] ) );
		const best = teams.filter( ( k ) => s[ k ] === top );
		return top > 0 && best.length === 1 ? best[ 0 ] : 'draw';

	}

	return {

		params: P,
		update,
		list: () => points.map( entry ),
		owner: ( pointId ) => states[ points.findIndex( ( p ) => p.id === pointId ) ]?.owner ?? null,
		held: ( team ) => points.map( entry ).filter( ( e ) => e.owner === team ),
		scores,
		winner,

		reset() {

			const t = prevT ?? 0;
			prevT = null;
			for ( const k of Object.keys( raw ) ) raw[ k ] = 0;
			for ( let i = 0; i < points.length; i ++ ) {

				const before = { ...states[ i ] };
				states[ i ] = fresh();
				if ( changed( before, states[ i ] ) ) notify( i, t );

			}
			lastKey = '';
			report( t );

		},

		dispose() { off(); },

	};

}
