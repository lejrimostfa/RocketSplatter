// A staff member's legs: he runs after a shooter, sometimes, and tires.
// The sentry's brain (ai/warden.js) jogs at one pace. On top of it:
//   run     at the start of a chase he decides to run (`runChance`), and runs while his breath lasts
//           (`runFor` seconds from full) and the goal is more than `runBeyond` away: the stick at
//           `runStick`, the mover's jog at full (3.8 m/s: a player must sprint to get away)
//   tired   out of breath, he drops to `tiredStick` (about 1.1 m/s) until it is back to `runAgainAt`.
//           It comes back in `restFor` seconds from empty, whatever he does but run
//   plain   otherwise the brain's own pace
// pace() returns the pace and scales the input. No three.js. Event bus: none: levels/staff.js emits
// staffNoticed { type: 'winded' } when breath() goes to 0.

export const RUN_DEFAULTS = { runChance: 0.7, runStick: 1, tiredStick: 0.3, runFor: 6, restFor: 14, runAgainAt: 0.6, runBeyond: 3 };

export function createRunner( { rng, params = {} } ) {

	const P = { ...RUN_DEFAULTS, ...params };
	let breath = 1, winded = false, keen = false;

	return {

		params: P,
		get breath() { return breath; },
		get winded() { return winded; },
		get keen() { return keen; },

		/** A chase starts (he saw the shooter, or hurries to a way out): does he run this time? */
		begin() { keen = rng() < P.runChance; },

		/**
		 * One frame. chasing: he is after somebody now. far: metres to where he is going.
		 * Scales input.moveX and moveZ in place. Returns 'run', 'tired' or 'plain'.
		 */
		pace( dt, input, chasing, far ) {

			const l = Math.hypot( input.moveX, input.moveZ );
			if ( chasing && keen && ! winded && far > P.runBeyond && l > 0.05 ) {

				breath = Math.max( 0, breath - dt / P.runFor );
				if ( breath === 0 ) winded = true;
				input.moveX *= P.runStick / l; input.moveZ *= P.runStick / l;
				return 'run';

			}

			breath = Math.min( 1, breath + dt / P.restFor );
			if ( winded && breath >= P.runAgainAt ) winded = false;
			if ( ! winded ) return 'plain';
			if ( l > P.tiredStick ) { input.moveX *= P.tiredStick / l; input.moveZ *= P.tiredStick / l; }
			return 'tired';

		},

		reset() { breath = 1; winded = false; keen = false; },

	};

}
