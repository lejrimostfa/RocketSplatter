// Lookdev capture: the same six frames, rendered the same way every round.
//   node tools/lookdev/capture.mjs <round-name>
// Writes docs/lookdev/<round-name>/<frame>.jpg and frames.json. The frames
// are fixed in frames.mjs. Nothing moves but the camera: the rivals stand
// down while the script runs (main.js), nobody fires, and the clock is
// stepped by hand. So two rounds differ only by what the code changed.
// The critic prompt for a round is in critic.md (see README.md here).
import { mkdirSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { openGame } from './session.mjs';
import { FRAMES } from './frames.mjs';

const round = process.argv[ 2 ];
if ( ! round ) { console.error( 'usage: node tools/lookdev/capture.mjs <round-name>' ); process.exit( 1 ); }
const only = process.argv[ 3 ]?.split( ',' );
const out = new URL( `../../docs/lookdev/${ round }/`, import.meta.url ).pathname;
mkdirSync( out, { recursive: true } );

const byMode = {};
for ( const f of FRAMES ) if ( ! only || only.includes( f.id ) ) ( byMode[ f.mode ] ??= [] ).push( f );

const log = [];
for ( const [ mode, frames ] of Object.entries( byMode ) ) {

	const { page, close, errors } = await openGame( mode );
	await page.evaluate( () => {

		window.game.start();
		// A clean feed: everything but the canvas is hidden (HUD, settings, links).
		for ( const e of document.body.querySelectorAll( '*' ) ) if ( e.tagName !== 'CANVAS' && ! e.querySelector( 'canvas' ) ) e.style.visibility = 'hidden';

	} );
	for ( const f of frames ) {

		await page.evaluate( ( f ) => {

			const g = window.game, you = g.you;
			for ( const [ id, p ] of Object.entries( f.place ?? {} ) ) {

				const pl = g.players.find( ( q ) => q.id === id );
				pl.mover.teleport( { x: p.x, y: 0, z: p.z }, p.yaw ?? 0 );

			}

			// Yaw from a target point, or from the sun's direction.
			let yaw = f.yaw ?? 0;
			const at = f.lookAt ?? ( f.lookAtSun ? ( () => {

				let sun = null;
				g.scene.traverse( ( o ) => { if ( o.isDirectionalLight && ! sun ) sun = o; } );
				const d = sun.position.clone().sub( sun.target.position );
				return { x: f.eye.x + d.x, z: f.eye.z + d.z };

			} )() : null );
			if ( at ) yaw = Math.atan2( - ( at.x - f.eye.x ), - ( at.z - f.eye.z ) );
			you.mover.teleport( { x: f.eye.x, y: 0, z: f.eye.z }, yaw );
			you.aim.yaw = yaw; you.aim.pitch = f.pitch ?? 0; you.bodyYaw = yaw;
			g.bodycam.aim.reset();
			const move = { moveX: 0, moveZ: 0, yaw, pitch: f.pitch ?? 0, sprint: false, crouch: !! f.crouch, prone: false, lean: 0, slide: false, vault: false };
			g.script( () => ( { move, edges: {}, done: false } ) );

		}, f );
		// Settle the body, the exposure (read back from the GPU every few
		// frames, so give it real time too) and the temporal filters.
		// The meter is read back from the GPU about once a second here, and the
		// exposure opens slowly. So step until two readings in a row agree and
		// the exposure has reached what they ask for (post.js, render()).
		let readings = [], steps = 0;
		for ( ; steps < 200; steps ++ ) {

			await page.evaluate( () => window.game.advance( 0.2 ) );
			await page.waitForTimeout( 120 );
			const m = await page.evaluate( () => { const p = window.game.post; return { measured: p.measured, exposure: p.exposure, key: p.settings.exposureKey }; } );
			if ( m.measured !== readings.at( - 1 ) ) readings.push( m.measured );
			const want = Math.min( 3.6, Math.max( 0.6, m.key / m.measured ) );
			const agree = readings.length >= 3 && Math.abs( readings.at( - 1 ) / readings.at( - 2 ) - 1 ) < 0.02;
			if ( steps >= 15 && agree && Math.abs( m.exposure / want - 1 ) < 0.004 ) break;

		}
		await page.evaluate( () => window.game.post.render( 0 ) );
		await page.waitForTimeout( 300 );
		const file = `${ out }${ f.id }.jpg`;
		await page.screenshot( { path: file, type: 'jpeg', quality: 90 } );
		const exposure = await page.evaluate( () => window.game.post.exposure );
		log.push( { id: f.id, mode, exposure: + exposure.toFixed( 3 ), steps } );
		console.log( `${ f.id }  exposure ${ exposure.toFixed( 2 ) } after ${ steps } steps` );

	}

	if ( errors.length ) console.warn( `${ mode }: ${ errors.length } page errors, first: ${ errors[ 0 ] }` );
	await close();

}

const commit = execSync( 'git rev-parse --short HEAD' ).toString().trim();
const dirty = execSync( 'git status --porcelain src' ).toString().trim().length > 0;
writeFileSync( `${ out }frames.json`, JSON.stringify( { round, commit, dirty, date: new Date().toISOString(), frames: log }, null, 1 ) );
console.log( `wrote ${ out }` );
