// The supermarket's runtime (levels/registry.js): its tiled floor, its
// blocks (levels/blocks.js) and the goods on its shelves, which a ball
// knocks off (levels/products.js, productsView.js). Its site is
// levels/supermarket/site.js; its staff and shoppers come through
// levels/life.js. Hooks: see levels/registry.js.
// Bus: listens to paintballImpact (a ball broke on a shelf) and emits
// propBroken { colliderId, point, kind: 'products', count }.

import { float, abs, fract, max, smoothstep } from 'three/tsl';
import { createBlocks } from '../blocks.js';
import { createProducts, packRGB } from '../products.js';
import { createProductsView } from '../productsView.js';
import { mulberry32 } from '../../sim/rng.js';

// Pale polished tiles, 60 cm, with grey joints.
const FLOOR = { family: 'stone', mode: 'concrete', intent: 'polished pale floor tiles of a supermarket', color: '#cfccc4', color2: '#bdb9b0', color3: '#dedad2', color4: '#b2aea5', bubbles: 0.05, aggregate: 0.2, formwork: 0, polish: 0.6, roughness: 0.35 };
const TILE = 0.6;
// A pack that spills leaves a small splat of its colour on the floor.
const SPILL = { speed: 30, scale: 0.45 };

export function createRuntime() {

	const rng = mulberry32( 61 );
	let products = null, view = null, marks = null, seed = 1;
	const hex = ( k ) => packRGB( k ).reduce( ( n, v ) => n * 256 + Math.round( Math.min( 1, v ) * 255 ), 0 );

	return {

		picture() {

			return { groundSite: {
				matter: FLOOR, profile: 'concrete', dense: [ 0, 0 ], mask: () => float( 1 ),
				finish( m, p ) {

					const f = abs( fract( p.div( TILE ) ).sub( 0.5 ) ), joint = smoothstep( 0.485, 0.495, max( f.x, f.y ) );
					m.colorNode = m.colorNode.mul( joint.mul( - 0.35 ).add( 1 ) );

				},
			} };

		},

		props( { scene, painter, colliders, props } ) {

			Object.assign( props.paintables, createBlocks( { scene, painter, colliders } ).paintables );
			products = createProducts( { colliders, rng: mulberry32( 17 ) } );
			view = createProductsView( { scene, products } );

		},

		players( { bus, marks: m } ) {

			marks = m;
			bus.on( 'paintballImpact', ( e ) => {

				if ( e.outcome !== 'break' || ! e.colliderId ) return;
				const fell = products.burst( e.colliderId, e.point, rng );
				if ( fell.length ) bus.emit( 'propBroken', { colliderId: e.colliderId, point: e.point, kind: 'products', count: fell.length } );

			} );
			return { products };

		},

		newRound() { products.reset(); view.update( true ); },

		update( dt ) {

			for ( const k of products.step( dt, rng ) ) {

				marks.stampImpact( { point: { x: k.x, y: 0, z: k.z }, normal: { x: 0, y: 1, z: 0 }, velocity: { x: k.vx, y: - 3, z: k.vz }, speed: SPILL.speed, outcome: 'break', colliderId: 'ground', surface: 'stone', color: hex( k ), seed: seed ++, scale: SPILL.scale } );

			}

			view.update();

		},

	};

}
