// Faint wisps of dust that the wind pushes along the dry lane.
// A wisp is a long soft card that lies along the wind and turns around that
// axis to face the camera, so from the side it is a low streak and from
// above it is a flat smear. Its place and strength come from a small CPU
// pool (airPools.js), copied to the GPU each frame (10 cards). Very faint:
// it should be seen only by someone who looks for it.
// Event bus: none. airLife.js calls update() each frame.

import * as THREE from 'three/webgpu';
import { AirMaterial } from './airSprite.js';
import { float, vec2, vec3, vec4, attribute, varying, positionLocal, cameraProjectionMatrix, cameraViewMatrix, cameraPosition, mrt, output, cross, normalize, length, max, smoothstep, sin, dot } from 'three/tsl';

export const WISPS = {
	opacity: 0.22, // the strongest a wisp gets, in a gust
	dust: [ 0.66, 0.55, 0.42 ], // dry soil
	fade: [ 12, 20 ], // m, strong to gone
	near: [ 0.8, 2.2 ], // m, gone to strong: not a card in the face
};

export function createWisps( { wind, sunDir, pool, params = {} } ) {

	const P = { ...WISPS, ...params }, n = pool.count;
	const geo = new THREE.PlaneGeometry( 2, 2 );
	const pos = new THREE.InstancedBufferAttribute( new Float32Array( pool.data.length ), 4 ), shp = new THREE.InstancedBufferAttribute( new Float32Array( pool.shape.length ), 4 );
	pos.setUsage( THREE.DynamicDrawUsage ); shp.setUsage( THREE.DynamicDrawUsage );
	geo.setAttribute( 'aWisp', pos );
	geo.setAttribute( 'aShape', shp );
	const aW = attribute( 'aWisp', 'vec4' ), aS = attribute( 'aShape', 'vec4' );

	const c = aW.xyz, corner = positionLocal.xy;
	const axis = normalize( vec3( wind.uniforms.dir.x, 0, wind.uniforms.dir.y ) );
	const toCam = cameraPosition.sub( c );
	const side = cross( axis, toCam );
	// Seen along the wind the card is edge on: it thins out instead of blowing up.
	const sideN = side.div( max( length( side ), length( toCam ).mul( 0.3 ) ) );
	const world = c.add( axis.mul( corner.x.mul( aS.x ).mul( 0.5 ) ) ).add( sideN.mul( corner.y.mul( aS.y ).mul( 0.5 ) ) );

	const material = new AirMaterial( { transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide } );
	material.vertexNode = cameraProjectionMatrix.mul( cameraViewMatrix.mul( vec4( world, 1 ) ) );
	// The ground's normal, straight up, not the card's: the occlusion must not see it (airSprite.js).
	material.mrtNode = mrt( { output, normal: cameraViewMatrix.mul( vec4( 0, 1, 0, 0 ) ).xyz } );

	const dist = length( toCam );
	const range = float( 1 ).sub( smoothstep( P.fade[ 0 ], P.fade[ 1 ], dist ) ).mul( smoothstep( P.near[ 0 ], P.near[ 1 ], dist ) );
	const strength = varying( aW.w.mul( range ).mul( P.opacity ) );
	const uv = varying( corner ), seed = varying( aS.z );
	const disc = float( 1 ).sub( length( uv ).clamp( 0, 1 ) );
	// Streaks along the wind, slowly shifting.
	const streak = sin( uv.x.mul( 4.5 ).add( seed ).add( wind.uniforms.time.mul( 0.7 ) ).add( sin( uv.y.mul( 3 ).add( seed.mul( 2 ) ) ).mul( 1.8 ) ) ).mul( 0.3 ).add( 0.7 );
	const sunUp = smoothstep( - 0.05, 0.4, sunDir.y );
	material.colorNode = vec4( vec3( ...P.dust ).mul( sunUp.mul( 0.55 ).add( 0.45 ) ), disc.mul( disc ).mul( streak ).mul( strength ) );

	const mesh = new THREE.InstancedMesh( geo, material, n );
	mesh.frustumCulled = false;
	mesh.castShadow = false;
	mesh.receiveShadow = false;
	mesh.name = 'airWisps';
	mesh.renderOrder = 2;
	const m = new THREE.Matrix4();
	for ( let i = 0; i < n; i ++ ) mesh.setMatrixAt( i, m );

	return {
		mesh,
		update() {

			pos.array.set( pool.data ); shp.array.set( pool.shape );
			pos.needsUpdate = true; shp.needsUpdate = true;

		},
		dispose() { geo.dispose(); material.dispose(); },
	};

}
