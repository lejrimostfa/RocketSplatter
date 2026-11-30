// The temple's architecture as colliders (sim/contracts.js), in the frame of
// templeFrame.js. Nothing here is drawn: the renderer draws the real rooms of
// infinitex, these boxes and cylinders only stop bodies and balls where those
// rooms have stone. Every collider has `kind: 'arch'`, a `room` ('baths',
// 'corridor' or 'gallery'), a `part` (what it stands for) and `cover`: true
// where a bot may take it as cover (columns, piers, urns), false elsewhere.
//
// Choices:
//   walls     tall enough that no ball flies over them: the baths' to 44 m
//             (the dome's crown), the gallery's to 40 m (the pyramid ends
//             at 36 m). No ceiling over the two halls: a ball that leaves
//             up the oculus or past the pyramid falls back between the walls.
//   corridor  low rooms get a ceiling: the U, the vestibule, the alcoves
//             and the gallery's stub. A ball cannot leave through the vault.
//   pool      the curb is a vaultable ring. It is drawn 0.3 m high (the
//             infinitex geometry, kept as it is so its stored light still
//             loads). Its collider is 0.32 m: just above a step (stepUp
//             0.3), so it stops a walker. A vault needs 0.45 m
//             (movementParams.js): the curb sets its own minimum, vaultMin.
//             Its inner face runs down to the pool's floor. Under the water
//             a ledge 0.6 m high runs round the inside (POOL_LEDGE): a vault
//             from the hall lands on it, and it is the way out (a climb
//             onto it from the pool's floor, then a vault over the curb).
//             It is a fire step: from it the eye clears the curb. Infinitex
//             has no such ledge: it needs a mesh. Bots never vault the curb
//             (`botVault: false`): they stay out of the pool.
//   ramp      the gallery's three first flights are steps 0.26 m high, the
//             first one a solid stair against the east wall, the two others
//             thin decks a walker passes under. Balustrades are solid
//             boxes. A barrier at the top landing (14 m) closes the spiral.
//             They are built in templeRamp.js.
//
// Event bus: none.

import { CORRIDOR, COLUMNS, DEG, DOOR, HALL, NICHES, PIERS, ROOM, STATUES, STUB, URNS, VESTIBULE, corridorAt, fromGallery, line } from './templeFrame.js';
import { ramp } from './templeRamp.js';

const T = 0.6; // wall thickness
export const WALL_TOP = { baths: HALL.crown, corridor: CORRIDOR.crown + 0.5, gallery: 40 };
export const POOL_CURB = { inner: HALL.pool, outer: HALL.pool + 0.5, top: 0.32, drawn: 0.3, vaultMin: 0.3 };
export const POOL_LEDGE = { inner: HALL.pool - 0.7, outer: HALL.pool, top: - 0.6 };

// A box: middle (x, z), yaw, half extents across (hx, local x) and along (hz, local z), from y0 to y1.
function box( out, id, room, part, x, z, yaw, hx, hz, y0, y1, extra = {} ) {

	out.push( { id, kind: 'arch', room, part, type: 'box', center: { x, y: ( y0 + y1 ) / 2, z }, half: { x: hx, y: ( y1 - y0 ) / 2, z: hz }, yaw, surface: 'stone', cover: false, size: [ 2 * hx, y1 - y0, 2 * hz ], ...extra } );

}

function cyl( out, id, room, part, x, z, radius, y0, y1, extra = {} ) {

	out.push( { id, kind: 'arch', room, part, type: 'cyl', center: { x, y: y0, z }, radius, height: y1 - y0, surface: 'stone', cover: false, ...extra } );

}

// A box whose local z axis points out from the baths' middle at angle a: local x is the tangent.
const radial = ( out, id, room, part, a, r, hx, hz, y0, y1, extra ) => box( out, id, room, part, r * Math.sin( a ), r * Math.cos( a ), a, hx, hz, y0, y1, extra );

// A ring of boxes between radii r0 and r1, `step` radians each, over [ a0, a1 ].
function ring( out, prefix, room, part, r0, r1, a0, a1, step, y0, y1, extra ) {

	const n = Math.max( 1, Math.ceil( ( a1 - a0 ) / step - 1e-9 ) ), da = ( a1 - a0 ) / n;
	for ( let i = 0; i < n; i ++ ) {

		// Long enough to cover the outer radius: neighbours overlap a little.
		const half = r1 * Math.tan( da / 2 ) + 0.025;
		radial( out, `${prefix}.${i}`, room, part, a0 + ( i + 0.5 ) * da, ( r0 + r1 ) / 2, half, ( r1 - r0 ) / 2, y0, y1, extra );

	}

}

function baths( out ) {

	const { R } = HALL, top = WALL_TOP.baths, room = 'baths';
	// The round wall, with the vestibule and the four alcoves left open. The aquarium's glass is wall.
	const open = NICHES.map( ( n ) => [ ( ( n.at - n.half ) % ( 2 * Math.PI ) + 2 * Math.PI ) % ( 2 * Math.PI ), n ] ).sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
	open.forEach( ( [ from, n ], i ) => {

		const next = open[ ( i + 1 ) % open.length ][ 0 ] + ( i + 1 === open.length ? 2 * Math.PI : 0 );
		ring( out, `baths.wall.${n.name}`, room, 'wall', R, R + T, from + 2 * n.half, next, 5 * DEG, - 0.1, top );
		// Over the opening: the wall from its head up.
		radial( out, `baths.lintel.${n.name}`, room, 'wall', n.at, R + T / 2, ( R + T ) * Math.tan( n.half ) + 0.05, T / 2, n.height, top );

	} );

	// The alcoves: two sides, a back and a ceiling behind each opening.
	for ( const n of NICHES.slice( 1 ) ) {

		const w = R * Math.sin( n.half ), c0 = R * Math.cos( n.half ), back = c0 + n.depth;
		const ox = Math.sin( n.at ), oz = Math.cos( n.at ), sx = Math.cos( n.at ), sz = - Math.sin( n.at );
		const at = ( r, s ) => [ ox * r + sx * s, oz * r + sz * s ];
		for ( const side of [ - 1, 1 ] ) box( out, `baths.${n.name}.side${side}`, room, 'alcove', ...at( ( c0 + back + T ) / 2, side * ( w + T / 2 ) ), n.at, T / 2, ( back + T - c0 ) / 2, - 0.1, n.height + 0.5 );
		box( out, `baths.${n.name}.back`, room, 'alcove', ...at( back + T / 2, 0 ), n.at, w + T, T / 2, - 0.1, n.height + 0.5 );
		box( out, `baths.${n.name}.ceiling`, room, 'alcove', ...at( ( c0 + back ) / 2, 0 ), n.at, w + T, ( back - c0 ) / 2, n.height, n.height + 0.5 );

	}

	// The vestibule: its sides and its ceiling, open at its end onto the corridor.
	const V = VESTIBULE, vz = ( V.from + V.to ) / 2, vl = ( V.to - V.from ) / 2;
	for ( const side of [ - 1, 1 ] ) box( out, `baths.vestibule.side${side}`, room, 'vestibule', side * ( V.half + T / 2 ), vz, 0, T / 2, vl, - 0.1, V.height + 0.5 );
	box( out, 'baths.vestibule.ceiling', room, 'vestibule', 0, vz, 0, V.half + T, vl, V.height, V.height + 0.5 );

	// Six columns on moulded bases: good cover.
	COLUMNS.forEach( ( a, i ) => {

		const x = HALL.columns * Math.sin( a ), z = HALL.columns * Math.cos( a );
		cyl( out, `baths.column.${i}`, room, 'column', x, z, HALL.columnR, 0, HALL.ground, { cover: true } );
		cyl( out, `baths.base.${i}`, room, 'column', x, z, 1.15, 0, 0.55 );

	} );

	// A pier each side of the aquarium's glass, on a plinth.
	PIERS.forEach( ( a, i ) => {

		const c = a + ( i ? 1 : - 1 ) * 1.5 * DEG, x = ( R - 1.9 ) * Math.sin( c ), z = ( R - 1.9 ) * Math.cos( c );
		box( out, `baths.pier.${i}`, room, 'pier', x, z, a, 1.1, 1.9, 0, HALL.wall - 0.7, { cover: true } );
		box( out, `baths.pierPlinth.${i}`, room, 'pier', x, z, a, 1.32, 2.12, 0, 1.1 );

	} );

	// Bronze urns on stone plinths, 1 m off the wall.
	URNS.forEach( ( a, i ) => cyl( out, `baths.urn.${i}`, room, 'urn', ( R - 1 ) * Math.sin( a ), ( R - 1 ) * Math.cos( a ), 0.6, 0, 2.86, { cover: true } ) );
	// The statues in the alcoves, on their drums (infinitex thermes/statues.js, sizes read from the models).
	// A ball stops on them and paints them (templePaint.js), a walker goes round.
	for ( const s of STATUES ) for ( const d of s.at ) cyl( out, `baths.statue.${d}`, room, 'statue', s.r * Math.sin( d * DEG ), s.r * Math.cos( d * DEG ), s.radius, 0, s.top, { cover: true } );

	// The pool: its curb, the ledge under the water, the fountain.
	ring( out, 'baths.curb', room, 'curb', POOL_CURB.inner, POOL_CURB.outer, 0, 2 * Math.PI, 10 * DEG, - HALL.poolDepth, POOL_CURB.top, { vaultable: true, botVault: false, vaultMin: POOL_CURB.vaultMin } );
	ring( out, 'baths.ledge', room, 'ledge', POOL_LEDGE.inner, POOL_LEDGE.outer, 0, 2 * Math.PI, 15 * DEG, - HALL.poolDepth, POOL_LEDGE.top, { walkable: true } );
	const floor = - HALL.poolDepth;
	// The plinth is climbed from the pool's floor (1.32 m, under climbMax), crouched under the bowl: the bowl is a ceiling.
	cyl( out, 'baths.fountain.plinth', room, 'fountain', 0, 0, 1.45, floor, floor + 1.32, { walkable: true } );
	cyl( out, 'baths.fountain.stem', room, 'fountain', 0, 0, 0.45, floor + 1.32, floor + 5.4 );
	cyl( out, 'baths.fountain.bowl', room, 'fountain', 0, 0, 2.1, floor + 2.9, floor + 3.38, { walkable: true } );
	cyl( out, 'baths.fountain.cup', room, 'fountain', 0, 0, 1.0, floor + 4.45, floor + 4.7 );

}

// A box along the corridor from s0 to s1, its middle a metres to the side.
function along( out, id, room, part, s0, s1, a, halfA, y0, y1, grow = 0 ) {

	const sm = ( s0 + s1 ) / 2, [ , , tx, tz ] = line( sm ), p = corridorAt( sm, a );
	const { lead, radius } = CORRIDOR;
	const curved = s0 >= lead - 1e-6 && s1 <= lead + Math.PI * radius + 1e-6;
	// On the curve the chord must reach the outer edge of the box.
	const r = radius + Math.abs( a ) * ( a > 0 ? - 1 : 1 ) + halfA;
	const halfS = curved ? r * Math.tan( ( s1 - s0 ) / radius / 2 ) + grow : ( s1 - s0 ) / 2 + grow;
	box( out, id, room, part, p.x, p.z, Math.atan2( - tz, tx ), halfS, halfA, y0, y1 );

}

function corridor( out ) {

	const { half: H, lead, radius, length, jamb, spring, deep } = CORRIDOR, room = 'corridor', top = WALL_TOP.corridor, arc = Math.PI * radius;
	// Walls: one box a side on each straight, 24 a side on the curve. A ceiling over all.
	const cuts = ( n ) => [ [ 0, lead ], ...Array.from( { length: n }, ( _, i ) => [ lead + arc * i / n, lead + arc * ( i + 1 ) / n ] ), [ lead + arc, length ] ];
	cuts( 24 ).forEach( ( [ s0, s1 ], i ) => { for ( const side of [ - 1, 1 ] ) along( out, `corridor.wall.${side}.${i}`, room, 'wall', s0, s1, side * ( H + T / 2 ), T / 2, - 0.1, top, 0.03 ); } );
	cuts( 12 ).forEach( ( [ s0, s1 ], i ) => along( out, `corridor.ceiling.${i}`, room, 'ceiling', s0, s1, 0, H + T, CORRIDOR.crown, top, 0.05 ) );
	// A portal at each end: jambs 2.6 m apart and the wall over the arch.
	for ( const [ name, s0, head ] of [ [ 'baths', 0, VESTIBULE.height + 0.5 ], [ 'gallery', length - deep, top ] ] ) {

		for ( const side of [ - 1, 1 ] ) along( out, `corridor.portal.${name}.${side}`, room, 'portal', s0, s0 + deep, side * ( jamb + H + T ) / 2, ( H + T - jamb ) / 2, - 0.1, top );
		along( out, `corridor.portal.${name}.head`, room, 'portal', s0, s0 + deep, 0, jamb, spring + 1.0, head );

	}

}

function gallery( out ) {

	const { X, Z } = ROOM, top = WALL_TOP.gallery, room = 'gallery';
	const b = ( id, part, x, z, hx, hz, y0, y1, extra ) => { const p = fromGallery( x, z ); box( out, `gallery.${id}`, room, part, p.x, p.z, 0, hx, hz, y0, y1, extra ); };
	const c = ( id, part, x, z, r, y0, y1 ) => { const p = fromGallery( x, z ); cyl( out, `gallery.${id}`, room, part, p.x, p.z, r, y0, y1 ); };
	// Four walls. The windows are glass: wall. The door to the stub is open, 3.2 m wide.
	b( 'wall.west', 'wall', - X - T / 2, 0, T / 2, Z + T, - 0.1, top );
	b( 'wall.east', 'wall', X + T / 2, 0, T / 2, Z + T, - 0.1, top );
	b( 'wall.north', 'wall', 0, - Z - T / 2, X + T, T / 2, - 0.1, top );
	for ( const side of [ - 1, 1 ] ) b( `wall.south${side}`, 'wall', side * ( DOOR.half + X + T ) / 2, Z + T / 2, ( X + T - DOOR.half ) / 2, T / 2, - 0.1, top );
	b( 'wall.door', 'wall', 0, Z + T / 2, DOOR.half, T / 2, DOOR.spring + 0.3, top );
	// The stub: 3.5 m wide, 4.7 m high, from the door to the corridor's portal.
	const sz = ( STUB.from + STUB.to ) / 2, sl = ( STUB.to - STUB.from ) / 2;
	for ( const side of [ - 1, 1 ] ) b( `stub.side${side}`, 'stub', side * ( STUB.half + T / 2 ), sz, T / 2, sl + 0.05, - 0.1, STUB.height + 0.5 );
	b( 'stub.ceiling', 'stub', 0, ( Z + STUB.to ) / 2, STUB.half + T, ( STUB.to - Z ) / 2, STUB.height, STUB.height + 0.5 );
	// A round column in each corner on a basalt drum; two pilasters on each side wall.
	for ( const [ x, z ] of [ [ - X, - Z ], [ X, - Z ], [ X, Z ], [ - X, Z ] ] ) {

		c( `drum.${x}.${z}`, 'column', x, z, 1.08, 0, 1.34 );
		c( `column.${x}.${z}`, 'column', x, z, 0.85, 1.34, ROOM.H + 0.2 );

	}

	for ( const x of [ - X + 0.16, X - 0.16 ] ) for ( const z of [ - 4, 4 ] ) b( `pilaster.${x}.${z}`, 'pilaster', x, z, 0.16, 0.52, 0, 12.6 );
	ramp( b, c );

}

/** Every architectural collider of the temple. */
export function buildArchColliders() {

	const out = [];
	baths( out ); corridor( out ); gallery( out );
	return out;

}
