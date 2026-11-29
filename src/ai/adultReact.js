// How an adult reacts to what he perceived this frame. A sighting starts a
// chase and a catch ends it. A loud close sound sends him to look, a faint
// one makes him curious. Paint on his car makes him angry: alert rises and
// he goes to look at the car, then searches round it, with no idea who or
// where. A chain of two or more prints, each newer than the last, is
// followed from the oldest. A single print or a wet mark makes him curious.
// Event bus: none. adult.js calls these after the senses, they push events
// through k.emit and lines through k.say.

import { hdist } from './geom.js';

const pt = ( p ) => ( { x: p.x, y: Number.isFinite( p.y ) ? p.y : 0, z: p.z } );

export function createReact( k, modes ) {

	const { P, state: s, emit, say } = k;
	const raise = ( a ) => { s.alert = Math.min( 1, s.alert + a ); };
	const calm = () => modes.CALM.has( s.mode );

	function sight( t, self, seen, child ) {

		const was = s.knows.childSeen;
		s.knows.childSeen = seen.seen;
		if ( ! seen.seen ) {

			// A glimpse: he turns toward the movement, he does not know yet.
			if ( seen.glimpse && seen.view ) modes.curious( child.pos, t, 1.0 );
			return;

		}

		s.knows.lastSeen = { point: pt( child.pos ), vel: pt( child.vel || { x: 0, y: 0, z: 0 } ), t };
		s.hint = null;
		if ( ! was ) emit( 'sawChild', { point: pt( child.pos ) } );
		if ( s.mode === 'scold' ) return;
		if ( s.mode !== 'chase' ) {

			raise( P.sightAlert );
			say( 'saw', t );
			modes.setMode( 'chase', t );

		}

		if ( hdist( self.pos, child.pos ) <= P.catchRange && Math.abs( child.pos.y - self.pos.y ) <= P.catchHeight ) {

			emit( 'caught', { childId: child.id ?? null } );
			say( 'caught', t );
			s.scoldUntil = t + P.scoldTime;
			s.graceUntil = t + P.scoldTime + P.afterCatchGrace;
			s.notice = 0;
			modes.setMode( 'scold', t );

		}

	}

	function sounds( t, heard ) {

		if ( ! heard.length || s.mode === 'scold' || ( s.mode === 'chase' && s.knows.childSeen ) ) return;
		let best = heard[ 0 ];
		for ( const h of heard ) {

			emit( 'heard', { kind: h.kind, point: pt( h.point ) } );
			if ( h.margin > best.margin ) best = h;

		}

		s.knows.heard = { kind: best.kind, point: pt( best.point ), t };
		const loud = best.margin >= P.investigateMargin;
		if ( s.mode === 'chase' ) {

			s.hint = pt( best.point );

		} else if ( s.mode === 'search' ) {

			const sr = s.search;
			if ( loud ) { sr.spots.splice( sr.index, 0, { id: 'sound', point: pt( best.point ) } ); s.phase = 'go'; s.approach = null; } else modes.curious( best.point, t );

		} else if ( loud ) {

			if ( calm() ) { raise( P.soundAlert ); say( 'heard', t ); }
			modes.investigate( best.point, t, { then: s.mode === 'investigate' ? s.then : null } );

		} else {

			if ( s.mode === 'routine' ) say( 'heard', t );
			modes.curious( best.point, t );

		}

	}

	// The chain of unfollowed prints that ends with `last`, oldest first.
	function chainTo( last ) {

		const chain = [ last ];
		const older = s.knows.prints.filter( ( q ) => q.t < last.t && ! s.followed.has( q.id ) ).sort( ( a, b ) => b.t - a.t );
		for ( const q of older ) if ( q.t < chain[ 0 ].t && hdist( q.point, chain[ 0 ].point ) <= P.trailLink ) chain.unshift( q );
		return chain;

	}

	function evidence( t, list ) {

		if ( ! list.length ) return;
		let car = null, mark = null, wet = null, print = null;
		for ( const ev of list ) {

			emit( 'sawEvidence', { kind: ev.kind, point: pt( ev.point ), evidenceId: ev.id } );
			if ( ev.kind === 'paint' && P.carIds.includes( ev.colliderId ) ) car = car || ev;
			else if ( ev.kind === 'paint' ) mark = mark || ev;
			else if ( ev.kind === 'wet' ) wet = wet || ev;
			else if ( ev.kind === 'footprint' ) {

				const q = { id: ev.id, point: pt( ev.point ), t: Number.isFinite( ev.t ) ? ev.t : t };
				s.knows.prints.push( q );
				if ( s.knows.prints.length > 40 ) s.knows.prints.shift();
				if ( ! print || q.t > print.t ) print = q;

			}

		}

		s.knows.marks += list.length;
		const busy = s.mode === 'chase' || s.mode === 'scold';
		if ( car ) {

			if ( s.knows.paint ) raise( P.paintMoreAlert );
			else {

				s.knows.paint = true;
				s.knows.paintPoint = pt( car.point );
				raise( P.paintAlert );
				say( 'paint', t );
				if ( ! busy ) modes.investigate( car.point, t, { then: 'search' } );
				return;

			}

		}

		if ( print && ! busy ) {

			const chain = chainTo( print );
			const tr = s.mode === 'investigate' ? s.trail : null;
			if ( tr && chain.length >= 2 ) {

				const lastT = tr.points[ tr.points.length - 1 ].t;
				for ( const q of chain ) if ( q.t > lastT && tr.points.length < P.trailMax && ! tr.points.includes( q ) ) { tr.points.push( q ); s.followed.add( q.id ); }

			} else if ( chain.length >= 2 ) {

				const points = chain.slice( 0, P.trailMax );
				for ( const q of points ) s.followed.add( q.id );
				raise( P.printAlert );
				say( 'prints', t );
				modes.investigate( points[ 0 ].point, t, { trail: { points, index: 0 } } );
				return;

			} else if ( calm() ) modes.curious( print.point, t );

		}

		if ( mark && ! busy ) {

			raise( P.markAlert );
			if ( calm() ) modes.investigate( mark.point, t );

		}

		if ( wet && calm() ) {

			raise( P.markAlert );
			say( 'wet', t );
			modes.curious( wet.point, t );

		}

	}

	return { sight, sounds, evidence };

}
