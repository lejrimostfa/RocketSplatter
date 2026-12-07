// The temple's picture: the infinitex demo's own post (infinitex
// src/camera/post.js), as its rooms have it, in place of the game's bodycam
// post (post.js). One pipeline:
//   scene   colour, normals, velocity; GTAO read inside the lighting (lit)
//   taa     TRAA, as the demo
//   grade   bloom, contrast, split tone, vignette: the settings of the room
//           in view (each builder's look.grade), switched by useRoom()
// ACES tone mapping and the room's exposure (2.6 the baths, 2.2 the gallery),
// as the demo's stage sets them. No lens, no visor, no auto exposure.
//
// It answers what main.js asks of the game's post (render, focusAt,
// setLens, toScreen, uniforms, settings, exposure), so the frame loop is the
// same in every mode. The game's post object `base` keeps the lens state the
// bodycam reads; its pipeline is never drawn.
//
// createTemplePost( { renderer, scene, camera, base } ) -> post, plus useRoom( look )
// Event bus: none. templeView.js calls useRoom() when the room in view changes.

import * as THREE from 'three/webgpu';
import { createPost } from 'infinitex/src/camera/post.js';
import { GRADE_DEFAULTS } from 'infinitex/src/camera/grade.js';
import { opaqueShadows } from 'infinitex/src/camera/shadows.js';
import { HAIR_LAYER } from 'infinitex/src/core/hair3d.js';
import { OUTSIDE_LAYER } from '../render/layers.js';
import { blendByMaterial } from '../render/colourOnly.js';

export function createTemplePost( { renderer, scene, camera, base } ) {

	opaqueShadows( renderer ); // shadow shaders without the matters' colour graph, as the demo's kit
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	// Built with the default grade: its bloom pass exists (strength above 0), each room sets the values.
	const ix = createPost( renderer, scene, camera, { lit: true, taa: ! new URLSearchParams( location.search ).has( 'notaa' ), grade: {} } );
	// A transparent material may keep the normal and motion under it (render/colourOnly.js): a halo's
	// clear corners stamped their normal on the floor and the occlusion drew a dark square.
	blendByMaterial( ix.scenePass.getMRT() );
	// The infinitex scene pass draws every layer but the hair's. The game hides the player's own head
	// from the eye on OUTSIDE_LAYER (render/layers.js): without this, sighting (G) put the eye inside
	// the mask, black over the screen. The pass follows the camera's OUTSIDE bit (a spectator sees it).
	const layers = new THREE.Layers();
	layers.enableAll(); layers.disable( HAIR_LAYER );
	ix.scenePass.setLayers( layers );
	const followLayers = () => { if ( camera.layers.isEnabled( OUTSIDE_LAYER ) ) layers.enable( OUTSIDE_LAYER ); else layers.disable( OUTSIDE_LAYER ); };
	let focus = 12, graded = null;

	function useRoom( look ) {

		renderer.toneMappingExposure = look.exposure;
		// Only when it changes: useGrade() sets the pipeline's output again, and its passes were then built again.
		if ( graded !== !! look.grade ) ix.useGrade( graded = !! look.grade );
		if ( ! look.grade ) return;
		for ( const [ k, v ] of Object.entries( { ...GRADE_DEFAULTS, ...look.grade } ) ) {

			const u = ix.grade.uniforms[ k ];
			if ( ! u ) continue;
			if ( Array.isArray( v ) ) u.value.set( ...v ); else u.value = v;

		}

	}

	return {
		pipeline: ix.pipeline, scenePass: ix.scenePass, uniforms: base.uniforms, settings: base.settings, useRoom, ix,
		// The AO strength is the one control left to the debug panel (main.js).
		light: { aoNode: ix.aoPass, uniforms: { ao: ix.strength }, options: {} },
		setLens: ( lens ) => base.setLens( lens ),
		// No distortion: a point of the scene lands where the camera projects it.
		toScreen: ( x, y, out = { x: 0, y: 0 } ) => { out.x = x; out.y = y; return out; },
		focusAt( d ) { focus = d; },
		render() {

			followLayers();
			ix.update( focus ); // the AO radius follows the distance looked at
			// The frame goes to the canvas. The pipeline draws its last quad into the renderer's current
			// target, and a room's reflection probe (infinitex thermes/probe.js) can leave its cube target
			// current at load. Then every frame went into the cube and the canvas kept one old picture.
			renderer.setRenderTarget( null );
			ix.render();

		},
		get exposure() { return renderer.toneMappingExposure; }, get measured() { return 0; }, get focus() { return focus; },
	};

}
