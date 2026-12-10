// Breathing inside the mask: a continuous inhale and exhale of filtered
// noise. Rate, loudness and brightness follow breathParams(exertion) from
// mixCore.js. index.js sets the exertion with setExertion(), the engine
// scheduler calls tick(). Not driven by the bus.

import { breathParams } from './mixCore.js';
import { filter, noiseSource } from './voicesKit.js';

/** Filtered noise, one inhale and one exhale per cycle. */
export function createBreath( ac, dest, kit ) {

	const src = noiseSource( ac, kit, ac.currentTime, Infinity, { loop: true } );
	const formant = filter( ac, 'bandpass', 1000, 1.2 );
	const rasp = filter( ac, 'bandpass', 320, 3 );
	const raspAmt = ac.createGain();
	raspAmt.gain.value = 0;
	const mask = filter( ac, 'peaking', 1100, 1.5, 5 );
	const muffle = filter( ac, 'lowpass', 1300, 0.6 );
	const amp = ac.createGain();
	amp.gain.value = 0;
	src.connect( formant );
	src.connect( rasp );
	rasp.connect( raspAmt );
	formant.connect( mask );
	raspAmt.connect( mask );
	mask.connect( muffle );
	muffle.connect( amp );
	amp.connect( dest );

	let b = breathParams( 0 );
	let next = ac.currentTime + 0.3;

	function cycle( t ) {

		const g = amp.gain, inh = b.inhale, exh = b.exhale, te = t + inh + 0.06 * b.period;
		muffle.frequency.setValueAtTime( b.cutoff, t );
		raspAmt.gain.setValueAtTime( b.voiced, t );
		formant.frequency.setValueAtTime( 1500, t ); // inhale: thinner, higher
		g.setValueAtTime( 0, t );
		g.linearRampToValueAtTime( b.gain * 0.7, t + inh * 0.35 );
		g.linearRampToValueAtTime( b.gain * 0.5, t + inh * 0.8 );
		g.linearRampToValueAtTime( 0, t + inh );
		formant.frequency.setValueAtTime( 850, te ); // exhale: fuller, lower
		g.setValueAtTime( 0, te );
		g.linearRampToValueAtTime( b.gain, te + exh * 0.25 );
		g.linearRampToValueAtTime( b.gain * 0.4, te + exh * 0.75 );
		g.linearRampToValueAtTime( 0, te + exh );

	}

	return {
		setExertion( x ) {

			b = breathParams( x );

		},
		tick( now ) {

			if ( next < now ) next = now + 0.05; // after a pause, restart cleanly
			while ( next < now + 0.35 ) {

				cycle( next );
				next += b.period;

			}

		},
		// Starts a cycle at t, dropping what was scheduled after it: a body that breathes on its own clock
		// (ORBITERR's chest) leads, the sound follows it.
		sync( t ) {

			amp.gain.cancelScheduledValues( t );
			cycle( t );
			next = t + b.period * 1.25; // the body's next breath comes first; alone, the sound goes on by itself

		},
		stop() {

			src.stop();

		},
	};

}
