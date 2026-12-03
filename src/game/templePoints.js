// The elements mode's places in the temple: where each team comes in, and
// the points the teams fight for (sim/capture.js). Three bodies a team.
// Home starts in the baths, the rivals in the gallery, 100 m away by the
// corridor. A base cannot be taken. Five points lie between them: one in
// each hall and three along the corridor, whose middle one is the bend.
// Plain numbers in the temple's frame. Event bus: none.

import { HALL, DEG, CORRIDOR, ROOM, onWall, corridorAt, fromGallery, groundHeight } from './templeFrame.js';
import { TEMPLE_SPAWNS } from './temple.js';

const RING = ( HALL.pool + HALL.columns ) / 2; // between the pool and the columns
// The rivals' base is 20 m further from the corridor than home's: the corridor's points lean their way by as much.
const MID = 0.617, ANGLE = 110; // degrees round the pool, clear of the cover
const point = ( id, name, p ) => ( { id, name, x: p.x, y: groundHeight( p.x, p.z ), z: p.z } );
const facing = ( p, to ) => ( { ...p, yaw: Math.atan2( p.x - to.x, p.z - to.z ) } ); // yaw 0 looks along -Z

/** The points to take, from the baths to the gallery. */
export const TEMPLE_POINTS = [
	point( 'A', 'Baths', onWall( ANGLE * DEG, RING ) ),
	point( 'B', 'West walk', corridorAt( CORRIDOR.length * 0.38 ) ),
	point( 'C', 'Bend', corridorAt( CORRIDOR.length * MID ) ),
	point( 'D', 'East walk', corridorAt( CORRIDOR.length * ( 2 * MID - 0.38 ) ) ),
	point( 'E', 'Gallery', fromGallery( 0, ROOM.Z - 2 ) ),
];

const HOME = TEMPLE_SPAWNS.home[ 0 ], AWAY = TEMPLE_SPAWNS.away;
/** Three spawns a team: the temple's own, and more beside them. */
export const ELEMENTS_SPAWNS = {
	home: [ HOME, facing( { x: 3.5, z: HOME.z }, { x: 0, z: 0 } ), facing( { x: 0, z: HOME.z + 2.2 }, { x: 0, z: 0 } ) ],
	away: [ ...AWAY, { ...fromGallery( 0, - 9.6 ), yaw: Math.PI } ],
};

/** The team's colours on the floor and on the map: the jerseys' (players.js). */
export const TEAM_COLOR = { home: 0x3fbf5f, away: 0xd8403a, none: 0xd8d2c0 };
