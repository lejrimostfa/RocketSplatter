// The loading tank's picture and its loop: a clear hopper that fills with
// paint balls as the game loads, the percentage written under it. Each
// ball is one share of the load. A new ball drops from the mouth and
// settles on the pile, row by row, so the level is the percentage.
// No DOM: it draws on any 2D context and runs where it is started. In a
// worker (bootTankWorker.js) it keeps moving while the page's own thread
// is busy building the game. On the page itself (bootTank.js fallback) it
// freezes with it.
// Event bus: none.

import { PAINTS } from './teams.js';

export const TANK_SIZE = { W: 150, H: 210, TEXT: 32 }; // CSS pixels: the tank, and the line under it
const { W, H } = TANK_SIZE;
const R = 8.5; // ball radius
const WALL = 6, TOP = 26, BOTTOM = H - 8; // inner tank
const G = 2200; // px/s², the fall
const FALLING = 4; // at most this many balls behind the level are still in the air
const colorOf = ( n ) => PAINTS[ ( n * 7 + 3 ) % PAINTS.length ];

const hex = ( c ) => '#' + c.toString( 16 ).padStart( 6, '0' );
const shade = ( c, k ) => `rgb(${ [ 16, 8, 0 ].map( ( s ) => Math.min( 255, Math.round( ( ( c >> s ) & 255 ) * k ) ) ).join( ',' ) })`;

/** Slots of a hex pile in the tank, bottom row first. */
export function pileSlots() {

	const slots = [], left = WALL + R, right = W - WALL - R, dy = R * Math.sqrt( 3 );
	for ( let row = 0, y = BOTTOM - R; y > TOP + R; row ++, y -= dy ) {

		const odd = row % 2, xs = [];
		for ( let x = left + ( odd ? R : 0 ); x <= right + 0.01; x += 2 * R ) xs.push( x );
		// A row fills in a shuffled order, the same every load.
		xs.sort( ( a, b ) => Math.sin( a * 12.9898 + row * 78.233 ) - Math.sin( b * 12.9898 + row * 78.233 ) );
		for ( const x of xs ) slots.push( { x, y } );

	}

	return slots;

}

/**
 * Draws the tank every frame at the fraction `fraction( now )` gives.
 * @param {object} o
 * @param {CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D} o.g  already scaled to CSS pixels
 * @param {( t: number ) => number} o.fraction  0 to 1 at time t (ms)
 * @param {() => number} o.now  ms
 * @param {( f: Function ) => any} o.schedule  the next frame (requestAnimationFrame or a timer)
 * @returns {{ stop(): void, capacity: number }}
 */
export function runTank( { g, fraction, now, schedule } ) {

	const slots = pileSlots(), balls = [];
	let last = now(), n = 0, stopped = false;

	function ball( c, x, y ) {

		const grad = g.createRadialGradient( x - R * 0.35, y - R * 0.4, R * 0.15, x, y, R );
		grad.addColorStop( 0, shade( c, 1.35 ) );
		grad.addColorStop( 0.55, hex( c ) );
		grad.addColorStop( 1, shade( c, 0.55 ) );
		g.fillStyle = grad;
		g.beginPath(); g.arc( x, y, R, 0, Math.PI * 2 ); g.fill();

	}

	function glass() {

		// The body: thin walls, a faint tint, a highlight down the left side.
		const r = 14;
		g.beginPath();
		g.moveTo( 2, TOP - 6 ); g.lineTo( 2, H - 2 - r ); g.quadraticCurveTo( 2, H - 2, 2 + r, H - 2 );
		g.lineTo( W - 2 - r, H - 2 ); g.quadraticCurveTo( W - 2, H - 2, W - 2, H - 2 - r ); g.lineTo( W - 2, TOP - 6 );
		g.fillStyle = 'rgba(190,220,255,0.05)'; g.fill();
		g.strokeStyle = 'rgba(210,230,255,0.55)'; g.lineWidth = 2; g.stroke();
		g.fillStyle = 'rgba(255,255,255,0.13)';
		g.fillRect( 7, TOP + 4, 4, H - TOP - 22 );
		// The neck it pours through, and the lid ring.
		g.strokeStyle = 'rgba(210,230,255,0.45)';
		g.beginPath(); g.moveTo( W / 2 - 22, TOP - 6 ); g.lineTo( W / 2 - 22, 4 ); g.moveTo( W / 2 + 22, TOP - 6 ); g.lineTo( W / 2 + 22, 4 ); g.stroke();
		g.beginPath(); g.moveTo( 2, TOP - 6 ); g.lineTo( W / 2 - 22, TOP - 6 ); g.moveTo( W / 2 + 22, TOP - 6 ); g.lineTo( W - 2, TOP - 6 ); g.stroke();

	}

	function frame() {

		if ( stopped ) return;
		const t = now(), dt = Math.min( 0.05, ( t - last ) / 1000 );
		last = t;
		const p = Math.max( 0, Math.min( 1, fraction( t ) ) );
		// One new ball per frame, from the neck, toward the next slot. A pile
		// far behind takes its balls at once, so the level says the percentage.
		const want = Math.round( p * slots.length );
		while ( want - n > FALLING ) { const s = slots[ n ]; balls.push( { s, x: s.x, y: s.y, vy: 0, c: colorOf( n ), landed: true } ); n ++; }
		if ( n < want ) {

			const s = slots[ n ];
			balls.push( { s, x: W / 2 + ( ( n * 7 ) % 9 - 4 ), y: 2, vy: 0, c: colorOf( n ), landed: false } );
			n ++;

		}

		g.clearRect( 0, 0, W, H + TANK_SIZE.TEXT );
		for ( const b of balls ) {

			if ( ! b.landed ) {

				b.vy += G * dt; b.y += b.vy * dt;
				// Drift to the slot's column on the way down.
				b.x += ( b.s.x - b.x ) * Math.min( 1, dt * 9 );
				if ( b.y >= b.s.y ) { b.y = b.s.y; b.x = b.s.x; b.landed = true; }

			}

			ball( b.c, b.x, b.y );

		}

		glass();
		g.font = '700 22px system-ui, sans-serif';
		g.textAlign = 'center'; g.textBaseline = 'middle';
		g.fillStyle = '#f7d21e';
		g.fillText( Math.floor( p * 100 ) + ' %', W / 2, H + TANK_SIZE.TEXT / 2 + 2 );
		schedule( frame );

	}

	schedule( frame );
	return { capacity: slots.length, stop() { stopped = true; } };

}
