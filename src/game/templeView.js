// The temple's picture: the infinitex baths, its U corridor and the gallery,
// as the demo has them (temple.html), built by the demo's room builders
// (infinitex demo/thermes/room.js, demo/gallery/world.js) in the game's scene:
// the matters, the baked light, the reflections, the tank and its whale, the
// statues, the paintings, the stained glass, the beams, the dust, the fountain.
//
// Two rooms in one scene. The baths stand at the origin, the gallery at
// GALLERY_AT. Each room carries its own copy of the corridor (both at the same
// place), its own sun, its stored light and its look. One room is shown at a
// time: the walker swaps them halfway down the corridor, as the demo does.
// The post takes the shown room's grade and exposure (templePost.js useRoom).
//
// The game's flags reach the builders: ?nobeams ?nodust ?notank ?noprobe
// ?nostatues ?nopaintings ?noglass ... (infinitex thermes.js and gallery.js
// list them), to weigh what each effect costs.
//
// Paint: laid on the rooms' own materials as they are built (templePaint.js).
// Players: the rooms' materials see only their own lights (lightsNode), so a
// hemisphere light reaches the players alone, where the bake does not.
//
// createTempleView( { scene, painter, colliders, renderer, post, query } ) -> { groundLayer, paintables, update( camera, dt ), baths, gallery }
// Event bus: none. marks.js reads groundLayer and paintables.

import * as THREE from 'three/webgpu';
import { lights } from 'three/tsl';
import { createMaterial } from 'infinitex';
import { buildBathsRoom } from 'infinitex/demo/thermes/room.js';
import { buildGalleryRoom } from 'infinitex/demo/gallery/world.js';
import { createCorridor, GALLERY_AT } from 'infinitex/demo/temple/corridor.js';
import { PRESETS } from 'infinitex/demo/thermes/matters.js';
import bathsLight from 'infinitex/demo/assets/bake/temple-baths.ixbake?url';
import galleryLight from 'infinitex/demo/assets/bake/temple-gallery.ixbake?url';
import { createTemplePaint } from './templePaint.js';
import { poolLedge } from './templePieces.js';

export async function createTempleView( { scene, painter, colliders, renderer, post, query = new URLSearchParams() } ) {

	const paint = createTemplePaint( { painter, colliders } );
	const here = createCorridor( { cap: 'end' } ), there = createCorridor( { origin: GALLERY_AT, cap: 'start' } );
	here.doors.set( 1 ); there.doors.set( 1 );
	const baths = await buildBathsRoom( { renderer, params: query, extra: here, stored: bathsLight, prepare: paint.prepare( 'baths' ) } );
	const gallery = await buildGalleryRoom( { renderer, params: query, extra: there, stored: galleryLight, prepare: paint.prepare( 'gallery' ), origin: GALLERY_AT } );
	scene.add( baths.group, gallery.group );
	if ( post.ix?.scenePass ) baths.sceneDepth.set( post.ix.scenePass.renderTarget.depthTexture );

	// The ledge under the water to climb out by (game/templeArch.js): not in the demo, not baked.
	const ledge = new THREE.Mesh( poolLedge(), createMaterial( PRESETS.verde.preset ).material );
	ledge.name = 'ledge'; ledge.receiveShadow = true;
	baths.group.add( ledge );

	// Each room's materials see the lights of their room alone (the gallery's matters already see only its sun):
	// the players' light below is not theirs, and the demo has none.
	for ( const room of [ baths, gallery ] ) {

		const own = [];
		room.group.traverse( ( o ) => { if ( o.isLight ) own.push( o ); } );
		const node = lights( own );
		for ( const m of materialsOf( room.group ) ) if ( ! m.lightsNode && ! m.isMeshBasicNodeMaterial ) m.lightsNode = node;

	}
	const ambient = new THREE.HemisphereLight( 0xfff0dc, 0x6b5a48, + ( query.get( 'ambient' ) ?? 1.2 ) );
	ambient.name = 'temple players ambient';
	scene.add( ambient );

	console.info( `Temple: ${ paint.parts } painted parts, ${ ( paint.texels / 1e6 ).toFixed( 1 ) } M texels of paint (${ ( paint.texels * 12 / 2 ** 20 ).toFixed( 0 ) } MB). ${ baths.status }. ${ gallery.status }` );

	// The rooms are lit one after the other, each shown alone: a room's reflections must see only itself.
	const order = [ baths, gallery ], MID = here.length / 2;
	let shown = null, clock = 0;

	function show( room ) {

		if ( room === shown ) return;
		shown = room;
		post.useRoom( room.look );
		scene.background = null;
		scene.backgroundNode = room.look.backgroundNode;
		scene.fog = room.look.fog ?? null;

	}

	// Which room the walker is in: the swap is halfway down the corridor, as in the demo (temple.js).
	function roomAt( p ) {

		const s = here.along( p );
		// Out of the corridor (a spawn, a respawn): the rooms lie either side of x = 20.
		if ( s === null ) return p.x < GALLERY_AT.x / 2 ? baths : gallery;
		if ( shown === baths && s > MID + 1 ) return gallery;
		if ( shown === gallery && s < MID - 1 ) return baths;
		return shown ?? ( s < MID ? baths : gallery );

	}

	function update( camera, dt ) {

		clock += dt;
		show( roomAt( camera.position ) );
		const current = order.find( ( r ) => ! r.lit ) ?? shown;
		for ( const r of order ) r.group.visible = r === current;
		current.frame( clock, dt, camera, scene );

	}

	return { groundLayer: paint.groundLayer, paintables: paint.paintables(), update, baths, gallery, get lit() { return baths.lit && gallery.lit; } };

}

function materialsOf( group ) {

	const out = new Set();
	group.traverse( ( o ) => { if ( o.isMesh ) for ( const m of [ o.material ].flat() ) out.add( m ); } );
	return out;

}
