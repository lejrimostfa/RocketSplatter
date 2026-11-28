// Mandatory technical proof: persistent paint on a rigid panel and on a
// deformable inflatable bunker, both in Infinitex materials.
// Click fires a paintball. The panel on the right drives the six checks of
// the brief: localized deposits, a moving and bending bunker, overlapping
// hits, lighting changes, near and far views, reset, and measurements.
// `window.proof` exposes the same actions to a headless driver.

import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import GUI from 'three/addons/libs/lil-gui.module.min.js';
import { createStage } from '../render/stage.js';
import { createDaylight } from '../render/sky.js';
import { Painter } from '../paint/paintLayer.js';
import { paintClock } from '../paint/applyPaint.js';
import { buildProofScene } from './scene.js';
import { createShooter } from './shooter.js';
import { runBench, sprayRandom } from './bench.js';
import { runAttachTest } from './attach.js';

const hud = document.getElementById( 'hud' ), logEl = document.getElementById( 'log' );
const log = ( s ) => { logEl.textContent += s + '\n'; logEl.scrollTop = 1e6; console.log( s ); };

try { await start(); } catch ( e ) {

	const el = document.getElementById( 'err' );
	el.style.display = 'flex';
	el.textContent = `The proof could not start.\n\n${ e.stack ?? e }`;
	throw e;

}

async function start() {

	const query = new URLSearchParams( location.search );
	const stage = await createStage( { fov: 55, near: 0.005, far: 120 } );
	const { renderer, camera } = stage;
	const scene = new THREE.Scene();
	const daylight = createDaylight( { renderer, scene, shadowRange: 5 } );
	daylight.follow( new THREE.Vector3( 0, 0.8, 0 ) );
	const flood = new THREE.SpotLight( 0xfff4e0, 0, 30, 0.6, 0.5, 1.2 );
	flood.position.set( - 3, 4.5, 4 );
	flood.castShadow = true;
	scene.add( flood, flood.target );
	flood.target.position.set( 0, 0.8, 0 );

	const painter = new Painter( renderer );
	const world = buildProofScene( { scene, painter, texelM: + query.get( 'texel' ) || 0.0025 } );
	const anchors = createAnchors( scene, world );
	const shooter = createShooter( { scene, targets: world.targets, onImpact: ( e ) => { if ( e.outcome === 'break' ) anchors.add( e.target, e.rest ); } } );

	camera.position.set( 0, 1.3, 3.6 );
	const controls = new OrbitControls( camera, renderer.domElement );
	controls.target.set( 0, 0.85, 0 );
	controls.enableDamping = true;
	controls.minDistance = 0.05;
	controls.maxDistance = 40;
	controls.zoomToCursor = true;

	const state = {
		color: '#f7d21e', cycleColors: true, autoFire: false, speed: 85,
		light: 'noon', move: false, deform: false, anchors: false, drySpeed: 1, paused: false,
	};
	const palette = [ '#f7d21e', '#ff5a1f', '#e8368f', '#39c24a', '#2f8cff' ];
	let shots = 0, time = 0, dolly = null;

	const LIGHTS = {
		noon: { elevation: 52, azimuth: 35, overcast: 0, night: 0, flood: 0, exposure: 1 },
		'low sun': { elevation: 9, azimuth: - 70, overcast: 0, night: 0, flood: 0, exposure: 1.15 },
		overcast: { elevation: 40, azimuth: 35, overcast: 1, night: 0, flood: 0, exposure: 1.1 },
		'night, floodlight': { elevation: 30, azimuth: 35, overcast: 0, night: 1, flood: 260, exposure: 1.2 },
	};
	function setLight( name ) {

		const L = LIGHTS[ name ];
		if ( ! L ) return;
		state.light = name;
		daylight.set( { elevation: L.elevation, azimuth: L.azimuth, overcast: L.overcast, night: L.night } );
		flood.intensity = L.flood;
		renderer.toneMappingExposure = L.exposure;

	}

	const ray = new THREE.Raycaster();
	function fireAt( ndcX, ndcY ) {

		ray.setFromCamera( new THREE.Vector2( ndcX, ndcY ), camera );
		// The marker sits below and to the right of the eye; it aims at what the eye sees.
		const hits = ray.intersectObjects( [ world.panel, world.bunker, world.ground ], false );
		const aim = hits.length ? hits[ 0 ].point : ray.ray.at( 12, new THREE.Vector3() );
		const muzzle = camera.localToWorld( new THREE.Vector3( 0.12, - 0.1, - 0.25 ) );
		const dir = aim.clone().sub( muzzle );
		// Lift for the drop over the distance, so the click lands where it points.
		const tof = dir.length() / state.speed;
		dir.y += 0.5 * 9.81 * tof * tof;
		if ( state.cycleColors ) state.color = palette[ shots % palette.length ];
		shots ++;
		shooter.fire( muzzle, dir, new THREE.Color( state.color ), state.speed );

	}

	let downAt = null;
	renderer.domElement.addEventListener( 'pointerdown', ( e ) => { downAt = [ e.clientX, e.clientY ]; } );
	renderer.domElement.addEventListener( 'pointerup', ( e ) => {

		if ( ! downAt || Math.hypot( e.clientX - downAt[ 0 ], e.clientY - downAt[ 1 ] ) > 5 ) return;
		fireAt( ( e.clientX / innerWidth ) * 2 - 1, - ( e.clientY / innerHeight ) * 2 + 1 );

	} );

	function reset() {

		painter.reset();
		shooter.clear();
		anchors.clear();
		world.deformer.reset();
		world.bunkerRoot.position.set( 1.05, 0, 0 );
		world.bunkerRoot.rotation.y = 0;
		shots = 0;

	}

	function view( name, seconds = 0 ) {

		const V = {
			close: { pos: [ 1.05, 0.95, 0.8 ], target: [ 1.05, 0.9, 0.55 ] },
			panel: { pos: [ - 0.95, 1.0, 0.42 ], target: [ - 1.05, 0.95, 0 ] },
			mid: { pos: [ 0, 1.3, 3.6 ], target: [ 0, 0.85, 0 ] },
			far: { pos: [ 2, 2.4, 24 ], target: [ 0, 0.85, 0 ] },
		}[ name ];
		if ( ! V ) return;
		const to = new THREE.Vector3().fromArray( V.pos ), target = new THREE.Vector3().fromArray( V.target );
		if ( seconds <= 0 ) { camera.position.copy( to ); controls.target.copy( target ); dolly = null; return; }
		dolly = { from: camera.position.clone(), to, t0: controls.target.clone(), t1: target, t: 0, seconds };

	}

	const P = {
		renderer, scene, camera, painter, backend: stage.backend, pixelRatio: stage.pixelRatio,
		targets: world.targets, deformer: world.deformer, bunkerRoot: world.bunkerRoot, sizes: world.sizes,
		setPaintLayer: world.setPaintLayer, reset, pause: ( on ) => { state.paused = on; },
	};

	const gui = new GUI( { title: 'Paint proof' } );
	const fShoot = gui.addFolder( 'Marker' );
	fShoot.addColor( state, 'color' ).listen();
	fShoot.add( state, 'cycleColors' ).name( 'cycle colours' );
	fShoot.add( state, 'speed', 20, 95, 1 ).name( 'muzzle speed m/s' );
	fShoot.add( state, 'autoFire' ).name( 'auto fire' ).listen();
	fShoot.add( { f: () => sprayRandom( P, 60, shots ++ ) }, 'f' ).name( '60 overlapping impacts' );
	const fBunker = gui.addFolder( 'Bunker' );
	fBunker.add( state, 'move' ).name( 'move and turn' ).listen();
	fBunker.add( state, 'deform' ).name( 'press and wobble' ).listen();
	fBunker.add( state, 'anchors' ).name( 'show anchor rings' ).listen();
	const fLight = gui.addFolder( 'Light and view' );
	fLight.add( state, 'light', Object.keys( LIGHTS ) ).onChange( setLight ).listen();
	fLight.add( state, 'drySpeed', [ 1, 10, 60 ] ).name( 'drying speed x' );
	for ( const v of [ 'close', 'panel', 'mid', 'far' ] ) fLight.add( { f: () => view( v, 2.5 ) }, 'f' ).name( `view: ${ v }` );
	const fRun = gui.addFolder( 'Checks' );
	fRun.add( { f: reset }, 'f' ).name( 'reset' );
	fRun.add( { f: () => runAttachTest( P, { log } ) }, 'f' ).name( 'attachment test' );
	fRun.add( { f: () => runBench( P, { log } ).then( ( r ) => log( JSON.stringify( r, null, 1 ) ) ) }, 'f' ).name( 'measure' );

	const clock = new THREE.Clock();
	let frames = 0, fpsT = 0, fps = 0, auto = 0;
	// One frame of the page. The display loop calls it with real time; a
	// headless driver calls proof.advance() and gets the same frames from a
	// fixed step, whatever the tab's refresh rate is.
	function frame( dt ) {

		if ( innerWidth === 0 || innerHeight === 0 ) return;
		time += dt;
		if ( state.move ) {

			world.bunkerRoot.position.set( 1.05 + Math.sin( time * 0.9 ) * 0.45, 0, Math.sin( time * 0.6 ) * 0.25 );
			world.bunkerRoot.rotation.y = Math.sin( time * 0.5 ) * 0.7;

		}

		if ( state.deform ) {

			// A shoulder leaning in and out, and a shove now and then.
			const press = Math.max( 0, Math.sin( time * 1.4 ) );
			if ( press > 0 ) world.deformer.press( new THREE.Vector3( 0, 0.85, 0.55 ), new THREE.Vector3( 0, 0, - 1 ), press );
			if ( Math.floor( time * 0.5 ) !== Math.floor( ( time - dt ) * 0.5 ) ) world.deformer.poke( new THREE.Vector3( 0.5, 1.1, 0.2 ), new THREE.Vector3( - 1, 0, - 0.3 ), 1.3 );

		}

		if ( state.autoFire && ( auto += dt ) > 0.18 ) { auto = 0; fireAt( ( Math.random() - 0.5 ) * 0.9, ( Math.random() - 0.5 ) * 0.5 ); }
		world.deformer.update( dt );
		scene.updateMatrixWorld();
		shooter.update( dt );
		painter.update( dt );
		paintClock.now.value = painter.time;
		paintClock.drySpeed.value = state.drySpeed;
		anchors.update( state.anchors );
		if ( dolly ) {

			dolly.t = Math.min( 1, dolly.t + dt / dolly.seconds );
			const k = dolly.t * dolly.t * ( 3 - 2 * dolly.t );
			camera.position.lerpVectors( dolly.from, dolly.to, k );
			controls.target.lerpVectors( dolly.t0, dolly.t1, k );
			if ( dolly.t >= 1 ) dolly = null;

		}

		controls.update();
		renderer.render( scene, camera );
		frames ++; fpsT += dt;
		if ( fpsT > 0.5 ) { fps = frames / fpsT; frames = 0; fpsT = 0; refreshHud(); }

	}

	renderer.setAnimationLoop( () => {

		const dt = Math.min( clock.getDelta(), 0.05 );
		if ( ! state.paused && ! state.stepped ) frame( dt );

	} );

	function refreshHud() {

		const s = painter.stats(), sh = shooter.stats;
		hud.textContent = [
			`${ stage.backend }  ${ renderer.domElement.width }x${ renderer.domElement.height }  ${ fps.toFixed( 0 ) } fps (display)`,
			`layers  panel ${ world.sizes.panel.width }x${ world.sizes.panel.height } @ ${ ( world.sizes.panel.texelM * 1000 ).toFixed( 1 ) } mm   bunker ${ world.sizes.bunker.width }x${ world.sizes.bunker.height } @ ${ ( world.sizes.bunker.texelM * 1000 ).toFixed( 1 ) } mm`,
			`paint memory ${ ( s.bytes / 1048576 ).toFixed( 1 ) } MB, fixed   stamps ${ s.stamps }   queued ${ s.queued }   drips ${ s.drips }   dropped ${ s.dropped }`,
			`fired ${ sh.fired }   breaks ${ sh.breaks }   bounces ${ sh.bounces }   bunker off rest ${ ( world.deformer.amount() * 100 ).toFixed( 1 ) } cm`,
		].join( '\n' );

	}

	setLight( query.get( 'light' ) ?? 'noon' );
	window.proof = {
		P, state, world, painter, shooter, setLight, view, reset, fireAt, log,
		spray: ( n = 60, seed = 5 ) => sprayRandom( P, n, seed ),
		bench: ( o ) => runBench( P, { log, ...o } ),
		attach: ( o ) => runAttachTest( P, { log, ...o } ),
		// Runs `seconds` of the page in fixed steps, without the display loop.
		advance( seconds = 1, dt = 1 / 60 ) {

			state.stepped = true;
			for ( let t = 0; t < seconds - 1e-9; t += dt ) frame( dt );

		},
		ready: true,
	};

}

// Thin rings placed where deformPoint() says each impact now is. If paint
// ever slid on the surface it would leave its ring.
function createAnchors( scene, world ) {

	const geo = new THREE.TorusGeometry( 0.075, 0.0016, 6, 48 );
	const mat = new THREE.MeshBasicNodeMaterial( { color: 0xffffff } );
	const pool = [], q = new THREE.Vector3(), z = new THREE.Vector3( 0, 0, 1 );
	return {
		add( target, rest ) {

			let a = pool.find( ( x ) => ! x.used );
			if ( ! a ) {

				if ( pool.length >= 40 ) a = pool[ 0 ];
				else { a = { mesh: new THREE.Mesh( geo, mat ) }; scene.add( a.mesh ); pool.push( a ); }

			}

			a.used = true; a.target = target; a.point = rest.point.clone(); a.normal = rest.normal.clone();

		},
		clear() { for ( const a of pool ) { a.used = false; a.mesh.visible = false; } },
		update( show ) {

			for ( const a of pool ) {

				a.mesh.visible = show && a.used;
				if ( ! a.mesh.visible ) continue;
				const t = world.targets[ a.target ];
				const local = t.deformer ? t.deformer.deformPoint( a.point, q ) : q.copy( a.point );
				a.mesh.position.copy( local ).addScaledVector( a.normal, 0.004 ).applyMatrix4( t.mesh.matrixWorld );
				a.mesh.quaternion.setFromUnitVectors( z, a.normal.clone().transformDirection( t.mesh.matrixWorld ) );

			}

		},
	};

}
