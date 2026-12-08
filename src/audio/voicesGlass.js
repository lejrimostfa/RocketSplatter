// Glass that breaks (levels/skylights.js, bus event glassBroken). Recipe shatter:
//   the crack    a hard, bright snap with a low knock of the frame under it
//   the burst    a hiss of breaking glass that falls away in a fifth of a second
//   the pieces   tinkles: short high rings, thick at first, thinning out
//   the landing  p.fall seconds later, the shards strike the floor: a second, softer shower
// Each recipe is ( ac, dest, when, params, kit ) => end time. mixMove.js glassVoice chooses it.

import { burst, jitter, tone } from './voicesKit.js';

const max = Math.max;

/** Rings of glass pieces from `when` over `spread` seconds: n of them, each a pair of high partials. */
function tinkles( ac, dest, when, n, spread, gain, kit ) {

	let end = when;
	for ( let i = 0; i < n; i ++ ) {

		const t = when + spread * kit.rand() ** 1.4, f = jitter( kit, 2800, 7200 ), g = gain * ( 1 - 0.55 * i / n ) * jitter( kit, 0.5, 1 );
		end = max( end, tone( ac, dest, t, { freq: f, decay: jitter( kit, 0.012, 0.04 ), gain: g } ) );
		end = max( end, tone( ac, dest, t, { freq: f * 2.76, decay: jitter( kit, 0.006, 0.02 ), gain: g * 0.45 } ) );
		end = max( end, burst( ac, kit, dest, t, { type: 'highpass', freq: 5000, decay: 0.003, gain: g * 0.6 } ) );

	}

	return end;

}

/** A pane that breaks. p.size: 1 a whole pane. p.fall: seconds until the shards land (0: no landing). */
export function shatter( ac, dest, when, p, kit ) {

	const s = Math.min( 1.4, Math.max( 0.3, p.size ?? 1 ) );
	let end = burst( ac, kit, dest, when, { type: 'highpass', freq: 3200, decay: 0.006, gain: 1.1 * s } );
	end = max( end, tone( ac, dest, when, { freq: 140, freqEnd: 70, sweep: 0.04, decay: 0.03, gain: 0.5 * s } ) );
	end = max( end, burst( ac, kit, dest, when + 0.002, { type: 'bandpass', freq: 4200, q: 0.9, attack: 0.002, decay: 0.05, gain: 0.8 * s, sweepTo: 2600, sweep: 0.15 } ) );
	end = max( end, tinkles( ac, dest, when + 0.01, Math.round( 14 * s ), 0.35, 0.22 * s, kit ) );
	if ( p.fall > 0 ) {

		const t = when + p.fall;
		end = max( end, burst( ac, kit, dest, t, { type: 'bandpass', freq: 3600, q: 1.2, attack: 0.003, decay: 0.04, gain: 0.45 * s } ) );
		end = max( end, tinkles( ac, dest, t, Math.round( 18 * s ), 0.5, 0.16 * s, kit ) );

	}

	return end;

}
