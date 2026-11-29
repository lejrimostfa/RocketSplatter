// The outdoor field as data: ground height, ground surface, obstacles and
// spawns. No three.js here, so the simulation, the bots and the tests read
// the same field as the renderer.
// X runs across the field, Z along it. The player starts at +Z looking
// down -Z, the opponents at -Z.

// A second site shares this file's exports: the village street (village.js).
// useSite( 'village' ) is called once, before anything is built. Ground,
// grass, props and marks then read the street through the same functions.

import * as village from './village.js';

export const FIELD = { halfX: 9, halfZ: 14 };

let site = 'field';
/** Chooses what the exports below describe: 'field' (the default) or 'village'. */
export function useSite( name ) { site = name === 'village' ? 'village' : 'field'; Object.assign( SPAWNS, name === 'village' ? { home: [ village.VILLAGE_SPAWN ], away: [] } : FIELD_SPAWNS ); return site; }
export const siteName = () => site;

const smooth = ( a, b, x ) => { const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) ); return t * t * ( 3 - 2 * t ); };

// Centre line of the muddy lane, and how much of the lane a point is in.
export const laneCentre = ( z ) => - 1.0 + 1.1 * Math.sin( z * 0.22 );
// On the street: where no grass grows.
export const laneAmount = ( x, z ) => ( site === 'village' ? village.bareAmount( x, z ) : smooth( 2.0, 1.25, Math.abs( x - laneCentre( z ) ) ) );

export function groundHeight( x, z ) {

	if ( site === 'village' ) return village.groundHeight( x, z );
	return 0.16 * Math.sin( x * 0.31 + 1.3 ) * Math.cos( z * 0.23 ) + 0.05 * Math.sin( x * 0.9 + z * 0.7 ) - 0.09 * laneAmount( x, z );

}

export function groundSurface( x, z ) {

	if ( site === 'village' ) return village.groundSurface( x, z );
	const lane = laneAmount( x, z );
	if ( lane > 0.55 ) return 'mud';
	if ( lane > 0.12 ) return 'wetGrass';
	return 'grass';

}

const E = 0.05;
export function groundAt( x, z ) {

	const y = groundHeight( x, z );
	const dx = ( groundHeight( x + E, z ) - groundHeight( x - E, z ) ) / ( 2 * E );
	const dz = ( groundHeight( x, z + E ) - groundHeight( x, z - E ) ) / ( 2 * E );
	const l = Math.hypot( dx, 1, dz );
	return { y, normal: { x: - dx / l, y: 1 / l, z: - dz / l }, surface: groundSurface( x, z ) };

}

export const SLIT = { x: - 3.9, z: 1.8, gap: 0.12, w: 1.0, h: 1.9 };

// Obstacles. `kind` tells the renderer what to build; the rest is the
// Collider of sim/contracts.js. Heights are set on the ground below.
const LAYOUT = [
	// The acceptance run: down the lane, a slide behind bunkerA, then the low wall.
	{ id: 'bunkerA', kind: 'bunker', color: '#1d4f9e', x: laneCentre( 2.2 ) + 0.1, z: 2.2, radius: 0.55, height: 1.45 },
	{ id: 'bunkerB', kind: 'bunker', color: '#c9a21a', x: - 5.0, z: - 2.6, radius: 0.55, height: 1.45 },
	{ id: 'bunkerC', kind: 'bunker', color: '#a3231d', x: 3.6, z: - 6.4, radius: 0.55, height: 1.45 },
	{ id: 'lowWall', kind: 'wall', x: 3.3, z: - 0.6, w: 2.2, h: 0.9, d: 0.3, yaw: 0, vaultable: true },
	{ id: 'lowWallB', kind: 'wall', x: - 1.6, z: - 6.2, w: 2.0, h: 0.9, d: 0.3, yaw: 0.25, vaultable: true },
	// More low cover to vault, one hand on the top: two walls and two
	// crates, under the vault's 1.25 m. The tall panels and the bunkers are
	// not vaulted, as on a real field.
	{ id: 'lowWallC', kind: 'wall', x: 6.3, z: 4.0, w: 1.8, h: 1.05, d: 0.3, yaw: - 0.3, vaultable: true },
	{ id: 'lowWallD', kind: 'wall', x: 2.0, z: 9.6, w: 1.8, h: 0.95, d: 0.3, yaw: 0.1, vaultable: true },
	{ id: 'crateA', kind: 'wall', look: 'crate', x: - 6.2, z: 0.5, w: 1.0, h: 1.0, d: 0.9, yaw: 0.35, vaultable: true },
	{ id: 'crateB', kind: 'wall', look: 'crate', x: 0.8, z: - 10.0, w: 0.9, h: 1.1, d: 0.9, yaw: - 0.5, vaultable: true },
	{ id: 'barricade', kind: 'panel', x: 4.6, z: 7.0, w: 2.4, h: 1.5, d: 0.04, yaw: 0.3 },
	{ id: 'barricadeB', kind: 'panel', x: - 5.2, z: 6.2, w: 2.0, h: 1.5, d: 0.04, yaw: - 0.35 },
	{ id: 'barricadeC', kind: 'panel', x: - 3.6, z: - 9.6, w: 2.4, h: 1.5, d: 0.04, yaw: 0.15 },
	{ id: 'barricadeD', kind: 'panel', x: 5.4, z: - 10.4, w: 2.0, h: 1.5, d: 0.04, yaw: - 0.2 },
	// A firing slit: two tall panels 12 cm apart, left of the lane. A ball is
	// 17 mm wide and the bore sits beside the eye, so the shot through it is
	// made leaning, with the marker on the sight.
	{ id: 'slitL', kind: 'panel', x: SLIT.x - SLIT.gap / 2 - SLIT.w / 2, z: SLIT.z, w: SLIT.w, h: SLIT.h, d: 0.04, yaw: 0 },
	{ id: 'slitR', kind: 'panel', x: SLIT.x + SLIT.gap / 2 + SLIT.w / 2, z: SLIT.z, w: SLIT.w, h: SLIT.h, d: 0.04, yaw: 0 },
];

// The target range: no rivals, a few pieces of cover to practise on, and
// boards that fall when hit (range.js runs them). Three kinds:
//   places   seven spots at known distances from the spawn, all in clear
//            view of it. A few boards stand at a time. When one falls,
//            another rises at a free spot.
//   movers   `rail`: the board slides that far each side of its spot, at
//            `speed` m/s at the middle. It comes back after a fall.
//   stay     boards for the shots that need the body: one seen only
//            through the slit, one seen only by leaning past the right
//            edge of the barricade. They come back in place.
// `label` is what the score calls the board. `lift` is the height of its
// lower edge: the centre of every board is 1.3 m up.
export const TARGET = { w: 0.6, h: 0.6, d: 0.03, lift: 1.0, ring: 0.05 };
const board = ( id, label, x, z, o = {} ) => ( { id, kind: 'target', label, x, z, w: TARGET.w, h: TARGET.h, d: TARGET.d, yaw: 0, lift: TARGET.lift, ...o } );
const KEEP = [ 'bunkerA', 'lowWall', 'barricade', 'slitL', 'slitR' ];
const RANGE_LAYOUT = [
	...LAYOUT.filter( ( o ) => KEEP.includes( o.id ) ),
	board( 'target6', '6 m', 3.9, 7.9 ),
	board( 'target8', '8 m', - 0.5, 4.2 ),
	board( 'target10', '10 m', 4.5, 3.6 ),
	board( 'target12', '12 m', 2.0, 0.4 ),
	board( 'target16', '16 m', - 2.2, - 3.7 ),
	board( 'target20', '20 m', 1.8, - 7.6 ),
	board( 'target25', '25 m', 3.6, - 12.4 ),
	board( 'mover7', 'moving, 7 m', - 3.0, 5.6, { rail: 1.0, speed: 0.7 } ),
	board( 'mover17', 'moving, 17 m', 5.3, - 4.6, { rail: 1.3, speed: 1.1 } ),
	board( 'targetSlit', 'through the slit', SLIT.x, - 5.5, { stay: true } ),
	board( 'targetEdge', 'past the barricade', 6.2, - 2.0, { stay: true } ),
];

/** @param {'match'|'range'|'village'} [mode] */
export function buildColliders( mode = 'match' ) {

	if ( mode === 'village' ) return village.buildVillageColliders();
	const out = [];
	for ( const o of mode === 'range' ? RANGE_LAYOUT : LAYOUT ) {

		const y = groundHeight( o.x, o.z );
		// `home` is where the board stands. range.js moves `center` with the board, and parks it out of reach while the board is down.
		if ( o.kind === 'target' ) out.push( { id: o.id, kind: o.kind, label: o.label, type: 'box', center: { x: o.x, y: y + o.lift + o.h / 2, z: o.z }, half: { x: o.w / 2, y: o.h / 2, z: o.d / 2 }, yaw: o.yaw, surface: 'plastic', vaultable: false, size: [ o.w, o.h, o.d ], lift: o.lift, rail: o.rail ?? 0, speed: o.speed ?? 0, stay: !! o.stay, home: { x: o.x, y: y + o.lift + o.h / 2, z: o.z, ground: y } } );
		else if ( o.kind === 'bunker' ) out.push( { id: o.id, kind: o.kind, type: 'cyl', center: { x: o.x, y: y - 0.03, z: o.z }, radius: o.radius, height: o.height, surface: 'vinyl', soft: true, color: o.color } );
		else out.push( { id: o.id, kind: o.kind, type: 'box', center: { x: o.x, y: y + o.h / 2 - 0.02, z: o.z }, half: { x: o.w / 2, y: o.h / 2, z: o.d / 2 }, yaw: o.yaw, surface: 'plywood', vaultable: !! o.vaultable, look: o.look, size: [ o.w, o.h, o.d ] } );

	}

	// Safety netting: four tall thin walls around the field.
	const { halfX: X, halfZ: Z } = FIELD, H = 3.2;
	const net = ( id, x, z, hx, hz ) => out.push( { id, kind: 'net', type: 'box', center: { x, y: H / 2 - 0.3, z }, half: { x: hx, y: H / 2, z: hz }, yaw: 0, surface: 'net' } );
	net( 'netN', 0, - Z - 0.1, X + 0.2, 0.05 ); net( 'netS', 0, Z + 0.1, X + 0.2, 0.05 );
	net( 'netW', - X - 0.1, 0, 0.05, Z + 0.2 ); net( 'netE', X + 0.1, 0, 0.05, Z + 0.2 );
	return out;

}

const FIELD_SPAWNS = {
	home: [ { x: laneCentre( 12 ), z: 12.2, yaw: 0 } ],
	away: [ { x: - 4.0, z: - 12.0, yaw: Math.PI }, { x: 4.2, z: - 12.2, yaw: Math.PI } ],
};
export const SPAWNS = { ...FIELD_SPAWNS };

// Field position to the UV of the ground mark layer, and back.
export const fieldUV = ( x, z ) => [ ( x + FIELD.halfX ) / ( 2 * FIELD.halfX ), ( z + FIELD.halfZ ) / ( 2 * FIELD.halfZ ) ];
