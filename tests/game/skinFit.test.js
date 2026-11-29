import { describe, it, expect } from 'vitest';
import { fitSkin, mirrorHalf, centreJoints, withoutBone, metresPerUV, turn, MESHY_BONES } from '../../src/game/skinFit.js';
import { BONES, EYE } from '../../src/game/mannequinGeometry.js';

const bones = BONES.map( ( [ name, , p ] ) => ( { name, rest: p.toArray() } ) ), rest = Object.fromEntries( bones.map( ( b ) => [ b.name, b.rest ] ) );
// A small source rig in its own frame: +Z forward, left at +X, 1.6 m tall, arms 40 degrees out, off-centre by 3 cm.
const X0 = - 0.03;
const J = ( name, parent, x, y, z = 0 ) => ( { name, parent, pos: [ X0 + x, y, z ] } );
const side = ( k, s ) => [
	J( k + 'Shoulder', 'Spine', s * 0.03, 1.22 ), J( k + 'Arm', k + 'Shoulder', s * 0.15, 1.22 ), J( k + 'ForeArm', k + 'Arm', s * 0.3, 1.04 ), J( k + 'Hand', k + 'ForeArm', s * 0.44, 0.87 ),
	J( k + 'UpLeg', 'Hips', s * 0.09, 0.8 ), J( k + 'Leg', k + 'UpLeg', s * 0.1, 0.45 ), J( k + 'Foot', k + 'Leg', s * 0.11, 0.1 ), J( k + 'ToeBase', k + 'Foot', s * 0.11, 0.03, 0.12 ),
];
const joints = [ J( 'Hips', null, 0, 0.85 ), J( 'Spine02', 'Hips', 0, 0.95 ), J( 'Spine01', 'Spine02', 0, 1.05 ), J( 'Spine', 'Spine01', 0, 1.15 ), J( 'neck', 'Spine', 0, 1.25 ), J( 'Head', 'neck', 0, 1.36 ), J( 'head_end', 'Head', 0, 1.6 ), J( 'headfront', 'Head', 0, 1.36, 0.2 ), ...side( 'Left', 1 ), ...side( 'Right', - 1 ) ];
const at = ( n ) => joints.findIndex( ( j ) => j.name === n );
// One vertex on every joint, fully weighted to it, plus the soles and the top of the head.
function cloud() {

	const positions = [], skinIndex = [], skinWeight = [];
	const put = ( p, j ) => { positions.push( ...p ); skinIndex.push( j, 0, 0, 0 ); skinWeight.push( 1, 0, 0, 0 ); };
	joints.forEach( ( j, i ) => put( j.pos, i ) );
	put( [ X0 + 0.11, 0, 0 ], at( 'LeftFoot' ) ); put( [ X0 - 0.11, 0, 0 ], at( 'RightFoot' ) );
	return { positions: Float32Array.from( positions ), skinIndex, skinWeight };

}

describe( 'turn', () => {

	it( 'takes one unit vector onto another, also when they are opposite', () => {

		const apply = ( m, v ) => [ m[ 0 ] * v[ 0 ] + m[ 1 ] * v[ 1 ] + m[ 2 ] * v[ 2 ], m[ 3 ] * v[ 0 ] + m[ 4 ] * v[ 1 ] + m[ 5 ] * v[ 2 ], m[ 6 ] * v[ 0 ] + m[ 7 ] * v[ 1 ] + m[ 8 ] * v[ 2 ] ];
		for ( const [ a, b ] of [ [ [ 1, 0, 0 ], [ 0, 1, 0 ] ], [ [ 0, 0, 1 ], [ 0, 0, - 1 ] ], [ [ 0.6, 0.8, 0 ], [ 0, 0.6, 0.8 ] ] ] ) apply( turn( a, b ), a ).forEach( ( v, i ) => expect( v ).toBeCloseTo( b[ i ], 9 ) );

	} );

} );

describe( 'fitSkin', () => {

	const f = fitSkin( { ...cloud(), joints, bones, eye: EYE.toArray() } );
	const baked = ( n ) => { const i = at( n ) * 3; return [ f.baked[ i ], f.baked[ i + 1 ], f.baked[ i + 2 ] ]; };

	it( 'puts every limb joint on the bone it stands for', () => {

		for ( const [ joint, bone ] of [ [ 'Hips', 'pelvis' ], [ 'LeftArm', 'upperArmL' ], [ 'LeftForeArm', 'lowerArmL' ], [ 'LeftHand', 'handL' ], [ 'RightHand', 'handR' ], [ 'LeftUpLeg', 'thighL' ], [ 'RightLeg', 'shinR' ] ] ) baked( joint ).forEach( ( v, i ) => expect( v, joint ).toBeCloseTo( rest[ bone ][ i ], 6 ) );
		expect( Math.max( ...Object.values( f.residual ) ) ).toBeLessThan( 1e-9 );

	} );

	it( 'faces -Z with the left side at -X', () => {

		expect( baked( 'LeftHand' )[ 0 ] ).toBeLessThan( 0 );
		expect( baked( 'headfront' )[ 2 ] ).toBeLessThan( baked( 'Head' )[ 2 ] );

	} );

	it( 'stands the soles on the ground and the eyes at the game\'s eye height', () => {

		expect( f.baked[ joints.length * 3 + 1 ] ).toBeCloseTo( 0, 6 );
		expect( f.baked[ ( joints.length + 1 ) * 3 + 1 ] ).toBeCloseTo( 0, 6 );
		// Eyes: 45 % of the way from the head joint to the top of the head.
		const head = baked( 'Head' ), top = baked( 'head_end' );
		expect( head[ 1 ] + 0.45 * ( top[ 1 ] - head[ 1 ] ) ).toBeCloseTo( EYE.y, 6 );
		// The ankles ride above the game's foot bones by their own height over the sole.
		expect( baked( 'LeftFoot' )[ 1 ] ).toBeGreaterThan( rest.footL[ 1 ] );

	} );

	it( 'spreads the spine evenly and reports how much each limb is stretched', () => {

		for ( const n of [ 'Hips', 'Spine02', 'Spine01', 'Spine', 'neck' ] ) expect( f.limbRatio[ n ] ).toBeCloseTo( f.limbRatio.Hips, 6 );
		expect( f.limbRatio.LeftArm ).toBeCloseTo( f.limbRatio.RightArm, 9 );
		expect( f.limbRatio.LeftUpLeg ).toBeGreaterThan( 0.7 );
		expect( f.limbRatio.LeftUpLeg ).toBeLessThan( 1.4 );

	} );

	it( 'gives one bind affine per joint, on its logical bone, and keeps the modelled pose', () => {

		expect( f.fit.length ).toBe( joints.length );
		expect( f.fit.map( ( j ) => j.bone ) ).toEqual( joints.map( ( j ) => MESHY_BONES[ j.name ] ) );
		// The affine of a joint takes its modelled position to where it lands.
		const i = at( 'LeftForeArm' ), m = f.fit[ i ].matrix, p = [ f.positions[ i * 3 ], f.positions[ i * 3 + 1 ], f.positions[ i * 3 + 2 ] ];
		[ 0, 1, 2 ].forEach( ( r ) => expect( m[ r * 4 ] * p[ 0 ] + m[ r * 4 + 1 ] * p[ 1 ] + m[ r * 4 + 2 ] * p[ 2 ] + m[ r * 4 + 3 ] ).toBeCloseTo( rest.lowerArmL[ r ], 6 ) );
		// Modelled pose: the arm is still out at an angle, not along the game's rest arm.
		expect( Math.abs( f.positions[ at( 'LeftHand' ) * 3 ] ) ).toBeGreaterThan( Math.abs( rest.handL[ 0 ] ) );

	} );

} );

describe( 'mirrorHalf', () => {

	// Two triangles on the left, one across the plane, one on the right that is wrong and must go.
	const P = ( x, y, z = 0 ) => [ X0 + x, y, z ];
	const positions = Float32Array.from( [ ...P( 0.1, 1 ), ...P( 0.3, 1 ), ...P( 0.2, 1.2 ), ...P( - 0.1, 1 ), ...P( 0.1, 1.4 ), ...P( - 0.1, 1.4 ), ...P( - 0.4, 1 ), ...P( - 0.2, 1 ), ...P( - 0.3, 1.9 ) ] );
	const normals = Float32Array.from( new Array( 9 ).fill( [ 0.6, 0, 0.8 ] ).flat() );
	const uvs = Float32Array.from( [ 0.1, 0.1, 0.3, 0.1, 0.2, 0.3, 0, 0.1, 0.1, 0.5, 0, 0.5, 0.6, 0.1, 0.8, 0.1, 0.7, 0.9 ] );
	const L = at( 'LeftArm' ), R = at( 'RightArm' ), H = at( 'Hips' );
	const skinIndex = [ L, 0, 0, 0, L, 0, 0, 0, L, 0, 0, 0, H, 0, 0, 0, L, H, 0, 0, H, 0, 0, 0, R, 0, 0, 0, R, 0, 0, 0, R, 0, 0, 0 ];
	const skinWeight = [ 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0.5, 0.5, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0 ];
	const bad = joints.map( ( j ) => ( j.name === 'RightHand' ? { ...j, pos: [ X0 - 0.1, 1.3, 0.4 ] } : j ) );
	const m = mirrorHalf( { positions, normals, uvs, index: [ 0, 1, 2, 0, 4, 3, 6, 7, 8 ], skinIndex, skinWeight, joints: bad, keep: 'Left' } );
	const n = m.positions.length / 3;

	it( 'drops the other side and cuts the triangle that crosses the plane', () => {

		for ( let i = 0; i < n; i += 2 ) expect( m.positions[ i * 3 ] ).toBeGreaterThanOrEqual( X0 - 1e-9 );
		// The left triangle whole, the crossing one cut into a quad of two triangles: 3 kept, each with its copy.
		expect( m.index.length / 3 ).toBe( 6 );
		// The cut put two new points exactly on the plane.
		expect( [ ...m.positions ].filter( ( v, i ) => i % 3 === 0 && Math.abs( v - X0 ) < 1e-6 ).length ).toBe( 4 );

	} );

	it( 'copies every point across the plane, with its normal turned and its weights on the other side\'s joints', () => {

		for ( let i = 0; i < n; i += 2 ) {

			expect( m.positions[ ( i + 1 ) * 3 ] ).toBeCloseTo( 2 * X0 - m.positions[ i * 3 ], 6 );
			expect( m.positions[ ( i + 1 ) * 3 + 1 ] ).toBe( m.positions[ i * 3 + 1 ] );
			expect( m.normals[ ( i + 1 ) * 3 ] ).toBeCloseTo( - m.normals[ i * 3 ], 6 );

		}

		expect( m.skinIndex[ 0 ] ).toBe( L );
		expect( m.skinIndex[ 4 ] ).toBe( R );
		// A centre joint stays itself.
		const v = [ ...m.skinIndex ].findIndex( ( j, i ) => i % 8 === 0 && j === H );
		expect( m.skinIndex[ v + 4 ] ).toBe( H );

	} );

	it( 'gives the two copies of a point on the plane the same weights, so the halves cannot part', () => {

		let seam = 0;
		for ( let i = 0; i < n; i += 2 ) {

			if ( Math.abs( m.positions[ i * 3 ] - X0 ) > 1e-6 ) continue;
			seam ++;
			const own = {}, copy = {};
			for ( let k = 0; k < 4; k ++ ) { if ( m.skinWeight[ i * 4 + k ] > 0 ) own[ m.skinIndex[ i * 4 + k ] ] = m.skinWeight[ i * 4 + k ]; if ( m.skinWeight[ ( i + 1 ) * 4 + k ] > 0 ) copy[ m.skinIndex[ ( i + 1 ) * 4 + k ] ] = m.skinWeight[ ( i + 1 ) * 4 + k ]; }
			expect( copy ).toEqual( own );
			expect( Object.values( own ).reduce( ( a, b ) => a + b, 0 ) ).toBeCloseTo( 1, 6 );
			// The two points are the same point, and their normals agree.
			expect( m.positions[ ( i + 1 ) * 3 ] ).toBeCloseTo( m.positions[ i * 3 ], 6 );
			expect( m.normals[ i * 3 ] ).toBe( 0 );

		}

		expect( seam ).toBe( 2 );
		// One of them was cut from an edge weighted to the left arm: it now leans on both arms alike.
		const k = [ ...Array( n / 2 ).keys() ].map( ( t ) => t * 2 ).find( ( i ) => Math.abs( m.positions[ i * 3 ] - X0 ) < 1e-6 && [ 0, 1, 2, 3 ].some( ( c ) => m.skinIndex[ i * 4 + c ] === L && m.skinWeight[ i * 4 + c ] > 0 ) );
		const w = ( j ) => [ 0, 1, 2, 3 ].reduce( ( t, c ) => t + ( m.skinIndex[ k * 4 + c ] === j ? m.skinWeight[ k * 4 + c ] : 0 ), 0 );
		expect( w( L ) ).toBeCloseTo( w( R ), 9 );
		expect( w( L ) ).toBeGreaterThan( 0 );

	} );

	it( 'shares the colour texture and gives each half its own paint texels', () => {

		for ( let i = 0; i < n; i += 2 ) {

			expect( m.uvs[ ( i + 1 ) * 2 ] ).toBe( m.uvs[ i * 2 ] );
			expect( m.paintUvs[ i * 2 ] ).toBeLessThanOrEqual( 0.5 );
			expect( m.paintUvs[ ( i + 1 ) * 2 ] ).toBeCloseTo( m.paintUvs[ i * 2 ] + 0.5, 6 );

		}

	} );

	it( 'winds the copy the other way round, so both halves face out', () => {

		const nz = ( t ) => { const [ a, b, c ] = [ 0, 1, 2 ].map( ( k ) => m.index[ t * 3 + k ] * 3 ); return ( m.positions[ b ] - m.positions[ a ] ) * ( m.positions[ c + 1 ] - m.positions[ a + 1 ] ) - ( m.positions[ c ] - m.positions[ a ] ) * ( m.positions[ b + 1 ] - m.positions[ a + 1 ] ); };
		expect( Math.sign( nz( 0 ) ) ).toBe( Math.sign( nz( 1 ) ) );

	} );

	it( 'rebuilds the joints of the lost side from the kept one, and centres the spine', () => {

		const j = Object.fromEntries( m.joints.map( ( k ) => [ k.name, k.pos ] ) );
		expect( j.RightHand[ 0 ] ).toBeCloseTo( 2 * X0 - j.LeftHand[ 0 ], 9 );
		expect( j.RightHand[ 1 ] ).toBe( j.LeftHand[ 1 ] );
		expect( j.RightHand[ 2 ] ).toBe( j.LeftHand[ 2 ] );
		expect( j.Spine[ 0 ] ).toBe( X0 );

	} );

} );

describe( 'helpers', () => {

	it( 'withoutBone drops the triangles that belong to the head', () => {

		const skinIndex = [ 5, 0, 0, 0, 5, 0, 0, 0, 5, 0, 0, 0, 2, 0, 0, 0, 5, 2, 0, 0 ], skinWeight = [ 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0.4, 0.6, 0, 0 ];
		expect( [ ...withoutBone( [ 0, 1, 2, 0, 1, 3, 0, 1, 4 ], skinIndex, skinWeight, [ 5, 6 ] ) ] ).toEqual( [ 0, 1, 3, 0, 1, 4 ] );

	} );

	it( 'metresPerUV is the scale between the surface and its atlas', () => {

		// A 2 m square mapped on a quarter of the atlas (0.5 x 0.5): 4 metres per unit.
		expect( metresPerUV( [ 0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 2, 0 ], [ 0, 0, 0.5, 0, 0.5, 0.5, 0, 0.5 ], [ 0, 1, 2, 0, 2, 3 ] ) ).toBeCloseTo( 4, 9 );

	} );

} );

describe( 'centreJoints', () => {

	// A trunk 24 cm deep whose middle is at z = -0.25, with a rig that ran its spine along the front, at z = -0.13.
	// A leg 14 cm deep around z = -0.25 with its joints 7 cm ahead. An arm whose joint is already right.
	const rig = [ J( 'Hips', null, 0, 0.9, - 0.17 ), J( 'Spine02', 'Hips', 0, 1.0, - 0.16 ), J( 'Spine01', 'Spine02', 0, 1.1, - 0.15 ), J( 'Spine', 'Spine01', 0, 1.2, - 0.13 ), J( 'neck', 'Spine', 0, 1.3, - 0.16 ), J( 'Head', 'neck', 0, 1.4, - 0.15 ), J( 'head_end', 'Head', 0, 1.6, - 0.11 ), J( 'LeftShoulder', 'Spine', 0.03, 1.22, - 0.14 ), J( 'LeftArm', 'LeftShoulder', 0.15, 1.22, - 0.28 ), J( 'LeftUpLeg', 'Hips', 0.09, 0.8, - 0.18 ), J( 'LeftLeg', 'LeftUpLeg', 0.1, 0.45, - 0.22 ), J( 'LeftFoot', 'LeftLeg', 0.11, 0.1, - 0.27 ), J( 'LeftToeBase', 'LeftFoot', 0.11, 0.03, - 0.2 ) ];
	const k = ( n ) => rig.findIndex( ( j ) => j.name === n ), positions = [], skinIndex = [], skinWeight = [];
	const ring = ( joint, y, zMid, half ) => { for ( let i = 0; i < 16; i ++ ) { const a = i / 16 * Math.PI * 2; positions.push( X0 + 0.1 * Math.cos( a ), y, zMid + half * Math.sin( a ) ); skinIndex.push( k( joint ), 0, 0, 0 ); skinWeight.push( 1, 0, 0, 0 ); } };
	for ( const [ n, y ] of [ [ 'Hips', 0.9 ], [ 'Spine02', 1.0 ], [ 'Spine01', 1.1 ], [ 'Spine', 1.2 ], [ 'neck', 1.3 ] ] ) ring( n, y, - 0.25, 0.12 );
	ring( 'Head', 1.5, - 0.22, 0.1 );
	ring( 'LeftUpLeg', 0.78, - 0.25, 0.07 ); ring( 'LeftLeg', 0.45, - 0.26, 0.06 ); ring( 'LeftLeg', 0.16, - 0.3, 0.05 );
	const out = centreJoints( { positions: Float32Array.from( positions ), skinIndex, skinWeight }, rig ), z = ( n ) => out[ k( n ) ].pos[ 2 ];

	it( 'moves the spine and the hips to the middle of the trunk, front to back', () => {

		for ( const n of [ 'Hips', 'Spine02', 'Spine01', 'Spine', 'neck' ] ) expect( z( n ), n ).toBeCloseTo( - 0.25, 6 );

	} );

	it( 'moves the head and the leg joints to the middle of their own limb', () => {

		expect( z( 'Head' ) ).toBeCloseTo( - 0.22, 6 );
		expect( z( 'LeftUpLeg' ) ).toBeCloseTo( - 0.25, 6 );
		expect( z( 'LeftLeg' ) ).toBeCloseTo( - 0.26, 6 );
		// The ankle is read on the shin just above it, not on the foot.
		expect( z( 'LeftFoot' ) ).toBeCloseTo( - 0.3, 6 );

	} );

	it( 'carries the joints that hang on another one by the same amount', () => {

		expect( z( 'head_end' ) - z( 'Head' ) ).toBeCloseTo( - 0.11 + 0.15, 6 );
		expect( z( 'LeftToeBase' ) - z( 'LeftFoot' ) ).toBeCloseTo( - 0.2 + 0.27, 6 );
		expect( z( 'LeftShoulder' ) ).toBeCloseTo( - 0.14 + ( - 0.25 + 0.13 ), 6 );

	} );

	it( 'leaves the arms, the heights and the sides alone, and does not change its input', () => {

		expect( z( 'LeftArm' ) ).toBe( - 0.28 );
		out.forEach( ( j, i ) => { expect( j.pos[ 0 ] ).toBe( rig[ i ].pos[ 0 ] ); expect( j.pos[ 1 ] ).toBe( rig[ i ].pos[ 1 ] ); } );
		expect( rig[ k( 'Spine' ) ].pos[ 2 ] ).toBe( - 0.13 );

	} );

} );
