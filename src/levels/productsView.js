// Draws the goods of levels/products.js in three shapes: cartons, cans and
// bottles. One instanced mesh per shape, so three draw calls for the whole
// shop. A row of a shelf holds one shape (the pack's `row`), as a real
// shelf holds one product. A pack's colour comes from its hue, darker than
// full; the shader adds a paler label, and a dark cap on a bottle.
// On its shelf a pack is drawn `OUT` proud of where the data has it, so a
// round one shows its roundness in front of the shelf's face; the boards
// under it are drawn by levels/dress.js. Once it falls it is drawn where it is.
// Packs on a shelf are placed once; the frame only moves the ones that fell.
// Paint on a pack (products.js `tint`, `paint`) shows as its colour drawn toward the ball's.
// Event bus: none. The runtime calls update() after products.step().

import * as THREE from 'three/webgpu';
import { float, positionGeometry, smoothstep, abs, mix, step } from 'three/tsl';
import { packRGB } from './products.js';

/** How far a pack on its shelf is drawn in front of its place in the data, m. dress.js makes the boards this deep. */
export const OUT = 0.07;
const SHAPES = [ 'carton', 'can', 'bottle' ];
// A pack's shape: one per row of a shelf side, from its shelf's name, its side and its row.
const shapeOf = ( k ) => {

	if ( k.bay ) return 0;
	let h = Math.imul( k.row + 1, 0x9e3779b1 ) ^ ( k.side > 0 ? 0x85ebca6b : 0 );
	for ( let i = 0; i < k.shelf.length; i ++ ) h = Math.imul( h ^ k.shelf.charCodeAt( i ), 0x45d9f3b );
	h ^= h >>> 15; h = Math.imul( h, 0x2c1b3c6d ); h ^= h >>> 13;
	return ( h >>> 0 ) % 3;

};

function geometries() {

	// Unit sized: 1 deep (x), 1 tall (y), 1 wide (z), centred. A bottle: body, shoulder, neck, cap.
	const profile = [ [ 0.0, - 0.5 ], [ 0.46, - 0.5 ], [ 0.5, - 0.46 ], [ 0.5, 0.12 ], [ 0.2, 0.3 ], [ 0.17, 0.4 ], [ 0.2, 0.41 ], [ 0.2, 0.5 ], [ 0, 0.5 ] ].map( ( [ r, y ] ) => new THREE.Vector2( r, y ) );
	return { carton: new THREE.BoxGeometry( 1, 1, 1 ), can: new THREE.CylinderGeometry( 0.5, 0.5, 1, 10 ), bottle: new THREE.LatheGeometry( profile, 10 ) };

}

function material( shape ) {

	const mat = new THREE.MeshStandardNodeMaterial( { roughness: shape === 'carton' ? 0.6 : 0.3, metalness: shape === 'can' ? 0.15 : 0 } );
	// The instance colour multiplies this. y runs from -0.5 (the foot) to 0.5. positionGeometry: the unit
	// shape before its instance matrix (positionLocal is already moved by it).
	const y = positionGeometry.y;
	if ( shape === 'carton' ) {

		// A pale panel on the faces, a darker strip at its foot.
		const panel = smoothstep( 0.34, 0.3, abs( y.sub( 0.04 ) ) ).mul( smoothstep( 0.44, 0.4, abs( positionGeometry.z ) ) );
		mat.colorNode = mix( float( 1 ), float( 1.9 ), panel ).mul( mix( float( 1 ), float( 0.55 ), step( y, - 0.36 ) ) ).toVec3();

	} else if ( shape === 'can' ) {

		// A paper label round the middle, bare metal rims.
		const label = smoothstep( 0.4, 0.37, abs( y ) );
		mat.colorNode = mix( float( 2.4 ), mix( float( 1 ), float( 1.8 ), smoothstep( 0.16, 0.13, abs( y ) ) ), label ).toVec3();

	} else {

		// A label round the body, a dark cap.
		const label = smoothstep( 0.2, 0.17, abs( y.add( 0.18 ) ) );
		mat.colorNode = mix( float( 0.85 ), float( 2.0 ), label ).mul( mix( float( 1 ), float( 0.25 ), step( 0.4, y ) ) ).toVec3();

	}

	return mat;

}

export function createProductsView( { scene, products } ) {

	const { packs } = products, geo = geometries();
	const of = packs.map( shapeOf ), count = [ 0, 0, 0 ], slot = of.map( ( s ) => count[ s ] ++ );
	const meshes = SHAPES.map( ( shape, i ) => {

		const mesh = new THREE.InstancedMesh( geo[ shape ], material( shape ), Math.max( 1, count[ i ] ) );
		mesh.count = count[ i ];
		mesh.name = `products_${ shape }`;
		mesh.castShadow = mesh.receiveShadow = true;
		mesh.frustumCulled = false;
		mesh.instanceMatrix.setUsage( THREE.DynamicDrawUsage );
		scene.add( mesh );
		return mesh;

	} );
	const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), c2 = new THREE.Color();
	const colour = ( k ) => meshes[ of[ k.id ] ].setColorAt( slot[ k.id ], c.setRGB( ...packRGB( k ) ).lerp( c2.set( k.tint ), k.paint ) );

	const place = ( k ) => {

		const shape = of[ k.id ], out = k.state === 'shelf' ? OUT : 0;
		e.set( k.rx, k.yaw + k.ry, k.rz, 'YXZ' );
		p.set( k.x + k.normal.x * out, k.y, k.z + k.normal.z * out );
		if ( shape === 0 ) s.set( ...k.size );
		else {

			// Round: as wide as the pack, no deeper than its place, its front where a carton's would be.
			const dia = Math.min( k.size[ 0 ], k.size[ 2 ] ), back = k.state === 'shelf' ? ( k.size[ 0 ] - dia ) / 2 : 0;
			p.x += k.normal.x * back; p.z += k.normal.z * back;
			s.set( dia, k.size[ 1 ], dia );

		}

		meshes[ shape ].setMatrixAt( slot[ k.id ], m4.compose( p, q.setFromEuler( e ), s ) );

	};

	for ( const k of packs ) {

		place( k );
		colour( k );

	}

	let moving = false;

	return {

		meshes,

		/** One frame: the packs that fell move. `all`: place every pack again (a new round). */
		update( all = false ) {

			if ( products.dirty.length ) {

				for ( const k of products.dirty ) colour( k );
				products.dirty.length = 0;
				for ( const m of meshes ) if ( m.instanceColor ) m.instanceColor.needsUpdate = true;

			}

			// Packs put back on their shelf: placed once, where they stood.
			if ( products.returned.length ) {

				for ( const k of products.returned ) place( k );
				products.returned.length = 0;
				for ( const m of meshes ) m.instanceMatrix.needsUpdate = true;

			}

			if ( ! all && ! products.loose && ! moving ) return;
			for ( const k of packs ) if ( all || k.state !== 'shelf' ) place( k );
			for ( const m of meshes ) m.instanceMatrix.needsUpdate = true;
			moving = products.loose > 0; // one more pass after the last one comes to rest

		},

		dispose() { for ( const m of meshes ) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } },

	};

}
