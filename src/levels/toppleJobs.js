// The staff put the shelves right (levels/topple.js). Pure rules, no three.js.
// A run that lies is a job, and so is a run that stands with goods missing (knocked off by balls, pushed out
// of a crawl bay). A job is taken by the nearest staff member who is not after somebody:
//   lift      he walks to an end of the run, in the cross aisle (the aisle itself is shut by the
//             runs that lie in it), stands there `liftTime` seconds, and the run rises
//   restock   then he puts its goods back one by one, one pack every `restockEvery` seconds, the
//             nearest first. A second member may join: two pairs of hands, twice the pace.
// A member at work is `busy`: he stands and faces the run (levels/staffFrame.js), and plays his
// Pick clip if his body has one. His brain is held in its 'check' at the spot, and still sees and
// hears: a shot, a shooter in view or a ball on him takes him off the job, and he comes back to it
// when he is calm again. So a run pushed over keeps the staff busy for minutes: a diversion.
// update() returns what happened: [ { type: 'raising' | 'restocked', run } ].
// Event bus: none (levels/toppleWire.js emits shelfRestocked).

export const JOB_DEFAULTS = { liftTime: 2.5, restockEvery: 0.3, near: 1.5, back: 0.9, hands: 2 };

const flat = ( a, b ) => Math.hypot( a.x - b.x, a.z - b.z );

export function createToppleJobs( { topples, products, params = {} } ) {

	const P = { ...JOB_DEFAULTS, ...params }, jobs = new Map(); // run id -> { run, lift, tick, hands: [ members ] }
	const lost = ( run ) => run.pieces.flatMap( ( c ) => products.of( c.id ) ).filter( ( p ) => p.state !== 'shelf' );
	/** Where a member stands for a run: beyond its end nearer to him, facing along it. */
	const spot = ( run, m ) => { const at = m.player.mover.state.pos, s = at.z < run.z ? - 1 : 1; return { x: run.x, y: 0, z: run.z + s * ( run.halfZ + P.back ), yaw: s > 0 ? 0 : Math.PI }; };
	// Free for a job: on his round, or gone to look at a noise. Not one who suspects, chases or scolds somebody.
	const CALM = new Set( [ 'patrol', 'check', 'search' ] );
	const free = ( m ) => ! m.job && ! m.wait && ! ( m.stunned > 0 ) && CALM.has( m.brain.state.mode ) && ! m.brain.state.childSeen;
	const leave = ( job, m ) => { m.job = null; m.busy = null; job.hands.splice( job.hands.indexOf( m ), 1 ); };

	return {

		jobs, params: P, spot,

		/** A run has gone over: it is a job from now on. */
		add( run ) { if ( ! jobs.has( run.id ) ) jobs.set( run.id, { run, lift: 0, tick: 0, hands: [] } ); },

		/** Every run that stands with goods missing becomes a job. Called now and then: it counts the packs of every run. */
		scan() { for ( const run of topples.runs ) if ( run.state === 'up' && ! jobs.has( run.id ) && lost( run ).length ) this.add( run ); },

		/** One frame, before the staff think. members: levels/staff.js members. */
		update( dt, members, live = true ) {

			const out = [];
			for ( const [ id, job ] of jobs ) {

				const run = job.run;
				if ( ! live ) { for ( const m of [ ...job.hands ] ) leave( job, m ); continue; }
				// Hands: one to lift, up to `hands` to restock. The nearest free member comes.
				const want = run.state === 'up' ? P.hands : 1;
				while ( job.hands.length < want && run.state !== 'falling' ) {

					const m = members.filter( free ).sort( ( a, b ) => flat( a.player.mover.state.pos, run ) - flat( b.player.mover.state.pos, run ) )[ 0 ];
					if ( ! m ) break;
					m.job = { run: id, at: spot( run, m ) };
					job.hands.push( m );

				}

				let working = 0;
				for ( const m of job.hands ) {

					const s = m.brain.state, at = m.job.at;
					// His brain is held on the job while it is calm. Alarmed, it goes its own way, and he is not at work.
					if ( s.mode === 'patrol' || s.mode === 'search' ) Object.assign( s, { mode: 'check', point: { x: at.x, y: 0, z: at.z }, heard: false, look: null, waitUntil: null } );
					const there = s.mode === 'check' && ! ( m.stunned > 0 ) && flat( m.player.mover.state.pos, at ) < P.near;
					if ( s.mode === 'check' ) { s.point = { x: at.x, y: 0, z: at.z }; s.look = null; } // the look round of a check never ends here
					m.busy = there ? { yaw: at.yaw } : null;
					if ( there ) working ++;

				}

				if ( run.state === 'down' ) {

					if ( working ) job.lift += dt;
					if ( job.lift >= P.liftTime && topples.raise( id ) ) out.push( { type: 'raising', run } );

				} else if ( run.state === 'up' ) {

					// One pack per pair of hands and per tick, the nearest to where the first stands.
					job.tick += dt * working;
					while ( job.tick >= P.restockEvery ) {

						job.tick -= P.restockEvery;
						const at = job.hands[ 0 ]?.job.at ?? run, next = lost( run ).reduce( ( a, p ) => ( ! a || flat( p, at ) < flat( a, at ) ? p : a ), null );
						if ( next ) { products.restore( next ); continue; }
						for ( const m of [ ...job.hands ] ) leave( job, m );
						jobs.delete( id ); out.push( { type: 'restocked', run } );
						break;

					}

				}

			}

			return out;

		},

		/** A new round: no job, nobody at work. */
		reset( members = [] ) { jobs.clear(); for ( const m of members ) { m.job = null; m.busy = null; } },

	};

}
