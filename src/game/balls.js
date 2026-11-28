// Paintballs in flight. One instanced mesh reads the ballistics pool every
// frame. A ball at 85 m/s crosses more than a metre between two frames, so
// each one is drawn as the streak a 1/500 s shutter would record: that is
// what makes the arc readable, as in real footage.
// Event bus: none.

import * as THREE from 'three/webgpu';

const SHUTTER = 1 / 500;

export function createBalls( { scene, ballistics } ) {

	const pool = ballistics.projectiles, r = ballistics.params.diameter / 2;
	const mesh = new THREE.InstancedMesh( new THREE.SphereGeometry( r, 10, 8 ), new THREE.MeshStandardNodeMaterial( { roughness: 0.28 } ), pool.length );
	mesh.frustumCulled = false;
	mesh.castShadow = false;
	const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), v = new THREE.Vector3(), z = new THREE.Vector3( 0, 0, 1 ), c = new THREE.Color();
	const hide = new THREE.Matrix4().makeScale( 0, 0, 0 );
	scene.add( mesh );

	function update() {

		for ( let i = 0; i < pool.length; i ++ ) {

			const b = pool[ i ];
			if ( ! b.alive ) { mesh.setMatrixAt( i, hide ); continue; }
			v.set( b.vel.x, b.vel.y, b.vel.z );
			const speed = v.length();
			q.setFromUnitVectors( z, v.divideScalar( speed || 1 ) );
			const len = Math.max( 1, speed * SHUTTER / ( 2 * r ) );
			p.set( b.pos.x, b.pos.y, b.pos.z ).addScaledVector( v, - r * len * 0.5 );
			mesh.setMatrixAt( i, m.compose( p, q, s.set( 1, 1, len ) ) );
			mesh.setColorAt( i, c.set( b.color ) );

		}

		mesh.instanceMatrix.needsUpdate = true;
		if ( mesh.instanceColor ) mesh.instanceColor.needsUpdate = true;

	}

	return { mesh, update };

}
