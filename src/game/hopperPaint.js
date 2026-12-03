// The colour of each ball a player carries, by the ball's identity
// (hopperSim.js gives every ball one).
//   A round starts with a hopper of mixed colours.
//   A pod holds one colour. Pouring it adds balls of that colour on top of
//   the heap. Each pod has its own.
//   A shot fires the ball at the feed neck, in that ball's colour. So after
//   a reload the old colours come out first, then only the pod's.
// No three.js: plain state, unit tested.
// Event bus: none. hopper.js calls it as the simulation takes and pours.

import { PAINTS, paintFor } from './teams.js';

export function createHopperPaint( { seed = 1, paints = PAINTS } = {} ) {

	const byId = new Map();
	let pods = 0, pod = paints[ 0 ], last = paints[ 0 ];
	const pick = ( n ) => ( paints === PAINTS ? paintFor( n ) : paints[ Math.abs( n ) % paints.length ] );

	return {
		/** A full or part load of mixed colours: balls 0 to count - 1. */
		reset( count ) {

			byId.clear(); pods = 0;
			for ( let id = 0; id < count; id ++ ) byId.set( id, pick( id + seed * 131 ) );

		},
		/** A new pod comes out of the pack. Returns its colour. Never the colour of the pod before. */
		startPod() {

			const was = pod;
			pods ++;
			for ( let k = 0; k < 8 && ( pod = pick( pods * 31 + seed * 977 + k * 7 ) ) === was && pods > 1; k ++ );
			return pod;

		},
		get pod() { return pod; },
		/** The ball `id` came in from the pod. */
		poured( id ) { byId.set( id, pod ); },
		/** The ball `id` left through the neck. Returns its colour. */
		taken( id ) {

			last = byId.get( id ) ?? last;
			byId.delete( id );
			return last;

		},
		/** Every ball in the hopper takes one colour (the elements mode: the reservoir being fired). */
		recolor( color ) { for ( const id of byId.keys() ) byId.set( id, color ); pod = last = color; },
		/** Colour of the last ball that left. */
		get last() { return last; },
		colorOf: ( id ) => byId.get( id ) ?? pod,
		get size() { return byId.size; },
	};

}
