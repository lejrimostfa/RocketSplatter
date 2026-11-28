// A stand-in body with the mannequin's interface: one capsule and a stick
// for the marker. `?stub` in the URL uses it. It exists to run and debug
// the rest of the slice without the real body, and it shows what the
// systems need from a body: an eye, a muzzle, hit capsules, a rest mapping.

import * as THREE from 'three/webgpu';

export function createMarkerModel() {

	const object = new THREE.Group();
	const barrel = new THREE.Mesh( new THREE.CylinderGeometry( 0.013, 0.013, 0.5, 8 ).rotateX( Math.PI / 2 ).translate( 0, 0, - 0.25 ), new THREE.MeshStandardNodeMaterial( { color: 0x202226, roughness: 0.5 } ) );
	const muzzle = new THREE.Object3D();
	muzzle.position.z = - 0.5;
	object.add( barrel, muzzle );
	return { object, muzzle, length: 0.5 };

}

export function createMannequin( { markerModel } ) {

	const root = new THREE.Group();
	const geometry = new THREE.CapsuleGeometry( 0.24, 1.2, 6, 16 ).translate( 0, 0.84, 0 );
	geometry.computeTangents();
	const mesh = new THREE.Mesh( geometry );
	mesh.castShadow = mesh.receiveShadow = true;
	root.add( mesh, markerModel.object );
	const eye = new THREE.Vector3(), caps = [
		{ part: 'torso', a: { x: 0, y: 0, z: 0 }, b: { x: 0, y: 0, z: 0 }, r: 0.24, surface: 'fabric' },
		{ part: 'mask', a: { x: 0, y: 0, z: 0 }, b: { x: 0, y: 0, z: 0 }, r: 0.13, surface: 'visor' },
	];
	const f = new THREE.Vector3(), inv = new THREE.Matrix4();
	let height = 1.68;

	return {
		root, mesh, geometry, atlasMetres: [ 1.5, 1.8 ], anchors: {}, marker: markerModel.object,
		setMaterial( m ) { mesh.material = m; },
		pose( s, dt, { aimYaw, aimPitch } ) {

			height = s.eyeHeight;
			root.position.set( s.pos.x, s.pos.y, s.pos.z );
			root.rotation.y = aimYaw;
			mesh.scale.y = Math.max( 0.2, ( s.eyeHeight + 0.1 ) / 1.78 );
			markerModel.object.position.set( 0.18, s.eyeHeight - 0.16, - 0.2 );
			markerModel.object.rotation.set( aimPitch, 0, 0 );
			root.updateMatrixWorld( true );
			caps[ 0 ].a = { x: s.pos.x, y: s.pos.y + 0.3, z: s.pos.z }; caps[ 0 ].b = { x: s.pos.x, y: s.pos.y + Math.max( 0.35, s.eyeHeight - 0.35 ), z: s.pos.z };
			caps[ 1 ].a = caps[ 1 ].b = { x: s.pos.x, y: s.pos.y + s.eyeHeight, z: s.pos.z };

		},
		eyeWorld( target ) { return target.set( root.position.x, root.position.y + height, root.position.z ); },
		muzzleWorld( pos, dir ) { markerModel.muzzle.getWorldPosition( pos ); markerModel.muzzle.getWorldDirection( dir ).negate(); return pos; },
		hitCapsules() { return caps; },
		restFromWorld( part, point, dir ) {

			inv.copy( mesh.matrixWorld ).invert();
			const p = eye.copy( point ).applyMatrix4( inv ), n = f.set( p.x, 0, p.z ).normalize().clone();
			return { point: p.clone(), normal: n, dir: dir.clone().transformDirection( inv ) };

		},
	};

}
