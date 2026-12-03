// Times a load, cold or warm, and each render pipeline of it.
// The GPU keeps compiled shaders, so a second load is 2 to 3 times faster than the first one after a change
// of shaders. With a salt, every fragment shader gets one live line that changes with the salt: the cache
// misses and the load is cold, each time, with no cache to delete.
//   node tools/perf/coldLoad.mjs "http://localhost:5323/?elements" "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" $RANDOM
//   salt 0 (or none): a warm load. Add &serial to the address for the shaders built by the frames alone.
// Prints JSON: load (s), pipes (sync: built on the spot, one after the other; async: built side by side),
// late (built after the load: a freeze in play), top and syncBy (where the time went), buckets (pipelines
// done and main thread busy, per 5 s). Compare two builds in alternation, never one then the other.
import { createRequire } from 'module';
const require = createRequire( import.meta.url );
const { chromium } = require( 'playwright-core' );
const [ url, exe, salt = '0' ] = process.argv.slice( 2 );
const browser = await chromium.launch( { executablePath: exe, headless: true, args: [ '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist' ] } );
const page = await browser.newPage( { viewport: { width: 1280, height: 720 } } );
await page.addInitScript( ( salt ) => {
	window.__long = []; new PerformanceObserver( ( l ) => { for ( const e of l.getEntries() ) window.__long.push( [ e.startTime, e.duration ] ); } ).observe( { entryTypes: [ 'longtask' ] } );
	const P = window.__pipes = [], info = new WeakMap(); let nMod = 0, salted = 0, last = null;
	const csm = GPUDevice.prototype.createShaderModule;
	GPUDevice.prototype.createShaderModule = function ( d ) {
		let code = d.code;
		if ( salt && /@fragment\s*fn main\s*\(/.test( code ) ) {
			const at = code.indexOf( '@fragment' ); let i = code.indexOf( '(', code.indexOf( 'fn main', at ) ), depth = 0; do { const c = code[ i ++ ]; if ( c === '(' ) depth ++; else if ( c === ')' ) depth --; } while ( depth > 0 ); const open = code.indexOf( '{', i );
			const head = code.slice( at, open ), m = head.match( /@builtin\( ?position ?\) (\w+)/ );
			let h = head, name = m?.[ 1 ];
			if ( ! name ) { name = 'saltPos'; h = head.replace( /fn main\(\s*/, ( s ) => s + '@builtin( position ) saltPos : vec4<f32>' + ( /fn main\(\s*\)/.test( head ) ? ' ' : ', ' ) ); }
			code = code.slice( 0, at ) + h + `{\n\tif ( ${ name }.x > ${ 3.0e9 + salt * 1000 }.0 ) { discard; }\n` + code.slice( open + 1 );
			salted ++;
		}
		const mod = csm.call( this, { ...d, code } ); info.set( mod, { id: nMod ++, len: code.length } ); window.__salted = salted; return mod;
	};
	for ( const k of [ 'createRenderPipeline', 'createRenderPipelineAsync' ] ) { const o = GPUDevice.prototype[ k ]; GPUDevice.prototype[ k ] = function ( d ) { const e = { t: performance.now(), k: k.length > 20 ? 'A' : 'S', label: d.label, f: info.get( d.fragment?.module ), v: info.get( d.vertex.module ), ready: !! window.game?.ready }; P.push( e ); last = e; const r = o.call( this, d ); if ( e.k === 'A' ) r.then( () => { e.done = performance.now(); }, () => { e.done = - 1; } ); return r; }; }
	const pop = GPUDevice.prototype.popErrorScope;
	GPUDevice.prototype.popErrorScope = function () { const e = last; last = null; const p = pop.call( this ); if ( e && e.k === 'S' ) p.then( ( err ) => { e.done = performance.now(); if ( err ) e.err = err.message.slice( 0, 200 ); } ); return p; };
}, + salt );
const errs = []; page.on( 'console', ( m ) => { const t = m.text(); if ( m.type() === 'error' ) errs.push( t.slice( 0, 700 ) ); if ( /Load times/.test( t ) ) console.log( t ); } );
const t0 = Date.now();
await page.goto( url );
await page.waitForFunction( () => window.game?.ready, null, { timeout: 600000 } );
const load = ( Date.now() - t0 ) / 1000;
const out = await page.evaluate( () => {
	const P = window.__pipes.filter( ( e ) => e.done > 0 ).sort( ( a, b ) => a.done - b.done );
	// Sync pipelines finish one after the other on the GPU side: a pipeline's own time is the gap since the one before finished, or since it was asked.
	let prev = 0; for ( const e of P ) { e.own = e.done - Math.max( prev, e.t ); prev = e.done; }
	const sum = P.reduce( ( a, e ) => a + e.own, 0 );
	const byF = {}; for ( const e of P ) { const k = e.f ? e.f.id + ':' + e.f.len : 'none'; ( byF[ k ] ||= { n: 0, ms: 0 } ); byF[ k ].n ++; byF[ k ].ms += e.own; }
	return { pipes: window.__pipes.length, sync: window.__pipes.filter( ( e ) => e.k === 'S' ).length, async: window.__pipes.filter( ( e ) => e.k === 'A' ).length, late: window.__pipes.filter( ( e ) => e.ready ).length, salted: window.__salted, sumOwn: Math.round( sum / 1000 ), errors: window.__pipes.filter( ( e ) => e.err ).map( ( e ) => e.err ).slice( 0, 3 ),
		top: P.slice().sort( ( a, b ) => b.own - a.own ).slice( 0, 12 ).map( ( e ) => Math.round( e.own ) + 'ms ' + e.k + ' f' + ( e.f?.id ) + ':' + e.f?.len + ' v' + e.v?.len + ' ' + ( e.label || '' ).slice( 0, 40 ) ),
		byFragment: Object.entries( byF ).sort( ( a, b ) => b[ 1 ].ms - a[ 1 ].ms ).slice( 0, 12 ).map( ( [ k, v ] ) => k + ' x' + v.n + ' ' + Math.round( v.ms ) + 'ms' ),
		longTaskS: Math.round( window.__long.reduce( ( a, e ) => a + e[ 1 ], 0 ) / 1000 ), asyncSumS: Math.round( P.filter( ( e ) => e.k === 'A' ).reduce( ( a, e ) => a + e.done - e.t, 0 ) / 1000 ), buckets: ( () => { const b = []; for ( let t = 0; t < P[ P.length - 1 ].done; t += 5000 ) b.push( P.filter( ( e ) => e.done >= t && e.done < t + 5000 ).length + '/' + Math.round( window.__long.filter( ( e ) => e[ 0 ] >= t && e[ 0 ] < t + 5000 ).reduce( ( a, e ) => a + e[ 1 ], 0 ) / 50 ) + '%' ); return b.join( ' ' ); } )(), syncBy: Object.entries( window.__pipes.filter( ( e ) => e.k === 'S' ).reduce( ( a, e ) => { const k = ( e.label || '?' ).replace( 'renderPipeline_', '' ).replace( /_\d+$/, '' ); ( a[ k ] ||= [ 0, 0 ] ); a[ k ][ 0 ] ++; a[ k ][ 1 ] += e.own || 0; return a; }, {} ) ).sort( ( a, b ) => b[ 1 ][ 1 ] - a[ 1 ][ 1 ] ).slice( 0, 6 ).map( ( [ k, v ] ) => k + ' x' + v[ 0 ] + ' ' + Math.round( v[ 1 ] ) + 'ms' ), syncMs: Math.round( P.filter( ( e ) => e.k === 'S' ).reduce( ( a, e ) => a + e.own, 0 ) ), span: [ Math.round( P[ 0 ].t ), Math.round( P[ P.length - 1 ].done ) ], hist: [ 50, 200, 500, 1000, 1e9 ].map( ( lim, i, a ) => P.filter( ( e ) => e.own < lim && e.own >= ( a[ i - 1 ] || 0 ) ).length ), err: window.errorCount };
} );
console.log( JSON.stringify( { url, salt, load, ...out, consoleErrors: errs.slice( 0, 12 ) }, null, 1 ) );
await browser.close();
