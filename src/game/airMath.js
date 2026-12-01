// The plain maths behind the living air (airLife.js). No three.js, no DOM,
// so it runs in the unit tests.
//   wrapAround  puts a value inside a box of `size` centred on `centre`, by
//               repeating the box. The mote box follows the camera this way.
//   normaliseArea  an `area` is { minX, maxX, minZ, maxZ } or { halfX, halfZ }.
//   placeSwarms  where the gnat swarms hover: inside the area, on spots
//               that suit them (near hints, away from places to avoid).
// Event bus: none. airLife.js calls these once at creation or per frame.

/** `v` brought into [ centre - size / 2, centre + size / 2 ) by whole boxes. */
export function wrapAround( v, centre, size ) {

	const r = ( v - centre + size / 2 ) % size;
	return centre + ( r < 0 ? r + size : r ) - size / 2;

}

/** An area in one shape: { minX, maxX, minZ, maxZ }. */
export function normaliseArea( area ) {

	if ( area.halfX !== undefined ) return { minX: - area.halfX, maxX: area.halfX, minZ: - area.halfZ, maxZ: area.halfZ };
	return { minX: area.minX, maxX: area.maxX, minZ: area.minZ, maxZ: area.maxZ };

}

/**
 * Swarms: { x, z, lift, radius, count } each. `lift` is the height of the
 * centre above the ground. `spots` ({ x, z, weight? }) are hints, such as
 * nets and trees: the first swarms go near them. The others are free.
 * `avoid( x, z )` says true where a swarm would look wrong (the bare lane).
 * Every centre is at least `gap` from the others and `margin` inside the area.
 */
export function placeSwarms( { rnd, area, count = 6, spots = [], avoid = null, margin = 1.5, gap = 4, dots = [ 15, 40 ], radius = [ 0.5, 1.1 ], lift = [ 0.6, 2.2 ] } ) {

	const a = normaliseArea( area );
	const x0 = a.minX + margin, x1 = a.maxX - margin, z0 = a.minZ + margin, z1 = a.maxZ - margin;
	const out = [];
	const ok = ( x, z, g ) => x >= x0 && x <= x1 && z >= z0 && z <= z1 && ! ( avoid && avoid( x, z ) ) && out.every( ( s ) => Math.hypot( s.x - x, s.z - z ) >= g );
	const between = ( [ lo, hi ] ) => lo + ( hi - lo ) * rnd();

	for ( let i = 0; i < count; i ++ ) {

		let x = 0, z = 0, found = false;
		// Hinted spots first (a swarm hangs a little to one side of a net or a tree).
		if ( i < spots.length ) {

			for ( let t = 0; t < 12 && ! found; t ++ ) {

				const s = spots[ ( i + t ) % spots.length ], ang = rnd() * Math.PI * 2, r = 0.8 + 1.6 * rnd();
				x = s.x + Math.cos( ang ) * r; z = s.z + Math.sin( ang ) * r;
				found = ok( x, z, gap );

			}

		}

		// Then anywhere, with the gap shrinking when the area is crowded.
		for ( let t = 0, g = gap; t < 60 && ! found; t ++, g *= 0.97 ) {

			x = x0 + ( x1 - x0 ) * rnd(); z = z0 + ( z1 - z0 ) * rnd();
			found = ok( x, z, g );

		}

		if ( ! found ) {

			// Last resort: anywhere inside, so the count holds.
			x = x0 + ( x1 - x0 ) * rnd(); z = z0 + ( z1 - z0 ) * rnd();

		}

		out.push( { x, z, lift: between( lift ), radius: between( radius ), count: Math.round( between( dots ) ) } );

	}

	return out;

}

/** A small seeded random generator: the same numbers for the same seed. */
export function seeded( seed ) {

	let a = seed >>> 0;
	return () => {

		a = ( a + 0x6D2B79F5 ) >>> 0;
		let t = a;
		t = Math.imul( t ^ ( t >>> 15 ), t | 1 );
		t ^= t + Math.imul( t ^ ( t >>> 7 ), t | 61 );
		return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296;

	};

}
