// The bots' waypoint graph of a block level, made from its blocks: no hand
// work per level. A grid of points `step` apart over the level's bounds,
// through `origin` (a level puts it in the middle of an aisle, with the
// aisles' spacing a multiple of the step, so every aisle has its nodes);
// a point is a node where a body stands there, and two neighbours (the 8
// round each point) are linked where a body walks from one to the other
// (ai/waypoints.js walkable). So a route goes round the shelves and through
// the gaps, and a new layout needs nothing more.
// Every block counts as a wall for the routes: a bot does not vault.
// Event bus: none.

import { createWaypointNav } from '../ai/waypoints.js';

const NEIGHBOURS = [ [ 1, 0 ], [ 0, 1 ], [ 1, 1 ], [ 1, - 1 ] ];

/** Nodes and links of the grid over `bounds` ({ halfX, halfZ }), `margin` in from the edge. */
export function gridGraph( { world, bounds, step = 2, origin = { x: 0, z: 0 }, margin = 0.6, isWall } ) {

	const probe = createWaypointNav( { world, nodes: [], links: [], isWall } );
	const first = ( o, half ) => o - Math.floor( ( o + half - margin ) / step ) * step;
	const x0 = first( origin.x, bounds.halfX ), z0 = first( origin.z, bounds.halfZ );
	const nx = Math.floor( ( bounds.halfX - margin - x0 ) / step ), nz = Math.floor( ( bounds.halfZ - margin - z0 ) / step );
	const at = new Map(), nodes = [], links = [];
	for ( let i = 0; i <= nx; i ++ ) for ( let j = 0; j <= nz; j ++ ) {

		const x = x0 + i * step, z = z0 + j * step;
		if ( ! probe.standable( x, z ) ) continue;
		const n = { id: `g${ i }_${ j }`, x, z };
		at.set( `${ i },${ j }`, n );
		nodes.push( n );

	}

	for ( const n of nodes ) {

		const [ i, j ] = n.id.slice( 1 ).split( '_' ).map( Number );
		for ( const [ di, dj ] of NEIGHBOURS ) {

			const m = at.get( `${ i + di },${ j + dj }` );
			if ( m && probe.walkable( n, m ) && probe.walkable( m, n ) ) links.push( [ n.id, m.id ] );

		}

	}

	return { nodes, links };

}

/** The navigation of a block level: set it as world.nav. */
export function createGridNav( world, bounds, { step = 2, origin } = {} ) {

	const isWall = ( c ) => c.kind === 'block';
	const inside = ( x, z ) => Math.abs( x ) < bounds.halfX && Math.abs( z ) < bounds.halfZ;
	const { nodes, links } = gridGraph( { world, bounds, step, origin, isWall } );
	// A goal or a start a little off the grid still finds the nodes round it, not the whole level.
	const nav = createWaypointNav( { world, nodes, links, isWall, inside, params: { near: step * 4 } } );
	// The same graph for the staff's brains (ai/adultNav.js plans over { nodes, links }).
	nav.graph = { nodes, links };
	return nav;

}
