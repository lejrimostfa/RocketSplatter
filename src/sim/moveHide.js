// Hiding places: colliders flagged `passable` (a hedge, tall grass, a
// curtain). They never block a body and have no top (moveShape.js,
// world-support.js). updateHide() runs after every substep:
//   state.hidden  the id of the passable collider that holds the body
//                 centre (feet plus half the height of the body shape), else null.
//                 `hiddenChanged { playerId, colliderId }` on each change.
//   mem.drag      the speed factor on the ground for the next substep: the
//                 lowest `drag` (default p.passableDrag) of the passable
//                 colliders the feet stand in and the body overlaps, else 1.
//   rustle        `{ playerId, colliderId, point, speed }` at most every
//                 p.rustleInterval while faster than p.rustleSpeed inside one.
//                 `point` is the body centre.
// With no passable collider, mem.drag stays 1 and nothing is emitted.

import { footprint, spanOf } from './moveShape.js';

const Q = { nx: 0, nz: 0, dist: 0, px: 0, pz: 0 };

/** Height of the body's shape now: the slide shapes, else the posture. */
function bodyHeight( s, p ) {

	return s.mode === 'slide' || s.mode === 'kneeSlide' ? p.height[ s.mode ] : p.height[ s.posture ];

}

export function updateHide( ctx ) {

	const { state: s, p, mem, world } = ctx;
	let inside = null, hidden = null, drag = 1;
	const tall = bodyHeight( s, p ), mid = s.pos.y + tall / 2;
	for ( const c of world.colliders ) {

		if ( ! c.passable ) continue;
		const [ b, t ] = spanOf( c );
		if ( s.pos.y >= t || s.pos.y + tall <= b ) continue;
		if ( footprint( c, s.pos.x, s.pos.z, Q ).dist > 0 ) continue;
		const k = Number.isFinite( c.drag ) ? Math.max( 0, Math.min( 1, c.drag ) ) : p.passableDrag;
		if ( ! inside || k < drag ) { inside = c; drag = k; }
		if ( ! hidden && mid >= b && mid <= t ) hidden = c;

	}

	mem.drag = drag;
	const id = hidden ? hidden.id : null;
	if ( id !== s.hidden ) {

		s.hidden = id;
		ctx.emit( 'hiddenChanged', { playerId: ctx.id, colliderId: id } );

	}

	if ( ! inside || s.speed <= p.rustleSpeed || mem.clock < mem.rustleAt ) return;
	mem.rustleAt = mem.clock + p.rustleInterval;
	ctx.emit( 'rustle', { playerId: ctx.id, colliderId: inside.id, point: { x: s.pos.x, y: mid, z: s.pos.z }, speed: s.speed } );

}
