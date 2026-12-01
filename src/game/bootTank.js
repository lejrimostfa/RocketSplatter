// The loading tank on the page: a canvas in #boot, filled by
// bootTankDraw.js. Where the browser can hand a canvas to a worker
// (OffscreenCanvas), the tank runs in bootTankWorker.js: its balls and its
// percentage go on while the page's thread is busy building the game.
// Elsewhere it runs on the page, and pauses when the page is busy.
// Event bus: none. boot.js calls enter() for each step, done() and stop().

import { createLoadProgress } from './bootProgress.js';
import { runTank, pileSlots, TANK_SIZE } from './bootTankDraw.js';

const abs = ( t ) => performance.timeOrigin + t; // page time -> absolute ms

/**
 * @param {object} o
 * @param {HTMLElement} o.parent  where the tank goes
 * @param {string[]} o.steps  expected step keys (bootProgress.js stepsFor)
 * @param {object} o.weights  step key -> ms
 * @param {[ string, number ][]} [o.heard]  steps already opened, page times
 * @returns {{ enter( name: string|null, t: number ): void, done(): void, stop(): void, capacity: number, inWorker: boolean }}
 */
export function createBootTank( { parent, steps, weights, heard = [] } ) {

	const { W, H, TEXT } = TANK_SIZE;
	const canvas = document.createElement( 'canvas' ), dpr = Math.min( 2, devicePixelRatio || 1 );
	canvas.width = W * dpr; canvas.height = ( H + TEXT ) * dpr;
	canvas.style.cssText = `width:${ W }px;height:${ H + TEXT }px;margin:6px 0`;
	parent.append( canvas );
	const capacity = pileSlots().length;

	let worker = null;
	try {

		if ( canvas.transferControlToOffscreen && typeof Worker !== 'undefined' ) {

			worker = new Worker( new URL( './bootTankWorker.js', import.meta.url ), { type: 'module' } );
			const off = canvas.transferControlToOffscreen();
			worker.postMessage( { type: 'start', canvas: off, dpr, steps, weights, t0: abs( 0 ), heard: heard.map( ( [ n, t ] ) => [ n, abs( t ) ] ) }, [ off ] );

		}

	} catch { worker = null; }

	if ( worker ) {

		return {
			capacity, inWorker: true,
			enter( name, t ) { worker.postMessage( { type: 'enter', name, t: abs( t ) } ); },
			done() { worker.postMessage( { type: 'done' } ); },
			stop() { worker.postMessage( { type: 'stop' } ); },
		};

	}

	// On the page: the same picture, the same clock.
	const g = canvas.getContext( '2d' );
	g.scale( dpr, dpr );
	const progress = createLoadProgress( { steps, weights, now: 0 } );
	for ( const [ n, t ] of heard ) progress.enter( n, t );
	let finished = false;
	const loop = runTank( { g, now: () => performance.now(), schedule: requestAnimationFrame, fraction: ( t ) => ( finished ? 1 : progress.fraction( t ) ) } );
	return {
		capacity, inWorker: false,
		enter( name, t ) { progress.enter( name, t ); },
		done() { finished = true; },
		stop() { loop.stop(); },
	};

}
