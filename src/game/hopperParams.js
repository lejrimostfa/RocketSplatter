// The numbers of the hopper simulation (hopperSim.js), each with its unit
// and what it does. A sim takes them as defaults and may override any.
// Event bus: none.

export const HOPPER_SIM_DEFAULTS = {
	gravity: 9.81, // m/s², along world -Y
	restitution: 0.2, // bounce of a fast hit on the wall. Ball on ball is inelastic.
	bounceMin: 0.15, // m/s, slower wall hits do not bounce
	friction: 0.3, // Coulomb, ball on ball
	wallFriction: 0.3, // Coulomb, ball on wall
	damping: 2, // 1/s, drag on the speed relative to the shell
	restSpeed: 0.03, // m/s, a slower ball also gets restDamping, so a creep stops
	restDamping: 30, // 1/s
	inertia: 1, // 0..1, how much of the shell's own motion the balls feel
	maxAccel: 60, // m/s², cap of the felt shell acceleration. The rest of a hard stop comes in the next frames.
	maxSpin: 40, // rad/s, cap of the felt spin
	maxSpinAccel: 800, // rad/s², cap of its change
	maxSpeed: 3, // m/s, cap of a ball's speed relative to the shell
	substep: 1 / 240, // s, longest substep while dt <= maxSubsteps * substep
	maxSubsteps: 8,
	maxDt: 0.05, // s, a longer frame is simulated as this
	iterations: 2, // contact sweeps per substep
	hitSpeed: 0.2, // m/s, contacts closing slower than this get the stacking share, faster ones an even push
	stack: 4, // mass scaling: the upper ball of a pair takes most of the push, so one sweep props the heap
	skin: 0.4, // radii of margin in the pair list. It is rebuilt when a ball moved half of it.
	jump: 0.5, // m in one step: a teleport, no impulse
	jumpAngle: 1.5, // rad in one step: same
	sleepSpeed: 0.05, // m/s, the heap may sleep when no ball is faster
	sleepRms: 0.008, // m/s, and the rms speed of the balls is under this
	sleepTime: 0.2, // s of quiet before it sleeps
	sleepSweeps: 6, // even sweeps without speed when it falls asleep
	wakeAccel: 1.5, // m/s², a felt acceleration that wakes it
	wakeSpin: 0.5, // rad/s, same for a spin
	wakeTilt: 0.05, // rad, a turn of gravity since it slept that wakes it
	knockMin: 0.05, // m/s, a slower wall hit is no knock
};
