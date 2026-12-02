// The supermarket as a site (game/field.js registerSite): a flat tiled
// floor, the blocks of the shop and the spawns. No three.js.
// X across the shop, Z along it. The entrance and the tills are south
// (+Z), where the local player starts looking north (-Z). The rivals start
// at the back, by the deli counter.
//
//   z  21.7  south wall, a glass front in its middle
//      14..21 entrance hall: two pallets of offers, two pillars
//      12..14 five tills, across the shop
//      0..8 and -12..-4  seven aisles of shelves, two runs each, a cross aisle between
//      east   three freezer islands
//      -20   the deli counter along the back wall
//  -21.7  north wall
// A roof at 3.5 m with three skylights.
// The cell is the stock room in the north-west corner, 3.5 m square, shut
// on every side: a caught player is put inside and comes out by its door,
// east of it (game/main.js, sim/rulesPoints.js).
// Aisles are 2.2 m wide, on a 3.4 m pitch. The nav grid (levels/navGrid.js)
// takes half that pitch through an aisle's middle, so each aisle has nodes.
// Event bus: none.

import { blockCollider, row, shelfRun, wallsRound } from '../kit.js';
import { createGridNav } from '../navGrid.js';

export const BOUNDS = { halfX: 16, halfZ: 22 };
const PITCH = 3.4, SHELF = { w: 1.2, run: 8 };
const FIRST = - 12; // x of the westmost run of shelves
const AISLE_X = FIRST + PITCH / 2; // the middle of the first aisle
// Skylights over the 2nd, 4th and 6th aisles. The slabs between them, as [ x from, x to ].
const SKY = [ 1, 3, 5 ].map( ( k ) => AISLE_X + k * PITCH ), SKY_HALF = 0.8;
const ROOF = [ - BOUNDS.halfX, ...SKY.flatMap( ( x ) => [ x - SKY_HALF, x + SKY_HALF ] ), BOUNDS.halfX ].reduce( ( out, x, i, all ) => ( i % 2 ? [ ...out, [ all[ i - 1 ], x ] ] : out ), [] );
export const CEILING = 3.5;
// Where the aisles are, for the ceiling lights: the ones under a skylight, and the others.
export const AISLES = { sky: SKY, lit: [ - 1, 0, 2, 4, 6, 7 ].map( ( k ) => AISLE_X + k * PITCH ) };
const CELL = { x1: - 12.3, z1: - 18.3 }; // its inner east and south faces; the outer walls close the rest

export const LAYOUT = [
	...wallsRound( 'wall', { ...BOUNDS, skip: [ 's' ] } ),
	// South: wall, glass front 8 m wide, wall.
	{ id: 'wallSW', kind: 'wall', x: - 10, z: 21.85, w: 12, d: 0.3 },
	{ id: 'front', kind: 'glassFront', x: 0, z: 21.9, w: 8, d: 0.2 },
	{ id: 'wallSE', kind: 'wall', x: 10, z: 21.85, w: 12, d: 0.3 },
	// Seven aisles, two runs each. Every run has a crawl bay (kit.js shelfRun): alternately north and south of
	// its middle, so crossing the shop under the shelves zigzags. One in two is full of goods, and looks like a shelf.
	...row( { id: 'shelfN', x: FIRST, z: - 8, w: SHELF.w, d: SHELF.run }, 7, PITCH, 0 ).flatMap( ( o, i ) => shelfRun( o, i % 2 ? - 2.2 : 2.2, i % 2 === 1 ) ),
	...row( { id: 'shelfS', x: FIRST, z: 4, w: SHELF.w, d: SHELF.run }, 7, PITCH, 0 ).flatMap( ( o, i ) => shelfRun( o, i % 2 ? 2.2 : - 2.2, i % 2 === 0 ) ),
	// Freezer islands, east.
	...row( { id: 'freezer', kind: 'freezer', x: 12.6, z: - 9, w: 1.4, d: 4 }, 3, 0, 6 ),
	// The deli counter along the back.
	{ id: 'deli', kind: 'deli', x: - 2, z: - 19.6, w: 16, d: 1 },
	// Tills: a desk each, across the front.
	...row( { id: 'till', kind: 'till', x: - 10, z: 13, w: 0.7, d: 2 }, 5, 4.4, 0 ),
	// The entrance hall.
	{ id: 'palletW', kind: 'pallet', x: - 9, z: 17.5, w: 1.2, d: 1.0, yaw: 0.3 },
	{ id: 'palletE', kind: 'pallet', x: 8.5, z: 18, w: 1.2, d: 1.0, yaw: - 0.2 },
	{ id: 'pillarW', kind: 'pillar', x: - 5, z: 17, w: 0.6, d: 0.6 },
	{ id: 'pillarE', kind: 'pillar', x: 5, z: 17, w: 0.6, d: 0.6 },
	// The stock room: the cell. Two walls close the corner.
	{ id: 'cellE', kind: 'wall', x: CELL.x1 + 0.1, z: ( - BOUNDS.halfZ + CELL.z1 ) / 2, w: 0.2, d: CELL.z1 + BOUNDS.halfZ },
	// The roof, on the walls, in four slabs: three skylights 1.6 m wide run the length of the shop, each over an aisle.
	...ROOF.map( ( [ x0, x1 ], i ) => ( { id: `roof${ i }`, kind: 'roof', x: ( x0 + x1 ) / 2, z: 0, w: x1 - x0, d: 2 * BOUNDS.halfZ, at: CEILING } ) ),
	{ id: 'cellS', kind: 'wall', x: ( - BOUNDS.halfX + CELL.x1 + 0.2 ) / 2, z: CELL.z1 + 0.1, w: CELL.x1 + 0.2 + BOUNDS.halfX, d: 0.2 },
];

export const SPAWNS = {
	home: [ { x: 0, z: 19.5, yaw: 0 } ],
	away: [ { x: - 9.5, z: - 16, yaw: Math.PI }, { x: 11, z: - 16.5, yaw: Math.PI }, { x: 0, z: - 16.5, yaw: Math.PI } ],
};

// The staff (levels/staff.js) and their rounds. yaw 0 looks north (-Z), - PI / 2 east, PI south.
//   security  the front: along the tills and the entrance hall
//   manager   the cross aisle, then down the east lane and along the back
//   clerk     the back aisle, then up the lane behind the freezers
const stop = ( x, z, wait, face ) => ( { x, z, wait, face } );
const E = - Math.PI / 2, W = Math.PI / 2, S = Math.PI, N = 0;
const CREW = [
	{ id: 'security', name: 'The security guard', route: [ stop( - 12, 10, 3, N ), stop( 12, 10, 3, N ), stop( 12, 16, 2, W ), stop( - 12, 16, 2, E ) ] },
	{ id: 'manager', name: 'The floor manager', route: [ stop( - 14, - 2, 3, E ), stop( 10.4, - 2, 3, W ), stop( 10.4, - 15, 2, W ), stop( - 14, - 15, 2, E ) ] },
	{ id: 'clerk', name: 'The clerk', route: [ stop( - 5, - 14, 4, S ), stop( 6, - 15, 3, S ), stop( 14.5, - 8, 3, S ), stop( 14.5, 8, 3, N ) ] },
].map( ( c ) => ( { ...c, spawn: { x: c.route[ 0 ].x, z: c.route[ 0 ].z, yaw: c.route[ 0 ].face } } ) );

// Four places to stand in the cell, and its door: the floor just east of it, facing the shop.
export const ZONES = {
	staff: CREW,
	// Shoppers (levels/crowd.js): they run out by the front door or the emergency exit at the back, east.
	crowd: { count: 30, kind: 'shopper', exits: [ { x: 0, z: 20.5 }, { x: 14.5, z: - 20.5 } ] },
	cell: {
		inside: [ [ - 14.8, - 20.8 ], [ - 13.2, - 20.8 ], [ - 14.8, - 19.2 ], [ - 13.2, - 19.2 ] ].map( ( [ x, z ] ) => ( { x, z, yaw: Math.PI } ) ),
		exit: { x: - 11.2, z: - 17.4, yaw: Math.PI },
	},
};

const UP = { x: 0, y: 1, z: 0 };

export const SITE = {
	bounds: BOUNDS,
	groundHeight: () => 0,
	groundSurface: () => 'stone',
	groundAt: () => ( { y: 0, normal: UP, surface: 'stone' } ),
	laneAmount: () => 1, // no grass
	colliders: () => LAYOUT.map( ( o ) => blockCollider( o, 0 ) ),
	spawns: SPAWNS,
	zones: ZONES,
	nav: ( world ) => createGridNav( world, BOUNDS, { step: PITCH / 2, origin: { x: AISLE_X, z: 0 } } ),
};
