// Paintballs in flight. One instanced mesh reads the ballistics pool every
// frame. A ball at 85 m/s crosses more than a metre between two frames, so
// each one is drawn as the streak a 1/120 s shutter would record: that is
// what makes the arc readable, as in real footage.
// Readability over strict size: a 17 mm ball is under a pixel past 15 m, so
// its drawn width never goes below about ten pixels, and its shell is drawn
// unlit, in its own pigment, so the colour tells whose ball it is.
// Event bus: none.

import * as THREE from 'three/webgpu';

const SHUTTER = 1 / 120, MIN_ANGLE = 0.005, BASE = 1.8; // radians of half width, and the size up close

export function createBalls( { scene, ballistics } ) {

	const pool = ballistics.projectiles, r = ballistics.params.diameter / 2;
	const mesh = new THREE.InstancedMesh( new THREE.SphereGeometry( r, 10, 8 ), new THREE.MeshBasicNodeMaterial(), pool.length );
	mesh.frustumCulled = false;
	mesh.castShadow = false;
	const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), v = new THREE.Vector3(), z = new THREE.Vector3( 0, 0, 1 ), c = new THREE.Color();
	const hide = new THREE.Matrix4().makeScale( 0, 0, 0 );
	// The colour buffer must exist before the shaders are compiled, which is
	// before the first ball flies. Without it the material is built with no
	// instance colour and every ball is drawn white.
	for ( let i = 0; i < pool.length; i ++ ) { mesh.setMatrixAt( i, hide ); mesh.setColorAt( i, c.set( 0xffffff ) ); }
	scene.add( mesh );

	function update( camera ) {

		for ( let i = 0; i < pool.length; i ++ ) {

			const b = pool[ i ];
			if ( ! b.alive ) { mesh.setMatrixAt( i, hide ); continue; }
			v.set( b.vel.x, b.vel.y, b.vel.z );
			const speed = v.length();
			q.setFromUnitVectors( z, v.divideScalar( speed || 1 ) );
			const len = Math.max( 1, speed * SHUTTER / ( 2 * r ) );
			p.set( b.pos.x, b.pos.y, b.pos.z );
			const wide = Math.max( BASE, camera ? p.distanceTo( camera.position ) * MIN_ANGLE / r : BASE );
			p.addScaledVector( v, - r * len * 0.5 );
			mesh.setMatrixAt( i, m.compose( p, q, s.set( wide, wide, len ) ) );
			// Unlit and at full pigment: brighter would wash out to white.
			mesh.setColorAt( i, c.set( b.color ).multiplyScalar( 0.95 ) );

		}

		mesh.instanceMatrix.needsUpdate = true;
		if ( mesh.instanceColor ) mesh.instanceColor.needsUpdate = true;

	}

	return { mesh, update };

}
