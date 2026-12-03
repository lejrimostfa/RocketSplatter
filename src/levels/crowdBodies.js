// Draws the crowd (levels/crowd.js) as people: each civilian is one of the
// Meshy bodies the level names (levels/lifeModels.js), a skinned clone with
// its own clips (game/villager.js createFolkBody). Same interface as the
// block people of crowdView.js, which life.js falls back to.
//   walking, running  Walk and Run, mixed by his real speed
//   a pause           the body's own standing gesture if it has one (a shopper
//                     picks a product, the lady phones), else Idle
//   hiding            crouched: its Crouch clip (the library's crouched idle, retargeted:
//                     assets/generated/npc_export.py). A body without one is lowered by scale
//   out               not drawn, not animated
// A ball that broke on one tints him toward the paint: he has no paint layer.
// Event bus: none. levels/life.js updates it after the crowd.

import * as THREE from 'three/webgpu';
import { createFolkBody } from '../game/villager.js';

// Standing height of each body, m, and the gesture it makes at a pause.
const HEIGHT = { shopper: 1.66, socialite: 1.78, oldman: 1.70, neighbour: 1.63, jogger: 1.72, kid: 1.30, postman: 1.78, clerk: 1.74 };
const GESTURE = { shopper: 'Pick', clerk: 'Pick', socialite: 'Phone' };
const SQUAT = 0.42; // of the height lost when crouched, as the block people

/**
 * @param {object} o
 * @param {object} o.crowd  levels/crowd.js
 * @param {Array<[ string, object ]>} o.gltfs  [ id, loaded GLB ], at least one
 */
export function createCrowdBodies( { scene, crowd, gltfs } ) {

	const paint = new THREE.Color();
	const people = crowd.agents.map( ( a, i ) => {

		const [ id, gltf ] = gltfs[ ( i * 7 + Math.floor( a.look * 10 ) ) % gltfs.length ];
		// A few centimetres more or less, so two of the same body are not twins.
		const body = createFolkBody( { scene, gltf, height: ( HEIGHT[ id ] ?? 1.7 ) * ( 0.96 + 0.08 * a.look ) } );
		let skin = null;
		body.root.traverse( ( m ) => { if ( m.isSkinnedMesh ) skin = m; } );
		const has = ( n ) => gltf.animations.some( ( c ) => c.name === n );
		const stand = has( GESTURE[ id ] ) ? GESTURE[ id ] : 'Idle';
		return { body, skin, stand, crouch: has( 'Crouch' ), x: a.x, z: a.z, speed: 0, hits: 0, own: null, pos: { x: a.x, y: 0, z: a.z } };

	} );

	return {

		update( dt ) {

			crowd.agents.forEach( ( a, i ) => {

				const p = people[ i ], out = a.state === 'out';
				p.body.root.visible = ! out;
				if ( out ) { p.x = a.x; p.z = a.z; p.speed = 0; return; }
				// His speed is read off his steps, eased: the crowd moves him by position.
				const v = dt > 0 ? Math.hypot( a.x - p.x, a.z - p.z ) / dt : 0;
				p.speed += ( Math.min( v, 6 ) - p.speed ) * ( 1 - Math.exp( - dt / 0.15 ) );
				p.x = p.pos.x = a.x; p.z = p.pos.z = a.z;
				const low = p.crouch && a.crouch > 0.3;
				p.body.update( dt, p.pos, a.yaw, low ? 'Crouch' : a.wait > 0 && a.state === 'wander' ? p.stand : 'Idle', p.speed );
				p.body.root.scale.y = p.crouch ? 1 : 1 - SQUAT * a.crouch;
				if ( a.hits !== p.hits && a.paint != null && p.skin ) {

					// His own material from the first ball on: the bodies of one model share theirs.
					p.hits = a.hits;
					if ( ! p.own ) { p.own = p.skin.material.clone(); p.skin.material = p.own; }
					p.own.color.set( 0xffffff ).lerp( paint.set( a.paint ), Math.min( 0.8, 0.45 * a.hits ) );

				}

			} );

		},

		dispose() { for ( const p of people ) { p.body.dispose(); p.own?.dispose(); } },

	};

}
