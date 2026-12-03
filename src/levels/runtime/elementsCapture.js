// The territory half of the elements mode (runtime/elements.js): two teams
// of three fight for the temple's points (game/templePoints.js) until the
// clock ends. sim/capture.js keeps who holds what and the score, and names
// the winner of the round. Here: the points drawn in the level
// (game/captureView.js), the map (game/territoryMap.js), where a body comes
// back, and what the bots go for.
// A body that was out comes back at the point of his team nearest to where
// he fell, or at his base, with no rival close to it.
// A bot that sees nobody walks to a point: the nearest his team does not
// hold, the second nearest for every other bot, so a team splits in two. With
// every point held he goes to the one a rival is taking, else to the one
// furthest from his base.
// Bus: listens to nothing of its own. sim/capture.js emits pointChanged,
// pointCaptured and territoryScore.

import { createCapture } from '../../sim/capture.js';
import { createCaptureView } from '../../game/captureView.js';
import { createTerritoryMap } from '../../game/territoryMap.js';
import { TEMPLE_POINTS, ELEMENTS_SPAWNS } from '../../game/templePoints.js';
import { pathCost } from '../../game/templeFrame.js';
import { toBodyFrame } from '../../ai/botMove.js';

const CLEAR = 10; // m, no rival this close to where a body comes back
const RETHINK = 1.5; // s between two choices of a point by the bots
const ARRIVED = 1.2; // m from the point's middle: there
const FRONTS = 2; // points a team goes for at once

export function createElementsCapture( { bus, scene, world, rules, players, you } ) {

	const byId = Object.fromEntries( players.map( ( p ) => [ p.id, p ] ) );
	const capture = createCapture( { bus, points: TEMPLE_POINTS, teamOf: ( id ) => byId[ id ]?.side } );
	const view = createCaptureView( { scene, bus, points: TEMPLE_POINTS, radius: capture.params.radius } );
	const middle = ( list ) => ( { x: list.reduce( ( a, s ) => a + s.x, 0 ) / list.length, z: list.reduce( ( a, s ) => a + s.z, 0 ) / list.length } );
	const bases = Object.entries( ELEMENTS_SPAWNS ).map( ( [ team, list ] ) => ( { team, ...middle( list ) } ) );
	const map = createTerritoryMap( { bus, points: TEMPLE_POINTS, bases, localTeam: you.side } );
	rules.config.winner = () => capture.winner(); // the round goes to the team with the most points (sim/rules.js)
	const brains = new Map(), goals = new Map(), fell = new Map();
	let thinkAt = 0, list = capture.list();
	bus.on( 'playerEliminated', ( e ) => { const p = byId[ e.playerId ]; if ( p ) fell.set( p.id, { ...p.mover.state.pos } ); } );

	// What each bot goes for.
	function choose() {

		for ( const team of Object.keys( ELEMENTS_SPAWNS ) ) {

			const base = bases.find( ( b ) => b.team === team );
			players.filter( ( p ) => ! p.local && p.side === team ).forEach( ( p, i ) => {

				const at = p.mover.state.pos, near = ( a, b ) => pathCost( at, a.pos ) - pathCost( at, b.pos );
				const open = list.filter( ( q ) => q.owner !== team ).sort( near );
				const held = list.filter( ( q ) => q.owner === team );
				const goal = open.length ? open[ i % Math.min( FRONTS, open.length ) ]
					: held.find( ( q ) => q.taker ) ?? held.sort( ( a, b ) => pathCost( base, b.pos ) - pathCost( base, a.pos ) )[ 0 ];
				goals.set( p.id, goal ?? null );
				// The brain looks for rivals where it is going.
				const brain = brains.get( p.id );
				if ( goal && brain && brain.state.init ) brain.state.assumed = { x: goal.pos.x, y: goal.pos.y, z: goal.pos.z };

			} );

		}

	}

	return {

		capture,

		/** The bots' brains (main.js). */
		bots( bots ) { for ( const b of bots ) brains.set( b.player.id, b.brain ); },

		/** A bot's input of the frame: towards his point while he sees nobody. Null: leave it to his brain. */
		move( p, input ) {

			const goal = goals.get( p.id ), brain = brains.get( p.id );
			if ( p.local || ! goal || ! p.alive || brain?.state.targetId ) return null;
			const at = p.mover.state.pos, d = Math.hypot( goal.pos.x - at.x, goal.pos.z - at.z );
			const mine = goal.owner === p.side && ! goal.taker;
			if ( d < ARRIVED || ( mine && d < 6 ) ) return mine ? null : { ...input, moveX: 0, moveZ: 0, sprint: false, slide: false, vault: false };
			const to = world.nav ? world.nav.route( at, goal.pos, p.id ) : goal.pos, l = Math.hypot( to.x - at.x, to.z - at.z );
			if ( l < 0.05 ) return null;
			return { ...input, ...toBodyFrame( { x: ( to.x - at.x ) / l, z: ( to.z - at.z ) / l }, input.yaw ), sprint: d > 14, slide: false, crouch: false, lean: 0 };

		},

		/** Where a body comes back: { x, z, yaw }. */
		spawn( p ) {

			const from = fell.get( p.id ) ?? p.mover.state.pos, team = p.side;
			const rivals = players.filter( ( o ) => o.side !== team && o.alive ).map( ( o ) => o.mover.state.pos );
			const own = ELEMENTS_SPAWNS[ team ], mates = players.filter( ( o ) => o.side === team ), n = mates.indexOf( p );
			const spots = [ ...capture.held( team ).map( ( q, i ) => { const a = ( n + i ) * 2.1; return { x: q.pos.x + Math.sin( a ) * 1.1, z: q.pos.z + Math.cos( a ) * 1.1 }; } ) ]
				.filter( ( s ) => rivals.every( ( r ) => Math.hypot( r.x - s.x, r.z - s.z ) > CLEAR ) )
				.sort( ( a, b ) => pathCost( from, a ) - pathCost( from, b ) );
			const base = own[ n % own.length ];
			const s = spots[ 0 ];
			// Not nearer than his base: a held point further than the base is no help.
			if ( ! s || pathCost( from, s ) > pathCost( from, base ) ) return base;
			return { ...s, yaw: Math.atan2( s.x - from.x, s.z - from.z ) }; // facing where he fell

		},

		newRound() { capture.reset(); goals.clear(); fell.clear(); thinkAt = 0; },

		update( t, live ) {

			if ( live ) capture.update( t, players.map( ( p ) => ( { id: p.id, team: p.side, pos: p.mover.state.pos, alive: p.alive && ! p.mover.state.inverted } ) ) );
			list = capture.list();
			if ( live && t >= thinkAt ) { thinkAt = t + RETHINK; choose(); }
			view.update( t, list );
			map.update( list, players.map( ( p ) => ( { x: p.mover.state.pos.x, z: p.mover.state.pos.z, yaw: p.aim.yaw, team: p.side, local: !! p.local, alive: p.alive } ) ) );

		},

	};

}
