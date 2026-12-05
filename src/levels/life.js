// What lives in a living level besides the fighters: its staff
// (levels/staff.js) and its civilians (levels/crowd.js, drawn by
// crowdBodies.js as people, or by crowdView.js as blocks), from the site's zones. main.js makes one and calls it
// each frame, so the levels add life without new branches in main.js.
//   civilians  one hit capsule each in the world, so a ball can break on
//              them. A ball that breaks on one costs its shooter a point
//              (rules.penalize) and sets every staff member on him (alarm).
//   noise      every shot and every breaking ball reaches the crowd's ears.
//   bumps      nobody walks through anybody (levels/bump.js): the players, the bots and the staff push each
//              other apart, and a shopper in the way holds a body back while he steps aside.
//   screams    a civilian hit cries out. One who takes fright screams, but not all at once: at
//              most one scream per SCREAM.every seconds, and SCREAM.share of those who could.
// Bus: listens to shotFired and paintballImpact. Emits civilianHit
// { civilianId, shooterId, point } and civilianScreamed { civilianId, point, kind: 'hit' | 'fright',
// pitch } (audio/mixMove.js). pitch: 1 a grown voice, higher for a small body. Emits bodiesBumped { a, b, speed,
// point } when two meet hard.

import { createStaff } from './staff.js';
import { createCrowd } from './crowd.js';
import { createCrowdView } from './crowdView.js';
import { createCrowdBodies } from './crowdBodies.js';
import { bump } from './bump.js';

const CAP = { r: 0.22, low: 0.3, high: 1.45, crouched: 0.85 };
const SCREAM = { every: 0.35, share: 0.5 };

/**
 * @param {object} o
 * @param {object} o.zones  site zones: staff (crew), staffParams, hides (levels/staffWait.js), crowd ({ count })
 * @param {( o: object ) => object} o.makeBody  a full body for a staff member
 * @param {( o: object ) => object|null} [o.makeLook]  the person a staff member is drawn as (levels/staff.js)
 * @param {object} [o.painter]  with it, each civilian drawn as a person has a paint layer (levels/crowdBodies.js)
 * @param {( id, paint ) => void} [o.paintable]  told of each civilian's layer (main.js: marks.addPlayer)
 * @param {Record<string, object>} [o.models]  the loaded bodies by id (levels/lifeModels.js). The crowd is drawn
 *        with those its zone names; with none of them loaded it is drawn as block people (crowdView.js).
 */
export function createLife( { bus, world, rules, players, zones, scene, makeBody, makeLook = null, models = {}, rng, painter = null, paintable = null } ) {

	const staff = zones.staff ? createStaff( { bus, world, rules, players, crew: zones.staff, makeBody, makeLook, rng, scene, params: zones.staffParams, hides: zones.hides } ) : null;
	const graph = world.nav?.graph;
	const crowd = zones.crowd && graph ? createCrowd( { graph, colliders: world.colliders, count: zones.crowd.count, rng, standable: world.nav.standable, walkable: world.nav.walkable, floor: ( x, z ) => world.groundAt( x, z ).y, prefix: zones.crowd.kind ?? 'civ' } ) : null;
	const gltfs = ( zones.crowd?.models ?? [] ).map( ( id ) => [ id, models[ id ] ] ).filter( ( [ , g ] ) => g );
	const view = ! crowd || ! scene ? null : gltfs.length ? createCrowdBodies( { scene, crowd, gltfs, painter, paintable } ) : createCrowdView( { scene, crowd } );
	// One capsule per civilian, moved in place each frame.
	const caps = new Map( ( crowd?.agents ?? [] ).map( ( a ) => [ a.id, [ { part: 'torso', a: { x: 0, y: 0, z: 0 }, b: { x: 0, y: 0, z: 0 }, r: CAP.r, surface: 'fabric' } ] ] ) );
	let live = false, time = 0, lastScream = - Infinity, lastBump = - Infinity;
	// Who was frightened a frame ago: one who takes fright now may scream.
	const scared = new Map( ( crowd?.agents ?? [] ).map( ( a ) => [ a.id, false ] ) );
	const scream = ( a, kind ) => { lastScream = time; bus.emit( 'civilianScreamed', { civilianId: a.id, point: { x: a.x, y: 1.5, z: a.z }, kind, pitch: 0.85 + 0.5 * a.look } ); };

	// A shelf pushed over (levels/topple.js): its crash frightens the shop, and whoever pushed it is wanted.
	const offsShelf = [
		bus.on( 'shelfToppled', ( e ) => { if ( live && e.byId && ! e.knockedBy ) staff?.wanted( e.byId ); } ),
		bus.on( 'shelfLanded', ( e ) => { if ( live ) crowd?.hear( 'shot', e.point ); } ),
	];
	const offs = crowd ? [
		bus.on( 'shotFired', ( e ) => { if ( live ) crowd.hear( 'shot', e.origin ); } ),
		bus.on( 'paintballImpact', ( e ) => {

			if ( ! live || e.outcome !== 'break' ) return;
			crowd.hear( 'break', e.point );
			if ( ! crowd.has( e.playerId ) ) return;
			const from = players.find( ( p ) => p.id === e.shooterId )?.mover.state.pos ?? e.point;
			crowd.hit( e.playerId, e.color, from );
			scream( crowd.get( e.playerId ), 'hit' );
			bus.emit( 'civilianHit', { civilianId: e.playerId, shooterId: e.shooterId, point: e.point } );
			rules.penalize( e.shooterId, 1 );
			staff?.alarm( e.shooterId );

		} ),
	] : [];

	function placeCapsules() {

		for ( const a of crowd.agents ) {

			const k = caps.get( a.id ), [ c ] = k, top = CAP.high + ( CAP.crouched - CAP.high ) * a.crouch;
			c.a.x = c.b.x = a.x; c.a.z = c.b.z = a.z; c.a.y = CAP.low; c.b.y = top;
			world.setPlayerShape( a.id, k );

		}

	}

	if ( crowd ) placeCapsules();

	return {

		staff, crowd,
		/** Names for the HUD: the staff members by id. */
		names: Object.fromEntries( ( staff?.members ?? [] ).map( ( m ) => [ m.id, m.name ] ) ),
		threatFor: ( id, pos ) => staff?.threatFor( id, pos ) ?? null,
		flee: ( p, from, spots ) => staff.flee( p, from, spots ),

		/** One frame, after the players have moved. on: the round is live. */
		update( dt, on ) {

			live = on;
			staff?.update( dt, on );
			// Bodies that stand in the same place push each other apart. A hard meeting is told to the bus, once a moment.
			const movers = [ ...players.map( ( p ) => ( { id: p.id, state: p.mover.state, on: on && p.alive && ! rules.isJailed( p.id ) } ) ), ...( staff?.members ?? [] ).map( ( m ) => ( { id: m.id, state: m.player.mover.state, on } ) ) ];
			for ( const e of bump( movers, crowd?.agents ?? [], undefined, time ) ) if ( time - lastBump > 0.4 ) { lastBump = time; bus.emit( 'bodiesBumped', e ); }
			if ( ! crowd ) return;
			time += dt;
			// The crowd makes room for every body that walks: the players, the bots and the staff.
			// How each shopper moved this frame, for the next bump: one who runs shoves (levels/bump.js).
			for ( const a of crowd.agents ) { a.px = a.x; a.pz = a.z; }
			crowd.update( dt, [ ...players.map( ( p ) => p.mover.state.pos ), ...( staff?.members ?? [] ).map( ( m ) => m.player.mover.state.pos ) ] );
			for ( const a of crowd.agents ) {

				a.vx = dt > 0 ? ( a.x - a.px ) / dt : 0; a.vz = dt > 0 ? ( a.z - a.pz ) / dt : 0;
				const now = a.state === 'flee' || a.state === 'hide';
				if ( now && ! scared.get( a.id ) && time - lastScream >= SCREAM.every && rng() < SCREAM.share ) scream( a, 'fright' );
				scared.set( a.id, now );

			}

			placeCapsules();
			view?.update( dt );

		},

		reset() { staff?.reset(); },

		dispose() { offs.forEach( ( o ) => o() ); offsShelf.forEach( ( o ) => o() ); staff?.dispose(); view?.dispose(); },

	};

}
