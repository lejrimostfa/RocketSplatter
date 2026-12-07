// GPU time of a whole frame (scene pass, post, lens) at several lens settings, in one page.
// The lens setting changes the field of view, so a wider lens draws more of the level.
// Batches of each setting alternate on the same views, so a busy GPU loads them all alike.
//   node tools/perf/lensCost.mjs "http://localhost:5324/?supermarket" "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" 1600 900
// Prints JSON: per view and per lens, the median and best ms per frame, then the median over all views.
import { createRequire } from 'module';
const require = createRequire( import.meta.url );
const { chromium } = require( 'playwright-core' );
const [ url, exe, w = '1600', h = '900', lensList = '0.25,0.6,0.85' ] = process.argv.slice( 2 );
const lenses = lensList.split( ',' ).map( Number );
const browser = await chromium.launch( { executablePath: exe, headless: true, args: [ '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist' ] } );
const page = await browser.newPage( { viewport: { width: + w, height: + h } } );
await page.goto( url );
await page.waitForFunction( () => window.game?.ready, null, { timeout: 300000 } );
const out = await page.evaluate( async ( lenses ) => {
	const g = window.game, { renderer, post, bodycam, camera } = g, device = renderer.backend.device;
	g.start(); const S = { moveX: 0, moveZ: 0, yaw: g.input.state.yaw, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };
	g.script( () => ( { move: S, edges: {}, done: false } ) ); // the player stands, the bots hold still
	g.advance( 1 );
	renderer.setAnimationLoop( null ); // only the measured frames reach the GPU
	const setLens = ( l ) => { const f = post.setLens( l ).fov; bodycam.settings.fov = f; camera.fov = f; camera.updateProjectionMatrix(); };
	const draw = () => { renderer._nodes.nodeFrame.update(); post.pipeline.render(); };
	const batch = async ( n ) => { await device.queue.onSubmittedWorkDone(); const t0 = performance.now(); for ( let i = 0; i < n; i ++ ) draw(); await device.queue.onSubmittedWorkDone(); return ( performance.now() - t0 ) / n; };
	const med = ( a ) => { const s = [ ...a ].sort( ( x, y ) => x - y ); return s[ s.length >> 1 ]; };
	const views = [], y0 = S.yaw;
	for ( let v = 0; v < 6; v ++ ) {
		// Six headings from where the player stands, the view level.
		const yaw = y0 + v * Math.PI / 3;
		S.yaw = yaw;
		g.advance( 0.5 ); // the bodycam turns there
		const runs = Object.fromEntries( lenses.map( ( l ) => [ l, [] ] ) );
		for ( const l of lenses ) { setLens( l ); await batch( 10 ); } // warm: pipelines and culling for each width
		for ( let r = 0; r < 8; r ++ ) for ( const l of ( r % 2 ? [ ...lenses ].reverse() : lenses ) ) { setLens( l ); runs[ l ].push( await batch( 20 ) ); }
		views.push( { yaw: + yaw.toFixed( 2 ), ...Object.fromEntries( lenses.map( ( l ) => [ l, { med: + med( runs[ l ] ).toFixed( 2 ), best: + Math.min( ...runs[ l ] ).toFixed( 2 ) } ] ) ) } );
	}
	const overall = Object.fromEntries( lenses.map( ( l ) => [ l, + med( views.map( ( v ) => v[ l ].med ) ).toFixed( 2 ) ] ) );
	const diff = Object.fromEntries( lenses.map( ( l ) => [ l, + med( views.map( ( v ) => v[ l ].med - v[ lenses[ 0 ] ].med ) ).toFixed( 2 ) ] ) );
	return { views, overall, diffVsFirst: diff, fov: Object.fromEntries( lenses.map( ( l ) => [ l, + post.setLens( l ).fov.toFixed( 1 ) ] ) ), err: window.errorCount };
}, lenses );
console.log( JSON.stringify( { url, size: w + 'x' + h, ...out }, null, 1 ) );
await browser.close();
