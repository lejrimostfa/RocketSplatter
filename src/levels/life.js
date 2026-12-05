// What lives in a living level besides the fighters: its staff
// (levels/staff.js) and its civilians (levels/crowd.js, drawn by
// crowdBodies.js as people, or by crowdView.js as blocks), from the site's zones. main.js makes one and calls it
// each frame, so the levels add life without new branches in main.js.
//   civilians  one hit capsule each in the world, so a ball can break on
//              them. A ball that breaks on one costs its shooter a point
//              (rules.penalize) and sets every staff member on him (alarm).
//   noise      every shot and every breaking ball reaches the crowd's ears.
// Bus: listens to shotFired and paintballImpact. Emits civilianHit
// { civilianId, shooterId, point }.

import { createStaff } from './staff.js';
import { createCrowd } from './crowd.js';
import { createCrowdView } from './crowdView.js';
import { createCrowdBodies } from './crowdBodies.js';

const CAP = { r: 0.22, low: 0.3, high: 1.45, crouched: 0.85 };

/**
 * @param {object} o
 * @param {object} o.zones  site zones: staff (crew), staffParams, hides (levels/staffWait.js), crowd ({ count, exits })
 * @param {( o: object ) => object} o.makeBody  a full body for a staff member
 * @param {( o: object ) => object|null} [o.makeLook]  the person a staff member is drawn as (levels/staff.js)
 * @param {Record<string, object>} [o.models]  the loaded bodies by id (levels/lifeModels.js). The crowd is drawn
 *        with those its zone names; with none of them loaded it is drawn as block people (crowdView.js).
 */
export function createLife( { bus, world, rules, players, zones, scene, makeBody, makeLook = null, models = {}, rng } ) {

	const staff = zones.staff ? createStaff( { bus, world, rules, players, crew: zones.staff, makeBody, makeLook, rng, scene, params: zones.staffParams, hides: zones.hides } ) : null;
	const graph = world.nav?.graph;
	const crowd = zones.crowd && graph ? createCrowd( { graph, colliders: world.colliders, exits: zones.crowd.exits, count: zones.crowd.count, rng, standable: world.nav.standable, walkable: world.nav.walkable, floor: ( x, z ) => world.groundAt( x, z ).y, prefix: zones.crowd.kind ?? 'civ' } ) : null;
	const gltfs = ( zones.crowd?.models ?? [] ).map( ( id ) => [ id, models[ id ] ] ).filter( ( [ , g ] ) => g );
	const view = ! crowd || ! scene ? null : gltfs.length ? createCrowdBodies( { scene, crowd, gltfs } ) : createCrowdView( { scene, crowd } );
	// One capsule per civilian, moved in place each frame.
	const caps = new Map( ( crowd?.agents ?? [] ).map( ( a ) => [ a.id, [ { part: 'torso', a: { x: 0, y: 0, z: 0 }, b: { x: 0, y: 0, z: 0 }, r: CAP.r, surface: 'fabric' } ] ] ) );
	let live = false;

	const offs = crowd ? [
		bus.on( 'shotFired', ( e ) => { if ( live ) crowd.hear( 'shot', e.origin ); } ),
		bus.on( 'paintballImpact', ( e ) => {

			if ( ! live || e.outcome !== 'break' ) return;
			crowd.hear( 'break', e.point );
			if ( ! crowd.has( e.playerId ) ) return;
			const from = players.find( ( p ) => p.id === e.shooterId )?.mover.state.pos ?? e.point;
			crowd.hit( e.playerId, e.color, from );
			bus.emit( 'civilianHit', { civilianId: e.playerId, shooterId: e.shooterId, point: e.point } );
			rules.penalize( e.shooterId, 1 );
			staff?.alarm( e.shooterId );

		} ),
	] : [];

	function placeCapsules() {

		for ( const a of crowd.agents ) {

			if ( a.state === 'out' ) { world.setPlayerShape( a.id, null ); continue; }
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
			if ( ! crowd ) return;
			crowd.update( dt, players.map( ( p ) => p.mover.state.pos ) );
			placeCapsules();
			view?.update( dt );

		},

		reset() { staff?.reset(); },

		dispose() { offs.forEach( ( o ) => o() ); staff?.dispose(); view?.dispose(); },

	};

}
