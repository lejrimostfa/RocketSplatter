// Loads each mode headless, plays 4 s on the game clock and reports page errors.
//   node smoke.mjs [modes,comma]   (dev server on port 5324, or PORT=<n>; CHROME=<path> as in ../trailer/shoot.mjs)
import { createRequire } from 'module';
const require = createRequire( import.meta.url );
const { chromium } = require( 'playwright-core' );
const exe = process.env.CHROME ?? process.env.HOME + '/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const modes = ( process.argv[ 2 ] ?? 'match,village,supermarket,elements' ).split( ',' );
let bad = 0;
for ( const mode of modes ) {

	const b = await chromium.launch( { executablePath: exe, headless: true, args: [ '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist' ] } );
	const p = await b.newPage( { viewport: { width: 640, height: 360 } } );
	const errs = []; p.on( 'pageerror', ( e ) => errs.push( String( e ).slice( 0, 200 ) ) );
	await p.goto( `http://localhost:${ process.env.PORT ?? 5324 }/?${ mode }`, { waitUntil: 'load' } );
	await p.waitForFunction( () => window.game?.start, null, { timeout: 600000 } );
	const out = await p.evaluate( () => { game.start(); game.advance( 4 ); return { time: game.time, errors: window.errorCount ?? 0, first: window.firstError ?? null, bodies: game.players.length + ( game.staff?.members?.length ?? 0 ) }; } );
	console.log( mode, JSON.stringify( out ), errs.length ? 'ERR ' + errs.join( ' | ' ) : 'ok' );
	if ( errs.length || out.errors ) bad ++;
	await b.close();

}

process.exit( bad ? 1 : 0 );
