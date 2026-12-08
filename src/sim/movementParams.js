// Every tunable number of the player movement. The mover reads this object at
// each substep, so a debug panel can change `mover.params` live.
// No bus traffic here: this is plain data.
// Units: metres, seconds, radians, m/s, m/s^2.

const DEG = Math.PI / 180;

export const MOVEMENT_DEFAULTS = {
	gravity: 9.81,
	substep: 1 / 120,
	radius: 0.3,
	// How far the body reaches along its facing line, ahead of and behind its
	// axis, beyond that radius: standing, the arms hold the marker out. A
	// crouch puts the knees forward, a prone body is long, with elbows ahead
	// of the head and the feet behind. Measured on the posed body.
	reach: { stand: [ 0.16, 0 ], crouch: [ 0.18, 0 ], prone: [ 0.42, 0.83 ] },
	leanReach: 0.1, // how far a full lean carries the head and hand to the side
	reachRate: 6, // 1/s, how fast the footprint follows a change of posture
	// Capsule height above the feet per body shape.
	height: { stand: 1.8, crouch: 1.2, prone: 0.5, slide: 0.8, kneeSlide: 1.1 },
	// Free height a body needs under a walkable layer (a slab, a roof). A crouch
	// ducks lower than its capsule, so it passes under a slab 1 m up.
	headroom: { stand: 1.8, crouch: 0.95, prone: 0.5, slide: 0.8, kneeSlide: 1.1 },
	// Colliders whose top is below feet + stepClear are ignored.
	stepClear: 0.05,
	// A walkable top at most this far above the feet is stepped onto, and a
	// drop this deep off one is stepped down. Higher, the top is a wall.
	stepUp: 0.3,
	maxChunk: 0.1, // longest move between two push outs

	// Target speeds.
	walk: 2.4,
	jog: 3.8,
	sprint: 6.6,
	crouch: 1.7,
	crawl: 0.8,
	backMul: 0.6,
	strafeMul: 0.8,
	walkInput: 0.5, // stick magnitude at or below which the gait is a walk
	sprintMinMoveZ: 0.5,

	// Momentum. Limits come from grip * gravity times these factors.
	accelFactor: 0.6,
	accelFalloff: 0.45, // share of the push lost at sprint speed
	brakeFactor: 0.8,
	turnGrip: 0.9, // share of the grip usable for cornering
	turnRateMax: 10, // rad/s at walking pace and below
	turnBrakePow: 0.5, // how much a remaining turn angle cuts the target speed
	lowSpeed: 0.4, // below this the velocity moves straight toward the wish

	// Slope effect on the target speed. grade = rise per metre of run.
	uphillK: 0.9,
	uphillMin: 0.35,
	downhillK: 0.35,
	downhillMax: 1.12,

	// Exertion.
	exertRise: 0.08, // per second of sprint
	exertRest: 0.15, // per second near rest or walking
	exertJog: 0.03, // per second at a jog
	exertTrimStart: 0.6,
	exertTrimMax: 0.1, // share of sprint speed lost when fully out of breath

	// Eye height and lean.
	eye: { stand: 1.68, crouch: 1.05, prone: 0.32, slide: 0.55, kneeSlide: 0.95 },
	eyeRate: 10,
	crouchLift: 0.35, // m a crouched body may rise to fire over low cover (input.eyeLift): a high kneel
	headClear: 0.2, // m kept between the eye and a layer above, for that rise
	leanRate: 8,
	leanStep: 0.4, // m the body sidesteps at full lean when the input gives no leanReach
	leanStepRate: 9, // 1/s, how fast the body follows the sidestep target
	accelRate: 8, // smoothing of state.accel

	// Ground following and landing.
	snapDown: 0.06,
	snapSlope: 1.2, // extra snap per metre moved, for downhill running
	landMin: 0.3, // fall height that gives a 'land' footstep

	// Slides.
	slideHipMin: 5.2,
	slideKneeMin: 3.2,
	slideEnd: 1.2,
	slideSteer: 25 * DEG, // rad/s
	slideMuScale: 1,
	slideKneeDrag: 1.8, // extra friction factor of the knee slide
	slideCooldown: 1.5,
	slideRunBefore: 0.6,
	slideRunSpeed: 3.0, // speed that counts as running for the anti exploit
	slideSegment: 0.15,
	slideHitEnd: 0.8, // normal speed lost on an obstacle that ends a slide
	slideRecover: 0.4, // time spent crouched after a slide before standing

	// Speed vault.
	vaultMinSpeed: 2.5,
	vaultReach: 0.9,
	vaultAutoReach: 0.45, // reach of the vault a sprint starts by itself
	vaultMinHeight: 0.45,
	vaultMaxHeight: 1.25,
	vaultMaxDrop: 1.0,
	vaultLandMargin: 0.35,
	vaultClear: 0.08,
	vaultArcSpeed: 3.0,
	// A real speed vault takes time: the hand plants, the hips go over. At a
	// sprint the arc alone would last 0.2 s. It lasts at least this, more
	// for a higher top: 0.55 s over 0.5 m, 0.65 s over 1 m.
	vaultMinTime: 0.45, // seconds
	vaultTimePerRise: 0.2, // seconds per metre of rise
	vaultExit: 0.85,

	// Jump, on the vault key when nothing is there to climb or vault
	// (moveJump.js). The rise goes linearly from jumpHeight at a standstill
	// to jumpRunHeight at sprint speed. They are equal: a jump is 0.4 m at
	// any speed, and a sprint carries it about 3.7 m.
	jumpHeight: 0.4, // m the feet rise at a standstill. 0 turns the jump off.
	jumpRunHeight: 0.4,
	jumpCooldown: 0.35, // after landing a jump, before the next one
	jumpMinRoom: 0.1, // free height a jump needs above the posture's headroom

	// Ladders (moveLadder.js).
	ladderSpeed: 1.6, // m/s up or down
	ladderGap: 0.25, // from the ladder's open face to the line of the feet
	ladderReach: 0.3, // how far beyond the radius the face may be to take hold
	ladderFoot: 0.5, // feet at most this far above the ladder's bottom take hold
	ladderBehind: 0.6, // a walkable top this far behind the ladder is its top
	ladderHands: 0.9, // with no top support the feet stop this far below the top
	ladderStepTime: 0.3, // s to step from the ladder onto the top support
	ladderStep: 0.3, // m climbed per 'ladder' footstep
	ladderLookDown: 0.6, // rad: a view pitched lower than this makes forward go down
	ladderPushOff: 0.6, // m/s away from the wall when letting go
	ladderRegrab: 0.5, // s after leaving a ladder before taking hold again

	// Hiding places (moveHide.js).
	passableDrag: 0.6, // speed factor inside a passable collider without its own drag
	rustleSpeed: 0.5, // m/s: slower, a body inside makes no rustle
	rustleInterval: 0.35, // s between two rustles

	// Climb onto a walkable top with the vault key.
	climbMax: 1.35, // highest top above the feet that can be climbed
	climbDepth: 0.5, // a vaultable walkable top shallower than this is crossed
	climbIn: 0.35, // how far past the edge the feet end, at most half the depth
	climbSpeed: 2.2, // m/s of rise: a climb lasts at least rise / climbSpeed
	climbExit: 1.5, // top speed on the top after a climb

	// Contact with cover.
	contactSkin: 0.02,
	pressureSpeed: 3.0, // wanted speed into a surface that gives pressure 1
	softSink: 0.06,
	contactInterval: 0.05,

	// Weightless (moveFloat.js, mover.float( true )): off until a game turns it on.
	floatReach: 0.6, // m from the body to a surface a hand or a foot can push on
	floatPush: 2.5, // m/s^2 along the wish while a surface is within reach
	floatPushMax: 1.4, // m/s a push-off reaches along the wish
	floatAir: 0.05, // m/s^2 in open air: almost nothing
	floatAirMax: 0.3, // m/s that open air control reaches
	floatDrag: 0.02, // 1/s, the cabin air: momentum is kept
	floatBounce: 0.3, // share of the normal speed given back by a hit (a padded hull)
	floatGlide: 0.6, // share of the other speed kept by a hard hit
	floatHard: 0.6, // m/s of normal speed that makes a hit hard (full glide loss)
	floatHitMin: 0.25, // m/s of normal speed that emits floatHit

	// Gait.
	stepBase: 0.35,
	stepPerSpeed: 0.19, // step length = stepBase + stepPerSpeed * speed
	footOffset: 0.11,
	sprintKindSpeed: 5.2,
	impulseDecay: 9,
};

/** Defaults with overrides. Nested groups merge one level deep. */
export function mergeParams( over = {} ) {

	const out = structuredClone( MOVEMENT_DEFAULTS );
	for ( const k of Object.keys( over ) ) {

		const v = over[ k ];
		if ( v && typeof v === 'object' && out[ k ] && typeof out[ k ] === 'object' ) Object.assign( out[ k ], v );
		else out[ k ] = v;

	}

	return out;

}
