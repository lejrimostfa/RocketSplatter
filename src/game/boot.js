// The entry of the page.
// Title screen (no mode in the address): the part of the load that every
// mode shares starts at once, behind the title (prepare.js). When a mode
// is chosen the page is not reloaded: the address takes the mode, the
// loading screen comes back, and main.js builds only that place.
// A mode in the address (?match, ?range, ?village, ?temple, or a reload): the same
// two steps, one after the other.
// The keys 1 to 4 and a click on a card choose. The links of the cards
// still work on their own if this file fails to load.
// Event bus: none.

export const MODES = [ 'match', 'range', 'village', 'temple' ];

const query = new URLSearchParams( location.search );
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
