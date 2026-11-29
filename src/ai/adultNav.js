// Where an adult may walk. At creation the colliders are sorted once: a top
// level with the street is ground, a bottom above his head is overhead, the
// rest blocks him. Hedges and ladders block him too, so he never hides or
// climbs. Ground lower than the street by more than dropMax is the ditch,
// the pipe or its pit: refused. On this, clear() tests a straight walk,
// path() plans over the optional nav graph (Dijkstra), approach() finds the
// nearest reachable point with a view of a place he cannot reach, and
// spotsNear() lists the hiding places and exits flagged in the graph.
// Event bus: none. adult.js creates it, adultSteer.js and adultModes.js call it.

import { footprintContains, hdist } from './geom.js';

/** @param {{ world:any, nav?:{nodes:any[],links:any[]}|null, P:any }} o */
export function createNav( { world, nav, P } ) {

	const groundY = ( x, z ) => world.groundAt( x, z ).y;
	const supportY = world.supportAt ? ( x, z ) => world.supportAt( x, z, P.streetLevel + P.stepUp ).y : groundY;

	// The obstacles, as copies: never vaultable for botMove, ladders grown.
	const obstacles = [];
	for ( const c of world.colliders || [] ) {

		if ( c.ladder ) {

			obstacles.push( { ...c, vaultable: false, half: { x: c.half.x + P.ladderPad, y: c.half.y, z: c.half.z + P.ladderPad } } );
			continue;

		}

		if ( ! c.passable ) {

			const bottom = c.type === 'cyl' ? c.center.y : c.center.y - c.half.y;
			const top = c.type === 'cyl' ? c.center.y + c.height : c.center.y + c.half.y;
			const r = ( c.type === 'cyl' ? c.radius : Math.hypot( c.half.x, c.half.z ) ) + 0.4;
			let ring = - Infinity;
			for ( let k = 0; k < 8; k ++ ) ring = Math.max( ring, groundY( c.center.x + r * Math.cos( k * Math.PI / 4 ), c.center.z + r * Math.sin( k * Math.PI / 4 ) ) );
			if ( top <= ring + P.stepUp || bottom >= ring + P.headClear ) continue;

		}

		obstacles.push( { ...c, vaultable: false } );

	}

	for ( const o of obstacles ) o.reach = o.type === 'cyl' ? o.radius : Math.hypot( o.half.x, o.half.z );

	const isLow = ( x, z ) => supportY( x, z ) < P.streetLevel - P.dropMax;
	const blockedAt = ( x, z, pad = P.bodyRadius, skip = null ) => {

		for ( const c of obstacles ) {

			const r = c.reach + pad;
			if ( Math.abs( x - c.center.x ) > r || Math.abs( z - c.center.z ) > r || c === skip ) continue;
			if ( footprintContains( c, x, z, pad ) ) return c;

		}

		return null;

	};

	const reachable = ( p ) => ! isLow( p.x, p.z ) && ! blockedAt( p.x, p.z );

	/** True when a straight walk from a to b meets no obstacle and no low ground. */
	function clear( a, b ) {

		const len = hdist( a, b ), pad = P.bodyRadius;
		const n = Math.max( 1, Math.ceil( len / 0.25 ) );
		const minX = Math.min( a.x, b.x ) - pad, maxX = Math.max( a.x, b.x ) + pad;
		const minZ = Math.min( a.z, b.z ) - pad, maxZ = Math.max( a.z, b.z ) + pad;
		const near = obstacles.filter( ( c ) => c.center.x + c.reach >= minX && c.center.x - c.reach <= maxX &&
			c.center.z + c.reach >= minZ && c.center.z - c.reach <= maxZ && ! footprintContains( c, a.x, a.z, pad ) );
		const startLow = isLow( a.x, a.z );
		for ( let i = 1; i <= n; i ++ ) {

			const x = a.x + ( b.x - a.x ) * i / n, z = a.z + ( b.z - a.z ) * i / n;
			for ( const c of near ) if ( footprintContains( c, x, z, pad ) ) return false;
			if ( ! startLow && isLow( x, z ) ) return false;

		}

		return true;

	}

	const nodes = ( nav && nav.nodes ) || [];
	const byId = new Map( nodes.map( ( n ) => [ n.id, n ] ) );
	const adj = new Map( nodes.map( ( n ) => [ n.id, [] ] ) );
	for ( const [ a, b ] of ( nav && nav.links ) || [] ) {

		if ( ! byId.has( a ) || ! byId.has( b ) ) continue;
		adj.get( a ).push( b );
		adj.get( b ).push( a );

	}

	// The `max` nearest nodes in clear line of p, testing the nearest first.
	const nearestClear = ( p, max, fromP ) => {

		const out = [];
		for ( const e of nodes.map( ( n ) => ( { n, d: hdist( n, p ) } ) ).sort( ( u, v ) => u.d - v.d ) ) {

			if ( fromP ? clear( p, e.n ) : clear( e.n, p ) ) out.push( e );
			if ( out.length >= max ) break;

		}

		return out;

	};

	/** Waypoints from `from` to `to`, ending with `to`. Straight when clear or without a graph. */
	function path( from, to ) {

		if ( ! nodes.length || clear( from, to ) ) return [ { x: to.x, z: to.z } ];
		const starts = nearestClear( from, 3, true ), ends = nearestClear( to, 3, false );
		if ( ! starts.length || ! ends.length ) return [ { x: to.x, z: to.z } ];
		const endCost = new Map( ends.map( ( e ) => [ e.n.id, e.d ] ) );
		const dist = new Map(), prev = new Map(), open = new Set();
		for ( const s of starts ) { dist.set( s.n.id, s.d ); prev.set( s.n.id, null ); open.add( s.n.id ); }
		let best = null, bestCost = Infinity;
		while ( open.size ) {

			let u = null;
			for ( const id of open ) if ( u === null || dist.get( id ) < dist.get( u ) ) u = id;
			open.delete( u );
			const du = dist.get( u );
			if ( du >= bestCost ) break;
			if ( endCost.has( u ) && du + endCost.get( u ) < bestCost ) { best = u; bestCost = du + endCost.get( u ); }
			for ( const v of adj.get( u ) ) {

				const dv = du + hdist( byId.get( u ), byId.get( v ) );
				if ( dv < ( dist.has( v ) ? dist.get( v ) : Infinity ) ) { dist.set( v, dv ); prev.set( v, u ); open.add( v ); }

			}

		}

		if ( best === null ) return [ { x: to.x, z: to.z } ];
		const out = [ { x: to.x, z: to.z } ];
		for ( let id = best; id !== null; id = prev.get( id ) ) out.unshift( { x: byId.get( id ).x, z: byId.get( id ).z, node: id } );
		return out;

	}

	const RINGS = [ 0.5, 0.8, 1.2, 1.8, 2.5, 3.5, 5 ];
	/**
	 * The point to walk to for a place: the place itself when reachable,
	 * else the nearest ring point that is reachable and sees it (`direct` false).
	 */
	function approach( target, from, eyeH, selfId ) {

		if ( reachable( target ) ) return { x: target.x, z: target.z, direct: true };
		const ty = Number.isFinite( target.y ) ? target.y : groundY( target.x, target.z );
		const aim = { x: target.x, y: ty + 0.4, z: target.z };
		let fallback = null;
		for ( const r of RINGS ) {

			let best = null, bestD = Infinity;
			for ( let k = 0; k < 16; k ++ ) {

				const a = k * Math.PI / 8, x = target.x + r * Math.cos( a ), z = target.z + r * Math.sin( a );
				if ( ! reachable( { x, z } ) ) continue;
				const d = from ? Math.hypot( x - from.x, z - from.z ) : r;
				if ( ! fallback ) fallback = { x, z, direct: false };
				const eye = { x, y: groundY( x, z ) + eyeH, z };
				const hit = world.segmentCast( eye, aim, { ignorePlayerId: selfId } );
				const sees = ! hit || hit.playerId || Math.hypot( hit.point.x - aim.x, hit.point.y - aim.y, hit.point.z - aim.z ) < 0.5;
				if ( sees && d < bestD ) { best = { x, z, direct: false }; bestD = d; }

			}

			if ( best ) return best;

		}

		return fallback || { x: target.x, z: target.z, direct: false };

	}

	/** Nav nodes flagged hide or exit within `radius` of p, nearest first, at most n. */
	function spotsNear( p, n, radius ) {

		return nodes.filter( ( k ) => ( k.hide || k.exit ) && hdist( k, p ) <= radius )
			.map( ( k ) => ( { k, d: hdist( k, p ) } ) ).sort( ( u, v ) => u.d - v.d ).slice( 0, n ).map( ( e ) => e.k );

	}

	return { obstacles, isLow, blockedAt, reachable, clear, path, approach, spotsNear, hasGraph: nodes.length > 0 };

}
