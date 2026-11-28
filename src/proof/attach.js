// A numeric check that paint does not swim.
// Twelve round dots of a known pigment are stamped on the bunker. Then the
// bunker is moved, turned, dented and swayed through many poses. For each
// pose the scene is drawn to a target and read back. At the place where
// deformPoint() says a dot's centre now is, the pixel must be pigment; a
// ring of points 1.6 radii away must be bare vinyl.
// A dot is 18 mm in radius, so a pass bounds the drift under about 1 cm.

import * as THREE from 'three/webgpu';
import { dotSpec } from '../paint/stamp.js';

const R = 0.018, RING = 1.6, SIZE = 768;

export async function runAttachTest( P, { poses = 24, log = () => {} } = {} ) {

	const { renderer, scene, camera, painter } = P;
	const { bunker } = P.targets;
	const deformer = P.deformer, root = P.bunkerRoot;
	P.pause( true );
	P.reset();
	const pigment = new THREE.Color( '#ff2f8a' );
	const dots = [];
	for ( let i = 0; i < 12; i ++ ) {

		const th = - 0.75 + ( i % 4 ) * 0.5, y = 0.45 + Math.floor( i / 4 ) * 0.32;
		const normal = new THREE.Vector3( Math.sin( th ), 0, Math.cos( th ) );
		const point = normal.clone().multiplyScalar( 0.556 ).setY( y );
		dots.push( { point, normal } );
		painter.enqueue( bunker.layer, dotSpec( { point, normal, radius: R, color: pigment } ) );

	}

	while ( painter.stats().queued > 0 ) painter.update( 0 );

	const rt = new THREE.RenderTarget( SIZE, SIZE, { type: THREE.UnsignedByteType } );
	const cam = camera.clone();
	cam.aspect = 1; cam.fov = 36;
	cam.updateProjectionMatrix();
	const v = new THREE.Vector3(), q = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
	const isPigment = ( px, i ) => px[ i ] > px[ i + 2 ] * 1.15 && px[ i ] > 40;
	let flip = null;
	const result = { poses: 0, centres: 0, centresOk: 0, ring: 0, ringOk: 0, worstPose: null, maxDeform: 0 };

	for ( let k = 0; k < poses; k ++ ) {

		// Pose: rest first, then rigid motion, dents and sway together.
		const s = k / Math.max( 1, poses - 1 );
		root.position.set( 1.05 + ( k ? Math.sin( k * 1.7 ) * 0.5 : 0 ), 0, k ? Math.cos( k * 1.1 ) * 0.3 : 0 );
		root.rotation.y = k ? Math.sin( k * 0.9 ) * 0.5 : 0;
		deformer.reset();
		if ( k ) {

			deformer.sway.x = Math.sin( k * 2.3 ) * 0.11 * s; deformer.sway.z = Math.cos( k * 1.3 ) * 0.11 * s; deformer.sway.squash = 0.03 * s;
			const d = deformer.dents[ 0 ];
			d.pos.set( Math.sin( k * 0.37 ) * 0.5, 0.75, Math.cos( k * 0.37 ) * 0.5 ); d.dir.copy( d.pos ).setY( 0 ).normalize().negate();
			d.radius = 0.36; d.depth = 0.08 * s; d.target = d.depth; d.held = true; d.fresh = true;
			deformer.update( 0 );
			d.depth = 0.08 * s; deformer.sway.x = Math.sin( k * 2.3 ) * 0.11 * s;
			deformer.update( 0 );

		}

		result.maxDeform = Math.max( result.maxDeform, deformer.amount() );
		scene.updateMatrixWorld( true );
		cam.position.set( root.position.x, 0.95, root.position.z + 2.6 );
		cam.lookAt( root.position.x, 0.8, root.position.z );
		cam.updateMatrixWorld( true );
		renderer.setRenderTarget( rt );
		renderer.render( scene, cam );
		renderer.setRenderTarget( null );
		const px = await renderer.readRenderTargetPixelsAsync( rt, 0, 0, SIZE, SIZE );
		const sample = ( world, flipY ) => {

			v.copy( world ).project( cam );
			const x = Math.round( ( v.x * 0.5 + 0.5 ) * ( SIZE - 1 ) ), yUp = ( v.y * 0.5 + 0.5 ) * ( SIZE - 1 );
			const y = Math.round( flipY ? SIZE - 1 - yUp : yUp );
			if ( x < 0 || y < 0 || x >= SIZE || y >= SIZE ) return null;
			return isPigment( px, ( y * SIZE + x ) * 4 );

		};

		const toWorld = ( rest ) => bunker.mesh.localToWorld( deformer.deformPoint( rest, q ).clone() );
		if ( flip === null ) {

			// The readback's row order is found once, on the rest pose.
			const score = ( f ) => dots.reduce( ( n, d ) => n + ( sample( toWorld( d.point ), f ) ? 1 : 0 ), 0 );
			flip = score( true ) >= score( false );

		}

		let bad = 0;
		for ( const d of dots ) {

			// Skip a dot that has turned away from the camera.
			const nW = d.normal.clone().transformDirection( bunker.mesh.matrixWorld );
			const cW = toWorld( d.point );
			if ( nW.dot( v.copy( cam.position ).sub( cW ).normalize() ) < 0.45 ) continue;
			const c = sample( cW, flip );
			if ( c === null ) continue;
			result.centres ++;
			if ( c ) result.centresOk ++; else bad ++;
			t1.set( 0, 1, 0 ); t2.crossVectors( t1, d.normal ).normalize();
			for ( let j = 0; j < 4; j ++ ) {

				const a = j * Math.PI / 2 + 0.4;
				const rp = d.point.clone().addScaledVector( t1, Math.sin( a ) * R * RING ).addScaledVector( t2, Math.cos( a ) * R * RING );
				const r = sample( toWorld( rp ), flip );
				if ( r === null ) continue;
				result.ring ++;
				if ( ! r ) result.ringOk ++; else bad ++;

			}

		}

		if ( bad && ! result.worstPose ) result.worstPose = k;
		result.poses ++;

	}

	rt.dispose();
	deformer.reset();
	root.position.set( 1.05, 0, 0 ); root.rotation.y = 0;
	result.maxDeform = + result.maxDeform.toFixed( 3 );
	result.pass = result.centres > 0 && result.centresOk === result.centres && result.ringOk === result.ring;
	result.boundMm = Math.round( R * ( RING - 1 ) * 1000 );
	log( `attach: ${ JSON.stringify( result ) }` );
	P.pause( false );
	return result;

}
