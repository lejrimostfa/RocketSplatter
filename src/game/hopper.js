// The hopper of one player's marker, alive: its balls are a small
// simulation (hopperSim.js) drawn by hopperModel.js.
//   A shot takes the ball at the feed neck. The heap above it settles.
//   A reload pours balls in through the lid, one per ball counted by
//   ammo.js. They fall on the heap.
//   The shell moves with the marker. The balls keep their own motion, so a
//   hard start, a stop, a turn or a tilt throws the heap against the wall.
// Each ball has its colour (hopperPaint.js): mixed at the start, then one
// colour a pod. `shotColor` is the colour of the ball the last shot took.
// It also plays the reload on the marker (reloadAnim.js): the lid, the pod
// in the left hand, and the empty pod that falls to the ground.
// Event bus: listens to ammoChanged, reloadStarted, reloadPhase and
// reloadEnded of its player. Emits markerEvent { kind: 'rattle', soft }
// when the heap knocks on the shell.
// main.js calls before( dt ) ahead of the body's pose and passes its result
// as the pose's `reload`, then after( dt ) once the body is posed.

import * as THREE from 'three/webgpu';
import { createHopperSim } from './hopperSim.js';
import { createReloadAnim } from './reloadAnim.js';
import { createPodModel, SHELL, POD } from './hopperModel.js';
import { createHopperPaint } from './hopperPaint.js';

const RATTLE = { knock: 0.5, soft: 1.4, gap: 0.22 }; // m/s on the wall for a sound, for a loud one, and seconds between two
const POUR_SPEED = 1.1, POUR_SPREAD = 0.25, LITTER_TIME = 8; // m/s into the shell, sideways scatter, seconds a dropped pod stays

/**
 * @param {object} o
 * @param {object} o.model     the marker model (markerModel.js): hopperModel and pod
 * @param {number} o.capacity  balls of a full hopper
 * @param {number | number[]} o.ballColor  the team's paints
 * @param {THREE.Object3D} o.scene   where a dropped pod lies
 * @param {() => number} o.floorY    height of the ground under the player
 */
export function createHopper( { bus, playerId, model, capacity, ballColor, scene, floorY = () => 0, seed = 1, paints } ) {

	const view = model.hopperModel, pod = model.pod;
	const sim = createHopperSim( { half: SHELL.half, radius: SHELL.radius, capacity, count: capacity, neck: SHELL.neck, inlet: SHELL.inlet, seed } );
	const anim = createReloadAnim();
	const paint = createHopperPaint( paints ? { seed, paints } : { seed } ); // paints: a level's own colours (the elements mode: one)
	paint.reset( sim.count );
	const pose = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }, scale = new THREE.Vector3();
	// Poured balls enter along the lid's axis, with a little scatter.
	const into = SHELL.lidNormal.clone().negate(), vel = { x: 0, y: 0, z: 0 };
	let rnd = seed * 2654435761 >>> 0, podLeft = 0, sinceRattle = 1, litter = null, drawn = - 1;
	const scatter = () => ( ( rnd = ( rnd * 1664525 + 1013904223 ) >>> 0 ) / 4294967296 - 0.5 ) * 2 * POUR_SPREAD;

	function onAmmo( e ) {

		if ( e.cause === 'refill' ) { sim.reset( e.hopper ); paint.reset( sim.count ); drawn = - 1; return; }
		while ( sim.count > e.hopper && sim.take() ) paint.taken( sim.lastTaken );
		while ( sim.count < e.hopper ) {

			vel.x = into.x * POUR_SPEED + scatter(); vel.y = into.y * POUR_SPEED; vel.z = into.z * POUR_SPEED + scatter();
			if ( ! sim.pour( vel ) ) break;
			paint.poured( sim.lastPoured );
			pod.setCount( -- podLeft );

		}

	}

	// The empty pod is let go: a copy falls from the hand and lies on the ground.
	function dropPod() {

		litter ??= { model: createPodModel( { ballColor } ), v: new THREE.Vector3(), spin: new THREE.Vector3(), t: 0, down: false };
		const o = litter.model.object;
		pod.object.updateWorldMatrix( true, false );
		pod.object.matrixWorld.decompose( o.position, o.quaternion, scale );
		litter.model.setCount( podLeft );
		litter.model.setColor( paint.pod );
		litter.v.set( 0, 0.4, 0 ); litter.spin.set( 3 + scatter() * 8, scatter() * 6, 2 ); litter.t = 0; litter.down = false;
		o.visible = true;
		scene.add( o );

	}

	const _q = new THREE.Quaternion(), _e = new THREE.Euler();
	function moveLitter( dt ) {

		const o = litter.model.object;
		litter.t += dt;
		if ( litter.t > LITTER_TIME ) { o.removeFromParent(); o.visible = false; return; }
		if ( litter.down ) return;
		litter.v.y -= 9.81 * dt;
		o.position.addScaledVector( litter.v, dt );
		o.quaternion.premultiply( _q.setFromEuler( _e.set( litter.spin.x * dt, litter.spin.y * dt, litter.spin.z * dt ) ) );
		const ground = floorY() + POD.radius;
		if ( o.position.y > ground ) return;
		// It lands on its side and stays.
		o.position.y = ground;
		o.quaternion.setFromEuler( _e.set( Math.PI / 2, 0, litter.spin.y ) );
		litter.down = true;

	}

	const mine = ( fn ) => ( e ) => { if ( e.playerId === playerId ) fn( e ); };
	const offs = [
		bus.on( 'ammoChanged', mine( onAmmo ) ),
		bus.on( 'reloadStarted', mine( ( e ) => { podLeft = e.balls; pod.setCount( podLeft ); pod.setColor( paint.startPod() ); } ) ),
		bus.on( 'reloadPhase', mine( ( e ) => anim.setPhase( e.phase, e.duration ) ) ),
		bus.on( 'reloadEnded', mine( () => anim.end() ) ),
	];

	return {
		sim, anim, paint,
		/** Every ball takes this colour, and the heap is drawn again. */
		recolor( color ) { paint.recolor( color ); drawn = - 1; },
		/** Colour of the ball the last shot took from the neck. */
		get shotColor() { return paint.last; },
		/** Before the body is posed: the reload's gestures, for the pose. */
		before( dt ) {

			const a = anim.update( dt );
			view.setLid( a.lid );
			if ( a.drop ) dropPod();
			pod.object.visible = a.pod;
			return a;

		},
		/** After the body is posed: the shell has moved, the balls follow. */
		after( dt ) {

			view.group.matrixWorld.decompose( pose.position, pose.quaternion, scale );
			sim.step( dt, pose );
			// A heap asleep with the same balls is already drawn.
			if ( sim.stats.agitation > 0 || sim.count !== drawn ) view.writeBalls( sim.positions, sim.occlusion, drawn = sim.count, sim.ids, paint.colorOf );
			sinceRattle += dt;
			if ( sim.stats.knock > RATTLE.knock && sinceRattle > RATTLE.gap && sim.count > 0 ) {

				sinceRattle = 0;
				bus.emit( 'markerEvent', { playerId, kind: 'rattle', soft: sim.stats.knock < RATTLE.soft } );

			}

			if ( litter?.model.object.parent ) moveLitter( dt );

		},
		dispose() { offs.forEach( ( off ) => off() ); litter?.model.object.removeFromParent(); },
	};

}
