// Small pieces of the temple's picture (templeView.js): the pool's ledge,
// a part's floor split from its walls, and the paintable that stands for
// every collider of a room. Event bus: none.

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

// The triangles of a part that lie on the floor (flat, at y 0), apart from the rest.
export function splitFloor( geometry ) {

	const P = geometry.attributes.position, idx = geometry.index.array, floor = [], rest = [];
	const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
	for ( let t = 0; t < idx.length; t += 3 ) {

		a.fromBufferAttribute( P, idx[ t ] ); b.fromBufferAttribute( P, idx[ t + 1 ] ); c.fromBufferAttribute( P, idx[ t + 2 ] );
		n.subVectors( b, a ).cross( c.clone().sub( a ) ).normalize();
		( Math.max( a.y, b.y, c.y ) < 0.02 && Math.abs( n.y ) > 0.9 ? floor : rest ).push( idx[ t ], idx[ t + 1 ], idx[ t + 2 ] );

	}

	const part = ( list ) => { const g = geometry.clone(); g.setIndex( list ); return g; };
	return { floor: part( floor ), rest: part( rest ) };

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
