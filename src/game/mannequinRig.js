// The mannequin's bone tree (game/mannequin.js): built once from the rest pose, then written each
// frame from the solver's body space pose (P positions, Q rotations) and the marker's place M.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { BONES, REST } from './mannequinGeometry.js';

const Y_AXIS = new THREE.Vector3( 0, 1, 0 ), _q = new THREE.Quaternion();

/**
 * The bones under a root group, in BONES order, and the solver's slots for them.
 * @returns {{ root, bones, list, P, Q, OFF }}  P, Q: body space position and rotation per bone; OFF: its rest offset from its parent
 */
export function buildBones() {

	const root = new THREE.Group(), bones = {}, list = [], P = {}, Q = {}, OFF = {};
	root.name = 'mannequin';
	for ( const [ name, parent, rest ] of BONES ) {

		const b = new THREE.Bone();
		b.name = name;
		b.position.copy( rest ).sub( parent ? REST[ parent ] : new THREE.Vector3() );
		( parent ? bones[ parent ] : root ).add( b );
		bones[ name ] = b; list.push( b );
		P[ name ] = new THREE.Vector3(); Q[ name ] = new THREE.Quaternion(); OFF[ name ] = b.position.clone();

	}

	return { root, bones, list, P, Q, OFF };

}

/** Puts the root at the feet turned by bodyYaw, each bone in its parent's frame, the marker in the right hand. */
export function writeBones( { root, bones, P, Q, M, marker }, st, bodyYaw ) {

	root.position.set( st.pos.x, st.pos.y, st.pos.z );
	root.quaternion.setFromAxisAngle( Y_AXIS, bodyYaw );
	for ( const [ name, parent ] of BONES ) {

		const b = bones[ name ];
		if ( ! parent ) { b.position.copy( P[ name ] ); b.quaternion.copy( Q[ name ] ); continue; }
		_q.copy( Q[ parent ] ).invert();
		b.position.subVectors( P[ name ], P[ parent ] ).applyQuaternion( _q );
		b.quaternion.multiplyQuaternions( _q, Q[ name ] );

	}

	_q.copy( Q.handR ).invert();
	marker.position.subVectors( M.pos, P.handR ).applyQuaternion( _q );
	marker.quaternion.multiplyQuaternions( _q, M.q );
	root.updateMatrixWorld( true );

}
