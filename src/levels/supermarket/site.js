// The supermarket as a site (game/field.js registerSite): a flat tiled
// floor, the blocks of the shop and the spawns. No three.js.
// X across the shop, Z along it. The entrance and the tills are south
// (+Z), where the local player starts looking north (-Z). The rivals start
// at the back, by the deli counter.
//
//   z  21.7  south wall, a glass front in its middle
//      14..21 entrance hall: two pallets of offers, two pillars
//      12..14 five tills, across the shop
//      0..8 and -12..-4  eight runs of shelves a row, two rows, a cross aisle between
//      east   three freezer islands
//      -20   the deli counter along the back wall
//  -21.7  north wall
// A roof at 4.2 m with three skylights. Under it an air duct crosses the
// shop over the cross aisle (docs/levels-plan.md, Routes): up a ladder in
// the staff corridor or in a stall of the toilets, crawl, and drop through
// a grille into an aisle. Vents in the duct's floor: lying on one, a body
// looks and fires down into the aisle under it.
// The roof can be walked on (ROOF_WAY): up a ladder from the yard, against the
// back wall, onto a steel step over the coping. From the roof a hatch opens on
// a shaft down to the duct, with a ladder; its floor is a vent, wide enough to
// crouch on. The skylights are panes of glass, one per 2 m: a ball breaks one,
// so does a body that lands on it from a jump, and the hole drops it into the
// aisle under it (levels/skylights.js). A body that walks onto a pane is held.
// Behind the shop's side walls, two ways round it (docs/levels-plan.md, Routes):
//   west  the staff corridor, the length of the shop: three doors and a window
//   east  the front office, the toilets and the storage in a row, a door from
//         one to the next: three doors and a window to the shop
// A window has a sill 1 m high: a body vaults it, the staff and the shoppers
// do not. Doors stand on a row of the nav grid, so routes go through them.
// The cell is the stock room in the north-west corner, 3.5 m square, shut
// on every side: a caught player is put inside and comes out by its door,
// east of it (game/main.js, sim/rulesPoints.js).
// Aisles are 2 m wide, on a 2.9 m pitch, eight runs a row (the user, 2026-12-06: closer, so that a run
// pushed over rests on the next one, askew, and the aisle under it is crawled: levels/topple.js). The nav
// grid (levels/navGrid.js) takes half that pitch across, through an aisle's middle, so each aisle has
// nodes, and 1.7 m along, the rows the doors stand on.
// Outside, inside a fence 48 x 76 m (docs/levels-plan.md, Routes):
//   south  the car park: two rows of cars, nose to the shop. A prone body
//          passes under a car. The entrance is a door in the glass front.
//   north  the delivery yard: a truck, containers, pallets. Two doors: the
//          staff corridor's and the storage's.
//   sides  an alley each, from the car park to the yard. A window gives on
//          each: the corridor's, west, and the toilets', east.
// Event bus: none.

import { BLOCKS, DUCT, SHAFT, VENT, blockCollider, car, duct, landing, row, shelfRun, wallAlong, wallsRound } from '../kit.js';
import { createGridNav } from '../navGrid.js';

export const BOUNDS = { halfX: 24, halfZ: 38 }; // the fence
export const BUILDING = { halfX: 20, halfZ: 22 };
const SHOP = { halfX: 16 }; // the shop floor; the corridor and the rooms are between it and the building's walls
const door = ( at, width = 1.4 ) => ( { at, width, kind: 'door' } ), win = ( at ) => ( { at, width: 1.6, kind: 'window' } );
const INSIDE = [ - BUILDING.halfZ + 0.3, BUILDING.halfZ - 0.3 ];
// The east rooms: the walls across them, and the lane left free along the shop's wall (a nav column).
const ROOMS = { walls: [ - 6, 6 ], lane: 16.9, x0: SHOP.halfX + 0.15, x1: BUILDING.halfX - 0.3 };
// The doors to the outside: the entrance, the corridor's back door, the storage's. Each on a nav column.
const OUT = { entrance: - 0.1, corridor: - 17.1, storage: ROOMS.lane, wallZ: BUILDING.halfZ - 0.15 };
// The car park: cars every 3.4 m, between the nav's columns, in two rows.
const PARK = { rows: [ 27.2, 34 ], first: - 20.5, pitch: 3.4, empty: [ [ 6 ], [ 2, 6, 9 ] ] };
// A run is 0.9 m deep, as a real two-sided gondola (it was 1.2 m: too wide, said the user). The aisles are 2.5 m.
const PITCH = 2.9, RUNS = 8, ROW = 1.7, SHELF = { w: 0.9, run: 8 }; // ROW: the nav's spacing along z
const FIRST = - 12; // x of the westmost run of shelves
const AISLE_X = FIRST + PITCH / 2; // the middle of the first aisle
// Skylights over the 2nd, 4th and 6th aisles. The slabs between them, as [ x from, x to ].
const SKY = [ 1, 3, 5 ].map( ( k ) => AISLE_X + k * PITCH ), SKY_HALF = 0.8;
const ROOF = [ - BUILDING.halfX, ...SKY.flatMap( ( x ) => [ x - SKY_HALF, x + SKY_HALF ] ), BUILDING.halfX ].reduce( ( out, x, i, all ) => ( i % 2 ? [ ...out, [ all[ i - 1 ], x ] ] : out ), [] );
export const CEILING = 4.2;
// The air duct: a trunk over the cross aisle, from the staff corridor to the toilets, through both side walls.
// A landing with a ladder at each end. Three grilles to drop from, over the 1st, 4th and 7th aisles.
// A ledge 0.47 m wide runs along the north side of each grille: a body that hugs that side crawls past the hole
// (its middle is at most 0.25 m off the duct's: the ledge starts 0.08 m off it). A body in the middle falls, and
// so does one along the south side, where the ladders bring it up.
// Vents over the 2nd, 6th and 8th aisles, and the shaft up to the roof's hatch over the 5th: each over an aisle's middle.
const TRUNK = { z: - 1.7, x0: - 17.2, x1: 17.2, grilles: [ 0, 3, 6 ].map( ( k ) => AISLE_X + k * PITCH ), ledge: - 0.47, hug: - 0.24,
	vents: [ 2, 5, 7 ].map( ( k ) => AISLE_X + k * PITCH ), shaft: AISLE_X + 4 * PITCH };
// The roof's top. The ladder from the yard stands at x 8.4 against the back wall, clear of the loading door, the
// pilasters and the air units drawn on it (assets/generated/supermarket_yard/build/build.py facade). The facade's
// coping runs round the roof's edge, 0.14 m high and 0.19 m out from the wall: a steel step goes over it, 8 mm
// out of the coping's outer face and 4 mm over the roof (two faces in one plane flicker: the step's underside and
// the coping's, seen from the yard), and the ladder stands against the step.
const TOP = CEILING + BLOCKS.roof.h, COPING = { out: 0.19, h: 0.14 };
const STEP = { z0: - BUILDING.halfZ - COPING.out - 0.008, z1: - BUILDING.halfZ + 0.45, at: TOP + 0.004, h: COPING.h + 0.046 }, YARD_LADDER = { x: 8.4, z: STEP.z0 - 0.035 };
// The hatch: a hole in the roof over the shaft's room, its lid lying open on the roof to the north.
const HATCH = { x: TRUNK.shaft, z: TRUNK.z, x0: TRUNK.shaft - SHAFT.length / 2, x1: TRUNK.shaft + SHAFT.length / 2, z0: TRUNK.z - DUCT.width / 2, z1: TRUNK.z + DUCT.width / 2 };
// The skylights' panes: one in each bay of PANE m, the length of the building, their top 2 cm under the roof's.
const PANE = { length: 2, h: 0.03, at: TOP - 0.05 };
/** The roof route, for the tests and the captures: the roof's top, the hatch, the vents and their bars' pitch, the ladder. */
export const ROOF_WAY = { top: TOP, hatch: { x: HATCH.x, z: HATCH.z }, vents: TRUNK.vents, ventPitch: VENT.pitch, ladder: YARD_LADDER };
// A slab of the roof, from x0 to x1 and z0 to z1. The one the hatch falls in is four slabs round its hole.
const slab = ( id, x0, x1, z0, z1 ) => ( { id, kind: 'roof', x: ( x0 + x1 ) / 2, z: ( z0 + z1 ) / 2, w: x1 - x0, d: z1 - z0, at: CEILING } );
const roofSlabs = () => ROOF.flatMap( ( [ x0, x1 ], i ) => {

	const Z = BUILDING.halfZ, h = HATCH;
	if ( h.x0 < x0 || h.x1 > x1 ) return [ slab( `roof${ i }`, x0, x1, - Z, Z ) ];
	return [ slab( `roof${ i }`, x0, h.x0, - Z, Z ), slab( `roof${ i }e`, h.x1, x1, - Z, Z ), slab( `roof${ i }n`, h.x0, h.x1, - Z, h.z0 ), slab( `roof${ i }s`, h.x0, h.x1, h.z1, Z ) ];

} );
// Where the aisles are, for the ceiling lights: the ones under a skylight, and the others.
export const AISLES = { sky: SKY, skyHalf: SKY_HALF, lit: [ - 17.9, ...[ - 1, 0, 2, 4, 6, 7 ].map( ( k ) => AISLE_X + k * PITCH ), 17.9 ] };
const CELL = { x1: - 12.3, z1: - 18.3 }; // its inner east and south faces; the outer walls close the rest

export const LAYOUT = [
	// The building's four walls. South: a glass front with the entrance. North: the two back doors.
	// West and east: a window each, on the alleys.
	...wallAlong( 'front', 'x', OUT.wallZ, - BUILDING.halfX, BUILDING.halfX, [ door( OUT.entrance, 2.6 ) ], 0.3, 'glassFront' ),
	...wallAlong( 'back', 'x', - OUT.wallZ, - BUILDING.halfX, BUILDING.halfX, [ door( OUT.corridor ), door( OUT.storage ) ] ),
	...wallAlong( 'wallW', 'z', - BUILDING.halfX + 0.15, ...INSIDE, [ win( - 8 ) ] ),
	...wallAlong( 'wallE', 'z', BUILDING.halfX - 0.15, ...INSIDE, [ win( - 1.8 ) ] ),
	// The fence round the lot.
	...wallsRound( 'fence', { ...BOUNDS, kind: 'fence' } ),
	// The car park.
	...PARK.rows.flatMap( ( z, r ) => Array.from( { length: 13 }, ( _, k ) => k ).filter( ( k ) => ! PARK.empty[ r ].includes( k ) ).flatMap( ( k ) => car( `car${ r }_${ k }`, PARK.first + k * PARK.pitch, z, k * 3 + r ) ) ),
	// The delivery yard.
	{ id: 'truck', kind: 'truck', x: 8.4, z: - 32.3, w: 8, d: 2.5, at: 1.0, h: 2.4 },
	...row( { id: 'truckW', kind: 'wheel', x: 5.2, z: - 33.3, w: 0.9, d: 0.3, h: 1.0 }, 2, 6.4, 0 ),
	...row( { id: 'truckV', kind: 'wheel', x: 5.2, z: - 31.3, w: 0.9, d: 0.3, h: 1.0 }, 2, 6.4, 0 ),
	{ id: 'containerA', kind: 'container', x: - 6.9, z: - 29, w: 6, d: 2.4 },
	{ id: 'containerB', kind: 'container', x: - 13.7, z: - 35.6, w: 6, d: 2.4, color: '#2f5d7a' },
	{ id: 'palletY1', kind: 'pallet', x: - 17, z: - 28.6, w: 1.2, d: 1.0, yaw: 0.2 },
	{ id: 'palletY2', kind: 'pallet', x: 1, z: - 25.4, w: 1.2, d: 1.0 },
	{ id: 'palletY3', kind: 'pallet', x: 13.6, z: - 26, w: 1.2, d: 1.0, yaw: - 0.3 },
	{ id: 'palletY4', kind: 'pallet', x: 0.2, z: - 35.6, w: 1.2, d: 1.0 },
	// The shop's side walls, with their doors and windows.
	...wallAlong( 'sideW', 'z', - SHOP.halfX, ...INSIDE, [ door( - 13.6 ), { ...door( TRUNK.z ), top: DUCT.hole }, win( 5.1 ), door( 10.2 ) ] ),
	...wallAlong( 'sideE', 'z', SHOP.halfX, ...INSIDE, [ door( - 11.9 ), win( - 3.4 ), { at: TRUNK.z, width: 1.4, kind: 'vent', top: DUCT.hole }, door( 3.4 ), door( 15.3 ) ] ),
	// The duct, and its two landings against the outer walls: the ladder of the west one stands in the corridor,
	// the east one's in a stall of the toilets.
	...duct( 'duct', TRUNK.z, TRUNK.x0, TRUNK.x1, TRUNK.grilles, 0.9, TRUNK.ledge, { vents: TRUNK.vents, shafts: [ TRUNK.shaft ], roof: CEILING } ),
	...landing( 'landW', - BUILDING.halfX + 0.3, TRUNK.x0, TRUNK.z - 0.55, - 0.2, - 19, 1, [ TRUNK.x0 - 0.03, TRUNK.z + 0.61, - 0.2 ] ),
	...landing( 'landE', TRUNK.x1, BUILDING.halfX - 0.3, TRUNK.z - 0.55, - 0.2, 19, 1, [ TRUNK.x1 + 0.03, TRUNK.z + 0.61, - 0.2 ] ),
	// East: storage, toilets, office. A door in each wall between them, on the lane.
	...ROOMS.walls.flatMap( ( z, i ) => wallAlong( `room${ i }`, 'x', z, ROOMS.x0, ROOMS.x1, [ { at: ROOMS.lane, width: 1.2, kind: 'door' } ], 0.2 ) ),
	// The toilets' stalls, against the outer wall, and pallets in the storage.
	...row( { id: 'stall', kind: 'partition', x: 18.85, z: - 4.2, w: 1.7, d: 0.08 }, 5, 0, 1.6 ),
	{ id: 'palletS1', kind: 'pallet', x: 18.9, z: - 10, w: 1.2, d: 1.0 },
	{ id: 'palletS2', kind: 'pallet', x: 18.9, z: - 17, w: 1.2, d: 1.0, yaw: 0.2 },
	// Two rows of eight runs. Every run has a crawl bay (kit.js shelfRun): alternately north and south of
	// its middle, so crossing the shop under the shelves zigzags. One in two is full of goods, and looks like a shelf.
	...row( { id: 'shelfN', x: FIRST, z: - 8, w: SHELF.w, d: SHELF.run }, RUNS, PITCH, 0 ).flatMap( ( o, i ) => shelfRun( o, i % 2 ? - 2.2 : 2.2, i % 2 === 1 ) ),
	...row( { id: 'shelfS', x: FIRST, z: 4, w: SHELF.w, d: SHELF.run }, RUNS, PITCH, 0 ).flatMap( ( o, i ) => shelfRun( o, i % 2 ? 2.2 : - 2.2, i % 2 === 0 ) ),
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
	{ id: 'cellE', kind: 'wall', x: CELL.x1 + 0.1, z: ( - BUILDING.halfZ + CELL.z1 ) / 2, w: 0.2, d: CELL.z1 + BUILDING.halfZ },
	// The roof, on the walls, in four slabs: three skylights 1.6 m wide run the length of the shop, each over an aisle.
	// A pane of glass in each 2 m of a skylight. The hatch's hole in the slab over the shaft, its lid open beside it.
	...roofSlabs(),
	...SKY.flatMap( ( x, i ) => Array.from( { length: Math.round( 2 * BUILDING.halfZ / PANE.length ) }, ( _, k ) => ( { id: `sky${ i }_${ k }`, kind: 'skylight', x, z: - BUILDING.halfZ + PANE.length * ( k + 0.5 ), w: 2 * SKY_HALF, d: PANE.length, at: PANE.at, h: PANE.h } ) ) ),
	{ id: 'hatchLid', kind: 'plate', x: HATCH.x, z: HATCH.z0 - 0.65, w: SHAFT.length, d: 1.1, at: TOP },
	// The way up from the yard: the ladder, and the step over the coping at its head.
	{ id: 'roofStep', kind: 'plate', x: YARD_LADDER.x, z: ( STEP.z0 + STEP.z1 ) / 2, w: 0.7, d: STEP.z1 - STEP.z0, at: STEP.at, h: STEP.h },
	{ id: 'roofLadder', kind: 'ladder', x: YARD_LADDER.x, z: YARD_LADDER.z, w: 0.5, d: 0.06, h: STEP.at + STEP.h + 0.9 },
	{ id: 'cellS', kind: 'wall', x: ( - SHOP.halfX + CELL.x1 + 0.2 ) / 2, z: CELL.z1 + 0.1, w: CELL.x1 + 0.2 + SHOP.halfX, d: 0.2 },
];

export const SPAWNS = {
	home: [ { x: 0, z: 19.5, yaw: 0 } ],
	// The first two are the rivals' starts. A respawn takes the one farthest from the others, outdoors too.
	away: [ { x: - 9.5, z: - 16, yaw: Math.PI }, { x: 11, z: - 16.5, yaw: Math.PI }, { x: 0, z: - 16.5, yaw: Math.PI }, { x: 12, z: 30.6, yaw: 0 }, { x: - 12, z: - 25.5, yaw: Math.PI }, { x: - 22.2, z: 6.8, yaw: 0 },
		// More for six fighters (the user, 2026-12-06: five rivals): the storage, the office, the east alley, the west corridor, the car park's west end, the yard's east end.
		{ x: 18, z: - 13.5, yaw: 0 }, { x: 18, z: 12, yaw: Math.PI }, { x: 22.2, z: - 10, yaw: Math.PI }, { x: - 18, z: 16, yaw: 0 }, { x: - 12, z: 30.6, yaw: 0 }, { x: 16, z: - 30, yaw: 0 } ],
};

// The staff (levels/staff.js) and their rounds. yaw 0 looks north (-Z), - PI / 2 east, PI south.
//   security  the front: along the tills and the entrance hall
//   manager   the cross aisle, then down the east lane and along the back
//   clerk     the back aisle, then up the lane behind the freezers
// model: the Meshy body each is drawn as (public/characters, levels/lifeModels.js).
const stop = ( x, z, wait, face ) => ( { x, z, wait, face } );
const E = - Math.PI / 2, W = Math.PI / 2, S = Math.PI, N = 0;
const CREW = [
	{ id: 'security', name: 'The security guard', model: 'policeman', height: 1.80, route: [ stop( - 12, 10, 3, N ), stop( 12, 10, 3, N ), stop( 12, 16, 2, W ), stop( - 12, 16, 2, E ) ] },
	// Only the guard takes a shooter to the cell. The manager and the clerk shout at him, push him off and call the guard (levels/staff.js).
	{ id: 'manager', name: 'The floor manager', model: 'mayor', height: 1.76, jails: false, route: [ stop( - 14, - 2, 3, E ), stop( 10.4, - 2, 3, W ), stop( 10.4, - 15, 2, W ), stop( - 14, - 15, 2, E ) ] },
	{ id: 'clerk', name: 'The clerk', model: 'clerk', height: 1.74, jails: false, route: [ stop( - 5, - 14, 4, S ), stop( 6, - 15, 3, S ), stop( 14.5, - 8, 3, S ), stop( 14.5, 8, 3, N ) ] },
].map( ( c ) => ( { ...c, spawn: { x: c.route[ 0 ].x, z: c.route[ 0 ].z, yaw: c.route[ 0 ].face } } ) );

// Four places to stand in the cell, and its ways out.
export const ZONES = {
	staff: CREW,
	// Shoppers (levels/crowd.js): at a shot they take refuge behind the nearest shelves, counters or cars, and stay in sight.
	crowd: { count: 30, kind: 'shopper', models: [ 'shopper', 'socialite', 'oldman', 'neighbour', 'jogger', 'kid', 'postman' ] },
	// Where the staff cannot follow, and where a body comes out of it (levels/staffWait.js): the duct and its
	// landings, the foot of each ladder and the floor under each grille; and the crawl bays.
	hides: [ { id: 'duct', box: { x0: - BUILDING.halfX, x1: BUILDING.halfX, z0: TRUNK.z - 0.6, z1: - 0.2, y: 1.5, y1: CEILING },
		exits: [ { x: - 19, z: 1.1 }, ...TRUNK.grilles.map( ( x ) => ( { x, z: TRUNK.z } ) ), { x: 19, z: 1.1 } ] },
	// The roof: they wait at the foot of the yard's ladder.
	{ id: 'roof', box: { x0: - BUILDING.halfX - 0.3, x1: BUILDING.halfX + 0.3, z0: - BUILDING.halfZ - 0.4, z1: BUILDING.halfZ + 0.3, y: CEILING }, exits: [ { x: YARD_LADDER.x, z: YARD_LADDER.z - 1.2 } ] },
	// Each crawl bay: a body lying in it is out of the staff's reach, so whoever saw him go in waits at a mouth
	// (the user, 2026-12-06: a shooter camped in a bay with nothing to fear).
	...LAYOUT.filter( ( c ) => c.kind === 'shelfTop' ).map( ( t ) => ( { id: t.id, prone: true, box: { x0: t.x - t.w / 2, x1: t.x + t.w / 2, z0: t.z - t.d / 2, z1: t.z + t.d / 2, y: - 0.5 },
		exits: [ { x: t.x - PITCH / 2, z: t.z }, { x: t.x + PITCH / 2, z: t.z } ] } ) ) ], // the aisles' middles, where the nav's nodes are
	cell: {
		inside: [ [ - 14.8, - 20.8 ], [ - 13.2, - 20.8 ], [ - 14.8, - 19.2 ], [ - 13.2, - 19.2 ] ].map( ( [ x, z ] ) => ( { x, z, yaw: Math.PI } ) ),
		// Three ways out, so nobody can wait at one door (game/spawnPick.js freeExit): into the shop by its door,
		// into the staff corridor, and out to the yard by the corridor's back door. exit: the first, the door.
		exits: [ { x: - 11.2, z: - 17.4, yaw: Math.PI }, { x: - 18, z: - 16.5, yaw: Math.PI }, { x: OUT.corridor, z: - 24, yaw: 0 } ],
		get exit() { return this.exits[ 0 ]; },
	},
};

// The hidden routes, for the bots (ai/hiddenRoutes.js): every crawl bay, the four windows, under each car,
// and the duct from each ladder, past its grilles by their ledges, down by any of the three.
const across = ( act, x, z, half, more = {} ) => ( { act, a: { x: x - half, z }, b: { x: x + half, z }, ...more } );
// From the ladder at the end s (-1 west, 1 east), by the grilles in the order they come: the middle of the duct to the
// first one, where a body falls; or over to the ledge's side before a hole, along it, and on: to the next hole's
// middle to drop there, or to the ledge again. So a bot comes down by any of the three grilles.
const ductWay = ( s ) => {

	const grilles = s < 0 ? TRUNK.grilles : [ ...TRUNK.grilles ].reverse(), top = { x: 19 * s, y: DUCT.floor, z: TRUNK.z };
	const crawl = ( a, b ) => ( { act: 'prone', a, b, oneWay: true, ease: 0.35 } ), ledge = ( x ) => ( { x, y: DUCT.floor, z: TRUNK.z + TRUNK.hug } ), drop = ( g ) => ( { x: g + 0.15 * s, z: TRUNK.z } );
	const out = [ { act: 'ladder', a: { x: 19 * s, z: 0.2 }, b: top, oneWay: true }, crawl( top, drop( grilles[ 0 ] ) ) ];
	let from = top;
	for ( let i = 0; i + 1 < grilles.length; i ++ ) {

		const before = ledge( grilles[ i ] + 1.1 * s ), after = ledge( grilles[ i ] - 1.1 * s );
		out.push( crawl( from, before ), crawl( before, after ), crawl( after, drop( grilles[ i + 1 ] ) ) );
		from = after;

	}

	return out;

};
export const HIDDEN = [
	...LAYOUT.filter( ( o ) => o.kind === 'shelfTop' ).map( ( o ) => across( 'prone', o.x, o.z, PITCH / 2 ) ), // mouth to mouth, aisle middle to aisle middle
	across( 'vault', - SHOP.halfX, 5.1, 1.5 ), across( 'vault', SHOP.halfX, - 3.4, 1.5 ),
	across( 'vault', - BUILDING.halfX + 0.15, - 8, 1.65 ), across( 'vault', BUILDING.halfX - 0.15, - 1.8, 1.65 ),
	...LAYOUT.filter( ( o ) => o.kind === 'car' ).map( ( o ) => across( 'prone', o.x, o.z, PARK.pitch / 2, { ease: 1 } ) ),
	...ductWay( - 1 ), ...ductWay( 1 ),
];

const UP = { x: 0, y: 1, z: 0 };
/** True outside the building: asphalt, the sky, a coarser nav grid. */
export const outdoors = ( x, z ) => Math.abs( x ) > BUILDING.halfX || Math.abs( z ) > BUILDING.halfZ;

export const SITE = {
	bounds: BOUNDS,
	groundHeight: () => 0,
	groundSurface: ( x, z ) => ( outdoors( x, z ) ? 'concrete' : 'stone' ),
	groundAt: ( x, z ) => ( { y: 0, normal: UP, surface: outdoors( x, z ) ? 'concrete' : 'stone' } ),
	laneAmount: () => 1, // no grass
	colliders: () => LAYOUT.map( ( o ) => blockCollider( o, 0 ) ),
	spawns: SPAWNS,
	zones: ZONES,
	// Outdoors one grid point in two; a node in each door to the outside, which stands between two rows.
	nav: ( world ) => createGridNav( world, BOUNDS, { step: { x: PITCH / 2, z: ROW }, origin: { x: AISLE_X, z: 0 }, coarse: outdoors, hidden: HIDDEN,
		portals: [ { x: OUT.entrance, z: OUT.wallZ }, { x: OUT.corridor, z: - OUT.wallZ }, { x: OUT.storage, z: - OUT.wallZ } ] } ),
};
