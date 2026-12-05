// The mask's frame in 3D: the rim of the goggle seen from inside, a few centimetres in
// front of the camera. It is a real mesh in the scene, in black plastic, so it takes the
// sun, the shadows of the trees and the walls, and the reflections of the sky. It is drawn
// before the lens, so it is bent and blurred with the picture. It replaces the flat frame
// of post.js (settings.flatFrame) while it is on.
//   shape    the opening is the flat frame's own outline (brow, sides, nose, chin), put
//            back through the lens (lens.js warp) so that it lands on screen where the
//            flat frame was. From the opening a blurred band, a rounded lip, then a wall that widens
//            toward the eye and leaves the view
//   motion   it follows the camera with the lag of maskSway.js: a millimetre late when
//            the head turns, stops or lands
// Event bus: none. main.js calls update() after the camera is posed, before the render.

import * as THREE from 'three/webgpu';
import { warp } from './lens.js';
import { createMaskSway } from './maskSway.js';

const DEPTH = 0.06; // metres from the eye to the opening
const END = 0.034; // the wall stops here, just past the camera's near plane
const LIP = 0.004; // metres the rounded lip comes back toward the eye
const LIP_OUT = 0.04, FLARE = 0.55; // how far the lip and the wall go outward, in half screens
const OPENING = 0.94; // the opening against the flat frame's: a little smaller, so the plastic is seen
const FADE_ROWS = 6, FADE_OUT = 0.05; // the blurred edge: a flat band this wide, in half screens, that fades in before the lip
const AROUND = 144, LIP_ROWS = 8, WALL_ROWS = 6;

// The flat frame of post.js, in its own coordinates: cx, cy from the middle of the screen,
// -0.5 to 0.5, cy down. True where the frame hides the picture (its half-way line).
export function inFlatFrame( cx, cy ) {

	return - cy + 0.25 * cx * cx >= 0.46 || Math.abs( cx ) + 0.1 * cy * cy >= 0.4875 || cy >= 0.49 || Math.hypot( 3.6 * cx, 5.2 * ( cy - 0.56 ) ) <= 0.85;

}

// The outline of the opening: n points round the middle of the screen, [ { x, y } ] in the
// same coordinates, the corners rounded a little.
export function openingContour( n = AROUND ) {

	const radius = [];
	for ( let i = 0; i < n; i ++ ) {

		const a = i / n * 2 * Math.PI, dx = Math.cos( a ), dy = Math.sin( a );
		let lo = 0, hi = 1;
		for ( let k = 0; k < 24; k ++ ) { const mid = ( lo + hi ) / 2; if ( inFlatFrame( dx * mid, dy * mid ) ) hi = mid; else lo = mid; }
		radius.push( lo );

	}

	for ( let pass = 0; pass < 2; pass ++ ) { const r = radius.slice(); for ( let i = 0; i < n; i ++ ) radius[ i ] = ( r[ ( i + n - 1 ) % n ] + 2 * r[ i ] + r[ ( i + 1 ) % n ] ) / 4; }
	return radius.map( ( r, i ) => ( { x: Math.cos( i / n * 2 * Math.PI ) * r, y: Math.sin( i / n * 2 * Math.PI ) * r } ) );

}

// The rows of the surface, from the opening outward: [ out, z ]. out in half screens, z in metres.
function profile() {

	const rows = [];
	for ( let j = 0; j < FADE_ROWS; j ++ ) rows.push( [ FADE_OUT * j / FADE_ROWS, - DEPTH ] );
	for ( let j = 0; j <= LIP_ROWS; j ++ ) { const f = j / LIP_ROWS * Math.PI / 2; rows.push( [ FADE_OUT + LIP_OUT * ( 1 - Math.cos( f ) ), - DEPTH + LIP * Math.sin( f ) ] ); }
	for ( let j = 1; j <= WALL_ROWS; j ++ ) { const t = j / WALL_ROWS; rows.push( [ FADE_OUT + LIP_OUT + FLARE * t, - DEPTH + LIP + ( DEPTH - LIP - END ) * t ] ); }
	return rows;

}

// The vertices for a lens (k, rim) and a picture (aspect): x and y in half screens at DEPTH, z in metres.
export function framePositions( k, rim, aspect, contour = openingContour() ) {

	const rows = profile(), out = new Float32Array( contour.length * rows.length * 3 ), at = { x: 0, y: 0 };
	contour.forEach( ( c, i ) => {

		// Screen to scene: where the lens takes this point of the picture from.
		warp( k, rim, aspect, c.x + 0.5, c.y + 0.5, at );
		const x = ( at.x - 0.5 ) * 2 * OPENING, y = - ( at.y - 0.5 ) * 2 * OPENING, len = Math.hypot( x, y ) || 1;
		rows.forEach( ( [ o, z ], j ) => { const p = ( j * contour.length + i ) * 3; out[ p ] = x + x / len * o; out[ p + 1 ] = y + y / len * o; out[ p + 2 ] = z; } );

	} );
	return out;

}

export function createMaskFrame( { scene, camera, post } ) {

	const settings = { on: true };
	const contour = openingContour(), rows = profile().length, n = contour.length;
	const geometry = new THREE.BufferGeometry();
	const index = [];
	for ( let j = 0; j < rows - 1; j ++ ) for ( let i = 0; i < n; i ++ ) { const a = j * n + i, b = j * n + ( i + 1 ) % n, c = a + n, d = b + n; index.push( a, c, b, b, c, d ); }
	geometry.setIndex( index );
	geometry.setAttribute( 'position', new THREE.BufferAttribute( new Float32Array( n * rows * 3 ), 3 ) );
	geometry.setAttribute( 'uv', new THREE.BufferAttribute( new Float32Array( n * rows * 2 ), 2 ) );
	// The edge fades in from the opening over the flat band: so close to the eye, it is far out of focus.
	const fade = new Float32Array( n * rows * 4 ).fill( 1 );
	for ( let j = 0; j < FADE_ROWS; j ++ ) for ( let i = 0; i < n; i ++ ) { const t = j / FADE_ROWS; fade[ ( j * n + i ) * 4 + 3 ] = t * t * ( 3 - 2 * t ); }
	geometry.setAttribute( 'color', new THREE.BufferAttribute( fade, 4 ) );
	// Moulded dark grey plastic with a light varnish: it shows the sun, the shadows and the sky.
	const material = new THREE.MeshPhysicalMaterial( { color: 0x3b3e44, roughness: 0.46, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.22, side: THREE.DoubleSide, vertexColors: true, transparent: true, depthWrite: false } );
	const mesh = new THREE.Mesh( geometry, material );
	mesh.receiveShadow = true; mesh.castShadow = false; mesh.frustumCulled = false; mesh.renderOrder = 1000; // over everything: nothing comes between the eye and its mask
	// group: the camera's pose. rig: the lag, and the size of the picture at DEPTH.
	const group = new THREE.Group(), rig = new THREE.Group();
	group.name = 'maskFrame';
	rig.add( mesh ); group.add( rig ); scene.add( group );

	let built = '';
	function shape() {

		const S = post.settings, key = `${ S.distortion }|${ post.uniforms.rim.value }|${ camera.aspect }`;
		if ( key === built ) return;
		built = key;
		geometry.attributes.position.array.set( framePositions( S.distortion, post.uniforms.rim.value, camera.aspect, contour ) );
		geometry.attributes.position.needsUpdate = true;
		geometry.computeVertexNormals();

	}

	const sway = createMaskSway();
	const prevQ = new THREE.Quaternion(), prevP = new THREE.Vector3(), dq = new THREE.Quaternion(), inv = new THREE.Quaternion(), v = new THREE.Vector3();
	const omega = { x: 0, y: 0, z: 0 }, speed = { x: 0, y: 0 };
	let primed = false;

	return {
		group, mesh, settings, sway,
		get shown() { return group.visible; },
		// visible: false when the camera is not the player's eye (an outside view) or the mask is off.
		update( dt, { visible = true } = {} ) {

			group.visible = settings.on && visible;
			post.settings.flatFrame = ! group.visible;
			if ( ! group.visible ) { primed = false; sway.reset(); return; }
			shape();
			group.position.copy( camera.position ); group.quaternion.copy( camera.quaternion );
			const tan = Math.tan( camera.fov * Math.PI / 360 );
			rig.scale.set( tan * camera.aspect * DEPTH, tan * DEPTH, 1 );
			if ( primed && dt > 0 ) {

				// The head's turn rate and velocity in its own frame, from the last pose to this one.
				inv.copy( prevQ ).invert(); dq.multiplyQuaternions( inv, camera.quaternion );
				const s = ( dq.w < 0 ? - 2 : 2 ) / dt;
				omega.x = dq.x * s; omega.y = dq.y * s; omega.z = dq.z * s;
				v.copy( camera.position ).sub( prevP ).divideScalar( dt ).applyQuaternion( inv.copy( camera.quaternion ).invert() );
				speed.x = v.x; speed.y = v.y;
				const o = sway.step( dt, omega, speed );
				rig.rotation.set( o.rx, o.ry, o.rz ); rig.position.set( o.x, o.y, 0 );

			}

			prevQ.copy( camera.quaternion ); prevP.copy( camera.position ); primed = true;

		},
		dispose() { scene.remove( group ); geometry.dispose(); material.dispose(); },
	};

}
