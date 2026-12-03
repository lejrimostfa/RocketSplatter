// Draws the blocks of a block level (colliders of kind 'block', kit.js):
// a rounded box per block (geo/roundedAtlasBox.js), in the blockout colour
// of its kind, with its own paint layer so a ball leaves its mark.
// Looks:
//   plain  the colour, with a faint mottle so a face has a scale
//   shelf  the two long faces are a dark back with five shelf boards and a
//          kick plate. The goods on them are boxes of their own
//          (levels/products.js, productsView.js), so they can fall.
//          The ends and the top stay bare.
//   glass  smooth and bluish, opaque
//   car    dark windows between pillars round its upper half, a windscreen at
//          each end, head lights at one and tail lights at the other
// A kind with `bare` (a ladder, a wheel) gets no box: levels/dress.js draws
// it, with the small parts of the other kinds (shelf boards, a till's screen).
// What differs from one block to the next (colour, mottle offset, height,
// lift) goes in as uniforms, not as constants in the shader: blocks of one
// look then share one compiled shader, instead of one each. With 230 blocks
// that was a freeze each time a new one came into view.
// Returns `paintables`, keyed by collider id, for game/marks.js.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { uv, vec3, float, floor, fract, abs, step, mix, uniform, positionLocal, normalLocal, smoothstep } from 'three/tsl';
import { valueNoise } from 'infinitex/src/core/hash.js';
import { atlasSize } from '../geo/atlasBox.js';
import { createRoundedAtlasBox } from '../geo/roundedAtlasBox.js';
import { applyPaint } from '../paint/applyPaint.js';
import { Paintable } from '../paint/paintable.js';
import { BLOCKS } from './kit.js';
import { createDress } from './dress.js';

const PROFILE = { concrete: 'concrete', glass: 'glass', plastic: 'plastic', plywood: 'plywood' };
const SHELF = { kick: 0.12, pitch: 0.42, rows: 5, board: 0.07 };

// The shelf's long faces: a dark back, the shelf boards and the kick plate in the block's colour.
// h: its height. lift: the height of its underside above the floor (the top of a crawl bay).
function shelfColor( base, h, lift ) {

	const onFace = step( 0.5, abs( normalLocal.x ) );
	const y = positionLocal.y.add( h.mul( 0.5 ) ).add( lift );
	const fy = fract( y.sub( SHELF.kick ).div( SHELF.pitch ) ), row = floor( y.sub( SHELF.kick ).div( SHELF.pitch ) );
	const inRows = step( SHELF.kick, y ).mul( step( row, SHELF.rows - 1 ) );
	const face = mix( vec3( 0.035, 0.035, 0.04 ), base.mul( 0.8 ), step( fy, SHELF.board ) );
	return mix( base, face, onFace.mul( inRows ) );

}

// A car, nose toward +Z. size: the block's ( w, h, d ) as a uniform. Each test is 1 inside, soft at its edge.
function carColor( base, size ) {

	const half = size.mul( 0.5 ), t = positionLocal.y.div( size.y ).add( 0.5 ), ax = abs( positionLocal.x );
	const band = ( v, lo, hi ) => smoothstep( lo - 0.01, lo + 0.01, v ).mul( smoothstep( hi + 0.01, hi - 0.01, v ) );
	const side = step( 0.5, abs( normalLocal.x ) ), end = step( 0.5, abs( normalLocal.z ) ), high = band( t, 0.56, 0.9 );
	// Side windows: from behind the bonnet to before the boot, cut by three pillars.
	const along = positionLocal.z.div( half.z ), pillar = band( abs( along.add( 0.12 ) ), 0.0, 0.03 ).add( band( abs( along.sub( 0.34 ) ), 0.0, 0.025 ) );
	const windows = side.mul( high ).mul( band( along, - 0.62, 0.5 ) ).mul( float( 1 ).sub( pillar.min( 1 ) ) );
	const screen = end.mul( high ).mul( smoothstep( 0.86, 0.84, ax.div( half.x ) ) );
	const lamp = end.mul( band( t, 0.3, 0.42 ) ).mul( band( ax.div( half.x ), 0.5, 0.88 ) );
	const lampColor = mix( vec3( 0.55, 0.02, 0.02 ), vec3( 0.95, 0.93, 0.8 ), step( 0, positionLocal.z ) );
	// The sill line under the windows and the door seams: a little darker.
	const seam = side.mul( band( t, 0.5, 0.515 ).add( band( abs( along.add( 0.12 ) ), 0.0, 0.006 ).mul( step( t, 0.56 ) ) ).min( 1 ) );
	const body = base.mul( float( 1 ).sub( seam.mul( 0.45 ) ) );
	return mix( mix( body, vec3( 0.02, 0.025, 0.03 ), windows.add( screen ).min( 1 ) ), lampColor, lamp );

}

export function createBlocks( { scene, painter, colliders } ) {

	const paintables = {}, group = new THREE.Group();
	group.name = 'blocks';
	let seed = 1;
	for ( const c of colliders ) {

		if ( c.kind !== 'block' ) continue;
		const k = BLOCKS[ c.block ], [ w, h, d ] = c.size;
		if ( k.bare ) continue;
		const box = createRoundedAtlasBox( w, h, d, { radius: k.round } );
		// A block with paint: false (a roof) has no layer: a ball breaks on it and leaves nothing.
		const layer = k.paint === false ? null : painter.createLayer( { name: c.id, geometry: box.geometry, ...atlasSize( box.metres, k.texel, k.cap ) } );
		const m = new THREE.MeshPhysicalNodeMaterial();
		const base = uniform( new THREE.Color( c.color ?? k.color ) ).mul( valueNoise( uv( 1 ).mul( 3 ).add( uniform( seed * 7.3 ) ) ).mul( 0.16 ).add( 0.92 ) );
		m.colorNode = k.look === 'shelf' ? shelfColor( base, uniform( h ), uniform( c.lift ?? 0 ) ) : k.look === 'car' ? carColor( base, uniform( new THREE.Vector3( w, h, d ) ) ) : base;
		m.roughnessNode = float( k.look === 'glass' ? 0.1 : k.look === 'car' ? 0.35 : 0.7 );
		m.metalnessNode = float( 0 );
		if ( layer ) applyPaint( { material: m }, layer, { coords: uv( 1 ), profile: PROFILE[ c.surface ] ?? 'plastic' } );
		const mesh = new THREE.Mesh( box.geometry, m );
		mesh.position.set( c.center.x, c.center.y, c.center.z );
		mesh.rotation.y = c.yaw;
		mesh.castShadow = mesh.receiveShadow = true;
		mesh.name = c.id;
		group.add( mesh );
		if ( layer ) paintables[ c.id ] = new Paintable( { name: c.id, mesh, layer, painter, surface: c.surface } );
		seed ++;

	}

	group.add( createDress( { scene: group, colliders } ).group );
	scene.add( group );
	return { group, paintables };

}
