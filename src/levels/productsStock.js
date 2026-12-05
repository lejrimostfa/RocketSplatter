// The packs on a level's shelves, as built at the start (levels/products.js createProducts).
// Every block whose kind has `goods` (kit.js: a shelf, the top of a crawl
// bay) carries packs on its two long faces: a kick plate, five shelves,
// packs of seeded widths, heights and colours, standing 1 cm proud of the
// face. A pack is `shelf`, `loose` or `rest`.
// A crawl bay that is `full` has packs standing on the floor in both its
// mouths, as tall as its neighbours' first shelf: from the aisle it looks
// like a shelf. They are flagged `bay`.
// A shelf is an open rack (levels/rack.js): each shelf's collider gets its `flightCast` here, so a
// ball meets the boards and the packs still standing, and passes between them.
// The rng draws run collider by collider, side by side, row by row: a seed always gives the same goods.
// No three.js. Event bus: none.

import { BLOCKS } from './kit.js';
import { createRackCast } from './rack.js';

const lerp = ( [ a, b ], t ) => a + ( b - a ) * t;

/**
 * The packs on every shelf of `colliders`. P: the products params (levels/products.js PRODUCTS_DEFAULTS merged).
 * @returns {{ packs: object[], byShelf: Map<string, object[]>, inBays: object[] }}
 */
export function stockShelves( colliders, rng, P ) {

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

	return { packs, byShelf, inBays };

}
