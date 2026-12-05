// The civilians of a living level (shoppers, students, passers-by), as a
// light crowd: no mannequin, no paint layer, one hit capsule each. They walk
// node to node on the level's nav graph (levels/navGrid.js), so they never
// cut through a block. A push, or a node reached from a little short of it,
// puts one off his link: then the straight way to his next node is tested
// (walkable), and where a block stands in it he first walks back to a node
// he can reach.
//   wander  from node to node, a pause now and then to look at a shelf
//   flee    a shot within earshot, a ball breaking close, or a panicked
//           neighbour (while the noise is recent): about two in three run to the exit farthest from the
//           noise, down a distance map made once per exit
//   hide    the others run to the nearest node beside a tall block (down one
//           distance map to all of them, made once) and crouch
//   out     a runner who reached an exit is gone; after `calmAfter` seconds of
//           quiet he walks back in, and the hidden stand up and wander again
// Pure: no three.js. levels/crowdView.js draws it, levels/life.js wires it.
// Event bus: none. life.js feeds hear() and hit() and reads `agents`.

export const CROWD_DEFAULTS = {
	walk: [ 1.0, 1.4 ], run: [ 3.2, 4.3 ], // m/s
	hearShot: 20, hearBreak: 6, // m: a shot or a breaking ball this near panics
	spread: 4, react: [ 0.3, 1.0 ], // m and s: a panicked neighbour panics you after a moment
	fleeShare: 0.65, calmAfter: 20, backIn: [ 2, 10 ], // s of quiet, then s before walking back in
	pause: 0.3, pauseFor: [ 1, 4 ], // chance of a pause at a node, and how long
	hideReach: 1.0, hideHeight: 1.5, // m from a block at least this tall: a hiding place
	gap: 0.55, push: 0.7, // m between two civilians, and from a player
	rejoin: 6, // m: how far a civilian off his link looks for a node to walk back to
};

const flat = ( a, b ) => Math.hypot( a.x - b.x, a.z - b.z );

/** Distances along the graph from the nearest of `starts` to every node (Dijkstra; the graph is small). */
function distances( adj, nodes, starts ) {

	const d = new Map( nodes.map( ( n ) => [ n.id, Infinity ] ) ), open = new Set( starts );
	for ( const s of starts ) d.set( s, 0 );
	while ( open.size ) {

		let u = null;
		for ( const k of open ) if ( u === null || d.get( k ) < d.get( u ) ) u = k;
		open.delete( u );
		for ( const [ v, w ] of adj.get( u ) ) if ( d.get( u ) + w < d.get( v ) ) { d.set( v, d.get( u ) + w ); open.add( v ); }

	}

	return d;

}

/**
 * @param {{ graph: { nodes: any[], links: [string, string][] }, colliders: any[], exits: {x,z}[], count: number,
 *   rng: () => number, standable?: (x:number,z:number)=>boolean, walkable?: (a:{x,z}, b:{x,z})=>boolean,
 *   floor?: (x:number,z:number)=>number, params?: object, prefix?: string }} o  standable and walkable: the nav's
 *   (ai/waypoints.js). floor: the ground's height, so a walk is tested from the ground and not from a duct above it.
 */
export function createCrowd( { graph, colliders, exits, count, rng, standable = () => true, walkable = () => true, floor = () => 0, params = {}, prefix = 'civ' } ) {

	const P = { ...CROWD_DEFAULTS, ...params };
	const nodes = graph.nodes, byId = new Map( nodes.map( ( n ) => [ n.id, n ] ) );
	const adj = new Map( nodes.map( ( n ) => [ n.id, [] ] ) );
	for ( const [ a, b ] of graph.links ) { const w = flat( byId.get( a ), byId.get( b ) ); adj.get( a ).push( [ b, w ] ); adj.get( b ).push( [ a, w ] ); }
	const nearest = ( p ) => nodes.reduce( ( a, n ) => ( flat( n, p ) < flat( a, p ) ? n : a ) );
	const doors = exits.map( ( e ) => { const n = nearest( e ); return { node: n.id, x: n.x, z: n.z, dist: distances( adj, nodes, [ n.id ] ) }; } );
	// Nodes beside a tall block: where a frightened civilian crouches.
	const tall = colliders.filter( ( c ) => c.type === 'box' && c.half.y * 2 >= P.hideHeight );
	const nearBlock = ( n ) => tall.some( ( c ) => Math.max( Math.abs( n.x - c.center.x ) - c.half.x, Math.abs( n.z - c.center.z ) - c.half.z ) < P.hideReach );
	const hides = nodes.filter( nearBlock );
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
			state: 'wander', speed: between( P.walk ), wait: 0, crouch: 0, fear: null, door: null, backAt: 0, hits: 0, paint: null, look: rng() } );

	}

	const index = new Map( agents.map( ( a ) => [ a.id, a ] ) );
	let time = 0, lastNoise = - Infinity;
	// Places closed for now (a shelf lies there: levels/topple.js). Nobody is sent to a node in one, and a civilian
	// caught in one is put on the nearest node outside.
	let blocked = null;
	const shut = ( id ) => { const n = byId.get( id ); return !! blocked && blocked( n.x, n.z ); };

	function panic( a, from ) {

		if ( a.state === 'flee' || a.state === 'hide' || a.state === 'out' ) return;
		a.speed = between( P.run ); a.wait = 0; a.fear = { x: from.x, z: from.z };
		if ( rng() < P.fleeShare || ! hides.length ) {

			a.state = 'flee';
			a.door = doors.reduce( ( m, d ) => ( flat( d, from ) > flat( m, from ) ? d : m ) );

		} else a.state = 'hide';

	}

	/** The next node to walk to, once at a node. */
	function nextNode( a ) {

		if ( a.state === 'flee' ) {

			if ( a.node === a.door.node ) { a.state = 'out'; return null; }
			return downhill( a, a.door.dist );

		}

		if ( a.state === 'hide' ) { const n = downhill( a, hideDist ); return n === a.node ? null : n; }
		if ( rng() < P.pause ) { a.wait = between( P.pauseFor ); return null; }
		const ways = adj.get( a.node ).map( ( [ v ] ) => v ).filter( ( v ) => v !== a.prev && ! shut( v ) );
		return ways.length ? pick( ways ) : a.prev !== null && ! shut( a.prev ) ? a.prev : null;

	}

	/** Off his link, with a block between him and his next node: back to the nearest node he can walk to. */
	function rejoin( a ) {

		a.off = false;
		const here = { x: a.x, y: floor( a.x, a.z ), z: a.z }, way = ( n ) => walkable( here, { x: n.x, y: floor( n.x, n.z ), z: n.z } );
		if ( way( byId.get( a.to ) ) ) return;
		let best = null, bd = P.rejoin;
		for ( const n of joined ) { const d = flat( a, n ); if ( d < bd && way( n ) ) { best = n; bd = d; } }
		// He must stand on that node: from a little short of it the block may still be in the way.
		if ( best ) { a.node = a.to = best.id; a.prev = null; a.exact = true; }

	}

	function step( a, dt ) {

		if ( a.state === 'out' ) return;
		// Where he stands or goes is closed: he is put on the nearest open node, and goes on from there.
		if ( blocked && ( blocked( a.x, a.z ) || shut( a.to ) ) ) {

			const n = joined.reduce( ( m, k ) => ( ! shut( k.id ) && ( ! m || flat( k, a ) < flat( m, a ) ) ? k : m ), null );
			if ( n ) { if ( blocked( a.x, a.z ) ) { a.x = n.x; a.z = n.z; } a.node = a.to = n.id; a.prev = null; a.off = false; }

		}

		a.crouch += ( ( a.state === 'hide' && a.to === a.node && hideDist.get( a.node ) === 0 ? 1 : 0 ) - a.crouch ) * Math.min( 1, dt * 5 );
		if ( a.wait > 0 ) { a.wait -= dt; return; }
		if ( a.off ) rejoin( a );
		const t = byId.get( a.to ), dx = t.x - a.x, dz = t.z - a.z, d = Math.hypot( dx, dz ), s = a.speed * dt;
		// Others crowd round a node, so near enough is there: 0.35 m, and 0.8 m from an exit.
		const near = a.exact ? 0 : a.state === 'flee' && a.to === a.door.node ? 0.8 : 0.35;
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
			if ( a.state === 'out' ) continue;
			// Apart, and a step to his right ( side ), so two who meet head on pass each other.
			const push = ( o, gap, side ) => {

				const dx = a.x - o.x, dz = a.z - o.z, d = Math.hypot( dx, dz );
				if ( d >= gap || d < 1e-6 ) return;
				const k = ( gap - d ) * 0.5, rx = Math.cos( a.yaw ) * side, rz = - Math.sin( a.yaw ) * side;
				const x = a.x + ( dx / d + rx ) * k, z = a.z + ( dz / d + rz ) * k;
				if ( standable( x, z ) ) { a.x = x; a.z = z; a.off = true; }

			};
			// One walking back to a node keeps his line: pushed off it by the others there, he would never stand on it.
			if ( ! a.exact ) for ( let j = 0; j < agents.length; j ++ ) if ( j !== i && agents[ j ].state !== 'out' ) push( agents[ j ], P.gap, 0.8 );
			for ( const p of players ) push( p, P.push, 0 );

		}

	}

	return {

		agents, params: P, hides, doors,
		/** fn( x, z ) -> true where nobody may walk for now, or null. */
		setBlocked( fn ) { blocked = fn; },
		has: ( id ) => index.has( id ),
		get: ( id ) => index.get( id ),

		/** A noise at `point`: a shot ( 'shot' ) or a ball breaking ( 'break' ). */
		hear( kind, point ) {

			const reach = kind === 'shot' ? P.hearShot : P.hearBreak;
			lastNoise = time;
			for ( const a of agents ) if ( flat( a, point ) <= reach ) panic( a, point );

		},

		/** A ball broke on civilian `id`: he panics, and wears the colour. */
		hit( id, color, from ) {

			const a = index.get( id );
			if ( ! a ) return;
			a.hits ++; a.paint = color; lastNoise = time;
			panic( a, from );

		},

		/** One frame. players: positions { x, z } the crowd makes room for. */
		update( dt, players = [] ) {

			time += dt;
			const calm = time - lastNoise > P.calmAfter;
			for ( const a of agents ) {

				// A frightened neighbour frightens.
				// Only while the noise is recent: once it is quiet, a late runner frightens nobody again.
				if ( calm ) a.react = null;
				else if ( a.state === 'wander' && a.react == null && agents.some( ( o ) => ( o.state === 'flee' || o.state === 'hide' ) && flat( o, a ) < P.spread ) ) a.react = time + between( P.react );
				if ( a.react != null && time >= a.react ) { a.react = null; const o = agents.find( ( q ) => q.fear && flat( q, a ) < P.spread * 2 ); panic( a, o?.fear ?? a ); }
				if ( calm && a.state === 'hide' ) { a.state = 'wander'; a.speed = between( P.walk ); a.fear = null; }
				if ( calm && a.state === 'out' ) {

					if ( ! a.backAt ) a.backAt = time + between( P.backIn );
					else if ( time >= a.backAt ) { a.state = 'wander'; a.backAt = 0; a.speed = between( P.walk ); a.fear = null; a.x = a.door.x; a.z = a.door.z; a.node = a.to = a.door.node; }

				}

				step( a, dt );

			}

			spread( players );

		},

		/** How many are frightened now (fleeing, hiding or gone). */
		get frightened() { return agents.filter( ( a ) => a.state !== 'wander' ).length; },

	};

}
