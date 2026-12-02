// The village street as data: ground height, ground surface and what
// stands on it. No three.js, so the simulation and the tests read the same
// street as the renderer. field.js serves it in place of the paintball
// field when the site is 'village' (useSite).
// Same frame and same size as the field: X across, Z along, the player
// starts at +Z looking down -Z.
//
// Across the street, from west to east:
//   the neighbour's garden, with a house and a shed
//   a drainage ditch, 1.4 m deep, with a muddy floor
//   the road
//   a raised pavement
//   the mayor's garden wall, then his garden, his house and his garage
// Three levels to move on (sim/moveSupport.js):
//   street   the road, the pavement, the gardens
//   upper    tops flagged `walkable`: the bin, the garage roof, the car,
//            the walls, the crate and the shed. The bin is the step to the
//            garage roof, the crate the step to the shed.
//   lower    the ditch, covered for most of its length: a crouched body
//            passes under the covers and the drive's slab. Three stretches
//            are open, fenced with cones and tape, with a ladder out.
//            Further south a culvert covers it for 4 m: only a prone body
//            passes. A pipe runs under the road from
//            the ditch to a pit in the mayor's garden: prone only. And a
//            prone body passes under the mayor's tall car.
// Ladders (`ladder`) stand against the garage and the shed. Hedges
// (`passable`) let a body in and hide it.
// Event bus: none.

const smooth = ( a, b, x ) => { const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) ); return t * t * ( 3 - 2 * t ); };

export const ROAD = { x: - 1, half: 2.5 }; // centre line and half width, metres
export const PAVEMENT = { from: 1.5, to: 2.9, rise: 0.12 }; // east of the road
export const DITCH = { x: - 4.7, floor: 0.55, bank: 0.3, depth: 1.4 }; // half width of the floor, width of a bank

// The pipe under the road: a trench across the street, covered at street
// level (the covers are colliders below). Its floor is level with the floor
// of the ditch and with a pit behind the pavement, so a body crawls in flat.
// A concrete headwall with a round mouth closes each end (villageProps.js).
// 0.55 m free under the covers, 0.5 m under the culvert: a child lies down
// to pass (0.35 m), crouched it needs 0.72 m. Two walls (pipeWallN,
// pipeWallS) close its sides: the ground alone would let the body climb into
// the earth beside it. The trench is wider than the tube, so its earth sides
// never show inside it.
const PIPE_ROOM = 0.55;
export const PIPE = { z: 10.5, half: 0.3, from: DITCH.x, to: 3.3, depth: DITCH.depth, cover: DITCH.depth - PIPE_ROOM, pit: { x: 3.9, half: 0.6 } };
export const CRAWL_ROOM = 0.5; // free height of the culvert
const pipeAmount = ( x, z ) => smooth( PIPE.half + 0.25, PIPE.half + 0.12, Math.abs( z - PIPE.z ) ) * smooth( PIPE.from - 0.3, PIPE.from, x ) * smooth( PIPE.to + 0.1, PIPE.to, x );
// The pit's west side is the headwall: steep there, a slope on the other three.
const pitAmount = ( x, z ) => smooth( PIPE.pit.half + ( x < PIPE.pit.x ? 0.05 : 0.45 ), PIPE.pit.half, Math.abs( x - PIPE.pit.x ) ) * smooth( PIPE.pit.half + 0.45, PIPE.pit.half, Math.abs( z - PIPE.z ) );

/** 1 in the ditch's floor, 0 outside its banks. */
export const ditchAmount = ( x ) => smooth( DITCH.floor + DITCH.bank, DITCH.floor, Math.abs( x - DITCH.x ) );
/** 1 on the road and the pavement, 0 on soil. */
export const pavedAmount = ( x ) => smooth( ROAD.x - ROAD.half - 0.08, ROAD.x - ROAD.half, x ) * smooth( PAVEMENT.to + 0.08, PAVEMENT.to, x );
/** Where no grass grows: paved ground and the ditch. */
export const bareAmount = ( x, z = 0 ) => Math.max( pavedAmount( x ), smooth( 0, 0.3, ditchAmount( x ) ), pitAmount( x, z ), pipeAmount( x, z ) );

export function groundHeight( x, z ) {

	const road = ( x - ROAD.x ) / ROAD.half, paved = pavedAmount( x ), kerb = smooth( PAVEMENT.from - 0.03, PAVEMENT.from + 0.03, x );
	// The road is cambered. The pavement and the mayor's garden sit a kerb higher.
	const street = - 0.03 * Math.min( 1, road * road ) * paved * ( 1 - kerb ) + PAVEMENT.rise * kerb;
	// Lawns are never flat.
	const lawn = ( 1 - paved ) * ( 0.03 * Math.sin( x * 1.1 + 0.4 ) * Math.cos( z * 0.7 ) + 0.05 * smooth( - 5.6, - 7, x ) );
	// The deepest cut wins: the ditch, or the pipe's trench and its pit.
	const level = street + lawn;
	return Math.min( level - DITCH.depth * ditchAmount( x ), level * ( 1 - Math.max( pipeAmount( x, z ), pitAmount( x, z ) ) ) - PIPE.depth * Math.max( pipeAmount( x, z ), pitAmount( x, z ) ) );

}

export function groundSurface( x, z = 0 ) {

	if ( pitAmount( x, z ) > 0.5 ) return 'soil';
	if ( pipeAmount( x, z ) > 0.5 && ditchAmount( x ) < 0.5 ) return 'concrete';
	const d = ditchAmount( x );
	if ( d > 0.85 ) return 'mud';
	if ( d > 0.05 ) return 'wetGrass';
	return pavedAmount( x ) > 0.5 ? 'concrete' : 'grass';

}

// The ditch is covered at street level for most of its length. Three
// stretches stay open, each fenced with cones and tape (ditchWorks.js), with
// an aluminium site ladder at one end. Under the covers, 1.24 m is left: a
// crouched child passes, unseen from the street.
// `z`: the open stretch. `top`: the end the ladder stands at, against the
// edge of the cover there. That cover is its top: the climber steps onto it
// (sim/moveLadderFrame.js finds it behind the ladder's head).
export const DITCH_OPENINGS = [
	{ id: 'North', z: [ - 10.0, - 7.0 ], top: - 10.0 },
	{ id: 'Middle', z: [ 0.3, 4.5 ], top: 0.3 },
	{ id: 'South', z: [ 9.4, 12.5 ], top: 12.5 },
];
const COVER_H = 0.16;
const cover = ( id, z0, z1 ) => ( { id, kind: 'slab', x: DITCH.x, z: ( z0 + z1 ) / 2, w: 2.0, h: COVER_H, d: z1 - z0, at: 0, lift: - COVER_H, surface: 'concrete', walkable: true } );
// The ladder stands on the floor, its back on the cover's edge, off the
// middle so the way under the cover stays clear beside it, and it rises
// 0.9 m above the street, as a site ladder does. A ladder never blocks a body.
export const DITCH_LADDER = { width: 0.5, thick: 0.08, above: 0.9, off: 0.28 };
const ditchLadder = ( o ) => {

	const dir = o.top === o.z[ 0 ] ? 1 : - 1, L = DITCH_LADDER;
	return { id: `ladderDitch${ o.id }`, kind: 'siteLadder', x: DITCH.x + L.off, z: o.top + dir * ( L.thick / 2 + 0.005 ), w: L.width, h: DITCH.depth + L.above, d: L.thick, at: - DITCH.depth, surface: 'plastic', ladder: true };

};

// Where the pipe leaves the ditch: the foot of its bank, under the front of the road's cover.
export const PIPE_MOUTH = DITCH.x + DITCH.floor;
const CAR_FLOOR = 0.5; // underside of the mayor's tall 4x4 above the road: a prone body fits
// What stands on the street. x, z: centre. w across, h up, d along.
// `lift`: height of the underside above the ground level there (0: on it).
// `at`: the ground level it is built on, when that is not the ground under
// its centre (a slab over the ditch sits at street level).
// The bench by the shed, where the old man sits (villageFolk.js): his root
// stands at OLDMAN_POST, facing east, and his hips in the Sit clip sit 0.31 m
// behind it and 0.2 m to his left, on the seat.
export const OLDMAN_POST = { x: - 6.75, z: 5.0 };
export const BENCH = { x: - 7.06, z: 4.8, w: 0.42, d: 1.5, h: 0.45 };
const wall = ( id, x, z, d, o = {} ) => ( { id, kind: 'gardenWall', x, z, w: 0.25, h: 1.15, d, surface: 'concrete', walkable: true, vaultable: true, ...o } );
export const VILLAGE_LAYOUT = [
	// The mayor's side.
	wall( 'wallNorth', 3.05, - 5.75, 14.5 ),
	wall( 'wallSouth', 3.05, 6.0, 6.0 ), // the gate is the gap between the two
	{ id: 'house', kind: 'house', x: 6.4, z: 2.0, w: 4.6, h: 5.4, d: 7.0, surface: 'concrete' },
	{ id: 'garage', kind: 'garage', x: 6.6, z: - 9.0, w: 4.0, h: 2.3, d: 5.0, surface: 'concrete', walkable: true },
	{ id: 'bin', kind: 'bin', x: 4.2, z: - 7.2, w: 0.6, h: 1.0, d: 0.7, surface: 'plastic', walkable: true },
	// The mayor's car, by the kerb: the body on its wheels, and the cabin on the body.
	{ id: 'car', kind: 'car', x: 0.45, z: - 4.0, w: 1.85, h: 0.7, d: 4.4, at: CAR_FLOOR, surface: 'plastic', walkable: true },
	{ id: 'carCabin', kind: 'carCabin', x: 0.45, z: - 3.75, w: 1.6, h: 0.6, d: 2.2, at: CAR_FLOOR + 0.7, surface: 'plastic', walkable: true },
	// The ditch: the slab of the drive, and the culvert.
	{ id: 'slab', kind: 'slab', x: DITCH.x, z: - 1.0, w: 2.0, h: 0.16, d: 2.6, at: 0, lift: - 0.16, surface: 'concrete', walkable: true },
	{ id: 'culvert', kind: 'slab', x: DITCH.x, z: 6.5, w: 2.0, h: DITCH.depth - CRAWL_ROOM, d: 4.0, at: 0, lift: CRAWL_ROOM - DITCH.depth, surface: 'concrete', walkable: true },
	// The covers of the ditch, between the openings, the drive's slab and the culvert. The end walls hold them.
	cover( 'coverNorth', - 13.99, - 10.0 ), cover( 'coverMiddle', - 7.0, - 2.3 ), cover( 'coverPipe', 8.5, 9.4 ), cover( 'coverSouth', 12.5, 13.99 ),
	...DITCH_OPENINGS.map( ditchLadder ),
	// The covers of the pipe: the road, then the pavement. Level with the ground beside them.
	{ id: 'pipeRoad', kind: 'roadPatch', x: ( PIPE.from + 0.55 + PAVEMENT.from ) / 2, z: PIPE.z, w: PAVEMENT.from - PIPE.from - 0.55, h: PIPE.cover, d: 1.5, at: 0, lift: - PIPE.cover, surface: 'concrete', walkable: true },
	{ id: 'pipeWalk', kind: 'slab', x: ( PAVEMENT.from + PIPE.to ) / 2, z: PIPE.z, w: PIPE.to - PAVEMENT.from, h: PIPE.cover + PAVEMENT.rise, d: 1.5, at: PAVEMENT.rise, lift: - PIPE.cover - PAVEMENT.rise, surface: 'concrete', walkable: true },
	// The sides of the pipe, from its floor up to its covers. Drawn as the tube (villageProps.js).
	...[ 'N', 'S' ].map( ( side, i ) => ( { id: `pipeWall${ side }`, kind: 'pipeWall', x: ( PIPE_MOUTH + PIPE.pit.x - PIPE.pit.half ) / 2, z: PIPE.z + ( i ? 1 : - 1 ) * ( PIPE.half + 0.05 ), w: PIPE.pit.x - PIPE.pit.half - PIPE_MOUTH, h: PIPE.depth - PIPE.cover + 0.1, d: 0.1, at: - PIPE.depth - 0.1, surface: 'concrete' } ) ),
	// Ladders: thin, against a wall, never in the way.
	{ id: 'ladderGarage', kind: 'ladder', x: 7.6, z: - 6.45, w: 0.5, h: 2.75, d: 0.08, surface: 'plywood', ladder: true },
	{ id: 'ladderShed', kind: 'ladder', x: - 7.5, z: 9.55, w: 0.5, h: 2.4, d: 0.08, surface: 'plywood', ladder: true },
	// Hedges: a body goes in, slowly, and is out of sight.
	{ id: 'hedgeGarden', kind: 'hedge', x: 3.6, z: - 4.1, w: 0.8, h: 1.6, d: 3.0, surface: 'grass', passable: true, drag: 0.55 },
	{ id: 'hedgeGate', kind: 'hedge', x: 6.0, z: 6.15, w: 2.4, h: 1.4, d: 1.1, surface: 'grass', passable: true, drag: 0.55 },
	{ id: 'hedgeNeighbour', kind: 'hedge', x: - 6.2, z: 1.6, w: 1.0, h: 1.5, d: 3.4, surface: 'grass', passable: true, drag: 0.55 },
	// The neighbour's side.
	{ id: 'neighbour', kind: 'house', x: - 7.7, z: - 5.0, w: 2.4, h: 4.8, d: 8.0, surface: 'concrete' },
	{ id: 'shed', kind: 'shed', x: - 7.5, z: 8.2, w: 2.2, h: 2.0, d: 2.6, surface: 'plywood', walkable: true },
	{ id: 'crate', kind: 'crate', x: - 6.05, z: 8.2, w: 0.7, h: 0.9, d: 0.7, surface: 'plywood', walkable: true },
	// The old man's bench: drawn as slats and iron by villageFolk.js, a plain box to bodies and balls.
	{ id: 'bench', kind: 'bench', x: BENCH.x, z: BENCH.z, w: BENCH.w, h: BENCH.h, d: BENCH.d, surface: 'plywood', walkable: true },
	// The street is closed at both ends and behind the gardens.
	// The end walls go down to the floor of the ditch, so it is closed too.
	{ id: 'endNorth', kind: 'stoneWall', x: 0, z: - 14.15, w: 18.6, h: 2.6 + DITCH.depth + 0.2, d: 0.3, at: - DITCH.depth - 0.2, surface: 'concrete' },
	{ id: 'endSouth', kind: 'stoneWall', x: 0, z: 14.15, w: 18.6, h: 2.6 + DITCH.depth + 0.2, d: 0.3, at: - DITCH.depth - 0.2, surface: 'concrete' },
	{ id: 'endWest', kind: 'stoneWall', x: - 9.15, z: 0, w: 0.3, h: 2.6, d: 28, surface: 'concrete' },
	{ id: 'endEast', kind: 'stoneWall', x: 9.15, z: 0, w: 0.3, h: 2.6, d: 28, surface: 'concrete' },
];

/** The colliders of the street (sim/contracts.js), each with its `kind` and `size` for the renderer. */
export function buildVillageColliders() {

	return VILLAGE_LAYOUT.map( ( o ) => {

		const base = ( o.at ?? groundHeight( o.x, o.z ) ) + ( o.lift ?? 0 );
		// A thing set on uneven ground is sunk a little, so no gap shows under it.
		const sink = o.at === undefined ? 0.04 : 0, h = o.h + sink;
		return { id: o.id, kind: o.kind, type: 'box', center: { x: o.x, y: base - sink + h / 2, z: o.z }, half: { x: o.w / 2, y: h / 2, z: o.d / 2 }, yaw: 0, surface: o.surface, walkable: !! o.walkable, vaultable: !! o.vaultable, ladder: !! o.ladder, passable: !! o.passable, drag: o.drag, size: [ o.w, h, o.d ] };

	} );

}

export const VILLAGE_SPAWN = { x: ROAD.x, z: 12.2, yaw: 0 };

// Where an adult can walk, as a small graph: the mayor's brain paths over
// it (ai/warden.js). `exit`: a way out a child may have taken, worth a look.
// `hide`: a place a child may be hiding in or under. He never leaves the
// street level, so no node is in the ditch, on a roof or in the pipe.
const node = ( id, x, z, o = {} ) => ( { id, x, z, ...o } );
export const VILLAGE_NAV = {
	nodes: [
		node( 'door', 3.68, 0.6 ), node( 'gateIn', 3.68, 2.25 ), node( 'gateOut', 2.3, 2.25 ),
		node( 'walkTail', 2.2, - 1.0 ), node( 'carTail', 0.45, - 0.9, { hide: true } ), node( 'walkCar', 2.2, - 4.0 ), node( 'walkNorth', 2.2, - 10.5 ), node( 'walkSouth', 2.2, 8.0, { exit: true } ),
		node( 'roadNorth', - 1.0, - 10.5, { exit: true } ), node( 'roadCar', - 1.0, - 4.0, { hide: true } ), node( 'roadGate', - 1.0, 2.25 ), node( 'roadSouth', - 1.0, 8.5 ), node( 'roadHome', - 1.0, 11.6, { exit: true } ),
		node( 'vergeSlab', - 3.3, - 1.0, { exit: true } ), node( 'vergeCulvert', - 3.3, 6.5, { hide: true } ), node( 'vergePipe', - 3.3, 9.6, { exit: true } ),
		node( 'gardenTurn', 3.65, - 2.0 ), node( 'gardenHedge', 4.6, - 2.2, { hide: true } ), node( 'gardenNorth', 5.6, - 4.6 ), node( 'gardenBin', 4.3, - 6.05, { exit: true } ), node( 'gardenLadder', 7.6, - 5.4, { exit: true } ),
		node( 'gardenSouth', 3.7, 5.9 ), node( 'gardenPit', 4.9, 9.4, { hide: true } ),
	],
	links: [
		[ 'door', 'gateIn' ], [ 'gateIn', 'gateOut' ], [ 'gateOut', 'walkTail' ], [ 'walkTail', 'walkCar' ], [ 'walkTail', 'carTail' ], [ 'carTail', 'roadGate' ], [ 'walkCar', 'walkNorth' ], [ 'gateOut', 'walkSouth' ],
		[ 'gateOut', 'roadGate' ], [ 'walkNorth', 'roadNorth' ], [ 'walkSouth', 'roadSouth' ],
		[ 'roadNorth', 'roadCar' ], [ 'roadCar', 'roadGate' ], [ 'roadGate', 'roadSouth' ], [ 'roadSouth', 'roadHome' ],
		[ 'roadGate', 'vergeSlab' ], [ 'roadSouth', 'vergeCulvert' ], [ 'vergeCulvert', 'vergePipe' ], [ 'roadHome', 'vergePipe' ], [ 'roadCar', 'vergeSlab' ],
		[ 'door', 'gardenTurn' ], [ 'gardenTurn', 'gardenHedge' ], [ 'gardenHedge', 'gardenNorth' ], [ 'gardenNorth', 'gardenBin' ], [ 'gardenNorth', 'gardenLadder' ],
		[ 'gateIn', 'gardenSouth' ], [ 'gardenSouth', 'gardenPit' ],
	],
};

// The mayor's round: one fixed loop of about 45 s in front of his house,
// the same stops, the same waits and the same looks every time, so a child
// learns it in one or two rounds. yaw 0 faces north (-Z), PI / 2 west, PI
// south, - PI / 2 east.
//   door       5 s, toward his car (north-west), his back to the south end
//   walkCar    4 s, on the pavement, looking at his car
//   roadNorth  3 s, at the north end, a long look down the whole street: the risky moment
//   roadCar    3 s, on the road, the car from the other side
//   gateOut    3 s, at his gate, down the south end of the street
const stop = ( id, wait, face ) => { const n = VILLAGE_NAV.nodes.find( ( q ) => q.id === id ); return { x: n.x, z: n.z, wait, face }; };
export const MAYOR = {
	spawn: { x: 3.68, z: 0.6, yaw: Math.PI / 4 },
	route: [
		stop( 'door', 5, Math.PI / 4 ), stop( 'walkCar', 4, Math.PI / 2 ), stop( 'roadNorth', 3, Math.PI ),
		stop( 'roadCar', 3, - Math.PI / 2 ), stop( 'gateOut', 3, Math.PI ),
	],
	// A calm stroll, about 1.45 m/s: near the pace his Walk clip is made for (villager.js).
	params: { walkStick: 0.3 },
};

// The cop's round: a long loop of the whole street, the other way round
// from the mayor's, about 70 s. He keeps to the west verge going south and
// to the east pavement going north, so the two rounds cross near the car.
//   vergeSlab     3 s, by the drive's slab, looking at the car (east)
//   vergeCulvert  3 s, over the culvert, down the south end
//   roadSouth     2 s, on the road, back up the street (north)
//   walkSouth     3 s, on the pavement, toward the gardens (east)
//   walkNorth     3 s, at the north end of the pavement, down the street (south)
//   roadNorth     2 s, at the north end of the road, toward the neighbour (west)
// He looks north at roadSouth, so his back is to the child's home.
export const COP = {
	spawn: { x: - 3.3, z: - 1.0, yaw: - Math.PI / 2 },
	route: [
		stop( 'vergeSlab', 3, - Math.PI / 2 ), stop( 'vergeCulvert', 3, Math.PI ), stop( 'roadSouth', 2, 0 ),
		stop( 'walkSouth', 3, - Math.PI / 2 ), stop( 'walkNorth', 3, Math.PI ), stop( 'roadNorth', 2, Math.PI / 2 ),
	],
	params: { walkStick: 0.3 },
};
