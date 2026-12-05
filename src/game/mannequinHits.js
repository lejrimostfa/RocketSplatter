// What a ball meets on the mannequin (game/mannequin.js), and where a hit lands on the rest body.
//   hitCapsules()  the hit capsules of the last pose in world space: one per CAPSULES entry, and the
//                  marker's unless the body is unarmed. Same objects every call.
//   restFromWorld( part, point, dir )  a hit on the posed body mapped to the rest geometry, for paint:
//                  the tubes' segments, or the skin's surface through its joints.
// Reads the bones' matrixWorld: call after pose(). Event bus: none.

import * as THREE from 'three/webgpu';
import { REST, CAPSULES, SEGMENTS } from './mannequinGeometry.js';
import { closestOnTube } from './mannequinIK.js';
import { faceNormal } from './mannequinSkin.js';

const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );

/**
 * @param {object} o
 * @param {object} o.bones  the mannequin's bones by name
 * @param {THREE.Object3D} o.marker  the marker in the right hand; o.markerModel its model
 * @param {object} o.hold  the marker hold (markerModel.js createMarkerHold): its butt starts the marker's capsule
 * @param {{ unarmed: boolean }} o.ho  the hold's state, read at each call: unarmed leaves the marker out
 * @param {object|null} o.skin  the generated skin, or null for the tubes; o.skinInv its bind matrices
 * @param {THREE.Matrix4[]} o.restWorld  each bone's rest matrix; o.boneIdx a bone's index by name
 */
export function createHitMap( { bones, marker, markerModel, hold, ho, skin, skinInv, restWorld, boneIdx } ) {

	const caps = CAPSULES.map( ( [ part, bone, a, b, r, surface ] ) => ( { bone, la: a.clone().sub( REST[ bone ] ), lb: b.clone().sub( REST[ bone ] ), cap: { part, bone, a: V(), b: V(), r, surface } } ) );
	caps.push( { bone: null, la: hold.butt.clone(), lb: markerModel.muzzle.position.clone(), cap: { part: 'marker', a: V(), b: V(), r: 0.045, surface: 'plastic' } } );
	const hitList = caps.map( ( c ) => c.cap ), bareList = hitList.filter( ( c ) => c.part !== 'marker' ), partSegs = {};
	for ( const s of SEGMENTS ) ( partSegs[ s.part ] ??= [] ).push( s );
	const t = { m: new THREE.Matrix4(), v: V(), p: V(), n: V() };

	/** HitCapsule list in world space for the last pose. Same objects every call. */
	function hitCapsules() {

		for ( const { bone, la, lb, cap } of caps ) {

			const m = bone ? bones[ bone ].matrixWorld : marker.matrixWorld;
			cap.a.copy( la ).applyMatrix4( m ); cap.b.copy( lb ).applyMatrix4( m );

		}

		return ho.unarmed ? bareList : hitList;

	}

	/**
	 * Maps a hit on the posed body to the rest geometry. Among the segments of
	 * that hit part, the one whose surface is nearest to the point (in its own
	 * bone's rest frame) wins. Returns { point, normal, dir } in rest space,
	 * the point on the rest surface, or null for 'marker' or an unknown part.
	 */
	function restFromWorld( part, worldPoint, worldDir ) {

		if ( skin ) return skinFromWorld( part, worldPoint, worldDir );
		const cand = partSegs[ part ];
		if ( ! cand ) return null;
		const point = V(), normal = V();
		let best = Infinity, bone = null;
		for ( const s of cand ) {

			t.m.copy( bones[ s.bone ].matrixWorld ).invert().premultiply( restWorld[ boneIdx[ s.bone ] ] );
			const d = closestOnTube( s, s.frame, t.v.copy( worldPoint ).applyMatrix4( t.m ), t.p, t.n );
			if ( d < best ) { best = d; bone = s.bone; point.copy( t.p ); normal.copy( t.n ); }

		}

		t.m.copy( bones[ bone ].matrixWorld ).invert().premultiply( restWorld[ boneIdx[ bone ] ] );
		return { point, normal, dir: worldDir ? V().copy( worldDir ).transformDirection( t.m ) : null };

	}

	// The skin's version: the hit is taken back to the modelled pose through
	// each joint of the part that was hit, and the joint that lands nearest
	// to the modelled surface wins. The point is then put on that surface.
	const partBones = {}, hitTarget = {};
	for ( const [ part, bone ] of CAPSULES ) ( partBones[ part ] ??= new Set() ).add( bone );
	function skinFromWorld( part, worldPoint, worldDir ) {

		const set = partBones[ part ];
		if ( ! set ) return null;
		let best = Infinity, point = null, face = - 1, joint = - 1;
		for ( let j = 0; j < skin.fit.length; j ++ ) {

			if ( ! set.has( skin.fit[ j ].bone ) ) continue;
			t.m.multiplyMatrices( bones[ skin.fit[ j ].bone ].matrixWorld, skinInv[ j ] ).invert();
			const h = skin.bvh.closestPointToPoint( t.v.copy( worldPoint ).applyMatrix4( t.m ), hitTarget );
			if ( h && h.distance < best ) { best = h.distance; point = h.point.clone(); face = h.faceIndex; joint = j; }

		}

		if ( ! point ) return null;
		t.m.multiplyMatrices( bones[ skin.fit[ joint ].bone ].matrixWorld, skinInv[ joint ] ).invert();
		return { point, normal: faceNormal( skin.geometry, face, V() ), dir: worldDir ? V().copy( worldDir ).transformDirection( t.m ) : null };

	}

	return { hitCapsules, restFromWorld };

}
