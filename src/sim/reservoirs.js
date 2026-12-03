// The ball reservoirs of the elements mode: fixed spots in the level. A body that
// walks over a full spot takes the reservoir. The spot stays empty for a while,
// then a new reservoir, drawn at random, appears.
// The module does not know the ball stacks: the caller listens to reservoirTaken.
// Pure simulation: no three.js, no DOM. Every draw uses the given rng, so a seed
// and an event stream give the same game.
// Bus: emits reservoirSpawned { spotId, kind, balls, pos, t },
// reservoirTaken { spotId, playerId, kind, balls, pos, t }.

export const RESERVOIR_DEFAULTS = {
	radius: 0.9, // m, flat distance at which a body takes it
	reach: 1.4, // m, most height difference between the body's feet and the spot
	respawn: 15, // s an emptied spot waits before a new reservoir appears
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

	function reset( t = 0 ) {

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
				const s = spots[ i ];
				let best = null, bestD = Infinity;
				for ( const b of bodies ) {

					if ( ! b.alive ) continue;
					if ( Math.abs( b.pos.y - s.y ) > P.reach ) continue;
					const d = Math.hypot( b.pos.x - s.x, b.pos.z - s.z );
					if ( d <= P.radius && d < bestD ) {

						best = b;
						bestD = d;

					}

				}
				if ( ! best ) continue;
				const { kind, balls } = slots[ i ];
				slots[ i ] = null;
				emptyAt[ i ] = t;
				bus.emit( 'reservoirTaken', { spotId: i, playerId: best.id, kind, balls, pos: s, t } );

			}

		},

		at: ( spotId ) => ( slots[ spotId ] ? { kind: slots[ spotId ].kind, balls: slots[ spotId ].balls } : null ),

		list: () => slots.map( ( s, i ) => ( s ? entry( i ) : null ) ).filter( Boolean ),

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
			return best === null ? null : entry( best );

		},

		reset,
		dispose() {},

	};

}
