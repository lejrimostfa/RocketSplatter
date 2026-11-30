// Lookdev capture: the same six frames, rendered the same way every round.
//   node tools/lookdev/capture.mjs <round-name>
// Writes docs/lookdev/<round-name>/<frame>.jpg and frames.json. The frames
// are fixed in frames.mjs. Nothing moves but the camera: the rivals stand
// down while the script runs (main.js), nobody fires, and the clock is
// stepped by hand. So two rounds differ only by what the code changed.
// The critic prompt for a round is in critic.md (see README.md here).
import { mkdirSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { openGame, startClean, placeFrame, settle } from './session.mjs';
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
	await startClean( page );
	for ( const f of frames ) {

		await placeFrame( page, f );
		const steps = await settle( page );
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
