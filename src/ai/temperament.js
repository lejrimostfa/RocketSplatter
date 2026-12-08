// Temperament of a bot: how it fights, on top of its skill (game/botSkill.js).
// Skill says how well it aims and how fast it reacts. Temperament says what it
// chooses: to push, to wait in ambush, to run away, to hide under a car.
// Each one sets some choice numbers (botParams.js) and scales some timings.
// So two bots of one skill do not fight alike. No bus: createBot applies it.
//
//   bold      pushes up, slides in, dodges by a strafe or a slide, rarely runs
//   steady    the defaults
//   cautious  holds long behind cover and fires from it (ambush), dodges
//             flat, falls back when outnumbered or hit
//   coward    falls back at the first hit or when two come, hides under a
//             car when there is one, drops flat when shot at

export const TEMPERAMENTS = Object.freeze( {
	bold: {
		set: {
			aggression: 0.7, slideChance: 0.9, sneakChance: 0.2, ambush: 0.3,
			dodgeChance: 0.35, dodgeStrafe: 0.5, dodgeSlide: 0.4, dodgeProne: 0.1,
			fleeOutnumbered: 3, fleeOnHit: 0, fleeAmmo: 0.05, hideUnderChance: 0,
		},
		scale: { holdMin: 0.6, holdMax: 0.6, suppressThreshold: 1.6 },
	},
	steady: { set: {}, scale: {} },
	cautious: {
		set: {
			aggression: 0.12, ambush: 0.9,
			dodgeChance: 0.5, dodgeStrafe: 0.3, dodgeSlide: 0.1, dodgeProne: 0.6,
			fleeOutnumbered: 2, fleeOnHit: 0.4, fleeAmmo: 0.2, hideUnderChance: 0.3,
		},
		scale: { holdMin: 2, holdMax: 2.2, peekMax: 1.6, burstMax: 1.5 },
	},
	coward: {
		set: {
			aggression: 0.05, ambush: 0.4,
			dodgeChance: 0.8, dodgeStrafe: 0.3, dodgeSlide: 0.2, dodgeProne: 0.5,
			fleeOutnumbered: 1, fleeOnHit: 0.9, fleeAmmo: 0.35, hideUnderChance: 0.8,
		},
		scale: { holdMax: 1.5, suppressThreshold: 0.6 },
	},
} );

/** The order bots get them in: bot i takes ORDER[ i % 4 ], so a team of three is never alike. */
export const TEMPERAMENT_ORDER = Object.freeze( [ 'cautious', 'bold', 'coward', 'steady' ] );

/** The temperament of the i-th bot of a match. */
export const temperamentFor = ( i ) => TEMPERAMENT_ORDER[ ( ( i % 4 ) + 4 ) % 4 ];

/**
 * Params with a temperament applied: its numbers set, its timings scaled.
 * An unknown or missing name gives the params as they are.
 * @param {object} params  a full parameter set (BOT_DEFAULTS and the skill)
 * @param {string} [name]
 */
export function applyTemperament( params, name ) {

	const T = TEMPERAMENTS[ name ];
	const out = { ...params };
	if ( ! T ) return out;
	Object.assign( out, T.set );
	for ( const [ k, v ] of Object.entries( T.scale ) ) if ( Number.isFinite( out[ k ] ) ) out[ k ] *= v;
	// A burst stays a whole number of balls.
	out.burstMax = Math.max( out.burstMin, Math.round( out.burstMax ) );
	return out;

}
