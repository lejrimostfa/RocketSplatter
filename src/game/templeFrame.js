// The temple's frame and floor as data: the baths, the U corridor and the
// gallery of infinitex in one world. Numbers are copied from infinitex
// (demo/thermes/building.js, fountain.js, demo/temple/corridor.js,
// demo/gallery/room.js), so no three.js is needed here.
// tests/game/templeSource.test.js checks the copies against the originals.
//
// Frame: the baths' frame of infinitex. Origin at the middle of the round
// hall, on its floor. Y up. The vestibule and the corridor on +Z (south), the
// aquarium glass on -Z (north). The corridor leaves the vestibule at Z0, runs
// 10 m south, turns in half a circle of 20 m round (20, Z0 + 10) and comes back
// north at x = 40 to the gallery, whose middle stands at GALLERY_AT.
//
// Event bus: none.

export const DEG = Math.PI / 180;

// The baths (building.js).
export const HALL = { R: 22, ground: 14, wall: 22, crown: 44, pool: 9, poolDepth: 1.2, columns: 20.6, columnR: 0.8, columnH: 12.4 };
export const WINDOW = { from: 96 * DEG, to: 264 * DEG, sill: 1.0, head: 21 };
export const NICHES = [
	{ name: 'vestibule', at: 0, half: 4 * DEG, height: 6, depth: 9 },
	...[ 26, 78, - 26, - 78 ].map( ( d ) => ( { name: 'alcove' + d, at: d * DEG, half: 6 * DEG, height: 8.5, depth: 2.8 } ) ),
];
export const COLUMNS = [ 13, 39, 65, - 13, - 39, - 65 ].map( ( d ) => d * DEG );
export const PIERS = [ WINDOW.from - 2.5 * DEG, WINDOW.to + 2.5 * DEG ];
export const URNS = [ 44, 60, - 44, - 60 ].map( ( d ) => d * DEG );
// The statues (infinitex thermes/statues.js STATUE_BAYS): bays in degrees, distance from the hall's middle,
// a radius and a top in metres, read from the models as built (nereid 3.8 m on a 0.8 m drum, dolphins 3.2 m
// on 0.9 m). The radius is the body of the group: the dolphins' fins reach 0.98 m, but there the demo's
// walker passes (tests/game/templeSource.test.js), so a ball there flies on to the wall behind.
export const STATUES = [
	{ name: 'nereid', at: [ 26, - 26 ], r: HALL.R + 1.5, radius: 0.75, top: 4.6 },
	{ name: 'dolphins', at: [ 78, - 78 ], r: HALL.R + 1.5, radius: 0.85, top: 4.1 },
];
// The pool's water (fountain.js WATER). Its floor is at - HALL.poolDepth.
export const POOL_WATER = - 0.18;
// A point of the baths' wall: angle a from +Z towards +X, radius r.
export const onWall = ( a, r = HALL.R ) => ( { x: r * Math.sin( a ), z: r * Math.cos( a ) } );

// The corridor (corridor.js).
const VEST = NICHES[ 0 ];
export const Z0 = HALL.R * Math.cos( VEST.half ) + VEST.depth; // where the vestibule ends
export const CORRIDOR = { half: 1.75, wall: 2.95, crown: 4.7, lead: 10, radius: 20, jamb: 1.3, spring: 2.9, deep: 0.5 };
const { lead: LEAD, radius: RADIUS } = CORRIDOR, ARC = Math.PI * RADIUS;
CORRIDOR.length = 2 * LEAD + ARC;
export const VESTIBULE = { half: HALL.R * Math.sin( VEST.half ), from: HALL.R * Math.cos( VEST.half ), to: Z0, height: VEST.height };

// The gallery (room.js), in its own frame: x across, z along, the door on +z.
export const ROOM = { X: 13, Z: 13, H: 14, basin: { a: 9, b: 9, depth: 0.6, water: - 0.42 }, apex: 66, top: 36 };
export const GALLERY_AT = { x: 2 * RADIUS, y: 0, z: Z0 - ( ROOM.Z + 10 ) };
export const DOOR = { half: 1.6, spring: 4.0, rise: 0.5 };
// The gallery's own corridor to the temple's one (parts.corridor of room.js).
export const STUB = { half: 1.75, height: 4.7, from: ROOM.Z + 0.45, to: ROOM.Z + 10 };
const N = 4, STEPS = [ [ 1, - 0.15 ], [ 0.955, - 0.3 ], [ 0.91, - 0.45 ], [ 0.865, - 0.6 ] ];
export const basinK = ( x, z ) => Math.pow( Math.pow( Math.abs( x / ROOM.basin.a ), N ) + Math.pow( Math.abs( z / ROOM.basin.b ), N ), 1 / N );
/** The gallery's floor at (x, z) of its own frame: 0, or a step of the basin. */
export const floorAt = ( x, z ) => { const k = basinK( x, z ); let y = 0; for ( const [ edge, level ] of STEPS ) if ( k < edge ) y = level; return y; };
export const halfAt = ( y ) => ROOM.X * ( ROOM.apex - y ) / ( ROOM.apex - ROOM.H );
// The ramp's first three flights (room.js RAMP, its first ten points), in the gallery's frame.
const RW = 1.7, E = ROOM.X - RW / 2 - 0.25, LANE = E - RW - 0.1, Y1 = 4.67, Y2 = 9.33, TURN = 10.5 + RW / 2;
const H14 = halfAt( 14 + 2.3 ) - RW / 2 - 0.05;
export const RAMP = { width: RW, east: E, lane: LANE, y1: Y1, y2: Y2, end: 10.5, turn: TURN, top: - H14 - RW / 2 };
export const RAMP_LINE = [ [ E, 0, 10.5 ], [ E, Y1, - 10.5 ], [ E, Y1, - TURN ], [ LANE, Y1, - TURN ], [ LANE, Y1, - 10.5 ], [ LANE, Y2, 10.5 ], [ LANE, Y2, TURN ], [ E, Y2, TURN ], [ E, Y2, 10.5 ], [ E, ROOM.H, - 10.5 ] ];

/** A point of the gallery's frame in the temple's frame, and back. */
export const fromGallery = ( x, z ) => ( { x: x + GALLERY_AT.x, z: z + GALLERY_AT.z } );
export const toGallery = ( x, z ) => ( { x: x - GALLERY_AT.x, z: z - GALLERY_AT.z } );
const inGalleryRoom = ( x, z, grow = 0 ) => { const g = toGallery( x, z ); return Math.abs( g.x ) < ROOM.X + grow && Math.abs( g.z ) < ROOM.Z + grow; };

/** The corridor's middle line at s metres: [ x, z, tangent x, tangent z ] (corridor.js line). */
export function line( s ) {

	if ( s <= LEAD ) return [ 0, Z0 + s, 0, 1 ];
	if ( s >= LEAD + ARC ) return [ 2 * RADIUS, Z0 + LEAD - ( s - LEAD - ARC ), 0, - 1 ];
	const f = ( s - LEAD ) / RADIUS;
	return [ RADIUS - RADIUS * Math.cos( f ), Z0 + LEAD + RADIUS * Math.sin( f ), Math.sin( f ), Math.cos( f ) ];

}

/** A point s along the corridor, a metres to the side (towards the inside of the U is positive). */
export function corridorAt( s, a = 0 ) {

	const [ x, z, tx, tz ] = line( s );
	return { x: x + tz * a, z: z - tx * a };

}

/** [ s along, a to the side ] of a point (corridor.js where). s < 0 in the vestibule, s > length in the gallery's stub. */
export function where( x, z ) {

	if ( z <= Z0 + LEAD ) return x < RADIUS ? [ z - Z0, x ] : [ LEAD + ARC + ( Z0 + LEAD - z ), - ( x - 2 * RADIUS ) ];
	const dx = x - RADIUS, dz = z - ( Z0 + LEAD ), f = Math.atan2( dz, - dx );
	return [ LEAD + f * RADIUS, RADIUS - Math.hypot( dx, dz ) ];

}

// The passage from the baths' hall to the gallery's door: the vestibule (s from
// - VEST.depth to 0), the U (0 to length) and the gallery's stub (length to length + 10).
const S_FROM = VESTIBULE.from - Z0, S_TO = CORRIDOR.length + ( STUB.to - ROOM.Z );
const halfWidth = ( s ) => ( s < 0 ? VESTIBULE.half : s > CORRIDOR.length ? STUB.half : CORRIDOR.half );

/**
 * How far along the passage a point is, metres, or null outside it. 0 is the
 * end of the vestibule, CORRIDOR.length the start of the gallery's stub.
 * Negative in the vestibule, above the length in the stub. `slack`: how far
 * past the walls a point still counts (a body pressed on them is inside).
 */
export function alongCorridor( x, z, slack = 0.3 ) {

	const [ s, a ] = where( x, z );
	if ( s < S_FROM || s > S_TO || Math.abs( a ) > halfWidth( s ) + slack ) return null;
	// The vestibule starts on the hall's arc, the stub on the gallery's wall.
	if ( s < 0 && Math.hypot( x, z ) < HALL.R - 0.05 ) return null;
	if ( s > CORRIDOR.length && inGalleryRoom( x, z ) ) return null;
	return s;

}

/**
 * The room a point belongs to: 'baths' (the round hall, its alcoves and its
 * vestibule), 'corridor' (the U, s from 0 to its length) or 'gallery' (the
 * square hall and its stub). A point outside the building gets the nearest room.
 */
export function templeZone( x, z ) {

	const s = alongCorridor( x, z );
	if ( s !== null ) return s < 0 ? 'baths' : s > CORRIDOR.length ? 'gallery' : 'corridor';
	if ( inGalleryRoom( x, z ) ) return 'gallery';
	const r = Math.hypot( x, z );
	if ( r < HALL.R + 3.2 ) return 'baths';
	const g = toGallery( x, z ), dGallery = Math.hypot( Math.max( 0, Math.abs( g.x ) - ROOM.X ), Math.max( 0, Math.abs( g.z ) - ROOM.Z ) );
	const [ sc, ac ] = where( x, z ), dCorridor = sc >= 0 && sc <= CORRIDOR.length ? Math.max( 0, Math.abs( ac ) - CORRIDOR.half ) : Infinity;
	const best = Math.min( r - HALL.R, dGallery, dCorridor );
	return best === dCorridor ? 'corridor' : best === dGallery ? 'gallery' : 'baths';

}

/** Height of the floor. The baths' pool is sunk, the gallery's basin steps down. 0 elsewhere. */
export function groundHeight( x, z ) {

	if ( Math.hypot( x, z ) < HALL.pool ) return - HALL.poolDepth;
	if ( inGalleryRoom( x, z ) ) { const g = toGallery( x, z ); return floorAt( g.x, g.z ); }
	return 0;

}

/** Height of the water's surface over (x, z), or null where the floor is dry. */
export function waterLevel( x, z ) {

	if ( Math.hypot( x, z ) < HALL.pool ) return POOL_WATER;
	if ( inGalleryRoom( x, z ) ) { const g = toGallery( x, z ); if ( floorAt( g.x, g.z ) < ROOM.basin.water ) return ROOM.basin.water; }
	return null;

}

/** 'water' where the floor is under water, 'stone' everywhere else (marble, basalt, paving). */
export const groundSurface = ( x, z ) => ( waterLevel( x, z ) === null ? 'stone' : 'water' );

const UP = Object.freeze( { x: 0, y: 1, z: 0 } );
/** The floor is flat between its steps: the normal is always straight up. */
export const groundAt = ( x, z ) => ( { y: groundHeight( x, z ), normal: UP, surface: groundSurface( x, z ) } );

// A point of the baths' mouth (the vestibule's opening on the hall) and of the gallery's door.
export const BATHS_MOUTH = { x: 0, z: VESTIBULE.from };
export const GALLERY_DOOR = fromGallery( 0, ROOM.Z );

/**
 * A rough walking distance between two points, for the bots' choice of cover:
 * straight inside one room, else along the passage (the rooms meet only through it).
 */
export function pathCost( a, b ) {

	const coord = ( p ) => {

		const s = alongCorridor( p.x, p.z );
		if ( s !== null ) return { room: null, s };
		const zone = templeZone( p.x, p.z );
		if ( zone === 'gallery' ) return { room: 'gallery', s: S_TO + Math.hypot( p.x - GALLERY_DOOR.x, p.z - GALLERY_DOOR.z ) };
		return { room: 'baths', s: S_FROM - Math.hypot( p.x - BATHS_MOUTH.x, p.z - BATHS_MOUTH.z ) };

	};
	const ca = coord( a ), cb = coord( b );
	if ( ca.room && ca.room === cb.room ) return Math.hypot( a.x - b.x, a.z - b.z );
	return Math.abs( ca.s - cb.s );

}
