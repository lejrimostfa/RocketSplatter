// The training course's rules: which stand is the current one, when it is
// done, when it must be done again. No three.js: the runtime
// (levels/runtime/training.js) draws what this decides, and the tests run it
// with a bare mover.
// In a stand of boards, a ball on a cutout to spare (a civilian) is a stand done wrong.
// A stand with a firing line (`line`, metres from its start) counts a board only for a ball fired from behind it.
// A stand is done when the body reaches its line, 2 m before its gate, by
// its rule (levels/training/stands.js). Then its gate opens: the gate's
// collider drops under the floor, and the next stand starts when the body
// passes it. A stand done wrong sends the body back to the stand's start.
// A stand with a `shooter` rule has a fixed gun: it fires at a steady rhythm at where the body stands, and a body whose eyes are
// over the cover (the banks) when it fires is hit: the stand starts again. A rule `lob` counts a board only for a ball that
// came down on it (its path fell at least that much per metre). A rule `pop` makes the cutouts rise by surprise (levels/training/pop.js).
// Bus: listens to slideStarted, shotFired, paintballImpact, reloadEnded and
// staffNoticed (the guard saw the body). Emits
//   standHint     { index, text }                 a word of advice, nothing starts again
//   standChanged  { index, total, title, text }   a stand becomes the current one
//   standCleared  { index, title, seconds, skipped }
//   standFailed   { index, text }
//   targetDown    { index, targetId, left }
//   shooterFired  { index, post, at, hit }        the fixed gun fired: from post to at ( { x, y, z } ), hit: it hit the body
//   cutoutRose / cutoutLowered { index, targetId, armed }   a cutout of a `pop` stand rises, goes down unhit
//   courseFinished { seconds, medal }             past the last gate. medal: 'gold' | 'silver' | 'bronze' | null (levels/training/medal.js)
// The runtime listens to these for the gates, the boards and the gun's flash; the HUD for its panel.

import { createPops } from './pop.js';
import { medalFor } from './medal.js';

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
	const home = new Map( [ ...stands.map( ( s ) => s.gate ), ...stands.flatMap( ( s ) => [ ...s.targets, ...s.spares ] ) ].map( ( id ) => [ id, byId.get( id ).center.y ] ) );
	const sunk = new Set();
	const sink = ( id, down ) => { byId.get( id ).center.y = home.get( id ) - ( down ? DOWN : 0 ); if ( down ) sunk.add( id ); else sunk.delete( id ); };
	let k = 0, done = false, since = 0, runFrom = null, slid = false, t = 0, began = null, finished = false;
	let lean = 0, shotLeaning = false, hinted = false, at = 0, shotBehind = true, hintedLine = false;
	const noted = new Set(), felled = new Set();
	let pops = null, nextShot = Infinity, skips = 0, down = 0;
	const cur = () => stands[ k ];
	const startOf = ( s ) => ( { x: s.x0 + 1.2, y: 0, z: 0 } );

	/** A stand's gun and its cutouts start over: the gun waits `first` s, every cutout is down. */
	function arm( s ) {

		nextShot = s.rule?.shooter ? t + s.rule.shooter.first : Infinity;
		pops = null;
		if ( ! s.pop ) return;
		const x = ( id ) => byId.get( id ).center.x;
		pops = createPops( [ ...s.targets.map( ( id ) => ( { id, armed: true, x: x( id ) } ) ), ...s.spares.map( ( id ) => ( { id, armed: false, x: x( id ) } ) ) ],
			// The stand names its own cutouts; in the course their ids carry the stand's.
			{ ...s.pop, with: Object.fromEntries( Object.entries( s.pop.with ?? {} ).map( ( [ a, b ] ) => [ `${ s.id }_${ a }`, `${ s.id }_${ b }` ] ) ) } );
		pops.start( t );
		for ( const id of pops.ids ) sink( id, true );

	}

	function begin( index ) {

		k = index; done = false; since = t; runFrom = null; slid = false; hinted = false; hintedLine = false; noted.clear(); felled.clear(); down = 0;
		const s = cur();
		arm( s );
		bus.emit( 'standChanged', { index: k, total: stands.length, title: s.title, text: s.text } );

	}

	function clear( skipped = false ) {

		if ( done ) return;
		const s = cur();
		done = true;
		if ( skipped ) skips ++;
		sink( s.gate, true );
		if ( pops ) for ( const id of pops.ids ) sink( id, true );
		bus.emit( 'standCleared', { index: k, title: s.title, seconds: t - since, skipped } );

	}

	function fail( text ) {

		const s = cur();
		runFrom = null; slid = false;
		for ( const id of s.targets ) sink( id, false );
		felled.clear(); arm( s );
		bus.emit( 'standFailed', { index: k, text } );
		send( startOf( s ) );

	}

	/** A thing done once, by name: 'reload', 'wipe'. The stand whose rule asks for them is done when all are. */
	function note( name ) {

		const need = cur().rule?.notes;
		if ( done || began === null || ! need?.includes( name ) || noted.has( name ) ) return;
		noted.add( name );
		const left = need.filter( ( n ) => ! noted.has( n ) );
		if ( left.length ) bus.emit( 'standHint', { index: k, text: `Done: ${ name }. Still to do: ${ left.join( ', ' ) }.` } ); else clear();

	}

	const offs = [
		// A stand with a rule `topple`: so many of its own runs of shelves must lie, pushed over by the body (levels/toppleWire.js).
		bus.on( 'shelfLanded', ( e ) => { const s = cur(); if ( done || began === null || ! s.rule?.topple || e.byId !== playerId || ! e.runId.startsWith( s.id + '_' ) ) return; if ( ++ down >= s.rule.topple ) clear(); } ),
		bus.on( 'slideStarted', ( e ) => { if ( e.playerId === playerId ) slid = true; } ),
		bus.on( 'shotFired', ( e ) => { if ( e.shooterId === playerId ) { shotLeaning = Math.abs( lean ) > 0.3; shotBehind = ! cur().line || at <= cur().line + 0.25; } } ),
		bus.on( 'reloadEnded', ( e ) => { if ( e.playerId === playerId && e.done ) note( 'reload' ); } ),
		bus.on( 'staffNoticed', ( e ) => { if ( e.type === 'sawChild' && e.targetId === playerId && cur().rule?.guard && ( ! e.staffId || e.staffId === cur().guard?.id ) && ! done && began !== null ) fail( cur().caught ?? 'The guard saw you. Wait behind a crate while he looks, move while he walks.' ); } ),
		bus.on( 'paintballImpact', ( e ) => {

			const s = cur();
			if ( done || ! s.rule?.targets ) return;
			if ( s.spares.includes( e.colliderId ) ) return pops && ! pops.isUp( e.colliderId ) ? undefined : fail( 'You hit a civilian. Armed and masked: fire. Empty hands: hold.' );
			if ( ! s.targets.includes( e.colliderId ) || sunk.has( e.colliderId ) ) return;
			if ( ! shotBehind ) { if ( ! hintedLine ) bus.emit( 'standHint', { index: k, text: 'That ball was fired past the yellow line. Go back behind it: a board only counts from there.' } ); hintedLine = true; return; }
			if ( s.rule.lean && ! shotLeaning ) { if ( ! hinted ) bus.emit( 'standHint', { index: k, text: 'That ball was fired standing straight. Hold E or Q, then fire.' } ); hinted = true; return; }
			if ( s.rule.lob ) {

				const v = e.velocity, fall = v ? - v.y / ( Math.hypot( v.x, v.z ) || 1 ) : 0;
				if ( fall < s.rule.lob ) { if ( ! hinted ) bus.emit( 'standHint', { index: k, text: 'That ball hit the board flat. Aim up so it flies over the wall and drops on the board.' } ); hinted = true; return; }

			}

			sink( e.colliderId, true ); felled.add( e.colliderId ); pops?.hit( e.colliderId );
			const left = s.targets.filter( ( id ) => ! felled.has( id ) ).length;
			bus.emit( 'targetDown', { index: k, targetId: e.colliderId, left } );
			if ( ! left ) clear();

		} ),
	];

	return {

		get index() { return k; },
		get done() { return done; },
		get finished() { return finished; },
		/** True while a cutout can be hit: a board always, a cutout of a `pop` stand only when it has risen. */
		isUp: ( id ) => ! sunk.has( id ),
		/** True while a gate or a board is under the floor. */
		isDown: ( id ) => sunk.has( id ),
		startOf: ( index = k ) => startOf( stands[ index ] ),

		/** One frame. body: the mover's state ({ pos, eyeHeight }). now: seconds. */
		update( body, now ) {

			t = now; lean = body.lean ?? 0;
			if ( began === null ) { began = t; begin( 0 ); }
			const s = cur(), u = body.pos.x - s.x0, r = s.rule ?? {};
			at = u;
			if ( done ) {

				if ( k + 1 < stands.length ) { if ( u > s.length + 0.6 ) begin( k + 1 ); } else if ( ! finished && u > s.length + 1.5 ) { finished = true; bus.emit( 'courseFinished', { seconds: t - began, medal: medalFor( t - began, skips > 0 ) } ); }
				return;

			}

			if ( pops ) {

				for ( const p of pops.update( t, body.pos.x ) ) {

					sink( p.id, p.to !== 'up' );
					bus.emit( p.to === 'up' ? 'cutoutRose' : 'cutoutLowered', { index: k, targetId: p.id, armed: pops.schedule().find( ( q ) => q.id === p.id ).armed } );
					if ( p.to === 'escaped' ) return fail( 'An armed cutout got away. Hit each one within 3.5 s of its rising.' );

				}

			}

			if ( r.shooter && t >= nextShot ) {

				const g = r.shooter, hit = u >= g.from && u <= g.to && body.pos.y + body.eyeHeight > g.cover;
				nextShot = t + g.every;
				bus.emit( 'shooterFired', { index: k, post: { x: s.x0 + g.post.u, y: g.post.y, z: g.post.z }, at: { x: body.pos.x, y: body.pos.y + 1.6, z: body.pos.z }, hit } );
				if ( hit ) return fail( 'The gun hit you: your head was over the bank. Crouch and stay low to the end of the trench.' );

			}

			if ( r.time ) { if ( u < LINE ) runFrom = null; else if ( runFrom === null ) runFrom = t; }
			if ( r.head && u > r.from && u < r.to && body.pos.y + body.eyeHeight > r.head ) return fail( 'Your head showed over the bank. Stay crouched all the way.' );
			if ( r.targets || r.notes || u < s.length - LINE ) return;
			if ( r.time && t - runFrom > r.time ) return fail( `Too slow: ${ ( t - runFrom ).toFixed( 1 ) } s. Hold Shift all the way.` );
			if ( r.slide && ! slid ) return fail( 'You did not slide. Run, then press F or C before the bar.' );
			clear();

		},

		/** Opens the current stand's gate without doing it (the skip key). */
		skip() { clear( true ); },
		note,

		/** Everything as at the start: gates shut, boards up, the first stand. The caller puts the body at startOf( 0 ). */
		reset() {

			for ( const id of [ ...sunk ] ) sink( id, false );
			finished = false; began = null; k = 0; done = false; skips = 0; pops = null; felled.clear(); nextShot = Infinity;

		},

		dispose() { offs.forEach( ( o ) => o() ); },

	};

}
