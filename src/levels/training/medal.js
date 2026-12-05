// The medal of a whole course run: gold, silver or bronze by the total time
// (levels/training/course.js puts it in courseFinished). Thresholds come from
// the demo's own total (tests/levels/training.test.js prints it): gold is a
// clean run a little faster than the demo, silver a comfortable one,
// bronze a slow one. A run that used the skip key (K) earns none. No bus.

export const MEDAL_SECONDS = { gold: 200, silver: 260, bronze: 340 };

/** 'gold' | 'silver' | 'bronze' | null. seconds: the whole course. skipped: a stand was skipped. */
export function medalFor( seconds, skipped = false, limits = MEDAL_SECONDS ) {

	if ( skipped ) return null;
	for ( const m of [ 'gold', 'silver', 'bronze' ] ) if ( seconds <= limits[ m ] ) return m;
	return null;

}
