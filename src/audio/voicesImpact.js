// Recipes for paintball impacts. The body comes from the surface sound key:
// a hollow drum boom for an inflatable bunker, a sharp crack with wood modes
// for plywood, a hard tick for concrete, soft thuds for grass, dirt and turf,
// a squelch for mud, a dull pat for fabric, a tick for plastic, a swish for
// a net. A break adds the wet splat layer, a bounce on a hard surface adds a
// dry skip. engine.js calls them for paintballImpact descriptors.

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

	let end = burst( ac, kit, dest, when, { type: 'lowpass', freq: 450, decay: 0.02, gain: 0.9 } );
	end = max( end, tone( ac, dest, when, { freq: 85, decay: 0.02, gain: 0.35 } ) );
	end = max( end, burst( ac, kit, dest, when, { type: 'bandpass', freq: 2200, q: 0.6, attack: 0.004, decay: 0.018, gain: 0.2 } ) );
	return end;

}

export function impactDirt( ac, dest, when, p, kit ) {

	let end = burst( ac, kit, dest, when, { type: 'lowpass', freq: 650, decay: 0.017, gain: 0.8 } );
	end = max( end, tone( ac, dest, when, { freq: 95, decay: 0.02, gain: 0.4 } ) );
	for ( let i = 0; i < 4; i ++ ) {

		end = max( end, burst( ac, kit, dest, when + jitter( kit, 0.002, 0.03 ), { type: 'bandpass', freq: jitter( kit, 2500, 3800 ), q: 2, decay: 0.002, gain: 0.12 } ) );

	}

	return end;

}

export function impactTurf( ac, dest, when, p, kit ) {

	let end = tone( ac, dest, when, { freq: 150, decay: 0.02, gain: 0.6 } );
	end = max( end, burst( ac, kit, dest, when, { type: 'bandpass', freq: 1600, q: 1, decay: 0.011, gain: 0.35 } ) );
	end = max( end, burst( ac, kit, dest, when, { type: 'lowpass', freq: 500, decay: 0.014, gain: 0.4 } ) );
	return end;

}

export function impactMud( ac, dest, when, p, kit ) {

	let end = burst( ac, kit, dest, when, { type: 'bandpass', freq: 350, q: 5, attack: 0.004, decay: 0.035, gain: 3, sweepTo: 1300, sweep: 0.07 } );
	end = max( end, burst( ac, kit, dest, when, { type: 'lowpass', freq: 300, decay: 0.028, gain: 0.8 } ) );
	end = max( end, tone( ac, dest, when + 0.04, { freq: 600, freqEnd: 250, sweep: 0.05, attack: 0.004, decay: 0.025, gain: 0.08 } ) );
	return end;

}

export function impactFabric( ac, dest, when, p, kit ) {

	let end = burst( ac, kit, dest, when, { type: 'lowpass', freq: 800, decay: 0.014, gain: 0.8 } );
	end = max( end, tone( ac, dest, when, { freq: 170, decay: 0.014, gain: 0.3 } ) );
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

/** Wet layer of a break: shell rupture, paint spray and a few droplets. */
export function splat( ac, dest, when, p, kit ) {

	let end = when;
	for ( let i = 0; i < 4; i ++ ) {

		end = max( end, burst( ac, kit, dest, when + jitter( kit, 0.001, 0.025 ), {
			type: 'bandpass', freq: jitter( kit, 900, 2200 ), q: 1.5, decay: jitter( kit, 0.006, 0.014 ), gain: jitter( kit, 0.5, 0.9 ),
		} ) );

	}

	end = max( end, burst( ac, kit, dest, when, { type: 'lowpass', freq: 700, decay: 0.02, gain: 0.5 } ) );
	for ( let i = 0; i < 3; i ++ ) {

		const f = jitter( kit, 1400, 2400 );
		end = max( end, tone( ac, dest, when + jitter( kit, 0.04, 0.14 ), { freq: f, freqEnd: f * 1.6, sweep: 0.012, decay: 0.008, gain: 0.08 } ) );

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

/** A hit on the listener: a thump felt through the body. */
export function bodyHit( ac, dest, when, p, kit ) {

	let end = tone( ac, dest, when, { freq: 72, freqEnd: 45, sweep: 0.08, decay: 0.055, gain: 1 } );
	end = max( end, burst( ac, kit, dest, when, { type: 'lowpass', freq: 500, decay: 0.028, gain: 0.6 } ) );
	return end;

}
