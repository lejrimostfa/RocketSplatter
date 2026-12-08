// Mannequin: geometry atlas and skinning, IK helpers, the pose solver and
// the mapping of posed hits back to the rest surface. Node only, no renderer.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { buildMannequinGeometry, BONES, LEN, ARMS } from '../../src/game/mannequinGeometry.js';
import { solveTwoBone, floorMid, aimQuaternion } from '../../src/game/mannequinIK.js';
import { createMannequin } from '../../src/game/mannequin.js';
import { createMarkerModel, BOT_SIGHT } from '../../src/game/markerModel.js';
import { setup, input, run } from '../sim/movementWorld.js';

const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const DEG = Math.PI / 180;
const ANCHOR_NAMES = [ 'kneeL', 'kneeR', 'shinL', 'shinR', 'hipL', 'hipR', 'thighBackL', 'thighBackR', 'seat', 'elbowL', 'elbowR',
	'forearmL', 'forearmR', 'chestFront', 'shoulderL', 'shoulderR', 'handL', 'handR', 'soleL', 'soleR' ];

function state( o = {} ) {

	return {
		pos: { x: 2, y: 0.3, z: - 4 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0.4, pitch: 0, posture: 'stand', mode: 'ground', lean: 0,
		eyeHeight: 1.68, speed: 0, exertion: 0, stride: 0, stepImpulse: 0, accel: { x: 0, y: 0, z: 0 },
		slide: { active: false, kind: null, dir: { x: 0, z: - 1 }, distance: 0 },
		vault: { active: false, t: 0, colliderId: null, from: null, to: null, top: 0, handPoint: null },
		contact: { colliderId: null, point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 0 }, pressure: 0 }, ...o,
	};

}

/** A state moving forward (along its yaw) at `speed`. */
const moving = ( speed, stride, o = {} ) => {

	const s = state( o );
	return { ...s, speed, stride, vel: { x: - Math.sin( s.yaw ) * speed, y: 0, z: - Math.cos( s.yaw ) * speed } };

};

const POSES = {
	stand: state(), walk: moving( 2.4, 1 ), sprint: moving( 6.6, 4 ), lean: state( { lean: - 1 } ),
	crouch: state( { posture: 'crouch', eyeHeight: 1.05 } ), prone: state( { posture: 'prone', eyeHeight: 0.32 } ),
	slide: moving( 5, 0, { posture: 'crouch', mode: 'slide', eyeHeight: 0.55, slide: { active: true, kind: 'tactical', dir: { x: - 0.39, z: - 0.92 }, distance: 1 } } ),
	knee: moving( 3.5, 0, { posture: 'crouch', mode: 'kneeSlide', eyeHeight: 0.95, slide: { active: true, kind: 'knee', dir: { x: - 0.39, z: - 0.92 }, distance: 1 } } ),
};

const world = ( m, n ) => m.bones[ n ].getWorldPosition( V() );
const finite = ( v ) => Number.isFinite( v.x ) && Number.isFinite( v.y ) && Number.isFinite( v.z );

describe( 'mannequin geometry', () => {

	const { geometry: g, atlasMetres, segments, anchors } = buildMannequinGeometry();
	const pos = g.attributes.position, uv = g.attributes.uv, part = g.attributes.part, idx = g.index.array;

	it( 'is indexed and has every attribute, all finite', () => {

		expect( g.index ).toBeTruthy();
		for ( const k of [ 'position', 'normal', 'uv', 'tangent', 'skinIndex', 'skinWeight', 'part' ] ) {

			expect( g.attributes[ k ], k ).toBeTruthy();
			expect( g.attributes[ k ].array.every( Number.isFinite ), k ).toBe( true );

		}

		expect( g.attributes.tangent.itemSize ).toBe( 4 );
		expect( g.boundingBox.max.y ).toBeGreaterThan( 1.75 );
		expect( g.boundingBox.min.y ).toBeCloseTo( 0, 3 );

	} );

	it( 'binds every vertex to exactly one bone at weight 1', () => {

		const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
		for ( let i = 0; i < si.count; i ++ ) {

			expect( sw.getX( i ) ).toBe( 1 );
			expect( sw.getY( i ) + sw.getZ( i ) + sw.getW( i ) ).toBe( 0 );
			expect( si.getX( i ) ).toBeLessThan( BONES.length );

		}

	} );

	it( 'gives each segment its own uv rectangle inside 0..1', () => {

		const rect = segments.map( () => [ 1e9, 1e9, - 1e9, - 1e9 ] );
		for ( let i = 0; i < uv.count; i ++ ) {

			const r = rect[ part.getX( i ) ], u = uv.getX( i ), v = uv.getY( i );
			expect( u ).toBeGreaterThanOrEqual( 0 ); expect( u ).toBeLessThanOrEqual( 1 );
			expect( v ).toBeGreaterThanOrEqual( 0 ); expect( v ).toBeLessThanOrEqual( 1 );
			r[ 0 ] = Math.min( r[ 0 ], u ); r[ 1 ] = Math.min( r[ 1 ], v ); r[ 2 ] = Math.max( r[ 2 ], u ); r[ 3 ] = Math.max( r[ 3 ], v );

		}

		for ( let a = 0; a < rect.length; a ++ ) for ( let b = a + 1; b < rect.length; b ++ ) {

			const A = rect[ a ], B = rect[ b ];
			const overlap = A[ 0 ] < B[ 2 ] && B[ 0 ] < A[ 2 ] && A[ 1 ] < B[ 3 ] && B[ 1 ] < A[ 3 ];
			expect( overlap, `${ segments[ a ].name } / ${ segments[ b ].name }` ).toBe( false );

		}

	} );

	it( 'keeps one metres per uv scale on the tube sides, within 3 %', () => {

		const p = [ V(), V(), V() ], q = [ V(), V(), V() ];
		let n = 0;
		for ( const s of segments ) for ( const t of s.sides ) {

			for ( let k = 0; k < 3; k ++ ) {

				const i = idx[ t * 3 + k ];
				p[ k ].fromBufferAttribute( pos, i );
				q[ k ].set( uv.getX( i ) * atlasMetres[ 0 ], uv.getY( i ) * atlasMetres[ 1 ], 0 );

			}

			for ( let k = 0; k < 3; k ++ ) {

				const l3 = p[ k ].distanceTo( p[ ( k + 1 ) % 3 ] ), l2 = q[ k ].distanceTo( q[ ( k + 1 ) % 3 ] );
				if ( l3 < 0.005 ) continue;
				expect( Math.abs( l2 / l3 - 1 ), s.name ).toBeLessThan( 0.03 );
				n ++;

			}

		}

		expect( n ).toBeGreaterThan( 2000 );

	} );

	it( 'puts the anchors on the rest surface within 1 cm', () => {

		expect( Object.keys( anchors ).sort() ).toEqual( [ ...ANCHOR_NAMES ].sort() );
		const tri = new THREE.Triangle(), c = V();
		for ( const name of ANCHOR_NAMES ) {

			const a = anchors[ name ];
			let best = Infinity;
			for ( let t = 0; t < idx.length; t += 3 ) {

				tri.a.fromBufferAttribute( pos, idx[ t ] ); tri.b.fromBufferAttribute( pos, idx[ t + 1 ] ); tri.c.fromBufferAttribute( pos, idx[ t + 2 ] );
				best = Math.min( best, tri.closestPointToPoint( a.point, c ).distanceTo( a.point ) );

			}

			expect( best, name ).toBeLessThan( 0.01 );
			expect( a.normal.length() ).toBeCloseTo( 1, 5 );

		}

	} );

	it( 'leaves the head, goggle and visor out when hideHead is set', () => {

		const h = buildMannequinGeometry( { hideHead: true } );
		const names = h.segments.map( ( s ) => s.name );
		for ( const n of [ 'head', 'goggle', 'visor' ] ) expect( names ).not.toContain( n );
		expect( segments.find( ( s ) => s.name === 'goggle' ).part ).toBe( 'mask' );
		expect( h.geometry.attributes.position.count ).toBeLessThan( pos.count );

	} );

} );

describe( 'two bone IK', () => {

	const mid = V(), end = V();
	const rnd = ( ( s ) => () => ( s = ( s * 16807 ) % 2147483647 ) / 2147483647 )( 7 );
	const rv = ( k = 1 ) => V( rnd() - 0.5, rnd() - 0.5, rnd() - 0.5 ).multiplyScalar( 2 * k );

	it( 'reaches a target in range, keeps the lengths and bends toward the pole', () => {

		for ( let i = 0; i < 200; i ++ ) {

			const root = rv(), dir = rv().normalize(), l1 = 0.2 + rnd() * 0.3, l2 = 0.2 + rnd() * 0.3;
			const target = root.clone().addScaledVector( dir, Math.abs( l1 - l2 ) + 0.01 + rnd() * ( l1 + l2 - Math.abs( l1 - l2 ) - 0.02 ) );
			const pole = rv();
			expect( solveTwoBone( root, target, l1, l2, pole, mid, end ) ).toBe( true );
			expect( end.distanceTo( target ) ).toBeLessThan( 1e-6 );
			expect( mid.distanceTo( root ) ).toBeCloseTo( l1, 6 );
			expect( end.distanceTo( mid ) ).toBeCloseTo( l2, 6 );
			const axis = target.clone().sub( root ).normalize(), bend = mid.clone().sub( root ).addScaledVector( axis, - mid.clone().sub( root ).dot( axis ) );
			const side = pole.clone().addScaledVector( axis, - pole.dot( axis ) );
			if ( side.length() > 0.05 ) expect( bend.dot( side ) ).toBeGreaterThan( 0 );

		}

	} );

	it( 'is stable at and past full extension and on degenerate input', () => {

		const root = V( 0, 1, 0 );
		expect( solveTwoBone( root, V( 0, 0, 0 ), 0.46, 0.47, V( 0, 0, - 1 ), mid, end ) ).toBe( false );
		expect( finite( mid ) && finite( end ) ).toBe( true );
		expect( mid.distanceTo( root ) ).toBeCloseTo( 0.46, 6 );
		expect( end.distanceTo( mid ) ).toBeCloseTo( 0.47, 6 );
		expect( Math.hypot( mid.x, mid.z ) ).toBeLessThan( 0.01 );
		for ( const [ target, pole ] of [ [ root.clone(), V( 0, 0, - 1 ) ], [ V( 0, 0.2, 0 ), V( 0, - 1, 0 ) ], [ V( 0, 0.5, 0 ), V() ] ] ) {

			solveTwoBone( root, target, 0.46, 0.47, pole, mid, end );
			expect( finite( mid ) && finite( end ) ).toBe( true );
			expect( mid.distanceTo( root ) ).toBeCloseTo( 0.46, 5 );
			expect( end.distanceTo( mid ) ).toBeCloseTo( 0.47, 5 );

		}

	} );

	it( 'lifts a joint above the floor without changing the lengths', () => {

		const root = V( 0, 0.2, 0 ), target = V( 0, 0.15, - 0.4 );
		solveTwoBone( root, target, 0.3, 0.27, V( 0, - 1, 0 ), mid, end );
		expect( mid.y ).toBeLessThan( 0.05 );
		expect( floorMid( root, end, mid, 0.05 ) ).toBe( true );
		expect( mid.y ).toBeCloseTo( 0.05, 6 );
		expect( mid.distanceTo( root ) ).toBeCloseTo( 0.3, 6 );
		expect( end.distanceTo( mid ) ).toBeCloseTo( 0.27, 6 );

	} );

	it( 'aims a bone frame onto a direction', () => {

		const q = aimQuaternion( V( 0, - 1, 0 ), V( 0, 0, - 1 ), V( 1, 1, 0 ), V( 0, 0, 1 ) );
		expect( V( 0, - 1, 0 ).applyQuaternion( q ).distanceTo( V( 1, 1, 0 ).normalize() ) ).toBeLessThan( 1e-6 );
		expect( V( 0, 0, - 1 ).applyQuaternion( q ).distanceTo( V( 0, 0, 1 ) ) ).toBeLessThan( 1e-6 );

	} );

} );

describe( 'mannequin pose', () => {

	const m = createMannequin( { markerModel: createMarkerModel() } );
	const e = V(), mp = V(), md = V();

	it( 'exposes the skeleton, bound in the rest pose', () => {

		expect( m.mesh.isSkinnedMesh ).toBe( true );
		expect( m.skeleton.bones.length ).toBe( BONES.length );
		expect( m.mesh.castShadow && m.mesh.receiveShadow && ! m.mesh.frustumCulled ).toBe( true );
		expect( m.marker.parent ).toBe( m.bones.handR );
		const r = createMannequin();
		r.skeleton.bones.forEach( ( b, i ) => expect( b.matrixWorld.clone().multiply( r.skeleton.boneInverses[ i ] ).equals( new THREE.Matrix4() ) ).toBe( true ) );

	} );

	it( 'maps rest pose hits back to the same rest point within 1 cm', () => {

		const r = createMannequin();
		r.root.position.set( 3, 0.5, - 2 ); r.root.rotation.y = 1.1; r.root.updateMatrixWorld( true );
		const toWorld = ( p ) => p.clone().applyMatrix4( r.root.matrixWorld ), toRest = ( p ) => p.clone().applyMatrix4( r.root.matrixWorld.clone().invert() );
		const parts = { kneeL: 'legL', shinR: 'legR', hipL: 'legL', seat: 'torso', chestFront: 'torso', elbowR: 'armR', forearmL: 'armL', handR: 'armR', soleL: 'legL' };
		for ( const [ name, p ] of Object.entries( parts ) ) {

			const a = r.anchors[ name ], got = r.restFromWorld( p, toWorld( a.point ), V( 0, - 1, 0 ) );
			expect( got.point.distanceTo( a.point ), name ).toBeLessThan( 0.01 );
			expect( got.normal.dot( a.normal ), name ).toBeGreaterThan( 0.9 );

		}

		for ( const c of r.hitCapsules() ) {

			if ( ! /^(arm|leg)/.test( c.part ) ) continue;
			const ab = V().subVectors( c.b, c.a ), side = V( 0, 1, 0 ).cross( ab ).normalize();
			if ( side.lengthSq() < 0.5 ) side.set( 1, 0, 0 ).cross( ab ).normalize();
			const w = c.a.clone().lerp( c.b, 0.4 ).addScaledVector( side, c.r );
			expect( r.restFromWorld( c.part, w, ab ).point.distanceTo( toRest( w ) ), c.part ).toBeLessThan( 0.01 );

		}

		expect( r.restFromWorld( 'marker', V(), V( 1, 0, 0 ) ) ).toBe( null );

	} );

	it( 'maps a point on the posed shin back to the same height on the rest shin', () => {

		const restShin = createMannequin().hitCapsules().filter( ( c ) => c.part === 'legL' )[ 1 ];
		const ra = restShin.a.clone(), rb = restShin.b.clone(), len = ra.distanceTo( rb );
		for ( const name of [ 'crouch', 'slide', 'knee' ] ) {

			m.pose( POSES[ name ], 1, { aimYaw: 0.4 } );
			const caps = m.hitCapsules().filter( ( c ) => c.part === 'legL' ), shin = caps[ 1 ];
			const ab = V().subVectors( shin.b, shin.a ), front = V( 0, 0, - 1 ).transformDirection( m.bones.shinL.matrixWorld );
			front.addScaledVector( ab.clone().normalize(), - front.dot( ab.clone().normalize() ) ).normalize();
			const w = shin.a.clone().lerp( shin.b, 0.4 ).addScaledVector( front, shin.r );
			const rest = m.restFromWorld( 'legL', w, ab ).point;
			const along = rest.clone().sub( ra ).dot( rb.clone().sub( ra ).normalize() );
			expect( Math.abs( along - 0.4 * len ), name ).toBeLessThan( 0.015 );

		}

	} );

	it( 'puts the eye at state.eyeHeight above the feet, within 3 cm', () => {

		for ( const name of [ 'stand', 'walk', 'sprint', 'lean', 'crouch', 'prone', 'slide', 'knee' ] ) {

			const s = POSES[ name ];
			for ( const pitch of [ - 0.5, 0, 0.6 ] ) {

				m.pose( s, 1, { aimYaw: s.yaw, aimPitch: pitch } );
				expect( Math.abs( m.eyeWorld( e ).y - s.pos.y - s.eyeHeight ), `${ name } ${ pitch }` ).toBeLessThan( 0.03 );

			}

		}

	} );

	it( 'floats weightless: the eye on the mover, the feet off the floor and ahead, a curl draws the knees up', () => {

		const m = createMannequin( { hideHead: true } ), e = V(); // its own body: the shared one keeps its planted feet
		const f = state( { mode: 'float' } ), c = state( { mode: 'float', posture: 'crouch', eyeHeight: 1.08 } ), fwd = V( - Math.sin( f.yaw ), 0, - Math.cos( f.yaw ) );
		for ( let i = 0; i < 90; i ++ ) m.pose( f, 1 / 60, { aimYaw: f.yaw } );
		expect( Math.abs( m.eyeWorld( e ).y - f.pos.y - f.eyeHeight ) ).toBeLessThan( 0.03 );
		const feet = Math.min( world( m, 'footL' ).y, world( m, 'footR' ).y ) - f.pos.y;
		expect( feet ).toBeGreaterThan( 0.05 );
		expect( world( m, 'footL' ).sub( world( m, 'thighL' ) ).dot( fwd ) ).toBeGreaterThan( 0.03 );
		for ( const k of [ 'L', 'R' ] ) expect( world( m, 'thigh' + k ).distanceTo( world( m, 'shin' + k ) ) ).toBeCloseTo( LEN.thigh, 3 );
		for ( let i = 0; i < 90; i ++ ) m.pose( c, 1 / 60, { aimYaw: c.yaw } );
		expect( world( m, 'footL' ).y - world( m, 'thighL' ).y ).toBeGreaterThan( - 0.45 );
		expect( Math.abs( m.eyeWorld( e ).y - c.pos.y - c.eyeHeight ) ).toBeLessThan( 0.03 );

	} );

	it( 'crouches balanced: the eye between the feet, the knees ahead of it, to 72 degrees down', () => {

		const s = POSES.crouch, fwd = V( - Math.sin( s.yaw ), 0, - Math.cos( s.yaw ) );
		for ( const pitch of [ 0, - 0.95, - 1.25 ] ) {

			for ( let i = 0; i < 30; i ++ ) m.pose( s, 1 / 60, { aimYaw: s.yaw, aimPitch: pitch } );
			const eye = m.eyeWorld( V() ), ahead = ( n ) => world( m, n ).sub( eye ).dot( fwd );
			const feet = [ ahead( 'footL' ), ahead( 'footR' ) ];
			expect( Math.max( ...feet ), `pitch ${ pitch }` ).toBeGreaterThan( - 0.12 );
			expect( Math.min( ...feet ), `pitch ${ pitch }` ).toBeLessThan( 0 );
			expect( Math.max( ahead( 'shinL' ), ahead( 'shinR' ) ), `pitch ${ pitch }` ).toBeGreaterThan( 0 );

		}

	} );

	it( 'never stretches a leg or an arm', () => {

		const check = ( tag ) => {

			for ( const k of [ 'L', 'R' ] ) {

				expect( world( m, 'thigh' + k ).distanceTo( world( m, 'shin' + k ) ), tag ).toBeCloseTo( LEN.thigh, 3 );
				expect( world( m, 'shin' + k ).distanceTo( world( m, 'foot' + k ) ), tag ).toBeCloseTo( LEN.shin, 3 );
				expect( world( m, 'upperArm' + k ).distanceTo( world( m, 'lowerArm' + k ) ), tag ).toBeCloseTo( LEN.upperArm, 3 );
				expect( world( m, 'lowerArm' + k ).distanceTo( world( m, 'hand' + k ) ), tag ).toBeCloseTo( LEN.lowerArm, 3 );

			}

		};

		for ( const posture of [ 'stand', 'crouch', 'prone' ] ) for ( const speed of [ 0, 0.8, 1.7, 2.4, 3.8, 5.2, 6.6 ] ) for ( let ph = 0; ph < 2 * Math.PI; ph += 0.4 ) {

			m.pose( moving( speed, ph, { posture, eyeHeight: { stand: 1.68, crouch: 1.05, prone: 0.32 }[ posture ] } ), 1 / 60, { aimYaw: 0.4 } );
			check( `${ posture } ${ speed } ${ ph }` );

		}

		for ( const name of [ 'slide', 'knee', 'lean' ] ) {

			m.pose( POSES[ name ], 1, { aimYaw: 0.4 } );
			check( name );

		}

	} );

	it( 'returns finite hit capsules for every state, vault included, reusing the objects', () => {

		const first = m.hitCapsules(), from = { x: 2, y: 0.3, z: - 3 }, to = { x: 2, y: 0.3, z: - 5 };
		const cases = [ ...Object.values( POSES ).map( ( s ) => [ s, {} ] ), [ state(), { alive: false } ], [ state( { mode: 'air' } ), {} ],
			[ state( { contact: { colliderId: 'c', point: { x: 2.5, y: 1.5, z: - 4.2 }, normal: { x: - 1, y: 0, z: 0 }, pressure: 1 } } ), {} ],
			[ state(), { marker: { pull: 0.2, lower: 0.5, swayX: 0.05, swayY: - 0.05, recoil: 0.03 } } ] ];
		for ( let t = 0; t <= 1.0001; t += 0.05 ) {

			const pos = { x: 2, y: 0.3 + Math.sin( Math.PI * t ) * 1.1, z: - 3 - 2 * t };
			cases.push( [ state( { mode: 'vault', pos, vault: { active: true, t, colliderId: 'v', from, to, top: 1.2, handPoint: { x: 2, y: 1.2, z: - 3.6 } } } ), {} ] );
			cases.push( [ state( { mode: 'vault', pos, vault: { active: true, t, colliderId: 'v', from: null, to: null, top: 0, handPoint: null } } ), {} ] );

		}

		for ( const [ s, o ] of cases ) {

			m.pose( s, 1 / 60, { aimYaw: s.yaw, aimPitch: 0.2, ...o } );
			const caps = m.hitCapsules();
			expect( caps ).toBe( first );
			expect( caps.length ).toBe( 14 );
			for ( const c of caps ) expect( finite( c.a ) && finite( c.b ) && c.r > 0, `${ s.mode } ${ c.part }` ).toBe( true );
			expect( finite( m.eyeWorld( e ) ) && finite( m.muzzleWorld( mp, md ) ) ).toBe( true );

		}

		expect( new Set( first.map( ( c ) => c.part ) ) ).toEqual( new Set( [ 'head', 'mask', 'torso', 'pack', 'armL', 'armR', 'legL', 'legR', 'marker' ] ) );

	} );

	it( 'keeps both hands on their grips in every hold, sighting or not, 40 degrees up or down', () => {

		const zero = { pull: 0, lower: 0, swayX: 0, swayY: 0, recoil: 0 };
		// The player's sight, and a bot's (canted less, head on the stock).
		const holds = { ready: { sight: 0 }, sight: { sight: 1 }, botSight: { sight: 1, ...BOT_SIGHT } };
		for ( const name of [ 'stand', 'walk', 'crouch', 'prone', 'lean' ] ) for ( const pitch of [ - 0.7, 0, 0.7 ] ) for ( const h in holds ) {

			const s = POSES[ name ];
			for ( let i = 0; i < 3; i ++ ) m.pose( s, 1, { aimYaw: s.yaw, aimPitch: pitch, marker: { ...zero, ...holds[ h ] } } );
			const miss = m.debug().armReachError;
			expect( Math.max( miss.L, miss.R ), `${ name } pitch ${ pitch } ${ h }` ).toBeLessThan( 0.002 );

		}

	} );

	it( 'lays a bot\'s head on the stock when it sights, and leaves the player\'s head upright', () => {

		const zero = { pull: 0, lower: 0, swayX: 0, swayY: 0, recoil: 0 }, q = new THREE.Quaternion(), up = V( 0, 1, 0 );
		const s = POSES.stand, roll = ( marker ) => {

			for ( let i = 0; i < 3; i ++ ) m.pose( s, 1, { aimYaw: s.yaw, aimPitch: 0, marker: { ...zero, ...marker } } );
			const headUp = up.clone().applyQuaternion( m.bones.head.getWorldQuaternion( q ) );
			const right = V( Math.cos( s.yaw ), 0, - Math.sin( s.yaw ) );
			return Math.asin( headUp.dot( right ) ); // + : the top of the head toward the right (stock) side
		};

		const player = roll( { sight: 1 } ), bot = roll( { sight: 1, ...BOT_SIGHT } ), ready = roll( { sight: 0, ...BOT_SIGHT } );
		expect( bot - player ).toBeGreaterThan( BOT_SIGHT.cheek * 0.8 );
		expect( Math.abs( ready - player ) ).toBeLessThan( 0.02 );
		// The bore sits 8 cm under the eye, not 12.
		m.pose( s, 1, { aimYaw: s.yaw, aimPitch: 0, marker: { ...zero, sight: 1, ...BOT_SIGHT } } );
		const eye = m.eyeWorld( V() ), muzzle = m.muzzleWorld( V(), V() );
		expect( eye.y - muzzle.y ).toBeLessThan( 0.1 );

	} );

	it( 'holds both grips with wrists bent less than 70 degrees and elbows that hang', () => {

		// Each hand turns round its post to face the forearm (markerModel.js grip).
		const zero = { pull: 0, lower: 0, swayX: 0, swayY: 0, recoil: 0 }, q = new THREE.Quaternion();
		for ( const name of [ 'stand', 'lean', 'crouch', 'prone' ] ) for ( const pitch of [ - 0.7, 0, 0.7 ] ) for ( const sight of [ 0, 1 ] ) {

			const s = POSES[ name ];
			for ( let i = 0; i < 4; i ++ ) m.pose( s, 1 / 60, { aimYaw: s.yaw, aimPitch: pitch, marker: { ...zero, sight } } );
			for ( const k of [ 'L', 'R' ] ) {

				const sh = world( m, 'upperArm' + k ), e = world( m, 'lowerArm' + k ), w = world( m, 'hand' + k ), at = `${ k } ${ name } pitch ${ pitch } sight ${ sight }`;
				const bend = w.clone().sub( e ).normalize().angleTo( ARMS[ k ].d.clone().applyQuaternion( m.bones[ 'hand' + k ].getWorldQuaternion( q ) ) );
				expect( bend / DEG, at ).toBeLessThan( 70 );
				expect( e.clone().sub( sh.add( w ).multiplyScalar( 0.5 ) ).normalize().y, at ).toBeLessThan( 0.1 );

			}

		}

	} );

	it( 'points the barrel along the aim within 2 degrees when the offsets are 0', () => {

		for ( const name of [ 'stand', 'walk', 'crouch', 'prone', 'slide', 'lean' ] ) for ( const yaw of [ - 2.5, 0.4, 1.2 ] ) for ( const pitch of [ - 0.6, 0, 0.5 ] ) {

			const s = { ...POSES[ name ], yaw };
			m.pose( s, 1, { aimYaw: yaw, aimPitch: pitch, marker: { pull: 0, lower: 0, swayX: 0, swayY: 0, recoil: 0 } } );
			m.muzzleWorld( mp, md );
			const aim = V( - Math.sin( yaw ) * Math.cos( pitch ), Math.sin( pitch ), - Math.cos( yaw ) * Math.cos( pitch ) );
			if ( name === 'slide' && Math.abs( yaw - Math.atan2( 0.39, 0.92 ) ) > 70 * DEG ) continue;
			expect( md.angleTo( aim ) / DEG, `${ name } ${ yaw } ${ pitch }` ).toBeLessThan( 2 );

		}

		for ( let i = 0; i < 4; i ++ ) m.pose( state(), 1, { alive: false } ); // the elbows settle over a few frames
		m.muzzleWorld( mp, md );
		// Eliminated: the marker is held up at 65 degrees in front of the chest,
		// both upper arms below the horizontal, so the skin's shoulders stay round.
		expect( Math.asin( md.y ) / DEG ).toBeCloseTo( 65, 0 );
		for ( const k of [ 'L', 'R' ] ) {

			const up = m.bones[ 'lowerArm' + k ].getWorldPosition( V() ).sub( m.bones[ 'upperArm' + k ].getWorldPosition( V() ) ).normalize();
			expect( Math.acos( - up.y ) / DEG, k ).toBeLessThan( 70 );

		}

		const chest = m.bones.chest.getWorldPosition( V() ), fwd = V( - Math.sin( 0.4 ), 0, - Math.cos( 0.4 ) );
		expect( m.bones.handL.getWorldPosition( V() ).sub( chest ).dot( fwd ) ).toBeGreaterThan( 0.2 );
		expect( m.debug().armReachError.L ).toBeLessThan( 0.005 );
		expect( m.dead ).toBeCloseTo( 1, 3 );

	} );

	it( 'keeps a resting prone marker above the gaze: the barrel at -0.3 while the head looks at -0.8', () => {

		m.pose( POSES.prone, 1, { aimYaw: 0, aimPitch: - 0.8, marker: { rest: 0.5, pull: 0, lower: 0, swayX: 0, swayY: 0, recoil: 0, sight: 0.9 } } );
		m.muzzleWorld( mp, md );
		expect( Math.asin( md.y ) ).toBeCloseTo( - 0.3, 1 );

	} );

} );

describe( 'mannequin driven by the mover', () => {

	it( 'vaults with the left hand on the barrier and a smooth eye', () => {

		const box = { id: 'v', type: 'box', center: { x: 0, y: 0.45, z: - 6 }, half: { x: 2, y: 0.45, z: 0.2 }, yaw: 0, surface: 'vinyl', vaultable: true };
		const t = setup( { colliders: [ box ] } ), m = createMannequin( { hideHead: true } ), e = V();
		let last = null, jump = 0, plant = Infinity;
		run( t.mover, 4, () => input( { moveZ: 1, vault: true } ), 1 / 60, ( s ) => {

			m.pose( s, 1 / 60, { aimYaw: s.yaw, aimPitch: 0, firstPerson: true } ); // the player's own view
			m.eyeWorld( e );
			if ( last ) jump = Math.max( jump, Math.abs( e.y - last ) );
			last = e.y;
			if ( s.mode === 'vault' ) plant = Math.min( plant, world( m, 'handL' ).distanceTo( s.vault.handPoint ) );
			if ( s.mode !== 'vault' ) expect( Math.abs( e.y - s.pos.y - s.eyeHeight ) ).toBeLessThan( 0.03 );
			return t.rec.of( 'vaultEnded' ).length > 0;

		} );
		expect( t.rec.of( 'vaultEnded' ).length ).toBe( 1 );
		expect( plant ).toBeLessThan( 0.15 );
		expect( jump ).toBeLessThan( 0.05 );

	} );

	it( 'runs, slides and recovers with the eye on the mover eye and the legs on their targets', () => {

		const t = setup( {} ), m = createMannequin(), e = V(), modes = new Set();
		let miss = 0;
		run( t.mover, 5, ( k ) => input( { moveZ: 1, sprint: k < 400, slide: k > 300 && k < 305 } ), 1 / 120, ( s ) => {

			m.pose( s, 1 / 120, { aimYaw: s.yaw, firstPerson: true } ); // the player's own view: the eye is the mover's
			modes.add( s.mode );
			expect( Math.abs( m.eyeWorld( e ).y - s.pos.y - s.eyeHeight ) ).toBeLessThan( 0.03 );
			const r = m.debug().legReachError;
			if ( s.mode === 'ground' ) miss = Math.max( miss, r.L, r.R );
			return false;

		} );
		expect( modes.has( 'slide' ) ).toBe( true );
		expect( miss ).toBeLessThan( 0.05 );

	} );

} );

describe( 'marker model', () => {

	it( 'has its muzzle on the barrel axis ahead of both grips', () => {

		const mk = createMarkerModel();
		expect( mk.muzzle.position.z ).toBeCloseTo( - 0.571, 2 ); // the generated marker (tools/exportGear.py)
		expect( mk.gripR.position.length() ).toBe( 0 );
		expect( mk.gripL.position.z ).toBeLessThan( mk.gripR.position.z );
		expect( mk.butt.position.z ).toBeGreaterThan( 0.3 );
		expect( mk.length ).toBeCloseTo( mk.butt.position.z - mk.muzzle.position.z, 6 );
		expect( mk.object.children.filter( ( c ) => c.isMesh ).length ).toBeGreaterThanOrEqual( 8 );

	} );

} );

describe( 'mannequin without a marker (opts.unarmed: the staff)', () => {

	it( 'lets the arms hang by the thighs, and the marker is no hit shape', () => {

		const m = createMannequin( { markerModel: createMarkerModel() } ), st = POSES.stand;
		m.pose( st, 1 / 60, { aimYaw: st.yaw } );
		const armed = { L: world( m, 'handL' ), R: world( m, 'handR' ) };
		expect( m.hitCapsules().some( ( c ) => c.part === 'marker' ) ).toBe( true );
		for ( let i = 0; i < 30; i ++ ) m.pose( st, 1 / 60, { aimYaw: st.yaw, unarmed: true } );
		const pelvis = world( m, 'pelvis' ), right = V( Math.cos( st.yaw ), 0, - Math.sin( st.yaw ) ), fwd = V( - Math.sin( st.yaw ), 0, - Math.cos( st.yaw ) );
		for ( const k of [ 'L', 'R' ] ) {

			const h = world( m, 'hand' + k ), sh = world( m, 'upperArm' + k ), d = h.clone().sub( pelvis );
			expect( finite( h ) ).toBe( true );
			// Below the shoulder by nearly the arm's length, on its own side, not out in front as on a grip.
			expect( sh.y - h.y ).toBeGreaterThan( ( LEN.upperArm + LEN.lowerArm ) * 0.85 );
			expect( Math.sign( d.dot( right ) ) ).toBe( k === 'L' ? - 1 : 1 );
			expect( Math.abs( d.dot( fwd ) ) ).toBeLessThan( 0.15 );
			expect( armed[ k ].y - h.y ).toBeGreaterThan( 0.2 );

		}

		expect( m.hitCapsules().some( ( c ) => c.part === 'marker' ) ).toBe( false );
		expect( m.hitCapsules().length ).toBeGreaterThan( 5 );

	} );

	it( 'swings the arms one against the other at a walk', () => {

		const m = createMannequin( { markerModel: createMarkerModel() } );
		const st = moving( 1.4, Math.PI / 2 );
		for ( let i = 0; i < 30; i ++ ) m.pose( st, 1 / 60, { aimYaw: st.yaw, unarmed: true } );
		const fwd = V( - Math.sin( st.yaw ), 0, - Math.cos( st.yaw ) );
		const ahead = ( k ) => world( m, 'hand' + k ).sub( world( m, 'upperArm' + k ) ).dot( fwd );
		expect( Math.abs( ahead( 'L' ) - ahead( 'R' ) ) ).toBeGreaterThan( 0.05 );

	} );

} );
