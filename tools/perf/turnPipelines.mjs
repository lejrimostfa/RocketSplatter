// Counts the render pipelines the game builds after its load: idle, at the start of a round, while the
// body turns once on the spot, in the other room, and at each walk from one room to the other.
// A pipeline built in play is a freeze. The count does not depend on the machine's load, the times do.
//   node tools/perf/turnPipelines.mjs "http://localhost:5323/?elements" "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
// Prints JSON: built and worst frame gap (ms) per phase, and `late`: each pipeline built after the load,
// with the pass that drew it and the object that wears the material.
import { createRequire } from 'module';
const require = createRequire( import.meta.url );
const { chromium } = require( 'playwright-core' );
const [ url, exe, mode = '' ] = process.argv.slice( 2 );
const browser = await chromium.launch( { executablePath: exe, headless: true, args: [ '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist' ] } );
const page = await browser.newPage( { viewport: { width: 1280, height: 720 } } );
await page.addInitScript( () => {
	Error.stackTraceLimit = 60;
	const L = window.__log = [];
	for ( const k of [ 'createRenderPipeline', 'createRenderPipelineAsync' ] ) { const o = GPUDevice.prototype[ k ]; GPUDevice.prototype[ k ] = function ( d ) { const ready = !! window.game?.ready; L.push( { t: performance.now(), k: k.length > 20 ? 'A' : 'S', label: d.label, ready, stack: ready ? new Error().stack.split( '\n' ).slice( 5 ).map( ( x ) => x.trim().split( ' ' )[ 1 ] ).filter( ( x ) => x && ! /^(Pipelines|NodeManager|NodeFrame|Animation|WebGPURenderer\._render|WebGPURenderer\.renderObject|new|http)/.test( x ) ).join( '<' ) : undefined } ); return o.call( this, d ); }; }
} );
const t0 = Date.now();
await page.goto( url );
await page.waitForFunction( () => window.game?.ready, null, { timeout: 300000 } );
const load = ( Date.now() - t0 ) / 1000;
const out = await page.evaluate( async ( mode ) => {
	const g = window.game, L = window.__log, raf = () => new Promise( ( r ) => requestAnimationFrame( r ) );
	const kindsOf = ( l ) => { const k = {}; for ( const e of l ) { const n = ( e.label || '?' ).replace( /_\d+$/, '' ).replace( 'renderPipeline_', '' ) + ':' + e.k; k[ n ] = ( k[ n ] || 0 ) + 1; } return k; };
	// Frames of the real loop for `ms`: the count of pipelines built and the longest gap between two frames.
	const watch = async ( ms ) => { const b = L.length, s = performance.now(); let last = s, worst = 0, n = 0; while ( performance.now() - s < ms ) { await raf(); const now = performance.now(); worst = Math.max( worst, now - last ); last = now; n ++; } return { built: L.length - b, worst: Math.round( worst ), fps: Math.round( n / ms * 1000 ), kinds: kindsOf( L.slice( b ) ) }; };
	const res = { atReady: L.length };
	res.idle = await watch( 2000 );
	if ( mode === 'uncull' ) { const culled = []; g.scene.traverse( ( o ) => { if ( o.frustumCulled ) { o.frustumCulled = false; culled.push( o ); } } ); res.uncull = await watch( 1500 ); for ( const o of culled ) o.frustumCulled = true; res.unculled = culled.length; }
	if ( mode !== 'nostart' ) g.start();
	res.start = await watch( 3000 );
	const y0 = g.input.state.yaw, turns = [];
	for ( let i = 1; i <= 12; i ++ ) { g.input.state.yaw = y0 + i * Math.PI / 6; const w = await watch( 700 ); turns.push( [ i * 30, w.built, w.worst ] ); }
	res.turns = turns; res.turnBuilt = turns.reduce( ( a, t ) => a + t[ 1 ], 0 ); res.turnWorst = Math.max( ...turns.map( ( t ) => t[ 2 ] ) );
	res.again = await watch( 1000 );
	// The other room: the body is put where a rival starts, and turns once.
	const b = g.players.find( ( p ) => p.id === 'bot1' )?.mover.state.pos;
	if ( b ) { g.you.mover.teleport( { x: b.x + 1, y: 0, z: b.z }, 0 ); const w0 = await watch( 1500 ); let built = w0.built, worst = w0.worst; const per = [ w0.built ]; for ( let i = 1; i <= 12; i ++ ) { g.input.state.yaw = i * Math.PI / 6; const w = await watch( 500 ); built += w.built; worst = Math.max( worst, w.worst ); per.push( w.built ); } res.gallery = { built, worst, per: per.join( ',' ) };
		// Back and forth, where the level has an ally to start from (Elements).
		const home = g.players.find( ( p ) => p.id === 'ally1' )?.mover.state.pos, hops = [];
		for ( let i = 0; home && i < 4; i ++ ) { const to = i % 2 === 0 ? home : b; g.you.mover.teleport( { x: to.x + 1, y: 0, z: to.z }, 0 ); const w = await watch( 1500 ); hops.push( ( i % 2 === 0 ? 'baths ' : 'gallery ' ) + w.built + '/' + w.worst + 'ms ' + JSON.stringify( w.kinds ) ); }
		res.hops = hops; }
	const late = L.slice( res.atReady ), by = {};
	const ids = new Map(); g.scene.traverse( ( o ) => { for ( const m of [].concat( o.material || [] ) ) { if ( ! ids.has( m.id ) ) ids.set( m.id, [] ); const path = []; for ( let q = o; q && path.length < 4; q = q.parent ) path.push( q.name || q.type ); ids.get( m.id ).push( path.join( '<' ) + ( o.visible ? '' : ' HIDDEN' ) + ( o.isInstancedMesh ? ' inst' : '' ) + ( o.isSkinnedMesh ? ' skin' : '' ) + ( o.isMesh && o.parent === g.scene ? ' ' + JSON.stringify( { geo: o.geometry.type, cull: o.frustumCulled, layers: o.layers.mask, pos: o.position.toArray().map( ( v ) => + v.toFixed( 1 ) ), r: + ( o.geometry.boundingSphere?.radius ?? - 1 ).toFixed( 1 ), c: o.geometry.boundingSphere?.center.toArray().map( ( v ) => + v.toFixed( 1 ) ), ud: Object.keys( o.userData ), tr: m.transparent, side: m.side, order: o.renderOrder, idx: g.scene.children.indexOf( o ), n: g.scene.children.length } ) : '' ) ); } } );
	res.late = late.map( ( e ) => { const id = + ( e.label || '' ).match( /_(\d+)$/ )?.[ 1 ]; const who = ids.get( id ) || []; return ( e.label || '?' ).replace( 'renderPipeline_', '' ) + ' ' + e.k + ' [' + e.stack + '] ' + who.length + 'x ' + who.slice( 0, 2 ).join( ' ; ' ); } );
	const pre = new Set( L.filter( ( e ) => ! e.ready ).map( ( e ) => e.label ) ), post = L.filter( ( e ) => e.ready );
	res.rebuilt = post.filter( ( e ) => pre.has( e.label ) ).length; res.fresh = post.length - res.rebuilt;
	res.err = window.errorCount;
	return res;
}, mode );
console.log( JSON.stringify( { url, load, ...out }, null, 1 ) );
await browser.close();
