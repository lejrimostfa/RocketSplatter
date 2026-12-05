// One staff member's frame (levels/staff.js): his stun, his brain, his pace, his body and his events.
// A ball that broke on him stops him for `stunTime`: his brain is off, he sees, hears and catches nobody.
// Drawn as a person he flinches (the Meshy clip of his body, game/villager.js), as a mannequin he ducks.
// After somebody he may run, and tires (levels/staffRun.js).
// At work on a job (`busy`: levels/toppleJobs.js) he stands and faces it while his brain is calm; it still sees and hears.
// Event bus: emits adultAwareness { adultId, level } and staffNoticed { staffId, name, targetId, type, ... }
// (every event of his brain, and 'winded'). Listens to nothing. What a catch does is the caller's (`caught`, levels/staff.js).

import { trailHips } from '../game/aimModel.js';
import { awarenessOf } from '../game/awareness.js';

const flat = ( a, b ) => Math.hypot( a.x - b.x, a.z - b.z );
const STILL = { moveX: 0, moveZ: 0, pitch: 0, sprint: false, crouch: false, prone: false, lean: 0, slide: false, vault: false, jump: false, autoVault: false };
const seenAs = ( p ) => { const s = p.mover.state; return { id: p.id, pos: s.pos, vel: s.vel, eyeHeight: s.eyeHeight, posture: s.posture, hidden: null, speed: s.speed }; };

/** Sets a member's awareness level and tells the bus when it changes (the "?" and "!" over a head, game/awareness.js). */
export function tellLevel( bus, m, l ) {

	if ( l !== m.level ) { m.level = l; bus.emit( 'adultAwareness', { adultId: m.id, level: l } ); }

}

/**
 * @param {object} o
 * @param {object} o.P  the staff params (levels/staff.js STAFF_DEFAULTS merged)
 * @param {( m ) => object|null} o.pick  the target he follows this frame (levels/staff.js)
 * @param {() => object[]} o.heard  the sounds of this frame (read at each call: a reset clears them)
 * @param {( m, childId: string ) => void} o.caught  he caught that player
 * @returns {( m, dt: number, time: number, live: boolean ) => void}
 */
export function createMemberStep( { P, bus, world, pick, heard, caught } ) {

	return function step( m, dt, time, live ) {

		const p = m.player, ms = p.mover.state;
		if ( ! live ) m.stunned = 0;
		const stunned = m.stunned > 0;
		m.stunned = Math.max( 0, m.stunned - dt );
		// Stopped by a ball: his brain is off. Drawn as a person he flinches back, as a mannequin he ducks.
		if ( ! stunned ) m.target = live ? pick( m ) : null;
		const o = stunned ? { input: { ...STILL, yaw: p.aim.yaw, crouch: ! m.look }, events: [] } : m.brain.think( dt, ms, { t: time, sounds: ! live || m.wait ? [] : m.job ? heard().filter( ( k ) => flat( k.point, ms.pos ) < P.workDeaf ) : heard(), evidence: [], child: m.target && ! m.wait ? seenAs( m.target ) : null } ); // waiting at a way out: he keeps to it. At work on a shelf: only a noise close by takes him off it
		const s = m.brain.state;
		if ( ! stunned && m.busy && s.mode === 'check' ) { o.input.moveX = 0; o.input.moveZ = 0; o.input.yaw = m.busy.yaw; s.yaw = m.busy.yaw; }
		// After somebody (he saw him, or he hurries to a way out of a hide): he may run, and tires.
		const goal = m.wait ? m.wait.exit : s.lastSeen, chasing = ! stunned && ( s.mode === 'alert' || !! m.wait ) && !! goal;
		if ( chasing && ! m.chasing ) m.runner.begin();
		m.chasing = chasing;
		const pace = m.runner.pace( dt, o.input, chasing, goal ? flat( ms.pos, goal ) : 0 );
		if ( pace === 'tired' && m.pace !== 'tired' ) bus.emit( 'staffNoticed', { staffId: m.id, name: m.name, targetId: m.target?.id ?? null, type: 'winded' } );
		m.pace = pace;
		p.aim.yaw = o.input.yaw; p.aim.pitch = 0;
		p.mover.step( dt, o.input );
		// The hips trail the gaze and the feet step round, as a bot's do (main.js).
		p.bodyYaw = trailHips( dt, ms, p.bodyYaw, p.aim.yaw );
		p.mannequin.pose( ms, dt, { aimYaw: p.aim.yaw, aimPitch: 0, bodyYaw: p.bodyYaw, alive: true, unarmed: true } );
		p.mannequin.eyeWorld( p.eye );
		world.setPlayerShape( p.id, p.mannequin.hitCapsules() );
		if ( m.look ) {

			// Stopped by a ball: his Flinch clip (game/villager.js). A body without one leans back.
			m.look.mood( stunned ? 'stunned' : m.busy && s.mode === 'check' ? 'work' : m.brain.state.mode ); m.look.update( dt, ms, p.aim.yaw );
			const since = P.stunTime - m.stunned;
			m.look.root.rotation.x = stunned && ! m.look.flinches ? 0.3 * Math.exp( - 2.5 * since ) * Math.min( 1, since * 12 ) + 0.06 : 0;

		}

		for ( const e of o.events ?? [] ) {

			bus.emit( 'staffNoticed', { staffId: m.id, name: m.name, jails: m.jails, targetId: m.target?.id ?? null, ...e } );
			if ( e.type === 'caught' && e.childId ) caught( m, e.childId );

		}

		tellLevel( bus, m, awarenessOf( m.brain.state, m.brain.params.suspectAt ) );

	};

}
