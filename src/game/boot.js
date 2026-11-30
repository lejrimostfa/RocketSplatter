// The entry of the page.
// Title screen (no mode in the address): the part of the load that every
// mode shares starts at once, behind the title (prepare.js). When a mode
// is chosen the page is not reloaded: the address takes the mode, the
// loading screen comes back, and main.js builds only that place.
// A mode in the address (?match, ?range, ?village, ?temple, or a reload): the same
// two steps, one after the other.
// The keys 1 to 4 and a click on a card choose. The links of the cards
// still work on their own if this file fails to load.
// The loading screen shows a tank filling with paint balls (bootTank.js),
// from the steps the boot clock tells window.bootProgress (prepare.js).
// Event bus: none.

import { createLoadProgress, stepsFor, loadWeights, saveWeights } from './bootProgress.js';
import { createBootTank } from './bootTank.js';

export const MODES = [ 'match', 'range', 'village', 'temple' ];

const query = new URLSearchParams( location.search );

// The steps arrive from the start, the mode maybe later (the title): they
// are kept and replayed into the progress once the mode is known.
const heard = [];
let progress = null, tank = null, tick = 0;
window.bootProgress = ( name, t ) => { heard.push( [ name, t ] ); progress?.enter( name, t ); };
function showProgress( mode ) {

	progress = createLoadProgress( { steps: stepsFor( mode ), weights: loadWeights(), now: 0 } );
	for ( const [ name, t ] of heard ) progress.enter( name, t );
	tank = createBootTank( { parent: document.getElementById( 'boot' ) } );
	// A timer, not the display loop: it also runs between two long steps.
	const update = () => tank.set( progress.fraction( performance.now() ) );
	update();
	tick = setInterval( update, 100 );
	const done = window.bootDone;
	window.bootDone = () => { clearInterval( tick ); tank.set( 1 ); tank.stop(); saveWeights( window.bootTimes ?? [] ); done?.(); };

}
const fail = ( e ) => window.showError?.( 'RocketSplatter could not start.\n\n' + ( e?.stack ?? e ) );
// The code and the shared part load together. A failure waits for a choice to be shown.
const ready = Promise.all( [ import( './prepare.js' ), import( './main.js' ) ] ).then( ( [ P, M ] ) => P.prepare( { query } ).then( ( prepared ) => ( { prepared, play: M.play } ) ) );
ready.catch( () => {} );

let chosen = null;
async function choose( mode ) {

	if ( chosen ) return;
	chosen = mode;
	// The address says the mode, with the other options kept, so a reload comes back here.
	const keep = new URLSearchParams( query );
	for ( const m of MODES ) keep.delete( m );
	const rest = keep.toString().replace( /=(&|$)/g, '$1' );
	history.replaceState( null, '', '?' + mode + ( rest ? '&' + rest : '' ) );
	document.getElementById( 'title' ).style.display = 'none';
	document.getElementById( 'boot' ).style.display = 'flex';
	showProgress( mode );
	window.bootStep?.( window.bootTimes?.length ? 'Finishing the shared part' : 'Starting' );
	try {

		const { prepared, play } = await ready;
		prepared.clock.lap( 'After the choice' ); // the time spent reading the title is not counted
		await play( mode, prepared );

	} catch ( e ) { fail( e ); }

}

const inAddress = MODES.find( ( m ) => query.has( m ) );
if ( inAddress ) choose( inAddress );
else {

	for ( const a of document.querySelectorAll( '#title a.mode' ) ) a.addEventListener( 'click', ( e ) => { e.preventDefault(); choose( a.dataset.mode ); } );
	addEventListener( 'keydown', ( e ) => { const m = MODES[ Number( e.key ) - 1 ]; if ( m && ! chosen ) choose( m ); } );
	// The footer says how far the shared part is.
	const foot = document.querySelector( '#title footer' );
	const note = document.createElement( 'span' );
	note.className = 'ready';
	note.textContent = 'Getting the street and the field ready...';
	foot?.prepend( note, document.createElement( 'br' ) );
	ready.then( () => { note.textContent = 'Ready. Every mode now starts in a moment.'; }, () => { note.textContent = ''; } );

}
