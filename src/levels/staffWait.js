// The staff at the ways out of a place they cannot enter (a level's zones.hides: an air duct, a crawl bay).
// A hide is { id, box: { x0, x1, z0, z1, y, y1? }, exits: [ { x, z } ] }: a body inside the box and at or above
// y (and at or below y1, when given) is in it; it can only come out at the exits (the foot of a ladder, the floor under a grille). prone: true,
// only a body lying down is in it (a crawl bay: the same floor is open to all once its shelf has gone over).
// A staff member who is after a player ("!", ai/warden.js alert) when that player is in a hide saw him
// go in. He does not stand under it looking up: he walks to a way out and waits there, looking round.
// The exits are taken nearest first from where the player went in, one member each, so the first
// stands at the ladder that was climbed and the next under the first grille.
// He waits while the player stays inside, for `waitMax` seconds at most, the walk there included. The player out (he dropped,
// or climbed down), the wait is over and the member's own eyes decide again: at the right exit he
// sees him at once.
// update() sets the member's `wait` ({ playerId, exit, since }) and holds his brain in its search at
// the exit. levels/staff.js gives the brain nobody to see while he waits. No three.js.
// Event bus: none. onWait( member, wait ) lets staff.js emit staffNoticed { type: 'waiting' }.

const flat = ( a, b ) => Math.hypot( a.x - b.x, a.z - b.z );
const within = ( h, p, posture ) => ( ! h.prone || posture === 'prone' ) && p.y >= h.box.y && ! ( p.y > h.box.y1 ) && p.x >= h.box.x0 && p.x <= h.box.x1 && p.z >= h.box.z0 && p.z <= h.box.z1;

export function createWaits( { hides = [], waitMax = 40, onWait = null } ) {

	const inside = new Map(); // playerId -> { hide, entry }

	/** Holds a waiting member's brain: a search at his exit whose clock does not run out. */
	function hold( m, time ) {

		const s = m.brain.state, at = { x: m.wait.exit.x, y: 0, z: m.wait.exit.z };
		if ( s.mode !== 'search' ) Object.assign( s, { mode: 'search', since: time, look: null } );
		s.point = at; s.lastSeen = at; s.childSeen = false;
		// His look round is three glances (lookEach each): another round is added before the search would end.
		const round = 3 * m.brain.params.lookEach;
		if ( s.look && time - s.look.t0 > m.brain.params.searchTime - round ) s.look.t0 += round;

	}

	return {

		/** The hide a player is in, or null. */
		hideOf: ( id ) => inside.get( id )?.hide ?? null,

		/** One frame, before the brains think. members: levels/staff.js members. players: the combatants. */
		update( time, members, players, live = true ) {

			for ( const p of players ) {

				const pos = p.mover.state.pos, was = inside.get( p.id );
				const h = live && p.alive ? hides.find( ( k ) => within( k, pos, p.mover.state.posture ) ) ?? null : null;
				if ( h && ! was ) inside.set( p.id, { hide: h, entry: { x: pos.x, z: pos.z } } );
				else if ( ! h && was ) inside.delete( p.id );

			}

			for ( const m of members ) {

				const w = m.wait, target = m.target, in_ = target ? inside.get( target.id ) : null;
				// Over: the player is out, somebody else is his business now, he was stopped by a ball, or he waited long enough.
				if ( w && ( ! in_ || target.id !== w.playerId || m.stunned > 0 ) ) m.wait = null;
				else if ( w && time - w.since > waitMax ) { m.wait = null; m.waited = w.playerId; } // he gives up, and does not come back for this visit
				if ( ! in_ ) { m.waited = null; continue; }
				// He saw him go in: he is after him and the player is in there. He takes the nearest way out, from where the player went in, that nobody has.
				if ( ! m.wait && m.waited !== target.id && m.brain.state.mode === 'alert' && ! ( m.stunned > 0 ) ) {

					const taken = new Set( members.filter( ( k ) => k.wait?.playerId === target.id ).map( ( k ) => k.wait.exit ) );
					const exit = in_.hide.exits.filter( ( e ) => ! taken.has( e ) ).sort( ( a, b ) => flat( a, in_.entry ) - flat( b, in_.entry ) )[ 0 ];
					if ( exit ) { m.wait = { playerId: target.id, exit, since: time }; onWait?.( m, m.wait ); }

				}

				if ( m.wait ) hold( m, time );

			}

		},

		reset( members ) { inside.clear(); for ( const m of members ) { m.wait = null; m.waited = null; } },

	};

}
