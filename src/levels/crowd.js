// The civilians of a living level (shoppers, students, passers-by), as a
// light crowd: no mannequin, no paint layer, one hit capsule each. They walk
// node to node on the level's nav graph (levels/navGrid.js), so they never
// cut through a block. A push, or a node reached from a little short of it,
// puts one off his link: then the straight way to his next node is tested
// (walkable), and where a block stands in it he first walks back to a node
// he can reach.
//   wander  from node to node, a pause now and then to look at a shelf
//   flee    a shot within earshot, a ball breaking close, or a panicked
//           neighbour (while the noise is recent): about two in three run to a refuge, the best
//           hiding place within `refugeReach` m of walking: away from the noise, not too far, one
//           nobody else ran to. There he crouches. With none in reach, the spot in reach farthest from the noise
//   hide    the others run to the nearest node beside a tall block (down one
//           distance map to all of them, made once) and crouch
//   calm    each one on his own: `calmAfter` seconds after the last noise HE heard, a hidden one
//           stands up and walks again. The noise of a fight at the other end of the shop does not keep him afraid.
// Nobody leaves the level: a civilian is always seen, wherever he took refuge.
// Pushed by the others he is never put where the straight way to his next node is cut: in a
// doorway that sent him back to a node behind, and a queue went round and round there.
// Pure: no three.js. levels/crowdView.js draws it, levels/life.js wires it.
// Event bus: none. life.js feeds hear() and hit() and reads `agents`.

export const CROWD_DEFAULTS = {
	walk: [ 1.0, 1.4 ], run: [ 3.2, 4.3 ], // m/s
	hearShot: 20, hearBreak: 6, // m: a shot or a breaking ball this near panics
	spread: 4, react: [ 0.3, 1.0 ], spreadFor: 5, // m and s: a neighbour who heard a noise less than spreadFor s ago panics you after a moment
	fleeShare: 0.65, calmAfter: 20, // share who run to a refuge, and s of quiet before all walk again
	refugeReach: 18, refugeWalk: 0.5, refugeTaken: 4, // m of walking at most; a refuge's worth: m from the noise, less this per m walked and this for each one already there
	pause: 0.3, pauseFor: [ 1, 4 ], // chance of a pause at a node, and how long
	hideReach: 1.0, hideHeight: 1.5, // m from a block at least this tall: a hiding place
	gap: 0.55, push: 0.7, // m between two civilians, and from a player
	doorway: 0.9, stand: 1.0, // m: a block this near on both sides makes a doorway; one who stands at his node stays within this of it
	rejoin: 6, // m: how far a civilian off his link looks for a node to walk back to
};

const flat = ( a, b ) => Math.hypot( a.x - b.x, a.z - b.z );

/** Distances along the graph from the nearest of `starts` to every node (Dijkstra; the graph is small).
 *  reach: nodes farther than this are left at Infinity, so a map round one civilian stays cheap. */
function distances( adj, nodes, starts, reach = Infinity ) {

	const d = new Map( nodes.map( ( n ) => [ n.id, Infinity ] ) ), open = new Set( starts );
	for ( const s of starts ) d.set( s, 0 );
	while ( open.size ) {

		let u = null;
		for ( const k of open ) if ( u === null || d.get( k ) < d.get( u ) ) u = k;
		open.delete( u );
		for ( const [ v, w ] of adj.get( u ) ) if ( d.get( u ) + w < d.get( v ) && d.get( u ) + w <= reach ) { d.set( v, d.get( u ) + w ); open.add( v ); }

	}

	return d;

}

/**
 * @param {{ graph: { nodes: any[], links: [string, string][] }, colliders: any[], count: number,
 *   rng: () => number, standable?: (x:number,z:number)=>boolean, walkable?: (a:{x,z}, b:{x,z})=>boolean,
 *   floor?: (x:number,z:number)=>number, params?: object, prefix?: string }} o  standable and walkable: the nav's
 *   (ai/waypoints.js). floor: the ground's height, so a walk is tested from the ground and not from a duct above it.
 */
export function createCrowd( { graph, colliders, count, rng, standable = () => true, walkable = () => true, floor = () => 0, params = {}, prefix = 'civ' } ) {

	const P = { ...CROWD_DEFAULTS, ...params };
	const nodes = graph.nodes, byId = new Map( nodes.map( ( n ) => [ n.id, n ] ) );
	const adj = new Map( nodes.map( ( n ) => [ n.id, [] ] ) );
	for ( const [ a, b ] of graph.links ) { const w = flat( byId.get( a ), byId.get( b ) ); adj.get( a ).push( [ b, w ] ); adj.get( b ).push( [ a, w ] ); }
	// Nodes beside a tall block: where a frightened civilian crouches.
	const tall = colliders.filter( ( c ) => c.type === 'box' && c.half.y * 2 >= P.hideHeight );
	const nearBlock = ( n ) => tall.some( ( c ) => Math.max( Math.abs( n.x - c.center.x ) - c.half.x, Math.abs( n.z - c.center.z ) - c.half.z ) < P.hideReach );
	// A doorway is no hiding place: it stands beside a wall, and five who hid in the entrance went round each other there.
	// A doorway's node: one the nav added in a door (a portal), or a node with a block close on both sides of it.
	const tight = ( n ) => [ [ 1, 0 ], [ 0, 1 ] ].some( ( [ ux, uz ] ) => ! standable( n.x + ux * P.doorway, n.z + uz * P.doorway ) && ! standable( n.x - ux * P.doorway, n.z - uz * P.doorway ) );
	const hides = nodes.filter( ( n ) => nearBlock( n ) && ! n.portal && ! tight( n ) && adj.get( n.id ).length );
	const hideDist = distances( adj, nodes, hides.map( ( n ) => n.id ) );
	const downhill = ( a, d ) => adj.get( a.node ).reduce( ( m, [ v ] ) => ( d.get( v ) < d.get( m ) && ! shut( v ) ? v : m ), a.node );
	const between = ( [ a, b ] ) => a + ( b - a ) * rng();
	const pick = ( list ) => list[ Math.floor( rng() * list.length ) ];

	// A node no link leaves (a corner the grid reached but nothing walks out of) is nobody's place: he would stand there for good.
	const joined = nodes.filter( ( n ) => adj.get( n.id ).length );
	const agents = [];
	for ( let i = 0; i < count; i ++ ) {

		const n = pick( joined );
		agents.push( { id: `${ prefix }${ i }`, x: n.x, z: n.z, yaw: rng() * 6.28, node: n.id, prev: null, to: n.id, react: null, off: false, exact: false,
			state: 'wander', speed: between( P.walk ), wait: 0, crouch: 0, fear: null, refuge: null, route: null, hits: 0, paint: null, look: rng(), heardAt: - Infinity } );

	}

	const index = new Map( agents.map( ( a ) => [ a.id, a ] ) );
	let time = 0;
	// Places closed for now (a shelf lies there: levels/topple.js). Nobody is sent to a node in one, and a civilian
	// caught in one is put on the nearest node outside.
	let blocked = null;
	const shut = ( id ) => { const n = byId.get( id ); return !! blocked && blocked( n.x, n.z ); };

	function panic( a, from ) {

		if ( a.state === 'flee' || a.state === 'hide' ) return;
		a.speed = between( P.run ); a.wait = 0; a.fear = { x: from.x, z: from.z };
		if ( rng() < P.fleeShare || ! hides.length ) { a.state = 'flee'; takeRefuge( a, from ); } else a.state = 'hide';

	}

	// The runner's refuge: among the hiding places he can walk to within refugeReach, the one that puts the most
	// ground between him and the noise for the least walking, and that nobody else ran to. Never one nearer the noise.
	// None in reach: the spot in reach farthest from the noise, in the open. Then a map down to it.
	function takeRefuge( a, from ) {

		const d = distances( adj, nodes, [ a.node ], P.refugeReach ), here = flat( a, from );
		// Taken: another ran to it, or crouches there already.
		const taken = ( id ) => agents.filter( ( o ) => o !== a && ( o.refuge === id || ( o.state === 'hide' && o.node === id ) ) ).length;
		const worth = ( n ) => flat( n, from ) - P.refugeWalk * d.get( n.id ) - P.refugeTaken * taken( n.id );
		const best = ( list ) => list.filter( ( n ) => d.get( n.id ) <= P.refugeReach && ! shut( n.id ) && flat( n, from ) > here ).reduce( ( m, n ) => ( ! m || worth( n ) > worth( m ) ? n : m ), null );
		const n = best( hides ) ?? best( joined ) ?? byId.get( a.node );
		a.refuge = n.id;
		a.route = distances( adj, nodes, [ n.id ], P.refugeReach * 2 );

	}

	/** The next node to walk to, once at a node. */
	function nextNode( a ) {

		// A runner at his refuge, or with no way on to it (a shelf fell across it), crouches where he is.
		if ( a.state === 'flee' ) {

			const n = a.node === a.refuge ? a.node : downhill( a, a.route );
			if ( n === a.node ) { a.state = 'hide'; a.refuge = a.node; a.route = null; return null; }
			return n;

		}

		if ( a.state === 'hide' ) { if ( a.refuge !== null ) return null; const n = downhill( a, hideDist ); return n === a.node ? null : n; }
		if ( rng() < P.pause ) { a.wait = between( P.pauseFor ); return null; }
		const ways = adj.get( a.node ).map( ( [ v ] ) => v ).filter( ( v ) => v !== a.prev && ! shut( v ) );
		return ways.length ? pick( ways ) : a.prev !== null && ! shut( a.prev ) ? a.prev : null;

	}

	/** Off his link, with a block between him and his next node: back to the nearest node he can walk to. */
	function rejoin( a ) {

		a.off = false;
		const here = { x: a.x, y: floor( a.x, a.z ), z: a.z }, way = ( n ) => walkable( here, { x: n.x, y: floor( n.x, n.z ), z: n.z } );
		if ( way( byId.get( a.to ) ) ) return;
		// First the node he has just reached from a little short of it (a doorway's): a step on, and he stands on it.
		// Looking for the nearest node at once sent him back to the one behind, and a queue went round at each door.
		const at = byId.get( a.node );
		if ( a.to !== a.node && flat( a, at ) < 1 && way( at ) ) { a.to = a.node; a.prev = null; a.exact = true; return; }
		let best = null, bd = P.rejoin;
		for ( const n of joined ) { const d = flat( a, n ); if ( d < bd && way( n ) ) { best = n; bd = d; } }
		// He must stand on that node: from a little short of it the block may still be in the way.
		if ( best ) { a.node = a.to = best.id; a.prev = null; a.exact = true; }

	}

	function step( a, dt ) {

		// Where he stands or goes is closed: he is put on the nearest open node, and goes on from there.
		if ( blocked && ( blocked( a.x, a.z ) || shut( a.to ) ) ) {

			const n = joined.reduce( ( m, k ) => ( ! shut( k.id ) && ( ! m || flat( k, a ) < flat( m, a ) ) ? k : m ), null );
			if ( n ) { if ( blocked( a.x, a.z ) ) { a.x = n.x; a.z = n.z; } a.node = a.to = n.id; a.prev = null; a.off = false; }

		}

		const there = a.refuge !== null ? a.node === a.refuge : hideDist.get( a.node ) === 0;
		a.crouch += ( ( a.state === 'hide' && a.to === a.node && there ? 1 : 0 ) - a.crouch ) * Math.min( 1, dt * 5 );
		if ( a.wait > 0 ) { a.wait -= dt; return; }
		if ( a.off ) rejoin( a );
		const t = byId.get( a.to ), dx = t.x - a.x, dz = t.z - a.z, d = Math.hypot( dx, dz ), s = a.speed * dt;
		// Others crowd round a node, so near enough is there: 0.35 m.
		// One who stands at his node (he hides there, or has nowhere to go) stays where the others pushed him, within
		// `stand` of it: walking back to it each time, a group went round and round on the spot.
		// A node somebody stands on (he hides there) is reached within `stand` of it: a runner whose way went
		// through it went round and round him, pushed aside each time he came near.
		const taken = a.to !== a.node && agents.some( ( o ) => o !== a && o.node === a.to && o.to === o.node );
		const near = a.exact ? 0 : a.to === a.node || taken ? P.stand : 0.35;
		if ( d > Math.max( s, near ) ) { a.x += dx / d * s; a.z += dz / d * s; a.yaw = Math.atan2( - dx, - dz ); return; }
		if ( d <= s ) { a.x = t.x; a.z = t.z; } else a.off = true; // short of the node: the next leg starts off its link
		a.prev = a.node; a.node = a.to; a.exact = false;
		const n = nextNode( a );
		if ( n ) a.to = n;

	}

	/** Civilians and players push each other a little; a push into a block is refused. */
	function spread( players ) {

		for ( let i = 0; i < agents.length; i ++ ) {

			const a = agents[ i ];
			// Apart, and a step to his right ( side ), so two who meet head on pass each other.
			const push = ( o, gap, side ) => {

				const dx = a.x - o.x, dz = a.z - o.z, d = Math.hypot( dx, dz );
				if ( d >= gap || d < 1e-6 ) return;
				const k = ( gap - d ) * 0.5, rx = Math.cos( a.yaw ) * side, rz = - Math.sin( a.yaw ) * side;
				const x = a.x + ( dx / d + rx ) * k, z = a.z + ( dz / d + rz ) * k, to = byId.get( a.to );
				// Only to where he can stand and still walk straight to his next node: in a doorway, not behind its jamb.
				if ( standable( x, z ) && walkable( { x, y: floor( x, z ), z }, { x: to.x, y: floor( to.x, to.z ), z: to.z } ) ) { a.x = x; a.z = z; a.off = true; }

			};
			// One walking back to a node keeps his line: pushed off it by the others there, he would never stand on it.
			// The step to the right is for one who walks: one who stands only makes room.
			const stands = a.to === a.node || a.wait > 0 || a.crouch > 0.5;
			if ( ! a.exact ) for ( let j = 0; j < agents.length; j ++ ) if ( j !== i ) push( agents[ j ], P.gap, stands ? 0 : 0.8 );
			// Only one who walks makes room for a body. One who stands or crouches is in the way, one who runs
			// barges through: the body goes round the first, and is shoved by the second (levels/bump.js).
			if ( ! stands && a.speed < P.run[ 0 ] ) for ( const p of players ) push( p, P.push, 0 );

		}

	}

	return {

		agents, params: P, hides,
		/** fn( x, z ) -> true where nobody may walk for now, or null. */
		setBlocked( fn ) { blocked = fn; },
		has: ( id ) => index.has( id ),
		get: ( id ) => index.get( id ),

		/** A noise at `point`: a shot ( 'shot' ) or a ball breaking ( 'break' ). */
		hear( kind, point ) {

			const reach = kind === 'shot' ? P.hearShot : P.hearBreak;
			for ( const a of agents ) if ( flat( a, point ) <= reach ) { a.heardAt = time; panic( a, point ); }

		},

		/** A ball broke on civilian `id`: he panics, and wears the colour. */
		hit( id, color, from ) {

			const a = index.get( id );
			if ( ! a ) return;
			a.hits ++; a.paint = color; a.heardAt = time;
			panic( a, from );

		},

		/** One frame. players: positions { x, z } of the bodies a walking shopper makes room for (spread). */
		update( dt, players = [] ) {

			time += dt;
			for ( const a of agents ) {

				// Calm is each one's own: so long after the last noise he heard.
				const calm = time - a.heardAt > P.calmAfter;
				// A frightened neighbour frightens, while his own fright is fresh: a late runner frightens nobody.
				// The one he frightens takes the time of that noise, not of now, so the fright does not go round for ever.
				const fresh = ( o ) => ( o.state === 'flee' || o.state === 'hide' ) && time - o.heardAt < P.spreadFor && flat( o, a ) < P.spread;
				if ( a.state === 'wander' && a.react == null && agents.some( fresh ) ) a.react = time + between( P.react );
				if ( a.react != null && time >= a.react ) { a.react = null; const o = agents.find( ( q ) => q.fear && time - q.heardAt < P.spreadFor + P.react[ 1 ] && flat( q, a ) < P.spread * 2 ); if ( o && a.state === 'wander' ) { a.heardAt = o.heardAt; panic( a, o.fear ); } }
				if ( calm && ( a.state === 'hide' || a.state === 'flee' ) ) { a.state = 'wander'; a.speed = between( P.walk ); a.fear = null; a.refuge = null; a.route = null; }

				step( a, dt );

			}

			spread( players );

		},

		/** How many are frightened now (running or hiding). */
		get frightened() { return agents.filter( ( a ) => a.state !== 'wander' ).length; },

	};

}
