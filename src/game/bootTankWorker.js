// The loading tank in a worker: it draws on the page's canvas through an
// OffscreenCanvas and works out the load fraction on its own clock, so the
// balls keep falling and the percentage keeps creeping while the page's
// thread is blocked (building and compiling the game take long, unbroken
// stretches of it). The page only tells it when a step opens.
// Times are absolute (performance.timeOrigin + now): a worker's clock
// starts at another origin than the page's.
// Messages in:  start { canvas, dpr, steps, weights, heard: [ [ name, t ] ] }
//               enter { name, t }   done {}   stop {}
// Event bus: none (a worker has no bus). bootTank.js talks to it.

import { createLoadProgress } from './bootProgress.js';
import { runTank } from './bootTankDraw.js';

const now = () => performance.timeOrigin + performance.now();
const schedule = ( f ) => ( self.requestAnimationFrame ? self.requestAnimationFrame( f ) : setTimeout( f, 16 ) );
let progress = null, loop = null, finished = false;

self.onmessage = ( { data: m } ) => {

	if ( m.type === 'start' ) {

		const g = m.canvas.getContext( '2d' );
		g.scale( m.dpr, m.dpr );
		progress = createLoadProgress( { steps: m.steps, weights: m.weights, now: m.t0 } );
		for ( const [ name, t ] of m.heard ) progress.enter( name, t );
		loop = runTank( { g, now, schedule, fraction: ( t ) => ( finished ? 1 : progress.fraction( t ) ) } );

	} else if ( m.type === 'enter' ) progress?.enter( m.name, m.t );
	else if ( m.type === 'done' ) finished = true;
	else if ( m.type === 'stop' ) { loop?.stop(); self.close(); }

};
