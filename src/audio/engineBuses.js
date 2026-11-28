// Fixed part of the audio graph: master gain and limiter, the indoor reverb
// (convolver on a generated impulse response), the outdoor slap echo, the
// environment beds, the breathing and the listener. engine.js creates it
// once and routes every voice into `dry`, `revIn` and `echoIn`.

import { environmentMix } from './mixCore.js';
import { filter } from './voicesKit.js';
import { createIndoorBed, createOutdoorBed, makeImpulse } from './voicesAmbient.js';
import { createBreath } from './voicesBreath.js';

export function setVec( a, b, c, v ) {

	a.value = v.x;
	b.value = v.y;
	c.value = v.z;

}

/** @param {BaseAudioContext} ac */
export function createBuses( ac, kit ) {

	const gain = ( v, to ) => {

		const g = ac.createGain();
		g.gain.value = v;
		if ( to ) g.connect( to );
		return g;

	};

	const limiter = ac.createDynamicsCompressor();
	limiter.threshold.value = - 10;
	limiter.knee.value = 6;
	limiter.ratio.value = 8;
	limiter.attack.value = 0.002;
	limiter.release.value = 0.15;
	limiter.connect( ac.destination );
	const master = gain( 0.8, limiter );
	const dry = gain( 1, master );

	const revOut = gain( 0, master );
	const conv = ac.createConvolver();
	conv.buffer = makeImpulse( ac, environmentMix( 'indoor' ).rt60 );
	conv.connect( revOut );
	const revIn = gain( 1, conv );

	const echoOut = gain( 0, master );
	const echoLp = filter( ac, 'lowpass', 2200, 0.5 );
	echoLp.connect( echoOut );
	const echoDelay = ac.createDelay( 1 );
	echoDelay.delayTime.value = environmentMix( 'outdoor' ).echoDelay;
	echoDelay.connect( echoLp );
	const echoIn = gain( 1, echoDelay );

	const beds = { outdoor: createOutdoorBed( ac, master, kit ), indoor: createIndoorBed( ac, master, kit ) };
	const breath = createBreath( ac, dry, kit );

	return {
		gain,
		dry,
		revIn,
		echoIn,
		setEnvironment( env ) {

			const m = environmentMix( env ), t = ac.currentTime;
			revOut.gain.setTargetAtTime( m.reverb > 0.1 ? 1 : 0, t, 0.3 );
			echoOut.gain.setTargetAtTime( m.echo > 0 ? 1 : 0, t, 0.3 );
			if ( m.echoDelay ) echoDelay.delayTime.setValueAtTime( m.echoDelay, t );
			beds.outdoor.out.gain.setTargetAtTime( m.bed === 'wind' ? 1 : 0, t, 0.8 );
			beds.indoor.out.gain.setTargetAtTime( m.bed === 'hum' ? 1 : 0, t, 0.8 );

		},
		setMaster( v ) {

			master.gain.setTargetAtTime( v, ac.currentTime, 0.05 );

		},
		setExertion( x ) {

			breath.setExertion( x );

		},
		setListener( pos, f, u ) {

			const l = ac.listener;
			if ( l.positionX ) {

				setVec( l.positionX, l.positionY, l.positionZ, pos );
				setVec( l.forwardX, l.forwardY, l.forwardZ, f );
				setVec( l.upX, l.upY, l.upZ, u );

			} else if ( l.setPosition ) {

				l.setPosition( pos.x, pos.y, pos.z );
				l.setOrientation( f.x, f.y, f.z, u.x, u.y, u.z );

			}

		},
		tick( now ) {

			breath.tick( now );
			beds.outdoor.tick( now );
			beds.indoor.tick( now );

		},
		stop() {

			for ( const s of [ breath, beds.outdoor, beds.indoor ] ) {

				try {

					s.stop();

				} catch ( e ) { /* already stopped */ }

			}

		},
	};

}
