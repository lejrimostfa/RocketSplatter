// The supermarket's runtime (levels/registry.js): its tiled floor, its
// blocks (levels/blocks.js) and the goods on its shelves, which a ball
// knocks off and a crawling body pushes out of a crawl bay
// (levels/products.js, productsView.js). Under its roof the light comes
// from the skylights (a pane of glass every 2 m, between metal bars, levels/skylights.js) and from ceiling lights:
// a strip over each aisle, and one even fill for the lot (real lights per strip would cost too much).
// A pane breaks under a ball or a body that lands on it: shards, a sound (glassBroken), a hole to drop through.
// Its site is
// levels/supermarket/site.js; its staff and shoppers come through
// levels/life.js. Hooks: see levels/registry.js.
// The goods that fell are in the way (levels/productsFloor.js): a ball breaks
// on one and paints it, a body that walks into them kicks them off, and
// they are heard when they strike the floor.
// A run of shelves can be pushed over, and falls like a domino on the next (levels/toppleWire.js): the staff
// stand it up and put its goods back.
// Bus: listens to paintballImpact (a ball broke on a shelf, or on a pack on
// the floor; levels/skylights.js: on a pane) and footstep (skylights.js: a landing on a pane), and emits
// glassBroken (skylights.js), propBroken { colliderId, point, kind: 'products', count }
// and goodsFell { point, count, speed } (packs struck the floor: audio/mixMove.js).

import * as THREE from 'three/webgpu';
import { float, vec3, abs, fract, max, mix, step, smoothstep } from 'three/tsl';
import { valueNoise } from 'infinitex/src/core/hash.js';
import { AISLES, BUILDING, CEILING } from '../supermarket/site.js';
import { createSkylights } from '../skylights.js';
import { createBlocks } from '../blocks.js';
import { loadModels, createBlockModels } from '../models.js';
import { createProducts, packRGB, shoveBy } from '../products.js';
import { createProductsView } from '../productsView.js';
import { createGoodsFloor, GOODS } from '../productsFloor.js';
import { createToppleWire } from '../toppleWire.js';
import { mulberry32 } from '../../sim/rng.js';

// Pale polished tiles, 60 cm, with grey joints.
const FLOOR = { family: 'stone', mode: 'concrete', intent: 'polished pale floor tiles of a supermarket', color: '#cfccc4', color2: '#bdb9b0', color3: '#dedad2', color4: '#b2aea5', bubbles: 0.05, aggregate: 0.2, formwork: 0, polish: 0.6, roughness: 0.35 };
const TILE = 0.6;
// A pack that spills leaves a small splat of its colour on the floor.
const SPILL = { speed: 30, scale: 0.45 };
// The sound of packs on the floor: at most one event per `every` seconds.
const CLATTER = { every: 0.07 };
// The ceiling lights: what the strips look like, and the fill they stand for.
const LAMPS = { color: 0xfff3e0, glow: 2.2, fill: 0.55, width: 0.25, length: 18 };


export function createRuntime() {

	const rng = mulberry32( 61 );
	let products = null, view = null, marks = null, seed = 1, bodies = [], bus = null, floor = null, world = null, shapes = null, quiet = 0, dress = null, blocks = null, topple = null, sky = null;
	const walkers = []; // the staff and the shoppers, with where each stood a frame ago: they kick the goods too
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

		async props( { scene, painter, colliders, props } ) {

			// Outdoors, the cars, the truck and the containers are models, and the building and the fence are dressed
			// (levels/models.js). What did not load is drawn as a block.
			const models = createBlockModels( { scene, painter, colliders, models: await loadModels( [ 'car', 'truck', 'container', 'facade', 'fence' ] ), statics: [ 'facade', 'fence' ] } );
			const drawn = createBlocks( { scene, painter, colliders, skip: models.kinds } );
			dress = drawn.dress; blocks = colliders;
			Object.assign( props.paintables, drawn.paintables, models.paintables );
			// A strip light under the roof over each aisle that has no skylight, and the fill.
			const lamp = new THREE.MeshStandardNodeMaterial( { color: 0x202020, emissive: LAMPS.color, emissiveIntensity: LAMPS.glow } );
			const strip = new THREE.BoxGeometry( LAMPS.width, 0.06, LAMPS.length );
			for ( const x of AISLES.lit ) for ( const z of [ - 10, 10 ] ) { const m = new THREE.Mesh( strip, lamp ); m.position.set( x, CEILING - 0.05, z ); m.name = 'lamp'; scene.add( m ); }
			sky = createSkylights( { scene, colliders, rng: mulberry32( 29 ) } );
			const fill = new THREE.AmbientLight( LAMPS.color, LAMPS.fill );
			fill.name = 'ceilingFill';
			scene.add( fill );
			products = createProducts( { colliders, rng: mulberry32( 17 ) } );
			view = createProductsView( { scene, products } );

		},

		players( { bus: b, marks: m, players, world: w } ) {

			marks = m; bodies = players; bus = b; world = w;
			floor = createGoodsFloor( { products } );
			topple = createToppleWire( { bus, colliders: blocks, products, dress, bodies: players, rng } );
			sky.wire( { bus, world } );
			bus.on( 'paintballImpact', ( e ) => {

				if ( e.outcome !== 'break' ) return;
				// On a pack that lies on the floor: it takes the paint and is knocked away.
				if ( e.playerId === GOODS ) { floor.hit( e.segment, e.color, e.velocity, rng ); return; }
				if ( ! e.colliderId ) return;
				const fell = products.burst( e.colliderId, e.point, rng, e.color, e.velocity );
				if ( fell.length ) bus.emit( 'propBroken', { colliderId: e.colliderId, point: e.point, kind: 'products', count: fell.length } );

			} );
			return { products, topple };

		},

		// The staff and the shoppers (levels/life.js): they kick what lies in their way, as the players do.
		life( life ) {

			topple.life( life );
			for ( const m of life.staff?.members ?? [] ) walkers.push( { at: () => m.player.mover.state.pos, was: null, vel: { x: 0, z: 0 } } );
			for ( const a of life.crowd?.agents ?? [] ) walkers.push( { at: () => a, was: null, vel: { x: 0, z: 0 } } );

		},

		newRound() { topple.reset(); products.reset(); view.update( true ); sky.reset(); },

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

		update( dt, live ) {

			// Shelves pushed over, falling, lying, and the staff at work on them. Glass that falls.
			topple.update( dt, live );
			sky.update( dt );

			// A prone body pushes the goods of a full crawl bay out of its way: at its chest and half a metre ahead.
			for ( const p of bodies ) {

				const s = p.mover.state, n = shoveBy( products, s, rng );
				if ( n ) bus.emit( 'propBroken', { colliderId: null, point: { x: s.pos.x, y: 0.2, z: s.pos.z }, kind: 'products', count: n, byId: p.id } );

			}

			// Whoever walks into the goods on the floor kicks them along.
			if ( products.fallen.length ) for ( const p of bodies ) { const s = p.mover.state; if ( s.mode === 'ground' ) floor.kick( s.pos, s.vel, rng ); }
			for ( const k of walkers ) {

				const at = k.at();
				if ( at && k.was && dt > 0 && products.fallen.length ) { k.vel.x = ( at.x - k.was.x ) / dt; k.vel.z = ( at.z - k.was.z ) / dt; floor.kick( at, k.vel, rng ); }
				k.was = at ? { x: at.x, z: at.z } : null;

			}

			for ( const k of products.step( dt, rng ) ) {

				marks.stampImpact( { point: { x: k.x, y: 0, z: k.z }, normal: { x: 0, y: 1, z: 0 }, velocity: { x: k.vx, y: - 3, z: k.vz }, speed: SPILL.speed, outcome: 'break', colliderId: 'ground', surface: 'stone', color: hex( k ), seed: seed ++, scale: SPILL.scale } );

			}

			// Packs that struck the floor are heard: one event for the lot, where the hardest landed.
			quiet -= dt;
			if ( products.landed.length && quiet <= 0 ) {

				const k = products.landed.reduce( ( a, b ) => ( b.struck > a.struck ? b : a ) );
				bus.emit( 'goodsFell', { point: { x: k.x, y: 0.1, z: k.z }, count: products.landed.length, speed: k.struck } );
				quiet = CLATTER.every;

			}

			// A ball breaks on what lies on the floor: the world has their shapes, set again when the set changes.
			const caps = floor.shapes();
			if ( caps !== shapes ) { shapes = caps; world.setPlayerShape( GOODS, caps.length ? caps : null ); }
			view.update();

		},

	};

}
