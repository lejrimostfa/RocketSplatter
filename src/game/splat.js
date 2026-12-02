// SPLAT!, the first outing, put together: the prank (prank.js), the car's
// paint coverage (coverage.js), the adults who keep the street and what a
// catch does. Two adults, each a player's simulation with a brain of
// ai/warden.js, each on his own round (village.js):
//   the mayor  drawn as a villager in a suit (villager.js)
//   the cop    drawn as a municipal police officer (villager.js)
// And the other people of the street (villageFolk.js): a neighbour, an old
// man, the postman, a boy, a jogger and the mayor's dog. They keep their own
// routine. A witness who sees the child calls out: the call is a sound at the
// child's place, added to what the two adults hear this frame.
// main.js builds the street and the child, then hands them here.
//   each frame   every adult is given what the street offers (the same
//                sounds, evidence, the child as it is), thinks, walks and is posed.
//   a catch      the child is taken home and its pods are confiscated.
//                Painting, time is lost. Escaping, the minute starts over.
// Event bus: emits adultNoticed { adultId, name, type, ... } for everything
// an adult reports (heard, sawEvidence, sawChild, lostChild, gaveUp, caught,
// modeChanged, said), folkNoticed { folkId, type, ... } for what the
// other people do (called, said), and adultAwareness { adultId, level } when what he
// knows changes (awareness.js: unaware, suspicious, seen). The HUD writes
// their lines. Listens to nothing itself: prank.js listens for the street.

import { createPrank } from './prank.js';
import { createWarden } from '../ai/warden.js';
import { createVillagerBody } from './villager.js';
import { createVillageFolk } from './villageFolk.js';
import { awarenessOf, createAwarenessMark } from './awareness.js';
import { createCoverage } from './coverage.js';
import { MAYOR, COP, VILLAGE_NAV, VILLAGE_SPAWN } from './village.js';

export const SOAP_COLOR = 0xeaf4ff;

/**
 * @param {object} o
 * @param {object} o.child       the local player (players.js)
 * @param {(o: object) => object} o.makeAdult  builds a full-size body: ( { id, name, spawn } ) => player
 * @param {object} [o.villager]  the mayor's GLB (villager.js loadVillager). Without it he keeps the paintball body.
 * @param {object} [o.cop]       the police officer's GLB. Without it the cop keeps the paintball body.
 * @param {Record<string, object>} [o.folk]  GLBs of the other people, by id (villageFolk.js FOLK_IDS)
 * @param {THREE.Scene} [o.scene]
 * @param {object} [o.painter]  paint on the villager body
 */
export function createSplat( { bus, world, child, makeAdult, rng, villager = null, cop = null, folk = {}, scene = null, painter = null } ) {

	const boxes = world.colliders.filter( ( c ) => c.id === 'car' || c.id === 'carCabin' );
	const coverage = boxes.length ? createCoverage( { boxes } ) : null;
	const prank = createPrank( { bus, childId: child.id, coverage, params: { home: { x: VILLAGE_SPAWN.x, z: VILLAGE_SPAWN.z + 0.2, radius: 1.6 } } } );
	const seen = { id: child.id, pos: null, vel: null, eyeHeight: 0, posture: 'stand', hidden: null, speed: 0 };

	/** One adult: his body, his brain on his round, his "?" or "!". */
	function adult( { id, name, who, gltf, height } ) {

		const player = makeAdult( { id, name, spawn: who.spawn } );
		// A villager, not a paintball player: the mannequin still poses for the
		// hit capsules, unseen. The villager body is drawn and takes the paint
		// (main.js hands its layer to marks.js). The whole mannequin is hidden:
		// the gloves, the pod and the head hang on its bones and would float.
		// Its bones still update: pose() calls updateMatrixWorld itself.
		const look = gltf && scene ? createVillagerBody( { scene, bus, adultId: id, gltf, height, painter } ) : null;
		if ( look ) player.mannequin.root.visible = false;
		else if ( id === 'mayor' && player.mannequin.marker ) player.mannequin.marker.visible = false;
		const mark = scene ? createAwarenessMark( { bus, adultId: id, parent: look ? look.root : player.mannequin.root } ) : null;
		// A stealth game sentry: a predictable automaton (ai/warden.js).
		const brain = createWarden( { id, world, route: who.route, params: who.params, nav: VILLAGE_NAV, rng } );
		return { id, name, player, look, mark, brain, level: 'unaware' };

	}

	const adults = [
		adult( { id: 'mayor', name: 'The mayor', who: MAYOR, gltf: villager, height: 1.76 } ),
		adult( { id: 'cop', name: 'The cop', who: COP, gltf: cop, height: 1.80 } ),
	];
	const people = createVillageFolk( { scene, world, gltfs: folk, rng } );
	const [ mayorA ] = adults;
	const tell = ( a, l ) => { if ( l !== a.level ) { a.level = l; bus.emit( 'adultAwareness', { adultId: a.id, level: l } ); } };
	let time = 0;

	function takeHome( a ) {

		prank.caught( a.id );
		child.ammo?.confiscate();
		child.respawn();

	}

	return {
		prank, coverage, adults, people,
		// The mayor, as before the cop came: main.js and the test page read these.
		mayor: mayorA.player, brain: mayorA.brain, look: mayorA.look, mark: mayorA.mark,
		get awareness() { return mayorA.level; },
		/** A new outing: the clock, the street's memory and the adults start over. */
		start() {

			prank.start();
			for ( const a of adults ) { a.player.respawn(); a.brain.reset?.(); a.look?.reset(); tell( a, 'unaware' ); }
			people.reset();

		},
		/** One frame, after the child has moved. live: the outing is running. */
		update( dt, live ) {

			time += dt;
			const cs = child.mover.state;
			prank.update( dt );
			const frame = prank.frame();
			frame.t = time;
			// The child as it is. What an adult makes of it is his own business.
			const out = prank.state.phase === 'out' || prank.state.phase === 'escape';
			frame.child = live && out ? Object.assign( seen, { pos: cs.pos, vel: cs.vel, eyeHeight: cs.eyeHeight, posture: cs.posture, hidden: cs.hidden ?? null, speed: cs.speed } ) : null;
			// The other people first: a witness's call is heard by the adults this frame.
			const lived = people.update( dt, frame );
			if ( lived.sounds.length ) frame.sounds = [ ...( frame.sounds ?? [] ), ...lived.sounds ];
			for ( const { id, name, e } of lived.events ) bus.emit( 'folkNoticed', { folkId: id, name, ...e } );
			for ( const a of adults ) {

				const p = a.player, ms = p.mover.state;
				const o = a.brain.think( dt, ms, frame );
				p.aim.yaw = o.input.yaw; p.aim.pitch = 0;
				p.mover.step( dt, o.input );
				p.mannequin.pose( ms, dt, { aimYaw: p.aim.yaw, aimPitch: 0, alive: true } );
				p.mannequin.eyeWorld( p.eye );
				a.look?.update( dt, ms, p.aim.yaw );
				world.setPlayerShape( p.id, p.mannequin.hitCapsules() );
				for ( const e of o.events ?? [] ) {

					bus.emit( 'adultNoticed', { adultId: a.id, name: a.name, ...e } );
					if ( e.type === 'sawChild' ) prank.seen( a.id );
					if ( e.type === 'caught' ) takeHome( a );

				}

				tell( a, awarenessOf( a.brain.state, a.brain.params.suspectAt ) );

			}

		},
	};

}
