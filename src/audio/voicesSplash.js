// What happens to the ball itself at an impact, on top of the surface's
// own sound (voicesImpact.js):
//   splat       it breaks. The shell pops, the paint slaps out and squelches,
//               a spray hisses, droplets patter down. Richer when faster,
//               different every time.
//   ricochet    it bounces off a hard face: a tick, then the whine of a ball
//               tumbling away, in the ball's own pitch (mixWhizz.js), and a
//               second skip.
//   bounceSoft  it bounces off soft ground: a dull double thud, no whine.
// Each recipe is ( ac, dest, when, params, kit ) => end time. mixMove.js
// chooses them for paintballImpact. engine.js plays them.

import { burst, jitter, tone } from './voicesKit.js';
import { whizzTimbre } from './mixWhizz.js';

const max = Math.max;
const clamp = ( x, a, b ) => Math.min( b, Math.max( a, x ) );

/** Wet layer of a break. */
export function splat( ac, dest, when, p, kit ) {

	const s = clamp( ( p.speed || 70 ) / 80, 0.5, 1.25 ), k = jitter( kit, 0.85, 1.18 );
	// The shell pops.
	let end = burst( ac, kit, dest, when, { type: 'highpass', freq: 2600, decay: 0.0025, gain: 0.7 * s } );
	end = max( end, tone( ac, dest, when, { freq: 1900 * k, freqEnd: 650 * k, sweep: 0.012, decay: 0.006, gain: 0.25 } ) );
	// The paint slaps out: a wet band falling fast, with weight under it.
	end = max( end, burst( ac, kit, dest, when + 0.001, { type: 'bandpass', freq: 1500 * k, q: 2.5, attack: 0.002, decay: 0.03, gain: 1.6 * s, sweepTo: 260 * k, sweep: 0.07 } ) );
	end = max( end, burst( ac, kit, dest, when, { type: 'lowpass', freq: 520, decay: 0.032, gain: 0.8 * s } ) );
	end = max( end, tone( ac, dest, when, { freq: 100 * k, freqEnd: 52, sweep: 0.06, decay: 0.045, gain: 0.55 * s } ) );
	// The spray hisses.
	end = max( end, burst( ac, kit, dest, when + 0.006, { type: 'highpass', freq: 4500, attack: 0.006, decay: 0.03, gain: 0.28 * s } ) );
	end = max( end, burst( ac, kit, dest, when + 0.004, { type: 'bandpass', freq: 2400, q: 0.8, attack: 0.004, decay: 0.02, gain: 0.3 * s } ) );
	// Droplets patter down: small rising plips, fewer and quieter later.
	const n = 5 + Math.round( 4 * kit.rand() * s );
	for ( let i = 0; i < n; i ++ ) {

		const t = when + 0.035 + 0.25 * kit.rand() ** 1.6, f = jitter( kit, 900, 2600 ), g = 0.11 * ( 1 - 0.6 * i / n ) * s;
		end = max( end, tone( ac, dest, t, { freq: f, freqEnd: f * 1.7, sweep: 0.01, decay: 0.007, gain: g } ) );
		end = max( end, burst( ac, kit, dest, t, { type: 'bandpass', freq: f * 2, q: 3, decay: 0.002, gain: g * 0.8 } ) );

	}

	return end;

}

/** Dry layer of a bounce: the ball skips off a hard face. */
export function skip( ac, dest, when, p, kit ) {

	const t = when + jitter( kit, 0.03, 0.07 );
	let end = burst( ac, kit, dest, t, { type: 'bandpass', freq: jitter( kit, 3000, 4000 ), q: 2, decay: 0.004, gain: 0.6 } );
	end = max( end, burst( ac, kit, dest, t + jitter( kit, 0.08, 0.14 ), { type: 'bandpass', freq: 3500, q: 2, decay: 0.003, gain: 0.25 } ) );
	return end;

}

/** A ball glancing off a hard face and tumbling away, whining in its own pitch. */
export function ricochet( ac, dest, when, p, kit ) {

	const T = Number.isFinite( p.seed ) ? whizzTimbre( p.seed ) : { tone: jitter( kit, 2200, 3600 ), flutter: 30 };
	const s = clamp( ( p.speed || 40 ) / 60, 0.3, 1.2 ), f = T.tone * 0.85, len = 0.12 + 0.1 * s;
	// The tick of the glance.
	let end = burst( ac, kit, dest, when, { type: 'highpass', freq: 3500, decay: 0.003, gain: 0.5 } );
	// The whine, falling, with the wobble of the tumble.
	const o = ac.createOscillator();
	o.type = 'triangle';
	o.frequency.setValueAtTime( f * 1.15, when + 0.004 );
	o.frequency.exponentialRampToValueAtTime( f * 0.45, when + 0.004 + len );
	const wob = ac.createOscillator(), wobDepth = ac.createGain();
	wob.frequency.value = T.flutter * 0.8;
	wobDepth.gain.value = f * 0.05;
	wob.connect( wobDepth );
	wobDepth.connect( o.frequency );
	const g = ac.createGain();
	g.gain.value = 0;
	g.gain.setValueAtTime( 0, when + 0.004 );
	g.gain.linearRampToValueAtTime( 0.32 * s, when + 0.012 );
	g.gain.exponentialRampToValueAtTime( 0.0001, when + 0.004 + len );
	o.connect( g );
	g.connect( dest );
	for ( const x of [ o, wob ] ) { x.start( when ); x.stop( when + 0.02 + len ); }
	end = max( end, when + 0.02 + len );
	// The air it drags, falling with it.
	end = max( end, burst( ac, kit, dest, when + 0.004, { type: 'bandpass', freq: f, q: 3, attack: 0.006, decay: len * 0.3, gain: 0.25 * s, sweepTo: f * 0.4, sweep: len } ) );
	// It skips again further on.
	return max( end, skip( ac, dest, when + 0.05, p, kit ) );

}

/** A bounce on soft ground: two dull thuds, the second weaker and later. */
export function bounceSoft( ac, dest, when, p, kit ) {

	const s = clamp( ( p.speed || 30 ) / 50, 0.3, 1.2 );
	let end = when;
	for ( const [ dt, g ] of [ [ 0, 1 ], [ jitter( kit, 0.09, 0.15 ), 0.45 ] ] ) {

		end = max( end, burst( ac, kit, dest, when + dt, { type: 'lowpass', freq: 300, decay: 0.018, gain: 0.7 * g * s } ) );
		end = max( end, tone( ac, dest, when + dt, { freq: 115, freqEnd: 80, sweep: 0.03, decay: 0.02, gain: 0.35 * g * s } ) );

	}

	return end;

}
