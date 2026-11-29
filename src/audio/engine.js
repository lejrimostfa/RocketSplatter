// Web Audio voices of the tactical audio. It plays the descriptors that
// mix.js builds: one pooled voice per descriptor (layers, low-pass, gain,
// optional HRTF panner, sends to the indoor reverb and the outdoor slap
// echo). engineBuses.js holds the fixed graph. index.js creates the engine
// on resume() and feeds it the descriptors of bus events.
//
// Graph: voice -> dry -> master -> limiter -> destination
//        voice -> reverb send -> convolver (generated IR) -> master
//        voice -> echo send -> delay -> low-pass -> master
//        breath, beds -> master

import { MAX_VOICES, allocate } from './mix.js';
import { RECIPES } from './voices.js';
import { filter, makeNoise } from './voicesKit.js';
import { createBuses, setVec } from './engineBuses.js';

const LOOKAHEAD = 0.01; // seconds added to every start, so nothing starts in the past
const LOOP_TIMEOUT = 1.5; // a slide loop without update for this long is stopped

/** @param {BaseAudioContext} ac */
export function createEngine( ac ) {

	const kit = { noise: makeNoise( ac ), rand: Math.random };
	const buses = createBuses( ac, kit );
	const { gain } = buses;

	/** @type {any[]} */
	let voices = [];
	const counts = { played: 0, dropped: 0, evicted: 0 };
	let volume = 0.8, enabled = true, disposed = false, serial = 0;

	function release( v ) {

		for ( const n of v.nodes ) {

			try {

				n.disconnect();

			} catch ( e ) { /* already gone */ }

		}

	}

	function stopVoice( v, when ) {

		voices = voices.filter( ( x ) => x !== v );
		const t = Math.max( when, ac.currentTime );
		if ( v.loop ) v.loop.stop( t );
		v.out.gain.cancelScheduledValues( t );
		v.out.gain.setTargetAtTime( 0, t, 0.01 );
		setTimeout( () => release( v ), 200 );

	}

	function place( panner, pos ) {

		if ( panner.positionX ) setVec( panner.positionX, panner.positionY, panner.positionZ, pos );
		else panner.setPosition( pos.x, pos.y, pos.z );

	}

	function build( desc, now ) {

		const when = now + LOOKAHEAD + ( desc.delay || 0 );
		const input = gain( 1 );
		const lp = filter( ac, 'lowpass', Math.min( desc.lowpass || 20000, ac.sampleRate / 2 - 100 ), 0.5 );
		const out = gain( desc.gain );
		input.connect( lp );
		lp.connect( out );
		let tail = out, panner = null;
		if ( desc.spatial && desc.pos ) {

			panner = ac.createPanner();
			try {

				panner.panningModel = 'HRTF';

			} catch ( e ) {

				panner.panningModel = 'equalpower';

			}

			panner.distanceModel = 'inverse';
			panner.refDistance = 1;
			panner.rolloffFactor = 0; // distance gain is decided in mix.js
			place( panner, desc.pos );
			// A fly-by: the source moves along its path (mixWhizz.js).
			if ( desc.path && panner.positionX ) {

				const { from, to, time } = desc.path;
				for ( const [ k, prm ] of [ [ 'x', panner.positionX ], [ 'y', panner.positionY ], [ 'z', panner.positionZ ] ] ) {

					prm.setValueAtTime( from[ k ], when );
					prm.linearRampToValueAtTime( to[ k ], when + time );

				}

			}

			out.connect( panner );
			tail = panner;

		}

		tail.connect( buses.dry );
		const nodes = [ input, lp, out ];
		if ( panner ) nodes.push( panner );
		for ( const [ amount, bus ] of [ [ desc.reverbSend, buses.revIn ], [ desc.echoSend, buses.echoIn ] ] ) {

			if ( ! ( amount > 0.001 ) ) continue;
			const send = gain( amount, bus );
			tail.connect( send );
			nodes.push( send );

		}

		let end = when, loop = null;
		for ( const l of desc.layers || [] ) {

			const recipe = RECIPES[ l.recipe ];
			if ( ! recipe ) continue;
			const r = recipe( ac, gain( l.gain ?? 1, input ), when, l.params || {}, kit );
			if ( typeof r === 'number' ) end = Math.max( end, r );
			else if ( r && typeof r.stop === 'function' ) loop = r;

		}

		return { id: ++ serial, priority: desc.priority || 0, start: now, end: loop ? Infinity : end + 0.05, out, panner, nodes, loop, key: desc.key || null, touched: now };

	}

	/** Plays, updates or stops a voice. Returns true when a new voice started. */
	function play( desc ) {

		if ( disposed || ! enabled || ! desc ) return false;
		const now = ac.currentTime;
		const keyed = desc.key ? voices.find( ( v ) => v.key === desc.key ) : null;
		if ( desc.action === 'stop' ) {

			if ( keyed ) stopVoice( keyed, now );
			return false;

		}

		if ( desc.action === 'update' && keyed && keyed.loop ) {

			keyed.loop.update( desc.layers && desc.layers[ 0 ] ? desc.layers[ 0 ].params : {}, now );
			keyed.out.gain.setTargetAtTime( desc.gain, now, 0.05 );
			if ( keyed.panner && desc.pos ) place( keyed.panner, desc.pos );
			keyed.touched = now;
			return false;

		}

		if ( keyed ) stopVoice( keyed, now ); // a keyed one shot replaces the previous one
		const a = allocate( voices, { priority: desc.priority || 0 }, MAX_VOICES );
		if ( ! a.accept ) {

			counts.dropped ++;
			return false;

		}

		if ( a.evict ) {

			counts.evicted ++;
			stopVoice( a.evict, now );

		}

		voices.push( build( desc, now ) );
		counts.played ++;
		return true;

	}

	/** Scheduler step: frees ended voices, times out lost loops, feeds breath and beds. */
	function tick() {

		if ( disposed || ac.state !== 'running' ) return;
		const now = ac.currentTime;
		for ( const v of voices.slice() ) {

			if ( v.end < now ) {

				voices = voices.filter( ( x ) => x !== v );
				release( v );

			} else if ( v.loop && now - v.touched > LOOP_TIMEOUT ) stopVoice( v, now );

		}

		buses.tick( now );

	}

	const timer = setInterval( tick, 100 );

	return {
		ctx: ac,
		play,
		tick,
		running: () => ! disposed && ac.state === 'running',
		resume: () => ( ac.resume ? ac.resume() : Promise.resolve() ),
		setListener: buses.setListener,
		setEnvironment: buses.setEnvironment,
		setExertion: buses.setExertion,
		setMasterVolume( v ) {

			volume = Math.min( 1, Math.max( 0, Number( v ) || 0 ) );
			if ( enabled ) buses.setMaster( volume );

		},
		setEnabled( on ) {

			enabled = !! on;
			buses.setMaster( enabled ? volume : 0 );
			if ( ! enabled ) for ( const v of voices.slice() ) stopVoice( v, ac.currentTime );

		},
		stats: () => ( { voices: voices.length, maxVoices: MAX_VOICES, state: ac.state, ...counts } ),
		dispose() {

			if ( disposed ) return;
			disposed = true;
			clearInterval( timer );
			for ( const v of voices ) release( v );
			voices = [];
			buses.stop();
			if ( ac.close ) Promise.resolve( ac.close() ).catch( () => {} );

		},
	};

}
