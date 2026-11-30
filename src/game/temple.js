// The temple as a paintball site: the baths, the U corridor and the gallery
// of infinitex in one world (frame and floor in templeFrame.js, walls and
// columns in templeArch.js). field.js serves it when the site is 'temple'
// (useSite). No three.js here: the simulation, the bots and the tests read
// the same temple as the renderer.
//
// Paintball cover stands in the three rooms (TEMPLE_LAYOUT, drawn by
// props.js as on the field). Home starts in the baths, south, by the
// vestibule, facing the pool. The two rivals start at the north end of the
// gallery: the fight crosses the corridor.
//
// Bots walk straight where they can. Where a wall is in the way they follow
// TEMPLE_NAV, a graph round the pool, along the corridor's middle, through
// the doors and up the ramp's three flights (ai/waypoints.js, createTempleNav).
//
// Event bus: none.

import { CORRIDOR, HALL, NICHES, RAMP, ROOM, VESTIBULE, Z0, alongCorridor, corridorAt, fromGallery, groundHeight, pathCost, toGallery } from './templeFrame.js';
import { POOL_CURB, buildArchColliders } from './templeArch.js';
import { propCollider } from './propColliders.js';
import { createWaypointNav } from '../ai/waypoints.js';

export * from './templeFrame.js';
export { POOL_CURB, POOL_LEDGE, WALL_TOP } from './templeArch.js';
export { RAMP_STEPS } from './templeRamp.js';

const DEG = Math.PI / 180;
const BLUE = '#1d4f9e', GOLD = '#c9a21a', RED = '#a3231d';
// Places round the baths' middle: angle from +Z towards +X (degrees), radius.
const hall = ( deg, r ) => ( { x: r * Math.sin( deg * DEG ), z: r * Math.cos( deg * DEG ) } );
// Along the corridor: s metres, a to the side. `across`: the long side across the corridor.
const passage = ( s, a ) => { const p = corridorAt( s, a ), t = corridorAt( s + 0.01 ); return { ...p, across: Math.atan2( t.x - p.x, t.z - p.z ) }; };
const gallery = ( x, z ) => fromGallery( x, z );

const bunker = ( id, p, color ) => ( { id, kind: 'bunker', color, x: p.x, z: p.z, radius: 0.55, height: 1.45 } );
const low = ( id, p, yaw, w = 2.0 ) => ( { id, kind: 'wall', x: p.x, z: p.z, w, h: 0.95, d: 0.3, yaw, vaultable: true } );
const crate = ( id, p, yaw ) => ( { id, kind: 'wall', look: 'crate', x: p.x, z: p.z, w: 1.0, h: 1.0, d: 0.9, yaw, vaultable: true } );
const panel = ( id, p, yaw, w = 2.4 ) => ( { id, kind: 'panel', x: p.x, z: p.z, w, h: 1.5, d: 0.04, yaw } );

// Cover. Sizes are the field's (field.js LAYOUT). Around the pool it keeps 3 m
// off the curb, so the ring the bots walk (radius 12) stays clear. In the corridor each
// piece leaves 2 m or more to pass, and the middle line stays clear.
export const TEMPLE_LAYOUT = [
	// The baths: a ring of cover round the pool, mirrored east and west.
	bunker( 'bathsBunkerN', hall( 180, 14 ), BLUE ),
	bunker( 'bathsBunkerE', hall( 90, 14.5 ), GOLD ),
	bunker( 'bathsBunkerW', hall( - 90, 14.5 ), GOLD ),
	low( 'bathsWallSE', hall( 30, 15.5 ), 30 * DEG ),
	low( 'bathsWallSW', hall( - 30, 15.5 ), - 30 * DEG ),
	panel( 'bathsPanelNE', hall( 135, 14 ), 135 * DEG ),
	panel( 'bathsPanelNW', hall( - 135, 14 ), - 135 * DEG ),
	crate( 'bathsCrateE', hall( 62, 16 ), 0.35 ),
	crate( 'bathsCrateW', hall( - 62, 16 ), - 0.35 ),
	crate( 'bathsCrateNE', hall( 158, 16.5 ), 0.5 ),
	crate( 'bathsCrateNW', hall( - 158, 16.5 ), - 0.5 ),
	// The corridor: one piece every 14 m or so, on alternate sides.
	crate( 'corridorCrateA', passage( 6, 1.1 ), 0.2 ),
	low( 'corridorWallA', passage( 20, - 1.05 ), passage( 20, 0 ).across, 1.3 ),
	bunker( 'corridorBunker', passage( 37, 0.9 ), RED ),
	panel( 'corridorPanel', passage( 45, - 1.05 ), passage( 45, 0 ).across, 1.3 ),
	crate( 'corridorCrateB', passage( 62, 1.1 ), - 0.2 ),
	low( 'corridorWallB', passage( 76, - 1.05 ), passage( 76, 0 ).across, 1.3 ),
	// The gallery: two bunkers in the basin's water, cover round it, low walls each side of the door.
	bunker( 'galleryBunkerA', gallery( - 4, 2 ), BLUE ),
	bunker( 'galleryBunkerB', gallery( 4, - 2 ), RED ),
	bunker( 'galleryBunkerW', gallery( - 10.3, 6.5 ), GOLD ),
	low( 'galleryWallN', gallery( 0, - 11 ), 0 ),
	low( 'galleryWallSW', gallery( - 5, 10.2 ), 0 ),
	low( 'galleryWallSE', gallery( 5, 10.2 ), 0 ),
	crate( 'galleryCrateNW', gallery( - 10.5, - 9 ), 0.3 ),
	crate( 'galleryCrateNE', gallery( 8.0, - 9.5 ), - 0.4 ),
	panel( 'galleryPanelW', gallery( - 11, - 1 ), Math.PI / 2 ),
];

// Yaw 0 looks along -Z, positive turns left: yaw = atan2( - dx, - dz ) looks along ( dx, dz ).
const HOME = { x: - 3.5, z: 16.5 };
export const TEMPLE_SPAWNS = {
	home: [ { ...HOME, yaw: Math.atan2( HOME.x, HOME.z ) } ], // facing the pool's middle
	away: [ { ...gallery( - 6.5, - 11 ), yaw: Math.PI }, { ...gallery( 6.5, - 11 ), yaw: Math.PI } ], // facing the door
};

/** The colliders of the temple: its architecture (kind 'arch'), then the cover. */
export function buildTempleColliders() {

	return [ ...buildArchColliders(), ...TEMPLE_LAYOUT.map( ( o ) => sunken( { ...propCollider( o, groundHeight( o.x, o.z ) ), room: zoneOfProp( o ) } ) ) ];

}

// A bunker standing in the gallery's basin shows 0.8 m above the floor round it: low enough to vault
// from there (sim/moveVault.js measures the rise from the feet, so from inside the basin it stays too tall).
// The bots do not vault it: their routes go round (ai/waypoints.js).
const SUNKEN_TOP = 1.25; // m above the floor (y 0), the walker's vaultMaxHeight
function sunken( c ) {

	if ( c.type === 'cyl' && c.kind === 'bunker' && c.center.y + c.height <= SUNKEN_TOP ) Object.assign( c, { vaultable: true, botVault: false } );
	return c;

}

const zoneOfProp = ( o ) => ( o.id.startsWith( 'baths' ) ? 'baths' : o.id.startsWith( 'corridor' ) ? 'corridor' : 'gallery' );

/**
 * True where a body (radius `body`) has floor and room inside the walls:
 * the hall outside the pool, an alcove, the passage, the gallery. Colliders
 * are not tested here (the nav adds them).
 */
export function templeStandable( x, z, body = 0.35 ) {

	if ( alongCorridor( x, z, - body ) !== null ) return true;
	const r = Math.hypot( x, z );
	if ( r < HALL.R - body && r > POOL_CURB.outer + body ) return true;
	for ( const n of NICHES.slice( 1 ) ) {

		const out = x * Math.sin( n.at ) + z * Math.cos( n.at ), across = x * Math.cos( n.at ) - z * Math.sin( n.at );
		if ( out > HALL.R * Math.cos( n.half ) - 0.5 && out < HALL.R * Math.cos( n.half ) + n.depth - body && Math.abs( across ) < HALL.R * Math.sin( n.half ) - body ) return true;

	}

	const g = toGallery( x, z );
	return Math.abs( g.x ) < ROOM.X - body && Math.abs( g.z ) < ROOM.Z - body;

}

// The bots' graph. `level`: the height of the floor a node stands on, for the ramp's flights.
const node = ( id, p, level ) => ( { id, x: p.x, z: p.z, ...( level ? { level } : {} ) } );
const RING = [ 0, 1, 2, 3, 4, 5, 6, 7 ].map( ( k ) => node( `ring${k}`, hall( 22.5 + 45 * k, 12 ) ) );
const LEAD = CORRIDOR.lead, ARC = Math.PI * CORRIDOR.radius;
const ARC_NODES = [ 1, 2, 3, 4, 5, 6, 7 ].map( ( k ) => node( `arc${k}`, corridorAt( LEAD + ARC * k / 8 ) ) );
const { east: E, lane: L, y1: Y1, y2: Y2 } = RAMP;
export const TEMPLE_NAV = {
	nodes: [
		...RING,
		node( 'bathsMouth', { x: 0, z: HALL.R - 2.5 } ),
		node( 'vestibule', { x: 0, z: ( VESTIBULE.from + Z0 ) / 2 } ),
		node( 'corridorIn', corridorAt( 1 ) ), node( 'leadIn', corridorAt( LEAD ) ),
		...ARC_NODES,
		node( 'leadOut', corridorAt( LEAD + ARC ) ), node( 'corridorOut', corridorAt( CORRIDOR.length - 1 ) ),
		node( 'stub', gallery( 0, ROOM.Z + 5 ) ),
		node( 'galleryDoor', gallery( 0, ROOM.Z - 1.7 ) ),
		node( 'galleryMiddle', gallery( - 2.5, - 4 ) ),
		// South of the columns under the second landing, then to the foot of the first flight.
		node( 'rampApproach', gallery( 8.0, 12.6 ) ), node( 'rampFoot', gallery( 11.6, 12.6 ) ),
		node( 'flight1', gallery( E, 0 ), Y1 / 2 ), node( 'flight1Top', gallery( E, - 9.8 ), Y1 - 0.1 ),
		node( 'landing1', gallery( 11.5, - 11.4 ), Y1 ), node( 'landing1Lane', gallery( L, - 11.4 ), Y1 ),
		node( 'flight2Foot', gallery( L, - 9.8 ), Y1 + 0.1 ), node( 'flight2', gallery( L, 0 ), ( Y1 + Y2 ) / 2 ), node( 'flight2Top', gallery( L, 9.8 ), Y2 - 0.1 ),
		node( 'landing2Lane', gallery( L, 11.4 ), Y2 ), node( 'landing2', gallery( 11.5, 11.4 ), Y2 ),
		node( 'flight3Foot', gallery( E, 9.8 ), Y2 + 0.1 ), node( 'flight3', gallery( E, 0 ), ( Y2 + ROOM.H ) / 2 ), node( 'flight3Top', gallery( E, - 9.8 ), ROOM.H - 0.1 ),
		node( 'landing3', gallery( 12.0, - 11.4 ), ROOM.H ),
	],
	links: [
		...RING.map( ( n, k ) => [ n.id, RING[ ( k + 1 ) % RING.length ].id ] ),
		[ 'bathsMouth', 'ring0' ], [ 'bathsMouth', 'ring7' ], [ 'bathsMouth', 'vestibule' ], [ 'vestibule', 'corridorIn' ], [ 'corridorIn', 'leadIn' ],
		[ 'leadIn', 'arc1' ], ...ARC_NODES.slice( 1 ).map( ( n, k ) => [ ARC_NODES[ k ].id, n.id ] ), [ 'arc7', 'leadOut' ],
		[ 'leadOut', 'corridorOut' ], [ 'corridorOut', 'stub' ], [ 'stub', 'galleryDoor' ], [ 'galleryDoor', 'galleryMiddle' ], [ 'galleryDoor', 'rampApproach' ], [ 'rampApproach', 'rampFoot' ],
		[ 'rampFoot', 'flight1' ], [ 'flight1', 'flight1Top' ], [ 'flight1Top', 'landing1' ], [ 'landing1', 'landing1Lane' ], [ 'landing1Lane', 'flight2Foot' ],
		[ 'flight2Foot', 'flight2' ], [ 'flight2', 'flight2Top' ], [ 'flight2Top', 'landing2Lane' ], [ 'landing2Lane', 'landing2' ], [ 'landing2', 'flight3Foot' ],
		[ 'flight3Foot', 'flight3' ], [ 'flight3', 'flight3Top' ], [ 'flight3Top', 'landing3' ],
	],
};

/** The bots' navigation in the temple (ai/waypoints.js): set it as world.nav. Only the architecture blocks a route. */
export function createTempleNav( world ) {

	return createWaypointNav( { world, nodes: TEMPLE_NAV.nodes, links: TEMPLE_NAV.links, isWall: ( c ) => c.kind === 'arch', inside: templeStandable, cost: pathCost } );

}
