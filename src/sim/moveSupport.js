// The mover on its support: the heightfield or a walkable top
// (world-support.js). followGround keeps the feet on it, steps up and down by
// up to p.stepUp, or lets the body fall and land on the next support.
// fitPosture refuses to stand up, or to rise from prone, under a layer too
// low for it: the posture stays, state.headroom gives the free height and
// state.postureBlocked the posture refused. Emits `postureBlocked` when a
// refusal starts. With no walkable collider every result equals the old one.

import { supportAt } from './world-support.js';
import { footprint, spanOf } from './moveShape.js';

const Q = { nx: 0, nz: 0, dist: 0, px: 0, pz: 0 };
const ORDER = [ 'prone', 'crouch', 'stand' ];

/** The support under (x, z) for feet at the mover's height. */
export function underFeet( ctx, x = ctx.state.pos.x, z = ctx.state.pos.z ) {

	return supportAt( ctx.world, x, z, ctx.state.pos.y + ctx.p.stepUp );

}

/**
 * Keeps the feet on the support, or applies gravity in the air.
 * Returns 'ground', 'left' (the support dropped away), 'air' or 'landed'.
 * On 'landed', mem.lastFall holds the fall height. Sets state.support.
 */
export function followGround( ctx, h ) {

	const { state: s, p, mem } = ctx;
	// Asked at the feet before this substep's fall, so a top passed on the way down still catches them.
	const g = underFeet( ctx );
	if ( s.mode === 'air' ) {

		s.vel.y -= p.gravity * h;
		s.pos.y += s.vel.y * h;
		if ( s.pos.y > g.y ) {

			mem.airPeak = Math.max( mem.airPeak, s.pos.y );
			return 'air';

		}

		mem.lastFall = mem.airPeak - g.y;
		s.pos.y = g.y; s.vel.y = 0; s.grounded = true; s.support = g.colliderId;
		return 'landed';

	}

	let snap = p.snapDown + Math.hypot( s.vel.x, s.vel.z ) * h * p.snapSlope;
	// On a layer or just off one, a drop of stepUp is a step down, not a fall.
	if ( g.colliderId !== null || s.support != null ) snap = Math.max( snap, p.stepUp );
	if ( s.pos.y - g.y <= snap ) {

		s.pos.y = g.y; s.vel.y = 0; s.grounded = true; s.support = g.colliderId;
		return 'ground';

	}

	s.grounded = false; s.vel.y = 0; mem.airPeak = s.pos.y; s.support = null;
	return 'left';

}

/**
 * Free height above the feet under the lowest walkable layer over the body.
 * A layer whose underside is within stepUp of the feet is a wall, not a
 * ceiling, and is left to the push out. Infinity when nothing is overhead.
 * x, z: another place than the body's (a slide looks ahead).
 */
export function headroomOver( ctx, x = ctx.state.pos.x, z = ctx.state.pos.z ) {

	const { state: s, world, p } = ctx;
	const r = p.radius + Math.max( p.reach.stand[ 0 ], p.reach.crouch[ 0 ] );
	let room = Infinity;
	for ( const c of world.colliders ) {

		if ( ! c.walkable || c.passable || c.ladder ) continue;
		const gap = ( c.type === 'cyl' ? c.center.y : c.center.y - c.half.y ) - s.pos.y;
		if ( gap <= p.stepUp || gap >= room ) continue;
		if ( footprint( c, x, z, Q ).dist < r ) room = gap;

	}

	return room;

}

/**
 * Free height above the feet under the lowest plain block that hangs over
 * the body: a lintel, a low roof, a shelf's board, a car. Such a block stops
 * a body by its height (moveShape.js overlapsBand), so a body that stood up
 * under it ended inside it, and the push out threw it back to the side it
 * came in by. A block that stands on the ground is a wall, not a roof.
 * x, z: another place than the body's (a slide looks ahead).
 */
export function hungOver( ctx, x = ctx.state.pos.x, z = ctx.state.pos.z ) {

	const { state: s, world, p } = ctx;
	let room = Infinity;
	for ( const c of world.colliders ) {

		if ( c.walkable || c.passable || c.ladder ) continue;
		const gap = ( c.type === 'cyl' ? c.center.y : c.center.y - c.half.y ) - s.pos.y;
		if ( gap <= p.stepUp || gap >= room ) continue;
		if ( footprint( c, x, z, Q ).dist < p.radius - 0.02 ) room = gap;

	}

	return room;

}

/**
 * True when the ground just lifted the feet from y0 and so pushed the body
 * up into a walkable layer it was under: the wall of a trench under a road,
 * the bank of a ditch under a culvert. The body must not go there. Without
 * this the head ends inside the layer and the push out throws the body
 * through its side, out onto the street.
 */
export function liftsIntoLayer( ctx, y0 ) {

	const { state: s, world, p } = ctx;
	if ( s.pos.y <= y0 + 1e-4 ) return false;
	const room = p.headroom[ s.posture ];
	for ( const c of world.colliders ) {

		if ( ! c.walkable || c.passable || c.ladder ) continue;
		const [ b, t ] = spanOf( c );
		if ( b > y0 + p.stepUp && b < s.pos.y + room && s.pos.y < t - 1e-3 && footprint( c, s.pos.x, s.pos.z, Q ).dist < p.radius ) return true;

	}

	return false;

}

/**
 * The posture to take for the wanted one. Going lower is always allowed.
 * Going higher takes the tallest posture that fits under the headroom and
 * under a block hung over the body (hungOver), never
 * lower than the current one. Fills state.headroom and state.postureBlocked.
 */
export function fitPosture( ctx, want ) {

	const { state: s, p } = ctx;
	const room = s.headroom = headroomOver( ctx );
	const ci = ORDER.indexOf( s.posture );
	let k = ORDER.indexOf( want );
	const hung = k > ci ? hungOver( ctx ) : Infinity; // only read when the body wants to rise
	while ( k > ci && ( room < p.headroom[ ORDER[ k ] ] || hung < p.height[ ORDER[ k ] ] ) ) k --;
	const blocked = ORDER[ k ] === want ? null : want;
	if ( blocked && blocked !== s.postureBlocked ) ctx.emit( 'postureBlocked', { playerId: ctx.id, posture: blocked, headroom: room } );
	s.postureBlocked = blocked;
	return ORDER[ k ];

}
