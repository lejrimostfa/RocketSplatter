// Hidden routes for the bots, over a level's waypoint nav (ai/waypoints.js):
// ways a body takes that a plain walk does not. Crawling under a shelf or a
// car, vaulting a window's sill, climbing a ladder to an air duct and
// dropping from its grille (docs/levels-plan.md, Routes).
//
// A hidden route is a link with an act: { act, a, b, oneWay?, ease? }
//   act     'prone' (lie down at a, crawl to b: b may be lower, the body
//           falls there), 'vault' (run from a over a sill to b), 'ladder'
//           (walk into the ladder at a, climb, walk to b)
//   a, b    { x, z, y? }: y only where the point is off the ground (a landing)
//   ease    its length counts this many times less than a walk (default by act)
// withHidden( nav, routes ) returns the nav with one change:
//   route( from, goal, key, { sneak } )
// With `sneak`, the way is the shortest over the walk graph and the hidden
// links, the hidden ones made short, so a sneaking bot takes them when they
// are near its way. At the start of a hidden link it returns a traverse
//   { x, y, z, waypoint, act, from, len, run }
// and keeps returning it until the body stands at its end, whatever the
// caller then asks: a body lying under a shelf must come out first.
// ai/botRoutes.js turns a traverse into the keys to press.
// Without `sneak` the plain route is returned, except to a body standing
// where only a hidden link leaves (a duct's landing). Event bus: none.

const EASE = { prone: 0.6, vault: 0.5, ladder: 0.35 };
const DEFAULTS = {
	join: 3.5, // a route's end on the ground is linked to the walk nodes this near, m
	reach: 0.8, // a node this near is stood on, m
	arrive: 0.4, drop: 0.9, // the end of a traverse is reached this near, m; after a fall
	lost: 2.5, // farther than the link's length plus this from its end, the body is elsewhere (out, in the cell)
	recompute: 0.5, // as waypoints.js
	patience: 900, // calls a traverse may last beyond the time of its crawl
};
const flat = ( a, b ) => Math.hypot( a.x - b.x, a.z - b.z );

export function withHidden( nav, routes, params = {} ) {

	const P = { ...DEFAULTS, ...params }, near = nav.params.near;
	// Nodes: the walk graph's, then the routes' own. edges[ i ]: [ to, cost, link | null ].
	const N = nav.nodes.map( ( n ) => ( { x: n.x, y: n.y, z: n.z, walk: true } ) ), index = new Map( nav.nodes.map( ( n, i ) => [ n.id, i ] ) );
	const edges = N.map( () => [] ), dist3 = ( a, b ) => Math.hypot( a.x - b.x, a.y - b.y, a.z - b.z );
	for ( const [ a, b ] of nav.graph.links ) {

		const i = index.get( a ), j = index.get( b ), l = dist3( N[ i ], N[ j ] );
		edges[ i ].push( [ j, l, null ] ); edges[ j ].push( [ i, l, null ] );

	}

	const walkCount = N.length, own = new Map();
	// A route's end: one node per place. On the ground it joins the walk nodes round it.
	function node( p ) {

		const k = `${ p.x.toFixed( 2 ) },${ ( p.y ?? 0 ).toFixed( 2 ) },${ p.z.toFixed( 2 ) }`;
		if ( own.has( k ) ) return own.get( k );
		const n = { x: p.x, y: p.y ?? 0, z: p.z, walk: p.y === undefined }, i = N.push( n ) - 1;
		edges.push( [] ); own.set( k, i );
		if ( n.walk ) for ( let j = 0; j < walkCount; j ++ ) {

			const m = N[ j ], l = flat( n, m );
			if ( l > P.join || ! nav.walkable( n, m ) || ! nav.walkable( m, n ) ) continue;
			edges[ i ].push( [ j, l, null ] ); edges[ j ].push( [ i, l, null ] );

		}

		return i;

	}

	for ( const r of routes ) {

		const i = node( r.a ), j = node( r.b ), len = dist3( N[ i ], N[ j ] ), cost = len * ( r.ease ?? EASE[ r.act ] );
		edges[ i ].push( [ j, cost, { act: r.act, len } ] );
		if ( ! r.oneWay ) edges[ j ].push( [ i, cost, { act: r.act, len } ] );

	}

	const n = N.length, D = new Float64Array( n ), prev = new Int32Array( n ), via = new Array( n ), done = new Uint8Array( n );
	/** Shortest ways from the start nodes ([ index, cost ]): fills D, prev and via (the link taken into each node). */
	function spread( starts ) {

		D.fill( Infinity ); prev.fill( - 1 ); done.fill( 0 ); via.fill( null );
		for ( const [ i, c ] of starts ) D[ i ] = Math.min( D[ i ], c );
		for ( ;; ) {

			let k = - 1;
			for ( let i = 0; i < n; i ++ ) if ( ! done[ i ] && D[ i ] < Infinity && ( k < 0 || D[ i ] < D[ k ] ) ) k = i;
			if ( k < 0 ) return;
			done[ k ] = 1;
			for ( const [ j, c, link ] of edges[ k ] ) if ( D[ k ] + c < D[ j ] - 1e-9 ) { D[ j ] = D[ k ] + c; prev[ j ] = k; via[ j ] = link; }

		}

	}

	const point = ( m, i ) => ( { x: m.x, y: m.y, z: m.z, waypoint: true, node: i } );
	const held = new Map(), memo = new Map();

	// The routes' nodes off the ground (a duct's landing). A body standing on one has only the hidden links to leave by.
	const perches = N.map( ( m, i ) => i ).filter( ( i ) => ! N[ i ].walk );
	const perch = ( from ) => perches.find( ( i ) => flat( from, N[ i ] ) < P.reach && Math.abs( ( from.y ?? 0 ) - N[ i ].y ) < 0.5 ) ?? - 1;

	function plan( from, goal, up ) {

		if ( up < 0 && nav.walkable( from, goal ) ) return goal;
		const starts = up < 0 ? [] : [ [ up, 0 ] ], ends = [];
		if ( up < 0 ) N.forEach( ( m, i ) => { if ( ! m.walk ) return; const d = flat( from, m ); if ( d <= near && nav.walkable( from, m ) ) starts.push( [ i, d ] ); } );
		if ( ! starts.length ) return null;
		N.forEach( ( m, j ) => { if ( ! m.walk ) return; const d = flat( m, goal ); if ( d <= near && nav.walkable( m, goal ) ) ends.push( [ j, d ] ); } );
		if ( ! ends.length ) return null; // a goal nothing walks to: the plain route knows what to do
		spread( starts );
		let end = - 1, best = Infinity;
		for ( const [ j, e ] of ends ) if ( D[ j ] + e < best ) { best = D[ j ] + e; end = j; }
		if ( end < 0 ) return null;
		// Back from the end to the first node of the way, and the one after it.
		let first = end, second = - 1;
		while ( prev[ first ] >= 0 ) { second = first; first = prev[ first ]; }
		if ( flat( from, N[ first ] ) >= P.reach ) return point( N[ first ], first );
		if ( second < 0 ) return goal;
		const link = via[ second ], a = N[ first ], b = N[ second ];
		if ( ! link ) return point( b, second );
		return { ...point( b, second ), act: link.act, len: link.len, from: { x: a.x, y: a.y, z: a.z }, calls: 0, run: {} };

	}

	function route( from, goal, who = '', opts = null ) {

		const h = held.get( who );
		if ( h ) {

			const d = flat( from, h ), dy = Math.abs( ( from.y ?? h.y ) - h.y ), fell = h.y < h.from.y - 1;
			const there = dy < 0.5 && d < ( fell ? P.drop : P.arrive );
			if ( there || d > h.len + P.lost || ++ h.calls > P.patience + h.len * 240 ) { held.delete( who ); memo.delete( who ); } else return h;

		}

		const up = goal ? perch( from ) : - 1;
		if ( ! goal || ( up < 0 && ! opts?.sneak ) ) return nav.route( from, goal, who );
		const m = memo.get( who );
		if ( m && flat( from, m.from ) < P.recompute && flat( goal, m.goal ) < P.recompute && ( ! m.target.waypoint || flat( from, m.target ) > P.reach ) ) return m.target;
		const target = plan( from, goal, up ) ?? nav.route( from, goal, who );
		if ( target.act ) held.set( who, target );
		memo.set( who, { from: { x: from.x, z: from.z }, goal: { x: goal.x, z: goal.z }, target } );
		return target;

	}

	return { ...nav, route, hidden: routes };

}
