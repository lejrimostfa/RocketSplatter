// The target range. It runs the boards and scores the shots.
//
// Boards. A board that is hit falls back and is out of play. Three kinds
// (field.js): the boards of the `places` stand a few at a time, and when
// one falls another rises at a free place; a mover slides on its rail and
// comes back after a fall; a `stay` board comes back where it was.
// The collider of a board follows it: it moves with a mover, and it is
// parked far under the ground while the board is not standing, so a ball
// passes where a fallen board was.
//
// Score. Every ball of the local player that lands on a standing board is
// measured in the plane of the board: how far from the centre, and from
// how far it was fired.
//
// Event bus: listens to shotFired, paintballImpact and roundReset. Emits
//   targetHit          { targetId, label, distance, offset, x, y, bull }
//                      distance: shot to board, metres. offset: centre to
//                      impact, metres. x right, y up, on the board.
//   targetFell         { targetId, label }
//   targetRaised       { targetId, label }   the board is clean again
//   rangeScoreChanged  { shots, hits, bulls, down, meanOffset, bestOffset, byTarget }
// The HUD listens to the score, props.js draws the boards from `targets`
// (x, tilt), main.js clears the paint of a board that rises.

import { mulberry32 } from '../sim/rng.js';

export const BULL = 0.025; // m: inside the black centre
export const RANGE_DEFAULTS = {
	standing: 4, // boards of the places that stand at once
	fall: 0.35, rise: 0.45, // seconds to go down and to come up
	next: 0.7, // seconds from a fall to the next board rising at another place
	back: 2.5, // seconds a mover or a stay board lies down before it comes back
};
const PARKED = - 50; // y of a collider that is out of play

export function createRange( { bus, colliders, localId, rng = mulberry32( 0x7a26e7 ), params = {} } ) {

	const P = { ...RANGE_DEFAULTS, ...params };
	// tilt: 0 standing, 1 flat on its back. x: where the board is on its rail.
	const targets = new Map( colliders.filter( ( c ) => c.kind === 'target' ).map( ( c ) => [ c.id, { c, id: c.id, state: 'down', tilt: 1, x: c.home.x, timer: Infinity, phase: 0 } ] ) );
	const places = [ ...targets.values() ].filter( ( t ) => ! t.c.rail && ! t.c.stay );
	const origins = new Map(); // projId -> where that ball left the marker
	const stats = { shots: 0, hits: 0, bulls: 0, down: 0, sum: 0, bestOffset: Infinity, byTarget: {} };
	const score = () => ( { shots: stats.shots, hits: stats.hits, bulls: stats.bulls, down: stats.down, meanOffset: stats.hits ? stats.sum / stats.hits : 0, bestOffset: stats.bestOffset, byTarget: stats.byTarget } );
	const changed = () => bus.emit( 'rangeScoreChanged', score() );

	const park = ( t ) => { t.c.center.y = PARKED; };
	function raise( t ) {

		t.state = 'rising'; t.timer = Infinity;
		t.phase = t.c.rail ? rng() * Math.PI * 2 : 0;
		t.x = t.c.home.x + t.c.rail * Math.sin( t.phase );
		bus.emit( 'targetRaised', { targetId: t.id, label: t.c.label } );

	}

	function fell( t ) {

		t.state = 'falling';
		park( t );
		stats.down ++;
		bus.emit( 'targetFell', { targetId: t.id, label: t.c.label } );

	}

	// Puts every board down, then raises the opening set.
	function start() {

		for ( const t of targets.values() ) { t.state = 'down'; t.tilt = 1; t.timer = Infinity; t.x = t.c.home.x; park( t ); }
		const free = [ ...places ];
		for ( let i = 0; i < P.standing && free.length; i ++ ) raise( free.splice( Math.floor( rng() * free.length ), 1 )[ 0 ] );
		for ( const t of targets.values() ) if ( t.c.rail || t.c.stay ) raise( t );

	}

	function update( dt ) {

		for ( const t of targets.values() ) {

			if ( t.state === 'falling' ) {

				t.tilt = Math.min( 1, t.tilt + dt / P.fall );
				if ( t.tilt >= 1 ) { t.state = 'down'; t.timer = t.c.rail || t.c.stay ? P.back : P.next; }

			} else if ( t.state === 'down' ) {

				if ( ( t.timer -= dt ) > 0 ) continue;
				// A place hands over to another place that is lying down, if there is one.
				const others = places.filter( ( o ) => o !== t && o.state === 'down' && o.timer === Infinity );
				const next = t.c.rail || t.c.stay || ! others.length ? t : others[ Math.floor( rng() * others.length ) ];
				t.timer = Infinity;
				raise( next );

			} else if ( t.state === 'rising' ) {

				t.tilt = Math.max( 0, t.tilt - dt / P.rise );
				if ( t.tilt <= 0 ) { t.state = 'up'; t.c.center.x = t.x; t.c.center.y = t.c.home.y; }

			} else if ( t.c.rail ) {

				// Standing mover: a sine along the rail, `speed` at the middle.
				t.phase += dt * t.c.speed / t.c.rail;
				t.x = t.c.center.x = t.c.home.x + t.c.rail * Math.sin( t.phase );

			}

		}

	}

	const offs = [
		bus.on( 'shotFired', ( e ) => {

			if ( e.shooterId !== localId ) return;
			origins.set( e.projId, e.origin );
			stats.shots ++;
			changed();

		} ),
		bus.on( 'paintballImpact', ( e ) => {

			const from = origins.get( e.projId );
			if ( ! from ) return;
			// Only the first thing a ball touches counts: a bounce onto a board is no hit.
			origins.delete( e.projId );
			const t = targets.get( e.colliderId );
			if ( ! t || t.state !== 'up' ) return;
			const c = t.c;
			// Board axes: right is the X of a box turned by its yaw, up is Y.
			const dx = e.point.x - c.center.x, dz = e.point.z - c.center.z;
			const x = dx * Math.cos( c.yaw ) - dz * Math.sin( c.yaw ), y = e.point.y - c.center.y;
			const offset = Math.hypot( x, y ), bull = offset <= BULL;
			const distance = Math.hypot( e.point.x - from.x, e.point.y - from.y, e.point.z - from.z );
			stats.hits ++; stats.sum += offset; stats.bestOffset = Math.min( stats.bestOffset, offset );
			if ( bull ) stats.bulls ++;
			const b = stats.byTarget[ c.id ] ??= { label: c.label, hits: 0, sum: 0 };
			b.hits ++; b.sum += offset;
			bus.emit( 'targetHit', { targetId: c.id, label: c.label, distance, offset, x, y, bull } );
			fell( t );
			changed();

		} ),
		bus.on( 'roundReset', () => {

			origins.clear();
			Object.assign( stats, { shots: 0, hits: 0, bulls: 0, down: 0, sum: 0, bestOffset: Infinity, byTarget: {} } );
			start();
			changed();

		} ),
	];
	start();

	return { params: P, targets, places, stats, score, update, start, dispose() { offs.forEach( ( o ) => o() ); } };

}
