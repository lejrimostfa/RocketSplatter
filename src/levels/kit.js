// The block kit of the living levels: each kind of block as data, and a
// block of a level layout to its collider (sim/contracts.js). No three.js:
// the simulation, the bots and the tests read the same blocks as
// levels/blocks.js, which draws them.
//
// A layout entry: { id, kind, x, z, w, d, h?, yaw?, at?, bay?, color? }
//   w across X and d along Z before the yaw, h the height (else the kind's),
//   at the height of its underside above the floor (a roof, the top of a
//   crawl bay), bay what a crawl bay holds ({ full }).
// A kind:
//   h          default height, m
//   surface    core/surfaces.js key: how a ball breaks, a step sounds
//   vaultable  low enough to vault (under the vault's 1.25 m)
//   walkable   its top can be stood on
//   color      blockout colour
//   look       how blocks.js dresses it: 'plain', 'shelf' (rows of products), 'glass'
//   goods      it carries packs on its long faces (levels/products.js)
//   paint      false: no paint layer (a roof nobody looks at closely)
//   cover      false: the bots take no cover behind it (a roof)
//   round      edge radius, m (geo/roundedAtlasBox.js)
//   texel      metres per texel of its paint layer, cap its largest side in texels
// Colliders get kind 'block' and keep the kit kind as `block`.
// Event bus: none.

export const BLOCKS = {
	wall: { h: 3.5, surface: 'concrete', color: '#d8d4ca', look: 'plain', round: 0.02, texel: 0.03, cap: 1024 },
	glassFront: { h: 3.5, surface: 'glass', color: '#9fb8c4', look: 'glass', round: 0.01, texel: 0.02, cap: 1024 },
	// A wall with openings (wallAlong): the piece over a door or a window, the low piece under a window, to vault.
	lintel: { h: 1.4, surface: 'concrete', color: '#d8d4ca', look: 'plain', round: 0.02, texel: 0.03, cap: 128 },
	sill: { h: 1.0, surface: 'concrete', color: '#cfc8b8', look: 'plain', round: 0.02, texel: 0.015, cap: 128, vaultable: true, walkable: true },
	partition: { h: 2.0, surface: 'plastic', color: '#8fa3ad', look: 'plain', round: 0.01, texel: 0.03, cap: 128 },
	// Outdoors. A car stands 0.5 m off the ground on its wheels: a prone body passes under it, between them.
	fence: { h: 2.6, surface: 'concrete', color: '#9a978f', look: 'plain', round: 0.02, texel: 0.08, cap: 512 },
	car: { h: 0.95, surface: 'plastic', color: '#2c4a7a', look: 'plain', round: 0.12, texel: 0.025, cap: 256, walkable: true },
	wheel: { h: 0.62, surface: 'plastic', color: '#151515', look: 'plain', round: 0.08, texel: 0.02, cap: 64, paint: false },
	truck: { h: 2.6, surface: 'plastic', color: '#d9d6cc', look: 'plain', round: 0.06, texel: 0.03, cap: 512, walkable: true },
	container: { h: 2.6, surface: 'plastic', color: '#a3432e', look: 'plain', round: 0.04, texel: 0.03, cap: 512 },
	pillar: { h: 3.5, surface: 'concrete', color: '#bdb8ad', look: 'plain', round: 0.03, texel: 0.015, cap: 256 },
	// 2.2 m: taller than a standing eye (1.65 m), so nobody sees over a run or its top.
	shelf: { h: 2.2, surface: 'plastic', color: '#c4c8cc', look: 'shelf', round: 0.02, texel: 0.012, cap: 1024, goods: true },
	// The part of a shelf over a crawl bay: a layer a prone body passes under (sim/moveShape.js overlapsBand).
	shelfTop: { h: 1.66, surface: 'plastic', color: '#c4c8cc', look: 'shelf', round: 0.02, texel: 0.012, cap: 512, goods: true, walkable: true },
	roof: { h: 0.2, surface: 'concrete', color: '#b9b6ae', look: 'plain', round: 0.02, texel: 0.05, cap: 512, paint: false, cover: false },
	till: { h: 0.9, surface: 'plastic', color: '#3d4a5c', look: 'plain', round: 0.03, texel: 0.01, cap: 256, vaultable: true, walkable: true },
	freezer: { h: 0.9, surface: 'glass', color: '#e8ecef', look: 'glass', round: 0.04, texel: 0.008, cap: 1024, vaultable: true, walkable: true },
	pallet: { h: 1.2, surface: 'plywood', color: '#b08a5a', look: 'plain', round: 0.02, texel: 0.01, cap: 256, vaultable: true, walkable: true },
	deli: { h: 1.15, surface: 'glass', color: '#d9dde0', look: 'glass', round: 0.03, texel: 0.012, cap: 1024, vaultable: true },
};

/** The collider of one layout entry, standing on the ground at `y`. */
export function blockCollider( o, y = 0 ) {

	const k = BLOCKS[ o.kind ];
	if ( ! k ) throw new Error( `kit: unknown block kind ${ o.kind } (${ o.id })` );
	const h = o.h ?? k.h, lift = o.at ?? 0;
	return {
		id: o.id, kind: 'block', block: o.kind, type: 'box',
		center: { x: o.x, y: y + lift + h / 2, z: o.z }, half: { x: o.w / 2, y: h / 2, z: o.d / 2 }, yaw: o.yaw ?? 0,
		size: [ o.w, h, o.d ], surface: k.surface, vaultable: !! k.vaultable, walkable: !! k.walkable, lift,
		...( k.cover === false ? { cover: false } : {} ), ...( o.bay ? { bay: o.bay } : {} ), ...( o.color ? { color: o.color } : {} ),
	};

}

/** Height of a crawl bay: the kick plate and the first shelf of a run are left out (levels/products.js rows). */
export const BAY = { height: 0.54, width: 1.2 };

/**
 * A run of shelves along Z with a crawl bay through it: two shelves and,
 * between them, a top that leaves BAY.height free under it. A prone body
 * crosses the run there. o: the whole run ({ id, x, z, w, d }); bayZ: the
 * bay's middle along the run, from the run's middle; full: goods stand in it.
 */
export function shelfRun( o, bayZ, full ) {

	const z0 = o.z - o.d / 2, z1 = o.z + o.d / 2, b0 = o.z + bayZ - BAY.width / 2, b1 = b0 + BAY.width;
	return [
		{ ...o, id: `${ o.id }a`, kind: 'shelf', z: ( z0 + b0 ) / 2, d: b0 - z0 },
		{ ...o, id: `${ o.id }t`, kind: 'shelfTop', z: ( b0 + b1 ) / 2, d: BAY.width, at: BAY.height, h: BLOCKS.shelf.h - BAY.height, bay: { full } },
		{ ...o, id: `${ o.id }b`, kind: 'shelf', z: ( b1 + z1 ) / 2, d: z1 - b1 },
	];

}

/** A door or a window is this high: the lintel hangs from there to the ceiling. */
export const OPENING = { top: 2.1 };

/**
 * A wall along Z (axis 'z', at x = `at`) or along X (axis 'x', at z = `at`),
 * from `from` to `to`, `t` thick, with openings: [ { at, width, kind } ],
 * kind 'door' (walk through) or 'window' (a sill 1 m high to vault over).
 * Returns the wall pieces between the openings, a lintel over each, a sill
 * under each window. Pieces shorter than 0.2 m are left out.
 */
export function wallAlong( id, axis, at, from, to, openings = [], t = 0.3, kind = 'wall' ) {

	const piece = ( pid, kind, a, b, extra = {} ) => ( axis === 'z'
		? { id: pid, kind, x: at, z: ( a + b ) / 2, w: t, d: b - a, ...extra }
		: { id: pid, kind, x: ( a + b ) / 2, z: at, w: b - a, d: t, ...extra } );
	const out = [];
	let start = from;
	[ ...openings ].sort( ( p, q ) => p.at - q.at ).forEach( ( o, i ) => {

		const a = o.at - o.width / 2, b = o.at + o.width / 2;
		if ( a - start >= 0.2 ) out.push( piece( `${ id }${ i }`, kind, start, a ) );
		out.push( piece( `${ id }${ i }top`, 'lintel', a, b, { at: OPENING.top } ) );
		if ( o.kind === 'window' ) out.push( piece( `${ id }${ i }sill`, 'sill', a, b ) );
		start = b;

	} );
	if ( to - start >= 0.2 ) out.push( piece( `${ id }${ openings.length }`, kind, start, to ) );
	return out;

}

/** Where a car's underside is, and the colours they come in. */
export const CAR = { clear: 0.5, w: 1.8, d: 4.2, colors: [ '#2c4a7a', '#8c2f2a', '#d8d8d4', '#2d2f33', '#5d7a4a', '#b9a23a', '#6a6f78' ] };

/** A parked car, nose along Z: its body off the ground and four wheels under it. n picks its colour. */
export function car( id, x, z, n = 0 ) {

	const wx = CAR.w / 2 - 0.14, wz = CAR.d / 2 - 0.75;
	return [
		{ id, kind: 'car', x, z, w: CAR.w, d: CAR.d, at: CAR.clear, color: CAR.colors[ n % CAR.colors.length ] },
		...[ [ - 1, - 1 ], [ 1, - 1 ], [ - 1, 1 ], [ 1, 1 ] ].map( ( [ sx, sz ], k ) => ( { id: `${ id }w${ k }`, kind: 'wheel', x: x + sx * wx, z: z + sz * wz, w: 0.24, d: 0.62 } ) ),
	];

}

/** Rows of blocks: `n` copies of `o`, the i-th moved by ( dx * i, dz * i ), ids suffixed by i. */
export const row = ( o, n, dx, dz ) => Array.from( { length: n }, ( _, i ) => ( { ...o, id: `${ o.id }${ i }`, x: o.x + dx * i, z: o.z + dz * i } ) );

/** Four walls round a rectangle, inside it, `t` thick. `skip`: sides left out ('n', 's', 'e', 'w'). */
export function wallsRound( id, { halfX, halfZ, t = 0.3, kind = 'wall', skip = [] } ) {

	const out = [];
	if ( ! skip.includes( 'n' ) ) out.push( { id: `${ id }N`, kind, x: 0, z: - halfZ + t / 2, w: 2 * halfX, d: t } );
	if ( ! skip.includes( 's' ) ) out.push( { id: `${ id }S`, kind, x: 0, z: halfZ - t / 2, w: 2 * halfX, d: t } );
	if ( ! skip.includes( 'w' ) ) out.push( { id: `${ id }W`, kind, x: - halfX + t / 2, z: 0, w: t, d: 2 * halfZ - 2 * t } );
	if ( ! skip.includes( 'e' ) ) out.push( { id: `${ id }E`, kind, x: halfX - t / 2, z: 0, w: t, d: 2 * halfZ - 2 * t } );
	return out;

}
