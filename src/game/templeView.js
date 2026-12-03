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
// createTempleView( { scene, painter, colliders, renderer, post, query } ) -> { groundLayer, paintables, update( camera, dt ), warm( camera ), baths, gallery }
// Event bus: none. marks.js reads groundLayer and paintables.

import * as THREE from 'three/webgpu';
import { lights, mix, uniform } from 'three/tsl';
import { createMaterial } from 'infinitex';
import { buildBathsRoom } from 'infinitex/demo/thermes/room.js';
import { buildGalleryRoom } from 'infinitex/demo/gallery/world.js';
import { createCorridor, GALLERY_AT } from 'infinitex/demo/temple/corridor.js';
import { PRESETS } from 'infinitex/demo/thermes/matters.js';
import bathsLight from 'infinitex/demo/assets/bake/temple-baths.ixbake?url';
import galleryLight from 'infinitex/demo/assets/bake/temple-gallery.ixbake?url';
import { createTemplePaint } from './templePaint.js';
import { CORRIDOR, alongCorridor, templeZone } from './templeFrame.js';
import { poolLedge } from './templePieces.js';
import { primePass, compileInParallel } from './parallelCompile.js';

const WARM_VIEWS = { baths: [ 'hall', 'pool' ], gallery: [ 'door', 'glass' ] }; // the demo's preset views (thermes/roomparts.js, gallery/world.js)

export async function createTempleView( { scene, painter, colliders, renderer, post, query = new URLSearchParams() } ) {

	const paint = createTemplePaint( { painter, colliders } );
	const lamps = new Map(); // room -> its lights and their intensity when the room is shown
	const here = createCorridor( { cap: 'end' } ), there = createCorridor( { origin: GALLERY_AT, cap: 'start' } );
	here.doors.set( 1 ); there.doors.set( 1 );
	const baths = await buildBathsRoom( { renderer, params: query, extra: here, stored: bathsLight, prepare: query.has( 'nopaint' ) ? null : paint.prepare( 'baths' ) } );
	const gallery = await buildGalleryRoom( { renderer, params: query, extra: there, stored: galleryLight, prepare: query.has( 'nopaint' ) ? null : paint.prepare( 'gallery' ), origin: GALLERY_AT } );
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
		lamps.set( room, own.map( ( light ) => ( { light, intensity: light.intensity } ) ) );

	}
	// What the game adds (cover, bodies, markers) takes the lights three finds in the scene, and the list of
	// them is part of the key of each of its shaders. With a room's lights hidden with the room, the list
	// changed at each walk from one room to the other, and some 30 pipelines were built again each time
	// (0.3 to 1.5 s frozen, both ways, then again when the body turned). So the lights of both rooms stay
	// in the scene, out of the groups that are hidden, and the room not shown has its own at intensity 0
	// (only()). Their shadows are drawn once (autoUpdate false, the rooms' own code): nothing more per frame.
	scene.updateMatrixWorld( true );
	const lampHolder = new THREE.Group();
	lampHolder.name = 'temple lights';
	scene.add( lampHolder );
	for ( const own of lamps.values() ) for ( const { light } of own ) lampHolder.attach( light ); // keeps its place; its target stays in the room
	const ambient = new THREE.HemisphereLight( 0xfff0dc, 0x6b5a48, + ( query.get( 'ambient' ) ?? 1.2 ) );
	ambient.name = 'temple players ambient';
	scene.add( ambient );

	console.info( `Temple: ${ paint.parts } painted parts, ${ ( paint.texels / 1e6 ).toFixed( 1 ) } M texels of paint (${ ( paint.texels * 12 / 2 ** 20 ).toFixed( 0 ) } MB). ${ baths.status }. ${ gallery.status }` );

	// The rooms are lit one after the other, each shown alone: a room's reflections must see only itself.
	const order = [ baths, gallery ], MID = CORRIDOR.length / 2;
	let shown = null, clock = 0;
	// The fog and the sky behind the windows are part of the same keys: one fog for both rooms, at
	// density 0 in a room that has none, and one background that holds both skies.
	const fog = new THREE.FogExp2( 0x000000, 0 ), inGallery = uniform( 0 );
	const background = mix( baths.look.backgroundNode, gallery.look.backgroundNode, inGallery );

	function show( room ) {

		if ( room === shown ) return;
		shown = room;
		post.useRoom( room.look );
		scene.background = null;
		scene.backgroundNode = background;
		inGallery.value = room === gallery ? 1 : 0;
		const f = room.look.fog;
		if ( f?.isFogExp2 ) { fog.color.copy( f.color ); fog.density = f.density; } else fog.density = 0;
		scene.fog = f && ! f.isFogExp2 ? f : fog; // a fog of another kind is used as it is

	}

	// One room drawn, with its lights. The other is hidden and its lights give nothing.
	function only( room ) {

		for ( const r of order ) {

			r.group.visible = r === room;
			for ( const l of lamps.get( r ) ) l.light.intensity = r === room ? l.intensity : 0;

		}

	}

	// Which room the walker is in: the swap is halfway down the corridor, as in the demo (temple.js),
	// with a metre of slack each way. The game's own map of the rooms decides (templeFrame.js): the
	// infinitex corridor's `along` also answers for points of the hall, so a respawn from the gallery
	// to the baths kept the gallery shown, and the baths vanished.
	function roomAt( p ) {

		const zone = templeZone( p.x, p.z );
		if ( zone !== 'corridor' ) return zone === 'gallery' ? gallery : baths;
		const s = alongCorridor( p.x, p.z, 1 ) ?? MID;
		if ( shown === baths && s > MID + 1 ) return gallery;
		if ( shown === gallery && s < MID - 1 ) return baths;
		return shown ?? ( s < MID ? baths : gallery );

	}

	function update( camera, dt ) {

		clock += dt;
		show( roomAt( camera.position ) );
		const current = order.find( ( r ) => ! r.lit ) ?? shown;
		only( current );
		current.frame( clock, dt, camera, scene );

	}

	// Before the first frame (main.js, behind the loading screen): each room lit, then drawn through the
	// post from its warm-up points and its preset views, so the shaders and the passes the game will use
	// are built now. compileAsync alone misses them: it compiles without the post's outputs (normals,
	// velocity), and a hidden room is not drawn at all. Without this the first seconds lagged.
	async function warm( camera ) {

		const pos = camera.position.clone(), quat = camera.quaternion.clone(), idle = () => renderer.backend.device?.queue.onSubmittedWorkDone();
		const draw = async ( room ) => { camera.updateMatrixWorld(); room.frame( clock, 1 / 60, camera, scene ); post.render(); await idle(); };
		const parallel = ! query.has( 'serial' ); // ?serial: the shaders built by the draws, one by one (to compare)
		if ( parallel ) await primePass( { scene, post, renderer } );
		for ( const room of order ) {

			shown = null; show( room );
			only( room );
			// The room's pipelines and the game's, as the scene pass draws them, built side by side by the GPU
			// (parallelCompile.js). Built by the draws below they came one after the other.
			if ( parallel ) await compileInParallel( { renderer, scene, camera, pass: post.ix.scenePass } );
			// While the room's light comes in, the game's own objects (cover, bodies, markers) are hidden: the
			// reflection probe compiles and draws all it sees for its one capture, and they cost it 80 pipelines.
			// The reflections hold the room alone. The lights stay, so no shader key changes.
			const away = scene.children.filter( ( o ) => o.visible && ! o.isLight && o !== baths.group && o !== gallery.group && o !== lampHolder );
			for ( const o of away ) o.visible = false;
			// Bounded by time, not by frames: with little to draw, 600 frames passed before the probe had compiled.
			for ( const t0 = performance.now(); ! room.lit && performance.now() - t0 < 90000; ) await draw( room );
			for ( const o of away ) o.visible = true;
			// Two views that see most of the room: every view of the demo took a minute in all.
			const points = WARM_VIEWS[ room === baths ? 'baths' : 'gallery' ].map( ( k ) => room.views[ k ] ).filter( Boolean ).map( ( v ) => [ new THREE.Vector3( ...v.pos ), new THREE.Vector3( ...v.look ) ] );
			// Drawn with the frustum culling off, so what is beside or behind these views is built too.
			const culled = [];
			scene.traverse( ( o ) => { if ( o.frustumCulled ) { o.frustumCulled = false; culled.push( o ); } } );
			for ( const [ from, to ] of points ) { camera.position.copy( from ); camera.lookAt( to ); await draw( room ); }
			for ( const o of culled ) o.frustumCulled = true;

		}

		camera.position.copy( pos ); camera.quaternion.copy( quat ); camera.updateMatrixWorld();
		shown = null;

	}

	return { groundLayer: paint.groundLayer, paintables: paint.paintables(), update, warm, baths, gallery, get lit() { return baths.lit && gallery.lit; } };

}

function materialsOf( group ) {

	const out = new Set();
	group.traverse( ( o ) => { if ( o.isMesh ) for ( const m of [ o.material ].flat() ) out.add( m ); } );
	return out;

}
