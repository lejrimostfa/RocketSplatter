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
import { buildColliders, groundAt, SPAWNS, siteNav, useSite, FIELD } from './field.js';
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
import { createPauseMenu } from './pauseMenu.js';
import { createAutoWipe } from './autoWipe.js';
import { createInput } from './input.js';
import { createDemo } from './demo.js';
import { turnBody } from './aimModel.js';
import { updateBrace, createBrace } from './brace.js';
import { createTuck, barrelHit, createReachTest } from './markerClearance.js';
import { BOT_SIGHT } from './markerModel.js';
import { createSoundLog } from '../ai/soundLog.js';
import { BOT_SKILL, DEFAULT_SKILL } from './botSkill.js';
import { createRange } from './range.js';
import { paintFor, PAINTS } from './teams.js';
import { createAmmo } from './ammo.js';
import { createHopper } from './hopper.js';
import { BOT_DEFAULTS } from '../ai/botParams.js';
import { LOCAL_ID } from './prepare.js';
import { createVaultHint } from './vaultHint.js';
import { chooseLeanReach } from './leanReach.js';
import { OUTSIDE_LAYER } from '../render/layers.js';

// How far the view tilts, radians. Looking further down puts the camera
// inside the collar of the player's own body.
// How far the view pitches. Down to 72 degrees, so a player sees the feet
// and knees. Prone, propped on the elbows: down far enough to see the hands.
const LOOK = { down: - 1.25, up: 1.35, proneDown: - 0.8, proneUp: 0.75 };
const FIRE_INTERVAL = 1 / 9; // balls per second while the trigger is held

/**
 * Builds the chosen place on what prepare.js made, and starts the frame.
 * mode: 'match', 'range' (the same field, a few pieces of cover, boards,
 * no rivals), 'village' (SPLAT!, the village street) or 'temple' (a match
 * in the infinitex temple, templeView.js).
 */
export async function play( mode, prepared ) {

	const { query, stage, renderer, camera, scene, bus, daylight, wind, clouds, painter, photos, firs, chooseBeyond, body, skin, visor, clock: boot } = prepared;
	// The temple draws through the infinitex demo's post (templePost.js), every other place through the bodycam post.
	let post = prepared.post;
	const lap = ( next ) => boot.lap( next ), step = ( text ) => boot.step( text ), times = boot.times;

	// Simulation.
	const solo = mode === 'range' || mode === 'village';
	const temple = mode === 'temple';
	useSite( mode );
	// The ground beyond and its ferns, built for both places behind the title: this place's stays.
	const { outer, understory } = chooseBeyond( mode === 'village' || temple ? mode : 'field' );
	const colliders = buildColliders( mode );
	// The trunks of the firs around the field or the street: the stand-ins stand at the same spots (props.js).
	if ( ! temple ) colliders.push( ...treeColliders( firs?.spots ?? placeFirs() ) );
	// SPLAT!: soap makes a patch of ground slippery for a while (prank.js).
	let splat = null;
	const groundHere = mode === 'village' ? ( x, z ) => { const g = groundAt( x, z ); if ( splat?.prank.slickAt( x, z ) ) g.surface = 'soap'; return g; } : groundAt;
	const world = createWorld( { groundAt: groundHere, colliders } );
	// The temple's bots route round walls through its waypoints (ai/waypoints.js). Other sites: null, straight lines.
	world.nav = siteNav( world );
	const ballistics = createBallistics( { bus, world, rng: mulberry32( 11 ) } );
	const rules = createRules( { bus } );

	// Persistence and picture.
	await step( mode === 'village' ? 'Building the street' : temple ? 'Building the temple' : 'Building the field' );
	const contact = temple ? null : contactTexture( colliders );
	const street = mode === 'village' ? await import( './villageProps.js' ) : null;
	// The temple has its own floors and walls (templeView.js), no grass, no wood around it.
	// Its light is the rooms' own (each room's sun, baked light and reflections): the day's sun, sky, haze and environment go.
	if ( temple ) {

		post = ( await import( './templePost.js' ) ).createTemplePost( { renderer, scene, camera, base: prepared.post } );
		daylight.sun.removeFromParent();
		scene.environment = null; scene.fogNode = null;

	}

	const templeView = temple ? await ( await import( './templeView.js' ) ).createTempleView( { scene, painter, colliders, renderer, post, query } ) : null;
	// Each team's start on the floor, and a beam over the rivals' base when a round starts (templeBases.js).
	// Rings on the pool and the basin where a body wades (templeWake.js).
	const templeWake = temple ? ( await import( './templeWake.js' ) ).createTempleWake( { bus, materials: [ templeView.baths.water?.material, templeView.gallery.water?.material ] } ) : null;
	const templeBases = temple ? ( await import( './templeBases.js' ) ).createTempleBases( { scene, bus, spawns: SPAWNS, groundHeight: ( x, z ) => groundAt( x, z ).y } ) : null;
	// Rings in the lane's puddles where someone steps or a ball lands, and the wind's shimmer (puddleRipples.js).
	const ripples = templeView || query.has( 'noripples' ) ? null : createPuddleRipples( { bus, wind } );
	const ground = templeView ? { layer: templeView.groundLayer } : createGround( { scene, painter, photo: photos?.leafy_grass, contact, site: street?.villageGround(), ripples } );
	const grass = query.has( 'nograss' ) || temple ? null : createGrass( { scene, layer: ground.layer, colliders, photo: photos?.leafy_grass, contact, wind } );
	// Life in the air: motes glinting toward the sun, gnat swarms, lone flies, dust wisps on the lane (airLife.js). Outdoors only. ?noair: none.
	const air = temple || query.has( 'noair' ) ? null : createAirLife( { scene, wind, daylight, area: { halfX: FIELD.halfX, halfZ: FIELD.halfZ }, groundAt: ( x, z ) => groundAt( x, z ).y } );
	const props = createProps( { scene, painter, colliders, nets: ! street && ! temple } );
	if ( templeView ) { Object.assign( props.paintables, templeView.paintables ); props.woodland.removeFromParent(); firs?.group.removeFromParent(); }
	street?.createVillageProps( { scene, painter, colliders, paintables: props.paintables } );
	// The real firs, when prepare.js loaded them, replace the stand-in woodland.
	if ( firs ) props.woodland.removeFromParent();
	// Paint on their trunks (treePaint.js): every piece of every trunk stamps the one sleeve mesh.
	if ( firs && ! temple ) {

		const near = createTreePaint( { scene, painter, name: 'treesNear', spots: firs.spots.filter( ( t ) => t.near ) } ).paintable;
		const far = createTreePaint( { scene, painter, name: 'treesFar', spots: firs.spots.filter( ( t ) => ! t.near ) } ).paintable;
		for ( const c of colliders ) if ( c.kind === 'tree' ) props.paintables[ c.id ] = firs.spots[ c.tree ].near ? near : far;

	}

	const marks = createMarks( { bus, painter, paintables: props.paintables, groundLayer: ground.layer } );
	// A used field: old dry paint on the cover and the ground (fieldHistory.js). The match only.
	const history = mode === 'match' && ! query.has( 'cleanfield' ) ? createFieldHistory( { bus, marks, world, colliders, colors: PAINTS } ) : null;

	await step( 'Building the players' );
	const mk = ( id, team, name, spawn, local, seed ) => createPlayer( { id, team, name, local, hideHead: local && ! query.has( 'head' ), spawn, scene, painter, bus, world, seed, body, skin, stature: mode === 'village' ? CHILD : 1 } );
	const you = mk( LOCAL_ID, 'home', 'You', SPAWNS.home[ 0 ], true, 2 );
	const players = solo ? [ you ] : [ you, mk( 'bot1', 'away', 'Rival 1', SPAWNS.away[ 0 ], false, 5 ), mk( 'bot2', 'away', 'Rival 2', SPAWNS.away[ 1 ], false, 8 ) ];
	const byId = Object.fromEntries( players.map( ( p ) => [ p.id, p ] ) );
	// SPLAT!: the outing and the mayor (splat.js). He is a full-size body with no marker, outside the match's rules.
	// The mayor is drawn as a villager (villager.js); a failed load leaves him the paintball body.
	const villager = mode === 'village' ? await ( await import( './villager.js' ) ).loadVillager().catch( ( e ) => { console.warn( 'Villager not loaded, the mayor keeps the paintball body.', e ); return null; } ) : null;
	if ( mode === 'village' ) splat = ( await import( './splat.js' ) ).createSplat( { bus, world, child: you, rng: mulberry32( 77 ), villager, scene, painter, makeAdult: ( o ) => { const a = createPlayer( { ...o, team: 'away', local: false, scene, painter, bus, world, seed: 12, body, skin } ); marks.addPlayer( a.id, a ); return a; } } );
	// Paint on the mayor lands on the villager body he is drawn as, not on the hidden mannequin.
	if ( splat?.look?.paint ) marks.addPlayer( splat.mayor.id, { mannequin: splat.look.paint, layer: splat.look.layer, mover: splat.mayor.mover } );
	for ( const p of players ) { rules.addPlayer( { id: p.id, team: p.team } ); marks.addPlayer( p.id, p ); }
	// On the range nobody is left to beat. A side that never loses and no
	// clock keep the round live, so the marker fires as in a match.
	if ( solo ) { rules.addPlayer( { id: 'boards', team: 'away' } ); rules.config.roundTime = Infinity; }
	const range = mode === 'range' ? createRange( { bus, colliders, localId: you.id } ) : null;
	// "Space: vault" on the HUD while a vaultable cover is in reach ahead.
	const vaultHint = createVaultHint( { bus, world, colliders, playerId: you.id } );
	// A board that rises again is a clean board.
	bus.on( 'targetRaised', ( e ) => { const P = props.paintables[ e.targetId ]; if ( P ) painter.clear( P.layer ); } );
	const aimFor = ( o ) => solveAim( { ...o, params: ballistics.params } );
	const bots = players.filter( ( p ) => ! p.local ).map( ( p, i ) => ( { player: p, brain: createBot( { id: p.id, team: p.team, world, params: BOT_SKILL[ DEFAULT_SKILL ], rng: mulberry32( 40 + i ), solveAim: aimFor } ) } ) );
	const balls = createBalls( { scene, ballistics, bus, sunDir: daylight.uniforms.sunDir, viewHeight: () => renderer.domElement.height, look: temple ? TEMPLE : BODYCAM } );

	// Grip to muzzle, the arm of the marker when it is lowered away from
	// cover, and grip to stock, on the other side of that pivot.
	const markerLength = ( p ) => { const m = p.mannequin.markerModel?.muzzle; return m ? - m.position.z : 0.5; };
	const stockLength = ( p ) => p.mannequin.markerModel?.butt?.position.z ?? 0.35;
	// The lens decides the field of view (post.js, lens.js).
	const bodycam = createBodycam( { camera, bus, playerId: you.id, world, markerLength: markerLength( you ), stockLength: stockLength( you ), settings: { fov: post.setLens( post.settings.lens ).fov } } );
	const hud = createHud( { bus, localId: you.id, names: Object.fromEntries( players.map( ( p ) => [ p.id, p.name ] ) ), mode } );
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
		extra: mode === 'village' ? [ [ 'B', 'paint or soap' ] ] : [],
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
	// Paint carried (ammo.js): a hopper and pods each. On the range the pods never run out. In SPLAT! they can be confiscated.
	for ( const p of players ) p.ammo = createAmmo( { bus, playerId: p.id, params: mode === 'range' ? { pods: Infinity } : {} } );
	// The hopper on each marker follows its load, ball for ball (hopper.js):
	// a simulated heap, the lid, the pod. The stand-in body has none.
	players.forEach( ( p, i ) => { const model = p.mannequin.markerModel; if ( model?.hopperModel ) p.hopper = createHopper( { bus, playerId: p.id, model, capacity: p.ammo.state.capacity, ballColor: PAINTS, scene, floorY: () => p.mover.state.pos.y, seed: 3 + i } ); } );
	// The temple's post blends frames (TRAA) along the motion and the depth it reads. A shell that writes no
	// depth was reprojected with the hall behind it: a ring trailed the marker when running. Writing its
	// depth (the balls inside are drawn before it) removed the ring. Hashed coverage also did, with grain.
	if ( temple ) for ( const p of players ) { const m = p.mannequin.markerModel?.hopper?.material; if ( m ) Object.assign( m, { depthWrite: true, needsUpdate: true } ); }
	bus.on( 'paintballPassed', ( e ) => { if ( byId[ e.listenerId ] ) byId[ e.listenerId ].nearMisses ++; } );

	let time = 0;
	const soundLog = createSoundLog( bus, () => time ); // bus: shotFired, footstep; the bots hear them
	let started = false, demo = null, stepped = false, frames = 0, fpsT = 0, fps = 0, spectate = null;
	const tmp = new THREE.Vector3(), sunNdc = new THREE.Vector3(), fwd = new THREE.Vector3(), axis = new THREE.Vector3();
	const neutral = ( p ) => ( { moveX: 0, moveZ: 0, yaw: p.aim.yaw, pitch: p.aim.pitch, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false } );

	function newRound() {

		rules.reset();
		ballistics.clear();
		for ( const d of props.deformers ) d.reset();
		for ( const p of players ) { p.respawn(); p.ammo.refill(); }
		splat?.start();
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

	function tryFire( p, dirOverride = null ) {

		const s = p.mover.state;
		if ( ! p.alive || rules.state !== 'live' || p.cooldown > 0 || s.mode === 'vault' ) return false;
		if ( s.mode === 'ground' && s.speed > 5.2 && s.posture === 'stand' ) return false; // marker is down while sprinting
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
		// SPLAT!: the child's ball is paint or soap. Soap is white.
		const soap = splat && p === you && splat.prank.state.ball === 'soap';
		ballistics.fire( { shooterId: p.id, origin, dir, kind: soap ? 'soap' : 'paint', color: soap ? 0xeaf4ff : color, t: time } );
		p.cooldown = FIRE_INTERVAL;
		return true;

	}

	function frame( dt ) {

		templeView?.update( camera, dt );
		templeBases?.update( dt );
		templeWake?.update( dt );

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
			else if ( ! p.local && p.alive && live && p.ammo.state.hopper === 0 ) p.ammo.startReload();
			p.ammo.update( dt );

		}

		// The visor wipes itself after 5 s standing still (autoWipe.js). V still works.
		const wipeNow = autoWipe.update( dt, { speed: you.mover.state.speed, firing: !! edges.fire, busy: you.ammo.state.reloading, alive: you.alive } );
		if ( edges.wipe || wipeNow ) visor.wipe();
		if ( edges.ball && splat ) splat.prank.swapBall();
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

		} else you.bodyYaw = you.aim.yaw;

		// Sighting: a careful walk, no sprint, a slower hand.
		const aiming = !! edges.aim && you.alive;
		if ( aiming ) move = { ...move, moveX: move.moveX * 0.5, moveZ: move.moveZ * 0.5, sprint: false };
		// A lean is a sidestep of 0.3 to 0.5 m: the smallest that clears the line (leanReach.js).
		if ( move.lean && you.alive ) move = { ...move, leanReach: chooseLeanReach( world, you.mover.state, Math.sign( move.lean ), you.id ?? LOCAL_ID ) };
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
		you.mover.step( dt, live || rules.state === 'ended' ? move : neutral( you ) );
		// The mover may refuse to turn the hips into a wall (a prone body in the
		// pipe): turnBody then limits the view around where they really point.
		if ( ! demo && you.alive ) you.bodyYaw = you.mover.state.bodyYaw;
		vaultHint.update( live && you.alive ? you.mover.state : { mode: 'off' }, you.mover.params );

		// Bots: same mover, same marker, their own eyes and ears.
		const sounds = soundLog.take();
		for ( const { player: p, brain } of bots ) {

			const s = p.mover.state;
			const enemies = players.filter( ( o ) => o.team !== p.team ).map( ( o ) => ( { id: o.id, pos: o.mover.state.pos, vel: o.mover.state.vel, eyeHeight: o.mover.state.eyeHeight, alive: o.alive } ) );
			const allies = players.filter( ( o ) => o.team === p.team && o !== p ).map( ( o ) => ( { id: o.id, pos: o.mover.state.pos, alive: o.alive } ) );
			// During the scripted run the rivals stand down, so the run can finish.
			const out = brain.think( dt, s, { t: time, enemies, allies, nearMisses: p.nearMisses, sounds, selfAlive: p.alive && live && ! demo } );
			p.nearMisses = 0;
			p.aim.yaw = out.input.yaw; p.aim.pitch = out.input.pitch;
			p.mover.step( dt, live ? out.input : neutral( p ) );
			p.wantFire = live ? out.fire : null;
			p.wantSight = live && out.sight;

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

				}

			}

			// The reload's gestures go into the pose. Then the hopper moves with
			// the posed marker, and its balls with it.
			const reload = p.hopper?.before( dt );
			// The elbows bend round cover (markerClearance.js createReachTest).
			p.reachTest ??= createReachTest( world, p.id );
			p.mannequin.pose( p.mover.state, dt, { aimYaw: p.aim.yaw, aimPitch: p.aim.pitch, bodyYaw: p.local ? p.bodyYaw : undefined, alive: p.alive, firstPerson: p.local, marker: offsets, reload, reachTest: p.reachTest } );
			p.tone.value = p.mannequin.dead ?? 0; // the outfit greys as the marker goes up (players.js)
			p.hopper?.after( dt );
			p.mannequin.eyeWorld( p.eye );
			p.mannequin.muzzleWorld( p.muzzle, p.muzzleDir );
			// The end of the stock, for the clearance rules. The stand-in body has none.
			const stock = p.mannequin.markerModel?.butt;
			if ( stock ) stock.getWorldPosition( p.butt ??= new THREE.Vector3() );
			world.setPlayerShape( p.id, p.mannequin.hitCapsules() );
			ballistics.setListener( p.id, p.eye );

		}

		// Fire.
		if ( edges.fire ) tryFire( you );
		// A bot holds its fire while its own cover stands in front of the muzzle,
		// or in the first metre and a half of the ball's way.
		for ( const { player: p } of bots ) if ( p.wantFire && ! barrelCut( p ) && ! pathCut( p, p.wantFire.dir ) ) tryFire( p, p.wantFire.dir );

		// SPLAT!: the mayor perceives, thinks and moves after the child has.
		splat?.update( dt, live );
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
		if ( range ) { range.update( dt ); for ( const t of range.targets.values() ) props.poseTarget( t.id, t.x, t.tilt ); }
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
		// A fixed outside camera, for checking bodies and marks (game.spectate).
		if ( spectate ) { camera.position.fromArray( spectate.pos ); camera.lookAt( ...spectate.target ); camera.updateMatrixWorld(); }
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

		post.render( dt );
		frames ++; fpsT += dt;
		if ( fpsT > 0.5 ) { fps = frames / fpsT; frames = 0; fpsT = 0; refreshHud(); }

	}

	function refreshHud() {

		const s = you.mover.state, ps = painter.stats();
		if ( rules.state === 'countdown' ) hud.setTop( `Round starts in ${ Math.ceil( rules.countdownLeft ) }` );
		hud.setStats( settings.stats ? `${ stage.backend } ${ renderer.domElement.width }x${ renderer.domElement.height } ${ fps.toFixed( 0 ) } fps  exposure ${ post.exposure.toFixed( 2 ) }\n${ s.mode } ${ s.posture } ${ s.speed.toFixed( 1 ) } m/s on ${ s.surface }  exertion ${ s.exertion.toFixed( 2 ) }  fog ${ visor.state.fog.toFixed( 2 ) }  bore off ${ ( bodycam.aim.out.error * 57.3 ).toFixed( 1 ) } deg, stance x${ bodycam.aim.out.stability.toFixed( 2 ) }\npaint ${ ( ps.bytes / 1048576 ).toFixed( 0 ) } MB in ${ ps.layers } layers  stamps ${ ps.stamps }  queued ${ ps.queued }  drips ${ ps.drips }\nsplats ${ marks.stats.splats }  prints ${ marks.stats.prints }  furrows ${ marks.stats.furrows }  transfers ${ marks.stats.transfers }` : '' );

	}

	// Settings: camera comfort, calibration of the paintball, rules.
	const settings = { stats: true, dot: false, sun: daylight.state.elevation, rivals: DEFAULT_SKILL };
	const gui = new GUI( { title: 'Settings (Tab)' } );
	const fCam = gui.addFolder( 'Camera' );
	fCam.add( bodycam.settings, 'stabilization', 0, 1, 0.01 );
	fCam.add( bodycam.settings, 'intensity', 0, 1.5, 0.01 ).name( 'motion intensity' );
	fCam.add( post.settings, 'lens', 0, 1, 0.01 ).name( 'lens (wide to fisheye)' ).onChange( ( v ) => { bodycam.settings.fov = post.setLens( v ).fov; } );
	fCam.add( bodycam.settings, 'fov', 55, 110, 1 ).listen();
	fCam.add( bodycam.settings, 'aimFov', 30, 70, 1 ).name( 'fov when sighting' );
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
	fCam.add( post.settings, 'autoExposure' ).name( 'auto exposure' );
	fCam.add( post.settings, 'shafts', 0, 2, 0.01 ).name( 'sun shafts' );
	if ( post.light.aoNode ) fCam.add( post.light.uniforms.ao, 'value', 0, 1.5, 0.01 ).name( 'ambient occlusion' );
	if ( post.light.options.blur ) fCam.add( post.light.uniforms.shutter, 'value', 0, 1, 0.01 ).name( 'motion blur (shutter)' );
	const sunHeight = fCam.add( settings, 'sun', 5, 80, 1 ).name( 'sun height' ).onChange( ( v ) => daylight.set( { elevation: v } ) );
	if ( daylight.photo || temple ) sunHeight.disable(); // the picture of the sky fixes it; the temple's rooms have their own sun
	fCam.add( settings, 'dot' ).name( 'aim dot always' );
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
	const setRivals = ( v ) => { settings.rivals = v; for ( const { brain } of bots ) Object.assign( brain.params, BOT_DEFAULTS, BOT_SKILL[ v ] ); };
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

	// Compile every shader before the first frame, with the page still
	// saying what it is doing. Then draw one frame and lift the curtain.
	// The wood and the lens were compiled during the title screen: only this place's own objects are new.
	await step( `Compiling shaders (${ stage.backend })` );
	try { await renderer.compileAsync( scene, camera ); } catch ( e ) { console.warn( 'compileAsync failed, shaders compile on first use', e ); }
	// The temple's rooms are lit and drawn once from their own views, still behind the curtain (templeView.js warm).
	if ( templeView && ! query.has( 'nowarm' ) ) { await step( 'Lighting the temple' ); await templeView.warm( camera ); }
	await step( 'First frame' );
	frame( 1 / 60 );
	lap( null );
	console.info( 'Load times (ms):', times.map( ( [ n, ms ] ) => `${ n } ${ ms }` ).join( ', ' ) );
	window.bootDone?.();

	const clock = new THREE.Clock();
	// Under a headless driver the display loop only shows the current state
	// again: the driver owns the clock (game.advance).
	// Paused, the temple still shows the room the camera is in (a respawn may have moved it, templeView.js).
	renderer.setAnimationLoop( () => { const dt = Math.min( clock.getDelta(), 0.05 ); if ( stepped || paused ) { templeView?.update( camera, 0 ); post.render( 0 ); } else frame( dt ); } );

	window.game = {
		bots, splat, bus, world, wind, clouds, ripples, air, rules, balls, ballistics, painter, marks, players, you, input, props, firs, outer, understory, post, visor, bodycam, daylight, camera, renderer, scene, colliders, settings, mode, range, setRivals, skin, templeView,
		start() { started = true; hud.setStarted( true ); pauseMenu.enable(); newRound(); },
		pauseMenu,
		demo() { demo = createDemo( { colliders } ); },
		// An outside view also sees the player's own head (render/layers.js).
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
