// The bots' waypoint graph of a block level, made from its blocks: no hand
// work per level. A grid of points `step` apart (or `{ x, z }`, one for each axis) over the level's bounds,
// through `origin` (a level puts it in the middle of an aisle, with the
// aisles' spacing a multiple of the step, so every aisle has its nodes);
// a point is a node where a body stands there, and two neighbours (the 8
// round each point) are linked where a body walks from one to the other
// (ai/waypoints.js walkable). So a route goes round the shelves and through
// the gaps, and a new layout needs nothing more.
//   coarse( x, z )  where true (outdoors), one point in two each way is kept:
//                   open ground needs fewer nodes. There, neighbours two
//                   points away are linked too.
//   portals         extra nodes where the grid has none: a door in a wall
//                   that stands between two rows. Each is linked to every
//                   node within two steps it can walk to.
//   hidden          the level's hidden routes (ai/hiddenRoutes.js): crawl bays,
//                   windows, ducts. A sneaking bot takes them.
// Every block counts as a wall for the plain routes.
// Event bus: none.

import { createWaypointNav } from '../ai/waypoints.js';
import { withHidden } from '../ai/hiddenRoutes.js';

const NEAR = [ [ 1, 0 ], [ 0, 1 ], [ 1, 1 ], [ 1, - 1 ] ];
const FAR = [ [ 2, 0 ], [ 0, 2 ], [ 2, 2 ], [ 2, - 2 ], [ 2, 1 ], [ 2, - 1 ], [ 1, 2 ], [ 1, - 2 ] ];

/** Nodes and links of the grid over `bounds` ({ halfX, halfZ }), `margin` in from the edge. */
export function gridGraph( { world, bounds, step = 2, origin = { x: 0, z: 0 }, margin = 0.6, isWall, coarse = null, portals = [] } ) {

	const probe = createWaypointNav( { world, nodes: [], links: [], isWall } );
	const sx = step.x ?? step, sz = step.z ?? step, far = 2 * Math.max( sx, sz );
	const first = ( o, half, s ) => o - Math.floor( ( o + half - margin ) / s ) * s;
	const x0 = first( origin.x, bounds.halfX, sx ), z0 = first( origin.z, bounds.halfZ, sz );
	const nx = Math.floor( ( bounds.halfX - margin - x0 ) / sx ), nz = Math.floor( ( bounds.halfZ - margin - z0 ) / sz );
	const at = new Map(), nodes = [], links = [];
	for ( let i = 0; i <= nx; i ++ ) for ( let j = 0; j <= nz; j ++ ) {

		const x = x0 + i * sx, z = z0 + j * sz, wide = !! coarse?.( x, z );
		if ( ( wide && ( i % 2 || j % 2 ) ) || ! probe.standable( x, z ) ) continue;
		// y: on the ground. Without it a march starts from the highest layer there (the top of a duct).
		const n = { id: `g${ i }_${ j }`, x, z, y: world.groundAt( x, z ).y, i, j, wide };
		at.set( `${ i },${ j }`, n );
		nodes.push( n );

	}

	const link = ( a, b ) => { if ( probe.walkable( a, b ) && probe.walkable( b, a ) ) links.push( [ a.id, b.id ] ); };
	for ( const n of nodes ) {

		for ( const [ di, dj ] of NEAR ) { const m = at.get( `${ n.i + di },${ n.j + dj }` ); if ( m ) link( n, m ); }
		// Across open ground, and from it to the fine grid indoors.
		for ( const [ di, dj ] of FAR ) { const m = at.get( `${ n.i + di },${ n.j + dj }` ); if ( m && ( n.wide || m.wide ) ) link( n, m ); }

	}

	portals.forEach( ( p, k ) => {

		const node = { id: `p${ k }`, x: p.x, z: p.z, y: world.groundAt( p.x, p.z ).y, portal: true }; // a doorway: nobody hides in it (levels/crowd.js)
		for ( const m of nodes ) if ( Math.hypot( m.x - p.x, m.z - p.z ) <= far ) link( node, m );
		nodes.push( node );

	} );

	return { nodes: nodes.map( ( { id, x, z, portal } ) => ( portal ? { id, x, z, portal } : { id, x, z } ) ), links };

}

/** The navigation of a block level: set it as world.nav. */
export function createGridNav( world, bounds, { step = 2, origin, coarse, portals, hidden = null } = {} ) {

	const isWall = ( c ) => c.kind === 'block';
	const inside = ( x, z ) => Math.abs( x ) < bounds.halfX && Math.abs( z ) < bounds.halfZ;
	const { nodes, links } = gridGraph( { world, bounds, step, origin, isWall, coarse, portals } );
	// A goal or a start a little off the grid still finds the nodes round it, not the whole level.
	const nav = createWaypointNav( { world, nodes, links, isWall, inside, params: { near: 4 * Math.max( step.x ?? step, step.z ?? step ) } } );
	// The same graph for the staff's brains (ai/adultNav.js plans over { nodes, links }).
	nav.graph = { nodes, links };
	// The ways only a fighter takes (ai/hiddenRoutes.js): the staff and the crowd keep to the graph above.
	return hidden ? withHidden( nav, hidden ) : nav;

}
