// How far the load is, from 0 to 1, for the loading tank (bootTank.js).
// The load is a list of named steps (prepare.js and main.js open them
// through the boot clock). Each step weighs the time it took on the last
// load in this browser, or a guess the first time. A finished step counts
// whole. The running step creeps up with its elapsed time, so a long
// shader compile still moves, and stops just short of its end until the
// next step opens. The fraction never goes back.
// Event bus: none. boot.js feeds it from window.bootProgress (prepare.js).

const KEY = 'rocketsplatter.bootTimes';

// Milliseconds, a first guess for a browser that never loaded the game.
export const DEFAULT_WEIGHTS = {
	'Loading the page and the code': 800,
	'Starting the renderer': 600,
	'Loading the grounds and the wood': 1500,
	'Loading the bodies': 1500,
	'Compiling the shaders every mode shares': 6000,
	'Building the street': 1500,
	'Building the field': 1500,
	'Building the temple': 1500,
	'Building the players': 1000,
	'Compiling shaders': 5000,
	'Lighting the temple': 2000,
	'First frame': 500,
};

/** A step name without its detail in brackets: "Compiling shaders (WebGPU)" -> "Compiling shaders". */
export const stepKey = ( name ) => name.replace( /\s*\(.*\)\s*$/, '' );

/** The steps of a load of this mode, in order. 'After the choice' is the wait on the title: not counted. */
export function stepsFor( mode ) {

	const build = mode === 'village' ? 'Building the street' : mode === 'temple' ? 'Building the temple' : 'Building the field';
	return [
		'Loading the page and the code', 'Starting the renderer', 'Loading the grounds and the wood', 'Loading the bodies',
		'Compiling the shaders every mode shares', build, 'Building the players', 'Compiling shaders',
		...( mode === 'temple' ? [ 'Lighting the temple' ] : [] ), 'First frame',
	];

}

/**
 * @param {object} o
 * @param {string[]} o.steps  expected step keys, in order
 * @param {object} [o.weights]  key -> ms
 * @param {number} [o.now]  time of the first step's start, ms
 */
export function createLoadProgress( { steps, weights = DEFAULT_WEIGHTS, now = 0 } ) {

	const w = ( k ) => Math.max( 50, weights[ k ] ?? DEFAULT_WEIGHTS[ k ] ?? 1000 );
	const plan = [ ...steps ];
	const done = new Set();
	let current = plan[ 0 ] ?? null, since = now, shown = 0;
	const total = () => plan.reduce( ( s, k ) => s + w( k ), 0 );

	return {
		/** A new step opens (name may carry a detail in brackets). null: the load is over. */
		enter( name, t ) {

			if ( current ) done.add( current );
			current = name == null ? null : stepKey( name );
			since = t;
			if ( current === 'After the choice' ) current = null; // the wait on the title weighs nothing
			else if ( current && ! plan.includes( current ) ) plan.push( current );

		},
		/** 0 to 1 at time t. */
		fraction( t ) {

			let ms = 0;
			for ( const k of plan ) if ( done.has( k ) ) ms += w( k );
			if ( current ) {

				const W = w( current ), e = Math.max( 0, t - since );
				// Linear to 90 % of the step at its expected end, then slower and slower.
				ms += W * ( e < W ? 0.9 * e / W : 0.9 + 0.09 * ( 1 - Math.exp( - ( e - W ) / W ) ) );

			}

			if ( current == null && done.size && ! plan.some( ( k ) => ! done.has( k ) ) ) ms = total();
			shown = Math.max( shown, Math.min( 1, ms / total() ) );
			return shown;

		},
	};

}

/** The weights remembered from the last load in this browser. */
export function loadWeights() {

	try { return { ...DEFAULT_WEIGHTS, ...JSON.parse( localStorage.getItem( KEY ) || '{}' ) }; } catch { return { ...DEFAULT_WEIGHTS }; }

}

/** Keeps the measured times ([name, ms] pairs of window.bootTimes) for the next load. */
export function saveWeights( times ) {

	try {

		const old = loadWeights(), next = { ...old };
		for ( const [ name, ms ] of times ) { const k = stepKey( name ); if ( k !== 'After the choice' ) next[ k ] = Math.round( ms ); }
		localStorage.setItem( KEY, JSON.stringify( next ) );

	} catch { /* private mode: the guesses stay */ }

}
