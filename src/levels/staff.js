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
// gauge for the shooter at once. A catch by a guard sends the caught player
// to the cell (rules.jail: sim/rulesPoints.js). A member with `jails: false`
// in the crew (a shop worker) cannot: he shouts at him, shoves him `shove`
// m/s away and calls the guards, who come for him from where they stand.
// He is a target too. A ball that breaks on him stops him for `stunTime`:
// he sees, hears and catches nobody, and flinches (levels/staffFrame.js: one member's frame). He is worth
// no point (the user, 2026-12-06: else the staff paid better than the rivals). `hitPoints` gives some back,
// at most once per `hitPointEvery` seconds per member. Every other member comes for him (alarm).
// stunTime 0: he is no target.
// His hands hold nothing: the body is posed unarmed (game/mannequin.js).
// After a shooter he runs, sometimes, and tires (levels/staffRun.js): `run` in the params. One member's frame: levels/staffFrame.js.
// Amnesia (the user, 2026-12-06): a shooter no member has seen and who has not fired for `forgetAfter`
// seconds is forgotten. Whoever was after him gives up, and the 3 m rule no longer holds for him: before,
// a single shot made a player catchable for the whole round.
// A player he is after who goes where he cannot follow (zones.hides: the air duct): he waits at a way
// out of it (levels/staffWait.js).
// threatFor( id ) tells the bots who is chasing them; flee() is the input that runs away from him (levels/staffFlee.js, game/main.js).
// Bus: listens to shotFired and paintballImpact. Emits adultAwareness
// { adultId, level } (the "?" and "!" over a head, game/awareness.js),
// staffHit { staffId, name, shooterId, bodyPart, seconds, points } and
// staffNoticed { staffId, name, type, targetId, ... } for every event of a brain,
// 'scolded' (a worker shoved him off), 'called' (a guard is sent for him, from a worker) and 'forgot' (amnesia).

import { createWarden } from '../ai/warden.js';
import { createAwarenessMark } from '../game/awareness.js';
import { createWaits } from './staffWait.js';
import { createRunner } from './staffRun.js';
import { createMemberStep, tellLevel } from './staffFrame.js';
import { chaserOf, fleeInput } from './staffFlee.js';

export const STAFF_DEFAULTS = {
	wantedFor: 8, closeRange: 3, // s a shot makes its shooter wanted; m: a marker this close is noticed even without a new shot
	watchAll: false, // true: everybody is watched, shot or not (the training course's guard)
	shotLoud: 22, breakLoud: 9, // m a shot and a breaking ball carry (ai/adultSenses.js)
	cellTime: 8, // s in the cell for a catch
	shove: 4.5, // m/s a worker who catches a shooter pushes him off with
	workDeaf: 9, // m: at work on a shelf (levels/toppleJobs.js) he only minds a noise this near
	waitMax: 20, // s he walks to and waits at a way out of a hide (levels/staffWait.js): no longer than he remembers
	forgetAfter: 20, // s after the last time a member saw a shooter, or heard of him, before he is forgotten
	stunTime: 3, hitPoints: 0, hitPointEvery: 12, // a ball on him: s he is stopped, points for the shooter (none), s before he is worth points again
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
	const lastShot = new Map(), seenAt = new Map(); // id -> time of his last shot; id -> last time a member saw him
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
		return { id: c.id, name: c.name, jails: c.jails !== false, player, look, brain, mark, level: 'unaware', target: null, stunned: 0, scoredAt: - Infinity, wait: null, waited: null, job: null, busy: null, runner: createRunner( { rng, params: P.run } ), pace: 'plain', chasing: false };

	} );
	const byId = new Map( members.map( ( m ) => [ m.id, m ] ) );
	const waits = createWaits( { hides, waitMax: P.waitMax, onWait: ( m, w ) => bus.emit( 'staffNoticed', { staffId: m.id, name: m.name, targetId: w.playerId, type: 'waiting', point: { x: w.exit.x, y: 0, z: w.exit.z } } ) } );

	const inFight = ( p ) => p.alive && ! rules.isJailed( p.id );
	const forgotten = ( id ) => time - Math.max( lastShot.get( id ) ?? - Infinity, seenAt.get( id ) ?? - Infinity ) > P.forgetAfter;
	const wanted = ( p, m ) => {

		const last = lastShot.get( p.id );
		if ( ! inFight( p ) || ( ( last === undefined || forgotten( p.id ) ) && ! P.watchAll ) ) return false;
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

	const tell = ( m, l ) => tellLevel( bus, m, l );
	// A catch: a guard takes him to the cell. A worker shouts at him, shoves him off and calls the guards.
	function caught( m, id ) {

		if ( m.jails ) return rules.jail( id, P.cellTime, m.id );
		const p = players.find( ( q ) => q.id === id );
		if ( ! p ) return;
		const a = m.player.mover.state.pos, b = p.mover.state.pos, d = flat( a, b ) || 1;
		p.mover.push( { x: ( b.x - a.x ) / d * P.shove, z: ( b.z - a.z ) / d * P.shove } );
		bus.emit( 'staffNoticed', { staffId: m.id, name: m.name, targetId: id, type: 'scolded' } );
		api.call( id, m );

	}

	const step = createMemberStep( { P, bus, world, pick, heard: () => sounds, caught } ); // read live: reset() may swap the list mid-frame

	const offs = [
		bus.on( 'shotFired', ( e ) => { lastShot.set( e.shooterId, time ); sounds.push( { kind: 'shot', point: e.origin, loudness: P.shotLoud } ); } ),
		// A shelf that goes over is heard through the whole shop.
		bus.on( 'shelfLanded', ( e ) => sounds.push( { kind: 'impact', point: e.point, loudness: 40 } ) ),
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

	const api = {

		members,

		/** This player is wanted as if he had just fired (he pushed a shelf over). */
		wanted( id ) { lastShot.set( id, time ); },

		/** One frame, after the players have moved. on: the round is on. */
		update( dt, on ) {

			time += dt; live = on;
			// Whoever is after a player gone into a hide walks to a way out of it (the target of last frame: a search keeps it).
			waits.update( time, members, players, live );
			for ( const m of members ) step( m, dt, time, live );
			// What the staff saw this frame, then what they forgot.
			for ( const m of members ) if ( m.target && m.brain.state.childSeen ) seenAt.set( m.target.id, time );
			for ( const m of members ) {

				if ( ! m.target || P.watchAll || ! forgotten( m.target.id ) ) continue;
				bus.emit( 'staffNoticed', { staffId: m.id, name: m.name, targetId: m.target.id, type: 'forgot' } );
				m.target = null; m.wait = null;
				if ( CHASE.has( m.brain.state.mode ) ) { Object.assign( m.brain.state, { mode: 'patrol', since: time, notice: 0, alert: 0, point: null, lastSeen: null, look: null, waitUntil: null } ); tell( m, 'unaware' ); } // back on his round where he left it

			}

			sounds = [];

		},

		/** The nearest staff member chasing this player ("!") within fleeRange, or null. */
		threatFor( id, pos ) {

			return chaserOf( members, id, pos, P.fleeRange );

		},

		/**
		 * A chased bot sprints to the spot farthest from the chaser, by the level's nav. It does not fire.
		 */
		flee( p, from, spots ) {

			return fleeInput( world, p, from, spots );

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

		/**
		 * A worker calls the guards for `id`: each guard not already after somebody takes him as his target
		 * and searches from where he stands. by: the worker.
		 */
		call( id, by ) {

			const p = players.find( ( q ) => q.id === id );
			if ( ! p || ! inFight( p ) ) return;
			lastShot.set( p.id, time );
			const at = { x: p.mover.state.pos.x, y: p.mover.state.pos.y, z: p.mover.state.pos.z };
			for ( const m of members ) {

				const s = m.brain.state;
				if ( ! m.jails || s.mode === 'alert' || s.mode === 'scold' ) continue;
				m.target = p;
				Object.assign( s, { mode: 'search', since: time, point: at, lastSeen: at, look: null, notice: Math.max( s.notice, 0.6 ) } );
				bus.emit( 'staffNoticed', { staffId: m.id, name: m.name, targetId: p.id, type: 'called', byId: by.id, byName: by.name } );

			}

		},

		/** A new round: everyone back on his round, nobody wanted. */
		reset() {

			lastShot.clear(); seenAt.clear(); sounds = []; waits.reset( members );
			for ( const m of members ) { m.player.respawn(); m.brain.reset(); m.look?.reset(); m.target = null; m.stunned = 0; m.scoredAt = - Infinity; m.runner.reset(); m.pace = 'plain'; m.chasing = false; tell( m, 'unaware' ); }

		},

		dispose() { offs.forEach( ( o ) => o() ); for ( const m of members ) m.look?.dispose(); },

	};

	return api;

}
