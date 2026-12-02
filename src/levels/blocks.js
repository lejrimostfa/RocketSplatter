// Draws the blocks of a block level (colliders of kind 'block', kit.js):
// a rounded box per block (geo/roundedAtlasBox.js), in the blockout colour
// of its kind, with its own paint layer so a ball leaves its mark.
// Looks:
//   plain  the colour, with a faint mottle so a face has a scale
//   shelf  the two long faces are a dark back with four shelf boards and a
//          kick plate. The goods on them are boxes of their own
//          (levels/products.js, productsView.js), so they can fall.
//          The ends and the top stay bare.
//   glass  smooth and bluish, opaque
// Returns `paintables`, keyed by collider id, for game/marks.js.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { uv, vec3, float, floor, fract, abs, step, mix, positionLocal, normalLocal } from 'three/tsl';
import { valueNoise } from 'infinitex/src/core/hash.js';
import { atlasSize } from '../geo/atlasBox.js';
import { createRoundedAtlasBox } from '../geo/roundedAtlasBox.js';
import { applyPaint } from '../paint/applyPaint.js';
import { Paintable } from '../paint/paintable.js';
import { BLOCKS } from './kit.js';

const PROFILE = { concrete: 'concrete', glass: 'glass', plastic: 'plastic', plywood: 'plywood' };
const SHELF = { kick: 0.12, pitch: 0.42, rows: 4, board: 0.07 };

// The shelf's long faces: a dark back, the shelf boards and the kick plate in the block's colour. h: its height.
function shelfColor( base, h ) {

	const onFace = step( 0.5, abs( normalLocal.x ) );
	const y = positionLocal.y.add( h / 2 );
	const fy = fract( y.sub( SHELF.kick ).div( SHELF.pitch ) ), row = floor( y.sub( SHELF.kick ).div( SHELF.pitch ) );
	const inRows = step( SHELF.kick, y ).mul( step( row, SHELF.rows - 1 ) );
	const face = mix( vec3( 0.035, 0.035, 0.04 ), base.mul( 0.8 ), step( fy, SHELF.board ) );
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
		m.colorNode = k.look === 'shelf' ? shelfColor( base, h ) : base;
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
