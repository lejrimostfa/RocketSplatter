// Draws the blocks of a block level (colliders of kind 'block', kit.js):
// a rounded box per block (geo/roundedAtlasBox.js), in the blockout colour
// of its kind, with its own paint layer so a ball leaves its mark.
// Looks:
//   plain  the colour, with a faint mottle so a face has a scale
//   shelf  the two long faces carry rows of products: a kick plate, four
//          shelves, packs of hashed widths, heights and colours, a dark back
//          above the packs. The ends and the top stay bare. All in the
//          shader: the products are not objects yet (they become debris in
//          step 5 of docs/levels-plan.md).
//   glass  smooth and bluish, opaque
// Returns `paintables`, keyed by collider id, for game/marks.js.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { uv, vec2, vec3, float, floor, fract, abs, step, cos, mix, positionLocal, normalLocal } from 'three/tsl';
import { valueNoise, hash1, hash3 } from 'infinitex/src/core/hash.js';
import { atlasSize } from '../geo/atlasBox.js';
import { createRoundedAtlasBox } from '../geo/roundedAtlasBox.js';
import { applyPaint } from '../paint/applyPaint.js';
import { Paintable } from '../paint/paintable.js';
import { BLOCKS } from './kit.js';

const PROFILE = { concrete: 'concrete', glass: 'glass', plastic: 'plastic', plywood: 'plywood' };
const SHELF = { kick: 0.12, pitch: 0.42, rows: 4, board: 0.07 };

// The products on a shelf's long faces, as a colour over `base`. h: the block's height.
function shelfColor( base, h, seed ) {

	const side = step( 0, normalLocal.x ); // 0 west face, 1 east face
	const onFace = step( 0.5, abs( normalLocal.x ) );
	const y = positionLocal.y.add( h / 2 ), z = positionLocal.z;
	const r = y.sub( SHELF.kick ).div( SHELF.pitch ), row = floor( r ), fy = fract( r );
	const inRows = step( SHELF.kick, y ).mul( step( row, SHELF.rows - 1 ) );
	// Each row has its own pack width, 12 to 26 cm.
	const width = hash1( vec2( row.add( seed ), side.mul( 7 ).add( 3 ) ) ).mul( 0.14 ).add( 0.12 );
	const c = z.div( width ), cell = floor( c ), fz = fract( c );
	const pick = hash3( vec2( cell.add( 300 ), row.mul( 13 ).add( side.mul( 101 ) ).add( seed ) ) );
	const tall = pick.x.mul( 0.35 ).add( 0.5 );
	const pack = step( 0.06, fz ).mul( step( fz, 0.94 ) ).mul( step( SHELF.board, fy ) ).mul( step( fy, tall ) );
	// A hue per pack, then a paler label band across its middle.
	const hue = cos( pick.y.add( vec3( 0, 0.33, 0.67 ) ).mul( 6.2832 ) ).mul( 0.5 ).add( 0.5 );
	const label = step( 0.45, fy.div( tall ) ).mul( step( fy.div( tall ), 0.7 ) ).mul( step( 0.5, pick.z ) );
	const packCol = mix( hue.mul( 0.55 ).add( 0.03 ), vec3( 0.75, 0.74, 0.7 ), label.mul( 0.8 ) );
	const board = step( fy, SHELF.board );
	const face = mix( mix( vec3( 0.035, 0.035, 0.04 ), packCol, pack ), base.mul( 0.8 ), board );
	return mix( base, face, onFace.mul( inRows ) );

}

export function createBlocks( { scene, painter, colliders } ) {

	const paintables = {}, group = new THREE.Group();
	group.name = 'blocks';
	let seed = 1;
	for ( const c of colliders ) {

		if ( c.kind !== 'block' ) continue;
		const k = BLOCKS[ c.block ], [ w, h, d ] = c.size;
		const box = createRoundedAtlasBox( w, h, d, { radius: k.round } );
		const layer = painter.createLayer( { name: c.id, geometry: box.geometry, ...atlasSize( box.metres, k.texel, k.cap ) } );
		const m = new THREE.MeshPhysicalNodeMaterial();
		const base = vec3( ...new THREE.Color( k.color ).toArray() ).mul( valueNoise( uv( 1 ).mul( 3 ).add( seed * 7.3 ) ).mul( 0.16 ).add( 0.92 ) );
		m.colorNode = k.look === 'shelf' ? shelfColor( base, h, seed * 17 ) : base;
		m.roughnessNode = float( k.look === 'glass' ? 0.1 : 0.7 );
		m.metalnessNode = float( 0 );
		applyPaint( { material: m }, layer, { coords: uv( 1 ), profile: PROFILE[ c.surface ] ?? 'plastic' } );
		const mesh = new THREE.Mesh( box.geometry, m );
		mesh.position.set( c.center.x, c.center.y, c.center.z );
		mesh.rotation.y = c.yaw;
		mesh.castShadow = mesh.receiveShadow = true;
		mesh.name = c.id;
		group.add( mesh );
		paintables[ c.id ] = new Paintable( { name: c.id, mesh, layer, painter, surface: c.surface } );
		seed ++;

	}

	scene.add( group );
	return { group, paintables };

}
