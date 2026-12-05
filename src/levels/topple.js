// Runs of shelves that are pushed over and fall like dominoes. Pure rules, no three.js.
// A run is the pieces of one shelf run (kit.js shelfRun: two shelves and the top of a crawl bay,
// ids `<run>a`, `<run>t`, `<run>b`). Runs of one row stand side by side, an aisle apart.
//   push( runId, dir, byId )  a standing run goes over toward dir (+1 or -1 along x). It turns about
//             the foot of its far face and is flat on the floor after `fallTime`.
//   domino    past `knockAt` radians it knocks the next run of its row, if that one stands within
//             its own height plus `reach` of it. That one falls the same way, and so on.
//   down      it lies in the aisle: one low slab, as high as the run is deep (0.9 m), that a body vaults or stands on.
//             Its upright pieces are gone from the world until it is raised.
//   raise( runId )  it is stood up again in `riseTime`; its pieces are back at once.
// The colliders are changed in place, so the world, the movers and the balls see the change with
// no new list: the first piece becomes the slab, the others are put out of the world, and each
// keeps what it was to come back as it was. A piece's `flightCast` (levels/rack.js) is put away
// while it lies: a lying rack stops a ball like a box.
// update( dt ) returns what happened: [ { type: 'toppled' | 'landed' | 'raised', run, by } ].
// Event bus: none. The level's wiring (levels/toppleWire.js) emits shelfToppled, shelfLanded, shelfRaised.

// reach: the supermarket's runs are 2.2 m high and 2.5 m apart, so a run needs 0.3 m more than its height to knock the next.
export const TOPPLE_DEFAULTS = { fallTime: 1.15, riseTime: 1.6, knockAt: 1.15, reach: 0.35 };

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
		return { id, row: rowOf( id ), pieces, x: c0.center.x, z: ( z0 + z1 ) / 2, halfX: c0.half.x, halfZ: ( z1 - z0 ) / 2, height: top, state: 'up', dir: 0, angle: 0, t: 0, by: null, knocked: false,
			was: pieces.map( ( c ) => ( { center: { ...c.center }, half: { ...c.half }, size: [ ...c.size ], walkable: c.walkable, vaultable: c.vaultable, lift: c.lift, flightCast: c.flightCast } ) ) };

	} );
	const index = new Map( runs.map( ( r ) => [ r.id, r ] ) );

	// The next run of the row on the side it falls to, if it stands near enough to be knocked.
	const next = ( r ) => runs.filter( ( o ) => o.row === r.row && ( o.x - r.x ) * r.dir > 0 ).sort( ( a, b ) => Math.abs( a.x - r.x ) - Math.abs( b.x - r.x ) )[ 0 ] ?? null;
	const gap = ( a, b ) => Math.abs( b.x - a.x ) - a.halfX - b.halfX;

	function away( r ) { for ( const c of r.pieces ) { c.center.y = AWAY; c.flightCast = undefined; } }
	function back( r ) { r.pieces.forEach( ( c, i ) => { const w = r.was[ i ]; Object.assign( c.center, w.center ); Object.assign( c.half, w.half ); c.size = [ ...w.size ]; c.walkable = w.walkable; c.vaultable = w.vaultable; c.lift = w.lift; c.flightCast = w.flightCast; } ); }
	/** Where a run lies once down: from the foot of its far face, its height out, its depth high. */
	const zone = ( r ) => { const foot = r.x + r.dir * r.halfX, far = foot + r.dir * r.height; return { x0: Math.min( foot, far ), x1: Math.max( foot, far ), z0: r.z - r.halfZ, z1: r.z + r.halfZ, top: 2 * r.halfX }; };
	function slab( r ) {

		const k = zone( r ), c = r.pieces[ 0 ];
		c.center.x = ( k.x0 + k.x1 ) / 2; c.center.y = k.top / 2; c.center.z = r.z;
		c.half.x = ( k.x1 - k.x0 ) / 2; c.half.y = k.top / 2; c.half.z = r.halfZ;
		c.size = [ k.x1 - k.x0, k.top, 2 * r.halfZ ]; c.walkable = true; c.vaultable = true; c.lift = 0;

	}

	function push( id, dir, by = null ) {

		const r = index.get( id );
		if ( ! r || r.state !== 'up' || ! dir ) return false;
		Object.assign( r, { state: 'falling', dir: Math.sign( dir ), t: 0, angle: 0, by, knocked: false, fresh: true } );
		away( r );
		return true;

	}

	return {

		runs, params: P, zone,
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
					// It starts slowly and lands fast, as a thing that tips does.
					const k = Math.min( 1, r.t / P.fallTime );
					r.angle = Math.PI / 2 * k * k;
					const n = r.knocked ? null : next( r );
					if ( n && r.angle >= P.knockAt ) { r.knocked = true; if ( gap( r, n ) <= r.height + P.reach && push( n.id, r.dir, r.by ) ) { n.fresh = false; out.push( { type: 'toppled', run: n, by: r.by, knockedBy: r.id } ); } }
					if ( k >= 1 ) { r.state = 'down'; r.angle = Math.PI / 2; slab( r ); out.push( { type: 'landed', run: r, by: r.by } ); }

				} else if ( r.state === 'rising' ) {

					r.t += dt;
					const k = Math.min( 1, r.t / P.riseTime );
					r.angle = Math.PI / 2 * ( 1 - k ) * ( 1 - k );
					if ( k >= 1 ) { r.state = 'up'; r.angle = 0; r.dir = 0; r.by = null; out.push( { type: 'raised', run: r } ); }

				}

			}

			return out;

		},

		/** A new round: every run stands. */
		reset() { for ( const r of runs ) { back( r ); Object.assign( r, { state: 'up', dir: 0, angle: 0, t: 0, by: null, knocked: false, fresh: false } ); } },

	};

}
