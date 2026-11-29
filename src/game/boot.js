// The entry of the page. With a mode in the address (?match, ?range or
// ?village) it loads the game, which builds that place. Without one the
// title screen of index.html stays up and nothing heavy is loaded.
// Event bus: none.

const query = new URLSearchParams( location.search );
export const MODES = [ 'match', 'range', 'village' ];

if ( MODES.some( ( m ) => query.has( m ) ) ) import( './main.js' ).catch( ( e ) => window.showError?.( 'RocketSplatter could not start.\n\n' + ( e.stack ?? e ) ) );
