// What an adult says out loud. Each situation has a short list of plain
// village lines. A seeded pick avoids saying the same line twice in a row,
// and a gap of lineGap seconds keeps him from talking over himself: a line
// asked for too soon is dropped. The game shows and voices the `said` event.
// Event bus: none. adultModes.js calls say(), adult.js returns the events.

export const ADULT_LINES = Object.freeze( {
	heard: [ 'Hello? Who is there?', 'What was that?', 'Hm? Is someone out there?', 'That had better be the cat.' ],
	paint: [ 'My car! My lovely car!', 'Who painted my car?', 'I only washed it on Sunday!', 'Oh, not the car. Not again.' ],
	prints: [ 'Little muddy footprints.', 'Someone has been walking here.', 'These go somewhere. Let us see.' ],
	wet: [ 'Soap? On my pavement?', 'Why is this all bubbly?' ],
	saw: [ 'Hey! You there!', 'Stop right there, young one!', 'I see you!', 'Come back here!' ],
	watch: [ 'I know you are in there.', 'Come out of there this minute!', 'I can wait all day, you know.' ],
	lost: [ 'Where did you go?', 'Now where did that child get to?', 'Hm. Gone.' ],
	gaveUp: [ 'Fine. But I am watching this street.', 'I will find out who it was.', 'Back to my roses, then.', 'Children. Honestly.' ],
	caught: [ 'Got you! Wait until your parents hear about this.', 'Caught you, young one!', 'Aha! Now then, what is all this?' ],
} );

/** @param {{ rng:()=>number, P:any, lines?:Record<string,string[]> }} o */
export function createLines( { rng, P, lines = ADULT_LINES } ) {

	const last = new Map();
	let lastT = - Infinity, pending = null;

	/**
	 * Returns the `said` event, or null when too soon or the situation has no
	 * line. With `keep`, a line refused for the gap waits up to lineGap for flush().
	 */
	function say( situation, t, keep = false ) {

		const list = lines[ situation ];
		if ( ! list || ! list.length ) return null;
		if ( t - lastT < P.lineGap ) {

			if ( keep ) pending = { situation, until: t + P.lineGap };
			return null;

		}

		let i = Math.floor( rng() * list.length ) % list.length;
		if ( list.length > 1 && i === last.get( situation ) ) i = ( i + 1 ) % list.length;
		last.set( situation, i );
		lastT = t;
		return { type: 'said', line: list[ i ], situation };

	}

	/** The kept line, once the gap allows it, else null. */
	function flush( t ) {

		if ( ! pending || t - lastT < P.lineGap ) return null;
		const p = pending;
		pending = null;
		return t <= p.until ? say( p.situation, t ) : null;

	}

	return { say, flush, lastT: () => lastT };

}
