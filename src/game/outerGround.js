// The ground beyond the field: what the firs stand on, out to the horizon.
// One sheet, a metre fine near the field, coarse far away, with a hole
// where the field's own ground is (ground.js keeps the marks there).
// Matter: two photographed grounds. Grass with dead leaves in the open,
// a floor of fir needles under the trees and deeper in the wood. The mix
// is a number per vertex (how much wood), broken up by noise in the pixel.
// At the field's edge the sheet sits a little lower than the field, so a
// furrow pressed into the lane never shows it.
// The muddy lane does not stop at the nets: its mud, its ditch and its
// puddles run on and fade into the grass over OUTER.laneFade metres.
// Shade: the sun's shadow map only reaches the trees near the field. The
// far trees get a painted shadow instead, a soft stripe away from the sun,
// one number per vertex. Without it the floor of the wood is in full sun.
// outerHeight(), woodAmount() and treeShade() are pure and tested.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { attribute, positionWorld, normalLocal, vec3, float, mix, smoothstep, clamp, transformNormalToView } from 'three/tsl';
import { valueNoise } from 'infinitex/src/core/hash.js';
import { createMaterial } from 'infinitex';
import { FIELD, groundHeight, laneAmount, siteName } from './field.js';
import { PRESS_DEPTH, MUD, laneMask, puddleMask, soakMask, wetPuddles } from './ground.js';

export const OUTER = { reach: 130, fine: 34, sink: PRESS_DEPTH + 0.02, grass: [ 0.14, 0.18, 0.06 ], needles: [ 0.17, 0.115, 0.065 ], laneFade: 6 };

const smooth = ( a, b, x ) => { const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) ); return t * t * ( 3 - 2 * t ); };
// Metres outside the field's rectangle. Negative inside.
export const outside = ( x, z, field = FIELD ) => Math.max( Math.abs( x ) - field.halfX, Math.abs( z ) - field.halfZ );

// How much of the lane runs on at this point beyond the nets: the field's
// lane, fading out. 0 on the village street.
export const outerLane = ( x, z ) => siteName() === 'field' ? laneAmount( x, z ) * smooth( OUTER.laneFade, 0, outside( x, z ) ) : 0;

// The relief of the field continues, with the lane's ditch filling up as
// the lane fades, and dips under the field's edge.
export function outerHeight( x, z ) {

	// At the edge: the field's own height, ditch included, minus the sink.
	// A metre out: the relief alone, with what is left of the ditch.
	const edge = smooth( 1, 0, outside( x, z ) ), relief = groundHeight( x, z ) + 0.09 * ( laneAmount( x, z ) - outerLane( x, z ) );
	return relief + ( groundHeight( x, z ) - OUTER.sink - relief ) * edge;

}

// 0 open grass, 1 floor of needles: near a trunk, and in the belt of
// trees. Beyond the belt the meadow of the sky's picture takes over.
export function woodAmount( x, z, spots = [] ) {

	const d = outside( x, z );
	let w = smooth( 3, 12, d ) * smooth( 30, 20, d ) * 0.85;
	for ( const t of spots ) w = Math.max( w, smooth( 3.4 * t.scale + 1.2, 0.8, Math.hypot( x - t.x, z - t.z ) ) );
	return w;

}

// Height of the three firs at scale 1, metres (tools/exportTrees.py).
const FIR_HEIGHT = [ 19, 14.1, 14.6 ];

// 0 in the sun, toward 1 in the shadow of a far tree. sun: unit vector
// toward the sun. A crown is a capsule laid on the ground away from the sun.
export function treeShade( x, z, spots, sun ) {

	const flat = Math.hypot( sun.x, sun.z );
	if ( sun.y <= 0.05 || flat < 1e-4 ) return 0;
	const reach = flat / sun.y, ax = - sun.x / flat, az = - sun.z / flat;
	let lit = 1;
	for ( const t of spots ) {

		if ( t.near ) continue; // these cast a real shadow
		const h = FIR_HEIGHT[ t.kind ] * t.scale, r = 2.6 * t.scale;
		const from = h * 0.35 * reach, to = h * 0.95 * reach;
		const px = x - t.x, pz = z - t.z;
		const along = Math.min( to, Math.max( from, px * ax + pz * az ) );
		const dist = Math.hypot( px - ax * along, pz - az * along );
		lit *= 1 - 0.72 * smooth( r * 1.5, r * 0.3, dist );

	}

	return 1 - lit;

}

function axis() {

	const a = [];
	for ( let c = - OUTER.reach; c < OUTER.reach - 1e-6; ) { a.push( c ); c += Math.abs( c + 0.5 ) < OUTER.fine ? 1 : 6; }
	a.push( OUTER.reach );
	return a;

}

/**
 * @param photos  from loadGroundPhotos(): leafy_grass and forrest_ground_03
 * @param spots  the firs (trees.js), so needles lie under them
 */
export function createOuterGround( { scene, photos, spots = [], sun = { x: 0, y: 1, z: 0 } } ) {

	const xs = axis(), zs = axis(), nx = xs.length;
	const pos = [], nor = [], uvs = [], wood = [], shade = [], idx = [];
	for ( const z of zs ) for ( const x of xs ) {

		const e = 0.25;
		const dx = ( outerHeight( x + e, z ) - outerHeight( x - e, z ) ) / ( 2 * e ), dz = ( outerHeight( x, z + e ) - outerHeight( x, z - e ) ) / ( 2 * e );
		const l = Math.hypot( dx, 1, dz );
		pos.push( x, outerHeight( x, z ), z );
		nor.push( - dx / l, 1 / l, - dz / l );
		uvs.push( x, z ); // metres: the mud's tangents follow x and z
		wood.push( woodAmount( x, z, spots ) );
		shade.push( treeShade( x, z, spots, sun ) );

	}

	for ( let j = 0; j < zs.length - 1; j ++ ) for ( let i = 0; i < nx - 1; i ++ ) {

		// The field's own ground covers the cells well inside it.
		if ( outside( ( xs[ i ] + xs[ i + 1 ] ) / 2, ( zs[ j ] + zs[ j + 1 ] ) / 2 ) < - 1 ) continue;
		const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
		idx.push( a, c, d, a, d, b );

	}

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	geometry.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
	geometry.setAttribute( 'uv', new THREE.Float32BufferAttribute( uvs, 2 ) );
	geometry.setAttribute( 'wood', new THREE.Float32BufferAttribute( wood, 1 ) );
	geometry.setAttribute( 'shade', new THREE.Float32BufferAttribute( shade, 1 ) );
	geometry.setIndex( idx );
	geometry.computeTangents();

	const p = positionWorld.xz;
	const grass = photos.leafy_grass.sample( p ), needles = photos.forrest_ground_03.sample( p );
	const amount = smoothstep( 0.3, 0.7, clamp( attribute( 'wood', 'float' ).add( valueNoise( p.mul( 0.55 ) ).sub( 0.5 ).mul( 0.7 ) ), 0, 1 ) );
	// Large patches, lighter and darker, so the eye finds no repeat far away.
	const patches = valueNoise( p.mul( 0.06 ) ).mul( 0.4 ).add( valueNoise( p.mul( 0.21 ) ).mul( 0.2 ) ).add( 0.72 );
	const material = new THREE.MeshStandardNodeMaterial( { metalness: 0 } );
	// Painted shade, with holes of light in it as under real branches.
	const dapple = smoothstep( 0.35, 0.75, valueNoise( p.mul( 0.9 ) ) ).mul( 0.35 );
	const lit = float( 1 ).sub( attribute( 'shade', 'float' ).mul( float( 1 ).sub( dapple ) ) );
	material.colorNode = mix( grass.tinted( ...OUTER.grass ), needles.tinted( ...OUTER.needles ), amount ).mul( patches ).mul( mix( grass.occlusion, needles.occlusion, amount ).mul( 0.6 ).add( 0.4 ) ).mul( lit );
	material.roughnessNode = mix( grass.roughness, needles.roughness, amount ).mul( 0.3 ).add( 0.7 );
	// The photo's relief on top of the sheet's own slope. Photo x is east, y is north.
	const slope = mix( grass.slope, needles.slope, amount );
	material.normalNode = transformNormalToView( normalLocal.add( vec3( slope.x, 0, slope.y ).mul( 0.9 ) ).normalize() );

	// The lane past the nets: the field's Infinitex mud over the photos,
	// fading out, with its puddles.
	let shown = material;
	if ( siteName() === 'field' ) {

		const fade = smoothstep( float( OUTER.laneFade ), float( 0 ), p.x.abs().sub( FIELD.halfX ).max( p.y.abs().sub( FIELD.halfZ ) ) );
		const lane = laneMask( p ).mul( fade );
		shown = createMaterial( MUD, { coords: p, mask: lane, base: { color: material.colorNode, normal: material.normalNode, roughness: material.roughnessNode, metalness: float( 0 ) } } ).material;
		wetPuddles( shown, puddleMask( lane, p ).mul( fade ), soakMask( lane, p ).mul( fade ) );
		material.dispose();

	}

	const mesh = new THREE.Mesh( geometry, shown );
	mesh.receiveShadow = true;
	mesh.name = 'outerGround';
	scene.add( mesh );
	return { mesh, triangles: idx.length / 3, dispose() { geometry.dispose(); shown.dispose(); mesh.removeFromParent(); } };

}
