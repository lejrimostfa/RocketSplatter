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
//   vaultTop   the highest rise a vault takes over it, when above the vault's 1.25 m (a car: 1.5)
//   walkable   its top can be stood on
//   color      blockout colour
//   look       how blocks.js dresses it: 'plain', 'glass', 'car'. 'rack': an open shelf, drawn by dress.js alone
//   bare       blocks.js draws no box for it: levels/dress.js draws the thing (a ladder's rails and rungs, a wheel)
//   goods      it carries packs on its long faces (levels/products.js)
//   paint      false: no paint layer (a roof nobody looks at closely)
//   cover      false: the bots take no cover behind it (a roof)
//   ladder     a body climbs it (sim/moveLadder.js); it never blocks
//   round      edge radius, m (geo/roundedAtlasBox.js)
//   texel      metres per texel of its paint layer, cap its largest side in texels
//   offNav     the bots' nav never stands on its top (ai/waypoints.js): a roof is walked on by a body that climbed
//              there, and a march that starts from no height must not begin up there, over the whole shop
//   seeThrough an eye sees through it (sim/world.js): a cast with no radius passes. A pane of glass, a vent
//   grille     a vent in a duct's floor: bars a ball passes between (its collider's flightCast, grilleParts())
// Colliders get kind 'block' and keep the kit kind as `block`.
// Event bus: none.

import { createPartsCast } from './rack.js';

export const BLOCKS = {
	wall: { h: 4.2, surface: 'concrete', color: '#d8d4ca', look: 'plain', round: 0.02, texel: 0.03, cap: 1024 },
	glassFront: { h: 4.2, surface: 'glass', color: '#9fb8c4', look: 'glass', round: 0.01, texel: 0.02, cap: 1024 },
	// A wall with openings (wallAlong): the piece over a door or a window, the low piece under a window, to vault.
	lintel: { h: 1.4, surface: 'concrete', color: '#d8d4ca', look: 'plain', round: 0.02, texel: 0.03, cap: 128 },
	sill: { h: 1.0, surface: 'concrete', color: '#cfc8b8', look: 'plain', round: 0.02, texel: 0.015, cap: 128, vaultable: true, walkable: true },
	partition: { h: 2.0, surface: 'plastic', color: '#8fa3ad', look: 'plain', round: 0.01, texel: 0.03, cap: 128 },
	// An air duct under the roof (duct()): a floor to crawl on, two sides, a top. 0.55 m free inside: prone only.
	ductFloor: { h: 0.1, surface: 'plastic', color: '#aeb4b8', look: 'plain', round: 0.01, texel: 0.05, cap: 64, paint: false, cover: false, walkable: true },
	ductSide: { h: 0.55, surface: 'plastic', color: '#a3a9ad', look: 'plain', round: 0.01, texel: 0.05, cap: 64, paint: false, cover: false },
	ductTop: { h: 0.06, surface: 'plastic', color: '#aeb4b8', look: 'plain', round: 0.01, texel: 0.05, cap: 64, paint: false, cover: false, walkable: true },
	ladder: { h: 3.1, surface: 'plastic', color: '#c9b458', look: 'plain', round: 0.01, texel: 0.05, cap: 64, paint: false, cover: false, ladder: true, bare: true },
	// Outdoors. A car stands 0.5 m off the ground on its wheels: a prone body passes under it, between them.
	fence: { h: 2.6, surface: 'concrete', color: '#9a978f', look: 'plain', round: 0.02, texel: 0.08, cap: 512 },
	// Its roof is 1.45 m up, over a walker's vault (1.25): vaultTop lets a body vault it all the same, across or along.
	car: { h: 0.95, surface: 'plastic', color: '#2c4a7a', look: 'car', round: 0.12, texel: 0.025, cap: 256, walkable: true, vaultable: true, vaultTop: 1.5 },
	wheel: { h: 0.62, surface: 'plastic', color: '#151515', look: 'plain', round: 0.08, texel: 0.02, cap: 64, paint: false, bare: true },
	truck: { h: 2.6, surface: 'plastic', color: '#d9d6cc', look: 'plain', round: 0.06, texel: 0.03, cap: 512, walkable: true },
	container: { h: 2.6, surface: 'plastic', color: '#a3432e', look: 'plain', round: 0.04, texel: 0.03, cap: 512 },
	pillar: { h: 4.2, surface: 'concrete', color: '#bdb8ad', look: 'plain', round: 0.03, texel: 0.015, cap: 256 },
	// 2.2 m: taller than a standing eye (1.65 m), so nobody sees over a run or its top.
	// An open rack: no box is drawn (dress.js draws its base, boards, top and posts) and it takes no paint. Bodies and
	// eyes meet its box; a ball meets its parts and its packs, and passes between them (levels/rack.js).
	shelf: { h: 2.2, surface: 'plastic', color: '#c4c8cc', look: 'rack', round: 0.02, texel: 0.012, cap: 1024, goods: true, bare: true, paint: false },
	// The part of a shelf over a crawl bay: a layer a prone body passes under (sim/moveShape.js overlapsBand).
	shelfTop: { h: 1.66, surface: 'plastic', color: '#c4c8cc', look: 'rack', round: 0.02, texel: 0.012, cap: 512, goods: true, walkable: true, bare: true, paint: false },
	// The roof can be walked on, by a body that came up the ladder from the yard (levels/supermarket/site.js ROOF_WAY).
	roof: { h: 0.2, surface: 'concrete', color: '#b9b6ae', look: 'plain', round: 0.02, texel: 0.05, cap: 512, paint: false, cover: false, walkable: true, offNav: true },
	// A pane of a skylight: it holds a body that walks onto it, breaks under a ball or a body that lands on it
	// (levels/skylights.js, which draws it).
	skylight: { h: 0.03, surface: 'glass', color: '#bfd6e0', look: 'glass', round: 0.002, texel: 0.05, cap: 64, paint: false, cover: false, walkable: true, offNav: true, seeThrough: true, bare: true },
	// A steel plate on the roof: the step over the coping at the ladder's head, the open lid of the hatch.
	plate: { h: 0.04, surface: 'plastic', color: '#7d8287', look: 'plain', round: 0.008, texel: 0.05, cap: 64, paint: false, cover: false, walkable: true, offNav: true },
	// A vent in a duct's floor: a frame and flat bars along the duct (dress.js draws them). A body lies on it;
	// a ball and an eye go through it, down into the shop.
	ductVent: { h: 0.1, surface: 'plastic', color: '#6d7377', look: 'plain', round: 0.005, texel: 0.05, cap: 64, paint: false, cover: false, walkable: true, seeThrough: true, grille: true, bare: true },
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
	const c = {
		id: o.id, kind: 'block', block: o.kind, type: 'box',
		center: { x: o.x, y: y + lift + h / 2, z: o.z }, half: { x: o.w / 2, y: h / 2, z: o.d / 2 }, yaw: o.yaw ?? 0,
		size: [ o.w, h, o.d ], surface: k.surface, vaultable: !! k.vaultable, walkable: !! k.walkable, lift,
		...( k.vaultTop ? { vaultTop: k.vaultTop } : {} ), ...( k.cover === false ? { cover: false } : {} ), ...( k.ladder ? { ladder: true } : {} ), ...( o.bay ? { bay: o.bay } : {} ), ...( o.color ? { color: o.color } : {} ),
		...( k.offNav ? { offNav: true } : {} ), ...( k.seeThrough ? { seeThrough: true } : {} ),
	};
	if ( k.grille ) c.flightCast = createPartsCast( c, grilleParts( c ) );
	return c;

}

/**
 * A vent's grille: a frame round it, and flat bars along its length (x) every `pitch` across it, `bar` wide and
 * `depth` deep at its top. A prone body's muzzle rests a few cm over the grille, anywhere across it: with bars
 * 10 cm apart and as deep as the floor, one ball in four broke on a bar, and every ball of a body whose muzzle
 * stood over one. At 20 cm and 3 cm deep, about one in seven, one in five for a ball that crosses them slanting.
 * 1.2 m long: a prone muzzle sits 70 cm ahead of the eye and a ball leaves it about 17 degrees down, so a body
 * that lies with its muzzle over a short vent sends the ball into the far end of the frame.
 */
export const VENT = { length: 1.2, frame: 0.04, bar: 0.012, pitch: 0.2, depth: 0.03 };

/**
 * The solid parts of vent collider c, as boxes [ x0, y0, z0, x1, y1, z1 ] in its frame: x along the duct, z across,
 * y up from its underside. A bar runs through the middle; the others every VENT.pitch, clear of the frame.
 */
export function grilleParts( c ) {

	const hx = c.half.x, hz = c.half.z, h = 2 * c.half.y, F = VENT.frame, b = VENT.bar / 2, parts = [];
	parts.push( [ - hx, 0, - hz, - hx + F, h, hz ], [ hx - F, 0, - hz, hx, h, hz ], [ - hx + F, 0, - hz, hx - F, h, - hz + F ], [ - hx + F, 0, hz - F, hx - F, h, hz ] );
	const n = Math.floor( ( hz - F - 0.03 ) / VENT.pitch + 1e-9 );
	for ( let k = - n; k <= n; k ++ ) parts.push( [ - hx + F, h - VENT.depth, k * VENT.pitch - b, hx - F, h, k * VENT.pitch + b ] );
	return parts;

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

/** A door or a window is this high: the lintel hangs from there to the top of the wall. */
export const OPENING = { top: 2.1 };
/** A duct: the top of its floor, the room inside, its width, and the top of the hole it needs in a wall. */
export const DUCT = { floor: 2.2, room: 0.55, width: 1.1, hole: 2.86 };
// Two faces of the duct in one plane flicker as the depth test picks one or the other. So the sides stop TUCK
// under the top's upper face, the top overhangs the sides by TUCK, and a landing's rail stands TUCK out of its floor.
const TUCK = 0.004;

/** A shaft from a duct up to the roof (duct() shafts): its room along the duct, and its walls. */
export const SHAFT = { length: 1.2, wall: 0.06 };

/**
 * An air duct along X at z, from x0 to x1: floor pieces with a hole at each
 * grille (a body crawling over one falls through), two sides and a top.
 * grilles: the x of each hole's middle.
 * ledge: metres of floor left along one side of each hole, the +Z side, or the -Z side when negative.
 * 0: the hole takes the whole width, and nobody crawls past it. With a ledge a body that hugs that side
 * passes; one in the middle, or along the other side, still falls.
 * vents: the x of each vent's middle, a grille in the floor (kind ductVent) that holds a body and lets a ball
 * and an eye through, down into the shop.
 * shafts: the x of each shaft's middle. A shaft rises from the duct to the underside of the roof at `roof`,
 * SHAFT.length along the duct and as wide as it, with room to stand: its floor is a vent, the duct's top stops
 * round it, and a ladder against its -Z wall runs from its floor to 0.9 m above the roof's top.
 * The roof over it needs a hole as big as its room (levels/supermarket/site.js).
 */
export function duct( id, z, x0, x1, grilles = [], gap = 0.9, ledge = 0, { vents = [], shafts = [], roof = BLOCKS.wall.h } = {} ) {

	const out = [], hw = DUCT.width / 2, under = DUCT.floor - 0.1, S = SHAFT.length / 2 + SHAFT.wall;
	// What cuts the floor, west to east: a hole at each grille, a vent at each vent and under each shaft.
	const cuts = [ ...grilles.map( ( x ) => ( { x, w: gap, hole: true } ) ), ...vents.map( ( x ) => ( { x, w: VENT.length } ) ), ...shafts.map( ( x ) => ( { x, w: 2 * S } ) ) ].sort( ( a, b ) => a.x - b.x );
	let start = x0, f = 0, g = 0, v = 0;
	for ( const c of cuts ) {

		out.push( { id: `${ id }f${ f ++ }`, kind: 'ductFloor', x: ( start + c.x - c.w / 2 ) / 2, z, w: c.x - c.w / 2 - start, d: DUCT.width, at: under } );
		if ( c.hole && ledge ) out.push( { id: `${ id }l${ g }`, kind: 'ductFloor', x: c.x, z: z + Math.sign( ledge ) * hw - ledge / 2, w: gap, d: Math.abs( ledge ), at: under } );
		if ( c.hole ) g ++;
		else out.push( { id: `${ id }v${ v ++ }`, kind: 'ductVent', x: c.x, z, w: c.w, d: DUCT.width, at: under } );
		start = c.x + c.w / 2;

	}

	out.push( { id: `${ id }f${ f }`, kind: 'ductFloor', x: ( start + x1 ) / 2, z, w: x1 - start, d: DUCT.width, at: under } );
	const sideTop = under + DUCT.room + 0.16 - TUCK;
	for ( const [ n, s ] of [ [ 'n', - 1 ], [ 's', 1 ] ] ) out.push( { id: `${ id }${ n }`, kind: 'ductSide', x: ( x0 + x1 ) / 2, z: z + s * ( hw + 0.03 ), w: x1 - x0, d: 0.06, at: under, h: sideTop - under } );
	// The top, in pieces between the shafts.
	const spans = [ x0 - TUCK ];
	for ( const x of [ ...shafts ].sort( ( a, b ) => a - b ) ) spans.push( x - S, x + S );
	spans.push( x1 + TUCK );
	for ( let i = 0; i < spans.length; i += 2 ) out.push( { id: shafts.length ? `${ id }top${ i / 2 }` : `${ id }top`, kind: 'ductTop', x: ( spans[ i ] + spans[ i + 1 ] ) / 2, z, w: spans[ i + 1 ] - spans[ i ], d: DUCT.width + 0.12 + 2 * TUCK, at: DUCT.floor + DUCT.room } );
	// Each shaft: its -Z and +Z walls go on up from the duct's sides; its ends stand where the top stops.
	shafts.forEach( ( x, k ) => {

		for ( const [ n, s ] of [ [ 'n', - 1 ], [ 's', 1 ] ] ) out.push( { id: `${ id }sh${ k }${ n }`, kind: 'ductSide', x, z: z + s * ( hw + 0.03 ), w: 2 * S, d: 0.06, at: sideTop, h: roof - sideTop } );
		for ( const [ n, s ] of [ [ 'w', - 1 ], [ 'e', 1 ] ] ) out.push( { id: `${ id }sh${ k }${ n }`, kind: 'ductSide', x: x + s * ( S - SHAFT.wall / 2 ), z, w: SHAFT.wall, d: DUCT.width, at: DUCT.floor + DUCT.room, h: roof - DUCT.floor - DUCT.room } );
		out.push( { id: `${ id }sh${ k }ladder`, kind: 'ladder', x, z: z - hw + 0.035, w: 0.5, d: 0.06, at: DUCT.floor, h: roof + BLOCKS.roof.h + 0.9 - DUCT.floor } );

	} );
	return out;

}

/**
 * A landing at a duct's end: an open floor at the duct's height, and a ladder up to it on its +Z or -Z edge
 * (side 1 or -1). rail: [ x, z from, z to ], a guard on the edge beside the duct's mouth, so nobody crawls off it.
 */
export function landing( id, x0, x1, z0, z1, ladderX, side = 1, rail = null ) {

	const edge = side > 0 ? z1 : z0, far = side > 0 ? z0 : z1;
	return [
		// A guard along the edge opposite the ladder: a body that lies down while still moving slides a little.
		{ id: `${ id }back`, kind: 'ductSide', x: ( x0 + x1 ) / 2, z: far - side * 0.03, w: x1 - x0, d: 0.06, at: DUCT.floor - 0.1, h: DUCT.room + 0.16 },
		...( rail ? [ { id: `${ id }rail`, kind: 'ductSide', x: rail[ 0 ], z: ( rail[ 1 ] + rail[ 2 ] ) / 2, w: 0.06 + 2 * TUCK, d: rail[ 2 ] - rail[ 1 ] + 2 * TUCK, at: DUCT.floor - 0.1 - TUCK, h: DUCT.room + 0.16 + TUCK } ] : [] ),
		{ id: `${ id }floor`, kind: 'ductFloor', x: ( x0 + x1 ) / 2, z: ( z0 + z1 ) / 2, w: x1 - x0, d: z1 - z0, at: DUCT.floor - 0.1 },
		{ id: `${ id }ladder`, kind: 'ladder', x: ladderX, z: edge + side * 0.035, w: 0.5, d: 0.06, h: DUCT.floor + 0.9 },
	];

}

/**
 * A wall along Z (axis 'z', at x = `at`) or along X (axis 'x', at z = `at`),
 * from `from` to `to`, `t` thick, with openings: [ { at, width, kind, top? } ],
 * kind 'door' (walk through), 'window' (a sill 1 m high to vault over) or
 * 'vent' (shut up to door height, a hole for a duct above). top: the
 * opening's top, when higher than a door's.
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
		// The lintel, from the opening's top (higher where a duct goes through) to the top of the wall.
		const top = o.top ?? OPENING.top;
		out.push( piece( `${ id }${ i }top`, 'lintel', a, b, { at: top, h: BLOCKS.wall.h - top } ) );
		if ( o.kind === 'window' ) out.push( piece( `${ id }${ i }sill`, 'sill', a, b ) );
		// A vent: the wall stays up to door height, a duct goes through over it.
		if ( o.kind === 'vent' ) out.push( piece( `${ id }${ i }low`, 'lintel', a, b, { h: OPENING.top } ) );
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
