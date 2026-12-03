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
