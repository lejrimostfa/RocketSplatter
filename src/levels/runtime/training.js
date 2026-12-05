// The training course's runtime (levels/registry.js): its concrete floor,
// its blocks (levels/blocks.js), and the course itself
// (levels/training/course.js), which decides when a stand is done. Here its
// decisions are shown: a gate that opens and a board that is hit sink into
// the floor. The cutouts of the stand of who to shoot get their pictures
// (levels/training/cutouts.js). The stands are data: levels/training/stands.js.
// The trench's gun is drawn by levels/training/shooterView.js. The shelf stand has goods (levels/products.js), the guard stand a guard
// (levels/staff.js, from the site's zones).
// Hooks: see levels/registry.js. The skip key (K) and the wipe (V) come in through `edges`.
// Bus: the course listens and emits (course.js). The gun's view listens to shooterFired. This file emits nothing.

import * as THREE from 'three/webgpu';
import { float, vec3, mix, step } from 'three/tsl';
import { COURSE, STRIPS, LINES } from '../training/site.js';
import { createCourse } from '../training/course.js';
import { createBlocks } from '../blocks.js';
import { dressCutouts } from '../training/cutouts.js';
import { createShooterView } from '../training/shooterView.js';
import { createProducts, shoveBy } from '../products.js';
import { createToppleWire } from '../toppleWire.js';
import { createProductsView } from '../productsView.js';
import { mulberry32 } from '../../sim/rng.js';

const FLOOR = { family: 'stone', mode: 'concrete', intent: 'smooth grey concrete of a training yard', color: '#a9a7a1', color2: '#989690', color3: '#b8b6b0', color4: '#8c8a85', bubbles: 0.1, aggregate: 0.3, formwork: 0, polish: 0.2, roughness: 0.7 };
const SINK = 9; // m/s a gate or a board goes down, and comes back

export function createRuntime() {

	const rng = mulberry32( 73 );
	let course = null, you = null, shooter = null, sceneRef = null, moving = [], products = null, view = null, life = null, dress = null, topple = null;
	return {

		picture() { return { groundSite: { matter: FLOOR, profile: 'concrete', dense: [ 0, 0 ], mask: () => float( 1 ),
			// A stand's strip of another ground, in its colour, and the firing lines. p is world ( x, z ).
			finish( m, p ) {

				for ( const g of [ ...STRIPS, ...LINES ] ) {

					const c = new THREE.Color( g.color ), on = step( g.x0, p.x ).mul( step( p.x, g.x1 ) );
					m.colorNode = mix( m.colorNode, vec3( c.r, c.g, c.b ), on );
					m.roughnessNode = mix( m.roughnessNode, float( 0.95 ), on );

				}

			},
		} }; },

		props( { scene, painter, colliders, props } ) {

			sceneRef = scene;
			const blocks = createBlocks( { scene, painter, colliders } );
			Object.assign( props.paintables, blocks.paintables );
			dress = blocks.dress;
			// The gates and the boards: each mesh follows its collider, which the course moves.
			dressCutouts( { cutouts: COURSE.stands.flatMap( ( s ) => s.cutouts ), colliders, meshOf: ( id ) => blocks.group.getObjectByName( id ) } );
			const ids = new Set( COURSE.stands.flatMap( ( s ) => [ s.gate, ...s.targets, ...s.spares ] ) );
			// The goods of the shelf stand: a crawling body pushes them out of its bay.
			products = createProducts( { colliders, rng: mulberry32( 17 ) } );
			view = createProductsView( { scene, products } );
			moving = colliders.filter( ( c ) => ids.has( c.id ) ).map( ( c ) => ( { c, mesh: blocks.group.getObjectByName( c.id ) } ) );

		},

		players( { bus, you: y, colliders } ) {

			you = y;
			course = createCourse( { bus, stands: COURSE.stands, colliders, playerId: you.id, send: ( pos ) => you.mover.teleport( pos, you.mover.state.yaw ) } );
			// A stand done wrong puts its guard back on his round.
			bus.on( 'standFailed', () => life?.reset() );
			// The trench's gun: a flash and a tracer for each shot it fires.
			shooter = createShooterView( { scene: sceneRef, bus, stands: COURSE.stands } );
			// The stand `push`: its two runs of shelves go over. The other shelves of the course stand for good, and no
			// guard is sent to put them right (wire.life is not called): a new round does.
			topple = createToppleWire( { bus, colliders, products, dress, bodies: [ you ], rng, only: ( id ) => id.startsWith( 'push_' ) } );
			return { course, products, topple };

		},

		life( l ) { life = l; },

		edges( e ) { if ( e.skip ) course.skip(); if ( e.wipe ) course.note( 'wipe' ); },

		newRound() { course.reset(); topple.reset(); products.reset(); view.update( true ); },

		update( dt, live, t ) {

			topple.update( dt, live );
			if ( live && you.alive ) course.update( you.mover.state, t );
			shoveBy( products, you.mover.state, rng );
			products.step( dt, rng );
			view.update();
			shooter.update( dt );
			for ( const { c, mesh } of moving ) {

				const d = c.center.y - mesh.position.y;
				if ( d ) mesh.position.y += Math.sign( d ) * Math.min( Math.abs( d ), SINK * dt );

			}

		},

		// As the supermarket: one frame with nothing culled, so no block freezes the picture when first seen.
		async warm( camera, { step, scene, post } ) {

			await step( 'Warming the course' );
			const culled = [];
			scene.traverse( ( o ) => { if ( o.isMesh && o.frustumCulled ) { o.frustumCulled = false; culled.push( o ); } } );
			post.render( 0 );
			post.render( 0 );
			for ( const o of culled ) o.frustumCulled = true;

		},

	};

}
