// Fits a rigged character from Meshy onto the game's own skeleton.
// The game animates 18 logical bones by code (mannequin.js). A generated
// character comes with its own 24 joints, its own proportions and its own
// rest pose. So, once, at load:
//   1. the character is turned to face -Z and scaled to the game's height;
//   2. every source joint gets a target: the rest position of the logical
//      bone it stands for, or a point along the spine, or where its parent
//      carries it;
//   3. every source joint gets one transform that moves it to its target,
//      turns its limb onto the game's limb and stretches it to the game's
//      length;
//   4. these transforms go into the bind matrices of the skeleton. Each
//      source joint rides the logical bone it stands for.
// The mesh keeps its modelled pose and its own weights. It is skinned
// once per frame, from that pose straight to the pose of the game, so no
// volume is lost in between. The poser, the IK and the marker hold do not
// change.
// No three.js: plain arrays, unit tested. Event bus: none.

/** Meshy biped joint to logical bone. */
export const MESHY_BONES = {
	Hips: 'pelvis', Spine02: 'belly', Spine01: 'chest', Spine: 'chest', neck: 'neck', Head: 'head', head_end: 'head', headfront: 'head',
	LeftShoulder: 'chest', LeftArm: 'upperArmL', LeftForeArm: 'lowerArmL', LeftHand: 'handL',
	RightShoulder: 'chest', RightArm: 'upperArmR', RightForeArm: 'lowerArmR', RightHand: 'handR',
	LeftUpLeg: 'thighL', LeftLeg: 'shinL', LeftFoot: 'footL', LeftToeBase: 'footL',
	RightUpLeg: 'thighR', RightLeg: 'shinR', RightFoot: 'footR', RightToeBase: 'footR',
	// The end joints some Meshy rigs export (ORBITERR's pilot): they ride their limb's last bone.
	LeftHand_End: 'handL', RightHand_End: 'handR', LeftToe_end: 'footL', RightToe_end: 'footR',
};
// The joint each joint points at: its limb runs from itself to that one.
const AIMS_AT = {
	Hips: 'Spine02', Spine02: 'Spine01', Spine01: 'Spine', Spine: 'neck', neck: 'Head',
	LeftShoulder: 'LeftArm', LeftArm: 'LeftForeArm', LeftForeArm: 'LeftHand', RightShoulder: 'RightArm', RightArm: 'RightForeArm', RightForeArm: 'RightHand',
	LeftUpLeg: 'LeftLeg', LeftLeg: 'LeftFoot', RightUpLeg: 'RightLeg', RightLeg: 'RightFoot',
};
// Joints that sit on a logical bone's rest position. The head and the feet
// sit a little off theirs: the head so that the eyes are where the game's
// camera is, the feet so that the soles are on the ground.
const PINNED = [ 'Hips', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot' ];
// The joints from the hips to the head: placed along the game's spine, each at its own share of the way.
const SPINE = [ 'Hips', 'Spine02', 'Spine01', 'Spine', 'neck', 'Head' ], SPINE_REST = [ 'pelvis', 'belly', 'chest', 'neck', 'head' ];
// How far up the head, from its joint to its top, the eyes are.
const EYE_SHARE = 0.45;
// Joints that take the turn of their parent and no stretch (a hand follows its forearm).
const FOLLOWS = { LeftHand: 'LeftForeArm', RightHand: 'RightForeArm' };

const sub = ( a, b ) => [ a[ 0 ] - b[ 0 ], a[ 1 ] - b[ 1 ], a[ 2 ] - b[ 2 ] ];
const add = ( a, b ) => [ a[ 0 ] + b[ 0 ], a[ 1 ] + b[ 1 ], a[ 2 ] + b[ 2 ] ];
const len = ( a ) => Math.hypot( a[ 0 ], a[ 1 ], a[ 2 ] );
const dot = ( a, b ) => a[ 0 ] * b[ 0 ] + a[ 1 ] * b[ 1 ] + a[ 2 ] * b[ 2 ];
const cross = ( a, b ) => [ a[ 1 ] * b[ 2 ] - a[ 2 ] * b[ 1 ], a[ 2 ] * b[ 0 ] - a[ 0 ] * b[ 2 ], a[ 0 ] * b[ 1 ] - a[ 1 ] * b[ 0 ] ];
const unit = ( a ) => { const l = len( a ) || 1; return [ a[ 0 ] / l, a[ 1 ] / l, a[ 2 ] / l ]; };
const mulM = ( A, B ) => { const C = new Array( 9 ); for ( let r = 0; r < 3; r ++ ) for ( let c = 0; c < 3; c ++ ) C[ r * 3 + c ] = A[ r * 3 ] * B[ c ] + A[ r * 3 + 1 ] * B[ 3 + c ] + A[ r * 3 + 2 ] * B[ 6 + c ]; return C; };
const mulV = ( A, v ) => [ A[ 0 ] * v[ 0 ] + A[ 1 ] * v[ 1 ] + A[ 2 ] * v[ 2 ], A[ 3 ] * v[ 0 ] + A[ 4 ] * v[ 1 ] + A[ 5 ] * v[ 2 ], A[ 6 ] * v[ 0 ] + A[ 7 ] * v[ 1 ] + A[ 8 ] * v[ 2 ] ];
const I3 = [ 1, 0, 0, 0, 1, 0, 0, 0, 1 ];

/** The shortest turn that takes unit a onto unit b, as a row-major 3x3. */
export function turn( a, b ) {

	const v = cross( a, b ), c = dot( a, b );
	if ( c < - 0.999999 ) { const p = unit( Math.abs( a[ 0 ] ) < 0.9 ? cross( a, [ 1, 0, 0 ] ) : cross( a, [ 0, 1, 0 ] ) ); return [ 2 * p[ 0 ] * p[ 0 ] - 1, 2 * p[ 0 ] * p[ 1 ], 2 * p[ 0 ] * p[ 2 ], 2 * p[ 1 ] * p[ 0 ], 2 * p[ 1 ] * p[ 1 ] - 1, 2 * p[ 1 ] * p[ 2 ], 2 * p[ 2 ] * p[ 0 ], 2 * p[ 2 ] * p[ 1 ], 2 * p[ 2 ] * p[ 2 ] - 1 ]; }
	const k = 1 / ( 1 + c ), [ x, y, z ] = v;
	return [ 1 - k * ( y * y + z * z ), k * x * y - z, k * x * z + y, k * x * y + z, 1 - k * ( x * x + z * z ), k * y * z - x, k * x * z - y, k * y * z + x, 1 - k * ( x * x + y * y ) ];

}

// Scale by `ratio` along unit axis u, 1 across it.
const stretch = ( u, ratio ) => { const k = ratio - 1; return [ 1 + k * u[ 0 ] * u[ 0 ], k * u[ 0 ] * u[ 1 ], k * u[ 0 ] * u[ 2 ], k * u[ 1 ] * u[ 0 ], 1 + k * u[ 1 ] * u[ 1 ], k * u[ 1 ] * u[ 2 ], k * u[ 2 ] * u[ 0 ], k * u[ 2 ] * u[ 1 ], 1 + k * u[ 2 ] * u[ 2 ] ]; };

// Which vertices say where the middle of a limb is, front to back, at the
// height of each joint: [ joints whose vertices count, lowest and highest
// offset of the slice from the joint ]. Arms are left alone: they do not
// hang straight down, so a level slice does not cut them across.
const TRUNK = [ 'Hips', 'Spine02', 'Spine01', 'Spine', 'neck', 'LeftShoulder', 'RightShoulder' ];
const DEPTH_OF = { Hips: [ [ ...TRUNK, 'LeftUpLeg', 'RightUpLeg' ], - 0.03, 0.03 ], Spine02: [ TRUNK, - 0.03, 0.03 ], Spine01: [ TRUNK, - 0.03, 0.03 ], Spine: [ TRUNK, - 0.03, 0.03 ], neck: [ TRUNK, - 0.03, 0.03 ], Head: [ [ 'Head' ], 0.04, 0.14 ] };
for ( const k of [ 'Left', 'Right' ] ) Object.assign( DEPTH_OF, { [ k + 'UpLeg' ]: [ [ k + 'UpLeg' ], - 0.06, 0 ], [ k + 'Leg' ]: [ [ k + 'UpLeg', k + 'Leg' ], - 0.03, 0.03 ], [ k + 'Foot' ]: [ [ k + 'Leg' ], 0.02, 0.1 ] } );
// Joints that follow another one: they are moved by the same amount.
const DEPTH_WITH = { head_end: 'Head', headfront: 'Head', LeftToeBase: 'LeftFoot', RightToeBase: 'RightFoot', LeftShoulder: 'Spine', RightShoulder: 'Spine' };

/**
 * Puts the joints of the trunk, the head and the legs back in the middle of
 * their limb, front to back. An automatic rig can place them well off it:
 * on this character the spine ran along the skin of the chest, 12 cm ahead
 * of the middle of the trunk, while the arms were right. Fitted as they
 * were, the trunk ended up behind its own shoulders.
 * The middle is read on the mesh: the vertices of the limb in a thin level
 * slice at the joint, halfway between the foremost and the hindmost.
 * @returns {{ name: string, parent: string|null, pos: number[] }[]} new joints; the input is not changed
 */
export function centreJoints( { positions, skinIndex, skinWeight }, joints ) {

	const at = Object.fromEntries( joints.map( ( j, i ) => [ j.name, i ] ) ), shift = {};
	for ( const [ name, [ group, lo, hi ] ] of Object.entries( DEPTH_OF ) ) {

		const j = joints[ at[ name ] ];
		if ( ! j ) continue;
		const set = new Set( group.map( ( n ) => at[ n ] ) );
		let zMin = Infinity, zMax = - Infinity, n = 0;
		for ( let v = 0; v < positions.length / 3; v ++ ) {

			const dy = positions[ v * 3 + 1 ] - j.pos[ 1 ];
			if ( dy < lo || dy > hi ) continue;
			let w = 0; for ( let k = 0; k < 4; k ++ ) if ( set.has( skinIndex[ v * 4 + k ] ) ) w += skinWeight[ v * 4 + k ];
			if ( w < 0.6 ) continue;
			zMin = Math.min( zMin, positions[ v * 3 + 2 ] ); zMax = Math.max( zMax, positions[ v * 3 + 2 ] ); n ++;

		}

		if ( n >= 12 ) shift[ name ] = ( zMin + zMax ) / 2 - j.pos[ 2 ];

	}

	for ( const [ name, of ] of Object.entries( DEPTH_WITH ) ) if ( shift[ of ] !== undefined ) shift[ name ] = shift[ of ];
	return joints.map( ( j ) => ( shift[ j.name ] ? { ...j, pos: [ j.pos[ 0 ], j.pos[ 1 ], j.pos[ 2 ] + shift[ j.name ] ] } : j ) );

}

/**
 * Rebuilds one side of a character from the other. Meshy sometimes models
 * one arm in a pose its own rig cannot follow. The good half is kept, cut
 * cleanly along the plane of the spine (triangles across it are split),
 * and copied across it: vertices, normals, weights (Left and Right joints
 * swapped) and joints.
 * The two halves share the colour texture, so `uvs` is kept for it. The
 * paint needs its own texel for every point of the body, so `paintUvs`
 * puts the two halves side by side: u / 2 for the kept half, u / 2 + 0.5
 * for the copy.
 * @param {object} o  positions, normals, uvs, index, skinIndex, skinWeight, joints (as in fitSkin), keep: 'Left' | 'Right'
 */
export function mirrorHalf( { positions, normals, uvs, index, skinIndex, skinWeight, joints, keep = 'Left' } ) {

	const at = Object.fromEntries( joints.map( ( j ) => [ j.name, j.pos ] ) ), x0 = at.Hips[ 0 ];
	// Which way the kept side lies from the spine, in the source's frame.
	const side = Math.sign( at[ keep + 'Arm' ][ 0 ] - x0 ) || 1, other = keep === 'Left' ? 'Right' : 'Left';
	const swap = joints.map( ( j ) => { const n = j.name.startsWith( keep ) ? other + j.name.slice( keep.length ) : j.name.startsWith( other ) ? keep + j.name.slice( other.length ) : j.name; return joints.findIndex( ( k ) => k.name === n ); } );
	const count = positions.length / 3, map = new Int32Array( count ).fill( - 1 ), cut = new Map();
	const P = [], N = [], U = [], UP = [], SI = [], SW = [], I = [];
	// Signed distance of a source vertex from the plane of the spine, positive on the kept side.
	const dist = ( v ) => ( positions[ v * 3 ] - x0 ) * side;
	// A point on the plane belongs to both halves. Its two copies must move
	// as one, or the body opens along its middle as soon as it is posed. So
	// such a point takes half of its weights from each side: what it had,
	// and the same on the joints of the other side. Up to four joints are
	// kept, never one of a pair without the other.
	const shared = ( v ) => {

		const acc = new Map();
		for ( let k = 0; k < 4; k ++ ) { const j = skinIndex[ v * 4 + k ], w = skinWeight[ v * 4 + k ] / 2; if ( ! ( w > 0 ) ) continue; acc.set( j, ( acc.get( j ) || 0 ) + w ); acc.set( swap[ j ], ( acc.get( swap[ j ] ) || 0 ) + w ); }
		let list = [ ...acc ].sort( ( a, b ) => b[ 1 ] - a[ 1 ] || a[ 0 ] - b[ 0 ] );
		if ( list.length > 4 ) list = list.slice( 0, swap[ list[ 3 ][ 0 ] ] === list[ 4 ][ 0 ] ? 3 : 4 );
		const sum = list.reduce( ( t, e ) => t + e[ 1 ], 0 ) || 1;
		return [ 0, 1, 2, 3 ].map( ( k ) => ( list[ k ] ? [ list[ k ][ 0 ], list[ k ][ 1 ] / sum ] : [ 0, 0 ] ) );

	};

	// Adds one point and its copy across the plane. Returns the index of the point; the copy is the next one.
	const push = ( x, y, z, nx, ny, nz, u, w, skinOf ) => {

		const a = P.length / 3, onPlane = Math.abs( x - x0 ) < 1e-7;
		P.push( x, y, z, 2 * x0 - x, y, z );
		// On the plane the surface runs straight across: its normal has no part along X.
		if ( normals && onPlane ) { const l = Math.hypot( ny, nz ) || 1; nx = 0; ny /= l; nz /= l; }
		if ( normals ) N.push( nx, ny, nz, - nx, ny, nz );
		U.push( u, w, u, w );
		UP.push( u / 2, w, u / 2 + 0.5, w );
		if ( onPlane ) { const s = shared( skinOf ); for ( let c = 0; c < 2; c ++ ) for ( const [ j, sw ] of s ) { SI.push( j ); SW.push( sw ); } return a; }
		for ( let k = 0; k < 4; k ++ ) { SI.push( skinIndex[ skinOf * 4 + k ] ); SW.push( skinWeight[ skinOf * 4 + k ] ); }
		for ( let k = 0; k < 4; k ++ ) { SI.push( swap[ skinIndex[ skinOf * 4 + k ] ] ); SW.push( skinWeight[ skinOf * 4 + k ] ); }
		return a;

	};

	const put = ( v ) => map[ v ] >= 0 ? map[ v ] : ( map[ v ] = push( positions[ v * 3 ], positions[ v * 3 + 1 ], positions[ v * 3 + 2 ], normals?.[ v * 3 ], normals?.[ v * 3 + 1 ], normals?.[ v * 3 + 2 ], uvs[ v * 2 ], uvs[ v * 2 + 1 ], v ) );
	// The point where the edge from a kept vertex to a dropped one meets the plane. It takes the skin of the kept one.
	const meet = ( inV, outV ) => {

		const key = inV + ':' + outV;
		if ( cut.has( key ) ) return cut.get( key );
		const t = dist( inV ) / ( dist( inV ) - dist( outV ) ), mix = ( arr, n, c ) => arr[ inV * n + c ] + ( arr[ outV * n + c ] - arr[ inV * n + c ] ) * t;
		let nx = 0, ny = 0, nz = 0;
		if ( normals ) { nx = mix( normals, 3, 0 ); ny = mix( normals, 3, 1 ); nz = mix( normals, 3, 2 ); const l = Math.hypot( nx, ny, nz ) || 1; nx /= l; ny /= l; nz /= l; }
		const a = push( x0, mix( positions, 3, 1 ), mix( positions, 3, 2 ), nx, ny, nz, mix( uvs, 2, 0 ), mix( uvs, 2, 1 ), inV );
		cut.set( key, a );
		return a;

	};

	const tri = ( A, B, C ) => I.push( A, B, C, A + 1, C + 1, B + 1 ); // the copy faces the other way round
	for ( let t = 0; t < index.length; t += 3 ) {

		const v = [ index[ t ], index[ t + 1 ], index[ t + 2 ] ], inside = v.map( ( k ) => dist( k ) >= 0 ), n = inside.filter( Boolean ).length;
		if ( n === 0 ) continue;
		if ( n === 3 ) { tri( put( v[ 0 ] ), put( v[ 1 ] ), put( v[ 2 ] ) ); continue; }
		// A triangle across the plane is cut along it: the kept part is a triangle or a quad.
		const poly = [];
		for ( let k = 0; k < 3; k ++ ) {

			const a = v[ k ], b = v[ ( k + 1 ) % 3 ];
			if ( inside[ k ] ) poly.push( put( a ) );
			if ( inside[ k ] !== inside[ ( k + 1 ) % 3 ] ) poly.push( inside[ k ] ? meet( a, b ) : meet( b, a ) );

		}

		for ( let k = 1; k + 1 < poly.length; k ++ ) tri( poly[ 0 ], poly[ k ], poly[ k + 1 ] );

	}

	const sideOf = ( n ) => n.startsWith( keep ) ? other + n.slice( keep.length ) : null;
	const mirrored = joints.map( ( j ) => {

		if ( j.name.startsWith( other ) ) { const src = at[ keep + j.name.slice( other.length ) ]; return { ...j, pos: [ 2 * x0 - src[ 0 ], src[ 1 ], src[ 2 ] ] }; }
		return sideOf( j.name ) ? j : { ...j, pos: [ x0, j.pos[ 1 ], j.pos[ 2 ] ] };

	} );
	return { positions: Float32Array.from( P ), normals: normals ? Float32Array.from( N ) : null, uvs: Float32Array.from( U ), paintUvs: Float32Array.from( UP ), index: Uint32Array.from( I ), skinIndex: Uint16Array.from( SI ), skinWeight: Float32Array.from( SW ), joints: mirrored };

}

/**
 * @param {object} o
 * @param {Float32Array} o.positions  source vertices, xyz
 * @param {Float32Array} [o.normals]
 * @param {ArrayLike<number>} o.skinIndex   4 per vertex, indices into o.joints
 * @param {ArrayLike<number>} o.skinWeight  4 per vertex
 * @param {{ name: string, parent: string|null, pos: number[] }[]} o.joints  rest positions in the source's own frame (+Z forward, +Y up)
 * @param {{ name: string, rest: number[] }[]} o.bones   the game's bones, in skeleton order (-Z forward)
 * @param {number[]} o.eye  the game's eye point in its rest pose
 * @param {{ Left?: number[], Right?: number[] }} [o.palms]  out-of-the-palm axis of each modelled hand, in the source's frame (skinHands.js)
 * @param {{ handL?: number[], handR?: number[] }} [o.restPalms]  the same axis of the game's hands in its rest pose
 * @param {Record<string,string>} [o.map]  source joint to logical bone
 * @returns {{ positions: Float32Array, normals: Float32Array|null, fit: { name: string, bone: string, matrix: number[] }[], baked: Float32Array, scale: number, joints: Record<string, number[]>, residual: Record<string, number>, limbRatio: Record<string, number> }}
 *   positions, normals: the mesh as modelled, in the game's frame and size.
 *   fit: per source joint, the logical bone it rides and the affine (3 rows
 *   of 4, row-major) that takes a modelled point to the game's rest pose.
 *   The skeleton's bind matrices are made from it, so the mesh is skinned
 *   once, from its modelled pose straight to the pose of the frame.
 *   baked: the vertices skinned to the game's rest pose, as a check and for
 *   measuring. joints: where each source joint lands. residual: distance
 *   left between a pinned joint and its bone (0 by construction).
 *   limbRatio: how much each limb is stretched (1 is none).
 */
export function fitSkin( { positions, normals = null, skinIndex, skinWeight, joints, bones, eye, palms = {}, restPalms = {}, map = MESHY_BONES } ) {

	const rest = Object.fromEntries( bones.map( ( b ) => [ b.name, b.rest ] ) );
	const J = {}, order = joints.map( ( j ) => j.name ), parent = Object.fromEntries( joints.map( ( j ) => [ j.name, j.parent ] ) );
	// 1. Face -Z: half a turn about Y.
	for ( const j of joints ) J[ j.name ] = [ - j.pos[ 0 ], j.pos[ 1 ], - j.pos[ 2 ] ];
	// Scale on the height of the eyes above the soles, so the body is the size the game's camera expects.
	// Then stand it with the soles on the ground and the hips over the origin.
	let sole = Infinity; for ( let i = 1; i < positions.length; i += 3 ) sole = Math.min( sole, positions[ i ] );
	const eyeY = J.Head[ 1 ] + EYE_SHARE * ( J.head_end[ 1 ] - J.Head[ 1 ] );
	const scale = eye[ 1 ] / ( eyeY - sole );
	const shift = [ - J.Hips[ 0 ] * scale, - sole * scale, - J.Hips[ 2 ] * scale ];
	const place = ( p ) => [ p[ 0 ] * scale + shift[ 0 ], p[ 1 ] * scale + shift[ 1 ], p[ 2 ] * scale + shift[ 2 ] ];
	for ( const n of order ) J[ n ] = place( J[ n ] );

	// 2. Targets.
	const T = {}, pin = {};
	for ( const n of PINNED ) if ( J[ n ] ) pin[ n ] = rest[ map[ n ] ];
	// The ankle keeps its own height above the sole. The head joint sits under the game's eye by its own distance to its eyes.
	for ( const k of [ 'Left', 'Right' ] ) pin[ k + 'Foot' ] = [ pin[ k + 'Foot' ][ 0 ], J[ k + 'Foot' ][ 1 ], pin[ k + 'Foot' ][ 2 ] ];
	pin.Head = [ rest.head[ 0 ], eye[ 1 ] - EYE_SHARE * ( J.head_end[ 1 ] - J.Head[ 1 ] ), rest.head[ 2 ] ];
	Object.assign( T, pin );
	const spineRest = SPINE_REST.map( ( n ) => ( n === 'head' ? pin.Head : rest[ n ] ) );
	// Spine joints keep their share of the way from the hips to the neck, along the game's spine.
	const srcLen = [ 0 ]; for ( let i = 1; i < SPINE.length; i ++ ) srcLen.push( srcLen[ i - 1 ] + len( sub( J[ SPINE[ i ] ], J[ SPINE[ i - 1 ] ] ) ) );
	const dstLen = [ 0 ]; for ( let i = 1; i < spineRest.length; i ++ ) dstLen.push( dstLen[ i - 1 ] + len( sub( spineRest[ i ], spineRest[ i - 1 ] ) ) );
	for ( let i = 1; i < SPINE.length - 1; i ++ ) {

		const d = srcLen[ i ] / srcLen[ srcLen.length - 1 ] * dstLen[ dstLen.length - 1 ];
		let k = 1; while ( k < dstLen.length - 1 && dstLen[ k ] < d ) k ++;
		const a = spineRest[ k - 1 ], b = spineRest[ k ], f = ( d - dstLen[ k - 1 ] ) / ( dstLen[ k ] - dstLen[ k - 1 ] );
		T[ SPINE[ i ] ] = [ a[ 0 ] + ( b[ 0 ] - a[ 0 ] ) * f, a[ 1 ] + ( b[ 1 ] - a[ 1 ] ) * f, a[ 2 ] + ( b[ 2 ] - a[ 2 ] ) * f ];

	}

	// 3. One transform per joint, parents first: v -> A ( v - J ) + T.
	const A = {}, limbRatio = {};
	const carried = ( n ) => { const p = parent[ n ]; return p && A[ p ] ? add( mulV( A[ p ], sub( J[ n ], J[ p ] ) ), T[ p ] ) : J[ n ]; };
	for ( const n of order ) {

		if ( ! T[ n ] ) T[ n ] = carried( n );
		const c = AIMS_AT[ n ];
		if ( c && J[ c ] ) {

			// The child's target: pinned or on the spine.
			const tc = T[ c ] ?? rest[ map[ c ] ];
			const s = sub( J[ c ], J[ n ] ), t = sub( tc, T[ n ] ), us = unit( s );
			limbRatio[ n ] = len( t ) / len( s );
			A[ n ] = mulM( turn( us, unit( t ) ), stretch( us, limbRatio[ n ] ) );

		} else if ( FOLLOWS[ n ] && A[ FOLLOWS[ n ] ] ) {

			// A hand takes the turn of its forearm, without its stretch.
			const f = FOLLOWS[ n ], to = unit( sub( T[ n ], T[ f ] ) );
			A[ n ] = turn( unit( sub( J[ n ], J[ f ] ) ), to );
			// Then it rolls about the forearm until its palm faces the way the game's palm does.
			const src = palms[ n.replace( 'Hand', '' ) ], dst = restPalms[ map[ n ] ];
			if ( src && dst ) {

				const across = ( v ) => unit( sub( v, to.map( ( c ) => c * dot( v, to ) ) ) );
				A[ n ] = mulM( turn( across( mulV( A[ n ], [ - src[ 0 ], src[ 1 ], - src[ 2 ] ] ) ), across( dst ) ), A[ n ] );

			}

		} else {

			// Toes go with the foot, the ends of the head with the head. A foot and a head keep their own turn.
			const p = parent[ n ];
			A[ n ] = p && ! PINNED.includes( n ) && A[ p ] && ! AIMS_AT[ p ] ? A[ p ] : I3;

		}

	}

	const fit = order.map( ( n ) => { const a = A[ n ], o = sub( T[ n ], mulV( a, J[ n ] ) ); return { name: n, bone: map[ n ], matrix: [ a[ 0 ], a[ 1 ], a[ 2 ], o[ 0 ], a[ 3 ], a[ 4 ], a[ 5 ], o[ 1 ], a[ 6 ], a[ 7 ], a[ 8 ], o[ 2 ] ] }; } );

	// 4. The mesh in the game's frame, and the same skinned once to the rest pose.
	const count = positions.length / 3, placed = new Float32Array( positions.length ), placedN = normals ? new Float32Array( normals.length ) : null, baked = new Float32Array( positions.length );
	for ( let v = 0; v < count; v ++ ) {

		const p0 = place( [ - positions[ v * 3 ], positions[ v * 3 + 1 ], - positions[ v * 3 + 2 ] ] );
		placed.set( p0, v * 3 );
		if ( placedN ) placedN.set( [ - normals[ v * 3 ], normals[ v * 3 + 1 ], - normals[ v * 3 + 2 ] ], v * 3 );
		let x = 0, y = 0, z = 0, total = 0;
		for ( let k = 0; k < 4; k ++ ) {

			const w = skinWeight[ v * 4 + k ];
			if ( ! ( w > 0 ) ) continue;
			const m = fit[ skinIndex[ v * 4 + k ] ].matrix;
			x += ( m[ 0 ] * p0[ 0 ] + m[ 1 ] * p0[ 1 ] + m[ 2 ] * p0[ 2 ] + m[ 3 ] ) * w;
			y += ( m[ 4 ] * p0[ 0 ] + m[ 5 ] * p0[ 1 ] + m[ 6 ] * p0[ 2 ] + m[ 7 ] ) * w;
			z += ( m[ 8 ] * p0[ 0 ] + m[ 9 ] * p0[ 1 ] + m[ 10 ] * p0[ 2 ] + m[ 11 ] ) * w;
			total += w;

		}

		if ( total ) baked.set( [ x / total, y / total, z / total ], v * 3 ); else baked.set( p0, v * 3 );

	}

	const residual = {};
	for ( const n of PINNED ) if ( J[ n ] ) residual[ n ] = len( sub( T[ n ], pin[ n ] ) );
	return { positions: placed, normals: placedN, fit, baked, scale, joints: T, residual, limbRatio };

}

/**
 * The triangles to draw when the head is left out (first person): every
 * triangle whose three corners belong mostly to the head goes.
 * @returns {Uint32Array} the kept indices
 */
export function withoutBone( index, skinIndex, skinWeight, bones, share = 0.5 ) {

	const set = new Set( [].concat( bones ) );
	const heavy = ( v ) => { let w = 0; for ( let k = 0; k < 4; k ++ ) if ( set.has( skinIndex[ v * 4 + k ] ) ) w += skinWeight[ v * 4 + k ]; return w >= share; };
	const keep = [];
	for ( let i = 0; i < index.length; i += 3 ) if ( ! ( heavy( index[ i ] ) && heavy( index[ i + 1 ] ) && heavy( index[ i + 2 ] ) ) ) keep.push( index[ i ], index[ i + 1 ], index[ i + 2 ] );
	return Uint32Array.from( keep );

}

/** Metres of surface per unit of UV, from the areas of the triangles: the scale the paint layer needs. */
export function metresPerUV( positions, uvs, index ) {

	let a3 = 0, a2 = 0;
	for ( let i = 0; i < index.length; i += 3 ) {

		const a = index[ i ] * 3, b = index[ i + 1 ] * 3, c = index[ i + 2 ] * 3;
		const e1 = [ positions[ b ] - positions[ a ], positions[ b + 1 ] - positions[ a + 1 ], positions[ b + 2 ] - positions[ a + 2 ] ], e2 = [ positions[ c ] - positions[ a ], positions[ c + 1 ] - positions[ a + 1 ], positions[ c + 2 ] - positions[ a + 2 ] ];
		a3 += len( cross( e1, e2 ) ) / 2;
		const ua = index[ i ] * 2, ub = index[ i + 1 ] * 2, uc = index[ i + 2 ] * 2;
		a2 += Math.abs( ( uvs[ ub ] - uvs[ ua ] ) * ( uvs[ uc + 1 ] - uvs[ ua + 1 ] ) - ( uvs[ uc ] - uvs[ ua ] ) * ( uvs[ ub + 1 ] - uvs[ ua + 1 ] ) ) / 2;

	}

	return Math.sqrt( a3 / ( a2 || 1 ) );

}
