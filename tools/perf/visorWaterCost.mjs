// GPU time of the visor's water (game/visorWater*.js): the post pass with the drops and
// trails against the same pass with the fog alone, in one page, batches alternating.
// The drops are drawn into their target in every measured frame (view.draw( true )), as
// while drops run. pairDiff: the median of the differences of batches run one after the other.
//   node tools/perf/visorWaterCost.mjs "http://localhost:5324/?match" "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" 1600 900
// Prints JSON: per view, the median ms per frame of each and their difference, and the
// difference of the best batches, steadier when other work shares the GPU.
import { createRequire } from 'module';
const require = createRequire( import.meta.url );
const { chromium } = require( 'playwright-core' );
const [ url, exe, w = '1600', h = '900' ] = process.argv.slice( 2 );
const browser = await chromium.launch( { executablePath: exe, headless: true, args: [ '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist' ] } );
const page = await browser.newPage( { viewport: { width: + w, height: + h } } );
await page.goto( url );
await page.waitForFunction( () => window.game?.ready, null, { timeout: 300000 } );
const out = await page.evaluate( async () => {
	const g = window.game, { renderer, camera, scene, visor } = g, device = renderer.backend.device;
	g.start(); const S = { moveX: 0, moveZ: 0, yaw: g.input.state.yaw, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };
	g.script( () => ( { move: S, edges: {}, done: false } ) );
	// Out of breath for 25 s: fog at its cap, the drops at their count, some running.
	for ( let t = 0; t < 25; t ++ ) { g.you.mover.state.exertion = 1; g.advance( 1 ); }
	renderer.setAnimationLoop( null );
	const { createPost } = await import( '/src/game/post.js' );
	const withWater = g.post, fogOnly = createPost( { renderer, scene, camera, visorLayer: visor.layer } );
	for ( const k of [ 'fog', 'sunUV', 'sunVis' ] ) fogOnly.uniforms[ k ].value = withWater.uniforms[ k ].value;
	const draw = { water: () => { visor.view.draw( true ); withWater.pipeline.render(); }, fog: () => fogOnly.pipeline.render() };
	const frame = ( k ) => { renderer._nodes.nodeFrame.update(); draw[ k ](); };
	const batch = async ( k, n ) => { await device.queue.onSubmittedWorkDone(); const t0 = performance.now(); for ( let i = 0; i < n; i ++ ) frame( k ); await device.queue.onSubmittedWorkDone(); return ( performance.now() - t0 ) / n; };
	const med = ( a ) => { const s = [ ...a ].sort( ( x, y ) => x - y ); return s[ s.length >> 1 ]; };
	const views = [], y0 = S.yaw;
	for ( let v = 0; v < 4; v ++ ) {
		S.yaw = y0 + v * Math.PI / 2;
		g.you.mover.state.exertion = 1; g.advance( 0.5 );
		renderer.setAnimationLoop( null );
		for ( const k of [ 'water', 'fog' ] ) await batch( k, 10 );
		const runs = { water: [], fog: [] };
		for ( let r = 0; r < 30; r ++ ) for ( const k of r % 2 ? [ 'fog', 'water' ] : [ 'water', 'fog' ] ) runs[ k ].push( await batch( k, 20 ) );
		const best = ( a ) => Math.min( ...a );
		views.push( { water: + med( runs.water ).toFixed( 2 ), fog: + med( runs.fog ).toFixed( 2 ), diff: + ( med( runs.water ) - med( runs.fog ) ).toFixed( 3 ), bestDiff: + ( best( runs.water ) - best( runs.fog ) ).toFixed( 3 ), pairDiff: + med( runs.water.map( ( x, i ) => x - runs.fog[ i ] ) ).toFixed( 3 ), bestFog: + best( runs.fog ).toFixed( 2 ) } );
	}
	// The drop target alone, without the post pass.
	await device.queue.onSubmittedWorkDone();
	let t0 = performance.now();
	for ( let i = 0; i < 200; i ++ ) { renderer._nodes.nodeFrame.update(); visor.view.draw( true ); }
	await device.queue.onSubmittedWorkDone();
	const dropsOnly = ( performance.now() - t0 ) / 200;
	return { views, diff: + med( views.map( ( v ) => v.diff ) ).toFixed( 3 ), bestDiff: + med( views.map( ( v ) => v.bestDiff ) ).toFixed( 3 ), pairDiff: + med( views.map( ( v ) => v.pairDiff ) ).toFixed( 3 ), dropsOnly: + dropsOnly.toFixed( 3 ), drops: visor.water.state.drops.length, fog: + visor.water.state.fog.toFixed( 2 ), err: window.errorCount };
} );
console.log( JSON.stringify( { url, size: w + 'x' + h, ...out }, null, 1 ) );
await browser.close();
