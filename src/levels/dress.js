// Dresses the blocks of a block level (kit.js) with the small parts a plain
// box cannot show. Drawn only: no collider, no paint layer. The block under
// each part still stops the bodies and the balls and takes the paint.
//   ladder   two rails and a rung every 28 cm, instead of a plank
//   wheel    a tyre and a hub, instead of a box
//   shelf    the whole rack (levels/rack.js rackParts: base, a board under each row, top, four posts),
//            open from one aisle to the next. Each board runs out as deep as the goods stand proud
//            (productsView.js OUT), with a white price rail on its edge. No block is drawn under it.
//   till     a belt, a screen on a post, a card reader
//   freezer, deli   a white rim round the top, a dark plinth
//   pallet   a wooden pallet under the load, two straps round it
//   car      bumpers and mirrors (its windows and lights are painted on
//            the block itself: blocks.js, look 'car')
//   ductVent a vent in a duct's floor: its frame and flat bars (kit.js grilleParts), the parts a ball meets
// All the straight parts are one instanced box and all the wheels one
// instanced cylinder: two draw calls for a level, two shaders.
// pose( colliderId, { px, py, angle } ) turns every part of one block about the line along z through
// ( px, py ), by `angle` radians: a run of shelves tipping over (levels/topple.js). null: as built.
// Event bus: none. blocks.js calls it with the level's colliders.

import * as THREE from 'three/webgpu';
import { BLOCKS, grilleParts } from './kit.js';
import { PRODUCTS_DEFAULTS as GOODS } from './products.js';
import { OUT } from './productsView.js';
import { rackParts } from './rack.js';

const POST_PROUD = 0.003; // m, a rack's post out of the faces of its boards, top, base and underside
const C = { vent: 0x5b6165, rail: 0xb9a548, rung: 0x8f8038, board: 0xb4b8bc, price: 0xf2f0e8, belt: 0x16171a, screen: 0x0d1014, post: 0x70757c, rim: 0xf4f5f6, plinth: 0x2a2d31, wood: 0xa8824f, strap: 0x1b1b1b, bumper: 0x1c1d20, tyre: 0x121212, hub: 0x9a9da3 };

export function createDress( { scene, colliders, skip = null } ) {

	const bars = [], wheels = [];
	/** A box of size ( w, h, d ) at ( lx, y, lz ) in the frame of block c: x across, z along, y from the floor under it. */
	const bar = ( c, lx, y, lz, w, h, d, color ) => bars.push( { c, lx, y, lz, w, h, d, color } );

	for ( const c of colliders ) {

		if ( c.kind !== 'block' ) continue;
		const k = BLOCKS[ c.block ], [ w, h, d ] = c.size, hx = w / 2, hz = d / 2, top = h;
		if ( c.block === 'ladder' ) {

			for ( const s of [ - 1, 1 ] ) bar( c, s * ( hx - 0.02 ), h / 2, 0, 0.04, h, 0.05, C.rail );
			for ( let y = 0.28; y < h - 0.1; y += 0.28 ) bar( c, 0, y, 0, w - 0.08, 0.03, 0.03, C.rung );

		} else if ( c.block === 'wheel' ) wheels.push( c );
		else if ( k.grille ) for ( const [ x0, y0, z0, x1, y1, z1 ] of grilleParts( c ) ) bar( c, ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, ( z0 + z1 ) / 2, x1 - x0, y1 - y0, z1 - z0, C.vent );
		else if ( k.goods ) {

			// The rack's own parts, as a ball meets them. A board (thin, not a post) runs out under the goods' fronts.
			const deep = OUT + GOODS.proud + 0.015;
			for ( const [ x0, y0, z0, x1, y1, z1 ] of rackParts( c, GOODS ) ) {

				// A post stands POST_PROUD out of the rack's sides, top and underside. The boards, the top and the base end
				// on its faces, a raised rack's underside is level with the next rack's board, and two faces in one plane
				// flicker as the depth test picks one or the other.
				const board = y1 - y0 < 0.1 && x1 - x0 > w - 0.01 && y1 < h - 1e-6, post = x1 - x0 < 0.1, more = board ? 2 * deep : post ? 2 * POST_PROUD : 0;
				bar( c, ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, ( z0 + z1 ) / 2, x1 - x0 + more, y1 - y0 + ( post ? 2 * POST_PROUD : 0 ), z1 - z0 + ( post ? 2 * POST_PROUD : 0 ), post ? C.post : y1 - y0 > 0.1 ? C.plinth : C.board );
				if ( board ) for ( const s of [ - 1, 1 ] ) bar( c, s * ( hx + deep + 0.003 ), y0 + 0.005, 0, 0.006, 0.04, d, C.price );

			}

		} else if ( c.block === 'till' ) {

			// Long along Z: the belt on the customer's half, the screen at the far end.
			bar( c, 0, top + 0.008, - d * 0.14, w * 0.62, 0.016, d * 0.62, C.belt );
			bar( c, - hx + 0.1, top + 0.2, hz - 0.22, 0.04, 0.4, 0.04, C.post );
			bar( c, - hx + 0.1, top + 0.5, hz - 0.22, 0.05, 0.26, 0.36, C.screen );
			bar( c, hx - 0.12, top + 0.05, hz - 0.3, 0.1, 0.1, 0.16, C.screen );
			bar( c, 0, 0.05, 0, w + 0.02, 0.1, d + 0.02, C.plinth );

		} else if ( c.block === 'freezer' || c.block === 'deli' ) {

			for ( const s of [ - 1, 1 ] ) {

				bar( c, s * ( hx - 0.03 ), top + 0.005, 0, 0.08, 0.05, d + 0.02, C.rim );
				bar( c, 0, top + 0.005, s * ( hz - 0.03 ), w + 0.02, 0.05, 0.08, C.rim );

			}

			bar( c, 0, 0.06, 0, w + 0.02, 0.12, d + 0.02, C.plinth );

		} else if ( c.block === 'pallet' ) {

			// The pallet shows round the foot of its load: two decks and three feet a side.
			for ( const y of [ 0.012, 0.132 ] ) bar( c, 0, y, 0, w + 0.05, 0.024, d + 0.05, C.wood );
			for ( const s of [ - 1, 1 ] ) for ( const t of [ - 1, 0, 1 ] ) bar( c, t * ( hx - 0.05 ), 0.072, s * ( hz - 0.03 ), 0.12, 0.096, 0.1, C.wood );
			for ( const t of [ - 0.25, 0.25 ] ) { bar( c, t * w, h / 2 + 0.08, 0, 0.035, h - 0.15, d + 0.012, C.strap ); bar( c, t * w, top + 0.004, 0, 0.035, 0.008, d + 0.012, C.strap ); }

		} else if ( c.block === 'car' && ! skip?.has( 'car' ) ) { // a car drawn as a model has its own bumpers and mirrors

			for ( const s of [ - 1, 1 ] ) {

				bar( c, 0, 0.16, s * ( hz + 0.02 ), w - 0.1, 0.16, 0.1, C.bumper );
				bar( c, s * ( hx + 0.06 ), h * 0.56, hz * 0.42, 0.12, 0.09, 0.06, C.bumper );

			}

		}

	}

	const group = new THREE.Group();
	group.name = 'dress';
	const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
	const instanced = ( geometry, material, n, name ) => {

		const mesh = new THREE.InstancedMesh( geometry, material, Math.max( 1, n ) );
		mesh.count = n; mesh.name = name; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
		group.add( mesh );
		return mesh;

	};

	const boxes = instanced( new THREE.BoxGeometry( 1, 1, 1 ), new THREE.MeshStandardNodeMaterial( { roughness: 0.6 } ), bars.length, 'dressBars' );
	// Each bar as built, and the bars of each block: a block that tips takes its bars with it.
	const built = [], ofBlock = new Map();
	bars.forEach( ( b, i ) => {

		const c = b.c, cos = Math.cos( c.yaw ), sin = Math.sin( c.yaw ), under = c.center.y - c.half.y;
		p.set( c.center.x + b.lx * cos + b.lz * sin, under + b.y, c.center.z - b.lx * sin + b.lz * cos );
		built.push( new THREE.Matrix4().compose( p, q.setFromEuler( e.set( 0, c.yaw, 0 ) ), s.set( b.w, b.h, b.d ) ) );
		boxes.setMatrixAt( i, built[ i ] );
		boxes.setColorAt( i, col.set( b.color ) );
		if ( ! ofBlock.has( c.id ) ) ofBlock.set( c.id, [] );
		ofBlock.get( c.id ).push( i );

	} );
	const turn = new THREE.Matrix4(), back = new THREE.Matrix4();
	function pose( colliderId, at ) {

		const list = ofBlock.get( colliderId );
		if ( ! list ) return;
		if ( at ) turn.makeTranslation( at.px, at.py, 0 ).multiply( m4.makeRotationZ( at.angle ) ).multiply( back.makeTranslation( - at.px, - at.py, 0 ) );
		for ( const i of list ) boxes.setMatrixAt( i, at ? m4.multiplyMatrices( turn, built[ i ] ) : built[ i ] );
		boxes.instanceMatrix.needsUpdate = true;

	}

	// A wheel: its axle along the shorter side of its block (across a car, which is long in Z; across the truck, long in X).
	// The tyre, and a hub a little wider and smaller.
	const round = new THREE.CylinderGeometry( 0.5, 0.5, 1, 18 ).rotateZ( Math.PI / 2 );
	const tyres = instanced( round, new THREE.MeshStandardNodeMaterial( { roughness: 0.85 } ), wheels.length * 2, 'dressWheels' );
	wheels.forEach( ( c, i ) => {

		const turned = c.size[ 0 ] > c.size[ 2 ], wide = turned ? c.size[ 2 ] : c.size[ 0 ], dia = Math.min( c.size[ 1 ], turned ? c.size[ 0 ] : c.size[ 2 ] );
		q.setFromEuler( e.set( 0, c.yaw + ( turned ? Math.PI / 2 : 0 ), 0 ) );
		p.set( c.center.x, c.center.y, c.center.z );
		tyres.setMatrixAt( i * 2, m4.compose( p, q, s.set( wide, dia, dia ) ) );
		tyres.setColorAt( i * 2, col.set( C.tyre ) );
		tyres.setMatrixAt( i * 2 + 1, m4.compose( p, q, s.set( wide + 0.02, dia * 0.55, dia * 0.55 ) ) );
		tyres.setColorAt( i * 2 + 1, col.set( C.hub ) );

	} );

	scene.add( group );
	return { group, pose, dispose() { group.removeFromParent(); for ( const m of [ boxes, tyres ] ) { m.geometry.dispose(); m.material.dispose(); } } };

}
