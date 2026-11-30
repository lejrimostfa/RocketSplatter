// Paint on the temple, laid on the infinitex rooms as they are built: each
// builder (buildBathsRoom, buildGalleryRoom) calls `prepare( mesh, info )`
// for every mesh before it lays its baked light and its reflections on the
// mesh's material. The hook gives a painted mesh a material of its own:
//   floors   (FLOOR) one layer for every floor, seen from above: marks.js
//            stamps it by x and z, as the field's ground. Its sheet covers
//            the colliders of the whole temple, in game coordinates.
//   the rest low enough to be hit: a layer per part, on UVs packed for it
//            (geo/packCharts.js). The corridor is built twice, once in each
//            room's world (infinitex temple/corridor.js): both copies stand
//            at the same place and share their layers.
//   high     (HIGH) out of reach of a ball worth painting: left as built.
// Statues, paintings, water, glass, the tank: not painted.
//
// createTemplePaint( { painter, colliders } ) -> { groundLayer, prepare( room ), paintables( colliders ), texels }
// Event bus: none. marks.js reads groundLayer and the paintables.

import * as THREE from 'three/webgpu';
import { attribute, materialColor, positionWorld, uv, vec2 } from 'three/tsl';
import { cloneMatter } from 'infinitex/demo/temple/roomkit.js';
import { Paintable } from '../paint/paintable.js';
import { applyPaint } from '../paint/applyPaint.js';
import { atlasSize } from '../geo/atlasBox.js';
import { packCharts } from '../geo/packCharts.js';
import { roomPaintable } from './templePieces.js';

const HIGH = new Set( [ 'upper', 'dome', 'capitals', 'architrave', 'cornice', 'galleryFloor', 'balustrade', 'colonnettes', 'galleryBeam', 'pyramid', 'hanger', 'finials', 'cove', 'frieze', 'beams', 'frames', 'linings', 'corridorImpost', 'corridorRibs' ] );
const FLOOR = new Set( [ 'floor', 'pool', 'steps', 'basin', 'corridorFloor', 'corridorRunner' ] );
const TEXEL = 0.05; // m, paint on walls: 3 cm cost 250 MB of layers, 5 cm about a third
const FLOOR_TEXEL = 0.025;

// applyPaint mixes over the material's colour node: a plain material (no infinitex matter) has none, its colour is the default.
function colored( m ) {

	m.colorNode ??= materialColor;
	return m;

}

export function createTemplePaint( { painter, colliders } ) {

	// The floor layer's sheet: the colliders' extent in x and z.
	let x0 = Infinity, z0 = Infinity, x1 = - Infinity, z1 = - Infinity;
	for ( const c of colliders ) {

		const r = c.type === 'cyl' ? c.radius : Math.hypot( c.half.x, c.half.z );
		x0 = Math.min( x0, c.center.x - r ); x1 = Math.max( x1, c.center.x + r );
		z0 = Math.min( z0, c.center.z - r ); z1 = Math.max( z1, c.center.z + r );

	}

	const W = x1 - x0, D = z1 - z0;
	const sheet = new THREE.BufferGeometry();
	sheet.setAttribute( 'position', new THREE.Float32BufferAttribute( [ x0, 0, z0, x1, 0, z0, x0, 0, z1, x1, 0, z1 ], 3 ) );
	sheet.setAttribute( 'normal', new THREE.Float32BufferAttribute( [ 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0 ], 3 ) );
	sheet.setAttribute( 'uv', new THREE.Float32BufferAttribute( [ 0, 0, 1, 0, 0, 1, 1, 1 ], 2 ) );
	sheet.setIndex( [ 0, 2, 3, 0, 3, 1 ] );
	const fs = atlasSize( [ W, D ], FLOOR_TEXEL, 2048 );
	const groundLayer = painter.createLayer( { name: 'templeFloor', geometry: sheet, width: fs.width, height: fs.height, texelM: fs.texelM, bandTexels: 2 } );
	const floorUV = vec2( positionWorld.x.sub( x0 ).div( W ), positionWorld.z.sub( z0 ).div( D ) );

	const floors = new Map(); // base material: its painted copy, shared by every floor of that matter
	const layers = new Map(); // 'room:part': its layer, shared by the corridor's two copies
	const members = { baths: [], corridor: [], gallery: [] };
	let texels = fs.width * fs.height;

	// The hook for one room ('baths' or 'gallery'). The corridor's parts (corridorFloor, corridorWall...) belong to the corridor.
	function prepare( room ) {

		return ( mesh, { name, kind } ) => {

			if ( kind !== 'part' || ! mesh.geometry.attributes.uv || HIGH.has( name ) ) return;
			const own = name.startsWith( 'corridor' ) && name !== 'corridor' ? 'corridor' : room;
			if ( FLOOR.has( name ) ) {

				const base = mesh.material;
				if ( ! floors.has( base ) ) {

					const m = colored( cloneMatter( base ) ); // keeps the matter's own lighting hooks (micro shadows, slope light)
					applyPaint( { material: m }, groundLayer, { coords: uv(), profile: 'concrete', mud: true, uvNode: floorUV } );
					floors.set( base, m );

				}

				mesh.material = floors.get( base );
				return;

			}

			// Packed UVs on this copy. The same geometry packs the same way, so a second copy fits the first one's layer.
			const geometry = mesh.geometry, key = own + ':' + name;
			const { metres } = packCharts( geometry, { pad: 4 * TEXEL } );
			let layer = layers.get( key ), first = false;
			if ( ! layer ) {

				const size = atlasSize( metres, TEXEL, 2048 );
				const stamp = new THREE.BufferGeometry(); // the same triangles with `uv` set to the packed set
				for ( const a of [ 'position', 'normal' ] ) stamp.setAttribute( a, geometry.attributes[ a ] );
				stamp.setAttribute( 'uv', geometry.attributes.uvPaint );
				stamp.setIndex( geometry.index );
				layer = painter.createLayer( { name: key, geometry: stamp, ...size } );
				layers.set( key, layer );
				texels += size.width * size.height;
				first = true;

			}

			const m = colored( cloneMatter( mesh.material ) );
			applyPaint( { material: m }, layer, { coords: uv(), profile: 'concrete', uvNode: attribute( 'uvPaint', 'vec2' ) } );
			mesh.material = m;
			// One copy is enough to find where a ball lands: both stand at the same place.
			if ( first ) members[ own ].push( new Paintable( { name: key, mesh, layer, painter, surface: 'stone' } ) );

		};

	}

	// One paintable per room behind the architecture's colliders (game/temple.js, kind 'arch').
	function paintables() {

		const out = {}, byRoom = {};
		for ( const r of Object.keys( members ) ) if ( members[ r ].length ) byRoom[ r ] = roomPaintable( members[ r ] );
		for ( const c of colliders ) if ( c.kind === 'arch' ) out[ c.id ] = byRoom[ c.room ] ?? byRoom.baths;
		return out;

	}

	return { groundLayer, prepare, paintables, get texels() { return texels; }, get parts() { return Object.values( members ).flat().length; } };

}
