// A flat drawing of a body, front and back, for the elements HUD.
// Pure maths: no DOM, no three.js. It turns the painted cells of a body
// (bodyChanged.parts, see core/bus.js) into rectangles in a 0..1 box.
// y goes down. We look at the body: in the front view his left arm is on
// the right of the picture, in the back view it is on the left.
// Event bus: none.

const R = ( x, y, w, h ) => ( { x, y, w, h } );

export const CHART = {
	front: {
		head: R( 0.36, 0.02, 0.28, 0.14 ), mask: R( 0.38, 0.06, 0.24, 0.07 ),
		torso: R( 0.28, 0.18, 0.44, 0.34 ),
		armL: R( 0.74, 0.18, 0.14, 0.36 ), armR: R( 0.12, 0.18, 0.14, 0.36 ),
		legL: R( 0.51, 0.54, 0.2, 0.44 ), legR: R( 0.29, 0.54, 0.2, 0.44 ),
	},
	back: {
		head: R( 0.36, 0.02, 0.28, 0.14 ),
		torso: R( 0.28, 0.18, 0.44, 0.34 ), pack: R( 0.3, 0.2, 0.4, 0.24 ),
		armL: R( 0.12, 0.18, 0.14, 0.36 ), armR: R( 0.74, 0.18, 0.14, 0.36 ),
		legL: R( 0.29, 0.54, 0.2, 0.44 ), legR: R( 0.51, 0.54, 0.2, 0.44 ),
	},
};

// Arms and legs hang: along 0 (shoulder, hip) is at the top of the rectangle.
const HANGS = new Set( [ 'armL', 'armR', 'legL', 'legR' ] );
const HALF_PI = Math.PI / 2;

/** The part rectangles of a view ( 'front' | 'back' ), to draw the clean body. */
export function chartOutline( view ) {

	const set = CHART[ view ] ?? CHART.front;
	return Object.keys( set ).map( ( part ) => ( { part, ...set[ part ] } ) );

}

/** The painted cells seen from a view, as [ { x, y, w, h, color } ] in the 0..1 box. */
export function chartRects( parts, view ) {

	const set = CHART[ view ] ?? CHART.front;
	const front = view !== 'back';
	const out = [];
	for ( const part in parts ) {

		const r = set[ part ], p = parts[ part ];
		if ( ! r || ! p ) continue;
		const { nU, nV, colors } = p;
		const ch = r.h / nV;
		for ( let v = 0; v < nV; v ++ ) {

			const along = ( v + 0.5 ) / nV;
			const cy = r.y + ( HANGS.has( part ) ? along : 1 - along ) * r.h;
			for ( let u = 0; u < nU; u ++ ) {

				const color = colors[ v * nU + u ];
				if ( ! color ) continue;
				const around = ( u + 0.5 ) / nU * 2 * Math.PI - Math.PI;
				if ( ( Math.abs( around ) < HALF_PI ) !== front ) continue;
				// Across: sin( around ) is +1 at the body's left. We see it on the right from the front.
				const cx = r.x + r.w / 2 + ( front ? 1 : - 1 ) * Math.sin( around ) * r.w / 2;
				// A cell turned away from us is seen thin, but never thinner than a third.
				const cw = Math.max( r.w * Math.PI / nU * Math.abs( Math.cos( around ) ), r.w / nU / 3 );
				const x0 = Math.max( r.x, cx - cw / 2 ), x1 = Math.min( r.x + r.w, cx + cw / 2 );
				out.push( { x: x0, y: cy - ch / 2, w: x1 - x0, h: ch, color } );

			}

		}

	}

	return out;

}
