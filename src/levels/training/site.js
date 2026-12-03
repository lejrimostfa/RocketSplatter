// The training course as a site (game/field.js): a flat concrete lane and
// the blocks of its stands (levels/training/stands.js). No three.js.
// The course runs east: the player starts at its west end, looking east.
// No bots, so no nav. Event bus: none.

import { blockCollider } from '../kit.js';
import { LANE, layoutCourse } from './stands.js';

export const COURSE = layoutCourse();
export const BOUNDS = { halfX: COURSE.total / 2 + 1, halfZ: LANE.half + 1 };
const UP = { x: 0, y: 1, z: 0 }, EAST = - Math.PI / 2;
// The strips of another ground (a stand's `ground`): turf where a slide must carry.
export const STRIPS = COURSE.stands.map( ( s ) => s.ground ).filter( Boolean );
const surfaceAt = ( x ) => STRIPS.find( ( g ) => x >= g.x0 && x <= g.x1 )?.surface ?? 'concrete';

export const SITE = {
	bounds: BOUNDS,
	groundHeight: () => 0,
	groundSurface: ( x ) => surfaceAt( x ),
	groundAt: ( x ) => ( { y: 0, normal: UP, surface: surfaceAt( x ) } ),
	laneAmount: () => 1, // no grass
	colliders: () => COURSE.layout.map( ( o ) => blockCollider( o, 0 ) ),
	spawns: { home: [ { x: COURSE.start + 1.2, z: 0, yaw: EAST } ], away: [] },
	zones: {},
};
