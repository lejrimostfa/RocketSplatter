// The goods on a level's shelves, as data, and what a ball does to them.
// No three.js: levels/productsView.js draws them, the runtime wires them.
//
// Every block whose kind has `goods` (kit.js: a shelf, the top of a crawl
// bay) carries packs on its two long faces: a kick plate, five shelves,
// packs of seeded widths, heights and colours, standing 1 cm proud of the
// face. A pack is `shelf`, `loose` or `rest`.
// A crawl bay that is `full` has packs standing on the floor in both its
// mouths, as tall as its neighbours' first shelf: from the aisle it looks
// like a shelf. They are flagged `bay`.
// A shelf is an open rack (levels/rack.js): each shelf's collider gets its `flightCast` here, so a
// ball meets the boards and the packs still standing, and passes between them.
//   shove( pos, dir, rng )  a body crawls there: the bay packs within
//            `shoveReach` are pushed along its way
//   burst( colliderId, point, rng, color, velocity )  a ball broke on a shelf: the packs
//            within `reach` of the point fall off. With the ball's velocity: a pack struck from
//            the front slides across its board and falls in the next aisle (`through` of them),
//            pushing the pack that faced it out first; the others, and one struck from behind,
//            go out of their own face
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

import { BLOCKS } from './kit.js';
import { createRackCast } from './rack.js';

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
	const packs = [], byShelf = new Map(), inBays = [];
	for ( const c of colliders ) {

		if ( ! BLOCKS[ c.block ]?.goods ) continue;
		const list = [];
		// under: the block's underside. floor: the floor the run stands on (a bay's top hangs `lift` above it).
		const cos = Math.cos( c.yaw ), sin = Math.sin( c.yaw ), under = c.center.y - c.half.y, floor = under - ( c.lift ?? 0 );
		// Local (x across, z along) to world.
		const world = ( lx, lz ) => ( { x: c.center.x + lx * cos + lz * sin, z: c.center.z - lx * sin + lz * cos } );
		for ( const side of [ - 1, 1 ] ) for ( let row = 0; row < P.rows; row ++ ) {

			// Row -1: the packs standing in a full bay, from the floor to the height of a first shelf's packs.
			const inBay = row === 0 && c.bay?.full;
			const width = lerp( P.width, rng() ), base = inBay ? floor : floor + P.kick + row * P.pitch + P.board;
			if ( ! inBay && base < under - 1e-6 ) continue; // this row is in the crawl bay
			for ( let z = - c.half.z + 0.05; z + width < c.half.z - 0.05; z += width ) {

				const h = ( P.pitch - P.board ) * lerp( P.tall, rng() ) + ( inBay ? P.kick + P.board : 0 ), w = width * 0.88;
				const lx = side * ( c.half.x - P.depth / 2 + P.proud ), at = world( lx, z + width / 2 );
				const pack = {
					id: packs.length, shelf: c.id, side, row, x: at.x, y: base + h / 2, z: at.z, yaw: c.yaw,
					size: [ P.depth, h, w ], hue: rng(), label: rng() < 0.5, state: 'shelf', bay: !! inBay,
					vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, since: 0, landed: false, down: false, tint: 0, paint: 0,
					normal: { x: side * cos, z: - side * sin },
					// In its shelf's frame, and that shelf: for the rack's cast, and for a pack that slides across its board.
					lx, lz: z + width / 2, cx: c.center.x, cz: c.center.z, edge: c.half.x + P.depth / 2, sliding: false,
				};
				pack.home = { x: pack.x, y: pack.y, z: pack.z, rx: 0, ry: 0, rz: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, state: 'shelf', landed: false, sliding: false };
				packs.push( pack ); list.push( pack );
				if ( inBay ) inBays.push( pack );

			}

		}

		byShelf.set( c.id, list );
		c.flightCast = createRackCast( c, list, P );

	}

	const loose = [], fallen = [], landed = [], dirty = [];
	let time = 0, version = 0;

	// At rest, flat on a face: a tall pack lies on its side (a quarter turn about its depth), a low one stands.
	// The view turns a pack by its yaw, then rx about its own depth (Euler YXZ), so rx swaps height and width.
	function layDown( p ) {

		p.state = 'rest'; p.vx = p.vy = p.vz = p.wx = p.wy = p.wz = 0;
		const lie = p.size[ 1 ] > p.size[ 2 ];
		p.rx = lie ? Math.PI / 2 : 0; p.rz = 0;
		p.y = ( lie ? p.size[ 2 ] : p.size[ 1 ] ) / 2;
		if ( ! p.down ) { p.down = true; fallen.push( p ); version ++; }

	}

	// A pack starts to move, from its shelf or from the floor. Over maxLoose the oldest is laid down.
	function loosen( p ) {

		if ( p.down ) { p.down = false; fallen.splice( fallen.indexOf( p ), 1 ); version ++; }
		p.state = 'loose'; p.since = time;
		loose.push( p );
		while ( loose.length > P.maxLoose ) layDown( loose.shift() );

	}

	// A pack leaves its place: out of its face ( way 1 ) or into the shelf ( way -1 ), with some scatter and spin.
	function fling( p, way, push, out, rng ) {

		const along = ( rng() - 0.5 ) * 2 * P.scatter * ( way > 0 ? 1 : 0.15 );
		p.vx = way * p.normal.x * push + p.normal.z * along; p.vz = way * p.normal.z * push - p.normal.x * along; p.vy = lerp( P.lift, rng() );
		p.wx = ( rng() - 0.5 ) * 2 * P.spin; p.wy = ( rng() - 0.5 ) * P.spin; p.wz = ( rng() - 0.5 ) * 2 * P.spin;
		p.state = 'loose'; p.since = time;
		loose.push( p ); out.push( p );

	}

	const paintPack = ( p, color, amount ) => { p.tint = color; p.paint = Math.max( p.paint, amount ); dirty.push( p ); };

	return {

		packs, params: P, fallen, landed, dirty, loosen, paintPack,
		get loose() { return loose.length; },
		/** Changes each time the set of packs lying on the floor does. */
		get version() { return version; },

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

			while ( loose.length > P.maxLoose ) layDown( loose.shift() );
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
				p.state = 'loose'; p.since = time;
				loose.push( p ); out.push( p );

			}

			return out;

		},

		/** One frame. Returns the packs that just touched the floor for the first time and spill. */
		step( dt, rng ) {

			time += dt; landed.length = 0;
			const spills = [];
			for ( let i = loose.length - 1; i >= 0; i -- ) {

				const p = loose[ i ], low = Math.min( ...p.size ) / 2;
				// Crossing its shelf: it slides on its board, upright, until it is past the far edge.
				if ( p.sliding ) {

					p.x += p.vx * dt; p.z += p.vz * dt;
					if ( Math.abs( ( p.x - p.cx ) * p.normal.x + ( p.z - p.cz ) * p.normal.z ) > p.edge ) p.sliding = false;
					continue;

				}

				p.vy -= P.gravity * dt;
				p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
				p.rx += p.wx * dt; p.ry += p.wy * dt; p.rz += p.wz * dt;
				if ( p.y > low ) continue;
				// The floor: a bounce, friction, the spin dies.
				p.y = low;
				if ( p.vy < - 0.8 ) { p.struck = - p.vy; landed.push( p ); } // struck: m/s it met the floor at
				if ( ! p.landed ) { p.landed = true; if ( rng() < P.spill ) spills.push( p ); }
				p.vy = - p.vy * P.restitution;
				p.vx *= 1 - P.friction; p.vz *= 1 - P.friction;
				p.wx *= 0.5; p.wy *= 0.5; p.wz *= 0.5;
				if ( Math.abs( p.vy ) < P.settle && Math.hypot( p.vx, p.vz ) < P.settle ) { layDown( p ); loose.splice( i, 1 ); }

			}

			return spills;

		},

		/** A new round: every pack back on its shelf. */
		reset() {

			for ( const p of packs ) {

				if ( p.paint ) { p.paint = 0; dirty.push( p ); }
				if ( p.state !== 'shelf' ) Object.assign( p, p.home, { down: false } );

			}

			loose.length = 0; fallen.length = 0; landed.length = 0; version ++;

		},

	};

}
