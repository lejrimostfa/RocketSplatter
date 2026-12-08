// The outdoor vertical slice. This file only assembles systems and runs
// the frame; every system talks through the bus (core/bus.js).
//
//   simulation   world, movers, ballistics, rules, bots        (src/sim, src/ai)
//   persistence  painter, marks: paint, mud, prints, furrows   (src/paint, marks.js)
//   picture      ground, grass, props, players, bodycam, post  (src/game)
//   sound        procedural audio                              (src/audio)
//
// `window.game` exposes the frame to a headless driver: advance(seconds)
// runs fixed steps, demo() plays the acceptance scenario through the same
// inputs as the keyboard.
// What does not depend on the mode (renderer, sky, wood, bodies, lens) is
// built by prepare.js, during the title screen. play( mode ) builds the
// rest. boot.js calls both.

import * as THREE from 'three/webgpu';
import GUI from 'three/addons/libs/lil-gui.module.min.js';
import { measureFrame } from '../render/stage.js';
import { paintClock } from '../paint/applyPaint.js';
import { createWorld } from '../sim/world.js';
import { createBallistics } from '../sim/ballistics.js';
import { createRules } from '../sim/rules.js';
import { solveAim } from '../sim/aim.js';
import { mulberry32 } from '../sim/rng.js';
import { createBot } from '../ai/bot.js';
import { createAudio } from '../audio/index.js';
import { buildColliders, groundAt, SPAWNS, siteNav, siteZones, useSite, FIELD } from './field.js';
import { levelFor } from '../levels/registry.js';
import { createLife } from '../levels/life.js';
import { pickSpot, around, freeExit } from './spawnPick.js';
import { loadLifeModels } from '../levels/lifeModels.js';
import { createVillagerBody } from './villager.js';
import { createGround } from './ground.js';
import { createGrass } from './grass.js';
import { createPuddleRipples } from './puddleRipples.js';
import { createAirLife } from './airLife.js';
import { createProps } from './props.js';
import { treeColliders } from './trunks.js';
import { placeFirs } from './trees.js';
import { createTreePaint } from './treePaint.js';
import { contactTexture } from './wear.js';
import { createMarks } from './marks.js';
import { createFieldHistory } from './fieldHistory.js';
import { createPlayer, CHILD } from './players.js';
import { createBalls } from './balls.js';
import { BODYCAM, TEMPLE } from './ballSize.js';
import { createBodycam } from './bodycam.js';
import { createHud } from './hud.js';
import { createCamOsd } from './camOsd.js';
import { createCamFx } from './camFx.js';
import { createPauseMenu } from './pauseMenu.js';
import { createAutoWipe } from './autoWipe.js';
import { createInput } from './input.js';
import { createDemo } from './demo.js';
import { turnBody, trailHips } from './aimModel.js';
import { updateBrace, createBrace } from './brace.js';
import { createTuck, barrelHit, createReachTest } from './markerClearance.js';
import { BOT_SIGHT } from './markerModel.js';
import { createSoundLog } from '../ai/soundLog.js';
import { BOT_SKILL, DEFAULT_SKILL } from './botSkill.js';
import { paintFor, PAINTS } from './teams.js';
import { createAmmo } from './ammo.js';
import { createHopper } from './hopper.js';
import { BOT_DEFAULTS } from '../ai/botParams.js';
import { applyTemperament, temperamentFor } from '../ai/temperament.js';
import { LOCAL_ID } from './prepare.js';
import { createVaultHint } from './vaultHint.js';
import { chooseLeanReach } from './leanReach.js';
import { chooseLift, createRiser, gunSide } from './riseToFire.js';
import { OUTSIDE_LAYER } from '../render/layers.js';
import { primePass, compileInParallel, watchShadows, compileShadows } from './parallelCompile.js';

// How far the view tilts, radians. Looking further down puts the camera
// inside the collar of the player's own body.
// How far the view pitches. Down to 72 degrees, so a player sees the feet
// and knees. Prone, propped on the elbows: down far enough to see the hands.
const LOOK = { down: - 1.25, up: 1.35, proneDown: - 0.8, proneUp: 0.75 };
const FIRE_INTERVAL = 1 / 9; // balls per second while the trigger is held

/**
 * Builds the chosen place on what prepare.js made, and starts the frame.
 * mode: a level id of levels/registry.js ('match', 'range', 'village',
 * 'temple'...). What a level adds of its own comes through its runtime
 * hooks (the contract is in registry.js).
 */
export async function play( mode, prepared ) {

	const { query, stage, renderer, camera, scene, bus, daylight, wind, clouds, painter, photos, firs, chooseBeyond, body, skin, visor, mask, clock: boot } = prepared;
	// The bodycam post, unless the level brings its own (the temple: the infinitex demo's, templePost.js).
	let post = prepared.post;
	const lap = ( next ) => boot.lap( next ), step = ( text ) => boot.step( text ), times = boot.times;

	// The level: its data (registry.js) and its runtime hooks, if it has any.
	const level = levelFor( mode );
	const run = level.runtime ? ( await level.runtime() ).createRuntime( { level } ) : {};
	const exposed = {};
	const { outdoor } = level;

	// Simulation.
	const solo = level.rivals === 0;
	useSite( level.site );
	if ( run.spawns ) Object.assign( SPAWNS, run.spawns ); // a level may place the teams itself (the elements mode: three a team)
	// The ground beyond and its ferns, built for both places behind the title: this place's stays.
	const { outer, understory } = chooseBeyond( level.beyond );
	const colliders = buildColliders( level.layout ?? level.site );
	// The trunks of the firs around the field or the street: the stand-ins stand at the same spots (props.js).
	if ( outdoor ) colliders.push( ...treeColliders( firs?.spots ?? placeFirs() ) );
	const groundHere = run.ground ? ( x, z ) => run.ground( groundAt( x, z ), x, z ) : groundAt;
	const world = createWorld( { groundAt: groundHere, colliders } );
	// Bots route round walls through the site's waypoints (ai/waypoints.js), where it has them. Elsewhere: null, straight lines.
	world.nav = siteNav( world );
	const ballistics = createBallistics( { bus, world, rng: mulberry32( 11 ) } );
	const rules = createRules( { bus, config: level.rules } );

	// Persistence and picture.
	await step( level.building );
	// The temple bakes its light on the GPU device: it has no WebGL2 path. Say so, instead of a stack trace.
	if ( level.site === 'temple' && stage.backend !== 'WebGPU' ) throw new Error( 'This level needs WebGPU, and this browser did not give it (it fell back to WebGL2). Close the browser fully and open it again, or use a recent Chrome. Check chrome://gpu: WebGPU must read "Hardware accelerated".' );
	const contact = outdoor ? contactTexture( colliders ) : null;
	// A level may draw through its own post, light and floors (the temple: templeView.js).
	const pic = ( await run.picture?.( { renderer, scene, camera, painter, colliders, query, bus, daylight, prepared } ) ) ?? {};
	if ( pic.post ) post = pic.post;
	Object.assign( exposed, pic.expose );
	// Rings in the lane's puddles where someone steps or a ball lands, and the wind's shimmer (puddleRipples.js). Outdoors only.
	const ripples = ! outdoor || query.has( 'noripples' ) ? null : createPuddleRipples( { bus, wind } );
	const ground = pic.groundLayer ? { layer: pic.groundLayer } : createGround( { scene, painter, photo: photos?.leafy_grass, contact, site: pic.groundSite, ripples } );
	const grass = query.has( 'nograss' ) || ! outdoor ? null : createGrass( { scene, layer: ground.layer, colliders, photo: photos?.leafy_grass, contact, wind } );
	// Life in the air: motes glinting toward the sun, gnat swarms, lone flies, dust wisps on the lane (airLife.js). Outdoors only. ?noair: none.
	const air = ! outdoor || query.has( 'noair' ) ? null : createAirLife( { scene, wind, daylight, area: { halfX: FIELD.halfX, halfZ: FIELD.halfZ }, groundAt: ( x, z ) => groundAt( x, z ).y } );
	const props = createProps( { scene, painter, colliders, nets: level.nets } );
	Object.assign( props.paintables, pic.paintables );
	// Indoors: no wood around the place.
	if ( ! outdoor ) { props.woodland.removeFromParent(); firs?.group.removeFromParent(); }
	await run.props?.( { scene, painter, colliders, props } );
	// The real firs, when prepare.js loaded them, replace the stand-in woodland.
	if ( firs ) props.woodland.removeFromParent();
	// Paint on their trunks (treePaint.js): every piece of every trunk stamps the one sleeve mesh.
	if ( firs && outdoor ) {

		const near = createTreePaint( { scene, painter, name: 'treesNear', spots: firs.spots.filter( ( t ) => t.near ) } ).paintable;
		const far = createTreePaint( { scene, painter, name: 'treesFar', spots: firs.spots.filter( ( t ) => ! t.near ) } ).paintable;
		for ( const c of colliders ) if ( c.kind === 'tree' ) props.paintables[ c.id ] = firs.spots[ c.tree ].near ? near : far;

	}

	const marks = createMarks( { bus, painter, paintables: props.paintables, groundLayer: ground.layer } );
	// A used field: old dry paint on the cover and the ground (fieldHistory.js). The match only.
	const history = level.history && ! query.has( 'cleanfield' ) ? createFieldHistory( { bus, marks, world, colliders, colors: PAINTS } ) : null;

	await step( 'Building the players' );
	// `team` dresses the body (home or away). `side` is who fights whom: the team, or in a free for all each player alone.
	const mk = ( id, team, name, spawn, local, seed ) => Object.assign( createPlayer( { id, team, name, local, hideHead: local && ! query.has( 'head' ), spawn, scene, painter, bus, world, seed, body, skin, stature: level.stature === 'child' ? CHILD : 1 } ), { side: level.teams === 'ffa' ? id : team } );
	const you = mk( LOCAL_ID, 'home', 'You', SPAWNS.home[ 0 ], true, 2 );
	const rivals = SPAWNS.away.slice( 0, level.rivals ).map( ( spawn, i ) => mk( `bot${ i + 1 }`, 'away', `Rival ${ i + 1 }`, spawn, false, 5 + 3 * i ) );
	const allies = SPAWNS.home.slice( 1, 1 + ( level.allies ?? 0 ) ).map( ( spawn, i ) => mk( `ally${ i + 1 }`, 'home', `Ally ${ i + 1 }`, spawn, false, 11 + 3 * i ) );
	const players = [ you, ...allies, ...rivals ];
	const byId = Object.fromEntries( players.map( ( p ) => [ p.id, p ] ) );
	// The level's own people and things (SPLAT!'s adults, the range's boards).
	Object.assign( exposed, await run.players?.( { bus, world, rules, you, players, scene, painter, marks, body, skin, colliders, props } ) );
	for ( const p of players ) { rules.addPlayer( { id: p.id, team: p.side } ); marks.addPlayer( p.id, p ); }
	// On the range nobody is left to beat. A side that never loses and no
	// clock keep the round live, so the marker fires as in a match.
	if ( solo ) { rules.addPlayer( { id: 'boards', team: 'away' } ); rules.config.roundTime = Infinity; }
	// "Space: vault" on the HUD while a vaultable cover is in reach ahead.
	const vaultHint = createVaultHint( { bus, world, colliders, playerId: you.id } );
	// What lives in a living level (levels/life.js, site zones): staff who catch shooters, civilians who flee.
	// Its people are drawn with the Meshy bodies its zones name (levels/lifeModels.js). Paint on a staff
	// member lands on the person he is drawn as, not on his hidden mannequin, as on the village's mayor.
	const lifeModels = await loadLifeModels( siteZones() );
	const makeLook = ( { id, model, height, player } ) => {

		if ( ! lifeModels[ model ] ) return null;
		const look = createVillagerBody( { scene, bus, adultId: id, gltf: lifeModels[ model ], height, painter } );
		if ( look.paint ) marks.addPlayer( id, { mannequin: look.paint, layer: look.layer, mover: player.mover } );
		return look;

	};
	const life = createLife( { bus, world, rules, players, zones: siteZones(), scene, rng: mulberry32( 91 ), models: lifeModels, makeLook, painter, paintable: ( id, paint ) => marks.addPlayer( id, { mannequin: paint, layer: paint.layer, mover: null } ), makeBody: ( o ) => {

		const a = createPlayer( { ...o, team: 'staff', local: false, scene, painter, bus, world, seed: 20, body, skin } );
		marks.addPlayer( a.id, a );
		return a;

	} } );
	const aimFor = ( o ) => solveAim( { ...o, params: ballistics.params } );
	const bots = players.filter( ( p ) => ! p.local ).map( ( p, i ) => ( { player: p, brain: createBot( { id: p.id, team: p.side, world, params: BOT_SKILL[ DEFAULT_SKILL ], rng: mulberry32( 40 + i ), solveAim: aimFor, temperament: temperamentFor( i ) } ) } ) );
	run.bots?.( bots ); // a level may give the bots a goal (the elements mode: a point to take)
	const balls = createBalls( { scene, ballistics, bus, sunDir: daylight.uniforms.sunDir, viewHeight: () => renderer.domElement.height, look: level.ballLook === 'temple' ? TEMPLE : BODYCAM } );

	// Grip to muzzle, the arm of the marker when it is lowered away from
	// cover, and grip to stock, on the other side of that pivot.
	const markerLength = ( p ) => { const m = p.mannequin.markerModel?.muzzle; return m ? - m.position.z : 0.5; };
	const stockLength = ( p ) => p.mannequin.markerModel?.butt?.position.z ?? 0.35;
	// The lens decides the field of view (post.js, lens.js).
	const bodycam = createBodycam( { camera, bus, playerId: you.id, world, markerLength: markerLength( you ), stockLength: stockLength( you ), settings: { fov: post.setLens( post.settings.lens ).fov } } );
	run.life?.( life );
	const names = { ...Object.fromEntries( players.map( ( p ) => [ p.id, p.name ] ) ), ...life.names, ...( level.allies ? { home: 'Your team', away: 'The rival team' } : {} ) };
	const hud = createHud( { bus, localId: you.id, names, mode } );
	// The camera's data, top right (camOsd.js): REC, the clock, the time played, the scores, the frames a second,
	// and the body when it is hit. It listens to the bus only.
	const camOsd = createCamOsd( { bus, parent: hud.root, canvas: renderer.domElement, localId: you.id, mine: [ you.id, you.side ], names } );
	// The interface as a camera's screen shows it: pixels, a colour fringe, a glitch now and then (camFx.js).
	const camFx = createCamFx( { bus, localId: you.id } );
	// Some windows refuse to capture the mouse. The game then plays with a free one, and says so.
	const input = createInput( { element: renderer.domElement, onFreeMouse: ( on ) => {

		pauseMenu.setFreeMouse( on );
		hud.setNotice( on ? 'This window does not let the game capture the mouse. Move the mouse to look, and hold it near an edge of the view to keep turning. For a captured mouse, open ' + location.origin + ' in Chrome or Safari.' : null );

	} } );
	// Escape: the game stops and a menu shows what can be done (pauseMenu.js).
	// It emits pausedChanged; the display loop then only shows the frame.
	const pauseMenu = createPauseMenu( {
		bus, canvas: renderer.domElement, mode,
		onNewRound: () => newRound(), onSettings: () => gui.open(),
		extra: level.keys,
	} );
	let paused = false;
	bus.on( 'pausedChanged', ( e ) => { paused = e.paused; } );
	const autoWipe = createAutoWipe();
	const ear = new THREE.Vector3();
	const audio = createAudio( {
		bus, localPlayerId: you.id,
		colliderSurface: ( id ) => colliders.find( ( c ) => c.id === id )?.surface,
		occlusion: ( p ) => { const h = world.segmentCast( ear, p, { ignorePlayerId: you.id } ); return h && ! h.playerId && h.t < 0.97 ? 0.8 : 0; },
	} );

	bus.on( 'playerEliminated', ( e ) => { if ( byId[ e.playerId ] ) { byId[ e.playerId ].alive = false; byId[ e.playerId ].ammo.cancel(); } } );
	// Points mode (sim/rulesPoints.js): back in at the spawn farthest from the others; into the cell and out by its door.
	const place = ( p, at ) => {

		p.mover.teleport( { x: at.x, y: 0, z: at.z }, at.yaw );
		p.aim.yaw = at.yaw; p.aim.pitch = 0; p.bodyYaw = at.yaw;
		if ( p === you ) { you.bodyYaw = at.yaw; input.state.yaw = at.yaw; input.state.pitch = 0; bodycam.aim.reset(); }

	};
	// Never on somebody (game/spawnPick.js): a place is judged against every other body, up or down, and the staff.
	const spawnRng = mulberry32( 77 ), everybody = ( p ) => [ ...players.filter( ( o ) => o !== p ), ...( life.staff?.members ?? [] ).map( ( m ) => m.player ) ].map( ( o ) => o.mover.state.pos );
	const farthestSpawn = ( p ) => pickSpot( [ ...SPAWNS.home, ...SPAWNS.away ], everybody( p ), { rng: spawnRng, share: 0.8 } );
	const cell = siteZones().cell, inCell = new Set();
	bus.on( 'playerRespawned', ( e ) => { const p = byId[ e.playerId ]; if ( ! p ) return; p.alive = true; p.ammo.refill(); place( p, run.spawn?.( p ) ?? farthestSpawn( p ) ); } );
	bus.on( 'playerJailed', ( e ) => {

		const p = byId[ e.playerId ];
		if ( ! p || ! cell ) return;
		p.ammo.cancel();
		// The place in the cell with the most room from those already in it.
		place( p, pickSpot( cell.inside, [ ...inCell ].map( ( id ) => byId[ id ].mover.state.pos ), { rng: spawnRng } ) );
		inCell.add( p.id );

	} );
	// Out by a way nobody stands at (spawnPick.js freeExit), or a step beside it when somebody does: two let out together do not come out on one spot.
	bus.on( 'playerReleased', ( e ) => {

		const p = byId[ e.playerId ];
		inCell.delete( e.playerId );
		if ( ! p || ! cell ) return;
		const others = [ ...players.filter( ( o ) => o !== p && ! inCell.has( o.id ) ), ...( life.staff?.members ?? [] ).map( ( m ) => m.player ) ].map( ( o ) => o.mover.state.pos );
		const out = freeExit( cell.exits ?? [ cell.exit ], others, { rng: spawnRng } );
		place( p, pickSpot( around( out, { r: 1.1, ok: ( x, z ) => world.nav?.standable?.( x, z ) ?? true } ), everybody( p ).filter( ( o ) => Math.hypot( o.x - out.x, o.z - out.z ) < 3 ), { rng: () => 0 } ) );

	} );
	// Paint carried (ammo.js): a hopper and pods each. On the range the pods never run out (level.pods). In SPLAT! they can be confiscated.
	for ( const p of players ) p.ammo = createAmmo( { bus, playerId: p.id, params: level.pods !== undefined ? { pods: level.pods } : {} } );
	// The hopper on each marker follows its load, ball for ball (hopper.js):
	// a simulated heap, the lid, the pod. The stand-in body has none.
	players.forEach( ( p, i ) => { const model = p.mannequin.markerModel; if ( model?.hopperModel ) p.hopper = createHopper( { bus, playerId: p.id, model, capacity: p.ammo.state.capacity, ballColor: PAINTS, paints: level.paints, scene, floorY: () => p.mover.state.pos.y, seed: 3 + i } ); } );
	run.bodies?.( players );
	// A bot dodges across the ball's flight (passDir) and may fall back when hit (ai/botEvade.js).
	bus.on( 'paintballPassed', ( e ) => { const p = byId[ e.listenerId ]; if ( p ) { p.nearMisses ++; p.passDir = e.dir ?? null; } } );
	bus.on( 'hitAdjudicated', ( e ) => { const p = byId[ e.victimId ]; if ( p ) p.hits = ( p.hits ?? 0 ) + 1; } );

	let time = 0;
	const soundLog = createSoundLog( bus, () => time ); // bus: shotFired, footstep; the bots hear them
	let started = false, demo = null, stepped = false, frames = 0, fpsT = 0, fps = 0, spectate = null;
	const tmp = new THREE.Vector3(), sunNdc = new THREE.Vector3(), fwd = new THREE.Vector3(), axis = new THREE.Vector3(), flipQ = new THREE.Quaternion();
	const neutral = ( p ) => ( { moveX: 0, moveZ: 0, yaw: p.aim.yaw, pitch: p.aim.pitch, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false } );

	function newRound() {

		rules.reset();
		inCell.clear();
		ballistics.clear();
		for ( const d of props.deformers ) d.reset();
		for ( const p of players ) { p.respawn(); p.ammo.refill(); }
		run.newRound?.();
		life.reset();
		input.state.yaw = you.aim.yaw; input.state.pitch = 0; input.reset();
		you.bodyYaw = you.aim.yaw;
		bodycam.aim.reset();
		rules.startRound();

	}

	// Cover between a player's body and the muzzle, or null (markerClearance.js).
	const barrelCut = ( p ) => p.butt ? barrelHit( world, p.id, axis.set( p.mover.state.pos.x, p.butt.y, p.mover.state.pos.z ), p.butt, p.muzzle ) : null;

	// Cover close ahead of the muzzle along `dir`, for a ball of real size.
	const BALL = { ignorePlayerId: null, radius: 0.0087 };
	function pathCut( p, dir ) {

		BALL.ignorePlayerId = p.id;
		const l = Math.hypot( dir.x, dir.y, dir.z ) || 1;
		const h = world.segmentCast( p.muzzle, tmp.set( dir.x, dir.y, dir.z ).multiplyScalar( 1.5 / l ).add( p.muzzle ), BALL );
		return !! h && ! h.playerId;

	}

	// A bot fires from cover as the player does (riseToFire.js). Over low cover it peeks
	// crouched and comes up on its knee, standing only when that cannot clear its bore.
	// A crouched bot that fires or sights rises the same way. A lean steps far enough for its marker.
	const BOT_DROP = { eyeDrop: BOT_SIGHT.eyeDrop + 0.02 };
	function fireFromCover( p, brain, out, dt ) {

		const s = p.mover.state, i = out.input;
		if ( ! p.alive ) return;
		p.riser ??= createRiser( BOT_DROP );
		if ( brain.state.mode === 'peek' && ! i.lean && ! i.crouch && chooseLift( world, { ...s, posture: 'crouch' }, p.id, i.yaw, i.pitch, p.mover.params, BOT_DROP ) !== null ) i.crouch = true;
		if ( i.crouch ) i.eyeLift = p.riser.lift( dt, world, s, p.id, i.yaw, i.pitch, p.mover.params, !! out.sight || brain.state.mode === 'peek', !! out.fire );
		if ( i.lean ) i.leanReach = chooseLeanReach( world, s, Math.sign( i.lean ), p.id, 6, { gun: gunSide( p.eye, p.muzzle, p.aim.yaw ), drop: BOT_DROP.eyeDrop } );

	}

	function tryFire( p, dirOverride = null ) {

		const s = p.mover.state;
		if ( ! p.alive || rules.state !== 'live' || p.cooldown > 0 || s.mode === 'vault' || rules.isJailed( p.id ) ) return false;
		if ( s.mode === 'ground' && s.speed > 5.2 && s.posture === 'stand' ) return false; // marker is down while sprinting
		if ( run.holdFire?.( p ) ) return false;
		// No ball, no shot: an empty hopper clicks, a marker being loaded does nothing.
		if ( ! p.ammo.canFire() ) { p.ammo.dry(); return false; }
		let dir = dirOverride, origin = p.muzzle;
		if ( ! dir ) {

			// The ball leaves along the bore, not along the eye: the bore carries
			// the marker's lag, the breath, the step. It is zeroed at 30 m.
			bodycam.boreDirection( p.aim.yaw, p.aim.pitch, fwd );
			dir = tmp.copy( p.eye ).addScaledVector( fwd, 30 ).sub( p.muzzle );

		}

		// Cover between the body and the muzzle: the ball breaks on it, on
		// the shooter's side. It starts just off the surface, heading in.
		const cut = barrelCut( p );
		if ( cut ) {

			origin = cut.point.addScaledVector( cut.normal, 0.03 );
			dir = cut.dir.addScaledVector( cut.normal, - 0.6 );

		}

		// The ball leaves the hopper first: the shot has the colour of that ball
		// (hopper.js). A body without a hopper draws a colour by chance.
		p.ammo.spend();
		const color = p.hopper ? p.hopper.shotColor : paintFor( ( p.shots = ( p.shots ?? 0 ) + 1 ) + players.indexOf( p ) * 97 );
		// A level may change the ball (SPLAT!: soap).
		const special = run.ball?.( p, you );
		ballistics.fire( { shooterId: p.id, origin, dir, kind: special?.kind ?? 'paint', color: special?.color ?? color, t: time } );
		p.cooldown = FIRE_INTERVAL;
		return true;

	}

	function frame( dt ) {

		run.beforeFrame?.( camera, dt );

		if ( innerWidth === 0 || innerHeight === 0 ) return;
		time += dt;
		const live = rules.state === 'live';

		// Local player: keyboard, or the scripted scenario.
		const read = input.read();
		let move = read.move, edges = read.edges;
		if ( demo ) { const d = demo( you, dt ); move = d.move; edges = { ...edges, fire: d.edges.fire, aim: d.edges.aim }; if ( d.done ) demo = null; } else { you.aim.yaw = move.yaw; you.aim.pitch = move.pitch; }
		if ( edges.restart ) newRound();
		if ( edges.reload && you.alive && live ) you.ammo.startReload();
		// Loading takes both hands and a body that is not thrown about. A bot
		// loads as soon as it is empty.
		for ( const p of players ) {

			const st = p.mover.state, steady = st.mode === 'ground' && ! ( st.speed > 5.2 && st.posture === 'stand' );
			if ( ! steady ) p.ammo.cancel();
			else if ( ! p.local && p.alive && live && ( p.ammo.state.hopper === 0 || p.wantReload ) ) p.ammo.startReload();
			p.ammo.update( dt );

		}

		// The visor wipes itself after 5 s standing still (autoWipe.js). V still works.
		const wipeNow = autoWipe.update( dt, { speed: you.mover.state.speed, firing: !! edges.fire, busy: you.ammo.state.reloading, alive: you.alive } );
		if ( edges.wipe || wipeNow ) visor.wipe();
		run.edges?.( edges );
		if ( edges.settings ) gui._closed ? gui.open() : gui.close();
		// The hips trail the view and limit it: a prone body pivots slowly and
		// cannot look far behind or straight up.
		if ( ! demo ) {

			const st = you.mover.state, prone = st.mode === 'ground' && st.posture === 'prone';
			const tb = turnBody( dt, st, you.bodyYaw ?? move.yaw, move.yaw, bodycam.sight );
			you.bodyYaw = tb.bodyYaw;
			const pitch = prone ? Math.max( LOOK.proneDown, Math.min( LOOK.proneUp, move.pitch ) ) : Math.max( LOOK.down, Math.min( LOOK.up, move.pitch ) );
			input.state.yaw = tb.aimYaw; input.state.pitch = pitch;
			move = { ...move, yaw: tb.aimYaw, pitch, bodyYaw: tb.bodyYaw };
			you.aim.yaw = tb.aimYaw; you.aim.pitch = pitch;

		} else you.bodyYaw = trailHips( dt, you.mover.state, you.bodyYaw, you.aim.yaw, bodycam.sight ); // a scripted body turns its hips as a bot does

		// Head down on a ceiling (movement.js invert): the view is rolled over, so left and right swap for the keys and the mouse.
		input.state.flip = !! you.mover.state.inverted;
		if ( input.state.flip ) move = { ...move, moveX: - move.moveX, lean: - move.lean };
		// Sighting: a careful walk, no sprint, a slower hand.
		const aiming = !! edges.aim && you.alive;
		if ( aiming ) move = { ...move, moveX: move.moveX * 0.5, moveZ: move.moveZ * 0.5, sprint: false };
		// A lean is a sidestep of 0.3 to 0.6 m: the smallest that clears the eye's line and the marker's (leanReach.js).
		if ( move.lean && you.alive ) move = { ...move, leanReach: chooseLeanReach( world, you.mover.state, Math.sign( move.lean ), you.id ?? LOCAL_ID, 6, { gun: gunSide( you.eye, you.muzzle, you.aim.yaw ) } ) };
		// Crouched behind low cover, the sight or the trigger brings the body up until the bore clears (riseToFire.js).
		you.riser ??= createRiser();
		if ( you.alive ) move = { ...move, eyeLift: you.riser.lift( dt, world, you.mover.state, you.id, you.aim.yaw, you.aim.pitch, you.mover.params, aiming, !! edges.fire ) };
		input.state.zoom = 1 - 0.45 * bodycam.sight;
		hud.setDot( settings.dot || bodycam.sight > 0.6 );
		// The dot shows where the bore points 20 m out, so it wanders with the hands.
		bodycam.boreDirection( you.aim.yaw, you.aim.pitch, fwd );
		sunNdc.copy( camera.position ).addScaledVector( fwd, 20 ).project( camera );
		const dotAt = post.toScreen( sunNdc.x * 0.5 + 0.5, 0.5 - sunNdc.y * 0.5 ); // through the lens distortion
		hud.setDotAt( dotAt.x, dotAt.y );
		// The eye focuses past the hopper when sighting: it thins out.
		const hopper = you.mannequin.markerModel?.hopper;
		if ( hopper ) hopper.material.opacity = 0.45 - 0.3 * bodycam.sight;
		// A level may hold a body (the elements mode: frozen, slowed).
		if ( run.move ) move = run.move( you, move );
		you.mover.step( dt, live || rules.state === 'ended' ? move : neutral( you ) );
		// The mover may refuse to turn the hips into a wall (a prone body in the
		// pipe): turnBody then limits the view around where they really point.
		if ( ! demo && you.alive ) you.bodyYaw = you.mover.state.bodyYaw;
		vaultHint.update( live && you.alive ? you.mover.state : { mode: 'off' }, you.mover.params );

		// Bots: same mover, same marker, their own eyes and ears.
		const sounds = soundLog.take();
		for ( const { player: p, brain } of bots ) {

			const s = p.mover.state;
			// A player in the cell is out of the fight: no target, and nobody's ally.
			const enemies = players.filter( ( o ) => o.side !== p.side ).map( ( o ) => ( { id: o.id, pos: o.mover.state.pos, vel: o.mover.state.vel, eyeHeight: o.mover.state.eyeHeight, alive: o.alive && ! rules.isJailed( o.id ) } ) );
			const allies = players.filter( ( o ) => o.side === p.side && o !== p ).map( ( o ) => ( { id: o.id, pos: o.mover.state.pos, alive: o.alive } ) );
			// During the scripted run the rivals stand down, so the run can finish.
			const out = brain.think( dt, s, { t: time, enemies, allies, nearMisses: p.nearMisses, passDir: p.passDir, hits: p.hits ?? 0, ammo: p.ammo.state, sounds, selfAlive: p.alive && live && ! demo && ! rules.isJailed( p.id ) } );
			p.nearMisses = 0; p.hits = 0;
			// Chased by the staff: it runs, and holds its fire.
			const chaser = live && p.alive && ! rules.isJailed( p.id ) ? life.threatFor( p.id, s.pos ) : null;
			if ( chaser ) { Object.assign( out, life.flee( p, chaser, [ ...SPAWNS.home, ...SPAWNS.away ] ) ); brain.state.yaw = out.input.yaw; }
			p.aim.yaw = out.input.yaw; p.aim.pitch = out.input.pitch;
			fireFromCover( p, brain, out, dt );
			p.mover.step( dt, live ? ( run.move ? run.move( p, out.input ) : out.input ) : neutral( p ) );
			p.wantFire = live ? out.fire : null;
			p.wantSight = live && out.sight;
			p.wantReload = live && !! out.reload;

		}

		// Bodies, hit shapes, eyes.
		const markerState = bodycam.markerState( dt, you.mover.state, you.aim.yaw, you.aim.pitch, aiming, you.butt && you.alive ? you : null, you.ammo.state.reloading );
		for ( const p of players ) {

			p.cooldown = Math.max( 0, p.cooldown - dt );
			// A bot keeps its marker out of cover by the same rules as the player.
			let offsets = markerState;
			if ( ! p.local ) {

				// Seen from outside, a bot sights with its own hold (markerModel.js BOT_SIGHT).
				p.tuck ??= createTuck( { world, id: p.id, length: markerLength( p ), stock: stockLength( p ), params: { eyeDrop: BOT_SIGHT.eyeDrop } } );
				offsets = p.offsets ??= { pull: 0, lower: 0, swayX: 0, swayY: 0, recoil: 0, sight: 0, load: 0, cant: BOT_SIGHT.cant, cheek: BOT_SIGHT.cheek, sightAt: BOT_SIGHT.sightAt };
				if ( p.butt && p.alive ) {

					const T = p.tuck.update( dt, { pos: p.mover.state.pos, aimYaw: p.aim.yaw, aimPitch: p.aim.pitch, eye: p.eye, butt: p.butt, muzzle: p.muzzle, pull: offsets.pull, lower: offsets.lower } );
					// Loading: the marker comes up in front of the chest, as the player's does.
					offsets.load += ( ( p.ammo.state.reloading ? 1 : 0 ) - offsets.load ) * Math.min( 1, dt * 6 );
					offsets.pull = T.pull; offsets.lower = T.lower;
					// With a target in view the marker comes up on the sight, as the
					// player's does: that is what carries the bore over low cover.
					offsets.sight += ( ( p.wantSight && T.canSight && ! p.ammo.state.reloading ? 1 : 0 ) - offsets.sight ) * Math.min( 1, dt * 9 );
					// The marker rides the steps: the muzzle dips at each footfall and swings with the hips,
					// less on the sight. Seen only: a bot's ball leaves along its aim (tryFire), not along this.
					const bs = p.mover.state, gait = bs.mode === 'ground' ? 0.011 * Math.min( bs.speed ?? 0, 4 ) * ( 1 - 0.6 * offsets.sight ) : 0;
					offsets.swayX = Math.sin( bs.stride ?? 0 ) * 0.7 * gait; offsets.swayY = - Math.abs( Math.sin( bs.stride ?? 0 ) ) * gait;

				}

			}

			// The reload's gestures go into the pose. Then the hopper moves with
			// the posed marker, and its balls with it.
			const reload = p.hopper?.before( dt );
			// The elbows bend round cover (markerClearance.js createReachTest).
			p.reachTest ??= createReachTest( world, p.id );
			// Gravity inverted: the body is posed upright with its feet at the anchor, then turned over about the
			// way it faces. So the pose gets the aim it must have before that turn: the pitch and the hips mirrored.
			const ms = p.mover.state, inv = !! ms.inverted;
			// A bot's hips trail its aim, as the player's trail the view: the chest and
			// the head turn first, the feet step after (mannequinFeet.js). On a ladder the mover holds them.
			if ( ! p.local ) p.bodyYaw = ! p.alive ? p.bodyYaw ?? p.aim.yaw : ms.mode === 'ladder' ? ms.bodyYaw ?? p.aim.yaw : trailHips( dt, ms, p.bodyYaw, p.aim.yaw, offsets.sight );
			const posed = inv ? Object.assign( p.upright ??= {}, ms, { eyeHeight: - ms.eyeHeight } ) : ms;
			p.mannequin.pose( posed, dt, { aimYaw: p.aim.yaw, aimPitch: inv ? - p.aim.pitch : p.aim.pitch, bodyYaw: inv ? 2 * p.aim.yaw - p.bodyYaw : p.bodyYaw, alive: p.alive, firstPerson: p.local && ! spectate, marker: offsets, reload, reachTest: p.reachTest } );
			if ( inv ) {

				const root = p.mannequin.root;
				root.quaternion.premultiply( flipQ.setFromAxisAngle( axis.set( - Math.sin( p.aim.yaw ), 0, - Math.cos( p.aim.yaw ) ), Math.PI ) );
				root.updateMatrixWorld( true );

			}
			p.tone.value = p.mannequin.dead ?? 0; // the outfit greys as the marker goes up (players.js)
			p.hopper?.after( dt );
			p.mannequin.eyeWorld( p.eye );
			p.mannequin.muzzleWorld( p.muzzle, p.muzzleDir );
			// The end of the stock, for the clearance rules. The stand-in body has none.
			const stock = p.mannequin.markerModel?.butt;
			if ( stock ) stock.getWorldPosition( p.butt ??= new THREE.Vector3() );
			world.setPlayerShape( p.id, p.mannequin.hitCapsules(), p.local ? p.mover.state.bodyYaw ?? p.mover.state.yaw : p.bodyYaw ); // the yaw: a hit knows the front from the back
			ballistics.setListener( p.id, p.eye );

		}

		// Fire. A shot waits a moment while the body comes up behind its cover (riseToFire.js).
		if ( edges.fire && you.riser.mayFire( dt, !! barrelCut( you ), you.mover.state, you.mover.params, bodycam.tuck.out.lower ) ) tryFire( you );
		// A bot holds its fire while its own cover stands in front of the muzzle,
		// or in the first metre and a half of the ball's way.
		for ( const { player: p } of bots ) if ( p.wantFire && ! barrelCut( p ) && ! pathCut( p, p.wantFire.dir ) ) tryFire( p, p.wantFire.dir );

		// The level's own people perceive, think and move after the players have (SPLAT!'s adults).
		run.update?.( dt, live, time );
		life.update( dt, live );
		ballistics.step( dt, time );
		rules.update( dt );

		// Leaning on cover: it holds after the push (brace.js), steadies the
		// bore, thuds once, and keeps an inflatable pushed in.
		for ( const p of players ) {

			const st = p.mover.state, c = st.contact;
			const B = updateBrace( dt, p.braceState ??= createBrace(), st );
			st.brace = B.value;
			if ( B.touched ) bus.emit( 'coverTouched', { playerId: p.id, colliderId: c.colliderId, point: { ...c.point }, surface: colliders.find( ( k ) => k.id === c.colliderId )?.surface, strength: B.strength } );
			const target = c?.colliderId ? props.paintables[ c.colliderId ] : null;
			const pressure = Math.max( c?.pressure ?? 0, 0.4 * B.value );
			if ( ! target?.deformer || ! ( pressure > 0.05 ) ) continue;
			tmp.set( c.point.x, p.mover.state.pos.y + p.mover.state.eyeHeight * 0.7, c.point.z );
			target.deformer.press( target.mesh.worldToLocal( tmp.clone() ), target.toLocalDir( new THREE.Vector3( - c.normal.x, 0, - c.normal.z ) ), pressure );

		}

		props.update( dt );
		run.lateUpdate?.( dt );
		history?.update();
		painter.update( dt );
		paintClock.now.value = painter.time;
		wind.update( dt );
		clouds?.update( dt );
		ripples?.update( dt );
		grass?.update( time );
		balls.update( camera, dt );
		visor.update( dt, you.mover.state );
		bodycam.update( dt, you.mover.state, you.aim.yaw, you.aim.pitch, you.eye );
		run.view?.( camera, dt ); // a level may turn the view (the elements mode: rolled over on a ceiling)
		// A fixed outside camera, for checking bodies and marks (game.spectate).
		if ( spectate ) { camera.position.fromArray( spectate.pos ); camera.lookAt( ...spectate.target ); camera.updateMatrixWorld(); }
		// The mask's frame follows the eye, a millimetre late (maskFrame.js). Not in an outside view,
		// and not in the temple, whose own picture has no lens and no visor (templePost.js).
		mask.update( dt, { visible: ! spectate && post === prepared.post && post.settings.visor } );
		air?.update( dt, camera ); // after the camera has moved: the motes' box follows it
		daylight.follow( tmp.set( you.mover.state.pos.x, 0, you.mover.state.pos.z ), camera );

		// The sun through the visor: where it is on screen, and whether cover hides it.
		const sun = daylight.uniforms.sunDir.value;
		sunNdc.copy( camera.position ).addScaledVector( sun, 50 ).project( camera );
		const ahead = fwd.set( 0, 0, - 1 ).applyQuaternion( camera.quaternion ).dot( sun ) > 0;
		const blocked = world.segmentCast( camera.position, tmp.copy( camera.position ).addScaledVector( sun, 40 ), { ignorePlayerId: you.id } );
		const u = post.uniforms;
		u.sunUV.value.set( sunNdc.x * 0.5 + 0.5, 0.5 - sunNdc.y * 0.5 );
		u.sunVis.value += ( ( ahead && ! blocked ? 1 : 0 ) - u.sunVis.value ) * Math.min( 1, dt * 8 );
		// The shafts find what blocks the sun on screen: they only need it in front.
		u.sunAhead.value += ( ( ahead ? 1 : 0 ) - u.sunAhead.value ) * Math.min( 1, dt * 8 );
		u.fog.value = visor.state.fog;
		// The lens focuses on what the view points at.
		const seen = world.segmentCast( camera.position, tmp.copy( camera.position ).addScaledVector( fwd.set( 0, 0, - 1 ).applyQuaternion( camera.quaternion ), 60 ), { ignorePlayerId: you.id } );
		post.focusAt( seen ? seen.t * 60 : 60 );

		ear.copy( camera.position );
		audio.setListener( camera.position, fwd.set( 0, 0, - 1 ).applyQuaternion( camera.quaternion ), tmp.set( 0, 1, 0 ).applyQuaternion( camera.quaternion ) );
		audio.setExertion( you.mover.state.exertion );
		post.setExertion?.( you.mover.state.exertion );

		post.render( dt );
		frames ++; fpsT += dt;
		if ( fpsT > 0.5 ) { fps = frames / fpsT; frames = 0; fpsT = 0; bus.emit( 'frameRate', { fps } ); refreshHud(); }

	}

	function refreshHud() {

		const s = you.mover.state, ps = painter.stats();
		if ( rules.state === 'countdown' ) hud.setTop( `Round starts in ${ Math.ceil( rules.countdownLeft ) }` );
		hud.setStats( settings.stats ? `${ stage.backend } ${ renderer.domElement.width }x${ renderer.domElement.height }${ camOsd.settings.on ? '' : ` ${ fps.toFixed( 0 ) } fps` }  exposure ${ post.exposure.toFixed( 2 ) }\n${ s.mode } ${ s.posture } ${ s.speed.toFixed( 1 ) } m/s on ${ s.surface }  exertion ${ s.exertion.toFixed( 2 ) }  fog ${ visor.state.fog.toFixed( 2 ) }  bore off ${ ( bodycam.aim.out.error * 57.3 ).toFixed( 1 ) } deg, stance x${ bodycam.aim.out.stability.toFixed( 2 ) }\npaint ${ ( ps.bytes / 1048576 ).toFixed( 0 ) } MB in ${ ps.layers } layers  stamps ${ ps.stamps }  queued ${ ps.queued }  drips ${ ps.drips }\nsplats ${ marks.stats.splats }  prints ${ marks.stats.prints }  furrows ${ marks.stats.furrows }  transfers ${ marks.stats.transfers }` : '' );

	}

	// Settings: camera comfort, calibration of the paintball, rules.
	const settings = { stats: true, dot: false, sun: daylight.state.elevation, rivals: DEFAULT_SKILL };
	const gui = new GUI( { title: 'Settings (Tab)' } );
	const fCam = gui.addFolder( 'Camera' );
	fCam.add( bodycam.settings, 'stabilization', 0, 1, 0.01 );
	fCam.add( bodycam.settings, 'intensity', 0, 1.5, 0.01 ).name( 'motion intensity' );
	fCam.add( bodycam.settings, 'handheld', 0, 2, 0.01 ).name( 'balance sway and tremor' );
	fCam.add( post.settings, 'strain', 0, 2, 0.01 ).name( 'exhaustion blur and dark edges' );
	fCam.add( post.settings, 'lens', 0, 1, 0.01 ).name( 'lens (wide to fisheye)' ).onChange( ( v ) => { bodycam.settings.fov = post.setLens( v ).fov; } );
	fCam.add( bodycam.settings, 'fov', 55, 110, 1 ).listen();
	fCam.add( bodycam.settings, 'aimZoom', 1, 1.8, 0.01 ).name( 'zoom when sighting (1: none)' );
	fCam.add( bodycam.settings, 'torso', 0, 1, 0.01 ).name( 'view follows the chest (lag)' );
	fCam.add( bodycam.settings, 'torsoMax', 0, 1.2, 0.01 ).name( 'chest lag at most (rad)' );
	fCam.add( bodycam.settings, 'chestDrop', 0, 0.45, 0.01 ).name( 'camera below the eye (m)' );
	fCam.add( bodycam.settings, 'chestForward', 0, 0.25, 0.01 ).name( 'camera ahead of the chest (m)' );
	fCam.add( bodycam.settings, 'ready', 0, 1, 0.01 ).name( 'marker at the ready (0: shoulder)' );
	fCam.add( post.settings, 'distortion', 0, 1, 0.01 ).name( 'lens distortion' ).listen();
	fCam.add( post.settings, 'dof', 0, 2, 0.01 ).name( 'depth of field' );
	fCam.add( post.settings, 'veil', 0, 3, 0.01 ).name( 'highlight veil' );
	fCam.add( post.settings, 'sharpen', 0, 2, 0.01 ).name( 'digital sharpening' );
	fCam.add( post.settings, 'chroma', 0, 1.6, 0.01 ).name( 'colour softness' );
	fCam.add( post.settings, 'sensor', 0, 1.5, 0.01 ).name( 'sensor curve (clip, lift, wash)' );
	fCam.add( post.settings, 'saturation', 0.3, 1.2, 0.01 ).name( 'colour saturation (1 is the renderer)' );
	fCam.add( post.settings, 'grain', 0, 1.5, 0.01 ).name( 'sensor noise' );
	fCam.add( post.settings, 'visor' ).name( 'mask and visor' );
	fCam.add( mask.settings, 'on' ).name( 'mask frame in 3D (off: flat)' );
	fCam.add( post.settings, 'autoExposure' ).name( 'auto exposure' );
	fCam.add( post.settings, 'shafts', 0, 2, 0.01 ).name( 'sun shafts' );
	if ( post.light.aoNode ) fCam.add( post.light.uniforms.ao, 'value', 0, 1.5, 0.01 ).name( 'ambient occlusion' );
	if ( post.light.options.blur ) fCam.add( post.light.uniforms.shutter, 'value', 0, 1, 0.01 ).name( 'motion blur (shutter)' );
	const sunHeight = fCam.add( settings, 'sun', 5, 80, 1 ).name( 'sun height' ).onChange( ( v ) => daylight.set( { elevation: v } ) );
	if ( daylight.photo || ! outdoor ) sunHeight.disable(); // the picture of the sky fixes it; indoor rooms have their own sun
	fCam.add( settings, 'dot' ).name( 'aim dot always' );
	fCam.add( camOsd.settings, 'on' ).name( 'camera data (REC, clock)' ).onChange( camOsd.refresh );
	fCam.add( camFx.settings, 'amount', 0, 1.5, 0.01 ).name( 'interface glitch (0: none)' ).onChange( camFx.apply );
	fCam.add( settings, 'stats' );
	const fBall = gui.addFolder( 'Paintball (calibration)' );
	fBall.add( marks.settings, 'size', 0.6, 2.5, 0.05 ).name( 'splash size (1 is real)' );
	const bp = ballistics.params;
	fBall.add( bp, 'muzzleSpeed', 60, 95, 0.5 ).name( 'muzzle speed m/s' );
	fBall.add( bp, 'speedSigma', 0, 4, 0.1 ).name( 'shot to shot m/s' );
	fBall.add( bp, 'dispersionSigma', 0, 0.02, 0.0005 ).name( 'dispersion rad' );
	fBall.add( bp, 'cd', 0.2, 0.8, 0.01 ).name( 'drag coefficient' );
	fBall.add( bp, 'mass', 0.0025, 0.004, 0.0001 ).name( 'mass kg' );
	fBall.add( bp.wind, 'x', - 8, 8, 0.1 ).name( 'wind across m/s' );
	fBall.add( bp.wind, 'z', - 8, 8, 0.1 ).name( 'wind along m/s' );
	// The level takes effect at once: the bots read their limits every frame.
	const setRivals = ( v ) => { settings.rivals = v; for ( const { brain } of bots ) Object.assign( brain.params, applyTemperament( { ...BOT_DEFAULTS, ...BOT_SKILL[ v ] }, brain.temperament ) ); };
	gui.add( settings, 'rivals', Object.keys( BOT_SKILL ) ).name( 'rivals' ).onChange( setRivals ).listen();
	const fRules = gui.addFolder( 'Rules' );
	fRules.add( rules.config, 'maskHitEliminates' ).name( 'mask hit eliminates' );
	fRules.add( rules.config, 'markerHitCounts' ).name( 'marker hit counts' );
	fRules.add( rules.config, 'friendlyFire' ).name( 'friendly fire' );
	gui.add( { f: () => { newRound(); demo = createDemo( { colliders } ); } }, 'f' ).name( 'play the acceptance run' );
	gui.add( { f: newRound }, 'f' ).name( 'new round (N)' );
	gui.close();
	hud.setDot( false );

	renderer.domElement.addEventListener( 'mousedown', () => {

		if ( started ) return;
		started = true;
		hud.setStarted( true );
		pauseMenu.enable();
		audio.resume();
		newRound();

	} );

	// Every shader is compiled before the curtain lifts. First all at once, as the post's scene pass draws
	// them (parallelCompile.js): the GPU builds them side by side. Then by real frames, which build what is
	// left: the level's own warm-up, and one frame with the frustum culling off.
	// The GPU's compile is the long part of a load, and the first load after a change of shaders pays it
	// in full. Built by the frames alone, one after the other, it took 146 s in the temple, 45 s in the
	// supermarket. A level with its own post compiles in its warm-up (the temple, a room at a time).
	// renderer.compileAsync on the bare scene is not used: its pipelines lack the post's outputs.
	// ?serial: the frames alone, to compare.
	await step( `Compiling shaders (${ stage.backend })` );
	if ( ! pic.post && post.light?.scenePass && stage.backend === 'WebGPU' && ! query.has( 'serial' ) ) {

		await primePass( { scene, post, renderer } );
		const shadows = watchShadows( renderer );
		await compileInParallel( { renderer, scene, camera, pass: post.light.scenePass } );
		shadows.stop();
		// The shadow maps too: three leaves them out of a compile (parallelCompile.js). ?serialshadows: as before.
		if ( ! query.has( 'serialshadows' ) ) await compileShadows( { renderer, scene, camera, nodes: shadows.nodes } );

	}

	await run.warm?.( camera, { query, step, scene, post } );
	await step( 'First frame' );
	// The real frame, drawn with the frustum culling off: what is beside or behind the body is built and
	// sent to the GPU now, behind the curtain. With the culling on, each piece of cover froze the picture
	// the first time the body turned to it (in the temple, 86 pipelines in one turn on the spot).
	const culled = [];
	scene.traverse( ( o ) => { if ( o.frustumCulled ) { o.frustumCulled = false; culled.push( o ); } } );
	frame( 1 / 60 );
	for ( const o of culled ) o.frustumCulled = true;
	await renderer.backend.device?.queue.onSubmittedWorkDone();
	lap( null );
	console.info( 'Load times (ms):', times.map( ( [ n, ms ] ) => `${ n } ${ ms }` ).join( ', ' ) );
	window.bootDone?.();

	const clock = new THREE.Clock();
	// Under a headless driver the display loop only shows the current state
	// again: the driver owns the clock (game.advance).
	// Paused, a level may still update what it shows (the temple: the room the camera is in).
	renderer.setAnimationLoop( () => { const dt = Math.min( clock.getDelta(), 0.05 ); if ( stepped || paused ) { run.paused?.( camera ); post.render( 0 ); } else frame( dt ); } );

	window.game = {
		bots, life, staff: life.staff, crowd: life.crowd, splat: null, range: null, templeView: null, ...exposed, bus, world, wind, clouds, ripples, air, rules, balls, ballistics, painter, marks, players, you, input, props, firs, outer, understory, post, visor, mask, bodycam, camOsd, camFx, daylight, camera, renderer, scene, colliders, settings, mode, level, setRivals, skin,
		start() { started = true; hud.setStarted( true ); pauseMenu.enable(); newRound(); },
		pauseMenu,
		demo() { demo = createDemo( { colliders } ); },
		// An outside view also sees the player's own head (render/layers.js).
		// Sends a player to the cell for `seconds` (points mode). The staff of a level call the same rule.
		jail: ( id, seconds ) => rules.jail( id, seconds, null ),
		spectate( pos, target ) { spectate = pos ? { pos, target } : null; spectate ? camera.layers.enable( OUTSIDE_LAYER ) : camera.layers.disable( OUTSIDE_LAYER ); },
		// Any input script with the shape of demo.js: ( player, dt ) -> { move, edges, done }.
		script( fn ) { demo = fn; },
		// The scene pass is drawn once per three.js frame, and three only
		// counts frames in its own loop, so the driver counts them here.
		advance( seconds = 1, dt = 1 / 60 ) { stepped = true; for ( let t = 0; t < seconds - 1e-9; t += dt ) { renderer._nodes?.nodeFrame?.update(); frame( dt ); } },
		measure: ( o ) => measureFrame( renderer, () => post.pipeline.render(), o ),
		get time() { return time; },
		ready: true,
	};

}
