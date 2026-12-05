// Blocks drawn as models: a car, a truck, a container built in Blender
// (assets/generated/supermarket_yard/build/build.py, public/props/<kind>.glb), and a level's
// static dress in one piece each (a facade, a fence's posts).
// The block keeps its collider (kit.js): it stops the bodies and the balls. The model is what is
// drawn, and what takes the paint: each block has its own paint layer on the model's surface, all
// the blocks of one kind share its geometry. game/marks.js finds the splat's place on the model with
// a short cast along the ball's way (paint/paintable.js), so a model stays within 0.6 m of its block.
// A model's vertex colour is its colour. Magenta (red = blue, no green) is tinted with the block's
// own colour, the red giving the shade: a car's body, a container's steel.
// A kind whose model did not load is left to levels/blocks.js, which draws its box as before.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { attribute, uv, vec2, vec3, float, mix, step, uniform, dot } from 'three/tsl';
import { atlasSize } from '../geo/atlasBox.js';
import { applyPaint } from '../paint/applyPaint.js';
import { Paintable } from '../paint/paintable.js';
import { metresPerUV } from '../game/skinFit.js';
import { BLOCKS } from './kit.js';

const PROFILE = { concrete: 'concrete', glass: 'glass', plastic: 'plastic', plywood: 'plywood' };
const url = ( name ) => `${ import.meta.env?.BASE_URL ?? '/' }props/${ name }.glb`;

/**
 * The model a block is drawn as, or null. A static (a level's facade, its fence's posts) is no block's model,
 * even when a block kind has its name: the fence's walls are blocks of kind `fence`, and the model `fence` is
 * the posts of the whole lot. Taken for the walls' model, it was drawn four times, 24 m off, through the shop.
 */
export function modelOf( c, models, statics = [] ) {

	return c.kind === 'block' && ! statics.includes( c.block ) ? models[ c.block ] ?? null : null;

}

/** Where a block's model stands: on the ground under the block, turned as it is. */
export function modelPlace( c ) {

	return { x: c.center.x, y: c.center.y - c.half.y - ( c.lift ?? 0 ), z: c.center.z, yaw: c.yaw ?? 0 };

}

/** Loads the named models. @returns {Promise<Record<string, THREE.BufferGeometry>>} name -> geometry; a missing one is left out */
export async function loadModels( names ) {

	const loader = new GLTFLoader();
	const got = await Promise.all( names.map( ( n ) => loader.loadAsync( url( n ) ).then( ( g ) => { let geo = null; g.scene.traverse( ( o ) => { if ( o.isMesh && ! geo ) geo = o.geometry; } ); return geo; } ).catch( ( e ) => { console.warn( `${ n }: model not loaded.`, e ); return null; } ) ) );
	return Object.fromEntries( names.map( ( n, i ) => [ n, got[ i ] ] ).filter( ( [ , g ] ) => g ) );

}

// The colour of a model: its vertex colour, the magenta parts in the block's own colour.
function colour( tint ) {

	const c = attribute( 'color', 'vec3' ), tinted = step( c.g, 0.004 ).mul( step( 0.1, c.r ) );
	const col = mix( c, tint.mul( c.r ), tinted );
	// Glass and lamps: the dark panes shine, the rest is satin.
	return { col, rough: mix( float( 0.5 ), float( 0.12 ), step( dot( col, vec3( 0.333 ) ), 0.05 ).mul( float( 1 ).sub( tinted ) ) ) };

}

/**
 * @param {object} o
 * @param {Record<string, THREE.BufferGeometry>} o.models  from loadModels: kinds of blocks, and statics
 * @param {string[]} [o.statics]  names of models drawn once at the level's origin, with no paint
 * @returns {{ group, paintables, kinds: Set<string> }}  kinds: the block kinds drawn here, for blocks.js to skip
 */
export function createBlockModels( { scene, painter, colliders, models, statics = [] } ) {

	const group = new THREE.Group(), paintables = {}, kinds = new Set(), metres = new Map();
	group.name = 'blockModels';
	for ( const c of colliders ) {

		const geo = modelOf( c, models, statics );
		if ( ! geo ) continue;
		kinds.add( c.block );
		const k = BLOCKS[ c.block ];
		if ( ! metres.has( geo ) ) metres.set( geo, metresPerUV( geo.attributes.position.array, geo.attributes.uv.array, geo.index.array ) );
		const m = metres.get( geo ), mat = new THREE.MeshPhysicalNodeMaterial(), look = colour( uniform( new THREE.Color( c.color ?? k.color ) ) );
		mat.colorNode = look.col; mat.roughnessNode = look.rough; mat.metalnessNode = float( 0 );
		const layer = k.paint === false ? null : painter.createLayer( { name: c.id, geometry: geo, ...atlasSize( [ m, m ], k.texel, k.cap ) } );
		if ( layer ) applyPaint( { material: mat }, layer, { coords: uv().mul( vec2( m, m ) ), profile: PROFILE[ c.surface ] ?? 'plastic' } );
		const mesh = new THREE.Mesh( geo, mat ), at = modelPlace( c );
		mesh.position.set( at.x, at.y, at.z ); mesh.rotation.y = at.yaw;
		mesh.castShadow = mesh.receiveShadow = true;
		mesh.name = c.id;
		group.add( mesh );
		group.updateMatrixWorld( true );
		if ( layer ) paintables[ c.id ] = new Paintable( { name: c.id, mesh, layer, painter, surface: c.surface } );

	}

	for ( const name of statics ) {

		if ( ! models[ name ] ) continue;
		const mat = new THREE.MeshStandardNodeMaterial(), look = colour( uniform( new THREE.Color( 0xffffff ) ) );
		mat.colorNode = look.col; mat.roughnessNode = float( 0.7 ); mat.metalnessNode = float( 0 );
		const mesh = new THREE.Mesh( models[ name ], mat );
		mesh.castShadow = mesh.receiveShadow = true; mesh.name = name;
		group.add( mesh );

	}

	scene.add( group );
	return { group, paintables, kinds };

}
