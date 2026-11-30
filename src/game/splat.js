// SPLAT!, the first outing, put together: the prank (prank.js), the mayor
// (his simulation is a player's, his brain is ai/warden.js, what you see is a
// villager in a suit: villager.js) and what a catch does.
// main.js builds the street and the child, then hands them here.
//   each frame   the mayor is given what the street offers (sounds,
//                evidence, the child as it is), thinks, walks and is posed.
//   a catch      the child is taken home, its pods are confiscated and
//                time is lost. The outing goes on.
// Event bus: emits adultNoticed { adultId, type, ... } for everything the
// mayor reports (heard, sawEvidence, sawChild, lostChild, gaveUp, caught,
// modeChanged, said), and adultAwareness { adultId, level } when what he
// knows changes (awareness.js: unaware, suspicious, seen). The HUD writes his lines. Listens to nothing itself:
// prank.js listens for the street.

import { createPrank } from './prank.js';
import { createWarden } from '../ai/warden.js';
import { createVillagerBody } from './villager.js';
import { awarenessOf, createAwarenessMark } from './awareness.js';
import { MAYOR, VILLAGE_NAV, VILLAGE_SPAWN } from './village.js';

export const SOAP_COLOR = 0xeaf4ff;

/**
 * @param {object} o
 * @param {object} o.child       the local player (players.js)
 * @param {(o: object) => object} o.makeAdult  builds a full-size body: ( { id, name, spawn } ) => player
 * @param {object} [o.villager]  the mayor's GLB (villager.js loadVillager). Without it he keeps the paintball body.
 * @param {THREE.Scene} [o.scene]
 * @param {object} [o.painter]  paint on the villager body
 */
export function createSplat( { bus, world, child, makeAdult, rng, villager = null, scene = null, painter = null } ) {

	const prank = createPrank( { bus, childId: child.id, params: { home: { x: VILLAGE_SPAWN.x, z: VILLAGE_SPAWN.z + 0.2, radius: 1.6 } } } );
	const mayor = makeAdult( { id: 'mayor', name: 'The mayor', spawn: MAYOR.spawn } );
	// A mayor carries no marker.
	if ( mayor.mannequin.marker ) mayor.mannequin.marker.visible = false;
	// A villager, not a paintball player: the mannequin still poses for the
	// hit capsules, unseen. The villager body is drawn and takes the paint
	// (main.js hands its layer to marks.js).
	// The whole mannequin is hidden, not only its body: the gloves, the pod
	// and the head hang on its bones and would float in front of him.
	// Its bones still update: updateMatrixWorld ignores visibility.
	const look = villager && scene ? createVillagerBody( { scene, bus, adultId: mayor.id, gltf: villager, painter } ) : null;
	if ( look ) mayor.mannequin.root.visible = false;
	// "?" or "!" over his head (awareness.js), on the drawn body or the mannequin.
	const mark = scene ? createAwarenessMark( { bus, adultId: mayor.id, parent: look ? look.root : mayor.mannequin.root } ) : null;
	let level = 'unaware';
	const tell = ( l ) => { if ( l !== level ) { level = l; bus.emit( 'adultAwareness', { adultId: mayor.id, level } ); } };
	// A stealth game sentry: a predictable automaton (ai/warden.js).
	const brain = createWarden( { id: mayor.id, world, route: MAYOR.route, params: MAYOR.params, nav: VILLAGE_NAV, rng } );
	const seen = { id: child.id, pos: null, vel: null, eyeHeight: 0, posture: 'stand', hidden: null, speed: 0 };
	let time = 0;

	function takeHome() {

		prank.caught();
		child.ammo?.confiscate();
		child.respawn();

	}

	return {
		prank, mayor, brain, look, mark, get awareness() { return level; },
		/** A new outing: the clock, the street's memory and the mayor start over. */
		start() {

			prank.start();
			mayor.respawn();
			brain.reset?.();
			look?.reset();
			tell( 'unaware' );

		},
		/** One frame, after the child has moved. live: the outing is running. */
		update( dt, live ) {

			time += dt;
			const cs = child.mover.state, ms = mayor.mover.state;
			prank.update( dt, cs.pos );
			const frame = prank.frame();
			frame.t = time;
			// The child as it is. What the mayor makes of it is his own business.
			frame.child = live && prank.state.phase === 'out' ? Object.assign( seen, { pos: cs.pos, vel: cs.vel, eyeHeight: cs.eyeHeight, posture: cs.posture, hidden: cs.hidden ?? null, speed: cs.speed } ) : null;
			const out = brain.think( dt, ms, frame );
			mayor.aim.yaw = out.input.yaw; mayor.aim.pitch = 0;
			mayor.mover.step( dt, out.input );
			mayor.mannequin.pose( ms, dt, { aimYaw: mayor.aim.yaw, aimPitch: 0, alive: true } );
			mayor.mannequin.eyeWorld( mayor.eye );
			look?.update( dt, ms, mayor.aim.yaw );
			world.setPlayerShape( mayor.id, mayor.mannequin.hitCapsules() );
			for ( const e of out.events ?? [] ) {

				bus.emit( 'adultNoticed', { adultId: mayor.id, ...e } );
				if ( e.type === 'sawChild' ) prank.seen();
				if ( e.type === 'caught' ) takeHome();

			}

			tell( awarenessOf( brain.state, brain.params.suspectAt ) );

		},
	};

}
