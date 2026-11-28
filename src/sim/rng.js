// Seeded random numbers for the simulation. A fixed seed gives the same
// shots, the same breaks and the same splats. No bus traffic.

/**
 * Mulberry32: a small, fast 32 bit generator.
 * @param {number} seed
 * @returns {() => number} uniform in [0, 1)
 */
export function mulberry32( seed ) {

	let s = seed >>> 0;
	return function () {

		s = ( s + 0x6D2B79F5 ) >>> 0;
		let t = s;
		t = Math.imul( t ^ ( t >>> 15 ), t | 1 );
		t ^= t + Math.imul( t ^ ( t >>> 7 ), t | 61 );
		return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296;

	};

}

/**
 * Standard normal sample (mean 0, sd 1) by Box Muller.
 * @param {() => number} rng
 */
export function gauss( rng ) {

	let u = rng();
	while ( u <= 1e-12 ) u = rng();
	const v = rng();
	return Math.sqrt( - 2 * Math.log( u ) ) * Math.cos( 2 * Math.PI * v );

}
