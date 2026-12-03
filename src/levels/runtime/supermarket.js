// The supermarket's runtime (levels/registry.js): its tiled floor, its
// blocks (levels/blocks.js) and the goods on its shelves, which a ball
// knocks off and a crawling body pushes out of a crawl bay
// (levels/products.js, productsView.js). Under its roof the light comes
// from the skylights and from ceiling lights: a strip over each aisle, and
// one even fill for the lot (real lights per strip would cost too much).
// Its site is
// levels/supermarket/site.js; its staff and shoppers come through
// levels/life.js. Hooks: see levels/registry.js.
// Bus: listens to paintballImpact (a ball broke on a shelf) and emits
// propBroken { colliderId, point, kind: 'products', count }.

import * as THREE from 'three/webgpu';
import { float, vec3, abs, fract, max, mix, step, smoothstep } from 'three/tsl';
import { valueNoise } from 'infinitex/src/core/hash.js';
import { AISLES, BUILDING, CEILING } from '../supermarket/site.js';
import { createBlocks } from '../blocks.js';
import { createProducts, packRGB } from '../products.js';
import { createProductsView } from '../productsView.js';
import { mulberry32 } from '../../sim/rng.js';

// Pale polished tiles, 60 cm, with grey joints.
const FLOOR = { family: 'stone', mode: 'concrete', intent: 'polished pale floor tiles of a supermarket', color: '#cfccc4', color2: '#bdb9b0', color3: '#dedad2', color4: '#b2aea5', bubbles: 0.05, aggregate: 0.2, formwork: 0, polish: 0.6, roughness: 0.35 };
const TILE = 0.6;
// A pack that spills leaves a small splat of its colour on the floor.
const SPILL = { speed: 30, scale: 0.45 };
// The ceiling lights: what the strips look like, and the fill they stand for.
const LAMPS = { color: 0xfff3e0, glow: 2.2, fill: 0.55, width: 0.25, length: 18 };

export function createRuntime() {

	const rng = mulberry32( 61 );
	let products = null, view = null, marks = null, seed = 1, bodies = [], bus = null;
	const ahead = { x: 0, z: 0 }, way = { x: 0, z: 0 };
	const hex = ( k ) => packRGB( k ).reduce( ( n, v ) => n * 256 + Math.round( Math.min( 1, v ) * 255 ), 0 );

	return {

		picture() {

			return { groundSite: {
				matter: FLOOR, profile: 'concrete', dense: [ 0, 0 ], mask: () => float( 1 ),
				finish( m, p ) {

					const f = abs( fract( p.div( TILE ) ).sub( 0.5 ) ), joint = smoothstep( 0.485, 0.495, max( f.x, f.y ) );
					// Outside the building: asphalt, dark and rough, no tiles. p is world ( x, z ).
					const out = max( step( BUILDING.halfX, abs( p.x ) ), step( BUILDING.halfZ, abs( p.y ) ) );
					const asphalt = vec3( 0.045, 0.045, 0.05 ).mul( valueNoise( p.mul( 14 ) ).mul( 0.5 ).add( 0.75 ) ).mul( valueNoise( p.mul( 0.6 ) ).mul( 0.3 ).add( 0.85 ) );
					m.colorNode = mix( m.colorNode.mul( joint.mul( - 0.35 ).add( 1 ) ), asphalt, out );
					m.roughnessNode = mix( m.roughnessNode, float( 0.92 ), out );

				},
			} };

		},

		props( { scene, painter, colliders, props } ) {

			Object.assign( props.paintables, createBlocks( { scene, painter, colliders } ).paintables );
			// A strip light under the roof over each aisle that has no skylight, and the fill.
			const lamp = new THREE.MeshStandardNodeMaterial( { color: 0x202020, emissive: LAMPS.color, emissiveIntensity: LAMPS.glow } );
			const strip = new THREE.BoxGeometry( LAMPS.width, 0.06, LAMPS.length );
			for ( const x of AISLES.lit ) for ( const z of [ - 10, 10 ] ) { const m = new THREE.Mesh( strip, lamp ); m.position.set( x, CEILING - 0.05, z ); m.name = 'lamp'; scene.add( m ); }
			const fill = new THREE.AmbientLight( LAMPS.color, LAMPS.fill );
			fill.name = 'ceilingFill';
			scene.add( fill );
			products = createProducts( { colliders, rng: mulberry32( 17 ) } );
			view = createProductsView( { scene, products } );

		},

		players( { bus: b, marks: m, players } ) {

			marks = m; bodies = players; bus = b;
			bus.on( 'paintballImpact', ( e ) => {

				if ( e.outcome !== 'break' || ! e.colliderId ) return;
				const fell = products.burst( e.colliderId, e.point, rng );
				if ( fell.length ) bus.emit( 'propBroken', { colliderId: e.colliderId, point: e.point, kind: 'products', count: fell.length } );

			} );
			return { products };

		},

		newRound() { products.reset(); view.update( true ); },

		// Behind the curtain: draw one frame with nothing culled, so every shader of the level is compiled and every
		// texture is on the GPU before play. Without it each block froze the picture the first time it came into view.
		async warm( camera, { step, scene, post } ) {

			await step( 'Warming the shop' );
			const culled = [];
			scene.traverse( ( o ) => { if ( o.isMesh && o.frustumCulled ) { o.frustumCulled = false; culled.push( o ); } } );
			post.render( 0 );
			post.render( 0 );
			for ( const o of culled ) o.frustumCulled = true;

		},

		update( dt ) {

			// A prone body pushes the goods of a full crawl bay out of its way: at its chest and half a metre ahead.
			for ( const p of bodies ) {

				const s = p.mover.state;
				if ( s.posture !== 'prone' || ! ( s.speed > 0.1 ) ) continue;
				way.x = s.vel.x / s.speed; way.z = s.vel.z / s.speed;
				ahead.x = s.pos.x + way.x * 0.5; ahead.z = s.pos.z + way.z * 0.5;
				const n = products.shove( s.pos, way, rng ).length + products.shove( ahead, way, rng ).length;
				if ( n ) bus.emit( 'propBroken', { colliderId: null, point: { x: ahead.x, y: 0.2, z: ahead.z }, kind: 'products', count: n, byId: p.id } );

			}

			for ( const k of products.step( dt, rng ) ) {

				marks.stampImpact( { point: { x: k.x, y: 0, z: k.z }, normal: { x: 0, y: 1, z: 0 }, velocity: { x: k.vx, y: - 3, z: k.vz }, speed: SPILL.speed, outcome: 'break', colliderId: 'ground', surface: 'stone', color: hex( k ), seed: seed ++, scale: SPILL.scale } );

			}

			view.update();

		},

	};

}
