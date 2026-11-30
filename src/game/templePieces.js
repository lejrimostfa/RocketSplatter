// Small pieces of the temple's picture (templeView.js): the pool's ledge
// and the paintable that stands for every collider of a room. Event bus: none.

import * as THREE from 'three/webgpu';
import { merge, surface } from 'infinitex/demo/thermes/building.js';
import { POOL_LEDGE } from './temple.js';

// The ledge round the inside of the pool: its top and its face down to the pool's floor.
export function poolLedge() {

	const { inner: r0, outer: r1, top } = POOL_LEDGE, floor = - 1.2, ring = ( u, r ) => [ r * Math.sin( u * 2 * Math.PI ), r * Math.cos( u * 2 * Math.PI ) ];
	const g = [
		surface( 128, 2, ( u, v ) => { const [ x, z ] = ring( u, r0 + ( r1 - r0 ) * v ); return new THREE.Vector3( x, top, z ); }, { face: new THREE.Vector3( 0, 100, 0 ) } ),
		surface( 128, 2, ( u, v ) => { const [ x, z ] = ring( u, r0 ); return new THREE.Vector3( x, floor + ( top - floor ) * v, z ); }, { face: new THREE.Vector3( 0, - 0.9, 0 ) } ),
	];
	return merge( g );

}

// The paintable behind a room's colliders: it casts against every painted
// part of the room and keeps the one met first. marks.js then reads its
// layer and mesh, and calls splat(), right after castWorld().
export function roomPaintable( list ) {

	let last = list[ 0 ];
	return {
		name: 'room', surface: 'stone', deformer: null,
		get layer() { return last.layer; },
		get mesh() { return last.mesh; },
		castWorld( a, b ) {

			let best = null;
			for ( const p of list ) { const h = p.castWorld( a, b ); if ( h && ( ! best || h.t < best.t ) ) best = h; }
			if ( best ) last = best.paintable;
			return best;

		},
		toLocalDir( d, out ) { return last.toLocalDir( d, out ); },
		splat( o ) { return last.splat( o ); },
	};

}
