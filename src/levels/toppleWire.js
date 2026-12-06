// Wires the shelves that go over (levels/topple.js) into a level: who pushes, what it does, who
// puts it right. A level's runtime makes one and calls update() each frame.
//   push      the player runs into a run's long face (4.5 m/s or more a moment before he touches
//             it), or leans on it for `lean` seconds: it goes over away from him.
//             A bot pushes one when it stands at a run and a rival stands in the aisle behind it,
//             six times in ten, then not again for a while.
//   toppled   the run's goods are thrown the way it falls (products.spill)
//   landed    askew on the next run (topple.js): whoever stood under it is down on the floor, lying,
//             in the room left along the face it rests on, and has to crawl out. Flat: whoever stood
//             where it lies is on top of it. A staff member caught either way is stopped
//   drawn     the run's parts turn with it (levels/dress.js pose)
//   after     the staff stand it up and put the goods back one by one (levels/toppleJobs.js). They also put back
//             what balls knocked off a run that stands: every `scanEvery` seconds such a run becomes a job;
//             the shoppers keep out of the aisle meanwhile (levels/crowd.js setBlocked)
// Bus: emits shelfToppled { runId, byId, dir, point, knockedBy }, shelfLanded { runId, byId, point,
// under }, shelfRaised { runId }, shelfRestocked { runId }, and goodsFell for the crash. Listens to nothing.

import { createTopples } from './topple.js';
import { createToppleJobs } from './toppleJobs.js';

export const WIRE_DEFAULTS = { charge: 4.5, lean: 1.4, memory: 0.35, botEvery: 0.3, botChance: 0.6, botAgain: 20, botPass: 5, botReach: [ 0.2, 0.9 ], behind: 2.6, stun: 3, scanEvery: 4 };

/**
 * @param {object} o
 * @param {{ pose: Function }} [o.dress]  levels/dress.js, to draw the run as it tips
 * @param {object[]} o.bodies  the players (main.js): the local one pushes by contact, the others as bots
 * @param {( runId: string ) => boolean} [o.only]  the runs that can be pushed; the others stand for good
 */
export function createToppleWire( { bus, colliders, products, dress = null, bodies, rng, params = {}, only = null } ) {

	const P = { ...WIRE_DEFAULTS, ...params }, topples = createTopples( { colliders, params: params.topple } ), jobs = createToppleJobs( { topples, products, params: params.jobs } );
	const mem = new Map( bodies.map( ( p ) => [ p.id, { fast: 0, fastFor: 0, lean: 0, run: null, think: rng() * P.botEvery, rest: 0 } ] ) );
	let staff = null, posed = new Set(), scanIn = 0;
	const point = ( r ) => ( { x: r.x, y: 1.1, z: r.z } );
	/** The side of a run a body is on, or 0 when it is not beside one of its long faces. */
	const beside = ( r, pos ) => ( Math.abs( pos.z - r.z ) < r.halfZ && Math.abs( pos.x - r.x ) > r.halfX ? Math.sign( r.x - pos.x ) : 0 );

	function local( p, m, dt ) {

		const s = p.mover.state, speed = Math.hypot( s.vel.x, s.vel.z );
		// The speed he had a moment ago: at the touch itself the shelf has already stopped him.
		if ( speed >= m.fast ) { m.fast = speed; m.fastFor = P.memory; } else if ( ( m.fastFor -= dt ) <= 0 ) m.fast = speed;
		const r = s.contact?.colliderId && s.contact.pressure > 0.3 ? topples.of( s.contact.colliderId ) : null, dir = r && r.state === 'up' && ( ! only || only( r.id ) ) ? beside( r, s.pos ) : 0;
		if ( ! dir ) { m.lean = 0; m.run = null; return; }
		m.lean = m.run === r.id ? m.lean + dt : 0; m.run = r.id;
		if ( m.fast >= P.charge || m.lean >= P.lean ) { topples.push( r.id, dir, p.id ); m.lean = 0; m.fast = 0; }

	}

	function bot( p, m, dt ) {

		m.rest -= dt;
		if ( ( m.think -= dt ) > 0 || m.rest > 0 ) return;
		m.think = P.botEvery;
		const pos = p.mover.state.pos;
		for ( const r of topples.runs ) {

			const dir = r.state === 'up' && ( ! only || only( r.id ) ) ? beside( r, pos ) : 0, off = Math.abs( pos.x - r.x ) - r.halfX;
			if ( ! dir || off < P.botReach[ 0 ] || off > P.botReach[ 1 ] ) continue;
			// A rival in the aisle it would fall into.
			const far = r.x + dir * r.halfX, prey = bodies.some( ( q ) => q !== p && q.alive && ( q.side ?? q.id ) !== ( p.side ?? p.id ) && beside( r, q.mover.state.pos ) === - dir && Math.abs( q.mover.state.pos.x - far ) < P.behind );
			if ( ! prey ) continue;
			if ( rng() < P.botChance ) { topples.push( r.id, dir, p.id ); m.rest = P.botAgain; } else m.rest = P.botPass;
			return;

		}

	}

	return {

		topples, jobs, params: P,

		/** The level's staff and crowd (levels/life.js): the staff take the jobs, the shoppers keep out. */
		life( life ) { staff = life.staff; life.crowd?.setBlocked?.( topples.blocked ); },

		/** One frame, before the staff think. live: the round is on. */
		update( dt, live = true ) {

			if ( live ) for ( const p of bodies ) { if ( ! p.alive ) continue; const m = mem.get( p.id ); if ( p.local ) local( p, m, dt ); else bot( p, m, dt ); }
			for ( const e of topples.update( dt ) ) {

				const r = e.run;
				if ( e.type === 'toppled' ) {

					products.spill( r.pieces.map( ( c ) => c.id ), r.dir, rng );
					bus.emit( 'shelfToppled', { runId: r.id, byId: e.by, dir: r.dir, point: point( r ), knockedBy: e.knockedBy ?? null } );

				} else if ( e.type === 'landed' ) {

					// Askew: whoever stood under it lies on the floor in the room along the face it rests on. Flat: on top of it.
					// A staff member is stopped for a while.
					const k = topples.zone( r ), f = topples.shape( r ), inside = ( pos ) => pos.x > k.x0 && pos.x < k.x1 && pos.z > k.z0 && pos.z < k.z1 && pos.y < k.top, under = [];
					const room = ( x ) => { const u = ( x - f.foot ) * f.dir, lo = f.crawl + 0.3, hi = f.contact - 0.3; return f.foot + f.dir * Math.min( hi, Math.max( lo, u ) ); };
					for ( const p of [ ...bodies, ...( staff?.members ?? [] ).map( ( m ) => m.player ) ] ) {

						const s = p.mover.state;
						if ( ! inside( s.pos ) ) continue;
						if ( f.flat ) p.mover.teleport( { x: s.pos.x, y: k.top, z: s.pos.z }, s.yaw );
						else { p.mover.teleport( { x: room( s.pos.x ), y: 0, z: s.pos.z }, s.yaw ); p.mover.lieDown?.(); }
						under.push( p.id );

					}
					for ( const m of staff?.members ?? [] ) if ( under.includes( m.id ) ) m.stunned = Math.max( m.stunned, P.stun );
					jobs.add( r );
					bus.emit( 'shelfLanded', { runId: r.id, byId: e.by, point: { x: ( k.x0 + k.x1 ) / 2, y: 0.3, z: r.z }, under } );
					bus.emit( 'goodsFell', { point: { x: ( k.x0 + k.x1 ) / 2, y: 0.3, z: r.z }, count: 6, speed: 7 } );

				} else if ( e.type === 'raised' ) bus.emit( 'shelfRaised', { runId: r.id } );

			}

			// Goods knocked off a run that stands are a job too, once there is staff to do it.
			if ( staff && live && ( scanIn -= dt ) <= 0 ) { scanIn = P.scanEvery; jobs.scan(); }
			for ( const e of jobs.update( dt, staff?.members ?? [], live ) ) if ( e.type === 'restocked' ) bus.emit( 'shelfRestocked', { runId: e.run.id } );
			// Drawn: a run that is not upright turns about the foot of the face it fell to.
			if ( dress ) for ( const r of topples.runs ) {

				if ( r.state === 'up' && ! posed.has( r.id ) ) continue;
				const at = r.state === 'up' ? null : { px: r.x + r.dir * r.halfX, py: 0, angle: - r.dir * r.angle };
				for ( const c of r.pieces ) dress.pose( c.id, at );
				if ( at ) posed.add( r.id ); else posed.delete( r.id );

			}

		},

		/** A new round: every run stands, nobody is at work. */
		reset() {

			topples.reset(); jobs.reset( staff?.members ?? [] );
			if ( dress ) for ( const r of topples.runs ) for ( const c of r.pieces ) dress.pose( c.id, null );
			posed = new Set();
			for ( const m of mem.values() ) Object.assign( m, { fast: 0, fastFor: 0, lean: 0, run: null, rest: 0 } );

		},

	};

}
