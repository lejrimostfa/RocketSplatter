// Building blocks of the synthesis recipes: a shared noise buffer, filtered
// noise bursts, decaying tones and resonant modes. Each helper schedules
// nodes at an absolute time and returns the time the sound has died out.
// Recipes in voices*.js use them. No bus: engine.js calls the recipes.

export const TAIL = 7; // time constants to reach about -60 dB

/** White noise buffer, shared by every voice. */
export function makeNoise( ac, seconds = 2 ) {

	const n = Math.floor( ac.sampleRate * seconds );
	const buf = ac.createBuffer( 1, n, ac.sampleRate );
	const d = buf.getChannelData( 0 );
	for ( let i = 0; i < n; i ++ ) d[ i ] = Math.random() * 2 - 1;
	return buf;

}

export function filter( ac, type, freq, q = 0.7, gain = 0 ) {

	const f = ac.createBiquadFilter();
	f.type = type;
	f.frequency.value = freq;
	f.Q.value = q;
	f.gain.value = gain;
	return f;

}

/** Noise source started at `when` from a random offset, stopped at `stop`. */
export function noiseSource( ac, kit, when, stop, { rate = 1, loop = false } = {} ) {

	const s = ac.createBufferSource();
	s.buffer = kit.noise;
	s.loop = loop;
	s.playbackRate.value = rate;
	const offset = kit.rand() * Math.max( 0, kit.noise.duration - 0.5 );
	s.start( when, offset );
	if ( Number.isFinite( stop ) ) s.stop( stop );
	return s;

}

/** Gain with a fast attack to `peak` and an exponential decay of time constant `decay`. */
export function envelope( ac, when, attack, peak, decay ) {

	const g = ac.createGain();
	g.gain.value = 0;
	g.gain.setValueAtTime( 0, when );
	g.gain.linearRampToValueAtTime( peak, when + attack );
	g.gain.setTargetAtTime( 0, when + attack, decay );
	return g;

}

/**
 * Filtered noise burst.
 * @returns {number} end time
 */
export function burst( ac, kit, dest, when, { type = 'bandpass', freq = 1000, q = 0.7, attack = 0.001, decay = 0.02, gain = 1, rate = 1, sweepTo = 0, sweep = 0 } = {} ) {

	if ( gain <= 0 ) return when;
	const end = when + attack + decay * TAIL;
	const src = noiseSource( ac, kit, when, end, { rate } );
	const f = filter( ac, type, freq, q );
	if ( sweepTo > 0 ) {

		f.frequency.setValueAtTime( freq, when );
		f.frequency.exponentialRampToValueAtTime( sweepTo, when + ( sweep || attack + decay * 2 ) );

	}

	const env = envelope( ac, when, attack, gain, decay );
	src.connect( f );
	f.connect( env );
	env.connect( dest );
	return end;

}

/**
 * Decaying oscillator, with an optional pitch glide to `freqEnd` over `sweep` seconds.
 * @returns {number} end time
 */
export function tone( ac, dest, when, { type = 'sine', freq = 440, freqEnd = 0, sweep = 0.05, attack = 0.001, decay = 0.05, gain = 1, detune = 0 } = {} ) {

	if ( gain <= 0 ) return when;
	const end = when + attack + decay * TAIL;
	const o = ac.createOscillator();
	o.type = type;
	o.frequency.setValueAtTime( freq, when );
	if ( freqEnd > 0 ) o.frequency.exponentialRampToValueAtTime( freqEnd, when + sweep );
	o.detune.value = detune;
	const env = envelope( ac, when, attack, gain, decay );
	o.connect( env );
	env.connect( dest );
	o.start( when );
	o.stop( end );
	return end;

}

/** Sustained tone with a hold and a release (beeps, horn, whistle). */
export function held( ac, dest, when, { type = 'sine', freq = 880, attack = 0.005, hold = 0.12, release = 0.03, gain = 1, detune = 0 } = {} ) {

	const end = when + attack + hold + release;
	const o = ac.createOscillator();
	o.type = type;
	o.frequency.value = freq;
	o.detune.value = detune;
	const g = ac.createGain();
	g.gain.value = 0;
	g.gain.setValueAtTime( 0, when );
	g.gain.linearRampToValueAtTime( gain, when + attack );
	g.gain.setValueAtTime( gain, when + attack + hold );
	g.gain.linearRampToValueAtTime( 0, end );
	o.connect( g );
	g.connect( dest );
	o.start( when );
	o.stop( end + 0.01 );
	return { end, osc: o, gain: g };

}

/** Several sine modes at once: [freq, decay, gain] triples. */
export function modes( ac, dest, when, list, pitch = 1 ) {

	let end = when;
	for ( const [ f, decay, g ] of list ) end = Math.max( end, tone( ac, dest, when, { freq: f * pitch, decay, gain: g } ) );
	return end;

}

/** Uniform random in a..b from the kit rng. */
export const jitter = ( kit, a, b ) => a + ( b - a ) * kit.rand();
