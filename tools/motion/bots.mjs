// Bot behaviour shots: the same staging filmed against two servers, before
// and after a change to the bots' choices (src/ai). The bot thinks for
// itself; only the player and the other bots are scripted.
//   node ../trailer/shoot.mjs bots.mjs <outDir> all 960 540
// (run from tools/motion; PORT=<n> picks the dev server.)
// Film "before" from a detached worktree at the base commit, on its own port.
// Each setup sets the bot's numbers itself (S.params.bot), so the "after" bot
// has the temperament the shot is about whatever its index in the match.
// B1 dodge     match: the player fires near misses at a bot in the open.
// B2 flee      match: a bot short of paint meets the player.
// B3 ambush    match: a bot behind a barricade, the player seen, gone, back.
// B4 hide      supermarket car park: a bot faces two enemies, a car beside it.
import { HELPERS as H1 } from '../trailer/shots.mjs';

const EXTRA = ( F ) => {

	// The local player from a script, through its input: a game.script (F.drive) would stand the bots down.
	F.pilot = ( fn ) => {

		game.script( null );
		F.realRead ??= game.input.read;
		game.input.read = () => {

			const base = F.realRead.call( game.input ), pl = game.you;
			const m = { moveX: 0, moveZ: 0, yaw: pl.aim.yaw, pitch: pl.aim.pitch, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false };
			const e = { ...base.edges, fire: false, aim: false };
			fn( pl, 1 / 60, m, e );
			return { move: { ...base.move, ...m }, edges: e };

		};

	};

	// The player aims at a point and fires at the given times, on the sight.
	F.shootAt = ( times, aimAt, onSight = true ) => F.pilot( ( pl, dt, m, e ) => {

		const s = pl.mover.state, eye = { x: s.pos.x, y: s.pos.y + s.eyeHeight, z: s.pos.z }, p = aimAt();
		m.yaw = F.yawTo( s.pos, p.x, p.z );
		m.pitch = Math.atan2( p.y - eye.y, Math.hypot( p.x - eye.x, p.z - eye.z ) );
		e.aim = onSight; e.fire = F.fireAt( film.t, times );

	} );
	// The bot's own numbers for the shot, and a log of its modes for events.json.
	// search: { x, z } sends it walking there in the open from its first frame (mode search), the same before and after.
	F.tune = ( i, params, search = null ) => {

		const b = game.bots[ i ];
		Object.assign( b.brain.params, params );
		const think = b.brain.think;
		let sent = ! search;
		b.brain.think = ( ...a ) => {

			const st = b.brain.state;
			if ( ! sent && st.init ) { sent = true; st.mode = 'search'; st.until = 1e9; st.spot = null; st.assumed = { x: search.x, y: 0, z: search.z }; }
			const o = think( ...a ), d = o.debug || {}, k = `${ d.mode } ${ d.dodge ?? '' } ${ d.hide ?? '' }${ d.ambush ? ' ambush' : '' }`;
			if ( k !== F.lastMode ) { F.lastMode = k; ( window.modes ??= [] ).push( [ + film.t.toFixed( 2 ), k ] ); }
			return o;

		};

	};
	// The player cannot be put out: a ball on him counts as a bounce. So the round goes on and the bot keeps fighting.
	F.shield = () => {

		if ( F.shielded ) return;
		F.shielded = true;
		const emit = game.bus.emit;
		game.bus.emit = ( type, e ) => emit.call( game.bus, type, type === 'paintballImpact' && e && e.playerId === game.you.id ? { ...e, outcome: 'bounce' } : e );

	};
	// The chest of bot i, moved by ( dx, dz ): a function, read when the player aims.
	F.chest = ( i, dx = 0, dz = 0 ) => () => { const p = game.bots[ i ].player.mover.state.pos; return { x: p.x + dx, y: p.y + 1.15, z: p.z + dz }; };
	F.follow = ( pl, off, look = [ 0, 0.8, 0 ] ) => { const p = pl.mover.state.pos; F.cam( [ p.x + off[ 0 ], off[ 1 ], p.z + off[ 2 ] ], [ p.x + look[ 0 ], look[ 1 ], p.z + look[ 2 ] ] ); };
	return F;

};

export const HELPERS = { toString: () => '() => ( ' + EXTRA.toString() + ' )( ( ' + H1.toString() + ' )() )' };

export const shots = [

	// A bot walks down the east lane; from its flank the player fires six balls 1 m ahead of it.
	// Before: it ducks where it is. After: it strafes, drops flat or slides.
	{ id: 'B1', url: 'match', dur: 7, params: { bot: { dodgeChance: 1, dodgeStrafe: 0.6, dodgeSlide: 0.1, dodgeProne: 0.3, fleeOutnumbered: Infinity, fleeOnHit: 0, fleeAmmo: 0, aggression: 0 } },
		setup( S ) {

			F.reset(); F.idle( 1 );
			window.modes = []; F.lastMode = ''; F.shield();
			F.place( game.bots[ 1 ].player, - 8, - 13, 0 );
			F.place( game.you, 0.5, 8, - Math.PI / 2 );
			F.place( game.bots[ 0 ].player, 7.5, 9, 0 );
			F.tune( 0, S.params.bot, { x: 7.5, z: - 12 } );
			F.shootAt( [ 2.0, 2.7, 3.4, 4.1, 4.8, 5.5 ], F.chest( 0, 0, - 1 ), false );

		}, frame( S ) { F.follow( game.bots[ 0 ].player, [ 1.2, 1.7, 3.8 ], [ - 0.5, 0.8, 0 ] ); } },

	// The bot has 30 balls left. Before: it fights on until dry and reloads where it stands. After: it falls back to cover and reloads there.
	{ id: 'B2', url: 'match', dur: 9, params: { bot: { fleeAmmo: 0.35, fleeOutnumbered: Infinity, fleeOnHit: 0, dodgeChance: 0, hideUnderChance: 0, aggression: 0.05 } },
		setup( S ) {

			F.reset(); F.idle( 1 );
			window.modes = []; F.lastMode = ''; F.shield();
			F.place( game.bots[ 1 ].player, 8, - 13, 0 );
			F.place( game.you, - 4.5, - 7, Math.PI );
			const b = game.bots[ 0 ].player;
			F.place( b, - 3, 3, 0 );
			b.ammo.state.hopper = 30;
			F.tune( 0, S.params.bot );
			F.shootAt( [], F.chest( 0 ), true );

		}, frame( S ) { F.cam( [ 4, 7, 16 ], [ - 3.5, 0.3, 2 ] ); } },

	// Seen at the far end, the player goes behind the bunker, then steps out again at 4.5 s.
	// Before: a short peek, back down. After: an ambush, out at the edge, the marker up, waiting.
	{ id: 'B3', url: 'match', dur: 9, params: { bot: { ambush: 0.9, aggression: 0, holdMin: 0.6, holdMax: 1.2, peekMax: 2, fleeOutnumbered: Infinity, fleeOnHit: 0, fleeAmmo: 0, dodgeChance: 0 } },
		setup( S ) {

			F.reset(); F.idle( 1 );
			window.modes = []; F.lastMode = ''; F.shield();
			F.place( game.bots[ 1 ].player, 8, - 13, 0 );
			F.place( game.bots[ 0 ].player, 4.6, 7.8, 0 );
			F.place( game.you, 0.8, - 5, 0 );
			F.tune( 0, S.params.bot );
			F.pilot( ( pl, dt, m ) => {

				const t = film.t;
				// Out in the open, then behind the bunker at (3.6, -6.4), then out again.
				if ( t < 1.2 ) F.walkTo( pl, m, 0.8, - 5, dt );
				else if ( t < 4.5 ) F.walkTo( pl, m, 3.6, - 7.6, dt );
				else F.walkTo( pl, m, 1.5, - 7.6, dt );
				m.crouch = t >= 2.4 && t < 4.5;

			} );

		}, frame( S ) { F.follow( game.bots[ 0 ].player, [ 1.6, 1.7, 3.2 ], [ - 1.5, 1.1, - 6 ] ); } },

	// Supermarket car park, free for all. The player and a second bot stand east along the aisle.
	// Before: the bot fights from the aisle. After: outnumbered, it crawls under the car beside it and fires from there.
	{ id: 'B4', url: 'supermarket', dur: 12, env: 'outdoor', params: { bot: { fleeOutnumbered: 1, hideUnderChance: 1, hideMin: 20, hideMax: 20, fleeOnHit: 0, fleeAmmo: 0, dodgeChance: 0, aggression: 0 } },
		setup( S ) {

			F.reset();
			for ( let i = 1; i < game.bots.length; i ++ ) F.idle( i );
			window.modes = []; F.lastMode = ''; F.shield();
			for ( let i = 2; i < game.bots.length; i ++ ) F.place( game.bots[ i ].player, - 20 + 8 * i, - 30, 0 );
			F.place( game.bots[ 0 ].player, - 8.6, 30.6, - Math.PI / 2 );
			F.place( game.bots[ 1 ].player, 4, 31.2, Math.PI / 2 );
			F.place( game.you, 3, 30.2, Math.PI / 2 );
			F.tune( 0, S.params.bot );
			F.shootAt( [], F.chest( 0 ), true );

		}, frame( S ) { F.cam( [ - 11, 1.6, 29.6 ], [ - 6.5, 0.4, 31.5 ] ); } },

];
