// What the mood of an adult asks for this frame. routine walks to the next
// stop of the route and waits there, facing `face` if given. curious faces
// its point until its time is up. scold faces the caught child. chase runs
// at the child it sees, else at its last seen point (or a sound heard since),
// and turns into a search after loseTime. investigate and search walk to
// their point, then look round there, or watch it when it cannot be reached.
// Event bus: none. adult.js calls planFrame() once per think().

import { hdist } from './geom.js';

const pt = ( p ) => ( { x: p.x, y: Number.isFinite( p.y ) ? p.y : 0, z: p.z } );

/**
 * Goal, pace and look of this frame. look: { point } | { yaw } | { sweep } | null (face the walk).
 * @param {any} k shared context of adult.js, @param {any} modes the starters of adultModes.js
 */
export function planFrame( k, modes, t, self, sight, child ) {

	const { P, state: s, route, emit, say } = k;
	const { setMode, approach, arrive, lookDone, search, goReturn } = modes;
	const walkPace = () => ( s.alert >= P.alertJog ? 'jog' : 'walk' );

	k.self = self;
	const out = { goal: null, pace: 'walk', look: null };
	const at = ( g ) => g && hdist( self.pos, g ) <= P.arriveRadius;
	const m = s.mode;

	if ( m === 'routine' || m === 'return' ) {

		const r = route[ s.routeIndex ];
		if ( m === 'return' ) {

			s.target = null;
			if ( at( r ) ) setMode( 'routine', t ); else { out.goal = r; return out; }

		}

		if ( s.waitUntil == null && ! at( r ) ) { out.goal = r; return out; }
		if ( s.waitUntil == null ) s.waitUntil = t + ( r.wait || 0 );
		if ( Number.isFinite( r.face ) ) out.look = { yaw: r.face };
		if ( t >= s.waitUntil ) { s.routeIndex = ( s.routeIndex + 1 ) % route.length; s.waitUntil = null; }
		return out;

	}

	if ( m === 'curious' ) {

		out.look = { point: s.curious.point };
		if ( t >= s.curious.until ) s.prevMode === 'routine' ? setMode( 'routine', t ) : goReturn( t );
		return out;

	}

	if ( m === 'scold' ) {

		out.look = { point: s.knows.lastSeen ? s.knows.lastSeen.point : s.target };
		if ( t >= s.scoldUntil ) goReturn( t );
		return out;

	}

	if ( m === 'chase' ) {

		const ls = s.knows.lastSeen;
		const p = sight.seen ? child.pos : ( s.hint || ls.point );
		s.target = pt( p );
		const g = approach( p, self );
		out.pace = 'sprint';
		if ( at( g ) ) {

			out.look = sight.seen || ! g.direct ? { point: p } : { sweep: true };
			if ( sight.seen && ! g.direct && t - ( s.watchSaidT ?? - Infinity ) >= P.watchLineEvery ) { s.watchSaidT = t; say( 'watch', t ); }

		} else out.goal = g;

		if ( ! sight.seen && t - ls.t > P.loseTime ) {

			emit( 'lostChild', { point: pt( ls.point ) } );
			say( 'lost', t );
			search( ls.point, t );

		}

		return out;

	}

	// investigate and search: go, then look round (or watch an unreachable place).
	out.pace = walkPace();
	if ( m === 'search' ) {

		const sr = s.search;
		if ( t >= sr.until || sr.index >= sr.spots.length ) {

			emit( 'gaveUp', {} );
			say( 'gaveUp', t );
			goReturn( t );
			return out;

		}

		s.target = sr.spots[ sr.index ].point;

	} else if ( s.trail && s.phase === 'go' ) {

		const tr = s.trail;
		s.target = tr.points[ tr.index ].point;
		const g = approach( s.target, self );
		if ( ! at( g ) ) { out.goal = g; return out; }
		if ( tr.index < tr.points.length - 1 ) { tr.index ++; s.approach = null; out.goal = g; return out; }
		arrive( t, true );

	}

	if ( s.phase === 'go' ) {

		const g = approach( s.target, self );
		if ( at( g ) ) arrive( t, g.direct ); else { out.goal = g; return out; }

	}

	out.look = s.phase === 'watch' ? { point: s.target } : { sweep: true };
	if ( t >= s.phaseUntil ) lookDone( t );
	return out;

}
