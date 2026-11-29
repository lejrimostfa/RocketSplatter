// The moods of an adult and the moves between them. Each starter sets up
// one mood and fires modeChanged: curious looks toward a point, investigate
// walks to a point (or along a trail of prints) and looks round, search
// checks the last seen point then the flagged nav spots nearest to it,
// return walks back to the nearest stop of the route. A busy mood turns a
// curious look into a glance. A place he cannot reach is replaced by a
// reachable point with a view of it, where he watches instead of looking.
// Event bus: none. adultReact.js calls the starters, adultPlan.js the rest.

import { hdist } from './geom.js';

const CALM = new Set( [ 'routine', 'return', 'curious' ] );
const pt = ( p ) => ( { x: p.x, y: Number.isFinite( p.y ) ? p.y : 0, z: p.z } );

export function createModes( k ) {

	const { P, state: s, nav, route, emit } = k;

	function setMode( mode, t ) {

		if ( s.mode === mode ) return;
		emit( 'modeChanged', { mode, from: s.mode } );
		s.mode = mode;
		s.since = t;
		s.phase = 'go';
		s.approach = null;

	}

	// The reachable point for a place, kept while the place moves less than 0.5 m.
	function approach( p, self ) {

		const a = s.approach;
		if ( a && hdist( a.of, p ) < 0.5 ) return a.to;
		const to = nav.approach( p, self.pos, k.eyeH, k.id );
		s.approach = { of: { x: p.x, z: p.z }, to };
		return to;

	}

	function investigate( point, t, o = {} ) {

		s.target = pt( point );
		s.trail = o.trail || null;
		s.then = o.then || null;
		s.mode === 'investigate' ? ( s.phase = 'go', s.approach = null ) : setMode( 'investigate', t );

	}

	function curious( point, t, time = P.curiousTime ) {

		if ( ! CALM.has( s.mode ) ) {

			s.glance = { point: pt( point ), until: t + P.glanceTime };
			return;

		}

		if ( s.mode !== 'curious' ) s.prevMode = s.mode;
		s.curious = { point: pt( point ), until: Math.max( s.curious && s.mode === 'curious' ? s.curious.until : 0, t + time ) };
		setMode( 'curious', t );

	}

	function search( from, t ) {

		const n = P.searchSpots + Math.round( s.alert * P.searchSpotsAlert );
		const spots = [ { id: 'last', point: pt( from ) }, ...nav.spotsNear( from, n, P.searchRadius ).map( ( q ) => ( { id: q.id, point: pt( q ) } ) ) ];
		s.search = { from: pt( from ), spots, index: 0, until: t + P.searchTime * ( 1 + P.searchAlertMul * s.alert ), visited: [] };
		s.mode === 'search' ? ( s.phase = 'go', s.approach = null ) : setMode( 'search', t );

	}

	function goReturn( t ) {

		let best = 0, bd = Infinity;
		route.forEach( ( r, i ) => { const d = hdist( r, k.self.pos ); if ( d < bd ) { bd = d; best = i; } } );
		s.routeIndex = best;
		s.waitUntil = null;
		s.target = null;
		setMode( 'return', t );

	}

	// Ends a look or a watch: the phase turns into the next step of the mode.
	function lookDone( t ) {

		if ( s.mode === 'search' ) { s.search.index ++; s.phase = 'go'; s.approach = null; } else if ( s.then === 'search' ) search( s.target, t ); else goReturn( t );

	}

	function arrive( t, direct ) {

		s.phase = direct ? 'look' : 'watch';
		s.phaseUntil = t + ( direct ? P.lookTime : P.watchTime );
		s.lookBase = s.yaw;
		if ( s.mode === 'search' ) s.search.visited.push( s.search.spots[ s.search.index ].id );

	}

	/** No progress toward the goal: take it as reached, or skip it. */
	function stuck( t ) {

		if ( s.mode === 'routine' || s.mode === 'return' ) {

			s.routeIndex = ( s.routeIndex + 1 ) % route.length;
			s.waitUntil = null;

		} else if ( s.mode === 'investigate' && s.trail && s.phase === 'go' && s.trail.index < s.trail.points.length - 1 ) {

			s.trail.index ++;
			s.approach = null;

		} else if ( ( s.mode === 'investigate' || s.mode === 'search' ) && s.phase === 'go' ) arrive( t, false );

	}

	return { setMode, investigate, curious, search, goReturn, approach, arrive, lookDone, stuck, CALM };

}
