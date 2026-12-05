// The staff of a living level: people who keep the place and catch the
// shooters. Each is a full body (players.js, team 'staff': an orange top, no
// marker) with the SPLAT! sentry's brain (ai/warden.js) on a fixed round.
// The warden follows one target. So this picks it, each frame:
//   wanted    a combatant who fired in the last `wantedFor` seconds, or who
//             fired this round and stands within `closeRange` of him (so a
//             player who never fired, fresh from a spawn, is left alone)
//   kept      while he is suspicious, checking, alert or searching, he keeps
//             the one he had, if that one is still in the fight
//   nearest   otherwise the nearest wanted one; his eyes still decide
//             whether he sees him (the gauge, the cone, the walls)
// He hears every shot and every ball that breaks. A ball on him fills his
// gauge for the shooter at once. A catch sends the caught player to the
// cell (rules.jail: sim/rulesPoints.js).
// He is a target too. A ball that breaks on him stops him for `stunTime`:
// he sees, hears and catches nobody, and flinches (the Meshy clip of his body). The shooter scores
// `hitPoints`, at most once per `hitPointEvery` seconds per member, and every
// other member comes for him (alarm). stunTime 0: he is no target.
// His hands hold nothing: the body is posed unarmed (game/mannequin.js).
// After a shooter he runs, sometimes, and tires (levels/staffRun.js): `run` in the params.
// A player he is after who goes where he cannot follow (zones.hides: the air duct): he waits at a way
// out of it (levels/staffWait.js).
// threatFor( id ) tells the bots who is chasing them; flee() is the input that runs away from him (game/main.js).
// Bus: listens to shotFired and paintballImpact. Emits adultAwareness
// { adultId, level } (the "?" and "!" over a head, game/awareness.js),
// staffHit { staffId, name, shooterId, bodyPart, seconds, points } and
// staffNoticed { staffId, name, type, targetId, ... } for every event of a brain.

import { createWarden } from '../ai/warden.js';
import { toBodyFrame } from '../ai/botMove.js';
import { trailHips } from '../game/aimModel.js';
import { linkInput } from '../ai/botRoutes.js';
import { awarenessOf, createAwarenessMark } from '../game/awareness.js';
import { createWaits } from './staffWait.js';
import { createRunner } from './staffRun.js';

export const STAFF_DEFAULTS = {
	wantedFor: 8, closeRange: 3, // s a shot makes its shooter wanted; m: a marker this close is noticed even without a new shot
	watchAll: false, // true: everybody is watched, shot or not (the training course's guard)
	shotLoud: 22, breakLoud: 9, // m a shot and a breaking ball carry (ai/adultSenses.js)
	cellTime: 8, // s in the cell for a catch
	waitMax: 40, // s he walks to and waits at a way out of a hide (levels/staffWait.js)
	stunTime: 3, hitPoints: 1, hitPointEvery: 12, // a ball on him: s he is stopped, points for the shooter, s before he is worth points again
	fleeRange: 10, // m: a bot runs from a chasing staff member this near
	// A shop worker: sees farther and wider than the village sentry, jogs after a shooter.
	brain: { sightRange: 16, fovDeg: 100, catchRange: 1.0, loseTime: 2.5, searchTime: 6 },
};

const CHASE = new Set( [ 'suspicious', 'check', 'alert', 'search' ] );
const flat = ( a, b ) => Math.hypot( a.x - b.x, a.z - b.z );

/**
 * @param {object} o
 * @param {Array<{ id, name, spawn, route }>} o.crew   the level's staff (site zones.staff)
 * @param {( o: { id, name, spawn } ) => object} o.makeBody  a full body on the bus and in the world (players.js)
 * @param {object[]} o.players  the combatants (main.js players)
 * @param {Array<{ id, box, exits }>} [o.hides]  places the staff cannot enter, and their ways out (site zones.hides, levels/staffWait.js)
 * @param {( o: { id, model, height, player } ) => object|null} [o.makeLook]  the body a member with a `model` is drawn as
 *        (game/villager.js createVillagerBody). With one, his mannequin is hidden and only poses for the hit capsules.
 */
export function createStaff( { bus, world, rules, players, crew, makeBody, makeLook = null, rng, scene = null, params = {}, hides = [] } ) {

	const P = { ...STAFF_DEFAULTS, ...params, brain: { ...STAFF_DEFAULTS.brain, ...params.brain } };
	const lastShot = new Map();
	let time = 0, sounds = [], live = false;

	const members = crew.map( ( c ) => {

		const player = makeBody( { id: c.id, name: c.name, spawn: c.spawn } );
		if ( player.mannequin.marker ) player.mannequin.marker.visible = false;
		// Drawn as a person of the shop, as the village's mayor is (game/splat.js): the whole mannequin is hidden.
		const look = c.model && makeLook ? makeLook( { id: c.id, model: c.model, height: c.height, player } ) : null;
		if ( look ) player.mannequin.root.visible = false;
		const brain = createWarden( { id: c.id, world, route: c.route, params: P.brain, nav: world.nav?.graph ?? null, rng } );
		const mark = scene ? createAwarenessMark( { bus, adultId: c.id, parent: look ? look.root : player.mannequin.root } ) : null;
		if ( look ) look.root.rotation.order = 'YXZ'; // the flinch pitches him about his own side axis
		return { id: c.id, name: c.name, player, look, brain, mark, level: 'unaware', target: null, stunned: 0, scoredAt: - Infinity, wait: null, waited: null, runner: createRunner( { rng, params: P.run } ), pace: 'plain', chasing: false };

	} );
	const byId = new Map( members.map( ( m ) => [ m.id, m ] ) );
	const waits = createWaits( { hides, waitMax: P.waitMax, onWait: ( m, w ) => bus.emit( 'staffNoticed', { staffId: m.id, name: m.name, targetId: w.playerId, type: 'waiting', point: { x: w.exit.x, y: 0, z: w.exit.z } } ) } );

	const inFight = ( p ) => p.alive && ! rules.isJailed( p.id );
	const wanted = ( p, m ) => {

		const last = lastShot.get( p.id );
		if ( ! inFight( p ) || ( last === undefined && ! P.watchAll ) ) return false;
		return P.watchAll || time - last < P.wantedFor || flat( p.mover.state.pos, m.player.mover.state.pos ) < P.closeRange;

	};
	function pick( m ) {

		if ( m.target && inFight( m.target ) && CHASE.has( m.brain.state.mode ) ) return m.target;
		let best = null, bd = Infinity;
		for ( const p of players ) {

			if ( ! wanted( p, m ) ) continue;
			const d = flat( p.mover.state.pos, m.player.mover.state.pos );
			if ( d < bd ) { best = p; bd = d; }

		}

		return best;

	}

	const seenAs = ( p ) => { const s = p.mover.state; return { id: p.id, pos: s.pos, vel: s.vel, eyeHeight: s.eyeHeight, posture: s.posture, hidden: null, speed: s.speed }; };
	const tell = ( m, l ) => { if ( l !== m.level ) { m.level = l; bus.emit( 'adultAwareness', { adultId: m.id, level: l } ); } };

	const offs = [
		bus.on( 'shotFired', ( e ) => { lastShot.set( e.shooterId, time ); sounds.push( { kind: 'shot', point: e.origin, loudness: P.shotLoud } ); } ),
		bus.on( 'paintballImpact', ( e ) => {

			if ( e.outcome === 'break' ) sounds.push( { kind: 'impact', point: e.point, loudness: P.breakLoud } );
			// A ball on him: he knows who did it.
			const m = byId.get( e.playerId ), shooter = players.find( ( p ) => p.id === e.shooterId );
			if ( ! m || ! shooter || ! inFight( shooter ) ) return;
			m.target = shooter; m.brain.state.notice = 1;
			// A hit: he is stopped, the shooter scores, the others come.
			if ( e.outcome !== 'break' || ! live || ! ( P.stunTime > 0 ) || m.stunned > 0 ) return;
			m.stunned = P.stunTime;
			const points = time - m.scoredAt >= P.hitPointEvery ? P.hitPoints : 0;
			if ( points ) { m.scoredAt = time; rules.award?.( shooter.id, points ); }
			bus.emit( 'staffHit', { staffId: m.id, name: m.name, shooterId: shooter.id, bodyPart: e.bodyPart, seconds: P.stunTime, points } );
			api.alarm( shooter.id );

		} ),
	];

	const STILL = { moveX: 0, moveZ: 0, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false, jump: false, autoVault: false };

	const api = {

		members,

		/** One frame, after the players have moved. on: the round is on. */
		update( dt, on ) {

			time += dt; live = on;
			// Whoever is after a player gone into a hide walks to a way out of it (the target of last frame: a search keeps it).
			waits.update( time, members, players, live );
			for ( const m of members ) {

				const p = m.player, ms = p.mover.state;
				if ( ! live ) m.stunned = 0;
				const stunned = m.stunned > 0;
				m.stunned = Math.max( 0, m.stunned - dt );
				// Stopped by a ball: his brain is off. Drawn as a person he flinches back, as a mannequin he ducks.
				if ( ! stunned ) m.target = live ? pick( m ) : null;
				const o = stunned ? { input: { ...STILL, yaw: p.aim.yaw, crouch: ! m.look }, events: [] } : m.brain.think( dt, ms, { t: time, sounds: live && ! m.wait ? sounds : [], evidence: [], child: m.target && ! m.wait ? seenAs( m.target ) : null } ); // waiting at a way out: he keeps to it
				// After somebody (he saw him, or he hurries to a way out of a hide): he may run, and tires.
				const s = m.brain.state, goal = m.wait ? m.wait.exit : s.lastSeen, chasing = ! stunned && ( s.mode === 'alert' || !! m.wait ) && !! goal;
				if ( chasing && ! m.chasing ) m.runner.begin();
				m.chasing = chasing;
				const pace = m.runner.pace( dt, o.input, chasing, goal ? flat( ms.pos, goal ) : 0 );
				if ( pace === 'tired' && m.pace !== 'tired' ) bus.emit( 'staffNoticed', { staffId: m.id, name: m.name, targetId: m.target?.id ?? null, type: 'winded' } );
				m.pace = pace;
				p.aim.yaw = o.input.yaw; p.aim.pitch = 0;
				p.mover.step( dt, o.input );
				// The hips trail the gaze and the feet step round, as a bot's do (main.js).
				p.bodyYaw = trailHips( dt, ms, p.bodyYaw, p.aim.yaw );
				p.mannequin.pose( ms, dt, { aimYaw: p.aim.yaw, aimPitch: 0, bodyYaw: p.bodyYaw, alive: true, unarmed: true } );
				p.mannequin.eyeWorld( p.eye );
				world.setPlayerShape( p.id, p.mannequin.hitCapsules() );
				if ( m.look ) {

					// Stopped by a ball: his Flinch clip (game/villager.js). A body without one leans back.
					m.look.mood( stunned ? 'stunned' : m.brain.state.mode ); m.look.update( dt, ms, p.aim.yaw );
					const since = P.stunTime - m.stunned;
					m.look.root.rotation.x = stunned && ! m.look.flinches ? 0.3 * Math.exp( - 2.5 * since ) * Math.min( 1, since * 12 ) + 0.06 : 0;

				}

				for ( const e of o.events ?? [] ) {

					bus.emit( 'staffNoticed', { staffId: m.id, name: m.name, targetId: m.target?.id ?? null, ...e } );
					if ( e.type === 'caught' && e.childId ) rules.jail( e.childId, P.cellTime, m.id );

				}

				tell( m, awarenessOf( m.brain.state, m.brain.params.suspectAt ) );

			}

			sounds = [];

		},

		/** The nearest staff member chasing this player ("!") within fleeRange, or null. */
		threatFor( id, pos ) {

			let best = null, bd = P.fleeRange;
			for ( const m of members ) {

				if ( m.target?.id !== id || m.brain.state.mode !== 'alert' || m.stunned > 0 ) continue;
				const d = flat( m.player.mover.state.pos, pos );
				if ( d < bd ) { best = m; bd = d; }

			}

			return best ? best.player.mover.state.pos : null;

		},

		/**
		 * A chased bot sprints to the spot farthest from the chaser, by the level's nav. It does not fire.
		 */
		flee( p, from, spots ) {

			const pos = p.mover.state.pos;
			const goal = spots.reduce( ( a, b ) => ( flat( b, from ) > flat( a, from ) ? b : a ) );
			// By the hidden routes: the staff take none. The bot's own key, so a crawl begun is finished.
			const to = world.nav?.route( pos, goal, p.id, { sneak: true } ) ?? goal;
			if ( to.act ) return { input: linkInput( p.mover.state, to ), fire: null, sight: false };
			const dx = to.x - pos.x, dz = to.z - pos.z, l = Math.hypot( dx, dz ) || 1;
			const yaw = Math.atan2( - dx, - dz ); // yaw 0 looks down -Z
			const body = toBodyFrame( { x: dx / l, y: 0, z: dz / l }, yaw, 1 );
			return { input: { moveX: body.moveX, moveZ: body.moveZ, yaw, pitch: 0, sprint: true, crouch: false, prone: false, lean: 0, slide: false, vault: false }, fire: null, sight: false };

		},

		/**
		 * Every staff member goes after `shooterId` at once (a civilian was hit):
		 * he takes him as his target and searches from where he stands now.
		 */
		alarm( shooterId ) {

			const p = players.find( ( q ) => q.id === shooterId );
			if ( ! p || ! inFight( p ) ) return;
			lastShot.set( p.id, time );
			const at = { x: p.mover.state.pos.x, y: p.mover.state.pos.y, z: p.mover.state.pos.z };
			for ( const m of members ) {

				const s = m.brain.state;
				m.target = p;
				if ( s.mode === 'alert' || s.mode === 'scold' ) continue;
				Object.assign( s, { mode: 'search', since: time, point: at, lastSeen: at, look: null, notice: Math.max( s.notice, 0.6 ) } );
				bus.emit( 'staffNoticed', { staffId: m.id, name: m.name, targetId: p.id, type: 'alarm' } );

			}

		},

		/** A new round: everyone back on his round, nobody wanted. */
		reset() {

			lastShot.clear(); sounds = []; waits.reset( members );
			for ( const m of members ) { m.player.respawn(); m.brain.reset(); m.look?.reset(); m.target = null; m.stunned = 0; m.scoredAt = - Infinity; m.runner.reset(); m.pace = 'plain'; m.chasing = false; tell( m, 'unaware' ); }

		},

		dispose() { offs.forEach( ( o ) => o() ); for ( const m of members ) m.look?.dispose(); },

	};

	return api;

}
