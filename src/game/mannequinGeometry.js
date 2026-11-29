// Rest layout and geometry of the procedural mannequin. Every segment is a
// rounded tube (capsule or rounded box) rigidly bound to one bone, merged
// into one indexed BufferGeometry. The uv is an atlas with one rectangle per
// segment, all at the same scale: u runs around the tube, v along it, both in
// metres divided by atlasMetres. Rest pose: feet at y = 0, facing -Z, +X is
// the right hand side. All bones have an identity rest rotation, so a rest
// offset from a bone is also its local offset.
// Event bus: none. mannequin.js builds the SkinnedMesh from this.

import * as THREE from 'three/webgpu';
import { roundRect, tubeFrame, closestOnTube } from './mannequinIK.js';

const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
const PAD = 0.004, CAP_STEPS = 4, ROW = 0.07, ARC_STEPS = 3;
const SPLAY = 10 * Math.PI / 180;
// The arms are those of the generated body (paintballer.js), measured on its
// rig at the game's scale: shoulder joints 18.8 cm from the middle, 1.437 m
// up, upper arm 24 cm, forearm 25 cm. So the fit does not stretch them.
export const LEN = { thigh: 0.46, shin: 0.47, upperArm: 0.24, lowerArm: 0.25, hand: 0.17 };

/** Arm joints of one side (sx = -1 left, 1 right). */
function arm( sx ) {

	const s = V( sx * 0.188, 1.437, 0 ), d = V( sx * Math.sin( SPLAY ), - Math.cos( SPLAY ), 0 );
	const e = s.clone().addScaledVector( d, LEN.upperArm ), w = e.clone().addScaledVector( d, LEN.lowerArm );
	return { s, e, w, d, palm: V( - sx * Math.cos( SPLAY ), - Math.sin( SPLAY ), 0 ) };

}

const ARMS = { L: arm( - 1 ), R: arm( 1 ) };
const LEGS = { L: leg( - 1 ), R: leg( 1 ) };
function leg( sx ) {

	const hip = 0.09 + LEN.thigh + LEN.shin;
	return { h: V( sx * 0.1, hip, 0 ), k: V( sx * 0.105, hip - LEN.thigh, 0 ), a: V( sx * 0.11, 0.09, 0 ) };

}

/** Bones in parent first order: [ name, parent, rest position ]. */
export const BONES = [
	[ 'pelvis', null, V( 0, 1.04, 0 ) ], [ 'belly', 'pelvis', V( 0, 1.13, 0 ) ], [ 'chest', 'belly', V( 0, 1.28, 0 ) ],
	[ 'neck', 'chest', V( 0, 1.53, 0 ) ], [ 'head', 'neck', V( 0, 1.62, 0 ) ], [ 'pack', 'pelvis', V( 0, 1.1, 0.12 ) ],
];
for ( const k of [ 'L', 'R' ] ) {

	const a = ARMS[ k ], l = LEGS[ k ];
	BONES.push( [ 'upperArm' + k, 'chest', a.s ], [ 'lowerArm' + k, 'upperArm' + k, a.e ], [ 'hand' + k, 'lowerArm' + k, a.w ] );
	BONES.push( [ 'thigh' + k, 'pelvis', l.h ], [ 'shin' + k, 'thigh' + k, l.k ], [ 'foot' + k, 'shin' + k, l.a ] );

}

export const REST = Object.fromEntries( BONES.map( ( b ) => [ b[ 0 ], b[ 2 ] ] ) );
export { ARMS, LEGS };
/** Eye point in rest space: between the eyes, at the front of the head. */
export const EYE = V( 0, 1.725, - 0.1 );

// Tubes: p0 to p1 is the straight part, the caps add e0 and e1 beyond it.
// The cross-section is a rounded rectangle: hx along `side`, hz along
// axis x side, corner radius rc. k0, k1 scale it at each end (taper).
const X = V( 1, 0, 0 ), Y = V( 0, 1, 0 ), BACK = V( 0, 0, 1 );
const tube = ( name, bone, part, p0, p1, side, hx, hz, rc, e0, e1, k0 = 1, k1 = 1 ) => ( { name, bone, part, p0, p1, side, hx, hz, rc, e0, e1, k0, k1 } );
const along = ( a, b, t ) => a.clone().lerp( b, t );
export const SEGMENTS = [
	tube( 'pelvis', 'pelvis', 'torso', V( 0, 0.98, 0 ), V( 0, 1.06, 0 ), X, 0.165, 0.12, 0.11, 0.07, 0.05 ),
	tube( 'belly', 'belly', 'torso', V( 0, 1.13, 0 ), V( 0, 1.23, 0 ), X, 0.155, 0.115, 0.1, 0.05, 0.05 ),
	tube( 'chest', 'chest', 'torso', V( 0, 1.29, 0 ), V( 0, 1.43, 0 ), X, 0.19, 0.13, 0.12, 0.06, 0.1 ),
	tube( 'neck', 'neck', 'torso', V( 0, 1.53, 0 ), V( 0, 1.6, 0 ), X, 0.055, 0.055, 0.055, 0.02, 0.02 ),
	tube( 'head', 'head', 'head', V( 0, 1.69, 0.01 ), V( 0, 1.735, 0.01 ), X, 0.095, 0.108, 0.095, 0.09, 0.095 ),
	tube( 'goggle', 'head', 'mask', V( - 0.065, 1.725, - 0.075 ), V( 0.065, 1.725, - 0.075 ), Y, 0.03, 0.035, 0.02, 0.025, 0.025 ),
	tube( 'visor', 'head', 'mask', V( - 0.045, 1.655, - 0.08 ), V( 0.045, 1.655, - 0.08 ), Y, 0.035, 0.04, 0.03, 0.03, 0.03 ),
	tube( 'pack', 'pack', 'pack', V( 0, 1.04, 0.175 ), V( 0, 1.17, 0.175 ), X, 0.13, 0.05, 0.04, 0.05, 0.05 ),
];
for ( const k of [ 'L', 'R' ] ) {

	const a = ARMS[ k ], l = LEGS[ k ], sx = k === 'L' ? - 1 : 1, armP = 'arm' + k, legP = 'leg' + k;
	const tip = a.w.clone().addScaledVector( a.d, 0.13 );
	SEGMENTS.push(
		tube( 'upperArm' + k, 'upperArm' + k, armP, along( a.s, a.e, 0.07 ), along( a.s, a.e, 0.93 ), BACK, 0.06, 0.06, 0.06, 0.06, 0.054, 1, 0.9 ),
		tube( 'lowerArm' + k, 'lowerArm' + k, armP, along( a.e, a.w, 0.1 ), along( a.e, a.w, 0.93 ), BACK, 0.05, 0.05, 0.05, 0.05, 0.042, 1, 0.85 ),
		tube( 'hand' + k, 'hand' + k, armP, a.w.clone().addScaledVector( a.d, 0.03 ), tip, a.palm, 0.024, 0.042, 0.02, 0.02, 0.024 ),
		tube( 'thigh' + k, 'thigh' + k, legP, along( l.h, l.k, 0.05 ), along( l.h, l.k, 0.93 ), X, 0.085, 0.085, 0.085, 0.085, 0.072, 1, 0.85 ),
		tube( 'shin' + k, 'shin' + k, legP, along( l.k, l.a, 0.04 ), l.a.clone(), X, 0.068, 0.068, 0.068, 0.068, 0.05, 1, 0.82 ),
		tube( 'foot' + k, 'foot' + k, legP, V( sx * 0.11, 0.055, 0.075 ), V( sx * 0.11, 0.055, - 0.17 ), X, 0.055, 0.055, 0.03, 0.035, 0.04 ),
	);

}

for ( const s of SEGMENTS ) s.frame = tubeFrame( s );

// Hit capsules in rest space: [ part, bone, a, b, radius, surface ].
export const CAPSULES = [
	[ 'head', 'head', V( 0, 1.685, 0.01 ), V( 0, 1.74, 0.01 ), 0.1, 'plastic' ],
	[ 'mask', 'head', V( 0, 1.725, - 0.075 ), V( 0, 1.655, - 0.08 ), 0.045, 'visor' ],
	[ 'torso', 'chest', V( 0, 1.3, 0 ), V( 0, 1.44, 0 ), 0.16, 'fabric' ],
	[ 'torso', 'belly', V( 0, 0.99, 0 ), V( 0, 1.21, 0 ), 0.14, 'fabric' ],
	[ 'pack', 'pack', V( - 0.08, 1.105, 0.175 ), V( 0.08, 1.105, 0.175 ), 0.065, 'plastic' ],
];
for ( const k of [ 'L', 'R' ] ) {

	const a = ARMS[ k ], l = LEGS[ k ];
	CAPSULES.push(
		[ 'arm' + k, 'upperArm' + k, a.s, a.e, 0.06, 'fabric' ],
		[ 'arm' + k, 'lowerArm' + k, a.e, a.w.clone().addScaledVector( a.d, 0.12 ), 0.05, 'fabric' ],
		[ 'leg' + k, 'thigh' + k, l.h, l.k, 0.085, 'fabric' ],
		[ 'leg' + k, 'shin' + k, l.k, l.a.clone().setY( 0.03 ), 0.068, 'fabric' ],
	);

}

/** Ring template: per column, the corner signs and the outward normal. */
function ringTemplate( s ) {

	const out = [], corners = [ [ 1, 1 ], [ - 1, 1 ], [ - 1, - 1 ], [ 1, - 1 ] ];
	const cx = s.hx - s.rc, cz = s.hz - s.rc;
	for ( let q = 0; q < 4; q ++ ) for ( let k = 0; k <= ARC_STEPS; k ++ ) {

		// A corner's first point repeats the previous corner's last one when the straight edge between them is empty.
		if ( ( k === 0 && q > 0 && ( q % 2 === 1 ? cx : cz ) < 1e-6 ) || ( q === 3 && k === ARC_STEPS && cz < 1e-6 ) ) continue;
		const th = q * Math.PI / 2 + k * Math.PI / ( 2 * ARC_STEPS );
		out.push( { sx: corners[ q ][ 0 ], sz: corners[ q ][ 1 ], nx: Math.cos( th ), nz: Math.sin( th ) } );

	}

	return out;

}

/** Section point of a template column at scale k and inset d. */
function ringPoint( t, s, k, d ) {

	const [ cx, cz, r ] = roundRect( s, k, d );
	return [ t.sx * cx + r * t.nx, t.sz * cz + r * t.nz ];

}

/** Rows along the tube: axial offset a, inset d, scale k, normal mix (cn, sn). */
function profile( s, L ) {

	const cap = ( end ) => {

		const k = end ? s.k1 : s.k0, dmax = k * Math.min( s.hx, s.hz ), e = Math.min( end ? s.e1 : s.e0, dmax );
		const sg = end ? 1 : - 1, a = end ? L : 0, out = [];
		if ( dmax - e > 1e-4 ) out.push( { a: a + sg * e, d: dmax, k, cn: 0, sn: sg } );
		if ( dmax - e > 0.03 ) out.push( { a: a + sg * e, d: ( dmax + e ) / 2, k, cn: 0, sn: sg } );
		for ( let i = CAP_STEPS; i >= 1; i -- ) {

			const f = i / CAP_STEPS * Math.PI / 2;
			out.push( { a: a + sg * e * Math.sin( f ), d: e * ( 1 - Math.cos( f ) ), k, cn: Math.cos( f ), sn: sg * Math.sin( f ) } );

		}

		return end ? out.reverse() : out;

	};

	const rows = cap( false ), n = Math.max( 1, Math.ceil( L / ROW ) ), first = rows.length;
	for ( let j = 0; j <= n; j ++ ) rows.push( { a: L * j / n, d: 0, k: s.k0 + ( s.k1 - s.k0 ) * j / n, cn: 1, sn: 0 } );
	return { rows: rows.concat( cap( true ) ), sideRows: [ first, first + n ] };

}

const perimeter = ( ring, close ) => {

	const out = [ 0 ];
	for ( let i = 1; i < ring.length + ( close ? 1 : 0 ); i ++ ) out.push( out[ i - 1 ] + Math.hypot( ring[ i % ring.length ][ 0 ] - ring[ i - 1 ][ 0 ], ring[ i % ring.length ][ 1 ] - ring[ i - 1 ][ 1 ] ) );
	return out;

};

/**
 * One tube in metres. u is the arc length around the ring, centred on the
 * island; v is the mean distance walked from ring to ring. On the straight
 * part both are exact, so the uv scale is uniform there.
 */
function buildTube( s ) {

	const { A, S, D, L } = s.frame, tpl = ringTemplate( s ), { rows, sideRows } = profile( s, L ), cols = tpl.length + 1;
	const frac = perimeter( tpl.map( ( t ) => ringPoint( t, s, 1, 0 ) ), true ), per = frac[ cols - 1 ];
	const pos = [], nor = [], uv = [], idx = [], sides = [], prev = [], p = new THREE.Vector3(), n = new THREE.Vector3();
	// A tapered round tube is a cone frustum: its side unrolls exactly onto an annular sector.
	const g = s.hx * ( s.k1 - s.k0 ) / L, cone = Math.abs( g ) > 1e-6 && s.hx === s.hz && s.hx === s.rc;
	const slant = Math.sqrt( 1 + g * g ), span = Math.abs( g ) / slant * per / s.hx;
	const rho = ( a ) => s.hx * ( s.k0 + ( s.k1 - s.k0 ) * a / L ) * slant / Math.abs( g );
	let v = 0, width = 0, v0 = 0;
	rows.forEach( ( r, j ) => {

		const ring = tpl.map( ( t ) => ringPoint( t, s, r.k, r.d ) ), P = perimeter( ring, true )[ tpl.length ];
		let step = 0;
		width = Math.max( width, P );
		for ( let i = 0; i < cols; i ++ ) {

			const c = ring[ i % tpl.length ], t = tpl[ i % tpl.length ];
			p.copy( s.p0 ).addScaledVector( A, r.a ).addScaledVector( S, c[ 0 ] ).addScaledVector( D, c[ 1 ] );
			if ( j > 0 ) step += p.distanceTo( prev[ i ] ) / cols;
			prev[ i ] = ( prev[ i ] ?? new THREE.Vector3() ).copy( p );
			n.copy( S ).multiplyScalar( t.nx * r.cn ).addScaledVector( D, t.nz * r.cn ).addScaledVector( A, r.sn ).normalize();
			pos.push( p.x, p.y, p.z ); nor.push( n.x, n.y, n.z );

		}

		v += step;
		if ( j === sideRows[ 0 ] ) v0 = v;
		const sector = cone && j >= sideRows[ 0 ] && j <= sideRows[ 1 ];
		for ( let i = 0; i < cols; i ++ ) {

			const th = ( frac[ i ] / per - 0.5 ) * span, R = rho( r.a ), R0 = rho( 0 );
			if ( sector ) uv.push( R * Math.sin( th ), v0 + Math.sign( s.k0 - s.k1 ) * ( R0 - R * Math.cos( th ) ) );
			else uv.push( ( frac[ i ] / per - 0.5 ) * P, v );

		}

	} );
	for ( let j = 0; j < rows.length - 1; j ++ ) for ( let i = 0; i < cols - 1; i ++ ) {

		const a = j * cols + i, c = a + cols;
		if ( j >= sideRows[ 0 ] && j < sideRows[ 1 ] ) sides.push( idx.length / 3, idx.length / 3 + 1 );
		idx.push( a, a + 1, c + 1, a, c + 1, c );

	}

	return { pos, nor, uv, idx, sides, w: width, h: v };

}

/** Shelf packing of islands (w, h in metres, padded). Sets x, y. Returns the atlas size. */
function pack( items ) {

	const target = Math.sqrt( items.reduce( ( s, it ) => s + ( it.w + 2 * PAD ) * ( it.h + 2 * PAD ), 0 ) ) * 1.15;
	let x = 0, y = 0, rowH = 0, W = 0;
	for ( const it of [ ...items ].sort( ( a, b ) => b.h - a.h ) ) {

		if ( x > 0 && x + it.w + 2 * PAD > target ) { y += rowH; x = 0; rowH = 0; }
		it.x = x; it.y = y;
		x += it.w + 2 * PAD; rowH = Math.max( rowH, it.h + 2 * PAD ); W = Math.max( W, x );

	}

	return [ W, y + rowH ];

}

/** Rest surface point of a segment at fraction t of its straight part, on the side facing dir. */
function surfaceAt( s, t, dir ) {

	const { A, L } = s.frame, point = new THREE.Vector3(), normal = new THREE.Vector3();
	const far = s.p0.clone().addScaledVector( A, t * L ).addScaledVector( dir.clone().addScaledVector( A, - dir.dot( A ) ).normalize(), 10 );
	closestOnTube( s, s.frame, far, point, normal );
	return { point, normal };

}

// Mud anchors: [ name, segment, t along it, facing ] for both sides.
const ANCHORS = [
	[ 'knee', 'shin', 0, V( 0, 0, - 1 ) ], [ 'shin', 'shin', 0.55, V( 0, 0, - 1 ) ], [ 'hip', 'thigh', 0.1, 'out' ],
	[ 'thighBack', 'thigh', 0.5, BACK ], [ 'elbow', 'lowerArm', 0, BACK ], [ 'forearm', 'lowerArm', 0.5, 'out' ],
	[ 'shoulder', 'upperArm', 0.05, 'out' ], [ 'hand', 'hand', 0.5, 'in' ], [ 'sole', 'foot', 0.5, V( 0, - 1, 0 ) ],
];
const seg = ( n ) => SEGMENTS.find( ( q ) => q.name === n );

/**
 * @param {{ hideHead?: boolean }} [o]  hideHead leaves out head, goggle and visor (first person body).
 * @returns {{ geometry: THREE.BufferGeometry, atlasMetres: number[], segments: {name:string,bone:string,part:string,sides:number[]}[], anchors: Object<string,{point:THREE.Vector3,normal:THREE.Vector3}> }}
 *   segments[i].sides lists the triangles of the straight part (exact uv scale).
 */
export function buildMannequinGeometry( { hideHead = false } = {} ) {

	const boneIndex = Object.fromEntries( BONES.map( ( b, i ) => [ b[ 0 ], i ] ) );
	const list = SEGMENTS.filter( ( s ) => ! hideHead || s.bone !== 'head' ), tubes = list.map( buildTube );
	const atlasMetres = pack( tubes );
	const pos = [], nor = [], uv = [], idx = [], skinI = [], skinW = [], part = [], segments = [];
	tubes.forEach( ( t, si ) => {

		const s = list[ si ], first = pos.length / 3, tri0 = idx.length / 3;
		pos.push( ...t.pos ); nor.push( ...t.nor );
		for ( let i = 0; i < t.uv.length; i += 2 ) {

			uv.push( ( t.x + PAD + t.w / 2 + t.uv[ i ] ) / atlasMetres[ 0 ], ( t.y + PAD + t.uv[ i + 1 ] ) / atlasMetres[ 1 ] );
			skinI.push( boneIndex[ s.bone ], 0, 0, 0 ); skinW.push( 1, 0, 0, 0 ); part.push( si );

		}

		for ( const i of t.idx ) idx.push( i + first );
		segments.push( { name: s.name, bone: s.bone, part: s.part, sides: t.sides.map( ( i ) => i + tri0 ) } );

	} );
	const g = new THREE.BufferGeometry(), F = THREE.Float32BufferAttribute;
	g.setAttribute( 'position', new F( pos, 3 ) );
	g.setAttribute( 'normal', new F( nor, 3 ) );
	g.setAttribute( 'uv', new F( uv, 2 ) );
	g.setAttribute( 'skinIndex', new THREE.Uint16BufferAttribute( skinI, 4 ) );
	g.setAttribute( 'skinWeight', new F( skinW, 4 ) );
	g.setAttribute( 'part', new F( part, 1 ) );
	g.setIndex( idx );
	g.computeTangents();
	g.computeBoundingBox();
	g.computeBoundingSphere();

	const anchors = { seat: surfaceAt( seg( 'pelvis' ), 0, BACK ), chestFront: surfaceAt( seg( 'chest' ), 0.5, V( 0, 0, - 1 ) ) };
	for ( const [ name, sn, t, dir ] of ANCHORS ) for ( const k of [ 'L', 'R' ] ) {

		const d = dir === 'out' ? V( k === 'L' ? - 1 : 1, 0, 0 ) : dir === 'in' ? ARMS[ k ].palm : dir;
		anchors[ name + k ] = surfaceAt( seg( sn + k ), t, d );

	}

	return { geometry: g, atlasMetres, segments, anchors };

}
