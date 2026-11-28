// Hands of a generated body. A Meshy rig stops at the wrist: one joint per
// hand, no fingers. The hand is modelled open. In the game a hand is always
// around a grip, so the fingers are curled once, at load, in the modelled
// pose, and they stay curled.
//   handFrame   finds the hand's own axes from its vertices: along the
//               fingers, across the palm toward the thumb, and out of the
//               palm. The palm is taken to face the body, as it does on a
//               character standing with its arms down.
//   curlHand    bends everything past the knuckles along an arc toward
//               the palm. The arc is centred where the game puts a grip:
//               about 8 cm from the wrist, 3 cm off the palm.
// skinFit.js uses the palm axis to roll the hand onto the game's own palm.
// No three.js: plain arrays, unit tested. Event bus: none.

const sub = ( a, b ) => [ a[ 0 ] - b[ 0 ], a[ 1 ] - b[ 1 ], a[ 2 ] - b[ 2 ] ];
const dot = ( a, b ) => a[ 0 ] * b[ 0 ] + a[ 1 ] * b[ 1 ] + a[ 2 ] * b[ 2 ];
const cross = ( a, b ) => [ a[ 1 ] * b[ 2 ] - a[ 2 ] * b[ 1 ], a[ 2 ] * b[ 0 ] - a[ 0 ] * b[ 2 ], a[ 0 ] * b[ 1 ] - a[ 1 ] * b[ 0 ] ];
const unit = ( a ) => { const l = Math.hypot( a[ 0 ], a[ 1 ], a[ 2 ] ) || 1; return [ a[ 0 ] / l, a[ 1 ] / l, a[ 2 ] / l ]; };

export const CURL_DEFAULTS = {
	knuckle: 0.5, // share of the hand's length where the fingers start
	angle: 2.5, // radians the fingertips turn: a hand closed on a grip
	ease: 0.012, // metres over which the bend sets in, so the knuckles stay round
};

// How much of vertex v belongs to joint j.
const weightOf = ( v, j, skinIndex, skinWeight ) => { let w = 0; for ( let k = 0; k < 4; k ++ ) if ( skinIndex[ v * 4 + k ] === j ) w += skinWeight[ v * 4 + k ]; return w; };

/**
 * The axes of the hand of `side` ('Left' or 'Right'), in the frame of the positions.
 * @returns {{ joint: number, origin: number[], d: number[], e: number[], n: number[], length: number }}
 *   d: wrist to fingertips. e: across the palm. n: out of the palm, the way
 *   the fingers close. length: wrist to the furthest fingertip, along d.
 */
export function handFrame( { positions, skinIndex, skinWeight, joints }, side ) {

	const at = Object.fromEntries( joints.map( ( j ) => [ j.name, j.pos ] ) ), joint = joints.findIndex( ( j ) => j.name === side + 'Hand' );
	const origin = at[ side + 'Hand' ], d = unit( sub( origin, at[ side + 'ForeArm' ] ) ), pts = [];
	for ( let v = 0; v < positions.length / 3; v ++ ) if ( weightOf( v, joint, skinIndex, skinWeight ) > 0.5 ) pts.push( sub( [ positions[ v * 3 ], positions[ v * 3 + 1 ], positions[ v * 3 + 2 ] ], origin ) );
	if ( pts.length < 8 ) return null;
	// The wide axis of the hand, across d: the main axis of its vertices once their part along d is taken off.
	const mean = [ 0, 1, 2 ].map( ( c ) => pts.reduce( ( s, p ) => s + p[ c ], 0 ) / pts.length );
	const flat = pts.map( ( p ) => { const r = sub( p, mean ), a = dot( r, d ); return [ r[ 0 ] - a * d[ 0 ], r[ 1 ] - a * d[ 1 ], r[ 2 ] - a * d[ 2 ] ]; } );
	const C = [ 0, 1, 2 ].map( ( i ) => [ 0, 1, 2 ].map( ( j ) => flat.reduce( ( s, p ) => s + p[ i ] * p[ j ], 0 ) ) );
	let e = unit( cross( d, Math.abs( d[ 1 ] ) < 0.9 ? [ 0, 1, 0 ] : [ 1, 0, 0 ] ) );
	for ( let i = 0; i < 80; i ++ ) e = unit( C.map( ( r ) => dot( r, e ) ) );
	e = unit( sub( e, d.map( ( v ) => v * dot( e, d ) ) ) );
	// The palm faces the body: toward the plane of the spine.
	let n = unit( cross( d, e ) );
	const inward = [ at.Hips[ 0 ] - origin[ 0 ], 0, 0 ];
	if ( dot( n, inward ) < 0 ) { n = n.map( ( v ) => - v ); e = e.map( ( v ) => - v ); }
	return { joint, origin, d, e, n, length: Math.max( ...pts.map( ( p ) => dot( p, d ) ) ) };

}

/**
 * Curls the fingers of one hand, in place. Past the knuckle line, a point
 * that was at distance s along the fingers and height h over the palm's
 * surface goes onto an arc: it turns by angle * s / fingers about the axis
 * across the palm. Lengths along the fingers are kept.
 * @param {{ positions: Float32Array, normals?: Float32Array, skinIndex: ArrayLike<number>, skinWeight: ArrayLike<number> }} mesh
 * @param {ReturnType<typeof handFrame>} frame
 */
export function curlHand( mesh, frame, params = {} ) {

	const P = { ...CURL_DEFAULTS, ...params }, { positions, normals, skinIndex, skinWeight } = mesh, { joint, origin, d, e, n } = frame;
	const uk = frame.length * P.knuckle, fingers = frame.length - uk;
	if ( ! ( fingers > 1e-4 ) || ! P.angle ) return 0;
	const rho = fingers / P.angle; // radius of the arc at the palm's surface
	let moved = 0;
	for ( let v = 0; v < positions.length / 3; v ++ ) {

		const w = weightOf( v, joint, skinIndex, skinWeight );
		if ( w <= 0 ) continue;
		const r = sub( [ positions[ v * 3 ], positions[ v * 3 + 1 ], positions[ v * 3 + 2 ] ], origin ), u = dot( r, d );
		if ( u <= uk ) continue;
		const l = dot( r, e ), h = dot( r, n );
		// The bend sets in over a short length, then runs at a steady rate.
		const s = u - uk, phi = P.angle * ( s < P.ease ? s * s / ( 2 * P.ease ) : s - P.ease / 2 ) / fingers;
		const c = Math.cos( phi ), sn = Math.sin( phi ), k = rho - h;
		// Centre of the arc: over the knuckle line, a radius off the palm.
		const along = uk + k * sn, up = rho - k * c;
		const q = [ 0, 1, 2 ].map( ( i ) => origin[ i ] + d[ i ] * along + n[ i ] * up + e[ i ] * l );
		// A vertex shared with the wrist moves by its share only.
		for ( let i = 0; i < 3; i ++ ) positions[ v * 3 + i ] += ( q[ i ] - positions[ v * 3 + i ] ) * w;
		if ( normals ) {

			const m = [ normals[ v * 3 ], normals[ v * 3 + 1 ], normals[ v * 3 + 2 ] ], md = dot( m, d ), mn = dot( m, n ), me = dot( m, e );
			const rd = md * c - mn * sn, rn = md * sn + mn * c;
			for ( let i = 0; i < 3; i ++ ) normals[ v * 3 + i ] = d[ i ] * rd + n[ i ] * rn + e[ i ] * me;

		}

		moved ++;

	}

	return moved;

}
