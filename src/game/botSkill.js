// How good the rivals are. Each level overrides the human limits of the
// bots (ai/botParams.js): how long they take to react, how far their aim is
// off, how fast they turn and fire. `hard` is the bots' own defaults.
// Event bus: none. main.js gives a level to createBot and to the settings.

export const BOT_SKILL = {
	easy: {
		reactionMin: 1.1, reactionMax: 2.2, reacquireGap: 0.35,
		aimSigmaDeg: 4.6, aimSigmaFloorDeg: 2.2, aimSettleTime: 3.2, aimSpeedSigmaDeg: 1.0,
		turnRateDeg: 110, maxFireRate: 2.5, burstMin: 1, burstMax: 2,
		holdMin: 1.6, holdMax: 3.6, aggression: 0.25,
		fovDeg: 100, fovKeepDeg: 65, hearShotRange: 30, hearStepRange: 9, hearErrBase: 2.5, hearErrPerM: 0.15, hearInvestigate: 0.35,
	},
	normal: {
		reactionMin: 0.7, reactionMax: 1.4, reacquireGap: 0.4,
		aimSigmaDeg: 3.2, aimSigmaFloorDeg: 1.4, aimSettleTime: 2.6, aimSpeedSigmaDeg: 0.8,
		turnRateDeg: 150, maxFireRate: 3.5, burstMin: 1, burstMax: 3,
		holdMin: 1.2, holdMax: 3.0,
		fovDeg: 110, fovKeepDeg: 70, hearShotRange: 38, hearStepRange: 12, hearErrBase: 2, hearErrPerM: 0.12, hearInvestigate: 0.5,
	},
	hard: {},
};

export const DEFAULT_SKILL = 'normal';
