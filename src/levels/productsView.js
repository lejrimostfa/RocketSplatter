// Draws the goods of levels/products.js: one instanced box per pack, one
// draw call for the whole shop. A pack's colour comes from its hue, darker
// than full, with a paler label band across the middle. Packs on a shelf
// are placed once; the frame only moves the ones that fell.
// Event bus: none. The runtime calls update() after products.step().

import * as THREE from 'three/webgpu';
import { float, positionLocal, smoothstep, abs, mix } from 'three/tsl';
import { packRGB } from './products.js';

export function createProductsView( { scene, products } ) {

	const { packs } = products;
	const mat = new THREE.MeshStandardNodeMaterial( { roughness: 0.55 } );
	// The instance colour multiplies this: 1, and a paler band at mid height (the label).
	const band = smoothstep( 0.16, 0.12, abs( positionLocal.y ) );
	mat.colorNode = mix( float( 1 ), float( 1.7 ), band ).toVec3();
	const mesh = new THREE.InstancedMesh( new THREE.BoxGeometry( 1, 1, 1 ), mat, packs.length );
	mesh.name = 'products';
	mesh.castShadow = mesh.receiveShadow = true;
	mesh.frustumCulled = false;
	mesh.instanceMatrix.setUsage( THREE.DynamicDrawUsage );
	const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();

	const place = ( k ) => {

		e.set( k.rx, k.yaw + k.ry, k.rz, 'YXZ' );
		mesh.setMatrixAt( k.id, m4.compose( p.set( k.x, k.y, k.z ), q.setFromEuler( e ), s.set( ...k.size ) ) );

	};

	for ( const k of packs ) {

		place( k );
		mesh.setColorAt( k.id, c.setRGB( ...packRGB( k ) ) );

	}

	scene.add( mesh );
	let moving = false;

	return {

		mesh,

		/** One frame: the packs that fell move. `all`: place every pack again (a new round). */
		update( all = false ) {

			if ( ! all && ! products.loose && ! moving ) return;
			for ( const k of packs ) if ( all || k.state !== 'shelf' ) place( k );
			mesh.instanceMatrix.needsUpdate = true;
			moving = products.loose > 0; // one more pass after the last one comes to rest

		},

		dispose() { mesh.removeFromParent(); mesh.geometry.dispose(); mat.dispose(); },

	};

}
