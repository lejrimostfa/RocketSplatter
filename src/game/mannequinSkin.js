// The generated skin on the mannequin (game/mannequin.js, a skin from paintballer.js): which
// triangles it draws, its bind matrices, the head drawn apart in first person, the contact points
// of the tubes found again on its surface, and the gloves on the hand bones.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { ARMS } from './mannequinGeometry.js';
import { aimQuaternion } from './mannequinIK.js';
import { OUTSIDE_LAYER } from '../render/layers.js';

const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );

/** Normal of triangle `face` of an indexed geometry. */
export function faceNormal( g, face, out ) {

	const i = g.index.array, p = g.attributes.position, a = V().fromBufferAttribute( p, i[ face * 3 ] ), b = V().fromBufferAttribute( p, i[ face * 3 + 1 ] ), c = V().fromBufferAttribute( p, i[ face * 3 + 2 ] );
	return out.subVectors( b, a ).cross( c.sub( a ) ).normalize();

}

/**
 * The surface the body draws. First person: the same surface without the head's triangles. With
 * gloves, without the hands too. The attributes are shared.
 */
export function skinGeometry( skin, hideHead ) {

	let geometry = skin.geometry;
	const index = skin.glove ? ( hideHead ? skin.headlessHandlessIndex : skin.handlessIndex ) : hideHead ? skin.headlessIndex : null;
	if ( index ) {

		geometry = new THREE.BufferGeometry();
		for ( const [ k, a ] of Object.entries( skin.geometry.attributes ) ) geometry.setAttribute( k, a );
		// Morph targets too (paintballer.js handCurls), shared like the attributes.
		Object.assign( geometry.morphAttributes, skin.geometry.morphAttributes );
		geometry.morphTargetsRelative = skin.geometry.morphTargetsRelative;
		geometry.setIndex( new THREE.BufferAttribute( index, 1 ) );
		geometry.boundingBox = skin.geometry.boundingBox; geometry.boundingSphere = skin.geometry.boundingSphere;

	}

	return geometry;

}

/** Bind matrices of the skin: the fit of a joint, then into its bone's rest frame. */
export function skinBindInverses( skin, boneInverses, boneIdx ) {

	return skin.fit.map( ( j ) => { const a = j.matrix; return new THREE.Matrix4().set( a[ 0 ], a[ 1 ], a[ 2 ], a[ 3 ], a[ 4 ], a[ 5 ], a[ 6 ], a[ 7 ], a[ 8 ], a[ 9 ], a[ 10 ], a[ 11 ], 0, 0, 0, 1 ).premultiply( boneInverses[ boneIdx[ j.bone ] ] ); } );

}

// The contact points of the tubes (seat, knees, shoulders), found again on a
// skin. A point of the game's rest pose is taken through the inverse fit of
// every joint. The joint that lands it nearest to the modelled surface is
// the one it belongs to, and the point is put on that surface.
export function skinAnchors( skin, anchors ) {

	const out = {}, m = new THREE.Matrix4(), p = V(), hit = {};
	const inv = skin.fit.map( ( j ) => { const a = j.matrix; return new THREE.Matrix4().set( a[ 0 ], a[ 1 ], a[ 2 ], a[ 3 ], a[ 4 ], a[ 5 ], a[ 6 ], a[ 7 ], a[ 8 ], a[ 9 ], a[ 10 ], a[ 11 ], 0, 0, 0, 1 ).invert(); } );
	for ( const [ name, at ] of Object.entries( anchors ) ) {

		let best = Infinity, point = null, face = - 1;
		for ( const k of inv ) { const h = skin.bvh.closestPointToPoint( p.copy( at.point ).applyMatrix4( k ), hit ); if ( h && h.distance < best ) { best = h.distance; point = h.point.clone(); face = h.faceIndex; } }
		out[ name ] = point ? { ...at, point, normal: faceNormal( skin.geometry, face, V() ) } : at;

	}

	return out;

}

/** The triangles of the skin that the headless body left out, on the body's skeleton. */
export function headMesh( skin, body ) {

	const all = skin.geometry.index.array, kept = new Set(), h = skin.headlessIndex, key = ( a, b, c ) => a + ',' + b + ',' + c;
	for ( let i = 0; i < h.length; i += 3 ) kept.add( key( h[ i ], h[ i + 1 ], h[ i + 2 ] ) );
	const rest = [];
	for ( let i = 0; i < all.length; i += 3 ) if ( ! kept.has( key( all[ i ], all[ i + 1 ], all[ i + 2 ] ) ) ) rest.push( all[ i ], all[ i + 1 ], all[ i + 2 ] );
	const g = skin.geometry.clone();
	g.setIndex( new THREE.BufferAttribute( Uint32Array.from( rest ), 1 ) );
	const m = new THREE.SkinnedMesh( g, body.material );
	m.name = 'head';
	m.castShadow = m.receiveShadow = true;
	m.frustumCulled = false;
	m.layers.set( OUTSIDE_LAYER );
	m.bind( body.skeleton, body.bindMatrix );
	return m;

}

// A glove on the hand bone of side k. skin.glove = { object, d, palm }: the
// mesh of a left glove and its axes (wrist to fist, out of the palm) in its
// own frame. The right one is its mirror. The bone's rest frame is the
// arm's (ARMS: all rest rotations are identity), so the glove's axes are
// turned onto ARMS[ k ].d and ARMS[ k ].palm.
export function gloveFor( glove, k ) {

	const g = new THREE.Group(), m = glove.object.clone(), x = k === 'L' ? 1 : - 1;
	m.scale.x *= x;
	m.traverse( ( o ) => { if ( o.isMesh ) { o.castShadow = o.receiveShadow = true; } } );
	g.add( m );
	const d = glove.d.clone(), palm = glove.palm.clone();
	d.x *= x; palm.x *= x;
	aimQuaternion( d, palm, ARMS[ k ].d, ARMS[ k ].palm, g.quaternion );
	if ( glove.offset ) g.position.copy( glove.offset[ k ] );
	g.name = 'glove' + k;
	return g;

}
