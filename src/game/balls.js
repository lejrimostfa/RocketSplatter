// Paintballs in flight. One instanced mesh reads the ballistics pool every
// frame. A ball at 85 m/s crosses more than a metre between two frames, so
// each one is drawn as the streak a 1/120 s shutter would record: that is
// what makes the arc readable, as in real footage.
// Readability over strict size: a 17 mm ball is under a pixel past 15 m, so
// its drawn width gets help with distance. It still shrinks as it flies away,
// down to a floor of a few render pixels (ballSize.js).
// The shell is glossy gelatin. It is shaded by hand, not by the scene's
// lights: its own pigment, darker on the side turned from the sun, with a
// small highlight toward it. So the colour still tells whose ball it is,
// and full sun does not burn it to white.
// The colour is an instanced attribute of the geometry. It exists from the
// start: a colour buffer made at the first shot would come after the
// shaders are compiled, and every ball would be white.
// Event bus: none.

import * as THREE from 'three/webgpu';
import { attribute, normalWorld, positionWorld, cameraPosition, uniform, dot, max, mix, smoothstep, float, vec3 } from 'three/tsl';
import { BASE, ballWidthScale, pixelsPerRadian } from './ballSize.js';

const SHUTTER = 1 / 120;

// viewHeight: () => height of the picture in render pixels, for the floor on the drawn width.
export function createBalls( { scene, ballistics, sunDir = uniform( new THREE.Vector3( 0.4, 0.8, 0.3 ).normalize() ), viewHeight = () => globalThis.innerHeight || 1080 } ) {

	const pool = ballistics.projectiles, r = ballistics.params.diameter / 2;
	const geo = new THREE.SphereGeometry( r, 12, 8 );
	const tint = new THREE.InstancedBufferAttribute( new Float32Array( pool.length * 3 ).fill( 1 ), 3 );
	tint.setUsage( THREE.DynamicDrawUsage );
	geo.setAttribute( 'aTint', tint );
	const mat = new THREE.MeshBasicNodeMaterial();
	const n = normalWorld.normalize(), toEye = cameraPosition.sub( positionWorld ).normalize();
	const lit = smoothstep( - 0.55, 0.75, dot( n, sunDir ) ); // the shell shades itself
	const gloss = max( dot( n, sunDir.add( toEye ).normalize() ), 0 ).pow( 60 ).mul( 0.5 );
	const rim = float( 1 ).sub( max( dot( n, toEye ), 0 ) ).pow( 3 ).mul( 0.12 );
	mat.colorNode = attribute( 'aTint', 'vec3' ).mul( mix( float( 0.4 ), float( 0.95 ), lit ) ).add( vec3( gloss.add( rim ) ) );
	const mesh = new THREE.InstancedMesh( geo, mat, pool.length );
	mesh.frustumCulled = false;
	mesh.castShadow = false;
	const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), v = new THREE.Vector3(), z = new THREE.Vector3( 0, 0, 1 ), c = new THREE.Color();
	const hide = new THREE.Matrix4().makeScale( 0, 0, 0 );
	for ( let i = 0; i < pool.length; i ++ ) mesh.setMatrixAt( i, hide );
	scene.add( mesh );

	function update( camera ) {

		const ppr = camera ? pixelsPerRadian( camera.fov, viewHeight() ) : 0;
		for ( let i = 0; i < pool.length; i ++ ) {

			const b = pool[ i ];
			if ( ! b.alive ) { mesh.setMatrixAt( i, hide ); continue; }
			v.set( b.vel.x, b.vel.y, b.vel.z );
			const speed = v.length();
			q.setFromUnitVectors( z, v.divideScalar( speed || 1 ) );
			const len = Math.max( 1, speed * SHUTTER / ( 2 * r ) );
			p.set( b.pos.x, b.pos.y, b.pos.z );
			const wide = camera ? ballWidthScale( p.distanceTo( camera.position ), r, ppr ) : BASE;
			p.addScaledVector( v, - r * len * 0.5 );
			// Never shorter than wide: a slow ball far away stays a ball, not a flat disc.
			mesh.setMatrixAt( i, m.compose( p, q, s.set( wide, wide, Math.max( len, wide ) ) ) );
			c.set( b.color ).toArray( tint.array, i * 3 );

		}

		mesh.instanceMatrix.needsUpdate = true;
		tint.needsUpdate = true;

	}

	return { mesh, update };

}
