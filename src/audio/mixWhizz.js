// What a paintball sounds like flying past. Pure, no Web Audio.
//   whizzTimbre  Each ball has its own whistle: no shell is perfectly
//                round, so each one spins and flutters its own way. Drawn
//                from the ball's seed, so the same ball always sounds the
//                same and two balls rarely sound alike.
//   flyBy        Where the sound starts and ends: along the ball's own
//                line, from ahead of the closest point to past it. The
//                panner then moves it from front to back on the side the
//                ball really passed.
// mix.js uses both for paintballPassed. engine.js moves the panner along
// the path. voicesWeapon.js plays the timbre. The ricochet whine
// (voicesSplash.js) reuses the timbre of the ball.

const clamp = ( x, a, b ) => Math.min( b, Math.max( a, x ) );

/** A number in [0, 1) from a seed and a slot. Same input, same output. */
export function hash01( seed, k ) {

	let h = Math.imul( ( seed | 0 ) ^ Math.imul( k + 1, 0x9e3779b1 ), 0x85ebca6b );
	h ^= h >>> 13; h = Math.imul( h, 0xc2b2ae35 ); h ^= h >>> 16;
	return ( h >>> 0 ) / 4294967296;

}

/** The whistle of one ball. */
export function whizzTimbre( seed ) {

	const h = ( k ) => hash01( seed, k );
	return {
		tone: 1700 + 2600 * h( 0 ), // Hz, the pitch it whistles at
		flutter: 16 + 54 * h( 1 ), // Hz, the beat of its spin
		depth: 0.15 + 0.65 * h( 2 ), // how deep that beat is
		q: 2.5 + 6 * h( 3 ), // narrow band: a pure whistle, wide: a hiss
		tonal: 0.05 + 0.3 * h( 4 ), // how much of a pitched note there is in the air
		air: 0.6 + 0.6 * h( 5 ), // loudness of the rush
	};

}

/** Seconds the whizz lasts: longer when it passes further, shorter when faster. */
export function whizzDuration( distance = 0.5, speed = 80 ) {

	const near = clamp( distance / 1.5, 0, 1 );
	return ( 0.065 + 0.08 * near ) * clamp( 80 / ( speed || 80 ), 0.7, 1.3 );

}

// Share of the whizz spent before the closest point.
export const WHIZZ_PEAK = 0.45;

/**
 * Path of the sound: along unit `dir` through `point`, reaching it at
 * WHIZZ_PEAK of `time`. Returns { from, to, time }, or null without a dir.
 */
export function flyBy( point, dir, distance, speed ) {

	const l = dir ? Math.hypot( dir.x, dir.y, dir.z ) : 0;
	if ( ! ( l > 1e-6 ) || ! point ) return null;
	// Short enough that the sound stays on its side: about 30 degrees ahead to 35 behind.
	const time = whizzDuration( distance, speed ), half = clamp( 0.25 + 1.2 * distance, 0.3, 1.6 );
	const ahead = half * 2 * WHIZZ_PEAK, past = half * 2 * ( 1 - WHIZZ_PEAK );
	const ux = dir.x / l, uy = dir.y / l, uz = dir.z / l;
	return {
		from: { x: point.x - ux * ahead, y: point.y - uy * ahead, z: point.z - uz * ahead },
		to: { x: point.x + ux * past, y: point.y + uy * past, z: point.z + uz * past },
		time,
	};

}
