// The six fixed lookdev frames. Never change one between two rounds that
// are compared: add a new frame instead. Field axes are in field.js (+Z is
// the home spawn, the player looks down -Z at yaw 0).
//   eye      where the player stands (x, z), the eye height follows the body
//   lookAt   a point to face, or lookAtSun, or yaw
//   pitch    radians, negative is down
//   place    other players moved for the frame: { id: { x, z, yaw } }
export const FRAMES = [
	// The whole field from the home spawn: sky, firs, nets, bunkers, the lane.
	{ id: '1-field-from-spawn', mode: 'match', eye: { x: - 0.5, z: 12.2 }, yaw: 0, pitch: - 0.06 },
	// An inflatable bunker at arm's length: vinyl, seams, wear, its shadow.
	{ id: '2-bunker-close', mode: 'match', eye: { x: 0.4, z: 3.9 }, lookAt: { x: - 0.4, z: 2.2 }, pitch: - 0.32 },
	// A rival at about 7 m in the open: body, gear, how it sits on the grass.
	{ id: '3-rival-7m', mode: 'match', eye: { x: - 1.4, z: 1.2 }, lookAt: { x: - 3.2, z: - 5.6 }, pitch: - 0.05, place: { bot1: { x: - 3.2, z: - 5.6, yaw: Math.PI - 0.25 } } },
	// Looking toward the sun: exposure, flare, haze, backlit firs.
	{ id: '4-into-the-sun', mode: 'match', eye: { x: 0, z: 8 }, lookAtSun: true, pitch: 0.12 },
	// Looking down at the muddy lane: the marker, the hands, mud and grass.
	{ id: '5-ground-at-feet', mode: 'match', eye: { x: - 1.4, z: 5.5 }, yaw: 0.3, pitch: - 0.75 },
	// A low wall and a panel in grazing light: wood, paint, contact with the ground.
	{ id: '6-wall-and-panel', mode: 'match', eye: { x: 0.2, z: 11.6 }, lookAt: { x: 3.0, z: 8.0 }, pitch: - 0.2 },
];
