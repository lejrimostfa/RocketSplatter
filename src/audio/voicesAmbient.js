// Continuous sounds: the generated room impulse response for indoor
// reverb and the two environment beds (outdoor wind and birds, indoor
// ventilation hum). engineBuses.js creates them once and the engine
// scheduler calls tick(). index.js drives them through setEnvironment(),
// not through the bus.

import { filter, jitter, noiseSource, tone } from './voicesKit.js';

/**
 * Impulse response samples: a few early reflections, then noise decaying
 * by 60 dB at `rt60`. Highs die faster (smoothing grows with time), with a
 * gain compensation so the level still follows the RT60 envelope.
 */
export function impulseData( length, sampleRate, rt60, rand = Math.random ) {

	const out = new Float32Array( length );
	const k = Math.log( 1000 ) / rt60;
	const pre = Math.floor( 0.005 * sampleRate );
	let lp = 0;
	for ( let i = pre; i < length; i ++ ) {

		const t = i / sampleRate;
		const c = Math.min( 0.85, t * 0.6 );
		lp += ( 1 - c ) * ( ( rand() * 2 - 1 ) - lp );
		const comp = 1 / Math.sqrt( ( 1 - c ) / ( 1 + c ) );
		const fadeIn = Math.min( 1, ( i - pre ) / ( 0.01 * sampleRate ) );
		out[ i ] = lp * comp * Math.exp( - k * t ) * fadeIn * 0.5;

	}

	for ( const ms of [ 7, 11, 17, 23, 31, 41 ] ) {

		const i = Math.floor( ms * 0.001 * sampleRate );
		if ( i < length ) out[ i ] += ( rand() < 0.5 ? - 1 : 1 ) * ( 0.5 - ms / 120 );

	}

	return out;

}

export function makeImpulse( ac, rt60 = 1.4 ) {

	const length = Math.floor( ac.sampleRate * rt60 * 1.25 );
	const buf = ac.createBuffer( 2, length, ac.sampleRate );
	for ( let ch = 0; ch < 2; ch ++ ) buf.getChannelData( ch ).set( impulseData( length, ac.sampleRate, rt60 ) );
	return buf;

}

function fader( ac, dest ) {

	const out = ac.createGain();
	out.gain.value = 0;
	out.connect( dest );
	return out;

}

/** Outdoor bed: wind gusts in filtered noise and sparse bird chirps. */
export function createOutdoorBed( ac, dest, kit ) {

	const out = fader( ac, dest );
	const src = noiseSource( ac, kit, ac.currentTime, Infinity, { loop: true } );
	const lp = filter( ac, 'lowpass', 380, 0.5 );
	const wind = ac.createGain();
	wind.gain.value = 0.03;
	src.connect( lp );
	lp.connect( wind );
	wind.connect( out );
	const birdPan = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain();
	birdPan.connect( out );
	let nextGust = 0, nextBird = ac.currentTime + jitter( kit, 2, 6 );

	function chirp( t ) {

		if ( birdPan.pan ) birdPan.pan.setValueAtTime( jitter( kit, - 0.8, 0.8 ), t );
		const n = 2 + Math.floor( kit.rand() * 4 ), base = jitter( kit, 3200, 4800 ), up = kit.rand() < 0.5;
		for ( let i = 0; i < n; i ++ ) {

			tone( ac, birdPan, t, { freq: base, freqEnd: up ? base * jitter( kit, 1.2, 1.6 ) : base / jitter( kit, 1.2, 1.5 ), sweep: 0.05, attack: 0.008, decay: 0.018, gain: jitter( kit, 0.008, 0.02 ) } );
			t += jitter( kit, 0.07, 0.15 );

		}

	}

	return {
		out,
		tick( now ) {

			if ( now >= nextGust ) {

				wind.gain.setTargetAtTime( jitter( kit, 0.012, 0.06 ), now, jitter( kit, 0.8, 2 ) );
				lp.frequency.setTargetAtTime( jitter( kit, 250, 700 ), now, 1.5 );
				nextGust = now + jitter( kit, 2, 6 );

			}

			if ( now >= nextBird ) {

				chirp( now + 0.05 );
				nextBird = now + jitter( kit, 4, 14 );

			}

		},
		stop() {

			src.stop();

		},
	};

}

/** Indoor bed: mains hum harmonics and the air of a ventilation duct. */
export function createIndoorBed( ac, dest, kit ) {

	const out = fader( ac, dest );
	const oscs = [];
	for ( const [ f, g ] of [ [ 60, 0.01 ], [ 120, 0.006 ], [ 180, 0.003 ], [ 1100, 0.0012 ] ] ) {

		const o = ac.createOscillator();
		o.frequency.value = f;
		const a = ac.createGain();
		a.gain.value = g;
		o.connect( a );
		a.connect( out );
		o.start();
		oscs.push( o );

	}

	const src = noiseSource( ac, kit, ac.currentTime, Infinity, { loop: true } );
	const lp = filter( ac, 'lowpass', 220, 0.6 );
	const vent = ac.createGain();
	vent.gain.value = 0.02;
	const lfo = ac.createOscillator();
	lfo.frequency.value = 0.13;
	const depth = ac.createGain();
	depth.gain.value = 0.006;
	lfo.connect( depth );
	depth.connect( vent.gain );
	lfo.start();
	src.connect( lp );
	lp.connect( vent );
	vent.connect( out );
	oscs.push( lfo );

	return {
		out,
		tick() {},
		stop() {

			src.stop();
			for ( const o of oscs ) o.stop();

		},
	};

}
