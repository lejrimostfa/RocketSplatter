// The part of a load that does not depend on the mode: the renderer, the
// sky, the photographed grounds, the wood beyond the field, the bodies,
// the lens and the visor. boot.js starts it as soon as the title screen
// shows, so it runs while the player reads the three modes. main.js then
// only builds the place that was chosen.
// The wood, the ground beyond it and the sky are put in the scene and
// their shaders are compiled here, with one hidden frame of the lens. A
// mode adds its own objects to the same scene and compiles only those.
// Every step is timed into window.bootTimes (boot.js shows them) and
// told to window.bootProgress (boot.js: the loading tank).
// Event bus: creates it. Nothing listens yet.

import * as THREE from 'three/webgpu';
import { createBus } from '../core/bus.js';
import { createStage } from '../render/stage.js';
import { createDaylight } from '../render/sky.js';
import { loadPhotoSky } from '../render/photoSky.js';
import { loadGroundPhotos } from '../render/groundPhoto.js';
import { Painter } from '../paint/paintLayer.js';
import { createFirs } from './trees.js';
import { loadGear } from './gear.js';
import { useSite } from './field.js';
import { createOuterGround } from './outerGround.js';
import { createUnderstory } from './understory.js';
import { createWind } from '../render/wind.js';
import { createClouds } from '../render/clouds.js';
import { createVisor } from './visor.js';
import { createMaskFrame } from './maskFrame.js';
import { createPost } from './post.js';
import { createWorld } from '../sim/world.js';
import { createPlayer } from './players.js';
import { createHopper } from './hopper.js';
import { PAINTS } from './teams.js';
import { OUTSIDE_LAYER, SHADOW_LAYER } from '../render/layers.js';

const BODY_FILES = {
	mannequin: () => import( './mannequin.js' ), markerModel: () => import( './markerModel.js' ),
	mannequinStub: () => import( './mannequinStub.js' ), paintballer: () => import( './paintballer.js' ),
};

// The local player's id: the visor and the lens belong to it in every mode.
export const LOCAL_ID = 'you';

/** Times the steps of a load: lap( next ) closes the running step and opens the next. */
export function createBootClock() {

	const times = window.bootTimes ??= [];
	let at = 0, name = 'Loading the page and the code'; // 0: the start of the navigation
	return {
		times,
		lap( next ) { const now = performance.now(); if ( name ) times.push( [ name, Math.round( now - at ) ] ); at = now; name = next; window.bootProgress?.( next, now ); },
		async step( text ) { this.lap( text ); window.bootStep?.( text ); await new Promise( ( r ) => setTimeout( r, 0 ) ); },
	};

}

const warn = ( what ) => ( e ) => { console.warn( what, e ); return null; };

/** @returns {Promise<object>} everything main.js needs before it builds a place. */
export async function prepare( { query = new URLSearchParams( location.search ), clock = createBootClock() } = {} ) {

	await clock.step( 'Starting the renderer' );
	const stage = await createStage( { fov: 72, near: 0.03, far: 260, maxPixelRatio: 1.25, toneMapping: THREE.NeutralToneMapping, exposure: 0.9 } );
	const { renderer, camera } = stage;
	const scene = new THREE.Scene(), bus = createBus();
	const daylight = createDaylight( { renderer, scene, shadowRange: 15, shadowSize: 2048, cascades: query.has( 'nocsm' ) ? 0 : 3, haze: query.has( 'nohaze' ) ? 0 : 0.012 } );
	// The local player's head is drawn for outside views only (render/layers.js): its shadow is one of them.
	daylight.sun.shadow.camera.layers.enable( OUTSIDE_LAYER );
	daylight.sun.shadow.camera.layers.enable( SHADOW_LAYER );
	daylight.set( { elevation: 55, azimuth: - 128 } );
	// A photographed sky when its files are there (tools/bakeSky.py). ?sky=off keeps the analytic one.
	if ( query.get( 'sky' ) !== 'off' ) await loadPhotoSky( 'meadow_2' ).then( ( p ) => { daylight.usePhoto( p ); daylight.set( { azimuth: 25 } ); }, warn( 'Photo sky not loaded, the analytic sky stays.' ) );
	const painter = new Painter( renderer );

	await clock.step( 'Loading the grounds and the wood' );
	// Photographed grounds (tools/bakeGround.py). ?ground=off keeps the procedural soil and no ground beyond the nets.
	// One wind for everything that moves with it: grass, trees, water, dust (render/wind.js).
	const wind = createWind();
	// Cloud shadows over the ground and a drifting sky (render/clouds.js). Set on the sun before any
	// shader is built: three.js reads light.colorNode once, when it makes the light's node. ?noclouds: none.
	const clouds = query.has( 'noclouds' ) ? null : createClouds( { daylight, wind } );
	// ?nosway: the trees and the understory stand still, to compare.
	const sway = query.has( 'nosway' ) ? null : wind;
	// Real firs (tools/exportTrees.py). ?trees=off keeps the stand-ins.
	// ?rawfirs drops the crown normals and the light through the needles (trees.js FIR_LIGHT), to compare.
	const [ photos, firs ] = await Promise.all( [
		query.get( 'ground' ) === 'off' ? null : loadGroundPhotos().catch( warn( 'Ground photos not loaded, the procedural soil stays.' ) ),
		query.get( 'trees' ) === 'off' ? null : createFirs( { sun: daylight.sun, wind: sway, ...( query.has( 'rawfirs' ) ? { light: { crown: 0, through: 0 } } : {} ) } ).catch( warn( 'Firs not loaded, the stand-in trees stay.' ) ),
	] );
	if ( firs ) scene.add( firs.group );
	// The ground beyond the field and the ferns on it depend on the place:
	// the field's muddy lane runs on past the nets, the street has none. The
	// mode is not chosen yet, so both are built and compiled, and play()
	// keeps one (choose below). Ferns, branches and logs lie on that ground,
	// so they come with it.
	const sun = daylight.uniforms.sunDir.value, beyond = {};
	for ( const site of [ 'field', 'village' ] ) {

		useSite( site );
		const outer = photos ? createOuterGround( { scene, photos, spots: firs?.spots, sun } ) : null;
		const understory = outer ? await createUnderstory( { spots: firs?.spots, sun, wind: sway } ).catch( warn( 'Understory not loaded.' ) ) : null;
		if ( understory ) scene.add( understory.group );
		beyond[ site ] = { outer, understory };

	}

	useSite( 'field' );
	/** Keeps the ground beyond of the chosen place ('field' or 'village') and removes the other. null keeps none (indoors). */
	const chooseBeyond = ( site ) => {

		const keep = site === null ? null : beyond[ site ] ? site : 'field';
		for ( const [ k, b ] of Object.entries( beyond ) ) if ( k !== keep ) { b.outer?.dispose(); b.understory?.dispose(); }
		return keep ? beyond[ keep ] : {};

	};

	await clock.step( 'Loading the bodies' );
	// The body is loaded by name so that ?stub can swap in the stand-in.
	// Each import is written out, so the build bundles them.
	const from = ( f ) => BODY_FILES[ f ]();
	const stub = query.has( 'stub' );
	const body = stub ? await from( 'mannequinStub' ) : { ...( await from( 'mannequin' ) ), ...( await from( 'markerModel' ) ) };
	// The generated body (paintballer.js) is drawn on the mannequin's bones. ?mannequin keeps the tubes, and so does a failed load.
	const skin = stub || query.has( 'mannequin' ) ? null : await ( await from( 'paintballer' ) ).loadPaintballer().catch( warn( 'Generated body not loaded, the mannequin stands in.' ) );
	// The generated marker and glove (tools/exportGear.py). ?nogear keeps the code marker and the bare hands.
	if ( ! stub && ! query.has( 'nogear' ) ) {

		const gear = await loadGear().catch( warn( 'Generated marker and gloves not loaded, the code marker stands in.' ) );
		if ( gear ) { body.useMarkerMesh?.( gear.marker ); if ( skin ) skin.glove = gear.glove; }

	}

	// The mask, the visor and the lens are the same in every mode.
	const visor = createVisor( { bus, painter, renderer, camera, playerId: LOCAL_ID } );
	const post = createPost( { renderer, scene, camera, visorLayer: visor.layer, visorWater: visor.view } );
	// The mask's frame in 3D (maskFrame.js). Made here so that its shader compiles behind the title.
	const mask = createMaskFrame( { scene, camera, post } );

	await clock.step( `Compiling the shaders every mode shares (${ stage.backend })` );
	// Stand-ins of what every mode builds: bodies, markers, hoppers.
	// Their shaders are the real ones', so compiling them now leaves less
	// for the choice. They go once compiled (warmUp).
	const stand = warmUp( { scene, painter, body, skin } );
	camera.position.set( 0, 1.7, 4 );
	camera.lookAt( 0, 1.2, 0 );
	camera.updateMatrixWorld();
	mask.update( 0 );
	try { await renderer.compileAsync( scene, camera ); } catch ( e ) { console.warn( 'compileAsync failed, shaders compile on first use', e ); }
	// One hidden frame: the lens, the shadows and the sky build their passes now. The title covers the canvas.
	post.render( 1 / 60 );
	stand.dispose();
	clock.lap( null );
	return { query, stage, renderer, camera, scene, bus, daylight, wind, clouds, painter, photos, firs, chooseBeyond, body, skin, visor, mask, post, clock };

}

// Stand-ins built only to compile their shaders, then taken away: one
// body of each team with its marker and hopper. Whatever they add to the
// scene or to the painter goes with dispose().
// Cover is not warmed: measured, a piece compiled here did not make the
// same kind of piece any faster after the choice (each Infinitex material
// builds its own shader), and it cost 2.5 to 4.5 s on the title.
function warmUp( { scene, painter, body, skin } ) {

	const children = new Set( scene.children ), layers = new Set( painter.layers );
	const bus = createBus(), world = createWorld( { groundAt: () => ( { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'grass' } ), colliders: [] } );
	const hoppers = [ [ 'home', true, - 0.6 ], [ 'away', false, 0.6 ] ].map( ( [ team, local, x ], i ) => {

		const p = createPlayer( { id: 'warm' + i, team, name: '', local, spawn: { x, z: 0, yaw: 0 }, scene, painter, bus, world, body, skin } );
		p.mannequin.pose( p.mover.state, 1 / 60, { aimYaw: 0, aimPitch: 0, alive: true, firstPerson: local } );
		const model = p.mannequin.markerModel;
		const hopper = model?.hopperModel ? createHopper( { bus, playerId: p.id, model, capacity: 200, ballColor: PAINTS, scene } ) : null;
		hopper?.after( 1 / 60 );
		return hopper;

	} );
	return {
		dispose() {

			for ( const h of hoppers ) h?.dispose();
			for ( const c of [ ...scene.children ] ) if ( ! children.has( c ) ) c.removeFromParent();
			for ( const l of [ ...painter.layers ] ) if ( ! layers.has( l ) ) painter.removeLayer( l );

		},
	};

}
