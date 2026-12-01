// The trunks of the firs around the field (trees.js), as the simulation and
// the paint see them. Pure: no three.js, so the colliders can be tested.
//   trunkAt()        the centre and the bark's radius of a fir at a height
//   treeColliders()  two stacked cylinders per fir: a body, the lens and a
//                    ball stop on them. They are no cover for the bots.
// The paint's sleeve around each trunk (treePaint.js) follows trunkAt().
// Event bus: none.

// Measured on public/trees/firs.glb, at scale 1, in the tree's own frame:
// the median centre of the trunk's vertices at 1 m and at 8 m up (a scanned
// trunk leans), and the radius that 90 % of them stay within, which is the
// outside of the bark. Below 1 m the roots flare: the bark keeps its 1 m radius.
export const FIR_TRUNKS = [
	{ at1: [ 0.04, - 0.03 ], at8: [ 0.10, 0.00 ], r1: 0.16, r8: 0.11 },
	{ at1: [ - 0.07, 0.01 ], at8: [ 0.10, 0.03 ], r1: 0.14, r8: 0.06 },
	{ at1: [ 0.12, 0.03 ], at8: [ 0.31, 0.14 ], r1: 0.13, r8: 0.08 },
];

// trees.js sets every fir 0.15 m into the ground. The colliders start deeper
// still, and reach into the crown (13 to 19 m tall at scale 1).
export const TRUNK = { sink: 0.15, base: - 1, split: 3.5, top: 14 };

/**
 * World centre and bark radius of a fir's trunk at `y` metres up its own axis
 * (scale 1). spot: { x, z, yaw, scale, kind } from placeFirs().
 */
export function trunkAt( spot, y, out = { x: 0, y: 0, z: 0, r: 0 } ) {

	const T = FIR_TRUNKS[ spot.kind ?? 0 ], s = spot.scale ?? 1, k = Math.max( 0, y - 1 ) / 7;
	const lx = T.at1[ 0 ] + ( T.at8[ 0 ] - T.at1[ 0 ] ) * k, lz = T.at1[ 1 ] + ( T.at8[ 1 ] - T.at1[ 1 ] ) * k;
	// The instance turns by its yaw about +Y (trees.js), then scales.
	const c = Math.cos( spot.yaw ?? 0 ), n = Math.sin( spot.yaw ?? 0 );
	out.x = spot.x + s * ( lx * c + lz * n );
	out.z = spot.z + s * ( - lx * n + lz * c );
	out.y = - TRUNK.sink + s * y;
	out.r = s * Math.max( T.r8 * 0.6, T.r1 + ( T.r8 - T.r1 ) * k );
	return out;

}

/** @param {{ x:number, z:number, yaw?:number, scale:number, kind?:number }[]} spots */
export function treeColliders( spots = [] ) {

	const out = [];
	spots.forEach( ( t, i ) => {

		const s = t.scale ?? 1, low = trunkAt( t, 1.5 ), high = trunkAt( t, ( TRUNK.split + 9 ) / 2 );
		const piece = ( id, at, y0, y1, r ) => out.push( {
			id, kind: 'tree', tree: i, type: 'cyl', center: { x: at.x, y: y0, z: at.z }, radius: r, height: y1 - y0,
			surface: 'bark', cover: false, botVault: false,
		} );
		const split = - TRUNK.sink + s * TRUNK.split;
		// Each piece as wide as the bark at its lower end, where it is widest.
		piece( `tree${ i }`, low, TRUNK.base, split, trunkAt( t, 0 ).r );
		piece( `tree${ i }top`, high, split, - TRUNK.sink + s * TRUNK.top, trunkAt( t, TRUNK.split ).r );

	} );
	return out;

}
