// A strict stand-in for AudioContext in node. It records nodes and throws
// where a browser throws: non finite values, exponential ramps to zero,
// connecting to nothing, starting a source twice.

const finite = ( name, ...xs ) => {

	for ( const x of xs ) if ( ! Number.isFinite( x ) ) throw new TypeError( `${ name }: non finite ${ x }` );

};

class Param {

	constructor( v = 0 ) {

		this._v = v;
		this.events = [];

	}

	get value() {

		return this._v;

	}

	set value( v ) {

		finite( 'value', v );
		this._v = v;

	}

	setValueAtTime( v, t ) {

		finite( 'setValueAtTime', v, t );
		this.events.push( [ 'set', v, t ] );
		return this;

	}

	linearRampToValueAtTime( v, t ) {

		finite( 'linearRamp', v, t );
		this.events.push( [ 'lin', v, t ] );
		return this;

	}

	exponentialRampToValueAtTime( v, t ) {

		finite( 'expRamp', v, t );
		if ( v <= 0 ) throw new RangeError( 'exponential ramp to a value <= 0' );
		this.events.push( [ 'exp', v, t ] );
		return this;

	}

	setTargetAtTime( v, t, c ) {

		finite( 'setTarget', v, t, c );
		if ( c <= 0 ) throw new RangeError( 'time constant <= 0' );
		this.events.push( [ 'target', v, t, c ] );
		return this;

	}

	cancelScheduledValues( t ) {

		finite( 'cancel', t );
		return this;

	}

}

class Node {

	constructor( ctx, params = {} ) {

		this.context = ctx;
		this.outs = new Set();
		for ( const [ k, v ] of Object.entries( params ) ) this[ k ] = new Param( v );
		ctx.created ++;

	}

	connect( n ) {

		if ( ! n || ! ( n instanceof Node || n instanceof Param ) ) throw new TypeError( 'connect to a non node' );
		this.outs.add( n );
		return n;

	}

	disconnect() {

		this.outs.clear();

	}

}

class Source extends Node {

	start( when = 0 ) {

		finite( 'start', when );
		if ( this.started ) throw new Error( 'start called twice' );
		this.started = true;

	}

	stop( when = 0 ) {

		finite( 'stop', when );
		if ( ! this.started ) throw new Error( 'stop before start' );

	}

}

export function createMockAudioContext( sampleRate = 48000 ) {

	const ctx = {
		sampleRate, currentTime: 0, state: 'running', created: 0,
		resume: () => {

			ctx.state = 'running';
			return Promise.resolve();

		},
		close: () => {

			ctx.state = 'closed';
			return Promise.resolve();

		},
	};
	ctx.destination = new Node( ctx );
	ctx.listener = { positionX: new Param(), positionY: new Param(), positionZ: new Param(), forwardX: new Param(), forwardY: new Param(), forwardZ: new Param( - 1 ), upX: new Param(), upY: new Param( 1 ), upZ: new Param() };
	ctx.createGain = () => new Node( ctx, { gain: 1 } );
	ctx.createBiquadFilter = () => Object.assign( new Node( ctx, { frequency: 350, Q: 1, gain: 0, detune: 0 } ), { type: 'lowpass' } );
	ctx.createOscillator = () => Object.assign( new Source( ctx, { frequency: 440, detune: 0 } ), { type: 'sine' } );
	ctx.createBufferSource = () => Object.assign( new Source( ctx, { playbackRate: 1, detune: 0 } ), { buffer: null, loop: false } );
	ctx.createPanner = () => Object.assign( new Node( ctx, { positionX: 0, positionY: 0, positionZ: 0, orientationX: 1, orientationY: 0, orientationZ: 0 } ), { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: 1, rolloffFactor: 1 } );
	ctx.createStereoPanner = () => new Node( ctx, { pan: 0 } );
	ctx.createDelay = () => new Node( ctx, { delayTime: 0 } );
	ctx.createConvolver = () => Object.assign( new Node( ctx ), { buffer: null } );
	ctx.createDynamicsCompressor = () => new Node( ctx, { threshold: - 24, knee: 30, ratio: 12, attack: 0.003, release: 0.25 } );
	ctx.createBuffer = ( channels, length, rate ) => {

		const data = Array.from( { length: channels }, () => new Float32Array( length ) );
		return { numberOfChannels: channels, length, sampleRate: rate, duration: length / rate, getChannelData: ( i ) => data[ i ] };

	};

	return ctx;

}
