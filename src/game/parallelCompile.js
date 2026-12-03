// The load's shader compile, in parallel.
//
// A pipeline built by a draw is built on the spot, and the GPU takes them one after the other. On the
// first load after a change of shaders nothing is cached, and the temple's 370 pipelines took 146 s.
// renderer.compileAsync asks for them all at once and the GPU builds them side by side: 54 s.
// The compile runs as the post's scene pass draws (its target, its outputs, its layers), or the
// pipelines would match no frame (infinitex demo/warmup.js, compileEverything).
//
// primePass( { scene, post, renderer } )                 one draw of the empty scene: the pass sets its targets up
// compileInParallel( { renderer, scene, camera, pass } ) resolves when the pipelines of what is visible are ready
// Event bus: none. Called behind the loading screen (main.js, templeView.js warm).

import { ShadowNode } from 'three/webgpu';
import { compileEverything } from 'infinitex/demo/warmup.js';

// The pass builds its targets on its first draw, with their formats. A compile before it built
// pipelines for other formats.
export async function primePass( { scene, post, renderer } ) {

	// What holds a light stays: the list of visible lights is part of every lit shader's key.
	const lit = ( o ) => { let found = false; o.traverse( ( c ) => { if ( c.isLight ) found = true; } ); return found; };
	const shown = scene.children.filter( ( o ) => o.visible && ! lit( o ) );
	for ( const o of shown ) o.visible = false;
	post.render( 0 );
	for ( const o of shown ) o.visible = true;
	await renderer.backend.device?.queue.onSubmittedWorkDone();

}

// A failure is not fatal: the draws that follow build what is missing, one by one as before.
// three r187 leaves the pass's outputs (MRT) set on the renderer when the compile ends. The frame's last
// quad, drawn to the canvas, was then built for those outputs and failed. So the state is put back.
export function compileInParallel( { renderer, scene, camera, pass } ) {

	const target = renderer.getRenderTarget(), mrt = renderer.getMRT();
	return compileEverything( { renderer, scene, camera, pass } )
		.catch( ( e ) => console.warn( 'The parallel shader compile failed, the first draws build the shaders', e ) )
		.then( () => { renderer.setRenderTarget( target ); renderer.setMRT( mrt ); } );

}

// The shadow maps' pipelines.
//
// three r187 does not draw a shadow map during a compile (ShadowNode.updateBefore returns at once), so
// their pipelines were built by the first real frame, one after the other: 20 to 63 a level, 8 to 14 s
// on a cold load. Here each shadow map is compiled as ShadowNode.updateShadow draws it (its target, its
// camera, the shadow material over every caster), through renderer.compileAsync.
//
// One thing the compile does not keep: for each caster three writes the caster's own nodes (position,
// alpha, side) on the one shadow material, draws, and puts them back. A compile only queues the caster
// and builds it later, when the material is back to plain. So what the material held when the caster
// was queued is kept with it, and set again while it is built.
//
// watchShadows( renderer ) before the scene's compile: -> { nodes } the shadow nodes that compile met
// compileShadows( { renderer, scene, camera, nodes } ) after it: resolves when their pipelines are ready
// Uses private parts of three r187. If one is missing nothing is compiled here, and the frames build
// the shadows as before.


const KEPT = [ 'colorNode', 'depthNode', 'positionNode', '_alphaTest', 'alphaMap', 'displacementMap', 'displacementScale', 'displacementBias', 'transparent' ];
const pick = ( m ) => Object.fromEntries( KEPT.map( ( k ) => [ k, m[ k ] ] ) );

export function watchShadows( renderer ) {

	const nodes = new Set(), own = ShadowNode.prototype.updateBefore;
	ShadowNode.prototype.updateBefore = function ( frame ) {

		if ( frame.renderer === renderer && renderer._precompilationState !== null ) nodes.add( this );
		return own.call( this, frame );

	};
	return { nodes, stop() { ShadowNode.prototype.updateBefore = own; } };

}

// Each queued caster is built with the shadow material as it was when queued. Set once per renderer.
function keepShadowState( renderer ) {

	if ( renderer._shadowCompileState ) return;
	renderer._shadowCompileState = true;
	const begin = renderer._beginPreCompile, finish = renderer._finishPreCompile;
	renderer._beginPreCompile = function ( state ) {

		begin.call( this, state );
		const kept = state.item?.shadowState;
		if ( ! kept || kept.plain ) return; // already set: three begins an item again without ending it
		kept.plain = pick( state.item.material );
		Object.assign( state.item.material, kept.values );
		kept.source = this._currentSourceMaterial;
		this._currentSourceMaterial = kept.caster;
		// three reads the nodes of a material again, for its key, only while it is the scene's override.
		state.item.scene.overrideMaterial = state.item.material;

	};
	renderer._finishPreCompile = function () {

		const kept = this._precompilationState?.item?.shadowState;
		if ( kept?.plain ) {

			Object.assign( this._precompilationState.item.material, kept.plain );
			this._currentSourceMaterial = kept.source;
			this._precompilationState.item.scene.overrideMaterial = kept.override; // the scene's own, noted when the caster was queued
			kept.plain = null;

		}

		finish.call( this );

	};

}

export async function compileShadows( { renderer, scene, camera, nodes } ) {

	const usable = [ '_beginPreCompile', '_finishPreCompile', '_createObjectPipeline', 'renderObject' ].every( ( k ) => typeof renderer[ k ] === 'function' );
	if ( ! usable ) return;
	keepShadowState( renderer );
	for ( const node of nodes ) {

		const light = node.light, shadow = node.shadow || light?.shadow;
		if ( ! node.shadowMap || ! shadow || ! light.castShadow || ! light.visible ) continue;
		const override = node.getShadowMaterial(), cast = node.getShadowRenderObjectFunction( renderer, shadow );
		const was = { target: renderer.getRenderTarget(), mrt: renderer.getMRT(), override: scene.overrideMaterial, background: scene.background, backgroundNode: scene.backgroundNode, mask: shadow.camera.layers.mask, hasOwn: Object.hasOwn( renderer, 'renderObject' ), renderObject: renderer.renderObject, create: renderer._createObjectPipeline };
		const culled = [];
		scene.traverse( ( o ) => { if ( o.frustumCulled ) { culled.push( o ); o.frustumCulled = false; } } );
		let done = null, inside = false;
		try {

			// As ShadowNode.updateShadow sets the draw up.
			if ( ( shadow.camera.layers.mask & 0xFFFFFFFE ) === 0 ) shadow.camera.layers.mask = camera.layers.mask;
			shadow.updateMatrices( light );
			node.shadowMap.setSize( shadow.mapSize.width, shadow.mapSize.height, node.shadowMap.depth );
			scene.overrideMaterial = override; scene.background = null; scene.backgroundNode = null;
			renderer.setRenderTarget( node.shadowMap ); renderer.setMRT( null );
			// compileAsync projects with renderer.renderObject: the shadow's own function goes first (it keeps the casters).
			renderer.renderObject = function ( ...args ) { if ( inside ) return was.renderObject.apply( this, args ); inside = true; try { cast( ...args ); } finally { inside = false; } };
			renderer._createObjectPipeline = function ( object, material, ...rest ) {

				const queue = this._compilationPromises, n = queue?.length;
				was.create.call( this, object, material, ...rest );
				if ( queue && queue.length > n && material === override ) queue[ n ].shadowState = { values: pick( material ), caster: this._currentSourceMaterial, override: was.override, plain: null, source: null };

			};
			// Synchronous up to its first await: the projection, and the start of the first caster's build. The state
			// is put back right after, so a caster's build must not read the scene's override here (it is ours).
			done = renderer.compileAsync( scene, shadow.camera );

		} catch ( e ) {

			console.warn( 'The parallel compile of a shadow map failed, the first frame builds it', e );

		} finally {

			if ( was.hasOwn ) renderer.renderObject = was.renderObject; else delete renderer.renderObject;
			renderer._createObjectPipeline = was.create;
			scene.overrideMaterial = was.override; scene.background = was.background; scene.backgroundNode = was.backgroundNode;
			shadow.camera.layers.mask = was.mask;
			renderer.setRenderTarget( was.target ); renderer.setMRT( was.mrt );
			for ( const o of culled ) o.frustumCulled = true;

		}

		await done?.catch( ( e ) => console.warn( 'The parallel compile of a shadow map failed, the first frame builds it', e ) );
		renderer.setRenderTarget( was.target ); renderer.setMRT( was.mrt );

	}

}
