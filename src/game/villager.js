// A villager's visible body: a rigged person from Meshy
// (assets/generated/mayor) with four clips, played by speed and mood.
// The mayor keeps his player (mover, hidden mannequin for hit capsules,
// brain). This body follows him: it stands where he stands, turns where he
// faces and picks a clip. Paint lands on it (villagerPaint.js).
//   Idle        standing still, calm (UAL Idle_Loop retargeted)
//   LookAround  standing still while he searches or looks round
//   Walk, Run   moving; the clip's pace follows his speed
//   Pick        at work on a shelf (mood 'work': levels/toppleJobs.js), for a body that has the clip
//   Flinch      once, when a ball stops him (mood 'stunned': levels/staff.js). Meshy's "Hit Reaction".
//               A body without the clip keeps its Idle, and staff.js leans it back instead
// The clips are mixed by weight and the body turns after its gaze, with
// steps (villagerMotion.js): no cut between clips, no spin on the soles.
// The other people of the street use the same model code with a plain body
// that plays the clip their routine asks for (createFolkBody, ai/folk.js).
// Event bus: listens to adultNoticed { adultId, type: 'modeChanged', mode }
// for the mood. Emits nothing.

import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { createVillagerPaint } from './villagerPaint.js';
import { createCarriage, createPaceMix } from './villagerMotion.js';

// Speeds at which the clips look right, in m/s, measured in Blender from
// how far a planted foot slides back per step: Walk 1.46, Run 2.6 to 3.2.
const WALK_PACE = 1.4, RUN_PACE = 3.0;
// Above RUN_FROM he runs. His routine pace
// (2.2 m/s) stays a brisk walk.
const RUN_FROM = 2.6;
const FADE = 0.3;
// Moods in which a still mayor looks round instead of waiting.
const LOOKING = new Set( [ 'suspicious', 'check', 'search' ] );

const cache = new Map();
const _q = new THREE.Quaternion();

/** Loads a GLB once per URL. @returns {Promise<{ scene, animations }>} */
export function loadVillager( url = `${ import.meta.env.BASE_URL }characters/mayor.glb` ) {

	if ( ! cache.has( url ) ) cache.set( url, new GLTFLoader().loadAsync( url ).then( ( gltf ) => {

		// The clips move in place: the mover moves him. Any forward drift of
		// the hips is taken out so the feet do not run ahead of the body.
		for ( const clip of gltf.animations ) for ( const tr of clip.tracks ) {

			if ( ! /hips\.position$/i.test( tr.name ) ) continue;
			const v = tr.values, x0 = v[ 0 ], z0 = v[ 2 ];
			for ( let i = 0; i < v.length; i += 3 ) { v[ i ] = x0; v[ i + 2 ] = z0; }

		}

		return gltf;

	} ) );
	return cache.get( url );

}

/** A clone of the GLB's body, grounded, scaled to height, facing the game's -Z. */
function buildModel( gltf, height ) {

	const model = cloneSkinned( gltf.scene );
	// Meshy ships a 2 m icosphere helper beside the body: only the skinned body is kept.
	const extra = [];
	let skin = null;
	model.traverse( ( m ) => { if ( m.isSkinnedMesh ) skin = m; else if ( m.isMesh ) extra.push( m ); } );
	for ( const m of extra ) m.removeFromParent();
	skin.castShadow = skin.receiveShadow = true;
	skin.frustumCulled = false;
	// Its size is set to the stated height and its feet to the ground. The box
	// is taken with the skin applied: the dog's bind mesh sits 0.9 m above its bones.
	model.updateMatrixWorld( true );
	const box = new THREE.Box3().setFromObject( model, true ), h = box.max.y - box.min.y;
	if ( h > 0.1 ) model.scale.setScalar( height / h );
	model.position.y = - box.min.y * model.scale.y;
	// The model faces +Z; the game's yaw 0 faces -Z.
	model.rotation.y = Math.PI;
	return { model, skin };

}

/** Cross-fades between the GLB's clips by name. */
function clipPlayer( model, gltf ) {

	const mixer = new THREE.AnimationMixer( model );
	const actions = {};
	for ( const clip of gltf.animations ) actions[ clip.name ] = mixer.clipAction( clip );
	// A flinch is played once and held on its last pose, not looped.
	if ( actions.Flinch ) { actions.Flinch.setLoop( THREE.LoopOnce, 1 ); actions.Flinch.clampWhenFinished = true; }
	let current = null;
	const play = ( name ) => {

		const next = actions[ name ] ?? actions.Idle;
		if ( ! next || next === current ) return current;
		next.reset().setEffectiveWeight( 1 ).fadeIn( FADE ).play();
		current?.fadeOut( FADE );
		current = next;
		return current;

	};

	// The standing clip (by name, cross-faded) under Walk and Run (by weight, villagerMotion.js createPaceMix).
	const loco = [ [ actions.Walk, 'walk' ], [ actions.Run, 'run' ] ].filter( ( [ a ] ) => a );
	let base = null, started = false;
	const mix = ( standing, w ) => {

		if ( ! started ) { started = true; current?.stop(); current = null; for ( const [ a ] of loco ) { a.weight = 0; a.play(); } }
		const next = actions[ standing ] ?? actions.Idle;
		if ( next && next !== base ) {

			next.reset().play();
			if ( base ) next.crossFadeFrom( base, FADE, false );
			base = next;

		}

		// `weight` and not setEffectiveWeight, which would end the cross-fade.
		if ( base ) base.weight = loco.some( ( [ a ] ) => a === base ) ? 1 : Math.max( 1e-3, w.idle );
		for ( const [ a, k ] of loco ) if ( a !== base ) { a.enabled = true; a.weight = w[ k ]; a.timeScale = w[ k + 'Scale' ]; }
		return base;

	};

	return { mixer, play, mix, has: ( n ) => !! actions[ n ] };

}

/**
 * @param {object} o
 * @param {THREE.Scene} o.scene
 * @param {object} o.bus
 * @param {string} o.adultId   the adult whose moods this body shows
 * @param {object} o.gltf      from loadVillager()
 * @param {number} [o.height]  standing height in metres
 * @param {object} [o.painter]  with it, paint shows on him (paint, layer)
 */
export function createVillagerBody( { scene, bus, adultId, gltf, height = 1.76, painter = null } ) {

	const root = new THREE.Group();
	const { model, skin } = buildModel( gltf, height );
	root.add( model );
	// The rest surface is taken now, with the root still at the origin.
	const paint = painter ? createVillagerPaint( { skin, painter, name: `villager_${ adultId }` } ) : null;
	if ( paint ) skin.material = paint.material;
	scene.add( root );

	const { mixer, mix, has } = clipPlayer( model, gltf );
	const carriage = createCarriage( model ), pace = createPaceMix( { walk: WALK_PACE, run: RUN_PACE }, RUN_FROM );
	mix( 'Idle', pace.w );
	let mood = 'patrol';

	const off = bus.on( 'adultNoticed', ( e ) => { if ( e.adultId === adultId && e.type === 'modeChanged' ) mood = e.mode; } );

	return {
		root, paint, layer: paint?.layer ?? null,
		/** He has a Flinch clip: mood( 'stunned' ) plays it. */
		flinches: has( 'Flinch' ),
		/** Follows the mover state. yaw: the way he faces (0 = -Z). */
		update( dt, st, yaw ) {

			const speed = Math.hypot( st.vel?.x ?? 0, st.vel?.z ?? 0 );
			root.position.set( st.pos.x, st.pos.y, st.pos.z );
			// The body comes round after the gaze, the feet step while it turns, the head leads.
			root.rotation.y = carriage.turn( dt, yaw );
			mix( mood === 'stunned' && has( 'Flinch' ) ? 'Flinch' : mood === 'work' && has( 'Pick' ) ? 'Pick' : LOOKING.has( mood ) ? 'LookAround' : 'Idle', pace.update( dt, speed, carriage.step ) );
			mixer.update( dt );
			carriage.look();

		},
		/** The mood, for a body whose brain does not speak on adultNoticed (levels/staff.js). */
		mood( m ) { mood = m; },
		reset() { mood = 'patrol'; carriage.reset(); },
		dispose() { off?.(); mixer.stopAllAction(); root.removeFromParent(); },
	};

}

/**
 * A body for one of the other people of the street (ai/folk.js): it stands
 * where the routine puts it and plays the clip it names. Walk and Run keep
 * pace with the speed. No paint, no hit capsules: it is not in the fight.
 * @param {object} o
 * @param {THREE.Scene} o.scene
 * @param {object} o.gltf      from loadVillager( url )
 * @param {number} o.height    standing height in metres (a dog: its length is set by its height)
 * @param {{walk:number, run:number}} [o.pace]  m/s the Walk and Run clips are made for
 * @param {Array<{bone:string, object:THREE.Object3D, offset:number[], hang?:boolean}>} [o.carry]  things
 *        held: each is set at its hand bone plus offset (metres, in the body's frame, Idle pose) and rides
 *        on the bone. hang: it turns with the body only, so a bag held by its handle hangs straight down.
 * @param {( skin: THREE.SkinnedMesh ) => void} [o.built]  called once with the body in its rest pose, its root
 *        at the origin, before any clip poses it: the moment to take its rest surface (villagerPaint.js)
 */
export function createFolkBody( { scene, gltf, height, pace = { walk: WALK_PACE, run: RUN_PACE }, carry = [], built = null } ) {

	const root = new THREE.Group();
	const { model, skin } = buildModel( gltf, height );
	root.add( model );
	built?.( skin );
	scene.add( root );
	const { mixer, play, mix } = clipPlayer( model, gltf );
	const carriage = createCarriage( model ), gaitMix = createPaceMix( pace, ( pace.walk + pace.run ) / 2 );
	play( 'Idle' );
	// Feet on the ground in the pose it stands in, not in the bind pose: the
	// dog's clips hold its bones 0.45 m below where its bind mesh sits. The
	// clip fades in, so the pose is taken once the fade is over.
	mixer.update( FADE + 0.05 );
	root.updateMatrixWorld( true );
	const posed = new THREE.Box3().setFromObject( model, true );
	model.position.y -= posed.min.y - root.position.y;
	// Held things: placed upright by the hand in the Idle pose, then carried by the bone.
	const hanging = carry.filter( ( c ) => c.hang ).map( ( c ) => c.object );
	let standing = 'Idle';
	root.updateMatrixWorld( true );
	for ( const c of carry ) {

		const bone = model.getObjectByName( c.bone );
		if ( ! bone ) continue;
		const at = bone.getWorldPosition( new THREE.Vector3() ).add( new THREE.Vector3( ...c.offset ) );
		c.object.position.copy( at );
		root.add( c.object );
		root.updateMatrixWorld( true );
		bone.attach( c.object );

	}

	return {
		root,
		/** pos, yaw (0 = -Z), the clip to show and the speed in m/s. */
		update( dt, pos, yaw, clip, speed = 0 ) {

			root.position.set( pos.x, pos.y, pos.z );
			// The routine names a clip. Walk and Run come in by weight over the clip he stands in,
			// so a start, a stop and a turn on the spot have steps (villagerMotion.js).
			root.rotation.y = carriage.turn( dt, yaw );
			if ( clip !== 'Walk' && clip !== 'Run' ) standing = clip;
			mix( standing, gaitMix.update( dt, speed, carriage.step ) );
			mixer.update( dt );
			carriage.look();
			if ( hanging.length ) {

				root.updateMatrixWorld( true );
				for ( const o of hanging ) o.quaternion.copy( o.parent.getWorldQuaternion( _q ).invert() ).multiply( root.quaternion );

			}

		},
		dispose() { mixer.stopAllAction(); root.removeFromParent(); },
	};

}
