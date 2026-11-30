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

/** Starts the round and hides everything but the canvas (HUD, settings, links). */
export const startClean = ( page ) => page.evaluate( () => {

	window.game.start();
	for ( const e of document.body.querySelectorAll( '*' ) ) if ( e.tagName !== 'CANVAS' && ! e.querySelector( 'canvas' ) ) e.style.visibility = 'hidden';

} );

/** Puts the player, the view and the other players where frame `f` says (frames.mjs). */
export const placeFrame = ( page, f ) => page.evaluate( ( f ) => {

	const g = window.game, you = g.you;
	for ( const [ id, p ] of Object.entries( f.place ?? {} ) ) g.players.find( ( q ) => q.id === id ).mover.teleport( { x: p.x, y: 0, z: p.z }, p.yaw ?? 0 );
	// Yaw from a target point, or from the sun's direction.
	let yaw = f.yaw ?? 0, at = f.lookAt;
	if ( f.lookAtSun ) {

		let sun = null;
		g.scene.traverse( ( o ) => { if ( o.isDirectionalLight && ! sun ) sun = o; } );
		const d = sun.position.clone().sub( sun.target.position );
		at = { x: f.eye.x + d.x, z: f.eye.z + d.z };

	}

	if ( at ) yaw = Math.atan2( - ( at.x - f.eye.x ), - ( at.z - f.eye.z ) );
	you.mover.teleport( { x: f.eye.x, y: 0, z: f.eye.z }, yaw );
	you.aim.yaw = yaw; you.aim.pitch = f.pitch ?? 0; you.bodyYaw = yaw;
	g.bodycam.aim.reset();
	const move = { moveX: 0, moveZ: 0, yaw, pitch: f.pitch ?? 0, sprint: false, crouch: !! f.crouch, prone: false, lean: 0, slide: false, vault: false };
	g.script( () => ( { move, edges: {}, done: false } ) );

}, f );

/**
 * Steps the game until the body, the exposure and the temporal filters
 * settle, then renders once. The meter is read back from the GPU about once
 * a second here, and the exposure opens slowly. So it steps until two
 * readings in a row agree and the exposure has reached what they ask for
 * (post.js render()). With auto exposure off, a fixed 3 s. Returns the steps.
 */
export async function settle( page ) {

	const auto = await page.evaluate( () => window.game.post.settings.autoExposure );
	let readings = [], steps = 0;
	for ( ; steps < 200; steps ++ ) {

		await page.evaluate( () => window.game.advance( 0.2 ) );
		await page.waitForTimeout( 120 );
		if ( ! auto ) { if ( steps >= 15 ) break; continue; }
		const m = await page.evaluate( () => { const p = window.game.post; return { measured: p.measured, exposure: p.exposure, key: p.settings.exposureKey }; } );
		if ( m.measured !== readings.at( - 1 ) ) readings.push( m.measured );
		const want = Math.min( 3.6, Math.max( 0.6, m.key / m.measured ) );
		const agree = readings.length >= 3 && Math.abs( readings.at( - 1 ) / readings.at( - 2 ) - 1 ) < 0.02;
		if ( steps >= 15 && agree && Math.abs( m.exposure / want - 1 ) < 0.004 ) break;

	}

	await page.evaluate( () => window.game.post.render( 0 ) );
	await page.waitForTimeout( 300 );
	return steps;

}
