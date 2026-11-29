// Tuning of an adult villager of SPLAT! (the mayor). Every number of his
// senses, his moods and his walk lives here, so a test or a difficulty
// setting overrides one value without touching the logic.
// Units: metres, seconds, degrees where the name says Deg, 0..1 for alert.
// Event bus: none. warden.js (WARDEN_DEFAULTS) builds on these and overrides sight and pace.

export const ADULT_DEFAULTS = Object.freeze( {

	// Sight of the child.
	sightRange: 22, // m, farthest a standing child in the open is seen
	fovDeg: 150, // total field of view, degrees
	allRoundRange: 1.5, // m, a child this close is felt in any direction
	hedgeSeeRange: 1.2, // m, a child inside a hedge is seen only this close
	crouchSightMul: 0.6, // share of sightRange for a crouched child
	proneSightMul: 0.35, // share of sightRange for a prone child
	chestFrac: 0.8, // chest height as a share of the child's eye height
	eyeHeight: 1.68, // m, his eye above his feet when the MoverState gives none
	childEyeHeight: 1.0, // m, the child's eye when the frame gives none
	noticeNear: 0.3, // s to notice a child at 0 m in the centre of the view
	noticeFar: 2.4, // s to notice a child at the edge of the range
	peripheralSlow: 1.5, // extra notice time at the edge of the view, share of the base
	movingNoticeBoost: 0.5, // extra notice speed for a child moving at 3 m/s or more
	alertNotice: 1.0, // extra notice speed at alert 1
	huntNoticeMul: 4, // notice speed factor in chase and search
	noticeDecay: 0.4, // per second, notice lost while the child is out of sight
	glimpse: 0.35, // notice at which he turns toward a child not yet seen

	// Hearing.
	wallDivide: 2, // a wall between the source and his ears divides the reach by this
	investigateMargin: 2, // reach / distance at or above which a sound is walked to
	hearErrBase: 0.15, // m, sigma of the heard point error at 0 m, per axis
	hearErrPerM: 0.1, // m of sigma added per metre of distance

	// Evidence.
	printSeeRange: 7, // m, a footprint is seen this far
	paintSeeRange: 15, // m, a paint mark
	wetSeeRange: 8, // m, a wet mark of soap
	evidenceTol: 0.35, // m, a sight cast ending this close to the mark sees it
	evidenceCasts: 4, // most sight casts at marks per frame
	carIds: Object.freeze( [ 'car', 'carCabin' ] ), // colliders that are his car
	trailLink: 2.5, // m, longest step between two prints of one trail
	trailMax: 6, // most prints of a trail he follows

	// Alert, 0 calm .. 1 furious.
	paintAlert: 0.5, // first paint seen on his car
	paintMoreAlert: 0.02, // each further paint mark on it
	markAlert: 0.05, // paint elsewhere, soap
	printAlert: 0.15, // a trail of prints
	sightAlert: 0.3, // seeing the child
	soundAlert: 0.1, // a sound he walks to
	alertDecay: 0.004, // per second
	alertWalk: 0.12, // extra walk stick at alert 1
	alertJog: 0.6, // at or above this alert he jogs to what he investigates

	// Timings, seconds.
	curiousTime: 2.5, // looking toward a faint sound or a mark
	lookTime: 3, // looking round at a place he investigates or searches
	glanceTime: 1.2, // a glance at a faint sound while busy
	loseTime: 1.5, // chase without sight before the search starts
	searchTime: 20, // longest search at alert 0
	searchAlertMul: 1, // searchTime grows by this share at alert 1
	searchSpots: 3, // nav spots checked after the last seen point
	searchSpotsAlert: 2, // extra spots at alert 1
	searchRadius: 12, // m, spots farther than this from the last seen point are skipped
	watchTime: 4, // watching a place he cannot reach
	scoldTime: 3, // standing over a caught child
	afterCatchGrace: 3, // s after the scold with no new sighting
	lineGap: 2.5, // shortest time between two spoken lines
	watchLineEvery: 6, // a line while watching a child he cannot reach
	stuckTime: 2.5, // no progress for this long: give up the current goal
	stuckGain: 0.3, // m of progress that resets the stuck timer

	// Walk.
	walkStick: 0.42, // MoveInput magnitude of his walk (mover walkInput 0.5 is 2.4 m/s)
	jogStick: 0.8, // magnitude of his jog
	turnRateDeg: 220, // cap on the head turn, degrees per second
	lookSweepDeg: 70, // half width of a look round, degrees
	lookSweepRate: 1.6, // rad/s of the look round phase
	arriveRadius: 0.45, // m, a goal this close is reached
	waypointRadius: 0.6, // m, a nav waypoint this close is passed
	bodyRadius: 0.35, // m, clearance kept from obstacles
	ladderPad: 0.4, // m, extra clearance from a ladder, so he never takes hold
	sprintDistance: 1.5, // m, sprint in a chase while farther than this
	stepUp: 0.3, // m, a top this high above the ground is walked over
	headClear: 1.9, // m, a collider whose bottom is higher than this is overhead
	streetLevel: 0, // m, height of the street
	dropMax: 0.6, // m, ground lower than streetLevel minus this is the ditch: refused
	brakeDecel: 4, // m/s2, braking on wet grass, to look far enough ahead for the ditch
	replanTime: 0.75, // s, shortest time between two path plans to a moving goal
	catchRange: 0.9, // m, horizontal reach of a catch
	catchHeight: 1.2, // m, largest height difference for a catch

	// Mover (sim/movement.js): vault and slide keys are never sent.
	vaultMinSpeed: Infinity,
	slideMinSpeed: Infinity,

} );
