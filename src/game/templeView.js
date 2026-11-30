// The temple's picture: the infinitex baths, its U corridor and the gallery,
// built by the demo's own code (unmodified) and drawn in the game's scene,
// lit by the game's light. Lighter than the demo (temple.html):
//   - one world instead of two, the corridor's curve hides one room from
//     the other, so a room is hidden while the player cannot see it
//   - the matters without their micro relief octaves (preset.micro = 0)
//     and without their worn states (salt, damp, prints: cleaned())
//   - no light bake, no tank, whale, mobile, statues, paintings, beams,
//     dust, mist, reflections probe, stained glass shaders, doors, benches
//     by the glass, mineral showcase
//
// Paint: the floors share one layer seen from above (as the field's ground,
// marks.js stamps it by x and z). Walls, columns and the rest low enough to
// be hit get a layer each, on UVs packed for them (geo/packCharts.js).
// The architecture's colliders (game/temple.js, kind 'arch') all point to
// one paintable per room, which finds the part the ball really met.
//
// createTempleView( { scene, painter, colliders } ) -> { groundLayer, paintables, update( cameraPosition ) }
// Event bus: none. marks.js reads groundLayer and paintables.

import * as THREE from 'three/webgpu';
import { attribute, positionWorld, uv, vec2 } from 'three/tsl';
import { createMaterial } from 'infinitex';
import { buildBaths } from 'infinitex/demo/thermes/building.js';
import { createCorridor, GALLERY_AT } from 'infinitex/demo/temple/corridor.js';
import { buildGallery } from 'infinitex/demo/gallery/room.js';
import { PRESETS, cleaned } from 'infinitex/demo/thermes/matters.js';
import { Paintable } from '../paint/paintable.js';
import { applyPaint } from '../paint/applyPaint.js';
import { atlasSize } from '../geo/atlasBox.js';
import { packCharts } from '../geo/packCharts.js';
import { POOL_CURB } from './temple.js';
import { poolLedge, roomPaintable, splitFloor } from './templePieces.js';

// The demos' choice of matter for each part (demo/thermes.js, demo/gallery.js).
const USE = {
	baths: { floor: 'cream', dado: 'mosaic', wall: 'plaster', upper: 'plaster', dome: 'plaster', pool: 'verde', curb: 'marble', columns: 'basalt', bases: 'marble', capitals: 'gold', architrave: 'marble', cornice: 'marble', galleryFloor: 'marble', balustrade: 'marble', colonnettes: 'basalt', galleryBeam: 'marble', piers: 'basalt', pierTrim: 'marble', skirting: 'basalt', windowSill: 'marble', glazing: 'bronze', benches: 'marble', towels: 'terry', urns: 'bronze', plinths: 'marble', fountain: 'bronze' },
	gallery: { floor: 'creamSlabs', steps: 'marble', basin: 'basalt', walls: 'cream', pyramid: 'sandstone', hanger: 'basalt', ramp: 'sandstone', handrail: 'bronze', finials: 'gold', skirting: 'serpentine', cove: 'sandstone', pilasters: 'porphyry', capitals: 'gold', frames: 'marble', linings: 'basalt', beams: 'sandstone', columns: 'serpentine', drums: 'basalt', corridor: 'travertine', frieze: 'mosaic' },
};
// Out of reach of a ball worth painting: no layer.
const HIGH = new Set( [ 'upper', 'dome', 'capitals', 'architrave', 'cornice', 'galleryFloor', 'balustrade', 'colonnettes', 'galleryBeam', 'pyramid', 'hanger', 'finials', 'cove', 'frieze', 'beams', 'frames', 'linings', 'corridorImpost', 'corridorRibs' ] );
// Walked on: painted through the floor layer.
const FLOOR = new Set( [ 'floor', 'pool', 'steps', 'basin', 'corridorFloor', 'corridorRunner' ] );
const TEXEL = 0.05; // m, paint on walls: 3 cm cost 250 MB of layers, 5 cm about a third
const ZONE = { bathsUntil: 33, galleryFrom: 50 }; // m along the corridor: beyond, the curve hides that room

function matter( key ) {

	const p = PRESETS[ key ] ?? PRESETS.marble;
	if ( p.make ) return { material: p.make() };
	return createMaterial( { ...p.preset, micro: 0 } );

}

export function createTempleView( { scene, painter, colliders } ) {

	const root = new THREE.Group(), rooms = { baths: new THREE.Group(), corridor: new THREE.Group(), gallery: new THREE.Group() };
	root.name = 'temple';
	rooms.gallery.position.copy( GALLERY_AT );
	for ( const [ k, g ] of Object.entries( rooms ) ) { g.name = k; root.add( g ); }
	scene.add( root );

	const baths = buildBaths( { openVestibule: true } );
	const corridor = createCorridor( {} );
	const gallery = buildGallery( { openCorridor: true } );
	const use = { baths: cleaned( { ...USE.baths } ), corridor: cleaned( { ...corridor.use } ), gallery: cleaned( { ...USE.gallery } ) };
	const parts = { baths: baths.parts, corridor: corridor.parts, gallery: { ...gallery.parts } };

	// The pool as the game needs it (game/templeArch.js): a curb high enough to vault (0.46 m, drawn 0.3 in
	// infinitex), and a ledge under water to climb out by. Neither is in the demo.
	parts.baths.curb.scale( 1, POOL_CURB.top / POOL_CURB.drawn, 1 );
	parts.baths.ledge = poolLedge(); use.baths.ledge = 'verde';

	// The gallery's corridor stub is floor, walls and ceiling in one: its floor goes to the floor layer.
	const stub = splitFloor( parts.gallery.corridor );
	parts.gallery.corridor = stub.rest; parts.gallery.corridorFloor = stub.floor; use.gallery.corridorFloor = 'cream';

	// The floor layer: a flat sheet over every floor, seen from above.
	scene.updateMatrixWorld( true );
	const box = new THREE.Box3();
	for ( const [ room, list ] of Object.entries( parts ) ) for ( const [ name, g ] of Object.entries( list ) ) if ( FLOOR.has( name ) ) {

		g.computeBoundingBox();
		box.union( g.boundingBox.clone().translate( rooms[ room ].position ) );

	}
	box.expandByScalar( 0.5 );
	const x0 = box.min.x, z0 = box.min.z, W = box.max.x - x0, D = box.max.z - z0;
	const sheet = new THREE.BufferGeometry();
	sheet.setAttribute( 'position', new THREE.Float32BufferAttribute( [ x0, 0, z0, x0 + W, 0, z0, x0, 0, z0 + D, x0 + W, 0, z0 + D ], 3 ) );
	sheet.setAttribute( 'normal', new THREE.Float32BufferAttribute( [ 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0 ], 3 ) );
	sheet.setAttribute( 'uv', new THREE.Float32BufferAttribute( [ 0, 0, 1, 0, 0, 1, 1, 1 ], 2 ) );
	sheet.setIndex( [ 0, 2, 3, 0, 3, 1 ] );
	const fs = atlasSize( [ W, D ], 0.025, 2048 );
	const groundLayer = painter.createLayer( { name: 'templeFloor', geometry: sheet, width: fs.width, height: fs.height, texelM: fs.texelM, bandTexels: 2 } );
	const floorUV = vec2( positionWorld.x.sub( x0 ).div( W ), positionWorld.z.sub( z0 ).div( D ) );

	const shared = {}, members = { baths: [], corridor: [], gallery: [] };
	let texels = fs.width * fs.height;
	for ( const [ room, list ] of Object.entries( parts ) ) for ( const [ name, geometry ] of Object.entries( list ) ) {

		const key = use[ room ][ name ] ?? 'marble';
		if ( ! geometry.attributes.uv ) continue;
		geometry.computeTangents(); // the matters' relief needs them
		let material;
		if ( FLOOR.has( name ) ) {

			material = ( shared[ 'floor:' + room + ':' + key ] ??= ( () => { const ix = matter( key ); applyPaint( ix, groundLayer, { coords: uv(), profile: 'concrete', mud: true, uvNode: floorUV } ); return ix.material; } )() );

		} else if ( HIGH.has( name ) ) {

			material = ( shared[ key ] ??= matter( key ).material );

		} else {

			// A layer of its own on packed UVs. The stamp draws the same triangles with `uv` set to the packed set.
			const { metres } = packCharts( geometry, { pad: 4 * TEXEL } );
			const size = atlasSize( metres, TEXEL, 2048 );
			const stamp = new THREE.BufferGeometry();
			for ( const a of [ 'position', 'normal' ] ) stamp.setAttribute( a, geometry.attributes[ a ] );
			stamp.setAttribute( 'uv', geometry.attributes.uvPaint );
			stamp.setIndex( geometry.index );
			const layer = painter.createLayer( { name: room + ':' + name, geometry: stamp, ...size } );
			texels += size.width * size.height;
			const ix = matter( key );
			applyPaint( ix, layer, { coords: uv(), profile: 'concrete', uvNode: attribute( 'uvPaint', 'vec2' ) } );
			material = ix.material;
			const mesh = add( rooms[ room ], name, geometry, material );
			members[ room ].push( new Paintable( { name: room + ':' + name, mesh, layer, painter, surface: 'stone' } ) );
			continue;

		}

		add( rooms[ room ], name, geometry, material );

	}

	// Not stone: water, the aquarium's pane, the gallery's glass, the corridor's lamp discs.
	const water = new THREE.MeshStandardNodeMaterial( { color: 0x0b1714, roughness: 0.05, transparent: true, opacity: 0.55 } );
	add( rooms.baths, 'water', baths.water, water, false );
	add( rooms.gallery, 'water', gallery.water, water, false );
	add( rooms.baths, 'pane', baths.pane, new THREE.MeshBasicNodeMaterial( { color: 0x1d5a86 } ), false );
	const glass = new THREE.MeshStandardNodeMaterial( { color: 0xcfe2ee, roughness: 0.1, transparent: true, opacity: 0.25, side: THREE.DoubleSide } );
	for ( const g of [ ...gallery.glass.bays, gallery.glass.apse, gallery.glass.cap ] ) add( rooms.gallery, 'glass', g, glass, false );
	rooms.corridor.add( corridor.lenses );

	// One paintable per room behind the architecture's colliders.
	const paintables = {}, byRoom = {};
	for ( const r of Object.keys( members ) ) byRoom[ r ] = roomPaintable( members[ r ] );
	for ( const c of colliders ) if ( c.kind === 'arch' ) paintables[ c.id ] = byRoom[ c.room ] ?? byRoom.baths;
	console.info( `Temple: ${ Object.values( members ).flat().length } painted parts, ${ ( texels / 1e6 ).toFixed( 1 ) } M texels of paint (${ ( texels * 12 / 2 ** 20 ).toFixed( 0 ) } MB)` );

	// Shows only what the player can see: the corridor's curve hides each room from its far half.
	let shown = '';
	function update( p ) {

		const s = corridor.along( p );
		const near = s === null ? ( p.x < GALLERY_AT.x / 2 ? 'baths' : 'gallery' ) : s < ZONE.bathsUntil ? 'baths' : s > ZONE.galleryFrom ? 'gallery' : 'none';
		if ( near === shown ) return;
		shown = near;
		rooms.baths.visible = near === 'baths';
		rooms.gallery.visible = near === 'gallery';

	}

	return { root, groundLayer, paintables, update, length: corridor.length };

}

function add( group, name, geometry, material, shadow = true ) {

	const mesh = new THREE.Mesh( geometry, material );
	mesh.name = name;
	mesh.castShadow = mesh.receiveShadow = shadow;
	if ( shadow ) material.shadowSide = THREE.DoubleSide;
	group.add( mesh );
	return mesh;

}
