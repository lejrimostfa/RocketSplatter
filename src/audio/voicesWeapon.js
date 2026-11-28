// Recipes for the marker and the game signals: the marker report (valve
// click, pneumatic pop, low thump, gas hiss), the near miss whizz, dry fire,
// the hopper rattle, the referee whistle, countdown beeps and the start horn.
// Each recipe is (ac, dest, when, params, kit) => end time. engine.js calls
// them for descriptors that index.js builds from shotFired, paintballPassed,
// markerEvent, footstep (sprint), playerEliminated, roundStarting and roundStarted.

import { burst, filter, held, jitter, noiseSource, tone } from './voicesKit.js';

export function marker( ac, dest, when, p, kit ) {

	const own = !! p.own;
	let end = when;
	// Valve and hammer click, a few ms before the gas leaves the barrel.
	end = Math.max( end, burst( ac, kit, dest, when, { type: 'highpass', freq: 4200, decay: 0.0022, gain: own ? 0.45 : 0.3 } ) );
	end = Math.max( end, tone( ac, dest, when, { type: 'triangle', freq: jitter( kit, 2450, 2750 ), decay: 0.0035, gain: own ? 0.18 : 0.1 } ) );
	const t0 = when + 0.0045;
	// The pop: a broadband pressure burst, then the crack of its front.
	end = Math.max( end, burst( ac, kit, dest, t0, { type: 'bandpass', freq: jitter( kit, 1250, 1600 ), q: 0.9, attack: 0.0008, decay: 0.016, gain: 1 } ) );
	end = Math.max( end, burst( ac, kit, dest, t0, { type: 'highpass', freq: 2600, decay: 0.005, gain: 0.55 } ) );
	// Low thump of the body and the air column.
	end = Math.max( end, tone( ac, dest, t0, { freq: 115, freqEnd: 46, sweep: 0.06, decay: 0.032, gain: own ? 0.95 : 0.55 } ) );
	// Short gas hiss.
	end = Math.max( end, burst( ac, kit, dest, t0 + 0.004, { type: 'bandpass', freq: 6200, q: 0.6, attack: 0.003, decay: 0.028, gain: own ? 0.14 : 0.09 } ) );
	return end;

}

export function whizz( ac, dest, when, p, kit ) {

	const near = Math.min( 1, Math.max( 0, ( p.distance ?? 0.5 ) / 1.5 ) );
	const dur = ( 0.065 + 0.08 * near ) * Math.min( 1.3, Math.max( 0.7, 80 / ( p.speed || 80 ) ) );
	const mid = when + dur * 0.45, end = when + dur;
	const src = noiseSource( ac, kit, when, end + 0.02 );
	const bp = filter( ac, 'bandpass', 2400, 4.5 );
	// Doppler: the pitch rises as the ball comes, then drops as it leaves.
	bp.frequency.setValueAtTime( 2400, when );
	bp.frequency.exponentialRampToValueAtTime( jitter( kit, 3800, 4600 ), mid );
	bp.frequency.exponentialRampToValueAtTime( 1300, end );
	const g = ac.createGain();
	g.gain.value = 0;
	g.gain.setValueAtTime( 0.0001, when );
	g.gain.exponentialRampToValueAtTime( 1, mid );
	g.gain.exponentialRampToValueAtTime( 0.0001, end );
	src.connect( bp );
	bp.connect( g );
	g.connect( dest );
	// A thin tonal zip from the spinning shell.
	tone( ac, dest, when + dur * 0.3, { freq: 3100, freqEnd: 1400, sweep: dur * 0.7, attack: dur * 0.15, decay: dur * 0.12, gain: 0.12 } );
	return end + 0.02;

}

export function dryFire( ac, dest, when, p, kit ) {

	let end = burst( ac, kit, dest, when, { type: 'highpass', freq: 3000, decay: 0.003, gain: 0.7 } );
	end = Math.max( end, tone( ac, dest, when, { freq: 1800, decay: 0.006, gain: 0.2 } ) );
	end = Math.max( end, burst( ac, kit, dest, when + 0.032, { type: 'bandpass', freq: 2200, q: 2, decay: 0.003, gain: 0.35 } ) );
	return end;

}

/** Paintballs knocking in the hopper. `long` for a reload, `soft` under a sprint. */
export function rattle( ac, dest, when, p, kit ) {

	const n = p.long ? 14 : p.soft ? 3 : 6;
	let t = when, end = when;
	for ( let i = 0; i < n; i ++ ) {

		end = Math.max( end, burst( ac, kit, dest, t, { type: 'bandpass', freq: jitter( kit, 2400, 4600 ), q: 3, decay: 0.0035, gain: jitter( kit, 0.25, 0.55 ) } ) );
		end = Math.max( end, tone( ac, dest, t, { freq: jitter( kit, 800, 1000 ), decay: 0.009, gain: 0.05 } ) );
		t += jitter( kit, 0.012, 0.036 );

	}

	return end;

}

/** Pea whistle: two close tones with a fast trill and a breath of air. */
export function whistle( ac, dest, when, p, kit ) {

	const hold = p.long ? 0.85 : 0.2;
	let end = when;
	for ( const [ f, g ] of [ [ 2900, 0.5 ], [ 3060, 0.35 ] ] ) {

		const h = held( ac, dest, when, { freq: f, attack: 0.012, hold, release: 0.05, gain: g } );
		const lfo = ac.createOscillator();
		lfo.frequency.value = jitter( kit, 26, 34 );
		const depth = ac.createGain();
		depth.gain.value = 140;
		lfo.connect( depth );
		depth.connect( h.osc.frequency );
		lfo.start( when );
		lfo.stop( h.end + 0.02 );
		end = Math.max( end, h.end );

	}

	burst( ac, kit, dest, when, { type: 'bandpass', freq: 3000, q: 1.2, attack: 0.01, decay: hold * 0.5, gain: 0.08 } );
	return end;

}

/** Countdown: `count` beeps one second apart, the last one higher. */
export function beeps( ac, dest, when, p ) {

	const n = Math.max( 1, p.count | 0 );
	const lp = filter( ac, 'lowpass', 3200, 0.7 );
	lp.connect( dest );
	let end = when;
	for ( let i = 0; i < n; i ++ ) {

		const f = i === n - 1 ? 1175 : 880;
		end = held( ac, lp, when + i, { type: 'square', freq: f, attack: 0.004, hold: 0.13, release: 0.02, gain: 0.35 } ).end;

	}

	return end;

}

/** Air horn: a detuned sawtooth chord through a low-pass. */
export function horn( ac, dest, when ) {

	const lp = filter( ac, 'lowpass', 1700, 0.9 );
	lp.connect( dest );
	let end = when;
	for ( const [ f, d ] of [ [ 233, - 6 ], [ 294, 5 ], [ 349, - 3 ], [ 466, 4 ] ] ) {

		end = Math.max( end, held( ac, lp, when, { type: 'sawtooth', freq: f, detune: d, attack: 0.04, hold: 0.95, release: 0.22, gain: 0.22 } ).end );

	}

	return end;

}
