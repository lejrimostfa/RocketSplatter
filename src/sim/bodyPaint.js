// How much of a body is painted, from 0 to 1. The elements mode has no
// health: a player is out when a share of his body is covered (rulesPaint.js).
// Each part is a tube cut in cells: nU round it, nV along it. A splat paints
// every cell within its radius on the unrolled tube. The share counts areas,
// so a splat on the torso and one on a leg weigh the same.
// `extra` is share that has no cell: the least a hit is worth, a mask hit.
// This counts the logic, not the picture: marks.js draws the splats on the
// body, and the HUD draws these same cells (game/bodyChart.js).
// No three.js, plain numbers, unit tested. Event bus: none (rulesPaint.js owns it).

const TAU = Math.PI * 2;

// r, len: metres of the tube. Sizes follow the hit capsules (game/mannequinGeometry.js CAPSULES).
// along 0 to 1: torso from the hips to the shoulders, head from the chin up,
// arms from the shoulder to the hand, legs from the hip to the foot.
export const BODY = {
	head: { r: 0.1, len: 0.25, nU: 8, nV: 3 },
	mask: { r: 0.045, len: 0.1, nU: 4, nV: 1 },
	torso: { r: 0.15, len: 0.55, nU: 12, nV: 7 },
	pack: { r: 0.065, len: 0.16, nU: 4, nV: 1 },
	armL: { r: 0.055, len: 0.62, nU: 6, nV: 8 },
	armR: { r: 0.055, len: 0.62, nU: 6, nV: 8 },
	legL: { r: 0.077, len: 0.95, nU: 8, nV: 12 },
	legR: { r: 0.077, len: 0.95, nU: 8, nV: 12 },
};

// A part made of two capsules: where each one sits along the part, and which way it runs.
// [ from, to ]: the part's along at the capsule's first end and at its second.
const SEGMENTS = {
	belly: [ 0, 0.55 ], chest: [ 0.55, 1 ], head: [ 0, 1 ], pack: [ 0, 1 ],
	upperArmL: [ 0, 0.5 ], lowerArmL: [ 0.5, 1 ], upperArmR: [ 0, 0.5 ], lowerArmR: [ 0.5, 1 ],
	thighL: [ 0, 0.5 ], shinL: [ 0.5, 1 ], thighR: [ 0, 0.5 ], shinR: [ 0.5, 1 ],
};

/** Along the hit capsule (sim/world.js) -> along the whole part. An unknown segment: as given. */
export function partAlong( segment, along ) {

	const s = SEGMENTS[ segment ];
	return s ? s[ 0 ] + ( s[ 1 ] - s[ 0 ] ) * along : along;

}

const AREA = Object.fromEntries( Object.entries( BODY ).map( ( [ k, b ] ) => [ k, TAU * b.r * b.len ] ) );
const TOTAL = Object.values( AREA ).reduce( ( a, b ) => a + b, 0 );

export function createBodyPaint() {

	const parts = Object.fromEntries( Object.entries( BODY ).map( ( [ k, b ] ) => [ k, { nU: b.nU, nV: b.nV, colors: new Uint32Array( b.nU * b.nV ) } ] ) );
	// The share one cell of each part is worth.
	const weight = Object.fromEntries( Object.entries( BODY ).map( ( [ k, b ] ) => [ k, AREA[ k ] / TOTAL / ( b.nU * b.nV ) ] ) );
	let painted = 0, extra = 0;

	// Sets every cell of `part` that `test( along, around )` accepts to `color` (0 washes). Returns the share gained or lost.
	function set( part, color, test ) {

		const P = parts[ part ];
		if ( ! P ) return 0;
		let n = 0;
		for ( let v = 0; v < P.nV; v ++ ) for ( let u = 0; u < P.nU; u ++ ) {

			if ( ! test( ( v + 0.5 ) / P.nV, ( u + 0.5 ) / P.nU * TAU - Math.PI ) ) continue;
			const i = v * P.nU + u, was = P.colors[ i ];
			if ( ! was && color ) n ++; else if ( was && ! color ) n --;
			P.colors[ i ] = color;

		}

		painted += n * weight[ part ];
		return n * weight[ part ];

	}

	return {
		/** The live cells, read only: { [part]: { nU, nV, colors } }. */
		parts,
		/** 0 to 1 of the body. */
		get fraction() { return Math.min( 1, Math.max( 0, painted ) + extra ); },
		/**
		 * A splat of `radius` metres on a part. A small part (mask, pack) is covered whole.
		 * Returns the share it added: 0 on paint already there, or on a part that is not the body (the marker).
		 */
		paint( part, along, around, radius, color ) {

			const b = BODY[ part ];
			if ( ! b ) return 0;
			if ( b.nV === 1 ) return set( part, color, () => true );
			const r2 = radius * radius;
			return set( part, color, ( a, th ) => {

				let d = Math.abs( th - around ) % TAU; if ( d > Math.PI ) d = TAU - d;
				const du = d * b.r, dv = ( a - along ) * b.len;
				return du * du + dv * dv <= r2;

			} );

		},
		/** Both legs painted from the feet up to `height` metres (standing in magma). Returns the share added. */
		scald( height, color ) {

			const from = 1 - height / BODY.legL.len;
			return set( 'legL', color, ( a ) => a >= from ) + set( 'legR', color, ( a ) => a >= from );

		},
		/** Both legs washed from the feet up to `height` metres (wading). Returns the share removed, positive. */
		washLegs( height ) {

			const from = 1 - height / BODY.legL.len;
			return - ( set( 'legL', 0, ( a ) => a >= from ) + set( 'legR', 0, ( a ) => a >= from ) );

		},
		/** Share with no cell of its own. */
		add( share ) { extra += Math.max( 0, share ); },
		reset() { for ( const P of Object.values( parts ) ) P.colors.fill( 0 ); painted = 0; extra = 0; },
	};

}
