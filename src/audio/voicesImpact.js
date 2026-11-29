// Recipes for paintball impacts. The body comes from the surface sound key:
// a hollow drum boom for an inflatable bunker, a sharp crack with wood modes
// for plywood, a hard tick for concrete, soft thuds for grass, dirt and turf,
// a squelch for mud, a dull pat for fabric, a tick for plastic, a swish for
// a net, a hollow tonk for a visor, a meaty thwack for another player. What
// the ball itself does (break, ricochet, soft bounce) is in voicesSplash.js.
// engine.js calls them for paintballImpact descriptors.

import { burst, jitter, modes, tone } from './voicesKit.js';

const speedPitch = ( p ) => Math.min( 1.15, Math.max( 0.85, 0.85 + ( ( p.speed || 70 ) / 90 ) * 0.3 ) );
const max = Math.max;

export function impactBunker( ac, dest, when, p, kit ) {

	const k = speedPitch( p ) * jitter( kit, 0.95, 1.05 );
	let end = burst( ac, kit, dest, when, { type: 'bandpass', freq: 1100 * k, q: 0.8, decay: 0.011, gain: 0.7 } );
	end = max( end, tone( ac, dest, when, { freq: 88 * k, freqEnd: 62 * k, sweep: 0.12, attack: 0.002, decay: 0.13, gain: 1 } ) );
	end = max( end, tone( ac, dest, when, { freq: 141 * k, freqEnd: 120 * k, sweep: 0.08, attack: 0.002, decay: 0.075, gain: 0.45 } ) );
	end = max( end, burst( ac, kit, dest, when, { type: 'lowpass', freq: 320, decay: 0.05, gain: 0.5 } ) );
	return end;

}

export function impactPlywood( ac, dest, when, p, kit ) {

	const k = jitter( kit, 0.94, 1.06 );
	let end = burst( ac, kit, dest, when, { type: 'highpass', freq: 1800, decay: 0.0055, gain: 0.95 } );
	end = max( end, tone( ac, dest, when, { freq: 190 * k, decay: 0.028, gain: 0.5 } ) );
	end = max( end, modes( ac, dest, when, [ [ 520, 0.034, 0.35 ], [ 1240, 0.02, 0.25 ], [ 2150, 0.012, 0.15 ] ], k ) );
	return end;

}

export function impactConcrete( ac, dest, when, p, kit ) {

	let end = burst( ac, kit, dest, when, { type: 'highpass', freq: 3500, decay: 0.0024, gain: 0.85 } );
	end = max( end, tone( ac, dest, when, { freq: jitter( kit, 3200, 3600 ), decay: 0.004, gain: 0.2 } ) );
	end = max( end, burst( ac, kit, dest, when, { type: 'bandpass', freq: 900, decay: 0.005, gain: 0.2 } ) );
	return end;

}

export function impactGrass( ac, dest, when, p, kit ) {

	// A soft thud, then the blades rustle.
	let end = burst( ac, kit, dest, when, { type: 'lowpass', freq: 450, decay: 0.02, gain: 0.8 } );
	end = max( end, tone( ac, dest, when, { freq: 85, decay: 0.02, gain: 0.3 } ) );
	end = max( end, burst( ac, kit, dest, when, { type: 'bandpass', freq: 2200, q: 0.6, attack: 0.004, decay: 0.018, gain: 0.35 } ) );
	end = max( end, burst( ac, kit, dest, when + 0.004, { type: 'bandpass', freq: jitter( kit, 3800, 4800 ), q: 0.7, attack: 0.008, decay: 0.035, gain: 0.4 } ) );
	return end;

}

export function impactDirt( ac, dest, when, p, kit ) {

	// A dull knock, then grit crackles as clods fall back.
	let end = burst( ac, kit, dest, when, { type: 'lowpass', freq: 650, decay: 0.017, gain: 0.7 } );
	end = max( end, tone( ac, dest, when, { freq: 95, decay: 0.02, gain: 0.35 } ) );
	for ( let i = 0; i < 8; i ++ ) {

		end = max( end, burst( ac, kit, dest, when + jitter( kit, 0.002, 0.06 ), { type: 'bandpass', freq: jitter( kit, 1800, 3500 ), q: 2, decay: 0.003, gain: jitter( kit, 0.15, 0.3 ) } ) );

	}

	return end;

}

export function impactTurf( ac, dest, when, p, kit ) {

	// A springy pock on the pad, and the rubber crumbs it throws up.
	let end = tone( ac, dest, when, { freq: 210, freqEnd: 160, sweep: 0.02, decay: 0.022, gain: 0.55 } );
	end = max( end, burst( ac, kit, dest, when, { type: 'bandpass', freq: 1600, q: 1, decay: 0.011, gain: 0.5 } ) );
	end = max( end, burst( ac, kit, dest, when, { type: 'lowpass', freq: 500, decay: 0.012, gain: 0.3 } ) );
	for ( let i = 0; i < 6; i ++ ) {

		end = max( end, burst( ac, kit, dest, when + jitter( kit, 0.006, 0.07 ), { type: 'bandpass', freq: jitter( kit, 5000, 7000 ), q: 4, decay: 0.0015, gain: jitter( kit, 0.15, 0.3 ) } ) );

	}

	return end;

}

export function impactMud( ac, dest, when, p, kit ) {

	let end = burst( ac, kit, dest, when, { type: 'bandpass', freq: 350, q: 5, attack: 0.004, decay: 0.035, gain: 3, sweepTo: 1300, sweep: 0.07 } );
	end = max( end, burst( ac, kit, dest, when, { type: 'lowpass', freq: 300, decay: 0.028, gain: 0.8 } ) );
	end = max( end, tone( ac, dest, when + 0.04, { freq: 600, freqEnd: 250, sweep: 0.05, attack: 0.004, decay: 0.025, gain: 0.08 } ) );
	return end;

}

export function impactFabric( ac, dest, when, p, kit ) {

	// A short, dead pat: the cloth swallows it.
	let end = burst( ac, kit, dest, when, { type: 'lowpass', freq: 700, decay: 0.01, gain: 0.85 } );
	end = max( end, tone( ac, dest, when, { freq: 170, decay: 0.01, gain: 0.3 } ) );
	return end;

}

export function impactPlastic( ac, dest, when, p, kit ) {

	let end = burst( ac, kit, dest, when, { type: 'bandpass', freq: 4200, q: 2, decay: 0.004, gain: 0.75 } );
	end = max( end, modes( ac, dest, when, [ [ 2300, 0.012, 0.25 ], [ 3900, 0.008, 0.12 ] ], jitter( kit, 0.95, 1.05 ) ) );
	return end;

}

export function impactNet( ac, dest, when, p, kit ) {

	let end = burst( ac, kit, dest, when, { type: 'bandpass', freq: 3200, q: 0.6, attack: 0.01, decay: 0.045, gain: 0.5 } );
	end = max( end, burst( ac, kit, dest, when, { type: 'bandpass', freq: 1200, q: 1, attack: 0.005, decay: 0.028, gain: 0.2 } ) );
	return end;

}

/** A ball on a visor or goggle lens: a hollow plastic tonk that rings a little. */
export function impactVisor( ac, dest, when, p, kit ) {

	const k = jitter( kit, 0.95, 1.05 );
	let end = burst( ac, kit, dest, when, { type: 'bandpass', freq: 5000, q: 1.5, decay: 0.003, gain: 0.6 } );
	end = max( end, modes( ac, dest, when, [ [ 1150, 0.03, 0.5 ], [ 2480, 0.02, 0.3 ], [ 3900, 0.012, 0.2 ] ], k ) );
	end = max( end, tone( ac, dest, when, { freq: 260 * k, decay: 0.015, gain: 0.3 } ) );
	return end;

}

/** A ball on another player: a meaty thwack through the cloth. */
export function impactBody( ac, dest, when, p, kit ) {

	const k = jitter( kit, 0.92, 1.08 );
	let end = burst( ac, kit, dest, when, { type: 'lowpass', freq: 900, decay: 0.03, gain: 1 } );
	end = max( end, tone( ac, dest, when, { freq: 140 * k, freqEnd: 85 * k, sweep: 0.04, decay: 0.045, gain: 0.7 } ) );
	end = max( end, burst( ac, kit, dest, when, { type: 'bandpass', freq: 1800, q: 0.8, decay: 0.012, gain: 0.35 } ) );
	end = max( end, tone( ac, dest, when, { freq: 60, decay: 0.06, gain: 0.5 } ) );
	return end;

}

/** A hit on the listener: a thump felt through the body. */
export function bodyHit( ac, dest, when, p, kit ) {

	let end = tone( ac, dest, when, { freq: 72, freqEnd: 45, sweep: 0.08, decay: 0.055, gain: 1 } );
	end = max( end, burst( ac, kit, dest, when, { type: 'lowpass', freq: 500, decay: 0.028, gain: 0.6 } ) );
	return end;

}
