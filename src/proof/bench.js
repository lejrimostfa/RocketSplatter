// Measurements of the technical proof. Everything here runs in the page and
// returns plain numbers, so a headless driver can read them.
//   frame   GPU wall time of one frame, with and without the paint layer,
//           empty and after hundreds of impacts, near and far
//   stamp   cost of drawing one deposit
//   memory  what the layers hold, and what grows when impacts pile up

import * as THREE from 'three/webgpu';
import { measureFrame } from '../render/stage.js';
import { splatSpec } from '../paint/stamp.js';
import { mulberry32 } from '../sim/rng.js';

const PALETTE = [ '#f7d21e', '#ff5a1f', '#e8368f', '#39c24a', '#2f8cff', '#f2f2ee' ];

// Stamps straight on the rest surfaces, no flight: the load generator.
export function sprayRandom( P, count, seed = 11 ) {

	const rnd = mulberry32( seed );
	const { panel, bunker } = P.targets;
	for ( let i = 0; i < count; i ++ ) {

		const color = new THREE.Color( PALETTE[ Math.floor( rnd() * PALETTE.length ) ] );
		const tilt = new THREE.Vector3( rnd() - 0.5, rnd() - 0.5, rnd() - 0.5 ).multiplyScalar( 1.2 );
		if ( i % 2 === 0 ) {

			const point = new THREE.Vector3( ( rnd() - 0.5 ) * 1.1, ( rnd() - 0.5 ) * 1.1, 0.009 );
			const normal = new THREE.Vector3( 0, 0, 1 );
			P.painter.enqueue( panel.layer, splatSpec( { point, normal, dir: normal.clone().negate().add( tilt ), speed: 40 + rnd() * 50, seed: i + 1, color, profile: { absorb: 0.45 } } ) );

		} else {

			const th = rnd() * Math.PI * 2, y = 0.2 + rnd() * 0.95;
			const normal = new THREE.Vector3( Math.sin( th ), 0, Math.cos( th ) );
			const point = normal.clone().multiplyScalar( 0.55 ).setY( y );
			P.painter.enqueue( bunker.layer, splatSpec( { point, normal, dir: normal.clone().negate().add( tilt ), speed: 40 + rnd() * 50, seed: i + 1, color, profile: { absorb: 0.05 } } ) );

		}

	}

}

async function drain( P ) {

	let guard = 0;
	while ( P.painter.stats().queued > 0 && guard ++ < 2000 ) P.painter.update( 0 );
	for ( let i = 0; i < 5; i ++ ) P.painter.update( 0 ); // let the mips catch up
	await P.renderer.backend.device?.queue.onSubmittedWorkDone();

}

const heap = () => ( performance.memory ? performance.memory.usedJSHeapSize : null );

export async function runBench( P, { impacts = 300, log = () => {} } = {} ) {

	const { renderer, scene, camera } = P;
	const draw = () => renderer.render( scene, camera );
	const out = { backend: P.backend, size: [ renderer.domElement.width, renderer.domElement.height ], pixelRatio: P.pixelRatio, layers: P.sizes, frame: {}, stamp: {}, memory: {} };
	P.pause( true );
	P.reset();
	for ( let i = 0; i < 12; i ++ ) draw(); // compile

	const views = { mid: [ 0, 1.25, 3.4 ], near: [ 1.05, 0.9, 0.86 ], far: [ 0, 2.2, 20 ] };
	const look = { mid: [ 0, 0.85, 0 ], near: [ 1.05, 0.9, 0 ], far: [ 0, 0.8, 0 ] };
	const measureViews = async ( key ) => {

		out.frame[ key ] = {};
		for ( const v of Object.keys( views ) ) {

			camera.position.fromArray( views[ v ] );
			camera.lookAt( ...look[ v ] );
			camera.updateMatrixWorld();
			for ( let i = 0; i < 6; i ++ ) draw();
			out.frame[ key ][ v ] = + ( await measureFrame( renderer, draw ) ).best.toFixed( 3 );

		}

		log( `${ key }: ${ JSON.stringify( out.frame[ key ] ) }` );

	};

	P.setPaintLayer( false );
	await measureViews( 'plainMaterials' );
	P.setPaintLayer( true );
	await measureViews( 'paintLayerEmpty' );

	const info0 = { ...renderer.info.memory }, heap0 = heap(), bytes0 = P.painter.stats().bytes;
	for ( let n = 0; n < impacts; n += 60 ) { sprayRandom( P, Math.min( 60, impacts - n ), 11 + n ); await drain( P ); }
	await measureViews( `paintLayerAfter${ impacts }` );

	// Cost of one stamp: both passes, mips rebuilt once per batch of six.
	const N = 120;
	sprayRandom( P, N, 99 );
	await renderer.backend.device?.queue.onSubmittedWorkDone();
	const t0 = performance.now();
	await drain( P );
	out.stamp = { count: N, msPerStamp: + ( ( performance.now() - t0 ) / N ).toFixed( 3 ), perFrameBudget: P.painter.budget.stampsPerFrame };

	// Growth: a thousand more impacts, in rounds, with the frames drawn.
	for ( let r = 0; r < 20; r ++ ) { sprayRandom( P, 50, 200 + r ); await drain( P ); draw(); }
	const stats = P.painter.stats();
	out.memory = {
		layerBytes: stats.bytes, layerBytesBefore: bytes0, layerMB: + ( stats.bytes / 1048576 ).toFixed( 1 ),
		stampsDrawn: stats.stamps, dropped: stats.dropped,
		rendererBefore: info0, rendererAfter: { ...renderer.info.memory },
		jsHeapBeforeMB: heap0 ? + ( heap0 / 1048576 ).toFixed( 1 ) : null, jsHeapAfterMB: heap() ? + ( heap() / 1048576 ).toFixed( 1 ) : null,
		objectsPerImpact: 0,
	};
	log( `memory: ${ JSON.stringify( out.memory ) }` );
	P.pause( false );
	return out;

}
