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
//   lower    the ditch. The drive crosses it on a slab: a crouched body
//            passes under. Further south a culvert covers it for 4 m:
//            only a prone body passes.
// Event bus: none.

const smooth = ( a, b, x ) => { const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) ); return t * t * ( 3 - 2 * t ); };

export const ROAD = { x: - 1, half: 2.5 }; // centre line and half width, metres
export const PAVEMENT = { from: 1.5, to: 2.9, rise: 0.12 }; // east of the road
export const DITCH = { x: - 4.7, floor: 0.55, bank: 0.3, depth: 1.4 }; // half width of the floor, width of a bank

/** 1 in the ditch's floor, 0 outside its banks. */
export const ditchAmount = ( x ) => smooth( DITCH.floor + DITCH.bank, DITCH.floor, Math.abs( x - DITCH.x ) );
/** 1 on the road and the pavement, 0 on soil. */
export const pavedAmount = ( x ) => smooth( ROAD.x - ROAD.half - 0.08, ROAD.x - ROAD.half, x ) * smooth( PAVEMENT.to + 0.08, PAVEMENT.to, x );
/** Where no grass grows: paved ground and the ditch. */
export const bareAmount = ( x ) => Math.max( pavedAmount( x ), smooth( 0, 0.3, ditchAmount( x ) ) );

export function groundHeight( x, z ) {

	const road = ( x - ROAD.x ) / ROAD.half, paved = pavedAmount( x ), kerb = smooth( PAVEMENT.from - 0.03, PAVEMENT.from + 0.03, x );
	// The road is cambered. The pavement and the mayor's garden sit a kerb higher.
	const street = - 0.03 * Math.min( 1, road * road ) * paved * ( 1 - kerb ) + PAVEMENT.rise * kerb;
	// Lawns are never flat.
	const lawn = ( 1 - paved ) * ( 0.03 * Math.sin( x * 1.1 + 0.4 ) * Math.cos( z * 0.7 ) + 0.05 * smooth( - 5.6, - 7, x ) );
	return street + lawn - DITCH.depth * ditchAmount( x );

}

export function groundSurface( x ) {

	const d = ditchAmount( x );
	if ( d > 0.85 ) return 'mud';
	if ( d > 0.05 ) return 'wetGrass';
	return pavedAmount( x ) > 0.5 ? 'concrete' : 'grass';

}

const CAR_FLOOR = 0.2; // underside of the car's body above the road
// What stands on the street. x, z: centre. w across, h up, d along.
// `lift`: height of the underside above the ground level there (0: on it).
// `at`: the ground level it is built on, when that is not the ground under
// its centre (a slab over the ditch sits at street level).
const wall = ( id, x, z, d, o = {} ) => ( { id, kind: 'gardenWall', x, z, w: 0.25, h: 1.15, d, surface: 'concrete', walkable: true, vaultable: true, ...o } );
export const VILLAGE_LAYOUT = [
	// The mayor's side.
	wall( 'wallNorth', 3.05, - 5.75, 14.5 ),
	wall( 'wallSouth', 3.05, 6.0, 6.0 ), // the gate is the gap between the two
	{ id: 'house', kind: 'house', x: 6.4, z: 2.0, w: 4.6, h: 5.4, d: 7.0, surface: 'concrete' },
	{ id: 'garage', kind: 'garage', x: 6.6, z: - 9.0, w: 4.0, h: 2.3, d: 5.0, surface: 'concrete', walkable: true },
	{ id: 'bin', kind: 'bin', x: 4.2, z: - 7.2, w: 0.6, h: 1.0, d: 0.7, surface: 'plastic', walkable: true },
	// The mayor's car, by the kerb: the body on its wheels, and the cabin on the body.
	{ id: 'car', kind: 'car', x: 0.45, z: - 4.0, w: 1.75, h: 0.6, d: 4.2, at: CAR_FLOOR, surface: 'plastic', walkable: true },
	{ id: 'carCabin', kind: 'carCabin', x: 0.45, z: - 3.75, w: 1.5, h: 0.5, d: 2.0, at: CAR_FLOOR + 0.6, surface: 'plastic', walkable: true },
	// The ditch: the slab of the drive, and the culvert.
	{ id: 'slab', kind: 'slab', x: DITCH.x, z: - 1.0, w: 2.0, h: 0.16, d: 2.6, at: 0, lift: - 0.16, surface: 'concrete', walkable: true },
	{ id: 'culvert', kind: 'slab', x: DITCH.x, z: 6.5, w: 2.0, h: 0.75, d: 4.0, at: 0, lift: - 0.75, surface: 'concrete', walkable: true },
	// The neighbour's side.
	{ id: 'neighbour', kind: 'house', x: - 7.7, z: - 5.0, w: 2.4, h: 4.8, d: 8.0, surface: 'concrete' },
	{ id: 'shed', kind: 'shed', x: - 7.5, z: 8.2, w: 2.2, h: 2.0, d: 2.6, surface: 'plywood', walkable: true },
	{ id: 'crate', kind: 'crate', x: - 6.05, z: 8.2, w: 0.7, h: 0.9, d: 0.7, surface: 'plywood', walkable: true },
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
		return { id: o.id, kind: o.kind, type: 'box', center: { x: o.x, y: base - sink + h / 2, z: o.z }, half: { x: o.w / 2, y: h / 2, z: o.d / 2 }, yaw: 0, surface: o.surface, walkable: !! o.walkable, vaultable: !! o.vaultable, size: [ o.w, h, o.d ] };

	} );

}

export const VILLAGE_SPAWN = { x: ROAD.x, z: 12.2, yaw: 0 };
