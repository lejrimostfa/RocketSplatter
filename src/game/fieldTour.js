// A free camera over the outdoor field, without players: to look at the
// ground, the grass, the cover and their marks on their own.
// `window.tour` lets a headless driver stamp marks and move the camera.

import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createStage, measureFrame } from '../render/stage.js';
import { createDaylight } from '../render/sky.js';
import { Painter } from '../paint/paintLayer.js';
import { paintClock } from '../paint/applyPaint.js';
import { createBus } from '../core/bus.js';
import { buildColliders } from './field.js';
import { createGround } from './ground.js';
import { createGrass } from './grass.js';
import { createProps } from './props.js';
import { createMarks } from './marks.js';
import { createVisor } from './visor.js';
import { createPost } from './post.js';

try {

	const stage = await createStage( { fov: 60, near: 0.03, far: 260, maxPixelRatio: 1.25, toneMapping: THREE.NeutralToneMapping, exposure: 0.9 } );
	const { renderer, camera } = stage, scene = new THREE.Scene(), bus = createBus();
	const daylight = createDaylight( { renderer, scene, shadowRange: 15 } );
	daylight.set( { elevation: 55, azimuth: - 128 } );
	const painter = new Painter( renderer ), colliders = buildColliders();
	const ground = createGround( { scene, painter } );
	const grass = new URLSearchParams( location.search ).has( 'nograss' ) ? null : createGrass( { scene, layer: ground.layer, colliders } );
	const props = createProps( { scene, painter, colliders } );
	const marks = createMarks( { bus, painter, paintables: props.paintables, groundLayer: ground.layer } );
	camera.position.set( 3, 2.2, 9 );
	const controls = new OrbitControls( camera, renderer.domElement );
	controls.target.set( 0, 0.6, 3 );
	// ?post adds the mask, the visor and the lens, to look at them alone.
	const withPost = new URLSearchParams( location.search ).has( 'post' );
	const visor = withPost ? createVisor( { bus, painter, renderer, camera, playerId: 'you' } ) : null;
	const post = withPost ? createPost( { renderer, scene, camera, visorLayer: visor.layer, visorWater: visor.view } ) : null;
	const fake = { exertion: 0, speed: 0 };
	let time = 0, stepped = false;
	const frame = ( dt ) => {

		time += dt;
		props.update( dt ); painter.update( dt ); paintClock.now.value = painter.time; grass?.update( time );
		controls.update();
		camera.updateMatrixWorld();
		if ( post ) {

			visor.update( dt, fake );
			post.uniforms.fog.value = visor.state.fog;
			const sun = daylight.uniforms.sunDir.value, n = camera.position.clone().addScaledVector( sun, 50 ).project( camera );
			post.uniforms.sunUV.value.set( n.x * 0.5 + 0.5, 0.5 - n.y * 0.5 );
			post.uniforms.sunVis.value = n.z < 1 ? 1 : 0;
			post.render( dt );

		} else renderer.render( scene, camera );

	};
	const clock = new THREE.Clock();
	renderer.setAnimationLoop( () => { const dt = Math.min( clock.getDelta(), 0.05 ); if ( ! stepped ) frame( dt ); } );
	window.tour = { bus, painter, marks, props, ground, camera, controls, renderer, scene, daylight, visor, post, fake,
		advance( s = 1, dt = 1 / 60 ) { stepped = true; for ( let t = 0; t < s - 1e-9; t += dt ) frame( dt ); },
		look( pos, target ) { camera.position.fromArray( pos ); controls.target.fromArray( target ); },
		measure: ( o ) => measureFrame( renderer, () => renderer.render( scene, camera ), o ), ready: true };

} catch ( e ) {

	const el = document.getElementById( 'err' );
	el.style.display = 'block';
	el.textContent = String( e.stack ?? e );
	throw e;

}
