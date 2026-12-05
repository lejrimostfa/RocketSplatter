// The packs that move (levels/products.js): the loose ones, those that lie on the floor, and the clock.
//   fling( p, way, push, out, rng )  a pack leaves its place, out of its face or into the shelf
//   loosen( p )  a pack starts to move, from its shelf or from the floor
//   take( p )    a pack is picked up, to be put back
//   step( dt, rng )  loose packs fly, spin, bounce on the floor and come to rest.
//            At most `maxLoose` move at once: the oldest is laid on the floor.
// A pack that lands for the first time may spill: step() returns those landings.
// `fallen` lists the packs at rest on the floor, `version` changes with that list, `landed` holds
// the packs that struck the floor in the last step. No three.js. Event bus: none.

const lerp = ( [ a, b ], t ) => a + ( b - a ) * t;

/** P: the products params (levels/products.js PRODUCTS_DEFAULTS merged). */
export function createPackMotion( P ) {

	const loose = [], fallen = [], landed = [];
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

	// Over maxLoose the oldest loose pack is laid down.
	function trim() {

		while ( loose.length > P.maxLoose ) layDown( loose.shift() );

	}

	// A pack starts to move, from its shelf or from the floor.
	function loosen( p ) {

		if ( p.down ) { p.down = false; fallen.splice( fallen.indexOf( p ), 1 ); version ++; }
		p.state = 'loose'; p.since = time;
		loose.push( p );
		trim();

	}

	// A pack leaves its place: out of its face ( way 1 ) or into the shelf ( way -1 ), with some scatter and spin.
	function fling( p, way, push, out, rng ) {

		const along = ( rng() - 0.5 ) * 2 * P.scatter * ( way > 0 ? 1 : 0.15 );
		p.vx = way * p.normal.x * push + p.normal.z * along; p.vz = way * p.normal.z * push - p.normal.x * along; p.vy = lerp( P.lift, rng() );
		p.wx = ( rng() - 0.5 ) * 2 * P.spin; p.wy = ( rng() - 0.5 ) * P.spin; p.wz = ( rng() - 0.5 ) * 2 * P.spin;
		p.state = 'loose'; p.since = time;
		loose.push( p ); out.push( p );

	}

	/** One frame. Returns the packs that just touched the floor for the first time and spill. */
	function step( dt, rng ) {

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

	}

	/** A pack is taken up: it neither moves nor lies on the floor any more (somebody puts it back on its shelf). */
	function take( p ) {

		const i = loose.indexOf( p );
		if ( i >= 0 ) loose.splice( i, 1 );
		if ( p.down ) { p.down = false; fallen.splice( fallen.indexOf( p ), 1 ); version ++; }

	}

	/** Nothing moves and nothing lies on the floor any more (a new round). */
	function clear() {

		loose.length = 0; fallen.length = 0; landed.length = 0; version ++;

	}

	return {
		loose, fallen, landed, layDown, trim, loosen, fling, step, clear, take,
		get time() { return time; },
		get version() { return version; },
	};

}
