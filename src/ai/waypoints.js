// Waypoint navigation for the bots, on a site where walls stand between
// rooms (the temple). A bot walks straight to its goal when it can
// (botMove.js). When it cannot, route() gives the next node of the shortest
// way over a small graph. The bot then walks straight to that node.
//
// "Can walk from a to b" is a march along the segment that follows the floor
// and the walkable tops (steps, landings) as a body does: it fails on a wall
// at body height, or on a drop deeper than a step. So a pool behind its curb,
// a ramp seen from below and a room behind a wall are all blocked, and a
// flight of steps is a way. Only the colliders `isWall` accepts count as
// walls (the architecture): cover is left to the bot's own steering.
//
// createWaypointNav returns
//   route( from, goal, key )   the goal itself, or the next waypoint { x, y, z, waypoint: true, node }.
//                              `key` names the caller: its route is kept until it or its goal moves.
//   walkable( a, b )           true when a body walks from a to b (y of each optional)
//   standable( x, z )          a body fits there on the floor: inside the site, off every collider
//   cost( a, b )               a walking distance for comparing places (the site's, else straight)
//   nodes                      the nodes, each with its floor height `y`
// Pure: the colliders are read once (they do not move). Event bus: none.

import { footprint, overlapsBand } from '../sim/moveShape.js';

export const NAV_DEFAULTS = {
	pad: 0.32, // body radius of the march, m
	stepUp: 0.3, stepClear: 0.05, height: 1.8, // as movementParams.js
	sample: 0.2, // march step, m
	reach: 0.8, // a waypoint this near is reached: the next one is given
	recompute: 0.5, // a route is kept until the caller or its goal moves this far, m
	levelSlack: 0.5, // a march must end within this much of the goal's height, m
	near: 45, // nodes farther than this in plan are not tried as first or last hop, m
	cell: 2, // grid cell, m
};

const Q = { nx: 0, nz: 0, dist: 0, px: 0, pz: 0 };
const flat = ( a, b ) => Math.hypot( a.x - b.x, a.z - b.z );
const topOf = ( c ) => ( c.type === 'cyl' ? c.center.y + c.height : c.center.y + c.half.y );

/**
 * @param {{ world: { colliders: any[], groundAt: (x:number,z:number)=>{y:number} },
 *   nodes: { id:string, x:number, z:number, level?:number }[], links: [string, string][],
 *   isWall?: (c:any)=>boolean, inside?: (x:number,z:number)=>boolean,
 *   cost?: (a:any,b:any)=>number, params?: Partial<typeof NAV_DEFAULTS> }} o
 */
export function createWaypointNav( { world, nodes, links, isWall = () => true, inside = null, cost = null, params } ) {

	const P = { ...NAV_DEFAULTS, ...params };
	const solid = ( world.colliders || [] ).filter( ( c ) => ! c.ladder && ! c.passable );

	// A grid of the colliders, grown by the pad, so a sample reads only its neighbours.
	const grid = new Map(), EMPTY = [];
	const key = ( i, j ) => ( i + 32768 ) * 65536 + ( j + 32768 );
	for ( const c of solid ) {

		const r = ( c.type === 'cyl' ? c.radius : Math.hypot( c.half.x, c.half.z ) ) + P.pad;
		for ( let i = Math.floor( ( c.center.x - r ) / P.cell ); i <= Math.floor( ( c.center.x + r ) / P.cell ); i ++ ) {

			for ( let j = Math.floor( ( c.center.z - r ) / P.cell ); j <= Math.floor( ( c.center.z + r ) / P.cell ); j ++ ) {

				const k = key( i, j );
				if ( ! grid.has( k ) ) grid.set( k, [] );
				grid.get( k ).push( c );

			}

		}

	}

	const near = ( x, z ) => grid.get( key( Math.floor( x / P.cell ), Math.floor( z / P.cell ) ) ) ?? EMPTY;

	/** The highest support at (x, z) at or below y: the ground or a walkable top. */
	function supportY( x, z, y ) {

		let best = world.groundAt( x, z ).y;
		for ( const c of near( x, z ) ) {

			if ( ! c.walkable || c.offNav ) continue; // a roof: walked on, never routed over (levels/kit.js offNav)
			const t = topOf( c );
			if ( t <= y + 1e-6 && t > best && footprint( c, x, z, Q ).dist <= 0 ) best = t;

		}

		return best;

	}

	// The first collider in the way of a body at (x, z) with its feet at y. `from`: the colliders
	// it touched at the start of the march, with their distance then. A march may leave them.
	function blocker( x, z, y, all, from ) {

		for ( const c of near( x, z ) ) {

			if ( ( ! all && ! isWall( c ) ) || ! overlapsBand( c, y, P.height, P, P.height ) ) continue;
			const d = footprint( c, x, z, Q ).dist;
			if ( d >= P.pad ) continue;
			if ( from && from.has( c ) && d >= from.get( c ) - 1e-3 ) continue;
			return c;

		}

		return null;

	}

	/** Marches from a to b. Returns the height of the feet at b, or null when a wall or a drop stops it. */
	function march( a, b ) {

		let y = supportY( a.x, a.z, ( Number.isFinite( a.y ) ? a.y : Infinity ) + P.stepUp );
		const from = new Map();
		for ( const c of near( a.x, a.z ) ) {

			if ( ! isWall( c ) || ! overlapsBand( c, y, P.height, P, P.height ) ) continue;
			const d = footprint( c, a.x, a.z, Q ).dist;
			if ( d < P.pad ) from.set( c, d );

		}

		const dx = b.x - a.x, dz = b.z - a.z, n = Math.max( 1, Math.ceil( Math.hypot( dx, dz ) / P.sample ) );
		for ( let i = 1; i <= n; i ++ ) {

			const x = a.x + dx * i / n, z = a.z + dz * i / n, yn = supportY( x, z, y + P.stepUp );
			if ( yn < y - P.stepUp - 1e-6 || blocker( x, z, yn, false, from ) ) return null;
			y = yn;

		}

		return y;

	}

	const walkable = ( a, b ) => {

		const y = march( a, b );
		return y !== null && ( ! Number.isFinite( b.y ) || Math.abs( y - b.y ) <= P.levelSlack );

	};

	// The nodes on their floor, and every shortest way between them (Floyd-Warshall).
	const N = nodes.map( ( n ) => ( { ...n, y: supportY( n.x, n.z, ( n.level ?? 0 ) + P.stepUp ) } ) );
	const index = new Map( N.map( ( n, i ) => [ n.id, i ] ) );
	// Flat typed tables: the same sums as nested arrays, several times faster on a big graph (a block level's grid).
	const n = N.length, table = new Float64Array( n * n ).fill( Infinity ), hop = new Int32Array( n * n ).fill( - 1 );
	const D = Array.from( { length: n }, ( _, i ) => table.subarray( i * n, ( i + 1 ) * n ) ), next = Array.from( { length: n }, ( _, i ) => hop.subarray( i * n, ( i + 1 ) * n ) );
	N.forEach( ( _, i ) => { D[ i ][ i ] = 0; next[ i ][ i ] = i; } );
	for ( const [ a, b ] of links ) {

		const i = index.get( a ), j = index.get( b );
		if ( i === undefined || j === undefined ) throw new Error( `waypoints: unknown node in link ${a} - ${b}` );
		const l = Math.hypot( N[ i ].x - N[ j ].x, N[ i ].y - N[ j ].y, N[ i ].z - N[ j ].z );
		D[ i ][ j ] = D[ j ][ i ] = l; next[ i ][ j ] = j; next[ j ][ i ] = i;

	}

	for ( let k = 0; k < n; k ++ ) {

		const Dk = D[ k ];
		for ( let i = 0; i < n; i ++ ) {

			const ik = D[ i ][ k ];
			if ( ik === Infinity ) continue; // nothing goes through k from i
			const Di = D[ i ], Ni = next[ i ], via = Ni[ k ];
			for ( let j = 0; j < n; j ++ ) if ( ik + Dk[ j ] < Di[ j ] - 1e-9 ) { Di[ j ] = ik + Dk[ j ]; Ni[ j ] = via; }

		}

	}

	const waypoint = ( n ) => ( { x: n.x, y: n.y, z: n.z, waypoint: true, node: n.id } );

	function plan( from, goal ) {

		if ( walkable( from, goal ) ) return goal;
		const starts = [], ends = [];
		N.forEach( ( n, i ) => { const d = flat( from, n ); if ( d <= P.near && walkable( from, n ) ) starts.push( [ i, d ] ); } );
		if ( ! starts.length ) return goal; // cornered: the bot's own steering does what it can
		N.forEach( ( n, j ) => { const d = flat( n, goal ); if ( d <= P.near && walkable( n, goal ) ) ends.push( [ j, d ] ); } );
		// A goal no node reaches (outside the walls, in the pool): go to the node nearest it.
		if ( ! ends.length ) {

			let j = 0;
			N.forEach( ( n, k ) => { if ( flat( n, goal ) < flat( N[ j ], goal ) ) j = k; } );
			ends.push( [ j, 0 ] );

		}

		let best = null;
		for ( const [ i, ci ] of starts ) for ( const [ j, ej ] of ends ) {

			const c = ci + D[ i ][ j ] + ej;
			if ( ! best || c < best.c ) best = { i, j, c };

		}

		if ( ! best || ! Number.isFinite( best.c ) ) return goal;
		// Standing on the first node already: on to the one after it, or to the goal from the last.
		let k = best.i;
		if ( flat( from, N[ k ] ) < P.reach ) k = k === best.j ? - 1 : next[ k ][ best.j ];
		return k < 0 ? goal : waypoint( N[ k ] );

	}

	const memo = new Map();
	function route( from, goal, who = '' ) {

		if ( ! goal ) return goal;
		const m = memo.get( who );
		if ( m && flat( from, m.from ) < P.recompute && flat( goal, m.goal ) < P.recompute && ( ! m.target.waypoint || flat( from, m.target ) > P.reach ) ) return m.target;
		const target = plan( from, goal );
		memo.set( who, { from: { x: from.x, z: from.z }, goal: { x: goal.x, z: goal.z }, target } );
		return target;

	}

	const standable = ( x, z ) => ( ! inside || inside( x, z ) ) && ! blocker( x, z, supportY( x, z, world.groundAt( x, z ).y + P.stepUp ), true, null );

	return { route, walkable, standable, cost: cost ?? flat, nodes: N, params: P };

}
