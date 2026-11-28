// Procedural paintball marker: receiver, 0.36 m barrel with a ported tip,
// a smoked hopper on top with its load of paintballs showing through, air
// tank at the back as the stock, grip frame, trigger with its guard, and a
// foregrip. The balls are glossy shells in the team's colour. Each one is
// shaded by its neighbours: dark where it touches the heap, lit where it
// faces the open (hopperBalls below).
// Local frame: barrel along -Z, up +Y, origin at the trigger grip.
// Child markers: muzzle (barrel tip), gripR (trigger grip), gripL (foregrip
// under the barrel start), butt (back of the tank, against the shoulder).
// createMarkerHold() says how a body holds it: stock at the right shoulder,
// barrel on the aim, or carried low across the chest, or raised when out.
// Event bus: none. The mannequin parents `object` to the right hand.

import * as THREE from 'three/webgpu';
import { attribute, normalLocal, dot, float, mix, vec3 } from 'three/tsl';
import { aimQuaternion, eulerQuat } from './mannequinIK.js';

const BARREL = 0.36;
// The hopper: an egg lying along the barrel. Centre and half sizes, metres.
const HOPPER = { x: 0, y: 0.165, z: - 0.04, rx: 0.055, ry: 0.06, rz: 0.095 };
const BALL = 0.00865; // m, radius of a .68 calibre ball

/**
 * The load of the hopper: balls settled in the lower part of the shell,
 * drawn as one instanced mesh. Positions come from a seeded fill from the
 * bottom up, so every marker carries the same heap.
 * Each ball knows how it is surrounded (attribute aOcc): xyz points to the
 * open side of the heap, w says how buried it is. The shader darkens the
 * side that faces its neighbours. That is the contact shadow of a heap,
 * without any shadow map.
 */
function hopperBalls( ballColor, fill = 0.62 ) {

	let seed = 0x51f15e;
	const rnd = () => ( ( seed = ( seed * 1664525 + 1013904223 ) >>> 0 ) / 4294967296 );
	const ix = HOPPER.rx - BALL - 0.004, iy = HOPPER.ry - BALL - 0.004, iz = HOPPER.rz - BALL - 0.004;
	const top = - iy + 2 * iy * fill;
	const cand = [];
	for ( let i = 0; i < 9000; i ++ ) {

		const x = ( rnd() * 2 - 1 ) * ix, y = - iy + rnd() * ( top + iy ), z = ( rnd() * 2 - 1 ) * iz;
		if ( ( x / ix ) ** 2 + ( y / iy ) ** 2 + ( z / iz ) ** 2 <= 1 ) cand.push( [ x, y, z ] );

	}

	// Lowest first: a ball rests on the shell or on balls already there.
	cand.sort( ( a, b ) => a[ 1 ] - b[ 1 ] );
	const pts = [], min2 = ( 2 * BALL * 0.985 ) ** 2;
	for ( const c of cand ) if ( ! pts.some( ( p ) => ( p[ 0 ] - c[ 0 ] ) ** 2 + ( p[ 1 ] - c[ 1 ] ) ** 2 + ( p[ 2 ] - c[ 2 ] ) ** 2 < min2 ) ) pts.push( c );

	const geo = new THREE.SphereGeometry( BALL, 14, 10 ), occ = new Float32Array( pts.length * 4 ), reach = BALL * 3.4;
	pts.forEach( ( p, i ) => {

		// Away from the neighbours, and up: the heap is open on top.
		let ox = 0, oy = 0.35, oz = 0, buried = 0;
		for ( const q of pts ) {

			if ( q === p ) continue;
			const dx = p[ 0 ] - q[ 0 ], dy = p[ 1 ] - q[ 1 ], dz = p[ 2 ] - q[ 2 ], d = Math.hypot( dx, dy, dz );
			if ( d > reach ) continue;
			const w = 1 - d / reach;
			ox += dx / d * w; oy += dy / d * w; oz += dz / d * w; buried += w;

		}

		const l = Math.hypot( ox, oy, oz ) || 1;
		occ.set( [ ox / l, oy / l, oz / l, Math.min( 1, buried / 3.2 ) ], i * 4 );

	} );
	geo.setAttribute( 'aOcc', new THREE.InstancedBufferAttribute( occ, 4 ) );

	// A gelatin shell: smooth, glossy, a clear coat over the pigment.
	const mat = new THREE.MeshPhysicalNodeMaterial( { roughness: 0.24, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 } );
	const o = attribute( 'aOcc', 'vec4' );
	const facing = dot( normalLocal.normalize(), o.xyz ).mul( 0.5 ).add( 0.5 ); // 1 toward the open, 0 toward the heap
	const ao = float( 1 ).sub( o.w.mul( mix( float( 0.9 ), float( 0.12 ), facing ) ) ).clamp( 0.06, 1 );
	// One colour a ball, drawn from the team's paints. The attribute exists
	// before the shaders compile.
	const list = [].concat( ballColor ), tint = new Float32Array( pts.length * 3 ), c = new THREE.Color();
	pts.forEach( ( p, i ) => c.set( list[ Math.floor( Math.abs( Math.sin( i * 12.9898 ) * 43758.5453 ) ) % list.length ] ).toArray( tint, i * 3 ) );
	geo.setAttribute( 'aTint', new THREE.InstancedBufferAttribute( tint, 3 ) );
	mat.colorNode = attribute( 'aTint', 'vec3' ).mul( mix( float( 0.3 ), float( 1 ), ao ) );
	mat.aoNode = ao;
	const mesh = new THREE.InstancedMesh( geo, mat, pts.length );
	const m = new THREE.Matrix4();
	pts.forEach( ( p, i ) => mesh.setMatrixAt( i, m.makeTranslation( HOPPER.x + p[ 0 ], HOPPER.y + p[ 1 ], HOPPER.z + p[ 2 ] ) ) );
	mesh.castShadow = false; mesh.receiveShadow = true; mesh.frustumCulled = false;
	mesh.name = 'hopperBalls';
	return mesh;

}

/** @param {{ ballColor?: number | number[] }} [o]  the colour, or colours, of the paint in the hopper. */
export function createMarkerModel( { ballColor = 0x55e62e } = {} ) {

	const object = new THREE.Group();
	object.name = 'marker';
	const mat = ( color, metalness, roughness, extra = {} ) => new THREE.MeshStandardNodeMaterial( { color, metalness, roughness, ...extra } );
	const body = mat( 0x262b33, 0.6, 0.35 ), dark = mat( 0x15171b, 0.2, 0.8 ), tank = mat( 0x3b424c, 0.85, 0.28 );
	const hopperMat = mat( 0x3a4654, 0, 0.1, { transparent: true, opacity: 0.45, depthWrite: false } );
	const add = ( geo, material, x, y, z, rx = 0 ) => {

		const m = new THREE.Mesh( geo, material );
		m.position.set( x, y, z );
		m.rotation.x = rx;
		m.castShadow = true;
		object.add( m );
		return m;

	};

	add( new THREE.BoxGeometry( 0.034, 0.07, 0.24 ), body, 0, 0.065, - 0.05 );
	add( new THREE.CylinderGeometry( 0.014, 0.015, BARREL, 14 ), body, 0, 0.075, - 0.17 - BARREL / 2, Math.PI / 2 );
	add( new THREE.CylinderGeometry( 0.042, 0.042, 0.24, 16 ), tank, 0, 0.045, 0.19, Math.PI / 2 );
	add( new THREE.SphereGeometry( 0.042, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2 ), tank, 0, 0.045, 0.31, Math.PI / 2 );
	add( new THREE.BoxGeometry( 0.03, 0.11, 0.045 ), dark, 0, - 0.02, 0.01, - 0.2 );
	add( new THREE.BoxGeometry( 0.006, 0.03, 0.008 ), body, 0, 0.005, - 0.035, 0.3 );
	add( new THREE.BoxGeometry( 0.004, 0.006, 0.06 ), body, 0, - 0.012, - 0.035 );
	add( new THREE.BoxGeometry( 0.03, 0.08, 0.035 ), dark, 0, - 0.005, - 0.15 );
	add( new THREE.CylinderGeometry( 0.018, 0.022, 0.03, 12 ), dark, 0, 0.11, - 0.04 );
	// Ported tip of the barrel, trigger guard, and the collar that clamps the feed neck.
	add( new THREE.CylinderGeometry( 0.0185, 0.0185, 0.05, 14 ), dark, 0, 0.075, - 0.17 - BARREL + 0.03, Math.PI / 2 );
	add( new THREE.BoxGeometry( 0.004, 0.004, 0.06 ), body, 0, - 0.034, - 0.03 );
	add( new THREE.BoxGeometry( 0.004, 0.024, 0.004 ), body, 0, - 0.023, - 0.06 );
	add( new THREE.CylinderGeometry( 0.024, 0.024, 0.012, 14 ), body, 0, 0.106, - 0.04 );
	const hopper = add( new THREE.SphereGeometry( 1, 24, 16 ), hopperMat, HOPPER.x, HOPPER.y, HOPPER.z );
	hopper.scale.set( HOPPER.rx, HOPPER.ry, HOPPER.rz );
	hopper.castShadow = false;
	hopper.renderOrder = 2; // after the balls it holds
	// The lid at the back of the shell, and the load.
	add( new THREE.SphereGeometry( 0.03, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2 ), dark, 0, HOPPER.y + HOPPER.ry * 0.62, HOPPER.z + HOPPER.rz * 0.5 ).scale.set( 1, 0.35, 1 );
	const balls = hopperBalls( ballColor );
	object.add( balls );

	const point = ( name, x, y, z ) => {

		const o = new THREE.Object3D();
		o.name = name;
		o.position.set( x, y, z );
		object.add( o );
		return o;

	};

	const muzzle = point( 'muzzle', 0, 0.075, - 0.17 - BARREL );
	const gripR = point( 'gripR', 0, 0, 0 );
	const gripL = point( 'gripL', 0, - 0.01, - 0.15 );
	const butt = point( 'butt', 0, 0.045, 0.352 );
	return { object, muzzle, gripR, gripL, butt, hopper, balls, length: butt.position.z - muzzle.position.z };

}

const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
const DEG = Math.PI / 180, Z_AXIS = V( 0, 0, 1 );
// Chest frame offsets: shoulder pocket for the butt, carry and "out" grips.
const POCKET = V( - 0.07, 0.05, - 0.05 ), CARRY = V( 0.16, - 0.12, - 0.24 ), UP_AT = V( - 0.05, - 0.05, - 0.3 );
// Wrist to knuckles direction of each hand in the marker frame, and on a planted palm.
const HAND_AXIS = { R: V( 0, - 0.35, - 1 ).normalize(), L: V( 0, - 0.5, - 0.85 ).normalize() };
const PLANT_AXIS = V( 0, - 0.25, - 1 ).normalize();
// Sighting: a point of the bore (marker frame), where it sits from the eye
// (aim frame: 12 cm under the line of sight, 27 cm ahead), and the cant.
// With these the hopper sits low and to the right of the view's centre.
const BORE = V( 0, 0.075, - 0.05 ), SIGHT_AT = V( 0.02, - 0.12, - 0.27 ), SIGHT_CANT = - 1.15, _s = V( 0, 0, 0 );

/**
 * Holding rules for a body whose rest hands are `arms[k] = { d, palm }`
 * (wrist to fingers axis, palm normal). All maths in the body frame.
 */
export function createMarkerHold( model, arms ) {

	const butt = model.butt.position.clone(), wrist = {}, rel = {}, _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qo = new THREE.Quaternion();
	const _v = new THREE.Vector3();
	for ( const k of [ 'L', 'R' ] ) {

		const palm = V( k === 'R' ? - 1 : 1, 0, 0 ), grip = ( k === 'R' ? model.gripR : model.gripL ).position;
		wrist[ k ] = grip.clone().addScaledVector( palm, - 0.03 ).addScaledVector( HAND_AXIS[ k ], - 0.08 );
		rel[ k ] = aimQuaternion( arms[ k ].d, arms[ k ].palm, HAND_AXIS[ k ], palm );

	}

	const plantQ = aimQuaternion( arms.L.d, arms.L.palm, PLANT_AXIS, V( 0, - 1, 0 ) );
	return {
		butt,
		/**
		 * Marker pose M = { pos, q } from the aim and the chest. o: { shoulder,
		 * chestP, chestQ, aimPitch, yawRel, twist, carry, out, roll, offsets }.
		 * offsets = { pull, lower, swayX, swayY, recoil } in the marker frame,
		 * and sight 0..1 (needs o.eye, the eye in the body frame).
		 */
		place( M, o ) {

			eulerQuat( o.aimPitch, o.yawRel, 0, M.q ).multiply( _q.setFromAxisAngle( Z_AXIS, o.roll ) );
			M.pos.copy( butt ).applyQuaternion( M.q ).negate().add( _v.copy( POCKET ).applyQuaternion( o.chestQ ).add( o.shoulder ) );
			M.pos.lerp( _v.copy( CARRY ).applyQuaternion( o.chestQ ).add( o.chestP ), o.carry );
			M.q.slerp( eulerQuat( - 0.75, o.twist + 0.55, 0, _q2 ), o.carry );
			M.pos.lerp( _v.copy( UP_AT ).applyQuaternion( o.chestQ ).add( o.shoulder ), o.out );
			M.q.slerp( eulerQuat( 60 * DEG, 0.25 + o.twist, 0, _q2 ), o.out );
			const f = o.offsets ?? {};
			// Where the bore points away from the line of sight: sway and lag
			// (aimModel.js), minus the drop of a lowered marker.
			eulerQuat( ( f.swayY || 0 ) - ( f.lower || 0 ), f.swayX || 0, 0, _qo );
			M.q.multiply( _qo );
			// Sighting: the marker comes up under the eye and is canted to the
			// right, as players do, so the hopper leaves the line of sight and
			// the eye looks along the top of the barrel. The same offsets apply
			// before the cant, so the bore errs the same way in both holds.
			if ( f.sight > 0 && o.eye ) {

				eulerQuat( o.aimPitch, o.yawRel, 0, _q2 );
				_v.copy( SIGHT_AT ).applyQuaternion( _q2 ).add( o.eye );
				M.q.slerp( _q2.multiply( _qo ).multiply( _q.setFromAxisAngle( Z_AXIS, SIGHT_CANT ) ), f.sight );
				M.pos.lerp( _v.sub( _s.copy( BORE ).applyQuaternion( M.q ) ), f.sight );

			}

			// Recoil runs along the marker. The draw back from cover runs along
			// the line of sight, so a lowered marker still comes straight back.
			M.pos.add( _v.set( 0, 0, f.recoil || 0 ).applyQuaternion( M.q ) );
			if ( f.pull ) M.pos.add( _v.set( 0, 0, f.pull ).applyQuaternion( eulerQuat( o.aimPitch, o.yawRel, 0, _q2 ) ) );
			return M;

		},
		/** Wrist target of hand k for marker pose M. */
		wrist: ( k, M, out ) => out.copy( wrist[ k ] ).applyQuaternion( M.q ).add( M.pos ),
		/** Wrist target of a left palm planted on `point`. */
		plantWrist: ( point, out ) => out.copy( PLANT_AXIS ).multiplyScalar( - 0.08 ).add( point ).add( _v.set( 0, 0.028, 0 ) ),
		/** Hand rotation on the marker, blended toward a planted palm by `plant`. */
		handQ: ( k, M, plant, out ) => {

			out.multiplyQuaternions( M.q, rel[ k ] );
			return plant > 0 ? out.slerp( plantQ, plant ) : out;

		},
	};

}
