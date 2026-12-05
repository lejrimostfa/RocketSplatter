// The goods on a level's shelves, as data, and what a ball does to them.
// No three.js: levels/productsView.js draws them, the runtime wires them.
//
// The packs are built in levels/productsStock.js (every shelf's two faces, a full crawl bay's
// mouths, the rack's `flightCast`) and moved in levels/productsMotion.js. A pack is `shelf`, `loose` or `rest`.
//   shove( pos, dir, rng )  a body crawls there: the bay packs within
//            `shoveReach` are pushed along its way
//   burst( colliderId, point, rng, color, velocity )  a ball broke on a shelf: the packs
//            within `reach` of the point fall off. With the ball's velocity: a pack struck from
//            the front slides across its board and falls in the next aisle (`through` of them),
//            pushing the pack that faced it out first; the others, and one struck from behind,
//            go out of their own face
//   spill( shelfIds, dir, rng )  a run of shelves goes over (levels/topple.js): every pack still on
//            those shelves is thrown the way it falls, the high ones farthest
//   restore( p )  a pack is put back on its shelf; `returned` lists those the view must place again
//   step( dt )  loose packs fly, spin, bounce on the floor and come to rest.
//            At most `maxLoose` move at once: the oldest is laid on the floor.
// A pack that lands for the first time may spill: step() returns those
// landings, and the runtime stamps a splat of the pack's colour there.
// What lies on the floor (levels/productsFloor.js: a body kicks it, a ball
// breaks on it) reads `fallen` and `version`, and moves a pack again with
// loosen(). `landed`: the packs that struck the floor in the last step, for
// the sound. A pack takes paint: `tint` (the ball's colour) and `paint`
// (0..1, how much of it shows); `dirty` lists those the view must recolour.
// Event bus: none.

import { stockShelves } from './productsStock.js';
import { createPackMotion } from './productsMotion.js';

export const PRODUCTS_DEFAULTS = {
	kick: 0.12, pitch: 0.42, rows: 5, board: 0.03, depth: 0.22, proud: 0.01,
	width: [ 0.12, 0.26 ], tall: [ 0.5, 0.85 ], // pack width (m) and height (share of a row)
	reach: 0.24, // m from the impact: the packs that fall
	through: 0.6, throughPush: [ 2.4, 3.8 ], // share of the packs struck from the front that cross the shelf, and their speed (m/s)
	shoveReach: 0.5, shovePush: [ 1.0, 2.2 ], // m round a crawling body, and m/s along its way
	push: [ 0.8, 2.4 ], lift: [ 0.3, 1.6 ], scatter: 0.9, spin: 9, // m/s out of the face and up, along it, rad/s
	gravity: 9.81, restitution: 0.3, friction: 0.6, settle: 0.25, // m/s under which a pack on the floor stops
	spill: 0.35, // share of packs that leave a splat where they land
	maxLoose: 300,
};

const lerp = ( [ a, b ], t ) => a + ( b - a ) * t;

/** A pack's colour, 0..1 per channel, from its hue: darker than full. The view and the spills share it. */
export function packRGB( k ) {

	const h = k.hue * Math.PI * 2, f = ( a ) => ( 0.5 + 0.5 * Math.cos( h - a ) ) * 0.55 + 0.03;
	return [ f( 0 ), f( 2.09 ), f( 4.19 ) ];

}

const WAY = { x: 0, z: 0 }, AHEAD = { x: 0, z: 0 };
/** A prone body that moves, or one that slides flat under a shelf, pushes the goods of a full crawl bay out of its way: at its chest and half a metre ahead. Returns the packs pushed. */
export function shoveBy( products, s, rng ) {

	if ( ( s.posture !== 'prone' && ! s.slide?.flat ) || ! ( s.speed > 0.1 ) ) return 0;
	WAY.x = s.vel.x / s.speed; WAY.z = s.vel.z / s.speed;
	AHEAD.x = s.pos.x + WAY.x * 0.5; AHEAD.z = s.pos.z + WAY.z * 0.5;
	return products.shove( s.pos, WAY, rng ).length + products.shove( AHEAD, WAY, rng ).length;

}

/** The packs on every shelf of `colliders`. rng: seeded, so a level always has the same goods. */
export function createProducts( { colliders, rng, params = {} } ) {

	const P = { ...PRODUCTS_DEFAULTS, ...params };
	const { packs, byShelf, inBays } = stockShelves( colliders, rng, P );
	const motion = createPackMotion( P ), { loose, fallen, landed, fling } = motion, dirty = [], returned = [];

	const paintPack = ( p, color, amount ) => { p.tint = color; p.paint = Math.max( p.paint, amount ); dirty.push( p ); };

	return {

		packs, params: P, fallen, landed, dirty, returned, loosen: motion.loosen, paintPack,
		/** The packs of one shelf (a collider id), wherever they are now. */
		of: ( shelfId ) => byShelf.get( shelfId ) ?? [],
		get loose() { return loose.length; },
		/** Changes each time the set of packs lying on the floor does. */
		get version() { return motion.version; },

		/** A ball broke at `point` on shelf `colliderId`: the packs near it fall. Returns them. color: the ball's paint, which the nearest take most of. */
		burst( colliderId, point, rng, color = null, velocity = null ) {

			const list = byShelf.get( colliderId );
			if ( ! list ) return [];
			const out = [];
			for ( const p of list ) {

				const far = Math.hypot( p.x - point.x, p.y - point.y, p.z - point.z ), within = P.reach + Math.max( ...p.size ) / 2;
				if ( p.state !== 'shelf' || far > within ) continue;
				// Without the ball's way, only the face the ball came to: a pack on the far side stays.
				if ( ! velocity && ( point.x - p.x ) * p.normal.x + ( point.z - p.z ) * p.normal.z < - 0.05 ) continue;
				if ( color !== null ) paintPack( p, color, 0.25 + 0.5 * ( 1 - far / within ) );
				// Struck from the front (the ball flies into its face): it may cross the shelf to the next aisle.
				const front = velocity && velocity.x * p.normal.x + velocity.z * p.normal.z < 0;
				if ( front && rng() < P.through ) {

					// The pack that faced it on the same board goes out first, ahead of it.
					for ( const q of list ) if ( q.state === 'shelf' && q.side === - p.side && q.row === p.row && Math.abs( q.lz - p.lz ) < ( q.size[ 2 ] + p.size[ 2 ] ) / 2 ) fling( q, 1, lerp( P.push, rng() ) + 1, out, rng );
					fling( p, - 1, lerp( P.throughPush, rng() ), out, rng );
					p.sliding = true; p.vy = 0;

				} else fling( p, 1, lerp( P.push, rng() ), out, rng );

			}

			motion.trim();
			return out;

		},

		/**
		 * A body crawls at `pos` along `dir` (unit, in plan): the bay packs within
		 * shoveReach are pushed along its way, off the floor a little. Returns them.
		 */
		shove( pos, dir, rng ) {

			const out = [];
			for ( const p of inBays ) {

				if ( p.state !== 'shelf' || Math.hypot( p.x - pos.x, p.z - pos.z ) > P.shoveReach ) continue;
				const push = lerp( P.shovePush, rng() ), side = ( rng() - 0.5 ) * 0.8;
				p.vx = dir.x * push - dir.z * side; p.vz = dir.z * push + dir.x * side; p.vy = 0.4 + rng() * 0.8;
				p.wx = ( rng() - 0.5 ) * P.spin; p.wy = ( rng() - 0.5 ) * P.spin; p.wz = ( rng() - 0.5 ) * P.spin;
				p.state = 'loose'; p.since = motion.time;
				loose.push( p ); out.push( p );

			}

			return out;

		},

		/** The shelves `shelfIds` go over toward dir (+1 or -1 along x): their packs are thrown that way. Returns them. */
		spill( shelfIds, dir, rng ) {

			const out = [];
			for ( const id of shelfIds ) for ( const p of byShelf.get( id ) ?? [] ) {

				if ( p.state !== 'shelf' ) continue;
				// A pack leaves at the speed of its place on the tipping shelf: the higher, the faster and the farther.
				const push = 0.6 + 1.5 * p.y + rng() * 0.8;
				p.vx = dir * push; p.vz = ( rng() - 0.5 ) * 1.2; p.vy = rng() * 0.8;
				p.wx = ( rng() - 0.5 ) * 2 * P.spin; p.wy = ( rng() - 0.5 ) * P.spin; p.wz = ( rng() - 0.5 ) * 2 * P.spin;
				p.state = 'loose'; p.since = motion.time; p.sliding = false;
				loose.push( p ); out.push( p );

			}

			motion.trim();
			return out;

		},

		/** Puts one pack back on its shelf, as it stood. False if it stands there already. */
		restore( p ) {

			if ( p.state === 'shelf' ) return false;
			motion.take( p );
			Object.assign( p, p.home, { down: false } );
			returned.push( p );
			return true;

		},

		/** One frame. Returns the packs that just touched the floor for the first time and spill (levels/productsMotion.js). */
		step: motion.step,

		/** A new round: every pack back on its shelf. */
		reset() {

			for ( const p of packs ) {

				if ( p.paint ) { p.paint = 0; dirty.push( p ); }
				if ( p.state !== 'shelf' ) Object.assign( p, p.home, { down: false } );

			}

			motion.clear(); returned.length = 0;

		},

	};

}
