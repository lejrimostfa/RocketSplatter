// Renderer setup shared by the proof page and the game.
// WebGPU first, WebGL2 with ?webgl. Reversed depth, as Infinitex asks
// (infinitex/camera RENDERER_OPTIONS): the camera may sit millimetres from a
// surface and still see 150 m away.
// Event bus: none. Emits nothing. Resize is handled here.

import * as THREE from 'three/webgpu';

export async function createStage( { container = document.body, fov = 70, near = 0.02, far = 200, maxPixelRatio = 1.5, toneMapping = THREE.AgXToneMapping, exposure = 1 } = {} ) {

	const params = new URLSearchParams( location.search );
	const renderer = new THREE.WebGPURenderer( {
		reversedDepthBuffer: true,
		antialias: ! params.has( 'noaa' ),
		forceWebGL: params.has( 'webgl' ),
	} );
	const ratio = Math.min( devicePixelRatio, + params.get( 'dpr' ) || maxPixelRatio );
	renderer.setPixelRatio( ratio );
	renderer.setSize( Math.max( innerWidth, 2 ), Math.max( innerHeight, 2 ) );
	renderer.toneMapping = toneMapping;
	renderer.toneMappingExposure = exposure;
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFSoftShadowMap;
	container.appendChild( renderer.domElement );
	await renderer.init();

	const camera = new THREE.PerspectiveCamera( fov, innerWidth / innerHeight, near, far );
	const onResize = () => {

		if ( innerWidth === 0 || innerHeight === 0 ) return; // a hidden tab
		camera.aspect = innerWidth / innerHeight;
		camera.updateProjectionMatrix();
		renderer.setSize( innerWidth, innerHeight );

	};
	addEventListener( 'resize', onResize );

	const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
	return { renderer, camera, backend, pixelRatio: ratio, dispose: () => removeEventListener( 'resize', onResize ) };

}

// Wall-clock GPU cost of one frame: `frames` renders between two
// onSubmittedWorkDone, the fastest of `batches`. requestAnimationFrame
// times are useless when another program uses the GPU (Infinitex CLAUDE.md).
export async function measureFrame( renderer, draw, { frames = 20, batches = 5 } = {} ) {

	const device = renderer.backend.device;
	if ( ! device ) return null;
	let best = Infinity;
	const all = [];
	for ( let b = 0; b < batches; b ++ ) {

		await device.queue.onSubmittedWorkDone();
		const t0 = performance.now();
		for ( let i = 0; i < frames; i ++ ) draw();
		await device.queue.onSubmittedWorkDone();
		const ms = ( performance.now() - t0 ) / frames;
		all.push( ms );
		best = Math.min( best, ms );

	}

	all.sort( ( a, b ) => a - b );
	return { best, median: all[ all.length >> 1 ], all };

}
