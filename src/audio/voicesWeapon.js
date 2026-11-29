// Recipes for the marker and the game signals: the marker report (valve
// click, pneumatic pop, low thump, gas hiss), the near miss whizz, dry fire,
// the hopper rattle, the referee whistle, countdown beeps and the start horn.
// Each recipe is (ac, dest, when, params, kit) => end time. engine.js calls
// them for descriptors that index.js builds from shotFired, paintballPassed,
// markerEvent, footstep (sprint), playerEliminated, roundStarting and roundStarted.

import { burst, filter, held, jitter, noiseSource, tone } from './voicesKit.js';
import { WHIZZ_PEAK } from './mixWhizz.js';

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

/**
 * A ball flying past. p.timbre (mixWhizz.js) is the ball's own whistle:
 * pitch, the flutter of its spin, how pure or hissy. The pitch is high while
 * it comes (Doppler), drops at the closest point, and stays low as it goes.
 * The drop is sharper when the ball passes closer.
 */
export function whizz( ac, dest, when, p, kit ) {

	const speed = p.speed || 80, dist = p.distance ?? 0.5;
	const T = p.timbre ?? { tone: jitter( kit, 2600, 3400 ), flutter: 30, depth: 0.35, q: 4.5, tonal: 0.12, air: 1 };
	const dur = p.dur ?? ( 0.065 + 0.08 * Math.min( 1, Math.max( 0, dist / 1.5 ) ) ) * Math.min( 1.3, Math.max( 0.7, 80 / speed ) );
	const mid = when + dur * WHIZZ_PEAK, end = when + dur;
	const v = Math.min( 0.35, speed / 343 ), up = 1 / ( 1 - v ), down = 1 / ( 1 + v );
	const drop = Math.min( 0.03, Math.max( 0.003, dist / speed ) ); // seconds the pitch takes to fall
	const pitch = ( prm, f ) => {

		prm.setValueAtTime( f * up, when );
		prm.setTargetAtTime( f * down, mid - drop, drop );

	};

	// The beat of the spin, on everything the ball makes.
	const flut = ac.createGain();
	flut.gain.value = 1 - T.depth * 0.5;
	const lfo = ac.createOscillator();
	lfo.frequency.value = T.flutter;
	const lfoDepth = ac.createGain();
	lfoDepth.gain.value = T.depth * 0.5;
	lfo.connect( lfoDepth );
	lfoDepth.connect( flut.gain );
	lfo.start( when );
	lfo.stop( end + 0.03 );
	// Loudest at the closest point.
	const env = ac.createGain();
	env.gain.value = 0;
	env.gain.setValueAtTime( 0.0001, when );
	env.gain.exponentialRampToValueAtTime( 1, mid );
	env.gain.exponentialRampToValueAtTime( 0.0001, end );
	flut.connect( env );
	env.connect( dest );
	// The rush of air, in the ball's band.
	const src = noiseSource( ac, kit, when, end + 0.02 );
	const bp = filter( ac, 'bandpass', T.tone, T.q );
	pitch( bp.frequency, T.tone );
	const air = ac.createGain();
	air.gain.value = T.air;
	src.connect( bp );
	bp.connect( air );
	air.connect( flut );
	// The whistle itself.
	const osc = ac.createOscillator();
	pitch( osc.frequency, T.tone );
	const note = ac.createGain();
	note.gain.value = T.tonal;
	osc.connect( note );
	note.connect( flut );
	osc.start( when );
	osc.stop( end + 0.02 );
	return end + 0.03;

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
