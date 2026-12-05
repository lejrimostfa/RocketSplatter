// A bot chased by a staff member runs away from him (levels/staff.js threatFor and flee, used by game/main.js).
// chaserOf finds the nearest member after him. fleeInput sprints to the spot farthest from that member,
// by the level's nav and its hidden routes. It does not fire.
// Event bus: none.

import { toBodyFrame } from '../ai/botMove.js';
import { linkInput } from '../ai/botRoutes.js';

const flat = ( a, b ) => Math.hypot( a.x - b.x, a.z - b.z );

/** Where the nearest member chasing player `id` ("!", not stunned) stands, within `range` of `pos`, or null. */
export function chaserOf( members, id, pos, range ) {

	let best = null, bd = range;
	for ( const m of members ) {

		if ( m.target?.id !== id || m.brain.state.mode !== 'alert' || m.stunned > 0 ) continue;
		const d = flat( m.player.mover.state.pos, pos );
		if ( d < bd ) { best = m; bd = d; }

	}

	return best ? best.player.mover.state.pos : null;

}

/** The input of bot `p` that flees from `from` toward the farthest of `spots`: { input, fire: null, sight: false }. */
export function fleeInput( world, p, from, spots ) {

	const pos = p.mover.state.pos;
	const goal = spots.reduce( ( a, b ) => ( flat( b, from ) > flat( a, from ) ? b : a ) );
	// By the hidden routes: the staff take none. The bot's own key, so a crawl begun is finished.
	const to = world.nav?.route( pos, goal, p.id, { sneak: true } ) ?? goal;
	if ( to.act ) return { input: linkInput( p.mover.state, to ), fire: null, sight: false };
	const dx = to.x - pos.x, dz = to.z - pos.z, l = Math.hypot( dx, dz ) || 1;
	const yaw = Math.atan2( - dx, - dz ); // yaw 0 looks down -Z
	const body = toBodyFrame( { x: dx / l, y: 0, z: dz / l }, yaw, 1 );
	return { input: { moveX: body.moveX, moveZ: body.moveZ, yaw, pitch: 0, sprint: true, crouch: false, prone: false, lean: 0, slide: false, vault: false }, fire: null, sight: false };

}
