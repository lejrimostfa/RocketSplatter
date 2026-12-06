// Runs of shelves that are pushed over and rest askew on the next one. Pure rules, no three.js.
// A run is the pieces of one shelf run (kit.js shelfRun: two shelves and the top of a crawl bay,
// ids `<run>a`, `<run>t`, `<run>b`). Runs of one row stand side by side, an aisle apart.
//   push( runId, dir, byId )  a standing run goes over toward dir (+1 or -1 along x). It turns about
//             the foot of its far face and is flat on the floor after `fallTime`.
//   lean      the next run of its row stands nearer than its height: it stops against that one's face,
//             askew (the user, 2026-12-06, in place of the domino). Under it, along the face it rests
//             on, the aisle keeps `crawl` metres or more: a body crosses it lying down, and only so.
//             Its pieces are two boxes: the run from its foot to where the room under it is `crawl`,
//             and above that room the rest, to the face it rests on. A run that rests on another
//             goes on to the floor if that one goes over.
//   down      nothing near enough: it lies in the aisle, one low slab, as high as the run is deep
//             (0.9 m), that a body vaults or stands on. Its upright pieces are gone until it is raised.
//   raise( runId )  it is stood up again in `riseTime`; its pieces are back at once.
// The colliders are changed in place, so the world, the movers and the balls see the change with
// no new list: the first piece becomes the slab, the others are put out of the world, and each
// keeps what it was to come back as it was. A piece's `flightCast` (levels/rack.js) is put away
// while it lies: a lying rack stops a ball like a box.
// update( dt ) returns what happened: [ { type: 'toppled' | 'landed' | 'raised', run, by } ].
// Event bus: none. The level's wiring (levels/toppleWire.js) emits shelfToppled, shelfLanded, shelfRaised.

// crawl: the room a lying body needs, as under a crawl bay (kit.js BAY). The supermarket's runs are 2.2 m high and
// 2 m apart: one rests 25 degrees off the floor, and the room under it is 0.92 m at most, too low to crouch in (0.95).
export const TOPPLE_DEFAULTS = { fallTime: 1.15, riseTime: 1.6, crawl: 0.54 };

const runOf = ( id ) => id.slice( 0, - 1 ), rowOf = ( run ) => run.replace( /\d+$/, '' );
const AWAY = - 50; // a piece out of the world: far under the floor

export function createTopples( { colliders, params = {} } ) {

	const P = { ...TOPPLE_DEFAULTS, ...params }, byRun = new Map();
	for ( const c of colliders ) {

		if ( c.kind !== 'block' || ( c.block !== 'shelf' && c.block !== 'shelfTop' ) ) continue;
		const id = runOf( c.id );
		if ( ! byRun.has( id ) ) byRun.set( id, [] );
		byRun.get( id ).push( c );

	}

	const runs = [ ...byRun ].map( ( [ id, pieces ] ) => {

		const z0 = Math.min( ...pieces.map( ( c ) => c.center.z - c.half.z ) ), z1 = Math.max( ...pieces.map( ( c ) => c.center.z + c.half.z ) );
		const top = Math.max( ...pieces.map( ( c ) => c.center.y + c.half.y ) ), c0 = pieces[ 0 ];
		return { id, row: rowOf( id ), pieces, x: c0.center.x, z: ( z0 + z1 ) / 2, halfX: c0.half.x, halfZ: ( z1 - z0 ) / 2, height: top, state: 'up', dir: 0, angle: 0, rest: Math.PI / 2, on: null, t: 0, by: null,
			was: pieces.map( ( c ) => ( { center: { ...c.center }, half: { ...c.half }, size: [ ...c.size ], walkable: c.walkable, vaultable: c.vaultable, lift: c.lift, flightCast: c.flightCast } ) ) };

	} );
	const index = new Map( runs.map( ( r ) => [ r.id, r ] ) );

	// The next run of the row on the side it falls to.
	const next = ( r ) => runs.filter( ( o ) => o.row === r.row && ( o.x - r.x ) * r.dir > 0 ).sort( ( a, b ) => Math.abs( a.x - r.x ) - Math.abs( b.x - r.x ) )[ 0 ] ?? null;
	const gap = ( a, b ) => Math.abs( b.x - a.x ) - a.halfX - b.halfX;
	const FLAT = Math.PI / 2;

	function away( r ) { for ( const c of r.pieces ) { c.center.y = AWAY; c.flightCast = undefined; } }
	function back( r ) { r.pieces.forEach( ( c, i ) => { const w = r.was[ i ]; Object.assign( c.center, w.center ); Object.assign( c.half, w.half ); c.size = [ ...w.size ]; c.walkable = w.walkable; c.vaultable = w.vaultable; c.lift = w.lift; c.flightCast = w.flightCast; } ); }
	/**
	 * How a run lies once down, along the way it fell (u, metres from the foot of its far face) and up:
	 * back: the u of its back face's foot (behind the foot when it leans), crawl: the u from which the room
	 * under it is P.crawl, contact: the u of the face it rests on (its height, flat), top: its highest point.
	 */
	const shape = ( r ) => {

		const a = r.rest, D = 2 * r.halfX, H = r.height, flat = a >= FLAT - 1e-9;
		return { foot: r.x + r.dir * r.halfX, dir: r.dir, flat, back: flat ? 0 : - D * Math.cos( a ), crawl: flat ? H : Math.min( H * Math.sin( a ), P.crawl * Math.tan( a ) ), contact: flat ? H : H * Math.sin( a ), top: flat ? D : D * Math.sin( a ) + H * Math.cos( a ), room: P.crawl };

	};
	/** Where a run lies once down, on the floor: from its back to the face it rests on. */
	const zone = ( r ) => { const k = shape( r ), a = k.foot + r.dir * k.back, b = k.foot + r.dir * k.contact; return { x0: Math.min( a, b ), x1: Math.max( a, b ), z0: r.z - r.halfZ, z1: r.z + r.halfZ, top: k.top }; };
	function box( c, u0, u1, y0, y1, r ) {

		const k = shape( r ), a = k.foot + r.dir * u0, b = k.foot + r.dir * u1, x0 = Math.min( a, b ), x1 = Math.max( a, b );
		c.center.x = ( x0 + x1 ) / 2; c.center.y = ( y0 + y1 ) / 2; c.center.z = r.z;
		c.half.x = ( x1 - x0 ) / 2; c.half.y = ( y1 - y0 ) / 2; c.half.z = r.halfZ;
		c.size = [ x1 - x0, y1 - y0, 2 * r.halfZ ]; c.lift = 0;

	}
	function slab( r ) {

		const k = shape( r ), [ p, q, w ] = r.pieces;
		if ( k.flat ) { box( p, 0, k.contact, 0, k.top, r ); p.walkable = true; p.vaultable = true; return; }
		// Askew: the run where nothing passes under it, then over the crawl the rest of it, to the face it rests on.
		const a = r.rest, D = 2 * r.halfX, upper = ( u ) => D * Math.sin( a ) + ( u + D * Math.cos( a ) ) / Math.tan( a );
		box( p, k.back, k.crawl, 0, Math.min( k.top, upper( k.crawl ) ), r );
		box( q, k.crawl, k.contact, k.room, k.top, r );
		for ( const c of [ p, q ] ) { c.walkable = false; c.vaultable = false; }
		if ( w ) w.center.y = AWAY;

	}
	/** The angle a run pushed toward dir comes to rest at, and the run it rests on. */
	function restOf( r ) {

		const n = next( r );
		if ( ! n || n.state !== 'up' ) return { rest: FLAT, on: null };
		const g = gap( r, n );
		return g < r.height ? { rest: Math.asin( g / r.height ), on: n.id } : { rest: FLAT, on: null };

	}

	function push( id, dir, by = null ) {

		const r = index.get( id );
		if ( ! r || r.state !== 'up' || ! dir ) return false;
		// A run something rests on goes over only the way that one leans: not back into it.
		if ( runs.some( ( o ) => o.on === id && o.dir !== Math.sign( dir ) ) ) return false;
		Object.assign( r, { state: 'falling', dir: Math.sign( dir ), t: 0, angle: 0, by, fresh: true } );
		Object.assign( r, restOf( r ) );
		away( r );
		return true;

	}

	return {

		runs, params: P, zone, shape,
		get: ( id ) => index.get( id ) ?? null,
		/** The run a collider is a piece of, or null. */
		of: ( colliderId ) => index.get( runOf( colliderId ?? '' ) ) ?? null,
		push,

		/** Stands a lying run up again. Its pieces are back in the world at once. */
		raise( id ) {

			const r = index.get( id );
			if ( ! r || r.state !== 'down' ) return false;
			back( r );
			r.state = 'rising'; r.t = 0;
			return true;

		},

		/** True where a run lies, falls or is being raised: nobody walks there. */
		blocked( x, z ) {

			for ( const r of runs ) {

				if ( r.state === 'up' ) continue;
				const k = zone( r );
				if ( x > k.x0 - 0.3 && x < k.x1 + 0.3 && z > k.z0 - 0.3 && z < k.z1 + 0.3 ) return true;

			}

			return false;

		},

		/** One frame. Returns what happened, in order. */
		update( dt ) {

			const out = [];
			// A run pushed since the last frame, by a body or by its neighbour.
			for ( const r of runs ) if ( r.fresh ) { r.fresh = false; out.push( { type: 'toppled', run: r, by: r.by } ); }
			for ( const r of runs ) {

				if ( r.state === 'falling' ) {

					r.t += dt;
					// It starts slowly and lands fast, as a thing that tips does. Toward FLAT, stopped at its rest.
					const k = Math.min( 1, r.t / P.fallTime );
					r.angle = Math.min( r.rest, FLAT * k * k );
					if ( r.angle >= r.rest ) { r.state = 'down'; r.angle = r.rest; slab( r ); out.push( { type: 'landed', run: r, by: r.by } ); }

				} else if ( r.state === 'down' && r.on && index.get( r.on ).state !== 'up' ) {

					// The run it rested on has gone over: it goes on to the floor, from where it was.
					away( r );
					Object.assign( r, { state: 'falling', rest: FLAT, on: null, t: P.fallTime * Math.sqrt( r.angle / FLAT ) } );

				} else if ( r.state === 'rising' ) {

					r.t += dt;
					const k = Math.min( 1, r.t / P.riseTime );
					r.angle = r.rest * ( 1 - k ) * ( 1 - k );
					if ( k >= 1 ) { Object.assign( r, { state: 'up', angle: 0, dir: 0, by: null, rest: FLAT, on: null } ); out.push( { type: 'raised', run: r } ); }

				}

			}

			return out;

		},

		/** A new round: every run stands. */
		reset() { for ( const r of runs ) { back( r ); Object.assign( r, { state: 'up', dir: 0, angle: 0, rest: FLAT, on: null, t: 0, by: null, fresh: false } ); } },

	};

}
