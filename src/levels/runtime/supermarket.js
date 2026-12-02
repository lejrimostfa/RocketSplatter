// The supermarket's runtime (levels/registry.js): its tiled floor and its
// blocks (levels/blocks.js). Its site is levels/supermarket/site.js.
// Hooks: see levels/registry.js.
// Event bus: none.

import { float, abs, fract, max, smoothstep } from 'three/tsl';
import { createBlocks } from '../blocks.js';

// Pale polished tiles, 60 cm, with grey joints.
const FLOOR = { family: 'stone', mode: 'concrete', intent: 'polished pale floor tiles of a supermarket', color: '#cfccc4', color2: '#bdb9b0', color3: '#dedad2', color4: '#b2aea5', bubbles: 0.05, aggregate: 0.2, formwork: 0, polish: 0.6, roughness: 0.35 };
const TILE = 0.6;

export function createRuntime() {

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

		},

	};

}
