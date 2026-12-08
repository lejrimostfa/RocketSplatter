// Shoots trailer shots on the game clock: one page per mode, frames at 60 fps,
// real slow motion (a smaller sim step per frame), the game's sound rendered
// offline per shot from the logged bus events and camera poses.
//   node shoot.mjs shots.mjs outDir [ids,comma] [W] [H]
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
const require = createRequire( import.meta.url );
// DRY=1: no screenshots, keep existing frames, write only sound and events (fast).
const DRY = !! process.env.DRY;
const { chromium } = require( 'playwright-core' );
// PORT=<n> films another dev server (5324 by default). CHROME=<path> uses another Chrome build (the installed Google Chrome works).
// The system's Chrome: the Playwright Chromium cache is gone (docs/RELAY.md). CHROME names another one.
const exe = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [ shotsFile, outDir, onlyArg, Warg, Harg ] = process.argv.slice( 2 );
const W = Number( Warg ?? 1920 ), H = Number( Harg ?? 1080 ), FPS = 60;
const { shots, HELPERS } = await import( path.resolve( shotsFile ) );
const src = ( f ) => { if ( ! f ) return undefined; const x = f.toString(); return /^\w+\s*\(/.test( x ) && ! x.startsWith( 'function' ) ? 'function ' + x : x; };
const only = onlyArg && onlyArg !== 'all' ? new Set( onlyArg.split( ',' ) ) : null;
const todo = shots.filter( ( s ) => ! only || only.has( s.id ) );
const GROUP = { S10: 'run', S11: 'run', S12: 'run', S19: 'hit', S20a: 'hit', S20b: 'hit' };
const key = ( s ) => s.url === 'match' ? 'match|' + ( GROUP[ s.id ] ?? s.id ) : s.url;
const modes = [ ...new Set( todo.map( key ) ) ];
const launch = () => chromium.launch( { executablePath: exe, headless: true, args: [ '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required' ] } );
for ( const mk of modes ) for ( let attempt = 0; attempt < 3; attempt ++ ) {
	let failed = false;
	const b = await launch();
	const url = mk.split( '|' )[ 0 ];
	const p = await b.newPage( { viewport: { width: W, height: H } } );
	const errs = []; p.on( 'pageerror', ( e ) => errs.push( String( e ).slice( 0, 300 ) ) );
	await p.goto( `http://localhost:${ process.env.PORT ?? 5324 }/?` + url, { waitUntil: 'load' } );
	await p.waitForFunction( () => window.game?.start, null, { timeout: 600000 } );
	await p.evaluate( async ( helpers ) => {
		game.start(); game.advance( 4 );
		const cv = game.renderer.domElement;
		for ( const el of document.body.querySelectorAll( '*' ) ) if ( el !== cv && ! el.contains( cv ) ) el.style.visibility = 'hidden';
		window.film = { t: 0, events: [], poses: [] };
		// Every event the game's audio listens to (a shelf that falls, glass that breaks), and the range's targets.
		const AUDIO = [ ...( await import( '/src/audio/index.js' ) ).AUDIO_EVENTS, 'targetHit', 'targetFell' ];
		const emit = game.bus.emit.bind( game.bus );
		game.bus.emit = ( type, e ) => { if ( AUDIO.includes( type ) ) { try { film.events.push( { t: film.t, type, e: JSON.parse( JSON.stringify( e ?? {} ) ) } ); } catch ( x ) {} } return emit( type, e ); };
		window.F = eval( '(' + helpers + ')' )();
	}, HELPERS.toString() );
	for ( const s of todo.filter( ( q ) => key( q ) === mk ) ) try {
		const dir = path.join( outDir, s.id ); if ( ! DRY ) fs.rmSync( dir, { recursive: true, force: true } ); fs.mkdirSync( dir, { recursive: true } );
		const n = Math.round( s.dur * FPS ), t0 = Date.now();
		await p.evaluate( ( { setup, frame, speed, params } ) => {
			film.events = []; film.poses = []; film.t = 0; window.S = { params };
			window.__frame = eval( '(' + frame + ')' ); window.__speed = speed ? eval( '(' + speed + ')' ) : ( () => 1 );
			if ( setup ) eval( '(' + setup + ')' )( S );
		}, { setup: src( s.setup ), frame: src( s.frame ), speed: src( s.speed ), params: s.params ?? {} } );
		for ( let i = 0; i < n; i ++ ) {
			await p.evaluate( ( { i, n } ) => {
				const k = n > 1 ? i / ( n - 1 ) : 0, t = i / 60;
				film.t = t;
				const sp = __speed( k, t );
				__frame( S, k, t, sp );
				const dts = sp / 60;
				game.advance( dts, dts );
				film.poses.push( { t, pos: game.camera.position.toArray(), q: game.camera.quaternion.toArray() } );
			}, { i, n } );
			if ( ! DRY ) await p.screenshot( { path: path.join( dir, `f${ String( i ).padStart( 5, '0' ) }.jpg` ), type: 'jpeg', quality: 93 } );
		}
		const wav = await p.evaluate( async ( env ) => {
			const { createAudio } = await import( '/src/audio/index.js' );
			const SR = 48000, dur = film.t + 1 / 60 + 1.5;
			const ac = new OfflineAudioContext( 2, Math.ceil( SR * dur ), SR );
			const proxy = new Proxy( ac, { get( o, k ) { if ( k === 'state' ) return 'running'; if ( k === 'resume' ) return () => Promise.resolve(); const v = o[ k ]; return typeof v === 'function' ? v.bind( o ) : v; } } );
			const listeners = {}, bus = { on( t, f ) { ( listeners[ t ] ??= [] ).push( f ); return () => {}; }, emit( t, e ) { for ( const f of listeners[ t ] ?? [] ) f( e ); } };
			let tick = null; const si = window.setInterval;
			window.setInterval = ( f ) => { tick = f; return 0; };
			const audio = createAudio( { bus, localPlayerId: game.you.id, createContext: () => proxy, occlusion: () => 0 } );
			await audio.resume();
			window.setInterval = si;
			audio.setEnvironment( env );
			const fwd = new game.camera.position.constructor(), up = fwd.clone(), q = game.camera.quaternion.clone();
			let ei = 0;
			const poses = film.poses.concat( Array.from( { length: 90 }, ( _, j ) => ( { ...film.poses[ film.poses.length - 1 ], t: film.t + ( j + 1 ) / 60 } ) ) );
			for ( let i = 0; i < poses.length; i ++ ) {
				const pose = poses[ i ];
				ac.suspend( Math.max( 0.003, pose.t ) ).then( () => {
					q.fromArray( pose.q );
					audio.setListener( { x: pose.pos[ 0 ], y: pose.pos[ 1 ], z: pose.pos[ 2 ] }, fwd.set( 0, 0, - 1 ).applyQuaternion( q ), up.set( 0, 1, 0 ).applyQuaternion( q ) );
					while ( ei < film.events.length && film.events[ ei ].t <= pose.t + 1e-6 ) { const ev = film.events[ ei ++ ]; bus.emit( ev.type, ev.e ); }
					if ( i % 3 === 0 ) tick?.();
					ac.resume();
				} );
			}
			const buf = await ac.startRendering();
			const L = buf.getChannelData( 0 ), R = buf.getChannelData( 1 ), nn = buf.length;
			const out = new Float32Array( nn * 2 ); for ( let i = 0; i < nn; i ++ ) { out[ 2 * i ] = L[ i ]; out[ 2 * i + 1 ] = R[ i ]; }
			const bytes = new Uint8Array( out.buffer ); let s = '';
			for ( let i = 0; i < bytes.length; i += 32768 ) s += String.fromCharCode( ...bytes.subarray( i, i + 32768 ) );
			return { b64: btoa( s ), events: film.events.length, kinds: [ ...new Set( film.events.map( ( e ) => e.type ) ) ], hits: film.events.filter( ( e ) => e.type === 'paintballImpact' || e.type === 'targetHit' ).map( ( e ) => [ + e.t.toFixed( 2 ), e.e.shooterId, e.e.playerId ?? e.e.label ?? null, e.e.bodyPart ?? null, e.e.colliderId ?? null, e.e.outcome ?? null ] ) };
		}, s.env ?? 'outdoor' );
		fs.writeFileSync( path.join( dir, 'sound.f32' ), Buffer.from( wav.b64, 'base64' ) );
		fs.writeFileSync( path.join( dir, 'events.json' ), JSON.stringify( { events: wav.events, kinds: wav.kinds, hits: wav.hits, errs } ) );
		if ( process.env.HITS ) for ( const h of wav.hits ) console.log( '   hit', JSON.stringify( h ) );
		console.log( s.id, n, 'frames', ( ( Date.now() - t0 ) / 1000 ).toFixed( 0 ) + 's', 'events', wav.events, wav.kinds.join( ' ' ), errs.length ? 'ERR ' + errs.join( ' | ' ) : '' );
	} catch ( e ) { console.log( s.id, 'FAILED', String( e ).slice( 0, 160 ) ); failed = true; break; }
	await p.close().catch( () => {} );
	await b.close().catch( () => {} );
	if ( ! failed ) break;
	console.log( mk, 'retry', attempt + 1 );
}
