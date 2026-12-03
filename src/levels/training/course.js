// The training course's rules: which stand is the current one, when it is
// done, when it must be done again. No three.js: the runtime
// (levels/runtime/training.js) draws what this decides, and the tests run it
// with a bare mover.
// In a stand of boards, a ball on a cutout to spare (a civilian) is a stand done wrong.
// A stand is done when the body reaches its line, 2 m before its gate, by
// its rule (levels/training/stands.js). Then its gate opens: the gate's
// collider drops under the floor, and the next stand starts when the body
// passes it. A stand done wrong sends the body back to the stand's start.
// Bus: listens to slideStarted and paintballImpact. Emits
//   standChanged  { index, total, title, text }   a stand becomes the current one
//   standCleared  { index, title, seconds, skipped }
//   standFailed   { index, text }
//   targetDown    { index, targetId, left }
//   courseFinished { seconds }                    past the last gate
// The runtime listens to these for the gates and the boards; the HUD for its panel.

const LINE = 2, DOWN = 10;

/**
 * @param {object} o
 * @param {{ on: Function, emit: Function }} o.bus
 * @param {object[]} o.stands     layoutCourse().stands
 * @param {object[]} o.colliders  the world's: gates and boards are moved in it
 * @param {string} o.playerId
 * @param {( pos: { x, y, z } ) => void} o.send  puts the body somewhere (a stand done wrong)
 */
export function createCourse( { bus, stands, colliders, playerId, send } ) {

	const byId = new Map( colliders.map( ( c ) => [ c.id, c ] ) );
	const home = new Map( [ ...stands.map( ( s ) => s.gate ), ...stands.flatMap( ( s ) => s.targets ) ].map( ( id ) => [ id, byId.get( id ).center.y ] ) );
	const sunk = new Set();
	const sink = ( id, down ) => { byId.get( id ).center.y = home.get( id ) - ( down ? DOWN : 0 ); if ( down ) sunk.add( id ); else sunk.delete( id ); };
	let k = 0, done = false, since = 0, runFrom = null, slid = false, t = 0, began = null, finished = false;
	const cur = () => stands[ k ];
	const startOf = ( s ) => ( { x: s.x0 + 1.2, y: 0, z: 0 } );

	function begin( index ) {

		k = index; done = false; since = t; runFrom = null; slid = false;
		const s = cur();
		bus.emit( 'standChanged', { index: k, total: stands.length, title: s.title, text: s.text } );

	}

	function clear( skipped = false ) {

		if ( done ) return;
		const s = cur();
		done = true;
		sink( s.gate, true );
		bus.emit( 'standCleared', { index: k, title: s.title, seconds: t - since, skipped } );

	}

	function fail( text ) {

		const s = cur();
		runFrom = null; slid = false;
		for ( const id of s.targets ) sink( id, false );
		bus.emit( 'standFailed', { index: k, text } );
		send( startOf( s ) );

	}

	const offs = [
		bus.on( 'slideStarted', ( e ) => { if ( e.playerId === playerId ) slid = true; } ),
		bus.on( 'paintballImpact', ( e ) => {

			const s = cur();
			if ( done || ! s.rule?.targets ) return;
			if ( s.spares.includes( e.colliderId ) ) return fail( 'You hit a civilian. Armed and masked: fire. Empty hands: hold.' );
			if ( ! s.targets.includes( e.colliderId ) || sunk.has( e.colliderId ) ) return;
			sink( e.colliderId, true );
			const left = s.targets.filter( ( id ) => ! sunk.has( id ) ).length;
			bus.emit( 'targetDown', { index: k, targetId: e.colliderId, left } );
			if ( ! left ) clear();

		} ),
	];

	return {

		get index() { return k; },
		get done() { return done; },
		get finished() { return finished; },
		/** True while a gate or a board is under the floor. */
		isDown: ( id ) => sunk.has( id ),
		startOf: ( index = k ) => startOf( stands[ index ] ),

		/** One frame. body: the mover's state ({ pos, eyeHeight }). now: seconds. */
		update( body, now ) {

			t = now;
			if ( began === null ) { began = t; begin( 0 ); }
			const s = cur(), u = body.pos.x - s.x0, r = s.rule ?? {};
			if ( done ) {

				if ( k + 1 < stands.length ) { if ( u > s.length + 0.6 ) begin( k + 1 ); } else if ( ! finished && u > s.length + 1.5 ) { finished = true; bus.emit( 'courseFinished', { seconds: t - began } ); }
				return;

			}

			if ( r.time ) { if ( u < LINE ) runFrom = null; else if ( runFrom === null ) runFrom = t; }
			if ( r.head && u > r.from && u < r.to && body.pos.y + body.eyeHeight > r.head ) return fail( 'Your head showed over the bank. Stay crouched all the way.' );
			if ( r.targets || u < s.length - LINE ) return;
			if ( r.time && t - runFrom > r.time ) return fail( `Too slow: ${ ( t - runFrom ).toFixed( 1 ) } s. Hold Shift all the way.` );
			if ( r.slide && ! slid ) return fail( 'You did not slide. Run, then press F or C before the bar.' );
			clear();

		},

		/** Opens the current stand's gate without doing it (the skip key). */
		skip() { clear( true ); },

		/** Everything as at the start: gates shut, boards up, the first stand. The caller puts the body at startOf( 0 ). */
		reset() {

			for ( const id of [ ...sunk ] ) sink( id, false );
			finished = false; began = null; k = 0; done = false;

		},

		dispose() { offs.forEach( ( o ) => o() ); },

	};

}
