// What is drawn of the paint a player carries: the hopper on the marker and
// the pod in the left hand.
// The hopper is a smoked egg lying along the barrel. Its balls are one
// instanced mesh with room for a full load. Where each ball sits comes from
// the simulation (hopperSim.js), every frame: this file only draws them.
// Each ball is shaded by its neighbours (attribute aOcc): dark where it
// touches the heap, lit where it faces the open. That is the contact shadow
// of a heap, without any shadow map.
// The lid sits on the top of the shell, toward the player. It hinges on the
// right, so it opens away from the hand that pours.
// The pod is a clear tube of 140 balls, mouth along +Y. Its balls are a
// fixed stack that empties from the bottom as they are poured.
// Frames: the hopper group sits at the shell's centre in the marker frame,
// +Y up, barrel along -Z. SHELL gives the simulation its numbers.
// Event bus: none. hopper.js moves the lid and writes the balls.

import * as THREE from 'three/webgpu';
import { attribute, normalLocal, dot, float, mix } from 'three/tsl';

export const BALL = 0.00865; // m, radius of a .68 calibre ball
// The shell: centre in the marker frame and half sizes, metres.
export const HOPPER = { x: 0, y: 0.165, z: - 0.04, rx: 0.055, ry: 0.06, rz: 0.095 };
const WALL = 0.003;
// The opening under the lid: 35 degrees from the top toward the player.
const LID_AT = 35 * Math.PI / 180, LID_RADIUS = 0.03;
const lidPoint = new THREE.Vector3( 0, HOPPER.ry * Math.cos( LID_AT ), HOPPER.rz * Math.sin( LID_AT ) );
const lidNormal = new THREE.Vector3( 0, lidPoint.y / HOPPER.ry ** 2, lidPoint.z / HOPPER.rz ** 2 ).normalize();
const half = { x: HOPPER.rx - BALL - WALL, y: HOPPER.ry - BALL - WALL, z: HOPPER.rz - BALL - WALL };

/** The numbers the simulation needs, in the shell frame. */
export const SHELL = {
	half, radius: BALL,
	neck: { x: 0, y: - half.y, z: 0 }, // the feed neck, under the middle
	inlet: lidPoint.clone().addScaledVector( lidNormal, - 0.022 ), // just under the lid
	lidPoint, lidNormal, lidRadius: LID_RADIUS,
};

export const POD = { radius: 0.038, length: 0.23, balls: 140 };

// One colour a ball. hopper.js says which (hopperPaint.js): a ball keeps
// its colour wherever the heap takes it. Without it, the colours are drawn
// from `ballColor` by the ball's identity.
const paints = ( ballColor ) => [].concat( ballColor ).map( ( c ) => new THREE.Color( c ) );
const paintOf = ( list, id ) => list[ Math.floor( Math.abs( Math.sin( id * 12.9898 ) * 43758.5453 ) ) % list.length ];
const shades = new Map(); // hex -> THREE.Color, shared
const shade = ( hex ) => shades.get( hex ) ?? ( shades.set( hex, new THREE.Color( hex ) ), shades.get( hex ) );

/** A gelatin shell: smooth, glossy, a clear coat over the pigment. Colour from the attribute aTint. */
function ballMaterial( shaded ) {

	const mat = new THREE.MeshPhysicalNodeMaterial( { roughness: 0.24, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 } );
	const tint = attribute( 'aTint', 'vec3' );
	if ( ! shaded ) { mat.colorNode = tint.mul( 0.8 ); return mat; }
	const o = attribute( 'aOcc', 'vec4' );
	const facing = dot( normalLocal.normalize(), o.xyz ).mul( 0.5 ).add( 0.5 ); // 1 toward the open, 0 toward the heap
	const ao = float( 1 ).sub( o.w.mul( mix( float( 0.9 ), float( 0.12 ), facing ) ) ).clamp( 0.06, 1 );
	mat.colorNode = tint.mul( mix( float( 0.3 ), float( 1 ), ao ) );
	mat.aoNode = ao;
	return mat;

}

const smoked = () => new THREE.MeshStandardNodeMaterial( { color: 0x3a4654, metalness: 0, roughness: 0.1, transparent: true, opacity: 0.45, depthWrite: false } );
const darkPlastic = () => new THREE.MeshStandardNodeMaterial( { color: 0x15171b, metalness: 0.2, roughness: 0.8 } );

/** @param {{ ballColor?: number | number[], capacity?: number }} [o]  the colour, or colours, of the paint. */
export function createHopperModel( { ballColor = 0x55e62e, capacity = 200 } = {} ) {

	const group = new THREE.Group();
	group.name = 'hopper';
	group.position.set( HOPPER.x, HOPPER.y, HOPPER.z );
	const dark = darkPlastic();

	const shell = new THREE.Mesh( new THREE.SphereGeometry( 1, 24, 16 ), smoked() );
	shell.scale.set( HOPPER.rx, HOPPER.ry, HOPPER.rz );
	shell.renderOrder = 2; // after the balls it holds
	group.add( shell );

	// The load. Every instance is an identity matrix with a translation.
	const geo = new THREE.SphereGeometry( BALL, 12, 8 );
	const occ = new THREE.InstancedBufferAttribute( new Float32Array( capacity * 4 ), 4 );
	occ.setUsage( THREE.DynamicDrawUsage );
	geo.setAttribute( 'aOcc', occ );
	const tint = new THREE.InstancedBufferAttribute( new Float32Array( capacity * 3 ), 3 ), list = paints( ballColor );
	tint.setUsage( THREE.DynamicDrawUsage );
	geo.setAttribute( 'aTint', tint );
	const balls = new THREE.InstancedMesh( geo, ballMaterial( true ), capacity );
	balls.instanceMatrix.setUsage( THREE.DynamicDrawUsage );
	const m = balls.instanceMatrix.array;
	for ( let i = 0; i < capacity; i ++ ) m[ i * 16 ] = m[ i * 16 + 5 ] = m[ i * 16 + 10 ] = m[ i * 16 + 15 ] = 1;
	balls.count = 0;
	balls.castShadow = false; balls.receiveShadow = true; balls.frustumCulled = false;
	balls.name = 'hopperBalls';
	group.add( balls );

	// The collar of the opening and its lid. mount: +Y out of the shell.
	const mount = new THREE.Group();
	mount.position.copy( lidPoint );
	mount.quaternion.setFromUnitVectors( new THREE.Vector3( 0, 1, 0 ), lidNormal );
	const collar = new THREE.Mesh( new THREE.CylinderGeometry( LID_RADIUS, LID_RADIUS + 0.003, 0.012, 20, 1, true ), dark );
	collar.material.side = THREE.DoubleSide;
	const hinge = new THREE.Group();
	hinge.position.set( LID_RADIUS, 0.007, 0 );
	const lid = new THREE.Mesh( new THREE.CylinderGeometry( LID_RADIUS + 0.002, LID_RADIUS + 0.002, 0.004, 20 ), dark );
	lid.position.set( - LID_RADIUS, 0, 0 );
	const pin = new THREE.Mesh( new THREE.BoxGeometry( 0.006, 0.006, 0.022 ), dark );
	for ( const o of [ collar, lid, pin ] ) o.castShadow = true;
	hinge.add( lid );
	mount.add( collar, hinge, pin );
	pin.position.copy( hinge.position );
	group.add( mount );

	return {
		group, shell, balls, capacity,
		/** open: 0 shut, 1 thrown back to the right. */
		setLid( open ) { hinge.rotation.z = - 1.9 * open; },
		/**
		 * Draws `count` balls at `positions` (shell frame, xyz each), shaded by
		 * `occlusion` (xyzw each). ids[ i ]: which ball is at index i, for its colour.
		 * colorOf( id ): that ball's colour as a hex number, when the caller knows it.
		 */
		writeBalls( positions, occlusion, count, ids, colorOf ) {

			for ( let i = 0, j = 12; i < count; i ++, j += 16 ) {

				m[ j ] = positions[ i * 3 ]; m[ j + 1 ] = positions[ i * 3 + 1 ]; m[ j + 2 ] = positions[ i * 3 + 2 ];
				( colorOf ? shade( colorOf( ids[ i ] ) ) : paintOf( list, ids ? ids[ i ] : i ) ).toArray( tint.array, i * 3 );

			}

			occ.array.set( occlusion.subarray( 0, count * 4 ) );
			balls.count = count;
			balls.instanceMatrix.needsUpdate = true; occ.needsUpdate = true; tint.needsUpdate = true;

		},
	};

}

/**
 * Where the balls of a full pod sit: close packed layers across the tube,
 * from the mouth (+Y) down. The ball poured last is the nearest to the mouth.
 */
export function podStack( n = POD.balls ) {

	const R = POD.radius - 0.002 - BALL, step = 2 * BALL, rise = step * Math.sqrt( 2 / 3 ), row = step * Math.sqrt( 3 ) / 2;
	const pts = [];
	for ( let layer = 0; pts.length < n && layer < 40; layer ++ ) {

		const y = POD.length / 2 - 0.006 - BALL - layer * rise, ox = layer % 2 ? BALL : 0, oz = layer % 2 ? BALL / Math.sqrt( 3 ) : 0;
		for ( let j = - 4; j <= 4; j ++ ) for ( let i = - 4; i <= 4; i ++ ) {

			const x = ox + i * step + ( j & 1 ? BALL : 0 ), z = oz + j * row;
			if ( x * x + z * z <= R * R ) pts.push( [ x, y, z ] );

		}

	}

	return pts.slice( 0, n );

}

/** @param {{ ballColor?: number | number[] }} [o] */
export function createPodModel( { ballColor = 0x55e62e } = {} ) {

	const object = new THREE.Group();
	object.name = 'pod';
	const tube = new THREE.Mesh( new THREE.CylinderGeometry( POD.radius, POD.radius, POD.length, 18, 1, true ), smoked() );
	tube.material.side = THREE.DoubleSide;
	tube.renderOrder = 2;
	const dark = darkPlastic();
	const base = new THREE.Mesh( new THREE.CylinderGeometry( POD.radius, POD.radius * 0.94, 0.012, 18 ), dark );
	base.position.y = - POD.length / 2;
	const rim = new THREE.Mesh( new THREE.CylinderGeometry( POD.radius + 0.002, POD.radius + 0.002, 0.01, 18, 1, true ), dark );
	rim.material.side = THREE.DoubleSide;
	rim.position.y = POD.length / 2;
	base.castShadow = rim.castShadow = true;
	const pts = podStack();
	const geo = new THREE.SphereGeometry( BALL, 10, 6 ), tint = new Float32Array( pts.length * 3 ), list = paints( ballColor );
	const tintAttr = new THREE.InstancedBufferAttribute( tint, 3 );
	tintAttr.setUsage( THREE.DynamicDrawUsage );
	geo.setAttribute( 'aTint', tintAttr );
	const balls = new THREE.InstancedMesh( geo, ballMaterial( false ), pts.length );
	const mtx = new THREE.Matrix4();
	pts.forEach( ( p, i ) => { balls.setMatrixAt( i, mtx.makeTranslation( p[ 0 ], p[ 1 ], p[ 2 ] ) ); paintOf( list, i + 977 ).toArray( tint, i * 3 ); } );
	balls.frustumCulled = false;
	object.add( balls, tube, base, rim );
	object.visible = false;
	return {
		object, balls, capacity: pts.length,
		/** Balls left in the pod. The far end empties first: they run to the mouth. */
		setCount( n ) { balls.count = Math.max( 0, Math.min( pts.length, Math.round( n ) ) ); },
		/** A pod holds one colour (hex number). */
		setColor( hex ) { const c = shade( hex ); for ( let i = 0; i < pts.length; i ++ ) c.toArray( tint, i * 3 ); tintAttr.needsUpdate = true; },
	};

}
