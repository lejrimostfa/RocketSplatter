// Opens the game in headless Chrome with the GPU, served by its own Vite
// server, and waits until `window.game` is ready. Used by capture.mjs and
// probe.mjs. Headless Chrome needs these flags for WebGPU on a Mac.
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { readdirSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const ROOT = new URL( '../../', import.meta.url ).pathname;

function chrome() {

	if ( process.env.CHROME ) return process.env.CHROME;
	const cache = join( homedir(), 'Library/Caches/ms-playwright' );
	const dirs = existsSync( cache ) ? readdirSync( cache ).filter( ( d ) => d.startsWith( 'chromium-' ) ).sort().reverse() : [];
	for ( const d of dirs ) {

		const exe = join( cache, d, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing' );
		if ( existsSync( exe ) ) return exe;

	}

	throw new Error( 'No Chromium found. Set CHROME to a Chrome binary.' );

}

/** { page, server, browser, close } for the game in `mode` (match, range, village). */
export async function openGame( mode = 'match', { width = 1280, height = 720, extra = '' } = {} ) {

	const server = await createServer( { root: ROOT, logLevel: 'error', server: { port: 0, strictPort: false } } );
	await server.listen();
	const url = server.resolvedUrls.local[ 0 ];
	const browser = await chromium.launch( { executablePath: chrome(), headless: true, args: [ '--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist' ] } );
	const page = await browser.newPage( { viewport: { width, height } } );
	const errors = [];
	page.on( 'pageerror', ( e ) => errors.push( String( e ) ) );
	await page.goto( `${ url }?${ mode }${ extra }` );
	await page.waitForFunction( () => window.game?.ready, null, { timeout: 180000 } );
	const close = async () => { await browser.close(); await server.close(); };
	return { page, server, browser, close, errors };

}
