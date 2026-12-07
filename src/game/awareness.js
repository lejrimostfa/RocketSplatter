// How much the mayor knows about the child, in three steps, shown simply.
//   unaware     on his round, nothing noticed
//   suspicious  something caught his eye or ear: he looks, investigates,
//               searches, or is starting to notice the child
//   seen        he sees the child: alert, or standing over a caught child
// awarenessOf() reads his brain's state. createAwarenessMark() hangs a "?"
// or "!" over his head, seen through walls, so a hiding child knows too.
// The HUD eye (hud.js) shows the same level.
// Event bus: splat.js emits adultAwareness { adultId, level } on a change;
// the mark and the HUD listen to it.

import * as THREE from 'three/webgpu';
import { colourOnly } from '../render/colourOnly.js';

// Moods of ai/warden.js.
const SUSPICIOUS = new Set( [ 'suspicious', 'check', 'search' ] );
const SEEN = new Set( [ 'alert', 'scold' ] );

/** @param {{ mode: string, notice: number }} state  of ai/warden.js. suspectAt: notice from which he is suspicious. */
export function awarenessOf( state, suspectAt = 0.25 ) {

	if ( SEEN.has( state.mode ) ) return 'seen';
	if ( SUSPICIOUS.has( state.mode ) || state.notice >= suspectAt ) return 'suspicious';
	return 'unaware';

}

function markTexture( text, color ) {

	const c = document.createElement( 'canvas' );
	c.width = c.height = 128;
	const g = c.getContext( '2d' );
	g.font = '900 108px system-ui, sans-serif';
	g.textAlign = 'center';
	g.textBaseline = 'middle';
	g.lineWidth = 14;
	g.strokeStyle = 'rgba(0,0,0,0.85)';
	g.strokeText( text, 64, 70 );
	g.fillStyle = color;
	g.fillText( text, 64, 70 );
	const t = new THREE.CanvasTexture( c );
	t.colorSpace = THREE.SRGBColorSpace;
	return t;

}

/**
 * @param {object} o
 * @param {object} o.bus
 * @param {string} o.adultId
 * @param {THREE.Object3D} o.parent  follows the adult (the villager's root)
 * @param {number} [o.height]  metres above the feet
 */
export function createAwarenessMark( { bus, adultId, parent, height = 2.15 } ) {

	// One sprite per level, switched by visibility: swapping the map of a
	// compiled node material did not show in WebGPU.
	const sprites = {};
	for ( const [ level, text, color ] of [ [ 'suspicious', '?', '#ffd23a' ], [ 'seen', '!', '#ff3b2f' ] ] ) {

		const s = new THREE.Sprite( colourOnly( new THREE.SpriteNodeMaterial( { map: markTexture( text, color ), transparent: true, depthTest: false, depthWrite: false } ) ) ) // colour only (render/colourOnly.js);
		s.scale.setScalar( 0.5 );
		s.position.y = height;
		s.renderOrder = 999;
		s.visible = false;
		parent.add( s );
		sprites[ level ] = s;

	}

	const off = bus.on( 'adultAwareness', ( e ) => {

		if ( e.adultId !== adultId ) return;
		for ( const [ level, s ] of Object.entries( sprites ) ) s.visible = level === e.level;

	} );
	return {
		sprites,
		dispose() { off?.(); for ( const s of Object.values( sprites ) ) { s.removeFromParent(); s.material.map.dispose(); s.material.dispose(); } },
	};

}
