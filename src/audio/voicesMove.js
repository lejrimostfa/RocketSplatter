// Recipes for body movement: footsteps per surface and gait, the slide
// scrape loop, the hand slap of a vault, gear rustle and the landing thump.
// engine.js calls them for descriptors built from footstep, slideStarted,
// slideMoved, slideEnded, vaultStarted and postureChanged.

import { TAIL, burst, filter, held, jitter, modes, noiseSource, tone } from './voicesKit.js';

/** Per surface: thud [freq, decay, gain], noise [type, freq, q, decay, gain], extras. */
const STEP = {
	grass: { thud: [ 90, 0.02, 0.4 ], noise: [ 'bandpass', 1800, 0.6, 0.045, 0.5 ] },
	dirt: { thud: [ 100, 0.02, 0.5 ], noise: [ 'bandpass', 1200, 0.8, 0.022, 0.45 ], grit: 6 },
	mud: { thud: [ 80, 0.03, 0.5 ], noise: [ 'bandpass', 400, 4, 0.04, 1.1 ], squelch: true },
	turf: { thud: [ 130, 0.018, 0.5 ], noise: [ 'bandpass', 2200, 0.9, 0.018, 0.35 ] },
	concrete: { thud: [ 150, 0.01, 0.3 ], noise: [ 'highpass', 2500, 0.7, 0.007, 0.6 ] },
	plywood: { thud: [ 160, 0.025, 0.6 ], noise: [ 'bandpass', 900, 1.2, 0.011, 0.4 ], modes: [ [ 340, 0.03, 0.25 ], [ 720, 0.02, 0.12 ] ] },
	bunker: { thud: [ 75, 0.06, 0.6 ], noise: [ 'lowpass', 500, 0.7, 0.03, 0.4 ], squeak: true },
	fabric: { thud: [ 110, 0.015, 0.3 ], noise: [ 'lowpass', 1200, 0.7, 0.018, 0.4 ] },
	plastic: { thud: [ 140, 0.012, 0.3 ], noise: [ 'bandpass', 3500, 1.5, 0.006, 0.5 ] },
	net: { thud: null, noise: [ 'bandpass', 3000, 0.6, 0.045, 0.4 ] },
};

/** Gait: gain, decay stretch, attack, thud weight, second strike (heel then toe). */
const GAIT = {
	walk: { g: 1, stretch: 1, attack: 0.002, thud: 1, toe: 0.045 },
	sprint: { g: 1.2, stretch: 0.8, attack: 0.001, thud: 1.2, toe: 0 },
	crouch: { g: 0.6, stretch: 1.6, attack: 0.008, thud: 0.6, toe: 0.07 },
	crawl: { g: 0.5, stretch: 3, attack: 0.025, thud: 0.3, toe: 0 },
	land: { g: 1.4, stretch: 1.2, attack: 0.001, thud: 1.8, toe: 0 },
};

function strike( ac, dest, when, s, gait, kit, scale ) {

	let end = when;
	if ( s.thud ) {

		const [ f, d, g ] = s.thud;
		end = Math.max( end, tone( ac, dest, when, { freq: f * ( gait === GAIT.land ? 0.8 : 1 ), decay: d, gain: g * gait.thud * scale } ) );

	}

	const [ type, f, q, d, g ] = s.noise;
	const o = { type, freq: f * jitter( kit, 0.9, 1.1 ), q, attack: gait.attack, decay: d * gait.stretch, gain: g * scale };
	if ( s.squelch ) Object.assign( o, { sweepTo: f * 3, sweep: 0.08 * gait.stretch } );
	end = Math.max( end, burst( ac, kit, dest, when, o ) );
	if ( s.grit ) {

		for ( let i = 0; i < s.grit; i ++ ) {

			end = Math.max( end, burst( ac, kit, dest, when + jitter( kit, 0, 0.04 * gait.stretch ), { type: 'bandpass', freq: jitter( kit, 2500, 4500 ), q: 2, decay: 0.002, gain: 0.12 * scale } ) );

		}

	}

	if ( s.modes ) end = Math.max( end, modes( ac, dest, when, s.modes.map( ( [ a, b, c ] ) => [ a, b, c * scale ] ), jitter( kit, 0.95, 1.05 ) ) );
	if ( s.squeak && kit.rand() < 0.5 ) end = Math.max( end, tone( ac, dest, when + 0.01, { freq: 620, freqEnd: 900, sweep: 0.05, attack: 0.01, decay: 0.02, gain: 0.05 * scale } ) );
	return end;

}

export function step( ac, dest, when, p, kit ) {

	const s = STEP[ p.key ] || STEP.dirt;
	const gait = GAIT[ p.kind ] || GAIT.walk;
	let end = strike( ac, dest, when, s, gait, kit, gait.g );
	if ( gait.toe ) end = Math.max( end, strike( ac, dest, when + gait.toe * jitter( kit, 0.85, 1.15 ), s, gait, kit, gait.g * 0.45 ) );
	return end;

}

export function thump( ac, dest, when, p, kit ) {

	let end = tone( ac, dest, when, { freq: 65, freqEnd: 45, sweep: 0.08, decay: 0.065, gain: 1 } );
	end = Math.max( end, burst( ac, kit, dest, when, { type: 'lowpass', freq: 250, decay: 0.045, gain: 0.6 } ) );
	return end;

}

/** Fabric rustle of the jersey and pack, with a strap buckle or a pod knock. */
export function gear( ac, dest, when, p, kit ) {

	let end = when;
	const n = p.posture === 'prone' || p.posture === 'vault' ? 3 : 2;
	for ( let i = 0; i < n; i ++ ) {

		end = Math.max( end, burst( ac, kit, dest, when + jitter( kit, 0, 0.15 ), {
			type: 'bandpass', freq: jitter( kit, 2500, 4000 ), q: 0.5, attack: jitter( kit, 0.02, 0.05 ), decay: jitter( kit, 0.03, 0.06 ), gain: 0.3,
		} ) );

	}

	end = Math.max( end, tone( ac, dest, when + jitter( kit, 0.02, 0.12 ), { freq: jitter( kit, 2200, 3000 ), decay: 0.008, gain: 0.08 } ) );
	end = Math.max( end, tone( ac, dest, when + jitter( kit, 0.03, 0.15 ), { freq: 700, decay: 0.012, gain: 0.1 } ) );
	return end;

}

const SLAP = {
	plywood: ( ac, d, w ) => tone( ac, d, w, { freq: 180, decay: 0.03, gain: 0.4 } ),
	bunker: ( ac, d, w ) => tone( ac, d, w, { freq: 92, freqEnd: 70, sweep: 0.1, decay: 0.08, gain: 0.5 } ),
	concrete: ( ac, d, w, kit ) => burst( ac, kit, d, w, { type: 'highpass', freq: 3000, decay: 0.003, gain: 0.4 } ),
	plastic: ( ac, d, w ) => tone( ac, d, w, { freq: 2300, decay: 0.01, gain: 0.15 } ),
};

/** Hand slap on the obstacle at the start of a vault. */
export function slap( ac, dest, when, p, kit ) {

	let end = burst( ac, kit, dest, when, { type: 'bandpass', freq: 1400, q: 0.7, decay: 0.008, gain: 0.8 } );
	const extra = SLAP[ p.key ];
	end = Math.max( end, extra ? extra( ac, dest, when, kit ) : burst( ac, kit, dest, when, { type: 'lowpass', freq: 400, decay: 0.02, gain: 0.4 } ) );
	return end;

}

/** Slide scrape: band of noise per surface, shaped by the speed. */
const SCRAPE = {
	grass: [ 1700, 0.7, 0 ], dirt: [ 1000, 0.8, 13 ], mud: [ 450, 1.5, 0 ], turf: [ 2200, 0.8, 0 ],
	concrete: [ 2800, 0.6, 17 ], plywood: [ 1300, 1, 11 ], bunker: [ 600, 1.2, 0 ], fabric: [ 1500, 0.7, 0 ],
	plastic: [ 3000, 0.9, 0 ], net: [ 2500, 0.6, 0 ],
};

/** Loop recipe: returns { update(params, when), stop(when) => end time }. */
export function scrape( ac, dest, when, p, kit ) {

	const [ f, q, grit ] = SCRAPE[ p.key ] || SCRAPE.dirt;
	const src = noiseSource( ac, kit, when, Infinity, { loop: true } );
	const bp = filter( ac, 'bandpass', f, q );
	const lp = filter( ac, 'lowpass', 2000, 0.5 );
	const amp = ac.createGain();
	amp.gain.value = 0;
	const chop = ac.createGain();
	chop.gain.value = 1;
	src.connect( bp );
	bp.connect( lp );
	lp.connect( chop );
	chop.connect( amp );
	amp.connect( dest );
	let lfo = null;
	if ( grit ) {

		// Grit: a choppy modulation of the level, before the fade stage.
		chop.gain.value = 0.75;
		lfo = ac.createOscillator();
		lfo.type = 'square';
		lfo.frequency.value = grit;
		const depth = ac.createGain();
		depth.gain.value = 0.25;
		lfo.connect( depth );
		depth.connect( chop.gain );
		lfo.start( when );

	}

	const shape = ( q2, t ) => {

		const s = Math.max( 0, q2.speed || 0 );
		amp.gain.setTargetAtTime( Math.min( 1, 0.25 + s / 6 ), t, 0.04 );
		lp.frequency.setTargetAtTime( 700 + 450 * s, t, 0.05 );

	};

	shape( p, when );
	return {
		update( q2, t ) {

			shape( q2, t );

		},
		stop( t ) {

			amp.gain.cancelScheduledValues( t );
			amp.gain.setTargetAtTime( 0, t, 0.06 );
			const end = t + 0.06 * TAIL;
			src.stop( end );
			if ( lfo ) lfo.stop( end );
			return end;

		},
	};

}

/** Packs of goods on a hard floor: p.count knocks over a quarter second, each a dull thud and a click of plastic or card. */
export function clatter( ac, dest, when, p, kit ) {

	let t = when, end = when;
	for ( let i = 0; i < ( p.count || 1 ); i ++ ) {

		const g = jitter( kit, 0.45, 1 );
		end = Math.max( end, tone( ac, dest, t, { freq: jitter( kit, 150, 260 ), freqEnd: 110, sweep: 0.03, decay: 0.022, gain: 0.5 * g } ) );
		end = Math.max( end, burst( ac, kit, dest, t, { type: 'bandpass', freq: jitter( kit, 1500, 3800 ), q: 1.6, decay: jitter( kit, 0.006, 0.014 ), gain: 0.6 * g } ) );
		t += jitter( kit, 0.025, 0.07 );

	}

	return end;

}

/**
 * A person's cry. Two saw partials through a mouth's band: the pitch jumps up, then falls.
 * p.hit: a short cry of surprise. Else a scream of half a second and more. p.pitch: 1 a grown voice.
 */
export function scream( ac, dest, when, p, kit ) {

	const k = p.pitch || 1, f = k * jitter( kit, 600, 740 ), long = p.hit ? jitter( kit, 0.16, 0.24 ) : jitter( kit, 0.5, 0.85 );
	const mouth = filter( ac, 'bandpass', 1450 * k, 1.1 );
	mouth.connect( dest );
	let end = when;
	for ( const [ mul, g ] of [ [ 1, 0.5 ], [ 2.01, 0.24 ], [ 3.02, 0.1 ] ] ) {

		const h = held( ac, mouth, when, { type: 'sawtooth', freq: f * mul * 0.8, attack: 0.03, hold: long, release: 0.12, gain: g } );
		h.osc.frequency.setValueAtTime( f * mul * 0.8, when );
		h.osc.frequency.linearRampToValueAtTime( f * mul * 1.18, when + 0.07 );
		h.osc.frequency.linearRampToValueAtTime( f * mul * ( p.hit ? 0.72 : 0.92 ), when + 0.15 + long );
		end = Math.max( end, h.end );

	}

	// The breath in it.
	return Math.max( end, burst( ac, kit, dest, when, { type: 'bandpass', freq: 2600 * k, q: 0.8, attack: 0.02, decay: long * 0.25, gain: 0.1 } ) );

}

/** A steel frame that tips: two low tones that slide down, a little rough, over half a second. */
export function creak( ac, dest, when, p, kit ) {

	const f = jitter( kit, 150, 210 );
	let end = when;
	for ( const [ mul, g, d ] of [ [ 1, 0.5, 0.16 ], [ 1.52, 0.3, 0.12 ], [ 2.9, 0.12, 0.07 ] ] ) end = Math.max( end, tone( ac, dest, when, { type: 'sawtooth', freq: f * mul, freqEnd: f * mul * 0.72, sweep: 0.5, attack: 0.04, decay: d, gain: g } ) );
	return Math.max( end, burst( ac, kit, dest, when + 0.05, { type: 'bandpass', freq: 900, q: 2.5, attack: 0.05, decay: 0.12, gain: 0.25 } ) );

}

/**
 * A run of shelves on a hard floor: the blow (a low thump and a burst of noise), the steel that rings after it,
 * and its boards and goods that settle for half a second.
 */
export function crash( ac, dest, when, p, kit ) {

	let end = tone( ac, dest, when, { freq: 82, freqEnd: 36, sweep: 0.12, decay: 0.09, gain: 1 } );
	end = Math.max( end, burst( ac, kit, dest, when, { type: 'lowpass', freq: 900, q: 0.7, attack: 0.002, decay: 0.07, gain: 0.9 } ) );
	end = Math.max( end, burst( ac, kit, dest, when, { type: 'highpass', freq: 2400, q: 0.7, attack: 0.001, decay: 0.03, gain: 0.5 } ) );
	end = Math.max( end, modes( ac, dest, when + 0.004, [ [ 212, 0.16, 0.3 ], [ 371, 0.13, 0.26 ], [ 648, 0.1, 0.2 ], [ 1130, 0.07, 0.14 ], [ 1790, 0.05, 0.08 ] ], jitter( kit, 0.92, 1.08 ) ) );
	let t = when + 0.06;
	for ( let i = 0; i < 9; i ++ ) {

		const g = ( 1 - i / 10 ) * jitter( kit, 0.4, 0.9 );
		end = Math.max( end, tone( ac, dest, t, { freq: jitter( kit, 160, 320 ), freqEnd: 120, sweep: 0.03, decay: 0.02, gain: 0.35 * g } ) );
		end = Math.max( end, burst( ac, kit, dest, t, { type: 'bandpass', freq: jitter( kit, 1400, 4200 ), q: 1.8, decay: jitter( kit, 0.006, 0.016 ), gain: 0.45 * g } ) );
		t += jitter( kit, 0.03, 0.09 );

	}

	return end;

}
