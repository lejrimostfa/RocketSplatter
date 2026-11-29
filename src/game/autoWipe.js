// The player wipes the visor by himself: after STILL seconds without
// moving, firing or loading, and again every AGAIN seconds while he stays
// still. Moving starts the count over. No key to learn.
// Pure state, unit tested. Event bus: none. main.js calls update() each
// frame and wipes the visor when it returns true.

export const AUTO_WIPE = { still: 5, again: 6, speed: 0.3 }; // seconds, seconds, m/s

export function createAutoWipe( P = AUTO_WIPE ) {

	let still = 0, next = P.still;
	return {
		/** s: { speed, firing, busy, alive }. True on the frame the wipe should start. */
		update( dt, s ) {

			if ( ! s.alive || s.firing || s.busy || ! ( s.speed < P.speed ) ) { still = 0; next = P.still; return false; }
			still += dt;
			if ( still < next ) return false;
			next = still + P.again;
			return true;

		},
		get still() { return still; },
	};

}
