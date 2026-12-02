// The outdoor field as data: ground height, ground surface, obstacles and
// spawns. No three.js here, so the simulation, the bots and the tests read
// the same field as the renderer.
// X runs across the field, Z along it. The player starts at +Z looking
// down -Z, the opponents at -Z.

// Other sites share this file's exports: the village street (village.js),
// the temple (temple.js) and any site a level registers (registerSite).
// useSite( name ) is called once, before anything is built. Ground, grass,
// props and marks then read the chosen site through the same functions.

import * as village from './village.js';
import * as temple from './temple.js';
import { propCollider } from './propColliders.js';
import { LEVEL_SITES } from '../levels/sites.js';

// The bounds of the place in use: the field's by default. A site may give
// its own (registerSite). Ground, grass and the paint layers read it.
const FIELD_BOUNDS = Object.freeze( { halfX: 9, halfZ: 14 } );
export const FIELD = { ...FIELD_BOUNDS };

const smooth = ( a, b, x ) => { const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) ); return t * t * ( 3 - 2 * t ); };

// Centre line of the muddy lane, and how much of the lane a point is in.
export const laneCentre = ( z ) => - 1.0 + 1.1 * Math.sin( z * 0.22 );
const fieldLane = ( x, z ) => smooth( 2.0, 1.25, Math.abs( x - laneCentre( z ) ) );
const fieldHeight = ( x, z ) => 0.16 * Math.sin( x * 0.31 + 1.3 ) * Math.cos( z * 0.23 ) + 0.05 * Math.sin( x * 0.9 + z * 0.7 ) - 0.09 * fieldLane( x, z );
function fieldSurface( x, z ) {

	const lane = fieldLane( x, z );
	if ( lane > 0.55 ) return 'mud';
	if ( lane > 0.12 ) return 'wetGrass';
	return 'grass';

}

// Every site, by name. A site is
//   groundHeight( x, z ), groundSurface( x, z )   the ground
//   groundAt?( x, z )      a full sample, when the slope of the heightfield is wrong for it (the temple's steps)
//   laneAmount( x, z )     where no grass grows (1) and where it does (0)
//   colliders()            its cover and walls
//   spawns                 { home: [ ... ], away: [ ... ] }
//   bounds?                { halfX, halfZ }, else the field's
//   nav?( world )          the bots' waypoint navigation (ai/waypoints.js), else none: straight lines
const SITES = {
	field: { groundHeight: fieldHeight, groundSurface: fieldSurface, laneAmount: fieldLane, colliders: () => fieldColliders( 'match' ), spawns: null },
	// On the street: where no grass grows.
	village: { groundHeight: village.groundHeight, groundSurface: village.groundSurface, laneAmount: village.bareAmount, colliders: village.buildVillageColliders, spawns: { home: [ village.VILLAGE_SPAWN ], away: [] } },
	// In the temple: stone everywhere. Its floor is flat between its steps: no slope across a step's edge.
	temple: { groundHeight: temple.groundHeight, groundSurface: temple.groundSurface, groundAt: temple.groundAt, laneAmount: () => 1, colliders: temple.buildTempleColliders, spawns: temple.TEMPLE_SPAWNS, nav: temple.createTempleNav },
	// The block levels (levels/sites.js).
	...LEVEL_SITES,
};

/** Adds a site that useSite( name ) can choose (levels/*). */
export function registerSite( name, def ) { SITES[ name ] = def; }

let site = 'field', S = SITES.field;
/** Chooses what the exports below describe: 'field' (the default) or a registered site. An unknown name gives the field. */
export function useSite( name ) {

	site = SITES[ name ] ? name : 'field';
	S = SITES[ site ];
	Object.assign( SPAWNS, S.spawns ?? FIELD_SPAWNS );
	Object.assign( FIELD, S.bounds ?? FIELD_BOUNDS );
	return site;

}

export const siteName = () => site;
/** The site's zones for the level's rules: { cell: { inside: [ spots ], exit } }, or {}. */
export const siteZones = () => S.zones ?? {};
/** The bots' waypoint navigation of the site (ai/waypoints.js), or null where they walk straight. Set it as world.nav. */
export const siteNav = ( world ) => S.nav?.( world ) ?? null;

export const laneAmount = ( x, z ) => S.laneAmount( x, z );
export const groundHeight = ( x, z ) => S.groundHeight( x, z );
export const groundSurface = ( x, z ) => S.groundSurface( x, z );

const E = 0.05;
export function groundAt( x, z ) {

	if ( S.groundAt ) return S.groundAt( x, z );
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

/**
 * The cover of a mode or a site, whatever site is in use: 'match' and
 * 'range' are the field's two layouts, any other name is that site's.
 * @param {string} [mode]
 */
export function buildColliders( mode = 'match' ) {

	if ( mode !== 'match' && mode !== 'range' && mode !== 'field' && SITES[ mode ] ) return SITES[ mode ].colliders();
	return fieldColliders( mode );

}

// The field's cover, on the field's own ground, and its safety netting.
function fieldColliders( mode ) {

	const out = [];
	for ( const o of mode === 'range' ? RANGE_LAYOUT : LAYOUT ) out.push( propCollider( o, fieldHeight( o.x, o.z ) ) );

	// Safety netting: four tall thin walls around the field.
	const { halfX: X, halfZ: Z } = FIELD_BOUNDS, H = 3.2;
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
