// Tuning of the bots. Every human limit lives here, so a test or a
// difficulty setting can override one number without touching the logic.
// No bus here: the bots only read perception and return a MoveInput and a
// wish to fire. The game feeds both into the same mover and marker a human uses.

export const BOT_DEFAULTS = Object.freeze( {

	// Aim.
	turnRateDeg: 240, // cap on yaw and pitch change, degrees per second
	reactionMin: 0.25, // seconds from first sight to first shot
	reactionMax: 0.55,
	reacquireGap: 0.6, // an enemy lost for longer than this counts as newly seen
	aimSigmaDeg: 1.3, // aim error when the target was just acquired
	aimSigmaFloorDeg: 0.45, // aim error after a long time on target
	aimSettleTime: 1.5, // seconds for the error to shrink most of the way
	aimSpeedSigmaDeg: 0.4, // extra error per m/s of own speed
	fireToleranceDeg: 3, // the aim must be this close to the solution to fire
	// The marker comes up on the sight once the bot faces its target, at a
	// walk at most. It stays up within the wider keep limits.
	sightStartDeg: 15, sightKeepDeg: 35, // aim error, degrees
	sightStartSpeed: 2.6, sightKeepSpeed: 3.1, // own speed, m/s (walk 2.4, jog 3.8)
	maxFireRate: 5.5, // balls per second
	burstMin: 2,
	burstMax: 4,
	muzzleSpeed: 85, // m/s, used by the fallback ballistic solver
	gravity: 9.81,
	allyClearance: 1.0, // never fire when an ally is this close to the line
	allyChestHeight: 1.2,

	// Perception.
	chestFrac: 0.8, // chest height as a share of the eye height
	sightRange: 70,
	// Field of view. fovDeg is the full width of the cone around where the bot
	// looks. Within fovFullDeg of the centre (half angle) it reacts at the
	// normal time. Toward the edge the reaction takes up to fovSlowMul times as
	// long. Outside the cone it sees nothing. An enemy it already tracks stays
	// seen up to fovKeepDeg (half angle), so a strafe does not drop it.
	fovDeg: 120,
	fovFullDeg: 30,
	fovSlowMul: 2,
	fovKeepDeg: 75,
	// Hearing (hearing.js). A heard enemy becomes a known position, never a
	// target. A solid collider between them multiplies the range by hearWallMul.
	hearShotRange: 45, // metres, a ball leaving a marker
	hearStepRange: 15, // metres, a footstep of a jog or a sprint
	hearStepSpeed: 3.2, // m/s: a walk (2.4) makes no noise, a jog (3.8) does
	hearWallMul: 0.5,
	hearErrBase: 1.5, // sigma of the position error, metres
	hearErrPerM: 0.1, // more error per metre of distance
	hearHoldTime: 1.0, // a burst of sounds keeps one guess for this long
	hearInvestigate: 0.6, // chance to go and look after a hold when it only heard
	memoryTime: 15, // a last known position is forgotten after this
	searchAfter: 5, // nothing seen for this long: go and look

	// Cover and movement.
	coverMargin: 0.55, // spot distance past the collider surface
	crouchEyeHeight: 1.0,
	standEyeHeight: 1.6,
	arriveRadius: 0.45,
	advanceMinGain: 2, // a new cover must be this much closer to the threat
	aggression: 0.35, // chance to move up after a hold
	sprintDistance: 1.5, // sprint while the goal is farther than this
	slideChance: 0.6,
	sneakChance: 0.5, // share of the runs that take the level's hidden routes (hiddenRoutes.js)
	slideDistance: 2.5,
	slideMinSpeed: 4.5,
	vaultLookAhead: 1.2,
	vaultMinSpeed: 1.5,
	bodyRadius: 0.35,
	leanStep: 0.4, // m the body sidesteps at full lean (input.leanReach)
	leanEyeShift: 0.06, // m the eye leans past the body, as the bodycam does
	leanOffset: 0.46, // eye offset from the cover spot at full lean: leanStep + leanEyeShift

	// Timings of the state machine, seconds.
	holdMin: 0.8,
	holdMax: 2.2,
	peekMin: 1.0,
	peekMax: 2.0,
	suppressThreshold: 1.5, // near miss pressure that makes the bot duck
	suppressDecay: 1.5, // time constant of that pressure
	suppressMin: 0.9,
	suppressMax: 1.6,

	// Choices away from the average (botEvade.js, hideUnder.js). A temperament
	// (temperament.js) sets most of them per bot.
	ambush: 0.5, // chance, in a hold, to come out and fire at once at an enemy seen from the cover
	dodgeChance: 0.3, // chance to dodge a ball that passes close
	dodgeStrafe: 0.6, dodgeSlide: 0.15, dodgeProne: 0.25, // how it dodges: weights
	dodgeMin: 0.35, dodgeMax: 0.7, // s of a strafe
	proneDodgeMin: 1.2, proneDodgeMax: 2.2, // s flat on the ground
	dodgeCooldown: 1.2, // s after a dodge before the next
	fleeOutnumbered: 2, // fall back when known enemies outnumber the bot and its near allies by this many
	fleeOnHit: 0.3, // chance to fall back when hit and still in
	fleeAmmo: 0.15, // fall back when the hopper holds less than this share and a reload is due
	fleeNear: 30, // m: enemies seen within this, in the last fleeRecent s, count
	fleeRecent: 4,
	allyNear: 15, // m: allies within this count with the bot
	fleeMinGain: 3, // a fallback spot is at least this much farther from the threat
	fleeTime: 7, // s at most to reach it
	fleeHold: 2, // the hold after a fallback lasts this many times as long
	fleeCooldown: 6, // s after a fallback before the next
	hideUnderChance: 0.25, // chance, on a fallback, to crawl under a car or a truck near
	hideRange: 14, // m from the bot to the car
	hideMin: 6, hideMax: 14, // s it stays under
	hideLeaveNear: 3.5, // m: an enemy this near sends it out
	reloadAt: 0.3, // reload in cover, no enemy in sight, under this share of the hopper

} );

/**
 * The choices above all off: the bots of before (no temperament, no fallback,
 * no dodge, no hiding under a car, no ambush, a reload only once empty).
 */
export const BOT_CLASSIC = Object.freeze( {
	ambush: 0, dodgeChance: 0, fleeOutnumbered: Infinity, fleeOnHit: 0, fleeAmmo: 0, hideUnderChance: 0, reloadAt: 0,
} );

/** @param {Partial<typeof BOT_DEFAULTS>} [over] */
export function botParams( over ) {

	return { ...BOT_DEFAULTS, ...( over || {} ) };

}

/**
 * Small seeded generator (mulberry32). Returns a function giving 0..1.
 * @param {number} seed
 */
export function makeRng( seed ) {

	let a = ( seed >>> 0 ) || 1;
	return function () {

		a = ( a + 0x6D2B79F5 ) >>> 0;
		let t = a;
		t = Math.imul( t ^ ( t >>> 15 ), t | 1 );
		t ^= t + Math.imul( t ^ ( t >>> 7 ), t | 61 );
		return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296;

	};

}

/** Hash of a string id, to seed a default rng per bot. */
export function hashId( id ) {

	let h = 2166136261;
	const s = String( id );
	for ( let i = 0; i < s.length; i ++ ) h = Math.imul( h ^ s.charCodeAt( i ), 16777619 );
	return h >>> 0;

}
