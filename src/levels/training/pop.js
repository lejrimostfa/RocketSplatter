// Cutouts that rise by surprise (the stand `pop` in stands.js). Pure rules,
// no three.js and no bus: course.js calls them and emits what they return.
// Every cutout of the stand starts down. Each has its moment to rise, from
// a seeded shuffle (the same course, the same order, so the tests and the
// demo can play it): a timer from the start of the stand, or sooner when the
// body comes within `near` metres of it along the lane. A cutout stays up
// for `stay` seconds. An armed one still up at the end has got away (the
// stand starts again). An unarmed one just goes down. A ball on one that is
// down counts for nothing.
// Sometimes an armed one does not rise alone: an unarmed cutout named in
// `with` ( { unarmed id: armed id } ) stands beside it and rises with it, by
// the timer or by the body coming near. The ball must go on the right one.
// Bus: none here. course.js emits cutoutRose / cutoutLowered / cutoutEscaped.

import { mulberry32 } from '../../sim/rng.js';

/**
 * @param {{ id: string, armed: boolean, x: number }[]} items  the cutouts, x: where each stands along the lane
 * @param {{ seed: number, first: number, gap: number, stay: number, near?: number }} cfg
 *   first: seconds to the first, gap: seconds between two, stay: seconds up, near: metres,
 *   with: { [unarmed id]: armed id }, the unarmed cutouts that rise with an armed one
 */
export function createPops( items, cfg ) {

	const rng = mulberry32( cfg.seed ), order = items.map( ( o ) => ( { o, k: rng() } ) ).sort( ( a, b ) => a.k - b.k );
	// Rise times: one slot each, a little jitter inside the slot.
	const list = order.map( ( { o }, i ) => ( { ...o, rise: cfg.first + i * cfg.gap + rng() * cfg.gap * 0.3, state: 'down', upAt: 0 } ) );
	const byId = new Map( list.map( ( p ) => [ p.id, p ] ) );
	// A companion takes its armed one's moment, and its place in the order just after it.
	for ( const [ id, lead ] of Object.entries( cfg.with ?? {} ) ) if ( byId.has( id ) && byId.has( lead ) ) Object.assign( byId.get( id ), { rise: byId.get( lead ).rise + 1e-6, lead } );
	list.sort( ( a, b ) => a.rise - b.rise );
	let t0 = 0;
	const sooner = ( p, bodyX ) => cfg.near && bodyX >= p.x - cfg.near && bodyX < p.x;

	return {

		ids: list.map( ( p ) => p.id ),
		has: ( id ) => byId.has( id ),
		isUp: ( id ) => byId.get( id )?.state === 'up',
		state: ( id ) => byId.get( id )?.state,
		/** The schedule, for a test: [ { id, rise } ] in order. */
		schedule: () => list.map( ( p ) => ( { id: p.id, armed: p.armed, rise: p.rise, ...( p.lead ? { with: p.lead } : {} ) } ) ),
		/** Every cutout down again, the clock from `t`. */
		start( t ) { t0 = t; for ( const p of list ) p.state = 'down'; },
		/** A ball broke on this one: it goes down and is felled. */
		hit( id ) { const p = byId.get( id ); if ( p ) p.state = 'hit'; },

		/** One frame. t: seconds. bodyX: the body's place along the lane. Returns [ { id, to: 'up' | 'down' | 'escaped' } ]. */
		update( t, bodyX ) {

			const out = [];
			for ( const p of list ) {

				if ( p.state === 'down' && ( t - t0 >= p.rise || sooner( p, bodyX ) || ( p.lead && byId.get( p.lead ).upAt === t && byId.get( p.lead ).state === 'up' ) ) ) { p.state = 'up'; p.upAt = t; out.push( { id: p.id, to: 'up' } ); } else if ( p.state === 'up' && t - p.upAt >= cfg.stay ) {

					p.state = 'gone'; out.push( { id: p.id, to: p.armed ? 'escaped' : 'down' } );

				}

			}

			return out;

		},

	};

}
