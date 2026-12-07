// The patches of the elements mode on the floor (sim/groundEffects.js): a
// sheet of ice that shines, magma that glows and creeps, a green pad that
// pulses, a violet whirl under a column where gravity is inverted. One instanced disc, drawn just over the paint. Each patch fades in,
// and out over its last two seconds. The simulation owns the patches: this
// only draws what the bus says.
// Bus: listens to groundEffectStarted and groundEffectEnded. Emits nothing.

import * as THREE from 'three/webgpu';
import { colourOnly } from '../render/colourOnly.js';
import { attribute, uv, positionWorld, cameraPosition, uniform, float, vec2, vec3, mix, smoothstep, step, sin, length, max, mx_noise_float } from 'three/tsl';

const MAX = 48, COLUMNS = 8, KIND = { frost: 0, magma: 1, bounce: 2, gravity: 3 }, LIFT = 0.02;

export function createElementGround( { scene, bus, glow = 0.4, columnHeight = 8 } ) {

	const geo = new THREE.CircleGeometry( 1, 40 );
	geo.rotateX( - Math.PI / 2 );
	// kind, start, end, seed of each patch.
	const fx = new THREE.InstancedBufferAttribute( new Float32Array( MAX * 4 ), 4 );
	fx.setUsage( THREE.DynamicDrawUsage );
	geo.setAttribute( 'aFx', fx );
	const now = uniform( 0 ), gain = uniform( glow );

	const a = attribute( 'aFx', 'vec4' ), kind = a.x,
		r = length( uv().sub( 0.5 ) ).mul( 2 ), // 0 at the centre, 1 on the rim (positionLocal already holds the instance)
		w = positionWorld.xz.add( a.w );
	const life = smoothstep( a.y, a.y.add( 0.25 ), now ).mul( float( 1 ).sub( smoothstep( a.z.sub( 2 ), a.z, now ) ) );
	const ragged = mx_noise_float( vec3( w.mul( 2.2 ), a.w ) ).mul( 0.12 );
	const edge = float( 1 ).sub( smoothstep( 0.78, 0.97, r.add( ragged ) ) );
	const toEye = cameraPosition.sub( positionWorld ).normalize();
	// Ice: pale, with cracks, and a sheen that grows at a grazing eye.
	const cracks = smoothstep( 0.02, 0.0, mx_noise_float( vec3( w.mul( 3.5 ), 3 ) ).abs() );
	const graze = float( 1 ).sub( max( toEye.y, 0 ) ).pow( 3 );
	const ice = vec3( 0.62, 0.84, 1 ).mul( 0.45 ).add( vec3( cracks.mul( 0.5 ) ) ).add( vec3( 0.7, 0.9, 1 ).mul( graze ) );
	const iceA = float( 0.3 ).add( graze.mul( 0.4 ) ).add( cracks.mul( 0.3 ) );
	// Magma: a dark crust that drifts over a bright bed.
	const flow = mx_noise_float( vec3( w.mul( 2.6 ).add( vec2( now.mul( 0.12 ), now.mul( 0.07 ) ) ), now.mul( 0.25 ) ) );
	const hot = smoothstep( - 0.25, 0.35, flow.add( sin( now.mul( 2.4 ).add( a.w ) ).mul( 0.12 ) ) );
	const magma = mix( vec3( 0.16, 0.02, 0.01 ), vec3( 3.2, 0.85, 0.08 ), hot );
	// Bounce: rings that run outward.
	const rings = sin( r.mul( 16 ).sub( now.mul( 7 ) ) ).mul( 0.5 ).add( 0.5 ).pow( 2 );
	const pad = vec3( 0.12, 1.25, 0.3 ).mul( float( 0.45 ).add( rings.mul( 0.9 ) ) );
	// Gravity: rings that run inward, as if the floor were drawn up.
	const pull = sin( r.mul( 13 ).add( now.mul( 6 ) ) ).mul( 0.5 ).add( 0.5 ).pow( 2 );
	const whirl = vec3( 0.55, 0.28, 1.3 ).mul( float( 0.4 ).add( pull.mul( 0.9 ) ) );
	const isIce = float( 1 ).sub( step( 0.5, kind ) ), isGrav = step( 2.5, kind ), isPad = step( 1.5, kind ).sub( isGrav ), isMagma = float( 1 ).sub( isIce ).sub( isPad ).sub( isGrav );

	// Patch and column write colour only: the floor keeps its normal and motion (render/colourOnly.js).
	const mat = colourOnly( new THREE.MeshBasicNodeMaterial( { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: - 2, polygonOffsetUnits: - 2 } ) );
	mat.colorNode = ice.mul( isIce ).add( magma.mul( isMagma ) ).add( pad.mul( isPad ) ).add( whirl.mul( isGrav ) ).mul( gain );
	mat.opacityNode = iceA.mul( isIce ).add( isMagma.mul( 0.92 ) ).add( isPad.mul( float( 0.5 ).add( rings.mul( 0.25 ) ) ) ).add( isGrav.mul( float( 0.45 ).add( pull.mul( 0.3 ) ) ) ).mul( edge ).mul( life );

	const mesh = new THREE.InstancedMesh( geo, mat, MAX );
	mesh.frustumCulled = false; mesh.castShadow = false; mesh.renderOrder = 2;
	const hide = new THREE.Matrix4().makeScale( 0, 0, 0 ), m = new THREE.Matrix4();
	for ( let i = 0; i < MAX; i ++ ) mesh.setMatrixAt( i, hide );
	scene.add( mesh );

	// The column over a gravity patch: a faint violet tube with bands that rise, fading with height.
	const tube = new THREE.CylinderGeometry( 1, 1, 1, 28, 1, true );
	tube.translate( 0, 0.5, 0 );
	const tubeMat = colourOnly( new THREE.MeshBasicNodeMaterial( { transparent: true, depthWrite: false, side: THREE.DoubleSide } ) );
	const bands = sin( uv().y.mul( 26 ).sub( now.mul( 5 ) ) ).mul( 0.5 ).add( 0.5 );
	tubeMat.colorNode = vec3( 0.5, 0.25, 1.2 ).mul( gain );
	tubeMat.opacityNode = float( 1 ).sub( uv().y ).pow( 1.5 ).mul( float( 0.05 ).add( bands.mul( 0.1 ) ) );
	const tubes = new THREE.InstancedMesh( tube, tubeMat, COLUMNS );
	tubes.frustumCulled = false; tubes.castShadow = false; tubes.renderOrder = 3;
	const tubeOf = new Array( COLUMNS ).fill( null );

	for ( let i = 0; i < COLUMNS; i ++ ) tubes.setMatrixAt( i, hide );
	scene.add( tubes );

	const slots = new Array( MAX ).fill( null ); // patch id per instance
	const offs = [
		bus.on( 'groundEffectStarted', ( e ) => {

			let i = slots.indexOf( null );
			if ( i < 0 ) i = 0;
			slots[ i ] = e.id;
			mesh.setMatrixAt( i, m.makeScale( e.radius, 1, e.radius ).setPosition( e.point.x, e.point.y + LIFT, e.point.z ) );
			fx.setXYZW( i, KIND[ e.kind ] ?? 0, e.t, e.until, ( e.id * 7.31 ) % 50 );
			mesh.instanceMatrix.needsUpdate = true; fx.needsUpdate = true;
			if ( e.kind !== 'gravity' ) return;
			let k = tubeOf.indexOf( null );
			if ( k < 0 ) k = 0;
			tubeOf[ k ] = e.id;
			tubes.setMatrixAt( k, m.makeScale( e.radius, columnHeight, e.radius ).setPosition( e.point.x, e.point.y, e.point.z ) );
			tubes.instanceMatrix.needsUpdate = true;

		} ),
		bus.on( 'groundEffectEnded', ( e ) => {

			const k = tubeOf.indexOf( e.id );
			if ( k >= 0 ) { tubeOf[ k ] = null; tubes.setMatrixAt( k, hide ); tubes.instanceMatrix.needsUpdate = true; }
			const i = slots.indexOf( e.id );
			if ( i < 0 ) return;
			slots[ i ] = null;
			mesh.setMatrixAt( i, hide );
			mesh.instanceMatrix.needsUpdate = true;

		} ),
	];

	return {
		mesh, gain,
		/** t: the clock the patches were stamped with (the ballistics' clock). */
		update( t ) { now.value = t; },
		dispose() { for ( const off of offs ) off(); mesh.removeFromParent(); tubes.removeFromParent(); geo.dispose(); mat.dispose(); tube.dispose(); tubeMat.dispose(); },
	};

}
