// The ball reservoirs of the elements mode: fixed spots in the level. A body that
// walks over a full spot takes the reservoir. The spot stays empty for a while,
// then a new reservoir, drawn at random, appears.
// The module does not know the ball stacks: the caller listens to reservoirTaken.
// Pure simulation: no three.js, no DOM. Every draw uses the given rng, so a seed
// and an event stream give the same game.
// A reservoir can also be dropped anywhere (a fallen body lets go of his):
// it lies there until a body takes it or its time is up, and never comes back.
// Its spotId is a string, 'drop1', 'drop2', and its events say dropped: true.
// Bus: emits reservoirSpawned { spotId, kind, balls, pos, t, dropped },
// reservoirTaken { spotId, playerId, kind, balls, pos, t, dropped },
// reservoirGone { spotId, t } when a dropped one is taken away untouched.

export const RESERVOIR_DEFAULTS = {
	radius: 0.9, // m, flat distance at which a body takes it
	reach: 1.4, // m, most height difference between the body's feet and the spot
	respawn: 15, // s an emptied spot waits before a new reservoir appears
	dropLife: 30, // s a dropped reservoir lies before it goes
	dropMax: 24, // dropped reservoirs at once, the oldest goes first
	balls: { paint: 30, frost: 5, magma: 5, bounce: 5, gravity: 3 },
	weights: { paint: 6, frost: 1, magma: 1, bounce: 1, gravity: 1 }, // how often each kind is drawn
};

export function createReservoirs( { bus, spots, rng, params } ) {

	const P = { ...RESERVOIR_DEFAULTS, ...params };
	const kinds = Object.keys( P.weights );
	const sum = kinds.reduce( ( n, k ) => n + P.weights[ k ], 0 );
	// Per spot: { kind, balls } when full, else null. emptyAt: time it was taken.
	const slots = spots.map( () => null );
	const emptyAt = spots.map( () => 0 );

	function draw() {

		let r = rng() * sum;
		for ( const k of kinds ) {

			r -= P.weights[ k ];
			if ( r < 0 ) return k;

		}
		return kinds[ kinds.length - 1 ];

	}

	function fill( i, t ) {

		const kind = draw();
		slots[ i ] = { kind, balls: P.balls[ kind ] };
		bus.emit( 'reservoirSpawned', { spotId: i, kind, balls: slots[ i ].balls, pos: spots[ i ], t } );

	}

	const entry = ( i ) => ( { spotId: i, pos: spots[ i ], kind: slots[ i ].kind, balls: slots[ i ].balls } );

	// Dropped reservoirs: { spotId, pos, kind, balls, until }.
	let drops = [], dropN = 0;
	const gone = ( d, t ) => { drops = drops.filter( ( q ) => q !== d ); bus.emit( 'reservoirGone', { spotId: d.spotId, t } ); };
	const dropEntry = ( d ) => ( { spotId: d.spotId, pos: d.pos, kind: d.kind, balls: d.balls, dropped: true } );

	// The live body in range nearest to a point, or null. Ties go to the first.
	function taker( s, bodies ) {

		let best = null, bestD = Infinity;
		for ( const b of bodies ) {

			if ( ! b.alive ) continue;
			if ( Math.abs( b.pos.y - s.y ) > P.reach ) continue;
			const d = Math.hypot( b.pos.x - s.x, b.pos.z - s.z );
			if ( d <= P.radius && d < bestD ) { best = b; bestD = d; }

		}
		return best;

	}

	function reset( t = 0 ) {

		for ( const d of [ ...drops ] ) gone( d, t );
		for ( let i = 0; i < spots.length; i ++ ) fill( i, t );

	}

	reset( 0 );

	return {

		update( t, bodies ) {

			for ( let i = 0; i < spots.length; i ++ ) {

				if ( ! slots[ i ] ) {

					if ( t - emptyAt[ i ] >= P.respawn ) fill( i, t );
					else continue;

				}
				const s = spots[ i ], best = taker( s, bodies );
				if ( ! best ) continue;
				const { kind, balls } = slots[ i ];
				slots[ i ] = null;
				emptyAt[ i ] = t;
				bus.emit( 'reservoirTaken', { spotId: i, playerId: best.id, kind, balls, pos: s, t } );

			}

			for ( const d of [ ...drops ] ) {

				const best = taker( d.pos, bodies );
				if ( best ) {

					drops = drops.filter( ( q ) => q !== d );
					bus.emit( 'reservoirTaken', { spotId: d.spotId, playerId: best.id, kind: d.kind, balls: d.balls, pos: d.pos, t, dropped: true } );

				} else if ( t >= d.until ) gone( d, t );

			}

		},

		/** A reservoir let go at pos. Returns its spotId, or null when it holds nothing. */
		drop( pos, { kind, balls }, t = 0 ) {

			if ( ! ( balls > 0 ) ) return null;
			while ( drops.length >= P.dropMax ) gone( drops[ 0 ], t );
			const d = { spotId: 'drop' + ( ++ dropN ), pos: { x: pos.x, y: pos.y, z: pos.z }, kind, balls, until: t + P.dropLife };
			drops.push( d );
			bus.emit( 'reservoirSpawned', { spotId: d.spotId, kind, balls, pos: d.pos, t, dropped: true } );
			return d.spotId;

		},

		at: ( spotId ) => ( slots[ spotId ] ? { kind: slots[ spotId ].kind, balls: slots[ spotId ].balls } : null ),

		list: () => [ ...slots.map( ( s, i ) => ( s ? entry( i ) : null ) ).filter( Boolean ), ...drops.map( dropEntry ) ],

		nearest( pos ) {

			let best = null, bestD = Infinity;
			for ( let i = 0; i < spots.length; i ++ ) {

				if ( ! slots[ i ] ) continue;
				const d = Math.hypot( pos.x - spots[ i ].x, pos.z - spots[ i ].z );
				if ( d < bestD ) {

					best = i;
					bestD = d;

				}

			}
			let out = best === null ? null : entry( best );
			for ( const d of drops ) { const far = Math.hypot( pos.x - d.pos.x, pos.z - d.pos.z ); if ( far < bestD ) { out = dropEntry( d ); bestD = far; } }
			return out;

		},

		reset,
		dispose() {},

	};

}
